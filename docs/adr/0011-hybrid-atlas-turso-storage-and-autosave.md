# ADR-0011: Hybrid Atlas + Turso Storage Split & Admin-Only 10-Minute Cloud Auto-Save

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 4

## Context

LazyMindmap currently persists all cloud collections inside **MongoDB Atlas M0** (`512 MB` storage, `~100 ops/sec`, `500` concurrent connections) and lets every user choose frequent cloud auto-save intervals (`15s` / `45s` / `90s` / `180s` in `src/App.tsx` and `src/components/TopToolbar.tsx`):
1. Storing user mind maps (`user_maps`) and node images (`uploads`) inside Atlas M0 quickly exhausts the 512 MB cap.
2. Rewriting every collection from MongoDB to SQL would force rewriting `server/mongoDb.mjs` (~700 lines) and all auth/vault/trial/admin tests.
3. Moving to a **pure voluntary donations** model eliminates `payment_receipts` binary storage, while **Turso Free** offers **5 GB** storage (`500M` reads/mo, `10M` writes/mo) over stateless HTTP (`@libsql/client`) with no 7-day auto-pause.
4. Frequent 45s cloud auto-saves waste Turso's 10M/month row-write budget and Atlas ops/sec; separating **instant local safety saves** (IndexedDB) from an **admin-controlled 10-minute (`600s`) cloud sync** protects both data durability and free-tier quotas.

## Decision

Adopt a **Hybrid MongoDB Atlas M0 + Turso Storage Split** paired with an **Admin-Only Cloud Auto-Save Interval (default `600s` / 10 minutes)**:

### 1. Storage Split Between Atlas M0 and Turso Free

| Store | Collections / Tables | Size Profile | Capacity on Free Tier |
| :--- | :--- | :--- | :--- |
| **MongoDB Atlas M0 (512 MB)** | `users`, `byok_vault`, `trial_ledger`, `ai_usage_logs` (90d TTL), `admin_config` | Tiny operational/auth records (~2–5 KB/user) | **100,000+ accounts** |
| **Turso Free (5 GB, libSQL)** | `user_maps` (mind map JSON blobs ~20–200 KB), `uploads` (compressed WebP images `<= 600 KB` each, max 3/user) | Heavy map payloads & compressed image binaries (~1.6 MB/user) | **~3,125 signed-in image-uploading users** (`~549` worst-case at 3 × 3 MB) |
| **Browser IndexedDB (Local)** | Guest maps + signed-in user local working cache (`lazymindmap_db_<uid>`) | Zero server storage | **Unlimited** |

- **No `payment_receipts`:** Under pure voluntary donations (Sprint 7), KBZPay receipt uploads and `payment_receipts` are removed.
- **Turso BLOB Caveat:** Because Turso/libSQL buffers BLOBs in memory on HTTP/Hrana requests (lacking incremental `sqlite3_blob_*` streaming), client-side WebP compression (`<= 1600 px`, `<= 600 KB` per [ADR-0010](./0010-per-user-image-quota.md)) is **mandatory** before storing images in Turso `uploads`.

### 2. Exact File Ownership (Sprint 4 Implementation Scope)

| File | Responsibility in Hybrid Architecture |
| :--- | :--- |
| `server/tursoDb.mjs` *(new)* | `@libsql/client` SQLite adapter implementing `listMaps`, `getMap`, `saveMap`, `deleteMap` (`user_maps`) and `saveUploadedFile`, `getUploadedFile`, `deleteUploadedFile`, `getUserUploadStats` (`uploads`). |
| `server/db.mjs` | Hybrid DB router: when `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set alongside `MONGODB_URI`, routes map & upload operations to `tursoDb.mjs` while keeping users, BYOK vault, trials, AI usage logs, and `admin_config` in `mongoDb.mjs`. Falls back cleanly if Turso env vars are unset. |
| `server/mongoDb.mjs` | Tune serverless `maxPoolSize` to `3–5`; persist `autoSaveIntervalSec` (default `600`) and `maxImagesPerUser` (default `3`) in `admin_config`. |
| `server/api.mjs` | Expose `autoSaveIntervalSec` (default `600`) in `/api/auth/me` (or `/api/config`); restrict updates to Admins via `/api/admin/config`; enforce 3-image per-user quota on `POST /api/uploads` and reclaim on `DELETE /api/uploads/:id`. |
| `src/utils/storage.ts` | Client-side WebP compression (`<= 1600 px`, `<= 600 KB`) before `POST /api/uploads`; decouple instant local IndexedDB saves from periodic cloud `PUT /api/maps/:id`. |
| `src/App.tsx` | Preserve fast **4.5s debounce to local IndexedDB** (so users never lose work on refresh/crash); flush cloud sync to Turso on the admin-configured interval (**default `600s` = 10 min**), manual `Ctrl+S` / Save pill click, or `visibilitychange` (`keepalive`). |
| `src/components/TopToolbar.tsx` | Remove the user-facing `Auto-save interval` `<select>` from Hamburger → File; display read-only sync status tooltip (`Cloud sync every 10m · Local save instant · Ctrl+S to save now`). |
| `src/components/AdminDashboardModal.tsx` | Add Admin-only **Cloud Auto-Save Interval** setting (default `600s` / 10 min, configurable `60s`–`1800s`) and per-user image cap control. |
| `.env.example` | Document `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. |

### 3. Row-Write Budget Math (`10M writes/mo`)
- At a **10-minute (`600s`)** cloud interval, an active user editing 2 hours/day triggers ~12 cloud saves/day = **~360 writes/month**.
- Turso's **10M writes/month** free quota supports **~27,700 daily active users** (~13× fewer cloud writes than a 45s interval).

## Consequences

### Positive
- Delivers **10× more free storage** (5 GB Turso vs 512 MB Atlas) with **zero rewrite** of auth, BYOK vault, anti-abuse trials, or admin tables.
- Keeps Atlas M0 small, fast, and immune to serverless connection exhaustion (Turso uses stateless HTTP).
- Decoupling 4.5s local IndexedDB durability from 10-minute cloud sync prevents data loss while slashing cloud DB write load by ~92%.

### Negative / Trade-offs
- Introduces a second database dependency (`@libsql/client`) and dual-store operational setup (`MONGODB_URI` + `TURSO_DATABASE_URL`).
- Changes since the last 10-minute cloud sync live only in local IndexedDB until the next interval, tab-hide `visibilitychange`, or manual `Ctrl+S` (clearly communicated in the save status pill tooltip).

## Alternatives Considered

- **Full SQL migration of all collections to Turso:** Rejected because rewriting `server/mongoDb.mjs` (~700 lines) and its security/admin tests adds high regression risk for collections that consume < 5 KB/user.
- **Keeping all maps and images in MongoDB Atlas M0:** Rejected because even compressed images fill 512 MB at ~280 users.
- **Per-user selectable 15s/45s cloud auto-save:** Rejected because users picking 15s/45s burn Turso row writes and Atlas ops/sec unnecessarily when local IndexedDB already guards against local crashes.
