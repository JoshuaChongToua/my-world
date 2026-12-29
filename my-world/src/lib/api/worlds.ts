import { apiFetch } from "./client";
import type { ApiFragment } from "./fragments";

export interface ApiWorldSummary {
  id: number;
  slug: string;
  title: string;
  masque: boolean;
}

export interface ApiWorld {
  id: number;
  slug: string;
  title: string;
  subtitle: string | null;
  media_url: string | null;
  masque: boolean;
  fragments: ApiFragment[];
}

export interface ApiWorldCreatePayload {
  slug: string;
  title: string;
  subtitle?: string | null;
  media_url?: string | null;
  masque?: boolean;
}

export interface ApiWorldUpdatePayload {
  slug?: string | null;
  title?: string | null;
  subtitle?: string | null;
  media_url?: string | null;
  masque?: boolean | null;
}

export function fetchWorlds(options?: {
  masque?: boolean;
  signal?: AbortSignal;
}): Promise<ApiWorld[]> {
  const params = new URLSearchParams();
  if (options?.masque !== undefined) {
    params.set("masque", String(options.masque));
  }
  const query = params.toString();
  return apiFetch<ApiWorld[]>(`/worlds${query ? `?${query}` : ""}`, {
    signal: options?.signal,
  });
}

export function fetchWorld(id: number, signal?: AbortSignal): Promise<ApiWorld> {
  return apiFetch<ApiWorld>(`/worlds/${id}`, { signal });
}

export function fetchWorldBySlug(
  slug: string,
  signal?: AbortSignal
): Promise<ApiWorld> {
  return apiFetch<ApiWorld>(`/worlds/slug/${encodeURIComponent(slug)}`, {
    signal,
  });
}

export function createWorld(payload: ApiWorldCreatePayload): Promise<ApiWorld> {
  return apiFetch<ApiWorld>("/worlds", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateWorld(
  id: number,
  payload: ApiWorldUpdatePayload
): Promise<ApiWorld> {
  return apiFetch<ApiWorld>(`/worlds/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function uploadWorldMedia(id: number, file: File): Promise<ApiWorld> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<ApiWorld>(`/worlds/${id}/upload`, {
    method: "POST",
    body: formData,
  });
}

export function deleteWorldMedia(id: number): Promise<ApiWorld> {
  return apiFetch<ApiWorld>(`/worlds/${id}/media`, { method: "DELETE" });
}

export function deleteWorld(id: number): Promise<void> {
  return apiFetch<void>(`/worlds/${id}`, { method: "DELETE" });
}
