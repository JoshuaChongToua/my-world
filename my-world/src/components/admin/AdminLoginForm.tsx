"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api/client";
import { ApiUser, loginAdmin } from "@/lib/api/auth";

interface AdminLoginFormProps {
  initialNotice?: string | null;
  onSuccess: (user: ApiUser) => void;
}

export function AdminLoginForm({
  initialNotice,
  onSuccess,
}: AdminLoginFormProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialNotice ?? null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const user = await loginAdmin(username.trim(), password);
      if (!user.is_admin) {
        setError("Ce compte ne dispose pas des droits administrateur.");
        return;
      }
      onSuccess(user);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(
          err.status === 401
            ? "Identifiants invalides. Vérifie ton nom d'utilisateur et ton mot de passe."
            : err.detail
        );
      } else {
        setError("Impossible de contacter l'API d'authentification.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center px-6 py-12 select-text">
      <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#080514]/90 p-8 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.85)]">
        <div className="mb-7">
          <div className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
            <span className="font-[var(--font-space)] text-[10px] uppercase tracking-[0.26em] text-cyan-200/80">
              My World · Back-Office
            </span>
          </div>
          <h1 className="mt-2 font-[var(--font-space)] text-[24px] font-medium uppercase tracking-[0.14em] text-white">
            Connexion Admin
          </h1>
          <p className="mt-1 font-[var(--font-serif)] italic text-[16px] text-white/60">
            Accès réservé à la gestion des mondes et fragments.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-400/35 bg-rose-500/12 px-4 py-3 text-[13px] text-rose-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-username"
              className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.22em] text-white/60 mb-1.5"
            >
              Nom d&apos;utilisateur
            </label>
            <input
              id="admin-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              placeholder="admin"
              className="w-full rounded-xl border border-white/15 bg-[#04020b] px-4 py-2.5 text-[14px] text-white placeholder-white/30 outline-none transition-colors focus:border-cyan-300/60"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block font-[var(--font-space)] text-[10px] uppercase tracking-[0.22em] text-white/60 mb-1.5"
            >
              Mot de passe
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              placeholder="••••••••••••"
              className="w-full rounded-xl border border-white/15 bg-[#04020b] px-4 py-2.5 text-[14px] text-white placeholder-white/30 outline-none transition-colors focus:border-cyan-300/60"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full rounded-xl border border-cyan-300/45 bg-gradient-to-r from-cyan-500/20 via-violet-500/25 to-fuchsia-500/20 px-4 py-3 font-[var(--font-space)] text-[12px] font-medium uppercase tracking-[0.22em] text-white transition-all duration-200 hover:border-cyan-200/75 hover:shadow-[0_0_28px_rgba(56,189,248,0.28)] disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Vérification…" : "Se connecter"}
          </button>
        </form>

        <div className="mt-6 border-t border-white/10 pt-4 text-center">
          <Link
            href="/"
            className="font-[var(--font-space)] text-[11px] uppercase tracking-[0.2em] text-white/50 transition-colors hover:text-white"
          >
            ← Retour à My World
          </Link>
        </div>
      </div>
    </div>
  );
}
