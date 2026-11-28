import { ARTIFACT_BY_ID, normalizeArtifactId } from './artifacts';
import { CardDeckState, normalizeDeck } from './cards';
import { generateInitialCelestialBodies } from './celestial';
import { createInitialMastery } from './data/economyCatalog';
import { MAX_ACTIVE_DECREES, MAX_OFFERED_DECREES, fillDecreeOffers } from './decrees';
import { SeededRng } from './rng';
import { CelestialBody, Civilization, WorldState } from './types';

export const SAVE_STORAGE_KEY = 'orbis_world_save_v1';

/** Current save format: v2 = Phase 6A (colonies, missions, space masteries, scan progress). v1 still loads. */
export const SAVE_VERSION = 2;

export interface OrbisSaveFile {
  version: 1 | 2;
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
  if (!parsed || (parsed.version !== 1 && parsed.version !== 2) || !parsed.world || !parsed.deck) {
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

  const world: WorldState = {
    ...(parsed.world as Omit<WorldState, 'dirtyTiles'>),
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
    activeBodyId: parsed.world.activeBodyId ?? 'home',
    celestialBodies: (parsed.world.celestialBodies ?? defaultBodies).map((b) => migrateBody(b, defaultBodies)),
    // Phase 6A: space layer (v1 saves start without colonies & missions)
    colonies: parsed.world.colonies ?? [],
    missions: parsed.world.missions ?? [],
    civilizations: (parsed.world.civilizations ?? []).map(migrateCiv),
    // Multi-hex cities: older saves have no expanded district hexes
    settlements: (parsed.world.settlements ?? []).map((s) => ({ ...s, districtTileIds: s.districtTileIds ?? [] })),
    // Fügungen overhaul: max 3 active decrees + 5-slot draft pool
    maxDecreeSlots: MAX_ACTIVE_DECREES,
    offeredDecreeIds: parsed.world.offeredDecreeIds ?? [],
  };
  if (world.offeredDecreeIds.length !== MAX_OFFERED_DECREES) {
    fillDecreeOffers(world, new SeededRng(world.seed ^ (world.tick + 0x5eed)));
  }
  return { world, deck: normalizeDeck(parsed.deck) };
}

/** Adds Phase 6A body fields (scan progress & orbit) missing from older saves. */
function migrateBody(body: CelestialBody, defaults: CelestialBody[]): CelestialBody {
  const fallback = defaults.find((d) => d.id === body.id);
  return {
    ...body,
    scanProgress: body.scanProgress ?? (body.discovered ? 100 : 0),
    orbit: body.orbit ?? fallback?.orbit ?? { parentId: null, radiusAU: 1, periodYears: 1, phase: 0 },
  };
}

/** Adds the 2 new Phase 6A mastery domains (default 0 %) to civilizations from older saves. */
function migrateCiv(civ: Civilization): Civilization {
  return {
    ...civ,
    derivedTechs: (civ.derivedTechs ?? []).map(normalizeArtifactId),
    cardDiscoveryProgress: civ.cardDiscoveryProgress ?? 0,
    heldCardYears: civ.heldCardYears ?? 0,
    mastery: { ...createInitialMastery(), ...civ.mastery },
    domesticatedSpecies: civ.domesticatedSpecies ?? [],
  };
}

export function saveToLocalStorage(world: WorldState, deck: CardDeckState): { ok: boolean; message: string } {
  try {
    const json = serializeSaveFile(world, deck);
    window.localStorage.setItem(SAVE_STORAGE_KEY, json);
    return {
      ok: true,
      message: `Welt „${world.planetName}“ (Jahr ${world.year}) lokal gespeichert!`,
    };
  } catch {
    return { ok: false, message: 'Konnte nicht im Browser-Speicher sichern (Speicher voll?).' };
  }
}

export function hasLocalSave(): boolean {
  try {
    return Boolean(window.localStorage.getItem(SAVE_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadFromLocalStorage(): { world: WorldState; deck: CardDeckState } | null {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    return deserializeSaveFile(raw);
  } catch {
    return null;
  }
}
