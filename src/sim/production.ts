import { gainCardDiscovery } from './cards';
import { getSettlementBuildingCap, getSettlementSpaceUsage } from './citySpace';
import { BUILDING_SPACE_COST, MAX_EPOCH } from './data/catalog';
import {
  GOOD_BY_ID,
  GOOD_CATALOG,
  MASTERY_BY_ID,
  PRODUCTION_RECIPES,
  addGood,
  getFoodVarietyCount,
  getGood,
  getMasteryCapForEpoch,
  getMasteryEfficiency,
  getTotalFood,
  meetsRecipeRequirements,
} from './data/economyCatalog';
import { getDecreeModifiersForCiv } from './decrees';
import { getStarArchiveResearchMult } from './megaprojects';
import { SeededRng } from './rng';
import { isTerraformableExoplanet } from './terraform';
import {
  BuildingType,
  Citizen,
  Civilization,
  GoodId,
  MasteryDomainId,
  MemoryEntry,
  Settlement,
  Tile,
  WorldState,
} from './types';

function pushMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 40): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

export interface ProductionHooks {
  onTicker: (
    icon: string,
    text: string,
    tile: Tile | null,
    extra?: { civId?: number; settlementId?: number; tileId?: number },
  ) => void;
  onWorldPoints: (delta: number) => void;
  onSoundCue: (cue: 'milestone' | 'gift') => void;
}

/** Keeps the legacy 5-field `settlement.stockpile` synchronized with the full 38-good `settlement.goods`. */
export function syncLegacyStockpile(settlement: Settlement): void {
  settlement.stockpile.food = Math.round(getTotalFood(settlement.goods));
  settlement.stockpile.wood = Math.round(getGood(settlement.goods, 'wood'));
  settlement.stockpile.stone = Math.round(getGood(settlement.goods, 'stone'));
  settlement.stockpile.metal = Math.round(
    getGood(settlement.goods, 'metal') +
      getGood(settlement.goods, 'copper') +
      getGood(settlement.goods, 'steel') +
      getGood(settlement.goods, 'starmetal'),
  );
}

/**
 * Trains a civilization's mastery domain through real usage ("Learning by Doing").
 * Announces major tier unlocks (25/30%, 55/60%, 85%) in the chronicle & ticker!
 */
export function advanceMastery(
  state: WorldState,
  civ: Civilization,
  domain: MasteryDomainId,
  baseGain: number,
  tile: Tile | null,
  hooks?: ProductionHooks,
): number {
  const dMod = getDecreeModifiersForCiv(state.activeDecrees, civ.id);
  const intFactor = 0.7 + (civ.intelligence / 100) * 0.7;
  // Asymptotic curve: ~1 generation to 30%, multiple epochs to 85%; capped by the civ's epoch ceiling
  const current = civ.mastery[domain] ?? 0;
  const cap = getMasteryCapForEpoch(civ.epoch);
  if (current >= cap) return current;
  const curveMult = current < 25 ? 0.85 : current < 60 ? 0.55 : 0.32;
  const archiveMult = getStarArchiveResearchMult(state, civ.id);
  const legacyMult = state.activeLegacy === 'legacy_mind' ? 1.15 : 1;
  const gain = Math.max(0.01, baseGain * intFactor * dMod.researchMult * dMod.masteryXpMult * archiveMult * legacyMult * curveMult);
  const next = Math.min(cap, Number((current + gain).toFixed(2)));
  civ.mastery[domain] = next;

  const meta = MASTERY_BY_ID.get(domain);
  if (meta && hooks) {
    for (let i = 1; i < meta.tiers.length; i++) {
      const tier = meta.tiers[i];
      if (current < tier.threshold && next >= tier.threshold) {
        const msg = `${meta.icon} Meisterschaft! ${civ.name} schaltet „${tier.label}“ (${tier.unlockDesc}) frei!`;
        pushMemory(state.chronicle, { year: state.year, icon: meta.icon, text: msg }, 50);
        hooks.onTicker(meta.icon, msg, tile, { civId: civ.id, tileId: tile?.id });
        hooks.onWorldPoints(3);
        hooks.onSoundCue('milestone');
      }
    }
  }
  return next;
}

/** Spaceport rule (fixes the old Epoch 5 → 6 deadlock): buildable from Epoch 5 once H₂ & chip masteries are met. */
export function canBuildSpaceport(civ: Civilization): boolean {
  return civ.epoch >= 6 || (civ.epoch >= 5 && civ.mastery.water_craft >= 85 && civ.mastery.optics_craft >= 78);
}

