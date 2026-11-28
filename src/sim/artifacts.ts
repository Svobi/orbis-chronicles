import { ArtifactId, Citizen, Civilization, MemoryEntry, Settlement, WorldActionId, WorldArtifact, WorldState } from './types';

function pushMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 14): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

export type ArtifactEpoch = 1 | 2 | 3 | 4 | 5 | 6;

/** Strictly enforced cap: at most 3 unique artifacts may be deployed per epoch (1..6). */
export const MAX_ARTIFACTS_PER_EPOCH = 3;

export const ARTIFACT_EPOCH_LABELS: Record<ArtifactEpoch, string> = {
  1: 'Urzeit',
  2: 'Agrarzeit',
  3: 'Antike & Städte',
  4: 'Industriezeit',
  5: 'Moderne',
  6: 'Raumfahrt & Mond',
};

export interface ArtifactEffectBonus {
  foodYieldMult: number;
  workSpeedMult: number;
  researchMult: number;
  intelligenceBonus: number;
  happinessBonus: number;
  maxAgeBonus: number;
  buildCostMult: number;
  worldPointsMult: number;
  worldPointsPerYear: number;
  diplomacyBonus: number;
  moveSpeedMult: number;
  combatBonus: number;
  co2Reduction: number;
  spaceProgressMult: number;
}

export type ArtifactBonus = ArtifactEffectBonus;

export type LegacyArtifactActionId =
  | 'place_artifact_seed'
  | 'place_artifact_silence'
  | 'place_artifact_compass'
  | 'place_artifact_archive'
  | 'place_artifact_harmony'
  | 'place_artifact_forge'
  | 'place_artifact_prism';

export interface ArtifactMeta {
  id: ArtifactId;
  epoch: ArtifactEpoch;
  /** Optional legacy placement action ID (preserved for the original 7 artifacts & tests). */
  actionId?: LegacyArtifactActionId;
  label: string;
  icon: string;
  colorHex: string;
  cost: number;
  requiredIntelligence: number;
  originalSummary: string;
  derivedTechName: string;
  derivedSummary: string;
  originalBonus: Partial<ArtifactEffectBonus>;
  /** Consciously only ~25–35% of the original OP power! */
  derivedBonus: Partial<ArtifactEffectBonus>;
}

/** Exact 1/3 sell payout when dissolving a discovered artifact in the vault. */
export function getArtifactSellValue(meta: ArtifactMeta): number {
  return Math.floor(meta.cost / 3);
}

/** Maps pre-overhaul save IDs cleanly onto their canonical 60-artifact catalog counterparts. */
export const LEGACY_ARTIFACT_ID_MAP: Record<string, ArtifactId> = {
  seed_capsule: 'seed_of_life',
  silence_crystal: 'crown_of_silence',
  eternal_compass: 'compass_of_worlds',
  whispering_archive: 'eternal_archive',
  harmony_resonator: 'lyre_of_harmony',
  starmetal_forge: 'star_forge',
  sun_prism: 'prism_of_dawn',
};

export function normalizeArtifactId(rawId: string): ArtifactId {
  return LEGACY_ARTIFACT_ID_MAP[rawId] ?? (rawId as ArtifactId);
}

/**
 * 60 Unique Physical Epoch Artifacts (10 per Epoch, Epochs 1–6).
 * Every item is a concrete physical tool, wearable, weapon, machine or flagship — never an abstract aura.
 */
