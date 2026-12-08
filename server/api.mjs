import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { loadServerEnv } from "./env.mjs";
import {
  decryptSecret,
  encryptSecret,
  hmacHash,
  isDisposableEmail,
  maskApiKey,
  normalizeEmailForAntiAbuse,
  validateExternalBaseUrl,
} from "./crypto.mjs";
import { createDatabase, getDefaultDataDir } from "./db.mjs";
import { extractRequestSignals, verifyAuthRequest } from "./auth.mjs";
import {
  ALLOWED_PROVIDERS,
  PROVIDER_REGISTRY,
  callUpstreamLlm,
  fetchUpstreamModels,
} from "./llmProviders.mjs";

export { getDefaultDataDir };

const MAX_BODY_BYTES = 35 * 1024 * 1024; // Allows ~25MB binary payload after base64 overhead
const VERCEL_MAX_BODY_BYTES = Math.floor(4.5 * 1024 * 1024); // Vercel serverless 4.5 MB request limit
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const VERCEL_MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // ~3 MB binary fits within 4.5 MB base64 JSON payload
const MAX_MANAGED_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const VERCEL_MAX_MANAGED_ATTACHMENT_BYTES = 3 * 1024 * 1024;

function isVercelRuntime() {
  return Boolean(process.env.VERCEL);
}

function getMaxBodyBytes() {
  return isVercelRuntime() ? VERCEL_MAX_BODY_BYTES : MAX_BODY_BYTES;
}

function getMaxUploadBytes() {
  return isVercelRuntime() ? VERCEL_MAX_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
}

function getMaxManagedAttachmentBytes() {
  return isVercelRuntime() ? VERCEL_MAX_MANAGED_ATTACHMENT_BYTES : MAX_MANAGED_ATTACHMENT_BYTES;
}

function makePayloadTooLargeError(message) {
  const err = new Error(message);
  err.statusCode = 413;
  err.code = "PAYLOAD_TOO_LARGE";
  return err;
}

const MIME_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".zip": "application/zip",
};

function sanitizeMapId(rawId) {
  const cleaned = String(rawId || "").replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned.slice(0, 120);
}

function sanitizeFilename(rawName) {
  const base = path.basename(String(rawName || "file"));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "file";
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req) {
  const maxBodyBytes = getMaxBodyBytes();
  const payloadTooLargeMsg = isVercelRuntime()
    ? "Request payload exceeds Vercel's 4.5 MB serverless limit (keep uploaded files under 3 MB due to base64 encoding)."
    : "Payload too large";

  const contentLengthHeader = req.headers?.["content-length"];
  if (contentLengthHeader !== undefined) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
      throw makePayloadTooLargeError(payloadTooLargeMsg);
    }
  }

  // Vercel's @vercel/node runtime may pre-consume the request stream and populate req.body
  let preParsedBody;
  try {
    preParsedBody = req.body;
  } catch (err) {
    const parseErr = new Error(
      err instanceof Error ? err.message : "Invalid JSON request body"
    );
    parseErr.statusCode = 400;
    parseErr.code = "INVALID_JSON";
    throw parseErr;
  }

  if (preParsedBody !== undefined) {
    if (Buffer.isBuffer(preParsedBody)) {
      if (preParsedBody.length > maxBodyBytes) {
        throw makePayloadTooLargeError(payloadTooLargeMsg);
      }
      const raw = preParsedBody.toString("utf8").trim();
      if (!raw) return {};
      try {
        return JSON.parse(raw);
      } catch {
        const parseErr = new Error("Invalid JSON request body");
        parseErr.statusCode = 400;
        parseErr.code = "INVALID_JSON";
        throw parseErr;
      }
    }
    if (typeof preParsedBody === "string") {
      if (Buffer.byteLength(preParsedBody, "utf8") > maxBodyBytes) {
        throw makePayloadTooLargeError(payloadTooLargeMsg);
      }
      const raw = preParsedBody.trim();
      if (!raw) return {};
      try {
        return JSON.parse(raw);
      } catch {
        const parseErr = new Error("Invalid JSON request body");
        parseErr.statusCode = 400;
        parseErr.code = "INVALID_JSON";
        throw parseErr;
      }
    }
    if (typeof preParsedBody === "object" && preParsedBody !== null) {
      return preParsedBody;
    }
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBodyBytes) {
      throw makePayloadTooLargeError(payloadTooLargeMsg);
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const parseErr = new Error("Invalid JSON request body");
    parseErr.statusCode = 400;
    parseErr.code = "INVALID_JSON";
    throw parseErr;
  }
}

function extractBase64FromDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([^;,]+)?(?:;[^,]+)*;base64,(.*)$/i);
  if (!match) return null;
  return {
    mimeType: match[1] || "application/octet-stream",
    base64: match[2] || "",
  };
}

function estimateAttachmentBytes(messages) {
  let total = 0;
  for (const msg of messages) {
    const files = Array.isArray(msg?.files) ? msg.files : [];
    for (const f of files) {
      if (f?.size && Number.isFinite(Number(f.size))) {
        total += Number(f.size);
      } else if (typeof f?.dataUrl === "string") {
        total += Math.floor((f.dataUrl.length * 3) / 4);
      }
    }
  }
  return total;
}

function getEffectiveQuotaUsage(user, aiConfig, nowIso = new Date().toISOString()) {
  const dayKey = nowIso.slice(0, 10);
  const monthKey = nowIso.slice(0, 7);
  const dailyUsed = user.quota?.dailyResetKey === dayKey ? user.quota.dailyUsed || 0 : 0;
  const monthlyUsed = user.quota?.monthlyResetKey === monthKey ? user.quota.monthlyUsed || 0 : 0;
  return {
    dayKey,
    monthKey,
    dailyUsed,
    dailyLimit: aiConfig.dailyQuota,
    dailyRemaining: Math.max(0, aiConfig.dailyQuota - dailyUsed),
    monthlyUsed,
    monthlyLimit: aiConfig.monthlyQuota,
    monthlyRemaining: Math.max(0, aiConfig.monthlyQuota - monthlyUsed),
  };
}

function buildPublicAccountState(auth, aiConfig, byokVault, db) {
  const nowIso = new Date().toISOString();
  const user = auth.user;
  const quota = getEffectiveQuotaUsage(user, aiConfig, nowIso);
  const trialUsed = user.trial?.used || 0;
  const trialLimit = aiConfig.maxTrialCount || 3;

  return {
    authenticated: true,
    firebaseConfigured: db.isFirebaseEnabled,
    isAdmin: auth.isAdmin,
    user: {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      emailVerified: Boolean(user.emailVerified),
      providers: user.providers || [],
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
    },
    trial: {
      used: trialUsed,
      limit: trialLimit,
      remaining: Math.max(0, trialLimit - trialUsed),
      lastUsedAt: user.trial?.lastUsedAt || null,
    },
    quota,
    byok: byokVault
      ? {
          configured: true,
          provider: byokVault.provider,
          model: byokVault.model,
          baseUrl: byokVault.baseUrl || "",
          keyHint: byokVault.keyHint || "",
          updatedAt: byokVault.updatedAt || null,
        }
      : { configured: false },
    aiLimits: {
      managedProvider: aiConfig.managedProvider || "gemini",
      managedModel: aiConfig.managedModel,
      trialProvider: aiConfig.trialProvider || "gemini",
      trialModel: aiConfig.trialModel,
      dailyQuota: aiConfig.dailyQuota,
      monthlyQuota: aiConfig.monthlyQuota,
      maxTrialCount: trialLimit,
    },
  };
}

