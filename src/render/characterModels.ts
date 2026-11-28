import * as THREE from 'three';
import { Citizen, CitizenRole } from '../sim/types';

export type CharacterGender = 'female' | 'male';
export type HairStyle = 'long' | 'bun' | 'short';
export type HeadgearKind = 'none' | 'guard_helm' | 'scholar_hat' | 'space_helmet';

export interface CitizenAppearance {
  gender: CharacterGender;
  isChild: boolean;
  isElder: boolean;
  skinColorHex: number;
  hairColorHex: number;
  hairStyle: HairStyle;
  hasBeard: boolean;
  headgear: HeadgearKind;
  clothingColorHex: number;
  /** Adult = 1.0, Child = 0.72. Note: buildChildBodyGeometry() is already pre-sized to y = 0..0.105 (~0.72 of adult). */
  bodyScale: number;
  /** Local Y height of head center above feet (y = 0). */
  headYOffset: number;
  /** Uniform scale multiplier for head, hair & headgear. */
  headScale: number;
}

export interface CharacterWalkMotion {
  bobY: number;
  swayRoll: number;
  leanPitch: number;
}

// 6 warm natural human skin tones (inherited per dynasty)
const HUMAN_SKIN_TONES: readonly number[] = [
  0xffe3c8, // warm ivory
  0xf8cfa8, // light peach
  0xebb485, // golden tan
  0xd69666, // warm caramel
  0xb27348, // rich bronze
  0x865232, // deep umber
];

const ALIEN_SKIN_HEX = 0x8af3e6;

// 6 natural hair tones (inherited per dynasty; elders smoothly shift toward silver-gray)
const NATURAL_HAIR_TONES: readonly number[] = [
  0x1c1917, // jet black
  0x3b261a, // dark brown
  0x6b3a24, // chestnut
  0x9c3d22, // auburn red
  0xd8ae52, // golden blonde
  0x8c6443, // light brown
];

const ELDER_SILVER_HEX = 0xdbe2ea;
const WINTER_WOOL_HEX = 0xdad1c4;
const EVA_SUIT_WHITE_HEX = 0xeaf3fc;
const CHILD_BRIGHT_TINT_HEX = 0xfff5e4;

const ROLE_OUTFIT_HEX: Record<CitizenRole, number> = {
  gatherer: 0x8d8359,
  farmer: 0xc9a34c,
  lumberjack: 0x487a4c,
  miner: 0x5c6776,
  builder: 0xb86d40,
  scholar: 0x4d46a6,
  trader: 0x9b4b78,
  guard: 0x6f7b8c,
  herder: 0x9a7554,
  artisan: 0x39898c,
  healer: 0xd5e8d4,
};

// Scratch colors reused inside getCitizenAppearance to keep per-frame allocations at zero
const scratchCivColor = new THREE.Color();
const scratchBlendColor = new THREE.Color();
const scratchHairColor = new THREE.Color();
const scratchSilverColor = new THREE.Color(ELDER_SILVER_HEX);
const scratchWinterColor = new THREE.Color(WINTER_WOOL_HEX);
const scratchEvaColor = new THREE.Color(EVA_SUIT_WHITE_HEX);
const scratchChildColor = new THREE.Color(CHILD_BRIGHT_TINT_HEX);

/** Deterministic 32-bit FNV-1a style hash for stable traits & appearances. */
function hashStringAndInt(str: string, seed: number): number {
  let h = (2166136261 ^ (seed | 0)) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // Final avalanche mix for uniform low bits (clean 50/50 split)
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function hashInt(value: number, salt: number): number {
  let h = ((value | 0) ^ (salt | 0)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Merges multiple BufferGeometries into a single non-indexed BufferGeometry (position + normal),
 * disposing all intermediate geometries and guaranteeing finite, unit-length, non-zero normals
 * (fallback (0, 1, 0)) so HDR Bloom never encounters NaN/Inf artifacts.
 */
export function mergeCharacterParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    if (part.index) {
      const converted = part.toNonIndexed();
      part.dispose();
      nonIndexed.push(converted);
    } else {
      nonIndexed.push(part);
    }
  }

  let totalVerts = 0;
  for (const geo of nonIndexed) {
    const pos = geo.getAttribute('position');
    if (pos) totalVerts += pos.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const geo of nonIndexed) {
    const pos = geo.getAttribute('position');
    if (!pos) {
      geo.dispose();
      continue;
    }
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    const norm = geo.getAttribute('normal');

    for (let i = 0; i < pos.count; i++) {
      const idx = (offset + i) * 3;
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      posArr[idx] = Number.isFinite(px) ? px : 0;
      posArr[idx + 1] = Number.isFinite(py) ? py : 0;
      posArr[idx + 2] = Number.isFinite(pz) ? pz : 0;

      let nx = norm ? norm.getX(i) : 0;
      let ny = norm ? norm.getY(i) : 1;
      let nz = norm ? norm.getZ(i) : 0;

      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        const lenSq = nx * nx + ny * ny + nz * nz;
        if (lenSq > 1e-10) {
          const invLen = 1 / Math.sqrt(lenSq);
          nx *= invLen;
          ny *= invLen;
          nz *= invLen;
        } else {
          nx = 0;
          ny = 1;
          nz = 0;
        }
      } else {
        nx = 0;
        ny = 1;
        nz = 0;
      }

      normArr[idx] = nx;
      normArr[idx + 1] = ny;
      normArr[idx + 2] = nz;
    }

    offset += pos.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Builds a LatheGeometry from [radius, y] pairs with pole radii clamped >= 0.0025 to prevent degenerate normals. */
function makeSafeLathe(profile: readonly [number, number][], segments: number): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0025, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

/**
 * 1. Female Chibi Dress Body (y = 0..0.145, forward = +Z).
 * Flared cute Lathe skirt/dress silhouette, cinched waist sash, cozy puffed sleeves & tiny shoes.
 */
export function buildFemaleDressBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tiny rounded shoes grounded at y = 0
  for (const side of [-1, 1]) {
    const shoe = new THREE.SphereGeometry(0.014, 7, 6);
    shoe.scale(0.88, 0.72, 1.32);
    shoe.translate(side * 0.02, 0.01, 0.009);
    parts.push(shoe);
  }

  // Flared Lathe dress, cinched sash waist, bodice & collar
  const dress = makeSafeLathe(
    [
      [0.003, 0.015],
      [0.062, 0.015],
      [0.065, 0.022],
      [0.056, 0.048],
      [0.044, 0.072],
      [0.036, 0.083],
      [0.041, 0.089], // sash ridge
      [0.037, 0.095],
      [0.045, 0.114],
      [0.042, 0.129],
      [0.028, 0.138],
      [0.02, 0.145],
      [0.003, 0.145],
    ],
    12,
  );
  parts.push(dress);

  // Cozy puffed sleeves + gentle arms
  for (const side of [-1, 1]) {
    const puff = new THREE.SphereGeometry(0.019, 8, 6);
    puff.scale(0.95, 1.0, 0.95);
    puff.translate(side * 0.044, 0.119, 0.002);
    parts.push(puff);

    const arm = new THREE.CapsuleGeometry(0.0125, 0.032, 3, 6);
    arm.rotateZ(side * 0.28);
    arm.rotateX(0.14);
    arm.translate(side * 0.051, 0.094, 0.008);
    parts.push(arm);
  }

  return mergeCharacterParts(parts);
}

/**
 * 2. Male Chibi Tunic Body (y = 0..0.145, forward = +Z).
 * Sturdy tunic torso, raised belt ridge + buckle, strong arms & two distinct boots.
 */
export function buildMaleTunicBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Two distinct boots grounded cleanly at y = 0
  for (const side of [-1, 1]) {
    const shaft = new THREE.CylinderGeometry(0.016, 0.0175, 0.038, 8);
    shaft.translate(side * 0.024, 0.019, 0);
    parts.push(shaft);

    const toe = new THREE.BoxGeometry(0.025, 0.017, 0.032);
    toe.translate(side * 0.024, 0.0085, 0.011);
    parts.push(toe);
  }

  // Sturdy Lathe tunic torso with raised belt ridge
  const tunic = makeSafeLathe(
    [
      [0.003, 0.034],
      [0.049, 0.034],
      [0.052, 0.042],
      [0.046, 0.064],
      [0.051, 0.068], // belt lower lip
      [0.051, 0.078], // belt upper lip
      [0.046, 0.082],
      [0.052, 0.106],
      [0.05, 0.125],
      [0.032, 0.137],
      [0.022, 0.145],
      [0.003, 0.145],
    ],
    12,
  );
  parts.push(tunic);

  // Subtle front belt buckle (+Z)
  const buckle = new THREE.BoxGeometry(0.016, 0.013, 0.008);
  buckle.translate(0, 0.073, 0.051);
  parts.push(buckle);

  // Sturdy arms
  for (const side of [-1, 1]) {
    const arm = new THREE.CapsuleGeometry(0.0145, 0.038, 3, 6);
    arm.rotateZ(side * 0.2);
    arm.rotateX(0.12);
    arm.translate(side * 0.057, 0.097, 0.006);
    parts.push(arm);
  }

  return mergeCharacterParts(parts);
}