/** Evaluates concrete material & mastery prerequisites before a civilization can enter the next Epoch! */
/** The next building a settlement wants to construct (ignores Bauplatz — callers check space). */
export function pickNextBuilding(
  settlement: Settlement,
  pop: number,
  civ: Civilization,
): { type: BuildingType; label: string; wood: number; stone: number; workSeconds: number } | null {
  if (settlement.buildings.length >= getSettlementBuildingCap(settlement)) return null;
  const epoch = civ.epoch;

  if (settlement.housingCapacity < pop + 1) {
    if (epoch >= 6) return { type: 'dome', label: 'Zukunfts-Kuppel', wood: 26, stone: 26, workSeconds: 42 };
    if (epoch >= 5) return { type: 'skyscraper', label: 'Hochhaus', wood: 28, stone: 24, workSeconds: 38 };
    if (epoch >= 3) return { type: 'stone_house', label: 'Steinhaus', wood: 20, stone: 18, workSeconds: 30 };
    return { type: 'hut', label: 'Wohnhütte', wood: 24, stone: 0, workSeconds: 24 };
  }

  if (canBuildSpaceport(civ) && !settlement.buildings.includes('spaceport')) {
    return { type: 'spaceport', label: 'Raumhafen', wood: 34, stone: 32, workSeconds: 56 };
  }
  if (epoch >= 5 && !settlement.buildings.includes('solar_park')) {
    return { type: 'solar_park', label: 'Solarpark', wood: 26, stone: 22, workSeconds: 42 };
  }
  if (epoch >= 4 && !settlement.buildings.includes('factory')) {
    return { type: 'factory', label: 'Fabrik', wood: 30, stone: 24, workSeconds: 44 };
  }
  if (epoch >= 3 && !settlement.buildings.includes('temple')) {
    return { type: 'temple', label: 'Tempel', wood: 26, stone: 20, workSeconds: 40 };
  }
  const farmCount = settlement.buildings.filter((b) => b === 'farm').length;
  const pastureCount = settlement.buildings.filter((b) => b === 'pasture').length;
  const apiaryCount = settlement.buildings.filter((b) => b === 'apiary').length;
  const forestryCount = settlement.buildings.filter((b) => b === 'forestry').length;
  const hasLivestock = civ.domesticatedSpecies.some((s) => s === 'cattle' || s === 'sheep' || s === 'horses');
  const hasBees = civ.domesticatedSpecies.includes('bees');

  if (farmCount === 0) {
    return { type: 'farm', label: 'Kornfeld', wood: 22, stone: 0, workSeconds: 26 };
  }
  if (!settlement.buildings.includes('lumber_camp')) {
    return { type: 'lumber_camp', label: 'Holzlager', wood: 24, stone: 0, workSeconds: 28 };
  }
  if (!settlement.buildings.includes('granary') && pop >= 13) {
    return { type: 'granary', label: 'Vorratskammer', wood: 30, stone: 12, workSeconds: 34 };
  }
  if (!settlement.buildings.includes('library') && pop >= 15) {
    return { type: 'library', label: 'Wissenshalle', wood: 30, stone: 16, workSeconds: 38 };
  }
  if (!settlement.buildings.includes('workshop') && pop >= 17) {
    return { type: 'workshop', label: 'Werkstatt', wood: 32, stone: 18, workSeconds: 38 };
  }
  if (hasLivestock && pastureCount === 0 && civ.mastery.husbandry_craft >= 12) {
    return { type: 'pasture', label: 'Viehzucht-Gehege', wood: 22, stone: 4, workSeconds: 28 };
  }
  if (apiaryCount === 0 && hasBees && civ.mastery.husbandry_craft >= 10) {
    return { type: 'apiary', label: 'Imkerei', wood: 18, stone: 0, workSeconds: 24 };
  }
  if (forestryCount === 0 && civ.mastery.wood_craft >= 15) {
    return { type: 'forestry', label: 'Baumschule', wood: 20, stone: 4, workSeconds: 28 };
  }

  // Dynamic sustainable production caps for growing & large cities
  const farmCap = Math.min(5, Math.max(1, Math.floor(pop / 24) + 1));
  const pastureCap = Math.min(5, Math.max(1, Math.floor(pop / 22) + 1));
  const apiaryCap = Math.min(3, Math.max(1, Math.floor(pop / 35) + 1));
  const forestryCap = Math.min(4, Math.max(1, Math.floor(pop / 30) + 1));

  const expansionCandidates: {
    count: number;
    plan: { type: BuildingType; label: string; wood: number; stone: number; workSeconds: number };
  }[] = [];
  if (farmCount < farmCap) {
    expansionCandidates.push({
      count: farmCount,
      plan: { type: 'farm', label: 'Kornfeld', wood: 22, stone: 0, workSeconds: 26 },
    });
  }
  if (hasLivestock && pastureCount < pastureCap && civ.mastery.husbandry_craft >= 30) {
    expansionCandidates.push({
      count: pastureCount,
      plan: { type: 'pasture', label: 'Viehzucht-Gehege', wood: 22, stone: 4, workSeconds: 28 },
    });
  }
  if (forestryCount < forestryCap && civ.mastery.wood_craft >= 15) {
    expansionCandidates.push({
      count: forestryCount,
      plan: { type: 'forestry', label: 'Baumschule', wood: 20, stone: 4, workSeconds: 28 },
    });
  }
  if (hasBees && apiaryCount < apiaryCap && civ.mastery.husbandry_craft >= 10) {
    expansionCandidates.push({
      count: apiaryCount,
      plan: { type: 'apiary', label: 'Imkerei', wood: 18, stone: 0, workSeconds: 24 },
    });
  }
  if (expansionCandidates.length > 0) {
    expansionCandidates.sort((a, b) => a.count - b.count);
    return expansionCandidates[0].plan;
  }
  if (epoch >= 4 && settlement.buildings.filter((b) => b === 'factory').length < 2 && getGood(settlement.goods, 'wood') >= 38) {
    return { type: 'factory', label: 'Fabrik', wood: 32, stone: 24, workSeconds: 46 };
  }
  if (epoch >= 5 && settlement.buildings.filter((b) => b === 'solar_park').length < 2 && getGood(settlement.goods, 'wood') >= 34) {
    return { type: 'solar_park', label: 'Solarpark', wood: 28, stone: 20, workSeconds: 44 };
  }
  if (getGood(settlement.goods, 'wood') >= 42) {
    return epoch >= 3
      ? { type: 'stone_house', label: 'Steinhaus', wood: 24, stone: 16, workSeconds: 32 }
      : { type: 'hut', label: 'Wohnhütte', wood: 28, stone: 6, workSeconds: 28 };
  }
  return null;
}

