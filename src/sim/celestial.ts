import { GeodesicCell, buildGeodesicSphere } from './geodesic';
import { Noise3D } from './noise3d';
import { SeededRng, hashStringToSeed } from './rng';
import { Biome, CelestialBody, CelestialBodyKind, ResourceType, Tile } from './types';
import { Vec3, angleBetween3, norm3 } from './vec3';

const MOON_NAMES = ['Selene', 'Lunia', 'Caelis', 'Nyxia', 'Asteria', 'Vespera'] as const;

function makeTile(
  cell: GeodesicCell,
  fields: Pick<Tile, 'elevation' | 'temperature' | 'biome' | 'resource' | 'resourceAmount'>,
): Tile {
  return {
    id: cell.id,
    center: cell.center,
    corners: cell.corners,
    neighbors: cell.neighbors,
    isPentagon: cell.isPentagon,
    elevation: fields.elevation,
    temperature: fields.temperature,
    moisture: 0,
    fertility: 0,
    biome: fields.biome,
    isWater: false,
    resource: fields.resource,
    resourceAmount: fields.resourceAmount,
    landmark: 'none',
    roadWear: 0,
    pollution: 0,
    ownerCivId: null,
    settlementId: null,
    customName: null,
  };
}

function randomUnit(rng: SeededRng): Vec3 {
  return norm3({ x: rng.range(-1, 1), y: rng.range(-1, 1), z: rng.range(-1, 1) });
}

/** Guarantees at least one deposit of `resource` exists among `candidates` (keeps small grids exciting). */
function ensureDeposit(
  tiles: Tile[],
  candidates: number[],
  resource: ResourceType,
  min: number,
  max: number,
  rng: SeededRng,
): void {
  if (candidates.length === 0 || tiles.some((t) => t.resource === resource)) return;
  const tile = tiles[rng.pick(candidates)];
  tile.resource = resource;
  tile.resourceAmount = rng.int(min, max);
}

/**
 * Sculpts a geodesic Moon (subdivisions = 3 -> 642 hex/pentagon cells):
 * dark low basalt maria, pale regolith highlands and 6–9 crater basins with raised rims,
 * seeded with sparse Helium-3 (maria) & Mond-Titan (crater rims) deposits.
 */
export function generateMoonTiles(seed: number, subdivisions = 3): Tile[] {
  const cells = buildGeodesicSphere(subdivisions).cells;
  const noise = new Noise3D(seed);
  const rng = new SeededRng(seed ^ 0x6c756e61);

  const maria = Array.from({ length: rng.int(3, 4) }, () => ({
    dir: randomUnit(rng),
    radius: rng.range(0.45, 0.75),
  }));
  const craters = Array.from({ length: rng.int(6, 9) }, () => ({
    dir: randomUnit(rng),
    radius: rng.range(0.16, 0.3),
  }));

  const rimIds: number[] = [];
  const mariaIds: number[] = [];

  const tiles = cells.map((cell) => {
    const { x, y, z } = cell.center;
    const n = noise.fbm(x * 2.2, y * 2.2, z * 2.2, 4, 2.1, 0.5);

    // Irregular basalt basins: angular falloff warped by noise
    let mare = 0;
    for (const m of maria) {
      const t = 1 - angleBetween3(cell.center, m.dir) / m.radius + n * 0.35;
      mare = Math.max(mare, Math.max(0, Math.min(1, t * 1.6)));
    }

    let elevation = 0.24 + n * 0.1 - mare * 0.19;
    let craterZone: 'none' | 'bowl' | 'rim' = 'none';
    for (const cr of craters) {
      const rel = angleBetween3(cell.center, cr.dir) / cr.radius;
      if (rel < 0.72) {
        elevation = Math.min(elevation, 0.02 + rel * 0.06);
        craterZone = 'bowl';
      } else if (rel < 1.2 && craterZone !== 'bowl') {
        elevation = Math.max(elevation, 0.46 + (1 - Math.abs(rel - 0.95) / 0.25) * 0.1);
        craterZone = 'rim';
      }
    }
    elevation = Math.max(0, Math.min(0.6, elevation));

    const biome: Biome =
      craterZone !== 'none' ? 'lunar_crater' : mare > 0.5 ? 'lunar_maria' : 'lunar_regolith';
    const temperature = Math.max(-40, Math.min(20, 20 - Math.abs(y) * 60 + n * 4));

    let resource: ResourceType = 'none';
    let resourceAmount = 0;
    if (biome === 'lunar_maria') {
      mariaIds.push(cell.id);
      if (rng.chance(0.06)) {
        resource = 'helium3';
        resourceAmount = rng.int(450, 750);
      }
    } else if (craterZone === 'rim') {
      rimIds.push(cell.id);
      if (rng.chance(0.05)) {
        resource = 'lunar_titanium';
        resourceAmount = rng.int(400, 700);
      }
    }
    if (resource === 'none' && rng.chance(0.04)) {
      resource = rng.chance(0.6) ? 'stone' : 'quartz';
      resourceAmount = rng.int(300, 600);
    }

    return makeTile(cell, { elevation, temperature, biome, resource, resourceAmount });
  });

  ensureDeposit(tiles, mariaIds, 'helium3', 450, 750, rng);
  ensureDeposit(tiles, rimIds, 'lunar_titanium', 400, 700, rng);
  return tiles;
}

