import { getArtifactBonusesForCiv, getCarrierArtifactBonuses, handleArtifactPeacefulInheritance } from './artifacts';
import { gainCardDiscovery } from './cards';
import { getSettlementSpaceUsage } from './citySpace';
import { createAncientRuin } from './cosmicEvents';
import { BUILDING_SPACE_COST, EPOCH_NAMES, ITEM_META, LANDMARK_LABELS, RESOURCE_LABELS } from './data/catalog';
import {
  DEPOSIT_HARVEST_TABLE,
  GOOD_BY_ID,
  addGood,
  consumeEdibleFood,
  getDepositCategory,
  getDepositRarityMeta,
  getGood,
  getMasteryEfficiency,
  getTotalFood,
} from './data/economyCatalog';
import { getDecreeModifiersForCiv } from './decrees';
import { getOrCreateRelation } from './diplomacyAndEvents';
import { getCompletedWonderBonusesForCiv, getMythBonusesForCiv } from './mythsAndWonders';
import {
  advanceMastery,
  executePhysicalBarterTrade,
  pickNextBuilding,
  syncLegacyStockpile,
  updateCitizenNeeds12,
} from './production';
import { SeededRng } from './rng';
import {
  BuildingType,
  Citizen,
  CitizenNeeds,
  CitizenRole,
  Civilization,
  DomesticatedSpecies,
  GoodId,
  MemoryEntry,
  ResourceType,
  Settlement,
  Tile,
  Trait,
  WorldArtifact,
  WorldPickup,
  WorldState,
} from './types';
import { angleBetween3, distSq3, stepOnSphere } from './vec3';
import { PLANET_RADIUS, getPlanetRadius } from './worldGen';

export const YEAR_SECONDS_FOR_AGING = 22;

const ALL_TRAITS: Trait[] = [
  'curious',
  'industrious',
  'peaceful',
  'nature_lover',
  'visionary',
  'brave',
  'frugal',
  'resilient',
];

export function createInitialNeeds(): CitizenNeeds {
  return {
    thirst: 86,
    food: 86,
    warmth: 80,
    shelter: 74,
    lighting: 70,
    energy: 88,
    health: 86,
    security: 76,
    culture: 62,
    comfort: 58,
    prestige: 52,
    education: 52,
    happiness: 74,
  };
}

export function pushMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 14): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

export function pickTraits(rng: SeededRng): Trait[] {
  const count = rng.chance(0.45) ? 3 : 2;
  const result: Trait[] = [];
  while (result.length < count) {
    const t = rng.pick(ALL_TRAITS);
    if (!result.includes(t)) result.push(t);
  }
  return result;
}

export function computeCitizenIntelligence(traits: Trait[], civEpoch: number, rng: SeededRng): number {
  let base = 14 + (civEpoch - 1) * 14 + rng.int(-4, 8);
  if (traits.includes('visionary')) base += 18;
  if (traits.includes('curious')) base += 11;
  return Math.max(5, Math.min(100, base));
}

export function chooseRoleForCitizen(
  settlement: Settlement,
  traits: Trait[],
  existingRoles: Record<CitizenRole, number>,
): CitizenRole {
  const total = Object.values(existingRoles).reduce((a, b) => a + b, 0);
  if (total === 0 || existingRoles.gatherer + existingRoles.farmer < Math.max(2, total * 0.24)) {
    return settlement.buildings.includes('farm') ? 'farmer' : 'gatherer';
  }
  if (existingRoles.lumberjack < Math.max(1, total * 0.14)) {
    return 'lumberjack';
  }
  if (existingRoles.herder < Math.max(1, total * 0.12)) {
    return 'herder';
  }
  if (existingRoles.artisan < Math.max(1, total * 0.12)) {
    return 'artisan';
  }
  if (existingRoles.builder < Math.max(1, total * 0.11)) {
    return 'builder';
  }
  if (existingRoles.miner < Math.max(1, total * 0.12)) {
    return 'miner';
  }
  if (existingRoles.healer < Math.max(1, total * 0.08) && total >= 8) {
    return 'healer';
  }
  if (existingRoles.trader < Math.max(1, total * 0.09) && total >= 9) {
    return 'trader';
  }
  if (existingRoles.guard < Math.max(1, total * 0.09) && (traits.includes('brave') || total >= 11)) {
    return 'guard';
  }
  if (traits.includes('visionary') || traits.includes('curious')) {
    return 'scholar';
  }
  return settlement.buildings.includes('farm') ? 'farmer' : 'gatherer';
}

function findTileAround(
  tiles: Tile[],
  startTileId: number,
  maxRings: number,
  predicate: (t: Tile) => boolean,
  rng: SeededRng,
  allowWaterMatch = false,
): Tile | null {
  const visited = new Set<number>([startTileId]);
  let frontier: number[] = [startTileId];
  const candidates: Tile[] = [];

  for (let ring = 0; ring <= maxRings; ring++) {
    const nextFrontier: number[] = [];
    for (const id of frontier) {
      const tile = tiles[id];
      if (ring > 0 && predicate(tile)) {
        candidates.push(tile);
      }
      for (const nId of tile.neighbors) {
        if (!visited.has(nId)) {
          visited.add(nId);
          if (!tiles[nId].isWater || (allowWaterMatch && predicate(tiles[nId]))) {
            nextFrontier.push(nId);
          }
        }
      }
    }
    if (candidates.length > 0) {
      return rng.pick(candidates);
    }
    frontier = nextFrontier;
  }
  return null;
}

export interface CitizenStepHooks {
  onEffect: (kind: 'build' | 'birth', tile: Tile, color: string) => void;
  onTicker: (
    icon: string,
    text: string,
    tile: Tile,
    extra?: { citizenId?: number; settlementId?: number; civId?: number },
  ) => void;
  onMilestonePoints: (amount: number) => void;
  onCreateChild: (parent: Citizen, settlement: Settlement, civ: Civilization) => void;
  onPickupDiscovered: (pickup: WorldPickup, finder: Citizen, settlement: Settlement, civ: Civilization) => void;
  onArtifactDiscovered: (artifact: WorldArtifact, finder: Citizen, settlement: Settlement, civ: Civilization) => void;
  onHeroDied: (hero: Citizen, settlement: Settlement, civ: Civilization) => void;
  onBuildingConstructed: (building: BuildingType, settlement: Settlement, civ: Civilization) => void;
}

/**
 * Advances all citizens & settlements by one simulation tick (dtSim in seconds).
 */
