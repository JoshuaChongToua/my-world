"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { fetchWorlds } from "@/lib/api/worlds";
import { MyWorldScene } from "@/lib/webgl/MyWorldScene";
import {
  DEFAULT_TRANSITION_MODE,
  PortalTransitionMode,
  resolveTransitionMode,
  TransitionPhase,
} from "@/lib/transitionConfig";
import {
  mapApiWorldsToWorldItems,
  WorldFragmentSpec,
  WorldItem,
} from "@/lib/worlds";
import { StageHUD } from "./StageHUD";
import { RiftWorldView } from "./RiftWorldView";
import { MagicSealPreloader } from "./MagicSealPreloader";

interface PortalStageProps {
  /** Optional explicit override ("flash-rift" | "particle-vortex"); defaults to DEFAULT_TRANSITION_MODE or ?transition=... */
  transitionMode?: PortalTransitionMode;
}

export function PortalStage({ transitionMode }: PortalStageProps) {
  const router = useRouter();
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MyWorldScene | null>(null);
  const museumAirlockRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<TransitionPhase>("idle");
  const fallbackTimerRef = useRef<number | null>(null);
  const returnWorldHandledRef = useRef(false);
  const enteringMuseumRef = useRef(false);

  // Strict State Machine: `idle` -> `entering` -> `rift` -> `exiting` -> `idle`
  const [phase, setPhase] = useState<TransitionPhase>("idle");
  const [worlds, setWorlds] = useState<WorldItem[]>([]);
  const [worldsLoaded, setWorldsLoaded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);

  const [activeWorldId, setActiveWorldId] = useState<string>("");
  const [hoveredWorldId, setHoveredWorldId] = useState<string | null>(null);
  const [hoveredFragmentId, setHoveredFragmentId] = useState<number | null>(null);
  const [selectedFragmentId, setSelectedFragmentId] = useState<number | null>(null);
  const selectedFragmentRef = useRef<WorldFragmentSpec | null>(null);
  const enterMuseumRef = useRef<(fragmentSlug?: string) => void>(() => {});
  const [activeTransitionMode, setActiveTransitionMode] =
    useState<PortalTransitionMode>(transitionMode ?? DEFAULT_TRANSITION_MODE);

  // Preloader state: visible immediately on first paint (z-50) with real API + WebGL loading progress
  const [loadProgress, setLoadProgress] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [showPreloader, setShowPreloader] = useState(true);
  const [preloaderExiting, setPreloaderExiting] = useState(false);

  const hoveredWorld = useMemo(
    () => (hoveredWorldId ? worlds.find((w) => w.id === hoveredWorldId) ?? null : null),
    [worlds, hoveredWorldId]
  );

  const selectedFragment = useMemo(() => {
    if (selectedFragmentId === null) return null;
    const currentWorld = worlds.find((w) => w.id === activeWorldId) ?? worlds[0];
    return currentWorld?.fragments.find((f) => f.id === selectedFragmentId) ?? null;
  }, [worlds, activeWorldId, selectedFragmentId]);

  useEffect(() => {
    selectedFragmentRef.current = selectedFragment;
    if (phase === "rift") {
      sceneRef.current?.setRiftPreviewFragment(selectedFragment);
    }
  }, [selectedFragment, phase]);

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

  // Resolve optional `?transition=particle-vortex|flash-rift` and `?world=<slug>` query params on mount
  useEffect(() => {
    const resolved = resolveTransitionMode(transitionMode);
    setActiveTransitionMode(resolved);
    sceneRef.current?.setTransitionMode(resolved);

    if (typeof window !== "undefined") {
      const worldParam = new URLSearchParams(window.location.search).get("world");
      if (worldParam) {
        setShowPreloader(false);
        setPreloaderExiting(true);
      }
    }
  }, [transitionMode]);

  // Fetch Worlds (with nested Fragments) from the FastAPI backend
  useEffect(() => {
    const controller = new AbortController();
    setIsSyncing(true);
    setApiError(null);

    fetchWorlds({ masque: false, signal: controller.signal })
      .then((apiWorlds) => {
        if (controller.signal.aborted) return;
        const mapped = mapApiWorldsToWorldItems(apiWorlds);
        setWorlds(mapped);
        setActiveWorldId((prev) =>
          prev && mapped.some((w) => w.id === prev) ? prev : mapped[0]?.id ?? ""
        );
        setLoadProgress((prev) => Math.max(prev, 0.2));
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : "Impossible de joindre l'API";
        setApiError(message);
        setWorlds([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsSyncing(false);
          setWorldsLoaded(true);
        }
      });

    return () => {
      controller.abort();
    };
  }, [syncVersion]);

  const worldsSignature = useMemo(
    () => worlds.map((w) => `${w.dbId}:${w.slug}:${w.imageUrl}`).join("|"),
    [worlds]
  );

  useEffect(() => {
    if (!worldsLoaded) return;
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
          worlds,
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
            onPortalHoverChange: (portalId) => {
              if (!disposed) setHoveredWorldId(portalId);
            },
            onFragmentHoverChange: (fragmentId) => {
              if (!disposed) setHoveredFragmentId(fragmentId);
            },
            onFragmentClick: (fragmentId) => {
              if (!disposed) {
                setSelectedFragmentId((prev) => (prev === fragmentId ? null : fragmentId));
              }
            },
            onRiftPortalClick: () => {
              if (!disposed) {
                enterMuseumRef.current(selectedFragmentRef.current?.slug);
              }
            },
            onEnterStart: (portalId, mode) => {
              clearFallbackTimer();
              setHoveredWorldId(null);
              setSelectedFragmentId(null);
              setActiveWorldId(portalId);
              setActiveTransitionMode(mode);
              updatePhase("entering");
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
              setSelectedFragmentId(null);
              setHoveredFragmentId(null);
              updatePhase("idle");
            },
          },
          initialMode
        );
        sceneRef.current = scene;
        enteringMuseumRef.current = false;

        // If returning from the 3D Museum (`/?world=<slug>`), land directly in that World's Rift View
        const returnWorldParam =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("world")
            : null;
        if (returnWorldParam && !returnWorldHandledRef.current) {
          const matched = worlds.find((w) => w.slug === returnWorldParam);
          if (matched) {
            returnWorldHandledRef.current = true;
            setActiveWorldId(matched.id);
            scene.openRiftDirectly(matched.id);
            updatePhase("rift");
            window.history.replaceState({}, "", "/");
          }
        }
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
    // Rebuild unified scene only when backend world identities change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldsLoaded, worldsSignature, clearFallbackTimer, transitionMode, updatePhase]);

  const handleRetrySync = useCallback(() => {
    setSyncVersion((v) => v + 1);
  }, []);

  const handlePreloaderExitStart = useCallback(() => {
    setPreloaderExiting(true);
  }, []);

  const handlePreloaderComplete = useCallback(() => {
    setShowPreloader(false);
  }, []);

  const handleReturnToStage = useCallback(() => {
    clearFallbackTimer();
    updatePhase("exiting");
    sceneRef.current?.exitFromPortal(
      activeWorldId || worlds[0]?.id,
      activeTransitionMode
    );
    fallbackTimerRef.current = window.setTimeout(() => {
      if (phaseRef.current === "exiting") {
        updatePhase("idle");
      }
    }, 2000);
  }, [activeTransitionMode, activeWorldId, worlds, clearFallbackTimer, updatePhase]);

  const handleSelectWorld = useCallback((nextWorldId: string) => {
    setSelectedFragmentId(null);
    setHoveredFragmentId(null);
    setActiveWorldId(nextWorldId);
    sceneRef.current?.setRiftWorld(nextWorldId);
  }, []);

  const handleWorldFragmentsLoaded = useCallback(
    (worldId: string, fragments: WorldFragmentSpec[]) => {
      setWorlds((prev) =>
        prev.map((w) => (w.id === worldId ? { ...w, fragments } : w))
      );
      sceneRef.current?.updateWorldFragments(worldId, fragments);
    },
    []
  );

  const handlePulseRift = useCallback(() => {
    sceneRef.current?.pulseRift();
  }, []);

  const handleEnterMuseum = useCallback(
    (fragmentSlug?: string) => {
      if (enteringMuseumRef.current) return;
      const targetWorld =
        worlds.find((w) => w.id === activeWorldId) ?? worlds[0];
      if (!targetWorld) return;

      enteringMuseumRef.current = true;
      const query = fragmentSlug
        ? `?fragment=${encodeURIComponent(fragmentSlug)}`
        : "";
      const museumUrl = `/worlds/${encodeURIComponent(targetWorld.slug)}/museum${query}`;

      const overlay = museumAirlockRef.current;
      if (overlay) {
        gsap.killTweensOf(overlay);
        gsap.fromTo(
          overlay,
          { opacity: 0, display: "block" },
          { opacity: 1, duration: 0.56, delay: 0.14, ease: "power2.in" }
        );
      }

      if (sceneRef.current) {
        sceneRef.current.surgeIntoMuseum(() => {
          router.push(museumUrl);
        });
      } else {
        router.push(museumUrl);
      }
    },
    [activeWorldId, router, worlds]
  );

  useEffect(() => {
    enterMuseumRef.current = handleEnterMuseum;
  }, [handleEnterMuseum]);

  const isStageHudVisible =
    (!showPreloader || preloaderExiting) && (phase === "idle" || phase === "exiting");

  return (
    <main
      data-transition-phase={phase}
      data-transition-mode={activeTransitionMode}
      className="relative h-screen w-screen overflow-hidden bg-[#020106]"
    >
      {/* Immediate Magic-Seal Preloader (z-50) paced by real API + WebGL loading progress */}
      {showPreloader && (
        <MagicSealPreloader
          loadProgress={loadProgress}
          sceneReady={sceneReady}
          onExitStart={handlePreloaderExitStart}
          onComplete={handlePreloaderComplete}
        />
      )}

      {/* ONE Unified Full-Viewport WebGL Canvas (Portal Stage + Dimensional Rift View in one scene!) */}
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
        worldsCount={worlds.length}
        hoveredWorld={hoveredWorld}
        apiError={apiError}
        isSyncing={isSyncing}
        onRetrySync={handleRetrySync}
      />

      {/* Transparent Dimensional Rift DOM HUD Overlay (renders directly over the live unified canvas!) */}
      {worlds.length > 0 && (
        <RiftWorldView
          phase={phase}
          worlds={worlds}
          worldId={activeWorldId || worlds[0].id}
          transitionMode={activeTransitionMode}
          hoveredFragmentId={hoveredFragmentId}
          selectedFragmentId={selectedFragmentId}
          onSelectFragment={setSelectedFragmentId}
          onSelectWorld={handleSelectWorld}
          onWorldFragmentsLoaded={handleWorldFragmentsLoaded}
          onReturnToStage={handleReturnToStage}
          onPulseRift={handlePulseRift}
          onEnterMuseum={handleEnterMuseum}
        />
      )}

      {/* Smooth Cosmic Airlock Curtain when diving from Rift View into the 3D Museum */}
      <div
        ref={museumAirlockRef}
        style={{ display: "none", opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-50 bg-[#020106]"
        aria-hidden="true"
      />
    </main>
  );
}
