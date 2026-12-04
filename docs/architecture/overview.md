# System Architecture Overview

**LazyMindmap** is a keyboard-first, rich-content mind mapping web application combining client-side local-first persistence with multi-user cloud synchronization, encrypted Bring-Your-Own-Key (BYOK) AI orchestration, managed AI access, and admin governance.

> For a complete file-by-file module table, see [AGENTS.md §3](../../AGENTS.md#3-key-files-map).

---

## 1. System Context Diagram

```mermaid
flowchart TB
  User["User (Desktop, Tablet, Mobile Browser)"]
  Admin["Admin User (Admin Dashboard)"]

  LM["LazyMindmap Web App & API (React SPA + Node/Vercel Serverless)"]

  FB["Firebase Auth (Email / Google OAuth)"]
  MDB["MongoDB Atlas (Maps, Users, BYOK Vault, Trials, Payments, Uploads)"]
  LLM["External LLM Providers (Gemini, OpenAI, Anthropic, OpenRouter, etc.)"]
  KBZ["KBZPay App (External Manual Payment + Receipt Upload)"]

  User -->|Creates maps, chats with AI| LM
  Admin -->|Moderates payments, manages AI config| LM
  User -.->|Transfers MMK & captures receipt| KBZ
  LM -->|Verifies ID tokens| FB
  LM -->|Persists docs & binaries| MDB
  LM -->|Proxies chat & model discovery| LLM
```

---

## 2. Container & Runtime Architecture

```mermaid
flowchart LR
  subgraph Client["Browser Client (React 19 + Vite)"]
    UI["Canvas, Toolbars, Drawers & Modals"]
    Layout["layoutEngine.ts & treeOps.ts"]
    Render["llmMathNormalizer.ts (marked + KaTeX + DOMPurify + hljs + Mermaid SVG)"]
    IDB["IndexedDB / localStorage (Guest & per-user cache)"]
    FBClient["firebaseClient.ts (Firebase Web SDK)"]
  end

  subgraph Server["Backend (server/api.mjs via Vercel api/index.mjs or server/index.mjs)"]
    Router["REST API Middleware (/api/maps, /api/auth, /api/llm, /api/billing, /api/admin, /api/uploads)"]
    Crypto["crypto.mjs (AES-256-GCM AAD, HMAC, SSRF guard)"]
    Auth["auth.mjs (Firebase JWT verify + signed device cookie)"]
    DBRouter["db.mjs (MongoDB -> Firestore -> Local JSON fallback)"]
  end

  subgraph Data["Persistence & External Services"]
    Atlas["MongoDB Atlas M0 (server/mongoDb.mjs)"]
    Turso["Turso Free libSQL (Planned Sprint 4: server/tursoDb.mjs for maps & uploads)"]
    Providers["LLM APIs (Gemini, OpenAI, Anthropic, Custom)"]
  end

  UI --> Layout
  UI --> Render
  UI --> IDB
  UI --> FBClient
  UI -->|HTTPS + Bearer ID Token| Router
  Router --> Auth
  Router --> Crypto
  Router --> DBRouter
  DBRouter --> Atlas
  DBRouter -.->|Sprint 4 Hybrid| Turso
  Router -->|Server-side fetch| Providers
```

---

## 3. Core Data Flows

### 3.1 Map Persistence & Auto-Save Flow
1. **Guest Mode:** Maps are stored exclusively in browser IndexedDB (`storage.ts`) with `localStorage` fallback. Zero cloud writes occur.
2. **Signed-In Mode:**
   - Local cache switches to a user-scoped IndexedDB database (`lazymindmap_db_<uid>`).
   - Edits trigger a **4.5-second** debounce timer, backed by a configurable periodic auto-save interval (default **45 seconds**: `15s`, `45s`, `90s`, `180s`) and a `visibilitychange` safeguard (`App.tsx`).
   - `PUT /api/maps/:id` saves map JSON into MongoDB `user_maps` (or Firestore / local JSON fallback via `db.mjs`).
   - Save failures surface a `role="alert"` banner (`.mf-save-error-banner`) with **Retry Now** and **Dismiss** actions.

### 3.2 Authentication & Anti-Abuse Flow
1. User signs in via `firebaseClient.ts` (Email/Password or Google Sign-In).
2. Client attaches `Authorization: Bearer <Firebase ID Token>` and `X-Device-Fingerprint` (`deviceFingerprint.ts`) to API requests.
3. Server (`auth.mjs`) verifies the Firebase JWT against `FIREBASE_PROJECT_ID`, extracts trusted proxy IP/geo headers, and manages an `HttpOnly` signed `lm_device_id` cookie.
4. `GET /api/auth/me` returns user profile, role (`user` / `admin`), AI quota status, and masked BYOK vault metadata.

### 3.3 AI Chat & Key Handling Flow (`POST /api/llm/chat`)
1. **Access Modes:**
   - **Trial (`trial`):** 3 free messages for verified non-guest users using server-side `GEMINI_TRIAL_API_KEY`, guarded by `trial_ledger` (normalized email HMAC, disposable-domain check, device fingerprint hash, device cookie hash, and IP windows).
   - **Managed Pro (`managed`):** Unlocked after admin approval of a KBZPay receipt (`150 msgs/mo`, `15/day` cap; admins bypass limits).
   - **Hybrid BYOK:**
     - **Encrypted Cloud Vault (`byok_vault`):** Key encrypted via AES-256-GCM with `AAD = byok:<uid>` in `byok_vault` collection; only masked hints are returned to the client.
     - **Session-Only RAM (`byok_session`):** Sent via `X-BYOK-Key` header per request, never persisted to disk or `localStorage`.
2. **SSRF Protection:** Custom OpenAI-compatible `baseUrl` values pass `validateExternalBaseUrl()` (`server/crypto.mjs`) before outbound requests.

### 3.4 KBZPay Billing & Admin Moderation Flow
1. User scans `src/assets/kbzpay_qr.jpg`, enters Transaction ID & plan (`1,000 MMK/mo` or `10,000 MMK/yr`), and uploads a receipt image.
2. Duplicate normalized Transaction IDs return HTTP `409`. Receipt binaries are stored in MongoDB `payment_receipts` (`mongo:<paymentId>`) with a **180-day TTL** index (`mongoDb.mjs`).
3. Admin reviews paginated submissions in `AdminDashboardModal.tsx`, inspects private receipts via `/api/admin/receipts/:id`, and approves/rejects payments.

---

## 4. Planned Architectural Evolutions

Active proposals tracked in [docs/adr/](../adr/) and scheduled in the [Sprint Roadmap](../roadmap/sprints.md):

| Area | Planned Change | ADR | Target Sprint |
| :--- | :--- | :--- | :--- |
| **Touch & Tablet Input** | Migrate mouse-only canvas/node listeners to Pointer Events + pinch zoom + long-press | [ADR-0003](../adr/0003-pointer-events-touch-input.md) | Sprint 1 |
| **Multi-Provider AI & Live Models** | 8 major providers + custom; `GET/POST /api/llm/models` live fetch on drawer open | [ADR-0004](../adr/0004-multi-provider-llm-registry-live-models.md) | Sprint 3 |
| **Hybrid Atlas + Turso & 10m Auto-Save** | Route `user_maps` & `uploads` to Turso (5 GB); keep auth/vault/admin in Atlas M0; Admin-only 10m cloud sync + 4.5s local IDB | [ADR-0011](../adr/0011-hybrid-atlas-turso-storage-and-autosave.md) | Sprint 4 |
| **Per-User Image & AI Quota Requests** | Max 3 images/user + WebP compression + unified `QuotaRequestDialog` (photo upload/paste & AI limits) | [ADR-0010](../adr/0010-per-user-image-quota.md) | Sprint 4 |
| **90-Day Inactivity Retention** | Guest local purge + daily cron email reminders (75d/83d) & 90d cloud purge + onboarding/T&C disclosures | [ADR-0012](../adr/0012-inactivity-retention-and-cleanup.md) | Sprint 4, 5, 7 |
| **Guest Onboarding State** | Single-key `lm_onboarding` bitmask in `localStorage` | [ADR-0007](../adr/0007-onboarding-state-local.md) | Sprint 5 |
| **Internationalization** | Lazy JSON catalogs (`en`, `my`, `th`, `ja`, `zh-Hans`), `Intl.PluralRules`, Noto fonts | [ADR-0006](../adr/0006-i18n-strategy.md) | Sprint 6 |
| **Donations Mode & Hosting Gate** | Pure voluntary donations on Vercel Hobby (\$0); Firebase Hosting + Cloud Run spike as scale trigger | [ADR-0009](../adr/0009-commercial-hosting-platform.md) | Sprint 7 |
| **Binary Upload Offloading** | Optional scale trigger (> 5 GB Turso): offload images to GCS/B2/R2 | [ADR-0008](../adr/0008-uploads-object-storage.md) | Sprint 7 |
| **Brand, Mascot & Design Tokens** | Lazy Bear mascot (audio/text AI mindmap maker), Google Flow SVG/PWA suite, & Deep Teal accent system replacing vermilion | [ADR-0005](../adr/0005-brand-deep-teal-color-system.md) | Sprint 8 |
