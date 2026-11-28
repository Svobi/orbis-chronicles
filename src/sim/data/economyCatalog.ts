import { AlienTechFragmentId, Civilization, GoodId, GoodsStock, MasteryDomainId, MasteryMap, ResourceType } from '../types';

export type GoodCategory = 'basic' | 'animal_nature' | 'craft' | 'metal_fuel' | 'luxury' | 'space' | 'xeno';

export interface GoodMeta {
  id: GoodId;
  label: string;
  icon: string;
  category: GoodCategory;
  /** Fraction that spoils per year without preservation (0 = never spoils) */
  spoilRate: number;
  /** Relative barter trade value */
  tradeValue: number;
  isFood?: boolean;
  isPreservedFood?: boolean;
  isFuel?: boolean;
  /** CO2 units emitted when burned/consumed */
  co2PerUnit?: number;
}

export const GOOD_CATEGORY_LABELS: Record<GoodCategory, { label: string; icon: string }> = {
  basic: { label: 'Wasser & Nahrung', icon: '🍞' },
  animal_nature: { label: 'Tiere & Naturstoffe', icon: '🐄' },
  craft: { label: 'Handwerk & Bau', icon: '🏺' },
  metal_fuel: { label: 'Metalle & Kraftstoffe', icon: '⚡' },
  luxury: { label: 'Juwelen & Luxus', icon: '💎' },
  space: { label: 'Raumfahrt', icon: '🚀' },
  xeno: { label: 'Xeno-Technologie', icon: '👽' },
};

export const GOOD_CATALOG: GoodMeta[] = [
  // Basic: Water & Food
  { id: 'water', label: 'Trinkwasser', icon: '💧', category: 'basic', spoilRate: 0, tradeValue: 2 },
  { id: 'food', label: 'Roh-Nahrung', icon: '🫐', category: 'basic', spoilRate: 0.36, tradeValue: 2, isFood: true },
  { id: 'meat', label: 'Fleisch', icon: '🥩', category: 'basic', spoilRate: 0.42, tradeValue: 3, isFood: true },
  { id: 'fish_food', label: 'Fisch', icon: '🐟', category: 'basic', spoilRate: 0.44, tradeValue: 3, isFood: true },
  { id: 'milk', label: 'Milch', icon: '🥛', category: 'basic', spoilRate: 0.48, tradeValue: 3, isFood: true },
  { id: 'bread', label: 'Brot & Gebäck', icon: '🍞', category: 'basic', spoilRate: 0.18, tradeValue: 4, isFood: true },
  { id: 'cheese', label: 'Käse', icon: '🧀', category: 'basic', spoilRate: 0.06, tradeValue: 6, isFood: true, isPreservedFood: true },
  { id: 'salted_food', label: 'Pökel-Vorrat', icon: '🧂', category: 'basic', spoilRate: 0.04, tradeValue: 6, isFood: true, isPreservedFood: true },
  { id: 'honey', label: 'Honig', icon: '🍯', category: 'basic', spoilRate: 0, tradeValue: 7, isFood: true, isPreservedFood: true },
  { id: 'brew', label: 'Met & Gebräu', icon: '🍺', category: 'basic', spoilRate: 0.05, tradeValue: 7 },

  // Animals & Nature
  { id: 'wood', label: 'Nutz- & Brennholz', icon: '🪵', category: 'animal_nature', spoilRate: 0, tradeValue: 2, isFuel: true, co2PerUnit: 0.18 },
  { id: 'fiber_raw', label: 'Flachs & Fasern', icon: '🌾', category: 'animal_nature', spoilRate: 0.05, tradeValue: 2 },
  { id: 'wool', label: 'Schafwolle', icon: '🧶', category: 'animal_nature', spoilRate: 0, tradeValue: 4 },
  { id: 'fur', label: 'Pelz & Fell', icon: '🧥', category: 'animal_nature', spoilRate: 0, tradeValue: 5 },
  { id: 'leather', label: 'Leder', icon: '🥾', category: 'animal_nature', spoilRate: 0, tradeValue: 5 },
  { id: 'bone', label: 'Knochen & Geweih', icon: '🦴', category: 'animal_nature', spoilRate: 0, tradeValue: 3 },
  { id: 'dung', label: 'Tier-Dünger', icon: '🌱', category: 'animal_nature', spoilRate: 0.1, tradeValue: 2 },
  { id: 'wax', label: 'Bienenwachs', icon: '🕯️', category: 'animal_nature', spoilRate: 0, tradeValue: 5, isFuel: true },
  { id: 'resin', label: 'Harz & Pech', icon: '💧', category: 'animal_nature', spoilRate: 0, tradeValue: 4 },
  { id: 'herbs', label: 'Heilkräuter', icon: '🌿', category: 'animal_nature', spoilRate: 0.15, tradeValue: 4 },
  { id: 'salt', label: 'Salz', icon: '🧂', category: 'animal_nature', spoilRate: 0, tradeValue: 5 },

  // Craft & Construction
  { id: 'stone', label: 'Stein & Quader', icon: '🪨', category: 'craft', spoilRate: 0, tradeValue: 3 },
  { id: 'clay', label: 'Lehm & Ton', icon: '🧱', category: 'craft', spoilRate: 0, tradeValue: 2 },
  { id: 'pottery', label: 'Keramik & Töpfe', icon: '🏺', category: 'craft', spoilRate: 0, tradeValue: 6 },
  { id: 'bricks', label: 'Gebrannte Ziegel', icon: '🧱', category: 'craft', spoilRate: 0, tradeValue: 7 },
  { id: 'clothing', label: 'Kleidung', icon: '👕', category: 'craft', spoilRate: 0, tradeValue: 7 },
  { id: 'furniture', label: 'Holzmöbel', icon: '🪑', category: 'craft', spoilRate: 0, tradeValue: 8 },
  { id: 'paper', label: 'Papier & Rollen', icon: '📜', category: 'craft', spoilRate: 0, tradeValue: 8 },
  { id: 'soap', label: 'Seife', icon: '🧼', category: 'craft', spoilRate: 0, tradeValue: 7 },
  { id: 'medicine', label: 'Heilmedizin', icon: '🧪', category: 'craft', spoilRate: 0.08, tradeValue: 10 },
  { id: 'quartz', label: 'Quarzsand', icon: '🔮', category: 'craft', spoilRate: 0, tradeValue: 5 },
  { id: 'glass', label: 'Glas & Fenster', icon: '🪟', category: 'craft', spoilRate: 0, tradeValue: 10 },
  { id: 'lenses', label: 'Optische Linsen', icon: '🔍', category: 'craft', spoilRate: 0, tradeValue: 15 },

  // Metals, Fuels & High-Tech
  { id: 'charcoal', label: 'Holzkohle', icon: '🔥', category: 'metal_fuel', spoilRate: 0, tradeValue: 4, isFuel: true, co2PerUnit: 0.35 },
  { id: 'copper', label: 'Kupfer & Bronze', icon: '🟠', category: 'metal_fuel', spoilRate: 0, tradeValue: 6 },
  { id: 'metal', label: 'Eisenerz / Eisen', icon: '⛓️', category: 'metal_fuel', spoilRate: 0, tradeValue: 7 },
  { id: 'tools', label: 'Werkzeuge', icon: '🛠️', category: 'metal_fuel', spoilRate: 0, tradeValue: 10 },
  { id: 'steel', label: 'Stahl', icon: '⚙️', category: 'metal_fuel', spoilRate: 0, tradeValue: 14 },
  { id: 'coal', label: 'Steinkohle', icon: '⚫', category: 'metal_fuel', spoilRate: 0, tradeValue: 6, isFuel: true, co2PerUnit: 1.1 },
  { id: 'oil', label: 'Rohöl', icon: '🛢️', category: 'metal_fuel', spoilRate: 0, tradeValue: 10, isFuel: true, co2PerUnit: 1.4 },
  { id: 'lamp_oil', label: 'Tran & Lampenöl', icon: '🪔', category: 'metal_fuel', spoilRate: 0, tradeValue: 6, isFuel: true, co2PerUnit: 0.25 },
  { id: 'biofuel', label: 'Bio-Kraftstoff', icon: '🌿', category: 'metal_fuel', spoilRate: 0, tradeValue: 12, isFuel: true, co2PerUnit: 0.1 },
  { id: 'electricity', label: 'Strom / Energie', icon: '⚡', category: 'metal_fuel', spoilRate: 0.4, tradeValue: 14, isFuel: true },
  { id: 'electronics', label: 'Silizium-Chips', icon: '💾', category: 'metal_fuel', spoilRate: 0, tradeValue: 22 },
  { id: 'hydrogen', label: 'Wasserstoff', icon: '🔋', category: 'metal_fuel', spoilRate: 0.05, tradeValue: 26, isFuel: true, co2PerUnit: -0.5 },
  { id: 'starmetal', label: 'Sternen-Erz', icon: '✨', category: 'metal_fuel', spoilRate: 0, tradeValue: 30 },

  // Precious Gems & Luxury
  { id: 'gold', label: 'Gold & Silber', icon: '🟡', category: 'luxury', spoilRate: 0, tradeValue: 18 },
  { id: 'gemstone', label: 'Smaragde & Juwelen', icon: '💚', category: 'luxury', spoilRate: 0, tradeValue: 20 },
  { id: 'ruby', label: 'Rubine', icon: '♦️', category: 'luxury', spoilRate: 0, tradeValue: 24 },
  { id: 'diamond', label: 'Diamanten', icon: '💎', category: 'luxury', spoilRate: 0, tradeValue: 28 },
  { id: 'pearl', label: 'Perlen', icon: '🦪', category: 'luxury', spoilRate: 0, tradeValue: 16 },
  { id: 'porcelain', label: 'Porzellan', icon: '🍶', category: 'luxury', spoilRate: 0, tradeValue: 18 },
  { id: 'jewelry', label: 'Juwelenschmuck', icon: '💍', category: 'luxury', spoilRate: 0, tradeValue: 30 },
  { id: 'precision_optics', label: 'Diamant-/Rubin-Optik', icon: '🔬', category: 'luxury', spoilRate: 0, tradeValue: 34 },

  // Phase 6A: Space goods (Mond & Orbit)
  { id: 'rocket_fuel', label: 'H₂-Raketentreibstoff', icon: '🚀', category: 'space', spoilRate: 0.03, tradeValue: 28 },
  { id: 'hull_plating', label: 'Titan-Hülle', icon: '🛡️', category: 'space', spoilRate: 0, tradeValue: 36 },
  { id: 'life_support', label: 'Lebenserhaltung', icon: '🫁', category: 'space', spoilRate: 0.02, tradeValue: 30 },
  { id: 'helium3', label: 'Helium-3', icon: '⚡', category: 'space', spoilRate: 0, tradeValue: 32 },
  { id: 'lunar_titanium', label: 'Mond-Titan', icon: '🔩', category: 'space', spoilRate: 0, tradeValue: 26 },
  { id: 'water_ice', label: 'Wassereis', icon: '🧊', category: 'space', spoilRate: 0, tradeValue: 8 },
  // Phase 6B: Interplanetary & xeno goods
  { id: 'fusion_cell', label: 'Fusionszelle', icon: '⚛️', category: 'space', spoilRate: 0, tradeValue: 48 },
  { id: 'dark_crystal', label: 'Dunkler Kristall', icon: '🔷', category: 'space', spoilRate: 0, tradeValue: 44 },
  { id: 'quantum_core', label: 'Quanten-Kern', icon: '💠', category: 'space', spoilRate: 0, tradeValue: 60 },
  { id: 'alien_alloy', label: 'Alien-Legierung', icon: '🛸', category: 'xeno', spoilRate: 0, tradeValue: 55 },
  // Phase 6C: Interstellar & xeno goods
  { id: 'exotic_matter', label: 'Exotische Materie', icon: '🌀', category: 'xeno', spoilRate: 0, tradeValue: 70 },
  { id: 'warp_core', label: 'Sprung-Kern', icon: '🌌', category: 'xeno', spoilRate: 0, tradeValue: 90 },
  { id: 'terraform_seed', label: 'Terraform-Saat', icon: '🌱', category: 'xeno', spoilRate: 0, tradeValue: 65 },
  { id: 'xeno_luxury', label: 'Fremdwelt-Kostbarkeit', icon: '✨', category: 'xeno', spoilRate: 0, tradeValue: 50 },
];

