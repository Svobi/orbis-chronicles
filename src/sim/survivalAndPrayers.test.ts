import { describe, expect, it } from 'vitest';
import { FATE_CARD_BY_ID, addBonusCardToHand, createInitialDeck, getCivPrayerRadiusTiles, normalizeDeck, pickEpochCardWithReason } from './cards';
import { GOOD_BY_ID } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';
import { Settlement, Tile, WorldState } from './types';
import { dot3 } from './vec3';

const YEAR_STEPS = 44; // 44 × 0.5 s = 22 sim seconds = 1 game year

function spawnCiv(seed: number) {
  const engine = new WorldEngine({ seed, planetType: 'earthlike', planetSize: 'small' });
  const land = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
  expect(engine.performAction('spawn_civ', land[Math.floor(land.length / 3)].id).ok).toBe(true);
  return { engine, civ: engine.state.civilizations[0], cap: engine.state.settlements[0] };
}

function setFood(st: Settlement, amount: number) {
  for (const id of Object.keys(st.goods) as (keyof Settlement['goods'])[]) {
    if (GOOD_BY_ID.get(id)?.isFood) st.goods[id] = 0;
  }
  st.goods.food = amount;
}

/** Ring distance of every tile from the seed set (plain BFS, independent of the implementation). */
function ringDistances(state: WorldState, seeds: number[]): Map<number, number> {
  const dist = new Map<number, number>(seeds.map((id) => [id, 0]));
  let frontier = [...seeds];
  for (let d = 1; frontier.length > 0; d++) {
    const next: number[] = [];
    for (const id of frontier) {
      for (const n of state.tiles[id].neighbors) {
        if (dist.has(n)) continue;
        dist.set(n, d);
        next.push(n);
      }
    }
    frontier = next;
  }
  return dist;
}

function freePlacementTile(state: WorldState, candidates: Iterable<number>): Tile {
  for (const id of candidates) {
    const t = state.tiles[id];
    if (!t.isWater && t.resource === 'none' && t.settlementId === null && t.landmark === 'none' && t.biome !== 'mountain') {
      return t;
    }
  }
  throw new Error('no free tile');
}

describe('Survival mortality', () => {
  it('dehydration: without water thirst → health → 0 and citizens die of thirst', () => {
    const { engine, cap } = spawnCiv(5101);
    const startPop = engine.state.citizens.length;
    for (let i = 0; i < YEAR_STEPS * 8 && engine.state.citizens.length > 0; i++) {
      cap.goods.water = 0;
      setFood(cap, 200);
      engine.step(0.5);
    }
    expect(engine.state.citizens.length).toBeLessThan(startPop);
    expect(engine.state.chronicle.some((c) => c.text.includes('verdurstet'))).toBe(true);
  });

  it('starvation: without food (water available) food → health → 0 and citizens starve', () => {
    const { engine, cap } = spawnCiv(5102);
    const startPop = engine.state.citizens.length;
    for (let i = 0; i < YEAR_STEPS * 8 && engine.state.citizens.length > 0; i++) {
      cap.goods.water = 200;
      setFood(cap, 0);
      // Truly no food: also strip hunted meat & foraged scraps carried home
      for (const c of engine.state.citizens) if (c.carrying && (c.carrying.kind === 'food' || GOOD_BY_ID.get(c.carrying.kind as never)?.isFood)) c.carrying = null;
      engine.step(0.5);
    }
    expect(engine.state.citizens.length).toBeLessThan(startPop);
    expect(engine.state.chronicle.some((c) => c.text.includes('verhungert'))).toBe(true);
    expect(engine.state.chronicle.some((c) => c.text.includes('verdurstet'))).toBe(false);
  });

  it('fed & watered citizens stay alive', () => {
    const { engine, cap } = spawnCiv(5103);
    for (let i = 0; i < YEAR_STEPS * 4; i++) {
      cap.goods.water = 200;
      setFood(cap, 200);
      engine.step(0.5);
    }
    expect(engine.state.chronicle.some((c) => c.icon === '💀')).toBe(false);
    expect(engine.state.citizens.length).toBeGreaterThan(0);
  });

  it('ghost town: the last death turns the settlement into an overgrown ruin and drops its artifacts', () => {
    const { engine, civ, cap } = spawnCiv(5104);
    const s = engine.state;
    const coreTileId = cap.tileId;
    const keeper = s.citizens[0];
    s.artifacts.push(
      {
        id: 'seed_of_life',
        holderKind: 'citizen',
        tileId: keeper.tileId,
        pos: { ...keeper.pos },
        holderCitizenId: keeper.id,
        holderSettlementId: null,
        ownerCivId: civ.id,
        researchByCiv: {},
        provenance: [],
      },
      {
        id: 'compass_of_worlds',
        holderKind: 'settlement',
        tileId: coreTileId,
        pos: { ...s.tiles[coreTileId].center },
        holderCitizenId: null,
        holderSettlementId: cap.id,
        ownerCivId: civ.id,
        researchByCiv: {},
        provenance: [],
      },
    );
    cap.goods.water = 0;
    setFood(cap, 0);
    for (const c of s.citizens) {
      c.needs.health = 0;
      c.needs.thirst = 0;
      c.needs.food = 0;
    }
    engine.step(0.5);

    expect(s.citizens.length).toBe(0);
    expect(s.settlements.some((st) => st.id === cap.id)).toBe(false);
    const core = s.tiles[coreTileId];
    expect(core.landmark).toBe('ancient_ruin');
    expect(core.settlementId).toBeNull();
    expect(s.ruins.some((r) => r.tileId === coreTileId && r.originalName === cap.name)).toBe(true);
    for (const art of s.artifacts) {
      expect(art.holderKind).toBe('dropped');
      expect(art.holderCitizenId).toBeNull();
      expect(art.holderSettlementId).toBeNull();
    }
    expect(s.chronicle.some((c) => c.text.includes('ausgestorben'))).toBe(true);
  });
});

