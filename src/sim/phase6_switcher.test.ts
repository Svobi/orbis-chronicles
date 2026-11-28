import { describe, expect, it } from 'vitest';
import { createInitialDeck } from './cards';
import { generateMoonTiles } from './celestial';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { Tile } from './types';

function expectValidGeodesicTiles(tiles: Tile[], expectedCount: number) {
  expect(tiles.length).toBe(expectedCount);
  expect(tiles.filter((t) => t.isPentagon).length).toBe(12);
  tiles.forEach((t, i) => {
    expect(t.id).toBe(i);
    expect(t.corners.length).toBe(t.isPentagon ? 5 : 6);
    expect(t.neighbors.length).toBe(t.corners.length);
    expect(t.isWater).toBe(false);
    expect(Number.isFinite(t.elevation)).toBe(true);
  });
}

describe('Phase 6: Celestial Body Switcher (Startplanet ↔ Mond + discoverable worlds)', () => {
  it('starts on the home planet with a discovered moon and locked exoplanets', () => {
    const engine = new WorldEngine({ seed: 6001 });
    const s = engine.state;
    expect(s.activeBodyId).toBe('home');
    expect(engine.getActiveBody().id).toBe('home');
    expect(engine.getActiveTiles()).toBe(s.tiles);

    const home = s.celestialBodies.find((b) => b.id === 'home')!;
    const moon = s.celestialBodies.find((b) => b.id === 'moon')!;
    expect(home.discovered).toBe(true);
    expect(home.tiles).toHaveLength(0);
    expect(home.name).toBe(s.planetName);
    expect(moon.discovered).toBe(true);
    expect(moon.hasAtmosphere || moon.hasOcean || moon.hasClouds).toBe(false);

    expectValidGeodesicTiles(moon.tiles, 642);
    const biomes = new Set(moon.tiles.map((t) => t.biome));
    expect(biomes.has('lunar_maria')).toBe(true);
    expect(biomes.has('lunar_regolith')).toBe(true);
    expect(biomes.has('lunar_crater')).toBe(true);
    const he3 = moon.tiles.filter((t) => t.resource === 'helium3');
    const ti = moon.tiles.filter((t) => t.resource === 'lunar_titanium');
    expect(he3.length).toBeGreaterThan(0);
    expect(ti.length).toBeGreaterThan(0);
    he3.forEach((t) => expect(t.biome).toBe('lunar_maria'));
    for (const t of moon.tiles) {
      expect(t.temperature).toBeGreaterThanOrEqual(-40);
      expect(t.temperature).toBeLessThanOrEqual(20);
      expect(t.moisture).toBe(0);
      expect(t.fertility).toBe(0);
    }

    const locked = s.celestialBodies.filter((b) => !b.discovered).map((b) => b.id);
    expect(locked).toEqual(['ares_exo', 'pyros', 'kryos_ii', 'xeno_vael', 'velari_haven', 'lithari_spire', 'custodes_vault']);
    for (const id of locked) {
      const body = s.celestialBodies.find((b) => b.id === id)!;
      expect(body.tiles).toHaveLength(0);
      expect(body.discoveryEpochHint).toMatch(/Epoche/);
    }
  });

  it('generates deterministic moon tiles per seed', () => {
    const a = generateMoonTiles(42);
    const b = generateMoonTiles(42);
    expect(a.map((t) => `${t.biome}:${t.resource}`)).toEqual(b.map((t) => `${t.biome}:${t.resource}`));
  });

  it('switches to the moon, refuses undiscovered worlds until discovered, and switches back', () => {
    const engine = new WorldEngine({ seed: 6002 });
    const moon = engine.state.celestialBodies.find((b) => b.id === 'moon')!;

    expect(engine.setActiveBody('moon').ok).toBe(true);
    expect(engine.state.activeBodyId).toBe('moon');
    expect(engine.state.allTilesDirty).toBe(true);
    expect(engine.getActiveTiles()).toBe(moon.tiles);
    const picked = engine.findNearestTileOnActiveBody(moon.tiles[100].center);
    expect(picked).toBe(moon.tiles[100]);

    // Fate cards only work on the home planet
    const action = engine.performAction('spawn_civ', 0);
    expect(action.ok).toBe(false);
    expect(action.message).toMatch(/Startplaneten/);
    expect(engine.performAction('inspect', 0).ok).toBe(true);

    const fail = engine.setActiveBody('ares_exo');
    expect(fail.ok).toBe(false);
    expect(engine.state.activeBodyId).toBe('moon');
    expect(engine.setActiveBody('does_not_exist').ok).toBe(false);

    const chronicleBefore = engine.state.chronicle.length;
    const disc = engine.discoverBody('ares_exo');
    expect(disc.ok).toBe(true);
    expect(engine.state.chronicle.length).toBe(chronicleBefore + 1);
    expect(engine.state.ticker[0].text).toMatch(/Ares-IV/);
    const ares = engine.state.celestialBodies.find((b) => b.id === 'ares_exo')!;
    expect(ares.discovered).toBe(true);
    expectValidGeodesicTiles(ares.tiles, 642);
    expect(engine.discoverBody('ares_exo').ok).toBe(false);

    expect(engine.setActiveBody('ares_exo').ok).toBe(true);
    expect(engine.getActiveTiles()).toBe(ares.tiles);

    expect(engine.setActiveBody('home').ok).toBe(true);
    expect(engine.getActiveTiles()).toBe(engine.state.tiles);
    expect(engine.getActiveTiles()).toHaveLength(3242);
  });

  it('keeps the home planet simulation stepping while viewing the moon', () => {
    const engine = new WorldEngine({ seed: 6003 });
    const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
    expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
    const moonTilesBefore = JSON.stringify(engine.state.celestialBodies[1].tiles.map((t) => t.resourceAmount));

    expect(engine.setActiveBody('moon').ok).toBe(true);
    const yearBefore = engine.state.year;
    const tickBefore = engine.state.tick;
    for (let i = 0; i < 200; i++) engine.step(0.25);
    expect(engine.state.tick).toBeGreaterThan(tickBefore);
    expect(engine.state.year).toBeGreaterThan(yearBefore);
    expect(engine.state.civilizations.length).toBeGreaterThan(0);
    expect(engine.state.citizens.length).toBeGreaterThan(0);
    expect(engine.state.activeBodyId).toBe('moon');
    // The home sim never mutates the moon's tiles
    expect(JSON.stringify(engine.state.celestialBodies[1].tiles.map((t) => t.resourceAmount))).toBe(moonTilesBefore);
  });

  it('keeps the home body name in sync and survives save/load (with defaults for old saves)', () => {
    const engine = new WorldEngine({ seed: 6004 });
    engine.renamePlanet('Gaia Prime');
    expect(engine.getActiveBody().name).toBe('Gaia Prime');
    engine.discoverBody('kryos_ii');
    engine.setActiveBody('kryos_ii');

    const json = serializeSaveFile(engine.state, createInitialDeck(new SeededRng(1)));
    const restored = deserializeSaveFile(json).world;
    expect(restored.activeBodyId).toBe('kryos_ii');
    expect(restored.celestialBodies.find((b) => b.id === 'kryos_ii')!.tiles).toHaveLength(642);

    // Pre-Phase-6 save: no celestial fields at all
    const legacy = JSON.parse(json);
    delete legacy.world.activeBodyId;
    delete legacy.world.celestialBodies;
    const migrated = deserializeSaveFile(JSON.stringify(legacy)).world;
    expect(migrated.activeBodyId).toBe('home');
    expect(migrated.celestialBodies.map((b) => b.id)).toEqual(['home', 'moon', 'ares_exo', 'pyros', 'kryos_ii', 'xeno_vael', 'velari_haven', 'lithari_spire', 'custodes_vault']);
    expect(migrated.celestialBodies[0].name).toBe('Gaia Prime');
  });
});
