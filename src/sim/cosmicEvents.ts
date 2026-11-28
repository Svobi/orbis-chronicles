import { getArtifactBonusesForCiv } from './artifacts';
import { gainCardDiscovery } from './cards';
import { addGood, getGood } from './data/economyCatalog';
import { syncLegacyStockpile } from './production';
import { SeededRng } from './rng';
import {
  Civilization,
  CrashedShip,
  HistorySnapshot,
  MemoryEntry,
  MeteorSite,
  ShipPayloadKind,
  Tile,
  WorldRuin,
  WorldState,
} from './types';
import { dot3 } from './vec3';

function pushMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 50): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

const ALIEN_TECH_NAMES = [
  'Bio-Sporen-Filter (−20 % CO₂ & +Gesundheit)',
  'Fremd-Legierung (+15 % Bau- & Arbeitstempo)',
  'Schwebefeld-Gleiter (+18 % Marsch- & Handelstempo)',
];

const METEOR_RESOURCE_NAMES = ['Sternen-Erz', 'Luminit-Splitter', 'Kometen-Titan'];

const METEOR_TECH_NAMES = [
  'Sternenstahl-Werkzeuge (+20 % Abbau & Handwerk)',
  'Luminit-Linsen (+20 % Forschung & Energie)',
  'Graviton-Kompass (+18 % Handel & Navigation)',
];

export interface CosmicEventHooks {
  onEffect: (
    kind: 'terraform' | 'sacrifice' | 'skirmish' | 'gift',
    tile: Tile,
    color: string,
    duration?: number,
  ) => void;
  onTicker: (icon: string, text: string, tile: Tile | null, extra?: { tileId?: number; civId?: number }) => void;
  onSoundCue: (cue: 'terraform' | 'milestone' | 'gift' | 'sacrifice') => void;
  onSpawnAliens: (tile: Tile, stance: 'friendly' | 'hostile') => Civilization;
  onWorldPoints: (delta: number) => void;
}

function findFreeLandTile(state: WorldState, rng: SeededRng): Tile | null {
  const candidates = state.tiles.filter(
    (t) =>
      !t.isWater &&
      t.settlementId === null &&
      t.landmark === 'none' &&
      !state.wonders.some((w) => w.tileId === t.id),
  );
  if (candidates.length === 0) return null;

  // Prefer tiles somewhat near inhabited areas so players & civs actually discover them!
  if (state.settlements.length > 0) {
    const near = candidates.filter((t) =>
      state.settlements.some((s) => {
        const d = dot3(t.center, state.tiles[s.tileId].center);
        return d > 0.85 && d < 0.992;
      }),
    );
    if (near.length > 0) return rng.pick(near);
  }
  return rng.pick(candidates);
}

/** Triggers a rare UFO / Spaceship Crash with balanced surprise payload! */
export function triggerSpaceshipCrash(
  state: WorldState,
  rng: SeededRng,
  nextId: number,
  hooks: CosmicEventHooks,
  forcedPayload?: ShipPayloadKind,
): CrashedShip | null {
  const tile = findFreeLandTile(state, rng);
  if (!tile) return null;

  const payloads: ShipPayloadKind[] = ['alien_tech', 'spore_plague', 'friendly_aliens', 'hostile_aliens'];
  const payload = forcedPayload ?? rng.pick(payloads);
  const techName = payload === 'alien_tech' ? rng.pick(ALIEN_TECH_NAMES) : null;

  tile.landmark = 'crashed_ship';
  state.dirtyTiles.add(tile.id);

  const ship: CrashedShip = {
    id: nextId,
    tileId: tile.id,
    pos: { ...tile.center },
    crashedYear: state.year,
    payload,
    techName,
    investigatedByCivId: null,
    studyProgress: 0,
    resolved: false,
  };
  state.crashedShips.push(ship);

  hooks.onEffect('skirmish', tile, '#38bdf8', 2.4);
  hooks.onSoundCue('terraform');

  if (payload === 'friendly_aliens' || payload === 'hostile_aliens') {
    const alienCiv = hooks.onSpawnAliens(tile, payload === 'friendly_aliens' ? 'friendly' : 'hostile');
    ship.resolved = true;
    const tone =
      payload === 'friendly_aliens'
        ? `Freundliche Gestrandete (${alienCiv.name}) bergen Vorräte und suchen friedlichen Kontakt!`
        : `Feindselige Raumfahrer (${alienCiv.name}) sichern die Absturzstelle — Nachbarn sollten wachsam sein!`;
    const msg = `🛸 Raumschiff-Absturz! ${tone}`;
    pushMemory(state.chronicle, { year: state.year, icon: '🛸', text: msg });
    hooks.onTicker('🛸', msg, tile, { tileId: tile.id, civId: alienCiv.id });
  } else if (payload === 'spore_plague') {
    state.activePlagueYears = Math.max(state.activePlagueYears, 4);
    // Gently infect a handful of nearby citizens (never wipes out a civ!)
    let infected = 0;
    for (const c of state.citizens) {
      if (infected >= 5) break;
      if (dot3(c.pos, tile.center) > 0.78) {
        c.infectedYears = 3;
        c.thought = 'Seltsamer glühender Staub aus dem Himmelswrack lässt mich frösteln…';
        infected++;
      }
    }
    const msg = `🛸 Raumschiff-Absturz! Fremde Sporen entweichen dem Wrack und lösen eine milde Seuche aus (Medizin & Intelligenz helfen!).`;
    pushMemory(state.chronicle, { year: state.year, icon: '🦠', text: msg });
    hooks.onTicker('🦠', msg, tile, { tileId: tile.id });
  } else {
    const msg = `🛸 Raumschiff-Absturz! Ein glühendes Wrack birgt fremde Technologie — intelligente Völker (Int. ≥ 32) können daraus lernen!`;
    pushMemory(state.chronicle, { year: state.year, icon: '🛸', text: msg });
    hooks.onTicker('🛸', msg, tile, { tileId: tile.id });
  }

  return ship;
}

