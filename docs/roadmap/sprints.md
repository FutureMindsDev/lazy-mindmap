# LazyMindmap Sprint Roadmap

**Cadence:** 2-week sprints · **Git Flow:** `feat/*` / `fix/*` / `docs/*` → `develop` → `main` (see [Engineering Workflow](../process/engineering-workflow.md))

---

## Sprint Overview

| Sprint | Duration | Theme | Status | Linked ADRs |
| :--- | :--- | :--- | :--- | :--- |
| **Sprint 0** | Completed | Documentation, Architecture, ADRs & Capacity Audit | **Done** | [ADR-0001](../adr/0001-record-architecture-decisions.md), [ADR-0002](../adr/0002-mongodb-atlas-primary-store.md) |
| **Sprint 1** | 2 weeks | Tablet & Mobile UX (Pointer Events, Pinch & Sheet) | Planned | [ADR-0003](../adr/0003-pointer-events-touch-input.md) |
| **Sprint 2** | 2 weeks | Search Panel (Pagination + Index) & Mac-Style Tidy Arrange | Planned | — |
| **Sprint 3** | 2 weeks | AI Overhaul (Bloat Removal, 9 Providers, Live Models) | Planned | [ADR-0004](../adr/0004-multi-provider-llm-registry-live-models.md) |
| **Sprint 4** | 2 weeks | Hybrid Storage (Atlas + Turso), Image Quota & Admin 10m Auto-Save | Planned | [ADR-0010](../adr/0010-per-user-image-quota.md), [ADR-0011](../adr/0011-hybrid-atlas-turso-storage-and-autosave.md) |
| **Sprint 5** | 2 weeks | First-Time Guest Keyboard Onboarding | Planned | [ADR-0007](../adr/0007-onboarding-state-local.md) |
| **Sprint 6** | 2 weeks | Internationalization (`en`, `my`, `th`, `ja`, `zh-Hans`) | Planned *(New Session)* | [ADR-0006](../adr/0006-i18n-strategy.md) |
| **Sprint 7** | 2 weeks | Donations Mode, Legal & Optional Scale Gate | Planned | [ADR-0009](../adr/0009-commercial-hosting-platform.md), [ADR-0008](../adr/0008-uploads-object-storage.md) |
| **Sprint 8** | 2 weeks | Aesthetics & Brand Polish (Deep Teal Color System) | Planned | [ADR-0005](../adr/0005-brand-deep-teal-color-system.md) |

---

## Sprint 0 — Documentation, Architecture & Capacity Audit *(Done)*

- **Goal:** Establish architecture diagrams, ADRs, hybrid Atlas + Turso capacity plan, pure donations hosting strategy, brand color rules, sprint plan, and ready-to-run i18n session prompt.
- **Deliverables:** `docs/` hierarchy and `AGENTS.md` cross-references.

---

## Sprint 1 — Tablet & Mobile UX (Pointer Events & Responsive HUD)

- **Duration:** 2 weeks
- **Goal:** Make LazyMindmap genuinely usable on iPad, Android tablets, and mobile phones — enabling node moving, subtree dragging, canvas panning, pinch zooming, and context editing on touchscreens.
- **Linked ADR:** [ADR-0003](../adr/0003-pointer-events-touch-input.md)

### User Stories & Acceptance Criteria
1. **Unified Pointer Events Migration**
   - Replace mouse-only listeners (`onMouseDown`, `window` `mousemove`/`mouseup`) in `src/App.tsx` and `src/components/MindMapNodeCard.tsx` with Pointer Events (`onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel`) and `setPointerCapture`.
   - Set `touch-action: none` on the canvas viewport; preserve `touch-action: pan-y` inside editors and drawers.
   - Moving individual nodes, dragging subtrees, resizing nodes/images, and panning canvas all work smoothly with finger or stylus.
2. **Pinch-to-Zoom & Two-Finger Pan**
   - Two active pointers on the canvas smoothly zoom around the gesture midpoint using the damped `Math.exp` sensitivity curve (`AGENTS.md §2.4`) without browser page-zoom interference.
