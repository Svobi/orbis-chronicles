import { describe, expect, it } from 'vitest';
import { createInitialDeck } from './cards';
import { OBSERVATORY_SCAN_ORDER } from './celestial';
import { applyScanProgress, foundColony } from './colonies';
import {
  DEPOSIT_HARVEST_TABLE,
  GOOD_BY_ID,
  MASTERY_DOMAINS,
  PRODUCTION_RECIPES,
  getDepositCategory,
  getDepositMaxCapacity,
} from './data/economyCatalog';
import { WorldEngine } from './engine';
import { computeTravelYears, getYearFraction, launchColonySupplyFreighter, launchMission, stepMissionsYearly } from './missions';
import { evaluateEpochBlockers } from './production';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { isColonyNeedy, stepSpaceAIYearly } from './spaceAI';
import { Civilization, OffworldColony, Settlement, ShipMission, Tile } from './types';
import { stepXenoSitesYearly } from './xeno';

function setupCiv(seed: number, epoch: number): { engine: WorldEngine; civ: Civilization; cap: Settlement } {
  const engine = new WorldEngine({ seed, subdivisions: 3 });
  const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
  expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
  const civ = engine.state.civilizations[0];
  const cap = engine.state.settlements[0];
  civ.epoch = epoch;
  return { engine, civ, cap };
}

function stockLaunchSite(cap: Settlement): void {
  Object.assign(cap.goods, {
    rocket_fuel: 40,
    steel: 30,
    life_support: 20,
    water: 80,
    salted_food: 60,
    medicine: 8,
  });
}

function seedColony(engine: WorldEngine, civ: Civilization, bodyId: string, crew = 6): OffworldColony {
  const seedMission = { name: 'Testflug', crew, cargo: {} } as unknown as ShipMission;
  const colony = foundColony(engine.state, civ, bodyId, seedMission, engine.createSpaceHooks());
  expect(colony).not.toBeNull();
  return colony as OffworldColony;
}

function expectZeroAnimalGlobe(tiles: Tile[]): void {
  expect(tiles).toHaveLength(642);
  expect(tiles.filter((t) => t.isPentagon)).toHaveLength(12);
  for (const t of tiles) {
    expect(t.isWater).toBe(false);
    expect(Number.isFinite(t.elevation)).toBe(true);
    expect(Number.isFinite(t.temperature)).toBe(true);
    expect(getDepositCategory(t.resource)).not.toBe('animal');
    expect(getDepositCategory(t.resource)).not.toBe('plant');
    if (t.resource !== 'none') expect(t.resourceAmount).toBeLessThanOrEqual(getDepositMaxCapacity(t.resource));
  }
}

