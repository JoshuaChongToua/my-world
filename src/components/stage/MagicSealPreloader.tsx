"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  DEFAULT_SEAL_VARIANT,
  resolveSealVariant,
  SEAL_THEMES,
  SealVariant,
} from "@/lib/preloaderConfig";

interface MagicSealPreloaderProps {
  /** Real background loading progress (0..1) from WebGL shaders, GPU particles & portal textures */
  loadProgress: number;
  /** Signals that WebGL scene & portal textures have finished preparing in background */
  sceneReady: boolean;
  /** Optional explicit seal variant override ("cosmic" | "demonic") */
  variant?: SealVariant;
  /** Fired right as the exit reveal begins so background HUD choreography can sync */
  onExitStart?: () => void;
  /** Fired once preloader has completely faded out and can unmount */
  onComplete: () => void;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  colorIdx: number;
  phase: number;
}

interface StarburstStreak {
  angle: number;
  speed: number;
  length: number;
  width: number;
  offset: number;
  colorIdx: number;
}

const MAX_TIMEOUT_MS = 5500; // Safety ceiling so user is never trapped on stalled networks

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

// Deterministic jagged lightning bolt drawer between two points
function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  segments: number,
  seed: number
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const pseudo = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    const rand = (pseudo - Math.floor(pseudo)) * 2 - 1;
    const px = x1 + dx * t + nx * rand * jitter * envelope;
    const py = y1 + dy * t + ny * rand * jitter * envelope;
    ctx.lineTo(px, py);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Draws an annular wedge slice of the magic seal image sweeping clockwise from 12 o'clock
function drawSealRingWedge(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  sealDiameter: number,
  rInner: number,
  rOuter: number,
  sweepFraction: number,
  alpha: number,
  rotationRad: number
) {
  if (sweepFraction <= 0.002 || alpha <= 0.002) return;
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + Math.min(1, sweepFraction) * Math.PI * 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = "lighter";

  ctx.beginPath();
  if (sweepFraction >= 0.999) {
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2, false);
    if (rInner > 0.5) {
      ctx.arc(cx, cy, rInner, Math.PI * 2, 0, true);
    }
  } else {
    ctx.arc(cx, cy, rOuter, startAngle, endAngle, false);
    if (rInner > 0.5) {
      ctx.arc(cx, cy, rInner, endAngle, startAngle, true);
    } else {
      ctx.lineTo(cx, cy);
    }
  }
  ctx.closePath();
  ctx.clip();

  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);
  const half = sealDiameter * 0.5;
  ctx.drawImage(img, -half, -half, sealDiameter, sealDiameter);
  ctx.restore();
}

