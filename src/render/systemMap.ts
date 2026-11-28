import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WorldEngine } from '../sim/engine';
import { getMegaproject } from '../sim/megaprojects';
import { getMissionProgress, getYearFraction } from '../sim/missions';
import { CelestialBody, CelestialBodyId } from '../sim/types';

export interface SystemMapCallbacks {
  onSelectBodyFromSystemMap: (bodyId: CelestialBodyId) => void;
}

/** Scene units per √AU (keeps inner and outer orbits readable). */
const ORBIT_SCALE = 7;
const MOON_ORBIT_RADIUS = 0.95;
const MAX_SHIP_MARKERS = 32;
const ORBIT_SEGMENTS = 160;
const DYSON_SHARD_COUNT = 240;

const BODY_COLORS: Record<CelestialBody['kind'], number> = {
  home_planet: 0x3b82f6,
  moon: 0xc8d0dc,
  desert_exo: 0xc0603a,
  volcanic_exo: 0xe0663a,
  ice_exo: 0xcfe9f7,
  alien_exo: 0x34d399,
  alien_home: 0xa78bfa,
};

const BODY_RADII: Record<CelestialBody['kind'], number> = {
  home_planet: 0.48,
  moon: 0.17,
  desert_exo: 0.38,
  volcanic_exo: 0.34,
  ice_exo: 0.44,
  alien_exo: 0.4,
  alien_home: 0.42,
};

interface BodyVisual {
  body: CelestialBody;
  mesh: THREE.Mesh;
  orbit: THREE.LineLoop;
  label: THREE.Sprite;
  discovered: boolean;
}

/** Radial-gradient canvas texture (finite alpha everywhere — HDR-bloom safe). */
export function makeGlowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeLabelTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(11,15,20,0.72)';
  const w = Math.min(248, ctx.measureText(text).width + 28);
  ctx.beginPath();
  ctx.roundRect(128 - w / 2, 10, w, 44, 14);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Interactive 3D map of the home star system: a glowing star, circular orbits of every system body
 * (undiscovered worlds as faint dashed orbits with a “?” marker), animated ship markers along
 * transfer arcs for every en-route mission, orbit camera pan/zoom and click-to-visit for discovered bodies.
 */
export class SystemMapController {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;

  private readonly engine: WorldEngine;
  private readonly domElement: HTMLElement;
  private readonly callbacks: SystemMapCallbacks;
  private readonly controls: OrbitControls;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private bodyVisuals: BodyVisual[] = [];
  private bodySignature = '';
  private readonly bodyGroup = new THREE.Group();

  private readonly shipMeshes: THREE.Mesh[] = [];
  private readonly shipGlows: THREE.Sprite[] = [];
  private readonly fusionShipMat: THREE.MeshBasicMaterial;
  private readonly chemicalShipMat: THREE.MeshBasicMaterial;
  private readonly fusionGlowMat: THREE.SpriteMaterial;
  private readonly chemicalGlowMat: THREE.SpriteMaterial;
  private readonly dysonPoints: THREE.Points;
  private readonly dysonGeo: THREE.BufferGeometry;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly positions = new Map<CelestialBodyId, THREE.Vector3>();

  private active = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDown = false;

  constructor(engine: WorldEngine, domElement: HTMLElement, callbacks: SystemMapCallbacks) {
    this.engine = engine;
    this.domElement = domElement;
    this.callbacks = callbacks;

    this.scene.background = new THREE.Color(0x050914);
    const aspect = Math.max(1, domElement.clientWidth) / Math.max(1, domElement.clientHeight);
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 400);
    this.camera.position.set(0, 15, 19);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 60;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.screenSpacePanning = false;
    this.controls.target.set(0, 0, 0);
    this.controls.enabled = false;
    this.controls.update();

    // Lighting: the star lights the planets, a soft ambient keeps night sides legible
    this.scene.add(new THREE.AmbientLight(0x93a4b8, 0.35));
    this.scene.add(new THREE.PointLight(0xffe2a8, 3.2, 0, 0));

