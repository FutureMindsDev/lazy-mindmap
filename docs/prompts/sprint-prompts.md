# Sprint Implementation Order, Parallelism Guide & Prompts

Ready-to-paste execution prompts and concurrency rules for implementing **LazyMindmap Sprints 1–8** (see [Sprint Roadmap](../roadmap/sprints.md) and [AGENTS.md](../../AGENTS.md)).

---

## 1. Recommended Implementation Order

### Sequential Order (1 Agent / 1 Session at a Time)
```text
Sprint 1 → Sprint 2 → Sprint 3 → Sprint 4 → Sprint 5 → Sprint 7 → Sprint 6 (i18n) → Sprint 8 (Deep Teal)
```

**Why `S7` before `S6 (i18n)` and `S8` last:**
- **S1–S4** deliver the core user-facing blockers first (Mobile/Tablet touch, Search + Tidy Up, AI 9-provider overhaul, Hybrid Turso+Atlas storage, unified quota dialog & 90-day retention).
- **S7 (Donations Mode & Legal)** removes old billing/receipt copy and adds Terms & Conditions (including the 90-day retention clause) before **S6 (i18n)** so all final English UI strings are translated in a single pass.
- **S8 (Deep Teal Aesthetics)** runs last so accent tokens and theme audits apply cleanly across every finished component.

---

## 2. Can Sprints Run in Parallel?

**Yes — selectively in waves, provided you use separate `git worktree` directories per branch.**

> **Golden Rule:** **Never** run two agents inside the same working directory simultaneously. Create an isolated worktree per parallel sprint (`git worktree add ../mindmap-s3 -b feat/ai-redesign-multi-provider develop`), merge the first finished branch into `develop`, **rebase** the second branch onto updated `develop`, re-run `npm test && npm run build`, then merge to `develop` and `main`.

### Parallel Safety Matrix

| Pair | Safe in Parallel? | File Overlap & Rationale |
| :--- | :--- | :--- |
| **S1 (Mobile/Touch) + S3 (AI Overhaul)** | **YES** | S1 touches canvas/card pointer handlers & responsive CSS (`App.tsx`, `MindMapNodeCard.tsx`); S3 touches `LlmAssistantDrawer.tsx`, `llmMindMapAgent.ts`, and `/api/llm/*` in `server/api.mjs`. Zero meaningful conflict. |
| **S2 (Search & Tidy Up) + S4 (Hybrid Turso + Quota + 90d Cleanup)** | **YES** | S2 touches search panel & `layoutEngine.ts` tidy pass; S4 touches `server/tursoDb.mjs`, `server/mailer.mjs`, `server/db.mjs`, `server/mongoDb.mjs`, `AdminDashboardModal.tsx`, `storage.ts`, and autosave/quota hooks. Minor `App.tsx` merge only. |
| **S3 (AI Overhaul) + S4 (Hybrid Turso + Quota)** | **YES** | Separate route sections in `server/api.mjs` (`/api/llm/*` vs `/api/uploads`, `/api/quota-requests`, `/api/cron/inactivity-cleanup`). |
| **S5 (Guest Onboarding) + S7 (Donations & Legal)** | **YES** | S5 adds `lm_onboarding` coach marks (`Modals.tsx` / `App.tsx`); S7 strips billing forms (`SubscriptionModal.tsx`, `AdminDashboardModal.tsx`, `/api/billing/*`) and adds Terms/Privacy dialogs. |
| **S1 + S2** | **NO** | Both heavily refactor `src/App.tsx` and `src/index.css`. |
| **S4 + S7** | **NO** | Both modify `server/api.mjs`, `server/mongoDb.mjs`, and `AdminDashboardModal.tsx`. |
| **S6 (i18n)** | **NO (Run Solo)** | Must run **after** S1–S5 & S7 so all UI strings exist before extracting `locales/en.json`. |
| **S8 (Deep Teal Aesthetics)** | **NO (Run Solo Last)** | Sweeps `src/index.css`, `src/utils/themes.ts`, `src/utils/exporters.ts`, and `AGENTS.md §2.7` across every UI surface. |

