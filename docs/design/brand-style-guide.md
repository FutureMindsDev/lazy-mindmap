# LazyMindmap Brand & Style Guide ("Lazy Bear · Deep Teal")

> **Status:** Implemented in **Sprint 8** ([ADR-0005](../adr/0005-brand-deep-teal-color-system.md) `Accepted`). `src/index.css`, `src/utils/themes.ts`, `src/utils/exporters.ts`, `public/`, `src/assets/lazy-bear-*.webp`, and `AGENTS.md §2.7` now reflect the active Lazy Bear & Deep Teal brand system.

---

## 1. Brand Positioning & Mascot ("Lazy Bear")

- **Product Name:** **LazyMindmap**
- **Core Idea:** **A lazy mindmap maker powered by AI so you can lazily ask it with just audio or text.**
- **Audience:** Universal, calm productivity — students, researchers, software engineers, writers, and visual thinkers.
- **Mascot Concept ("Lazy Bear"):** A cozy, relaxed, sleepy bear lounging effortlessly on a curved mind-map branch, gently conjuring clean connected nodes via subtle AI audio-wave and text-sparkle cues.
- **Visual Style:**
  - Rounded, friendly, flat vector shapes with clean geometric silhouettes.
  - Minimal internal line detail so the mark remains legible down to **`16×16` px** favicon size.
  - **Mascot Palette:**
    - Cocoa-brown fur: `#8B6B4F` (subtle shadow `#72563E`)
    - Cream muzzle & belly accent: `#F3E9DC`
    - Deep Teal beanie/scarf, branch nodes & AI audio/text cues: `#0F766E` (light) / `#2DD4BF` (dark)
    - **No orange or violet** anywhere in the mascot, props, or backgrounds.

### 1.1 Google Flow Source Assets (4 Generated PNGs Only)
LazyMindmap requires **exactly 4 Google Flow source PNGs** in `src/assets/`. **Never** draw or invent replacement SVGs from scratch — derive, downscale, and optimize every web/favicon/PWA asset directly from these 4 files (and remove the raw unoptimized `1024×1024` `.png` copies once optimized outputs are verified so Vite never bundles multi-MB PNGs):

1. **`src/assets/favicon.png` (App & PWA Icon Source):**
   > *"Minimalist flat vector mascot icon of a cute relaxed sleepy brown bear lounging lazily on a curved mind-map branch with two simple connected node dots, wearing a cozy deep teal beanie (#0F766E), cocoa-brown fur (#8B6B4F), cream muzzle (#F3E9DC), tiny deep teal soundwave and text-sparkle cue floating gently above, rounded friendly geometric shapes, bold clean silhouette, legible at 16px favicon size, centered on solid warm off-white background (#FBFAF6), no text, no gradients, no orange or purple."*

2. **`src/assets/lazy-bear-mark.png` (Navbar Mark, Lockup & Animated Loading Reuse):**
   > *"Minimalist flat vector mascot mark of a cute relaxed sleepy brown bear lounging lazily on a curved mind-map branch with two simple connected node dots, wearing a cozy deep teal beanie (#0F766E), cocoa-brown fur (#8B6B4F), cream muzzle (#F3E9DC), tiny deep teal soundwave and text-sparkle cue floating gently above, transparent background, clean silhouette crisp at 24px, no text, no gradients, no orange or purple."*

3. **`src/assets/lazy-bear-empty.png` (Empty Canvas / AI Welcome — "Ask lazily with audio or text"):**
   > *"Clean flat vector spot illustration on transparent or warm off-white (#FBFAF6) background of a cozy sleepy brown bear (#8B6B4F, cream muzzle #F3E9DC) lounging back in a deep teal scarf (#0F766E) beside a minimal mind-map tree, gently speaking into a soft teal microphone wave and a simple chat bubble to sprout tidy connected nodes, calm editorial drafting-studio aesthetic, minimal geometric shapes, no text, no gradients, no orange or purple."*

4. **`src/assets/lazy-bear-404.png` (Missing Map / Empty Search / 404):**
   > *"Minimalist flat vector spot illustration of a sleepy brown bear (#8B6B4F, #F3E9DC) wearing a deep teal beanie (#0F766E) peeking curiously at a single detached mind-map branch with one floating node, clean geometric shapes, transparent or solid #FBFAF6 background, no text, no orange or purple."*

### 1.2 Source-to-Deliverable Mapping (Sprint 8)

