import { getArtifactBonusesForCiv } from './artifacts';
import { INTERPLANETARY_BODY_IDS } from './celestial';
import { COLONY_TIER_META, SpaceHooks, getCivColonies } from './colonies';
import {
  MASTERY_BY_ID,
  PRODUCTION_RECIPES,
  addGood,
  getGood,
  getMasteryEfficiency,
  getTotalFood,
  meetsRecipeRequirements,
} from './data/economyCatalog';
import { getDecreeModifiersForCiv } from './decrees';
import { hasTradeGoodsFor } from './alienPowers';
import {
  canAffordLaunch,
  canUseFusionDrive,
  canUseWarpDrive,
  getYearFraction,
  launchColonySupplyFreighter,
  launchMission,
} from './missions';
import { advanceMastery, syncLegacyStockpile } from './production';
import { SeededRng } from './rng';
import { Civilization, GoodId, OffworldColony, Settlement, WorldState } from './types';

/** Space recipes the AI prepares on demand before a launch (target stock, recipe id). */
const LAUNCH_PREP: { recipeId: string; good: GoodId; target: number }[] = [
  { recipeId: 'fuel_rocket_h2', good: 'rocket_fuel', target: 8 },
  { recipeId: 'pack_life_support', good: 'life_support', target: 6 },
  { recipeId: 'forge_hull_plating', good: 'hull_plating', target: 2 },
  // Phase 6B: keep a reserve of Fusionszellen for the fusion drive (Epoch 7)
  { recipeId: 'fuse_helium3', good: 'fusion_cell', target: 4 },
  // Phase 6C: one Sprung-Kern powers the warp drive (Epoch 8)
  { recipeId: 'forge_warp_core', good: 'warp_core', target: 1 },
];

/**
 * Picks one interstellar launch: an envoy to a discovered but uncontacted alien power, a trade freighter to a
 * contacted, non-hostile power with goods it desires, or a colony ship to a discovered Xeno-Vael.
 */
function planInterstellarLaunch(
  state: WorldState,
  civ: Civilization,
  site: Settlement,
  colonies: OffworldColony[],
  rng: SeededRng,
  hooks: SpaceHooks,
): boolean {
  const discovered = state.starSystems.filter((s) => s.discovered && s.distanceLy > 0);
  for (const sys of discovered) {
    const alien = state.alienPowers.find((a) => a.homeSystemId === sys.id && !a.contactedByCivIds.includes(civ.id));
    if (alien && canAffordLaunch(site, 'envoy')) {
      return launchMission(state, civ, site, 'envoy', rng, hooks, null, sys.bodyIds[0], alien.id) !== null;
    }
  }
  const partners = state.alienPowers.filter((a) => {
    const rel = state.xenoRelations.find((r) => r.civAId === civ.id && r.civBId === -a.id);
    return rel !== undefined && (rel.status !== 'conflict' || state.peacefulGalaxy) && hasTradeGoodsFor(site, a);
  });
  if (partners.length > 0 && canAffordLaunch(site, 'freighter')) {
    const alien = partners[rng.int(0, partners.length - 1)];
    return launchMission(state, civ, site, 'freighter', rng, hooks, null, alien.controlledBodyIds[0], alien.id) !== null;
  }
  const vael = state.celestialBodies.find((b) => b.id === 'xeno_vael');
  if (vael?.discovered && vael.tiles.length > 0 && !colonies.some((c) => c.bodyId === 'xeno_vael') && canAffordLaunch(site, 'colony_ship')) {
    return launchMission(state, civ, site, 'colony_ship', rng, hooks, null, 'xeno_vael') !== null;
  }
  return false;
}

/** Dry, hungry, sick, or life-support-short colonies needing resupply. */
export function isColonyNeedy(colony: OffworldColony): boolean {
  const pop = Math.max(1, colony.population);
  const waterTotal = getGood(colony.goods, 'water') + getGood(colony.goods, 'water_ice') * 2;
  const foodTotal = getTotalFood(colony.goods);
  const ls = getGood(colony.goods, 'life_support');
  const med = getGood(colony.goods, 'medicine');
  const needs = colony.needs;
  return (
    waterTotal < pop * 1.4 ||
    foodTotal < pop * 1.4 ||
    ls < Math.max(3, pop * 0.5) ||
    (med < Math.max(1, Math.ceil(pop * 0.15)) && (needs?.health ?? 70) < 75) ||
    (needs !== undefined && (needs.water < 55 || needs.food < 55 || needs.lifeSupport < 55 || needs.health < 55))
  );
}

/**
 * Pulls surplus water, rations & medicine from sister home settlements when the spaceport needs
 * provisions for a colony supply freighter, always protecting each donor's own population reserve.
 */