describe('Survival priority: a hungry civ fetches food itself', () => {
  it('sends citizens of every role to the nearby food field when food runs short', () => {
    const { engine, cap } = spawnCiv(5301);
    const s = engine.state;
    const berryTile = s.tiles[s.tiles[cap.tileId].neighbors.find((id) => !s.tiles[id].isWater)!];
    berryTile.resource = 'berries';
    berryTile.resourceAmount = 55;
    // Distractions nearby: non-food deposits the old generic search also chased
    for (const id of s.tiles[cap.tileId].neighbors) {
      if (id !== berryTile.id && !s.tiles[id].isWater) {
        s.tiles[id].resource = 'clay';
        s.tiles[id].resourceAmount = 600;
      }
    }
    for (const c of s.citizens) c.role = 'guard'; // nobody is a gatherer
    let decisions = 0;
    let towardsFood = 0;
    for (let i = 0; i < 30; i++) {
      cap.goods.water = 200;
      setFood(cap, 0);
      const before = new Map(s.citizens.map((c) => [c.id, c.targetTileId]));
      engine.step(0.5);
      for (const c of s.citizens) {
        // Fresh decisions with a target (null = already arrived & harvested within this step)
        if (before.get(c.id) === c.targetTileId || c.state === 'return_resource' || c.targetTileId === null) continue;
        decisions++;
        if (['berries', 'fish', 'wild_game', 'cattle', 'bees'].includes(s.tiles[c.targetTileId].resource)) towardsFood++;
      }
    }
    expect(decisions).toBeGreaterThan(5);
    expect(towardsFood / decisions).toBeGreaterThan(0.6);
  });
});

