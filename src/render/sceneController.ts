import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WorldEngine } from '../sim/engine';
import { CelestialBodyId, OverlayMode, SelectionTarget, WorldActionId } from '../sim/types';
import { Vec3, angleBetween3, norm3 } from '../sim/vec3';
import { PLANET_RADIUS, getPlanetRadius } from '../sim/worldGen';
import { DioramaRenderer } from './dioramaRenderer';
import { GalaxyMapController } from './galaxyMap';
import { OrbitalCamera } from './orbitalCamera';
import { PlanetMeshController } from './planetMesh';
import { SystemMapController } from './systemMap';

export type SceneViewMode = 'surface' | 'system' | 'galaxy';

export interface SceneControllerCallbacks {
  onSelect: (target: SelectionTarget) => void;
  onTileAction: (tileId: number) => void;
  onCameraAltitudeChange?: (orbitalFactor: number) => void;
  /** Phase 6B: a discovered body was clicked on the 3D system map */
  onSelectBodyFromSystemMap?: (bodyId: CelestialBodyId) => void;
  /** Phase 6C: a discovered star system was clicked on the 3D galaxy map */
  onSelectSystemFromGalaxyMap?: (systemId: string) => void;
}

const PICK_SPHERE_RADIUS = PLANET_RADIUS + 0.1;

/**
 * Replaces any NaN / Inf pixel with black and clamps HDR range BEFORE the bloom mip chain.
 * On Windows ANGLE (D3D11) a single non-finite HalfFloat pixel otherwise gets smeared by
 * UnrealBloomPass's downsample/blur chain into a huge black stair-stepped rectangle.
 * Uses IEEE bit tests (floatBitsToUint) because compilers may optimize away isnan() / x != x.
 */
