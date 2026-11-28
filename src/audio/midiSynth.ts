import type { SoundCue } from '../sim/engine';

export type MidiInstrument =
  | 'harp'
  | 'flute'
  | 'marimba'
  | 'harpsichord'
  | 'strings'
  | 'epiano'
  | 'spacepad'
  | 'drum';

export interface NoteOptions {
  /** Normalized note loudness in [0, 1]. Defaults to 0.5. */
  velocity?: number;
  /** Stereo panning in [-1, 1]. Defaults to 0 (center). */
  pan?: number;
  /** Per-note send amount into the stereo reverb bus in [0, 1]. */
  reverbSend?: number;
  /** AudioContext timestamp in seconds. Defaults to ctx.currentTime. */
  startTime?: number;
  /** Note sustain duration in seconds before release. Defaults to 0.5. */
  duration?: number;
}

export interface ChordOptions extends NoteOptions {
  /** Slight arpeggiated offset between chord notes in seconds. Defaults to 0.02. */
  strumSeconds?: number;
}

const MIN_EXP_VALUE = 0.0001;

/**
 * Converts a standard MIDI note number (0..127, A4 = 69 = 440 Hz) to frequency in Hz.
 */
export function midiToFreq(note: number): number {
  const clamped = Math.max(0, Math.min(127, note));
  return 440 * Math.pow(2, (clamped - 69) / 12);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Deterministic PRNG (Mulberry32) used for generating smooth stereo reverb
 * impulse responses and breath/percussion noise buffers without Math.random jitter.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a warm, silky 90s General-MIDI style stereo hall reverb impulse response
 * with gentle early reflections and high-frequency damping.
 */
function createReverbImpulse(ctx: AudioContext, durationSeconds = 2.2): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const rand = createSeededRandom(0x02b15a7);

  const earlyTapTimes = [0.013, 0.024, 0.037, 0.052, 0.071];
  const earlyTapGains = [0.34, 0.26, 0.21, 0.16, 0.12];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;
    // Slight L/R filter coefficient variance widens the stereo field organically
    const lpAlpha = ch === 0 ? 0.24 : 0.21;

    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const decay = Math.pow(1 - progress, 2.75);
      // Soft fade-in over first ~12ms avoids metallic slapback on plucks
      const attackFade = Math.min(1, i / (sampleRate * 0.012));
      const white = rand() * 2 - 1;
      lpState += lpAlpha * (white - lpState);
      data[i] = lpState * decay * attackFade * 0.65;
    }

    // Add gentle diffused early reflections
    for (let t = 0; t < earlyTapTimes.length; t++) {
      const offset = ch === 0 ? 0 : 0.0028 * (t + 1);
      const sampleIndex = Math.floor((earlyTapTimes[t] + offset) * sampleRate);
      if (sampleIndex >= 0 && sampleIndex < length) {
        const sign = (t + ch) % 2 === 0 ? 1 : -1;
        data[sampleIndex] += sign * earlyTapGains[t] * 0.35;
      }
    }
  }

  return buffer;
}

/**
 * Generates a short mono noise buffer shared by flute breath and soft frame drum slaps.
 */
function createNoiseBuffer(ctx: AudioContext, durationSeconds = 1.0): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rand = createSeededRandom(0x51a7f00d);

  // Subtle pink-ish smoothing so breath & drum attacks stay warm
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = rand() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = clamp((b0 + b1 + b2 + white * 0.1848) * 0.16, -1, 1);
  }
  return buffer;
}

/**
 * Pure Web Audio API 90s General-MIDI / OPL3-inspired synthesizer with
 * FM + filtered subtractive voices, stereo algorithmic reverb, and musical SFX cues.
 */
export class MidiSynth {
  private readonly ctx: AudioContext;
  private readonly dryBus: GainNode;
  private readonly reverbSendBus: GainNode;
  private readonly convolver: ConvolverNode;
  private readonly wetGain: GainNode;
  private readonly dryGain: GainNode;
  private readonly masterGain: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private readonly noiseBuffer: AudioBuffer;
  private disposed = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;

