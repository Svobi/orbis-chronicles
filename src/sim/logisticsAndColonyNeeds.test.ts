import { describe, expect, it } from 'vitest';
import { createInitialDeck } from './cards';
import { foundColony, stepColoniesYearly } from './colonies';
import { getGood, getTotalFood } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { getYearFraction, launchColonySupplyFreighter, stepMissionsYearly } from './missions';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { isColonyNeedy, stepSpaceAIYearly } from './spaceAI';
import { Civilization, OffworldColony, Settlement, ShipMission } from './types';

function setupCivWithTwoCities(seed: number): {
  engine: WorldEngine;
  civ: Civilization;
  donor: Settlement;
  needy: Settlement;
} {
  const engine = new WorldEngine({ seed, subdivisions: 3 });
  const lands = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
  const startTile = lands[0];
  expect(engine.performAction('spawn_civ', startTile.id).ok).toBe(true);
  const civ = engine.state.civilizations[0];
  const donor = engine.state.settlements[0];

  // Find a nearby land tile 2-3 hops away for the sister settlement
  const secondTile =
    lands.find(
      (t) =>
        t.id !== donor.tileId &&
        !startTile.neighbors.includes(t.id) &&
        t.neighbors.some((n) => startTile.neighbors.includes(n)),
    ) ?? lands[Math.min(5, lands.length - 1)];

  const needy: Settlement = {
    id: 9001,
    name: 'Neustadt',
    civId: civ.id,
    tileId: secondTile.id,
    districtTileIds: [],
    foundedYear: engine.state.year,
    isCapital: false,
    level: 1,
    buildings: ['campfire', 'hut'],
    stockpile: { food: 0, wood: 0, stone: 0, metal: 0, knowledge: 0 },
    goods: {},
    construction: null,
    shortages: [],
    lastSpoiledFood: 0,
    coolingActive: false,
    tradeLog: [],
    logisticsLog: [],
    housingCapacity: 10,
    happiness: 65,
    happinessFactors: [],
    chronicle: [],
  };
  secondTile.settlementId = needy.id;
  secondTile.ownerCivId = civ.id;
  engine.state.settlements.push(needy);

  // Move two non-guard/non-healer citizens to the needy settlement
  const movers = engine.state.citizens
    .filter((c) => c.settlementId === donor.id)
    .slice(0, 2);
  for (const m of movers) {
    m.settlementId = needy.id;
    m.role = 'trader';
    m.state = 'idle';
    m.targetTileId = null;
    m.workTimer = 0;
    m.carrying = null;
    m.tileId = needy.tileId;
    m.pos = { ...secondTile.center };
  }
  // Keep 4 citizens in donor city
  for (const c of engine.state.citizens.filter((x) => x.settlementId === donor.id)) {
    c.state = 'idle';
    c.workTimer = 0.5;
  }

  return { engine, civ, donor, needy };
}

function seedColony(engine: WorldEngine, civ: Civilization, bodyId: string, crew = 6): OffworldColony {
  const seedMission = { name: 'Versorgungstest', crew, cargo: {} } as unknown as ShipMission;
  const colony = foundColony(engine.state, civ, bodyId, seedMission, engine.createSpaceHooks());
  expect(colony).not.toBeNull();
  return colony as OffworldColony;
}