function sanitizeAdminUserRow(u, aiConfig) {
  const nowIso = new Date().toISOString();
  const quota = getEffectiveQuotaUsage(u, aiConfig, nowIso);
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    emailVerified: Boolean(u.emailVerified),
    providers: u.providers || [],
    role: u.role,
    status: u.status,
    trial: {
      used: u.trial?.used || 0,
      limit: aiConfig.maxTrialCount || 3,
      lastUsedAt: u.trial?.lastUsedAt || null,
    },
    quota: {
      dailyUsed: quota.dailyUsed,
      dailyLimit: quota.dailyLimit,
      monthlyUsed: quota.monthlyUsed,
      monthlyLimit: quota.monthlyLimit,
    },
    lastGeo: u.lastGeo || null,
    hasDeviceSignal: Boolean(u.lastDeviceHash),
    lastIpHashPrefix: u.lastIpHash ? u.lastIpHash.slice(0, 8) : "",
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    lastSeenAt: u.lastSeenAt,
  };
}

function resolveAdminSecretKey(aiConfig, kind) {
  const managedProvider = String(aiConfig.managedProvider || "gemini").toLowerCase().trim();
  const trialProvider = String(aiConfig.trialProvider || "gemini").toLowerCase().trim();
  const enc = kind === "trial" ? aiConfig.trialApiKeyEnc : aiConfig.managedApiKeyEnc;
  const aad = kind === "trial" ? "admin:trial" : "admin:managed";
  if (enc) {
    try {
      const decrypted = decryptSecret(enc, aad);
      if (decrypted) return decrypted;
    } catch {
      // Fall back to env vars if key rotation/corruption occurred
    }
  }
  if (kind === "trial") {
    if (trialProvider === "gemini") {
      const envTrial = String(process.env.GEMINI_TRIAL_API_KEY || "").trim();
      if (envTrial) return envTrial;
    }
    if (trialProvider === managedProvider && aiConfig.managedApiKeyEnc) {
      try {
        const fallbackManaged = decryptSecret(aiConfig.managedApiKeyEnc, "admin:managed");
        if (fallbackManaged) return fallbackManaged;
      } catch {}
    }
    if (trialProvider === "gemini") {
      return String(process.env.GEMINI_MANAGED_API_KEY || "").trim();
    }
    return "";
  }
  if (managedProvider === "gemini") {
    const envManaged = String(process.env.GEMINI_MANAGED_API_KEY || "").trim();
    if (envManaged) return envManaged;
  }
  if (managedProvider === trialProvider && aiConfig.trialApiKeyEnc) {
    try {
      const fallbackTrial = decryptSecret(aiConfig.trialApiKeyEnc, "admin:trial");
      if (fallbackTrial) return fallbackTrial;
    } catch {}
  }
  if (managedProvider === "gemini") {
    return String(process.env.GEMINI_TRIAL_API_KEY || "").trim();
  }
  return "";
}

function buildAdminAiConfigResponse(aiConfig) {
  const managedProvider = String(aiConfig.managedProvider || "gemini").toLowerCase().trim();
  const trialProvider = String(aiConfig.trialProvider || "gemini").toLowerCase().trim();
  const managedEnvSet =
    managedProvider === "gemini" && Boolean(String(process.env.GEMINI_MANAGED_API_KEY || "").trim());
  const trialEnvSet =
    trialProvider === "gemini" && Boolean(String(process.env.GEMINI_TRIAL_API_KEY || "").trim());
  const managedEnvHint = managedEnvSet
    ? maskApiKey(process.env.GEMINI_MANAGED_API_KEY)
    : "";
  const trialEnvHint = trialEnvSet ? maskApiKey(process.env.GEMINI_TRIAL_API_KEY) : "";

  return {
    managedProvider,
    managedModel:
      aiConfig.managedModel ||
      PROVIDER_REGISTRY[managedProvider]?.defaultModel ||
      "gemini-3.1-flash-lite",
    managedBaseUrl: aiConfig.managedBaseUrl || "",
    managedTemperature:
      typeof aiConfig.managedTemperature === "number" && Number.isFinite(aiConfig.managedTemperature)
        ? aiConfig.managedTemperature
        : 0.2,
    managedSystemPromptOverride: aiConfig.managedSystemPromptOverride || "",
    trialProvider,
    trialModel:
      aiConfig.trialModel ||
      PROVIDER_REGISTRY[trialProvider]?.defaultModel ||
      "gemini-3.1-flash-lite",
    trialBaseUrl: aiConfig.trialBaseUrl || "",
    trialTemperature:
      typeof aiConfig.trialTemperature === "number" && Number.isFinite(aiConfig.trialTemperature)
        ? aiConfig.trialTemperature
        : 0.2,
    trialSystemPromptOverride: aiConfig.trialSystemPromptOverride || "",
    monthlyQuota: aiConfig.monthlyQuota,
    dailyQuota: aiConfig.dailyQuota,
    maxTrialCount: aiConfig.maxTrialCount,
    hasManagedKey: Boolean(aiConfig.managedApiKeyEnc || managedEnvSet),
    managedKeyHint: aiConfig.managedKeyHint || managedEnvHint,
    managedKeySource: aiConfig.managedApiKeyEnc
      ? "vault"
      : managedEnvSet
      ? "env"
      : "none",
    hasTrialKey: Boolean(aiConfig.trialApiKeyEnc || trialEnvSet),
    trialKeyHint: aiConfig.trialKeyHint || trialEnvHint,
    trialKeySource: aiConfig.trialApiKeyEnc ? "vault" : trialEnvSet ? "env" : "none",
    updatedAt: aiConfig.updatedAt || null,
    updatedBy: aiConfig.updatedBy || null,
  };
}

/**
 * Creates Connect/HTTP middleware providing:
 * - Multi-user Firebase Auth + local dev test auth
 * - Cloud-synced per-user mind maps (plus local fallback for single-user Docker mode)
 * - Hybrid BYOK security (AES-256-GCM Encrypted Cloud Vault & Session-only RAM proxy)
 * - 3-try Free AI Trial with anti-abuse (normalized email, disposable block, device FP + cookie, IP/geo)
 * - Admin-managed unlimited AI access
 * - Server-side paginated Admin Dashboard API
 */
