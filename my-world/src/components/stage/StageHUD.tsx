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
}

export function StageHUD({
  visible,
  worldsCount,
  hoveredWorld,
  apiError,
  isSyncing = false,
  onRetrySync,
}: StageHUDProps) {
  const hudRef = useRef<HTMLDivElement>(null);
  const revealedOnceRef = useRef(false);

  // Sync HUD appearance cleanly with preloader exit and portal transitions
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
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-start px-6 py-6 sm:px-10 sm:py-8 md:px-14 md:py-9 will-change-transform"
      aria-label="Portal stage status"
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
    </div>
  );
}
