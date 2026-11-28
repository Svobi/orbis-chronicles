import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_HAND_SIZE,
  FATE_CARD_BY_ID,
  addBonusCardToHand,
  consumeHandCard,
  createInitialDeck,
  getCardCount,
  getCardIdForResource,
  getCivPrayerRadiusTiles,
  normalizeDeck,
  recycleHandCard,
} from './cards';
import {
  DEPOSIT_RARITY_TIERS,
  MAX_DEPOSIT_RARITY,
  getDepositMaxCapacity,
  getDepositRarityMeta,
} from './data/economyCatalog';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { Tile } from './types';

function spawnCiv(seed: number) {
  const engine = new WorldEngine({ seed, planetType: 'earthlike', planetSize: 'small' });
  const land = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
  expect(engine.performAction('spawn_civ', land[Math.floor(land.length / 3)].id).ok).toBe(true);
  return { engine, civ: engine.state.civilizations[0], cap: engine.state.settlements[0] };
}

function freeTileInSet(engine: WorldEngine, candidates: Iterable<number>): Tile {
  for (const id of candidates) {
    const t = engine.state.tiles[id];
    if (!t.isWater && t.resource === 'none' && t.settlementId === null && t.landmark === 'none' && t.biome !== 'mountain') {
      return t;
    }
  }
  throw new Error('No free land tile found');
}

describe('Per-Civ Card Stacking & Requesting Settlement Metadata', () => {
  it('uses DEFAULT_MAX_HAND_SIZE = 8 and maps deposit resources to card ids', () => {
    expect(DEFAULT_MAX_HAND_SIZE).toBe(8);
    expect(getCardIdForResource('berries')).toBe('card_berries');
    expect(getCardIdForResource('freshwater')).toBe('card_freshwater');
    expect(getCardIdForResource('forest')).toBe('card_forest');
    expect(getCardIdForResource('iron')).toBe('card_iron');
    expect(getCardIdForResource('bees')).toBe('card_bees');
    expect(getCardIdForResource('none')).toBeNull();
  });

  it('stacks identical (defId + offeredByCivId) cards into 1 slot while separating different civs', () => {
    const rng = new SeededRng(101);
    let deck = createInitialDeck(rng);
    expect(deck.maxHandSize).toBe(8);

    // Two identical cards from Civ 1 (Solari) -> stack count = 2 on 1 slot
    deck = addBonusCardToHand(deck, 'card_berries', false, {
      civId: 1,
      civName: 'Solari',
      civColor: '#f5b942',
      settlementId: 10,
      settlementName: 'Aurelruh',
      reason: '🍞 Bittet um Nahrung',
    });
    deck = addBonusCardToHand(deck, 'card_berries', true, {
      civId: 1,
      civName: 'Solari',
      civColor: '#f5b942',
      settlementId: 11,
      settlementName: 'Sonnenhain',
      reason: '🍞 Bittet um Nahrung',
    });

    // Identical card from Civ 2 (Vael) -> separate per-civ stack
    deck = addBonusCardToHand(deck, 'card_berries', false, {
      civId: 2,
      civName: 'Vael',
      civColor: '#67d4f1',
      settlementId: 20,
      settlementName: 'Vaelport',
    });

    const berryStacks = deck.hand.filter((h) => h.defId === 'card_berries');
    expect(berryStacks).toHaveLength(2);

    const solariStack = berryStacks.find((h) => h.offeredByCivId === 1)!;
    const vaelStack = berryStacks.find((h) => h.offeredByCivId === 2)!;
    expect(getCardCount(solariStack)).toBe(2);
    expect(solariStack.blessed).toBe(true);
    expect(solariStack.offeredBySettlementId).toBe(11);
    expect(solariStack.offeredBySettlementName).toBe('Sonnenhain');
    expect(getCardCount(vaelStack)).toBe(1);

    // Decrementing Solari stack by 1 leaves count = 1 on the same slot
    deck = consumeHandCard(deck, solariStack.uid, 1);
    const remainingSolari = deck.hand.find((h) => h.uid === solariStack.uid)!;
    expect(remainingSolari).toBeDefined();
    expect(getCardCount(remainingSolari)).toBe(1);

    // Recycling removes the last card from the stack
    const recycled = recycleHandCard(deck, solariStack.uid);
    expect(recycled.ok).toBe(true);
    expect(recycled.deck.hand.some((h) => h.uid === solariStack.uid)).toBe(false);
    expect(recycled.deck.hand.some((h) => h.uid === vaelStack.uid)).toBe(true);
  });

  it('tracks the specific requesting settlement during card discovery & sacrifice', () => {
    const { engine, civ, cap } = spawnCiv(2025);
    const s = engine.state;
    const farTile = s.tiles.find(
      (t) =>
        !t.isWater &&
        t.biome !== 'mountain' &&
        t.settlementId === null &&
        !s.tiles[cap.tileId].neighbors.includes(t.id),
    )!;
    // Add a second settlement that specifically suffers a water shortage
    const secondSettlement = {
      ...cap,
      id: 999,
      name: 'Quellbrück',
      tileId: farTile.id,
      districtTileIds: [],
      isCapital: false,
      shortages: ['💧 Trinkwasser knapp'],
      goods: { water: 0, food: 50 },
      chronicle: [],
      tradeLog: [],
    };
    farTile.settlementId = secondSettlement.id;
    farTile.ownerCivId = civ.id;
    s.settlements.push(secondSettlement);
    cap.shortages = [];
    cap.goods.water = 80;
    cap.goods.food = 80;

    civ.epoch = 1;
    civ.devotion = 90;
    civ.cardDiscoveryProgress = 99.9;

    const received: { id: string; settlementId?: number; settlementName?: string }[] = [];
    engine.onCardSacrificed = (id, _c, _b, _r, settlementId, settlementName) => {
      received.push({ id, settlementId, settlementName });
    };

    for (let i = 0; i < 50 && received.length === 0; i++) {
      cap.goods.water = 80;
      cap.goods.food = 80;
      secondSettlement.shortages = ['💧 Trinkwasser knapp'];
      civ.devotion = 90;
      engine.step(0.5);
    }

    expect(received.length).toBeGreaterThan(0);
    if (received[0].id === 'card_freshwater') {
      expect(received[0].settlementId).toBe(999);
      expect(received[0].settlementName).toBe('Quellbrück');
    }
  });
});