export const ARTIFACT_CATALOG: ArtifactMeta[] = [
  // ===================== EPOCHE 1: URZEIT (55–75 ⚡, Int. 28–38) =====================
  {
    id: 'seed_of_life',
    epoch: 1,
    actionId: 'place_artifact_seed',
    label: 'Saat des Lebens',
    icon: '🌱',
    colorHex: '#4ade80',
    cost: 68,
    requiredIntelligence: 28,
    originalSummary: 'Ur-Saatbeutel: +120 % Ernte & heilt umliegende Böden dauerhaft',
    derivedTechName: 'Ur-Saat-Veredelung',
    derivedSummary: '+30 % Ernte (Teil-Nachbau des Originals)',
    originalBonus: { foodYieldMult: 2.2 },
    derivedBonus: { foodYieldMult: 1.3 },
  },
  {
    id: 'flint_of_dawn',
    epoch: 1,
    label: 'Sonnen-Feuerstein',
    icon: '🔥',
    colorHex: '#fb923c',
    cost: 58,
    requiredIntelligence: 30,
    originalSummary: 'Ewiger Glutstein: +16 Moral, +30 % Ernte & Wärme gegen harte Winter',
    derivedTechName: 'Glutbewahrung',
    derivedSummary: '+5 Moral & +10 % Nahrungsverwertung',
    originalBonus: { happinessBonus: 16, foodYieldMult: 1.3, workSpeedMult: 1.15 },
    derivedBonus: { happinessBonus: 5, foodYieldMult: 1.1 },
  },
  {
    id: 'boots_of_swiftness',
    epoch: 1,
    label: 'Schuhe des Flotten',
    icon: '👢',
    colorHex: '#38bdf8',
    cost: 62,
    requiredIntelligence: 30,
    originalSummary: 'Legendäre Lederschuhe: +85 % Marsch- & Transporttempo im ganzen Volk',
    derivedTechName: 'Gegerbte Laufsohlen',
    derivedSummary: '+22 % Marsch- & Transporttempo',
    originalBonus: { moveSpeedMult: 1.85 },
    derivedBonus: { moveSpeedMult: 1.22 },
  },
  {
    id: 'healing_staff',
    epoch: 1,
    label: 'Heilstab der Urväter',
    icon: '🪄',
    colorHex: '#34d399',
    cost: 66,
    requiredIntelligence: 32,
    originalSummary: 'Geschnitzter Heilstab: +22 J. Lebenserwartung, Seuchenschutz & +12 Moral',
    derivedTechName: 'Ahnen-Heilkunde',
    derivedSummary: '+7 J. Lebenserwartung & +4 Moral',
    originalBonus: { maxAgeBonus: 22, happinessBonus: 12 },
    derivedBonus: { maxAgeBonus: 7, happinessBonus: 4 },
  },
  {
    id: 'hammer_of_brutality',
    epoch: 1,
    label: 'Hammer der Brutalität',
    icon: '🔨',
    colorHex: '#f87171',
    cost: 72,
    requiredIntelligence: 34,
    originalSummary: 'Schwerer Kriegshammer: +26 Kampfkraft & +20 % Arbeitstempo, aber −8 Diplomatie',
    derivedTechName: 'Kriegshammer-Schmiede',
    derivedSummary: '+8 Kampfkraft (−2 Diplomatie)',
    originalBonus: { combatBonus: 26, workSpeedMult: 1.2, diplomacyBonus: -8 },
    derivedBonus: { combatBonus: 8, diplomacyBonus: -2 },
  },
  {
    id: 'mammoth_cloak',
    epoch: 1,
    label: 'Fellmantel des Mammuts',
    icon: '🧥',
    colorHex: '#d97706',
    cost: 55,
    requiredIntelligence: 28,
    originalSummary: 'Urzeit-Pelzmantel: +16 J. Lebenserwartung & +14 Moral in kalten Wintern',
    derivedTechName: 'Gefütterte Wintermäntel',
    derivedSummary: '+5 J. Lebenserwartung & +5 Moral',
    originalBonus: { maxAgeBonus: 16, happinessBonus: 14 },
    derivedBonus: { maxAgeBonus: 5, happinessBonus: 5 },
  },
  {
    id: 'ancestral_net',
    epoch: 1,
    label: 'Netz des Überflusses',
    icon: '🕸️',
    colorHex: '#2dd4bf',
    cost: 60,
    requiredIntelligence: 30,
    originalSummary: 'Feines Knüpfnetz: +80 % Fisch- & Jagdertrag & +15 % Sammeltempo',
    derivedTechName: 'Knoten-Fangnetze',
    derivedSummary: '+22 % Fisch- & Jagdertrag',
    originalBonus: { foodYieldMult: 1.8, workSpeedMult: 1.15 },
    derivedBonus: { foodYieldMult: 1.22 },
  },
  {
    id: 'bone_saw',
    epoch: 1,
    label: 'Knochensäge der Meister',
    icon: '🪚',
    colorHex: '#f59e0b',
    cost: 64,
    requiredIntelligence: 34,
    originalSummary: 'Gezahnte Knochensäge: +45 % Holz- & Bautempo, −25 % Baukosten',
    derivedTechName: 'Gezahnte Handsägen',
    derivedSummary: '+15 % Bautempo & −8 % Baukosten',
    originalBonus: { workSpeedMult: 1.45, buildCostMult: 0.75 },
    derivedBonus: { workSpeedMult: 1.15, buildCostMult: 0.92 },
  },
  {
    id: 'amber_flask',
    epoch: 1,
    label: 'Bernstein-Krug',
    icon: '🍯',
    colorHex: '#fbbf24',
    cost: 56,
    requiredIntelligence: 32,
    originalSummary: 'Versiegelter Krug: +45 % Vorratsertrag, +10 J. Alter & +2 ⚡/Jahr',
    derivedTechName: 'Harz-Versiegelung',
    derivedSummary: '+14 % Vorratsertrag & +3 J. Alter',
    originalBonus: { foodYieldMult: 1.45, maxAgeBonus: 10, worldPointsPerYear: 2 },
    derivedBonus: { foodYieldMult: 1.14, maxAgeBonus: 3 },
  },
  {
    id: 'obsidian_spear',
    epoch: 1,
    label: 'Obsidian-Speer',
    icon: '🗡️',
    colorHex: '#a78bfa',
    cost: 75,
    requiredIntelligence: 38,
    originalSummary: 'Messerscharfer Speer: +18 Kampfkraft & +45 % Jagd-Ertrag',
    derivedTechName: 'Obsidian-Klingen',
    derivedSummary: '+6 Kampfkraft & +15 % Jagd-Ertrag',
    originalBonus: { combatBonus: 18, foodYieldMult: 1.45 },
    derivedBonus: { combatBonus: 6, foodYieldMult: 1.15 },
  },

  // ===================== EPOCHE 2: AGRARZEIT (80–105 ⚡, Int. 40–50) =====================
  {
    id: 'crown_of_silence',
    epoch: 2,
    actionId: 'place_artifact_silence',
    label: 'Krone der Stille',
    icon: '👑',
    colorHex: '#67e8f9',
    cost: 96,
    requiredIntelligence: 44,
    originalSummary: 'Goldreif der Ruhe: +30 J. Lebenserwartung, +24 Zufriedenheit & Seuchenschutz',
    derivedTechName: 'Heil- & Ruhelehre',
    derivedSummary: '+9 J. Lebenserwartung & +7 Zufriedenheit',
    originalBonus: { maxAgeBonus: 30, happinessBonus: 24 },
    derivedBonus: { maxAgeBonus: 9, happinessBonus: 7 },
  },
  {
    id: 'compass_of_worlds',
    epoch: 2,
    actionId: 'place_artifact_compass',
    label: 'Kompass der Welten',
    icon: '🧭',
    colorHex: '#38bdf8',
    cost: 92,
    requiredIntelligence: 42,
    originalSummary: 'Messing-Kompass: +95 % Marsch- & Erkundungstempo & +20 % Forschung',
    derivedTechName: 'Kartografie & Kompass',
    derivedSummary: '+25 % Marsch- & Handelstempo',
    originalBonus: { moveSpeedMult: 1.95, researchMult: 1.2 },
    derivedBonus: { moveSpeedMult: 1.25 },
  },
  {
    id: 'super_pickaxe',
    epoch: 2,
    label: 'Super-Spitzhacke',
    icon: '⛏️',
    colorHex: '#f97316',
    cost: 102,
    requiredIntelligence: 46,
    originalSummary: 'Unzerbrechliche Erz-Hacke: +75 % Bergbau- & Arbeitstempo, −35 % Baukosten',
    derivedTechName: 'Gehärtete Gruben-Hacken',
    derivedSummary: '+22 % Bergbau- & Arbeitstempo, −10 % Baukosten',
    originalBonus: { workSpeedMult: 1.75, buildCostMult: 0.65 },
    derivedBonus: { workSpeedMult: 1.22, buildCostMult: 0.9 },
  },
  {
    id: 'golden_plow',
    epoch: 2,
    label: 'Goldener Pflug',
    icon: '🌾',
    colorHex: '#facc15',
    cost: 98,
    requiredIntelligence: 44,
    originalSummary: 'Legendärer Ackerpflug: +110 % Feldertrag & +15 % Arbeitstempo',
    derivedTechName: 'Tiefschar-Pflug',
    derivedSummary: '+30 % Feldertrag',
    originalBonus: { foodYieldMult: 2.1, workSpeedMult: 1.15 },
    derivedBonus: { foodYieldMult: 1.3 },
  },
  {
    id: 'salt_amphora',
    epoch: 2,
    label: 'Amphore des Ewigen Salzes',
    icon: '🏺',
    colorHex: '#e2e8f0',
    cost: 84,
    requiredIntelligence: 40,
    originalSummary: 'Kristall-Amphore: +65 % Vorratsertrag & +14 Zufriedenheit (schützt vor Verderb)',
    derivedTechName: 'Pökel-Amphoren',
    derivedSummary: '+20 % Vorratsertrag & +4 Zufriedenheit',
    originalBonus: { foodYieldMult: 1.65, happinessBonus: 14 },
    derivedBonus: { foodYieldMult: 1.2, happinessBonus: 4 },
  },
  {
    id: 'shepherd_crook',
    epoch: 2,
    label: 'Goldener Hirtenstab',
    icon: '🐑',
    colorHex: '#a3e635',
    cost: 88,
    requiredIntelligence: 42,
    originalSummary: 'Geweihter Hirtenstab: +90 % Weide- & Tierzucht-Ertrag & +10 Moral',
    derivedTechName: 'Zuchtwahl-Lehre',
    derivedSummary: '+26 % Weide- & Tierertrag',
    originalBonus: { foodYieldMult: 1.9, happinessBonus: 10 },
    derivedBonus: { foodYieldMult: 1.26 },
  },
  {
    id: 'nordic_loom',
    epoch: 2,
    label: 'Webstuhl der Nordwinde',
    icon: '🧵',
    colorHex: '#60a5fa',
    cost: 82,
    requiredIntelligence: 40,
    originalSummary: 'Feiner Webstuhl: +50 % Werk- & Kleidungsproduktion & +14 Moral',
    derivedTechName: 'Trittwebstuhl',
    derivedSummary: '+16 % Werkproduktion & +5 Moral',
    originalBonus: { workSpeedMult: 1.5, happinessBonus: 14 },
    derivedBonus: { workSpeedMult: 1.16, happinessBonus: 5 },
  },
  {
    id: 'herbal_chalice',
    epoch: 2,
    label: 'Kräuterkelch',
    icon: '🧪',
    colorHex: '#10b981',
    cost: 90,
    requiredIntelligence: 46,
    originalSummary: 'Alchemie-Kelch: +25 J. Lebenserwartung, Seuchenabwehr & +25 % Forschung',
    derivedTechName: 'Kräuter-Tinkturen',
    derivedSummary: '+8 J. Lebenserwartung & +8 % Forschung',
    originalBonus: { maxAgeBonus: 25, researchMult: 1.25 },
    derivedBonus: { maxAgeBonus: 8, researchMult: 1.08 },
  },
  {
    id: 'merchant_cart',
    epoch: 2,
    label: 'Karren der Karawanen',
    icon: '🛞',
    colorHex: '#fbbf24',
    cost: 94,
    requiredIntelligence: 48,
    originalSummary: 'Speichen-Karren: +70 % Handelstempo, +8 Diplomatie & +4 ⚡/Jahr',
    derivedTechName: 'Achsen-Handelswagen',
    derivedSummary: '+20 % Handelstempo & +3 Diplomatie',
    originalBonus: { moveSpeedMult: 1.7, diplomacyBonus: 8, worldPointsPerYear: 4 },
    derivedBonus: { moveSpeedMult: 1.2, diplomacyBonus: 3 },
  },
  {
    id: 'bronze_sundial',
    epoch: 2,
    label: 'Bronze-Sonnenuhr',
    icon: '☀️',
    colorHex: '#f5b942',
    cost: 105,
    requiredIntelligence: 50,
    originalSummary: 'Präzisions-Sonnenuhr: +55 % Forschung, +30 % Arbeitstempo & +10 Intelligenz',
    derivedTechName: 'Sonnen-Zeitrechnung',
    derivedSummary: '+18 % Forschung & +10 % Arbeitstempo',
    originalBonus: { researchMult: 1.55, workSpeedMult: 1.3, intelligenceBonus: 10 },
    derivedBonus: { researchMult: 1.18, workSpeedMult: 1.1 },
  },

  // ===================== EPOCHE 3: ANTIKE & STÄDTE (110–140 ⚡, Int. 52–64) =====================
  {
    id: 'eternal_archive',
    epoch: 3,
    actionId: 'place_artifact_archive',
    label: 'Ewiges Archiv',
    icon: '📚',
    colorHex: '#c084fc',
    cost: 135,
    requiredIntelligence: 58,
    originalSummary: 'Goldene Schriftrollen-Truhe: +125 % Forschung & +22 Volks-Intelligenz',
    derivedTechName: 'Methodische Bibliothek',
    derivedSummary: '+35 % Forschung & +7 Intelligenz',
    originalBonus: { researchMult: 2.25, intelligenceBonus: 22 },
    derivedBonus: { researchMult: 1.35, intelligenceBonus: 7 },
  },
  {
    id: 'titans_anvil',
    epoch: 3,
    label: 'Amboss der Titanen',
    icon: '⚒️',
    colorHex: '#f97316',
    cost: 140,
    requiredIntelligence: 62,
    originalSummary: 'Legendärer Schmiede-Amboss: +85 % Schmiede- & Werktempo, −45 % Baukosten & +12 Kampf',
    derivedTechName: 'Gussstahl-Amboss',
    derivedSummary: '+25 % Arbeitstempo & −15 % Baukosten',
    originalBonus: { workSpeedMult: 1.85, buildCostMult: 0.55, combatBonus: 12 },
    derivedBonus: { workSpeedMult: 1.25, buildCostMult: 0.85 },
  },
  {
    id: 'phalanx_blade',
    epoch: 3,
    label: 'Stahlklinge der Phalanx',
    icon: '⚔️',
    colorHex: '#ef4444',
    cost: 126,
    requiredIntelligence: 56,
    originalSummary: 'Legendäres Schwert: +30 Kampfkraft & +12 Moral für Grenzschutz',
    derivedTechName: 'Phalanx-Schmiedekunst',
    derivedSummary: '+10 Kampfkraft & +4 Moral',
    originalBonus: { combatBonus: 30, happinessBonus: 12 },
    derivedBonus: { combatBonus: 10, happinessBonus: 4 },
  },
  {
    id: 'aqueduct_seal',
    epoch: 3,
    label: 'Ventil des Großen Aquädukts',
    icon: '💧',
    colorHex: '#38bdf8',
    cost: 122,
    requiredIntelligence: 54,
    originalSummary: 'Wassermeister-Gerät: +80 % Bewässerungsertrag, +16 J. Alter & +14 Moral',
    derivedTechName: 'Stein-Aquädukte',
    derivedSummary: '+24 % Ertrag & +5 J. Alter',
    originalBonus: { foodYieldMult: 1.8, maxAgeBonus: 16, happinessBonus: 14 },
    derivedBonus: { foodYieldMult: 1.24, maxAgeBonus: 5 },
  },
  {
    id: 'archimedes_mirror',
    epoch: 3,
    label: 'Spiegel des Archimedes',
    icon: '🪞',
    colorHex: '#67d4f1',
    cost: 132,
    requiredIntelligence: 64,
    originalSummary: 'Brennspiegel-Optik: +75 % Forschung, +35 % Werkstätten & +14 Kampfkraft',
    derivedTechName: 'Hohlspiegel-Optik',
    derivedSummary: '+22 % Forschung & +12 % Arbeitstempo',
    originalBonus: { researchMult: 1.75, workSpeedMult: 1.35, combatBonus: 14 },
    derivedBonus: { researchMult: 1.22, workSpeedMult: 1.12 },
  },
  {
    id: 'market_scales',
    epoch: 3,
    label: 'Goldwaage des Weltmarkts',
    icon: '⚖️',
    colorHex: '#fbbf24',
    cost: 128,
    requiredIntelligence: 58,
    originalSummary: 'Eichwaage aus Gold: +10 ⚡/Jahr, 1.35× Weltpunkte & +10 Diplomatie',
    derivedTechName: 'Genormte Handelsgewichte',
    derivedSummary: '+3 ⚡/Jahr & +4 Diplomatie',
    originalBonus: { worldPointsPerYear: 10, worldPointsMult: 1.35, diplomacyBonus: 10 },
    derivedBonus: { worldPointsPerYear: 3, diplomacyBonus: 4 },
  },
  {
    id: 'architect_compass',
    epoch: 3,
    label: 'Zirkel des Baumeisters',
    icon: '📐',
    colorHex: '#60a5fa',
    cost: 120,
    requiredIntelligence: 56,
    originalSummary: 'Messing-Zirkel: −55 % Baukosten & +50 % Städte- & Wunderbau',
    derivedTechName: 'Geometrie-Baupläne',
    derivedSummary: '−18 % Baukosten & +16 % Bautempo',
    originalBonus: { buildCostMult: 0.45, workSpeedMult: 1.5 },
    derivedBonus: { buildCostMult: 0.82, workSpeedMult: 1.16 },
  },
  {
    id: 'porcelain_lantern',
    epoch: 3,
    label: 'Porzellan-Laterne',
    icon: '🏮',
    colorHex: '#fb7185',
    cost: 110,
    requiredIntelligence: 52,
    originalSummary: 'Strahlende Prunk-Laterne: +24 Moral, +5 ⚡/Jahr & +15 % Forschung',
    derivedTechName: 'Feinporzellan-Lampen',
    derivedSummary: '+8 Moral & +2 ⚡/Jahr',
    originalBonus: { happinessBonus: 24, worldPointsPerYear: 5, researchMult: 1.15 },
    derivedBonus: { happinessBonus: 8, worldPointsPerYear: 2 },
  },
  {
    id: 'oath_ring',
    epoch: 3,
    label: 'Siegelring der Bündnisse',
    icon: '💍',
    colorHex: '#f5b942',
    cost: 116,
    requiredIntelligence: 54,
    originalSummary: 'Königlicher Siegelring: +18 Diplomatie, +16 Moral & +6 ⚡/Jahr',
    derivedTechName: 'Gesandten-Siegel',
    derivedSummary: '+6 Diplomatie & +5 Moral',
    originalBonus: { diplomacyBonus: 18, happinessBonus: 16, worldPointsPerYear: 6 },
    derivedBonus: { diplomacyBonus: 6, happinessBonus: 5 },
  },
  {
    id: 'war_chariot',
    epoch: 3,
    label: 'Streitwagen des Sonnenkönigs',
    icon: '🐎',
    colorHex: '#f43f5e',
    cost: 138,
    requiredIntelligence: 60,
    originalSummary: 'Vergoldeter Streitwagen: +75 % Marschtempo & +26 Kampfkraft',
    derivedTechName: 'Leichtbau-Speichenräder',
    derivedSummary: '+22 % Marschtempo & +9 Kampfkraft',
    originalBonus: { moveSpeedMult: 1.75, combatBonus: 26 },
    derivedBonus: { moveSpeedMult: 1.22, combatBonus: 9 },
  },

  // ===================== EPOCHE 4: INDUSTRIEZEIT (145–185 ⚡, Int. 65–76) =====================
  {
    id: 'lyre_of_harmony',
    epoch: 4,
    actionId: 'place_artifact_harmony',
    label: 'Harfe der Harmonie',
    icon: '🎻',
    colorHex: '#fbbf24',
    cost: 162,
    requiredIntelligence: 68,
    originalSummary: 'Prunk-Instrument: +32 Moral, +14 Diplomatie & 1.8× Weltpunkte-Resonanz',
    derivedTechName: 'Konzert- & Friedenskodex',
    derivedSummary: '+10 Moral, +5 Diplomatie & 1.18× Weltpunkte',
    originalBonus: { happinessBonus: 32, diplomacyBonus: 14, worldPointsMult: 1.8 },
    derivedBonus: { happinessBonus: 10, diplomacyBonus: 5, worldPointsMult: 1.18 },
  },
  {
    id: 'steam_turbine',
    epoch: 4,
    label: 'Ewige Dampf-Turbine',
    icon: '⚙️',
    colorHex: '#94a3b8',
    cost: 180,
    requiredIntelligence: 74,
    originalSummary: 'Hochdruck-Turbine: +110 % Fabrik- & Arbeitstempo & −35 % Baukosten',
    derivedTechName: 'Verbund-Dampfturbine',
    derivedSummary: '+32 % Arbeitstempo & −12 % Baukosten',
    originalBonus: { workSpeedMult: 2.1, buildCostMult: 0.65 },
    derivedBonus: { workSpeedMult: 1.32, buildCostMult: 0.88 },
  },
  {
    id: 'crystal_dynamo',
    epoch: 4,
    label: 'Kristall-Dynamo',
    icon: '⚡',
    colorHex: '#67d4f1',
    cost: 185,
    requiredIntelligence: 76,
    originalSummary: 'Sauberer Generator: +16 ⚡/Jahr, +50 % Werktempo & −8 CO₂/Jahr',
    derivedTechName: 'Kupferspulen-Dynamo',
    derivedSummary: '+5 ⚡/Jahr & +16 % Werktempo',
    originalBonus: { worldPointsPerYear: 16, workSpeedMult: 1.5, co2Reduction: 8 },
    derivedBonus: { worldPointsPerYear: 5, workSpeedMult: 1.16, co2Reduction: 2 },
  },
  {
    id: 'bessemer_crucible',
    epoch: 4,
    label: 'Bessemer-Schmelztiegel',
    icon: '🔥',
    colorHex: '#fb923c',
    cost: 172,
    requiredIntelligence: 72,
    originalSummary: 'Verlustfreier Tiegel: +75 % Metall- & Werktempo, −45 % Baukosten & +16 Kampf',
    derivedTechName: 'Windfrisch-Stahlverfahren',
    derivedSummary: '+24 % Werktempo & −14 % Baukosten',
    originalBonus: { workSpeedMult: 1.75, buildCostMult: 0.55, combatBonus: 16 },
    derivedBonus: { workSpeedMult: 1.24, buildCostMult: 0.86 },
  },
  {
    id: 'precision_chronometer',
    epoch: 4,
    label: 'Chronometer der Präzision',
    icon: '⏱️',
    colorHex: '#38bdf8',
    cost: 168,
    requiredIntelligence: 74,
    originalSummary: 'Meister-Uhrwerk: +85 % Forschung, +40 % Effizienz & +14 Intelligenz',
    derivedTechName: 'Takt- & Schichtplanung',
    derivedSummary: '+25 % Forschung & +14 % Effizienz',
    originalBonus: { researchMult: 1.85, workSpeedMult: 1.4, intelligenceBonus: 14 },
    derivedBonus: { researchMult: 1.25, workSpeedMult: 1.14 },
  },
  {
    id: 'telegraph_coil',
    epoch: 4,
    label: 'Telegraphen-Spule',
    icon: '📡',
    colorHex: '#818cf8',
    cost: 156,
    requiredIntelligence: 70,
    originalSummary: 'Kupfer-Signalspule: +16 Diplomatie, +45 % Forschung & +35 % Tempo',
    derivedTechName: 'Kabel-Telegraphie',
    derivedSummary: '+5 Diplomatie & +15 % Forschung',
    originalBonus: { diplomacyBonus: 16, researchMult: 1.45, moveSpeedMult: 1.35 },
    derivedBonus: { diplomacyBonus: 5, researchMult: 1.15 },
  },
  {
    id: 'healing_microscope',
    epoch: 4,
    label: 'Mikroskop der Heilung',
    icon: '🔬',
    colorHex: '#34d399',
    cost: 165,
    requiredIntelligence: 72,
    originalSummary: 'Präzisions-Mikroskop: +30 J. Lebenserwartung, Seuchenschutz & +50 % Forschung',
    derivedTechName: 'Keim- & Hygieneforschung',
    derivedSummary: '+10 J. Lebenserwartung & +16 % Forschung',
    originalBonus: { maxAgeBonus: 30, researchMult: 1.5, happinessBonus: 12 },
    derivedBonus: { maxAgeBonus: 10, researchMult: 1.16 },
  },
  {
    id: 'steel_crane',
    epoch: 4,
    label: 'Stahlkran der Giganten',
    icon: '🏗️',
    colorHex: '#f59e0b',
    cost: 175,
    requiredIntelligence: 70,
    originalSummary: 'Schwerlast-Kran: −60 % Baukosten & +70 % Bau- & Wunder-Tempo',
    derivedTechName: 'Stahlgerüst-Bauweise',
    derivedSummary: '−20 % Baukosten & +22 % Bautempo',
    originalBonus: { buildCostMult: 0.4, workSpeedMult: 1.7 },
    derivedBonus: { buildCostMult: 0.8, workSpeedMult: 1.22 },
  },
  {
    id: 'locomotive_heart',
    epoch: 4,
    label: 'Kessel der Eisernen Lok',
    icon: '🚂',
    colorHex: '#f87171',
    cost: 158,
    requiredIntelligence: 68,
    originalSummary: 'Dampflok-Kessel: +115 % Transport- & Marschtempo & +30 % Ertrag',
    derivedTechName: 'Schienen-Logistik',
    derivedSummary: '+32 % Transporttempo',
    originalBonus: { moveSpeedMult: 2.15, foodYieldMult: 1.3 },
    derivedBonus: { moveSpeedMult: 1.32 },
  },
  {
    id: 'clean_filter',
    epoch: 4,
    label: 'Rauchwäscher-Filter',
    icon: '🌬️',
    colorHex: '#2dd4bf',
    cost: 145,
    requiredIntelligence: 65,
    originalSummary: 'Industrie-Abluftfilter: baut 16 CO₂/Jahr ab & +16 Zufriedenheit',
    derivedTechName: 'Schornstein-Filter',
    derivedSummary: 'Baut 5 CO₂/Jahr ab & +5 Zufriedenheit',
    originalBonus: { co2Reduction: 16, happinessBonus: 16 },
    derivedBonus: { co2Reduction: 5, happinessBonus: 5 },
  },

  // ===================== EPOCHE 5: MODERNE (190–240 ⚡, Int. 78–86) =====================
  {
    id: 'star_forge',
    epoch: 5,
    actionId: 'place_artifact_forge',
    label: 'Sternenschmiede',
    icon: '🛰️',
    colorHex: '#f97316',
    cost: 235,
    requiredIntelligence: 84,
    originalSummary: 'Hightech-Fertigungsanlage: −65 % Baukosten, +80 % Werk- & +55 % Forschungstempo',
    derivedTechName: 'Präzisions-Legierungen',
    derivedSummary: '−20 % Baukosten, +24 % Werk- & +16 % Forschung',
    originalBonus: { buildCostMult: 0.35, workSpeedMult: 1.8, researchMult: 1.55 },
    derivedBonus: { buildCostMult: 0.8, workSpeedMult: 1.24, researchMult: 1.16 },
  },
  {
    id: 'quantum_core',
    epoch: 5,
    label: 'Quanten-Siliziumkern',
    icon: '💻',
    colorHex: '#67d4f1',
    cost: 240,
    requiredIntelligence: 86,
    originalSummary: 'Supraleitender Rechenkern: +160 % Forschung & +28 Intelligenz',
    derivedTechName: 'Mikrochip-Architektur',
    derivedSummary: '+45 % Forschung & +9 Intelligenz',
    originalBonus: { researchMult: 2.6, intelligenceBonus: 28 },
    derivedBonus: { researchMult: 1.45, intelligenceBonus: 9 },
  },
  {
    id: 'solar_matrix',
    epoch: 5,
    label: 'Solarkristall-Platte',
    icon: '☀️',
    colorHex: '#facc15',
    cost: 205,
    requiredIntelligence: 80,
    originalSummary: 'Hocheffizienz-Solarplatte: −20 CO₂/Jahr, +14 ⚡/Jahr & +40 % Arbeitstempo',
    derivedTechName: 'Photovoltaik-Zellen',
    derivedSummary: '−6 CO₂/Jahr & +4 ⚡/Jahr',
    originalBonus: { co2Reduction: 20, worldPointsPerYear: 14, workSpeedMult: 1.4 },
    derivedBonus: { co2Reduction: 6, worldPointsPerYear: 4 },
  },
  {
    id: 'hydrogen_catalyst',
    epoch: 5,
    label: 'Wasserstoff-Katalysator',
    icon: '💧',
    colorHex: '#38bdf8',
    cost: 215,
    requiredIntelligence: 82,
    originalSummary: 'Elektrolyse-Kern: +55 % Raumfahrt-Tempo, −14 CO₂/Jahr & +45 % Produktion',
    derivedTechName: 'Membran-Elektrolyse',
    derivedSummary: '+18 % Raumfahrt-Tempo & −4 CO₂/Jahr',
    originalBonus: { spaceProgressMult: 1.55, co2Reduction: 14, workSpeedMult: 1.45 },
    derivedBonus: { spaceProgressMult: 1.18, co2Reduction: 4 },
  },
  {
    id: 'genome_scanner',
    epoch: 5,
    label: 'Genom-Medizin-Scanner',
    icon: '🧬',
    colorHex: '#34d399',
    cost: 210,
    requiredIntelligence: 82,
    originalSummary: 'Bio-Diagnosegerät: +36 J. Lebenserwartung, Seuchenabwehr & +22 Moral',
    derivedTechName: 'Molekular-Medizin',
    derivedSummary: '+10 J. Lebenserwartung & +7 Moral',
    originalBonus: { maxAgeBonus: 36, happinessBonus: 22 },
    derivedBonus: { maxAgeBonus: 10, happinessBonus: 7 },
  },
  {
    id: 'atmo_scrubber',
    epoch: 5,
    label: 'Atmosphären-Wäscher',
    icon: '🌍',
    colorHex: '#10b981',
    cost: 195,
    requiredIntelligence: 78,
    originalSummary: 'Klima-Reaktor: baut aktiv 30 CO₂/Jahr ab & +20 Zufriedenheit',
    derivedTechName: 'CO₂-Abscheidung',
    derivedSummary: 'Baut 10 CO₂/Jahr ab & +6 Zufriedenheit',
    originalBonus: { co2Reduction: 30, happinessBonus: 20 },
    derivedBonus: { co2Reduction: 10, happinessBonus: 6 },
  },
  {
    id: 'superconductor_coil',
    epoch: 5,
    label: 'Supraleiter-Ring',
    icon: '🧲',
    colorHex: '#a78bfa',
    cost: 225,
    requiredIntelligence: 84,
    originalSummary: 'Verlustfreie Magnetspule: +95 % Fabrik-Effizienz & +45 % Forschung',
    derivedTechName: 'Hochspannungs-Spulen',
    derivedSummary: '+28 % Effizienz & +15 % Forschung',
    originalBonus: { workSpeedMult: 1.95, researchMult: 1.45 },
    derivedBonus: { workSpeedMult: 1.28, researchMult: 1.15 },
  },
  {
    id: 'orbital_sextant',
    epoch: 5,
    label: 'Orbital-Sextant',
    icon: '🔭',
    colorHex: '#60a5fa',
    cost: 190,
    requiredIntelligence: 80,
    originalSummary: 'Astrogations-Instrument: +75 % Raumfahrt- & Scan-Tempo & +55 % Forschung',
    derivedTechName: 'Bahnmechanik-Navigation',
    derivedSummary: '+24 % Raumfahrt-Tempo & +18 % Forschung',
    originalBonus: { spaceProgressMult: 1.75, researchMult: 1.55 },
    derivedBonus: { spaceProgressMult: 1.24, researchMult: 1.18 },
  },
  {
    id: 'nano_fabricator',
    epoch: 5,
    label: 'Nano-Fertiger',
    icon: '🖨️',
    colorHex: '#e879f9',
    cost: 220,
    requiredIntelligence: 84,
    originalSummary: 'Atomarer 3D-Drucker: −55 % Baukosten, +85 % Arbeitstempo & +18 Moral',
    derivedTechName: 'Fein-Fertigungsdruck',
    derivedSummary: '−18 % Baukosten & +25 % Arbeitstempo',
    originalBonus: { buildCostMult: 0.45, workSpeedMult: 1.85, happinessBonus: 18 },
    derivedBonus: { buildCostMult: 0.82, workSpeedMult: 1.25 },
  },
  {
    id: 'fusion_igniter',
    epoch: 5,
    label: 'Fusions-Zündspule',
    icon: '⚛️',
    colorHex: '#f5b942',
    cost: 238,
    requiredIntelligence: 86,
    originalSummary: 'Plasma-Zündspule: +24 ⚡/Jahr, 1.45× Weltpunkte & −16 CO₂/Jahr',
    derivedTechName: 'Magnet-Plasmakammer',
    derivedSummary: '+8 ⚡/Jahr & −5 CO₂/Jahr',
    originalBonus: { worldPointsPerYear: 24, worldPointsMult: 1.45, co2Reduction: 16 },
    derivedBonus: { worldPointsPerYear: 8, co2Reduction: 5 },
  },

  // ===================== EPOCHE 6: RAUMFAHRT & MOND (250–320 ⚡, Int. 86–95) =====================
  {
    id: 'prism_of_dawn',
    epoch: 6,
    actionId: 'place_artifact_prism',
    label: 'Prisma der Morgenröte',
    icon: '💎',
    colorHex: '#e879f9',
    cost: 295,
    requiredIntelligence: 92,
    originalSummary: 'Kosmisches Kristall-Relikt: +26 ⚡/Jahr, +25 Moral, +80 % Forschung & −25 CO₂/Jahr',
    derivedTechName: 'Prismen-Photovoltaik',
    derivedSummary: '+8 ⚡/Jahr, +25 % Forschung & −8 CO₂/Jahr',
    originalBonus: {
      worldPointsPerYear: 26,
      worldPointsMult: 1.5,
      happinessBonus: 25,
      researchMult: 1.8,
      co2Reduction: 25,
    },
    derivedBonus: { worldPointsPerYear: 8, researchMult: 1.25, co2Reduction: 8 },
  },
  {
    id: 'starship_aurora',
    epoch: 6,
    label: 'Sonder-Raumschiff „Aurora“',
    icon: '🚀',
    colorHex: '#67d4f1',
    cost: 320,
    requiredIntelligence: 95,
    originalSummary: 'Einzigartiges Flaggschiff: 2.3× Missions- & Kolonisationstempo & +20 ⚡/Jahr',
    derivedTechName: 'Aurora-Triebwerkspläne',
    derivedSummary: '+40 % Missions- & Kolonisationstempo',
    originalBonus: { spaceProgressMult: 2.3, worldPointsPerYear: 20, researchMult: 1.4 },
    derivedBonus: { spaceProgressMult: 1.4, worldPointsPerYear: 6 },
  },
  {
    id: 'lunar_he3_reactor',
    epoch: 6,
    label: 'Mond-Helium-Reaktor',
    icon: '🌕',
    colorHex: '#fbbf24',
    cost: 305,
    requiredIntelligence: 92,
    originalSummary: 'He-3-Fusionsreaktor: +32 ⚡/Jahr, +70 % Werktempo & −22 CO₂/Jahr',
    derivedTechName: 'Helium-3-Brennkammern',
    derivedSummary: '+10 ⚡/Jahr & +22 % Werktempo',
    originalBonus: { worldPointsPerYear: 32, workSpeedMult: 1.7, co2Reduction: 22 },
    derivedBonus: { worldPointsPerYear: 10, workSpeedMult: 1.22, co2Reduction: 7 },
  },
  {
    id: 'gravity_boots',
    epoch: 6,
    label: 'Gravitations-Stiefel',
    icon: '🥾',
    colorHex: '#38bdf8',
    cost: 260,
    requiredIntelligence: 86,
    originalSummary: 'Antigrav-Stiefel: +130 % Mobilität & +65 % Arbeitstempo auf Planet & Mond',
    derivedTechName: 'Magnet-Haftstiefel',
    derivedSummary: '+38 % Mobilität & +20 % Arbeitstempo',
    originalBonus: { moveSpeedMult: 2.3, workSpeedMult: 1.65, spaceProgressMult: 1.25 },
    derivedBonus: { moveSpeedMult: 1.38, workSpeedMult: 1.2 },
  },
  {
    id: 'deep_space_telescope',
    epoch: 6,
    label: 'Tiefenraum-Teleskop',
    icon: '🔭',
    colorHex: '#818cf8',
    cost: 280,
    requiredIntelligence: 90,
    originalSummary: 'Weltraum-Spiegelteleskop: 2.1× Observatoriums-Scans & +120 % Forschung',
    derivedTechName: 'Interferometrie-Optik',
    derivedSummary: '+38 % Scans & +35 % Forschung',
    originalBonus: { spaceProgressMult: 2.1, researchMult: 2.2, intelligenceBonus: 16 },
    derivedBonus: { spaceProgressMult: 1.38, researchMult: 1.35 },
  },
  {
    id: 'biosphere_core',
    epoch: 6,
    label: 'Biosphären-Kuppelkern',
    icon: '🌿',
    colorHex: '#34d399',
    cost: 275,
    requiredIntelligence: 88,
    originalSummary: 'Autarker Öko-Kern: +120 % Versorgung, +25 J. Alter & −32 CO₂/Jahr',
    derivedTechName: 'Geschlossene Bio-Kuppeln',
    derivedSummary: '+35 % Versorgung & −10 CO₂/Jahr',
    originalBonus: { foodYieldMult: 2.2, maxAgeBonus: 25, co2Reduction: 32, happinessBonus: 22 },
    derivedBonus: { foodYieldMult: 1.35, co2Reduction: 10, happinessBonus: 7 },
  },
  {
    id: 'starmetal_hammer',
    epoch: 6,
    label: 'Sternenmetall-Schmiedehammer',
    icon: '🔨',
    colorHex: '#fb923c',
    cost: 310,
    requiredIntelligence: 94,
    originalSummary: 'Ultimatives Bau-Relikt: +125 % Werk- & Bautempo, −65 % Baukosten & +30 Kampf',
    derivedTechName: 'Sternenmetall-Fertigung',
    derivedSummary: '+35 % Werktempo & −20 % Baukosten',
    originalBonus: { workSpeedMult: 2.25, buildCostMult: 0.35, combatBonus: 30 },
    derivedBonus: { workSpeedMult: 1.35, buildCostMult: 0.8, combatBonus: 10 },
  },
  {
    id: 'ion_drive_relic',
    epoch: 6,
    label: 'Ionen-Antriebsmodul',
    icon: '🛸',
    colorHex: '#22d3ee',
    cost: 290,
    requiredIntelligence: 92,
    originalSummary: 'Xenon-Ionentriebwerk: verdoppelt Fluggeschwindigkeit von Raumfahrt-Missionen (2.0×)',
    derivedTechName: 'Ionentriebwerks-Düsen',
    derivedSummary: '+35 % Raumfahrt-Fluggeschwindigkeit',
    originalBonus: { spaceProgressMult: 2.0, moveSpeedMult: 1.6 },
    derivedBonus: { spaceProgressMult: 1.35, moveSpeedMult: 1.18 },
  },
  {
    id: 'stasis_medpod',
    epoch: 6,
    label: 'Kryo-Heilkapsel',
    icon: '🏥',
    colorHex: '#4ade80',
    cost: 265,
    requiredIntelligence: 88,
    originalSummary: 'Regenerations-Kapsel: +45 J. Lebenserwartung, Seuchenimmunität & +20 Moral',
    derivedTechName: 'Kryo-Regeneration',
    derivedSummary: '+14 J. Lebenserwartung & +6 Moral',
    originalBonus: { maxAgeBonus: 45, happinessBonus: 20 },
    derivedBonus: { maxAgeBonus: 14, happinessBonus: 6 },
  },
  {
    id: 'aether_beacon',
    epoch: 6,
    label: 'Äther-Navigationskristall',
    icon: '✨',
    colorHex: '#f5b942',
    cost: 250,
    requiredIntelligence: 86,
    originalSummary: 'Weltweiter Resonanzkristall: +24 Diplomatie, +26 Moral & +22 ⚡/Jahr',
    derivedTechName: 'Äther-Funknetz',
    derivedSummary: '+8 Diplomatie, +8 Moral & +7 ⚡/Jahr',
    originalBonus: { diplomacyBonus: 24, happinessBonus: 26, worldPointsPerYear: 22, worldPointsMult: 1.35 },
    derivedBonus: { diplomacyBonus: 8, happinessBonus: 8, worldPointsPerYear: 7 },
  },
];