export function stepCitizensAndSettlements(
  state: WorldState,
  dtSim: number,
  rng: SeededRng,
  hooks: CitizenStepHooks,
): void {
  const civById = new Map<number, Civilization>(state.civilizations.map((c) => [c.id, c]));
  const settlementById = new Map<number, Settlement>(state.settlements.map((s) => [s.id, s]));

  const decreeModsByCiv = new Map(
    state.civilizations.map((c) => [c.id, getDecreeModifiersForCiv(state.activeDecrees, c.id)]),
  );
  const artBonusByCiv = new Map(
    state.civilizations.map((c) => [c.id, getArtifactBonusesForCiv(state, c)]),
  );
  // Originals empower only the citizen who carries them
  const carrierBonusById = getCarrierArtifactBonuses(state);

  const citizensBySettlement = new Map<number, Citizen[]>();
  for (const s of state.settlements) citizensBySettlement.set(s.id, []);
  for (const c of state.citizens) {
    citizensBySettlement.get(c.settlementId)?.push(c);
  }

  const deadIds = new Set<number>();
  /** Lethal deprivation deaths this tick, aggregated per settlement for a single chronicle line */
  const lethalBySettlement = new Map<number, LethalBatch>();

  for (const citizen of state.citizens) {
    const settlement = settlementById.get(citizen.settlementId);
    const civ = civById.get(citizen.civId);
    if (!settlement || !civ) continue;

    const dMod = decreeModsByCiv.get(civ.id)!;
    const aBonus = artBonusByCiv.get(civ.id)!;
    const carrier = carrierBonusById.get(citizen.id);
    const mythBonus = getMythBonusesForCiv(state, civ);
    const wonderBonus = getCompletedWonderBonusesForCiv(state, civ.id);
    const monumentHappy = Math.min(12, state.monuments.filter((m) => m.settlementId === settlement.id).length * 3);
    const popInSettlement = citizensBySettlement.get(settlement.id)?.length ?? 1;
    const currentTile = state.tiles[citizen.tileId];

    // Auto-equip known everyday items gradually
    if (civ.knownItems.length > 0 && rng.chance(dtSim * 0.06)) {
      for (const item of civ.knownItems) {
        if (!citizen.equipment.includes(item)) {
          citizen.equipment.push(item);
          pushMemory(citizen.memories, {
            year: state.year,
            icon: ITEM_META[item].icon,
            text: `Rüstete sich mit ${ITEM_META[item].label} aus.`,
          });
          break;
        }
      }
    }

    // Age & needs (22 sim-seconds per year = authentic generational pacing!)
    const yearsPassed = dtSim / YEAR_SECONDS_FOR_AGING;
    citizen.age += yearsPassed;
    if (citizen.pokeFlash > 0) citizen.pokeFlash = Math.max(0, citizen.pokeFlash - dtSim);

    const hasFlint = citizen.equipment.includes('flint');
    const hasDonkey = citizen.equipment.includes('donkey');
    const hasCart = citizen.equipment.includes('cart');
    const hasHerbBook = citizen.equipment.includes('herbal_book');
    const hasSteam = citizen.equipment.includes('steam_valve');

    // Eat automatically when hungry using settlement.goods (raw food first, salted/cheese/honey last!)
    if (citizen.needs.food < 46 && getTotalFood(settlement.goods) >= 0.8) {
      const eaten = consumeEdibleFood(settlement.goods, 1);
      if (eaten > 0) {
        citizen.needs.food = Math.min(100, citizen.needs.food + (hasFlint ? 55 : 46));
      }
    }

    // Update all 12 tiered citizen needs & weighted happiness!
    updateCitizenNeeds12(state, citizen, settlement, civ, popInSettlement, currentTile, dtSim, {
      decreeHappy: dMod.happinessBonus,
      artifactHappy: aBonus.happinessBonus + (carrier?.happinessBonus ?? 0),
      mythHappy: mythBonus.happinessBonus,
      wonderHappy: wonderBonus.happinessBonus,
      monumentHappy,
      foodDrainMult: dMod.foodDrainMult,
      thirstDrainMult: dMod.thirstDrainMult,
      healthBonus: dMod.healthBonus,
      plagueDamageMult: dMod.plagueDamageMult,
      securityBonus: dMod.securityBonus,
    });

    // Natural death by old age (with peaceful artifact inheritance!)
    const medicineAgeBonus = civ.mastery.medicine_craft >= 85 ? 6 : civ.mastery.medicine_craft >= 55 ? 3 : 0;
    const foodAgeBonus = civ.mastery.food_craft >= 85 ? 4 : 0;
    const effectiveMaxAge =
      citizen.maxAge +
      (hasHerbBook ? 5 : 0) +
      aBonus.maxAgeBonus +
      (carrier?.maxAgeBonus ?? 0) +
      medicineAgeBonus +
      foodAgeBonus +
      dMod.maxAgeBonus;
    if (citizen.age >= effectiveMaxAge) {
      deadIds.add(citizen.id);
      if (citizen.logisticsOrder) {
        citizen.logisticsOrder = null;
        citizen.carrying = null;
      }
      handleArtifactPeacefulInheritance(state, citizen, civ, deadIds);
      if (citizen.isHero) {
        hooks.onHeroDied(citizen, settlement, civ);
      }
      if (citizen.isFavorite) {
        hooks.onTicker(
          '🕯️',
          `${citizen.name} (${Math.floor(citizen.age)} J.) aus der Dynastie ${citizen.dynastyName} verstarb friedlich in ${settlement.name}.`,
          currentTile,
          { settlementId: settlement.id, civId: civ.id },
        );
      }
      continue;
    }

    // Lethal deprivation: starvation, dehydration, freezing or exhaustion/plague
    if (citizen.needs.health <= 0) {
      const cause: LethalCause =
        citizen.needs.thirst <= 1
          ? 'dehydration'
          : citizen.needs.food <= 1
            ? 'starvation'
            : citizen.needs.warmth <= 8
              ? 'freezing'
              : 'illness';
      deadIds.add(citizen.id);
      if (citizen.logisticsOrder) {
        citizen.logisticsOrder = null;
        citizen.carrying = null;
      }
      handleArtifactPeacefulInheritance(state, citizen, civ, deadIds);
      if (citizen.isHero) {
        hooks.onHeroDied(citizen, settlement, civ);
      }
      if (citizen.isFavorite || citizen.isHero) {
        const msg = `${citizen.name} aus der Dynastie ${citizen.dynastyName} ist in ${settlement.name} ${LETHAL_CAUSE_LABELS[cause]}.`;
        pushMemory(state.chronicle, { year: state.year, icon: '💀', text: msg }, 50);
        hooks.onTicker('💀', msg, currentTile, { citizenId: citizen.id, settlementId: settlement.id, civId: civ.id });
      } else {
        let entry = lethalBySettlement.get(settlement.id);
        if (!entry) {
          entry = { settlement, civ, tile: state.tiles[settlement.tileId], causes: new Map() };
          lethalBySettlement.set(settlement.id, entry);
        }
        entry.causes.set(cause, (entry.causes.get(cause) ?? 0) + 1);
      }
      continue;
    }

    // Movement toward targetTileId
    if (citizen.targetTileId !== null) {
      const targetTile = state.tiles[citizen.targetTileId];
      // Scale angular speed inversely with planet radius so hex-to-hex walk speed stays identical across all sizes
      const baseSpeed = 0.044 * (PLANET_RADIUS / getPlanetRadius(state.planetSize));
      const speedMult =
        (hasDonkey ? 1.25 : 1) *
        (hasCart ? 1.18 : 1) *
        (citizen.traits.includes('industrious') ? 1.12 : 1) *
        (1 + currentTile.roadWear * 0.28) *
        aBonus.moveSpeedMult *
        (carrier?.moveSpeedMult ?? 1) *
        (state.activeStormYears > 0 ? 0.72 : 1);
      const { pos, arrived } = stepOnSphere(citizen.pos, targetTile.center, baseSpeed * speedMult * dtSim);
      citizen.pos = pos;
      citizen.walkPhase += dtSim * 8.5 * speedMult;
      citizen.stats.steps += dtSim;

      if (citizen.state === 'logistics') {
        let bestId = citizen.tileId;
        let bestDist = distSq3(pos, state.tiles[bestId].center);
        for (const nId of currentTile.neighbors) {
          const d = distSq3(pos, state.tiles[nId].center);
          if (d < bestDist) {
            bestDist = d;
            bestId = nId;
          }
        }
        if (distSq3(pos, targetTile.center) < bestDist) {
          bestId = targetTile.id;
        }
        if (bestId !== citizen.tileId) {
          citizen.tileId = bestId;
          const steppedTile = state.tiles[bestId];
          if (steppedTile && !steppedTile.isWater && steppedTile.roadWear < 1) {
            const prev = steppedTile.roadWear;
            steppedTile.roadWear = Math.min(1, steppedTile.roadWear + (hasCart ? 0.028 : 0.015));
            if (Math.floor(prev * 8) !== Math.floor(steppedTile.roadWear * 8)) {
              state.dirtyTiles.add(bestId);
            }
          }
        }
      } else if (distSq3(pos, targetTile.center) < distSq3(pos, currentTile.center)) {
        citizen.tileId = targetTile.id;
        if (!targetTile.isWater && targetTile.roadWear < 1) {
          const prev = targetTile.roadWear;
          targetTile.roadWear = Math.min(1, targetTile.roadWear + (hasCart ? 0.028 : 0.015));
          if (Math.floor(prev * 8) !== Math.floor(targetTile.roadWear * 8)) {
            state.dirtyTiles.add(targetTile.id);
          }
        }
      }

      if (arrived) {
        citizen.tileId = targetTile.id;
        citizen.targetTileId = null;
        citizen.workTimer = citizen.state === 'logistics' ? 0.6 : rng.range(2.6, 4.6);
        checkTileDiscoveries(state, targetTile.id, citizen, settlement, civ, hooks);
      }
      continue;
    }

    checkTileDiscoveries(state, citizen.tileId, citizen, settlement, civ, hooks);

    // Working at destination
    if (citizen.workTimer > 0) {
      const hasTools = getGood(settlement.goods, 'tools') >= 1;
      const workRate =
        (citizen.traits.includes('industrious') ? 1.22 : 1) *
        (hasSteam ? 1.2 : 1) *
        (hasTools ? 1.15 : 1) *
        dMod.workSpeedMult *
        aBonus.workSpeedMult *
        (carrier?.workSpeedMult ?? 1);
      citizen.workTimer -= dtSim * workRate;
      if (citizen.workTimer <= 0) {
        completeCitizenAction(
          state,
          citizen,
          settlement,
          civ,
          rng,
          hooks,
          dMod.foodYieldMult * aBonus.foodYieldMult * (carrier?.foodYieldMult ?? 1),
          dMod.researchMult * aBonus.researchMult,
        );
      }
      continue;
    }

    chooseNextAction(state, citizen, settlement, civ, rng, dMod.tradeChanceBonus, popInSettlement);
  }

  if (deadIds.size > 0) {
    state.citizens = state.citizens.filter((c) => !deadIds.has(c.id));
  }
  reportLethalDeaths(state, rng, hooks, lethalBySettlement);
  convertGhostTownsToRuins(state, civById, hooks);

  // Settlement construction (multi-step generational pacing!), happiness & births
  for (const settlement of state.settlements) {
    const civ = civById.get(settlement.civId);
    if (!civ) continue;
    const locals = state.citizens.filter((c) => c.settlementId === settlement.id);
    if (locals.length === 0) continue;

    syncLegacyStockpile(settlement);

    const dMod = decreeModsByCiv.get(civ.id)!;
    const aBonus = artBonusByCiv.get(civ.id)!;
    const mythBonus = getMythBonusesForCiv(state, civ);
    const wonderBonus = getCompletedWonderBonusesForCiv(state, civ.id);
    const monumentHappy = Math.min(12, state.monuments.filter((m) => m.settlementId === settlement.id).length * 3);

    const avgHappy = locals.reduce((sum, c) => sum + c.needs.happiness, 0) / locals.length;
    settlement.happiness = Math.round(avgHappy);
    settlement.happinessFactors = [
      {
        label: getGood(settlement.goods, 'water') >= locals.length * 0.6 ? 'Genug Trinkwasser' : 'Wassermangel',
        delta: getGood(settlement.goods, 'water') >= locals.length * 0.6 ? +8 : -10,
      },
      {
        label: getTotalFood(settlement.goods) > locals.length * 1.4 ? 'Gute Nahrungsvorräte' : 'Knappe Nahrung',
        delta: getTotalFood(settlement.goods) > locals.length * 1.4 ? +10 : -9,
      },
      {
        label: settlement.housingCapacity >= locals.length ? 'Genug Wohnraum' : 'Enge Hütten',
        delta: settlement.housingCapacity >= locals.length ? +8 : -10,
      },
    ];
    if (settlement.coolingActive) {
      settlement.happinessFactors.push({ label: 'Wasser-Kühlung aktiv', delta: +8 });
    }
    if (dMod.happinessBonus !== 0) {
      settlement.happinessFactors.push({ label: 'Aktive Fügungen', delta: dMod.happinessBonus });
    }
    if (aBonus.happinessBonus > 0) {
      settlement.happinessFactors.push({ label: 'Welt-Artefakte', delta: aBonus.happinessBonus });
    }
    if (mythBonus.happinessBonus > 0) {
      settlement.happinessFactors.push({ label: 'Weltbild / Mythos', delta: mythBonus.happinessBonus });
    }
    if (wonderBonus.happinessBonus > 0) {
      settlement.happinessFactors.push({ label: 'Weltwunder', delta: wonderBonus.happinessBonus });
    }
    if (monumentHappy > 0) {
      settlement.happinessFactors.push({ label: 'Helden-Denkmäler', delta: monumentHappy });
    }

    // Multi-step generational building construction!
    if (!settlement.construction) {
      const nextBuilding = pickNextBuilding(settlement, locals.length, civ);
      // Strict Bauplatz: only start what fits on the settlement's hexes (20 Platz each)
      if (nextBuilding && getSettlementSpaceUsage(state, settlement).free >= BUILDING_SPACE_COST[nextBuilding.type]) {
        const woodCost = Math.max(6, Math.round(nextBuilding.wood * aBonus.buildCostMult * dMod.buildCostMult));
        const stoneCost = Math.round(nextBuilding.stone * aBonus.buildCostMult * dMod.buildCostMult);
        const bricksOrStone = getGood(settlement.goods, 'stone') + getGood(settlement.goods, 'bricks');
        if (getGood(settlement.goods, 'wood') >= woodCost && bricksOrStone >= stoneCost) {
          addGood(settlement.goods, 'wood', -woodCost);
          let remStone = stoneCost;
          const usedBricks = Math.min(getGood(settlement.goods, 'bricks'), remStone);
          if (usedBricks > 0) {
            addGood(settlement.goods, 'bricks', -usedBricks);
            remStone -= usedBricks;
          }
          if (remStone > 0) addGood(settlement.goods, 'stone', -remStone);
          syncLegacyStockpile(settlement);

          settlement.construction = {
            type: nextBuilding.type,
            label: nextBuilding.label,
            progress: 0,
            workRequired: nextBuilding.workSeconds,
          };
        }
      }
    } else {
      const builders = Math.max(1, locals.filter((c) => c.role === 'builder').length);
      const legacyBuildMult = state.activeLegacy === 'legacy_builders' ? 1.25 : 1;
      const speed = (1 + (builders - 1) * 0.45) * dMod.workSpeedMult * dMod.buildSpeedMult * aBonus.workSpeedMult * legacyBuildMult;
      settlement.construction.progress = Math.min(
        100,
        settlement.construction.progress + (dtSim * speed * 100) / settlement.construction.workRequired,
      );
      if (settlement.construction.progress >= 100) {
        const done = settlement.construction;
        settlement.construction = null;
        settlement.buildings.push(done.type);
        if (done.type === 'hut') settlement.housingCapacity += 4;
        if (done.type === 'stone_house') settlement.housingCapacity += 6;
        if (done.type === 'skyscraper') settlement.housingCapacity += 12;
        if (done.type === 'dome') settlement.housingCapacity += 16;
        if (done.type === 'granary') settlement.housingCapacity += 2;
        settlement.level = Math.min(6, 1 + Math.floor(settlement.buildings.length / 3));

        const sTile = state.tiles[settlement.tileId];
        for (const nId of sTile.neighbors) {
          const nTile = state.tiles[nId];
          if (!nTile.isWater && nTile.ownerCivId === null) {
            nTile.ownerCivId = civ.id;
            state.dirtyTiles.add(nId);
          }
        }

        pushMemory(settlement.chronicle, {
          year: state.year,
          icon: '🏗️',
          text: `Bauwerk vollendet: ${done.label}.`,
        });
        hooks.onEffect('build', sTile, civ.color);
        hooks.onBuildingConstructed(done.type, settlement, civ);
        hooks.onMilestonePoints(4);

        const builder = locals.find((c) => c.role === 'builder') ?? rng.pick(locals);
        builder.stats.built += 1;
        pushMemory(builder.memories, {
          year: state.year,
          icon: '🔨',
          text: `Vollendete den Bau von ${done.label} in ${settlement.name}.`,
        });
      }
    }

    // Organic generational births (requires food + water + housing + reasonable happiness!)
    if (
      state.citizens.length < 240 &&
      locals.length < settlement.housingCapacity + 1 &&
      getTotalFood(settlement.goods) >= 12 &&
      getGood(settlement.goods, 'water') >= 6 &&
      avgHappy >= 50 &&
      rng.chance(dtSim * 0.018 * dMod.birthRateMult * Math.min(2.5, locals.length / 9))
    ) {
      const adults = locals.filter((c) => c.age >= 18 && c.age <= 52);
      const parent = rng.pick(adults.length > 0 ? adults : locals);
      consumeEdibleFood(settlement.goods, 6);
      addGood(settlement.goods, 'water', -3);
      syncLegacyStockpile(settlement);
      hooks.onCreateChild(parent, settlement, civ);
    }
  }
}

