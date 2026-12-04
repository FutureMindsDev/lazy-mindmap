# ADR-0004: Multi-Provider LLM Registry & Live Model Discovery

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 3

## Context

Currently, `src/utils/llmMindMapAgent.ts` (lines 42–83) maintains a hardcoded `LLM_PROVIDER_META` dictionary with stale static model lists (such as `gpt-4o-mini`, `claude-3-5-sonnet-latest`, and `llama-3.3-70b-versatile`) and limited provider handling (~L1320–1390). Maintaining model lists in frontend source code causes immediate staleness whenever providers release or deprecate models, and forces users onto manual text overrides.

## Decision

Replace static frontend model lists with a **unified provider registry** and **live server-side model discovery**:

1. **Supported Providers (9 total):**
   - `gemini` (Google Gemini)
   - `openai` (OpenAI)
   - `anthropic` (Anthropic)
   - `openrouter` (OpenRouter)
   - `deepseek` (DeepSeek)
   - `groq` (Groq)
   - `mistral` (Mistral AI)
   - `xai` (xAI / Grok)
   - `custom` (Custom OpenAI-compatible endpoint, validated via `validateExternalBaseUrl` SSRF guard in `server/crypto.mjs`)

2. **Live Model Discovery Endpoint (`GET` / `POST /api/llm/models`):**
   - Backend endpoint proxies each provider's native list-models API using the caller's active key source (`byok_vault`, `byok_session` via `X-BYOK-Key`, or `managed` key for entitled users):
     - **OpenAI:** `GET https://api.openai.com/v1/models`
     - **Anthropic:** `GET https://api.anthropic.com/v1/models` (with `x-api-key` and `anthropic-version`)
     - **Gemini:** `GET https://generativelanguage.googleapis.com/v1beta/models`
     - **OpenRouter:** `GET https://openrouter.ai/api/v1/models`
     - **DeepSeek / Groq / Mistral / xAI / Custom:** OpenAI-compatible `GET <baseUrl>/models` (custom `baseUrl` strictly checked by `validateExternalBaseUrl`).
   - Returns normalized `{ id, label, contextWindow?, supportsVision? }[]`, filtering out non-chat/embedding-only models where provider metadata allows.

3. **Client UX & Caching Policy:**
   - **Fetch on screen open:** Every time the AI settings screen/tab is opened, the client triggers a live fetch for the selected provider and renders a **searchable dropdown** of returned models, plus an explicit **Refresh** button.
   - **Memory-only cache:** Fetched model lists are kept only in React/in-memory state for the active session (never persisted in `localStorage`).
   - **Resilient fallback:** If network fetch fails or no key is configured yet (e.g., before entering BYOK), fall back to the last in-memory response or a minimal per-provider default model ID so the UI remains usable, clearly displaying the fallback/error state.
   - Remove stale hardcoded model arrays from `LLM_PROVIDER_META`.

4. **Streaming & Adapter Parity:**
   - Refactor `server/api.mjs` chat proxy into clean provider-family adapters (`gemini`, `anthropic`, `openai-compatible`) parameterized by provider metadata.

## Consequences

### Positive
- Users immediately see newly released models from any major provider without waiting for app deployments.
- Eliminates duplicate provider branching and keeps all BYOK keys and SSRF checks on the server or RAM-only header.

### Negative / Trade-offs
- Opening the AI settings screen adds one lightweight API call (~150–600 ms) to the upstream provider.
- Providers whose `/models` endpoints omit context-window or modality metadata will display model IDs with minimal metadata badges.

## Alternatives Considered

- **Hardcoded model arrays updated via PRs:** Rejected because model releases happen weekly across 9 providers.
- **Browser-direct fetches to provider `/models` endpoints:** Rejected due to CORS restrictions (notably Anthropic) and to enforce centralized SSRF validation on custom base URLs.
