import { describe, expect, it } from 'vitest';
import { FATE_CARD_BY_ID, pickEpochCardWithReason } from './cards';
import {
  CREATION_POWER_BY_ID,
  getCreationPowerCooldownRemaining,
  getCreationPowerCost,
  needsOverwriteWarning,
} from './creationPowers';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';

function spawnCiv(seed = 7001) {
  const engine = new WorldEngine({ seed, planetType: 'earthlike', subdivisions: 3 });
  const tile = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow' && t.settlementId === null,
  )!;
  expect(engine.performAction('spawn_civ', tile.id).ok).toBe(true);
  return { engine, civ: engine.state.civilizations[0], cap: engine.state.settlements[0] };
}

describe('Creation Shop Separation & Tighter World Points Economy', () => {
  it('never lets civilizations discover or sacrifice creationShopOnly cards across 200 draws in Epochs 1-4', () => {
    const shopOnlyIds = new Set([
      'card_spawn_civ',
      'card_mountain',
      'card_island',
      'card_lake',
      'card_grove',
      'card_monolith',
      'card_risk_drought',
      'card_risk_storm',
      'card_risk_raiders',
    ]);

    for (const id of shopOnlyIds) {
      expect(FATE_CARD_BY_ID.get(id)?.creationShopOnly).toBe(true);
    }

    for (const epoch of [1, 2, 3, 4]) {
      for (let i = 0; i < 200; i++) {
        const { card } = pickEpochCardWithReason(new SeededRng(epoch * 1000 + i), {
          epoch,
          shortages: i % 3 === 0 ? ['💧 Trinkwasser knapp', '🍞 Nahrung knapp'] : [],
          focusDomain: null,
          excludeUniqueIds: [],
          artifactChance: 0,
          needsCitySpace: i % 4 === 0,
        });
        expect(shopOnlyIds.has(card.id)).toBe(false);
        expect(card.creationShopOnly).not.toBe(true);
      }
    }
  });

  it('generates tighter realistic passive World Points income (2 < ⚡/yr < 10 for 1 early civ)', () => {
    const { engine } = spawnCiv(7002);
    engine.step(1.0);
    expect(engine.state.pointsPerYear).toBeGreaterThan(2);
    expect(engine.state.pointsPerYear).toBeLessThan(10);
    expect(engine.state.civilizations[0].pointsPerYear).toBeGreaterThan(2);
    expect(engine.state.civilizations[0].pointsPerYear).toBeLessThan(10);
  });

  it('scales Neues Volk cost dynamically (45, 70, 95) with civilization count', () => {
    const { engine } = spawnCiv(7003);
    const spawnPower = CREATION_POWER_BY_ID.get('power_spawn_civ')!;
    expect(getCreationPowerCost(spawnPower, engine.state)).toBe(45);

    engine.state.worldPoints = 300;
    const land = engine.state.tiles.filter(
      (t) => !t.isWater && t.biome !== 'mountain' && t.settlementId === null,
    );

    expect(engine.executeCreationPower('power_spawn_civ', land[1].id).ok).toBe(true);
    expect(engine.state.civilizations.length).toBe(2);
    expect(engine.state.citizens.filter((c) => c.civId === engine.state.civilizations[0].id).length).toBe(8);
    expect(engine.state.citizens.filter((c) => c.civId === engine.state.civilizations[1].id).length).toBe(8);
    expect(engine.state.worldPoints).toBe(255);
    expect(getCreationPowerCost(spawnPower, engine.state)).toBe(70);

    expect(engine.executeCreationPower('power_spawn_civ', land[2].id).ok).toBe(true);
    expect(engine.state.civilizations.length).toBe(3);
    expect(engine.state.worldPoints).toBe(185);
    expect(getCreationPowerCost(spawnPower, engine.state)).toBe(95);
  });

  it('bless_soil increases fertility and heals barren/desert/tundra land toward grassland', () => {
    const { engine } = spawnCiv(7004);
    engine.state.worldPoints = 100;
    const target = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain')!;
    target.biome = 'desert';
    target.fertility = 0.25;
    const landNeighbor = target.neighbors
      .map((id) => engine.state.tiles[id])
      .find((t) => !t.isWater && t.biome !== 'mountain');
    if (landNeighbor) {
      landNeighbor.biome = 'tundra';
      landNeighbor.fertility = 0.3;
    }

    const res = engine.executeCreationPower('power_bless_soil', target.id);
    expect(res.ok).toBe(true);
    expect(target.fertility).toBeCloseTo(0.6, 5);
    expect(target.biome).toBe('grassland');
    expect(engine.state.worldPoints).toBe(82);
    if (landNeighbor) {
      expect(landNeighbor.fertility).toBeCloseTo(0.65, 5);
      expect(landNeighbor.biome).toBe('grassland');
    }
  });

  it('sky_rain clears active drought, lowers CO2 & temperature delta, and refreshes freshwater', () => {
    const { engine } = spawnCiv(7005);
    engine.state.worldPoints = 100;
    engine.state.activeDroughtYears = 3;
    engine.state.globalCo2 = 340;
    engine.state.globalTempDelta = 0.8;

    const spring = engine.state.tiles.find((t) => !t.isWater)!;
    spring.resource = 'freshwater';
    spring.resourceAmount = 40;

    const res = engine.executeCreationPower('power_sky_rain');
    expect(res.ok).toBe(true);
    expect(engine.state.worldPoints).toBe(72);
    expect(engine.state.activeDroughtYears).toBe(0);
    expect(engine.state.globalCo2).toBe(322);
    expect(engine.state.globalTempDelta).toBeCloseTo(0.55, 5);
    expect(spring.resourceAmount).toBe(52);
  });

  it('call_meteor requires Epoch 3, spawns a starmetal meteor crater, and respects cooldown', () => {
    const { engine, civ } = spawnCiv(7006);
    engine.state.worldPoints = 200;
    const freeLand = engine.state.tiles.find(
      (t) => !t.isWater && t.settlementId === null && t.landmark === 'none',
    )!;

    const locked = engine.executeCreationPower('power_meteor', freeLand.id);
    expect(locked.ok).toBe(false);

    civ.epoch = 3;
    const res = engine.executeCreationPower('power_meteor', freeLand.id);
    expect(res.ok).toBe(true);
    expect(freeLand.resource).toBe('starmetal');
    expect(freeLand.resourceAmount).toBe(450);
    expect(freeLand.landmark).toBe('meteor_crater');
    expect(engine.state.worldPoints).toBe(158);
    expect(engine.state.meteorSites.some((m) => m.tileId === freeLand.id)).toBe(true);
  });

  it('enforces trial cooldowns and recovers after cooldownYears', () => {
    const { engine, civ } = spawnCiv(7007);
    civ.epoch = 2;
    const droughtPower = CREATION_POWER_BY_ID.get('power_risk_drought')!;

    const first = engine.executeCreationPower('power_risk_drought');
    expect(first.ok).toBe(true);
    expect(engine.state.worldPoints).toBe(32);
    expect(engine.state.activeDroughtYears).toBe(2);
    expect(getCreationPowerCooldownRemaining(droughtPower, engine.state)).toBe(8);

    const blocked = engine.executeCreationPower('power_risk_drought');
    expect(blocked.ok).toBe(false);
    expect(blocked.message).toContain('lädt noch auf');

    // Advance 8 game years -> cooldown expires and trial can be triggered again
    engine.state.year += 8;
    expect(getCreationPowerCooldownRemaining(droughtPower, engine.state)).toBe(0);
    const second = engine.executeCreationPower('power_risk_drought');
    expect(second.ok).toBe(true);
    expect(engine.state.worldPoints).toBe(64);
  });
});

