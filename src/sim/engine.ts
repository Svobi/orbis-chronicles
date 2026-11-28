import {
  ARTIFACT_BY_ACTION,
  ARTIFACT_BY_ID,
  ARTIFACT_CATALOG,
  ArtifactEpoch,
  ArtifactMeta,
  MAX_ARTIFACTS_PER_EPOCH,
  getArtifactBonusesForCiv,
  getArtifactSellValue,
  stepArtifactResearchYearly,
  syncArtifactPositions,
} from './artifacts';
import {
  chooseRoleForCitizen,
  computeCitizenIntelligence,
  createInitialNeeds,
  pickTraits,
  pushMemory,
  stepCitizensAndSettlements,
} from './citizenAI';
import {
  BASE_YEARLY_DISCOVERY,
  FATE_CARD_BY_ID,
  FateCardDef,
  HOARD_CONSUME_YEARS,
  MAX_HELD_CARDS,
  FATE_CARD_POOL,
  gainCardDiscovery,
  getActionTargetScope,
  getCardIdForResource,
  getCivPrayerRadiusTiles,
  pickEpochCardWithReason,
} from './cards';
import { XenoDiplomacyAction, XENO_ACTION_META, applyXenoDiplomacy, establishFirstContact, findXenoRelation, stepAlienPowersYearly, xenoStatusFromScore } from './alienPowers';
import { generateInitialCelestialBodies, materializeTiles } from './celestial';
import {
  CREATION_POWER_BY_ID,
  DESTRUCTIVE_OVERWRITE_ACTIONS,
  getCreationPowerCooldownRemaining,
  getCreationPowerCost,
  needsOverwriteWarning,
} from './creationPowers';
import { annexDistrictTile, findAdjacentSettlement, getSettlementSpaceUsage, getSettlementTileIds, isBuildableDistrictLand } from './citySpace';
import { SpaceHooks, applyScanProgress, ensureColonyNeeds, pushSpaceMemory, stepColoniesYearly } from './colonies';
import { ACTION_BY_ID, EPOCH_NAMES, MAX_EPOCH, PICKUP_META, RESOURCE_LABELS } from './data/catalog';
import {
  GOOD_BY_ID,
  MAX_DEPOSIT_RARITY,
  addGood,
  createInitialMastery,
  createStarterGoods,
  getDepositCategory,
  getDepositMaxCapacity,
  getDepositRarityMeta,
  getGood,
  getMasteryCapForEpoch,
  getTotalFood,
} from './data/economyCatalog';
import {
  captureHistorySnapshot,
  createAncientRuin,
  stepCosmicAndRuinsYearly,
  triggerMeteorImpact,
  triggerSpaceshipCrash,
} from './cosmicEvents';
import {
  DECREE_BY_ID,
  MAX_ACTIVE_DECREES,
  evaluateDecreeCultureFit,
  fillDecreeOffers,
  getDecreeModifiersForCiv,
  getDecreeUpkeepPerYear,
  getTotalDecreeUpkeepPerYear,
  refillDecreeOffer,
} from './decrees';
import { getOrCreateRelation, resolveAutonomousWorldEvent, stepDiplomacyYearly } from './diplomacyAndEvents';
import { stepEcosystemYearly } from './ecosystem';
import {
  HERO_TITLES,
  erectHeroMonument,
  getCompletedWonderBonusesForCiv,
  getMythBonusesForCiv,
  launchOrbitalSatellite,
  maybeCreateHeroMasterwork,
  maybeFoundMythForCiv,
  stepWondersYearly,
} from './mythsAndWonders';
import { discoverStarSystem, generateGalaxy, stepGalaxyDiscoveryYearly } from './galaxy';
import {
  MEGAPROJECT_BY_ID,
  advanceMegaprojectProgress,
  getStarArchiveResearchMult,
  isMegaprojectCompleted,
  stepMegaprojectsYearly,
  triggerTranscendence,
} from './megaprojects';
import { stepMissionsYearly } from './missions';
import { CIV_PALETTES, PLANET_NAMES, generateCitizenName, generateCivName, generateSettlementName } from './names';
import {
  evaluateEpochBlockers,
  stepSettlementProductionYearly,
  syncLegacyStockpile,
} from './production';
import { SeededRng, hashStringToSeed } from './rng';
import { stepSpaceAIYearly } from './spaceAI';
import { applyTerraformingBiomes, isTerraformableExoplanet, stepTerraformingYearly } from './terraform';
import { seedXenoSites, stepXenoSitesYearly } from './xeno';
import {
  ActionResult,
  ArtifactId,
  CelestialBody,
  CelestialBodyId,
  Citizen,
  CitizenRole,
  Civilization,
  DecreeId,
  EverydayItemId,
  GoodId,
  HistorySnapshot,
  LegacyBonusId,
  MasteryDomainId,
  PlanetSize,
  PlanetType,
  ResourceType,
  Season,
  SelectionTarget,
  Settlement,
  ShipPayloadKind,
  Tile,
  WorldActionId,
  WorldState,
} from './types';
import { Vec3, dot3, norm3 } from './vec3';
import {
  classifyBiome,
  computeFertility,
  generatePlanetTiles,
  getPlanetSizeFrequency,
  inferPlanetSizeFromTileCount,
} from './worldGen';

export type SoundCue =
  | 'terraform'
  | 'resource'
  | 'new_civ'
  | 'gift'
  | 'build'
  | 'birth'
  | 'poke'
  | 'milestone'
  | 'sacrifice';

export interface WorldInitOptions {
  seed?: number;
  planetName?: string;
  planetType?: PlanetType;
  planetSize?: PlanetSize;
  subdivisions?: number;
  activeLegacy?: LegacyBonusId | null;
}

const YEAR_DURATION_SIM_SECONDS = 22;
const FIXED_DT = 0.05; // 20 Hz deterministic simulation ticks
/** "Verzweifeltes Gebet": civs in acute survival distress discover cards twice as fast… */
const DESPERATION_DISCOVERY_MULT = 2;
/** …and sacrifice them to the player from this devotion on (instead of 75). */
const DESPERATION_SACRIFICE_DEVOTION = 45;
/** Fulfilled prayer: sacrificed card played inside the donor civ's 3-ring territory radius (or instant). */
const PRAYER_ANSWERED_DEVOTION = 14;
const PRAYER_ANSWERED_HAPPINESS = 10;
const PRAYER_ANSWERED_POINTS = 4;
const PRAYER_GIVEN_TO_RIVAL_DEVOTION = 10;
const PRAYER_IGNORED_DEVOTION = 4;
const PRAYER_RECYCLED_DEVOTION = 6;

export class WorldEngine {
  public state: WorldState;
  public onSoundCue?: (cue: SoundCue) => void;
  public onCardSacrificed?: (
    cardDefId: string,
    civ: Civilization,
    blessed: boolean,
    reason?: string,
    settlementId?: number,
    settlementName?: string,
  ) => void;
  public onCardBlessed?: (civ: Civilization) => void;
  public onArtifactFound?: (meta: ArtifactMeta, civ: Civilization) => void;

  private rng: SeededRng;
  /** Separate stream for the decree draft pool so offers never shift the world simulation's RNG */
  private decreeRng: SeededRng;
  private nextEntityId = 1;
  private nextDynastyId = 1;
  private nextPickupId = 1;
  private nextEffectId = 1;
  private nextTickerId = 1;
  private accumulator = 0;

  constructor(options: WorldInitOptions = {}) {
    const seed = options.seed ?? Math.floor(Math.random() * 1_000_000) + 1;
    this.rng = new SeededRng(seed);
    this.decreeRng = new SeededRng(seed ^ 0x5eed);
    this.state = this.createInitialState(
      seed,
      options.planetName ?? this.rng.pick(PLANET_NAMES),
      options.planetType ?? 'earthlike',
      options.planetSize ?? (options.subdivisions !== undefined ? undefined : 'normal'),
      options.subdivisions,
      options.activeLegacy ?? null,
    );
  }

  public resetWorld(options: WorldInitOptions): void {
    const seed =
      options.seed ??
      (options.planetName ? hashStringToSeed(options.planetName + Date.now()) : Math.floor(Math.random() * 1_000_000) + 1);
    this.rng = new SeededRng(seed);
    this.decreeRng = new SeededRng(seed ^ 0x5eed);
    this.nextEntityId = 1;
    this.nextDynastyId = 1;
    this.nextPickupId = 1;
    this.nextEffectId = 1;
    this.nextTickerId = 1;
    this.accumulator = 0;
    this.state = this.createInitialState(
      seed,
      options.planetName || this.rng.pick(PLANET_NAMES),
      options.planetType ?? 'earthlike',
      options.planetSize ?? (options.subdivisions !== undefined ? undefined : 'normal'),
      options.subdivisions,
      options.activeLegacy ?? null,
    );
  }

  private createInitialState(
    seed: number,
    planetName: string,
    planetType: PlanetType,
    requestedSize: PlanetSize | undefined,
    subdivisionsOverride: number | undefined,
    activeLegacy: LegacyBonusId | null = null,
  ): WorldState {
    const frequency =
      requestedSize !== undefined
        ? getPlanetSizeFrequency(requestedSize)
        : subdivisionsOverride !== undefined
          ? 1 << subdivisionsOverride
          : getPlanetSizeFrequency('normal');
    const { tiles, clouds } = generatePlanetTiles(seed, planetType, frequency);
    const planetSize = requestedSize ?? inferPlanetSizeFromTileCount(tiles.length);
    const subdivisions = subdivisionsOverride ?? Math.round(Math.log2(frequency));
    if (activeLegacy === 'legacy_garden') {
      for (const t of tiles) {
        if (!t.isWater && t.biome !== 'mountain' && t.biome !== 'snow') {
          t.fertility = Math.min(1, Number((t.fertility + 0.12).toFixed(2)));
        }
      }
    }
    const celestialBodies = generateInitialCelestialBodies(seed, planetName);
    const galaxy = generateGalaxy(seed);
    const state: WorldState = {
      planetName,
      planetType,
      planetSize,
      seed,
      subdivisions,
      tick: 0,
      year: 1,
      yearProgress: 0.15,
      seasonNorth: 'spring',
      worldPoints: activeLegacy === 'legacy_builders' ? 15 : 0,
      pointsPerYear: 0,
      globalCo2: 280,
      globalTempDelta: 0,
      activeDroughtYears: 0,
      activeStormYears: 0,
      activeGoldenAgeYears: 0,
      activePlagueYears: 0,
      creationCooldowns: {},
      tiles,
      civilizations: [],
      settlements: [],
      citizens: [],
      pickups: [],
      artifacts: [],
      discoveredArtifactIds: [],
      soldArtifactIds: [],
      artifactsPlayedByEpoch: {},
      activeDecrees: [],
      maxDecreeSlots: MAX_ACTIVE_DECREES,
      offeredDecreeIds: [],
      diplomacy: [],
      pendingDilemma: null,
      myths: [],
      wonders: [],
      monuments: [],
      masterworks: [],
      satellites: [],
      crashedShips: [],
      meteorSites: [],
      ruins: [],
      historySnapshots: [],
      clouds,
      effects: [],
      ticker: [],
      chronicle: [
        {
          year: 1,
          icon: '🌍',
          text: `Der Planet ${planetName} erwacht zum Leben.`,
        },
      ],
      activeBodyId: 'home',
      celestialBodies,
      colonies: [],
      missions: [],
      xenoSites: seedXenoSites(seed, celestialBodies),
      starSystems: galaxy.starSystems,
      alienPowers: galaxy.alienPowers,
      xenoRelations: [],
      peacefulGalaxy: false,
      megaprojects: [],
      transcendence: null,
      activeLegacy,
      dirtyTiles: new Set<number>(),
      allTilesDirty: true,
    };

    this.state = state;
    fillDecreeOffers(state, this.decreeRng);

    // Seed 2 ancient overgrown ruins of forgotten forebears for future archaeologists!
    const ruinLore = [
      { name: 'Alt-Vaelora', lore: 'Eine vergessene Sternenwarte aus der Zeit vor den ersten Feuern.' },
      { name: 'Sunken-Solis', lore: 'Tontafeln berichten von einer uralten Handelsstadt der Ahnen.' },
    ];
    const freeLand = tiles.filter((t) => !t.isWater && t.biome !== 'mountain' && t.landmark === 'none');
    for (const r of ruinLore) {
      if (freeLand.length === 0) break;
      const picked = this.rng.pick(freeLand);
      if (picked.landmark === 'none') {
        createAncientRuin(state, picked, r.name, r.lore, this.nextEntityId++);
      }
    }

    captureHistorySnapshot(state, `Der Planet ${planetName} erwacht zum Leben.`);
    return state;
  }

