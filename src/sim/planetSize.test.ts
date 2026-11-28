import { describe, expect, it } from 'vitest';
import { createInitialDeck } from './cards';
import { PLANET_SIZES } from './data/catalog';
import { WorldEngine } from './engine';
import { buildGeodesicSphere, buildGeodesicSphereByFrequency } from './geodesic';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { len3 } from './vec3';
import {
  PLANET_RADIUS,
  getPlanetRadius,
  getPlanetSizeFrequency,
  getTerrainRadiusAt,
  getTileSurfaceRadius,
  inferPlanetSizeFromTileCount,
} from './worldGen';

function assertClosedGoldbergTopology(frequency: number, expectedTiles: number): void {
  const sphere = buildGeodesicSphereByFrequency(frequency);
  expect(sphere.cells).toHaveLength(expectedTiles);

  let pentagons = 0;
  let hexagons = 0;

  for (const cell of sphere.cells) {
    expect(Number.isFinite(cell.center.x)).toBe(true);
    expect(Number.isFinite(cell.center.y)).toBe(true);
    expect(Number.isFinite(cell.center.z)).toBe(true);
    expect(Math.abs(len3(cell.center) - 1)).toBeLessThan(1e-5);

    if (cell.isPentagon) {
      pentagons++;
      expect(cell.neighbors).toHaveLength(5);
      expect(cell.corners).toHaveLength(5);
    } else {
      hexagons++;
      expect(cell.neighbors).toHaveLength(6);
      expect(cell.corners).toHaveLength(6);
    }

    for (const c of cell.corners) {
      expect(Number.isFinite(c.x)).toBe(true);
      expect(Number.isFinite(c.y)).toBe(true);
      expect(Number.isFinite(c.z)).toBe(true);
      expect(Math.abs(len3(c) - 1)).toBeLessThan(1e-5);
    }

    const uniqueNeighbors = new Set(cell.neighbors);
    expect(uniqueNeighbors.size).toBe(cell.neighbors.length);
    for (const nId of cell.neighbors) {
      expect(nId).not.toBe(cell.id);
      expect(sphere.cells[nId].neighbors).toContain(cell.id);
    }
  }

  expect(pentagons).toBe(12);
  expect(hexagons).toBe(expectedTiles - 12);
}

describe('Selectable Planet Sizes & Frequency Geodesic Sphere', () => {
  it('builds exact closed Goldberg polyhedra for Klein (16), Normal (18), and Groß (20)', () => {
    assertClosedGoldbergTopology(16, 2562);
    assertClosedGoldbergTopology(18, 3242);
    assertClosedGoldbergTopology(20, 4002);

    // Backwards compatibility with power-of-two subdivisions
    expect(buildGeodesicSphere(3).cells).toHaveLength(642);
    expect(buildGeodesicSphere(4).cells).toHaveLength(2562);
  });

  it('defaults new worlds to Normal (3,242 tiles, radius 11.25) and supports Small & Large', () => {
    const defEngine = new WorldEngine({ seed: 1001 });
    expect(defEngine.state.planetSize).toBe('normal');
    expect(defEngine.state.tiles).toHaveLength(3242);
    expect(getPlanetRadius('normal')).toBe(11.25);

    const smallEngine = new WorldEngine({ seed: 1002, planetSize: 'small' });
    expect(smallEngine.state.planetSize).toBe('small');
    expect(smallEngine.state.tiles).toHaveLength(2562);
    expect(getPlanetRadius('small')).toBe(PLANET_RADIUS);

    const largeEngine = new WorldEngine({ seed: 1003, planetSize: 'large' });
    expect(largeEngine.state.planetSize).toBe('large');
    expect(largeEngine.state.tiles).toHaveLength(4002);
    expect(getPlanetRadius('large')).toBe(12.5);

    for (const meta of PLANET_SIZES) {
      expect(getPlanetSizeFrequency(meta.id)).toBe(meta.frequency);
      expect(getPlanetRadius(meta.id)).toBe(meta.radius);
      expect(10 * meta.frequency * meta.frequency + 2).toBe(meta.tileCount);
    }
  });

  it('scales terrain surface radius helpers cleanly per planet size', () => {
    const large = new WorldEngine({ seed: 2026, planetSize: 'large' });
    const landTile = large.state.tiles.find((t) => !t.isWater)!;
    const baseR = getPlanetRadius('large');
    expect(getTileSurfaceRadius(landTile, baseR)).toBeGreaterThan(baseR);
    expect(getTerrainRadiusAt(landTile, large.state.tiles, 0.1, baseR)).toBeGreaterThan(baseR);
  });

  it('round-trips planetSize on save/load and migrates legacy saves lacking planetSize', () => {
    const engine = new WorldEngine({ seed: 5501, planetSize: 'large' });
    const deck = createInitialDeck(engine['rng']);
    const saved = serializeSaveFile(engine.state, deck);
    const loaded = deserializeSaveFile(saved);
    expect(loaded.world.planetSize).toBe('large');
    expect(loaded.world.tiles).toHaveLength(4002);

    // Legacy 2,562-tile save without planetSize -> inferred as 'small'
    const legacyEngine = new WorldEngine({ seed: 5502, subdivisions: 4 });
    const legacyObj = JSON.parse(serializeSaveFile(legacyEngine.state, deck));
    delete legacyObj.world.planetSize;
    const migrated = deserializeSaveFile(JSON.stringify(legacyObj));
    expect(migrated.world.planetSize).toBe('small');
    expect(inferPlanetSizeFromTileCount(2562)).toBe('small');
    expect(inferPlanetSizeFromTileCount(3242)).toBe('normal');
    expect(inferPlanetSizeFromTileCount(4002)).toBe('large');
  });

  it('switches planetSize cleanly via resetWorld', () => {
    const engine = new WorldEngine({ seed: 7701, planetSize: 'small' });
    expect(engine.state.tiles).toHaveLength(2562);

    engine.resetWorld({ seed: 7702, planetSize: 'large', planetType: 'archipelago' });
    expect(engine.state.planetSize).toBe('large');
    expect(engine.state.tiles).toHaveLength(4002);
  });
});
