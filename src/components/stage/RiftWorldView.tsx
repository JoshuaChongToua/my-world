"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { PortalTransitionMode, TransitionPhase } from "@/lib/transitionConfig";
import { getWorldById, WORLDS } from "@/lib/worlds";

interface RiftWorldViewProps {
  /** Current state machine phase — pure transparent DOM HUD over the unified WebGL canvas */
  phase: TransitionPhase;
  worldId: string;
  transitionMode: PortalTransitionMode;
  onSelectWorld: (nextWorldId: string) => void;
  onReturnToStage: () => void;
  onPulseRift: () => void;
}

/**
 * Pure transparent DOM HUD & SVG callout overlay for the Dimensional Rift View.
 * Renders directly over the single continuous WebGL canvas in MyWorldScene ->
 * ZERO second canvas, ZERO opaque page cover, ZERO handoff freeze!
 */
export function RiftWorldView({
  phase,
  worldId,
  transitionMode,
  onSelectWorld,
  onReturnToStage,
  onPulseRift,
}: RiftWorldViewProps) {
  const hudLayerRef = useRef<HTMLDivElement>(null);
  const calloutSvgRef = useRef<SVGSVGElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [enteringFeedback, setEnteringFeedback] = useState(false);

  const prevPhaseRef = useRef<TransitionPhase>("idle");
  const activeWorld = getWorldById(worldId);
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

  // Animate world title & subtitle gently when switching dimensions via Menu
  useEffect(() => {
    if (phase !== "rift") return;
    setEnteringFeedback(false);

    if (hudLayerRef.current) {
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
  }, [worldId, phase]);

  const handleReturn = useCallback(() => {
    if (phase !== "rift") return;
    setMenuOpen(false);
    onReturnToStage();
  }, [onReturnToStage, phase]);

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (menuOpen) setMenuOpen(false);
        else handleReturn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleReturn, isVisible, menuOpen]);

  const handleEnterWorld = () => {
    onPulseRift();
    setEnteringFeedback(true);
    window.setTimeout(() => setEnteringFeedback(false), 1600);
  };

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
            className="pointer-events-auto group flex items-center gap-3 text-[15px] font-medium tracking-[0.26em] text-white/92 transition-colors duration-300 hover:text-white focus:outline-none sm:text-[17px]"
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
              className="font-serif text-[16px] italic tracking-[0.03em] text-white/75 transition-colors duration-300 hover:text-white focus:outline-none sm:text-[18px]"
            >
              {soundOn ? "Sound · On" : "Sound"}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="font-serif text-[16px] italic tracking-[0.03em] text-white/88 transition-colors duration-300 hover:text-white focus:outline-none sm:text-[18px]"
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
          <h1 className="font-display text-[26px] font-medium tracking-[0.14em] text-white drop-shadow-[0_0_24px_rgba(216,130,255,0.32)] sm:text-[34px]">
            {activeWorld.title}
          </h1>
        </div>

        {/* Lower-Right "Enter world ↗" Callout */}
        <div className="rift-animate pointer-events-auto absolute left-[71.5%] top-[74.5%] sm:left-[72%]">
          <button
            type="button"
            onClick={handleEnterWorld}
            className="group flex items-center gap-2 font-serif text-[19px] italic tracking-[0.02em] text-white/92 transition-all duration-300 hover:text-white focus:outline-none sm:text-[23px]"
          >
            <span className="transition-transform duration-300 group-hover:translate-x-0.5">
              {enteringFeedback ? "Opening dimension…" : "Enter world"}
            </span>
            <span className="text-[16px] not-italic text-white/80 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 sm:text-[18px]">
              ↗
            </span>
          </button>
        </div>

        {/* Bottom-Left Poetic Subtitle */}
        <div className="rift-animate absolute bottom-7 left-8 sm:bottom-9 sm:left-12">
          <p className="font-serif text-[17px] italic tracking-[0.02em] text-white/82 sm:text-[20px]">
            {activeWorld.subtitle}
          </p>
        </div>

        {/* Bottom-Right Subtle Return Pill */}
        <div className="pointer-events-auto absolute bottom-7 right-8 sm:bottom-9 sm:right-12">
          <button
            type="button"
            onClick={handleReturn}
            className="text-[11px] font-light tracking-[0.2em] uppercase text-white/45 transition-colors duration-300 hover:text-white/90 focus:outline-none"
          >
            ← All Worlds
          </button>
        </div>
      </div>

      {/* Dedicated World-Switching Drawer Overlay (ONLY place to switch worlds from Rift View) */}
      {menuOpen && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-end bg-black/55 backdrop-blur-md">
          <div className="mr-6 w-full max-w-sm rounded-2xl border border-white/15 bg-[#090414]/92 p-7 shadow-[0_0_60px_rgba(168,55,255,0.28)] sm:mr-12">
            <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-[11px] tracking-[0.26em] uppercase text-white/55">
                Select Dimension
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="text-xs tracking-[0.18em] uppercase text-white/60 hover:text-white"
              >
                Esc
              </button>
            </div>
            <ul className="space-y-2">
              {WORLDS.map((w) => {
                const isActive = w.id === activeWorld.id;
                return (
                  <li key={w.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectWorld(w.id);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition-all duration-200 ${
                        isActive
                          ? "border border-fuchsia-400/40 bg-fuchsia-500/15 text-white"
                          : "border border-transparent text-white/70 hover:border-white/10 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <div>
                        <div className="text-sm font-medium tracking-[0.14em]">{w.title}</div>
                        <div className="font-serif text-xs italic text-white/55">{w.subtitle}</div>
                      </div>
                      <span className="text-[11px] tracking-[0.2em] text-white/45">
                        0{w.index + 1}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={handleReturn}
              className="mt-6 w-full rounded-xl border border-white/15 py-2.5 text-xs tracking-[0.22em] uppercase text-white/80 transition-colors hover:border-white/35 hover:text-white"
            >
              ← Return to Main Stage
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
