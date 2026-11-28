import { SeededRng } from './rng';
import { ActiveDecree, Civilization, CultureAxes, DecreeId, WorldState } from './types';

/** At most 3 decrees can be active at the same time. */
export const MAX_ACTIVE_DECREES = 3;
/** Size of the decree draft pool (offer slots shown in the picker). */
export const MAX_OFFERED_DECREES = 5;
/** Global (planet-wide) decrees cost 25 % more upkeep than single-civ decrees. */
export const GLOBAL_DECREE_UPKEEP_MULT = 1.25;

export interface DecreeModifiers {
  birthRateMult: number;
  foodYieldMult: number;
  foodDrainMult: number;
  workSpeedMult: number;
  researchMult: number;
  happinessBonus: number;
  diplomacyRateBonus: number;
  tradeChanceBonus: number;
  /** Multiplier on ⚡ earned from trade */
  tradePointsMult: number;
  forestRegrowBonus: number;
  expansionBonus: number;
  thirstDrainMult: number;
  breedingYieldMult: number;
  healthBonus: number;
  maxAgeBonus: number;
  plagueDamageMult: number;
  buildSpeedMult: number;
  buildCostMult: number;
  spoilageMult: number;
  masteryXpMult: number;
  cardDiscoveryMult: number;
  devotionPerYearBonus: number;
  heroChanceMult: number;
  combatStrengthMult: number;
  securityBonus: number;
  co2Mult: number;
  cleanEnergyMult: number;
  spaceProgressMult: number;
  /** Factory / workshop recipe throughput */
  industryMult: number;
}

export interface DecreeMeta {
  id: DecreeId;
  label: string;
  icon: string;
  /** Earliest epoch (highest civ epoch on the planet) at which this decree can be offered */
  minEpoch: number;
  cost: number;
  /** Ongoing World Point upkeep (⚡/year) for a single-civ decree; global ×1.25 */
  upkeepPerYear: number;
  revokeCost: number;
  summary: string;
  pros: string;
  cons: string;
  /** Which culture axis appreciates this decree (positive = matches high axis, negative = matches low axis) */
  cultureAffinity: Partial<CultureAxes>;
  enactThought: string;
  revokeThought: string;
  revokeDevotionDelta: number;
  modifiers: Partial<DecreeModifiers>;
}