/** Triggers a Meteor Impact leaving a 3D crater & strictly finite new special resource! */
export function triggerMeteorImpact(
  state: WorldState,
  rng: SeededRng,
  nextId: number,
  hooks: CosmicEventHooks,
): MeteorSite | null {
  const tile = findFreeLandTile(state, rng);
  if (!tile) return null;

  const initialAmount = rng.int(350, 450);
  const resourceName = rng.pick(METEOR_RESOURCE_NAMES);
  tile.landmark = 'meteor_crater';
  tile.resource = 'starmetal';
  tile.resourceAmount = initialAmount;
  state.dirtyTiles.add(tile.id);

  const site: MeteorSite = {
    id: nextId,
    tileId: tile.id,
    pos: { ...tile.center },
    impactYear: state.year,
    resourceName,
    initialAmount,
    researchedByCivIds: [],
    researchProgressByCiv: {},
  };
  state.meteorSites.push(site);

  hooks.onEffect('terraform', tile, '#e879f9', 2.4);
  hooks.onSoundCue('terraform');
  const msg = `☄️ Meteoriten-Einschlag! Ein Krater legt begrenztes ${resourceName} (${initialAmount} Einheiten) frei — kluge Völker (Int. ≥ 30) können neue Technologien daraus erforschen!`;
  pushMemory(state.chronicle, { year: state.year, icon: '☄️', text: msg });
  hooks.onTicker('☄️', msg, tile, { tileId: tile.id });
  return site;
}

/** Seeds an ancient overgrown ruin for future archaeologists to excavate. */
export function createAncientRuin(
  state: WorldState,
  tile: Tile,
  originalName: string,
  loreSummary: string,
  nextId: number,
): WorldRuin {
  tile.landmark = 'ancient_ruin';
  state.dirtyTiles.add(tile.id);
  const ruin: WorldRuin = {
    id: nextId,
    tileId: tile.id,
    pos: { ...tile.center },
    originalName,
    abandonedYear: state.year,
    loreSummary,
    excavationProgress: 0,
    excavatedByCivId: null,
  };
  state.ruins.push(ruin);
  return ruin;
}

/** Captures a compact time-capsule snapshot for the Planet Museum's history graphs & timeline! */
export function captureHistorySnapshot(state: WorldState, customHeadline?: string): HistorySnapshot {
  const maxEpoch =
    state.civilizations.length > 0
      ? Math.max(...state.civilizations.map((c) => c.epoch))
      : 0;
  const latestEvent = state.chronicle[0]?.text ?? `Jahr ${state.year} auf ${state.planetName}`;
  const snap: HistorySnapshot = {
    year: state.year,
    population: state.citizens.length,
    civCount: state.civilizations.length,
    settlementCount: state.settlements.length,
    maxEpoch,
    globalCo2: state.globalCo2,
    globalTempDelta: state.globalTempDelta,
    worldPoints: Math.floor(state.worldPoints),
    headline: customHeadline ?? latestEvent,
  };
  state.historySnapshots.push(snap);
  if (state.historySnapshots.length > 60) {
    state.historySnapshots.shift();
  }
  return snap;
}

