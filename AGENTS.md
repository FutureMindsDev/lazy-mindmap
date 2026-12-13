# AGENTS.md — LazyMindmap Workspace Guide

This file provides essential project context, user UX/UI preferences, architecture details, coding rules, and the required Git workflow for every new session working on **LazyMindmap**.

---

## 1. Project Overview & Tech Stack

**LazyMindmap** is a keyboard-first, rich-content mind mapping web application combining MindMup shortcut ergonomics, MindMeister-inspired visual polish/layouts, and rich Markdown/KaTeX/code/Mermaid rendering inside every node.

- **Frontend:** React 19 + TypeScript + Vite (`src/`)
- **Rich Node Rendering:** `marked` + `DOMPurify` + `katex` (with `mhchem`) + `highlight.js` + custom SVG Mermaid flowchart renderer (`src/utils/llmMathNormalizer.ts`)
- **Backend & Storage:** Lightweight Node HTTP/Connect middleware (`server/api.mjs`, mounted in both `vite.config.ts` dev server and `server/index.mjs` production server) persisting maps to `data/maps/` and uploads to `data/uploads/`, paired with client-side IndexedDB / `localStorage` cache (`src/utils/storage.ts`)
- **Test Runner:** Vitest (`npm test`)
- **Build Check:** `tsc && vite build` (`npm run build`)

---

## 2. User UI / UX Preferences (Always Preserve)

### 2.1 Minimalist Top Navbar & Top-Right Hamburger Menu
- **Keep the top navbar uncluttered.** Only retain:
  - Brand (`LazyMindmap`)
  - **+ Floating** detached root node button (`Ctrl+D`)
  - **Undo / Redo** (`U`/`R` or `Ctrl+Z`/`Ctrl+Y`) and **Select (`V`) / Hand (`H`)** tools
  - **Search** (`Ctrl+F`) — while the **LLM Assistant** circular trigger button lives at the **bottom-right** corner, sliding out a right-hand AI chatbox with chat history, API key settings, universal file uploads, and modified/created node tracking (`Ctrl+Shift+V`)
  - **Save Status Pill** (shows `Saved` cleanly, revealing the `HH:MM` timestamp without seconds only on hover/focus; clickable to trigger save now / retry)
  - **Top-Right Hamburger `Menu`** button (`☰ Menu`)
- **Do NOT add node-level buttons** (`Child`, `Sibling`, `Parent`, `Photo`, `Notes`) to the top navbar or inside the Hamburger Menu's **Tools & Help** section. Those live inside the contextual floating node toolbar and keyboard shortcuts (`Tab`, `Enter`, `Shift+Tab`, `I`, `A`).
- **Categorized Top-Right Hamburger Panel (`.mf-hamburger-panel`):**
  - Anchored to `.mf-topbar-right` (`position: absolute; top: calc(100% + 10px); right: 0;`) so it never collides with the top save-failure banner.
  - Organized into category tabs: **All**, **File**, **Layout**, **Theme**, **Tools**.
  - **File & Auto-Save:** Map Switcher (`Current map` select), New Map, Save Now, Import (`.json`, `.mup`, `.md`), Delete Map, Auto-save interval selector (`15s`, `45s`, `90s`, `180s`), Export formats (`.json`, `.md`, `.mup`, `.mm`, `.svg`, `.png`).
  - **Layout & Edge Spacing:** Layout mode (`Radial Mind Map`, `Right Tree`, `Org Chart`), Connector style (`Curved`, `Elbow`, `Straight`), and **Edge Horizontal Distance** (`36px`–`260px` slider + `Compact 48px`, `Standard 80px`, `MindMup 140px`, `Wide 200px` presets).
  - **Theme & Appearance:** Node & Edge Color Mode (`Contrast`, `Colorful`, `Custom`), Color Palette (`Ocean`, `Midnight`, `Pastel`, `Solarized`, `Emerald`), Light/Dark toggle (`Alt+D`).
  - **Tools & Help:** `AI Assistant Chat` and `Shortcuts` (`Ctrl+/`).

