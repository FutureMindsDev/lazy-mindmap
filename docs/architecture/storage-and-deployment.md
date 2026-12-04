# Storage, Deployment & Multi-User Capacity Report

> **Verification Notice:** External hosting, censorship, and quota figures below were verified via web search as of **2026-12-04**. Plan terms, quotas, ISP filtering, and pricing change frequently — always verify before production provisioning.

---

## 1. Current Infrastructure & Code Constraints (Baseline Today)

Inspection of the current codebase reveals the following live configuration before Sprint 4 lands:

| Layer | Implementation in Repo | Key Limits & Settings Observed |
| :--- | :--- | :--- |
| **Hosting / Compute** | Vercel (`vercel.json`) — single catch-all serverless function `api/index.mjs` (`maxDuration: 60`) + static SPA (`dist/`). Alternative: self-hosted Node (`server/index.mjs`) / Docker (`Dockerfile`, `docker-compose.yml`). | `VERCEL_MAX_BODY_BYTES` = 4.5 MB (`server/api.mjs` L21); `VERCEL_MAX_UPLOAD_BYTES` = 3 MB (`server/api.mjs` L23); `VERCEL_MAX_RECEIPT_BYTES` = 3 MB (`server/api.mjs` L27). |
| **Primary Database** | MongoDB Atlas (`server/mongoDb.mjs`) via `server/db.mjs` router (falls back to Cloud Firestore or local `data/db/`). | `maxPoolSize: 10` per process (`server/mongoDb.mjs` L41). Collections: `users`, `user_maps`, `byok_vault`, `trial_ledger`, `payment_submissions`, `payment_receipts` (180-day TTL), `uploads`, `admin_config`, `ai_usage_logs` (90-day TTL). |
| **Auto-Save Today** | Client interval selector (`15s` / `45s` / `90s` / `180s`, default `45s`) in `src/App.tsx` & `src/components/TopToolbar.tsx`. | Frequent 45s cloud saves consume serverless invocations and database write ops. |
| **Authentication** | Firebase Auth (`src/utils/firebaseClient.ts`, `server/auth.mjs`) for project `lazy-mindmap`. | Email/Password and Google OAuth; guest users remain local-only (IndexedDB). |

---

## 2. Target Hybrid Architecture: Atlas M0 + Turso + Pure Donations

To stay **$0/month** while scaling cleanly to thousands of users without rewriting authentication or billing/admin security logic, Sprint 4 & Sprint 7 adopt **Hybrid Atlas M0 + Turso Free** ([ADR-0011](../adr/0011-hybrid-atlas-turso-storage-and-autosave.md)), **Per-User Image Quotas** ([ADR-0010](../adr/0010-per-user-image-quota.md)), and **Pure Voluntary Donations** ([ADR-0009](../adr/0009-commercial-hosting-platform.md)):

### 2.1 Storage Split & Exact File Ownership

| Store | Collections / Tables Owned | Why Here | Sprint 4 Files Involved |
| :--- | :--- | :--- | :--- |
| **MongoDB Atlas M0 (512 MB)** | `users` (incl. `lastActiveAt`, `inactivityWarnStage`), `byok_vault`, `trial_ledger`, `quota_requests`, `ai_usage_logs` (90d TTL), `admin_config` (`autoSaveIntervalSec: 600`) | Tiny operational/auth docs (~2–5 KB/user); zero rewrite of security/vault/trial code | `server/mongoDb.mjs` (`maxPoolSize: 3–5`, `admin_config`), `server/db.mjs`, `server/api.mjs`, `server/mailer.mjs`, `src/components/AdminDashboardModal.tsx` |
| **Turso Free (5 GB, libSQL HTTP)** | `user_maps` (JSON mind maps ~20–200 KB), `uploads` (max 3 compressed WebP images/user, `<= 600 KB` each) | 10× more free storage (5 GB); stateless HTTP (`@libsql/client`) avoids serverless TCP connection limits; no 7-day pause | `server/tursoDb.mjs` *(new)*, `server/db.mjs` (hybrid router), `server/api.mjs` (quota check), `src/utils/storage.ts` (WebP compression), `.env.example` |
| **Browser IndexedDB (Local)** | Guest maps + signed-in local working cache (`lazymindmap_db_<uid>`) | Instant 4.5s local crash-safety; decouples data safety from 10-min (`600s`) cloud sync | `src/App.tsx` (10-min admin cloud interval + 4.5s local save), `src/components/TopToolbar.tsx` (remove user dropdown), `src/utils/storage.ts` |
| **Removed (`payment_receipts`)** | *(None — dropped in Sprint 7)* | Pure voluntary donations require no receipt uploads or verification storage | `src/components/SubscriptionModal.tsx`, `server/api.mjs` |

> **Turso BLOB Caveat:** Turso/libSQL buffers BLOBs in memory over HTTP/Hrana without incremental `sqlite3_blob_*` streaming. Sprint 4's client-side WebP compression (`<= 1600 px` edge, target `<= 600 KB`) keeps every image row compact and fast.

---

## 3. Capacity Math (Atlas M0 + Turso Free + 10-Min Cloud Auto-Save)

