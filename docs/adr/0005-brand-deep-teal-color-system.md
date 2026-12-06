# ADR-0005: Lazy Bear Mascot & Deep Teal Brand System

- **Status:** Accepted
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 8

## Context

LazyMindmap currently uses a vermilion orange accent (`#b03a0a` light / `#ff9a5c` dark in `src/index.css`) and lacks a visual mascot representing its core identity: **a lazy mindmap maker powered by AI so you can lazily ask it with just audio or text**. The product owner requires:
1. Keeping the product name **LazyMindmap** while introducing **Lazy Bear** as the official mascot/logo, derived directly from the 4 user-generated **Google Flow** PNGs in `src/assets/` (`favicon.png`, `lazy-bear-mark.png`, `lazy-bear-empty.png`, `lazy-bear-404.png`).
2. Replacing the brand accent color across the entire application and standalone exports with a calm, widely appealing **Deep Teal / Sea-Green** palette that explicitly **avoids orange and violet** (already used by the owner's other apps).

## Decision

Adopt **Deep Teal / Sea-Green** paired with the **Lazy Bear** mascot in Sprint 8, documented in [Brand & Style Guide](../design/brand-style-guide.md):

1. **Lazy Bear Mascot (4 Google Flow PNGs → Optimized WebP/PWA Pipeline) & Audio/Text AI Identity:**
   - Depict a relaxed, sleepy bear lounging on a curved mind-map branch, lazily conjuring nodes with subtle AI audio-wave and text-sparkle cues.
   - **Strict Source Rule:** Derive every production asset directly from the **4 user-generated Google Flow PNGs** in `src/assets/` (`favicon.png`, `lazy-bear-mark.png`, `lazy-bear-empty.png`, `lazy-bear-404.png`) — **never** hand-draw replacement SVGs from scratch.
   - Downscale & optimize via script (`sips` / `sharp` / `Pillow`): `favicon.png` → `public/favicon.ico` (`16×16`+`32×32`), `public/favicon-32x32.png`, `public/apple-touch-icon.png` (`180×180`), `public/icon-192.png`, `public/icon-512.png`, `public/site.webmanifest`; `lazy-bear-mark.png` → `lazy-bear-mark.webp` (`128×128`, reused in `TopToolbar.tsx`, `<LazyBearLockup />` with `Instrument Serif`, and CSS-pulsed AI loading state); `lazy-bear-empty.png` → `lazy-bear-empty.webp` (`<= 512px`, `<= 80 KB`); `lazy-bear-404.png` → `lazy-bear-404.webp` (`<= 512px`, `<= 80 KB`), removing raw 1024px PNGs once verified.
   - Pair the mascot in the AI drawer/empty states with genuine audio (voice/mic) + text AI prompt support.
2. **Accent Token Replacement:**
   - **Light Mode:** `--accent-color: #0F766E`, hover `#115E59`, soft `#D5EFEA`, `--on-accent: #FFFFFF`.
   - **Dark Mode:** `--accent-color: #2DD4BF`, hover `#5EEAD4`, soft `rgba(45, 212, 191, 0.14)`, `--on-accent: #042F2E`.
3. **Surface & Typography Continuity:** Retain the Tactile Cartography / Drafting-Studio warm paper light surfaces (`#f2efe8` / `#fbfaf6`) and obsidian dark surfaces (`#0d0e10` / `#16171a`), as well as `Instrument Sans`, `Instrument Serif`, `JetBrains Mono`, and `Inter`.
4. **Banned Hues Policy:** Orange (~15°–40°) and violet (~260°–300°) are prohibited as brand/accent or default theme root colors. Default `MIND_THEMES` entries and `exporters.ts` standalone HTML/SVG exports will be audited and updated in Sprint 8 so no orange/violet brand defaults remain.

## Consequences

### Positive
- Gives LazyMindmap an unmistakable, approachable mascot embodying effortless audio/text AI mind mapping.
- Distinguishes LazyMindmap clearly from the owner's orange/violet sibling apps while maintaining WCAG AA contrast (`>= 4.5:1`).

### Negative / Trade-offs
- Requires updating CSS tokens in `src/index.css`, theme presets in `src/utils/themes.ts`, export templates in `src/utils/exporters.ts`, `index.html`, `TopToolbar.tsx`, and `AGENTS.md §2.7` simultaneously when Sprint 8 ships.

## Alternatives Considered

- **Abstract geometric node mark without a mascot:** Rejected because Lazy Bear reinforces the memorable "lazy AI audio-or-text mindmap maker" identity.
- **Classic Blue (`#1D4ED8`):** Rejected as too generic and visually indistinguishable from informational status badges (`--info`).
- **Forest Green + Honey-Brown:** Rejected because honey-amber leans too close to banned orange hues.