export function provisionSpaceportFromSisterSettlements(
  state: WorldState,
  civ: Civilization,
  site: Settlement,
  colony: OffworldColony | null,
): void {
  const sisters = state.settlements.filter((s) => s.civId === civ.id && s.id !== site.id);
  if (sisters.length === 0) return;
  const pop = colony?.population ?? 4;
  const targets: { good: GoodId; want: number; isFood?: boolean }[] = [
    { good: 'water', want: Math.max(12, Math.ceil(pop * 2.5)) },
    { good: 'salted_food', want: Math.max(10, Math.ceil(pop * 2.4)), isFood: true },
    { good: 'cheese', want: Math.max(6, Math.ceil(pop * 1.2)), isFood: true },
    { good: 'honey', want: Math.max(4, Math.ceil(pop * 0.8)), isFood: true },
    { good: 'food', want: Math.max(8, Math.ceil(pop * 1.5)), isFood: true },
    { good: 'medicine', want: Math.max(3, Math.ceil(pop * 0.4)) },
  ];

  for (const t of targets) {
    const have = t.isFood ? getTotalFood(site.goods) : getGood(site.goods, t.good);
    let missing = Math.max(0, Math.ceil(t.want - have));
    if (missing <= 0) continue;

    for (const donor of sisters) {
      if (missing <= 0) break;
      const donorPop = Math.max(1, state.citizens.filter((c) => c.settlementId === donor.id).length);
      const reserve = t.good === 'water' || t.isFood ? donorPop * 1.5 + 4 : 3;
      const surplus = Math.floor(getGood(donor.goods, t.good) - reserve);
      if (surplus <= 0) continue;
      const transfer = Math.min(missing, surplus);
      addGood(donor.goods, t.good, -transfer);
      addGood(site.goods, t.good, transfer);
      syncLegacyStockpile(donor);
      syncLegacyStockpile(site);
      donor.logisticsLog = donor.logisticsLog ?? [];
      donor.logisticsLog.unshift({
        year: state.year,
        direction: 'out',
        otherSettlementName: site.name,
        good: t.good,
        amount: transfer,
      });
      if (donor.logisticsLog.length > 8) donor.logisticsLog.length = 8;
      site.logisticsLog = site.logisticsLog ?? [];
      site.logisticsLog.unshift({
        year: state.year,
        direction: 'in',
        otherSettlementName: donor.name,
        good: t.good,
        amount: transfer,
      });
      if (site.logisticsLog.length > 8) site.logisticsLog.length = 8;
      missing -= transfer;
    }
  }
}

/** Runs one space recipe at the launch site (lossy at low mastery, always teaches the domain). */
function runSpaceRecipe(
  state: WorldState,
  civ: Civilization,
  st: Settlement,
  recipeId: string,
  rng: SeededRng,
  hooks: SpaceHooks,
): boolean {
  const recipe = PRODUCTION_RECIPES.find((r) => r.id === recipeId);
  if (!recipe || !meetsRecipeRequirements(civ, recipe)) return false;
  for (const [k, v] of Object.entries(recipe.inputs)) {
    if (getGood(st.goods, k as GoodId) < (v ?? 0)) return false;
  }
  for (const [k, v] of Object.entries(recipe.inputs)) addGood(st.goods, k as GoodId, -(v ?? 0));
  const skill = civ.mastery[recipe.domain];
  let produced = Math.floor(recipe.baseOutput * getMasteryEfficiency(skill) * rng.range(0.82, 1.16));
  if (skill < 15 && rng.chance(0.32)) produced = Math.max(0, produced - 1);
  if (produced > 0) addGood(st.goods, recipe.outputGood, produced);
  if (skill < 25 && produced <= 1) {
    civ.failedProductions += 1;
    const thought = MASTERY_BY_ID.get(recipe.domain)?.failureThought;
    if (thought && rng.chance(0.4)) {
      hooks.onTicker('🔧', `${civ.name} übt „${recipe.label}“ (${Math.round(skill)} %): ${thought}`, state.tiles[st.tileId] ?? null, {
        civId: civ.id,
        settlementId: st.id,
      });
    }
  }
  advanceMastery(state, civ, recipe.domain, recipe.skillGain, state.tiles[st.tileId] ?? null, hooks);
  return true;
}

/**
 * Autonomous yearly space planning for every civilization in Epoch 6+ with a Spaceport:
 * prepares rocket fuel / life support / hull plating / Fusionszellen, launches the first Moon expedition,
 * sends colony ships to grow the outpost, dispatches recurring Supply Freighters to dry or needy colonies
 * (from home, or water from an ice colony such as Kryos-II) — freighters haul Helium-3, Dunkle Kristalle,
 * Alien-Legierung & Mond-Titan home — and, with the fusion drive, sends colony ships to discovered exoplanets.
 */