describe('Need-driven Bittopfer (prayer sacrifices)', () => {
  it('an Epoch-4 civ with a water shortage prays for water cards across epochs, with a German reason', () => {
    let water = 0;
    let reasoned = 0;
    for (let i = 0; i < 300; i++) {
      const { card, reason } = pickEpochCardWithReason(new SeededRng(i), {
        epoch: 4,
        shortages: ['💧 Trinkwasser knapp'],
        focusDomain: null,
        excludeUniqueIds: [],
        artifactChance: 0,
      });
      if (card.id === 'card_freshwater' || card.id === 'card_lake') {
        water++;
        expect(reason).toBe('💧 Bittet um Trinkwasser');
      }
      if (reason) reasoned++;
    }
    expect(water / 300).toBeGreaterThan(0.5);
    expect(reasoned).toBe(water);
  });

  it('food shortage injects Epoch-1 food cards for an Epoch-4 civ', () => {
    const foodIds = ['card_berries', 'card_fish', 'card_cattle', 'card_sheep', 'card_wild_game', 'card_plow'];
    let food = 0;
    for (let i = 0; i < 300; i++) {
      const { card, reason } = pickEpochCardWithReason(new SeededRng(i), {
        epoch: 4,
        shortages: ['🍞 Nahrung knapp'],
        focusDomain: null,
        excludeUniqueIds: [],
        artifactChance: 0,
      });
      if (foodIds.includes(card.id)) {
        food++;
        expect(reason).toBe('🍞 Bittet um Nahrung');
      }
    }
    expect(food / 300).toBeGreaterThan(0.6);
  });

  it('a desperate Epoch-4 civ at devotion 50 discovers & sacrifices a survival card with its reason', () => {
    const { engine, civ, cap } = spawnCiv(5209);
    civ.epoch = 4;
    civ.cardDiscoveryProgress = 99;
    const received: { id: string; reason?: string }[] = [];
    engine.onCardSacrificed = (id, _civ, _blessed, reason) => received.push({ id, reason });
    for (let i = 0; i < YEAR_STEPS * 2 && received.length === 0; i++) {
      civ.devotion = 50;
      cap.goods.water = 0;
      cap.shortages = ['💧 Trinkwasser knapp'];
      engine.step(0.5);
    }
    expect(received.length).toBeGreaterThan(0);
    expect(['card_freshwater', 'card_lake']).toContain(received[0].id);
    expect(received[0].reason).toBe('💧 Bittet um Trinkwasser');
  });

  it('a content civ at devotion 50 keeps hoarding (no desperation)', () => {
    const { engine, civ, cap } = spawnCiv(5202);
    civ.heldCardIds.push('card_copper');
    const received: string[] = [];
    engine.onCardSacrificed = (id) => received.push(id);
    for (let i = 0; i < YEAR_STEPS + 4; i++) {
      civ.devotion = 50;
      cap.goods.water = 200;
      setFood(cap, 200);
      cap.shortages = [];
      for (const c of engine.state.citizens) {
        c.needs.food = Math.max(c.needs.food, 60);
        c.needs.thirst = Math.max(c.needs.thirst, 60);
        c.needs.health = Math.max(c.needs.health, 60);
      }
      engine.step(0.5);
    }
    // 50 < 60: never sacrificed without distress
    expect(received).toHaveLength(0);
  });
});

describe('Card donor stamps', () => {
  it('stores donor metadata on hand cards and keeps it through normalizeDeck (save/load)', () => {
    const deck = addBonusCardToHand(createInitialDeck(new SeededRng(1)), 'card_freshwater', false, {
      civId: 7,
      civName: 'Solari',
      civColor: '#f5b942',
      reason: '💧 Bittet um Trinkwasser',
    });
    const restored = normalizeDeck(JSON.parse(JSON.stringify(deck)));
    const card = restored.hand.find((h) => h.defId === 'card_freshwater')!;
    expect(card.offeredByCivId).toBe(7);
    expect(card.offeredByCivName).toBe('Solari');
    expect(card.offeredByCivColor).toBe('#f5b942');
    expect(card.offeredReason).toBe('💧 Bittet um Trinkwasser');
    // Backwards compatible without donor
    const plain = addBonusCardToHand(restored, 'card_salt');
    expect(plain.hand.find((h) => h.defId === 'card_salt')!.offeredByCivId).toBeUndefined();
  });
});

describe('3-ring territory prayer radius', () => {
  it('covers 3 rings around ALL owned territory, not just the capital', () => {
    const { engine, civ, cap } = spawnCiv(5301);
    const s = engine.state;
    const capCenter = s.tiles[cap.tileId].center;
    // A remote claimed deposit far away from the capital
    const remote = s.tiles.find((t) => !t.isWater && t.ownerCivId === null && dot3(t.center, capCenter) < 0)!;
    remote.ownerCivId = civ.id;

    const radius = getCivPrayerRadiusTiles(s, civ.id, 3);
    const territory = s.tiles.filter((t) => t.ownerCivId === civ.id).map((t) => t.id);
    const dist = ringDistances(s, [...territory, cap.tileId]);
    for (const t of s.tiles) {
      expect(radius.has(t.id)).toBe((dist.get(t.id) ?? Infinity) <= 3);
    }
    // 3 rings around the remote tile are included, the 4th ring is not
    const remoteDist = ringDistances(s, [remote.id]);
    const ring3 = s.tiles.find((t) => remoteDist.get(t.id) === 3)!;
    expect(radius.has(ring3.id)).toBe(true);
    const ring4 = s.tiles.find((t) => remoteDist.get(t.id) === 4 && (dist.get(t.id) ?? 0) > 3);
    if (ring4) expect(radius.has(ring4.id)).toBe(false);
  });
});

