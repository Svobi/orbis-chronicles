import { describe, expect, it } from 'vitest';
import {
  ARTIFACT_BY_ID,
  dropArtifactOnCombatDeath,
  getArtifactBonusesForCiv,
  getCarrierArtifactBonuses,
  handleArtifactPeacefulInheritance,
} from './artifacts';
import { blessRandomHandCard, createInitialDeck, getEffectiveCardCost } from './cards';
import { getDecreeModifiersForCiv } from './decrees';
import { getOrCreateRelation } from './diplomacyAndEvents';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';

function spawnCivOnFreeTile(engine: WorldEngine): number {
  const tile = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.settlementId === null,
  )!;
  const res = engine.performAction('spawn_civ', tile.id);
  expect(res.ok).toBe(true);
  return tile.id;
}

/** Survival mortality is real: keep basic water & food stocked so this test exercises its own mechanic. */
function provisionBasics(engine: WorldEngine): void {
  for (const st of engine.state.settlements) {
    if ((st.goods.water ?? 0) < 20) st.goods.water = 40;
    if ((st.goods.food ?? 0) < 20) st.goods.food = 40;
  }
}

describe('Phase 2: Decrees (Enact & Revoke)', () => {
  it('enacts decrees up to slot limit, applies modifiers, and revokes cleanly with citizen reactions', () => {
    const engine = new WorldEngine({ seed: 101, subdivisions: 3 });
    spawnCivOnFreeTile(engine);
    engine.state.worldPoints = 300;
    const civ = engine.state.civilizations[0];
    // Decrees must be drafted from the 5-slot offer pool: put 'industry' on offer for this test
    engine.state.offeredDecreeIds[0] = 'industry';

    const r1 = engine.enactDecree('industry', null);
    expect(r1.ok).toBe(true);
    expect(engine.state.activeDecrees.length).toBe(1);

    const modsWhileActive = getDecreeModifiersForCiv(engine.state.activeDecrees, civ.id);
    expect(modsWhileActive.workSpeedMult).toBeGreaterThan(1.3);
    expect(modsWhileActive.happinessBonus).toBeLessThan(0);

    // Revoking harsh industry frees slot, restores modifiers, and lifts devotion (+6)
    const devBeforeRevoke = civ.devotion;
    const rev = engine.revokeDecree('industry', null);
    expect(rev.ok).toBe(true);
    expect(engine.state.activeDecrees.length).toBe(0);
    expect(civ.devotion).toBeGreaterThan(devBeforeRevoke);

    const modsAfterRevoke = getDecreeModifiersForCiv(engine.state.activeDecrees, civ.id);
    expect(modsAfterRevoke.workSpeedMult).toBe(1);
    expect(modsAfterRevoke.happinessBonus).toBe(0);
  });
});

