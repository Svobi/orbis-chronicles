import { ARTIFACT_CATALOG, getOriginalPowerText } from '../artifacts';
import {
  Biome,
  BuildingType,
  CitizenRole,
  EverydayItemId,
  LandmarkType,
  PickupItemId,
  PlanetSize,
  PlanetType,
  ResourceType,
  Season,
  Trait,
  WonderId,
  WorldActionId,
} from '../types';

export interface WorldActionMeta {
  id: WorldActionId;
  category: 'resource' | 'terraform' | 'civ' | 'item' | 'artifact' | 'risk';
  label: string;
  shortDesc: string;
  cost: number;
  icon: string;
}

export const WORLD_ACTIONS: WorldActionMeta[] = [
  // Basic Resource & Animal Cards (affordable 6-14 ⚡ so scarcity stays strategic & fun!)
  {
    id: 'spawn_freshwater',
    category: 'resource',
    label: 'Süßwasser-Quelle',
    shortDesc: 'Erschafft eine klare Trinkwasser- & Bewässerungsquelle',
    cost: 7,
    icon: '💧',
  },
  {
    id: 'spawn_forest',
    category: 'resource',
    label: 'Urwald',
    shortDesc: 'Pflanzt dichten Nutzholz-Wald (+Holz, Harz & Feuchtigkeit)',
    cost: 8,
    icon: '🌲',
  },
  {
    id: 'spawn_berries',
    category: 'resource',
    label: 'Frucht-Hain',
    shortDesc: 'Erschafft Beeren & Wildgetreide (+Roh-Nahrung)',
    cost: 7,
    icon: '🫐',
  },
  {
    id: 'spawn_clay',
    category: 'resource',
    label: 'Lehmgrube',
    shortDesc: 'Legt fruchtbaren Ton & Lehm frei (für Keramik & Ziegel)',
    cost: 8,
    icon: '🧱',
  },
  {
    id: 'spawn_salt',
    category: 'resource',
    label: 'Salzpfanne',
    shortDesc: 'Schafft kostbares Salz (Pökeln, Käse, Seife & Elektrolyte!)',
    cost: 9,
    icon: '🧂',
  },
  {
    id: 'spawn_fiber',
    category: 'resource',
    label: 'Flachs- & Faserfeld',
    shortDesc: 'Pflanzt Flachs & Faserpflanzen für Leinen-Kleidung & Segel',
    cost: 8,
    icon: '🧵',
  },
  {
    id: 'spawn_wild_game',
    category: 'resource',
    label: 'Wild-Revier',
    shortDesc: 'Siedelt Wildtiere an (+Fleisch, warmes Pelzfell & Knochen)',
    cost: 9,
    icon: '🦌',
  },
  {
    id: 'spawn_stone',
    category: 'resource',
    label: 'Steinbruch',
    shortDesc: 'Stein-Vorkommen (birgt tief drin Smaragde, Rubine & Diamanten!)',
    cost: 10,
    icon: '🪨',
  },
  {
    id: 'spawn_herbs',
    category: 'resource',
    label: 'Heilkräuter-Wiese',
    shortDesc: 'Lässt seltene Heilkräuter für Medizin & Seuchenschutz sprießen',
    cost: 11,
    icon: '🌿',
  },
  {
    id: 'spawn_sheep',
    category: 'resource',
    label: 'Schafherde',
    shortDesc: 'Bringt sanfte Schafe (+Wolle für Winterkleidung, Milch & Fleisch)',
    cost: 12,
    icon: '🐑',
  },
  {
    id: 'spawn_cattle',
    category: 'resource',
    label: 'Rinderherde',
    shortDesc: 'Bringt Rinder (+Milch → Käse, Leder, Fleisch & Feld-Dünger)',
    cost: 13,
    icon: '🐄',
  },
  {
    id: 'spawn_fish',
    category: 'resource',
    label: 'Fisch- & Muschelbank',
    shortDesc: 'Belebt Küstenwasser (+Fisch, Lampen-Tran & seltene Perlen!)',
    cost: 11,
    icon: '🐟',
  },
  {
    id: 'spawn_bees',
    category: 'resource',
    label: 'Wildbienen-Stock',
    shortDesc: 'Honig (verdirbt nie!), Bienenwachs (Licht) & Bestäubung!',
    cost: 13,
    icon: '🐝',
  },
  {
    id: 'spawn_horses',
    category: 'resource',
    label: 'Wildpferde-Herde',
    shortDesc: 'Schnelle Reit- & Zugtiere für Handel, Leder & Erkundung',
    cost: 16,
    icon: '🐎',
  },
  {
    id: 'spawn_copper',
    category: 'resource',
    label: 'Kupferader',
    shortDesc: 'Kupfer- & Zinnerz für Bronze-Werkzeuge & spätere Stromkabel',
    cost: 14,
    icon: '🟠',
  },
  {
    id: 'spawn_iron',
    category: 'resource',
    label: 'Eisenerz-Ader',
    shortDesc: 'Wertvolles Eisenerz für Werkzeuge, Stahl & Maschinen',
    cost: 18,
    icon: '⛓️',
  },
  {
    id: 'spawn_coal',
    category: 'resource',
    label: 'Kohleflöz',
    shortDesc: 'Schwarze Steinkohle für Stahl, Dampf & Kraftwerke (+CO₂)',
    cost: 19,
    icon: '⚫',
  },
  {
    id: 'spawn_quartz',
    category: 'resource',
    label: 'Quarz-Sandbank',
    shortDesc: 'Reiner Quarz für Glas, optische Linsen & Silizium-Chips!',
    cost: 20,
    icon: '🔮',
  },
  {
    id: 'spawn_gold',
    category: 'resource',
    label: 'Gold- & Silberader',
    shortDesc: 'Edelmetall für Schmuck, Prestige, Münzen & Raumfahrt-Kontakte',
    cost: 24,
    icon: '🟡',
  },
  {
    id: 'spawn_oil',
    category: 'resource',
    label: 'Rohöl-Quelle',
    shortDesc: 'Mächtiger Treibstoff & Lampenöl für Industrie & Moderne (+CO₂)',
    cost: 26,
    icon: '🛢️',
  },
  // Terraforming & Civs
  {
    id: 'raise_mountain',
    category: 'terraform',
    label: 'Berg erheben',
    shortDesc: 'Hebt einen 3D-Berg empor (Grenze, Erz & Regenschatten)',
    cost: 22,
    icon: '⛰️',
  },
  {
    id: 'create_lake',
    category: 'terraform',
    label: 'Süßwasser-See',
    shortDesc: 'Erschafft einen großen See, bewässert Nachbarkacheln (+Fruchtbarkeit)',
    cost: 18,
    icon: '🌊',
  },
  {
    id: 'raise_island',
    category: 'terraform',
    label: 'Land anheben',
    shortDesc: 'Hebt Meeresboden zu fruchtbarem Neuland oder einer Landbrücke',
    cost: 24,
    icon: '🏝️',
  },
  {
    id: 'create_grove',
    category: 'terraform',
    label: 'Heiliger Hain',
    shortDesc: 'Landmark: zieht Pilger an (+Zufriedenheit, +Zuneigung, heilt Natur)',
    cost: 32,
    icon: '🌿',
  },
  {
    id: 'create_monolith',
    category: 'terraform',
    label: 'Uralter Monolith',
    shortDesc: 'Landmark: zieht Neugierige & Gelehrte an (+Wissen & Intelligenz)',
    cost: 38,
    icon: '🗿',
  },
  {
    id: 'bless_soil',
    category: 'terraform',
    label: 'Boden-Segen',
    shortDesc: 'Macht Zielkachel & Land-Nachbarn fruchtbar und heilt karge Böden',
    cost: 18,
    icon: '🌱',
  },
  {
    id: 'sky_rain',
    category: 'terraform',
    label: 'Himmelsregen',
    shortDesc: 'Beendet Dürren sofort, senkt CO₂ & Hitze und füllt Quellen auf',
    cost: 28,
    icon: '🌧️',
  },
  {
    id: 'call_meteor',
    category: 'terraform',
    label: 'Gezielter Meteorit',
    shortDesc: 'Erschafft einen Krater mit begrenztem Sternen-Erz auf freiem Land',
    cost: 42,
    icon: '☄️',
  },
  {
    id: 'refresh_deposit',
    category: 'resource',
    label: 'Quelle / Ader erneuern',
    shortDesc: 'Füllt eine erschöpfte oder geschrumpfte Erzmine, Quelle, Pflanze oder lebende Herde wieder auf volle Menge auf.',
    cost: 22,
    icon: '🔄',
  },
  {
    id: 'spawn_civ',
    category: 'civ',
    label: 'Neues Volk',
    shortDesc: 'Lässt 8 Pioniere eines neuen Volkes mit eigener Kultur landen',
    cost: 48,
    icon: '🚩',
  },
  {
    id: 'expand_city',
    category: 'civ',
    label: 'Stadt-Erweiterung',
    shortDesc: 'Erweitert eine angrenzende Stadt um ein Nachbar-6-Eck (+20 Bauplatz!)',
    cost: 14,
    icon: '🏘️',
  },
  // 8 Everyday Items (non-OP, 100% learnable, craftable & rare-tradable!)
  {
    id: 'give_flint',
    category: 'item',
    label: 'Feuerstein',
    shortDesc: 'Alltags-Gabe: Kälteschutz & +15 % Nahrungsverwertung',
    cost: 12,
    icon: '🔥',
  },
  {
    id: 'give_pickaxe',
    category: 'item',
    label: 'Spitzhacke',
    shortDesc: 'Alltags-Gabe: +35 % Stein- & Erzabbau',
    cost: 18,
    icon: '⛏️',
  },
  {
    id: 'give_donkey',
    category: 'item',
    label: 'Esel-Paar',
    shortDesc: 'Alltags-Gabe: 2× Traglast & +25 % Marschtempo',
    cost: 20,
    icon: '🫏',
  },
  {
    id: 'give_plow',
    category: 'item',
    label: 'Holzpflug',
    shortDesc: 'Alltags-Gabe: +25 % Feldertrag für Bauern & Sammler',
    cost: 18,
    icon: '🌾',
  },
  {
    id: 'give_cart',
    category: 'item',
    label: 'Handkarren',
    shortDesc: 'Alltags-Gabe: +20 % Transport- & Bautempo, stärkere Wege',
    cost: 22,
    icon: '🛞',
  },
  {
    id: 'give_herbal_book',
    category: 'item',
    label: 'Kräuterbuch',
    shortDesc: 'Alltags-Gabe: +10 Gesundheit & längeres Leben',
    cost: 24,
    icon: '📖',
  },
  {
    id: 'give_sail',
    category: 'item',
    label: 'Segel-Prototyp',
    shortDesc: 'Alltags-Gabe: Stärkt Fernhandel & Diplomatie zwischen Völkern',
    cost: 26,
    icon: '⛵',
  },
  {
    id: 'give_steam_valve',
    category: 'item',
    label: 'Dampfventil',
    shortDesc: 'Alltags-Gabe: +22 % Werkstatt- & Bauleistung (leichtes CO₂)',
    cost: 30,
    icon: '🔧',
  },
  // Artifact Vault Placement + Legacy 7 Artifact Actions
  {
    id: 'deploy_artifact',
    category: 'artifact',
    label: 'Epochen-Artefakt einsetzen',
    shortDesc: 'Platziert ein entdecktes Unikat aus deiner Artefakt-Kammer auf einer freien Landkachel',
    cost: 0,
    icon: '✨',
  },
  ...ARTIFACT_CATALOG.filter((art) => art.actionId).map((art): WorldActionMeta => ({
    id: art.actionId!,
    category: 'artifact',
    label: art.label,
    shortDesc: `Legendäres Unikat: ${getOriginalPowerText(art)}`,
    cost: art.cost,
    icon: art.icon,
  })),
  // 3 Dark Fate Risk Cards (instant, free, award immediate World Points!)
  {
    id: 'risk_drought',
    category: 'risk',
    label: 'Dunkles Schicksal: Dürre',
    shortDesc: 'Sofort +32 ⚡ — aber 2 Jahre Dürre fordern deine Völker heraus!',
    cost: 0,
    icon: '☀️',
  },
  {
    id: 'risk_storm',
    category: 'risk',
    label: 'Dunkles Schicksal: Unwetter',
    shortDesc: 'Sofort +36 ⚡ — aber 2 Jahre Stürme bremsen Reisen & Ernten!',
    cost: 0,
    icon: '⛈️',
  },
  {
    id: 'risk_raiders',
    category: 'risk',
    label: 'Dunkles Schicksal: Plünderer',
    shortDesc: 'Sofort +42 ⚡ — aber unruhige Banditen überfallen Vorräte!',
    cost: 0,
    icon: '🏴‍☠️',
  },
  // Phase 6A: Space / Lunar cards (played on the Moon or anywhere — see FateCardDef.targetScope)
  {
    id: 'spawn_helium3',
    category: 'resource',
    label: 'Helium-3-Ader',
    shortDesc: 'Legt eine reiche Helium-3-Ader im Mond-Regolith frei',
    cost: 22,
    icon: '⚡',
  },
  {
    id: 'spawn_lunar_titanium',
    category: 'resource',
    label: 'Mond-Titan-Kamm',
    shortDesc: 'Hebt einen titanreichen Kraterkamm empor (Hüllenplatten!)',
    cost: 20,
    icon: '🛡️',
  },
  {
    id: 'supply_capsule',
    category: 'item',
    label: 'Versorgungskapsel',
    shortDesc: 'Wirft Lebenserhaltung, Wasser & Proviant über einer Mond-Kolonie ab',
    cost: 18,
    icon: '📦',
  },
  {
    id: 'observatory_lens',
    category: 'item',
    label: 'Observatoriums-Linse',
    shortDesc: 'Schärft alle Mond-Observatorien: +40 % Scan-Fortschritt',
    cost: 24,
    icon: '🔭',
  },
  // Phase 6C: Interstellar cards
  {
    id: 'spawn_water_ice',
    category: 'resource',
    label: 'Eis-Komet',
    shortDesc: 'Ein Eis-Komet schlägt ein und hinterlässt ein Wassereis-Feld',
    cost: 16,
    icon: '☄️',
  },
  {
    id: 'drive_breakthrough',
    category: 'item',
    label: 'Antriebs-Durchbruch',
    shortDesc: '+8 % Raumfahrt (oder Xeno-Technologie) für die fortschrittlichste Zivilisation',
    cost: 22,
    icon: '🧪',
  },
  {
    id: 'first_contact_signal',
    category: 'civ',
    label: 'Erstkontakt-Signal',
    shortDesc: 'Entdeckt das nächste Nachbarsystem & stellt friedlichen Erstkontakt her',
    cost: 26,
    icon: '📡',
  },
  // Phase 6D: Megastructures & Transcendence cards
  {
    id: 'dyson_spark',
    category: 'terraform',
    label: 'Dyson-Funke',
    shortDesc: '+30 % Fortschritt für ein aktives Megaprojekt (oder startet Dyson-Schwarm)',
    cost: 30,
    icon: '🌌',
  },
  {
    id: 'star_seed',
    category: 'terraform',
    label: 'Sternensaat',
    shortDesc: 'Hebt das Terraforming des betrachteten Exoplaneten um +35 % an',
    cost: 28,
    icon: '🌱',
  },
  {
    id: 'builders_echo',
    category: 'civ',
    label: 'Echo der Erbauer',
    shortDesc: '+12 % auf alle 4 Raumfahrt-Meisterschaften & +15 Zufriedenheit überall',
    cost: 34,
    icon: '✴️',
  },
];