| Google Flow Source (`src/assets/`) | Derived Production Deliverables | Where Used |
| :--- | :--- | :--- |
| **`favicon.png`** (`1024×1024` RGB) | `public/favicon.ico` (`16×16` + `32×32`), `public/favicon-32x32.png`, `public/apple-touch-icon.png` (`180×180`), `public/icon-192.png`, `public/icon-512.png`, `public/site.webmanifest` | Browser tabs, bookmarks, iOS/Android home screen & PWA manifest (`index.html`) |
| **`lazy-bear-mark.png`** (`1024×1024` RGBA) | `src/assets/lazy-bear-mark.webp` (`128×128`) | Reused for **3 places**: (1) Top navbar mark (`24–28px` in `TopToolbar.tsx`), (2) `<LazyBearLockup />` React component (`lazy-bear-mark.webp` + `LazyMindmap` in `Instrument Serif`), (3) AI thinking/loading state with subtle CSS breathing/pulse (`prefers-reduced-motion` safe) |
| **`lazy-bear-empty.png`** (`1024×1024` RGBA) | `src/assets/lazy-bear-empty.webp` (`<= 512px`, `<= 80 KB`) | Empty canvas / AI welcome state (*"Just speak or type — let AI map it"*) |
| **`lazy-bear-404.png`** (`1024×1024` RGBA) | `src/assets/lazy-bear-404.webp` (`<= 512px`, `<= 80 KB`) | Missing map / empty search / 404 state |

---

## 2. Color System & Tokens

