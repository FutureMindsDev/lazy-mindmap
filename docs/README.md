# LazyMindmap Documentation

Welcome to the engineering, architecture, design, and planning documentation for **LazyMindmap**.

> **Root References:**
> - [Business Requirements Document (BRD)](../BRD.md)
> - [Workspace Guide & Rules (AGENTS.md)](../AGENTS.md)

---

## Documentation Index

### Architecture & Infrastructure
- [System Architecture Overview](./architecture/overview.md) — High-level C4 context/container diagrams, key file map, core data flows, and planned architectural changes.
- [Storage, Deployment & Capacity Report](./architecture/storage-and-deployment.md) — Hybrid Atlas M0 + Turso Free capacity math, pure donations hosting rules, Myanmar ISP reachability caveats, and scale triggers.

### Architecture Decision Records (ADRs)
- [ADR Template](./adr/0000-template.md)
- [ADR-0001: Record Architecture Decisions](./adr/0001-record-architecture-decisions.md) *(Accepted)*
- [ADR-0002: MongoDB Atlas as Primary Cloud Store with Router Fallback](./adr/0002-mongodb-atlas-primary-store.md) *(Accepted)*
- [ADR-0003: Unified Pointer Events & Touch Input Architecture](./adr/0003-pointer-events-touch-input.md) *(Proposed — Sprint 1)*
- [ADR-0004: Multi-Provider LLM Registry & Live Model Discovery](./adr/0004-multi-provider-llm-registry-live-models.md) *(Proposed — Sprint 3)*
- [ADR-0005: Lazy Bear Mascot & Deep Teal Brand System](./adr/0005-brand-deep-teal-color-system.md) *(Proposed — Sprint 8)*
- [ADR-0006: Client-Side Internationalization (i18n) Strategy](./adr/0006-i18n-strategy.md) *(Proposed — Sprint 6)*
- [ADR-0007: Low-Resource Local Onboarding State for Guests](./adr/0007-onboarding-state-local.md) *(Proposed — Sprint 5)*
- [ADR-0008: Offload Binary Uploads to Object Storage (Optional Scale Trigger)](./adr/0008-uploads-object-storage.md) *(Proposed — Sprint 7)*
- [ADR-0009: Hosting Platform Strategy (Donations-First Vercel Hobby + Scale Trigger)](./adr/0009-commercial-hosting-platform.md) *(Proposed — Sprint 7)*
- [ADR-0010: Unified Quota Increase Request Dialog, Per-User Image Quota & Compression](./adr/0010-per-user-image-quota.md) *(Proposed — Sprint 3 & 4)*
- [ADR-0011: Hybrid Atlas + Turso Storage Split & Admin-Only 10-Minute Cloud Auto-Save](./adr/0011-hybrid-atlas-turso-storage-and-autosave.md) *(Proposed — Sprint 4)*
- [ADR-0012: 90-Day Inactivity Data Retention, Email Reminders & Automated Cleanup](./adr/0012-inactivity-retention-and-cleanup.md) *(Proposed — Sprint 4, 5, 7)*

### Roadmap, Design & Process
- [Sprint Roadmap](./roadmap/sprints.md) — Multi-sprint delivery plan (Sprints 0–8) with goals, user stories, acceptance criteria, risks, and dependency graph.
- [Sprint Implementation Prompts & Parallelism Guide](./prompts/sprint-prompts.md) — Recommended implementation order, 5-wave parallel safety matrix, and ready-to-paste prompts for Sprints 1–8.
- [Brand & Style Guide](./design/brand-style-guide.md) — Lazy Bear mascot brief, Google Flow prompts, SVG/icon deliverables, Deep Teal tokens, WCAG AA contrast table, typography, and motion rules.
- [Marketing Asset & Thumbnail Studio](../marketing_assets/README.md) — Self-contained HTML canvas studio (`Mindmap_Asset_Maker.html`) and Excel + Playwright batch exporter (`export_assets.py`).
- [Engineering Workflow](./process/engineering-workflow.md) — Git flow, Conventional Commits, Definition of Ready/Done, sprint cadence, ADR lifecycle, and release checklist.
- [i18n Session Prompt](./prompts/i18n-session-prompt.md) — Ready-to-paste prompt for implementing multi-language support (`en`, `my`, `th`, `ja`, `zh-Hans`) in a dedicated session.

---

## How We Document

1. **Architecture Decision Records (`docs/adr/`):** Every significant technical, storage, UX-input, or security trade-off gets an ADR before or alongside implementation.
2. **Sprint Roadmap (`docs/roadmap/sprints.md`):** Features are scoped into 2-week sprints with explicit acceptance criteria and ADR links.
3. **Same-PR Documentation Rule:** Any feature or bug-fix PR that alters architecture, tokens, endpoints, schemas, or workflows must update the relevant doc or ADR status (e.g., `Proposed` → `Accepted`) in the **same branch and commit** before merging to `develop`.
