import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRODUCTION_RECIPES, getGood } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { ProductionHooks, pickNextBuilding, stepSettlementProductionYearly } from './production';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { Civilization, ResourceType, Settlement } from './types';

const noopHooks: ProductionHooks = { onTicker: () => {}, onWorldPoints: () => {}, onSoundCue: () => {} };

function setupCiv(seed: number): { engine: WorldEngine; civ: Civilization; cap: Settlement } {
  const engine = new WorldEngine({ seed, subdivisions: 3 });
  const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
  expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
  return { engine, civ: engine.state.civilizations[0], cap: engine.state.settlements[0] };
}

function stepUntil(engine: WorldEngine, done: () => boolean, maxSteps = 260): void {
  for (let i = 0; i < maxSteps && !done(); i++) engine.step(0.5);
}

/** Puts one citizen on a fresh herd tile, mid-harvest, and runs a tiny engine step. */
function harvestAnimal(engine: WorldEngine, civ: Civilization, resource: ResourceType): void {
  const tile = engine.state.tiles.find((t) => !t.isWater && t.settlementId === null && t.ownerCivId === null)!;
  tile.resource = resource;
  tile.resourceAmount = 60;
  const citizen = engine.state.citizens.find((c) => c.civId === civ.id)!;
  citizen.tileId = tile.id;
  citizen.pos = { ...tile.center };
  citizen.targetTileId = null;
  citizen.carrying = null;
  citizen.state = 'gather';
  citizen.workTimer = 0.0001;
  citizen.needs.energy = 100;
  engine.step(0.05);
}

function totalTileResources(engine: WorldEngine): number {
  return engine.state.tiles.reduce((sum, t) => sum + t.resourceAmount, 0);
}

describe('Breeding: domestication on harvest', () => {
  it('starts with no tamed species and survives old saves without the field', () => {
    const { engine, civ, cap } = setupCiv(7001);
    expect(civ.domesticatedSpecies).toEqual([]);
    const raw = JSON.parse(serializeSaveFile(engine.state, { cards: [] } as never));
    delete raw.world.civilizations[0].domesticatedSpecies;
    const { world } = deserializeSaveFile(JSON.stringify(raw));
    expect(world.civilizations[0].domesticatedSpecies).toEqual([]);
    expect(cap).toBeDefined();
  });

  it('records cattle and bees once when their herds/hives are harvested', () => {
    const { engine, civ } = setupCiv(7002);
    harvestAnimal(engine, civ, 'cattle');
    expect(civ.domesticatedSpecies).toEqual(['cattle']);
    harvestAnimal(engine, civ, 'bees');
    harvestAnimal(engine, civ, 'cattle');
    expect(civ.domesticatedSpecies).toEqual(['cattle', 'bees']);
    expect(engine.state.chronicle.some((m) => m.text.includes('zähmt erstmals Rinder'))).toBe(true);
  });
});

describe('Breeding: autonomous construction', () => {
  it('builds pasture, apiary and forestry once species & mastery allow it', () => {
    const { engine, civ, cap } = setupCiv(7003);
    civ.domesticatedSpecies = ['cattle', 'bees'];
    civ.mastery.husbandry_craft = 20;
    civ.mastery.wood_craft = 20;
    cap.buildings.push('farm', 'lumber_camp');
    cap.housingCapacity = 60;
    // Multi-hex city: enough Bauplatz (20 per hex) for the breeding buildings
    cap.districtTileIds = engine.state.tiles[cap.tileId].neighbors.slice(0, 2);
    const restock = () => {
      cap.goods.wood = 300;
      cap.goods.stone = 300;
      cap.housingCapacity = 60;
    };
    stepUntil(engine, () => {
      restock();
      return ['pasture', 'apiary', 'forestry'].every((b) => cap.buildings.includes(b as never));
    }, 600);
    expect(cap.buildings).toEqual(expect.arrayContaining(['pasture', 'apiary', 'forestry']));
  });

  it('does not build pasture/apiary without tamed species', () => {
    const { engine, civ, cap } = setupCiv(7004);
    civ.mastery.husbandry_craft = 40;
    cap.buildings.push('farm', 'lumber_camp');
    stepUntil(engine, () => {
      cap.goods.wood = 300;
      cap.goods.stone = 300;
      cap.housingCapacity = 60;
      return false;
    }, 120);
    expect(cap.buildings).not.toContain('pasture');
    expect(cap.buildings).not.toContain('apiary');
  });
});