const NAN_SCRUB_SHADER = {
  name: 'NanScrubShader',
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    bool nonFinite(float x) {
      return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u;
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      if (nonFinite(c.r) || nonFinite(c.g) || nonFinite(c.b) || nonFinite(c.a)) c = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = vec4(clamp(c.rgb, vec3(0.0), vec3(64.0)), clamp(c.a, 0.0, 1.0));
    }
  `,
};
export const SUN_LIGHT_POS = new THREE.Vector3(24, 16, 20);

/**
 * Coordinates the Three.js WebGLRenderer, procedural IBL (RoomEnvironment),
 * soft PCF shadows, HDR multisampled EffectComposer + subtle UnrealBloomPass,
 * Quaternion OrbitalCamera, 3D PlanetMeshController, Instanced DioramaRenderer,
 * simulation step loop, and generous 2-step raycast picking.
 */
export class SceneController {
  private readonly container: HTMLElement;
  private readonly engine: WorldEngine;
  private readonly callbacks: SceneControllerCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envTexture: THREE.Texture;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly systemMap: SystemMapController;
  private readonly galaxyMap: GalaxyMapController;
  private viewMode: SceneViewMode = 'surface';
  private readonly composerTarget: THREE.WebGLRenderTarget;
  private readonly bloomPass: UnrealBloomPass;
  private bloomEnabled = true;

  private readonly orbitalCamera: OrbitalCamera;
  private readonly planetMesh: PlanetMeshController;
  private readonly diorama: DioramaRenderer;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pickSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), PICK_SPHERE_RADIUS);
  private readonly pointerNdc = new THREE.Vector2();
  private readonly tmpHit = new THREE.Vector3();

  private activeAction: WorldActionId = 'inspect';
  private speed = 0;
  private selectedTarget: SelectionTarget = null;
  private followCitizenId: number | null = null;
  private lastReportedAltitude = -1;

  // Click vs drag tracking for generous 2-step picking
  private pointerDown = false;
  private pointerDownX = 0;
  private pointerDownY = 0;

  private resizeObserver: ResizeObserver;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    engine: WorldEngine,
    callbacks: SceneControllerCallbacks,
  ) {
    this.container = container;
    this.engine = engine;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Soft PCF shadow map (PCFSoftShadowMap is deprecated in modern Three.js)
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050914);

    // Procedural IBL via PMREMGenerator + RoomEnvironment for crisp PBR metal/crystal/glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.52;

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.25, 260);

    // Sculpted 3-point + hemisphere cosmic lighting
    const hemiLight = new THREE.HemisphereLight(0xd8eeff, 0x26354d, 0.78);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.15);
    sunLight.position.copy(SUN_LIGHT_POS);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.left = -13;
    sunLight.shadow.camera.right = 13;
    sunLight.shadow.camera.top = 13;
    sunLight.shadow.camera.bottom = -13;
    sunLight.shadow.camera.near = 6;
    sunLight.shadow.camera.far = 56;
    sunLight.shadow.normalBias = 0.032;
    sunLight.shadow.bias = -0.0002;
    sunLight.shadow.radius = 2.4;
    sunLight.shadow.intensity = 0.52;
    this.sunLight = sunLight;
    this.scene.add(sunLight);

    // Cool cosmic rim backlight opposite the sun for crisp orbital silhouette separation
    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.62);
    rimLight.position.set(-22, -10, -24);
    this.scene.add(rimLight);

    // Gentle camera-following fill light so the far hemisphere stays softly legible
    this.fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.44);
    this.scene.add(this.fillLight);

    // Multisampled HDR EffectComposer + subtle UnrealBloomPass + OutputPass
    this.composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, this.composerTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(new ShaderPass(NAN_SCRUB_SHADER));
    // High luminance threshold (0.88) ensures ONLY true glowing emissives bloom softly!
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.34, 0.42, 0.88);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.orbitalCamera = new OrbitalCamera(this.camera, this.renderer.domElement, {
      initialDistance: 22.5,
      onManualMove: () => {
        this.followCitizenId = null;
      },
    });

    this.planetMesh = new PlanetMeshController(this.engine, SUN_LIGHT_POS);
    this.scene.add(this.planetMesh.root);

    this.diorama = new DioramaRenderer(this.engine);
    this.scene.add(this.diorama.root);

    this.systemMap = new SystemMapController(this.engine, this.renderer.domElement, {
      onSelectBodyFromSystemMap: (bodyId) => this.callbacks.onSelectBodyFromSystemMap?.(bodyId),
    });
    this.galaxyMap = new GalaxyMapController(this.engine, this.renderer.domElement, {
      onSelectSystemFromGalaxyMap: (systemId) => this.callbacks.onSelectSystemFromGalaxyMap?.(systemId),
    });

    this.syncBodyScale();

    // Smoothly welcome the player onto the starting civilization's capital settlement!
    this.focusInitialCapital(true);

    // Pointer events for hover preview & 2-step click picking
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);

    // Responsive container resize
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Start render & simulation loop
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  /** Shows the 3-ring prayer radius of the civ that sacrificed the selected card (null hides it). */
  public setPrayerHighlightCivId(civId: number | null): void {
    this.planetMesh.setPrayerHighlightCivId(civId);
  }

  public getViewMode(): SceneViewMode {
    return this.viewMode;
  }

  /**
   * Switches between the planet surface, the 3D system map and the 3D galaxy map. All three share one
   * renderer & bloom chain; only the active map listens to pointer input, so no WebGL resources leak.
   */
  public setViewMode(mode: SceneViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    const onMap = mode !== 'surface';
    this.orbitalCamera.setInputEnabled(!onMap);
    this.systemMap.setActive(mode === 'system');
    this.galaxyMap.setActive(mode === 'galaxy');
    const view =
      mode === 'system' ? this.systemMap : mode === 'galaxy' ? this.galaxyMap : { scene: this.scene, camera: this.camera };
    this.renderPass.scene = view.scene;
    this.renderPass.camera = view.camera;
    if (onMap) this.planetMesh.setHoveredTile(null, this.activeAction);
    this.renderer.domElement.style.cursor = onMap ? 'grab' : '';
  }

  public setActiveAction(action: WorldActionId): void {
    this.activeAction = action;
  }

  public setOverlayMode(mode: OverlayMode): void {
    this.planetMesh.setOverlayMode(mode);
  }

  public setSpeed(speed: number): void {
    this.speed = Math.max(0, speed);
  }

  public applyVisualSettings(opts: {
    showClouds: boolean;
    showAtmosphere: boolean;
    enableBloom?: boolean;
    cameraSensitivity: number;
  }): void {
    this.planetMesh.setShowClouds(opts.showClouds);
    this.planetMesh.setShowAtmosphere(opts.showAtmosphere);
    if (opts.enableBloom !== undefined) {
      this.bloomEnabled = opts.enableBloom;
      this.bloomPass.enabled = opts.enableBloom;
    }
    this.orbitalCamera.setSensitivity(opts.cameraSensitivity);
  }

  public setSelectedTarget(target: SelectionTarget): void {
    this.selectedTarget = target;
    this.syncSelectionVisuals();
  }

  public setFollowCitizenId(citizenId: number | null): void {
    this.followCitizenId = citizenId;
    if (citizenId === null) {
      this.orbitalCamera.setFollowTarget(null);
      return;
    }
    const citizen = this.engine.state.citizens.find((c) => c.id === citizenId);
    if (citizen) {
      this.orbitalCamera.setFollowTarget(citizen.pos);
    } else {
      this.followCitizenId = null;
      this.orbitalCamera.setFollowTarget(null);
    }
  }

  public flyTo(unitPos: Vec3, targetDistance?: number): void {
    this.followCitizenId = null;
    this.orbitalCamera.setFollowTarget(null);
    this.orbitalCamera.flyTo(unitPos, targetDistance);
  }

  private syncBodyScale(): void {
    const body = this.engine.getActiveBody();
    const baseRadius = body.id === 'home' ? getPlanetRadius(this.engine.state.planetSize) : PLANET_RADIUS;
    const effectiveRadius = baseRadius * body.visualScale;
    this.pickSphere.radius = effectiveRadius + 0.1;
    this.orbitalCamera.setBodyScale(body.visualScale, baseRadius);
    const shadowExtent = effectiveRadius + 3.5;
    this.sunLight.shadow.camera.left = -shadowExtent;
    this.sunLight.shadow.camera.right = shadowExtent;
    this.sunLight.shadow.camera.top = shadowExtent;
    this.sunLight.shadow.camera.bottom = -shadowExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();
  }

  /**
   * Switches the viewport to the engine's active celestial body (call after engine.setActiveBody):
   * clears follow & selection visuals, rebuilds terrain + props, and frames the newly focused body.
   */
  public switchBody(focusTileId?: number): void {
    this.followCitizenId = null;
    this.orbitalCamera.setFollowTarget(null);
    this.selectedTarget = null;
    this.planetMesh.rebuild();
    this.diorama.setSelectedCitizenId(null);
    this.diorama.rebuildStaticProps();
    this.syncSelectionVisuals();
    this.syncBodyScale();
    const body = this.engine.getActiveBody();
    if (body.id === 'home') {
      this.focusInitialCapital(true);
    } else {
      const tiles = this.engine.getActiveTiles();
      const colony = this.engine.state.colonies.find((c) => c.bodyId === body.id);
      const showcase =
        (focusTileId !== undefined ? tiles[focusTileId] : undefined) ??
        (colony ? tiles[colony.tileId] : undefined) ??
        tiles.find((t) => t.resource === 'helium3') ??
        tiles.find((t) => t.resource !== 'none') ??
        tiles[0];
      const focusPos: Vec3 = showcase ? showcase.center : { x: 0, y: 0.25, z: 1 };
      this.orbitalCamera.snapTo(norm3({ x: focusPos.x + 0.3, y: focusPos.y + 0.2, z: focusPos.z + 0.2 }), 30);
      this.orbitalCamera.flyTo(focusPos, 21, 1.05);
    }
  }

  public rebuildPlanet(): void {
    this.followCitizenId = null;
    this.orbitalCamera.setFollowTarget(null);
    this.selectedTarget = null;
    this.planetMesh.rebuild();
    this.diorama.setSelectedCitizenId(null);
    this.diorama.rebuildStaticProps();
    this.syncBodyScale();
    this.focusInitialCapital(true);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);

    this.orbitalCamera.dispose();
    this.systemMap.dispose();
    this.galaxyMap.dispose();
    this.planetMesh.dispose();
    this.diorama.dispose();
    this.composer.dispose();
    this.composerTarget.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private focusInitialCapital(animateIn: boolean): void {
    const cap = this.engine.state.settlements[0];
    const capTile = cap ? this.engine.state.tiles[cap.tileId] : null;
    const scenicLand =
      capTile ??
      this.engine.state.tiles.find((t) => !t.isWater && t.biome === 'grassland') ??
      this.engine.state.tiles.find((t) => !t.isWater);
    const focusPos: Vec3 = scenicLand ? scenicLand.center : { x: 0, y: 0.25, z: 1 };
    const homeRadius = getPlanetRadius(this.engine.state.planetSize);
    const altOffset = homeRadius - PLANET_RADIUS;
    const targetDist = (capTile ? 18.5 : 24.5) + altOffset;

    if (animateIn) {
      const offsetPos = norm3({
        x: focusPos.x + 0.26,
        y: focusPos.y + 0.14,
        z: focusPos.z + 0.18,
      });
      this.orbitalCamera.snapTo(offsetPos, targetDist + 5);
      this.orbitalCamera.flyTo(focusPos, targetDist, 1.05);
    } else {
      this.orbitalCamera.snapTo(focusPos, targetDist);
    }
  }

  private readonly animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(Math.max((now - this.lastFrameTime) / 1000, 0), 0.1);
    this.lastFrameTime = now;
    this.elapsedTime += dt;

    // 1. Advance deterministic world simulation
    if (this.speed > 0) {
      this.engine.step(dt * this.speed);
    }

    // System map view: the surface scene is hidden — only the map animates & renders
    if (this.viewMode === 'system') {
      this.systemMap.update();
      if (this.bloomEnabled) this.composer.render();
      else this.renderer.render(this.systemMap.scene, this.systemMap.camera);
      return;
    }
    if (this.viewMode === 'galaxy') {
      this.galaxyMap.update(dt);
      if (this.bloomEnabled) this.composer.render();
      else this.renderer.render(this.galaxyMap.scene, this.galaxyMap.camera);
      return;
    }

    // 2. Keep follow target synced with live citizen position
    if (this.followCitizenId !== null) {
      const citizen = this.engine.state.citizens.find((c) => c.id === this.followCitizenId);
      if (citizen) {
        this.orbitalCamera.setFollowTarget(citizen.pos);
      } else {
        this.followCitizenId = null;
        this.orbitalCamera.setFollowTarget(null);
      }
    }

    // 3. Update quaternion orbital camera
    this.orbitalCamera.update(dt);
    const orbitalFactor = this.orbitalCamera.getOrbitalFactor();
    if (
      this.callbacks.onCameraAltitudeChange &&
      Math.abs(orbitalFactor - this.lastReportedAltitude) > 0.008
    ) {
      this.lastReportedAltitude = orbitalFactor;
      this.callbacks.onCameraAltitudeChange(orbitalFactor);
    }

    // Position soft fill light gently relative to camera (zero per-frame allocations)
    this.fillLight.position.copy(this.camera.position).normalize().multiplyScalar(24);

    // 4. Keep selection ring synced with moving selected citizen
    this.syncSelectionVisuals();

    // 5. Update 3D planet mesh & instanced Mini-Diorama visuals
    const tilesChanged = this.planetMesh.update(this.elapsedTime, orbitalFactor);
    this.diorama.update(this.elapsedTime, tilesChanged);

    // 6. Render frame (HDR MSAA Bloom composer when enabled; direct zero-overhead render when off)
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private syncSelectionVisuals(): void {
    const target = this.selectedTarget;
    if (!target) {
      this.planetMesh.setSelectedTile(null);
      this.planetMesh.setSelectedCitizenPos(null, null);
      this.diorama.setSelectedCitizenId(null);
      return;
    }

    if (target.kind === 'citizen') {
      const c = this.engine.state.citizens.find((x) => x.id === target.id);
      if (c) {
        this.planetMesh.setSelectedTile(null);
        this.planetMesh.setSelectedCitizenPos(c.pos, this.engine.state.tiles[c.tileId] ?? null);
        this.diorama.setSelectedCitizenId(c.id);
      } else {
        this.planetMesh.setSelectedCitizenPos(null, null);
        this.diorama.setSelectedCitizenId(null);
      }
    } else if (target.kind === 'settlement') {
      const s = this.engine.state.settlements.find((x) => x.id === target.id);
      this.planetMesh.setSelectedTile(s ? s.tileId : null);
      this.planetMesh.setSelectedCitizenPos(null, null);
      this.diorama.setSelectedCitizenId(null);
    } else if (target.kind === 'tile') {
      this.planetMesh.setSelectedTile(target.id);
      this.planetMesh.setSelectedCitizenPos(null, null);
      this.diorama.setSelectedCitizenId(null);
    } else if (target.kind === 'civ') {
      const cap = this.engine.state.settlements.find((x) => x.civId === target.id);
      this.planetMesh.setSelectedTile(cap ? cap.tileId : null);
      this.planetMesh.setSelectedCitizenPos(null, null);
      this.diorama.setSelectedCitizenId(null);
    }
  }

  private raycastPlanetDir(clientX: number, clientY: number): Vec3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = this.raycaster.ray.intersectSphere(this.pickSphere, this.tmpHit);
    if (!hit) return null;

    hit.normalize();
    return { x: hit.x, y: hit.y, z: hit.z };
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.viewMode !== 'surface') return;
    if (this.orbitalCamera.isPointerDragging()) {
      this.renderer.domElement.style.cursor = 'grabbing';
      this.planetMesh.setHoveredTile(null, this.activeAction);
      return;
    }

    const hitDir = this.raycastPlanetDir(e.clientX, e.clientY);
    if (!hitDir) {
      this.planetMesh.setHoveredTile(null, this.activeAction);
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }

    const tile = this.engine.findNearestTileOnActiveBody(hitDir);
    this.planetMesh.setHoveredTile(tile.id, this.activeAction);
    this.renderer.domElement.style.cursor =
      this.activeAction === 'inspect' ? 'pointer' : 'crosshair';
  };

  private readonly handlePointerLeave = (): void => {
    this.planetMesh.setHoveredTile(null, this.activeAction);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.viewMode !== 'surface') return;
    this.pointerDown = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDown || e.button !== 0) return;
    this.pointerDown = false;

    const travel = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
    if (travel >= 6) return;

    const hitDir = this.raycastPlanetDir(e.clientX, e.clientY);
    if (!hitDir) {
      if (this.activeAction === 'inspect') {
        this.callbacks.onSelect(null);
      }
      return;
    }

    const nearestTile = this.engine.findNearestTileOnActiveBody(hitDir);

    // Step 1: World action mode triggers directly on the picked tile
    if (this.activeAction !== 'inspect') {
      this.callbacks.onTileAction(nearestTile.id);
      return;
    }

    // Ctrl/Cmd + click always selects the ground tile (skips citizens & settlements).
    // Off-world bodies have no citizens or settlements: select the clicked tile directly
    if (e.ctrlKey || e.metaKey || this.engine.state.activeBodyId !== 'home') {
      this.callbacks.onSelect({ kind: 'tile', id: nearestTile.id });
      return;
    }

    // Step 2: Generous inspect picking (Citizens -> Settlements -> Tile)
    const orbitalFactor = this.orbitalCamera.getOrbitalFactor();
    const citizenTolerance = 0.03 + orbitalFactor * 0.034;

    let bestCitizenId: number | null = null;
    let bestCitizenAngle = citizenTolerance;
    for (const c of this.engine.state.citizens) {
      const ang = angleBetween3(hitDir, c.pos);
      if (ang < bestCitizenAngle) {
        bestCitizenAngle = ang;
        bestCitizenId = c.id;
      }
    }
    if (bestCitizenId !== null) {
      this.callbacks.onSelect({ kind: 'citizen', id: bestCitizenId });
      return;
    }

    if (nearestTile.settlementId !== null) {
      this.callbacks.onSelect({ kind: 'settlement', id: nearestTile.settlementId });
      return;
    }

    const settlementTolerance = 0.048 + orbitalFactor * 0.025;
    let bestSettlementId: number | null = null;
    let bestSettlementAngle = settlementTolerance;
    for (const s of this.engine.state.settlements) {
      const sTile = this.engine.state.tiles[s.tileId];
      if (!sTile) continue;
      const ang = angleBetween3(hitDir, sTile.center);
      if (ang < bestSettlementAngle) {
        bestSettlementAngle = ang;
        bestSettlementId = s.id;
      }
    }
    if (bestSettlementId !== null) {
      this.callbacks.onSelect({ kind: 'settlement', id: bestSettlementId });
      return;
    }

    this.callbacks.onSelect({ kind: 'tile', id: nearestTile.id });
  };

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.systemMap.resize(width, height);
    this.galaxyMap.resize(width, height);
  }
}
