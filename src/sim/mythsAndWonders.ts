import { getSettlementSpaceUsage } from './citySpace';
import { WONDER_SPACE_COST } from './data/catalog';
import { getDecreeModifiersForCiv } from './decrees';
import { SeededRng } from './rng';
import {
  Citizen,
  Civilization,
  MemoryEntry,
  MythKind,
  Settlement,
  Tile,
  WonderId,
  WorldMyth,
  WorldState,
  WorldWonder,
} from './types';
import { norm3 } from './vec3';
import { getPlanetRadius } from './worldGen';

function pushMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 14): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

export interface WonderMeta {
  id: WonderId;
  minEpoch: number;
  label: string;
  icon: string;
  colorHex: string;
  summary: string;
  pointsPerYearBonus: number;
  researchMult?: number;
  happinessBonus?: number;
  co2ReductionPerYear?: number;
}

export const WONDER_CATALOG: WonderMeta[] = [
  {
    id: 'stone_circle',
    minEpoch: 1,
    label: 'Großer Steinkreis',
    icon: '🪨',
    colorHex: '#cbd5e1',
    summary: '+6 ⚡/Jahr · +6 Zufriedenheit im Volk',
    pointsPerYearBonus: 6,
    happinessBonus: 6,
  },
  {
    id: 'great_library',
    minEpoch: 3,
    label: 'Große Bibliothek',
    icon: '🏛️',
    colorHex: '#fbbf24',
    summary: '+35 % Forschung · +8 ⚡/Jahr',
    pointsPerYearBonus: 8,
    researchMult: 1.35,
  },
  {
    id: 'world_expo_tower',
    minEpoch: 4,
    label: 'Weltausstellungs-Turm',
    icon: '🗼',
    colorHex: '#38bdf8',
    summary: '+12 Moral · +12 ⚡/Jahr',
    pointsPerYearBonus: 12,
    happinessBonus: 12,
  },
  {
    id: 'eco_arboretum',
    minEpoch: 5,
    label: 'Globales Öko-Arboretum',
    icon: '🌳',
    colorHex: '#4ade80',
    summary: '−14 ppm CO₂/Jahr · +10 Moral · +12 ⚡/Jahr',
    pointsPerYearBonus: 12,
    happinessBonus: 10,
    co2ReductionPerYear: 14,
  },
  {
    id: 'orbital_ring_gate',
    minEpoch: 6,
    label: 'Orbital-Ring-Tor',
    icon: '🛰️',
    colorHex: '#a78bfa',
    summary: '+24 ⚡/Jahr · startet Orbit-Satelliten',
    pointsPerYearBonus: 24,
    researchMult: 1.25,
  },
];

export const WONDER_BY_ID = new Map<WonderId, WonderMeta>(WONDER_CATALOG.map((w) => [w.id, w]));

export const HERO_TITLES = [
  'Sternenweise',
  'Meisterschmied',
  'Friedensstifter',
  'Großer Entdecker',
  'Hüter des Lebens',
  'Lichtbringer',
];

const MASTERWORK_TEMPLATES = [
  { prefix: 'Sternenkarte', icon: '🗺️', bonusDesc: '+6 % Forschung & +2 Moral im Volk' },
  { prefix: 'Meisterklinge', icon: '🗡️', bonusDesc: '+6 % Schutz & Stolz im Volk' },
  { prefix: 'Lied der Auen', icon: '🎶', bonusDesc: '+4 Zufriedenheit & Harmonie' },
  { prefix: 'Goldene Waage', icon: '⚖️', bonusDesc: '+5 % Handel & Wohlstand' },
  { prefix: 'Sonnenuhr', icon: '🕰️', bonusDesc: '+5 % Arbeitstempo & Intelligenz' },
];