function checkTileDiscoveries(
  state: WorldState,
  tileId: number,
  citizen: Citizen,
  settlement: Settlement,
  civ: Civilization,
  hooks: CitizenStepHooks,
): void {
  if (state.pickups.length > 0) {
    const idx = state.pickups.findIndex((p) => p.tileId === tileId);
    if (idx !== -1) {
      const [pickup] = state.pickups.splice(idx, 1);
      hooks.onPickupDiscovered(pickup, citizen, settlement, civ);
      citizen.workTimer = 0.9;
    }
  }
  if (state.artifacts.length > 0) {
    const dropped = state.artifacts.find((a) => a.holderKind === 'dropped' && a.tileId === tileId);
    if (dropped) {
      hooks.onArtifactDiscovered(dropped, citizen, settlement, civ);
      citizen.workTimer = 1.0;
    }
  }
}

/** Deposits whose harvest is edible (berries, fish, game, cattle, bees) — sought first during a famine. */
const FOOD_DEPOSITS = (Object.keys(DEPOSIT_HARVEST_TABLE) as ResourceType[]).filter((r) => {
  const good = DEPOSIT_HARVEST_TABLE[r]?.primaryGood;
  return good !== undefined && GOOD_BY_ID.get(good)?.isFood === true;
});

/** Edible ration priority for intra-civ city-to-city logistics. */
const LOGISTICS_EDIBLE_GOODS: GoodId[] = ['salted_food', 'cheese', 'honey', 'food', 'bread'];

