"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { fetchWorldFragments } from "@/lib/api/fragments";
import { PortalTransitionMode, TransitionPhase } from "@/lib/transitionConfig";
import {
  findWorldById,
  mapApiFragmentsToSpecs,
  WorldFragmentSpec,
  WorldItem,
} from "@/lib/worlds";

interface RiftWorldViewProps {
  /** Current state machine phase — pure transparent DOM HUD over the unified WebGL canvas */
  phase: TransitionPhase;
  worlds: WorldItem[];
  worldId: string;
  transitionMode: PortalTransitionMode;
  hoveredFragmentId: number | null;
  selectedFragmentId: number | null;
  onSelectFragment: (fragmentId: number | null) => void;
  onSelectWorld: (nextWorldId: string) => void;
  onWorldFragmentsLoaded?: (
    worldId: string,
    fragments: WorldFragmentSpec[]
  ) => void;
  onReturnToStage: () => void;
  onPulseRift: () => void;
  onEnterMuseum: (fragmentSlug?: string) => void;
}

/**
 * Pure transparent DOM HUD & SVG callout overlay for the Dimensional Rift View.
 * Renders directly over the single continuous WebGL canvas in MyWorldScene ->
 * ZERO second canvas, ZERO opaque page cover, ZERO handoff freeze!
 */
