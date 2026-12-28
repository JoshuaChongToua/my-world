"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";

interface StageHUDProps {
  visible: boolean;
  onEnterClick?: () => void;
  onExploreClick?: () => void;
}

export function StageHUD({ visible, onEnterClick, onExploreClick }: StageHUDProps) {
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
      className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-end px-6 pb-6 sm:px-10 sm:pb-8 md:px-14 md:pb-9 will-change-transform"
      aria-label="Portal stage navigation cues"
      aria-hidden={!visible}
    >
      {/* Center region intentionally kept completely clear for future HTML/CSS typography overlay */}

      {/* Minimal Bottom HUD Bar matching reference composition */}
      <div className="grid grid-cols-3 items-end w-full">
        {/* Bottom-left: Explore */}
        <div className="flex justify-start">
          <button
            type="button"
            onClick={onExploreClick}
            tabIndex={visible ? 0 : -1}
            className={`hud-cue ${visible ? "pointer-events-auto" : "pointer-events-none"} group relative inline-flex items-center gap-2 py-1 text-[14px] sm:text-[15px] md:text-[16px] font-light tracking-[0.04em] text-white/85 transition-all duration-300 hover:text-white focus:outline-none cursor-pointer`}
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
