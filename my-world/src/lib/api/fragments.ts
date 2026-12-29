import { apiFetch } from "./client";
import type { ApiWorldSummary } from "./worlds";

export interface ApiFragment {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  media_url: string | null;
  world_id: number;
  masque: boolean;
  world?: ApiWorldSummary | null;
}

export interface ApiFragmentCreatePayload {
  name: string;
  slug?: string | null;
  description?: string | null;
  media_url?: string | null;
  world_id: number;
  masque?: boolean;
}

export interface ApiFragmentUpdatePayload {
  name?: string | null;
  slug?: string | null;
  description?: string | null;
  media_url?: string | null;
  world_id?: number | null;
  masque?: boolean | null;
}

export function fetchFragments(options?: {
  worldId?: number;
  masque?: boolean;
  signal?: AbortSignal;
}): Promise<ApiFragment[]> {
  const params = new URLSearchParams();
  if (options?.worldId !== undefined) {
    params.set("world_id", String(options.worldId));
  }
  if (options?.masque !== undefined) {
    params.set("masque", String(options.masque));
  }
  const query = params.toString();
  return apiFetch<ApiFragment[]>(`/fragments${query ? `?${query}` : ""}`, {
    signal: options?.signal,
  });
}

export function fetchFragment(
  id: number,
  signal?: AbortSignal
): Promise<ApiFragment> {
  return apiFetch<ApiFragment>(`/fragments/${id}`, { signal });
}

export function fetchWorldFragments(
  worldId: number,
  options?: { masque?: boolean; signal?: AbortSignal }
): Promise<ApiFragment[]> {
  const params = new URLSearchParams();
  if (options?.masque !== undefined) {
    params.set("masque", String(options.masque));
  }
  const query = params.toString();
  return apiFetch<ApiFragment[]>(
    `/worlds/${worldId}/fragments${query ? `?${query}` : ""}`,
    { signal: options?.signal }
  );
}

export function createFragment(
  payload: ApiFragmentCreatePayload
): Promise<ApiFragment> {
  return apiFetch<ApiFragment>("/fragments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateFragment(
  id: number,
  payload: ApiFragmentUpdatePayload
): Promise<ApiFragment> {
  return apiFetch<ApiFragment>(`/fragments/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function uploadFragmentMedia(
  id: number,
  file: File
): Promise<ApiFragment> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<ApiFragment>(`/fragments/${id}/upload`, {
    method: "POST",
    body: formData,
  });
}

export function deleteFragmentMedia(id: number): Promise<ApiFragment> {
  return apiFetch<ApiFragment>(`/fragments/${id}/media`, { method: "DELETE" });
}

export function deleteFragment(id: number): Promise<void> {
  return apiFetch<void>(`/fragments/${id}`, { method: "DELETE" });
}
