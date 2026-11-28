import { Vec3 } from './vec3';

export type PlanetType = 'earthlike' | 'archipelago' | 'desert' | 'ice' | 'volcanic';

export type PlanetSize = 'small' | 'normal' | 'large';

export type Biome =
  | 'deep_ocean'
  | 'ocean'
  | 'beach'
  | 'grassland'
  | 'forest'
  | 'savanna'
  | 'desert'
  | 'tundra'
  | 'snow'
  | 'mountain'
  | 'volcanic'
  // Off-world (Moon & exoplanets)
  | 'lunar_regolith'
  | 'lunar_maria'
  | 'lunar_crater'
  // Phase 6B: exoplanet palettes (Ares-IV rust, Pyros basalt, Kryos-II ice)
  | 'ares_rust'
  | 'pyros_basalt'
  | 'kryos_ice';

/** All 21 natural deposits, living animal herds & cosmic resources on the 3D globe. */
export type ResourceType =
  | 'none'
  // Water & Plants
  | 'freshwater'
  | 'forest'
  | 'berries'
  | 'herbs'
  | 'fiber'
  // Living Animal Herds & Fauna
  | 'cattle'
  | 'sheep'
  | 'wild_game'
  | 'fish'
  | 'bees'
  | 'horses'
  // Earth, Stone & Minerals
  | 'stone'
  | 'clay'
  | 'salt'
  | 'quartz'
  // Metals, Fuels & Cosmic
  | 'copper'
  | 'iron'
  | 'gold'
  | 'coal'
  | 'oil'
  | 'crystal'
  | 'starmetal'
  // Lunar & off-world deposits
  | 'helium3'
  | 'lunar_titanium'
  // Phase 6B: exoplanet deposits (off-world only)
  | 'water_ice'
  | 'dark_crystal'
  | 'xeno_relic'
  // Phase 6C: neighbor star systems only
  | 'exotic_matter';

/** All raw & refined goods stored in settlements and traded between civilizations. */
export type GoodId =
  // Water & Food
  | 'water'
  | 'food' // Raw fruits, berries, grain, vegetables
  | 'meat'
  | 'fish_food'
  | 'milk'
  | 'cheese'
  | 'honey'
  | 'salted_food'
  | 'bread'
  | 'brew'
  // Wood, Plants & Animals
  | 'wood'
  | 'charcoal'
  | 'resin'
  | 'furniture'
  | 'paper'
  | 'biofuel'
  | 'fiber_raw'
  | 'wool'
  | 'fur'
  | 'leather'
  | 'bone'
  | 'dung'
  | 'wax'
  | 'clothing'
  // Earth, Ceramics, Salt & Glass
  | 'stone'
  | 'clay'
  | 'pottery'
  | 'bricks'
  | 'porcelain'
  | 'salt'
  | 'soap'
  | 'herbs'
  | 'medicine'
  | 'quartz'
  | 'glass'
  | 'lenses'
  // Metals, Fuels & High-Tech
  | 'copper'
  | 'metal' // Iron / smelted metal
  | 'tools'
  | 'steel'
  | 'coal'
  | 'oil'
  | 'lamp_oil'
  | 'electricity'
  | 'electronics'
  | 'hydrogen'
  // Precious Gems & Luxury (By-products & Prestige!)
  | 'gold'
  | 'gemstone'
  | 'ruby'
  | 'diamond'
  | 'pearl'
  | 'jewelry'
  | 'precision_optics'
  | 'starmetal'
  // Phase 6A: Space goods (Mond & Orbit)
  | 'rocket_fuel'
  | 'hull_plating'
  | 'life_support'
  | 'helium3'
  | 'lunar_titanium'
  | 'water_ice'
  // Phase 6B: Interplanetary & xeno goods
  | 'fusion_cell'
  | 'dark_crystal'
  | 'quantum_core'
  | 'alien_alloy'
  // Phase 6C: Interstellar & xeno goods
  | 'exotic_matter'
  | 'warp_core'
  | 'terraform_seed'
  | 'xeno_luxury';

export type GoodsStock = Partial<Record<GoodId, number>>;

/** 16 Learning-by-Doing Mastery Domains (0..100% per civilization; 0..24% has negative/lossy yields!). */
export type MasteryDomainId =
  | 'water_craft'
  | 'wood_craft'
  | 'food_craft'
  | 'husbandry_craft'
  | 'salt_craft'
  | 'textile_craft'
  | 'stone_craft'
  | 'ceramic_craft'
  | 'metal_craft'
  | 'medicine_craft'
  | 'optics_craft'
  | 'energy_craft'
  // Phase 6A: Stars domains
  | 'astro_craft'
  | 'colony_craft'
  // Phase 6B: Stars domains
  | 'xeno_craft'
  | 'terraform_craft';

