# ADR-0012: 90-Day Inactivity Data Retention, Email Reminders & Automated Cleanup

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 4 *(cleanup & cron logic)*, Sprint 5 *(onboarding notice)*, Sprint 7 *(Terms & Conditions clause)*

## Context

LazyMindmap hosts free cloud storage across MongoDB Atlas M0 (`512 MB`) and Turso Free (`5 GB`), plus local IndexedDB for guests. Without an automated retention policy for abandoned accounts and stale local caches:
1. Inactive accounts accumulate unused `user_maps` and `uploads` BLOBs indefinitely, shrinking available free-tier capacity for active users.
2. Users must have clear advance transparency (in onboarding and Terms & Conditions) and fair email warning before any cloud account data is removed.

## Decision

Implement a **90-Day Inactivity Data Retention & Cleanup Policy** covering both **guests** and **logged-in users**, with advance email reminders for logged-in users and explicit user disclosure:

### 1. Guest Users (Local IndexedDB Cleanup — Sprint 4)
- Store a lightweight timestamp key `lm_last_active_at` (Unix epoch ms) in `localStorage`, updated on map edits/loads (throttled to at most once per hour so zero hot-path overhead occurs).
- On app boot (`src/utils/storage.ts` / `src/App.tsx`), when running in guest mode:
  - If `lm_last_active_at` exists and `Date.now() - lastActiveAt >= 90 days`, purge guest IndexedDB (`lazymindmap_db_guest`) and reset guest local map storage, then display a non-blocking informational notice (`NativeDialog.tsx` or banner) explaining the 90-day inactivity cleanup.

### 2. Logged-In Users (Cloud Cleanup + Email Reminders — Sprint 4)
- **Throttled Activity Tracking (`server/mongoDb.mjs`, `server/api.mjs`):**
  - Store `lastActiveAt`, `inactivityWarnStage` (`0` = none, `1` = 75d warning sent, `2` = 83d final warning sent), and `inactivityWarnedAt` on each document in MongoDB `users`.
  - Update `lastActiveAt` at most once every **12–24 hours** on authenticated activity (`/api/auth/me`, `/api/maps/*`, `/api/uploads`, `/api/llm/*`). When a user returns, reset `inactivityWarnStage = 0` and `inactivityWarnedAt = null`.
- **Transactional Mailer (`server/mailer.mjs`, new):**
  - Lightweight email helper supporting `RESEND_API_KEY` (HTTP `fetch`, zero heavy dependency) or `SMTP_URL` fallback, using `MAIL_FROM`.
- **Daily Cleanup Cron (`POST /api/cron/inactivity-cleanup`):**
  - Protected by `Authorization: Bearer <CRON_SECRET>` (invoked daily via Vercel Cron or GitHub Actions schedule).
  - **Exemptions:** Accounts with `role === "admin"` are never purged.
  - **Day 75 (`>= 75d` inactive, `inactivityWarnStage === 0`):** Send a reminder email to the user's registered `user.email` warning that their maps, images, and account data will be deleted after 90 days of inactivity unless they sign in; set `inactivityWarnStage = 1`, `inactivityWarnedAt = now`.
  - **Day 83 (`>= 83d` inactive, `inactivityWarnStage === 1`):** Send a final 7-day reminder email; set `inactivityWarnStage = 2`, `inactivityWarnedAt = now`.
  - **Day 90+ (`>= 90d` inactive AND `inactivityWarnStage >= 1` AND `now - inactivityWarnedAt >= 7 days`):** Safety guard ensures no user is ever deleted without receiving advance email notice first. Purge the user's `user_maps` and `uploads` rows from **Turso** (`server/tursoDb.mjs`), and purge their `byok_vault`, `quota_requests`, and `users` cloud records from **MongoDB** (`server/mongoDb.mjs`).
- **Environment Variables (`.env.example`):** Document `CRON_SECRET`, `RESEND_API_KEY` (or `SMTP_URL`), and `MAIL_FROM`.

### 3. User Transparency & Disclosures
- **Onboarding Dialog (Sprint 5):** Explicitly state inside the first-run onboarding dialog that **data inactive for 90 days is deleted for both guest and logged-in users**, and that **logged-in users receive reminder emails at their registered email address before deletion**.
- **Terms & Conditions + Privacy Policy (Sprint 7):** Include the 90-day inactivity deletion policy for both guests and logged-in users, plus the registered-email reminder commitment for logged-in users.

## Consequences

### Positive
- Automatically reclaims abandoned maps and images from Turso (5 GB) and Atlas M0 (512 MB), keeping free-tier capacity healthy indefinitely.
- Safety gate (`inactivityWarnedAt >= 7 days` prior) prevents silent data loss even if cron jobs pause temporarily.

### Negative / Trade-offs
- Requires configuring an external transactional email provider (`RESEND_API_KEY` or SMTP) and daily cron trigger (`CRON_SECRET`).
- If email delivery fails for a user, `inactivityWarnStage` must not advance so they are retried rather than deleted unwarned.

## Alternatives Considered

- **Deleting logged-in users immediately at 90 days without email warnings:** Rejected as unacceptable UX for users storing valuable mind maps.
- **Keep inactive data forever:** Rejected because free-tier Turso/Atlas quotas eventually saturate on abandoned accounts.
