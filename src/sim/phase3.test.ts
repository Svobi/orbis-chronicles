import { describe, expect, it } from 'vitest';
import { stepEcosystemYearly } from './ecosystem';
import { WorldEngine } from './engine';
import {
  erectHeroMonument,
  launchOrbitalSatellite,
  maybeCreateHeroMasterwork,
  maybeFoundMythForCiv,
} from './mythsAndWonders';
import { SeededRng } from './rng';

function spawnStarterCiv(engine: WorldEngine): number {
  const tile = engine.state.tiles.find(
    (t) => !t.isWater && t.biome !== 'mountain' && t.settlementId === null,
  )!;
  expect(engine.performAction('spawn_civ', tile.id).ok).toBe(true);
  return tile.id;
}

describe('Phase 3: Emergent Myths, Heroes, Wonders & Satellites', () => {
  it('founds a contextual myth/religion, creates hero masterworks & monuments, and launches Epoch-6 satellites', () => {
    const engine = new WorldEngine({ seed: 3001, subdivisions: 3 });
    spawnStarterCiv(engine);
    const rng = new SeededRng(3001);
    const civ = engine.state.civilizations[0];
    const cap = engine.state.settlements[0];

    // Emergent myth founding
    const myth = maybeFoundMythForCiv(engine.state, civ, cap, rng);
    expect(myth).not.toBeNull();
    expect(civ.mythId).toBe(myth!.id);
    expect(engine.state.myths.length).toBe(1);

    // Hero masterwork & monument on passing
    const hero = engine.state.citizens[0];
    hero.isHero = true;
    hero.heroTitle = 'Sternenweise';
    hero.age = 35;
    let created = false;
    for (let i = 0; i < 20 && !created; i++) {
      created = maybeCreateHeroMasterwork(engine.state, hero, civ, rng, 900 + i);
    }
    expect(created).toBe(true);
    expect(engine.state.masterworks.length).toBe(1);

    erectHeroMonument(engine.state, hero, cap, 950);
    expect(engine.state.monuments.length).toBe(1);
    expect(engine.state.monuments[0].heroName).toBe(hero.name);

    // Space Age orbital satellite launch
    launchOrbitalSatellite(engine.state, civ, rng, 960);
    expect(engine.state.satellites.length).toBe(1);
    const posBefore = { ...engine.state.satellites[0].pos };
    engine.step(0.5);
    const posAfter = engine.state.satellites[0].pos;
    expect(posAfter.x !== posBefore.x || posAfter.z !== posBefore.z).toBe(true);
  });

  it('builds epoch-appropriate buildings (factories in Epoch 4, solar parks in Epoch 5, spaceports in Epoch 6)', () => {
    const engine = new WorldEngine({ seed: 3002, subdivisions: 3 });
    spawnStarterCiv(engine);
    const civ = engine.state.civilizations[0];
    const cap = engine.state.settlements[0];

    civ.epoch = 4;
    cap.goods.wood = 240;
    cap.goods.stone = 240;
    cap.stockpile.wood = 240;
    cap.stockpile.stone = 240;
    cap.housingCapacity = 40;
    // This test is about buildings, not survival: keep the small starter crew fed & watered
    cap.goods.water = 400;
    cap.goods.salted_food = 400;
    // Multi-hex city: enough Bauplatz (20 per hex) for the whole epoch skyline
    cap.districtTileIds = engine.state.tiles[cap.tileId].neighbors.slice(0, 3);
    for (let i = 0; i < 100; i++) engine.step(0.5);
    expect(cap.buildings).toContain('factory');

    civ.epoch = 5;
    // 8 pioneers build slower than the old 14
    for (let i = 0; i < 160; i++) engine.step(0.5);
    expect(cap.buildings).toContain('solar_park');

    civ.epoch = 6;
    for (let i = 0; i < 130; i++) engine.step(0.5);
    expect(cap.buildings).toContain('spaceport');
    expect(engine.state.satellites.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Phase 3: Planetary Ecosystem & CO2 Climate Tipping Points', () => {
  it('raises CO2 and global temperature from industrial factories, and reduces emissions via solar parks', () => {
    const engine = new WorldEngine({ seed: 3003, subdivisions: 3 });
    spawnStarterCiv(engine);
    const cap = engine.state.settlements[0];
    const rng = new SeededRng(3003);

    // Heavy industrial factories emit CO2
    cap.buildings.push('factory', 'factory', 'factory', 'factory');
    const co2Start = engine.state.globalCo2;
    for (let y = 0; y < 5; y++) {
      stepEcosystemYearly(engine.state, rng, { onTicker: () => {} });
    }
    expect(engine.state.globalCo2).toBeGreaterThan(co2Start + 50);
    expect(engine.state.globalTempDelta).toBeGreaterThan(0.8);

    // Transition to solar parks reverses emissions!
    cap.buildings = ['campfire', 'solar_park', 'solar_park', 'solar_park', 'solar_park', 'solar_park', 'solar_park'];
    const co2Peak = engine.state.globalCo2;
    for (let y = 0; y < 5; y++) {
      stepEcosystemYearly(engine.state, rng, { onTicker: () => {} });
    }
    expect(engine.state.globalCo2).toBeLessThan(co2Peak);
  });
});
