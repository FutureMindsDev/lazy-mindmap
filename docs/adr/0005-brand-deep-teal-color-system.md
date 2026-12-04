# ADR-0005: Deep Teal Brand Color System

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 8

## Context

LazyMindmap currently uses a vermilion orange accent (`#b03a0a` light / `#ff9a5c` dark in `src/index.css`). The product owner requires replacing the brand accent color across the application and standalone exports with a calm, widely appealing palette that explicitly **avoids orange and violet** (already used by the owner's other apps). Functional, mobile, AI, storage, and commercial readiness sprints take priority first, scheduling this aesthetic refresh for Sprint 8.

## Decision

Adopt **Deep Teal / Sea-Green** as LazyMindmap's primary brand accent, documented in [Brand & Style Guide](../design/brand-style-guide.md):

1. **Accent Token Replacement:**
   - **Light Mode:** `--accent-color: #0F766E`, hover `#115E59`, soft `#D5EFEA`, `--on-accent: #FFFFFF`.
   - **Dark Mode:** `--accent-color: #2DD4BF`, hover `#5EEAD4`, soft `rgba(45, 212, 191, 0.14)`, `--on-accent: #042F2E`.
2. **Surface & Typography Continuity:** Retain the Tactile Cartography / Drafting-Studio warm paper light surfaces (`#f2efe8` / `#fbfaf6`) and obsidian dark surfaces (`#0d0e10` / `#16171a`), as well as `Instrument Sans`, `Instrument Serif`, `JetBrains Mono`, and `Inter`.
3. **Banned Hues Policy:** Orange (~15°–40°) and violet (~260°–300°) are prohibited as brand/accent or default theme root colors. Default `MIND_THEMES` entries and `exporters.ts` standalone HTML/SVG exports will be audited and updated in Sprint 8 so no orange/violet brand defaults remain.

## Consequences

### Positive
- Distinguishes LazyMindmap clearly from the owner's orange/violet sibling apps while appealing broadly to students, engineers, and general knowledge workers.
- `#0F766E` on `#FFFFFF`/`#FBFAF6` and `#042F2E` on `#2DD4BF` exceed WCAG AA contrast (`>= 4.5:1`).

### Negative / Trade-offs
- Requires updating CSS tokens in `src/index.css`, theme presets in `src/utils/themes.ts`, export templates in `src/utils/exporters.ts`, and `AGENTS.md §2.7` simultaneously when Sprint 8 ships.

## Alternatives Considered

- **Classic Blue (`#1D4ED8`):** Rejected as too generic and visually indistinguishable from informational status badges (`--info`).
- **Forest Green + Honey-Brown:** Rejected because honey-amber leans too close to banned orange hues.