function getLogisticsDonorReserve(good: GoodId, donorPop: number): number {
  if (good === 'water' || GOOD_BY_ID.get(good)?.isFood) return donorPop * 1.5 + 4;
  if (good === 'wood' || good === 'stone') return 6;
  return 3;
}

function tryDispatchLogistics(
  state: WorldState,
  citizen: Citizen,
  settlement: Settlement,
  civ: Civilization,
  popInSettlement: number,
): boolean {
  const civSettlements = state.settlements.filter((s) => s.civId === civ.id);
  if (civSettlements.length < 2) return false;

  const activeCarriers = state.citizens.filter(
    (c) => c.state === 'logistics' && c.logisticsOrder?.toSettlementId === settlement.id,
  );
  const maxCarriers = Math.min(3, Math.max(1, Math.floor(popInSettlement / 6)));
  if (activeCarriers.length >= maxCarriers) return false;

  const sTile = state.tiles[settlement.tileId];
  const sisters = civSettlements
    .filter((s) => s.id !== settlement.id)
    .map((other) => ({
      other,
      pop: Math.max(1, state.citizens.filter((c) => c.settlementId === other.id).length),
      dist: angleBetween3(sTile.center, state.tiles[other.tileId].center),
    }))
    .sort((a, b) => a.dist - b.dist);

  const findBestDonorForGood = (good: GoodId): { donor: Settlement; donorPop: number } | null => {
    for (const s of sisters) {
      const reserve = getLogisticsDonorReserve(good, s.pop);
      if (getGood(s.other.goods, good) >= reserve + 3) {
        return { donor: s.other, donorPop: s.pop };
      }
    }
    return null;
  };

  const assignOrder = (donor: Settlement, good: GoodId): true => {
    const gMeta = GOOD_BY_ID.get(good);
    citizen.state = 'logistics';
    citizen.targetTileId = donor.tileId;
    citizen.logisticsOrder = {
      fromSettlementId: donor.id,
      toSettlementId: settlement.id,
      good,
      amount: 0,
      phase: 'pickup',
    };
    citizen.thought = `Bricht nach ${donor.name} auf, um ${gMeta?.icon ?? '📦'} ${gMeta?.label ?? good} für ${settlement.name} zu holen.`;
    return true;
  };

  const isAlreadyFetching = (good: GoodId) =>
    activeCarriers.some((c) => c.logisticsOrder?.good === good);

  // 1. Water priority
  const waterAmt = getGood(settlement.goods, 'water');
  if (waterAmt < Math.max(8, popInSettlement * 1.2) && (!isAlreadyFetching('water') || waterAmt < 4)) {
    const found = findBestDonorForGood('water');
    if (found) return assignOrder(found.donor, 'water');
  }

  // 2. Edible rations priority — pick whichever edible good a sister settlement has most surplus of
  const totalFood = getTotalFood(settlement.goods);
  if (
    totalFood < Math.max(10, popInSettlement * 1.4) &&
    (!activeCarriers.some((c) => c.logisticsOrder && GOOD_BY_ID.get(c.logisticsOrder.good)?.isFood) || totalFood < 4)
  ) {
    for (const s of sisters) {
      let bestFood: GoodId | null = null;
      let bestSurplus = 0;
      for (const fg of LOGISTICS_EDIBLE_GOODS) {
        const surplus = getGood(s.other.goods, fg) - getLogisticsDonorReserve(fg, s.pop);
        if (surplus >= 3 && surplus > bestSurplus) {
          bestSurplus = surplus;
          bestFood = fg;
        }
      }
      if (bestFood) return assignOrder(s.other, bestFood);
    }
  }

  // Non-survival goods only dispatch non-critical idle citizens
  const isCriticalRole =
    citizen.role === 'guard' ||
    citizen.role === 'healer' ||
    (citizen.role === 'builder' && settlement.construction !== null);
  if (isCriticalRole) return false;

  // 3. Key construction, craft, fuel & spaceport goods in priority order
  const needsList: { good: GoodId; threshold: number }[] = [
    { good: 'wood', threshold: 8 },
    { good: 'stone', threshold: 6 },
    { good: 'salt', threshold: 4 },
    { good: 'clothing', threshold: Math.max(4, popInSettlement * 0.4) },
    { good: 'tools', threshold: 4 },
    { good: 'coal', threshold: 4 },
    { good: 'metal', threshold: 4 },
    { good: 'copper', threshold: 4 },
    { good: 'steel', threshold: 3 },
    { good: 'medicine', threshold: 3 },
  ];
  if (settlement.buildings.includes('spaceport')) {
    needsList.push({ good: 'rocket_fuel', threshold: 4 }, { good: 'life_support', threshold: 4 });
  }

  for (const item of needsList) {
    if (getGood(settlement.goods, item.good) >= item.threshold) continue;
    if (isAlreadyFetching(item.good)) continue;
    const found = findBestDonorForGood(item.good);
    if (found) return assignOrder(found.donor, item.good);
  }

  return false;
}