describe('Paket B Part 1: Planetary City-to-City Logistics', () => {
  it('dispatches a logistics carrier from a water/food-starved city to a surplus sister city, deducts from donor, delivers, and logs both sides', () => {
    const { engine, donor, needy } = setupCivWithTwoCities(8101);
    const donorPop = engine.state.citizens.filter((c) => c.settlementId === donor.id).length;
    donor.goods = { water: 60, salted_food: 50, wood: 40 };
    needy.goods = { water: 0, salted_food: 0, wood: 10 };

    // Step until a carrier enters logistics state
    let carrierId: number | null = null;
    for (let i = 0; i < 20; i++) {
      engine.step(0.25);
      const found = engine.state.citizens.find(
        (c) => c.state === 'logistics' && c.logisticsOrder?.toSettlementId === needy.id,
      );
      if (found) {
        carrierId = found.id;
        break;
      }
    }
    expect(carrierId).not.toBeNull();

    // Keep stepping until delivery completes and logisticsLog is populated
    let delivered = false;
    const waterBeforeDonor = getGood(donor.goods, 'water');
    for (let i = 0; i < 300; i++) {
      // Top up carrier needs so they don't die during test walk
      const carrier = engine.state.citizens.find((c) => c.id === carrierId);
      if (carrier) {
        carrier.needs.thirst = 90;
        carrier.needs.food = 90;
        carrier.needs.health = 90;
        carrier.needs.energy = 90;
      }
      engine.step(0.5);
      if ((needy.logisticsLog?.length ?? 0) > 0) {
        delivered = true;
        break;
      }
    }

    expect(delivered).toBe(true);
    expect(getGood(needy.goods, 'water')).toBeGreaterThan(0);
    expect(getGood(donor.goods, 'water')).toBeLessThan(waterBeforeDonor);
    // Donor safety reserve respected (>= donorPop * 1.5 + 4)
    expect(getGood(donor.goods, 'water')).toBeGreaterThanOrEqual(donorPop * 1.5 + 4);
    expect(donor.logisticsLog?.[0]).toMatchObject({ direction: 'out', otherSettlementName: needy.name, good: 'water' });
    expect(needy.logisticsLog?.[0]).toMatchObject({ direction: 'in', otherSettlementName: donor.name, good: 'water' });
  });

  it('protects donor sister cities without healthy surplus from being drained below reserve', () => {
    const { engine, donor, needy } = setupCivWithTwoCities(8102);
    const donorPop = engine.state.citizens.filter((c) => c.settlementId === donor.id).length;
    const tightReserve = donorPop * 1.5 + 4;
    // Just at reserve (less than reserve + 3) — must NOT dispatch or deduct
    donor.goods = { water: tightReserve, salted_food: tightReserve, wood: 6 };
    needy.goods = {};

    for (let i = 0; i < 25; i++) {
      engine.step(0.25);
    }

    const activeLogistics = engine.state.citizens.filter((c) => c.state === 'logistics');
    expect(activeLogistics).toHaveLength(0);
    expect(getGood(donor.goods, 'water')).toBeGreaterThanOrEqual(tightReserve);
    expect(donor.logisticsLog ?? []).toHaveLength(0);
  });
});

