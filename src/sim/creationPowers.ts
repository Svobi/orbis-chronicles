import { DEPOSIT_HARVEST_TABLE, GOOD_BY_ID } from './data/economyCatalog';
import { ResourceType, Tile, WorldActionId, WorldState } from './types';

export type CreationPowerCategory = 'world' | 'landmarks' | 'trials';

export interface CreationPowerDef {
  id: string;
  actionId: WorldActionId;
  category: CreationPowerCategory;
  usageMode: 'place_on_globe' | 'instant';
  targetScope?: 'home' | 'offworld' | 'any';
  label: string;
  icon: string;
  desc: string;
  baseCost: number;
  rewardPoints?: number;
  minEpoch: number;
  cooldownYears?: number;
  scalesWithCivCount?: boolean;
}

export const CREATION_POWERS: CreationPowerDef[] = [
  // Völker & Terraforming ('world')
  {
    id: 'power_refresh_deposit',
    actionId: 'refresh_deposit',
    category: 'world',
    usageMode: 'place_on_globe',
    targetScope: 'any',
    label: 'Quelle / Ader erneuern',
    icon: '🔄',
    desc: 'Füllt eine erschöpfte oder geschrumpfte Erzmine, Quelle, Pflanze oder lebende Herde wieder auf volle Menge auf.',
    baseCost: 22,
    minEpoch: 1,
  },
  {
    id: 'power_spawn_civ',
    actionId: 'spawn_civ',
    category: 'world',
    usageMode: 'place_on_globe',
    label: 'Neues Volk gründen',
    icon: '🚩',
    desc: 'Lässt 8 Pioniere eines neuen Volkes mit eigener Kultur auf einer freien Landkachel landen (Kosten steigen mit jedem Volk).',
    baseCost: 45,
    minEpoch: 1,
    scalesWithCivCount: true,
  },
  {
    id: 'power_bless_soil',
    actionId: 'bless_soil',
    category: 'world',
    usageMode: 'place_on_globe',
    label: 'Boden-Segen',
    icon: '🌱',
    desc: 'Steigert die Fruchtbarkeit der Zielkachel und ihrer Land-Nachbarn deutlich und lässt karge Böden erblühen.',
    baseCost: 18,
    minEpoch: 1,
  },
  {
    id: 'power_lake',
    actionId: 'create_lake',
    category: 'world',
    usageMode: 'place_on_globe',
    label: 'Süßwasser-See',
    icon: '🌊',
    desc: 'Formt einen klaren See mit Fischgründen und bewässert alle angrenzenden Landkacheln dauerhaft.',
    baseCost: 22,
    minEpoch: 1,
  },
  {
    id: 'power_mountain',
    actionId: 'raise_mountain',
    category: 'world',
    usageMode: 'place_on_globe',
    label: 'Berg erheben',
    icon: '⛰️',
    desc: 'Hebt einen mächtigen 3D-Gipfel mit Eisenerz, Steinvorkommen und natürlichem Regenschatten empor.',
    baseCost: 24,
    minEpoch: 1,
  },
  {
    id: 'power_island',
    actionId: 'raise_island',
    category: 'world',
    usageMode: 'place_on_globe',
    label: 'Land anheben',
    icon: '🏝️',
    desc: 'Hebt Meeresboden zu fruchtbarem Neuland oder einer begehbaren Landbrücke zwischen Kontinenten empor.',
    baseCost: 26,
    minEpoch: 1,
  },

  // Wahrzeichen & Kosmos ('landmarks')
  {
    id: 'power_grove',
    actionId: 'create_grove',
    category: 'landmarks',
    usageMode: 'place_on_globe',
    label: 'Heiliger Hain',
    icon: '🌿',
    desc: 'Erschafft ein leuchtendes Naturheiligtum: zieht Pilger an, forstet das Umland auf und stärkt die Hingabe.',
    baseCost: 36,
    minEpoch: 1,
  },
  {
    id: 'power_sky_rain',
    actionId: 'sky_rain',
    category: 'landmarks',
    usageMode: 'instant',
    label: 'Himmelsregen',
    icon: '🌧️',
    desc: 'Beendet sofort jede Dürre, senkt globales CO₂ (−18 ppm) & Erwärmung und füllt Süßwasser-Quellen auf.',
    baseCost: 28,
    minEpoch: 1,
    cooldownYears: 4,
  },
  {
    id: 'power_monolith',
    actionId: 'create_monolith',
    category: 'landmarks',
    usageMode: 'place_on_globe',
    label: 'Uralter Monolith',
    icon: '🗿',
    desc: 'Erweckt einen geheimnisvollen 3D-Monolithen: Gelehrte pilgern dorthin und steigern Intelligenz & Wissen.',
    baseCost: 44,
    minEpoch: 2,
  },
  {
    id: 'power_meteor',
    actionId: 'call_meteor',
    category: 'landmarks',
    usageMode: 'place_on_globe',
    label: 'Gezielter Meteorit',
    icon: '☄️',
    desc: 'Ruft einen Meteoriten auf eine freie Landkachel: hinterlässt einen Krater mit kostbarem Sternen-Erz.',
    baseCost: 42,
    minEpoch: 3,
    cooldownYears: 8,
  },

  // Weltgeist-Prüfungen ('trials')
  {
    id: 'power_risk_drought',
    actionId: 'risk_drought',
    category: 'trials',
    usageMode: 'instant',
    label: 'Dürre auslösen',
    icon: '☀️',
    desc: 'Prüft die Welt mit 2 Jahren globaler Dürre — gewährt sofort +32 ⚡ (Salz & Wasser schützen Siedlungen).',
    baseCost: 0,
    rewardPoints: 32,
    minEpoch: 2,
    cooldownYears: 8,
  },
  {
    id: 'power_risk_storm',
    actionId: 'risk_storm',
    category: 'trials',
    usageMode: 'instant',
    label: 'Unwetter auslösen',
    icon: '⛈️',
    desc: 'Entfesselt 2 Jahre heftige Stürme über dem Planeten — gewährt sofort +36 ⚡ für deine Schöpfungskasse.',
    baseCost: 0,
    rewardPoints: 36,
    minEpoch: 3,
    cooldownYears: 8,
  },
  {
    id: 'power_risk_raiders',
    actionId: 'risk_raiders',
    category: 'trials',
    usageMode: 'instant',
    label: 'Plünderer entsenden',
    icon: '🏴‍☠️',
    desc: 'Schickt Banditen gegen unbewachte Lagerhäuser (Wachen wehren sie ab!) — gewährt sofort +42 ⚡.',
    baseCost: 0,
    rewardPoints: 42,
    minEpoch: 3,
    cooldownYears: 10,
  },
];