describe('Gebet erhört! vs. rival / recycle', () => {
  function setupTwoCivs() {
    const { engine, civ, cap } = spawnCiv(5401);
    const s = engine.state;
    s.worldPoints = 1000;
    const capCenter = s.tiles[cap.tileId].center;
    const far = s.tiles
      .filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow' && t.settlementId === null)
      .sort((a, b) => dot3(a.center, capCenter) - dot3(b.center, capCenter))[0];
    expect(engine.performAction('spawn_civ', far.id).ok).toBe(true);
    const rival = s.civilizations.find((c) => c.id !== civ.id)!;
    civ.devotion = 50;
    return { engine, civ, rival, s };
  }

  /** Plays card_berries on the tile picked by `pickTile` in two identical worlds: once plain, once as civ's Bittopfer. */
  function playPlainVsOffered(pickTile: (w: ReturnType<typeof setupTwoCivs>) => Tile) {
    const plain = setupTwoCivs();
    const offered = setupTwoCivs();
    const def = FATE_CARD_BY_ID.get('card_berries')!;
    const plainResult = plain.engine.performAction(def.actionId, pickTile(plain).id, def.cost);
    const wp = offered.s.worldPoints;
    const result = offered.engine.performAction(def.actionId, pickTile(offered).id, def.cost, offered.civ.id);
    expect(plainResult.ok).toBe(true);
    expect(result.ok).toBe(true);
    return { plain, offered, result, def, wp, devotionDelta: offered.civ.devotion - plain.civ.devotion };
  }

  it('playing a sacrificed card inside the donor civ territory grants +14 devotion, +10 happiness & +4 ⚡', () => {
    const { plain, offered, result, def, wp, devotionDelta } = playPlainVsOffered((w) =>
      freePlacementTile(w.s, getCivPrayerRadiusTiles(w.s, w.civ.id, 3)),
    );
    expect(result.message).toContain('Gebet erhört');
    expect(devotionDelta).toBe(14);
    expect(offered.s.worldPoints).toBe(wp - def.cost + 4);
    const plainHappy = plain.s.citizens.filter((c) => c.civId === plain.civ.id).map((c) => c.needs.happiness);
    const offeredHappy = offered.s.citizens.filter((c) => c.civId === offered.civ.id).map((c) => c.needs.happiness);
    offeredHappy.forEach((h, i) => expect(h).toBeCloseTo(Math.min(100, plainHappy[i] + 10)));
  });

  it("playing it in a rival's territory disappoints the donor (−10), recycling costs −6", () => {
    const { offered, result, devotionDelta } = playPlainVsOffered((w) => {
      const donorRadius = getCivPrayerRadiusTiles(w.s, w.civ.id, 3);
      return freePlacementTile(
        w.s,
        [...getCivPrayerRadiusTiles(w.s, w.rival.id, 3)].filter((id) => !donorRadius.has(id)),
      );
    });
    expect(result.message).not.toContain('Gebet erhört');
    expect(devotionDelta).toBe(-10);
    expect(offered.s.chronicle.some((c) => c.text.includes('enttäuscht'))).toBe(true);

    const before = offered.civ.devotion;
    offered.engine.notifySacrificedCardRecycled(offered.civ.id, 'Frucht-Hain');
    expect(offered.civ.devotion).toBe(before - 6);
  });

  it('playing it in empty wilderness costs −4 devotion', () => {
    const { devotionDelta } = playPlainVsOffered((w) => {
      const anyRadius = new Set(w.s.civilizations.flatMap((c) => [...getCivPrayerRadiusTiles(w.s, c.id, 3)]));
      return freePlacementTile(w.s, w.s.tiles.map((t) => t.id).filter((id) => !anyRadius.has(id)));
    });
    expect(devotionDelta).toBe(-4);
  });
});