export const GOOD_BY_ID = new Map<GoodId, GoodMeta>(GOOD_CATALOG.map((g) => [g.id, g]));

export const FOOD_GOOD_IDS: GoodId[] = GOOD_CATALOG.filter((g) => g.isFood).map((g) => g.id);

export interface MasteryTierDef {
  threshold: number;
  label: string;
  unlockDesc: string;
}

export interface MasteryDomainMeta {
  id: MasteryDomainId;
  label: string;
  icon: string;
  tiers: [MasteryTierDef, MasteryTierDef, MasteryTierDef, MasteryTierDef];
  failureThought: string;
}

export const MASTERY_DOMAINS: MasteryDomainMeta[] = [
  {
    id: 'water_craft',
    label: 'Wasser & Hydrologie',
    icon: '💧',
    tiers: [
      { threshold: 0, label: 'Trinkwasser', unlockDesc: 'Einfaches Schöpfen (hoher Verlust)' },
      { threshold: 30, label: 'Bewässerung', unlockDesc: 'Felder gießen (+Ertrag)' },
      { threshold: 60, label: 'Kühlung & Aquädukte', unlockDesc: 'Kühlt heiße Siedlungen' },
      { threshold: 85, label: 'Wasserstoff', unlockDesc: 'Elektrolyse → sauberer Kraftstoff (Ep. 5+)' },
    ],
    failureThought: 'Unser Wassergefäß lief unterwegs fast leer — wir müssen bessere Rinnen bauen!',
  },
  {
    id: 'wood_craft',
    label: 'Holz & Forstwirtschaft',
    icon: '🪵',
    tiers: [
      { threshold: 0, label: 'Brennholz', unlockDesc: 'Rohholz & frühes Heizfeuer' },
      { threshold: 25, label: 'Holzkohle & Harz', unlockDesc: 'Früher Ofen-Kraftstoff & Pech' },
      { threshold: 55, label: 'Möbel & Papier', unlockDesc: 'Einrichtung & Schriftrollen' },
      { threshold: 85, label: 'Bio-Kraftstoff', unlockDesc: 'Holzgas & nachhaltiger Forst' },
    ],
    failureThought: 'Der erste Holzkohlenmeiler verbrannte komplett zu Asche — beim nächsten Mal dichten wir besser ab!',
  },
  {
    id: 'food_craft',
    label: 'Ackerbau & Konservierung',
    icon: '🌾',
    tiers: [
      { threshold: 0, label: 'Roh-Sammeln', unlockDesc: 'Rohe Ernte (verdirbt schnell!)' },
      { threshold: 25, label: 'Backen & Pökeln', unlockDesc: 'Brot & Salz-Konservierung' },
      { threshold: 55, label: 'Brauerei & Düngung', unlockDesc: 'Met/Gebräu & Dung-Ackerbau' },
      { threshold: 85, label: 'Agrarwissenschaft', unlockDesc: 'Spitzenertrag & +Lebensdauer' },
    ],
    failureThought: 'Ein Teil der Ernte verdarb in der feuchten Grube — wir brauchen dringend Salz und Töpfe!',
  },
  {
    id: 'husbandry_craft',
    label: 'Tierhaltung & Imkerei',
    icon: '🐄',
    tiers: [
      { threshold: 0, label: 'Wilde Jagd', unlockDesc: 'Fleisch, Fell & Knochen' },
      { threshold: 25, label: 'Melken & Scheren', unlockDesc: 'Milch, Wolle & gezähmte Tiere' },
      { threshold: 55, label: 'Käserei & Imkerei', unlockDesc: 'Käse (+Salz), Leder & Honig/Wachs' },
      { threshold: 85, label: 'Zucht-Meisterschaft', unlockDesc: 'Nachhaltige Herden & 2× Ertrag' },
    ],
    failureThought: 'Die scheue Herde riss wieder aus — mit Geduld zähmen wir sie eines Tages!',
  },
  {
    id: 'salt_craft',
    label: 'Salz & Chemie',
    icon: '🧂',
    tiers: [
      { threshold: 0, label: 'Rohsalz', unlockDesc: 'Mühsames Salzkratzen' },
      { threshold: 25, label: 'Pökelsalz', unlockDesc: 'Haltbare Winter-Vorräte' },
      { threshold: 55, label: 'Seife & Gerben', unlockDesc: 'Hygiene (+Gesundheit) & Leder' },
      { threshold: 85, label: 'Elektrolyte', unlockDesc: 'Beschleunigt Wasserstoff & Chemie' },
    ],
    failureThought: 'Der Regen wusch unsere erste Salzpfanne aus — wir müssen flachere Becken anlegen!',
  },
  {
    id: 'textile_craft',
    label: 'Textil & Kleidung',
    icon: '🧵',
    tiers: [
      { threshold: 0, label: 'Grobe Felle', unlockDesc: 'Einfacher Kälteschutz' },
      { threshold: 25, label: 'Weberei', unlockDesc: 'Warme Woll- & Leinenkleidung' },
      { threshold: 55, label: 'Feintuch & Segel', unlockDesc: 'Komfort & Fernhandel' },
      { threshold: 85, label: 'Hightech-Fasern', unlockDesc: 'Schutzanzüge & Weltraumtuch' },
    ],
    failureThought: 'Die groben Fäden rissen am Webrahmen — bald meistern wir feinere Knoten!',
  },
  {
    id: 'stone_craft',
    label: 'Steinmetz & Juwelen',
    icon: '💎',
    tiers: [
      { threshold: 0, label: 'Bruchstein', unlockDesc: 'Grobe Steine (viel Ausschuss)' },
      { threshold: 25, label: 'Quader & Funde', unlockDesc: 'Smaragde, Rubine & Diamanten im Fels!' },
      { threshold: 55, label: 'Juwelenschleifen', unlockDesc: 'Schmuck (+Prestige) & Zement' },
      { threshold: 85, label: 'Diamant- & Rubin-Optik', unlockDesc: 'Präzisionsbohrer & Laser-Optik' },
    ],
    failureThought: 'Der rohe Felsblock zersprang in tausend Splitter — aber da glitzerte etwas im Gestein!',
  },
  {
    id: 'ceramic_craft',
    label: 'Lehm & Keramik',
    icon: '🏺',
    tiers: [
      { threshold: 0, label: 'Rohton', unlockDesc: 'Rissige, brüchige Gefäße' },
      { threshold: 25, label: 'Töpferware', unlockDesc: 'Schützt Nahrung & Wasser vor Verderb' },
      { threshold: 55, label: 'Gebrannte Ziegel', unlockDesc: 'Stabile Steinhäuser & Tempel' },
      { threshold: 85, label: 'Porzellan & Hitzeschutz', unlockDesc: 'Edler Export & Raumfahrt-Kacheln' },
    ],
    failureThought: 'Unsere ersten Töpfe barsten im Brennofen — die Hitze war noch ungleichmäßig!',
  },
  {
    id: 'metal_craft',
    label: 'Metallurgie & Schmiede',
    icon: '⛏️',
    tiers: [
      { threshold: 0, label: 'Kalt-Hämmern', unlockDesc: 'Viel Schlacke, kaum Metall' },
      { threshold: 30, label: 'Bronze-Werkzeuge', unlockDesc: 'Kupfer + Holzkohle → Werkzeuge' },
      { threshold: 55, label: 'Eisen & Stahl', unlockDesc: 'Eisen + Kohle → Stahl (Ep. 4)' },
      { threshold: 85, label: 'Sternen-Legierungen', unlockDesc: 'Präzisionsmetall & Raumfahrt' },
    ],
    failureThought: 'Unser erster Schmelzversuch ergab fast nur Schlacke — wir brauchen heißere Holzkohle!',
  },
  {
    id: 'medicine_craft',
    label: 'Heilkunst & Medizin',
    icon: '🌿',
    tiers: [
      { threshold: 0, label: 'Kräutersud', unlockDesc: 'Schwache Hausmittel' },
      { threshold: 30, label: 'Heiltränke', unlockDesc: 'Kräuter + Wasser/Honig → Medizin' },
      { threshold: 60, label: 'Hygiene & Seife', unlockDesc: 'Schützt ganze Städte vor Seuchen' },
      { threshold: 85, label: 'Moderne Pharmazie', unlockDesc: 'Hohe Lebenserwartung & Immunität' },
    ],
    failureThought: 'Der bittere Kräutersud half kaum — wir notieren die richtige Mischung für das nächste Mal!',
  },
  {
    id: 'optics_craft',
    label: 'Quarz, Glas & Chips',
    icon: '🔮',
    tiers: [
      { threshold: 0, label: 'Schleifsand', unlockDesc: 'Trübe Glasschlacke' },
      { threshold: 25, label: 'Glas & Fenster', unlockDesc: 'Helle, warme Häuser (+Komfort)' },
      { threshold: 55, label: 'Optische Linsen', unlockDesc: 'Teleskope & +Bildung/Forschung' },
      { threshold: 85, label: 'Silizium-Chips', unlockDesc: 'Computer, Solar & Satelliten (Ep. 5+)' },
    ],
    failureThought: 'Das geschmolzene Quarzglas blieb trüb und voller Blasen — wir lernen aus jedem Brand!',
  },
  {
    id: 'energy_craft',
    label: 'Licht, Kraftstoff & Energie',
    icon: '⚡',
    tiers: [
      { threshold: 0, label: 'Feuer & Wachs', unlockDesc: 'Fackeln, Kerzen & Tranlampen' },
      { threshold: 25, label: 'Holzkohle & Öl-Licht', unlockDesc: 'Bessere Wärme & Lampenöl' },
      { threshold: 55, label: 'Dampf & Stromnetze', unlockDesc: 'Kohle/Öl + Kupfer → Strom (+CO₂!)' },
      { threshold: 85, label: 'Saubere Kraftstoffe', unlockDesc: 'Solar + Wasserstoff (0 CO₂!)' },
    ],
    failureThought: 'Die erste Öllampe rußte stark und flackerte aus — doch das Prinzip funktioniert!',
  },
  // Phase 6A: Stars domains
  {
    id: 'astro_craft',
    label: 'Raumfahrt & Antrieb',
    icon: '🚀',
    tiers: [
      { threshold: 0, label: 'Chemische Raketen', unlockDesc: 'H₂-Raketen (hohe Fehlstartquote!)' },
      { threshold: 30, label: 'Mond-Pendel', unlockDesc: 'Zuverlässige Flüge & Orbitalwerft' },
      { threshold: 55, label: 'Fusionsantrieb', unlockDesc: 'Helium-3-Triebwerke (Ep. 7)' },
      { threshold: 85, label: 'Sprung-Navigation', unlockDesc: 'Präzise Tiefraum-Kurse' },
    ],
    failureThought: 'Die erste Rakete zerbrach in 40 km Höhe — die Ingenieure sammeln jede Schraube ein!',
  },
  {
    id: 'colony_craft',
    label: 'Astro-Kolonisation & Lebenserhaltung',
    icon: '🛖',
    tiers: [
      { threshold: 0, label: 'Notunterkunft', unlockDesc: 'Lecks & hoher Verbrauch' },
      { threshold: 25, label: 'Druckkuppel', unlockDesc: 'Stabile Mond-Kuppeln' },
      { threshold: 55, label: 'Hydroponik', unlockDesc: 'Kolonie erzeugt eigene Nahrung' },
      { threshold: 85, label: 'Selbstversorgende Stadt', unlockDesc: 'Kolonie wird eigenständig' },
    ],
    failureThought: 'Ein Riss in der Mondkuppel — drei Siedler mussten in die Notschleuse.',
  },
  // Phase 6B: Stars domains
  {
    id: 'xeno_craft',
    label: 'Xeno-Technologie',
    icon: '👽',
    tiers: [
      { threshold: 0, label: 'Relikte bergen', unlockDesc: 'Gefährliche Ausgrabungen (Unfälle!)' },
      { threshold: 25, label: 'Fragmente deuten', unlockDesc: 'Sichere Grabungen & erste Alien-Fragmente' },
      { threshold: 55, label: 'Reverse-Engineering', unlockDesc: 'Fremde Bauteile nachbauen' },
      { threshold: 85, label: 'Synthese', unlockDesc: 'Eigene Alien-Legierung herstellen' },
    ],
    failureThought: 'Ein fremdes Artefakt entlud sich mit grellem Blitz — die Grabungsmannschaft wich zurück!',
  },
  {
    id: 'terraform_craft',
    label: 'Planeten-Terraforming',
    icon: '🌱',
    tiers: [
      { threshold: 0, label: 'Mikroben-Versuche', unlockDesc: 'Erste Algen in Druckbehältern' },
      { threshold: 30, label: 'Atmosphären-Impfung', unlockDesc: 'Treibhausgase & Sauerstoff-Algen' },
      { threshold: 60, label: 'Klima-Ingenieurswesen', unlockDesc: 'Spiegel, Polkappen & Ozeane' },
      { threshold: 85, label: 'Lebende Welt', unlockDesc: 'Ein Exoplanet wird atembar' },
    ],
    failureThought: 'Die Algenkultur erfror in der dünnen Atmosphäre — die Biologen züchten robustere Stämme.',
  },
];

