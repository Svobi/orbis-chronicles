import { addGood, getGood, getMasteryCapForEpoch, getTotalFood } from './data/economyCatalog';
import { SeededRng } from './rng';
import {
  AlienArchetype,
  Civilization,
  DiplomacyStatus,
  GoodId,
  LegacyBonusId,
  MegaprojectId,
  MegaprojectState,
  MemoryEntry,
  Settlement,
  TranscendencePathId,
  TranscendenceRecord,
  WorldState,
} from './types';

export const LEGACY_STORAGE_KEY = 'orbis_unlocked_legacies_v1';

export interface MegaprojectDef {
  id: MegaprojectId;
  label: string;
  icon: string;
  minEpoch: number;
  inputs: Partial<Record<GoodId, number>>;
  shortDesc: string;
  bonusDesc: string;
}

export const MEGAPROJECT_CATALOG: MegaprojectDef[] = [
  {
    id: 'dyson_swarm',
    label: 'Dyson-Schwarm',
    icon: '☀️',
    minEpoch: 9,
    inputs: { fusion_cell: 1, quantum_core: 1, hull_plating: 1 },
    shortDesc: 'Tausende goldene Solarkollektoren umspannen die Heimatsonne.',
    bonusDesc: '+18 ⚡/Jahr passiv · −50 % CO₂-Emissionen · +Strom & Energie-Meisterschaft für alle Völker',
  },
  {
    id: 'jump_gate_network',
    label: 'Sprungtor-Netz',
    icon: '🌌',
    minEpoch: 9,
    inputs: { warp_core: 1, exotic_matter: 1, alien_alloy: 1 },
    shortDesc: 'Ein Verbund stabiler Raumzeit-Tore zwischen Planeten und Sternsystemen.',
    bonusDesc: '−75 % Reisezeit (Sprungtor-Antrieb) · 0 % Fehlstartrisiko · +20 Beziehung zu Custodes',
  },
  {
    id: 'terraform_mirror',
    label: 'Orbitaler Terraform-Spiegel',
    icon: '🌱',
    minEpoch: 9,
    inputs: { terraform_seed: 1, quantum_core: 1, water: 4 },
    shortDesc: 'Riesige Orbitalsegel bündeln sanftes Sonnenlicht auf ferne Koloniewelten.',
    bonusDesc: '2× Terraforming-Tempo auf allen Außenwelten · +15 Kolonie-Moral',
  },
  {
    id: 'star_archive',
    label: 'Galaktisches Sternen-Archiv',
    icon: '📚',
    minEpoch: 9,
    inputs: { quantum_core: 1, xeno_luxury: 1, electronics: 2 },
    shortDesc: 'Eine leuchtende Wissenszitadelle im Orbit, gespeist von allen Völkern.',
    bonusDesc: '+35 % Forschung & Meisterschafts-XP für Mitwirkende · +15 Beziehung zu Lithari & Velari',
  },
];

export const MEGAPROJECT_BY_ID = new Map<MegaprojectId, MegaprojectDef>(
  MEGAPROJECT_CATALOG.map((m) => [m.id, m]),
);

export interface LegacyBonusDef {
  id: LegacyBonusId;
  path: TranscendencePathId;
  icon: string;
  label: string;
  desc: string;
  unlockHint: string;
}

