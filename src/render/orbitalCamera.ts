import * as THREE from 'three';
import { Vec3, norm3 } from '../sim/vec3';
import { PLANET_RADIUS } from '../sim/worldGen';

export const MIN_DIST = 12.6;
export const MAX_DIST = 34.0;
const MAX_TILT_RAD = THREE.MathUtils.degToRad(62);

export interface OrbitalCameraOptions {
  initialDistance?: number;
  onManualMove?: () => void;
}

const LOCAL_X = new THREE.Vector3(1, 0, 0);
const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * Gimbal-lock-free 360° spherical orbit camera driven purely by a quaternion frame
 * around the planet origin (0, 0, 0). Supports left/right-drag with subtle inertia,
 * screen-relative WASD/Arrow spherical flight, smooth wheel zoom, flyTo slerp,
 * and citizen follow mode.
 */
export class OrbitalCamera {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly onManualMove?: () => void;

  /** Camera frame quaternion: local +Z is outward radial direction from origin, +Y is screen up. */
  private readonly orientation = new THREE.Quaternion();
  private distance: number;
  private targetDistance: number;
  /** Radius of the focused body (smaller on the Moon, larger on Normal/Large home worlds) and zoom bounds */
  private surfaceRadius = PLANET_RADIUS;
  private minDist = MIN_DIST;
  private maxDist = MAX_DIST;
  /** Local pitch tilt away from straight top-down (0 = pure Top-Down, up to MAX_TILT_RAD). */
  private tiltAngle = 0;
  private targetTiltAngle = 0;

  // Inertial angular velocity in camera-local frame (rad/s)
  private velYaw = 0;
  private velPitch = 0;
  private sensitivityScale = 1.0;

  // Pointer drag state
  private activePointerId: number | null = null;
  private activeButton = -1;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private isDragging = false;
  private inputEnabled = true;
  private lastDragDeltaYaw = 0;
  private lastDragDeltaPitch = 0;
  private lastMoveTimestamp = 0;

  // Keyboard state
  private readonly pressedKeys = new Set<string>();

  // Smooth flyTo animation state
  private flyActive = false;
  private flyElapsed = 0;
  private flyDuration = 0.85;
  private readonly flyStartQuat = new THREE.Quaternion();
  private readonly flyEndQuat = new THREE.Quaternion();
  private flyStartDist = 18.5;
  private flyEndDist = 18.5;

  // Follow target (unit vector on sphere)
  private followTarget: THREE.Vector3 | null = null;

  // Reusable scratch math objects
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();
  private readonly tmpCamQuat = new THREE.Quaternion();

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    options: OrbitalCameraOptions = {},
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.onManualMove = options.onManualMove;

    const initDist = THREE.MathUtils.clamp(options.initialDistance ?? 22, MIN_DIST, MAX_DIST);
    this.distance = initDist;
    this.targetDistance = initDist;