3. **Long-Press Context Trigger & Mobile Bottom-Sheet Toolbar**
   - Touch/pen 450 ms long-press selects a node/cross-link and opens its contextual actions without firing browser text selection.
   - Below `768px`, `.mf-context-toolbar` docks as a thumb-friendly bottom sheet; all buttons and handles meet `>= 44px` tap targets.
4. **Responsive Topbar & `visualViewport` Keyboard Guard**
   - Compact topbar layout prevents overflow on `375px`–`768px` screens; `window.visualViewport` keeps inline node editors and AI chat inputs visible above mobile soft keyboards.
   - Verified on iPad Safari, iPhone Safari, and Android Chrome (emulated & physical devices).

- **Key Files:** `src/App.tsx`, `src/components/MindMapNodeCard.tsx`, `src/components/FloatingNodeToolbar.tsx`, `src/components/FloatingCrossLinkToolbar.tsx`, `src/components/TopToolbar.tsx`, `src/index.css`.
- **Risks & Mitigations:** Conflicts between native text selection while editing a node and canvas pointer capture → gate canvas capture when `editingNodeId` is active inside the card editor.

---

## Sprint 2 — Search Results Panel & Mac-Style "Tidy Up" Arrange

- **Duration:** 2 weeks
- **Goal:** Upgrade `Ctrl+F` search into a full paginated navigation experience and add a one-click macOS Finder / Freeform-inspired "Tidy Up" node arrangement action.

### User Stories & Acceptance Criteria
1. **Enhanced Search Bar Navigation (`↑` / `↓` + Current Index)**
   - Add previous (`↑`) and next (`↓`) buttons alongside `Enter` / `Shift+Enter` keyboard cycling in `.mf-search-bar` (`src/App.tsx`).
   - Display live `"<current> / <total>"` index badge (e.g., `3 / 12`, or `0 / 0` when empty).
2. **Paginated Side Results Panel (3 per page + Full Node Text)**
   - Render a non-intrusive side results list synchronized with `searchMatches` showing **3 results per page** with `Prev` / `Next` pagination controls.
   - Each card shows the **full rendered/plain node text** (never prematurely truncated to a tiny snippet) plus root-to-node path breadcrumb and match highlight.
   - Clicking any result selects, focuses, and smoothly pans the canvas to center that node.
3. **Mac-Style "Tidy Up" Arrange**
   - Add a **Tidy Up** action in the toolbar/menu + keyboard shortcut (e.g., `Ctrl+Shift+L` / `Alt+L`).
   - Respects active `doc.layout` (`radial`, `right`, `org`) while resolving node bounding-box overlaps, balancing sibling spacing, and snapping to clean grid alignment.
   - Animates node positions smoothly using `--ease-spring` (`cubic-bezier(0.22, 1, 0.36, 1)`), and commits as a **single Undo/Redo history step**.

- **Key Files:** `src/App.tsx`, `src/utils/layoutEngine.ts`, `src/utils/treeOps.ts`, `src/index.css`, `src/__tests__/lazymindmap.test.ts`.
- **Risks & Mitigations:** Overwriting intentional manual node offsets silently → record full pre-tidy layout snapshot in a single undo entry so `Ctrl+Z` restores exact positions instantaneously.

---

## Sprint 3 — AI Overhaul (Bloat Removal, 9 Providers & Live Models)

- **Duration:** 2 weeks
- **Goal:** Declutter the AI Assistant drawer into focused subcomponents, add all 8 major AI providers + custom OpenAI-compatible, and replace stale hardcoded model lists with live-fetched searchable dropdowns.
- **Linked ADR:** [ADR-0004](../adr/0004-multi-provider-llm-registry-live-models.md)

### User Stories & Acceptance Criteria
1. **AI Drawer Redesign & Bloat Removal**
   - Audit `src/components/LlmAssistantDrawer.tsx` (~1,820 lines) and split into clean subcomponents (`Chat`, `Settings`, `History`).
   - Remove redundant controls and move advanced parameters (temperature, system prompt overrides, custom base URL) behind progressive disclosure.
   - Keep the bottom-right FAB, chat history, universal file uploads, and modified/created node tracking (`Ctrl+Shift+V`).
2. **9-Provider Unified Registry**
   - Support Gemini, OpenAI, Anthropic, OpenRouter, DeepSeek, Groq, Mistral, xAI, and Custom OpenAI-compatible (SSRF-checked via `validateExternalBaseUrl`).
   - Normalize backend chat adapters in `server/api.mjs` cleanly by provider family.