### 2.1 Banned Brand Hues
- **Never use Orange (~15°–40° hue)** or **Violet/Purple (~260°–300° hue)** as brand, primary CTA, active tab, or default root-node theme colors (reserved by the owner's sibling applications).
- *(Warm amber `--warn` is strictly limited to semantic warning alerts and never used decoratively.)*

### 2.2 Brand Accent Tokens (Deep Teal / Sea-Green)

| Token | Light Mode | Dark Mode | Role |
| :--- | :--- | :--- | :--- |
| `--accent-color` | `#0F766E` | `#2DD4BF` | Primary CTA, active tab indicator, focus ring, selection outline |
| `--accent-hover` | `#115E59` | `#5EEAD4` | Hover/pressed state for primary buttons and active pills |
| `--accent-soft` | `#D5EFEA` | `rgba(45, 212, 191, 0.14)` | Soft highlight chips, selected search badge, tinted callouts |
| `--on-accent` | `#FFFFFF` | `#042F2E` | Text/icons placed directly inside solid `--accent-color` fills |

### 2.3 Surfaces & Drafting-Studio Neutrals *(Preserved)*

| Token | Light Mode | Dark Mode | Role |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F2EFE8` | `#0D0E10` | Infinite canvas drafting-paper / obsidian background |
| `--bg-surface` | `#FBFAF6` | `#16171A` | Solid drawers, modals, popovers, node default cards |
| `--bg-elevated` | `#EEEBE3` | `#1E2024` | Secondary panels, hover pills, inset cards |
| `--bg-raised` | `#FFFFFF` | `#222428` | Floating cards, primary inputs |
| `--text-primary` | `#1B1A17` | `#ECE8DF` | Primary headings, labels, body copy |
| `--text-muted` | `#5D5A52` | `#A19D93` | Secondary hints, timestamps, breadcrumbs |
| `--border-color` | `#DCD7CB` | `#2C2E33` | Subtle 1px structural dividers |

### 2.4 Semantic Status Tokens

| Token | Light Mode | Dark Mode | Role |
| :--- | :--- | :--- | :--- |
| `--success` | `#15803D` | `#4ADE80` | Saved state, approved requests, valid keys |
| `--warn` | `#A16207` | `#FACC15` | Quota warnings, unsaved notices, pending verification |
| `--danger` | `#B91C1C` | `#F87171` | Destructive actions, save errors, limit-exceeded alerts |
| `--info` | `#1D4ED8` | `#60A5FA` | Informational callouts, trial hints |

---

## 3. WCAG 2.1 AA Contrast Matrix (`>= 4.5:1` for Text)

| Foreground / Background Pair | Light Ratio | Dark Ratio | WCAG AA Status |
| :--- | :--- | :--- | :--- |
| `--on-accent` on `--accent-color` (`#FFFFFF` / `#0F766E`, `#042F2E` / `#2DD4BF`) | **5.47 : 1** | **7.77 : 1** | Pass AA & AAA (Dark) |
| `--accent-color` on `--bg-surface` (`#0F766E` / `#FBFAF6`, `#2DD4BF` / `#16171A`) | **5.24 : 1** | **9.63 : 1** | Pass AA / AAA |
| `--accent-color` on `--bg-canvas` (`#0F766E` / `#F2EFE8`, `#2DD4BF` / `#0D0E10`) | **4.77 : 1** | **10.37 : 1** | Pass AA / AAA |
| `--accent-color` on `--accent-soft` (`#0F766E` / `#D5EFEA`) | **4.53 : 1** | — | Pass AA |
| `--accent-hover` on `#FFFFFF` / `--bg-surface` | **7.58 : 1** | **12.12 : 1** | Pass AAA |
| `--text-primary` on `--bg-surface` | **16.66 : 1** | **14.66 : 1** | Pass AAA |
| `--danger` on `--bg-surface` | **6.19 : 1** | **6.48 : 1** | Pass AA |
| `--success` on `--bg-surface` | **4.80 : 1** | **10.29 : 1** | Pass AA |
| `--info` on `--bg-surface` | **6.42 : 1** | **7.05 : 1** | Pass AA |
| `--warn` on `--bg-surface` | **4.71 : 1** | **11.70 : 1** | Pass AA |

---

## 4. Typography, Spacing, Radius, Motion & Glass Rules

- **Typography Roles (`index.html`, `src/index.css`):**
  - `--font-ui`: `"Instrument Sans"` — UI controls, menus, drawers, modals (with `Noto Sans Myanmar / Thai / JP / SC` `unicode-range` fallbacks added in Sprint 6).
  - `--font-display`: `"Instrument Serif"` — Brand wordmark, modal headers, drawer titles, support headings.
  - `--font-mono`: `"JetBrains Mono"` — Keycaps, zoom/quota metrics, search index (`3 / 12`), status pills, table headers.
  - `--font-node`: `Inter` system stack — Preserved for canvas node parity with standalone exports (`src/utils/exporters.ts`).
- **Spacing & Tap Targets:** 4 px base grid (`4, 8, 12, 16, 24, 32`); interactive buttons/controls on touch viewports must be **`>= 44×44` px**; selects/chevron buttons retain `>= 30px` right padding (`AGENTS.md §2.5`).
- **Radius Scale:** `--r-xs: 4px`, `--r-sm: 6px`, `--r-md: 8px`, `--r-lg: 12px`, `--r-pill: 999px`.
- **Motion:** `--ease-spring: cubic-bezier(0.22, 1, 0.36, 1)`; durations `120ms` / `200ms` / `320ms`. Always specify explicit CSS transition properties (**never** `transition: all`). Respect `prefers-reduced-motion: reduce`.
- **Frosted Glass Discipline (`AGENTS.md §2.7`):** Translucent `backdrop-filter` (`--hud-bg`, `--ctx-bg`) is **strictly limited to floating HUD chrome** (`.mf-topbar`, `.mf-bottom-hud`, `.mf-context-toolbar`, `.mf-crosslink-mode-banner`). Drawers, popovers, and dialogs always use solid `--bg-surface` / `--bg-raised`.

---

## 5. Do / Don't Checklist

| Do | Don't |
| :--- | :--- |
| Use `--accent-color` (`#0F766E` / `#2DD4BF`) for primary buttons, focus rings, and active tabs. | Introduce orange (`#b03a0a`, `#ff9a5c`) or violet (`#7c3aed`) anywhere in new brand chrome or default themes. |
| Keep the Lazy Bear mascot flat, rounded, and crisp down to `16px` favicon size. | Add photorealistic fur textures, drop-shadow clutter, or tiny facial details that blur at `16px`. |
| Highlight LazyMindmap's core promise (*ask AI lazily with audio or text*) in empty/AI intro states. | Crowd the top navbar with extra buttons or text taglines (`AGENTS.md §2.1`). |
| Keep drawers and modals solid `--bg-surface` for readable Markdown/tables. | Apply `backdrop-filter: blur()` to full-height drawers, modals, or node cards. |
| Use `light-dark()` / CSS custom properties for theme parity. | Hardcode hex colors in components or re-introduce `:root:has(> head > meta[name="color-scheme"])` hacks. |