export const ACTION_BY_ID = new Map<WorldActionId, WorldActionMeta>(
  WORLD_ACTIONS.map((a) => [a.id, a]),
);

export const PLANET_TYPES: {
  id: PlanetType;
  label: string;
  desc: string;
  icon: string;
}[] = [
  { id: 'earthlike', label: 'Erdähnlich', desc: 'Ausgewogene Kontinente, Ozeane, Wälder & Polkappen', icon: '🌍' },
  { id: 'archipelago', label: 'Insel-Archipel', desc: 'Viele fruchtbare Inseln inmitten weiter Meere', icon: '🏝️' },
  { id: 'desert', label: 'Wüstenwelt', desc: 'Trockene Dünen, wertvolle Oasen & harte Sonne', icon: '🏜️' },
  { id: 'ice', label: 'Eiswelt', desc: 'Kühle Tundra, schneebedeckte Höhen & fruchtbarer Äquator', icon: '❄️' },
  { id: 'volcanic', label: 'Vulkan-Urwelt', desc: 'Raues Basaltland, reiche Erze & fruchtbare Ascheböden', icon: '🌋' },
];

export interface PlanetSizeMeta {
  id: PlanetSize;
  label: string;
  icon: string;
  frequency: number;
  tileCount: number;
  radius: number;
  areaBadge: string;
  desc: string;
}

