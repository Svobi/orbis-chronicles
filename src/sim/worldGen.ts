import { getDepositMaxCapacity } from './data/economyCatalog';
import { buildGeodesicSphereByFrequency } from './geodesic';
import { Noise3D } from './noise3d';
import { SeededRng } from './rng';
import { Biome, LandmarkType, PlanetSize, PlanetType, ResourceType, Tile, WeatherCloud } from './types';
import { Vec3, cross3, dot3, norm3 } from './vec3';

export const PLANET_RADIUS = 10;

/** Geodesic subdivision frequency N for GP(N, 0) (`10*N² + 2` tiles). */
export function getPlanetSizeFrequency(size: PlanetSize = 'normal'): number {
  switch (size) {
    case 'small':
      return 16;
    case 'large':
      return 20;
    case 'normal':
    default:
      return 18;
  }
}

/** Visual home-planet radius scaled proportionally to frequency N so every hex stays the exact same size. */
export function getPlanetRadius(size: PlanetSize = 'normal'): number {
  switch (size) {
    case 'small':
      return 10.0;
    case 'large':
      return 12.5;
    case 'normal':
    default:
      return 11.25;
  }
}

/** Infers PlanetSize from tile count for legacy saves created before planetSize was stored. */
export function inferPlanetSizeFromTileCount(tileCount: number): PlanetSize {
  if (tileCount <= 2600) return 'small';
  if (tileCount <= 3500) return 'normal';
  return 'large';
}

export function getTileSurfaceRadius(tile: Tile, baseRadius = PLANET_RADIUS): number {
  if (tile.isWater) {
    return baseRadius - 0.04;
  }
  const baseLift = 0.04 + Math.max(0, tile.elevation) * 0.45;
  // Extra quadratic curve so true mountains rise sculpturally above the smooth lowlands
  const mountainLift = tile.elevation > 0.62 ? (tile.elevation - 0.62) * (tile.elevation - 0.62) * 1.5 : 0;
  const landmarkBoost = tile.landmark === 'mountain_peak' || tile.landmark === 'volcano' ? 0.38 : 0;
  return baseRadius + baseLift + mountainLift + landmarkBoost;
}

/** Radius of the terrain mesh's tile-center vertex: sculpted apex spike on mountains, slight lift on hills. */
export function getTileCenterRadius(tile: Tile, baseRadius = PLANET_RADIUS): number {
  const r = getTileSurfaceRadius(tile, baseRadius);
  if (tile.landmark === 'mountain_peak' || tile.landmark === 'volcano') return r + 0.3;
  if (tile.biome === 'mountain' || tile.biome === 'volcanic') {
    return r + 0.22 + Math.max(0, Math.min(1, (tile.elevation - 0.62) / 0.36)) * 0.12;
  }
  if (!tile.isWater && tile.elevation > 0.38) return r + 0.015;
  return r;
}

/**
 * Approximate radius of the seamless terrain surface at tangent distance `dist` (world units) from
 * the tile center: the fan slopes linearly from the center vertex toward the mean shared-corner height.
 */
export function getTerrainRadiusAt(
  tile: Tile,
  tiles: readonly Tile[],
  dist: number,
  baseRadius = PLANET_RADIUS,
): number {
  const center = getTileCenterRadius(tile, baseRadius);
  if (dist <= 0 || tile.neighbors.length === 0) return center;
  const c = tile.corners[0];
  const cornerDist =
    Math.hypot(c.x - tile.center.x, c.y - tile.center.y, c.z - tile.center.z) * baseRadius;
  let neighborSum = 0;
  for (const nId of tile.neighbors) neighborSum += getTileSurfaceRadius(tiles[nId], baseRadius);
  // Each corner averages this tile + 2 neighbors; each neighbor shares 2 of this tile's corners
  const meanCorner = (getTileSurfaceRadius(tile, baseRadius) + (2 * neighborSum) / tile.neighbors.length) / 3;
  return center + (meanCorner - center) * Math.min(1, dist / cornerDist);
}

