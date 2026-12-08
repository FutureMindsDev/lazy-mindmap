import crypto from "node:crypto";
import path from "node:path";
import { Binary, MongoClient } from "mongodb";
import { DEFAULT_AI_CONFIG, normalizeUserRecord, sanitizeId } from "./db.mjs";

const clientCache = new Map();

function binaryToBuffer(rawData) {
  if (Buffer.isBuffer(rawData)) return rawData;
  if (rawData instanceof Uint8Array) {
    return Buffer.from(rawData.buffer, rawData.byteOffset, rawData.byteLength);
  }
  if (rawData && typeof rawData === "object" && rawData.buffer) {
    if (Buffer.isBuffer(rawData.buffer) || ArrayBuffer.isView(rawData.buffer)) {
      const view = Buffer.isBuffer(rawData.buffer)
        ? rawData.buffer
        : Buffer.from(rawData.buffer.buffer, rawData.buffer.byteOffset, rawData.buffer.byteLength);
      const len = typeof rawData.position === "number" ? rawData.position : view.length;
      return view.subarray(0, len);
    }
    const len = typeof rawData.position === "number" ? rawData.position : rawData.buffer.byteLength;
    return Buffer.from(rawData.buffer, 0, len);
  }
  return Buffer.from(rawData);
}

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripMongoId(doc) {
  if (!doc || typeof doc !== "object") return doc;
  const { _id, ...rest } = doc;
  return rest;
}

function getOrCreateMongoClient(uri) {
  let entry = clientCache.get(uri);
  if (!entry) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    entry = {
      client,
      connectPromise: null,
      indexesReady: false,
      indexPromise: null,
    };
    clientCache.set(uri, entry);
  }
  return entry;
}

/**
 * Creates an async database & upload storage adapter backed by MongoDB Atlas (M0 free tier)
 * paired with Firebase Auth token verification.
 */
