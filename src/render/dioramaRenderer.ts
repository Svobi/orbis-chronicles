import * as THREE from 'three';
import { ARTIFACT_BY_ID } from '../sim/artifacts';
import { getSettlementTileIds } from '../sim/citySpace';
import { getDepositCategory } from '../sim/data/economyCatalog';
import { WorldEngine } from '../sim/engine';
import { getMissionProgress } from '../sim/missions';
import { WONDER_BY_ID } from '../sim/mythsAndWonders';
import {
  BuildingType,
  Citizen,
  Civilization,
  GoodId,
  PickupItemId,
  ResourceType,
  Settlement,
  Tile,
} from '../sim/types';
import { Vec3, norm3 } from '../sim/vec3';
import { PLANET_RADIUS, getPlanetRadius, getTerrainRadiusAt, getTileSurfaceRadius } from '../sim/worldGen';
import {
  buildApiaryGeometry,
  buildAxeToolGeometry,
  buildBeardGeometry,
  buildBunHairGeometry,
  buildCattleHornsGeometry,
  buildChibiEyesGeometry,
  buildChibiHeadGeometry,
  buildChildBodyGeometry,
  buildDeerAntlersGeometry,
  buildElderCaneGeometry,
  buildFemaleDressBodyGeometry,
  buildForestryNurseryGeometry,
  buildGoldenCapeGeometry,
  buildGuardHelmGeometry,
  buildGuardSpearShieldGeometry,
  buildHandcartGeometry,
  buildLongHairGeometry,
  buildMaleTunicBodyGeometry,
  buildPastureAnimalsGeometry,
  buildPastureFenceGeometry,
  buildPickaxeToolGeometry,
  buildScholarHatGeometry,
  buildScholarStaffGeometry,
  buildShortHairGeometry,
  buildSpaceHelmetGeometry,
  buildTraderBackpackGeometry,
  buildWinterCollarGeometry,
  computeCharacterWalkMotion,
  getCitizenAppearance,
} from './characterModels';

const UP_Y = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

// Generous instanced capacities for silky 60 FPS Mini-Diorama rendering (headroom for 4,002-tile Large worlds)
const MAX_CITIZENS = 900;
/** Overall size of citizen figures incl. their gear, halo, crown & companions (0.6 = 40 % smaller) */
const CITIZEN_FIGURE_SCALE = 0.6;
const MAX_DONKEYS = 480;
const MAX_HALOS = 320;
const MAX_HERO_CROWNS = 96;
const MAX_ALIEN_ANTENNAS = 450;
const MAX_TREES = 5600;
const MAX_BUSHES = 2800;
const MAX_BERRIES = 8400;
const MAX_STONES = 2600;
const MAX_MINERALS = 4200;
const MAX_FRESHWATER = 1200;
const MAX_PLANT_TUFTS = 2800;
const MAX_SALT_PANS = 1400;
const MAX_CLAY_MOUNDS = 1400;
const MAX_QUARTZ = 1800;
const MAX_OIL_POOLS = 1200;
const MAX_HERD_ANIMALS = 3800;
const MAX_BEEHIVES = 950;
const MAX_FISH = 1900;
const MAX_HUTS = 1000;
const MAX_FARMS = 480;
const MAX_CAMPFIRES = 180;
const MAX_SPECIAL_BUILDINGS = 500;
const MAX_FACTORY_SMOKE = 750;
const MAX_WONDERS = 32;
const MAX_MONUMENTS = 180;
const MAX_SATELLITES = 64;
const MAX_LANDMARKS = 180;
const MAX_SHIP_SMOKE = 120;
const MAX_STARMETAL_SHARDS = 480;
const MAX_EFFECT_RINGS = 240;
const MAX_EFFECT_SPARKLES = 720;
const MAX_HELIUM3_CRYSTALS = 600;
const MAX_TITANIUM_OUTCROPS = 600;
// Phase 6A: lunar colony structures, decorative lunar astronauts & in-flight rockets
const MAX_COLONY_PROPS = 48;
// Phase 6B: Xeno-Ruin obelisk rings & floating relic crystals
const MAX_XENO_OBELISKS = 48;
const MAX_XENO_CRYSTALS = 16;
const MAX_LUNAR_ASTRONAUTS = 144;
const MAX_ROCKETS = 16;
const ROCKET_MAX_ALTITUDE = 9;
const MAX_FIRE_SPARKS = 640;
const MAX_RARITY_RINGS = 2400;
const MAX_RARITY_STRUCTURES = 1200;
const MAX_OFFWORLD_RARITY = 320;

const RARITY_SCALE_MULT: readonly number[] = [1.0, 1.16, 1.32, 1.5, 1.7, 1.92];
const RARITY_COLORS: readonly number[] = [
  0xffffff,
  0x22c55e, // Stufe 1: Selten (Grün)
  0x38bdf8, // Stufe 2: Blau
  0xfacc15, // Stufe 3: Gelb
  0xc084fc, // Stufe 4: Lila
  0xf97316, // Stufe 5: Legendär (Orange)
];

function getTileDepositRarity(tile: Tile): number {
  return Math.max(0, Math.min(5, (tile as { depositRarity?: number }).depositRarity ?? 0));
}

function getRarityStructureScale(rarity: number): number {
  if (rarity >= 5) return 1.38;
  if (rarity === 4) return 1.18;
  return 1.0;
}

function getRarityStructureKind(resource: ResourceType): 'mine' | 'nature' | 'herd' {
  switch (resource) {
    case 'forest':
    case 'berries':
    case 'fiber':
    case 'herbs':
    case 'freshwater':
      return 'nature';
    case 'cattle':
    case 'sheep':
    case 'horses':
    case 'wild_game':
    case 'bees':
    case 'fish':
      return 'herd';
    default:
      return 'mine';
  }
}

/** Multiplies MeshStandardMaterial emissive radiance by per-instance color for crisp colored HDR glow. */
function tintEmissiveByInstanceColor(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 totalEmissiveRadiance = emissive;',
      `vec3 totalEmissiveRadiance = emissive;
#if defined( USE_COLOR_ALPHA )
  totalEmissiveRadiance *= vColor.rgb;
#elif defined( USE_COLOR )
  totalEmissiveRadiance *= vColor;
#endif`,
    );
  };
  return mat;
}

/** Converts a BufferGeometry to non-indexed and enforces finite positions & unit normals (HDR bloom safe). */
function sanitizeGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (nonIndexed !== geo) geo.dispose();
  if (!nonIndexed.getAttribute('normal')) nonIndexed.computeVertexNormals();
  const pos = nonIndexed.getAttribute('position');
  const norm = nonIndexed.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      pos.setXYZ(i, 0, 0, 0);
    }
    let nx = norm.getX(i);
    let ny = norm.getY(i);
    let nz = norm.getZ(i);
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (Number.isFinite(lenSq) && lenSq > 1e-10) {
      const inv = 1 / Math.sqrt(lenSq);
      nx *= inv;
      ny *= inv;
      nz *= inv;
    } else {
      nx = 0;
      ny = 1;
      nz = 0;
    }
    norm.setXYZ(i, nx, ny, nz);
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
  nonIndexed.computeBoundingBox();
  nonIndexed.computeBoundingSphere();
  return nonIndexed;
}

interface ColoredGeoPart {
  geo: THREE.BufferGeometry;
  colorHex: number;
}

/** Merges multiple geometries with per-part vertex colors into a single non-indexed HDR-safe BufferGeometry. */
function mergeColoredGeometries(parts: ColoredGeoPart[]): THREE.BufferGeometry {
  const nonIndexed = parts.map(({ geo, colorHex }) => {
    const ni = geo.index ? geo.toNonIndexed() : geo;
    if (ni !== geo) geo.dispose();
    return { geo: ni, colorHex };
  });

  let totalVerts = 0;
  for (const { geo } of nonIndexed) {
    totalVerts += geo.getAttribute('position').count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);
  const tmpCol = new THREE.Color();
  let offset = 0;

  for (const { geo, colorHex } of nonIndexed) {
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    tmpCol.setHex(colorHex);
    const cr = Number.isFinite(tmpCol.r) ? tmpCol.r : 1;
    const cg = Number.isFinite(tmpCol.g) ? tmpCol.g : 1;
    const cb = Number.isFinite(tmpCol.b) ? tmpCol.b : 1;

    for (let i = 0; i < p.count; i++) {
      const idx = (offset + i) * 3;
      const px = p.getX(i);
      const py = p.getY(i);
      const pz = p.getZ(i);
      posArr[idx] = Number.isFinite(px) ? px : 0;
      posArr[idx + 1] = Number.isFinite(py) ? py : 0;
      posArr[idx + 2] = Number.isFinite(pz) ? pz : 0;

      let nx = n.getX(i);
      let ny = n.getY(i);
      let nz = n.getZ(i);
      const lenSq = nx * nx + ny * ny + nz * nz;
      if (Number.isFinite(lenSq) && lenSq > 1e-10) {
        const inv = 1 / Math.sqrt(lenSq);
        nx *= inv;
        ny *= inv;
        nz *= inv;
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
    offset += p.count;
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

/** Builds a clean box strut spanning from (x1,y1,z1) to (x2,y2,z2) with finite unit normals. */
function makeStrutGeometry(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  thickness: number,
  depth = thickness,
): THREE.BufferGeometry {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dy, dz);
  const geo = new THREE.BoxGeometry(thickness, Math.max(0.004, len), depth);
  if (len > 1e-6) {
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    const quat = new THREE.Quaternion();
    if (dir.y < -0.9999) {
      quat.setFromAxisAngle(X_AXIS, Math.PI);
    } else {
      quat.setFromUnitVectors(UP_Y, dir);
    }
    geo.applyQuaternion(quat);
  }
  geo.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
  return geo;
}

function hash2(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Merges multiple non-indexed BufferGeometries (position + normal) into one stylized low-poly mesh. */
function mergeSimpleGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    if (g.index) {
      const ni = g.toNonIndexed();
      g.dispose();
      return ni;
    }
    return g;
  });
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const idx = (offset + i) * 3;
      posArr[idx] = p.getX(i);
      posArr[idx + 1] = p.getY(i);
      posArr[idx + 2] = p.getZ(i);
      normArr[idx] = n.getX(i);
      normArr[idx + 1] = n.getY(i);
      normArr[idx + 2] = n.getZ(i);
    }
    offset += p.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  return merged;
}

function buildPineCanopyGeometry(): THREE.BufferGeometry {
  const lower = new THREE.ConeGeometry(0.115, 0.2, 6);
  lower.translate(0, 0.17, 0);
  const upper = new THREE.ConeGeometry(0.082, 0.17, 6);
  upper.translate(0, 0.28, 0);
  return mergeSimpleGeometries([lower, upper]);
}

function buildDonkeyGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.052, 0.046, 0.095);
  body.translate(0, 0.048, 0);

  const neck = new THREE.BoxGeometry(0.032, 0.042, 0.034);
  neck.rotateX(0.35);
  neck.translate(0, 0.072, 0.048);

  const head = new THREE.BoxGeometry(0.034, 0.03, 0.052);
  head.translate(0, 0.092, 0.068);

  const earL = new THREE.ConeGeometry(0.009, 0.034, 4);
  earL.rotateZ(0.18);
  earL.translate(0.012, 0.118, 0.058);

  const earR = new THREE.ConeGeometry(0.009, 0.034, 4);
  earR.rotateZ(-0.18);
  earR.translate(-0.012, 0.118, 0.058);

  // Cute tiny saddle pack on back
  const pack = new THREE.BoxGeometry(0.066, 0.028, 0.042);
  pack.translate(0, 0.065, -0.006);

  return mergeSimpleGeometries([body, neck, head, earL, earR, pack]);
}

function buildWheatPatchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let gx = -1; gx <= 1; gx++) {
    for (let gz = -1; gz <= 1; gz++) {
      const stalk = new THREE.BoxGeometry(0.038, 0.065, 0.038);
      stalk.translate(gx * 0.052, 0.032, gz * 0.052);
      parts.push(stalk);
    }
  }
  return mergeSimpleGeometries(parts);
}

function buildLibraryTowerGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(0.078, 0.088, 0.21, 6);
  base.translate(0, 0.105, 0);
  const spire = new THREE.ConeGeometry(0.092, 0.12, 6);
  spire.translate(0, 0.27, 0);
  return mergeSimpleGeometries([base, spire]);
}

function buildWorkshopGeometry(): THREE.BufferGeometry {
  const hall = new THREE.BoxGeometry(0.14, 0.11, 0.11);
  hall.translate(0, 0.055, 0);
  const chimney = new THREE.BoxGeometry(0.036, 0.16, 0.036);
  chimney.translate(0.045, 0.11, -0.025);
  return mergeSimpleGeometries([hall, chimney]);
}

function buildSacredGroveCanopyGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.IcosahedronGeometry(0.19, 1);
  c1.translate(0, 0.42, 0);
  const c2 = new THREE.IcosahedronGeometry(0.13, 1);
  c2.translate(0.12, 0.34, 0.06);
  const c3 = new THREE.IcosahedronGeometry(0.12, 1);
  c3.translate(-0.11, 0.35, -0.07);
  return mergeSimpleGeometries([c1, c2, c3]);
}

function buildTempleGeometry(): THREE.BufferGeometry {
  const step1 = new THREE.BoxGeometry(0.172, 0.024, 0.145);
  step1.translate(0, 0.012, 0);
  const step2 = new THREE.BoxGeometry(0.144, 0.022, 0.12);
  step2.translate(0, 0.035, 0);

  const parts: THREE.BufferGeometry[] = [step1, step2];
  const px = [-0.052, 0.052];
  const pz = [-0.042, 0.042];
  for (const x of px) {
    for (const z of pz) {
      const pillar = new THREE.CylinderGeometry(0.013, 0.015, 0.098, 6);
      pillar.translate(x, 0.095, z);
      parts.push(pillar);
    }
  }

  const architrave = new THREE.BoxGeometry(0.148, 0.02, 0.124);
  architrave.translate(0, 0.152, 0);
  parts.push(architrave);

  const pediment = new THREE.ConeGeometry(0.112, 0.056, 4);
  pediment.rotateY(Math.PI / 4);
  pediment.scale(1.06, 1.0, 0.88);
  pediment.translate(0, 0.19, 0);
  parts.push(pediment);

  return mergeSimpleGeometries(parts);
}

function buildFactoryGeometry(): THREE.BufferGeometry {
  const hall = new THREE.BoxGeometry(0.148, 0.105, 0.116);
  hall.translate(-0.01, 0.0525, 0.008);

  const roofRidge = new THREE.BoxGeometry(0.144, 0.024, 0.044);
  roofRidge.rotateX(0.32);
  roofRidge.translate(-0.01, 0.112, 0.008);

  const chimney = new THREE.CylinderGeometry(0.021, 0.028, 0.225, 6);
  chimney.translate(0.052, 0.1125, -0.032);

  const rim = new THREE.CylinderGeometry(0.027, 0.024, 0.018, 6);
  rim.translate(0.052, 0.224, -0.032);

  return mergeSimpleGeometries([hall, roofRidge, chimney, rim]);
}

function buildSkyscraperGeometry(): THREE.BufferGeometry {
  const lower = new THREE.BoxGeometry(0.108, 0.27, 0.108);
  lower.translate(0, 0.135, 0);

  const upper = new THREE.BoxGeometry(0.078, 0.125, 0.078);
  upper.translate(0, 0.332, 0);

  const antenna = new THREE.BoxGeometry(0.014, 0.068, 0.014);
  antenna.translate(0, 0.428, 0);

  return mergeSimpleGeometries([lower, upper, antenna]);
}

function buildSolarParkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets = [-0.038, 0.038];
  for (const ox of offsets) {
    for (const oz of offsets) {
      const panel = new THREE.BoxGeometry(0.064, 0.011, 0.048);
      panel.rotateX(-0.5);
      panel.translate(ox, 0.042, oz);
      parts.push(panel);

      const post = new THREE.BoxGeometry(0.014, 0.036, 0.014);
      post.translate(ox, 0.018, oz);
      parts.push(post);
    }
  }
  return mergeSimpleGeometries(parts);
}

function buildFutureDomeGeometry(): THREE.BufferGeometry {
  const radius = 0.108;
  const raw = new THREE.IcosahedronGeometry(radius, 1);
  const src = raw.index ? raw.toNonIndexed() : raw;
  const pos = src.getAttribute('position');
  const kept: number[] = [];

  for (let i = 0; i < pos.count; i += 3) {
    const y0 = pos.getY(i);
    const y1 = pos.getY(i + 1);
    const y2 = pos.getY(i + 2);
    if ((y0 + y1 + y2) / 3 < -0.012) continue;

    for (let k = 0; k < 3; k++) {
      let x = pos.getX(i + k);
      let y = pos.getY(i + k);
      let z = pos.getZ(i + k);
      if (y < 0) {
        y = 0;
        const rXZ = Math.hypot(x, z);
        if (rXZ > 1e-4) {
          x = (x / rXZ) * radius;
          z = (z / rXZ) * radius;
        }
      }
      kept.push(x, y + 0.016, z);
    }
  }
  src.dispose();
  if (raw !== src) raw.dispose();

  const domeGeo = new THREE.BufferGeometry();
  domeGeo.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  domeGeo.computeVertexNormals();

  const baseRing = new THREE.CylinderGeometry(0.11, 0.118, 0.022, 10);
  baseRing.translate(0, 0.011, 0);

  return mergeSimpleGeometries([domeGeo, baseRing]);
}

function buildSpaceportPadGeometry(): THREE.BufferGeometry {
  const pad = new THREE.CylinderGeometry(0.128, 0.145, 0.028, 8);
  pad.translate(0, 0.014, 0);

  const gantry = new THREE.BoxGeometry(0.024, 0.215, 0.024);
  gantry.translate(0.072, 0.118, 0);

  const arm = new THREE.BoxGeometry(0.056, 0.014, 0.018);
  arm.translate(0.042, 0.175, 0);

  return mergeSimpleGeometries([pad, gantry, arm]);
}

function buildSpaceportRocketGeometry(): THREE.BufferGeometry {
  const fuselage = new THREE.CylinderGeometry(0.024, 0.032, 0.205, 8);
  fuselage.translate(-0.012, 0.135, 0);

  const nose = new THREE.ConeGeometry(0.024, 0.09, 8);
  nose.translate(-0.012, 0.282, 0);

  const parts: THREE.BufferGeometry[] = [fuselage, nose];
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.BoxGeometry(0.011, 0.068, 0.044);
    fin.translate(0, 0, 0.028);
    fin.rotateY((i * Math.PI * 2) / 3);
    fin.translate(-0.012, 0.062, 0);
    parts.push(fin);
  }

  return mergeSimpleGeometries(parts);
}

function buildLunarDomeBaseGeometry(): THREE.BufferGeometry {
  const ring = new THREE.CylinderGeometry(0.17, 0.185, 0.035, 14);
  ring.translate(0, 0.0175, 0);
  const airlock = new THREE.BoxGeometry(0.06, 0.05, 0.07);
  airlock.translate(0, 0.025, 0.18);
  return mergeSimpleGeometries([ring, airlock]);
}

function buildHelium3ExtractorGeometry(): THREE.BufferGeometry {
  const tower = new THREE.BoxGeometry(0.03, 0.22, 0.03);
  tower.translate(0, 0.11, 0);
  const boom = new THREE.BoxGeometry(0.1, 0.018, 0.018);
  boom.translate(0.035, 0.2, 0);
  const tankA = new THREE.CylinderGeometry(0.045, 0.045, 0.08, 10);
  tankA.translate(0.065, 0.04, 0.02);
  const tankB = new THREE.CylinderGeometry(0.035, 0.035, 0.06, 10);
  tankB.translate(-0.055, 0.03, -0.03);
  const base = new THREE.BoxGeometry(0.18, 0.02, 0.12);
  base.translate(0, 0.01, 0);
  return mergeSimpleGeometries([tower, boom, tankA, tankB, base]);
}

function buildLandingPadGeometry(): THREE.BufferGeometry {
  const pad = new THREE.CylinderGeometry(0.12, 0.13, 0.02, 10);
  pad.translate(0, 0.01, 0);
  const parts: THREE.BufferGeometry[] = [pad];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const beacon = new THREE.BoxGeometry(0.018, 0.04, 0.018);
    beacon.translate(Math.cos(a) * 0.115, 0.03, Math.sin(a) * 0.115);
    parts.push(beacon);
  }
  return mergeSimpleGeometries(parts);
}

function buildObservatoryBaseGeometry(): THREE.BufferGeometry {
  const drum = new THREE.CylinderGeometry(0.06, 0.08, 0.12, 12);
  drum.translate(0, 0.06, 0);
  const mount = new THREE.BoxGeometry(0.03, 0.06, 0.03);
  mount.translate(0, 0.15, 0);
  return mergeSimpleGeometries([drum, mount]);
}

function buildObservatoryDishGeometry(): THREE.BufferGeometry {
  // Concave dish tilted toward the sky + a feed rod (rotates around local +Y)
  const dish = new THREE.SphereGeometry(0.11, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.3);
  dish.rotateX(Math.PI);
  dish.translate(0, 0.105, 0);
  const feed = new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6);
  feed.translate(0, 0.045, 0);
  const merged = mergeSimpleGeometries([dish, feed]);
  merged.rotateX(-0.55);
  merged.translate(0, 0.17, 0);
  return merged;
}

function buildRocketExhaustGeometry(): THREE.BufferGeometry {
  // Flame cone pointing down along -Y with its top at the origin (scaled per frame for flicker)
  const flame = new THREE.ConeGeometry(0.032, 0.24, 8);
  flame.rotateX(Math.PI);
  flame.translate(-0.012, -0.12, 0);
  return flame;
}

function buildWonderMonumentGeometry(): THREE.BufferGeometry {
  const plinth1 = new THREE.BoxGeometry(0.275, 0.042, 0.275);
  plinth1.translate(0, 0.021, 0);

  const plinth2 = new THREE.BoxGeometry(0.205, 0.038, 0.205);
  plinth2.translate(0, 0.061, 0);

  const parts: THREE.BufferGeometry[] = [plinth1, plinth2];

  // Four monumental arch pillars surrounding the central spire
  for (const sx of [-0.072, 0.072]) {
    for (const sz of [-0.072, 0.072]) {
      const col = new THREE.BoxGeometry(0.034, 0.22, 0.034);
      col.translate(sx, 0.185, sz);
      parts.push(col);
    }
  }

  // Grand connecting arch beams
  for (const s of [-0.072, 0.072]) {
    const beamX = new THREE.BoxGeometry(0.178, 0.032, 0.034);
    beamX.translate(0, 0.292, s);
    parts.push(beamX);

    const beamZ = new THREE.BoxGeometry(0.034, 0.032, 0.178);
    beamZ.translate(s, 0.292, 0);
    parts.push(beamZ);
  }

  // Central soaring spire & crown jewel
  const spire = new THREE.CylinderGeometry(0.014, 0.056, 0.44, 6);
  spire.translate(0, 0.3, 0);
  parts.push(spire);

  const jewel = new THREE.OctahedronGeometry(0.05, 0);
  jewel.translate(0, 0.555, 0);
  parts.push(jewel);

  return mergeSimpleGeometries(parts);
}

function buildHeroCrownGeometry(): THREE.BufferGeometry {
  const s1 = new THREE.OctahedronGeometry(0.038, 0);
  s1.scale(1.12, 1.38, 0.44);
  s1.translate(0, 0.295, 0);

  const s2 = new THREE.OctahedronGeometry(0.038, 0);
  s2.scale(0.44, 1.38, 1.12);
  s2.translate(0, 0.295, 0);

  return mergeSimpleGeometries([s1, s2]);
}

function buildMonumentObeliskGeometry(): THREE.BufferGeometry {
  const base1 = new THREE.BoxGeometry(0.09, 0.028, 0.09);
  base1.translate(0, 0.014, 0);

  const base2 = new THREE.BoxGeometry(0.064, 0.022, 0.064);
  base2.translate(0, 0.039, 0);

  const shaft = new THREE.CylinderGeometry(0.015, 0.028, 0.22, 4);
  shaft.rotateY(Math.PI / 4);
  shaft.translate(0, 0.16, 0);

  const tip = new THREE.ConeGeometry(0.021, 0.052, 4);
  tip.rotateY(Math.PI / 4);
  tip.translate(0, 0.296, 0);

  return mergeSimpleGeometries([base1, base2, shaft, tip]);
}

function buildSatelliteBodyGeometry(): THREE.BufferGeometry {
  const bus = new THREE.CylinderGeometry(0.055, 0.055, 0.145, 6);
  bus.rotateX(Math.PI / 2);

  const dish = new THREE.ConeGeometry(0.048, 0.032, 8);
  dish.translate(0, -0.062, 0.015);

  const thruster = new THREE.ConeGeometry(0.03, 0.044, 6);
  thruster.rotateX(-Math.PI / 2);
  thruster.translate(0, 0, -0.092);

  const struts = new THREE.BoxGeometry(0.17, 0.014, 0.014);

  return mergeSimpleGeometries([bus, dish, thruster, struts]);
}

function buildSatelliteWingsGeometry(): THREE.BufferGeometry {
  const wingL = new THREE.BoxGeometry(0.24, 0.012, 0.098);
  wingL.translate(-0.2, 0, 0);

  const wingR = new THREE.BoxGeometry(0.24, 0.012, 0.098);
  wingR.translate(0.2, 0, 0);

  return mergeSimpleGeometries([wingL, wingR]);
}

function buildAlienAntennaStalksGeometry(): THREE.BufferGeometry {
  const stalkL = new THREE.CylinderGeometry(0.0055, 0.0085, 0.072, 5);
  stalkL.rotateZ(0.36);
  stalkL.translate(-0.028, 0.236, 0.006);

  const stalkR = new THREE.CylinderGeometry(0.0055, 0.0085, 0.072, 5);
  stalkR.rotateZ(-0.36);
  stalkR.translate(0.028, 0.236, 0.006);

  return mergeSimpleGeometries([stalkL, stalkR]);
}

function buildAlienAntennaTipsGeometry(): THREE.BufferGeometry {
  const tipL = new THREE.SphereGeometry(0.0155, 6, 6);
  tipL.translate(-0.043, 0.273, 0.006);

  const tipR = new THREE.SphereGeometry(0.0155, 6, 6);
  tipR.translate(0.043, 0.273, 0.006);

  return mergeSimpleGeometries([tipL, tipR]);
}

function tiltCrashedShipGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.rotateZ(0.38);
  geo.rotateX(0.15);
  geo.translate(0, 0.008, 0);
  return geo;
}

function buildCrashedShipHullGeometry(): THREE.BufferGeometry {
  const lowerHull = new THREE.CylinderGeometry(0.205, 0.125, 0.052, 12);
  lowerHull.translate(0, 0.058, 0);

  const upperHull = new THREE.CylinderGeometry(0.118, 0.205, 0.048, 12);
  upperHull.translate(0, 0.106, 0);

  const cockpitDome = new THREE.SphereGeometry(0.076, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  cockpitDome.translate(0, 0.124, 0);

  const parts: THREE.BufferGeometry[] = [lowerHull, upperHull, cockpitDome];
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.BoxGeometry(0.068, 0.026, 0.042);
    fin.translate(0.175, 0.088, 0);
    fin.rotateY((i * Math.PI * 2) / 3 + 0.35);
    parts.push(fin);
  }

  return tiltCrashedShipGeometry(mergeSimpleGeometries(parts));
}

function buildCrashedShipCoreGeometry(): THREE.BufferGeometry {
  const engineCore = new THREE.CylinderGeometry(0.082, 0.068, 0.032, 10);
  engineCore.translate(0, 0.052, 0);

  const viewportRing = new THREE.CylinderGeometry(0.082, 0.084, 0.022, 10);
  viewportRing.translate(0, 0.128, 0);

  const crackedVent = new THREE.OctahedronGeometry(0.038, 0);
  crackedVent.scale(1.15, 0.82, 0.95);
  crackedVent.translate(-0.115, 0.105, 0.02);

  return tiltCrashedShipGeometry(mergeSimpleGeometries([engineCore, viewportRing, crackedVent]));
}

function buildMeteorCraterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Scorched impact rim ring
  const baseRim = new THREE.TorusGeometry(0.185, 0.042, 5, 11);
  baseRim.rotateX(Math.PI / 2);
  baseRim.scale(1.0, 0.58, 1.0);
  baseRim.translate(0, 0.02, 0);
  parts.push(baseRim);

  // Jagged scorched basalt ridge spikes around the crater lip
  const ridgeCount = 11;
  for (let i = 0; i < ridgeCount; i++) {
    const ang = (i / ridgeCount) * Math.PI * 2;
    const hVar = 0.048 + hash2(i, 91) * 0.048;
    const rVar = 0.172 + hash2(i, 97) * 0.036;
    const shard = new THREE.DodecahedronGeometry(0.044, 0);
    shard.scale(1.15, hVar / 0.044, 0.82);
    shard.rotateZ(-0.24);
    shard.rotateY(-ang);
    shard.translate(Math.cos(ang) * rVar, hVar * 0.45, Math.sin(ang) * rVar);
    parts.push(shard);
  }

  return mergeSimpleGeometries(parts);
}

function buildStarmetalCrystalGeometry(): THREE.BufferGeometry {
  const spire = new THREE.OctahedronGeometry(0.048, 0);
  spire.scale(0.62, 2.25, 0.62);
  spire.translate(0, 0.082, 0);
  return mergeSimpleGeometries([spire]);
}

function buildAncientRuinStoneGeometry(): THREE.BufferGeometry {
  const slab = new THREE.BoxGeometry(0.285, 0.022, 0.245);
  slab.translate(0, 0.011, 0);

  const pillarL = new THREE.CylinderGeometry(0.025, 0.032, 0.215, 6);
  pillarL.translate(-0.088, 0.118, -0.045);

  const pillarR = new THREE.CylinderGeometry(0.025, 0.032, 0.215, 6);
  pillarR.translate(0.088, 0.118, -0.045);

  // Cracked & slightly tilted arch lintel spanning the two upright columns
  const lintel = new THREE.BoxGeometry(0.228, 0.038, 0.058);
  lintel.rotateZ(-0.075);
  lintel.translate(-0.004, 0.232, -0.045);

  // Broken shorter pillar stub in front-left
  const stub = new THREE.CylinderGeometry(0.024, 0.03, 0.108, 6);
  stub.translate(-0.082, 0.064, 0.068);

  // Fallen weathered column drum resting on the mossy ground
  const fallen = new THREE.CylinderGeometry(0.024, 0.027, 0.125, 6);
  fallen.rotateZ(Math.PI / 2);
  fallen.rotateY(0.55);
  fallen.translate(0.058, 0.034, 0.068);

  return mergeSimpleGeometries([slab, pillarL, pillarR, lintel, stub, fallen]);
}