export const LEGACY_BONUS_CATALOG: LegacyBonusDef[] = [
  {
    id: 'legacy_mind',
    path: 'cosmic_mind',
    icon: '🧠',
    label: 'Echo des Kosmischen Geists',
    desc: '+15 % Forschung & Meisterschafts-XP auf dem neuen Planeten',
    unlockHint: 'Freischaltbar über Transzendenz-Pfad „Kosmischer Geist“ (Wissenschaft)',
  },
  {
    id: 'legacy_garden',
    path: 'living_garden',
    icon: '🌿',
    label: 'Saat der Ewigen Gärten',
    desc: '+20 % Pflanzen-Regeneration & fruchtbarere Böden',
    unlockHint: 'Freischaltbar über Transzendenz-Pfad „Garten der Sterne“ (Ökologie)',
  },
  {
    id: 'legacy_symphony',
    path: 'galactic_symphony',
    icon: '🤝',
    label: 'Klang der Harmonie',
    desc: '+12 Start-Zuneigung & schnellerer Handel/Diplomatie',
    unlockHint: 'Freischaltbar über Transzendenz-Pfad „Galaktische Symphonie“ (Kooperation)',
  },
  {
    id: 'legacy_builders',
    path: 'eternal_builders',
    icon: '🏛️',
    label: 'Erbe der Erbauer',
    desc: '+25 % schnelleres Bauen & +15 ⚡ Start-Weltpunkte',
    unlockHint: 'Freischaltbar über Transzendenz-Pfad „Ewige Erbauer“ (Kollektiv / Standard)',
  },
];

export const LEGACY_BONUS_BY_ID = new Map<LegacyBonusId, LegacyBonusDef>(
  LEGACY_BONUS_CATALOG.map((l) => [l.id, l]),
);

export const TRANSCENDENCE_PATH_META: Record<
  TranscendencePathId,
  { icon: string; title: string; summary: string; legacyId: LegacyBonusId }
> = {
  cosmic_mind: {
    icon: '🧠',
    title: 'Kosmischer Geist',
    summary: 'Forschung, Quanten-Wissen und Xeno-Weisheit verschmelzen mit dem Gewebe des Universums.',
    legacyId: 'legacy_mind',
  },
  living_garden: {
    icon: '🌿',
    title: 'Garten der Sterne',
    summary: 'Leben erblüht über ganze Welten hinweg — tote Felsen atmen unter grünen Kuppeln und Ozeanen.',
    legacyId: 'legacy_garden',
  },
  galactic_symphony: {
    icon: '🤝',
    title: 'Galaktische Symphonie',
    summary: 'Sterbliche Völker und fremde Sternenmächte finden in einem gemeinsamen Klang zusammen.',
    legacyId: 'legacy_symphony',
  },
  eternal_builders: {
    icon: '🏛️',
    title: 'Ewige Erbauer',
    summary: 'Monumente, Schwärme und Sternentore überdauern Äonen als Leuchtfeuer für kommende Welten.',
    legacyId: 'legacy_builders',
  },
};

export interface MegaprojectHooks {
  onTicker: (icon: string, text: string, tile: null, extra?: { civId?: number }) => void;
  onWorldPoints: (delta: number) => void;
  onSoundCue: (cue: 'milestone' | 'gift') => void;
}

function pushLocalMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 50): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

function syncSettlementStockpileLocal(settlement: Settlement): void {
  settlement.stockpile.food = Math.round(getTotalFood(settlement.goods));
  settlement.stockpile.wood = Math.round(getGood(settlement.goods, 'wood'));
  settlement.stockpile.stone = Math.round(getGood(settlement.goods, 'stone'));
  settlement.stockpile.metal = Math.round(
    getGood(settlement.goods, 'metal') +
      getGood(settlement.goods, 'copper') +
      getGood(settlement.goods, 'steel') +
      getGood(settlement.goods, 'starmetal'),
  );
}

function xenoStatusFromScoreLocal(score: number): DiplomacyStatus {
  if (score <= -40) return 'conflict';
  if (score <= -15) return 'rivalry';
  if (score >= 50) return 'alliance';
  if (score >= 15) return 'trade';
  return 'neutral';
}

function boostAlienRelationByArchetype(
  state: WorldState,
  archetypes: AlienArchetype[],
  delta: number,
): void {
  for (const alien of state.alienPowers) {
    if (!archetypes.includes(alien.archetype)) continue;
    for (const rel of state.xenoRelations) {
      if (rel.civBId !== -alien.id) continue;
      rel.score = Math.round(Math.max(-100, Math.min(100, rel.score + delta)));
      rel.status = xenoStatusFromScoreLocal(rel.score);
    }
  }
}

