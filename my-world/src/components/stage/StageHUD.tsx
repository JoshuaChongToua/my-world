"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import type { WorldItem } from "@/lib/worlds";

interface StageHUDProps {
  visible: boolean;
  worldsCount: number;
  hoveredWorld: WorldItem | null;
  apiError: string | null;
  isSyncing?: boolean;
  onRetrySync?: () => void;
  onEnterClick?: () => void;
  onExploreClick?: () => void;
}

export function StageHUD({
  visible,
  worldsCount,
  hoveredWorld,
  apiError,
  isSyncing = false,
  onRetrySync,
  onEnterClick,
  onExploreClick,
}: StageHUDProps) {
  const hudRef = useRef<HTMLDivElement>(null);
  const revealedOnceRef = useRef(false);

  // Sync HUD appearance cleanly with preloader exit and portal dive/emerge transitions
  useEffect(() => {
    const el = hudRef.current;
    if (!el) return;

    if (!visible) {
      if (!revealedOnceRef.current) {
        gsap.set(el, { opacity: 0 });
      } else {
        gsap.to(el, {
          opacity: 0,
          scale: 1.06,
          filter: "blur(6px)",
          duration: 0.48,
          ease: "power2.in",
          overwrite: "auto",
        });
      }
      return;
    }

    if (!revealedOnceRef.current) {
      revealedOnceRef.current = true;
      gsap.set(el, { opacity: 1, scale: 1, filter: "blur(0px)" });
      gsap.fromTo(
        el.querySelectorAll(".hud-cue"),
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          stagger: 0.12,
          delay: 0.25,
          ease: "power3.out",
          overwrite: "auto",
        }
      );
    } else {
      gsap.to(el, {
        opacity: 1,
        scale: 1,
        filter: "blur(0px)",
        duration: 0.65,
        delay: 0.22,
        ease: "power3.out",
        overwrite: "auto",
      });
    }
  }, [visible]);

  return (
    <div
      ref={hudRef}
      style={{ opacity: 0 }}
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 md:px-14 md:py-9 will-change-transform"
      aria-label="Portal stage navigation cues"
      aria-hidden={!visible}
    >
      {/* Top Status & Hovered World Metadata */}
      <div className="flex items-start justify-between gap-4 w-full min-h-[44px]">
        <div className="min-w-0">
          {hoveredWorld && (
            <div className="transition-all duration-300">
              <p className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.24em] text-cyan-200/75">
                {hoveredWorld.code} · {hoveredWorld.fragments.length}{" "}
                {hoveredWorld.fragments.length > 1 ? "fragments" : "fragment"}
              </p>
              <p className="mt-0.5 font-[var(--font-space)] text-[18px] sm:text-[21px] font-medium uppercase tracking-[0.14em] text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.85)]">
                {hoveredWorld.title}
              </p>
              {hoveredWorld.subtitle && (
                <p className="font-[var(--font-serif)] italic text-[15px] text-white/75">
                  {hoveredWorld.subtitle}
                </p>
              )}
            </div>
          )}
        </div>

        {(apiError || worldsCount === 0) && (
          <div
            className={`${visible ? "pointer-events-auto" : "pointer-events-none"} flex items-center gap-3 rounded-full border border-white/15 bg-[#070412]/80 px-4 py-2 backdrop-blur-md`}
          >
            <span className="font-[var(--font-space)] text-[11px] tracking-[0.1em] text-white/80">
              {apiError
                ? `API hors ligne : ${apiError}`
                : "Aucun world trouvé dans l'API"}
            </span>
            {onRetrySync && (
              <button
                type="button"
                onClick={onRetrySync}
                disabled={isSyncing}
                className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.18em] text-cyan-300 transition-colors hover:text-white disabled:opacity-50 cursor-pointer"
              >
                {isSyncing ? "Sync…" : "Réessayer"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Minimal Bottom HUD Bar matching reference composition */}
      <div className="grid grid-cols-3 items-end w-full">
        {/* Bottom-left: Explore */}
        <div className="flex justify-start">
          <button
            type="button"
            onClick={onExploreClick}
            disabled={worldsCount === 0}
            tabIndex={visible && worldsCount > 0 ? 0 : -1}
            className={`hud-cue ${visible && worldsCount > 0 ? "pointer-events-auto" : "pointer-events-none"} group relative inline-flex items-center gap-2 py-1 text-[14px] sm:text-[15px] md:text-[16px] font-light tracking-[0.04em] text-white/85 transition-all duration-300 hover:text-white disabled:opacity-35 focus:outline-none cursor-pointer`}
          >
            <span className="transition-all duration-300 group-hover:drop-shadow-[0_0_10px_rgba(125,211,252,0.75)]">
              Explore
            </span>
          </button>
        </div>

        {/* Bottom-center: Enter (underlined) */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onEnterClick}
            tabIndex={visible ? 0 : -1}
            className={`hud-cue ${visible ? "pointer-events-auto" : "pointer-events-none"} group relative flex flex-col items-center py-0.5 text-[18px] sm:text-[20px] md:text-[22px] font-light tracking-[0.04em] text-white/92 transition-all duration-300 hover:text-white focus:outline-none cursor-pointer`}
          >
            <span className="transition-all duration-300 group-hover:tracking-[0.08em] group-hover:drop-shadow-[0_0_14px_rgba(232,121,249,0.75)]">
              Enter
            </span>
            <span className="mt-1.5 block h-[1px] w-14 sm:w-16 bg-white/80 transition-all duration-300 group-hover:w-20 group-hover:bg-gradient-to-r group-hover:from-cyan-300 group-hover:via-white group-hover:to-fuchsia-400 group-hover:shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
          </button>
        </div>

        {/* Bottom-right: Scroll with vertical indicator line */}
        <div className="flex justify-end">
          <div
            className={`hud-cue ${visible ? "pointer-events-auto" : "pointer-events-none"} group inline-flex items-end gap-3.5 text-[14px] sm:text-[15px] md:text-[16px] font-light tracking-[0.04em] text-white/85 transition-colors duration-300 hover:text-white`}
          >
            <span className="pb-0.5 transition-all duration-300 group-hover:drop-shadow-[0_0_10px_rgba(167,139,250,0.75)]">
              Scroll
            </span>
            <span
              className="relative block h-11 sm:h-12 w-[1px] overflow-hidden bg-white/35"
              aria-hidden="true"
            >
              <span className="scroll-indicator-beam absolute left-0 top-0 block h-5 w-full bg-gradient-to-b from-white via-cyan-200 to-transparent" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