interface ExoDeposit {
  resource: ResourceType;
  chance: number;
  min: number;
  max: number;
  /** Optional latitude band |y| >= minLat (e.g. polar water ice) */
  minLat?: number;
}

interface ExoProfile {
  tempBase: number;
  tempLatSwing: number;
  classify: (elevation: number, n: number, lat: number) => Biome;
  deposits: ExoDeposit[];
  /** Deposits guaranteed to exist at least once */
  guaranteed: { resource: ResourceType; min: number; max: number; minLat?: number }[];
  /** Number of Xeno-Ruins (xeno_relic deposit + ancient_ruin landmark) placed on this world */
  xenoRuins: [number, number];
}

type ExoKind = Exclude<CelestialBodyKind, 'home_planet' | 'moon'>;

/** Zero-animal exoplanet profiles; every deposit stays within its Resource Ecology max capacity. */
const EXO_PROFILES: Record<ExoKind, ExoProfile> = {
  // Ares-IV: rust desert with titanium/iron ridges and polar water ice
  desert_exo: {
    tempBase: 22,
    tempLatSwing: 70,
    classify: (e, _n, lat) => (lat > 0.82 ? 'kryos_ice' : e > 0.62 ? 'mountain' : 'ares_rust'),
    deposits: [
      { resource: 'water_ice', chance: 0.3, min: 380, max: 600, minLat: 0.78 },
      { resource: 'lunar_titanium', chance: 0.04, min: 400, max: 700 },
      { resource: 'iron', chance: 0.05, min: 450, max: 700 },
      { resource: 'quartz', chance: 0.02, min: 350, max: 600 },
    ],
    guaranteed: [
      { resource: 'water_ice', min: 380, max: 600, minLat: 0.7 },
      { resource: 'lunar_titanium', min: 400, max: 700 },
      { resource: 'iron', min: 450, max: 700 },
    ],
    xenoRuins: [1, 2],
  },
  // Pyros: volcanic crystal world (dark crystal, starmetal, gold)
  volcanic_exo: {
    tempBase: 78,
    tempLatSwing: 30,
    classify: (e) => (e > 0.55 ? 'volcanic' : 'pyros_basalt'),
    deposits: [
      { resource: 'dark_crystal', chance: 0.05, min: 300, max: 500 },
      { resource: 'starmetal', chance: 0.02, min: 300, max: 450 },
      { resource: 'gold', chance: 0.03, min: 300, max: 500 },
    ],
    guaranteed: [
      { resource: 'dark_crystal', min: 300, max: 500 },
      { resource: 'starmetal', min: 300, max: 450 },
      { resource: 'gold', min: 300, max: 500 },
    ],
    xenoRuins: [1, 1],
  },
  // Kryos-II: ice world rich in water ice, helium-3 and quartz
  ice_exo: {
    tempBase: -45,
    tempLatSwing: 35,
    classify: (e) => (e > 0.62 ? 'snow' : 'kryos_ice'),
    deposits: [
      { resource: 'water_ice', chance: 0.09, min: 400, max: 600 },
      { resource: 'helium3', chance: 0.04, min: 500, max: 750 },
      { resource: 'quartz', chance: 0.03, min: 350, max: 600 },
    ],
    guaranteed: [
      { resource: 'water_ice', min: 400, max: 600 },
      { resource: 'helium3', min: 500, max: 750 },
      { resource: 'quartz', min: 350, max: 600 },
    ],
    xenoRuins: [1, 1],
  },
  // Xeno-Vael (Phase 6C): glowing crystal forests over relic fields, rich in Exotische Materie
  alien_exo: {
    tempBase: 26,
    tempLatSwing: 30,
    classify: (e, n) => (e > 0.55 ? 'volcanic' : n > 0.05 ? 'forest' : 'lunar_crater'),
    deposits: [
      { resource: 'exotic_matter', chance: 0.035, min: 180, max: 300 },
      { resource: 'dark_crystal', chance: 0.04, min: 300, max: 500 },
      { resource: 'crystal', chance: 0.04, min: 450, max: 650 },
      { resource: 'starmetal', chance: 0.02, min: 350, max: 450 },
    ],
    guaranteed: [
      { resource: 'exotic_matter', min: 180, max: 300 },
      { resource: 'dark_crystal', min: 300, max: 500 },
    ],
    xenoRuins: [1, 2],
  },
  // Alien homeworlds (Phase 6C): inhabited, ruin-free worlds of the living alien powers
  alien_home: {
    tempBase: 18,
    tempLatSwing: 40,
    classify: (e, n) => (e > 0.6 ? 'mountain' : n > 0 ? 'forest' : 'grassland'),
    deposits: [
      { resource: 'crystal', chance: 0.05, min: 450, max: 650 },
      { resource: 'exotic_matter', chance: 0.02, min: 180, max: 300 },
      { resource: 'starmetal', chance: 0.02, min: 350, max: 450 },
    ],
    guaranteed: [{ resource: 'crystal', min: 450, max: 650 }],
    xenoRuins: [0, 0],
  },
};

