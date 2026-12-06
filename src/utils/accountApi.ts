import type {
  AdminAiConfig,
  AdminOverview,
  AdminUserRow,
  ByokVaultInfo,
  LlmProviderId,
  PaginatedResponse,
  UserAccountState,
} from "../types/mindmap";
import { getDeviceFingerprint } from "./deviceFingerprint";
import { getActiveAuthToken } from "./firebaseClient";

export class AccountApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "AccountApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiFetchJson<T>(
  url: string,
  options: RequestInit & { tokenOverride?: string | null } = {}
): Promise<T> {
  const { tokenOverride, headers: extraHeaders, ...rest } = options;
  const [token, fp] = await Promise.all([
    tokenOverride !== undefined ? Promise.resolve(tokenOverride) : getActiveAuthToken(),
    getDeviceFingerprint(),
  ]);

  const headers = new Headers(extraHeaders || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (fp) headers.set("X-Device-Fingerprint", fp);
  if (rest.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, { ...rest, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!res.ok) {
    throw new AccountApiError(
      String(parsed.error || res.statusText || "Request failed"),
      res.status,
      typeof parsed.code === "string" ? parsed.code : undefined
    );
  }

  return parsed as T;
}

export function fetchAccountState(tokenOverride?: string | null): Promise<UserAccountState> {
  return apiFetchJson<UserAccountState>("/api/auth/me", { tokenOverride });
}

export function syncAccountProfile(
  payload: { displayName?: string; photoURL?: string },
  tokenOverride?: string | null
): Promise<UserAccountState> {
  return apiFetchJson<UserAccountState>("/api/auth/sync-profile", {
    method: "POST",
    body: JSON.stringify(payload),
    tokenOverride,
  });
}

export function fetchByokVaultInfo(): Promise<ByokVaultInfo> {
  return apiFetchJson<ByokVaultInfo>("/api/ai/byok");
}

export function saveByokVaultKey(payload: {
  provider: LlmProviderId;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}): Promise<ByokVaultInfo & { ok: boolean }> {
  return apiFetchJson<ByokVaultInfo & { ok: boolean }>("/api/ai/byok", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteByokVaultKey(): Promise<{ ok: boolean; configured: boolean }> {
  return apiFetchJson<{ ok: boolean; configured: boolean }>("/api/ai/byok", {
    method: "DELETE",
  });
}

// -----------------------------------------------------------------------------
// Admin Dashboard APIs
// -----------------------------------------------------------------------------
export function fetchAdminOverview(): Promise<AdminOverview> {
  return apiFetchJson<AdminOverview>("/api/admin/overview");
}

export function fetchAdminUsers(params: {
  page: number;
  pageSize: number;
  search?: string;
  role?: string;
  status?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
}): Promise<PaginatedResponse<AdminUserRow>> {
  const qs = new URLSearchParams();
  qs.set("page", String(params.page));
  qs.set("pageSize", String(params.pageSize));
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.role && params.role !== "all") qs.set("role", params.role);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.sortBy) qs.set("sortBy", params.sortBy);
  if (params.sortDir) qs.set("sortDir", params.sortDir);
  return apiFetchJson<PaginatedResponse<AdminUserRow>>(`/api/admin/users?${qs.toString()}`);
}

export function patchAdminUser(
  uid: string,
  payload: {
    role?: "user" | "admin";
    status?: "active" | "suspended";
    resetTrials?: boolean;
    resetQuota?: boolean;
  }
): Promise<{ ok: boolean; user: AdminUserRow }> {
  return apiFetchJson(`/api/admin/users/${encodeURIComponent(uid)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchAdminAiConfig(): Promise<AdminAiConfig> {
  return apiFetchJson<AdminAiConfig>("/api/admin/ai-config");
}

export function saveAdminAiConfig(payload: {
  managedProvider?: LlmProviderId;
  managedModel?: string;
  managedBaseUrl?: string;
  managedTemperature?: number;
  managedSystemPromptOverride?: string;
  trialProvider?: LlmProviderId;
  trialModel?: string;
  trialBaseUrl?: string;
  trialTemperature?: number;
  trialSystemPromptOverride?: string;
  monthlyQuota?: number;
  dailyQuota?: number;
  maxTrialCount?: number;
  managedApiKey?: string;
  trialApiKey?: string;
  clearManagedKey?: boolean;
  clearTrialKey?: boolean;
}): Promise<{ ok: boolean; config: AdminAiConfig }> {
  return apiFetchJson("/api/admin/ai-config", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function testAdminAiKey(payload: {
  target: "managed" | "trial";
  provider?: LlmProviderId;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  temperature?: number;
}): Promise<{ ok: boolean; provider: LlmProviderId; model: string; target: string; reply: string }> {
  return apiFetchJson("/api/admin/ai-config/test", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
