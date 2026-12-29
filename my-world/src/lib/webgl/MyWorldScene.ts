import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import {
  PortalTransitionMode,
  prefersReducedMotion,
  TransitionPhase,
} from "../transitionConfig";
import { findWorldById, WorldFragmentSpec, WorldItem } from "../worlds";
import { createCosmicBackdrop } from "./shaders/cosmicBackdrop";
import { createCentralSphere } from "./shaders/centralSphere";
import { createAmbientDust } from "./shaders/ambientDust";
import { createParticleHumanoid, ParticleHumanoidSystem } from "./shaders/particleHumanoid";
import { createPortalInstance, PortalInstance } from "./shaders/portalFrame";
import { createTransitionVortex } from "./shaders/transitionVortex";
import {
  createRiftPortal,
  createRiftSparks,
  createWorldFragmentSlot,
  WorldFragmentSlot,
} from "./shaders/riftPortal";

// Asymmetric floating same-world fragment placements around the central dimensional rift:
// Carefully positioned to avoid overlapping HUD zones:
// - Upper-left title callout (left: 17%, top: 14%)
// - Lower-right "Entrer dans le musée" CTA & callout line (left: 71.5%, top: 74.5%)
// - Bottom-left fragment pills & subtitle
const FRAGMENT_SLOT_SPECS: {
  pos: [number, number, number];
  size: [number, number];
  parallax: [number, number];
  damping: number;
  seed: number;
}[] = [
  {
    // Mid-left (clearly below upper-left title, above bottom-left pills)
    pos: [-4.45, 0.32, -1.55],
    size: [3.25, 2.08],
    parallax: [0.30, 0.20],
    damping: 0.055,
    seed: 1.4,
  },
  {
    // Upper-right (clean open sky well above lower-right CTA)
    pos: [4.35, 1.55, -1.45],
    size: [3.45, 2.20],
    parallax: [0.34, 0.22],
    damping: 0.060,
    seed: 5.2,
  },
  {
    // Mid-right (kept safely above the lower-right "Entrer dans le musée" callout)
    pos: [4.75, -0.10, -1.70],
    size: [3.15, 2.02],
    parallax: [0.28, 0.18],
    damping: 0.050,
    seed: 3.1,
  },
  {
    // Lower-mid-left (above bottom-left pills & subtitle)
    pos: [-4.35, -1.12, -1.88],
    size: [2.95, 1.90],
    parallax: [0.24, 0.16],
    damping: 0.046,
    seed: 7.6,
  },
  {
    // Far-upper-left (outside the title callout)
    pos: [-5.15, 1.85, -2.05],
    size: [2.85, 1.82],
    parallax: [0.22, 0.15],
    damping: 0.048,
    seed: 9.3,
  },
  {
    // High-right outer
    pos: [2.95, 2.38, -2.15],
    size: [2.75, 1.76],
    parallax: [0.22, 0.15],
    damping: 0.052,
    seed: 11.1,
  },
];

interface BoundFragmentSlot {
  fragmentId: number;
  slot: WorldFragmentSlot;
}

export interface SceneCallbacks {
  onProgress?: (progress: number) => void;
  onReady?: () => void;
  onPortalHoverChange?: (portalId: string | null) => void;
  onFragmentHoverChange?: (fragmentId: number | null) => void;
  onFragmentClick?: (fragmentId: number) => void;
  onRiftPortalClick?: () => void;
  onEnterStart?: (portalId: string, mode: PortalTransitionMode, originNorm: [number, number]) => void;
  onEnterComplete?: (portalId: string, mode: PortalTransitionMode, originNorm: [number, number]) => void;
  onExitComplete?: () => void;
}

/**
 * Unified Single-Canvas WebGL Engine for BOTH the Cosmic Portal Stage AND the Dimensional Rift View.
 * Keeping everything in ONE Three.js scene, ONE WebGLRenderer, ONE EffectComposer, and ONE shared
 * morphing cosmic backdrop guarantees:
 *  - ZERO canvas swap / page change
 *  - ZERO mini-freeze or pause at the center
 *  - ZERO color/size jump on the vertical electric tear (the real RiftPortal glides seamlessly from the clicked portal!)
 *  - Full dynamic synchronization with backend Worlds & Fragments
 */
