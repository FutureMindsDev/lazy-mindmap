# ADR-0005: Lazy Bear Mascot & Deep Teal Brand System

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 8

## Context

LazyMindmap currently uses a vermilion orange accent (`#b03a0a` light / `#ff9a5c` dark in `src/index.css`) and lacks a visual mascot representing its core identity: **a lazy mindmap maker powered by AI so you can lazily ask it with just audio or text**. The product owner requires:
1. Keeping the product name **LazyMindmap** while introducing **Lazy Bear** as the official mascot/logo (generated/refined via **Google Flow** and shipped as crisp flat-vector SVGs, favicons, and PWA icons).
2. Replacing the brand accent color across the entire application and standalone exports with a calm, widely appealing **Deep Teal / Sea-Green** palette that explicitly **avoids orange and violet** (already used by the owner's other apps).

## Decision

Adopt **Deep Teal / Sea-Green** paired with the **Lazy Bear** mascot in Sprint 8, documented in [Brand & Style Guide](../design/brand-style-guide.md):

1. **Lazy Bear Mascot & Audio/Text AI Identity:**
   - Depict a relaxed, sleepy bear lounging on a curved mind-map branch, lazily conjuring nodes with subtle AI audio-wave and text-sparkle cues.
   - Provide tailored **Google Flow** prompts in [brand-style-guide.md](../design/brand-style-guide.md) so the owner can generate/refine raster or vector concepts and ship clean SVG/PNG/ICO assets (`lazy-bear-mark.svg`, `lazy-bear-lockup.svg`, `lazy-bear-empty.svg`, `lazy-bear-loading.svg`, `lazy-bear-404.svg`, `favicon.svg`/`.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `site.webmanifest`).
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
