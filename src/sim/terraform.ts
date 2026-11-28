import { addGood, getGood, getMasteryCapForEpoch } from './data/economyCatalog';
import { isMegaprojectCompleted } from './megaprojects';
import { SeededRng } from './rng';
import { CelestialBody, MemoryEntry, WorldState } from './types';
import { computeFertility } from './worldGen';

export interface TerraformHooks {
  onTicker: (icon: string, text: string, tile: null, extra?: { civId?: number }) => void;
  onWorldPoints: (delta: number) => void;
  onSoundCue: (cue: 'milestone' | 'gift') => void;
}

function pushLocalMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 50): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

/** True for the four terraformable exoplanet kinds (`desert_exo`, `volcanic_exo`, `ice_exo`, `alien_exo`). */
export function isTerraformableExoplanet(body: CelestialBody): boolean {
  return (
    body.kind === 'desert_exo' ||
    body.kind === 'volcanic_exo' ||
    body.kind === 'ice_exo' ||
    body.kind === 'alien_exo'
  );
}

/**
 * Applies progressive biome transformations directly onto `body.tiles` (which are saved/loaded in full)
 * as `terraformProgress` crosses 25 %, 50 %, 75 % and 100 %. Marks `allTilesDirty` when currently viewed.
 */
export function applyTerraformingBiomes(
  state: WorldState,
  body: CelestialBody,
  prevProgress: number,
  nextProgress: number,
): boolean {
  if (!isTerraformableExoplanet(body) || body.tiles.length === 0) return false;
  const thresholds = [25, 50, 75, 100];
  const crossed = thresholds.filter((t) => prevProgress < t && nextProgress >= t);
  if (crossed.length === 0) return false;

  const protectedTiles = new Set<number>(
    state.colonies.filter((c) => c.bodyId === body.id).map((c) => c.tileId),
  );
  for (const site of state.xenoSites) {
    if (site.bodyId === body.id) protectedTiles.add(site.tileId);
  }

  for (const stage of crossed) {
    const oceanCutoff = stage === 25 ? 0.14 : stage === 50 ? 0.18 : 0.21;
    const greenCutoff = stage === 25 ? 0.3 : stage === 50 ? 0.44 : stage === 75 ? 0.56 : 0.6;
    const targetFert = stage === 25 ? 0.45 : stage === 50 ? 0.65 : stage === 75 ? 0.8 : 0.88;

    for (const tile of body.tiles) {
      const isProtected = protectedTiles.has(tile.id) || tile.resource === 'xeno_relic' || tile.landmark === 'ancient_ruin';
      if (!isProtected && tile.elevation < oceanCutoff) {
        tile.isWater = true;
        tile.biome = 'ocean';
        tile.fertility = 0;
        tile.moisture = 1;
        tile.temperature = Math.round(tile.temperature * 0.5 + 16 * 0.5);
        continue;
      }

      if (tile.elevation >= 0.6) {
        // High peaks stay mountain / snow
        tile.isWater = false;
        if (stage >= 75 && tile.biome === 'volcanic') {
          tile.biome = 'mountain';
        }
        continue;
      }

      if (tile.elevation < greenCutoff || isProtected) {
        tile.isWater = false;
        const makeForest = stage >= 75 && (tile.elevation >= 0.33 || tile.id % 2 === 0);
        tile.biome = makeForest ? 'forest' : 'grassland';
        tile.moisture = Math.max(tile.moisture, stage >= 75 ? 0.65 : 0.48);
        tile.temperature = Math.round(tile.temperature * 0.4 + 18 * 0.6);
        tile.fertility = Math.max(tile.fertility, computeFertility(tile.biome, tile.moisture, tile.temperature), targetFert);
      }
    }

    if (stage >= 50) {
      body.hasOcean = true;
      body.hasAtmosphere = true;
    }
    if (stage >= 75) {
      body.hasClouds = true;
    }
    if (stage >= 100) {
      body.terraformed = true;
      body.hasOcean = true;
      body.hasAtmosphere = true;
      body.hasClouds = true;
    }
  }

  if (state.activeBodyId === body.id) {
    state.allTilesDirty = true;
  }
  return true;
}

/**
 * Advances `body.terraformProgress` on discovered exoplanets that host a colony with a
 * `'terraform_station'` building OR consume `terraform_seed`, doubled when `terraform_mirror` is complete.
 */
export function stepTerraformingYearly(
  state: WorldState,
  rng: SeededRng,
  hooks: TerraformHooks,
): void {
  const mirrorMult = isMegaprojectCompleted(state, 'terraform_mirror') ? 2 : 1;
  const civById = new Map(state.civilizations.map((c) => [c.id, c]));

  for (const body of state.celestialBodies) {
    if (!body.discovered || !isTerraformableExoplanet(body)) continue;
    const prev = body.terraformProgress ?? 0;
    if (prev >= 100) {
      body.terraformed = true;
      continue;
    }

    const colonies = state.colonies.filter((c) => c.bodyId === body.id && c.population > 0);
    if (colonies.length === 0) continue;

    let totalGain = 0;
    let leadCivId: number | undefined;
    for (const colony of colonies) {
      const civ = civById.get(colony.civId);
      if (!civ) continue;
      const hasStation = colony.buildings.includes('terraform_station');
      const hasSeed = getGood(colony.goods, 'terraform_seed') >= 1;
      if (!hasStation && !hasSeed) continue;

      if (hasSeed) {
        addGood(colony.goods, 'terraform_seed', -1);
      }
      const ecoMult = 1 + Math.max(-0.2, civ.culture.ecology / 200);
      const masteryMult = 0.85 + (civ.mastery.terraform_craft ?? 0) / 200;
      const seedBonus = hasSeed && hasStation ? 1.25 : 1;
      const gain = rng.range(6, 12) * ecoMult * masteryMult * seedBonus * mirrorMult;
      totalGain += gain;
      leadCivId = civ.id;

      const cap = getMasteryCapForEpoch(civ.epoch);
      civ.mastery.terraform_craft = Math.min(cap, Number(((civ.mastery.terraform_craft ?? 0) + 1.2).toFixed(2)));
    }

    if (totalGain <= 0) continue;
    const next = Math.min(100, Number((prev + totalGain).toFixed(1)));
    body.terraformProgress = next;
    applyTerraformingBiomes(state, body, prev, next);

    if (prev < 100 && next >= 100) {
      body.terraformed = true;
      const msg = `🌍 Terraforming vollendet: ${body.name} ist zu einer lebenden grünen Welt erblüht! (+25 ⚡)`;
      pushLocalMemory(state.chronicle, { year: state.year, icon: '🌍', text: msg });
      hooks.onTicker('🌍', msg, null, leadCivId !== undefined ? { civId: leadCivId } : undefined);
      hooks.onWorldPoints(25);
      hooks.onSoundCue('milestone');
    }
  }
}