function buildAncientRuinMossGeometry(): THREE.BufferGeometry {
  const patches: [number, number, number, number, number, number][] = [
    [-0.072, 0.252, -0.042, 0.056, 0.028, 0.042],
    [0.052, 0.244, -0.048, 0.048, 0.024, 0.038],
    [-0.086, 0.118, 0.066, 0.038, 0.022, 0.036],
    [0.088, 0.032, -0.022, 0.052, 0.026, 0.046],
    [-0.015, 0.028, 0.082, 0.044, 0.02, 0.036],
    [0.048, 0.052, 0.068, 0.036, 0.02, 0.034],
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, y, z, sx, sy, sz] of patches) {
    const tuft = new THREE.IcosahedronGeometry(1, 0);
    tuft.scale(sx, sy, sz);
    tuft.translate(x, y, z);
    parts.push(tuft);
  }
  return mergeSimpleGeometries(parts);
}

function buildFreshwaterSpringGeometry(): THREE.BufferGeometry {
  const pool = new THREE.CylinderGeometry(0.145, 0.16, 0.018, 8);
  pool.translate(0, 0.009, 0);

  const ripple = new THREE.TorusGeometry(0.088, 0.011, 5, 10);
  ripple.rotateX(Math.PI / 2);
  ripple.translate(0, 0.022, 0);

  const bubble = new THREE.SphereGeometry(0.022, 6, 5);
  bubble.scale(1.1, 0.65, 1.1);
  bubble.translate(0.028, 0.022, -0.022);

  return mergeSimpleGeometries([pool, ripple, bubble]);
}

function buildPlantTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bladeCount = 5;
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2 + 0.25;
    const h = 0.095 + (i % 2) * 0.032;
    const blade = new THREE.ConeGeometry(0.022, h, 4);
    blade.rotateZ(0.28);
    blade.rotateY(ang);
    blade.translate(Math.cos(ang) * 0.02, h * 0.44, Math.sin(ang) * 0.02);
    parts.push(blade);
  }
  return mergeSimpleGeometries(parts);
}

function buildSaltPanGeometry(): THREE.BufferGeometry {
  const crust = new THREE.CylinderGeometry(0.145, 0.158, 0.016, 6);
  crust.translate(0, 0.008, 0);

  const c1 = new THREE.BoxGeometry(0.036, 0.032, 0.036);
  c1.rotateY(0.4);
  c1.translate(0.042, 0.024, 0.024);

  const c2 = new THREE.BoxGeometry(0.028, 0.042, 0.028);
  c2.rotateY(1.1);
  c2.translate(-0.048, 0.028, -0.018);

  const c3 = new THREE.BoxGeometry(0.024, 0.024, 0.024);
  c3.rotateY(0.75);
  c3.translate(-0.008, 0.022, 0.052);

  return mergeSimpleGeometries([crust, c1, c2, c3]);
}

function buildClayMoundGeometry(): THREE.BufferGeometry {
  const m1 = new THREE.DodecahedronGeometry(0.092, 0);
  m1.scale(1.32, 0.56, 1.12);
  m1.translate(0, 0.026, 0);

  const m2 = new THREE.DodecahedronGeometry(0.068, 0);
  m2.scale(1.18, 0.52, 0.96);
  m2.translate(0.072, 0.02, 0.035);

  const m3 = new THREE.DodecahedronGeometry(0.054, 0);
  m3.scale(1.1, 0.48, 1.05);
  m3.translate(-0.064, 0.016, -0.028);

  return mergeSimpleGeometries([m1, m2, m3]);
}

function buildMineralRockGeometry(): THREE.BufferGeometry {
  const r1 = new THREE.DodecahedronGeometry(0.074, 0);
  r1.scale(1.08, 0.84, 1.02);
  r1.translate(0, 0.042, 0);

  const r2 = new THREE.DodecahedronGeometry(0.048, 0);
  r2.scale(0.95, 0.72, 1.08);
  r2.translate(-0.052, 0.026, 0.028);

  return mergeSimpleGeometries([r1, r2]);
}

function buildMineralVeinGeometry(): THREE.BufferGeometry {
  const v1 = new THREE.OctahedronGeometry(0.036, 0);
  v1.scale(1.05, 1.15, 0.85);
  v1.translate(0.012, 0.078, 0.034);

  const v2 = new THREE.OctahedronGeometry(0.026, 0);
  v2.scale(0.9, 1.25, 0.9);
  v2.translate(-0.042, 0.054, -0.02);

  return mergeSimpleGeometries([v1, v2]);
}

function buildQuartzClusterGeometry(): THREE.BufferGeometry {
  const p1 = new THREE.CylinderGeometry(0.008, 0.032, 0.145, 6);
  p1.rotateZ(0.14);
  p1.translate(0, 0.068, 0);

  const p2 = new THREE.CylinderGeometry(0.006, 0.024, 0.11, 6);
  p2.rotateZ(-0.34);
  p2.rotateX(0.18);
  p2.translate(0.046, 0.048, 0.024);

  const p3 = new THREE.CylinderGeometry(0.006, 0.022, 0.095, 6);
  p3.rotateZ(0.28);
  p3.rotateX(-0.32);
  p3.translate(-0.038, 0.042, -0.028);

  return mergeSimpleGeometries([p1, p2, p3]);
}

function buildOilPoolGeometry(): THREE.BufferGeometry {
  const pool = new THREE.CylinderGeometry(0.148, 0.162, 0.014, 10);
  pool.translate(0, 0.007, 0);

  const b1 = new THREE.SphereGeometry(0.028, 7, 5);
  b1.scale(1.15, 0.72, 1.15);
  b1.translate(0.038, 0.018, 0.026);

  const b2 = new THREE.SphereGeometry(0.02, 6, 5);
  b2.scale(1.1, 0.78, 1.1);
  b2.translate(-0.046, 0.016, -0.024);

  return mergeSimpleGeometries([pool, b1, b2]);
}

function buildHerdBodyGeometry(): THREE.BufferGeometry {
  const torso = new THREE.BoxGeometry(0.056, 0.048, 0.096);
  torso.translate(0, 0.054, 0);

  const legOffsets: [number, number][] = [
    [-0.019, 0.032],
    [0.019, 0.032],
    [-0.019, -0.032],
    [0.019, -0.032],
  ];
  const parts: THREE.BufferGeometry[] = [torso];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.BoxGeometry(0.015, 0.034, 0.015);
    leg.translate(lx, 0.017, lz);
    parts.push(leg);
  }

  const tail = new THREE.BoxGeometry(0.014, 0.024, 0.014);
  tail.rotateX(-0.35);
  tail.translate(0, 0.052, -0.052);
  parts.push(tail);

  return mergeSimpleGeometries(parts);
}

function buildHerdHeadGeometry(): THREE.BufferGeometry {
  const neck = new THREE.BoxGeometry(0.03, 0.034, 0.028);
  neck.rotateX(0.32);
  neck.translate(0, 0.072, 0.044);

  const head = new THREE.BoxGeometry(0.036, 0.032, 0.046);
  head.translate(0, 0.088, 0.066);

  const earL = new THREE.ConeGeometry(0.009, 0.024, 4);
  earL.rotateZ(0.28);
  earL.translate(0.015, 0.108, 0.056);

  const earR = new THREE.ConeGeometry(0.009, 0.024, 4);
  earR.rotateZ(-0.28);
  earR.translate(-0.015, 0.108, 0.056);

  return mergeSimpleGeometries([neck, head, earL, earR]);
}

function buildBeehivePostGeometry(): THREE.BufferGeometry {
  const post = new THREE.CylinderGeometry(0.015, 0.018, 0.075, 5);
  post.translate(0, 0.0375, 0);

  const shelf = new THREE.CylinderGeometry(0.056, 0.056, 0.012, 6);
  shelf.translate(0, 0.076, 0);

  return mergeSimpleGeometries([post, shelf]);
}

function buildBeehiveSkepGeometry(): THREE.BufferGeometry {
  const tier1 = new THREE.CylinderGeometry(0.048, 0.052, 0.034, 7);
  tier1.translate(0, 0.098, 0);

  const tier2 = new THREE.CylinderGeometry(0.038, 0.046, 0.03, 7);
  tier2.translate(0, 0.128, 0);

  const cap = new THREE.ConeGeometry(0.038, 0.032, 7);
  cap.translate(0, 0.158, 0);

  // Tiny golden bee accents hovering beside the hive
  const bee1 = new THREE.SphereGeometry(0.012, 5, 5);
  bee1.translate(0.076, 0.142, 0.032);

  const bee2 = new THREE.SphereGeometry(0.011, 5, 5);
  bee2.translate(-0.068, 0.165, -0.028);

  return mergeSimpleGeometries([tier1, tier2, cap, bee1, bee2]);
}

function buildFishGeometry(): THREE.BufferGeometry {
  const body = new THREE.OctahedronGeometry(0.034, 0);
  body.scale(0.55, 0.65, 1.55);

  const tail = new THREE.ConeGeometry(0.024, 0.036, 3);
  tail.rotateX(Math.PI / 2);
  tail.scale(0.35, 1.0, 1.0);
  tail.translate(0, 0, -0.054);

  return mergeSimpleGeometries([body, tail]);
}

/** Crisp low-profile hexagonal ground ring rotated flat on XZ (non-indexed, finite unit normals). */
function buildDepositRarityRingGeometry(): THREE.BufferGeometry {
  const ring = new THREE.RingGeometry(0.19, 0.235, 6);
  ring.rotateX(-Math.PI / 2);
  return sanitizeGeometry(ring);
}

/**
 * Stylized timber-and-steel mining derrick / A-frame gantry (~0.25 tall, grounded at y = 0)
 * straddling upgraded ore/stone/salt/clay/coal/iron/copper/gold/quartz/oil/starmetal tiles.
 */
function buildRarityMineFrameGeometry(): THREE.BufferGeometry {
  const parts: ColoredGeoPart[] = [];
  const timberHex = 0xc8a47e;
  const steelHex = 0xdbeafe;
  const accentHex = 0xffffff;

  // 4 grounded corner stone/steel footings straddling the deposit center
  for (const sx of [-0.125, 0.125]) {
    for (const sz of [-0.085, 0.085]) {
      const foot = new THREE.BoxGeometry(0.034, 0.022, 0.034);
      foot.translate(sx, 0.011, sz);
      parts.push({ geo: foot, colorHex: steelHex });
    }
  }

  // 4 inclined timber A-frame derrick legs rising to the upper gantry crown
  const legCorners: readonly [number, number, number, number][] = [
    [-0.122, -0.082, -0.048, -0.032],
    [0.122, -0.082, 0.048, -0.032],
    [-0.122, 0.082, -0.048, 0.032],
    [0.122, 0.082, 0.048, 0.032],
  ];
  for (const [bx, bz, tx, tz] of legCorners) {
    parts.push({
      geo: makeStrutGeometry(bx, 0.012, bz, tx, 0.206, tz, 0.016),
      colorHex: timberHex,
    });
  }

  // Mid-height horizontal tie beams & diagonal cross-braces on left & right A-frames
  for (const side of [-1, 1]) {
    parts.push({
      geo: makeStrutGeometry(side * 0.086, 0.108, -0.058, side * 0.086, 0.108, 0.058, 0.012),
      colorHex: timberHex,
    });
    parts.push({
      geo: makeStrutGeometry(side * 0.112, 0.036, -0.075, side * 0.062, 0.174, 0.042, 0.01),
      colorHex: timberHex,
    });
    parts.push({
      geo: makeStrutGeometry(side * 0.112, 0.036, 0.075, side * 0.062, 0.174, -0.042, 0.01),
      colorHex: timberHex,
    });
  }

  // Upper horizontal gantry tie beams & steel platform deck
  parts.push({
    geo: makeStrutGeometry(-0.086, 0.108, -0.058, 0.086, 0.108, -0.058, 0.011),
    colorHex: timberHex,
  });
  parts.push({
    geo: makeStrutGeometry(-0.086, 0.108, 0.058, 0.086, 0.108, 0.058, 0.011),
    colorHex: timberHex,
  });

  const deck = new THREE.BoxGeometry(0.132, 0.018, 0.086);
  deck.translate(0, 0.205, 0);
  parts.push({ geo: deck, colorHex: steelHex });

  // Steel pulley supports + spinning-style hoist wheel & short cable
  for (const sz of [-0.022, 0.022]) {
    const bracket = new THREE.BoxGeometry(0.014, 0.044, 0.012);
    bracket.translate(0, 0.228, sz);
    parts.push({ geo: bracket, colorHex: steelHex });
  }
  const wheel = new THREE.TorusGeometry(0.028, 0.0075, 6, 12);
  wheel.translate(0, 0.236, 0);
  parts.push({ geo: wheel, colorHex: accentHex });

  const axle = new THREE.CylinderGeometry(0.007, 0.007, 0.056, 6);
  axle.rotateX(Math.PI / 2);
  axle.translate(0, 0.236, 0);
  parts.push({ geo: axle, colorHex: steelHex });

  const cable = new THREE.CylinderGeometry(0.004, 0.004, 0.095, 5);
  cable.translate(0, 0.172, 0);
  parts.push({ geo: cable, colorHex: steelHex });

  return mergeColoredGeometries(parts);
}

/**
 * Sculpted stone & crystal vitality obelisk-arch (~0.26 tall, grounded at y = 0)
 * framing upgraded forest, berries, herbs, fiber & freshwater deposits.
 */
function buildRarityNatureCrownGeometry(): THREE.BufferGeometry {
  const parts: ColoredGeoPart[] = [];
  const stoneHex = 0xe2e8f0;
  const trimStoneHex = 0xcbd5e1;
  const crystalAccentHex = 0xffffff;

  // Twin carved stone obelisk pillars straddling the deposit
  for (const side of [-1, 1]) {
    const x = side * 0.132;
    const plinth = new THREE.BoxGeometry(0.054, 0.024, 0.054);
    plinth.translate(x, 0.012, 0);
    parts.push({ geo: plinth, colorHex: trimStoneHex });

    const pillar = new THREE.CylinderGeometry(0.017, 0.024, 0.172, 6);
    pillar.translate(x, 0.106, 0);
    parts.push({ geo: pillar, colorHex: stoneHex });

    const capital = new THREE.BoxGeometry(0.044, 0.018, 0.044);
    capital.translate(x, 0.196, 0);
    parts.push({ geo: capital, colorHex: crystalAccentHex });

    // Flanking ground vitality shards
    for (const sz of [-0.056, 0.056]) {
      const shard = new THREE.OctahedronGeometry(0.017, 0);
      shard.scale(0.65, 1.55, 0.65);
      shard.rotateZ(side * -0.2);
      shard.translate(side * 0.108, 0.028, sz);
      parts.push({ geo: shard, colorHex: crystalAccentHex });
    }

    // Graceful two-segment stone arch rising to the keystone
    parts.push({
      geo: makeStrutGeometry(x, 0.198, 0, side * 0.058, 0.244, 0, 0.022, 0.028),
      colorHex: stoneHex,
    });
    parts.push({
      geo: makeStrutGeometry(side * 0.058, 0.244, 0, 0, 0.258, 0, 0.022, 0.028),
      colorHex: stoneHex,
    });
  }

  // Carved shrine keystone crowning the arch
  const keystone = new THREE.OctahedronGeometry(0.028, 0);
  keystone.scale(1.15, 0.85, 0.85);
  keystone.translate(0, 0.258, 0);
  parts.push({ geo: keystone, colorHex: crystalAccentHex });

  return mergeColoredGeometries(parts);
}

/**
 * Ornate timber-and-gold pastoral archway / royal enclosure & pennant banners (~0.245 tall, grounded at y = 0)
 * framing upgraded cattle, sheep, horses, wild_game, bees & fish deposits.
 */
function buildRarityHerdBannerGeometry(): THREE.BufferGeometry {
  const parts: ColoredGeoPart[] = [];
  const timberHex = 0xc89f72;
  const stoneBaseHex = 0xdbeafe;
  const bannerAccentHex = 0xffffff;

  for (const side of [-1, 1]) {
    const x = side * 0.135;

    // Grounded stone footing & carved timber archway post
    const plinth = new THREE.BoxGeometry(0.04, 0.02, 0.04);
    plinth.translate(x, 0.01, 0);
    parts.push({ geo: plinth, colorHex: stoneBaseHex });

    const post = new THREE.CylinderGeometry(0.013, 0.017, 0.21, 6);
    post.translate(x, 0.115, 0);
    parts.push({ geo: post, colorHex: timberHex });

    // Ornate finial spire atop each main post
    const finial = new THREE.OctahedronGeometry(0.02, 0);
    finial.scale(0.85, 1.25, 0.85);
    finial.translate(x, 0.234, 0);
    parts.push({ geo: finial, colorHex: bannerAccentHex });

    // Royal hanging pennant banner tucked cleanly beneath the crossbeam
    const bannerX = side * 0.086;
    const bannerBody = new THREE.BoxGeometry(0.032, 0.056, 0.008);
    bannerBody.translate(bannerX, 0.158, 0);
    parts.push({ geo: bannerBody, colorHex: bannerAccentHex });

    const bannerTip = new THREE.ConeGeometry(0.018, 0.024, 4);
    bannerTip.rotateX(Math.PI);
    bannerTip.rotateY(Math.PI / 4);
    bannerTip.scale(1.0, 1.0, 0.35);
    bannerTip.translate(bannerX, 0.118, 0);
    parts.push({ geo: bannerTip, colorHex: bannerAccentHex });

    // Flanking low royal enclosure wing posts & horizontal rails
    for (const sz of [-0.092, 0.092]) {
      const wingPost = new THREE.CylinderGeometry(0.009, 0.011, 0.072, 5);
      wingPost.translate(x, 0.036, sz);
      parts.push({ geo: wingPost, colorHex: timberHex });

      parts.push({
        geo: makeStrutGeometry(x, 0.052, 0, x, 0.052, sz, 0.01, 0.01),
        colorHex: timberHex,
      });
      parts.push({
        geo: makeStrutGeometry(x, 0.026, 0, x, 0.026, sz, 0.008, 0.008),
        colorHex: timberHex,
      });
    }
  }

  // Ornate overhead timber crossbeam & gold/rarity ridge crest
  const lintel = new THREE.BoxGeometry(0.312, 0.022, 0.024);
  lintel.translate(0, 0.196, 0);
  parts.push({ geo: lintel, colorHex: timberHex });

  const ridge = new THREE.BoxGeometry(0.278, 0.014, 0.016);
  ridge.translate(0, 0.214, 0);
  parts.push({ geo: ridge, colorHex: bannerAccentHex });

  // Central heraldic crest medallion
  const crest = new THREE.OctahedronGeometry(0.028, 0);
  crest.scale(1.15, 1.15, 0.48);
  crest.translate(0, 0.228, 0);
  parts.push({ geo: crest, colorHex: bannerAccentHex });

  return mergeColoredGeometries(parts);
}

/** Multifaceted floating crystal prism for upgraded nature shrines & Tier 4–5 legendary crests. */
function buildRarityCrownCrystalGeometry(): THREE.BufferGeometry {
  const prism = new THREE.OctahedronGeometry(0.032, 0);
  prism.scale(0.72, 1.52, 0.72);
  return sanitizeGeometry(prism);
}

/**
 * High-performance InstancedMesh Mini-Diorama renderer:
 * - Chibi Citizens (colorful bodies, cream/tan heads, lively walk bounce, carry bundles,
 *   golden favorite/poke halos, and tiny brown donkeys!)
 * - Nature & Resources (seasonal pine trees, berry bushes with red dots, stone boulders, iron ore)
 * - Settlement Villages (flickering campfires, cozy pitched-roof huts, golden wheat farms,
 *   granaries, workshops, and scholar libraries)
 * - 3D Landmarks (glowing sacred groves, floating rotating purple monoliths, glowing lava volcanoes)
 * - Transient Effects (expanding wave rings & rising sparkles)
 */
