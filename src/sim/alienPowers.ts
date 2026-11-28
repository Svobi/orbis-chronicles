import { SpaceHooks, pushSpaceMemory } from './colonies';
import { GOOD_BY_ID, addGood, getGood, hasAlienTech } from './data/economyCatalog';
import { getAliensInSystem, getSystemOfBody } from './galaxy';
import { isMegaprojectCompleted } from './megaprojects';
import { advanceMastery, syncLegacyStockpile } from './production';
import { SeededRng } from './rng';
import {
  AlienPower,
  CelestialBodyId,
  Civilization,
  DiplomacyRelation,
  DiplomacyStatus,
  GoodId,
  GoodsStock,
  Settlement,
  WorldState,
} from './types';

export type XenoDiplomacyAction = 'gift_goods' | 'cultural_exchange' | 'peace_accord';

export const XENO_ACTION_META: Record<XenoDiplomacyAction, { label: string; icon: string; cost: number; desc: string }> = {
  gift_goods: { label: 'Gabe senden', icon: '🎁', cost: 12, desc: 'Schickt begehrte Waren aus den Lagern: +18 Beziehung, Xeno-Erfahrung' },
  cultural_exchange: { label: 'Kultur-Austausch', icon: '🎭', cost: 14, desc: '+14 Beziehung (Lithari: +24)' },
  peace_accord: { label: 'Friedenspakt', icon: '🕊️', cost: 18, desc: 'Beendet Feindschaft & Rivalität: Beziehung mindestens +10' },
};

export const XENO_STATUS_META: Record<DiplomacyStatus, { label: string; color: string }> = {
  conflict: { label: 'Feindselig', color: '#f87171' },
  rivalry: { label: 'Rivalität', color: '#f5b942' },
  neutral: { label: 'Neutral', color: '#93a4b8' },
  trade: { label: 'Handel', color: '#67d4f1' },
  alliance: { label: 'Bündnis', color: '#34d399' },
};

/** Score → status: ≤ −40 Feindselig, ≤ −15 Rivalität, ≥ 50 Bündnis, ≥ 15 Handel, sonst Neutral. */
export function xenoStatusFromScore(score: number): DiplomacyStatus {
  if (score <= -40) return 'conflict';
  if (score <= -15) return 'rivalry';
  if (score >= 50) return 'alliance';
  if (score >= 15) return 'trade';
  return 'neutral';
}

export function findXenoRelation(state: WorldState, civId: number, alienId: number): DiplomacyRelation | null {
  return state.xenoRelations.find((r) => r.civAId === civId && r.civBId === -alienId) ?? null;
}

function setScore(rel: DiplomacyRelation, score: number): void {
  rel.score = Math.round(Math.max(-100, Math.min(100, score)));
  rel.status = xenoStatusFromScore(rel.score);
}

/** Opening attitude of each archetype on first contact. */
function initialScore(state: WorldState, civ: Civilization, alien: AlienPower): number {
  const base = Math.round(alien.temperament.trust * 20) + (state.activeLegacy === 'legacy_symphony' ? 10 : 0);
  const gateBonus = alien.archetype === 'machine_wardens' && isMegaprojectCompleted(state, 'jump_gate_network') ? 20 : 0;
  const archiveBonus =
    (alien.archetype === 'crystal_choir' || alien.archetype === 'traders') && isMegaprojectCompleted(state, 'star_archive')
      ? 15
      : 0;
  switch (alien.archetype) {
    case 'traders':
      return base + 12 + archiveBonus;
    case 'crystal_choir':
      return base + Math.min(15, getCultureResonance(state, civ) * 2) + archiveBonus;
    case 'machine_wardens':
      return base + Math.round(getWorthiness(state, civ) * 3) + gateBonus;
    case 'dominion':
      return base - 15;
  }
}

/** Myths, wonders & masterworks resonate with the Lithari. */
export function getCultureResonance(state: WorldState, civ: Civilization): number {
  const masterworks = state.masterworks.filter((m) => m.civId === civ.id).length;
  const wonders = state.wonders.filter((w) => w.civId === civ.id && w.completedYear !== null).length;
  return masterworks + wonders * 3 + (civ.mythId ? 2 : 0);
}

