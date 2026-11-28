import { describe, expect, it } from 'vitest';
import {
  DiplomacyHooks,
  computeCombatStrength,
  getOrCreateRelation,
  resolveAutonomousWorldEvent,
  stepDiplomacyYearly,
} from './diplomacyAndEvents';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';

const noopHooks: DiplomacyHooks = {
  onEffect: () => {},
  onTicker: () => {},
  onSoundCue: () => {},
  onWorldPoints: () => {},
};

function setupTwoCivs(seed: number) {
  const engine = new WorldEngine({ seed, planetType: 'earthlike' });
  const landTiles = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
  expect(engine.performAction('spawn_civ', landTiles[0].id).ok).toBe(true);
  engine.state.worldPoints = 100;
  expect(engine.performAction('spawn_civ', landTiles[landTiles.length - 1].id).ok).toBe(true);
  const [civA, civB] = engine.state.civilizations;
  const [capA, capB] = engine.state.settlements;
  return { engine, state: engine.state, civA, civB, capA, capB };
}

describe('War Conquest: resource rivalry, guard/steel combat odds & autonomous world events', () => {
  it('a won conflict skirmish transfers a contested resource tile from loser to winner and marks it dirty', () => {
    const { state, civA, civB, capA, capB } = setupTwoCivs(6101);
    expect(state.citizens.filter((c) => c.civId === civA.id).length).toBeGreaterThan(4);
    expect(state.citizens.filter((c) => c.civId === civB.id).length).toBeGreaterThan(4);

    // A: overwhelming guards + steel; B: no guards, no metal -> A always wins (min 35 vs max 22)
    for (const c of state.citizens) c.role = c.civId === civA.id ? 'guard' : 'gatherer';
    capA.goods.steel = 10;
    delete capB.goods.steel;
    delete capB.goods.tools;

    // Contested iron deposit owned by B, right next to A's capital
    const target = state.tiles[state.tiles[capA.tileId].neighbors.find((n) => state.tiles[n].settlementId === null)!];
    target.resource = 'iron';
    target.resourceAmount = 50;
    target.ownerCivId = civB.id;

    const rel = getOrCreateRelation(state, civA.id, civB.id);
    let fought = false;
    for (let seed = 1; seed < 60 && !fought; seed++) {
      rel.score = -100;
      rel.status = 'conflict';
      const before = rel.skirmishesCount;
      state.dirtyTiles.clear();
      stepDiplomacyYearly(state, new SeededRng(seed), noopHooks);
      fought = rel.skirmishesCount > before;
    }
    expect(fought).toBe(true);
    expect(target.ownerCivId).toBe(civA.id);
    expect(state.dirtyTiles.has(target.id)).toBe(true);
    expect(state.chronicle.some((e) => e.text.includes('Eroberung!'))).toBe(true);
  });

  it('guards + steel give a measurable advantage in combat strength', () => {
    const { state, civA, civB, capA, capB } = setupTwoCivs(6102);
    for (const c of state.citizens) c.role = 'gatherer';
    state.citizens.filter((c) => c.civId === civA.id).slice(0, 3).forEach((c) => (c.role = 'guard'));
    capA.goods.steel = 5;
    capA.goods.tools = 5;
    delete capB.goods.steel;
    delete capB.goods.tools;

    const rng = new SeededRng(77);
    let aWins = 0;
    let totalA = 0;
    let totalB = 0;
    for (let i = 0; i < 400; i++) {
      const sA = computeCombatStrength(state, civA, capA, rng);
      const sB = computeCombatStrength(state, civB, capB, rng);
      totalA += sA;
      totalB += sB;
      if (sA >= sB) aWins++;
    }
    // +3 guards (12) + tools (5) + steel (9) = +26 expected strength
    expect(totalA / 400 - totalB / 400).toBeGreaterThan(20);
    expect(aWins / 400).toBeGreaterThan(0.9);
  });

  it('resolveAutonomousWorldEvent resolves without a pop-up dilemma and logs to the chronicle', () => {
    const { state } = setupTwoCivs(6103);
    state.pendingDilemma = null;
    const tickers: string[] = [];
    const hooks: DiplomacyHooks = { ...noopHooks, onTicker: (_i, text) => tickers.push(text) };
    const rng = new SeededRng(4242);
    for (let i = 0; i < 25; i++) {
      const chronicleBefore = state.chronicle.length;
      const firstBefore = state.chronicle[0];
      expect(resolveAutonomousWorldEvent(state, rng, hooks)).toBe(true);
      expect(state.pendingDilemma).toBeNull();
      expect(state.chronicle.length > chronicleBefore || state.chronicle[0] !== firstBefore).toBe(true);
    }
    expect(tickers.length).toBe(25);
    for (const c of state.civilizations) {
      for (const v of Object.values(c.culture)) expect(Math.abs(v)).toBeLessThanOrEqual(100);
    }
  });
});