export const ARTIFACT_BY_ID = new Map<ArtifactId, ArtifactMeta>(
  ARTIFACT_CATALOG.map((a) => [a.id, a]),
);

export const ARTIFACT_BY_ACTION = new Map<WorldActionId, ArtifactMeta>(
  ARTIFACT_CATALOG.filter((a): a is ArtifactMeta & { actionId: LegacyArtifactActionId } => Boolean(a.actionId)).map(
    (a) => [a.actionId, a],
  ),
);

export function getArtifactsByEpoch(epoch: ArtifactEpoch): ArtifactMeta[] {
  return ARTIFACT_CATALOG.filter((a) => a.epoch === epoch);
}

export const BASE_ARTIFACT_BONUS: ArtifactEffectBonus = {
  foodYieldMult: 1,
  workSpeedMult: 1,
  researchMult: 1,
  intelligenceBonus: 0,
  happinessBonus: 0,
  maxAgeBonus: 0,
  buildCostMult: 1,
  worldPointsMult: 1,
  worldPointsPerYear: 0,
  diplomacyBonus: 0,
  moveSpeedMult: 1,
  combatBonus: 0,
  co2Reduction: 0,
  spaceProgressMult: 1,
};

function mergeBonus(target: ArtifactEffectBonus, add: Partial<ArtifactEffectBonus>): void {
  if (add.foodYieldMult) target.foodYieldMult *= add.foodYieldMult;
  if (add.workSpeedMult) target.workSpeedMult *= add.workSpeedMult;
  if (add.researchMult) target.researchMult *= add.researchMult;
  if (add.intelligenceBonus) target.intelligenceBonus += add.intelligenceBonus;
  if (add.happinessBonus) target.happinessBonus += add.happinessBonus;
  if (add.maxAgeBonus) target.maxAgeBonus += add.maxAgeBonus;
  if (add.buildCostMult) target.buildCostMult *= add.buildCostMult;
  if (add.worldPointsMult) target.worldPointsMult *= add.worldPointsMult;
  if (add.worldPointsPerYear) target.worldPointsPerYear += add.worldPointsPerYear;
  if (add.diplomacyBonus) target.diplomacyBonus += add.diplomacyBonus;
  if (add.moveSpeedMult) target.moveSpeedMult *= add.moveSpeedMult;
  if (add.combatBonus) target.combatBonus += add.combatBonus;
  if (add.co2Reduction) target.co2Reduction += add.co2Reduction;
  if (add.spaceProgressMult) target.spaceProgressMult *= add.spaceProgressMult;
}

