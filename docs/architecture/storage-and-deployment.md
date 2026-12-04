# Storage, Deployment & Multi-User Capacity Report

> **Verification Notice:** External hosting, censorship, and quota figures below were verified via web search as of **2026-12-04**. Plan terms, quotas, ISP filtering, and pricing change frequently — always verify before production provisioning.

---

## 1. Current Infrastructure & Code Constraints

Inspection of the current codebase reveals the following live configuration:

| Layer | Implementation in Repo | Key Limits & Settings Observed |
| :--- | :--- | :--- |
| **Hosting / Compute** | Vercel (`vercel.json`) — single catch-all serverless function `api/index.mjs` (`maxDuration: 60`) + static SPA (`dist/`). Alternative: self-hosted Node (`server/index.mjs`) / Docker (`Dockerfile`, `docker-compose.yml`). | `VERCEL_MAX_BODY_BYTES` = 4.5 MB (`server/api.mjs` L21); `VERCEL_MAX_UPLOAD_BYTES` = 3 MB (`server/api.mjs` L23); `VERCEL_MAX_RECEIPT_BYTES` = 3 MB (`server/api.mjs` L27). |
| **Primary Database** | MongoDB Atlas (`server/mongoDb.mjs`) via `server/db.mjs` router (falls back to Cloud Firestore or local `data/db/`). | `maxPoolSize: 10` per process (`server/mongoDb.mjs` L41). Collections: `users`, `user_maps`, `byok_vault`, `trial_ledger`, `payment_submissions`, `payment_receipts` (180-day TTL), `uploads`, `admin_config`, `ai_usage_logs` (90-day TTL). |
| **Binary Storage** | Stored directly inside MongoDB documents (`uploads` and `payment_receipts` collections) on Vercel (`mongo:<id>`), or local disk `data/uploads/` on self-hosted Node. | Subject to MongoDB **16 MB BSON document limit**, Atlas M0 **512 MB total cluster storage**, and **no per-user image count cap** today. |
| **Authentication** | Firebase Auth (`src/utils/firebaseClient.ts`, `server/auth.mjs`) for project `lazy-mindmap`. | Email/Password and Google OAuth; guest users remain local-only (IndexedDB). |
| **Managed / Trial AI** | Server proxy in `server/api.mjs` (`POST /api/llm/chat`) using `GEMINI_TRIAL_API_KEY` (default `gemini-3.1-flash-lite`) and `GEMINI_MANAGED_API_KEY`. | Trial: 3 tries per verified non-guest/device/IP window. Managed Pro: 150 msgs/mo, 15/day fair-use cap. |

---

## 2. Myanmar Reachability Caveat *(Critical Hosting Constraint)*

Because LazyMindmap targets KBZPay subscribers inside Myanmar:
- **Cloudflare Blocking Risk:** Myanmar ISPs under state censorship have blanket-blocked Cloudflare developer domains (`*.pages.dev`, `*.workers.dev`, `*.r2.dev`), and reports note broader/intermittent filtering of Cloudflare IPs. Even a **custom domain proxied through Cloudflare** may become unreachable inside Myanmar without a VPN.
- **VPN Legal & UX Risk:** VPN usage in Myanmar is restricted/criminalized and adds severe friction for everyday users.
- **Mandatory Spike Gate ([ADR-0009](../adr/0009-commercial-hosting-platform.md)):** Before committing to **Cloudflare**, **Vercel**, or **Firebase + Cloud Run** in Sprint 7, deploy minimal test endpoints and verify direct access **without a VPN** across **MPT, ATOM, Ooredoo/U9, and Mytel** on both mobile data and fiber.

---

## 3. Hosting Options for Commercial Use (Caveats vs Vercel)

Vercel's **Hobby** tier explicitly forbids commercial use (including paid KBZPay plans or pre-revenue commercial apps). Below are the commercial-capable alternatives tracked in [ADR-0009](../adr/0009-commercial-hosting-platform.md):

| Option | Commercial Free Tier? | Key Caveats vs Vercel | Effort / Rewrite |
| :--- | :--- | :--- | :--- |
| **Firebase Hosting + Cloud Run** *(Recommended if Google passes ISP spike)* | **Yes** (Spark Hosting free; Cloud Run on Blaze gives ~2M requests/mo free tier) | Requires Blaze billing + budget alerts; ~1–2s cold start if `min-instances=0`; **32 MB** body limit (vs Vercel 4.5 MB) | **Zero rewrite:** existing `Dockerfile` + `server/index.mjs` + `mongodb` + `firebase-admin` run natively |
| **Cloudflare Pages + Workers** | **Yes** (Unlimited static bandwidth; Workers Free: **100k req/day**, **10 ms CPU/req**; Paid: $5/mo) | **Myanmar block risk** (`*.pages.dev` / `*.workers.dev` / possibly Cloudflare IPs); 10 ms CPU cap; **Atlas Data API retired Sep 30, 2025** so `mongodb` needs `nodejs_compat` + TCP `connect()` cold handshakes or Durable Objects | **High rewrite:** port `server/api.mjs` from Node `http` to Web Fetch API + replace `firebase-admin` with `jose` |
| **Vercel Pro** | **No** (**$20/seat/mo**) | Zero migration effort, 1 TB bandwidth, Spend Management; 4.5 MB default payload | **Zero rewrite** |
| **Netlify Free** | **Yes** (300 shared credits/mo) | **Hard pause:** ~15 GB bandwidth or ~20 deploys exhausts 300 credits and pauses *all* sites until next cycle | **Low-Medium:** adapt `server/api.mjs` to Netlify Functions |

