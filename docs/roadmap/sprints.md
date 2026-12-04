# LazyMindmap Sprint Roadmap

**Cadence:** 2-week sprints · **Git Flow:** `feat/*` / `fix/*` / `docs/*` → `develop` → `main` (see [Engineering Workflow](../process/engineering-workflow.md))

---

## Sprint Overview

| Sprint | Duration | Theme | Status | Linked ADRs |
| :--- | :--- | :--- | :--- | :--- |
| **Sprint 0** | Completed | Documentation, Architecture, ADRs & Capacity Audit | **Done** | [ADR-0001](../adr/0001-record-architecture-decisions.md), [ADR-0002](../adr/0002-mongodb-atlas-primary-store.md) |
| **Sprint 1** | 2 weeks | Brand & Design System ("Lazy Bear" + Deep Teal) | Planned | [ADR-0005](../adr/0005-brand-lazy-bear-deep-teal.md) |
| **Sprint 2** | 2 weeks | Tablet & Mobile UX (Pointer Events, Pinch & Sheet) | Planned | [ADR-0003](../adr/0003-pointer-events-touch-input.md) |
| **Sprint 3** | 2 weeks | AI Overhaul (Bloat Removal, 9 Providers, Live Models) | Planned | [ADR-0004](../adr/0004-multi-provider-llm-registry-live-models.md) |
| **Sprint 4** | 2 weeks | Search Panel (Pagination + Index) & Mac-Style Tidy Arrange | Planned | — |
| **Sprint 5** | 2 weeks | Guest Onboarding Shortcuts & Terms / Privacy | Planned | [ADR-0007](../adr/0007-onboarding-state-local.md) |
| **Sprint 6** | 2 weeks | Internationalization (`en`, `my`, `th`, `ja`, `zh-Hans`) | Planned *(New Session)* | [ADR-0006](../adr/0006-i18n-strategy.md) |
| **Sprint 7** | 2 weeks | Scale & Hardening (R2 Uploads, Pool Tuning, Rate Limits) | Planned *(Pre-Launch Gate)* | [ADR-0008](../adr/0008-uploads-object-storage.md) |

---

## Sprint 0 — Documentation, Architecture & Capacity Audit *(Done)*

- **Goal:** Establish architecture diagrams, ADRs, multi-user storage/deployment capacity verdict, brand guidelines, sprint plan, and ready-to-run i18n session prompt.
- **Deliverables:** `docs/` hierarchy and `AGENTS.md` cross-references.

---

## Sprint 1 — Brand & Design System ("Lazy Bear" + Deep Teal)

- **Duration:** 2 weeks
- **Goal:** Replace the vermilion orange accent with LazyMindmap's Deep Teal / Sea-Green design system and introduce the **Lazy Bear** mascot across app chrome, icons, and empty states.
- **Linked ADR:** [ADR-0005](../adr/0005-brand-lazy-bear-deep-teal.md)

### User Stories & Acceptance Criteria
1. **Lazy Bear Mascot & Icon Suite**
   - Generate clean flat-vector Lazy Bear assets (navbar mark, wordmark lockup, favicon `.svg`/`.ico`, PWA icons, loading/empty state, 404 illustration) per [Brand & Style Guide](../design/brand-style-guide.md) (ready for optional refinement in Google Flow).
   - Mascot renders crisp at `16px`–`24px` in both light and dark modes.
2. **Deep Teal Accent Token Migration**
   - Update `--accent-light` (`#0F766E`), `--accent-dark` (`#2DD4BF`), hover/soft/on-accent tokens in `src/index.css` and standalone exports (`src/utils/exporters.ts`).
   - All interactive text/badges meet WCAG AA (`>= 4.5:1`).
3. **Eliminate Orange/Violet Brand Defaults**
   - Audit `MIND_THEMES` and default swatches in `src/utils/themes.ts` so no default theme uses orange or violet as its primary root brand color (while retaining colorful user swatch options where appropriate).
   - Update `AGENTS.md §2.7` hex values to reflect the landed deep teal tokens and mark `ADR-0005` as `Accepted`.

- **Key Files:** `src/index.css`, `index.html`, `public/`, `src/components/TopToolbar.tsx`, `src/utils/themes.ts`, `src/utils/exporters.ts`, `AGENTS.md`.
- **Risks & Mitigations:** SVG/PNG exporter CSS parity drift → update shared color constants and add exporter snapshot tests in `lazymindmap.test.ts`.

---

