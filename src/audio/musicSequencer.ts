import type { SoundCue } from '../sim/engine';
import { MidiSynth, type MidiInstrument } from './midiSynth';

export type MusicMood = 'calm' | 'golden' | 'crisis';

export interface MusicContextOptions {
  /** Current civilization epoch from 1 (Urzeit) to 6 (Raumfahrt). */
  epoch: number;
  /** Camera zoom factor: 0 = close top-down over village, 1 = far out in space. */
  orbitalFactor: number;
  /** Optional emotional shading of the soundtrack. */
  mood?: MusicMood;
}

interface EpochPalette {
  epoch: number;
  shortName: string;
  titles: [string, string, string];
  bpm: number;
  rootMidi: number;
  /** Intervals in semitones above rootMidi for calm/golden moods. */
  scale: number[];
  /** Modal/minor-inflected intervals for crisis mood. */
  crisisScale: number[];
  lead: MidiInstrument;
  counter: MidiInstrument;
  pad: MidiInstrument;
  /** Relative percussion loudness in [0, 1]. */
  drumWeight: number;
  /** 4-bar harmonic progression expressed as scale degree offsets. */
  chordRoots: [number, number, number, number];
}

interface MotifPattern {
  /** 16 eighth-note steps (2 bars), value is scale degree offset or null for rest. */
  melodyA: Array<number | null>;
  /** 16 eighth-note steps (bars 3-4) for phrasing answer. */
  melodyB: Array<number | null>;
  /** 8 eighth-note steps (1 bar repeating) for counter-arpeggio degree offsets. */
  arp: Array<number | null>;
  /** 8 eighth-note steps (1 bar repeating) for gentle drum accents ('K' low, 'T' mid, null rest). */
  drums: Array<'K' | 'T' | null>;
  /** Duration multiplier for lead notes. */
  legato: number;
}

const EPOCH_PALETTES: Record<number, EpochPalette> = {
  1: {
    epoch: 1,
    shortName: 'Urzeit',
    titles: [
      'Urzeit — Morgen über dem Tal',
      'Urzeit — Tanz ums Lagerfeuer',
      'Urzeit — Wind in den Farnen',
    ],
    bpm: 86,
    rootMidi: 62, // D4
    scale: [0, 2, 4, 7, 9], // Warm D major pentatonic
    crisisScale: [0, 2, 3, 7, 8], // Poignant D minor pentatonic
    lead: 'flute',
    counter: 'harp',
    pad: 'strings',
    drumWeight: 0.85,
    chordRoots: [0, 3, 4, 2],
  },
  2: {
    epoch: 2,
    shortName: 'Agrarzeit',
    titles: [
      'Agrarzeit — Goldene Ähren',
      'Agrarzeit — Lied der Ernte',
      'Agrarzeit — Flüsse im Sonnenschein',
    ],
    bpm: 94,
    rootMidi: 67, // G4
    scale: [0, 2, 4, 5, 7, 9, 11], // G major
    crisisScale: [0, 2, 3, 5, 7, 9, 10], // G dorian
    lead: 'harp',
    counter: 'marimba',
    pad: 'strings',
    drumWeight: 0.72,
    chordRoots: [0, 3, 4, 0],
  },
  3: {
    epoch: 3,
    shortName: 'Antike',
    titles: [
      'Antike — Marmor & Säulenhallen',
      'Antike — Hof der Gelehrten',
      'Antike — Segel am Horizont',
    ],
    bpm: 102,
    rootMidi: 60, // C4
    scale: [0, 2, 4, 5, 7, 9, 11], // C major / baroque clarity
    crisisScale: [0, 2, 3, 5, 7, 8, 10], // C natural minor
    lead: 'harpsichord',
    counter: 'harp',
    pad: 'strings',
    drumWeight: 0.45,
    chordRoots: [0, 4, 5, 3],
  },
  4: {
    epoch: 4,
    shortName: 'Industriezeit',
    titles: [
      'Industriezeit — Uhrwerk & Dampf',
      'Industriezeit — Brücken aus Eisen',
      'Industriezeit — Pulsschlag der Werkstatt',
    ],
    bpm: 108,
    rootMidi: 57, // A3
    scale: [0, 2, 4, 5, 7, 9, 10], // A mixolydian — driving, warm mechanical folk
    crisisScale: [0, 2, 3, 5, 7, 8, 10], // A minor
    lead: 'marimba',
    counter: 'harpsichord',
    pad: 'strings',
    drumWeight: 0.9,
    chordRoots: [0, 6, 3, 4],
  },
  5: {
    epoch: 5,
    shortName: 'Moderne',
    titles: [
      'Moderne — Lichter der Metropole',
      'Moderne — Glas und Abendrot',
      'Moderne — Wellen des Fortschritts',
    ],
    bpm: 96,
    rootMidi: 65, // F4
    scale: [0, 2, 4, 6, 7, 9, 11], // F lydian — optimistic modern Rhodes color
    crisisScale: [0, 2, 3, 5, 7, 9, 10], // F dorian
    lead: 'epiano',
    counter: 'marimba',
    pad: 'strings',
    drumWeight: 0.6,
    chordRoots: [0, 4, 5, 3],
  },
  6: {
    epoch: 6,
    shortName: 'Raumfahrt',
    titles: [
      'Raumfahrt — Sternenstaub-Walzer',
      'Raumfahrt — Gesang der Umlaufbahn',
      'Raumfahrt — Ferne Horizonte',
    ],
    bpm: 76,
    rootMidi: 64, // E4
    scale: [0, 2, 4, 6, 7, 9, 11], // E lydian — celestial shimmer
    crisisScale: [0, 2, 3, 5, 7, 8, 10], // E aeolian
    lead: 'spacepad',
    counter: 'harp',
    pad: 'spacepad',
    drumWeight: 0.2,
    chordRoots: [0, 4, 2, 5],
  },
};