/**
 * 3. Child Chibi Body (y = 0..0.105, forward = +Z).
 * Adorable compact plump overalls/tunic body with tiny shoes and playful outstretched arms.
 */
export function buildChildBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tiny round shoes grounded at y = 0
  for (const side of [-1, 1]) {
    const shoe = new THREE.SphereGeometry(0.0135, 7, 6);
    shoe.scale(0.95, 0.74, 1.24);
    shoe.translate(side * 0.018, 0.01, 0.007);
    parts.push(shoe);
  }

  // Plump compact overalls/tunic Lathe silhouette
  const torso = makeSafeLathe(
    [
      [0.003, 0.016],
      [0.039, 0.016],
      [0.044, 0.026],
      [0.045, 0.05],
      [0.04, 0.072],
      [0.034, 0.09],
      [0.024, 0.1],
      [0.017, 0.105],
      [0.003, 0.105],
    ],
    10,
  );
  parts.push(torso);

  // Cute front overalls pocket (+Z)
  const pocket = new THREE.BoxGeometry(0.023, 0.017, 0.008);
  pocket.translate(0, 0.054, 0.042);
  parts.push(pocket);

  // Playful little arms angled slightly outward
  for (const side of [-1, 1]) {
    const arm = new THREE.CapsuleGeometry(0.011, 0.022, 3, 6);
    arm.rotateZ(side * 0.42);
    arm.rotateX(0.16);
    arm.translate(side * 0.044, 0.071, 0.007);
    parts.push(arm);
  }

  return mergeCharacterParts(parts);
}

/**
 * 4. Sculpted Chibi Head centered at origin (0, 0, 0), facing +Z.
 * Slightly wider/warmer cheek proportions than a plain sphere (~radius 0.055),
 * with subtle cute ears and button nose.
 */
export function buildChibiHeadGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const skull = makeSafeLathe(
    [
      [0.003, -0.052],
      [0.027, -0.047],
      [0.049, -0.028],
      [0.055, -0.008], // soft chubby cheeks
      [0.054, 0.015],
      [0.046, 0.035],
      [0.029, 0.048],
      [0.003, 0.053],
    ],
    12,
  );
  skull.scale(1.04, 0.97, 1.0);
  parts.push(skull);

  // Tiny cute ears
  for (const side of [-1, 1]) {
    const ear = new THREE.SphereGeometry(0.0095, 6, 5);
    ear.scale(0.55, 1.0, 0.85);
    ear.translate(side * 0.056, -0.004, -0.002);
    parts.push(ear);
  }

  // Subtle button nose confirming +Z forward facing
  const nose = new THREE.SphereGeometry(0.0068, 6, 5);
  nose.scale(0.95, 0.8, 0.85);
  nose.translate(0, -0.009, 0.054);
  parts.push(nose);

  return mergeCharacterParts(parts);
}

/**
 * 5. Long Hair Geometry centered at head origin (0, 0, 0), facing +Z.
 * Sculpted crown cap, soft side locks & flowing back hair drape on -Z.
 */
export function buildLongHairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Crown hair cap framing the forehead
  const cap = new THREE.SphereGeometry(0.0595, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  cap.scale(1.05, 0.98, 1.04);
  cap.translate(0, 0.004, -0.003);
  parts.push(cap);

  // Soft side locks framing the cheeks
  for (const side of [-1, 1]) {
    const lock = new THREE.CapsuleGeometry(0.014, 0.04, 3, 6);
    lock.rotateZ(side * -0.1);
    lock.rotateX(-0.08);
    lock.translate(side * 0.048, -0.014, 0.012);
    parts.push(lock);
  }

  // Flowing back hair drape / lush ponytail on -Z
  const drape = makeSafeLathe(
    [
      [0.003, -0.086],
      [0.036, -0.08],
      [0.044, -0.052],
      [0.042, -0.018],
      [0.034, 0.012],
      [0.003, 0.022],
    ],
    10,
  );
  drape.scale(1.18, 1.0, 0.62);
  drape.rotateX(-0.18);
  drape.translate(0, -0.004, -0.04);
  parts.push(drape);

  return mergeCharacterParts(parts);
}

/**
 * 6. Bun Hair Geometry centered at head origin (0, 0, 0), facing +Z.
 * Sculpted neat hair cap + back wrap + charming top-back bun with hair tie.
 */
export function buildBunHairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Crown cap
  const cap = new THREE.SphereGeometry(0.059, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  cap.scale(1.05, 0.98, 1.03);
  cap.translate(0, 0.004, -0.003);
  parts.push(cap);

  // Back-of-head hair wrap covering -Z smoothly
  const backWrap = new THREE.SphereGeometry(0.057, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.44);
  backWrap.rotateX(-Math.PI * 0.55);
  backWrap.scale(1.03, 0.96, 1.0);
  backWrap.translate(0, -0.003, -0.006);
  parts.push(backWrap);

  // Charming top-back bun
  const bun = new THREE.SphereGeometry(0.027, 10, 8);
  bun.scale(1.06, 0.92, 0.96);
  bun.translate(0, 0.045, -0.044);
  parts.push(bun);

  // Subtle hair tie ring at bun base
  const tie = new THREE.TorusGeometry(0.019, 0.0045, 6, 10);
  tie.rotateX(Math.PI * 0.25);
  tie.translate(0, 0.037, -0.036);
  parts.push(tie);

  return mergeCharacterParts(parts);
}

/**
 * 7. Short Hair Geometry centered at head origin (0, 0, 0), facing +Z.
 * Sculpted tousled short hair cap with back nape cover and playful crown tufts.
 */
export function buildShortHairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Base crown dome
  const cap = new THREE.SphereGeometry(0.059, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  cap.scale(1.05, 0.98, 1.04);
  cap.translate(0, 0.005, -0.003);
  parts.push(cap);

  // Nape cover on back (-Z)
  const nape = new THREE.SphereGeometry(0.057, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.42);
  nape.rotateX(-Math.PI * 0.58);
  nape.scale(1.03, 0.96, 1.0);
  nape.translate(0, -0.004, -0.006);
  parts.push(nape);

  // Playful tousled tufts on top/front
  const tuft1 = new THREE.ConeGeometry(0.015, 0.026, 6);
  tuft1.rotateX(0.35);
  tuft1.rotateZ(-0.22);
  tuft1.translate(0.012, 0.055, 0.024);
  parts.push(tuft1);

  const tuft2 = new THREE.ConeGeometry(0.013, 0.024, 6);
  tuft2.rotateX(0.2);
  tuft2.rotateZ(0.3);
  tuft2.translate(-0.016, 0.055, 0.016);
  parts.push(tuft2);

  const tuft3 = new THREE.ConeGeometry(0.014, 0.022, 6);
  tuft3.rotateX(-0.22);
  tuft3.translate(0.003, 0.058, -0.008);
  parts.push(tuft3);

  return mergeCharacterParts(parts);
}

