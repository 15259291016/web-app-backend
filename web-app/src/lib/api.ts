import type { AuthTokens, Job, StoredFile, User } from "@/lib/types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8001";

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
  accessToken?: string,
) {
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData)) {
    headers.set("Content-Type", headers.get("Content-Type") ?? "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json() as Promise<T>;
}

export function loginRequest(payload: { username: string; password: string }) {
  return apiFetch<AuthTokens>("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function registerRequest(payload: { username: string; password: string }) {
  return apiFetch<AuthTokens>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function refreshRequest(refreshToken: string) {
  return apiFetch<AuthTokens>("/auth/refresh", {
    method: "POST",
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export function logoutRequest(refreshToken: string) {
  return apiFetch<{ ok: true }>("/auth/logout", {
    method: "POST",
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export function fetchMe(accessToken: string) {
  return apiFetch<User>("/auth/me", undefined, accessToken);
}

export function fetchFiles(accessToken: string) {
  return apiFetch<StoredFile[]>("/files", undefined, accessToken);
}

export function fetchJobs(accessToken: string) {
  return apiFetch<Job[]>("/jobs", undefined, accessToken);
}

export function uploadFile(accessToken: string, file: File) {
  const form = new FormData();
  form.set("file", file);
  return apiFetch<StoredFile>("/files", { method: "POST", body: form }, accessToken);
}

export function createSceneJob(
  accessToken: string,
  payload: {
    title: string;
    dataset: string;
    accent: string;
    sceneMode: string;
  },
) {
  return apiFetch<Job>(
    "/jobs",
    {
      method: "POST",
      body: JSON.stringify({
        title: payload.title,
        dataset: payload.dataset,
        accent: payload.accent.startsWith("#") ? payload.accent : `#${payload.accent}`,
        scene_mode: payload.sceneMode,
        value_column: "",
      }),
    },
    accessToken,
  );
}

export function createCsvJob(
  accessToken: string,
  payload: {
    title: string;
    accent: string;
    sceneMode: string;
    valueColumn: string;
    file: File;
  },
) {
  const form = new FormData();
  form.set("title", payload.title);
  form.set(
    "accent",
    payload.accent.startsWith("#") ? payload.accent : `#${payload.accent}`,
  );
  form.set("scene_mode", payload.sceneMode);
  form.set("value_column", payload.valueColumn);
  form.set("file", payload.file);

  return apiFetch<Job>(
    "/jobs/from-file",
    {
      method: "POST",
      body: form,
    },
    accessToken,
  );
}
