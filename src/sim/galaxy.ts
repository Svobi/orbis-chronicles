import { INTERSTELLAR_BODY_IDS } from './celestial';
import { SpaceHooks, pushSpaceMemory } from './colonies';
import { SeededRng } from './rng';
import { AlienPower, CelestialBodyId, StarSystem, WorldState } from './types';

export const HOME_SYSTEM_ID = 'sol_home';

interface SystemDef {
  id: string;
  name: string;
  baseLy: number;
  starColor: string;
  starType: StarSystem['starType'];
  bodyIds: CelestialBodyId[];
  ownerAlienId: number | null;
  description: string;
}

const NEIGHBOR_DEFS: SystemDef[] = [
  {
    id: 'sys_vael',
    name: 'Vael-System',
    baseLy: 4.2,
    starColor: '#5eead4',
    starType: 'cyan_emerald',
    bodyIds: ['xeno_vael'],
    ownerAlienId: null,
    description: 'Ein cyan-smaragdener Stern mit der Kristall- und Reliktwelt Xeno-Vael.',
  },
  {
    id: 'sys_velari',
    name: 'Velari-Handelsstern',
    baseLy: 6.8,
    starColor: '#f5b942',
    starType: 'gold_giant',
    bodyIds: ['velari_haven'],
    ownerAlienId: 1,
    description: 'Ein warmer Goldriese — Heimat und Basar der Velari-Gilde.',
  },
  {
    id: 'sys_lithari',
    name: 'Lithari-Resonanz',
    baseLy: 9.4,
    starColor: '#a78bfa',
    starType: 'violet_crystal',
    bodyIds: ['lithari_spire'],
    ownerAlienId: 2,
    description: 'Ein violetter Kristallstern, dessen Licht im Chor der Lithari schwingt.',
  },
  {
    id: 'sys_frontier',
    name: "Krr'ath-Rand / Custodes-Sektor",
    baseLy: 12.5,
    starColor: '#f87171',
    starType: 'crimson_binary',
    bodyIds: ['custodes_vault'],
    ownerAlienId: 3,
    description: "Ein karmesin-silberner Doppelstern: von den Custodes bewacht, von der Krr'ath-Hegemonie beansprucht.",
  },
];

type AlienDef = Omit<AlienPower, 'contactedByCivIds' | 'tradeCount' | 'temperament' | 'fleetStrength'> & {
  temperament: AlienPower['temperament'];
  fleetStrength: number;
};

const ALIEN_DEFS: AlienDef[] = [
  {
    id: 1,
    name: 'Velari-Gilde',
    archetype: 'traders',
    homeSystemId: 'sys_velari',
    controlledBodyIds: ['velari_haven'],
    color: '#f5b942',
    icon: '🛸',
    description: 'Freundliche Händler-Nomaden, die irdische Delikatessen und Kunstwerke über alles lieben.',
    techLevel: 8,
    fleetStrength: 30,
    wants: ['cheese', 'honey', 'porcelain', 'jewelry'],
    offers: ['xeno_luxury', 'exotic_matter'],
    temperament: { trust: 0.75, aggression: 0.1, curiosity: 0.8 },
  },
  {
    id: 2,
    name: 'Lithari Kristall-Chor',
    archetype: 'crystal_choir',
    homeSystemId: 'sys_lithari',
    controlledBodyIds: ['lithari_spire'],
    color: '#a78bfa',
    icon: '🔷',
    description: 'Ein kristallines Kollektiv, das Mythen, Wunder und Meisterwerke als Resonanz einer Seele hört.',
    techLevel: 9,
    fleetStrength: 45,
    wants: ['dark_crystal', 'paper', 'lenses'],
    offers: ['alien_alloy', 'terraform_seed'],
    temperament: { trust: 0.5, aggression: 0.15, curiosity: 0.9 },
  },
  {
    id: 3,
    name: 'Custodes Maschinen-Wächter',
    archetype: 'machine_wardens',
    homeSystemId: 'sys_frontier',
    controlledBodyIds: ['custodes_vault'],
    color: '#67d4f1',
    icon: '⚙️',
    description: 'Uralte Wächter-Maschinen, die junge Völker nach Ökologie und Friedfertigkeit beurteilen.',
    techLevel: 10,
    fleetStrength: 80,
    wants: ['terraform_seed', 'medicine', 'hydrogen'],
    offers: ['quantum_core', 'exotic_matter'],
    temperament: { trust: 0.35, aggression: 0.2, curiosity: 0.5 },
  },
  {
    id: 4,
    name: "Krr'ath-Hegemonie",
    archetype: 'dominion',
    homeSystemId: 'sys_frontier',
    controlledBodyIds: ['custodes_vault'],
    color: '#f87171',
    icon: '⚔️',
    description: 'Ein territoriales Kriegerimperium, das nur Stärke respektiert — und Titan begehrt.',
    techLevel: 8,
    fleetStrength: 60,
    wants: ['lunar_titanium', 'hull_plating'],
    offers: ['exotic_matter', 'alien_alloy'],
    temperament: { trust: 0.2, aggression: 0.8, curiosity: 0.3 },
  },
];