export function classifyBiome(
  elevation: number,
  temperature: number,
  moisture: number,
  planetType: PlanetType,
): { biome: Biome; isWater: boolean } {
  if (elevation < -0.22) return { biome: 'deep_ocean', isWater: true };
  if (elevation < 0) return { biome: 'ocean', isWater: true };
  if (elevation > 0.62) {
    if (planetType === 'volcanic' && elevation > 0.72) {
      return { biome: 'volcanic', isWater: false };
    }
    return { biome: 'mountain', isWater: false };
  }
  if (elevation < 0.055 && temperature > -2) {
    return { biome: 'beach', isWater: false };
  }
  if (temperature < -10) return { biome: 'snow', isWater: false };
  if (temperature < -2) return { biome: 'tundra', isWater: false };

  if (planetType === 'volcanic' && moisture < 0.42 && elevation > 0.25) {
    return { biome: 'volcanic', isWater: false };
  }
  if (moisture < 0.26 && temperature > 14) return { biome: 'desert', isWater: false };
  if (moisture < 0.44 && temperature > 16) return { biome: 'savanna', isWater: false };
  if (moisture > 0.56) return { biome: 'forest', isWater: false };
  return { biome: 'grassland', isWater: false };
}

export function computeFertility(biome: Biome, moisture: number, temperature: number): number {
  if (biome === 'deep_ocean' || biome === 'ocean') return 0;
  if (biome === 'snow' || biome === 'mountain') return 0.08;
  if (biome === 'desert') return Math.max(0.05, moisture * 0.4);
  if (biome === 'tundra') return 0.22;
  if (biome === 'volcanic') return 0.68; // Rich volcanic ash!
  const tempFit = Math.max(0.15, 1 - Math.abs(temperature - 18) / 30);
  return Math.max(0.1, Math.min(1, 0.25 + moisture * 0.55 + tempFit * 0.3));
}

interface MassifPeak {
  center: Vec3;
  height: number;
}

/** Angular width (radians) of a massif's Gaussian elevation dome (~1 ring of slopes + foothills). */
const MASSIF_SIGMA = 0.13;

/** Picks 2-4 well-separated, deterministic mountain massifs (1-2 apex peaks each) on land, away from poles. */
function pickMassifPeaks(centers: Vec3[], elevations: number[], rng: SeededRng, frequency: number): MassifPeak[] {
  const pools = [
    centers.map((_, i) => i).filter((i) => elevations[i] > 0.1 && Math.abs(centers[i].y) < 0.62),
    centers.map((_, i) => i).filter((i) => elevations[i] > -0.05 && Math.abs(centers[i].y) < 0.75),
    centers.map((_, i) => i).filter((i) => Math.abs(centers[i].y) < 0.75),
  ];
  const count = frequency >= 20 ? rng.int(3, 4) : rng.int(2, 3);
  const chosen: Vec3[] = [];
  for (const pool of pools) {
    for (let attempt = 0; attempt < 80 && chosen.length < count && pool.length > 0; attempt++) {
      const c = centers[rng.pick(pool)];
      if (chosen.every((o) => dot3(o, c) < 0.3)) chosen.push(c);
    }
  }

  const peaks: MassifPeak[] = [];
  for (const c of chosen) {
    peaks.push({ center: c, height: rng.range(0.9, 0.97) });
    if (rng.chance(0.6)) {
      // Secondary summit offset along a random tangent direction -> short sculpted ridge
      const tangent = norm3(cross3(c, norm3({ x: rng.range(-1, 1), y: rng.range(-1, 1), z: rng.range(-1, 1) })));
      const d = rng.range(0.08, 0.11);
      peaks.push({
        center: norm3({ x: c.x + tangent.x * d, y: c.y + tangent.y * d, z: c.z + tangent.z * d }),
        height: rng.range(0.85, 0.9),
      });
    }
  }
  return peaks;
}

