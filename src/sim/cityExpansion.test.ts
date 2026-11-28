import { describe, expect, it } from 'vitest';
import { FATE_CARD_BY_ID, pickEpochCardForCiv } from './cards';
import { getSettlementSpaceUsage } from './citySpace';
import { ACTION_BY_ID, BUILDING_SPACE_COST, HEX_SPACE_CAPACITY, WONDER_SPACE_COST } from './data/catalog';
import { WorldEngine } from './engine';
import { stepWondersYearly } from './mythsAndWonders';
import { ProductionHooks, stepSettlementProductionYearly } from './production';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { BuildingType, Settlement, Tile } from './types';

const noopHooks: ProductionHooks = { onTicker: () => {}, onWorldPoints: () => {}, onSoundCue: () => {} };

function setupCity(seed: number): { engine: WorldEngine; cap: Settlement } {
  for (let s = seed; s < seed + 40; s++) {
    const engine = new WorldEngine({ seed: s, subdivisions: 3 });
    // A start tile with at least two free buildable land neighbors
    const land = engine.state.tiles.find(
      (t) =>
        !t.isWater &&
        t.biome !== 'mountain' &&
        t.biome !== 'snow' &&
        t.neighbors.filter((n) => isFreeLand(engine.state.tiles[n])).length >= 2,
    );
    if (!land) continue;
    expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
    engine.state.worldPoints = 500;
    return { engine, cap: engine.state.settlements[0] };
  }
  throw new Error('no suitable world');
}

function isFreeLand(t: Tile): boolean {
  return !t.isWater && t.biome !== 'mountain' && t.settlementId === null;
}

function freeNeighbor(engine: WorldEngine, tileId: number): Tile {
  const tile = engine.state.tiles[tileId];
  return tile.neighbors.map((n) => engine.state.tiles[n]).find(isFreeLand)!;
}

/** Fills the settlement with huts until fewer than `freeLeft + 2` Platz remain. */
function fillWithHuts(engine: WorldEngine, cap: Settlement, freeLeft: number): void {
  while (getSettlementSpaceUsage(engine.state, cap).free - BUILDING_SPACE_COST.hut >= freeLeft) {
    cap.buildings.push('hut');
  }
}

describe('City expansion: space budget', () => {
  it('defines 20 Platz per hex and 1..10 footprints', () => {
    expect(HEX_SPACE_CAPACITY).toBe(20);
    for (const cost of Object.values(BUILDING_SPACE_COST)) {
      expect(cost).toBeGreaterThanOrEqual(1);
      expect(cost).toBeLessThanOrEqual(8);
    }
    for (const cost of Object.values(WONDER_SPACE_COST)) {
      expect(cost).toBeGreaterThanOrEqual(5);
      expect(cost).toBeLessThanOrEqual(10);
    }
    expect(BUILDING_SPACE_COST.campfire).toBe(1);
    expect(BUILDING_SPACE_COST.temple).toBe(5);
    expect(BUILDING_SPACE_COST.spaceport).toBe(8);
    expect(WONDER_SPACE_COST.stone_circle).toBe(5);
    expect(WONDER_SPACE_COST.orbital_ring_gate).toBe(10);
  });

  it('counts buildings and wonders against (1 + districts) × 20', () => {
    const { engine, cap } = setupCity(9101);
    const expectedBuildings = cap.buildings.reduce((sum, b) => sum + BUILDING_SPACE_COST[b], 0);
    expect(getSettlementSpaceUsage(engine.state, cap)).toEqual({
      used: expectedBuildings,
      capacity: 20,
      free: 20 - expectedBuildings,
    });
    engine.state.wonders.push({
      id: 'great_library',
      civId: cap.civId,
      settlementId: cap.id,
      tileId: cap.tileId,
      pos: { x: 0, y: 0, z: 1 },
      startedYear: 0,
      completedYear: null,
      progress: 10,
    });
    expect(getSettlementSpaceUsage(engine.state, cap).used).toBe(expectedBuildings + 6);
  });
});

