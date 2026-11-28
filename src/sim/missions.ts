import { getArtifactBonusesForCiv } from './artifacts';
import { SpaceHooks, foundColony, getBuildMetal, getTitaniumReserve, pushSpaceMemory } from './colonies';
import { GOOD_BY_ID, MASTERY_BY_ID, addGood, getGood, getMasteryEfficiency } from './data/economyCatalog';
import { advanceMastery, syncLegacyStockpile } from './production';
import { SeededRng } from './rng';
import {
  Civilization,
  GoodId,
  GoodsStock,
  OffworldColony,
  Settlement,
  ShipMission,
  ShipMissionKind,
  WorldState,
} from './types';

/** Finished (arrived/failed) missions kept in the log; en-route missions are never pruned. */
const MAX_FINISHED_MISSIONS = 24;

export const MISSION_KIND_META: Record<ShipMissionKind, { label: string; icon: string; crew: number }> = {
  expedition: { label: 'Mond-Expedition', icon: '🧑‍🚀', crew: 4 },
  colony_ship: { label: 'Kolonieschiff', icon: '🛸', crew: 6 },
  freighter: { label: 'Frachter', icon: '📦', crew: 0 },
};

const SHIP_NAMES = ['Morgenröte', 'Ferne Saat', 'Silberpfeil', 'Lichtbringer', 'Sternenkind', 'Himmelsleiter', 'Mondfalter', 'Glutfeder'];

export function getYearFraction(state: WorldState): number {
  return state.year + state.yearProgress;
}

/**
 * Chemical / H₂ rocket travel time Home ↔ Moon: 0.2–0.4 game years (faster with space artifacts).
 * Reisezeit = distanz / antrieb × 1/astroEffizienz — early flights are slower.
 */
export function computeTravelYears(civ: Civilization, spaceSpeedMult = 1): number {
  const eff = getMasteryEfficiency(civ.mastery.astro_craft ?? 0);
  const base = Math.min(0.4, Math.max(0.2, 0.3 / Math.max(0.75, eff)));
  return Number(Math.max(0.1, base / Math.max(1, spaceSpeedMult)).toFixed(3));
}

/** 18 % launch failure at 0 % Raumfahrt, fading to 9 % near 24 %, zero from 25 % (Hitzeschutz halves it). */
export function getLaunchFailureChance(civ: Civilization): number {
  const skill = civ.mastery.astro_craft ?? 0;
  if (skill >= 25) return 0;
  const heatShield = civ.mastery.ceramic_craft >= 85 ? 0.5 : 1;
  return 0.18 * (1 - (skill / 25) * 0.5) * heatShield;
}

const FUEL_NEED: Record<ShipMissionKind, number> = { expedition: 3, colony_ship: 4, freighter: 3 };

/** Crewed ships also need a hull: 1 Titan-Hülle or 2 Stahl. */
function needsHull(kind: ShipMissionKind): boolean {
  return kind !== 'freighter';
}

export function canAffordLaunch(settlement: Settlement, kind: ShipMissionKind): boolean {
  if (getGood(settlement.goods, 'rocket_fuel') < FUEL_NEED[kind]) return false;
  if (!needsHull(kind)) return true;
  return getGood(settlement.goods, 'hull_plating') >= 1 || getGood(settlement.goods, 'steel') >= 2;
}

function payLaunch(settlement: Settlement, kind: ShipMissionKind): void {
  addGood(settlement.goods, 'rocket_fuel', -FUEL_NEED[kind]);
  if (!needsHull(kind)) return;
  if (getGood(settlement.goods, 'hull_plating') >= 1) addGood(settlement.goods, 'hull_plating', -1);
  else addGood(settlement.goods, 'steel', -2);
}