export function RiftWorldView({
  phase,
  worlds,
  worldId,
  transitionMode,
  hoveredFragmentId,
  selectedFragmentId,
  onSelectFragment,
  onSelectWorld,
  onWorldFragmentsLoaded,
  onReturnToStage,
  onPulseRift,
  onEnterMuseum,
}: RiftWorldViewProps) {
  const hudLayerRef = useRef<HTMLDivElement>(null);
  const calloutSvgRef = useRef<SVGSVGElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [enteringFeedback, setEnteringFeedback] = useState(false);
  const [loadingFragments, setLoadingFragments] = useState(false);
  const [fragmentsError, setFragmentsError] = useState<string | null>(null);

  const prevPhaseRef = useRef<TransitionPhase>("idle");
  const activeWorld = useMemo(
    () => findWorldById(worlds, worldId),
    [worlds, worldId]
  );

  const [fragments, setFragments] = useState<WorldFragmentSpec[]>(
    () => activeWorld?.fragments ?? []
  );

  const selectedFragment = useMemo(
    () => fragments.find((f) => f.id === selectedFragmentId) ?? null,
    [fragments, selectedFragmentId]
  );

  const isVisible = phase === "rift";

  // Smooth HUD typography & callout leader-line fade-in/out synced with unified WebGL Rift opening
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    if (phase === "entering") {
      setMenuOpen(false);
      setEnteringFeedback(false);
      return;
    }

    if (phase === "rift" && prev !== "rift") {
      if (calloutSvgRef.current) {
        gsap.killTweensOf(calloutSvgRef.current);
        gsap.fromTo(
          calloutSvgRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.90, delay: 0.25, ease: "power2.out" }
        );
      }
      if (hudLayerRef.current) {
        gsap.killTweensOf(hudLayerRef.current);
        gsap.fromTo(
          hudLayerRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.85, delay: 0.16, ease: "power2.out" }
        );
      }
      return;
    }

    if (phase === "exiting" || phase === "idle") {
      setMenuOpen(false);
      if (hudLayerRef.current) {
        gsap.killTweensOf(hudLayerRef.current);
        gsap.to(hudLayerRef.current, { opacity: 0, duration: 0.18, ease: "power2.in" });
      }
      if (calloutSvgRef.current) {
        gsap.killTweensOf(calloutSvgRef.current);
        gsap.to(calloutSvgRef.current, { opacity: 0, duration: 0.16, ease: "power2.in" });
      }
    }
  }, [phase]);

  // Animate world title & subtitle and sync live fragments from backend when entering or switching worlds
  useEffect(() => {
    if (!activeWorld) return;
    setFragments(activeWorld.fragments);

    if (phase !== "entering" && phase !== "rift") return;

    setEnteringFeedback(false);
    setFragmentsError(null);

    if (phase === "rift" && hudLayerRef.current) {
      gsap.fromTo(
        hudLayerRef.current.querySelectorAll(".rift-animate"),
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.60,
          stagger: 0.06,
          ease: "power3.out",
          overwrite: "auto",
        }
      );
    }

    const controller = new AbortController();
    setLoadingFragments(true);

    fetchWorldFragments(activeWorld.dbId, {
      masque: false,
      signal: controller.signal,
    })
      .then((apiFragments) => {
        if (controller.signal.aborted) return;
        const mapped = mapApiFragmentsToSpecs(apiFragments, activeWorld.themeIndex);
        setFragments(mapped);
        onWorldFragmentsLoaded?.(activeWorld.id, mapped);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : "Impossible de charger les fragments";
        setFragmentsError(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingFragments(false);
        }
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorld?.dbId, phase === "entering" || phase === "rift"]);

  const handleReturn = useCallback(() => {
    if (phase !== "rift") return;
    setMenuOpen(false);
    onSelectFragment(null);
    onReturnToStage();
  }, [onReturnToStage, onSelectFragment, phase]);

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedFragmentId !== null) onSelectFragment(null);
        else if (menuOpen) setMenuOpen(false);
        else handleReturn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleReturn, isVisible, menuOpen, onSelectFragment, selectedFragmentId]);

  const handleEnterWorld = () => {
    onPulseRift();
    setEnteringFeedback(true);
    onEnterMuseum(selectedFragment?.slug);
  };

  if (!activeWorld) {
    return null;
  }

  return (
    <section
      data-transition-mode={transitionMode}
      style={{
        visibility: isVisible ? "visible" : "hidden",
      }}
      className={`pointer-events-none fixed inset-0 z-30 h-screen w-screen overflow-hidden ${
        isVisible ? "" : "opacity-0"
      }`}
      aria-label={`Dimensional rift view — ${activeWorld.title}`}
      aria-hidden={!isVisible}
    >
      {/* Precision SVG Callout Leader Lines */}
      <svg
        ref={calloutSvgRef}
        className="pointer-events-none absolute inset-0 z-10 h-full w-full opacity-0"
        viewBox="0 0 1440 810"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <filter id="dotGlow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <polyline
          points="248,182 518,182 604,230"
          fill="none"
          stroke="rgba(255,255,255,0.48)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <circle
          cx="604"
          cy="230"
          r="3.2"
          fill="rgba(255,255,255,0.92)"
          filter="url(#dotGlow)"
        />
        <circle
          cx="604"
          cy="230"
          r="7"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="0.9"
        />

        <polyline
          points="832,572 930,636 1168,636"
          fill="none"
          stroke="rgba(255,255,255,0.48)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <circle
          cx="832"
          cy="572"
          r="3.2"
          fill="rgba(255,255,255,0.92)"
          filter="url(#dotGlow)"
        />
        <circle
          cx="832"
          cy="572"
          r="7"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="0.9"
        />
      </svg>

      {/* Editorial DOM HUD Layer */}
      <div
        ref={hudLayerRef}
        className="pointer-events-none absolute inset-0 z-20 opacity-0 select-none"
      >
        {/* Top Navigation Bar */}
        <header className="flex items-center justify-between px-8 pt-7 sm:px-12 sm:pt-9">
          <button
            type="button"
            onClick={handleReturn}
            className="pointer-events-auto group flex items-center gap-3 text-[15px] font-medium tracking-[0.26em] text-white/92 transition-colors duration-300 hover:text-white focus:outline-none sm:text-[17px] cursor-pointer"
            aria-label="Return to My World main stage"
          >
            <span>MY WORLD</span>
            <span className="text-[11px] font-light tracking-[0.14em] text-white/45 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
              ← RETURN
            </span>
          </button>

          <nav className="pointer-events-auto flex items-center gap-7 sm:gap-9">
            <button
              type="button"
              onClick={() => setSoundOn((prev) => !prev)}
              className="font-serif text-[16px] italic tracking-[0.03em] text-white/75 transition-colors duration-300 hover:text-white focus:outline-none sm:text-[18px] cursor-pointer"
            >
              {soundOn ? "Sound · On" : "Sound"}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="font-serif text-[16px] italic tracking-[0.03em] text-white/88 transition-colors duration-300 hover:text-white focus:outline-none sm:text-[18px] cursor-pointer"
              aria-expanded={menuOpen}
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </nav>
        </header>

        {/* Upper-Left World Index & Title Callout */}
        <div
          className="rift-animate absolute left-[17.2%] top-[13.8%] max-w-[340px]"
          style={{ transform: "translateY(-4px)" }}
        >
          <p className="mb-1 text-[11px] font-normal tracking-[0.22em] text-white/65 sm:text-[12px]">
            {activeWorld.code}
          </p>
          <h1 className="font-display text-[26px] font-medium uppercase tracking-[0.14em] text-white drop-shadow-[0_0_24px_rgba(216,130,255,0.32)] sm:text-[34px]">
            {activeWorld.title}
          </h1>
        </div>

        {/* Lower-Right "Enter museum ↗" Callout */}
        <div className="rift-animate pointer-events-auto absolute left-[71.5%] top-[74.5%] sm:left-[72%]">
          <button
            type="button"
            onClick={handleEnterWorld}
            className="group flex items-center gap-2 font-serif text-[19px] italic tracking-[0.02em] text-white/92 transition-all duration-300 hover:text-white focus:outline-none sm:text-[23px] cursor-pointer"
          >
            <span className="transition-transform duration-300 group-hover:translate-x-0.5">
              {enteringFeedback
                ? "Entrée dans le musée…"
                : selectedFragment
                  ? `Entrer · ${selectedFragment.name}`
                  : "Entrer dans le musée"}
            </span>
            <span className="text-[16px] not-italic text-white/80 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 sm:text-[18px]">
              ↗
            </span>
          </button>
        </div>

        {/* Bottom-Left: Active World's Backend Fragments + Poetic Subtitle */}
        <div className="absolute bottom-7 left-8 sm:bottom-9 sm:left-12 flex flex-col gap-3 max-w-xl">
          {selectedFragment && (
            <div className="pointer-events-auto rounded-xl border border-white/15 bg-[#090414]/82 px-4 py-3.5 backdrop-blur-xl shadow-[0_18px_50px_rgba(0,0,0,0.65)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.22em] text-cyan-200/75">
                    Fragment · {selectedFragment.slug}
                  </p>
                  <h2 className="mt-0.5 font-[var(--font-space)] text-[15px] font-medium tracking-[0.08em] text-white">
                    {selectedFragment.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectFragment(null)}
                  className="text-white/50 transition-colors hover:text-white cursor-pointer px-1"
                  aria-label="Fermer le fragment"
                >
                  ×
                </button>
              </div>
              {selectedFragment.description && (
                <p className="mt-2 font-[var(--font-inter)] text-[13px] leading-relaxed text-white/75">
                  {selectedFragment.description}
                </p>
              )}
              <div className="mt-3 pt-2.5 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => onEnterMuseum(selectedFragment.slug)}
                  className="inline-flex items-center gap-1.5 font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-cyan-200/85 transition-colors hover:text-white cursor-pointer"
                >
                  <span>Explorer ce fragment dans le musée 3D</span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>
            </div>
          )}

          <div className="rift-animate pointer-events-auto flex flex-wrap items-center gap-2">
            <span className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.22em] text-white/45 mr-1">
              Fragments ({fragments.length})
            </span>

            {loadingFragments && fragments.length === 0 && (
              <span className="font-[var(--font-space)] text-[11px] tracking-[0.12em] text-white/50">
                Synchronisation…
              </span>
            )}

            {fragmentsError && (
              <span className="font-[var(--font-space)] text-[11px] tracking-[0.08em] text-rose-300/85">
                {fragmentsError}
              </span>
            )}

            {!loadingFragments && !fragmentsError && fragments.length === 0 && (
              <span className="font-serif text-[14px] italic text-white/50">
                Aucun fragment visible dans ce world
              </span>
            )}

            {fragments.map((frag, idx) => {
              const isSelected = frag.id === selectedFragmentId;
              const isHovered = frag.id === hoveredFragmentId;
              return (
                <button
                  key={frag.id}
                  type="button"
                  onClick={() => {
                    onSelectFragment(isSelected ? null : frag.id);
                  }}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-left transition-all duration-200 cursor-pointer backdrop-blur-md ${
                    isSelected
                      ? "border-cyan-300/70 bg-white/15 text-white shadow-[0_0_20px_rgba(56,189,248,0.28)]"
                      : isHovered
                        ? "border-fuchsia-300/60 bg-white/10 text-white"
                        : "border-white/15 bg-[#090414]/65 text-white/75 hover:border-white/35 hover:text-white"
                  }`}
                >
                  <span className="font-[var(--font-space)] text-[10px] tracking-[0.16em] text-cyan-200/70">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="font-[var(--font-space)] text-[11px] tracking-[0.1em]">
                    {frag.name}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="rift-animate font-serif text-[17px] italic tracking-[0.02em] text-white/82 sm:text-[20px]">
            {activeWorld.subtitle || activeWorld.slug}
          </p>
        </div>

        {/* Bottom-Right Subtle Return Pill */}
        <div className="pointer-events-auto absolute bottom-7 right-8 sm:bottom-9 sm:right-12">
          <button
            type="button"
            onClick={handleReturn}
            className="text-[11px] font-light tracking-[0.2em] uppercase text-white/45 transition-colors duration-300 hover:text-white/90 focus:outline-none cursor-pointer"
          >
            ← All Worlds
          </button>
        </div>
      </div>

      {/* Dedicated World-Switching Drawer Overlay (synced with backend worlds) */}
      {menuOpen && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-end bg-black/55 backdrop-blur-md">
          <div className="mr-6 w-full max-w-sm rounded-2xl border border-white/15 bg-[#090414]/92 p-7 shadow-[0_0_60px_rgba(168,55,255,0.28)] sm:mr-12">
            <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-[11px] tracking-[0.26em] uppercase text-white/55">
                Select Dimension ({worlds.length})
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="text-xs tracking-[0.18em] uppercase text-white/60 hover:text-white cursor-pointer"
              >
                Esc
              </button>
            </div>
            <ul className="space-y-2 max-h-72 overflow-y-auto">
              {worlds.map((w) => {
                const isActive = w.id === activeWorld.id;
                return (
                  <li key={w.dbId}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectWorld(w.id);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition-all duration-200 cursor-pointer ${
                        isActive
                          ? "border border-fuchsia-400/40 bg-fuchsia-500/15 text-white"
                          : "border border-transparent text-white/70 hover:border-white/10 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate text-sm font-medium uppercase tracking-[0.14em]">
                          {w.title}
                        </div>
                        <div className="truncate font-serif text-xs italic text-white/55">
                          {w.subtitle || w.slug}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] tracking-[0.2em] text-white/45">
                        {String(w.index + 1).padStart(2, "0")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={handleReturn}
              className="mt-6 w-full rounded-xl border border-white/15 py-2.5 text-xs tracking-[0.22em] uppercase text-white/80 transition-colors hover:border-white/35 hover:text-white cursor-pointer"
            >
              ← Return to Main Stage
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
