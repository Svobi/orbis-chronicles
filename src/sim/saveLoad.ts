import { ARTIFACT_BY_ID, normalizeArtifactId } from './artifacts';
import { CardDeckState, normalizeDeck } from './cards';
import { generateInitialCelestialBodies } from './celestial';
import { createInitialMastery } from './data/economyCatalog';
import { MAX_ACTIVE_DECREES, MAX_OFFERED_DECREES, fillDecreeOffers } from './decrees';
import { SeededRng } from './rng';
import { CelestialBody, Civilization, ShipMission, WorldState } from './types';
import { generateGalaxy } from './galaxy';
import { inferPlanetSizeFromTileCount } from './worldGen';
import { seedXenoSites } from './xeno';

export const SAVE_STORAGE_KEY = 'orbis_world_save_v1';

/**
 * Current save format: v4 = Phase 6D (Megaprojects, Terraforming, Transcendence & Legacy).
 * v3 = Phase 6B/6C, v2 = Phase 6A, v1 = base. All older versions still load seamlessly.
 */
export const SAVE_VERSION = 4;

export interface OrbisSaveFile {
  version: 1 | 2 | 3 | 4;
  savedAtIso: string;
  world: Omit<WorldState, 'dirtyTiles'>;
  deck: CardDeckState;
}

export function serializeSaveFile(world: WorldState, deck: CardDeckState): string {
  const { dirtyTiles: _ignored, ...plainWorld } = world;
  const payload: OrbisSaveFile = {
    version: SAVE_VERSION,
    savedAtIso: new Date().toISOString(),
    world: plainWorld,
    deck,
  };
  return JSON.stringify(payload);
}