  /** Advance simulation by `dtSeconds` (already scaled by player speed multiplier). */
  public step(dtSeconds: number): void {
    if (dtSeconds <= 0) return;
    this.accumulator = Math.min(this.accumulator + dtSeconds, 0.5);
    while (this.accumulator >= FIXED_DT) {
      this.stepFixed(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }
  }

  private stepFixed(dt: number): void {
    const s = this.state;
    s.tick += 1;

    // Advance calendar & seasons
    const prevSeason = s.seasonNorth;
    s.yearProgress += dt / YEAR_DURATION_SIM_SECONDS;
    if (s.yearProgress >= 1) {
      s.yearProgress -= 1;
      s.year += 1;
      this.onNewYear();
    }
    // Rockets land as soon as their (fractional-year) arrival time passes — O(missions), cheap
    if (s.missions.length > 0 && s.missions.some((m) => m.status === 'en_route' && m.arrivalYear <= s.year + s.yearProgress)) {
      stepMissionsYearly(s, this.createSpaceHooks());
    }
    s.seasonNorth =
      s.yearProgress < 0.25
        ? 'spring'
        : s.yearProgress < 0.5
          ? 'summer'
          : s.yearProgress < 0.75
            ? 'autumn'
            : 'winter';
    if (s.seasonNorth !== prevSeason) {
      s.allTilesDirty = true;
    }

    // Rotate weather clouds & Epoch-6 orbital satellites smoothly around the sphere
    const stormBoost = s.activeStormYears > 0 ? 2.4 : 1;
    for (const cloud of s.clouds) {
      cloud.pos = rotateAroundAxis(cloud.pos, cloud.axis, cloud.speed * stormBoost * dt);
    }
    for (const sat of s.satellites) {
      sat.pos = rotateAroundAxis(sat.pos, sat.axis, sat.speed * dt);
    }

    // Update transient visual effects
    if (s.effects.length > 0) {
      for (const eff of s.effects) eff.age += dt;
      s.effects = s.effects.filter((e) => e.age < e.duration);
    }

    // Passive World Points flow: 100% generated by living civilizations based on size, happiness, epoch, devotion & Harmony Resonator!
    const activeCivCount = s.civilizations.filter((civ) => s.citizens.some((c) => c.civId === civ.id)).length;
    const multiCivDamp = 1 / (1 + Math.max(0, activeCivCount - 1) * 0.18);
    let totalPointsPerYear = 0;
    for (const civ of s.civilizations) {
      let civPop = 0;
      let happySum = 0;
      for (const c of s.citizens) {
        if (c.civId === civ.id) {
          civPop++;
          happySum += c.needs.happiness;
        }
      }
      if (civPop === 0) {
        civ.pointsPerYear = 0;
        continue;
      }
      const avgHappy = happySum / civPop;
      const sizeFactor = Math.sqrt(civPop);
      const happyFactor = Math.max(0.1, Math.pow(avgHappy / 60, 1.35));
      const epochMult = 1 + (civ.epoch - 1) * 0.25;
      const devotionMult = 0.75 + (civ.devotion / 100) * 0.5;
      const artBonus = getArtifactBonusesForCiv(s, civ);
      const wonderBonus = getCompletedWonderBonusesForCiv(s, civ.id);
      const goldenMult = s.activeGoldenAgeYears > 0 ? 1.3 : 1;
      const civRate =
        (0.85 * sizeFactor * happyFactor * epochMult * devotionMult * artBonus.worldPointsMult +
          artBonus.worldPointsPerYear +
          wonderBonus.pointsPerYearBonus) *
        goldenMult *
        multiCivDamp;
      civ.pointsPerYear = Number(civRate.toFixed(1));
      totalPointsPerYear += civRate;
    }
    // Ongoing decree upkeep (⚡/Jahr) is deducted continuously; Dyson Swarm grants +18 ⚡/Jahr passive!
    if (isMegaprojectCompleted(s, 'dyson_swarm')) {
      totalPointsPerYear += 18;
    }
    const decreeUpkeep = getTotalDecreeUpkeepPerYear(s.activeDecrees);
    const netPointsPerYear = totalPointsPerYear - decreeUpkeep;
    s.pointsPerYear = Number(netPointsPerYear.toFixed(1));
    if (netPointsPerYear !== 0) {
      s.worldPoints = Math.max(0, s.worldPoints + (netPointsPerYear / YEAR_DURATION_SIM_SECONDS) * dt);
    }
    if (s.worldPoints <= 0 && netPointsPerYear < 0 && s.activeDecrees.length > 0) {
      this.autoEndMostExpensiveDecree();
    }

    // Step citizens & settlements
    stepCitizensAndSettlements(s, dt, this.rng, {
      onEffect: (kind, tile, color) => {
        this.emitEffect(kind, tile.center, color, 1.4);
        this.onSoundCue?.(kind);
      },
      onTicker: (icon, text, tile, extra) => {
        this.pushTicker(icon, text, tile.center, { tileId: tile.id, ...extra });
      },
      onMilestonePoints: (amount) => {
        s.worldPoints += amount;
      },
      onCreateChild: (parent, settlement, civ) => {
        this.createChildCitizen(parent, settlement, civ);
      },
      onPickupDiscovered: (pickup, finder, settlement, civ) => {
        const meta = PICKUP_META[pickup.itemId];
        const tile = this.state.tiles[pickup.tileId];
        const itemKey = pickup.itemId as EverydayItemId;
        if (!finder.equipment.includes(itemKey)) {
          finder.equipment.push(itemKey);
        }
        const alreadyKnown = civ.knownItems.includes(itemKey);
        if (!alreadyKnown) {
          civ.knownItems.push(itemKey);
          this.favorCiv(civ, 12, `Entdeckte Gabe: ${meta.label}`);
        } else {
          this.favorCiv(civ, 5, `Weiterer Fund: ${meta.label}`);
        }
        finder.thought =
          itemKey === 'donkey'
            ? `Ich habe ein zahmes Esel-Paar entdeckt und nach ${settlement.name} gebracht!`
            : `Unglaublich! Ich habe ${meta.label} gefunden — das ganze Volk wird daraus lernen!`;
        finder.needs.happiness = Math.min(100, finder.needs.happiness + 18);
        pushMemory(finder.memories, {
          year: this.state.year,
          icon: meta.icon,
          text: `Entdeckte ${meta.label} in der Wildnis für ${civ.name}!`,
        });
        pushMemory(settlement.chronicle, {
          year: this.state.year,
          icon: meta.icon,
          text: `${finder.name} entdeckte ${meta.label} und brachte die Gabe ins Dorf.`,
        });
        pushMemory(
          this.state.chronicle,
          {
            year: this.state.year,
            icon: meta.icon,
            text: `${finder.name} (${civ.name}) entdeckte „${meta.label}“!`,
          },
          50,
        );
        this.emitEffect('gift', tile.center, '#fbbf24', 1.8);
        this.pushTicker(
          meta.icon,
          `${finder.name} (${civ.name}) hat ${meta.label} entdeckt!`,
          tile.center,
          { citizenId: finder.id, settlementId: settlement.id, civId: civ.id, tileId: tile.id },
        );
        this.onSoundCue?.('milestone');
      },
      onArtifactDiscovered: (artifact, finder, settlement, civ) => {
        const meta = ARTIFACT_BY_ID.get(artifact.id)!;
        const tile = this.state.tiles[artifact.tileId];
        artifact.holderKind = 'citizen';
        artifact.holderCitizenId = finder.id;
        artifact.holderSettlementId = null;
        artifact.ownerCivId = civ.id;
        artifact.pos = { ...finder.pos };
        artifact.tileId = finder.tileId;

        this.favorCiv(civ, 18, `Unikat gefunden: ${meta.label}`);
        finder.needs.happiness = Math.min(100, finder.needs.happiness + 25);
        finder.thought = `Ich trage das einzigartige Artefakt ${meta.label}! ${civ.name} wird ewig davon erzählen!`;

        // Seed of Life immediately heals nearby land on discovery!
        if (artifact.id === 'seed_of_life') {
          tile.fertility = 1;
          for (const nId of tile.neighbors) {
            const n = this.state.tiles[nId];
            if (!n.isWater) {
              n.fertility = 1;
              if (n.biome === 'desert' || n.biome === 'savanna') n.biome = 'grassland';
              this.state.dirtyTiles.add(nId);
            }
          }
        }

        pushMemory(
          artifact.provenance,
          {
            year: this.state.year,
            icon: meta.icon,
            text: `Entdeckt und getragen von ${finder.name} (${civ.name}).`,
          },
          24,
        );
        pushMemory(finder.memories, {
          year: this.state.year,
          icon: meta.icon,
          text: `Entdeckte das legendäre Unikat „${meta.label}“!`,
        });
        pushMemory(settlement.chronicle, {
          year: this.state.year,
          icon: meta.icon,
          text: `${finder.name} brachte das einzigartige Artefakt ${meta.label} ins Volk!`,
        });
        pushMemory(
          this.state.chronicle,
          {
            year: this.state.year,
            icon: meta.icon,
            text: `${finder.name} (${civ.name}) hat das legendäre Artefakt ${meta.label} entdeckt!`,
          },
          50,
        );
        this.emitEffect('sacrifice', tile.center, meta.colorHex, 2.2);
        this.pushTicker(
          meta.icon,
          `${finder.name} (${civ.name}) trägt nun das Unikat ${meta.label}!`,
          tile.center,
          { citizenId: finder.id, settlementId: settlement.id, civId: civ.id, tileId: tile.id },
        );
        this.onSoundCue?.('milestone');
      },
      onHeroDied: (hero, settlement, civ) => {
        erectHeroMonument(this.state, hero, settlement, this.nextEntityId++);
        const sTile = this.state.tiles[settlement.tileId];
        const msg = `Denkmal errichtet: ${settlement.name} ehrt die Legende ${hero.name} (${hero.heroTitle ?? 'Held'})!`;
        pushMemory(this.state.chronicle, { year: this.state.year, icon: '🗽', text: msg }, 50);
        this.pushTicker('🗽', msg, sTile.center, { settlementId: settlement.id, civId: civ.id });
      },
      onBuildingConstructed: (building, settlement, civ) => {
        gainCardDiscovery(this.state, civ, 4);
        if (building === 'spaceport') {
          launchOrbitalSatellite(this.state, civ, this.rng, this.nextEntityId++);
          const sTile = this.state.tiles[settlement.tileId];
          const msg = `🚀 ${civ.name} startet vom Raumhafen in ${settlement.name} einen neuen Orbit-Satelliten!`;
          pushMemory(this.state.chronicle, { year: this.state.year, icon: '🛰️', text: msg }, 50);
          this.pushTicker('🛰️', msg, sTile.center, { settlementId: settlement.id, civId: civ.id });
          this.onSoundCue?.('milestone');
        }
      },
    });

    // Keep carried 3D artifacts synchronized with their moving citizen keepers
    syncArtifactPositions(s);
  }

  /** Picks the Epoch card a civilization discovers, weighted by its shortages & work focus, and identifies the requesting settlement. */
  private discoverEpochCard(civ: Civilization): {
    card: FateCardDef;
    reason?: string;
    settlementId?: number;
    settlementName?: string;
  } {
    const s = this.state;
    const own = s.settlements.filter((st) => st.civId === civ.id);
    const cap = own.find((st) => st.isCapital) ?? own[0];
    const masteryEntries = Object.entries(civ.mastery) as [MasteryDomainId, number][];
    const top = masteryEntries.reduce<[MasteryDomainId, number] | null>((best, e) => (best && best[1] >= e[1] ? best : e), null);
    const oreStock = { copper: 0, metal: 0, quartz: 0 };
    for (const st of own) {
      oreStock.copper += getGood(st.goods, 'copper');
      oreStock.metal += getGood(st.goods, 'metal');
      oreStock.quartz += getGood(st.goods, 'quartz');
    }
    const picked = pickEpochCardWithReason(this.rng, {
      epoch: civ.epoch,
      oreStock,
      shortages: own.flatMap((st) => st.shortages),
      focusDomain: top && top[1] > 0 ? top[0] : null,
      excludeUniqueIds: [...s.civilizations.flatMap((c) => c.heldCardIds)],
      artifactChance: 0,
      needsCitySpace: own.some((st) => {
        const space = getSettlementSpaceUsage(s, st);
        return space.used / space.capacity >= 0.72;
      }),
    });
    const reqSettlement = this.pickRequestingSettlement(own, cap, picked.card, picked.reason);
    return {
      ...picked,
      settlementId: reqSettlement?.id,
      settlementName: reqSettlement?.name,
    };
  }

  private pickRequestingSettlement(
    own: Settlement[],
    cap: Settlement | undefined,
    card: FateCardDef,
    reason?: string,
  ): Settlement | undefined {
    if (own.length === 0) return undefined;
    if (card.id === 'card_expand_city') {
      return [...own].sort((a, b) => {
        const sa = getSettlementSpaceUsage(this.state, a);
        const sb = getSettlementSpaceUsage(this.state, b);
        return sb.used / sb.capacity - sa.used / sa.capacity;
      })[0];
    }
    if (reason) {
      const shortageTags = ['💧', '🍞', '🧂', '🪵', '🧥', '🌿'];
      const matchedTag = shortageTags.find((tag) => reason.startsWith(tag));
      if (matchedTag) {
        const affected = own
          .filter((st) => st.shortages.some((x) => x.startsWith(matchedTag)))
          .sort((a, b) => b.shortages.length - a.shortages.length || a.happiness - b.happiness);
        if (affected.length > 0) return affected[0];
      }
      const oreByCard: Record<string, 'copper' | 'metal' | 'quartz'> = {
        card_copper: 'copper',
        card_iron: 'metal',
        card_quartz: 'quartz',
      };
      const oreGood = oreByCard[card.id];
      if (oreGood) {
        return [...own].sort((a, b) => getGood(a.goods, oreGood) - getGood(b.goods, oreGood))[0];
      }
    }
    return cap ?? own[0];
  }

  private onNewYear(): void {
    const s = this.state;

    // Tick down temporary Dark Fate crisis timers
    if (s.activeDroughtYears > 0) {
      s.activeDroughtYears = Math.max(0, s.activeDroughtYears - 1);
      if (s.activeDroughtYears === 0) {
        this.pushTicker('🌧️', `Die große Dürre endet — Regen fällt wieder auf ${s.planetName}!`, null);
      }
    }
    if (s.activeStormYears > 0) {
      s.activeStormYears = Math.max(0, s.activeStormYears - 1);
      if (s.activeStormYears === 0) {
        this.pushTicker('🌤️', `Die heftigen Unwetter ziehen ab — der Himmel klärt sich.`, null);
      }
    }

    const researchMultByCiv = new Map<number, number>();

    // Candidates for this year's single world-wide artifact luck roll (lucky = has excavated an ancient ruin)
    const artifactFinders: { civ: Civilization; lucky: boolean }[] = [];
    for (const civ of s.civilizations) {
      const members = s.citizens.filter((c) => c.civId === civ.id);
      if (members.length === 0) continue;

      const dMod = getDecreeModifiersForCiv(s.activeDecrees, civ.id);
      const aBonus = getArtifactBonusesForCiv(s, civ);
      const mythBonus = getMythBonusesForCiv(s, civ);
      const wonderBonus = getCompletedWonderBonusesForCiv(s, civ.id);
      const hasLivingHero = members.some((m) => m.isHero);
      const resMult =
        dMod.researchMult *
        aBonus.researchMult *
        mythBonus.researchMult *
        wonderBonus.researchMult *
        getStarArchiveResearchMult(s, civ.id) *
        (s.activeLegacy === 'legacy_mind' ? 1.15 : 1) *
        (hasLivingHero ? 1.5 : 1);
      researchMultByCiv.set(civ.id, resMult);

      // Emergent Myth / Religion / Philosophy founding (from Year 3 onward)
      const capForMyth = s.settlements.find((st) => st.civId === civ.id);
      if (civ.mythId === null && capForMyth && s.year - civ.foundedYear >= 2 && this.rng.chance(0.32)) {
        const myth = maybeFoundMythForCiv(s, civ, capForMyth, this.rng);
        if (myth) {
          const mTile = s.tiles[capForMyth.tileId];
          const msg = `Neues Weltbild: ${civ.name} begründet „${myth.name}“ (${myth.bonusSummary})!`;
          pushMemory(s.chronicle, { year: s.year, icon: myth.icon, text: msg }, 50);
          this.pushTicker(myth.icon, msg, mTile.center, { civId: civ.id, settlementId: capForMyth.id });
          this.onSoundCue?.('gift');
        }
      }

      // Hero Masterwork creation
      for (const hero of members) {
        if (hero.isHero && maybeCreateHeroMasterwork(s, hero, civ, this.rng, this.nextEntityId++)) {
          const hTile = s.tiles[hero.tileId];
          const msg = `Meisterwerk! ${hero.name} (${civ.name}) erschafft „${hero.masterworkCreated}“!`;
          pushMemory(s.chronicle, { year: s.year, icon: '🌟', text: msg }, 50);
          this.pushTicker('🌟', msg, hTile.center, { citizenId: hero.id, civId: civ.id });
          this.onSoundCue?.('milestone');
        }
      }

      const avgInt = members.reduce((sum, c) => sum + c.intelligence, 0) / members.length;
      const libraries = s.settlements
        .filter((st) => st.civId === civ.id)
        .reduce((n, st) => n + st.buildings.filter((b) => b === 'library').length, 0);
      civ.intelligence = Math.round(Math.min(100, avgInt + libraries * 6 + aBonus.intelligenceBonus));

      const knowledge = s.settlements
        .filter((st) => st.civId === civ.id)
        .reduce((sum, st) => sum + st.stockpile.knowledge, 0);
      // Phase 5: Authentic Generational Pacing (~50-80 game years per Epoch) + Material/Mastery Epoch Gates!
      const yearlyEpochGain = (0.95 + libraries * 0.55 + Math.min(2.2, knowledge * 0.008)) * resMult;
      civ.epochProgress = Math.min(100, Number((civ.epochProgress + yearlyEpochGain).toFixed(2)));
      civ.epochBlockers = evaluateEpochBlockers(s, civ);

      if (civ.epochProgress >= 100 && civ.epoch < MAX_EPOCH && civ.epochBlockers.length === 0) {
        civ.epoch += 1;
        civ.epochProgress = 0;
        civ.epochBlockers = evaluateEpochBlockers(s, civ);
        const cap = s.settlements.find((st) => st.civId === civ.id);
        const capTile = cap ? s.tiles[cap.tileId] : null;
        const epochLabel = EPOCH_NAMES[civ.epoch - 1] ?? `Epoche ${civ.epoch}`;
        const msg = `${civ.name} erreicht die ${epochLabel}! (+20 ⚡)`;
        s.worldPoints += 20;
        pushMemory(s.chronicle, { year: s.year, icon: '✨', text: msg }, 50);
        if (capTile) {
          this.pushTicker('✨', msg, capTile.center, { civId: civ.id, settlementId: cap?.id });
          this.emitEffect('new_civ', capTile.center, civ.color, 2.2);
        }
        if (civ.epoch === 6) {
          launchOrbitalSatellite(s, civ, this.rng, this.nextEntityId++);
        }
        if (civ.epoch === 10 && s.transcendence === null) {
          triggerTranscendence(s, civ, this.createSpaceHooks());
        }
        this.onSoundCue?.('milestone');
      }

      // 1. Organic Epoch Card Discovery: steady background exploration + real work fills the discovery bar
      const cap = s.settlements.find((st) => st.civId === civ.id);
      const capTile = cap ? s.tiles[cap.tileId] : null;
      const avgHappy = members.reduce((sum, m) => sum + m.needs.happiness, 0) / members.length;
      // Acute survival distress → "Verzweifeltes Gebet": doubled discovery & a lower sacrifice threshold
      const inDistress =
        members.some((m) => m.needs.food < 20 || m.needs.thirst < 20 || m.needs.health < 35) ||
        s.settlements.some(
          (st) => st.civId === civ.id && st.shortages.some((x) => x.startsWith('💧') || x.startsWith('🍞')),
        );
      gainCardDiscovery(
        s,
        civ,
        BASE_YEARLY_DISCOVERY *
          (0.6 + Math.min(1, avgHappy / 100) * 0.6) *
          (inDistress ? DESPERATION_DISCOVERY_MULT : 1) *
          dMod.cardDiscoveryMult,
      );
      if (dMod.devotionPerYearBonus !== 0) {
        this.addDevotion(civ, dMod.devotionPerYearBonus, 'Aktive Fügungen');
      }
      if (civ.cardDiscoveryProgress >= 100 && civ.heldCardIds.length < MAX_HELD_CARDS && cap && capTile) {
        civ.cardDiscoveryProgress -= 100;
        const { card, reason, settlementId, settlementName } = this.discoverEpochCard(civ);
        civ.heldCardIds.push(card.id);
        if (reason) civ.heldCardReasons = { ...civ.heldCardReasons, [card.id]: reason };
        if (settlementId !== undefined && settlementName) {
          civ.heldCardSettlements = {
            ...civ.heldCardSettlements,
            [card.id]: { id: settlementId, name: settlementName },
          };
        }
        civ.heldCardYears = 0;
        const reqTile =
          (settlementId !== undefined ? s.tiles[s.settlements.find((st) => st.id === settlementId)?.tileId ?? -1] : undefined) ??
          capTile;
        const isVision = !card.isUniqueArtifact && card.epoch > civ.epoch;
        const msg = card.isUniqueArtifact
          ? `✨ Jahrhundert-Fund! ${civ.name} entdeckt das Unikat ${card.icon} ${card.label}!`
          : isVision
            ? `🔮 Zukunfts-Vision! ${civ.name} erahnt eine Epoche-${card.epoch}-Karte: ${card.icon} ${card.label}!`
            : `🃏 ${civ.name} entdeckt eine Epoche-${card.epoch}-Karte: ${card.icon} ${card.label}!`;
        pushMemory(s.chronicle, { year: s.year, icon: '🃏', text: msg }, 50);
        pushMemory(cap.chronicle, { year: s.year, icon: '🃏', text: `Karte entdeckt: ${card.icon} ${card.label}.` });
        this.pushTicker('🃏', msg, reqTile.center, { civId: civ.id, settlementId: settlementId ?? cap.id });
      }

      // 2. Sacrifice held cards to the player: devotion >= 75 always, 60..74 with 55% chance, else hoard
      let sacrificedCard = false;
      if (civ.heldCardIds.length > 0 && cap && capTile) {
        const willSacrifice =
          civ.devotion >= (inDistress ? DESPERATION_SACRIFICE_DEVOTION : 75) ||
          (civ.devotion >= 60 && this.rng.chance(0.55));
        if (willSacrifice) {
          const sacrificedId = civ.heldCardIds.shift()!;
          const card = FATE_CARD_BY_ID.get(sacrificedId);
          const reason = this.takeHeldCardReason(civ, sacrificedId);
          const reqSettlement = this.takeHeldCardSettlement(civ, sacrificedId);
          const targetSettlement = (reqSettlement && s.settlements.find((st) => st.id === reqSettlement.id)) ?? cap;
          const targetTile = s.tiles[targetSettlement.tileId] ?? capTile;
          civ.heldCardYears = 0;
          civ.sacrificesCount += 1;
          s.worldPoints += 8;
          sacrificedCard = true;
          if (card) {
            const blessed = civ.devotion >= 85 && this.rng.chance(0.4);
            const msg = `${civ.name} opfert dir voller Hingabe ${card.icon} „${card.label}“${blessed ? ' ✨ Geweiht (−50 % ⚡)' : ''} (+8 ⚡)!${reason ? ` ${reason}.` : ''}`;
            pushMemory(s.chronicle, { year: s.year, icon: '✨', text: msg }, 50);
            pushMemory(targetSettlement.chronicle, {
              year: s.year,
              icon: '✨',
              text: `Feierliches Opfer an den Weltgeist: ${card.label}.`,
            });
            for (const m of members.slice(0, 3)) {
              m.thought = `Voller Dankbarkeit opferten wir „${card.label}“ dem Weltgeist!`;
              pushMemory(m.memories, {
                year: s.year,
                icon: '✨',
                text: `Nahm am feierlichen Karten-Opfer für den Weltgeist teil.`,
              });
            }
            this.emitEffect('sacrifice', targetTile.center, '#fbbf24', 2.4);
            this.pushTicker('✨', msg, targetTile.center, { civId: civ.id, settlementId: targetSettlement.id });
            this.onSoundCue?.('sacrifice');
            this.onCardSacrificed?.(
              card.id,
              civ,
              blessed,
              reason,
              reqSettlement?.id ?? targetSettlement.id,
              reqSettlement?.name ?? targetSettlement.name,
            );
          }
        } else {
          civ.heldCardYears += 1;
          if (civ.heldCardYears >= HOARD_CONSUME_YEARS) {
            // Hoarded too long: the civ uses the card itself for a small internal blessing
            const consumedId = civ.heldCardIds.shift()!;
            const card = FATE_CARD_BY_ID.get(consumedId);
            this.takeHeldCardReason(civ, consumedId);
            this.takeHeldCardSettlement(civ, consumedId);
            civ.heldCardYears = 0;
            for (const m of members) m.needs.happiness = Math.min(100, m.needs.happiness + 10);
            cap.stockpile.knowledge += 12;
            const msg = `${civ.name} nutzt die lange gehortete Karte ${card ? `${card.icon} „${card.label}“` : ''} selbst (+10 Zufriedenheit, +12 Wissen).`;
            pushMemory(s.chronicle, { year: s.year, icon: '🃏', text: msg }, 50);
            this.pushTicker('🃏', msg, capTile.center, { civId: civ.id, settlementId: cap.id });
          }
        }
      }

      if (!sacrificedCard && civ.devotion >= 72 && cap && capTile) {
        // 3. Devoted civs sacrifice precious luxury gems/gold/honey OR surplus basic goods for ⚡!
        const nobleGoods: { id: GoodId; pts: number }[] = [
          { id: 'jewelry', pts: 20 },
          { id: 'diamond', pts: 18 },
          { id: 'ruby', pts: 16 },
          { id: 'gemstone', pts: 14 },
          { id: 'gold', pts: 14 },
          { id: 'porcelain', pts: 14 },
          { id: 'honey', pts: 12 },
        ];
        const nobleHit = nobleGoods.find((ng) => getGood(cap.goods, ng.id) >= 1);
        if (nobleHit) {
          addGood(cap.goods, nobleHit.id, -1);
          syncLegacyStockpile(cap);
          civ.sacrificesCount += 1;
          s.worldPoints += nobleHit.pts;
          const gMeta = GOOD_BY_ID.get(nobleHit.id)!;
          const msg = `${civ.name} opfert edle ${gMeta.icon} ${gMeta.label} am Altar (+${nobleHit.pts} ⚡)!`;
          pushMemory(cap.chronicle, { year: s.year, icon: gMeta.icon, text: `Opferte ${gMeta.label} für den Weltgeist.` });
          this.emitEffect('sacrifice', capTile.center, '#fbbf24', 2.2);
          this.pushTicker(gMeta.icon, msg, capTile.center, { civId: civ.id, settlementId: cap.id });
          this.onSoundCue?.('sacrifice');
          if (civ.devotion >= 82 && this.rng.chance(0.5)) {
            this.onCardBlessed?.(civ);
          }
        } else if (getTotalFood(cap.goods) >= 20 || getGood(cap.goods, 'wood') >= 20) {
          const sacrificeFood = getTotalFood(cap.goods) >= getGood(cap.goods, 'wood');
          if (sacrificeFood) addGood(cap.goods, 'food', -6);
          else addGood(cap.goods, 'wood', -6);
          syncLegacyStockpile(cap);
          civ.sacrificesCount += 1;
          s.worldPoints += 10;
          const kindLabel = sacrificeFood ? 'Erntegaben' : 'Schnitzwerk & Holz';
          const msg = `${civ.name} opfert ${kindLabel} am Altar (+10 ⚡)!`;
          pushMemory(cap.chronicle, { year: s.year, icon: '🔥', text: `Opferte ${kindLabel} für den Weltgeist.` });
          const devotee = members[0];
          if (devotee) {
            devotee.thought = `Wir opfern ${kindLabel} — möge der Weltgeist uns weiter gewogen sein!`;
          }
          this.emitEffect('sacrifice', capTile.center, '#fde047', 2.0);
          this.pushTicker('🔥', msg, capTile.center, { civId: civ.id, settlementId: cap.id });
          this.onSoundCue?.('sacrifice');

          if (civ.devotion >= 82 && this.rng.chance(0.45)) {
            this.onCardBlessed?.(civ);
          }
        }
      }

      // 4. Candidate for the rare world-wide artifact find (rolled once below)
      if (cap && capTile) {
        artifactFinders.push({ civ, lucky: s.ruins.some((r) => r.excavatedByCivId === civ.id) });
      }
    }

    // Pure-luck unique Epoch Artifact: ONE roll per year for the whole world (1 %/yr, 1.7 % once a civ excavated a ruin)
    if (artifactFinders.length > 0) {
      const lucky = artifactFinders.filter((f) => f.lucky);
      if (this.rng.chance(lucky.length > 0 ? 0.017 : 0.01)) {
        this.discoverEpochArtifactForCiv(this.rng.pick(lucky.length > 0 ? lucky : artifactFinders).civ);
      }
    }

    // Phase 5: Settlement Production, Spoilage (Salt/Pottery!), Learning-by-Doing Mastery & Fuel CO2!
    const fuelCo2ByCiv = stepSettlementProductionYearly(s, this.rng, {
      onTicker: (icon, text, tile, extra) => this.pushTicker(icon, text, tile ? tile.center : null, extra ?? {}),
      onWorldPoints: (delta) => {
        s.worldPoints += delta;
      },
      onSoundCue: (cue) => this.onSoundCue?.(cue),
    });

    // Phase 6A: Autonomous space program, rocket missions & abstract lunar colonies
    this.stepSpaceYearly();

    // Reverse-engineering progress on all owned Unique Artifacts!
    stepArtifactResearchYearly(s, researchMultByCiv, (art, meta, civ) => {
      const tile = s.tiles[art.tileId];
      const msg = `${civ.name} entschlüsselt „${meta.derivedTechName}“ aus ${meta.label} (${meta.derivedSummary})!`;
      pushMemory(s.chronicle, { year: s.year, icon: '🔬', text: msg }, 50);
      if (tile) {
        this.emitEffect('gift', tile.center, meta.colorHex, 2.0);
        this.pushTicker('🔬', msg, tile.center, { civId: civ.id, tileId: tile.id });
      }
      this.onSoundCue?.('milestone');
    });

    // Inter-civilization diplomacy, trade & conflict skirmishes (with artifact looting!)
    stepDiplomacyYearly(s, this.rng, {
      onEffect: (kind, tile, color) => this.emitEffect(kind, tile.center, color, 1.8),
      onTicker: (icon, text, tile, extra) => this.pushTicker(icon, text, tile.center, { tileId: tile.id, ...extra }),
      onSoundCue: (cue) => this.onSoundCue?.(cue),
      onWorldPoints: (delta) => {
        s.worldPoints += delta;
      },
    });

    // Rare slow autonomous city expansion for overcrowded Epoch 3+ megacities
    this.stepAutonomousCityExpansion();

    // 3D World Wonders construction & completion!
    stepWondersYearly(s, this.rng, (icon, text, tile, civ, completed) => {
      pushMemory(s.chronicle, { year: s.year, icon, text }, 50);
      this.pushTicker(icon, text, tile.center, { civId: civ.id, tileId: tile.id });
      this.emitEffect(completed ? 'sacrifice' : 'build', tile.center, civ.color, completed ? 2.4 : 1.5);
      if (completed) {
        s.worldPoints += 15;
        if (s.wonders.some((w) => w.id === 'orbital_ring_gate' && w.civId === civ.id && w.progress >= 100)) {
          launchOrbitalSatellite(s, civ, this.rng, this.nextEntityId++);
        }
        this.onSoundCue?.('milestone');
      }
    });

    // Great Migrations: thriving settlements found branch towns; unhappy ones send exiles!
    this.stepMigrationsYearly();

    // Planetary Ecosystem, CO2 (including Coal/Oil/Hydrogen fuels!) & Climate Tipping Points!
    stepEcosystemYearly(
      s,
      this.rng,
      {
        onTicker: (icon, text, tile) => {
          pushMemory(s.chronicle, { year: s.year, icon, text }, 50);
          this.pushTicker(icon, text, tile ? tile.center : null, tile ? { tileId: tile.id } : {});
        },
      },
      fuelCo2ByCiv,
    );

    // Cosmic Random Events (Spaceship Crash, Meteor Impact, Golden Age) & Archaeology!
    stepCosmicAndRuinsYearly(s, this.rng, () => this.nextEntityId++, {
      onEffect: (kind, tile, color, duration = 2.0) => this.emitEffect(kind, tile.center, color, duration),
      onTicker: (icon, text, tile, extra) =>
        this.pushTicker(icon, text, tile ? tile.center : null, extra ?? {}),
      onSoundCue: (cue) => this.onSoundCue?.(cue),
      onSpawnAliens: (tile, stance) => this.spawnAlienCivilization(tile, stance),
      onWorldPoints: (delta) => {
        s.worldPoints += delta;
      },
    });

    // Autonomous self-resolving encounters & cultural crossroads every ~5-7 years (no pop-ups, no auto-pause!)
    if (s.year >= 3 && this.rng.chance(1 / 6)) {
      resolveAutonomousWorldEvent(s, this.rng, {
        onEffect: (kind, tile, color) => this.emitEffect(kind, tile.center, color, 1.8),
        onTicker: (icon, text, tile, extra) => this.pushTicker(icon, text, tile.center, { tileId: tile.id, ...extra }),
        onSoundCue: (cue) => this.onSoundCue?.(cue),
        onWorldPoints: (delta) => {
          s.worldPoints += delta;
        },
      });
    }

    // Yearly plant regeneration, animal breeding, water recovery & sacred grove reforestation (no neighbor spreading!)
    const globalNature =
      getDecreeModifiersForCiv(s.activeDecrees, -1).forestRegrowBonus *
      (s.activeLegacy === 'legacy_garden' ? 1.2 : 1);
    for (const tile of s.tiles) {
      if (tile.resource !== 'none') {
        const cat = getDepositCategory(tile.resource);
        if (cat && cat !== 'ore') {
          const maxCap = getDepositMaxCapacity(tile.resource, tile.depositRarity ?? 0);
          const prevAmount = tile.resourceAmount;

          if (cat === 'plant') {
            const droughtFactor = s.activeDroughtYears > 0 ? 0.25 : 1.0;
            const regrow = Math.max(1, Math.round((5 + tile.fertility * 7) * droughtFactor * globalNature));
            if (tile.resourceAmount < maxCap) {
              tile.resourceAmount = Math.min(maxCap, tile.resourceAmount + regrow);
            }
          } else if (cat === 'animal') {
            if (tile.resourceAmount >= 2 && tile.resourceAmount < maxCap) {
              const pairs = Math.floor(tile.resourceAmount / 2);
              let births = s.activeDroughtYears > 0 ? Math.floor(pairs * 0.4) : pairs;
              if (s.activeDroughtYears === 0 && globalNature > 1.1 && pairs >= 1) {
                births = Math.max(1, Math.round(pairs * 1.25));
              }
              if (births > 0) {
                tile.resourceAmount = Math.min(maxCap, tile.resourceAmount + births);
              }
            }
          } else if (cat === 'water') {
            if (s.activeDroughtYears === 0 && tile.resourceAmount < maxCap) {
              tile.resourceAmount = Math.min(maxCap, tile.resourceAmount + 5);
            }
          }

          if (prevAmount === 0 && tile.resourceAmount > 0) {
            s.dirtyTiles.add(tile.id);
          }
        }
      }
      if (tile.landmark === 'sacred_grove') {
        for (const nId of tile.neighbors) {
          const n = s.tiles[nId];
          if (!n.isWater && n.resource === 'none' && n.fertility > 0.35 && this.rng.chance(0.05 * globalNature)) {
            n.resource = 'forest';
            n.resourceAmount = 35;
            n.biome = 'forest';
            s.dirtyTiles.add(nId);
          }
        }
      }
    }
  }

  /** Hooks wiring the Phase 6A space layer (colonies, missions, space AI) into ticker, points & discovery. */
  public createSpaceHooks(): SpaceHooks {
    return {
      onTicker: (icon, text, tile, extra) => this.pushTicker(icon, text, tile ? tile.center : null, extra ?? {}),
      onWorldPoints: (delta) => {
        this.state.worldPoints += delta;
      },
      onSoundCue: (cue) => this.onSoundCue?.(cue),
      nextId: () => this.nextEntityId++,
      discoverBody: (bodyId) => this.discoverBody(bodyId),
    };
  }

  /** Yearly space step: space AI plans launches, due missions land, colonies extract & scan. */
  public stepSpaceYearly(): void {
    const s = this.state;
    if (s.missions.length === 0 && s.colonies.length === 0 && !s.civilizations.some((c) => c.epoch >= 6)) return;
    const hooks = this.createSpaceHooks();
    stepSpaceAIYearly(s, this.rng, hooks);
    stepMissionsYearly(s, hooks);
    stepColoniesYearly(s, this.rng, hooks);
    stepXenoSitesYearly(s, this.rng, hooks);
    // Phase 6C: deep-space discovery of neighbor stars & living alien politics
    stepGalaxyDiscoveryYearly(s, hooks);
    stepAlienPowersYearly(s, this.rng, hooks);
    // Phase 6D: planetary terraforming & cooperative galactic megaprojects
    stepTerraformingYearly(s, this.rng, hooks);
    stepMegaprojectsYearly(s, this.rng, hooks);
  }

  /** Phase 6C: Friedliche Galaxie (synced from the settings) disables every alien conflict & raid. */
  public setPeacefulGalaxy(enabled: boolean): void {
    this.state.peacefulGalaxy = enabled;
  }

  /**
   * Phase 6C: player diplomatic gesture toward a contacted alien power
   * (🎁 Gabe senden 12 ⚡, 🎭 Kultur-Austausch 14 ⚡, 🕊️ Friedenspakt 18 ⚡).
   */
  public performXenoDiplomacy(civId: number, alienId: number, action: XenoDiplomacyAction): { ok: boolean; message: string } {
    const s = this.state;
    const civ = s.civilizations.find((c) => c.id === civId);
    const alien = s.alienPowers.find((a) => a.id === alienId);
    if (!civ || !alien) return { ok: false, message: 'Unbekannte Zivilisation oder Alien-Macht.' };
    const cost = XENO_ACTION_META[action].cost;
    if (s.worldPoints < cost) return { ok: false, message: `Nicht genug Weltpunkte (${cost} ⚡ benötigt).` };
    const result = applyXenoDiplomacy(s, civ, alien, action, this.createSpaceHooks());
    if (result.ok) {
      this.spend(cost);
      this.onSoundCue?.('gift');
    }
    return result;
  }

  /** True if this unique artifact is already in the vault, deployed on the world, or permanently sold. */
  public isArtifactClaimed(artifactId: ArtifactId): boolean {
    const s = this.state;
    return (
      s.discoveredArtifactIds.includes(artifactId) ||
      s.soldArtifactIds.includes(artifactId) ||
      s.artifacts.some((a) => a.id === artifactId)
    );
  }

  /**
   * Awards a random unclaimed unique artifact matching the discovering civilization's current epoch (1..6)
   * directly into the player's Artefakt-Tresor (`state.discoveredArtifactIds`).
   */
  public discoverEpochArtifactForCiv(civ: Civilization): ArtifactMeta | null {
    const s = this.state;
    const targetEpoch = Math.max(1, Math.min(6, civ.epoch)) as ArtifactEpoch;
    const pool = ARTIFACT_CATALOG.filter((a) => a.epoch === targetEpoch && !this.isArtifactClaimed(a.id));
    if (pool.length === 0) return null;

    const meta = this.rng.pick(pool);
    s.discoveredArtifactIds.push(meta.id);
    const cap = s.settlements.find((st) => st.civId === civ.id);
    const capTile = cap ? s.tiles[cap.tileId] : null;
    const msg = `✨ Glücksfund! ${civ.name} entdeckt das einzigartige Epoche-${meta.epoch}-Artefakt ${meta.icon} „${meta.label}“ — abrufbar in deiner Artefakt-Kammer!`;
    pushMemory(s.chronicle, { year: s.year, icon: meta.icon, text: msg }, 50);
    if (cap) {
      pushMemory(cap.chronicle, {
        year: s.year,
        icon: meta.icon,
        text: `Glücksfund: Einzigartiges Artefakt ${meta.icon} „${meta.label}“ entdeckt!`,
      });
    }
    this.pushTicker(meta.icon, msg, capTile?.center ?? null, {
      civId: civ.id,
      settlementId: cap?.id,
      tileId: capTile?.id,
    });
    if (capTile) {
      this.emitEffect('sacrifice', capTile.center, meta.colorHex, 2.2);
    }
    this.onSoundCue?.('milestone');
    this.onArtifactFound?.(meta, civ);
    return meta;
  }

  /** Checks whether a discovered artifact from the vault may be deployed onto the planet right now. */
  public canDeployArtifact(artifactId: ArtifactId): { ok: boolean; reason?: string } {
    const s = this.state;
    const meta = ARTIFACT_BY_ID.get(artifactId);
    if (!meta) return { ok: false, reason: 'Unbekanntes Artefakt.' };
    if (s.soldArtifactIds.includes(artifactId)) {
      return { ok: false, reason: `${meta.label} wurde bereits dauerhaft verkauft.` };
    }
    if (s.artifacts.some((a) => a.id === artifactId)) {
      return { ok: false, reason: `${meta.label} existiert bereits einmalig auf dieser Welt!` };
    }
    if (!s.discoveredArtifactIds.includes(artifactId)) {
      return { ok: false, reason: `${meta.label} wurde noch nicht entdeckt oder liegt nicht im Tresor.` };
    }
    const playedInEpoch = s.artifactsPlayedByEpoch[meta.epoch] ?? 0;
    if (playedInEpoch >= MAX_ARTIFACTS_PER_EPOCH) {
      const sellVal = getArtifactSellValue(meta);
      return {
        ok: false,
        reason: `In Epoche ${meta.epoch} wurden bereits ${playedInEpoch}/${MAX_ARTIFACTS_PER_EPOCH} Artefakte eingesetzt — du kannst es stattdessen für +${sellVal} ⚡ verkaufen!`,
      };
    }
    if (s.worldPoints < meta.cost) {
      return { ok: false, reason: `Nicht genug Weltpunkte (${meta.cost} ⚡ benötigt).` };
    }
    return { ok: true };
  }

  /** Deploys a discovered artifact from the player's vault onto a free land tile on the home planet. */
  public deployArtifact(artifactId: ArtifactId, tileId: number): { ok: boolean; message: string } {
    const s = this.state;
    if (s.activeBodyId !== 'home') {
      return {
        ok: false,
        message: 'Artefakte können nur auf dem Startplaneten platziert werden — wechsle zuerst zurück!',
      };
    }
    const check = this.canDeployArtifact(artifactId);
    if (!check.ok) return { ok: false, message: check.reason ?? 'Artefakt kann derzeit nicht eingesetzt werden.' };
    const meta = ARTIFACT_BY_ID.get(artifactId)!;
    const tile = s.tiles[tileId];
    if (!tile || tile.isWater) {
      return { ok: false, message: 'Welt-Artefakte müssen auf einer freien Landkachel platziert werden.' };
    }
    if (s.artifacts.some((a) => a.holderKind === 'dropped' && a.tileId === tile.id)) {
      return { ok: false, message: 'Auf dieser Kachel liegt bereits ein unentdecktes Artefakt.' };
    }

    this.spend(meta.cost);
    s.discoveredArtifactIds = s.discoveredArtifactIds.filter((id) => id !== artifactId);
    const playedAfter = (s.artifactsPlayedByEpoch[meta.epoch] ?? 0) + 1;
    s.artifactsPlayedByEpoch[meta.epoch] = playedAfter;
    s.artifacts.push({
      id: meta.id,
      holderKind: 'dropped',
      tileId: tile.id,
      pos: { ...tile.center },
      holderCitizenId: null,
      holderSettlementId: null,
      ownerCivId: null,
      researchByCiv: {},
      provenance: [
        {
          year: s.year,
          icon: meta.icon,
          text: `Vom Weltgeist auf ${s.planetName} platziert (Epoche ${meta.epoch}, ${playedAfter}/${MAX_ARTIFACTS_PER_EPOCH}) — wartet auf einen Finder.`,
        },
      ],
    });
    s.dirtyTiles.add(tile.id);

    const msg = `✨ Einzigartiges Epoche-${meta.epoch}-Artefakt „${meta.label}“ erscheint auf ${s.planetName}!`;
    pushMemory(s.chronicle, { year: s.year, icon: meta.icon, text: msg }, 50);
    this.emitEffect('sacrifice', tile.center, meta.colorHex, 2.2);
    this.pushTicker(meta.icon, msg, tile.center, { tileId: tile.id });
    this.onSoundCue?.('milestone');
    return {
      ok: true,
      message: `${meta.icon} ${meta.label} eingesetzt (−${meta.cost} ⚡) — wer wird es zuerst finden?`,
    };
  }

  /** Permanently sells a discovered artifact from the vault for exact 1/3 of its deploy cost. */
  public sellArtifact(artifactId: ArtifactId): { ok: boolean; message: string } {
    const s = this.state;
    const meta = ARTIFACT_BY_ID.get(artifactId);
    if (!meta) return { ok: false, message: 'Unbekanntes Artefakt.' };
    if (!s.discoveredArtifactIds.includes(artifactId)) {
      return { ok: false, message: `${meta.label} befindet sich nicht im Artefakt-Tresor.` };
    }
    const payout = getArtifactSellValue(meta);
    s.discoveredArtifactIds = s.discoveredArtifactIds.filter((id) => id !== artifactId);
    if (!s.soldArtifactIds.includes(artifactId)) {
      s.soldArtifactIds.push(artifactId);
    }
    s.worldPoints += payout;
    const msg = `💰 Artefakt verkauft: ${meta.icon} ${meta.label} bringt +${payout} ⚡ (1/3 Einsatzwert).`;
    pushMemory(s.chronicle, { year: s.year, icon: '💰', text: msg }, 50);
    this.pushTicker('💰', msg, null);
    this.onSoundCue?.('gift');
    return { ok: true, message: msg };
  }

  /**
   * Enacts an offered Decree globally (civId = null) or for one civ. Uses 1 of 3 active slots;
   * its offer slot stays empty (null) until the decree ends.
   */
  public enactDecree(decreeId: DecreeId, civId: number | null): { ok: boolean; message: string } {
    const meta = DECREE_BY_ID.get(decreeId);
    if (!meta) return { ok: false, message: 'Unbekannte Fügung.' };
    if (this.state.civilizations.length === 0) {
      return { ok: false, message: 'Platziere zuerst dein erstes Volk auf dem Planeten.' };
    }
    if (this.state.activeDecrees.length >= this.state.maxDecreeSlots) {
      return {
        ok: false,
        message: `Alle ${this.state.maxDecreeSlots} Fügungs-Plätze sind belegt — nimm zuerst eine Fügung zurück.`,
      };
    }
    const slotIndex = this.state.offeredDecreeIds.indexOf(decreeId);
    if (slotIndex === -1) {
      return { ok: false, message: 'Diese Fügung steht derzeit nicht zur Auswahl.' };
    }
    if (this.state.worldPoints < meta.cost) {
      return { ok: false, message: `Nicht genug Weltpunkte (${meta.cost} ⚡ benötigt).` };
    }

    this.spend(meta.cost);
    this.state.offeredDecreeIds[slotIndex] = null;
    this.state.activeDecrees.push({ id: decreeId, civId, enactedYear: this.state.year, offerSlotIndex: slotIndex });

    const targets =
      civId === null
        ? this.state.civilizations
        : this.state.civilizations.filter((c) => c.id === civId);

    for (const civ of targets) {
      const fit = evaluateDecreeCultureFit(civ, meta);
      this.addDevotion(civ, fit, `Fügung: ${meta.label}`);
      const members = this.state.citizens.filter((c) => c.civId === civ.id);
      for (const m of members.slice(0, 4)) {
        m.thought = meta.enactThought;
        pushMemory(m.memories, {
          year: this.state.year,
          icon: meta.icon,
          text: `Erlebte den Erlass: ${meta.label}.`,
        });
      }
      const cap = this.state.settlements.find((s) => s.civId === civ.id);
      if (cap) {
        this.emitEffect('gift', this.state.tiles[cap.tileId].center, '#a78bfa', 1.7);
      }
    }

    const scopeLabel = civId === null ? 'weltweit' : targets[0]?.name ?? 'Volk';
    const msg = `Fügung erlassen (${scopeLabel}): ${meta.icon} ${meta.label}`;
    pushMemory(this.state.chronicle, { year: this.state.year, icon: meta.icon, text: msg }, 50);
    this.pushTicker(meta.icon, msg, null, civId ? { civId } : {});
    this.onSoundCue?.('gift');
    return { ok: true, message: `${meta.label} ist nun aktiv!` };
  }

  /** Revokes an active Decree, freeing its slot and triggering authentic citizen reactions! */
  public revokeDecree(decreeId: DecreeId, civId: number | null): { ok: boolean; message: string } {
    const idx = this.state.activeDecrees.findIndex((d) => d.id === decreeId && d.civId === civId);
    if (idx === -1) return { ok: false, message: 'Diese Fügung ist nicht aktiv.' };
    const meta = DECREE_BY_ID.get(decreeId)!;
    if (this.state.worldPoints < meta.revokeCost) {
      return { ok: false, message: `Nicht genug Weltpunkte (${meta.revokeCost} ⚡ benötigt).` };
    }

    this.spend(meta.revokeCost);
    this.endDecree(idx);

    const targets =
      civId === null
        ? this.state.civilizations
        : this.state.civilizations.filter((c) => c.id === civId);

    for (const civ of targets) {
      this.addDevotion(civ, meta.revokeDevotionDelta, `Rücknahme: ${meta.label}`);
      const members = this.state.citizens.filter((c) => c.civId === civ.id);
      for (const m of members.slice(0, 4)) {
        m.thought = meta.revokeThought;
        pushMemory(m.memories, {
          year: this.state.year,
          icon: '📜',
          text: `Fügung beendet: ${meta.revokeThought}`,
        });
      }
    }

    const msg = `Fügung zurückgenommen: ${meta.label} — ${meta.revokeThought}`;
    pushMemory(this.state.chronicle, { year: this.state.year, icon: '📜', text: msg }, 50);
    this.pushTicker('📜', `Fügung „${meta.label}“ zurückgenommen.`, null, civId ? { civId } : {});
    this.onSoundCue?.('poke');
    return { ok: true, message: `${meta.label} wurde zurückgenommen.` };
  }

  /** Removes an active decree and immediately refills one empty offer slot with a new random decree. */
  private endDecree(activeIndex: number): void {
    const [ended] = this.state.activeDecrees.splice(activeIndex, 1);
    refillDecreeOffer(this.state, this.decreeRng, ended.offerSlotIndex, ended.id);
  }

  /** World Points are exhausted while upkeep exceeds income: end the most expensive decree. */
  private autoEndMostExpensiveDecree(): void {
    let idx = 0;
    for (let i = 1; i < this.state.activeDecrees.length; i++) {
      if (getDecreeUpkeepPerYear(this.state.activeDecrees[i]) > getDecreeUpkeepPerYear(this.state.activeDecrees[idx])) {
        idx = i;
      }
    }
    const meta = DECREE_BY_ID.get(this.state.activeDecrees[idx].id);
    this.endDecree(idx);
    const msg = `📜 Weltpunkte erschöpft: ${meta?.label ?? 'Fügung'} wurde beendet — eine neue Fügung steht bereit.`;
    pushMemory(this.state.chronicle, { year: this.state.year, icon: '📜', text: msg }, 50);
    this.pushTicker('📜', msg, null);
  }

  /** Resolves the currently pending interactive Dilemma Event. */
  public resolveDilemma(choiceId: string): { ok: boolean; message: string } {
    const dilemma = this.state.pendingDilemma;
    if (!dilemma) return { ok: false, message: 'Kein aktives Dilemma.' };
    const civ = dilemma.civId ? this.state.civilizations.find((c) => c.id === dilemma.civId) : null;
    const otherCiv = dilemma.otherCivId
      ? this.state.civilizations.find((c) => c.id === dilemma.otherCivId)
      : null;
    const cap = civ ? this.state.settlements.find((s) => s.civId === civ.id) : null;

    let resultMsg = 'Entscheidung getroffen.';
    switch (choiceId) {
      case 'accept_big_offering':
        this.state.worldPoints += 32;
        if (cap) cap.stockpile.food = Math.max(0, cap.stockpile.food - 14);
        resultMsg = 'Du nimmst das große Opfer an (+32 ⚡)!';
        this.onSoundCue?.('sacrifice');
        break;
      case 'decline_gently':
        this.state.worldPoints += 6;
        if (cap) cap.stockpile.food += 15;
        if (civ) {
          for (const c of this.state.citizens.filter((x) => x.civId === civ.id)) {
            c.needs.happiness = Math.min(100, c.needs.happiness + 12);
          }
        }
        resultMsg = 'Gnädig abgelehnt — das Volk jubelt über deine Güte (+12 Moral, +6 ⚡)!';
        this.onSoundCue?.('gift');
        break;
      case 'encourage_trade':
        this.state.worldPoints += 10;
        if (civ && otherCiv) {
          const rel = getOrCreateRelation(this.state, civ.id, otherCiv.id);
          rel.score = Math.min(100, rel.score + 24);
        }
        if (cap) cap.stockpile.knowledge += 10;
        resultMsg = 'Friedlicher Handel blüht zwischen den Völkern auf (+24 Diplomatie, +10 ⚡)!';
        this.onSoundCue?.('milestone');
        break;
      case 'favor_first_civ':
        if (civ) this.addDevotion(civ, 14, 'Im Konflikt bevorzugt');
        if (otherCiv) this.addDevotion(otherCiv, -10, 'Im Konflikt übergangen');
        if (civ && otherCiv) {
          const rel = getOrCreateRelation(this.state, civ.id, otherCiv.id);
          rel.score = Math.max(-100, rel.score - 18);
        }
        resultMsg = `${civ?.name ?? 'Das Volk'} dankt dir — die Rivalität wächst.`;
        this.onSoundCue?.('poke');
        break;
      case 'stay_silent':
        this.state.worldPoints += 12;
        resultMsg = 'Du beobachtest schweigend (+12 ⚡).';
        break;
      case 'protect_forest':
        this.state.worldPoints += 8;
        if (civ) {
          civ.culture.ecology = Math.min(100, civ.culture.ecology + 18);
          for (const c of this.state.citizens.filter((x) => x.civId === civ.id)) {
            c.needs.happiness = Math.min(100, c.needs.happiness + 8);
          }
        }
        resultMsg = 'Der Alte Wald bleibt geschützt (+18 Ökologie, +8 ⚡)!';
        this.onSoundCue?.('resource');
        break;
      case 'cut_timber':
        if (cap) cap.stockpile.wood += 25;
        if (civ) {
          civ.culture.ecology = Math.max(-100, civ.culture.ecology - 15);
          civ.epochProgress = Math.min(100, civ.epochProgress + 15);
        }
        resultMsg = 'Die Holzlager füllen sich rasch (+25 Holz, +15 % Epoche)!';
        this.onSoundCue?.('build');
        break;
      case 'support_science':
        if (civ) {
          civ.culture.science = Math.min(100, civ.culture.science + 18);
          civ.intelligence = Math.min(100, civ.intelligence + 8);
        }
        if (cap) cap.stockpile.knowledge += 20;
        resultMsg = 'Wissensdrang gesegnet (+8 Intelligenz, +20 Wissen)!';
        this.onSoundCue?.('milestone');
        break;
      case 'honor_tradition':
        this.state.worldPoints += 12;
        if (civ) {
          civ.culture.science = Math.max(-100, civ.culture.science - 15);
          this.addDevotion(civ, 10, 'Tradition geehrt');
        }
        resultMsg = 'Die alten Traditionen werden geehrt (+10 Zuneigung, +12 ⚡)!';
        this.onSoundCue?.('gift');
        break;
    }

    pushMemory(this.state.chronicle, { year: this.state.year, icon: dilemma.icon, text: `${dilemma.title}: ${resultMsg}` }, 50);
    this.state.pendingDilemma = null;
    return { ok: true, message: resultMsg };
  }

  private spawnCivilizationAt(
    state: WorldState,
    tile: Tile,
    starterCount: number,
    isFirst: boolean,
  ): Civilization {
    const usedCivNames = new Set(state.civilizations.map((c) => c.name));
    const usedCityNames = new Set(state.settlements.map((s) => s.name));
    const palette = CIV_PALETTES[state.civilizations.length % CIV_PALETTES.length];
    const civName = generateCivName(this.rng, palette.style, usedCivNames);

    const civ: Civilization = {
      id: this.nextEntityId++,
      name: civName,
      color: palette.color,
      accentColor: palette.accent,
      languageStyle: palette.style,
      foundedYear: state.year,
      epoch: 1,
      epochProgress: 0,
      epochBlockers: [],
      intelligence: 16,
      devotion: state.activeLegacy === 'legacy_symphony' ? 67 : 55,
      devotionReasons:
        state.activeLegacy === 'legacy_symphony'
          ? [
              { label: 'Erwachen auf der Welt', delta: 55 },
              { label: 'Klang der Harmonie', delta: 12 },
            ]
          : [{ label: 'Erwachen auf der Welt', delta: 55 }],
      culture: {
        ecology: this.rng.int(-30, 50),
        collective: this.rng.int(-30, 40),
        science: this.rng.int(-20, 40),
        cooperation: this.rng.int(-15, 50),
      },
      knownItems: [],
      derivedTechs: [],
      heldCardIds: [],
      cardDiscoveryProgress: 0,
      heldCardYears: 0,
      sacrificesCount: 0,
      pointsPerYear: 0,
      mythId: null,
      annualCo2Net: 0,
      alienTechs: [],
      meteorTechs: [],
      mastery: createInitialMastery(),
      failedProductions: 0,
      domesticatedSpecies: [],
    };
    state.civilizations.push(civ);

    // Initialize diplomatic relations with all existing civs
    for (const existing of state.civilizations) {
      if (existing.id !== civ.id) {
        getOrCreateRelation(state, civ.id, existing.id);
      }
    }

    const settlementName = generateSettlementName(this.rng, civ.languageStyle, usedCityNames);
    const starterGoods = createStarterGoods();
    const settlement: Settlement = {
      id: this.nextEntityId++,
      name: settlementName,
      civId: civ.id,
      tileId: tile.id,
      districtTileIds: [],
      foundedYear: state.year,
      isCapital: true,
      level: 1,
      buildings: ['campfire', 'hut', 'hut'],
      stockpile: { food: 16, wood: 14, stone: 4, metal: 0, knowledge: 0 },
      goods: starterGoods,
      construction: null,
      shortages: [],
      lastSpoiledFood: 0,
      coolingActive: false,
      tradeLog: [],
      logisticsLog: [],
      housingCapacity: 15,
      happiness: 72,
      happinessFactors: [{ label: 'Aufbruchstimmung', delta: +15 }],
      chronicle: [
        {
          year: state.year,
          icon: '🔥',
          text: `${settlementName} wurde von Pionieren des Volkes ${civ.name} gegründet.`,
        },
      ],
    };
    syncLegacyStockpile(settlement);
    state.settlements.push(settlement);
    civ.epochBlockers = evaluateEpochBlockers(state, civ);

    tile.settlementId = settlement.id;
    tile.ownerCivId = civ.id;
    tile.roadWear = 0.45;
    state.dirtyTiles.add(tile.id);
    for (const nId of tile.neighbors) {
      const n = state.tiles[nId];
      if (!n.isWater && n.ownerCivId === null) {
        n.ownerCivId = civ.id;
        state.dirtyTiles.add(nId);
      }
    }

    const roleCounts: Record<CitizenRole, number> = {
      gatherer: 0,
      farmer: 0,
      lumberjack: 0,
      miner: 0,
      builder: 0,
      scholar: 0,
      trader: 0,
      guard: 0,
      herder: 0,
      artisan: 0,
      healer: 0,
    };

    for (let i = 0; i < starterCount; i++) {
      const traits = pickTraits(this.rng);
      const { fullName, dynastyName } = generateCitizenName(this.rng, civ.languageStyle);
      const role = chooseRoleForCitizen(settlement, traits, roleCounts);
      roleCounts[role] += 1;

      const jitterPos = norm3({
        x: tile.center.x + this.rng.range(-0.025, 0.025),
        y: tile.center.y + this.rng.range(-0.025, 0.025),
        z: tile.center.z + this.rng.range(-0.025, 0.025),
      });

      const initNeeds = createInitialNeeds();
      initNeeds.food = this.rng.range(74, 94);
      initNeeds.thirst = this.rng.range(76, 95);
      initNeeds.energy = this.rng.range(76, 96);
      initNeeds.happiness = this.rng.range(68, 84);

      const citizen: Citizen = {
        id: this.nextEntityId++,
        name: fullName,
        dynastyId: this.nextDynastyId++,
        dynastyName,
        isFavorite: false,
        civId: civ.id,
        settlementId: settlement.id,
        role,
        state: 'idle',
        age: this.rng.range(16, 34),
        maxAge: this.rng.range(60, 82) + (traits.includes('resilient') ? 14 : 0),
        generation: 1,
        intelligence: computeCitizenIntelligence(traits, civ.epoch, this.rng),
        traits,
        pos: jitterPos,
        tileId: tile.id,
        targetTileId: null,
        tradePartnerSettlementId: null,
        logisticsOrder: null,
        workTimer: this.rng.range(0.2, 1.5),
        needs: initNeeds,
        carrying: null,
        equipment: [],
        thought: `Entzündet das erste Lagerfeuer in ${settlementName}.`,
        parentIds: [],
        childrenCount: 0,
        stats: { gathered: 0, built: 0, steps: 0 },
        memories: [
          {
            year: state.year,
            icon: '🏕️',
            text: `Gehörte zu den Gründern von ${settlementName}.`,
          },
        ],
        walkPhase: this.rng.range(0, Math.PI * 2),
        pokeFlash: 0,
      };
      state.citizens.push(citizen);
    }

    const msg = isFirst
      ? `Das Volk ${civ.name} gründet ${settlementName} als erste Siedlung.`
      : `Ein neues Volk — ${civ.name} — landet und gründet ${settlementName}!`;
    pushMemory(state.chronicle, { year: state.year, icon: '🚩', text: msg }, 50);
    this.pushTicker('🚩', msg, tile.center, { tileId: tile.id, settlementId: settlement.id, civId: civ.id });
    this.emitEffect('new_civ', tile.center, civ.color, 2.0);
    return civ;
  }

  private createChildCitizen(parent: Citizen, settlement: Settlement, civ: Civilization): void {
    const traits = pickTraits(this.rng);
    const { fullName } = generateCitizenName(this.rng, civ.languageStyle, parent.dynastyName);
    const roleCounts: Record<CitizenRole, number> = {
      gatherer: 0,
      farmer: 0,
      lumberjack: 0,
      miner: 0,
      builder: 0,
      scholar: 0,
      trader: 0,
      guard: 0,
      herder: 0,
      artisan: 0,
      healer: 0,
    };
    for (const c of this.state.citizens) {
      if (c.settlementId === settlement.id) roleCounts[c.role] += 1;
    }
    const role = chooseRoleForCitizen(settlement, traits, roleCounts);
    const sTile = this.state.tiles[settlement.tileId];

    const heroChanceMult = getDecreeModifiersForCiv(this.state.activeDecrees, civ.id).heroChanceMult;
    const becomesHero =
      this.rng.chance((traits.includes('visionary') ? 0.14 : 0.06) * heroChanceMult) &&
      !this.state.citizens.some((c) => c.civId === civ.id && c.isHero);
    const heroTitle = becomesHero ? this.rng.pick(HERO_TITLES) : null;

    const child: Citizen = {
      id: this.nextEntityId++,
      name: fullName,
      dynastyId: parent.dynastyId,
      dynastyName: parent.dynastyName,
      isFavorite: parent.isFavorite,
      civId: civ.id,
      settlementId: settlement.id,
      role: becomesHero ? 'scholar' : role,
      state: 'idle',
      age: 14,
      maxAge: this.rng.range(62, 84) + (traits.includes('resilient') ? 14 : 0) + (becomesHero ? 12 : 0),
      generation: parent.generation + 1,
      intelligence: Math.min(100, computeCitizenIntelligence(traits, civ.epoch, this.rng) + (becomesHero ? 20 : 0)),
      traits,
      pos: { ...sTile.center },
      tileId: settlement.tileId,
      targetTileId: null,
      tradePartnerSettlementId: null,
      logisticsOrder: null,
      workTimer: 0.6,
      needs: createInitialNeeds(),
      carrying: null,
      equipment: [...civ.knownItems],
      thought: becomesHero
        ? `Ein großer Traum brennt in mir — ich will als ${heroTitle} Geschichte schreiben!`
        : `Wächst neugierig in ${settlement.name} auf (Gen. ${parent.generation + 1}).`,
      parentIds: [parent.id],
      childrenCount: 0,
      stats: { gathered: 0, built: 0, steps: 0 },
      memories: [
        {
          year: this.state.year,
          icon: becomesHero ? '🌟' : '🌱',
          text: becomesHero
            ? `Als strahlendes Genie (${heroTitle}) in ${settlement.name} geboren!`
            : `Geboren in ${settlement.name} als Kind von ${parent.name} (Dynastie ${parent.dynastyName}).`,
        },
      ],
      walkPhase: 0,
      pokeFlash: 0,
      isHero: becomesHero,
      heroTitle,
      masterworkCreated: null,
    };

    if (becomesHero) {
      const msg = `🌟 Ein Genie erwacht! ${child.name} (${heroTitle}) wird in ${settlement.name} (${civ.name}) geboren!`;
      pushMemory(this.state.chronicle, { year: this.state.year, icon: '🌟', text: msg }, 50);
      this.pushTicker('🌟', msg, sTile.center, { citizenId: child.id, settlementId: settlement.id, civId: civ.id });
    }

    parent.childrenCount += 1;
    pushMemory(parent.memories, {
      year: this.state.year,
      icon: '👶',
      text: `Bekommt Nachwuchs: ${child.name} (Generation ${child.generation}).`,
    });
    this.state.citizens.push(child);
    this.emitEffect('birth', sTile.center, civ.accentColor, 1.1);
    this.onSoundCue?.('birth');

    if (parent.isFavorite) {
      this.pushTicker(
        '⭐',
        `Dynastie ${parent.dynastyName}: ${child.name} (Gen. ${child.generation}) wurde in ${settlement.name} geboren!`,
        sTile.center,
        { citizenId: child.id, settlementId: settlement.id, civId: civ.id },
      );
    }
  }

  /**
   * Warning text when a resource/herd card or terrain/landmark/meteor power would overwrite or destroy
   * an existing deposit on the home planet.
   */
  public getOverwriteWarning(action: WorldActionId, tileId: number): string | null {
    if (this.state.activeBodyId !== 'home') return null;
    const tile = this.state.tiles[tileId];
    if (
      tile &&
      action.startsWith('spawn_') &&
      tile.resource === action.slice('spawn_'.length) &&
      (tile.depositRarity ?? 0) < MAX_DEPOSIT_RARITY
    ) {
      return null;
    }
    if (!needsOverwriteWarning(action, tile)) return null;
    const verb = DESTRUCTIVE_OVERWRITE_ACTIONS.has(action)
      ? 'diese Aktion würde das Vorkommen ersetzen'
      : 'die Karte würde sie ersetzen';
    return `⚠️ Hier liegt ${RESOURCE_LABELS[tile.resource]} (${Math.round(tile.resourceAmount)}) — ${verb}!`;
  }

  /**
   * Applies the Bittopfer (sacrificed card prayer) devotion & reward outcome after playing or upgrading with a donor card.
   */
  private resolveBittopferOutcome(
    isInstant: boolean,
    tileId: number,
    offeredByCivId: number | undefined,
    baseMessage: string,
  ): string {
    if (offeredByCivId === undefined) return baseMessage;
    const donorCiv = this.state.civilizations.find((c) => c.id === offeredByCivId);
    if (!donorCiv) return baseMessage;
    const s = this.state;
    const capTile = this.getCivCapitalTile(donorCiv.id);
    if (isInstant || getCivPrayerRadiusTiles(s, donorCiv.id, 3).has(tileId)) {
      donorCiv.devotion = Math.min(100, donorCiv.devotion + PRAYER_ANSWERED_DEVOTION);
      for (const c of s.citizens) {
        if (c.civId === donorCiv.id) c.needs.happiness = Math.min(100, c.needs.happiness + PRAYER_ANSWERED_HAPPINESS);
      }
      s.worldPoints += PRAYER_ANSWERED_POINTS;
      const msg = `🙏 Gebet erhört! ${donorCiv.name} jubelt über deine Gabe (+${PRAYER_ANSWERED_DEVOTION} Hingabe, +${PRAYER_ANSWERED_POINTS} ⚡)!`;
      pushMemory(s.chronicle, { year: s.year, icon: '🙏', text: msg }, 50);
      this.pushTicker('🙏', msg, capTile?.center ?? null, { civId: donorCiv.id });
      return `${baseMessage} · 🙏 Gebet erhört (+${PRAYER_ANSWERED_DEVOTION} Hingabe, +${PRAYER_ANSWERED_POINTS} ⚡)!`;
    }
    const rival = s.civilizations.find(
      (c) => c.id !== donorCiv.id && getCivPrayerRadiusTiles(s, c.id, 3).has(tileId),
    );
    const msg = rival
      ? `😞 ${donorCiv.name} ist enttäuscht — ihre Opfergabe ging an ${rival.name} (−${PRAYER_GIVEN_TO_RIVAL_DEVOTION} Hingabe).`
      : `😕 ${donorCiv.name} vermisst Erhörung ihres Bittopfers (−${PRAYER_IGNORED_DEVOTION} Hingabe).`;
    donorCiv.devotion = Math.max(0, donorCiv.devotion - (rival ? PRAYER_GIVEN_TO_RIVAL_DEVOTION : PRAYER_IGNORED_DEVOTION));
    pushMemory(s.chronicle, { year: s.year, icon: rival ? '😞' : '😕', text: msg }, 50);
    this.pushTicker(rival ? '😞' : '😕', msg, capTile?.center ?? null, { civId: donorCiv.id });
    return baseMessage;
  }

  /**
   * Plays a world action / Fate Card. `offeredByCivId` marks a card sacrificed by that civ ("Bittopfer"):
   * played inside its 3-ring territory radius (or instant) → 🙏 Gebet erhört!, elsewhere → disappointed believers.
   */
  public performAction(
    action: WorldActionId,
    tileId: number,
    costOverride?: number,
    offeredByCivId?: number,
  ): ActionResult {
    const result = this.performActionCore(action, tileId, costOverride);
    if (!result.ok || offeredByCivId === undefined) return result;
    const isInstant =
      action === 'sky_rain' || FATE_CARD_POOL.find((c) => c.actionId === action)?.usageMode === 'instant';
    return {
      ok: true,
      message: this.resolveBittopferOutcome(isInstant, tileId, offeredByCivId, result.message),
    };
  }

  /**
   * Upgrades an existing resource deposit's rarity tier (0..5) using matching Fate Cards.
   * Refills capacity to the new scaled max and honors donor Bittopfer inside their 3-ring territory.
   */
  public upgradeDepositRarity(
    tileId: number,
    cardDefId: string,
    offeredByCivId?: number,
    costOverride?: number,
  ): ActionResult {
    const s = this.state;
    const body = this.getActiveBody();
    const tile = this.getActiveTiles()[tileId];
    if (!tile) return { ok: false, message: 'Ungültiges Ziel.' };
    if (tile.resource === 'none') {
      return { ok: false, message: 'Auf dieser Kachel liegt kein Vorkommen zum Aufwerten.' };
    }
    const expectedCardId = getCardIdForResource(tile.resource);
    if (!expectedCardId || expectedCardId !== cardDefId) {
      return { ok: false, message: 'Diese Karte passt nicht zu diesem Rohstoffvorkommen.' };
    }
    const currentRarity = Math.max(0, tile.depositRarity ?? 0);
    if (currentRarity >= MAX_DEPOSIT_RARITY) {
      const maxMeta = getDepositRarityMeta(MAX_DEPOSIT_RARITY);
      return {
        ok: false,
        message: `${RESOURCE_LABELS[tile.resource]} ist bereits ${maxMeta.icon} ${maxMeta.label} (maximale Stufe).`,
      };
    }
    const cardDef = FATE_CARD_BY_ID.get(cardDefId);
    if (!cardDef) return { ok: false, message: 'Unbekannte Karte.' };
    const effectiveCost = costOverride ?? cardDef.cost;
    if (s.worldPoints < effectiveCost) {
      return { ok: false, message: `Nicht genug Weltpunkte (${effectiveCost} ⚡ benötigt).` };
    }

    const nextRarity = currentRarity + 1;
    const nextMeta = getDepositRarityMeta(nextRarity);
    const label = RESOURCE_LABELS[tile.resource];
    this.spend(effectiveCost);
    tile.depositRarity = nextRarity;
    tile.resourceAmount = getDepositMaxCapacity(tile.resource, nextRarity);
    s.dirtyTiles.add(tileId);

    const msg = `✨ Aufwertung! ${label} ist jetzt ${nextMeta.icon} ${nextMeta.label} (${nextMeta.yieldMult}× Ertrag)!`;
    pushMemory(s.chronicle, { year: s.year, icon: nextMeta.icon, text: msg }, 50);
    if (body.id === 'home') {
      this.emitEffect('gift', tile.center, nextMeta.colorHex, 2.0);
      this.pushTicker(nextMeta.icon, msg, tile.center, { tileId });
    } else {
      this.pushTicker(nextMeta.icon, msg, null, { tileId });
    }
    this.onSoundCue?.('milestone');

    const finalMsg =
      body.id === 'home' ? this.resolveBittopferOutcome(false, tileId, offeredByCivId, msg) : msg;
    return { ok: true, message: finalMsg };
  }

  /** Executes a World-Spirit Creation Power from the ✨ Schöpfung shop, enforcing epoch & cooldown gates. */
  public executeCreationPower(powerId: string, tileId = 0): { ok: boolean; message: string } {
    const power = CREATION_POWER_BY_ID.get(powerId);
    if (!power) return { ok: false, message: 'Unbekannte Schöpfungskraft.' };

    const maxCivEpoch =
      this.state.civilizations.length > 0
        ? Math.max(...this.state.civilizations.map((c) => c.epoch))
        : 1;
    if (maxCivEpoch < power.minEpoch) {
      return {
        ok: false,
        message: `${power.icon} ${power.label} wird erst ab Epoche ${power.minEpoch} freigeschaltet.`,
      };
    }

    const remaining = getCreationPowerCooldownRemaining(power, this.state);
    if (remaining > 0) {
      return {
        ok: false,
        message: `${power.icon} ${power.label} lädt noch auf (bereit in ${remaining} ${remaining === 1 ? 'Jahr' : 'Jahren'}).`,
      };
    }

    const cost = getCreationPowerCost(power, this.state);
    const res = this.performAction(power.actionId, tileId, cost);
    if (res.ok && power.cooldownYears) {
      this.state.creationCooldowns[power.id] = this.state.year + power.cooldownYears;
    }
    return res;
  }

  /** The player dissolved a card a civilization had sacrificed to them — its believers feel it. */
  public notifySacrificedCardRecycled(civId: number, cardLabel: string): void {
    const donorCiv = this.state.civilizations.find((c) => c.id === civId);
    if (!donorCiv) return;
    donorCiv.devotion = Math.max(0, donorCiv.devotion - PRAYER_RECYCLED_DEVOTION);
    const msg = `🔥 ${donorCiv.name} spürt, dass ihr Opfer „${cardLabel}“ aufgelöst wurde (−${PRAYER_RECYCLED_DEVOTION} Hingabe).`;
    pushMemory(this.state.chronicle, { year: this.state.year, icon: '🔥', text: msg }, 50);
    this.pushTicker('🔥', msg, this.getCivCapitalTile(civId)?.center ?? null, { civId });
  }

  private getCivCapitalTile(civId: number): Tile | null {
    const cap = this.state.settlements.find((st) => st.civId === civId);
    return cap ? this.state.tiles[cap.tileId] : null;
  }

  /** Removes & returns the stored prayer reason of a held card leaving the civ's hand. */
  private takeHeldCardReason(civ: Civilization, cardId: string): string | undefined {
    const reason = civ.heldCardReasons?.[cardId];
    if (civ.heldCardReasons && !civ.heldCardIds.includes(cardId)) {
      const rest = { ...civ.heldCardReasons };
      delete rest[cardId];
      civ.heldCardReasons = rest;
    }
    return reason;
  }

  /** Removes & returns the stored requesting settlement of a held card leaving the civ's hand. */
  private takeHeldCardSettlement(civ: Civilization, cardId: string): { id: number; name: string } | undefined {
    const entry = civ.heldCardSettlements?.[cardId];
    if (civ.heldCardSettlements && !civ.heldCardIds.includes(cardId)) {
      const rest = { ...civ.heldCardSettlements };
      delete rest[cardId];
      civ.heldCardSettlements = rest;
    }
    return entry;
  }

  private performActionCore(
    action: WorldActionId,
    tileId: number,
    costOverride?: number,
  ): { ok: boolean; message: string } {
    if (action === 'inspect') return { ok: true, message: '' };
    const scope = getActionTargetScope(action);
    const onHome = this.state.activeBodyId === 'home';
    if (!onHome && scope === 'home') {
      return {
        ok: false,
        message: 'Diese Schicksalskarte wirkt nur auf dem Startplaneten — wechsle zuerst zurück!',
      };
    }
    if (onHome && scope === 'offworld') {
      return { ok: false, message: 'Diese Weltraum-Karte wirkt nur auf Fremdwelten — wechsle zuerst zum Mond!' };
    }
    const meta = ACTION_BY_ID.get(action);
    if (!meta) return { ok: false, message: 'Ungültige Aktion.' };
    if (action === 'refresh_deposit') {
      return this.performRefreshDeposit(tileId, costOverride ?? meta.cost);
    }
    if (scope !== 'home') {
      return this.performSpaceAction(action, tileId, costOverride ?? meta.cost);
    }

    // Instant Dark Fate Risk Cards do not require a specific tile!
    if (action === 'risk_drought' || action === 'risk_storm' || action === 'risk_raiders') {
      if (this.state.civilizations.length === 0) {
        return { ok: false, message: 'Platziere zuerst dein erstes Volk.' };
      }
      if (action === 'risk_drought') {
        this.state.worldPoints += 32;
        this.state.activeDroughtYears += 2;
        const msg = `Dunkles Schicksal: 2 Jahre Dürre brechen an! (+32 ⚡)`;
        pushMemory(this.state.chronicle, { year: this.state.year, icon: '☀️', text: msg }, 50);
        this.pushTicker('☀️', msg, null);
        this.onSoundCue?.('terraform');
        return { ok: true, message: msg };
      }
      if (action === 'risk_storm') {
        this.state.worldPoints += 36;
        this.state.activeStormYears += 2;
        const msg = `Dunkles Schicksal: 2 Jahre heftige Unwetter toben über ${this.state.planetName}! (+36 ⚡)`;
        pushMemory(this.state.chronicle, { year: this.state.year, icon: '⛈️', text: msg }, 50);
        this.pushTicker('⛈️', msg, null);
        this.onSoundCue?.('terraform');
        return { ok: true, message: msg };
      }
      // risk_raiders
      this.state.worldPoints += 42;
      for (const st of this.state.settlements) {
        const guards = this.state.citizens.filter((c) => c.settlementId === st.id && c.role === 'guard').length;
        const loss = Math.max(3, 12 - guards * 3);
        addGood(st.goods, 'food', -loss);
        addGood(st.goods, 'wood', -Math.round(loss * 0.6));
        syncLegacyStockpile(st);
        this.emitEffect('skirmish', this.state.tiles[st.tileId].center, '#f43f5e', 1.8);
      }
      const msg = `Dunkles Schicksal: Plünderer überfallen Lagerhäuser! (+42 ⚡)`;
      pushMemory(this.state.chronicle, { year: this.state.year, icon: '🏴‍☠️', text: msg }, 50);
      this.pushTicker('🏴‍☠️', msg, null);
      this.onSoundCue?.('terraform');
      return { ok: true, message: msg };
    }

    // Global World-Spirit Creation Power: Himmelsregen
    if (action === 'sky_rain') {
      const effectiveCost = costOverride ?? meta.cost;
      if (this.state.worldPoints < effectiveCost) {
        return { ok: false, message: `Nicht genug Weltpunkte (${effectiveCost} ⚡ benötigt).` };
      }
      this.spend(effectiveCost);
      this.state.activeDroughtYears = 0;
      this.state.globalCo2 = Math.max(260, this.state.globalCo2 - 18);
      this.state.globalTempDelta = Math.max(-0.5, this.state.globalTempDelta - 0.25);
      for (const t of this.state.tiles) {
        if (t.resource === 'freshwater') {
          t.resourceAmount = Math.min(getDepositMaxCapacity('freshwater', t.depositRarity ?? 0), t.resourceAmount + 12);
        }
      }
      const msg = `🌧️ Himmelsregen segnet ${this.state.planetName}: Dürren beendet, CO₂ (−18 ppm) & Hitze gekühlt!`;
      pushMemory(this.state.chronicle, { year: this.state.year, icon: '🌧️', text: msg }, 50);
      this.pushTicker('🌧️', msg, null);
      this.onSoundCue?.('terraform');
      return { ok: true, message: msg };
    }

    const tile = this.state.tiles[tileId];
    if (!tile) return { ok: false, message: 'Ungültiges Ziel.' };

    const isFirstCivPlacement = action === 'spawn_civ' && this.state.civilizations.length === 0;
    const effectiveCost = isFirstCivPlacement ? 0 : costOverride ?? meta.cost;
    if (this.state.worldPoints < effectiveCost) {
      return { ok: false, message: `Nicht genug Weltpunkte (${effectiveCost} ⚡ benötigt).` };
    }

    // Unique Legendary Artifact placement (legacy action IDs routed cleanly through epoch cap & uniqueness)!
    const artifactMeta = ARTIFACT_BY_ACTION.get(action);
    if (artifactMeta) {
      if (tile.isWater) {
        return { ok: false, message: 'Welt-Artefakte müssen auf einer Landkachel platziert werden.' };
      }
      if (this.state.soldArtifactIds.includes(artifactMeta.id)) {
        return { ok: false, message: `${artifactMeta.label} wurde bereits dauerhaft verkauft.` };
      }
      if (this.state.artifacts.some((a) => a.id === artifactMeta.id)) {
        return { ok: false, message: `${artifactMeta.label} existiert bereits einmalig auf dieser Welt!` };
      }
      const playedInEpoch = this.state.artifactsPlayedByEpoch[artifactMeta.epoch] ?? 0;
      if (playedInEpoch >= MAX_ARTIFACTS_PER_EPOCH) {
        const sellVal = getArtifactSellValue(artifactMeta);
        return {
          ok: false,
          message: `In Epoche ${artifactMeta.epoch} wurden bereits ${playedInEpoch}/${MAX_ARTIFACTS_PER_EPOCH} Artefakte eingesetzt — du kannst es stattdessen für +${sellVal} ⚡ verkaufen!`,
        };
      }
      this.spend(effectiveCost);
      this.state.discoveredArtifactIds = this.state.discoveredArtifactIds.filter((id) => id !== artifactMeta.id);
      this.state.artifactsPlayedByEpoch[artifactMeta.epoch] = playedInEpoch + 1;
      this.state.artifacts.push({
        id: artifactMeta.id,
        holderKind: 'dropped',
        tileId: tile.id,
        pos: { ...tile.center },
        holderCitizenId: null,
        holderSettlementId: null,
        ownerCivId: null,
        researchByCiv: {},
        provenance: [
          {
            year: this.state.year,
            icon: artifactMeta.icon,
            text: `Vom Weltgeist auf ${this.state.planetName} platziert — wartet auf einen Finder.`,
          },
        ],
      });
      this.state.dirtyTiles.add(tile.id);
      this.emitEffect('sacrifice', tile.center, artifactMeta.colorHex, 2.1);
      this.pushTicker(
        artifactMeta.icon,
        `Legendäres Unikat „${artifactMeta.label}“ erscheint auf der Planetenkugel!`,
        tile.center,
        { tileId: tile.id },
      );
      this.onSoundCue?.('milestone');
      return {
        ok: true,
        message: `${artifactMeta.label} platziert — wer wird es zuerst finden?`,
      };
    }

    // Standard resource, animal herd, terraforming, civ & everyday item actions
    const RESOURCE_CARD_TABLE: Partial<
      Record<
        WorldActionId,
        {
          resource: ResourceType;
          amount: number;
          waterOnly?: boolean;
          color: string;
          devotion: number;
          devLabel: string;
          message: string;
          setBiome?: Tile['biome'];
          fertBoost?: number;
          moistBoost?: number;
        }
      >
    > = {
      spawn_freshwater: {
        resource: 'freshwater',
        amount: 85,
        color: '#38bdf8',
        devotion: 5,
        devLabel: 'Süßwasser-Quelle',
        message: 'Eine klare Süßwasser-Quelle sprudelt aus der Erde!',
        moistBoost: 0.28,
        fertBoost: 0.25,
      },
      spawn_forest: {
        resource: 'forest',
        amount: 65,
        color: '#34d399',
        devotion: 4,
        devLabel: 'Wald-Geschenk',
        message: 'Ein dichter Nutzholz-Wald sprießt aus dem Boden!',
        setBiome: 'forest',
        moistBoost: 0.16,
      },
      spawn_berries: {
        resource: 'berries',
        amount: 55,
        color: '#fb7185',
        devotion: 4,
        devLabel: 'Frucht-Gabe',
        message: 'Reiche Beeren- & Wildgetreide-Büsche blühen auf!',
        fertBoost: 0.24,
      },
      spawn_clay: {
        resource: 'clay',
        amount: 650,
        color: '#d97706',
        devotion: 4,
        devLabel: 'Lehmgrube',
        message: 'Eine ergiebige Lehmgrube für Keramik & Ziegel entsteht!',
      },
      spawn_salt: {
        resource: 'salt',
        amount: 600,
        color: '#f8fafc',
        devotion: 5,
        devLabel: 'Salzpfanne',
        message: 'Weiß glitzernde Salzkristalle bedecken den Boden (schützt Vorräte!).',
      },
      spawn_fiber: {
        resource: 'fiber',
        amount: 55,
        color: '#a3e635',
        devotion: 4,
        devLabel: 'Flachsfeld',
        message: 'Flachs & Faserpflanzen sprießen für warme Kleidung!',
      },
      spawn_herbs: {
        resource: 'herbs',
        amount: 52,
        color: '#10b981',
        devotion: 5,
        devLabel: 'Heilkräuter',
        message: 'Duftende Heilkräuter blühen für künftige Heiler auf!',
      },
      spawn_wild_game: {
        resource: 'wild_game',
        amount: 28,
        color: '#b45309',
        devotion: 4,
        devLabel: 'Wild-Revier',
        message: 'Ein lebendiges Wild- & Pelztier-Revier zieht ein!',
      },
      spawn_sheep: {
        resource: 'sheep',
        amount: 30,
        color: '#f1f5f9',
        devotion: 5,
        devLabel: 'Schafherde',
        message: 'Eine sanfte Schafherde grast nun auf dem Land (+Wolle & Milch)!',
      },
      spawn_cattle: {
        resource: 'cattle',
        amount: 30,
        color: '#92400e',
        devotion: 5,
        devLabel: 'Rinderherde',
        message: 'Eine stolze Rinderherde liefert Milch, Leder & Dünger!',
      },
      spawn_fish: {
        resource: 'fish',
        amount: 36,
        waterOnly: true,
        color: '#06b6d4',
        devotion: 4,
        devLabel: 'Fischgründe',
        message: 'Reiche Fisch- & Muschelschwärme beleben das Küstenwasser!',
      },
      spawn_bees: {
        resource: 'bees',
        amount: 32,
        color: '#facc15',
        devotion: 5,
        devLabel: 'Wildbienen',
        message: 'Summende Wildbienen bringen Honig (verdirbt nie!) & Bienenwachs!',
      },
      spawn_horses: {
        resource: 'horses',
        amount: 28,
        color: '#a16207',
        devotion: 6,
        devLabel: 'Wildpferde',
        message: 'Eine schnelle Wildpferde-Herde galoppiert über die Ebene!',
      },
      spawn_stone: {
        resource: 'stone',
        amount: 750,
        color: '#cbd5e1',
        devotion: 3,
        devLabel: 'Steinbruch',
        message: 'Ein ergiebiger Steinbruch entsteht (birgt tief drin Edelsteine!).',
      },
      spawn_copper: {
        resource: 'copper',
        amount: 650,
        color: '#fb923c',
        devotion: 5,
        devLabel: 'Kupferader',
        message: 'Schimmerndes Kupfer- & Zinnerz tritt zutage!',
      },
      spawn_iron: {
        resource: 'iron',
        amount: 700,
        color: '#94a3b8',
        devotion: 5,
        devLabel: 'Eisenerz-Ader',
        message: 'Wertvolles Eisenerz durchzieht das Gestein!',
      },
      spawn_coal: {
        resource: 'coal',
        amount: 750,
        color: '#475569',
        devotion: 4,
        devLabel: 'Kohleflöz',
        message: 'Ein dunkles Steinkohleflöz liegt nun zum Abbau bereit!',
      },
      spawn_quartz: {
        resource: 'quartz',
        amount: 650,
        color: '#c084fc',
        devotion: 5,
        devLabel: 'Quarz-Sandbank',
        message: 'Kristallklarer Quarz für Glas, Linsen & Silizium-Chips entsteht!',
      },
      spawn_gold: {
        resource: 'gold',
        amount: 500,
        color: '#facc15',
        devotion: 7,
        devLabel: 'Goldader',
        message: 'Eine glänzende Gold- & Silberader zieht Schatzsucher an!',
      },
      spawn_oil: {
        resource: 'oil',
        amount: 650,
        color: '#1e293b',
        devotion: 5,
        devLabel: 'Rohöl-Quelle',
        message: 'Dunkles Rohöl sprudelt als mächtiger Industrie-Kraftstoff empor!',
      },
    };

    const resCard = RESOURCE_CARD_TABLE[action];
    const CITY_PROTECTED_MESSAGE =
      'Auf einer Stadt oder einem Stadtteil können keine Rohstoffe, Tiere oder Gelände-Karten platziert werden!';
    if (resCard) {
      if (tile.settlementId !== null) {
        return { ok: false, message: CITY_PROTECTED_MESSAGE };
      }
      if (resCard.waterOnly && !tile.isWater) {
        return { ok: false, message: 'Fisch- & Muschelbänke müssen im Küstenwasser platziert werden.' };
      }
      if (!resCard.waterOnly && tile.isWater) {
        return { ok: false, message: 'Dieser Rohstoff bzw. diese Herde braucht eine Landkachel.' };
      }
      this.spend(effectiveCost);
      if (tile.resource !== resCard.resource) tile.depositRarity = 0;
      tile.resource = resCard.resource;
      tile.resourceAmount = resCard.amount;
      if (resCard.setBiome) tile.biome = resCard.setBiome;
      if (resCard.moistBoost) tile.moisture = Math.min(0.98, tile.moisture + resCard.moistBoost);
      if (resCard.fertBoost) {
        tile.fertility = Math.min(1, tile.fertility + resCard.fertBoost);
        if (tile.biome === 'desert' || tile.biome === 'savanna') tile.biome = 'grassland';
      } else if (resCard.setBiome || resCard.moistBoost) {
        tile.fertility = computeFertility(tile.biome, tile.moisture, tile.temperature);
      }
      if (action === 'spawn_stone') {
        tile.elevation = Math.min(0.7, tile.elevation + 0.06);
      }
      this.markDirtyWithNeighbors(tile);
      this.boostNearbyDevotion(tile, resCard.devotion, resCard.devLabel);
      this.emitEffect('resource', tile.center, resCard.color, 1.45);
      this.onSoundCue?.('resource');
      return { ok: true, message: resCard.message };
    }

    if (
      tile.settlementId !== null &&
      (action === 'raise_mountain' ||
        action === 'create_lake' ||
        action === 'raise_island' ||
        action === 'create_grove' ||
        action === 'create_monolith' ||
        action === 'call_meteor' ||
        action === 'spawn_civ')
    ) {
      return { ok: false, message: CITY_PROTECTED_MESSAGE };
    }

    switch (action) {
      case 'raise_mountain': {
        this.spend(effectiveCost);
        tile.elevation = Math.max(0.76, tile.elevation + 0.45);
        tile.isWater = false;
        tile.biome = 'mountain';
        tile.landmark = 'mountain_peak';
        tile.resource = 'iron';
        tile.resourceAmount = 700;
        tile.depositRarity = 0;
        tile.temperature = Math.max(-22, tile.temperature - 10);
        for (let i = 0; i < tile.neighbors.length; i++) {
          const n = this.state.tiles[tile.neighbors[i]];
          if (!n.isWater) {
            const deltaM = i < Math.ceil(tile.neighbors.length / 2) ? 0.14 : -0.1;
            n.moisture = Math.max(0.05, Math.min(0.98, n.moisture + deltaM));
            n.fertility = computeFertility(n.biome, n.moisture, n.temperature);
            if (n.resource === 'none' && this.rng.chance(0.4)) {
              n.resource = 'stone';
              n.resourceAmount = 750;
            }
          }
        }
        this.markDirtyWithNeighbors(tile);
        this.emitEffect('terraform', tile.center, '#e2e8f0', 1.8);
        this.pushTicker('⛰️', `Ein mächtiger Berg erhebt sich aus der Planetenkruste!`, tile.center, { tileId: tile.id });
        this.onSoundCue?.('terraform');
        return { ok: true, message: 'Ein 3D-Berg ragt majestätisch empor!' };
      }
      case 'create_lake': {
        this.spend(effectiveCost);
        tile.elevation = -0.08;
        tile.isWater = true;
        tile.biome = 'ocean';
        tile.landmark = 'freshwater_lake';
        tile.resource = 'fish';
        tile.resourceAmount = 80;
        tile.depositRarity = 0;
        for (const nId of tile.neighbors) {
          const n = this.state.tiles[nId];
          if (!n.isWater) {
            n.moisture = Math.min(0.98, n.moisture + 0.32);
            if (n.biome === 'desert') n.biome = 'grassland';
            n.fertility = Math.min(1, computeFertility(n.biome, n.moisture, n.temperature) + 0.18);
          }
        }
        this.markDirtyWithNeighbors(tile);
        this.boostNearbyDevotion(tile, 8, 'Süßwasser-See');
        this.emitEffect('terraform', tile.center, '#38bdf8', 1.7);
        this.pushTicker('💧', `Eine fruchtbare Süßwasserquelle bewässert die Umgebung.`, tile.center, { tileId: tile.id });
        this.onSoundCue?.('terraform');
        return { ok: true, message: 'Ein klarer Süßwasser-See speist das umliegende Land!' };
      }
      case 'raise_island': {
        this.spend(effectiveCost);
        const affected = [tile, ...tile.neighbors.slice(0, 3).map((id) => this.state.tiles[id])];
        for (const t of affected) {
          if (t.isWater) {
            t.elevation = 0.18;
            t.isWater = false;
            const res = classifyBiome(t.elevation, t.temperature, Math.max(0.55, t.moisture), this.state.planetType);
            t.biome = res.biome;
            t.fertility = computeFertility(t.biome, Math.max(0.55, t.moisture), t.temperature);
            if (this.rng.chance(0.45)) {
              t.resource = 'forest';
              t.resourceAmount = 60;
            }
          }
        }
        this.markDirtyWithNeighbors(tile);
        this.emitEffect('terraform', tile.center, '#4ade80', 1.8);
        this.onSoundCue?.('terraform');
        return { ok: true, message: 'Fruchtbares Neuland steigt aus den Fluten!' };
      }
      case 'create_grove': {
        if (tile.isWater) {
          return { ok: false, message: 'Der Heilige Hain braucht eine freie Landkachel.' };
        }
        this.spend(effectiveCost);
        tile.biome = 'forest';
        tile.landmark = 'sacred_grove';
        tile.resource = 'forest';
        tile.resourceAmount = 100;
        tile.depositRarity = 0;
        tile.fertility = 1;
        this.markDirtyWithNeighbors(tile);
        this.boostNearbyDevotion(tile, 12, 'Heiliger Hain');
        this.emitEffect('terraform', tile.center, '#a3e635', 2.0);
        this.pushTicker('🌿', `Ein Heiliger Hain erblüht — Bewohner pilgern voller Ehrfurcht dorthin.`, tile.center, {
          tileId: tile.id,
        });
        this.onSoundCue?.('milestone');
        return { ok: true, message: 'Ein leuchtender Heiliger Hain ist entstanden!' };
      }
      case 'create_monolith': {
        if (tile.isWater) {
          return { ok: false, message: 'Der Monolith braucht eine freie Landkachel.' };
        }
        this.spend(effectiveCost);
        tile.landmark = 'ancient_monolith';
        this.markDirtyWithNeighbors(tile);
        this.boostNearbyDevotion(tile, 8, 'Uralter Monolith');
        this.emitEffect('terraform', tile.center, '#c084fc', 2.0);
        this.pushTicker('🗿', `Ein uralter Monolith erwacht und zieht neugierige Denker an!`, tile.center, {
          tileId: tile.id,
        });
        this.onSoundCue?.('milestone');
        return { ok: true, message: 'Ein geheimnisvoller Monolith ragt aus der Erde!' };
      }
      case 'bless_soil': {
        if (tile.isWater || tile.biome === 'mountain') {
          return { ok: false, message: 'Boden-Segen wirkt nur auf bebaubarem Land (kein Wasser, kein Gebirge).' };
        }
        this.spend(effectiveCost);
        const blessedTiles = [tile, ...tile.neighbors.map((id) => this.state.tiles[id])];
        for (const t of blessedTiles) {
          if (!t || t.isWater || t.biome === 'mountain') continue;
          t.fertility = Math.min(1, t.fertility + 0.35);
          if (
            (t.biome === 'desert' || t.biome === 'tundra' || t.biome === 'savanna' || t.biome === 'volcanic') &&
            t.fertility >= 0.55
          ) {
            t.biome = 'grassland';
          }
        }
        this.markDirtyWithNeighbors(tile);
        this.boostNearbyDevotion(tile, 6, 'Boden-Segen');
        this.emitEffect('gift', tile.center, '#4ade80', 1.7);
        this.pushTicker('🌱', 'Ein Boden-Segen lässt fruchtbares Land erblühen!', tile.center, { tileId: tile.id });
        this.onSoundCue?.('gift');
        return { ok: true, message: 'Boden-Segen: Die Erde wird spürbar fruchtbarer!' };
      }
      case 'call_meteor': {
        if (tile.isWater) {
          return { ok: false, message: 'Der Meteorit braucht eine freie Landkachel ohne Siedlung.' };
        }
        this.spend(effectiveCost);
        tile.resource = 'starmetal';
        tile.resourceAmount = 450;
        tile.depositRarity = 0;
        tile.landmark = 'meteor_crater';
        this.state.meteorSites.push({
          id: this.nextEntityId++,
          tileId: tile.id,
          pos: { ...tile.center },
          impactYear: this.state.year,
          resourceName: 'Sternen-Erz',
          initialAmount: 450,
          researchedByCivIds: [],
          researchProgressByCiv: {},
        });
        this.markDirtyWithNeighbors(tile);
        this.emitEffect('gift', tile.center, '#e879f9', 2.2);
        const msg = '☄️ Ein gezielter Meteorit schlägt ein und legt 450 Einheiten Sternen-Erz frei!';
        pushMemory(this.state.chronicle, { year: this.state.year, icon: '☄️', text: msg }, 50);
        this.pushTicker('☄️', msg, tile.center, { tileId: tile.id });
        this.onSoundCue?.('terraform');
        return { ok: true, message: msg };
      }
      case 'spawn_civ': {
        if (tile.isWater || tile.biome === 'mountain') {
          return { ok: false, message: 'Wähle eine freie, bewohnbare Landkachel.' };
        }
        const isFirst = this.state.civilizations.length === 0;
        if (!isFirst) this.spend(effectiveCost);
        const civ = this.spawnCivilizationAt(this.state, tile, 8, isFirst);
        this.onSoundCue?.('new_civ');
        return {
          ok: true,
          message: isFirst
            ? `Das erste Volk ${civ.name} betritt den Planeten!`
            : `Das neue Volk ${civ.name} beginnt seine Geschichte!`,
        };
      }
      case 'expand_city': {
        if (!isBuildableDistrictLand(tile)) {
          return { ok: false, message: 'Wähle eine freie, bebaubare Landkachel (kein Wasser, kein Gebirge).' };
        }
        const settlement = findAdjacentSettlement(this.state, tile);
        if (!settlement) {
          return { ok: false, message: 'Die Kachel muss direkt an eine Stadt oder ihr Viertel angrenzen.' };
        }
        const civ = this.state.civilizations.find((c) => c.id === settlement.civId);
        this.spend(effectiveCost);
        annexDistrictTile(this.state, settlement, tile);
        this.markDirtyWithNeighbors(tile);
        if (civ) this.addDevotion(civ, 8, 'Stadt-Erweiterung');
        this.emitEffect('build', tile.center, civ?.color ?? '#38bdf8', 1.8);
        const hexes = 1 + settlement.districtTileIds.length;
        const msg = `🏘️ ${settlement.name} wächst um ein neues Viertel (${hexes} 6-Ecke, +20 Bauplatz)!`;
        pushMemory(settlement.chronicle, { year: this.state.year, icon: '🏘️', text: 'Neues Stadtviertel erschlossen (+20 Bauplatz).' });
        pushMemory(this.state.chronicle, { year: this.state.year, icon: '🏘️', text: msg }, 50);
        this.pushTicker('🏘️', msg, tile.center, { tileId: tile.id, settlementId: settlement.id, civId: settlement.civId });
        this.onSoundCue?.('build');
        return { ok: true, message: msg };
      }
      case 'give_flint':
      case 'give_pickaxe':
      case 'give_donkey':
      case 'give_plow':
      case 'give_cart':
      case 'give_herbal_book':
      case 'give_sail':
      case 'give_steam_valve': {
        if (tile.isWater) {
          return { ok: false, message: 'Gaben und Tiere müssen auf einer Landkachel platziert werden.' };
        }
        if (this.state.pickups.some((p) => p.tileId === tile.id)) {
          return { ok: false, message: 'Auf dieser Kachel liegt bereits eine unentdeckte Gabe.' };
        }
        const itemMap: Record<string, EverydayItemId> = {
          give_flint: 'flint',
          give_pickaxe: 'pickaxe',
          give_donkey: 'donkey',
          give_plow: 'plow',
          give_cart: 'cart',
          give_herbal_book: 'herbal_book',
          give_sail: 'sail',
          give_steam_valve: 'steam_valve',
        };
        const itemId = itemMap[action];
        const itemInfo = PICKUP_META[itemId];
        this.spend(effectiveCost);
        this.state.pickups.push({
          id: this.nextPickupId++,
          itemId,
          tileId: tile.id,
          pos: { ...tile.center },
          placedYear: this.state.year,
        });
        this.emitEffect('gift', tile.center, '#fbbf24', 1.6);
        this.pushTicker(
          itemInfo.icon,
          `${itemInfo.label} wurde auf der Welt platziert und wartet darauf, entdeckt zu werden!`,
          tile.center,
          { tileId: tile.id },
        );
        this.onSoundCue?.('gift');
        return {
          ok: true,
          message: `${itemInfo.label} platziert — ein Bewohner muss es nun erst entdecken!`,
        };
      }
      default:
        return { ok: false, message: 'Unbekannte Aktion.' };
    }
  }

  /** Refills any existing deposit (exhausted ore mine, plant field, water spring, or living herd) on home or off-world. */
  private performRefreshDeposit(tileId: number, cost: number): { ok: boolean; message: string } {
    const s = this.state;
    const body = this.getActiveBody();
    const tile = this.getActiveTiles()[tileId];
    if (!tile) return { ok: false, message: 'Ungültiges Ziel.' };
    if (s.worldPoints < cost) {
      return { ok: false, message: `Nicht genug Weltpunkte (${cost} ⚡ benötigt).` };
    }
    if (tile.resource === 'none') {
      return {
        ok: false,
        message: 'Hier gibt es kein bestehendes Vorkommen zum Erneuern (ausgerottete Tierherden müssen neu angesiedelt werden).',
      };
    }
    const maxCap = getDepositMaxCapacity(tile.resource, tile.depositRarity ?? 0);
    if (tile.resourceAmount >= maxCap) {
      return { ok: false, message: 'Dieses Vorkommen ist bereits vollständig gefüllt.' };
    }
    this.spend(cost);
    tile.resourceAmount = maxCap;
    s.dirtyTiles.add(tile.id);
    const label = RESOURCE_LABELS[tile.resource];
    const msg = `🔄 ${label} wurde auf volle Stärke (${maxCap}) erneuert!`;
    if (body.id === 'home') {
      this.emitEffect('gift', tile.center, '#34d399', 1.8);
      this.pushTicker('🔄', msg, tile.center, { tileId: tile.id });
    } else {
      this.pushTicker('🔄', msg, null, { tileId: tile.id });
    }
    pushMemory(s.chronicle, { year: s.year, icon: '🔄', text: msg }, 50);
    this.onSoundCue?.('gift');
    return { ok: true, message: msg };
  }

  /** Phase 6A: off-world / anywhere Fate Cards (Helium-3-Ader, Mond-Titan-Kamm, Versorgungskapsel, Linse). */
  private performSpaceAction(action: WorldActionId, tileId: number, cost: number): { ok: boolean; message: string } {
    const s = this.state;
    if (s.worldPoints < cost) {
      return { ok: false, message: `Nicht genug Weltpunkte (${cost} ⚡ benötigt).` };
    }
    const hooks = this.createSpaceHooks();

    if (action === 'drive_breakthrough' || action === 'first_contact_signal') {
      return this.performInterstellarCard(action, cost);
    }

    if (action === 'dyson_spark' || action === 'builders_echo') {
      return this.performMegaprojectCard(action, cost);
    }

    if (action === 'observatory_lens') {
      const observatories = s.colonies.filter((c) => c.buildings.includes('lunar_observatory'));
      if (observatories.length === 0) {
        return { ok: false, message: 'Noch kein Mond-Observatorium — die Linse findet keinen Halt.' };
      }
      const label = `Die Linse des Weltgeists im Observatorium von ${observatories[0].name}`;
      if (!applyScanProgress(s, 40, hooks, label, observatories[0].civId)) {
        return { ok: false, message: 'Es gibt aktuell keine unentdeckte Welt in Reichweite.' };
      }
      this.spend(cost);
      const msg = '🔭 Observatoriums-Linse: Die Mond-Teleskope sehen schärfer (+40 % Scan)!';
      this.pushTicker('🔭', msg, null);
      this.onSoundCue?.('gift');
      return { ok: true, message: msg };
    }

    const body = this.getActiveBody();
    const tile = this.getActiveTiles()[tileId];
    if (!tile || body.id === 'home') return { ok: false, message: 'Ungültiges Ziel.' };

    if (action === 'star_seed') {
      if (!isTerraformableExoplanet(body)) {
        return { ok: false, message: 'Sternensaat wirkt nur auf terraformbaren Exoplaneten (Ares-IV, Pyros, Kryos-II, Xeno-Vael).' };
      }
      const prev = body.terraformProgress ?? 0;
      if (prev >= 100) {
        return { ok: false, message: `${body.name} ist bereits vollständig zu einer lebenden Welt erblüht!` };
      }
      this.spend(cost);
      const next = Math.min(100, Number((prev + 35).toFixed(1)));
      body.terraformProgress = next;
      applyTerraformingBiomes(s, body, prev, next);
      s.allTilesDirty = true;
      const msg =
        next >= 100
          ? `🌍 Sternensaat vollendet ${body.name} — eine neue grüne Welt erwacht!`
          : `🌱 Sternensaat begrünt ${body.name} (+35 % Terraforming → ${Math.round(next)} %)!`;
      pushMemory(s.chronicle, { year: s.year, icon: '🌱', text: msg }, 50);
      this.pushTicker('🌱', msg, null, { tileId: tile.id });
      this.onSoundCue?.(next >= 100 ? 'milestone' : 'terraform');
      return { ok: true, message: msg };
    }

    if (action === 'supply_capsule') {
      const colony = s.colonies.find(
        (c) => c.bodyId === body.id && (c.tileId === tile.id || tile.neighbors.includes(c.tileId)),
      );
      if (!colony) return { ok: false, message: 'Platziere die Kapsel auf oder direkt neben einer Mond-Kolonie.' };
      this.spend(cost);
      addGood(colony.goods, 'life_support', 6);
      addGood(colony.goods, 'water', 10);
      addGood(colony.goods, 'salted_food', 6);
      const needs = ensureColonyNeeds(colony);
      needs.lifeSupport = Math.min(100, needs.lifeSupport + 25);
      needs.water = Math.min(100, needs.water + 25);
      needs.food = Math.min(100, needs.food + 20);
      colony.lifeSupport = needs.lifeSupport;
      pushSpaceMemory(colony.chronicle, { year: s.year, icon: '📦', text: 'Eine Versorgungskapsel des Weltgeists schwebte herab!' }, 24);
      const msg = `📦 Versorgungskapsel landet bei ${colony.name}: +6 Lebenserhaltung, +10 Wasser, +6 Proviant!`;
      this.pushTicker('📦', msg, null, { civId: colony.civId });
      this.onSoundCue?.('gift');
      return { ok: true, message: msg };
    }

    // Deposit cards: spawn_helium3 / spawn_lunar_titanium / spawn_water_ice
    if (s.colonies.some((c) => c.bodyId === body.id && c.tileId === tile.id)) {
      return { ok: false, message: 'Auf dieser Kachel steht bereits eine Kolonie — wähle eine Nachbarkachel.' };
    }
    if (action === 'spawn_water_ice') {
      if (tile.resource !== 'none' && tile.resource !== 'water_ice') {
        return { ok: false, message: 'Der Eis-Komet braucht eine freie Kachel ohne Vorkommen.' };
      }
      tile.resource = 'water_ice';
      tile.resourceAmount = Math.min(getDepositMaxCapacity('water_ice'), this.rng.int(450, 600));
      tile.depositRarity = 0;
      this.spend(cost);
      this.markDirtyWithNeighbors(tile);
      const msg = `☄️ Ein Eis-Komet schlägt auf ${body.name} ein und hinterlässt ein Wassereis-Feld!`;
      pushMemory(s.chronicle, { year: s.year, icon: '☄️', text: msg }, 50);
      this.pushTicker('☄️', msg, null, { tileId: tile.id });
      this.onSoundCue?.('resource');
      return { ok: true, message: msg };
    }
    const isHe3 = action === 'spawn_helium3';
    const targetRes: ResourceType = isHe3 ? 'helium3' : 'lunar_titanium';
    if (tile.resource !== targetRes) tile.depositRarity = 0;
    tile.resource = targetRes;
    tile.resourceAmount = isHe3 ? this.rng.int(600, 750) : this.rng.int(500, 700);
    this.spend(cost);
    this.markDirtyWithNeighbors(tile);
    const msg = isHe3
      ? `⚡ Eine Helium-3-Ader glitzert im Regolith von ${body.name}!`
      : `🛡️ Ein Mond-Titan-Kamm erhebt sich auf ${body.name}!`;
    pushMemory(s.chronicle, { year: s.year, icon: isHe3 ? '⚡' : '🛡️', text: msg }, 50);
    this.pushTicker(isHe3 ? '⚡' : '🛡️', msg, null, { tileId: tile.id });
    this.onSoundCue?.('resource');
    return { ok: true, message: msg };
  }

  /** Phase 6C instant cards: 🧪 Antriebs-Durchbruch & 📡 Erstkontakt-Signal. */
  private performInterstellarCard(
    action: 'drive_breakthrough' | 'first_contact_signal',
    cost: number,
  ): { ok: boolean; message: string } {
    const s = this.state;
    const leader = [...s.civilizations].sort(
      (a, b) => b.epoch - a.epoch || (b.mastery.astro_craft ?? 0) - (a.mastery.astro_craft ?? 0),
    )[0];
    if (!leader) return { ok: false, message: 'Platziere zuerst dein erstes Volk.' };
    const hooks = this.createSpaceHooks();

    if (action === 'drive_breakthrough') {
      const domain: MasteryDomainId = (leader.mastery.astro_craft ?? 0) >= 85 ? 'xeno_craft' : 'astro_craft';
      const cap = getMasteryCapForEpoch(leader.epoch);
      const before = leader.mastery[domain] ?? 0;
      if (before >= cap) return { ok: false, message: `${leader.name} hat das Maximum dieser Epoche bereits erreicht.` };
      leader.mastery[domain] = Number(Math.min(cap, before + 8).toFixed(1));
      this.spend(cost);
      const label = domain === 'xeno_craft' ? 'Xeno-Technologie' : 'Raumfahrt & Antrieb';
      const msg = `🧪 Antriebs-Durchbruch! ${leader.name} gewinnt +${(leader.mastery[domain] - before).toFixed(0)} % ${label}.`;
      pushMemory(s.chronicle, { year: s.year, icon: '🧪', text: msg }, 50);
      this.pushTicker('🧪', msg, null, { civId: leader.id });
      this.onSoundCue?.('gift');
      return { ok: true, message: msg };
    }

    // Erstkontakt-Signal: reveal the next star system with an uncontacted alien power and greet it peacefully
    const target = s.starSystems
      .filter((sys) => sys.ownerAlienId !== null)
      .sort((a, b) => a.distanceLy - b.distanceLy)
      .flatMap((sys) => s.alienPowers.filter((a) => a.homeSystemId === sys.id))
      .find((a) => !a.contactedByCivIds.includes(leader.id));
    if (!target) return { ok: false, message: `${leader.name} kennt bereits alle Alien-Mächte der Nachbarschaft.` };
    const sys = s.starSystems.find((x) => x.id === target.homeSystemId);
    if (sys && !sys.discovered) discoverStarSystem(s, sys, hooks, 'Ein Erstkontakt-Signal');
    establishFirstContact(s, leader, target, hooks, 'Erstkontakt-Signal');
    const rel = findXenoRelation(s, leader.id, target.id);
    if (rel && rel.score < 15) {
      rel.score = 15;
      rel.status = xenoStatusFromScore(rel.score);
    }
    this.spend(cost);
    return { ok: true, message: `📡 Erstkontakt-Signal: ${leader.name} grüßt die ${target.name} in Frieden!` };
  }

  /** Phase 6D instant cards: 🌌 Dyson-Funke & ✴️ Echo der Erbauer. */
  private performMegaprojectCard(
    action: 'dyson_spark' | 'builders_echo',
    cost: number,
  ): { ok: boolean; message: string } {
    const s = this.state;
    const hooks = this.createSpaceHooks();

    if (action === 'dyson_spark') {
      const active = s.megaprojects.find((m) => m.completedYear === null);
      const targetId =
        active?.id ??
        (['dyson_swarm', 'jump_gate_network', 'terraform_mirror', 'star_archive'] as const).find(
          (id) => !isMegaprojectCompleted(s, id),
        );
      if (!targetId) {
        return { ok: false, message: 'Alle 4 galaktischen Megaprojekte sind bereits vollendet!' };
      }
      this.spend(cost);
      const leaderId = [...s.civilizations].sort((a, b) => b.epoch - a.epoch)[0]?.id ?? null;
      const proj = advanceMegaprojectProgress(s, targetId, 30, leaderId, hooks);
      const def = MEGAPROJECT_BY_ID.get(targetId)!;
      const msg = `🌌 Dyson-Funke! ${def.label} springt um +30 % (jetzt ${Math.round(proj.progress)} %)!`;
      pushMemory(s.chronicle, { year: s.year, icon: '🌌', text: msg }, 50);
      this.pushTicker('🌌', msg, null);
      this.onSoundCue?.(proj.completedYear !== null ? 'milestone' : 'gift');
      return { ok: true, message: msg };
    }

    // builders_echo: +12 % to all 4 space masteries and +15 happiness across all civs
    if (s.civilizations.length === 0) {
      return { ok: false, message: 'Platziere zuerst dein erstes Volk.' };
    }
    this.spend(cost);
    const spaceDomains: MasteryDomainId[] = ['astro_craft', 'colony_craft', 'xeno_craft', 'terraform_craft'];
    for (const civ of s.civilizations) {
      const cap = getMasteryCapForEpoch(civ.epoch);
      for (const dom of spaceDomains) {
        const cur = civ.mastery[dom] ?? 0;
        civ.mastery[dom] = Number(Math.min(cap, cur + 12).toFixed(1));
      }
    }
    for (const c of s.citizens) {
      c.needs.happiness = Math.min(100, c.needs.happiness + 15);
    }
    for (const st of s.settlements) {
      st.happiness = Math.min(100, st.happiness + 15);
    }
    const msg = '✴️ Echo der Erbauer! +12 % auf alle 4 Raumfahrt-Meisterschaften & +15 Zufriedenheit für alle Völker!';
    pushMemory(s.chronicle, { year: s.year, icon: '✴️', text: msg }, 50);
    this.pushTicker('✴️', msg, null);
    this.onSoundCue?.('milestone');
    return { ok: true, message: msg };
  }

  /** Restores a full saved WorldState (from LocalStorage or JSON import). */
  public loadState(savedWorld: WorldState): void {
    this.state = {
      ...savedWorld,
      discoveredArtifactIds: savedWorld.discoveredArtifactIds ?? [],
      soldArtifactIds: savedWorld.soldArtifactIds ?? [],
      artifactsPlayedByEpoch: savedWorld.artifactsPlayedByEpoch ?? {},
      creationCooldowns: savedWorld.creationCooldowns ?? {},
      colonies: savedWorld.colonies ?? [],
      missions: savedWorld.missions ?? [],
      xenoSites: savedWorld.xenoSites ?? [],
      starSystems: savedWorld.starSystems ?? generateGalaxy(savedWorld.seed).starSystems,
      alienPowers: savedWorld.alienPowers ?? generateGalaxy(savedWorld.seed).alienPowers,
      xenoRelations: savedWorld.xenoRelations ?? [],
      peacefulGalaxy: savedWorld.peacefulGalaxy ?? false,
      megaprojects: savedWorld.megaprojects ?? [],
      transcendence: savedWorld.transcendence ?? null,
      activeLegacy: savedWorld.activeLegacy ?? null,
      dirtyTiles: new Set<number>(),
      allTilesDirty: true,
    };
    this.rng = new SeededRng(savedWorld.seed ^ (savedWorld.tick + 1337));
    this.decreeRng = new SeededRng(savedWorld.seed ^ (savedWorld.tick + 0x5eed));
    const maxId = Math.max(
      100,
      ...savedWorld.civilizations.map((c) => c.id),
      ...savedWorld.settlements.map((s) => s.id),
      ...savedWorld.citizens.map((c) => c.id),
      ...savedWorld.crashedShips.map((x) => x.id),
      ...savedWorld.meteorSites.map((x) => x.id),
      ...savedWorld.ruins.map((x) => x.id),
      ...(savedWorld.colonies ?? []).map((x) => x.id),
      ...(savedWorld.missions ?? []).map((x) => x.id),
    );
    this.nextEntityId = maxId + 1;
    this.nextDynastyId = Math.max(10, ...savedWorld.citizens.map((c) => c.dynastyId)) + 1;
    this.nextPickupId = Math.max(10, ...savedWorld.pickups.map((p) => p.id)) + 1;
    this.accumulator = 0;
  }

  /** Captures a manual Planet Museum time-capsule snapshot right now. */
  public captureSnapshot(headline?: string): HistorySnapshot {
    return captureHistorySnapshot(this.state, headline);
  }

  /** Spawns a small stranded Alien civilization at a crashed ship tile (balanced — not too OP!). */
  public spawnAlienCivilization(tile: Tile, stance: 'friendly' | 'hostile'): Civilization {
    const civ = this.spawnCivilizationAt(this.state, tile, 6, false);
    civ.isAlien = true;
    civ.alienStance = stance;
    civ.name = stance === 'friendly' ? `Xeno-Sucher ${civ.id}` : `Sternen-Plünderer ${civ.id}`;
    civ.color = stance === 'friendly' ? '#2dd4bf' : '#ec4899';
    civ.accentColor = stance === 'friendly' ? '#ccfbf1' : '#fce7f3';
    civ.epoch = Math.min(4, Math.max(2, civ.epoch + 1));
    civ.intelligence = 42;
    civ.culture.cooperation = stance === 'friendly' ? 75 : -75;

    // Mark citizens as aliens with fitting initial thoughts
    for (const c of this.state.citizens) {
      if (c.civId === civ.id) {
        c.isAlien = true;
        c.thought =
          stance === 'friendly'
            ? 'Unser Schiff ist abgestürzt — wir hoffen auf friedliche Nachbarn auf dieser Welt!'
            : 'Gestrandet auf einem primitiven Planeten… wir nehmen uns, was wir brauchen!';
      }
    }

    // Set immediate diplomatic tone with existing civs
    for (const other of this.state.civilizations) {
      if (other.id === civ.id) continue;
      const rel = getOrCreateRelation(this.state, civ.id, other.id);
      rel.score = stance === 'friendly' ? 35 : -62;
      rel.status = stance === 'friendly' ? 'trade' : 'conflict';
    }
    return civ;
  }

  /** Helper to trigger a cosmic event cleanly (used by tests & sandbox triggers). */
  public triggerCosmicEvent(
    kind: 'ship' | 'meteor',
    shipPayload?: ShipPayloadKind,
  ): { ok: boolean; message: string } {
    const hooks = {
      onEffect: (k: 'terraform' | 'sacrifice' | 'skirmish' | 'gift', tile: Tile, color: string, duration = 2.0) =>
        this.emitEffect(k, tile.center, color, duration),
      onTicker: (icon: string, text: string, tile: Tile | null, extra?: { tileId?: number; civId?: number }) =>
        this.pushTicker(icon, text, tile ? tile.center : null, extra ?? {}),
      onSoundCue: (cue: 'terraform' | 'milestone' | 'gift' | 'sacrifice') => this.onSoundCue?.(cue),
      onSpawnAliens: (tile: Tile, stance: 'friendly' | 'hostile') => this.spawnAlienCivilization(tile, stance),
      onWorldPoints: (delta: number) => {
        this.state.worldPoints += delta;
      },
    };
    if (kind === 'ship') {
      const ship = triggerSpaceshipCrash(this.state, this.rng, this.nextEntityId++, hooks, shipPayload);
      return ship ? { ok: true, message: 'Raumschiff abgestürzt!' } : { ok: false, message: 'Kein freies Land.' };
    }
    const meteor = triggerMeteorImpact(this.state, this.rng, this.nextEntityId++, hooks);
    return meteor ? { ok: true, message: 'Meteor eingeschlagen!' } : { ok: false, message: 'Kein freies Land.' };
  }

  public pokeCitizen(citizenId: number): void {
    const c = this.state.citizens.find((x) => x.id === citizenId);
    if (!c) return;
    c.pokeFlash = 1.2;
    c.needs.happiness = Math.min(100, c.needs.happiness + 4);
    const reactions = [
      'War da gerade ein sanfter Hauch des Weltgeists?',
      'Huch! Ein warmer Windstoß kitzelt im Nacken!',
      'Ich spüre, dass jemand über unsere Welt wacht…',
      'Ein seltsames Kribbeln — irgendwie fühle ich mich inspiriert!',
    ];
    c.thought = this.rng.pick(reactions);
    this.emitEffect('poke', c.pos, '#fde047', 0.9);
    this.onSoundCue?.('poke');
  }

  public toggleFavorite(citizenId: number): void {
    const c = this.state.citizens.find((x) => x.id === citizenId);
    if (!c) return;
    c.isFavorite = !c.isFavorite;
  }

  public renamePlanet(newName: string): void {
    const trimmed = newName.trim();
    if (!trimmed) return;
    this.state.planetName = trimmed.slice(0, 32);
    const home = this.state.celestialBodies.find((b) => b.id === 'home');
    if (home) home.name = this.state.planetName;
  }

  public renameTarget(target: SelectionTarget, newName: string): void {
    const trimmed = newName.trim().slice(0, 32);
    if (!trimmed || !target) return;
    if (target.kind === 'citizen') {
      const c = this.state.citizens.find((x) => x.id === target.id);
      if (c) c.name = trimmed;
    } else if (target.kind === 'settlement') {
      const s = this.state.settlements.find((x) => x.id === target.id);
      if (s) s.name = trimmed;
    } else if (target.kind === 'civ') {
      const civ = this.state.civilizations.find((x) => x.id === target.id);
      if (civ) civ.name = trimmed;
    } else if (target.kind === 'tile') {
      const t = this.getActiveTiles()[target.id];
      if (t) t.customName = trimmed;
    }
  }

  public getSeasonForTile(tile: Tile): Season {
    const seasons: Season[] = ['spring', 'summer', 'autumn', 'winter'];
    const northIdx = seasons.indexOf(this.state.seasonNorth);
    return tile.center.y >= 0 ? seasons[northIdx] : seasons[(northIdx + 2) % 4];
  }

  public getEffectiveTemp(tile: Tile): number {
    const angle = this.state.yearProgress * Math.PI * 2;
    const seasonalSwing = Math.sin(angle - Math.PI / 2) * tile.center.y * 12;
    const droughtHeat = this.state.activeDroughtYears > 0 ? 6 : 0;
    return tile.temperature + seasonalSwing + this.state.globalTempDelta + droughtHeat;
  }

  public findNearestTile(unitDir: Vec3): Tile {
    const dir = norm3(unitDir);
    let best = this.state.tiles[0];
    let bestDot = -2;
    for (const tile of this.state.tiles) {
      const d = dot3(dir, tile.center);
      if (d > bestDot) {
        bestDot = d;
        best = tile;
      }
    }
    return best;
  }

  public getActiveBody(): CelestialBody {
    const s = this.state;
    return (
      s.celestialBodies.find((b) => b.id === s.activeBodyId) ??
      s.celestialBodies.find((b) => b.id === 'home') ??
      s.celestialBodies[0]
    );
  }

  /** Tiles of the body currently shown in the viewport (home uses WorldState.tiles). */
  public getActiveTiles(): Tile[] {
    if (this.state.activeBodyId === 'home') return this.state.tiles;
    return this.getActiveBody().tiles;
  }

  public setActiveBody(bodyId: CelestialBodyId): { ok: boolean; message: string } {
    const body = this.state.celestialBodies.find((b) => b.id === bodyId);
    if (!body) return { ok: false, message: 'Unbekannter Himmelskörper.' };
    if (!body.discovered) {
      return { ok: false, message: `${body.name} ist noch unentdeckt — ${body.discoveryEpochHint}.` };
    }
    if (body.id !== 'home' && body.tiles.length === 0) {
      return { ok: false, message: `${body.name} wurde noch nicht kartiert.` };
    }
    this.state.activeBodyId = bodyId;
    this.state.allTilesDirty = true;
    return { ok: true, message: `${body.icon} ${body.name}` };
  }

  public discoverBody(bodyId: CelestialBodyId): { ok: boolean; message: string } {
    const body = this.state.celestialBodies.find((b) => b.id === bodyId);
    if (!body) return { ok: false, message: 'Unbekannter Himmelskörper.' };
    if (body.discovered && (body.id === 'home' || body.tiles.length > 0)) {
      return { ok: false, message: `${body.name} ist bereits entdeckt.` };
    }
    body.discovered = true;
    if (body.id !== 'home' && body.tiles.length === 0) {
      body.tiles = materializeTiles(body, this.state.seed);
    }
    const msg = `${body.icon} Neue Welt entdeckt: ${body.name}! Sie kann jetzt im Himmelskörper-Wechsler besucht werden.`;
    pushMemory(this.state.chronicle, { year: this.state.year, icon: body.icon, text: msg });
    this.pushTicker(body.icon, msg, null);
    return { ok: true, message: msg };
  }

  public findNearestTileOnActiveBody(unitDir: Vec3): Tile {
    const tiles = this.getActiveTiles();
    const dir = norm3(unitDir);
    let best = tiles[0];
    let bestDot = -2;
    for (const tile of tiles) {
      const d = dot3(dir, tile.center);
      if (d > bestDot) {
        bestDot = d;
        best = tile;
      }
    }
    return best;
  }

  private stepMigrationsYearly(): void {
    const s = this.state;
    if (s.settlements.length >= 14) return;

    for (const settlement of [...s.settlements]) {
      const civ = s.civilizations.find((c) => c.id === settlement.civId);
      if (!civ) continue;
      const locals = s.citizens.filter((c) => c.settlementId === settlement.id);
      const dMod = getDecreeModifiersForCiv(s.activeDecrees, civ.id);

      const isThrivingBranch = locals.length >= 20 && this.rng.chance(0.16 * dMod.expansionBonus);
      const isUnhappyExile = locals.length >= 14 && settlement.happiness < 44 && this.rng.chance(0.28);
      if (!isThrivingBranch && !isUnhappyExile) continue;

      // Find a fertile uninhabited land tile 3-7 tiles away
      const originTile = s.tiles[settlement.tileId];
      let targetTile: Tile | null = null;
      let bestScore = -Infinity;
      for (const t of s.tiles) {
        if (t.isWater || t.biome === 'mountain' || t.biome === 'snow' || t.settlementId !== null) continue;
        const d = dot3(originTile.center, t.center);
        if (d > 0.985 || d < 0.8) continue; // ~10° to ~36° arc away
        const tooCloseToAny = s.settlements.some((st) => dot3(s.tiles[st.tileId].center, t.center) > 0.975);
        if (tooCloseToAny) continue;
        const score = t.fertility * 40 + (t.biome === 'grassland' ? 12 : 0) + this.rng.range(-5, 5);
        if (score > bestScore) {
          bestScore = score;
          targetTile = t;
        }
      }
      if (!targetTile) continue;

      // Relocate 4 pioneers to found a new branch settlement (or rebel exile civ if devotion < 35!)
      const migrants = locals.slice(0, 4);
      if (isUnhappyExile && civ.devotion < 35 && s.civilizations.length < 6) {
        const rebelCiv = this.spawnCivilizationAt(s, targetTile, 8, false);
        const msg = `Große Wanderung: Unzufriedene Exilanten aus ${settlement.name} gründen das abtrünnige Volk ${rebelCiv.name}!`;
        pushMemory(s.chronicle, { year: s.year, icon: '⛵', text: msg }, 50);
        this.pushTicker('⛵', msg, targetTile.center, { civId: rebelCiv.id });
        break;
      }

      const usedNames = new Set(s.settlements.map((x) => x.name));
      const newName = generateSettlementName(this.rng, civ.languageStyle, usedNames);
      const newSettlement: Settlement = {
        id: this.nextEntityId++,
        name: newName,
        civId: civ.id,
        tileId: targetTile.id,
        districtTileIds: [],
        foundedYear: s.year,
        isCapital: false,
        level: 1,
        buildings: ['campfire', 'hut'],
        stockpile: { food: 16, wood: 14, stone: 4, metal: 0, knowledge: 0 },
        goods: createStarterGoods(),
        construction: null,
        shortages: [],
        lastSpoiledFood: 0,
        coolingActive: false,
        tradeLog: [],
        logisticsLog: [],
        housingCapacity: 12,
        happiness: 74,
        happinessFactors: [{ label: 'Neuer Aufbruch', delta: +12 }],
        chronicle: [
          {
            year: s.year,
            icon: '🏕️',
            text: `Gegründet von Siedlern aus ${settlement.name} (${civ.name}).`,
          },
        ],
      };
      syncLegacyStockpile(newSettlement);
      s.settlements.push(newSettlement);
      targetTile.settlementId = newSettlement.id;
      targetTile.ownerCivId = civ.id;
      targetTile.roadWear = 0.35;
      this.markDirtyWithNeighbors(targetTile);

      for (const m of migrants) {
        m.settlementId = newSettlement.id;
        m.targetTileId = targetTile.id;
        m.thought = `Zieht als Pionier los, um die neue Stadt ${newName} aufzubauen!`;
        pushMemory(m.memories, {
          year: s.year,
          icon: '🏕️',
          text: `Brach von ${settlement.name} auf und gründete ${newName}.`,
        });
      }

      const msg = `Große Wanderung: Siedler aus ${settlement.name} gründen die Zweig-Stadt ${newName} (${civ.name})!`;
      pushMemory(s.chronicle, { year: s.year, icon: '🏕️', text: msg }, 50);
      this.pushTicker('🏕️', msg, targetTile.center, { settlementId: newSettlement.id, civId: civ.id });
      this.emitEffect('new_civ', targetTile.center, civ.color, 1.8);
      break;
    }
  }

  private findNearestCivToTile(tile: Tile): Civilization | null {
    if (tile.ownerCivId !== null) {
      const owned = this.state.civilizations.find((c) => c.id === tile.ownerCivId);
      if (owned) return owned;
    }
    let best: Civilization | null = null;
    let bestDot = -2;
    for (const s of this.state.settlements) {
      const sTile = this.state.tiles[s.tileId];
      const d = dot3(tile.center, sTile.center);
      if (d > bestDot) {
        bestDot = d;
        best = this.state.civilizations.find((c) => c.id === s.civId) ?? null;
      }
    }
    return best;
  }

  private boostNearbyDevotion(tile: Tile, delta: number, label: string): void {
    const civ = this.findNearestCivToTile(tile);
    if (!civ) return;
    const cap = this.state.settlements.find((s) => s.civId === civ.id);
    if (!cap) return;
    const distDot = dot3(tile.center, this.state.tiles[cap.tileId].center);
    if (distDot > 0.72) {
      this.favorCiv(civ, delta, label);
    }
  }

  private favorCiv(favored: Civilization, delta: number, label: string): void {
    this.addDevotion(favored, delta, label);
    const jealousy = -Math.max(2, Math.min(4, Math.round(delta * 0.35)));
    for (const other of this.state.civilizations) {
      if (other.id === favored.id) continue;
      this.addDevotion(other, jealousy, `Eifersucht: ${favored.name} begünstigt`);
    }
  }

  /** Overcrowded Epoch 3+ cities slowly annex a free neighbor hex themselves (12 %/yr, 35 Holz + 25 Stein). */
  private stepAutonomousCityExpansion(): void {
    const s = this.state;
    for (const st of s.settlements) {
      const civ = s.civilizations.find((c) => c.id === st.civId);
      if (!civ || civ.epoch < 3) continue;
      if (getSettlementSpaceUsage(s, st).free > 2) continue;
      if (s.citizens.filter((c) => c.settlementId === st.id).length < 18) continue;
      if (getGood(st.goods, 'wood') < 35 || getGood(st.goods, 'stone') < 25) continue;
      const target = getSettlementTileIds(st)
        .flatMap((id) => s.tiles[id].neighbors)
        .map((id) => s.tiles[id])
        .find((t) => isBuildableDistrictLand(t) && (t.ownerCivId === null || t.ownerCivId === civ.id));
      if (!target || !this.rng.chance(0.12)) continue;
      addGood(st.goods, 'wood', -35);
      addGood(st.goods, 'stone', -25);
      syncLegacyStockpile(st);
      annexDistrictTile(s, st, target);
      this.emitEffect('build', target.center, civ.color, 1.6);
      const msg = `🏘️ ${st.name} platzt aus allen Nähten und erschließt selbst ein neues Viertel!`;
      pushMemory(st.chronicle, { year: s.year, icon: '🏘️', text: 'Bürger erschlossen eigenständig ein neues Viertel.' });
      pushMemory(s.chronicle, { year: s.year, icon: '🏘️', text: msg }, 50);
      this.pushTicker('🏘️', msg, target.center, { tileId: target.id, settlementId: st.id, civId: civ.id });
    }
  }

  private addDevotion(civ: Civilization, delta: number, label: string): void {
    civ.devotion = Math.max(0, Math.min(100, Math.round(civ.devotion + delta)));
    civ.devotionReasons.unshift({ label, delta });
    if (civ.devotionReasons.length > 6) civ.devotionReasons.length = 6;
  }

  private spend(cost: number): void {
    this.state.worldPoints = Math.max(0, this.state.worldPoints - cost);
  }

  private markDirtyWithNeighbors(tile: Tile): void {
    this.state.dirtyTiles.add(tile.id);
    for (const nId of tile.neighbors) this.state.dirtyTiles.add(nId);
  }

  private emitEffect(
    kind: WorldState['effects'][number]['kind'],
    pos: Vec3,
    color: string,
    duration: number,
  ): void {
    this.state.effects.push({
      id: this.nextEffectId++,
      kind,
      pos: { ...pos },
      color,
      age: 0,
      duration,
    });
  }

  private pushTicker(
    icon: string,
    text: string,
    pos: Vec3 | null,
    extra: { tileId?: number; citizenId?: number; settlementId?: number; civId?: number } = {},
  ): void {
    this.state.ticker.unshift({
      id: this.nextTickerId++,
      year: this.state.year,
      icon,
      text,
      pos: pos ? { ...pos } : null,
      ...extra,
    });
    if (this.state.ticker.length > 22) this.state.ticker.length = 22;
  }
}

/** Rodrigues rotation of a unit vector around a unit axis. */
function rotateAroundAxis(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dot = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  return norm3({
    x: v.x * cos + (axis.y * v.z - axis.z * v.y) * sin + axis.x * dot * (1 - cos),
    y: v.y * cos + (axis.z * v.x - axis.x * v.z) * sin + axis.y * dot * (1 - cos),
    z: v.z * cos + (axis.x * v.y - axis.y * v.x) * sin + axis.z * dot * (1 - cos),
  });
}