export function getMythBonusesForCiv(
  state: WorldState,
  civ: Civilization,
): {
  happinessBonus: number;
  researchMult: number;
  devotionBonus: number;
  ecologyBonus: number;
  diplomacyBonus: number;
} {
  const myth = civ.mythId ? state.myths.find((m) => m.id === civ.mythId) : null;
  return {
    happinessBonus: myth?.bonuses.happinessBonus ?? 0,
    researchMult: myth?.bonuses.researchMult ?? 1,
    devotionBonus: myth?.bonuses.devotionBonus ?? 0,
    ecologyBonus: myth?.bonuses.ecologyBonus ?? 0,
    diplomacyBonus: myth?.bonuses.diplomacyBonus ?? 0,
  };
}

export function getCompletedWonderBonusesForCiv(
  state: WorldState,
  civId: number,
): { pointsPerYearBonus: number; researchMult: number; happinessBonus: number } {
  let pointsPerYearBonus = 0;
  let researchMult = 1;
  let happinessBonus = 0;

  for (const w of state.wonders) {
    if (w.civId !== civId || w.progress < 100) continue;
    const meta = WONDER_BY_ID.get(w.id);
    if (!meta) continue;
    pointsPerYearBonus += meta.pointsPerYearBonus;
    if (meta.researchMult) researchMult *= meta.researchMult;
    if (meta.happinessBonus) happinessBonus += meta.happinessBonus;
  }
  return { pointsPerYearBonus, researchMult, happinessBonus };
}

/** Emerges a fitting Myth, Religion, or Philosophy from a civilization's lived experiences! */
export function maybeFoundMythForCiv(
  state: WorldState,
  civ: Civilization,
  cap: Settlement,
  rng: SeededRng,
): WorldMyth | null {
  if (civ.mythId !== null) return null;
  const capTile = state.tiles[cap.tileId];
  const nearbyTiles = [capTile, ...capTile.neighbors.map((id) => state.tiles[id])];

  const hasLake = nearbyTiles.some((t) => t.landmark === 'freshwater_lake');
  const hasGrove = nearbyTiles.some((t) => t.landmark === 'sacred_grove');
  const hasMonolith = nearbyTiles.some((t) => t.landmark === 'ancient_monolith');
  const hasMountain = nearbyTiles.some((t) => t.biome === 'mountain' || t.biome === 'volcanic');
  const hasArtifact = state.artifacts.some((a) => a.ownerCivId === civ.id);

  let template: {
    name: string;
    icon: string;
    kind: MythKind;
    reason: string;
    bonusSummary: string;
    bonuses: WorldMyth['bonuses'];
  };

  if (civ.epoch >= 4 && civ.culture.science >= 10) {
    template = {
      name: `Schule der Vernunft (${civ.name})`,
      icon: '💡',
      kind: 'philosophy',
      reason: 'Geboren aus wissenschaftlicher Aufklärung und Wissenshallen',
      bonusSummary: '+22 % Forschung · +4 Moral',
      bonuses: { researchMult: 1.22, happinessBonus: 4 },
    };
  } else if (hasArtifact) {
    template = {
      name: 'Hüter des Licht-Relikts',
      icon: '✨',
      kind: 'religion',
      reason: 'Entstanden aus Ehrfurcht vor einem einzigartigen Welt-Artefakt',
      bonusSummary: '+8 Moral · +15 % Forschung · +Zuneigung',
      bonuses: { happinessBonus: 8, researchMult: 1.15, devotionBonus: 3 },
    };
  } else if (hasMonolith) {
    template = {
      name: 'Orden der Sternenleser',
      icon: '🗿',
      kind: 'philosophy',
      reason: 'Inspiriert vom Studium eines uralten Monolithen',
      bonusSummary: '+20 % Forschung · +4 Diplomatie',
      bonuses: { researchMult: 1.2, diplomacyBonus: 4 },
    };
  } else if (hasGrove || civ.culture.ecology >= 25) {
    template = {
      name: 'Lehre des Grünen Atems',
      icon: '🌿',
      kind: 'religion',
      reason: 'Verwurzelt in tiefen Wäldern und dem Respekt vor der Natur',
      bonusSummary: '+7 Moral · stärkere Wald-Regeneration',
      bonuses: { happinessBonus: 7, ecologyBonus: 1.5 },
    };
  } else if (hasLake) {
    template = {
      name: 'Kult der Ewigen Quelle',
      icon: '💧',
      kind: 'myth',
      reason: 'Entstanden am klaren Süßwasser-See nahe der Hauptstadt',
      bonusSummary: '+8 Moral · +5 Diplomatie',
      bonuses: { happinessBonus: 8, diplomacyBonus: 5 },
    };
  } else if (hasMountain) {
    template = {
      name: 'Kinder der Gipfel & Glut',
      icon: '⛰️',
      kind: 'myth',
      reason: 'Geprägt vom Leben im Schatten mächtiger Berge',
      bonusSummary: '+6 Moral · +10 % Forschung',
      bonuses: { happinessBonus: 6, researchMult: 1.1 },
    };
  } else {
    template = {
      name: `Chronik der ${rng.pick(['Morgenröte', 'Wandersterne', 'Alten Feuer', 'Sonnenpfade'])}`,
      icon: '☀️',
      kind: 'myth',
      reason: 'Mündliche Überlieferungen aus den ersten Jahren am Lagerfeuer',
      bonusSummary: '+6 Moral · +4 Diplomatie',
      bonuses: { happinessBonus: 6, diplomacyBonus: 4 },
    };
  }

  const myth: WorldMyth = {
    id: `myth_${state.myths.length + 1}_${civ.id}`,
    name: template.name,
    icon: template.icon,
    kind: template.kind,
    originCivId: civ.id,
    foundedYear: state.year,
    originReason: template.reason,
    followerCivIds: [civ.id],
    bonusSummary: template.bonusSummary,
    bonuses: template.bonuses,
  };

  state.myths.push(myth);
  civ.mythId = myth.id;
  return myth;
}