/** Custodes worthiness (−3..+3): ecology culture axis, low CO₂, no wars. */
export function getWorthiness(state: WorldState, civ: Civilization): number {
  const atWar = state.diplomacy.some((d) => (d.civAId === civ.id || d.civBId === civ.id) && d.status === 'conflict');
  const raw = civ.culture.ecology / 25 - (state.globalCo2 > 420 ? 1.5 : 0) - (civ.annualCo2Net > 5 ? 1 : 0) - (atWar ? 2 : 0) + 0.5;
  return Math.max(-3, Math.min(3, raw));
}

/** Abstract fleet power of a civ: Titan-Hüllen, Sprung-Kerne, Xeno-Schilde and space know-how. */
export function getCivFleetStrength(state: WorldState, civ: Civilization): number {
  const stocks = [
    ...state.settlements.filter((s) => s.civId === civ.id).map((s) => s.goods),
    ...state.colonies.filter((c) => c.civId === civ.id).map((c) => c.goods),
  ];
  const sum = (id: GoodId) => stocks.reduce((acc, g) => acc + getGood(g, id), 0);
  const shields = hasAlienTech(civ, 'xeno_shields') ? 20 : 0;
  return Math.round(sum('hull_plating') * 3 + sum('warp_core') * 10 + shields + (civ.mastery.astro_craft ?? 0) / 4);
}

/**
 * First contact: registers the civ with the alien power and opens a relation (idempotent).
 * Returns true when this was a brand-new contact.
 */
export function establishFirstContact(
  state: WorldState,
  civ: Civilization,
  alien: AlienPower,
  hooks: SpaceHooks,
  how: string,
): boolean {
  if (alien.contactedByCivIds.includes(civ.id)) return false;
  alien.contactedByCivIds.push(civ.id);
  if (!findXenoRelation(state, civ.id, alien.id)) {
    const rel: DiplomacyRelation = {
      civAId: civ.id,
      civBId: -alien.id,
      score: 0,
      status: 'neutral',
      tradesCount: 0,
      skirmishesCount: 0,
    };
    setScore(rel, initialScore(state, civ, alien));
    state.xenoRelations.push(rel);
  }
  const msg = `${alien.icon} Erstkontakt! ${civ.name} begegnet der ${alien.name} (${how}). Ein neues Kapitel beginnt — Diplomatie im 👽 Xeno-Panel. (+20 ⚡)`;
  pushSpaceMemory(state.chronicle, { year: state.year, icon: alien.icon, text: msg }, 50);
  hooks.onTicker(alien.icon, msg, null, { civId: civ.id });
  hooks.onWorldPoints(20);
  hooks.onSoundCue('milestone');
  return true;
}

/** Contacts every alien power living in the star system of `bodyId`. */
export function contactAliensAtBody(state: WorldState, civ: Civilization, bodyId: CelestialBodyId, hooks: SpaceHooks, how: string): void {
  const sys = getSystemOfBody(state, bodyId);
  if (!sys) return;
  for (const alien of getAliensInSystem(state, sys.id)) establishFirstContact(state, civ, alien, hooks, how);
}

/** Alien power hosting a body (the frontier vault is home to the Custodes; the Krr'ath patrol it). */
export function getAlienAtBody(state: WorldState, bodyId: CelestialBodyId, preferredAlienId: number | null = null): AlienPower | null {
  const hosts = state.alienPowers.filter((a) => a.controlledBodyIds.includes(bodyId));
  return hosts.find((a) => a.id === preferredAlienId) ?? hosts[0] ?? null;
}

/** Loads goods the alien desires from a settlement (at most half the stock, ≤ 6 each, ≤ 16 total). */
export function packTradeCargo(settlement: Settlement, alien: AlienPower): GoodsStock {
  const cargo: GoodsStock = {};
  let total = 0;
  for (const id of alien.wants) {
    const amt = Math.min(6, 16 - total, Math.floor(getGood(settlement.goods, id) * 0.5));
    if (amt <= 0) continue;
    addGood(settlement.goods, id, -amt);
    cargo[id] = amt;
    total += amt;
  }
  return cargo;
}

export function hasTradeGoodsFor(settlement: Settlement, alien: AlienPower): boolean {
  return alien.wants.some((id) => Math.floor(getGood(settlement.goods, id) * 0.5) >= 1);
}