export const DECREE_CATALOG: DecreeMeta[] = [
  {
    id: 'fertility',
    label: 'Fügung der Fruchtbarkeit',
    icon: '🌾',
    minEpoch: 1,
    cost: 22,
    upkeepPerYear: 1.8,
    revokeCost: 5,
    summary: 'Fördert Familien, Nachwuchs & reiche Ernten.',
    pros: '+45 % Geburtenrate · +20 % Ernte',
    cons: '+15 % Nahrungsbedarf pro Bürger',
    cultureAffinity: { collective: 30 },
    enactThought: 'Die Fügung der Fruchtbarkeit erfüllt unsere Dörfer mit Kinderlachen!',
    revokeThought: 'Die alte Fruchtbarkeits-Fügung endete — Familien planen vorsichtiger.',
    revokeDevotionDelta: -3,
    modifiers: { birthRateMult: 1.45, foodYieldMult: 1.2, foodDrainMult: 1.15 },
  },
  {
    id: 'curiosity',
    label: 'Fügung des Wissensdrangs',
    icon: '🔭',
    minEpoch: 1,
    cost: 26,
    upkeepPerYear: 2.0,
    revokeCost: 5,
    summary: 'Weckt Forschergeist, Intelligenz & Artefakt-Studium.',
    pros: '+45 % Forschung & Artefakt-Entschlüsselung',
    cons: '−10 % klassische Sammelgeschwindigkeit',
    cultureAffinity: { science: 45 },
    enactThought: 'Überall diskutieren Gelehrte — die Fügung des Wissensdrangs inspiriert uns!',
    revokeThought: 'Gelehrte beklagen das Ende des Wissensdrangs und schließen ihre Bücher.',
    revokeDevotionDelta: -4,
    modifiers: { researchMult: 1.45, workSpeedMult: 0.9 },
  },
  {
    id: 'nature',
    label: 'Fügung der Naturverbundenheit',
    icon: '🌿',
    minEpoch: 1,
    cost: 24,
    upkeepPerYear: 1.8,
    revokeCost: 5,
    summary: 'Harmonie mit Wald & Boden — Völker forsten aktiv auf.',
    pros: '+8 Zufriedenheit · Wälder heilen doppelt so schnell',
    cons: '−15 % Bautempo & Rohstoff-Ausbeute',
    cultureAffinity: { ecology: 50 },
    enactThought: 'Wir achten den Wald — die Natur dankt es uns mit tiefer Ruhe.',
    revokeThought: 'Holzfäller feiern ihre neue Freiheit nach dem Ende der Natur-Fügung.',
    revokeDevotionDelta: -2,
    modifiers: { happinessBonus: 8, forestRegrowBonus: 2.0, workSpeedMult: 0.85 },
  },
  {
    id: 'industry',
    label: 'Fügung des Fleißes',
    icon: '⚙️',
    minEpoch: 1,
    cost: 24,
    upkeepPerYear: 2.0,
    revokeCost: 4,
    summary: 'Treibt Sammler, Bergleute & Baumeister zu Höchstleistungen an.',
    pros: '+35 % Arbeits-, Sammel- & Bautempo',
    cons: '−9 Zufriedenheit durch harte Arbeit',
    cultureAffinity: { ecology: -40 },
    enactThought: 'Keine Zeit für Pausen — die Fügung des Fleißes verlangt vollen Einsatz!',
    revokeThought: 'Die strenge Fügung des Fleißes ist aufgehoben — die Menschen atmen erleichtert auf!',
    revokeDevotionDelta: +6, // Revoking harsh labor actually delights the people!
    modifiers: { workSpeedMult: 1.35, happinessBonus: -9 },
  },
  {
    id: 'hospitality',
    label: 'Fügung der Gastfreundschaft',
    icon: '🤝',
    minEpoch: 1,
    cost: 25,
    upkeepPerYear: 1.8,
    revokeCost: 5,
    summary: 'Öffnet Grenzen für Karawanen, Handel & Völkerverständigung.',
    pros: '+Diplomatie · +Karawanen-Handel · +5 Zufriedenheit',
    cons: 'Völker teilen auch ihre Geheimnisse leichter',
    cultureAffinity: { cooperation: 45 },
    enactThought: 'Fremde Händler sind willkommen — unsere Märkte blühen auf!',
    revokeThought: 'Nach dem Ende der Gastfreundschaft schließen sich die Tore langsam wieder.',
    revokeDevotionDelta: -3,
    modifiers: { diplomacyRateBonus: 6, tradeChanceBonus: 0.3, happinessBonus: 5 },
  },
  {
    id: 'expansion',
    label: 'Fügung des Aufbruchs',
    icon: '🧭',
    minEpoch: 1,
    cost: 28,
    upkeepPerYear: 2.4,
    revokeCost: 5,
    summary: 'Fördert Entdeckerdrang, neue Siedlungen & Grenzausweitung.',
    pros: '+20 % Marschtempo · neue Siedlungen entstehen leichter',
    cons: '−4 Diplomatie pro Jahr mit Nachbarn (Grenzreibungen)',
    cultureAffinity: { cooperation: -40 },
    enactThought: 'Auf zu neuen Horizonten! Die Fügung des Aufbruchs ruft nach fernen Ländern!',
    revokeThought: 'Die Siedler kehren hinter sichere Mauern zurück.',
    revokeDevotionDelta: -2,
    modifiers: { workSpeedMult: 1.15, expansionBonus: 1.6, diplomacyRateBonus: -4 },
  },
  {
    id: 'asceticism',
    label: 'Fügung der Askese',
    icon: '🕯️',
    minEpoch: 1,
    cost: 20,
    upkeepPerYear: 1.5,
    revokeCost: 4,
    summary: 'Genügsamkeit & Widerstandskraft — ideal bei Dürren oder Krisen.',
    pros: '−30 % Nahrungsbedarf · hohe Krisen-Resilienz',
    cons: '−20 % Geburtenrate · −4 Grundfreude',
    cultureAffinity: { science: -25, collective: 25 },
    enactThought: 'In Bescheidenheit finden wir Stärke — wir kommen mit wenig aus.',
    revokeThought: 'Feste und Überfluss kehren nach dem Ende der Askese zurück!',
    revokeDevotionDelta: +4,
    modifiers: { foodDrainMult: 0.7, birthRateMult: 0.8, happinessBonus: -4 },
  },
  {
    id: 'springs',
    label: 'Fügung der Quellen',
    icon: '💧',
    minEpoch: 1,
    cost: 22,
    upkeepPerYear: 1.8,
    revokeCost: 4,
    summary: 'Klare Quellen & Wasserkunde — Durst verliert seinen Schrecken.',
    pros: '−35 % Durst-Verbrauch · Bewässerung & Baumschulen stärker',
    cons: '−10 % Bergbau- & Steinmetz-Tempo',
    cultureAffinity: { ecology: 35 },
    enactThought: 'Die Quellen sprudeln reiner denn je — niemand muss mehr dürsten!',
    revokeThought: 'Die Quellen-Fügung endet — wir müssen wieder sparsamer mit Wasser sein.',
    revokeDevotionDelta: -3,
    modifiers: { thirstDrainMult: 0.65, forestRegrowBonus: 1.2, workSpeedMult: 0.9 },
  },
  {
    id: 'shepherds',
    label: 'Fügung der Hirten',
    icon: '🐑',
    minEpoch: 1,
    cost: 24,
    upkeepPerYear: 1.8,
    revokeCost: 4,
    summary: 'Herden, Bienen & Weiden gedeihen unter dem Segen der Hirten.',
    pros: '+50 % Weide-, Imkerei- & Tierzucht-Ertrag',
    cons: '−15 % Holz- & Erz-Abbau',
    cultureAffinity: { collective: 20, ecology: 20 },
    enactThought: 'Unsere Herden wachsen prächtig — die Hirten singen auf den Weiden!',
    revokeThought: 'Die Hirten-Fügung ist vorbei — die Herden werden wieder kleiner.',
    revokeDevotionDelta: -2,
    modifiers: { breedingYieldMult: 1.5, workSpeedMult: 0.85 },
  },
  {
    id: 'healing',
    label: 'Fügung der Heilkunst',
    icon: '🩺',
    minEpoch: 1,
    cost: 25,
    upkeepPerYear: 2.0,
    revokeCost: 5,
    summary: 'Heiler, Kräuter & Pflege — längeres, gesünderes Leben.',
    pros: '+15 Gesundheit · halber Seuchenschaden · +5 J. Lebenserwartung',
    cons: '+15 % Nahrungsbedarf · −10 % Arbeitstempo',
    cultureAffinity: { science: 25, collective: 20 },
    enactThought: 'Die Heiler wachen über uns — wir fühlen uns stark und gesund!',
    revokeThought: 'Ohne die Heilkunst-Fügung sorgen sich die Alten um ihre Gesundheit.',
    revokeDevotionDelta: -4,
    modifiers: { healthBonus: 15, plagueDamageMult: 0.5, maxAgeBonus: 5, foodDrainMult: 1.15, workSpeedMult: 0.9 },
  },
  {
    id: 'monuments',
    label: 'Fügung der Monumente',
    icon: '🏛️',
    minEpoch: 2,
    cost: 28,
    upkeepPerYear: 2.4,
    revokeCost: 5,
    summary: 'Baumeister errichten Bauwerke & Weltwunder für die Ewigkeit.',
    pros: '+45 % Bau- & Weltwunder-Tempo',
    cons: '+20 % Baukosten · −6 Zufriedenheit',
    cultureAffinity: { collective: 35 },
    enactThought: 'Gewaltige Bauwerke wachsen in den Himmel — für die Ewigkeit!',
    revokeThought: 'Die Baustellen ruhen — die Monumente-Fügung ist aufgehoben.',
    revokeDevotionDelta: 2,
    modifiers: { buildSpeedMult: 1.45, buildCostMult: 1.2, happinessBonus: -6 },
  },
  {
    id: 'caravans',
    label: 'Fügung der Karawanen',
    icon: '⚖️',
    minEpoch: 2,
    cost: 24,
    upkeepPerYear: 1.8,
    revokeCost: 4,
    summary: 'Händler ziehen in langen Karawanen zwischen den Völkern.',
    pros: '2× Handels-Chance · +30 % ⚡ aus Handel',
    cons: '−12 % eigene Rohstoff-Ausbeute',
    cultureAffinity: { cooperation: 40 },
    enactThought: 'Die Karawanen bringen Waren und Geschichten aus fernen Ländern!',
    revokeThought: 'Die Karawanen ziehen seltener — die Märkte werden stiller.',
    revokeDevotionDelta: -3,
    modifiers: { tradeChanceBonus: 0.45, tradePointsMult: 1.3, workSpeedMult: 0.88 },
  },
  {
    id: 'granaries',
    label: 'Fügung der Vorratshaltung',
    icon: '🧂',
    minEpoch: 1,
    cost: 22,
    upkeepPerYear: 1.6,
    revokeCost: 4,
    summary: 'Salz, Speicher & Sorgfalt — nichts verdirbt mehr.',
    pros: '−50 % Nahrungsverderb · effizientere Konservierung',
    cons: '−15 % Geburtenrate',
    cultureAffinity: { collective: 25, science: 10 },
    enactThought: 'Unsere Speicher sind gut gefüllt — wir sind für jeden Winter gerüstet.',
    revokeThought: 'Die Vorratshaltung lässt nach — wieder verdirbt mehr Nahrung.',
    revokeDevotionDelta: -2,
    modifiers: { spoilageMult: 0.5, birthRateMult: 0.85 },
  },
  {
    id: 'guilds',
    label: 'Fügung der Meistergilden',
    icon: '⚒️',
    minEpoch: 2,
    cost: 28,
    upkeepPerYear: 2.2,
    revokeCost: 5,
    summary: 'Meister geben ihr Wissen weiter — Handwerk wird zur Kunst.',
    pros: '+50 % Meisterschafts-XP · weniger Fehlversuche',
    cons: '−15 % Ernte- & Sammeltempo',
    cultureAffinity: { science: 30 },
    enactThought: 'Die Gilden lehren uns jeden Handgriff — unser Handwerk wird meisterhaft!',
    revokeThought: 'Die Meistergilden lösen sich auf — jeder werkelt wieder für sich.',
    revokeDevotionDelta: -3,
    modifiers: { masteryXpMult: 1.5, foodYieldMult: 0.85, workSpeedMult: 0.95 },
  },
  {
    id: 'devotion',
    label: 'Fügung der Hingabe',
    icon: '🙏',
    minEpoch: 1,
    cost: 24,
    upkeepPerYear: 2.0,
    revokeCost: 5,
    summary: 'Gebete & Rituale — die Völker suchen die Nähe des Weltgeists.',
    pros: '+60 % schnellere Karten-Opfer · +5 Hingabe/Jahr',
    cons: '−15 % Arbeitstempo',
    cultureAffinity: { science: -30 },
    enactThought: 'Wir beten zum Weltgeist — und spüren seine Nähe in allem, was wir tun.',
    revokeThought: 'Die Gebete werden leiser — die Fügung der Hingabe ist vorbei.',
    revokeDevotionDelta: -6,
    modifiers: { cardDiscoveryMult: 1.6, devotionPerYearBonus: 5, workSpeedMult: 0.85 },
  },
  {
    id: 'muses',
    label: 'Fügung der Muse',
    icon: '🎭',
    minEpoch: 2,
    cost: 26,
    upkeepPerYear: 2.2,
    revokeCost: 5,
    summary: 'Kunst, Feste & Genie — die Völker blühen kulturell auf.',
    pros: '+12 Zufriedenheit · 2× Chance auf Helden & Meisterwerke',
    cons: '−15 % Bautempo · +10 % Nahrungsbedarf',
    cultureAffinity: { cooperation: 20, science: 15 },
    enactThought: 'Lieder, Tänze und Gemälde füllen unsere Straßen — welch ein Zeitalter!',
    revokeThought: 'Die Muse schweigt — Feste werden seltener.',
    revokeDevotionDelta: -4,
    modifiers: { happinessBonus: 12, heroChanceMult: 2, buildSpeedMult: 0.85, foodDrainMult: 1.1 },
  },
  {
    id: 'vigilance',
    label: 'Fügung der Wehrhaftigkeit',
    icon: '⚔️',
    minEpoch: 2,
    cost: 26,
    upkeepPerYear: 2.2,
    revokeCost: 5,
    summary: 'Wachen, Mauern & Waffen — Sicherheit vor allem anderen.',
    pros: 'Stärkere Wachen · +35 % Kampf-/Eroberungschance · +15 Sicherheit',
    cons: '−6 Diplomatie/J. · −10 % Forschung',
    cultureAffinity: { cooperation: -40 },
    enactThought: 'Unsere Wachen stehen bereit — kein Feind wird uns überraschen!',
    revokeThought: 'Die Wachen legen ihre Waffen nieder — die Nachbarn atmen auf.',
    revokeDevotionDelta: 2,
    modifiers: { combatStrengthMult: 1.35, securityBonus: 15, diplomacyRateBonus: -6, researchMult: 0.9 },
  },
  {
    id: 'clean_energy',
    label: 'Fügung der Sauberen Energie',
    icon: '☀️',
    minEpoch: 4,
    cost: 34,
    upkeepPerYear: 2.8,
    revokeCost: 6,
    summary: 'Sonne, Wind & Wasserstoff statt Kohle & Rauch.',
    pros: '−50 % CO₂-Ausstoß · +40 % Solar- & Wasserstoff-Ertrag',
    cons: '−20 % Fabrik-/Kohle-Tempo',
    cultureAffinity: { ecology: 50 },
    enactThought: 'Der Himmel wird klarer — saubere Energie treibt unsere Städte an!',
    revokeThought: 'Die Schlote rauchen wieder — die Saubere-Energie-Fügung ist beendet.',
    revokeDevotionDelta: -3,
    modifiers: { co2Mult: 0.5, cleanEnergyMult: 1.4, industryMult: 0.8 },
  },
  {
    id: 'progress',
    label: 'Fügung des Fortschritts um jeden Preis',
    icon: '🔥',
    minEpoch: 3,
    cost: 32,
    upkeepPerYear: 2.8,
    revokeCost: 6,
    summary: 'Forschung & Industrie ohne Rücksicht auf Verluste.',
    pros: '+45 % Forschung · +35 % Industrie-Produktion',
    cons: '2× CO₂-Ausstoß · −10 Zufriedenheit',
    cultureAffinity: { science: 35, ecology: -45 },
    enactThought: 'Schneller, höher, weiter — nichts hält unseren Fortschritt auf!',
    revokeThought: 'Der rücksichtslose Fortschritt endet — die Menschen atmen durch.',
    revokeDevotionDelta: 5,
    modifiers: { researchMult: 1.45, industryMult: 1.35, co2Mult: 2, happinessBonus: -10 },
  },
  {
    id: 'starbound',
    label: 'Fügung der Sternensehnsucht',
    icon: '🚀',
    minEpoch: 5,
    cost: 38,
    upkeepPerYear: 3.4,
    revokeCost: 6,
    summary: 'Der Blick zu den Sternen — Raumfahrt hat Vorrang.',
    pros: '+50 % Raumfahrt-, Kolonie- & Observatoriums-Fortschritt',
    cons: '−10 % Heimat-Zufriedenheit · +15 % Verbrauch',
    cultureAffinity: { science: 45 },
    enactThought: 'Die Sterne rufen uns — bald betreten wir fremde Welten!',
    revokeThought: 'Die Raumfahrt verliert an Vorrang — die Heimat steht wieder im Mittelpunkt.',
    revokeDevotionDelta: -3,
    modifiers: { spaceProgressMult: 1.5, happinessBonus: -6, foodDrainMult: 1.15 },
  },
];

