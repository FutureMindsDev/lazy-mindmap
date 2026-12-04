# Engineering Workflow & Delivery Standards

This document defines the team and AI-agent engineering process for **LazyMindmap**, aligning with the mandatory rules in [AGENTS.md](../../AGENTS.md).

---

## 1. Git Branching & Merge Flow

All code and documentation changes follow a strict `feature/fix → develop → main` promotion model:

```mermaid
flowchart LR
  D1["develop"] -->|branch| F["feat/... or fix/... or docs/..."]
  F -->|verify & commit| M1["merge --no-ff into develop"]
  M1 --> D2["develop"]
  D2 -->|release merge| M2["main"]
  M2 -->|return to| D3["develop"]
```

1. **Branch from `develop`:**
   ```sh
   git checkout develop
   git checkout -b feat/<short-description>   # or fix/<short-description>, docs/<short-description>
   ```
2. **Implement & Verify locally** on the feature/fix branch.
3. **Commit** using Conventional Commits (never stage `dist/`, `data/`, `*.env`, or `node_modules/`).
4. **Merge back to `develop`:**
   ```sh
   git checkout develop
   git merge --no-ff <branch-name>
   ```
5. **Promote `develop` to `main`:**
   ```sh
   git checkout main
   git merge develop
   git checkout develop
   ```
6. **Remote Push Gate:** **Never** push automatically. Wait for explicit user confirmation, then push all merged feature/fix/docs branches alongside `develop` and `main` so `origin` stays synchronized:
   ```sh
   git push -u origin <branch-name> develop main
   ```

---

## 2. Conventional Commits

Format: `<type>(optional-scope): <imperative summary>`

| Type | When to Use |
| :--- | :--- |
| `feat` | New user-facing capability or endpoint |
| `fix` | Bug fix, security patch, or regression repair |
| `docs` | Documentation, ADRs, roadmap, style guide, `AGENTS.md` |
| `refactor` | Structural cleanup without behavior change |
| `test` | Adding or updating Vitest unit/integration tests |
| `chore` | Build scripts, dependency bumps, config hygiene |
| `style` | CSS/token updates without functional logic changes |

---

## 3. Sprint Cadence (2-Week Cycles)

- **Sprint Planning (Day 1):** Confirm sprint goal, refine stories from [Sprint Roadmap](../roadmap/sprints.md), verify prerequisites and ADR status (`Proposed` → `Accepted` upon approval).
- **Execution & Mid-Sprint Check (Days 2–9):** Small vertical slices, continuous Vitest & Vite build checks, updating relevant ADRs as edge cases emerge.
- **Sprint Review & QA (Day 10):** Verify all acceptance criteria on desktop, tablet, and mobile viewports; audit accessibility and bundle size.
- **Retrospective & Release Merge (Day 10):** Promote `develop` → `main`, tag release if applicable, and queue the next sprint.

---

## 4. Definition of Ready (DoR)

A story or task is ready for execution when:
- Acceptance criteria are concrete and testable.
- Affected files/modules and linked ADRs are identified.
- Required design tokens, copy, or API contracts are specified (no open UX ambiguity).
- External quota, security, and SSRF/auth implications are reviewed.

---

## 5. Definition of Done (DoD)

A task is complete only when **all** items pass:
- [ ] All acceptance criteria implemented cleanly without duplicated logic.
- [ ] Existing and new unit tests pass (`npm test`).
- [ ] TypeScript type-check and production bundle succeed (`npm run build`).
- [ ] Relevant documentation and ADRs updated in the same branch (`Proposed` → `Accepted` when implemented).
- [ ] **Accessibility checked:** keyboard navigation, ARIA roles/states (`modern-web-guidance`), focus management, and WCAG AA contrast (`>= 4.5:1` for text).
- [ ] **Mobile / Tablet checked:** touch/pointer ergonomics, `>= 44px` tap targets, and responsive overflow behavior verified (especially Sprint 2+).
- [ ] No secrets, `.env` files, or generated artifacts committed.

---

## 6. ADR Lifecycle

Architecture Decision Records in [docs/adr/](../adr/) follow this state machine:

```mermaid
stateDiagram-v2
  [*] --> Proposed: Drafted in planning or RFC
  Proposed --> Accepted: Approved & implementation landed
  Proposed --> Rejected: Alternative chosen before work starts
  Accepted --> Superseded: Replaced by a newer ADR
```

- Always reference the superseding ADR in both documents when deprecating a decision.
- Retroactive ADRs (such as `ADR-0002`) document existing production choices for institutional clarity.

---

## 7. Release Checklist

1. Ensure `git status` is clean and all sprint branches are merged to `develop`.
2. Run full verification:
   ```sh
   npm test && npm run build
   ```
3. Confirm `.env.example` reflects any newly introduced environment variables.
4. Confirm Vercel / MongoDB Atlas environment variables and indexes are aligned with `server/api.mjs` and `server/mongoDb.mjs`.
5. Merge `develop` → `main` and return to `develop`.
6. Obtain explicit user approval before running `git push`.