export const MASTERY_BY_ID = new Map<MasteryDomainId, MasteryDomainMeta>(
  MASTERY_DOMAINS.map((m) => [m.id, m]),
);

/**
 * Realistic evolution ceiling per Epoch: a Stone Age tribe cannot master cooling or hydrogen.
 * Every Epoch N → N+1 blocker in evaluateEpochBlockers stays <= getMasteryCapForEpoch(N).
 */
export function getMasteryCapForEpoch(epoch: number): number {
  if (epoch <= 1) return 30;
  if (epoch === 2) return 48;
  if (epoch === 3) return 65;
  if (epoch === 4) return 82;
  return 100;
}

export function createInitialMastery(): MasteryMap {
  return {
    water_craft: 0,
    wood_craft: 0,
    food_craft: 0,
    husbandry_craft: 0,
    salt_craft: 0,
    textile_craft: 0,
    stone_craft: 0,
    ceramic_craft: 0,
    metal_craft: 0,
    medicine_craft: 0,
    optics_craft: 0,
    energy_craft: 0,
    astro_craft: 0,
    colony_craft: 0,
    xeno_craft: 0,
    terraform_craft: 0,
  };
}

/**
 * Learning-by-Doing efficiency curve!
 * - 0..24%: NEGATIVE / LOSSY yield (0.38x to 0.85x) — raw resources produce LESS than expected!
 * - 25..54%: Apprentice -> Journeyman (1.0x to 1.35x)
 * - 55..84%: Master (1.4x to 1.85x)
 * - 85..100%: Grandmaster (1.9x to 2.4x)
 */
