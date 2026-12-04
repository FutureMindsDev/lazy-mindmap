# ADR-0001: Record Architecture Decisions in `docs/adr/`

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

LazyMindmap has grown into a multi-tier application spanning a rich React canvas, local-first IndexedDB persistence, a Node/Vercel serverless backend, Firebase Auth, MongoDB Atlas, multi-provider AI orchestration, and KBZPay billing. Without lightweight written records of major technical decisions, future contributors and AI sessions risk re-litigating settled constraints or overlooking critical security and UX trade-offs.

## Decision

We will record significant architectural, security, input-model, storage, and localization decisions as numbered Markdown **Architecture Decision Records (ADRs)** under `docs/adr/`, formatted per [ADR-0000](./0000-template.md) (Title, Status, Date, Context, Decision, Consequences, Alternatives).

- New feature proposals start as **Proposed** and transition to **Accepted** in the same PR that lands their implementation.
- Historical production choices may be documented retroactively as **Accepted**.
- Replaced decisions remain immutable except for updating their status header to **Superseded by ADR-XXXX**.

## Consequences

### Positive
- Preserves rationale and constraints across sessions and contributors.
- Prevents accidental regressions (e.g., leaking plaintext BYOK keys or reintroducing mouse-only listeners).

### Negative / Trade-offs
- Adds small documentation overhead (~5–10 minutes) per architectural change.

## Alternatives Considered

- **Wiki / Notion pages outside Git:** Rejected because external docs drift out of sync with branches and are invisible to repository tooling and coding agents.
- **Inline comments / commit messages only:** Rejected because design trade-offs are scattered and hard to discover before editing code.
