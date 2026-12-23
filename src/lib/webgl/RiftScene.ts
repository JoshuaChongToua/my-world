import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { getWorldById, WORLDS } from "../worlds";
import {
  createRiftBackdrop,
  createRiftPortal,
  createRiftSparks,
  createWorldFragmentSlot,
  WorldFragmentSlot,
} from "./shaders/riftPortal";

// Asymmetric floating same-world fragment placements around the central dimensional rift:
// [0] Left-middle, [1] Right-middle (larger), [2] Bottom-left
const FRAGMENT_SLOT_SPECS: {
  pos: [number, number, number];
  size: [number, number];
  parallax: [number, number];
  damping: number;
  seed: number;
}[] = [
  {
    pos: [-4.15, 0.28, -1.6],
    size: [3.75, 2.38],
    parallax: [0.32, 0.22],
    damping: 0.055,
    seed: 1.4,
  },
  {
    pos: [4.25, 0.22, -1.35],
    size: [4.45, 2.82],
    parallax: [0.40, 0.26],
    damping: 0.062,
    seed: 5.2,
  },
  {
    pos: [-3.75, -1.95, -2.0],
    size: [3.25, 2.08],
    parallax: [0.24, 0.18],
    damping: 0.044,
    seed: 3.1,
  },
];