### 2.2 Contextual Floating Toolbars
- **Floating Node Toolbar (`src/components/FloatingNodeToolbar.tsx`):**
  - Appears when 1+ nodes are selected.
  - **Node Color button:** Shows ONLY the rounded color square (`.mf-color-dot-solo`) — **do NOT** add a paint-bucket or fill SVG icon next to it.
  - **Node + Edge Color button:** Sits directly beside the node color square, showing a thick colored line (`.mf-edge-color-line`) in the node's current edge/branch color. Its color panel only sets border + edge color (never node fill). Both color panels place an EyeDropper tile (`Pipette` icon, `.mf-swatch-picker.mf-swatch-eyedropper`) first, followed immediately by a full-spectrum gradient custom color picker tile (`.mf-swatch-gradient`) in the swatch grid, plus an `Auto` reset button in the popover header. Changing colors automatically switches `doc.colorMode` to `"custom"`.
  - Regrouped into 4 compact sections separated by vertical dividers: **AI** (`Sparkles` assistant trigger) | **Style & Typography** (Node Color, Node+Edge Color, `Shapes` & width popover, `Baseline` typography/formatting/alignment popover) | **Media, Tasks & Connections** (`Photo`, `Attachments`, `Tasks`, `Cross-link`) | **Notes & More** (`Notes` with indicator dot + `•••` overflow menu housing `Create` Child/Sibling/Parent, `Move`, `Stickers`, `Detach`, `Fold/Unfold`, `Duplicate`, and `Delete`).
- **Floating Cross-Link Toolbar (`src/components/FloatingCrossLinkToolbar.tsx`):**
  - Cross-links are **only** selectable on single-click directly on the line or label (`selectedCrossLinkId`). Multi-select, marquee drag, and `Ctrl+A` (Select All) must NEVER select cross-links.
  - Uses the exact same dark pill layout/style (`.mf-context-toolbar`) as the node toolbar, showing only:
    1. **Color** swatch square (no bucket icon)
    2. **Layer** (`Above` / `Behind` nodes)
    3. **Line Pattern** (`Dashed` / `Dotted` / `Solid`)
    4. **Delete** (`Backspace`/`Delete` or trash button) and Deselect (`Esc`/`X`).

### 2.3 Theme & Node/Edge Color Modes (`ColorMode`)
Defined in `src/types/mindmap.ts` (`"contrast" | "colorful" | "custom"`):
1. **`contrast`**: Monochrome high-contrast nodes and edges opposing the active light/dark scheme (`#1e293b` in light mode, `#e2e8f0` in dark mode).
2. **`colorful`** *(default)*: Multi-color branches radiating from each root node using the active `MIND_THEMES` palette.
3. **`custom`**: Automatically activated whenever a node or node+edge color is changed via `setNodesColor()`.

### 2.4 Formatting, Layering, Zoom & Auto-Save Behavior
- **Checklist Bullets:** Markdown task items (`- [ ]`, `- [x]`) are tagged at the opening `<li>` via `decorateCheckboxesAndAlerts` (`<li class="mf-task-item">`) in `src/utils/llmMathNormalizer.ts` and styled in `src/index.css` with `list-style: none`. **Never** apply `display: flex` to `<li>` or match across `</li>` in regexes, as that breaks inline Markdown, code spans, KaTeX math, and nested lists.
- **SVG Z-Axis Layering:**
  - `.mf-svg-branches` (`z-index: 1`): Tree branch connectors + cross-links set to `layer: "behind"`.
  - `.mf-node` (`z-index: 5`, `15` selected, `25` editing): Node cards.
  - `.mf-svg-crosslinks` (`z-index: 32`): Cross-links set to `layer: "above"` (default) and `.mf-crosslink-label` text sit above all nodes with a surface-color stroke halo.
- **Horizontal Edge Spacing:** `doc.horizontalGap` defaults to `80` in `src/utils/layoutEngine.ts` (min `36`, max `260`).
- **Zoom Gesture Sensitivity:** `Ctrl+Scroll` / trackpad pinch zoom in `src/App.tsx` must remain smoothly damped (`Math.exp(-clampedDelta * 0.00495)` with `requestAnimationFrame` batching), never fixed large step jumps per event.
- **Undo / Redo & Bottom HUD Level Expansion:**
  - Node expand/collapse actions are excluded from undo/redo history, and undo/redo preserve the current collapse state across shared node IDs.
  - The bottom-left HUD provides an `Expand Level` hover/focus menu above the button listing `Level 1`..`Level N` plus `Expand all` (with no separate `Expand All` button).