export const CREATION_POWER_BY_ID = new Map<string, CreationPowerDef>(
  CREATION_POWERS.map((p) => [p.id, p]),
);

/** Computes the current World Points cost of a Creation Power (scaling for rival civs). */
export function getCreationPowerCost(power: CreationPowerDef, state: WorldState): number {
  if (!power.scalesWithCivCount) return power.baseCost;
  const civCount = state.civilizations.length;
  return power.baseCost + Math.max(0, civCount - 1) * 25;
}

/** Remaining cooldown in game years (0 when ready to use). */
export function getCreationPowerCooldownRemaining(power: CreationPowerDef, state: WorldState): number {
  const readyYear = state.creationCooldowns?.[power.id] ?? 0;
  return Math.max(0, readyYear - state.year);
}

/** Terrain, landmark, and meteor actions that destroy or replace any active tile deposit. */
export const DESTRUCTIVE_OVERWRITE_ACTIONS = new Set<WorldActionId>([
  'raise_mountain',
  'create_lake',
  'raise_island',
  'create_grove',
  'create_monolith',
  'call_meteor',
]);

/**
 * Returns true when placing `actionId` onto `tile` should ask for a 2nd confirmation click
 * because it would overwrite/destroy an existing deposit.
 */
export function needsOverwriteWarning(
  actionId: WorldActionId,
  tile: Pick<Tile, 'resource' | 'resourceAmount'> | null | undefined,
): boolean {
  if (!tile || tile.resource === 'none' || tile.resourceAmount <= 0) return false;
  if (DESTRUCTIVE_OVERWRITE_ACTIONS.has(actionId)) return true;
  if (!actionId.startsWith('spawn_')) return false;
  const newResource = actionId.slice('spawn_'.length) as ResourceType;
  if (!DEPOSIT_HARVEST_TABLE[newResource] || tile.resource === newResource) return false;
  const primary = DEPOSIT_HARVEST_TABLE[tile.resource]?.primaryGood;
  return Boolean(primary && (primary === 'water' || GOOD_BY_ID.get(primary)?.isFood));
}
