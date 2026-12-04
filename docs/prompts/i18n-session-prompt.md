# i18n Implementation Session Prompt (Sprint 6)

Copy and paste the prompt below into a **new session** once Sprints 1–5 UI strings have stabilized.

---

```markdown
Implement full multi-language internationalization (i18n) for LazyMindmap (Sprint 6).

First, read these project docs carefully:
1. `AGENTS.md` (especially UI preferences, verification commands, and mandatory Git flow)
2. `docs/adr/0006-i18n-strategy.md`
3. `docs/design/brand-style-guide.md`

Follow the mandatory Git flow:
- Create branch `feat/i18n` from `develop`.

Requirements:
1. Supported locales:
   - `en` (English — canonical source)
   - `my` (Burmese / မြန်မာ)
   - `th` (Thai / ไทย)
   - `ja` (Japanese / 日本語)
   - `zh-Hans` (Simplified Chinese / 简体中文)

2. Architecture (`src/i18n/`):
   - Create `src/i18n/locales/{en,my,th,ja,zh-Hans}.json`.
   - Implement a lightweight typed `t(key, params?)` helper and React context/hook (`useI18n()`) with no heavy external i18n runtime.
   - Support parameter interpolation (`{count}`, `{name}`, etc.) and pluralization via native `Intl.PluralRules`.
   - Lazy-load non-English locale JSON catalogs via dynamic `import()` so initial bundle stays small.
   - Detect initial locale from `localStorage.getItem("lm_locale")`, falling back to `navigator.language` matching (`en`, `my`, `th`, `ja`, `zh`/`zh-CN`/`zh-Hans`), then `en`.
   - Persist selection in `localStorage` (`lm_locale`) and update `document.documentElement.lang` on every switch.

3. UI & String Extraction:
   - Extract all user-facing UI strings across `src/App.tsx`, `src/components/*.tsx`, and `src/utils/exporters.ts` (UI/dialog/export labels).
   - Map user-facing backend error codes/messages from `server/api.mjs` cleanly to localized UI messages where applicable.
   - Add `<LanguageSwitcher>` inside the Top-Right Hamburger Menu (`Theme` or `Tools` section), respecting LazyMindmap's chevron spacing (`AGENTS.md §2.5`) and design tokens.
   - Load `Noto Sans Myanmar`, `Noto Sans Thai`, `Noto Sans JP`, and `Noto Sans SC` with `unicode-range` fallback so Burmese/Thai vowel/tone marks and CJK characters render cleanly without clipping (`line-height` audit on buttons, badges, and pills).

4. Strict Exclusions:
   - NEVER translate user-authored mind map node text, Markdown, KaTeX formulas, or code blocks.
   - NEVER translate physical keyboard shortcut keycaps (`Tab`, `Enter`, `Shift+Tab`, `Ctrl+Z`, `Esc`, etc.).

5. Tests, Docs & Verification:
   - Add Vitest unit tests verifying that `my.json`, `th.json`, `ja.json`, and `zh-Hans.json` contain the exact same key set as `en.json` (no missing or extra keys, no empty strings) and testing `t()` interpolation + `Intl.PluralRules` fallback behavior.
   - Update `docs/adr/0006-i18n-strategy.md` status from `Proposed` to `Accepted` and update `docs/roadmap/sprints.md` Sprint 6 status.
   - Run `npm test && npm run build` and ensure both pass cleanly.
   - Commit on `feat/i18n`, merge `--no-ff` into `develop`, merge `develop` into `main`, return to `develop`.
   - Do NOT push to remote; ask me for confirmation first.
```
