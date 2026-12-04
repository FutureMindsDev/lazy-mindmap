# Storage, Deployment & Multi-User Capacity Report

> **Verification Notice:** External hosting and quota figures below were verified via web search as of **2026-12-04**. Plan terms, quotas, and pricing change frequently — always verify against each vendor's official pricing/limits page before production provisioning.

---

## 1. Current Infrastructure & Code Constraints

Inspection of the current codebase reveals the following live configuration:

| Layer | Implementation in Repo | Key Limits & Settings Observed |
| :--- | :--- | :--- |
| **Hosting / Compute** | Vercel (`vercel.json`) — single catch-all serverless function `api/index.mjs` (`maxDuration: 60`) + static SPA (`dist/`). Alternative: self-hosted Node (`server/index.mjs`) / Docker (`Dockerfile`, `docker-compose.yml`). | `VERCEL_MAX_BODY_BYTES` = 4.5 MB (`server/api.mjs` L21); `VERCEL_MAX_UPLOAD_BYTES` = 3 MB (`server/api.mjs` L23); `VERCEL_MAX_RECEIPT_BYTES` = 3 MB (`server/api.mjs` L27). |
| **Primary Database** | MongoDB Atlas (`server/mongoDb.mjs`) via `server/db.mjs` router (falls back to Cloud Firestore or local `data/db/`). | `maxPoolSize: 10` per process (`server/mongoDb.mjs` L41). Collections: `users`, `user_maps`, `byok_vault`, `trial_ledger`, `payment_submissions`, `payment_receipts` (180-day TTL), `uploads`, `admin_config`, `ai_usage_logs` (90-day TTL). |
| **Binary Storage** | Stored directly inside MongoDB documents (`uploads` and `payment_receipts` collections) on Vercel (`mongo:<id>`), or local disk `data/uploads/` on self-hosted Node. | Subject to MongoDB **16 MB BSON document limit** and Atlas M0 **512 MB total cluster storage** (data + indexes). |
| **Authentication** | Firebase Auth (`src/utils/firebaseClient.ts`, `server/auth.mjs`) for project `lazy-mindmap`. | Email/Password and Google OAuth; guest users remain local-only (IndexedDB). |
| **Managed / Trial AI** | Server proxy in `server/api.mjs` (`POST /api/llm/chat`) using `GEMINI_TRIAL_API_KEY` (default `gemini-3.1-flash-lite`) and `GEMINI_MANAGED_API_KEY`. | Trial: 3 tries per verified non-guest/device/IP window. Managed Pro: 150 msgs/mo, 15/day fair-use cap. |

---

## 2. Service Quotas & Multi-User Risk Assessment

| Service & Current Tier | Verified Plan Limits (as of 2026-12-04) | Current Usage Pattern | Multi-User Risk |
| :--- | :--- | :--- | :--- |
| **Vercel — Hobby (Free)** | **Non-commercial use only** (ToS prohibits paid/business apps). 100 GB fast data transfer/mo, 1M function invocations/mo, 4 CPU-hours & 360 GB-hours/mo, **4.5 MB** default request body limit, `maxDuration` up to 300s (`vercel.json` sets 60s). | Hosts static SPA + `api/index.mjs` handling `/api/*` and `/uploads/*`. Every `/uploads/*` image read invokes the serverless function and consumes bandwidth + active CPU. | **HIGH (Policy & Cost):** Accepting KBZPay subscriptions violates Hobby's non-commercial clause. Serving uploads through `api/index.mjs` wastes invocations and fast data transfer. |
| **MongoDB Atlas — M0 (Free)** | **512 MB** total storage (uncompressed BSON + indexes), **500 concurrent connections**, **~100 ops/sec** (throttled/queued above limit), **10 GB in / 10 GB out** per rolling 7 days, 16 MB BSON doc max, **no automated backups**, pauses after 30 days of zero activity. | Stores JSON maps, user records, **uploaded node photos**, **KBZPay receipt binaries**, and 90-day AI usage logs all in one 512 MB pool. `maxPoolSize: 10` per Vercel function instance. | **CRITICAL (Capacity & Durability):** Binary uploads fill 512 MB rapidly; auto-save writes across concurrent users can hit 100 ops/sec throttling; zero automated backups risks user data loss. |
| **Firebase Auth — Spark (Free)** | Legacy standard auth: Email/Google sign-in with no practical low MAU cap (Identity Platform tier: 50,000 MAU free, ~3,000 DAU cap). New account creation capped at **100 accounts/hour/IP**; daily anti-abuse email-send caps for verification/reset emails. | Email/Password + Google OAuth verification tokens checked via `FIREBASE_PROJECT_ID`. | **LOW-MEDIUM:** Handles thousands of users cleanly. Only burst verification-email spikes or shared NAT IPs (>100 sign-ups/hr/IP) pose friction. |
| **Google Gemini API — Free Tier** | **Flash-Lite:** ~15 RPM, 250,000 TPM, **500 RPD**. **Standard Flash:** ~5 RPM, 250,000 TPM, **20 RPD** (per project, resets midnight PT). Prompts may be used for model improvement on free tier. | Used for `GEMINI_TRIAL_API_KEY` (and potentially `GEMINI_MANAGED_API_KEY` if not on paid billing). | **HIGH for Managed / MEDIUM for Trial:** 500 RPD / 15 RPM across *all* users globally means ~166 trial users/day exhausts the project quota; 20 RPD on standard Flash is unusable for shared managed traffic. Paid tier is mandatory for Managed Pro. |
| **Cloudflare R2 (Recommended Upgrade)** | Free tier: **10 GB** storage/mo, **0 egress fees**, 1M Class A ops (writes), 10M Class B ops (reads). Paid: $0.015/GB-mo. *(By contrast, Firebase Cloud Storage now requires the Blaze plan for default buckets.)* | Not yet integrated (`ADR-0008`). | **NONE (Mitigation target):** Directly eliminates MongoDB storage exhaustion and Vercel upload bandwidth waste. |

