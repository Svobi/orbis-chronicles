import { getArtifactBonusesForCiv } from './artifacts';
import { gainCardDiscovery } from './cards';
import { OBSERVATORY_SCAN_ORDER } from './celestial';
import { getDecreeModifiersForCiv } from './decrees';
import { isMegaprojectCompleted } from './megaprojects';
import { isTerraformableExoplanet } from './terraform';
import {
  DEPOSIT_HARVEST_TABLE,
  addGood,
  consumeEdibleFood,
  getGood,
  getMasteryEfficiency,
  getTotalFood,
} from './data/economyCatalog';
import { RESOURCE_LABELS } from './data/catalog';
import { ProductionHooks, advanceMastery } from './production';
import { SeededRng } from './rng';
import {
  CelestialBodyId,
  Civilization,
  ColonyBuildingType,
  ColonyNeeds,
  ColonyTier,
  MemoryEntry,
  OffworldColony,
  ShipMission,
  WorldState,
} from './types';

function clampNeed(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Ensures `colony.needs` exists (migrating legacy colonies cleanly). */
export function ensureColonyNeeds(colony: OffworldColony): ColonyNeeds {
  if (!colony.needs) {
    colony.needs = {
      water: colony.lifeSupport,
      food: colony.lifeSupport,
      lifeSupport: colony.lifeSupport,
      health: Math.round((colony.lifeSupport + colony.morale) / 2),
      morale: colony.morale,
    };
  }
  return colony.needs;
}

/** Hooks shared by the Phase 6A space layer (colonies, missions & space AI). */
export interface SpaceHooks extends ProductionHooks {
  nextId: () => number;
  discoverBody: (bodyId: CelestialBodyId) => { ok: boolean; message: string };
}

export function pushSpaceMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 40): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

export const COLONY_TIER_META: Record<ColonyTier, { label: string; icon: string; popCap: number }> = {
  outpost: { label: 'Außenposten', icon: '⛺', popCap: 8 },
  dome: { label: 'Mond-Kuppel', icon: '🫧', popCap: 16 },
  base: { label: 'Mond-Basis mit Observatorium', icon: '🔭', popCap: 30 },
};

export const COLONY_BUILDING_META: Record<ColonyBuildingType, { label: string; icon: string }> = {
  landing_pad: { label: 'Landeplatz', icon: '🛬' },
  he3_extractor: { label: 'Helium-3-Extraktor', icon: '⚡' },
  pressure_dome: { label: 'Druckkuppel', icon: '🫧' },
  lunar_observatory: { label: 'Mond-Observatorium', icon: '🔭' },
  fusion_reactor: { label: 'Fusionsreaktor', icon: '⚛️' },
  xeno_lab: { label: 'Xeno-Labor', icon: '👽' },
  terraform_station: { label: 'Terraform-Station', icon: '🌱' },
};

/** Off-world deposits colonies extract autonomously (Xeno-Reliktstätten only once their ruin is excavated). */
const COLONY_EXTRACTABLE = new Set<string>(['helium3', 'lunar_titanium', 'water_ice', 'dark_crystal', 'xeno_relic', 'exotic_matter']);

const COLONY_NAMES = ['Tranquilla', 'Lumen', 'Kopernika', 'Aurora', 'Mare Nova', 'Helios', 'Selenis', 'Argentum'];

export function getCivColonies(state: WorldState, civId: number): OffworldColony[] {
  return state.colonies.filter((c) => c.civId === civId);
}

export function findColonyAtTile(state: WorldState, bodyId: CelestialBodyId, tileId: number): OffworldColony | null {
  return state.colonies.find((c) => c.bodyId === bodyId && c.tileId === tileId) ?? null;
}

/** Construction metal on hand: Mond-Titan first, freighted home Stahl as fallback. */
export function getBuildMetal(colony: OffworldColony): number {
  return getGood(colony.goods, 'lunar_titanium') + getGood(colony.goods, 'steel');
}

