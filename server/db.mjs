import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { createFirebaseIdTokenVerifier } from "./auth.mjs";
import { loadServerEnv } from "./env.mjs";
import { createMongoDatabase } from "./mongoDb.mjs";

export const CURATED_GEMINI_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-pro",
];

export const DEFAULT_AI_CONFIG = {
  managedProvider: "gemini",
  managedModel: "gemini-3.1-flash-lite",
  managedBaseUrl: "",
  managedTemperature: 0.2,
  managedSystemPromptOverride: "",
  trialProvider: "gemini",
  trialModel: "gemini-3.1-flash-lite",
  trialBaseUrl: "",
  trialTemperature: 0.2,
  trialSystemPromptOverride: "",
  monthlyQuota: 150,
  dailyQuota: 15,
  maxTrialCount: 3,
  managedApiKeyEnc: null,
  managedKeyHint: "",
  trialApiKeyEnc: null,
  trialKeyHint: "",
  updatedAt: null,
  updatedBy: null,
};

export function sanitizeId(raw) {
  return String(raw || "").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 128);
}

export function normalizeUserRecord(uid, raw = {}) {
  const now = new Date().toISOString();
  const trial = raw.trial && typeof raw.trial === "object" ? raw.trial : {};
  const quota = raw.quota && typeof raw.quota === "object" ? raw.quota : {};

  return {
    uid,
    email: typeof raw.email === "string" ? raw.email : "",
    displayName: typeof raw.displayName === "string" ? raw.displayName : "",
    photoURL: typeof raw.photoURL === "string" ? raw.photoURL : "",
    emailVerified: Boolean(raw.emailVerified),
    providers: Array.isArray(raw.providers) ? raw.providers.filter((p) => typeof p === "string") : [],
    role: raw.role === "admin" ? "admin" : "user",
    status: raw.status === "suspended" ? "suspended" : "active",
    trial: {
      used: Number.isFinite(Number(trial.used)) ? Math.max(0, Number(trial.used)) : 0,
      lastUsedAt: trial.lastUsedAt || null,
    },
    quota: {
      dailyUsed: Number.isFinite(Number(quota.dailyUsed)) ? Math.max(0, Number(quota.dailyUsed)) : 0,
      dailyResetKey: typeof quota.dailyResetKey === "string" ? quota.dailyResetKey : "",
      monthlyUsed: Number.isFinite(Number(quota.monthlyUsed))
        ? Math.max(0, Number(quota.monthlyUsed))
        : 0,
      monthlyResetKey: typeof quota.monthlyResetKey === "string" ? quota.monthlyResetKey : "",
    },
    lastIpHash: typeof raw.lastIpHash === "string" ? raw.lastIpHash : "",
    lastIpPrefixHash: typeof raw.lastIpPrefixHash === "string" ? raw.lastIpPrefixHash : "",
    lastDeviceHash: typeof raw.lastDeviceHash === "string" ? raw.lastDeviceHash : "",
    lastGeo: raw.lastGeo && typeof raw.lastGeo === "object" ? raw.lastGeo : null,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    lastSeenAt: raw.lastSeenAt || now,
  };
}

function paginateItems(items, pageRaw, pageSizeRaw) {
  const pageSize = Math.min(100, Math.max(1, Number(pageSizeRaw) || 20));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(pageRaw) || 1));
  const start = (page - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    page,
    pageSize,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

function parseFirebaseAdminConfig() {
  const jsonStr = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  const credsPath = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();
  const projectId = String(
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || ""
  ).trim();
  const storageBucket = String(process.env.FIREBASE_STORAGE_BUCKET || "").trim();

  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      return {
        authOnly: false,
        serviceAccount: parsed,
        projectId: projectId || parsed.project_id,
        storageBucket:
          storageBucket ||
          (parsed.project_id ? `${parsed.project_id}.firebasestorage.app` : undefined),
      };
    } catch (err) {
      console.error("[firebase-admin] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:", err);
      return null;
    }
  }

  if (credsPath && projectId) {
    return {
      authOnly: false,
      serviceAccount: null,
      projectId,
      storageBucket: storageBucket || `${projectId}.firebasestorage.app`,
    };
  }

  // With MongoDB Atlas, projectId alone suffices for verifying Firebase Auth ID tokens
  if (projectId && String(process.env.MONGODB_URI || "").trim()) {
    return {
      authOnly: true,
      projectId,
    };
  }

  return null;
}

