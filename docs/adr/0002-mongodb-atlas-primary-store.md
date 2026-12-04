# ADR-0002: MongoDB Atlas as Primary Cloud Store with Unified DB Router Fallback

- **Status:** Accepted *(Retroactive)*
- **Date:** 2026-12-04

## Context

LazyMindmap requires multi-user cloud persistence for mind maps, user profiles, encrypted BYOK keys, anti-abuse trial ledgers, KBZPay payment submissions, receipt images, node file uploads, and admin configuration, while remaining easy to run locally in development or Docker without external cloud credentials.

Cloud Firestore's Spark tier enforces daily read/write caps (50k reads / 20k writes per day) that auto-save mind mapping can exhaust quickly, whereas MongoDB Atlas M0 provides 512 MB storage without daily read/write operation caps.

## Decision

We route all server persistence through `server/db.mjs` with deterministic environment-based backend selection:
1. **Primary Cloud Store (`MONGODB_URI` set):** Use `server/mongoDb.mjs` backed by MongoDB Atlas (`users`, `user_maps`, `byok_vault`, `trial_ledger`, `payment_submissions`, `payment_receipts` with 180-day TTL, `uploads`, `admin_config`, and `ai_usage_logs` with 90-day TTL). Firebase Auth ID tokens are still verified statelessly using `FIREBASE_PROJECT_ID` without needing a Firestore service account.
2. **Secondary Cloud Store (Firebase Admin credentials set without `MONGODB_URI`):** Fall back to Cloud Firestore in `server/db.mjs`.
3. **Local Development Fallback (neither configured):** Persist JSON records in `data/db/` and binaries in `data/uploads/` for zero-config local/Docker runs.

## Consequences

### Positive
- Eliminates Firestore daily read/write quota ceilings during frequent auto-save cycles.
- Supports local/offline development and automated tests with zero external DB setup.

### Negative / Trade-offs
- Two cloud adapter paths (`mongoDb.mjs` and Firestore in `db.mjs`) must preserve identical API semantics.
- Storing binary uploads in MongoDB Atlas M0's 512 MB pool creates a storage bottleneck at scale (addressed in [ADR-0008](./0008-uploads-object-storage.md)).

## Alternatives Considered

- **Cloud Firestore exclusively:** Rejected due to Spark daily read/write limits and mandatory Blaze billing for Firebase Storage buckets.
- **PostgreSQL / Supabase:** Rejected to avoid extra ORM/schema migration overhead for nested arbitrary-depth JSON mind map documents.