export function getMasteryEfficiency(skill: number): number {
  const s = Math.max(0, Math.min(100, skill));
  if (s < 25) {
    return Number((0.38 + (s / 25) * 0.48).toFixed(2));
  }
  if (s < 55) {
    return Number((1.0 + ((s - 25) / 30) * 0.35).toFixed(2));
  }
  if (s < 85) {
    return Number((1.4 + ((s - 55) / 30) * 0.45).toFixed(2));
  }
  return Number((1.9 + ((s - 85) / 15) * 0.5).toFixed(2));
}

export function getMasteryStageLabel(skill: number): { label: string; colorClass: string } {
  if (skill < 25) return { label: 'Verlustreich', colorClass: 'text-rose-300 bg-rose-500/15 border-rose-400/40' };
  if (skill < 55) return { label: 'Handwerk', colorClass: 'text-amber-200 bg-amber-500/15 border-amber-400/40' };
  if (skill < 85) return { label: 'Meister', colorClass: 'text-sky-200 bg-sky-500/15 border-sky-400/40' };
  return { label: 'Vollendung', colorClass: 'text-emerald-200 bg-emerald-500/15 border-emerald-400/40' };
}

export type DepositCategory = 'plant' | 'animal' | 'ore' | 'water';

export function getDepositCategory(resource: ResourceType): DepositCategory | null {
  switch (resource) {
    case 'berries':
    case 'forest':
    case 'fiber':
    case 'herbs':
      return 'plant';
    case 'wild_game':
    case 'sheep':
    case 'cattle':
    case 'horses':
    case 'bees':
    case 'fish':
      return 'animal';
    case 'freshwater':
    case 'water_ice':
      return 'water';
    case 'stone':
    case 'clay':
    case 'salt':
    case 'copper':
    case 'iron':
    case 'coal':
    case 'quartz':
    case 'gold':
    case 'oil':
    case 'starmetal':
    case 'helium3':
    case 'lunar_titanium':
    case 'crystal':
    case 'dark_crystal':
    case 'xeno_relic':
    case 'exotic_matter':
      return 'ore';
    default:
      return null;
  }
}