function consumeBuildMetal(colony: OffworldColony, amount: number): void {
  const ti = Math.min(getGood(colony.goods, 'lunar_titanium'), amount);
  addGood(colony.goods, 'lunar_titanium', -ti);
  addGood(colony.goods, 'steel', -(amount - ti));
}

/** Mond-Titan a colony keeps for its own next upgrade (the rest is freighted home). */
export function getTitaniumReserve(colony: OffworldColony): number {
  if (!colony.buildings.includes('he3_extractor')) return 2;
  if (colony.tier === 'outpost') return 4;
  if (colony.tier === 'dome' && !colony.buildings.includes('lunar_observatory')) return 6;
  return 0;
}

/**
 * Founds an abstract Lunar Colony on the best free tile of `bodyId`: Helium-3 / Mond-Titan on the tile
 * itself or its immediate neighbors score highest, other colonies keep a one-tile distance.
 */
export function foundColony(
  state: WorldState,
  civ: Civilization,
  bodyId: CelestialBodyId,
  mission: ShipMission,
  hooks: SpaceHooks,
): OffworldColony | null {
  const body = state.celestialBodies.find((b) => b.id === bodyId);
  if (!body || body.tiles.length === 0) return null;
  const tiles = body.tiles;

  const blocked = new Set<number>();
  for (const c of state.colonies) {
    if (c.bodyId !== bodyId) continue;
    blocked.add(c.tileId);
    for (const n of tiles[c.tileId]?.neighbors ?? []) blocked.add(n);
  }
  const DEPOSIT_WEIGHT: Record<string, number> = {
    helium3: 3,
    lunar_titanium: 2,
    dark_crystal: 2.5,
    water_ice: 1.5,
    xeno_relic: 1.5,
    exotic_matter: 3,
  };
  const depositValue = (resource: string, amount: number): number => (DEPOSIT_WEIGHT[resource] ?? 0) * (amount / 50);

  let best = -1;
  let bestScore = -1;
  const ruinTiles = new Set(state.xenoSites.filter((x) => x.bodyId === bodyId).map((x) => x.tileId));
  for (const t of tiles) {
    if (blocked.has(t.id) || ruinTiles.has(t.id)) continue;
    let score = depositValue(t.resource, t.resourceAmount);
    const inReach = new Set([t.resource]);
    for (const n of t.neighbors) {
      score += depositValue(tiles[n].resource, tiles[n].resourceAmount) * 0.8;
      inReach.add(tiles[n].resource);
    }
    if (inReach.has('helium3') && inReach.has('lunar_titanium')) score += 2.5;
    if (t.biome === 'lunar_maria') score += 0.15;
    if (score > bestScore) {
      bestScore = score;
      best = t.id;
    }
  }
  if (best < 0) return null;

  const tile = tiles[best];
  const usedNames = new Set(state.colonies.map((c) => c.name));
  const freeName = COLONY_NAMES.map((n) => `${n}-Station`).find((n) => !usedNames.has(n));
  const colony: OffworldColony = {
    id: hooks.nextId(),
    civId: civ.id,
    bodyId,
    tileId: best,
    name: freeName ?? `Kolonie ${state.colonies.length + 1}`,
    foundedYear: state.year,
    tier: 'outpost',
    population: Math.max(2, mission.crew),
    goods: { ...mission.cargo },
    buildings: ['landing_pad'],
    lifeSupport: 75,
    morale: 75,
    needs: {
      water: 80,
      food: 80,
      lifeSupport: 75,
      health: 85,
      morale: 75,
    },
    hydroponicsActive: false,
    shortages: [],
    chronicle: [{ year: state.year, icon: '🌕', text: `Gegründet von der Crew der „${mission.name}“.` }],
    he3Harvested: 0,
    titaniumHarvested: 0,
    he3ShippedHome: 0,
  };
  tile.ownerCivId = civ.id;
  if (!tile.customName) tile.customName = colony.name;
  state.colonies.push(colony);

  const isExo = body.kind !== 'moon';
  const msg = isExo
    ? `${body.icon} Exoplaneten-Kolonie! ${civ.name} gründet „${colony.name}“ auf ${body.name} — die erste Siedlung unter fremder Sonne! (+30 ⚡)`
    : `🌕 Mond-Kolonie! ${civ.name} gründet „${colony.name}“ auf ${body.name} — erster Fußabdruck im Regolith! (+20 ⚡)`;
  if (isExo) colony.chronicle[0] = { year: state.year, icon: body.icon, text: `Gegründet von der Crew der „${mission.name}“.` };
  pushSpaceMemory(state.chronicle, { year: state.year, icon: isExo ? body.icon : '🌕', text: msg }, 50);
  hooks.onTicker(isExo ? body.icon : '🌕', msg, null, { civId: civ.id });
  hooks.onWorldPoints(isExo ? 30 : 20);
  hooks.onSoundCue('milestone');
  advanceMastery(state, civ, 'colony_craft', 3, null, hooks);
  return colony;
}