export function evaluateEpochBlockers(state: WorldState, civ: Civilization): string[] {
  if (civ.epoch >= MAX_EPOCH) return [];
  const settlements = state.settlements.filter((s) => s.civId === civ.id);
  const buildings = settlements.flatMap((s) => s.buildings);
  const blockers: string[] = [];

  if (civ.epoch === 1) {
    if (civ.mastery.water_craft < 25 && !buildings.includes('farm')) {
      blockers.push('Wasser-Meisterschaft ≥ 25 % oder Kornfeld');
    }
    if (
      civ.mastery.salt_craft < 20 &&
      civ.mastery.ceramic_craft < 20 &&
      !buildings.includes('granary')
    ) {
      blockers.push('Salz/Keramik-Meisterschaft ≥ 20 % oder Vorratskammer');
    }
  } else if (civ.epoch === 2) {
    if (civ.mastery.stone_craft < 28 && civ.mastery.ceramic_craft < 35) {
      blockers.push('Steinmetz ≥ 28 % oder Keramik ≥ 35 %');
    }
    if (civ.mastery.metal_craft < 25) {
      blockers.push('Metallurgie ≥ 25 % (Bronze)');
    }
    if (!buildings.includes('library')) {
      blockers.push('Wissenshalle bauen');
    }
  } else if (civ.epoch === 3) {
    if (civ.mastery.metal_craft < 52) {
      blockers.push('Metallurgie ≥ 52 % (Eisen/Stahl)');
    }
    if (civ.mastery.energy_craft < 32 && civ.mastery.wood_craft < 55) {
      blockers.push('Energie ≥ 32 % oder Holz/Holzkohle ≥ 55 %');
    }
    if (!buildings.includes('workshop')) {
      blockers.push('Werkstatt bauen');
    }
  } else if (civ.epoch === 4) {
    if (civ.mastery.optics_craft < 50) {
      blockers.push('Quarz/Glas/Linsen ≥ 50 %');
    }
    if (civ.mastery.energy_craft < 55) {
      blockers.push('Energie & Stromnetze ≥ 55 %');
    }
    if (!buildings.includes('factory') && !buildings.includes('solar_park')) {
      blockers.push('Fabrik oder Solarpark bauen');
    }
  } else if (civ.epoch === 5) {
    if (civ.mastery.water_craft < 85) {
      blockers.push('Wasser-Meisterschaft ≥ 85 % (Wasserstoff!)');
    }
    if (civ.mastery.optics_craft < 78) {
      blockers.push('Quarz/Silizium-Chips ≥ 78 %');
    }
    if (!buildings.includes('spaceport')) {
      blockers.push(canBuildSpaceport(civ) ? 'Raumhafen bauen' : 'Raumhafen bauen (ab Wasser ≥ 85 % & Chips ≥ 78 %)');
    }
  } else if (civ.epoch === 6) {
    const colonies = state.colonies.filter((c) => c.civId === civ.id);
    const he3 = colonies.reduce((sum, c) => sum + c.he3Harvested, 0);
    const ares = state.celestialBodies.find((b) => b.id === 'ares_exo');
    if (colonies.length === 0) {
      blockers.push('Mond-Kolonie gründen');
    }
    if (he3 < 10) {
      blockers.push(`Helium-3 auf dem Mond abbauen (${Math.floor(he3)}/10)`);
    }
    if (civ.mastery.astro_craft < 35) {
      blockers.push('Raumfahrt & Antrieb ≥ 35 %');
    }
    if (civ.mastery.colony_craft < 25) {
      blockers.push('Astro-Kolonisation ≥ 25 %');
    }
    if (!ares?.discovered) {
      blockers.push('Ares-IV per Mond-Observatorium entdecken');
    }
  } else if (civ.epoch === 7) {
    // Phase 6B gate: Exoplaneten-Kolonie, Fusionsantrieb, Xeno-Fragment & Fusionszellen
    const colonies = state.colonies.filter((c) => c.civId === civ.id);
    const exoColony = colonies.some((c) => {
      const body = state.celestialBodies.find((b) => b.id === c.bodyId);
      return body !== undefined && body.kind !== 'home_planet' && body.kind !== 'moon';
    });
    const fragments = state.xenoSites.filter((x) => x.recoveredByCivIds.includes(civ.id)).length;
    const fusionCells =
      settlements.reduce((sum, st) => sum + getGood(st.goods, 'fusion_cell'), 0) +
      colonies.reduce((sum, c) => sum + getGood(c.goods, 'fusion_cell'), 0);
    if (!exoColony) {
      blockers.push('Exoplaneten-Kolonie gründen (Ares-IV, Pyros oder Kryos-II)');
    }
    if (civ.mastery.astro_craft < 55) {
      blockers.push('Raumfahrt & Antrieb ≥ 55 % (Fusionsantrieb)');
    }
    if (civ.mastery.xeno_craft < 25) {
      blockers.push('Xeno-Technologie ≥ 25 %');
    }
    if (fragments < 1) {
      blockers.push('Ein Alien-Tech-Fragment aus einer Xeno-Ruine bergen');
    }
    if (fusionCells < 2) {
      blockers.push(`Fusionszellen herstellen (${Math.floor(fusionCells)}/2)`);
    }
  } else if (civ.epoch === 8) {
    // Phase 6C gate: Sprung-Kern, Xeno-Technologie, Erstkontakt & interstellarer Handel / Nachbarsystem-Kolonie
    const colonies = state.colonies.filter((c) => c.civId === civ.id);
    const warpCores =
      settlements.reduce((sum, st) => sum + getGood(st.goods, 'warp_core'), 0) +
      colonies.reduce((sum, c) => sum + getGood(c.goods, 'warp_core'), 0);
    const launchedWarp = state.missions.some((m) => m.civId === civ.id && m.drive === 'warp');
    const contacted = state.alienPowers.some((a) => a.contactedByCivIds.includes(civ.id));
    const traded = state.xenoRelations.some((r) => r.civAId === civ.id && r.tradesCount > 0);
    const neighborColony = colonies.some((c) => state.starSystems.some((sys) => sys.distanceLy > 0 && sys.bodyIds.includes(c.bodyId)));
    if (warpCores < 1 && !launchedWarp) {
      blockers.push('Sprung-Kern schmieden oder interstellare Mission starten');
    }
    if (civ.mastery.xeno_craft < 55) {
      blockers.push('Xeno-Technologie ≥ 55 % (Reverse-Engineering)');
    }
    if (!contacted) {
      blockers.push('Erstkontakt mit einer Alien-Macht');
    }
    if (!traded && !neighborColony) {
      blockers.push('Interstellarer Handel oder Kolonie in einem Nachbarsystem (z. B. Xeno-Vael)');
    }
  } else {
    // Phase 6D: Epoch 9 → 10 Transcendence Gate
    const hasCompletedMegaproject = state.megaprojects.some((m) => m.completedYear !== null);
    const hasTerraformed50 = state.celestialBodies.some(
      (b) => isTerraformableExoplanet(b) && (b.terraformProgress ?? 0) >= 50,
    );
    const alliedAliens = state.xenoRelations.filter((r) => r.civAId === civ.id && r.status === 'alliance').length;
    const hasSecondaryMilestone = hasTerraformed50 || (civ.mastery.xeno_craft ?? 0) >= 75 || alliedAliens >= 2;
    if (!hasCompletedMegaproject) {
      blockers.push('Mindestens 1 Megaprojekt vollenden');
    }
    if (!hasSecondaryMilestone) {
      blockers.push('Exoplanet ≥ 50 % terraformen, Xeno-Tech ≥ 75 % oder ≥ 2 Alien-Bündnisse');
    }
    if ((civ.mastery.astro_craft ?? 0) < 75) {
      blockers.push('Raumfahrt & Antrieb ≥ 75 %');
    }
  }
  return blockers;
}

/**
 * Runs yearly spoilage (mitigated by Salt & Pottery!), evaporative cooling, winter fuel heating,
 * autonomous settlement refining recipes (with negative 0-24% early efficiency!), and shortage warnings!
 * Returns extra net fuel CO2 emitted (+) or absorbed (-) per civId.
 */
