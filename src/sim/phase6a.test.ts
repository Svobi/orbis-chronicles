import { describe, expect, it } from 'vitest';
import { EPOCH_CARD_STYLE, createInitialDeck } from './cards';
import { foundColony, stepColoniesYearly } from './colonies';
import { EPOCH_NAMES, MAX_EPOCH } from './data/catalog';
import { MASTERY_DOMAINS } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { getLaunchFailureChance, launchMission } from './missions';
import { evaluateEpochBlockers } from './production';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { Civilization, OffworldColony, Settlement, ShipMission } from './types';

function setupCiv(seed: number, epoch: number): { engine: WorldEngine; civ: Civilization; cap: Settlement } {
  const engine = new WorldEngine({ seed, subdivisions: 3 });
  const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
  expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
  const civ = engine.state.civilizations[0];
  const cap = engine.state.settlements[0];
  civ.epoch = epoch;
  return { engine, civ, cap };
}

function stockLaunchSite(cap: Settlement): void {
  Object.assign(cap.goods, {
    rocket_fuel: 30,
    steel: 20,
    life_support: 12,
    water: 60,
    salted_food: 40,
    medicine: 6,
    wood: 200,
    stone: 200,
  });
}

/** Steps the full engine until `done()` holds (max ~3 game years). */
function stepUntil(engine: WorldEngine, done: () => boolean, maxSteps = 140): void {
  for (let i = 0; i < maxSteps && !done(); i++) engine.step(0.5);
}

function moonTiles(engine: WorldEngine) {
  return engine.state.celestialBodies.find((b) => b.id === 'moon')!.tiles;
}

describe('Phase 6A: Epoch cap, catalog & masteries', () => {
  it('raises the epoch cap to 10 with 10 epoch names, 16 masteries and epoch card styles up to Epoch 10', () => {
    expect(MAX_EPOCH).toBe(10);
    expect(EPOCH_NAMES).toHaveLength(10);
    expect(EPOCH_NAMES[6]).toBe('Interplanetar');
    expect(EPOCH_NAMES[9]).toBe('Transzendenz');
    expect(MASTERY_DOMAINS).toHaveLength(16);
    expect(MASTERY_DOMAINS.map((d) => d.id)).toEqual(expect.arrayContaining(['astro_craft', 'colony_craft']));
    for (let e = 1; e <= MAX_EPOCH; e++) expect(EPOCH_CARD_STYLE[e]).toBeDefined();
    expect(EPOCH_CARD_STYLE[10].badge).toBe('Ep. 6+');
  });
});

describe('Phase 6A: Spaceport deadlock fix (Epoch 5 → 6)', () => {
  it('lets an Epoch 5 civ with water ≥ 85 % & chips ≥ 78 % build a spaceport and advance to Epoch 6', () => {
    const { engine, civ, cap } = setupCiv(6101, 5);
    civ.mastery.water_craft = 86;
    civ.mastery.optics_craft = 80;
    cap.goods.wood = 260;
    cap.goods.stone = 260;
    cap.stockpile.wood = 260;
    cap.stockpile.stone = 260;
    cap.housingCapacity = 40;

    stepUntil(engine, () => cap.buildings.includes('spaceport'), 260);
    expect(cap.buildings).toContain('spaceport');
    expect(evaluateEpochBlockers(engine.state, civ)).toEqual([]);

    civ.epochProgress = 100;
    const year = engine.state.year;
    stepUntil(engine, () => engine.state.year > year, 80);
    expect(civ.epoch).toBe(6);
  });

  it('still blocks the spaceport for Epoch 5 civs without the masteries', () => {
    const { engine, civ, cap } = setupCiv(6102, 5);
    civ.mastery.water_craft = 40;
    civ.mastery.optics_craft = 40;
    cap.goods.wood = 260;
    cap.goods.stone = 260;
    cap.housingCapacity = 40;
    for (let i = 0; i < 120; i++) engine.step(0.5);
    expect(cap.buildings).not.toContain('spaceport');
    expect(evaluateEpochBlockers(engine.state, civ).some((b) => b.startsWith('Raumhafen'))).toBe(true);
  });
});