export function getMegaproject(state: WorldState, id: MegaprojectId): MegaprojectState | undefined {
  return state.megaprojects.find((m) => m.id === id);
}

export function isMegaprojectCompleted(state: WorldState, id: MegaprojectId): boolean {
  const m = getMegaproject(state, id);
  return m !== undefined && m.completedYear !== null;
}

export function getStarArchiveResearchMult(state: WorldState, civId: number): number {
  const archive = getMegaproject(state, 'star_archive');
  if (!archive || archive.completedYear === null) return 1;
  return archive.contributorCivIds.includes(civId) ? 1.35 : 1;
}

export function getOrCreateMegaproject(state: WorldState, id: MegaprojectId): MegaprojectState {
  let proj = state.megaprojects.find((m) => m.id === id);
  if (!proj) {
    const exo = state.celestialBodies.find(
      (b) =>
        b.discovered &&
        (b.kind === 'desert_exo' || b.kind === 'volcanic_exo' || b.kind === 'ice_exo' || b.kind === 'alien_exo'),
    );
    proj = {
      id,
      progress: 0,
      completedYear: null,
      contributorCivIds: [],
      ...(id === 'terraform_mirror' ? { targetBodyId: exo?.id ?? null } : {}),
    };
    state.megaprojects.push(proj);
  }
  return proj;
}

export function completeMegaproject(
  state: WorldState,
  proj: MegaprojectState,
  hooks: MegaprojectHooks,
): void {
  if (proj.completedYear !== null) return;
  proj.progress = 100;
  proj.completedYear = state.year;
  const meta = MEGAPROJECT_BY_ID.get(proj.id)!;

  if (proj.id === 'jump_gate_network') {
    boostAlienRelationByArchetype(state, ['machine_wardens'], 20);
  } else if (proj.id === 'star_archive') {
    boostAlienRelationByArchetype(state, ['crystal_choir', 'traders'], 15);
  } else if (proj.id === 'terraform_mirror') {
    for (const c of state.colonies) {
      c.morale = Math.min(100, c.morale + 15);
      if (c.needs) c.needs.morale = c.morale;
    }
  } else if (proj.id === 'dyson_swarm') {
    for (const civ of state.civilizations) {
      const cap = state.settlements.find((s) => s.civId === civ.id);
      if (cap) {
        addGood(cap.goods, 'electricity', 12);
      }
      const maxCap = getMasteryCapForEpoch(civ.epoch);
      civ.mastery.energy_craft = Math.min(maxCap, Number(((civ.mastery.energy_craft ?? 0) + 5).toFixed(2)));
    }
  }

  const msg = `${meta.icon} Galaktisches Megaprojekt vollendet: ${meta.label}! (${meta.bonusDesc}) (+30 ⚡)`;
  pushLocalMemory(state.chronicle, { year: state.year, icon: meta.icon, text: msg });
  hooks.onTicker(meta.icon, msg, null, { civId: proj.contributorCivIds[0] });
  hooks.onWorldPoints(30);
  hooks.onSoundCue('milestone');
}

export function advanceMegaprojectProgress(
  state: WorldState,
  id: MegaprojectId,
  delta: number,
  contributorCivId: number | null,
  hooks: MegaprojectHooks,
): MegaprojectState {
  const proj = getOrCreateMegaproject(state, id);
  if (contributorCivId !== null && !proj.contributorCivIds.includes(contributorCivId)) {
    proj.contributorCivIds.push(contributorCivId);
  }
  if (proj.completedYear !== null) return proj;
  proj.progress = Math.min(100, Number((proj.progress + Math.max(0, delta)).toFixed(1)));
  if (proj.progress >= 100) {
    completeMegaproject(state, proj, hooks);
  }
  return proj;
}

