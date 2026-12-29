"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api/client";
import { ApiUser, logoutAdmin } from "@/lib/api/auth";
import {
  ApiWorld,
  createWorld,
  deleteWorld,
  deleteWorldMedia,
  fetchWorlds,
  updateWorld,
  uploadWorldMedia,
} from "@/lib/api/worlds";
import {
  ApiFragment,
  createFragment,
  deleteFragment,
  deleteFragmentMedia,
  updateFragment,
  uploadFragmentMedia,
} from "@/lib/api/fragments";
import { resolveFragmentMedia } from "@/lib/media/resolveFragmentMedia";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE_EXT_REGEX = /\.(?:jpe?g|png|webp|gif|avif)(?:\?.*)?$/i;
const ACCEPT_MEDIA =
  ".jpg,.jpeg,.png,.webp,.gif,.avif,.mp4,.webm,.glb,.gltf,.mp3,.wav,.pdf";

function toSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isImageUrl(url: string | null | undefined): boolean {
  return Boolean(url && IMAGE_EXT_REGEX.test(url));
}

interface AdminDashboardProps {
  user: ApiUser;
  onSessionExpired: (message: string) => void;
  onLoggedOut: () => void;
}

export function AdminDashboard({
  user,
  onSessionExpired,
  onLoggedOut,
}: AdminDashboardProps) {
  const [worlds, setWorlds] = useState<ApiWorld[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWorldId, setSelectedWorldId] = useState<number | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // World form state
  const [worldFormOpen, setWorldFormOpen] = useState(false);
  const [editingWorldId, setEditingWorldId] = useState<number | null>(null);
  const [worldTitle, setWorldTitle] = useState("");
  const [worldSlug, setWorldSlug] = useState("");
  const [worldSlugTouched, setWorldSlugTouched] = useState(false);
  const [worldSubtitle, setWorldSubtitle] = useState("");
  const [worldMasque, setWorldMasque] = useState(false);
  const [worldFile, setWorldFile] = useState<File | null>(null);
  const [worldSaving, setWorldSaving] = useState(false);
  const [worldFormError, setWorldFormError] = useState<string | null>(null);

  // Fragment form state
  const [fragmentFormOpen, setFragmentFormOpen] = useState(false);
  const [editingFragmentId, setEditingFragmentId] = useState<number | null>(null);
  const [fragWorldId, setFragWorldId] = useState<number>(0);
  const [fragName, setFragName] = useState("");
  const [fragSlug, setFragSlug] = useState("");
  const [fragSlugTouched, setFragSlugTouched] = useState(false);
  const [fragDescription, setFragDescription] = useState("");
  const [fragMasque, setFragMasque] = useState(false);
  const [fragFile, setFragFile] = useState<File | null>(null);
  const [fragSaving, setFragSaving] = useState(false);
  const [fragFormError, setFragFormError] = useState<string | null>(null);

  const loadWorlds = useCallback(async () => {
    setLoading(true);
    setGlobalError(null);
    try {
      const data = await fetchWorlds();
      setWorlds(data);
      setSelectedWorldId((prev) =>
        prev && data.some((w) => w.id === prev) ? prev : data[0]?.id ?? null
      );
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired("Session expirée. Veuillez vous reconnecter.");
        return;
      }
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les mondes."
      );
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void loadWorlds();
  }, [loadWorlds]);

  const selectedWorld = useMemo(
    () => worlds.find((w) => w.id === selectedWorldId) ?? null,
    [worlds, selectedWorldId]
  );

  const handleApiFailure = (
    err: unknown,
    setLocalError: (msg: string) => void
  ) => {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        onSessionExpired("Votre session a expiré. Veuillez vous reconnecter.");
        return;
      }
      setLocalError(err.detail);
      return;
    }
    setLocalError("Erreur réseau inattendue.");
  };

  // --- WORLD ACTIONS ---
  const openCreateWorldForm = () => {
    setEditingWorldId(null);
    setWorldTitle("");
    setWorldSlug("");
    setWorldSlugTouched(false);
    setWorldSubtitle("");
    setWorldMasque(false);
    setWorldFile(null);
    setWorldFormError(null);
    setWorldFormOpen(true);
    setFragmentFormOpen(false);
  };

  const openEditWorldForm = (world: ApiWorld) => {
    setEditingWorldId(world.id);
    setWorldTitle(world.title);
    setWorldSlug(world.slug);
    setWorldSlugTouched(true);
    setWorldSubtitle(world.subtitle ?? "");
    setWorldMasque(Boolean(world.masque));
    setWorldFile(null);
    setWorldFormError(null);
    setWorldFormOpen(true);
    setFragmentFormOpen(false);
  };

  const handleSubmitWorld = async (e: FormEvent) => {
    e.preventDefault();
    setWorldFormError(null);
    setStatusBanner(null);

    const cleanSlug = worldSlug.trim().toLowerCase();
    if (!SLUG_REGEX.test(cleanSlug)) {
      setWorldFormError(
        "Slug invalide : utilisez uniquement a-z, 0-9 et des tirets simples (ex: seoul-night)."
      );
      return;
    }

    setWorldSaving(true);
    try {
      let savedWorld: ApiWorld;
      if (editingWorldId === null) {
        savedWorld = await createWorld({
          slug: cleanSlug,
          title: worldTitle.trim(),
          subtitle: worldSubtitle.trim() || null,
          masque: worldMasque,
        });
        setSelectedWorldId(savedWorld.id);
      } else {
        savedWorld = await updateWorld(editingWorldId, {
          slug: cleanSlug,
          title: worldTitle.trim(),
          subtitle: worldSubtitle.trim() || null,
          masque: worldMasque,
        });
      }

      if (worldFile) {
        savedWorld = await uploadWorldMedia(savedWorld.id, worldFile);
      }

      setStatusBanner(
        worldFile && savedWorld.media_url
          ? `World « ${savedWorld.title} » enregistré avec fichier : public${savedWorld.media_url}`
          : editingWorldId === null
            ? `World « ${savedWorld.title} » créé (dossier : public/ref/worlds/${savedWorld.slug}/fragments).`
            : `World « ${savedWorld.title} » mis à jour.`
      );
      setWorldFile(null);
      setWorldFormOpen(false);
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setWorldFormError);
    } finally {
      setWorldSaving(false);
    }
  };

  const handleQuickWorldUpload = async (
    world: ApiWorld,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const key = `world-${world.id}`;
    setUploadingKey(key);
    setGlobalError(null);
    setStatusBanner(null);
    try {
      const updated = await uploadWorldMedia(world.id, file);
      setStatusBanner(
        `Fichier envoyé pour « ${updated.title} » → public${updated.media_url}`
      );
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    } finally {
      setUploadingKey(null);
    }
  };

  const handleDeleteWorldMedia = async (world: ApiWorld) => {
    if (!world.media_url) return;
    if (!window.confirm(`Retirer et supprimer le fichier du world « ${world.title} » ?`)) {
      return;
    }
    setGlobalError(null);
    setStatusBanner(null);
    try {
      await deleteWorldMedia(world.id);
      setStatusBanner(`Fichier du world « ${world.title} » supprimé.`);
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    }
  };

  const handleToggleWorldMasque = async (world: ApiWorld) => {
    setGlobalError(null);
    setStatusBanner(null);
    try {
      await updateWorld(world.id, { masque: !world.masque });
      setStatusBanner(
        `World « ${world.title} » ${!world.masque ? "masqué" : "rendu visible"}.`
      );
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    }
  };

  const handleDeleteWorld = async (world: ApiWorld) => {
    if (
      !window.confirm(
        `Supprimer définitivement le world « ${world.title} » et ses ${world.fragments.length} fragment(s) ?`
      )
    ) {
      return;
    }
    setGlobalError(null);
    setStatusBanner(null);
    try {
      await deleteWorld(world.id);
      setStatusBanner(`World « ${world.title} » supprimé.`);
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    }
  };

  // --- FRAGMENT ACTIONS ---
  const openCreateFragmentForm = (defaultWorldId?: number) => {
    const targetWorldId = defaultWorldId ?? selectedWorld?.id ?? worlds[0]?.id ?? 0;
    setEditingFragmentId(null);
    setFragWorldId(targetWorldId);
    setFragName("");
    setFragSlug("");
    setFragSlugTouched(false);
    setFragDescription("");
    setFragMasque(false);
    setFragFile(null);
    setFragFormError(null);
    setFragmentFormOpen(true);
    setWorldFormOpen(false);
  };

  const openEditFragmentForm = (frag: ApiFragment) => {
    setEditingFragmentId(frag.id);
    setFragWorldId(frag.world_id);
    setFragName(frag.name);
    setFragSlug(frag.slug);
    setFragSlugTouched(true);
    setFragDescription(frag.description ?? "");
    setFragMasque(Boolean(frag.masque));
    setFragFile(null);
    setFragFormError(null);
    setFragmentFormOpen(true);
    setWorldFormOpen(false);
  };

  const handleSubmitFragment = async (e: FormEvent) => {
    e.preventDefault();
    setFragFormError(null);
    setStatusBanner(null);

    if (!fragWorldId) {
      setFragFormError("Veuillez sélectionner un World parent.");
      return;
    }

    const cleanSlug = fragSlug.trim().toLowerCase();
    if (!SLUG_REGEX.test(cleanSlug)) {
      setFragFormError(
        "Slug invalide : utilisez uniquement a-z, 0-9 et des tirets simples (ex: neon-lanterns)."
      );
      return;
    }

    setFragSaving(true);
    try {
      const parentWorld = worlds.find((w) => w.id === fragWorldId);
      let savedFrag: ApiFragment;

      if (editingFragmentId === null) {
        savedFrag = await createFragment({
          world_id: fragWorldId,
          name: fragName.trim(),
          slug: cleanSlug,
          description: fragDescription.trim() || null,
          masque: fragMasque,
        });
        setSelectedWorldId(fragWorldId);
      } else {
        savedFrag = await updateFragment(editingFragmentId, {
          world_id: fragWorldId,
          name: fragName.trim(),
          slug: cleanSlug,
          description: fragDescription.trim() || null,
          masque: fragMasque,
        });
      }

      if (fragFile) {
        savedFrag = await uploadFragmentMedia(savedFrag.id, fragFile);
      }

      const mediaRes = resolveFragmentMedia({
        slug: savedFrag.slug,
        media_url: savedFrag.media_url,
      });
      const folderHint = parentWorld
        ? `public/ref/worlds/${parentWorld.slug}/fragments/${savedFrag.slug}`
        : savedFrag.slug;

      setStatusBanner(
        fragFile && savedFrag.media_url
          ? `Fragment « ${savedFrag.name} » enregistré avec fichier : public${savedFrag.media_url}`
          : mediaRes.kind === "shader-fallback"
            ? `Fragment « ${savedFrag.name} » enregistré (dossier : ${folderHint}). Aucun média envoyé ni mappé — le musée affichera le shader de secours.`
            : `Fragment « ${savedFrag.name} » enregistré.`
      );
      setFragFile(null);
      setFragmentFormOpen(false);
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setFragFormError);
    } finally {
      setFragSaving(false);
    }
  };

  const handleQuickFragmentUpload = async (
    frag: ApiFragment,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const key = `frag-${frag.id}`;
    setUploadingKey(key);
    setGlobalError(null);
    setStatusBanner(null);
    try {
      const updated = await uploadFragmentMedia(frag.id, file);
      setStatusBanner(
        `Fichier envoyé pour « ${updated.name} » → public${updated.media_url}`
      );
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    } finally {
      setUploadingKey(null);
    }
  };

  const handleDeleteFragmentMedia = async (frag: ApiFragment) => {
    if (!frag.media_url) return;
    if (!window.confirm(`Retirer et supprimer le fichier du fragment « ${frag.name} » ?`)) {
      return;
    }
    setGlobalError(null);
    setStatusBanner(null);
    try {
      await deleteFragmentMedia(frag.id);
      setStatusBanner(`Fichier du fragment « ${frag.name} » supprimé.`);
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    }
  };

  const handleToggleFragmentMasque = async (frag: ApiFragment) => {
    setGlobalError(null);
    setStatusBanner(null);
    try {
      await updateFragment(frag.id, { masque: !frag.masque });
      setStatusBanner(
        `Fragment « ${frag.name} » ${!frag.masque ? "masqué (scellé au musée)" : "rendu visible"}.`
      );
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    }
  };

  const handleDeleteFragment = async (frag: ApiFragment) => {
    if (!window.confirm(`Supprimer le fragment « ${frag.name} » ?`)) {
      return;
    }
    setGlobalError(null);
    setStatusBanner(null);
    try {
      await deleteFragment(frag.id);
      setStatusBanner(`Fragment « ${frag.name} » supprimé.`);
      await loadWorlds();
    } catch (err: unknown) {
      handleApiFailure(err, setGlobalError);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutAdmin();
    } finally {
      onLoggedOut();
    }
  };

  const fragSlugPreviewMedia =
    !fragFile && fragSlug.trim()
      ? resolveFragmentMedia({ slug: fragSlug.trim().toLowerCase() })
      : null;

  return (
    <div className="min-h-screen w-full px-5 py-6 sm:px-10 sm:py-8 max-w-7xl mx-auto select-text">
      {/* Top Admin Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(56,189,248,0.9)]" />
            <span className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.26em] text-cyan-200/80">
              My World · Administration
            </span>
          </div>
          <h1 className="mt-1 font-[var(--font-space)] text-[22px] sm:text-[26px] font-medium uppercase tracking-[0.14em] text-white">
            Gestion des Worlds &amp; Fragments
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-white/12 bg-white/5 px-3.5 py-1.5 font-[var(--font-space)] text-[11px] tracking-[0.1em] text-white/75">
            Connecté : <strong className="text-white">{user.username}</strong>
          </span>
          <Link
            href="/"
            className="rounded-full border border-white/15 px-4 py-1.5 font-[var(--font-space)] text-[11px] uppercase tracking-[0.18em] text-white/75 transition-colors hover:border-white/35 hover:text-white"
          >
            Voir le site
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-rose-400/35 bg-rose-500/10 px-4 py-1.5 font-[var(--font-space)] text-[11px] uppercase tracking-[0.18em] text-rose-200 transition-colors hover:border-rose-300/60 hover:bg-rose-500/20 cursor-pointer"
          >
            Déconnexion
          </button>
        </div>
      </header>

      {/* Global feedback banners */}
      {globalError && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-rose-400/35 bg-rose-500/12 px-4 py-3 text-[13px] text-rose-200"
        >
          {globalError}
        </div>
      )}
      {statusBanner && (
        <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-cyan-300/30 bg-cyan-500/10 px-4 py-3 text-[13px] text-cyan-100">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-cyan-200/70 hover:text-white cursor-pointer"
            aria-label="Fermer la notification"
          >
            ✕
          </button>
        </div>
      )}

      {/* World Create / Edit Panel */}
      {worldFormOpen && (
        <section className="mt-6 rounded-2xl border border-cyan-300/25 bg-[#090616]/90 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
            <h2 className="font-[var(--font-space)] text-[14px] uppercase tracking-[0.2em] text-cyan-200">
              {editingWorldId === null ? "Créer un World" : "Modifier le World"}
            </h2>
            <button
              type="button"
              onClick={() => setWorldFormOpen(false)}
              className="text-xs uppercase tracking-[0.18em] text-white/55 hover:text-white cursor-pointer"
            >
              Annuler
            </button>
          </div>

          {worldFormError && (
            <div className="mb-4 rounded-xl border border-rose-400/35 bg-rose-500/12 px-4 py-2.5 text-[13px] text-rose-200">
              {worldFormError}
            </div>
          )}

          <form onSubmit={handleSubmitWorld} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Titre *
              </label>
              <input
                type="text"
                required
                value={worldTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setWorldTitle(val);
                  if (!worldSlugTouched && editingWorldId === null) {
                    setWorldSlug(toSlug(val));
                  }
                }}
                placeholder="ex: Seoul Night"
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 text-[14px] text-white outline-none focus:border-cyan-300/60"
              />
            </div>

            <div>
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Slug * (a-z, 0-9, tirets)
              </label>
              <input
                type="text"
                required
                value={worldSlug}
                onChange={(e) => {
                  setWorldSlugTouched(true);
                  setWorldSlug(e.target.value.toLowerCase());
                }}
                placeholder="ex: seoul-night"
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 font-mono text-[13px] text-cyan-100 outline-none focus:border-cyan-300/60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Sous-titre
              </label>
              <input
                type="text"
                value={worldSubtitle}
                onChange={(e) => setWorldSubtitle(e.target.value)}
                placeholder="ex: Neon streets & cherry blossoms"
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 text-[14px] text-white outline-none focus:border-cyan-300/60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Fichier / Visuel du World (enregistré dans{" "}
                <code className="text-cyan-200/80">
                  public/ref/worlds/{worldSlug || "<slug>"}/
                </code>
                )
              </label>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-white/20 bg-[#04020b]/80 px-4 py-3">
                <input
                  type="file"
                  accept={ACCEPT_MEDIA}
                  onChange={(e) => setWorldFile(e.target.files?.[0] ?? null)}
                  className="text-[12px] text-white/75 file:mr-3 file:rounded-lg file:border file:border-cyan-300/40 file:bg-cyan-500/15 file:px-3 file:py-1.5 file:text-[11px] file:uppercase file:tracking-[0.14em] file:text-cyan-200 hover:file:bg-cyan-500/25 file:cursor-pointer"
                />
                {worldFile && (
                  <button
                    type="button"
                    onClick={() => setWorldFile(null)}
                    className="text-[11px] text-white/50 hover:text-white cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={worldMasque}
                  onChange={(e) => setWorldMasque(e.target.checked)}
                  className="h-4 w-4 accent-fuchsia-500"
                />
                <span className="text-[13px] text-white/80">
                  Masquer ce World sur la page d&apos;accueil (<code>masque = true</code>)
                </span>
              </label>

              <button
                type="submit"
                disabled={worldSaving}
                className="rounded-xl border border-cyan-300/50 bg-cyan-500/20 px-5 py-2.5 font-[var(--font-space)] text-[11px] uppercase tracking-[0.2em] text-white transition-colors hover:bg-cyan-500/30 disabled:opacity-50 cursor-pointer"
              >
                {worldSaving
                  ? "Enregistrement…"
                  : editingWorldId === null
                    ? "Créer le World"
                    : "Enregistrer"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Fragment Create / Edit Panel */}
      {fragmentFormOpen && (
        <section className="mt-6 rounded-2xl border border-fuchsia-300/25 bg-[#090616]/90 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
            <h2 className="font-[var(--font-space)] text-[14px] uppercase tracking-[0.2em] text-fuchsia-200">
              {editingFragmentId === null
                ? "Créer un Fragment"
                : "Modifier le Fragment"}
            </h2>
            <button
              type="button"
              onClick={() => setFragmentFormOpen(false)}
              className="text-xs uppercase tracking-[0.18em] text-white/55 hover:text-white cursor-pointer"
            >
              Annuler
            </button>
          </div>

          {fragFormError && (
            <div className="mb-4 rounded-xl border border-rose-400/35 bg-rose-500/12 px-4 py-2.5 text-[13px] text-rose-200">
              {fragFormError}
            </div>
          )}

          <form onSubmit={handleSubmitFragment} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                World parent *
              </label>
              <select
                value={fragWorldId}
                onChange={(e) => setFragWorldId(Number(e.target.value))}
                required
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 text-[14px] text-white outline-none focus:border-fuchsia-300/60"
              >
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title} ({w.slug})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Nom *
              </label>
              <input
                type="text"
                required
                value={fragName}
                onChange={(e) => {
                  const val = e.target.value;
                  setFragName(val);
                  if (!fragSlugTouched && editingFragmentId === null) {
                    setFragSlug(toSlug(val));
                  }
                }}
                placeholder="ex: Lanternes néon"
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 text-[14px] text-white outline-none focus:border-fuchsia-300/60"
              />
            </div>

            <div>
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Slug * (a-z, 0-9, tirets)
              </label>
              <input
                type="text"
                required
                value={fragSlug}
                onChange={(e) => {
                  setFragSlugTouched(true);
                  setFragSlug(e.target.value.toLowerCase());
                }}
                placeholder="ex: lanternes-neon"
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 font-mono text-[13px] text-fuchsia-100 outline-none focus:border-fuchsia-300/60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Description
              </label>
              <textarea
                rows={3}
                value={fragDescription}
                onChange={(e) => setFragDescription(e.target.value)}
                placeholder="Description affichée dans le cartel du musée 3D…"
                className="w-full rounded-xl border border-white/15 bg-[#04020b] px-3.5 py-2.5 text-[14px] text-white outline-none focus:border-fuchsia-300/60 resize-y"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.2em] text-white/60 mb-1.5">
                Fichier / Visuel du Fragment (enregistré dans{" "}
                <code className="text-fuchsia-200/80">
                  public/ref/worlds/
                  {worlds.find((w) => w.id === fragWorldId)?.slug ?? "<world>"}
                  /fragments/{fragSlug || "<slug>"}/
                </code>
                )
              </label>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-white/20 bg-[#04020b]/80 px-4 py-3">
                <input
                  type="file"
                  accept={ACCEPT_MEDIA}
                  onChange={(e) => setFragFile(e.target.files?.[0] ?? null)}
                  className="text-[12px] text-white/75 file:mr-3 file:rounded-lg file:border file:border-fuchsia-300/40 file:bg-fuchsia-500/15 file:px-3 file:py-1.5 file:text-[11px] file:uppercase file:tracking-[0.14em] file:text-fuchsia-200 hover:file:bg-fuchsia-500/25 file:cursor-pointer"
                />
                {fragFile && (
                  <button
                    type="button"
                    onClick={() => setFragFile(null)}
                    className="text-[11px] text-white/50 hover:text-white cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>
            </div>

            {fragSlugPreviewMedia?.kind === "shader-fallback" && (
              <div className="sm:col-span-2 rounded-xl border border-amber-300/30 bg-amber-500/10 px-4 py-2.5 text-[12px] text-amber-200/90">
                Aucun fichier sélectionné ni image locale mappée pour le slug{" "}
                <code className="font-mono text-amber-100">{fragSlug.trim()}</code> :
                tu peux joindre un fichier ci-dessus ou laisser le shader de secours du
                musée 3D.
              </div>
            )}

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fragMasque}
                  onChange={(e) => setFragMasque(e.target.checked)}
                  className="h-4 w-4 accent-fuchsia-500"
                />
                <span className="text-[13px] text-white/80">
                  Masquer / sceller ce fragment (<code>masque = true</code>)
                </span>
              </label>

              <button
                type="submit"
                disabled={fragSaving}
                className="rounded-xl border border-fuchsia-300/50 bg-fuchsia-500/20 px-5 py-2.5 font-[var(--font-space)] text-[11px] uppercase tracking-[0.2em] text-white transition-colors hover:bg-fuchsia-500/30 disabled:opacity-50 cursor-pointer"
              >
                {fragSaving
                  ? "Enregistrement…"
                  : editingFragmentId === null
                    ? "Créer le Fragment"
                    : "Enregistrer"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main 2-Column Workspace: Worlds List + Selected World's Fragments */}
      <div className="mt-7 grid gap-6 lg:grid-cols-12">
        {/* Left: Worlds */}
        <section className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#080514]/80 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[var(--font-space)] text-[12px] uppercase tracking-[0.22em] text-white/75">
              Worlds ({worlds.length})
            </h2>
            <button
              type="button"
              onClick={openCreateWorldForm}
              className="rounded-full border border-cyan-300/45 bg-cyan-400/12 px-3.5 py-1.5 font-[var(--font-space)] text-[10px] uppercase tracking-[0.18em] text-cyan-200 transition-colors hover:bg-cyan-400/22 cursor-pointer"
            >
              + Nouveau World
            </button>
          </div>

          {loading ? (
            <p className="py-8 text-center text-[13px] text-white/50">
              Chargement des worlds…
            </p>
          ) : worlds.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-white/50">
              Aucun world en base. Crée ton premier world pour commencer.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {worlds.map((world) => {
                const isSelected = world.id === selectedWorldId;
                const isUploading = uploadingKey === `world-${world.id}`;
                return (
                  <li
                    key={world.id}
                    className={`rounded-xl border p-4 transition-all ${
                      isSelected
                        ? "border-cyan-300/45 bg-white/[0.06]"
                        : "border-white/10 bg-white/[0.02] hover:border-white/20"
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedWorldId(world.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedWorldId(world.id);
                        }
                      }}
                      className="cursor-pointer flex gap-3"
                    >
                      {isImageUrl(world.media_url) && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={world.media_url!}
                          alt={world.title}
                          className="h-14 w-20 shrink-0 rounded-lg border border-white/15 object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate font-[var(--font-space)] text-[15px] font-medium uppercase tracking-[0.1em] text-white">
                              {world.title}
                            </h3>
                            <p className="font-mono text-[11px] text-white/50">
                              /{world.slug} · {world.fragments.length}{" "}
                              {world.fragments.length > 1 ? "fragments" : "fragment"}
                            </p>
                          </div>

                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 font-[var(--font-space)] text-[9px] uppercase tracking-[0.18em] ${
                              world.masque
                                ? "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-200"
                                : "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                            }`}
                          >
                            {world.masque ? "Masqué" : "Visible"}
                          </span>
                        </div>

                        {world.subtitle && (
                          <p className="mt-1 truncate font-[var(--font-serif)] italic text-[14px] text-white/65">
                            {world.subtitle}
                          </p>
                        )}

                        {world.media_url && (
                          <p className="mt-1 truncate font-mono text-[10px] text-cyan-200/75">
                            public{world.media_url}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
                      <button
                        type="button"
                        onClick={() => openEditWorldForm(world)}
                        className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-white/75 hover:border-white/30 hover:text-white cursor-pointer"
                      >
                        Éditer
                      </button>
                      <label className="rounded-lg border border-cyan-300/30 bg-cyan-500/10 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-cyan-200 hover:border-cyan-200/60 hover:text-white cursor-pointer">
                        {isUploading ? "Envoi…" : world.media_url ? "Remplacer fichier" : "Envoyer fichier"}
                        <input
                          type="file"
                          accept={ACCEPT_MEDIA}
                          disabled={isUploading}
                          onChange={(e) => handleQuickWorldUpload(world, e)}
                          className="hidden"
                        />
                      </label>
                      {world.media_url && (
                        <button
                          type="button"
                          onClick={() => handleDeleteWorldMedia(world)}
                          className="rounded-lg border border-amber-300/25 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-amber-200/85 hover:border-amber-300/55 hover:text-amber-100 cursor-pointer"
                        >
                          Retirer fichier
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleWorldMasque(world)}
                        className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-white/75 hover:border-fuchsia-300/40 hover:text-fuchsia-200 cursor-pointer"
                      >
                        {world.masque ? "Afficher" : "Masquer"}
                      </button>
                      <Link
                        href={`/worlds/${encodeURIComponent(world.slug)}/museum`}
                        className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-white/75 hover:border-cyan-200/60 hover:text-white"
                      >
                        Musée 3D ↗
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDeleteWorld(world)}
                        className="ml-auto rounded-lg border border-rose-400/20 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-rose-300/80 hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
                      >
                        Supprimer
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Fragments of Selected World */}
        <section className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#080514]/80 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-[var(--font-space)] text-[12px] uppercase tracking-[0.22em] text-white/75">
                {selectedWorld
                  ? `Fragments de « ${selectedWorld.title} » (${selectedWorld.fragments.length})`
                  : "Fragments"}
              </h2>
              {selectedWorld && (
                <p className="mt-0.5 font-mono text-[11px] text-white/40">
                  Dossier médias : public/ref/worlds/{selectedWorld.slug}/fragments/
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={!selectedWorld}
              onClick={() => openCreateFragmentForm(selectedWorld?.id)}
              className="rounded-full border border-fuchsia-300/45 bg-fuchsia-400/12 px-3.5 py-1.5 font-[var(--font-space)] text-[10px] uppercase tracking-[0.18em] text-fuchsia-200 transition-colors hover:bg-fuchsia-400/22 disabled:opacity-40 cursor-pointer"
            >
              + Nouveau Fragment
            </button>
          </div>

          {!selectedWorld ? (
            <p className="py-10 text-center text-[13px] text-white/50">
              Sélectionne un world à gauche pour voir et gérer ses fragments.
            </p>
          ) : selectedWorld.fragments.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-white/50">
              Aucun fragment dans ce world pour le moment.
            </p>
          ) : (
            <ul className="space-y-3">
              {selectedWorld.fragments.map((frag) => {
                const media = resolveFragmentMedia({
                  slug: frag.slug,
                  world_id: frag.world_id,
                  media_url: frag.media_url,
                });
                const missingLocalImage = media.kind === "shader-fallback";
                const isUploading = uploadingKey === `frag-${frag.id}`;

                return (
                  <li
                    key={frag.id}
                    className="rounded-xl border border-white/10 bg-white/[0.025] p-4 transition-colors hover:border-white/20"
                  >
                    <div className="flex gap-3.5">
                      {isImageUrl(frag.media_url) && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={frag.media_url!}
                          alt={frag.name}
                          className="h-16 w-24 shrink-0 rounded-lg border border-white/15 object-cover"
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-[var(--font-space)] text-[15px] font-medium tracking-[0.06em] text-white">
                              {frag.name}
                            </h3>
                            <p className="font-mono text-[11px] text-white/45">
                              slug : {frag.slug}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {missingLocalImage ? (
                              <span
                                title={`Aucun média envoyé ni entrée dans FRAGMENT_MEDIA_MAP pour "${frag.slug}". Le musée utilisera le shader de secours.`}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-500/12 px-2.5 py-0.5 font-[var(--font-space)] text-[9px] uppercase tracking-[0.15em] text-amber-200"
                              >
                                ⚠ Image locale manquante
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300/35 bg-cyan-500/12 px-2.5 py-0.5 font-[var(--font-space)] text-[9px] uppercase tracking-[0.15em] text-cyan-200">
                                ✓ Média actif
                              </span>
                            )}

                            <span
                              className={`rounded-full border px-2.5 py-0.5 font-[var(--font-space)] text-[9px] uppercase tracking-[0.18em] ${
                                frag.masque
                                  ? "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-200"
                                  : "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                              }`}
                            >
                              {frag.masque ? "Masqué" : "Visible"}
                            </span>
                          </div>
                        </div>

                        {frag.description && (
                          <p className="mt-2 text-[13px] leading-relaxed text-white/70">
                            {frag.description}
                          </p>
                        )}

                        {frag.media_url ? (
                          <p className="mt-1.5 truncate font-mono text-[10px] text-cyan-200/75">
                            Fichier : public{frag.media_url}
                          </p>
                        ) : (
                          missingLocalImage && (
                            <p className="mt-2 text-[11px] text-amber-200/75">
                              Envoie un fichier ci-dessous (enregistré dans{" "}
                              <code className="font-mono">
                                public/ref/worlds/{selectedWorld.slug}/fragments/
                                {frag.slug}/
                              </code>
                              ).
                            </p>
                          )
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
                      <button
                        type="button"
                        onClick={() => openEditFragmentForm(frag)}
                        className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-white/75 hover:border-white/30 hover:text-white cursor-pointer"
                      >
                        Éditer
                      </button>
                      <label className="rounded-lg border border-fuchsia-300/35 bg-fuchsia-500/10 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-fuchsia-200 hover:border-fuchsia-200/60 hover:text-white cursor-pointer">
                        {isUploading ? "Envoi…" : frag.media_url ? "Remplacer fichier" : "Envoyer fichier"}
                        <input
                          type="file"
                          accept={ACCEPT_MEDIA}
                          disabled={isUploading}
                          onChange={(e) => handleQuickFragmentUpload(frag, e)}
                          className="hidden"
                        />
                      </label>
                      {frag.media_url && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFragmentMedia(frag)}
                          className="rounded-lg border border-amber-300/25 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-amber-200/85 hover:border-amber-300/55 hover:text-amber-100 cursor-pointer"
                        >
                          Retirer fichier
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleFragmentMasque(frag)}
                        className="rounded-lg border border-white/12 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-white/75 hover:border-fuchsia-300/40 hover:text-fuchsia-200 cursor-pointer"
                      >
                        {frag.masque ? "Démasquer" : "Masquer"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFragment(frag)}
                        className="ml-auto rounded-lg border border-rose-400/20 px-2.5 py-1 font-[var(--font-space)] text-[10px] uppercase tracking-[0.14em] text-rose-300/80 hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
                      >
                        Supprimer
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
