import { describe, expect, it } from 'vitest';
import { establishFirstContact, executeInterstellarTrade, findXenoRelation, stepAlienPowersYearly } from './alienPowers';
import { FATE_CARD_BY_ID, createInitialDeck } from './cards';
import { foundColony } from './colonies';
import { GOOD_BY_ID, PRODUCTION_RECIPES, getDepositCategory, getDepositMaxCapacity, meetsRecipeRequirements } from './data/economyCatalog';
import { WorldEngine } from './engine';
import { discoverStarSystem, generateGalaxy, getJumpDistanceLy } from './galaxy';
import { launchMission, stepMissionsYearly } from './missions';
import { evaluateEpochBlockers } from './production';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { stepSpaceAIYearly } from './spaceAI';
import { Civilization, DiplomacyRelation, OffworldColony, Settlement, ShipMission, WorldState } from './types';

function setupCiv(seed: number, epoch: number): { engine: WorldEngine; civ: Civilization; cap: Settlement } {
  const engine = new WorldEngine({ seed, subdivisions: 3 });
  const land = engine.state.tiles.find((t) => !t.isWater && t.biome !== 'mountain' && t.biome !== 'snow')!;
  expect(engine.performAction('spawn_civ', land.id).ok).toBe(true);
  const civ = engine.state.civilizations[0];
  const cap = engine.state.settlements[0];
  civ.epoch = epoch;
  return { engine, civ, cap };
}

/** Epoch-8 civ with warp drive ready at its spaceport capital. */
function setupWarpCiv(seed: number): { engine: WorldEngine; civ: Civilization; cap: Settlement } {
  const ctx = setupCiv(seed, 8);
  ctx.cap.buildings.push('spaceport');
  ctx.civ.mastery.xeno_craft = 60;
  ctx.civ.mastery.astro_craft = 60;
  ctx.civ.alienTechs.push('Xeno-Antrieb');
  Object.assign(ctx.cap.goods, { rocket_fuel: 40, steel: 30, hull_plating: 4, warp_core: 1 });
  return ctx;
}

function discover(engine: WorldEngine, systemId: string): void {
  const sys = engine.state.starSystems.find((s) => s.id === systemId)!;
  discoverStarSystem(engine.state, sys, engine.createSpaceHooks(), 'Test');
}

function advanceTo(state: WorldState, yearFraction: number): void {
  state.year = Math.floor(yearFraction) + 1;
  state.yearProgress = 0;
}

function contact(engine: WorldEngine, civ: Civilization, alienId: number): DiplomacyRelation {
  const alien = engine.state.alienPowers.find((a) => a.id === alienId)!;
  establishFirstContact(engine.state, civ, alien, engine.createSpaceHooks(), 'Test');
  return findXenoRelation(engine.state, civ.id, alienId)!;
}