export function generatePlanetTiles(
  seed: number,
  planetType: PlanetType,
  frequency = 18,
): { tiles: Tile[]; clouds: WeatherCloud[] } {
  const sphere = buildGeodesicSphereByFrequency(frequency);
  const elevNoise = new Noise3D(seed);
  const detailNoise = new Noise3D(seed ^ 0x51f15e);
  const moistNoise = new Noise3D(seed ^ 0xa2b3c4);
  const rng = new SeededRng(seed ^ 0x1337cafe);

  // Planet-type parameters
  const params = {
    earthlike: { seaBias: -0.02, freq: 1.55, tempOffset: 0, moistOffset: 0.04 },
    archipelago: { seaBias: -0.18, freq: 2.35, tempOffset: 3, moistOffset: 0.14 },
    desert: { seaBias: 0.14, freq: 1.45, tempOffset: 9, moistOffset: -0.24 },
    ice: { seaBias: 0.02, freq: 1.5, tempOffset: -11, moistOffset: -0.02 },
    volcanic: { seaBias: 0.08, freq: 1.85, tempOffset: 6, moistOffset: -0.08 },
  }[planetType];

  const elevations = sphere.cells.map((cell) => {
    const { x, y, z } = cell.center;
    const continent = elevNoise.fbm(x * params.freq, y * params.freq, z * params.freq, 4, 2.05, 0.52);
    const ridgeRaw = 1 - Math.abs(detailNoise.fbm(x * 3.1, y * 3.1, z * 3.1, 3, 2.1, 0.5));
    const ridge = Math.pow(Math.max(0, ridgeRaw - 0.35), 2) * 0.65;
    return Math.max(-0.95, Math.min(0.95, continent * 0.85 + ridge + params.seaBias));
  });

  // Sculpt 2-4 iconic mountain massifs: Gaussian domes with 1-2 apex peaks each (geological ore hotspots)
  const centers = sphere.cells.map((cell) => cell.center);
  const peaks = pickMassifPeaks(centers, elevations, new SeededRng(seed ^ 0x6a551f), frequency);
  const massifStrength = new Float32Array(centers.length);
  const apexIds = new Set<number>();
  for (const peak of peaks) {
    let apexId = 0;
    let bestDot = -2;
    for (let i = 0; i < centers.length; i++) {
      const d = dot3(centers[i], peak.center);
      if (d > bestDot) {
        bestDot = d;
        apexId = i;
      }
      const a = Math.acos(Math.min(1, d));
      const falloff = Math.exp(-((a / MASSIF_SIGMA) ** 2));
      if (falloff < 0.02) continue;
      massifStrength[i] = Math.max(massifStrength[i], falloff);
      elevations[i] = Math.max(elevations[i], Math.min(0.84, peak.height * falloff));
    }
    apexIds.add(apexId);
    elevations[apexId] = Math.max(elevations[apexId], peak.height);
  }

  const tiles: Tile[] = sphere.cells.map((cell) => {
    const { x, y, z } = cell.center;
    const elevation = elevations[cell.id];
    const inMassif = massifStrength[cell.id] > 0.25;

    const lat = Math.abs(y); // 0 at equator, 1 at poles
    const latCooling = planetType === 'ice' ? 48 : 44; // Gentler polar cooling -> ~30% smaller ice caps
    const baseTemp = 31 - lat * latCooling - Math.max(0, elevation) * 18 + params.tempOffset;
    const temperature = Math.max(-25, Math.min(42, baseTemp + detailNoise.sample(x * 2, y * 2, z * 2) * 4));

    const rawMoist = (moistNoise.fbm(x * 1.9, y * 1.9, z * 1.9, 3, 2.0, 0.5) + 1) * 0.5;
    const moisture = Math.max(0.02, Math.min(0.98, rawMoist + params.moistOffset - Math.max(0, elevation - 0.4) * 0.3));

    const { biome, isWater } = classifyBiome(elevation, temperature, moisture, planetType);
    const fertility = computeFertility(biome, moisture, temperature);

    // Phase 5: MASSIVE SCARCITY-FIRST RESOURCE & FAUNA GENERATION (~4-9% land coverage after the second -50% pass!)
    // Most land tiles start empty so Resource/Animal Fate Cards & inter-civ trade truly matter!
    let resource: ResourceType = 'none';
    let resourceAmount = 0;

    if (biome === 'forest') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.16) {
        resource = 'forest';
        resourceAmount = rng.int(34, 55);
      } else if (r < 0.195) {
        resource = 'wild_game';
        resourceAmount = rng.int(14, 28);
      } else if (r < 0.22) {
        resource = 'herbs';
        resourceAmount = rng.int(24, 44);
      } else if (r < 0.24 && temperature > 8) {
        resource = 'bees';
        resourceAmount = rng.int(16, 30);
      } else if (r < 0.26) {
        resource = 'freshwater';
        resourceAmount = rng.int(55, 95);
      } else if (r < 0.275) {
        resource = 'coal';
        resourceAmount = rng.int(350, 650);
      }
    } else if (biome === 'grassland') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.045) {
        resource = 'berries';
        resourceAmount = rng.int(26, 48);
      } else if (r < 0.075) {
        resource = 'freshwater';
        resourceAmount = rng.int(55, 95);
      } else if (r < 0.10) {
        resource = 'cattle';
        resourceAmount = rng.int(14, 28);
      } else if (r < 0.125) {
        resource = 'sheep';
        resourceAmount = rng.int(14, 28);
      } else if (r < 0.145) {
        resource = 'fiber';
        resourceAmount = rng.int(26, 46);
      } else if (r < 0.165) {
        resource = 'clay';
        resourceAmount = rng.int(300, 580);
      } else if (r < 0.18) {
        resource = 'forest';
        resourceAmount = rng.int(28, 48);
      } else if (r < 0.195) {
        resource = 'herbs';
        resourceAmount = rng.int(22, 40);
      }
    } else if (biome === 'savanna') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.04) {
        resource = 'horses';
        resourceAmount = rng.int(12, 26);
      } else if (r < 0.07) {
        resource = 'sheep';
        resourceAmount = rng.int(14, 28);
      } else if (r < 0.095) {
        resource = 'salt';
        resourceAmount = rng.int(300, 560);
      } else if (r < 0.115) {
        resource = 'berries';
        resourceAmount = rng.int(22, 42);
      } else if (r < 0.13) {
        resource = 'copper';
        resourceAmount = rng.int(320, 580);
      } else if (r < 0.145) {
        resource = 'freshwater';
        resourceAmount = rng.int(45, 80);
      }
    } else if (biome === 'desert') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.05) {
        resource = 'salt';
        resourceAmount = rng.int(360, 600);
      } else if (r < 0.085) {
        resource = 'quartz';
        resourceAmount = rng.int(340, 620);
      } else if (r < 0.11) {
        resource = 'oil';
        resourceAmount = rng.int(380, 650);
      } else if (r < 0.125) {
        resource = 'freshwater';
        resourceAmount = rng.int(45, 75); // Rare desert oasis!
      }
    } else if (biome === 'beach') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.07) {
        resource = 'clay';
        resourceAmount = rng.int(300, 550);
      } else if (r < 0.115) {
        resource = 'salt';
        resourceAmount = rng.int(280, 520);
      } else if (r < 0.145) {
        resource = 'quartz';
        resourceAmount = rng.int(280, 500);
      }
    } else if (biome === 'tundra') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.06) {
        resource = 'wild_game';
        resourceAmount = rng.int(14, 28);
      } else if (r < 0.09) {
        resource = 'coal';
        resourceAmount = rng.int(340, 620);
      } else if (r < 0.11) {
        resource = 'oil';
        resourceAmount = rng.int(340, 620);
      } else if (r < 0.125) {
        resource = 'copper';
        resourceAmount = rng.int(300, 520);
      }
    } else if ((biome === 'mountain' || biome === 'volcanic') && inMassif) {
      // Massif hotspot: rich concentrated mineral veins (stone yields gems!), slightly tightened (~65% hit)
      const r = rng.next() * 1.3;
      if (r < 0.2) {
        resource = 'iron';
      } else if (r < 0.38) {
        resource = 'copper';
      } else if (r < 0.56) {
        resource = 'stone';
      } else if (r < 0.7) {
        resource = 'coal';
      } else if (r < 0.84) {
        resource = 'gold';
      }
      if (resource !== 'none') resourceAmount = Math.min(getDepositMaxCapacity(resource), rng.int(55, 95) * 10);
    } else if (biome === 'mountain' || biome === 'volcanic') {
      const r = rng.next() * 2.5; // Scarcity pass 2: odds cut to 40% (lands total coverage at ~4-9%)
      if (r < 0.11) {
        resource = 'stone';
        resourceAmount = rng.int(420, 750);
      } else if (r < 0.165) {
        resource = 'copper';
        resourceAmount = rng.int(340, 640);
      } else if (r < 0.21) {
        resource = 'iron';
        resourceAmount = rng.int(340, 640);
      } else if (r < 0.245) {
        resource = 'coal';
        resourceAmount = rng.int(360, 680);
      } else if (r < 0.27) {
        resource = 'gold';
        resourceAmount = rng.int(240, 480);
      } else if (r < 0.295) {
        resource = 'quartz';
        resourceAmount = rng.int(300, 560);
      }
    } else if (biome === 'ocean' && rng.chance(0.026)) {
      resource = 'fish';
      resourceAmount = rng.int(16, 30);
    }

    // Massif foothills: occasional outcrops spilling down from the mineral-rich peaks
    if (inMassif && resource === 'none' && !isWater && rng.chance(0.1)) {
      resource = rng.pick(['stone', 'copper', 'iron', 'coal'] as const);
      resourceAmount = Math.min(getDepositMaxCapacity(resource), rng.int(40, 70) * 10);
    }

    const landmark: LandmarkType = apexIds.has(cell.id)
      ? biome === 'volcanic'
        ? 'volcano'
        : 'mountain_peak'
      : biome === 'volcanic' && elevation > 0.78 && rng.chance(0.25)
        ? 'volcano'
        : biome === 'mountain' && elevation > 0.78 && rng.chance(0.2)
          ? 'mountain_peak'
          : 'none';

    return {
      id: cell.id,
      center: cell.center,
      corners: cell.corners,
      neighbors: cell.neighbors,
      isPentagon: cell.isPentagon,
      elevation,
      temperature,
      moisture,
      fertility,
      biome,
      isWater,
      resource,
      resourceAmount,
      landmark,
      roadWear: 0,
      pollution: 0,
      ownerCivId: null,
      settlementId: null,
      customName: null,
    };
  });

  // Ensure coastal tiles get a gentle moisture boost from adjacent oceans
  for (const tile of tiles) {
    if (!tile.isWater) {
      let waterNeighbors = 0;
      for (const nId of tile.neighbors) {
        if (tiles[nId].isWater) waterNeighbors++;
      }
      if (waterNeighbors > 0) {
        tile.moisture = Math.min(0.98, tile.moisture + waterNeighbors * 0.045);
        tile.fertility = computeFertility(tile.biome, tile.moisture, tile.temperature);
      }
    }
  }

  // Safety pass: guarantee every essential basic exists somewhere on land (deterministic, no RNG draws)
  if (planetType !== 'ice') {
    const essentials: { types: ResourceType[]; biomes: Biome[]; amount: number }[] = [
      { types: ['freshwater'], biomes: ['grassland', 'forest', 'savanna'], amount: 70 },
      { types: ['salt'], biomes: ['beach', 'desert', 'savanna'], amount: 450 },
      { types: ['clay'], biomes: ['beach', 'grassland'], amount: 450 },
      { types: ['copper'], biomes: ['mountain', 'tundra', 'savanna'], amount: 450 },
      { types: ['cattle', 'sheep'], biomes: ['grassland', 'savanna'], amount: 22 },
    ];
    for (const e of essentials) {
      if (tiles.some((t) => !t.isWater && e.types.includes(t.resource))) continue;
      const empty = tiles.filter((t) => !t.isWater && t.resource === 'none');
      const preferred = empty.filter((t) => e.biomes.includes(t.biome));
      const pool = preferred.length > 0 ? preferred : empty;
      if (pool.length === 0) continue;
      const target = pool[(seed >>> 0) % pool.length];
      target.resource = e.types[0];
      target.resourceAmount = e.amount;
    }
  }

  // Generate dynamic orbiting weather clouds (scaled proportionally with globe surface area)
  const clouds: WeatherCloud[] = [];
  const baseClouds = planetType === 'desert' ? 9 : 16;
  const cloudCount = Math.max(baseClouds, Math.round(baseClouds * (frequency / 16)));
  for (let i = 0; i < cloudCount; i++) {
    const pos = norm3({
      x: rng.range(-1, 1),
      y: rng.range(-0.85, 0.85),
      z: rng.range(-1, 1),
    });
    const axis = norm3({
      x: rng.range(-0.35, 0.35),
      y: 1,
      z: rng.range(-0.35, 0.35),
    });
    clouds.push({
      id: i + 1,
      pos,
      axis,
      speed: rng.range(0.035, 0.085),
      radius: rng.range(0.65, 1.35),
      isRain: rng.chance(planetType === 'desert' ? 0.25 : 0.45),
    });
  }

  return { tiles, clouds };
}