    // Warm golden star + additive corona halo (HDR color > 1 blooms, stays finite)
    const starMat = this.track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc861).multiplyScalar(2.4) }));
    const star = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(1.25, 48, 24)), starMat);
    this.scene.add(star);
    const coronaTex = this.trackTex(makeGlowTexture('rgba(255,214,120,0.85)', 'rgba(245,185,66,0.28)'));
    const corona = new THREE.Sprite(
      this.track(new THREE.SpriteMaterial({ map: coronaTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })),
    );
    corona.scale.setScalar(6.5);
    this.scene.add(corona);

    // Dyson Swarm: shimmering golden orbital ring of solar collector shards around the star
    const dysonPos = new Float32Array(DYSON_SHARD_COUNT * 3);
    const dysonCol = new Float32Array(DYSON_SHARD_COUNT * 3);
    const goldA = new THREE.Color(0xf5b942).multiplyScalar(1.55);
    const goldB = new THREE.Color(0xffe08a).multiplyScalar(1.75);
    const shardCol = new THREE.Color();
    let dSeed = 9001;
    const dRand = () => {
      dSeed = (dSeed * 16807) % 2147483647;
      return dSeed / 2147483647;
    };
    for (let i = 0; i < DYSON_SHARD_COUNT; i++) {
      const a = (i / DYSON_SHARD_COUNT) * Math.PI * 2 + (dRand() - 0.5) * 0.2;
      const r = 1.72 + dRand() * 0.68;
      const tiltY = (dRand() - 0.5) * 0.42;
      dysonPos[i * 3] = Math.cos(a) * r;
      dysonPos[i * 3 + 1] = tiltY;
      dysonPos[i * 3 + 2] = Math.sin(a) * r;
      shardCol.copy(goldA).lerp(goldB, dRand());
      dysonCol[i * 3] = shardCol.r;
      dysonCol[i * 3 + 1] = shardCol.g;
      dysonCol[i * 3 + 2] = shardCol.b;
    }
    this.dysonGeo = this.trackGeo(new THREE.BufferGeometry());
    this.dysonGeo.setAttribute('position', new THREE.BufferAttribute(dysonPos, 3));
    this.dysonGeo.setAttribute('color', new THREE.BufferAttribute(dysonCol, 3));
    this.dysonGeo.setDrawRange(0, 0);
    const dysonTex = this.trackTex(makeGlowTexture('rgba(255,244,200,0.95)', 'rgba(245,185,66,0.35)'));
    this.dysonPoints = new THREE.Points(
      this.dysonGeo,
      this.track(
        new THREE.PointsMaterial({
          size: 0.22,
          map: dysonTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        }),
      ),
    );
    this.dysonPoints.visible = false;
    this.scene.add(this.dysonPoints);

    // Faint background stars
    const starCount = 600;
    const starPos = new Float32Array(starCount * 3);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 150 + rand() * 60;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = this.trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(new THREE.Points(starGeo, this.track(new THREE.PointsMaterial({ color: 0x93a4b8, size: 0.7, sizeAttenuation: true }))));

    this.scene.add(this.bodyGroup);

    // Ship markers: tiny glowing spheres (ice-blue fusion, amber chemical) + soft glow sprites
    this.fusionShipMat = this.track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x67d4f1).multiplyScalar(2.2) }));
    this.chemicalShipMat = this.track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf5b942).multiplyScalar(2.0) }));
    const glowTex = this.trackTex(makeGlowTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0.25)'));
    this.fusionGlowMat = this.track(
      new THREE.SpriteMaterial({ map: glowTex, color: 0x67d4f1, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    this.chemicalGlowMat = this.track(
      new THREE.SpriteMaterial({ map: glowTex, color: 0xf5b942, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    const shipGeo = this.trackGeo(new THREE.SphereGeometry(0.09, 12, 8));
    for (let i = 0; i < MAX_SHIP_MARKERS; i++) {
      const mesh = new THREE.Mesh(shipGeo, this.chemicalShipMat);
      mesh.visible = false;
      const glow = new THREE.Sprite(this.chemicalGlowMat);
      glow.scale.setScalar(0.6);
      glow.visible = false;
      this.scene.add(mesh, glow);
      this.shipMeshes.push(mesh);
      this.shipGlows.push(glow);
    }

    this.rebuildBodies();
  }

  /** Enables/disables pointer input & orbit controls (the surface camera owns the canvas otherwise). */
  public setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.controls.enabled = active;
    if (active) {
      this.domElement.addEventListener('pointerdown', this.handlePointerDown);
      this.domElement.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      this.rebuildBodies();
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

  public update(): void {
    if (this.computeBodySignature() !== this.bodySignature) this.rebuildBodies();
    this.updateDysonSwarm();
    this.updateBodyPositions();
    this.updateShips();
    this.controls.update();
  }

  private updateDysonSwarm(): void {
    const dyson = getMegaproject(this.engine.state, 'dyson_swarm');
    const progress = dyson ? Math.max(0, Math.min(100, dyson.progress)) : 0;
    const count = Math.round((progress / 100) * DYSON_SHARD_COUNT);
    this.dysonPoints.visible = count > 0;
    this.dysonGeo.setDrawRange(0, count);
    if (count > 0) {
      this.dysonPoints.rotation.y += 0.004;
    }
  }

  public dispose(): void {
    this.setActive(false);
    this.controls.dispose();
    this.clearBodies();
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

  /** Bodies shown on the map: everything orbiting the home star (the interstellar world stays off-map). */
  private getMapBodies(): CelestialBody[] {
    return this.engine.state.celestialBodies.filter((b) => b.orbit.parentId !== null || b.orbit.periodYears > 0);
  }

  private computeBodySignature(): string {
    return this.getMapBodies()
      .map((b) => `${b.id}:${b.discovered ? 1 : 0}:${b.name}`)
      .join('|');
  }

  private orbitRadius(body: CelestialBody): number {
    return body.orbit.parentId !== null ? MOON_ORBIT_RADIUS : ORBIT_SCALE * Math.sqrt(Math.max(0.05, body.orbit.radiusAU));
  }

  /** Per-body disposables (orbit rings, labels, planet materials) are rebuilt on discovery/rename. */
  private bodyDisposables: { geos: THREE.BufferGeometry[]; mats: THREE.Material[]; texs: THREE.Texture[] } = {
    geos: [],
    mats: [],
    texs: [],
  };

  private clearBodies(): void {
    this.bodyGroup.clear();
    for (const g of this.bodyDisposables.geos) g.dispose();
    for (const m of this.bodyDisposables.mats) m.dispose();
    for (const t of this.bodyDisposables.texs) t.dispose();
    this.bodyDisposables = { geos: [], mats: [], texs: [] };
    this.bodyVisuals = [];
  }

  private rebuildBodies(): void {
    this.clearBodies();
    this.bodySignature = this.computeBodySignature();
    const d = this.bodyDisposables;
    for (const body of this.getMapBodies()) {
      const discovered = body.discovered;
      const r = this.orbitRadius(body);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < ORBIT_SEGMENTS; i++) {
        const a = (i / ORBIT_SEGMENTS) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
      d.geos.push(orbitGeo);
      const orbitMat = discovered
        ? new THREE.LineBasicMaterial({ color: 0x67d4f1, transparent: true, opacity: body.orbit.parentId ? 0.35 : 0.45 })
        : new THREE.LineDashedMaterial({ color: 0x93a4b8, transparent: true, opacity: 0.28, dashSize: 0.35, gapSize: 0.3 });
      d.mats.push(orbitMat);
      const orbit = new THREE.LineLoop(orbitGeo, orbitMat);
      if (!discovered) orbit.computeLineDistances();
      this.bodyGroup.add(orbit);

      const radius = BODY_RADII[body.kind];
      const planetGeo = new THREE.SphereGeometry(radius, 32, 16);
      d.geos.push(planetGeo);
      const planetMat = discovered
        ? new THREE.MeshStandardMaterial({
            color: BODY_COLORS[body.kind],
            roughness: 0.75,
            metalness: 0.05,
            emissive: BODY_COLORS[body.kind],
            emissiveIntensity: 0.08,
          })
        : new THREE.MeshBasicMaterial({ color: 0x2a384a, transparent: true, opacity: 0.55 });
      d.mats.push(planetMat);
      const mesh = new THREE.Mesh(planetGeo, planetMat);
      mesh.userData.bodyId = body.id;
      this.bodyGroup.add(mesh);

      const labelTex = makeLabelTexture(discovered ? `${body.icon} ${body.name}` : '? Unbekannt', discovered ? '#eef4fa' : '#93a4b8');
      d.texs.push(labelTex);
      const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false, depthTest: false });
      d.mats.push(labelMat);
      const label = new THREE.Sprite(labelMat);
      const labelScale = body.orbit.parentId ? 1.4 : 2.2;
      label.scale.set(labelScale, labelScale / 4, 1);
      label.renderOrder = 20;
      if (body.orbit.parentId) label.center.set(0.5, 1);
      if (body.orbit.parentId !== null && !discovered) label.visible = false;
      this.bodyGroup.add(label);

      this.bodyVisuals.push({ body, mesh, orbit, label, discovered });
    }
  }

  private updateBodyPositions(): void {
    const t = getYearFraction(this.engine.state);
    this.positions.clear();
    // Planets first, then moons around their parent
    const sorted = [...this.bodyVisuals].sort((a, b) => Number(a.body.orbit.parentId !== null) - Number(b.body.orbit.parentId !== null));
    for (const v of sorted) {
      const o = v.body.orbit;
      const period = o.periodYears > 0 ? o.periodYears : 1;
      const angle = o.phase + (t / period) * Math.PI * 2;
      const r = this.orbitRadius(v.body);
      const center = o.parentId !== null ? (this.positions.get(o.parentId) ?? this.tmpA.set(0, 0, 0)) : this.tmpA.set(0, 0, 0);
      const pos = new THREE.Vector3(center.x + Math.cos(angle) * r, 0, center.z + Math.sin(angle) * r);
      this.positions.set(v.body.id, pos);
      v.mesh.position.copy(pos);
      v.mesh.rotation.y = t * 2;
      if (o.parentId !== null) v.orbit.position.set(center.x, 0, center.z);
      // Moon labels hang below the moon so they never collide with the parent planet's label above
      const lift = o.parentId ? -(BODY_RADII[v.body.kind] + 0.12) : BODY_RADII[v.body.kind] + 0.55;
      v.label.position.set(pos.x, lift, pos.z);
    }
  }

  /** Quadratic transfer arc between two bodies, lifted above the ecliptic. */
  private updateShips(): void {
    const state = this.engine.state;
    let idx = 0;
    for (const m of state.missions) {
      if (m.status !== 'en_route' || idx >= MAX_SHIP_MARKERS) continue;
      const from = this.positions.get(m.fromBodyId);
      const to = this.positions.get(m.toBodyId);
      if (!from || !to) continue;
      const p = getMissionProgress(state, m);
      const dist = from.distanceTo(to);
      const mid = this.tmpC.copy(from).add(to).multiplyScalar(0.5);
      mid.y += Math.max(0.35, dist * 0.22);
      // Bezier: (1-p)²·A + 2(1-p)p·C + p²·B
      const a = this.tmpA.copy(from).multiplyScalar((1 - p) * (1 - p));
      const b = this.tmpB.copy(mid).multiplyScalar(2 * (1 - p) * p);
      a.add(b).add(this.tmpB.copy(to).multiplyScalar(p * p));
      const mesh = this.shipMeshes[idx];
      const glow = this.shipGlows[idx];
      const fusion = m.drive === 'fusion' || m.drive === 'gate';
      mesh.material = fusion ? this.fusionShipMat : this.chemicalShipMat;
      glow.material = fusion ? this.fusionGlowMat : this.chemicalGlowMat;
      mesh.position.copy(a);
      glow.position.copy(a);
      mesh.visible = true;
      glow.visible = true;
      idx++;
    }
    for (let i = idx; i < MAX_SHIP_MARKERS; i++) {
      this.shipMeshes[i].visible = false;
      this.shipGlows[i].visible = false;
    }
  }

  private pickBody(clientX: number, clientY: number): BodyVisual | null {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const meshes = this.bodyVisuals.filter((v) => v.discovered).map((v) => v.mesh);
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    if (hit) return this.bodyVisuals.find((v) => v.mesh === hit.object) ?? null;
    // Generous fallback: nearest discovered body within ~28 px on screen
    let best: BodyVisual | null = null;
    let bestPx = 28;
    for (const v of this.bodyVisuals) {
      if (!v.discovered) continue;
      const s = this.tmpA.copy(v.mesh.position).project(this.camera);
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
    this.domElement.style.cursor = this.pickBody(e.clientX, e.clientY) ? 'pointer' : 'grab';
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDown || e.button !== 0) return;
    this.pointerDown = false;
    if (Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) >= 6) return;
    const picked = this.pickBody(e.clientX, e.clientY);
    if (picked) this.callbacks.onSelectBodyFromSystemMap(picked.body.id);
  };
}