export const DECREE_BY_ID = new Map<DecreeId, DecreeMeta>(DECREE_CATALOG.map((d) => [d.id, d]));

export const DEFAULT_DECREE_MODIFIERS: DecreeModifiers = {
  birthRateMult: 1,
  foodYieldMult: 1,
  foodDrainMult: 1,
  workSpeedMult: 1,
  researchMult: 1,
  happinessBonus: 0,
  diplomacyRateBonus: 0,
  tradeChanceBonus: 0,
  tradePointsMult: 1,
  forestRegrowBonus: 1,
  expansionBonus: 1,
  thirstDrainMult: 1,
  breedingYieldMult: 1,
  healthBonus: 0,
  maxAgeBonus: 0,
  plagueDamageMult: 1,
  buildSpeedMult: 1,
  buildCostMult: 1,
  spoilageMult: 1,
  masteryXpMult: 1,
  cardDiscoveryMult: 1,
  devotionPerYearBonus: 0,
  heroChanceMult: 1,
  combatStrengthMult: 1,
  securityBonus: 0,
  co2Mult: 1,
  cleanEnergyMult: 1,
  spaceProgressMult: 1,
  industryMult: 1,
};

/** Modifiers that stack additively; every other modifier multiplies. */
const ADDITIVE_MODIFIERS = new Set<keyof DecreeModifiers>([
  'happinessBonus',
  'diplomacyRateBonus',
  'tradeChanceBonus',
  'healthBonus',
  'maxAgeBonus',
  'devotionPerYearBonus',
  'securityBonus',
]);