let cachedFirestoreRuntime = null;
let firestoreRuntimePromise = null;

async function getFirestoreRuntime(cfg) {
  if (cachedFirestoreRuntime) return cachedFirestoreRuntime;
  if (!firestoreRuntimePromise) {
    firestoreRuntimePromise = (async () => {
      const [
        { initializeApp, cert, getApps, getApp },
        { getAuth },
        { getFirestore },
        { getStorage },
      ] = await Promise.all([
        import("firebase-admin/app"),
        import("firebase-admin/auth"),
        import("firebase-admin/firestore"),
        import("firebase-admin/storage"),
      ]);
      const appOpts = { projectId: cfg.projectId };
      if (cfg.serviceAccount) appOpts.credential = cert(cfg.serviceAccount);
      if (cfg.storageBucket) appOpts.storageBucket = cfg.storageBucket;
      const app = getApps().length > 0 ? getApp() : initializeApp(appOpts);
      const auth = getAuth(app);
      const firestore = getFirestore(app);
      let bucket = null;
      try {
        const storage = getStorage(app);
        bucket = cfg.storageBucket ? storage.bucket(cfg.storageBucket) : storage.bucket();
      } catch {
        bucket = null;
      }
      cachedFirestoreRuntime = { app, auth, firestore, bucket };
      return cachedFirestoreRuntime;
    })().catch((err) => {
      firestoreRuntimePromise = null;
      throw err;
    });
  }
  return firestoreRuntimePromise;
}

export function getDefaultDataDir() {
  if (process.env.DATA_DIR && process.env.DATA_DIR.trim()) {
    return process.env.DATA_DIR.trim();
  }
  if (process.env.VERCEL) {
    return "/tmp/lazymindmap-data";
  }
  return path.resolve(process.cwd(), "data");
}

/**
 * Creates a unified async database & upload storage adapter.
 * Priority:
 * 1. MongoDB Atlas (`MONGODB_URI`, paired with Firebase Auth token verification)
 * 2. Cloud Firestore + Firebase Storage (`FIREBASE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`)
 * 3. Local filesystem JSON collections (`dataDir/db`) for dev & Vitest runs
 */