describe('Phase 6B: masteries, goods, deposits & Epoch 7 recipes', () => {
  it('adds xeno_craft & terraform_craft (16 domains) with 4 tiers each', () => {
    expect(MASTERY_DOMAINS).toHaveLength(16);
    const xeno = MASTERY_DOMAINS.find((d) => d.id === 'xeno_craft')!;
    const terra = MASTERY_DOMAINS.find((d) => d.id === 'terraform_craft')!;
    expect(xeno.tiers.map((t) => t.threshold)).toEqual([0, 25, 55, 85]);
    expect(terra.tiers.map((t) => t.threshold)).toEqual([0, 30, 60, 85]);
    const engine = new WorldEngine({ seed: 7001, subdivisions: 3 });
    const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain')!;
    engine.performAction('spawn_civ', land.id);
    expect(engine.state.civilizations[0].mastery.xeno_craft).toBe(0);
    expect(engine.state.civilizations[0].mastery.terraform_craft).toBe(0);
  });

  it('registers fusion_cell, dark_crystal, quantum_core & alien_alloy goods and offworld deposits', () => {
    expect(GOOD_BY_ID.get('fusion_cell')).toMatchObject({ category: 'space', tradeValue: 48 });
    expect(GOOD_BY_ID.get('dark_crystal')).toMatchObject({ category: 'space', tradeValue: 44 });
    expect(GOOD_BY_ID.get('quantum_core')).toMatchObject({ category: 'space', tradeValue: 60 });
    expect(GOOD_BY_ID.get('alien_alloy')).toMatchObject({ category: 'xeno', tradeValue: 55 });

    expect(getDepositCategory('dark_crystal')).toBe('ore');
    expect(getDepositCategory('xeno_relic')).toBe('ore');
    expect(getDepositCategory('water_ice')).toBe('water');
    expect(getDepositMaxCapacity('dark_crystal')).toBe(500);
    expect(getDepositMaxCapacity('xeno_relic')).toBe(350);
    expect(getDepositMaxCapacity('water_ice')).toBe(600);
    expect(DEPOSIT_HARVEST_TABLE.dark_crystal).toMatchObject({ primaryGood: 'dark_crystal', domain: 'optics_craft' });
    expect(DEPOSIT_HARVEST_TABLE.xeno_relic).toMatchObject({ primaryGood: 'alien_alloy', domain: 'xeno_craft' });
    expect(DEPOSIT_HARVEST_TABLE.water_ice?.primaryGood).toBe('water');
    expect(DEPOSIT_HARVEST_TABLE.water_ice?.byProducts).toEqual([
      expect.objectContaining({ good: 'hydrogen', minSkill: 85 }),
    ]);
  });

  it('defines the Epoch 7 recipes and lets the space AI fuse Helium-3 into Fusionszellen', () => {
    const fuse = PRODUCTION_RECIPES.find((r) => r.id === 'fuse_helium3')!;
    expect(fuse).toMatchObject({ domain: 'astro_craft', minSkill: 50, minEpoch: 7, outputGood: 'fusion_cell', baseOutput: 3, co2Delta: -0.5 });
    expect(fuse.inputs).toEqual({ helium3: 2, hydrogen: 2, electricity: 2 });
    const quantum = PRODUCTION_RECIPES.find((r) => r.id === 'grow_quantum_core')!;
    expect(quantum).toMatchObject({ domain: 'optics_craft', minSkill: 85, minEpoch: 7, outputGood: 'quantum_core', baseOutput: 1 });
    expect(quantum.inputs).toEqual({ dark_crystal: 1, electronics: 2, precision_optics: 1 });

    const { engine, civ, cap } = setupCiv(7002, 7);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 60;
    stockLaunchSite(cap);
    Object.assign(cap.goods, { helium3: 2, hydrogen: 2, electricity: 2 });
    stepSpaceAIYearly(engine.state, new SeededRng(3), engine.createSpaceHooks());
    const launched = engine.state.missions.filter((m) => m.drive === 'fusion').length;
    // The AI fused one batch (≥ 3 cells at 60 %) — any fusion launch burnt exactly one cell
    expect((cap.goods.fusion_cell ?? 0) + launched).toBeGreaterThanOrEqual(3);
    expect(cap.goods.helium3 ?? 0).toBe(0);
  });
});

describe('Phase 6B: exoplanets & Xeno-Ruins', () => {
  it('materializes Ares-IV, Pyros & Kryos-II as 642-hex zero-animal globes with deposits and ruins', () => {
    const engine = new WorldEngine({ seed: 7003, subdivisions: 3 });
    const expectations: Record<string, { biome: string; deposits: string[]; ruins: [number, number] }> = {
      ares_exo: { biome: 'ares_rust', deposits: ['lunar_titanium', 'iron', 'water_ice'], ruins: [1, 2] },
      pyros: { biome: 'pyros_basalt', deposits: ['dark_crystal', 'starmetal', 'gold'], ruins: [1, 1] },
      kryos_ii: { biome: 'kryos_ice', deposits: ['water_ice', 'helium3', 'quartz'], ruins: [1, 1] },
    };
    for (const [id, exp] of Object.entries(expectations)) {
      expect(engine.discoverBody(id).ok).toBe(true);
      const body = engine.state.celestialBodies.find((b) => b.id === id)!;
      expectZeroAnimalGlobe(body.tiles);
      expect(body.tiles.some((t) => t.biome === exp.biome)).toBe(true);
      for (const d of exp.deposits) expect(body.tiles.some((t) => t.resource === d)).toBe(true);

      const relicTiles = body.tiles.filter((t) => t.resource === 'xeno_relic');
      expect(relicTiles.length).toBeGreaterThanOrEqual(exp.ruins[0]);
      expect(relicTiles.length).toBeLessThanOrEqual(exp.ruins[1]);
      relicTiles.forEach((t) => expect(t.landmark).toBe('ancient_ruin'));
      // XenoSites were seeded on world init and line up with the discovered tiles
      const sites = engine.state.xenoSites.filter((s) => s.bodyId === id);
      expect(sites.map((s) => s.tileId).sort()).toEqual(relicTiles.map((t) => t.id).sort());
      sites.forEach((s) => {
        expect(s.excavationProgress).toBe(0);
        expect(s.hazardLevel).toBeGreaterThan(0);
        expect(s.hazardLevel).toBeLessThanOrEqual(1);
      });
    }
    // Polar water ice on Ares-IV
    const ares = engine.state.celestialBodies.find((b) => b.id === 'ares_exo')!;
    ares.tiles.filter((t) => t.resource === 'water_ice').forEach((t) => expect(Math.abs(t.center.y)).toBeGreaterThanOrEqual(0.7));
  });

  it('lets observatories discover Ares-IV → Pyros → Kryos-II in order', () => {
    const engine = new WorldEngine({ seed: 7004, subdivisions: 3 });
    const hooks = engine.createSpaceHooks();
    expect(OBSERVATORY_SCAN_ORDER).toEqual(['ares_exo', 'pyros', 'kryos_ii']);
    const order: string[] = [];
    for (let i = 0; i < 3; i++) {
      const id = applyScanProgress(engine.state, 100, hooks, 'Testteleskop');
      expect(id).not.toBeNull();
      order.push(id!);
      expect(engine.state.celestialBodies.find((b) => b.id === id)!.tiles).toHaveLength(642);
    }
    expect(order).toEqual(['ares_exo', 'pyros', 'kryos_ii']);
    expect(applyScanProgress(engine.state, 100, hooks, 'Testteleskop')).toBeNull();
  });
});

