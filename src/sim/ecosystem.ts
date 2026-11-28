import { getArtifactBonusesForCiv } from './artifacts';
import { getDecreeModifiersForCiv } from './decrees';
import { isMegaprojectCompleted } from './megaprojects';
import { WONDER_BY_ID } from './mythsAndWonders';
import { SeededRng } from './rng';
import { Tile, WorldState } from './types';
import { computeFertility } from './worldGen';

export interface EcosystemHooks {
  onTicker: (icon: string, text: string, tile: Tile | null) => void;
}

/**
 * Simulates planetary CO2, global warming / cooling, melting polar snow caps,
 * desertification of hot dry lowlands, and coastal sea-level rise at tipping points (+2.8 °C)!
 */
export function stepEcosystemYearly(
  state: WorldState,
  rng: SeededRng,
  hooks: EcosystemHooks,
  fuelCo2ByCiv?: Map<number, number>,
): void {
  // 1. Compute per-civ net CO2 emissions (factories, coal/oil fuels emit; solar, hydrogen & groves absorb)
  let totalEmissions = 0;
  let totalAbsorption = 0;

  for (const civ of state.civilizations) {
    let emit = 0;
    let absorb = 0;
    const dMod = getDecreeModifiersForCiv(state.activeDecrees, civ.id);
    const artBonus = getArtifactBonusesForCiv(state, civ);
    const hasPrism = state.artifacts.some((a) => a.id === 'prism_of_dawn' && a.ownerCivId === civ.id);
    const hasPrismTech = civ.derivedTechs.includes('prism_of_dawn');

    for (const st of state.settlements) {
      if (st.civId !== civ.id) continue;
      for (const b of st.buildings) {
        if (b === 'factory') emit += 7.5;
        if (b === 'workshop') emit += 1.2;
        if (b === 'skyscraper') emit += 1.2;
        if (b === 'solar_park') absorb += 6.5;
        if (b === 'dome') absorb += 4.5;
      }
    }
    if (civ.knownItems.includes('steam_valve')) emit += 1.8;

    // Phase 5: Fuel & Hydrogen CO2 feedback from real settlement consumption!
    const fuelNet = fuelCo2ByCiv?.get(civ.id) ?? 0;
    if (fuelNet > 0) emit += fuelNet;
    else if (fuelNet < 0) absorb += Math.abs(fuelNet);

    // Sustainable forestry (wood_craft >= 85%) acts as an extra carbon sink!
    if ((civ.mastery?.wood_craft ?? 0) >= 85) absorb += 2.5;

    // Clean energy modifiers (Prism of Dawn original = 100% zero-CO2; derived tech = -30%; Nature decree = -40%)
    if (hasPrism) emit = 0;
    else if (hasPrismTech) emit *= 0.7;
    if (artBonus.co2Reduction > 0) absorb += artBonus.co2Reduction;
    if (dMod.forestRegrowBonus > 1.2) emit *= 0.6;
    emit *= dMod.co2Mult;
    if (isMegaprojectCompleted(state, 'dyson_swarm')) emit *= 0.5;

    // Eco Arboretum wonder absorbs massive CO2!
    for (const w of state.wonders) {
      if (w.civId === civ.id && w.progress >= 100) {
        const meta = WONDER_BY_ID.get(w.id);
        if (meta?.co2ReductionPerYear) absorb += meta.co2ReductionPerYear;
      }
    }

    civ.annualCo2Net = Number((emit - absorb).toFixed(1));
    totalEmissions += emit;
    totalAbsorption += absorb;
  }

  // Natural planetary forest & sacred grove carbon sink
  let forestTiles = 0;
  let sacredGroves = 0;
  for (const t of state.tiles) {
    if (t.biome === 'forest' || t.resource === 'forest') forestTiles++;
    if (t.landmark === 'sacred_grove') sacredGroves++;
  }
  const naturalSink = Math.min(18, forestTiles * 0.014 + sacredGroves * 2.5);

  const prevDelta = state.globalTempDelta;
  const netDeltaCo2 = totalEmissions - totalAbsorption - naturalSink * 0.35;
  // Gentle reversion toward 280 ppm when net emissions are negative
  const nextCo2 = Math.max(240, Math.min(720, state.globalCo2 + netDeltaCo2));
  state.globalCo2 = Number(nextCo2.toFixed(1));
  state.globalTempDelta = Number(Math.max(-1.5, (state.globalCo2 - 280) / 55).toFixed(2));

  // Update tile pollution gently around factory settlements
  for (const st of state.settlements) {
    const factories = st.buildings.filter((b) => b === 'factory').length;
    const solars = st.buildings.filter((b) => b === 'solar_park' || b === 'dome').length;
    const stTile = state.tiles[st.tileId];
    const targetPoll = Math.max(0, Math.min(1, factories * 0.28 - solars * 0.18));
    stTile.pollution += (targetPoll - stTile.pollution) * 0.35;
    if (Math.abs(targetPoll - stTile.pollution) > 0.05) {
      state.dirtyTiles.add(stTile.id);
    }
  }

  // Climate Tipping Point Warnings & Visible Map Changes!
  if (prevDelta < 1.5 && state.globalTempDelta >= 1.5) {
    hooks.onTicker(
      '🌡️',
      `Klima-Warnung (+${state.globalTempDelta.toFixed(1)} °C · ${Math.round(state.globalCo2)} ppm CO₂): Polkappen beginnen zu tauen!`,
      null,
    );
  }
  if (prevDelta < 2.8 && state.globalTempDelta >= 2.8) {
    hooks.onTicker(
      '🌊',
      `Klima-Kipppunkt (+${state.globalTempDelta.toFixed(1)} °C): Der Meeresspiegel steigt und bedroht flache Küsten!`,
      null,
    );
  }

  // Visible melt / desertification / coastal flooding when globalTempDelta is high
  if (state.globalTempDelta >= 1.5) {
    let changed = 0;
    for (const t of state.tiles) {
      if (changed >= 6) break;
      if (t.biome === 'snow' && t.settlementId === null && rng.chance(0.015 * state.globalTempDelta)) {
        t.biome = 'tundra';
        t.fertility = computeFertility('tundra', t.moisture, t.temperature + state.globalTempDelta);
        state.dirtyTiles.add(t.id);
        changed++;
      } else if (
        t.biome === 'grassland' &&
        t.moisture < 0.38 &&
        t.settlementId === null &&
        Math.abs(t.center.y) < 0.45 &&
        rng.chance(0.01 * state.globalTempDelta)
      ) {
        t.biome = 'savanna';
        t.moisture = Math.max(0.08, t.moisture - 0.08);
        t.fertility = computeFertility('savanna', t.moisture, t.temperature + state.globalTempDelta);
        state.dirtyTiles.add(t.id);
        changed++;
      } else if (
        state.globalTempDelta >= 2.8 &&
        t.biome === 'beach' &&
        t.elevation < 0.032 &&
        t.settlementId === null &&
        rng.chance(0.04)
      ) {
        t.isWater = true;
        t.biome = 'ocean';
        t.elevation = -0.04;
        t.resource = 'none';
        state.dirtyTiles.add(t.id);
        changed++;
      }
    }
  }
}