export type MasteryMap = Record<MasteryDomainId, number>;

export interface TradeRecord {
  year: number;
  partnerCivId: number;
  partnerName: string;
  exportedGood: GoodId;
  exportedAmount: number;
  importedGood: GoodId;
  importedAmount: number;
}

export type LandmarkType =
  | 'none'
  | 'mountain_peak'
  | 'freshwater_lake'
  | 'sacred_grove'
  | 'ancient_monolith'
  | 'volcano'
  | 'crashed_ship'
  | 'meteor_crater'
  | 'ancient_ruin';

export type OverlayMode =
  | 'normal'
  | 'resources'
  | 'climate'
  | 'fertility'
  | 'territory'
  | 'happiness'
  | 'ecology';

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export type Trait =
  | 'curious'
  | 'industrious'
  | 'peaceful'
  | 'nature_lover'
  | 'visionary'
  | 'brave'
  | 'frugal'
  | 'resilient';

export type CitizenRole =
  | 'gatherer'
  | 'farmer'
  | 'lumberjack'
  | 'miner'
  | 'builder'
  | 'scholar'
  | 'trader'
  | 'guard'
  | 'herder'
  | 'artisan'
  | 'healer';

export type CitizenState =
  | 'idle'
  | 'gather'
  | 'return_resource'
  | 'build'
  | 'explore'
  | 'rest'
  | 'pilgrimage'
  | 'trade'
  | 'patrol'
  | 'logistics';

export type BuildingType =
  | 'campfire'
  | 'hut'
  | 'farm'
  | 'lumber_camp'
  | 'granary'
  | 'workshop'
  | 'library'
  | 'stone_house'
  | 'temple'
  | 'factory'
  | 'skyscraper'
  | 'solar_park'
  | 'dome'
  | 'spaceport'
  | 'pasture'
  | 'apiary'
  | 'forestry';

export type DomesticatedSpecies = 'cattle' | 'sheep' | 'bees' | 'horses';

export type WonderId =
  | 'stone_circle'
  | 'great_library'
  | 'world_expo_tower'
  | 'eco_arboretum'
  | 'orbital_ring_gate';

export type MythKind = 'myth' | 'religion' | 'philosophy';

export type EverydayItemId =
  | 'flint'
  | 'pickaxe'
  | 'donkey'
  | 'plow'
  | 'cart'
  | 'herbal_book'
  | 'sail'
  | 'steam_valve';

export type ArtifactId =
  // Epoch 1 — Urzeit (10)
  | 'seed_of_life'
  | 'flint_of_dawn'
  | 'boots_of_swiftness'
  | 'healing_staff'
  | 'hammer_of_brutality'
  | 'mammoth_cloak'
  | 'ancestral_net'
  | 'bone_saw'
  | 'amber_flask'
  | 'obsidian_spear'
  // Epoch 2 — Agrarzeit (10)
  | 'crown_of_silence'
  | 'compass_of_worlds'
  | 'super_pickaxe'
  | 'golden_plow'
  | 'salt_amphora'
  | 'shepherd_crook'
  | 'nordic_loom'
  | 'herbal_chalice'
  | 'merchant_cart'
  | 'bronze_sundial'
  // Epoch 3 — Antike & Städte (10)
  | 'eternal_archive'
  | 'titans_anvil'
  | 'phalanx_blade'
  | 'aqueduct_seal'
  | 'archimedes_mirror'
  | 'market_scales'
  | 'architect_compass'
  | 'porcelain_lantern'
  | 'oath_ring'
  | 'war_chariot'
  // Epoch 4 — Industriezeit (10)
  | 'lyre_of_harmony'
  | 'steam_turbine'
  | 'crystal_dynamo'
  | 'bessemer_crucible'
  | 'precision_chronometer'
  | 'telegraph_coil'
  | 'healing_microscope'
  | 'steel_crane'
  | 'locomotive_heart'
  | 'clean_filter'
  // Epoch 5 — Moderne (10)
  | 'star_forge'
  | 'quantum_core'
  | 'solar_matrix'
  | 'hydrogen_catalyst'
  | 'genome_scanner'
  | 'atmo_scrubber'
  | 'superconductor_coil'
  | 'orbital_sextant'
  | 'nano_fabricator'
  | 'fusion_igniter'
  // Epoch 6 — Raumfahrt & Mond (10)
  | 'prism_of_dawn'
  | 'starship_aurora'
  | 'lunar_he3_reactor'
  | 'gravity_boots'
  | 'deep_space_telescope'
  | 'biosphere_core'
  | 'starmetal_hammer'
  | 'ion_drive_relic'
  | 'stasis_medpod'
  | 'aether_beacon';