/** Picks `count` well-spread deposit-free tiles (greedy farthest-point sampling). */
function pickSpreadTiles(tiles: Tile[], count: number, rng: SeededRng): Tile[] {
  const free = tiles.filter((t) => t.resource === 'none' && Math.abs(t.center.y) < 0.75);
  const picked: Tile[] = [];
  if (free.length === 0 || count <= 0) return picked;
  picked.push(free[rng.int(0, free.length - 1)]);
  while (picked.length < count) {
    let best: Tile | null = null;
    let bestDist = -1;
    for (const t of free) {
      const d = Math.min(...picked.map((p) => angleBetween3(p.center, t.center)));
      if (d > bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (!best || bestDist <= 0) break;
    picked.push(best);
  }
  return picked;
}

/**
 * Generates real, visitable zero-animal geodesic tiles for a newly discovered world of the given kind,
 * including its guaranteed deposits and 0–2 Xeno-Ruins (`xeno_relic` deposit + `ancient_ruin` landmark).
 */
export function generateExoplanetTiles(seed: number, kind: CelestialBodyKind, subdivisions = 3): Tile[] {
  if (kind === 'moon' || kind === 'home_planet') return generateMoonTiles(seed, subdivisions);
  const profile = EXO_PROFILES[kind];
  const cells = buildGeodesicSphere(subdivisions).cells;
  const noise = new Noise3D(seed);
  const detail = new Noise3D(seed ^ 0x2f6b1e);
  const rng = new SeededRng(seed ^ 0x65786f21);

  const tiles = cells.map((cell) => {
    const { x, y, z } = cell.center;
    const lat = Math.abs(y);
    const n = noise.fbm(x * 1.7, y * 1.7, z * 1.7, 4, 2.05, 0.52);
    const ridge = Math.pow(Math.max(0, 1 - Math.abs(detail.fbm(x * 3, y * 3, z * 3, 3)) - 0.4), 2) * 0.7;
    const elevation = Math.max(0, Math.min(0.9, 0.25 + n * 0.45 + ridge));
    const biome = profile.classify(elevation, n, lat);
    const temperature = Math.round(profile.tempBase - lat * profile.tempLatSwing + n * 6);

    let resource: ResourceType = 'none';
    let resourceAmount = 0;
    for (const d of profile.deposits) {
      if (d.minLat !== undefined && lat < d.minLat) continue;
      if (rng.chance(d.chance)) {
        resource = d.resource;
        resourceAmount = rng.int(d.min, d.max);
        break;
      }
    }
    return makeTile(cell, { elevation, temperature, biome, resource, resourceAmount });
  });

  for (const g of profile.guaranteed) {
    const candidates = tiles
      .filter((t) => t.resource === 'none' && (g.minLat === undefined || Math.abs(t.center.y) >= g.minLat))
      .map((t) => t.id);
    ensureDeposit(tiles, candidates, g.resource, g.min, g.max, rng);
  }

  const [minRuins, maxRuins] = profile.xenoRuins;
  const ruinCount = maxRuins > 0 ? rng.int(minRuins, maxRuins) : 0;
  for (const t of pickSpreadTiles(tiles, ruinCount, rng)) {
    t.resource = 'xeno_relic';
    t.resourceAmount = rng.int(250, 350);
    t.landmark = 'ancient_ruin';
  }
  return tiles;
}

/** Deterministic tiles of an off-world body (same seed derivation as discovery, so XenoSites line up). */
export function materializeTiles(body: CelestialBody, worldSeed: number): Tile[] {
  if (body.id === 'home') return [];
  return generateExoplanetTiles(worldSeed ^ hashStringToSeed(body.id), body.kind, body.subdivisions);
}

/** Order in which Lunar & exoplanet observatories scan for undiscovered worlds. */
export const OBSERVATORY_SCAN_ORDER: CelestialBody['id'][] = ['ares_exo', 'pyros', 'kryos_ii'];

/** Exoplanets of the home system reachable by interplanetary colony ships (Phase 6B). */
export const INTERPLANETARY_BODY_IDS: CelestialBody['id'][] = ['ares_exo', 'pyros', 'kryos_ii'];

/** Bodies of the neighbor star systems (Phase 6C) — reachable only by warp jump. */
export const INTERSTELLAR_BODY_IDS: CelestialBody['id'][] = ['xeno_vael', 'velari_haven', 'lithari_spire', 'custodes_vault'];

/** Startplanet + its 6-Eck-Mond (both discovered) and four locked exoplanets awaiting discovery. */
export function generateInitialCelestialBodies(seed: number, homePlanetName: string): CelestialBody[] {
  const rng = new SeededRng(seed ^ 0x63656c65);
  const moonName = rng.pick(MOON_NAMES);
  const locked = {
    discovered: false,
    hasAtmosphere: false,
    hasOcean: false,
    hasClouds: false,
    subdivisions: 3,
    visualScale: 0.9,
    tiles: [] as Tile[],
    scanProgress: 0,
  };

  return [
    {
      id: 'home',
      name: homePlanetName,
      kind: 'home_planet',
      icon: '🌍',
      description: 'Dein Startplanet — hier lebt und wächst deine Zivilisation.',
      discovered: true,
      discoveryEpochHint: '',
      hasAtmosphere: true,
      hasOcean: true,
      hasClouds: true,
      subdivisions: 4,
      visualScale: 1.0,
      tiles: [],
      scanProgress: 100,
      orbit: { parentId: null, radiusAU: 1, periodYears: 1, phase: 0 },
    },
    {
      id: 'moon',
      name: moonName,
      kind: 'moon',
      icon: '🌕',
      description: 'Der luftleere 6-Eck-Mond deines Startplaneten: Basaltmeere, Krater und Helium-3.',
      discovered: true,
      discoveryEpochHint: '',
      hasAtmosphere: false,
      hasOcean: false,
      hasClouds: false,
      subdivisions: 3,
      visualScale: 0.85,
      tiles: generateMoonTiles(seed ^ 0x4d6f6f6e, 3),
      scanProgress: 100,
      orbit: { parentId: 'home', radiusAU: 0.0026, periodYears: 0.075, phase: rng.range(0, Math.PI * 2) },
    },
    {
      ...locked,
      id: 'ares_exo',
      name: 'Ares-IV',
      kind: 'desert_exo',
      icon: '🪐',
      description: 'Ein rostroter Wüstenplanet mit Titan, Eisen und Wassereis an den Polen.',
      discoveryEpochHint: 'Entdeckbar ab Epoche 6 (Mond-Observatorium)',
      orbit: { parentId: null, radiusAU: 1.52, periodYears: 1.88, phase: rng.range(0, Math.PI * 2) },
    },
    {
      ...locked,
      id: 'pyros',
      name: 'Pyros',
      kind: 'volcanic_exo',
      icon: '🔥',
      description: 'Eine glühende Vulkanwelt mit Dunklen Kristallen, Sternen-Erz und Gold.',
      discoveryEpochHint: 'Entdeckbar ab Epoche 7 (Observatorium nach Ares-IV)',
      orbit: { parentId: null, radiusAU: 0.72, periodYears: 0.61, phase: rng.range(0, Math.PI * 2) },
    },
    {
      ...locked,
      id: 'kryos_ii',
      name: 'Kryos-II',
      kind: 'ice_exo',
      icon: '❄️',
      description: 'Eine gefrorene Eiswelt voller Wassereis, Helium-3 und Quarz.',
      discoveryEpochHint: 'Entdeckbar ab Epoche 7 (Observatorium nach Pyros)',
      orbit: { parentId: null, radiusAU: 2.8, periodYears: 4.7, phase: rng.range(0, Math.PI * 2) },
    },
    {
      ...locked,
      id: 'xeno_vael',
      name: 'Xeno-Vael',
      kind: 'alien_exo',
      icon: '👽',
      description: 'Eine fremdartige Kristallwelt im Vael-System: leuchtende Wälder, Exotische Materie und uralte Relikte.',
      discoveryEpochHint: 'Entdeckbar ab Epoche 8 (Vael-System, Sprungantrieb)',
      orbit: { parentId: null, radiusAU: 42000, periodYears: 0, phase: 0 },
    },
    {
      ...locked,
      id: 'velari_haven',
      name: 'Velari-Hafen',
      kind: 'alien_home',
      icon: '🛸',
      description: 'Die goldene Handelswelt der Velari-Gilde — Basare im Orbit, Lagerhallen bis zum Horizont.',
      discoveryEpochHint: 'Entdeckbar ab Epoche 8 (Velari-Handelsstern)',
      orbit: { parentId: null, radiusAU: 68000, periodYears: 0, phase: 0 },
    },
    {
      ...locked,
      id: 'lithari_spire',
      name: 'Lithari-Spitze',
      kind: 'alien_home',
      icon: '🔷',
      description: 'Singende Kristalltürme des Lithari-Chors, die im Takt ferner Sterne schwingen.',
      discoveryEpochHint: 'Entdeckbar ab Epoche 8 (Lithari-Resonanz)',
      orbit: { parentId: null, radiusAU: 94000, periodYears: 0, phase: 0 },
    },
    {
      ...locked,
      id: 'custodes_vault',
      name: 'Custodes-Gewölbe',
      kind: 'alien_home',
      icon: '⚙️',
      description: "Ein silbernes Archivgewölbe am Rand des Sektors, bewacht von Custodes und beäugt von der Krr'ath-Hegemonie.",
      discoveryEpochHint: "Entdeckbar ab Epoche 8 (Krr'ath-Rand)",
      orbit: { parentId: null, radiusAU: 125000, periodYears: 0, phase: 0 },
    },
  ];
}