/**
 * Adds observatory scan progress toward the next undiscovered world (Phase 6A: Ares-IV) and
 * discovers it at 100 %. Returns the scanned body id (or null when nothing is left to find).
 */
export function applyScanProgress(
  state: WorldState,
  gain: number,
  hooks: SpaceHooks,
  discovererLabel: string,
  civId?: number,
): CelestialBodyId | null {
  const target = OBSERVATORY_SCAN_ORDER.map((id) => state.celestialBodies.find((b) => b.id === id)).find(
    (b) => b !== undefined && !b.discovered,
  );
  if (!target) return null;
  if (civId !== undefined) {
    gain *= getDecreeModifiersForCiv(state.activeDecrees, civId).spaceProgressMult;
    const scanCiv = state.civilizations.find((c) => c.id === civId);
    if (scanCiv) gain *= getArtifactBonusesForCiv(state, scanCiv).spaceProgressMult;
  }
  target.scanProgress = Math.min(100, Number((target.scanProgress + gain).toFixed(1)));
  if (target.scanProgress >= 100) {
    hooks.discoverBody(target.id);
    const msg = `🪐 ${discovererLabel} entdeckt ${target.name}! Eine neue Welt am Himmel — sichtbar im Himmelskörper-Wechsler (+30 ⚡)`;
    pushSpaceMemory(state.chronicle, { year: state.year, icon: '🪐', text: msg }, 50);
    hooks.onTicker('🪐', msg, null, civId !== undefined ? { civId } : undefined);
    hooks.onWorldPoints(30);
    hooks.onSoundCue('milestone');
  }
  return target.id;
}

/**
 * Yearly abstract simulation of every off-world colony (no citizen agents — O(colonies)):
 * water from ice, life support consumption, autonomous Helium-3 / Mond-Titan extraction with real
 * exhaustion, tier upgrades (Außenposten → Mond-Kuppel → Mond-Basis) and Lunar Observatory scanning.
 */