export const PLANET_SIZES: PlanetSizeMeta[] = [
  {
    id: 'small',
    label: 'Klein',
    icon: '🪨',
    frequency: 16,
    tileCount: 2562,
    radius: 10.0,
    areaBadge: 'Basis',
    desc: 'Kompakt & schnell',
  },
  {
    id: 'normal',
    label: 'Normal',
    icon: '🌍',
    frequency: 18,
    tileCount: 3242,
    radius: 11.25,
    areaBadge: '+26 %',
    desc: 'Ausgewogen (Standard)',
  },
  {
    id: 'large',
    label: 'Groß',
    icon: '🪐',
    frequency: 20,
    tileCount: 4002,
    radius: 12.5,
    areaBadge: '+56 %',
    desc: 'Weite Kontinente',
  },
];

export const BIOME_LABELS: Record<Biome, string> = {
  deep_ocean: 'Tiefsee',
  ocean: 'Küstengewässer',
  beach: 'Küste / Strand',
  grassland: 'Fruchtbare Ebene',
  forest: 'Waldland',
  savanna: 'Steppe / Savanne',
  desert: 'Wüste',
  tundra: 'Tundra',
  snow: 'Eis & Schnee',
  mountain: 'Hochgebirge',
  volcanic: 'Vulkanland',
  lunar_regolith: 'Mond-Regolith',
  lunar_maria: 'Mondmeer (Basalt)',
  lunar_crater: 'Mondkrater',
  ares_rust: 'Rostwüste (Ares-IV)',
  pyros_basalt: 'Glutbasalt (Pyros)',
  kryos_ice: 'Ewiges Eis (Kryos-II)',
};