describe('Phase 6A: Rockets, lunar colonies & freighters', () => {
  it('launches an expedition, founds a lunar colony, extracts He-3 & Mond-Titan and freights He-3 home', () => {
    const { engine, civ, cap } = setupCiv(6103, 6);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 30; // no launch-failure risk
    stockLaunchSite(cap);
    const hooks = engine.createSpaceHooks();

    const expedition = launchMission(engine.state, civ, cap, 'expedition', new SeededRng(1), hooks)!;
    expect(expedition.status).toBe('en_route');
    expect(expedition.fromBodyId).toBe('home');
    expect(expedition.toBodyId).toBe('moon');
    const travel = expedition.arrivalYear - expedition.launchYear;
    expect(travel).toBeGreaterThanOrEqual(0.2);
    expect(travel).toBeLessThanOrEqual(0.4);

    stepUntil(engine, () => expedition.status === 'arrived');
    expect(expedition.status).toBe('arrived');
    expect(engine.state.colonies).toHaveLength(1);
    const colony = engine.state.colonies[0];
    expect(colony.civId).toBe(civ.id);
    expect(colony.bodyId).toBe('moon');
    expect(colony.tier).toBe('outpost');
    expect(colony.buildings).toContain('landing_pad');

    // The colony was placed on/near a lunar deposit
    const tiles = moonTiles(engine);
    const home = tiles[colony.tileId];
    const nearby = [home, ...home.neighbors.map((n) => tiles[n])];
    expect(nearby.some((t) => t.resource === 'helium3' || t.resource === 'lunar_titanium')).toBe(true);

    // Guarantee both deposits next to the colony, then run the abstract yearly colony sim
    home.resource = 'helium3';
    home.resourceAmount = 80;
    const tiNeighbor = tiles[home.neighbors[0]];
    tiNeighbor.resource = 'lunar_titanium';
    tiNeighbor.resourceAmount = 70;
    Object.assign(colony.goods, { water: 40, salted_food: 30, life_support: 10 });
    const rng = new SeededRng(7);
    for (let y = 0; y < 3; y++) stepColoniesYearly(engine.state, rng, hooks);
    expect(colony.he3Harvested).toBeGreaterThan(0);
    expect(colony.titaniumHarvested).toBeGreaterThan(0);
    expect(home.resourceAmount).toBeLessThan(80); // real exhaustion
    expect(tiNeighbor.resourceAmount).toBeLessThan(70);
    expect(colony.buildings).toContain('he3_extractor');
    expect(civ.mastery.colony_craft).toBeGreaterThan(0);

    // Supply freighter flies out, reloads He-3 and returns it to the home capital
    colony.goods.helium3 = Math.max(6, colony.goods.helium3 ?? 0);
    stockLaunchSite(cap);
    const he3HomeBefore = cap.goods.helium3 ?? 0;
    const freighter = launchMission(engine.state, civ, cap, 'freighter', new SeededRng(2), hooks, colony)!;
    expect(freighter.status).toBe('en_route');
    stepUntil(engine, () => freighter.status === 'arrived');
    const returnTrip = engine.state.missions.find((m) => m.toBodyId === 'home' && m.targetColonyId === colony.id) as ShipMission;
    expect(returnTrip).toBeDefined();
    expect(returnTrip.cargo.helium3).toBeGreaterThan(0);
    stepUntil(engine, () => returnTrip.status === 'arrived');
    expect(returnTrip.status).toBe('arrived');
    expect(cap.goods.helium3 ?? 0).toBeGreaterThan(he3HomeBefore);
    expect(colony.he3ShippedHome).toBeGreaterThan(0);
  });

  it('lets the autonomous space AI launch the first expedition by itself', () => {
    const { engine, civ, cap } = setupCiv(6104, 6);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 40;
    stockLaunchSite(cap);
    engine.stepSpaceYearly();
    const mission = engine.state.missions.find((m) => m.civId === civ.id);
    expect(mission).toBeDefined();
    expect(mission!.kind).toBe('expedition');
  });

  it('early astro_craft (0 %) launches carry failure risk — and failures still teach Raumfahrt', () => {
    const { engine, civ, cap } = setupCiv(6105, 6);
    cap.buildings.push('spaceport');
    const hooks = engine.createSpaceHooks();
    civ.mastery.astro_craft = 0;
    expect(getLaunchFailureChance(civ)).toBeCloseTo(0.18, 5);

    let failed: ShipMission | null = null;
    let skillAfterFailure = 0;
    for (let i = 0; i < 120 && !failed; i++) {
      civ.mastery.astro_craft = 0;
      stockLaunchSite(cap);
      const m = launchMission(engine.state, civ, cap, 'expedition', new SeededRng(1000 + i), hooks)!;
      if (m.status === 'failed') {
        failed = m;
        skillAfterFailure = civ.mastery.astro_craft;
      }
    }
    expect(failed).not.toBeNull();
    expect(skillAfterFailure).toBeGreaterThan(0);
    expect(civ.failedProductions).toBeGreaterThan(0);
    expect(engine.state.chronicle.some((e) => e.text.includes('Fehlstart'))).toBe(true);

    civ.mastery.astro_craft = 25;
    expect(getLaunchFailureChance(civ)).toBe(0);
  });
});