describe('City expansion: strict construction enforcement', () => {
  it('blocks construction when full, warns, and builds again once expanded', () => {
    const { engine, cap } = setupCity(9201);
    const civ = engine.state.civilizations[0];
    fillWithHuts(engine, cap, 0);
    // Make the settlement want a farm (3 Platz) which does not fit
    cap.buildings = cap.buildings.filter((b) => b !== 'farm');
    while (getSettlementSpaceUsage(engine.state, cap).free >= BUILDING_SPACE_COST.farm) cap.buildings.push('hut');
    const before = cap.buildings.length;
    const restock = () => {
      cap.goods.wood = 300;
      cap.goods.stone = 300;
      cap.housingCapacity = 200;
    };
    for (let i = 0; i < 80; i++) {
      restock();
      engine.step(0.5);
    }
    expect(cap.construction).toBeNull();
    expect(cap.buildings.length).toBe(before);

    stepSettlementProductionYearly(engine.state, new SeededRng(1), noopHooks);
    expect(cap.shortages).toContain('🏘️ Bauplatz voll — Nachbar-6-Eck (Stadt-Erweiterung) nötig!');

    const target = freeNeighbor(engine, cap.tileId);
    expect(engine.performAction('expand_city', target.id).ok).toBe(true);
    for (let i = 0; i < 200 && !cap.buildings.includes('farm' as BuildingType); i++) {
      restock();
      engine.step(0.5);
    }
    expect(cap.buildings).toContain('farm');
    expect(civ).toBeDefined();
  });

  it('only starts a wonder whose footprint fits, placing it on a district hex', () => {
    const { engine, cap } = setupCity(9301);
    const civ = engine.state.civilizations[0];
    civ.epoch = 2;
    // Enough citizens for a wonder
    while (engine.state.citizens.filter((c) => c.civId === civ.id).length < 15) {
      engine.state.citizens.push({ ...engine.state.citizens[0], id: 100000 + engine.state.citizens.length });
    }
    fillWithHuts(engine, cap, 0);
    const rng = new SeededRng(5);
    for (let i = 0; i < 40; i++) stepWondersYearly(engine.state, rng, () => {});
    expect(engine.state.wonders).toHaveLength(0);

    const target = freeNeighbor(engine, cap.tileId);
    expect(engine.performAction('expand_city', target.id).ok).toBe(true);
    for (let i = 0; i < 60 && engine.state.wonders.length === 0; i++) stepWondersYearly(engine.state, rng, () => {});
    expect(engine.state.wonders).toHaveLength(1);
    expect(engine.state.wonders[0].tileId).toBe(target.id);
  });
});

