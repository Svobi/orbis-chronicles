import { describe, expect, it } from 'vitest';
import { FATE_CARD_POOL, pickEpochCardForCiv } from './cards';
import { addGood, getGood, getMasteryEfficiency } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { executePhysicalBarterTrade, stepSettlementProductionYearly } from './production';
import { SeededRng } from './rng';

function spawnFirstCiv(engine: WorldEngine) {
  const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
  const res = engine.performAction('spawn_civ', land.id);
  expect(res.ok).toBe(true);
  return { land, civ: engine.state.civilizations[0], settlement: engine.state.settlements[0] };
}

/** Survival mortality is real: keep basic water & food stocked so this test exercises its own mechanic. */
function provisionBasics(engine: WorldEngine): void {
  for (const st of engine.state.settlements) {
    if ((st.goods.water ?? 0) < 20) st.goods.water = 40;
    if ((st.goods.food ?? 0) < 20) st.goods.food = 40;
  }
}

describe('Phase 5: Scarcity, Mastery (0->100%), Salt Spoilage, 12 Needs, Barter & Epoch Cards', () => {
  it('generates a genuinely scarce planet with diverse new deposits & animal herds', () => {
    const engine = new WorldEngine({ seed: 5001, planetType: 'earthlike' });
    const landTiles = engine.state.tiles.filter((t) => !t.isWater);
    const withResource = landTiles.filter((t) => t.resource !== 'none');
    const ratio = withResource.length / landTiles.length;
    // Scarcity check: less than 15% of land tiles carry a deposit/herd!
    expect(ratio).toBeLessThan(0.15);
    expect(ratio).toBeGreaterThan(0.03);

    const distinctTypes = new Set(engine.state.tiles.map((t) => t.resource));
    expect(distinctTypes.has('salt')).toBe(true);
    expect(distinctTypes.has('clay')).toBe(true);
    expect(distinctTypes.has('freshwater')).toBe(true);
    expect(distinctTypes.has('cattle') || distinctTypes.has('sheep')).toBe(true);
    expect(distinctTypes.has('copper')).toBe(true);
  });

  it('starts every mastery domain at 0% with negative/lossy early efficiency and unlocks Cooling & Hydrogen at high mastery', () => {
    expect(getMasteryEfficiency(0)).toBeLessThan(0.5);
    expect(getMasteryEfficiency(15)).toBeLessThan(0.8);
    expect(getMasteryEfficiency(35)).toBeGreaterThanOrEqual(1.0);
    expect(getMasteryEfficiency(90)).toBeGreaterThan(2.0);

    const engine = new WorldEngine({ seed: 5002, planetType: 'earthlike' });
    const { civ, settlement, land } = spawnFirstCiv(engine);
    expect(civ.mastery.water_craft).toBe(0);
    expect(civ.mastery.salt_craft).toBe(0);

    // Give clay + wood + salt + food to test lossy early learning AND spoilage/salting
    addGood(settlement.goods, 'clay', 12);
    addGood(settlement.goods, 'wood', 12);
    addGood(settlement.goods, 'salt', 8);
    addGood(settlement.goods, 'food', 20);
    addGood(settlement.goods, 'honey', 10);

    stepSettlementProductionYearly(engine.state, new SeededRng(42), {
      onTicker: () => {},
      onWorldPoints: () => {},
      onSoundCue: () => {},
    });

    // Mastery must advance from 0 via Learning-by-Doing, Honey must NOT spoil, salted_food or pottery produced!
    expect(civ.mastery.salt_craft + civ.mastery.ceramic_craft + civ.mastery.wood_craft).toBeGreaterThan(0);
    expect(getGood(settlement.goods, 'honey')).toBe(10); // Honey never spoils!
    expect(settlement.lastSpoiledFood).toBeGreaterThan(0); // Raw food spoils!

    // Unlock Water Cooling (60%+) & Hydrogen Electrolysis (85%+ in Epoch 5!)
    civ.epoch = 5;
    civ.mastery.water_craft = 88;
    land.temperature = 30;
    addGood(settlement.goods, 'water', 20);
    addGood(settlement.goods, 'electricity', 12);

    stepSettlementProductionYearly(engine.state, new SeededRng(43), {
      onTicker: () => {},
      onWorldPoints: () => {},
      onSoundCue: () => {},
    });

    expect(settlement.coolingActive).toBe(true);
    expect(getGood(settlement.goods, 'hydrogen')).toBeGreaterThan(0);
  });

  it('enforces generational pacing & material epoch gates (no rapid epoch rush!)', () => {
    const engine = new WorldEngine({ seed: 5003, planetType: 'earthlike' });
    const { civ } = spawnFirstCiv(engine);
    expect(civ.epoch).toBe(1);
    expect(civ.epochBlockers.length).toBeGreaterThan(0);

    // Simulate ~12 full game years (12 * 22s = 264 sim seconds)
    for (let i = 0; i < 528; i++) {
      provisionBasics(engine);
      engine.step(0.5);
    }
    expect(engine.state.year).toBeGreaterThanOrEqual(11);
    // Authentic generational pacing: a civ should STILL be in Epoch 1 after ~12 years!
    expect(civ.epoch).toBe(1);
    // Citizens have all 12 needs populated without NaN
    const c = engine.state.citizens[0];
    expect(Number.isFinite(c.needs.thirst)).toBe(true);
    expect(Number.isFinite(c.needs.warmth)).toBe(true);
    expect(Number.isFinite(c.needs.lighting)).toBe(true);
    expect(Number.isFinite(c.needs.prestige)).toBe(true);
    expect(Number.isFinite(c.needs.education)).toBe(true);
  });

  it('executes real physical barter trade between complementary civs & assigns every card an Evolution Epoch', () => {
    const engine = new WorldEngine({ seed: 5004, planetType: 'earthlike' });
    const landTiles = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
    engine.performAction('spawn_civ', landTiles[0].id);
    engine.state.worldPoints = 100;
    engine.performAction('spawn_civ', landTiles[landTiles.length - 1].id);

    const [civA, civB] = engine.state.civilizations;
    const [capA, capB] = engine.state.settlements;

    // Give A lots of Salt (and 0 Copper), B lots of Copper (and 0 Salt)
    capA.goods = { salt: 30, water: 15, food: 15 };
    capB.goods = { copper: 30, water: 15, food: 15 };

    const traded = executePhysicalBarterTrade(engine.state, civA, capA, civB, capB, new SeededRng(99), {
      onTicker: () => {},
      onWorldPoints: () => {},
      onSoundCue: () => {},
    });
    expect(traded).toBe(true);
    expect(getGood(capB.goods, 'salt')).toBeGreaterThan(0);
    expect(getGood(capA.goods, 'copper')).toBeGreaterThan(0);
    // Conservation of goods (no conjuring out of thin air!)
    expect(getGood(capA.goods, 'salt') + getGood(capB.goods, 'salt')).toBe(30);
    expect(getGood(capA.goods, 'copper') + getGood(capB.goods, 'copper')).toBe(30);
    expect(capA.tradeLog.length).toBe(1);

    // Every card carries an Evolution Epoch; Epoch-1 civs discover Epoch-1 (or rare Epoch-2 vision) cards
    for (const card of FATE_CARD_POOL) {
      expect(card.epoch).toBeGreaterThanOrEqual(1);
      expect(card.epoch).toBeLessThanOrEqual(10);
    }
    const rng = new SeededRng(7);
    for (let i = 0; i < 40; i++) {
      const card = pickEpochCardForCiv(rng, { epoch: 1, shortages: [], focusDomain: null, excludeUniqueIds: [], artifactChance: 0 });
      expect(card.epoch).toBeLessThanOrEqual(2);
    }
  });
});