describe('Phase 6A: Lunar Observatory & Epoch 6 → 7 gate', () => {
  it('scans with the Lunar Observatory, discovers Ares-IV and clears the Epoch 7 blockers', () => {
    const { engine, civ, cap } = setupCiv(6106, 6);
    cap.buildings.push('spaceport');
    civ.mastery.optics_craft = 80;
    civ.mastery.colony_craft = 30;
    civ.mastery.astro_craft = 40;
    const hooks = engine.createSpaceHooks();

    const blockersBefore = evaluateEpochBlockers(engine.state, civ);
    expect(blockersBefore).toContain('Mond-Kolonie gründen');
    expect(blockersBefore).toContain('Ares-IV per Mond-Observatorium entdecken');

    const seedMission = { name: 'Testflug', crew: 8, cargo: {} } as unknown as ShipMission;
    const colony = foundColony(engine.state, civ, 'moon', seedMission, hooks) as OffworldColony;
    expect(colony).not.toBeNull();
    colony.tier = 'dome';
    colony.buildings.push('he3_extractor', 'pressure_dome');
    Object.assign(colony.goods, { lunar_titanium: 6, lenses: 2, water: 200, salted_food: 200, life_support: 60 });
    colony.he3Harvested = 12;

    const ares = engine.state.celestialBodies.find((b) => b.id === 'ares_exo')!;
    expect(ares.discovered).toBe(false);
    expect(ares.scanProgress).toBe(0);

    const rng = new SeededRng(11);
    stepColoniesYearly(engine.state, rng, hooks);
    expect(colony.tier).toBe('base');
    expect(colony.buildings).toContain('lunar_observatory');
    expect(ares.scanProgress).toBeGreaterThan(0);

    for (let y = 0; y < 40 && !ares.discovered; y++) stepColoniesYearly(engine.state, rng, hooks);
    expect(ares.discovered).toBe(true);
    expect(ares.scanProgress).toBe(100);
    expect(ares.tiles.length).toBeGreaterThan(0);
    expect(engine.state.chronicle.some((e) => e.text.includes('Ares-IV'))).toBe(true);

    expect(evaluateEpochBlockers(engine.state, civ)).toEqual([]);
    civ.epoch = 7;
    expect(evaluateEpochBlockers(engine.state, civ).length).toBeGreaterThan(0); // Phase 6B gate
  });
});

describe('Phase 6A: Space Fate Cards (targetScope)', () => {
  it('plays offworld cards only on the Moon and keeps home cards on the home planet', () => {
    const { engine } = setupCiv(6107, 6);
    engine.state.worldPoints = 500;
    const homeTile = engine.state.tiles.find((t) => !t.isWater)!;
    expect(engine.performAction('spawn_helium3', homeTile.id).ok).toBe(false);

    expect(engine.setActiveBody('moon').ok).toBe(true);
    const free = moonTiles(engine).find((t) => t.resource === 'none')!;
    const res = engine.performAction('spawn_helium3', free.id);
    expect(res.ok).toBe(true);
    expect(free.resource).toBe('helium3');
    expect(free.resourceAmount).toBeGreaterThanOrEqual(60);
    expect(engine.performAction('spawn_freshwater', free.id).ok).toBe(false);
    // Supply capsule needs a colony nearby
    expect(engine.performAction('supply_capsule', free.id).ok).toBe(false);
  });
});

describe('Phase 6A: Save/Load migration', () => {
  it('preserves colonies & missions and migrates legacy v1 saves with defaults', () => {
    const { engine, civ, cap } = setupCiv(6108, 6);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 30;
    stockLaunchSite(cap);
    const hooks = engine.createSpaceHooks();
    const m = launchMission(engine.state, civ, cap, 'expedition', new SeededRng(3), hooks)!;
    stepUntil(engine, () => m.status === 'arrived');
    expect(engine.state.colonies.length).toBe(1);

    const json = serializeSaveFile(engine.state, createInitialDeck(new SeededRng(1)));
    expect(JSON.parse(json).version).toBe(3);
    const restored = deserializeSaveFile(json).world;
    expect(restored.colonies).toEqual(engine.state.colonies);
    expect(restored.missions).toEqual(engine.state.missions);
    expect(restored.civilizations[0].mastery.astro_craft).toBe(civ.mastery.astro_craft);

    const reloaded = new WorldEngine({ seed: 1, subdivisions: 3 });
    reloaded.loadState(restored);
    const nextId = reloaded.createSpaceHooks().nextId();
    expect(nextId).toBeGreaterThan(Math.max(...restored.missions.map((x) => x.id), ...restored.colonies.map((x) => x.id)));

    // Legacy v1 save without any Phase 6A fields
    const legacy = JSON.parse(json);
    legacy.version = 1;
    delete legacy.world.colonies;
    delete legacy.world.missions;
    for (const c of legacy.world.civilizations) {
      delete c.mastery.astro_craft;
      delete c.mastery.colony_craft;
    }
    for (const b of legacy.world.celestialBodies) {
      delete b.scanProgress;
      delete b.orbit;
    }
    const migrated = deserializeSaveFile(JSON.stringify(legacy)).world;
    expect(migrated.colonies).toEqual([]);
    expect(migrated.missions).toEqual([]);
    expect(migrated.civilizations[0].mastery.astro_craft).toBe(0);
    expect(migrated.civilizations[0].mastery.colony_craft).toBe(0);
    expect(migrated.civilizations[0].mastery.water_craft).toBe(civ.mastery.water_craft);
    const ares = migrated.celestialBodies.find((b) => b.id === 'ares_exo')!;
    expect(ares.scanProgress).toBe(0);
    expect(ares.orbit.radiusAU).toBeGreaterThan(1);
    expect(migrated.celestialBodies.find((b) => b.id === 'moon')!.scanProgress).toBe(100);
  });
});