export interface InterstellarTradeResult {
  blocked: boolean;
  delivered: GoodsStock;
  received: GoodsStock;
  /** Cargo the aliens did not want (flies back home) */
  leftover: GoodsStock;
}

/**
 * Physical interstellar barter on ARRIVAL: wanted cargo is handed over, real offer goods come back
 * (value × relation rate). Hostile powers refuse (unless Friedliche Galaxie) — the cargo stays aboard.
 */
export function executeInterstellarTrade(
  state: WorldState,
  civ: Civilization,
  alien: AlienPower,
  cargo: GoodsStock,
  hooks: SpaceHooks,
): InterstellarTradeResult {
  const rel = findXenoRelation(state, civ.id, alien.id);
  const result: InterstellarTradeResult = { blocked: false, delivered: {}, received: {}, leftover: {} };
  if (rel && rel.status === 'conflict' && !state.peacefulGalaxy) {
    result.blocked = true;
    result.leftover = { ...cargo };
    return result;
  }
  let value = 0;
  for (const [k, v] of Object.entries(cargo)) {
    const id = k as GoodId;
    const amt = v ?? 0;
    if (amt <= 0) continue;
    if (alien.wants.includes(id)) {
      result.delivered[id] = amt;
      value += amt * (GOOD_BY_ID.get(id)?.tradeValue ?? 1);
    } else {
      result.leftover[id] = amt;
    }
  }
  if (value <= 0) return result;

  const score = rel?.score ?? 0;
  const rate = Math.max(0.5, Math.min(1.3, 0.85 + score / 200 + (alien.archetype === 'traders' ? 0.15 : 0)));
  const budget = value * rate;
  alien.offers.forEach((id, i) => {
    const share = alien.offers.length === 1 ? budget : i === 0 ? budget * 0.6 : (budget * 0.4) / (alien.offers.length - 1);
    let amt = Math.floor(share / (GOOD_BY_ID.get(id)?.tradeValue ?? 1));
    if (i === 0) amt = Math.max(1, amt);
    if (amt > 0) result.received[id] = amt;
  });

  alien.tradeCount += 1;
  if (rel) {
    rel.tradesCount += 1;
    setScore(rel, rel.score + 6);
  }
  advanceMastery(state, civ, 'xeno_craft', 1.2, null, hooks);
  hooks.onWorldPoints(12);
  return result;
}

/** Arrival of an envoy/freighter in an alien system: contact, barter and the cargo for the return flight. */
export function resolveAlienArrival(
  state: WorldState,
  civ: Civilization,
  bodyId: CelestialBodyId,
  cargo: GoodsStock,
  isEnvoy: boolean,
  preferredAlienId: number | null,
  hooks: SpaceHooks,
): { note: string; returnCargo: GoodsStock } {
  const alien = getAlienAtBody(state, bodyId, preferredAlienId);
  if (!alien) return { note: 'Niemand antwortet — die Crew kehrt um.', returnCargo: { ...cargo } };
  contactAliensAtBody(state, civ, bodyId, hooks, isEnvoy ? 'Gesandtschaft per Sprungantrieb' : 'Sprung-Frachter');
  const rel = findXenoRelation(state, civ.id, alien.id);
  if (isEnvoy && rel) setScore(rel, rel.score + 8);
  const trade = executeInterstellarTrade(state, civ, alien, cargo, hooks);
  const returnCargo: GoodsStock = { ...trade.leftover };
  for (const [k, v] of Object.entries(trade.received)) addGood(returnCargo, k as GoodId, v ?? 0);
  const fmt = (g: GoodsStock) =>
    Object.entries(g)
      .filter(([, v]) => (v ?? 0) > 0)
      .map(([k, v]) => `${v}× ${GOOD_BY_ID.get(k as GoodId)?.icon ?? ''}`)
      .join(' ');
  let note: string;
  if (trade.blocked) {
    note = `${alien.name} verweigert den Handel (Feindselig) — Fracht bleibt an Bord.`;
    hooks.onTicker('⛔', `${alien.icon} Die ${alien.name} weist ${civ.name}s Schiff ab — die Handelsroute ist blockiert!`, null, { civId: civ.id });
  } else if (Object.keys(trade.received).length > 0) {
    note = `Handel mit ${alien.name}: ${fmt(trade.delivered)} → ${fmt(trade.received)}`;
    const msg = `${alien.icon} Interstellarer Handel! ${civ.name} tauscht ${fmt(trade.delivered)} bei der ${alien.name} gegen ${fmt(trade.received)} (+12 ⚡)`;
    if (alien.tradeCount === 1) pushSpaceMemory(state.chronicle, { year: state.year, icon: alien.icon, text: msg }, 50);
    hooks.onTicker(alien.icon, msg, null, { civId: civ.id });
  } else {
    note = isEnvoy ? `Gesandtschaft bei ${alien.name} empfangen.` : `${alien.name} fand nichts Begehrtes in der Fracht.`;
  }
  return { note, returnCargo };
}