describe('Phase 6B: fusion drive & exoplanet colony ships', () => {
  it('flies ~60 % faster with the fusion drive and founds an exoplanet colony', () => {
    const { engine, civ, cap } = setupCiv(7005, 7);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 60;
    stockLaunchSite(cap);
    engine.discoverBody('ares_exo');
    const hooks = engine.createSpaceHooks();

    expect(computeTravelYears(civ, 1, 'fusion', 1.7)).toBeCloseTo(computeTravelYears(civ, 1, 'chemical', 1.7) * 0.4, 2);

    // Chemical: no Fusionszellen at the launch site
    const chemical = launchMission(engine.state, civ, cap, 'colony_ship', new SeededRng(11), hooks, null, 'ares_exo')!;
    expect(chemical.drive).toBe('chemical');
    // Fusion: one Fusionszelle is burnt
    cap.goods.fusion_cell = 2;
    const fusion = launchMission(engine.state, civ, cap, 'colony_ship', new SeededRng(12), hooks, null, 'ares_exo')!;
    expect(fusion.drive).toBe('fusion');
    expect(cap.goods.fusion_cell).toBe(1);
    expect(fusion.toBodyId).toBe('ares_exo');

    const chemTravel = chemical.arrivalYear - chemical.launchYear;
    const fusionTravel = fusion.arrivalYear - fusion.launchYear;
    expect(chemTravel).toBeGreaterThan(1);
    expect(fusionTravel).toBeLessThan(chemTravel * 0.5);

    for (let i = 0; i < 400 && fusion.status === 'en_route'; i++) engine.step(0.5);
    expect(fusion.status).toBe('arrived');
    const colony = engine.state.colonies.find((c) => c.bodyId === 'ares_exo' && c.civId === civ.id);
    expect(colony).toBeDefined();
    expect(evaluateEpochBlockers(engine.state, civ)).not.toContain('Exoplaneten-Kolonie gründen (Ares-IV, Pyros oder Kryos-II)');
  });

  it('lets the space AI send fusion colony ships to discovered exoplanets', () => {
    const { engine, civ, cap } = setupCiv(7006, 7);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 60;
    stockLaunchSite(cap);
    cap.goods.fusion_cell = 6;
    seedColony(engine, civ, 'moon').goods = { water: 100, salted_food: 100, life_support: 40 };
    engine.discoverBody('pyros');
    stepSpaceAIYearly(engine.state, new SeededRng(5), engine.createSpaceHooks());
    const ship = engine.state.missions.find((m) => m.toBodyId === 'pyros');
    expect(ship).toBeDefined();
    expect(ship!.kind).toBe('colony_ship');
    expect(ship!.drive).toBe('fusion');
  });
});