describe('Phase 6C: procedural galaxy & alien powers', () => {
  it('generates 4 neighbor star systems and 4 unique alien powers deterministically from the seed', () => {
    const a = generateGalaxy(4242);
    const b = generateGalaxy(4242);
    const c = generateGalaxy(9999);
    expect(a).toEqual(b);
    const neighbors = a.starSystems.filter((s) => s.id !== 'sol_home');
    expect(neighbors.map((s) => s.id)).toEqual(['sys_vael', 'sys_velari', 'sys_lithari', 'sys_frontier']);
    expect(new Set(neighbors.map((s) => `${s.pos.x}:${s.pos.z}`)).size).toBe(4);
    expect(a.starSystems.find((s) => s.id === 'sol_home')!.pos).toEqual({ x: 0, y: 0, z: 0 });
    expect(neighbors.find((s) => s.id === 'sys_vael')!.bodyIds).toEqual(['xeno_vael']);
    neighbors.forEach((s) => {
      expect(s.discovered).toBe(false);
      const r = Math.hypot(s.pos.x, s.pos.y, s.pos.z);
      expect(r).toBeCloseTo(s.distanceLy, 1);
    });
    expect(neighbors.map((s) => s.distanceLy)).toEqual([...neighbors.map((s) => s.distanceLy)].sort((x, y) => x - y));
    expect(c.starSystems[1].pos).not.toEqual(a.starSystems[1].pos);

    expect(a.alienPowers).toHaveLength(4);
    expect(new Set(a.alienPowers.map((p) => p.archetype))).toEqual(new Set(['traders', 'crystal_choir', 'machine_wardens', 'dominion']));
    expect(new Set(a.alienPowers.map((p) => p.id)).size).toBe(4);
    const velari = a.alienPowers.find((p) => p.archetype === 'traders')!;
    expect(velari.wants).toEqual(['cheese', 'honey', 'porcelain', 'jewelry']);
    expect(velari.offers).toContain('xeno_luxury');
    expect(a.alienPowers.find((p) => p.archetype === 'dominion')!.wants).toEqual(['lunar_titanium', 'hull_plating']);
  });

  it('seeds the galaxy into new worlds, makes Xeno-Vael a visitable relic world and measures jump distances', () => {
    const engine = new WorldEngine({ seed: 8101, subdivisions: 3 });
    const s = engine.state;
    expect(s.starSystems).toHaveLength(5);
    expect(s.alienPowers).toHaveLength(4);
    expect(s.peacefulGalaxy).toBe(false);
    expect(getJumpDistanceLy(s, 'home', 'ares_exo')).toBe(0);
    const vaelSys = s.starSystems.find((x) => x.id === 'sys_vael')!;
    expect(getJumpDistanceLy(s, 'home', 'xeno_vael')).toBeCloseTo(vaelSys.distanceLy, 1);
    expect(getJumpDistanceLy(s, 'moon', 'custodes_vault')).toBeGreaterThan(11);

    discover(engine, 'sys_vael');
    const vael = s.celestialBodies.find((b) => b.id === 'xeno_vael')!;
    expect(vael.discovered).toBe(true);
    expect(vael.tiles).toHaveLength(642);
    for (const res of ['exotic_matter', 'dark_crystal', 'xeno_relic'] as const) {
      expect(vael.tiles.some((t) => t.resource === res)).toBe(true);
    }
    vael.tiles.forEach((t) => {
      if (t.resource !== 'none') expect(t.resourceAmount).toBeLessThanOrEqual(getDepositMaxCapacity(t.resource));
    });
    // Vael ruins line up with seeded XenoSites
    const ruinTiles = vael.tiles.filter((t) => t.resource === 'xeno_relic').map((t) => t.id).sort();
    expect(s.xenoSites.filter((x) => x.bodyId === 'xeno_vael').map((x) => x.tileId).sort()).toEqual(ruinTiles);
    expect(engine.setActiveBody('xeno_vael').ok).toBe(true);
  });

  it('registers the xeno goods & Exotische Materie deposit', () => {
    expect(GOOD_BY_ID.get('exotic_matter')).toMatchObject({ category: 'xeno', tradeValue: 70 });
    expect(GOOD_BY_ID.get('warp_core')).toMatchObject({ category: 'xeno', tradeValue: 90 });
    expect(GOOD_BY_ID.get('terraform_seed')).toMatchObject({ category: 'xeno', tradeValue: 65 });
    expect(GOOD_BY_ID.get('xeno_luxury')).toMatchObject({ category: 'xeno', tradeValue: 50 });
    expect(getDepositCategory('exotic_matter')).toBe('ore');
    expect(getDepositMaxCapacity('exotic_matter')).toBe(300);
  });
});

