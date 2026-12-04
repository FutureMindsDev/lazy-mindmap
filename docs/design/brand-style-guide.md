# LazyMindmap Brand & Style Guide (Deep Teal)

> **Status:** Target specification for **Sprint 8** ([ADR-0005](../adr/0005-brand-deep-teal-color-system.md)). Until Sprint 8 code lands, `src/index.css` and `AGENTS.md §2.7` continue using the legacy vermilion tokens.

---

## 1. Brand Positioning

- **Product Name:** **LazyMindmap**
- **Audience:** Universal, calm productivity — students, researchers, software engineers, writers, and visual thinkers.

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
| `--success` | `#15803D` | `#4ADE80` | Saved state, approved payments, valid keys |
| `--warn` | `#A16207` | `#FACC15` | Quota warnings, unsaved notices, pending verification |
| `--danger` | `#B91C1C` | `#F87171` | Destructive actions, save errors, rejected receipts |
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
  - `--font-display`: `"Instrument Serif"` — Brand wordmark, modal headers, drawer titles, pricing figures.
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
| Keep drawers and modals solid `--bg-surface` for readable Markdown/tables. | Apply `backdrop-filter: blur()` to full-height drawers, modals, or node cards. |
| Use `light-dark()` / CSS custom properties for theme parity. | Hardcode hex colors in components or re-introduce `:root:has(> head > meta[name="color-scheme"])` hacks. |