describe('Phase 6B: autonomous supply freighters', () => {
  it('delivers water & life support to a dry colony and hauls offworld ores back home', () => {
    const { engine, civ, cap } = setupCiv(7007, 7);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 40;
    stockLaunchSite(cap);
    const hooks = engine.createSpaceHooks();
    const colony = seedColony(engine, civ, 'moon');
    colony.goods = { helium3: 10, dark_crystal: 5, alien_alloy: 2, lunar_titanium: 20 };
    expect(isColonyNeedy(colony)).toBe(true);

    stepSpaceAIYearly(engine.state, new SeededRng(9), hooks);
    const freighter = engine.state.missions.find((m) => m.kind === 'freighter' && m.targetColonyId === colony.id)!;
    expect(freighter).toBeDefined();
    expect(freighter.toBodyId).toBe('moon');
    expect(freighter.cargo.water ?? 0).toBeGreaterThan(0);
    expect(freighter.cargo.life_support ?? 0).toBeGreaterThan(0);

    // Fast-forward to arrival
    freighter.arrivalYear = getYearFraction(engine.state);
    stepMissionsYearly(engine.state, hooks);
    expect(freighter.status).toBe('arrived');
    expect(colony.goods.water ?? 0).toBeGreaterThanOrEqual(freighter.cargo.water ?? 0);
    expect(colony.goods.life_support ?? 0).toBeGreaterThanOrEqual(freighter.cargo.life_support ?? 0);

    const ret = engine.state.missions.find((m) => m.toBodyId === 'home' && m.targetColonyId === colony.id)!;
    expect(ret).toBeDefined();
    expect(ret.cargo.helium3).toBe(10);
    expect(ret.cargo.dark_crystal).toBe(5);
    expect(ret.cargo.alien_alloy).toBe(2);
    expect(ret.cargo.lunar_titanium ?? 0).toBeGreaterThan(0);

    const homeBefore = { he3: cap.goods.helium3 ?? 0, dark: cap.goods.dark_crystal ?? 0 };
    ret.arrivalYear = getYearFraction(engine.state);
    stepMissionsYearly(engine.state, hooks);
    expect(ret.status).toBe('arrived');
    expect(cap.goods.helium3 ?? 0).toBe(homeBefore.he3 + 10);
    expect(cap.goods.dark_crystal ?? 0).toBe(homeBefore.dark + 5);
  });

  it('ships water from an ice colony on Kryos-II to a thirsty sister colony', () => {
    const { engine, civ, cap } = setupCiv(7008, 7);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 60;
    engine.discoverBody('kryos_ii');
    const hooks = engine.createSpaceHooks();
    const thirsty = seedColony(engine, civ, 'moon');
    thirsty.goods = { salted_food: 50, life_support: 20 };
    const ice = seedColony(engine, civ, 'kryos_ii');
    ice.goods = { water: 10, water_ice: 40, salted_food: 50, life_support: 20 };

    stepSpaceAIYearly(engine.state, new SeededRng(4), hooks);
    const iceFreighter = engine.state.missions.find((m) => m.fromBodyId === 'kryos_ii' && m.targetColonyId === thirsty.id)!;
    expect(iceFreighter).toBeDefined();
    expect(iceFreighter.cargo.water ?? 0).toBeGreaterThanOrEqual(6);
    iceFreighter.arrivalYear = getYearFraction(engine.state);
    stepMissionsYearly(engine.state, hooks);
    expect(thirsty.goods.water ?? 0).toBeGreaterThanOrEqual(iceFreighter.cargo.water ?? 0);
  });

  it('melts only the ice a shipment needs and leaves stocks untouched when it cannot launch', () => {
    const { engine, civ } = setupCiv(7014, 7);
    engine.discoverBody('kryos_ii');
    const hooks = engine.createSpaceHooks();
    const thirsty = seedColony(engine, civ, 'moon');
    const source = seedColony(engine, civ, 'kryos_ii', 4); // reserve = 6 water

    source.goods = { water: 5, water_ice: 2 }; // 5 + 4 − 6 = 3 < 6 → no launch
    expect(launchColonySupplyFreighter(engine.state, civ, source, thirsty, hooks)).toBeNull();
    expect(source.goods).toEqual({ water: 5, water_ice: 2 });

    source.goods = { water: 10, water_ice: 40 }; // ships 24, melts 10 ice, keeps the 6 reserve
    const m = launchColonySupplyFreighter(engine.state, civ, source, thirsty, hooks)!;
    expect(m.cargo.water).toBe(24);
    expect(source.goods.water_ice).toBe(30);
    expect(source.goods.water).toBe(6);
  });
});