3. **Live Model Discovery & Searchable Dropdown**
   - Implement `GET`/`POST /api/llm/models` proxying each provider's model-list endpoint using active BYOK vault, RAM session key, or managed credentials.
   - Fetch fresh models **every time the AI settings screen opens**, display them in a searchable `<select>`/combobox dropdown with a manual refresh trigger, cache in memory only, and fall back gracefully to last-known/default model IDs on error.
   - Remove stale hardcoded `models` arrays from `src/utils/llmMindMapAgent.ts`.

- **Key Files:** `src/components/LlmAssistantDrawer.tsx`, `src/components/ai/*`, `src/utils/llmMindMapAgent.ts`, `server/api.mjs`, `src/__tests__/authBillingAdmin.test.ts`.
- **Risks & Mitigations:** Upstream provider `/models` rate limits or CORS → server-side proxy + in-memory session state + clear error/fallback banner.

---

## Sprint 4 — Hybrid Storage (Atlas + Turso), Image Quota & Admin 10m Auto-Save

- **Duration:** 2 weeks
- **Goal:** Split heavy map & image storage into Turso Free (5 GB) while keeping auth/vault/admin in Atlas M0 (512 MB), enforce a 3-image WebP quota, and move cloud auto-save to an Admin-controlled 10-minute (`600s`) interval.
- **Linked ADRs:** [ADR-0010](../adr/0010-per-user-image-quota.md), [ADR-0011](../adr/0011-hybrid-atlas-turso-storage-and-autosave.md)