function chooseNextAction(
  state: WorldState,
  citizen: Citizen,
  settlement: Settlement,
  civ: Civilization,
  rng: SeededRng,
  tradeChanceBonus: number,
  popInSettlement: number,
): void {
  const sTile = state.tiles[settlement.tileId];
  const hasDonkey = citizen.equipment.includes('donkey');

  if (citizen.state === 'logistics' && citizen.logisticsOrder) {
    const destId =
      citizen.logisticsOrder.phase === 'pickup'
        ? state.settlements.find((s) => s.id === citizen.logisticsOrder!.fromSettlementId)?.tileId
        : state.settlements.find((s) => s.id === citizen.logisticsOrder!.toSettlementId)?.tileId;
    if (destId !== undefined) {
      citizen.targetTileId = destId;
      return;
    }
    citizen.logisticsOrder = null;
    citizen.carrying = null;
    citizen.state = 'idle';
  }

  if (citizen.carrying) {
    citizen.state = 'return_resource';
    citizen.targetTileId = settlement.tileId;
    const gMeta = GOOD_BY_ID.get(citizen.carrying.kind);
    const itemLabel = gMeta ? `${gMeta.icon} ${gMeta.label}` : citizen.carrying.kind;
    citizen.thought = hasDonkey
      ? `Bringt mit dem Esel ${citizen.carrying.amount}× ${itemLabel} nach ${settlement.name}.`
      : `Trägt ${citizen.carrying.amount}× ${itemLabel} zurück nach ${settlement.name}.`;
    return;
  }

  if (citizen.needs.energy < 25) {
    citizen.state = 'rest';
    citizen.targetTileId = settlement.tileId;
    citizen.thought = `Ruht sich am Feuer in ${settlement.name} aus.`;
    return;
  }

  // Intra-civilization city-to-city logistics for scarce goods when sister cities have surplus
  if (tryDispatchLogistics(state, citizen, settlement, civ, popInSettlement)) {
    return;
  }

  // Role-specific seeking across all 21 deposits & living animal herds!
  const seekDeposits = (allowed: ResourceType[], radius: number, thoughtText: string, allowWater = false): boolean => {
    const tile = findTileAround(
      state.tiles,
      settlement.tileId,
      radius,
      (t) =>
        allowed.includes(t.resource) &&
        canHarvestTile(t, civ.id) &&
        (getDepositCategory(t.resource) === 'animal' && civ.mastery.husbandry_craft >= 55
          ? t.resourceAmount > 2
          : t.resourceAmount > 0),
      rng,
      allowWater,
    );
    if (tile) {
      citizen.state = 'gather';
      citizen.targetTileId = tile.id;
      citizen.thought = thoughtText;
      return true;
    }
    return false;
  };

  // Survival emergency (same thresholds as the "knapp" shortages, but checked live): before exploring,
  // trading, patrolling or pilgrimages, citizens of every role fetch water — thirst kills fastest — then food.
  const waterShort = getGood(settlement.goods, 'water') < Math.max(10, popInSettlement * 0.6);
  const foodShort = getTotalFood(settlement.goods) < popInSettlement * 0.9;
  if ((waterShort || foodShort) && rng.chance(0.8)) {
    if (waterShort) {
      const waterTile = findTileAround(
        state.tiles,
        settlement.tileId,
        6,
        (t) =>
          ((t.resource === 'freshwater' && t.resourceAmount > 0) || t.landmark === 'freshwater_lake') &&
          canHarvestTile(t, civ.id),
        rng,
        true,
      );
      if (waterTile) {
        citizen.state = 'gather';
        citizen.targetTileId = waterTile.id;
        citizen.thought = `Holt dringend benötigtes Trinkwasser für ${settlement.name}!`;
        return;
      }
    }
    if (foodShort && seekDeposits(FOOD_DEPOSITS, 6, `Hunger in ${settlement.name}! Sammelt dringend Nahrung.`, true)) {
      return;
    }
  }

  // Spot nearby undiscovered pickups OR dropped Unique Artifacts!
  const droppedArtifactTileIds = new Set(
    state.artifacts.filter((a) => a.holderKind === 'dropped').map((a) => a.tileId),
  );
  const pickupTileIds = new Set(state.pickups.map((p) => p.tileId));
  if (droppedArtifactTileIds.size > 0 || pickupTileIds.size > 0) {
    const searchRadius =
      citizen.traits.includes('curious') || citizen.traits.includes('brave') ? 6 : 3;
    const foundTile = findTileAround(
      state.tiles,
      citizen.tileId,
      searchRadius,
      (t) => droppedArtifactTileIds.has(t.id) || pickupTileIds.has(t.id),
      rng,
    );
    if (foundTile && rng.chance(droppedArtifactTileIds.has(foundTile.id) ? 0.92 : 0.72)) {
      const p = state.pickups.find((x) => x.tileId === foundTile.id);
      citizen.state = 'explore';
      citizen.targetTileId = foundTile.id;
      citizen.thought = droppedArtifactTileIds.has(foundTile.id)
        ? `Sieht ein strahlendes legendäres Relikt am Horizont — eilt hin!`
        : p?.itemId === 'donkey'
          ? `Sieht freundliche Esel in der Ferne und geht sie vorsichtig erkunden!`
          : `Bemerkt etwas seltsam Schimmerndes in der Wildnis — geht nachsehen!`;
      return;
    }
  }

  // Traders travel to friendly civilizations for REAL physical barter import/export!
  if (citizen.role === 'trader' && state.settlements.length >= 2 && rng.chance(0.55 + tradeChanceBonus)) {
    const foreign = state.settlements.filter((s) => s.civId !== civ.id);
    const reachable = foreign.filter((s) => {
      const rel = getOrCreateRelation(state, civ.id, s.civId);
      return rel.status !== 'conflict';
    });
    if (reachable.length > 0) {
      const partner = rng.pick(reachable);
      citizen.state = 'trade';
      citizen.tradePartnerSettlementId = partner.id;
      citizen.targetTileId = partner.tileId;
      citizen.thought = `Zieht als Handelskarawane nach ${partner.name}, um knappe Güter zu tauschen!`;
      return;
    }
  }

  // Guards patrol borders
  if (citizen.role === 'guard' && rng.chance(0.65)) {
    const borderTile = findTileAround(
      state.tiles,
      settlement.tileId,
      3,
      (t) => !t.isWater && angleBetween3(t.center, sTile.center) > 0.06,
      rng,
    );
    if (borderTile) {
      citizen.state = 'patrol';
      citizen.targetTileId = borderTile.id;
      citizen.thought = `Patrouilliert wachsam an den Grenzen von ${settlement.name}.`;
      return;
    }
  }

  // Pilgrimage to monoliths or sacred groves
  if (
    (citizen.role === 'scholar' || citizen.traits.includes('curious') || citizen.traits.includes('nature_lover')) &&
    rng.chance(0.28)
  ) {
    const landmarkTile = findTileAround(
      state.tiles,
      settlement.tileId,
      5,
      (t) => t.landmark === 'ancient_monolith' || t.landmark === 'sacred_grove' || t.landmark === 'freshwater_lake',
      rng,
    );
    if (landmarkTile) {
      citizen.state = 'pilgrimage';
      citizen.targetTileId = landmarkTile.id;
      const lmName = landmarkTile.customName ?? LANDMARK_LABELS[landmarkTile.landmark];
      citizen.thought =
        landmarkTile.landmark === 'ancient_monolith'
          ? `Wandert zum ${lmName}, um seine Rätsel zu studieren.`
          : `Pilgert voller Ehrfurcht zu ${lmName}.`;
      return;
    }
  }

  if (citizen.role === 'herder') {
    if (
      seekDeposits(
        ['cattle', 'sheep', 'bees', 'wild_game', 'horses'],
        6,
        `Versorgt Herden & Tiere im Umland von ${settlement.name}.`,
      )
    ) {
      return;
    }
  }

  if (citizen.role === 'healer') {
    if (
      seekDeposits(
        ['herbs', 'bees', 'salt', 'freshwater'],
        6,
        `Sammelt Heilkräuter, Salz & reines Wasser für die Heilstube.`,
      )
    ) {
      return;
    }
  }

  if (citizen.role === 'artisan') {
    if (
      seekDeposits(
        ['clay', 'salt', 'fiber', 'quartz', 'copper', 'forest'],
        6,
        `Sucht Lehm, Salz, Fasern & Handwerksstoffe für ${settlement.name}.`,
      )
    ) {
      return;
    }
  }

  if (citizen.role === 'lumberjack' || (citizen.role === 'builder' && getGood(settlement.goods, 'wood') < 28)) {
    if (seekDeposits(['forest'], 6, `Fällt kostbares Nutzholz für ${settlement.name}.`)) {
      return;
    }
  }

  if (citizen.role === 'miner') {
    if (
      seekDeposits(
        ['stone', 'copper', 'iron', 'salt', 'coal', 'gold', 'quartz', 'oil', 'starmetal'],
        6,
        citizen.equipment.includes('pickaxe')
          ? `Schürft mit der Spitzhacke nach Stein, Salz & Erzen.`
          : `Bricht Stein, Salz & Erze aus den Felsen.`,
      )
    ) {
      return;
    }
  }

  // Gatherers & Farmers seek real food/water/salt/animal deposits (no more endless free empty-grassland food!)
  if (
    seekDeposits(
      ['berries', 'freshwater', 'fish', 'cattle', 'sheep', 'wild_game', 'salt', 'fiber', 'clay'],
      6,
      citizen.role === 'farmer'
        ? `Holt Wasser, Saat & Vorräte für die Felder von ${settlement.name}.`
        : `Sucht Beeren, Wasser, Salz & Vorräte in der Wildnis.`,
      true,
    )
  ) {
    return;
  }

  // If everything nearby is scarce/depleted, explore further (may find distant deposits or trigger shortage!)
  const wanderTile = findTileAround(
    state.tiles,
    sTile.id,
    4,
    (t) => !t.isWater && angleBetween3(t.center, sTile.center) > 0.04,
    rng,
  );
  citizen.state = 'explore';
  citizen.targetTileId = wanderTile ? wanderTile.id : settlement.tileId;
  citizen.thought = `Sucht vergeblich nach nahen Rohstoffen — erkundet fernere Gegenden um ${settlement.name}.`;
}