const MOTIF_PATTERNS: [MotifPattern, MotifPattern, MotifPattern] = [
  // Motif 0: Pastoral & lyrical — breathing phrases over warm chords
  {
    melodyA: [0, null, 2, 4, 5, null, 4, 2, 3, null, 2, 1, 0, null, null, null],
    melodyB: [2, null, 4, 5, 7, null, 5, 4, 3, null, 4, 2, 0, null, null, null],
    arp: [0, 2, 4, 2, 0, 4, 2, 4],
    drums: ['K', null, null, 'T', 'K', null, 'T', null],
    legato: 1.35,
  },
  // Motif 1: Playful village dance — lively rhythmic bounces
  {
    melodyA: [0, 2, 4, null, 2, 4, 5, null, 4, 2, 3, 2, 1, null, 0, null],
    melodyB: [4, 5, 7, null, 5, 4, 2, null, 3, 4, 2, 1, 2, null, 0, null],
    arp: [0, null, 2, 4, 0, 4, 2, null],
    drums: ['K', null, 'T', null, 'K', 'T', null, 'T'],
    legato: 0.92,
  },
  // Motif 2: Contemplative & airy — wide floating intervals
  {
    melodyA: [4, null, null, 2, 0, null, 4, null, 5, null, null, 4, 2, null, null, null],
    melodyB: [7, null, null, 5, 4, null, 2, null, 3, null, 2, null, 0, null, null, null],
    arp: [0, 4, 7, null, 4, 2, 4, null],
    drums: ['K', null, null, null, null, null, 'T', null],
    legato: 1.85,
  },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

/**
 * Adaptive Web Audio API MIDI-style music sequencer and sound-effects coordinator for Orbis.
 * Safely no-ops in headless/Node test environments where AudioContext is unavailable.
 */
export class MidiMusicEngine {
  private ctx: AudioContext | null = null;
  private synth: MidiSynth | null = null;
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;

  private playing = false;
  private muted = false;
  private volume = 0.65;
  private disposed = false;

  private epoch = 1;
  private orbitalFactor = 0.25;
  private mood: MusicMood = 'calm';
  private motifIndex = 0;

  private currentStep = 0;
  private cycleCount = 0;
  private nextStepTime = 0;

  private readonly lookaheadMs = 50;
  private readonly scheduleAheadSeconds = 0.16;

  public start(): void {
    if (this.disposed) return;
    const ready = this.ensureAudioReady();
    this.playing = true;

    if (!ready || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay restriction before user gesture — will resume on next interaction
      });
    }

    this.applyAudioParameters(0.08);
    if (this.schedulerTimer === null) {
      this.nextStepTime = this.ctx.currentTime + 0.05;
      this.schedulerTimer = globalThis.setInterval(() => this.schedulerTick(), this.lookaheadMs);
    }
  }

  public stop(): void {
    this.playing = false;
    if (this.schedulerTimer !== null) {
      globalThis.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted && this.playing) {
      this.ensureAudioReady();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (this.ctx && this.schedulerTimer === null) {
        this.nextStepTime = this.ctx.currentTime + 0.05;
        this.schedulerTimer = globalThis.setInterval(() => this.schedulerTick(), this.lookaheadMs);
      }
    }
    this.applyAudioParameters(0.05);
  }

  /**
   * Toggles mute state and lazily initializes/starts playback on user gesture when unmuting.
   * Returns the new muted state.
   */
  public toggleMute(): boolean {
    if (this.muted) {
      this.muted = false;
      if (!this.playing) {
        this.start();
      } else {
        this.setMuted(false);
      }
    } else {
      this.setMuted(true);
    }
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public setVolume(vol: number): void {
    this.volume = clamp(vol, 0, 1);
    this.applyAudioParameters(0.05);
  }

  public getVolume(): number {
    return this.volume;
  }

  public setContext(opts: MusicContextOptions): void {
    this.epoch = clamp(Math.round(opts.epoch), 1, 6);
    this.orbitalFactor = clamp(opts.orbitalFactor, 0, 1);
    if (opts.mood) {
      this.mood = opts.mood;
    }
    this.applyReverbForOrbit();
  }

  /**
   * Cycles between 3 procedural melodic motifs and returns the current German track title.
   */
  public nextMotif(): string {
    this.motifIndex = (this.motifIndex + 1) % MOTIF_PATTERNS.length;
    this.currentStep = 0;
    return this.getCurrentTrackLabel();
  }

  public getCurrentTrackLabel(): string {
    const palette = this.getPalette();
    return palette.titles[this.motifIndex];
  }

  public playCue(cue: SoundCue): void {
    if (this.disposed || this.muted) return;
    if (!this.ensureAudioReady() || !this.ctx || !this.synth) return;

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.applyAudioParameters(0.02);
    this.synth.playCue(cue);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;

    if (this.synth) {
      this.synth.dispose();
      this.synth = null;
    }
    if (this.ctx) {
      const closingCtx = this.ctx;
      this.ctx = null;
      void closingCtx.close().catch(() => {});
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Audio Lifecycle & Adaptive Mixing
  // ---------------------------------------------------------------------------

  private ensureAudioReady(): boolean {
    if (this.disposed) return false;
    if (this.ctx && this.synth) return true;

    const Ctor = getAudioContextConstructor();
    if (!Ctor) return false;

    try {
      this.ctx = new Ctor();
      this.synth = new MidiSynth(this.ctx);
      this.applyAudioParameters(0.01);
      this.applyReverbForOrbit(0.01);
      return true;
    } catch {
      this.ctx = null;
      this.synth = null;
      return false;
    }
  }

  private applyAudioParameters(rampSeconds: number): void {
    if (!this.synth) return;
    const targetGain = this.muted ? 0 : this.volume;
    this.synth.setMasterGain(targetGain, rampSeconds);
  }

  private applyReverbForOrbit(rampSeconds = 0.45): void {
    if (!this.synth) return;
    // Near village (0): warm intimate room (~0.22); far in orbit (1): lush cosmic hall (~0.66)
    const moodBonus = this.mood === 'golden' ? 0.05 : 0;
    const epochBonus = this.epoch === 6 ? 0.12 : 0;
    const wet = clamp(0.22 + this.orbitalFactor * 0.44 + moodBonus + epochBonus, 0.18, 0.78);
    this.synth.setReverbMix(wet, rampSeconds);
  }

  private getPalette(): EpochPalette {
    return EPOCH_PALETTES[this.epoch] ?? EPOCH_PALETTES[1];
  }

  private getActiveScale(palette: EpochPalette): number[] {
    return this.mood === 'crisis' ? palette.crisisScale : palette.scale;
  }

  private scaleDegreeToMidi(palette: EpochPalette, degree: number, octaveShift = 0): number {
    const scale = this.getActiveScale(palette);
    const len = scale.length;
    const wrappedIndex = ((degree % len) + len) % len;
    const octaves = Math.floor(degree / len) + octaveShift;
    return palette.rootMidi + octaves * 12 + scale[wrappedIndex];
  }

  private getStepDurationSeconds(palette: EpochPalette): number {
    let tempoFactor = 1;
    if (this.mood === 'golden') tempoFactor = 1.05;
    else if (this.mood === 'crisis') tempoFactor = 0.94;
    // Slight unhurried cosmic drift when zoomed far out into space
    const orbitalSlowdown = 1 - this.orbitalFactor * 0.12;
    const effectiveBpm = palette.bpm * tempoFactor * orbitalSlowdown;
    // Each step is an eighth note
    return 60 / effectiveBpm / 2;
  }

  // ---------------------------------------------------------------------------
  // Lookahead Musical Sequencer
  // ---------------------------------------------------------------------------

  private schedulerTick(): void {
    if (!this.playing || !this.ctx || !this.synth || this.disposed) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    // If tab was backgrounded, snap schedule pointer forward to prevent note bursts
    if (this.nextStepTime < now - 0.1) {
      this.nextStepTime = now + 0.04;
    }

    while (this.nextStepTime < now + this.scheduleAheadSeconds) {
      this.scheduleStep(this.currentStep, this.nextStepTime);
      const palette = this.getPalette();
      this.nextStepTime += this.getStepDurationSeconds(palette);
      this.currentStep = (this.currentStep + 1) % 32;
      if (this.currentStep === 0) {
        this.cycleCount++;
      }
    }
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.synth || this.muted) return;

    const palette = this.getPalette();
    const motif = MOTIF_PATTERNS[this.motifIndex];
    const stepDur = this.getStepDurationSeconds(palette);

    const barIndex = Math.floor(step / 8); // 0..3
    const stepInBar = step % 8; // 0..7
    const chordRootDegree = palette.chordRoots[barIndex];

    // Adaptive orbital mix:
    // Close to village (orbitalFactor = 0): lively lead melody, playful marimba/drums
    // Far in orbit (orbitalFactor = 1): drums/marimba recede, ethereal strings/harp/spacepad bloom
    const orb = this.orbitalFactor;
    const villagePresence = clamp(1 - orb * 0.62, 0.28, 1);
    const percussionPresence = clamp(1 - orb * 0.88, 0.06, 1);
    const etherealPresence = clamp(0.5 + orb * 0.58, 0.45, 1.12);
    const goldenLift = this.mood === 'golden' ? 1.1 : 1;

    // 1) Ethereal harmonic pad on each bar downbeat
    if (stepInBar === 0) {
      const bassMidi = this.scaleDegreeToMidi(palette, chordRootDegree, -1);
      const fifthMidi = this.scaleDegreeToMidi(palette, chordRootDegree + 2, 0);
      const upperMidi = this.scaleDegreeToMidi(palette, chordRootDegree + 4, 0);
      const padNotes = this.mood === 'golden'
        ? [bassMidi, fifthMidi, upperMidi, this.scaleDegreeToMidi(palette, chordRootDegree + 6, 0)]
        : [bassMidi, fifthMidi, upperMidi];

      this.synth.playChord(palette.pad, padNotes, {
        startTime: time,
        duration: stepDur * 7.6,
        velocity: 0.16 * etherealPresence * goldenLift,
        strumSeconds: 0.035,
        reverbSend: clamp(0.58 + orb * 0.3, 0.4, 0.9),
      });

      // Gentle warm bass root anchor on harp/epiano for low-end clarity
      const anchorVoice: MidiInstrument = palette.epoch === 5 ? 'epiano' : 'harp';
      this.synth.playNote(anchorVoice, bassMidi, {
        startTime: time,
        duration: stepDur * 3.8,
        velocity: 0.2 * (0.75 + orb * 0.25),
        pan: -0.18,
        reverbSend: 0.5 + orb * 0.25,
      });
    }

    // 2) Counter-voice arpeggio / village texture (harp, marimba, or harpsichord)
    const arpDegree = motif.arp[stepInBar];
    if (arpDegree !== null) {
      const isMarimbaCounter = palette.counter === 'marimba';
      const counterScale = isMarimbaCounter ? percussionPresence : etherealPresence;
      const arpMidi = this.scaleDegreeToMidi(palette, chordRootDegree + arpDegree, 0);
      const pan = ((stepInBar % 4) - 1.5) * 0.22;

      // Subtle breathing variation: skip occasional off-beat on even cycles in deep space
      const skipInDeepOrbit = orb > 0.72 && stepInBar % 2 === 1 && (step + this.cycleCount) % 3 === 0;
      if (!skipInDeepOrbit) {
        this.synth.playNote(palette.counter, arpMidi, {
          startTime: time,
          duration: stepDur * (isMarimbaCounter ? 0.95 : 1.7),
          velocity: 0.18 * counterScale * goldenLift,
          pan,
          reverbSend: clamp(0.32 + orb * 0.42, 0.2, 0.85),
        });
      }
    }

    // 3) Lead melody (phrases A in bars 0-1, B in bars 2-3, with light procedural ornament)
    const melodyPhrase = step < 16 ? motif.melodyA : motif.melodyB;
    const rawMelDegree = melodyPhrase[step % 16];
    if (rawMelDegree !== null) {
      // Gentle procedural phrasing variation every second 4-bar cycle keeps long sessions fresh
      let degree = rawMelDegree;
      if (this.cycleCount % 2 === 1 && (step === 6 || step === 22)) {
        degree += 1;
      } else if (this.cycleCount % 3 === 2 && (step === 10 || step === 26)) {
        degree = Math.max(0, degree - 1);
      }

      const isMarimbaLead = palette.lead === 'marimba';
      const leadWeight = isMarimbaLead
        ? clamp(0.42 + percussionPresence * 0.65, 0.35, 1.05)
        : villagePresence;

      const leadOctave = palette.lead === 'spacepad' ? 1 : 0;
      const melodyMidi = this.scaleDegreeToMidi(palette, degree, leadOctave);

      // Slightly quieter lead when zoomed way out so cosmic ambience leads
      const accent = stepInBar === 0 || stepInBar === 4 ? 1.12 : 0.94;
      this.synth.playNote(palette.lead, melodyMidi, {
        startTime: time,
        duration: stepDur * motif.legato * (step % 4 === 0 ? 1.2 : 1),
        velocity: 0.25 * leadWeight * accent * goldenLift,
        pan: Math.sin(step * 0.45) * 0.24,
        reverbSend: clamp(0.45 + orb * 0.38, 0.3, 0.88),
      });

      // Golden mood or close-village sparkle: soft octave harp echo on phrase peaks
      if ((this.mood === 'golden' || orb > 0.55) && stepInBar === 0 && barIndex % 2 === 1) {
        this.synth.playNote('harp', melodyMidi + 12, {
          startTime: time + stepDur * 0.5,
          duration: stepDur * 2.4,
          velocity: 0.13 * etherealPresence,
          pan: 0.32,
          reverbSend: 0.75,
        });
      }
    }

    // 4) Soft tribal / mechanical frame-drum layer (fades out gracefully in space)
    const drumHit = motif.drums[stepInBar];
    if (drumHit !== null && palette.drumWeight > 0.05 && percussionPresence > 0.12) {
      const drumMidi = drumHit === 'K' ? 43 : 52;
      const crisisPulse = this.mood === 'crisis' ? 1.15 : 1;
      const baseVel = drumHit === 'K' ? 0.24 : 0.16;
      this.synth.playNote('drum', drumMidi, {
        startTime: time,
        velocity: baseVel * palette.drumWeight * percussionPresence * crisisPulse,
        pan: drumHit === 'K' ? -0.08 : 0.14,
        reverbSend: 0.2 + orb * 0.3,
      });
    }

    // 5) Cosmic orbital shimmer: ethereal high harp/spacepad glints when viewing from orbit
    if (orb > 0.45 && (step === 4 || step === 14 || step === 20 || step === 30)) {
      const shimmerDegree = chordRootDegree + (step % 3 === 0 ? 4 : 2);
      const shimmerMidi = this.scaleDegreeToMidi(palette, shimmerDegree, 1);
      const shimmerVoice: MidiInstrument = palette.epoch >= 5 ? 'spacepad' : 'harp';
      this.synth.playNote(shimmerVoice, shimmerMidi, {
        startTime: time,
        duration: stepDur * 3.2,
        velocity: 0.14 * orb * goldenLift,
        pan: step < 16 ? -0.4 : 0.4,
        reverbSend: 0.85,
      });
    }
  }
}