/** Picks an incomplete Megaproject aligned with the civilization's culture axes (or joins an active one). */
export function pickMegaprojectForCiv(state: WorldState, civ: Civilization): MegaprojectId | null {
  const { science, ecology, cooperation } = civ.culture;
  let preferred: MegaprojectId = 'dyson_swarm';
  const top = Math.max(science, ecology, cooperation);
  if (top >= 20) {
    if (science >= ecology && science >= cooperation) preferred = 'star_archive';
    else if (ecology >= science && ecology >= cooperation) preferred = 'terraform_mirror';
    else preferred = 'jump_gate_network';
  }
  if (!isMegaprojectCompleted(state, preferred)) return preferred;
  const active = state.megaprojects.find((m) => m.completedYear === null);
  if (active) return active.id;
  const remaining = MEGAPROJECT_CATALOG.find((d) => !isMegaprojectCompleted(state, d.id));
  return remaining ? remaining.id : null;
}

function canCivAffordInputs(state: WorldState, civId: number, inputs: Partial<Record<GoodId, number>>): boolean {
  const settlements = state.settlements.filter((s) => s.civId === civId);
  const colonies = state.colonies.filter((c) => c.civId === civId);
  for (const [good, needed] of Object.entries(inputs)) {
    const req = needed ?? 0;
    if (req <= 0) continue;
    let total = 0;
    for (const s of settlements) total += getGood(s.goods, good as GoodId);
    for (const c of colonies) total += getGood(c.goods, good as GoodId);
    if (total < req) return false;
  }
  return true;
}

function consumeCivInputs(state: WorldState, civId: number, inputs: Partial<Record<GoodId, number>>): void {
  const settlements = state.settlements.filter((s) => s.civId === civId);
  const colonies = state.colonies.filter((c) => c.civId === civId);
  for (const [good, needed] of Object.entries(inputs)) {
    let rem = needed ?? 0;
    if (rem <= 0) continue;
    for (const s of settlements) {
      if (rem <= 0) break;
      const avail = getGood(s.goods, good as GoodId);
      if (avail > 0) {
        const take = Math.min(avail, rem);
        addGood(s.goods, good as GoodId, -take);
        syncSettlementStockpileLocal(s);
        rem -= take;
      }
    }
    for (const c of colonies) {
      if (rem <= 0) break;
      const avail = getGood(c.goods, good as GoodId);
      if (avail > 0) {
        const take = Math.min(avail, rem);
        addGood(c.goods, good as GoodId, -take);
        rem -= take;
      }
    }
  }
}

/**
 * Yearly autonomous & cooperative Megaproject step (Phase 6D):
 * - Dyson Swarm grants ongoing electricity & energy mastery once complete
 * - Any Epoch 9+ civ picks/joins an incomplete Megaproject, pays physical goods, and adds 8–16 %/yr
 */
export function stepMegaprojectsYearly(
  state: WorldState,
  rng: SeededRng,
  hooks: MegaprojectHooks,
): void {
  // Ongoing Dyson Swarm benefit: clean electricity & energy mastery for every civ
  if (isMegaprojectCompleted(state, 'dyson_swarm')) {
    for (const civ of state.civilizations) {
      const cap = state.settlements.find((s) => s.civId === civ.id && s.isCapital) ??
        state.settlements.find((s) => s.civId === civ.id);
      if (cap) {
        addGood(cap.goods, 'electricity', 8);
        syncSettlementStockpileLocal(cap);
      }
      const maxCap = getMasteryCapForEpoch(civ.epoch);
      civ.mastery.energy_craft = Math.min(maxCap, Number(((civ.mastery.energy_craft ?? 0) + 0.5).toFixed(2)));
    }
  }

  for (const civ of state.civilizations) {
    if (civ.epoch < 9) continue;
    const targetId = pickMegaprojectForCiv(state, civ);
    if (!targetId) continue;
    const def = MEGAPROJECT_BY_ID.get(targetId);
    if (!def || civ.epoch < def.minEpoch) continue;
    if (!canCivAffordInputs(state, civ.id, def.inputs)) continue;

    consumeCivInputs(state, civ.id, def.inputs);
    const existing = getMegaproject(state, targetId);
    const isNew = !existing;
    const gain = rng.range(8, 16);
    const proj = advanceMegaprojectProgress(state, targetId, gain, civ.id, hooks);
    if (isNew && proj.completedYear === null) {
      const msg = `${def.icon} Megaprojekt begonnen: ${civ.name} startet den Bau von „${def.label}“!`;
      pushLocalMemory(state.chronicle, { year: state.year, icon: def.icon, text: msg });
      hooks.onTicker(def.icon, msg, null, { civId: civ.id });
    }
  }
}