export function createDatabase(
  dataDir = getDefaultDataDir(),
  options = {}
) {
  loadServerEnv();
  const forceLocal = Boolean(options.forceLocal);
  const cfg = forceLocal ? null : parseFirebaseAdminConfig();

  const mongoUri = !forceLocal ? String(process.env.MONGODB_URI || "").trim() : "";
  if (mongoUri) {
    const firebaseAuth = cfg?.projectId
      ? createFirebaseIdTokenVerifier(cfg.projectId)
      : null;
    return createMongoDatabase({
      uri: mongoUri,
      dbName: String(process.env.MONGODB_DB_NAME || "lazymindmap").trim() || "lazymindmap",
      firebaseAuth,
    });
  }

  const resolvedDataDir = path.resolve(dataDir);
  const dbDir = path.join(resolvedDataDir, "db");
  const userMapsDir = path.join(dbDir, "user_maps");
  const uploadsDir = path.join(resolvedDataDir, "uploads");

  let dirsPromise = null;
  function ensureLocalDirs() {
    if (!dirsPromise) {
      dirsPromise = Promise.all([
        fs.mkdir(dbDir, { recursive: true }),
        fs.mkdir(userMapsDir, { recursive: true }),
        fs.mkdir(uploadsDir, { recursive: true }),
      ]).catch((err) => {
        dirsPromise = null;
        throw err;
      });
    }
    return dirsPromise;
  }

  // Serialized per-file write queue for local JSON mode to prevent concurrent write corruption
  const writeQueues = new Map();
  function withFileLock(key, fn) {
    const prev = writeQueues.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    writeQueues.set(
      key,
      next.catch(() => {})
    );
    return next;
  }

  async function readCollectionMap(name) {
    await ensureLocalDirs();
    const filePath = path.join(dbDir, `${name}.json`);
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (err) {
      if (err && err.code === "ENOENT") return {};
      throw err;
    }
  }

  async function writeCollectionMap(name, data) {
    await ensureLocalDirs();
    const filePath = path.join(dbDir, `${name}.json`);
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
  }

  async function mutateCollectionMap(name, mutator) {
    return withFileLock(`col:${name}`, async () => {
      const data = await readCollectionMap(name);
      const result = await mutator(data);
      await writeCollectionMap(name, data);
      return result;
    });
  }

  async function readCollectionList(name) {
    await ensureLocalDirs();
    const filePath = path.join(dbDir, `${name}.json`);
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      if (err && err.code === "ENOENT") return [];
      throw err;
    }
  }

  async function mutateCollectionList(name, mutator) {
    return withFileLock(`list:${name}`, async () => {
      const list = await readCollectionList(name);
      const result = await mutator(list);
      await ensureLocalDirs();
      await fs.writeFile(path.join(dbDir, `${name}.json`), JSON.stringify(list, null, 2), "utf8");
      return result;
    });
  }

  // ---------------------------------------------------------------------------
  // Firestore implementation (lazily loads firebase-admin only when enabled)
  // ---------------------------------------------------------------------------
  if (cfg && !cfg.authOnly) {
    const firebaseAuth = cfg.projectId
      ? createFirebaseIdTokenVerifier(cfg.projectId)
      : {
          verifyIdToken: async (token) => (await getFirestoreRuntime(cfg)).auth.verifyIdToken(token),
        };

    return {
      dbBackend: "firestore",
      isFirebaseEnabled: true,
      getFirebaseAuth: () => firebaseAuth,

      async getUser(uid) {
        const cleanUid = sanitizeId(uid);
        if (!cleanUid) return null;
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const snap = await fsDb.collection("users").doc(cleanUid).get();
        return snap.exists ? normalizeUserRecord(cleanUid, snap.data()) : null;
      },

      async upsertUser(uid, patch = {}) {
        const cleanUid = sanitizeId(uid);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const ref = fsDb.collection("users").doc(cleanUid);
        const now = new Date().toISOString();
        return fsDb.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const existing = snap.exists ? normalizeUserRecord(cleanUid, snap.data()) : null;
          const merged = normalizeUserRecord(cleanUid, {
            ...(existing || {}),
            ...patch,
            trial: patch.trial ? { ...(existing?.trial || {}), ...patch.trial } : existing?.trial,
            quota: patch.quota ? { ...(existing?.quota || {}), ...patch.quota } : existing?.quota,
            role:
              patch.role === "admin" || existing?.role === "admin"
                ? "admin"
                : patch.role || existing?.role || "user",
            createdAt: existing?.createdAt || now,
            updatedAt: now,
            lastSeenAt: patch.lastSeenAt || now,
          });
          tx.set(ref, merged);
          return merged;
        });
      },

      async updateUserAdmin(uid, patch = {}) {
        const cleanUid = sanitizeId(uid);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const ref = fsDb.collection("users").doc(cleanUid);
        const now = new Date().toISOString();
        return fsDb.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return null;
          const existing = normalizeUserRecord(cleanUid, snap.data());
          const merged = normalizeUserRecord(cleanUid, {
            ...existing,
            ...patch,
            trial: patch.trial ? { ...existing.trial, ...patch.trial } : existing.trial,
            quota: patch.quota ? { ...existing.quota, ...patch.quota } : existing.quota,
            updatedAt: now,
          });
          tx.set(ref, merged);
          return merged;
        });
      },

      async listUsersPaginated({
        page = 1,
        pageSize = 20,
        search = "",
        roleFilter = "all",
        planFilter = "all",
        statusFilter = "all",
        sortBy = "updatedAt",
        sortDir = "desc",
      } = {}) {
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const cleanPageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
        const cleanPage = Math.max(1, Number(page) || 1);
        const q = String(search || "").trim().toLowerCase();
        const dir = sortDir === "asc" ? "asc" : "desc";
        const effectiveRole = roleFilter !== "all" ? roleFilter : planFilter === "admin" ? "admin" : "all";

        // Fast pure Firestore server-side pagination when no in-memory text search or nested filter
        if (!q && effectiveRole === "all" && statusFilter === "all" && sortBy === "updatedAt") {
          const col = fsDb.collection("users");
          const countSnap = await col.count().get();
          const total = countSnap.data().count || 0;
          const totalPages = Math.max(1, Math.ceil(total / cleanPageSize));
          const safePage = Math.min(totalPages, cleanPage);
          const offset = (safePage - 1) * cleanPageSize;
          const docsSnap = await col
            .orderBy("updatedAt", dir)
            .offset(offset)
            .limit(cleanPageSize)
            .get();
          return {
            items: docsSnap.docs.map((d) => normalizeUserRecord(d.id, d.data())),
            page: safePage,
            pageSize: cleanPageSize,
            total,
            totalPages,
            hasNextPage: safePage < totalPages,
            hasPrevPage: safePage > 1,
          };
        }

        const snap = await fsDb.collection("users").orderBy("updatedAt", "desc").limit(2000).get();
        let rows = snap.docs.map((d) => normalizeUserRecord(d.id, d.data()));
        rows = filterAndSortUsers(rows, { search: q, roleFilter: effectiveRole, statusFilter, sortBy, sortDir });
        return paginateItems(rows, cleanPage, cleanPageSize);
      },

      async listUserMaps(uid) {
        const cleanUid = sanitizeId(uid);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const snap = await fsDb.collection("users").doc(cleanUid).collection("maps").get();
        const summaries = snap.docs.map((d) => {
          const doc = d.data();
          return {
            id: doc.id || d.id,
            title: doc.title || "Untitled Mind Map",
            updatedAt: doc.updatedAt || new Date().toISOString(),
            nodeCount: doc.nodes ? Object.keys(doc.nodes).length : 0,
          };
        });
        summaries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        return summaries;
      },

      async getUserMap(uid, mapId) {
        const cleanUid = sanitizeId(uid);
        const cleanMapId = sanitizeId(mapId);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const snap = await fsDb
          .collection("users")
          .doc(cleanUid)
          .collection("maps")
          .doc(cleanMapId)
          .get();
        return snap.exists ? snap.data() : null;
      },

      async saveUserMap(uid, mapId, doc) {
        const cleanUid = sanitizeId(uid);
        const cleanMapId = sanitizeId(mapId);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const now = new Date().toISOString();
        const savedDoc = { ...doc, id: cleanMapId, updatedAt: now };
        await fsDb
          .collection("users")
          .doc(cleanUid)
          .collection("maps")
          .doc(cleanMapId)
          .set(savedDoc);
        return { ok: true, id: cleanMapId, updatedAt: now };
      },

      async deleteUserMap(uid, mapId) {
        const cleanUid = sanitizeId(uid);
        const cleanMapId = sanitizeId(mapId);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const ref = fsDb.collection("users").doc(cleanUid).collection("maps").doc(cleanMapId);
        const snap = await ref.get();
        if (!snap.exists) return false;
        await ref.delete();
        return true;
      },

      async getByokVault(uid) {
        const cleanUid = sanitizeId(uid);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const snap = await fsDb.collection("byok_vault").doc(cleanUid).get();
        return snap.exists ? snap.data() : null;
      },

      async saveByokVault(uid, record) {
        const cleanUid = sanitizeId(uid);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        await fsDb.collection("byok_vault").doc(cleanUid).set(record);
        return record;
      },

      async deleteByokVault(uid) {
        const cleanUid = sanitizeId(uid);
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        await fsDb.collection("byok_vault").doc(cleanUid).delete();
      },

      async recordTrialUse(entry) {
        const id = entry.id || `trl_${crypto.randomUUID()}`;
        const full = { ...entry, id };
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        await fsDb.collection("trial_ledger").doc(id).set(full);
        return full;
      },

      async getTrialUsageCounts({
        uid,
        normalizedEmailHash,
        deviceFingerprintHash,
        deviceCookieHash,
        ipHash,
        since24hIso,
        since30dIso,
      }) {
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const col = fsDb.collection("trial_ledger");
        const countWhere = async (field, value) => {
          if (!value) return 0;
          const snap = await col.where(field, "==", value).count().get();
          return snap.data().count || 0;
        };
        const countIpSince = async (sinceIso) => {
          if (!ipHash) return 0;
          const snap = await col
            .where("ipHash", "==", ipHash)
            .where("createdAt", ">=", sinceIso)
            .count()
            .get();
          return snap.data().count || 0;
        };

        const [
          uidCount,
          normalizedEmailCount,
          deviceFingerprintCount,
          deviceCookieCount,
          ip24hCount,
          ip30dCount,
        ] = await Promise.all([
          countWhere("uid", uid),
          countWhere("normalizedEmailHash", normalizedEmailHash),
          countWhere("deviceFingerprintHash", deviceFingerprintHash),
          countWhere("deviceCookieHash", deviceCookieHash),
          countIpSince(since24hIso),
          countIpSince(since30dIso),
        ]);

        return {
          uidCount,
          normalizedEmailCount,
          deviceFingerprintCount,
          deviceCookieCount,
          ip24hCount,
          ip30dCount,
        };
      },

      async resetTrialUsageForUser(uid) {
        const cleanUid = sanitizeId(uid);
        if (!cleanUid) return 0;
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const snap = await fsDb.collection("trial_ledger").where("uid", "==", cleanUid).get();
        if (snap.empty) return 0;
        let deleted = 0;
        for (let i = 0; i < snap.docs.length; i += 450) {
          const batch = fsDb.batch();
          const chunk = snap.docs.slice(i, i + 450);
          for (const doc of chunk) {
            batch.delete(doc.ref);
            deleted += 1;
          }
          await batch.commit();
        }
        return deleted;
      },

      async saveUploadedFile(filename, buffer, { mimeType, originalName } = {}) {
        const safeFilename = path.basename(String(filename || ""));
        if (!safeFilename || safeFilename !== filename) {
          const err = new Error("Invalid upload filename");
          err.statusCode = 400;
          throw err;
        }
        const cleanMime = mimeType || "application/octet-stream";
        const { bucket } = await getFirestoreRuntime(cfg);
        if (bucket) {
          const objectPath = `uploads/${safeFilename}`;
          await bucket.file(objectPath).save(buffer, {
            resumable: false,
            metadata: {
              contentType: cleanMime,
              cacheControl: "public, max-age=31536000, immutable",
            },
          });
          return {
            filename: safeFilename,
            originalName: originalName || safeFilename,
            size: buffer.length,
            mimeType: cleanMime,
            storage: "gcs",
          };
        }
        await ensureLocalDirs();
        await fs.writeFile(path.join(uploadsDir, safeFilename), buffer);
        return {
          filename: safeFilename,
          originalName: originalName || safeFilename,
          size: buffer.length,
          mimeType: cleanMime,
          storage: "local",
        };
      },

      async readUploadedFile(filename) {
        const safeFilename = path.basename(String(filename || ""));
        if (!safeFilename || safeFilename !== filename) return null;
        const { bucket } = await getFirestoreRuntime(cfg);
        if (bucket) {
          const file = bucket.file(`uploads/${safeFilename}`);
          const [exists] = await file.exists();
          if (!exists) return null;
          const [buffer] = await file.download();
          const [meta] = await file.getMetadata();
          return {
            buffer,
            mimeType: meta?.contentType || "application/octet-stream",
            originalName: safeFilename,
            size: buffer.length,
          };
        }
        await ensureLocalDirs();
        try {
          const buffer = await fs.readFile(path.join(uploadsDir, safeFilename));
          return {
            buffer,
            mimeType: undefined,
            originalName: safeFilename,
            size: buffer.length,
          };
        } catch (err) {
          if (err && err.code === "ENOENT") return null;
          throw err;
        }
      },

      async getAdminAiConfig() {
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const snap = await fsDb.collection("admin_config").doc("ai").get();
        return { ...DEFAULT_AI_CONFIG, ...(snap.exists ? snap.data() : {}) };
      },

      async saveAdminAiConfig(patch) {
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const ref = fsDb.collection("admin_config").doc("ai");
        const current = await this.getAdminAiConfig();
        const next = {
          ...current,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        await ref.set(next);
        return next;
      },

      async recordAiUsageLog(entry) {
        const id = entry.id || `use_${crypto.randomUUID()}`;
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        await fsDb.collection("ai_usage_logs").doc(id).set({ ...entry, id });
      },

      async getAdminOverview() {
        const { firestore: fsDb } = await getFirestoreRuntime(cfg);
        const nowIso = new Date().toISOString();
        const monthKey = nowIso.slice(0, 7);
        const dayKey = nowIso.slice(0, 10);
        const [usersSnap, trialsSnap] = await Promise.all([
          fsDb.collection("users").get(),
          fsDb.collection("trial_ledger").count().get(),
        ]);
        let monthlyManagedCalls = 0;
        let dailyManagedCalls = 0;
        for (const doc of usersSnap.docs) {
          const u = normalizeUserRecord(doc.id, doc.data());
          if (u.quota.monthlyResetKey === monthKey) {
            monthlyManagedCalls += u.quota.monthlyUsed || 0;
          }
          if (u.quota.dailyResetKey === dayKey) {
            dailyManagedCalls += u.quota.dailyUsed || 0;
          }
        }
        return {
          totalUsers: usersSnap.size,
          totalTrialsUsed: trialsSnap.data().count || 0,
          monthlyManagedCalls,
          dailyManagedCalls,
        };
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Local Filesystem JSON Adapter (Dev & Vitest fallback)
  // ---------------------------------------------------------------------------
  return {
    dbBackend: "local",
    isFirebaseEnabled: false,
    getFirebaseAuth: () => null,

    async getUser(uid) {
      const cleanUid = sanitizeId(uid);
      if (!cleanUid) return null;
      const users = await readCollectionMap("users");
      return users[cleanUid] ? normalizeUserRecord(cleanUid, users[cleanUid]) : null;
    },

    async upsertUser(uid, patch = {}) {
      const cleanUid = sanitizeId(uid);
      const now = new Date().toISOString();
      return mutateCollectionMap("users", (users) => {
        const existing = users[cleanUid] ? normalizeUserRecord(cleanUid, users[cleanUid]) : null;
        const merged = normalizeUserRecord(cleanUid, {
          ...(existing || {}),
          ...patch,
          trial: patch.trial ? { ...(existing?.trial || {}), ...patch.trial } : existing?.trial,
          quota: patch.quota ? { ...(existing?.quota || {}), ...patch.quota } : existing?.quota,
          role:
            patch.role === "admin" || existing?.role === "admin"
              ? "admin"
              : patch.role || existing?.role || "user",
          createdAt: existing?.createdAt || now,
          updatedAt: now,
          lastSeenAt: patch.lastSeenAt || now,
        });
        users[cleanUid] = merged;
        return merged;
      });
    },

    async updateUserAdmin(uid, patch = {}) {
      const cleanUid = sanitizeId(uid);
      const now = new Date().toISOString();
      return mutateCollectionMap("users", (users) => {
        if (!users[cleanUid]) return null;
        const existing = normalizeUserRecord(cleanUid, users[cleanUid]);
        const merged = normalizeUserRecord(cleanUid, {
          ...existing,
          ...patch,
          trial: patch.trial ? { ...existing.trial, ...patch.trial } : existing.trial,
          quota: patch.quota ? { ...existing.quota, ...patch.quota } : existing.quota,
          updatedAt: now,
        });
        users[cleanUid] = merged;
        return merged;
      });
    },

    async listUsersPaginated({
      page = 1,
      pageSize = 20,
      search = "",
      roleFilter = "all",
      planFilter = "all",
      statusFilter = "all",
      sortBy = "updatedAt",
      sortDir = "desc",
    } = {}) {
      const usersMap = await readCollectionMap("users");
      const all = Object.entries(usersMap).map(([id, raw]) => normalizeUserRecord(id, raw));
      const effectiveRole = roleFilter !== "all" ? roleFilter : planFilter === "admin" ? "admin" : "all";
      const filtered = filterAndSortUsers(all, {
        search: String(search || "").trim().toLowerCase(),
        roleFilter: effectiveRole,
        statusFilter,
        sortBy,
        sortDir,
      });
      return paginateItems(filtered, page, pageSize);
    },

    async listUserMaps(uid) {
      await ensureLocalDirs();
      const cleanUid = sanitizeId(uid);
      const dir = path.join(userMapsDir, cleanUid);
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        const summaries = [];
        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
          try {
            const raw = await fs.readFile(path.join(dir, entry.name), "utf8");
            const doc = JSON.parse(raw);
            summaries.push({
              id: doc.id || entry.name.replace(/\.json$/, ""),
              title: doc.title || "Untitled Mind Map",
              updatedAt: doc.updatedAt || new Date().toISOString(),
              nodeCount: doc.nodes ? Object.keys(doc.nodes).length : 0,
            });
          } catch {
            // Skip malformed JSON
          }
        }
        summaries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        return summaries;
      } catch (err) {
        if (err && err.code === "ENOENT") return [];
        throw err;
      }
    },

    async getUserMap(uid, mapId) {
      await ensureLocalDirs();
      const cleanUid = sanitizeId(uid);
      const cleanMapId = sanitizeId(mapId);
      const filePath = path.join(userMapsDir, cleanUid, `${cleanMapId}.json`);
      try {
        const raw = await fs.readFile(filePath, "utf8");
        return JSON.parse(raw);
      } catch (err) {
        if (err && err.code === "ENOENT") return null;
        throw err;
      }
    },

    async saveUserMap(uid, mapId, doc) {
      await ensureLocalDirs();
      const cleanUid = sanitizeId(uid);
      const cleanMapId = sanitizeId(mapId);
      const dir = path.join(userMapsDir, cleanUid);
      await fs.mkdir(dir, { recursive: true });
      const now = new Date().toISOString();
      const savedDoc = { ...doc, id: cleanMapId, updatedAt: now };
      await fs.writeFile(
        path.join(dir, `${cleanMapId}.json`),
        JSON.stringify(savedDoc, null, 2),
        "utf8"
      );
      return { ok: true, id: cleanMapId, updatedAt: now };
    },

    async deleteUserMap(uid, mapId) {
      await ensureLocalDirs();
      const cleanUid = sanitizeId(uid);
      const cleanMapId = sanitizeId(mapId);
      const filePath = path.join(userMapsDir, cleanUid, `${cleanMapId}.json`);
      try {
        await fs.unlink(filePath);
        return true;
      } catch (err) {
        if (err && err.code === "ENOENT") return false;
        throw err;
      }
    },

    async getByokVault(uid) {
      const cleanUid = sanitizeId(uid);
      const vault = await readCollectionMap("byok_vault");
      return vault[cleanUid] || null;
    },

    async saveByokVault(uid, record) {
      const cleanUid = sanitizeId(uid);
      return mutateCollectionMap("byok_vault", (vault) => {
        vault[cleanUid] = record;
        return record;
      });
    },

    async deleteByokVault(uid) {
      const cleanUid = sanitizeId(uid);
      return mutateCollectionMap("byok_vault", (vault) => {
        delete vault[cleanUid];
      });
    },

    async recordTrialUse(entry) {
      const id = entry.id || `trl_${crypto.randomUUID()}`;
      const full = { ...entry, id };
      return mutateCollectionList("trial_ledger", (list) => {
        list.push(full);
        return full;
      });
    },

    async getTrialUsageCounts({
      uid,
      normalizedEmailHash,
      deviceFingerprintHash,
      deviceCookieHash,
      ipHash,
      since24hIso,
      since30dIso,
    }) {
      const list = await readCollectionList("trial_ledger");
      let uidCount = 0;
      let normalizedEmailCount = 0;
      let deviceFingerprintCount = 0;
      let deviceCookieCount = 0;
      let ip24hCount = 0;
      let ip30dCount = 0;

      for (const row of list) {
        if (uid && row.uid === uid) uidCount += 1;
        if (normalizedEmailHash && row.normalizedEmailHash === normalizedEmailHash) {
          normalizedEmailCount += 1;
        }
        if (deviceFingerprintHash && row.deviceFingerprintHash === deviceFingerprintHash) {
          deviceFingerprintCount += 1;
        }
        if (deviceCookieHash && row.deviceCookieHash === deviceCookieHash) {
          deviceCookieCount += 1;
        }
        if (ipHash && row.ipHash === ipHash) {
          if (row.createdAt >= since24hIso) ip24hCount += 1;
          if (row.createdAt >= since30dIso) ip30dCount += 1;
        }
      }

      return {
        uidCount,
        normalizedEmailCount,
        deviceFingerprintCount,
        deviceCookieCount,
        ip24hCount,
        ip30dCount,
      };
    },

    async resetTrialUsageForUser(uid) {
      const cleanUid = sanitizeId(uid);
      if (!cleanUid) return 0;
      return mutateCollectionList("trial_ledger", (list) => {
        const before = list.length;
        const remaining = list.filter((row) => row.uid !== cleanUid);
        list.length = 0;
        list.push(...remaining);
        return before - remaining.length;
      });
    },

    async saveUploadedFile(filename, buffer, { mimeType, originalName } = {}) {
      await ensureLocalDirs();
      const safeFilename = path.basename(String(filename || ""));
      if (!safeFilename || safeFilename !== filename) {
        const err = new Error("Invalid upload filename");
        err.statusCode = 400;
        throw err;
      }
      await fs.writeFile(path.join(uploadsDir, safeFilename), buffer);
      return {
        filename: safeFilename,
        originalName: originalName || safeFilename,
        size: buffer.length,
        mimeType: mimeType || "application/octet-stream",
        storage: "local",
      };
    },

    async readUploadedFile(filename) {
      await ensureLocalDirs();
      const safeFilename = path.basename(String(filename || ""));
      if (!safeFilename || safeFilename !== filename) return null;
      try {
        const buffer = await fs.readFile(path.join(uploadsDir, safeFilename));
        return {
          buffer,
          mimeType: undefined,
          originalName: safeFilename,
          size: buffer.length,
        };
      } catch (err) {
        if (err && err.code === "ENOENT") return null;
        throw err;
      }
    },

    async getAdminAiConfig() {
      const map = await readCollectionMap("admin_config");
      return { ...DEFAULT_AI_CONFIG, ...(map.ai || {}) };
    },

    async saveAdminAiConfig(patch) {
      return mutateCollectionMap("admin_config", (map) => {
        const current = { ...DEFAULT_AI_CONFIG, ...(map.ai || {}) };
        const next = {
          ...current,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        map.ai = next;
        return next;
      });
    },

    async recordAiUsageLog(entry) {
      const id = entry.id || `use_${crypto.randomUUID()}`;
      return mutateCollectionList("ai_usage_logs", (list) => {
        list.push({ ...entry, id });
        if (list.length > 5000) list.splice(0, list.length - 5000);
      });
    },

    async getAdminOverview() {
      const nowIso = new Date().toISOString();
      const monthKey = nowIso.slice(0, 7);
      const dayKey = nowIso.slice(0, 10);
      const [usersMap, trials] = await Promise.all([
        readCollectionMap("users"),
        readCollectionList("trial_ledger"),
      ]);
      const users = Object.entries(usersMap).map(([id, raw]) => normalizeUserRecord(id, raw));
      let monthlyManagedCalls = 0;
      let dailyManagedCalls = 0;
      for (const u of users) {
        if (u.quota.monthlyResetKey === monthKey) {
          monthlyManagedCalls += u.quota.monthlyUsed || 0;
        }
        if (u.quota.dailyResetKey === dayKey) {
          dailyManagedCalls += u.quota.dailyUsed || 0;
        }
      }
      return {
        totalUsers: users.length,
        totalTrialsUsed: trials.length,
        monthlyManagedCalls,
        dailyManagedCalls,
      };
    },
  };
}

function filterAndSortUsers(rows, { search, roleFilter = "all", planFilter = "all", statusFilter, sortBy, sortDir }) {
  const effectiveRole = roleFilter !== "all" ? roleFilter : planFilter === "admin" ? "admin" : "all";
  const filtered = rows.filter((u) => {
    if (effectiveRole === "admin" || effectiveRole === "user") {
      if (u.role !== effectiveRole) return false;
    }
    if (statusFilter && statusFilter !== "all") {
      if (statusFilter === "suspended") {
        if (u.status !== "suspended") return false;
      } else if (statusFilter === "active" || statusFilter === "active_account") {
        if (u.status !== "active") return false;
      }
    }
    if (search) {
      const hay = `${u.uid} ${u.email} ${u.displayName}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const dirMult = sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    if (sortBy === "email") return a.email.localeCompare(b.email) * dirMult;
    if (sortBy === "trialUsed") return ((a.trial.used || 0) - (b.trial.used || 0)) * dirMult;
    if (sortBy === "monthlyUsed") {
      return ((a.quota.monthlyUsed || 0) - (b.quota.monthlyUsed || 0)) * dirMult;
    }
    return (
      (new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime()) * dirMult
    );
  });
  return filtered;
}
