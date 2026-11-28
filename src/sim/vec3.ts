export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function len3(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function norm3(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z);
  if (l < 1e-9) return { x: 0, y: 1, z: 0 };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

export function distSq3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/** Angular distance on unit sphere (radians). */
export function angleBetween3(a: Vec3, b: Vec3): number {
  const d = Math.max(-1, Math.min(1, dot3(a, b)));
  return Math.acos(d);
}

/** Move along the unit sphere from `from` toward `to` by `maxAngle` radians. */
export function stepOnSphere(from: Vec3, to: Vec3, maxAngle: number): { pos: Vec3; arrived: boolean } {
  const angle = angleBetween3(from, to);
  if (angle <= maxAngle || angle < 1e-5) {
    return { pos: norm3(to), arrived: true };
  }
  const t = maxAngle / angle;
  // Spherical linear interpolation (slerp)
  const sinTotal = Math.sin(angle);
  if (sinTotal < 1e-5) {
    return { pos: norm3(add3(scale3(from, 1 - t), scale3(to, t))), arrived: false };
  }
  const a = Math.sin((1 - t) * angle) / sinTotal;
  const b = Math.sin(t * angle) / sinTotal;
  return {
    pos: norm3({
      x: from.x * a + to.x * b,
      y: from.y * a + to.y * b,
      z: from.z * a + to.z * b,
    }),
    arrived: false,
  };
}