export function deserializeSaveFile(rawJson: string): { world: WorldState; deck: CardDeckState } {
  const parsed = JSON.parse(rawJson) as Partial<OrbisSaveFile>;
  if (!parsed || (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3 && parsed.version !== 4) || !parsed.world || !parsed.deck) {
    throw new Error('Ungültige Orbis-Speicherdatei.');
  }
  if (!Array.isArray(parsed.world.tiles) || parsed.world.tiles.length === 0) {
    throw new Error('Speicherdatei enthält keine gültigen Planetenkacheln.');
  }
  const defaultBodies = generateInitialCelestialBodies(parsed.world.seed, parsed.world.planetName);
  const migratedArtifacts = (parsed.world.artifacts ?? []).map((a) => ({
    ...a,
    id: normalizeArtifactId(a.id),
  }));
  const migratedDiscovered = (parsed.world.discoveredArtifactIds ?? []).map(normalizeArtifactId);
  const migratedSold = (parsed.world.soldArtifactIds ?? []).map(normalizeArtifactId);
  const migratedPlayedByEpoch: Record<number, number> = parsed.world.artifactsPlayedByEpoch
    ? { ...parsed.world.artifactsPlayedByEpoch }
    : {};
  if (!parsed.world.artifactsPlayedByEpoch && migratedArtifacts.length > 0) {
    for (const art of migratedArtifacts) {
      const meta = ARTIFACT_BY_ID.get(art.id);
      if (meta) {
        migratedPlayedByEpoch[meta.epoch] = (migratedPlayedByEpoch[meta.epoch] ?? 0) + 1;
      }
    }
  }
  const migratedDilemma = parsed.world.pendingDilemma
    ? {
        ...parsed.world.pendingDilemma,
        artifactId: parsed.world.pendingDilemma.artifactId
          ? normalizeArtifactId(parsed.world.pendingDilemma.artifactId)
          : undefined,
      }
    : null;

  const celestialBodies = migrateBodies(parsed.world.celestialBodies ?? defaultBodies, defaultBodies);
  const galaxy = generateGalaxy(parsed.world.seed);
  const savedSites = parsed.world.xenoSites ?? seedXenoSites(parsed.world.seed, celestialBodies);
  // Phase 6C: Xeno-Vael ruins are appended to pre-6C saves
  const vaelSites = savedSites.some((x) => x.bodyId === 'xeno_vael')
    ? []
    : seedXenoSites(parsed.world.seed, celestialBodies, ['xeno_vael'], Math.max(0, ...savedSites.map((x) => x.id)) + 1);

  const world: WorldState = {
    ...(parsed.world as Omit<WorldState, 'dirtyTiles'>),
    tiles: parsed.world.tiles.map((t) => ({ ...t, depositRarity: t.depositRarity ?? 0 })),
    planetSize: parsed.world.planetSize ?? inferPlanetSizeFromTileCount(parsed.world.tiles.length),
    dirtyTiles: new Set<number>(),
    allTilesDirty: true,
    artifacts: migratedArtifacts,
    discoveredArtifactIds: migratedDiscovered,
    soldArtifactIds: migratedSold,
    artifactsPlayedByEpoch: migratedPlayedByEpoch,
    pendingDilemma: migratedDilemma,
    // Graceful defaults for optional Phase 4 arrays
    crashedShips: parsed.world.crashedShips ?? [],
    meteorSites: parsed.world.meteorSites ?? [],
    ruins: parsed.world.ruins ?? [],
    historySnapshots: parsed.world.historySnapshots ?? [],
    activeGoldenAgeYears: parsed.world.activeGoldenAgeYears ?? 0,
    activePlagueYears: parsed.world.activePlagueYears ?? 0,
    creationCooldowns: parsed.world.creationCooldowns ?? {},
    // Phase 6: multi-body planet switcher (pre-Phase-6 saves start on the home planet)
    activeBodyId: renameLegacyBodyId(parsed.world.activeBodyId ?? 'home'),
    celestialBodies,
    // Phase 6A: space layer (v1 saves start without colonies & missions)
    colonies: (parsed.world.colonies ?? []).map((c) => ({
      ...c,
      bodyId: renameLegacyBodyId(c.bodyId),
      needs: c.needs ?? {
        water: c.lifeSupport,
        food: c.lifeSupport,
        lifeSupport: c.lifeSupport,
        health: Math.round((c.lifeSupport + c.morale) / 2),
        morale: c.morale,
      },
    })),
    missions: (parsed.world.missions ?? []).map(migrateMission),
    // Phase 6B: Xeno-Ruins (older saves get the deterministic ruins of their seed)
    xenoSites: [...savedSites, ...vaelSites].map((x) => ({
      ...x,
      // Per-civ excavation: early 6B saves only tracked the first excavator
      progressByCivId: x.progressByCivId ?? (x.excavatedByCivId !== null ? { [x.excavatedByCivId]: 100 } : {}),
      recoveredByCivIds: x.recoveredByCivIds ?? (x.excavatedByCivId !== null ? [x.excavatedByCivId] : []),
    })),
    civilizations: (parsed.world.civilizations ?? []).map(migrateCiv),
    // Phase 6C: galaxy, alien powers & xeno diplomacy (pre-6C saves get the deterministic galaxy of their seed)
    starSystems: parsed.world.starSystems ?? galaxy.starSystems,
    alienPowers: parsed.world.alienPowers ?? galaxy.alienPowers,
    xenoRelations: parsed.world.xenoRelations ?? [],
    peacefulGalaxy: parsed.world.peacefulGalaxy ?? false,
    // Phase 6D: Megaprojects, Transcendence & New Game+ Legacy
    megaprojects: parsed.world.megaprojects ?? [],
    transcendence: parsed.world.transcendence ?? null,
    activeLegacy: parsed.world.activeLegacy ?? null,
    // Multi-hex cities: older saves have no expanded district hexes or logisticsLog
    settlements: (parsed.world.settlements ?? []).map((s) => ({
      ...s,
      districtTileIds: s.districtTileIds ?? [],
      logisticsLog: s.logisticsLog ?? [],
    })),
    citizens: (parsed.world.citizens ?? []).map((c) => ({
      ...c,
      logisticsOrder: c.logisticsOrder ?? null,
    })),
    // Fügungen overhaul: max 3 active decrees + 5-slot draft pool
    maxDecreeSlots: MAX_ACTIVE_DECREES,
    offeredDecreeIds: parsed.world.offeredDecreeIds ?? [],
  };
  if (world.offeredDecreeIds.length !== MAX_OFFERED_DECREES) {
    fillDecreeOffers(world, new SeededRng(world.seed ^ (world.tick + 0x5eed)));
  }
  return { world, deck: normalizeDeck(parsed.deck) };
}

