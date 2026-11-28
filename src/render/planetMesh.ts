import * as THREE from 'three';
import { getCivPrayerRadiusTiles } from '../sim/cards';
import { WorldEngine } from '../sim/engine';
import { Biome, OverlayMode, ResourceType, Tile, WorldActionId } from '../sim/types';
import { buildGeodesicSphere } from '../sim/geodesic';
import { Vec3, norm3 } from '../sim/vec3';
import { PLANET_RADIUS, getPlanetRadius, getTileCenterRadius, getTileSurfaceRadius } from '../sim/worldGen';

const OCEAN_RADIUS = PLANET_RADIUS - 0.015;
const UP_Y = new THREE.Vector3(0, 1, 0);

const BIOME_COLORS: Record<Biome, number> = {
  deep_ocean: 0x0f3b6c,
  ocean: 0x1b6ca8,
  beach: 0xe6d39c,
  grassland: 0x62b85c,
  forest: 0x34874d,
  savanna: 0xb9b859,
  desert: 0xe2be74,
  tundra: 0x8ea493,
  snow: 0xeaf4fc,
  mountain: 0x8c939e,
  volcanic: 0x4b4248,
  lunar_regolith: 0xbec6d2,
  lunar_maria: 0x667080,
  lunar_crater: 0x8e98a8,
  // Phase 6B exoplanet palettes
  ares_rust: 0xb5532e,
  pyros_basalt: 0x3a2a2c,
  kryos_ice: 0xcfe6f5,
};

const COLOR_SNOW = new THREE.Color(0xeff7ff);
const COLOR_AUTUMN_FOREST = new THREE.Color(0xd97b29);
/** Observatory ice-blue (#67d4f1) used for the prayer-radius glow. */
const COLOR_PRAYER_ICE = new THREE.Color(0x67d4f1);
const PRAYER_TINT = 0.16;
const PRAYER_LINE_LIFT = 1.006;
const COLOR_AUTUMN_GRASS = new THREE.Color(0xcba142);
const COLOR_SPRING_LIFT = new THREE.Color(0x88e67e);
const COLOR_ROAD = new THREE.Color(0xb89364);
const COLOR_PLAZA = new THREE.Color(0xe0caa0);
const COLOR_CITY_BOUNDARY_IVORY = new THREE.Color(0xf8ecd1);
const CITY_LINE_LIFT = 0.038;
const COLOR_GROVE = new THREE.Color(0x2cd48f);
const COLOR_LAKE = new THREE.Color(0x38bdf8);
const COLOR_VOLCANO_TOP = new THREE.Color(0x5c3636);
const COLOR_CRASHED_SHIP = new THREE.Color(0x334155);
const COLOR_METEOR_CRATER = new THREE.Color(0x4c1d4f);
const COLOR_ANCIENT_RUIN = new THREE.Color(0x788270);
const COLOR_STARMETAL = new THREE.Color(0xc026d3);
const COLOR_SALT_CRUST = new THREE.Color(0xf1f5f9);
const COLOR_CLAY_BANK = new THREE.Color(0xc26d3a);
const COLOR_FRESHWATER_SPRING = new THREE.Color(0x2dd4bf);
const COLOR_OIL_POOL = new THREE.Color(0x1e1b2e);
const COLOR_HELIUM3_GLOW = new THREE.Color(0x22d3ee);
const COLOR_LUNAR_TITANIUM = new THREE.Color(0xa5b4fc);
const COLOR_WATER_ICE = new THREE.Color(0xe0f2fe);
const COLOR_DARK_CRYSTAL = new THREE.Color(0x4f46e5);
/** Where the distant Startplanet hangs in the Moon's sky (Earthrise) */
const HOMEWORLD_SKY_POS = new THREE.Vector3(-34, 17, -42);
const HOMEWORLD_SKY_RADIUS = 4.2;

const RESOURCE_OVERLAY_COLORS: Record<Exclude<ResourceType, 'none'>, number> = {
  // Water & Plants
  freshwater: 0x38bdf8,
  forest: 0x16a34a,
  berries: 0xf43f5e,
  herbs: 0x10b981,
  fiber: 0xa3e635,
  // Living Animal Herds & Fauna
  cattle: 0xfbbf24,
  sheep: 0xfef08a,
  wild_game: 0xf59e0b,
  horses: 0xfbbf24,
  bees: 0xfde047,
  fish: 0x06b6d4,
  // Earth, Stone & Minerals
  salt: 0xf8fafc,
  clay: 0xd97706,
  stone: 0xcbd5e1,
  quartz: 0xc084fc,
  // Metals, Fuels & Cosmic
  copper: 0xf97316,
  iron: 0x94a3b8,
  gold: 0xfacc15,
  coal: 0x64748b,
  oil: 0x4338ca,
  crystal: 0xc084fc,
  starmetal: 0xe879f9,
  helium3: 0x22d3ee,
  lunar_titanium: 0xa5b4fc,
  water_ice: 0xbae6fd,
  dark_crystal: 0x6366f1,
  xeno_relic: 0x34d399,
  exotic_matter: 0xd946ef,
};

const DEPOSIT_RARITY_COLORS: readonly number[] = [
  0xffffff,
  0x22c55e, // Stufe 1: Selten (Grün)
  0x38bdf8, // Stufe 2: Blau
  0xfacc15, // Stufe 3: Gelb
  0xc084fc, // Stufe 4: Lila
  0xf97316, // Stufe 5: Legendär (Orange)
];

function getTileDepositRarity(tile: Tile): number {
  return Math.max(0, Math.min(5, (tile as { depositRarity?: number }).depositRarity ?? 0));
}

interface CloudRig {
  group: THREE.Group;
  material: THREE.MeshLambertMaterial;
  baseOpacity: number;
}

