import { MAX_EPOCH } from './data/catalog';
import { DEPOSIT_HARVEST_TABLE } from './data/economyCatalog';
import { SeededRng } from './rng';
import { Civilization, MasteryDomainId, ResourceType, WorldActionId, WorldState } from './types';

export type CardUsageMode = 'place_on_globe' | 'instant';

export const USAGE_MODE_META: Record<
  CardUsageMode,
  { label: string; shortLabel: string; icon: string; badgeClass: string }
> = {
  place_on_globe: {
    label: 'Auf der Kugel platzieren',
    shortLabel: 'Platzieren',
    icon: '📍',
    badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  instant: {
    label: 'Sofort global auslösen',
    shortLabel: 'Sofort',
    icon: '⚡',
    badgeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/50',
  },
};

export interface CardStyle {
  /** Short badge text, e.g. "Ep. 1", "✨ Unikat", "⚡ Prüfung" */
  badge: string;
  /** Long label, e.g. "Epoche 1 · Urzeit" */
  label: string;
  borderClass: string;
  badgeClass: string;
  glowClass: string;
  accentHex: string;
}

const EPOCH_THEME_NAMES: Record<number, string> = {
  1: 'Urzeit',
  2: 'Agrarzeit',
  3: 'Antike & Städte',
  4: 'Industriezeit',
  5: 'Moderne',
  6: 'Raumfahrt & Mond',
  7: 'Kosmos',
  8: 'Kosmos',
  9: 'Kosmos',
  10: 'Kosmos',
};

function epochStyle(epoch: number, border: string, badge: string, glow: string, accentHex: string): CardStyle {
  return {
    badge: epoch >= 6 ? 'Ep. 6+' : `Ep. ${epoch}`,
    label: `Epoche ${epoch} · ${EPOCH_THEME_NAMES[epoch]}`,
    borderClass: border,
    badgeClass: badge,
    glowClass: glow,
    accentHex,
  };
}

/** Visual theme per Evolution Epoch: terracotta/emerald → bronze/sky → cobalt/violet → cosmic cyan/amber. */
export const EPOCH_CARD_STYLE: Record<number, CardStyle> = {
  1: epochStyle(1, 'border-orange-700/80', 'bg-orange-950/90 text-orange-200', 'shadow-orange-700/25', '#c2410c'),
  2: epochStyle(2, 'border-emerald-500/80', 'bg-emerald-950/90 text-emerald-200', 'shadow-emerald-500/25', '#10b981'),
  3: epochStyle(3, 'border-amber-600/85', 'bg-amber-950/90 text-amber-200', 'shadow-amber-600/25', '#d97706'),
  4: epochStyle(4, 'border-sky-400/85', 'bg-sky-950/90 text-sky-200', 'shadow-sky-500/25', '#38bdf8'),
  5: epochStyle(5, 'border-blue-500/85', 'bg-blue-950/90 text-blue-200', 'shadow-blue-500/30', '#3b82f6'),
  6: epochStyle(6, 'border-violet-400/85', 'bg-violet-950/90 text-violet-200', 'shadow-violet-500/30', '#a78bfa'),
  7: epochStyle(7, 'border-cyan-300/85', 'bg-cyan-950/90 text-cyan-200', 'shadow-cyan-400/30', '#22d3ee'),
  8: epochStyle(8, 'border-cyan-300/85', 'bg-cyan-950/90 text-cyan-200', 'shadow-cyan-400/30', '#22d3ee'),
  9: epochStyle(9, 'border-amber-300/85', 'bg-amber-950/90 text-amber-100', 'shadow-amber-300/30', '#fcd34d'),
  10: epochStyle(10, 'border-amber-300/85', 'bg-amber-950/90 text-amber-100', 'shadow-amber-300/30', '#fcd34d'),
};

const ARTIFACT_CARD_STYLE: Omit<CardStyle, 'label'> = {
  badge: '✨ Unikat',
  borderClass: 'border-yellow-300/90',
  badgeClass: 'bg-gradient-to-r from-yellow-500/90 to-amber-400/90 text-slate-950',
  glowClass: 'shadow-yellow-300/40',
  accentHex: '#fde047',
};

const RISK_CARD_STYLE: Omit<CardStyle, 'label'> = {
  badge: '⚡ Prüfung',
  borderClass: 'border-rose-500/85',
  badgeClass: 'bg-rose-950/90 text-rose-200',
  glowClass: 'shadow-rose-500/30',
  accentHex: '#f43f5e',
};

/** Badge & frame style for a card: Epoch theme, gold halo for Unique Artifacts, crimson for Dark Fate trials. */
export function getCardStyle(def: FateCardDef): CardStyle {
  const base = EPOCH_CARD_STYLE[Math.max(1, Math.min(MAX_EPOCH, def.epoch))];
  if (def.isUniqueArtifact) return { ...ARTIFACT_CARD_STYLE, label: `✨ Unikat · Jahrhundert-Fund (Epoche ${def.epoch})` };
  if (def.category === 'risk') return { ...RISK_CARD_STYLE, label: `⚡ Prüfung · Epoche ${def.epoch}` };
  return base;
}

/** Where a Fate Card may be played: the home planet (default), off-world bodies only, or anywhere. */
export type CardTargetScope = 'home' | 'offworld' | 'any';

export interface FateCardDef {
  id: string;
  actionId: WorldActionId;
  /** Evolution Epoch (1..10) in which civilizations discover this card */
  epoch: number;
  category: 'resource' | 'terraform' | 'civ' | 'item' | 'artifact' | 'risk';
  usageMode: CardUsageMode;
  label: string;
  icon: string;
  desc: string;
  detailDesc: string;
  cost: number;
  unique?: boolean;
  /** One of the 7 legendary Unique World Artifacts (rare Century Finds) */
  isUniqueArtifact?: boolean;
  /** Creation Shop only: never discovered or sacrificed by civilizations as prayers */
  creationShopOnly?: boolean;
  /** Phase 6A: where the card can be played (default 'home') */
  targetScope?: CardTargetScope;
}

export interface HandCard {
  uid: string;
  defId: string;
  /** Stack size for identical (defId + offeredByCivId) cards; defaults to 1 */
  count?: number;
  /** Blessed by a civilization's grand sacrifice -> 50% off World Point cost! */
  blessed?: boolean;
  /** Civilization that sacrificed this card to the player */
  offeredByCivId?: number;
  offeredByCivName?: string;
  offeredByCivColor?: string;
  /** Specific settlement that triggered the shortage / prayer */
  offeredBySettlementId?: number;
  offeredBySettlementName?: string;
  /** Concrete German prayer reason, e.g. "💧 Bittet um Trinkwasser" */
  offeredReason?: string;
}

/** The civilization behind a sacrificed card ("Bittopfer"). */
export interface CardDonor {
  civId: number;
  civName: string;
  civColor: string;
  settlementId?: number;
  settlementName?: string;
  reason?: string;
}

export interface CardDeckState {
  hand: HandCard[];
  maxHandSize: number;
  claimedUniqueIds: string[];
}

export const DEFAULT_MAX_HAND_SIZE = 8;
/** World Points granted for dissolving an unwanted hand card. */
export const RECYCLE_CARD_POINTS = 5;

export function getCardCount(card: HandCard): number {
  return Math.max(1, card.count ?? 1);
}

export const FATE_CARD_POOL: FateCardDef[] = [
  // ================= Survival essentials, herds & first gifts =================
  {
    id: 'card_freshwater',
    epoch: 1,
    actionId: 'spawn_freshwater',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Süßwasser-Quelle',
    icon: '💧',
    desc: 'Trinkwasser → Bewässerung → Kühlung → Wasserstoff!',
    detailDesc:
      'Lässt eine klare Süßwasser-Quelle auf einer Landkachel entspringen. Stillt Durst, schaltet ab 30 % Wasser-Meisterschaft Feldbewässerung, ab 60 % Kühlung und ab 85 % sauberen Wasserstoff frei!',
    cost: 7,
  },
  {
    id: 'card_berries',
    epoch: 1,
    actionId: 'spawn_berries',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Frucht-Hain',
    icon: '🫐',
    desc: 'Beeren & Wildgetreide (+Roh-Nahrung & Brot).',
    detailDesc:
      'Platziere fruchtbare Beeren- & Wildgetreide-Bestände. Sichert die Grundernährung und liefert Rohstoff für Brot & Vorräte (mit Salz haltbar machen!).',
    cost: 7,
  },
  {
    id: 'card_forest',
    epoch: 1,
    actionId: 'spawn_forest',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Urwald',
    icon: '🌲',
    desc: 'Nutz- & Brennholz → Holzkohle, Harz, Möbel & Papier!',
    detailDesc:
      'Erschafft einen echten Nutzholz-Bestand (erschöpfbar!). Liefert Brennholz im Winter, Holzkohle für Öfen, Harz sowie später Holzmöbel, Papier und Bio-Kraftstoff.',
    cost: 8,
  },
  {
    id: 'card_clay',
    epoch: 1,
    actionId: 'spawn_clay',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Lehmgrube',
    icon: '🧱',
    desc: 'Rohton → Töpferware (senkt Verderb!), Ziegel & Porzellan.',
    detailDesc:
      'Legt eine reiche Lehmgrube frei. Töpferware schützt Vorräte vor Verderb; ab hoher Keramik-Meisterschaft entstehen gebrannte Ziegel und edles Porzellan!',
    cost: 8,
  },
  {
    id: 'card_salt',
    epoch: 1,
    actionId: 'spawn_salt',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Salzpfanne',
    icon: '🧂',
    desc: 'Essentiell! Pökelt Nahrung gegen Verderb, Käse, Seife & Elektrolyte.',
    detailDesc:
      'Erschafft ein kostbares Salzvorkommen. Salz konserviert verderbliche Nahrung & Fisch für harte Winter, veredelt Milch zu Käse, siedet Seife und hilft später bei der Wasserstoff-Elektrolyse!',
    cost: 9,
  },
  {
    id: 'card_fiber',
    epoch: 1,
    actionId: 'spawn_fiber',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Flachs- & Faserfeld',
    icon: '🧵',
    desc: 'Pflanzenfasern für warme Leinen-Kleidung & Segeltuch.',
    detailDesc:
      'Lässt Flachs und Faserpflanzen sprießen. Webereien verarbeiten die Fasern zu Kleidung gegen Kälte und später zu Segeltuch.',
    cost: 8,
  },
  {
    id: 'card_wild_game',
    epoch: 1,
    actionId: 'spawn_wild_game',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Wild-Revier',
    icon: '🦌',
    desc: 'Lebende Wildtiere: Fleisch, warmes Pelzfell & Knochen!',
    detailDesc:
      'Siedelt ein Wild- & Pelztier-Revier an. Liefert Fleisch, dringend benötigtes Pelzfell für kalte Winter sowie Knochen für frühe Werkzeuge.',
    cost: 9,
  },
  {
    id: 'card_stone',
    epoch: 1,
    actionId: 'spawn_stone',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Steinbruch',
    icon: '🪨',
    desc: 'Fels & Quader — birgt tief drin Smaragde, Rubine & Diamanten!',
    detailDesc:
      'Schafft einen ergiebigen Steinbruch. Mit steigender Steinmetz-Meisterschaft entdecken Bergleute darin echte Smaragde, Rubine und Diamanten (für Schmuck & später Laser-Optik)!',
    cost: 10,
  },
  {
    id: 'card_flint',
    epoch: 1,
    actionId: 'give_flint',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Feuerstein',
    icon: '🔥',
    desc: 'Platzierbare Gabe: Kälteschutz & +15 % Nahrung — muss gefunden werden!',
    detailDesc:
      'Platziere einen schimmernden Feuerstein auf einer Landkachel. Sobald ein Bewohner ihn entdeckt, lernt sein Volk den Umgang damit (Wärme, bessere Nahrung & +Zuneigung).',
    cost: 12,
  },
  {
    id: 'card_plow',
    epoch: 1,
    actionId: 'give_plow',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Holzpflug',
    icon: '🌾',
    desc: 'Platzierbare Gabe: +25 % Ernte — muss erst entdeckt werden!',
    detailDesc:
      'Platziere einen Holzpflug auf dem Land. Das Entdecker-Volk baut ihn nach (+25 % Nahrungsertrag).',
    cost: 18,
  },

  // ================= Animals, herbs, copper & early tools =================
  {
    id: 'card_sheep',
    epoch: 1,
    actionId: 'spawn_sheep',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Schafherde',
    icon: '🐑',
    desc: 'Lebende Herde: erneuerbare Wolle (Winterkleidung!), Milch & Fleisch.',
    detailDesc:
      'Bringt eine Schafherde auf eine freie Landkachel. Hirten scheren warme Wolle für Kleidung, melken Milch und gewinnen Fleisch.',
    cost: 12,
  },
  {
    id: 'card_cattle',
    epoch: 1,
    actionId: 'spawn_cattle',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Rinderherde',
    icon: '🐄',
    desc: 'Lebende Herde: Milch (+Salz = Käse!), Leder, Fleisch & Feld-Dünger.',
    detailDesc:
      'Siedelt Rinder an. Sie liefern frische Milch (mit Salz zu langlebigem Käse!), robustes Leder, Fleisch und wertvollen Dünger für Kornfelder.',
    cost: 13,
  },
  {
    id: 'card_fish',
    epoch: 1,
    actionId: 'spawn_fish',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Fisch- & Muschelbank',
    icon: '🐟',
    desc: 'Für Küstenwasser: Fisch, Lampen-Tran & seltene Perlen!',
    detailDesc:
      'Belebt eine Küstenwasser-Kachel mit Fisch- und Muschelschwärmen. Liefert Fisch, frühes Tran-Lampenöl und bei hoher Erfahrung kostbare Perlen.',
    cost: 11,
  },
  {
    id: 'card_herbs',
    epoch: 1,
    actionId: 'spawn_herbs',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Heilkräuter-Wiese',
    icon: '🌿',
    desc: 'Rohstoff für Heilmedizin, Hygiene & Sporen-Seuchen-Abwehr!',
    detailDesc:
      'Lässt heilsame Kräuter wachsen. Heiler brauen daraus mit Wasser echte Medizin gegen Krankheiten und fremde Sporen-Seuchen.',
    cost: 11,
  },
  {
    id: 'card_bees',
    epoch: 1,
    actionId: 'spawn_bees',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Wildbienen-Stock',
    icon: '🐝',
    desc: 'Honig (verdirbt NIE!), Bienenwachs (Kerzenlicht) & Bestäubung!',
    detailDesc:
      'Siedelt Wildbienen an. Honig verdirbt niemals und speist Feste/Met; Bienenwachs liefert frühes Kerzenlicht für das Licht-Bedürfnis.',
    cost: 13,
  },
  {
    id: 'card_copper',
    epoch: 2,
    actionId: 'spawn_copper',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Kupferader',
    icon: '🟠',
    desc: 'Kupfer & Zinn → Bronze-Werkzeuge & später Stromleitungen!',
    detailDesc:
      'Legt eine Kupfer- & Zinnader frei. Unverzichtbar für die ersten Bronze-Werkzeuge (Epoche 2–3) und später für Stromnetze und Silizium-Chips!',
    cost: 14,
  },
  {
    id: 'card_lake',
    epoch: 1,
    actionId: 'create_lake',
    category: 'terraform',
    usageMode: 'place_on_globe',
    label: 'Süßwasser-See',
    icon: '🌊',
    desc: 'Formt einen großen See und bewässert alle Nachbarkacheln.',
    detailDesc:
      'Verwandelt eine freie Kachel in einen Süßwasser-See mit Fischgründen. Alle angrenzenden Landkacheln werden stark bewässert — selbst Wüste erblüht!',
    cost: 18,
    creationShopOnly: true,
  },
  {
    id: 'card_pickaxe',
    epoch: 2,
    actionId: 'give_pickaxe',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Spitzhacke',
    icon: '⛏️',
    desc: 'Platzierbare Gabe: +35 % Abbau — muss erst entdeckt werden!',
    detailDesc:
      'Platziere eine Spitzhacke auf dem Planeten. Das Entdecker-Volk steigert seinen Stein-, Salz- und Erzabbau dauerhaft um +35 %.',
    cost: 18,
  },
  {
    id: 'card_donkey',
    epoch: 2,
    actionId: 'give_donkey',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Esel-Paar',
    icon: '🫏',
    desc: 'Platzierbarer Begleiter: 2× Traglast & schneller — muss gefunden werden!',
    detailDesc:
      'Setze ein lebendes Esel-Paar auf eine freie Landkachel. Einmal entdeckt, verdoppeln Esel die Traglast und beschleunigen Transporte.',
    cost: 20,
  },
  {
    id: 'card_cart',
    epoch: 2,
    actionId: 'give_cart',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Handkarren',
    icon: '🛞',
    desc: 'Platzierbare Gabe: +20 % Transport- & Bautempo — muss entdeckt werden!',
    detailDesc:
      'Ein praktischer Handkarren mit Holzrädern. Beschleunigt Transport, Straßenbau und Dorfausbau.',
    cost: 22,
  },
  {
    id: 'card_herbal_book',
    epoch: 2,
    actionId: 'give_herbal_book',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Kräuterbuch',
    icon: '📖',
    desc: 'Platzierbare Gabe: +10 Gesundheit & längeres Leben!',
    detailDesc:
      'Ein reich bebildertes Heilkräuter-Buch. Steigert Gesundheit, Seuchenresistenz und Lebenserwartung.',
    cost: 24,
  },
  {
    id: 'card_mountain',
    epoch: 2,
    actionId: 'raise_mountain',
    category: 'terraform',
    usageMode: 'place_on_globe',
    label: 'Berg erheben',
    icon: '⛰️',
    desc: 'Hebt einen 3D-Berg empor (Grenze, Erz & Regenschatten).',
    detailDesc:
      'Hebt eine freie Kachel zu einem hohen 3D-Gipfel mit Eisenerz an und erzeugt einen natürlichen Regenschatten.',
    cost: 22,
    creationShopOnly: true,
  },

  // ================= Horses, ores, terraforming & new peoples =================
  {
    id: 'card_horses',
    epoch: 2,
    actionId: 'spawn_horses',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Wildpferde-Herde',
    icon: '🐎',
    desc: 'Zähmbare Pferde: Leder, Dünger & stärkere Handelskarawanen!',
    detailDesc:
      'Siedelt eine stolze Wildpferde-Herde an. Fördert Tierhaltung, Ledergewinnung und weite Handelszüge.',
    cost: 16,
  },
  {
    id: 'card_iron',
    epoch: 3,
    actionId: 'spawn_iron',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Eisenerz-Ader',
    icon: '⛓️',
    desc: 'Eisenerz für Schmiedeeisen, Stahl & Industrie-Maschinen!',
    detailDesc:
      'Setzt eine ergiebige Eisenerz-Ader auf eine Landkachel. Zusammen mit Kohle entsteht daraus Stahl für Epoche 4+.',
    cost: 18,
  },
  {
    id: 'card_quartz',
    epoch: 3,
    actionId: 'spawn_quartz',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Quarz-Sandbank',
    icon: '🔮',
    desc: 'Reiner Quarz → Glasfenster, optische Linsen & Silizium-Chips!',
    detailDesc:
      'Schafft eine reine Quarz-Lagerstätte. Die Grundlage für Glas, Forschungs-Linsen und später Computer-Chips & Solarparks!',
    cost: 20,
  },
  {
    id: 'card_coal',
    epoch: 4,
    actionId: 'spawn_coal',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Kohleflöz',
    icon: '⚫',
    desc: 'Schwarze Steinkohle → Stahl, Dampfkraft & Strom (erzeugt CO₂!).',
    detailDesc:
      'Legt ein reiches Steinkohleflöz frei. Starke Heiz- & Kraftwerks-Energie für die Industriezeit — Vorsicht vor steigendem CO₂!',
    cost: 19,
  },
  {
    id: 'card_sail',
    epoch: 3,
    actionId: 'give_sail',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Segel-Prototyp',
    icon: '⛵',
    desc: 'Platzierbare Gabe: Stärkt Fernhandel & Diplomatie!',
    detailDesc:
      'Ein feines Tuchsegel-Modell. Verbessert Güter-Handelsrouten und diplomatische Beziehungen zwischen fernen Völkern.',
    cost: 26,
  },
  {
    id: 'card_island',
    epoch: 2,
    actionId: 'raise_island',
    category: 'terraform',
    usageMode: 'place_on_globe',
    label: 'Land anheben',
    icon: '🏝️',
    desc: 'Hebt Meeresboden zu fruchtbarem Neuland oder einer Landbrücke.',
    detailDesc:
      'Lässt aus Ozeankacheln eine fruchtbare neue Insel oder eine begehbare Landbrücke zwischen Kontinenten emporsteigen.',
    cost: 24,
    creationShopOnly: true,
  },
  {
    id: 'card_grove',
    epoch: 2,
    actionId: 'create_grove',
    category: 'terraform',
    usageMode: 'place_on_globe',
    label: 'Heiliger Hain',
    icon: '🌿',
    desc: 'Landmark: zieht Pilger an (+Zufriedenheit, +Zuneigung, heilt Natur).',
    detailDesc:
      'Erschafft ein leuchtendes 3D-Naturheiligtum. Bewohner pilgern dorthin, das Umland forstet sich auf und du gewinnst mehr Weltpunkte ⚡.',
    cost: 32,
    creationShopOnly: true,
  },
  {
    id: 'card_spawn_civ',
    epoch: 1,
    actionId: 'spawn_civ',
    category: 'civ',
    usageMode: 'place_on_globe',
    label: 'Neues Volk',
    icon: '🚩',
    desc: 'Lässt 8 Pioniere eines neuen Volkes landen (Handelspartner!).',
    detailDesc:
      'Gründet auf einer freien Landkachel ein eigenständiges neues Volk mit eigener Kultur — ideal als zukünftiger Import-/Export-Handelspartner!',
    cost: 48,
    creationShopOnly: true,
  },
  {
    id: 'card_expand_city',
    epoch: 1,
    actionId: 'expand_city',
    category: 'civ',
    usageMode: 'place_on_globe',
    targetScope: 'home',
    label: 'Stadt-Erweiterung',
    icon: '🏘️',
    desc: 'Erweitert eine angrenzende Stadt um ein Nachbar-6-Eck (+20 Bauplatz!).',
    detailDesc:
      'Platziere die Karte auf einer freien Landkachel direkt neben einer Stadt oder ihrem Viertel: Das 6-Eck wird zum neuen Stadtviertel (+20 Bauplatz, +6 Wohnraum) — dort entstehen neue Häuser, Tempel, Fabriken & Weltwunder.',
    cost: 14,
  },
  {
    id: 'card_risk_drought',
    epoch: 2,
    actionId: 'risk_drought',
    category: 'risk',
    usageMode: 'instant',
    label: 'Dunkles Schicksal: Dürre',
    icon: '☀️',
    desc: 'Sofort +32 ⚡ — aber 2 Jahre weltweite Dürre!',
    detailDesc:
      'RISIKO-KARTE: Kostet 0 ⚡ und schenkt sofort +32 ⚡ — löst aber 2 Jahre Dürre aus (Salz-Vorräte & Wasser helfen!).',
    cost: 0,
    creationShopOnly: true,
  },

  // ================= Gold, oil, steam, monolith & Dark Fate trials =================
  {
    id: 'card_gold',
    epoch: 3,
    actionId: 'spawn_gold',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Gold- & Silberader',
    icon: '🟡',
    desc: 'Edelmetall für Juwelenschmuck (+Prestige), Opfer & Raumfahrt-Chips!',
    detailDesc:
      'Schafft eine glänzende Goldader. Zusammen mit Rubinen, Diamanten oder Perlen entsteht prachtvoller Schmuck; in Epoche 5–6 unverzichtbar für Elektronik!',
    cost: 24,
  },
  {
    id: 'card_steam_valve',
    epoch: 4,
    actionId: 'give_steam_valve',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Dampfventil',
    icon: '🔧',
    desc: 'Platzierbare Gabe: +22 % Werkstatt- & Bauleistung!',
    detailDesc:
      'Ein mechanisches Dampfventil. Steigert die Produktivität aller Werkstätten und Baumeister spürbar.',
    cost: 30,
  },
  {
    id: 'card_oil',
    epoch: 5,
    actionId: 'spawn_oil',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Rohöl-Quelle',
    icon: '🛢️',
    desc: 'Starkes Lampenöl & Industrie-Treibstoff (+Strom, aber hohes CO₂!).',
    detailDesc:
      'Erschließt eine ergiebige Rohöl-Quelle für Beleuchtung, Industrie-Strom & Moderne — bis dein Volk sauberen Wasserstoff aus Wasser meistert!',
    cost: 26,
  },
  {
    id: 'card_monolith',
    epoch: 3,
    actionId: 'create_monolith',
    category: 'terraform',
    usageMode: 'place_on_globe',
    label: 'Uralter Monolith',
    icon: '🗿',
    desc: 'Epische Landmark: zieht Denker an (+Wissen, +Intelligenz & ⚡).',
    detailDesc:
      'Lässt einen geheimnisvollen 3D-Monolithen erscheinen. Gelehrte pilgern dorthin, steigern Intelligenz & Meisterschafts-Lernen und erzeugen ⚡.',
    cost: 38,
    creationShopOnly: true,
  },
  {
    id: 'card_risk_storm',
    epoch: 3,
    actionId: 'risk_storm',
    category: 'risk',
    usageMode: 'instant',
    label: 'Dunkles Schicksal: Unwetter',
    icon: '⛈️',
    desc: 'Sofort +36 ⚡ — aber 2 Jahre heftige Stürme!',
    detailDesc:
      'RISIKO-KARTE: Kostet 0 ⚡ und bringt sofort +36 ⚡ — aber 2 Jahre Unwetter verlangsamen Reisen und fordern Obdach & Moral.',
    cost: 0,
    creationShopOnly: true,
  },
  {
    id: 'card_risk_raiders',
    epoch: 3,
    actionId: 'risk_raiders',
    category: 'risk',
    usageMode: 'instant',
    label: 'Dunkles Schicksal: Plünderer',
    icon: '🏴‍☠️',
    desc: 'Sofort +42 ⚡ — aber Banditen plündern Vorräte!',
    detailDesc:
      'RISIKO-KARTE: Kostet 0 ⚡ und schenkt sofort +42 ⚡ — aber Banditen überfallen Siedlungen (Wachen schützen!).',
    cost: 0,
    creationShopOnly: true,
  },

  // ================= Space & lunar cards (playable on the Moon!) =================
  {
    id: 'card_helium3_vein',
    epoch: 6,
    actionId: 'spawn_helium3',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Helium-3-Ader',
    icon: '⚡',
    desc: 'Legt auf dem Mond eine reiche Helium-3-Ader frei (60–90).',
    detailDesc:
      'WELTRAUM-KARTE: Nur auf Fremdwelten spielbar. Wechsle zum Mond und platziere eine Helium-3-Ader auf einer freien Mondkachel — Kolonien in der Nähe bauen sie autonom ab und fliegen sie heim.',
    cost: 22,
    targetScope: 'offworld',
  },
  {
    id: 'card_lunar_titanium_ridge',
    epoch: 6,
    actionId: 'spawn_lunar_titanium',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Mond-Titan-Kamm',
    icon: '🛡️',
    desc: 'Hebt auf dem Mond einen titanreichen Kraterkamm empor (50–80).',
    detailDesc:
      'WELTRAUM-KARTE: Nur auf Fremdwelten spielbar. Erschafft ein Mond-Titan-Vorkommen — Rohstoff für Titan-Hüllen, Kuppel-Ausbau und das Mond-Observatorium.',
    cost: 20,
    targetScope: 'offworld',
  },
  {
    id: 'card_supply_capsule',
    epoch: 6,
    actionId: 'supply_capsule',
    category: 'item',
    usageMode: 'place_on_globe',
    label: 'Versorgungskapsel',
    icon: '📦',
    desc: 'Wirft Lebenserhaltung, Wasser & Proviant über einer Mond-Kolonie ab.',
    detailDesc:
      'WELTRAUM-KARTE: Platziere die Kapsel auf (oder neben) einer Mond-Kolonie: +6 Lebenserhaltung, +10 Wasser, +6 Proviant und +25 Lebenserhaltungs-Status. Rettet Kolonien in der Krise!',
    cost: 18,
    targetScope: 'offworld',
  },
  {
    id: 'card_observatory_lens',
    epoch: 6,
    actionId: 'observatory_lens',
    category: 'item',
    usageMode: 'instant',
    label: 'Observatoriums-Linse',
    icon: '🔭',
    desc: 'Alle Mond-Observatorien: sofort +40 % Scan-Fortschritt.',
    detailDesc:
      'WELTRAUM-KARTE (überall spielbar): Eine makellose Linse des Weltgeists schärft jedes Mond-Observatorium — der Scan nach der nächsten unentdeckten Welt springt um +40 %.',
    cost: 24,
    targetScope: 'any',
  },

  // ================= Phase 6C: Interstellar cards (Epoch 6–8) =================
  {
    id: 'card_ice_comet',
    epoch: 6,
    actionId: 'spawn_water_ice',
    category: 'resource',
    usageMode: 'place_on_globe',
    label: 'Eis-Komet',
    icon: '☄️',
    desc: 'Ein Eis-Komet hinterlässt ein Wassereis-Feld auf einer Fremdwelt.',
    detailDesc:
      'WELTRAUM-KARTE: Nur auf Fremdwelten spielbar. Lenke einen Eis-Kometen auf eine freie Kachel — das Wassereis-Feld (450–600) versorgt nahe Kolonien mit Trinkwasser.',
    cost: 16,
    targetScope: 'offworld',
  },
  {
    id: 'card_drive_breakthrough',
    epoch: 7,
    actionId: 'drive_breakthrough',
    category: 'item',
    usageMode: 'instant',
    label: 'Antriebs-Durchbruch',
    icon: '🧪',
    desc: '+8 % Raumfahrt (ab 85 %: Xeno-Technologie) für die fortschrittlichste Zivilisation.',
    detailDesc:
      'WELTRAUM-KARTE (überall spielbar): Ein genialer Geistesblitz im Antriebslabor — die Zivilisation mit der höchsten Epoche gewinnt sofort +8 % Raumfahrt & Antrieb, oder +8 % Xeno-Technologie, wenn ihre Raumfahrt schon 85 % erreicht.',
    cost: 22,
    targetScope: 'any',
  },
  {
    id: 'card_first_contact_signal',
    epoch: 8,
    actionId: 'first_contact_signal',
    category: 'civ',
    usageMode: 'instant',
    label: 'Erstkontakt-Signal',
    icon: '📡',
    desc: 'Entdeckt das nächste Nachbarsystem und stellt friedlichen Erstkontakt her.',
    detailDesc:
      'WELTRAUM-KARTE (überall spielbar): Ein Signal des Weltgeists hallt durch die Sterne — die fortschrittlichste Zivilisation entdeckt das nächste Sternsystem mit einer Alien-Macht und begegnet ihr in Frieden (Beziehung mindestens „Handel“).',
    cost: 26,
    targetScope: 'any',
  },

  // ================= Phase 6D: Megastructures & Transcendence cards (Epoch 9–10) =================
  {
    id: 'card_dyson_spark',
    epoch: 9,
    actionId: 'dyson_spark',
    category: 'terraform',
    usageMode: 'instant',
    label: 'Dyson-Funke',
    icon: '🌌',
    desc: '+30 % Fortschritt für ein aktives Megaprojekt (oder startet Dyson-Schwarm).',
    detailDesc:
      'MEGAPROJEKT-KARTE (überall spielbar): Entfacht eine gewaltige Energie-Welle am Stern — ein laufendes Megaprojekt springt um +30 %, oder der Dyson-Schwarm beginnt sofort bei 30 %.',
    cost: 30,
    targetScope: 'any',
  },
  {
    id: 'card_star_seed',
    epoch: 9,
    actionId: 'star_seed',
    category: 'terraform',
    usageMode: 'place_on_globe',
    label: 'Sternensaat',
    icon: '🌱',
    desc: 'Hebt das Terraforming einer Außenwelt sofort um +35 % und begrünt Biome.',
    detailDesc:
      'TERRAFORM-KARTE (auf Exoplaneten spielbar): Säe genetisch veredelte Sternen-Algen und Wälder auf dem betrachteten Exoplaneten — +35 % Terraforming-Fortschritt und lebendige Biome!',
    cost: 28,
    targetScope: 'offworld',
  },
  {
    id: 'card_builders_echo',
    epoch: 10,
    actionId: 'builders_echo',
    category: 'civ',
    usageMode: 'instant',
    label: 'Echo der Erbauer',
    icon: '✴️',
    desc: '+12 % in allen 4 Raumfahrt-Meisterschaften & +15 Zufriedenheit für alle Völker.',
    detailDesc:
      'TRANSZENDENZ-KARTE (überall spielbar): Ein Lichtecho früherer Sterne schenkt allen Zivilisationen +12 % in Raumfahrt, Kolonisation, Xeno-Tech & Terraforming sowie +15 Zufriedenheit.',
    cost: 34,
    targetScope: 'any',
  },
];

export const FIRST_CIV_CARD: FateCardDef = {
  id: 'card_first_civ',
  actionId: 'spawn_civ',
  epoch: 1,
  category: 'civ',
  usageMode: 'place_on_globe',
  label: 'Erstes Volk',
  icon: '🚩',
  desc: 'Wähle den Startort deiner ersten Zivilisation (kostenlos)!',
  detailDesc:
    'Du bestimmst, wo die Geschichte dieses Planeten beginnt! Platziere 8 Pioniere mit kleinem Start-Proviant auf einer freien Landkachel deiner Wahl — sie entzünden das erste Lagerfeuer.',
  cost: 0,
  unique: true,
};

export const FATE_CARD_BY_ID = new Map<string, FateCardDef>([
  [FIRST_CIV_CARD.id, FIRST_CIV_CARD],
  ...FATE_CARD_POOL.map((c): [string, FateCardDef] => [c.id, c]),
]);

const ACTION_SCOPE = new Map<WorldActionId, CardTargetScope>([
  ['refresh_deposit', 'any'],
  ...FATE_CARD_POOL.filter((c) => c.targetScope).map((c): [WorldActionId, CardTargetScope] => [c.actionId, c.targetScope!]),
]);

/** Target scope of a world action (cards default to the home planet). */
export function getActionTargetScope(actionId: WorldActionId): CardTargetScope {
  return ACTION_SCOPE.get(actionId) ?? 'home';
}

export function getEffectiveCardCost(card: HandCard): number {
  const def = FATE_CARD_BY_ID.get(card.defId);
  if (!def) return 0;
  return card.blessed ? Math.floor(def.cost * 0.5) : def.cost;
}

let nextCardUid = 1;

export function createInitialDeck(_rng: SeededRng, handSize = DEFAULT_MAX_HAND_SIZE): CardDeckState {
  // Start with only the free "Erstes Volk" card so the player chooses where life begins!
  return {
    hand: [{ uid: `c_${nextCardUid++}`, defId: FIRST_CIV_CARD.id }],
    maxHandSize: handSize,
    claimedUniqueIds: [FIRST_CIV_CARD.id],
  };
}

/** Upgrades decks from older saves (annual-draft era) to the current shape. */
export function normalizeDeck(raw: Partial<CardDeckState> | null | undefined): CardDeckState {
  return {
    hand: (raw?.hand ?? []).filter((h) => FATE_CARD_BY_ID.has(h.defId)),
    maxHandSize: Math.max(DEFAULT_MAX_HAND_SIZE, raw?.maxHandSize ?? DEFAULT_MAX_HAND_SIZE),
    claimedUniqueIds: raw?.claimedUniqueIds ?? [FIRST_CIV_CARD.id],
  };
}

const RESOURCE_TO_CARD_ID = new Map<ResourceType, string>(
  FATE_CARD_POOL.filter((c) => c.actionId.startsWith('spawn_') && c.category === 'resource').map((c) => [
    c.actionId.slice('spawn_'.length) as ResourceType,
    c.id,
  ]),
);

/** Maps a deposit ResourceType to its corresponding FateCardDef id (or null if none). */
export function getCardIdForResource(resource: ResourceType): string | null {
  if (resource === 'none') return null;
  return RESOURCE_TO_CARD_ID.get(resource) ?? null;
}

/** Removes `amount` (default 1) from a hand stack, deleting it once depleted (and remembering Unique cards). */
export function consumeHandCard(deck: CardDeckState, handCardUid: string, amount = 1): CardDeckState {
  const card = deck.hand.find((h) => h.uid === handCardUid);
  if (!card) return deck;
  const def = FATE_CARD_BY_ID.get(card.defId);
  const take = Math.max(1, Math.floor(amount));
  const remaining = getCardCount(card) - take;
  const nextHand =
    remaining > 0
      ? deck.hand.map((h) => (h.uid === handCardUid ? { ...h, count: remaining } : h))
      : deck.hand.filter((h) => h.uid !== handCardUid);
  return {
    ...deck,
    hand: nextHand,
    claimedUniqueIds:
      remaining <= 0 && def?.unique && !deck.claimedUniqueIds.includes(def.id)
        ? [...deck.claimedUniqueIds, def.id]
        : deck.claimedUniqueIds,
  };
}

/** Dissolves 1 card from an unwanted hand stack (never "Erstes Volk"); the caller grants RECYCLE_CARD_POINTS ⚡. */
export function recycleHandCard(deck: CardDeckState, handCardUid: string): { deck: CardDeckState; ok: boolean } {
  const card = deck.hand.find((h) => h.uid === handCardUid);
  if (!card || card.defId === FIRST_CIV_CARD.id) return { deck, ok: false };
  const remaining = getCardCount(card) - 1;
  const nextHand =
    remaining > 0
      ? deck.hand.map((h) => (h.uid === handCardUid ? { ...h, count: remaining } : h))
      : deck.hand.filter((h) => h.uid !== handCardUid);
  return { deck: { ...deck, hand: nextHand }, ok: true };
}

/** Urzeit-Startpaket: water + food essentials so a first civ is never doomed by its spawn location. */
export function drawStarterCardIds(_rng: SeededRng): string[] {
  return ['card_freshwater', 'card_berries'];
}

/**
 * Adds a card directly into the player's hand (sacrifices, starter pack), stacking identical
 * (defId + offeredByCivId) cards into a single slot. Allows up to maxHandSize + 2 distinct stacks.
 */
export function addBonusCardToHand(
  deck: CardDeckState,
  defId: string,
  blessed = false,
  donor?: CardDonor,
): CardDeckState {
  const def = FATE_CARD_BY_ID.get(defId);
  if (!def) return deck;
  if (def.unique && (deck.claimedUniqueIds.includes(defId) || deck.hand.some((h) => h.defId === defId))) return deck;

  const existingIdx = !def.unique
    ? deck.hand.findIndex((h) => h.defId === defId && h.offeredByCivId === donor?.civId)
    : -1;
  if (existingIdx !== -1) {
    const nextHand = deck.hand.map((h, i) => {
      if (i !== existingIdx) return h;
      const updated: HandCard = {
        ...h,
        count: getCardCount(h) + 1,
      };
      if (h.blessed || blessed) updated.blessed = true;
      if (donor?.civName) updated.offeredByCivName = donor.civName;
      if (donor?.civColor) updated.offeredByCivColor = donor.civColor;
      if (donor?.settlementId !== undefined) updated.offeredBySettlementId = donor.settlementId;
      if (donor?.settlementName) updated.offeredBySettlementName = donor.settlementName;
      if (donor?.reason) updated.offeredReason = donor.reason;
      return updated;
    });
    return { ...deck, hand: nextHand };
  }

  if (deck.hand.length >= deck.maxHandSize + 2) return deck;
  const card: HandCard = { uid: `c_${nextCardUid++}`, defId, count: 1 };
  if (blessed) card.blessed = true;
  if (donor) {
    card.offeredByCivId = donor.civId;
    card.offeredByCivName = donor.civName;
    card.offeredByCivColor = donor.civColor;
    if (donor.settlementId !== undefined) card.offeredBySettlementId = donor.settlementId;
    if (donor.settlementName) card.offeredBySettlementName = donor.settlementName;
    if (donor.reason) card.offeredReason = donor.reason;
  }
  return { ...deck, hand: [...deck.hand, card] };
}

/**
 * Prayer radius of a civilization: its ENTIRE territory (owned tiles, settlement cores & districts)
 * expanded by `rings` neighbor rings (water included, so coastal fish/lake cards count too).
 */
export function getCivPrayerRadiusTiles(state: WorldState, civId: number, rings = 3): Set<number> {
  const result = new Set<number>();
  for (const t of state.tiles) if (t.ownerCivId === civId) result.add(t.id);
  for (const st of state.settlements) {
    if (st.civId !== civId) continue;
    result.add(st.tileId);
    for (const dId of st.districtTileIds) result.add(dId);
  }
  let frontier = [...result];
  for (let r = 0; r < rings && frontier.length > 0; r++) {
    const next: number[] = [];
    for (const id of frontier) {
      for (const nId of state.tiles[id]?.neighbors ?? []) {
        if (result.has(nId)) continue;
        result.add(nId);
        next.push(nId);
      }
    }
    frontier = next;
  }
  return result;
}

/** Blesses one unblessed card in hand (halves its World Point cost!) as a reward from grand sacrifices. */
export function blessRandomHandCard(
  deck: CardDeckState,
  rng: SeededRng,
): { deck: CardDeckState; blessedCardLabel: string | null } {
  const eligible = deck.hand.filter((c) => {
    const def = FATE_CARD_BY_ID.get(c.defId);
    return !c.blessed && def && def.cost > 0;
  });
  if (eligible.length === 0) return { deck, blessedCardLabel: null };
  const target = rng.pick(eligible);
  const def = FATE_CARD_BY_ID.get(target.defId);
  return {
    deck: {
      ...deck,
      hand: deck.hand.map((c) => (c.uid === target.uid ? { ...c, blessed: true } : c)),
    },
    blessedCardLabel: def ? `${def.icon} ${def.label}` : null,
  };
}

// ======================= Organic Card Discovery (civilizations) =======================

/** Base card-discovery progress per year from steady background exploration. */
export const BASE_YEARLY_DISCOVERY = 19;
/** Chance per discovered card to see one epoch ahead ("Zukunfts-Vision!"). */
export const VISION_CHANCE = 0.05;
/** Century Find chance per discovered card for civs with a hero, an excavated ruin or a nearby monolith. */
export const CENTURY_ARTIFACT_CHANCE = 0.025;
/** Max cards a civilization can hold before sacrificing. */
export const MAX_HELD_CARDS = 2;
/** Years a civilization hoards an unsacrificed card before consuming it itself. */
export const HOARD_CONSUME_YEARS = 8;

/**
 * Advances a civilization's card-discovery bar (0..100) from real work: harvests, construction,
 * excavations and production. Mildly scaled down when several civilizations are active.
 */
export function gainCardDiscovery(state: WorldState, civ: Civilization, amount: number): void {
  if (amount <= 0) return;
  const activeCivs = state.civilizations.filter((c) => state.settlements.some((s) => s.civId === c.id)).length;
  const scale = 1 + Math.max(0, activeCivs - 1) * 0.18;
  civ.cardDiscoveryProgress = Math.min(100, (civ.cardDiscoveryProgress ?? 0) + amount / scale);
}

/**
 * Shortage tags (settlement.shortages prefixes) → cards the civilization urgently prays for ("Bittopfer").
 * Urgent survival cards are injected across all epochs so a starving late-epoch civ can still beg for water/food.
 */
const SHORTAGE_CARD_BOOSTS: { tag: string; essential: boolean; weight: number; reason: string; cardIds: string[] }[] = [
  { tag: '💧', essential: true, weight: 20, reason: '💧 Bittet um Trinkwasser', cardIds: ['card_freshwater'] },
  {
    tag: '🍞',
    essential: true,
    weight: 10,
    reason: '🍞 Bittet um Nahrung',
    cardIds: ['card_berries', 'card_fish', 'card_cattle', 'card_sheep', 'card_wild_game', 'card_plow'],
  },
  { tag: '🧂', essential: true, weight: 7, reason: '🧂 Bittet um Salz gegen Verderb', cardIds: ['card_salt'] },
  { tag: '🪵', essential: true, weight: 7, reason: '🪵 Bittet um Holz & Brennstoff', cardIds: ['card_forest', 'card_coal'] },
  { tag: '🧥', essential: false, weight: 6, reason: '🧥 Bittet um Kleidung gegen Kälte', cardIds: ['card_fiber', 'card_sheep', 'card_wild_game'] },
  { tag: '🌿', essential: false, weight: 7, reason: '🌿 Bittet um Heilkräuter', cardIds: ['card_herbs', 'card_herbal_book'] },
];

/** Epoch-gating ores a growing civ prays for once its stock runs low. */
const ORE_NEEDS: { minEpoch: number; good: 'copper' | 'metal' | 'quartz'; cardId: string; reason: string }[] = [
  { minEpoch: 2, good: 'copper', cardId: 'card_copper', reason: '🟠 Bittet um Kupfer' },
  { minEpoch: 3, good: 'metal', cardId: 'card_iron', reason: '⚙️ Bittet um Eisenerz' },
  { minEpoch: 4, good: 'quartz', cardId: 'card_quartz', reason: '💎 Bittet um Quarz' },
];
/** Below this stock an epoch ore counts as "low". */
const LOW_ORE_STOCK = 5;
const ORE_NEED_BOOST = 4;

export interface CardDiscoveryContext {
  epoch: number;
  /** All active shortage strings of the civilization's settlements */
  shortages: string[];
  /** Mastery domain the civ works most in (mining/herding focus) */
  focusDomain: MasteryDomainId | null;
  /** Unique card ids already placed, held or otherwise claimed */
  excludeUniqueIds: string[];
  /** Chance for a Century Find (Unique Artifact) */
  artifactChance: number;
  /** A settlement uses ≥ 72 % of its Bauplatz → prays for 🏘️ Stadt-Erweiterung */
  needsCitySpace?: boolean;
  /** Summed civ stock of epoch ores (copper, metal = iron, quartz) → prays for missing ores */
  oreStock?: { copper: number; metal: number; quartz: number };
}

const EXPAND_CITY_CARD_ID = 'card_expand_city';
const EXPAND_CITY_BOOST = 7;
const EXPAND_CITY_REASON = '🏘️ Bittet um Bauplatz';

function cardDomain(def: FateCardDef): MasteryDomainId | null {
  if (!def.actionId.startsWith('spawn_')) return null;
  return DEPOSIT_HARVEST_TABLE[def.actionId.slice(6) as ResourceType]?.domain ?? null;
}

function discoverableCardsOfEpoch(epoch: number, excludeUniqueIds: string[]): FateCardDef[] {
  return FATE_CARD_POOL.filter(
    (c) =>
      c.epoch === epoch &&
      !c.isUniqueArtifact &&
      !c.creationShopOnly &&
      !(c.unique && excludeUniqueIds.includes(c.id)),
  );
}

/**
 * Picks the Epoch-Based card a civilization discovers:
 * - Century Find (Unique Artifact) with `artifactChance`
 * - 5% "Zukunfts-Vision": one epoch ahead
 * - otherwise its own epoch (50% one epoch back when basic essentials are short)
 * Urgent needs ("Bittopfer") inject their survival cards across epochs with high weight; the civ's
 * work focus ("Was sie abbauen") weighs more as well.
 */
export function pickEpochCardForCiv(rng: SeededRng, ctx: CardDiscoveryContext): FateCardDef {
  return pickEpochCardWithReason(rng, ctx).card;
}

/** Like `pickEpochCardForCiv`, plus the concrete German prayer reason when the card answers an urgent need. */
export function pickEpochCardWithReason(rng: SeededRng, ctx: CardDiscoveryContext): { card: FateCardDef; reason?: string } {
  if (ctx.artifactChance > 0 && rng.chance(ctx.artifactChance)) {
    const artifacts = FATE_CARD_POOL.filter((c) => c.isUniqueArtifact && !ctx.excludeUniqueIds.includes(c.id));
    if (artifacts.length > 0) return { card: rng.pick(artifacts) };
  }

  const activeBoosts = SHORTAGE_CARD_BOOSTS.filter((b) => ctx.shortages.some((s) => s.startsWith(b.tag)));
  const essentialsShort = activeBoosts.some((b) => b.essential);
  const epoch = Math.max(1, Math.min(MAX_EPOCH, ctx.epoch));
  let target = epoch;
  const isVision = rng.chance(VISION_CHANCE);
  if (isVision) target = Math.min(MAX_EPOCH, epoch + 1);
  else if (essentialsShort && rng.chance(0.5)) target = Math.max(1, epoch - 1);

  // Late epochs without own cards fall back to the newest epoch that has some
  let pool = discoverableCardsOfEpoch(target, ctx.excludeUniqueIds);
  while (pool.length === 0 && target > 1) {
    target--;
    pool = discoverableCardsOfEpoch(target, ctx.excludeUniqueIds);
  }
  // Thin epochs (e.g. Ep. 4–5) are padded with the previous epoch at half weight to avoid repeats (not for visions)
  const padding =
    !isVision && pool.length < 3 && target > 1 ? discoverableCardsOfEpoch(target - 1, ctx.excludeUniqueIds) : [];
  const candidates = [...pool.map((c) => ({ c, w: 1 })), ...padding.map((c) => ({ c, w: 0.5 }))];

  // Urgent needs: card id → highest boost & its prayer reason
  const needs = new Map<string, { weight: number; reason: string }>();
  const addNeed = (cardId: string, weight: number, reason: string) => {
    const prev = needs.get(cardId);
    if (!prev || prev.weight < weight) needs.set(cardId, { weight, reason });
  };
  for (const b of activeBoosts) for (const id of b.cardIds) addNeed(id, b.weight, b.reason);
  if (ctx.needsCitySpace) addNeed(EXPAND_CITY_CARD_ID, EXPAND_CITY_BOOST, EXPAND_CITY_REASON);
  if (ctx.oreStock) {
    for (const ore of ORE_NEEDS) {
      if (epoch >= ore.minEpoch && ctx.oreStock[ore.good] < LOW_ORE_STOCK) addNeed(ore.cardId, ORE_NEED_BOOST, ore.reason);
    }
  }
  // Inject needed cards even when the civ is far beyond their epoch (a starving Ep. 4 civ still begs for water!)
  for (const id of needs.keys()) {
    const def = FATE_CARD_BY_ID.get(id);
    if (!def || candidates.some((e) => e.c.id === id)) continue;
    if (def.unique && ctx.excludeUniqueIds.includes(id)) continue;
    candidates.push({ c: def, w: 1 });
  }

  const entries = candidates.map(({ c, w }) => {
    let weight = c.category === 'risk' ? w * 0.5 : w;
    const need = needs.get(c.id);
    if (need) weight *= need.weight;
    if (ctx.focusDomain && cardDomain(c) === ctx.focusDomain) weight *= 1.6;
    return { c, weight };
  });
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let roll = rng.range(0, total);
  let picked = entries[entries.length - 1].c;
  for (const e of entries) {
    roll -= e.weight;
    if (roll <= 0) {
      picked = e.c;
      break;
    }
  }
  return { card: picked, reason: needs.get(picked.id)?.reason };
}