export type DecreeId =
  | 'fertility'
  | 'curiosity'
  | 'nature'
  | 'industry'
  | 'hospitality'
  | 'expansion'
  | 'asceticism'
  | 'springs'
  | 'shepherds'
  | 'healing'
  | 'monuments'
  | 'caravans'
  | 'granaries'
  | 'guilds'
  | 'devotion'
  | 'muses'
  | 'vigilance'
  | 'clean_energy'
  | 'progress'
  | 'starbound';

export type DiplomacyStatus = 'neutral' | 'trade' | 'alliance' | 'rivalry' | 'conflict';

export type PickupItemId = EverydayItemId;

export type WorldActionId =
  | 'inspect'
  // Resource & Animal Spawn Cards
  | 'spawn_freshwater'
  | 'spawn_forest'
  | 'spawn_berries'
  | 'spawn_clay'
  | 'spawn_salt'
  | 'spawn_herbs'
  | 'spawn_fiber'
  | 'spawn_cattle'
  | 'spawn_sheep'
  | 'spawn_wild_game'
  | 'spawn_fish'
  | 'spawn_bees'
  | 'spawn_horses'
  | 'spawn_stone'
  | 'spawn_copper'
  | 'spawn_iron'
  | 'spawn_coal'
  | 'spawn_quartz'
  | 'spawn_gold'
  | 'spawn_oil'
  // Terraforming & Civs
  | 'raise_mountain'
  | 'create_lake'
  | 'raise_island'
  | 'create_grove'
  | 'create_monolith'
  | 'bless_soil'
  | 'sky_rain'
  | 'call_meteor'
  | 'refresh_deposit'
  | 'spawn_civ'
  | 'expand_city'
  // Everyday Items
  | 'give_flint'
  | 'give_pickaxe'
  | 'give_donkey'
  | 'give_plow'
  | 'give_cart'
  | 'give_herbal_book'
  | 'give_sail'
  | 'give_steam_valve'
  // Artifact Vault Placement + Legacy 7 Artifact Actions
  | 'deploy_artifact'
  | 'place_artifact_seed'
  | 'place_artifact_silence'
  | 'place_artifact_compass'
  | 'place_artifact_archive'
  | 'place_artifact_harmony'
  | 'place_artifact_forge'
  | 'place_artifact_prism'
  // Dark Fate Risk Cards
  | 'risk_drought'
  | 'risk_storm'
  | 'risk_raiders'
  // Phase 6A: Space / Lunar Fate Cards
  | 'spawn_helium3'
  | 'spawn_lunar_titanium'
  | 'supply_capsule'
  | 'observatory_lens'
  // Phase 6C: Interstellar Fate Cards
  | 'spawn_water_ice'
  | 'drive_breakthrough'
  | 'first_contact_signal'
  // Phase 6D: Megastructures & Transcendence Cards
  | 'dyson_spark'
  | 'star_seed'
  | 'builders_echo';