/** Determines the culture-aligned Transcendence path when a civ enters Epoch 10. */
export function determineTranscendencePath(civ: Civilization): TranscendencePathId {
  const candidates: { path: TranscendencePathId; score: number }[] = [
    { path: 'cosmic_mind', score: civ.culture.science },
    { path: 'living_garden', score: civ.culture.ecology },
    { path: 'galactic_symphony', score: civ.culture.cooperation },
    { path: 'eternal_builders', score: civ.culture.collective },
  ];
  let best = candidates[3];
  for (const c of candidates) {
    if (c.score > best.score) best = c;
  }
  return best.score <= 0 ? 'eternal_builders' : best.path;
}

const inMemoryLegacies = new Set<LegacyBonusId>();

function readLegacyStorage(): LegacyBonusId[] {
  try {
    const ls = typeof globalThis !== 'undefined' ? (globalThis as { localStorage?: Storage }).localStorage : undefined;
    if (!ls) return [...inMemoryLegacies];
    const raw = ls.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is LegacyBonusId => LEGACY_BONUS_BY_ID.has(x as LegacyBonusId));
  } catch {
    return [...inMemoryLegacies];
  }
}

export function getUnlockedLegacies(): LegacyBonusId[] {
  return readLegacyStorage();
}

export function clearUnlockedLegacies(): void {
  inMemoryLegacies.clear();
  try {
    const ls = typeof globalThis !== 'undefined' ? (globalThis as { localStorage?: Storage }).localStorage : undefined;
    ls?.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function unlockLegacyBonus(id: LegacyBonusId): LegacyBonusId[] {
  inMemoryLegacies.add(id);
  const existing = readLegacyStorage();
  if (existing.includes(id)) return existing;
  const next = [...existing, id];
  try {
    const ls = typeof globalThis !== 'undefined' ? (globalThis as { localStorage?: Storage }).localStorage : undefined;
    ls?.setItem(LEGACY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in restricted environments
  }
  return next;
}

/** Triggers the Epoch 10 Transcendence milestone without ending the endless sandbox. */
export function triggerTranscendence(
  state: WorldState,
  civ: Civilization,
  hooks: MegaprojectHooks,
): TranscendenceRecord {
  if (state.transcendence) return state.transcendence;
  const path = determineTranscendencePath(civ);
  const meta = TRANSCENDENCE_PATH_META[path];
  const record: TranscendenceRecord = {
    year: state.year,
    civId: civ.id,
    civName: civ.name,
    path,
    title: meta.title,
    summary: meta.summary,
  };
  state.transcendence = record;
  unlockLegacyBonus(meta.legacyId);

  const legacyMeta = LEGACY_BONUS_BY_ID.get(meta.legacyId)!;
  const msg = `${meta.icon} Transzendenz! ${civ.name} erreicht Epoche 10 auf dem Pfad „${meta.title}“ — Vermächtnis „${legacyMeta.label}“ für künftige Welten freigeschaltet! (+50 ⚡)`;
  pushLocalMemory(state.chronicle, { year: state.year, icon: meta.icon, text: msg });
  hooks.onTicker(meta.icon, msg, null, { civId: civ.id });
  hooks.onWorldPoints(50);
  hooks.onSoundCue('milestone');
  return record;
}
