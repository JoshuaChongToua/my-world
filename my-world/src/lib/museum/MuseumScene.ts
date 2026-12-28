import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { MuseumCollisionWorld } from "./collisions";
import { createMuseumExitPortal, ExitPortalInstance } from "./exitPortal";
import { createFragmentPlinth, FragmentPlinthInstance } from "./fragmentPlinth";
import { buildMuseumGallery, BuiltGallery } from "./galleryBuilder";
import { MuseumPlayerController } from "./playerController";
import type {
  MuseumFragmentItem,
  MuseumSceneCallbacks,
  MuseumWorldData,
  ProximityTarget,
} from "./types";

const FRAGMENT_INTERACTION_RADIUS = 3.65;
const EXIT_PORTAL_INTERACTION_RADIUS = 2.85;

/**
 * Dedicated 3D Navigable Museum WebGL Engine.
 * Orchestrates the architectural gallery, dynamic fragment plinths, exit rift portal,
 * 3rd-person character & damped camera controller, AABB collisions, and proximity/click interactions.
 */
export class MuseumScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private gallery: BuiltGallery;
  private collisionWorld: MuseumCollisionWorld;
  private plinths: FragmentPlinthInstance[] = [];
  private exitPortal: ExitPortalInstance;
  private player: MuseumPlayerController;

  private fallbackTexture: THREE.DataTexture;
  private raycaster = new THREE.Raycaster();
  private interactiveHitMeshes: THREE.Object3D[] = [];

  private callbacks: MuseumSceneCallbacks;
  private currentProximityKey: string | null = null;
  private currentProximityTarget: ProximityTarget | null = null;
  private focusedFragment: MuseumFragmentItem | null = null;

  private clock = new THREE.Clock();
  private rafId: number | null = null;
  private disposed = false;

  constructor(
    container: HTMLElement,
    world: MuseumWorldData,
    fragments: MuseumFragmentItem[],
    callbacks: MuseumSceneCallbacks = {},
    initialFragmentSlug?: string | null
  ) {
    this.container = container;
    this.callbacks = callbacks;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03020a);
    this.scene.fog = new THREE.FogExp2(0x03020a, 0.026);

    this.camera = new THREE.PerspectiveCamera(
      52,
      width / Math.max(height, 1),
      0.1,
      90
    );

    const fallbackPixel = new Uint8Array([10, 6, 22, 255]);
    this.fallbackTexture = new THREE.DataTexture(fallbackPixel, 1, 1);
    this.fallbackTexture.needsUpdate = true;

    // 1. Dynamic Architectural Gallery
    this.gallery = buildMuseumGallery(world, fragments);
    this.scene.add(this.gallery.group);

    // 2. Collision World (room shell + plinths + portal archway)
    this.collisionWorld = new MuseumCollisionWorld(this.gallery.roomBounds);

    // 3. Fragment Plinths
    const textureLoader = new THREE.TextureLoader();
    for (const placement of this.gallery.placements) {
      const plinth = createFragmentPlinth(
        placement,
        textureLoader,
        this.fallbackTexture
      );
      this.plinths.push(plinth);
      this.scene.add(plinth.group);
      this.collisionWorld.addObstacle(plinth.collider);
      this.interactiveHitMeshes.push(plinth.hitMesh);
    }

    // 4. Dimensional Exit Portal at the gallery entrance
    this.exitPortal = createMuseumExitPortal(
      this.gallery.exitPortalPosition,
      world.primaryColor,
      world.secondaryColor
    );
    this.scene.add(this.exitPortal.group);
    for (const col of this.exitPortal.colliders) {
      this.collisionWorld.addObstacle(col);
    }
    this.interactiveHitMeshes.push(this.exitPortal.hitMesh);

    // 5. 3rd-Person Character & Damped Camera Controller
    this.player = new MuseumPlayerController(
      this.camera,
      this.renderer.domElement,
      this.collisionWorld,
      {
        spawnPosition: this.gallery.spawnPosition,
        initialYaw: Math.PI,
        primaryColor: world.primaryColor,
        secondaryColor: world.secondaryColor,
        onMovementBreakFocus: () => {
          if (this.focusedFragment !== null) {
            this.focusedFragment = null;
            this.callbacks.onFocusChange?.(null);
          }
        },
      }
    );
    this.scene.add(this.player.avatarGroup);

    // Optional direct spawn near a chosen fragment (when entering from a specific fragment card)
    if (initialFragmentSlug) {
      const targetPlinth = this.plinths.find(
        (p) =>
          p.placement.fragment.slug.toLowerCase() ===
          initialFragmentSlug.trim().toLowerCase()
      );
      if (targetPlinth) {
        const spawnNear = targetPlinth.placement.interactionPoint.clone();
        const toPlinth = targetPlinth.placement.position.clone().sub(spawnNear);
        const facingYaw = Math.atan2(toPlinth.x, toPlinth.z);
        this.player.teleportTo(spawnNear, facingYaw);
      }
    }

    // 6. Post-Processing: Selective HDR Bloom + ACES Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.34,
      0.42,
      0.86
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.bindEvents();
    this.clock.start();
    this.animate();
    this.callbacks.onReady?.();
  }

  public focusFragmentById(fragmentId: number) {
    const entry = this.plinths.find((p) => p.placement.fragment.id === fragmentId);
    if (!entry) return;
    this.focusedFragment = entry.placement.fragment;
    this.player.setFocusTarget(entry.placement);
    this.callbacks.onFocusChange?.(this.focusedFragment);
  }

  public clearFocus() {
    if (!this.focusedFragment && !this.player.getFocusTarget()) return;
    this.focusedFragment = null;
    this.player.setFocusTarget(null);
    this.callbacks.onFocusChange?.(null);
  }

  public interactWithNearest() {
    if (this.focusedFragment) {
      this.clearFocus();
      return;
    }
    const target = this.currentProximityTarget;
    if (!target) return;

    if (target.kind === "exit-portal") {
      this.callbacks.onRequestExit?.();
    } else if (target.kind === "fragment") {
      this.focusFragmentById(target.fragment.id);
    }
  }

  private evaluateProximity() {
    const playerPos = this.player.position;
    let bestTarget: ProximityTarget | null = null;
    let bestDist = Infinity;

    for (const plinth of this.plinths) {
      const dist = Math.hypot(
        playerPos.x - plinth.placement.interactionPoint.x,
        playerPos.z - plinth.placement.interactionPoint.z
      );
      if (dist <= FRAGMENT_INTERACTION_RADIUS && dist < bestDist) {
        bestDist = dist;
        bestTarget = {
          kind: "fragment",
          fragment: plinth.placement.fragment,
          distance: dist,
        };
      }
    }

    const exitDist = Math.hypot(
      playerPos.x - this.exitPortal.triggerPosition.x,
      playerPos.z - this.exitPortal.triggerPosition.z
    );
    if (exitDist <= EXIT_PORTAL_INTERACTION_RADIUS && exitDist < bestDist) {
      bestTarget = {
        kind: "exit-portal",
        distance: exitDist,
      };
    }

    const nextKey = bestTarget
      ? bestTarget.kind === "fragment"
        ? `frag:${bestTarget.fragment.id}`
        : "exit"
      : null;

    this.currentProximityTarget = bestTarget;
    if (nextKey !== this.currentProximityKey) {
      this.currentProximityKey = nextKey;
      this.callbacks.onProximityChange?.(bestTarget);
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (e.code === "KeyE") {
      e.preventDefault();
      this.interactWithNearest();
    } else if (e.code === "Escape") {
      if (this.focusedFragment) {
        e.preventDefault();
        this.clearFocus();
      }
    }
  };

  private handleClick = (e: MouseEvent) => {
    // Ignore release after a camera-orbit drag
    if (this.player.wasCameraDrag()) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveHitMeshes, false);

    if (hits.length === 0) {
      if (this.focusedFragment) this.clearFocus();
      return;
    }

    const hitData = hits[0].object.userData;
    if (hitData.isExitPortal) {
      this.callbacks.onRequestExit?.();
      return;
    }

    if (typeof hitData.fragmentId === "number") {
      if (this.focusedFragment?.id === hitData.fragmentId) {
        this.clearFocus();
      } else {
        this.focusFragmentById(hitData.fragmentId);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveHitMeshes, false);
    this.renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  };

  private bindEvents() {
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("keydown", this.handleKeyDown);
    this.renderer.domElement.addEventListener("click", this.handleClick);
    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove, {
      passive: true,
    });
  }

  private animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();

    this.player.update(delta, elapsed);
    this.evaluateProximity();

    this.gallery.update(elapsed);

    const playerPos = this.player.position;
    const exitDist = Math.hypot(
      playerPos.x - this.exitPortal.triggerPosition.x,
      playerPos.z - this.exitPortal.triggerPosition.z
    );
    const exitProx = THREE.MathUtils.clamp(
      1 - exitDist / (EXIT_PORTAL_INTERACTION_RADIUS * 1.4),
      0,
      1
    );
    this.exitPortal.update(elapsed, exitProx);

    for (const plinth of this.plinths) {
      const dist = Math.hypot(
        playerPos.x - plinth.placement.interactionPoint.x,
        playerPos.z - plinth.placement.interactionPoint.z
      );
      const prox = THREE.MathUtils.clamp(
        1 - dist / (FRAGMENT_INTERACTION_RADIUS * 1.35),
        0,
        1
      );
      const isFocused = this.focusedFragment?.id === plinth.placement.fragment.id;
      plinth.update(elapsed, prox, isFocused);
    }

    this.composer.render();
  };

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("keydown", this.handleKeyDown);
    this.renderer.domElement.removeEventListener("click", this.handleClick);
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);

    this.player.dispose();
    this.exitPortal.dispose();
    for (const plinth of this.plinths) {
      plinth.dispose();
    }
    this.gallery.dispose();
    this.fallbackTexture.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