/**
 * Civ-wide artifact bonuses: only researched derived techs ("Nachbau"). An original never empowers the whole civ —
 * its personal powers belong to the citizen who carries it (see getCarrierArtifactBonuses).
 */
export function getArtifactBonusesForCiv(_state: WorldState, civ: Civilization): ArtifactEffectBonus {
  const result: ArtifactEffectBonus = { ...BASE_ARTIFACT_BONUS };
  for (const techId of civ.derivedTechs) {
    const meta = ARTIFACT_BY_ID.get(techId);
    if (meta) mergeBonus(result, meta.derivedBonus);
  }
  return result;
}

/** Original powers a single person can wield; everything else (research, world points, CO₂, …) needs the Nachbau. */
const PERSONAL_BONUS_KEYS = [
  'moveSpeedMult',
  'workSpeedMult',
  'foodYieldMult',
  'combatBonus',
  'maxAgeBonus',
  'happinessBonus',
] as const;

function getPersonalBonus(meta: ArtifactMeta): Partial<ArtifactEffectBonus> {
  const personal: Partial<ArtifactEffectBonus> = {};
  for (const key of PERSONAL_BONUS_KEYS) {
    if (meta.originalBonus[key] !== undefined) personal[key] = meta.originalBonus[key];
  }
  return personal;
}

