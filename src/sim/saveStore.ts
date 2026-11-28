import { CardDeckState } from './cards';
import { SAVE_STORAGE_KEY, deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { WorldState } from './types';

/**
 * Named save slots in IndexedDB (one save is ~3 MB — localStorage only fits one).
 * Every world has an automatic slot "Auto-<Weltname>" and a manual slot "<Weltname>".
 */
export type SaveSlotKind = 'auto' | 'manual';

export interface SaveSlotMeta {
  name: string;
  kind: SaveSlotKind;
  planetName: string;
  year: number;
  savedAtIso: string;
  sizeKb: number;
}

const DB_NAME = 'orbis_saves';
const META_STORE = 'meta';
const DATA_STORE = 'data';

export function autoSlotName(planetName: string): string {
  return `Auto-${planetName}`;
}

export function manualSlotName(planetName: string): string {
  return planetName;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(META_STORE, { keyPath: 'name' });
        req.result.createObjectStore(DATA_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function putSlot(meta: SaveSlotMeta, json: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META_STORE, DATA_STORE], 'readwrite');
  tx.objectStore(META_STORE).put(meta);
  tx.objectStore(DATA_STORE).put(json, meta.name);
  await done(tx);
}

/** One-time move of the old single localStorage save into a named slot (removed only after a successful write). */
async function migrateLegacySave(): Promise<void> {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  const { world } = deserializeSaveFile(raw);
  await putSlot(
    {
      name: manualSlotName(world.planetName),
      kind: 'manual',
      planetName: world.planetName,
      year: world.year,
      savedAtIso: (JSON.parse(raw) as { savedAtIso?: string }).savedAtIso ?? new Date().toISOString(),
      sizeKb: Math.round(raw.length / 1024),
    },
    raw,
  );
  window.localStorage.removeItem(SAVE_STORAGE_KEY);
}

export async function writeSave(kind: SaveSlotKind, world: WorldState, deck: CardDeckState): Promise<SaveSlotMeta> {
  const json = serializeSaveFile(world, deck);
  const meta: SaveSlotMeta = {
    name: kind === 'auto' ? autoSlotName(world.planetName) : manualSlotName(world.planetName),
    kind,
    planetName: world.planetName,
    year: world.year,
    savedAtIso: new Date().toISOString(),
    sizeKb: Math.round(json.length / 1024),
  };
  await putSlot(meta, json);
  return meta;
}

/** All saves, newest first. */
export async function listSaves(): Promise<SaveSlotMeta[]> {
  try {
    await migrateLegacySave();
  } catch {
    // A broken legacy save must not block the list
  }
  const db = await openDb();
  const tx = db.transaction(META_STORE, 'readonly');
  const req = tx.objectStore(META_STORE).getAll();
  await done(tx);
  return (req.result as SaveSlotMeta[]).sort((a, b) => b.savedAtIso.localeCompare(a.savedAtIso));
}

export async function readSave(name: string): Promise<{ world: WorldState; deck: CardDeckState }> {
  const db = await openDb();
  const tx = db.transaction(DATA_STORE, 'readonly');
  const req = tx.objectStore(DATA_STORE).get(name);
  await done(tx);
  if (typeof req.result !== 'string') throw new Error(`Spielstand „${name}“ nicht gefunden.`);
  return deserializeSaveFile(req.result);
}

export async function deleteSave(name: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META_STORE, DATA_STORE], 'readwrite');
  tx.objectStore(META_STORE).delete(name);
  tx.objectStore(DATA_STORE).delete(name);
  await done(tx);
}