/**
 * 8. Low-Poly Beard Geometry centered at head origin (0, 0, 0), facing +Z.
 * Cute sculpted chin beard, cheek sideburns & mustache for older male citizens.
 */
export function buildBeardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tapered sculpted chin beard
  const chinBeard = makeSafeLathe(
    [
      [0.003, -0.084],
      [0.019, -0.072],
      [0.028, -0.054],
      [0.03, -0.038],
      [0.003, -0.034],
    ],
    8,
  );
  chinBeard.scale(1.12, 1.0, 0.72);
  chinBeard.rotateX(-0.16);
  chinBeard.translate(0, 0.002, 0.035);
  parts.push(chinBeard);

  // Cheek whiskers
  for (const side of [-1, 1]) {
    const whisker = new THREE.CapsuleGeometry(0.0095, 0.016, 3, 6);
    whisker.rotateZ(side * 0.25);
    whisker.translate(side * 0.034, -0.031, 0.028);
    parts.push(whisker);
  }

  // Cute mustache
  const mustache = new THREE.CapsuleGeometry(0.0068, 0.024, 3, 6);
  mustache.rotateZ(Math.PI * 0.5);
  mustache.translate(0, -0.022, 0.052);
  parts.push(mustache);

  return mergeCharacterParts(parts);
}

/**
 * 9. Crested Guard Helmet Geometry centered at head origin (0, 0, 0), facing +Z.
 * Flared bronze/steel helmet dome, cheek guards, nasal bar & bold top crest.
 */
export function buildGuardHelmGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Flared Lathe dome shell
  const dome = makeSafeLathe(
    [
      [0.055, 0.003],
      [0.067, 0.006], // brim flare
      [0.064, 0.015],
      [0.059, 0.036],
      [0.044, 0.053],
      [0.022, 0.062],
      [0.003, 0.066],
    ],
    12,
  );
  parts.push(dome);

  // Side cheek guards
  for (const side of [-1, 1]) {
    const cheek = new THREE.BoxGeometry(0.01, 0.026, 0.028);
    cheek.rotateZ(side * -0.14);
    cheek.translate(side * 0.054, -0.01, -0.004);
    parts.push(cheek);
  }

  // Nasal guard on front (+Z)
  const nasal = new THREE.BoxGeometry(0.009, 0.024, 0.008);
  nasal.translate(0, -0.002, 0.061);
  parts.push(nasal);

  // Bold arched crest running front-to-back (+Z to -Z)
  const crestFront = new THREE.BoxGeometry(0.014, 0.024, 0.036);
  crestFront.rotateX(0.32);
  crestFront.translate(0, 0.067, 0.024);
  parts.push(crestFront);

  const crestTop = new THREE.BoxGeometry(0.015, 0.028, 0.042);
  crestTop.translate(0, 0.075, -0.004);
  parts.push(crestTop);

  const crestTail = new THREE.BoxGeometry(0.014, 0.026, 0.038);
  crestTail.rotateX(-0.42);
  crestTail.translate(0, 0.061, -0.034);
  parts.push(crestTail);

  return mergeCharacterParts(parts);
}

/**
 * 10. Wise Scholar Hat Geometry centered at head origin (0, 0, 0), facing +Z.
 * Soft brimmed sage cap with gently peaked crown and dangling side tassel.
 */
export function buildScholarHatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const hat = makeSafeLathe(
    [
      [0.048, 0.022],
      [0.082, 0.021], // wide brim underside
      [0.08, 0.028], // brim top edge
      [0.057, 0.032], // hat band
      [0.063, 0.052], // soft full crown
      [0.048, 0.07],
      [0.02, 0.085],
      [0.003, 0.093],
    ],
    12,
  );
  hat.rotateX(-0.14);
  parts.push(hat);

  // Little dangling tassel on the right side
  const cord = new THREE.CylinderGeometry(0.003, 0.0035, 0.026, 6);
  cord.rotateZ(-0.2);
  cord.translate(0.066, 0.015, 0.006);
  parts.push(cord);

  const bob = new THREE.SphereGeometry(0.0075, 6, 5);
  bob.translate(0.069, 0.002, 0.006);
  parts.push(bob);

  return mergeCharacterParts(parts);
}

/**
 * 11. Epoch 6+ EVA Space Helmet Geometry centered at head origin (0, 0, 0), facing +Z.
 * Sleek round EVA helmet shell with chunky neck collar ring, visor frame & side comms pod.
 */
export function buildSpaceHelmetGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Chunky EVA neck collar ring
  const collar = makeSafeLathe(
    [
      [0.042, -0.056],
      [0.06, -0.056],
      [0.062, -0.046],
      [0.058, -0.036],
      [0.042, -0.036],
    ],
    14,
  );
  parts.push(collar);

  // Sleek round outer EVA helmet dome
  const shell = makeSafeLathe(
    [
      [0.048, -0.044],
      [0.064, -0.028],
      [0.069, 0.0],
      [0.067, 0.028],
      [0.054, 0.051],
      [0.031, 0.064],
      [0.003, 0.068],
    ],
    14,
  );
  parts.push(shell);

  // Curved front visor rim on +Z
  const visorRim = new THREE.TorusGeometry(0.047, 0.0065, 6, 12);
  visorRim.scale(1.02, 0.82, 0.6);
  visorRim.translate(0, 0.006, 0.044);
  parts.push(visorRim);

  // Side comms pods
  for (const side of [-1, 1]) {
    const pod = new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8);
    pod.rotateZ(Math.PI * 0.5);
    pod.translate(side * 0.068, 0.003, -0.003);
    parts.push(pod);
  }

  // Tiny comms antenna on right side
  const antenna = new THREE.CylinderGeometry(0.0025, 0.0032, 0.04, 6);
  antenna.translate(0.07, 0.03, -0.004);
  parts.push(antenna);

  return mergeCharacterParts(parts);
}

/**
 * 12. Chibi Eyes Geometry centered at head origin (0, 0, 0), facing +Z.
 * Two crisp glossy dark oval eyes nestled on the front cheeks so every citizen's
 * gaze & walking direction is clearly readable from the diorama camera.
 */
export function buildChibiEyesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.0085, 7, 6);
    eye.scale(0.88, 1.15, 0.55);
    eye.rotateY(side * 0.28);
    eye.translate(side * 0.02, 0.003, 0.051);
    parts.push(eye);
  }

  return mergeCharacterParts(parts);
}

/**
 * 13. Miner Pickaxe Tool Geometry (character local space: feet at y = 0, forward = +Z, right hand = -X).
 */
export function buildPickaxeToolGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Wooden shaft held forward & upward in right hand
  const handle = new THREE.CylinderGeometry(0.0045, 0.005, 0.125, 6);
  handle.rotateX(0.42);
  handle.rotateZ(0.14);
  handle.translate(-0.064, 0.118, 0.03);
  parts.push(handle);

  // Curved twin-tipped pickaxe head
  const pickLeft = new THREE.ConeGeometry(0.0075, 0.044, 5);
  pickLeft.rotateZ(Math.PI * 0.5 + 0.22);
  pickLeft.rotateY(0.12);
  pickLeft.translate(-0.088, 0.166, 0.056);
  parts.push(pickLeft);

  const pickRight = new THREE.ConeGeometry(0.0075, 0.044, 5);
  pickRight.rotateZ(-Math.PI * 0.5 - 0.22);
  pickRight.rotateY(-0.12);
  pickRight.translate(-0.048, 0.172, 0.054);
  parts.push(pickRight);

  const hub = new THREE.BoxGeometry(0.015, 0.015, 0.015);
  hub.translate(-0.068, 0.171, 0.055);
  parts.push(hub);

  return mergeCharacterParts(parts);
}