export function stepSettlementProductionYearly(
  state: WorldState,
  rng: SeededRng,
  hooks: ProductionHooks,
): Map<number, number> {
  const fuelCo2ByCiv = new Map<number, number>();
  const civById = new Map(state.civilizations.map((c) => [c.id, c]));

  for (const st of state.settlements) {
    const civ = civById.get(st.civId);
    if (!civ) continue;
    const tile = state.tiles[st.tileId];
    const locals = state.citizens.filter((c) => c.settlementId === st.id);
    const pop = Math.max(1, locals.length);
    const dMod = getDecreeModifiersForCiv(state.activeDecrees, civ.id);
    let stCo2 = 0;

    // 1. Solar Parks & Domes generate clean electricity directly (enables Hydrogen Electrolysis!)
    const solarCount = st.buildings.filter((b) => b === 'solar_park').length;
    const domeCount = st.buildings.filter((b) => b === 'dome').length;
    if (solarCount > 0 || domeCount > 0) {
      addGood(st.goods, 'electricity', Math.round((solarCount * 5 + domeCount * 3) * dMod.cleanEnergyMult));
      advanceMastery(state, civ, 'energy_craft', 0.3, tile, hooks);
    }

    // 1b. Sustainable animal breeding, beekeeping & forestry nursery (never deplete map tiles!)
    const epochScale = Math.min(3.8, 1 + Math.max(0, civ.epoch - 1) * 0.35);
    const toolScale = getGood(st.goods, 'tools') >= 1 || getGood(st.goods, 'steel') >= 1 ? 1.25 : 1.0;
    const herderCount = locals.filter((c) => c.role === 'herder').length;
    const farmerCount = locals.filter((c) => c.role === 'farmer').length;
    const lumberCount = locals.filter((c) => c.role === 'lumberjack').length;
    const gathererCount = locals.filter((c) => c.role === 'gatherer').length;

    const extraShortages: string[] = [];
    const pastureCount = st.buildings.filter((b) => b === 'pasture').length;
    if (pastureCount > 0) {
      const husbandry = civ.mastery.husbandry_craft;
      const eff = getMasteryEfficiency(husbandry) * (husbandry >= 85 ? 1.4 : 1);
      const workerScale = 1 + Math.min(3.5, herderCount * 0.35);
      const scaleMult = workerScale * epochScale * toolScale;
      const waterCost = Math.min(8, Math.max(2, Math.round(2 * Math.sqrt(scaleMult))));
      const fodderCost = Math.min(4, Math.max(1, Math.round(Math.sqrt(scaleMult))));
      const species = civ.domesticatedSpecies;
      for (let i = 0; i < pastureCount; i++) {
        const hasWater = getGood(st.goods, 'water') >= waterCost && state.activeDroughtYears === 0;
        if (hasWater) {
          addGood(st.goods, 'water', -waterCost);
        } else if (!extraShortages.includes('💧 Viehzucht braucht Wasser!')) {
          extraShortages.push('💧 Viehzucht braucht Wasser!');
        }
        const availFood = getGood(st.goods, 'food');
        if (availFood >= 1) {
          addGood(st.goods, 'food', -Math.min(Math.floor(availFood), fodderCost));
        }
        const mult = eff * (hasWater ? 1 : 0.35) * dMod.breedingYieldMult * scaleMult;
        const out = (good: GoodId, base: number) => addGood(st.goods, good, Math.max(1, Math.round(base * mult)));
        const hasCattle = species.includes('cattle');
        const hasSheep = species.includes('sheep');
        const hasHorses = species.includes('horses');
        if (hasCattle) {
          out('milk', 3);
          out('leather', 2);
          out('dung', 2);
          out('meat', 2);
        }
        if (hasSheep) {
          out('wool', 3);
          out('milk', 2);
          out('meat', 1);
        }
        if (hasHorses) {
          out('leather', 1);
          out('dung', 2);
        }
        if (!hasCattle && !hasSheep && !hasHorses) {
          out('milk', 2);
          out('wool', 2);
        }
        advanceMastery(state, civ, 'husbandry_craft', 0.55, tile, hooks);
        gainCardDiscovery(state, civ, 1.5);
      }
    }

    const apiaryCount = st.buildings.filter((b) => b === 'apiary').length;
    if (apiaryCount > 0) {
      const apiaryScale = 1 + Math.min(2.5, (herderCount + gathererCount) * 0.2);
      const apiaryMult = apiaryScale * (1 + Math.max(0, civ.epoch - 1) * 0.25) * dMod.breedingYieldMult;
      for (let i = 0; i < apiaryCount; i++) {
        addGood(st.goods, 'honey', Math.max(1, Math.round(rng.int(2, 4) * apiaryMult)));
        addGood(st.goods, 'wax', Math.max(1, Math.round(rng.int(2, 3) * apiaryMult)));
        advanceMastery(state, civ, 'husbandry_craft', 0.45, tile, hooks);
      }
    }

    const forestryCount = st.buildings.filter((b) => b === 'forestry').length;
    if (forestryCount > 0) {
      const forestryScale = 1 + Math.min(3.0, lumberCount * 0.35);
      const forestryWaterCost = Math.min(6, Math.max(2, Math.round(2 * Math.sqrt(forestryScale))));
      const forestryMult = getMasteryEfficiency(civ.mastery.wood_craft) * forestryScale * epochScale * toolScale;
      for (let i = 0; i < forestryCount; i++) {
        if (getGood(st.goods, 'water') < forestryWaterCost) continue;
        addGood(st.goods, 'water', -forestryWaterCost);
        addGood(st.goods, 'wood', Math.max(2, Math.round(4 * forestryMult)));
        advanceMastery(state, civ, 'wood_craft', 0.55, tile, hooks);
        if (rng.chance(0.28)) {
          const candidates = tile.neighbors
            .map((id) => state.tiles[id])
            .filter(
              (t) =>
                !t.isWater &&
                t.resource === 'none' &&
                t.settlementId === null &&
                t.landmark === 'none' &&
                t.fertility > 0.28 &&
                (t.ownerCivId === null || t.ownerCivId === civ.id),
            );
          if (candidates.length > 0) {
            const t = rng.pick(candidates);
            t.resource = 'forest';
            t.resourceAmount = 36;
            t.biome = 'forest';
            t.ownerCivId = civ.id;
            state.dirtyTiles.add(t.id);
          }
        }
      }
    }

    // 2. Active Farms with Water Irrigation (water_craft >= 30%) & Animal Dung yield grain/food!
    const farmCount = st.buildings.filter((b) => b === 'farm').length;
    if (farmCount > 0) {
      const farmerScale = 1 + Math.min(3.5, farmerCount * 0.35);
      const farmWaterCost = Math.min(6, Math.max(2, Math.round(2 * Math.sqrt(farmerScale * epochScale))));
      const hasIrrigation = civ.mastery.water_craft >= 30 && getGood(st.goods, 'water') >= farmWaterCost;
      const hasDung = getGood(st.goods, 'dung') >= 1;
      const droughtMult = state.activeDroughtYears > 0 ? 0.45 : 1.0;
      const irrMult = hasIrrigation ? 1.55 : 0.85;
      const dungMult = hasDung ? 1.28 : 1.0;
      if (hasIrrigation) {
        addGood(st.goods, 'water', -farmWaterCost);
        advanceMastery(state, civ, 'water_craft', 0.4, tile, hooks);
      }
      if (hasDung) {
        addGood(st.goods, 'dung', -1);
      }
      const foodEff = getMasteryEfficiency(civ.mastery.food_craft);
      const pollinationMult = apiaryCount > 0 ? 1.22 : 1.0;
      const harvest = Math.max(
        1,
        Math.round(
          farmCount *
            5 *
            (0.55 + tile.fertility * 0.65) *
            irrMult *
            dungMult *
            foodEff *
            droughtMult *
            pollinationMult *
            farmerScale *
            epochScale *
            toolScale,
        ),
      );
      addGood(st.goods, 'food', harvest);
      advanceMastery(state, civ, 'food_craft', 0.33, tile, hooks);
    }

    // 3. Evaporative Water Cooling (water_craft >= 60%) for hot tiles / heat waves!
    const effectiveTemp = tile.temperature + state.globalTempDelta;
    if (
      civ.mastery.water_craft >= 60 &&
      (effectiveTemp >= 23 || state.activeDroughtYears > 0) &&
      getGood(st.goods, 'water') >= 3
    ) {
      addGood(st.goods, 'water', -3);
      st.coolingActive = true;
      advanceMastery(state, civ, 'water_craft', 0.45, tile, hooks);
    } else {
      st.coolingActive = false;
    }

    // 4. Autonomous Refining Recipes (up to 4 recipes per settlement per year, scaled by artisans & workshops!)
    const artisanCount = locals.filter((c) => c.role === 'artisan' || c.role === 'healer').length;
    const workshopBonus = st.buildings.filter((b) => b === 'workshop' || b === 'factory').length;
    const maxRecipes =
      Math.min(6, 2 + Math.floor(artisanCount / 2) + workshopBonus) * (dMod.workSpeedMult > 1.1 ? 1.25 : 1) * dMod.industryMult;
    let executed = 0;

    // Prioritize recipes whose outputs are low or critical (Salt preservation, Clothing, Pottery, Tools, Hydrogen!)
    const candidateRecipes = PRODUCTION_RECIPES.filter((r) => {
      if (!meetsRecipeRequirements(civ, r)) return false;
      for (const [goodKey, req] of Object.entries(r.inputs)) {
        if (getGood(st.goods, goodKey as GoodId) < (req ?? 0)) return false;
      }
      // Don't hoard endless surplus of non-food crafts if already well stocked
      const curOut = getGood(st.goods, r.outputGood);
      if (curOut >= pop * 2.4 && r.outputGood !== 'salted_food' && r.outputGood !== 'hydrogen') return false;
      return true;
    });

    // Sort by urgency (preservation, clothing, pottery, medicine, hydrogen, tools first!)
    candidateRecipes.sort((a, b) => {
      const score = (g: GoodId) => {
        const have = getGood(st.goods, g);
        const urgent =
          g === 'salted_food' || g === 'cheese' || g === 'clothing' || g === 'pottery' || g === 'medicine' || g === 'hydrogen' ||
          g === 'rocket_fuel' || g === 'life_support'
            ? 25
            : g === 'tools' || g === 'charcoal' || g === 'steel' || g === 'electricity'
              ? 16
              : 8;
        return urgent - have * 0.5;
      };
      return score(b.outputGood) - score(a.outputGood);
    });

    for (const recipe of candidateRecipes) {
      if (executed >= maxRecipes) break;
      // Re-verify inputs still available after prior recipe in same year
      let canRun = true;
      for (const [goodKey, req] of Object.entries(recipe.inputs)) {
        if (getGood(st.goods, goodKey as GoodId) < (req ?? 0)) {
          canRun = false;
          break;
        }
      }
      if (!canRun) continue;

      // Consume inputs
      let totalInputUnits = 0;
      for (const [goodKey, req] of Object.entries(recipe.inputs)) {
        const amt = req ?? 0;
        addGood(st.goods, goodKey as GoodId, -amt);
        totalInputUnits += amt;
      }

      const skill = civ.mastery[recipe.domain];
      const eff = getMasteryEfficiency(skill);
      // Salt electrolytes (salt_craft >= 85%) boost Hydrogen output by +30%!
      const saltElectroBoost =
        recipe.id === 'electrolyze_hydrogen' && civ.mastery.salt_craft >= 85 && getGood(st.goods, 'salt') >= 1
          ? 1.3
          : 1.0;
      if (saltElectroBoost > 1) addGood(st.goods, 'salt', -1);
      const cleanBoost = recipe.outputGood === 'hydrogen' ? dMod.cleanEnergyMult : 1;

      // Early 0..24% skill has real chance of NEGATIVE / LOSSY yield (even 0 or 1 unit from 4 inputs!)
      const jitter = rng.range(0.82, 1.16);
      let produced = Math.floor(recipe.baseOutput * eff * saltElectroBoost * cleanBoost * jitter);
      // Meistergilden: fewer lossy early attempts
      if (skill < 15 && rng.chance(0.32 / dMod.masteryXpMult)) {
        produced = Math.max(0, produced - 1);
      }

      if (produced > 0) {
        addGood(st.goods, recipe.outputGood, produced);
        if (recipe.bonusGood) {
          addGood(st.goods, recipe.bonusGood.good, recipe.bonusGood.amount);
        }
      }

      // Track & narrate lossy early learning attempts!
      const wasLossyFailure = skill < 25 && (produced === 0 || produced < Math.ceil(totalInputUnits * 0.45));
      if (wasLossyFailure) {
        civ.failedProductions += 1;
        const domainMeta = MASTERY_BY_ID.get(recipe.domain);
        const learner = locals.find((c) => c.role === 'artisan' || c.role === 'scholar') ?? locals[0];
        if (learner && domainMeta) {
          learner.thought = domainMeta.failureThought;
        }
        if (domainMeta && (civ.failedProductions <= 3 || rng.chance(0.18))) {
          hooks.onTicker(
            '🔧',
            `${civ.name} übt „${recipe.label}“ (${Math.round(skill)} %): verlustreicher Versuch (${produced} Ertrag) — aber das Volk lernt daraus!`,
            tile,
            { civId: civ.id, settlementId: st.id, tileId: tile.id },
          );
        }
      }

      if (recipe.co2Delta) {
        stCo2 += recipe.co2Delta;
      }

      // Learning-by-Doing ALWAYS advances mastery (even on lossy failure!)
      advanceMastery(state, civ, recipe.domain, recipe.skillGain, tile, hooks);
      executed++;
    }
    // Yearly crafting & refining also fuels the civilization's card discovery
    gainCardDiscovery(state, civ, executed * 1.2);

    // 5. Heating & Lighting Fuel Consumption (heavier in cold biomes!)
    const coldNeed = tile.temperature < 6 ? 3 : tile.temperature < 14 ? 2 : 1;
    const fuelOrder: GoodId[] = ['hydrogen', 'biofuel', 'electricity', 'charcoal', 'wood', 'coal', 'oil'];
    let fuelLeft = coldNeed;
    for (const fId of fuelOrder) {
      if (fuelLeft <= 0) break;
      const avail = getGood(st.goods, fId);
      if (avail > 0) {
        const used = Math.min(avail, fuelLeft);
        addGood(st.goods, fId, -used);
        fuelLeft -= used;
        const meta = GOOD_BY_ID.get(fId);
        if (meta?.co2PerUnit) stCo2 += used * meta.co2PerUnit;
      }
    }

    // Consume a bit of lighting fuel (wax / lamp_oil / electricity / hydrogen)
    for (const lightId of ['electricity', 'hydrogen', 'wax', 'lamp_oil'] as GoodId[]) {
      if (getGood(st.goods, lightId) >= 1) {
        addGood(st.goods, lightId, -1);
        advanceMastery(state, civ, 'energy_craft', 0.2, tile, hooks);
        break;
      }
    }

    // 6. Yearly Food Spoilage (raw food spoils fast; Pottery, Granary & Salt-preserved goods protect!)
    const hasPottery = getGood(st.goods, 'pottery') >= Math.max(2, pop * 0.25);
    const hasGranary = st.buildings.includes('granary');
    const storageProt = (hasPottery ? 0.65 : 1.0) * (hasGranary ? 0.72 : 1.0);
    let spoiledTotal = 0;
    for (const meta of GOOD_CATALOG) {
      if (meta.spoilRate <= 0) continue;
      const qty = getGood(st.goods, meta.id);
      if (qty <= 0) continue;
      // Preserved foods (cheese, salted_food) keep their low spoil rate; raw foods depend heavily on pottery/granary
      const effectiveRate = (meta.isPreservedFood ? meta.spoilRate : meta.spoilRate * storageProt) * dMod.spoilageMult;
      const lost = Number((qty * effectiveRate).toFixed(1));
      if (lost >= 0.5) {
        addGood(st.goods, meta.id, -lost);
        if (meta.isFood) spoiledTotal += lost;
      }
    }
    st.lastSpoiledFood = Math.round(spoiledTotal);

    // 7. Compute clear Shortage Warnings for UI & player card strategy!
    const shortages: string[] = [...extraShortages];
    if (getGood(st.goods, 'water') < pop * 0.6) shortages.push('💧 Trinkwasser knapp');
    if (getTotalFood(st.goods) < pop * 0.9) shortages.push('🍞 Nahrung knapp');
    if (st.lastSpoiledFood >= 4 && getGood(st.goods, 'salt') < 2) {
      shortages.push(`🧂 Salz fehlt (${st.lastSpoiledFood} Nahrung verdorben!)`);
    }
    if (
      (tile.temperature < 10 || state.seasonNorth === 'winter') &&
      getGood(st.goods, 'clothing') + getGood(st.goods, 'fur') + getGood(st.goods, 'wool') < pop * 0.4
    ) {
      shortages.push('🧥 Winterkleidung / Fell knapp');
    }
    if (getGood(st.goods, 'wood') + getGood(st.goods, 'charcoal') + getGood(st.goods, 'coal') < 4) {
      shortages.push('🪵 Brennholz / Kraftstoff knapp');
    }
    if (state.activePlagueYears > 0 && getGood(st.goods, 'medicine') < 2) {
      shortages.push('🌿 Heilmedizin für Seuche fehlt');
    }
    if (!st.construction) {
      const wanted = pickNextBuilding(st, locals.length, civ);
      if (wanted && getSettlementSpaceUsage(state, st).free < BUILDING_SPACE_COST[wanted.type]) {
        shortages.push('🏘️ Bauplatz voll — Nachbar-6-Eck (Stadt-Erweiterung) nötig!');
      }
    }
    st.shortages = shortages;

    syncLegacyStockpile(st);
    fuelCo2ByCiv.set(civ.id, (fuelCo2ByCiv.get(civ.id) ?? 0) + stCo2);
  }

  return fuelCo2ByCiv;
}

