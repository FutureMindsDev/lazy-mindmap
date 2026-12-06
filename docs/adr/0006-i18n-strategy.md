# ADR-0006: Client-Side Internationalization (i18n) Strategy

- **Status:** Accepted
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 6 *(Dedicated Session)*

## Context

LazyMindmap currently hardcodes all UI labels, tooltips, dialogs, AI drawer prompts, and error strings in English across `src/App.tsx`, `src/components/*.tsx`, `src/utils/exporters.ts`, and user-facing `server/api.mjs` error responses. Target users require first-class support for **English (`en`)**, **Burmese (`my`)**, **Thai (`th`)**, **Japanese (`ja`)**, and **Simplified Chinese (`zh-Hans`)**.

## Decision

Implement a lightweight, zero-bloat in-house i18n layer tailored to Vite + React 19:

1. **Supported Locales:** `en` (canonical source), `my` (မြန်မာ), `th` (ไทย), `ja` (日本語), `zh-Hans` (简体中文).
2. **Lazy-Loaded JSON Catalogs:** Store flat/namespaced message catalogs in `src/i18n/locales/{en,my,th,ja,zh-Hans}.json`. English (`en`) is bundled or preloaded immediately; non-English locales load asynchronously via Vite dynamic `import()` so initial JS payload stays lean.
3. **Translation API & Plurals:** Provide a typed `t(key, params?)` hook/helper supporting interpolation (`{count}`, `{name}`) and plural resolution via native browser **`Intl.PluralRules`** (avoiding heavy runtime i18n dependencies).
4. **Locale Detection & Persistence:**
   - Check `localStorage.getItem("lm_locale")`, falling back to `navigator.language` matching, then `en`.
   - Sync `<html lang="...">` on locale switch so screen readers, spellcheck, and font shaping select the right script.
   - Expose `<LanguageSwitcher>` inside the Top-Right Hamburger Menu (`Theme` / `Tools` tabs).
5. **Script Typography:** Load `Noto Sans Myanmar`, `Noto Sans Thai`, `Noto Sans JP`, and `Noto Sans SC` with `unicode-range` subsetting (or Google Fonts / self-hosted subsets) so Burmese/Thai diacritics and CJK glyphs render cleanly without breaking `Instrument Sans` Latin metrics.
6. **Boundary Rules:**
   - **Never** translate user-authored mind map node content, Markdown/LaTeX formulas, or physical keyboard shortcut keycaps (`Tab`, `Ctrl+Z`, `Esc`).
   - Add automated Vitest parity tests guaranteeing every locale file has exact key coverage matching `en.json`.

## Consequences

### Positive
- Minimal bundle footprint (~0 KB third-party runtime, lazy locale chunks).
- Strict TypeScript key safety and automated CI checks against missing translations.

### Negative / Trade-offs
- Requires extracting strings across ~12 React components plus server error code mapping (`errorCode` -> localized message).
- Complex Burmese/Thai line-height metrics require CSS line-height verification in buttons and pills so tall vowel/tone marks are never clipped.

## Alternatives Considered

- **`i18next` + `react-i18next`:** Rejected as unnecessary dependency weight (~15–20 KB gzipped) when LazyMindmap only needs key lookup, interpolation, and `Intl.PluralRules`.
- **Compile-time macro frameworks (Lingui / Paraglide):** Rejected to keep JSON catalogs trivially editable and inspectable by translators and AI agents.
