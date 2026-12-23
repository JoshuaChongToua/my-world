"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MyWorldScene } from "@/lib/webgl/MyWorldScene";
import { StageHUD } from "./StageHUD";
import { RiftWorldView } from "./RiftWorldView";
import { MagicSealPreloader } from "./MagicSealPreloader";

type StageMode = "stage" | "diving" | "rift" | "emerging";

export function PortalStage() {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MyWorldScene | null>(null);
  const modeRef = useRef<StageMode>("stage");
  const fallbackTimerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<StageMode>("stage");
  const [activeWorldId, setActiveWorldId] = useState<string>("tokyo-neon");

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

  const updateMode = useCallback((next: StageMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    let disposed = false;
    let scene: MyWorldScene | null = null;

    // Yield one animation frame so the MagicSealPreloader paints & starts GSAP smoothly
    // before synchronous SDF/WebGL shader setup runs cleanly in the background
    const initRaf = window.requestAnimationFrame(() => {
      if (disposed) return;
      try {
        scene = new MyWorldScene(container, {
          onProgress: (p) => {
            if (!disposed) setLoadProgress((prev) => Math.max(prev, p));
          },
          onReady: () => {
            if (!disposed) {
              setLoadProgress(1);
              setSceneReady(true);
            }
          },
          onDiveStart: (portalId) => {
            clearFallbackTimer();
            setActiveWorldId(portalId);
            updateMode("diving");
            fallbackTimerRef.current = window.setTimeout(() => {
              if (modeRef.current === "diving") {
                updateMode("rift");
              }
            }, 1300);
          },
          onDiveComplete: (portalId) => {
            clearFallbackTimer();
            setActiveWorldId(portalId);
            updateMode("rift");
          },
          onEmergeComplete: () => {
            clearFallbackTimer();
            updateMode("stage");
          },
        });
        sceneRef.current = scene;
      } catch {
        // Even if WebGL fails to initialize, never trap the preloader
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
  }, [clearFallbackTimer, updateMode]);

  const handlePreloaderExitStart = useCallback(() => {
    setPreloaderExiting(true);
  }, []);

  const handlePreloaderComplete = useCallback(() => {
    setShowPreloader(false);
  }, []);

  const handleRiftReady = useCallback(() => {
    if (modeRef.current === "rift") {
      sceneRef.current?.setPaused(true);
    }
  }, []);

  const handleEnterClick = useCallback(() => {
    sceneRef.current?.pulseCenterSphere();
  }, []);

  const handleExploreClick = useCallback(() => {
    sceneRef.current?.diveIntoPortal("tokyo-neon");
  }, []);

  const handleReturnToStage = useCallback(() => {
    clearFallbackTimer();
    updateMode("emerging");
    sceneRef.current?.setPaused(false);
    sceneRef.current?.emergeFromPortal(activeWorldId);
  }, [activeWorldId, clearFallbackTimer, updateMode]);

  const handleSelectWorld = useCallback((nextWorldId: string) => {
    setActiveWorldId(nextWorldId);
  }, []);

  const isStageHudVisible =
    (!showPreloader || preloaderExiting) && (mode === "stage" || mode === "emerging");

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#020106]">
      {/* Immediate Magic-Seal Preloader (z-50) paced by real WebGL loading progress */}
      {showPreloader && (
        <MagicSealPreloader
          loadProgress={loadProgress}
          sceneReady={sceneReady}
          onExitStart={handlePreloaderExitStart}
          onComplete={handlePreloaderComplete}
        />
      )}

      {/* Independent Full-Viewport 4-Portal WebGL Layer (mounted in background while preloader runs) */}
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

      {/* Dimensional Rift World View (arrived at cleanly after diving through any of the 4 portals) */}
      {mode === "rift" && (
        <RiftWorldView
          worldId={activeWorldId}
          onSelectWorld={handleSelectWorld}
          onReturnToStage={handleReturnToStage}
          onRiftReady={handleRiftReady}
        />
      )}
    </main>
  );
}
