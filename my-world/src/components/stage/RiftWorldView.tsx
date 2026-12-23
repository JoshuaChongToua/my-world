"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { RiftScene } from "@/lib/webgl/RiftScene";
import { getWorldById, WORLDS } from "@/lib/worlds";

interface RiftWorldViewProps {
  worldId: string;
  onSelectWorld: (nextWorldId: string) => void;
  onReturnToStage: () => void;
  onRiftReady?: () => void;
}

export function RiftWorldView({
  worldId,
  onSelectWorld,
  onReturnToStage,
  onRiftReady,
}: RiftWorldViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RiftScene | null>(null);
  const textGroupRef = useRef<HTMLDivElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [enteringFeedback, setEnteringFeedback] = useState(false);
  const isReturningRef = useRef(false);
  const readyCalledRef = useRef(false);

  const activeWorld = getWorldById(worldId);

  // Mount WebGL RiftScene with StrictMode-safe GSAP context and guaranteed reveal
  useEffect(() => {
    const container = canvasHostRef.current;
    const root = rootRef.current;
    if (!container) return;

    isReturningRef.current = false;
    readyCalledRef.current = false;

    let scene: RiftScene | null = null;
    try {
      scene = new RiftScene(container, worldId);
      sceneRef.current = scene;
    } catch {
      sceneRef.current = null;
    }

    const notifyReady = () => {
      if (readyCalledRef.current) return;
      readyCalledRef.current = true;
      onRiftReady?.();
    };

    const ctx = gsap.context(() => {
      if (root) {
        gsap.fromTo(
          root,
          { opacity: 0, scale: 1.05 },
          {
            opacity: 1,
            scale: 1,
            duration: 0.54,
            ease: "power3.out",
            onComplete: notifyReady,
          }
        );
      } else {
        notifyReady();
      }
    }, rootRef);

    // Safety fallback in case entrance animation is interrupted
    const readyTimer = window.setTimeout(notifyReady, 700);

    return () => {
      window.clearTimeout(readyTimer);
      ctx.revert();
      scene?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update WebGL scene & editorial HUD when switching worlds via the Menu
  useEffect(() => {
    sceneRef.current?.setWorld(worldId);
    setEnteringFeedback(false);

    if (textGroupRef.current) {
      gsap.fromTo(
        textGroupRef.current.querySelectorAll(".rift-animate"),
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.65,
          stagger: 0.06,
          ease: "power3.out",
          overwrite: "auto",
        }
      );
    }
  }, [worldId]);

  const handleReturn = useCallback(() => {
    if (isReturningRef.current) return;
    isReturningRef.current = true;
    setMenuOpen(false);

    const root = rootRef.current;
    let returned = false;
    const finishReturn = () => {
      if (returned) return;
      returned = true;
      onReturnToStage();
    };

    // Anti-freeze safety guarantee for return transition
    window.setTimeout(finishReturn, 550);

    if (root) {
      gsap.killTweensOf(root);
      gsap.to(root, {
        opacity: 0,
        scale: 0.94,
        duration: 0.38,
        ease: "power2.in",
        onComplete: finishReturn,
      });
    } else {
      finishReturn();
    }
  }, [onReturnToStage]);

  // Escape key closes Menu or returns cleanly to the 4-portal stage
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (menuOpen) setMenuOpen(false);
        else handleReturn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleReturn, menuOpen]);

  const handleEnterWorld = () => {
    sceneRef.current?.pulseRift();
    setEnteringFeedback(true);
    window.setTimeout(() => setEnteringFeedback(false), 1600);
  };

  return (
    <section
      ref={rootRef}
      className="fixed inset-0 z-30 h-screen w-screen overflow-hidden bg-[#020106]"
      aria-label={`Dimensional rift view — ${activeWorld.title}`}
    >
      {/* Full-Viewport WebGL Rift Layer */}
      <div ref={canvasHostRef} className="absolute inset-0 z-0 h-full w-full" />

      {/* Subtle Edge Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 54%, rgba(2,1,6,0.52) 100%)",
        }}
        aria-hidden="true"
      />

      {/* Precision SVG Callout Leader Lines matching the Rift View reference */}
      <svg
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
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

        {/* Upper-left callout line: horizontal rule under title -> diagonal to rift upper-left lip */}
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

        {/* Lower-right callout line: rift lower-right lip -> diagonal -> horizontal rule under "Enter world" */}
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
        ref={textGroupRef}
        className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 md:px-14 md:py-10"
      >
        {/* Top Bar: MY WORLD (return trigger) & Sound / Menu */}
        <header className="flex items-center justify-between w-full">
          <button
            type="button"
            onClick={handleReturn}
            className="pointer-events-auto group inline-flex items-center gap-2.5 text-left font-[var(--font-space)] text-[13px] sm:text-[14px] font-normal uppercase tracking-[0.28em] text-white/90 transition-all duration-300 hover:text-white focus:outline-none cursor-pointer"
            title="Retour aux 4 portails"
          >
            <span className="transition-all duration-300 group-hover:drop-shadow-[0_0_12px_rgba(125,211,252,0.75)]">
              MY WORLD
            </span>
            <span className="text-[11px] tracking-[0.14em] text-white/45 opacity-0 -translate-x-1 transition-all duration-300 group-hover:opacity-100 group-hover:translate-x-0">
              ← Portals
            </span>
          </button>

          <nav className="pointer-events-auto flex items-center gap-7 sm:gap-9">
            <button
              type="button"
              onClick={() => setSoundOn((prev) => !prev)}
              className="font-[var(--font-serif)] italic text-[17px] sm:text-[18px] tracking-[0.03em] text-white/80 transition-colors duration-300 hover:text-white focus:outline-none cursor-pointer"
            >
              {soundOn ? "Sound · On" : "Sound"}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="font-[var(--font-serif)] italic text-[17px] sm:text-[18px] tracking-[0.03em] text-white/85 transition-colors duration-300 hover:text-white focus:outline-none cursor-pointer"
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </nav>
        </header>

        {/* Upper-left World Callout Metadata */}
        <div
          className="rift-animate pointer-events-none absolute"
          style={{ left: "17.2%", top: "14.4%" }}
        >
          <p className="font-[var(--font-space)] text-[10px] sm:text-[11px] font-normal uppercase tracking-[0.24em] text-white/65">
            {activeWorld.code}
          </p>
          <h1 className="mt-1 font-[var(--font-space)] text-[22px] sm:text-[28px] md:text-[34px] font-medium uppercase leading-none tracking-[0.12em] text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.65)]">
            {activeWorld.title}
          </h1>
        </div>

        {/* Lower-right Enter World CTA */}
        <div
          className="rift-animate pointer-events-auto absolute"
          style={{ left: "71.5%", top: "73.2%" }}
        >
          <button
            type="button"
            onClick={handleEnterWorld}
            className="group inline-flex items-center gap-2.5 font-[var(--font-serif)] italic text-[19px] sm:text-[22px] md:text-[24px] font-normal tracking-[0.02em] text-white/90 transition-all duration-300 hover:text-white focus:outline-none cursor-pointer"
          >
            <span className="transition-all duration-300 group-hover:drop-shadow-[0_0_14px_rgba(232,121,249,0.7)]">
              {enteringFeedback ? "Rift Resonating" : "Enter world"}
            </span>
            <span
              className="inline-block text-[16px] sm:text-[18px] not-italic text-white/80 transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-cyan-200"
              aria-hidden="true"
            >
              ↗
            </span>
          </button>
        </div>

        {/* Bottom-left Editorial Subtitle + Subtle Back Control */}
        <footer className="flex items-end justify-between w-full">
          <p className="rift-animate font-[var(--font-serif)] italic text-[17px] sm:text-[19px] md:text-[21px] font-light tracking-[0.02em] text-white/85 drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)]">
            {activeWorld.subtitle}
          </p>

          <button
            type="button"
            onClick={handleReturn}
            className="pointer-events-auto font-[var(--font-space)] text-[11px] uppercase tracking-[0.22em] text-white/45 transition-colors duration-300 hover:text-white/90 focus:outline-none cursor-pointer"
          >
            ← All Worlds
          </button>
        </footer>
      </div>

      {/* Dedicated HUD Menu for switching between the 4 worlds or returning home */}
      {menuOpen && (
        <div className="pointer-events-auto absolute right-6 top-16 sm:right-10 sm:top-20 md:right-14 z-40 w-64 rounded-xl border border-white/15 bg-[#070412]/85 p-4 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.75)]">
          <p className="mb-3 font-[var(--font-space)] text-[10px] uppercase tracking-[0.24em] text-white/45">
            Select Dimension
          </p>
          <div className="flex flex-col gap-1.5">
            {WORLDS.map((w) => {
              const isActive = w.id === activeWorld.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    onSelectWorld(w.id);
                    setMenuOpen(false);
                  }}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-left transition-all duration-200 cursor-pointer ${
                    isActive
                      ? "bg-white/12 text-white"
                      : "text-white/65 hover:bg-white/6 hover:text-white"
                  }`}
                >
                  <span className="font-[var(--font-space)] text-[12px] tracking-[0.12em]">
                    {w.title}
                  </span>
                  <span className="font-[var(--font-space)] text-[10px] tracking-[0.16em] text-white/45">
                    0{w.index + 1}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={handleReturn}
              className="w-full rounded-lg px-3 py-2 text-left font-[var(--font-serif)] italic text-[15px] text-cyan-200/85 transition-colors hover:bg-white/6 hover:text-white cursor-pointer"
            >
              ← Return to Main Stage
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