describe('Paket B Part 2: Interplanetary Colony 5 Needs & Hydroponics', () => {
  it('initializes all 5 needs in foundColony and drops water, food & health on an unsupplied Moon colony with mortality', () => {
    const engine = new WorldEngine({ seed: 8103, subdivisions: 3 });
    const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain')!;
    engine.performAction('spawn_civ', land.id);
    const civ = engine.state.civilizations[0];
    civ.epoch = 6;

    const colony = seedColony(engine, civ, 'moon', 6);
    expect(colony.needs).toEqual({
      water: 80,
      food: 80,
      lifeSupport: 75,
      health: 85,
      morale: 75,
    });

    // Strip all supplies and remove adjacent lunar deposits (helium3 yields water_ice by-products)
    colony.goods = {};
    const moon = engine.state.celestialBodies.find((b) => b.id === 'moon')!;
    const cTile = moon.tiles[colony.tileId];
    for (const tid of [cTile.id, ...cTile.neighbors]) {
      moon.tiles[tid].resourceAmount = 0;
    }
    const hooks = engine.createSpaceHooks();
    const rng = new SeededRng(42);
    for (let y = 0; y < 5 && engine.state.colonies.includes(colony); y++) {
      stepColoniesYearly(engine.state, rng, hooks);
    }

    expect(colony.needs!.water).toBeLessThan(20);
    expect(colony.needs!.food).toBeLessThan(20);
    expect(colony.needs!.health).toBeLessThan(40);
    expect(colony.shortages).toContain('💧 Wasser knapp');
    expect(colony.shortages).toContain('🍞 Rationen knapp');
    expect(colony.population).toBeLessThan(6);
  });

  it('produces dome food from hydroponics (colony_craft >= 55) ONLY when water is available', () => {
    const engine = new WorldEngine({ seed: 8104, subdivisions: 3 });
    const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain')!;
    engine.performAction('spawn_civ', land.id);
    const civ = engine.state.civilizations[0];
    civ.epoch = 7;
    civ.mastery.colony_craft = 65;

    const hooks = engine.createSpaceHooks();
    const rng = new SeededRng(9);

    // 1. Dry colony: hydroponics must NOT produce food
    const dryColony = seedColony(engine, civ, 'moon', 4);
    dryColony.goods = { water: 0, life_support: 10, medicine: 4 };
    stepColoniesYearly(engine.state, rng, hooks);
    expect(dryColony.hydroponicsActive).toBe(false);
    expect(getTotalFood(dryColony.goods)).toBe(0);

    // 2. Watered colony: hydroponics IS active and produces dome food
    const wetColony = seedColony(engine, civ, 'moon', 4);
    wetColony.goods = { water: 30, life_support: 10, medicine: 4 };
    stepColoniesYearly(engine.state, rng, hooks);
    expect(wetColony.hydroponicsActive).toBe(true);
    expect(getTotalFood(wetColony.goods)).toBeGreaterThan(0);
  });
});

describe('Paket B Part 2b: Interplanetary Supply Freighters & Spaceport Provisioning', () => {
  it('detects a needy colony, pulls surplus rations/water/medicine from sister home settlements, launches freighter, and restores needs on arrival', () => {
    const { engine, civ, donor: site, needy: sister } = setupCivWithTwoCities(8105);
    civ.epoch = 7;
    civ.mastery.astro_craft = 60;
    site.buildings.push('spaceport');

    // Spaceport has rocket fuel & life support, but zero water/food/medicine — sister city has surplus!
    site.goods = { rocket_fuel: 20, life_support: 12, steel: 10 };
    sister.goods = { water: 80, salted_food: 60, medicine: 10 };
    const sisterPop = engine.state.citizens.filter((c) => c.settlementId === sister.id).length;

    const colony = seedColony(engine, civ, 'moon', 6);
    colony.goods = { helium3: 4 };
    colony.needs = { water: 20, food: 25, lifeSupport: 30, health: 35, morale: 30 };
    expect(isColonyNeedy(colony)).toBe(true);

    const hooks = engine.createSpaceHooks();
    stepSpaceAIYearly(engine.state, new SeededRng(11), hooks);

    // Sister city provisioned the spaceport while respecting its own reserve
    expect(getGood(sister.goods, 'water')).toBeGreaterThanOrEqual(sisterPop * 1.5 + 4);
    expect(getGood(sister.goods, 'salted_food')).toBeGreaterThanOrEqual(sisterPop * 1.5 + 4);

    const freighter = engine.state.missions.find(
      (m) => m.status === 'en_route' && m.kind === 'freighter' && m.targetColonyId === colony.id,
    )!;
    expect(freighter).toBeDefined();
    expect(freighter.cargo.water ?? 0).toBeGreaterThan(0);
    expect(freighter.cargo.salted_food ?? 0).toBeGreaterThan(0);
    expect(freighter.cargo.medicine ?? 0).toBeGreaterThan(0);

    // Arrival restores stocks & colony needs
    freighter.arrivalYear = getYearFraction(engine.state);
    stepMissionsYearly(engine.state, hooks);
    expect(freighter.status).toBe('arrived');
    expect(getGood(colony.goods, 'water')).toBeGreaterThan(0);
    expect(getTotalFood(colony.goods)).toBeGreaterThan(0);
    expect(getGood(colony.goods, 'medicine')).toBeGreaterThan(0);
    expect(colony.needs.water).toBeGreaterThan(20);
    expect(colony.needs.food).toBeGreaterThan(25);
    expect(colony.needs.health).toBeGreaterThan(35);
  });

  it('ships water via inter-colony ice freighter from Kryos-II to a dry Moon colony without draining Kryos-II below reserve', () => {
    const engine = new WorldEngine({ seed: 8106, subdivisions: 3 });
    const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain')!;
    engine.performAction('spawn_civ', land.id);
    const civ = engine.state.civilizations[0];
    civ.epoch = 7;
    civ.mastery.astro_craft = 60;
    engine.discoverBody('kryos_ii');

    const hooks = engine.createSpaceHooks();
    const moonColony = seedColony(engine, civ, 'moon', 6);
    moonColony.goods = { salted_food: 30, life_support: 15 };
    moonColony.needs = { water: 15, food: 80, lifeSupport: 80, health: 75, morale: 75 };

    const kryosColony = seedColony(engine, civ, 'kryos_ii', 4); // water reserve = 6
    kryosColony.goods = { water: 4, water_ice: 15, salted_food: 30, life_support: 15 };

    const freighter = launchColonySupplyFreighter(engine.state, civ, kryosColony, moonColony, hooks)!;
    expect(freighter).not.toBeNull();
    expect(freighter.cargo.water ?? 0).toBeGreaterThanOrEqual(6);
    expect(getGood(kryosColony.goods, 'water') + getGood(kryosColony.goods, 'water_ice') * 2).toBeGreaterThanOrEqual(
      Math.ceil(kryosColony.population * 1.5),
    );

    freighter.arrivalYear = getYearFraction(engine.state);
    stepMissionsYearly(engine.state, hooks);
    expect(getGood(moonColony.goods, 'water')).toBe(freighter.cargo.water);
    expect(moonColony.needs.water).toBeGreaterThan(15);
  });
});