/**
 * Yearly alien politics: relations drift by archetype (Velari warm up, Lithari resonate with culture,
 * Custodes judge ecology & peace, Krr'ath respect only strength). With Friedliche Galaxie OFF, hostile
 * powers in 'conflict' may stage abstract border skirmishes and cargo raids — never with it ON.
 */
export function stepAlienPowersYearly(state: WorldState, rng: SeededRng, hooks: SpaceHooks): void {
  for (const rel of state.xenoRelations) {
    const civ = state.civilizations.find((c) => c.id === rel.civAId);
    const alien = state.alienPowers.find((a) => a.id === -rel.civBId);
    if (!civ || !alien) continue;
    let drift = 0;
    switch (alien.archetype) {
      case 'traders':
        drift = rel.score < 40 ? 1 : 0;
        break;
      case 'crystal_choir':
        drift = Math.min(4, getCultureResonance(state, civ) * 0.4) - 0.5;
        break;
      case 'machine_wardens':
        drift = getWorthiness(state, civ);
        break;
      case 'dominion': {
        const strong = getCivFleetStrength(state, civ) >= alien.fleetStrength * 0.6;
        drift = (strong ? 2 : 0) - alien.temperament.aggression * 2 + rng.range(-1, 1);
        break;
      }
    }
    setScore(rel, rel.score + drift);
  }
  if (!state.peacefulGalaxy) stepAlienConflicts(state, rng, hooks);
}

/** Abstract skirmishes & raids by hostile powers (only called when Friedliche Galaxie is OFF). */
function stepAlienConflicts(state: WorldState, rng: SeededRng, hooks: SpaceHooks): void {
  if (state.peacefulGalaxy) return;
  for (const rel of state.xenoRelations) {
    if (rel.status !== 'conflict') continue;
    const civ = state.civilizations.find((c) => c.id === rel.civAId);
    const alien = state.alienPowers.find((a) => a.id === -rel.civBId);
    if (!civ || !alien || alien.temperament.aggression < 0.6 || !rng.chance(0.4)) continue;
    rel.skirmishesCount += 1;
    const civPower = getCivFleetStrength(state, civ) * rng.range(0.7, 1.3);
    const alienPower = alien.fleetStrength * rng.range(0.7, 1.3);
    if (civPower >= alienPower) {
      setScore(rel, rel.score + 4);
      const msg = `🛡️ Grenzgefecht! ${civ.name}s Flotte wehrt einen Vorstoß der ${alien.name} ab — die Angreifer ziehen sich respektvoll zurück.`;
      pushSpaceMemory(state.chronicle, { year: state.year, icon: '🛡️', text: msg }, 50);
      hooks.onTicker('🛡️', msg, null, { civId: civ.id });
      continue;
    }
    // Raid: intercept an interstellar ship's cargo, otherwise plunder the richest colony
    const ship = state.missions.find(
      (m) => m.civId === civ.id && m.status === 'en_route' && m.drive === 'warp' && Object.keys(m.cargo).length > 0,
    );
    let loot = '';
    if (ship) {
      loot = `die Fracht der „${ship.name}“`;
      ship.cargo = {};
      ship.note = `Fracht von der ${alien.name} erbeutet.`;
    } else {
      const colony = [...state.colonies.filter((c) => c.civId === civ.id)].sort(
        (a, b) => Object.values(b.goods).reduce((s, v) => s + (v ?? 0), 0) - Object.values(a.goods).reduce((s, v) => s + (v ?? 0), 0),
      )[0];
      if (colony) {
        const top = Object.entries(colony.goods)
          .filter(([, v]) => (v ?? 0) >= 1)
          .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
          .slice(0, 3);
        for (const [k, v] of top) addGood(colony.goods, k as GoodId, -Math.floor((v ?? 0) * 0.3));
        colony.morale = Math.max(0, colony.morale - 10);
        pushSpaceMemory(colony.chronicle, { year: state.year, icon: '⚔️', text: `Überfall der ${alien.name}: Vorräte geplündert.` }, 24);
        loot = `Vorräte von ${colony.name}`;
      } else {
        const cap = state.settlements.find((s) => s.civId === civ.id && s.isCapital);
        if (cap && getGood(cap.goods, 'hull_plating') >= 1) {
          addGood(cap.goods, 'hull_plating', -1);
          syncLegacyStockpile(cap);
          loot = 'eine Titan-Hülle im Orbit';
        } else {
          loot = 'nichts als Stolz';
        }
      }
    }
    const msg = `⚔️ Überfall! Die ${alien.name} erbeutet ${loot} von ${civ.name}. (Friedliche Galaxie in den Einstellungen verhindert Konflikte.)`;
    pushSpaceMemory(state.chronicle, { year: state.year, icon: '⚔️', text: msg }, 50);
    hooks.onTicker('⚔️', msg, null, { civId: civ.id });
  }
}

