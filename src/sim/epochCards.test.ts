import { describe, expect, it } from 'vitest';
import {
  FATE_CARD_BY_ID,
  RECYCLE_CARD_POINTS,
  addBonusCardToHand,
  consumeHandCard,
  createInitialDeck,
  drawStarterCardIds,
  pickEpochCardForCiv,
  recycleHandCard,
} from './cards';
import { canHarvestTile } from './citizenAI';
import { getMasteryCapForEpoch } from './data/economyCatalog';
import { DiplomacyHooks, getOrCreateRelation, stepDiplomacyYearly } from './diplomacyAndEvents';
import { WorldEngine } from './engine';
import { advanceMastery } from './production';
import { SeededRng } from './rng';
import { Tile } from './types';

/** Survival mortality is real: keep basic water & food stocked so this test exercises its own mechanic. */
function provisionBasics(engine: WorldEngine): void {
  for (const st of engine.state.settlements) {
    if ((st.goods.water ?? 0) < 20) st.goods.water = 40;
    if ((st.goods.food ?? 0) < 20) st.goods.food = 40;
  }
}

const YEAR_STEPS = 44; // 44 × 0.5 s = 22 sim seconds = 1 game year

function spawnCiv(seed: number) {
  const engine = new WorldEngine({ seed, planetType: 'earthlike' });
  const land = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
  expect(engine.performAction('spawn_civ', land[Math.floor(land.length / 3)].id).ok).toBe(true);
  return { engine, civ: engine.state.civilizations[0], cap: engine.state.settlements[0] };
}

function freeLandTile(engine: WorldEngine): Tile {
  return engine.state.tiles.find(
    (t) => !t.isWater && t.settlementId === null && t.ownerCivId === null && t.biome !== 'mountain',
  )!;
}

/** Puts a citizen of `civId` on `tile` right before finishing a gather action. */
function primeGather(engine: WorldEngine, civId: number, tile: Tile) {
  const citizen = engine.state.citizens.find((c) => c.civId === civId)!;
  citizen.tileId = tile.id;
  citizen.pos = { ...tile.center };
  citizen.targetTileId = null;
  citizen.carrying = null;
  citizen.state = 'gather';
  citizen.workTimer = 0.001;
  citizen.needs.energy = 100;
  return citizen;
}

const noopHooks: DiplomacyHooks = { onEffect: () => {}, onTicker: () => {}, onSoundCue: () => {}, onWorldPoints: () => {} };

describe('Epoch-Based Card Discovery & Sacrifice', () => {
  it('starts with only "Erstes Volk"; founding grants a 2-card Epoch-1 starter pack', () => {
    const rng = new SeededRng(99);
    let deck = createInitialDeck(rng);
    expect(deck.hand.map((h) => h.defId)).toEqual(['card_first_civ']);

    deck = consumeHandCard(deck, deck.hand[0].uid);
    for (const id of drawStarterCardIds(rng)) deck = addBonusCardToHand(deck, id);
    expect(deck.hand.map((h) => h.defId)).toEqual(['card_freshwater', 'card_berries']);
    for (const h of deck.hand) expect(FATE_CARD_BY_ID.get(h.defId)!.epoch).toBe(1);
  });

  it('harvest deliveries fill the discovery bar during the year, averaging roughly one card per ~5 years', () => {
    const { engine, civ } = spawnCiv(11);
    const startYear = engine.state.year;
    for (let i = 0; i < 30 && engine.state.year === startYear; i++) engine.step(0.5);
    expect(civ.cardDiscoveryProgress).toBeGreaterThan(0);

    let cards = 0;
    let years = 0;
    for (const seed of [11, 42, 777, 2024]) {
      const run = spawnCiv(seed);
      run.civ.devotion = 90; // keep sacrificing so the 2-card hoard never blocks discovery
      run.engine.onCardSacrificed = () => cards++;
      for (let i = 0; i < YEAR_STEPS * 20; i++) {
        provisionBasics(run.engine);
        run.engine.step(0.5);
      }
      years += 20;
    }
    const yearsPerCard = years / Math.max(1, cards);
    expect(yearsPerCard).toBeGreaterThan(3);
    expect(yearsPerCard).toBeLessThan(8);
  });

  it('discovers an Epoch-matched card at 100 %, with a rare one-epoch-ahead vision', () => {
    const { engine, civ } = spawnCiv(4242);
    civ.devotion = 40;
    civ.cardDiscoveryProgress = 99.9;
    for (let i = 0; i < YEAR_STEPS; i++) engine.step(0.5);
    expect(civ.heldCardIds.length).toBe(1);
    const held = FATE_CARD_BY_ID.get(civ.heldCardIds[0])!;
    expect(held.isUniqueArtifact || held.epoch <= 2).toBe(true);

    const rng = new SeededRng(5);
    const counts = new Map<number, number>();
    for (let i = 0; i < 3000; i++) {
      const card = pickEpochCardForCiv(rng, { epoch: 3, shortages: [], focusDomain: null, excludeUniqueIds: [], artifactChance: 0 });
      counts.set(card.epoch, (counts.get(card.epoch) ?? 0) + 1);
    }
    const visionShare = (counts.get(4) ?? 0) / 3000;
    expect(visionShare).toBeGreaterThan(0.02);
    expect(visionShare).toBeLessThan(0.09);
    expect((counts.get(3) ?? 0) / 3000).toBeGreaterThan(0.9);
  });

  it('sacrifices at devotion >= 75 directly to the player and hoards below 60', () => {
    const devoted = spawnCiv(8080);
    devoted.civ.heldCardIds.push('card_copper');
    devoted.civ.devotion = 80;
    const received: string[] = [];
    devoted.engine.onCardSacrificed = (id) => received.push(id);
    for (let i = 0; i < YEAR_STEPS + 4; i++) devoted.engine.step(0.5);
    expect(received).toContain('card_copper');
    expect(devoted.civ.heldCardIds).not.toContain('card_copper');

    const hoarder = spawnCiv(8081);
    hoarder.civ.heldCardIds.push('card_copper');
    hoarder.civ.devotion = 40;
    const none: string[] = [];
    hoarder.engine.onCardSacrificed = (id) => none.push(id);
    for (let i = 0; i < YEAR_STEPS * 2 + 4; i++) {
      hoarder.engine.step(0.5);
      hoarder.civ.devotion = 40;
    }
    expect(none).toHaveLength(0);
    expect(hoarder.civ.heldCardIds).toContain('card_copper');
    expect(hoarder.civ.heldCardYears).toBeGreaterThanOrEqual(2);
  });

  it('recycles a hand card for +5 ⚡ and frees the slot (never "Erstes Volk")', () => {
    const rng = new SeededRng(3);
    let deck = createInitialDeck(rng);
    expect(recycleHandCard(deck, deck.hand[0].uid).ok).toBe(false);
    deck = addBonusCardToHand(deck, 'card_salt');
    const salt = deck.hand.find((h) => h.defId === 'card_salt')!;
    const result = recycleHandCard(deck, salt.uid);
    expect(result.ok).toBe(true);
    expect(result.deck.hand.some((h) => h.uid === salt.uid)).toBe(false);
    expect(RECYCLE_CARD_POINTS).toBe(5);
  });

  it('caps Epoch-1 mastery at 30 % and keeps 5 years of harvesting comfortably below it', () => {
    const { engine, civ } = spawnCiv(2024);
    for (let i = 0; i < YEAR_STEPS * 5; i++) engine.step(0.5);
    for (const v of Object.values(civ.mastery)) expect(v).toBeLessThan(20);

    for (let i = 0; i < 5000; i++) advanceMastery(engine.state, civ, 'water_craft', 3, null);
    expect(civ.mastery.water_craft).toBe(getMasteryCapForEpoch(1));
    expect(civ.mastery.water_craft).toBeLessThan(85); // no Hydrogen in the Stone Age

    civ.epoch = 5;
    for (let i = 0; i < 20000; i++) advanceMastery(engine.state, civ, 'water_craft', 3, null);
    expect(civ.mastery.water_craft).toBeGreaterThanOrEqual(85);
  });
});