/**
 * Annual progression for Cosmic Events, Spore Plague recovery, Meteor finite resource research,
 * and Archaeology / Ruin excavations!
 */
export function stepCosmicAndRuinsYearly(
  state: WorldState,
  rng: SeededRng,
  nextIdFn: () => number,
  hooks: CosmicEventHooks,
): void {
  // 1. Tick down Golden Age & Spore Plague
  if (state.activeGoldenAgeYears > 0) {
    state.activeGoldenAgeYears = Math.max(0, state.activeGoldenAgeYears - 1);
  }
  if (state.activePlagueYears > 0) {
    state.activePlagueYears = Math.max(0, state.activePlagueYears - 1);
    for (const c of state.citizens) {
      if ((c.infectedYears ?? 0) > 0) {
        const civ = state.civilizations.find((x) => x.id === c.civId);
        const st = state.settlements.find((s) => s.id === c.settlementId);
        const hasRealMed = st ? getGood(st.goods, 'medicine') >= 1 : false;
        const hasSoap = st ? getGood(st.goods, 'soap') >= 1 : false;
        const hasMedicine =
          hasRealMed ||
          hasSoap ||
          c.equipment.includes('herbal_book') ||
          Boolean(civ && (civ.derivedTechs.includes('crown_of_silence') || getArtifactBonusesForCiv(state, civ).maxAgeBonus >= 8)) ||
          (civ?.intelligence ?? 0) >= 45;
        if (hasRealMed && st) addGood(st.goods, 'medicine', -0.5);
        c.infectedYears = Math.max(0, (c.infectedYears ?? 0) - (hasMedicine ? 2 : 1));
        c.needs.health = Math.max(25, c.needs.health - (hasMedicine ? 5 : 14));
      }
    }
    if (state.activePlagueYears === 0) {
      hooks.onTicker('💚', 'Die fremde Sporen-Seuche ist überstanden — die Völker sind abgehärtet!', null);
    }
  }

  // 2. Study Crashed Ship Alien Tech (requires Intelligence >= 32!)
  for (const ship of state.crashedShips) {
    if (ship.resolved || ship.payload !== 'alien_tech' || !ship.techName) continue;
    const shipTile = state.tiles[ship.tileId];
    // Find nearest non-alien civ with settlement reasonably close
    let nearestCiv: Civilization | null = null;
    let bestDot = 0.72;
    for (const st of state.settlements) {
      const civ = state.civilizations.find((c) => c.id === st.civId && !c.isAlien);
      if (!civ) continue;
      const d = dot3(shipTile.center, state.tiles[st.tileId].center);
      if (d > bestDot) {
        bestDot = d;
        nearestCiv = civ;
      }
    }
    if (!nearestCiv) continue;
    ship.investigatedByCivId = nearestCiv.id;
    if (nearestCiv.intelligence < 32) continue;

    const gain = 26 + (nearestCiv.intelligence - 32) * 0.5;
    ship.studyProgress = Math.min(100, ship.studyProgress + gain);
    if (ship.studyProgress >= 100) {
      ship.resolved = true;
      if (!nearestCiv.alienTechs.includes(ship.techName)) {
        nearestCiv.alienTechs.push(ship.techName);
      }
      // Phase 6B: studying alien wreckage gives a 10 % head start in Xeno-Technologie
      nearestCiv.mastery.xeno_craft = Math.max(nearestCiv.mastery.xeno_craft ?? 0, 10);
      hooks.onWorldPoints(16);
      hooks.onEffect('sacrifice', shipTile, '#38bdf8', 2.0);
      hooks.onSoundCue('milestone');
      const msg = `🛸 ${nearestCiv.name} entschlüsselt Alien-Technologie aus dem Wrack: ${ship.techName}! (+16 ⚡)`;
      pushMemory(state.chronicle, { year: state.year, icon: '🛸', text: msg });
      hooks.onTicker('🛸', msg, shipTile, { tileId: shipTile.id, civId: nearestCiv.id });
    }
  }

  // 3. Finite Meteor Resource Extraction & Intelligence-gated Research (>= 30)!
  for (const site of state.meteorSites) {
    const tile = state.tiles[site.tileId];
    if (tile.resourceAmount <= 0) continue;

    for (const st of state.settlements) {
      const civ = state.civilizations.find((c) => c.id === st.civId);
      if (!civ) continue;
      if (dot3(tile.center, state.tiles[st.tileId].center) < 0.8) continue;

      // Consume finite meteor stock slowly
      const mined = Math.min(tile.resourceAmount, 8);
      tile.resourceAmount = Math.max(0, tile.resourceAmount - mined);
      addGood(st.goods, 'starmetal', Math.round(mined * 0.6));
      syncLegacyStockpile(st);

      if (civ.intelligence >= 30 && !site.researchedByCivIds.includes(civ.id)) {
        const prev = site.researchProgressByCiv[civ.id] ?? 0;
        const next = Math.min(100, prev + 32 + (civ.intelligence - 30) * 0.4);
        site.researchProgressByCiv[civ.id] = Number(next.toFixed(1));
        if (next >= 100) {
          site.researchedByCivIds.push(civ.id);
          const tech = rng.pick(METEOR_TECH_NAMES);
          if (!civ.meteorTechs.includes(tech)) civ.meteorTechs.push(tech);
          hooks.onWorldPoints(15);
          hooks.onEffect('gift', tile, '#e879f9', 1.9);
          hooks.onSoundCue('milestone');
          const msg = `☄️ ${civ.name} erforscht aus dem begrenzten ${site.resourceName}: ${tech}! (+15 ⚡)`;
          pushMemory(state.chronicle, { year: state.year, icon: '☄️', text: msg });
          hooks.onTicker('☄️', msg, tile, { tileId: tile.id, civId: civ.id });
        }
      }
      if (tile.resourceAmount === 0) {
        state.dirtyTiles.add(tile.id);
        hooks.onTicker('☄️', `Das seltene ${site.resourceName} im Krater ist vollständig abgebaut!`, tile, {
          tileId: tile.id,
        });
        break;
      }
    }
  }

  // 4. Archaeology: Excavating Overgrown Ruins!
  for (const ruin of state.ruins) {
    if (ruin.excavationProgress >= 100) continue;
    const ruinTile = state.tiles[ruin.tileId];
    for (const st of state.settlements) {
      const civ = state.civilizations.find((c) => c.id === st.civId);
      if (!civ) continue;
      if (dot3(ruinTile.center, state.tiles[st.tileId].center) < 0.82) continue;
      const scholars = state.citizens.filter((c) => c.settlementId === st.id && c.role === 'scholar').length;
      ruin.excavationProgress = Math.min(100, ruin.excavationProgress + 20 + scholars * 8);
      if (ruin.excavationProgress >= 100) {
        ruin.excavatedByCivId = civ.id;
        gainCardDiscovery(state, civ, 15);
        st.stockpile.knowledge += 24;
        civ.intelligence = Math.min(100, civ.intelligence + 5);
        hooks.onWorldPoints(15);
        hooks.onEffect('gift', ruinTile, '#fbbf24', 2.0);
        hooks.onSoundCue('milestone');
        const msg = `🏺 Archäologie: ${civ.name} gräbt die Ruinen von ${ruin.originalName} aus — „${ruin.loreSummary}“ (+15 ⚡)!`;
        pushMemory(state.chronicle, { year: state.year, icon: '🏺', text: msg });
        hooks.onTicker('🏺', msg, ruinTile, { tileId: ruinTile.id, civId: civ.id });
      }
      break;
    }
  }

  // 5. Rare organic Cosmic Random Events (balanced frequency, never spammed!)
  if (state.civilizations.length > 0 && state.year >= 5) {
    const roll = rng.next();
    if (roll < 0.045 && state.crashedShips.length < 3) {
      triggerSpaceshipCrash(state, rng, nextIdFn(), hooks);
    } else if (roll >= 0.045 && roll < 0.1 && state.meteorSites.length < 4) {
      triggerMeteorImpact(state, rng, nextIdFn(), hooks);
    } else if (roll >= 0.1 && roll < 0.14 && state.activeGoldenAgeYears === 0) {
      state.activeGoldenAgeYears = 2;
      hooks.onWorldPoints(12);
      const msg = `🌌 Polarlicht-Jahr & Goldenes Zeitalter über ${state.planetName}! (+Moral & +30 % ⚡ für 2 Jahre)`;
      pushMemory(state.chronicle, { year: state.year, icon: '🌌', text: msg });
      hooks.onTicker('🌌', msg, null);
      hooks.onSoundCue('milestone');
    }
  }

  // 6. Auto-capture Planet Museum time-capsule snapshot every 5 game years!
  if (state.year % 5 === 0) {
    captureHistorySnapshot(state);
  }
}