export function stepSpaceAIYearly(state: WorldState, rng: SeededRng, hooks: SpaceHooks): void {
  const now = getYearFraction(state);
  for (const civ of state.civilizations) {
    if (civ.epoch < 6) continue;
    const ports = state.settlements.filter((s) => s.civId === civ.id && s.buildings.includes('spaceport'));
    if (ports.length === 0) continue;
    const site = ports.find((s) => s.isCapital) ?? ports[0];

    for (const prep of LAUNCH_PREP) {
      if (getGood(site.goods, prep.good) < prep.target) runSpaceRecipe(state, civ, site, prep.recipeId, rng, hooks);
    }
    syncLegacyStockpile(site);

    const colonies = getCivColonies(state, civ.id);
    const enRoute = state.missions.filter((m) => m.civId === civ.id && m.status === 'en_route');

    // 1. Recurring Supply Freighters to dry / hungry / sick colonies (one in-flight per needy colony)
    let suppliedThisYear = false;
    const needy = colonies
      .filter((c) => isColonyNeedy(c) && !enRoute.some((m) => m.targetColonyId === c.id && m.toBodyId === c.bodyId))
      .sort((a, b) => Math.min(a.lifeSupport, a.needs?.health ?? a.lifeSupport) - Math.min(b.lifeSupport, b.needs?.health ?? b.lifeSupport));
    for (const colony of needy) {
      const needsWater =
        getGood(colony.goods, 'water') + getGood(colony.goods, 'water_ice') * 2 < colony.population * 1.4 ||
        (colony.needs?.water ?? 100) < 55;
      const needsFood =
        getTotalFood(colony.goods) < colony.population * 1.4 || (colony.needs?.food ?? 100) < 55;
      const colonySource = colonies.find(
        (c) =>
          c.id !== colony.id &&
          ((needsWater &&
            (c.bodyId === 'kryos_ii' || getGood(c.goods, 'water') + getGood(c.goods, 'water_ice') * 2 >= c.population * 1.5 + 6)) ||
            (needsFood && getTotalFood(c.goods) >= c.population * 1.5 + 4)),
      );
      if (colonySource && launchColonySupplyFreighter(state, civ, colonySource, colony, hooks)) {
        suppliedThisYear = true;
        continue;
      }
      if (canAffordLaunch(site, 'freighter')) {
        provisionSpaceportFromSisterSettlements(state, civ, site, colony);
        launchMission(state, civ, site, 'freighter', rng, hooks, colony);
        suppliedThisYear = true;
      }
    }

    const own = state.missions.filter((m) => m.civId === civ.id && m.fromBodyId === 'home');
    if (suppliedThisYear || own.some((m) => m.status === 'en_route')) continue;
    const sinceLast = own.length > 0 ? now - Math.max(...own.map((m) => m.launchYear)) : Infinity;
    const colony = colonies.find((c) => c.bodyId === 'moon') ?? null;
    // Sternensehnsucht & Space Artifacts: launches come faster
    const pace =
      getDecreeModifiersForCiv(state.activeDecrees, civ.id).spaceProgressMult *
      getArtifactBonusesForCiv(state, civ).spaceProgressMult;

    if (!colony) {
      if (sinceLast >= 1.5 / pace) launchMission(state, civ, site, 'expedition', rng, hooks);
      continue;
    }

    // 2a. Phase 6C warp drive: envoys to uncontacted aliens, trade freighters to friendly ones, a colony on Xeno-Vael
    if (civ.epoch >= 8 && canUseWarpDrive(civ, site) && sinceLast >= 2 / pace) {
      if (planInterstellarLaunch(state, civ, site, colonies, rng, hooks)) continue;
    }

    // 2. Fusion drive: autonomous exoplanet colony ships to discovered worlds without an own colony
    if (civ.epoch >= 7 && canUseFusionDrive(civ, site) && sinceLast >= 2 / pace && canAffordLaunch(site, 'colony_ship')) {
      const target = INTERPLANETARY_BODY_IDS.map((id) => state.celestialBodies.find((b) => b.id === id)).find(
        (b) => b !== undefined && b.discovered && b.tiles.length > 0 && !colonies.some((c) => c.bodyId === b.id),
      );
      if (target) {
        launchMission(state, civ, site, 'colony_ship', rng, hooks, null, target.id);
        continue;
      }
    }

    const roomToGrow = colony.population < Math.min(12, COLONY_TIER_META[colony.tier].popCap - 2);
    if (roomToGrow && sinceLast >= 3 / pace && colony.lifeSupport >= 60 && canAffordLaunch(site, 'colony_ship')) {
      launchMission(state, civ, site, 'colony_ship', rng, hooks, colony);
    } else if (sinceLast >= 3 / pace || (colony.lifeSupport < 45 && sinceLast >= 1)) {
      // Routine round trips also cycle through the exoplanet colonies to collect their ores
      const exo = colonies.filter((c) => c.bodyId !== 'moon');
      const target = exo.length > 0 && rng.chance(0.5) ? exo[rng.int(0, exo.length - 1)] : colony;
      launchMission(state, civ, site, 'freighter', rng, hooks, target);
    }
  }
}