export const RESOURCE_LABELS: Record<ResourceType, string> = {
  none: 'Keine',
  freshwater: '💧 Süßwasser-Quelle',
  berries: '🫐 Beeren & Wildgetreide',
  forest: '🌲 Nutzholz-Wald',
  herbs: '🌿 Heilkräuter-Wiese',
  fiber: '🧵 Flachs & Faserpflanzen',
  cattle: '🐄 Rinderherde (Milch/Leder)',
  sheep: '🐑 Schafherde (Wolle/Milch)',
  wild_game: '🦌 Wild & Pelztiere',
  fish: '🐟 Fisch- & Muschelbank',
  bees: '🐝 Wildbienen (Honig/Wachs)',
  horses: '🐎 Wildpferde',
  stone: '🪨 Steinbruch (birgt Edelsteine!)',
  clay: '🧱 Lehmgrube',
  salt: '🧂 Salzpfanne / Steinsalz',
  quartz: '🔮 Quarz-Sandbank',
  copper: '🟠 Kupfer- & Zinnader',
  iron: '⛓️ Eisenerz',
  gold: '🟡 Gold- & Silberader',
  coal: '⚫ Kohleflöz',
  oil: '🛢️ Rohöl / Bitumen',
  crystal: '💠 Äther-Kristalle',
  starmetal: '✨ Sternen-Erz (begrenzt!)',
  helium3: '⚡ Helium-3 (Fusions-Treibstoff)',
  lunar_titanium: '🛡️ Mond-Titan',
  water_ice: '🧊 Wassereis-Feld',
  dark_crystal: '🔷 Dunkler Kristall',
  xeno_relic: '🏛️ Xeno-Reliktstätte',
  exotic_matter: '🌀 Exotische Materie',
};