/** Loads provisions from the launching settlement (never more than it actually has). */
function packCargo(settlement: Settlement, kind: ShipMissionKind, colony: OffworldColony | null): GoodsStock {
  const cargo: GoodsStock = {};
  const take = (id: GoodId, max: number) => {
    const amt = Math.min(max, Math.floor(getGood(settlement.goods, id)));
    if (amt > 0) {
      addGood(settlement.goods, id, -amt);
      cargo[id] = amt;
    }
  };
  // Supplies scale with the colonists who will depend on them (~1.5 years of water & preserved food)
  const heads = (colony?.population ?? 0) + MISSION_KIND_META[kind].crew;
  take('life_support', Math.max(kind === 'freighter' ? 3 : 2, Math.ceil(heads * 0.4)));
  take('water', Math.max(6, Math.ceil(heads * 1.5)));
  take('salted_food', Math.max(4, Math.ceil(heads * 1.2)));
  if (getGood(cargo, 'salted_food') < heads) take('cheese', Math.ceil(heads * 0.6));
  if (getGood(cargo, 'salted_food') + getGood(cargo, 'cheese') < heads) take('honey', Math.ceil(heads * 0.4));
  take('medicine', 1);
  if (kind === 'freighter' && colony?.tier === 'dome' && !colony.buildings.includes('lunar_observatory')) {
    take('lenses', 2);
    take('precision_optics', 1);
  }
  // Colonies without enough Mond-Titan in reach get construction Stahl from home
  if (kind === 'freighter' && colony && getBuildMetal(colony) < getTitaniumReserve(colony)) {
    take('steel', 4);
  }
  return cargo;
}

function formatCargo(cargo: GoodsStock): string {
  const parts = Object.entries(cargo)
    .filter(([, v]) => (v ?? 0) > 0)
    .map(([k, v]) => `${v}× ${GOOD_BY_ID.get(k as GoodId)?.icon ?? ''}`);
  return parts.length > 0 ? parts.join(' ') : 'leer';
}

function addMission(state: WorldState, mission: ShipMission): void {
  state.missions.push(mission);
  const finished = state.missions.filter((m) => m.status !== 'en_route');
  if (finished.length > MAX_FINISHED_MISSIONS) {
    const drop = new Set(finished.slice(0, finished.length - MAX_FINISHED_MISSIONS).map((m) => m.id));
    state.missions = state.missions.filter((m) => !drop.has(m.id));
  }
}

/**
 * Launches a chemical rocket mission from a home Spaceport toward the Moon.
 * Early Raumfahrt (< 25 %) carries a real launch-failure risk — but every launch, even a crash,
 * teaches `astro_craft`! Returns null when fuel/hull are missing.
 */
export function launchMission(
  state: WorldState,
  civ: Civilization,
  from: Settlement,
  kind: ShipMissionKind,
  rng: SeededRng,
  hooks: SpaceHooks,
  targetColony: OffworldColony | null = null,
): ShipMission | null {
  if (!canAffordLaunch(from, kind)) return null;
  payLaunch(from, kind);
  const cargo = packCargo(from, kind, targetColony);
  syncLegacyStockpile(from);

  const now = getYearFraction(state);
  const flights = state.missions.filter((m) => m.civId === civ.id).length;
  const failChance = getLaunchFailureChance(civ);
  const skillBefore = Math.round(civ.mastery.astro_craft);
  const meta = MISSION_KIND_META[kind];
  const mission: ShipMission = {
    id: hooks.nextId(),
    civId: civ.id,
    kind,
    status: 'en_route',
    name: `${SHIP_NAMES[(civ.id + flights) % SHIP_NAMES.length]} ${flights + 1}`,
    fromBodyId: 'home',
    toBodyId: targetColony?.bodyId ?? 'moon',
    fromSettlementId: from.id,
    targetColonyId: targetColony?.id ?? null,
    launchYear: Number(now.toFixed(3)),
    arrivalYear: Number((now + computeTravelYears(civ, getArtifactBonusesForCiv(state, civ).spaceProgressMult)).toFixed(3)),
    cargo,
    crew: meta.crew,
    propulsion: 'chemical',
    note: '',
  };
  const homeTile = state.tiles[from.tileId] ?? null;

  // Learning by Doing: every launch — even a failed one — trains Raumfahrt & Antrieb
  advanceMastery(state, civ, 'astro_craft', 1.8, homeTile, hooks);

  if (rng.chance(failChance)) {
    mission.status = 'failed';
    mission.note = MASTERY_BY_ID.get('astro_craft')?.failureThought ?? 'Fehlstart!';
    civ.failedProductions += 1;
    const msg = `💥 Fehlstart! ${civ.name}s ${meta.label} „${mission.name}“ zerbricht kurz nach dem Start (Raumfahrt ${skillBefore} %) — Ladung verloren, doch die Ingenieure lernen aus jedem Trümmerteil!`;
    pushSpaceMemory(state.chronicle, { year: state.year, icon: '💥', text: msg }, 50);
    pushSpaceMemory(from.chronicle, { year: state.year, icon: '💥', text: `Fehlstart der „${mission.name}“.` });
    hooks.onTicker('💥', msg, homeTile, { civId: civ.id, settlementId: from.id });
    addMission(state, mission);
    return mission;
  }

  const eta = (mission.arrivalYear - mission.launchYear).toFixed(2);
  const msg = `🚀 ${civ.name} startet ${meta.label} „${mission.name}“ von ${from.name} zum Mond (Ankunft in ~${eta} Jahren, Fracht: ${formatCargo(cargo)})`;
  pushSpaceMemory(from.chronicle, { year: state.year, icon: '🚀', text: `Start der „${mission.name}“ (${meta.label}).` });
  hooks.onTicker('🚀', msg, homeTile, { civId: civ.id, settlementId: from.id });
  if (flights === 0) {
    pushSpaceMemory(state.chronicle, { year: state.year, icon: '🚀', text: msg }, 50);
    hooks.onSoundCue('milestone');
  }
  addMission(state, mission);
  return mission;
}