export function createMongoDatabase({
  uri,
  dbName = "lazymindmap",
  firebaseAuth = null,
  client: injectedClient = null,
} = {}) {
  let localEntry = injectedClient
    ? {
        client: injectedClient,
        connectPromise: Promise.resolve(injectedClient),
        indexesReady: false,
        indexPromise: null,
      }
    : null;

  async function getDb() {
    const entry = localEntry || getOrCreateMongoClient(uri);
    if (!entry.connectPromise) {
      entry.connectPromise = entry.client.connect().catch((err) => {
        entry.connectPromise = null;
        throw err;
      });
    }
    await entry.connectPromise;
    const db = entry.client.db(dbName);

    if (!entry.indexesReady) {
      if (!entry.indexPromise) {
        entry.indexPromise = ensureIndexes(db)
          .then(() => {
            entry.indexesReady = true;
          })
          .catch(() => {
            // Allow retry on transient startup error without crashing requests
            entry.indexPromise = null;
          });
      }
      await entry.indexPromise;
    }

    return db;
  }

  async function ensureIndexes(db) {
    await Promise.all([
      db.collection("users").createIndex({ uid: 1 }, { unique: true }),
      db.collection("users").createIndex({ email: 1 }),
      db.collection("users").createIndex({ status: 1, updatedAt: -1 }),
      db.collection("user_maps").createIndex({ uid: 1, id: 1 }, { unique: true }),
      db.collection("user_maps").createIndex({ uid: 1, updatedAt: -1 }),
      db.collection("byok_vault").createIndex({ uid: 1 }, { unique: true }),
      db.collection("trial_ledger").createIndex({ uid: 1 }),
      db.collection("trial_ledger").createIndex({ normalizedEmailHash: 1 }),
      db.collection("trial_ledger").createIndex({ deviceFingerprintHash: 1 }),
      db.collection("trial_ledger").createIndex({ deviceCookieHash: 1 }),
      db.collection("trial_ledger").createIndex({ ipHash: 1, createdAt: -1 }),
      db.collection("uploads").createIndex({ filename: 1 }, { unique: true }),
      db.collection("uploads").createIndex({ createdAt: -1 }),
      db.collection("admin_config").createIndex({ key: 1 }, { unique: true }),
      db
        .collection("ai_usage_logs")
        .createIndex({ createdAtDate: 1 }, { expireAfterSeconds: 7776000 }),
    ]);
  }

  return {
    dbBackend: "mongodb",
    isFirebaseEnabled: Boolean(firebaseAuth),
    getFirebaseAuth: () => firebaseAuth || null,

    async getUser(uid) {
      const cleanUid = sanitizeId(uid);
      if (!cleanUid) return null;
      const db = await getDb();
      const doc = await db.collection("users").findOne({ uid: cleanUid });
      return doc ? normalizeUserRecord(cleanUid, stripMongoId(doc)) : null;
    },

    async upsertUser(uid, patch = {}) {
      const cleanUid = sanitizeId(uid);
      const db = await getDb();
      const col = db.collection("users");
      const now = new Date().toISOString();
      const existingRaw = await col.findOne({ uid: cleanUid });
      const existing = existingRaw ? normalizeUserRecord(cleanUid, stripMongoId(existingRaw)) : null;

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

      await col.updateOne({ uid: cleanUid }, { $set: merged }, { upsert: true });
      return merged;
    },

    async updateUserAdmin(uid, patch = {}) {
      const cleanUid = sanitizeId(uid);
      const db = await getDb();
      const col = db.collection("users");
      const existingRaw = await col.findOne({ uid: cleanUid });
      if (!existingRaw) return null;
      const existing = normalizeUserRecord(cleanUid, stripMongoId(existingRaw));
      const now = new Date().toISOString();

      const merged = normalizeUserRecord(cleanUid, {
        ...existing,
        ...patch,
        trial: patch.trial ? { ...existing.trial, ...patch.trial } : existing.trial,
        quota: patch.quota ? { ...existing.quota, ...patch.quota } : existing.quota,
        updatedAt: now,
      });

      await col.updateOne({ uid: cleanUid }, { $set: merged });
      return merged;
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
      const db = await getDb();
      const col = db.collection("users");
      const cleanPageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
      const cleanPage = Math.max(1, Number(page) || 1);

      const query = {};
      const effectiveRole = roleFilter !== "all" ? roleFilter : planFilter === "admin" ? "admin" : "all";
      if (effectiveRole === "admin" || effectiveRole === "user") {
        query.role = effectiveRole;
      }
      if (statusFilter && statusFilter !== "all") {
        if (statusFilter === "suspended") {
          query.status = "suspended";
        } else if (statusFilter === "active" || statusFilter === "active_account") {
          query.status = "active";
        }
      }
      const q = String(search || "").trim();
      if (q) {
        const rx = new RegExp(escapeRegex(q), "i");
        query.$or = [{ uid: rx }, { email: rx }, { displayName: rx }];
      }

      const dir = sortDir === "asc" ? 1 : -1;
      const sortField =
        sortBy === "email"
          ? "email"
          : sortBy === "trialUsed"
          ? "trial.used"
          : sortBy === "monthlyUsed"
          ? "quota.monthlyUsed"
          : "updatedAt";

      const total = await col.countDocuments(query);
      const totalPages = Math.max(1, Math.ceil(total / cleanPageSize));
      const safePage = Math.min(totalPages, cleanPage);
      const skip = (safePage - 1) * cleanPageSize;

      const docs = await col
        .find(query)
        .sort({ [sortField]: dir })
        .skip(skip)
        .limit(cleanPageSize)
        .toArray();

      return {
        items: docs.map((d) => normalizeUserRecord(d.uid, stripMongoId(d))),
        page: safePage,
        pageSize: cleanPageSize,
        total,
        totalPages,
        hasNextPage: safePage < totalPages,
        hasPrevPage: safePage > 1,
      };
    },

    async listUserMaps(uid) {
      const cleanUid = sanitizeId(uid);
      const db = await getDb();
      const docs = await db
        .collection("user_maps")
        .find({ uid: cleanUid })
        .sort({ updatedAt: -1 })
        .toArray();
      return docs.map((doc) => ({
        id: doc.id,
        title: doc.title || "Untitled Mind Map",
        updatedAt: doc.updatedAt || new Date().toISOString(),
        nodeCount: doc.nodes ? Object.keys(doc.nodes).length : 0,
      }));
    },

    async getUserMap(uid, mapId) {
      const cleanUid = sanitizeId(uid);
      const cleanMapId = sanitizeId(mapId);
      const db = await getDb();
      const doc = await db.collection("user_maps").findOne({ uid: cleanUid, id: cleanMapId });
      if (!doc) return null;
      const cleaned = stripMongoId(doc);
      delete cleaned.uid;
      return cleaned;
    },

    async saveUserMap(uid, mapId, doc) {
      const cleanUid = sanitizeId(uid);
      const cleanMapId = sanitizeId(mapId);
      const db = await getDb();
      const now = new Date().toISOString();
      const savedDoc = { ...doc, id: cleanMapId, uid: cleanUid, updatedAt: now };
      await db
        .collection("user_maps")
        .updateOne({ uid: cleanUid, id: cleanMapId }, { $set: savedDoc }, { upsert: true });
      return { ok: true, id: cleanMapId, updatedAt: now };
    },

    async deleteUserMap(uid, mapId) {
      const cleanUid = sanitizeId(uid);
      const cleanMapId = sanitizeId(mapId);
      const db = await getDb();
      const res = await db.collection("user_maps").deleteOne({ uid: cleanUid, id: cleanMapId });
      return (res.deletedCount || 0) > 0;
    },

    async getByokVault(uid) {
      const cleanUid = sanitizeId(uid);
      const db = await getDb();
      const doc = await db.collection("byok_vault").findOne({ uid: cleanUid });
      return doc ? stripMongoId(doc) : null;
    },

    async saveByokVault(uid, record) {
      const cleanUid = sanitizeId(uid);
      const db = await getDb();
      await db
        .collection("byok_vault")
        .updateOne({ uid: cleanUid }, { $set: { ...record, uid: cleanUid } }, { upsert: true });
      return record;
    },

    async deleteByokVault(uid) {
      const cleanUid = sanitizeId(uid);
      const db = await getDb();
      await db.collection("byok_vault").deleteOne({ uid: cleanUid });
    },

    async recordTrialUse(entry) {
      const id = entry.id || `trl_${crypto.randomUUID()}`;
      const full = { ...entry, id };
      const db = await getDb();
      await db.collection("trial_ledger").insertOne({ ...full });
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
      const db = await getDb();
      const col = db.collection("trial_ledger");
      const countField = (field, val) => (val ? col.countDocuments({ [field]: val }) : Promise.resolve(0));

      const [
        uidCount,
        normalizedEmailCount,
        deviceFingerprintCount,
        deviceCookieCount,
        ip24hCount,
        ip30dCount,
      ] = await Promise.all([
        countField("uid", uid),
        countField("normalizedEmailHash", normalizedEmailHash),
        countField("deviceFingerprintHash", deviceFingerprintHash),
        countField("deviceCookieHash", deviceCookieHash),
        ipHash ? col.countDocuments({ ipHash, createdAt: { $gte: since24hIso } }) : Promise.resolve(0),
        ipHash ? col.countDocuments({ ipHash, createdAt: { $gte: since30dIso } }) : Promise.resolve(0),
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
      const cleanUid = String(uid || "").trim();
      if (!cleanUid) return 0;
      const db = await getDb();
      const result = await db.collection("trial_ledger").deleteMany({ uid: cleanUid });
      return result.deletedCount || 0;
    },

    async saveUploadedFile(filename, buffer, { mimeType, originalName, uid = null } = {}) {
      const safeFilename = path.basename(String(filename || ""));
      if (!safeFilename || safeFilename !== filename) {
        const err = new Error("Invalid upload filename");
        err.statusCode = 400;
        throw err;
      }
      const db = await getDb();
      const cleanMime = mimeType || "application/octet-stream";
      await db.collection("uploads").updateOne(
        { filename: safeFilename },
        {
          $set: {
            filename: safeFilename,
            originalName: originalName || safeFilename,
            mimeType: cleanMime,
            size: buffer.length,
            data: new Binary(buffer),
            uid: uid ? sanitizeId(uid) : null,
            createdAt: new Date().toISOString(),
          },
        },
        { upsert: true }
      );
      return {
        filename: safeFilename,
        size: buffer.length,
        mimeType: cleanMime,
        storage: "mongodb",
      };
    },

    async readUploadedFile(filename) {
      const safeFilename = path.basename(String(filename || ""));
      if (!safeFilename || safeFilename !== filename) return null;
      const db = await getDb();
      const doc = await db.collection("uploads").findOne({ filename: safeFilename });
      if (!doc || !doc.data) return null;
      const buffer = binaryToBuffer(doc.data);
      return {
        buffer,
        mimeType: doc.mimeType || "application/octet-stream",
        originalName: doc.originalName || safeFilename,
        size: doc.size || buffer.length,
      };
    },

    async getAdminAiConfig() {
      const db = await getDb();
      const doc = await db.collection("admin_config").findOne({ key: "ai" });
      if (!doc) return { ...DEFAULT_AI_CONFIG };
      const cleaned = stripMongoId(doc);
      delete cleaned.key;
      return { ...DEFAULT_AI_CONFIG, ...cleaned };
    },

    async saveAdminAiConfig(patch) {
      const db = await getDb();
      const current = await this.getAdminAiConfig();
      const next = {
        ...current,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      await db
        .collection("admin_config")
        .updateOne({ key: "ai" }, { $set: { key: "ai", ...next } }, { upsert: true });
      return next;
    },

    async recordAiUsageLog(entry) {
      const id = entry.id || `use_${crypto.randomUUID()}`;
      const db = await getDb();
      await db.collection("ai_usage_logs").insertOne({
        ...entry,
        id,
        createdAtDate: new Date(),
      });
    },

    async getAdminOverview() {
      const db = await getDb();
      const nowIso = new Date().toISOString();
      const monthKey = nowIso.slice(0, 7);
      const dayKey = nowIso.slice(0, 10);

      const [totalUsers, totalTrialsUsed, monthlyAgg, dailyAgg] =
        await Promise.all([
          db.collection("users").countDocuments({}),
          db.collection("trial_ledger").countDocuments({}),
          db
            .collection("users")
            .aggregate([
              { $match: { "quota.monthlyResetKey": monthKey } },
              { $group: { _id: null, total: { $sum: "$quota.monthlyUsed" } } },
            ])
            .toArray(),
          db
            .collection("users")
            .aggregate([
              { $match: { "quota.dailyResetKey": dayKey } },
              { $group: { _id: null, total: { $sum: "$quota.dailyUsed" } } },
            ])
            .toArray(),
        ]);

      return {
        totalUsers,
        totalTrialsUsed,
        monthlyManagedCalls: monthlyAgg[0]?.total || 0,
        dailyManagedCalls: dailyAgg[0]?.total || 0,
      };
    },
  };
}
