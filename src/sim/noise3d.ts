import { SeededRng } from './rng';

/**
 * Seamless 3D gradient (Perlin-style) noise sampled directly on unit sphere coordinates (x, y, z).
 * Guarantees zero seams or pole distortion across the entire 3D planet.
 */
export class Noise3D {
  private readonly perm: Uint8Array;

  constructor(seed: number) {
    const rng = new SeededRng(seed ^ 0x9e3779b9);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  private static fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private static lerp(a: number, b: number, t: number): number {
    return a + t * (b - a);
  }

  private static grad(hash: number, x: number, y: number, z: number): number {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  /** Returns value roughly in [-1, 1]. */
  sample(x: number, y: number, z: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;

    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const zf = z - Math.floor(z);

    const u = Noise3D.fade(xf);
    const v = Noise3D.fade(yf);
    const w = Noise3D.fade(zf);

    const p = this.perm;
    const A = p[X] + Y;
    const AA = p[A] + Z;
    const AB = p[A + 1] + Z;
    const B = p[X + 1] + Y;
    const BA = p[B] + Z;
    const BB = p[B + 1] + Z;

    return Noise3D.lerp(
      Noise3D.lerp(
        Noise3D.lerp(Noise3D.grad(p[AA], xf, yf, zf), Noise3D.grad(p[BA], xf - 1, yf, zf), u),
        Noise3D.lerp(Noise3D.grad(p[AB], xf, yf - 1, zf), Noise3D.grad(p[BB], xf - 1, yf - 1, zf), u),
        v,
      ),
      Noise3D.lerp(
        Noise3D.lerp(
          Noise3D.grad(p[AA + 1], xf, yf, zf - 1),
          Noise3D.grad(p[BA + 1], xf - 1, yf, zf - 1),
          u,
        ),
        Noise3D.lerp(
          Noise3D.grad(p[AB + 1], xf, yf - 1, zf - 1),
          Noise3D.grad(p[BB + 1], xf - 1, yf - 1, zf - 1),
          u,
        ),
        v,
      ),
      w,
    );
  }

  /** Fractal Brownian Motion in roughly [-1, 1]. */
  fbm(x: number, y: number, z: number, octaves = 4, lacunarity = 2.05, gain = 0.5): number {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.sample(x * freq, y * freq, z * freq) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}