    this.applyTransformToCamera();
    this.bindEvents();
  }

  /** Adapts zoom limits to the focused body's radius & visual scale (keeps closest altitude & orbital framing consistent). */
  public setBodyScale(visualScale: number, baseRadius = PLANET_RADIUS): void {
    this.surfaceRadius = baseRadius * visualScale;
    this.minDist = this.surfaceRadius + (MIN_DIST - PLANET_RADIUS);
    this.maxDist = this.surfaceRadius + (MAX_DIST - PLANET_RADIUS) * (baseRadius / PLANET_RADIUS);
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance, this.minDist, this.maxDist);
  }

  public getOrbitalFactor(): number {
    return THREE.MathUtils.clamp((this.distance - this.minDist) / (this.maxDist - this.minDist), 0, 1);
  }

  public getDistance(): number {
    return this.distance;
  }

  public isPointerDragging(): boolean {
    return this.isDragging;
  }

  /** Ignores pointer, wheel & key input while another view (the 3D system map) owns the canvas. */
  public setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.activePointerId = null;
      this.activeButton = -1;
      this.isDragging = false;
      this.pressedKeys.clear();
    }
  }

  public setSensitivity(scale: number): void {
    this.sensitivityScale = THREE.MathUtils.clamp(scale, 0.2, 2.5);
  }

  /** Immediately snap camera orientation and distance toward a unit surface point. */
  public snapTo(unitPos: Vec3, dist?: number): void {
    const n = norm3(unitPos);
    const targetDir = this.tmpVecA.set(n.x, n.y, n.z).normalize();
    this.computeAlignedQuat(targetDir, this.orientation);

    if (dist !== undefined) {
      const clamped = THREE.MathUtils.clamp(dist, this.minDist, this.maxDist);
      this.distance = clamped;
      this.targetDistance = clamped;
    }

    this.velYaw = 0;
    this.velPitch = 0;
    this.flyActive = false;
    this.applyTransformToCamera();
  }

  /** Smoothly slerp camera orientation (and optionally distance) to look at a unit surface point. */
  public flyTo(unitPos: Vec3, targetDist?: number, duration = 0.85): void {
    const n = norm3(unitPos);
    const targetDir = this.tmpVecA.set(n.x, n.y, n.z).normalize();

    this.flyStartQuat.copy(this.orientation);
    this.computeShortestArcQuat(this.orientation, targetDir, this.flyEndQuat);
    this.flyStartDist = this.distance;
    this.flyEndDist =
      targetDist !== undefined
        ? THREE.MathUtils.clamp(targetDist, this.minDist, this.maxDist)
        : this.targetDistance;
    this.targetDistance = this.flyEndDist;
    this.flyElapsed = 0;
    this.flyDuration = Math.max(0.15, duration);
    this.flyActive = true;
    this.velYaw = 0;
    this.velPitch = 0;
  }

  /** Smoothly track a moving unit surface point (or pass null to stop following). */
  public setFollowTarget(unitPos: Vec3 | null): void {
    if (!unitPos) {
      this.followTarget = null;
      return;
    }
    const n = norm3(unitPos);
    if (!this.followTarget) {
      this.followTarget = new THREE.Vector3(n.x, n.y, n.z);
    } else {
      this.followTarget.set(n.x, n.y, n.z);
    }
  }

  public update(dt: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    const orbital = this.getOrbitalFactor();

    // 1. Keyboard WASD / Arrow navigation relative to screen orientation
    let keyYaw = 0;
    let keyPitch = 0;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) keyYaw -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) keyYaw += 1;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) keyPitch -= 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) keyPitch += 1;

    if (keyYaw !== 0 || keyPitch !== 0) {
      const mag = Math.hypot(keyYaw, keyPitch);
      const speed = (0.14 + orbital * 0.55) * this.sensitivityScale; // rad/s scaled smoothly with altitude
      const desiredYaw = (keyYaw / mag) * speed;
      const desiredPitch = (keyPitch / mag) * speed;
      const blend = 1 - Math.exp(-10 * clampedDt);
      this.velYaw += (desiredYaw - this.velYaw) * blend;
      this.velPitch += (desiredPitch - this.velPitch) * blend;
      this.cancelAutoNavigation();
    } else if (!this.isDragging) {
      // Smooth exponential damping for inertial coasting
      const decay = Math.exp(-9.5 * clampedDt);
      this.velYaw *= decay;
      this.velPitch *= decay;
      if (Math.abs(this.velYaw) < 1e-4) this.velYaw = 0;
      if (Math.abs(this.velPitch) < 1e-4) this.velPitch = 0;
    }

    // Apply inertial / keyboard local-frame rotation
    if (!this.isDragging && (this.velYaw !== 0 || this.velPitch !== 0)) {
      this.rotateLocal(this.velYaw * clampedDt, this.velPitch * clampedDt);
    }

    // 2. Active flyTo slerp animation
    if (this.flyActive) {
      this.flyElapsed += clampedDt;
      const rawT = Math.min(1, this.flyElapsed / this.flyDuration);
      // Cubic ease-out
      const ease = 1 - Math.pow(1 - rawT, 3);
      this.orientation.copy(this.flyStartQuat).slerp(this.flyEndQuat, ease);
      this.distance = THREE.MathUtils.lerp(this.flyStartDist, this.flyEndDist, ease);
      if (rawT >= 1) {
        this.flyActive = false;
      }
    } else {
      // 3. Follow mode slerp
      if (this.followTarget && !this.isDragging) {
        this.computeShortestArcQuat(this.orientation, this.followTarget, this.tmpQuatB);
        const followAlpha = 1 - Math.exp(-6.5 * clampedDt);
        this.orientation.slerp(this.tmpQuatB, followAlpha);
      }

      // 4. Smooth zoom & tilt interpolation
      const zoomAlpha = 1 - Math.exp(-11 * clampedDt);
      this.distance += (this.targetDistance - this.distance) * zoomAlpha;
    }

    const tiltAlpha = 1 - Math.exp(-12 * clampedDt);
    this.tiltAngle += (this.targetTiltAngle - this.tiltAngle) * tiltAlpha;

    this.orientation.normalize();
    this.applyTransformToCamera();
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.domElement.removeEventListener('wheel', this.handleWheel);
    this.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  private bindEvents(): void {
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  private cancelAutoNavigation(): void {
    if (this.flyActive || this.followTarget !== null) {
      this.flyActive = false;
      this.followTarget = null;
      this.onManualMove?.();
    }
  }

  private rotateLocal(yawDelta: number, pitchDelta: number): void {
    if (yawDelta !== 0) {
      this.tmpQuatA.setFromAxisAngle(LOCAL_Y, yawDelta);
      this.orientation.multiply(this.tmpQuatA);
    }
    if (pitchDelta !== 0) {
      this.tmpQuatA.setFromAxisAngle(LOCAL_X, pitchDelta);
      this.orientation.multiply(this.tmpQuatA);
    }
  }

  /** Spins camera heading around the outward surface normal (local +Z). */
  private rotateSpin(spinDelta: number): void {
    if (spinDelta !== 0) {
      this.tmpQuatA.setFromAxisAngle(LOCAL_Z, spinDelta);
      this.orientation.multiply(this.tmpQuatA);
    }
  }

  /**
   * Computes a quaternion whose local +Z points at `targetDir` with world-north (+Y) upright
   * when snapping cleanly to a starting location.
   */
  private computeAlignedQuat(targetDir: THREE.Vector3, out: THREE.Quaternion): void {
    const zAxis = this.tmpVecB.copy(targetDir).normalize();
    const refUp = Math.abs(zAxis.y) < 0.96 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const xAxis = new THREE.Vector3().crossVectors(refUp, zAxis).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
    const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    out.setFromRotationMatrix(basis);
  }

  /**
   * Computes a target quaternion reached via the shortest great-circle arc from `fromQuat`'s
   * current +Z radial direction to `targetDir`, preserving camera roll cleanly over poles.
   */
  private computeShortestArcQuat(
    fromQuat: THREE.Quaternion,
    targetDir: THREE.Vector3,
    out: THREE.Quaternion,
  ): void {
    const currentDir = this.tmpVecB.copy(LOCAL_Z).applyQuaternion(fromQuat).normalize();
    const dot = currentDir.dot(targetDir);

    if (dot > 0.999999) {
      out.copy(fromQuat);
      return;
    }

    if (dot < -0.9999) {
      // Antipodal: rotate 180° around camera's current up axis
      const upAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(fromQuat).normalize();
      this.tmpQuatA.setFromAxisAngle(upAxis, Math.PI);
      out.copy(this.tmpQuatA).multiply(fromQuat);
      return;
    }

    this.tmpQuatA.setFromUnitVectors(currentDir, targetDir);
    out.copy(this.tmpQuatA).multiply(fromQuat);
  }

  private applyTransformToCamera(): void {
    // Gently soften tilt only when zoomed far out into full-planet orbital space
    const orbital = this.getOrbitalFactor();
    const spaceFade = 1 - THREE.MathUtils.smoothstep(orbital, 0.58, 1.0) * 0.65;
    const effectiveTilt = this.tiltAngle * spaceFade;

    // Pivot smoothly around the focused surface point on the planet sphere!
    const surfaceNormal = this.tmpVecA.copy(LOCAL_Z).applyQuaternion(this.orientation).normalize();
    const surfacePoint = this.tmpVecB.copy(surfaceNormal).multiplyScalar(this.surfaceRadius);
    const altitude = Math.max(1.2, this.distance - this.surfaceRadius);

    this.tmpQuatA.setFromAxisAngle(LOCAL_X, effectiveTilt);
    this.tmpCamQuat.copy(this.orientation).multiply(this.tmpQuatA);

    const camOffset = this.tmpVecC.copy(LOCAL_Z).applyQuaternion(this.tmpCamQuat).multiplyScalar(altitude);
    this.camera.position.copy(surfacePoint).add(camOffset);
    this.camera.quaternion.copy(this.tmpCamQuat);
    this.camera.updateMatrixWorld();
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.inputEnabled) return;
    // Left (0) = pan globe, Right (2) = tilt & spin around focused surface point
    if (e.button !== 0 && e.button !== 2) return;
    this.activePointerId = e.pointerId;
    this.activeButton = e.button;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.isDragging = e.button === 2;
    this.lastDragDeltaYaw = 0;
    this.lastDragDeltaPitch = 0;
    this.lastMoveTimestamp = performance.now();
    if (this.isDragging) {
      this.velYaw = 0;
      this.velPitch = 0;
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;

    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;

    if (!this.isDragging) {
      const travel = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
      if (this.activeButton === 0 && travel > 5) {
        this.isDragging = true;
        this.velYaw = 0;
        this.velPitch = 0;
        this.cancelAutoNavigation();
        // Reset last position so there is no sudden jump on the threshold frame
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.lastMoveTimestamp = performance.now();
        return;
      }
      return;
    }

    this.lastX = e.clientX;
    this.lastY = e.clientY;

    // Right mouse button: inverted tilt top-down angle (up/down) AND spin heading (left/right)
    if (this.activeButton === 2) {
      const spinSpeed = 0.0046 * this.sensitivityScale;
      const tiltSpeed = 0.0048 * this.sensitivityScale;
      this.rotateSpin(dx * spinSpeed);
      this.targetTiltAngle = THREE.MathUtils.clamp(
        this.targetTiltAngle - dy * tiltSpeed,
        0,
        MAX_TILT_RAD,
      );
      return;
    }

    // Left mouse button: true 1:1 surface-grab angular sensitivity so the planet sticks under the cursor
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const surfaceDist = Math.max(1.2, this.distance - this.surfaceRadius);
    const viewHeight = Math.max(300, this.domElement.clientHeight);
    const exactRadPerPx = (2 * surfaceDist * Math.tan(fovRad / 2)) / (viewHeight * this.surfaceRadius);
    const sensitivity = exactRadPerPx * this.sensitivityScale;
    const yawDelta = -dx * sensitivity;
    const pitchDelta = -dy * sensitivity;

    this.rotateLocal(yawDelta, pitchDelta);

    const now = performance.now();
    const dtSec = Math.max(0.008, (now - this.lastMoveTimestamp) / 1000);
    this.lastMoveTimestamp = now;
    this.lastDragDeltaYaw = THREE.MathUtils.clamp(yawDelta / dtSec, -2.0, 2.0);
    this.lastDragDeltaPitch = THREE.MathUtils.clamp(pitchDelta / dtSec, -2.0, 2.0);
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId === null || e.pointerId !== this.activePointerId) return;

    if (this.isDragging && this.activeButton === 0) {
      // Gentle, crisp inertia that stops right where expected
      const ageMs = performance.now() - this.lastMoveTimestamp;
      if (ageMs < 75) {
        this.velYaw = this.lastDragDeltaYaw * 0.24;
        this.velPitch = this.lastDragDeltaPitch * 0.24;
      } else {
        this.velYaw = 0;
        this.velPitch = 0;
      }
    }

    this.activePointerId = null;
    this.activeButton = -1;
    this.isDragging = false;
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (!this.inputEnabled) return;
    e.preventDefault();
    const normalized = THREE.MathUtils.clamp(e.deltaY, -160, 160);
    const zoomStep = normalized * (0.0065 + this.getOrbitalFactor() * 0.011);
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + zoomStep, this.minDist, this.maxDist);
    if (this.flyActive) {
      this.flyEndDist = this.targetDistance;
    }
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.inputEnabled || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableElement(document.activeElement)) return;
    if (e.code === 'KeyR') {
      this.targetTiltAngle = 0;
      return;
    }
    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      if (e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      this.pressedKeys.add(e.code);
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
  };

  private readonly handleWindowBlur = (): void => {
    this.pressedKeys.clear();
    this.activePointerId = null;
    this.isDragging = false;
  };
}
