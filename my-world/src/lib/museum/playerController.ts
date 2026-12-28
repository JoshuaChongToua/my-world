import * as THREE from "three";
import type { MuseumCollisionWorld } from "./collisions";
import type { PlinthPlacement } from "./types";

interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
}

export interface PlayerControllerOptions {
  spawnPosition: THREE.Vector3;
  initialYaw?: number;
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
  onMovementBreakFocus?: () => void;
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Modular 3rd-person character & damped follow-camera controller.
 * - Stylized cosmic silhouette mesh (isolated in `avatarGroup` so a GLTF model can replace it later).
 * - Supports WASD, ZQSD (AZERTY), and Arrow keys + optional mouse-drag orbit.
 * - Smooth exponential velocity damping tuned for a calm "museum visit" pace.
 * - Smooth camera interpolation into & out of Plinth Focus mode.
 */
export class MuseumPlayerController {
  public readonly avatarGroup: THREE.Group;
  public readonly position: THREE.Vector3;

  private readonly collisionWorld: MuseumCollisionWorld;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly onMovementBreakFocus?: () => void;

  private readonly disposables: { dispose: () => void }[] = [];
  private readonly haloMesh: THREE.Mesh;
  private readonly bodyGroup: THREE.Group;

  private readonly playerRadius = 0.52;
  private readonly maxSpeed = 4.1;

  private velocity = new THREE.Vector3();
  private avatarYaw: number;
  private cameraYaw: number;
  private cameraPitch = 0.24;

  private currentCamPos = new THREE.Vector3();
  private currentLookAt = new THREE.Vector3();
  private focusTarget: PlinthPlacement | null = null;

  private input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
  };

  private isDraggingCamera = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    collisionWorld: MuseumCollisionWorld,
    options: PlayerControllerOptions
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.collisionWorld = collisionWorld;
    this.onMovementBreakFocus = options.onMovementBreakFocus;

    this.position = options.spawnPosition.clone();
    this.position.y = 0;
    this.avatarYaw = options.initialYaw ?? Math.PI; // Facing -Z down the gallery
    this.cameraYaw = this.avatarYaw;

    // --- STYLIZED COSMIC SILHOUETTE AVATAR (V1, drop-in replaceable by GLTF) ---
    this.avatarGroup = new THREE.Group();
    this.avatarGroup.position.copy(this.position);

    this.bodyGroup = new THREE.Group();
    this.avatarGroup.add(this.bodyGroup);

