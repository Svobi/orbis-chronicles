import { contactAliensAtBody, getAlienAtBody, packTradeCargo, resolveAlienArrival } from './alienPowers';
import { getArtifactBonusesForCiv } from './artifacts';
import { SpaceHooks, foundColony, getBuildMetal, getTitaniumReserve, pushSpaceMemory } from './colonies';
import { GOOD_BY_ID, MASTERY_BY_ID, addGood, getGood, getMasteryEfficiency, hasAlienTech } from './data/economyCatalog';
import { getJumpDistanceLy } from './galaxy';
import { isMegaprojectCompleted } from './megaprojects';
import { advanceMastery, syncLegacyStockpile } from './production';
import { SeededRng } from './rng';
import {
  CelestialBodyId,
  Civilization,
  GoodId,
  GoodsStock,
  OffworldColony,
  PropulsionTier,
  Settlement,
  ShipMission,
  ShipMissionKind,
  WorldState,
} from './types';

/** Finished (arrived/failed) missions kept in the log; en-route missions are never pruned. */
const MAX_FINISHED_MISSIONS = 24;

export const MISSION_KIND_META: Record<ShipMissionKind, { label: string; icon: string; crew: number }> = {
  expedition: { label: 'Expedition', icon: '🧑‍🚀', crew: 4 },
  colony_ship: { label: 'Kolonieschiff', icon: '🛸', crew: 6 },
  freighter: { label: 'Frachter', icon: '📦', crew: 0 },
  envoy: { label: 'Gesandtschaft', icon: '🛰️', crew: 3 },
};

const SHIP_NAMES = ['Morgenröte', 'Ferne Saat', 'Silberpfeil', 'Lichtbringer', 'Sternenkind', 'Himmelsleiter', 'Mondfalter', 'Glutfeder'];

export function getYearFraction(state: WorldState): number {
  return state.year + state.yearProgress;
}

/** Chemical base travel time Home ↔ Moon in game years. */
export const MOON_ROUTE_YEARS = 0.3;
/** The Helium-3 fusion drive cuts every flight by ~60 %. */
export const FUSION_TRAVEL_FACTOR = 0.4;
/** Phase 6D: Completed Jump Gate Network cuts all travel times by 75 %. */
export const GATE_TRAVEL_FACTOR = 0.25;

export const DRIVE_META: Record<PropulsionTier, { label: string; icon: string }> = {
  chemical: { label: 'Chemisch', icon: '🚀' },
  fusion: { label: 'Fusion', icon: '⚛️' },
  warp: { label: 'Sprung', icon: '🌌' },
  gate: { label: 'Sprungtor', icon: '🌀' },
};

/**
 * Warp drive (Phase 6C): Xeno-Technologie ≥ 55 %, the recovered Xeno-Antrieb fragment and a Sprung-Kern
 * at the launch site (the core is the reusable heart of the drive — it is not burnt per jump).
 */
export function canUseWarpDrive(civ: Civilization, settlement: Settlement): boolean {
  return (
    (civ.mastery.xeno_craft ?? 0) >= 55 && hasAlienTech(civ, 'xeno_propulsion') && getGood(settlement.goods, 'warp_core') >= 1
  );
}

/** Interstellar jump time: 0.5 years + 0.16 years per light year, faster with Xeno-Technologie (Vael ≈ 0.8 y). */
export function computeWarpYears(civ: Civilization, distanceLy: number): number {
  const eff = getMasteryEfficiency(civ.mastery.xeno_craft ?? 0);
  return Number(Math.max(0.3, (0.5 + distanceLy * 0.16) / Math.max(0.75, eff)).toFixed(3));
}

/** System position (AU) of a body: moons sit at their parent planet. */
function systemRadiusAU(state: WorldState, bodyId: CelestialBodyId): number {
  const body = state.celestialBodies.find((b) => b.id === bodyId);
  if (!body) return 1;
  if (body.orbit.parentId) return systemRadiusAU(state, body.orbit.parentId);
  return body.orbit.radiusAU;
}

