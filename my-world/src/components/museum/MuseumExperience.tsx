"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import gsap from "gsap";
import { fetchWorldBySlug } from "@/lib/api/worlds";
import { fetchWorldFragments } from "@/lib/api/fragments";
import { resolveFragmentMedia } from "@/lib/media/resolveFragmentMedia";
import { MuseumScene } from "@/lib/museum/MuseumScene";
import {
  mapApiFragmentsToMuseumItems,
  MuseumFragmentItem,
  MuseumWorldData,
  ProximityTarget,
} from "@/lib/museum/types";
import { resolveWorldPalette } from "@/lib/worlds";
import { MuseumHUD } from "./MuseumHUD";

interface MuseumExperienceProps {
  worldSlug: string;
}

export function MuseumExperience({ worldSlug }: MuseumExperienceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialFragmentSlug = searchParams.get("fragment");

  const canvasHostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MuseumScene | null>(null);
  const airlockRef = useRef<HTMLDivElement>(null);
  const airlockSlitRef = useRef<HTMLDivElement>(null);
  const isExitingRef = useRef(false);

  const [world, setWorld] = useState<MuseumWorldData | null>(null);
  const [fragments, setFragments] = useState<MuseumFragmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [proximityTarget, setProximityTarget] = useState<ProximityTarget | null>(null);
  const [focusedFragment, setFocusedFragment] = useState<MuseumFragmentItem | null>(null);

  // 1. Load World metadata + ALL its fragments (including masked ones for locked plinth shader!)
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchWorldBySlug(worldSlug, controller.signal)
      .then(async (apiWorld) => {
        if (controller.signal.aborted) return;
        const apiFragments = await fetchWorldFragments(apiWorld.id, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const palette = resolveWorldPalette(apiWorld.slug, apiWorld.id);
        setWorld({
          id: apiWorld.id,
          slug: apiWorld.slug,
          title: apiWorld.title,
          subtitle: apiWorld.subtitle?.trim() ?? "",
          primaryColor: palette.primaryColor,
          secondaryColor: palette.secondaryColor,
        });
        setFragments(
          mapApiFragmentsToMuseumItems(apiFragments, (frag) =>
            resolveFragmentMedia({
              slug: frag.slug,
              world_id: frag.world_id,
              media_url: frag.media_url,
            })
          )
        );
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : "Impossible de charger ce musée 3D";
        setError(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [worldSlug, reloadTick]);

  // Smooth rift-airlock return to the parent World's Rift View
  const handleExitMuseum = useCallback(() => {
    if (isExitingRef.current) return;
    isExitingRef.current = true;

    const targetUrl = `/?world=${encodeURIComponent(worldSlug)}`;
    const overlay = airlockRef.current;
    const slit = airlockSlitRef.current;

    if (!overlay) {
      router.push(targetUrl);
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        router.push(targetUrl);
      },
    });

    tl.set(overlay, { pointerEvents: "auto", display: "flex" });
    if (slit) {
      tl.fromTo(
        slit,
        { scaleX: 1.8, scaleY: 0.75, opacity: 0 },
        { scaleX: 0.14, scaleY: 1.15, opacity: 1, duration: 0.34, ease: "power3.in" },
        0
      );
    }
    tl.to(overlay, { opacity: 1, duration: 0.42, ease: "power2.inOut" }, 0);
  }, [router, worldSlug]);

  // 2. Mount dedicated Three.js MuseumScene once data is ready + complete cleanup on unmount
  useEffect(() => {
    if (!world || loading || error) return;
    const container = canvasHostRef.current;
    if (!container) return;

    isExitingRef.current = false;
    setProximityTarget(null);
    setFocusedFragment(null);

    const scene = new MuseumScene(
      container,
      world,
      fragments,
      {
        onReady: () => {
          const overlay = airlockRef.current;
          const slit = airlockSlitRef.current;
          if (!overlay) return;
          const tl = gsap.timeline({
            onComplete: () => {
              gsap.set(overlay, { display: "none", pointerEvents: "none" });
            },
          });
          if (slit) {
            tl.fromTo(
              slit,
              { scaleX: 0.08, scaleY: 1.1, opacity: 1 },
              { scaleX: 2.6, scaleY: 0.9, opacity: 0, duration: 0.65, ease: "power3.out" },
              0.04
            );
          }
          tl.to(overlay, { opacity: 0, duration: 0.72, ease: "power2.out" }, 0.12);
        },
        onProximityChange: (target) => {
          setProximityTarget(target);
        },
        onFocusChange: (frag) => {
          setFocusedFragment(frag);
        },
        onRequestExit: () => {
          handleExitMuseum();
        },
      },
      initialFragmentSlug
    );
    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [world, fragments, loading, error, handleExitMuseum, initialFragmentSlug]);

  const handleInspectProximity = useCallback(() => {
    sceneRef.current?.interactWithNearest();
  }, []);

  const handleCloseFocus = useCallback(() => {
    sceneRef.current?.clearFocus();
  }, []);

  const handleSelectFragment = useCallback((fragmentId: number) => {
    sceneRef.current?.focusFragmentById(fragmentId);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#03020a]">
      {/* Dedicated Full-Viewport 3D Museum Canvas */}
      <div
        ref={canvasHostRef}
        className="fixed inset-0 z-0 h-full w-full"
        aria-label={`Musée 3D navigable — ${world?.title ?? worldSlug}`}
      />

      {/* Soft peripheral atmospheric vignette */}
      <div
        className="pointer-events-none fixed inset-0 z-[5]"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(0,0,0,0) 58%, rgba(2,1,8,0.52) 100%)",
        }}
        aria-hidden="true"
      />

      {/* Museum HUD */}
      {world && !loading && !error && (
        <MuseumHUD
          world={world}
          fragments={fragments}
          proximityTarget={proximityTarget}
          focusedFragment={focusedFragment}
          onInspectProximity={handleInspectProximity}
          onCloseFocus={handleCloseFocus}
          onSelectFragment={handleSelectFragment}
          onExitMuseum={handleExitMuseum}
        />
      )}

      {/* Error State Overlay */}
      {error && !loading && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#03020a]/95 px-6">
          <div className="max-w-md rounded-2xl border border-white/15 bg-[#090414]/92 p-7 text-center shadow-[0_24px_70px_rgba(0,0,0,0.8)]">
            <p className="font-[var(--font-space)] text-[11px] uppercase tracking-[0.24em] text-rose-300/85">
              Musée indisponible
            </p>
            <h1 className="mt-2 font-[var(--font-space)] text-[20px] uppercase tracking-[0.12em] text-white">
              {worldSlug}
            </h1>
            <p className="mt-2 font-[var(--font-inter)] text-[13px] text-white/70">
              {error}
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setReloadTick((v) => v + 1)}
                className="rounded-full border border-cyan-300/50 bg-cyan-400/12 px-5 py-2 font-[var(--font-space)] text-[11px] uppercase tracking-[0.2em] text-cyan-200 transition-colors hover:bg-cyan-400/20 cursor-pointer"
              >
                Réessayer
              </button>
              <button
                type="button"
                onClick={() => router.push("/")}
                className="rounded-full border border-white/15 px-5 py-2 font-[var(--font-space)] text-[11px] uppercase tracking-[0.2em] text-white/75 transition-colors hover:border-white/35 hover:text-white cursor-pointer"
              >
                ← Retour
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rift Airlock Transition Overlay (Seamless entry & exit with violet/magenta/cyan slit) */}
      <div
        ref={airlockRef}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#020106]"
        aria-hidden="true"
      >
        <div
          ref={airlockSlitRef}
          className="h-[62vh] w-[140px] rounded-full blur-xl"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(255,245,255,0.95) 0%, rgba(217,70,239,0.78) 38%, rgba(56,189,248,0.45) 68%, rgba(2,1,6,0) 100%)",
          }}
        />
        {loading && (
          <p className="absolute bottom-14 font-[var(--font-space)] text-[11px] uppercase tracking-[0.28em] text-white/65">
            Ouverture de la galerie…
          </p>
        )}
      </div>
    </main>
  );
}