/**
 * 14. Lumberjack Axe Tool Geometry (character local space: feet at y = 0, forward = +Z, right hand = -X).
 */
export function buildAxeToolGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const handle = new THREE.CylinderGeometry(0.0048, 0.0054, 0.122, 6);
  handle.rotateX(0.36);
  handle.rotateZ(0.12);
  handle.translate(-0.064, 0.115, 0.028);
  parts.push(handle);

  // Flared woodcutter axe blade
  const blade = new THREE.BoxGeometry(0.009, 0.036, 0.038);
  blade.rotateX(0.36);
  blade.translate(-0.068, 0.162, 0.062);
  parts.push(blade);

  const edge = new THREE.ConeGeometry(0.016, 0.02, 4);
  edge.rotateX(Math.PI * 0.5 + 0.36);
  edge.scale(0.45, 1.0, 1.15);
  edge.translate(-0.068, 0.167, 0.08);
  parts.push(edge);

  return mergeCharacterParts(parts);
}

/**
 * 15. Guard Spear & Shield Geometry (character local space: feet at y = 0, forward = +Z).
 * Tall spear held upright in right hand (-X) + kite/round shield strapped on left arm (+X).
 * Instance-colored wood/bronze/steel based on settlement goods & epoch.
 */
export function buildGuardSpearShieldGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tall upright spear shaft (-X right hand)
  const shaft = new THREE.CylinderGeometry(0.0042, 0.0048, 0.21, 6);
  shaft.rotateX(0.08);
  shaft.translate(-0.068, 0.12, 0.02);
  parts.push(shaft);

  // Pointed spearhead
  const tip = new THREE.ConeGeometry(0.011, 0.044, 5);
  tip.rotateX(0.08);
  tip.translate(-0.068, 0.242, 0.029);
  parts.push(tip);

  // Crossbar beneath spearhead
  const guardBar = new THREE.BoxGeometry(0.022, 0.006, 0.008);
  guardBar.translate(-0.068, 0.218, 0.027);
  parts.push(guardBar);

  // Sturdy round-boss shield on left arm (+X)
  const shield = new THREE.CylinderGeometry(0.036, 0.032, 0.01, 8);
  shield.rotateZ(Math.PI * 0.5);
  shield.rotateY(0.28);
  shield.scale(1.0, 1.18, 0.92);
  shield.translate(0.066, 0.086, 0.024);
  parts.push(shield);

  const boss = new THREE.SphereGeometry(0.012, 6, 5);
  boss.scale(0.65, 1.0, 1.0);
  boss.translate(0.072, 0.086, 0.026);
  parts.push(boss);

  return mergeCharacterParts(parts);
}

/**
 * 16. Scholar / Healer Staff & Scroll Geometry (character local space: feet at y = 0, forward = +Z).
 */
export function buildScholarStaffGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Wise staff in right hand (-X)
  const staff = new THREE.CylinderGeometry(0.0046, 0.0054, 0.195, 6);
  staff.rotateX(0.06);
  staff.translate(-0.065, 0.102, 0.022);
  parts.push(staff);

  // Carved crystal / lantern finial at top of staff
  const finial = new THREE.OctahedronGeometry(0.015, 0);
  finial.translate(-0.065, 0.21, 0.028);
  parts.push(finial);

  const collar = new THREE.TorusGeometry(0.011, 0.0032, 5, 8);
  collar.rotateX(Math.PI * 0.5);
  collar.translate(-0.065, 0.196, 0.027);
  parts.push(collar);

  // Rolled parchment scroll in left hand (+X)
  const scroll = new THREE.CylinderGeometry(0.009, 0.009, 0.048, 7);
  scroll.rotateX(Math.PI * 0.36);
  scroll.rotateZ(-0.22);
  scroll.translate(0.058, 0.092, 0.032);
  parts.push(scroll);

  return mergeCharacterParts(parts);
}

/**
 * 17. Bulky Trader Backpack / EVA Life-Support Pack Geometry (character local space: -Z back).
 */
export function buildTraderBackpackGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Main bulky pack body
  const pack = new THREE.BoxGeometry(0.068, 0.072, 0.044);
  pack.translate(0, 0.092, -0.056);
  parts.push(pack);

  // Top bedroll / supply cylinder
  const roll = new THREE.CylinderGeometry(0.016, 0.016, 0.076, 8);
  roll.rotateZ(Math.PI * 0.5);
  roll.translate(0, 0.136, -0.054);
  parts.push(roll);

  // Side pouches
  for (const side of [-1, 1]) {
    const pouch = new THREE.BoxGeometry(0.016, 0.034, 0.024);
    pouch.translate(side * 0.038, 0.082, -0.054);
    parts.push(pouch);
  }

  return mergeCharacterParts(parts);
}

/**
 * 18. Elder Walking Cane Geometry (character local space: feet at y = 0, right hand = -X).
 */
export function buildElderCaneGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const shaft = new THREE.CylinderGeometry(0.0042, 0.0048, 0.112, 6);
  shaft.rotateX(0.1);
  shaft.translate(-0.061, 0.056, 0.024);
  parts.push(shaft);

  // Curved shepherd crook handle at top
  const crook = new THREE.TorusGeometry(0.011, 0.0042, 5, 8, Math.PI * 1.15);
  crook.rotateY(Math.PI * 0.5);
  crook.translate(-0.061, 0.112, 0.019);
  parts.push(crook);

  return mergeCharacterParts(parts);
}

/**
 * 19. Cozy Winter Fur Collar / Mantle Geometry (character local space: sits on adult shoulders y = 0.115..0.142).
 */
export function buildWinterCollarGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const ring = new THREE.TorusGeometry(0.044, 0.016, 6, 12);
  ring.rotateX(Math.PI * 0.5);
  ring.scale(1.16, 0.92, 1.05);
  ring.translate(0, 0.128, -0.002);
  parts.push(ring);

  // Fluffy fur tufts draped over shoulders & upper back
  const tuftCoords: readonly [number, number, number][] = [
    [-0.044, 0.124, 0.014],
    [0.044, 0.124, 0.014],
    [-0.034, 0.122, -0.026],
    [0.034, 0.122, -0.026],
    [0, 0.12, -0.038],
  ];
  for (const [tx, ty, tz] of tuftCoords) {
    const puff = new THREE.SphereGeometry(0.015, 6, 5);
    puff.scale(1.05, 0.85, 1.05);
    puff.translate(tx, ty, tz);
    parts.push(puff);
  }

  return mergeCharacterParts(parts);
}

/**
 * 20. Golden Hero / Wealthy Elder Shoulder Cape & Sash Geometry (character local space: draped on -Z back).
 */
export function buildGoldenCapeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Shoulder mantle band
  const mantle = new THREE.TorusGeometry(0.042, 0.01, 5, 10);
  mantle.rotateX(Math.PI * 0.5);
  mantle.scale(1.12, 0.85, 1.0);
  mantle.translate(0, 0.132, -0.004);
  parts.push(mantle);

  // Flowing trapezoidal cape hanging down the back (-Z)
  const upperCape = new THREE.BoxGeometry(0.074, 0.056, 0.012);
  upperCape.rotateX(0.24);
  upperCape.translate(0, 0.102, -0.048);
  parts.push(upperCape);

  const lowerCape = new THREE.BoxGeometry(0.092, 0.058, 0.011);
  lowerCape.rotateX(0.32);
  lowerCape.translate(0, 0.052, -0.064);
  parts.push(lowerCape);

  return mergeCharacterParts(parts);
}