/**
 * Chemical base travel time of a route: 0.3 years Home ↔ Moon, interplanetary hops
 * 0.9 years + 1.6 years per AU of orbital distance (Ares-IV ≈ 1.7, Kryos-II ≈ 3.8).
 */
export function getRouteBaseYears(state: WorldState, fromBodyId: CelestialBodyId, toBodyId: CelestialBodyId): number {
  const isLocal = (id: CelestialBodyId) => id === 'home' || id === 'moon';
  if (isLocal(fromBodyId) && isLocal(toBodyId)) return MOON_ROUTE_YEARS;
  return Number((0.9 + Math.abs(systemRadiusAU(state, fromBodyId) - systemRadiusAU(state, toBodyId)) * 1.6).toFixed(3));
}

/**
 * Travel time = route / drive × 1/astroEfficiency (±⅓ around the route base) — early flights are slower.
 * Home ↔ Moon by chemical rocket: 0.2–0.4 game years. Fusion drive: ~60 % shorter. Space artifacts speed up.
 */
export function computeTravelYears(
  civ: Civilization,
  spaceSpeedMult = 1,
  drive: PropulsionTier = 'chemical',
  routeYears = MOON_ROUTE_YEARS,
): number {
  const eff = getMasteryEfficiency(civ.mastery.astro_craft ?? 0);
  const base = Math.min(routeYears * (4 / 3), Math.max(routeYears * (2 / 3), routeYears / Math.max(0.75, eff)));
  const driven =
    drive === 'gate'
      ? base * GATE_TRAVEL_FACTOR
      : drive === 'fusion'
        ? base * FUSION_TRAVEL_FACTOR
        : base;
  const minFloor = drive === 'gate' ? 0.04 : 0.1;
  return Number(Math.max(minFloor, driven / Math.max(1, spaceSpeedMult)).toFixed(3));
}

/**
 * 18 % launch failure at 0 % Raumfahrt, fading to 9 % near 24 %, zero from 25 % (Hitzeschutz halves it).
 * Chemical deep-space flights add 6 % risk; the fusion drive cuts all risk to a quarter; warp/gate = 0 %.
 */
export function getLaunchFailureChance(civ: Civilization, drive: PropulsionTier = 'chemical', interplanetary = false): number {
  if (drive === 'warp' || drive === 'gate') return 0;
  const skill = civ.mastery.astro_craft ?? 0;
  const heatShield = civ.mastery.ceramic_craft >= 85 ? 0.5 : 1;
  let chance = skill >= 25 ? 0 : 0.18 * (1 - (skill / 25) * 0.5) * heatShield;
  if (interplanetary && drive === 'chemical') chance += 0.06;
  return drive === 'fusion' ? chance * 0.25 : chance;
}

/** Fusion drive: Raumfahrt ≥ 55 % and at least one Fusionszelle at the launch site. */
export function canUseFusionDrive(civ: Civilization, settlement: Settlement): boolean {
  return (civ.mastery.astro_craft ?? 0) >= 55 && getGood(settlement.goods, 'fusion_cell') >= 1;
}

const FUEL_NEED: Record<ShipMissionKind, number> = { expedition: 3, colony_ship: 4, freighter: 3, envoy: 3 };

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