const DEPOSIT_MAX_CAPACITY: Record<Exclude<ResourceType, 'none'>, number> = {
  // Plants
  forest: 75,
  berries: 55,
  fiber: 55,
  herbs: 55,
  // Animals
  bees: 55,
  fish: 55,
  cattle: 45,
  sheep: 45,
  wild_game: 45,
  horses: 45,
  // Water
  freshwater: 95,
  // Ores / Minerals / Fossils (10× reserves!)
  stone: 750,
  clay: 650,
  salt: 600,
  copper: 650,
  iron: 700,
  coal: 750,
  quartz: 650,
  gold: 500,
  oil: 650,
  starmetal: 450,
  helium3: 750,
  lunar_titanium: 700,
  crystal: 650,
  // Phase 6B: exoplanet deposits
  water_ice: 600,
  dark_crystal: 500,
  xeno_relic: 350,
  // Phase 6C: neighbor star systems
  exotic_matter: 300,
};

export interface DepositRarityMeta {
  tier: number; // 0..5
  id: 'common' | 'uncommon' | 'rare_blue' | 'rare_gold' | 'epic' | 'legendary';
  label: string;
  icon: string;
  colorHex: string;
  cardsRequired: number; // cards needed to upgrade FROM previous tier TO this tier (0, 1, 2, 4, 8, 16)
  yieldMult: number;     // 1.0, 1.6, 2.4, 3.6, 5.5, 8.5
  capMult: number;       // 1.0, 1.35, 1.75, 2.3, 3.0, 4.0
}

export const DEPOSIT_RARITY_TIERS: DepositRarityMeta[] = [
  { tier: 0, id: 'common', label: 'Gewöhnlich', icon: '⚪', colorHex: '#94a3b8', cardsRequired: 0, yieldMult: 1.0, capMult: 1.0 },
  { tier: 1, id: 'uncommon', label: 'Selten', icon: '🟢', colorHex: '#22c55e', cardsRequired: 1, yieldMult: 1.6, capMult: 1.35 },
  { tier: 2, id: 'rare_blue', label: 'Rar (Blau)', icon: '🔵', colorHex: '#38bdf8', cardsRequired: 2, yieldMult: 2.4, capMult: 1.75 },
  { tier: 3, id: 'rare_gold', label: 'Edel (Gelb)', icon: '🟡', colorHex: '#facc15', cardsRequired: 4, yieldMult: 3.6, capMult: 2.3 },
  { tier: 4, id: 'epic', label: 'Episch (Lila)', icon: '🟣', colorHex: '#c084fc', cardsRequired: 8, yieldMult: 5.5, capMult: 3.0 },
  { tier: 5, id: 'legendary', label: 'Legendär', icon: '🟠', colorHex: '#f97316', cardsRequired: 16, yieldMult: 8.5, capMult: 4.0 },
];

export const MAX_DEPOSIT_RARITY = 5;

export function getDepositRarityMeta(tier = 0): DepositRarityMeta {
  const idx = Math.max(0, Math.min(MAX_DEPOSIT_RARITY, Math.floor(tier)));
  return DEPOSIT_RARITY_TIERS[idx] ?? DEPOSIT_RARITY_TIERS[0];
}

export function getDepositMaxCapacity(resource: ResourceType, rarity = 0): number {
  if (resource === 'none') return 0;
  const base = DEPOSIT_MAX_CAPACITY[resource] ?? 60;
  if (rarity <= 0) return base;
  return Math.round(base * getDepositRarityMeta(rarity).capMult);
}

export interface DepositHarvestDef {
  deposit: ResourceType;
  primaryGood: GoodId;
  domain: MasteryDomainId;
  baseYield: number;
  depleteFactor: number;
  isAnimal?: boolean;
  renewable?: boolean;
  byProducts?: {
    good: GoodId;
    chance: number;
    amount: number;
    minSkill?: number;
    announce?: boolean;
  }[];
}

export const DEPOSIT_HARVEST_TABLE: Partial<Record<ResourceType, DepositHarvestDef>> = {
  freshwater: {
    deposit: 'freshwater',
    primaryGood: 'water',
    domain: 'water_craft',
    baseYield: 4,
    depleteFactor: 0.15,
    renewable: true,
  },
  forest: {
    deposit: 'forest',
    primaryGood: 'wood',
    domain: 'wood_craft',
    baseYield: 3,
    depleteFactor: 0.65,
    byProducts: [{ good: 'resin', chance: 0.25, amount: 1, minSkill: 20 }],
  },
  berries: {
    deposit: 'berries',
    primaryGood: 'food',
    domain: 'food_craft',
    baseYield: 3,
    depleteFactor: 0.6,
  },
  herbs: {
    deposit: 'herbs',
    primaryGood: 'herbs',
    domain: 'medicine_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  fiber: {
    deposit: 'fiber',
    primaryGood: 'fiber_raw',
    domain: 'textile_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  cattle: {
    deposit: 'cattle',
    primaryGood: 'milk',
    domain: 'husbandry_craft',
    baseYield: 3,
    depleteFactor: 0.35,
    isAnimal: true,
    byProducts: [
      { good: 'meat', chance: 0.45, amount: 2 },
      { good: 'leather', chance: 0.4, amount: 1 },
      { good: 'dung', chance: 0.6, amount: 2, minSkill: 15 },
    ],
  },
  sheep: {
    deposit: 'sheep',
    primaryGood: 'wool',
    domain: 'husbandry_craft',
    baseYield: 3,
    depleteFactor: 0.25,
    isAnimal: true,
    byProducts: [
      { good: 'milk', chance: 0.45, amount: 2, minSkill: 20 },
      { good: 'meat', chance: 0.3, amount: 1 },
    ],
  },
  wild_game: {
    deposit: 'wild_game',
    primaryGood: 'meat',
    domain: 'husbandry_craft',
    baseYield: 3,
    depleteFactor: 0.6,
    isAnimal: true,
    byProducts: [
      { good: 'fur', chance: 0.65, amount: 2 },
      { good: 'bone', chance: 0.45, amount: 1 },
    ],
  },
  fish: {
    deposit: 'fish',
    primaryGood: 'fish_food',
    domain: 'food_craft',
    baseYield: 3,
    depleteFactor: 0.35,
    isAnimal: true,
    byProducts: [
      { good: 'lamp_oil', chance: 0.3, amount: 1, minSkill: 15 },
      { good: 'pearl', chance: 0.08, amount: 1, minSkill: 25, announce: true },
    ],
  },
  bees: {
    deposit: 'bees',
    primaryGood: 'honey',
    domain: 'husbandry_craft',
    baseYield: 2,
    depleteFactor: 0.22,
    isAnimal: true,
    byProducts: [{ good: 'wax', chance: 0.65, amount: 2 }],
  },
  horses: {
    deposit: 'horses',
    primaryGood: 'leather',
    domain: 'husbandry_craft',
    baseYield: 2,
    depleteFactor: 0.25,
    isAnimal: true,
    byProducts: [
      { good: 'dung', chance: 0.55, amount: 2 },
      { good: 'milk', chance: 0.35, amount: 1, minSkill: 20 },
    ],
  },
  stone: {
    deposit: 'stone',
    primaryGood: 'stone',
    domain: 'stone_craft',
    baseYield: 3,
    depleteFactor: 0.55,
    byProducts: [
      // Hidden Gems inside Stone quarries — chance unlocks & scales with stone_craft mastery!
      { good: 'gemstone', chance: 0.14, amount: 1, minSkill: 20, announce: true },
      { good: 'ruby', chance: 0.08, amount: 1, minSkill: 35, announce: true },
      { good: 'diamond', chance: 0.05, amount: 1, minSkill: 45, announce: true },
    ],
  },
  clay: {
    deposit: 'clay',
    primaryGood: 'clay',
    domain: 'ceramic_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  salt: {
    deposit: 'salt',
    primaryGood: 'salt',
    domain: 'salt_craft',
    baseYield: 3,
    depleteFactor: 0.5,
  },
  quartz: {
    deposit: 'quartz',
    primaryGood: 'quartz',
    domain: 'optics_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  copper: {
    deposit: 'copper',
    primaryGood: 'copper',
    domain: 'metal_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  iron: {
    deposit: 'iron',
    primaryGood: 'metal',
    domain: 'metal_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  gold: {
    deposit: 'gold',
    primaryGood: 'gold',
    domain: 'stone_craft',
    baseYield: 2,
    depleteFactor: 0.6,
  },
  coal: {
    deposit: 'coal',
    primaryGood: 'coal',
    domain: 'energy_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  oil: {
    deposit: 'oil',
    primaryGood: 'oil',
    domain: 'energy_craft',
    baseYield: 3,
    depleteFactor: 0.55,
  },
  starmetal: {
    deposit: 'starmetal',
    primaryGood: 'starmetal',
    domain: 'metal_craft',
    baseYield: 2,
    depleteFactor: 0.8,
  },
  // Phase 6A: Lunar deposits (harvested autonomously by off-world colonies)
  helium3: {
    deposit: 'helium3',
    primaryGood: 'helium3',
    domain: 'astro_craft',
    baseYield: 2,
    depleteFactor: 0.45,
    byProducts: [{ good: 'water_ice', chance: 0.35, amount: 2 }],
  },
  lunar_titanium: {
    deposit: 'lunar_titanium',
    primaryGood: 'lunar_titanium',
    domain: 'metal_craft',
    baseYield: 2,
    depleteFactor: 0.55,
    byProducts: [{ good: 'starmetal', chance: 0.03, amount: 1, minSkill: 60, announce: true }],
  },
  // Phase 6B: exoplanet deposits (harvested autonomously by off-world colonies)
  water_ice: {
    deposit: 'water_ice',
    primaryGood: 'water',
    domain: 'water_craft',
    baseYield: 3,
    depleteFactor: 0.35,
    byProducts: [{ good: 'hydrogen', chance: 0.6, amount: 1, minSkill: 85 }],
  },
  dark_crystal: {
    deposit: 'dark_crystal',
    primaryGood: 'dark_crystal',
    domain: 'optics_craft',
    baseYield: 1.5,
    depleteFactor: 0.6,
  },
  xeno_relic: {
    deposit: 'xeno_relic',
    primaryGood: 'alien_alloy',
    domain: 'xeno_craft',
    baseYield: 1,
    depleteFactor: 0.7,
  },
  // Phase 6C: Exotische Materie (Xeno-Vael & neighbor systems)
  exotic_matter: {
    deposit: 'exotic_matter',
    primaryGood: 'exotic_matter',
    domain: 'xeno_craft',
    baseYield: 1,
    depleteFactor: 0.75,
  },
};

