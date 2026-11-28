import { describe, expect, it } from 'vitest';
import { consumeHandCard, createInitialDeck } from './cards';
import { WorldEngine } from './engine';
import { buildGeodesicSphere } from './geodesic';
import { SeededRng } from './rng';
import { len3 } from './vec3';

/** Survival mortality is real: keep basic water & food stocked so this test exercises its own mechanic. */
function provisionBasics(engine: WorldEngine): void {
  for (const st of engine.state.settlements) {
    if ((st.goods.water ?? 0) < 20) st.goods.water = 40;
    if ((st.goods.food ?? 0) < 20) st.goods.food = 40;
  }
}

describe('Geodesic Sphere Topology', () => {
  it('builds a closed Goldberg polyhedron with 12 pentagons and symmetric neighbors', () => {
    const sphere = buildGeodesicSphere(3);
    expect(sphere.cells.length).toBe(642);

    let pentagons = 0;
    let hexagons = 0;
    for (const cell of sphere.cells) {
      expect(Math.abs(len3(cell.center) - 1)).toBeLessThan(1e-5);
      if (cell.isPentagon) {
        pentagons++;
        expect(cell.neighbors.length).toBe(5);
        expect(cell.corners.length).toBe(5);
      } else {
        hexagons++;
        expect(cell.neighbors.length).toBe(6);
        expect(cell.corners.length).toBe(6);
      }
      for (const nId of cell.neighbors) {
        expect(sphere.cells[nId].neighbors).toContain(cell.id);
      }
    }
    expect(pentagons).toBe(12);
    expect(hexagons).toBe(630);
  });

  it('produces 2,562 cells at subdivision 4', () => {
    const sphere = buildGeodesicSphere(4);
    expect(sphere.cells.length).toBe(2562);
  });
});

function spawnFirstCiv(engine: WorldEngine): number {
  const startTile = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.settlementId === null,
  )!;
  const res = engine.performAction('spawn_civ', startTile.id);
  expect(res.ok).toBe(true);
  return startTile.id;
}

describe('WorldEngine Phase 1 Simulation', () => {
  it('initializes deterministically as an uninhabited planet until the player places the first civ for free', () => {
    const a = new WorldEngine({ seed: 4242, planetName: 'Aethel', planetType: 'earthlike', subdivisions: 3 });
    const b = new WorldEngine({ seed: 4242, planetName: 'Aethel', planetType: 'earthlike', subdivisions: 3 });

    expect(a.state.tiles.length).toBe(642);
    expect(a.state.civilizations.length).toBe(0);
    expect(a.state.settlements.length).toBe(0);
    expect(a.state.citizens.length).toBe(0);
    expect(a.state.worldPoints).toBe(0);
    expect(a.state.pointsPerYear).toBe(0);

    // Stepping an empty planet must generate 0 points!
    a.step(2.0);
    expect(a.state.worldPoints).toBe(0);
    expect(a.state.pointsPerYear).toBe(0);

    const pointsBefore = a.state.worldPoints;
    const tileId = spawnFirstCiv(a);
    b.performAction('spawn_civ', tileId);

    // First civilization placement is free and spawns 8 deterministic pioneers
    expect(a.state.worldPoints).toBe(pointsBefore);
    expect(a.state.civilizations.length).toBe(1);
    expect(a.state.settlements.length).toBe(1);
    expect(a.state.citizens.length).toBe(8);
    expect(a.state.civilizations[0].name).toBe(b.state.civilizations[0].name);
    expect(a.state.settlements[0].tileId).toBe(b.state.settlements[0].tileId);

    // Once living, the civilization generates World Points scaled by size & happiness!
    a.step(1.0);
    expect(a.state.pointsPerYear).toBeGreaterThan(2);
    expect(a.state.civilizations[0].pointsPerYear).toBeGreaterThan(2);
    expect(a.state.worldPoints).toBeGreaterThan(0);
  });

  it('runs 300 simulated seconds cleanly without NaN and grows footpaths, world points & buildings', () => {
    const engine = new WorldEngine({ seed: 1337, planetType: 'earthlike', subdivisions: 3 });
    spawnFirstCiv(engine);
    const startPoints = engine.state.worldPoints;
    const startYear = engine.state.year;

    for (let i = 0; i < 600; i++) {
      provisionBasics(engine);
      engine.step(0.5);
    }

    expect(engine.state.year).toBeGreaterThan(startYear + 10);
    expect(engine.state.worldPoints).toBeGreaterThan(startPoints);
    expect(Number.isNaN(engine.state.worldPoints)).toBe(false);
    expect(engine.state.citizens.length).toBeGreaterThan(0);

    // Every citizen stays cleanly on the unit sphere with valid stats
    for (const c of engine.state.citizens) {
      expect(Math.abs(len3(c.pos) - 1)).toBeLessThan(1e-3);
      expect(Number.isNaN(c.needs.happiness)).toBe(false);
      expect(c.thought.length).toBeGreaterThan(3);
    }

    // Emergent footpaths should appear around the settlement
    const wornTiles = engine.state.tiles.filter((t) => t.roadWear > 0.05);
    expect(wornTiles.length).toBeGreaterThan(1);
  });

  it('supports terraforming, resource spawning, spawning new civs & gifting everyday items', () => {
    const engine = new WorldEngine({ seed: 9001, planetType: 'earthlike', subdivisions: 3 });
    spawnFirstCiv(engine);
    engine.state.worldPoints = 500;

    // Raise a mountain on a free non-settlement tile
    const freeLand = engine.state.tiles.find(
      (t) => !t.isWater && t.settlementId === null && t.biome !== 'mountain',
    )!;
    const mRes = engine.performAction('raise_mountain', freeLand.id);
    expect(mRes.ok).toBe(true);
    expect(freeLand.biome).toBe('mountain');
    expect(freeLand.landmark).toBe('mountain_peak');

    // Spawn a second civilization
    const civTile = engine.state.tiles.find(
      (t) => !t.isWater && t.settlementId === null && t.biome !== 'mountain' && t.id !== freeLand.id,
    )!;
    const cRes = engine.performAction('spawn_civ', civTile.id);
    expect(cRes.ok).toBe(true);
    expect(engine.state.civilizations.length).toBe(2);
    expect(engine.state.citizens.filter((c) => c.civId === engine.state.civilizations[1].id).length).toBe(8);

    // Place a donkey pickup near the first civilization -> must wait on tile until discovered!
    const capTileId = engine.state.settlements[0].tileId;
    const gRes = engine.performAction('give_donkey', capTileId);
    expect(gRes.ok).toBe(true);
    expect(engine.state.pickups.length).toBe(1);
    expect(engine.state.pickups[0].itemId).toBe('donkey');
    expect(engine.state.civilizations[0].knownItems).not.toContain('donkey');

    // Simulate ticks so a local citizen discovers & claims the placed donkey!
    for (let i = 0; i < 40; i++) engine.step(0.2);
    expect(engine.state.pickups.length).toBe(0);
    expect(engine.state.civilizations[0].knownItems).toContain('donkey');
    const equippedCount = engine.state.citizens.filter(
      (c) => c.civId === engine.state.civilizations[0].id && c.equipment.includes('donkey'),
    ).length;
    expect(equippedCount).toBeGreaterThan(0);

    // Poke & favorite & rename citizen
    const target = engine.state.citizens[0];
    engine.pokeCitizen(target.id);
    expect(target.pokeFlash).toBeGreaterThan(0);
    engine.toggleFavorite(target.id);
    expect(target.isFavorite).toBe(true);
    engine.renameTarget({ kind: 'citizen', id: target.id }, 'Bram Sternenwanderer');
    expect(target.name).toBe('Bram Sternenwanderer');
  });

  it('prevents spending world points when balance is insufficient', () => {
    const engine = new WorldEngine({ seed: 77, subdivisions: 3 });
    engine.state.worldPoints = 5;
    const freeLand = engine.state.tiles.find((t) => !t.isWater && t.settlementId === null)!;
    const res = engine.performAction('raise_mountain', freeLand.id);
    expect(res.ok).toBe(false);
    expect(engine.state.worldPoints).toBe(5);
  });
});