export const LANDMARK_LABELS: Record<LandmarkType, string> = {
  none: 'Keines',
  mountain_peak: 'Erhabener Gipfel',
  freshwater_lake: 'Süßwasser-See',
  sacred_grove: 'Heiliger Hain',
  ancient_monolith: 'Uralter Monolith',
  volcano: 'Vulkan',
  crashed_ship: 'Raumschiff-Wrack',
  meteor_crater: 'Meteoriten-Krater',
  ancient_ruin: 'Überwucherte Ruine',
};

export const TRAIT_META: Record<Trait, { label: string; desc: string; color: string }> = {
  curious: { label: 'Neugierig', desc: 'Erkundet gern & lernt schneller an Monolithen', color: 'text-sky-300' },
  industrious: { label: 'Fleißig', desc: '+25 % Sammel- & Bautempo', color: 'text-amber-300' },
  peaceful: { label: 'Friedfertig', desc: 'Hohe Grundzufriedenheit & stärkt Harmonie', color: 'text-emerald-300' },
  nature_lover: { label: 'Naturfreund', desc: 'Liebt Wälder & Heilige Haine', color: 'text-lime-300' },
  visionary: { label: 'Visionär', desc: 'Hohe Intelligenz & bringt Wissens-Impulse', color: 'text-violet-300' },
  brave: { label: 'Mutig', desc: 'Erkundet ferne Kacheln & Berge', color: 'text-rose-300' },
  frugal: { label: 'Genügsam', desc: 'Verbraucht weniger Nahrung', color: 'text-teal-300' },
  resilient: { label: 'Robust', desc: 'Längere Lebenserwartung & gute Gesundheit', color: 'text-orange-300' },
};