describe('Breeding: sustainable yearly production', () => {
  // Isolate the new buildings from refining recipes that would consume milk/wool/wood in the same year
  const savedRecipes = [...PRODUCTION_RECIPES];
  beforeAll(() => {
    PRODUCTION_RECIPES.length = 0;
  });
  afterAll(() => {
    PRODUCTION_RECIPES.push(...savedRecipes);
  });

  it('pasture yields milk/leather/wool/dung without depleting tiles, and slows down without water', () => {
    const { engine, civ, cap } = setupCiv(7005);
    civ.domesticatedSpecies = ['cattle', 'sheep'];
    civ.mastery.husbandry_craft = 30;
    cap.buildings = ['pasture'];
    cap.goods = { water: 50, food: 10 } as typeof cap.goods;
    const before = totalTileResources(engine);
    stepSettlementProductionYearly(engine.state, new SeededRng(1), noopHooks);
    expect(totalTileResources(engine)).toBe(before);
    for (const g of ['milk', 'leather', 'wool', 'dung'] as const) expect(getGood(cap.goods, g)).toBeGreaterThan(0);
    const wetLeather = getGood(cap.goods, 'leather');
    expect(cap.shortages).not.toContain('💧 Viehzucht braucht Wasser!');

    cap.goods = { water: 0, food: 10 } as typeof cap.goods;
    stepSettlementProductionYearly(engine.state, new SeededRng(1), noopHooks);
    expect(getGood(cap.goods, 'leather')).toBeLessThan(wetLeather);
    expect(cap.shortages).toContain('💧 Viehzucht braucht Wasser!');
  });

  it('apiary yields non-spoiling honey & wax and boosts farm harvest', () => {
    const { engine, civ, cap } = setupCiv(7006);
    civ.mastery.food_craft = 30;
    engine.state.activeDroughtYears = 0;

    cap.buildings = ['farm'];
    cap.goods = {} as typeof cap.goods;
    stepSettlementProductionYearly(engine.state, new SeededRng(2), noopHooks);
    const plainFood = getGood(cap.goods, 'food');

    cap.buildings = ['farm', 'apiary'];
    cap.goods = {} as typeof cap.goods;
    stepSettlementProductionYearly(engine.state, new SeededRng(2), noopHooks);
    expect(getGood(cap.goods, 'food')).toBeGreaterThan(plainFood);
    const honey = getGood(cap.goods, 'honey');
    expect(honey).toBeGreaterThanOrEqual(2);
    expect(getGood(cap.goods, 'wax')).toBeGreaterThanOrEqual(1); // one wax may be burnt as lighting

    cap.buildings = [];
    stepSettlementProductionYearly(engine.state, new SeededRng(3), noopHooks);
    expect(getGood(cap.goods, 'honey')).toBe(honey);
  });

  it('forestry yields wood and reforests an empty neighbor land tile', () => {
    const { engine, civ, cap } = setupCiv(7007);
    civ.mastery.wood_craft = 30;
    cap.buildings = ['forestry'];
    const sTile = engine.state.tiles[cap.tileId];
    for (const id of sTile.neighbors) {
      const t = engine.state.tiles[id];
      t.isWater = false;
      t.resource = 'none';
      t.resourceAmount = 0;
      t.landmark = 'none';
      t.settlementId = null;
      t.fertility = 0.6;
      t.ownerCivId = civ.id;
    }
    const rng = new SeededRng(4);
    let woodSeen = false;
    for (let y = 0; y < 40; y++) {
      cap.goods = { water: 20 } as typeof cap.goods;
      stepSettlementProductionYearly(engine.state, rng, noopHooks);
      if (getGood(cap.goods, 'wood') > 0) woodSeen = true;
    }
    expect(woodSeen).toBe(true);
    const forested = sTile.neighbors.map((id) => engine.state.tiles[id]).filter((t) => t.resource === 'forest');
    expect(forested.length).toBeGreaterThan(0);
    expect(forested[0].resourceAmount).toBe(36);
    expect(forested[0].biome).toBe('forest');
  });

  it('scales pasture, farm, apiary & forestry yields strongly with workers, epoch & tools and unlocks dynamic city building caps', () => {
    // 1. Small Epoch 1 village (1 herder, 1 farmer, 1 lumberjack, no tools)
    const small = setupCiv(7008);
    small.civ.epoch = 1;
    small.civ.domesticatedSpecies = ['cattle', 'sheep', 'bees'];
    small.civ.mastery.husbandry_craft = 30;
    small.civ.mastery.food_craft = 30;
    small.civ.mastery.wood_craft = 30;
    small.civ.mastery.water_craft = 30;
    small.cap.buildings = ['pasture', 'farm', 'apiary', 'forestry'];
    small.cap.goods = { water: 80, food: 20 } as typeof small.cap.goods;
    const baseTemplate = small.engine.state.citizens[0];
    small.engine.state.citizens = [
      { ...baseTemplate, id: 101, settlementId: small.cap.id, civId: small.civ.id, role: 'herder' },
      { ...baseTemplate, id: 102, settlementId: small.cap.id, civId: small.civ.id, role: 'farmer' },
      { ...baseTemplate, id: 103, settlementId: small.cap.id, civId: small.civ.id, role: 'lumberjack' },
    ];
    stepSettlementProductionYearly(small.engine.state, new SeededRng(5), noopHooks);
    const smallMeat = getGood(small.cap.goods, 'meat');
    const smallMilk = getGood(small.cap.goods, 'milk');
    const smallWool = getGood(small.cap.goods, 'wool');
    const smallFood = getGood(small.cap.goods, 'food');
    const smallWood = getGood(small.cap.goods, 'wood');
    const smallHoney = getGood(small.cap.goods, 'honey');

    // 2. Large Epoch 5 city (10 herders, 10 farmers, 10 lumberjacks, tools & steel)
    const large = setupCiv(7008);
    large.civ.epoch = 5;
    large.civ.domesticatedSpecies = ['cattle', 'sheep', 'bees'];
    large.civ.mastery.husbandry_craft = 70;
    large.civ.mastery.food_craft = 70;
    large.civ.mastery.wood_craft = 70;
    large.civ.mastery.water_craft = 50;
    large.cap.buildings = ['pasture', 'farm', 'apiary', 'forestry'];
    large.cap.goods = { water: 200, food: 20, tools: 10, steel: 5 } as typeof large.cap.goods;
    const largeCitizens = [];
    let nextId = 200;
    for (let i = 0; i < 10; i++) {
      largeCitizens.push({ ...baseTemplate, id: nextId++, settlementId: large.cap.id, civId: large.civ.id, role: 'herder' as const });
      largeCitizens.push({ ...baseTemplate, id: nextId++, settlementId: large.cap.id, civId: large.civ.id, role: 'farmer' as const });
      largeCitizens.push({ ...baseTemplate, id: nextId++, settlementId: large.cap.id, civId: large.civ.id, role: 'lumberjack' as const });
    }
    large.engine.state.citizens = largeCitizens;
    stepSettlementProductionYearly(large.engine.state, new SeededRng(5), noopHooks);
    const largeMeat = getGood(large.cap.goods, 'meat');
    const largeMilk = getGood(large.cap.goods, 'milk');
    const largeWool = getGood(large.cap.goods, 'wool');
    const largeFood = getGood(large.cap.goods, 'food');
    const largeWood = getGood(large.cap.goods, 'wood');
    const largeHoney = getGood(large.cap.goods, 'honey');

    expect(smallMeat).toBeLessThanOrEqual(4);
    expect(largeMeat).toBeGreaterThanOrEqual(10);
    expect(largeMilk).toBeGreaterThan(smallMilk * 3);
    expect(largeWool).toBeGreaterThan(smallWool * 3);
    expect(largeFood).toBeGreaterThan(smallFood * 3);
    expect(largeWood).toBeGreaterThan(smallWood * 3);
    expect(largeHoney).toBeGreaterThan(smallHoney * 2);

    // 3. Dynamic city building caps allow multiple farms/pastures in large cities with Bauplatz
    large.cap.housingCapacity = 200;
    large.cap.districtTileIds = large.engine.state.tiles[large.cap.tileId].neighbors.slice(0, 4);
    large.cap.buildings = [
      'temple',
      'factory',
      'solar_park',
      'farm',
      'lumber_camp',
      'granary',
      'library',
      'workshop',
      'pasture',
      'apiary',
      'forestry',
    ];
    const nextPlan1 = pickNextBuilding(large.cap, 120, large.civ);
    expect(nextPlan1?.type).toBe('farm');
    large.cap.buildings.push('farm');
    const nextPlan2 = pickNextBuilding(large.cap, 120, large.civ);
    expect(nextPlan2?.type).toBe('pasture');
  });
});