describe('Resource claiming, no poaching & conquest', () => {
  it('claims an unclaimed deposit on first harvest', () => {
    const { engine, civ } = spawnCiv(3131);
    const tile = freeLandTile(engine);
    tile.resource = 'salt';
    tile.resourceAmount = 60;
    const citizen = primeGather(engine, civ.id, tile);
    engine.step(0.05);
    expect(citizen.carrying?.kind).toBe('salt');
    expect(tile.ownerCivId).toBe(civ.id);
  });

  it("does not poach another civilization's claimed deposit", () => {
    const { engine, civ } = spawnCiv(3232);
    engine.state.worldPoints = 200;
    const tile = freeLandTile(engine);
    const other = engine.state.tiles.find(
      (t) => !t.isWater && t.settlementId === null && t.ownerCivId === null && t.biome !== 'mountain' && t.id !== tile.id,
    )!;
    expect(engine.performAction('spawn_civ', other.id).ok).toBe(true);
    const rival = engine.state.civilizations[1];

    tile.resource = 'copper';
    tile.resourceAmount = 60;
    tile.ownerCivId = civ.id;
    expect(canHarvestTile(tile, rival.id)).toBe(false);
    expect(canHarvestTile(tile, civ.id)).toBe(true);

    const poacher = primeGather(engine, rival.id, tile);
    engine.step(0.05);
    expect(poacher.carrying).toBeNull();
    expect(tile.resourceAmount).toBe(60);
    expect(tile.ownerCivId).toBe(civ.id);
  });

  it('transfers a contested deposit to the victor of a conflict skirmish', () => {
    const engine = new WorldEngine({ seed: 6101, planetType: 'earthlike' });
    const land = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
    expect(engine.performAction('spawn_civ', land[0].id).ok).toBe(true);
    engine.state.worldPoints = 100;
    expect(engine.performAction('spawn_civ', land[land.length - 1].id).ok).toBe(true);
    const state = engine.state;
    const [civA, civB] = state.civilizations;
    const [capA, capB] = state.settlements;
    for (const c of state.citizens) c.role = c.civId === civA.id ? 'guard' : 'gatherer';
    capA.goods.steel = 10;
    delete capB.goods.steel;
    delete capB.goods.tools;

    const target = state.tiles[state.tiles[capA.tileId].neighbors.find((n) => state.tiles[n].settlementId === null)!];
    target.resource = 'iron';
    target.resourceAmount = 50;
    target.ownerCivId = civB.id;

    const rel = getOrCreateRelation(state, civA.id, civB.id);
    for (let seed = 1; seed < 60 && target.ownerCivId === civB.id; seed++) {
      rel.score = -100;
      rel.status = 'conflict';
      stepDiplomacyYearly(state, new SeededRng(seed), noopHooks);
    }
    expect(target.ownerCivId).toBe(civA.id);
  });
});
