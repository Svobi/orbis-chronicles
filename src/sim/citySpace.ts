import { BUILDING_SPACE_COST, HEX_SPACE_CAPACITY, WONDER_SPACE_COST } from './data/catalog';
import { Settlement, Tile, WorldState } from './types';

/** Bauplatz of a settlement: 20 per hex (core + districts), minus building & wonder footprints. */
export function getSettlementSpaceUsage(
  state: WorldState,
  settlement: Settlement,
): { used: number; capacity: number; free: number } {
  const capacity = (1 + settlement.districtTileIds.length) * HEX_SPACE_CAPACITY;
  let used = 0;
  for (const b of settlement.buildings) used += BUILDING_SPACE_COST[b];
  for (const w of state.wonders) {
    if (w.settlementId === settlement.id) used += WONDER_SPACE_COST[w.id];
  }
  return { used, capacity, free: Math.max(0, capacity - used) };
}

/** Max building count of a settlement (12 per hex). */
export function getSettlementBuildingCap(settlement: Settlement): number {
  return (1 + settlement.districtTileIds.length) * 12;
}

/** All hexes of a settlement: core tile first, then expanded districts in order. */
export function getSettlementTileIds(settlement: Settlement): number[] {
  return [settlement.tileId, ...settlement.districtTileIds];
}

/** True if `tile` is free buildable land (home planet tiles only). */
export function isBuildableDistrictLand(tile: Tile): boolean {
  return !tile.isWater && tile.biome !== 'mountain' && tile.settlementId === null;
}

/** The settlement whose core or district hex borders `tile` (null if none). */
export function findAdjacentSettlement(state: WorldState, tile: Tile): Settlement | null {
  for (const nId of tile.neighbors) {
    const sId = state.tiles[nId]?.settlementId;
    if (sId === null || sId === undefined) continue;
    const st = state.settlements.find((s) => s.id === sId);
    if (st) return st;
  }
  return null;
}

/** Turns `tile` into a district hex of `settlement` (+20 Bauplatz, +6 Wohnraum). */
export function annexDistrictTile(state: WorldState, settlement: Settlement, tile: Tile): void {
  settlement.districtTileIds.push(tile.id);
  tile.settlementId = settlement.id;
  tile.ownerCivId = settlement.civId;
  tile.resource = 'none';
  tile.resourceAmount = 0;
  tile.roadWear = Math.max(tile.roadWear, 0.55);
  settlement.housingCapacity += 6;
  state.dirtyTiles.add(tile.id);
  for (const nId of tile.neighbors) state.dirtyTiles.add(nId);
}