export interface ProductionRecipe {
  id: string;
  label: string;
  domain: MasteryDomainId;
  minSkill: number;
  minEpoch: number;
  inputs: Partial<Record<GoodId, number>>;
  outputGood: GoodId;
  baseOutput: number;
  /** Optional secondary bonus good */
  bonusGood?: { good: GoodId; amount: number };
  /** Skill gain per attempt (even on lossy failure!) */
  skillGain: number;
  /** CO2 delta per execution (+ emits, - cleans) */
  co2Delta?: number;
  /** Phase 6C: alien technology fragment the civ must have recovered */
  requiresAlienTech?: AlienTechFragmentId;
}

/**
 * Autonomous yearly settlement refining recipes.
 * Notice how early recipes start at minSkill = 0 (so civs can attempt them and suffer lossy
 * 0-24% early output while learning!) and higher tiers unlock brand-new products!
 */
export const PRODUCTION_RECIPES: ProductionRecipe[] = [
  // Wood chain: Charcoal (early fuel!) -> Furniture -> Paper -> Biofuel
  {
    id: 'make_charcoal',
    label: 'Holzkohle brennen',
    domain: 'wood_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { wood: 4 },
    outputGood: 'charcoal',
    baseOutput: 3,
    skillGain: 0.7,
    co2Delta: 0.35,
  },
  {
    id: 'make_furniture',
    label: 'Holzmöbel tischlern',
    domain: 'wood_craft',
    minSkill: 35,
    minEpoch: 2,
    inputs: { wood: 4 },
    outputGood: 'furniture',
    baseOutput: 2,
    skillGain: 0.55,
  },
  {
    id: 'make_paper',
    label: 'Papier schöpfen',
    domain: 'wood_craft',
    minSkill: 50,
    minEpoch: 2,
    inputs: { wood: 2, water: 2 },
    outputGood: 'paper',
    baseOutput: 2,
    skillGain: 0.5,
  },
  {
    id: 'make_biofuel',
    label: 'Bio-Kraftstoff gewinnen',
    domain: 'wood_craft',
    minSkill: 80,
    minEpoch: 4,
    inputs: { wood: 3, water: 2 },
    outputGood: 'biofuel',
    baseOutput: 3,
    skillGain: 0.35,
    co2Delta: -0.2,
  },

  // Food & Salt Preservation chain
  {
    id: 'cure_salted_food',
    label: 'Nahrung mit Salz pökeln',
    domain: 'salt_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { food: 4, salt: 2 },
    outputGood: 'salted_food',
    baseOutput: 4,
    skillGain: 0.75,
  },
  {
    id: 'cure_salted_meat',
    label: 'Fleisch/Fisch einsalzen',
    domain: 'salt_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { meat: 3, salt: 2 },
    outputGood: 'salted_food',
    baseOutput: 4,
    skillGain: 0.75,
  },
  {
    id: 'cure_salted_fish',
    label: 'Fisch einsalzen',
    domain: 'salt_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { fish_food: 3, salt: 2 },
    outputGood: 'salted_food',
    baseOutput: 4,
    skillGain: 0.7,
  },
  {
    id: 'bake_bread',
    label: 'Brot backen',
    domain: 'food_craft',
    minSkill: 15,
    minEpoch: 1,
    inputs: { food: 3, water: 1 },
    outputGood: 'bread',
    baseOutput: 3,
    skillGain: 0.6,
  },
  {
    id: 'make_cheese',
    label: 'Käse reifen (Milch + Salz)',
    domain: 'husbandry_craft',
    minSkill: 20,
    minEpoch: 1,
    inputs: { milk: 3, salt: 1 },
    outputGood: 'cheese',
    baseOutput: 3,
    skillGain: 0.7,
  },
  {
    id: 'brew_mead',
    label: 'Met & Festgebräu brauen',
    domain: 'food_craft',
    minSkill: 45,
    minEpoch: 2,
    inputs: { honey: 2, water: 2 },
    outputGood: 'brew',
    baseOutput: 3,
    skillGain: 0.5,
  },

  // Salt & Hygiene
  {
    id: 'make_soap',
    label: 'Seife sieden (Salz & Öl)',
    domain: 'salt_craft',
    minSkill: 50,
    minEpoch: 2,
    inputs: { salt: 2, water: 2 },
    outputGood: 'soap',
    baseOutput: 3,
    skillGain: 0.55,
  },

  // Textiles & Clothing (Wool, Fur, Leather, Fiber)
  {
    id: 'weave_wool_clothes',
    label: 'Wollkleidung weben',
    domain: 'textile_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { wool: 3 },
    outputGood: 'clothing',
    baseOutput: 3,
    skillGain: 0.75,
  },
  {
    id: 'craft_fur_clothes',
    label: 'Pelzkleidung nähen',
    domain: 'textile_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { fur: 3 },
    outputGood: 'clothing',
    baseOutput: 3,
    skillGain: 0.7,
  },
  {
    id: 'weave_linen_clothes',
    label: 'Leinen weben',
    domain: 'textile_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { fiber_raw: 4 },
    outputGood: 'clothing',
    baseOutput: 3,
    skillGain: 0.75,
  },
  {
    id: 'craft_leather_clothes',
    label: 'Lederkleidung gerben',
    domain: 'textile_craft',
    minSkill: 20,
    minEpoch: 1,
    inputs: { leather: 3, salt: 1 },
    outputGood: 'clothing',
    baseOutput: 4,
    skillGain: 0.6,
  },

  // Clay & Ceramics
  {
    id: 'fire_pottery',
    label: 'Töpferware brennen',
    domain: 'ceramic_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { clay: 4, wood: 2 },
    outputGood: 'pottery',
    baseOutput: 3,
    skillGain: 0.8,
  },
  {
    id: 'fire_bricks',
    label: 'Ziegel brennen',
    domain: 'ceramic_craft',
    minSkill: 45,
    minEpoch: 2,
    inputs: { clay: 4, charcoal: 2 },
    outputGood: 'bricks',
    baseOutput: 4,
    skillGain: 0.6,
  },
  {
    id: 'fire_porcelain',
    label: 'Porzellan brennen',
    domain: 'ceramic_craft',
    minSkill: 80,
    minEpoch: 3,
    inputs: { clay: 3, quartz: 1, charcoal: 2 },
    outputGood: 'porcelain',
    baseOutput: 2,
    skillGain: 0.38,
  },

  // Metallurgy (Copper/Bronze -> Iron/Steel)
  {
    id: 'smelt_bronze_tools',
    label: 'Bronze-Werkzeuge gießen',
    domain: 'metal_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { copper: 3, charcoal: 2 },
    outputGood: 'tools',
    baseOutput: 3,
    skillGain: 0.85,
    co2Delta: 0.3,
  },
  {
    id: 'forge_iron_tools',
    label: 'Eisen-Werkzeuge schmieden',
    domain: 'metal_craft',
    minSkill: 35,
    minEpoch: 2,
    inputs: { metal: 3, charcoal: 2 },
    outputGood: 'tools',
    baseOutput: 4,
    skillGain: 0.65,
    co2Delta: 0.4,
  },
  {
    id: 'smelt_steel',
    label: 'Stahl verhütten (Eisen + Kohle)',
    domain: 'metal_craft',
    minSkill: 55,
    minEpoch: 3,
    inputs: { metal: 3, coal: 3 },
    outputGood: 'steel',
    baseOutput: 3,
    skillGain: 0.55,
    co2Delta: 1.4,
  },

  // Medicine
  {
    id: 'brew_medicine',
    label: 'Heilmedizin brauen',
    domain: 'medicine_craft',
    minSkill: 0,
    minEpoch: 1,
    inputs: { herbs: 3, water: 2 },
    outputGood: 'medicine',
    baseOutput: 3,
    skillGain: 0.8,
  },

  // Stone, Gems & Jewelry
  {
    id: 'craft_jewelry_ruby',
    label: 'Rubin- & Goldschmuck schmieden',
    domain: 'stone_craft',
    minSkill: 45,
    minEpoch: 2,
    inputs: { gold: 1, ruby: 1 },
    outputGood: 'jewelry',
    baseOutput: 2,
    skillGain: 0.6,
  },
  {
    id: 'craft_jewelry_gem',
    label: 'Edelsteinschmuck fassen',
    domain: 'stone_craft',
    minSkill: 35,
    minEpoch: 2,
    inputs: { gemstone: 2 },
    outputGood: 'jewelry',
    baseOutput: 2,
    skillGain: 0.55,
  },
  {
    id: 'craft_jewelry_pearl',
    label: 'Perlenschmuck fertigen',
    domain: 'stone_craft',
    minSkill: 30,
    minEpoch: 2,
    inputs: { pearl: 2 },
    outputGood: 'jewelry',
    baseOutput: 2,
    skillGain: 0.5,
  },
  {
    id: 'craft_precision_optics',
    label: 'Diamant- & Rubin-Präzisionsoptik',
    domain: 'stone_craft',
    minSkill: 80,
    minEpoch: 5,
    inputs: { diamond: 1, lenses: 1 },
    outputGood: 'precision_optics',
    baseOutput: 2,
    skillGain: 0.38,
  },

  // Optics, Glass & Silicon Chips
  {
    id: 'melt_glass',
    label: 'Glas schmelzen (Quarz + Holzkohle)',
    domain: 'optics_craft',
    minSkill: 0,
    minEpoch: 2,
    inputs: { quartz: 3, charcoal: 2 },
    outputGood: 'glass',
    baseOutput: 3,
    skillGain: 0.8,
    co2Delta: 0.3,
  },
  {
    id: 'grind_lenses',
    label: 'Optische Linsen schleifen',
    domain: 'optics_craft',
    minSkill: 50,
    minEpoch: 3,
    inputs: { glass: 2, quartz: 1 },
    outputGood: 'lenses',
    baseOutput: 2,
    skillGain: 0.55,
  },
  {
    id: 'fab_electronics',
    label: 'Silizium-Chips fertigen',
    domain: 'optics_craft',
    minSkill: 80,
    minEpoch: 5,
    inputs: { quartz: 2, copper: 2, gold: 1 },
    outputGood: 'electronics',
    baseOutput: 2,
    skillGain: 0.4,
  },

  // Energy, Lighting & Hydrogen!
  {
    id: 'refine_lamp_oil',
    label: 'Lampenöl raffinieren',
    domain: 'energy_craft',
    minSkill: 0,
    minEpoch: 2,
    inputs: { oil: 2 },
    outputGood: 'lamp_oil',
    baseOutput: 3,
    skillGain: 0.75,
    co2Delta: 0.5,
  },
  {
    id: 'generate_coal_power',
    label: 'Kohle-Kraftwerk (Strom + CO₂)',
    domain: 'energy_craft',
    minSkill: 40,
    minEpoch: 4,
    inputs: { coal: 3, water: 2 },
    outputGood: 'electricity',
    baseOutput: 5,
    skillGain: 0.62,
    co2Delta: 2.6,
  },
  {
    id: 'generate_oil_power',
    label: 'Öl-Kraftwerk (Strom + CO₂)',
    domain: 'energy_craft',
    minSkill: 50,
    minEpoch: 4,
    inputs: { oil: 2, water: 1 },
    outputGood: 'electricity',
    baseOutput: 6,
    skillGain: 0.55,
    co2Delta: 2.9,
  },
  {
    id: 'electrolyze_hydrogen',
    label: 'Wasser-Elektrolyse → Wasserstoff (CO₂-frei!)',
    domain: 'water_craft',
    minSkill: 85,
    minEpoch: 5,
    inputs: { water: 4, electricity: 3 },
    outputGood: 'hydrogen',
    baseOutput: 4,
    skillGain: 0.4,
    co2Delta: -1.4,
  },

  // Phase 6A: Space chains (Raumfahrt)
  {
    id: 'fuel_rocket_h2',
    label: 'H₂-Raketentreibstoff mischen',
    domain: 'astro_craft',
    minSkill: 0,
    minEpoch: 6,
    inputs: { hydrogen: 4, salt: 1 },
    outputGood: 'rocket_fuel',
    baseOutput: 3,
    skillGain: 0.25,
  },
  {
    id: 'forge_hull_plating',
    label: 'Titan-Hüllenplatten schmieden',
    domain: 'metal_craft',
    minSkill: 70,
    minEpoch: 6,
    inputs: { lunar_titanium: 2, steel: 2, porcelain: 1 },
    outputGood: 'hull_plating',
    baseOutput: 2,
    skillGain: 0.35,
  },
  {
    id: 'pack_life_support',
    label: 'Lebenserhaltungs-Kits packen',
    domain: 'colony_craft',
    minSkill: 0,
    minEpoch: 6,
    inputs: { water: 3, salted_food: 2, medicine: 1, clothing: 1 },
    outputGood: 'life_support',
    baseOutput: 2,
    skillGain: 0.65,
  },

  // Phase 6B: Interplanetary chains (Epoch 7)
  {
    id: 'fuse_helium3',
    label: 'Helium-3 zu Fusionszellen fusionieren',
    domain: 'astro_craft',
    minSkill: 50,
    minEpoch: 7,
    inputs: { helium3: 2, hydrogen: 2, electricity: 2 },
    outputGood: 'fusion_cell',
    baseOutput: 3,
    skillGain: 0.3,
    co2Delta: -0.5,
  },
  {
    id: 'grow_quantum_core',
    label: 'Quanten-Kern züchten',
    domain: 'optics_craft',
    minSkill: 85,
    minEpoch: 7,
    inputs: { dark_crystal: 1, electronics: 2, precision_optics: 1 },
    outputGood: 'quantum_core',
    baseOutput: 1,
    skillGain: 0.25,
  },

  // Phase 6C: Interstellar chains (Epoch 8–9)
  {
    id: 'forge_warp_core',
    label: 'Sprung-Kern schmieden',
    domain: 'xeno_craft',
    minSkill: 55,
    minEpoch: 8,
    inputs: { alien_alloy: 2, quantum_core: 1, precision_optics: 2, starmetal: 2 },
    outputGood: 'warp_core',
    baseOutput: 1,
    skillGain: 0.3,
    requiresAlienTech: 'xeno_propulsion',
  },
  {
    id: 'culture_terraform_seed',
    label: 'Terraform-Saat kultivieren',
    domain: 'terraform_craft',
    minSkill: 40,
    minEpoch: 8,
    inputs: { water: 3, dung: 2, medicine: 1, alien_alloy: 1 },
    outputGood: 'terraform_seed',
    baseOutput: 2,
    skillGain: 0.4,
  },
  {
    id: 'synth_alien_alloy',
    label: 'Alien-Legierung synthetisieren',
    domain: 'xeno_craft',
    minSkill: 85,
    minEpoch: 9,
    inputs: { lunar_titanium: 2, exotic_matter: 1, starmetal: 1 },
    outputGood: 'alien_alloy',
    baseOutput: 2,
    skillGain: 0.25,
  },
];