export class MyWorldScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private worlds: WorldItem[];
  private fallbackTexture: THREE.DataTexture;

  // Shared Unified Morphing Cosmic Backdrop
  private backdrop: ReturnType<typeof createCosmicBackdrop>;

  // Cosmic Stage Layers
  private centralSphere: ReturnType<typeof createCentralSphere>;
  private ambientDust: ReturnType<typeof createAmbientDust>;
  private humanoid: ParticleHumanoidSystem;
  private transitionVortex: ReturnType<typeof createTransitionVortex>;
  private portals: PortalInstance[] = [];
  private portalTextures = new Map<string, THREE.Texture>();
  private fragmentTextures = new Map<string, THREE.Texture>();
  private mediaTextureLoader = new THREE.TextureLoader();
  private hitMeshes: THREE.Object3D[] = [];

  // Unified In-Scene Dimensional Rift Layers (same WebGL context & shared GPU textures!)
  private riftPortal: ReturnType<typeof createRiftPortal>;
  private riftSparks: ReturnType<typeof createRiftSparks>;
  private fragmentSlots: BoundFragmentSlot[] = [];

  private callbacks: SceneCallbacks;
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private disposed = false;

  // Responsive layout metrics
  private baseCameraZ = 7.75;
  private layoutScaleX = 1.0;
  private layoutScaleY = 1.0;
  private portalScaleMult = 1.0;

  // Pointer & 3D cursor interaction state (both humanoid bust & rift rim tracking)
  private rawPointer = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private pointerInViewport = false;
  private pointerActiveStrength = 0;

  private raycaster = new THREE.Raycaster();
  private bustPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.36);
  private riftPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.45);
  private cursorWorld3D = new THREE.Vector3(99, 99, 0);
  private prevCursorWorld3D = new THREE.Vector3(99, 99, 0);
  private cursorVel3D = new THREE.Vector3();
  private hasInitialCursorPos = false;

  // Smooth rift-border tracking state (lerp/damping + subtle 1.00..1.058 enlargement)
  private targetEdgeCursor = new THREE.Vector2(0, 0);
  private smoothEdgeCursor = new THREE.Vector2(0, 0);
  private targetEdgeProximity = 0;
  private smoothEdgeProximity = 0;
  private smoothRiftScale = 1.0;

  private hoveredPortalId: string | null = null;
  private hoveredFragmentId: number | null = null;
  private hoveredRiftCenter = false;
  private previewedFragmentId: number | null = null;
  private sceneReveal = { value: 0 };
  private headYaw = 0;
  private headPitch = 0;

  // Real WebGL + texture readiness tracking for preloader synchronization
  private texturesLoaded = false;
  private textureProgress = 0;
  private renderedFrames = 0;
  private readyEmitted = false;
  private readyFallbackTimer: number | null = null;

  // Strict State Machine (`idle` -> `entering` -> `rift` -> `exiting`)
  private phase: TransitionPhase = "idle";
  private transitionMode: PortalTransitionMode = "flash-rift";
  private activePortalId: string | null = null;
  private currentRiftWorldId: string = "";
  private activeTimeline: gsap.core.Timeline | null = null;
  private transitionToken = 0;
  private safetyTimer: number | null = null;

  // Continuous camera & in-scene rift animation coordinates
  private camTransitionOffset = new THREE.Vector3(0, 0, 0);
  private camTransitionLook = new THREE.Vector3(0, -0.05, 0);
  private riftPos = { x: 0, y: -0.02, z: 0.45 };
  private riftBaseScale = { value: 1.0 };
  private fragmentSpread = { value: 1.0 };

  constructor(
    container: HTMLElement,
    worlds: WorldItem[],
    callbacks: SceneCallbacks = {},
    initialTransitionMode: PortalTransitionMode = "flash-rift"
  ) {
    this.container = container;
    this.worlds = worlds;
    this.callbacks = callbacks;
    this.transitionMode = initialTransitionMode;
    this.currentRiftWorldId = worlds[0]?.id ?? "";

    const fallbackPixel = new Uint8Array([8, 4, 18, 255]);
    this.fallbackTexture = new THREE.DataTexture(fallbackPixel, 1, 1);
    this.fallbackTexture.needsUpdate = true;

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
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020106);

    this.camera = new THREE.PerspectiveCamera(42, width / Math.max(height, 1), 0.1, 60);
    this.camera.position.set(0, 0, this.baseCameraZ);

    // Layer 0: Unified Morphing Cosmic Backdrop (stage <-> galactic rift ribbons in ONE shader)
    this.backdrop = createCosmicBackdrop();
    this.backdrop.uniforms.uResolution.value.set(width, height);
    this.scene.add(this.backdrop.mesh);

    // Layer 1: Central Dimensional Glass Sphere / Halo
    this.centralSphere = createCentralSphere();
    this.scene.add(this.centralSphere.mesh);

    // Depth-of-Field Ambient Cosmic Dust
    this.ambientDust = createAmbientDust(760);
    this.ambientDust.uniforms.uPixelRatio.value = dpr;
    this.scene.add(this.ambientDust.points);

    // Layer 2: GPU-Accelerated Interactive Particle Humanoid Silhouette
    this.humanoid = createParticleHumanoid(this.renderer);
    this.humanoid.setPixelRatio(dpr);
    this.scene.add(this.humanoid.points);
    this.emitProgress(0.32);

    // Dedicated GPU Particle Vortex System (visible during `particle-vortex` transitions)
    this.transitionVortex = createTransitionVortex(7200);
    this.transitionVortex.uniforms.uPixelRatio.value = dpr;
    this.scene.add(this.transitionVortex.points);

    // Layer 3: Dynamic Interactive Glass Portals (one per backend World, sharing textures with Rift layers!)
    if (this.worlds.length === 0) {
      this.textureProgress = 1;
      this.texturesLoaded = true;
      this.emitProgress();
    } else {
      const loadingManager = new THREE.LoadingManager();
      loadingManager.onProgress = (_url, itemsLoaded, itemsTotal) => {
        this.textureProgress = itemsTotal > 0 ? itemsLoaded / itemsTotal : 1;
        this.emitProgress();
      };
      loadingManager.onLoad = () => {
        this.textureProgress = 1;
        this.texturesLoaded = true;
        this.emitProgress();
        this.checkAndEmitReady();
      };
      loadingManager.onError = () => {
        this.textureProgress = 1;
        this.texturesLoaded = true;
        this.emitProgress();
        this.checkAndEmitReady();
      };
      const loader = new THREE.TextureLoader(loadingManager);
      for (const cfg of this.worlds) {
        const portal = createPortalInstance(cfg, loader);
        this.portals.push(portal);
        this.portalTextures.set(cfg.id, portal.uniforms.uTexture.value);
        this.hitMeshes.push(portal.hitMesh);
        this.scene.add(portal.mesh);
      }
    }

    // Layer 4: In-Scene Dimensional Rift Portal, Sparks & Same-World Lateral Fragments
    const initialWorld = this.worlds[0];
    const initialTex =
      (initialWorld && this.portalTextures.get(initialWorld.id)) || this.fallbackTexture;

    if (initialWorld) {
      this.rebuildFragmentSlots(initialWorld, initialTex, false, 0);
    }

    this.riftPortal = createRiftPortal(initialTex);
    this.riftPortal.mesh.renderOrder = 11;
    this.riftPortal.mesh.visible = false;
    this.scene.add(this.riftPortal.mesh);

    this.riftSparks = createRiftSparks(680);
    this.riftSparks.uniforms.uPixelRatio.value = dpr;
    this.riftSparks.points.renderOrder = 12;
    this.riftSparks.points.visible = false;
    this.scene.add(this.riftSparks.points);

    this.readyFallbackTimer = window.setTimeout(() => {
      this.textureProgress = 1;
      this.texturesLoaded = true;
      this.emitProgress();
      this.checkAndEmitReady();
    }, 3200);

    // Post-Processing: Selective HDR Bloom + ACES Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.35,
      0.43,
      0.83
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.handleResize();

    // Synchronously pre-compile ALL shaders (stage + rift + morphing backdrop) behind preloader
    // so clicking a portal has literal 0.0ms shader compilation hitch!
    this.backdrop.uniforms.uRiftMode.value = 0.5;
    this.riftPortal.mesh.visible = true;
    this.riftPortal.uniforms.uReveal.value = 1;
    this.riftPortal.uniforms.uOpenProgress.value = 1;
    this.riftSparks.points.visible = true;
    this.riftSparks.uniforms.uReveal.value = 1;
    this.fragmentSlots.forEach(({ slot }) => {
      slot.mesh.visible = true;
      slot.uniforms.uReveal.value = 1;
    });
    this.composer.render();

    // Reset rift layers cleanly to hidden idle state
    this.backdrop.uniforms.uRiftMode.value = 0;
    this.riftPortal.uniforms.uReveal.value = 0;
    this.riftPortal.uniforms.uOpenProgress.value = 0;
    this.riftPortal.mesh.visible = false;
    this.riftSparks.uniforms.uReveal.value = 0;
    this.riftSparks.points.visible = false;
    this.fragmentSlots.forEach(({ slot }) => {
      slot.uniforms.uReveal.value = 0;
      slot.mesh.visible = false;
    });

    this.runEntranceChoreography();
    this.bindEvents();
    this.clock.start();
    this.animate();
  }

  public setTransitionMode(mode: PortalTransitionMode) {
    this.transitionMode = mode;
  }

  private clearFragmentSlots() {
    for (const { slot } of this.fragmentSlots) {
      gsap.killTweensOf(slot.uniforms.uReveal);
      this.scene.remove(slot.mesh);
      slot.dispose();
    }
    this.fragmentSlots = [];
    if (this.hoveredFragmentId !== null) {
      this.hoveredFragmentId = null;
      this.callbacks.onFragmentHoverChange?.(null);
    }
  }

  private getOrLoadFragmentTexture(imageUrl: string): THREE.Texture {
    const cached = this.fragmentTextures.get(imageUrl);
    if (cached) return cached;
    const tex = this.mediaTextureLoader.load(imageUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    this.fragmentTextures.set(imageUrl, tex);
    return tex;
  }

  private rebuildFragmentSlots(
    world: WorldItem,
    tex: THREE.Texture,
    visible: boolean,
    initialReveal: number
  ) {
    this.clearFragmentSlots();

    world.fragments.forEach((frag, idx) => {
      const baseSpec = FRAGMENT_SLOT_SPECS[idx % FRAGMENT_SLOT_SPECS.length];
      const overflowLayer = Math.floor(idx / FRAGMENT_SLOT_SPECS.length);
      const pos: [number, number, number] = [
        baseSpec.pos[0],
        baseSpec.pos[1] + overflowLayer * 0.35,
        baseSpec.pos[2] - overflowLayer * 0.55,
      ];

      const hasOwnImage = Boolean(frag.imageUrl);
      const slotTex = hasOwnImage
        ? this.getOrLoadFragmentTexture(frag.imageUrl!)
        : tex;
      const slotUvRect: [number, number, number, number] = hasOwnImage
        ? [0.02, 0.02, 0.98, 0.98]
        : frag.uvRect;

      const slot = createWorldFragmentSlot(
        idx,
        slotTex,
        slotUvRect,
        pos,
        baseSpec.size,
        baseSpec.parallax,
        baseSpec.damping,
        frag.tint,
        world.primaryColor,
        baseSpec.seed + overflowLayer * 2.3
      );
      slot.mesh.renderOrder = 3;
      slot.mesh.visible = visible;
      slot.mesh.userData.fragmentId = frag.id;
      slot.uniforms.uReveal.value = initialReveal;

      this.fragmentSlots.push({ fragmentId: frag.id, slot });
      this.scene.add(slot.mesh);
    });
  }

  private emitProgress(explicitFloor?: number) {
    if (this.disposed) return;
    const frameFrac = Math.min(1, this.renderedFrames / 2);
    const computed = 0.32 + this.textureProgress * 0.56 + frameFrac * 0.12;
    const value = Math.max(explicitFloor ?? 0, Math.min(1, computed));
    this.callbacks.onProgress?.(value);
  }

  private checkAndEmitReady() {
    if (this.disposed || this.readyEmitted) return;
    if (this.texturesLoaded && this.renderedFrames >= 2) {
      this.readyEmitted = true;
      if (this.readyFallbackTimer !== null) {
        window.clearTimeout(this.readyFallbackTimer);
        this.readyFallbackTimer = null;
      }
      this.callbacks.onProgress?.(1);
      this.callbacks.onReady?.();
    }
  }

  private clearSafetyTimer() {
    if (this.safetyTimer !== null) {
      window.clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
  }

  private killAllTransitionTweens() {
    this.activeTimeline?.kill();
    this.activeTimeline = null;
    gsap.killTweensOf(this.camTransitionOffset);
    gsap.killTweensOf(this.camTransitionLook);
    gsap.killTweensOf(this.centralSphere.uniforms.uOpacity);
    gsap.killTweensOf(this.centralSphere.mesh.position);
    gsap.killTweensOf(this.backdrop.uniforms.uRiftMode);
    gsap.killTweensOf(this.ambientDust.uniforms.uOpacity);
    gsap.killTweensOf(this.sceneReveal);
    gsap.killTweensOf(this.transitionVortex.uniforms.uProgress);
    gsap.killTweensOf(this.transitionVortex.uniforms.uStrength);
    gsap.killTweensOf(this.riftPos);
    gsap.killTweensOf(this.riftBaseScale);
    gsap.killTweensOf(this.fragmentSpread);
    gsap.killTweensOf(this.riftPortal.uniforms.uReveal);
    gsap.killTweensOf(this.riftPortal.uniforms.uOpenProgress);
    gsap.killTweensOf(this.riftPortal.uniforms.uPulse);
    gsap.killTweensOf(this.riftPortal.uniforms.uMorph);
    gsap.killTweensOf(this.riftSparks.uniforms.uReveal);
    gsap.killTweensOf(this.riftSparks.uniforms.uVortexDisperse);
    for (const { slot } of this.fragmentSlots) {
      gsap.killTweensOf(slot.uniforms.uReveal);
    }
    for (const p of this.portals) {
      gsap.killTweensOf(p.uniforms.uHover);
      gsap.killTweensOf(p.uniforms.uImplodeProgress);
      gsap.killTweensOf(p.uniforms.uDissolveProgress);
      gsap.killTweensOf(p.uniforms.uReveal);
      gsap.killTweensOf(p.state);
      gsap.killTweensOf(p.state.currentPos);
      gsap.killTweensOf(p.state.currentRot);
      gsap.killTweensOf(p.state.transitionOffset);
    }
  }

  private applyRiftWorldImmediate(worldId: string, visible = false, initialReveal = 0) {
    const world = findWorldById(this.worlds, worldId);
    if (!world) return;
    const tex = this.portalTextures.get(world.id) ?? this.fallbackTexture;
    this.currentRiftWorldId = world.id;
    this.previewedFragmentId = null;
    this.hoveredRiftCenter = false;
    this.riftPortal.uniforms.uPrevTexture.value = tex;
    this.riftPortal.uniforms.uTexture.value = tex;
    this.riftPortal.uniforms.uMorph.value = 1;
    this.rebuildFragmentSlots(world, tex, visible, initialReveal);
  }

  /**
   * Smoothly morphs the live Rift Portal & its same-world lateral fragments when switching worlds via Menu.
   */
  public setRiftWorld(nextWorldId: string) {
    if (this.disposed || nextWorldId === this.currentRiftWorldId) return;
    const nextWorld = findWorldById(this.worlds, nextWorldId);
    if (!nextWorld) return;
    const nextTex = this.portalTextures.get(nextWorld.id) ?? this.fallbackTexture;

    const prevTex = this.portalTextures.get(this.currentRiftWorldId) ?? nextTex;
    this.currentRiftWorldId = nextWorld.id;
    this.activePortalId = nextWorld.id;
    this.previewedFragmentId = null;

    this.riftPortal.uniforms.uPrevTexture.value = prevTex;
    this.riftPortal.uniforms.uTexture.value = nextTex;
    gsap.killTweensOf(this.riftPortal.uniforms.uMorph);
    gsap.fromTo(
      this.riftPortal.uniforms.uMorph,
      { value: 0 },
      { value: 1, duration: 0.68, ease: "power2.inOut" }
    );
    this.pulseRift();

    const isRiftVisible = this.phase === "rift" || this.phase === "entering";
    this.rebuildFragmentSlots(nextWorld, nextTex, isRiftVisible, isRiftVisible ? 0.2 : 0);
    if (isRiftVisible) {
      this.fragmentSlots.forEach(({ slot }, idx) => {
        gsap.fromTo(
          slot.uniforms.uReveal,
          { value: 0.2 },
          { value: 1, duration: 0.65, delay: idx * 0.06, ease: "power2.out" }
        );
      });
    }
  }

  /**
   * Syncs freshly fetched fragments from `GET /worlds/{id}/fragments` into the live scene.
   */
  public updateWorldFragments(worldId: string, fragments: WorldFragmentSpec[]) {
    if (this.disposed) return;
    this.worlds = this.worlds.map((w) => (w.id === worldId ? { ...w, fragments } : w));

    if (worldId !== this.currentRiftWorldId) return;
    const currentIds = this.fragmentSlots.map((f) => f.fragmentId).join(",");
    const nextIds = fragments.map((f) => f.id).join(",");
    if (currentIds === nextIds) return;

    const activeWorld = findWorldById(this.worlds, worldId);
    if (!activeWorld) return;
    const tex = this.portalTextures.get(activeWorld.id) ?? this.fallbackTexture;
    const isVisible = this.phase === "rift" || this.phase === "entering";
    this.rebuildFragmentSlots(activeWorld, tex, isVisible, isVisible ? 0.15 : 0);

    if (isVisible) {
      this.fragmentSlots.forEach(({ slot }, idx) => {
        gsap.fromTo(
          slot.uniforms.uReveal,
          { value: 0.15 },
          { value: 1, duration: 0.65, delay: idx * 0.06, ease: "power2.out" }
        );
      });
    }
  }

  /**
   * Crossfades the central Rift Portal interior to display a clicked Fragment's artwork
   * (or restores the active World's cover image when `fragment` is null).
   */
  public setRiftPreviewFragment(fragment: WorldFragmentSpec | null) {
    if (this.disposed) return;
    const nextFragId = fragment?.id ?? null;
    if (nextFragId === this.previewedFragmentId) return;
    this.previewedFragmentId = nextFragId;

    const activeWorld = findWorldById(this.worlds, this.currentRiftWorldId);
    const worldTex =
      (activeWorld && this.portalTextures.get(activeWorld.id)) || this.fallbackTexture;
    const targetTex = fragment?.imageUrl
      ? this.getOrLoadFragmentTexture(fragment.imageUrl)
      : worldTex;

    const currentTex = this.riftPortal.uniforms.uTexture.value;
    if (currentTex === targetTex) {
      return;
    }

    this.riftPortal.uniforms.uPrevTexture.value = currentTex;
    this.riftPortal.uniforms.uTexture.value = targetTex;
    gsap.killTweensOf(this.riftPortal.uniforms.uMorph);
    gsap.fromTo(
      this.riftPortal.uniforms.uMorph,
      { value: 0 },
      { value: 1, duration: 0.4, ease: "power2.out" }
    );
  }

  public pulseRift() {
    if (this.disposed) return;
    gsap.killTweensOf(this.riftPortal.uniforms.uPulse);
    gsap.fromTo(
      this.riftPortal.uniforms.uPulse,
      { value: 0.85 },
      { value: 0, duration: 1.0, ease: "power2.out" }
    );
  }

  /**
   * Opens directly into a World's Rift View (used when returning cleanly from the 3D Museum).
   */
  public openRiftDirectly(worldId: string) {
    if (this.disposed) return;
    const target = findWorldById(this.worlds, worldId);
    if (!target) return;

    this.clearSafetyTimer();
    this.killAllTransitionTweens();

    this.phase = "rift";
    this.activePortalId = target.id;
    this.applyRiftWorldImmediate(target.id, true, 1);

    this.backdrop.uniforms.uRiftMode.value = 1;
    this.centralSphere.uniforms.uOpacity.value = 0;
    this.ambientDust.uniforms.uOpacity.value = 0;
    this.sceneReveal.value = 0;
    this.portals.forEach((p) => {
      p.uniforms.uReveal.value = 0;
      p.mesh.visible = false;
    });

    this.camTransitionLook.set(0, 0, 0);
    this.camTransitionOffset.set(0, 0, 7.6 - this.baseCameraZ);
    this.riftPos.x = 0;
    this.riftPos.y = -0.02;
    this.riftPos.z = 0.45;
    this.riftBaseScale.value = 1.0;
    this.fragmentSpread.value = 1.0;

    this.riftPortal.mesh.visible = true;
    this.riftPortal.uniforms.uReveal.value = 1;
    this.riftPortal.uniforms.uOpenProgress.value = 1;
    this.riftSparks.points.visible = true;
    this.riftSparks.uniforms.uReveal.value = 1;
    this.riftSparks.uniforms.uVortexDisperse.value = 0;
  }

  /**
   * Uses the live dimensional rift as an immersive airlock surge before entering the 3D Museum.
   */
  public surgeIntoMuseum(onComplete: () => void) {
    if (this.disposed) {
      onComplete();
      return;
    }

    this.killAllTransitionTweens();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      onComplete();
    };

    const safety = window.setTimeout(finish, 900);

    const tl = gsap.timeline({
      onComplete: () => {
        window.clearTimeout(safety);
        finish();
      },
    });
    this.activeTimeline = tl;

    tl.to(this.riftPortal.uniforms.uPulse, { value: 1.35, duration: 0.45, ease: "power2.in" }, 0);
    tl.to(this.riftBaseScale, { value: 2.35, duration: 0.62, ease: "power3.in" }, 0);
    tl.to(
      this.camTransitionOffset,
      { z: this.camTransitionOffset.z - 2.6, duration: 0.62, ease: "power3.in" },
      0
    );
    this.fragmentSlots.forEach(({ slot }) => {
      tl.to(slot.uniforms.uReveal, { value: 0, duration: 0.35, ease: "power2.in" }, 0);
    });
  }

  private runEntranceChoreography() {
    gsap.to(this.sceneReveal, {
      value: 1,
      duration: 1.5,
      ease: "power3.out",
    });

    this.portals.forEach((portal, index) => {
      gsap.fromTo(
        portal.uniforms.uReveal,
        { value: 0 },
        {
          value: 1,
          duration: 1.15,
          delay: 0.25 + index * 0.11,
          ease: "power2.out",
        }
      );
    });
  }

  public pulseCenterSphere() {
    if (this.phase !== "idle") return;
    gsap.fromTo(
      this.centralSphere.uniforms.uPulse,
      { value: 0.95 },
      { value: 0, duration: 1.2, ease: "power2.out" }
    );
  }

  /**
   * State Machine: `idle` -> `entering` -> `rift`
   * ONE continuous single-canvas GSAP timeline from click straight through to full horizontal Rift opening:
   *  - ZERO page swap / canvas switch
   *  - ZERO pause or mini-freeze at the center
   *  - ZERO vertical slit color/size jump (the actual RiftPortal glides from the clicked portal!)
   */
  public enterPortal(portalId: string, modeOverride?: PortalTransitionMode) {
    if (this.disposed) return;
    if (this.phase !== "idle") return; // Strict double-click lock

    const targetPortal = this.portals.find((p) => p.config.id === portalId);
    if (!targetPortal) return;

    const mode = modeOverride ?? this.transitionMode;
    this.transitionMode = mode;

    this.clearSafetyTimer();
    this.killAllTransitionTweens();

    const token = ++this.transitionToken;
    this.phase = "entering";
    this.activePortalId = portalId;
    this.hoveredPortalId = null;
    this.renderer.domElement.style.cursor = "default";
    this.callbacks.onPortalHoverChange?.(null);

    const originX = targetPortal.state.currentPos.x;
    const originY = targetPortal.state.currentPos.y;
    const originNorm: [number, number] = [
      THREE.MathUtils.clamp(originX / 4.2, -1, 1),
      THREE.MathUtils.clamp(originY / 2.4, -1, 1),
    ];
    this.callbacks.onEnterStart?.(portalId, mode, originNorm);

    // Prepare in-scene Rift layers instantaneously with the clicked world's already-loaded GPU texture
    this.applyRiftWorldImmediate(portalId, true, 0);
    this.targetEdgeProximity = 0;
    this.smoothEdgeProximity = 0;
    this.smoothRiftScale = 1.0;

    this.portals.forEach((p) => {
      p.mesh.renderOrder = p.config.id === portalId ? 10 : 4;
      p.state.isHovered = false;
    });

    let riftPhaseCommitted = false;
    const commitRiftPhase = () => {
      if (riftPhaseCommitted || this.disposed || token !== this.transitionToken) return;
      if (this.phase !== "entering") return;
      riftPhaseCommitted = true;
      this.clearSafetyTimer();
      this.phase = "rift";
      this.callbacks.onEnterComplete?.(portalId, mode, originNorm);
    };

    // Anti-freeze safety ceiling
    this.safetyTimer = window.setTimeout(commitRiftPhase, 1300);

    const tl = gsap.timeline();
    this.activeTimeline = tl;

    // Accessible reduced-motion path: calm cross-morph without spin or rapid motion
    if (prefersReducedMotion()) {
      this.riftPos.x = 0;
      this.riftPos.y = -0.02;
      this.riftPos.z = 0.45;
      this.riftBaseScale.value = 1.0;
      this.fragmentSpread.value = 1.0;
      this.riftPortal.mesh.visible = true;
      this.riftPortal.uniforms.uOpenProgress.value = 1;
      this.riftPortal.uniforms.uReveal.value = 0;
      this.riftSparks.points.visible = true;
      this.riftSparks.uniforms.uVortexDisperse.value = 0;
      this.riftSparks.uniforms.uReveal.value = 0;
      this.fragmentSlots.forEach(({ slot }) => {
        slot.mesh.visible = true;
        slot.uniforms.uReveal.value = 0;
      });

      for (const p of this.portals) {
        tl.to(p.uniforms.uHover, { value: 0, duration: 0.2 }, 0);
        tl.to(p.uniforms.uReveal, { value: 0, duration: 0.42, ease: "power2.out" }, 0);
      }
      tl.to(this.centralSphere.uniforms.uOpacity, { value: 0, duration: 0.40, ease: "power2.out" }, 0);
      tl.to(this.sceneReveal, { value: 0, duration: 0.40, ease: "power2.out" }, 0);
      tl.to(this.ambientDust.uniforms.uOpacity, { value: 0, duration: 0.40, ease: "power2.out" }, 0);
      tl.to(this.backdrop.uniforms.uRiftMode, { value: 1, duration: 0.55, ease: "power2.inOut" }, 0);
      tl.to(this.riftPortal.uniforms.uReveal, { value: 1, duration: 0.50, ease: "power2.out" }, 0.24);
      tl.to(this.riftSparks.uniforms.uReveal, { value: 1, duration: 0.50, ease: "power2.out" }, 0.24);
      this.fragmentSlots.forEach(({ slot }) => {
        tl.to(slot.uniforms.uReveal, { value: 1, duration: 0.50, ease: "power2.out" }, 0.28);
      });
      tl.call(commitRiftPhase, undefined, 0.42);
      return;
    }

    const dirX = Math.sign(originX || 1);
    const dirY = Math.sign(originY || 1);

    if (mode === "flash-rift") {
      // --- MODE 1: `flash-rift` — Single Continuous Uninterrupted Motion ---
      const quadX = originX * 0.78;
      const quadY = originY * 0.72;
      const quadZ = 0.52;

      this.riftPos.x = quadX;
      this.riftPos.y = quadY;
      this.riftPos.z = quadZ;
      this.riftBaseScale.value = 0.74;
      this.fragmentSpread.value = 0.62;

      this.riftPortal.mesh.visible = true;
      this.riftPortal.uniforms.uReveal.value = 0;
      this.riftPortal.uniforms.uOpenProgress.value = 0;
      this.riftPortal.uniforms.uPulse.value = 0.55;

      this.riftSparks.points.visible = true;
      this.riftSparks.uniforms.uReveal.value = 0;
      this.riftSparks.uniforms.uVortexDisperse.value = 0;

      this.fragmentSlots.forEach(({ slot }) => {
        slot.mesh.visible = true;
        slot.uniforms.uReveal.value = 0;
      });

      // Step A (0.00s -> 0.36s): Clicked portal flattens & implodes in its quadrant
      tl.to(targetPortal.uniforms.uHover, { value: 0, duration: 0.16, ease: "power2.out" }, 0);
      tl.to(
        this.camTransitionLook,
        { x: originX * 0.30, y: originY * 0.28, z: 0, duration: 0.34, ease: "power2.inOut" },
        0
      );
      tl.to(
        this.camTransitionOffset,
        { x: originX * 0.18, y: originY * 0.15, z: -0.28, duration: 0.34, ease: "power2.inOut" },
        0
      );
      tl.to(
        targetPortal.state.currentRot,
        { x: 0, y: 0, z: 0, duration: 0.30, ease: "power2.inOut" },
        0
      );
      tl.to(
        targetPortal.state.currentPos,
        { x: quadX, y: quadY, z: quadZ, duration: 0.32, ease: "power2.inOut" },
        0
      );
      tl.to(
        targetPortal.state,
        { transitionScale: 1.03, hoverScale: 1.0, hoverZ: 0, duration: 0.30, ease: "power2.out" },
        0
      );
      tl.to(
        targetPortal.uniforms.uImplodeProgress,
        { value: 0.98, duration: 0.34, ease: "power2.inOut" },
        0.02
      );

      // Step B (0.20s -> 0.38s): Seamless mid-motion takeover by the REAL RiftPortal RIGHT IN THE QUADRANT!
      tl.to(this.riftPortal.uniforms.uReveal, { value: 1, duration: 0.16, ease: "power2.out" }, 0.20);
      tl.to(targetPortal.uniforms.uReveal, { value: 0, duration: 0.14, ease: "power2.in" }, 0.26);

      // Step C (0.24s -> 0.72s): The REAL RiftPortal glides swiftly to optical center — ZERO shader swap!
      tl.to(
        this.riftPos,
        { x: 0, y: -0.02, z: 0.45, duration: 0.48, ease: "power2.inOut" },
        0.24
      );
      tl.to(
        this.riftBaseScale,
        { value: 1.0, duration: 0.48, ease: "power2.inOut" },
        0.24
      );
      tl.to(
        this.camTransitionLook,
        { x: 0, y: 0, z: 0, duration: 0.50, ease: "power2.inOut" },
        0.28
      );
      tl.to(
        this.camTransitionOffset,
        { x: 0, y: 0, z: 7.6 - this.baseCameraZ, duration: 0.50, ease: "power2.inOut" },
        0.28
      );

      // Step D (0.48s -> 1.88s): Continuous lush horizontal & vertical opening
      tl.to(
        this.riftPortal.uniforms.uOpenProgress,
        { value: 1, duration: 1.40, ease: "sine.inOut" },
        0.48
      );
      tl.to(
        this.riftPortal.uniforms.uPulse,
        { value: 0, duration: 1.35, ease: "power2.out" },
        0.48
      );
      tl.to(
        this.riftSparks.uniforms.uReveal,
        { value: 1, duration: 1.15, ease: "power2.out" },
        0.62
      );
      tl.to(
        this.fragmentSpread,
        { value: 1, duration: 1.38, ease: "power3.out" },
        0.64
      );
      this.fragmentSlots.forEach(({ slot }, idx) => {
        tl.to(
          slot.uniforms.uReveal,
          { value: 1, duration: 1.18, ease: "power2.out" },
          0.74 + idx * 0.14
        );
      });

      // Other portals, bust, sphere & bokeh sweep cleanly away while the unified backdrop morphs continuously!
      for (const p of this.portals) {
        if (p.config.id === portalId) continue;
        tl.to(
          p.state.transitionOffset,
          { x: -dirX * 2.1, y: -dirY * 1.0, z: -1.6, duration: 0.46, ease: "power2.inOut" },
          0
        );
        tl.to(p.uniforms.uReveal, { value: 0, duration: 0.36, ease: "power2.inOut" }, 0.04);
      }
      tl.to(this.centralSphere.uniforms.uOpacity, { value: 0, duration: 0.40, ease: "power2.inOut" }, 0.02);
      tl.to(this.sceneReveal, { value: 0, duration: 0.42, ease: "power2.inOut" }, 0.02);
      tl.to(this.ambientDust.uniforms.uOpacity, { value: 0, duration: 0.62, ease: "power2.inOut" }, 0.04);
      tl.to(this.backdrop.uniforms.uRiftMode, { value: 1, duration: 1.35, ease: "power2.inOut" }, 0.06);

      tl.call(commitRiftPhase, undefined, 0.72);
    } else {
      // --- MODE 2: `particle-vortex` — Continuous In-Scene Vortex Dissolution -> Outward Rift Bloom ---
      this.transitionVortex.uniforms.uOriginPos.value.copy(targetPortal.state.currentPos);
      this.transitionVortex.uniforms.uProgress.value = 0;
      this.transitionVortex.uniforms.uStrength.value = 0;

      this.riftPos.x = 0;
      this.riftPos.y = -0.02;
      this.riftPos.z = 0.45;
      this.riftBaseScale.value = 1.0;
      this.fragmentSpread.value = 0.56;

      this.riftPortal.mesh.visible = true;
      this.riftPortal.uniforms.uReveal.value = 0;
      this.riftPortal.uniforms.uOpenProgress.value = 0.20;
      this.riftPortal.uniforms.uPulse.value = 0.65;

      this.riftSparks.points.visible = true;
      this.riftSparks.uniforms.uReveal.value = 0;
      this.riftSparks.uniforms.uVortexDisperse.value = 1.0;

      this.fragmentSlots.forEach(({ slot }) => {
        slot.mesh.visible = true;
        slot.uniforms.uReveal.value = 0;
      });

      tl.to(
        this.camTransitionLook,
        { x: originX * 0.30, y: originY * 0.28, z: 0, duration: 0.40, ease: "power2.inOut" },
        0
      );
      tl.to(
        this.camTransitionOffset,
        { x: originX * 0.16, y: originY * 0.14, z: -0.28, duration: 0.40, ease: "power2.inOut" },
        0
      );
      tl.to(
        this.camTransitionLook,
        { x: 0, y: 0, z: 0, duration: 0.46, ease: "power2.inOut" },
        0.40
      );
      tl.to(
        this.camTransitionOffset,
        { x: 0, y: 0, z: 7.6 - this.baseCameraZ, duration: 0.46, ease: "power2.inOut" },
        0.40
      );

      tl.to(this.transitionVortex.uniforms.uStrength, { value: 1.0, duration: 0.22, ease: "power2.out" }, 0);
      tl.to(this.transitionVortex.uniforms.uProgress, { value: 1.0, duration: 0.80, ease: "power2.inOut" }, 0.04);
      tl.to(this.transitionVortex.uniforms.uStrength, { value: 0, duration: 0.36, ease: "power2.in" }, 0.66);

      tl.to(targetPortal.uniforms.uHover, { value: 0, duration: 0.18 }, 0);
      tl.to(targetPortal.uniforms.uDissolveProgress, { value: 1.0, duration: 0.54, ease: "power2.inOut" }, 0);
      tl.to(targetPortal.uniforms.uReveal, { value: 0, duration: 0.26, ease: "power2.inOut" }, 0.36);

      for (const p of this.portals) {
        if (p.config.id === portalId) continue;
        tl.to(
          p.state.transitionOffset,
          { x: -dirX * 1.5, y: -dirY * 0.75, z: -1.3, duration: 0.50, ease: "power2.inOut" },
          0
        );
        tl.to(p.uniforms.uDissolveProgress, { value: 1.0, duration: 0.48, ease: "power2.inOut" }, 0.04);
        tl.to(p.uniforms.uReveal, { value: 0, duration: 0.30, ease: "power2.inOut" }, 0.26);
      }

      tl.to(this.centralSphere.uniforms.uOpacity, { value: 0, duration: 0.46, ease: "power2.inOut" }, 0.04);
      tl.to(this.sceneReveal, { value: 0, duration: 0.48, ease: "power2.inOut" }, 0.04);
      tl.to(this.ambientDust.uniforms.uOpacity, { value: 0, duration: 0.60, ease: "power2.inOut" }, 0.06);
      tl.to(this.backdrop.uniforms.uRiftMode, { value: 1, duration: 1.35, ease: "power2.inOut" }, 0.08);

      tl.to(this.riftSparks.uniforms.uReveal, { value: 1, duration: 0.24, ease: "power2.out" }, 0.60);
      tl.to(this.riftSparks.uniforms.uVortexDisperse, { value: 0, duration: 1.35, ease: "power2.out" }, 0.64);
      tl.to(this.riftPortal.uniforms.uReveal, { value: 1, duration: 0.85, ease: "power2.out" }, 0.64);
      tl.to(this.riftPortal.uniforms.uOpenProgress, { value: 1, duration: 1.32, ease: "sine.inOut" }, 0.64);
      tl.to(this.riftPortal.uniforms.uPulse, { value: 0, duration: 1.35, ease: "power2.out" }, 0.64);
      tl.to(this.fragmentSpread, { value: 1, duration: 1.38, ease: "power3.out" }, 0.72);
      this.fragmentSlots.forEach(({ slot }, idx) => {
        tl.to(slot.uniforms.uReveal, { value: 1, duration: 1.15, ease: "power2.out" }, 0.84 + idx * 0.14);
      });

      tl.call(commitRiftPhase, undefined, 0.82);
    }
  }

  /**
   * State Machine: `rift` -> `exiting` -> `idle`
   * Seamless single-canvas reverse transition: closes the Rift back into a vertical tear,
   * glides it right back to its portal quadrant, and expands cleanly back into the cosmic stage.
   */
  public exitFromPortal(portalId?: string, modeOverride?: PortalTransitionMode) {
    if (this.disposed) return;

    const targetId =
      portalId ?? this.activePortalId ?? this.currentRiftWorldId ?? this.portals[0]?.config.id;
    const targetPortal = targetId
      ? this.portals.find((p) => p.config.id === targetId)
      : undefined;
    const mode = modeOverride ?? this.transitionMode;

    this.clearSafetyTimer();
    this.killAllTransitionTweens();

    const token = ++this.transitionToken;
    this.phase = "exiting";
    this.activePortalId = targetId ?? null;
    this.hoveredPortalId = null;
    this.hoveredFragmentId = null;
    this.callbacks.onFragmentHoverChange?.(null);
    this.targetEdgeProximity = 0;
    this.renderer.domElement.style.cursor = "default";

    const finalizeExit = () => {
      if (this.disposed || token !== this.transitionToken || this.phase !== "exiting") {
        return;
      }
      this.clearSafetyTimer();
      this.phase = "idle";
      this.activePortalId = null;
      this.hoveredPortalId = null;
      this.camTransitionOffset.set(0, 0, 0);
      this.camTransitionLook.set(0, -0.05, 0);
      this.centralSphere.uniforms.uOpacity.value = 1;
      this.backdrop.uniforms.uRiftMode.value = 0;
      this.ambientDust.uniforms.uOpacity.value = 1;
      this.sceneReveal.value = 1;
      this.transitionVortex.uniforms.uStrength.value = 0;
      this.transitionVortex.uniforms.uProgress.value = 0;

      // Hide rift layers while idle (0% fragment cost)
      this.riftPortal.uniforms.uReveal.value = 0;
      this.riftPortal.uniforms.uOpenProgress.value = 0;
      this.riftPortal.mesh.visible = false;
      this.riftSparks.uniforms.uReveal.value = 0;
      this.riftSparks.points.visible = false;
      this.fragmentSlots.forEach(({ slot }) => {
        slot.uniforms.uReveal.value = 0;
        slot.mesh.visible = false;
      });

      this.portals.forEach((p) => {
        p.mesh.renderOrder = 4;
        p.state.transitionOffset.set(0, 0, 0);
        p.state.transitionScale = 1.0;
        p.state.transitionScaleY = 1.0;
        p.state.hoverScale = 1.0;
        p.state.hoverZ = 0;
        p.uniforms.uImplodeProgress.value = 0;
        p.uniforms.uDissolveProgress.value = 0;
        p.uniforms.uReveal.value = 1;
        p.uniforms.uHover.value = 0;
      });
      this.callbacks.onExitComplete?.();
    };

    this.safetyTimer = window.setTimeout(finalizeExit, 1850);

    const tl = gsap.timeline({ onComplete: finalizeExit });
    this.activeTimeline = tl;

    tl.to(this.camTransitionOffset, { x: 0, y: 0, z: 0, duration: 1.05, ease: "power2.out" }, 0.22);
    tl.to(this.camTransitionLook, { x: 0, y: -0.05, z: 0, duration: 1.05, ease: "power2.out" }, 0.22);
    tl.to(this.backdrop.uniforms.uRiftMode, { value: 0, duration: 1.24, ease: "power2.inOut" }, 0.10);
    tl.to(this.ambientDust.uniforms.uOpacity, { value: 1, duration: 0.88, ease: "power2.out" }, 0.42);

    if (prefersReducedMotion()) {
      this.fragmentSlots.forEach(({ slot }) =>
        tl.to(slot.uniforms.uReveal, { value: 0, duration: 0.28 }, 0)
      );
      tl.to(this.riftSparks.uniforms.uReveal, { value: 0, duration: 0.28 }, 0);
      tl.to(this.riftPortal.uniforms.uReveal, { value: 0, duration: 0.32 }, 0);
      this.portals.forEach((p) => {
        p.uniforms.uImplodeProgress.value = 0;
        p.uniforms.uDissolveProgress.value = 0;
        p.uniforms.uReveal.value = 0;
        p.state.transitionOffset.set(0, 0, 0);
        p.state.transitionScale = 1.0;
        p.state.transitionScaleY = 1.0;
        p.state.currentPos.set(
          p.config.basePosition[0] * this.layoutScaleX,
          p.config.basePosition[1] * this.layoutScaleY,
          p.config.basePosition[2]
        );
        p.state.currentRot.set(...p.config.baseRotation);
        tl.to(p.uniforms.uReveal, { value: 1, duration: 0.42, ease: "power2.out" }, 0.18);
      });
      tl.to(this.centralSphere.uniforms.uOpacity, { value: 1, duration: 0.42, ease: "power2.out" }, 0.18);
      tl.to(this.sceneReveal, { value: 1, duration: 0.42, ease: "power2.out" }, 0.18);
      return;
    }

    this.fragmentSlots.forEach(({ slot }) => {
      tl.to(slot.uniforms.uReveal, { value: 0, duration: 0.38, ease: "power2.inOut" }, 0);
    });

    if (mode === "flash-rift") {
      this.transitionVortex.uniforms.uStrength.value = 0;

      tl.to(this.riftPortal.uniforms.uOpenProgress, { value: 0, duration: 0.54, ease: "power2.inOut" }, 0);
      tl.to(this.riftSparks.uniforms.uReveal, { value: 0, duration: 0.40, ease: "power2.in" }, 0.06);

      const destX = (targetPortal?.config.basePosition[0] ?? 0) * this.layoutScaleX;
      const destY = (targetPortal?.config.basePosition[1] ?? 0) * this.layoutScaleY;
      const destZ = targetPortal?.config.basePosition[2] ?? 0;
      const quadX = destX * 0.78;
      const quadY = destY * 0.72;
      const quadZ = 0.52;

      this.portals.forEach((p) => {
        p.uniforms.uDissolveProgress.value = 0;
        p.uniforms.uHover.value = 0;
        p.state.transitionScaleY = 1.0;
        if (p.config.id === targetId) {
          p.mesh.renderOrder = 10;
          p.uniforms.uImplodeProgress.value = 0.96;
          p.uniforms.uReveal.value = 0;
          p.state.transitionOffset.set(0, 0, 0);
          p.state.transitionScale = 1.02;
          p.state.currentPos.set(quadX, quadY, quadZ);
          p.state.currentRot.set(0, 0, 0);
        } else {
          p.mesh.renderOrder = 4;
          p.uniforms.uImplodeProgress.value = 0;
          p.uniforms.uReveal.value = 0;
          p.state.transitionScale = 1.0;
          p.state.currentPos.set(
            p.config.basePosition[0] * this.layoutScaleX,
            p.config.basePosition[1] * this.layoutScaleY,
            p.config.basePosition[2]
          );
          p.state.currentRot.set(...p.config.baseRotation);
          p.state.transitionOffset.set(
            Math.sign(p.config.basePosition[0]) * 1.1,
            Math.sign(p.config.basePosition[1]) * 0.6,
            -1.4
          );
        }
      });

      tl.to(this.riftPos, { x: quadX, y: quadY, z: quadZ, duration: 0.50, ease: "power2.inOut" }, 0.44);
      tl.to(this.riftBaseScale, { value: 0.74, duration: 0.50, ease: "power2.inOut" }, 0.44);
      tl.to(this.riftPortal.uniforms.uReveal, { value: 0, duration: 0.18, ease: "power2.in" }, 0.78);

      if (targetPortal) {
        const cfg = targetPortal.config;
        tl.to(targetPortal.uniforms.uReveal, { value: 1, duration: 0.16, ease: "power2.out" }, 0.74);
        tl.to(targetPortal.uniforms.uImplodeProgress, { value: 0, duration: 0.58, ease: "power3.out" }, 0.76);
        tl.to(
          targetPortal.state.currentPos,
          { x: destX, y: destY, z: destZ, duration: 0.60, ease: "power3.out" },
          0.76
        );
        tl.to(
          targetPortal.state.currentRot,
          {
            x: cfg.baseRotation[0],
            y: cfg.baseRotation[1],
            z: cfg.baseRotation[2],
            duration: 0.60,
            ease: "power3.out",
          },
          0.76
        );
        tl.to(targetPortal.state, { transitionScale: 1.0, duration: 0.58, ease: "power3.out" }, 0.76);
      }

      for (const p of this.portals) {
        if (p.config.id === targetId) continue;
        tl.to(p.state.transitionOffset, { x: 0, y: 0, z: 0, duration: 0.78, ease: "power3.out" }, 0.54);
        tl.to(p.uniforms.uReveal, { value: 1, duration: 0.62, ease: "power2.out" }, 0.58);
      }

      tl.to(this.centralSphere.uniforms.uOpacity, { value: 1, duration: 0.76, ease: "power2.out" }, 0.56);
      tl.to(this.sceneReveal, { value: 1, duration: 0.80, ease: "power3.out" }, 0.56);
    } else {
      const originX = (targetPortal?.config.basePosition[0] ?? 0) * this.layoutScaleX;
      const originY = (targetPortal?.config.basePosition[1] ?? 0) * this.layoutScaleY;
      const originZ = targetPortal?.config.basePosition[2] ?? 0;

      tl.to(this.riftSparks.uniforms.uVortexDisperse, { value: 0.9, duration: 0.44, ease: "power2.inOut" }, 0);
      tl.to(this.riftSparks.uniforms.uReveal, { value: 0, duration: 0.36, ease: "power2.in" }, 0.20);
      tl.to(this.riftPortal.uniforms.uOpenProgress, { value: 0.15, duration: 0.46, ease: "power2.inOut" }, 0);
      tl.to(this.riftPortal.uniforms.uReveal, { value: 0, duration: 0.40, ease: "power2.in" }, 0.08);

      this.transitionVortex.uniforms.uOriginPos.value.set(originX, originY, originZ);
      this.transitionVortex.uniforms.uProgress.value = 1.0;
      this.transitionVortex.uniforms.uStrength.value = 0;

      this.portals.forEach((p) => {
        p.mesh.renderOrder = 4;
        p.uniforms.uImplodeProgress.value = 0;
        p.uniforms.uDissolveProgress.value = 1.0;
        p.uniforms.uReveal.value = 0;
        p.state.transitionOffset.set(0, 0, 0);
        p.state.transitionScale = 1.0;
        p.state.transitionScaleY = 1.0;
        p.state.currentPos.set(
          p.config.basePosition[0] * this.layoutScaleX,
          p.config.basePosition[1] * this.layoutScaleY,
          p.config.basePosition[2]
        );
        p.state.currentRot.set(...p.config.baseRotation);
      });

      tl.to(this.transitionVortex.uniforms.uStrength, { value: 1.0, duration: 0.22, ease: "power2.out" }, 0.34);
      tl.to(this.transitionVortex.uniforms.uProgress, { value: 0, duration: 0.80, ease: "power3.out" }, 0.38);
      tl.to(this.transitionVortex.uniforms.uStrength, { value: 0, duration: 0.44, ease: "power2.out" }, 0.78);

      for (const p of this.portals) {
        tl.to(p.uniforms.uReveal, { value: 1, duration: 0.44, ease: "power2.out" }, 0.54);
        tl.to(p.uniforms.uDissolveProgress, { value: 0, duration: 0.70, ease: "power2.out" }, 0.56);
      }

      tl.to(this.centralSphere.uniforms.uOpacity, { value: 1, duration: 0.76, ease: "power2.out" }, 0.56);
      tl.to(this.sceneReveal, { value: 1, duration: 0.80, ease: "power3.out" }, 0.56);
    }
  }

  private bindEvents() {
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("pointermove", this.handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", this.handlePointerLeave);
    this.renderer.domElement.addEventListener("click", this.handleClick);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = aspect;

    // Pull camera slightly back when many worlds form wide curved amphitheater wings
    const crowdZBoost =
      this.worlds.length > 8 ? 1.25 : this.worlds.length > 4 ? 0.72 : 0;

    if (aspect < 0.92) {
      this.baseCameraZ = 11.8 + crowdZBoost;
      this.layoutScaleX = Math.max(0.48, aspect * 0.66);
      this.layoutScaleY = 1.24;
      this.portalScaleMult = 0.60;
    } else if (aspect < 1.52) {
      const t = (aspect - 0.92) / (1.52 - 0.92);
      this.baseCameraZ = THREE.MathUtils.lerp(10.1, 8.1, t) + crowdZBoost;
      this.layoutScaleX = THREE.MathUtils.lerp(0.70, 0.94, t);
      this.layoutScaleY = THREE.MathUtils.lerp(1.06, 1.0, t);
      this.portalScaleMult = THREE.MathUtils.lerp(0.72, 0.95, t);
    } else {
      this.baseCameraZ = 7.75 + crowdZBoost;
      this.layoutScaleX = Math.min(1.08, aspect / 1.68);
      this.layoutScaleY = 1.0;
      this.portalScaleMult = 1.0;
    }

    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);

    this.backdrop.uniforms.uResolution.value.set(width, height);
    this.humanoid.setPixelRatio(dpr);
    this.ambientDust.uniforms.uPixelRatio.value = dpr;
    this.transitionVortex.uniforms.uPixelRatio.value = dpr;
    this.riftSparks.uniforms.uPixelRatio.value = dpr;

    const distToBackdrop = this.baseCameraZ - this.backdrop.mesh.position.z;
    const vFovRad = THREE.MathUtils.degToRad(42);
    const frustumH = 2 * Math.tan(vFovRad / 2) * distToBackdrop;
    const frustumW = frustumH * aspect;
    this.backdrop.mesh.scale.set(frustumW / 28 + 0.35, frustumH / 18 + 0.35, 1);
  };

  private pickFragmentAtPointer(pointer: THREE.Vector2): number | null {
    if (this.fragmentSlots.length === 0) return null;
    this.raycaster.setFromCamera(pointer, this.camera);
    const meshes = this.fragmentSlots
      .filter(({ slot }) => slot.mesh.visible && slot.uniforms.uReveal.value > 0.1)
      .map(({ slot }) => slot.mesh);
    if (meshes.length === 0) return null;
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    const fragmentId = hits[0].object.userData.fragmentId;
    return typeof fragmentId === "number" ? fragmentId : null;
  }

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    this.rawPointer.set(nx, ny);
    this.pointerInViewport = true;

    if (this.phase === "rift") {
      // Smooth cursor tracking & subtle border enlargement along the Rift periphery
      this.raycaster.setFromCamera(this.rawPointer, this.camera);
      const hit = new THREE.Vector3();
      let insideRiftPortal = false;
      if (this.raycaster.ray.intersectPlane(this.riftPlane, hit)) {
        const lx = ((hit.x - this.riftPortal.mesh.position.x) / 5.9) * 2.08;
        const ly = ((hit.y - this.riftPortal.mesh.position.y) / 5.5) * 1.94;

        this.targetEdgeCursor.set(
          THREE.MathUtils.clamp(lx, -0.82, 0.82),
          THREE.MathUtils.clamp(ly, -0.86, 0.86)
        );

        const ellipseRadius = Math.hypot(lx / 0.34, ly / 0.62);
        insideRiftPortal = ellipseRadius <= 1.04;
        const distFromRim = Math.abs(ellipseRadius - 1.0);
        const rimProx = THREE.MathUtils.smoothstep(1.15 - distFromRim, 0.0, 1.0);
        const insideBoost = ellipseRadius < 1.0 ? 0.55 : 0.0;
        this.targetEdgeProximity = Math.min(1.0, Math.max(rimProx, insideBoost));
      }

      const hoveredFrag = this.pickFragmentAtPointer(this.rawPointer);
      const overRift = hoveredFrag === null && insideRiftPortal;

      if (hoveredFrag !== this.hoveredFragmentId || overRift !== this.hoveredRiftCenter) {
        this.hoveredFragmentId = hoveredFrag;
        this.hoveredRiftCenter = overRift;
        this.renderer.domElement.style.cursor =
          hoveredFrag !== null || overRift ? "pointer" : "default";
        this.callbacks.onFragmentHoverChange?.(hoveredFrag);
      }
      return;
    }

    if (this.phase !== "idle") return;

    this.raycaster.setFromCamera(this.rawPointer, this.camera);
    const hitPoint = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.bustPlane, hitPoint)) {
      if (!this.hasInitialCursorPos) {
        this.prevCursorWorld3D.copy(hitPoint);
        this.hasInitialCursorPos = true;
      }
      this.cursorWorld3D.copy(hitPoint);
    }

    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    const hitPortalId = hits.length > 0 ? (hits[0].object.userData.portalId as string) : null;

    if (hitPortalId && hits[0].uv) {
      const targetPortal = this.portals.find((p) => p.config.id === hitPortalId);
      if (targetPortal) {
        targetPortal.uniforms.uLocalPointer.value.copy(hits[0].uv);
      }
    }

    if (hitPortalId !== this.hoveredPortalId) {
      this.updateHoveredPortal(hitPortalId);
    }
  };

  private handlePointerLeave = () => {
    this.pointerInViewport = false;
    this.targetEdgeProximity = 0;
    if (this.hoveredPortalId !== null && this.phase === "idle") {
      this.updateHoveredPortal(null);
    }
    if (this.hoveredFragmentId !== null && this.phase === "rift") {
      this.hoveredFragmentId = null;
      this.renderer.domElement.style.cursor = "default";
      this.callbacks.onFragmentHoverChange?.(null);
    }
  };

  private handleClick = (e: MouseEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    if (this.phase === "rift") {
      const pointer = new THREE.Vector2(nx, ny);
      const clickedFrag = this.pickFragmentAtPointer(pointer);
      if (clickedFrag !== null) {
        this.callbacks.onFragmentClick?.(clickedFrag);
        return;
      }

      // Clicking inside the central Rift Portal enters the 3D museum!
      this.raycaster.setFromCamera(pointer, this.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.riftPlane, hit)) {
        const lx = ((hit.x - this.riftPortal.mesh.position.x) / 5.9) * 2.08;
        const ly = ((hit.y - this.riftPortal.mesh.position.y) / 5.5) * 1.94;
        const ellipseRadius = Math.hypot(lx / 0.34, ly / 0.62);
        if (ellipseRadius <= 1.05) {
          this.callbacks.onRiftPortalClick?.();
        }
      }
      return;
    }

    if (this.phase !== "idle") return;

    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    const hitPortalId =
      hits.length > 0
        ? (hits[0].object.userData.portalId as string)
        : this.hoveredPortalId;

    if (hitPortalId) {
      this.enterPortal(hitPortalId);
    }
  };

  private updateHoveredPortal(nextId: string | null) {
    const prevId = this.hoveredPortalId;
    this.hoveredPortalId = nextId;
    this.renderer.domElement.style.cursor = nextId ? "pointer" : "default";
    this.callbacks.onPortalHoverChange?.(nextId);

    if (prevId) {
      const prev = this.portals.find((p) => p.config.id === prevId);
      if (prev) {
        prev.state.isHovered = false;
        gsap.to(prev.uniforms.uHover, { value: 0, duration: 0.45, ease: "power2.out" });
        gsap.to(prev.state, {
          hoverScale: 1.0,
          hoverZ: 0.0,
          duration: 0.55,
          ease: "power3.out",
        });
      }
    }

    if (nextId) {
      const next = this.portals.find((p) => p.config.id === nextId);
      if (next) {
        next.state.isHovered = true;
        gsap.to(next.uniforms.uHover, { value: 1, duration: 0.35, ease: "power2.out" });
        gsap.to(next.state, {
          hoverScale: 1.055,
          hoverZ: 0.38,
          duration: 0.48,
          ease: "power3.out",
        });
      }
    }
  }

  private animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.033);
    const elapsed = this.clock.getElapsedTime();
    const isIdle = this.phase === "idle";
    const isRift = this.phase === "rift";
    const reduced = prefersReducedMotion();

    const targetPtrX =
      (isIdle || isRift) && this.pointerInViewport
        ? this.rawPointer.x
        : Math.sin(elapsed * 0.25) * 0.05;
    const targetPtrY =
      (isIdle || isRift) && this.pointerInViewport
        ? this.rawPointer.y
        : Math.cos(elapsed * 0.21) * 0.03;
    this.smoothPointer.x += (targetPtrX - this.smoothPointer.x) * 0.06;
    this.smoothPointer.y += (targetPtrY - this.smoothPointer.y) * 0.06;

    const camParallaxX = isIdle ? 0.22 : isRift ? (reduced ? 0 : 0.14) : 0.02;
    const camParallaxY = isIdle ? 0.14 : isRift ? (reduced ? 0 : 0.09) : 0.015;
    const desiredCamX = this.smoothPointer.x * camParallaxX + this.camTransitionOffset.x;
    const desiredCamY = this.smoothPointer.y * camParallaxY + this.camTransitionOffset.y;
    const camLerp = isIdle || isRift ? 0.06 : 0.22;
    this.camera.position.x += (desiredCamX - this.camera.position.x) * camLerp;
    this.camera.position.y += (desiredCamY - this.camera.position.y) * camLerp;
    this.camera.position.z = this.baseCameraZ + this.camTransitionOffset.z;
    this.camera.lookAt(
      this.camTransitionLook.x,
      isIdle ? -0.05 : this.camTransitionLook.y,
      this.camTransitionLook.z
    );

    // 1. Unified Morphing Cosmic Backdrop
    this.backdrop.uniforms.uTime.value = elapsed;
    this.backdrop.uniforms.uPointer.value.copy(this.smoothPointer);

    // 2. Central Sphere, Ambient Dust & Vortex Particles
    const stageActive =
      this.sceneReveal.value > 0.002 || this.centralSphere.uniforms.uOpacity.value > 0.002;
    this.centralSphere.mesh.visible = this.centralSphere.uniforms.uOpacity.value > 0.002;
    if (this.centralSphere.mesh.visible) {
      this.centralSphere.uniforms.uTime.value = elapsed;
      this.centralSphere.uniforms.uPointer.value.copy(this.smoothPointer);
      this.centralSphere.mesh.position.x = -this.smoothPointer.x * 0.14;
      this.centralSphere.mesh.position.y =
        0.20 - this.smoothPointer.y * 0.10 + Math.sin(elapsed * 0.55) * 0.04;
    }

    this.ambientDust.points.visible = this.ambientDust.uniforms.uOpacity.value > 0.002;
    if (this.ambientDust.points.visible) {
      this.ambientDust.uniforms.uTime.value = elapsed;
      this.ambientDust.uniforms.uPointer.value.copy(this.smoothPointer);
    }

    this.transitionVortex.points.visible = this.transitionVortex.uniforms.uStrength.value > 0.002;
    if (this.transitionVortex.points.visible) {
      this.transitionVortex.uniforms.uTime.value = elapsed;
    }

    // 3. GPU Particle Humanoid Simulation (only runs when visible -> saves GPU during Rift View)
    this.humanoid.points.visible = this.sceneReveal.value > 0.002;
    if (stageActive && this.humanoid.points.visible) {
      const targetActive =
        isIdle && this.pointerInViewport && !this.hoveredPortalId
          ? 1.0
          : isIdle && this.pointerInViewport
            ? 0.55
            : 0.0;
      this.pointerActiveStrength += (targetActive - this.pointerActiveStrength) * 0.14;

      if (this.hasInitialCursorPos && delta > 0.0001) {
        const instantVel = this.cursorWorld3D
          .clone()
          .sub(this.prevCursorWorld3D)
          .divideScalar(delta);
        this.cursorVel3D.lerp(instantVel, 0.35);
        this.prevCursorWorld3D.copy(this.cursorWorld3D);
      } else {
        this.cursorVel3D.multiplyScalar(0.85);
      }

      const targetHeadYaw =
        isIdle && this.pointerInViewport
          ? THREE.MathUtils.clamp(this.rawPointer.x * 0.46, -0.44, 0.48)
          : Math.sin(elapsed * 0.32) * 0.04;
      const targetHeadPitch =
        isIdle && this.pointerInViewport
          ? THREE.MathUtils.clamp(-this.rawPointer.y * 0.22, -0.19, 0.19)
          : Math.cos(elapsed * 0.26) * 0.025;
      const headLerp = 1 - Math.pow(1 - 0.085, delta * 60);
      this.headYaw += (targetHeadYaw - this.headYaw) * headLerp;
      this.headPitch += (targetHeadPitch - this.headPitch) * headLerp;

      this.humanoid.update(
        this.renderer,
        elapsed,
        delta,
        this.cursorWorld3D,
        this.cursorVel3D,
        this.pointerActiveStrength,
        this.sceneReveal.value,
        this.headYaw,
        this.headPitch
      );
    }

    // 4. Independent Glass Portals (one per backend World)
    for (const portal of this.portals) {
      const isVisiblePortal = portal.uniforms.uReveal.value > 0.002;
      portal.mesh.visible = isVisiblePortal;
      if (!isVisiblePortal && !isIdle) continue;

      const cfg = portal.config;
      const st = portal.state;
      const isActiveFlashPortal =
        this.phase !== "idle" &&
        this.transitionMode === "flash-rift" &&
        cfg.id === this.activePortalId;

      if (!isActiveFlashPortal) {
        const floatY = Math.sin(elapsed * cfg.floatSpeed + cfg.floatPhase) * cfg.floatAmp;
        const floatX =
          Math.cos(elapsed * cfg.floatSpeed * 0.72 + cfg.floatPhase) * (cfg.floatAmp * 0.45);
        const floatTilt = Math.sin(elapsed * cfg.floatSpeed * 0.65 + cfg.floatPhase) * 0.015;

        const ptrInfluence = isIdle && this.pointerInViewport ? 1 : 0.15;
        const targetX =
          cfg.basePosition[0] * this.layoutScaleX +
          floatX -
          this.rawPointer.x * cfg.parallaxAmp[0] * ptrInfluence;
        const targetY =
          cfg.basePosition[1] * this.layoutScaleY +
          floatY -
          this.rawPointer.y * cfg.parallaxAmp[1] * ptrInfluence;
        const targetZ = cfg.basePosition[2] + st.hoverZ;

        const targetRotX =
          cfg.baseRotation[0] + floatTilt + this.rawPointer.y * cfg.tiltAmp[0] * ptrInfluence;
        const targetRotY =
          cfg.baseRotation[1] - this.rawPointer.x * cfg.tiltAmp[1] * ptrInfluence;
        const targetRotZ = cfg.baseRotation[2] + floatTilt * 0.6;

        const lerpAlpha = 1 - Math.pow(1 - cfg.damping, delta * 60);
        st.currentPos.x += (targetX - st.currentPos.x) * lerpAlpha;
        st.currentPos.y += (targetY - st.currentPos.y) * lerpAlpha;
        st.currentPos.z += (targetZ - st.currentPos.z) * lerpAlpha;

        st.currentRot.x += (targetRotX - st.currentRot.x) * lerpAlpha;
        st.currentRot.y += (targetRotY - st.currentRot.y) * lerpAlpha;
        st.currentRot.z += (targetRotZ - st.currentRot.z) * lerpAlpha;
      }

      portal.mesh.position.set(
        st.currentPos.x + st.transitionOffset.x,
        st.currentPos.y + st.transitionOffset.y,
        st.currentPos.z + st.transitionOffset.z
      );
      portal.mesh.rotation.copy(st.currentRot);
      const basePortalScale =
        cfg.scale * this.portalScaleMult * st.hoverScale * st.transitionScale;
      portal.mesh.scale.set(basePortalScale, basePortalScale * st.transitionScaleY, 1);

      portal.uniforms.uTime.value = elapsed;
      portal.uniforms.uInternalParallax.value.set(
        (st.currentRot.y - cfg.baseRotation[1]) * 3.5,
        -(st.currentRot.x - cfg.baseRotation[0]) * 3.5
      );
    }

    // 5. In-Scene Dimensional Rift Portal, Sparks & Same-World Lateral Fragments
    const riftActive =
      this.riftPortal.mesh.visible && this.riftPortal.uniforms.uReveal.value > 0.002;
    if (riftActive) {
      const edgeLerp = 1 - Math.pow(1 - 0.085, delta * 60);
      if (!isRift || !this.pointerInViewport || reduced) {
        this.targetEdgeCursor.set(
          reduced ? 0 : Math.sin(elapsed * 0.45) * 0.22,
          reduced ? 0 : Math.cos(elapsed * 0.38) * 0.32
        );
        if (!isRift || !this.pointerInViewport) this.targetEdgeProximity = 0;
      }
      this.smoothEdgeCursor.lerp(this.targetEdgeCursor, edgeLerp);
      this.smoothEdgeProximity += (this.targetEdgeProximity - this.smoothEdgeProximity) * edgeLerp;

      const targetScale = reduced || !isRift ? 1.0 : 1.0 + this.smoothEdgeProximity * 0.058;
      this.smoothRiftScale += (targetScale - this.smoothRiftScale) * edgeLerp;

      const riftParallaxWeight = isRift && !reduced ? 1.0 : 0.0;
      this.riftPortal.uniforms.uTime.value = elapsed;
      this.riftPortal.uniforms.uPointer.value.copy(this.smoothPointer);
      this.riftPortal.uniforms.uEdgeCursor.value.copy(this.smoothEdgeCursor);
      this.riftPortal.uniforms.uEdgeProximity.value =
        reduced || !isRift ? 0 : this.smoothEdgeProximity;
      this.riftPortal.uniforms.uRiftScale.value = this.smoothRiftScale;
      this.riftPortal.mesh.scale.setScalar(this.riftBaseScale.value);
      this.riftPortal.mesh.position.set(
        this.riftPos.x +
          riftParallaxWeight *
            (-this.smoothPointer.x * 0.07 +
              this.smoothEdgeCursor.x * 0.06 * this.smoothEdgeProximity),
        this.riftPos.y +
          riftParallaxWeight *
            (-this.smoothPointer.y * 0.05 +
              this.smoothEdgeCursor.y * 0.05 * this.smoothEdgeProximity +
              Math.sin(elapsed * 0.6) * 0.025),
        this.riftPos.z
      );
    }

    if (this.riftSparks.points.visible && this.riftSparks.uniforms.uReveal.value > 0.002) {
      this.riftSparks.uniforms.uTime.value = elapsed;
      this.riftSparks.uniforms.uPointer.value.copy(this.smoothPointer);
      this.riftSparks.uniforms.uEdgeCursor.value.copy(this.smoothEdgeCursor);
      this.riftSparks.uniforms.uEdgeProximity.value =
        reduced || !isRift ? 0 : this.smoothEdgeProximity;
      this.riftSparks.uniforms.uRiftScale.value = this.smoothRiftScale;
      this.riftSparks.points.position.set(this.riftPos.x, this.riftPos.y + 0.02, 0);
    }

    for (const { fragmentId, slot } of this.fragmentSlots) {
      if (!slot.mesh.visible || slot.uniforms.uReveal.value <= 0.002) continue;
      const floatY = reduced ? 0 : Math.sin(elapsed * 0.65 + slot.slotIndex * 2.1) * 0.08;
      const floatX = reduced ? 0 : Math.cos(elapsed * 0.48 + slot.slotIndex * 1.7) * 0.04;

      const spread = this.fragmentSpread.value;
      const targetX =
        slot.basePos.x * this.layoutScaleX * spread +
        floatX -
        (reduced || !isRift ? 0 : this.rawPointer.x * slot.parallaxAmp[0]);
      const targetY =
        slot.basePos.y * spread +
        floatY -
        (reduced || !isRift ? 0 : this.rawPointer.y * slot.parallaxAmp[1]);

      const lerpAlpha = 1 - Math.pow(1 - slot.damping, delta * 60);
      slot.currentPos.x += (targetX - slot.currentPos.x) * lerpAlpha;
      slot.currentPos.y += (targetY - slot.currentPos.y) * lerpAlpha;

      const isHovered = isRift && fragmentId === this.hoveredFragmentId;
      const targetSlotScale = isHovered ? 1.06 : 1.0;
      const curScale = slot.mesh.scale.x + (targetSlotScale - slot.mesh.scale.x) * 0.12;
      slot.mesh.scale.setScalar(curScale);

      slot.mesh.position.set(slot.currentPos.x, slot.currentPos.y, slot.basePos.z);
      slot.uniforms.uTime.value = elapsed;
    }

    this.composer.render();

    if (!this.readyEmitted) {
      this.renderedFrames++;
      this.emitProgress();
      if (this.renderedFrames >= 2) {
        this.checkAndEmitReady();
      }
    }
  };

  public dispose() {
    this.disposed = true;
    if (this.readyFallbackTimer !== null) {
      window.clearTimeout(this.readyFallbackTimer);
      this.readyFallbackTimer = null;
    }
    this.clearSafetyTimer();
    this.killAllTransitionTweens();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
    }
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerleave", this.handlePointerLeave);
    this.renderer.domElement.removeEventListener("click", this.handleClick);

    this.backdrop.geometry.dispose();
    this.backdrop.material.dispose();
    this.centralSphere.geometry.dispose();
    this.centralSphere.material.dispose();
    this.ambientDust.geometry.dispose();
    this.ambientDust.material.dispose();
    this.transitionVortex.geometry.dispose();
    this.transitionVortex.material.dispose();
    this.riftPortal.geometry.dispose();
    this.riftPortal.material.dispose();
    this.riftSparks.geometry.dispose();
    this.riftSparks.material.dispose();
    this.clearFragmentSlots();
    this.humanoid.dispose();
    this.portals.forEach((p) => p.dispose());
    this.fragmentTextures.forEach((t) => t.dispose());
    this.fragmentTextures.clear();
    this.fallbackTexture.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