describe('City expansion: 🏘️ Stadt-Erweiterung card', () => {
  it('is registered as a home-scope Epoch 1 civ card costing 14 ⚡', () => {
    const def = FATE_CARD_BY_ID.get('card_expand_city')!;
    expect(def).toMatchObject({
      actionId: 'expand_city',
      epoch: 1,
      category: 'civ',
      usageMode: 'place_on_globe',
      targetScope: 'home',
      icon: '🏘️',
      cost: 14,
    });
    expect(ACTION_BY_ID.get('expand_city')?.cost).toBe(14);
  });

  it('annexes an adjacent hex: +20 Platz, tile owned, district recorded, ⚡ spent', () => {
    const { engine, cap } = setupCity(9401);
    const target = freeNeighbor(engine, cap.tileId);
    const wp = engine.state.worldPoints;
    const housing = cap.housingCapacity;
    const res = engine.performAction('expand_city', target.id);
    expect(res.ok).toBe(true);
    expect(engine.state.worldPoints).toBe(wp - 14);
    expect(cap.districtTileIds).toEqual([target.id]);
    expect(target.settlementId).toBe(cap.id);
    expect(target.ownerCivId).toBe(cap.civId);
    expect(target.roadWear).toBeGreaterThanOrEqual(0.55);
    expect(cap.housingCapacity).toBe(housing + 6);
    expect(getSettlementSpaceUsage(engine.state, cap).capacity).toBe(40);

    // Chains from the new district hex as well
    const next = freeNeighbor(engine, target.id);
    if (next) {
      expect(engine.performAction('expand_city', next.id).ok).toBe(true);
      expect(getSettlementSpaceUsage(engine.state, cap).capacity).toBe(60);
    }
  });

  it('rejects non-adjacent, water, mountain and occupied tiles', () => {
    const { engine, cap } = setupCity(9501);
    const cityTiles = new Set([cap.tileId]);
    const isNearCity = (t: Tile) => t.neighbors.some((n) => cityTiles.has(n));
    const farLand = engine.state.tiles.find((t) => isFreeLand(t) && !isNearCity(t) && t.id !== cap.tileId)!;
    const wp = engine.state.worldPoints;
    expect(engine.performAction('expand_city', farLand.id).ok).toBe(false);

    const neighbor = freeNeighbor(engine, cap.tileId);
    neighbor.isWater = true;
    expect(engine.performAction('expand_city', neighbor.id).ok).toBe(false);
    neighbor.isWater = false;
    const biome = neighbor.biome;
    neighbor.biome = 'mountain';
    expect(engine.performAction('expand_city', neighbor.id).ok).toBe(false);
    neighbor.biome = biome;

    expect(engine.performAction('expand_city', cap.tileId).ok).toBe(false);
    expect(engine.state.worldPoints).toBe(wp);
    expect(cap.districtTileIds).toEqual([]);
  });

  it('clears wild resources when paving a district and protects core & district tiles from overwrites', () => {
    const { engine, cap } = setupCity(9551);
    const district = freeNeighbor(engine, cap.tileId);
    district.resource = 'forest';
    district.resourceAmount = 65;

    expect(engine.performAction('expand_city', district.id).ok).toBe(true);
    expect(district.settlementId).toBe(cap.id);
    expect(district.resource).toBe('none');
    expect(district.resourceAmount).toBe(0);

    const protectedCards = ['spawn_bees', 'spawn_forest', 'spawn_berries', 'create_lake', 'raise_mountain'] as const;
    for (const targetTile of [engine.state.tiles[cap.tileId], district]) {
      for (const action of protectedCards) {
        const wpBefore = engine.state.worldPoints;
        const res = engine.performAction(action, targetTile.id);
        expect(res.ok).toBe(false);
        expect(targetTile.settlementId).toBe(cap.id);
        expect(engine.state.worldPoints).toBe(wpBefore);
      }
    }
  });

  it('crowded civs pray for Stadt-Erweiterung even in later epochs', () => {
    let hits = 0;
    let baseline = 0;
    for (let i = 0; i < 400; i++) {
      const ctx = { epoch: 4, shortages: [], focusDomain: null, excludeUniqueIds: [], artifactChance: 0 };
      if (pickEpochCardForCiv(new SeededRng(i), { ...ctx, needsCitySpace: true }).id === 'card_expand_city') hits++;
      if (pickEpochCardForCiv(new SeededRng(i), ctx).id === 'card_expand_city') baseline++;
    }
    expect(baseline).toBe(0);
    expect(hits).toBeGreaterThan(20);
  });
});

describe('City expansion: save compatibility', () => {
  it('defaults districtTileIds to [] for older saves', () => {
    const { engine } = setupCity(9601);
    const raw = JSON.parse(serializeSaveFile(engine.state, { cards: [] } as never));
    delete raw.world.settlements[0].districtTileIds;
    const { world } = deserializeSaveFile(JSON.stringify(raw));
    expect(world.settlements[0].districtTileIds).toEqual([]);
  });
});