describe('Phase 6B: Xeno-Ruin excavation', () => {
  it('advances yearly, causes low-skill accidents while teaching xeno_craft, and unlocks a fragment at 100 %', () => {
    const { engine, civ } = setupCiv(7009, 7);
    engine.discoverBody('ares_exo');
    const hooks = engine.createSpaceHooks();
    const colony = seedColony(engine, civ, 'ares_exo', 10);
    colony.goods = { water: 500, salted_food: 500, life_support: 200 };
    const site = engine.state.xenoSites.find((s) => s.bodyId === 'ares_exo')!;
    site.hazardLevel = 1;
    expect(civ.mastery.xeno_craft).toBe(0);

    const rng = new SeededRng(21);
    let accidents = 0;
    let years = 0;
    let lastProgress = 0;
    let lastSkill = 0;
    while (site.excavatedByCivId === null && years < 200) {
      const failedBefore = civ.failedProductions;
      stepXenoSitesYearly(engine.state, rng, hooks);
      if (civ.failedProductions > failedBefore) {
        accidents++;
        expect(lastSkill).toBeLessThan(25);
      }
      expect(civ.mastery.xeno_craft).toBeGreaterThan(lastSkill); // every season teaches, even disasters
      lastSkill = civ.mastery.xeno_craft;
      lastProgress = site.excavationProgress;
      years++;
    }
    expect(accidents).toBeGreaterThan(0);
    expect(lastProgress).toBe(100);
    expect(site.excavatedByCivId).toBe(civ.id);
    expect(civ.alienTechs).toContain('Xeno-Antrieb');
    expect(colony.goods.alien_alloy ?? 0).toBeGreaterThanOrEqual(3);
    expect(engine.state.chronicle.some((m) => m.text.includes('Xeno-Durchbruch'))).toBe(true);
  });

  it('lets every civ recover its own fragment from the same ruin (no civ gets stuck in Epoch 7)', () => {
    const { engine, civ: civA } = setupCiv(7013, 7);
    const far = engine.state.tiles.find(
      (t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow' && t.id > engine.state.tiles.length / 2,
    )!;
    engine.state.worldPoints = 1000;
    expect(engine.performAction('spawn_civ', far.id).ok).toBe(true);
    const civB = engine.state.civilizations[1];
    civB.epoch = 7;
    engine.discoverBody('pyros');
    civA.mastery.xeno_craft = 60;
    civB.mastery.xeno_craft = 30;
    seedColony(engine, civA, 'pyros');
    const colB = seedColony(engine, civB, 'pyros');
    const site = engine.state.xenoSites.find((s) => s.bodyId === 'pyros')!;
    const hooks = engine.createSpaceHooks();
    const rng = new SeededRng(3);

    for (let y = 0; y < 200 && !site.recoveredByCivIds.includes(civA.id); y++) stepXenoSitesYearly(engine.state, rng, hooks);
    expect(site.excavatedByCivId).toBe(civA.id);
    expect(site.recoveredByCivIds).toContain(civA.id);
    const bProgress = site.progressByCivId[civB.id] ?? 0;
    expect(site.recoveredByCivIds.includes(civB.id) || bProgress > 0).toBe(true);

    for (let y = 0; y < 200 && !site.recoveredByCivIds.includes(civB.id); y++) stepXenoSitesYearly(engine.state, rng, hooks);
    expect(site.recoveredByCivIds).toContain(civB.id);
    expect(site.excavatedByCivId).toBe(civA.id); // first discoverer stays credited
    expect(civB.alienTechs).toContain('Xeno-Kognition');
    expect(colB.goods.alien_alloy ?? 0).toBeGreaterThanOrEqual(3);
    expect(evaluateEpochBlockers(engine.state, civB).some((b) => b.includes('Alien-Tech-Fragment'))).toBe(false);
  });

  it('digs faster with a Xeno-Labor', () => {
    const progressAfter = (withLab: boolean): number => {
      const { engine, civ } = setupCiv(7010, 7);
      engine.discoverBody('pyros');
      civ.mastery.xeno_craft = 40; // no accidents
      const colony = seedColony(engine, civ, 'pyros');
      if (withLab) colony.buildings.push('xeno_lab');
      stepXenoSitesYearly(engine.state, new SeededRng(1), engine.createSpaceHooks());
      return engine.state.xenoSites.find((s) => s.bodyId === 'pyros')!.excavationProgress;
    };
    expect(progressAfter(true)).toBeGreaterThan(progressAfter(false) * 1.4);
  });

  it('opens the Epoch 7 → 8 gate once all interplanetary milestones are met', () => {
    const { engine, civ, cap } = setupCiv(7011, 7);
    const before = evaluateEpochBlockers(engine.state, civ);
    expect(before.length).toBe(5);
    engine.discoverBody('kryos_ii');
    seedColony(engine, civ, 'kryos_ii');
    civ.mastery.astro_craft = 56;
    civ.mastery.xeno_craft = 26;
    engine.state.xenoSites.find((s) => s.bodyId === 'kryos_ii')!.recoveredByCivIds.push(civ.id);
    cap.goods.fusion_cell = 2;
    expect(evaluateEpochBlockers(engine.state, civ)).toEqual([]);
  });
});

describe('Phase 6B: save/load', () => {
  it('round-trips xenoSites, drive, new masteries & discovered exoplanets and migrates older saves', () => {
    const { engine, civ, cap } = setupCiv(7012, 7);
    cap.buildings.push('spaceport');
    civ.mastery.astro_craft = 60;
    civ.mastery.xeno_craft = 33;
    civ.mastery.terraform_craft = 12;
    stockLaunchSite(cap);
    cap.goods.fusion_cell = 3;
    engine.discoverBody('ares_exo');
    engine.discoverBody('pyros');
    engine.state.xenoSites[0].excavationProgress = 42;
    const mission = launchMission(engine.state, civ, cap, 'expedition', new SeededRng(2), engine.createSpaceHooks(), null, 'pyros')!;
    expect(mission.drive).toBe('fusion');

    const json = serializeSaveFile(engine.state, createInitialDeck(new SeededRng(1)));
    const restored = deserializeSaveFile(json).world;
    expect(restored.xenoSites).toEqual(engine.state.xenoSites);
    expect(restored.xenoSites[0].excavationProgress).toBe(42);
    expect(restored.missions.find((m) => m.id === mission.id)!.drive).toBe('fusion');
    expect(restored.civilizations[0].mastery.xeno_craft).toBe(33);
    expect(restored.civilizations[0].mastery.terraform_craft).toBe(12);
    for (const id of ['ares_exo', 'pyros']) {
      const b = restored.celestialBodies.find((x) => x.id === id)!;
      expect(b.discovered).toBe(true);
      expect(b.tiles).toHaveLength(642);
    }
    expect(restored.celestialBodies.find((x) => x.id === 'kryos_ii')!.discovered).toBe(false);

    // Legacy (Phase 6A) save: kryos_exo, `propulsion`, no xenoSites, 14 masteries, prior alien tech
    const legacy = JSON.parse(json);
    legacy.version = 2;
    delete legacy.world.xenoSites;
    legacy.world.celestialBodies = legacy.world.celestialBodies
      .filter((b: { id: string }) => b.id !== 'pyros')
      .map((b: { id: string }) => (b.id === 'kryos_ii' ? { ...b, id: 'kryos_exo' } : b));
    legacy.world.activeBodyId = 'kryos_exo';
    for (const m of legacy.world.missions) {
      delete m.drive;
      m.propulsion = 'chemical';
    }
    for (const c of legacy.world.civilizations) {
      delete c.mastery.xeno_craft;
      delete c.mastery.terraform_craft;
      c.alienTechs = ['Plasma-Zellen'];
    }
    const migrated = deserializeSaveFile(JSON.stringify(legacy)).world;
    expect(migrated.celestialBodies.map((b) => b.id)).toEqual(['home', 'moon', 'ares_exo', 'pyros', 'kryos_ii', 'xeno_vael', 'velari_haven', 'lithari_spire', 'custodes_vault']);
    expect(migrated.activeBodyId).toBe('kryos_ii');
    expect(migrated.missions.every((m) => m.drive === 'chemical')).toBe(true);
    expect(migrated.civilizations[0].mastery.xeno_craft).toBe(10);
    expect(migrated.civilizations[0].mastery.terraform_craft).toBe(0);
    expect(migrated.xenoSites.length).toBeGreaterThanOrEqual(3);
    expect(migrated.xenoSites.map((s) => s.tileId)).toEqual(engine.state.xenoSites.map((s) => s.tileId));
  });
});