describe('Phase 6C: Epoch 8 recipes & gate', () => {
  it('forge_warp_core requires xeno_craft ≥ 55, the Xeno-Antrieb fragment and all four inputs', () => {
    const forge = PRODUCTION_RECIPES.find((r) => r.id === 'forge_warp_core')!;
    expect(forge).toMatchObject({ domain: 'xeno_craft', minSkill: 55, minEpoch: 8, outputGood: 'warp_core', baseOutput: 1 });
    expect(forge.inputs).toEqual({ alien_alloy: 2, quantum_core: 1, precision_optics: 2, starmetal: 2 });
    expect(PRODUCTION_RECIPES.find((r) => r.id === 'culture_terraform_seed')).toMatchObject({
      domain: 'terraform_craft',
      minSkill: 40,
      minEpoch: 8,
      outputGood: 'terraform_seed',
      baseOutput: 2,
    });
    expect(PRODUCTION_RECIPES.find((r) => r.id === 'synth_alien_alloy')).toMatchObject({
      domain: 'xeno_craft',
      minSkill: 85,
      minEpoch: 9,
      outputGood: 'alien_alloy',
    });

    const { engine, civ, cap } = setupCiv(8201, 8);
    cap.buildings.push('spaceport');
    const inputs = { alien_alloy: 2, quantum_core: 1, precision_optics: 2, starmetal: 2 };
    civ.mastery.xeno_craft = 60;
    expect(meetsRecipeRequirements(civ, forge)).toBe(false); // no fragment yet
    Object.assign(cap.goods, inputs);
    stepSpaceAIYearly(engine.state, new SeededRng(1), engine.createSpaceHooks());
    expect(cap.goods.warp_core ?? 0).toBe(0);
    expect(cap.goods.quantum_core).toBe(1);

    civ.alienTechs.push('Xeno-Antrieb');
    civ.mastery.xeno_craft = 50;
    expect(meetsRecipeRequirements(civ, forge)).toBe(false); // skill too low
    civ.mastery.xeno_craft = 60;
    expect(meetsRecipeRequirements(civ, forge)).toBe(true);
    stepSpaceAIYearly(engine.state, new SeededRng(1), engine.createSpaceHooks());
    expect(cap.goods.warp_core ?? 0).toBeGreaterThanOrEqual(1);
    expect(cap.goods.quantum_core ?? 0).toBe(0);
  });

  it('gates Epoch 8 → 9 on warp core, xeno_craft, first contact & interstellar trade, and locks 9 → 10', () => {
    const { engine, civ, cap } = setupCiv(8202, 8);
    expect(evaluateEpochBlockers(engine.state, civ)).toHaveLength(4);
    cap.goods.warp_core = 1;
    civ.mastery.xeno_craft = 56;
    const rel = contact(engine, civ, 1);
    rel.tradesCount = 1;
    expect(evaluateEpochBlockers(engine.state, civ)).toEqual([]);
    civ.epoch = 9;
    expect(evaluateEpochBlockers(engine.state, civ)).toEqual([
      'Mindestens 1 Megaprojekt vollenden',
      'Exoplanet ≥ 50 % terraformen, Xeno-Tech ≥ 75 % oder ≥ 2 Alien-Bündnisse',
      'Raumfahrt & Antrieb ≥ 75 %',
    ]);
  });
});