export interface Tile {
  id: number;
  center: Vec3;
  corners: Vec3[];
  neighbors: number[];
  isPentagon: boolean;
  /** -1 (deep sea) to +1 (high mountain). Sea level is 0. */
  elevation: number;
  /** Base temperature in Celsius (-25 to +42). */
  temperature: number;
  /** Moisture 0..1 */
  moisture: number;
  /** Soil fertility 0..1 */
  fertility: number;
  biome: Biome;
  isWater: boolean;
  resource: ResourceType;
  resourceAmount: number;
  /** 6-Tier Deposit Rarity (0 = common .. 5 = legendary) */
  depositRarity?: number;
  landmark: LandmarkType;
  /** Emergent footpath/road wear 0..1 */
  roadWear: number;
  /** Local pollution 0..1 */
  pollution: number;
  ownerCivId: number | null;
  settlementId: number | null;
  customName: string | null;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

export interface MemoryEntry {
  year: number;
  icon: string;
  text: string;
}

/** 12-Tier Citizen Need Pyramid (0..100 each) + composite happiness. */
export interface CitizenNeeds {
  // Core Survival Needs (Epoch 1+)
  thirst: number; // 1. Trinkwasser
  food: number; // 2. Hunger & Ernährungsvielfalt
  warmth: number; // 3. Wärme & Kleidung (Fell/Wolle/Leder/Holz)
  shelter: number; // 4. Obdach & Einrichtung (Möbel/Keramik)
  lighting: number; // 5. Licht & Energie (Feuer/Wachs/Tran/Strom/Wasserstoff)
  energy: number; // 6. Ruhe & Klima-Komfort (Kühlung!)
  health: number; // 7. Gesundheit & Hygiene (Kräuter/Seife/Wasser)
  // Higher Civilization Needs (scale in with pop & epoch)
  security: number; // 8. Sicherheit (ab Pop >= 10)
  culture: number; // 9. Gemeinschaft, Feste & Genuss (ab Ep. 2)
  comfort: number; // 10. Handwerk & Komfort (ab Ep. 2/3)
  prestige: number; // 11. Prestige & Schönheit — Schmuck/Juwelen (ab Ep. 3)
  education: number; // 12. Bildung & Sinn — Papier/Linsen/Bibliothek (ab Ep. 3)
  // Overall weighted satisfaction (drives World Points!)
  happiness: number;
}

export interface Citizen {
  id: number;
  name: string;
  dynastyId: number;
  dynastyName: string;
  isFavorite: boolean;
  civId: number;
  settlementId: number;
  role: CitizenRole;
  state: CitizenState;
  age: number;
  maxAge: number;
  generation: number;
  intelligence: number; // 0..100
  traits: Trait[];
  pos: Vec3;
  tileId: number;
  targetTileId: number | null;
  /** For traders heading to another civilization's settlement */
  tradePartnerSettlementId?: number | null;
  /** Active intra-civilization city-to-city logistics assignment */
  logisticsOrder?: {
    fromSettlementId: number;
    toSettlementId: number;
    good: GoodId;
    amount: number;
    phase: 'pickup' | 'deliver';
  } | null;
  workTimer: number;
  needs: CitizenNeeds;
  carrying: { kind: GoodId; amount: number; sourceDeposit?: ResourceType } | null;
  equipment: EverydayItemId[];
  thought: string;
  parentIds: number[];
  childrenCount: number;
  stats: {
    gathered: number;
    built: number;
    steps: number;
  };
  memories: MemoryEntry[];
  /** Visual bounce phase & recent poke highlight */
  walkPhase: number;
  pokeFlash: number;
  /** Phase 3: Rare Genius / Hero citizen */
  isHero?: boolean;
  heroTitle?: string | null;
  masterworkCreated?: string | null;
  /** Phase 4: Alien species marker & active spore-plague infection */
  isAlien?: boolean;
  infectedYears?: number;
}

export type ShipPayloadKind = 'alien_tech' | 'spore_plague' | 'friendly_aliens' | 'hostile_aliens';

export interface CrashedShip {
  id: number;
  tileId: number;
  pos: Vec3;
  crashedYear: number;
  payload: ShipPayloadKind;
  techName: string | null;
  investigatedByCivId: number | null;
  studyProgress: number; // 0..100
  resolved: boolean;
}

export interface MeteorSite {
  id: number;
  tileId: number;
  pos: Vec3;
  impactYear: number;
  resourceName: string;
  initialAmount: number;
  researchedByCivIds: number[];
  researchProgressByCiv: Record<number, number>;
}

export interface WorldRuin {
  id: number;
  tileId: number;
  pos: Vec3;
  originalName: string;
  abandonedYear: number;
  loreSummary: string;
  excavationProgress: number; // 0..100
  excavatedByCivId: number | null;
}

export interface HistorySnapshot {
  year: number;
  population: number;
  civCount: number;
  settlementCount: number;
  maxEpoch: number;
  globalCo2: number;
  globalTempDelta: number;
  worldPoints: number;
  headline: string;
}

export interface Monument {
  id: number;
  heroName: string;
  heroTitle: string;
  yearBuilt: number;
  settlementId: number;
  tileId: number;
}

export interface Masterwork {
  id: number;
  name: string;
  icon: string;
  creatorName: string;
  civId: number;
  yearCreated: number;
  bonusDesc: string;
}

export interface WorldMyth {
  id: string;
  name: string;
  icon: string;
  kind: MythKind;
  originCivId: number;
  foundedYear: number;
  originReason: string;
  followerCivIds: number[];
  bonusSummary: string;
  bonuses: {
    happinessBonus?: number;
    researchMult?: number;
    devotionBonus?: number;
    ecologyBonus?: number;
    diplomacyBonus?: number;
  };
}

export interface WorldWonder {
  id: WonderId;
  civId: number;
  settlementId: number;
  tileId: number;
  pos: Vec3;
  startedYear: number;
  completedYear: number | null;
  /** 0..100 build progress */
  progress: number;
}

export interface OrbitalSatellite {
  id: number;
  civId: number;
  name: string;
  pos: Vec3;
  axis: Vec3;
  altitude: number;
  speed: number;
  color: string;
}

export interface Stockpile {
  food: number;
  wood: number;
  stone: number;
  metal: number;
  knowledge: number;
}

export interface ActiveConstruction {
  type: BuildingType;
  label: string;
  progress: number; // 0..100
  workRequired: number;
}

export interface Settlement {
  id: number;
  name: string;
  civId: number;
  tileId: number;
  /** Expanded neighbor hexes (Stadt-Erweiterung) — each adds HEX_SPACE_CAPACITY Bauplatz */
  districtTileIds: number[];
  foundedYear: number;
  isCapital: boolean;
  level: number;
  buildings: BuildingType[];
  /** Legacy core summary stockpile (kept in sync with `goods` for HUD/quick lookups). */
  stockpile: Stockpile;
  /** Phase 5: Full multi-resource & refined goods warehouse! */
  goods: GoodsStock;
  /** Active building currently under multi-step construction */
  construction: ActiveConstruction | null;
  /** Active shortage warnings for UI ("Salz fehlt", "Trinkwasser knapp", ...) */
  shortages: string[];
  /** Amount of raw food lost to spoilage last year */
  lastSpoiledFood: number;
  /** True when evaporative water cooling is actively protecting a hot settlement */
  coolingActive: boolean;
  /** Recent physical barter imports/exports with other civilizations */
  tradeLog: TradeRecord[];
  /** Recent intra-civilization logistics deliveries (last 8 entries) */
  logisticsLog?: {
    year: number;
    direction: 'in' | 'out';
    otherSettlementName: string;
    good: GoodId;
    amount: number;
  }[];
  housingCapacity: number;
  happiness: number;
  happinessFactors: { label: string; delta: number }[];
  chronicle: MemoryEntry[];
}

export interface CultureAxes {
  /** -100 Industrie .. +100 Ökologie */
  ecology: number;
  /** -100 Individuum .. +100 Kollektiv */
  collective: number;
  /** -100 Tradition .. +100 Wissenschaft */
  science: number;
  /** -100 Expansion .. +100 Kooperation */
  cooperation: number;
}

export type LanguageStyle = 'nordic' | 'solar' | 'sylvan' | 'desert' | 'astral';

export interface ActiveDecree {
  id: DecreeId;
  /** null = global planetary decree; number = targeted civilization ID */
  civId: number | null;
  enactedYear: number;
  /** Offer slot (0..4) this decree was drafted from — refilled with a new offer when it ends */
  offerSlotIndex?: number;
}

export interface WorldArtifact {
  id: ArtifactId;
  /** 'dropped' on a tile waiting to be discovered/looted, 'citizen' carried by a specific keeper, or 'settlement' stored in a town */
  holderKind: 'dropped' | 'citizen' | 'settlement';
  tileId: number;
  pos: Vec3;
  holderCitizenId: number | null;
  holderSettlementId: number | null;
  ownerCivId: number | null;
  /** Per-civ reverse-engineering progress 0..100 */
  researchByCiv: Record<number, number>;
  /** Full provenance history of this unique artifact */
  provenance: MemoryEntry[];
}

export interface DiplomacyRelation {
  civAId: number;
  civBId: number;
  score: number; // -100..+100
  status: DiplomacyStatus;
  tradesCount: number;
  skirmishesCount: number;
}

export interface DilemmaChoice {
  id: string;
  label: string;
  desc: string;
  effectHint: string;
  costPoints?: number;
}

export interface DilemmaEvent {
  id: string;
  year: number;
  icon: string;
  title: string;
  body: string;
  civId: number | null;
  otherCivId?: number | null;
  artifactId?: ArtifactId;
  tileId?: number;
  choices: DilemmaChoice[];
}

export interface Civilization {
  id: number;
  name: string;
  color: string;
  accentColor: string;
  languageStyle: LanguageStyle;
  foundedYear: number;
  epoch: number; // 1..MAX_EPOCH (10)
  epochProgress: number; // 0..100
  /** Phase 5: Remaining material/mastery prerequisites to unlock the next epoch */
  epochBlockers: string[];
  intelligence: number; // 0..100
  devotion: number; // 0..100 (Zuneigung zum Weltgeist)
  devotionReasons: { label: string; delta: number }[];
  culture: CultureAxes;
  knownItems: EverydayItemId[];
  /** Partial technologies derived from reverse-engineering unique OP artifacts (weaker than the original!). */
  derivedTechs: ArtifactId[];
  /** Epoch cards discovered by this civilization (max 2; sacrificed to the player at devotion >= 60/75). */
  heldCardIds: string[];
  /** Card-discovery bar (0..100): grows through harvesting, building, excavating & production */
  cardDiscoveryProgress: number;
  /** Years the oldest held card has been hoarded without being sacrificed */
  heldCardYears: number;
  /** German prayer reason per held card id ("💧 Bittet um Trinkwasser"), for need-driven Bittopfer */
  heldCardReasons?: Record<string, string>;
  /** Specific settlement that triggered each held card's request */
  heldCardSettlements?: Record<string, { id: number; name: string }>;
  sacrificesCount: number;
  /** Current World Points per game year generated by this civilization's population & happiness. */
  pointsPerYear: number;
  /** Phase 3: Emergent myth/religion/philosophy adopted by this civ */
  mythId: string | null;
  /** Annual CO2 emitted (+) or absorbed (-) by this civ */
  annualCo2Net: number;
  /** Phase 4: Alien stranded faction marker & unlocked cosmic technologies */
  isAlien?: boolean;
  alienStance?: 'friendly' | 'hostile';
  alienTechs: string[];
  meteorTechs: string[];
  /** Phase 5/6A/6B: 16 Learning-by-Doing Mastery domains (0..100%; 0..24% = negative/lossy yields!) */
  mastery: MasteryMap;
  /** Count of failed early production attempts (shows learning history!) */
  failedProductions: number;
  /** Animal species tamed through harvesting their herds (unlocks pasture & apiary) */
  domesticatedSpecies: DomesticatedSpecies[];
}

export interface WeatherCloud {
  id: number;
  pos: Vec3;
  axis: Vec3;
  speed: number;
  radius: number;
  isRain: boolean;
}

export interface VisualEffect {
  id: number;
  kind: 'terraform' | 'resource' | 'build' | 'birth' | 'poke' | 'new_civ' | 'gift' | 'sacrifice' | 'skirmish';
  pos: Vec3;
  color: string;
  age: number;
  duration: number;
}

/** A physical everyday item/companion placed on the globe waiting to be discovered by a citizen. */
export interface WorldPickup {
  id: number;
  itemId: PickupItemId;
  tileId: number;
  pos: Vec3;
  placedYear: number;
}

export interface WorldTickerEvent {
  id: number;
  year: number;
  icon: string;
  text: string;
  pos: Vec3 | null;
  tileId?: number;
  citizenId?: number;
  settlementId?: number;
  civId?: number;
}

export type CelestialBodyId = string; // 'home', 'moon', 'ares_exo', 'pyros', 'kryos_ii', 'xeno_vael', ...
export type CelestialBodyKind =
  | 'home_planet'
  | 'moon'
  | 'desert_exo'
  | 'volcanic_exo'
  | 'ice_exo'
  | 'alien_exo'
  /** Phase 6C: homeworld of a living alien power */
  | 'alien_home';

/** Simple circular orbit metadata (home system, astronomical units / game years). */
export interface CelestialOrbit {
  parentId: CelestialBodyId | null;
  radiusAU: number;
  periodYears: number;
  phase: number;
}

export interface CelestialBody {
  id: CelestialBodyId;
  name: string;
  kind: CelestialBodyKind;
  icon: string;
  description: string;
  discovered: boolean;
  discoveryEpochHint: string;
  hasAtmosphere: boolean;
  hasOcean: boolean;
  hasClouds: boolean;
  /** Geodesic subdivision level used for this body's tile grid */
  subdivisions: number;
  /** Visual sphere radius multiplier relative to PLANET_RADIUS when viewed in focus (1.0 for home, ~0.82 for moon) */
  visualScale: number;
  /** Dedicated geodesic tiles for off-world bodies (empty array for 'home' which uses WorldState.tiles) */
  tiles: Tile[];
  /** Phase 6A: Observatory scan progress 0..100 until discovery (100 for already discovered bodies) */
  scanProgress: number;
  orbit: CelestialOrbit;
  /** Phase 6D: Planetary terraforming progress 0..100 for exoplanets */
  terraformProgress?: number;
  /** Phase 6D: True once terraforming reached 100 % (living biosphere, reduced life-support drain) */
  terraformed?: boolean;
}

/** Phase 6A: abstract off-world colony tiers (no per-citizen AI on the Moon — 60 FPS!). */
export type ColonyTier = 'outpost' | 'dome' | 'base';

export type ColonyBuildingType =
  | 'landing_pad'
  | 'he3_extractor'
  | 'pressure_dome'
  | 'lunar_observatory'
  // Phase 6B
  | 'fusion_reactor'
  | 'xeno_lab'
  // Phase 6D
  | 'terraform_station';

export interface ColonyNeeds {
  water: number;
  food: number;
  lifeSupport: number;
  health: number;
  morale: number;
}

export interface OffworldColony {
  id: number;
  civId: number;
  bodyId: CelestialBodyId;
  tileId: number;
  name: string;
  foundedYear: number;
  tier: ColonyTier;
  /** Abstract head count — no Citizen agents */
  population: number;
  goods: GoodsStock;
  buildings: ColonyBuildingType[];
  /** 0..100 — drops without water, food & life-support kits */
  lifeSupport: number;
  morale: number;
  /** Detailed 5-need telemetry for off-world colonies (0..100 each) */
  needs?: ColonyNeeds;
  /** True when colony_craft >= 55 and sufficient water powers dome hydroponics */
  hydroponicsActive?: boolean;
  shortages: string[];
  chronicle: MemoryEntry[];
  /** Lifetime totals (drive epoch gates & UI) */
  he3Harvested: number;
  titaniumHarvested: number;
  he3ShippedHome: number;
}

export type ShipMissionKind = 'expedition' | 'colony_ship' | 'freighter' | 'envoy';
export type ShipMissionStatus = 'en_route' | 'arrived' | 'failed';
export type PropulsionTier = 'chemical' | 'fusion' | 'warp' | 'gate';

export interface ShipMission {
  id: number;
  civId: number;
  kind: ShipMissionKind;
  status: ShipMissionStatus;
  name: string;
  fromBodyId: CelestialBodyId;
  toBodyId: CelestialBodyId;
  /** Launching settlement (home) — used for 3D rocket start position */
  fromSettlementId: number | null;
  targetColonyId: number | null;
  /** Fractional game years */
  launchYear: number;
  arrivalYear: number;
  cargo: GoodsStock;
  crew: number;
  /** Phase 6B/6C: chemical H₂ rocket, Helium-3 fusion drive or interstellar warp jump (legacy saves default to 'chemical') */
  drive: PropulsionTier;
  /** Short outcome note for the mission log (failure reason, delivery summary) */
  note: string;
  /** Phase 6C: alien power an interstellar envoy/freighter is heading for */
  targetAlienId?: number | null;
}

/** Phase 6B: alien technology fragments recovered from Xeno-Ruins. */
export type AlienTechFragmentId = 'xeno_propulsion' | 'xeno_shields' | 'xeno_terraforming' | 'xeno_cognition';

/** Phase 6B: an ancient alien ruin on an exoplanet, excavated by nearby colonies. */
export interface XenoSite {
  id: number;
  bodyId: CelestialBodyId;
  tileId: number;
  name: string;
  lore: string;
  techFragment: AlienTechFragmentId;
  /** Furthest dig progress of any civ (display) */
  excavationProgress: number; // 0..100
  hazardLevel: number; // 0..1
  /** First civ to fully excavate the ruin */
  excavatedByCivId: number | null;
  /** Each civ digs on its own: dig progress per civ id (0..100) */
  progressByCivId: Record<number, number>;
  /** Civs that recovered this ruin's fragment (every civ can recover it once) */
  recoveredByCivIds: number[];
}

export type StarType = 'yellow_dwarf' | 'cyan_emerald' | 'gold_giant' | 'violet_crystal' | 'crimson_binary';

/** Phase 6C: a star system in galaxy coordinates (1 unit = 1 light year; the home system sits at the origin). */
export interface StarSystem {
  id: string;
  name: string;
  pos: { x: number; y: number; z: number };
  starColor: string;
  starType: StarType;
  distanceLy: number;
  discovered: boolean;
  /** Deep-space scan progress 0..100 until discovery */
  scanProgress: number;
  bodyIds: CelestialBodyId[];
  ownerAlienId: number | null;
  description: string;
}

export type AlienArchetype = 'traders' | 'crystal_choir' | 'machine_wardens' | 'dominion';

/** Phase 6C: a living alien civilization (abstract — no citizen agents). */
export interface AlienPower {
  id: number;
  name: string;
  archetype: AlienArchetype;
  homeSystemId: string;
  controlledBodyIds: CelestialBodyId[];
  color: string;
  icon: string;
  description: string;
  techLevel: number;
  fleetStrength: number;
  wants: GoodId[];
  offers: GoodId[];
  temperament: { trust: number; aggression: number; curiosity: number };
  contactedByCivIds: number[];
  tradeCount: number;
}

/** Phase 6D: Galactic Megaprojects, Transcendence & New Game+ Legacy. */
export type MegaprojectId = 'dyson_swarm' | 'jump_gate_network' | 'terraform_mirror' | 'star_archive';

export interface MegaprojectState {
  id: MegaprojectId;
  progress: number; // 0..100
  completedYear: number | null;
  contributorCivIds: number[];
  /** Optional target body for terraform_mirror */
  targetBodyId?: CelestialBodyId | null;
}

export type TranscendencePathId = 'cosmic_mind' | 'living_garden' | 'galactic_symphony' | 'eternal_builders';

export interface TranscendenceRecord {
  year: number;
  civId: number;
  civName: string;
  path: TranscendencePathId;
  title: string;
  summary: string;
}

export type LegacyBonusId = 'legacy_mind' | 'legacy_garden' | 'legacy_symphony' | 'legacy_builders';

export interface WorldState {
  planetName: string;
  planetType: PlanetType;
  planetSize: PlanetSize;
  seed: number;
  subdivisions: number;
  tick: number;
  year: number;
  /** 0..1 fraction within current year (drives seasons & axial tilt) */
  yearProgress: number;
  seasonNorth: Season;
  worldPoints: number;
  pointsPerYear: number;
  globalCo2: number;
  globalTempDelta: number;
  /** Temporary crisis & golden-age timers (in game years) */
  activeDroughtYears: number;
  activeStormYears: number;
  activeGoldenAgeYears: number;
  activePlagueYears: number;
  /** Earliest game year when each World-Spirit Creation Power can be used again */
  creationCooldowns: Partial<Record<string, number>>;
  tiles: Tile[];
  civilizations: Civilization[];
  settlements: Settlement[];
  citizens: Citizen[];
  pickups: WorldPickup[];
  artifacts: WorldArtifact[];
  /** Unique Epoch Artifacts discovered by pure luck, sitting in the player's Artefakt-Tresor */
  discoveredArtifactIds: ArtifactId[];
  /** Permanently sold unique artifacts (1/3 deploy value — can never be found again) */
  soldArtifactIds: ArtifactId[];
  /** Deployed artifact count per epoch (1..6), strictly enforcing MAX_ARTIFACTS_PER_EPOCH = 3 */
  artifactsPlayedByEpoch: Record<number, number>;
  activeDecrees: ActiveDecree[];
  maxDecreeSlots: number;
  /** 5-slot decree draft pool; a slot is null while the decree drafted from it is active */
  offeredDecreeIds: (DecreeId | null)[];
  diplomacy: DiplomacyRelation[];
  pendingDilemma: DilemmaEvent | null;
  myths: WorldMyth[];
  wonders: WorldWonder[];
  monuments: Monument[];
  masterworks: Masterwork[];
  satellites: OrbitalSatellite[];
  crashedShips: CrashedShip[];
  meteorSites: MeteorSite[];
  ruins: WorldRuin[];
  historySnapshots: HistorySnapshot[];
  clouds: WeatherCloud[];
  effects: VisualEffect[];
  ticker: WorldTickerEvent[];
  chronicle: MemoryEntry[];
  /** Celestial body currently shown in the 3D viewport (the home simulation always keeps ticking) */
  activeBodyId: CelestialBodyId;
  celestialBodies: CelestialBody[];
  /** Phase 6A: abstract off-world colonies & rocket missions */
  colonies: OffworldColony[];
  missions: ShipMission[];
  /** Phase 6B: Xeno-Ruins on exoplanets */
  xenoSites: XenoSite[];
  /** Phase 6C: home system + procedural neighbor star systems */
  starSystems: StarSystem[];
  /** Phase 6C: the four living alien powers */
  alienPowers: AlienPower[];
  /** Phase 6C: civ ↔ alien relations (`civAId` = civ id, `civBId` = −alien id) */
  xenoRelations: DiplomacyRelation[];
  /** Phase 6C: Friedliche Galaxie — disables every alien conflict & raid */
  peacefulGalaxy: boolean;
  /** Phase 6D: Cooperative galactic megaprojects */
  megaprojects: MegaprojectState[];
  /** Phase 6D: First civilization to achieve Epoch 10 Transcendence */
  transcendence: TranscendenceRecord | null;
  /** Phase 6D: Active New Game+ Legacy Perk chosen at world creation */
  activeLegacy?: LegacyBonusId | null;
  /** Dirty tile IDs for incremental 3D planet mesh updates */
  dirtyTiles: Set<number>;
  allTilesDirty: boolean;
}

export type SelectionTarget =
  | { kind: 'citizen'; id: number }
  | { kind: 'settlement'; id: number }
  | { kind: 'civ'; id: number }
  | { kind: 'tile'; id: number }
  | null;