- **Auto-Save & Failure Banner:**
  - Default periodic auto-save interval is **45 seconds** (configurable to `15s`, `45s`, `90s`, `180s`), paired with a **4.5-second** edit debounce and `visibilitychange` safeguard.
  - Reflects live state (`saved`, `saving`, `unsaved`, `error`) in the top status pill and displays a top-of-screen `role="alert"` notice banner (`.mf-save-error-banner`) with **Retry Now** and **Dismiss** buttons whenever saving fails.

### 2.5 Chevron / Dropdown Spacing
- Any button or `<select>` with a chevron icon must keep right-side breathing room so the chevron never touches the right border:
  - Native selects (`.mf-select`, `.mf-map-select`) use `appearance: none` with a custom SVG chevron at `background-position: right 10px center` and `padding-right: 30px`.
  - Lucide Chevron icons inside buttons get `margin-right: 4px`.

### 2.6 Multi-User Auth, MongoDB Atlas, BYOK Security, Voluntary Donations, Legal & Admin Dashboard
- **Auth & Cloud Storage:** Firebase Auth (free Spark, project `lazy-mindmap`, Email/Password + Google) paired with MongoDB Atlas (`MONGODB_URI`, free M0 tier) via `server/mongoDb.mjs` (falls back to Cloud Firestore or local `data/db/` JSON in `server/db.mjs`). `FIREBASE_PROJECT_ID=lazy-mindmap` suffices on the server to verify Firebase ID tokens when using MongoDB.
- **Free Forever Core & Voluntary Donations:** Mind mapping, exports, and BYOK AI are 100% free. Guests store maps locally in IndexedDB; signed-in users get free per-user cloud sync (`/api/maps` scoped by `uid`) + user-scoped IndexedDB databases (`lazymindmap_db_<uid>`). `DonateModal.tsx` renders only a static KBZPay QR (`src/assets/kbzpay_qr.jpg`, SHA-256 verified, payee `Arkar Chan Myae (*******4519)`) with zero unlocked features, quotas, or server-side payment/receipt forms so Vercel Hobby (`$0`) remains ToS-compliant.
- **Legal & 90-Day Inactivity Retention:** `LegalModals.tsx` provides accessible Terms & Conditions and Privacy Policy dialogs (linked from Hamburger → Tools & Help and a required sign-up checkbox in `AuthModal.tsx`), documenting local IndexedDB vs. hybrid cloud storage, external AI providers, BYOK vault vs. RAM boundaries, voluntary non-refundable donations, and **90-day inactivity data deletion for both guest and logged-in users (with advance reminder emails sent to logged-in users' registered email addresses prior to deletion)**.
- **AI Access Modes (`POST /api/llm/chat`):**
  - **Free Trial (`trial`):** 3 tries for verified non-guest accounts using server-side `GEMINI_TRIAL_API_KEY` (default `gemini-3.1-flash-lite`), protected against multi-account abuse via normalized Gmail/alias email hashes, disposable-domain rejection, SHA-256 device fingerprint (`X-Device-Fingerprint`), signed `HttpOnly` `lm_device_id` cookie, and hashed IP/geo windows (`trial_ledger`).
  - **Admin Managed (`managed`):** Strictly restricted to `role === "admin"` accounts (bypassing trial and daily/monthly limits). Non-admin users use free trials or BYOK.
  - **Hybrid BYOK (`byok_vault` / `byok_session`):** Users choose **Encrypted Cloud Vault** (AES-256-GCM on server with AAD `byok:<uid>`, only masked hints returned) OR **Session-Only (RAM)** (`X-BYOK-Key` header, wiped on tab close/sign-out). Plaintext `apiKey` is **never** written to `localStorage`, and `custom` `baseUrl` is SSRF-checked (`validateExternalBaseUrl`).
- **Admin Dashboard:** Restricted to `role === "admin"` / `ADMIN_EMAILS`. Provides server-side paginated Users table and encrypted AI key/model/quota configuration.
- **Credentials Hygiene:** `.gitignore` ignores `*.env` and `atlas-credentials.env` while keeping `!.env.example` tracked.

### 2.7 Visual Design System ("Tactile Cartography / Drafting-Studio HUD")
- **Typography Roles (`index.html`, `src/index.css`):**
  - `--font-ui`: `Instrument Sans` (UI controls, labels, drawers, modals).
  - `--font-display`: `Instrument Serif` (brand wordmark, modal headers, drawer headers, plan prices).
  - `--font-mono`: `JetBrains Mono` (keycaps, zoom/quota metrics, status pills, table headers, monospace inputs).
  - `--font-node`: `Inter` stack kept intact for canvas node content parity with standalone exports (`src/utils/exporters.ts`).
- **Color Tokens & Theme Parity:** Clean neutral light-grey surfaces (`#e8eaed` / `#f8f9fa` / `#e2e5e9`) paired with obsidian ink-table dark surfaces (`#0d0e10` / `#16171a` / `#1e2024`), anchored by a single Deep Teal accent (`--accent-color`: `#0F766E` light / `#2DD4BF` dark; `--accent-hover`: `#115E59` light / `#5EEAD4` dark; `--accent-soft`: `#D5EFEA` light / `rgba(45, 212, 191, 0.14)` dark; `--on-accent`: `#FFFFFF` light / `#042F2E` dark) and semantic status tokens (`--success`, `--warn`, `--danger`, `--info` + `-soft` tints). All theme-aware colors must use CSS tokens / `light-dark()` / `prefers-color-scheme` rather than `:root:has(> head > meta[name="color-scheme"][content="dark"])` overrides so system dark mode stays in sync.
- **Frosted Glass & Motion Rules:** Translucent `backdrop-filter` glass (`--hud-bg` / `--ctx-bg`) is strictly limited to floating HUD chrome (`.mf-topbar`, `.mf-bottom-hud`, `.mf-context-toolbar`, `.mf-crosslink-mode-banner`). Drawers, popovers, and dialogs use solid surfaces (`--bg-surface` / `--bg-raised`), `--ease-spring: cubic-bezier(0.22, 1, 0.36, 1)`, and explicit property transitions (**never** `transition: all`).

### 2.8 Brand & Style Convention
- Active brand direction (landed in **Sprint 8**) pairs the **Lazy Bear** mascot (`src/assets/lazy-bear-*.webp` + `public/` favicons/PWA manifest, derived from the 4 Google Flow PNGs, embodying effortless AI mind mapping via audio or text) with the **Deep Teal / Sea-Green** accent system (`#0F766E` light / `#2DD4BF` dark; orange and violet banned from brand/accent and default theme root colors), specified in [`docs/design/brand-style-guide.md`](docs/design/brand-style-guide.md) and [ADR-0005](docs/adr/0005-brand-deep-teal-color-system.md) (`Accepted`).

---

## 3. Key Files Map

| File | Responsibility |
| :--- | :--- |
| `src/App.tsx` | Application state, auto-save loop, undo/redo, pan/zoom, SVG layers, modal & toolbar wiring |
| `src/types/mindmap.ts` | Core TypeScript types (`MindMapDocument`, `MindMapNode`, `CrossLink`, `ColorMode`, `SaveState`, Auth/Admin types) |
| `src/components/TopToolbar.tsx` | Minimal navbar, save status pill, Account/Sign-In pill, and top-right categorized hamburger menu |
| `src/components/LazyBearLockup.tsx` | Lazy Bear mascot mark (`<LazyBearMark />`) and `Instrument Serif` brand lockup (`<LazyBearLockup />`) |
| `src/components/FloatingNodeToolbar.tsx` | Contextual floating bar for selected node(s) |
| `src/components/FloatingCrossLinkToolbar.tsx` | Contextual floating bar for a single selected cross-link |
| `src/components/MindMapNodeCard.tsx` | Rich node card rendering, inline Markdown editor, resize handles, photo actions |
| `src/components/NodeSideDrawer.tsx` | `A` shortcut side inspector for extended notes and file attachments |
| `src/components/SearchResultsPanel.tsx` | Paginated (3 per page) side search results panel with full node text & breadcrumbs |
| `src/utils/searchUtils.ts` | Pure DFS search matching, pagination, index cycling, and highlight splitting |
| `src/components/LlmAssistantDrawer.tsx` | Bottom-right circular FAB + sliding AI chatbox orchestrator with live model fetch, draft/history sync, and quota hook |
| `src/components/ai/*` | Focused AI drawer subcomponents (`AiChatView`, `AiSettingsPanel`, `AiModelCombobox`, `AiHistoryView`, `formatters`) |
| `src/components/AuthModal.tsx` | Email/Google sign-in/sign-up/reset (with required legal consent checkbox) & verified account profile modal |
| `src/components/DonateModal.tsx` | Static voluntary KBZPay QR support modal (zero unlocked features/quotas or payment forms) |
| `src/components/LegalModals.tsx` | Accessible Terms & Conditions and Privacy Policy `<dialog>` modals (incl. 90-day inactivity retention) |
| `src/components/AdminDashboardModal.tsx` | Server-side paginated Admin Dashboard (Users, AI Keys & Models) |
| `src/components/Modals.tsx` | Shortcuts cheat sheet (with Replay Shortcuts Tour), Guest keyboard onboarding coach marks + 90-day retention notice, Image picker, LLM Subtree paste modal, Lightbox |
| `src/components/LanguageSwitcher.tsx` | Native-script interface language selector inside the Hamburger Menu (`en`, `my`, `th`, `ja`, `zh-Hans`) |
| `src/i18n/index.ts` | Typed `t(key, params?)` helper, `Intl.PluralRules` pluralization, lazy locale loaders, `lm_locale` + `navigator.language` detection, and API error code translator |
| `src/i18n/I18nContext.tsx` | React `I18nProvider` and `useI18n()` hook synchronizing `<html lang>` and active locale catalog |
| `src/i18n/locales/*.json` | Canonical `en.json` and lazy-loaded `my.json`, `th.json`, `ja.json`, `zh-Hans.json` translation catalogs |
| `src/hooks/useAccount.ts` | Firebase/dev auth state sync with `/api/auth/me` and per-user storage scoping |
| `src/utils/firebaseClient.ts` | Firebase Web SDK auth helpers (Email, Google, password reset, verification) |
| `src/utils/accountApi.ts` | Authenticated JSON client for `/api/auth/*`, `/api/ai/byok`, `/api/admin/*` |
| `src/utils/deviceFingerprint.ts` | Persistent IndexedDB device token + SHA-256 browser fingerprint generator |
| `src/utils/layoutEngine.ts` | Radial, right-tree, and org-chart positioning + connector/cross-link path math |
| `src/utils/llmMathNormalizer.ts` | Universal LLM KaTeX/Markdown/code/Mermaid/task-list HTML renderer and clipboard extractor |
| `src/utils/llmMindMapAgent.ts` | LLM prompt/context builder, related node matcher, JSON/Markdown operation applier, and API client |
| `src/utils/voiceInput.ts` | Web Speech dictation, MediaRecorder audio clip capture, and transcript merge helpers |
| `src/utils/treeOps.ts` | Pure immutable document/tree mutation helpers |
| `src/utils/storage.ts` | Dual persistence (user-scoped `IndexedDB`/`localStorage` + `/api/maps` & `/api/uploads`) |
| `src/utils/themes.ts` | Theme palettes, color swatches, font presets, contrast foreground helper |
| `src/utils/exporters.ts` | Export/import for JSON, Markdown, MindMup `.mup`, FreeMind `.mm`, SVG, PNG |
| `server/api.mjs` | Backend REST middleware for maps, uploads, auth, BYOK vault, trials, LLM chat/models proxy, and admin APIs |
| `server/llmProviders.mjs` | 9-provider LLM registry, SSRF-checked base URL resolver, family chat adapters (`gemini`, `anthropic`, `openai-compatible`), and live `/models` normalization |
| `server/db.mjs` | Unified DB router (`MONGODB_URI` → MongoDB Atlas, Firebase Admin → Firestore, else local `data/db/`) |
| `server/mongoDb.mjs` | MongoDB Atlas adapter (users, maps, BYOK vault, trials, `uploads` binary storage, pagination) |
| `server/auth.mjs` | Firebase ID token verification, proxy IP/geo extraction, and signed `HttpOnly` device cookie checks |
| `server/crypto.mjs` | AES-256-GCM encryption with AAD, key masking, HMAC hashing, email normalization, and SSRF validation |
| `server/env.mjs` | Zero-dependency `.env` / `.env.local` loader |
| `server/vercelHandler.mjs` | Vercel Node.js serverless wrapper and `__lm_route` URL restoration helper |
| `api/index.mjs` | Vercel Serverless Function catch-all entry point for `/api/*` and `/uploads/*` |
| `vercel.json` | Vercel build, `maxDuration: 60`, API/upload rewrites, and SPA routing configuration |
| `src/__tests__/lazymindmap.test.ts` | Core Vitest unit test suite |
| `src/__tests__/authBillingAdmin.test.ts` | Security, encryption, SSRF, anti-abuse, donations-mode 404 guards, admin pagination & MongoDB adapter tests |
| `marketing_assets/` | Offline HTML visual asset/thumbnail studio (`Mindmap_Asset_Maker.html`) + Excel/Playwright batch exporter (`export_assets.py`) |

---

## 4. Verification Commands

Always run both commands after making code changes and confirm both pass before committing:

```sh
npm test        # Runs Vitest suite (src/__tests__/lazymindmap.test.ts)
npm run build   # Runs TypeScript type-check (tsc) and production Vite build
```

---

## 5. Mandatory Git Flow

Every new feature or bug fix **must** follow this exact Git workflow:

1. **Create a new branch from `develop`** for every new feature or bug fix:
   ```sh
   git checkout develop
   git checkout -b feat/<short-description>   # or fix/<short-description>
   ```
2. **Implement & Verify:** Run `npm test && npm run build` and ensure all checks pass cleanly.
3. **Commit on the feature/fix branch:**
   - Stage only source/project files (`AGENTS.md`, `src/`, etc. — `dist/`, `data/`, and `node_modules/` are gitignored).
   - Write a clear Conventional Commit message (`feat: ...` or `fix: ...`).
4. **Merge into `develop`:**
   ```sh
   git checkout develop
   git merge --no-ff feat/<short-description>   # or fast-forward merge
   ```
5. **Merge `develop` into `main`:**
   ```sh
   git checkout main
   git merge develop
   git checkout develop
   ```
6. **Push Flow (only after user confirmation):**
   - **Never** push to a remote automatically.
   - Once the user confirms they want to push, push **all relevant feature/fix branches** along with `develop` and `main`:
     ```sh
     git push -u origin <feature-or-fix-branch> develop main
     ```
   - If multiple feature/fix branches were merged locally before pushing, include all of them in the push command so `origin` stays in sync.

---

## 6. Web Platform & UI Guidelines

- Follow `modern-web-guidance` for accessible `toolbar` (`role="toolbar"`, `focusgroup="toolbar wrap"`, `aria-pressed` only on toggles, `aria-disabled` instead of `disabled`), native `<dialog>` modals (`NativeDialog.tsx`), and live-region status announcements (`<p role="status">`).
- Note: Chrome/Chromium `focusgroup` and CSS Anchor Positioning patterns are progressively enhanced with fallbacks in `src/hooks/useToolbarFocusGroup.ts` and `src/index.css`.

---

## 7. Architecture, Roadmap & Documentation

- **Documentation Index:** [`docs/README.md`](docs/README.md) (plus root [`BRD.md`](BRD.md))
- **Architecture & Capacity:** [`docs/architecture/overview.md`](docs/architecture/overview.md) and [`docs/architecture/storage-and-deployment.md`](docs/architecture/storage-and-deployment.md)
- **ADRs & Roadmap:** [`docs/adr/`](docs/adr/) and [`docs/roadmap/sprints.md`](docs/roadmap/sprints.md)
- **Workflow & Prompts:** [`docs/process/engineering-workflow.md`](docs/process/engineering-workflow.md) and [`docs/prompts/i18n-session-prompt.md`](docs/prompts/i18n-session-prompt.md)
- **Rule:** Every feature or architecture PR must update the relevant doc or ADR status (e.g. `Proposed` → `Accepted`) in the same branch before merging into `develop`.