export function stepColoniesYearly(state: WorldState, rng: SeededRng, hooks: SpaceHooks): void {
  const civById = new Map(state.civilizations.map((c) => [c.id, c]));

  for (const colony of [...state.colonies]) {
    const civ = civById.get(colony.civId);
    const body = state.celestialBodies.find((b) => b.id === colony.bodyId);
    const tile = body?.tiles[colony.tileId];
    if (!civ || !body || !tile) continue;
    const tiles = body.tiles;
    const g = colony.goods;
    const pop = Math.max(1, colony.population);
    const ccEff = getMasteryEfficiency(civ.mastery.colony_craft);
    const note = (icon: string, text: string) => pushSpaceMemory(colony.chronicle, { year: state.year, icon, text }, 24);
    const needs = ensureColonyNeeds(colony);

    // 1. Melt water ice for drinking water & track water need
    const leak = 1 / Math.sqrt(Math.max(0.3, ccEff));
    const wantWater = pop * 0.5 * leak;
    if (getGood(g, 'water') < wantWater && getGood(g, 'water_ice') >= 1) {
      const melt = Math.min(getGood(g, 'water_ice'), Math.ceil(wantWater / 2));
      addGood(g, 'water_ice', -melt);
      addGood(g, 'water', melt * 2);
    }
    const gotWater = Math.min(getGood(g, 'water'), wantWater);
    addGood(g, 'water', -gotWater);
    const waterCov = wantWater > 0 ? gotWater / wantWater : 1;
    needs.water = clampNeed(needs.water + (waterCov - 0.65) * 55 + (body.terraformed ? 5 : 0));

    // 2. Hydroponics (colony_craft >= 55 %) grow food ONLY when the colony has enough water
    const hydroActive = civ.mastery.colony_craft >= 55 && gotWater >= wantWater * 0.5;
    colony.hydroponicsActive = hydroActive;
    if (hydroActive) addGood(g, 'food', Number((pop * 0.3 * ccEff).toFixed(1)));

    const wantFood = pop * 0.5 * leak;
    const gotFood = consumeEdibleFood(g, wantFood);
    const foodCov = wantFood > 0 ? gotFood / wantFood : 1;
    needs.food = clampNeed(needs.food + (foodCov - 0.65) * 55);

    // 3. Life support: leaky early habitats consume far more; terraformed worlds cut kit need by 75 %
    const terraformedMult = body.terraformed ? 0.25 : 1;
    const wantKits = pop * 0.2 * leak * terraformedMult;
    const gotKits = Math.min(getGood(g, 'life_support'), wantKits);
    addGood(g, 'life_support', -gotKits);
    const kitCov = wantKits > 0 ? gotKits / wantKits : 1;
    const hasPressureDome = colony.buildings.includes('pressure_dome');
    const lsCoverage = kitCov * 0.6 + waterCov * 0.2 + foodCov * 0.2;
    needs.lifeSupport = clampNeed(
      needs.lifeSupport + (lsCoverage - 0.6) * 45 + (hasPressureDome ? 3 : 0) + (body.terraformed ? 6 : 0),
    );
    colony.lifeSupport = needs.lifeSupport;

    // 3b. Health & radiation/low-gravity medicine consumption
    const hazard = body.terraformed ? 0.05 : body.kind === 'moon' ? 0.14 : 0.22;
    const wantMed = Math.max(0.5, pop * hazard * 0.5);
    const gotMed = Math.min(getGood(g, 'medicine'), wantMed);
    addGood(g, 'medicine', -gotMed);
    const medCov = wantMed > 0 ? gotMed / wantMed : 1;
    if (needs.water < 25 || needs.food < 25 || needs.lifeSupport < 25) {
      let drain = 0;
      if (needs.water < 25) drain += 18;
      if (needs.food < 25) drain += 16;
      if (needs.lifeSupport < 25) drain += 18;
      needs.health = clampNeed(needs.health - drain + (medCov >= 0.8 ? 4 : 0));
    } else if (needs.water >= 50 && needs.food >= 50 && needs.lifeSupport >= 50 && (medCov >= 0.7 || body.terraformed)) {
      const targetHealth = body.terraformed ? 98 : 92 + Math.round(medCov * 8);
      needs.health = clampNeed(needs.health + Math.max(4, Math.round((targetHealth - needs.health) * 0.45)));
    } else {
      const medGap = 1 - medCov;
      const delta = body.terraformed ? 3 : -Math.round(hazard * 35 * medGap) + (medCov > 0.4 ? 2 : 0);
      needs.health = clampNeed(needs.health + delta);
    }

    // 3c. Morale driven by all core needs + colony landmarks/megaprojects
    const hasObservatory = colony.buildings.includes('lunar_observatory');
    const mirrorMorale = isMegaprojectCompleted(state, 'terraform_mirror') ? 15 : 0;
    const avgCore = (needs.water + needs.food + needs.lifeSupport + needs.health) / 4;
    const moraleTarget = Math.min(
      100,
      avgCore + (hasObservatory ? 10 : 0) + (hasPressureDome ? 6 : 0) + mirrorMorale + (body.terraformed ? 10 : 0),
    );
    needs.morale = clampNeed(needs.morale + (moraleTarget - needs.morale) * 0.45);
    colony.morale = needs.morale;

    // 3d. Real Colony Mortality when core needs collapse
    const criticalFailure = needs.health < 20 || colony.lifeSupport < 20 || (needs.water < 12 && needs.food < 12);
    const deathChance = needs.health <= 10 || colony.lifeSupport <= 10 ? 1 : 0.6;
    if (criticalFailure && rng.chance(deathChance)) {
      colony.population = Math.max(0, colony.population - 1);
      const cause =
        needs.water < 15
          ? 'Verdurstet'
          : needs.food < 15
            ? 'Verhungert'
            : colony.lifeSupport < 20
              ? 'Lebenserhaltung versagt'
              : 'Strahlenkrankheit';
      note('⚠️', `${cause} — ein Siedler verloren (💧 ${needs.water} % · 🍞 ${needs.food} % · 🩺 ${needs.health} %)`);
      hooks.onTicker('⚠️', `${colony.name} (${civ.name}): ${cause} — ein Siedler verloren!`, null, { civId: civ.id });
    }
    if (colony.population <= 0) {
      state.colonies = state.colonies.filter((c) => c.id !== colony.id);
      tile.ownerCivId = null;
      const msg = `🕯️ Die Kolonie „${colony.name}“ von ${civ.name} auf ${body.name} wurde aufgegeben — niemand hat überlebt.`;
      pushSpaceMemory(state.chronicle, { year: state.year, icon: '🕯️', text: msg }, 50);
      hooks.onTicker('🕯️', msg, null, { civId: civ.id });
      continue;
    }

    // 4. Autonomous extraction on the colony tile & immediate neighbors (real exhaustion!)
    const workers = Math.min(1, colony.population / 4);
    const extractor = colony.buildings.includes('he3_extractor') ? 1.7 : 1;
    for (const tid of [colony.tileId, ...tile.neighbors]) {
      const t = tiles[tid];
      if (!t || t.resourceAmount <= 0 || !COLONY_EXTRACTABLE.has(t.resource)) continue;
      if (
        t.resource === 'xeno_relic' &&
        !state.xenoSites.some((x) => x.bodyId === colony.bodyId && x.tileId === tid && x.recoveredByCivIds.includes(civ.id))
      ) {
        continue;
      }
      const def = DEPOSIT_HARVEST_TABLE[t.resource];
      if (!def) continue;
      const skill = civ.mastery[def.domain];
      const reach = tid === colony.tileId ? 1 : 0.7;
      const mult = def.primaryGood === 'helium3' ? extractor : 1;
      const amount = Number(
        Math.min(t.resourceAmount, def.baseYield * getMasteryEfficiency(skill) * workers * reach * mult * 1.5).toFixed(1),
      );
      if (amount <= 0) continue;
      addGood(g, def.primaryGood, amount);
      if (def.primaryGood === 'helium3') colony.he3Harvested = Number((colony.he3Harvested + amount).toFixed(1));
      else if (def.primaryGood === 'lunar_titanium') colony.titaniumHarvested = Number((colony.titaniumHarvested + amount).toFixed(1));
      for (const bp of def.byProducts ?? []) {
        if (skill >= (bp.minSkill ?? 0) && rng.chance(bp.chance)) {
          addGood(g, bp.good, bp.amount);
          if (bp.announce) hooks.onTicker('✨', `${colony.name} findet seltenes Sternen-Erz im Mond-Gestein!`, null, { civId: civ.id });
        }
      }
      t.resourceAmount = Math.max(0, Number((t.resourceAmount - amount * def.depleteFactor * 2).toFixed(1)));
      if (t.resourceAmount <= 0.5) {
        const label = RESOURCE_LABELS[t.resource].replace(/^\S+\s/, '');
        t.resourceAmount = 0;
        note('⛏️', `Ein ${label} ist erschöpft.`);
        hooks.onTicker('⛏️', `${colony.name}: Ein ${label} auf ${body.name} ist erschöpft!`, null, { civId: civ.id });
      }
      advanceMastery(state, civ, def.domain, 0.25, null, hooks);
      gainCardDiscovery(state, civ, 1.5);
    }

    // 5. Colony buildings & tier upgrades
    if (!colony.buildings.includes('he3_extractor') && getBuildMetal(colony) >= 2) {
      consumeBuildMetal(colony, 2);
      colony.buildings.push('he3_extractor');
      note('⚡', 'Der erste Helium-3-Extraktor läuft!');
      hooks.onTicker('⚡', `${colony.name} (${civ.name}) nimmt einen Helium-3-Extraktor in Betrieb!`, null, { civId: civ.id });
    }
    if (
      colony.tier === 'outpost' &&
      colony.population >= 6 &&
      civ.mastery.colony_craft >= 15 &&
      colony.lifeSupport >= 45 &&
      getBuildMetal(colony) >= 4
    ) {
      consumeBuildMetal(colony, 4);
      colony.tier = 'dome';
      colony.buildings.push('pressure_dome');
      const msg = `🫧 ${colony.name} (${civ.name}) wächst zur Mond-Kuppel — eine leuchtende Druckkuppel über dem Regolith! (+10 ⚡)`;
      note('🫧', 'Die Druckkuppel ist geschlossen — wir atmen freier.');
      pushSpaceMemory(state.chronicle, { year: state.year, icon: '🫧', text: msg }, 50);
      hooks.onTicker('🫧', msg, null, { civId: civ.id });
      hooks.onWorldPoints(10);
    }
    if (
      colony.tier === 'dome' &&
      !hasObservatory &&
      colony.population >= 8 &&
      civ.mastery.optics_craft >= 55 &&
      getBuildMetal(colony) >= 6 &&
      getGood(g, 'lenses') >= 2
    ) {
      consumeBuildMetal(colony, 6);
      addGood(g, 'lenses', -2);
      colony.tier = 'base';
      colony.buildings.push('lunar_observatory');
      const msg = `🔭 ${colony.name} (${civ.name}) wird zur Mond-Basis mit Observatorium — der Blick ins Sonnensystem öffnet sich! (+20 ⚡)`;
      note('🔭', 'Das Mond-Observatorium richtet sein Teleskop auf die Nachbarwelten.');
      pushSpaceMemory(state.chronicle, { year: state.year, icon: '🔭', text: msg }, 50);
      hooks.onTicker('🔭', msg, null, { civId: civ.id });
      hooks.onWorldPoints(20);
      hooks.onSoundCue('milestone');
    }

    // 5b. Phase 6B: Fusionsreaktor (Raumfahrt ≥ 55 %) & Xeno-Labor next to an unexcavated ruin
    if (
      !colony.buildings.includes('fusion_reactor') &&
      civ.mastery.astro_craft >= 55 &&
      getGood(g, 'helium3') >= 4 &&
      getBuildMetal(colony) >= 4
    ) {
      consumeBuildMetal(colony, 4);
      colony.buildings.push('fusion_reactor');
      note('⚛️', 'Der Fusionsreaktor zündet — Strom für Kuppeln und Grabungen!');
      hooks.onTicker('⚛️', `${colony.name} (${civ.name}) zündet einen Helium-3-Fusionsreaktor!`, null, { civId: civ.id });
    }
    if (colony.buildings.includes('fusion_reactor') && getGood(g, 'helium3') >= 2) {
      // Reactor power: 2 He-3 → 1 Fusionszelle and steadier life support
      addGood(g, 'helium3', -2);
      addGood(g, 'fusion_cell', 1);
      colony.lifeSupport = Math.min(100, colony.lifeSupport + 4);
      needs.lifeSupport = colony.lifeSupport;
    }
    const unexcavatedRuin = state.xenoSites.some((x) => x.bodyId === colony.bodyId && !x.recoveredByCivIds.includes(civ.id));
    if (!colony.buildings.includes('xeno_lab') && unexcavatedRuin && colony.population >= 4 && getBuildMetal(colony) >= 3) {
      consumeBuildMetal(colony, 3);
      colony.buildings.push('xeno_lab');
      note('👽', 'Ein Xeno-Labor erforscht die fremden Ruinen.');
      hooks.onTicker('👽', `${colony.name} (${civ.name}) eröffnet ein Xeno-Labor an den fremden Ruinen!`, null, { civId: civ.id });
    }
    if (
      isTerraformableExoplanet(body) &&
      !colony.buildings.includes('terraform_station') &&
      civ.epoch >= 8 &&
      (civ.mastery.terraform_craft ?? 0) >= 30 &&
      getBuildMetal(colony) >= 3
    ) {
      consumeBuildMetal(colony, 3);
      colony.buildings.push('terraform_station');
      note('🌱', 'Eine Terraform-Station beginnt mit dem Aufbau einer Biosphäre!');
      hooks.onTicker('🌱', `${colony.name} (${civ.name}) errichtet eine Terraform-Station auf ${body.name}!`, null, {
        civId: civ.id,
      });
    }
    if (body.kind !== 'moon' && rng.chance(0.5)) {
      // Living on a hostile exoplanet teaches the first steps of terraforming
      advanceMastery(state, civ, 'terraform_craft', 0.6, null, hooks);
    }

    // 6. Learning by living: every colony year teaches Astro-Kolonisation
    advanceMastery(state, civ, 'colony_craft', 1.4, null, hooks);

    // 7. Natural growth in healthy colonies
    const yearsOfSupplies = Math.min(getGood(g, 'water') + getGood(g, 'water_ice') * 2, getTotalFood(g)) / (pop * 0.5);
    if (
      colony.lifeSupport >= 70 &&
      needs.water >= 65 &&
      needs.food >= 65 &&
      needs.health >= 65 &&
      yearsOfSupplies >= 2 &&
      colony.population < COLONY_TIER_META[colony.tier].popCap &&
      rng.chance(0.35)
    ) {
      colony.population += 1;
    }

    // 8. Lunar Observatory scanning → discovers Ares-IV
    if (colony.buildings.includes('lunar_observatory')) {
      const opticsBonus = getGood(g, 'precision_optics') >= 1 ? 1.25 : 1;
      const gain = 6 * getMasteryEfficiency(civ.mastery.optics_craft) * opticsBonus;
      if (applyScanProgress(state, gain, hooks, `Das Mond-Observatorium von ${colony.name} (${civ.name})`, civ.id)) {
        advanceMastery(state, civ, 'optics_craft', 1.0, null, hooks);
      }
    }

    // 9. Shortage warnings for the inspector
    const shortages: string[] = [];
    if (getGood(g, 'water') + getGood(g, 'water_ice') * 2 < pop * 0.6 || needs.water < 45) shortages.push('💧 Wasser knapp');
    if (getTotalFood(g) < pop * 0.6 || needs.food < 45) shortages.push('🍞 Rationen knapp');
    if (getGood(g, 'life_support') < pop * 0.25 || needs.lifeSupport < 45) shortages.push('🫁 Lebenserhaltung knapp');
    if (getGood(g, 'medicine') < Math.max(1, Math.ceil(pop * 0.15))) shortages.push('🩺 Medizin knapp');
    if (needs.health < 45) shortages.push('⚠️ Gesundheit kritisch');
    colony.shortages = shortages;
  }
}