/** Sends harvested Helium-3 & surplus Mond-Titan from a colony back to the home capital. */
export function launchReturnFreighter(
  state: WorldState,
  civ: Civilization,
  colony: OffworldColony,
  homeSettlementId: number | null,
  hooks: SpaceHooks,
): ShipMission | null {
  const he3 = Math.min(12, Math.floor(getGood(colony.goods, 'helium3')));
  const ti = Math.min(8, Math.floor(getGood(colony.goods, 'lunar_titanium') - getTitaniumReserve(colony)));
  if (he3 < 1 && ti < 1) return null;
  const cargo: GoodsStock = {};
  if (he3 >= 1) {
    cargo.helium3 = he3;
    addGood(colony.goods, 'helium3', -he3);
  }
  if (ti >= 1) {
    cargo.lunar_titanium = ti;
    addGood(colony.goods, 'lunar_titanium', -ti);
  }
  const now = getYearFraction(state);
  const flights = state.missions.filter((m) => m.civId === civ.id).length;
  const mission: ShipMission = {
    id: hooks.nextId(),
    civId: civ.id,
    kind: 'freighter',
    status: 'en_route',
    name: `${SHIP_NAMES[(civ.id + flights) % SHIP_NAMES.length]} ${flights + 1} (Rückflug)`,
    fromBodyId: colony.bodyId,
    toBodyId: 'home',
    fromSettlementId: homeSettlementId,
    targetColonyId: colony.id,
    launchYear: Number(now.toFixed(3)),
    arrivalYear: Number((now + computeTravelYears(civ, getArtifactBonusesForCiv(state, civ).spaceProgressMult)).toFixed(3)),
    cargo,
    crew: 0,
    propulsion: 'chemical',
    note: '',
  };
  pushSpaceMemory(colony.chronicle, { year: state.year, icon: '📦', text: `Frachter heimwärts: ${formatCargo(cargo)}` }, 24);
  hooks.onTicker('📦', `${colony.name} schickt einen Frachter mit ${formatCargo(cargo)} heim zu ${civ.name}!`, null, { civId: civ.id });
  addMission(state, mission);
  return mission;
}

function findHomeSettlement(state: WorldState, civ: Civilization, preferredId: number | null): Settlement | null {
  const own = state.settlements.filter((s) => s.civId === civ.id);
  return (
    own.find((s) => s.id === preferredId) ??
    own.find((s) => s.isCapital && s.buildings.includes('spaceport')) ??
    own.find((s) => s.buildings.includes('spaceport')) ??
    own.find((s) => s.isCapital) ??
    own[0] ??
    null
  );
}