/** Computes combined decree modifiers active for a given civilization (global + civ-specific). */
export function getDecreeModifiersForCiv(activeDecrees: ActiveDecree[], civId: number): DecreeModifiers {
  const mods: DecreeModifiers = { ...DEFAULT_DECREE_MODIFIERS };
  const seen = new Set<DecreeId>();

  for (const active of activeDecrees) {
    if (active.civId !== null && active.civId !== civId) continue;
    if (seen.has(active.id)) continue;
    seen.add(active.id);
    const meta = DECREE_BY_ID.get(active.id);
    if (!meta) continue;
    for (const key of Object.keys(meta.modifiers) as (keyof DecreeModifiers)[]) {
      const v = meta.modifiers[key];
      if (v === undefined) continue;
      if (ADDITIVE_MODIFIERS.has(key)) mods[key] += v;
      else mods[key] *= v;
    }
  }
  return mods;
}

/** Ongoing ⚡/year upkeep of one active decree (global decrees cost ×1.25). */
export function getDecreeUpkeepPerYear(active: ActiveDecree): number {
  const meta = DECREE_BY_ID.get(active.id);
  if (!meta) return 0;
  return meta.upkeepPerYear * (active.civId === null ? GLOBAL_DECREE_UPKEEP_MULT : 1);
}