describe('Overwrite warning for water, food & destructive terrain/landmark/meteor deposits', () => {
  it('warns before a resource card replaces freshwater or a food deposit, and before terrain/landmark/meteor actions overwrite any active deposit', () => {
    const { engine } = spawnCiv(7031);
    const free = engine.state.tiles.filter((t) => !t.isWater && t.settlementId === null && t.biome !== 'mountain');
    const [a, b, c, d] = free;
    a.resource = 'freshwater';
    a.resourceAmount = 60;
    b.resource = 'berries';
    b.resourceAmount = 30;
    c.resource = 'sheep';
    c.resourceAmount = 10;
    d.resource = 'none';
    d.resourceAmount = 0;

    expect(engine.getOverwriteWarning('spawn_salt', a.id)).toMatch(/Süßwasser/);
    expect(engine.getOverwriteWarning('spawn_stone', b.id)).toMatch(/Beeren/);
    expect(engine.getOverwriteWarning('spawn_freshwater', a.id)).toBeNull(); // refill, same deposit
    expect(engine.getOverwriteWarning('spawn_salt', c.id)).toBeNull(); // wool is not food
    expect(engine.getOverwriteWarning('spawn_salt', d.id)).toBeNull(); // empty tile

    // Terrain, landmark, and meteor actions warn on ANY active deposit (water, food, or non-food like sheep)
    for (const actionId of [
      'raise_mountain',
      'create_lake',
      'raise_island',
      'create_grove',
      'create_monolith',
      'call_meteor',
    ] as const) {
      expect(engine.getOverwriteWarning(actionId, a.id)).toMatch(/Süßwasser/);
      expect(engine.getOverwriteWarning(actionId, c.id)).toMatch(/Schaf/);
      expect(engine.getOverwriteWarning(actionId, d.id)).toBeNull();
    }

    // Non-destructive actions never trigger overwrite warnings
    expect(engine.getOverwriteWarning('refresh_deposit', a.id)).toBeNull();
    expect(engine.getOverwriteWarning('bless_soil', a.id)).toBeNull();

    // The warning is advisory only: placing still works when confirmed
    engine.state.worldPoints = 100;
    expect(engine.performAction('spawn_salt', a.id).ok).toBe(true);
    expect(a.resource).toBe('salt');
  });

  it('needsOverwriteWarning pure helper handles terrain/landmark/meteor powers, resource cards, empty tiles, and safe powers', () => {
    const activeDeposit = { resource: 'iron' as const, resourceAmount: 120 };
    const foodDeposit = { resource: 'berries' as const, resourceAmount: 25 };
    const emptyTile = { resource: 'none' as const, resourceAmount: 0 };
    const depletedTile = { resource: 'iron' as const, resourceAmount: 0 };

    for (const destructive of [
      'raise_mountain',
      'create_lake',
      'raise_island',
      'create_grove',
      'create_monolith',
      'call_meteor',
    ] as const) {
      expect(needsOverwriteWarning(destructive, activeDeposit)).toBe(true);
      expect(needsOverwriteWarning(destructive, foodDeposit)).toBe(true);
      expect(needsOverwriteWarning(destructive, emptyTile)).toBe(false);
      expect(needsOverwriteWarning(destructive, depletedTile)).toBe(false);
    }

    expect(needsOverwriteWarning('refresh_deposit', activeDeposit)).toBe(false);
    expect(needsOverwriteWarning('bless_soil', activeDeposit)).toBe(false);
    expect(needsOverwriteWarning('spawn_salt', foodDeposit)).toBe(true);
    expect(needsOverwriteWarning('spawn_salt', activeDeposit)).toBe(false);
    expect(needsOverwriteWarning('spawn_salt', emptyTile)).toBe(false);
  });
});