export const ROLE_LABELS: Record<CitizenRole, string> = {
  gatherer: 'Sammler',
  farmer: 'Bauer',
  lumberjack: 'Holzfäller',
  miner: 'Bergmann',
  builder: 'Baumeister',
  scholar: 'Gelehrter',
  trader: 'Händler',
  guard: 'Wache',
  herder: 'Hirte & Imker',
  artisan: 'Handwerker',
  healer: 'Heiler',
};

export const BUILDING_LABELS: Record<BuildingType, string> = {
  campfire: 'Lagerfeuer',
  hut: 'Wohnhütte',
  farm: 'Kornfeld',
  lumber_camp: 'Holzlager',
  granary: 'Vorratskammer',
  workshop: 'Werkstatt',
  library: 'Wissenshalle',
  stone_house: 'Steinhaus',
  temple: 'Tempel',
  factory: 'Fabrik',
  skyscraper: 'Hochhaus',
  solar_park: 'Solarpark',
  dome: 'Zukunfts-Kuppel',
  spaceport: 'Raumhafen',
  pasture: 'Viehzucht-Gehege',
  apiary: 'Imkerei',
  forestry: 'Baumschule',
};

/** Bauplatz (Space Points) each settlement hex provides — core tile + every expanded district hex. */
export const HEX_SPACE_CAPACITY = 20;

/** Space footprint (1..8) of each building, by size & complexity. */
export const BUILDING_SPACE_COST: Record<BuildingType, number> = {
  campfire: 1,
  hut: 2,
  apiary: 2,
  farm: 3,
  lumber_camp: 3,
  granary: 3,
  stone_house: 3,
  pasture: 3,
  forestry: 3,
  workshop: 4,
  library: 4,
  temple: 5,
  factory: 6,
  solar_park: 6,
  skyscraper: 7,
  dome: 7,
  spaceport: 8,
};

/** Space footprint (5..10) of each World Wonder — later & harder wonders are bigger. */
export const WONDER_SPACE_COST: Record<WonderId, number> = {
  stone_circle: 5,
  great_library: 6,
  world_expo_tower: 7,
  eco_arboretum: 8,
  orbital_ring_gate: 10,
};

export const ITEM_META: Record<EverydayItemId, { label: string; icon: string; desc: string }> = {
  flint: { label: 'Feuerstein', icon: '🔥', desc: 'Wärme in kalten Wintern & +15 % Nahrungsverwertung' },
  pickaxe: { label: 'Spitzhacke', icon: '⛏️', desc: '+35 % Abbau von Stein & Erz' },
  donkey: { label: 'Esel', icon: '🫏', desc: 'Verdoppelt Traglast & +25 % Marschtempo' },
  plow: { label: 'Holzpflug', icon: '🌾', desc: '+25 % Ernteertrag für Bauern & Sammler' },
  cart: { label: 'Handkarren', icon: '🛞', desc: '+20 % Transport- & Bautempo, stärkere Straßen' },
  herbal_book: { label: 'Kräuterbuch', icon: '📖', desc: '+10 Gesundheit & längere Lebenserwartung' },
  sail: { label: 'Segel', icon: '⛵', desc: 'Beschleunigt Fernhandel & Völker-Verständigung' },
  steam_valve: { label: 'Dampfventil', icon: '🔧', desc: '+22 % Werkstatt- & Bauleistung' },
};

export const PICKUP_META: Record<PickupItemId, { label: string; icon: string; desc: string }> = ITEM_META;

export const SEASON_LABELS: Record<Season, { label: string; icon: string }> = {
  spring: { label: 'Frühling', icon: '🌱' },
  summer: { label: 'Sommer', icon: '☀️' },
  autumn: { label: 'Herbst', icon: '🍂' },
  winter: { label: 'Winter', icon: '❄️' },
};

/** Highest reachable epoch (Phase 6: Weltraum-Epochen 6 → 10). */
export const MAX_EPOCH = 10;

export const EPOCH_NAMES = [
  'Urzeit',
  'Agrarzeit',
  'Antike & Städte',
  'Industriezeit',
  'Moderne',
  'Raumfahrt',
  'Interplanetar',
  'Interstellar',
  'Galaktische Ära',
  'Transzendenz',
];