---

## 3. Capacity Math & Bottleneck Analysis

### 3.1 Storage Math on MongoDB Atlas M0 (512 MB)
- **Mind Map JSON (`user_maps`):** Typical mind map documents are **20 KB – 200 KB** (text, Markdown, metadata, positions).
  - Pure maps only (assuming ~50 KB average + index overhead): **~5,000 – 8,000 maps** fit inside 512 MB (or ~2,500 at 200 KB each, ~25,000 at 20 KB each).
- **Binary Image Uploads (`uploads` + `payment_receipts`):**
  - On Vercel, uploads are capped at **3 MB** binary (`server/api.mjs` L23), stored alongside metadata/base64 or `Binary` in MongoDB.
  - **~150 max-size (3 MB) images consume ~450 MB**, leaving almost no headroom once indexes, `users`, `user_maps`, and `ai_usage_logs` are counted.
  - **Conclusion:** **Storing binary uploads in MongoDB Atlas M0 is the #1 capacity bottleneck.**

### 3.2 Serverless Connection Math
- `server/mongoDb.mjs` sets `maxPoolSize: 10`.
- On Vercel Serverless, each concurrent warm lambda instance opens its own connection pool.
- With **50 concurrent serverless instances**, worst-case pool demand is $50 \times 10 = 500$ connections — hitting the **500-connection ceiling** on M0 and Flex clusters.
- **Recommendation:** Lower `maxPoolSize` to **`3`–`5`** when `VERCEL` env is detected, and attach `serverSelectionTimeoutMS` / connection reuse across warm invocations.

### 3.3 Auto-Save Write Operations Math
- Default auto-save is **45 seconds** periodic + **4.5-second** edit debounce (`AGENTS.md §2.4`).
- An active editor averages ~4–12 map saves/minute during heavy editing.
- **~50–100 simultaneous active signed-in editors** issuing `PUT /api/maps/:id` plus auth/AI log writes can saturate M0's **100 ops/sec** threshold and trigger Atlas queue throttling.
- **Guest users** store exclusively in browser IndexedDB (`0` Atlas ops/sec).

---

## 4. Multi-User Readiness Verdict

> **Verdict: Beta-ready for hundreds of active users (and low thousands of registered accounts when most users are local-storage guests), NOT ready for commercial multi-user scale.**

### Blocking Gaps Before Paid / Commercial Launch
1. **Vercel Hobby Commercial Restriction:** Monetizing via KBZPay requires upgrading to **Vercel Pro** ($20/seat/mo, includes 1 TB fast data transfer and commercial license).
2. **Binaries in MongoDB (`uploads` & `payment_receipts`):** Must be offloaded to **Cloudflare R2** via presigned URLs ([ADR-0008](../adr/0008-uploads-object-storage.md)) so M0/Flex only stores metadata URLs and small JSON maps.
3. **Atlas M0 Throughput, Backups & Pool Sizing:** Upgrade to **MongoDB Atlas Flex** ($8–$30/mo capped, 5 GB storage, 500 ops/sec) or **M10** (~$57+/mo) for automated backups and higher ops/sec, and reduce serverless `maxPoolSize` to `3–5`.
4. **Gemini API Paid Billing & Global Rate Limiting:** Switch `GEMINI_MANAGED_API_KEY` (and high-traffic trial keys) to a pay-as-you-go Google AI / Vertex billing tier, and add per-`uid` / per-IP rate limiting on `/api/maps`, `/api/uploads`, and `/api/llm/*`.

---

## 5. Recommended Upgrade Roadmap & Cost Estimate

| Step | Action | Estimated Monthly Cost | Unlocked Capacity |
| :--- | :--- | :--- | :--- |
| **1** | **Vercel Pro** (1 seat) | **$20 / mo** | Commercial ToS compliance, 1 TB bandwidth, Spend Management caps |
| **2** | **Cloudflare R2** for `/api/uploads` & receipts ([ADR-0008](../adr/0008-uploads-object-storage.md)) | **$0 / mo** (up to 10 GB, 0 egress) | Removes ~90%+ storage pressure from MongoDB & stops Vercel upload egress |
| **3** | **MongoDB Atlas Flex** + `maxPoolSize: 3–5` on Vercel | **$8 – $30 / mo** (hard cap) | 5 GB JSON/index storage (~25k–100k maps), 500 ops/sec, continuous backups |
| **4** | **Paid Gemini API** (Flash-Lite / Flash) + per-`uid` rate limits | **Pay-per-token** (~$5–$30/mo at early scale) | Eliminates 15 RPM / 500 RPD project cap and protects user privacy |
| **5** | **Atlas Storage & Billing Alerts** (80% threshold) | **$0** | Early warning before hitting storage or spend caps |

**Total baseline production stack for commercial launch:** **~$35 – $55 / month** (excluding variable LLM token spend), comfortably supporting thousands of registered users and tens of thousands of cloud-synced maps.
