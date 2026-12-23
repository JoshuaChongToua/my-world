import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createCosmicBackdrop } from "./shaders/cosmicBackdrop";
import { createCentralSphere } from "./shaders/centralSphere";
import { createAmbientDust } from "./shaders/ambientDust";
import { createParticleHumanoid, ParticleHumanoidSystem } from "./shaders/particleHumanoid";
import { createPortalInstance, PORTAL_CONFIGS, PortalInstance } from "./shaders/portalFrame";

export interface SceneCallbacks {
  onProgress?: (progress: number) => void;
  onReady?: () => void;
  onPortalHoverChange?: (portalId: string | null) => void;
  onDiveStart?: (portalId: string) => void;
  onDiveComplete?: (portalId: string) => void;
  onEmergeComplete?: () => void;
}

type TransitionMode = "idle" | "diving" | "in-world" | "emerging";

export class MyWorldScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private backdrop: ReturnType<typeof createCosmicBackdrop>;
  private centralSphere: ReturnType<typeof createCentralSphere>;
  private ambientDust: ReturnType<typeof createAmbientDust>;
  private humanoid: ParticleHumanoidSystem;
  private portals: PortalInstance[] = [];
  private hitMeshes: THREE.Object3D[] = [];

  private callbacks: SceneCallbacks;
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private disposed = false;
  private paused = false;

  // Responsive layout metrics
  private baseCameraZ = 7.75;
  private layoutScaleX = 1.0;
  private layoutScaleY = 1.0;
  private portalScaleMult = 1.0;

  // Pointer & 3D cursor interaction state
  private rawPointer = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private pointerInViewport = false;
  private pointerActiveStrength = 0;

  private raycaster = new THREE.Raycaster();
  private bustPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.36);
  private cursorWorld3D = new THREE.Vector3(99, 99, 0);
  private prevCursorWorld3D = new THREE.Vector3(99, 99, 0);
  private cursorVel3D = new THREE.Vector3();
  private hasInitialCursorPos = false;

  private hoveredPortalId: string | null = null;
  private sceneReveal = { value: 0 };
  private headYaw = 0;
  private headPitch = 0;

  // Real WebGL + texture readiness tracking for preloader synchronization
  private texturesLoaded = false;
  private textureProgress = 0;
  private renderedFrames = 0;
  private readyEmitted = false;
  private readyFallbackTimer: number | null = null;

  // Dive / Immersion transition lifecycle + anti-freeze safety timers
  private transitionMode: TransitionMode = "idle";
  private activePortalId: string | null = null;
  private diveTimeline: gsap.core.Timeline | null = null;
  private transitionToken = 0;
  private safetyTimer: number | null = null;
  private diveCamera = {
    x: 0,
    y: 0,
    zOffset: 0,
    fov: 42,
    sphereScale: 1,
    sphereZ: -2.2,
    dustPushZ: 0,
  };

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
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

    // Layer 0: Deep Cosmic Void, Volumetric Nebula & Orbital Rings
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

    // Layer 3: Four Independent Interactive Glass Portals with LoadingManager tracking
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
    for (const cfg of PORTAL_CONFIGS) {
      const portal = createPortalInstance(cfg, loader);
      this.portals.push(portal);
      this.hitMeshes.push(portal.hitMesh);
      this.scene.add(portal.mesh);
    }

    // Fallback ceiling if a texture stalls so onReady never deadlocks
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
      0.34,
      0.42,
      0.84
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.handleResize();
    this.runEntranceChoreography();
    this.bindEvents();
    this.clock.start();
    this.animate();
  }

  private emitProgress(explicitFloor?: number) {
    if (this.disposed) return;
    const frameFrac = Math.min(1, this.renderedFrames / 2);
    // Weighted real progress: 32% scene+GPU particles, 56% portal textures, 12% first 2 WebGL frames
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
    this.diveTimeline?.kill();
    this.diveTimeline = null;
    gsap.killTweensOf(this.diveCamera);
    gsap.killTweensOf(this.centralSphere.uniforms.uOpacity);
    gsap.killTweensOf(this.sceneReveal);
    for (const p of this.portals) {
      gsap.killTweensOf(p.uniforms.uHover);
      gsap.killTweensOf(p.uniforms.uDiveProgress);
      gsap.killTweensOf(p.uniforms.uReveal);
      gsap.killTweensOf(p.state);
      gsap.killTweensOf(p.state.currentPos);
      gsap.killTweensOf(p.state.currentRot);
      gsap.killTweensOf(p.state.diveOffset);
    }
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
    if (this.transitionMode !== "idle") return;
    gsap.fromTo(
      this.centralSphere.uniforms.uPulse,
      { value: 0.95 },
      { value: 0, duration: 1.2, ease: "power2.out" }
    );
  }

  public setPaused(paused: boolean) {
    // Never allow pausing while actively diving or emerging
    if (paused && (this.transitionMode === "diving" || this.transitionMode === "emerging")) {
      return;
    }
    this.paused = paused;
    if (!paused && !this.disposed) {
      this.clock.getDelta();
    }
  }

  /**
   * Cinematic immersion plunge with guaranteed completion lifecycle:
   * cleans up any competing tweens, protects against double-click, and installs
   * an anti-freeze timeout so the Rift View is guaranteed to open cleanly.
   */
  public diveIntoPortal(portalId: string) {
    if (this.disposed) return;
    if (this.transitionMode === "diving" || this.transitionMode === "in-world") return;

    const targetPortal = this.portals.find((p) => p.config.id === portalId);
    if (!targetPortal) return;

    this.clearSafetyTimer();
    this.killAllTransitionTweens();

    const token = ++this.transitionToken;
    this.paused = false;
    this.clock.getDelta();
    this.transitionMode = "diving";
    this.activePortalId = portalId;
    this.hoveredPortalId = null;
    this.renderer.domElement.style.cursor = "default";
    this.callbacks.onPortalHoverChange?.(null);
    this.callbacks.onDiveStart?.(portalId);

    // Put clicked portal cleanly on top of all other WebGL layers during immersion
    this.portals.forEach((p) => {
      p.mesh.renderOrder = p.config.id === portalId ? 10 : 4;
      p.state.isHovered = false;
    });

    const finalizeDive = () => {
      if (this.disposed || token !== this.transitionToken || this.transitionMode !== "diving") {
        return;
      }
      this.clearSafetyTimer();
      this.transitionMode = "in-world";
      this.callbacks.onDiveComplete?.(portalId);
    };

    // Anti-freeze ceiling: guarantees transition never stays stuck on zoomed frame
    this.safetyTimer = window.setTimeout(finalizeDive, 1180);

    const tl = gsap.timeline({
      onComplete: finalizeDive,
    });
    this.diveTimeline = tl;

    // 1. Clicked portal centers, flattens, stays 100% crisp (zero pink/blue click halo), and rushes forward
    tl.to(
      targetPortal.uniforms.uHover,
      { value: 0, duration: 0.22, ease: "power2.out" },
      0
    );
    tl.to(
      targetPortal.uniforms.uDiveProgress,
      { value: 1, duration: 0.88, ease: "power3.in" },
      0.03
    );
    tl.to(
      targetPortal.state.currentPos,
      { x: 0, y: 0, z: 4.45, duration: 0.90, ease: "power3.in" },
      0
    );
    tl.to(
      targetPortal.state.currentRot,
      { x: 0, y: 0, z: 0, duration: 0.56, ease: "power2.inOut" },
      0
    );
    tl.to(
      targetPortal.state,
      { diveScale: 3.15, hoverScale: 1.0, hoverZ: 0, duration: 0.92, ease: "expo.in" },
      0.02
    );
    tl.to(
      targetPortal.uniforms.uReveal,
      { value: 1, duration: 0.2, ease: "power1.out" },
      0
    );

    // 2. Camera accelerates forward + widens FOV for visceral tunnel immersion
    tl.to(
      this.diveCamera,
      {
        zOffset: -2.35,
        fov: 64,
        sphereScale: 1.55,
        sphereZ: -3.6,
        dustPushZ: 4.2,
        duration: 0.92,
        ease: "expo.in",
      },
      0
    );

    // 3. Other 3 portals fan outward & rush past the camera in reverse parallax
    for (const p of this.portals) {
      if (p.config.id === portalId) continue;
      const pushX = Math.sign(p.config.basePosition[0]) * 3.8;
      const pushY = Math.sign(p.config.basePosition[1]) * 2.4;
      tl.to(
        p.state.diveOffset,
        { x: pushX, y: pushY, z: 4.2, duration: 0.68, ease: "power3.in" },
        0
      );
      tl.to(
        p.uniforms.uReveal,
        { value: 0, duration: 0.44, ease: "power2.in" },
        0.04
      );
    }

    // 4. Central sphere & particle humanoid recede gracefully into deep space
    tl.to(
      this.centralSphere.uniforms.uOpacity,
      { value: 0, duration: 0.48, ease: "power2.in" },
      0
    );
    tl.to(
      this.sceneReveal,
      { value: 0, duration: 0.52, ease: "power2.in" },
      0
    );
  }

  /**
   * Smooth reverse pull-out transition from Rift View back to the 4-portal cosmic stage,
   * with full cleanup and anti-freeze guarantee.
   */
  public emergeFromPortal(portalId?: string) {
    if (this.disposed) return;

    const targetId = portalId ?? this.activePortalId ?? PORTAL_CONFIGS[0].id;
    const targetPortal = this.portals.find((p) => p.config.id === targetId);

    this.clearSafetyTimer();
    this.killAllTransitionTweens();

    const token = ++this.transitionToken;
    this.paused = false;
    this.clock.getDelta();
    this.transitionMode = "emerging";
    this.hoveredPortalId = null;
    this.renderer.domElement.style.cursor = "default";

    // Align emerge start cleanly even if user switched worlds inside the Menu
    this.portals.forEach((p) => {
      if (p.config.id === targetId) {
        p.mesh.renderOrder = 10;
        p.uniforms.uDiveProgress.value = 1;
        p.uniforms.uReveal.value = 1;
        p.uniforms.uHover.value = 0;
        p.state.diveOffset.set(0, 0, 0);
        p.state.diveScale = 3.15;
        p.state.hoverScale = 1.0;
        p.state.hoverZ = 0;
        p.state.currentPos.set(0, 0, 4.45);
        p.state.currentRot.set(0, 0, 0);
      } else {
        p.mesh.renderOrder = 4;
        p.uniforms.uDiveProgress.value = 0;
        p.uniforms.uReveal.value = 0;
        p.uniforms.uHover.value = 0;
        p.state.diveScale = 1.0;
        p.state.hoverScale = 1.0;
        p.state.hoverZ = 0;
        p.state.currentPos.set(
          p.config.basePosition[0] * this.layoutScaleX,
          p.config.basePosition[1] * this.layoutScaleY,
          p.config.basePosition[2]
        );
        p.state.currentRot.set(...p.config.baseRotation);
        p.state.diveOffset.set(
          Math.sign(p.config.basePosition[0]) * 3.8,
          Math.sign(p.config.basePosition[1]) * 2.4,
          4.2
        );
      }
    });
    this.activePortalId = targetId;

    const finalizeEmerge = () => {
      if (this.disposed || token !== this.transitionToken || this.transitionMode !== "emerging") {
        return;
      }
      this.clearSafetyTimer();
      this.transitionMode = "idle";
      this.activePortalId = null;
      this.hoveredPortalId = null;
      this.diveCamera.zOffset = 0;
      this.diveCamera.fov = 42;
      this.diveCamera.sphereScale = 1;
      this.diveCamera.sphereZ = -2.2;
      this.diveCamera.dustPushZ = 0;
      this.centralSphere.uniforms.uOpacity.value = 1;
      this.sceneReveal.value = 1;
      this.portals.forEach((p) => {
        p.mesh.renderOrder = 4;
        p.state.diveOffset.set(0, 0, 0);
        p.state.diveScale = 1.0;
        p.uniforms.uDiveProgress.value = 0;
        p.uniforms.uReveal.value = 1;
      });
      this.callbacks.onEmergeComplete?.();
    };

    this.safetyTimer = window.setTimeout(finalizeEmerge, 1250);

    const tl = gsap.timeline({
      onComplete: finalizeEmerge,
    });
    this.diveTimeline = tl;

    tl.to(
      this.diveCamera,
      {
        zOffset: 0,
        fov: 42,
        sphereScale: 1,
        sphereZ: -2.2,
        dustPushZ: 0,
        duration: 0.88,
        ease: "power3.out",
      },
      0
    );

    if (targetPortal) {
      const cfg = targetPortal.config;
      tl.to(
        targetPortal.uniforms.uDiveProgress,
        { value: 0, duration: 0.68, ease: "power2.out" },
        0
      );
      tl.to(
        targetPortal.state.currentPos,
        {
          x: cfg.basePosition[0] * this.layoutScaleX,
          y: cfg.basePosition[1] * this.layoutScaleY,
          z: cfg.basePosition[2],
          duration: 0.88,
          ease: "power3.out",
        },
        0
      );
      tl.to(
        targetPortal.state.currentRot,
        {
          x: cfg.baseRotation[0],
          y: cfg.baseRotation[1],
          z: cfg.baseRotation[2],
          duration: 0.88,
          ease: "power3.out",
        },
        0
      );
      tl.to(
        targetPortal.state,
        { diveScale: 1.0, hoverScale: 1.0, hoverZ: 0, duration: 0.88, ease: "power3.out" },
        0
      );
    }

    for (const p of this.portals) {
      if (p.config.id === targetId) continue;
      tl.to(
        p.state.diveOffset,
        { x: 0, y: 0, z: 0, duration: 0.90, ease: "power3.out" },
        0.08
      );
      tl.to(
        p.uniforms.uReveal,
        { value: 1, duration: 0.62, ease: "power2.out" },
        0.14
      );
    }

    tl.to(
      this.centralSphere.uniforms.uOpacity,
      { value: 1, duration: 0.75, ease: "power2.out" },
      0.10
    );
    tl.to(
      this.sceneReveal,
      { value: 1, duration: 0.82, ease: "power3.out" },
      0.10
    );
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

    if (aspect < 0.92) {
      this.baseCameraZ = 11.8;
      this.layoutScaleX = Math.max(0.48, aspect * 0.66);
      this.layoutScaleY = 1.24;
      this.portalScaleMult = 0.60;
    } else if (aspect < 1.52) {
      const t = (aspect - 0.92) / (1.52 - 0.92);
      this.baseCameraZ = THREE.MathUtils.lerp(10.1, 8.1, t);
      this.layoutScaleX = THREE.MathUtils.lerp(0.70, 0.94, t);
      this.layoutScaleY = THREE.MathUtils.lerp(1.06, 1.0, t);
      this.portalScaleMult = THREE.MathUtils.lerp(0.72, 0.95, t);
    } else {
      this.baseCameraZ = 7.75;
      this.layoutScaleX = Math.min(1.06, aspect / 1.72);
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

    const distToBackdrop = this.baseCameraZ - this.backdrop.mesh.position.z;
    const vFovRad = THREE.MathUtils.degToRad(42);
    const frustumH = 2 * Math.tan(vFovRad / 2) * distToBackdrop;
    const frustumW = frustumH * aspect;
    this.backdrop.mesh.scale.set(frustumW / 28 + 0.35, frustumH / 18 + 0.35, 1);
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.paused || this.transitionMode !== "idle") return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    this.rawPointer.set(nx, ny);
    this.pointerInViewport = true;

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
    if (this.hoveredPortalId !== null && this.transitionMode === "idle") {
      this.updateHoveredPortal(null);
    }
  };

  private handleClick = (e: MouseEvent) => {
    if (this.paused || this.transitionMode !== "idle") return;

    // Fresh raycast directly at click coordinates so rapid clicks / touch taps always hit accurately
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    const hitPortalId =
      hits.length > 0
        ? (hits[0].object.userData.portalId as string)
        : this.hoveredPortalId;

    if (hitPortalId) {
      this.diveIntoPortal(hitPortalId);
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
    if (this.paused) return;

    const delta = Math.min(this.clock.getDelta(), 0.033);
    const elapsed = this.clock.getElapsedTime();
    const isIdle = this.transitionMode === "idle";

    const targetPtrX = isIdle && this.pointerInViewport ? this.rawPointer.x : Math.sin(elapsed * 0.25) * 0.05;
    const targetPtrY = isIdle && this.pointerInViewport ? this.rawPointer.y : Math.cos(elapsed * 0.21) * 0.03;
    this.smoothPointer.x += (targetPtrX - this.smoothPointer.x) * 0.06;
    this.smoothPointer.y += (targetPtrY - this.smoothPointer.y) * 0.06;

    const camParallaxScale = isIdle ? 1.0 : 0.12;
    this.camera.position.x += (this.smoothPointer.x * 0.22 * camParallaxScale - this.camera.position.x) * 0.06;
    this.camera.position.y += (this.smoothPointer.y * 0.14 * camParallaxScale - this.camera.position.y) * 0.06;
    this.camera.position.z = this.baseCameraZ + this.diveCamera.zOffset;
    if (Math.abs(this.camera.fov - this.diveCamera.fov) > 0.01) {
      this.camera.fov = this.diveCamera.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(0, isIdle ? -0.05 : 0, 0);

    // 1. Update Cosmic Backdrop & Central Sphere
    this.backdrop.uniforms.uTime.value = elapsed;
    this.backdrop.uniforms.uPointer.value.copy(this.smoothPointer);

    this.centralSphere.uniforms.uTime.value = elapsed;
    this.centralSphere.uniforms.uPointer.value.copy(this.smoothPointer);
    this.centralSphere.mesh.position.x = -this.smoothPointer.x * 0.14;
    this.centralSphere.mesh.position.y = 0.20 - this.smoothPointer.y * 0.10 + Math.sin(elapsed * 0.55) * 0.04;
    this.centralSphere.mesh.position.z = this.diveCamera.sphereZ;
    this.centralSphere.mesh.scale.setScalar(this.diveCamera.sphereScale);

    // 2. Update Ambient Depth-of-Field Dust
    this.ambientDust.uniforms.uTime.value = elapsed;
    this.ambientDust.uniforms.uPointer.value.copy(this.smoothPointer);
    this.ambientDust.points.position.z = this.diveCamera.dustPushZ;

    // 3. Update GPU Particle Humanoid Simulation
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

    // 4. Update Each Independent Glass Portal
    for (const portal of this.portals) {
      const cfg = portal.config;
      const st = portal.state;
      const isActiveDivePortal =
        this.transitionMode !== "idle" && cfg.id === this.activePortalId;

      if (!isActiveDivePortal) {
        const floatY = Math.sin(elapsed * cfg.floatSpeed + cfg.floatPhase) * cfg.floatAmp;
        const floatX = Math.cos(elapsed * cfg.floatSpeed * 0.72 + cfg.floatPhase) * (cfg.floatAmp * 0.45);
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
        st.currentPos.x + st.diveOffset.x,
        st.currentPos.y + st.diveOffset.y,
        st.currentPos.z + st.diveOffset.z
      );
      portal.mesh.rotation.copy(st.currentRot);
      portal.mesh.scale.setScalar(cfg.scale * this.portalScaleMult * st.hoverScale * st.diveScale);

      portal.uniforms.uTime.value = elapsed;
      portal.uniforms.uInternalParallax.value.set(
        (st.currentRot.y - cfg.baseRotation[1]) * 3.5,
        -(st.currentRot.x - cfg.baseRotation[0]) * 3.5
      );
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
    this.humanoid.dispose();
    this.portals.forEach((p) => p.dispose());
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