export const XENO_FRAGMENT_META: Record<AlienTechFragmentId, { label: string; icon: string; desc: string }> = {
  xeno_propulsion: { label: 'Xeno-Antrieb', icon: '🛸', desc: 'Fragmente eines fremden Gravitationstriebwerks' },
  xeno_shields: { label: 'Xeno-Schilde', icon: '🛡️', desc: 'Schimmernde Feldemitter einer vergessenen Flotte' },
  xeno_terraforming: { label: 'Xeno-Terraforming', icon: '🌱', desc: 'Sporenkapseln, die ganze Welten begrünten' },
  xeno_cognition: { label: 'Xeno-Kognition', icon: '🧠', desc: 'Kristalline Denkmatrizen einer alten Intelligenz' },
};

/** True when the civ recovered this alien fragment (stored by label since Phase 6B; ids accepted too). */
export function hasAlienTech(civ: Civilization, fragment: AlienTechFragmentId): boolean {
  return civ.alienTechs.includes(fragment) || civ.alienTechs.includes(XENO_FRAGMENT_META[fragment].label);
}

/** Epoch, mastery & alien-fragment requirements of a recipe (inputs are checked separately). */
export function meetsRecipeRequirements(civ: Civilization, recipe: ProductionRecipe): boolean {
  if (civ.epoch < recipe.minEpoch || civ.mastery[recipe.domain] < recipe.minSkill) return false;
  return !recipe.requiresAlienTech || hasAlienTech(civ, recipe.requiresAlienTech);
}

