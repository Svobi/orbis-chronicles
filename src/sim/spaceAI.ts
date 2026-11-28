import { getArtifactBonusesForCiv } from './artifacts';
import { COLONY_TIER_META, SpaceHooks, getCivColonies } from './colonies';
import { MASTERY_BY_ID, PRODUCTION_RECIPES, addGood, getGood, getMasteryEfficiency } from './data/economyCatalog';
import { getDecreeModifiersForCiv } from './decrees';
import { canAffordLaunch, getYearFraction, launchMission } from './missions';
import { advanceMastery, syncLegacyStockpile } from './production';
import { SeededRng } from './rng';
import { Civilization, GoodId, Settlement, WorldState } from './types';

/** Space recipes the AI prepares on demand before a launch (target stock, recipe id). */
const LAUNCH_PREP: { recipeId: string; good: GoodId; target: number }[] = [
  { recipeId: 'fuel_rocket_h2', good: 'rocket_fuel', target: 8 },
  { recipeId: 'pack_life_support', good: 'life_support', target: 6 },
  { recipeId: 'forge_hull_plating', good: 'hull_plating', target: 2 },
];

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
  if (!recipe || civ.epoch < recipe.minEpoch || civ.mastery[recipe.domain] < recipe.minSkill) return false;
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
 * prepares rocket fuel / life support / hull plating, launches the first Moon expedition,
 * sends colony ships to grow the outpost and dispatches periodic supply freighters
 * (which bring Helium-3 & Mond-Titan back home).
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

    const own = state.missions.filter((m) => m.civId === civ.id && m.fromBodyId === 'home');
    if (own.some((m) => m.status === 'en_route')) continue;
    const sinceLast = own.length > 0 ? now - Math.max(...own.map((m) => m.launchYear)) : Infinity;
    const colony = getCivColonies(state, civ.id).find((c) => c.bodyId === 'moon') ?? null;
    // Sternensehnsucht & Space Artifacts: launches come faster
    const pace =
      getDecreeModifiersForCiv(state.activeDecrees, civ.id).spaceProgressMult *
      getArtifactBonusesForCiv(state, civ).spaceProgressMult;

    if (!colony) {
      if (sinceLast >= 1.5 / pace) launchMission(state, civ, site, 'expedition', rng, hooks);
      continue;
    }
    const roomToGrow = colony.population < Math.min(12, COLONY_TIER_META[colony.tier].popCap - 2);
    if (roomToGrow && sinceLast >= 3 / pace && colony.lifeSupport >= 60 && canAffordLaunch(site, 'colony_ship')) {
      launchMission(state, civ, site, 'colony_ship', rng, hooks, colony);
    } else if (sinceLast >= 3 / pace || (colony.lifeSupport < 45 && sinceLast >= 1)) {
      launchMission(state, civ, site, 'freighter', rng, hooks, colony);
    }
  }
}