/**
 * Real physical scarcity-driven barter trade between two civilizations!
 * Finds a surplus good in A that B lacks, and a surplus good in B that A lacks,
 * transferring real stock without magically duplicating resources or rushing knowledge!
 */
export function executePhysicalBarterTrade(
  state: WorldState,
  civA: Civilization,
  capA: Settlement,
  civB: Civilization,
  capB: Settlement,
  rng: SeededRng,
  hooks: ProductionHooks,
): boolean {
  const tradableIds = GOOD_CATALOG.filter((g) => g.id !== 'electricity').map((g) => g.id);

  const findOffer = (exporter: Settlement, importer: Settlement): GoodId | null => {
    const scored: { id: GoodId; score: number }[] = [];
    for (const id of tradableIds) {
      const expHave = getGood(exporter.goods, id);
      const impHave = getGood(importer.goods, id);
      if (expHave >= 8 && impHave < expHave * 0.45 && impHave < 14) {
        const val = GOOD_BY_ID.get(id)?.tradeValue ?? 4;
        const needWeight = impHave < 3 ? 2.2 : 1.2;
        scored.push({ id, score: (expHave - impHave) * needWeight + val * 0.6 });
      }
    }
    if (scored.length === 0) return null;
    scored.sort((a, b) => b.score - a.score);
    return scored[rng.int(0, Math.min(2, scored.length - 1))].id;
  };

  const goodFromA = findOffer(capA, capB);
  const goodFromB = findOffer(capB, capA);
  if (!goodFromA || !goodFromB || goodFromA === goodFromB) return false;

  const metaA = GOOD_BY_ID.get(goodFromA)!;
  const metaB = GOOD_BY_ID.get(goodFromB)!;
  const maxSendA = Math.max(2, Math.min(8, Math.floor(getGood(capA.goods, goodFromA) * 0.3)));
  const maxSendB = Math.max(2, Math.min(8, Math.floor(getGood(capB.goods, goodFromB) * 0.3)));
  // Balance barter quantities loosely by tradeValue
  const qtyA = Math.max(1, Math.min(maxSendA, Math.round((maxSendB * metaB.tradeValue) / Math.max(1, metaA.tradeValue))));
  const qtyB = Math.max(1, Math.min(maxSendB, Math.round((qtyA * metaA.tradeValue) / Math.max(1, metaB.tradeValue))));

  addGood(capA.goods, goodFromA, -qtyA);
  addGood(capB.goods, goodFromA, qtyA);
  addGood(capB.goods, goodFromB, -qtyB);
  addGood(capA.goods, goodFromB, qtyB);

  syncLegacyStockpile(capA);
  syncLegacyStockpile(capB);

  capA.tradeLog.unshift({
    year: state.year,
    partnerCivId: civB.id,
    partnerName: civB.name,
    exportedGood: goodFromA,
    exportedAmount: qtyA,
    importedGood: goodFromB,
    importedAmount: qtyB,
  });
  if (capA.tradeLog.length > 8) capA.tradeLog.length = 8;

  capB.tradeLog.unshift({
    year: state.year,
    partnerCivId: civA.id,
    partnerName: civA.name,
    exportedGood: goodFromB,
    exportedAmount: qtyB,
    importedGood: goodFromA,
    importedAmount: qtyA,
  });
  if (capB.tradeLog.length > 8) capB.tradeLog.length = 8;

  const msg = `⚖️ Güter-Handel: ${civA.name} tauscht ${qtyA}× ${metaA.icon} ${metaA.label} gegen ${qtyB}× ${metaB.icon} ${metaB.label} mit ${civB.name}!`;
  pushMemory(state.chronicle, { year: state.year, icon: '⚖️', text: msg }, 50);
  hooks.onTicker('⚖️', msg, state.tiles[capA.tileId], { civId: civA.id, settlementId: capA.id });
  hooks.onWorldPoints(2);
  return true;
}