/** Travel time between two bodies: in-system by rocket/fusion, across star systems by warp jump, or 75 % faster via Jump Gate Network. */
function travelYearsBetween(
  state: WorldState,
  civ: Civilization,
  fromBodyId: CelestialBodyId,
  toBodyId: CelestialBodyId,
  drive: PropulsionTier,
): { years: number; drive: PropulsionTier } {
  const gateOpen = isMegaprojectCompleted(state, 'jump_gate_network');
  const ly = getJumpDistanceLy(state, fromBodyId, toBodyId);
  if (ly > 0) {
    const warpYears = computeWarpYears(civ, ly);
    return gateOpen
      ? { years: Math.max(0.05, Number((warpYears * GATE_TRAVEL_FACTOR).toFixed(3))), drive: 'gate' }
      : { years: warpYears, drive: 'warp' };
  }
  const inSystem: PropulsionTier = gateOpen ? 'gate' : drive === 'warp' ? 'fusion' : drive;
  return {
    years: computeTravelYears(
      civ,
      getArtifactBonusesForCiv(state, civ).spaceProgressMult,
      inSystem,
      getRouteBaseYears(state, fromBodyId, toBodyId),
    ),
    drive: inSystem,
  };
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
  toBodyId: CelestialBodyId = 'moon',
  targetAlienId: number | null = null,
): ShipMission | null {
  if (!canAffordLaunch(from, kind)) return null;
  const targetBodyId = targetColony?.bodyId ?? toBodyId;
  // Phase 6C: other star systems are only reachable by warp jump
  const gateOpen = isMegaprojectCompleted(state, 'jump_gate_network');
  const jumpLy = getJumpDistanceLy(state, 'home', targetBodyId);
  if (jumpLy > 0 && !gateOpen && !canUseWarpDrive(civ, from)) return null;
  const alien = jumpLy > 0 ? getAlienAtBody(state, targetBodyId, targetAlienId) : null;
  if (alien && kind === 'freighter' && !alien.wants.some((id) => Math.floor(getGood(from.goods, id) * 0.5) >= 1)) return null;
  const baseDrive: PropulsionTier = jumpLy > 0 ? 'warp' : canUseFusionDrive(civ, from) ? 'fusion' : 'chemical';
  const drive: PropulsionTier = gateOpen ? 'gate' : baseDrive;
  payLaunch(from, kind);
  if (baseDrive === 'fusion' && !gateOpen) addGood(from.goods, 'fusion_cell', -1);
  const cargo = alien ? packTradeCargo(from, alien) : packCargo(from, kind, targetColony);
  syncLegacyStockpile(from);

  const now = getYearFraction(state);
  const flights = state.missions.filter((m) => m.civId === civ.id).length;
  const routeYears = jumpLy > 0 ? computeWarpYears(civ, jumpLy) : getRouteBaseYears(state, 'home', targetBodyId);
  const travelDuration =
    jumpLy > 0
      ? gateOpen
        ? Math.max(0.05, Number((routeYears * GATE_TRAVEL_FACTOR).toFixed(3)))
        : routeYears
      : computeTravelYears(civ, getArtifactBonusesForCiv(state, civ).spaceProgressMult, drive, routeYears);
  // Warp jumps & Jump Gates never misfire
  const failChance = drive === 'warp' || drive === 'gate' ? 0 : getLaunchFailureChance(civ, drive, routeYears > MOON_ROUTE_YEARS);
  const skillBefore = Math.round(civ.mastery.astro_craft);
  const meta = MISSION_KIND_META[kind];
  const mission: ShipMission = {
    id: hooks.nextId(),
    civId: civ.id,
    kind,
    status: 'en_route',
    name: `${SHIP_NAMES[(civ.id + flights) % SHIP_NAMES.length]} ${flights + 1}`,
    fromBodyId: 'home',
    toBodyId: targetBodyId,
    fromSettlementId: from.id,
    targetColonyId: targetColony?.id ?? null,
    launchYear: Number(now.toFixed(3)),
    arrivalYear: Number((now + travelDuration).toFixed(3)),
    cargo,
    crew: meta.crew,
    drive,
    note: '',
    targetAlienId: alien?.id ?? null,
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
  const target = state.celestialBodies.find((b) => b.id === targetBodyId);
  const targetLabel =
    targetBodyId === 'moon' ? 'zum Mond' : alien ? `zur ${alien.name} (${jumpLy} Lj)` : `nach ${target?.name ?? targetBodyId}`;
  const msg = `${DRIVE_META[drive].icon} ${civ.name} startet ${meta.label} „${mission.name}“ von ${from.name} ${targetLabel} (${DRIVE_META[drive].label}-Antrieb, Ankunft in ~${eta} Jahren, Fracht: ${formatCargo(cargo)})`;
  pushSpaceMemory(from.chronicle, { year: state.year, icon: '🚀', text: `Start der „${mission.name}“ (${meta.label}).` });
  hooks.onTicker('🚀', msg, homeTile, { civId: civ.id, settlementId: from.id });
  if (flights === 0) {
    pushSpaceMemory(state.chronicle, { year: state.year, icon: '🚀', text: msg }, 50);
    hooks.onSoundCue('milestone');
  }
  addMission(state, mission);
  return mission;
}

/** Off-world goods hauled home on return flights: (good, max per flight, amount the colony keeps). */
function getReturnHaul(colony: OffworldColony): { good: GoodId; max: number; keep: number }[] {
  return [
    { good: 'helium3', max: 12, keep: colony.buildings.includes('fusion_reactor') ? 2 : 0 },
    { good: 'lunar_titanium', max: 8, keep: getTitaniumReserve(colony) },
    { good: 'dark_crystal', max: 6, keep: 0 },
    { good: 'alien_alloy', max: 4, keep: 0 },
    { good: 'exotic_matter', max: 4, keep: 0 },
  ];
}

/** Sends harvested Helium-3, surplus Mond-Titan, Dunkle Kristalle & Alien-Legierung back to the home capital. */
export function launchReturnFreighter(
  state: WorldState,
  civ: Civilization,
  colony: OffworldColony,
  homeSettlementId: number | null,
  hooks: SpaceHooks,
  drive: PropulsionTier = 'chemical',
): ShipMission | null {
  const cargo: GoodsStock = {};
  for (const h of getReturnHaul(colony)) {
    const amt = Math.min(h.max, Math.floor(getGood(colony.goods, h.good) - h.keep));
    if (amt >= 1) {
      cargo[h.good] = amt;
      addGood(colony.goods, h.good, -amt);
    }
  }
  if (Object.keys(cargo).length === 0) return null;
  const now = getYearFraction(state);
  const flights = state.missions.filter((m) => m.civId === civ.id).length;
  const travel = travelYearsBetween(state, civ, colony.bodyId, 'home', drive);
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
    arrivalYear: Number((now + travel.years).toFixed(3)),
    cargo,
    crew: 0,
    drive: travel.drive,
    note: '',
  };
  pushSpaceMemory(colony.chronicle, { year: state.year, icon: '📦', text: `Frachter heimwärts: ${formatCargo(cargo)}` }, 24);
  hooks.onTicker('📦', `${colony.name} schickt einen Frachter mit ${formatCargo(cargo)} heim zu ${civ.name}!`, null, { civId: civ.id });
  addMission(state, mission);
  return mission;
}