/**
 * 21. Wooden Caravan Handcart Geometry (local space: wheels touch y = 0, shafts point +Z toward trader).
 */
export function buildHandcartGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Two spoked-look wheels grounded at y = 0
  for (const side of [-1, 1]) {
    const wheel = new THREE.CylinderGeometry(0.026, 0.026, 0.01, 10);
    wheel.rotateZ(Math.PI * 0.5);
    wheel.translate(side * 0.042, 0.026, -0.008);
    parts.push(wheel);
  }

  // Axle
  const axle = new THREE.CylinderGeometry(0.005, 0.005, 0.088, 6);
  axle.rotateZ(Math.PI * 0.5);
  axle.translate(0, 0.026, -0.008);
  parts.push(axle);

  // Wooden cart bed
  const bed = new THREE.BoxGeometry(0.072, 0.032, 0.086);
  bed.translate(0, 0.048, -0.008);
  parts.push(bed);

  // Cargo bundle heaped inside cart
  const cargo1 = new THREE.BoxGeometry(0.052, 0.026, 0.044);
  cargo1.rotateY(0.18);
  cargo1.translate(-0.004, 0.072, -0.016);
  parts.push(cargo1);

  const cargo2 = new THREE.CylinderGeometry(0.014, 0.014, 0.052, 7);
  cargo2.rotateZ(Math.PI * 0.5);
  cargo2.translate(0.002, 0.072, 0.018);
  parts.push(cargo2);

  // Twin pull shafts reaching forward (+Z)
  for (const side of [-1, 1]) {
    const shaft = new THREE.BoxGeometry(0.007, 0.007, 0.064);
    shaft.rotateX(-0.18);
    shaft.translate(side * 0.026, 0.048, 0.062);
    parts.push(shaft);
  }

  return mergeCharacterParts(parts);
}

/**
 * 22. Cattle Curved Horns Geometry (aligned to dioramaRenderer buildHerdHeadGeometry head at y=0.088, z=0.066).
 */
export function buildCattleHornsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1]) {
    const base = new THREE.ConeGeometry(0.0075, 0.032, 5);
    base.rotateZ(side * -1.05);
    base.rotateY(side * -0.25);
    base.translate(side * 0.025, 0.106, 0.062);
    parts.push(base);

    const tip = new THREE.ConeGeometry(0.0055, 0.026, 5);
    tip.rotateZ(side * -0.35);
    tip.rotateX(0.28);
    tip.translate(side * 0.039, 0.122, 0.068);
    parts.push(tip);
  }

  return mergeCharacterParts(parts);
}

/**
 * 23. Stag / Wild Game Branching Antlers Geometry (aligned to buildHerdHeadGeometry head at y=0.088, z=0.066).
 */
export function buildDeerAntlersGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1]) {
    // Main swept antler beam
    const beam = new THREE.CylinderGeometry(0.0032, 0.0052, 0.054, 5);
    beam.rotateZ(side * -0.48);
    beam.rotateX(-0.22);
    beam.translate(side * 0.022, 0.122, 0.055);
    parts.push(beam);

    // Forward brow tine
    const tine1 = new THREE.ConeGeometry(0.0036, 0.028, 4);
    tine1.rotateZ(side * -0.22);
    tine1.rotateX(0.45);
    tine1.translate(side * 0.025, 0.132, 0.066);
    parts.push(tine1);

    // Upper outer fork tine
    const tine2 = new THREE.ConeGeometry(0.0032, 0.03, 4);
    tine2.rotateZ(side * -0.78);
    tine2.rotateX(-0.15);
    tine2.translate(side * 0.04, 0.146, 0.048);
    parts.push(tine2);

    // Upper inner crown tine
    const tine3 = new THREE.ConeGeometry(0.003, 0.026, 4);
    tine3.rotateZ(side * -0.15);
    tine3.rotateX(-0.25);
    tine3.translate(side * 0.026, 0.152, 0.045);
    parts.push(tine3);
  }

  return mergeCharacterParts(parts);
}

interface ColoredBuildingPart {
  geo: THREE.BufferGeometry;
  colorHex: number;
}

/**
 * Merges multiple BufferGeometries with per-part vertex colors into a single non-indexed
 * BufferGeometry (position + normal + color), disposing all intermediates and guaranteeing
 * finite positions, unit-length normals, and finite [0, 1] RGB colors for HDR Bloom safety.
 */
