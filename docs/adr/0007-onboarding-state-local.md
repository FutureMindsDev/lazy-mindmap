# ADR-0007: Low-Resource Local Onboarding State for First-Time Guests

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 5

## Context

First-time users — especially guests who start mind mapping immediately without signing in — often miss LazyMindmap's fastest keyboard workflows (`Tab` for child, `Enter` for sibling, `Shift+Tab` for parent, `I` for inline edit, `A` for notes drawer, `Ctrl+F` for search, `Ctrl+/` for shortcuts). However, tracking onboarding progress must not add backend database writes, extra IndexedDB object stores, or blocking network requests on cold start.

## Decision

Track onboarding and coach-mark completion using a **single compact `localStorage` entry**:

- **Storage Key:** `lm_onboarding`
- **Schema:**
  ```json
  { "v": 1, "seen": 0, "ts": 1796360000 }
  ```
  - `v`: integer schema version (`1`).
  - `seen`: compact integer bitmask representing completed/dismissed onboarding milestones (e.g., bit `0` = welcome/shortcuts tour seen, bit `1` = first node created, bit `2` = search tip seen, bit `3` = AI assistant tip seen).
  - `ts`: Unix epoch seconds of last update.
- **Zero Extra Infrastructure:**
  - **No server calls** and **no IndexedDB schema bump** for guests.
  - If a guest later signs in, existing `lm_onboarding` flags are merged lazily into their user profile only during an already-scheduled profile sync (no dedicated onboarding API endpoint).
- **UX Rules:**
  - Trigger lightweight, non-blocking keyboard-shortcut coach marks once on a first-time guest's initial canvas visit (`(seen & 1) === 0`).
  - Provide immediate **Skip** / **Got it** controls that set the bitmask and never nag again.
  - Allow users to replay the tour anytime from Hamburger → **Tools & Help** → **Shortcuts** (`Ctrl+/`).

## Consequences

### Positive
- Sub-millisecond synchronous read (< 50 bytes in `localStorage`), zero backend cost, zero cold-start latency.
- Simple bitmask structure scales cleanly up to 31 independent hints without proliferating `localStorage` keys.

### Negative / Trade-offs
- Clearing browser site data or opening an incognito window replays the guest coach mark once (mitigated by one-click **Skip**).

## Alternatives Considered

- **Storing onboarding flags in MongoDB for anonymous sessions:** Rejected because it requires issuing anonymous session IDs and wastes M0 ops/sec on transient guests.
- **Separate IndexedDB store:** Rejected as overkill for ~40 bytes of state and forces async read flicker before initial paint.