describe('Phase 6C: warp missions, first contact & physical interstellar trade', () => {
  it('jumps to the Velari, makes first contact on arrival and trades real goods only upon arrival', () => {
    const { engine, civ, cap } = setupWarpCiv(8301);
    const s = engine.state;
    Object.assign(cap.goods, { cheese: 10, honey: 10, jewelry: 12 });
    discover(engine, 'sys_velari');
    const velari = s.alienPowers.find((a) => a.archetype === 'traders')!;
    const hooks = engine.createSpaceHooks();

    // No jump without the Xeno-Antrieb fragment
    civ.alienTechs = [];
    expect(launchMission(s, civ, cap, 'freighter', new SeededRng(2), hooks, null, 'velari_haven', velari.id)).toBeNull();
    civ.alienTechs = ['Xeno-Antrieb'];

    const mission = launchMission(s, civ, cap, 'freighter', new SeededRng(2), hooks, null, 'velari_haven', velari.id)!;
    expect(mission.drive).toBe('warp');
    expect(mission.status).toBe('en_route');
    expect(mission.cargo).toEqual({ cheese: 5, honey: 5, jewelry: 6 });
    expect(cap.goods.cheese).toBe(5);
    expect(cap.goods.warp_core).toBe(1); // the core is the reusable drive
    expect(velari.contactedByCivIds).toEqual([]);

    // Mid-flight: nothing traded yet
    stepMissionsYearly(s, hooks);
    expect(mission.status).toBe('en_route');
    expect(cap.goods.xeno_luxury ?? 0).toBe(0);

    advanceTo(s, mission.arrivalYear);
    stepMissionsYearly(s, hooks);
    expect(mission.status).toBe('arrived');
    expect(velari.contactedByCivIds).toEqual([civ.id]);
    expect(velari.tradeCount).toBe(1);
    expect(findXenoRelation(s, civ.id, velari.id)!.tradesCount).toBe(1);
    const homeward = s.missions.find((m) => m.fromBodyId === 'velari_haven' && m.toBodyId === 'home')!;
    expect(homeward.drive).toBe('warp');
    expect(homeward.cargo.xeno_luxury ?? 0).toBeGreaterThanOrEqual(1);
    expect(homeward.cargo.exotic_matter ?? 0).toBeGreaterThanOrEqual(1);
    expect(homeward.cargo.cheese).toBeUndefined();
    // Received goods are still in space — not in the capital
    expect(cap.goods.xeno_luxury ?? 0).toBe(0);

    const lux = homeward.cargo.xeno_luxury!;
    const exotic = homeward.cargo.exotic_matter!;
    advanceTo(s, homeward.arrivalYear);
    stepMissionsYearly(s, hooks);
    expect(homeward.status).toBe('arrived');
    expect(cap.goods.xeno_luxury).toBe(lux);
    expect(cap.goods.exotic_matter).toBe(exotic);
    expect(cap.goods.cheese).toBe(5); // delivered cheese is gone for good
  });

  it('envoys to the frontier contact both Custodes and the Krr’ath', () => {
    const { engine, civ, cap } = setupWarpCiv(8302);
    const s = engine.state;
    discover(engine, 'sys_frontier');
    const custodes = s.alienPowers.find((a) => a.archetype === 'machine_wardens')!;
    const mission = launchMission(s, civ, cap, 'envoy', new SeededRng(3), engine.createSpaceHooks(), null, 'custodes_vault', custodes.id)!;
    expect(mission.kind).toBe('envoy');
    expect(mission.drive).toBe('warp');
    advanceTo(s, mission.arrivalYear);
    stepMissionsYearly(s, engine.createSpaceHooks());
    const contacted = s.alienPowers.filter((a) => a.contactedByCivIds.includes(civ.id)).map((a) => a.archetype);
    expect(contacted.sort()).toEqual(['dominion', 'machine_wardens']);
    expect(s.xenoRelations.filter((r) => r.civAId === civ.id)).toHaveLength(2);
  });
});

describe('Phase 6C: Friedliche Galaxie', () => {
  function hostileSetup(seed: number) {
    const ctx = setupWarpCiv(seed);
    const dominion = ctx.engine.state.alienPowers.find((a) => a.archetype === 'dominion')!;
    const rel = contact(ctx.engine, ctx.civ, dominion.id);
    const colony = foundColony(
      ctx.engine.state,
      ctx.civ,
      'moon',
      { name: 'Test', crew: 6, cargo: { water: 50, lunar_titanium: 30, helium3: 20 } } as unknown as ShipMission,
      ctx.engine.createSpaceHooks(),
    ) as OffworldColony;
    // Weak fleet: no hulls, no cores
    ctx.cap.goods.hull_plating = 0;
    ctx.cap.goods.warp_core = 0;
    return { ...ctx, dominion, rel, colony };
  }

  it('prevents every alien conflict & raid when peacefulGalaxy is ON, even at −80', () => {
    const { engine, rel, colony, civ, dominion } = hostileSetup(8401);
    engine.setPeacefulGalaxy(true);
    const rng = new SeededRng(11);
    const before = JSON.stringify(colony.goods);
    for (let i = 0; i < 40; i++) {
      rel.score = -80;
      rel.status = 'conflict';
      stepAlienPowersYearly(engine.state, rng, engine.createSpaceHooks());
    }
    expect(rel.skirmishesCount).toBe(0);
    expect(JSON.stringify(colony.goods)).toBe(before);
    // Trade routes stay open, too
    rel.score = -80;
    rel.status = 'conflict';
    expect(executeInterstellarTrade(engine.state, civ, dominion, { lunar_titanium: 2 }, engine.createSpaceHooks()).blocked).toBe(false);
  });

  it('lets the hostile Dominion skirmish, raid and block trade when peacefulGalaxy is OFF', () => {
    const { engine, rel, civ, dominion } = hostileSetup(8402);
    expect(engine.state.peacefulGalaxy).toBe(false);
    rel.score = -80;
    rel.status = 'conflict';
    expect(executeInterstellarTrade(engine.state, civ, dominion, { lunar_titanium: 2 }, engine.createSpaceHooks()).blocked).toBe(true);
    const rng = new SeededRng(11);
    for (let i = 0; i < 40; i++) {
      rel.score = -80;
      rel.status = 'conflict';
      stepAlienPowersYearly(engine.state, rng, engine.createSpaceHooks());
    }
    expect(rel.skirmishesCount).toBeGreaterThan(0);
    expect(engine.state.chronicle.some((m) => m.icon === '⚔️' || m.icon === '🛡️')).toBe(true);
  });
});