function tileHash(id: number): number {
  const x = Math.sin(id * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

interface CornerIndex {
  /** Unit direction of every unique shared corner (3 floats per corner). */
  dirs: Float32Array;
  /** For each tile, the unique corner index of each of its CCW corners. */
  tileCorners: Int32Array[];
  /** For each unique corner, the tiles sharing it and the corner's slot within each tile. */
  cornerTiles: number[][];
  cornerSlots: number[][];
}

/** Deduplicates hex/pentagon corners shared by adjacent cells (spatially quantized, survives save/load). */
function buildCornerIndex(cells: readonly { corners: Vec3[] }[]): CornerIndex {
  const keyToIdx = new Map<string, number>();
  const dirs: number[] = [];
  const cornerTiles: number[][] = [];
  const cornerSlots: number[][] = [];
  const tileCorners = cells.map((cell, tileId) => {
    const ids = new Int32Array(cell.corners.length);
    cell.corners.forEach((c, slot) => {
      const key = `${Math.round(c.x * 10000)},${Math.round(c.y * 10000)},${Math.round(c.z * 10000)}`;
      let idx = keyToIdx.get(key);
      if (idx === undefined) {
        idx = cornerTiles.length;
        keyToIdx.set(key, idx);
        const n = norm3(c);
        dirs.push(n.x, n.y, n.z);
        cornerTiles.push([]);
        cornerSlots.push([]);
      }
      cornerTiles[idx].push(tileId);
      cornerSlots[idx].push(slot);
      ids[slot] = idx;
    });
    return ids;
  });
  return { dirs: new Float32Array(dirs), tileCorners, cornerTiles, cornerSlots };
}

function isSculptedTile(tile: Tile): boolean {
  return (
    tile.biome === 'mountain' ||
    tile.biome === 'volcanic' ||
    tile.landmark === 'mountain_peak' ||
    tile.landmark === 'volcano'
  );
}

const COLOR_COAST_TINT = new THREE.Color(0xd8c88f);

/** Normalizes `v` in place; falls back to `fallback` (normalized) when `v` is zero-length or non-finite. */
function safeNormalize(v: THREE.Vector3, fallback: THREE.Vector3): THREE.Vector3 {
  const l2 = v.lengthSq();
  if (l2 > 1e-12 && Number.isFinite(l2)) return v.multiplyScalar(1 / Math.sqrt(l2));
  v.copy(fallback);
  const f2 = v.lengthSq();
  return f2 > 1e-12 && Number.isFinite(f2) ? v.multiplyScalar(1 / Math.sqrt(f2)) : v.set(0, 1, 0);
}

function alignNormalQuaternion(n: Vec3, target: THREE.Quaternion): void {
  const v = new THREE.Vector3(n.x, n.y, n.z).normalize();
  if (v.y < -0.9999) {
    target.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    target.setFromUnitVectors(UP_Y, v);
  }
}

/**
 * Renders the 3D geodesic hex/pentagon planet surface with tactile Mini-Diorama skirts,
 * translucent shimmering ocean, Fresnel atmosphere rim glow, drifting 3D weather clouds,
 * cosmic starfield, and crisp hover/selection highlight rings.
 */
export class PlanetMeshController {
  public readonly root = new THREE.Group();

  private readonly engine: WorldEngine;
  private overlayMode: OverlayMode = 'normal';

  // Terrain mesh & incremental dirty-update bookkeeping
  private terrainMesh!: THREE.Mesh;
  private terrainGeom!: THREE.BufferGeometry;
  private terrainMat!: THREE.MeshStandardMaterial;
  private positions!: Float32Array;
  private normals!: Float32Array;
  private colors!: Float32Array;
  private tileVertexStarts!: Int32Array;

  // Seamless shared-corner terrain data (one entry per unique corner / per tile)
  private corners!: CornerIndex;
  private tileRadius!: Float32Array;
  private tileCenterRadius!: Float32Array;
  private tileColors!: Float32Array;
  private tileCenterColors!: Float32Array;
  private tileCenterNormals!: Float32Array;
  private cornerRadius!: Float32Array;
  private cornerColors!: Float32Array;
  private cornerNormals!: Float32Array;

  // Auxiliary celestial layers
  private readonly sunDir: THREE.Vector3;
  private oceanMesh!: THREE.Mesh;
  private oceanMat!: THREE.ShaderMaterial;
  private atmosphereOuter!: THREE.Mesh;
  private atmosphereInner!: THREE.Mesh;
  private moonMesh!: THREE.Mesh;
  private homeworldSkyMesh!: THREE.Mesh;
  private homeworldHalo!: THREE.Mesh;
  private starfield!: THREE.Points;
  private starTexture!: THREE.CanvasTexture;

  // Drifting 3D clouds
  private readonly cloudsGroup = new THREE.Group();
  private showCloudsSetting = true;
  private showAtmosphereSetting = true;

  // Active celestial body: terrain + rings live in a group scaled by the body's visualScale
  private readonly surfaceGroup = new THREE.Group();
  private builtBodyId = '';
  private cloudRigs: CloudRig[] = [];
  private cloudPuffGeo!: THREE.IcosahedronGeometry;

  // Hover & selection rings
  private readonly hoverRing: THREE.LineLoop;
  private readonly hoverMat: THREE.LineBasicMaterial;
  private readonly selectionRing: THREE.LineLoop;
  private readonly selectionMat: THREE.LineBasicMaterial;
  private readonly citizenRing: THREE.Mesh;
  private readonly citizenRingMat: THREE.MeshBasicMaterial;
  private hoveredTileId: number | null = null;
  private selectedTileId: number | null = null;

  // 3-ring prayer radius of the civ that sacrificed the selected hand card
  private prayerHighlightCivId: number | null = null;
  private prayerRadiusTiles: Set<number> = new Set();
  private readonly prayerBoundaryLines: THREE.LineSegments;
  private readonly prayerBoundaryMat: THREE.LineBasicMaterial;

  // City outer-perimeter boundaries (core + expanded districts)
  private readonly cityBoundaryLines: THREE.LineSegments;
  private readonly cityBoundaryMat: THREE.LineBasicMaterial;
  private lastCityBoundarySignature = '';

  // Scratch colors & vectors
  private readonly tmpColor = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpVecD = new THREE.Vector3();
  private readonly tmpFacet = new THREE.Vector3();
  private readonly tmpNormal = new THREE.Vector3();
  private readonly tmpCornerColor = new THREE.Color();

  constructor(engine: WorldEngine, sunLightPos = new THREE.Vector3(24, 16, 20)) {
    this.engine = engine;
    this.sunDir = sunLightPos.clone().normalize();

    // Build persistent celestial elements
    this.buildOcean();
    this.buildAtmosphere();
    this.buildMoon();
    this.buildHomeworldSky();
    this.buildStarfield();
    this.root.add(this.surfaceGroup);
    this.cloudPuffGeo = new THREE.IcosahedronGeometry(1, 1);
    this.root.add(this.cloudsGroup);

    // Build hover & selection rings
    this.hoverMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
    });
    this.hoverRing = new THREE.LineLoop(new THREE.BufferGeometry(), this.hoverMat);
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 10;
    this.surfaceGroup.add(this.hoverRing);

    this.selectionMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 1.0,
      depthTest: true,
    });
    this.selectionRing = new THREE.LineLoop(new THREE.BufferGeometry(), this.selectionMat);
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 11;
    this.surfaceGroup.add(this.selectionRing);

    const ringGeo = new THREE.RingGeometry(0.11, 0.165, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.citizenRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.citizenRing = new THREE.Mesh(ringGeo, this.citizenRingMat);
    this.citizenRing.visible = false;
    this.citizenRing.renderOrder = 12;
    this.surfaceGroup.add(this.citizenRing);

    this.prayerBoundaryMat = new THREE.LineBasicMaterial({
      color: 0x67d4f1,
      transparent: true,
      opacity: 0.95,
      depthTest: true,
    });
    this.prayerBoundaryLines = new THREE.LineSegments(new THREE.BufferGeometry(), this.prayerBoundaryMat);
    this.prayerBoundaryLines.visible = false;
    this.prayerBoundaryLines.renderOrder = 11;
    this.surfaceGroup.add(this.prayerBoundaryLines);

    this.cityBoundaryMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthTest: true,
    });
    this.cityBoundaryLines = new THREE.LineSegments(new THREE.BufferGeometry(), this.cityBoundaryMat);
    this.cityBoundaryLines.visible = false;
    this.cityBoundaryLines.renderOrder = 10;
    this.surfaceGroup.add(this.cityBoundaryLines);

    this.rebuild();
  }

  /** Disposes & rebuilds terrain for the active celestial body (2,562 home tiles vs 642 moon tiles). */
  public rebuild(): void {
    this.disposeTerrain();
    this.applyActiveBodyLayers();
    if (this.engine.state.activeBodyId !== 'home') {
      // The prayer radius & home city boundaries only exist on the home planet
      this.prayerHighlightCivId = null;
      this.prayerRadiusTiles = new Set();
      this.prayerBoundaryLines.visible = false;
      this.cityBoundaryLines.visible = false;
    }
    this.buildTerrain();
    if (this.engine.state.activeBodyId === 'home') {
      this.lastCityBoundarySignature = this.computeCityBoundarySignature();
      this.rebuildCityBoundaries();
    }
    if (this.prayerHighlightCivId !== null) this.rebuildPrayerBoundary();
    this.rebuildClouds();
    this.setHoveredTile(null, 'inspect');
    this.setSelectedTile(null);
    this.setSelectedCitizenPos(null, null);
  }

  public setOverlayMode(mode: OverlayMode): void {
    if (this.overlayMode === mode) return;
    this.overlayMode = mode;
    this.refreshAllTiles();
  }

  public setShowClouds(visible: boolean): void {
    this.showCloudsSetting = visible;
    this.applyActiveBodyLayers();
  }

  public setShowAtmosphere(visible: boolean): void {
    this.showAtmosphereSetting = visible;
    this.applyActiveBodyLayers();
  }

  /** Alias for rebuild(): called when the player switches the viewed celestial body. */
  public switchActiveBody(): void {
    this.rebuild();
  }

  private getActiveBaseRadius(): number {
    return this.engine.state.activeBodyId === 'home'
      ? getPlanetRadius(this.engine.state.planetSize)
      : PLANET_RADIUS;
  }

  /**
   * Shows ocean / atmosphere / clouds only where the active body has them, swaps the orbiting
   * 6-Eck-Moon for the distant Homeworld-in-the-sky while away from home, and scales the surface & shells.
   */
  private applyActiveBodyLayers(): void {
    const body = this.engine.getActiveBody();
    const isHome = body.id === 'home';
    const baseRadius = isHome ? getPlanetRadius(this.engine.state.planetSize) : PLANET_RADIUS;
    const layerScale = (baseRadius / PLANET_RADIUS) * body.visualScale;
    this.builtBodyId = body.id;
    this.oceanMesh.visible = body.hasOcean;
    this.oceanMesh.scale.setScalar(layerScale);
    this.atmosphereOuter.visible = body.hasAtmosphere && this.showAtmosphereSetting;
    this.atmosphereOuter.scale.setScalar(layerScale);
    this.atmosphereInner.visible = body.hasAtmosphere && this.showAtmosphereSetting;
    this.atmosphereInner.scale.setScalar(layerScale);
    this.cloudsGroup.visible = body.hasClouds && this.showCloudsSetting;
    this.moonMesh.visible = isHome;
    if (!isHome && !this.homeworldSkyMesh.visible) this.paintHomeworldSky();
    this.homeworldSkyMesh.visible = !isHome;
    this.homeworldHalo.visible = !isHome;
    this.surfaceGroup.scale.setScalar(body.visualScale);
  }

  /**
   * Highlights the 3-ring territory prayer radius of `civId` (soft ice-blue tint + glowing outer perimeter).
   * Only on the home planet; null clears it.
   */
  public setPrayerHighlightCivId(civId: number | null): void {
    const state = this.engine.state;
    const next = civId !== null && state.activeBodyId === 'home' ? civId : null;
    if (next === null && this.prayerHighlightCivId === null) return;
    this.prayerHighlightCivId = next;
    if (next === null) {
      this.prayerRadiusTiles = new Set();
      this.prayerBoundaryLines.visible = false;
    } else {
      this.prayerRadiusTiles = getCivPrayerRadiusTiles(state, next, 3);
      const civColor = state.civilizations.find((c) => c.id === next)?.color;
      this.prayerBoundaryMat.color.set(civColor ?? 0x67d4f1).lerp(COLOR_PRAYER_ICE, 0.45);
    }
    // Recolor first so cornerRadius is current, then trace the perimeter on top of it
    this.refreshAllTiles();
    if (next !== null) this.rebuildPrayerBoundary();
  }

  /** Perimeter of the radius union: every corner-to-corner edge owned by exactly one tile inside it. */
  private rebuildPrayerBoundary(): void {
    const tiles = this.engine.getActiveTiles();
    const edgeCount = new Map<string, { tile: Tile; slot: number; count: number }>();
    for (const id of this.prayerRadiusTiles) {
      const tile = tiles[id];
      if (!tile) continue;
      const ids = this.corners.tileCorners[id];
      const n = ids.length;
      for (let i = 0; i < n; i++) {
        const a = ids[i];
        const b = ids[(i + 1) % n];
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const entry = edgeCount.get(key);
        if (entry) entry.count++;
        else edgeCount.set(key, { tile, slot: i, count: 1 });
      }
    }
    const pts: number[] = [];
    for (const { tile, slot, count } of edgeCount.values()) {
      if (count !== 1) continue;
      this.cornerPos(tile, slot, this.tmpVecA).multiplyScalar(PRAYER_LINE_LIFT);
      this.cornerPos(tile, (slot + 1) % tile.corners.length, this.tmpVecB).multiplyScalar(PRAYER_LINE_LIFT);
      pts.push(this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z, this.tmpVecB.x, this.tmpVecB.y, this.tmpVecB.z);
    }
    this.prayerBoundaryLines.geometry.dispose();
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.prayerBoundaryLines.geometry = geom;
    this.prayerBoundaryLines.visible = pts.length > 0;
  }

  private computeCityBoundarySignature(): string {
    const state = this.engine.state;
    const civColorById = new Map(state.civilizations.map((c) => [c.id, c.color]));
    let sig = `${state.settlements.length}:`;
    for (let i = 0; i < state.settlements.length; i++) {
      const st = state.settlements[i];
      const color = civColorById.get(st.civId) ?? '';
      sig += `${st.id}-${st.tileId}-${st.districtTileIds.join(',')}-${color};`;
    }
    return sig;
  }

  /** Draws each home settlement's merged outer perimeter (core + districts) tinted by its civ color. */
  private rebuildCityBoundaries(): void {
    const state = this.engine.state;
    if (state.activeBodyId !== 'home') {
      this.cityBoundaryLines.visible = false;
      return;
    }
    const tiles = state.tiles;
    const civById = new Map(state.civilizations.map((c) => [c.id, c]));
    const pts: number[] = [];
    const colors: number[] = [];

    for (const st of state.settlements) {
      const civ = civById.get(st.civId);
      this.tmpColor.set(civ?.color ?? '#d97706').lerp(COLOR_CITY_BOUNDARY_IVORY, 0.45);
      const rCol = Number.isFinite(this.tmpColor.r) ? this.tmpColor.r : 0.95;
      const gCol = Number.isFinite(this.tmpColor.g) ? this.tmpColor.g : 0.9;
      const bCol = Number.isFinite(this.tmpColor.b) ? this.tmpColor.b : 0.8;

      const cityTileSet = new Set([st.tileId, ...st.districtTileIds]);
      const edgeCount = new Map<string, { tile: Tile; slot: number; count: number }>();
      for (const id of cityTileSet) {
        const tile = tiles[id];
        if (!tile) continue;
        const ids = this.corners.tileCorners[id];
        if (!ids) continue;
        const n = ids.length;
        for (let i = 0; i < n; i++) {
          const a = ids[i];
          const b = ids[(i + 1) % n];
          const key = a < b ? `${a}|${b}` : `${b}|${a}`;
          const entry = edgeCount.get(key);
          if (entry) entry.count++;
          else edgeCount.set(key, { tile, slot: i, count: 1 });
        }
      }

      for (const { tile, slot, count } of edgeCount.values()) {
        if (count !== 1) continue;
        this.cornerPos(tile, slot, this.tmpVecA);
        this.cornerPos(tile, (slot + 1) % tile.corners.length, this.tmpVecB);
        const lenA = this.tmpVecA.length();
        const lenB = this.tmpVecB.length();
        if (lenA <= 0 || lenB <= 0) continue;
        this.tmpVecA.multiplyScalar((lenA + CITY_LINE_LIFT) / lenA);
        this.tmpVecB.multiplyScalar((lenB + CITY_LINE_LIFT) / lenB);
        if (
          !Number.isFinite(this.tmpVecA.x) ||
          !Number.isFinite(this.tmpVecA.y) ||
          !Number.isFinite(this.tmpVecA.z) ||
          !Number.isFinite(this.tmpVecB.x) ||
          !Number.isFinite(this.tmpVecB.y) ||
          !Number.isFinite(this.tmpVecB.z)
        ) {
          continue;
        }
        pts.push(this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z, this.tmpVecB.x, this.tmpVecB.y, this.tmpVecB.z);
        colors.push(rCol, gCol, bCol, rCol, gCol, bCol);
      }
    }

    this.cityBoundaryLines.geometry.dispose();
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.cityBoundaryLines.geometry = geom;
    this.cityBoundaryLines.visible = pts.length > 0;
  }

  public setHoveredTile(tileId: number | null, activeAction: WorldActionId): void {
    this.hoveredTileId = tileId;
    if (tileId === null) {
      this.hoverRing.visible = false;
      return;
    }
    const tile = this.engine.getActiveTiles()[tileId];
    if (!tile) {
      this.hoverRing.visible = false;
      return;
    }
    this.updateTileRingGeometry(this.hoverRing, tile, 0.04);
    this.hoverMat.color.setHex(this.getActionHighlightHex(activeAction));
    this.hoverRing.visible = true;
  }

  public setSelectedTile(tileId: number | null): void {
    this.selectedTileId = tileId;
    if (tileId === null) {
      this.selectionRing.visible = false;
      return;
    }
    const tile = this.engine.getActiveTiles()[tileId];
    if (!tile) {
      this.selectionRing.visible = false;
      return;
    }
    this.updateTileRingGeometry(this.selectionRing, tile, 0.052);
    this.selectionRing.visible = true;
  }

  public setSelectedCitizenPos(unitPos: Vec3 | null, tile: Tile | null): void {
    if (!unitPos || !tile) {
      this.citizenRing.visible = false;
      return;
    }
    const n = norm3(unitPos);
    const radius = getTileSurfaceRadius(tile, this.getActiveBaseRadius()) + 0.04;
    this.citizenRing.position.set(n.x * radius, n.y * radius, n.z * radius);
    alignNormalQuaternion(n, this.tmpQuat);
    this.citizenRing.quaternion.copy(this.tmpQuat);
    this.citizenRing.visible = true;
  }

  /**
   * Synchronizes dirty tiles, drifting clouds, subtle ocean shimmer, and animated rings.
   * Returns true if any tile geometry/colors changed (so DioramaRenderer can sync static props).
   */
  public update(elapsedTime: number, orbitalFactor: number): boolean {
    const state = this.engine.state;
    let tilesChanged = false;

    // Body switched without an explicit rebuild (e.g. a loaded save): rebuild for the new body
    if (this.builtBodyId !== state.activeBodyId) {
      this.rebuild();
      state.allTilesDirty = true;
    }
    const tiles = this.engine.getActiveTiles();

    if (state.activeBodyId !== 'home' && !state.allTilesDirty) {
      // Off-world tiles are static; home dirty IDs are covered by the full rebuild when switching back
      state.dirtyTiles.clear();
    } else if (state.allTilesDirty) {
      this.applyActiveBodyLayers();
      this.refreshAllTiles();
      state.allTilesDirty = false;
      state.dirtyTiles.clear();
      tilesChanged = true;
    } else if (state.dirtyTiles.size > 0) {
      const dirty: number[] = [];
      for (const tileId of state.dirtyTiles) {
        if (tiles[tileId]) dirty.push(tileId);
      }
      this.refreshTiles(dirty);
      state.dirtyTiles.clear();
      tilesChanged = true;
    }

    // Refresh hover / selection ring height if their tiles were terraformed
    if (tilesChanged) {
      if (this.hoveredTileId !== null && this.hoverRing.visible) {
        const t = tiles[this.hoveredTileId];
        if (t) this.updateTileRingGeometry(this.hoverRing, t, 0.04);
      }
      if (this.selectedTileId !== null && this.selectionRing.visible) {
        const t = tiles[this.selectedTileId];
        if (t) this.updateTileRingGeometry(this.selectionRing, t, 0.052);
      }
    }

    if (state.activeBodyId !== 'home') {
      this.cityBoundaryLines.visible = false;
    } else {
      const citySig = this.computeCityBoundarySignature();
      if (tilesChanged || citySig !== this.lastCityBoundarySignature) {
        this.lastCityBoundarySignature = citySig;
        this.rebuildCityBoundaries();
      }
    }

    // Update drifting 3D weather clouds
    const cloudFade = THREE.MathUtils.smoothstep(orbitalFactor, 0.06, 0.34);
    const homeRadius = getPlanetRadius(state.planetSize);
    const cloudBaseRadius =
      state.activeBodyId === 'home' ? homeRadius : PLANET_RADIUS * this.engine.getActiveBody().visualScale;
    const clouds = state.clouds;
    if (clouds.length !== this.cloudRigs.length) {
      this.rebuildClouds();
    }
    for (let i = 0; i < clouds.length && i < this.cloudRigs.length; i++) {
      const cloud = clouds[i];
      const rig = this.cloudRigs[i];
      const bob = Math.sin(elapsedTime * 0.7 + cloud.id) * 0.04;
      const alt = cloudBaseRadius + 1.15 + bob;
      rig.group.position.set(cloud.pos.x * alt, cloud.pos.y * alt, cloud.pos.z * alt);
      alignNormalQuaternion(cloud.pos, this.tmpQuat);
      rig.group.quaternion.copy(this.tmpQuat);
      rig.material.opacity = rig.baseOpacity * (0.28 + 0.72 * cloudFade);
    }

    // Animated GLSL ocean shader time & lens opacity, moon orbit & starfield gentle drift
    this.oceanMat.uniforms.uTime.value = elapsedTime;
    const baseOceanOpacity = this.overlayMode === 'resources' ? 0.22 : 0.8;
    this.oceanMat.uniforms.uOpacity.value = baseOceanOpacity;
    this.starfield.rotation.y = elapsedTime * 0.004;

    const moonAngle = elapsedTime * 0.045 + 0.8;
    const moonDist = homeRadius + 13.5;
    this.moonMesh.position.set(
      Math.cos(moonAngle) * moonDist,
      Math.sin(moonAngle * 0.7) * 5.2,
      Math.sin(moonAngle) * moonDist,
    );
    this.moonMesh.rotation.y = elapsedTime * 0.08;
    if (this.homeworldSkyMesh.visible) this.homeworldSkyMesh.rotation.y = elapsedTime * 0.03;

    // Gentle pulse on selected citizen ring
    if (this.citizenRing.visible) {
      const pulse = 1 + Math.sin(elapsedTime * 5.0) * 0.14;
      this.citizenRing.scale.set(pulse, 1, pulse);
    }

    return tilesChanged;
  }

  public dispose(): void {
    this.disposeTerrain();
    this.oceanMesh.geometry.dispose();
    this.oceanMat.dispose();
    this.atmosphereOuter.geometry.dispose();
    (this.atmosphereOuter.material as THREE.Material).dispose();
    this.atmosphereInner.geometry.dispose();
    (this.atmosphereInner.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();
    this.homeworldSkyMesh.geometry.dispose();
    (this.homeworldSkyMesh.material as THREE.Material).dispose();
    this.homeworldHalo.geometry.dispose();
    (this.homeworldHalo.material as THREE.Material).dispose();
    this.starfield.geometry.dispose();
    (this.starfield.material as THREE.Material).dispose();
    this.starTexture.dispose();
    this.disposeClouds();
    this.cloudPuffGeo.dispose();
    this.hoverRing.geometry.dispose();
    this.hoverMat.dispose();
    this.selectionRing.geometry.dispose();
    this.selectionMat.dispose();
    this.citizenRing.geometry.dispose();
    this.citizenRingMat.dispose();
    this.prayerBoundaryLines.geometry.dispose();
    this.prayerBoundaryMat.dispose();
    this.cityBoundaryLines.geometry.dispose();
    this.cityBoundaryMat.dispose();
  }

  private buildTerrain(): void {
    const tiles = this.engine.getActiveTiles();
    this.corners = buildCornerIndex(tiles);
    const cornerCount = this.corners.cornerTiles.length;
    this.tileVertexStarts = new Int32Array(tiles.length);

    let totalVertices = 0;
    for (let i = 0; i < tiles.length; i++) {
      this.tileVertexStarts[i] = totalVertices;
      // One seamless triangle fan per tile (no skirts: neighbors share exact corner heights)
      totalVertices += tiles[i].corners.length * 3;
    }

    this.positions = new Float32Array(totalVertices * 3);
    this.normals = new Float32Array(totalVertices * 3);
    this.colors = new Float32Array(totalVertices * 3);
    this.tileRadius = new Float32Array(tiles.length);
    this.tileCenterRadius = new Float32Array(tiles.length);
    this.tileColors = new Float32Array(tiles.length * 3);
    this.tileCenterColors = new Float32Array(tiles.length * 3);
    this.tileCenterNormals = new Float32Array(tiles.length * 3);
    this.cornerRadius = new Float32Array(cornerCount);
    this.cornerColors = new Float32Array(cornerCount * 3);
    this.cornerNormals = new Float32Array(cornerCount * 3);

    this.terrainGeom = new THREE.BufferGeometry();
    this.terrainGeom.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.terrainGeom.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3));
    this.terrainGeom.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.06,
      flatShading: false,
    });

    this.terrainMesh = new THREE.Mesh(this.terrainGeom, this.terrainMat);
    this.terrainMesh.castShadow = true;
    this.terrainMesh.receiveShadow = true;
    this.surfaceGroup.add(this.terrainMesh);

    this.refreshAllTiles();
  }

  private disposeTerrain(): void {
    if (this.terrainMesh) {
      this.surfaceGroup.remove(this.terrainMesh);
      this.terrainGeom.dispose();
      this.terrainMat.dispose();
    }
  }

  private refreshAllTiles(): void {
    this.refreshTiles(null);
  }

  /**
   * Recomputes the seamless terrain for the given dirty tiles (or every tile when null).
   * Shared corners propagate to neighbors, so the affected region grows ring by ring:
   * corner heights/colors (dirty tiles) -> corner & center normals (+1 ring) -> fan vertices (+2 rings).
   */
  private refreshTiles(dirtyIds: number[] | null): void {
    const tiles = this.engine.getActiveTiles();
    const settlementMap = this.buildSettlementLookup();
    const civColorMap = this.buildCivColorLookup();

    const expand = (ids: Iterable<number>): Set<number> => {
      const out = new Set<number>();
      for (const id of ids) {
        out.add(id);
        for (const n of tiles[id].neighbors) out.add(n);
      }
      return out;
    };
    const cornersOf = (ids: Iterable<number>): Set<number> => {
      const out = new Set<number>();
      for (const id of ids) {
        for (const c of this.corners.tileCorners[id]) out.add(c);
      }
      return out;
    };

    const all = tiles.map((t) => t.id);
    const dirty = dirtyIds ?? all;
    const ring1 = dirtyIds ? expand(dirty) : all;
    const ring2 = dirtyIds ? expand(ring1) : all;
    const dirtyCorners = dirtyIds ? cornersOf(dirty) : this.corners.cornerTiles.map((_, i) => i);
    const ring1Corners = dirtyIds ? cornersOf(ring1) : dirtyCorners;

    for (const id of dirty) this.computeTileSurface(tiles[id], settlementMap, civColorMap);
    for (const c of dirtyCorners) this.computeCornerSurface(c);
    for (const c of ring1Corners) this.computeCornerNormal(c);
    for (const id of ring1) this.computeCenterNormal(tiles[id]);
    for (const id of ring2) this.writeTileGeometry(tiles[id]);

    this.markGeometryAttributesDirty();
    this.terrainGeom.computeBoundingSphere();
  }

  private markGeometryAttributesDirty(): void {
    (this.terrainGeom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.terrainGeom.getAttribute('normal') as THREE.BufferAttribute).needsUpdate = true;
    (this.terrainGeom.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Per-tile surface radius, sculpted center apex radius, flat tile color and center (snow cap) color. */
  private computeTileSurface(
    tile: Tile,
    settlementHappinessByTile: Map<number, number>,
    civColorMap: Map<number, THREE.Color>,
  ): void {
    const id = tile.id;
    const baseRadius = this.getActiveBaseRadius();
    const surfaceR = getTileSurfaceRadius(tile, baseRadius);
    const centerR = getTileCenterRadius(tile, baseRadius);
    this.tileRadius[id] = Number.isFinite(surfaceR) ? surfaceR : baseRadius;
    this.tileCenterRadius[id] = Number.isFinite(centerR) ? centerR : this.tileRadius[id];

    this.computeTileColor(tile, settlementHappinessByTile, civColorMap, this.tmpColor);
    if (this.prayerRadiusTiles.has(id)) this.tmpColor.lerp(COLOR_PRAYER_ICE, PRAYER_TINT);
    this.tmpColor.toArray(this.tileColors, id * 3);

    if (this.overlayMode === 'normal' && tile.biome === 'mountain') {
      const snowy = tile.landmark === 'mountain_peak' || tile.elevation > 0.8;
      this.tmpColorB.copy(this.tmpColor).lerp(COLOR_SNOW, snowy ? 0.72 : 0.3);
    } else if (this.overlayMode === 'normal' && tile.biome === 'volcanic') {
      this.tmpColorB.copy(this.tmpColor).lerp(COLOR_VOLCANO_TOP, 0.45);
    } else {
      this.tmpColorB.copy(this.tmpColor);
    }
    this.tmpColorB.toArray(this.tileCenterColors, id * 3);
  }

  /** Shared corner height & color: the exact same value for every tile meeting there (watertight). */
  private computeCornerSurface(c: number): void {
    const tiles = this.engine.getActiveTiles();
    const sharing = this.corners.cornerTiles[c];
    let r = 0;
    let cr = 0;
    let cg = 0;
    let cb = 0;
    let water = 0;
    for (const t of sharing) {
      r += this.tileRadius[t];
      cr += this.tileColors[t * 3];
      cg += this.tileColors[t * 3 + 1];
      cb += this.tileColors[t * 3 + 2];
      if (tiles[t].isWater) water++;
    }
    const inv = 1 / sharing.length;
    this.cornerRadius[c] = r * inv;
    this.tmpColor.setRGB(cr * inv, cg * inv, cb * inv);
    if (this.overlayMode === 'normal' && water > 0 && water < sharing.length) {
      // Painted-miniature coastline: warm sandy shallows where land meets sea
      this.tmpColor.lerp(COLOR_COAST_TINT, 0.35);
    }
    this.tmpColor.toArray(this.cornerColors, c * 3);
  }

  /** Writes the shared corner position at the tile's corner `slot` into `out`. */
  private cornerPos(tile: Tile, slot: number, out: THREE.Vector3): THREE.Vector3 {
    const c = this.corners.tileCorners[tile.id][slot];
    const r = this.cornerRadius[c];
    const d = this.corners.dirs;
    return out.set(d[c * 3] * r, d[c * 3 + 1] * r, d[c * 3 + 2] * r);
  }

  /** Unnormalized (area-weighted) face normal of fan triangle (center, corner[slot], corner[slot+1]). */
  private fanFaceNormal(tile: Tile, slot: number, out: THREE.Vector3): THREE.Vector3 {
    const n = tile.corners.length;
    const rc = this.tileCenterRadius[tile.id];
    this.tmpVecC.set(tile.center.x * rc, tile.center.y * rc, tile.center.z * rc);
    this.cornerPos(tile, slot, this.tmpVecA).sub(this.tmpVecC);
    this.cornerPos(tile, (slot + 1) % n, this.tmpVecB).sub(this.tmpVecC);
    return out.crossVectors(this.tmpVecA, this.tmpVecB);
  }

  /** Smooth corner normal: area-weighted average of every fan triangle touching the corner. */
  private computeCornerNormal(c: number): void {
    const tiles = this.engine.getActiveTiles();
    const sharing = this.corners.cornerTiles[c];
    const slots = this.corners.cornerSlots[c];
    this.tmpNormal.set(0, 0, 0);
    for (let k = 0; k < sharing.length; k++) {
      const tile = tiles[sharing[k]];
      const n = tile.corners.length;
      this.tmpNormal.add(this.fanFaceNormal(tile, slots[k], this.tmpVecD));
      this.tmpNormal.add(this.fanFaceNormal(tile, (slots[k] + n - 1) % n, this.tmpVecD));
    }
    const d = this.corners.dirs;
    this.tmpVecD.set(d[c * 3], d[c * 3 + 1], d[c * 3 + 2]);
    safeNormalize(this.tmpNormal, this.tmpVecD).toArray(this.cornerNormals, c * 3);
  }

  /** Center normal: averaged fan normals, softened toward radial on lowlands (pure radial on water). */
  private computeCenterNormal(tile: Tile): void {
    this.tmpNormal.set(0, 0, 0);
    if (!tile.isWater) {
      for (let i = 0; i < tile.corners.length; i++) {
        this.tmpNormal.add(this.fanFaceNormal(tile, i, this.tmpVecD));
      }
    }
    this.tmpVecD.set(tile.center.x, tile.center.y, tile.center.z);
    safeNormalize(this.tmpNormal, this.tmpVecD);
    if (!isSculptedTile(tile)) this.tmpNormal.lerp(this.tmpVecD, 0.5);
    safeNormalize(this.tmpNormal, this.tmpVecD).toArray(this.tileCenterNormals, tile.id * 3);
  }

  /** Writes the tile's seamless triangle fan (CCW outward) from the shared corner & center data. */
  private writeTileGeometry(tile: Tile): void {
    const id = tile.id;
    const n = tile.corners.length;
    const cornerIds = this.corners.tileCorners[id];
    const sculpted = isSculptedTile(tile);
    // Normal lens: fully blended organic corners. Data lenses: crisp, only a 15% hint of blending.
    const cornerBlend = this.overlayMode === 'normal' ? 1 : 0.15;
    const rc = this.tileCenterRadius[id];

    this.tmpColor.fromArray(this.tileCenterColors, id * 3);
    this.tmpColorB.fromArray(this.tileColors, id * 3);

    let vIdx = this.tileVertexStarts[id];
    for (let i = 0; i < n; i++) {
      // Chiseled mountains: blend smooth normals toward this triangle's facet normal
      if (sculpted) this.fanFaceNormal(tile, i, this.tmpFacet).normalize();

      this.tmpVecA.set(tile.center.x * rc, tile.center.y * rc, tile.center.z * rc);
      this.tmpNormal.fromArray(this.tileCenterNormals, id * 3);
      if (sculpted) this.tmpNormal.lerp(this.tmpFacet, 0.6).normalize();
      vIdx = this.writeVertex(vIdx, this.tmpVecA, this.tmpNormal, this.tmpColor);

      for (let k = 0; k < 2; k++) {
        const slot = (i + k) % n;
        const c = cornerIds[slot];
        this.cornerPos(tile, slot, this.tmpVecA);
        this.tmpNormal.fromArray(this.cornerNormals, c * 3);
        if (sculpted) this.tmpNormal.lerp(this.tmpFacet, 0.6).normalize();
        this.tmpCornerColor.fromArray(this.cornerColors, c * 3).lerp(this.tmpColorB, 1 - cornerBlend);
        vIdx = this.writeVertex(vIdx, this.tmpVecA, this.tmpNormal, this.tmpCornerColor);
      }
    }
  }

  /** Last line of defence: a single NaN / zero-length normal becomes a NaN pixel that bloom smears across the screen. */
  private writeVertex(vIdx: number, pos: THREE.Vector3, normal: THREE.Vector3, color: THREE.Color): number {
    const o = vIdx * 3;
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
      pos.set(0, this.getActiveBaseRadius(), 0);
    }
    pos.toArray(this.positions, o);
    this.tmpVecD.copy(pos);
    safeNormalize(normal, this.tmpVecD).toArray(this.normals, o);
    if (!Number.isFinite(color.r) || !Number.isFinite(color.g) || !Number.isFinite(color.b)) {
      color.setRGB(0.5, 0.5, 0.5);
    }
    color.toArray(this.colors, o);
    return vIdx + 1;
  }

  private computeTileColor(
    tile: Tile,
    settlementHappinessByTile: Map<number, number>,
    civColorMap: Map<number, THREE.Color>,
    out: THREE.Color,
  ): void {
    switch (this.overlayMode) {
      case 'normal': {
        out.setHex(BIOME_COLORS[tile.biome]);

        // Deterministic hand-painted micro-variation
        const jitter = (tileHash(tile.id) - 0.5) * 0.065;
        out.offsetHSL(jitter * 0.15, jitter * 0.25, jitter);

        if (!tile.isWater) {
          // Seasonal tinting by hemisphere
          const season = this.engine.getSeasonForTile(tile);
          const lat = Math.abs(tile.center.y);

          if (season === 'winter') {
            if (
              (tile.biome === 'grassland' ||
                tile.biome === 'forest' ||
                tile.biome === 'mountain' ||
                tile.biome === 'tundra') &&
              lat > 0.42
            ) {
              const snowStrength = THREE.MathUtils.clamp((lat - 0.38) * 0.85, 0.15, 0.55);
              out.lerp(COLOR_SNOW, snowStrength);
            }
          } else if (season === 'autumn') {
            if (tile.biome === 'forest' && lat > 0.2) {
              out.lerp(COLOR_AUTUMN_FOREST, THREE.MathUtils.clamp(lat * 0.65, 0.22, 0.58));
            } else if (tile.biome === 'grassland' && lat > 0.3) {
              out.lerp(COLOR_AUTUMN_GRASS, 0.24);
            }
          } else if (season === 'spring' && (tile.biome === 'grassland' || tile.biome === 'forest')) {
            out.lerp(COLOR_SPRING_LIFT, 0.12);
          }

          // Footpath wear blends warm earthy trail paths
          if (tile.roadWear > 0.08) {
            out.lerp(COLOR_ROAD, Math.min(0.62, (tile.roadWear - 0.05) * 0.75));
          }

          // Cozy village plaza ground tint
          if (tile.settlementId !== null) {
            out.lerp(COLOR_PLAZA, 0.48);
          }

          // Landmark floor accents
          if (tile.landmark === 'sacred_grove') {
            out.lerp(COLOR_GROVE, 0.5);
          } else if (tile.landmark === 'crashed_ship') {
            out.lerp(COLOR_CRASHED_SHIP, 0.48);
          } else if (tile.landmark === 'meteor_crater') {
            out.lerp(COLOR_METEOR_CRATER, 0.52);
          } else if (tile.landmark === 'ancient_ruin') {
            out.lerp(COLOR_ANCIENT_RUIN, 0.42);
          }

          // Subtle natural ground tinting for active deposits
          if (tile.resourceAmount > 0) {
            if (tile.resource === 'starmetal') {
              out.lerp(COLOR_STARMETAL, 0.24);
            } else if (tile.resource === 'salt') {
              out.lerp(COLOR_SALT_CRUST, 0.46);
            } else if (tile.resource === 'clay') {
              out.lerp(COLOR_CLAY_BANK, 0.36);
            } else if (tile.resource === 'freshwater') {
              out.lerp(COLOR_FRESHWATER_SPRING, 0.3);
            } else if (tile.resource === 'oil') {
              out.lerp(COLOR_OIL_POOL, 0.46);
            } else if (tile.resource === 'helium3') {
              out.lerp(COLOR_HELIUM3_GLOW, 0.22);
            } else if (tile.resource === 'lunar_titanium') {
              out.lerp(COLOR_LUNAR_TITANIUM, 0.3);
            } else if (tile.resource === 'water_ice') {
              out.lerp(COLOR_WATER_ICE, 0.45);
            } else if (tile.resource === 'dark_crystal') {
              out.lerp(COLOR_DARK_CRYSTAL, 0.32);
            }
          }
        } else if (tile.landmark === 'freshwater_lake') {
          out.lerp(COLOR_LAKE, 0.65);
        }
        return;
      }

      case 'resources': {
        if (tile.resource !== 'none') {
          if (tile.resourceAmount > 0) {
            out.setHex(RESOURCE_OVERLAY_COLORS[tile.resource]);
            const rarity = getTileDepositRarity(tile);
            if (rarity >= 1) {
              // Blend upgraded deposits cleanly (0.35–0.55) toward their rarity color
              const blend = 0.35 + ((rarity - 1) / 4) * 0.2;
              out.lerp(this.tmpColorB.setHex(DEPOSIT_RARITY_COLORS[rarity]), blend);
            }
          } else {
            out.setHex(0x475569);
          }
        } else {
          out.setHex(tile.isWater ? 0x0f172a : 0x1e293b);
        }
        return;
      }

      case 'climate': {
        const temp = this.engine.getEffectiveTemp(tile);
        // -20°C (deep blue) -> 0°C (cyan) -> 15°C (emerald) -> 26°C (amber) -> 40°C (fiery red)
        const t = THREE.MathUtils.clamp((temp + 20) / 60, 0, 1);
        if (t < 0.28) {
          out.setHex(0x1d4ed8).lerp(this.tmpColorB.setHex(0x38bdf8), t / 0.28);
        } else if (t < 0.56) {
          out.setHex(0x38bdf8).lerp(this.tmpColorB.setHex(0x34d399), (t - 0.28) / 0.28);
        } else if (t < 0.78) {
          out.setHex(0x34d399).lerp(this.tmpColorB.setHex(0xfbbf24), (t - 0.56) / 0.22);
        } else {
          out.setHex(0xfbbf24).lerp(this.tmpColorB.setHex(0xef4444), (t - 0.78) / 0.22);
        }
        if (tile.isWater) out.multiplyScalar(0.62);
        return;
      }

      case 'fertility': {
        if (tile.isWater) {
          out.setHex(tile.landmark === 'freshwater_lake' ? 0x38bdf8 : 0x163457);
          return;
        }
        const f = THREE.MathUtils.clamp(tile.fertility, 0, 1);
        if (f < 0.45) {
          out.setHex(0x7c5c3e).lerp(this.tmpColorB.setHex(0xb8c254), f / 0.45);
        } else {
          out.setHex(0xb8c254).lerp(this.tmpColorB.setHex(0x16a34a), (f - 0.45) / 0.55);
        }
        return;
      }

      case 'territory': {
        if (tile.isWater) {
          out.setHex(0x142b47);
          return;
        }
        if (tile.ownerCivId !== null) {
          const c = civColorMap.get(tile.ownerCivId);
          if (c) {
            out.copy(c);
            if (tile.settlementId !== null) {
              out.lerp(this.tmpColorB.setHex(0xffffff), 0.26);
            }
            return;
          }
        }
        out.setHex(0x64748b);
        return;
      }

      case 'happiness': {
        if (tile.isWater) {
          out.setHex(0x152c4a);
          return;
        }
        const h = settlementHappinessByTile.get(tile.id);
        if (h === undefined) {
          out.setHex(0x526072);
          return;
        }
        const normH = THREE.MathUtils.clamp(h / 100, 0, 1);
        if (normH < 0.5) {
          out.setHex(0xef4444).lerp(this.tmpColorB.setHex(0xf59e0b), normH / 0.5);
        } else {
          out.setHex(0xf59e0b).lerp(this.tmpColorB.setHex(0x22c55e), (normH - 0.5) / 0.5);
        }
        return;
      }

      case 'ecology': {
        if (tile.isWater) {
          out.setHex(0x164263);
          return;
        }
        if (tile.landmark === 'sacred_grove') {
          out.setHex(0x10b981);
          return;
        }
        const ecoScore =
          (tile.resource === 'forest' ? 0.5 : 0) + tile.fertility * 0.5 - tile.pollution * 0.9;
        const t = THREE.MathUtils.clamp(ecoScore, 0, 1);
        out.setHex(0x7c4a46).lerp(this.tmpColorB.setHex(0x22c55e), t);
        if (tile.pollution > 0.05) {
          out.lerp(this.tmpColorB.setHex(0x6b21a8), Math.min(0.75, tile.pollution));
        }
        return;
      }
    }
  }

  private buildSettlementLookup(): Map<number, number> {
    const map = new Map<number, number>();
    const s = this.engine.state;
    // Settlements & happiness only exist on the home planet
    if (s.activeBodyId !== 'home') return map;
    // Map settlement tiles and their immediate neighbors + civ-owned tiles to settlement happiness
    const civHappiness = new Map<number, number>();
    for (const st of s.settlements) {
      map.set(st.tileId, st.happiness);
      civHappiness.set(st.civId, st.happiness);
      const t = s.tiles[st.tileId];
      if (t) {
        for (const nId of t.neighbors) {
          if (!map.has(nId)) map.set(nId, st.happiness);
        }
      }
    }
    for (const tile of s.tiles) {
      if (tile.ownerCivId !== null && !map.has(tile.id)) {
        const h = civHappiness.get(tile.ownerCivId);
        if (h !== undefined) map.set(tile.id, h);
      }
    }
    return map;
  }

  private buildCivColorLookup(): Map<number, THREE.Color> {
    const map = new Map<number, THREE.Color>();
    if (this.engine.state.activeBodyId !== 'home') return map;
    for (const civ of this.engine.state.civilizations) {
      map.set(civ.id, new THREE.Color(civ.color));
    }
    return map;
  }

  private buildOcean(): void {
    const oceanGeo = new THREE.SphereGeometry(OCEAN_RADIUS, 96, 64);
    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.8 },
        uSunDir: { value: this.sunDir.clone() },
        uDeepColor: { value: new THREE.Color(0x0b396b) },
        uShallowColor: { value: new THREE.Color(0x1e8bc3) },
        uHorizonColor: { value: new THREE.Color(0x7dd3fc) },
        uSunSpecColor: { value: new THREE.Color(0xfff5d6) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uSunDir;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunSpecColor;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        vec3 safeNormalize(vec3 v, vec3 fallback) {
          float l2 = dot(v, v);
          return l2 > 1e-12 ? v * inversesqrt(l2) : fallback;
        }

        float wavePattern(vec3 p, float t) {
          float w1 = sin(p.x * 3.1 + p.z * 2.4 + t * 1.15) * cos(p.y * 2.8 - t * 0.75);
          float w2 = sin(p.z * 5.4 - p.x * 4.2 - t * 1.6) * sin(p.y * 5.0 + t * 0.9);
          float w3 = cos((p.x + p.y - p.z) * 7.8 + t * 2.1);
          return w1 * 0.5 + w2 * 0.32 + w3 * 0.18;
        }

        void main() {
          vec3 N = safeNormalize(vWorldNormal, safeNormalize(vWorldPos, vec3(0.0, 1.0, 0.0)));
          vec3 V = safeNormalize(cameraPosition - vWorldPos, N);
          vec3 L = safeNormalize(uSunDir, vec3(0.0, 1.0, 0.0));

          // Procedural tangent-like normal perturbation for crisp animated ocean ripples
          float eps = 0.06;
          float h0 = wavePattern(vWorldPos, uTime);
          float hx = wavePattern(vWorldPos + vec3(eps, 0.0, 0.0), uTime) - h0;
          float hy = wavePattern(vWorldPos + vec3(0.0, eps, 0.0), uTime) - h0;
          float hz = wavePattern(vWorldPos + vec3(0.0, 0.0, eps), uTime) - h0;
          vec3 rippleGrad = vec3(hx, hy, hz);
          rippleGrad -= N * dot(rippleGrad, N);
          vec3 Nw = safeNormalize(N - rippleGrad * 1.45, N);

          float ndl = max(dot(Nw, L), 0.0);
          float dayMix = smoothstep(-0.25, 0.65, dot(N, L));
          float fresnel = pow(max(1.0 - max(dot(Nw, V), 0.0), 1e-4), 3.2);

          // Rich sunlit ocean palette + animated wave crest highlights
          vec3 waterCol = mix(uDeepColor, uShallowColor, 0.35 + 0.55 * dayMix + h0 * 0.12);
          waterCol = mix(waterCol, uHorizonColor, fresnel * (0.38 + 0.35 * dayMix));

          // Crisp sunlit Blinn-Phong specular glint + micro wave sparkle
          vec3 H = safeNormalize(L + V, N);
          float specBroad = pow(max(dot(Nw, H), 1e-4), 48.0) * 0.45;
          float specGlint = pow(max(dot(Nw, H), 1e-4), 220.0) * 1.15;
          float foamCrest = smoothstep(0.62, 0.92, h0) * (0.09 + 0.1 * dayMix);

          vec3 finalCol = waterCol * (0.48 + 0.68 * ndl)
            + uSunSpecColor * (specBroad + specGlint) * dayMix
            + vec3(0.85, 0.96, 1.0) * foamCrest;

          float alpha = clamp(uOpacity + fresnel * 0.12, 0.18, 0.94);
          gl_FragColor = vec4(clamp(finalCol, vec3(0.0), vec3(6.0)), clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.renderOrder = 2;
    this.root.add(this.oceanMesh);
  }

  private buildAtmosphere(): void {
    // Outer Sun-Aware Fresnel Halo (BackSide, visible smoothly outside planet limb)
    const outerGeo = new THREE.SphereGeometry(PLANET_RADIUS * 1.135, 64, 48);
    const outerMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayColor: { value: new THREE.Color(0x56c2ff) },
        uTwilightColor: { value: new THREE.Color(0x2563eb) },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uDayColor;
        uniform vec3 uTwilightColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        vec3 safeNormalize(vec3 v, vec3 fallback) {
          float l2 = dot(v, v);
          return l2 > 1e-12 ? v * inversesqrt(l2) : fallback;
        }
        void main() {
          vec3 N = safeNormalize(vWorldNormal, safeNormalize(vWorldPos, vec3(0.0, 1.0, 0.0)));
          vec3 V = safeNormalize(cameraPosition - vWorldPos, -N);
          float viewDot = clamp(-dot(N, V), 0.0, 1.0);
          float sunSide = smoothstep(-0.35, 0.65, dot(N, safeNormalize(uSunDir, vec3(0.0, 1.0, 0.0))));
          float glow = pow(max(clamp(viewDot * 1.82, 0.0, 1.0), 1e-4), 3.4) * (0.34 + 0.52 * sunSide);
          vec3 col = mix(uTwilightColor, uDayColor, sunSide);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(glow, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.atmosphereOuter = new THREE.Mesh(outerGeo, outerMat);
    this.atmosphereOuter.renderOrder = 3;
    this.root.add(this.atmosphereOuter);

    // Subtle inner rim atmospheric scatter (FrontSide)
    const innerGeo = new THREE.SphereGeometry(PLANET_RADIUS * 1.018, 64, 48);
    const innerMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x7dd3fc) },
        uSunDir: { value: this.sunDir.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        vec3 safeNormalize(vec3 v, vec3 fallback) {
          float l2 = dot(v, v);
          return l2 > 1e-12 ? v * inversesqrt(l2) : fallback;
        }
        void main() {
          vec3 N = safeNormalize(vWorldNormal, safeNormalize(vWorldPos, vec3(0.0, 1.0, 0.0)));
          vec3 V = safeNormalize(cameraPosition - vWorldPos, N);
          // dot(N, V) can exceed 1.0 by rounding -> negative fresnel -> pow() = NaN on D3D/ANGLE
          float fresnel = clamp(1.0 - max(0.0, dot(N, V)), 0.0, 1.0);
          float sunSide = smoothstep(-0.3, 0.7, dot(N, safeNormalize(uSunDir, vec3(0.0, 1.0, 0.0))));
          float rim = pow(max(fresnel, 1e-4), 4.0) * (0.16 + 0.28 * sunSide);
          gl_FragColor = vec4(clamp(uColor, vec3(0.0), vec3(6.0)), clamp(rim, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.atmosphereInner = new THREE.Mesh(innerGeo, innerMat);
    this.atmosphereInner.renderOrder = 4;
    this.root.add(this.atmosphereInner);
  }

  private buildStarfield(): void {
    const count = 1800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xdbeafe),
      new THREE.Color(0xfef3c7),
      new THREE.Color(0xbae6fd),
      new THREE.Color(0xfde68a),
    ];

    for (let i = 0; i < count; i++) {
      // Uniform distribution on sphere
      const u = tileHash(i * 3 + 1);
      const v = tileHash(i * 3 + 2);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 72 + tileHash(i * 3 + 3) * 68;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const col = palette[i % palette.length];
      const brightness = 0.55 + tileHash(i * 7 + 5) * 0.45;
      colors[i * 3] = col.r * brightness;
      colors[i * 3 + 1] = col.g * brightness;
      colors[i * 3 + 2] = col.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Soft circular star sprite
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
    }
    this.starTexture = new THREE.CanvasTexture(canvas);
    this.starTexture.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.PointsMaterial({
      size: 1.05,
      vertexColors: true,
      map: this.starTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.starfield = new THREE.Points(geo, mat);
    this.root.add(this.starfield);
  }

  private buildMoon(): void {
    // Geodesic hex/pentagon Moon (162 cells) with smooth shared-corner heights, maria basins & crater rims
    const MOON_RADIUS = 1.25;
    const cells = buildGeodesicSphere(2).cells;
    const index = buildCornerIndex(cells);
    const angleBetween = (a: Vec3, b: Vec3): number =>
      Math.acos(THREE.MathUtils.clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1));

    const maria = [0, 1, 2].map((k) => ({
      dir: cells[Math.floor(tileHash(k * 31 + 17) * cells.length)].center,
      radius: 0.5 + tileHash(k * 5 + 9) * 0.3,
    }));
    const craters = cells
      .filter((c) => tileHash(c.id * 7 + 3) < 0.07)
      .map((c) => ({ dir: c.center, radius: 0.3 + tileHash(c.id * 11 + 5) * 0.25 }));

    const regolith = new THREE.Color(0xd9dee6);
    const mareColor = new THREE.Color(0x767c88);
    const heights = new Float32Array(cells.length);
    const cellColors = cells.map((cell) => {
      let h = (tileHash(cell.id * 3 + 1) - 0.5) * 0.012;
      let mare = 0;
      let brightness = 0.93 + tileHash(cell.id * 5 + 2) * 0.07;
      for (const m of maria) {
        const t = 1 - angleBetween(cell.center, m.dir) / m.radius;
        if (t > 0) {
          mare = Math.max(mare, THREE.MathUtils.smoothstep(t, 0, 0.6));
          h -= 0.018 * t;
        }
      }
      for (const cr of craters) {
        const rel = angleBetween(cell.center, cr.dir) / cr.radius;
        if (rel < 0.7) {
          h -= 0.04 * (1 - rel / 0.7); // bowl
          brightness -= 0.07;
        } else if (rel < 1.15) {
          h += 0.024 * (1 - Math.abs(rel - 0.92) / 0.23); // raised rim
          brightness += 0.05;
        }
      }
      heights[cell.id] = h;
      return regolith.clone().lerp(mareColor, mare).multiplyScalar(brightness);
    });

    // Indexed mesh: unique shared corners first, then cell centers -> smooth watertight surface
    const cornerCount = index.cornerTiles.length;
    const vertCount = cornerCount + cells.length;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const tmp = new THREE.Color();
    for (let c = 0; c < cornerCount; c++) {
      const sharing = index.cornerTiles[c];
      let h = 0;
      tmp.setRGB(0, 0, 0);
      for (const t of sharing) {
        h += heights[t];
        tmp.r += cellColors[t].r;
        tmp.g += cellColors[t].g;
        tmp.b += cellColors[t].b;
      }
      const r = MOON_RADIUS * (1 + h / sharing.length);
      positions[c * 3] = index.dirs[c * 3] * r;
      positions[c * 3 + 1] = index.dirs[c * 3 + 1] * r;
      positions[c * 3 + 2] = index.dirs[c * 3 + 2] * r;
      tmp.multiplyScalar(1 / sharing.length).toArray(colors, c * 3);
    }
    const indices: number[] = [];
    for (const cell of cells) {
      const v = cornerCount + cell.id;
      const r = MOON_RADIUS * (1 + heights[cell.id]);
      positions[v * 3] = cell.center.x * r;
      positions[v * 3 + 1] = cell.center.y * r;
      positions[v * 3 + 2] = cell.center.z * r;
      cellColors[cell.id].toArray(colors, v * 3);
      const ids = index.tileCorners[cell.id];
      for (let i = 0; i < ids.length; i++) {
        indices.push(v, ids[i], ids[(i + 1) % ids.length]);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    // Guarantee unit-length normals (radial fallback) so no NaN can reach the lighting shader
    const nAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < nAttr.count; i++) {
      this.tmpVecA.fromBufferAttribute(nAttr, i);
      this.tmpVecB.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      safeNormalize(this.tmpVecA, this.tmpVecB);
      nAttr.setXYZ(i, this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z);
    }
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
    });
    this.moonMesh = new THREE.Mesh(geo, mat);
    this.moonMesh.position.set(22, 3, 8);
    this.root.add(this.moonMesh);
  }

  /** Distant Startplanet seen from the Moon: blue-green globe with a soft glowing atmosphere halo. */
  private buildHomeworldSky(): void {
    const geo = new THREE.SphereGeometry(HOMEWORLD_SKY_RADIUS, 48, 32);
    geo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3),
    );
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      metalness: 0.02,
      emissive: 0x0b2a4a,
      emissiveIntensity: 0.35,
    });
    this.homeworldSkyMesh = new THREE.Mesh(geo, mat);
    this.homeworldSkyMesh.position.copy(HOMEWORLD_SKY_POS);
    this.homeworldSkyMesh.visible = false;
    this.root.add(this.homeworldSkyMesh);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.22,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.homeworldHalo = new THREE.Mesh(new THREE.SphereGeometry(HOMEWORLD_SKY_RADIUS * 1.12, 32, 24), haloMat);
    this.homeworldHalo.position.copy(HOMEWORLD_SKY_POS);
    this.homeworldHalo.visible = false;
    this.root.add(this.homeworldHalo);
  }

  /** Paints the sky globe from the live home tiles (nearest tile biome per vertex) each time we leave home. */
  private paintHomeworldSky(): void {
    const homeTiles = this.engine.state.tiles;
    const geo = this.homeworldSkyMesh.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      this.tmpVecA.fromBufferAttribute(pos, i).normalize();
      let best = homeTiles[0];
      let bestDot = -2;
      for (const t of homeTiles) {
        const d = this.tmpVecA.x * t.center.x + this.tmpVecA.y * t.center.y + this.tmpVecA.z * t.center.z;
        if (d > bestDot) {
          bestDot = d;
          best = t;
        }
      }
      this.tmpColor.setHex(BIOME_COLORS[best.biome]);
      col.setXYZ(i, this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
    }
    col.needsUpdate = true;
  }

  private rebuildClouds(): void {
    this.disposeClouds();
    for (const cloud of this.engine.state.clouds) {
      const group = new THREE.Group();
      const baseOpacity = cloud.isRain ? 0.72 : 0.78;
      const mat = new THREE.MeshLambertMaterial({
        color: cloud.isRain ? 0x9db4cc : 0xf8fbff,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
      });

      const s = cloud.radius * 0.48;
      // 4 overlapping fluffy puffs flattened vertically into a cute diorama cloud
      const puffSpecs: [number, number, number, number, number, number][] = [
        [0, 0.04, 0, s * 1.0, s * 0.44, s * 0.85],
        [s * 0.72, -0.02, s * 0.14, s * 0.72, s * 0.36, s * 0.68],
        [-s * 0.72, -0.01, -s * 0.12, s * 0.76, s * 0.38, s * 0.7],
        [s * 0.15, 0.02, -s * 0.48, s * 0.64, s * 0.34, s * 0.62],
      ];

      for (const [px, py, pz, sx, sy, sz] of puffSpecs) {
        const puff = new THREE.Mesh(this.cloudPuffGeo, mat);
        puff.position.set(px, py, pz);
        puff.scale.set(sx, sy, sz);
        group.add(puff);
      }

      group.renderOrder = 6;
      this.cloudsGroup.add(group);
      this.cloudRigs.push({ group, material: mat, baseOpacity });
    }
  }

  private disposeClouds(): void {
    for (const rig of this.cloudRigs) {
      this.cloudsGroup.remove(rig.group);
      rig.material.dispose();
    }
    this.cloudRigs = [];
  }

  private updateTileRingGeometry(line: THREE.LineLoop, tile: Tile, lift: number): void {
    const cornerIds = this.corners.tileCorners[tile.id];
    const rCenter = this.tileCenterRadius[tile.id];
    const pts = new Float32Array(tile.corners.length * 3);
    for (let i = 0; i < tile.corners.length; i++) {
      const c = tile.corners[i];
      // Hug the continuous terrain: shared smooth corner height, pulled 3.5% toward the center
      const r = this.cornerRadius[cornerIds[i]] * 0.965 + rCenter * 0.035 + lift;
      this.tmpVecC
        .set(
          c.x * 0.965 + tile.center.x * 0.035,
          c.y * 0.965 + tile.center.y * 0.035,
          c.z * 0.965 + tile.center.z * 0.035,
        )
        .normalize()
        .multiplyScalar(r);
      pts[i * 3] = this.tmpVecC.x;
      pts[i * 3 + 1] = this.tmpVecC.y;
      pts[i * 3 + 2] = this.tmpVecC.z;
    }
    line.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    line.geometry = geo;
  }

  private getActionHighlightHex(action: WorldActionId): number {
    switch (action) {
      case 'inspect':
        return 0xe0f2fe;
      case 'spawn_freshwater':
      case 'spawn_fish':
      case 'create_lake':
        return 0x38bdf8;
      case 'spawn_forest':
      case 'spawn_herbs':
      case 'spawn_fiber':
      case 'create_grove':
      case 'raise_island':
      case 'bless_soil':
        return 0x4ade80;
      case 'sky_rain':
        return 0x38bdf8;
      case 'call_meteor':
        return 0xe879f9;
      case 'spawn_berries':
        return 0xfb7185;
      case 'spawn_cattle':
      case 'spawn_sheep':
      case 'spawn_wild_game':
      case 'spawn_bees':
      case 'spawn_horses':
        return 0xfbbf24;
      case 'spawn_salt':
        return 0xf8fafc;
      case 'spawn_clay':
      case 'spawn_copper':
        return 0xf97316;
      case 'spawn_stone':
      case 'spawn_iron':
      case 'spawn_coal':
      case 'raise_mountain':
        return 0xe2e8f0;
      case 'spawn_gold':
        return 0xfacc15;
      case 'spawn_quartz':
      case 'create_monolith':
        return 0xc084fc;
      case 'spawn_oil':
        return 0x6366f1;
      case 'spawn_civ':
      case 'expand_city':
      case 'give_flint':
      case 'give_pickaxe':
      case 'give_donkey':
      case 'give_plow':
      case 'give_cart':
      case 'give_herbal_book':
      case 'give_sail':
      case 'give_steam_valve':
        return 0xfbbf24;
      case 'deploy_artifact':
        return 0xf5b942;
      case 'place_artifact_seed':
      case 'place_artifact_silence':
      case 'place_artifact_compass':
      case 'place_artifact_archive':
      case 'place_artifact_harmony':
      case 'place_artifact_forge':
      case 'place_artifact_prism':
        return 0xe879f9;
      case 'risk_drought':
      case 'risk_storm':
      case 'risk_raiders':
        return 0xf43f5e;
      case 'spawn_helium3':
      case 'observatory_lens':
      case 'drive_breakthrough':
      case 'first_contact_signal':
        return 0x22d3ee;
      case 'spawn_water_ice':
        return 0xbae6fd;
      case 'spawn_lunar_titanium':
        return 0xc7d2fe;
      case 'supply_capsule':
      case 'refresh_deposit':
      case 'star_seed':
        return 0x34d399;
      case 'dyson_spark':
      case 'builders_echo':
        return 0xf5b942;
    }
  }
}
