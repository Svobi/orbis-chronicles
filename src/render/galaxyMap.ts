import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WorldEngine } from '../sim/engine';
import { getSystemOfBody } from '../sim/galaxy';
import { isMegaprojectCompleted } from '../sim/megaprojects';
import { getMissionProgress } from '../sim/missions';
import { StarSystem } from '../sim/types';
import { makeGlowTexture, makeLabelTexture } from './systemMap';

export interface GalaxyMapCallbacks {
  onSelectSystemFromGalaxyMap: (systemId: string) => void;
}

/** Scene units per light year. */
const LY_SCALE = 1.6;
const MAX_WARP_SPARKS = 24;
const NEBULA_PARTICLES = 2600;

interface SystemVisual {
  system: StarSystem;
  core: THREE.Mesh;
  pos: THREE.Vector3;
}

/** Deterministic LCG so the nebula backdrop never changes between sessions. */
function makeRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/**
 * Interactive 3D galaxy map (Phase 6C): a serene spiral-nebula dust backdrop, glowing stars for the home
 * system and the 4 neighbor systems (undiscovered ones as faint redacted signals), translucent alien
 * territory aura rings, dashed jump lanes between discovered systems and moving warp-ship sparks.
 * Clicking a discovered star reports its system id.
 */
export class GalaxyMapController {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  private readonly engine: WorldEngine;
  private readonly domElement: HTMLElement;
  private readonly callbacks: GalaxyMapCallbacks;
  private readonly controls: OrbitControls;

  /** Static disposables (backdrop, spark pool) */
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  /** Per-rebuild disposables (stars, rings, lanes, labels) */
  private dynamic: { geos: THREE.BufferGeometry[]; mats: THREE.Material[]; texs: THREE.Texture[] } = {
    geos: [],
    mats: [],
    texs: [],
  };
  private readonly systemGroup = new THREE.Group();
  private systemVisuals: SystemVisual[] = [];
  private signature = '';

  private readonly sparks: THREE.Sprite[] = [];
  private readonly ringMeshes: THREE.Mesh[] = [];
  private readonly nebula: THREE.Points;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  private active = false;
  private pointerDown = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private time = 0;

  constructor(engine: WorldEngine, domElement: HTMLElement, callbacks: GalaxyMapCallbacks) {
    this.engine = engine;
    this.domElement = domElement;
    this.callbacks = callbacks;

    this.scene.background = new THREE.Color(0x04070f);
    const aspect = Math.max(1, domElement.clientWidth) / Math.max(1, domElement.clientHeight);
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 600);
    this.camera.position.set(0, 26, 30);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 90;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.screenSpacePanning = false;
    this.controls.enabled = false;
    this.controls.update();

    const rand = makeRand(4711);
    const dotTex = this.trackTex(makeGlowTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0.22)'));

    // Spiral nebula dust: two logarithmic arms around a distant galactic core
    const pos = new Float32Array(NEBULA_PARTICLES * 3);
    const col = new Float32Array(NEBULA_PARTICLES * 3);
    const ice = new THREE.Color(0x67d4f1);
    const violet = new THREE.Color(0xa78bfa);
    const amber = new THREE.Color(0xf5b942);
    const c = new THREE.Color();
    const coreX = -34;
    const coreZ = -46;
    for (let i = 0; i < NEBULA_PARTICLES; i++) {
      const arm = i % 2;
      const t = rand();
      const angle = t * Math.PI * 3.2 + arm * Math.PI;
      const radius = 4 + t * 88;
      const spread = 3 + t * 9;
      pos[i * 3] = coreX + Math.cos(angle) * radius + (rand() - 0.5) * spread;
      pos[i * 3 + 1] = -6 + (rand() - 0.5) * 3.5;
      pos[i * 3 + 2] = coreZ + Math.sin(angle) * radius + (rand() - 0.5) * spread;
      c.copy(t < 0.18 ? amber : ice).lerp(violet, rand() * 0.7);
      const fade = 0.25 + (1 - t) * 0.45;
      col[i * 3] = c.r * fade;
      col[i * 3 + 1] = c.g * fade;
      col[i * 3 + 2] = c.b * fade;
    }
    const nebulaGeo = this.trackGeo(new THREE.BufferGeometry());
    nebulaGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    nebulaGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.nebula = new THREE.Points(
      nebulaGeo,
      this.track(
        new THREE.PointsMaterial({
          size: 1.6,
          map: dotTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        }),
      ),
    );
    this.scene.add(this.nebula);

    // Far background star field
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 220 + rand() * 80;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = this.trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(new THREE.Points(starGeo, this.track(new THREE.PointsMaterial({ color: 0x93a4b8, size: 0.8, sizeAttenuation: true }))));