/**
 * Water-rich colonies (e.g. on Kryos-II) ship drinking water & melted ice to a needy sister colony.
 * Returns null when the source cannot spare at least 6 water.
 */
export function launchColonySupplyFreighter(
  state: WorldState,
  civ: Civilization,
  source: OffworldColony,
  target: OffworldColony,
  hooks: SpaceHooks,
): ShipMission | null {
  const reserve = Math.ceil(source.population * 1.5);
  const ice = Math.max(0, Math.floor(getGood(source.goods, 'water_ice')));
  const water = Math.min(24, Math.floor(getGood(source.goods, 'water') + ice * 2 - reserve));
  if (water < 6) return null;
  // Melt only as much ice (1 → 2 water) as the shipment needs beyond the liquid stock
  const meltIce = Math.min(ice, Math.max(0, Math.ceil((water + reserve - getGood(source.goods, 'water')) / 2)));
  addGood(source.goods, 'water_ice', -meltIce);
  addGood(source.goods, 'water', meltIce * 2 - water);
  const travel = travelYearsBetween(state, civ, source.bodyId, target.bodyId, civ.mastery.astro_craft >= 55 ? 'fusion' : 'chemical');
  const now = getYearFraction(state);
  const flights = state.missions.filter((m) => m.civId === civ.id).length;
  const mission: ShipMission = {
    id: hooks.nextId(),
    civId: civ.id,
    kind: 'freighter',
    status: 'en_route',
    name: `${SHIP_NAMES[(civ.id + flights) % SHIP_NAMES.length]} ${flights + 1} (Eisfrachter)`,
    fromBodyId: source.bodyId,
    toBodyId: target.bodyId,
    fromSettlementId: null,
    targetColonyId: target.id,
    launchYear: Number(now.toFixed(3)),
    arrivalYear: Number((now + travel.years).toFixed(3)),
    cargo: { water },
    crew: 0,
    drive: travel.drive,
    note: '',
  };
  pushSpaceMemory(source.chronicle, { year: state.year, icon: '🧊', text: `Eisfrachter mit ${water}× 💧 an ${target.name} entsandt.` }, 24);
  hooks.onTicker('🧊', `${source.name} schickt einen Eisfrachter mit ${water}× 💧 zur durstigen Kolonie ${target.name}!`, null, {
    civId: civ.id,
  });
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
      hooks.onTicker('📦', `Frachter aus dem All landet in ${st.name}: ${formatCargo(mission.cargo)}`, homeTile, {
        civId: civ.id,
        settlementId: st.id,
      });
    }
    advanceMastery(state, civ, 'astro_craft', 0.5, homeTile, hooks);
    return;
  }

  // Phase 6C: arrival in an alien star system — first contact & physical barter, then the jump home
  const alien = getAlienAtBody(state, mission.toBodyId, mission.targetAlienId ?? null);
  if (alien) {
    const { note, returnCargo } = resolveAlienArrival(
      state,
      civ,
      mission.toBodyId,
      mission.cargo,
      mission.kind === 'envoy',
      mission.targetAlienId ?? null,
      hooks,
    );
    mission.note = note;
    advanceMastery(state, civ, 'astro_craft', 0.6, null, hooks);
    if (Object.keys(returnCargo).length > 0) launchInterstellarReturn(state, civ, mission, returnCargo, hooks);
    return;
  }
  if (getJumpDistanceLy(state, 'home', mission.toBodyId) > 0) {
    contactAliensAtBody(state, civ, mission.toBodyId, hooks, 'Sprungschiff');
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

  // Freighters reload off-world goods and fly straight back home
  if (colony && mission.kind === 'freighter') {
    launchReturnFreighter(state, civ, colony, mission.fromSettlementId, hooks, mission.drive ?? 'chemical');
  }
}