/** Personal bonuses of every citizen currently carrying an original artifact (citizen id → bonus). */
export function getCarrierArtifactBonuses(state: WorldState): Map<number, ArtifactEffectBonus> {
  const result = new Map<number, ArtifactEffectBonus>();
  for (const art of state.artifacts) {
    if (art.holderKind !== 'citizen' || art.holderCitizenId === null) continue;
    const meta = ARTIFACT_BY_ID.get(art.id);
    if (!meta) continue;
    const bonus = result.get(art.holderCitizenId) ?? { ...BASE_ARTIFACT_BONUS };
    mergeBonus(bonus, getPersonalBonus(meta));
    result.set(art.holderCitizenId, bonus);
  }
  return result;
}

/** Champions in battle: combat bonus of all originals carried by this civ's citizens. */
export function getCarrierCombatBonusForCiv(state: WorldState, civ: Civilization): number {
  return state.artifacts
    .filter((a) => a.holderKind === 'citizen' && a.ownerCivId === civ.id)
    .reduce((sum, a) => sum + (ARTIFACT_BY_ID.get(a.id)?.originalBonus.combatBonus ?? 0), 0);
}

const pct = (mult: number) => `+${Math.round((mult - 1) * 100)} %`;
const PERSONAL_BONUS_LABELS: Record<(typeof PERSONAL_BONUS_KEYS)[number], (v: number) => string> = {
  moveSpeedMult: (v) => `${pct(v)} Lauftempo`,
  workSpeedMult: (v) => `${pct(v)} Arbeitstempo`,
  foodYieldMult: (v) => `${pct(v)} Ernte`,
  combatBonus: (v) => `+${v} Kampfkraft`,
  maxAgeBonus: (v) => `+${v} Lebensjahre`,
  happinessBonus: (v) => `+${v} Moral`,
};