### Fastest 5-Wave Schedule (Instead of 8 Sequential Sprints)
- **Wave 1 (Parallel):** `Sprint 1` || `Sprint 3`
- **Wave 2 (Parallel):** `Sprint 2` || `Sprint 4`
- **Wave 3 (Parallel):** `Sprint 5` || `Sprint 7`
- **Wave 4 (Solo):** `Sprint 6 (i18n)`
- **Wave 5 (Solo):** `Sprint 8 (Deep Teal Aesthetics)`

---

## 3. Ready-to-Paste Sprint Prompts

### Sprint 1 — Tablet & Mobile UX (`feat/mobile-touch-ux`)
```markdown
Implement Sprint 1 (Tablet & Mobile UX) for LazyMindmap.

First read:
1. `AGENTS.md` (especially §2 UX preferences, §4 verification, §5 mandatory Git flow)
2. `docs/adr/0003-pointer-events-touch-input.md`
3. `docs/roadmap/sprints.md` (Sprint 1)

Create branch `feat/mobile-touch-ux` from `develop` and implement:
1. Migrate all mouse-only canvas, node drag, subtree drag, marquee selection, and node/image resize listeners in `src/App.tsx` and `src/components/MindMapNodeCard.tsx` to Pointer Events (`onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel`) with `setPointerCapture`.
2. Add `touch-action: none` on the interactive canvas viewport while keeping `touch-action: pan-y` inside scrollable drawers/modals and preserving native text selection when `editingNodeId` is active.
3. Implement 2-pointer pinch-to-zoom + two-finger pan centered at the gesture midpoint using the smooth damped `Math.exp` sensitivity curve (`AGENTS.md §2.4`).
4. Implement 450 ms touch/pen long-press (cancelled on >6 px movement) to select a node or cross-link and open its contextual toolbar without browser text-selection callouts.
5. Make `.mf-context-toolbar` dock as a thumb-friendly bottom sheet below `768px`, ensure interactive touch targets are `>= 44px`, keep topbar responsive on `375px–768px`, and use `window.visualViewport` so mobile soft keyboards do not cover active node editors or chat inputs.
6. Add unit tests for pointer/pinch geometry helpers in `src/__tests__/lazymindmap.test.ts`, update `docs/adr/0003-pointer-events-touch-input.md` to `Accepted` and `docs/roadmap/sprints.md` Sprint 1 status, run `npm test && npm run build`, merge `--no-ff` into `develop` and `main` (stay on `develop`), and do NOT push.
```

### Sprint 2 — Search Panel & Mac-Style "Tidy Up" Arrange (`feat/search-panel-tidy-arrange`)
```markdown
Implement Sprint 2 (Search Results Panel & Mac-Style Tidy Up Arrange) for LazyMindmap.

First read `AGENTS.md` and `docs/roadmap/sprints.md` (Sprint 2).
Create branch `feat/search-panel-tidy-arrange` from `develop` and implement:
1. Upgrade `.mf-search-bar` (`src/App.tsx`) with Previous (`↑`) and Next (`↓`) buttons, `Enter` / `Shift+Enter` cycling, and a live `"<current> / <total>"` index badge (e.g. `3 / 12`, or `0 / 0`).
2. Add a non-intrusive side search results panel synchronized with `searchMatches` showing **3 results per page** with `Prev` / `Next` pagination controls. Each result displays the **full rendered/plain node text** (never truncated to a tiny snippet) plus root-to-node breadcrumb and match highlight; clicking a result selects, focuses, and pans the canvas to center that node.
3. Add a macOS Finder / Freeform-style **Tidy Up** action (toolbar/menu + shortcut, e.g. `Ctrl+Shift+L` / `Alt+L`) in `src/utils/layoutEngine.ts` / `src/utils/treeOps.ts` that respects `doc.layout` (`radial`, `right`, `org`), resolves bounding-box overlaps, balances sibling spacing, aligns cleanly to a grid, animates smoothly with `--ease-spring`, and records as a **single Undo/Redo step**.
4. Add Vitest tests in `src/__tests__/lazymindmap.test.ts` covering search pagination/index math and Tidy Up overlap resolution + single-undo behavior, update `docs/roadmap/sprints.md` Sprint 2 status, run `npm test && npm run build`, merge `--no-ff` into `develop` and `main` (stay on `develop`), and do NOT push.
```