    const cloakMat = new THREE.MeshStandardMaterial({
      color: 0x111022,
      roughness: 0.36,
      metalness: 0.55,
      emissive: new THREE.Color(0x0c0820),
      emissiveIntensity: 0.6,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xd8e8ff,
      roughness: 0.22,
      metalness: 0.2,
      emissive: new THREE.Color().setRGB(
        ...options.primaryColor,
        THREE.LinearSRGBColorSpace
      ),
      emissiveIntensity: 0.45,
    });
    const primaryNeonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color()
        .setRGB(...options.primaryColor, THREE.LinearSRGBColorSpace)
        .multiplyScalar(1.35),
    });
    const secondaryNeonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color()
        .setRGB(...options.secondaryColor, THREE.LinearSRGBColorSpace)
        .multiplyScalar(1.25),
      transparent: true,
      opacity: 0.85,
    });
    const groundRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color()
        .setRGB(...options.primaryColor, THREE.LinearSRGBColorSpace)
        .multiplyScalar(1.2),
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.disposables.push(
      cloakMat,
      headMat,
      primaryNeonMat,
      secondaryNeonMat,
      groundRingMat
    );

    // Tapered cloak / silhouette torso
    const cloakGeo = new THREE.CylinderGeometry(0.18, 0.36, 1.18, 24);
    const cloakMesh = new THREE.Mesh(cloakGeo, cloakMat);
    cloakMesh.position.set(0, 0.72, 0);
    this.bodyGroup.add(cloakMesh);

    // Sculpted shoulders collar
    const shoulderGeo = new THREE.TorusGeometry(0.22, 0.035, 10, 28);
    const shoulderMesh = new THREE.Mesh(shoulderGeo, primaryNeonMat);
    shoulderMesh.rotation.x = Math.PI / 2;
    shoulderMesh.position.set(0, 1.28, 0);
    this.bodyGroup.add(shoulderMesh);

    // Floating luminous head sphere
    const headGeo = new THREE.SphereGeometry(0.165, 24, 24);
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.position.set(0, 1.56, 0);
    this.bodyGroup.add(headMesh);

    // Delicate tilted cosmic halo ring behind head
    const haloGeo = new THREE.TorusGeometry(0.28, 0.014, 10, 40);
    this.haloMesh = new THREE.Mesh(haloGeo, secondaryNeonMat);
    this.haloMesh.position.set(0, 1.56, -0.06);
    this.haloMesh.rotation.x = 0.25;
    this.bodyGroup.add(this.haloMesh);

    // Subtle ground contact ring for crisp spatial grounding
    const ringGeo = new THREE.RingGeometry(0.32, 0.37, 36);
    const ringMesh = new THREE.Mesh(ringGeo, groundRingMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(0, 0.025, 0);
    this.avatarGroup.add(ringMesh);

    this.disposables.push(cloakGeo, shoulderGeo, headGeo, haloGeo, ringGeo);

    // Initialize trailing camera right behind spawn
    const initialCam = this.computeFollowCameraPosition();
    const initialLook = this.computeFollowLookAt();
    this.currentCamPos.copy(initialCam);
    this.currentLookAt.copy(initialLook);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);

    this.bindEvents();
  }

  public setFocusTarget(target: PlinthPlacement | null) {
    this.focusTarget = target;
    if (target) {
      this.velocity.set(0, 0, 0);
    }
  }

  public getFocusTarget(): PlinthPlacement | null {
    return this.focusTarget;
  }

  public wasCameraDrag(): boolean {
    return this.dragMoved;
  }

  public teleportTo(pos: THREE.Vector3, facingYaw: number) {
    this.position.copy(pos);
    this.position.y = 0;
    this.collisionWorld.resolvePosition(this.position, this.playerRadius);
    this.velocity.set(0, 0, 0);
    this.avatarYaw = facingYaw;
    this.cameraYaw = facingYaw;
    this.avatarGroup.position.copy(this.position);
    this.avatarGroup.rotation.y = this.avatarYaw;
  }

  private computeFollowCameraPosition(): THREE.Vector3 {
    const distance = 4.25;
    const height = 2.38 + this.cameraPitch * 1.1;
    // Camera sits behind avatar along -forward (forward = [sin(yaw), 0, cos(yaw)])
    const desired = new THREE.Vector3(
      this.position.x - Math.sin(this.cameraYaw) * distance,
      height,
      this.position.z - Math.cos(this.cameraYaw) * distance
    );
    return this.collisionWorld.clampCameraPosition(desired, 0.7);
  }

  private computeFollowLookAt(): THREE.Vector3 {
    return new THREE.Vector3(
      this.position.x + Math.sin(this.cameraYaw) * 1.25,
      1.62,
      this.position.z + Math.cos(this.cameraYaw) * 1.25
    );
  }

  private hasMovementInput(): boolean {
    return (
      this.input.forward ||
      this.input.backward ||
      this.input.left ||
      this.input.right
    );
  }

  public update(delta: number, elapsed: number) {
    const clampedDt = Math.min(delta, 0.05);

    // If user starts walking while inspecting a fragment, smoothly exit focus mode
    if (this.focusTarget && this.hasMovementInput()) {
      this.focusTarget = null;
      this.onMovementBreakFocus?.();
    }

    // 1. Movement with smooth exponential damping (museum pace)
    const forwardInput = (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0);
    const strafeInput = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    const desiredVel = new THREE.Vector3();
    if (!this.focusTarget && (forwardInput !== 0 || strafeInput !== 0)) {
      // Camera-relative horizontal basis
      const camForward = new THREE.Vector3(
        Math.sin(this.cameraYaw),
        0,
        Math.cos(this.cameraYaw)
      ).normalize();
      const camRight = new THREE.Vector3(
        -camForward.z,
        0,
        camForward.x
      ).normalize();

      desiredVel
        .addScaledVector(camForward, forwardInput)
        .addScaledVector(camRight, strafeInput);

      if (desiredVel.lengthSq() > 1e-5) {
        desiredVel.normalize().multiplyScalar(this.maxSpeed);
      }
    }

    const dampingAlpha = 1 - Math.exp(-8.5 * clampedDt);
    this.velocity.lerp(desiredVel, dampingAlpha);

    if (this.velocity.lengthSq() > 1e-5) {
      this.position.addScaledVector(this.velocity, clampedDt);
      this.collisionWorld.resolvePosition(this.position, this.playerRadius);

      // Smoothly turn avatar silhouette toward movement direction
      const targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
      const yawDiff = normalizeAngleDiff(targetYaw, this.avatarYaw);
      const turnAlpha = 1 - Math.exp(-10.0 * clampedDt);
      this.avatarYaw += yawDiff * turnAlpha;
    }

    // 2. Stylized avatar animations (gentle breathing float + subtle walk sway)
    const speedRatio = Math.min(1, this.velocity.length() / this.maxSpeed);
    const idleFloat = Math.sin(elapsed * 2.1) * 0.032;
    const walkBob = Math.abs(Math.sin(elapsed * 6.8)) * 0.055 * speedRatio;

    this.avatarGroup.position.set(this.position.x, 0, this.position.z);
    this.avatarGroup.rotation.y = this.avatarYaw;
    this.bodyGroup.position.y = idleFloat + walkBob;
    this.bodyGroup.rotation.x = speedRatio * 0.085;
    this.haloMesh.rotation.z = elapsed * 0.65;

    // Hide avatar during tight plinth inspection so artwork is 100% unobstructed
    this.avatarGroup.visible = this.focusTarget === null;

    // 3. Smoothly damped 3rd-person camera (or smooth glide to focused fragment plinth)
    const targetCamPos = this.focusTarget
      ? this.focusTarget.focusCameraPos
      : this.computeFollowCameraPosition();
    const targetLookAt = this.focusTarget
      ? this.focusTarget.focusCameraLookAt
      : this.computeFollowLookAt();

    const camAlpha = 1 - Math.exp(-(this.focusTarget ? 5.2 : 6.2) * clampedDt);
    this.currentCamPos.lerp(targetCamPos, camAlpha);
    this.currentLookAt.lerp(targetLookAt, camAlpha);

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);
  }

  private setKeyState(e: KeyboardEvent, pressed: boolean) {
    // Ignore typing inside any future input/textarea
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    const code = e.code;
    const key = e.key.toLowerCase();

    if (code === "ArrowUp" || code === "KeyW" || key === "w" || key === "z") {
      this.input.forward = pressed;
    }
    if (code === "ArrowDown" || code === "KeyS" || key === "s") {
      this.input.backward = pressed;
    }
    if (code === "ArrowLeft" || code === "KeyA" || key === "a" || key === "q") {
      this.input.left = pressed;
    }
    if (code === "ArrowRight" || code === "KeyD" || key === "d") {
      this.input.right = pressed;
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    this.setKeyState(e, true);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.setKeyState(e, false);
  };

  private handleBlur = () => {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.isDraggingCamera = false;
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.isDraggingCamera = true;
    this.dragMoved = false;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCamera || this.focusTarget) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    if (Math.hypot(dx, dy) > 4) {
      this.dragMoved = true;
    }
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.cameraYaw -= dx * 0.0048;
    this.cameraPitch = THREE.MathUtils.clamp(
      this.cameraPitch + dy * 0.0028,
      -0.08,
      0.52
    );
  };

  private handlePointerUp = () => {
    this.isDraggingCamera = false;
  };

  private bindEvents() {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    this.domElement.addEventListener("pointerdown", this.handlePointerDown);
    window.addEventListener("pointermove", this.handlePointerMove, { passive: true });
    window.addEventListener("pointerup", this.handlePointerUp);
  }

  public dispose() {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    this.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    window.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerup", this.handlePointerUp);

    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