/** Card-discovery gained per delivered harvest (+ per carried unit). */
const DELIVERY_DISCOVERY_BASE = 0.5;
const DELIVERY_DISCOVERY_PER_UNIT = 0.1;

/** Rare deposits whose claiming is announced in the chronicle & ticker. */
const NOTABLE_CLAIMS: ResourceType[] = ['salt', 'copper', 'iron', 'gold', 'quartz', 'oil', 'freshwater'];

/** Citizens may only harvest unclaimed deposits or ones their own civilization owns (no poaching!). */
type LethalCause = 'dehydration' | 'starvation' | 'freezing' | 'illness';

const LETHAL_CAUSE_LABELS: Record<LethalCause, string> = {
  dehydration: '💧 verdurstet',
  starvation: '🍞 verhungert',
  freezing: '❄️ erfroren',
  illness: '🦠 an Erschöpfung/Seuche verstorben',
};

const FAMINE_MEMORY = 'Überlebte eine schwere Hungersnot.';

type LethalBatch = { settlement: Settlement; civ: Civilization; tile: Tile; causes: Map<LethalCause, number> };

/** Deaths are buffered per settlement for a short window so one famine yields one line, not one per victim. */
const pendingLethalByState = new WeakMap<WorldState, Map<number, LethalBatch & { since: number }>>();
const LETHAL_REPORT_WINDOW_YEARS = 0.5;

/** One chronicle/ticker line per settlement & cause instead of spamming identical death notices. */
function reportLethalDeaths(
  state: WorldState,
  rng: SeededRng,
  hooks: CitizenStepHooks,
  lethalBySettlement: Map<number, LethalBatch>,
): void {
  const now = state.year + state.yearProgress;
  let pending = pendingLethalByState.get(state);
  if (!pending) {
    if (lethalBySettlement.size === 0) return;
    pending = new Map();
    pendingLethalByState.set(state, pending);
  }
  for (const [stId, batch] of lethalBySettlement) {
    const entry = pending.get(stId);
    if (!entry) {
      pending.set(stId, { ...batch, since: now });
      continue;
    }
    for (const [cause, n] of batch.causes) entry.causes.set(cause, (entry.causes.get(cause) ?? 0) + n);
  }
  if (pending.size === 0) return;
  const populated = new Set(state.citizens.map((c) => c.settlementId));
  for (const [stId, { settlement, civ, tile, causes, since }] of pending) {
    if (now - since < LETHAL_REPORT_WINDOW_YEARS && populated.has(stId)) continue;
    pending.delete(stId);
    for (const [cause, count] of causes) {
      const title = cause === 'dehydration' ? 'Dürrenot' : cause === 'freezing' ? 'Kältewelle' : cause === 'illness' ? 'Siechtum' : 'Hungersnot';
      const msg = `💀 ${title} in ${settlement.name}: ${count} ${count === 1 ? 'Bewohner ist' : 'Bewohner sind'} ${LETHAL_CAUSE_LABELS[cause]}!`;
      pushMemory(settlement.chronicle, { year: state.year, icon: '💀', text: msg });
      pushMemory(state.chronicle, { year: state.year, icon: '💀', text: msg }, 50);
      hooks.onTicker('💀', msg, tile, { settlementId: settlement.id, civId: civ.id });
    }
    for (const survivor of state.citizens) {
      if (survivor.settlementId !== stId || !rng.chance(0.35)) continue;
      if (survivor.memories.slice(0, 5).some((m) => m.text === FAMINE_MEMORY)) continue;
      pushMemory(survivor.memories, { year: state.year, icon: '💀', text: FAMINE_MEMORY });
    }
  }
}

/** Settlements without a single living citizen decay into overgrown ruins for future archaeologists. */
function convertGhostTownsToRuins(
  state: WorldState,
  civById: Map<number, Civilization>,
  hooks: CitizenStepHooks,
): void {
  const populated = new Set(state.citizens.map((c) => c.settlementId));
  const ghostTowns = state.settlements.filter((st) => !populated.has(st.id));
  if (ghostTowns.length === 0) return;
  for (const st of ghostTowns) {
    const civ = civById.get(st.civId);
    const coreTile = state.tiles[st.tileId];
    const era = (civ && EPOCH_NAMES[civ.epoch - 1]) ?? 'Vergangene Ära';
    coreTile.settlementId = null;
    createAncientRuin(state, coreTile, st.name, `Überreste der ausgestorbenen Siedlung ${st.name} (${era}).`, st.id);
    for (const dId of st.districtTileIds) {
      const dTile = state.tiles[dId];
      if (!dTile) continue;
      dTile.settlementId = null;
      state.dirtyTiles.add(dId);
    }
    for (const art of state.artifacts) {
      if (art.holderKind !== 'settlement' || art.holderSettlementId !== st.id) continue;
      art.holderKind = 'dropped';
      art.holderSettlementId = null;
      art.ownerCivId = null;
      art.tileId = coreTile.id;
      art.pos = { ...coreTile.center };
      pushMemory(art.provenance, { year: state.year, icon: '🏚️', text: `Blieb in den Ruinen von ${st.name} zurück.` }, 24);
    }
    const msg = `Die Siedlung ${st.name} ist ausgestorben und zu einer überwucherten Ruine verfallen.`;
    pushMemory(state.chronicle, { year: state.year, icon: '🏚️', text: msg }, 50);
    hooks.onTicker('🏚️', msg, coreTile, { civId: st.civId });
  }
  const ghostIds = new Set(ghostTowns.map((st) => st.id));
  state.settlements = state.settlements.filter((st) => !ghostIds.has(st.id));
  // A civ that lost its capital crowns its next surviving settlement
  for (const st of ghostTowns) {
    if (!st.isCapital) continue;
    const heir = state.settlements.find((x) => x.civId === st.civId);
    if (heir) heir.isCapital = true;
  }
}

export function canHarvestTile(tile: Tile, civId: number): boolean {
  return tile.ownerCivId === null || tile.ownerCivId === civId;
}

/** First harvest of an unclaimed deposit claims it for the harvester's civilization. */
function claimDepositTile(
  state: WorldState,
  tile: Tile,
  civ: Civilization,
  settlement: Settlement,
  hooks: CitizenStepHooks,
): void {
  tile.ownerCivId = civ.id;
  state.dirtyTiles.add(tile.id);
  if (NOTABLE_CLAIMS.includes(tile.resource)) {
    const msg = `🚩 ${civ.name} beansprucht ein ${RESOURCE_LABELS[tile.resource]}-Vorkommen nahe ${settlement.name}!`;
    pushMemory(settlement.chronicle, { year: state.year, icon: '🚩', text: msg });
    hooks.onTicker('🚩', msg, tile, { settlementId: settlement.id, civId: civ.id });
  }
}

const DOMESTICATION_META: Record<DomesticatedSpecies, { icon: string; label: string; hint: string }> = {
  cattle: { icon: '🐄', label: 'Rinder', hint: 'Viehzucht ist bald möglich!' },
  sheep: { icon: '🐑', label: 'Schafe', hint: 'Viehzucht ist bald möglich!' },
  horses: { icon: '🐎', label: 'Pferde', hint: 'Viehzucht ist bald möglich!' },
  bees: { icon: '🐝', label: 'Bienen', hint: 'Imkerei ist bald möglich!' },
};

/** First harvest of a herd/hive tames that species for the civilization (unlocks pasture & apiary). */
function recordDomestication(
  state: WorldState,
  tile: Tile,
  civ: Civilization,
  settlement: Settlement,
  hooks: CitizenStepHooks,
): void {
  const res = tile.resource;
  if (res !== 'cattle' && res !== 'sheep' && res !== 'bees' && res !== 'horses') return;
  if (civ.domesticatedSpecies.includes(res)) return;
  civ.domesticatedSpecies.push(res);
  const meta = DOMESTICATION_META[res];
  const msg = `${meta.icon} ${civ.name} zähmt erstmals ${meta.label} — ${meta.hint}`;
  pushMemory(settlement.chronicle, { year: state.year, icon: meta.icon, text: msg });
  pushMemory(state.chronicle, { year: state.year, icon: meta.icon, text: msg }, 50);
  hooks.onTicker(meta.icon, msg, tile, { settlementId: settlement.id, civId: civ.id });
}