    this.scene.add(this.systemGroup);

    // Warp-ship spark pool
    const sparkMat = this.track(
      new THREE.SpriteMaterial({
        map: dotTex,
        color: new THREE.Color(0x67d4f1).multiplyScalar(1.8),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    for (let i = 0; i < MAX_WARP_SPARKS; i++) {
      const spark = new THREE.Sprite(sparkMat);
      spark.scale.setScalar(0.9);
      spark.visible = false;
      this.scene.add(spark);
      this.sparks.push(spark);
    }

    this.rebuild();
  }

  public setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.controls.enabled = active;
    if (active) {
      this.domElement.addEventListener('pointerdown', this.handlePointerDown);
      this.domElement.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      this.rebuild();
    } else {
      this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
      this.domElement.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
      this.domElement.style.cursor = '';
      this.pointerDown = false;
    }
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number): void {
    this.time += Math.min(0.1, Math.max(0, dt));
    if (this.computeSignature() !== this.signature) this.rebuild();
    this.nebula.rotation.y = this.time * 0.004;
    for (let i = 0; i < this.ringMeshes.length; i++) {
      this.ringMeshes[i].rotation.z = this.time * (i % 2 === 0 ? 0.05 : -0.04);
    }
    this.updateSparks();
    this.controls.update();
  }

  public dispose(): void {
    this.setActive(false);
    this.controls.dispose();
    this.clearDynamic();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }

  private track<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }

  private computeSignature(): string {
    const s = this.engine.state;
    return [
      `gate:${isMegaprojectCompleted(s, 'jump_gate_network') ? 1 : 0}`,
      ...s.starSystems.map((x) => `${x.id}:${x.discovered ? 1 : 0}`),
      ...s.alienPowers.map((a) => `${a.id}:${a.contactedByCivIds.length}`),
    ].join('|');
  }

  private clearDynamic(): void {
    this.systemGroup.clear();
    for (const g of this.dynamic.geos) g.dispose();
    for (const m of this.dynamic.mats) m.dispose();
    for (const t of this.dynamic.texs) t.dispose();
    this.dynamic = { geos: [], mats: [], texs: [] };
    this.systemVisuals = [];
    this.ringMeshes.length = 0;
  }

  private systemPos(sys: StarSystem): THREE.Vector3 {
    return new THREE.Vector3(sys.pos.x * LY_SCALE, sys.pos.y * LY_SCALE, sys.pos.z * LY_SCALE);
  }

  private rebuild(): void {
    this.clearDynamic();
    this.signature = this.computeSignature();
    const d = this.dynamic;
    const state = this.engine.state;
    const coreGeo = new THREE.SphereGeometry(0.42, 24, 12);
    d.geos.push(coreGeo);

    const discoveredVisuals: SystemVisual[] = [];
    for (const sys of state.starSystems) {
      const pos = this.systemPos(sys);
      const isHome = sys.distanceLy === 0;
      const color = sys.discovered ? new THREE.Color(sys.starColor) : new THREE.Color(0x2a384a);

      // Star core (HDR > 1 blooms; colors stay finite)
      const coreMat = new THREE.MeshBasicMaterial({
        color: sys.discovered ? color.clone().multiplyScalar(isHome ? 2.4 : 2.0) : color,
        transparent: !sys.discovered,
        opacity: sys.discovered ? 1 : 0.6,
      });
      d.mats.push(coreMat);
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.copy(pos);
      core.scale.setScalar(isHome ? 1.3 : sys.discovered ? 1 : 0.7);
      this.systemGroup.add(core);

      // Soft glow halo
      const glowTex = makeGlowTexture(
        sys.discovered ? 'rgba(255,255,255,0.9)' : 'rgba(147,164,184,0.5)',
        sys.discovered ? 'rgba(255,255,255,0.25)' : 'rgba(147,164,184,0.12)',
      );
      d.texs.push(glowTex);
      const glowMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: sys.discovered ? color : new THREE.Color(0x93a4b8),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      });
      d.mats.push(glowMat);
      const glow = new THREE.Sprite(glowMat);
      glow.position.copy(pos);
      glow.scale.setScalar(sys.discovered ? (isHome ? 5 : 4) : 2.2);
      this.systemGroup.add(glow);