/** Display text of an original's power, generated from its real values: "<Flair> — Träger: +85 % Lauftempo". */
export function getOriginalPowerText(meta: ArtifactMeta): string {
  const flavor = meta.originalSummary.split(':')[0].trim();
  const personal = getPersonalBonus(meta);
  const parts = PERSONAL_BONUS_KEYS.filter((k) => personal[k] !== undefined).map((k) => PERSONAL_BONUS_LABELS[k](personal[k]!));
  return parts.length > 0
    ? `${flavor} — Träger: ${parts.join(', ')}`
    : `${flavor} — kein persönlicher Effekt; wirkt erst als Nachbau fürs ganze Volk`;
}

/** Keeps carried artifact positions synchronized with their live citizen keeper. */
export function syncArtifactPositions(state: WorldState): void {
  const citizenMap = new Map<number, Citizen>(state.citizens.map((c) => [c.id, c]));
  const settlementMap = new Map<number, Settlement>(state.settlements.map((s) => [s.id, s]));

  for (const art of state.artifacts) {
    if (art.holderKind === 'citizen' && art.holderCitizenId !== null) {
      const holder = citizenMap.get(art.holderCitizenId);
      if (holder) {
        art.pos = { ...holder.pos };
        art.tileId = holder.tileId;
        art.ownerCivId = holder.civId;
      } else {
        // Fallback if holder disappeared unexpectedly: drop on last known tile
        art.holderKind = 'dropped';
        art.holderCitizenId = null;
        art.ownerCivId = null;
      }
    } else if (art.holderKind === 'settlement' && art.holderSettlementId !== null) {
      const st = settlementMap.get(art.holderSettlementId);
      if (st) {
        const tile = state.tiles[st.tileId];
        art.tileId = st.tileId;
        art.pos = { ...tile.center };
        art.ownerCivId = st.civId;
      }
    }
  }
}