/** Handles rare hero masterwork creation during a hero's lifetime. */
export function maybeCreateHeroMasterwork(
  state: WorldState,
  hero: Citizen,
  civ: Civilization,
  rng: SeededRng,
  nextId: number,
): boolean {
  const heroChanceMult = getDecreeModifiersForCiv(state.activeDecrees, civ.id).heroChanceMult;
  if (!hero.isHero || hero.masterworkCreated || hero.age < 24 || !rng.chance(Math.min(0.9, 0.28 * heroChanceMult))) return false;
  const tpl = rng.pick(MASTERWORK_TEMPLATES);
  const name = `${tpl.prefix} von ${hero.name.split(' ')[0]}`;
  hero.masterworkCreated = name;
  state.masterworks.push({
    id: nextId,
    name,
    icon: tpl.icon,
    creatorName: hero.name,
    civId: civ.id,
    yearCreated: state.year,
    bonusDesc: tpl.bonusDesc,
  });
  pushMemory(hero.memories, {
    year: state.year,
    icon: tpl.icon,
    text: `Erschuf das unsterbliche Meisterwerk „${name}“!`,
  });
  hero.thought = `Mein Lebenswerk „${name}“ ist vollendet — es wird Generationen überdauern!`;
  return true;
}

/** Erects a permanent 3D Monument in the hero's home settlement upon their passing. */
export function erectHeroMonument(
  state: WorldState,
  hero: Citizen,
  settlement: Settlement,
  nextId: number,
): void {
  if (!hero.isHero) return;
  state.monuments.push({
    id: nextId,
    heroName: hero.name,
    heroTitle: hero.heroTitle ?? 'Legende',
    yearBuilt: state.year,
    settlementId: settlement.id,
    tileId: settlement.tileId,
  });
  pushMemory(settlement.chronicle, {
    year: state.year,
    icon: '🗽',
    text: `Denkmal für ${hero.name} (${hero.heroTitle ?? 'Legende'}) in ${settlement.name} errichtet.`,
  });
}