### User Stories & Acceptance Criteria
1. **Turso Adapter & Hybrid DB Router**
   - Create `server/tursoDb.mjs` (`@libsql/client`) for `user_maps` (`listMaps`, `getMap`, `saveMap`, `deleteMap`) and `uploads` (`saveUploadedFile`, `getUploadedFile`, `deleteUploadedFile`, `getUserUploadStats`).
   - Update `server/db.mjs` to route maps & uploads to `tursoDb.mjs` when `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` are set alongside `MONGODB_URI`, while keeping `users`, `byok_vault`, `trial_ledger`, `ai_usage_logs`, and `admin_config` in `server/mongoDb.mjs`.
   - Document `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `.env.example`.
2. **Per-User Image Quota, Contact Dialog & Client-Side WebP Compression**
   - Compress photos on the client in `src/utils/storage.ts` (`<= 1600 px` longest edge, WebP `<= 600 KB` target; reject raw files `> 3 MB`).
   - Enforce **3 images** max per signed-in user on `POST /api/uploads` (HTTP `413`/`429` with `IMAGE_QUOTA_EXCEEDED`), checking `user.imageQuotaOverride ?? admin_config.maxImagesPerUser ?? 3` (unlimited for Admins; Guests stay local in IndexedDB), and reclaim quota on `DELETE /api/uploads/:id`.
   - Add a **Photo Upload Limit-Increase Contact Dialog** (`NativeDialog.tsx`): triggered when hitting the cap or clicking *"Request more photo storage"*, displaying current usage (e.g., `3 / 3 cloud images used`) and owner contact info (`admin_config.supportContact` / `VITE_SUPPORT_CONTACT`) to request a free quota bump.
   - Add Admin per-user `imageQuotaOverride` & global `supportContact` editor in `src/components/AdminDashboardModal.tsx` (free request, no payment tied, keeping Vercel Hobby compliant).
3. **Admin-Only Cloud Auto-Save Interval (Default `600s` = 10 min)**
   - Store `autoSaveIntervalSec` (default `600`) in `admin_config` (`server/mongoDb.mjs`), expose it in `server/api.mjs`, and add an Admin-only interval & image-cap editor in `src/components/AdminDashboardModal.tsx`.
   - Remove the user-facing `Auto-save interval` `<select>` from `src/components/TopToolbar.tsx`; keep **4.5s debounce to local IndexedDB** in `src/App.tsx` so local edits never get lost, flushing cloud sync to Turso on the 10-min timer, manual `Ctrl+S`, or `visibilitychange`.
4. **Serverless Pool & Rate-Limit Hardening**
   - Lower `maxPoolSize` to `3–5` when `VERCEL` env is active in `server/mongoDb.mjs`.
   - Add per-`uid` / per-IP rate limiting on `/api/maps`, `/api/uploads`, and `/api/llm/*`, plus Atlas 80% storage monitoring alerts.

- **Key Files:** `server/tursoDb.mjs` *(new)*, `server/db.mjs`, `server/mongoDb.mjs`, `server/api.mjs`, `src/utils/storage.ts`, `src/App.tsx`, `src/components/TopToolbar.tsx`, `src/components/AdminDashboardModal.tsx`, `.env.example`, `src/__tests__/authBillingAdmin.test.ts`.

---

## Sprint 5 — First-Time Guest Onboarding

- **Duration:** 2 weeks
- **Goal:** Help first-time guests master keyboard shortcuts without adding server calls or IndexedDB schema overhead.
- **Linked ADR:** [ADR-0007](../adr/0007-onboarding-state-local.md)

### User Stories & Acceptance Criteria
1. **Low-Resource Guest Keyboard Onboarding**
   - Show concise, dismissible coach marks on first visit highlighting core shortcuts (`Tab` child, `Enter` sibling, `Shift+Tab` parent, `I` edit, `Ctrl+F` search, `Ctrl+/` all shortcuts).
   - Persist state in a single `localStorage` bitmask (`lm_onboarding`: `{ v: 1, seen, ts }`) with zero backend calls.
   - Replayable anytime via Hamburger → **Tools & Help** → **Shortcuts** (`Ctrl+/`).

- **Key Files:** `src/components/Modals.tsx`, `src/components/TopToolbar.tsx`, `src/App.tsx`, `src/utils/storage.ts`.
- **Risks & Mitigations:** Onboarding overlay blocking immediate typing → allow `Esc` or any canvas click to dismiss immediately without trapping focus.

---

## Sprint 6 — Internationalization (Separate Session)

- **Duration:** 2 weeks
- **Goal:** Localize LazyMindmap UI into **English (`en`)**, **Burmese (`my`)**, **Thai (`th`)**, **Japanese (`ja`)**, and **Simplified Chinese (`zh-Hans`)** using the dedicated prompt in [i18n Session Prompt](../prompts/i18n-session-prompt.md).
- **Linked ADR:** [ADR-0006](../adr/0006-i18n-strategy.md)

### Scope Summary
- Implement `t()`, lazy locale chunks, `Intl.PluralRules`, `navigator.language` detection + `localStorage` (`lm_locale`), `<html lang>` sync, `<LanguageSwitcher>`, Noto font subsets, exporter UI labels, and Vitest key-parity tests.
- Never translate user mind-map node content or physical keycaps.

---

## Sprint 7 — Donations Mode, Legal & Optional Scale Gate

- **Duration:** 2 weeks
- **Goal:** Align LazyMindmap cleanly with Vercel Hobby via **pure voluntary donations** (removing `payment_receipts` and paid unlocks), ship Terms & Conditions + Privacy Policy, and keep ISP spike / object storage ready as scale triggers.
- **Linked ADRs:** [ADR-0009](../adr/0009-commercial-hosting-platform.md), [ADR-0008](../adr/0008-uploads-object-storage.md)

### User Stories & Acceptance Criteria
1. **Static Donate Modal & Full Removal of Billing / Receipt Forms (`ADR-0009`)**
   - Strip out **all** payment and donation-request forms, plan labels (`1,000 MMK/mo`, `10,000 MMK/yr`), Transaction ID inputs, receipt file/webcam uploads, submission history lists, `/api/billing/status`, `/api/billing/kbzpay`, `/api/admin/payments*`, `/api/admin/receipts/*`, `payment_submissions` / `payment_receipts` logic, and the Admin Dashboard **KBZPay Payments** tab.
   - Keep a clean static **Donate** modal (`SubscriptionModal.tsx` simplified or renamed) showing **only** the existing `src/assets/kbzpay_qr.jpg` QR code, payee label (`Arkar Chan Myae (*******4519)`), and a brief voluntary support message — **zero** unlocked features or quotas.
   - Ensure users rely on free core features + BYOK AI (9 providers) + optional limited trial, keeping Vercel Hobby (\$0) ToS-compliant.
2. **Terms & Conditions + Privacy Policy**
   - Accessible native `<dialog>` / routes linked from Hamburger → **Tools & Help** and `AuthModal.tsx` sign-up checkbox.
   - Covers local IndexedDB vs hybrid Atlas/Turso storage, external AI providers, BYOK vault vs RAM boundaries, voluntary non-refundable donations, governing law placeholder, and a **"Draft template — not legal advice; review by counsel recommended prior to launch"** notice.
3. **Optional Scale Triggers (`ADR-0008`, `ADR-0009`)**
   - Triggered only if Turso exceeds ~80% of 5 GB, Vercel Hobby bandwidth/invocation caps hit, Myanmar blocks `vercel.app`, or paid subscriptions return: run Myanmar multi-ISP spike (MPT, ATOM, Ooredoo/U9, Mytel) → migrate to Firebase Hosting + Cloud Run and/or offload `uploads` to GCS/B2/R2.

- **Key Files:** `src/components/SubscriptionModal.tsx`, `src/components/AdminDashboardModal.tsx`, `src/components/AuthModal.tsx`, `src/components/Modals.tsx`, `src/components/TopToolbar.tsx`, `src/utils/accountApi.ts`, `src/types/mindmap.ts`, `server/api.mjs`, `server/mongoDb.mjs`, `server/db.mjs`.

---

## Sprint 8 — Aesthetics & Brand Polish (Deep Teal Color System)

- **Duration:** 2 weeks
- **Goal:** Replace the vermilion orange accent with LazyMindmap's Deep Teal / Sea-Green design system across app chrome and exports.
- **Linked ADR:** [ADR-0005](../adr/0005-brand-deep-teal-color-system.md)

### User Stories & Acceptance Criteria
1. **Deep Teal Accent Token Migration**
   - Update `--accent-light` (`#0F766E`), `--accent-dark` (`#2DD4BF`), hover/soft/on-accent tokens in `src/index.css` and standalone exports (`src/utils/exporters.ts`).
   - All interactive text/badges meet WCAG AA (`>= 4.5:1`).
2. **Eliminate Orange/Violet Brand Defaults**
   - Audit `MIND_THEMES` and default swatches in `src/utils/themes.ts` so no default theme uses orange or violet as its primary root brand color.
   - Update `AGENTS.md §2.7` hex values to reflect the landed deep teal tokens and mark `ADR-0005` as `Accepted`.

- **Key Files:** `src/index.css`, `src/utils/themes.ts`, `src/utils/exporters.ts`, `AGENTS.md`.

---

## Sprint Dependencies

```mermaid
flowchart LR
  S0["Sprint 0: Docs & ADRs (Done)"] --> S1["Sprint 1: Tablet & Mobile UX"]
  S0 --> S2["Sprint 2: Search & Tidy Arrange"]
  S0 --> S3["Sprint 3: AI Overhaul"]
  S0 --> S4["Sprint 4: Hybrid Atlas+Turso & 10m Auto-Save"]
  S0 --> S5["Sprint 5: Guest Onboarding"]
  S1 --> S6["Sprint 6: i18n (New Session)"]
  S2 --> S6
  S3 --> S6
  S4 --> S6
  S5 --> S6
  S4 --> S7["Sprint 7: Donations Mode, Legal & Scale Gate"]
  S6 --> S8["Sprint 8: Deep Teal Aesthetics"]
```

- **Sprints 1–5** deliver core UX, AI, hybrid Turso+Atlas storage safety, and onboarding on the existing host.
- **Recommended Execution Order:** `S1 → S2 → S3 → S4 → S5 → S7 → S6 (i18n) → S8` (running **Sprint 7 before Sprint 6** or running `S5 || S7` in Wave 3 lets Sprint 6 localize all Donation & Legal strings in one pass; **Sprint 8** runs last across final tokens).
- **Parallel Execution & Ready-to-Paste Prompts:** See [Sprint Implementation Prompts & Parallelism Guide](../prompts/sprint-prompts.md) for the 5-wave parallel schedule (`S1 || S3`, `S2 || S4`, `S5 || S7`, `S6`, `S8`) and copy-paste prompts.
