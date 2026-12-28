"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MyWorldScene } from "@/lib/webgl/MyWorldScene";
import {
  DEFAULT_TRANSITION_MODE,
  PortalTransitionMode,
  resolveTransitionMode,
  TransitionPhase,
} from "@/lib/transitionConfig";
import { StageHUD } from "./StageHUD";
import { RiftWorldView } from "./RiftWorldView";
import { MagicSealPreloader } from "./MagicSealPreloader";

interface PortalStageProps {
  /** Optional explicit override ("flash-rift" | "particle-vortex"); defaults to DEFAULT_TRANSITION_MODE or ?transition=... */
  transitionMode?: PortalTransitionMode;
}

export function PortalStage({ transitionMode }: PortalStageProps) {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MyWorldScene | null>(null);
  const phaseRef = useRef<TransitionPhase>("idle");
  const fallbackTimerRef = useRef<number | null>(null);

  // Strict State Machine: `idle` -> `entering` -> `rift` -> `exiting` -> `idle`
  const [phase, setPhase] = useState<TransitionPhase>("idle");
  const [activeWorldId, setActiveWorldId] = useState<string>("tokyo-neon");
  const [activeTransitionMode, setActiveTransitionMode] =
    useState<PortalTransitionMode>(transitionMode ?? DEFAULT_TRANSITION_MODE);

  // Preloader state: visible immediately on first paint (z-50) with real WebGL loading progress
  const [loadProgress, setLoadProgress] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [showPreloader, setShowPreloader] = useState(true);
  const [preloaderExiting, setPreloaderExiting] = useState(false);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const updatePhase = useCallback((next: TransitionPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  // Resolve optional `?transition=particle-vortex|flash-rift` query param on mount
  useEffect(() => {
    const resolved = resolveTransitionMode(transitionMode);
    setActiveTransitionMode(resolved);
    sceneRef.current?.setTransitionMode(resolved);
  }, [transitionMode]);

  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    let disposed = false;
    let scene: MyWorldScene | null = null;
    const initialMode = resolveTransitionMode(transitionMode);

    const initRaf = window.requestAnimationFrame(() => {
      if (disposed) return;
      try {
        scene = new MyWorldScene(
          container,
          {
            onProgress: (p) => {
              if (!disposed) setLoadProgress((prev) => Math.max(prev, p));
            },
            onReady: () => {
              if (!disposed) {
                setLoadProgress(1);
                setSceneReady(true);
              }
            },
            onEnterStart: (portalId, mode) => {
              clearFallbackTimer();
              setActiveWorldId(portalId);
              setActiveTransitionMode(mode);
              updatePhase("entering");
              // React-level anti-freeze safety ceiling
              fallbackTimerRef.current = window.setTimeout(() => {
                if (phaseRef.current === "entering") {
                  updatePhase("rift");
                }
              }, 1500);
            },
            onEnterComplete: (portalId, mode) => {
              clearFallbackTimer();
              setActiveWorldId(portalId);
              setActiveTransitionMode(mode);
              updatePhase("rift");
            },
            onExitComplete: () => {
              clearFallbackTimer();
              updatePhase("idle");
            },
          },
          initialMode
        );
        sceneRef.current = scene;
      } catch {
        if (!disposed) setSceneReady(true);
      }
    });

    return () => {
      disposed = true;
      window.cancelAnimationFrame(initRaf);
      clearFallbackTimer();
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [clearFallbackTimer, transitionMode, updatePhase]);

  const handlePreloaderExitStart = useCallback(() => {
    setPreloaderExiting(true);
  }, []);

  const handlePreloaderComplete = useCallback(() => {
    setShowPreloader(false);
  }, []);

  const handleEnterClick = useCallback(() => {
    sceneRef.current?.pulseCenterSphere();
  }, []);

  const handleExploreClick = useCallback(() => {
    sceneRef.current?.enterPortal("tokyo-neon", activeTransitionMode);
  }, [activeTransitionMode]);

  const handleReturnToStage = useCallback(() => {
    clearFallbackTimer();
    updatePhase("exiting");
    sceneRef.current?.exitFromPortal(activeWorldId, activeTransitionMode);
    // React-level safety ceiling on exit
    fallbackTimerRef.current = window.setTimeout(() => {
      if (phaseRef.current === "exiting") {
        updatePhase("idle");
      }
    }, 2000);
  }, [activeTransitionMode, activeWorldId, clearFallbackTimer, updatePhase]);

  const handleSelectWorld = useCallback((nextWorldId: string) => {
    setActiveWorldId(nextWorldId);
    sceneRef.current?.setRiftWorld(nextWorldId);
  }, []);

  const handlePulseRift = useCallback(() => {
    sceneRef.current?.pulseRift();
  }, []);

  const isStageHudVisible =
    (!showPreloader || preloaderExiting) && (phase === "idle" || phase === "exiting");

  return (
    <main
      data-transition-phase={phase}
      data-transition-mode={activeTransitionMode}
      className="relative h-screen w-screen overflow-hidden bg-[#020106]"
    >
      {/* Immediate Magic-Seal Preloader (z-50) paced by real WebGL loading progress */}
      {showPreloader && (
        <MagicSealPreloader
          loadProgress={loadProgress}
          sceneReady={sceneReady}
          onExitStart={handlePreloaderExitStart}
          onComplete={handlePreloaderComplete}
        />
      )}

      {/* ONE Unified Full-Viewport WebGL Canvas (4-Portal Stage + Dimensional Rift View in one scene!) */}
      <div
        ref={canvasHostRef}
        className="fixed inset-0 z-0 h-full w-full"
        aria-label="Interactive cosmic WebGL canvas"
      />

      {/* Soft peripheral atmospheric vignette overlay */}
      <div
        className="pointer-events-none fixed inset-0 z-[5]"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(0,0,0,0) 56%, rgba(2,1,6,0.48) 100%)",
        }}
        aria-hidden="true"
      />

      {/* Separated Minimal Main Stage DOM HUD */}
      <StageHUD
        visible={isStageHudVisible}
        onEnterClick={handleEnterClick}
        onExploreClick={handleExploreClick}
      />

      {/* Transparent Dimensional Rift DOM HUD Overlay (renders directly over the live unified canvas!) */}
      <RiftWorldView
        phase={phase}
        worldId={activeWorldId}
        transitionMode={activeTransitionMode}
        onSelectWorld={handleSelectWorld}
        onReturnToStage={handleReturnToStage}
        onPulseRift={handlePulseRift}
      />
    </main>
  );
}