    this.dryBus = ctx.createGain();
    this.reverbSendBus = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.masterGain = ctx.createGain();

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = createReverbImpulse(ctx, 2.2);

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.knee.value = 18;
    this.limiter.ratio.value = 4;
    this.limiter.attack.value = 0.008;
    this.limiter.release.value = 0.16;

    this.dryGain.gain.value = 0.85;
    this.wetGain.gain.value = 0.28;
    this.masterGain.gain.value = 0.65;

    // Routing:
    // voices -> dryBus -> dryGain ----\
    //                                  +-> masterGain -> limiter -> destination
    // voices -> reverbSendBus -> convolver -> wetGain -/
    this.dryBus.connect(this.dryGain);
    this.reverbSendBus.connect(this.convolver);
    this.convolver.connect(this.wetGain);

    this.dryGain.connect(this.masterGain);
    this.wetGain.connect(this.masterGain);
    this.masterGain.connect(this.limiter);
    this.limiter.connect(ctx.destination);

    this.noiseBuffer = createNoiseBuffer(ctx, 0.8);
  }

  public setMasterGain(gain: number, rampSeconds = 0.06): void {
    if (this.disposed) return;
    const clamped = clamp(gain, 0, 1);
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(clamped, now + Math.max(0.005, rampSeconds));
  }

  public setReverbMix(wet: number, rampSeconds = 0.35): void {
    if (this.disposed) return;
    const clampedWet = clamp(wet, 0.05, 0.85);
    const dry = clamp(1 - clampedWet * 0.35, 0.45, 0.95);
    const now = this.ctx.currentTime;
    const ramp = Math.max(0.01, rampSeconds);

    this.wetGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.setValueAtTime(this.wetGain.gain.value, now);
    this.wetGain.gain.linearRampToValueAtTime(clampedWet, now + ramp);

    this.dryGain.gain.cancelScheduledValues(now);
    this.dryGain.gain.setValueAtTime(this.dryGain.gain.value, now);
    this.dryGain.gain.linearRampToValueAtTime(dry, now + ramp);
  }

  public playNote(instrument: MidiInstrument, midiNote: number, options: NoteOptions = {}): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    const startTime = Math.max(now, options.startTime ?? now);
    const velocity = clamp(options.velocity ?? 0.5, 0.01, 1);
    const duration = Math.max(0.04, options.duration ?? 0.5);
    const pan = clamp(options.pan ?? 0, -1, 1);
    const freq = midiToFreq(midiNote);

    switch (instrument) {
      case 'harp':
        this.triggerHarp(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.48);
        break;
      case 'flute':
        this.triggerFlute(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.52);
        break;
      case 'marimba':
        this.triggerMarimba(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.25);
        break;
      case 'harpsichord':
        this.triggerHarpsichord(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.38);
        break;
      case 'strings':
        this.triggerStrings(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.65);
        break;
      case 'epiano':
        this.triggerEPiano(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.45);
        break;
      case 'spacepad':
        this.triggerSpacePad(freq, startTime, duration, velocity, pan, options.reverbSend ?? 0.78);
        break;
      case 'drum':
        this.triggerDrum(freq, startTime, velocity, pan, options.reverbSend ?? 0.22);
        break;
    }
  }

  public playChord(
    instrument: MidiInstrument,
    midiNotes: number[],
    options: ChordOptions = {},
  ): void {
    if (this.disposed || midiNotes.length === 0) return;
    const baseStart = Math.max(this.ctx.currentTime, options.startTime ?? this.ctx.currentTime);
    const strum = options.strumSeconds ?? 0.02;
    const basePan = options.pan ?? 0;

    for (let i = 0; i < midiNotes.length; i++) {
      const spread = midiNotes.length > 1 ? ((i / (midiNotes.length - 1)) - 0.5) * 0.24 : 0;
      this.playNote(instrument, midiNotes[i], {
        velocity: options.velocity,
        duration: options.duration,
        reverbSend: options.reverbSend,
        startTime: baseStart + i * strum,
        pan: clamp(basePan + spread, -1, 1),
      });
    }
  }

  /**
   * Plays charming, non-jarring short MIDI motifs for Orbis gameplay events.
   */
  public playCue(cue: SoundCue): void {
    if (this.disposed) return;
    const t = this.ctx.currentTime + 0.01;

    switch (cue) {
      case 'terraform': {
        // Warm rising earth swell: soft drum thud + ascending D major harp arpeggio
        this.playNote('drum', 43, { startTime: t, velocity: 0.34, pan: -0.08 });
        const notes = [50, 57, 62, 66]; // D3 A3 D4 F#4
        notes.forEach((n, idx) => {
          this.playNote('harp', n, {
            startTime: t + idx * 0.065,
            duration: 0.55,
            velocity: 0.28 + idx * 0.03,
            pan: -0.25 + idx * 0.16,
            reverbSend: 0.55,
          });
        });
        break;
      }

      case 'resource': {
        // Cheerful wooden marimba & harp sparkle (G major triad + octave)
        const notes = [67, 71, 74, 79]; // G4 B4 D5 G5
        notes.forEach((n, idx) => {
          this.playNote('marimba', n, {
            startTime: t + idx * 0.055,
            duration: 0.26,
            velocity: 0.32,
            pan: -0.2 + idx * 0.14,
            reverbSend: 0.32,
          });
        });
        this.playNote('harp', 79, {
          startTime: t + 0.165,
          duration: 0.5,
          velocity: 0.24,
          pan: 0.22,
          reverbSend: 0.6,
        });
        break;
      }

      case 'new_civ': {
        // Noble warm fanfare: C major pad + flute/harp fifth motif
        this.playChord('strings', [48, 55, 64], {
          startTime: t,
          duration: 1.05,
          velocity: 0.2,
          strumSeconds: 0.03,
          reverbSend: 0.65,
        });
        const melody = [60, 67, 69, 72]; // C4 G4 A4 C5
        melody.forEach((n, idx) => {
          this.playNote('flute', n, {
            startTime: t + idx * 0.11,
            duration: idx === melody.length - 1 ? 0.6 : 0.22,
            velocity: 0.3,
            pan: -0.15 + idx * 0.1,
            reverbSend: 0.58,
          });
          this.playNote('harp', n, {
            startTime: t + idx * 0.11,
            duration: 0.45,
            velocity: 0.22,
            pan: 0.15 - idx * 0.08,
          });
        });
        break;
      }

      case 'gift': {
        // Gentle shimmering blessing chime with FM Rhodes + harp
        const chime = [76, 80, 83, 88]; // E5 G#5 B5 E6
        chime.forEach((n, idx) => {
          this.playNote('epiano', n, {
            startTime: t + idx * 0.055,
            duration: 0.55,
            velocity: 0.24,
            pan: -0.24 + idx * 0.16,
            reverbSend: 0.62,
          });
        });
        this.playNote('harp', 64, {
          startTime: t,
          duration: 0.65,
          velocity: 0.22,
          pan: 0,
          reverbSend: 0.55,
        });
        break;
      }

      case 'build': {
        // Cozy craftsman wood cadence: soft drum + marimba fifth
        this.playNote('drum', 52, { startTime: t, velocity: 0.26, pan: -0.1 });
        this.playNote('marimba', 60, { startTime: t + 0.02, duration: 0.22, velocity: 0.34, pan: -0.12 });
        this.playNote('marimba', 67, { startTime: t + 0.11, duration: 0.3, velocity: 0.36, pan: 0.14 });
        this.playNote('harp', 72, { startTime: t + 0.18, duration: 0.4, velocity: 0.22, pan: 0.2 });
        break;
      }

      case 'birth': {
        // Tender lullaby lift: soft flute + delicate harp harmonic
        this.playNote('harp', 69, { startTime: t, duration: 0.42, velocity: 0.24, pan: -0.15 });
        this.playNote('harp', 73, { startTime: t + 0.09, duration: 0.46, velocity: 0.24, pan: 0.05 });
        this.playNote('flute', 76, {
          startTime: t + 0.16,
          duration: 0.42,
          velocity: 0.24,
          pan: 0.18,
          reverbSend: 0.6,
        });
        break;
      }

      case 'poke': {
        // Friendly little two-note wooden plink
        this.playNote('marimba', 76, { startTime: t, duration: 0.14, velocity: 0.26, pan: -0.06 });
        this.playNote('harp', 79, { startTime: t + 0.055, duration: 0.24, velocity: 0.24, pan: 0.1 });
        break;
      }

      case 'milestone': {
        // Golden celebratory cascade: D major9 harp + strings + bright flute peak
        this.playChord('strings', [50, 57, 62, 66], {
          startTime: t,
          duration: 1.35,
          velocity: 0.2,
          strumSeconds: 0.025,
          reverbSend: 0.7,
        });
        const fanfare = [62, 66, 69, 74, 76, 78]; // D4 F#4 A4 D5 E5 F#5
        fanfare.forEach((n, idx) => {
          this.playNote('harp', n, {
            startTime: t + idx * 0.075,
            duration: 0.72,
            velocity: 0.25 + idx * 0.02,
            pan: -0.35 + idx * 0.14,
            reverbSend: 0.62,
          });
        });
        this.playNote('flute', 78, {
          startTime: t + 0.38,
          duration: 0.75,
          velocity: 0.28,
          pan: 0.1,
          reverbSend: 0.68,
        });
        break;
      }

      case 'sacrifice': {
        // Sacred ascending golden harp + shimmering spacepad offering chord (F lydian)
        this.playChord('spacepad', [53, 60, 64, 69], {
          startTime: t,
          duration: 1.5,
          velocity: 0.22,
          strumSeconds: 0.03,
          reverbSend: 0.8,
        });
        const notes = [65, 69, 72, 76, 81]; // F4 A4 C5 E5 A5
        notes.forEach((n, idx) => {
          this.playNote('harp', n, {
            startTime: t + idx * 0.08,
            duration: 0.75,
            velocity: 0.28 + idx * 0.02,
            pan: -0.3 + idx * 0.15,
            reverbSend: 0.72,
          });
        });
        break;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.dryBus.disconnect();
      this.reverbSendBus.disconnect();
      this.convolver.disconnect();
      this.dryGain.disconnect();
      this.wetGain.disconnect();
      this.masterGain.disconnect();
      this.limiter.disconnect();
    } catch {
      // Ignore disconnect errors on already-closed contexts
    }
  }

  // ---------------------------------------------------------------------------
  // Voice Routing Helper
  // ---------------------------------------------------------------------------

  private createVoiceOutput(
    pan: number,
    reverbSend: number,
  ): { input: GainNode; cleanup: () => void } {
    const input = this.ctx.createGain();
    const reverbTap = this.ctx.createGain();
    reverbTap.gain.value = clamp(reverbSend, 0, 1);

    let panNode: StereoPannerNode | null = null;
    if (typeof this.ctx.createStereoPanner === 'function') {
      panNode = this.ctx.createStereoPanner();
      panNode.pan.value = clamp(pan, -1, 1);
      input.connect(panNode);
      panNode.connect(this.dryBus);
      panNode.connect(reverbTap);
    } else {
      input.connect(this.dryBus);
      input.connect(reverbTap);
    }

    reverbTap.connect(this.reverbSendBus);

    const cleanup = () => {
      try {
        input.disconnect();
        if (panNode) panNode.disconnect();
        reverbTap.disconnect();
      } catch {
        // Safe cleanup
      }
    };

    return { input, cleanup };
  }

  // ---------------------------------------------------------------------------
  // 8 Warm 90s General-MIDI / OPL3-Style Instrument Voices
  // ---------------------------------------------------------------------------

  private triggerHarp(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Plucked nylon/lute character: warm triangle carrier + brief 2:1 FM pluck shimmer
    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(freq, startTime);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 2, startTime);
    modGain.gain.setValueAtTime(freq * 0.9 * velocity, startTime);
    modGain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + 0.14);

    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(Math.min(11000, freq * 7.5), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), startTime + Math.min(0.65, duration + 0.25));

    const peak = velocity * 0.34;
    const totalLen = Math.max(0.45, duration + 0.45);
    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(peak * 0.28, startTime + 0.18);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + totalLen);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(env);
    env.connect(out.input);

    carrier.start(startTime);
    mod.start(startTime);
    const stopAt = startTime + totalLen + 0.04;
    carrier.stop(stopAt);
    mod.stop(stopAt);
    carrier.onended = out.cleanup;
  }

  private triggerFlute(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const bodyOsc = this.ctx.createOscillator();
    const overtoneOsc = this.ctx.createOscillator();
    const overtoneGain = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const breathSrc = this.ctx.createBufferSource();
    const breathFilter = this.ctx.createBiquadFilter();
    const breathGain = this.ctx.createGain();
    const toneFilter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Soft breathy panflute with gentle delayed vibrato
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(freq * 0.992, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.045);

    overtoneOsc.type = 'triangle';
    overtoneOsc.frequency.setValueAtTime(freq * 2, startTime);
    overtoneGain.gain.value = 0.11;

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.1, startTime);
    lfoGain.gain.setValueAtTime(0.01, startTime);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.0075, startTime + Math.min(0.28, duration * 0.6));

    // Gentle airy breath chiff on attack
    breathSrc.buffer = this.noiseBuffer;
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(Math.min(6000, freq * 2.6), startTime);
    breathFilter.Q.value = 2.4;

    breathGain.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    breathGain.gain.linearRampToValueAtTime(velocity * 0.12, startTime + 0.035);
    breathGain.gain.exponentialRampToValueAtTime(velocity * 0.025, startTime + Math.min(0.22, duration));
    breathGain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + duration + 0.12);

    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(Math.min(5200, freq * 4.2), startTime);

    const attack = Math.min(0.09, duration * 0.3);
    const release = 0.24;
    const peak = velocity * 0.26;
    const endTime = startTime + duration + release;

    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + attack);
    env.gain.setValueAtTime(peak * 0.9, startTime + duration);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, endTime);

    lfo.connect(lfoGain);
    lfoGain.connect(bodyOsc.frequency);
    bodyOsc.connect(toneFilter);
    overtoneOsc.connect(overtoneGain);
    overtoneGain.connect(toneFilter);
    toneFilter.connect(env);

    breathSrc.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(out.input);
    env.connect(out.input);

    const stopAt = endTime + 0.04;
    bodyOsc.start(startTime);
    overtoneOsc.start(startTime);
    lfo.start(startTime);
    breathSrc.start(startTime);

    bodyOsc.stop(stopAt);
    overtoneOsc.stop(stopAt);
    lfo.stop(stopAt);
    breathSrc.stop(Math.min(stopAt, startTime + 0.78));
    bodyOsc.onended = out.cleanup;
  }

  private triggerMarimba(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const fundOsc = this.ctx.createOscillator();
    const barOsc = this.ctx.createOscillator();
    const barGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Wooden mallet resonance: warm sine fundamental + fast-decaying 4th harmonic bar knock
    fundOsc.type = 'sine';
    fundOsc.frequency.setValueAtTime(freq, startTime);

    barOsc.type = 'sine';
    barOsc.frequency.setValueAtTime(freq * 4, startTime);
    barGain.gain.setValueAtTime(velocity * 0.14, startTime);
    barGain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + 0.055);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(7200, freq * 5.2), startTime);

    const decayTime = Math.min(0.45, Math.max(0.18, duration * 0.85));
    const peak = velocity * 0.38;

    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(peak * 0.22, startTime + 0.09);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + decayTime);

    fundOsc.connect(env);
    barOsc.connect(barGain);
    barGain.connect(filter);
    filter.connect(out.input);
    env.connect(out.input);

    const stopAt = startTime + decayTime + 0.04;
    fundOsc.start(startTime);
    barOsc.start(startTime);
    fundOsc.stop(stopAt);
    barOsc.stop(startTime + 0.08);
    fundOsc.onended = out.cleanup;
  }

  private triggerHarpsichord(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const saw = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Bright baroque quill-pluck: sawtooth + crisp 3:1 FM metallic shimmer
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(freq, startTime);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3, startTime);
    modGain.gain.setValueAtTime(freq * 0.65 * velocity, startTime);
    modGain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + 0.09);

    filter.type = 'lowpass';
    filter.Q.value = 2.0;
    filter.frequency.setValueAtTime(Math.min(10500, freq * 8.5), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 2.5), startTime + Math.min(0.45, duration + 0.15));

    const decayTime = Math.max(0.28, Math.min(0.85, duration + 0.22));
    const peak = velocity * 0.22;

    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(peak * 0.38, startTime + 0.12);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + decayTime);

    mod.connect(modGain);
    modGain.connect(saw.frequency);
    saw.connect(filter);
    filter.connect(env);
    env.connect(out.input);

    const stopAt = startTime + decayTime + 0.04;
    saw.start(startTime);
    mod.start(startTime);
    saw.stop(stopAt);
    mod.stop(stopAt);
    saw.onended = out.cleanup;
  }

  private triggerStrings(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const oscSub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Warm 90s ensemble strings: detuned sawtooth pair + gentle triangle reinforcement
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, startTime);
    oscA.detune.setValueAtTime(-7, startTime);

    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq, startTime);
    oscB.detune.setValueAtTime(7.5, startTime);

    oscSub.type = 'triangle';
    oscSub.frequency.setValueAtTime(freq, startTime);
    subGain.gain.value = 0.45;

    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(Math.max(650, freq * 2.1), startTime);
    filter.frequency.linearRampToValueAtTime(Math.min(3400, freq * 3.6), startTime + Math.min(0.45, duration * 0.5));
    filter.frequency.linearRampToValueAtTime(Math.max(550, freq * 1.8), startTime + duration + 0.55);

    const attack = Math.min(0.32, Math.max(0.12, duration * 0.3));
    const release = 0.65;
    const peak = velocity * 0.15;
    const endTime = startTime + duration + release;

    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + attack);
    env.gain.setValueAtTime(peak * 0.88, startTime + duration);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, endTime);

    oscA.connect(filter);
    oscB.connect(filter);
    oscSub.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(out.input);

    const stopAt = endTime + 0.05;
    oscA.start(startTime);
    oscB.start(startTime);
    oscSub.start(startTime);
    oscA.stop(stopAt);
    oscB.stop(stopAt);
    oscSub.stop(stopAt);
    oscA.onended = out.cleanup;
  }

  private triggerEPiano(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const carrier = this.ctx.createOscillator();
    const tineMod = this.ctx.createOscillator();
    const tineGain = this.ctx.createGain();
    const warmMod = this.ctx.createOscillator();
    const warmGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    // Classic FM Rhodes electric piano: sine carrier + bright bell-tine transient + warm 1:1 FM body
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);

    // 7:1 tine sparkle (decays swiftly)
    tineMod.type = 'sine';
    tineMod.frequency.setValueAtTime(freq * 7, startTime);
    tineGain.gain.setValueAtTime(freq * 1.15 * velocity, startTime);
    tineGain.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + 0.16);

    // 1:1 warm FM bell body
    warmMod.type = 'sine';
    warmMod.frequency.setValueAtTime(freq, startTime);
    warmGain.gain.setValueAtTime(freq * 0.55 * velocity, startTime);
    warmGain.gain.exponentialRampToValueAtTime(freq * 0.08 * velocity + MIN_EXP_VALUE, startTime + Math.max(0.35, duration));

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(6800, freq * 6.5), startTime);

    const release = 0.42;
    const peak = velocity * 0.28;
    const endTime = startTime + duration + release;

    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(peak * 0.52, startTime + 0.22);
    env.gain.setValueAtTime(peak * 0.45, startTime + duration);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, endTime);

    tineMod.connect(tineGain);
    tineGain.connect(carrier.frequency);
    warmMod.connect(warmGain);
    warmGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(env);
    env.connect(out.input);

    const stopAt = endTime + 0.04;
    carrier.start(startTime);
    tineMod.start(startTime);
    warmMod.start(startTime);
    carrier.stop(stopAt);
    tineMod.stop(startTime + 0.2);
    warmMod.stop(stopAt);
    carrier.onended = out.cleanup;
  }

  private triggerSpacePad(
    freq: number,
    startTime: number,
    duration: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const oscMain = this.ctx.createOscillator();
    const oscDetune = this.ctx.createOscillator();
    const oscCrystal = this.ctx.createOscillator();
    const crystalGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const filterLfo = this.ctx.createOscillator();
    const filterLfoGain = this.ctx.createGain();
    const env = this.ctx.createGain();

    // Shimmering crystal synth pad: detuned sine/triangle + octave crystalline harmonic + slow filter drift
    oscMain.type = 'sine';
    oscMain.frequency.setValueAtTime(freq, startTime);

    oscDetune.type = 'triangle';
    oscDetune.frequency.setValueAtTime(freq, startTime);
    oscDetune.detune.setValueAtTime(9, startTime);

    oscCrystal.type = 'sine';
    oscCrystal.frequency.setValueAtTime(freq * 2, startTime);
    oscCrystal.detune.setValueAtTime(-5, startTime);
    crystalGain.gain.value = 0.24;

    filter.type = 'lowpass';
    filter.Q.value = 2.4;
    const baseCutoff = Math.min(4800, Math.max(900, freq * 3.8));
    filter.frequency.setValueAtTime(baseCutoff, startTime);

    filterLfo.type = 'sine';
    filterLfo.frequency.setValueAtTime(0.45, startTime);
    filterLfoGain.gain.value = baseCutoff * 0.28;

    const attack = Math.min(0.45, Math.max(0.16, duration * 0.35));
    const release = 0.95;
    const peak = velocity * 0.2;
    const endTime = startTime + duration + release;

    env.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + attack);
    env.gain.setValueAtTime(peak * 0.85, startTime + duration);
    env.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, endTime);

    filterLfo.connect(filterLfoGain);
    filterLfoGain.connect(filter.frequency);

    oscMain.connect(filter);
    oscDetune.connect(filter);
    oscCrystal.connect(crystalGain);
    crystalGain.connect(filter);
    filter.connect(env);
    env.connect(out.input);

    const stopAt = endTime + 0.05;
    oscMain.start(startTime);
    oscDetune.start(startTime);
    oscCrystal.start(startTime);
    filterLfo.start(startTime);

    oscMain.stop(stopAt);
    oscDetune.stop(stopAt);
    oscCrystal.stop(stopAt);
    filterLfo.stop(stopAt);
    oscMain.onended = out.cleanup;
  }

  private triggerDrum(
    freq: number,
    startTime: number,
    velocity: number,
    pan: number,
    reverbSend: number,
  ): void {
    const out = this.createVoiceOutput(pan, reverbSend);
    const bodyOsc = this.ctx.createOscillator();
    const bodyEnv = this.ctx.createGain();
    const slapSrc = this.ctx.createBufferSource();
    const slapFilter = this.ctx.createBiquadFilter();
    const slapEnv = this.ctx.createGain();

    // Soft tribal frame/wood drum: tuned membrane pitch-drop + gentle hand-slap transient
    const baseFreq = clamp(freq, 58, 220);
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(baseFreq * 1.55, startTime);
    bodyOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, startTime + 0.14);

    const bodyPeak = velocity * 0.36;
    bodyEnv.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    bodyEnv.gain.linearRampToValueAtTime(bodyPeak, startTime + 0.005);
    bodyEnv.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + 0.22);

    slapSrc.buffer = this.noiseBuffer;
    slapFilter.type = 'bandpass';
    slapFilter.frequency.setValueAtTime(baseFreq * 6.5, startTime);
    slapFilter.Q.value = 1.6;

    slapEnv.gain.setValueAtTime(MIN_EXP_VALUE, startTime);
    slapEnv.gain.linearRampToValueAtTime(velocity * 0.14, startTime + 0.003);
    slapEnv.gain.exponentialRampToValueAtTime(MIN_EXP_VALUE, startTime + 0.045);

    bodyOsc.connect(bodyEnv);
    bodyEnv.connect(out.input);
    slapSrc.connect(slapFilter);
    slapFilter.connect(slapEnv);
    slapEnv.connect(out.input);

    bodyOsc.start(startTime);
    slapSrc.start(startTime);
    bodyOsc.stop(startTime + 0.25);
    slapSrc.stop(startTime + 0.06);
    bodyOsc.onended = out.cleanup;
  }
}
