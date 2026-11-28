import { describe, expect, it } from 'vitest';
import { getActionTargetScope } from './cards';
import { CREATION_POWER_BY_ID } from './creationPowers';
import { getDepositCategory, getDepositMaxCapacity } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { Civilization, ResourceType, Tile } from './types';

const YEAR_STEPS = 44; // 44 × 0.5s = 22 sim seconds = 1 game year

function setupCiv(seed: number): { engine: WorldEngine; civ: Civilization } {
  const engine = new WorldEngine({ seed, planetType: 'earthlike', subdivisions: 3 });
  const land = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow' && t.settlementId === null,
  )!;
  expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
  return { engine, civ: engine.state.civilizations[0] };
}

function freeLandTile(engine: WorldEngine): Tile {
  return engine.state.tiles.find(
    (t) =>
      !t.isWater &&
      t.settlementId === null &&
      t.ownerCivId === null &&
      t.landmark === 'none' &&
      t.biome !== 'mountain',
  )!;
}

function primeGather(engine: WorldEngine, civId: number, tile: Tile) {
  const citizen = engine.state.citizens.find((c) => c.civId === civId)!;
  citizen.tileId = tile.id;
  citizen.pos = { ...tile.center };
  citizen.targetTileId = null;
  citizen.carrying = null;
  citizen.state = 'gather';
  citizen.workTimer = 0.001;
  citizen.needs.energy = 100;
  citizen.equipment = [];
  return citizen;
}

function advanceYears(engine: WorldEngine, years: number): void {
  const targetYear = engine.state.year + years;
  for (let i = 0; i < YEAR_STEPS * (years + 1) && engine.state.year < targetYear; i++) {
    for (const st of engine.state.settlements) {
      if ((st.goods.water ?? 0) < 25) st.goods.water = 50;
      if ((st.goods.food ?? 0) < 25) st.goods.food = 50;
    }
    engine.step(0.5);
  }
  expect(engine.state.year).toBeGreaterThanOrEqual(targetYear);
}

describe('Resource Ecology Overhaul: categories, capacities & 10x ore reserves', () => {
  it('classifies all resource categories and capacities accurately', () => {
    expect(getDepositCategory('none')).toBeNull();
    for (const r of ['berries', 'forest', 'fiber', 'herbs'] as ResourceType[]) {
      expect(getDepositCategory(r)).toBe('plant');
    }
    for (const r of ['wild_game', 'sheep', 'cattle', 'horses', 'bees', 'fish'] as ResourceType[]) {
      expect(getDepositCategory(r)).toBe('animal');
    }
    expect(getDepositCategory('freshwater')).toBe('water');
    for (const r of [
      'stone',
      'clay',
      'salt',
      'copper',
      'iron',
      'coal',
      'quartz',
      'gold',
      'oil',
      'starmetal',
      'helium3',
      'lunar_titanium',
    ] as ResourceType[]) {
      expect(getDepositCategory(r)).toBe('ore');
    }

    expect(getDepositMaxCapacity('forest')).toBe(75);
    expect(getDepositMaxCapacity('berries')).toBe(55);
    expect(getDepositMaxCapacity('bees')).toBe(55);
    expect(getDepositMaxCapacity('cattle')).toBe(45);
    expect(getDepositMaxCapacity('freshwater')).toBe(95);
    expect(getDepositMaxCapacity('stone')).toBe(750);
    expect(getDepositMaxCapacity('iron')).toBe(700);
    expect(getDepositMaxCapacity('gold')).toBe(500);
    expect(getDepositMaxCapacity('helium3')).toBe(750);
    expect(getDepositMaxCapacity('lunar_titanium')).toBe(700);
  });

  it('generates 10x starting ore amounts on worldGen and via resource spawn cards', () => {
    const engine = new WorldEngine({ seed: 9101, planetType: 'earthlike', subdivisions: 4 });
    const oreTiles = engine.state.tiles.filter((t) => getDepositCategory(t.resource) === 'ore');
    expect(oreTiles.length).toBeGreaterThan(5);
    for (const t of oreTiles) {
      expect(t.resourceAmount).toBeGreaterThanOrEqual(240);
      expect(t.resourceAmount).toBeLessThanOrEqual(getDepositMaxCapacity(t.resource));
    }

    const animalTiles = engine.state.tiles.filter((t) => getDepositCategory(t.resource) === 'animal');
    for (const t of animalTiles) {
      expect(t.resourceAmount).toBeGreaterThanOrEqual(12);
      expect(t.resourceAmount).toBeLessThanOrEqual(32);
    }

    const moon = engine.state.celestialBodies.find((b) => b.id === 'moon')!;
    const moonOres = moon.tiles.filter((t) => getDepositCategory(t.resource) === 'ore');
    expect(moonOres.length).toBeGreaterThan(2);
    for (const t of moonOres) {
      expect(t.resourceAmount).toBeGreaterThanOrEqual(300);
    }

    engine.state.worldPoints = 500;
    const free = freeLandTile(engine);
    expect(engine.performAction('spawn_iron', free.id).ok).toBe(true);
    expect(free.resource).toBe('iron');
    expect(free.resourceAmount).toBe(700);
  });
});