/** Phase 6B renamed the ice world `kryos_exo` → `kryos_ii`; Phase 6C renamed `xeno_exo` → `xeno_vael`. */
const LEGACY_BODY_IDS: Record<string, string> = { kryos_exo: 'kryos_ii', xeno_exo: 'xeno_vael' };

function renameLegacyBodyId(id: string): string {
  return LEGACY_BODY_IDS[id] ?? id;
}

/**
 * Renames legacy bodies, adds Phase 6A fields and appends Phase 6B worlds (Pyros, Kryos-II) missing from
 * older saves — keeping the default system order.
 */
function migrateBodies(saved: CelestialBody[], defaults: CelestialBody[]): CelestialBody[] {
  const renamed = saved.map((b) => {
    const newId = LEGACY_BODY_IDS[b.id];
    if (!newId) return b;
    const def = defaults.find((d) => d.id === newId);
    if (!def) return b;
    // Xeno-Vael got a new tile profile (Exotische Materie & ruins): its tiles are re-materialized on discovery
    const tiles = newId === 'xeno_vael' ? [] : b.tiles;
    return { ...def, discovered: newId === 'xeno_vael' ? false : b.discovered, scanProgress: b.scanProgress, tiles };
  });
  const byId = new Map(renamed.map((b) => [b.id, b]));
  const ordered = defaults.map((d) => byId.get(d.id) ?? d);
  const extras = renamed.filter((b) => !defaults.some((d) => d.id === b.id));
  return [...ordered, ...extras].map((b) => migrateBody(b, defaults));
}

/** Phase 6B: `propulsion` → `drive` (legacy missions fly chemically). */
function migrateMission(m: ShipMission & { propulsion?: ShipMission['drive'] }): ShipMission {
  const { propulsion, ...rest } = m;
  return {
    ...rest,
    fromBodyId: renameLegacyBodyId(m.fromBodyId),
    toBodyId: renameLegacyBodyId(m.toBodyId),
    drive: m.drive ?? propulsion ?? 'chemical',
  };
}

/** Adds Phase 6A body fields (scan progress & orbit) missing from older saves. */
function migrateBody(body: CelestialBody, defaults: CelestialBody[]): CelestialBody {
  const fallback = defaults.find((d) => d.id === body.id);
  return {
    ...body,
    tiles: (body.tiles ?? []).map((t) => ({ ...t, depositRarity: t.depositRarity ?? 0 })),
    scanProgress: body.scanProgress ?? (body.discovered ? 100 : 0),
    orbit: body.orbit ?? fallback?.orbit ?? { parentId: null, radiusAU: 1, periodYears: 1, phase: 0 },
    terraformProgress: body.terraformProgress ?? 0,
    terraformed: body.terraformed ?? false,
  };
}

/**
 * Adds the Phase 6A/6B mastery domains (default 0 %) to civilizations from older saves; civs that
 * already decoded Phase-4 alien wreckage start Xeno-Technologie at 10 %.
 */
function migrateCiv(civ: Civilization): Civilization {
  const hadXeno = civ.mastery?.xeno_craft !== undefined;
  const xenoNudge = !hadXeno && (civ.alienTechs ?? []).length > 0 ? { xeno_craft: 10 } : {};
  return {
    ...civ,
    alienTechs: civ.alienTechs ?? [],
    derivedTechs: (civ.derivedTechs ?? []).map(normalizeArtifactId),
    cardDiscoveryProgress: civ.cardDiscoveryProgress ?? 0,
    heldCardYears: civ.heldCardYears ?? 0,
    mastery: { ...createInitialMastery(), ...civ.mastery, ...xenoNudge },
    domesticatedSpecies: civ.domesticatedSpecies ?? [],
  };
}