describe('Phase 2: Unique OP Artifacts, Inheritance, Combat Looting & Partial Research', () => {
  it('enforces uniqueness, autonomous discovery, inheritance, combat looting, and intelligence-gated weaker derived tech', () => {
    const engine = new WorldEngine({ seed: 202, subdivisions: 3 });
    const capATileId = spawnCivOnFreeTile(engine);
    engine.state.worldPoints = 500;
    spawnCivOnFreeTile(engine);

    const [civA, civB] = engine.state.civilizations;

    // Place Eternal Seed Capsule on Civ A's capital tile
    const p1 = engine.performAction('place_artifact_seed', capATileId);
    expect(p1.ok).toBe(true);
    expect(engine.state.artifacts.length).toBe(1);

    // Duplicate placement must be rejected (worldwide unique!)
    const dup = engine.performAction('place_artifact_seed', capATileId);
    expect(dup.ok).toBe(false);

    // Step briefly -> a citizen of Civ A discovers and carries it autonomously
    for (let i = 0; i < 20; i++) engine.step(0.2);
    const art = engine.state.artifacts[0];
    expect(art.holderKind).toBe('citizen');
    expect(art.ownerCivId).toBe(civA.id);
    const originalKeeper = engine.state.citizens.find((c) => c.id === art.holderCitizenId)!;
    expect(originalKeeper).toBeDefined();

    // Original OP bonus (+120% food yield = 2.2x) helps only its carrier — the civ gets nothing before research
    expect(getCarrierArtifactBonuses(engine.state).get(originalKeeper.id)?.foodYieldMult).toBeCloseTo(2.2, 2);
    expect(getArtifactBonusesForCiv(engine.state, civA).foodYieldMult).toBe(1);

    // Peaceful death -> inherited by another citizen of Civ A!
    handleArtifactPeacefulInheritance(engine.state, originalKeeper, civA);
    expect(art.holderKind).toBe('citizen');
    expect(art.holderCitizenId).not.toBe(originalKeeper.id);
    expect(art.ownerCivId).toBe(civA.id);

    // Below intelligence threshold (10 < 28) -> research must stay at 0%!
    for (const c of engine.state.citizens) {
      if (c.civId === civA.id) c.intelligence = 10;
    }
    civA.intelligence = 10;
    for (let i = 0; i < 48; i++) {
      provisionBasics(engine);
      engine.step(0.5);
    }
    expect(art.researchByCiv[civA.id] ?? 0).toBe(0);
    expect(civA.derivedTechs).not.toContain('seed_of_life');

    // Raise Civ A intelligence past threshold (28) and advance ~6 years (22s/yr) -> unlocks weaker derived tech!
    for (const c of engine.state.citizens) {
      if (c.civId === civA.id) c.intelligence = 45;
    }
    for (let i = 0; i < 290; i++) {
      provisionBasics(engine);
      engine.step(0.5);
    }
    expect(civA.derivedTechs).toContain('seed_of_life');

    // Combat death -> looted by a citizen of Civ B!
    const currentKeeper = engine.state.citizens.find((c) => c.id === art.holderCitizenId)!;
    const raiderB = engine.state.citizens.find((c) => c.civId === civB.id)!;
    const looted = dropArtifactOnCombatDeath(engine.state, currentKeeper, raiderB, civB);
    expect(looted.length).toBe(1);
    expect(art.ownerCivId).toBe(civB.id);
    expect(art.holderCitizenId).toBe(raiderB.id);

    // Civ A keeps its researched derived tech for the whole civ; Civ B only empowers the raider who carries it
    const meta = ARTIFACT_BY_ID.get('seed_of_life')!;
    expect(getArtifactBonusesForCiv(engine.state, civA).foodYieldMult).toBeCloseTo(meta.derivedBonus.foodYieldMult!, 2);
    expect(getArtifactBonusesForCiv(engine.state, civB).foodYieldMult).toBe(1);
    expect(getCarrierArtifactBonuses(engine.state).get(raiderB.id)?.foodYieldMult).toBeCloseTo(meta.originalBonus.foodYieldMult!, 2);
  });
});

describe('Phase 2: Risk Cards, Blessed Upgrades, Diplomacy & Dilemmas', () => {
  it('resolves Dark Fate risk cards for immediate World Points and blesses hand cards for 50% discount', () => {
    const engine = new WorldEngine({ seed: 303, subdivisions: 3 });
    spawnCivOnFreeTile(engine);
    expect(engine.state.worldPoints).toBe(0);

    const risk = engine.performAction('risk_drought', 0);
    expect(risk.ok).toBe(true);
    expect(engine.state.worldPoints).toBe(32);
    expect(engine.state.activeDroughtYears).toBe(2);

    // Blessed hand card gets 50% cost discount
    const rng = new SeededRng(99);
    const deck = {
      ...createInitialDeck(rng, 5),
      hand: [{ uid: 'test_1', defId: 'card_monolith' }],
    };
    const { deck: blessedDeck, blessedCardLabel } = blessRandomHandCard(deck, rng);
    expect(blessedCardLabel).toContain('Monolith');
    expect(getEffectiveCardCost(blessedDeck.hand[0])).toBe(19);
  });

  it('tracks diplomacy relations and resolves dilemma choices cleanly', () => {
    const engine = new WorldEngine({ seed: 404, subdivisions: 3 });
    spawnCivOnFreeTile(engine);
    engine.state.worldPoints = 100;
    spawnCivOnFreeTile(engine);

    const [civA, civB] = engine.state.civilizations;
    const rel = getOrCreateRelation(engine.state, civA.id, civB.id);
    expect(rel).toBeDefined();

    engine.state.pendingDilemma = {
      id: 'test_dilemma',
      year: 5,
      icon: '⚖️',
      title: 'Test',
      body: 'Test',
      civId: civA.id,
      otherCivId: civB.id,
      choices: [{ id: 'encourage_trade', label: 'Handel', desc: '', effectHint: '' }],
    };
    const scoreBefore = rel.score;
    const res = engine.resolveDilemma('encourage_trade');
    expect(res.ok).toBe(true);
    expect(engine.state.pendingDilemma).toBeNull();
    expect(rel.score).toBeGreaterThan(scoreBefore);
  });
});