describe('6-Tier Deposit Rarity System', () => {
  it('defines 6 rarity tiers (0..5) with 1/2/4/8/16 card costs and scaled capacities', () => {
    expect(MAX_DEPOSIT_RARITY).toBe(5);
    expect(DEPOSIT_RARITY_TIERS.map((t) => t.cardsRequired)).toEqual([0, 1, 2, 4, 8, 16]);
    expect(DEPOSIT_RARITY_TIERS.map((t) => t.yieldMult)).toEqual([1.0, 1.6, 2.4, 3.6, 5.5, 8.5]);
    expect(DEPOSIT_RARITY_TIERS.map((t) => t.capMult)).toEqual([1.0, 1.35, 1.75, 2.3, 3.0, 4.0]);

    expect(getDepositMaxCapacity('berries')).toBe(55);
    expect(getDepositMaxCapacity('berries', 0)).toBe(55);
    expect(getDepositMaxCapacity('berries', 5)).toBe(Math.round(55 * 4.0));
    expect(getDepositRarityMeta(99).tier).toBe(5);
    expect(getDepositRarityMeta(-3).tier).toBe(0);
  });

  it('upgrades a deposit cleanly from tier 0 through 5, rejects tier > 5, and skips overwrite warning', () => {
    const { engine, civ } = spawnCiv(3030);
    const s = engine.state;
    s.worldPoints = 500;
    civ.devotion = 50;

    const target = freeTileInSet(engine, getCivPrayerRadiusTiles(s, civ.id, 3));
    expect(engine.performAction('spawn_berries', target.id).ok).toBe(true);
    expect(target.resource).toBe('berries');
    expect(target.depositRarity ?? 0).toBe(0);

    // Same-resource card on an upgradable deposit must NOT trigger overwrite warning
    expect(engine.getOverwriteWarning('spawn_berries', target.id)).toBeNull();
    // Different food/water card still warns
    expect(engine.getOverwriteWarning('spawn_salt', target.id)).toMatch(/Beeren/);

    // Mismatched card rejected
    const wrongRes = engine.upgradeDepositRarity(target.id, 'card_iron');
    expect(wrongRes.ok).toBe(false);

    // Upgrade 0 -> 1 -> 2 -> 3 -> 4 -> 5
    const cardCost = FATE_CARD_BY_ID.get('card_berries')!.cost;
    for (let nextTier = 1; nextTier <= MAX_DEPOSIT_RARITY; nextTier++) {
      const wpBefore = s.worldPoints;
      const res = engine.upgradeDepositRarity(target.id, 'card_berries', civ.id);
      expect(res.ok).toBe(true);
      expect(res.message).toContain('Gebet erhört');
      expect(target.depositRarity).toBe(nextTier);
      expect(target.resourceAmount).toBe(getDepositMaxCapacity('berries', nextTier));
      expect(s.worldPoints).toBe(wpBefore - cardCost + 4);
    }

    // Rejects upgrade above tier 5
    const overMax = engine.upgradeDepositRarity(target.id, 'card_berries', civ.id);
    expect(overMax.ok).toBe(false);
    expect(target.depositRarity).toBe(5);
  });

  it('multiplies citizen harvest output by rarity yieldMult and resets rarity when animals go extinct', () => {
    const { engine, civ } = spawnCiv(4040);
    const s = engine.state;
    const tile = s.tiles.find((t) => !t.isWater && t.settlementId === null && t.ownerCivId === null && t.biome !== 'mountain')!;
    tile.resource = 'iron';
    tile.resourceAmount = getDepositMaxCapacity('iron', 5);
    tile.depositRarity = 5; // 8.5x yieldMult

    const citizen = s.citizens.find((c) => c.civId === civ.id)!;
    citizen.tileId = tile.id;
    citizen.pos = { ...tile.center };
    citizen.targetTileId = null;
    citizen.carrying = null;
    citizen.state = 'gather';
    citizen.workTimer = 0.001;
    citizen.needs.energy = 100;

    engine.step(0.05);
    const updatedCitizen = s.citizens.find((c) => c.id === citizen.id)!;
    expect(updatedCitizen.carrying?.kind).toBe('metal');
    // Base iron yield (3) * early mastery (~0.38) * 8.5 rarityMult > base without rarity (~1)
    expect(updatedCitizen.carrying!.amount).toBeGreaterThanOrEqual(8);

    // Extinct animal deposit resets depositRarity to 0
    const herdTile = s.tiles.find(
      (t) => !t.isWater && t.settlementId === null && t.ownerCivId === null && t.biome !== 'mountain' && t.id !== tile.id,
    )!;
    herdTile.resource = 'wild_game';
    herdTile.resourceAmount = 1;
    herdTile.depositRarity = 3;

    const hunter = s.citizens.find((c) => c.civId === civ.id && c.id !== citizen.id)!;
    hunter.tileId = herdTile.id;
    hunter.pos = { ...herdTile.center };
    hunter.targetTileId = null;
    hunter.carrying = null;
    hunter.state = 'gather';
    hunter.workTimer = 0.001;
    hunter.needs.energy = 100;

    engine.step(0.05);
    expect(herdTile.resource).toBe('none');
    expect(herdTile.depositRarity).toBe(0);
  });

  it('round-trips tile.depositRarity, HandCard.count & offeredBySettlementId through save/load', () => {
    const { engine } = spawnCiv(5050);
    const s = engine.state;
    s.worldPoints = 200;
    const tile = s.tiles.find((t) => !t.isWater && t.settlementId === null && t.biome !== 'mountain')!;
    expect(engine.performAction('spawn_forest', tile.id).ok).toBe(true);
    expect(engine.upgradeDepositRarity(tile.id, 'card_forest').ok).toBe(true);
    expect(tile.depositRarity).toBe(1);

    let deck = createInitialDeck(new SeededRng(1));
    deck = addBonusCardToHand(deck, 'card_forest', false, {
      civId: 1,
      civName: 'Aurelia',
      civColor: '#67d4f1',
      settlementId: 42,
      settlementName: 'Waldwacht',
    });
    deck = addBonusCardToHand(deck, 'card_forest', false, {
      civId: 1,
      civName: 'Aurelia',
      civColor: '#67d4f1',
      settlementId: 42,
      settlementName: 'Waldwacht',
    });

    const json = serializeSaveFile(s, deck);
    const loaded = deserializeSaveFile(json);
    expect(loaded.world.tiles[tile.id].depositRarity).toBe(1);

    const restoredStack = loaded.deck.hand.find((h) => h.defId === 'card_forest')!;
    expect(getCardCount(restoredStack)).toBe(2);
    expect(restoredStack.offeredBySettlementId).toBe(42);
    expect(restoredStack.offeredBySettlementName).toBe('Waldwacht');

    // Legacy save without depositRarity defaults cleanly to 0
    const legacy = JSON.parse(json);
    delete legacy.world.tiles[tile.id].depositRarity;
    const migrated = deserializeSaveFile(JSON.stringify(legacy));
    expect(migrated.world.tiles[tile.id].depositRarity).toBe(0);

    // normalizeDeck preserves stack count & settlement metadata
    const norm = normalizeDeck(loaded.deck);
    expect(getCardCount(norm.hand.find((h) => h.defId === 'card_forest')!)).toBe(2);
  });
});