### Sprint 3 — AI Overhaul (`feat/ai-redesign-multi-provider`)
```markdown
Implement Sprint 3 (AI Drawer Redesign, 9 Providers, Live Model Discovery & Quota Hook) for LazyMindmap.

First read:
1. `AGENTS.md`
2. `docs/adr/0004-multi-provider-llm-registry-live-models.md`
3. `docs/adr/0010-per-user-image-quota.md`
4. `docs/roadmap/sprints.md` (Sprint 3)

Create branch `feat/ai-redesign-multi-provider` from `develop` and implement:
1. Audit and split `src/components/LlmAssistantDrawer.tsx` (~1,820 lines) into focused subcomponents (`src/components/ai/` for Chat, Settings, History). Remove redundant bloat and place advanced tuning (temperature, system prompt overrides, custom base URL) behind progressive disclosure while keeping the bottom-right FAB, chat history, universal uploads, and `Ctrl+Shift+V` modified/created node tracking.
2. Support all 9 providers in `src/utils/llmMindMapAgent.ts` and `server/api.mjs`: `gemini`, `openai`, `anthropic`, `openrouter`, `deepseek`, `groq`, `mistral`, `xai`, and `custom` (SSRF-checked via `validateExternalBaseUrl` in `server/crypto.mjs`). Refactor backend chat execution into clean provider-family adapters (`gemini`, `anthropic`, `openai-compatible`).
3. Implement `GET` / `POST /api/llm/models` in `server/api.mjs` proxying each provider's native `/models` endpoint using the active key (`byok_vault`, `X-BYOK-Key`, or `managed`). Remove stale hardcoded model lists from `LLM_PROVIDER_META`.
4. Fetch live models **every time the AI settings screen opens**, display them in a searchable dropdown with a manual Refresh button, keep fetched lists in memory only (never `localStorage`), and fall back gracefully on error.
5. Wire `AI_QUOTA_EXCEEDED` responses in `LlmAssistantDrawer.tsx` to invoke an `onRequestQuotaIncrease("ai")` callback (ready to open the unified `QuotaRequestDialog` implemented in Sprint 4).
6. Add Vitest tests in `src/__tests__/authBillingAdmin.test.ts` for provider registry, SSRF guard on `/api/llm/models`, and fallback behavior; update `docs/adr/0004-multi-provider-llm-registry-live-models.md` to `Accepted` and `docs/roadmap/sprints.md` Sprint 3 status; run `npm test && npm run build`; merge `--no-ff` into `develop` and `main` (stay on `develop`); do NOT push.
```