describe('Phase 6C: player xeno diplomacy', () => {
  it('gift_goods, cultural_exchange & peace_accord update relations and deduct World Points', () => {
    const { engine, civ, cap } = setupCiv(8501, 8);
    const s = engine.state;
    s.worldPoints = 100;
    expect(engine.performXenoDiplomacy(civ.id, 1, 'cultural_exchange').ok).toBe(false); // not contacted
    expect(s.worldPoints).toBe(100);

    const velari = contact(engine, civ, 1);
    const pointsAfterContact = s.worldPoints;
    const startScore = velari.score;

    cap.goods.cheese = 0;
    cap.goods.honey = 0;
    expect(engine.performXenoDiplomacy(civ.id, 1, 'gift_goods').ok).toBe(false); // nothing desired in stock
    expect(s.worldPoints).toBe(pointsAfterContact);
    cap.goods.cheese = 5;
    expect(engine.performXenoDiplomacy(civ.id, 1, 'gift_goods').ok).toBe(true);
    expect(velari.score).toBe(Math.min(100, startScore + 18));
    expect(cap.goods.cheese).toBe(2);
    expect(s.worldPoints).toBe(pointsAfterContact - 12);

    const lithari = contact(engine, civ, 2);
    const lithariStart = lithari.score;
    const p1 = s.worldPoints;
    expect(engine.performXenoDiplomacy(civ.id, 2, 'cultural_exchange').ok).toBe(true);
    expect(lithari.score).toBe(Math.min(100, lithariStart + 24));
    expect(s.worldPoints).toBe(p1 - 14);

    const krrath = contact(engine, civ, 4);
    krrath.score = -60;
    krrath.status = 'conflict';
    const p2 = s.worldPoints;
    expect(engine.performXenoDiplomacy(civ.id, 4, 'peace_accord').ok).toBe(true);
    expect(krrath.score).toBe(10);
    expect(krrath.status).toBe('neutral');
    expect(s.worldPoints).toBe(p2 - 18);
    expect(engine.performXenoDiplomacy(civ.id, 4, 'peace_accord').ok).toBe(false); // already at peace
    expect(s.worldPoints).toBe(p2 - 18);

    s.worldPoints = 5;
    expect(engine.performXenoDiplomacy(civ.id, 2, 'cultural_exchange').ok).toBe(false);
    expect(s.worldPoints).toBe(5);
  });
});