## Sprint 2 — Tablet & Mobile UX (Pointer Events & Responsive HUD)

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

## Sprint 4 — Search Results Panel & Mac-Style "Tidy Up" Arrange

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

## Sprint 5 — First-Time Guest Onboarding & Legal Compliance

- **Duration:** 2 weeks
- **Goal:** Help first-time guests master keyboard shortcuts without server overhead, and ship clear Terms & Conditions and Privacy Policy coverage before public growth.
- **Linked ADR:** [ADR-0007](../adr/0007-onboarding-state-local.md)

### User Stories & Acceptance Criteria
1. **Low-Resource Guest Keyboard Onboarding**
   - Show concise, dismissible coach marks on first visit highlighting core shortcuts (`Tab` child, `Enter` sibling, `Shift+Tab` parent, `I` edit, `Ctrl+F` search, `Ctrl+/` all shortcuts).
   - Persist state in a single `localStorage` bitmask (`lm_onboarding`: `{ v: 1, seen, ts }`) with zero backend calls.
   - Replayable anytime via Hamburger → **Tools & Help** → **Shortcuts** (`Ctrl+/`).
2. **Terms & Conditions + Privacy Policy**
   - Accessible native `<dialog>` / dedicated routes linked from Hamburger → **Tools & Help** and the sign-up screen.
   - Covers: local IndexedDB vs cloud MongoDB storage, external AI provider data handling, BYOK vault vs RAM-only security boundaries, KBZPay subscription verification & refund policy, acceptable use, governing law placeholder, and an explicit **"Draft template — not legal advice; review by counsel recommended prior to commercial launch"** notice for the owner.
   - Sign-up flow (`AuthModal.tsx`) requires explicit Terms & Privacy consent checkbox before creating an account.

- **Key Files:** `src/components/Modals.tsx`, `src/components/AuthModal.tsx`, `src/components/TopToolbar.tsx`, `src/App.tsx`, `src/utils/storage.ts`.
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

## Sprint 7 — Scale & Hardening (Pre-Commercial Launch Gate)

- **Duration:** 2 weeks
- **Goal:** Resolve all infrastructure bottlenecks identified in the [Storage, Deployment & Capacity Report](../architecture/storage-and-deployment.md) before accepting commercial KBZPay volume.
- **Linked ADR:** [ADR-0008](../adr/0008-uploads-object-storage.md)

### User Stories & Acceptance Criteria
1. **Offload Uploads & Receipts to Cloudflare R2**
   - Implement `POST /api/uploads/presign` and direct client-to-R2 uploads (`ADR-0008`), keeping private KBZPay receipts behind owner/admin presigned reads and preserving backward compatibility for legacy `mongo:` URLs.
2. **Database & Serverless Tuning**
   - Set `maxPoolSize: 4` when `VERCEL` env is active in `server/mongoDb.mjs`.
   - Upgrade Atlas M0 → Flex/M10 and Vercel Hobby → Pro prior to commercial launch.
3. **Rate Limiting & Operational Alerts**
   - Add per-`uid` and per-IP rate limiting on `/api/maps`, `/api/uploads/presign`, and `/api/llm/*`.
   - Configure Atlas 80% storage alerts and Vercel Spend Management hard caps.

---

## Sprint Dependencies

```mermaid
flowchart LR
  S0["Sprint 0: Docs & ADRs (Done)"] --> S1["Sprint 1: Lazy Bear & Deep Teal"]
  S1 --> S2["Sprint 2: Tablet & Mobile UX"]
  S1 --> S4["Sprint 4: Search Panel & Tidy Arrange"]
  S1 --> S5["Sprint 5: Guest Onboarding & Terms"]
  S0 --> S3["Sprint 3: AI Overhaul & 9 Providers"]
  S2 --> S6["Sprint 6: i18n (New Session)"]
  S3 --> S6
  S4 --> S6
  S5 --> S6
  S0 --> S7["Sprint 7: R2 Uploads & Scale Gate"]
```

- **Sprint 1** precedes **S2, S4, S5** so all new mobile sheets, search drawers, and onboarding modals inherit the final Deep Teal tokens and Lazy Bear assets.
- **Sprint 3** is independent and can run in parallel or right after Sprint 1.
- **Sprint 6 (i18n)** runs **after S1–S5** so all UI copy across redesigned AI, Search, Onboarding, and Legal screens is settled before translation extraction.
- **Sprint 7** can run anytime before commercial launch, and **must** finish before scaling paid KBZPay traffic.