function resolveArrival(state: WorldState, mission: ShipMission, hooks: SpaceHooks): void {
  mission.status = 'arrived';
  const civ = state.civilizations.find((c) => c.id === mission.civId);
  if (!civ) return;

  // Inbound freighter: deliver lunar goods to the home capital
  if (mission.toBodyId === 'home') {
    const st = findHomeSettlement(state, civ, mission.fromSettlementId);
    if (!st) {
      mission.note = 'Kein Heimathafen mehr — Fracht verloren.';
      return;
    }
    for (const [k, v] of Object.entries(mission.cargo)) addGood(st.goods, k as GoodId, v ?? 0);
    syncLegacyStockpile(st);
    const he3 = mission.cargo.helium3 ?? 0;
    const colony = state.colonies.find((c) => c.id === mission.targetColonyId);
    const firstHe3 = he3 > 0 && colony !== undefined && colony.he3ShippedHome === 0;
    if (colony) colony.he3ShippedHome = Number((colony.he3ShippedHome + he3).toFixed(1));
    mission.note = `Geliefert an ${st.name}: ${formatCargo(mission.cargo)}`;
    const homeTile = state.tiles[st.tileId] ?? null;
    if (firstHe3) {
      const msg = `⚡ Erstes Helium-3 vom Mond! ${civ.name}s Frachter landet in ${st.name} mit ${he3}× Helium-3 — der Treibstoff der Zukunft ist zuhause! (+15 ⚡)`;
      pushSpaceMemory(state.chronicle, { year: state.year, icon: '⚡', text: msg }, 50);
      hooks.onTicker('⚡', msg, homeTile, { civId: civ.id, settlementId: st.id });
      hooks.onWorldPoints(15);
      hooks.onSoundCue('milestone');
    } else {
      hooks.onTicker('📦', `Mond-Frachter landet in ${st.name}: ${formatCargo(mission.cargo)}`, homeTile, {
        civId: civ.id,
        settlementId: st.id,
      });
    }
    advanceMastery(state, civ, 'astro_craft', 0.5, homeTile, hooks);
    return;
  }

  // Outbound: expedition founds a colony; colony ships & freighters resupply it
  let colony =
    state.colonies.find((c) => c.id === mission.targetColonyId) ??
    state.colonies.find((c) => c.civId === civ.id && c.bodyId === mission.toBodyId) ??
    null;
  if (!colony) {
    colony = foundColony(state, civ, mission.toBodyId, mission, hooks);
    mission.note = colony ? `Kolonie „${colony.name}“ gegründet` : 'Kein Landeplatz gefunden — Crew kehrt um.';
  } else {
    for (const [k, v] of Object.entries(mission.cargo)) addGood(colony.goods, k as GoodId, v ?? 0);
    colony.population += mission.crew;
    if (mission.kind === 'colony_ship') colony.lifeSupport = Math.min(100, colony.lifeSupport + 10);
    mission.note = `Gelandet bei ${colony.name}: ${mission.crew > 0 ? `+${mission.crew} Siedler, ` : ''}${formatCargo(mission.cargo)}`;
    pushSpaceMemory(
      colony.chronicle,
      { year: state.year, icon: MISSION_KIND_META[mission.kind].icon, text: `„${mission.name}“ gelandet: ${formatCargo(mission.cargo)}` },
      24,
    );
    hooks.onTicker(
      MISSION_KIND_META[mission.kind].icon,
      `${MISSION_KIND_META[mission.kind].label} „${mission.name}“ landet bei ${colony.name} (${civ.name})`,
      null,
      { civId: civ.id },
    );
  }
  advanceMastery(state, civ, 'astro_craft', 0.6, null, hooks);

  // Freighters reload lunar goods and fly straight back home
  if (colony && mission.kind === 'freighter') {
    launchReturnFreighter(state, civ, colony, mission.fromSettlementId, hooks);
  }
}

/** Resolves every mission whose arrival time has passed (cheap; safe to call every tick). */
export function stepMissionsYearly(state: WorldState, hooks: SpaceHooks): number {
  const now = getYearFraction(state) + 1e-6;
  let resolved = 0;
  for (const m of [...state.missions]) {
    if (m.status === 'en_route' && m.arrivalYear <= now) {
      resolveArrival(state, m, hooks);
      resolved++;
    }
  }
  return resolved;
}

/** Fraction 0..1 of the flight completed (for rockets & progress bars). */
export function getMissionProgress(state: WorldState, mission: ShipMission): number {
  if (mission.status !== 'en_route') return 1;
  const span = Math.max(0.001, mission.arrivalYear - mission.launchYear);
  return Math.max(0, Math.min(1, (getYearFraction(state) - mission.launchYear) / span));
}