/** Starts or progresses a 3D World Wonder construction site for thriving civilizations! */
export function stepWondersYearly(
  state: WorldState,
  rng: SeededRng,
  onWonderEvent: (icon: string, text: string, tile: Tile, civ: Civilization, completed: boolean) => void,
): void {
  // Advance existing wonder construction sites
  for (const wonder of state.wonders) {
    if (wonder.progress >= 100) continue;
    const civ = state.civilizations.find((c) => c.id === wonder.civId);
    const st = state.settlements.find((s) => s.id === wonder.settlementId);
    if (!civ || !st) continue;

    const builders = state.citizens.filter((c) => c.settlementId === st.id && c.role === 'builder').length;
    const step = (16 + builders * 4 + civ.epoch * 2) * getDecreeModifiersForCiv(state.activeDecrees, civ.id).buildSpeedMult;
    wonder.progress = Math.min(100, wonder.progress + step);
    if (wonder.progress >= 100) {
      wonder.completedYear = state.year;
      const meta = WONDER_BY_ID.get(wonder.id)!;
      const tile = state.tiles[wonder.tileId];
      onWonderEvent(
        meta.icon,
        `Weltwunder vollendet! ${civ.name} stellt „${meta.label}“ fertig (${meta.summary})!`,
        tile,
        civ,
        true,
      );
    }
  }

  // Allow thriving civilizations to start an unclaimed epoch wonder
  const claimedWonders = new Set(state.wonders.map((w) => w.id));
  for (const civ of state.civilizations) {
    const hasInProgress = state.wonders.some((w) => w.civId === civ.id && w.progress < 100);
    if (hasInProgress) continue;
    const civPop = state.citizens.filter((c) => c.civId === civ.id).length;
    if (civPop < 15) continue;

    const available = WONDER_CATALOG.filter(
      (w) => w.minEpoch <= civ.epoch && !claimedWonders.has(w.id),
    );
    if (available.length === 0 || !rng.chance(0.24)) continue;

    const cap = state.settlements.find((s) => s.civId === civ.id);
    if (!cap) continue;
    const chosen = available[available.length - 1]; // Prefer highest available epoch wonder!
    // Bauplatz: the wonder's footprint must fit on the city's hexes
    if (getSettlementSpaceUsage(state, cap).free < WONDER_SPACE_COST[chosen.id]) continue;
    const isFreeOfWonder = (t: Tile): boolean => !state.wonders.some((w) => w.tileId === t.id);
    // Stand proudly on its own expanded district hex; otherwise on a free land hex next to the core
    const districtTile = cap.districtTileIds.map((id) => state.tiles[id]).find(isFreeOfWonder);
    const capTile = state.tiles[cap.tileId];
    const wonderTile =
      districtTile ??
      capTile.neighbors
        .map((id) => state.tiles[id])
        .find((t) => !t.isWater && t.settlementId === null && t.landmark === 'none' && isFreeOfWonder(t));
    if (!wonderTile) continue;

    const wonder: WorldWonder = {
      id: chosen.id,
      civId: civ.id,
      settlementId: cap.id,
      tileId: wonderTile.id,
      pos: { ...wonderTile.center },
      startedYear: state.year,
      completedYear: null,
      progress: 12,
    };
    state.wonders.push(wonder);
    claimedWonders.add(chosen.id);
    onWonderEvent(
      chosen.icon,
      `${civ.name} beginnt mit dem Bau eines Weltwunders: ${chosen.label}!`,
      wonderTile,
      civ,
      false,
    );
  }
}

/** Launches a visible 3D orbital satellite around the planet for Space-Age (Epoch 6) civilizations! */
export function launchOrbitalSatellite(
  state: WorldState,
  civ: Civilization,
  rng: SeededRng,
  nextId: number,
): void {
  const existing = state.satellites.filter((s) => s.civId === civ.id).length;
  if (existing >= 4) return;
  const pos = norm3({ x: rng.range(-1, 1), y: rng.range(-0.6, 0.6), z: rng.range(-1, 1) });
  const axis = norm3({ x: rng.range(-0.65, 0.65), y: 1, z: rng.range(-0.65, 0.65) });
  state.satellites.push({
    id: nextId,
    civId: civ.id,
    name: `${civ.name}-Orbiter ${existing + 1}`,
    pos,
    axis,
    altitude: getPlanetRadius(state.planetSize) + 2.1 + existing * 0.48,
    speed: rng.range(0.18, 0.3),
    color: civ.color,
  });
}