export function MagicSealPreloader({
  loadProgress,
  sceneReady,
  variant,
  onExitStart,
  onComplete,
}: MagicSealPreloaderProps) {
  const [activeVariant, setActiveVariant] = useState<SealVariant>(
    variant ?? DEFAULT_SEAL_VARIANT
  );
  const [exiting, setExiting] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const ssrShieldRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const percentRef = useRef<HTMLSpanElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  // Real progress refs (updated seamlessly without React re-renders during 60 FPS canvas loop)
  const rawSceneProgressRef = useRef(loadProgress);
  const sceneReadyRef = useRef(sceneReady);
  const windowLoadedRef = useRef(false);
  const sealLoadedRef = useRef(false);
  const forceCompleteRef = useRef(false);

  const burstStartedRef = useRef(false);
  const completedRef = useRef(false);
  const reducedMotionRef = useRef(false);

  // Exit burst GSAP state (Stage 5 supernova + shockwave + dissolve)
  const exitStateRef = useRef({
    supernova: 0,
    beamReach: 0,
    shockwave: 0,
    burstScale: 1.0,
    backdropAlpha: 1.0,
    sealAlpha: 1.0,
    extraRotation: 0,
  });

  const theme = SEAL_THEMES[activeVariant];

  useEffect(() => {
    setActiveVariant(resolveSealVariant(variant));
  }, [variant]);

  useEffect(() => {
    rawSceneProgressRef.current = Math.max(rawSceneProgressRef.current, loadProgress);
  }, [loadProgress]);

  useEffect(() => {
    sceneReadyRef.current = sceneReady;
    if (sceneReady) {
      rawSceneProgressRef.current = 1;
    }
  }, [sceneReady]);

  const finishPreloader = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  // Stage 5: Triggered right when adaptive loading progress hits 100%
  const triggerSupernovaExit = useCallback(() => {
    if (burstStartedRef.current) return;
    burstStartedRef.current = true;
    setExiting(true);

    if (percentRef.current) percentRef.current.textContent = "100%";
    if (progressBarRef.current) progressBarRef.current.style.transform = "scaleX(1)";

    const es = exitStateRef.current;
    const exitFallback = window.setTimeout(finishPreloader, 1350);

    if (reducedMotionRef.current) {
      onExitStart?.();
      gsap.to(es, {
        backdropAlpha: 0,
        sealAlpha: 0,
        duration: 0.48,
        ease: "power2.out",
        onComplete: () => {
          window.clearTimeout(exitFallback);
          finishPreloader();
        },
      });
      if (labelRef.current) {
        gsap.to(labelRef.current, { opacity: 0, duration: 0.35, ease: "power2.out" });
      }
      return;
    }

    const exitTl = gsap.timeline({
      onComplete: () => {
        window.clearTimeout(exitFallback);
        finishPreloader();
      },
    });

    // 1. Center supernova flare + 8 volumetric radial light beams shoot outward
    exitTl.to(
      es,
      {
        supernova: 1.0,
        beamReach: 1.0,
        duration: 0.34,
        ease: "power3.out",
      },
      0
    );

    // 2. Expanding shockwave ring + hyperspace starburst streaks
    exitTl.to(
      es,
      {
        shockwave: 1.0,
        duration: 0.76,
        ease: "power2.out",
      },
      0.12
    );

    if (labelRef.current) {
      exitTl.to(
        labelRef.current,
        { opacity: 0, y: 8, duration: 0.26, ease: "power2.in" },
        0.10
      );
    }

    // 3. Reveal PortalStage cleanly at crest of shockwave burst
    exitTl.add(() => {
      onExitStart?.();
    }, 0.30);

    exitTl.to(
      es,
      {
        burstScale: 1.65,
        extraRotation: 0.55,
        backdropAlpha: 0,
        sealAlpha: 0,
        supernova: 0,
        duration: 0.66,
        ease: "power3.inOut",
      },
      0.30
    );
  }, [finishPreloader, onExitStart]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    reducedMotionRef.current =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Load active magic seal PNG
    const sealImg = new Image();
    sealImg.decoding = "async";
    sealImg.src = theme.imageSrc;
    sealImg.onload = () => {
      sealLoadedRef.current = true;
    };
    sealImg.onerror = () => {
      sealLoadedRef.current = true;
    };
    if (sealImg.complete && sealImg.naturalWidth > 0) {
      sealLoadedRef.current = true;
    }

    // Track real window.load readiness
    const onWindowLoad = () => {
      windowLoadedRef.current = true;
    };
    if (document.readyState === "complete") {
      windowLoadedRef.current = true;
    } else {
      window.addEventListener("load", onWindowLoad, { once: true });
    }

    // Hard safety timeout so loader always reaches 100% and opens even on stalled networks
    const maxTimer = window.setTimeout(() => {
      forceCompleteRef.current = true;
    }, MAX_TIMEOUT_MS);

    // Responsive 2x DPR canvas sizing
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    window.addEventListener("resize", resize);

    // Ambient rising embers
    const embers: Ember[] = Array.from({ length: 85 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 14,
      vy: -(18 + Math.random() * 42),
      size: 1.0 + Math.random() * 2.2,
      alpha: 0.25 + Math.random() * 0.65,
      colorIdx: i % theme.emberColors.length,
      phase: Math.random() * Math.PI * 2,
    }));

    // Hyperspace starburst streaks for Stage 5
    const bursts: StarburstStreak[] = Array.from({ length: 165 }, (_, i) => ({
      angle: (i / 165) * Math.PI * 2 + (Math.random() - 0.5) * 0.08,
      speed: 0.55 + Math.random() * 1.15,
      length: 16 + Math.random() * 44,
      width: 1.0 + Math.random() * 2.2,
      offset: Math.random() * 0.28,
      colorIdx: i % theme.emberColors.length,
    }));

    // Reset exit state cleanly
    const es = exitStateRef.current;
    Object.assign(es, {
      supernova: 0,
      beamReach: 0,
      shockwave: 0,
      burstScale: 1.0,
      backdropAlpha: 1.0,
      sealAlpha: 1.0,
      extraRotation: 0,
    });
    burstStartedRef.current = false;

    // Adaptive displayProgress (0..1) paced directly by REAL background loading!
    let displayProgress = 0.02;
    let lastDisplayedPct = -1;
    let rafId = 0;
    let lastTime = performance.now();
    let handedOffFromSSR = false;

    const computeRealTargetProgress = (): number => {
      if (forceCompleteRef.current) return 1.0;

      // Combine real milestones:
      // - 68% from MyWorldScene (WebGL init, GPU particles, 4 portal textures, 2 warm frames)
      // - 16% from window.load
      // - 16% from magic seal image decode
      const scenePart = clamp01(rawSceneProgressRef.current) * 0.68;
      const winPart = windowLoadedRef.current ? 0.16 : 0.05;
      const sealPart = sealLoadedRef.current ? 0.16 : 0.04;
      const rawTotal = scenePart + winPart + sealPart;

      // Only permit reaching 100% once sceneReady & windowLoaded & sealLoaded are truly done
      const allReady =
        sceneReadyRef.current && windowLoadedRef.current && sealLoadedRef.current;
      return allReady ? 1.0 : Math.min(0.94, Math.max(0.08, rawTotal));
    };

    const renderFrame = (now: number) => {
      rafId = window.requestAnimationFrame(renderFrame);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now / 1000;

      // Hand off seamlessly from SSR opaque shield on first synchronous canvas draw
      if (!handedOffFromSSR) {
        handedOffFromSSR = true;
        if (ssrShieldRef.current) ssrShieldRef.current.style.display = "none";
      }

      // --- ADAPTIVE SPEED PACING BASED ON REAL LOADING ---
      const targetProgress = computeRealTargetProgress();
      const gap = Math.max(0, targetProgress - displayProgress);

      if (!burstStartedRef.current) {
        // Speed scales naturally with how far ahead real loading is:
        // - Fast/cached load -> brisk smooth ~1.9s invocation across all stages (cap ~0.58/s)
        // - Slow network load -> paces down smoothly, creeping gently toward target without stalling or jumping!
        const minCreep = targetProgress < 1.0 ? 0.06 : 0.34;
        const maxRate = reducedMotionRef.current ? 1.1 : 0.56;
        const adaptiveSpeed = Math.min(maxRate, Math.max(minCreep, gap * 1.45));

        displayProgress = Math.min(targetProgress, displayProgress + adaptiveSpeed * dt);

        // Update percentage readout & hairline directly at 60 FPS
        const pct = Math.min(100, Math.round(displayProgress * 100));
        if (pct !== lastDisplayedPct) {
          lastDisplayedPct = pct;
          if (percentRef.current) {
            percentRef.current.textContent = `${pct.toString().padStart(2, "0")}%`;
          }
        }
        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${Math.max(0.02, displayProgress).toFixed(4)})`;
        }

        // Fire Stage 5 Supernova as soon as real loading & invocation reach 100%!
        if (displayProgress >= 0.996 && targetProgress >= 0.999) {
          displayProgress = 1.0;
          triggerSupernovaExit();
        }
      }

      // Map unified adaptive progress P (0..1) directly to the 5 visual stages of loader.mp4!
      const P = displayProgress;
      const sparkEnv = Math.sin(clamp01(P / 0.22) * Math.PI);
      const sparkRadius = 0.10 + clamp01(P / 0.22) * 0.42;
      const sparkRipple = clamp01(P / 0.24);

      const outerSweep = reducedMotionRef.current ? 1.0 : smoothStep(0.10, 0.42, P);
      const magentaRuneSweep = reducedMotionRef.current ? 1.0 : smoothStep(0.32, 0.58, P);
      const midSweep = reducedMotionRef.current ? 1.0 : smoothStep(0.46, 0.74, P);
      const midMagentaArc = reducedMotionRef.current ? 1.0 : smoothStep(0.56, 0.78, P);
      const starProgress = reducedMotionRef.current ? 1.0 : smoothStep(0.68, 0.96, P);
      const coreMandalaAlpha = reducedMotionRef.current
        ? smoothStep(0.0, 0.5, P)
        : smoothStep(0.80, 0.98, P);

      const rotation = reducedMotionRef.current ? 0 : P * 0.26 + es.extraRotation;
      const sealAlpha = reducedMotionRef.current ? smoothStep(0.0, 0.35, P) * es.sealAlpha : es.sealAlpha;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // 1. Obsidian Backdrop
      if (es.backdropAlpha > 0.002) {
        ctx.fillStyle = `rgba(2, 1, 6, ${es.backdropAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }

      const cx = width * 0.5;
      const cy = height * 0.47;
      const baseDiam = Math.min(width, height) * (width < 640 ? 0.72 : 0.57);
      const sealDiam = baseDiam * es.burstScale;
      const R = sealDiam * 0.5;

      // 2. Ambient Violet Mist & Rising Cosmic Embers
      if (es.backdropAlpha > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const mistGrad = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * 1.45);
        mistGrad.addColorStop(0, `rgba(124, 58, 237, ${(0.09 * es.backdropAlpha).toFixed(3)})`);
        mistGrad.addColorStop(0.55, `rgba(192, 38, 211, ${(0.045 * es.backdropAlpha).toFixed(3)})`);
        mistGrad.addColorStop(1, "rgba(2, 1, 6, 0)");
        ctx.fillStyle = mistGrad;
        ctx.fillRect(0, 0, width, height);

        if (!reducedMotionRef.current) {
          for (const e of embers) {
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            if (e.y < -20) {
              e.y = height + 20;
              e.x = Math.random() * width;
            }
            const flicker = 0.55 + 0.45 * Math.sin(t * 3.8 + e.phase);
            ctx.globalAlpha = e.alpha * flicker * es.backdropAlpha * 0.75;
            ctx.strokeStyle = theme.emberColors[e.colorIdx];
            ctx.lineWidth = e.size * 0.75;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.lineTo(e.x - e.vx * 0.09, e.y - e.vy * 0.12);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      if (sealAlpha <= 0.002 && es.shockwave <= 0.002) {
        ctx.restore();
        return;
      }

      // 3. STAGE 0 (0% - 22%) — Central Electric Spark Ignition & Radial Lightning Forks
      if (!reducedMotionRef.current && sparkEnv > 0.01 && P < 0.24) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const sparkR = R * sparkRadius;

        for (let rIdx = 0; rIdx < 3; rIdx++) {
          const rr = R * (0.14 + sparkRipple * 0.42 + rIdx * 0.09);
          ctx.strokeStyle = theme.primaryArc;
          ctx.globalAlpha = sparkEnv * (0.28 - rIdx * 0.07);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.stroke();
        }

        const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(12, sparkR * 0.75));
        coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(sparkEnv * 0.95).toFixed(3)})`);
        coreGrad.addColorStop(0.28, `${theme.primaryArc}dd`);
        coreGrad.addColorStop(0.65, `${theme.lightningCore}66`);
        coreGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = sparkEnv;
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(12, sparkR * 0.75), 0, Math.PI * 2);
        ctx.fill();

        const forkCount = 14;
        for (let i = 0; i < forkCount; i++) {
          const ang = (i / forkCount) * Math.PI * 2 + Math.sin(t * 7 + i) * 0.14;
          const innerStart = sparkR * Math.max(0, (sparkRadius - 0.22) * 2.2);
          const outerEnd = sparkR * (0.85 + (i % 3) * 0.14);
          ctx.strokeStyle = i % 2 === 0 ? theme.primaryArc : theme.secondaryArc;
          ctx.shadowColor = ctx.strokeStyle;
          ctx.shadowBlur = 12;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = sparkEnv * 0.92;
          drawLightningBolt(
            ctx,
            cx + Math.cos(ang) * innerStart,
            cy + Math.sin(ang) * innerStart,
            cx + Math.cos(ang) * outerEnd,
            cy + Math.sin(ang) * outerEnd,
            10,
            5,
            Math.floor(t * 24) + i * 7.1
          );
        }
        ctx.restore();
      }

      // 4. RING-SLICED MAGIC SEAL DRAWN PROGRESSIVELY CLOCKWISE (OUTER -> MIDDLE -> INNER CORE)
      if (sealLoadedRef.current && sealAlpha > 0.005) {
        drawSealRingWedge(
          ctx,
          sealImg,
          cx,
          cy,
          sealDiam,
          R * 0.67,
          R * 1.06,
          outerSweep,
          sealAlpha * 0.96,
          rotation
        );

        drawSealRingWedge(
          ctx,
          sealImg,
          cx,
          cy,
          sealDiam,
          R * 0.37,
          R * 0.70,
          midSweep,
          sealAlpha * 0.94,
          -rotation * 0.7
        );

        if (coreMandalaAlpha > 0.005) {
          drawSealRingWedge(
            ctx,
            sealImg,
            cx,
            cy,
            sealDiam,
            0,
            R * 0.40,
            1.0,
            coreMandalaAlpha * sealAlpha,
            rotation * 1.15
          );
        }
      }

      // 5. STAGE 1 & 2 (10% - 58%) — Clockwise Cyan Double-Arc + Magenta Rune Sweep + Crackling Outer Lightning
      if (!reducedMotionRef.current && outerSweep > 0.005 && sealAlpha > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const startAng = -Math.PI / 2;
        const endAng = startAng + outerSweep * Math.PI * 2;

        ctx.strokeStyle = theme.primaryArc;
        ctx.shadowColor = theme.primaryArc;
        ctx.shadowBlur = 16;
        ctx.globalAlpha = sealAlpha * (0.95 - es.supernova * 0.25);

        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.935, startAng, endAng);
        ctx.stroke();

        ctx.lineWidth = 1.4;
        ctx.globalAlpha = sealAlpha * 0.75;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.875, startAng, endAng);
        ctx.stroke();

        if (outerSweep < 0.995) {
          const tipX = cx + Math.cos(endAng) * R * 0.905;
          const tipY = cy + Math.sin(endAng) * R * 0.905;
          const tipGrad = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 22);
          tipGrad.addColorStop(0, "rgba(255,255,255,1)");
          tipGrad.addColorStop(0.35, `${theme.primaryArc}cc`);
          tipGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = tipGrad;
          ctx.globalAlpha = sealAlpha;
          ctx.beginPath();
          ctx.arc(tipX, tipY, 22, 0, Math.PI * 2);
          ctx.fill();
        }

        if (magentaRuneSweep > 0.005) {
          const mEnd = startAng + magentaRuneSweep * Math.PI * 2;
          ctx.strokeStyle = theme.secondaryArc;
          ctx.shadowColor = theme.secondaryArc;
          ctx.shadowBlur = 20;
          ctx.lineWidth = R * 0.055;
          ctx.globalAlpha = sealAlpha * 0.26;
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.82, startAng, mEnd);
          ctx.stroke();

          ctx.lineWidth = 2.0;
          ctx.globalAlpha = sealAlpha * 0.78;
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.76, startAng, mEnd);
          ctx.stroke();
        }

        const boltCount = Math.floor(outerSweep * 10);
        for (let b = 0; b < boltCount; b++) {
          const a1 = startAng + ((b + 0.15) / 10) * Math.PI * 2;
          const a2 = a1 + 0.34;
          const rad = R * (b % 2 === 0 ? 0.945 : 0.74);
          ctx.strokeStyle = b % 2 === 0 ? theme.primaryArc : theme.lightningCore;
          ctx.shadowColor = ctx.strokeStyle;
          ctx.shadowBlur = 10;
          ctx.lineWidth = 1.25;
          ctx.globalAlpha = sealAlpha * (0.45 + 0.35 * Math.sin(t * 14 + b * 2.3));
          drawLightningBolt(
            ctx,
            cx + Math.cos(a1) * rad,
            cy + Math.sin(a1) * rad,
            cx + Math.cos(a2) * rad,
            cy + Math.sin(a2) * rad,
            7,
            5,
            Math.floor(t * 16) + b * 11.7
          );
        }
        ctx.restore();
      }

      // 6. STAGE 3 (56% - 78%) — Hot Pink/Magenta Inner Band Rim Arc
      if (!reducedMotionRef.current && midMagentaArc > 0.005 && sealAlpha > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const startAng = -Math.PI / 2;
        const endAng = startAng + midMagentaArc * Math.PI * 2;
        ctx.strokeStyle = theme.secondaryArc;
        ctx.shadowColor = theme.secondaryArc;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = sealAlpha * 0.92;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.56, startAng, endAng);
        ctx.stroke();

        if (midMagentaArc < 0.995) {
          const tx = cx + Math.cos(endAng) * R * 0.56;
          const ty = cy + Math.sin(endAng) * R * 0.56;
          const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, 18);
          tg.addColorStop(0, "rgba(255,255,255,1)");
          tg.addColorStop(0.4, `${theme.secondaryArc}cc`);
          tg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(tx, ty, 18, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 7. STAGE 4 (68% - 96%) — 8-Pointed Interlocking Star Laser Tracing
      if (!reducedMotionRef.current && starProgress > 0.005 && sealAlpha > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        const starR = R * 0.555;
        const rotOffset = rotation * 0.5;
        const verts = Array.from({ length: 8 }, (_, k) => {
          const a = -Math.PI / 2 + (k * Math.PI) / 4 + rotOffset;
          return { x: cx + Math.cos(a) * starR, y: cy + Math.sin(a) * starR };
        });

        const chords: [number, number, string][] = [
          [0, 3, theme.primaryArc],
          [3, 6, theme.secondaryArc],
          [6, 1, theme.primaryArc],
          [1, 4, theme.secondaryArc],
          [4, 7, theme.primaryArc],
          [7, 2, theme.secondaryArc],
          [2, 5, theme.primaryArc],
          [5, 0, theme.secondaryArc],
        ];

        const totalChords = chords.length;
        const scaled = starProgress * totalChords;

        for (let i = 0; i < totalChords; i++) {
          const segProgress = clamp01(scaled - i);
          if (segProgress <= 0.001) continue;

          const [aIdx, bIdx, col] = chords[i];
          const pA = verts[aIdx];
          const pB = verts[bIdx];
          const curX = pA.x + (pB.x - pA.x) * segProgress;
          const curY = pA.y + (pB.y - pA.y) * segProgress;

          ctx.strokeStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 16;
          ctx.lineWidth = 2.4;
          ctx.globalAlpha = sealAlpha * 0.92;
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          ctx.strokeStyle = "rgba(255,255,255,0.88)";
          ctx.shadowBlur = 4;
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          if (segProgress < 0.995) {
            const lg = ctx.createRadialGradient(curX, curY, 0, curX, curY, 14);
            lg.addColorStop(0, "rgba(255,255,255,1)");
            lg.addColorStop(0.45, `${col}bb`);
            lg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = lg;
            ctx.beginPath();
            ctx.arc(curX, curY, 14, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        for (let k = 0; k < 8; k++) {
          const nodeAlpha = clamp01(starProgress * 8 - k * 0.75);
          if (nodeAlpha <= 0.01) continue;
          const v = verts[k];
          const ng = ctx.createRadialGradient(v.x, v.y, 0, v.x, v.y, 12);
          ng.addColorStop(0, "rgba(255,255,255,1)");
          ng.addColorStop(0.35, k % 2 === 0 ? `${theme.primaryArc}cc` : `${theme.secondaryArc}cc`);
          ng.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = ng;
          ctx.globalAlpha = nodeAlpha * sealAlpha;
          ctx.beginPath();
          ctx.arc(v.x, v.y, 12, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 8. STAGE 5 (at 100%) — Center Supernova Ignition, 8 Volumetric Beams & Starburst Shockwave
      if (es.supernova > 0.005 || es.shockwave > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const maxScreenR = Math.hypot(width, height) * 0.65;

        if (es.beamReach > 0.01 && es.supernova > 0.01) {
          const beamLen = maxScreenR * es.beamReach;
          for (let k = 0; k < 8; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 4 + rotation * 0.5;
            const ex = cx + Math.cos(a) * beamLen;
            const ey = cy + Math.sin(a) * beamLen;

            const bg = ctx.createLinearGradient(cx, cy, ex, ey);
            bg.addColorStop(0, `rgba(255,255,255,${(es.supernova * 0.92).toFixed(3)})`);
            bg.addColorStop(0.35, `${theme.primaryArc}99`);
            bg.addColorStop(0.75, `${theme.secondaryArc}33`);
            bg.addColorStop(1, "rgba(0,0,0,0)");

            ctx.strokeStyle = bg;
            ctx.lineWidth = (k % 2 === 0 ? 11 : 6.5) * es.supernova;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(ex, ey);
            ctx.stroke();

            ctx.strokeStyle = `rgba(255,255,255,${(es.supernova * 0.85).toFixed(3)})`;
            ctx.lineWidth = 2.0 * es.supernova;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        }

        if (es.supernova > 0.01) {
          const snR = R * (0.38 + es.supernova * 0.42);
          const sng = ctx.createRadialGradient(cx, cy, 0, cx, cy, snR);
          sng.addColorStop(0, `rgba(255,255,255,${Math.min(1, es.supernova * 1.15).toFixed(3)})`);
          sng.addColorStop(0.24, `${theme.coreWhite}ee`);
          sng.addColorStop(0.52, `${theme.primaryArc}88`);
          sng.addColorStop(0.82, `${theme.secondaryArc}33`);
          sng.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = sng;
          ctx.beginPath();
          ctx.arc(cx, cy, snR, 0, Math.PI * 2);
          ctx.fill();
        }

        if (es.shockwave > 0.01) {
          const swFade = Math.sin(Math.min(1, es.shockwave) * Math.PI);
          const swRadius = R * 0.6 + maxScreenR * 0.88 * es.shockwave;

          ctx.strokeStyle = theme.primaryArc;
          ctx.shadowColor = theme.secondaryArc;
          ctx.shadowBlur = 26;
          ctx.lineWidth = 10 * swFade;
          ctx.globalAlpha = swFade * 0.55;
          ctx.beginPath();
          ctx.arc(cx, cy, swRadius, 0, Math.PI * 2);
          ctx.stroke();

          ctx.shadowBlur = 0;
          for (const b of bursts) {
            const p = Math.max(0, es.shockwave - b.offset) * b.speed;
            if (p <= 0 || p > 1.2) continue;
            const r0 = R * 0.55 + p * maxScreenR * 0.95;
            const r1 = r0 + b.length * (0.45 + p * 1.4);
            const alpha = Math.max(0, 1 - p * 0.95) * swFade;

            ctx.strokeStyle = theme.emberColors[b.colorIdx];
            ctx.lineWidth = b.width;
            ctx.lineCap = "round";
            ctx.globalAlpha = alpha * 0.92;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(b.angle) * r0, cy + Math.sin(b.angle) * r0);
            ctx.lineTo(cx + Math.cos(b.angle) * r1, cy + Math.sin(b.angle) * r1);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      ctx.restore();
    };

    // Paint frame 0 synchronously so handoff from SSR shield is seamless (zero blink!)
    renderFrame(performance.now());

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("load", onWindowLoad);
      window.clearTimeout(maxTimer);
      gsap.killTweensOf(exitStateRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVariant]);

  return (
    <div
      ref={rootRef}
      role="status"
      aria-live="polite"
      aria-label="Chargement de My World"
      data-seal-variant={activeVariant}
      className={`fixed inset-0 z-50 overflow-hidden ${
        exiting ? "pointer-events-none" : "pointer-events-auto"
      }`}
    >
      {/* Solid SSR Obsidian Shield (steady, zero blinking, guarantees 0% bleed-through before hydration) */}
      <div
        ref={ssrShieldRef}
        className="absolute inset-0 z-0 bg-[#020106]"
        aria-hidden="true"
      />

      {/* Full-Viewport 60 FPS Progress-Driven Arcane Invocation Canvas */}
      <canvas
        ref={canvasRef}
        className="relative z-[2] block h-full w-full"
        aria-hidden="true"
      />

      {/* Immediate Tracked Wordmark + Synchronized Tabular Percentage & Progress Hairline */}
      <div
        ref={labelRef}
        className="pointer-events-none fixed inset-x-0 bottom-[10%] z-10 flex flex-col items-center gap-2.5"
      >
        <div className="flex items-center gap-3.5 font-[var(--font-space)] text-[11px] sm:text-[12px] font-normal uppercase tracking-[0.38em] text-white/80 drop-shadow-[0_0_12px_rgba(56,232,255,0.55)]">
          <span>MY WORLD</span>
          <span className="h-[10px] w-[1px] bg-white/25" aria-hidden="true" />
          <span
            ref={percentRef}
            className="min-w-[3.4ch] text-right font-light tracking-[0.18em] text-cyan-200/90 tabular-nums"
          >
            00%
          </span>
        </div>

        <div className="relative h-[1px] w-36 overflow-hidden bg-white/15">
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left will-change-transform"
            style={{
              background: theme.accentGradient,
              transform: "scaleX(0.02)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