### Sprint 4 — Hybrid Atlas + Turso, Unified Quota Dialog, 90d Retention & 10m Auto-Save (`feat/hybrid-turso-quota-autosave`)
```markdown
Implement Sprint 4 (Hybrid Atlas + Turso Storage, Unified Photo+AI Quota Dialog, 90-Day Inactivity Retention & Admin 10-Minute Auto-Save) for LazyMindmap.

First read:
1. `AGENTS.md`
2. `docs/adr/0010-per-user-image-quota.md`
3. `docs/adr/0011-hybrid-atlas-turso-storage-and-autosave.md`
4. `docs/adr/0012-inactivity-retention-and-cleanup.md`
5. `docs/roadmap/sprints.md` (Sprint 4)

Create branch `feat/hybrid-turso-quota-autosave` from `develop` and implement:
1. Install `@libsql/client` and create `server/tursoDb.mjs` for `user_maps` (`listMaps`, `getMap`, `saveMap`, `deleteMap`, `deleteUserMaps`) and `uploads` (`saveUploadedFile`, `getUploadedFile`, `deleteUploadedFile`, `getUserUploadStats`, `deleteUserUploads`).
2. Update `server/db.mjs` as a hybrid router: when `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` are set alongside `MONGODB_URI`, route maps & uploads to `tursoDb.mjs` while keeping `users`, `byok_vault`, `trial_ledger`, `quota_requests`, `ai_usage_logs`, and `admin_config` in `server/mongoDb.mjs`. Document `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`, `RESEND_API_KEY` / `SMTP_URL`, and `MAIL_FROM` in `.env.example`.
3. Tune `server/mongoDb.mjs`: set `maxPoolSize` to `3–5` when `VERCEL` env is active; store `autoSaveIntervalSec` (default `600`), `maxImagesPerUser` (default `3`), and `supportContact` in `admin_config`; support `imageQuotaOverride`, `aiQuotaOverride`, `lastActiveAt`, `inactivityWarnStage`, and `inactivityWarnedAt` on `users`.
4. Implement client-side WebP compression in `src/utils/storage.ts` (`<= 1600 px` longest edge, target `<= 600 KB`, reject raw `> 3 MB`). Enforce per-`uid` upload quota (`user.imageQuotaOverride ?? admin_config.maxImagesPerUser ?? 3`, Admins unlimited, Guests local IndexedDB only) on `POST /api/uploads` (`413`/`429` `IMAGE_QUOTA_EXCEEDED`) and reclaim quota on `DELETE /api/uploads/:id`.
5. Build the **single shared `QuotaRequestDialog`** (`NativeDialog.tsx`) triggered whenever **either**:
   - The **photo limit** is hit (file picker, drag-drop, **pasting an image directly into a node** in `MindMapNodeCard.tsx`/`App.tsx`, or clicking "Request higher quota"), OR
   - The **AI usage limit** is hit (`AI_QUOTA_EXCEEDED` in `LlmAssistantDrawer.tsx`).
   The dialog asks the user for their **contact information**, explicitly states that **their registered email address (`user.email`) will be included in the request and an admin will contact them to increase their quota**, and submits `POST /api/quota-requests` (stored in MongoDB `quota_requests`, rate-limited per `uid`). Add Admin review + `imageQuotaOverride` / `aiQuotaOverride` controls in `AdminDashboardModal.tsx` (strictly free, no payment tied).
6. Remove the user-facing `Auto-save interval` `<select>` from `src/components/TopToolbar.tsx`; keep **4.5s debounce to local IndexedDB** in `src/App.tsx` and flush cloud sync to Turso on the admin-configured interval (default `600s` = 10 min), manual `Ctrl+S`, or `visibilitychange`. Add Admin control for `autoSaveIntervalSec` in `AdminDashboardModal.tsx`.
7. Implement **90-Day Inactivity Retention & Email Warnings** (`ADR-0012`):
   - **Guests:** Track throttled `lm_last_active_at` in `localStorage`; on boot, if `>= 90 days` inactive, purge guest IndexedDB (`lazymindmap_db_guest`) and show a non-blocking notice.
   - **Logged-in Users:** Update `lastActiveAt` throttled (once per 12–24h) on authenticated API activity (resetting `inactivityWarnStage = 0`); add `server/mailer.mjs` (Resend/SMTP) and daily cron endpoint `POST /api/cron/inactivity-cleanup` (`CRON_SECRET`) sending reminder emails to `user.email` at **Day 75** (`stage 1`) and **Day 83** (`stage 2`), and purging Turso `user_maps`/`uploads` + Atlas `byok_vault`/`quota_requests`/`users` at **Day 90+** (only when `inactivityWarnedAt` was `>= 7 days` prior; `role === "admin"` exempt).
8. Add Vitest tests in `src/__tests__/authBillingAdmin.test.ts` (hybrid routing, photo paste/upload + AI quota dialog request API, 600s autosave default, 75d/83d warning & 90d cleanup logic), update ADRs `0010`, `0011`, and `0012` (Sprint 4 scope) and `docs/roadmap/sprints.md`, run `npm test && npm run build`, merge `--no-ff` into `develop` and `main` (stay on `develop`), and do NOT push.
```