| Metric | Free Limit | Hybrid Usage Profile | Estimated Capacity (\$0/mo) |
| :--- | :--- | :--- | :--- |
| **Turso Storage** | **5 GB** (~5,000 MB usable) | 3 × ~500 KB compressed WebP images + ~100 KB maps = **~1.6 MB/user** | **~3,125 signed-in image-uploading users** *(~549 worst-case at 3 × 3 MB)* |
| **Turso Row Writes** | **10M writes / month** | Admin **10-min (`600s`)** cloud interval (~12 saves/day for 2h active editing = **~360 writes/mo/user**) | **~27,700 daily active users** *(~13× fewer writes than 45s auto-save)* |
| **Turso Row Reads** | **500M reads / month** | Map loads + `/uploads/*` reads | **Tens of thousands of active users** |
| **Atlas M0 Storage** | **512 MB** | `users`, `byok_vault`, `trial_ledger`, `admin_config`, 90d `ai_usage_logs` (~2–5 KB/user) | **100,000+ registered accounts** |
- **Guest Users:** Browser IndexedDB (**0 bytes & 0 writes** on Turso/Atlas; auto-purged locally after **90 days** of inactivity per [ADR-0012](../adr/0012-inactivity-retention-and-cleanup.md)).
- **90-Day Cloud Retention ([ADR-0012](../adr/0012-inactivity-retention-and-cleanup.md)):** Daily cron sends email reminders at Day 75 and Day 83 before purging inactive logged-in accounts at Day 90+ (Admin accounts exempt), automatically reclaiming Turso and Atlas space over time.

---

## 4. Myanmar Reachability & Hosting Policy ([ADR-0009](../adr/0009-commercial-hosting-platform.md))

- **Pure Voluntary Donations = Vercel Hobby (\$0) Compliant:** Per Vercel's Fair Use Guidelines, purely voluntary support/donation links with **no** unlocked features, **no** Pro AI quotas, and **no** higher image limits are allowed on the Hobby plan (100 GB transfer/mo, 1M invocations/mo, 4.5 MB request body limit).
- **Myanmar Cloudflare Caveat:** Myanmar ISPs have blanket-blocked Cloudflare developer domains (`*.pages.dev`, `*.workers.dev`, `*.r2.dev`) and intermittently restricted Cloudflare IPs. **Do not migrate to Cloudflare** without running a multi-ISP reachability test (MPT, ATOM, Ooredoo/U9, Mytel) without VPN.
- **Recommended Scale Escape Hatch:** If traffic outgrows Vercel Hobby, Myanmar blocks `vercel.app`, or paid subscriptions return later, migrate to **Firebase Hosting + Google Cloud Run** (existing `Dockerfile`/`server/index.mjs`, zero code rewrite, 32 MB body limit, ~2M free Cloud Run requests/mo on Blaze) after passing the Myanmar ISP reachability spike.

---

## 5. Database Alternatives Comparison (Why Hybrid Atlas + Turso Wins)

| Database | Free Allowance | Pros | Cons / Catch |
| :--- | :--- | :--- | :--- |
| **Hybrid: Atlas M0 + Turso Free** *(Selected)* | **512 MB** Atlas + **5 GB** Turso (500M reads, 10M writes/mo) | 10× more map/image storage; **zero rewrite** of auth/vault/trials/admin; stateless HTTP for maps; no 7-day pause | Two DB connections (`MONGODB_URI` + `TURSO_DATABASE_URL`); requires WebP compression for BLOBs |
| **Atlas M0 Only** *(Current Baseline)* | **512 MB** total, ~100 ops/sec, 500 max conns | Zero setup | Fits only ~49 uncompressed / ~280 compressed image users |
| **Cloudflare D1** | **5 GB**, 5M reads / 100k writes/day | Native Workers binding | Hard daily errors > 100k writes/day; Workers-only; SQL rewrite; Myanmar Cloudflare block risk |
| **Neon (Postgres)** | **1 GB/project**, 100 CU-hours/mo | Real Postgres; branching; no 7-day pause | Cold starts (scales to zero); 100 CU-hr cap under steady traffic; full SQL rewrite |
| **Supabase** | **500 MB** DB + 1 GB file storage | Auth + Storage + SQL bundled | **Pauses after 7 days inactivity**; max 2 projects; full SQL rewrite |

---

## 6. Multi-User Readiness Verdict & Scale Triggers

> **Verdict:** Under **Sprint 4 (Hybrid Atlas + Turso + 3-Image WebP Cap + Admin 10m Auto-Save)** and **Sprint 7 (Pure Voluntary Donations)**, LazyMindmap can sustainably support **~3,125 signed-in image-uploading users, 100,000+ accounts, and unlimited local guests at \$0/month** on Vercel Hobby + Atlas M0 + Turso Free.

### Optional Scale Triggers (Post-MVP / Growth)
1. **Turso approaches 80% of 5 GB (~4 GB):** Trigger [ADR-0008](../adr/0008-uploads-object-storage.md) to offload `uploads` BLOBs to spike-verified object storage (Firebase Storage/GCS, Backblaze B2, or R2).
2. **Vercel Hobby limits hit / Myanmar blocks `vercel.app` / Paid plans return:** Run the Myanmar ISP reachability spike ([ADR-0009](../adr/0009-commercial-hosting-platform.md)) and migrate to **Firebase Hosting + Cloud Run** (or Vercel Pro).
3. **Trial AI traffic grows:** Move `GEMINI_TRIAL_API_KEY` to paid Google AI billing or rely primarily on user BYOK (9 providers).