      // Label (undiscovered: redacted deep-space signal)
      const labelTex = makeLabelTexture(
        sys.discovered ? `${isHome ? '☀️ ' : ''}${sys.name}` : '??? Tiefraum-Signal',
        sys.discovered ? '#eef4fa' : '#93a4b8',
      );
      d.texs.push(labelTex);
      const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false, depthTest: false });
      d.mats.push(labelMat);
      const label = new THREE.Sprite(labelMat);
      label.scale.set(4, 1, 1);
      label.position.set(pos.x, pos.y + 1.5, pos.z);
      label.renderOrder = 20;
      this.systemGroup.add(label);

      // Alien territory aura rings (one per power living here)
      if (sys.discovered) {
        state.alienPowers
          .filter((a) => a.homeSystemId === sys.id)
          .forEach((alien, i) => {
            const inner = 2.1 + i * 0.75;
            const ringGeo = new THREE.RingGeometry(inner, inner + 0.32, 64);
            d.geos.push(ringGeo);
            const ringMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color(alien.color),
              transparent: true,
              opacity: alien.contactedByCivIds.length > 0 ? 0.32 : 0.16,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            });
            d.mats.push(ringMat);
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.copy(pos);
            ring.rotation.x = -Math.PI / 2;
            this.systemGroup.add(ring);
            this.ringMeshes.push(ring);
          });
      }

      const visual: SystemVisual = { system: sys, core, pos };
      this.systemVisuals.push(visual);
      if (sys.discovered) discoveredVisuals.push(visual);
    }

    // Jump lanes: dashed normally, crisp glowing cyan/ice-blue gate beams once Sprungtor-Netz is complete!
    const home = discoveredVisuals.find((v) => v.system.distanceLy === 0);
    const neighbors = discoveredVisuals.filter((v) => v.system.distanceLy > 0);
    const segments: [THREE.Vector3, THREE.Vector3][] = [];
    if (home) for (const n of neighbors) segments.push([home.pos, n.pos]);
    for (let i = 1; i < neighbors.length; i++) segments.push([neighbors[i - 1].pos, neighbors[i].pos]);
    if (segments.length > 0) {
      const gateComplete = isMegaprojectCompleted(state, 'jump_gate_network');
      const laneMat = gateComplete
        ? new THREE.LineBasicMaterial({
            color: new THREE.Color(0x67d4f1).multiplyScalar(1.85),
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
          })
        : new THREE.LineDashedMaterial({
            color: 0x67d4f1,
            transparent: true,
            opacity: 0.45,
            dashSize: 0.5,
            gapSize: 0.35,
          });
      d.mats.push(laneMat);
      for (const [a, b] of segments) {
        const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
        d.geos.push(geo);
        const line = new THREE.Line(geo, laneMat);
        if (!gateComplete) line.computeLineDistances();
        this.systemGroup.add(line);
      }
    }
  }

  private updateSparks(): void {
    const state = this.engine.state;
    let idx = 0;
    for (const m of state.missions) {
      if (idx >= MAX_WARP_SPARKS || m.status !== 'en_route' || (m.drive !== 'warp' && m.drive !== 'gate')) continue;
      const from = getSystemOfBody(state, m.fromBodyId);
      const to = getSystemOfBody(state, m.toBodyId);
      if (!from || !to) continue;
      const a = this.systemPos(from);
      const b = this.systemPos(to);
      const p = getMissionProgress(state, m);
      const lift = Math.sin(p * Math.PI) * Math.max(0.6, a.distanceTo(b) * 0.08);
      this.tmpA.copy(a).lerp(b, p);
      this.tmpA.y += lift;
      const spark = this.sparks[idx];
      spark.position.copy(this.tmpA);
      spark.scale.setScalar(0.75 + Math.sin(this.time * 6 + idx) * 0.15);
      spark.visible = true;
      idx++;
    }
    for (let i = idx; i < MAX_WARP_SPARKS; i++) this.sparks[i].visible = false;
  }

  private pickSystem(clientX: number, clientY: number): SystemVisual | null {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const discovered = this.systemVisuals.filter((v) => v.system.discovered);
    const hit = this.raycaster.intersectObjects(
      discovered.map((v) => v.core),
      false,
    )[0];
    if (hit) return discovered.find((v) => v.core === hit.object) ?? null;
    let best: SystemVisual | null = null;
    let bestPx = 30;
    for (const v of discovered) {
      const s = this.tmpB.copy(v.pos).project(this.camera);
      const px = Math.hypot(((s.x + 1) / 2) * rect.width + rect.left - clientX, ((1 - s.y) / 2) * rect.height + rect.top - clientY);
      if (s.z < 1 && px < bestPx) {
        bestPx = px;
        best = v;
      }
    }
    return best;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDown = true;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    this.domElement.style.cursor = this.pickSystem(e.clientX, e.clientY) ? 'pointer' : 'grab';
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDown || e.button !== 0) return;
    this.pointerDown = false;
    if (Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) >= 6) return;
    const picked = this.pickSystem(e.clientX, e.clientY);
    if (picked) this.callbacks.onSelectSystemFromGalaxyMap(picked.system.id);
  };
}
