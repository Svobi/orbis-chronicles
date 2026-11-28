import { describe, expect, it } from 'vitest';
import { createInitialDeck } from './cards';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';

function spawnCiv(engine: WorldEngine): number {
  const tile = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.settlementId === null && t.landmark === 'none',
  )!;
  expect(engine.performAction('spawn_civ', tile.id).ok).toBe(true);
  return tile.id;
}

describe('Phase 4: Cosmic Events (Spaceship Crash, Aliens, Plague & Finite Meteor Resource)', () => {
  it('spawns friendly or hostile stranded alien factions from crashed ships', () => {
    const engine = new WorldEngine({ seed: 4001, subdivisions: 3 });
    spawnCiv(engine);

    const friendly = engine.triggerCosmicEvent('ship', 'friendly_aliens');
    expect(friendly.ok).toBe(true);
    expect(engine.state.crashedShips.length).toBe(1);
    const alienCiv = engine.state.civilizations.find((c) => c.isAlien);
    expect(alienCiv).toBeDefined();
    expect(alienCiv!.alienStance).toBe('friendly');
    expect(engine.state.citizens.filter((c) => c.isAlien).length).toBe(6);

    const hostile = engine.triggerCosmicEvent('ship', 'hostile_aliens');
    expect(hostile.ok).toBe(true);
    expect(engine.state.civilizations.some((c) => c.isAlien && c.alienStance === 'hostile')).toBe(true);
  });

  it('crashes a ship with alien tech or spore plague and studies tech when intelligent enough', () => {
    const engine = new WorldEngine({ seed: 4002, subdivisions: 3 });
    spawnCiv(engine);
    const civ = engine.state.civilizations[0];

    const plague = engine.triggerCosmicEvent('ship', 'spore_plague');
    expect(plague.ok).toBe(true);
    expect(engine.state.activePlagueYears).toBeGreaterThan(0);

    const techCrash = engine.triggerCosmicEvent('ship', 'alien_tech');
    expect(techCrash.ok).toBe(true);
    const techShip = engine.state.crashedShips.find((s) => s.payload === 'alien_tech')!;
    // Move ship right next to capital so civ investigates it cleanly
    const capTile = engine.state.tiles[engine.state.settlements[0].tileId];
    techShip.tileId = capTile.neighbors[0];
    techShip.pos = { ...engine.state.tiles[techShip.tileId].center };

    // Boost civ intelligence >= 32 and advance ~5 years -> unlocks Alien Tech!
    for (const c of engine.state.citizens) c.intelligence = 55;
    for (let i = 0; i < 160; i++) engine.step(0.5);
    expect(civ.alienTechs.length).toBeGreaterThan(0);
    expect(techShip.resolved).toBe(true);
  });

  it('creates a finite starmetal meteor crater and unlocks new research when civ is smart enough', () => {
    const engine = new WorldEngine({ seed: 4003, subdivisions: 3 });
    spawnCiv(engine);
    const civ = engine.state.civilizations[0];

    const res = engine.triggerCosmicEvent('meteor');
    expect(res.ok).toBe(true);
    expect(engine.state.meteorSites.length).toBe(1);
    const site = engine.state.meteorSites[0];
    const capTile = engine.state.tiles[engine.state.settlements[0].tileId];
    const nearId = capTile.neighbors.find((id) => !engine.state.tiles[id].isWater) ?? capTile.id;
    const nearTile = engine.state.tiles[nearId];
    site.tileId = nearId;
    site.pos = { ...nearTile.center };
    nearTile.resource = 'starmetal';
    nearTile.resourceAmount = 40;

    // Smart civ researches meteor tech while depleting the finite starmetal deposit
    for (const c of engine.state.citizens) c.intelligence = 50;
    for (let i = 0; i < 160; i++) engine.step(0.5);
    expect(nearTile.resourceAmount).toBeLessThan(40);
    expect(civ.meteorTechs.length).toBeGreaterThan(0);
  });
});

describe('Phase 4: Ruins, Time-Capsule Snapshots & Save/Load Serialization', () => {
  it('seeds ancient ruins, records history snapshots, and round-trips full world + deck JSON cleanly', () => {
    const engine = new WorldEngine({ seed: 4004, planetName: 'Aethel-Save', subdivisions: 3 });
    expect(engine.state.ruins.length).toBeGreaterThan(0);
    expect(engine.state.historySnapshots.length).toBeGreaterThanOrEqual(1);

    spawnCiv(engine);
    engine.state.worldPoints = 123;
    engine.captureSnapshot('Manueller Schnappschuss');
    const deck = createInitialDeck(new SeededRng(4004), 5);

    const json = serializeSaveFile(engine.state, deck);
    const restored = deserializeSaveFile(json);

    expect(restored.world.planetName).toBe('Aethel-Save');
    expect(restored.world.worldPoints).toBe(123);
    expect(restored.world.civilizations.length).toBe(1);
    expect(restored.world.ruins.length).toBe(engine.state.ruins.length);
    expect(restored.world.historySnapshots.length).toBe(engine.state.historySnapshots.length);
    expect(restored.deck.hand.length).toBe(deck.hand.length);

    // Load into a fresh engine instance and step forward cleanly
    const engine2 = new WorldEngine({ seed: 1, subdivisions: 3 });
    engine2.loadState(restored.world);
    expect(engine2.state.planetName).toBe('Aethel-Save');
    engine2.step(1.0);
    expect(engine2.state.citizens.length).toBeGreaterThan(0);
  });
});