export function createApiMiddleware(
  dataDir = getDefaultDataDir(),
  options = {}
) {
  loadServerEnv();
  const resolvedDataDir = path.resolve(dataDir);
  const mapsDir = path.join(resolvedDataDir, "maps");
  const uploadsDir = path.join(resolvedDataDir, "uploads");
  const db =
    options.db || createDatabase(resolvedDataDir, { forceLocal: Boolean(options.forceLocal) });
  const cloudMapsRequireAuth = Boolean(
    db.isFirebaseEnabled || db.dbBackend === "mongodb" || options.requireAuthForCloudMaps
  );
  const llmFetch = options.llmFetch || globalThis.fetch;

  let initPromise = null;
  function ensureDirs() {
    if (!initPromise) {
      initPromise = Promise.all([
        fs.mkdir(mapsDir, { recursive: true }),
        fs.mkdir(uploadsDir, { recursive: true }),
      ]).catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  return async function apiMiddleware(req, res, next) {
    const reqUrl = new URL(req.url || "/", "http://localhost");
    const pathname = reqUrl.pathname;

    if (!pathname.startsWith("/api/") && !pathname.startsWith("/uploads/")) {
      return next();
    }

    try {
      await ensureDirs();

      // Health check endpoint
      if (req.method === "GET" && pathname === "/api/health") {
        return sendJson(res, 200, {
          status: "ok",
          storageDir: resolvedDataDir,
          dbBackend: db.dbBackend || "local",
          firebaseConfigured: db.isFirebaseEnabled,
          serverless: isVercelRuntime(),
          maxUploadBytes: getMaxUploadBytes(),
          timestamp: new Date().toISOString(),
        });
      }

      const signals = extractRequestSignals(req);
      const cookieHeaderObj = signals.setCookieHeader
        ? { "Set-Cookie": signals.setCookieHeader }
        : {};

      const requireAuth = async () => {
        const auth = await verifyAuthRequest(req, db, signals);
        if (!auth.authenticated) {
          const err = new Error("Authentication required.");
          err.statusCode = 401;
          err.code = "AUTH_REQUIRED";
          throw err;
        }
        return auth;
      };

      const requireAdmin = async () => {
        const auth = await requireAuth();
        if (!auth.isAdmin) {
          const err = new Error("Admin access required.");
          err.statusCode = 403;
          err.code = "ADMIN_REQUIRED";
          throw err;
        }
        return auth;
      };

      // -----------------------------------------------------------------------
      // Auth & Account Endpoints
      // -----------------------------------------------------------------------
      if (req.method === "GET" && pathname === "/api/auth/me") {
        const auth = await verifyAuthRequest(req, db, signals);
        const aiConfig = await db.getAdminAiConfig();
        if (!auth.authenticated) {
          return sendJson(
            res,
            200,
            {
              authenticated: false,
              firebaseConfigured: db.isFirebaseEnabled,
              isAdmin: false,
              aiLimits: {
                managedProvider: aiConfig.managedProvider || "gemini",
                managedModel: aiConfig.managedModel,
                trialProvider: aiConfig.trialProvider || "gemini",
                trialModel: aiConfig.trialModel,
                dailyQuota: aiConfig.dailyQuota,
                monthlyQuota: aiConfig.monthlyQuota,
                maxTrialCount: aiConfig.maxTrialCount,
              },
            },
            cookieHeaderObj
          );
        }
        const byokVault = await db.getByokVault(auth.uid);
        return sendJson(
          res,
          200,
          buildPublicAccountState(auth, aiConfig, byokVault, db),
          cookieHeaderObj
        );
      }

      if (req.method === "POST" && pathname === "/api/auth/sync-profile") {
        const auth = await requireAuth();
        const body = await readJsonBody(req);
        const patch = {};
        if (typeof body.displayName === "string" && body.displayName.trim()) {
          patch.displayName = body.displayName.trim().slice(0, 120);
        }
        if (typeof body.photoURL === "string" && body.photoURL.trim()) {
          patch.photoURL = body.photoURL.trim().slice(0, 500);
        }
        if (Object.keys(patch).length > 0) {
          auth.user = await db.upsertUser(auth.uid, patch);
        }
        const [aiConfig, byokVault] = await Promise.all([
          db.getAdminAiConfig(),
          db.getByokVault(auth.uid),
        ]);
        return sendJson(
          res,
          200,
          buildPublicAccountState(auth, aiConfig, byokVault, db),
          cookieHeaderObj
        );
      }

      // -----------------------------------------------------------------------
      // BYOK Encrypted Cloud Vault Endpoints
      // -----------------------------------------------------------------------
      if (pathname === "/api/ai/byok") {
        const auth = await requireAuth();

        if (req.method === "GET") {
          const vault = await db.getByokVault(auth.uid);
          if (!vault) {
            return sendJson(res, 200, { configured: false });
          }
          return sendJson(res, 200, {
            configured: true,
            provider: vault.provider,
            model: vault.model,
            baseUrl: vault.baseUrl || "",
            keyHint: vault.keyHint || "",
            updatedAt: vault.updatedAt || null,
          });
        }

        if (req.method === "PUT") {
          const body = await readJsonBody(req);
          const provider = String(body.provider || "openai").toLowerCase().trim();
          if (!ALLOWED_PROVIDERS.has(provider)) {
            return sendJson(res, 400, { error: "Unsupported LLM provider." });
          }
          const model = String(body.model || "").trim().slice(0, 120);
          let baseUrl = "";
          if (provider === "custom") {
            baseUrl = validateExternalBaseUrl(body.baseUrl);
          }

          const rawKey = String(body.apiKey || "").trim();
          const existing = await db.getByokVault(auth.uid);
          if (!rawKey && !existing?.encryptedKey) {
            return sendJson(res, 400, { error: "API key is required to save in the vault." });
          }

          const now = new Date().toISOString();
          const encryptedKey = rawKey
            ? encryptSecret(rawKey, `byok:${auth.uid}`)
            : existing.encryptedKey;
          const keyHint = rawKey ? maskApiKey(rawKey) : existing.keyHint;

          const record = {
            uid: auth.uid,
            provider,
            model,
            baseUrl,
            encryptedKey,
            keyHint,
            updatedAt: now,
          };
          await db.saveByokVault(auth.uid, record);
          return sendJson(res, 200, {
            ok: true,
            configured: true,
            provider: record.provider,
            model: record.model,
            baseUrl: record.baseUrl,
            keyHint: record.keyHint,
            updatedAt: record.updatedAt,
          });
        }

        if (req.method === "DELETE") {
          await db.deleteByokVault(auth.uid);
          return sendJson(res, 200, { ok: true, configured: false });
        }
      }

      // -----------------------------------------------------------------------
      // Admin Dashboard Endpoints (Strictly Admin-Only, Server-Side Paginated)
      // -----------------------------------------------------------------------
      if (req.method === "GET" && pathname === "/api/admin/overview") {
        await requireAdmin();
        const overview = await db.getAdminOverview();
        return sendJson(res, 200, overview);
      }

      if (req.method === "GET" && pathname === "/api/admin/users") {
        await requireAdmin();
        const page = Number(reqUrl.searchParams.get("page") || "1");
        const pageSize = Number(reqUrl.searchParams.get("pageSize") || "20");
        const search = reqUrl.searchParams.get("search") || "";
        const roleFilter = reqUrl.searchParams.get("role") || "all";
        const planFilter = reqUrl.searchParams.get("plan") || "all";
        const statusFilter = reqUrl.searchParams.get("status") || "all";
        const sortBy = reqUrl.searchParams.get("sortBy") || "updatedAt";
        const sortDir = reqUrl.searchParams.get("sortDir") || "desc";

        const [result, aiConfig] = await Promise.all([
          db.listUsersPaginated({
            page,
            pageSize,
            search,
            roleFilter,
            planFilter,
            statusFilter,
            sortBy,
            sortDir,
          }),
          db.getAdminAiConfig(),
        ]);

        return sendJson(res, 200, {
          ...result,
          items: result.items.map((u) => sanitizeAdminUserRow(u, aiConfig)),
        });
      }

      if (req.method === "PATCH" && pathname.startsWith("/api/admin/users/")) {
        await requireAdmin();
        const targetUid = decodeURIComponent(pathname.slice("/api/admin/users/".length));
        const existing = await db.getUser(targetUid);
        if (!existing) {
          return sendJson(res, 404, { error: "User not found." });
        }

        const body = await readJsonBody(req);
        const patch = {};
        const nowIso = new Date().toISOString();

        if (body.role === "admin" || body.role === "user") {
          patch.role = body.role;
        }
        if (body.status === "active" || body.status === "suspended") {
          patch.status = body.status;
        }
        if (body.resetTrials === true) {
          patch.trial = { used: 0, lastUsedAt: null };
          if (typeof db.resetTrialUsageForUser === "function") {
            await db.resetTrialUsageForUser(targetUid);
          }
        }
        if (body.resetQuota === true) {
          patch.quota = {
            dailyUsed: 0,
            dailyResetKey: nowIso.slice(0, 10),
            monthlyUsed: 0,
            monthlyResetKey: nowIso.slice(0, 7),
          };
        }

        const updated = await db.updateUserAdmin(targetUid, patch);
        const aiConfig = await db.getAdminAiConfig();
        return sendJson(res, 200, {
          ok: true,
          user: sanitizeAdminUserRow(updated, aiConfig),
        });
      }

      if (pathname === "/api/admin/ai-config") {
        const adminAuth = await requireAdmin();

        if (req.method === "GET") {
          const aiConfig = await db.getAdminAiConfig();
          return sendJson(res, 200, buildAdminAiConfigResponse(aiConfig));
        }

        if (req.method === "PUT") {
          const body = await readJsonBody(req);
          const current = await db.getAdminAiConfig();
          const patch = {
            updatedBy: adminAuth.user.email || adminAuth.uid,
          };

          if (typeof body.managedProvider === "string" && body.managedProvider.trim()) {
            const p = body.managedProvider.toLowerCase().trim();
            if (!ALLOWED_PROVIDERS.has(p)) {
              return sendJson(res, 400, {
                error: "Unsupported managed LLM provider.",
                code: "UNSUPPORTED_PROVIDER",
              });
            }
            patch.managedProvider = p;
          }
          if (typeof body.trialProvider === "string" && body.trialProvider.trim()) {
            const p = body.trialProvider.toLowerCase().trim();
            if (!ALLOWED_PROVIDERS.has(p)) {
              return sendJson(res, 400, {
                error: "Unsupported trial LLM provider.",
                code: "UNSUPPORTED_PROVIDER",
              });
            }
            patch.trialProvider = p;
          }

          const effectiveManagedProvider = patch.managedProvider || current.managedProvider || "gemini";
          const effectiveTrialProvider = patch.trialProvider || current.trialProvider || "gemini";

          if (effectiveManagedProvider === "custom") {
            const rawUrl =
              body.managedBaseUrl !== undefined ? body.managedBaseUrl : current.managedBaseUrl;
            patch.managedBaseUrl = validateExternalBaseUrl(rawUrl);
          } else if (body.managedProvider !== undefined || body.managedBaseUrl !== undefined) {
            patch.managedBaseUrl = "";
          }

          if (effectiveTrialProvider === "custom") {
            const rawUrl =
              body.trialBaseUrl !== undefined ? body.trialBaseUrl : current.trialBaseUrl;
            patch.trialBaseUrl = validateExternalBaseUrl(rawUrl);
          } else if (body.trialProvider !== undefined || body.trialBaseUrl !== undefined) {
            patch.trialBaseUrl = "";
          }

          if (typeof body.managedModel === "string" && body.managedModel.trim()) {
            patch.managedModel = body.managedModel.trim().slice(0, 120);
          }
          if (typeof body.trialModel === "string" && body.trialModel.trim()) {
            patch.trialModel = body.trialModel.trim().slice(0, 120);
          }
          if (body.managedTemperature !== undefined) {
            const t = Number(body.managedTemperature);
            if (Number.isFinite(t)) {
              patch.managedTemperature = Math.max(0, Math.min(2, Math.round(t * 100) / 100));
            }
          }
          if (body.trialTemperature !== undefined) {
            const t = Number(body.trialTemperature);
            if (Number.isFinite(t)) {
              patch.trialTemperature = Math.max(0, Math.min(2, Math.round(t * 100) / 100));
            }
          }
          if (typeof body.managedSystemPromptOverride === "string") {
            patch.managedSystemPromptOverride = body.managedSystemPromptOverride.trim().slice(0, 4000);
          }
          if (typeof body.trialSystemPromptOverride === "string") {
            patch.trialSystemPromptOverride = body.trialSystemPromptOverride.trim().slice(0, 4000);
          }
          if (body.monthlyQuota !== undefined) {
            patch.monthlyQuota = Math.max(1, Math.min(10000, Math.round(Number(body.monthlyQuota) || 150)));
          }
          if (body.dailyQuota !== undefined) {
            patch.dailyQuota = Math.max(1, Math.min(2000, Math.round(Number(body.dailyQuota) || 15)));
          }
          if (body.maxTrialCount !== undefined) {
            patch.maxTrialCount = Math.max(0, Math.min(20, Math.round(Number(body.maxTrialCount) || 3)));
          }

          if (body.clearManagedKey === true) {
            patch.managedApiKeyEnc = null;
            patch.managedKeyHint = "";
          } else if (typeof body.managedApiKey === "string" && body.managedApiKey.trim()) {
            const key = body.managedApiKey.trim();
            patch.managedApiKeyEnc = encryptSecret(key, "admin:managed");
            patch.managedKeyHint = maskApiKey(key);
          }

          if (body.clearTrialKey === true) {
            patch.trialApiKeyEnc = null;
            patch.trialKeyHint = "";
          } else if (typeof body.trialApiKey === "string" && body.trialApiKey.trim()) {
            const key = body.trialApiKey.trim();
            patch.trialApiKeyEnc = encryptSecret(key, "admin:trial");
            patch.trialKeyHint = maskApiKey(key);
          }

          const updated = await db.saveAdminAiConfig(patch);
          return sendJson(res, 200, {
            ok: true,
            config: buildAdminAiConfigResponse(updated),
          });
        }
      }

      if (req.method === "POST" && pathname === "/api/admin/ai-config/test") {
        await requireAdmin();
        const body = await readJsonBody(req);
        const target = body.target === "trial" ? "trial" : "managed";
        const aiConfig = await db.getAdminAiConfig();
        const defaultProvider =
          (target === "trial" ? aiConfig.trialProvider : aiConfig.managedProvider) || "gemini";
        const provider = String(body.provider || defaultProvider).toLowerCase().trim();
        if (!ALLOWED_PROVIDERS.has(provider)) {
          return sendJson(res, 400, {
            error: "Unsupported LLM provider.",
            code: "UNSUPPORTED_PROVIDER",
          });
        }
        let baseUrl = "";
        if (provider === "custom") {
          const rawUrl =
            body.baseUrl !== undefined
              ? body.baseUrl
              : target === "trial"
              ? aiConfig.trialBaseUrl
              : aiConfig.managedBaseUrl;
          baseUrl = validateExternalBaseUrl(rawUrl);
        }

        const effectiveConfigForKey = {
          ...aiConfig,
          ...(target === "trial" ? { trialProvider: provider } : { managedProvider: provider }),
        };
        const apiKey =
          (typeof body.apiKey === "string" && body.apiKey.trim()) ||
          resolveAdminSecretKey(effectiveConfigForKey, target);
        const model =
          (typeof body.model === "string" && body.model.trim()) ||
          (target === "trial" ? aiConfig.trialModel : aiConfig.managedModel) ||
          PROVIDER_REGISTRY[provider]?.defaultModel ||
          "gemini-3.1-flash-lite";

        if (!apiKey) {
          return sendJson(res, 400, {
            error: `No ${target} ${PROVIDER_REGISTRY[provider]?.label || provider} API key configured yet.`,
          });
        }

        const result = await callUpstreamLlm({
          provider,
          apiKey,
          model,
          baseUrl,
          systemPrompt: "Respond with OK.",
          conversation: [{ role: "user", content: "Ping" }],
          maxOutputTokens: 32,
          temperature: body.temperature,
          fetchImpl: llmFetch,
        });
        if (!result.ok) {
          return sendJson(res, result.status || 502, {
            ok: false,
            error: result.error,
          });
        }
        return sendJson(res, 200, {
          ok: true,
          provider,
          model,
          target,
          reply: result.text || "OK",
        });
      }

      // -----------------------------------------------------------------------
      // Mind Map Endpoints (Multi-user Cloud Scoped when Authenticated)
      // -----------------------------------------------------------------------
      if (req.method === "GET" && pathname === "/api/maps") {
        const auth = await verifyAuthRequest(req, db, signals);
        if (auth.authenticated) {
          const summaries = await db.listUserMaps(auth.uid);
          return sendJson(res, 200, summaries);
        }
        if (cloudMapsRequireAuth) {
          return sendJson(res, 401, {
            error: "Sign in to sync cloud maps. Guest maps are saved locally in your browser.",
          });
        }

        const entries = await fs.readdir(mapsDir, { withFileTypes: true });
        const summaries = [];
        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
          try {
            const fullPath = path.join(mapsDir, entry.name);
            const raw = await fs.readFile(fullPath, "utf8");
            const doc = JSON.parse(raw);
            summaries.push({
              id: doc.id || entry.name.replace(/\.json$/, ""),
              title: doc.title || "Untitled Mind Map",
              updatedAt: doc.updatedAt || new Date().toISOString(),
              nodeCount: doc.nodes ? Object.keys(doc.nodes).length : 0,
            });
          } catch {
            // Skip malformed JSON files instead of failing the listing
          }
        }
        summaries.sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        return sendJson(res, 200, summaries);
      }

      if (req.method === "POST" && pathname === "/api/maps") {
        const auth = await verifyAuthRequest(req, db, signals);
        if (!auth.authenticated && cloudMapsRequireAuth) {
          return sendJson(res, 401, { error: "Sign in required for cloud map sync." });
        }

        const doc = await readJsonBody(req);
        const mapId = sanitizeMapId(doc.id) || `map-${crypto.randomUUID().slice(0, 8)}`;

        if (auth.authenticated) {
          const saved = await db.saveUserMap(auth.uid, mapId, doc);
          return sendJson(res, 200, saved);
        }

        const now = new Date().toISOString();
        const savedDoc = { ...doc, id: mapId, updatedAt: now };
        await fs.writeFile(
          path.join(mapsDir, `${mapId}.json`),
          JSON.stringify(savedDoc, null, 2),
          "utf8"
        );
        return sendJson(res, 200, { ok: true, id: mapId, updatedAt: now });
      }

      if (pathname.startsWith("/api/maps/")) {
        const auth = await verifyAuthRequest(req, db, signals);
        if (!auth.authenticated && cloudMapsRequireAuth) {
          return sendJson(res, 401, { error: "Sign in required for cloud map sync." });
        }

        const rawId = decodeURIComponent(pathname.slice("/api/maps/".length));
        const mapId = sanitizeMapId(rawId);
        if (!mapId) {
          return sendJson(res, 400, { error: "Invalid map id" });
        }

        if (auth.authenticated) {
          if (req.method === "GET") {
            const doc = await db.getUserMap(auth.uid, mapId);
            if (!doc) return sendJson(res, 404, { error: "Map not found" });
            return sendJson(res, 200, doc);
          }
          if (req.method === "PUT") {
            const doc = await readJsonBody(req);
            const saved = await db.saveUserMap(auth.uid, mapId, doc);
            return sendJson(res, 200, saved);
          }
          if (req.method === "DELETE") {
            const deleted = await db.deleteUserMap(auth.uid, mapId);
            if (!deleted) return sendJson(res, 404, { error: "Map not found" });
            return sendJson(res, 200, { ok: true, id: mapId });
          }
        }

        const filePath = path.join(mapsDir, `${mapId}.json`);
        if (req.method === "GET") {
          try {
            const content = await fs.readFile(filePath, "utf8");
            res.writeHead(200, {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            });
            return res.end(content);
          } catch (err) {
            if (err && err.code === "ENOENT") {
              return sendJson(res, 404, { error: "Map not found" });
            }
            throw err;
          }
        }

        if (req.method === "PUT") {
          const doc = await readJsonBody(req);
          const now = new Date().toISOString();
          const savedDoc = { ...doc, id: mapId, updatedAt: now };
          await fs.writeFile(filePath, JSON.stringify(savedDoc, null, 2), "utf8");
          return sendJson(res, 200, { ok: true, id: mapId, updatedAt: now });
        }

        if (req.method === "DELETE") {
          try {
            await fs.unlink(filePath);
            return sendJson(res, 200, { ok: true, id: mapId });
          } catch (err) {
            if (err && err.code === "ENOENT") {
              return sendJson(res, 404, { error: "Map not found" });
            }
            throw err;
          }
        }
      }

      // Upload image or attachment: POST /api/uploads
      if (req.method === "POST" && pathname === "/api/uploads") {
        const body = await readJsonBody(req);
        const safeName = sanitizeFilename(body.name || "attachment");
        const dataUrl = String(body.dataUrl || "");
        const parsedDataUrl = extractBase64FromDataUrl(dataUrl);
        if (!parsedDataUrl) {
          return sendJson(res, 400, { error: "Expected base64 dataUrl" });
        }

        const mimeType = body.mimeType || parsedDataUrl.mimeType || "application/octet-stream";
        const buffer = Buffer.from(parsedDataUrl.base64, "base64");
        const maxUploadBytes = getMaxUploadBytes();
        if (buffer.length > maxUploadBytes) {
          return sendJson(res, 413, {
            error: isVercelRuntime()
              ? "Uploaded file exceeds Vercel's 4.5 MB serverless request payload limit (keep files under 3 MB due to base64 encoding)."
              : "Uploaded file exceeds 25MB limit",
            code: "UPLOAD_TOO_LARGE",
            maxUploadBytes,
          });
        }

        let uid = null;
        if (req.headers?.authorization) {
          try {
            const auth = await verifyAuthRequest(req, db, signals);
            if (auth.authenticated) uid = auth.uid;
          } catch {
            // Guests or expired tokens can still upload node assets
          }
        }

        const safeId = crypto.randomUUID().slice(0, 8);
        const storedName = `${safeId}-${safeName}`;
        if (typeof db.saveUploadedFile === "function") {
          await db.saveUploadedFile(storedName, buffer, {
            mimeType,
            originalName: safeName,
            uid,
          });
        } else {
          const destPath = path.join(uploadsDir, storedName);
          await fs.writeFile(destPath, buffer);
        }

        return sendJson(res, 200, {
          url: `/uploads/${storedName}`,
          name: safeName,
          size: buffer.length,
          mimeType,
        });
      }

      // -----------------------------------------------------------------------
      // Live Model Discovery: GET | POST /api/llm/models
      // Proxies native /models endpoints using byok_vault, X-BYOK-Key, or managed
      // -----------------------------------------------------------------------
      if ((req.method === "GET" || req.method === "POST") && pathname === "/api/llm/models") {
        const body = req.method === "POST" ? await readJsonBody(req) : {};
        const headerByokKey = String(req.headers["x-byok-key"] || "").trim();
        const bodyApiKey = String(body.apiKey || "").trim();

        const rawMode = String(body.mode || reqUrl.searchParams.get("mode") || "")
          .trim()
          .toLowerCase();
        const mode = rawMode || (headerByokKey || bodyApiKey ? "byok_session" : "byok_vault");
        if (!["managed", "trial", "byok_vault", "byok_session"].includes(mode)) {
          return sendJson(res, 400, { error: "Unsupported AI mode." });
        }

        const requestedProvider = String(
          body.provider ?? reqUrl.searchParams.get("provider") ?? ""
        )
          .toLowerCase()
          .trim();
        const requestedBaseUrl = String(
          body.baseUrl ?? reqUrl.searchParams.get("baseUrl") ?? ""
        ).trim();

        if (requestedProvider && !ALLOWED_PROVIDERS.has(requestedProvider)) {
          return sendJson(res, 400, {
            error: "Unsupported LLM provider.",
            code: "UNSUPPORTED_PROVIDER",
          });
        }

        let provider = requestedProvider || "gemini";
        let apiKey = "";
        let baseUrl = requestedBaseUrl;

        if (mode === "byok_session") {
          if (provider === "custom") {
            baseUrl = validateExternalBaseUrl(baseUrl);
          }
          apiKey = headerByokKey || bodyApiKey;
          if (!apiKey) {
            return sendJson(res, 400, {
              error: "Enter an API key to fetch live models for this provider.",
              code: "BYOK_MISSING",
            });
          }
        } else if (mode === "byok_vault") {
          const auth = await requireAuth();
          if (auth.user.status === "suspended") {
            return sendJson(res, 403, { error: "Account is suspended." });
          }
          const vault = await db.getByokVault(auth.uid);
          if (!vault || !vault.encryptedKey) {
            return sendJson(res, 400, {
              error: "No BYOK API key is saved in your Encrypted Cloud Vault.",
              code: "BYOK_NOT_CONFIGURED",
            });
          }
          const vaultProvider = String(vault.provider || "openai").toLowerCase().trim();
          if (requestedProvider && vaultProvider && requestedProvider !== vaultProvider) {
            return sendJson(res, 400, {
              error: `Saved Cloud Vault key is configured for ${vaultProvider}. Save a key for ${requestedProvider} or switch to Session-Only (RAM).`,
              code: "BYOK_PROVIDER_MISMATCH",
            });
          }
          provider = requestedProvider || vaultProvider;
          baseUrl = requestedBaseUrl || vault.baseUrl || "";
          if (provider === "custom") {
            baseUrl = validateExternalBaseUrl(baseUrl);
          }
          apiKey = decryptSecret(vault.encryptedKey, `byok:${auth.uid}`);
        } else if (mode === "managed") {
          const auth = await requireAuth();
          if (!auth.isAdmin) {
            return sendJson(res, 403, {
              error:
                "Server-managed AI is restricted to administrators. Use your free AI trials or switch to free BYOK with your own API key.",
              code: "MANAGED_ADMIN_ONLY",
            });
          }
          const aiConfig = await db.getAdminAiConfig();
          const adminTarget =
            String(body.adminTarget || reqUrl.searchParams.get("adminTarget") || "")
              .trim()
              .toLowerCase() === "trial"
              ? "trial"
              : "managed";
          const savedProvider =
            (adminTarget === "trial" ? aiConfig.trialProvider : aiConfig.managedProvider) ||
            "gemini";
          provider = requestedProvider || String(savedProvider).toLowerCase().trim();
          const savedBaseUrl =
            adminTarget === "trial" ? aiConfig.trialBaseUrl : aiConfig.managedBaseUrl;
          baseUrl = provider === "custom" ? validateExternalBaseUrl(requestedBaseUrl || savedBaseUrl) : "";
          const effectiveForKey = {
            ...aiConfig,
            ...(adminTarget === "trial"
              ? { trialProvider: provider }
              : { managedProvider: provider }),
          };
          apiKey = headerByokKey || bodyApiKey || resolveAdminSecretKey(effectiveForKey, adminTarget);
          if (!apiKey) {
            return sendJson(res, 503, {
              error: `No ${adminTarget} ${PROVIDER_REGISTRY[provider]?.label || provider} API key is configured yet.`,
              code: "SERVER_AI_NOT_CONFIGURED",
            });
          }
        } else {
          // trial mode: return configured trial model without exposing server credentials
          await requireAuth();
          const aiConfig = await db.getAdminAiConfig();
          const trialProvider = String(aiConfig.trialProvider || "gemini").toLowerCase().trim();
          const trialModel =
            aiConfig.trialModel ||
            PROVIDER_REGISTRY[trialProvider]?.defaultModel ||
            "gemini-3.1-flash-lite";
          return sendJson(
            res,
            200,
            {
              ok: true,
              provider: trialProvider,
              models: [{ id: trialModel, label: trialModel }],
              fetchedAt: new Date().toISOString(),
            },
            cookieHeaderObj
          );
        }

        try {
          const result = await fetchUpstreamModels({
            provider,
            apiKey,
            baseUrl,
            fetchImpl: llmFetch,
          });
          if (!result.ok) {
            return sendJson(res, result.status || 502, {
              ok: false,
              error: result.error || "Failed to fetch provider models.",
              code: "UPSTREAM_MODELS_ERROR",
            });
          }
          return sendJson(
            res,
            200,
            {
              ok: true,
              provider,
              models: result.models || [],
              fetchedAt: new Date().toISOString(),
            },
            cookieHeaderObj
          );
        } catch (fetchErr) {
          const status =
            fetchErr && typeof fetchErr.statusCode === "number" ? fetchErr.statusCode : 502;
          return sendJson(res, status, {
            ok: false,
            error:
              fetchErr instanceof Error
                ? fetchErr.message
                : "Failed to fetch live models from provider API.",
            code:
              fetchErr && typeof fetchErr === "object" && "code" in fetchErr && fetchErr.code
                ? fetchErr.code
                : "UPSTREAM_MODELS_ERROR",
          });
        }
      }

      // -----------------------------------------------------------------------
      // Proxy LLM Mind Map requests: POST /api/llm/chat
      // Modes: "managed" | "trial" | "byok_vault" | "byok_session"
      // -----------------------------------------------------------------------
      if (req.method === "POST" && pathname === "/api/llm/chat") {
        const body = await readJsonBody(req);
        const headerByokKey = String(req.headers["x-byok-key"] || "").trim();
        const bodyApiKey = String(body.apiKey || "").trim();

        let mode = String(body.mode || "").trim().toLowerCase();
        if (!mode) {
          mode = headerByokKey || bodyApiKey ? "byok_session" : "trial";
        }
        if (!["managed", "trial", "byok_vault", "byok_session"].includes(mode)) {
          return sendJson(res, 400, { error: "Unsupported AI mode." });
        }

        const systemPrompt = String(body.systemPrompt || "");
        const rawMessages = Array.isArray(body.messages) ? body.messages : [];
        const conversation = rawMessages.filter(
          (m) => m && (m.role === "user" || m.role === "assistant")
        );

        const requestedProvider =
          typeof body.provider === "string" && body.provider.trim()
            ? body.provider.trim().toLowerCase()
            : "";
        let provider = requestedProvider || "openai";
        let apiKey = "";
        let model = String(body.model || "").trim();
        let baseUrl = String(body.baseUrl || "").trim();
        const temperature = body.temperature;
        let maxOutputTokens;
        let auth = { authenticated: false, uid: null, user: null, isAdmin: false };

        if (mode === "byok_session") {
          apiKey = headerByokKey || bodyApiKey;
          if (!apiKey) {
            return sendJson(res, 400, {
              error:
                "Missing LLM provider API key. Please add your API key in the chat settings.",
            });
          }
          if (!ALLOWED_PROVIDERS.has(provider)) {
            return sendJson(res, 400, { error: "Unsupported LLM provider." });
          }
          if (provider === "custom") {
            baseUrl = validateExternalBaseUrl(baseUrl);
          }
        } else if (mode === "byok_vault") {
          auth = await requireAuth();
          if (auth.user.status === "suspended") {
            return sendJson(res, 403, { error: "Account is suspended." });
          }
          const vault = await db.getByokVault(auth.uid);
          if (!vault || !vault.encryptedKey) {
            return sendJson(res, 400, {
              error: "No BYOK API key is saved in your Encrypted Cloud Vault.",
              code: "BYOK_NOT_CONFIGURED",
            });
          }
          const vaultProvider = String(vault.provider || "openai").toLowerCase().trim();
          if (requestedProvider && vaultProvider && requestedProvider !== vaultProvider) {
            return sendJson(res, 400, {
              error: `Saved Cloud Vault key is configured for ${vaultProvider}. Save a key for ${requestedProvider} or switch to Session-Only (RAM).`,
              code: "BYOK_PROVIDER_MISMATCH",
            });
          }
          apiKey = decryptSecret(vault.encryptedKey, `byok:${auth.uid}`);
          provider = requestedProvider || vaultProvider;
          if (!ALLOWED_PROVIDERS.has(provider)) {
            return sendJson(res, 400, { error: "Unsupported LLM provider." });
          }
          model = model || vault.model || "";
          baseUrl = String(body.baseUrl || vault.baseUrl || "").trim();
          if (provider === "custom") {
            baseUrl = validateExternalBaseUrl(baseUrl);
          }
        } else if (mode === "trial") {
          auth = await requireAuth();
          if (auth.user.status === "suspended") {
            return sendJson(res, 403, { error: "Account is suspended." });
          }

          const aiConfig = await db.getAdminAiConfig();
          const maxTrials = aiConfig.maxTrialCount ?? 3;
          let normalizedEmailHash = "";
          let counts = null;

          if (!auth.isAdmin) {
            if (!auth.user.emailVerified) {
              return sendJson(
                res,
                403,
                {
                  error:
                    "Please verify your email address before using your 3 free AI trials (or use BYOK).",
                  code: "EMAIL_NOT_VERIFIED",
                },
                cookieHeaderObj
              );
            }
            if (isDisposableEmail(auth.user.email)) {
              return sendJson(
                res,
                403,
                {
                  error:
                    "Disposable temporary email addresses are not eligible for free AI trials. Please sign in with a permanent email or use BYOK.",
                  code: "DISPOSABLE_EMAIL",
                },
                cookieHeaderObj
              );
            }
            if (estimateAttachmentBytes(conversation) > getMaxManagedAttachmentBytes()) {
              return sendJson(res, 413, {
                error: isVercelRuntime()
                  ? "Attachments exceed the 3 MB limit for trial AI requests on Vercel (4.5 MB payload limit)."
                  : "Attachments exceed the 5 MB limit for trial AI requests.",
              });
            }

            const normalizedEmail = normalizeEmailForAntiAbuse(auth.user.email);
            normalizedEmailHash = normalizedEmail ? hmacHash(normalizedEmail, "email") : "";
            const nowMs = Date.now();
            const since24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
            const since30dIso = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString();

            counts = await db.getTrialUsageCounts({
              uid: auth.uid,
              normalizedEmailHash,
              deviceFingerprintHash: signals.deviceFingerprintHash,
              deviceCookieHash: signals.deviceCookieHash,
              ipHash: signals.ipHash,
              since24hIso,
              since30dIso,
            });

            if ((auth.user.trial?.used || 0) >= maxTrials || counts.uidCount >= maxTrials) {
              return sendJson(
                res,
                403,
                {
                  error: `You have used all ${maxTrials} free AI trials. Switch to free BYOK to continue using AI with your own API key.`,
                  code: "TRIAL_EXHAUSTED",
                },
                cookieHeaderObj
              );
            }

            if (normalizedEmailHash && counts.normalizedEmailCount >= maxTrials) {
              return sendJson(
                res,
                403,
                {
                  error:
                    "Free trial limit reached for this email address. Please use your own BYOK API key.",
                  code: "TRIAL_ABUSE_EMAIL",
                },
                cookieHeaderObj
              );
            }

            if (
              (signals.deviceFingerprintHash && counts.deviceFingerprintCount >= maxTrials) ||
              (signals.deviceCookieHash && counts.deviceCookieCount >= maxTrials)
            ) {
              return sendJson(
                res,
                403,
                {
                  error:
                    "Free trial limit reached on this device. Multi-account trial reuse is blocked; please use free BYOK with your own API key.",
                  code: "TRIAL_ABUSE_DEVICE",
                },
                cookieHeaderObj
              );
            }

            if (counts.ip24hCount >= maxTrials || counts.ip30dCount >= maxTrials * 2) {
              return sendJson(
                res,
                429,
                {
                  error:
                    "Too many free trial requests from this network/IP. Please switch to free BYOK with your own API key.",
                  code: "TRIAL_ABUSE_IP",
                },
                cookieHeaderObj
              );
            }
          }

          provider = String(aiConfig.trialProvider || "gemini").toLowerCase().trim();
          apiKey = resolveAdminSecretKey(aiConfig, "trial");
          if (!apiKey) {
            const label = PROVIDER_REGISTRY[provider]?.label || provider;
            return sendJson(res, 503, {
              error: `Free trial AI is temporarily unavailable (server ${label} key not configured yet). You can still use BYOK for free!`,
              code: "SERVER_AI_NOT_CONFIGURED",
            });
          }
          model =
            aiConfig.trialModel ||
            PROVIDER_REGISTRY[provider]?.defaultModel ||
            "gemini-3.1-flash-lite";
          baseUrl = provider === "custom" ? aiConfig.trialBaseUrl || "" : "";
          const trialTemperature = aiConfig.trialTemperature;
          const trialSystemPrompt = aiConfig.trialSystemPromptOverride
            ? `${systemPrompt}\n\nCUSTOM TRIAL INSTRUCTIONS:\n${aiConfig.trialSystemPromptOverride}`
            : systemPrompt;
          maxOutputTokens = 16384;

          const upstreamResult = await callUpstreamLlm({
            provider,
            apiKey,
            model,
            baseUrl,
            systemPrompt: trialSystemPrompt,
            conversation,
            maxOutputTokens,
            temperature: trialTemperature,
            fetchImpl: llmFetch,
          });
          if (!upstreamResult.ok) {
            return sendJson(res, upstreamResult.status || 502, {
              error: upstreamResult.error,
              providerStatus: upstreamResult.status,
              rawError: upstreamResult.rawError,
            });
          }

          const nowIso = new Date().toISOString();
          let trialRemaining = Math.max(0, maxTrials - (auth.user.trial?.used || 0));
          if (!auth.isAdmin) {
            await db.recordTrialUse({
              uid: auth.uid,
              normalizedEmailHash,
              deviceFingerprintHash: signals.deviceFingerprintHash,
              deviceCookieHash: signals.deviceCookieHash,
              ipHash: signals.ipHash,
              ipPrefixHash: signals.ipPrefixHash,
              geo: signals.geo,
              model,
              createdAt: nowIso,
            });
            const nextTrialUsed = Math.max(auth.user.trial?.used || 0, counts.uidCount) + 1;
            await db.upsertUser(auth.uid, {
              trial: { used: nextTrialUsed, lastUsedAt: nowIso },
            });
            trialRemaining = Math.max(0, maxTrials - nextTrialUsed);
          }
          await db.recordAiUsageLog({
            uid: auth.uid,
            mode: "trial",
            provider,
            model,
            geo: signals.geo,
            createdAt: nowIso,
          });

          return sendJson(
            res,
            200,
            {
              ok: true,
              text: upstreamResult.text,
              truncated: Boolean(upstreamResult.truncated),
              ...(upstreamResult.finishReason ? { finishReason: upstreamResult.finishReason } : {}),
              usage: {
                mode: "trial",
                model,
                unlimited: auth.isAdmin,
                trialRemaining,
              },
            },
            cookieHeaderObj
          );
        } else if (mode === "managed") {
          auth = await requireAuth();
          if (auth.user.status === "suspended") {
            return sendJson(res, 403, { error: "Account is suspended." });
          }

          const aiConfig = await db.getAdminAiConfig();
          const nowIso = new Date().toISOString();
          const quota = getEffectiveQuotaUsage(auth.user, aiConfig, nowIso);

          if (!auth.isAdmin) {
            return sendJson(res, 403, {
              error:
                "Server-managed AI is restricted to administrators. Use your free AI trials or switch to free BYOK with your own API key.",
              code: "MANAGED_ADMIN_ONLY",
            });
          }

          apiKey = resolveAdminSecretKey(aiConfig, "managed");
          if (!apiKey) {
            return sendJson(res, 503, {
              error: "Managed AI service key is not configured by the administrator yet.",
              code: "SERVER_AI_NOT_CONFIGURED",
            });
          }

          provider = String(aiConfig.managedProvider || "gemini").toLowerCase().trim();
          model =
            aiConfig.managedModel ||
            PROVIDER_REGISTRY[provider]?.defaultModel ||
            "gemini-3.1-flash-lite";
          baseUrl = provider === "custom" ? aiConfig.managedBaseUrl || "" : "";
          const managedTemperature = aiConfig.managedTemperature;
          const managedSystemPrompt = aiConfig.managedSystemPromptOverride
            ? `${systemPrompt}\n\nCUSTOM ADMIN INSTRUCTIONS:\n${aiConfig.managedSystemPromptOverride}`
            : systemPrompt;
          maxOutputTokens = 32768;

          const upstreamResult = await callUpstreamLlm({
            provider,
            apiKey,
            model,
            baseUrl,
            systemPrompt: managedSystemPrompt,
            conversation,
            maxOutputTokens,
            temperature: managedTemperature,
            fetchImpl: llmFetch,
          });
          if (!upstreamResult.ok) {
            return sendJson(res, upstreamResult.status || 502, {
              error: upstreamResult.error,
              providerStatus: upstreamResult.status,
              rawError: upstreamResult.rawError,
            });
          }

          const nextDailyUsed = quota.dailyUsed + 1;
          const nextMonthlyUsed = quota.monthlyUsed + 1;
          if (!auth.isAdmin) {
            await db.upsertUser(auth.uid, {
              quota: {
                dailyUsed: nextDailyUsed,
                dailyResetKey: quota.dayKey,
                monthlyUsed: nextMonthlyUsed,
                monthlyResetKey: quota.monthKey,
              },
            });
          }
          await db.recordAiUsageLog({
            uid: auth.uid,
            mode: "managed",
            provider,
            model,
            geo: signals.geo,
            createdAt: nowIso,
          });

          return sendJson(
            res,
            200,
            {
              ok: true,
              text: upstreamResult.text,
              truncated: Boolean(upstreamResult.truncated),
              ...(upstreamResult.finishReason ? { finishReason: upstreamResult.finishReason } : {}),
              usage: {
                mode: "managed",
                model,
                unlimited: auth.isAdmin,
                dailyRemaining: auth.isAdmin ? null : Math.max(0, quota.dailyLimit - nextDailyUsed),
                monthlyRemaining: auth.isAdmin ? null : Math.max(0, quota.monthlyLimit - nextMonthlyUsed),
              },
            },
            cookieHeaderObj
          );
        }

        // BYOK execution path (byok_session & byok_vault)
        try {
          const upstreamResult = await callUpstreamLlm({
            provider,
            apiKey,
            model,
            baseUrl,
            systemPrompt,
            conversation,
            maxOutputTokens,
            temperature,
            fetchImpl: llmFetch,
          });
          if (!upstreamResult.ok) {
            return sendJson(res, upstreamResult.status || 502, {
              error: upstreamResult.error,
              providerStatus: upstreamResult.status,
              rawError: upstreamResult.rawError,
            });
          }
          return sendJson(
            res,
            200,
            {
              ok: true,
              text: upstreamResult.text,
              truncated: Boolean(upstreamResult.truncated),
              ...(upstreamResult.finishReason ? { finishReason: upstreamResult.finishReason } : {}),
              usage: { mode },
            },
            cookieHeaderObj
          );
        } catch (fetchErr) {
          return sendJson(res, 502, {
            error:
              fetchErr instanceof Error
                ? fetchErr.message
                : "Failed to communicate with LLM provider API",
          });
        }
      }

      // Serve uploaded files: GET /uploads/:filename
      if (req.method === "GET" && pathname.startsWith("/uploads/")) {
        const requested = decodeURIComponent(pathname.slice("/uploads/".length));
        const safeFile = path.basename(requested);
        if (!safeFile || safeFile !== requested) {
          return sendJson(res, 400, { error: "Invalid filename" });
        }
        const ext = path.extname(safeFile).toLowerCase();

        if (typeof db.readUploadedFile === "function") {
          const stored = await db.readUploadedFile(safeFile);
          if (stored && stored.buffer) {
            const contentType = stored.mimeType || MIME_TYPES[ext] || "application/octet-stream";
            const headers = {
              "Content-Type": contentType,
              "Content-Length": stored.buffer.length,
              "Cache-Control": "public, max-age=31536000, immutable",
            };
            if (ext === ".svg" || contentType.toLowerCase().includes("svg")) {
              headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'";
            }
            res.writeHead(200, headers);
            return res.end(stored.buffer);
          }
        }

        const filePath = path.join(uploadsDir, safeFile);
        try {
          const buf = await fs.readFile(filePath);
          const contentType = MIME_TYPES[ext] || "application/octet-stream";
          const headers = {
            "Content-Type": contentType,
            "Content-Length": buf.length,
            "Cache-Control": "public, max-age=31536000, immutable",
          };
          if (ext === ".svg") {
            headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'";
          }
          res.writeHead(200, headers);
          return res.end(buf);
        } catch (err) {
          if (err && err.code === "ENOENT") {
            return sendJson(res, 404, { error: "File not found" });
          }
          throw err;
        }
      }

      return sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const status = err && typeof err.statusCode === "number" ? err.statusCode : 500;
      return sendJson(res, status, {
        error: err instanceof Error ? err.message : "Internal server error",
        ...(err && typeof err === "object" && "code" in err && err.code ? { code: err.code } : {}),
      });
    }
  };
}