describe('Resource Ecology Overhaul: persistent plants & ores vs. animal breeding & extinction', () => {
  it('keeps harvested plant fields intact at 0 and automatically regrows them next year', () => {
    const { engine, civ } = setupCiv(9201);
    const tile = freeLandTile(engine);
    tile.resource = 'berries';
    tile.resourceAmount = 1;
    tile.fertility = 0.8;

    primeGather(engine, civ.id, tile);
    engine.step(0.05);

    expect(tile.resourceAmount).toBe(0);
    expect(tile.resource).toBe('berries');
    expect(engine.state.dirtyTiles.has(tile.id)).toBe(true);

    engine.state.dirtyTiles.clear();
    engine.state.activeDroughtYears = 0;
    advanceYears(engine, 1);

    expect(tile.resource).toBe('berries');
    expect(tile.resourceAmount).toBeGreaterThan(0);
    expect(engine.state.dirtyTiles.has(tile.id)).toBe(true);
  });

  it('breeds animals by +Math.floor(amount / 2) per year when >= 2, and never breeds a lone animal (amount === 1)', () => {
    const { engine } = setupCiv(9202);
    // Clear existing deposits to avoid citizen interference, then place isolated test herds
    for (const t of engine.state.tiles) {
      t.resource = 'none';
      t.resourceAmount = 0;
    }
    const herdTile = freeLandTile(engine);
    herdTile.resource = 'cattle';
    herdTile.resourceAmount = 10;

    const loneTile = engine.state.tiles.find(
      (t) => !t.isWater && t.id !== herdTile.id && t.settlementId === null && t.biome !== 'mountain',
    )!;
    loneTile.resource = 'sheep';
    loneTile.resourceAmount = 1;

    // Keep citizens busy in settlement so they don't hunt our test tiles
    for (const c of engine.state.citizens) {
      c.state = 'rest';
      c.workTimer = 999;
    }

    engine.state.activeDroughtYears = 0;
    advanceYears(engine, 1);

    expect(herdTile.resourceAmount).toBe(15); // 10 + floor(10/2) = 15
    expect(loneTile.resourceAmount).toBe(1); // lone animal cannot reproduce!
  });

  it('causes animal extinction (resource === "none") at 0 when husbandry_craft < 55', () => {
    const { engine, civ } = setupCiv(9203);
    civ.mastery.husbandry_craft = 20;
    const tile = freeLandTile(engine);
    tile.resource = 'wild_game';
    tile.resourceAmount = 1;

    primeGather(engine, civ.id, tile);
    engine.step(0.05);

    expect(tile.resourceAmount).toBe(0);
    expect(tile.resource).toBe('none');
    expect(engine.state.chronicle.some((m) => m.text.includes('Überjagung') && m.text.includes('ausgerottet'))).toBe(true);
  });

  it('enforces sustainable hunting at husbandry_craft >= 55, leaving >= 2 breeding parents alive', () => {
    const { engine, civ } = setupCiv(9204);
    civ.mastery.husbandry_craft = 55;
    const tile = freeLandTile(engine);
    tile.resource = 'wild_game';
    tile.resourceAmount = 3;

    primeGather(engine, civ.id, tile);
    engine.step(0.05);
    expect(tile.resource).toBe('wild_game');
    expect(tile.resourceAmount).toBe(2);

    // Attempting to hunt the last breeding pair leaves it untouched at 2
    const c2 = primeGather(engine, civ.id, tile);
    engine.step(0.05);
    expect(tile.resource).toBe('wild_game');
    expect(tile.resourceAmount).toBe(2);
    expect(c2.carrying).toBeNull();
  });

  it('keeps exhausted ore mines intact at 0, does not auto-regrow them, and refreshes them via power_refresh_deposit', () => {
    const { engine, civ } = setupCiv(9205);
    const tile = freeLandTile(engine);
    tile.resource = 'iron';
    tile.resourceAmount = 1;

    primeGather(engine, civ.id, tile);
    engine.step(0.05);

    expect(tile.resourceAmount).toBe(0);
    expect(tile.resource).toBe('iron');
    expect(engine.state.dirtyTiles.has(tile.id)).toBe(true);

    // Keep citizens resting for a full year and verify ore does NOT auto-regenerate
    for (const c of engine.state.citizens) {
      c.state = 'rest';
      c.workTimer = 999;
    }
    advanceYears(engine, 1);
    expect(tile.resource).toBe('iron');
    expect(tile.resourceAmount).toBe(0);

    // Empty tile must be rejected
    const emptyTile = engine.state.tiles.find(
      (t) => !t.isWater && t.resource === 'none' && t.id !== tile.id,
    )!;
    engine.state.worldPoints = 100;
    expect(CREATION_POWER_BY_ID.get('power_refresh_deposit')).toBeDefined();
    expect(getActionTargetScope('refresh_deposit')).toBe('any');

    const failEmpty = engine.executeCreationPower('power_refresh_deposit', emptyTile.id);
    expect(failEmpty.ok).toBe(false);
    expect(engine.state.worldPoints).toBe(100);

    // Refreshing the exhausted iron mine restores full capacity (700)
    const okHome = engine.executeCreationPower('power_refresh_deposit', tile.id);
    expect(okHome.ok).toBe(true);
    expect(tile.resourceAmount).toBe(700);
    expect(engine.state.worldPoints).toBe(78);

    // Refreshing an already full deposit is rejected
    const failFull = engine.executeCreationPower('power_refresh_deposit', tile.id);
    expect(failFull.ok).toBe(false);
    expect(engine.state.worldPoints).toBe(78);

    // Works on the Moon as well (targetScope: 'any')!
    expect(engine.setActiveBody('moon').ok).toBe(true);
    const moon = engine.getActiveBody();
    const moonHe3 = moon.tiles.find((t) => t.resource === 'helium3') ?? moon.tiles[0];
    moonHe3.resource = 'helium3';
    moonHe3.resourceAmount = 0;
    const okMoon = engine.executeCreationPower('power_refresh_deposit', moonHe3.id);
    expect(okMoon.ok).toBe(true);
    expect(moonHe3.resourceAmount).toBe(750);
  });
});