describe('Paket B Part 4: Save/Load & Migration', () => {
  it('round-trips colony.needs & settlement.logisticsLog and migrates legacy saves without colony.needs', () => {
    const { engine, civ, donor, needy } = setupCivWithTwoCities(8107);
    donor.logisticsLog = [{ year: 5, direction: 'out', otherSettlementName: needy.name, good: 'water', amount: 8 }];
    needy.logisticsLog = [{ year: 5, direction: 'in', otherSettlementName: donor.name, good: 'water', amount: 8 }];

    const colony = seedColony(engine, civ, 'moon', 5);
    colony.needs = { water: 42, food: 63, lifeSupport: 71, health: 58, morale: 66 };

    const json = serializeSaveFile(engine.state, createInitialDeck(new SeededRng(1)));
    const restored = deserializeSaveFile(json).world;

    expect(restored.colonies[0].needs).toEqual({ water: 42, food: 63, lifeSupport: 71, health: 58, morale: 66 });
    expect(restored.settlements.find((s) => s.id === donor.id)?.logisticsLog).toEqual(donor.logisticsLog);
    expect(restored.settlements.find((s) => s.id === needy.id)?.logisticsLog).toEqual(needy.logisticsLog);

    // Simulate a legacy save lacking colony.needs and settlement.logisticsLog
    const legacy = JSON.parse(json);
    delete legacy.world.colonies[0].needs;
    for (const s of legacy.world.settlements) delete s.logisticsLog;
    const migrated = deserializeSaveFile(JSON.stringify(legacy)).world;

    expect(migrated.colonies[0].needs).toBeDefined();
    expect(migrated.colonies[0].needs!.lifeSupport).toBe(colony.lifeSupport);
    expect(migrated.colonies[0].needs!.morale).toBe(colony.morale);
    expect(migrated.settlements[0].logisticsLog).toEqual([]);
  });
});