/** Neighbor systems in discovery order (nearest first). */
export const NEIGHBOR_SYSTEM_IDS = NEIGHBOR_DEFS.map((d) => d.id);

/**
 * Deterministically generates the home system plus 4 neighbor star systems (seeded positions & distances
 * around the home star at the origin) and the 4 living alien powers (seeded temperament & fleet jitter).
 */
export function generateGalaxy(seed: number): { starSystems: StarSystem[]; alienPowers: AlienPower[] } {
  const rng = new SeededRng(seed ^ 0x67616c61);
  const home: StarSystem = {
    id: HOME_SYSTEM_ID,
    name: 'Heimatsystem',
    pos: { x: 0, y: 0, z: 0 },
    starColor: '#ffc861',
    starType: 'yellow_dwarf',
    distanceLy: 0,
    discovered: true,
    scanProgress: 100,
    bodyIds: [],
    ownerAlienId: null,
    description: 'Deine Heimatsonne mit Startplanet, Mond und den Welten des inneren Systems.',
  };
  const baseAngle = rng.range(0, Math.PI * 2);
  const neighbors = NEIGHBOR_DEFS.map((d, i): StarSystem => {
    const distanceLy = Number((d.baseLy + rng.range(-0.25, 0.25)).toFixed(1));
    const angle = baseAngle + i * 1.75 + rng.range(-0.3, 0.3);
    const tilt = rng.range(-0.12, 0.12);
    const flat = distanceLy * Math.cos(tilt);
    return {
      id: d.id,
      name: d.name,
      pos: {
        x: Number((Math.cos(angle) * flat).toFixed(3)),
        y: Number((distanceLy * Math.sin(tilt)).toFixed(3)),
        z: Number((Math.sin(angle) * flat).toFixed(3)),
      },
      starColor: d.starColor,
      starType: d.starType,
      distanceLy,
      discovered: false,
      scanProgress: 0,
      bodyIds: [...d.bodyIds],
      ownerAlienId: d.ownerAlienId,
      description: d.description,
    };
  });
  const alienPowers = ALIEN_DEFS.map(
    (a): AlienPower => ({
      ...a,
      controlledBodyIds: [...a.controlledBodyIds],
      wants: [...a.wants],
      offers: [...a.offers],
      fleetStrength: Math.round(a.fleetStrength * rng.range(0.9, 1.1)),
      temperament: {
        trust: Number(Math.min(1, Math.max(0, a.temperament.trust + rng.range(-0.05, 0.05))).toFixed(2)),
        aggression: Number(Math.min(1, Math.max(0, a.temperament.aggression + rng.range(-0.05, 0.05))).toFixed(2)),
        curiosity: Number(Math.min(1, Math.max(0, a.temperament.curiosity + rng.range(-0.05, 0.05))).toFixed(2)),
      },
      contactedByCivIds: [],
      tradeCount: 0,
    }),
  );
  return { starSystems: [home, ...neighbors], alienPowers };
}