/** Picks a scenic but genuinely scarce starting tile (preferring moderate climate with at least 1-2 basics nearby). */
export function findBestStartTile(
  tiles: Tile[],
  existingSettlementTileIds: number[],
  rng: SeededRng,
): Tile | null {
  let bestTile: Tile | null = null;
  let bestScore = -Infinity;

  for (const tile of tiles) {
    if (tile.isWater || tile.biome === 'mountain' || tile.biome === 'snow' || tile.settlementId !== null) {
      continue;
    }
    let score = tile.fertility * 40;
    if (tile.biome === 'grassland') score += 16;
    if (tile.biome === 'forest') score += 12;
    if (tile.biome === 'beach') score += 8;
    if (tile.temperature >= 8 && tile.temperature <= 26) score += 14;

    let hasWater = false;
    let hasAnyResource = false;
    for (const nId of tile.neighbors) {
      const n = tiles[nId];
      if (n.resource === 'freshwater' || n.landmark === 'freshwater_lake') hasWater = true;
      if (n.resource !== 'none') hasAnyResource = true;
    }
    if (hasWater) score += 16;
    if (hasAnyResource) score += 10;

    let tooClose = false;
    for (const sTileId of existingSettlementTileIds) {
      const sCenter = tiles[sTileId].center;
      const dot =
        tile.center.x * sCenter.x + tile.center.y * sCenter.y + tile.center.z * sCenter.z;
      if (dot > 0.88) {
        tooClose = true;
        break;
      }
      score += (1 - dot) * 8;
    }
    if (tooClose) continue;

    score += rng.range(-5, 5);
    if (score > bestScore) {
      bestScore = score;
      bestTile = tile;
    }
  }

  if (!bestTile) {
    const fallback = tiles.filter((t) => !t.isWater && t.settlementId === null);
    return fallback.length > 0 ? rng.pick(fallback) : null;
  }
  return bestTile;
}