describe('Phase 6C: interstellar fate cards', () => {
  it('defines Eis-Komet, Antriebs-Durchbruch & Erstkontakt-Signal with scope rules', () => {
    expect(FATE_CARD_BY_ID.get('card_ice_comet')).toMatchObject({ epoch: 6, targetScope: 'offworld', cost: 16 });
    expect(FATE_CARD_BY_ID.get('card_drive_breakthrough')).toMatchObject({ epoch: 7, usageMode: 'instant', targetScope: 'any', cost: 22 });
    expect(FATE_CARD_BY_ID.get('card_first_contact_signal')).toMatchObject({ epoch: 8, usageMode: 'instant', targetScope: 'any', cost: 26 });
  });

  it('plays the three cards', () => {
    const { engine, civ } = setupCiv(8601, 8);
    const s = engine.state;
    s.worldPoints = 200;
    civ.mastery.astro_craft = 40;
    expect(engine.performAction('drive_breakthrough', 0, 22).ok).toBe(true);
    expect(civ.mastery.astro_craft).toBe(48);

    expect(engine.performAction('first_contact_signal', 0, 26).ok).toBe(true);
    const velari = s.alienPowers.find((a) => a.archetype === 'traders')!;
    expect(velari.contactedByCivIds).toEqual([civ.id]);
    expect(s.starSystems.find((x) => x.id === 'sys_velari')!.discovered).toBe(true);
    expect(findXenoRelation(s, civ.id, velari.id)!.score).toBeGreaterThanOrEqual(15);

    expect(engine.performAction('spawn_water_ice', 0, 16).ok).toBe(false); // offworld only
    expect(engine.setActiveBody('moon').ok).toBe(true);
    const moon = engine.getActiveBody();
    const free = moon.tiles.find((t) => t.resource === 'none')!;
    expect(engine.performAction('spawn_water_ice', free.id, 16).ok).toBe(true);
    expect(free.resource).toBe('water_ice');
  });
});

describe('Phase 6C: save/load', () => {
  it('round-trips starSystems, alienPowers, xenoRelations, peacefulGalaxy & xeno goods and migrates older saves', () => {
    const { engine, civ, cap } = setupCiv(8701, 8);
    discover(engine, 'sys_vael');
    discover(engine, 'sys_velari');
    contact(engine, civ, 1).score = 42;
    engine.setPeacefulGalaxy(true);
    Object.assign(cap.goods, { warp_core: 2, xeno_luxury: 3, exotic_matter: 4, terraform_seed: 5 });
    const deck = createInitialDeck(new SeededRng(1));

    const restored = deserializeSaveFile(serializeSaveFile(engine.state, deck)).world;
    expect(restored.starSystems).toEqual(engine.state.starSystems);
    expect(restored.alienPowers).toEqual(engine.state.alienPowers);
    expect(restored.xenoRelations).toEqual(engine.state.xenoRelations);
    expect(restored.peacefulGalaxy).toBe(true);
    expect(restored.settlements[0].goods).toMatchObject({ warp_core: 2, xeno_luxury: 3, exotic_matter: 4, terraform_seed: 5 });

    // Pre-6C save: no galaxy fields, old `xeno_exo` id, no Vael ruins
    const legacy = JSON.parse(serializeSaveFile(engine.state, deck));
    delete legacy.world.starSystems;
    delete legacy.world.alienPowers;
    delete legacy.world.xenoRelations;
    delete legacy.world.peacefulGalaxy;
    legacy.world.celestialBodies = legacy.world.celestialBodies
      .filter((b: { id: string }) => !['velari_haven', 'lithari_spire', 'custodes_vault'].includes(b.id))
      .map((b: { id: string }) => (b.id === 'xeno_vael' ? { ...b, id: 'xeno_exo', tiles: [], discovered: false } : b));
    legacy.world.xenoSites = legacy.world.xenoSites.filter((x: { bodyId: string }) => x.bodyId !== 'xeno_vael');
    const migrated = deserializeSaveFile(JSON.stringify(legacy)).world;
    expect(migrated.celestialBodies.map((b) => b.id)).toContain('xeno_vael');
    expect(migrated.celestialBodies.map((b) => b.id)).not.toContain('xeno_exo');
    expect(migrated.starSystems).toEqual(generateGalaxy(engine.state.seed).starSystems);
    expect(migrated.alienPowers).toHaveLength(4);
    expect(migrated.xenoRelations).toEqual([]);
    expect(migrated.peacefulGalaxy).toBe(false);
    expect(migrated.xenoSites.some((x) => x.bodyId === 'xeno_vael')).toBe(true);
    expect(new Set(migrated.xenoSites.map((x) => x.id)).size).toBe(migrated.xenoSites.length);

    const loaded = new WorldEngine({ seed: 1, subdivisions: 3 });
    loaded.loadState(migrated);
    expect(loaded.state.starSystems).toHaveLength(5);
  });
});