export class DioramaRenderer {
  public readonly root = new THREE.Group();
  /** All home-planet props (citizens, nature, settlements, wonders, satellites, effects) */
  private readonly homeGroup = new THREE.Group();
  /** Off-world deposit props (Helium-3 vents & Mond-Titan outcrops) for the active non-home body */
  private readonly offworldGroup = new THREE.Group();
  private offworldBuiltFor = '';
  private helium3Mesh!: THREE.InstancedMesh;
  private titaniumMesh!: THREE.InstancedMesh;
  private helium3Mat!: THREE.MeshStandardMaterial;
  private offworldRarityRingMesh!: THREE.InstancedMesh;
  private offworldRarityGlowRingMesh!: THREE.InstancedMesh;
  private offworldMineFrameMesh!: THREE.InstancedMesh;
  // Phase 6B: Xeno-Ruins (offworldGroup)
  private xenoObeliskMesh!: THREE.InstancedMesh;
  private xenoCrystalMesh!: THREE.InstancedMesh;
  private xenoGlowMat!: THREE.MeshStandardMaterial;
  private xenoCrystalTransforms: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: number; seed: number }[] = [];
  // Phase 6A: lunar colony structures (offworldGroup)
  private colonyDomeShellMesh!: THREE.InstancedMesh;
  private colonyDomeBaseMesh!: THREE.InstancedMesh;
  private colonyExtractorMesh!: THREE.InstancedMesh;
  private colonyPadMesh!: THREE.InstancedMesh;
  private colonyObservatoryBaseMesh!: THREE.InstancedMesh;
  private colonyObservatoryDishMesh!: THREE.InstancedMesh;
  private colonyDomeMat!: THREE.MeshStandardMaterial;
  private lunarAstroBodyMesh!: THREE.InstancedMesh;
  private lunarAstroHelmetMesh!: THREE.InstancedMesh;
  private lunarAstroPackMesh!: THREE.InstancedMesh;
  private lunarAstroAnchors: {
    center: THREE.Vector3;
    tangentU: THREE.Vector3;
    tangentV: THREE.Vector3;
    radius: number;
    orbitR: number;
    phase: number;
    speed: number;
    hopFreq: number;
    seed: number;
    suitColor: THREE.Color;
  }[] = [];
  private lastOffworldSignature = '';
  private readonly tmpXenoUp = new THREE.Vector3();
  private observatoryTransforms: { pos: THREE.Vector3; quat: THREE.Quaternion; seed: number }[] = [];
  // Phase 6A: rising rockets from home spaceports (homeGroup pool)
  private rocketMesh!: THREE.InstancedMesh;
  private rocketExhaustMesh!: THREE.InstancedMesh;
  private spaceportSites = new Map<number, { pos: THREE.Vector3; normal: THREE.Vector3; civId: number }>();

  private readonly engine: WorldEngine;
  private selectedCitizenId: number | null = null;
  private lastBuildingSignature = '';
  private lastWonderSignature = '';
  private lastWonderCount = 0;
  private lastCosmicCount = 0;
  private lastResourceSignature = 0;

  // Chibi Citizens (sculpted gender/age silhouettes, hairstyles, headgear, role tools & companions)
  private readonly citizenFemaleBodyMesh: THREE.InstancedMesh;
  private readonly citizenMaleBodyMesh: THREE.InstancedMesh;
  private readonly citizenChildBodyMesh: THREE.InstancedMesh;
  private readonly citizenHeadMesh: THREE.InstancedMesh;
  private readonly citizenEyesMesh: THREE.InstancedMesh;
  private readonly citizenHairLongMesh: THREE.InstancedMesh;
  private readonly citizenHairBunMesh: THREE.InstancedMesh;
  private readonly citizenHairShortMesh: THREE.InstancedMesh;
  private readonly citizenBeardMesh: THREE.InstancedMesh;
  private readonly citizenGuardHelmMesh: THREE.InstancedMesh;
  private readonly citizenScholarHatMesh: THREE.InstancedMesh;
  private readonly citizenSpaceHelmetMesh: THREE.InstancedMesh;
  private readonly citizenWinterCollarMesh: THREE.InstancedMesh;
  private readonly citizenGoldenCapeMesh: THREE.InstancedMesh;
  private readonly citizenPickaxeMesh: THREE.InstancedMesh;
  private readonly citizenAxeMesh: THREE.InstancedMesh;
  private readonly citizenGuardGearMesh: THREE.InstancedMesh;
  private readonly citizenScholarStaffMesh: THREE.InstancedMesh;
  private readonly citizenTraderPackMesh: THREE.InstancedMesh;
  private readonly citizenElderCaneMesh: THREE.InstancedMesh;
  private readonly citizenCarryMesh: THREE.InstancedMesh;
  private readonly citizenHaloMesh: THREE.InstancedMesh;
  private readonly heroCrownMesh: THREE.InstancedMesh;
  private readonly alienAntennaStalkMesh: THREE.InstancedMesh;
  private readonly alienAntennaTipMesh: THREE.InstancedMesh;
  private readonly donkeyMesh: THREE.InstancedMesh;
  private readonly handcartMesh: THREE.InstancedMesh;

  // Nature & Resources
  private readonly treeTrunkMesh: THREE.InstancedMesh;
  private readonly treeCanopyMesh: THREE.InstancedMesh;
  private readonly bushMesh: THREE.InstancedMesh;
  private readonly berryDotMesh: THREE.InstancedMesh;
  private readonly stoneMesh: THREE.InstancedMesh;
  private readonly mineralRockMesh: THREE.InstancedMesh;
  private readonly mineralVeinMesh: THREE.InstancedMesh;
  private readonly freshwaterSpringMesh: THREE.InstancedMesh;
  private readonly plantTuftMesh: THREE.InstancedMesh;
  private readonly saltPanMesh: THREE.InstancedMesh;
  private readonly clayMoundMesh: THREE.InstancedMesh;
  private readonly quartzCrystalMesh: THREE.InstancedMesh;
  private readonly oilPoolMesh: THREE.InstancedMesh;
  private readonly herdBodyMesh: THREE.InstancedMesh;
  private readonly herdHeadMesh: THREE.InstancedMesh;
  private readonly herdHornMesh: THREE.InstancedMesh;
  private readonly herdAntlerMesh: THREE.InstancedMesh;
  private readonly beehivePostMesh: THREE.InstancedMesh;
  private readonly beehiveSkepMesh: THREE.InstancedMesh;
  private readonly fishMesh: THREE.InstancedMesh;

  // Deposit Rarity Upgrade Tiers (Stufe 1–5 Rings, Tier 3–5 Structures & Floating Crystal Crowns)
  private readonly depositRarityRingGeo: THREE.BufferGeometry;
  private readonly depositRarityRingMat: THREE.MeshStandardMaterial;
  private readonly depositRarityGlowRingMat: THREE.MeshStandardMaterial;
  private readonly rarityMineFrameGeo: THREE.BufferGeometry;
  private readonly rarityStructureMat: THREE.MeshStandardMaterial;
  private readonly depositRarityRingMesh: THREE.InstancedMesh;
  private readonly depositRarityGlowRingMesh: THREE.InstancedMesh;
  private readonly rarityMineFrameMesh: THREE.InstancedMesh;
  private readonly rarityNatureCrownMesh: THREE.InstancedMesh;
  private readonly rarityHerdBannerMesh: THREE.InstancedMesh;
  private readonly rarityCrownCrystalMesh: THREE.InstancedMesh;
  private readonly rarityCrownCrystalMat: THREE.MeshStandardMaterial;

  // Settlement Buildings (All 6 Epochs)
  private readonly campfireBaseMesh: THREE.InstancedMesh;
  private readonly campfireFlameMesh: THREE.InstancedMesh;
  private readonly fireSparkMesh: THREE.InstancedMesh;
  private readonly hutWallMesh: THREE.InstancedMesh;
  private readonly hutRoofMesh: THREE.InstancedMesh;
  private readonly farmMesh: THREE.InstancedMesh;
  private readonly pastureFenceMesh: THREE.InstancedMesh;
  private readonly pastureAnimalsMesh: THREE.InstancedMesh;
  private readonly apiaryMesh: THREE.InstancedMesh;
  private readonly forestryMesh: THREE.InstancedMesh;
  private readonly workshopMesh: THREE.InstancedMesh;
  private readonly libraryMesh: THREE.InstancedMesh;
  private readonly templeMesh: THREE.InstancedMesh;
  private readonly factoryMesh: THREE.InstancedMesh;
  private readonly factorySmokeMesh: THREE.InstancedMesh;
  private readonly skyscraperMesh: THREE.InstancedMesh;
  private readonly solarParkMesh: THREE.InstancedMesh;
  private readonly domeMesh: THREE.InstancedMesh;
  private readonly spaceportPadMesh: THREE.InstancedMesh;
  private readonly spaceportRocketMesh: THREE.InstancedMesh;

  // Phase 3: World Wonders, Hero Monuments & Orbital Satellites
  private readonly wonderMesh: THREE.InstancedMesh;
  private readonly wonderRingMesh: THREE.InstancedMesh;
  private readonly monumentMesh: THREE.InstancedMesh;
  private readonly satelliteBodyMesh: THREE.InstancedMesh;
  private readonly satelliteWingMesh: THREE.InstancedMesh;

  // 3D Landmarks
  private readonly groveTrunkMesh: THREE.InstancedMesh;
  private readonly groveCanopyMesh: THREE.InstancedMesh;
  private readonly monolithMesh: THREE.InstancedMesh;
  private readonly volcanoConeMesh: THREE.InstancedMesh;
  private readonly volcanoLavaMesh: THREE.InstancedMesh;
  // Phase 4: Cosmic Landmarks & Overgrown Ruins
  private readonly crashedShipHullMesh: THREE.InstancedMesh;
  private readonly crashedShipCoreMesh: THREE.InstancedMesh;
  private readonly shipSmokeMesh: THREE.InstancedMesh;
  private readonly meteorCraterMesh: THREE.InstancedMesh;
  private readonly starmetalCrystalMesh: THREE.InstancedMesh;
  private readonly ruinStoneMesh: THREE.InstancedMesh;
  private readonly ruinMossMesh: THREE.InstancedMesh;

  // Transient Effects
  private readonly effectRingMesh: THREE.InstancedMesh;
  private readonly effectSparkleMesh: THREE.InstancedMesh;

  // Cached animated positions for landmarks, campfires, factories & completed wonders
  private campfireTransforms: { pos: THREE.Vector3; quat: THREE.Quaternion; seed: number }[] = [];
  private workshopSparkTransforms: { pos: THREE.Vector3; normal: THREE.Vector3; seed: number }[] = [];
  private monolithTransforms: { pos: THREE.Vector3; quat: THREE.Quaternion; seed: number }[] = [];
  private volcanoLavaTransforms: { pos: THREE.Vector3; quat: THREE.Quaternion; seed: number }[] = [];
  private crashedShipTransforms: {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    smokeOrigin: THREE.Vector3;
    normal: THREE.Vector3;
    seed: number;
  }[] = [];
  private starmetalShards: {
    tileId: number;
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    baseScaleX: number;
    baseScaleY: number;
    baseScaleZ: number;
    seed: number;
  }[] = [];
  private factorySmokeTransforms: { pos: THREE.Vector3; normal: THREE.Vector3; seed: number }[] = [];
  private completedWonderRings: { pos: THREE.Vector3; quat: THREE.Quaternion; color: THREE.Color; seed: number }[] = [];
  private herdAnimalTransforms: {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    sx: number;
    sy: number;
    sz: number;
    seed: number;
    kind: 'cattle' | 'sheep' | 'wild_game' | 'horses';
    accentIdx: number;
  }[] = [];
  private fishSchoolTransforms: {
    tileCenter: THREE.Vector3;
    tangentU: THREE.Vector3;
    tangentV: THREE.Vector3;
    radius: number;
    orbitR: number;
    phase: number;
    speed: number;
    scale: number;
  }[] = [];
  private freshwaterTransforms: {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    scale: number;
    seed: number;
  }[] = [];
  private rarityCrystalTransforms: {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    baseLiftY: number;
    scale: number;
    color: THREE.Color;
    isHighTier: boolean;
    seed: number;
  }[] = [];

  // Reusable scratch objects
  private readonly dummy = new THREE.Object3D();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpVecD = new THREE.Vector3();
  private readonly tmpVecE = new THREE.Vector3();
  private readonly tmpTangentU = new THREE.Vector3();
  private readonly tmpTangentV = new THREE.Vector3();
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();
  private readonly tmpQuatC = new THREE.Quaternion();
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpPokeColor = new THREE.Color(0xfef08a);
  private readonly tmpPlagueColor = new THREE.Color(0x84cc16);
  private readonly tmpShipSmokeDark = new THREE.Color(0x334155);
  private readonly tmpShipSmokeCyan = new THREE.Color(0x22d3ee);
  private readonly tmpHutWallColor = new THREE.Color(0xe6d3b3);
  private readonly tmpStoneWallColor = new THREE.Color(0xf1ece1);
  private readonly tmpTerracottaColor = new THREE.Color(0xc85a32);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];
  private readonly instancedMeshes: THREE.InstancedMesh[] = [];

  constructor(engine: WorldEngine) {
    this.engine = engine;
    this.root.add(this.homeGroup);
    this.root.add(this.offworldGroup);

    // Shared 3D Rarity Ring & Structural Upgrade assets (used on both Home & Off-World bodies)
    this.depositRarityRingGeo = this.trackGeo(buildDepositRarityRingGeometry());
    this.depositRarityRingMat = this.trackMat(
      tintEmissiveByInstanceColor(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xffffff,
          emissiveIntensity: 0.35,
          roughness: 0.35,
          metalness: 0.16,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    );
    this.depositRarityGlowRingMat = this.trackMat(
      tintEmissiveByInstanceColor(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xffffff,
          emissiveIntensity: 1.35,
          roughness: 0.22,
          metalness: 0.2,
          toneMapped: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    );
    this.rarityMineFrameGeo = this.trackGeo(buildRarityMineFrameGeometry());
    this.rarityStructureMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.44,
        metalness: 0.32,
      }),
    );

    this.buildOffworldMeshes();

    // --- 1. Chibi Citizens (sculpted gender/age bodies, heads, eyes, hairstyles, headgear & role tools) ---
    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.64, metalness: 0.06 }),
    );
    this.citizenFemaleBodyMesh = this.makeInstanced(
      this.trackGeo(buildFemaleDressBodyGeometry()),
      bodyMat,
      MAX_CITIZENS,
    );
    this.citizenMaleBodyMesh = this.makeInstanced(
      this.trackGeo(buildMaleTunicBodyGeometry()),
      bodyMat,
      MAX_CITIZENS,
    );
    this.citizenChildBodyMesh = this.makeInstanced(
      this.trackGeo(buildChildBodyGeometry()),
      bodyMat,
      MAX_CITIZENS,
    );

    const headGeo = this.trackGeo(buildChibiHeadGeometry());
    const headMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.02 }),
    );
    this.citizenHeadMesh = this.makeInstanced(headGeo, headMat, MAX_CITIZENS);

    const eyesGeo = this.trackGeo(buildChibiEyesGeometry());
    const eyesMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.2, metalness: 0.12 }),
    );
    this.citizenEyesMesh = this.makeInstanced(eyesGeo, eyesMat, MAX_CITIZENS);

    const hairMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.76, metalness: 0.04 }),
    );
    this.citizenHairLongMesh = this.makeInstanced(
      this.trackGeo(buildLongHairGeometry()),
      hairMat,
      MAX_CITIZENS,
    );
    this.citizenHairBunMesh = this.makeInstanced(
      this.trackGeo(buildBunHairGeometry()),
      hairMat,
      MAX_CITIZENS,
    );
    this.citizenHairShortMesh = this.makeInstanced(
      this.trackGeo(buildShortHairGeometry()),
      hairMat,
      MAX_CITIZENS,
    );
    this.citizenBeardMesh = this.makeInstanced(
      this.trackGeo(buildBeardGeometry()),
      hairMat,
      MAX_CITIZENS,
    );

    const guardHelmMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.74 }),
    );
    this.citizenGuardHelmMesh = this.makeInstanced(
      this.trackGeo(buildGuardHelmGeometry()),
      guardHelmMat,
      MAX_CITIZENS,
    );

    const scholarHatMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.74, metalness: 0.06 }),
    );
    this.citizenScholarHatMesh = this.makeInstanced(
      this.trackGeo(buildScholarHatGeometry()),
      scholarHatMat,
      MAX_CITIZENS,
    );

    const spaceHelmetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeaf6ff,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.16,
        roughness: 0.16,
        metalness: 0.35,
      }),
    );
    this.citizenSpaceHelmetMesh = this.makeInstanced(
      this.trackGeo(buildSpaceHelmetGeometry()),
      spaceHelmetMat,
      MAX_CITIZENS,
    );

    const winterCollarMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf1e6d6, roughness: 0.92, metalness: 0.0 }),
    );
    this.citizenWinterCollarMesh = this.makeInstanced(
      this.trackGeo(buildWinterCollarGeometry()),
      winterCollarMat,
      MAX_CITIZENS,
    );

    const goldenCapeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xb45309,
        emissiveIntensity: 0.42,
        roughness: 0.34,
        metalness: 0.55,
      }),
    );
    this.citizenGoldenCapeMesh = this.makeInstanced(
      this.trackGeo(buildGoldenCapeGeometry()),
      goldenCapeMat,
      MAX_CITIZENS,
    );

    const toolMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.44, metalness: 0.58 }),
    );
    this.citizenPickaxeMesh = this.makeInstanced(
      this.trackGeo(buildPickaxeToolGeometry()),
      toolMetalMat,
      MAX_CITIZENS,
    );
    this.citizenAxeMesh = this.makeInstanced(
      this.trackGeo(buildAxeToolGeometry()),
      toolMetalMat,
      MAX_CITIZENS,
    );

    const guardGearMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.62 }),
    );
    this.citizenGuardGearMesh = this.makeInstanced(
      this.trackGeo(buildGuardSpearShieldGeometry()),
      guardGearMat,
      MAX_CITIZENS,
    );

    const staffMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb47b44,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.18,
        roughness: 0.58,
        metalness: 0.18,
      }),
    );
    this.citizenScholarStaffMesh = this.makeInstanced(
      this.trackGeo(buildScholarStaffGeometry()),
      staffMat,
      MAX_CITIZENS,
    );

    const traderPackMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x925932, roughness: 0.84, metalness: 0.05 }),
    );
    this.citizenTraderPackMesh = this.makeInstanced(
      this.trackGeo(buildTraderBackpackGeometry()),
      traderPackMat,
      MAX_CITIZENS,
    );

    const caneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.85, metalness: 0.04 }),
    );
    this.citizenElderCaneMesh = this.makeInstanced(
      this.trackGeo(buildElderCaneGeometry()),
      caneMat,
      MAX_CITIZENS,
    );

    const carryGeo = this.trackGeo(new THREE.BoxGeometry(0.048, 0.048, 0.048));
    carryGeo.translate(0, 0.115, 0.068);
    const carryMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 }),
    );
    this.citizenCarryMesh = this.makeInstanced(carryGeo, carryMat, MAX_CITIZENS);

    const haloGeo = this.trackGeo(new THREE.TorusGeometry(0.074, 0.014, 6, 16));
    haloGeo.rotateX(Math.PI / 2);
    haloGeo.translate(0, 0.245, 0);
    const haloMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xfde047 }),
    );
    this.citizenHaloMesh = this.makeInstanced(haloGeo, haloMat, MAX_HALOS);

    const heroCrownGeo = this.trackGeo(buildHeroCrownGeometry());
    const heroCrownMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.45,
        roughness: 0.22,
        metalness: 0.55,
      }),
    );
    this.heroCrownMesh = this.makeInstanced(heroCrownGeo, heroCrownMat, MAX_HERO_CROWNS);

    const alienStalkGeo = this.trackGeo(buildAlienAntennaStalksGeometry());
    const alienStalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x0d9488,
        emissiveIntensity: 0.7,
        roughness: 0.35,
        metalness: 0.15,
      }),
    );
    this.alienAntennaStalkMesh = this.makeInstanced(
      alienStalkGeo,
      alienStalkMat,
      MAX_ALIEN_ANTENNAS,
    );

    const alienTipGeo = this.trackGeo(buildAlienAntennaTipsGeometry());
    const alienTipMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x99f6e4,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.85,
        roughness: 0.2,
        metalness: 0.1,
      }),
    );
    this.alienAntennaTipMesh = this.makeInstanced(alienTipGeo, alienTipMat, MAX_ALIEN_ANTENNAS);

    const donkeyGeo = this.trackGeo(buildDonkeyGeometry());
    const donkeyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.85, metalness: 0.02 }),
    );
    this.donkeyMesh = this.makeInstanced(donkeyGeo, donkeyMat, MAX_DONKEYS);

    const handcartGeo = this.trackGeo(buildHandcartGeometry());
    const handcartMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.82, metalness: 0.08 }),
    );
    this.handcartMesh = this.makeInstanced(handcartGeo, handcartMat, MAX_DONKEYS);

    // --- 2. Nature & Resources ---
    const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.028, 0.11, 5));
    trunkGeo.translate(0, 0.055, 0);
    const trunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.9 }),
    );
    this.treeTrunkMesh = this.makeInstanced(trunkGeo, trunkMat, MAX_TREES);

    const canopyGeo = this.trackGeo(buildPineCanopyGeometry());
    const canopyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.02 }),
    );
    this.treeCanopyMesh = this.makeInstanced(canopyGeo, canopyMat, MAX_TREES);

    const bushGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.064, 0));
    bushGeo.scale(1.15, 0.78, 1.15);
    bushGeo.translate(0, 0.042, 0);
    const bushMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2e8b4e, roughness: 0.85 }),
    );
    this.bushMesh = this.makeInstanced(bushGeo, bushMat, MAX_BUSHES);

    const berryGeo = this.trackGeo(new THREE.SphereGeometry(0.015, 5, 5));
    const berryMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x4c0519, roughness: 0.45 }),
    );
    this.berryDotMesh = this.makeInstanced(berryGeo, berryMat, MAX_BERRIES);

    const stoneGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.068, 0));
    stoneGeo.scale(1.15, 0.72, 0.95);
    stoneGeo.translate(0, 0.036, 0);
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.06 }),
    );
    this.stoneMesh = this.makeInstanced(stoneGeo, stoneMat, MAX_STONES);

    const mineralRockGeo = this.trackGeo(buildMineralRockGeometry());
    const mineralRockMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.2 }),
    );
    this.mineralRockMesh = this.makeInstanced(mineralRockGeo, mineralRockMat, MAX_MINERALS);

    const mineralVeinGeo = this.trackGeo(buildMineralVeinGeometry());
    const mineralVeinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x1e293b,
        emissiveIntensity: 0.35,
        roughness: 0.24,
        metalness: 0.84,
      }),
    );
    this.mineralVeinMesh = this.makeInstanced(mineralVeinGeo, mineralVeinMat, MAX_MINERALS);

    const freshwaterGeo = this.trackGeo(buildFreshwaterSpringGeometry());
    const freshwaterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x0284c7,
        emissiveIntensity: 0.52,
        roughness: 0.12,
        metalness: 0.22,
      }),
    );
    this.freshwaterSpringMesh = this.makeInstanced(freshwaterGeo, freshwaterMat, MAX_FRESHWATER);

    const plantTuftGeo = this.trackGeo(buildPlantTuftGeometry());
    const plantTuftMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.04 }),
    );
    this.plantTuftMesh = this.makeInstanced(plantTuftGeo, plantTuftMat, MAX_PLANT_TUFTS);

    const saltPanGeo = this.trackGeo(buildSaltPanGeometry());
    const saltPanMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x94a3b8,
        emissiveIntensity: 0.24,
        roughness: 0.22,
        metalness: 0.18,
      }),
    );
    this.saltPanMesh = this.makeInstanced(saltPanGeo, saltPanMat, MAX_SALT_PANS);

    const clayMoundGeo = this.trackGeo(buildClayMoundGeometry());
    const clayMoundMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.04 }),
    );
    this.clayMoundMesh = this.makeInstanced(clayMoundGeo, clayMoundMat, MAX_CLAY_MOUNDS);

    const quartzGeo = this.trackGeo(buildQuartzClusterGeometry());
    const quartzMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x6b21a8,
        emissiveIntensity: 0.48,
        transparent: true,
        opacity: 0.88,
        roughness: 0.12,
        metalness: 0.25,
      }),
    );
    this.quartzCrystalMesh = this.makeInstanced(quartzGeo, quartzMat, MAX_QUARTZ);

    const oilPoolGeo = this.trackGeo(buildOilPoolGeometry());
    const oilPoolMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x312e81,
        emissiveIntensity: 0.36,
        roughness: 0.08,
        metalness: 0.88,
      }),
    );
    this.oilPoolMesh = this.makeInstanced(oilPoolGeo, oilPoolMat, MAX_OIL_POOLS);

    const herdBodyGeo = this.trackGeo(buildHerdBodyGeometry());
    const herdBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.02 }),
    );
    this.herdBodyMesh = this.makeInstanced(herdBodyGeo, herdBodyMat, MAX_HERD_ANIMALS);

    const herdHeadGeo = this.trackGeo(buildHerdHeadGeometry());
    const herdHeadMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.02 }),
    );
    this.herdHeadMesh = this.makeInstanced(herdHeadGeo, herdHeadMat, MAX_HERD_ANIMALS);

    const herdHornGeo = this.trackGeo(buildCattleHornsGeometry());
    const herdHornMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf5ead6, roughness: 0.55, metalness: 0.05 }),
    );
    this.herdHornMesh = this.makeInstanced(herdHornGeo, herdHornMat, MAX_HERD_ANIMALS);

    const herdAntlerGeo = this.trackGeo(buildDeerAntlersGeometry());
    const herdAntlerMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb8946a, roughness: 0.72, metalness: 0.04 }),
    );
    this.herdAntlerMesh = this.makeInstanced(herdAntlerGeo, herdAntlerMat, MAX_HERD_ANIMALS);

    const beehivePostGeo = this.trackGeo(buildBeehivePostGeometry());
    const beehivePostMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 }),
    );
    this.beehivePostMesh = this.makeInstanced(beehivePostGeo, beehivePostMat, MAX_BEEHIVES);

    const beehiveSkepGeo = this.trackGeo(buildBeehiveSkepGeometry());
    const beehiveSkepMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x854d0e,
        emissiveIntensity: 0.3,
        roughness: 0.62,
      }),
    );
    this.beehiveSkepMesh = this.makeInstanced(beehiveSkepGeo, beehiveSkepMat, MAX_BEEHIVES);

    const fishGeo = this.trackGeo(buildFishGeometry());
    const fishMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x0891b2,
        emissiveIntensity: 0.45,
        roughness: 0.22,
        metalness: 0.52,
      }),
    );
    this.fishMesh = this.makeInstanced(fishGeo, fishMat, MAX_FISH);

    // --- 2b. Deposit Rarity Tiers (Stufe 1–5 3D Hex Rings & Tier 3–5 Structural Upgrade Models) ---
    this.depositRarityRingMesh = this.makeInstanced(
      this.depositRarityRingGeo,
      this.depositRarityRingMat,
      MAX_RARITY_RINGS,
    );
    this.depositRarityRingMesh.renderOrder = 6;

    this.depositRarityGlowRingMesh = this.makeInstanced(
      this.depositRarityRingGeo,
      this.depositRarityGlowRingMat,
      MAX_RARITY_RINGS,
    );
    this.depositRarityGlowRingMesh.renderOrder = 7;

    this.rarityMineFrameMesh = this.makeInstanced(
      this.rarityMineFrameGeo,
      this.rarityStructureMat,
      MAX_RARITY_STRUCTURES,
    );
    this.rarityNatureCrownMesh = this.makeInstanced(
      this.trackGeo(buildRarityNatureCrownGeometry()),
      this.rarityStructureMat,
      MAX_RARITY_STRUCTURES,
    );
    this.rarityHerdBannerMesh = this.makeInstanced(
      this.trackGeo(buildRarityHerdBannerGeometry()),
      this.rarityStructureMat,
      MAX_RARITY_STRUCTURES,
    );

    const rarityCrystalGeo = this.trackGeo(buildRarityCrownCrystalGeometry());
    this.rarityCrownCrystalMat = this.trackMat(
      tintEmissiveByInstanceColor(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xffffff,
          emissiveIntensity: 1.35,
          roughness: 0.16,
          metalness: 0.22,
          toneMapped: false,
        }),
      ),
    );
    this.rarityCrownCrystalMesh = this.makeInstanced(
      rarityCrystalGeo,
      this.rarityCrownCrystalMat,
      MAX_RARITY_STRUCTURES,
    );

    // --- 3. Settlement Buildings ---
    const cfBaseGeo = this.trackGeo(new THREE.TorusGeometry(0.056, 0.016, 5, 8));
    cfBaseGeo.rotateX(Math.PI / 2);
    cfBaseGeo.translate(0, 0.014, 0);
    const cfBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9 }),
    );
    this.campfireBaseMesh = this.makeInstanced(cfBaseGeo, cfBaseMat, MAX_CAMPFIRES);

    const cfFlameGeo = this.trackGeo(new THREE.ConeGeometry(0.044, 0.115, 6));
    cfFlameGeo.translate(0, 0.058, 0);
    const cfFlameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffa726,
        emissive: 0xff6d00,
        emissiveIntensity: 1.5,
        roughness: 0.4,
      }),
    );
    this.campfireFlameMesh = this.makeInstanced(cfFlameGeo, cfFlameMat, MAX_CAMPFIRES);

    const fireSparkGeo = this.trackGeo(new THREE.OctahedronGeometry(0.011, 0));
    const fireSparkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xff8c00,
        emissiveIntensity: 1.75,
        roughness: 0.3,
      }),
    );
    this.fireSparkMesh = this.makeInstanced(fireSparkGeo, fireSparkMat, MAX_FIRE_SPARKS);

    const hutWallGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.088, 0.11));
    hutWallGeo.translate(0, 0.044, 0);
    const hutWallMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
    );
    this.hutWallMesh = this.makeInstanced(hutWallGeo, hutWallMat, MAX_HUTS);

    const hutRoofGeo = this.trackGeo(new THREE.ConeGeometry(0.098, 0.088, 4));
    hutRoofGeo.rotateY(Math.PI / 4);
    hutRoofGeo.translate(0, 0.128, 0);
    const hutRoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.04 }),
    );
    this.hutRoofMesh = this.makeInstanced(hutRoofGeo, hutRoofMat, MAX_HUTS);

    const farmGeo = this.trackGeo(buildWheatPatchGeometry());
    const farmMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0x422006, roughness: 0.85 }),
    );
    this.farmMesh = this.makeInstanced(farmGeo, farmMat, MAX_FARMS);

    const pastureFenceGeo = this.trackGeo(buildPastureFenceGeometry());
    const pastureFenceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.02,
      }),
    );
    this.pastureFenceMesh = this.makeInstanced(
      pastureFenceGeo,
      pastureFenceMat,
      MAX_SPECIAL_BUILDINGS,
    );

    const pastureAnimalsGeo = this.trackGeo(buildPastureAnimalsGeometry());
    const pastureAnimalsMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.02,
      }),
    );
    this.pastureAnimalsMesh = this.makeInstanced(
      pastureAnimalsGeo,
      pastureAnimalsMat,
      MAX_SPECIAL_BUILDINGS,
    );

    const apiaryGeo = this.trackGeo(buildApiaryGeometry());
    const apiaryMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.04,
      }),
    );
    this.apiaryMesh = this.makeInstanced(apiaryGeo, apiaryMat, MAX_SPECIAL_BUILDINGS);

    const forestryGeo = this.trackGeo(buildForestryNurseryGeometry());
    const forestryMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.82,
        metalness: 0.02,
      }),
    );
    this.forestryMesh = this.makeInstanced(forestryGeo, forestryMat, MAX_SPECIAL_BUILDINGS);

    const workshopGeo = this.trackGeo(buildWorkshopGeometry());
    const workshopMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.78, metalness: 0.15 }),
    );
    this.workshopMesh = this.makeInstanced(workshopGeo, workshopMat, MAX_SPECIAL_BUILDINGS);

    const libraryGeo = this.trackGeo(buildLibraryTowerGeometry());
    const libraryMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        emissive: 0x1e3a5f,
        emissiveIntensity: 0.45,
        roughness: 0.55,
      }),
    );
    this.libraryMesh = this.makeInstanced(libraryGeo, libraryMat, MAX_SPECIAL_BUILDINGS);

    // Phase 3 Epoch Buildings (Antike -> Raumfahrt)
    const templeGeo = this.trackGeo(buildTempleGeometry());
    const templeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0x45310f,
        emissiveIntensity: 0.22,
        roughness: 0.46,
        metalness: 0.14,
      }),
    );
    this.templeMesh = this.makeInstanced(templeGeo, templeMat, MAX_SPECIAL_BUILDINGS);

    const factoryGeo = this.trackGeo(buildFactoryGeometry());
    const factoryMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb9382c,
        roughness: 0.82,
        metalness: 0.12,
      }),
    );
    this.factoryMesh = this.makeInstanced(factoryGeo, factoryMat, MAX_SPECIAL_BUILDINGS);

    const smokeGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.032, 1));
    const smokeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9ca3af,
        transparent: true,
        opacity: 0.62,
        roughness: 0.95,
        depthWrite: false,
      }),
    );
    this.factorySmokeMesh = this.makeInstanced(smokeGeo, smokeMat, MAX_FACTORY_SMOKE);
    this.factorySmokeMesh.renderOrder = 12;

    const skyscraperGeo = this.trackGeo(buildSkyscraperGeometry());
    const skyscraperMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0369a1,
        emissiveIntensity: 0.48,
        roughness: 0.18,
        metalness: 0.68,
      }),
    );
    this.skyscraperMesh = this.makeInstanced(skyscraperGeo, skyscraperMat, MAX_SPECIAL_BUILDINGS);

    const solarParkGeo = this.trackGeo(buildSolarParkGeometry());
    const solarParkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        emissive: 0x1e3a8a,
        emissiveIntensity: 0.52,
        roughness: 0.14,
        metalness: 0.84,
      }),
    );
    this.solarParkMesh = this.makeInstanced(solarParkGeo, solarParkMat, MAX_SPECIAL_BUILDINGS);

    const domeGeo = this.trackGeo(buildFutureDomeGeometry());
    const domeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.78,
        roughness: 0.15,
        metalness: 0.25,
      }),
    );
    this.domeMesh = this.makeInstanced(domeGeo, domeMat, MAX_SPECIAL_BUILDINGS);
    this.domeMesh.renderOrder = 10;

    const spaceportPadGeo = this.trackGeo(buildSpaceportPadGeometry());
    const spaceportPadMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        emissive: 0x0f172a,
        roughness: 0.45,
        metalness: 0.65,
      }),
    );
    this.spaceportPadMesh = this.makeInstanced(spaceportPadGeo, spaceportPadMat, MAX_SPECIAL_BUILDINGS);

    const spaceportRocketGeo = this.trackGeo(buildSpaceportRocketGeometry());
    const spaceportRocketMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.28,
        roughness: 0.2,
        metalness: 0.78,
      }),
    );
    this.spaceportRocketMesh = this.makeInstanced(
      spaceportRocketGeo,
      spaceportRocketMat,
      MAX_SPECIAL_BUILDINGS,
    );

    // Phase 6A: in-flight rockets (shared geometry) with glowing additive exhaust plumes
    const flightRocketMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xf97316,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.7,
      }),
    );
    this.rocketMesh = this.makeInstanced(spaceportRocketGeo, flightRocketMat, MAX_ROCKETS);
    const exhaustGeo = this.trackGeo(buildRocketExhaustGeometry());
    const exhaustMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.rocketExhaustMesh = this.makeInstanced(exhaustGeo, exhaustMat, MAX_ROCKETS);
    this.rocketExhaustMesh.renderOrder = 14;

    // --- 3b. Phase 3: 3D World Wonders, Hero Monuments & Orbital Satellites ---
    const wonderGeo = this.trackGeo(buildWonderMonumentGeometry());
    const wonderMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x3f2e08,
        emissiveIntensity: 0.35,
        roughness: 0.32,
        metalness: 0.45,
      }),
    );
    this.wonderMesh = this.makeInstanced(wonderGeo, wonderMat, MAX_WONDERS);

    const wonderRingGeo = this.trackGeo(new THREE.TorusGeometry(0.24, 0.018, 6, 24));
    wonderRingGeo.rotateX(Math.PI / 2);
    const wonderRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.wonderRingMesh = this.makeInstanced(wonderRingGeo, wonderRingMat, MAX_WONDERS);
    this.wonderRingMesh.renderOrder = 13;

    const monumentGeo = this.trackGeo(buildMonumentObeliskGeometry());
    const monumentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xb45309,
        emissiveIntensity: 0.4,
        roughness: 0.26,
        metalness: 0.52,
      }),
    );
    this.monumentMesh = this.makeInstanced(monumentGeo, monumentMat, MAX_MONUMENTS);

    const satBodyGeo = this.trackGeo(buildSatelliteBodyGeometry());
    const satBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        emissive: 0x64748b,
        emissiveIntensity: 0.4,
        roughness: 0.2,
        metalness: 0.88,
      }),
    );
    this.satelliteBodyMesh = this.makeInstanced(satBodyGeo, satBodyMat, MAX_SATELLITES);

    const satWingGeo = this.trackGeo(buildSatelliteWingsGeometry());
    const satWingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x1e3a8a,
        emissiveIntensity: 0.65,
        roughness: 0.16,
        metalness: 0.78,
      }),
    );
    this.satelliteWingMesh = this.makeInstanced(satWingGeo, satWingMat, MAX_SATELLITES);

    // --- 4. 3D Landmarks ---
    const groveTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.042, 0.072, 0.3, 7));
    groveTrunkGeo.translate(0, 0.15, 0);
    const groveTrunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd6bfa2, roughness: 0.8 }),
    );
    this.groveTrunkMesh = this.makeInstanced(groveTrunkGeo, groveTrunkMat, MAX_LANDMARKS);

    const groveCanopyGeo = this.trackGeo(buildSacredGroveCanopyGeometry());
    const groveCanopyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x059669,
        emissiveIntensity: 0.9,
        roughness: 0.45,
      }),
    );
    this.groveCanopyMesh = this.makeInstanced(groveCanopyGeo, groveCanopyMat, MAX_LANDMARKS);

    const monolithGeo = this.trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    monolithGeo.scale(0.85, 2.55, 0.85);
    const monolithMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0x9333ea,
        emissiveIntensity: 1.25,
        roughness: 0.22,
        metalness: 0.35,
      }),
    );
    this.monolithMesh = this.makeInstanced(monolithGeo, monolithMat, MAX_LANDMARKS);

    const volcanoConeGeo = this.trackGeo(new THREE.CylinderGeometry(0.095, 0.24, 0.32, 8));
    volcanoConeGeo.translate(0, 0.14, 0);
    const volcanoConeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3f373c, roughness: 0.92 }),
    );
    this.volcanoConeMesh = this.makeInstanced(volcanoConeGeo, volcanoConeMat, MAX_LANDMARKS);

    const volcanoLavaGeo = this.trackGeo(new THREE.CylinderGeometry(0.075, 0.06, 0.06, 8));
    volcanoLavaGeo.translate(0, 0.295, 0);
    const volcanoLavaMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff7043,
        emissive: 0xff3d00,
        emissiveIntensity: 1.8,
        roughness: 0.35,
      }),
    );
    this.volcanoLavaMesh = this.makeInstanced(volcanoLavaGeo, volcanoLavaMat, MAX_LANDMARKS);

    // Phase 4: Crashed Spaceship, Meteor Crater & Finite Starmetal Crystals, Overgrown Ancient Ruins
    const crashedShipHullGeo = this.trackGeo(buildCrashedShipHullGeometry());
    const crashedShipHullMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0x0f172a,
        emissiveIntensity: 0.25,
        roughness: 0.32,
        metalness: 0.76,
      }),
    );
    this.crashedShipHullMesh = this.makeInstanced(
      crashedShipHullGeo,
      crashedShipHullMat,
      MAX_LANDMARKS,
    );

    const crashedShipCoreGeo = this.trackGeo(buildCrashedShipCoreGeometry());
    const crashedShipCoreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.8,
        roughness: 0.2,
        metalness: 0.35,
      }),
    );
    this.crashedShipCoreMesh = this.makeInstanced(
      crashedShipCoreGeo,
      crashedShipCoreMat,
      MAX_LANDMARKS,
    );

    const shipSmokeGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.036, 1));
    const shipSmokeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x0e7490,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.56,
        roughness: 0.92,
        depthWrite: false,
      }),
    );
    this.shipSmokeMesh = this.makeInstanced(shipSmokeGeo, shipSmokeMat, MAX_SHIP_SMOKE);
    this.shipSmokeMesh.renderOrder = 13;

    const meteorCraterGeo = this.trackGeo(buildMeteorCraterGeometry());
    const meteorCraterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2d2433,
        emissive: 0x1a0b24,
        emissiveIntensity: 0.28,
        roughness: 0.94,
        metalness: 0.14,
      }),
    );
    this.meteorCraterMesh = this.makeInstanced(meteorCraterGeo, meteorCraterMat, MAX_LANDMARKS);

    const starmetalGeo = this.trackGeo(buildStarmetalCrystalGeometry());
    const starmetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf0abfc,
        emissive: 0xc026d3,
        emissiveIntensity: 1.55,
        roughness: 0.18,
        metalness: 0.35,
      }),
    );
    this.starmetalCrystalMesh = this.makeInstanced(
      starmetalGeo,
      starmetalMat,
      MAX_STARMETAL_SHARDS,
    );

    const ruinStoneGeo = this.trackGeo(buildAncientRuinStoneGeometry());
    const ruinStoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa8a29e,
        roughness: 0.92,
        metalness: 0.05,
      }),
    );
    this.ruinStoneMesh = this.makeInstanced(ruinStoneGeo, ruinStoneMat, MAX_LANDMARKS);

    const ruinMossGeo = this.trackGeo(buildAncientRuinMossGeometry());
    const ruinMossMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4d7c0f,
        emissive: 0x1a2e05,
        emissiveIntensity: 0.22,
        roughness: 0.88,
      }),
    );
    this.ruinMossMesh = this.makeInstanced(ruinMossGeo, ruinMossMat, MAX_LANDMARKS);

    // --- 5. Transient Effects ---
    const effectRingGeo = this.trackGeo(new THREE.TorusGeometry(0.32, 0.024, 6, 24));
    effectRingGeo.rotateX(Math.PI / 2);
    const effectRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.effectRingMesh = this.makeInstanced(effectRingGeo, effectRingMat, MAX_EFFECT_RINGS);
    this.effectRingMesh.renderOrder = 14;

    const sparkleGeo = this.trackGeo(new THREE.OctahedronGeometry(0.04, 0));
    const sparkleMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.effectSparkleMesh = this.makeInstanced(sparkleGeo, sparkleMat, MAX_EFFECT_SPARKLES);
    this.effectSparkleMesh.renderOrder = 15;

    // Enable soft directional shadows on tall/sculptural diorama structures (kept selective for 60 FPS!)
    for (const shadowCaster of [
      this.treeCanopyMesh,
      this.hutWallMesh,
      this.hutRoofMesh,
      this.pastureFenceMesh,
      this.pastureAnimalsMesh,
      this.apiaryMesh,
      this.forestryMesh,
      this.workshopMesh,
      this.libraryMesh,
      this.templeMesh,
      this.factoryMesh,
      this.skyscraperMesh,
      this.spaceportPadMesh,
      this.spaceportRocketMesh,
      this.wonderMesh,
      this.monumentMesh,
      this.crashedShipHullMesh,
      this.ruinStoneMesh,
      this.rarityMineFrameMesh,
      this.rarityNatureCrownMesh,
      this.rarityHerdBannerMesh,
    ]) {
      shadowCaster.castShadow = true;
      shadowCaster.receiveShadow = true;
    }

    this.rebuildStaticProps();
  }

  public setSelectedCitizenId(id: number | null): void {
    this.selectedCitizenId = id;
  }

  public rebuildStaticProps(): void {
    this.offworldBuiltFor = '';
    if (this.syncActiveBodyGroups()) return;
    this.lastWonderCount = this.engine.state.wonders.length;
    this.lastCosmicCount =
      this.engine.state.crashedShips.length +
      this.engine.state.meteorSites.length +
      this.engine.state.ruins.length;
    this.lastResourceSignature = this.computeResourceSignature();
    this.lastBuildingSignature = this.computeBuildingSignature();
    this.lastWonderSignature = this.computeWonderSignature();
    this.rebuildNatureAndLandmarks();
    this.rebuildSettlements();
    this.rebuildWonders();
  }

  public update(elapsedTime: number, tilesChanged: boolean): void {
    // Gentle HDR shimmer pulse on Tier 4–5 rarity rings & floating crown crystals (shared across home & offworld)
    this.depositRarityGlowRingMat.emissiveIntensity = 1.32 + Math.sin(elapsedTime * 2.8) * 0.14;
    this.rarityCrownCrystalMat.emissiveIntensity = 1.32 + Math.sin(elapsedTime * 3.2 + 0.7) * 0.16;

    if (this.syncActiveBodyGroups()) {
      // Gentle glow pulse on the Helium-3 vents; the home simulation keeps running unseen
      this.helium3Mat.emissiveIntensity = 1.1 + Math.sin(elapsedTime * 2.4) * 0.35;
      this.colonyDomeMat.emissiveIntensity = 0.75 + Math.sin(elapsedTime * 1.3) * 0.2;
      this.xenoGlowMat.emissiveIntensity = 1.0 + Math.sin(elapsedTime * 1.7) * 0.4;
      if (this.computeOffworldSignature() !== this.lastOffworldSignature) this.rebuildOffworldProps();
      this.animateXenoCrystals(elapsedTime);
      this.animateObservatories(elapsedTime);
      this.animateLunarAstronauts(elapsedTime);
      return;
    }
    const wonderCountChanged = this.engine.state.wonders.length !== this.lastWonderCount;
    const cosmicCount =
      this.engine.state.crashedShips.length +
      this.engine.state.meteorSites.length +
      this.engine.state.ruins.length;
    const cosmicCountChanged = cosmicCount !== this.lastCosmicCount;
    const resourceSig = this.computeResourceSignature();
    const resourcesChanged =
      resourceSig !== this.lastResourceSignature || this.engine.state.dirtyTiles.size > 0;
    if (tilesChanged || resourcesChanged || wonderCountChanged || cosmicCountChanged) {
      this.lastWonderCount = this.engine.state.wonders.length;
      this.lastCosmicCount = cosmicCount;
      this.lastResourceSignature = resourceSig;
      this.rebuildNatureAndLandmarks();
    }

    // Rebuild settlement buildings & monuments if any settlement changed or monument was erected
    const sig = this.computeBuildingSignature();
    if (tilesChanged || sig !== this.lastBuildingSignature) {
      this.lastBuildingSignature = sig;
      this.rebuildSettlements();
    }

    // Rebuild 3D World Wonders when started or construction progress advances
    const wonderSig = this.computeWonderSignature();
    if (tilesChanged || wonderSig !== this.lastWonderSignature) {
      this.lastWonderSignature = wonderSig;
      this.rebuildWonders();
    }

    // Animate campfires, floating monoliths, glowing volcano tips & completed wonder rings
    this.animateLandmarksAndCampfires(elapsedTime);

    // Update bustling Chibi citizens, hero star crowns, halos, carry bundles & donkeys every frame
    this.updateCitizens(elapsedTime);

    // Update Epoch-6 orbiting 3D satellites in space
    this.updateSatellites();

    // Phase 6A: rockets rising from (or landing at) home spaceports while a mission is in flight
    this.updateRockets(elapsedTime);

    // Update transient effects (rings, sparkles & rising factory smoke puffs)
    this.updateEffects(elapsedTime);
  }

  public dispose(): void {
    for (const mesh of this.instancedMeshes) mesh.dispose();
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.root.clear();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableGeos.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.disposableMats.push(mat);
    return mat;
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.instancedMeshes.push(mesh);
    this.homeGroup.add(mesh);
    return mesh;
  }

  private buildOffworldMeshes(): void {
    const crystalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.075, 0));
    crystalGeo.scale(0.55, 1.6, 0.55);
    crystalGeo.translate(0, 0.1, 0);
    this.helium3Mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.2,
        roughness: 0.2,
        metalness: 0.1,
      }),
    );
    this.helium3Mesh = new THREE.InstancedMesh(crystalGeo, this.helium3Mat, MAX_HELIUM3_CRYSTALS);

    const outcropGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.085, 0));
    outcropGeo.scale(1, 0.7, 1);
    outcropGeo.translate(0, 0.04, 0);
    const titaniumMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.85 }),
    );
    this.titaniumMesh = new THREE.InstancedMesh(outcropGeo, titaniumMat, MAX_TITANIUM_OUTCROPS);

    this.offworldRarityRingMesh = new THREE.InstancedMesh(
      this.depositRarityRingGeo,
      this.depositRarityRingMat,
      MAX_OFFWORLD_RARITY,
    );
    this.offworldRarityRingMesh.renderOrder = 6;
    this.offworldRarityGlowRingMesh = new THREE.InstancedMesh(
      this.depositRarityRingGeo,
      this.depositRarityGlowRingMat,
      MAX_OFFWORLD_RARITY,
    );
    this.offworldRarityGlowRingMesh.renderOrder = 7;
    this.offworldMineFrameMesh = new THREE.InstancedMesh(
      this.rarityMineFrameGeo,
      this.rarityStructureMat,
      MAX_OFFWORLD_RARITY,
    );

    // Phase 6B: Xeno-Ruins — dark tapered obelisks with emerald glyph glow + floating relic crystals
    const obeliskGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.05, 0.36, 4, 1));
    obeliskGeo.translate(0, 0.18, 0);
    const obeliskMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1a2330, emissive: 0x34d399, emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.6 }),
    );
    this.xenoObeliskMesh = new THREE.InstancedMesh(obeliskGeo, obeliskMat, MAX_XENO_OBELISKS);
    const relicGeo = this.trackGeo(new THREE.OctahedronGeometry(0.06, 0));
    relicGeo.scale(0.7, 1.3, 0.7);
    this.xenoGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6ee7b7, emissive: 0x34d399, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.2 }),
    );
    this.xenoCrystalMesh = new THREE.InstancedMesh(relicGeo, this.xenoGlowMat, MAX_XENO_CRYSTALS);

    // Phase 6A: lunar colony structures
    const metalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, emissive: 0x0f172a, roughness: 0.35, metalness: 0.8 }),
    );
    this.colonyDomeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa5f3fc,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.8,
        transparent: true,
        opacity: 0.62,
        roughness: 0.12,
        metalness: 0.2,
        depthWrite: false,
      }),
    );
    const domeShellGeo = this.trackGeo(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    domeShellGeo.translate(0, 0.03, 0);
    this.colonyDomeShellMesh = new THREE.InstancedMesh(domeShellGeo, this.colonyDomeMat, MAX_COLONY_PROPS);
    this.colonyDomeShellMesh.renderOrder = 10;
    this.colonyDomeBaseMesh = new THREE.InstancedMesh(
      this.trackGeo(buildLunarDomeBaseGeometry()),
      metalMat,
      MAX_COLONY_PROPS,
    );
    this.colonyExtractorMesh = new THREE.InstancedMesh(
      this.trackGeo(buildHelium3ExtractorGeometry()),
      metalMat,
      MAX_COLONY_PROPS,
    );
    const padMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.18,
        roughness: 0.5,
        metalness: 0.6,
      }),
    );
    this.colonyPadMesh = new THREE.InstancedMesh(this.trackGeo(buildLandingPadGeometry()), padMat, MAX_COLONY_PROPS);
    this.colonyObservatoryBaseMesh = new THREE.InstancedMesh(
      this.trackGeo(buildObservatoryBaseGeometry()),
      metalMat,
      MAX_COLONY_PROPS,
    );
    const dishMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x6366f1,
        emissiveIntensity: 0.3,
        roughness: 0.2,
        metalness: 0.75,
        side: THREE.DoubleSide,
      }),
    );
    this.colonyObservatoryDishMesh = new THREE.InstancedMesh(
      this.trackGeo(buildObservatoryDishGeometry()),
      dishMat,
      MAX_COLONY_PROPS,
    );

    // Decorative white-suited Lunar Astronaut Chibis hopping around founded colonies!
    const astroBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.08,
        roughness: 0.42,
        metalness: 0.14,
      }),
    );
    this.lunarAstroBodyMesh = new THREE.InstancedMesh(
      this.trackGeo(buildMaleTunicBodyGeometry()),
      astroBodyMat,
      MAX_LUNAR_ASTRONAUTS,
    );
    const astroHelmetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeaf6ff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.22,
        roughness: 0.15,
        metalness: 0.35,
      }),
    );
    this.lunarAstroHelmetMesh = new THREE.InstancedMesh(
      this.trackGeo(buildSpaceHelmetGeometry()),
      astroHelmetMat,
      MAX_LUNAR_ASTRONAUTS,
    );
    const astroPackMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.35,
        metalness: 0.6,
      }),
    );
    this.lunarAstroPackMesh = new THREE.InstancedMesh(
      this.trackGeo(buildTraderBackpackGeometry()),
      astroPackMat,
      MAX_LUNAR_ASTRONAUTS,
    );

    for (const mesh of [
      this.helium3Mesh,
      this.titaniumMesh,
      this.offworldRarityRingMesh,
      this.offworldRarityGlowRingMesh,
      this.offworldMineFrameMesh,
      this.xenoObeliskMesh,
      this.xenoCrystalMesh,
      this.colonyDomeShellMesh,
      this.colonyDomeBaseMesh,
      this.colonyExtractorMesh,
      this.colonyPadMesh,
      this.colonyObservatoryBaseMesh,
      this.colonyObservatoryDishMesh,
      this.lunarAstroBodyMesh,
      this.lunarAstroHelmetMesh,
      this.lunarAstroPackMesh,
    ]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow =
        mesh !== this.colonyDomeShellMesh &&
        mesh !== this.offworldRarityRingMesh &&
        mesh !== this.offworldRarityGlowRingMesh;
      mesh.receiveShadow = true;
      this.instancedMeshes.push(mesh);
      this.offworldGroup.add(mesh);
    }
    this.offworldGroup.visible = false;
  }

  /**
   * Toggles home vs off-world prop groups for the engine's active body and (re)builds off-world
   * deposit props when the body changed. Returns true while an off-world body is active.
   */
  private syncActiveBodyGroups(): boolean {
    const body = this.engine.getActiveBody();
    const offworld = body.id !== 'home';
    this.homeGroup.visible = !offworld;
    this.offworldGroup.visible = offworld;
    if (offworld && this.offworldBuiltFor !== body.id) {
      this.offworldBuiltFor = body.id;
      this.offworldGroup.scale.setScalar(body.visualScale);
      this.rebuildOffworldProps();
    } else if (!offworld && this.offworldBuiltFor !== '') {
      // Back home: force a full static rebuild so changes made while away appear
      this.offworldBuiltFor = '';
      this.rebuildStaticProps();
    }
    return offworld;
  }

  private rebuildOffworldProps(): void {
    this.lastOffworldSignature = this.computeOffworldSignature();
    let heIdx = 0;
    let tiIdx = 0;
    let offRingIdx = 0;
    let offGlowRingIdx = 0;
    let offMineIdx = 0;
    for (const tile of this.engine.getActiveTiles()) {
      if (tile.resource === 'none') continue;
      const isExhausted = tile.resourceAmount <= 0;
      const rarity = isExhausted ? 0 : getTileDepositRarity(tile);
      const rarityScale = isExhausted ? 1 : RARITY_SCALE_MULT[rarity];
      const h = tile.id * 7.31;
      if (
        !isExhausted &&
        (tile.resource === 'helium3' ||
          tile.resource === 'crystal' ||
          tile.resource === 'water_ice' ||
          tile.resource === 'dark_crystal' ||
          tile.resource === 'exotic_matter')
      ) {
        const baseHex =
          tile.resource === 'water_ice'
            ? 0xe0f2fe
            : tile.resource === 'dark_crystal'
              ? 0x6366f1
              : tile.resource === 'exotic_matter'
                ? 0xd946ef
                : 0x67e8f9;
        const n = 3 + (tile.id % 3);
        for (let k = 0; k < n && heIdx < MAX_HELIUM3_CRYSTALS; k++) {
          const a = h + (k / n) * Math.PI * 2;
          const d = k === 0 ? 0 : 0.14 + (k % 2) * 0.06;
          const sc = (k === 0 ? 1.35 : 0.75 + ((tile.id + k) % 4) * 0.12) * rarityScale;
          this.placeOnTile(tile, Math.cos(a) * d, Math.sin(a) * d, a, sc, sc, sc);
          this.helium3Mesh.setMatrixAt(heIdx, this.dummy.matrix);
          this.tmpColor.setHex(baseHex);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.34);
          }
          this.helium3Mesh.setColorAt(heIdx, this.tmpColor);
          heIdx++;
        }
      } else if (
        tile.resource === 'lunar_titanium' ||
        tile.resource === 'starmetal' ||
        tile.resource === 'iron' ||
        tile.resource === 'xeno_relic' ||
        (isExhausted &&
          (tile.resource === 'helium3' ||
            tile.resource === 'crystal' ||
            tile.resource === 'water_ice' ||
            tile.resource === 'dark_crystal' ||
            tile.resource === 'exotic_matter'))
      ) {
        const baseHex = isExhausted
          ? 0x475569
          : tile.resource === 'starmetal'
            ? 0xe879f9
            : tile.resource === 'xeno_relic'
              ? 0x34d399
              : 0xc7d2fe;
        const n = isExhausted ? 2 : 3 + (tile.id % 2);
        const scaleMult = isExhausted ? 0.55 : rarityScale;
        for (let k = 0; k < n && tiIdx < MAX_TITANIUM_OUTCROPS; k++) {
          const a = h + (k / n) * Math.PI * 2;
          const d = 0.1 + (k % 3) * 0.06;
          const sc = (0.8 + ((tile.id + k) % 3) * 0.22) * scaleMult;
          this.placeOnTile(tile, Math.cos(a) * d, Math.sin(a) * d, a * 1.7, sc, sc * 0.9, sc);
          this.titaniumMesh.setMatrixAt(tiIdx, this.dummy.matrix);
          this.tmpColor.setHex(baseHex);
          if (!isExhausted && rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.32);
          }
          this.titaniumMesh.setColorAt(tiIdx, this.tmpColor);
          tiIdx++;
        }
      }

      if (!isExhausted && rarity >= 1) {
        const rarityHex = RARITY_COLORS[rarity];
        const ringSc = 1.0 + (rarity - 1) * 0.03;
        this.placeOnTile(tile, 0, 0, 0, ringSc, 1, ringSc, 0.014);
        this.tmpColor.setHex(rarityHex);
        if (rarity <= 3 && offRingIdx < MAX_OFFWORLD_RARITY) {
          this.offworldRarityRingMesh.setMatrixAt(offRingIdx, this.dummy.matrix);
          this.offworldRarityRingMesh.setColorAt(offRingIdx, this.tmpColor);
          offRingIdx++;
        } else if (rarity >= 4 && offGlowRingIdx < MAX_OFFWORLD_RARITY) {
          this.offworldRarityGlowRingMesh.setMatrixAt(offGlowRingIdx, this.dummy.matrix);
          this.offworldRarityGlowRingMesh.setColorAt(offGlowRingIdx, this.tmpColor);
          offGlowRingIdx++;
        }

        if (rarity >= 3 && offMineIdx < MAX_OFFWORLD_RARITY) {
          const structSc = getRarityStructureScale(rarity);
          const yaw = hash2(tile.id, 307) * Math.PI * 2;
          this.placeOnTile(tile, 0, 0, yaw, structSc, structSc, structSc, 0);
          const tintMix = rarity === 3 ? 0.48 : rarity === 4 ? 0.58 : 0.65;
          this.tmpColor.setHex(0xffffff).lerp(this.tmpColorB.setHex(rarityHex), tintMix);
          this.offworldMineFrameMesh.setMatrixAt(offMineIdx, this.dummy.matrix);
          this.offworldMineFrameMesh.setColorAt(offMineIdx, this.tmpColor);
          offMineIdx++;
        }
      }
    }
    this.finalizeInstanced(this.helium3Mesh, heIdx, true);
    this.finalizeInstanced(this.titaniumMesh, tiIdx, true);
    this.finalizeInstanced(this.offworldRarityRingMesh, offRingIdx, true);
    this.finalizeInstanced(this.offworldRarityGlowRingMesh, offGlowRingIdx, true);
    this.finalizeInstanced(this.offworldMineFrameMesh, offMineIdx, true);
    this.rebuildXenoRuinProps();
    this.rebuildColonyProps();
  }

  /** Ring of glowing obelisks around a hovering relic crystal on every Xeno-Ruin of the active body. */
  private rebuildXenoRuinProps(): void {
    const bodyId = this.engine.state.activeBodyId;
    const tiles = this.engine.getActiveTiles();
    let obIdx = 0;
    this.xenoCrystalTransforms = [];
    for (const site of this.engine.state.xenoSites) {
      if (site.bodyId !== bodyId) continue;
      const tile = tiles[site.tileId];
      if (!tile) continue;
      const n = 5;
      for (let k = 0; k < n && obIdx < MAX_XENO_OBELISKS; k++) {
        const a = site.id * 1.3 + (k / n) * Math.PI * 2;
        const h = 0.8 + ((site.id + k) % 3) * 0.22;
        this.placeOnTile(tile, Math.cos(a) * 0.2, Math.sin(a) * 0.2, a, 1, h, 1);
        this.xenoObeliskMesh.setMatrixAt(obIdx++, this.dummy.matrix);
      }
      if (this.xenoCrystalTransforms.length < MAX_XENO_CRYSTALS) {
        // Excavated ruins reveal a larger, brighter relic
        const scale = site.excavatedByCivId !== null ? 1.5 : 1;
        this.placeOnTile(tile, 0, 0, 0, scale, scale, scale);
        this.xenoCrystalTransforms.push({
          pos: this.dummy.position.clone(),
          quat: this.dummy.quaternion.clone(),
          scale,
          seed: site.id * 2.3,
        });
      }
    }
    this.finalizeInstanced(this.xenoObeliskMesh, obIdx);
    this.xenoCrystalMesh.count = this.xenoCrystalTransforms.length;
  }

  /** Relic crystals hover & spin above their ruins. */
  private animateXenoCrystals(elapsedTime: number): void {
    const transforms = this.xenoCrystalTransforms;
    if (transforms.length === 0) return;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      this.tmpXenoUp.set(0, 1, 0).applyQuaternion(t.quat);
      const bob = 0.24 + Math.sin(elapsedTime * 1.6 + t.seed) * 0.03;
      this.dummy.position.copy(t.pos).addScaledVector(this.tmpXenoUp, bob * t.scale);
      this.dummy.quaternion.copy(t.quat);
      this.dummy.rotateY(elapsedTime * 0.9 + t.seed);
      this.dummy.scale.setScalar(t.scale);
      this.dummy.updateMatrix();
      this.xenoCrystalMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.xenoCrystalMesh.instanceMatrix.needsUpdate = true;
  }

  /** Changes on the active off-world body that require a prop rebuild (deposits & colony growth). */
  private computeOffworldSignature(): string {
    const bodyId = this.engine.state.activeBodyId;
    let sig = `${bodyId}|`;
    for (const c of this.engine.state.colonies) {
      if (c.bodyId === bodyId) sig += `${c.id}:${c.tier}:${c.buildings.length},`;
    }
    for (const x of this.engine.state.xenoSites) {
      if (x.bodyId === bodyId) sig += `x${x.id}:${x.excavatedByCivId ?? '-'},`;
    }
    let deposits = 0;
    for (const t of this.engine.getActiveTiles()) {
      if (t.resource !== 'none') {
        const rarity = getTileDepositRarity(t);
        deposits +=
          t.id * 3 + t.resource.length + (t.resourceAmount > 0 ? 1 : 97) + rarity * (t.id + 11) * 19;
      }
    }
    return `${sig}|${deposits}`;
  }

  /** Glowing Lunar Domes, Helium-3 Extractors, Landing Pads, Observatory & Astronaut anchors for each colony. */
  private rebuildColonyProps(): void {
    const bodyId = this.engine.state.activeBodyId;
    const tiles = this.engine.getActiveTiles();
    const civById = new Map<number, Civilization>();
    for (const civ of this.engine.state.civilizations) {
      civById.set(civ.id, civ);
    }
    let domeIdx = 0;
    let extractorIdx = 0;
    let padIdx = 0;
    let obsIdx = 0;
    this.observatoryTransforms = [];
    this.lunarAstroAnchors = [];
    for (const colony of this.engine.state.colonies) {
      if (colony.bodyId !== bodyId || domeIdx >= MAX_COLONY_PROPS) continue;
      const tile = tiles[colony.tileId];
      if (!tile) continue;
      const domeScale = colony.tier === 'outpost' ? 0.62 : colony.tier === 'dome' ? 1.0 : 1.12;
      this.placeOnTile(tile, 0, 0, colony.id * 0.7, domeScale, domeScale, domeScale);
      this.colonyDomeShellMesh.setMatrixAt(domeIdx, this.dummy.matrix);
      this.colonyDomeBaseMesh.setMatrixAt(domeIdx, this.dummy.matrix);
      domeIdx++;
      if (colony.buildings.includes('landing_pad') && padIdx < MAX_COLONY_PROPS) {
        this.placeOnTile(tile, 0.24, 0.05, 0, 1, 1, 1);
        this.colonyPadMesh.setMatrixAt(padIdx++, this.dummy.matrix);
      }
      if (colony.buildings.includes('he3_extractor') && extractorIdx < MAX_COLONY_PROPS) {
        this.placeOnTile(tile, -0.2, 0.17, 0.8, 1.1, 1.1, 1.1);
        this.colonyExtractorMesh.setMatrixAt(extractorIdx++, this.dummy.matrix);
      }
      if (colony.buildings.includes('lunar_observatory') && obsIdx < MAX_COLONY_PROPS) {
        this.placeOnTile(tile, -0.05, -0.25, 0, 1.15, 1.15, 1.15);
        this.colonyObservatoryBaseMesh.setMatrixAt(obsIdx, this.dummy.matrix);
        this.colonyObservatoryDishMesh.setMatrixAt(obsIdx, this.dummy.matrix);
        this.observatoryTransforms.push({
          pos: this.dummy.position.clone(),
          quat: this.dummy.quaternion.clone(),
          seed: colony.id * 1.3,
        });
        obsIdx++;
      }

      // Spawn 2-3 adorable decorative white-suited Lunar Astronaut Chibis hopping around each lunar colony
      if (bodyId === 'moon') {
        const astroCount = colony.tier === 'outpost' ? 2 : 3;
        const n = norm3(tile.center);
        this.buildTangentBasis(n);
        const surfR = getTileSurfaceRadius(tile);
        const civColor = civById.get(colony.civId)?.color ?? '#38bdf8';
        const suitCol = new THREE.Color(0xf1f5f9).lerp(new THREE.Color(civColor), 0.18);
        for (let k = 0; k < astroCount && this.lunarAstroAnchors.length < MAX_LUNAR_ASTRONAUTS; k++) {
          this.lunarAstroAnchors.push({
            center: new THREE.Vector3(n.x, n.y, n.z),
            tangentU: this.tmpTangentU.clone(),
            tangentV: this.tmpTangentV.clone(),
            radius: surfR,
            orbitR: 0.185 + k * 0.05 + hash2(colony.id, k + 41) * 0.035,
            phase: (k / astroCount) * Math.PI * 2 + colony.id * 1.13,
            speed: (k % 2 === 0 ? 1 : -1) * (0.28 + hash2(colony.id, k + 53) * 0.14),
            hopFreq: 1.05 + hash2(colony.id, k + 67) * 0.35,
            seed: colony.id * 3.7 + k * 2.1,
            suitColor: suitCol.clone(),
          });
        }
      }
    }
    this.finalizeInstanced(this.colonyDomeShellMesh, domeIdx);
    this.finalizeInstanced(this.colonyDomeBaseMesh, domeIdx);
    this.finalizeInstanced(this.colonyPadMesh, padIdx);
    this.finalizeInstanced(this.colonyExtractorMesh, extractorIdx);
    this.finalizeInstanced(this.colonyObservatoryBaseMesh, obsIdx);
    this.finalizeInstanced(this.colonyObservatoryDishMesh, obsIdx);
    if (this.lunarAstroAnchors.length === 0) {
      this.finalizeInstanced(this.lunarAstroBodyMesh, 0, true);
      this.finalizeInstanced(this.lunarAstroHelmetMesh, 0);
      this.finalizeInstanced(this.lunarAstroPackMesh, 0);
    }
  }

  /** Slowly sweeping telescope dishes on every Lunar Observatory. */
  private animateObservatories(elapsedTime: number): void {
    const count = this.observatoryTransforms.length;
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const o = this.observatoryTransforms[i];
      this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 0.35 + o.seed);
      this.dummy.position.copy(o.pos);
      this.dummy.quaternion.copy(o.quat).multiply(this.tmpQuatB);
      this.dummy.scale.setScalar(1.15);
      this.dummy.updateMatrix();
      this.colonyObservatoryDishMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.finalizeInstanced(this.colonyObservatoryDishMesh, count);
  }

  /** Slow, bouncy low-gravity EVA hops by decorative white-suited Lunar Astronaut Chibis around Moon colonies. */
  private animateLunarAstronauts(elapsedTime: number): void {
    const count = this.lunarAstroAnchors.length;
    if (count === 0) return;
    const astroScale = 1.08;
    const headLift = 0.174 * astroScale;

    for (let i = 0; i < count; i++) {
      const a = this.lunarAstroAnchors[i];
      const ang = a.phase + elapsedTime * a.speed;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      // Slow, hang-time lunar low-gravity hop arc
      const hopPhase = elapsedTime * a.hopFreq + a.seed;
      const hopWave = Math.abs(Math.sin(hopPhase));
      const lowGHop = Math.pow(hopWave, 0.62) * 0.068;

      this.tmpVecB
        .copy(a.center)
        .multiplyScalar(a.radius)
        .addScaledVector(a.tangentU, cosA * a.orbitR)
        .addScaledVector(a.tangentV, sinA * a.orbitR)
        .normalize();

      const surfPosR = a.radius + lowGHop;
      this.alignUpToNormal(this.tmpVecB, this.tmpQuatA);

      // Tangent direction of travel along orbit circle
      const dirSign = a.speed >= 0 ? 1 : -1;
      this.tmpVecC
        .copy(a.tangentU)
        .multiplyScalar(-sinA * dirSign)
        .addScaledVector(a.tangentV, cosA * dirSign)
        .normalize();
      this.tmpQuatB.copy(this.tmpQuatA).invert();
      this.tmpVecC.applyQuaternion(this.tmpQuatB);
      const yaw = Math.atan2(this.tmpVecC.x, this.tmpVecC.z);

      // Gentle low-G forward lean and floating roll
      const swayRoll = Math.sin(hopPhase) * 0.12;
      const leanPitch = 0.11 + Math.cos(hopPhase * 2) * 0.04;
      this.tmpQuatB.setFromAxisAngle(UP_Y, yaw);
      this.tmpQuatA.multiply(this.tmpQuatB);
      this.tmpQuatB.setFromAxisAngle(this.zAxis, swayRoll);
      this.tmpQuatA.multiply(this.tmpQuatB);
      this.tmpQuatB.setFromAxisAngle(X_AXIS, leanPitch);
      this.tmpQuatA.multiply(this.tmpQuatB);

      this.tmpVecD.copy(this.tmpVecB).multiplyScalar(surfPosR);
      this.dummy.position.copy(this.tmpVecD);
      this.dummy.quaternion.copy(this.tmpQuatA);
      this.dummy.scale.setScalar(astroScale);
      this.dummy.updateMatrix();
      this.lunarAstroBodyMesh.setMatrixAt(i, this.dummy.matrix);
      this.lunarAstroBodyMesh.setColorAt(i, a.suitColor);
      this.lunarAstroPackMesh.setMatrixAt(i, this.dummy.matrix);

      // Position EVA space helmet cleanly atop astronaut shoulders
      this.tmpVecE.set(0, headLift, 0).applyQuaternion(this.tmpQuatA).add(this.tmpVecD);
      this.dummy.position.copy(this.tmpVecE);
      this.dummy.quaternion.copy(this.tmpQuatA);
      this.dummy.scale.setScalar(astroScale);
      this.dummy.updateMatrix();
      this.lunarAstroHelmetMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.finalizeInstanced(this.lunarAstroBodyMesh, count, true);
    this.finalizeInstanced(this.lunarAstroHelmetMesh, count);
    this.finalizeInstanced(this.lunarAstroPackMesh, count);
  }

  /**
   * Animates up to MAX_ROCKETS rockets for missions in flight: outbound rockets rise from their
   * spaceport into the sky, returning freighters descend onto it, each with a flickering exhaust plume.
   */
  private updateRockets(elapsedTime: number): void {
    const state = this.engine.state;
    let idx = 0;
    if (state.missions.length > 0 && this.spaceportSites.size > 0) {
      for (const m of state.missions) {
        if (idx >= MAX_ROCKETS) break;
        if (m.status !== 'en_route' || (m.fromBodyId !== 'home' && m.toBodyId !== 'home')) continue;
        let site = m.fromSettlementId !== null ? this.spaceportSites.get(m.fromSettlementId) : undefined;
        if (!site) {
          for (const s of this.spaceportSites.values()) {
            if (s.civId === m.civId) {
              site = s;
              break;
            }
          }
        }
        if (!site) continue;
        const t = getMissionProgress(state, m);
        const ascending = m.fromBodyId === 'home';
        if (!ascending && t >= 0.97) continue; // touched down
        const lift = ascending ? t * t : (1 - t) * (1 - t);
        const altitude = lift * ROCKET_MAX_ALTITUDE;
        this.alignUpToNormal(site.normal, this.tmpQuatA);
        this.dummy.position.copy(site.pos).addScaledVector(site.normal, altitude);
        this.dummy.quaternion.copy(this.tmpQuatA);
        this.dummy.scale.setScalar(1.35);
        this.dummy.updateMatrix();
        this.rocketMesh.setMatrixAt(idx, this.dummy.matrix);

        const flicker = 0.8 + Math.sin(elapsedTime * 38 + m.id * 1.7) * 0.18;
        const plume = (ascending ? 1 + t * 2.6 : 1.4 - t * 0.6) * flicker;
        this.dummy.position.copy(site.pos).addScaledVector(site.normal, altitude + 0.03 * 1.35);
        this.dummy.scale.set(1.35, 1.35 * plume, 1.35);
        this.dummy.updateMatrix();
        this.rocketExhaustMesh.setMatrixAt(idx, this.dummy.matrix);
        idx++;
      }
    }
    this.finalizeInstanced(this.rocketMesh, idx);
    this.finalizeInstanced(this.rocketExhaustMesh, idx);
  }

  private computeResourceSignature(): number {
    const tiles = this.engine.state.tiles;
    let hash = 2166136261;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t.resource !== 'none') {
        const activeFlag = t.resourceAmount > 0 ? 1 : 2;
        const rarity = getTileDepositRarity(t);
        const code =
          t.resource.charCodeAt(0) +
          (t.resource.length > 2 ? t.resource.charCodeAt(2) * 31 : 0) +
          activeFlag * 97 +
          rarity * 521;
        hash = Math.imul(hash ^ ((t.id + 1) * 17 + code), 16777619);
      }
    }
    return hash >>> 0;
  }

  private computeBuildingSignature(): string {
    const settlements = this.engine.state.settlements;
    let sig = `${settlements.length}:${this.engine.state.monuments.length}:`;
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      sig += `${s.id}-${s.buildings.length}-${s.districtTileIds.join(',')};`;
    }
    return sig;
  }

  private computeWonderSignature(): string {
    const wonders = this.engine.state.wonders;
    let sig = `${wonders.length}:`;
    for (let i = 0; i < wonders.length; i++) {
      const w = wonders[i];
      sig += `${w.id}-${w.tileId}-${Math.round(w.progress)},`;
    }
    return sig;
  }

  private buildTangentBasis(normal: Vec3): void {
    this.tmpVecA.set(normal.x, normal.y, normal.z).normalize();
    const ref = Math.abs(this.tmpVecA.y) < 0.9 ? UP_Y : X_AXIS;
    this.tmpTangentU.crossVectors(ref, this.tmpVecA).normalize();
    this.tmpTangentV.crossVectors(this.tmpVecA, this.tmpTangentU).normalize();
  }

  private alignUpToNormal(normal: THREE.Vector3, target: THREE.Quaternion): void {
    if (normal.y < -0.9999) {
      target.setFromAxisAngle(X_AXIS, Math.PI);
    } else {
      target.setFromUnitVectors(UP_Y, normal);
    }
  }

  private getHomeRadius(): number {
    return getPlanetRadius(this.engine.state.planetSize);
  }

  private getActiveBaseRadius(): number {
    return this.engine.state.activeBodyId === 'home' ? this.getHomeRadius() : PLANET_RADIUS;
  }

  private placeOnTile(
    tile: Tile,
    offsetU: number,
    offsetV: number,
    yaw: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    radialLift = 0,
  ): void {
    this.buildTangentBasis(tile.center);
    // Seat props flush on the seamless terrain (sculpted mountain cones slope from apex to shared corners)
    const r =
      getTerrainRadiusAt(
        tile,
        this.engine.getActiveTiles(),
        Math.hypot(offsetU, offsetV),
        this.getActiveBaseRadius(),
      ) + radialLift;

    this.tmpVecB
      .set(tile.center.x, tile.center.y, tile.center.z)
      .multiplyScalar(r)
      .addScaledVector(this.tmpTangentU, offsetU)
      .addScaledVector(this.tmpTangentV, offsetV);

    // Re-project gently onto sphere radius `r` so offset props stay seated on curved surface
    this.tmpVecB.normalize().multiplyScalar(r);

    this.tmpVecA.copy(this.tmpVecB).normalize();
    this.alignUpToNormal(this.tmpVecA, this.tmpQuatA);
    this.tmpQuatB.setFromAxisAngle(UP_Y, yaw);
    this.tmpQuatA.multiply(this.tmpQuatB);

    this.dummy.position.copy(this.tmpVecB);
    this.dummy.quaternion.copy(this.tmpQuatA);
    this.dummy.scale.set(scaleX, scaleY, scaleZ);
    this.dummy.updateMatrix();
  }

  private rebuildNatureAndLandmarks(): void {
    const tiles = this.engine.state.tiles;
    const wonderTileIds = new Set<number>();
    for (const w of this.engine.state.wonders) {
      wonderTileIds.add(w.tileId);
    }

    let treeIdx = 0;
    let bushIdx = 0;
    let berryIdx = 0;
    let stoneIdx = 0;
    let mineralIdx = 0;
    let freshwaterIdx = 0;
    let plantTuftIdx = 0;
    let saltIdx = 0;
    let clayIdx = 0;
    let quartzIdx = 0;
    let oilIdx = 0;
    let herdIdx = 0;
    let herdHornIdx = 0;
    let herdAntlerIdx = 0;
    let beehiveIdx = 0;
    let fishIdx = 0;
    let groveIdx = 0;
    let monolithIdx = 0;
    let volcanoIdx = 0;
    let crashedShipIdx = 0;
    let meteorCraterIdx = 0;
    let ruinIdx = 0;
    let rarityRingIdx = 0;
    let rarityGlowRingIdx = 0;
    let mineFrameIdx = 0;
    let natureCrownIdx = 0;
    let herdBannerIdx = 0;

    this.monolithTransforms = [];
    this.volcanoLavaTransforms = [];
    this.crashedShipTransforms = [];
    this.starmetalShards = [];
    this.herdAnimalTransforms = [];
    this.fishSchoolTransforms = [];
    this.freshwaterTransforms = [];
    this.rarityCrystalTransforms = [];

    const emitDepositRarityVisuals = (tile: Tile, baseLift: number): void => {
      const rarity = getTileDepositRarity(tile);
      if (rarity < 1 || tile.resource === 'none' || tile.resourceAmount <= 0) return;

      const rarityHex = RARITY_COLORS[rarity];
      const ringSc = 1.0 + (rarity - 1) * 0.03;
      this.placeOnTile(tile, 0, 0, 0, ringSc, 1, ringSc, baseLift + 0.014);
      this.tmpColor.setHex(rarityHex);
      if (rarity <= 3 && rarityRingIdx < MAX_RARITY_RINGS) {
        this.depositRarityRingMesh.setMatrixAt(rarityRingIdx, this.dummy.matrix);
        this.depositRarityRingMesh.setColorAt(rarityRingIdx, this.tmpColor);
        rarityRingIdx++;
      } else if (rarity >= 4 && rarityGlowRingIdx < MAX_RARITY_RINGS) {
        this.depositRarityGlowRingMesh.setMatrixAt(rarityGlowRingIdx, this.dummy.matrix);
        this.depositRarityGlowRingMesh.setColorAt(rarityGlowRingIdx, this.tmpColor);
        rarityGlowRingIdx++;
      }

      if (rarity >= 3) {
        const structSc = getRarityStructureScale(rarity);
        const yaw = hash2(tile.id, 307) * Math.PI * 2;
        this.placeOnTile(tile, 0, 0, yaw, structSc, structSc, structSc, baseLift);
        const tintMix = rarity === 3 ? 0.48 : rarity === 4 ? 0.58 : 0.65;
        this.tmpColor.setHex(0xffffff).lerp(this.tmpColorB.setHex(rarityHex), tintMix);

        const kind = getRarityStructureKind(tile.resource);
        if (kind === 'mine' && mineFrameIdx < MAX_RARITY_STRUCTURES) {
          this.rarityMineFrameMesh.setMatrixAt(mineFrameIdx, this.dummy.matrix);
          this.rarityMineFrameMesh.setColorAt(mineFrameIdx, this.tmpColor);
          mineFrameIdx++;
        } else if (kind === 'nature' && natureCrownIdx < MAX_RARITY_STRUCTURES) {
          this.rarityNatureCrownMesh.setMatrixAt(natureCrownIdx, this.dummy.matrix);
          this.rarityNatureCrownMesh.setColorAt(natureCrownIdx, this.tmpColor);
          natureCrownIdx++;
        } else if (kind === 'herd' && herdBannerIdx < MAX_RARITY_STRUCTURES) {
          this.rarityHerdBannerMesh.setMatrixAt(herdBannerIdx, this.dummy.matrix);
          this.rarityHerdBannerMesh.setColorAt(herdBannerIdx, this.tmpColor);
          herdBannerIdx++;
        }

        // Floating crystal prism atop Plant/Water Shrine Arches (tier 3+) & all Tier 4–5 legendary structures
        if ((kind === 'nature' || rarity >= 4) && this.rarityCrystalTransforms.length < MAX_RARITY_STRUCTURES) {
          const crystalColor = new THREE.Color(rarityHex);
          if (rarity === 3) {
            // Keep tier 3 shrine prism golden & bright without triggering heavy Tier 4–5 HDR bloom
            crystalColor.multiplyScalar(0.62);
          }
          const liftY = (kind === 'nature' ? 0.312 : 0.298) * structSc;
          this.rarityCrystalTransforms.push({
            pos: this.dummy.position.clone(),
            quat: this.dummy.quaternion.clone(),
            baseLiftY: liftY,
            scale: structSc * (rarity >= 5 ? 1.15 : rarity === 4 ? 1.0 : 0.86),
            color: crystalColor,
            isHighTier: rarity >= 4,
            seed: tile.id * 1.23 + rarity * 0.7,
          });
        }
      }
    };

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];

      // Living fish schools swimming just beneath the surface on active ocean fish tiles
      if (tile.isWater) {
        if (tile.resource === 'fish' && tile.resourceAmount > 0 && fishIdx < MAX_FISH) {
          const rarity = getTileDepositRarity(tile);
          const rarityScale = RARITY_SCALE_MULT[rarity];
          this.buildTangentBasis(tile.center);
          const surfaceR = getTileSurfaceRadius(tile, this.getHomeRadius()) + 0.032;
          const centerVec = new THREE.Vector3(tile.center.x, tile.center.y, tile.center.z);
          const uVec = this.tmpTangentU.clone();
          const vVec = this.tmpTangentV.clone();
          const schoolCount = 3;
          for (let f = 0; f < schoolCount && fishIdx < MAX_FISH; f++) {
            const orbitR = 0.055 + hash2(tile.id, 130 + f) * 0.065;
            const phase = (f / schoolCount) * Math.PI * 2 + hash2(tile.id, 140 + f) * 0.8;
            const speed = 0.95 + hash2(tile.id, 150 + f) * 0.55;
            const sc = (0.88 + hash2(tile.id, 160 + f) * 0.32) * rarityScale;
            this.placeOnTile(
              tile,
              Math.cos(phase) * orbitR,
              Math.sin(phase) * orbitR,
              phase + Math.PI / 2,
              sc,
              sc,
              sc,
              0.032,
            );
            this.fishMesh.setMatrixAt(fishIdx, this.dummy.matrix);
            this.tmpColor.setHex(0x67e8f9);
            if (rarity >= 2) {
              this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.3);
            }
            this.fishMesh.setColorAt(fishIdx, this.tmpColor);
            this.fishSchoolTransforms.push({
              tileCenter: centerVec,
              tangentU: uVec,
              tangentV: vVec,
              radius: surfaceR,
              orbitR,
              phase,
              speed,
              scale: sc,
            });
            fishIdx++;
          }
          emitDepositRarityVisuals(tile, 0.022);
        }
        continue;
      }

      // 3D Landmarks
      if (tile.landmark === 'sacred_grove' && groveIdx < MAX_LANDMARKS) {
        this.placeOnTile(tile, 0, 0, hash2(tile.id, 1) * Math.PI * 2, 1.05, 1.08, 1.05);
        this.groveTrunkMesh.setMatrixAt(groveIdx, this.dummy.matrix);
        this.groveCanopyMesh.setMatrixAt(groveIdx, this.dummy.matrix);
        groveIdx++;
        continue;
      }

      if (tile.landmark === 'ancient_monolith' && monolithIdx < MAX_LANDMARKS) {
        this.placeOnTile(tile, 0, 0, 0, 1, 1, 1, 0.34);
        this.monolithMesh.setMatrixAt(monolithIdx, this.dummy.matrix);
        this.monolithTransforms.push({
          pos: this.dummy.position.clone(),
          quat: this.dummy.quaternion.clone(),
          seed: tile.id * 0.7,
        });
        monolithIdx++;
        continue;
      }

      if (tile.landmark === 'volcano' && volcanoIdx < MAX_LANDMARKS) {
        this.placeOnTile(tile, 0, 0, hash2(tile.id, 2) * Math.PI * 2, 1, 1, 1, -0.02);
        this.volcanoConeMesh.setMatrixAt(volcanoIdx, this.dummy.matrix);
        this.volcanoLavaMesh.setMatrixAt(volcanoIdx, this.dummy.matrix);
        this.volcanoLavaTransforms.push({
          pos: this.dummy.position.clone(),
          quat: this.dummy.quaternion.clone(),
          seed: tile.id * 1.1,
        });
        volcanoIdx++;
        continue;
      }

      // Phase 4: Crashed Spaceship wreck (tilted metallic saucer + glowing cyan core + rising smoke)
      if (tile.landmark === 'crashed_ship') {
        if (crashedShipIdx < MAX_LANDMARKS) {
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 19) * Math.PI * 2, 1.08, 1.08, 1.08, -0.012);
          this.crashedShipHullMesh.setMatrixAt(crashedShipIdx, this.dummy.matrix);
          this.crashedShipCoreMesh.setMatrixAt(crashedShipIdx, this.dummy.matrix);
          this.tmpVecC.set(-0.1, 0.135, 0.02).applyMatrix4(this.dummy.matrix);
          this.crashedShipTransforms.push({
            pos: this.dummy.position.clone(),
            quat: this.dummy.quaternion.clone(),
            smokeOrigin: this.tmpVecC.clone(),
            normal: this.tmpVecC.clone().normalize(),
            seed: tile.id * 1.31 + crashedShipIdx * 1.9,
          });
          crashedShipIdx++;
        }
        continue;
      }

      // Phase 4: Meteor Crater & finite shimmering Starmetal crystal shards
      if (tile.landmark === 'meteor_crater') {
        if (meteorCraterIdx < MAX_LANDMARKS) {
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 23) * Math.PI * 2, 1.04, 1.04, 1.04, -0.008);
          this.meteorCraterMesh.setMatrixAt(meteorCraterIdx, this.dummy.matrix);
          meteorCraterIdx++;
        }

        const craterRarity = tile.resource === 'starmetal' && tile.resourceAmount > 0 ? getTileDepositRarity(tile) : 0;
        const craterScale = RARITY_SCALE_MULT[craterRarity];

        // Register 4 inner crystal shard slots (animated & hidden automatically when depleted!)
        const shardOffsets: [number, number, number, number, number][] = [
          [0, 0, 1.15, 0.08, 0.05],
          [0.068, 0.032, 0.88, 0.34, -0.22],
          [-0.062, 0.045, 0.82, -0.32, -0.26],
          [0.012, -0.068, 0.76, 0.18, 0.34],
        ];
        const baseYaw = hash2(tile.id, 29) * Math.PI * 2;
        for (let s = 0; s < shardOffsets.length && this.starmetalShards.length < MAX_STARMETAL_SHARDS; s++) {
          const [ou, ov, baseSc, tiltX, tiltZ] = shardOffsets[s];
          const sc = baseSc * craterScale;
          const cosB = Math.cos(baseYaw);
          const sinB = Math.sin(baseYaw);
          const ru = ou * cosB - ov * sinB;
          const rv = ou * sinB + ov * cosB;
          this.placeOnTile(tile, ru, rv, baseYaw + s * 1.35, sc, sc, sc, 0.005);
          this.tmpQuatB.setFromEuler(new THREE.Euler(tiltX, 0, tiltZ));
          this.dummy.quaternion.multiply(this.tmpQuatB);
          this.starmetalShards.push({
            tileId: tile.id,
            pos: this.dummy.position.clone(),
            quat: this.dummy.quaternion.clone(),
            baseScaleX: sc,
            baseScaleY: sc * (0.9 + hash2(tile.id, 40 + s) * 0.35),
            baseScaleZ: sc,
            seed: tile.id * 0.83 + s * 1.7,
          });
        }
        if (craterRarity >= 1) emitDepositRarityVisuals(tile, 0);
        continue;
      }

      // Phase 4: Overgrown Ancient Ruin (weathered mossy pillars & broken stone arch)
      if (tile.landmark === 'ancient_ruin') {
        if (ruinIdx < MAX_LANDMARKS) {
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 31) * Math.PI * 2, 1.05, 1.05, 1.05, -0.006);
          this.ruinStoneMesh.setMatrixAt(ruinIdx, this.dummy.matrix);
          this.ruinMossMesh.setMatrixAt(ruinIdx, this.dummy.matrix);
          ruinIdx++;
        }
        continue;
      }

      // Skip center nature props on tiles with settlements or World Wonders so they remain tidy
      if (tile.settlementId !== null || wonderTileIds.has(tile.id)) continue;

      // Skip tiles with no resource; exhausted ores show muted dark grey mines, harvested plants show tiny resting shoots
      if (tile.resource === 'none') continue;
      const isExhausted = tile.resourceAmount <= 0;
      const depCat = getDepositCategory(tile.resource);
      if (isExhausted && depCat !== 'ore' && depCat !== 'plant') continue;

      const rarity = isExhausted ? 0 : getTileDepositRarity(tile);
      const rarityScale = isExhausted ? 1 : RARITY_SCALE_MULT[rarity];

      // Forests
      if (tile.resource === 'forest') {
        const count = isExhausted ? 2 : tile.resourceAmount > 45 ? 3 : 2;
        const season = this.engine.getSeasonForTile(tile);
        const lat = Math.abs(tile.center.y);

        for (let k = 0; k < count && treeIdx < MAX_TREES; k++) {
          const angle = (k / count) * Math.PI * 2 + hash2(tile.id, k + 10) * 1.1;
          const dist = 0.08 + hash2(tile.id, k + 20) * 0.13;
          const sc = isExhausted
            ? 0.42
            : (0.72 + hash2(tile.id, k + 30) * 0.42) *
              (0.65 + (Math.min(100, tile.resourceAmount) / 100) * 0.4) *
              rarityScale;
          this.placeOnTile(tile, Math.cos(angle) * dist, Math.sin(angle) * dist, angle, sc, sc, sc);
          this.treeTrunkMesh.setMatrixAt(treeIdx, this.dummy.matrix);
          this.treeCanopyMesh.setMatrixAt(treeIdx, this.dummy.matrix);

          if (isExhausted) {
            this.tmpColor.setHex(0x65a30d);
          } else if (season === 'autumn' && lat > 0.2) {
            this.tmpColor.setHex(k % 2 === 0 ? 0xd97706 : 0xb45309);
          } else if (season === 'winter' && lat > 0.26) {
            this.tmpColor.setHex(k % 2 === 0 ? 0xcbe3ef : 0x3b7a62);
          } else {
            this.tmpColor.setHex(k % 2 === 0 ? 0x267346 : 0x389654);
          }
          if (!isExhausted && rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.18 + (rarity - 2) * 0.05);
          }
          this.treeCanopyMesh.setColorAt(treeIdx, this.tmpColor);
          treeIdx++;
        }
      }

      // Sparkling Freshwater Spring
      else if (tile.resource === 'freshwater') {
        if (freshwaterIdx < MAX_FRESHWATER) {
          const sc = (0.92 + hash2(tile.id, 101) * 0.22) * rarityScale;
          const yaw = hash2(tile.id, 102) * Math.PI * 2;
          this.placeOnTile(tile, 0, 0, yaw, sc, sc, sc, 0.004);
          this.freshwaterSpringMesh.setMatrixAt(freshwaterIdx, this.dummy.matrix);
          this.tmpColor.setHex(0x38bdf8);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.26);
          }
          this.freshwaterSpringMesh.setColorAt(freshwaterIdx, this.tmpColor);
          this.freshwaterTransforms.push({
            pos: this.dummy.position.clone(),
            quat: this.dummy.quaternion.clone(),
            scale: sc,
            seed: tile.id * 1.13,
          });
          freshwaterIdx++;
        }
      }

      // Berry Bushes (when harvested to 0, show tiny resting shoots without berries)
      else if (tile.resource === 'berries') {
        const count = 2;
        for (let k = 0; k < count && bushIdx < MAX_BUSHES; k++) {
          const angle = k * Math.PI + hash2(tile.id, k + 40) * 1.4;
          const dist = 0.07 + hash2(tile.id, k + 45) * 0.09;
          const sc = isExhausted ? 0.42 : (0.85 + hash2(tile.id, k + 50) * 0.3) * rarityScale;
          const ox = Math.cos(angle) * dist;
          const oz = Math.sin(angle) * dist;
          this.placeOnTile(tile, ox, oz, angle, sc, sc, sc);
          this.bushMesh.setMatrixAt(bushIdx, this.dummy.matrix);
          bushIdx++;

          if (!isExhausted) {
            // Add 3 tiny red berries perched on each bush (enriched toward rarity aura on tier 2+)
            for (let b = 0; b < 3 && berryIdx < MAX_BERRIES; b++) {
              const ba = b * 2.1 + k;
              const bx = ox + Math.cos(ba) * 0.048 * sc;
              const bz = oz + Math.sin(ba) * 0.048 * sc;
              this.placeOnTile(tile, bx, bz, 0, sc, sc, sc, 0.068 * sc);
              this.berryDotMesh.setMatrixAt(berryIdx, this.dummy.matrix);
              this.tmpColor.setHex(0xf43f5e);
              if (rarity >= 2) {
                this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.32);
              }
              this.berryDotMesh.setColorAt(berryIdx, this.tmpColor);
              berryIdx++;
            }
          }
        }
      }

      // Lush Herbs & Flax Fiber Tufts (resting shoots at 0.42 scale when harvested to 0)
      else if (tile.resource === 'herbs' || tile.resource === 'fiber') {
        const isFiber = tile.resource === 'fiber';
        const count = isExhausted ? 2 : 3;
        for (let k = 0; k < count && plantTuftIdx < MAX_PLANT_TUFTS; k++) {
          const angle = (k / count) * Math.PI * 2 + hash2(tile.id, k + 110) * 1.1;
          const dist = 0.055 + hash2(tile.id, k + 115) * 0.085;
          const sc = isExhausted ? 0.42 : (0.85 + hash2(tile.id, k + 120) * 0.35) * rarityScale;
          this.placeOnTile(
            tile,
            Math.cos(angle) * dist,
            Math.sin(angle) * dist,
            angle,
            sc,
            isFiber && !isExhausted ? sc * 1.28 : sc,
            sc,
          );
          this.plantTuftMesh.setMatrixAt(plantTuftIdx, this.dummy.matrix);
          if (isExhausted) {
            this.tmpColor.setHex(0x65a30d);
          } else if (isFiber) {
            this.tmpColor.setHex(k % 2 === 0 ? 0xa3e635 : 0x84cc16);
          } else {
            this.tmpColor.setHex(k % 2 === 0 ? 0x10b981 : 0x34d399);
          }
          if (!isExhausted && rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.24);
          }
          this.plantTuftMesh.setColorAt(plantTuftIdx, this.tmpColor);
          plantTuftIdx++;
        }
      }

      // Glistening Salt Pan Crystals (exhausted mine -> muted dark grey rock)
      else if (tile.resource === 'salt') {
        if (isExhausted) {
          if (stoneIdx < MAX_STONES) {
            this.placeOnTile(tile, 0, 0, hash2(tile.id, 126) * Math.PI * 2, 0.65, 0.65, 0.65);
            this.stoneMesh.setMatrixAt(stoneIdx, this.dummy.matrix);
            this.tmpColor.setHex(0x475569);
            this.stoneMesh.setColorAt(stoneIdx, this.tmpColor);
            stoneIdx++;
          }
        } else if (saltIdx < MAX_SALT_PANS) {
          const sc = (0.92 + hash2(tile.id, 125) * 0.24) * rarityScale;
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 126) * Math.PI * 2, sc, sc, sc, 0.004);
          this.saltPanMesh.setMatrixAt(saltIdx, this.dummy.matrix);
          this.tmpColor.setHex(0xf8fafc);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.28);
          }
          this.saltPanMesh.setColorAt(saltIdx, this.tmpColor);
          saltIdx++;
        }
      }

      // Warm Terracotta Clay Mound (exhausted -> muted dark grey pit boulder)
      else if (tile.resource === 'clay') {
        if (isExhausted) {
          if (stoneIdx < MAX_STONES) {
            this.placeOnTile(tile, 0, 0, hash2(tile.id, 128) * Math.PI * 2, 0.65, 0.65, 0.65);
            this.stoneMesh.setMatrixAt(stoneIdx, this.dummy.matrix);
            this.tmpColor.setHex(0x475569);
            this.stoneMesh.setColorAt(stoneIdx, this.tmpColor);
            stoneIdx++;
          }
        } else if (clayIdx < MAX_CLAY_MOUNDS) {
          const sc = (0.9 + hash2(tile.id, 127) * 0.26) * rarityScale;
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 128) * Math.PI * 2, sc, sc, sc);
          this.clayMoundMesh.setMatrixAt(clayIdx, this.dummy.matrix);
          this.tmpColor.setHex(0xc26d3a);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.22);
          }
          this.clayMoundMesh.setColorAt(clayIdx, this.tmpColor);
          clayIdx++;
        }
      }

      // Stone Boulders (exhausted -> smaller muted dark grey)
      else if (tile.resource === 'stone') {
        const count = 2;
        for (let k = 0; k < count && stoneIdx < MAX_STONES; k++) {
          const angle = k * 2.8 + hash2(tile.id, k + 60) * 1.5;
          const dist = 0.06 + hash2(tile.id, k + 65) * 0.1;
          const baseSc = 0.8 + hash2(tile.id, k + 70) * 0.5;
          const sc = isExhausted ? baseSc * 0.65 : baseSc * rarityScale;
          this.placeOnTile(tile, Math.cos(angle) * dist, Math.sin(angle) * dist, angle, sc, sc, sc);
          this.stoneMesh.setMatrixAt(stoneIdx, this.dummy.matrix);
          if (isExhausted) {
            this.tmpColor.setHex(0x475569);
          } else {
            const shade = 0.56 + hash2(tile.id, k + 75) * 0.22;
            this.tmpColor.setRGB(shade, shade * 1.01, shade * 1.04);
            if (rarity >= 2) {
              this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.24);
            }
          }
          this.stoneMesh.setColorAt(stoneIdx, this.tmpColor);
          stoneIdx++;
        }
      }

      // Metallic & Fuel Mineral Outcrops (Iron, Copper, Gold, Coal)
      else if (
        tile.resource === 'iron' ||
        tile.resource === 'copper' ||
        tile.resource === 'gold' ||
        tile.resource === 'coal'
      ) {
        const isCoal = tile.resource === 'coal';
        const rockHex = isExhausted
          ? 0x475569
          : tile.resource === 'copper'
            ? 0x6b4f3a
            : tile.resource === 'gold'
              ? 0x64748b
              : isCoal
                ? 0x1e293b
                : 0x475569;
        const veinHex = isExhausted
          ? 0x475569
          : tile.resource === 'copper'
            ? 0xf97316
            : tile.resource === 'gold'
              ? 0xfacc15
              : isCoal
                ? 0x334155
                : 0xcbd5e1;

        const count = 2;
        for (let k = 0; k < count && mineralIdx < MAX_MINERALS; k++) {
          const angle = k * 3.1 + hash2(tile.id, k + 80) * 1.2;
          const dist = 0.065 + hash2(tile.id, k + 85) * 0.09;
          const baseSc = 0.85 + hash2(tile.id, k + 90) * 0.35;
          const sc = isExhausted ? baseSc * 0.65 : baseSc * rarityScale;
          this.placeOnTile(
            tile,
            Math.cos(angle) * dist,
            Math.sin(angle) * dist,
            angle,
            sc,
            isCoal ? sc * 1.22 : sc,
            sc,
          );
          this.mineralRockMesh.setMatrixAt(mineralIdx, this.dummy.matrix);
          this.tmpColor.setHex(rockHex);
          if (!isExhausted && rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.14);
          }
          this.mineralRockMesh.setColorAt(mineralIdx, this.tmpColor);

          this.mineralVeinMesh.setMatrixAt(mineralIdx, this.dummy.matrix);
          this.tmpColor.setHex(veinHex);
          if (!isExhausted && rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.38);
          }
          this.mineralVeinMesh.setColorAt(mineralIdx, this.tmpColor);
          mineralIdx++;
        }
      }

      // Translucent Quartz & Crystal Prism Clusters
      else if (tile.resource === 'quartz' || tile.resource === 'crystal') {
        const count = 2;
        const isCrystal = tile.resource === 'crystal';
        for (let k = 0; k < count && quartzIdx < MAX_QUARTZ; k++) {
          const angle = k * 3.0 + hash2(tile.id, k + 170) * 1.4;
          const dist = 0.05 + hash2(tile.id, k + 175) * 0.08;
          const baseSc = 0.88 + hash2(tile.id, k + 180) * 0.32;
          const sc = isExhausted ? baseSc * 0.65 : baseSc * rarityScale;
          this.placeOnTile(tile, Math.cos(angle) * dist, Math.sin(angle) * dist, angle, sc, sc, sc);
          this.quartzCrystalMesh.setMatrixAt(quartzIdx, this.dummy.matrix);
          if (isExhausted) {
            this.tmpColor.setHex(0x475569);
          } else {
            this.tmpColor.setHex(
              isCrystal
                ? k % 2 === 0
                  ? 0x67e8f9
                  : 0xc084fc
                : k % 2 === 0
                  ? 0xd8b4fe
                  : 0xf3e8ff,
            );
            if (rarity >= 2) {
              this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.38);
            }
          }
          this.quartzCrystalMesh.setColorAt(quartzIdx, this.tmpColor);
          quartzIdx++;
        }
      }

      // Glossy Obsidian Oil Pool (exhausted -> muted dark grey wellhead boulder)
      else if (tile.resource === 'oil') {
        if (isExhausted) {
          if (stoneIdx < MAX_STONES) {
            this.placeOnTile(tile, 0, 0, hash2(tile.id, 186) * Math.PI * 2, 0.65, 0.65, 0.65);
            this.stoneMesh.setMatrixAt(stoneIdx, this.dummy.matrix);
            this.tmpColor.setHex(0x475569);
            this.stoneMesh.setColorAt(stoneIdx, this.tmpColor);
            stoneIdx++;
          }
        } else if (oilIdx < MAX_OIL_POOLS) {
          const sc = (0.92 + hash2(tile.id, 185) * 0.24) * rarityScale;
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 186) * Math.PI * 2, sc, sc, sc, 0.004);
          this.oilPoolMesh.setMatrixAt(oilIdx, this.dummy.matrix);
          this.tmpColor.setHex(0x1e1b4b);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.3);
          }
          this.oilPoolMesh.setColorAt(oilIdx, this.tmpColor);
          oilIdx++;
        }
      }

      // Living 3D Animal Herds (Cattle, Sheep, Wild Game, Horses)
      else if (
        tile.resource === 'cattle' ||
        tile.resource === 'sheep' ||
        tile.resource === 'wild_game' ||
        tile.resource === 'horses'
      ) {
        const count = tile.resource === 'sheep' ? 3 : hash2(tile.id, 190) > 0.45 ? 3 : 2;
        for (let k = 0; k < count && herdIdx < MAX_HERD_ANIMALS; k++) {
          const angle = (k / count) * Math.PI * 2 + hash2(tile.id, k + 192) * 0.9;
          const dist = 0.068 + hash2(tile.id, k + 196) * 0.072;
          const yaw = hash2(tile.id, k + 200) * Math.PI * 2;
          const baseSc = (0.92 + hash2(tile.id, k + 204) * 0.2) * rarityScale;

          let sx = baseSc;
          let sy = baseSc;
          let sz = baseSc;
          let bodyHex = 0x78350f;
          let headHex = 0x451a03;

          if (tile.resource === 'cattle') {
            sx = baseSc * 1.2;
            sy = baseSc * 1.05;
            sz = baseSc * 1.12;
            bodyHex = k % 2 === 0 ? 0x78350f : 0xfef3c7;
            headHex = k % 2 === 0 ? 0x451a03 : 0x78350f;
          } else if (tile.resource === 'sheep') {
            sx = baseSc * 1.1;
            sy = baseSc * 0.9;
            sz = baseSc * 0.95;
            bodyHex = k % 2 === 0 ? 0xf8fafc : 0xf1f5f9;
            headHex = 0x1e293b;
          } else if (tile.resource === 'wild_game') {
            sx = baseSc * 0.82;
            sy = baseSc * 1.18;
            sz = baseSc * 1.1;
            bodyHex = k % 2 === 0 ? 0xb45309 : 0x9a3412;
            headHex = 0x7c2d12;
          } else {
            // horses
            sx = baseSc * 0.88;
            sy = baseSc * 1.28;
            sz = baseSc * 1.24;
            bodyHex = k === 0 ? 0x854d0e : k === 1 ? 0x713f12 : 0xa16207;
            headHex = 0x451a03;
          }

          this.placeOnTile(tile, Math.cos(angle) * dist, Math.sin(angle) * dist, yaw, sx, sy, sz);
          this.herdBodyMesh.setMatrixAt(herdIdx, this.dummy.matrix);
          this.tmpColor.setHex(bodyHex);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.16);
          }
          this.herdBodyMesh.setColorAt(herdIdx, this.tmpColor);

          this.herdHeadMesh.setMatrixAt(herdIdx, this.dummy.matrix);
          this.tmpColor.setHex(headHex);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.12);
          }
          this.herdHeadMesh.setColorAt(herdIdx, this.tmpColor);

          let accentIdx = -1;
          if (tile.resource === 'cattle' && herdHornIdx < MAX_HERD_ANIMALS) {
            this.herdHornMesh.setMatrixAt(herdHornIdx, this.dummy.matrix);
            accentIdx = herdHornIdx++;
          } else if (tile.resource === 'wild_game' && herdAntlerIdx < MAX_HERD_ANIMALS) {
            this.herdAntlerMesh.setMatrixAt(herdAntlerIdx, this.dummy.matrix);
            accentIdx = herdAntlerIdx++;
          }

          this.herdAnimalTransforms.push({
            pos: this.dummy.position.clone(),
            quat: this.dummy.quaternion.clone(),
            sx,
            sy,
            sz,
            seed: tile.id * 1.17 + k * 2.3,
            kind: tile.resource,
            accentIdx,
          });
          herdIdx++;
        }
      }

      // Golden Beehive Skep on Post
      else if (tile.resource === 'bees') {
        if (beehiveIdx < MAX_BEEHIVES) {
          const sc = (0.96 + hash2(tile.id, 210) * 0.2) * rarityScale;
          this.placeOnTile(tile, 0, 0, hash2(tile.id, 211) * Math.PI * 2, sc, sc, sc);
          this.beehivePostMesh.setMatrixAt(beehiveIdx, this.dummy.matrix);
          this.beehiveSkepMesh.setMatrixAt(beehiveIdx, this.dummy.matrix);
          this.tmpColor.setHex(0xfacc15);
          if (rarity >= 2) {
            this.tmpColor.lerp(this.tmpColorB.setHex(RARITY_COLORS[rarity]), 0.26);
          }
          this.beehiveSkepMesh.setColorAt(beehiveIdx, this.tmpColor);
          beehiveIdx++;
        }
      }

      // Non-crater Starmetal fallback crystals (exhausted -> muted dark grey stone)
      else if (tile.resource === 'starmetal') {
        if (isExhausted) {
          if (stoneIdx < MAX_STONES) {
            this.placeOnTile(tile, 0, 0, hash2(tile.id, 93) * Math.PI * 2, 0.65, 0.65, 0.65);
            this.stoneMesh.setMatrixAt(stoneIdx, this.dummy.matrix);
            this.tmpColor.setHex(0x475569);
            this.stoneMesh.setColorAt(stoneIdx, this.tmpColor);
            stoneIdx++;
          }
        } else {
          const baseYaw = hash2(tile.id, 93) * Math.PI * 2;
          for (let s = 0; s < 3 && this.starmetalShards.length < MAX_STARMETAL_SHARDS; s++) {
            const ang = baseYaw + (s * Math.PI * 2) / 3;
            const dist = s === 0 ? 0 : 0.065;
            const sc = (s === 0 ? 1.05 : 0.78) * rarityScale;
            this.placeOnTile(tile, Math.cos(ang) * dist, Math.sin(ang) * dist, ang, sc, sc, sc);
            this.starmetalShards.push({
              tileId: tile.id,
              pos: this.dummy.position.clone(),
              quat: this.dummy.quaternion.clone(),
              baseScaleX: sc,
              baseScaleY: sc * 1.08,
              baseScaleZ: sc,
              seed: tile.id * 0.79 + s * 1.5,
            });
          }
        }
      }

      // Emit 3D Rarity Ring (Stufe 1–5) & Tier 3–5 Structural Upgrade Model for active upgraded deposits
      if (!isExhausted && rarity >= 1) {
        emitDepositRarityVisuals(tile, 0);
      }
    }

    this.finalizeInstanced(this.treeTrunkMesh, treeIdx);
    this.finalizeInstanced(this.treeCanopyMesh, treeIdx, true);
    this.finalizeInstanced(this.bushMesh, bushIdx);
    this.finalizeInstanced(this.berryDotMesh, berryIdx, true);
    this.finalizeInstanced(this.stoneMesh, stoneIdx, true);
    this.finalizeInstanced(this.mineralRockMesh, mineralIdx, true);
    this.finalizeInstanced(this.mineralVeinMesh, mineralIdx, true);
    this.finalizeInstanced(this.freshwaterSpringMesh, freshwaterIdx, true);
    this.finalizeInstanced(this.plantTuftMesh, plantTuftIdx, true);
    this.finalizeInstanced(this.saltPanMesh, saltIdx, true);
    this.finalizeInstanced(this.clayMoundMesh, clayIdx, true);
    this.finalizeInstanced(this.quartzCrystalMesh, quartzIdx, true);
    this.finalizeInstanced(this.oilPoolMesh, oilIdx, true);
    this.finalizeInstanced(this.herdBodyMesh, herdIdx, true);
    this.finalizeInstanced(this.herdHeadMesh, herdIdx, true);
    this.finalizeInstanced(this.herdHornMesh, herdHornIdx);
    this.finalizeInstanced(this.herdAntlerMesh, herdAntlerIdx);
    this.finalizeInstanced(this.beehivePostMesh, beehiveIdx);
    this.finalizeInstanced(this.beehiveSkepMesh, beehiveIdx, true);
    this.finalizeInstanced(this.fishMesh, fishIdx, true);
    this.finalizeInstanced(this.depositRarityRingMesh, rarityRingIdx, true);
    this.finalizeInstanced(this.depositRarityGlowRingMesh, rarityGlowRingIdx, true);
    this.finalizeInstanced(this.rarityMineFrameMesh, mineFrameIdx, true);
    this.finalizeInstanced(this.rarityNatureCrownMesh, natureCrownIdx, true);
    this.finalizeInstanced(this.rarityHerdBannerMesh, herdBannerIdx, true);
    if (this.rarityCrystalTransforms.length === 0) {
      this.finalizeInstanced(this.rarityCrownCrystalMesh, 0, true);
    }
    this.finalizeInstanced(this.groveTrunkMesh, groveIdx);
    this.finalizeInstanced(this.groveCanopyMesh, groveIdx);
    this.finalizeInstanced(this.monolithMesh, monolithIdx);
    this.finalizeInstanced(this.volcanoConeMesh, volcanoIdx);
    this.finalizeInstanced(this.volcanoLavaMesh, volcanoIdx);
    this.finalizeInstanced(this.crashedShipHullMesh, crashedShipIdx);
    this.finalizeInstanced(this.crashedShipCoreMesh, crashedShipIdx);
    this.finalizeInstanced(this.meteorCraterMesh, meteorCraterIdx);
    this.finalizeInstanced(this.ruinStoneMesh, ruinIdx);
    this.finalizeInstanced(this.ruinMossMesh, ruinIdx);
    if (this.starmetalShards.length === 0) {
      this.finalizeInstanced(this.starmetalCrystalMesh, 0);
    }
  }

  private rebuildSettlements(): void {
    const state = this.engine.state;
    const civById = new Map(state.civilizations.map((c) => [c.id, c]));

    let campfireIdx = 0;
    let hutIdx = 0;
    let farmIdx = 0;
    let pastureIdx = 0;
    let apiaryIdx = 0;
    let forestryIdx = 0;
    let workshopIdx = 0;
    let libraryIdx = 0;
    let templeIdx = 0;
    let factoryIdx = 0;
    let skyscraperIdx = 0;
    let solarParkIdx = 0;
    let domeIdx = 0;
    let spaceportIdx = 0;
    let monumentIdx = 0;

    this.campfireTransforms = [];
    this.workshopSparkTransforms = [];
    this.factorySmokeTransforms = [];
    this.spaceportSites.clear();
    const wonderTileIds = new Set(state.wonders.map((w) => w.tileId));

    for (const settlement of state.settlements) {
      if (!state.tiles[settlement.tileId]) continue;
      const civ = civById.get(settlement.civId);
      const roofColor = this.tmpColor.set(civ?.color ?? '#d97706');

      this.placeSettlementBuildings(settlement, wonderTileIds, {
        addCampfire: (tile) => {
          if (campfireIdx >= MAX_CAMPFIRES) return;
          this.placeOnTile(tile, 0, 0, 0, 1, 1, 1);
          this.campfireBaseMesh.setMatrixAt(campfireIdx, this.dummy.matrix);
          this.campfireFlameMesh.setMatrixAt(campfireIdx, this.dummy.matrix);
          this.campfireTransforms.push({
            pos: this.dummy.position.clone(),
            quat: this.dummy.quaternion.clone(),
            seed: settlement.id * 1.7,
          });
          campfireIdx++;
        },
        addHut: (tile, u, v, yaw, scale) => {
          if (hutIdx >= MAX_HUTS) return;
          this.placeOnTile(tile, u, v, yaw, scale, scale, scale);
          this.hutWallMesh.setMatrixAt(hutIdx, this.dummy.matrix);
          this.hutWallMesh.setColorAt(hutIdx, this.tmpHutWallColor);
          this.hutRoofMesh.setMatrixAt(hutIdx, this.dummy.matrix);
          this.hutRoofMesh.setColorAt(hutIdx, roofColor);
          hutIdx++;
        },
        addStoneHouse: (tile, u, v, yaw) => {
          if (hutIdx >= MAX_HUTS) return;
          this.placeOnTile(tile, u, v, yaw, 1.06, 1.34, 1.06);
          this.hutWallMesh.setMatrixAt(hutIdx, this.dummy.matrix);
          this.hutWallMesh.setColorAt(hutIdx, this.tmpStoneWallColor);
          this.hutRoofMesh.setMatrixAt(hutIdx, this.dummy.matrix);
          this.hutRoofMesh.setColorAt(hutIdx, this.tmpTerracottaColor);
          hutIdx++;
        },
        addFarm: (tile, u, v, yaw) => {
          if (farmIdx >= MAX_FARMS) return;
          this.placeOnTile(tile, u, v, yaw, 1.05, 1.0, 1.05);
          this.farmMesh.setMatrixAt(farmIdx, this.dummy.matrix);
          farmIdx++;
        },
        addPasture: (tile, u, v, yaw) => {
          if (pastureIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.0, 1.0, 1.0);
          this.pastureFenceMesh.setMatrixAt(pastureIdx, this.dummy.matrix);
          this.pastureAnimalsMesh.setMatrixAt(pastureIdx, this.dummy.matrix);
          pastureIdx++;
        },
        addApiary: (tile, u, v, yaw) => {
          if (apiaryIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.0, 1.0, 1.0);
          this.apiaryMesh.setMatrixAt(apiaryIdx, this.dummy.matrix);
          apiaryIdx++;
        },
        addForestry: (tile, u, v, yaw) => {
          if (forestryIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.0, 1.0, 1.0);
          this.forestryMesh.setMatrixAt(forestryIdx, this.dummy.matrix);
          forestryIdx++;
        },
        addWorkshop: (tile, u, v, yaw) => {
          if (workshopIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 0.95, 0.95, 0.95);
          this.workshopMesh.setMatrixAt(workshopIdx, this.dummy.matrix);
          // Cache world-space workshop chimney tip for warm rising forge sparks
          this.tmpVecC.set(0.045, 0.195, -0.025).applyMatrix4(this.dummy.matrix);
          const sparkNormal = this.tmpVecC.clone().normalize();
          this.workshopSparkTransforms.push({
            pos: this.tmpVecC.clone(),
            normal: sparkNormal,
            seed: settlement.id * 1.91 + workshopIdx * 2.7,
          });
          workshopIdx++;
        },
        addLibrary: (tile, u, v, yaw) => {
          if (libraryIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 0.95, 1.0, 0.95);
          this.libraryMesh.setMatrixAt(libraryIdx, this.dummy.matrix);
          libraryIdx++;
        },
        addTemple: (tile, u, v, yaw) => {
          if (templeIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.02, 1.05, 1.02);
          this.templeMesh.setMatrixAt(templeIdx, this.dummy.matrix);
          templeIdx++;
        },
        addFactory: (tile, u, v, yaw) => {
          if (factoryIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.0, 1.0, 1.0);
          this.factoryMesh.setMatrixAt(factoryIdx, this.dummy.matrix);
          // Cache world-space chimney tip & surface normal for animated rising smoke puffs
          this.tmpVecC.set(0.052, 0.24, -0.032).applyMatrix4(this.dummy.matrix);
          const normal = this.tmpVecC.clone().normalize();
          this.factorySmokeTransforms.push({
            pos: this.tmpVecC.clone(),
            normal,
            seed: settlement.id * 1.37 + factoryIdx * 2.13,
          });
          factoryIdx++;
        },
        addSkyscraper: (tile, u, v, yaw) => {
          if (skyscraperIdx >= MAX_SPECIAL_BUILDINGS) return;
          const heightVar = 0.92 + hash2(settlement.id, skyscraperIdx + 17) * 0.34;
          this.placeOnTile(tile, u, v, yaw, 0.96, heightVar, 0.96);
          this.skyscraperMesh.setMatrixAt(skyscraperIdx, this.dummy.matrix);
          skyscraperIdx++;
        },
        addSolarPark: (tile, u, v, yaw) => {
          if (solarParkIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.05, 1.0, 1.05);
          this.solarParkMesh.setMatrixAt(solarParkIdx, this.dummy.matrix);
          solarParkIdx++;
        },
        addDome: (tile, u, v, yaw) => {
          if (domeIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.05, 1.05, 1.05);
          this.domeMesh.setMatrixAt(domeIdx, this.dummy.matrix);
          domeIdx++;
        },
        addSpaceport: (tile, u, v, yaw) => {
          if (spaceportIdx >= MAX_SPECIAL_BUILDINGS) return;
          this.placeOnTile(tile, u, v, yaw, 1.08, 1.12, 1.08);
          this.spaceportPadMesh.setMatrixAt(spaceportIdx, this.dummy.matrix);
          this.spaceportRocketMesh.setMatrixAt(spaceportIdx, this.dummy.matrix);
          if (!this.spaceportSites.has(settlement.id)) {
            this.spaceportSites.set(settlement.id, {
              pos: this.dummy.position.clone(),
              normal: this.dummy.position.clone().normalize(),
              civId: settlement.civId,
            });
          }
          spaceportIdx++;
        },
      });
    }

    // Erected Hero Monuments: gleaming golden-marble obelisks placed near their settlement!
    const monumentsPerSettlement = new Map<number, number>();
    for (const monument of state.monuments) {
      if (monumentIdx >= MAX_MONUMENTS) break;
      const tile = state.tiles[monument.tileId];
      if (!tile) continue;
      const idxInTown = monumentsPerSettlement.get(monument.settlementId) ?? 0;
      monumentsPerSettlement.set(monument.settlementId, idxInTown + 1);
      const angle = 0.38 + idxInTown * 0.72 + hash2(monument.settlementId, 9) * 1.4;
      const radius = 0.31;
      const u = Math.cos(angle) * radius;
      const v = Math.sin(angle) * radius;
      this.placeOnTile(tile, u, v, angle, 1.05, 1.08, 1.05);
      this.monumentMesh.setMatrixAt(monumentIdx, this.dummy.matrix);
      monumentIdx++;
    }

    this.finalizeInstanced(this.campfireBaseMesh, campfireIdx);
    this.finalizeInstanced(this.campfireFlameMesh, campfireIdx);
    this.finalizeInstanced(this.hutWallMesh, hutIdx, true);
    this.finalizeInstanced(this.hutRoofMesh, hutIdx, true);
    this.finalizeInstanced(this.farmMesh, farmIdx);
    this.finalizeInstanced(this.pastureFenceMesh, pastureIdx);
    this.finalizeInstanced(this.pastureAnimalsMesh, pastureIdx);
    this.finalizeInstanced(this.apiaryMesh, apiaryIdx);
    this.finalizeInstanced(this.forestryMesh, forestryIdx);
    this.finalizeInstanced(this.workshopMesh, workshopIdx);
    this.finalizeInstanced(this.libraryMesh, libraryIdx);
    this.finalizeInstanced(this.templeMesh, templeIdx);
    this.finalizeInstanced(this.factoryMesh, factoryIdx);
    this.finalizeInstanced(this.skyscraperMesh, skyscraperIdx);
    this.finalizeInstanced(this.solarParkMesh, solarParkIdx);
    this.finalizeInstanced(this.domeMesh, domeIdx);
    this.finalizeInstanced(this.spaceportPadMesh, spaceportIdx);
    this.finalizeInstanced(this.spaceportRocketMesh, spaceportIdx);
    this.finalizeInstanced(this.monumentMesh, monumentIdx);
  }

  private placeSettlementBuildings(
    settlement: Settlement,
    wonderTileIds: Set<number>,
    emitters: {
      addCampfire: (tile: Tile) => void;
      addHut: (tile: Tile, u: number, v: number, yaw: number, scale: number) => void;
      addStoneHouse: (tile: Tile, u: number, v: number, yaw: number) => void;
      addFarm: (tile: Tile, u: number, v: number, yaw: number) => void;
      addPasture: (tile: Tile, u: number, v: number, yaw: number) => void;
      addApiary: (tile: Tile, u: number, v: number, yaw: number) => void;
      addForestry: (tile: Tile, u: number, v: number, yaw: number) => void;
      addWorkshop: (tile: Tile, u: number, v: number, yaw: number) => void;
      addLibrary: (tile: Tile, u: number, v: number, yaw: number) => void;
      addTemple: (tile: Tile, u: number, v: number, yaw: number) => void;
      addFactory: (tile: Tile, u: number, v: number, yaw: number) => void;
      addSkyscraper: (tile: Tile, u: number, v: number, yaw: number) => void;
      addSolarPark: (tile: Tile, u: number, v: number, yaw: number) => void;
      addDome: (tile: Tile, u: number, v: number, yaw: number) => void;
      addSpaceport: (tile: Tile, u: number, v: number, yaw: number) => void;
    },
  ): void {
    const allTiles = this.engine.state.tiles;
    const tiles = getSettlementTileIds(settlement)
      .map((id) => allTiles[id])
      .filter((t): t is Tile => t !== undefined);
    const coreTile = tiles[0];
    const outerBuildings: BuildingType[] = [];
    let hasCampfire = false;
    for (const b of settlement.buildings) {
      if (b === 'campfire' && !hasCampfire) {
        hasCampfire = true;
      } else {
        outerBuildings.push(b);
      }
    }

    if (hasCampfire) {
      emitters.addCampfire(coreTile);
    }

    // Multi-hex city: keep the campfire centered on the core hex and distribute all other
    // buildings round-robin across [core, ...districts] so every expanded district populates immediately.
    const groups = tiles.map((tile) => ({ tile, buildings: [] as BuildingType[] }));
    for (let i = 0; i < outerBuildings.length; i++) {
      groups[i % groups.length].buildings.push(outerBuildings[i]);
    }

    for (const group of groups) {
      // Show up to 14 most recent buildings per hex so evolving Epoch 3-6 skylines always appear prominently
      const visibleBuildings =
        group.buildings.length > 14 ? group.buildings.slice(group.buildings.length - 14) : group.buildings;
      this.layoutHexBuildings(group.tile, visibleBuildings, wonderTileIds.has(group.tile.id), emitters);
    }
  }

  /** Arranges one hex's buildings cleanly in an inner (6) + outer (8) ring (outer ring only around a wonder). */
  private layoutHexBuildings(
    tile: Tile,
    visibleBuildings: BuildingType[],
    hasWonder: boolean,
    emitters: Parameters<DioramaRenderer['placeSettlementBuildings']>[2],
  ): void {
    const count = visibleBuildings.length;
    const innerCap = hasWonder ? 0 : 6;

    for (let i = 0; i < count; i++) {
      const b = visibleBuildings[i];
      const ring = i < innerCap ? 0 : 1;
      const idxInRing = ring === 0 ? i : i - innerCap;
      const ringCap = ring === 0 ? Math.min(count, innerCap) : Math.max(1, count - innerCap);
      const radius = ring === 0 ? 0.165 : hasWonder ? 0.3 : 0.27;
      const angle = (idxInRing / ringCap) * Math.PI * 2 + ring * 0.48;
      const u = Math.cos(angle) * radius;
      const v = Math.sin(angle) * radius;
      const yaw = Math.atan2(u, v) + Math.PI;

      if ((b as string) === 'pasture') {
        emitters.addPasture(tile, u, v, yaw);
        continue;
      }
      if ((b as string) === 'apiary') {
        emitters.addApiary(tile, u, v, yaw);
        continue;
      }
      if ((b as string) === 'forestry') {
        emitters.addForestry(tile, u, v, yaw);
        continue;
      }

      switch (b) {
        case 'campfire':
          break;
        case 'hut':
          emitters.addHut(tile, u, v, yaw, 0.96);
          break;
        case 'granary':
          emitters.addHut(tile, u, v, yaw, 1.18);
          break;
        case 'lumber_camp':
          emitters.addHut(tile, u, v, yaw, 0.86);
          break;
        case 'farm':
          emitters.addFarm(tile, u, v, angle);
          break;
        case 'workshop':
          emitters.addWorkshop(tile, u, v, yaw);
          break;
        case 'library':
          emitters.addLibrary(tile, u, v, yaw);
          break;
        case 'stone_house':
          emitters.addStoneHouse(tile, u, v, yaw);
          break;
        case 'temple':
          emitters.addTemple(tile, u, v, yaw);
          break;
        case 'factory':
          emitters.addFactory(tile, u, v, yaw);
          break;
        case 'skyscraper':
          emitters.addSkyscraper(tile, u, v, yaw);
          break;
        case 'solar_park':
          emitters.addSolarPark(tile, u, v, angle);
          break;
        case 'dome':
          emitters.addDome(tile, u, v, yaw);
          break;
        case 'spaceport':
          emitters.addSpaceport(tile, u, v, yaw);
          break;
      }
    }
  }

  private rebuildWonders(): void {
    const state = this.engine.state;
    let wonderIdx = 0;
    this.completedWonderRings = [];

    for (const wonder of state.wonders) {
      if (wonderIdx >= MAX_WONDERS) break;
      const tile = state.tiles[wonder.tileId];
      if (!tile) continue;

      const meta = WONDER_BY_ID.get(wonder.id);
      const progressFrac = THREE.MathUtils.clamp(wonder.progress / 100, 0, 1);
      const scale = 0.35 + 0.65 * progressFrac;
      const yaw = hash2(wonder.tileId, 33) * Math.PI * 2;

      this.placeOnTile(tile, 0, 0, yaw, scale, scale, scale);
      this.wonderMesh.setMatrixAt(wonderIdx, this.dummy.matrix);
      this.tmpColor.set(meta?.colorHex ?? '#fbbf24');
      this.wonderMesh.setColorAt(wonderIdx, this.tmpColor);

      if (wonder.progress >= 100) {
        const ringColor = this.tmpColor.clone().lerp(this.tmpPokeColor, 0.35);
        this.completedWonderRings.push({
          pos: this.dummy.position.clone(),
          quat: this.dummy.quaternion.clone(),
          color: ringColor,
          seed: wonder.tileId * 0.91 + wonderIdx * 1.4,
        });
      }

      wonderIdx++;
    }

    this.finalizeInstanced(this.wonderMesh, wonderIdx, true);
    if (this.completedWonderRings.length === 0) {
      this.finalizeInstanced(this.wonderRingMesh, 0, true);
    }
  }

  private animateLandmarksAndCampfires(elapsedTime: number): void {
    // Flicker campfire flames + emit warm floating embers from active campfires & workshops
    let sparkIdx = 0;
    for (let i = 0; i < this.campfireTransforms.length; i++) {
      const cf = this.campfireTransforms[i];
      const flickerY = 0.88 + Math.sin(elapsedTime * 11 + cf.seed) * 0.22;
      const flickerXZ = 0.92 + Math.cos(elapsedTime * 9 + cf.seed * 1.3) * 0.1;
      this.dummy.position.copy(cf.pos);
      this.dummy.quaternion.copy(cf.quat);
      this.dummy.scale.set(flickerXZ, flickerY, flickerXZ);
      this.dummy.updateMatrix();
      this.campfireFlameMesh.setMatrixAt(i, this.dummy.matrix);

      // 3 rising warm sparks per campfire
      this.tmpVecA.copy(cf.pos).normalize();
      this.buildTangentBasis(this.tmpVecA);
      for (let s = 0; s < 3 && sparkIdx < MAX_FIRE_SPARKS; s++) {
        const life = ((elapsedTime * 0.58 + cf.seed * 0.37 + s * 0.333) % 1 + 1) % 1;
        const height = 0.08 + life * 0.26;
        const swirl = elapsedTime * 2.6 + cf.seed + s * 2.1;
        const spread = 0.015 + life * 0.048;
        const sparkScale = Math.sin(life * Math.PI) * (0.72 + (s % 2) * 0.28);
        this.dummy.position
          .copy(cf.pos)
          .addScaledVector(this.tmpVecA, height)
          .addScaledVector(this.tmpTangentU, Math.cos(swirl) * spread)
          .addScaledVector(this.tmpTangentV, Math.sin(swirl) * spread);
        this.dummy.quaternion.copy(cf.quat);
        this.dummy.scale.setScalar(Math.max(0.01, sparkScale));
        this.dummy.updateMatrix();
        this.fireSparkMesh.setMatrixAt(sparkIdx, this.dummy.matrix);
        this.tmpColor.setHex(s === 0 ? 0xfef08a : s === 1 ? 0xfbbf24 : 0xf97316);
        this.fireSparkMesh.setColorAt(sparkIdx, this.tmpColor);
        sparkIdx++;
      }
    }
    if (this.campfireTransforms.length > 0) {
      this.campfireFlameMesh.instanceMatrix.needsUpdate = true;
    }

    // 2 warm forge sparks rising gently from active workshop chimneys
    for (let i = 0; i < this.workshopSparkTransforms.length && sparkIdx < MAX_FIRE_SPARKS; i++) {
      const ws = this.workshopSparkTransforms[i];
      this.buildTangentBasis(ws.normal);
      for (let s = 0; s < 2 && sparkIdx < MAX_FIRE_SPARKS; s++) {
        const life = ((elapsedTime * 0.52 + ws.seed * 0.41 + s * 0.5) % 1 + 1) % 1;
        const height = 0.02 + life * 0.22;
        const swirl = elapsedTime * 2.2 + ws.seed + s * 3.1;
        const spread = 0.012 + life * 0.04;
        const sparkScale = Math.sin(life * Math.PI) * 0.85;
        this.dummy.position
          .copy(ws.pos)
          .addScaledVector(ws.normal, height)
          .addScaledVector(this.tmpTangentU, Math.cos(swirl) * spread)
          .addScaledVector(this.tmpTangentV, Math.sin(swirl) * spread);
        this.dummy.quaternion.identity();
        this.dummy.scale.setScalar(Math.max(0.01, sparkScale));
        this.dummy.updateMatrix();
        this.fireSparkMesh.setMatrixAt(sparkIdx, this.dummy.matrix);
        this.tmpColor.setHex(s === 0 ? 0xfbbf24 : 0xf97316);
        this.fireSparkMesh.setColorAt(sparkIdx, this.tmpColor);
        sparkIdx++;
      }
    }
    this.finalizeInstanced(this.fireSparkMesh, sparkIdx, true);

    // Float & spin ancient monoliths
    for (let i = 0; i < this.monolithTransforms.length; i++) {
      const m = this.monolithTransforms[i];
      const bob = Math.sin(elapsedTime * 2.1 + m.seed) * 0.055;
      this.tmpVecA.copy(m.pos).normalize();
      this.dummy.position.copy(m.pos).addScaledVector(this.tmpVecA, bob);
      this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 0.75 + m.seed);
      this.dummy.quaternion.copy(m.quat).multiply(this.tmpQuatB);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.monolithMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (this.monolithTransforms.length > 0) {
      this.monolithMesh.instanceMatrix.needsUpdate = true;
    }

    // Gentle pulse on volcano lava cap
    for (let i = 0; i < this.volcanoLavaTransforms.length; i++) {
      const v = this.volcanoLavaTransforms[i];
      const pulse = 0.94 + Math.sin(elapsedTime * 3.4 + v.seed) * 0.1;
      this.dummy.position.copy(v.pos);
      this.dummy.quaternion.copy(v.quat);
      this.dummy.scale.set(pulse, 0.9 + pulse * 0.15, pulse);
      this.dummy.updateMatrix();
      this.volcanoLavaMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (this.volcanoLavaTransforms.length > 0) {
      this.volcanoLavaMesh.instanceMatrix.needsUpdate = true;
    }

    // Subtle glowing cyan engine core hum on Crashed Spaceships
    for (let i = 0; i < this.crashedShipTransforms.length; i++) {
      const s = this.crashedShipTransforms[i];
      const pulse = 1.08 * (0.97 + Math.sin(elapsedTime * 4.6 + s.seed) * 0.055);
      this.dummy.position.copy(s.pos);
      this.dummy.quaternion.copy(s.quat);
      this.dummy.scale.set(pulse, pulse, pulse);
      this.dummy.updateMatrix();
      this.crashedShipCoreMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (this.crashedShipTransforms.length > 0) {
      this.crashedShipCoreMesh.instanceMatrix.needsUpdate = true;
    }

    // Shimmering finite Starmetal crystals inside Meteor Craters (disappear once depleted!)
    let shardIdx = 0;
    const tiles = this.engine.state.tiles;
    for (let i = 0; i < this.starmetalShards.length && shardIdx < MAX_STARMETAL_SHARDS; i++) {
      const sh = this.starmetalShards[i];
      const tile = tiles[sh.tileId];
      if (!tile || tile.resource !== 'starmetal' || tile.resourceAmount <= 0) continue;

      const amountFactor = THREE.MathUtils.clamp(0.42 + (tile.resourceAmount / 100) * 0.65, 0.42, 1.12);
      const pulse = 0.93 + Math.sin(elapsedTime * 3.9 + sh.seed) * 0.11;
      this.dummy.position.copy(sh.pos);
      this.dummy.quaternion.copy(sh.quat);
      this.dummy.scale.set(
        sh.baseScaleX * amountFactor * pulse,
        sh.baseScaleY * amountFactor * (0.95 + (pulse - 0.93) * 1.4),
        sh.baseScaleZ * amountFactor * pulse,
      );
      this.dummy.updateMatrix();
      this.starmetalCrystalMesh.setMatrixAt(shardIdx, this.dummy.matrix);
      shardIdx++;
    }
    this.finalizeInstanced(this.starmetalCrystalMesh, shardIdx);

    // Subtle celebratory golden-tinted halo ring around completed World Wonders!
    const ringCount = Math.min(this.completedWonderRings.length, MAX_WONDERS);
    for (let i = 0; i < ringCount; i++) {
      const wr = this.completedWonderRings[i];
      const lift = 0.34 + Math.sin(elapsedTime * 2.2 + wr.seed) * 0.03;
      const pulse = 0.96 + Math.sin(elapsedTime * 2.8 + wr.seed) * 0.08;
      this.tmpVecA.copy(wr.pos).normalize();
      this.dummy.position.copy(wr.pos).addScaledVector(this.tmpVecA, lift);
      this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 0.65 + wr.seed);
      this.dummy.quaternion.copy(wr.quat).multiply(this.tmpQuatB);
      this.dummy.scale.set(pulse, 1, pulse);
      this.dummy.updateMatrix();
      this.wonderRingMesh.setMatrixAt(i, this.dummy.matrix);
      this.wonderRingMesh.setColorAt(i, wr.color);
    }
    if (ringCount > 0) {
      this.finalizeInstanced(this.wonderRingMesh, ringCount, true);
    }

    // Gentle living grazing bob & nod on miniature animal herds (with synchronized cattle horns & stag antlers!)
    if (this.herdAnimalTransforms.length > 0) {
      let updatedHorns = false;
      let updatedAntlers = false;
      for (let i = 0; i < this.herdAnimalTransforms.length; i++) {
        const a = this.herdAnimalTransforms[i];
        const sway = Math.sin(elapsedTime * 1.65 + a.seed) * 0.07;
        const bob = Math.max(0, Math.sin(elapsedTime * 2.4 + a.seed)) * 0.008;
        this.tmpVecA.copy(a.pos).normalize();
        this.dummy.position.copy(a.pos).addScaledVector(this.tmpVecA, bob);
        this.tmpQuatB.setFromAxisAngle(UP_Y, sway);
        this.dummy.quaternion.copy(a.quat).multiply(this.tmpQuatB);
        this.dummy.scale.set(a.sx, a.sy, a.sz);
        this.dummy.updateMatrix();
        this.herdBodyMesh.setMatrixAt(i, this.dummy.matrix);

        // Head (plus cattle horns / deer antlers) nods softly downward while grazing
        const grazePitch = Math.max(0, Math.sin(elapsedTime * 1.45 + a.seed * 1.3)) * 0.24;
        this.tmpQuatB.setFromAxisAngle(X_AXIS, grazePitch);
        this.dummy.quaternion.multiply(this.tmpQuatB);
        this.dummy.updateMatrix();
        this.herdHeadMesh.setMatrixAt(i, this.dummy.matrix);

        if (a.kind === 'cattle' && a.accentIdx >= 0) {
          this.herdHornMesh.setMatrixAt(a.accentIdx, this.dummy.matrix);
          updatedHorns = true;
        } else if (a.kind === 'wild_game' && a.accentIdx >= 0) {
          this.herdAntlerMesh.setMatrixAt(a.accentIdx, this.dummy.matrix);
          updatedAntlers = true;
        }
      }
      this.herdBodyMesh.instanceMatrix.needsUpdate = true;
      this.herdHeadMesh.instanceMatrix.needsUpdate = true;
      if (updatedHorns) this.herdHornMesh.instanceMatrix.needsUpdate = true;
      if (updatedAntlers) this.herdAntlerMesh.instanceMatrix.needsUpdate = true;
    }

    // Gently circling ocean fish schools skimming the water surface
    if (this.fishSchoolTransforms.length > 0) {
      for (let i = 0; i < this.fishSchoolTransforms.length; i++) {
        const f = this.fishSchoolTransforms[i];
        const ang = f.phase + elapsedTime * f.speed;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        this.tmpVecB
          .copy(f.tileCenter)
          .multiplyScalar(f.radius)
          .addScaledVector(f.tangentU, cosA * f.orbitR)
          .addScaledVector(f.tangentV, sinA * f.orbitR)
          .normalize()
          .multiplyScalar(f.radius);

        // Tangent heading direction along the circular swim path
        this.tmpVecA.copy(this.tmpVecB).normalize();
        this.tmpVecC
          .copy(f.tangentU)
          .multiplyScalar(-sinA)
          .addScaledVector(f.tangentV, cosA)
          .normalize();
        this.tmpVecD.crossVectors(this.tmpVecA, this.tmpVecC).normalize();
        this.tmpMat4.makeBasis(this.tmpVecD, this.tmpVecA, this.tmpVecC);

        this.dummy.position.copy(this.tmpVecB);
        this.dummy.quaternion.setFromRotationMatrix(this.tmpMat4);
        this.dummy.scale.set(f.scale, f.scale, f.scale);
        this.dummy.updateMatrix();
        this.fishMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.fishMesh.instanceMatrix.needsUpdate = true;
    }

    // Subtle shimmering pulse on freshwater springs
    if (this.freshwaterTransforms.length > 0) {
      for (let i = 0; i < this.freshwaterTransforms.length; i++) {
        const fw = this.freshwaterTransforms[i];
        const pulse = fw.scale * (0.97 + Math.sin(elapsedTime * 2.5 + fw.seed) * 0.04);
        this.dummy.position.copy(fw.pos);
        this.dummy.quaternion.copy(fw.quat);
        this.dummy.scale.set(pulse, fw.scale, pulse);
        this.dummy.updateMatrix();
        this.freshwaterSpringMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.freshwaterSpringMesh.instanceMatrix.needsUpdate = true;
    }

    // Gently bobbing & glinting crystal prisms crowning upgraded Nature Shrines & Tier 4–5 deposits
    const crystalCount = Math.min(this.rarityCrystalTransforms.length, MAX_RARITY_STRUCTURES);
    if (crystalCount > 0) {
      for (let i = 0; i < crystalCount; i++) {
        const cr = this.rarityCrystalTransforms[i];
        const bobAmp = cr.isHighTier ? 0.02 : 0.009;
        const bob = Math.sin(elapsedTime * (cr.isHighTier ? 2.8 : 1.9) + cr.seed) * bobAmp;
        this.tmpVecA.copy(cr.pos).normalize();
        this.dummy.position.copy(cr.pos).addScaledVector(this.tmpVecA, cr.baseLiftY + bob);
        this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * (cr.isHighTier ? 1.55 : 0.75) + cr.seed);
        this.dummy.quaternion.copy(cr.quat).multiply(this.tmpQuatB);
        const glint = cr.scale * (cr.isHighTier ? 0.96 + Math.sin(elapsedTime * 4.2 + cr.seed) * 0.1 : 1.0);
        this.dummy.scale.setScalar(glint);
        this.dummy.updateMatrix();
        this.rarityCrownCrystalMesh.setMatrixAt(i, this.dummy.matrix);
        this.rarityCrownCrystalMesh.setColorAt(i, cr.color);
      }
      this.finalizeInstanced(this.rarityCrownCrystalMesh, crystalCount, true);
    }
  }

  private updateCitizens(elapsedTime: number): void {
    const state = this.engine.state;
    const civById = new Map<number, Civilization>();
    for (const civ of state.civilizations) {
      civById.set(civ.id, civ);
    }

    const settlementById = new Map<number, Settlement>();
    for (const settlement of state.settlements) {
      settlementById.set(settlement.id, settlement);
    }

    const artifactKeeperIds = new Set<number>();
    for (const art of state.artifacts) {
      if (art.holderKind === 'citizen' && art.holderCitizenId !== null) {
        artifactKeeperIds.add(art.holderCitizenId);
      }
    }

    const citizens = state.citizens;
    const count = Math.min(citizens.length, MAX_CITIZENS);

    let femaleIdx = 0;
    let maleIdx = 0;
    let childIdx = 0;
    let eyesIdx = 0;
    let hairLongIdx = 0;
    let hairBunIdx = 0;
    let hairShortIdx = 0;
    let beardIdx = 0;
    let guardHelmIdx = 0;
    let scholarHatIdx = 0;
    let spaceHelmetIdx = 0;
    let winterCollarIdx = 0;
    let goldenCapeIdx = 0;
    let pickaxeIdx = 0;
    let axeIdx = 0;
    let guardGearIdx = 0;
    let scholarStaffIdx = 0;
    let traderPackIdx = 0;
    let elderCaneIdx = 0;
    let carryIdx = 0;
    let haloIdx = 0;
    let heroCrownIdx = 0;
    let alienAntennaIdx = 0;
    let donkeyIdx = 0;
    let handcartIdx = 0;

    const homeR = this.getHomeRadius();
    for (let i = 0; i < count; i++) {
      const c = citizens[i];
      const tile = state.tiles[c.tileId];
      const baseRadius = tile ? getTileSurfaceRadius(tile, homeR) : homeR + 0.08;
      const civ = civById.get(c.civId);
      const settlement = settlementById.get(c.settlementId);
      const civEpoch = civ?.epoch ?? 1;
      const civColorHex = civ?.color ?? '#60a5fa';

      // Hemisphere-accurate winter / cold climate detection
      const tileTemp = (tile?.temperature ?? 16) + state.globalTempDelta;
      const inHemisphereWinter =
        tile !== undefined &&
        ((tile.center.y >= 0 && state.seasonNorth === 'winter') ||
          (tile.center.y < 0 && state.seasonNorth === 'summer'));
      const isColdBiome = tile?.biome === 'snow' || tile?.biome === 'tundra';
      const isWinterCold = isColdBiome || tileTemp < 4 || (inHemisphereWinter && tileTemp < 14);

      const appearance = getCitizenAppearance(c, civColorHex, civEpoch, isWinterCold);
      const isMoving = c.targetTileId !== null && c.state !== 'idle' && c.state !== 'rest';
      const motion = computeCharacterWalkMotion(c.walkPhase, appearance.isChild, isMoving);

      const n = norm3(c.pos);
      const pokeBoost = c.pokeFlash > 0 ? Math.sin(elapsedTime * 18) * 0.04 * c.pokeFlash : 0;
      const r = baseRadius + motion.bobY + Math.max(0, pokeBoost);

      // Compute upright surface frame + heading orientation along movement vector
      this.tmpVecA.set(n.x, n.y, n.z);
      this.alignUpToNormal(this.tmpVecA, this.tmpQuatA);

      const yaw = this.computeCitizenYaw(c, tile, elapsedTime);
      this.tmpQuatB.setFromAxisAngle(UP_Y, yaw);
      this.tmpQuatA.multiply(this.tmpQuatB);
      // Save upright+yaw orientation before sway/pitch for companion placement (donkey/cart)
      this.tmpQuatC.copy(this.tmpQuatA);

      this.tmpQuatB.setFromAxisAngle(this.zAxis, motion.swayRoll);
      this.tmpQuatA.multiply(this.tmpQuatB);
      this.tmpQuatB.setFromAxisAngle(X_AXIS, motion.leanPitch);
      this.tmpQuatA.multiply(this.tmpQuatB);

      const baseScale = (c.pokeFlash > 0 ? 1.18 : c.isHero ? 1.12 : 1.0) * CITIZEN_FIGURE_SCALE;
      this.tmpVecD.set(n.x * r, n.y * r, n.z * r);

      this.dummy.position.copy(this.tmpVecD);
      this.dummy.quaternion.copy(this.tmpQuatA);
      this.dummy.scale.setScalar(baseScale);
      this.dummy.updateMatrix();

      // Spore Plague visual: subtle sickly lime-green pulsing tint on infected citizens
      const isInfected = (c.infectedYears ?? 0) > 0;
      const plaguePulse = isInfected ? 0.36 + Math.sin(elapsedTime * 5.6 + c.id * 1.7) * 0.16 : 0;

      // Body tint (role + civ + winter/EVA blend, with poke & plague overlays)
      this.tmpColor.setHex(appearance.clothingColorHex);
      if (isInfected) {
        this.tmpColor.lerp(this.tmpPlagueColor, plaguePulse);
      }
      if (c.pokeFlash > 0) {
        this.tmpColor.lerp(this.tmpPokeColor, Math.min(1, c.pokeFlash * 0.7));
      }

      if (appearance.isChild) {
        this.citizenChildBodyMesh.setMatrixAt(childIdx, this.dummy.matrix);
        this.citizenChildBodyMesh.setColorAt(childIdx, this.tmpColor);
        childIdx++;
      } else if (appearance.gender === 'female') {
        this.citizenFemaleBodyMesh.setMatrixAt(femaleIdx, this.dummy.matrix);
        this.citizenFemaleBodyMesh.setColorAt(femaleIdx, this.tmpColor);
        femaleIdx++;
      } else {
        this.citizenMaleBodyMesh.setMatrixAt(maleIdx, this.dummy.matrix);
        this.citizenMaleBodyMesh.setColorAt(maleIdx, this.tmpColor);
        maleIdx++;
      }

      // Cozy winter fur collar / mantle when cold & settlement has fur, wool, or clothing (non-EVA)
      const goods = settlement?.goods;
      if (!appearance.isChild && civEpoch < 6 && isWinterCold && winterCollarIdx < MAX_CITIZENS) {
        const hasWarmGoods =
          goods === undefined ||
          (goods.fur ?? 0) > 0 ||
          (goods.wool ?? 0) > 0 ||
          (goods.clothing ?? 0) > 0;
        if (hasWarmGoods || tileTemp < 2) {
          this.citizenWinterCollarMesh.setMatrixAt(winterCollarIdx++, this.dummy.matrix);
        }
      }

      // Golden shoulder cape on Heroes & wealthy Epoch 3+ elders when settlement stocks gold/jewelry
      if (!appearance.isChild && goldenCapeIdx < MAX_CITIZENS) {
        const hasWealthGoods =
          goods !== undefined && ((goods.gold ?? 0) > 0 || (goods.jewelry ?? 0) > 0);
        if (c.isHero || (appearance.isElder && civEpoch >= 3 && hasWealthGoods)) {
          this.citizenGoldenCapeMesh.setMatrixAt(goldenCapeIdx++, this.dummy.matrix);
        }
      }

      // Visible hand tools, weapons, backpacks & elder walking canes (adults)
      const weaponTierHex =
        (goods?.steel ?? 0) > 0 || civEpoch >= 4
          ? 0xcbd5e1 // gleaming steel
          : (goods?.tools ?? 0) > 0 || (goods?.metal ?? 0) > 0 || civEpoch >= 2
            ? 0xd99b43 // burnished bronze
            : 0x9a6b3e; // sturdy wood/flint

      if (!appearance.isChild) {
        if (c.role === 'miner' && pickaxeIdx < MAX_CITIZENS) {
          this.citizenPickaxeMesh.setMatrixAt(pickaxeIdx++, this.dummy.matrix);
        } else if (c.role === 'lumberjack' && axeIdx < MAX_CITIZENS) {
          this.citizenAxeMesh.setMatrixAt(axeIdx++, this.dummy.matrix);
        } else if (c.role === 'guard' && guardGearIdx < MAX_CITIZENS) {
          this.citizenGuardGearMesh.setMatrixAt(guardGearIdx, this.dummy.matrix);
          this.tmpColor.setHex(weaponTierHex);
          this.citizenGuardGearMesh.setColorAt(guardGearIdx, this.tmpColor);
          guardGearIdx++;
        } else if ((c.role === 'scholar' || c.role === 'healer') && scholarStaffIdx < MAX_CITIZENS) {
          this.citizenScholarStaffMesh.setMatrixAt(scholarStaffIdx++, this.dummy.matrix);
        } else if (appearance.isElder && elderCaneIdx < MAX_CITIZENS) {
          this.citizenElderCaneMesh.setMatrixAt(elderCaneIdx++, this.dummy.matrix);
        }

        if (c.role === 'trader' && traderPackIdx < MAX_CITIZENS) {
          this.citizenTraderPackMesh.setMatrixAt(traderPackIdx++, this.dummy.matrix);
        }
      }

      // Carry bundle when hauling raw or refined goods
      if (c.carrying && carryIdx < MAX_CITIZENS) {
        if (appearance.isChild) {
          this.dummy.scale.setScalar(baseScale * 0.78);
          this.dummy.updateMatrix();
        }
        this.citizenCarryMesh.setMatrixAt(carryIdx, this.dummy.matrix);
        this.tmpColor.setHex(this.getCarryColorHex(c.carrying.kind));
        this.citizenCarryMesh.setColorAt(carryIdx, this.tmpColor);
        carryIdx++;
      }

      // Compute head transform cleanly atop body neck (works identically for adults & adorable children!)
      const headScale = appearance.headScale * baseScale;
      this.tmpVecE
        .set(0, appearance.headYOffset * baseScale, 0)
        .applyQuaternion(this.tmpQuatA)
        .add(this.tmpVecD);

      this.dummy.position.copy(this.tmpVecE);
      this.dummy.quaternion.copy(this.tmpQuatA);
      this.dummy.scale.setScalar(headScale);
      this.dummy.updateMatrix();

      // Sculpted Chibi head in dynasty-inherited skin tone (or alien cyan-mint, plus plague tint)
      this.citizenHeadMesh.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.setHex(appearance.skinColorHex);
      if (isInfected) {
        this.tmpColor.lerp(this.tmpPlagueColor, plaguePulse * 0.88);
      }
      this.citizenHeadMesh.setColorAt(i, this.tmpColor);

      // Glossy dark Chibi eyes facing +Z (enclosed when wearing full Epoch 6+ EVA helmet)
      if (appearance.headgear !== 'space_helmet' && eyesIdx < MAX_CITIZENS) {
        this.citizenEyesMesh.setMatrixAt(eyesIdx++, this.dummy.matrix);
      }

      // Dynasty-inherited hair (silver-gray for elders) & older male beards
      if (appearance.headgear !== 'space_helmet') {
        const showHair = appearance.headgear === 'none' || appearance.hairStyle === 'long';
        if (showHair) {
          this.tmpColor.setHex(appearance.hairColorHex);
          if (appearance.hairStyle === 'long' && hairLongIdx < MAX_CITIZENS) {
            this.citizenHairLongMesh.setMatrixAt(hairLongIdx, this.dummy.matrix);
            this.citizenHairLongMesh.setColorAt(hairLongIdx, this.tmpColor);
            hairLongIdx++;
          } else if (appearance.hairStyle === 'bun' && hairBunIdx < MAX_CITIZENS) {
            this.citizenHairBunMesh.setMatrixAt(hairBunIdx, this.dummy.matrix);
            this.citizenHairBunMesh.setColorAt(hairBunIdx, this.tmpColor);
            hairBunIdx++;
          } else if (hairShortIdx < MAX_CITIZENS) {
            this.citizenHairShortMesh.setMatrixAt(hairShortIdx, this.dummy.matrix);
            this.citizenHairShortMesh.setColorAt(hairShortIdx, this.tmpColor);
            hairShortIdx++;
          }
        }

        if (appearance.hasBeard && beardIdx < MAX_CITIZENS) {
          this.tmpColor.setHex(appearance.hairColorHex);
          this.citizenBeardMesh.setMatrixAt(beardIdx, this.dummy.matrix);
          this.citizenBeardMesh.setColorAt(beardIdx, this.tmpColor);
          beardIdx++;
        }
      }

      // Role & Epoch Headgear (EVA space helmet, crested guard helm, wise scholar/healer hat)
      if (appearance.headgear === 'space_helmet' && spaceHelmetIdx < MAX_CITIZENS) {
        this.citizenSpaceHelmetMesh.setMatrixAt(spaceHelmetIdx++, this.dummy.matrix);
      } else if (appearance.headgear === 'guard_helm' && guardHelmIdx < MAX_CITIZENS) {
        this.citizenGuardHelmMesh.setMatrixAt(guardHelmIdx, this.dummy.matrix);
        this.tmpColor.setHex(weaponTierHex);
        this.citizenGuardHelmMesh.setColorAt(guardHelmIdx, this.tmpColor);
        guardHelmIdx++;
      } else if (appearance.headgear === 'scholar_hat' && scholarHatIdx < MAX_CITIZENS) {
        this.citizenScholarHatMesh.setMatrixAt(scholarHatIdx, this.dummy.matrix);
        this.tmpColor.setHex(c.role === 'healer' ? 0x2f855a : 0x3b358a);
        this.citizenScholarHatMesh.setColorAt(scholarHatIdx, this.tmpColor);
        scholarHatIdx++;
      }

      // Vertical offset adjustment for attachments originally authored for adult height (~0.23)
      const childCrownDrop = appearance.isChild ? -0.048 * baseScale : 0;

      // Twin glowing cyan/mint antenna stalks + bobbing tips on Alien Chibis!
      if (c.isAlien && alienAntennaIdx < MAX_ALIEN_ANTENNAS) {
        const antR = r + childCrownDrop;
        this.dummy.position.set(n.x * antR, n.y * antR, n.z * antR);
        this.dummy.quaternion.copy(this.tmpQuatA);
        this.dummy.scale.setScalar(baseScale);
        this.dummy.updateMatrix();
        this.alienAntennaStalkMesh.setMatrixAt(alienAntennaIdx, this.dummy.matrix);

        const tipBob = Math.sin(elapsedTime * 7.5 + c.id * 1.3) * 0.011;
        const tipWiggle = Math.cos(elapsedTime * 6.2 + c.id * 1.9) * 0.09;
        const tipR = antR + tipBob;
        this.dummy.position.set(n.x * tipR, n.y * tipR, n.z * tipR);
        this.tmpQuatB.setFromAxisAngle(this.zAxis, tipWiggle);
        this.dummy.quaternion.copy(this.tmpQuatA).multiply(this.tmpQuatB);
        const tipPulse = baseScale * (0.94 + Math.sin(elapsedTime * 8.2 + c.id) * 0.14);
        this.dummy.scale.setScalar(tipPulse);
        this.dummy.updateMatrix();
        this.alienAntennaTipMesh.setMatrixAt(alienAntennaIdx, this.dummy.matrix);
        alienAntennaIdx++;
      }

      // Golden halo ring on Hero, favorite, poked, selected, or Artifact Keeper citizens
      const isArtifactKeeper = artifactKeeperIds.has(c.id);
      if (
        (c.isHero || c.isFavorite || c.pokeFlash > 0 || c.id === this.selectedCitizenId || isArtifactKeeper) &&
        haloIdx < MAX_HALOS
      ) {
        const haloR = r + childCrownDrop;
        const haloBase = c.isHero ? 1.24 : isArtifactKeeper ? 1.16 : 1;
        const haloPulse = haloBase + Math.sin(elapsedTime * 5 + c.id) * 0.1;
        this.dummy.position.set(n.x * haloR, n.y * haloR, n.z * haloR);
        this.dummy.quaternion.copy(this.tmpQuatA);
        this.dummy.scale.setScalar(haloPulse * CITIZEN_FIGURE_SCALE);
        this.dummy.updateMatrix();
        this.citizenHaloMesh.setMatrixAt(haloIdx, this.dummy.matrix);
        haloIdx++;
      }

      // Radiant spinning 3D golden star crown floating above rare Genius / Hero citizens!
      if (c.isHero && heroCrownIdx < MAX_HERO_CROWNS) {
        const crownBob = Math.sin(elapsedTime * 4.2 + c.id) * 0.022;
        const crownR = r + childCrownDrop + crownBob;
        this.dummy.position.set(n.x * crownR, n.y * crownR, n.z * crownR);
        this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 2.4 + c.id);
        this.dummy.quaternion.copy(this.tmpQuatA).multiply(this.tmpQuatB);
        const crownPulse = 1.05 + Math.sin(elapsedTime * 5.2 + c.id) * 0.12;
        this.dummy.scale.setScalar(crownPulse * CITIZEN_FIGURE_SCALE);
        this.dummy.updateMatrix();
        this.heroCrownMesh.setMatrixAt(heroCrownIdx, this.dummy.matrix);
        heroCrownIdx++;
      }

      // Caravan Companions: trailing donkey & wooden handcart for citizens/traders with donkey/cart tech!
      const hasDonkey =
        c.equipment.includes('donkey') ||
        (c.role === 'trader' && (civ?.knownItems.includes('donkey') ?? false));
      if (hasDonkey && donkeyIdx < MAX_DONKEYS) {
        const donkeyBounce = Math.abs(Math.sin(c.walkPhase + 0.9)) * 0.025;
        const dr = baseRadius + donkeyBounce;

        // Place donkey slightly to the citizen's right & rear in local space
        this.tmpVecC.set(0.092, 0, -0.048).multiplyScalar(CITIZEN_FIGURE_SCALE).applyQuaternion(this.tmpQuatC);
        this.tmpVecB.set(n.x * dr, n.y * dr, n.z * dr).add(this.tmpVecC).normalize().multiplyScalar(dr);

        this.dummy.position.copy(this.tmpVecB);
        this.dummy.quaternion.copy(this.tmpQuatC);
        this.dummy.scale.setScalar(CITIZEN_FIGURE_SCALE);
        this.dummy.updateMatrix();
        this.donkeyMesh.setMatrixAt(donkeyIdx, this.dummy.matrix);
        donkeyIdx++;
      }

      const hasCart =
        c.equipment.includes('cart') ||
        (c.role === 'trader' && (civ?.knownItems.includes('cart') ?? false));
      if (hasCart && !appearance.isChild && handcartIdx < MAX_DONKEYS) {
        const cartBounce = isMoving ? Math.abs(Math.sin(c.walkPhase * 2)) * 0.008 : 0;
        const cr = baseRadius + cartBounce;

        // Trail wooden handcart neatly behind the citizen (-Z)
        this.tmpVecC.set(0, 0, -0.105).multiplyScalar(CITIZEN_FIGURE_SCALE).applyQuaternion(this.tmpQuatC);
        this.tmpVecB.set(n.x * cr, n.y * cr, n.z * cr).add(this.tmpVecC).normalize().multiplyScalar(cr);

        this.dummy.position.copy(this.tmpVecB);
        this.dummy.quaternion.copy(this.tmpQuatC);
        this.dummy.scale.setScalar(CITIZEN_FIGURE_SCALE);
        this.dummy.updateMatrix();
        this.handcartMesh.setMatrixAt(handcartIdx, this.dummy.matrix);
        handcartIdx++;
      }
    }

    // Undiscovered placed donkey pickups standing & grazing on their tile!
    for (const pickup of this.engine.state.pickups) {
      if (pickup.itemId !== 'donkey' || donkeyIdx >= MAX_DONKEYS) continue;
      const tile = this.engine.state.tiles[pickup.tileId];
      if (!tile) continue;
      const bounce = Math.abs(Math.sin(elapsedTime * 2.2 + pickup.id)) * 0.018;
      const yaw = elapsedTime * 0.45 + pickup.id;
      this.placeOnTile(tile, 0, 0, yaw, 1.45, 1.45, 1.45, 0.01 + bounce);
      this.donkeyMesh.setMatrixAt(donkeyIdx, this.dummy.matrix);
      donkeyIdx++;
    }

    this.finalizeInstanced(this.citizenFemaleBodyMesh, femaleIdx, true);
    this.finalizeInstanced(this.citizenMaleBodyMesh, maleIdx, true);
    this.finalizeInstanced(this.citizenChildBodyMesh, childIdx, true);
    this.finalizeInstanced(this.citizenHeadMesh, count, true);
    this.finalizeInstanced(this.citizenEyesMesh, eyesIdx);
    this.finalizeInstanced(this.citizenHairLongMesh, hairLongIdx, true);
    this.finalizeInstanced(this.citizenHairBunMesh, hairBunIdx, true);
    this.finalizeInstanced(this.citizenHairShortMesh, hairShortIdx, true);
    this.finalizeInstanced(this.citizenBeardMesh, beardIdx, true);
    this.finalizeInstanced(this.citizenGuardHelmMesh, guardHelmIdx, true);
    this.finalizeInstanced(this.citizenScholarHatMesh, scholarHatIdx, true);
    this.finalizeInstanced(this.citizenSpaceHelmetMesh, spaceHelmetIdx);
    this.finalizeInstanced(this.citizenWinterCollarMesh, winterCollarIdx);
    this.finalizeInstanced(this.citizenGoldenCapeMesh, goldenCapeIdx);
    this.finalizeInstanced(this.citizenPickaxeMesh, pickaxeIdx);
    this.finalizeInstanced(this.citizenAxeMesh, axeIdx);
    this.finalizeInstanced(this.citizenGuardGearMesh, guardGearIdx, true);
    this.finalizeInstanced(this.citizenScholarStaffMesh, scholarStaffIdx);
    this.finalizeInstanced(this.citizenTraderPackMesh, traderPackIdx);
    this.finalizeInstanced(this.citizenElderCaneMesh, elderCaneIdx);
    this.finalizeInstanced(this.citizenCarryMesh, carryIdx, true);
    this.finalizeInstanced(this.citizenHaloMesh, haloIdx);
    this.finalizeInstanced(this.heroCrownMesh, heroCrownIdx);
    this.finalizeInstanced(this.alienAntennaStalkMesh, alienAntennaIdx);
    this.finalizeInstanced(this.alienAntennaTipMesh, alienAntennaIdx);
    this.finalizeInstanced(this.donkeyMesh, donkeyIdx);
    this.finalizeInstanced(this.handcartMesh, handcartIdx);
  }

  private computeCitizenYaw(c: Citizen, currentTile: Tile | undefined, elapsedTime: number): number {
    if (c.targetTileId !== null) {
      const target = this.engine.state.tiles[c.targetTileId];
      if (target) {
        // Project (target.center - c.pos) into the citizen's upright frame so +Z eyes face forward
        this.tmpVecB
          .set(target.center.x - c.pos.x, target.center.y - c.pos.y, target.center.z - c.pos.z);
        if (this.tmpVecB.lengthSq() > 1e-6) {
          const inv = this.tmpQuatB.copy(this.tmpQuatA).invert();
          this.tmpVecB.applyQuaternion(inv);
          return Math.atan2(this.tmpVecB.x, this.tmpVecB.z);
        }
      }
    }
    // Smooth inquisitive idle look-around when resting or standing in town
    const baseYaw = hash2(c.id, currentTile?.id ?? 0) * Math.PI * 2;
    return baseYaw + Math.sin(elapsedTime * 0.65 + c.id * 1.73) * 0.45;
  }

  private getCarryColorHex(kind: GoodId): number {
    switch (kind) {
      case 'water':
      case 'fish_food':
      case 'hydrogen':
        return 0x38bdf8;
      case 'food':
      case 'meat':
      case 'ruby':
        return 0xf43f5e;
      case 'milk':
      case 'cheese':
      case 'honey':
      case 'bread':
      case 'brew':
      case 'wax':
      case 'gold':
      case 'jewelry':
        return 0xfbbf24;
      case 'wood':
      case 'furniture':
      case 'leather':
      case 'dung':
      case 'resin':
        return 0x92400e;
      case 'herbs':
      case 'medicine':
      case 'fiber_raw':
      case 'biofuel':
        return 0x10b981;
      case 'salt':
      case 'wool':
      case 'bone':
      case 'paper':
      case 'porcelain':
      case 'pearl':
      case 'diamond':
        return 0xf8fafc;
      case 'clay':
      case 'pottery':
      case 'bricks':
      case 'copper':
        return 0xf97316;
      case 'coal':
      case 'charcoal':
      case 'oil':
        return 0x334155;
      case 'quartz':
      case 'glass':
      case 'lenses':
      case 'precision_optics':
      case 'gemstone':
      case 'starmetal':
        return 0xc084fc;
      case 'stone':
        return 0x94a3b8;
      default:
        return 0xe2e8f0;
    }
  }

  private getEverydayPickupColorHex(itemId: PickupItemId): number {
    switch (itemId) {
      case 'flint':
        return 0xfb923c;
      case 'pickaxe':
        return 0x7dd3fc;
      case 'donkey':
        return 0xfbbf24;
      case 'plow':
        return 0xa3e635;
      case 'cart':
        return 0xfde047;
      case 'herbal_book':
        return 0x34d399;
      case 'sail':
        return 0x38bdf8;
      case 'steam_valve':
        return 0xf472b6;
    }
  }

  private updateSatellites(): void {
    const satellites = this.engine.state.satellites;
    const count = Math.min(satellites.length, MAX_SATELLITES);

    for (let i = 0; i < count; i++) {
      const sat = satellites[i];
      // Radial unit vector (local +Y points away from planet, dish on -Y points toward planet)
      this.tmpVecA.set(sat.pos.x, sat.pos.y, sat.pos.z).normalize();
      // Orbit axis
      this.tmpVecB.set(sat.axis.x, sat.axis.y, sat.axis.z).normalize();
      // Tangential forward direction = normalize(axis x radial)
      this.tmpVecC.crossVectors(this.tmpVecB, this.tmpVecA);
      if (this.tmpVecC.lengthSq() < 1e-6) {
        const ref = Math.abs(this.tmpVecA.y) < 0.9 ? UP_Y : X_AXIS;
        this.tmpVecC.crossVectors(ref, this.tmpVecA);
      }
      this.tmpVecC.normalize();
      // Right wing axis = radial x forward (right-handed basis: X=right, Y=up, Z=forward)
      this.tmpVecD.crossVectors(this.tmpVecA, this.tmpVecC).normalize();

      this.tmpMat4.makeBasis(this.tmpVecD, this.tmpVecA, this.tmpVecC);
      this.dummy.position.copy(this.tmpVecA).multiplyScalar(sat.altitude);
      this.dummy.quaternion.setFromRotationMatrix(this.tmpMat4);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();

      this.satelliteBodyMesh.setMatrixAt(i, this.dummy.matrix);
      this.satelliteWingMesh.setMatrixAt(i, this.dummy.matrix);

      // Gleaming solar blue/gold panel tint subtly reflecting the launching civ's vibe
      this.tmpColor.setHex(i % 2 === 0 ? 0x38bdf8 : 0xfbbf24);
      this.tmpColorB.set(sat.color || '#38bdf8');
      this.tmpColor.lerp(this.tmpColorB, 0.22);
      this.satelliteWingMesh.setColorAt(i, this.tmpColor);
    }

    this.finalizeInstanced(this.satelliteBodyMesh, count);
    this.finalizeInstanced(this.satelliteWingMesh, count, true);
  }

  private updateEffects(elapsedTime: number): void {
    const effects = this.engine.state.effects;
    const homeR = this.getHomeRadius();
    let ringIdx = 0;
    let sparkleIdx = 0;

    for (let i = 0; i < effects.length; i++) {
      const eff = effects[i];
      const t = THREE.MathUtils.clamp(eff.age / Math.max(0.01, eff.duration), 0, 1);
      const easeOut = 1 - Math.pow(1 - t, 3);
      const fade = 1 - t;

      const tile = this.engine.findNearestTile(eff.pos);
      const baseR = getTileSurfaceRadius(tile, homeR) + 0.08;
      const n = norm3(eff.pos);
      this.tmpVecA.set(n.x, n.y, n.z);
      this.alignUpToNormal(this.tmpVecA, this.tmpQuatA);
      this.tmpColor.set(eff.color);

      // Expanding glowing ring (dramatic crimson/orange dual shockwave for skirmishes!)
      if (ringIdx < MAX_EFFECT_RINGS) {
        const ringScale =
          eff.kind === 'skirmish'
            ? (0.45 + easeOut * 2.55) * (0.72 + fade * 0.28)
            : (eff.kind === 'new_civ' ? 0.5 + easeOut * 2.8 : 0.35 + easeOut * 1.9) *
              (0.65 + fade * 0.35);
        const lift = baseR + easeOut * (eff.kind === 'skirmish' ? 0.18 : 0.14);
        this.dummy.position.set(n.x * lift, n.y * lift, n.z * lift);
        this.dummy.quaternion.copy(this.tmpQuatA);
        this.dummy.scale.set(
          ringScale,
          Math.max(0.15, eff.kind === 'skirmish' ? fade * 1.45 : fade),
          ringScale,
        );
        this.dummy.updateMatrix();
        this.effectRingMesh.setMatrixAt(ringIdx, this.dummy.matrix);
        if (eff.kind === 'skirmish') {
          this.tmpColor.setHex(0xf43f5e);
        }
        this.effectRingMesh.setColorAt(ringIdx, this.tmpColor);
        ringIdx++;

        // Secondary hot-orange inner shockwave for skirmishes
        if (eff.kind === 'skirmish' && ringIdx < MAX_EFFECT_RINGS) {
          const innerScale = (0.25 + easeOut * 1.65) * (0.65 + fade * 0.35);
          const innerLift = baseR + 0.04 + easeOut * 0.24;
          this.dummy.position.set(n.x * innerLift, n.y * innerLift, n.z * innerLift);
          this.dummy.quaternion.copy(this.tmpQuatA);
          this.dummy.scale.set(innerScale, Math.max(0.18, fade * 1.2), innerScale);
          this.dummy.updateMatrix();
          this.effectRingMesh.setMatrixAt(ringIdx, this.dummy.matrix);
          this.tmpColor.setHex(0xf97316);
          this.effectRingMesh.setColorAt(ringIdx, this.tmpColor);
          ringIdx++;
        }
      }

      // Rising sparkles around effect center (tall golden beam for sacrifices, sharp sparks for skirmishes!)
      const sparkleCount =
        eff.kind === 'skirmish'
          ? 10
          : eff.kind === 'sacrifice'
            ? 8
            : eff.kind === 'gift' || eff.kind === 'new_civ'
              ? 6
              : 4;
      this.buildTangentBasis(n);
      for (let s = 0; s < sparkleCount && sparkleIdx < MAX_EFFECT_SPARKLES; s++) {
        const ang =
          (s / sparkleCount) * Math.PI * 2 +
          elapsedTime * (eff.kind === 'skirmish' ? 3.8 : 2.2) +
          eff.id;
        const spread =
          eff.kind === 'sacrifice'
            ? 0.05 + (1 - easeOut) * 0.14
            : eff.kind === 'skirmish'
              ? 0.06 + easeOut * (0.48 + (s % 2) * 0.18)
              : 0.08 + easeOut * (eff.kind === 'new_civ' ? 0.55 : 0.35);
        const height =
          eff.kind === 'sacrifice'
            ? baseR + 0.14 + easeOut * 1.9 + s * 0.11
            : eff.kind === 'skirmish'
              ? baseR + 0.06 + easeOut * (0.55 + (s % 3) * 0.22)
              : baseR + 0.08 + easeOut * (eff.kind === 'new_civ' ? 0.85 : 0.45);
        const spScale = Math.max(
          0.01,
          Math.sin(t * Math.PI) *
            (eff.kind === 'sacrifice' ? 1.55 : eff.kind === 'skirmish' ? 1.35 : 1.15),
        );

        this.tmpVecB
          .set(n.x, n.y, n.z)
          .multiplyScalar(height)
          .addScaledVector(this.tmpTangentU, Math.cos(ang) * spread)
          .addScaledVector(this.tmpTangentV, Math.sin(ang) * spread);

        this.dummy.position.copy(this.tmpVecB);
        this.dummy.quaternion.copy(this.tmpQuatA);
        if (eff.kind === 'skirmish') {
          this.dummy.scale.set(spScale * 0.68, spScale * 2.35, spScale * 0.68);
          this.tmpColor.setHex(s % 2 === 0 ? 0xf43f5e : 0xf97316);
        } else {
          this.dummy.scale.set(spScale, spScale * 1.4, spScale);
          this.tmpColor.set(eff.color);
        }
        this.dummy.updateMatrix();
        this.effectSparkleMesh.setMatrixAt(sparkleIdx, this.dummy.matrix);
        this.effectSparkleMesh.setColorAt(sparkleIdx, this.tmpColor);
        sparkleIdx++;
      }
    }

    // Undiscovered placed everyday item pickups: pulsing amber beacon ring + vivid gleaming gem (or donkey mesh)
    for (const pickup of this.engine.state.pickups) {
      const tile = this.engine.state.tiles[pickup.tileId];
      if (!tile) continue;
      const baseR = getTileSurfaceRadius(tile, homeR) + 0.06;
      const n = tile.center;
      this.tmpVecA.set(n.x, n.y, n.z);
      this.alignUpToNormal(this.tmpVecA, this.tmpQuatA);

      if (ringIdx < MAX_EFFECT_RINGS) {
        const pulse = 0.72 + Math.sin(elapsedTime * 3.4 + pickup.id) * 0.16;
        this.dummy.position.set(n.x * baseR, n.y * baseR, n.z * baseR);
        this.dummy.quaternion.copy(this.tmpQuatA);
        this.dummy.scale.set(pulse, 0.7, pulse);
        this.dummy.updateMatrix();
        this.effectRingMesh.setMatrixAt(ringIdx, this.dummy.matrix);
        this.tmpColor.setHex(0xfbbf24);
        this.effectRingMesh.setColorAt(ringIdx, this.tmpColor);
        ringIdx++;
      }

      if (pickup.itemId !== 'donkey' && sparkleIdx < MAX_EFFECT_SPARKLES) {
        const bobR = baseR + 0.17 + Math.sin(elapsedTime * 2.9 + pickup.id) * 0.05;
        this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 1.5 + pickup.id);
        this.tmpQuatA.multiply(this.tmpQuatB);
        this.dummy.position.set(n.x * bobR, n.y * bobR, n.z * bobR);
        this.dummy.quaternion.copy(this.tmpQuatA);
        const sc = 2.3;
        this.dummy.scale.set(sc, sc * 1.38, sc);
        this.dummy.updateMatrix();
        this.effectSparkleMesh.setMatrixAt(sparkleIdx, this.dummy.matrix);
        this.tmpColor.setHex(this.getEverydayPickupColorHex(pickup.itemId));
        this.effectSparkleMesh.setColorAt(sparkleIdx, this.tmpColor);
        sparkleIdx++;
      }
    }

    // Unique Legendary Artifacts: dropped beacons, radiant keeper crystal auras, and settlement reliquaries
    const artifacts = this.engine.state.artifacts;
    for (let i = 0; i < artifacts.length; i++) {
      const art = artifacts[i];
      const tile = this.engine.state.tiles[art.tileId];
      if (!tile) continue;
      const meta = ARTIFACT_BY_ID.get(art.id);
      const artColorHex = meta ? meta.colorHex : '#e879f9';
      const phase = i * 1.37;
      const n = norm3(art.pos);
      this.tmpVecA.set(n.x, n.y, n.z);
      this.alignUpToNormal(this.tmpVecA, this.tmpQuatA);
      this.tmpColor.set(artColorHex);

      if (art.holderKind === 'dropped') {
        const baseR = getTileSurfaceRadius(tile, homeR) + 0.065;
        if (ringIdx < MAX_EFFECT_RINGS) {
          const pulse = 0.88 + Math.sin(elapsedTime * 3.8 + phase) * 0.22;
          this.dummy.position.set(n.x * baseR, n.y * baseR, n.z * baseR);
          this.dummy.quaternion.copy(this.tmpQuatA);
          this.dummy.scale.set(pulse, 0.9, pulse);
          this.dummy.updateMatrix();
          this.effectRingMesh.setMatrixAt(ringIdx, this.dummy.matrix);
          this.effectRingMesh.setColorAt(ringIdx, this.tmpColor);
          ringIdx++;
        }

        if (sparkleIdx < MAX_EFFECT_SPARKLES) {
          const bob = Math.sin(elapsedTime * 3.0 + phase) * 0.06;
          const gemR = baseR + 0.28 + bob;
          this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 1.65 + phase);
          this.tmpQuatA.multiply(this.tmpQuatB);
          this.dummy.position.set(n.x * gemR, n.y * gemR, n.z * gemR);
          this.dummy.quaternion.copy(this.tmpQuatA);
          const sc = 3.5;
          this.dummy.scale.set(sc, sc * 1.55, sc);
          this.dummy.updateMatrix();
          this.effectSparkleMesh.setMatrixAt(sparkleIdx, this.dummy.matrix);
          this.effectSparkleMesh.setColorAt(sparkleIdx, this.tmpColor);
          sparkleIdx++;
        }
      } else if (art.holderKind === 'citizen') {
        const bob = Math.sin(elapsedTime * 3.6 + phase) * 0.045;
        const auraR = getTileSurfaceRadius(tile, homeR) + 0.34 + bob;

        if (ringIdx < MAX_EFFECT_RINGS) {
          const auraPulse = 0.38 + Math.sin(elapsedTime * 4.4 + phase) * 0.07;
          this.dummy.position.set(n.x * auraR, n.y * auraR, n.z * auraR);
          this.dummy.quaternion.copy(this.tmpQuatA);
          this.dummy.scale.set(auraPulse, 0.85, auraPulse);
          this.dummy.updateMatrix();
          this.effectRingMesh.setMatrixAt(ringIdx, this.dummy.matrix);
          this.effectRingMesh.setColorAt(ringIdx, this.tmpColor);
          ringIdx++;
        }

        if (sparkleIdx < MAX_EFFECT_SPARKLES) {
          this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 2.3 + phase);
          this.tmpQuatA.multiply(this.tmpQuatB);
          this.dummy.position.set(n.x * auraR, n.y * auraR, n.z * auraR);
          this.dummy.quaternion.copy(this.tmpQuatA);
          const sc = 2.65 + Math.sin(elapsedTime * 4.2 + phase) * 0.25;
          this.dummy.scale.set(sc, sc * 1.5, sc);
          this.dummy.updateMatrix();
          this.effectSparkleMesh.setMatrixAt(sparkleIdx, this.dummy.matrix);
          this.effectSparkleMesh.setColorAt(sparkleIdx, this.tmpColor);
          sparkleIdx++;
        }
      } else if (art.holderKind === 'settlement') {
        const baseR = getTileSurfaceRadius(tile, homeR) + 0.07;
        if (ringIdx < MAX_EFFECT_RINGS) {
          const pulse = 0.94 + Math.sin(elapsedTime * 2.6 + phase) * 0.14;
          this.dummy.position.set(n.x * baseR, n.y * baseR, n.z * baseR);
          this.dummy.quaternion.copy(this.tmpQuatA);
          this.dummy.scale.set(pulse, 0.75, pulse);
          this.dummy.updateMatrix();
          this.effectRingMesh.setMatrixAt(ringIdx, this.dummy.matrix);
          this.effectRingMesh.setColorAt(ringIdx, this.tmpColor);
          ringIdx++;
        }

        if (sparkleIdx < MAX_EFFECT_SPARKLES) {
          const bob = Math.sin(elapsedTime * 2.5 + phase) * 0.05;
          const gemR = getTileSurfaceRadius(tile, homeR) + 0.44 + bob;
          this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 1.4 + phase);
          this.tmpQuatA.multiply(this.tmpQuatB);
          this.dummy.position.set(n.x * gemR, n.y * gemR, n.z * gemR);
          this.dummy.quaternion.copy(this.tmpQuatA);
          const sc = 3.1;
          this.dummy.scale.set(sc, sc * 1.5, sc);
          this.dummy.updateMatrix();
          this.effectSparkleMesh.setMatrixAt(sparkleIdx, this.dummy.matrix);
          this.effectSparkleMesh.setColorAt(sparkleIdx, this.tmpColor);
          sparkleIdx++;
        }
      }
    }

    // Floating violet-gold card beacon above capitals of civilizations holding a Special Card!
    for (const civ of this.engine.state.civilizations) {
      if (civ.heldCardIds.length === 0 || sparkleIdx >= MAX_EFFECT_SPARKLES) continue;
      const cap = this.engine.state.settlements.find((s) => s.civId === civ.id);
      if (!cap) continue;
      const tile = this.engine.state.tiles[cap.tileId];
      if (!tile) continue;
      const n = tile.center;
      const beaconR = getTileSurfaceRadius(tile, homeR) + 0.62 + Math.sin(elapsedTime * 3.1 + civ.id) * 0.06;
      this.tmpVecA.set(n.x, n.y, n.z);
      this.alignUpToNormal(this.tmpVecA, this.tmpQuatA);
      this.tmpQuatB.setFromAxisAngle(UP_Y, elapsedTime * 1.8 + civ.id);
      this.tmpQuatA.multiply(this.tmpQuatB);
      this.dummy.position.set(n.x * beaconR, n.y * beaconR, n.z * beaconR);
      this.dummy.quaternion.copy(this.tmpQuatA);
      this.dummy.scale.set(2.5, 3.6, 1.1);
      this.dummy.updateMatrix();
      this.effectSparkleMesh.setMatrixAt(sparkleIdx, this.dummy.matrix);
      this.tmpColor.setHex(civ.devotion >= 70 ? 0xfbbf24 : 0xc084fc);
      this.effectSparkleMesh.setColorAt(sparkleIdx, this.tmpColor);
      sparkleIdx++;
    }

    // Animated rising grey smoke puffs drifting up from Epoch-4 industrial factories!
    let smokeIdx = 0;
    for (let i = 0; i < this.factorySmokeTransforms.length; i++) {
      const f = this.factorySmokeTransforms[i];
      this.buildTangentBasis(f.normal);

      for (let p = 0; p < 3 && smokeIdx < MAX_FACTORY_SMOKE; p++) {
        const phase = (elapsedTime * 0.45 + f.seed + p / 3) % 1;
        const lift = phase * 0.34;
        const driftAngle = f.seed * 2.1 + phase * 2.6;
        const driftRadius = phase * 0.075;
        const puffScale = (0.55 + phase * 1.45) * Math.max(0.01, 1 - Math.pow(phase, 3));

        this.dummy.position
          .copy(f.pos)
          .addScaledVector(f.normal, lift)
          .addScaledVector(this.tmpTangentU, Math.cos(driftAngle) * driftRadius)
          .addScaledVector(this.tmpTangentV, Math.sin(driftAngle) * driftRadius);
        this.dummy.quaternion.identity();
        this.dummy.scale.set(puffScale, puffScale * 0.85, puffScale);
        this.dummy.updateMatrix();
        this.factorySmokeMesh.setMatrixAt(smokeIdx, this.dummy.matrix);
        smokeIdx++;
      }
    }

    // Animated rising translucent cyan/dark smoke puffs from Crashed Spaceship wrecks!
    let shipSmokeIdx = 0;
    for (let i = 0; i < this.crashedShipTransforms.length; i++) {
      const s = this.crashedShipTransforms[i];
      this.buildTangentBasis(s.normal);

      for (let p = 0; p < 4 && shipSmokeIdx < MAX_SHIP_SMOKE; p++) {
        const phase = (elapsedTime * 0.42 + s.seed + p / 4) % 1;
        const lift = phase * 0.42;
        const driftAngle = s.seed * 1.9 + phase * 3.1;
        const driftRadius = 0.012 + phase * 0.095;
        const puffScale = (0.55 + phase * 1.65) * Math.max(0.01, 1 - Math.pow(phase, 2.6));

        this.dummy.position
          .copy(s.smokeOrigin)
          .addScaledVector(s.normal, lift)
          .addScaledVector(this.tmpTangentU, Math.cos(driftAngle) * driftRadius)
          .addScaledVector(this.tmpTangentV, Math.sin(driftAngle) * driftRadius);
        this.dummy.quaternion.identity();
        this.dummy.scale.set(puffScale, puffScale * 0.88, puffScale);
        this.dummy.updateMatrix();
        this.shipSmokeMesh.setMatrixAt(shipSmokeIdx, this.dummy.matrix);

        // Alternate glowing cyan energy-vapor near the hull and charred dark smoke higher up
        const cyanMix = p % 2 === 0 ? Math.max(0, 0.85 - phase * 0.75) : Math.max(0, 0.35 - phase * 0.35);
        this.tmpColor.copy(this.tmpShipSmokeDark).lerp(this.tmpShipSmokeCyan, cyanMix);
        this.shipSmokeMesh.setColorAt(shipSmokeIdx, this.tmpColor);
        shipSmokeIdx++;
      }
    }

    this.finalizeInstanced(this.shipSmokeMesh, shipSmokeIdx, true);
    this.finalizeInstanced(this.factorySmokeMesh, smokeIdx);
    this.finalizeInstanced(this.effectRingMesh, ringIdx, true);
    this.finalizeInstanced(this.effectSparkleMesh, sparkleIdx, true);
  }

  private finalizeInstanced(
    mesh: THREE.InstancedMesh,
    count: number,
    hasInstanceColor = false,
  ): void {
    mesh.count = count;
    // NaN guard: a non-finite instance matrix yields NaN normals/pixels that bloom smears across the
    // screen. Replace it with identity (scale 1, hidden at the planet core; zero scale would itself give NaN normals).
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < count; i++) {
      const o = i * 16;
      for (let k = 0; k < 16; k++) {
        if (!Number.isFinite(m[o + k])) {
          for (let j = 0; j < 16; j++) m[o + j] = j % 5 === 0 ? 1 : 0;
          break;
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (hasInstanceColor && mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
