import { apiFetch } from "./client";

export interface ApiUser {
  id: number;
  username: string;
  is_active: boolean;
  is_admin: boolean;
}

export interface ApiAuthMessage {
  message: string;
}

export function fetchCurrentUser(signal?: AbortSignal): Promise<ApiUser> {
  return apiFetch<ApiUser>("/auth/me", { signal });
}

export function loginAdmin(
  username: string,
  password: string
): Promise<ApiUser> {
  return apiFetch<ApiUser>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function logoutAdmin(): Promise<ApiAuthMessage> {
  return apiFetch<ApiAuthMessage>("/auth/logout", {
    method: "POST",
  });
}