---

## 4. Database Alternatives (Pros & Cons)

**Recommendation: Stay on MongoDB Atlas M0** and enforce per-user image caps ([ADR-0010](../adr/0010-per-user-image-quota.md)) + offload image binaries ([ADR-0008](../adr/0008-uploads-object-storage.md)). Switching to SQL requires rewriting `server/mongoDb.mjs` (~700 lines) and its test suite.

| Database | Free Allowance | Pros | Cons / Catch |
| :--- | :--- | :--- | :--- |
| **MongoDB Atlas M0** *(Current)* | **512 MB** storage, ~100 ops/sec, 500 max conns, 10 GB/7d transfer | Zero rewrite; native fit for nested JSON mind maps; no daily read/write count cap | Only 512 MB (fills fast if images stay inside Mongo); no automated backups; pauses after 30 days of zero activity |
| **Turso (libSQL / SQLite)** | **5 GB** storage, 500M reads / 10M writes per mo | 10× more free storage; no auto-pause; edge-replicated reads | Full SQL rewrite; frequent 45s auto-save writes consume row-write quota |
| **Cloudflare D1 (SQLite)** | **5 GB** storage, 5M reads / 100k writes per day | 5 GB free; tight Workers integration | Hard daily errors past 100k writes/day; Workers-only; SQL rewrite; Myanmar Cloudflare risk |
| **Neon (Serverless Postgres)** | **1 GB/project**, 100 compute-hours/mo | Real Postgres; git-like branching; no 7-day pause | Cold starts (scales to zero after 5 min idle); 100 CU-hours cap under steady traffic; SQL rewrite |
| **Supabase (Postgres + BaaS)** | **500 MB** DB + 1 GB file storage + 50k MAU auth | Batteries-included Auth + Storage + SQL | **Pauses after 7 days of inactivity** on free tier; max 2 projects; heavier platform than needed; SQL rewrite |

---

## 5. Per-User Image Cap & Atlas M0 Capacity Math

With Atlas M0's **512 MB** total storage (~62 MB reserved for indexes, `users`, `trial_ledger`, `payment_submissions`, and `ai_usage_logs` → **~450 MB usable** for maps + uploads) and an average of **~100 KB** of mind map JSON per signed-in user:

| Scenario (3-Image Cap per Free User, per [ADR-0010](../adr/0010-per-user-image-quota.md)) | Server Storage / User | Max Signed-In Users on Atlas M0 |
| :--- | :--- | :--- |
| **Worst Case** (3 × 3 MB uncompressed images + ~100 KB maps) | **~9.1 MB** | **~49 users** |
| **With Sprint 4 Compression** (3 × ~500 KB WebP images + ~100 KB maps) | **~1.6 MB** | **~280 users** |
| **With Sprint 7 Binary Offload** (images moved to object storage; ~100 KB maps only in Mongo) | **~100 KB** in Atlas | **~4,500 users** in Atlas *(plus ~1,130 heavy-image users per 10 GB object storage)* |

*(Note: **Guest users** store everything in browser IndexedDB and use **0 bytes** of Atlas or object storage.)*

### Serverless Connection & Auto-Save Math
- `server/mongoDb.mjs` currently sets `maxPoolSize: 10`. On serverless (Vercel/Cloud Run), 50 concurrent instances × 10 = 500 connections (Atlas M0/Flex ceiling). **Sprint 4 lowers `maxPoolSize` to `3–5`** in serverless environments.
- At ~100 ops/sec on M0, ~50–100 simultaneous active editors with 4.5s debounce / 45s auto-save can trigger throttling.

---

## 6. Multi-User Readiness Verdict & Upgrade Path

> **Verdict:** Ready for **early beta / hobby traffic** (especially with Sprint 4's 3-image cap + WebP compression raising M0 capacity from ~49 to ~280 image-uploading users, plus unlimited local guests). **NOT ready for commercial multi-user scale** until Sprint 7 resolves Vercel's non-commercial ToS, Myanmar ISP reachability, and Mongo binary storage.

### Sequenced Path to Commercial Launch
1. **Sprint 4 (Storage Safety — Immediate):** Enforce 3-image Free cap + client WebP compression (`ADR-0010`), tune `maxPoolSize: 3–5`, add per-`uid` rate limits, and set Atlas 80% storage alerts.
2. **Sprint 7 (Commercial Gate):**
   - Run Myanmar multi-ISP reachability spike (`ADR-0009`).
   - Migrate hosting to **Firebase Hosting + Cloud Run** (or verified reachable commercial host) + paid **Gemini API** billing.
   - Offload `uploads` and `payment_receipts` binaries to spike-verified **object storage** (`ADR-0008`: Firebase Storage/GCS, Backblaze B2, or R2).
   - Upgrade Atlas M0 → **Flex ($8–$30/mo capped)** or **M10 (~$57+/mo)** once traffic requires automated backups and > 100 ops/sec.
