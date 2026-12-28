"use client";

import type {
  MuseumFragmentItem,
  MuseumWorldData,
  ProximityTarget,
} from "@/lib/museum/types";

interface MuseumHUDProps {
  world: MuseumWorldData;
  fragments: MuseumFragmentItem[];
  proximityTarget: ProximityTarget | null;
  focusedFragment: MuseumFragmentItem | null;
  onInspectProximity: () => void;
  onCloseFocus: () => void;
  onSelectFragment: (fragmentId: number) => void;
  onExitMuseum: () => void;
}

export function MuseumHUD({
  world,
  fragments,
  proximityTarget,
  focusedFragment,
  onInspectProximity,
  onCloseFocus,
  onSelectFragment,
  onExitMuseum,
}: MuseumHUDProps) {
  const lockedCount = fragments.filter((f) => f.masque).length;
  const focusedIdx = focusedFragment
    ? fragments.findIndex((f) => f.id === focusedFragment.id)
    : -1;

  const handleStepFragment = (delta: number) => {
    if (fragments.length === 0 || focusedIdx === -1) return;
    const nextIdx = (focusedIdx + delta + fragments.length) % fragments.length;
    onSelectFragment(fragments[nextIdx].id);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 select-none">
      {/* Top Bar: World Metadata & Exit CTA */}
      <header className="flex items-start justify-between gap-4 w-full">
        <div className="pointer-events-auto">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
            <span className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.26em] text-cyan-200/80">
              Musée 3D · {fragments.length}{" "}
              {fragments.length > 1 ? "fragments" : "fragment"}
              {lockedCount > 0
                ? ` · ${lockedCount} ${lockedCount > 1 ? "scellés" : "scellé"}`
                : ""}
            </span>
          </div>
          <h1 className="mt-1 font-[var(--font-space)] text-[20px] sm:text-[26px] font-medium uppercase tracking-[0.16em] text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.85)]">
            {world.title}
          </h1>
          {world.subtitle && (
            <p className="font-[var(--font-serif)] italic text-[15px] text-white/68">
              {world.subtitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onExitMuseum}
          className="pointer-events-auto group inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#070412]/75 px-4 py-2 font-[var(--font-space)] text-[11px] uppercase tracking-[0.2em] text-white/85 backdrop-blur-xl transition-all duration-300 hover:border-cyan-300/50 hover:text-white hover:shadow-[0_0_24px_rgba(56,189,248,0.25)] cursor-pointer"
        >
          <span>← Quitter le musée</span>
        </button>
      </header>

      {/* Center: Empty Gallery Notice if 0 fragments */}
      {fragments.length === 0 && (
        <div className="mx-auto rounded-2xl border border-white/12 bg-[#070412]/78 px-6 py-4 text-center backdrop-blur-xl">
          <p className="font-[var(--font-space)] text-[12px] uppercase tracking-[0.2em] text-white/75">
            Galerie silencieuse
          </p>
          <p className="mt-1 font-[var(--font-serif)] italic text-[16px] text-white/60">
            Ce monde ne contient pas encore de fragments exposés.
          </p>
        </div>
      )}

      {/* Focused Fragment Cartel Drawer (Right-Aligned so 3D artwork stays centered & clear) */}
      {focusedFragment && (
        <aside
          className="pointer-events-auto ml-auto my-auto w-full max-w-sm rounded-2xl border border-white/15 bg-[#070412]/86 p-6 backdrop-blur-xl shadow-[0_24px_70px_rgba(0,0,0,0.78)]"
          aria-label={`Cartel du fragment ${focusedFragment.name}`}
        >
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
            <div>
              <p className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.24em] text-cyan-200/75">
                Fragment {String(focusedFragment.index + 1).padStart(2, "0")} /{" "}
                {String(fragments.length).padStart(2, "0")} · {focusedFragment.slug}
              </p>
              <h2 className="mt-1 font-[var(--font-space)] text-[19px] font-medium tracking-[0.08em] text-white">
                {focusedFragment.masque ? "Fragment scellé" : focusedFragment.name}
              </h2>
            </div>

            <button
              type="button"
              onClick={onCloseFocus}
              className="rounded-lg border border-white/10 px-2 py-1 font-[var(--font-space)] text-[11px] text-white/60 transition-colors hover:border-white/30 hover:text-white cursor-pointer"
              aria-label="Fermer l'inspection"
            >
              ✕
            </button>
          </div>

          {focusedFragment.masque ? (
            <div className="mt-4 space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/35 bg-fuchsia-500/12 px-3 py-1">
                <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
                <span className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-fuchsia-200">
                  Verrouillé · Masqué
                </span>
              </div>
              <p className="font-[var(--font-inter)] text-[13px] leading-relaxed text-white/70">
                Ce fragment est actuellement scellé dans la base de données (
                <code className="text-fuchsia-200/90">masque = true</code>). Son contenu
                visuel et ses détails restent voilés jusqu&apos;à son déverrouillage.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="font-[var(--font-inter)] text-[14px] leading-relaxed text-white/82">
                {focusedFragment.description ||
                  "Aucune description enregistrée pour ce fragment."}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <span className="rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 font-[var(--font-space)] text-[10px] uppercase tracking-[0.18em] text-white/55">
                  {focusedFragment.media.kind === "image"
                    ? "Archive locale"
                    : "Projection shader"}
                </span>
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3.5">
            {fragments.length > 1 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStepFragment(-1)}
                  className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[11px] text-white/70 transition-colors hover:border-white/35 hover:text-white cursor-pointer"
                >
                  ← Préc.
                </button>
                <button
                  type="button"
                  onClick={() => handleStepFragment(1)}
                  className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[11px] text-white/70 transition-colors hover:border-white/35 hover:text-white cursor-pointer"
                >
                  Suiv. →
                </button>
              </div>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={onCloseFocus}
              className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-cyan-200/80 transition-colors hover:text-white cursor-pointer"
            >
              Échap / Continuer
            </button>
          </div>
        </aside>
      )}

      {/* Bottom Bar: Proximity Cartel Prompt + Subtle Controls Hint */}
      <footer className="flex flex-col items-center gap-3 w-full">
        {!focusedFragment && proximityTarget && (
          <button
            type="button"
            onClick={onInspectProximity}
            className="pointer-events-auto group flex items-center gap-3.5 rounded-2xl border border-white/20 bg-[#080416]/82 px-5 py-3 backdrop-blur-xl shadow-[0_14px_45px_rgba(0,0,0,0.7)] transition-all duration-200 hover:border-cyan-300/60 hover:bg-[#0c0720]/90 cursor-pointer"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-300/45 bg-cyan-400/12 font-[var(--font-space)] text-[12px] font-medium text-cyan-200">
              E
            </span>
            <div className="text-left">
              {proximityTarget.kind === "exit-portal" ? (
                <>
                  <p className="font-[var(--font-space)] text-[11px] uppercase tracking-[0.22em] text-fuchsia-200/85">
                    Portail de sortie
                  </p>
                  <p className="font-[var(--font-serif)] italic text-[16px] text-white">
                    Revenir à la vue du monde
                  </p>
                </>
              ) : (
                <>
                  <p className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.22em] text-cyan-200/80">
                    {proximityTarget.fragment.masque
                      ? "Fragment scellé · Appuyer sur E ou cliquer"
                      : `Fragment ${String(proximityTarget.fragment.index + 1).padStart(2, "0")} · Appuyer sur E ou cliquer`}
                  </p>
                  <p className="font-[var(--font-space)] text-[14px] font-medium tracking-[0.08em] text-white">
                    {proximityTarget.fragment.masque
                      ? "Œuvre verrouillée"
                      : proximityTarget.fragment.name}
                  </p>
                  {!proximityTarget.fragment.masque &&
                    proximityTarget.fragment.description && (
                      <p className="max-w-xs truncate font-[var(--font-serif)] italic text-[13px] text-white/65">
                        {proximityTarget.fragment.description}
                      </p>
                    )}
                </>
              )}
            </div>
          </button>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 w-full text-white/50">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em]">
            <span>ZQSD / WASD / Flèches : marcher</span>
            <span className="text-white/25">·</span>
            <span>Glisser : orienter la caméra</span>
            <span className="text-white/25">·</span>
            <span>E / Clic : examiner</span>
          </div>

          <span className="font-[var(--font-serif)] italic text-[14px] text-white/45">
            Portail de sortie derrière l&apos;entrée
          </span>
        </div>
      </footer>
    </div>
  );
}