/** Star system containing a body (every non-interstellar body orbits the home star). */
export function getSystemOfBody(state: WorldState, bodyId: CelestialBodyId): StarSystem | null {
  const sys = state.starSystems.find((s) => s.bodyIds.includes(bodyId));
  if (sys) return sys;
  if (INTERSTELLAR_BODY_IDS.includes(bodyId)) return null;
  return state.starSystems.find((s) => s.id === HOME_SYSTEM_ID) ?? null;
}

/** Light years between the star systems of two bodies (0 inside the same system). */
export function getJumpDistanceLy(state: WorldState, fromBodyId: CelestialBodyId, toBodyId: CelestialBodyId): number {
  const a = getSystemOfBody(state, fromBodyId);
  const b = getSystemOfBody(state, toBodyId);
  if (!a || !b || a.id === b.id) return 0;
  return Number(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z).toFixed(2));
}

/** Aliens living in a star system (the frontier hosts both Custodes and the Krr'ath). */
export function getAliensInSystem(state: WorldState, systemId: string): AlienPower[] {
  return state.alienPowers.filter((a) => a.homeSystemId === systemId);
}

/** Next undiscovered neighbor system (nearest first). */
export function getNextUndiscoveredSystem(state: WorldState): StarSystem | null {
  return (
    NEIGHBOR_SYSTEM_IDS.map((id) => state.starSystems.find((s) => s.id === id)).find((s) => s !== undefined && !s.discovered) ??
    null
  );
}

/** Marks a neighbor system discovered and maps its worlds (visitable in the body switcher). */
export function discoverStarSystem(state: WorldState, system: StarSystem, hooks: SpaceHooks, discovererLabel: string): boolean {
  if (system.discovered) return false;
  system.discovered = true;
  system.scanProgress = 100;
  for (const id of system.bodyIds) hooks.discoverBody(id);
  const aliens = getAliensInSystem(state, system.id);
  const signal = aliens.length > 0 ? ' Fremde Signale antworten aus dem System!' : '';
  const msg = `🌌 ${discovererLabel} entdeckt das ${system.name} (${system.distanceLy} Lj)!${signal} (+25 ⚡)`;
  pushSpaceMemory(state.chronicle, { year: state.year, icon: '🌌', text: msg }, 50);
  hooks.onTicker('🌌', msg, null);
  hooks.onWorldPoints(25);
  hooks.onSoundCue('milestone');
  return true;
}

/**
 * Yearly deep-space discovery: the first Epoch-8 civilization spots the Vael system right away;
 * afterwards Lunar Observatories (once Ares-IV, Pyros & Kryos-II are mapped) and every Epoch-8+ civ's
 * sensors scan toward the next neighbor star.
 */
export function stepGalaxyDiscoveryYearly(state: WorldState, hooks: SpaceHooks): void {
  const target = getNextUndiscoveredSystem(state);
  if (!target) return;
  const interstellarCivs = state.civilizations.filter((c) => c.epoch >= 8);
  if (target.id === 'sys_vael' && interstellarCivs.length > 0) {
    discoverStarSystem(state, target, hooks, `${interstellarCivs[0].name}s Tiefraum-Teleskop`);
    return;
  }
  const homeExosMapped = ['ares_exo', 'pyros', 'kryos_ii'].every(
    (id) => state.celestialBodies.find((b) => b.id === id)?.discovered,
  );
  const observatories = homeExosMapped ? state.colonies.filter((c) => c.buildings.includes('lunar_observatory')).length : 0;
  const gain = Math.min(30, interstellarCivs.length * 9 + observatories * 3);
  if (gain <= 0) return;
  target.scanProgress = Math.min(100, Number((target.scanProgress + gain).toFixed(1)));
  if (target.scanProgress >= 100) {
    const label = interstellarCivs[0]?.name ? `${interstellarCivs[0].name}s Tiefraum-Scan` : 'Das Mond-Observatorium';
    discoverStarSystem(state, target, hooks, label);
  }
}
