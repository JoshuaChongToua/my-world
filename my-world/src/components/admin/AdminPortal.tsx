"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { ApiUser, fetchCurrentUser } from "@/lib/api/auth";
import { AdminDashboard } from "./AdminDashboard";
import { AdminLoginForm } from "./AdminLoginForm";

export function AdminPortal() {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetchCurrentUser(controller.signal)
      .then((me) => {
        if (controller.signal.aborted) return;
        if (me.is_admin) {
          setUser(me);
        } else {
          setUser(null);
          setLoginNotice("Droits administrateur requis.");
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setUser(null);
        if (!(err instanceof ApiError && err.status === 401)) {
          setLoginNotice(
            err instanceof Error
              ? err.message
              : "Impossible de vérifier la session."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCheckingSession(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-y-auto bg-[#020106] text-white">
      {/* Subtle cosmic ambient glow background */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(circle at 18% 12%, rgba(56,189,248,0.10) 0%, transparent 42%), radial-gradient(circle at 82% 85%, rgba(217,70,239,0.10) 0%, transparent 45%), #020106",
        }}
        aria-hidden="true"
      />

      {checkingSession ? (
        <div className="flex min-h-screen items-center justify-center">
          <p className="font-[var(--font-space)] text-[11px] uppercase tracking-[0.28em] text-white/60">
            Vérification de session…
          </p>
        </div>
      ) : user ? (
        <AdminDashboard
          user={user}
          onSessionExpired={(msg) => {
            setUser(null);
            setLoginNotice(msg);
          }}
          onLoggedOut={() => {
            setUser(null);
            setLoginNotice(null);
          }}
        />
      ) : (
        <AdminLoginForm
          initialNotice={loginNotice}
          onSuccess={(loggedInUser) => {
            setLoginNotice(null);
            setUser(loggedInUser);
          }}
        />
      )}
    </main>
  );
}