function completeCitizenAction(
  state: WorldState,
  citizen: Citizen,
  settlement: Settlement,
  civ: Civilization,
  rng: SeededRng,
  hooks: CitizenStepHooks,
  foodYieldMult: number,
  researchMult: number,
): void {
  const tile = state.tiles[citizen.tileId];
  const hasDonkey = citizen.equipment.includes('donkey');
  const hasPickaxe = citizen.equipment.includes('pickaxe');
  const hasPlow = citizen.equipment.includes('plow');
  const hasSail = citizen.equipment.includes('sail');
  const hasCart = citizen.equipment.includes('cart');
  const carryMult = hasDonkey ? 1.8 : 1;

  if (citizen.state === 'logistics') {
    const order = citizen.logisticsOrder;
    if (!order) {
      citizen.carrying = null;
      citizen.state = 'idle';
      return;
    }
    const gMeta = GOOD_BY_ID.get(order.good);
    const goodLabel = `${gMeta?.icon ?? '📦'} ${gMeta?.label ?? order.good}`;
    if (order.phase === 'pickup') {
      const donor = state.settlements.find((s) => s.id === order.fromSettlementId && s.civId === civ.id);
      const dest = state.settlements.find((s) => s.id === order.toSettlementId && s.civId === civ.id);
      if (!donor || !dest) {
        citizen.logisticsOrder = null;
        citizen.carrying = null;
        citizen.targetTileId = settlement.tileId;
        citizen.state = 'idle';
        return;
      }
      const donorPop = Math.max(1, state.citizens.filter((c) => c.settlementId === donor.id).length);
      const reserve = getLogisticsDonorReserve(order.good, donorPop);
      const surplus = Math.floor(getGood(donor.goods, order.good) - reserve);
      const capacity = 4 + (hasDonkey ? 3 : 0) + (hasCart ? 4 : 0) + Math.min(4, civ.epoch);
      const taken = Math.min(capacity, Math.max(0, surplus));
      if (taken <= 0) {
        citizen.logisticsOrder = null;
        citizen.carrying = null;
        citizen.targetTileId = dest.tileId;
        citizen.state = 'idle';
        citizen.thought = `Kein Überschuss mehr in ${donor.name} — kehrt nach ${dest.name} zurück.`;
        return;
      }
      addGood(donor.goods, order.good, -taken);
      syncLegacyStockpile(donor);
      order.amount = taken;
      order.phase = 'deliver';
      citizen.carrying = { kind: order.good, amount: taken };
      citizen.targetTileId = dest.tileId;
      donor.logisticsLog = donor.logisticsLog ?? [];
      donor.logisticsLog.unshift({
        year: state.year,
        direction: 'out',
        otherSettlementName: dest.name,
        good: order.good,
        amount: taken,
      });
      if (donor.logisticsLog.length > 8) donor.logisticsLog.length = 8;
      pushMemory(citizen.memories, {
        year: state.year,
        icon: gMeta?.icon ?? '📦',
        text: `Lud ${taken}× ${gMeta?.label ?? order.good} in ${donor.name} für ${dest.name}.`,
      });
      citizen.thought = `Liefert ${taken}× ${goodLabel} von ${donor.name} nach ${dest.name}.`;
      return;
    }

    // phase === 'deliver'
    const dest = state.settlements.find((s) => s.id === order.toSettlementId && s.civId === civ.id) ?? settlement;
    const donor = state.settlements.find((s) => s.id === order.fromSettlementId);
    const donorName = donor?.name ?? 'Schwesterstadt';
    if (order.amount > 0) {
      addGood(dest.goods, order.good, order.amount);
      syncLegacyStockpile(dest);
      dest.logisticsLog = dest.logisticsLog ?? [];
      dest.logisticsLog.unshift({
        year: state.year,
        direction: 'in',
        otherSettlementName: donorName,
        good: order.good,
        amount: order.amount,
      });
      if (dest.logisticsLog.length > 8) dest.logisticsLog.length = 8;
      pushMemory(citizen.memories, {
        year: state.year,
        icon: '🚚',
        text: `Lieferte ${order.amount}× ${gMeta?.label ?? order.good} von ${donorName} nach ${dest.name}.`,
      });
      if ((order.good === 'water' || gMeta?.isFood) && order.amount >= 5 && rng.chance(0.45)) {
        hooks.onTicker(
          '🚚',
          `${donorName} versorgt ${dest.name} mit ${order.amount}× ${goodLabel}!`,
          state.tiles[dest.tileId],
          { citizenId: citizen.id, settlementId: dest.id, civId: civ.id },
        );
      }
      citizen.thought = `Lieferte ${order.amount}× ${goodLabel} aus ${donorName} in ${dest.name} ab.`;
    }
    citizen.logisticsOrder = null;
    citizen.carrying = null;
    citizen.state = 'idle';
    return;
  }

  if (citizen.state === 'trade') {
    const partner = state.settlements.find((s) => s.id === citizen.tradePartnerSettlementId);
    const partnerCiv = partner ? state.civilizations.find((c) => c.id === partner.civId) : null;
    if (partner && partnerCiv && partner.civId !== civ.id) {
      const rel = getOrCreateRelation(state, civ.id, partner.civId);
      rel.score = Math.min(100, rel.score + (hasSail ? 4 : 2));
      rel.tradesCount += 1;
      const traded = executePhysicalBarterTrade(state, civ, settlement, partnerCiv, partner, rng, {
        onTicker: (icon, text, t, extra) => {
          if (t) hooks.onTicker(icon, text, t, extra);
        },
        onWorldPoints: (d) => hooks.onMilestonePoints(d * getDecreeModifiersForCiv(state.activeDecrees, civ.id).tradePointsMult),
        onSoundCue: () => {},
      });
      citizen.thought = traded
        ? `Tauschte erfolgreich knappe Waren in ${partner.name}!`
        : `Besuchte den Markt in ${partner.name}, fand aber kaum passenden Tauschüberschuss.`;
      if (traded && rng.chance(0.28)) {
        pushMemory(citizen.memories, {
          year: state.year,
          icon: '⚖️',
          text: `Führte eine Handelskarawane nach ${partner.name}.`,
        });
      }
    }
    citizen.tradePartnerSettlementId = null;
    citizen.targetTileId = settlement.tileId;
    citizen.state = 'idle';
    return;
  }

  if (citizen.state === 'patrol') {
    citizen.needs.happiness = Math.min(100, citizen.needs.happiness + 4);
    citizen.state = 'idle';
    citizen.thought = `Alles ruhig an der Grenze von ${settlement.name}.`;
    return;
  }

  if (citizen.state === 'return_resource' && citizen.carrying) {
    addGood(settlement.goods, citizen.carrying.kind, citizen.carrying.amount);
    syncLegacyStockpile(settlement);
    citizen.stats.gathered += citizen.carrying.amount;
    gainCardDiscovery(state, civ, DELIVERY_DISCOVERY_BASE + citizen.carrying.amount * DELIVERY_DISCOVERY_PER_UNIT);
    citizen.carrying = null;
    citizen.state = 'idle';
    citizen.thought = `Hat Vorräte sicher im Lager von ${settlement.name} abgeliefert.`;
    return;
  }

  if (citizen.state === 'rest') {
    citizen.needs.energy = Math.min(100, citizen.needs.energy + 65);
    citizen.state = 'idle';
    citizen.thought = `Fühlt sich ausgeruht und bereit für neue Aufgaben.`;
    return;
  }

  if (citizen.state === 'pilgrimage') {
    if (tile.landmark === 'ancient_monolith') {
      const gain =
        (citizen.traits.includes('visionary') ? 3.2 : 1.8) *
        (citizen.traits.includes('curious') ? 1.3 : 1) *
        researchMult;
      settlement.stockpile.knowledge += gain;
      citizen.intelligence = Math.min(100, citizen.intelligence + 0.9);
      civ.epochProgress = Math.min(100, civ.epochProgress + 0.35 * researchMult);
      citizen.thought = `Der uralte Monolith flüstert faszinierende Muster!`;
      if (rng.chance(0.22)) {
        pushMemory(citizen.memories, {
          year: state.year,
          icon: '🗿',
          text: `Studierte den ${tile.customName ?? 'Uralten Monolithen'} und gewann neue Einsichten.`,
        });
      }
      hooks.onMilestonePoints(0.8);
    } else if (tile.landmark === 'sacred_grove') {
      citizen.needs.happiness = Math.min(100, citizen.needs.happiness + 22);
      citizen.needs.energy = Math.min(100, citizen.needs.energy + 22);
      civ.devotion = Math.min(100, civ.devotion + 0.5);
      citizen.thought = `Tiefer Frieden erfüllt mein Herz im Heiligen Hain.`;
    } else if (tile.landmark === 'freshwater_lake') {
      citizen.carrying = { kind: 'water', amount: 3, sourceDeposit: 'freshwater' };
      advanceMastery(state, civ, 'water_craft', 0.06, tile);
      citizen.thought = `Schöpfte frisches Trinkwasser am klaren See!`;
    }
    citizen.state = 'idle';
    return;
  }

  if (citizen.state === 'gather') {
    // Freshwater lake landmark always provides water
    if (tile.landmark === 'freshwater_lake' && tile.resource === 'none') {
      const eff = getMasteryEfficiency(civ.mastery.water_craft);
      const amt = Math.max(1, Math.round(3 * eff * carryMult));
      citizen.carrying = { kind: 'water', amount: amt, sourceDeposit: 'freshwater' };
      advanceMastery(state, civ, 'water_craft', 0.06, tile);
      citizen.state = 'idle';
      return;
    }

    const def = DEPOSIT_HARVEST_TABLE[tile.resource];
    if (def && tile.resourceAmount > 0 && !canHarvestTile(tile, civ.id)) {
      // Claimed by another people: no poaching — must be traded for or conquered in war
      const owner = state.civilizations.find((c) => c.id === tile.ownerCivId);
      citizen.thought = `Dieses Vorkommen gehört ${owner?.name ?? 'einem fremden Volk'} — kehrt mit leeren Händen um.`;
      citizen.state = 'idle';
      return;
    }
    if (def && tile.resourceAmount > 0) {
      const cat = getDepositCategory(tile.resource);
      const isSustainableHunting = cat === 'animal' && civ.mastery.husbandry_craft >= 55;
      if (isSustainableHunting && tile.resourceAmount <= 2) {
        citizen.thought = `Schont das letzte Zuchtpaar der ${RESOURCE_LABELS[tile.resource]} nahe ${settlement.name}.`;
        citizen.state = 'idle';
        return;
      }

      if (tile.ownerCivId === null) claimDepositTile(state, tile, civ, settlement, hooks);
      recordDomestication(state, tile, civ, settlement, hooks);
      const skill = civ.mastery[def.domain] ?? 0;
      const eff = getMasteryEfficiency(skill);
      const isMine =
        tile.resource === 'stone' ||
        tile.resource === 'copper' ||
        tile.resource === 'iron' ||
        tile.resource === 'coal' ||
        tile.resource === 'gold' ||
        tile.resource === 'salt' ||
        tile.resource === 'quartz';
      const toolBonus = isMine && hasPickaxe ? 1.32 : tile.resource === 'berries' && hasPlow ? 1.22 : 1;
      const droughtMult = tile.resource === 'berries' && state.activeDroughtYears > 0 ? 0.5 : 1;
      const foodBonus = def.primaryGood === 'food' ? foodYieldMult : 1;
      const husbandryMasteryBoost = def.isAnimal && skill >= 85 ? 1.65 : 1;
      const rarityMult = getDepositRarityMeta(tile.depositRarity ?? 0).yieldMult;

      const maxTake = isSustainableHunting ? tile.resourceAmount - 2 : tile.resourceAmount;
      const rawHarvest = Math.min(
        maxTake,
        Math.max(
          1,
          Math.round(
            def.baseYield * eff * toolBonus * carryMult * droughtMult * foodBonus * husbandryMasteryBoost * rarityMult,
          ),
        ),
      );

      // Sustainable forestry >= 85% or master husbandry >= 85% depletes more gently
      const sustainFactor =
        tile.resource === 'forest' && civ.mastery.wood_craft >= 85
          ? 0.4
          : def.isAnimal && civ.mastery.husbandry_craft >= 85
            ? 0.35
            : 1.0;
      const deplete = Math.max(1, Math.ceil(rawHarvest * def.depleteFactor * sustainFactor));
      const sourceResource = tile.resource;
      const label = RESOURCE_LABELS[sourceResource];

      if (isSustainableHunting) {
        tile.resourceAmount = Math.max(2, tile.resourceAmount - deplete);
      } else if (cat === 'water') {
        tile.resourceAmount = Math.max(0, tile.resourceAmount - Math.ceil(deplete * 0.4));
      } else {
        tile.resourceAmount = Math.max(0, tile.resourceAmount - deplete);
      }

      if (tile.resourceAmount === 0) {
        state.dirtyTiles.add(tile.id);
        if (cat === 'animal') {
          tile.resource = 'none';
          tile.depositRarity = 0;
          const extMsg = `🦴 Überjagung: Die ${label} nahe ${settlement.name} wurden ausgerottet!`;
          pushMemory(state.chronicle, { year: state.year, icon: '🦴', text: extMsg }, 50);
          pushMemory(settlement.chronicle, { year: state.year, icon: '🦴', text: extMsg });
          hooks.onTicker('🦴', extMsg, tile, { settlementId: settlement.id, civId: civ.id });
        } else if (cat === 'ore') {
          const oreMsg = `⛏️ Das ${label}-Vorkommen nahe ${settlement.name} ist erschöpft (0) — erneuerbar durch Weltgeist-Kraft!`;
          hooks.onTicker('⛏️', oreMsg, tile, { settlementId: settlement.id, civId: civ.id });
        } else if (cat === 'plant') {
          const plantMsg = `🌱 Das ${label}-Feld nahe ${settlement.name} wurde abgeerntet — wächst nächstes Jahr nach.`;
          hooks.onTicker('🌱', plantMsg, tile, { settlementId: settlement.id, civId: civ.id });
        } else if (cat === 'water') {
          const waterMsg = `💧 Die ${label} nahe ${settlement.name} ist vorübergehend ausgetrocknet!`;
          hooks.onTicker('💧', waterMsg, tile, { settlementId: settlement.id, civId: civ.id });
        }
      }

      citizen.carrying = { kind: def.primaryGood, amount: rawHarvest, sourceDeposit: sourceResource };

      // Roll By-Products! (Hidden Diamonds/Rubies/Emeralds in Stone, Pearls in Fish, Milk/Leather/Dung/Fur/Wax from Animals!)
      if (def.byProducts) {
        for (const bp of def.byProducts) {
          if (bp.minSkill && skill < bp.minSkill) continue;
          const scaledChance = Math.min(0.95, bp.chance * (0.75 + skill / 140));
          if (rng.chance(scaledChance)) {
            addGood(settlement.goods, bp.good, bp.amount);
            if (bp.announce) {
              const gMeta = GOOD_BY_ID.get(bp.good);
              const msg = `${gMeta?.icon ?? '💎'} Seltener Fund! ${citizen.name} (${civ.name}) entdeckt ${gMeta?.label ?? bp.good} beim Abbau!`;
              pushMemory(state.chronicle, { year: state.year, icon: gMeta?.icon ?? '💎', text: msg }, 50);
              hooks.onTicker(gMeta?.icon ?? '💎', msg, tile, {
                citizenId: citizen.id,
                settlementId: settlement.id,
                civId: civ.id,
              });
              hooks.onMilestonePoints(3);
            }
          }
        }
        syncLegacyStockpile(settlement);
      }

      // Learning by Doing on every harvest (slow: ~1 generation to reach 30 %)!
      advanceMastery(state, civ, def.domain, 0.1, tile);
    } else {
      // Empty tile: NO infinite free food! Only desperate 1-unit foraging scrap when starving
      if (getTotalFood(settlement.goods) < 4 && tile.fertility > 0.45 && rng.chance(0.4)) {
        citizen.carrying = { kind: 'food', amount: 1 };
      }
    }
    citizen.state = 'idle';
    return;
  }

  if (citizen.state === 'explore') {
    if (citizen.role === 'scholar' || citizen.traits.includes('curious')) {
      settlement.stockpile.knowledge += 0.7 * researchMult;
      civ.epochProgress = Math.min(100, civ.epochProgress + 0.1 * researchMult);
    }
    citizen.state = 'idle';
  }
}