/**
 * Computes all 12 tiered citizen needs smoothly & returns the epoch-weighted happiness target!
 */
export function updateCitizenNeeds12(
  state: WorldState,
  citizen: Citizen,
  settlement: Settlement,
  civ: Civilization,
  popInSettlement: number,
  tile: Tile,
  dtSim: number,
  bonuses: {
    decreeHappy: number;
    artifactHappy: number;
    mythHappy: number;
    wonderHappy: number;
    monumentHappy: number;
    foodDrainMult: number;
    thirstDrainMult: number;
    healthBonus: number;
    plagueDamageMult: number;
    securityBonus: number;
  },
): void {
  const hasFlint = citizen.equipment.includes('flint');
  const hasHerbBook = citizen.equipment.includes('herbal_book');
  const g = settlement.goods;

  // 1. Thirst (Trinkwasser)
  const waterDrain = (tile.temperature > 24 || state.activeDroughtYears > 0 ? 1.8 : 1.2) * bonuses.thirstDrainMult * dtSim;
  citizen.needs.thirst = Math.max(0, citizen.needs.thirst - waterDrain);
  if (citizen.needs.thirst < 50 && getGood(g, 'water') >= 0.5) {
    addGood(g, 'water', -0.5);
    citizen.needs.thirst = Math.min(100, citizen.needs.thirst + 48);
  }

  // 2. Hunger & Diet Variety
  const foodDrain =
    (citizen.traits.includes('frugal') ? 1.15 : 1.6) *
    (hasFlint ? 0.85 : 1) *
    bonuses.foodDrainMult *
    dtSim;
  citizen.needs.food = Math.max(0, citizen.needs.food - foodDrain);
  const dietVariety = getFoodVarietyCount(g);

  // 3. Warmth & Clothing (critical in winter & cold biomes!)
  const isCold = tile.temperature < 8 || state.seasonNorth === 'winter';
  const warmClothStock = getGood(g, 'clothing') + getGood(g, 'fur') * 0.85 + getGood(g, 'wool') * 0.65 + getGood(g, 'leather') * 0.5;
  const fuelStock =
    getGood(g, 'wood') + getGood(g, 'charcoal') * 1.4 + getGood(g, 'coal') * 1.8 + getGood(g, 'biofuel') * 2 + getGood(g, 'hydrogen') * 2.5;
  const clothRatio = Math.min(1, warmClothStock / Math.max(2, popInSettlement * 0.45));
  const fuelRatio = Math.min(1, fuelStock / Math.max(3, popInSettlement * 0.4));
  const warmthTarget = isCold
    ? 22 + clothRatio * 48 + fuelRatio * 24 + (hasFlint ? 10 : 0)
    : 65 + clothRatio * 25 + (hasFlint ? 8 : 0);
  citizen.needs.warmth += (Math.min(100, warmthTarget) - citizen.needs.warmth) * Math.min(1, dtSim * 0.4);

  // 4. Shelter & Furnishings (housing + furniture/pottery/glass in higher epochs)
  const housingRatio = Math.min(1, settlement.housingCapacity / Math.max(1, popInSettlement));
  const furnishBonus =
    (getGood(g, 'furniture') >= 1 ? 10 : 0) +
    (getGood(g, 'pottery') >= 1 ? 7 : 0) +
    (getGood(g, 'glass') >= 1 ? 8 : 0);
  const shelterTarget = Math.min(100, housingRatio * 86 + furnishBonus);
  citizen.needs.shelter += (shelterTarget - citizen.needs.shelter) * Math.min(1, dtSim * 0.45);

  // 5. Lighting & Energy (Campfire -> Wax/Lamp Oil -> Electricity/Hydrogen)
  const lightStock =
    getGood(g, 'wax') + getGood(g, 'lamp_oil') + getGood(g, 'electricity') * 2 + getGood(g, 'hydrogen') * 2.5;
  const lightTarget =
    civ.epoch <= 1
      ? 55 + Math.min(45, lightStock * 6 + (hasFlint ? 18 : 0))
      : 30 + Math.min(70, lightStock * 7 + (settlement.buildings.includes('solar_park') ? 25 : 0));
  citizen.needs.lighting += (Math.min(100, lightTarget) - citizen.needs.lighting) * Math.min(1, dtSim * 0.35);

  // 6. Rest / Energy & Climate Cooling Comfort
  const heatStress =
    tile.temperature + state.globalTempDelta > 26 && !settlement.coolingActive ? 0.55 : 0;
  citizen.needs.energy = Math.max(0, citizen.needs.energy - (1.05 + heatStress) * dtSim);

  // 7. Health & Hygiene (Water, Medicine, Soap, Herbs, Pollution)
  const hasMedicine = getGood(g, 'medicine') >= 1 || getGood(g, 'herbs') >= 2;
  const hasSoap = getGood(g, 'soap') >= 1;
  const stormPenalty = state.activeStormYears > 0 ? 8 : 0;
  const healthTarget =
    (citizen.needs.food > 22 && citizen.needs.thirst > 22 ? 70 : 38) +
    Math.min(12, dietVariety * 3) +
    (hasMedicine ? 12 : 0) +
    (hasSoap ? 8 : 0) +
    (hasHerbBook ? 8 : 0) +
    (citizen.traits.includes('resilient') ? 8 : 0) +
    (settlement.coolingActive ? 6 : 0) +
    bonuses.healthBonus -
    (citizen.needs.warmth < 35 ? 14 : 0) -
    stormPenalty -
    tile.pollution * 25;
  // Acute lethal conditions: total dehydration/starvation or severe freezing drain health to 0 (real mortality!)
  let acuteDrain = 0;
  if (citizen.needs.thirst <= 0.5) acuteDrain += 4.8 * dtSim;
  if (citizen.needs.food <= 0.5) acuteDrain += 2.9 * dtSim;
  if (citizen.needs.warmth <= 6 && isCold) acuteDrain += 1.8 * dtSim;
  if (citizen.needs.thirst < 15) citizen.thought = 'Ich verdurste! Wir brauchen dringend Trinkwasser!';
  else if (citizen.needs.food < 15) citizen.thought = 'Ich verhungere! Es gibt keine Nahrung mehr!';
  const plagueDrain = state.activePlagueYears > 0 && !hasMedicine ? 1.1 * bonuses.plagueDamageMult * dtSim : 0;
  if (acuteDrain > 0) {
    citizen.needs.health = Math.max(0, citizen.needs.health - acuteDrain - plagueDrain);
  } else {
    // Mild deprivation only weakens; the plague alone saps strength but never kills fed & watered people
    citizen.needs.health +=
      (Math.max(15, Math.min(100, healthTarget)) - citizen.needs.health) * Math.min(1, dtSim * 0.3);
    citizen.needs.health = Math.max(0, citizen.needs.health - plagueDrain);
  }

  // 8. Security (matters once settlement grows >= 10)
  const guards = state.citizens.filter((c) => c.settlementId === settlement.id && c.role === 'guard').length;
  const hasTools = getGood(g, 'tools') >= 1 || getGood(g, 'steel') >= 1;
  const hasPreserved = getGood(g, 'salted_food') + getGood(g, 'cheese') + getGood(g, 'honey') >= 3;
  const secTarget =
    popInSettlement < 10
      ? 78
      : Math.min(100, 42 + guards * 16 + (hasTools ? 12 : 0) + (hasPreserved ? 12 : 0));
  const secTargetWithDecrees = Math.min(100, secTarget + bonuses.securityBonus);
  citizen.needs.security += (secTargetWithDecrees - citizen.needs.security) * Math.min(1, dtSim * 0.3);

  // 9. Culture & Community (Epoch 2+: Brew/Honey, Temple, Myth, Monuments)
  const hasFeast = getGood(g, 'brew') >= 1 || getGood(g, 'honey') >= 1;
  const hasTemple = settlement.buildings.includes('temple');
  const cultTarget = Math.min(
    100,
    40 +
      (hasFeast ? 18 : 0) +
      (hasTemple ? 18 : 0) +
      (civ.mythId ? 14 : 0) +
      (getGood(g, 'xeno_luxury') >= 1 ? 12 : 0) +
      bonuses.monumentHappy * 2 +
      (tile.landmark === 'sacred_grove' ? 14 : 0),
  );
  citizen.needs.culture += (cultTarget - citizen.needs.culture) * Math.min(1, dtSim * 0.3);

  // 10. Craft & Comfort (Epoch 2-3+: Pottery, Furniture, Tools, Porcelain, Cooling)
  const comfortTarget = Math.min(
    100,
    32 +
      (getGood(g, 'pottery') >= 1 ? 16 : 0) +
      (getGood(g, 'furniture') >= 1 ? 18 : 0) +
      (getGood(g, 'tools') >= 1 ? 14 : 0) +
      (getGood(g, 'porcelain') >= 1 ? 14 : 0) +
      (settlement.coolingActive ? 12 : 0),
  );
  citizen.needs.comfort += (comfortTarget - citizen.needs.comfort) * Math.min(1, dtSim * 0.3);

  // 11. Prestige & Beauty (Epoch 3+: Jewelry, Gems, Gold, Pearls)
  const gemCount =
    getGood(g, 'jewelry') * 2 +
    getGood(g, 'diamond') +
    getGood(g, 'ruby') +
    getGood(g, 'gemstone') +
    getGood(g, 'pearl') +
    getGood(g, 'gold') +
    getGood(g, 'xeno_luxury') * 3;
  const prestigeTarget = Math.min(100, 35 + gemCount * 10 + bonuses.wonderHappy * 2);
  citizen.needs.prestige += (prestigeTarget - citizen.needs.prestige) * Math.min(1, dtSim * 0.3);

  // 12. Education & Meaning (Epoch 3+: Library, Paper, Lenses, Electronics)
  const hasLibrary = settlement.buildings.includes('library');
  const eduTarget = Math.min(
    100,
    32 +
      (hasLibrary ? 25 : 0) +
      (getGood(g, 'paper') >= 1 ? 15 : 0) +
      (getGood(g, 'lenses') >= 1 ? 16 : 0) +
      (getGood(g, 'electronics') >= 1 ? 16 : 0) +
      (getGood(g, 'precision_optics') >= 1 ? 12 : 0),
  );
  citizen.needs.education += (eduTarget - citizen.needs.education) * Math.min(1, dtSim * 0.3);

  // Weighted Composite Happiness — scales in higher needs smoothly with Epoch!
  const survivalAvg =
    citizen.needs.thirst * 0.19 +
    citizen.needs.food * 0.21 +
    citizen.needs.warmth * 0.14 +
    citizen.needs.shelter * 0.16 +
    citizen.needs.lighting * 0.08 +
    citizen.needs.energy * 0.1 +
    citizen.needs.health * 0.12;

  let civLayerWeight = 0;
  let civLayerSum = 0;
  if (popInSettlement >= 10) {
    civLayerWeight += 0.12;
    civLayerSum += citizen.needs.security * 0.12;
  }
  if (civ.epoch >= 2) {
    civLayerWeight += 0.16;
    civLayerSum += citizen.needs.culture * 0.08 + citizen.needs.comfort * 0.08;
  }
  if (civ.epoch >= 3) {
    civLayerWeight += 0.16;
    civLayerSum += citizen.needs.prestige * 0.07 + citizen.needs.education * 0.09;
  }

  const baseNeedScore =
    civLayerWeight > 0
      ? survivalAvg * (1 - civLayerWeight) + civLayerSum
      : survivalAvg;

  let happyTarget =
    baseNeedScore +
    Math.min(8, Math.max(0, dietVariety - 1) * 2.5) +
    (citizen.traits.includes('peaceful') ? 8 : 3) +
    bonuses.decreeHappy +
    bonuses.artifactHappy +
    bonuses.mythHappy +
    bonuses.wonderHappy +
    bonuses.monumentHappy +
    (state.activeGoldenAgeYears > 0 ? 14 : 0) -
    (state.activeDroughtYears > 0 ? 8 : 0) -
    (state.activeStormYears > 0 ? 6 : 0) -
    ((citizen.infectedYears ?? 0) > 0 ? 12 : 0);

  if (
    citizen.traits.includes('nature_lover') &&
    (tile.biome === 'forest' || tile.landmark === 'sacred_grove')
  ) {
    happyTarget += 10;
  }
  if (tile.landmark === 'sacred_grove') happyTarget += 8;

  citizen.needs.happiness +=
    (Math.max(5, Math.min(100, happyTarget)) - citizen.needs.happiness) * Math.min(1, dtSim * 0.4);
}