### Sprint 5 — First-Time Guest Onboarding (`feat/guest-keyboard-onboarding`)
```markdown
Implement Sprint 5 (Low-Resource First-Time Guest Keyboard Onboarding + 90-Day Retention Notice) for LazyMindmap.

First read:
1. `AGENTS.md`
2. `docs/adr/0007-onboarding-state-local.md`
3. `docs/adr/0012-inactivity-retention-and-cleanup.md`
4. `docs/roadmap/sprints.md` (Sprint 5)

Create branch `feat/guest-keyboard-onboarding` from `develop` and implement:
1. Store onboarding progress in a single compact `localStorage` entry `lm_onboarding` = `{ "v": 1, "seen": <bitmask>, "ts": <epochSec> }` with zero server calls and zero IndexedDB schema changes.
2. On a first-time guest's initial canvas visit (`(seen & 1) === 0`), show lightweight, non-blocking keyboard shortcut coach marks (`Tab` child, `Enter` sibling, `Shift+Tab` parent, `I` edit, `Ctrl+F` search, `Ctrl+/` all shortcuts) that dismiss immediately on Skip / Got it / `Esc` / canvas click without trapping focus.
3. Explicitly include inside the onboarding dialog a clear notice that **data inactive for 90 days is deleted for both guest and logged-in users, and logged-in users receive reminder emails at their registered email address before deletion**.
4. Add a "Replay Shortcuts Tour" trigger inside Hamburger → Tools & Help → Shortcuts (`Ctrl+/`).
5. Add unit tests for `lm_onboarding` bitmask parsing/migration/fallback in `src/__tests__/lazymindmap.test.ts`, update `docs/adr/0007-onboarding-state-local.md` to `Accepted` and `docs/roadmap/sprints.md` Sprint 5 status, run `npm test && npm run build`, merge `--no-ff` into `develop` and `main` (stay on `develop`), and do NOT push.
```

### Sprint 6 — Internationalization (`feat/i18n`, Dedicated Solo Session)
> Use the full prompt in [`docs/prompts/i18n-session-prompt.md`](./i18n-session-prompt.md).