export function getTotalDecreeUpkeepPerYear(activeDecrees: ActiveDecree[]): number {
  return activeDecrees.reduce((sum, d) => sum + getDecreeUpkeepPerYear(d), 0);
}

/** Highest epoch reached by any civilization (gates which decrees can be offered). */
export function getMaxCivEpoch(state: WorldState): number {
  return state.civilizations.reduce((max, c) => Math.max(max, c.epoch), 1);
}

/**
 * Fills ONE empty offer slot with a random eligible decree (minEpoch reached, not active, not already offered).
 * Prefers `preferredSlot` if it is empty and avoids `avoidId` when alternatives exist.
 * Never lets active + offered exceed MAX_OFFERED_DECREES. Returns the new decree or null.
 */
export function refillDecreeOffer(
  state: WorldState,
  rng: SeededRng,
  preferredSlot?: number,
  avoidId?: DecreeId,
): DecreeId | null {
  const offers = state.offeredDecreeIds;
  const filled = offers.filter((id) => id !== null).length;
  if (filled >= MAX_OFFERED_DECREES - state.activeDecrees.length) return null;
  const slot =
    preferredSlot !== undefined && offers[preferredSlot] === null ? preferredSlot : offers.indexOf(null);
  if (slot === -1) return null;

  const maxEpoch = getMaxCivEpoch(state);
  const taken = new Set<DecreeId>([
    ...state.activeDecrees.map((d) => d.id),
    ...offers.filter((id): id is DecreeId => id !== null),
  ]);
  let pool = DECREE_CATALOG.filter((d) => d.minEpoch <= maxEpoch && !taken.has(d.id));
  if (pool.length > 1 && avoidId) pool = pool.filter((d) => d.id !== avoidId);
  if (pool.length === 0) return null;
  const picked = rng.pick(pool).id;
  offers[slot] = picked;
  return picked;
}

/** Normalizes the offer pool to exactly 5 slots and fills every free slot (world init & save migration). */
export function fillDecreeOffers(state: WorldState, rng: SeededRng): void {
  const offers: (DecreeId | null)[] = (state.offeredDecreeIds ?? []).slice(0, MAX_OFFERED_DECREES);
  while (offers.length < MAX_OFFERED_DECREES) offers.push(null);
  state.offeredDecreeIds = offers;
  while (refillDecreeOffer(state, rng) !== null) {
    // keep filling until the pool is full or no eligible decree is left
  }
}

/** Evaluates how well a decree fits a civilization's CultureAxes (-6..+8 devotion impact). */
export function evaluateDecreeCultureFit(civ: Civilization, decree: DecreeMeta): number {
  let score = 0;
  for (const key of Object.keys(decree.cultureAffinity) as (keyof CultureAxes)[]) {
    const target = decree.cultureAffinity[key] ?? 0;
    const actual = civ.culture[key];
    score += (target * actual) / 450;
  }
  return Math.max(-6, Math.min(8, Math.round(score + 2)));
}