/** Takes up to 3 of the alien's most-stocked desired good from the civ's settlements. */
function takeGiftGoods(state: WorldState, civ: Civilization, alien: AlienPower): { good: GoodId; amount: number } | null {
  const own = state.settlements.filter((s) => s.civId === civ.id);
  let best: { st: Settlement; good: GoodId; have: number } | null = null;
  for (const st of own) {
    for (const id of alien.wants) {
      const have = Math.floor(getGood(st.goods, id));
      if (have >= 1 && (!best || have > best.have)) best = { st, good: id, have };
    }
  }
  if (!best) return null;
  const amount = Math.min(3, best.have);
  addGood(best.st.goods, best.good, -amount);
  syncLegacyStockpile(best.st);
  return { good: best.good, amount };
}

/**
 * Player diplomatic gestures toward a contacted alien power (World Points are checked & spent by the engine).
 */
export function applyXenoDiplomacy(
  state: WorldState,
  civ: Civilization,
  alien: AlienPower,
  action: XenoDiplomacyAction,
  hooks: SpaceHooks,
): { ok: boolean; message: string } {
  const rel = findXenoRelation(state, civ.id, alien.id);
  if (!rel || !alien.contactedByCivIds.includes(civ.id)) {
    return { ok: false, message: `${civ.name} hatte noch keinen Kontakt mit der ${alien.name}.` };
  }
  let msg: string;
  if (action === 'gift_goods') {
    const gift = takeGiftGoods(state, civ, alien);
    if (!gift) {
      const wants = alien.wants.map((id) => GOOD_BY_ID.get(id)?.icon ?? id).join(' ');
      return { ok: false, message: `${civ.name} hat keine Waren, die die ${alien.name} begehrt (${wants}).` };
    }
    setScore(rel, rel.score + 18);
    advanceMastery(state, civ, 'xeno_craft', 1.5, null, hooks);
    msg = `🎁 ${civ.name} schickt ${gift.amount}× ${GOOD_BY_ID.get(gift.good)?.icon ?? ''} ${GOOD_BY_ID.get(gift.good)?.label ?? gift.good} an die ${alien.name} (+18 Beziehung).`;
  } else if (action === 'cultural_exchange') {
    const gain = alien.archetype === 'crystal_choir' ? 24 : 14;
    setScore(rel, rel.score + gain);
    msg = `🎭 Kultur-Austausch zwischen ${civ.name} und der ${alien.name} — Lieder, Mythen und Sternkarten (+${gain} Beziehung).`;
  } else {
    if (rel.score >= 10) return { ok: false, message: `${civ.name} und die ${alien.name} leben bereits in Frieden.` };
    setScore(rel, Math.max(10, rel.score));
    msg = `🕊️ Friedenspakt! ${civ.name} und die ${alien.name} begraben ihre Feindschaft.`;
  }
  pushSpaceMemory(state.chronicle, { year: state.year, icon: XENO_ACTION_META[action].icon, text: msg }, 50);
  hooks.onTicker(XENO_ACTION_META[action].icon, msg, null, { civId: civ.id });
  return { ok: true, message: msg };
}
