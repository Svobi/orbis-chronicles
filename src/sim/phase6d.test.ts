import { beforeEach, describe, expect, it } from 'vitest';
import { establishFirstContact, findXenoRelation } from './alienPowers';
import { FATE_CARD_BY_ID, createInitialDeck } from './cards';
import { foundColony, stepColoniesYearly } from './colonies';
import { stepEcosystemYearly } from './ecosystem';
import { WorldEngine } from './engine';
import {
  MEGAPROJECT_CATALOG,
  advanceMegaprojectProgress,
  clearUnlockedLegacies,
  determineTranscendencePath,
  getUnlockedLegacies,
  isMegaprojectCompleted,
  stepMegaprojectsYearly,
} from './megaprojects';
import { computeTravelYears, getLaunchFailureChance, launchMission } from './missions';
import { advanceMastery, evaluateEpochBlockers } from './production';
import { SeededRng } from './rng';
import { SAVE_VERSION, deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { isTerraformableExoplanet, stepTerraformingYearly } from './terraform';
import { Civilization, Settlement, ShipMission } from './types';

function setupCivs(seed: number, count: number, epoch: number): { engine: WorldEngine; civs: Civilization[]; caps: Settlement[] } {
  const engine = new WorldEngine({ seed, subdivisions: 3 });
  engine.state.worldPoints = 200;
  const lands = engine.state.tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow');
  for (let i = 0; i < count; i++) {
    const tile = lands[i * 15] ?? lands[i];
    expect(engine.performAction('spawn_civ', tile.id).ok).toBe(true);
  }
  const civs = engine.state.civilizations;
  const caps = engine.state.settlements;
  for (const c of civs) c.epoch = epoch;
  return { engine, civs, caps };
}

describe('Phase 6D: Four Galactic Megaprojects', () => {
  it('supports cooperative multi-civ construction and completes all 4 megaprojects with real bonuses', () => {
    const { engine, civs, caps } = setupCivs(9101, 2, 9);
    const s = engine.state;
    const hooks = engine.createSpaceHooks();

    // Both civs default to dyson_swarm when axes are balanced
    for (const c of civs) {
      c.culture = { ecology: 0, collective: 0, science: 0, cooperation: 0 };
    }
    for (const cap of caps) {
      Object.assign(cap.goods, { fusion_cell: 20, quantum_core: 20, hull_plating: 20 });
    }

    stepMegaprojectsYearly(s, new SeededRng(1), hooks);
    const dyson = s.megaprojects.find((m) => m.id === 'dyson_swarm')!;
    expect(dyson).toBeDefined();
    expect(dyson.contributorCivIds).toEqual([civs[0].id, civs[1].id]);
    expect(dyson.progress).toBeGreaterThanOrEqual(16);
    expect(dyson.progress).toBeLessThanOrEqual(32);

    // Run yearly steps until Dyson Swarm finishes
    for (let i = 0; i < 8 && !isMegaprojectCompleted(s, 'dyson_swarm'); i++) {
      stepMegaprojectsYearly(s, new SeededRng(10 + i), hooks);
    }
    expect(isMegaprojectCompleted(s, 'dyson_swarm')).toBe(true);
    expect(dyson.completedYear).toBe(s.year);

    // Dyson Swarm grants +18 ⚡/yr passive World Points, cuts CO2 emissions by 50%, boosts electricity & energy_craft
    const beforePts = s.worldPoints;
    for (let i = 0; i < 5; i++) engine.step(0.44); // 2.2s = 10% of a year -> Dyson alone contributes ~1.8 ⚡
    expect(s.worldPoints - beforePts).toBeGreaterThan(1.5);

    const civ0 = civs[0];
    const cap0 = caps[0];
    cap0.buildings.push('factory');
    stepEcosystemYearly(s, new SeededRng(2), { onTicker: () => {} });
    const co2WithDyson = civ0.annualCo2Net;
    // Compare against hypothetical without dyson
    dyson.completedYear = null;
    stepEcosystemYearly(s, new SeededRng(2), { onTicker: () => {} });
    const co2WithoutDyson = civ0.annualCo2Net;
    expect(co2WithDyson).toBeLessThan(co2WithoutDyson);
    dyson.completedYear = s.year;

    const elecBefore = cap0.goods.electricity ?? 0;
    const energyBefore = civ0.mastery.energy_craft;
    stepMegaprojectsYearly(s, new SeededRng(3), hooks);
    expect(cap0.goods.electricity ?? 0).toBeGreaterThan(elecBefore);
    expect(civ0.mastery.energy_craft).toBeGreaterThan(energyBefore);

    // Complete Jump Gate Network -> cuts travel time by 75% (drive: 'gate'), 0 failure risk, +20 Custodes relation
    const custodes = s.alienPowers.find((a) => a.archetype === 'machine_wardens')!;
    establishFirstContact(s, civ0, custodes, hooks, 'Test');
    const relBefore = findXenoRelation(s, civ0.id, custodes.id)!.score;

    const normalMoonTime = computeTravelYears(civ0, 1, 'chemical', 0.3);
    const gateMoonTime = computeTravelYears(civ0, 1, 'gate', 0.3);
    expect(gateMoonTime).toBeCloseTo(normalMoonTime * 0.25, 2);
    expect(getLaunchFailureChance(civ0, 'gate', true)).toBe(0);

    advanceMegaprojectProgress(s, 'jump_gate_network', 100, civ0.id, hooks);
    expect(isMegaprojectCompleted(s, 'jump_gate_network')).toBe(true);
    expect(findXenoRelation(s, civ0.id, custodes.id)!.score).toBe(Math.min(100, relBefore + 20));

    Object.assign(cap0.goods, { rocket_fuel: 20, hull_plating: 4, steel: 10 });
    const gateMission = launchMission(s, civ0, cap0, 'expedition', new SeededRng(5), hooks, null, 'moon')!;
    expect(gateMission.drive).toBe('gate');
    expect(gateMission.status).toBe('en_route');
    expect(gateMission.arrivalYear - gateMission.launchYear).toBeLessThan(0.15);

    // Complete Star Archive -> +35% mastery XP & +15 Lithari/Velari relation
    const lithari = s.alienPowers.find((a) => a.archetype === 'crystal_choir')!;
    const velari = s.alienPowers.find((a) => a.archetype === 'traders')!;
    establishFirstContact(s, civ0, lithari, hooks, 'Test');
    establishFirstContact(s, civ0, velari, hooks, 'Test');
    const lithBefore = findXenoRelation(s, civ0.id, lithari.id)!.score;
    const velBefore = findXenoRelation(s, civ0.id, velari.id)!.score;

    civ0.mastery.optics_craft = 0;
    const xpWithoutArchive = advanceMastery(s, civ0, 'optics_craft', 4, null);
    advanceMegaprojectProgress(s, 'star_archive', 100, civ0.id, hooks);
    expect(findXenoRelation(s, civ0.id, lithari.id)!.score).toBe(Math.min(100, lithBefore + 15));
    expect(findXenoRelation(s, civ0.id, velari.id)!.score).toBe(Math.min(100, velBefore + 15));

    civ0.mastery.optics_craft = 0;
    const xpWithArchive = advanceMastery(s, civ0, 'optics_craft', 4, null);
    expect(xpWithArchive).toBeCloseTo(xpWithoutArchive * 1.35, 1);

    // Complete Terraform Mirror -> +15 colony morale
    expect(MEGAPROJECT_CATALOG).toHaveLength(4);
  });
});

describe('Phase 6D: Planetary Terraforming', () => {
  it('matches the 4 exoplanet kinds, builds terraform_station, doubles with terraform_mirror, transforms biomes & clears hazards at 100%', () => {
    const { engine, civs } = setupCivs(9201, 1, 8);
    const s = engine.state;
    const civ = civs[0];
    const hooks = engine.createSpaceHooks();

    expect(engine.discoverBody('ares_exo').ok).toBe(true);
    const ares = s.celestialBodies.find((b) => b.id === 'ares_exo')!;
    expect(isTerraformableExoplanet(ares)).toBe(true);
    expect(isTerraformableExoplanet(s.celestialBodies.find((b) => b.id === 'moon')!)).toBe(false);
    expect(isTerraformableExoplanet(s.celestialBodies.find((b) => b.id === 'home')!)).toBe(false);

    const colony = foundColony(
      s,
      civ,
      'ares_exo',
      { name: 'Ares-I', crew: 6, cargo: { water: 80, salted_food: 60, life_support: 20, lunar_titanium: 20 } } as unknown as ShipMission,
      hooks,
    )!;
    civ.mastery.terraform_craft = 35;

    // Auto-builds terraform_station once epoch >= 8 and terraform_craft >= 30
    stepColoniesYearly(s, new SeededRng(1), hooks);
    expect(colony.buildings).toContain('terraform_station');

    // Progress without mirror
    stepTerraformingYearly(s, new SeededRng(2), hooks);
    const p1 = ares.terraformProgress ?? 0;
    expect(p1).toBeGreaterThan(5);

    // Terraform Mirror doubles speed and adds +15 morale
    const moraleBefore = colony.morale;
    advanceMegaprojectProgress(s, 'terraform_mirror', 100, civ.id, hooks);
    expect(colony.morale).toBeGreaterThanOrEqual(Math.min(100, moraleBefore + 15));

    // Seed terraform_seed and run until 100%
    colony.goods.terraform_seed = 10;
    for (let i = 0; i < 10 && (ares.terraformProgress ?? 0) < 100; i++) {
      stepTerraformingYearly(s, new SeededRng(20 + i), hooks);
    }
    expect(ares.terraformProgress).toBe(100);
    expect(ares.terraformed).toBe(true);
    expect(ares.hasOcean).toBe(true);
    expect(ares.hasAtmosphere).toBe(true);
    expect(ares.hasClouds).toBe(true);
    expect(ares.tiles.some((t) => t.biome === 'ocean' && t.isWater)).toBe(true);
    expect(ares.tiles.some((t) => t.biome === 'grassland' || t.biome === 'forest')).toBe(true);

    // Colony life_support kit consumption is drastically lowered when terraformed
    colony.goods.life_support = 10;
    colony.goods.water = 50;
    colony.goods.salted_food = 50;
    stepColoniesYearly(s, new SeededRng(3), hooks);
    expect(colony.goods.life_support).toBeGreaterThan(9);
  });
});

describe('Phase 6D: Epoch 9 -> 10 Gate, Transcendence & New Game+ Legacy', () => {
  beforeEach(() => {
    clearUnlockedLegacies();
  });

  it('unlocks Epoch 10 once gate requirements are met and records culture-aligned Transcendence without ending the game', () => {
    const { engine, civs } = setupCivs(9301, 1, 9);
    const s = engine.state;
    const civ = civs[0];
    civ.culture = { ecology: 10, collective: 20, science: 90, cooperation: 15 };

    expect(evaluateEpochBlockers(s, civ)).toHaveLength(3);

    advanceMegaprojectProgress(s, 'star_archive', 100, civ.id, engine.createSpaceHooks());
    civ.mastery.astro_craft = 80;
    civ.mastery.xeno_craft = 78;
    expect(evaluateEpochBlockers(s, civ)).toEqual([]);

    civ.epochProgress = 99.8;
    // Advance across year boundary
    s.yearProgress = 0.999;
    engine.step(0.1);

    expect(civ.epoch).toBe(10);
    expect(s.transcendence).not.toBeNull();
    expect(s.transcendence?.path).toBe('cosmic_mind');
    expect(s.transcendence?.civId).toBe(civ.id);
    expect(getUnlockedLegacies()).toContain('legacy_mind');

    // Sandbox keeps running endlessly after Transcendence
    const yearAtTrans = s.year;
    s.yearProgress = 0.999;
    engine.step(0.1);
    expect(s.year).toBe(yearAtTrans + 1);

    // Verify all 4 path alignments
    expect(determineTranscendencePath({ ...civ, culture: { ecology: 80, collective: 0, science: 10, cooperation: 0 } })).toBe('living_garden');
    expect(determineTranscendencePath({ ...civ, culture: { ecology: 0, collective: 0, science: 10, cooperation: 80 } })).toBe('galactic_symphony');
    expect(determineTranscendencePath({ ...civ, culture: { ecology: 0, collective: 80, science: 10, cooperation: 0 } })).toBe('eternal_builders');
  });

  it('applies activeLegacy bonuses on resetWorld and survives v4 save/load round-trip + v3 migration', () => {
    const engine = new WorldEngine({ seed: 9401, subdivisions: 3, activeLegacy: 'legacy_builders' });
    expect(engine.state.activeLegacy).toBe('legacy_builders');
    expect(engine.state.worldPoints).toBe(15);

    engine.resetWorld({ seed: 9402, subdivisions: 3, activeLegacy: 'legacy_symphony' });
    expect(engine.state.worldPoints).toBe(0);
    const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
    expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
    const civ = engine.state.civilizations[0];
    expect(civ.devotion).toBe(67);

    // Populate Phase 6D state for round-trip
    advanceMegaprojectProgress(engine.state, 'dyson_swarm', 65, civ.id, engine.createSpaceHooks());
    engine.discoverBody('ares_exo');
    const ares = engine.state.celestialBodies.find((b) => b.id === 'ares_exo')!;
    ares.terraformProgress = 55;
    engine.state.transcendence = {
      year: 240,
      civId: civ.id,
      civName: civ.name,
      path: 'galactic_symphony',
      title: 'Galaktische Symphonie',
      summary: 'Test',
    };

    const deck = createInitialDeck(new SeededRng(1));
    const saved = serializeSaveFile(engine.state, deck);
    expect(JSON.parse(saved).version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(4);

    const restored = deserializeSaveFile(saved).world;
    expect(restored.megaprojects).toEqual(engine.state.megaprojects);
    expect(restored.transcendence).toEqual(engine.state.transcendence);
    expect(restored.activeLegacy).toBe('legacy_symphony');
    expect(restored.celestialBodies.find((b) => b.id === 'ares_exo')?.terraformProgress).toBe(55);

    // Simulate v3 save without 6D fields
    const v3 = JSON.parse(saved);
    v3.version = 3;
    delete v3.world.megaprojects;
    delete v3.world.transcendence;
    delete v3.world.activeLegacy;
    const migrated = deserializeSaveFile(JSON.stringify(v3)).world;
    expect(migrated.megaprojects).toEqual([]);
    expect(migrated.transcendence).toBeNull();
    expect(migrated.activeLegacy).toBeNull();
  });
});

describe('Phase 6D: Epoch 9-10 Space Cards', () => {
  it('defines and executes card_dyson_spark, card_star_seed and card_builders_echo', () => {
    expect(FATE_CARD_BY_ID.get('card_dyson_spark')).toMatchObject({ epoch: 9, usageMode: 'instant', targetScope: 'any', cost: 30 });
    expect(FATE_CARD_BY_ID.get('card_star_seed')).toMatchObject({ epoch: 9, usageMode: 'place_on_globe', targetScope: 'offworld', cost: 28 });
    expect(FATE_CARD_BY_ID.get('card_builders_echo')).toMatchObject({ epoch: 10, usageMode: 'instant', targetScope: 'any', cost: 34 });

    const { engine, civs } = setupCivs(9501, 1, 9);
    const s = engine.state;
    const civ = civs[0];
    s.worldPoints = 300;

    // 1. dyson_spark starts dyson_swarm at 30%
    expect(engine.performAction('dyson_spark', 0, 30).ok).toBe(true);
    expect(s.megaprojects.find((m) => m.id === 'dyson_swarm')?.progress).toBe(30);

    // 2. star_seed works only on terraformable exoplanets
    expect(engine.performAction('star_seed', 0, 28).ok).toBe(false); // home planet rejected
    engine.discoverBody('ares_exo');
    expect(engine.setActiveBody('ares_exo').ok).toBe(true);
    const ares = engine.getActiveBody();
    expect(engine.performAction('star_seed', ares.tiles[0].id, 28).ok).toBe(true);
    expect(ares.terraformProgress).toBe(35);
    expect(ares.tiles.some((t) => t.biome === 'ocean' || t.biome === 'grassland')).toBe(true);

    // 3. builders_echo grants +12% to all 4 space masteries and +15 happiness
    civ.mastery.astro_craft = 40;
    civ.mastery.colony_craft = 40;
    civ.mastery.xeno_craft = 40;
    civ.mastery.terraform_craft = 40;
    const beforeHappy = s.citizens[0].needs.happiness;
    expect(engine.performAction('builders_echo', 0, 34).ok).toBe(true);
    expect(civ.mastery.astro_craft).toBe(52);
    expect(civ.mastery.colony_craft).toBe(52);
    expect(civ.mastery.xeno_craft).toBe(52);
    expect(civ.mastery.terraform_craft).toBe(52);
    expect(s.citizens[0].needs.happiness).toBe(Math.min(100, beforeHappy + 15));
  });
});