### Sprint 7 — Donations Mode, Legal & Optional Scale Gate (`feat/donations-and-legal`)
```markdown
Implement Sprint 7 (Static Donate Modal + Legal Compliance incl. 90-Day Inactivity Retention) for LazyMindmap.

First read:
1. `AGENTS.md`
2. `docs/adr/0009-commercial-hosting-platform.md`
3. `docs/adr/0012-inactivity-retention-and-cleanup.md`
4. `docs/roadmap/sprints.md` (Sprint 7)

Create branch `feat/donations-and-legal` from `develop` and implement:
1. Strip out ALL payment and donation-request forms, labels, plan pickers (`1,000 MMK/mo`, `10,000 MMK/yr`), Transaction ID inputs, receipt upload/webcam inputs, submission history lists, `/api/billing/status`, `/api/billing/kbzpay`, `/api/admin/payments*`, `/api/admin/receipts/*`, `payment_submissions` / `payment_receipts` logic, and the Admin Dashboard "KBZPay Payments" tab across `SubscriptionModal.tsx`, `AdminDashboardModal.tsx`, `TopToolbar.tsx`, `accountApi.ts`, `types/mindmap.ts`, `server/api.mjs`, `server/mongoDb.mjs`, and `server/db.mjs`.
2. Replace `SubscriptionModal.tsx` (or rename to `DonateModal`) with a clean **static Donate modal** displaying ONLY `src/assets/kbzpay_qr.jpg`, payee label (`Arkar Chan Myae (*******4519)`), and a brief voluntary support note — with **zero** unlocked features or quotas so Vercel Hobby (`$0`) remains ToS-compliant.
3. Add accessible **Terms & Conditions** and **Privacy Policy** dialogs (`NativeDialog.tsx`) linked from Hamburger → Tools & Help, plus a required consent checkbox on `AuthModal.tsx` sign-up. Explicitly cover:
   - Local IndexedDB vs hybrid Atlas/Turso storage, external AI providers, BYOK vault vs RAM boundaries, voluntary non-refundable donations.
   - **90-day inactivity data deletion for both guest and logged-in users, with reminder emails sent to logged-in users' registered email addresses prior to deletion.**
   - Governing law placeholder and an explicit `"Draft template — not legal advice; review by counsel recommended prior to launch"` notice.
4. Update `src/__tests__/authBillingAdmin.test.ts` cleanly for the removed billing routes, update `docs/adr/0009-commercial-hosting-platform.md` and `docs/adr/0012-inactivity-retention-and-cleanup.md` to `Accepted` and `docs/roadmap/sprints.md` Sprint 7 status, run `npm test && npm run build`, merge `--no-ff` into `develop` and `main` (stay on `develop`), and do NOT push.
```

### Sprint 8 — Lazy Bear Mascot (4 Google Flow PNGs), Audio/Text AI Brand & Deep Teal (`feat/lazy-bear-deep-teal-brand`, Solo Last)
```markdown
Implement Sprint 8 (Lazy Bear Mascot from the 4 Google Flow PNGs, Audio/Text AI Brand & Deep Teal Color System) for LazyMindmap.

First read:
1. `AGENTS.md` (§2.1, §2.7, §2.8, §4, §5)
2. `docs/adr/0005-brand-deep-teal-color-system.md`
3. `docs/design/brand-style-guide.md` (including §1.1–§1.2 source-to-deliverable mapping)
4. `docs/roadmap/sprints.md` (Sprint 8)

Create branch `feat/lazy-bear-deep-teal-brand` from `develop` and implement:
1. **Optimize & Wire the 4 Existing Google Flow PNGs in `src/assets/` (DO NOT Draw Replacement SVGs):**
   - Use ONLY the 4 user-generated Google Flow PNGs already in `src/assets/`: `favicon.png`, `lazy-bear-mark.png`, `lazy-bear-empty.png`, and `lazy-bear-404.png`. **Never** draw or invent replacement SVGs from scratch.
   - Resize & optimize them using a script (`sips` / `sharp` / Python `Pillow`):
     - From `src/assets/favicon.png` → generate `public/favicon.ico` (`16×16` + `32×32`), `public/favicon-32x32.png`, `public/apple-touch-icon.png` (`180×180`), `public/icon-192.png`, `public/icon-512.png`, and `public/site.webmanifest`, and wire them into `index.html`.
     - From `src/assets/lazy-bear-mark.png` → create `src/assets/lazy-bear-mark.webp` (`128×128`), and reuse it in **3 places**:
       1. Top navbar mark (`24–28px` in `TopToolbar.tsx`, keeping the navbar uncluttered per `AGENTS.md §2.1`).
       2. `<LazyBearLockup />` React component (renders `lazy-bear-mark.webp` + `LazyMindmap` in `Instrument Serif`).
       3. AI thinking / loading state with a subtle CSS breathing/pulse animation (`prefers-reduced-motion` safe).
     - From `src/assets/lazy-bear-empty.png` & `src/assets/lazy-bear-404.png` → create `src/assets/lazy-bear-empty.webp` & `src/assets/lazy-bear-404.webp` (`<= 512px`, `<= 80 KB` each) and wire them into empty canvas / AI welcome (*"Just speak or type — let AI map it"*) and missing-map / empty-search / 404 states.
   - Remove the raw unoptimized `1024×1024` `.png` copies once optimized assets are verified (confirm bundle sizes with `ls -lh dist/assets/` after build so multi-MB PNGs are not shipped).
2. **Audio + Text Lazy AI Input:**
   - Check `LlmAssistantDrawer.tsx` / `src/components/ai/`: if voice/audio prompting isn't already present, add a clean microphone voice-to-text / audio input button beside the text prompt box (using browser Web Speech API with graceful fallback / audio file upload for multimodal providers like Gemini) so users can lazily ask AI with either audio or text.
3. **Deep Teal Accent & Theme Audit:**
   - Replace the vermilion accent tokens in `src/index.css` and `src/utils/exporters.ts` with Deep Teal (`#0F766E` light, `#115E59` hover, `#D5EFEA` soft, `#FFFFFF` on-accent; `#2DD4BF` dark, `#5EEAD4` hover, `rgba(45, 212, 191, 0.14)` soft, `#042F2E` on-accent), keeping all warm paper & obsidian surfaces intact.
   - Audit `MIND_THEMES` and default palette swatches in `src/utils/themes.ts` so no default theme uses orange or violet as its primary root brand color.
   - Verify WCAG AA (`>= 4.5:1`) contrast across interactive buttons, pills, focus rings, and alerts in both light and dark modes.
4. **Docs, Verification & Git Flow:**
   - Update `AGENTS.md §2.7` hex values to reflect the landed Deep Teal tokens, mark `docs/adr/0005-brand-deep-teal-color-system.md` as `Accepted`, update `docs/roadmap/sprints.md` Sprint 8 status, run `npm test && npm run build`, merge `--no-ff` into `develop` and `main` (stay on `develop`), and do NOT push.
```