export class RiftScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private textures = new Map<string, THREE.Texture>();
  private backdrop: ReturnType<typeof createRiftBackdrop>;
  private riftPortal: ReturnType<typeof createRiftPortal>;
  private sparks: ReturnType<typeof createRiftSparks>;
  private fragmentSlots: WorldFragmentSlot[] = [];

  private currentWorldId: string;
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private disposed = false;

  // Pointer & smooth rift-border tracking state
  private rawPointer = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private pointerInViewport = false;
  private raycaster = new THREE.Raycaster();
  private riftPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.45);
  private targetEdgeCursor = new THREE.Vector2(0, 0);
  private smoothEdgeCursor = new THREE.Vector2(0, 0);
  private targetEdgeProximity = 0;
  private smoothEdgeProximity = 0;
  private smoothRiftScale = 1.0;

  private layoutScaleX = 1.0;

  constructor(container: HTMLElement, initialWorldId: string) {
    this.container = container;
    this.currentWorldId = initialWorldId;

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
    this.camera.position.set(0, 0, 7.6);

    // Preload all 4 world textures
    const loader = new THREE.TextureLoader();
    for (const w of WORLDS) {
      const tex = loader.load(w.imageUrl);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 4;
      this.textures.set(w.id, tex);
    }

    const activeWorld = getWorldById(initialWorldId);
    const activeTex = this.textures.get(activeWorld.id) ?? this.textures.values().next().value!;

    // Layer 0: Obsidian Void + Sweeping Galaxy Dust Ribbons
    this.backdrop = createRiftBackdrop();
    this.backdrop.uniforms.uResolution.value.set(width, height);
    this.scene.add(this.backdrop.mesh);

    // Layer 1: 3 Floating Same-World Detail Fragments (strictly belonging to activeWorld!)
    FRAGMENT_SLOT_SPECS.forEach((spec, idx) => {
      const frag = activeWorld.fragments[idx];
      const slot = createWorldFragmentSlot(
        idx,
        activeTex,
        frag.uvRect,
        spec.pos,
        spec.size,
        spec.parallax,
        spec.damping,
        frag.tint,
        activeWorld.primaryColor,
        spec.seed
      );
      this.fragmentSlots.push(slot);
      this.scene.add(slot.mesh);
    });

    // Layer 2: Central Organic Dimensional Rift with Border Cursor Tracking
    this.riftPortal = createRiftPortal(activeTex);
    this.scene.add(this.riftPortal.mesh);

    // Layer 3: Real-Time GPU Rift Sparks
    this.sparks = createRiftSparks(680);
    this.sparks.uniforms.uPixelRatio.value = dpr;
    this.scene.add(this.sparks.points);

    // Selective HDR Bloom + Tone-Mapped Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.38,
      0.44,
      0.82
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.handleResize();
    this.playEntrance();
    this.bindEvents();
    this.clock.start();
    this.animate();
  }

  private playEntrance() {
    gsap.fromTo(
      this.riftPortal.uniforms.uReveal,
      { value: 0 },
      { value: 1, duration: 0.78, ease: "power3.out" }
    );
    gsap.fromTo(
      this.sparks.uniforms.uReveal,
      { value: 0 },
      { value: 1, duration: 0.95, delay: 0.12, ease: "power2.out" }
    );
    this.fragmentSlots.forEach((slot, idx) => {
      gsap.fromTo(
        slot.uniforms.uReveal,
        { value: 0 },
        { value: 1, duration: 0.95, delay: 0.16 + idx * 0.09, ease: "power2.out" }
      );
    });
  }

  public setWorld(nextWorldId: string) {
    if (nextWorldId === this.currentWorldId) return;
    const nextWorld = getWorldById(nextWorldId);
    const nextTex = this.textures.get(nextWorld.id);
    if (!nextTex) return;

    const prevTex = this.textures.get(this.currentWorldId) ?? nextTex;
    this.currentWorldId = nextWorld.id;

    // Crossfade central rift interior + subtle energy pulse
    this.riftPortal.uniforms.uPrevTexture.value = prevTex;
    this.riftPortal.uniforms.uTexture.value = nextTex;
    gsap.killTweensOf(this.riftPortal.uniforms.uMorph);
    gsap.fromTo(
      this.riftPortal.uniforms.uMorph,
      { value: 0 },
      { value: 1, duration: 0.68, ease: "power2.inOut" }
    );
    this.pulseRift();

    // Update all 3 lateral fragments to show authentic detail fragments of THIS newly selected world
    this.fragmentSlots.forEach((slot, idx) => {
      const frag = nextWorld.fragments[idx];
      if (!frag) return;
      slot.uniforms.uTexture.value = nextTex;
      slot.uniforms.uUvRect.value.set(...frag.uvRect);
      slot.uniforms.uPrimaryColor.value.setRGB(...frag.tint, THREE.LinearSRGBColorSpace);
      slot.uniforms.uSecondaryColor.value.setRGB(...nextWorld.primaryColor, THREE.LinearSRGBColorSpace);
      gsap.killTweensOf(slot.uniforms.uReveal);
      gsap.fromTo(
        slot.uniforms.uReveal,
        { value: 0.2 },
        { value: 1, duration: 0.65, ease: "power2.out" }
      );
    });
  }

  public pulseRift() {
    gsap.killTweensOf(this.riftPortal.uniforms.uPulse);
    gsap.fromTo(
      this.riftPortal.uniforms.uPulse,
      { value: 0.85 },
      { value: 0, duration: 1.0, ease: "power2.out" }
    );
  }

  private bindEvents() {
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("pointermove", this.handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", this.handlePointerLeave);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = aspect;
    if (aspect < 1.0) {
      this.camera.position.z = 10.6;
      this.layoutScaleX = Math.max(0.55, aspect * 0.72);
    } else if (aspect < 1.45) {
      this.camera.position.z = 8.4;
      this.layoutScaleX = 0.84;
    } else {
      this.camera.position.z = 7.6;
      this.layoutScaleX = Math.min(1.06, aspect / 1.72);
    }
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);

    this.backdrop.uniforms.uResolution.value.set(width, height);
    this.sparks.uniforms.uPixelRatio.value = dpr;

    const distToBackdrop = this.camera.position.z - this.backdrop.mesh.position.z;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const frustumH = 2 * Math.tan(vFovRad / 2) * distToBackdrop;
    const frustumW = frustumH * aspect;
    this.backdrop.mesh.scale.set(frustumW / 30 + 0.25, frustumH / 18 + 0.25, 1);
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.rawPointer.set(nx, ny);
    this.pointerInViewport = true;

    // Project cursor onto the rift plane (z = 0.45) to compute accurate local border coordinates
    this.raycaster.setFromCamera(this.rawPointer, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.riftPlane, hit)) {
      // Convert world hit into rift shader space (quad is 5.9 x 5.5 -> p spans [-1.04..1.04, -0.97..0.97])
      const lx = ((hit.x - this.riftPortal.mesh.position.x) / 5.9) * 2.08;
      const ly = ((hit.y - this.riftPortal.mesh.position.y) / 5.5) * 1.94;

      // Clamp gracefully so energy tracking stays organic and never pulls the rift off-center
      this.targetEdgeCursor.set(
        THREE.MathUtils.clamp(lx, -0.82, 0.82),
        THREE.MathUtils.clamp(ly, -0.86, 0.86)
      );

      // Proximity peaks smoothly when cursor approaches or sweeps the rift periphery (ellipse 0.34 x 0.62)
      const ellipseRadius = Math.hypot(lx / 0.34, ly / 0.62);
      const distFromRim = Math.abs(ellipseRadius - 1.0);
      // Strongest right along the energetic rim (0..0.9), gentle presence inside the rift
      const rimProx = THREE.MathUtils.smoothstep(1.15 - distFromRim, 0.0, 1.0);
      const insideBoost = ellipseRadius < 1.0 ? 0.55 : 0.0;
      this.targetEdgeProximity = Math.min(1.0, Math.max(rimProx, insideBoost));
    }
  };

  private handlePointerLeave = () => {
    this.pointerInViewport = false;
    this.targetEdgeProximity = 0;
  };

  private animate = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.033);
    const elapsed = this.clock.getElapsedTime();

    this.smoothPointer.x += (this.rawPointer.x - this.smoothPointer.x) * 0.06;
    this.smoothPointer.y += (this.rawPointer.y - this.smoothPointer.y) * 0.06;

    // Frame-rate-independent smooth damping for rift border tracking & subtle enlargement (1.0 -> 1.058)
    const edgeLerp = 1 - Math.pow(1 - 0.085, delta * 60);
    if (!this.pointerInViewport) {
      this.targetEdgeCursor.set(Math.sin(elapsed * 0.45) * 0.22, Math.cos(elapsed * 0.38) * 0.32);
      this.targetEdgeProximity = 0;
    }
    this.smoothEdgeCursor.lerp(this.targetEdgeCursor, edgeLerp);
    this.smoothEdgeProximity += (this.targetEdgeProximity - this.smoothEdgeProximity) * edgeLerp;

    const targetScale = 1.0 + this.smoothEdgeProximity * 0.058; // subtle 5.8% enlargement within [1.03..1.07]
    this.smoothRiftScale += (targetScale - this.smoothRiftScale) * edgeLerp;

    this.camera.position.x += (this.smoothPointer.x * 0.14 - this.camera.position.x) * 0.05;
    this.camera.position.y += (this.smoothPointer.y * 0.09 - this.camera.position.y) * 0.05;
    this.camera.lookAt(0, 0, 0);

    this.backdrop.uniforms.uTime.value = elapsed;
    this.backdrop.uniforms.uPointer.value.copy(this.smoothPointer);

    // Keep central rift anchored cleanly in center with very subtle cursor breath
    this.riftPortal.uniforms.uTime.value = elapsed;
    this.riftPortal.uniforms.uPointer.value.copy(this.smoothPointer);
    this.riftPortal.uniforms.uEdgeCursor.value.copy(this.smoothEdgeCursor);
    this.riftPortal.uniforms.uEdgeProximity.value = this.smoothEdgeProximity;
    this.riftPortal.uniforms.uRiftScale.value = this.smoothRiftScale;
    this.riftPortal.mesh.position.x = -this.smoothPointer.x * 0.07 + this.smoothEdgeCursor.x * 0.06 * this.smoothEdgeProximity;
    this.riftPortal.mesh.position.y = -0.02 - this.smoothPointer.y * 0.05 + this.smoothEdgeCursor.y * 0.05 * this.smoothEdgeProximity + Math.sin(elapsed * 0.6) * 0.025;

    this.sparks.uniforms.uTime.value = elapsed;
    this.sparks.uniforms.uPointer.value.copy(this.smoothPointer);
    this.sparks.uniforms.uEdgeCursor.value.copy(this.smoothEdgeCursor);
    this.sparks.uniforms.uEdgeProximity.value = this.smoothEdgeProximity;
    this.sparks.uniforms.uRiftScale.value = this.smoothRiftScale;

    for (const slot of this.fragmentSlots) {
      const floatY = Math.sin(elapsed * 0.65 + slot.slotIndex * 2.1) * 0.08;
      const floatX = Math.cos(elapsed * 0.48 + slot.slotIndex * 1.7) * 0.04;

      const targetX = slot.basePos.x * this.layoutScaleX + floatX - this.rawPointer.x * slot.parallaxAmp[0];
      const targetY = slot.basePos.y + floatY - this.rawPointer.y * slot.parallaxAmp[1];

      const lerpAlpha = 1 - Math.pow(1 - slot.damping, delta * 60);
      slot.currentPos.x += (targetX - slot.currentPos.x) * lerpAlpha;
      slot.currentPos.y += (targetY - slot.currentPos.y) * lerpAlpha;

      slot.mesh.position.set(slot.currentPos.x, slot.currentPos.y, slot.basePos.z);
      slot.uniforms.uTime.value = elapsed;
    }

    this.composer.render();
  };

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerleave", this.handlePointerLeave);

    gsap.killTweensOf(this.riftPortal.uniforms.uReveal);
    gsap.killTweensOf(this.riftPortal.uniforms.uMorph);
    gsap.killTweensOf(this.riftPortal.uniforms.uPulse);
    gsap.killTweensOf(this.sparks.uniforms.uReveal);
    this.fragmentSlots.forEach((s) => {
      gsap.killTweensOf(s.uniforms.uReveal);
      s.dispose();
    });

    this.backdrop.geometry.dispose();
    this.backdrop.material.dispose();
    this.riftPortal.geometry.dispose();
    this.riftPortal.material.dispose();
    this.sparks.geometry.dispose();
    this.sparks.material.dispose();
    this.textures.forEach((t) => t.dispose());
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