function mergeColoredBuildingParts(parts: ColoredBuildingPart[]): THREE.BufferGeometry {
  const nonIndexed: { geo: THREE.BufferGeometry; colorHex: number }[] = [];
  for (const part of parts) {
    if (part.geo.index) {
      const converted = part.geo.toNonIndexed();
      part.geo.dispose();
      nonIndexed.push({ geo: converted, colorHex: part.colorHex });
    } else {
      nonIndexed.push(part);
    }
  }

  let totalVerts = 0;
  for (const { geo } of nonIndexed) {
    const pos = geo.getAttribute('position');
    if (pos) totalVerts += pos.count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);
  const tmpColor = new THREE.Color();
  let offset = 0;

  for (const { geo, colorHex } of nonIndexed) {
    const pos = geo.getAttribute('position');
    if (!pos) {
      geo.dispose();
      continue;
    }
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    const norm = geo.getAttribute('normal');
    tmpColor.setHex(colorHex);
    const cr = Number.isFinite(tmpColor.r) ? Math.min(1, Math.max(0, tmpColor.r)) : 1;
    const cg = Number.isFinite(tmpColor.g) ? Math.min(1, Math.max(0, tmpColor.g)) : 1;
    const cb = Number.isFinite(tmpColor.b) ? Math.min(1, Math.max(0, tmpColor.b)) : 1;

    for (let i = 0; i < pos.count; i++) {
      const idx = (offset + i) * 3;
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      posArr[idx] = Number.isFinite(px) ? px : 0;
      posArr[idx + 1] = Number.isFinite(py) ? py : 0;
      posArr[idx + 2] = Number.isFinite(pz) ? pz : 0;

      let nx = norm ? norm.getX(i) : 0;
      let ny = norm ? norm.getY(i) : 1;
      let nz = norm ? norm.getZ(i) : 0;

      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        const lenSq = nx * nx + ny * ny + nz * nz;
        if (lenSq > 1e-10) {
          const invLen = 1 / Math.sqrt(lenSq);
          nx *= invLen;
          ny *= invLen;
          nz *= invLen;
        } else {
          nx = 0;
          ny = 1;
          nz = 0;
        }
      } else {
        nx = 0;
        ny = 1;
        nz = 0;
      }

      normArr[idx] = nx;
      normArr[idx + 1] = ny;
      normArr[idx + 2] = nz;

      colArr[idx] = cr;
      colArr[idx + 1] = cg;
      colArr[idx + 2] = cb;
    }

    offset += pos.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 24. Pasture Paddock Fence & Hay Trough Geometry (footprint ~0.16 x 0.14, grounded at y = 0).
 * Charming rectangular wooden post-and-rail fence (warm wood 0x92400e) with a front gate
 * opening and a tiny timber hay trough heaped with golden straw inside.
 */
export function buildPastureFenceGeometry(): THREE.BufferGeometry {
  const parts: ColoredBuildingPart[] = [];
  const woodHex = 0x92400e;
  const darkWoodHex = 0x78350f;
  const hayHex = 0xeab308;

  const halfX = 0.074;
  const halfZ = 0.064;
  const postHeight = 0.052;

  // Corner, side, back, and front gate posts grounded at y = 0
  const postCoords: readonly [number, number, number][] = [
    [-halfX, postHeight, -halfZ],
    [0, postHeight, -halfZ],
    [halfX, postHeight, -halfZ],
    [-halfX, postHeight, 0],
    [halfX, postHeight, 0],
    [-halfX, postHeight, halfZ],
    [-0.028, postHeight + 0.004, halfZ],
    [0.028, postHeight + 0.004, halfZ],
    [halfX, postHeight, halfZ],
  ];

  for (const [px, h, pz] of postCoords) {
    const post = new THREE.BoxGeometry(0.011, h, 0.011);
    post.translate(px, h * 0.5, pz);
    parts.push({ geo: post, colorHex: woodHex });
  }

  // Two tiers of horizontal fence rails
  for (const railY of [0.017, 0.037]) {
    // Back rail (-Z)
    const backRail = new THREE.BoxGeometry(halfX * 2, 0.007, 0.006);
    backRail.translate(0, railY, -halfZ);
    parts.push({ geo: backRail, colorHex: woodHex });

    // Left & right side rails (-X, +X)
    for (const sx of [-halfX, halfX]) {
      const sideRail = new THREE.BoxGeometry(0.006, 0.007, halfZ * 2);
      sideRail.translate(sx, railY, 0);
      parts.push({ geo: sideRail, colorHex: woodHex });
    }

    // Front rails flanking the central paddock gate (+Z)
    const frontSegLen = halfX - 0.028;
    for (const side of [-1, 1]) {
      const frontRail = new THREE.BoxGeometry(frontSegLen, 0.007, 0.006);
      frontRail.translate(side * (0.028 + frontSegLen * 0.5), railY, halfZ);
      parts.push({ geo: frontRail, colorHex: woodHex });
    }

    // Low wooden gate crossbar slightly angled open for inviting charm
    const gateRail = new THREE.BoxGeometry(0.048, 0.006, 0.005);
    gateRail.translate(0.024, 0, 0);
    gateRail.rotateY(-0.34);
    gateRail.translate(-0.026, railY, halfZ);
    parts.push({ geo: gateRail, colorHex: darkWoodHex });
  }

  // Tiny wooden hay trough tucked neatly in the back-left corner
  const troughX = -0.034;
  const troughZ = -0.036;

  const troughBase = new THREE.BoxGeometry(0.046, 0.016, 0.022);
  troughBase.translate(troughX, 0.008, troughZ);
  parts.push({ geo: troughBase, colorHex: darkWoodHex });

  // Side lips around the trough
  for (const dz of [-0.01, 0.01]) {
    const lip = new THREE.BoxGeometry(0.048, 0.006, 0.004);
    lip.translate(troughX, 0.018, troughZ + dz);
    parts.push({ geo: lip, colorHex: woodHex });
  }

  // Golden hay mound heaped inside the trough
  const hayMound = new THREE.SphereGeometry(0.014, 7, 5);
  hayMound.scale(1.45, 0.62, 0.68);
  hayMound.translate(troughX, 0.02, troughZ);
  parts.push({ geo: hayMound, colorHex: hayHex });

  return mergeColoredBuildingParts(parts);
}

/**
 * 25. Pasture Livestock Geometry (grounded at y = 0, positioned cleanly inside buildPastureFenceGeometry).
 * Features 3 adorable miniature grazed animals: a spotted brown cow and two fluffy cream sheep.
 */
export function buildPastureAnimalsGeometry(): THREE.BufferGeometry {
  const parts: ColoredBuildingPart[] = [];

  const addMiniCow = (cx: number, cz: number, yaw: number, sc: number): void => {
    const cowParts: ColoredBuildingPart[] = [];
    const brownHex = 0x78350f;
    const darkBrownHex = 0x5c280b;
    const creamSpotHex = 0xfef3c7;
    const hornHex = 0xf5ead6;

    // 4 sturdy tiny legs grounded at y = 0
    for (const [lx, lz] of [
      [-0.009, 0.015],
      [0.009, 0.015],
      [-0.009, -0.015],
      [0.009, -0.015],
    ]) {
      const leg = new THREE.BoxGeometry(0.0065, 0.016, 0.0065);
      leg.translate(lx, 0.008, lz);
      cowParts.push({ geo: leg, colorHex: darkBrownHex });
    }

    // Torso & cute cream dairy saddle patch
    const torso = new THREE.BoxGeometry(0.025, 0.022, 0.044);
    torso.translate(0, 0.026, 0);
    cowParts.push({ geo: torso, colorHex: brownHex });

    const spot = new THREE.BoxGeometry(0.0262, 0.014, 0.017);
    spot.translate(0, 0.029, -0.004);
    cowParts.push({ geo: spot, colorHex: creamSpotHex });

    // Gently lowered grazing head & snout
    const head = new THREE.BoxGeometry(0.018, 0.016, 0.022);
    head.rotateX(0.28);
    head.translate(0, 0.031, 0.029);
    cowParts.push({ geo: head, colorHex: darkBrownHex });

    // Tiny curved ivory horns
    for (const side of [-1, 1]) {
      const horn = new THREE.ConeGeometry(0.003, 0.011, 4);
      horn.rotateZ(side * -0.75);
      horn.translate(side * 0.011, 0.042, 0.026);
      cowParts.push({ geo: horn, colorHex: hornHex });
    }

    for (const p of cowParts) {
      p.geo.scale(sc, sc, sc);
      p.geo.rotateY(yaw);
      p.geo.translate(cx, 0, cz);
      parts.push(p);
    }
  };

  const addMiniSheep = (
    sx: number,
    sz: number,
    yaw: number,
    sc: number,
    woolHex: number,
  ): void => {
    const sheepParts: ColoredBuildingPart[] = [];
    const faceHex = 0x1e293b;

    // 4 tiny dark legs grounded at y = 0
    for (const [lx, lz] of [
      [-0.007, 0.009],
      [0.007, 0.009],
      [-0.007, -0.009],
      [0.007, -0.009],
    ]) {
      const leg = new THREE.BoxGeometry(0.005, 0.012, 0.005);
      leg.translate(lx, 0.006, lz);
      sheepParts.push({ geo: leg, colorHex: faceHex });
    }

    // Fluffy low-poly wool fleece body + top puff
    const wool = new THREE.IcosahedronGeometry(0.016, 0);
    wool.scale(1.08, 0.92, 1.32);
    wool.translate(0, 0.022, 0);
    sheepParts.push({ geo: wool, colorHex: woolHex });

    const fluff = new THREE.SphereGeometry(0.009, 6, 5);
    fluff.scale(1.1, 0.78, 1.05);
    fluff.translate(0, 0.032, -0.003);
    sheepParts.push({ geo: fluff, colorHex: woolHex });

    // Cute dark face & tiny wool cap
    const head = new THREE.SphereGeometry(0.0085, 6, 5);
    head.scale(0.95, 0.92, 1.15);
    head.translate(0, 0.026, 0.022);
    sheepParts.push({ geo: head, colorHex: faceHex });

    const crownWool = new THREE.SphereGeometry(0.0062, 5, 4);
    crownWool.translate(0, 0.033, 0.019);
    sheepParts.push({ geo: crownWool, colorHex: woolHex });

    for (const p of sheepParts) {
      p.geo.scale(sc, sc, sc);
      p.geo.rotateY(yaw);
      p.geo.translate(sx, 0, sz);
      parts.push(p);
    }
  };

  // Place 1 brown dairy cow + 2 fluffy cream sheep neatly inside the paddock bounds
  addMiniCow(0.031, -0.012, -0.78, 1.0);
  addMiniSheep(-0.028, 0.018, 0.72, 1.0, 0xfefce8);
  addMiniSheep(0.023, 0.032, -1.95, 0.84, 0xf1f5f9);

  return mergeColoredBuildingParts(parts);
}

/**
 * 26. Apiary Bee-House Shelter Geometry (footprint ~0.16 x 0.11, grounded at y = 0).
 * Cozy timber-framed shelter (0x78350f) with a sloped overhanging roof, a wooden bench,
 * and 3 golden coiled beehive skeps (0xfacc15) lined up neatly in a row.
 */
export function buildApiaryGeometry(): THREE.BufferGeometry {
  const parts: ColoredBuildingPart[] = [];
  const timberHex = 0x78350f;
  const roofHex = 0x92400e;
  const skepGoldHex = 0xfacc15;
  const skepAccentHex = 0x854d0e;
  const beeGoldHex = 0xfde047;

  // 4 timber corner posts (taller in front +Z so the sloped roof opens warmly toward the viewer)
  const postSpecs: readonly [number, number, number][] = [
    [-0.064, 0.094, 0.034],
    [0.064, 0.094, 0.034],
    [-0.064, 0.074, -0.036],
    [0.064, 0.074, -0.036],
  ];
  for (const [px, h, pz] of postSpecs) {
    const post = new THREE.BoxGeometry(0.011, h, 0.011);
    post.translate(px, h * 0.5, pz);
    parts.push({ geo: post, colorHex: timberHex });
  }

  // Timber back wall & side windbreaks
  const backWall = new THREE.BoxGeometry(0.132, 0.068, 0.009);
  backWall.translate(0, 0.036, -0.036);
  parts.push({ geo: backWall, colorHex: timberHex });

  for (const sx of [-0.064, 0.064]) {
    const sideRail = new THREE.BoxGeometry(0.008, 0.044, 0.068);
    sideRail.translate(sx, 0.024, -0.001);
    parts.push({ geo: sideRail, colorHex: timberHex });
  }

  // Sloped overhanging cottage shingle roof (tilted down toward -Z back)
  const roof = new THREE.BoxGeometry(0.16, 0.013, 0.106);
  roof.rotateX(-0.27);
  roof.translate(0, 0.088, -0.001);
  parts.push({ geo: roof, colorHex: roofHex });

  // Front fascia trim beam under the eaves
  const frontBeam = new THREE.BoxGeometry(0.144, 0.009, 0.01);
  frontBeam.translate(0, 0.092, 0.034);
  parts.push({ geo: frontBeam, colorHex: timberHex });

  // Sturdy wooden bench holding the 3 hives
  const benchTop = new THREE.BoxGeometry(0.128, 0.009, 0.042);
  benchTop.translate(0, 0.025, -0.004);
  parts.push({ geo: benchTop, colorHex: roofHex });

  for (const lx of [-0.048, 0.048]) {
    const leg = new THREE.BoxGeometry(0.01, 0.022, 0.034);
    leg.translate(lx, 0.011, -0.004);
    parts.push({ geo: leg, colorHex: timberHex });
  }

  // 3 golden beehive skeps lined up neatly on the bench
  for (const hx of [-0.04, 0, 0.04]) {
    const tier1 = new THREE.CylinderGeometry(0.0155, 0.0175, 0.014, 7);
    tier1.translate(hx, 0.036, -0.003);
    parts.push({ geo: tier1, colorHex: skepGoldHex });

    const tier2 = new THREE.CylinderGeometry(0.0125, 0.0152, 0.013, 7);
    tier2.translate(hx, 0.049, -0.003);
    parts.push({ geo: tier2, colorHex: skepGoldHex });

    const cap = new THREE.ConeGeometry(0.0128, 0.014, 7);
    cap.translate(hx, 0.062, -0.003);
    parts.push({ geo: cap, colorHex: skepGoldHex });

    // Tiny arched hive entrance opening on +Z front
    const entrance = new THREE.BoxGeometry(0.006, 0.007, 0.005);
    entrance.translate(hx, 0.034, 0.014);
    parts.push({ geo: entrance, colorHex: skepAccentHex });
  }

  // Adorable miniature golden bees hovering out front of the bee-house
  const beePositions: readonly [number, number, number][] = [
    [-0.032, 0.056, 0.042],
    [0.018, 0.064, 0.048],
    [0.048, 0.046, 0.038],
  ];
  for (const [bx, by, bz] of beePositions) {
    const bee = new THREE.SphereGeometry(0.0052, 5, 5);
    bee.scale(1.15, 0.9, 1.15);
    bee.translate(bx, by, bz);
    parts.push({ geo: bee, colorHex: beeGoldHex });
  }

  return mergeColoredBuildingParts(parts);
}

/**
 * 27. Forestry Tree Nursery (Baumschule) Geometry (footprint ~0.16 x 0.14, grounded at y = 0).
 * Neat rows of bright-emerald baby pine saplings (0x22c55e) planted in raised wooden planter
 * beds beside a cozy miniature forestry potting shed.
 */
export function buildForestryNurseryGeometry(): THREE.BufferGeometry {
  const parts: ColoredBuildingPart[] = [];
  const bedWoodHex = 0x92400e;
  const shedWoodHex = 0x78350f;
  const shedRoofHex = 0xb45309;
  const soilHex = 0x451a03;
  const trunkHex = 0x6f4e37;
  const saplingEmeraldHex = 0x22c55e;
  const saplingLushHex = 0x16a34a;

  const addPlanterBed = (cx: number, cz: number, width: number, depth: number): void => {
    const wallH = 0.018;
    const wallT = 0.006;

    // Front & back bed boards
    for (const dz of [-depth * 0.5 + wallT * 0.5, depth * 0.5 - wallT * 0.5]) {
      const board = new THREE.BoxGeometry(width, wallH, wallT);
      board.translate(cx, wallH * 0.5, cz + dz);
      parts.push({ geo: board, colorHex: bedWoodHex });
    }

    // Left & right bed boards
    for (const dx of [-width * 0.5 + wallT * 0.5, width * 0.5 - wallT * 0.5]) {
      const board = new THREE.BoxGeometry(wallT, wallH, depth - wallT * 2);
      board.translate(cx + dx, wallH * 0.5, cz);
      parts.push({ geo: board, colorHex: bedWoodHex });
    }

    // Dark rich nursery soil fill inside the raised frame
    const soil = new THREE.BoxGeometry(width - wallT * 2, 0.014, depth - wallT * 2);
    soil.translate(cx, 0.008, cz);
    parts.push({ geo: soil, colorHex: soilHex });
  };

  const addBabySapling = (
    sx: number,
    sz: number,
    scale: number,
    foliageHex: number,
  ): void => {
    const baseY = 0.014;
    const trunkH = 0.016 * scale;
    const trunk = new THREE.CylinderGeometry(0.0032 * scale, 0.0042 * scale, trunkH, 5);
    trunk.translate(sx, baseY + trunkH * 0.5, sz);
    parts.push({ geo: trunk, colorHex: trunkHex });

    const lowerH = 0.028 * scale;
    const lower = new THREE.ConeGeometry(0.0145 * scale, lowerH, 6);
    lower.translate(sx, baseY + trunkH + lowerH * 0.35, sz);
    parts.push({ geo: lower, colorHex: foliageHex });

    const upperH = 0.023 * scale;
    const upper = new THREE.ConeGeometry(0.0102 * scale, upperH, 6);
    upper.translate(sx, baseY + trunkH + lowerH * 0.82, sz);
    parts.push({ geo: upper, colorHex: foliageHex });
  };

  // Front full-width raised planter bed with 4 neat baby pine saplings
  addPlanterBed(0, 0.04, 0.148, 0.044);
  const frontRow: readonly [number, number, number][] = [
    [-0.052, 0.88, saplingEmeraldHex],
    [-0.017, 1.02, saplingLushHex],
    [0.018, 0.94, saplingEmeraldHex],
    [0.052, 1.08, saplingLushHex],
  ];
  for (const [fx, sc, col] of frontRow) {
    addBabySapling(fx, 0.04, sc, col);
  }

  // Back-right raised planter bed with 3 slightly taller young saplings
  addPlanterBed(0.032, -0.022, 0.084, 0.046);
  const backRow: readonly [number, number, number][] = [
    [0.006, 1.12, saplingEmeraldHex],
    [0.032, 1.24, saplingLushHex],
    [0.058, 1.06, saplingEmeraldHex],
  ];
  for (const [bx, sc, col] of backRow) {
    addBabySapling(bx, -0.022, sc, col);
  }

  // Tiny wooden forestry potting shed tucked in the back-left corner
  const shedX = -0.045;
  const shedZ = -0.028;

  const shedBody = new THREE.BoxGeometry(0.052, 0.05, 0.048);
  shedBody.translate(shedX, 0.025, shedZ);
  parts.push({ geo: shedBody, colorHex: shedWoodHex });

  // Charming pitched cottage shed roof
  const shedRoof = new THREE.ConeGeometry(0.044, 0.028, 4);
  shedRoof.rotateY(Math.PI / 4);
  shedRoof.scale(1.06, 1.0, 0.98);
  shedRoof.translate(shedX, 0.064, shedZ);
  parts.push({ geo: shedRoof, colorHex: shedRoofHex });

  // Tiny stacked sapling stakes / lumber frame beside the shed doorway
  for (let i = 0; i < 2; i++) {
    const stake = new THREE.CylinderGeometry(0.0042, 0.0042, 0.032, 5);
    stake.rotateZ(Math.PI * 0.5);
    stake.translate(shedX, 0.005 + i * 0.008, shedZ + 0.028);
    parts.push({ geo: stake, colorHex: bedWoodHex });
  }

  return mergeColoredBuildingParts(parts);
}

/**
 * Deterministically computes a citizen's complete visual appearance (gender, age stage,
 * dynasty-inherited skin & hair, role/epoch headgear, winter/EVA clothing tint & Chibi proportions).
 */
export function getCitizenAppearance(
  citizen: Citizen,
  civColorHex: string,
  civEpoch: number,
  isWinterCold: boolean,
): CitizenAppearance {
  const safeAge = Number.isFinite(citizen.age) ? Math.max(0, citizen.age) : 20;
  const isChild = safeAge < 15;
  const isElder = safeAge >= 58;

  const citizenHash = hashStringAndInt(citizen.name ?? '', citizen.id);

  // Respect explicit gender field if present on Citizen; otherwise balanced deterministic 50/50
  const explicitGender = (citizen as Citizen & { gender?: CharacterGender }).gender;
  const gender: CharacterGender =
    explicitGender === 'female' || explicitGender === 'male'
      ? explicitGender
      : (citizenHash & 1) === 0
        ? 'female'
        : 'male';

  // Dynasty-inherited skin & hair palettes (fall back cleanly to dynastyName if dynastyId is 0)
  const dynastySeed =
    citizen.dynastyId && citizen.dynastyId > 0
      ? citizen.dynastyId
      : hashStringAndInt(citizen.dynastyName ?? citizen.name ?? '', 17);

  const skinColorHex = citizen.isAlien
    ? ALIEN_SKIN_HEX
    : HUMAN_SKIN_TONES[hashInt(dynastySeed, 0x51a7) % HUMAN_SKIN_TONES.length];

  const baseHairHex =
    NATURAL_HAIR_TONES[hashInt(dynastySeed, 0x9e37) % NATURAL_HAIR_TONES.length];

  let hairColorHex = baseHairHex;
  if (isElder) {
    // Smoothly transition elders (age >= 58) toward luminous silver-gray (0xdbe2ea)
    const silverProgress = Math.min(1, Math.max(0, (safeAge - 58) / 14));
    const silverMix = 0.45 + 0.55 * silverProgress;
    scratchHairColor.setHex(baseHairHex).lerp(scratchSilverColor, silverMix);
    hairColorHex = scratchHairColor.getHex();
  }

  // Hair style: females strongly prefer 'long' / 'bun'; males strongly prefer 'short'
  const styleRoll = (citizenHash >>> 4) % 100;
  let hairStyle: HairStyle;
  if (gender === 'female') {
    if (styleRoll < 52) {
      hairStyle = 'long';
    } else if (styleRoll < 92) {
      hairStyle = 'bun';
    } else {
      hairStyle = 'short';
    }
  } else {
    hairStyle = styleRoll < 88 ? 'short' : 'long';
  }

  const hasBeard = gender === 'male' && !isChild && safeAge >= 42;

  // Headgear priority: Epoch 6+ EVA space helmet > guard helm > scholar/healer hat > none
  let headgear: HeadgearKind = 'none';
  if (civEpoch >= 6) {
    headgear = 'space_helmet';
  } else if (citizen.role === 'guard') {
    headgear = 'guard_helm';
  } else if (citizen.role === 'scholar' || citizen.role === 'healer') {
    headgear = 'scholar_hat';
  }

  // Clothing color: blend civilization identity with role palette, winter coats & Epoch 6+ EVA suits
  try {
    scratchCivColor.set(civColorHex || '#60a5fa');
  } catch {
    scratchCivColor.setHex(0x60a5fa);
  }

  if (civEpoch >= 6) {
    // Crisp white/sky-accented EVA suit tinted subtly with civilization color
    scratchBlendColor.copy(scratchEvaColor).lerp(scratchCivColor, 0.24);
  } else {
    const roleHex = ROLE_OUTFIT_HEX[citizen.role] ?? 0x8d8359;
    scratchBlendColor.setHex(roleHex);
    if (isChild) {
      // Children wear brighter civ-forward outfits with a warm playful lift
      scratchBlendColor.copy(scratchCivColor).lerp(scratchChildColor, 0.22);
    } else {
      scratchBlendColor.lerp(scratchCivColor, 0.58);
    }
    if (isWinterCold) {
      // Cozy fur/wool winter coat tint
      scratchBlendColor.lerp(scratchWinterColor, 0.34);
    }
  }

  return {
    gender,
    isChild,
    isElder,
    skinColorHex,
    hairColorHex,
    hairStyle,
    hasBeard,
    headgear,
    clothingColorHex: scratchBlendColor.getHex(),
    bodyScale: isChild ? 0.72 : 1.0,
    headYOffset: isChild ? 0.132 : 0.174,
    headScale: isChild ? 0.86 : 1.0,
  };
}

/**
 * Computes lively procedural Chibi walk/idle motion:
 * - Children hop energetically with playful waddle & eager lean
 * - Adults stride with crisp double-bounce bob & balanced roll
 * - Stationary citizens keep a gentle breathing idle sway
 */
export function computeCharacterWalkMotion(
  walkPhase: number,
  isChild: boolean,
  isMoving: boolean,
): CharacterWalkMotion {
  const phase = Number.isFinite(walkPhase) ? walkPhase : 0;

  if (!isMoving) {
    const breath = 0.5 + 0.5 * Math.sin(phase * 0.65);
    return {
      bobY: breath * (isChild ? 0.004 : 0.0025),
      swayRoll: Math.sin(phase * 0.45) * (isChild ? 0.024 : 0.015),
      leanPitch: 0,
    };
  }

  if (isChild) {
    const childPhase = phase * 1.35;
    const hopWave = Math.abs(Math.sin(childPhase));
    return {
      bobY: Math.pow(hopWave, 0.75) * 0.044,
      swayRoll: Math.sin(childPhase) * 0.155,
      leanPitch: 0.125 + Math.sin(childPhase * 2) * 0.038,
    };
  }

  return {
    bobY: Math.abs(Math.sin(phase)) * 0.026,
    swayRoll: Math.sin(phase) * 0.095,
    leanPitch: 0.072 + Math.cos(phase * 2) * 0.02,
  };
}
