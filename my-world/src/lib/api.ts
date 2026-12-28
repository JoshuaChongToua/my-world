export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

export interface ApiWorldSummary {
  id: number;
  slug: string;
  title: string;
}

export interface ApiFragment {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  world_id: number;
  masque: boolean;
  world?: ApiWorldSummary | null;
}

export interface ApiWorld {
  id: number;
  slug: string;
  title: string;
  subtitle: string | null;
  fragments: ApiFragment[];
}

export interface ApiWorldCreatePayload {
  slug: string;
  title: string;
  subtitle?: string | null;
}

export interface ApiWorldUpdatePayload {
  slug?: string | null;
  title?: string | null;
  subtitle?: string | null;
}

export interface ApiFragmentCreatePayload {
  name: string;
  slug?: string | null;
  description?: string | null;
  world_id: number;
  masque?: boolean;
}

export interface ApiFragmentUpdatePayload {
  name?: string | null;
  slug?: string | null;
  description?: string | null;
  world_id?: number | null;
  masque?: boolean | null;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    let detail = `API error (${response.status})`;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (typeof payload?.detail === "string" && payload.detail.length > 0) {
        detail = payload.detail;
      }
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function fetchWorlds(signal?: AbortSignal): Promise<ApiWorld[]> {
  return apiFetch<ApiWorld[]>("/worlds", { signal });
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

export function deleteWorld(id: number): Promise<void> {
  return apiFetch<void>(`/worlds/${id}`, { method: "DELETE" });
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

export function deleteFragment(id: number): Promise<void> {
  return apiFetch<void>(`/fragments/${id}`, { method: "DELETE" });
}