/** Helper to read stock safely. */
export function getGood(goods: GoodsStock, id: GoodId): number {
  return goods[id] ?? 0;
}

/** Helper to add/remove goods cleanly (clamped >= 0, rounded to 1 decimal). */
export function addGood(goods: GoodsStock, id: GoodId, delta: number): number {
  const next = Math.max(0, Number(((goods[id] ?? 0) + delta).toFixed(1)));
  if (next === 0) {
    delete goods[id];
  } else {
    goods[id] = next;
  }
  return next;
}

/** Total edible food across all food goods. */
export function getTotalFood(goods: GoodsStock): number {
  let sum = 0;
  for (const id of FOOD_GOOD_IDS) sum += goods[id] ?? 0;
  return sum;
}

/** Counts how many distinct food goods are stocked (drives diet variety bonus!). */
export function getFoodVarietyCount(goods: GoodsStock): number {
  let count = 0;
  for (const id of FOOD_GOOD_IDS) {
    if ((goods[id] ?? 0) >= 1) count++;
  }
  return count;
}

/**
 * Consumes `amount` of edible food from settlement goods, prioritizing raw perishable food first
 * so preserved salted_food / cheese / honey last into winter!
 */
export function consumeEdibleFood(goods: GoodsStock, amount: number): number {
  const order: GoodId[] = ['food', 'milk', 'fish_food', 'meat', 'bread', 'cheese', 'salted_food', 'honey'];
  let remaining = amount;
  for (const id of order) {
    if (remaining <= 0) break;
    const avail = goods[id] ?? 0;
    if (avail > 0) {
      const take = Math.min(avail, remaining);
      addGood(goods, id, -take);
      remaining -= take;
    }
  }
  return amount - remaining;
}

/** Modest starting provisions for a brand-new settlement (~2-3 years survival buffer). */
export function createStarterGoods(): GoodsStock {
  return {
    water: 30,
    food: 16,
    // Pioneer provisions: slow-spoiling salted rations bridge the first lean years
    salted_food: 20,
    wood: 14,
    fur: 6,
    stone: 4,
  };
}