/** Handles peaceful inheritance when a citizen carrying an artifact dies of old age. */
export function handleArtifactPeacefulInheritance(
  state: WorldState,
  deceased: Citizen,
  civ: Civilization,
  /** Citizens dying in the same tick who must not inherit */
  excludeIds?: Set<number>,
): void {
  const carried = state.artifacts.filter(
    (a) => a.holderKind === 'citizen' && a.holderCitizenId === deceased.id,
  );
  if (carried.length === 0) return;

  // Prefer a living child/dynasty member, then a scholar/guard of the same civ, else drop
  const sameCiv = state.citizens.filter(
    (c) => c.civId === deceased.civId && c.id !== deceased.id && !excludeIds?.has(c.id),
  );
  const heir =
    sameCiv.find((c) => c.dynastyId === deceased.dynastyId) ??
    sameCiv.find((c) => c.role === 'scholar' || c.role === 'guard') ??
    sameCiv[0] ??
    null;

  for (const art of carried) {
    const meta = ARTIFACT_BY_ID.get(art.id);
    if (!meta) continue;
    if (heir) {
      art.holderKind = 'citizen';
      art.holderCitizenId = heir.id;
      art.pos = { ...heir.pos };
      art.tileId = heir.tileId;
      pushMemory(
        art.provenance,
        {
          year: state.year,
          icon: '👑',
          text: `Nach ${deceased.name}s Tod an ${heir.name} (${civ.name}) vererbt.`,
        },
        24,
      );
      pushMemory(heir.memories, {
        year: state.year,
        icon: meta.icon,
        text: `Erbte das einzigartige Artefakt „${meta.label}“ von ${deceased.name}!`,
      });
      heir.thought = `Ich trage nun ${meta.label} — ein kostbares Erbe von ${deceased.name}!`;
    } else {
      art.holderKind = 'dropped';
      art.holderCitizenId = null;
      art.ownerCivId = null;
      art.tileId = deceased.tileId;
      art.pos = { ...deceased.pos };
      pushMemory(
        art.provenance,
        {
          year: state.year,
          icon: '✨',
          text: `Blieb nach dem Tod von ${deceased.name} herrenlos zurück.`,
        },
        24,
      );
    }
  }
}