/** Warp freighter carrying traded alien goods (and unsold cargo) back to the home capital. */
function launchInterstellarReturn(
  state: WorldState,
  civ: Civilization,
  outbound: ShipMission,
  cargo: GoodsStock,
  hooks: SpaceHooks,
): ShipMission {
  const now = getYearFraction(state);
  const gateOpen = isMegaprojectCompleted(state, 'jump_gate_network');
  const warpYears = computeWarpYears(civ, getJumpDistanceLy(state, outbound.toBodyId, 'home'));
  const travel = gateOpen ? Math.max(0.05, Number((warpYears * GATE_TRAVEL_FACTOR).toFixed(3))) : warpYears;
  const mission: ShipMission = {
    id: hooks.nextId(),
    civId: civ.id,
    kind: 'freighter',
    status: 'en_route',
    name: `${outbound.name} (Heimsprung)`,
    fromBodyId: outbound.toBodyId,
    toBodyId: 'home',
    fromSettlementId: outbound.fromSettlementId,
    targetColonyId: null,
    launchYear: Number(now.toFixed(3)),
    arrivalYear: Number((now + travel).toFixed(3)),
    cargo,
    crew: 0,
    drive: gateOpen ? 'gate' : 'warp',
    note: '',
    targetAlienId: outbound.targetAlienId ?? null,
  };
  addMission(state, mission);
  return mission;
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