describe('Fate Card Hand (Epoch-Based Discovery)', () => {
  it('starts with only the free First Civ card, an 8-card hand limit and no annual draft', () => {
    const rng = new SeededRng(2026);
    const deck = createInitialDeck(rng);
    expect(deck.hand.length).toBe(1);
    expect(deck.hand[0].defId).toBe('card_first_civ');
    expect(deck.maxHandSize).toBe(8);

    const played = consumeHandCard(deck, deck.hand[0].uid);
    expect(played.hand.length).toBe(0);
    expect(played.claimedUniqueIds).toContain('card_first_civ');
  });
});

describe('Favoritism, Jealousy & Special Card Sacrifices', () => {
  it('boosts devotion for a favored civ while making other civs slightly jealous', () => {
    const engine = new WorldEngine({ seed: 5151, subdivisions: 3 });
    spawnFirstCiv(engine);
    engine.state.worldPoints = 300;
    const secondTile = engine.state.tiles.find(
      (t) => !t.isWater && t.settlementId === null && t.biome !== 'mountain',
    )!;
    expect(engine.performAction('spawn_civ', secondTile.id).ok).toBe(true);
    expect(engine.state.civilizations.length).toBe(2);

    const [civA, civB] = engine.state.civilizations;
    const devABefore = civA.devotion;
    const devBBefore = civB.devotion;

    // Favor civA by spawning berries right next to its capital (city hexes themselves are protected)
    const capATile = engine.state.tiles[engine.state.settlements.find((s) => s.civId === civA.id)!.tileId];
    const capBTile = engine.state.tiles[engine.state.settlements.find((s) => s.civId === civB.id)!.tileId];
    const favorTile = engine.state.tiles.find(
      (t) =>
        !t.isWater &&
        t.settlementId === null &&
        capATile.neighbors.includes(t.id) &&
        !capBTile.neighbors.includes(t.id),
    ) ?? capATile.neighbors.map((id) => engine.state.tiles[id]).find((t) => !t.isWater && t.settlementId === null)!;
    expect(engine.performAction('spawn_berries', favorTile.id).ok).toBe(true);

    expect(civA.devotion).toBeGreaterThan(devABefore);
    expect(civB.devotion).toBeLessThan(devBBefore);
    expect(civB.devotionReasons[0].label).toContain('Eifersucht');
  });

  it('sacrifices a civilization held special card to the player once devotion >= 75', () => {
    const engine = new WorldEngine({ seed: 8080, subdivisions: 3 });
    spawnFirstCiv(engine);
    const civ = engine.state.civilizations[0];
    civ.heldCardIds.push('card_monolith');
    civ.devotion = 82;

    const received: string[] = [];
    engine.onCardSacrificed = (cardId) => received.push(cardId);

    // Advance just past one full game year (22 sim seconds)
    for (let i = 0; i < 48; i++) engine.step(0.5);

    expect(received).toContain('card_monolith');
    expect(civ.heldCardIds).not.toContain('card_monolith');
    expect(civ.sacrificesCount).toBeGreaterThanOrEqual(1);
  });
});