/** Drops any artifact carried by a citizen killed in a skirmish/raid so the victor or passerby can loot it! */
export function dropArtifactOnCombatDeath(
  state: WorldState,
  victim: Citizen,
  looter: Citizen | null,
  looterCiv: Civilization | null,
): WorldArtifact[] {
  const carried = state.artifacts.filter(
    (a) => a.holderKind === 'citizen' && a.holderCitizenId === victim.id,
  );
  for (const art of carried) {
    const meta = ARTIFACT_BY_ID.get(art.id);
    if (!meta) continue;
    if (looter && looterCiv) {
      art.holderKind = 'citizen';
      art.holderCitizenId = looter.id;
      art.holderSettlementId = null;
      art.ownerCivId = looterCiv.id;
      art.tileId = looter.tileId;
      art.pos = { ...looter.pos };
      pushMemory(
        art.provenance,
        {
          year: state.year,
          icon: '⚔️',
          text: `${victim.name} fiel im Gefecht — gelootet von ${looter.name} (${looterCiv.name})!`,
        },
        24,
      );
      pushMemory(looter.memories, {
        year: state.year,
        icon: '⚔️',
        text: `Erbeutete das einzigartige Artefakt „${meta.label}“ von ${victim.name}!`,
      });
      looter.thought = `Ich habe ${meta.label} im Kampf erbeutet! ${looterCiv.name} wird staunen!`;
    } else {
      art.holderKind = 'dropped';
      art.holderCitizenId = null;
      art.holderSettlementId = null;
      art.ownerCivId = null;
      art.tileId = victim.tileId;
      art.pos = { ...victim.pos };
      pushMemory(
        art.provenance,
        {
          year: state.year,
          icon: '💀',
          text: `${victim.name} fiel — ${meta.label} liegt nun unbewacht auf dem Boden!`,
        },
        24,
      );
    }
  }
  return carried;
}

/** Annual reverse-engineering progress for every owned artifact whose civ meets the intelligence threshold. */
export function stepArtifactResearchYearly(
  state: WorldState,
  researchMultByCiv: Map<number, number>,
  onUnlocked: (art: WorldArtifact, meta: ArtifactMeta, civ: Civilization) => void,
): void {
  for (const art of state.artifacts) {
    if (art.holderKind === 'dropped' || art.ownerCivId === null) continue;
    const civ = state.civilizations.find((c) => c.id === art.ownerCivId);
    const meta = ARTIFACT_BY_ID.get(art.id);
    if (!civ || !meta) continue;
    if (civ.derivedTechs.includes(art.id)) continue;

    // Effective intelligence includes Archive / Quantum Core intelligence bonus!
    const bonuses = getArtifactBonusesForCiv(state, civ);
    const effectiveInt = civ.intelligence + bonuses.intelligenceBonus;
    if (effectiveInt < meta.requiredIntelligence) {
      if (art.holderKind === 'citizen' && art.holderCitizenId !== null) {
        const keeper = state.citizens.find((c) => c.id === art.holderCitizenId);
        if (keeper) {
          keeper.thought = `Ich betrachte ${meta.label} voller Staunen — doch unser Wissen reicht noch nicht (Int. ${Math.round(effectiveInt)}/${meta.requiredIntelligence}).`;
        }
      }
      continue;
    }

    const mult = researchMultByCiv.get(civ.id) ?? 1;
    const scholars = state.citizens.filter((c) => c.civId === civ.id && c.role === 'scholar').length;
    const gain = (14 + scholars * 4 + (effectiveInt - meta.requiredIntelligence) * 0.35) * mult;
    const prev = art.researchByCiv[civ.id] ?? 0;
    const next = Math.min(100, prev + gain);
    art.researchByCiv[civ.id] = Number(next.toFixed(1));

    if (art.holderKind === 'citizen' && art.holderCitizenId !== null) {
      const keeper = state.citizens.find((c) => c.id === art.holderCitizenId);
      if (keeper && next < 100) {
        keeper.thought = `Wir entschlüsseln ${meta.label} (${Math.round(next)} %) — bald können wir einen Teil nachbauen!`;
      }
    }

    if (prev < 100 && next >= 100) {
      civ.derivedTechs.push(art.id);
      pushMemory(
        art.provenance,
        {
          year: state.year,
          icon: '🔬',
          text: `${civ.name} entschlüsselte „${meta.derivedTechName}“ aus ${meta.label} (Teil-Nachbau)!`,
        },
        24,
      );
      onUnlocked(art, meta, civ);
    }
  }
}
