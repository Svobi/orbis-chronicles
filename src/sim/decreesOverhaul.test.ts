import { describe, expect, it } from 'vitest';
import {
  DECREE_BY_ID,
  DECREE_CATALOG,
  MAX_ACTIVE_DECREES,
  MAX_OFFERED_DECREES,
  getTotalDecreeUpkeepPerYear,
} from './decrees';
import { WorldEngine } from './engine';
import { DecreeId } from './types';

function spawnTestCiv(engine: WorldEngine): number {
  const land = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow' && t.settlementId === null,
  )!;
  const res = engine.performAction('spawn_civ', land.id, 0);
  expect(res.ok).toBe(true);
  return engine.state.civilizations[0].id;
}

describe('Fügungen Overhaul: 20 Decrees, Max 3 Active, 5-Choice Pool & Ongoing Upkeep', () => {
  it('provides 20 distinct decrees with upkeep and epoch gating', () => {
    expect(DECREE_CATALOG.length).toBe(20);
    const ids = new Set(DECREE_CATALOG.map((d) => d.id));
    expect(ids.size).toBe(20);
    for (const d of DECREE_CATALOG) {
      expect(d.upkeepPerYear).toBeGreaterThan(0);
      expect(d.minEpoch).toBeGreaterThanOrEqual(1);
    }
  });

  it('starts with maxDecreeSlots === 3 and 5 unique Epoch-1 offers', () => {
    const engine = new WorldEngine({ seed: 2026 });
    expect(engine.state.maxDecreeSlots).toBe(MAX_ACTIVE_DECREES);
    expect(MAX_ACTIVE_DECREES).toBe(3);
    expect(engine.state.offeredDecreeIds.length).toBe(MAX_OFFERED_DECREES);
    expect(MAX_OFFERED_DECREES).toBe(5);
    const nonNull = engine.state.offeredDecreeIds.filter((id): id is DecreeId => id !== null);
    expect(nonNull.length).toBe(5);
    expect(new Set(nonNull).size).toBe(5);
    for (const id of nonNull) {
      expect(DECREE_BY_ID.get(id)!.minEpoch).toBe(1);
    }
  });

  it('leaves the offer slot empty while active, caps at 3 active, and refills on revoke', () => {
    const engine = new WorldEngine({ seed: 4242 });
    const civId = spawnTestCiv(engine);
    engine.state.worldPoints = 300;

    const initialOffers = [...engine.state.offeredDecreeIds] as DecreeId[];

    // Enact 3 decrees from the 5-slot offer pool
    for (let i = 0; i < 3; i++) {
      const res = engine.enactDecree(initialOffers[i], i === 0 ? null : civId);
      expect(res.ok).toBe(true);
      expect(engine.state.offeredDecreeIds[i]).toBeNull();
    }

    expect(engine.state.activeDecrees.length).toBe(3);
    expect(engine.state.offeredDecreeIds.filter((x) => x !== null).length).toBe(2);

    // 4th decree must be rejected
    const fourth = engine.enactDecree(initialOffers[3], civId);
    expect(fourth.ok).toBe(false);

    // Revoking slot 0 decree immediately refills slot 0 with a new non-duplicate decree
    const rev = engine.revokeDecree(initialOffers[0], null);
    expect(rev.ok).toBe(true);
    expect(engine.state.activeDecrees.length).toBe(2);

    const refilled = engine.state.offeredDecreeIds[0];
    expect(refilled).not.toBeNull();
    expect(refilled).not.toBe(initialOffers[0]);

    const allNonNull = engine.state.offeredDecreeIds.filter((x): x is DecreeId => x !== null);
    expect(allNonNull.length).toBe(3);
    // No duplicates between offers and active decrees
    const activeIds = new Set(engine.state.activeDecrees.map((d) => d.id));
    for (const id of allNonNull) {
      expect(activeIds.has(id)).toBe(false);
    }
    expect(new Set(allNonNull).size).toBe(allNonNull.length);
  });

  it('deducts ongoing world-point upkeep and auto-ends the priciest decree if points hit 0', () => {
    const engine = new WorldEngine({ seed: 7777 });
    spawnTestCiv(engine);
    engine.state.worldPoints = 100;

    const first = engine.state.offeredDecreeIds[0]!;
    const second = engine.state.offeredDecreeIds[1]!;
    expect(engine.enactDecree(first, null).ok).toBe(true);
    expect(engine.enactDecree(second, null).ok).toBe(true);

    const totalUpkeep = getTotalDecreeUpkeepPerYear(engine.state.activeDecrees);
    expect(totalUpkeep).toBeGreaterThan(3);

    // Drain points to almost 0 and remove citizens so gross income is 0 -> upkeep depletes points
    engine.state.citizens = [];
    engine.state.worldPoints = 0.005;
    // One substep ends the most expensive decree first and refills its offer slot
    engine.step(0.08);
    expect(engine.state.activeDecrees.length).toBe(1);
    expect(engine.state.offeredDecreeIds.filter((x) => x !== null).length).toBe(4);

    // Continued zero income ends the remaining decree and restores all 5 offers
    engine.step(0.2);
    expect(engine.state.activeDecrees.length).toBe(0);
    expect(engine.state.offeredDecreeIds.filter((x) => x !== null).length).toBe(5);
  });
});
