# ADR-0010: Unified Quota Increase Request Dialog, Per-User Image Quota & Compression

- **Status:** Proposed
- **Date:** 2026-12-04 *(Revised for Unified Image + AI Quota Request Dialog)*
- **Target Sprint:** Sprint 3 *(AI limit hook)* & Sprint 4 *(Unified Dialog, Image Cap & Admin Overrides)*

## Context

Currently, `server/api.mjs` enforces a per-file upload limit (3 MB on Vercel, 25 MB self-hosted) without a per-user image count cap, and AI quota errors (`AI_QUOTA_EXCEEDED`) only display inline error strings. Under the hybrid Atlas M0 + Turso architecture ([ADR-0011](./0011-hybrid-atlas-turso-storage-and-autosave.md)):
- Without a per-user image cap and client-side WebP compression, users can exhaust Turso's **5 GB** pool (and large BLOBs degrade edge latency).
- When a user hits **either** their photo upload limit (including when **pasting a photo directly into a node**) **or** their **AI usage limit**, they need one consistent, respectful self-service way to ask the owner/admin for a higher quota — without tying requests to payments (preserving Vercel Hobby ToS compliance per [ADR-0009](./0009-commercial-hosting-platform.md)).

## Decision

Implement **uniform per-user upload quotas**, **automatic WebP compression**, and a **single shared `QuotaRequestDialog`** (`NativeDialog.tsx`) for both photo and AI limits:

### 1. Image Tier Quotas (Server-Enforced)
- **Guests:** Local IndexedDB only — **0 bytes** on server, no server photo quota.
- **Signed-In Users:** Maximum **3 images** total (`user.imageQuotaOverride ?? admin_config.maxImagesPerUser ?? 3`), each `<= 3 MB` pre-compression (`<= 600 KB` WebP post-compression target).
- **Admin Accounts:** Unlimited.

### 2. Unified Quota Increase Request Dialog (`QuotaRequestDialog` via `NativeDialog.tsx`)
- **Shared Trigger Points:** The **exact same dialog** opens whenever:
  1. A signed-in user hits the **photo upload limit** (`IMAGE_QUOTA_EXCEEDED`) — via file picker, drag-and-drop, **pasting an image into a node** (`MindMapNodeCard.tsx` / `App.tsx`), or clicking *"Request higher quota"*.
  2. A signed-in user hits the **AI usage limit** (`AI_QUOTA_EXCEEDED`) in `LlmAssistantDrawer.tsx`.
  *(If a guest hits the AI limit, prompt them to sign in so an account email exists or switch to BYOK.)*
- **Dialog UX & Copy:**
  - Displays what limit was reached (`photo` vs `ai`) and current usage (e.g., `3 / 3 cloud images used`).
  - Asks the user for their **contact information** (e.g., Telegram/phone/preferred handle + optional reason).
  - Explicitly states inside the dialog: **"Your registered email address (`<user.email>`) will be included in this request, and an admin will contact you to increase your quota."**
  - Strictly free (no payment or donation required).
- **Backend Submission & Admin Review:**
  - Submits `POST /api/quota-requests` (`{ type: "photo" | "ai", contactInfo, note? }`), storing `{ id, uid, email, type, contactInfo, note, status: "pending", createdAt }` in MongoDB `quota_requests` (rate-limited per `uid` to prevent spam).
  - In `AdminDashboardModal.tsx`, Admins can view pending `quota_requests` and approve them by setting per-user **`imageQuotaOverride`** or **`aiQuotaOverride`** directly on the `users` record.

### 3. Client-Side WebP Compression (`src/utils/storage.ts`)
- Before uploading any photo (`image/*`, preserving SVGs/animated GIFs within raw byte limits), resize longest edge to **`<= 1600 px`** and encode as **WebP** targeting **`<= 600 KB`** via offscreen `<canvas>`.
- Reject raw files exceeding **3 MB** with an inline validation message before network upload.

### 4. Server Enforcement (`POST /api/uploads` & `DELETE /api/uploads/:id`)
- Track per-`uid` `uploadCount` and `uploadBytes` via `getUserUploadStats(uid)` in `server/tursoDb.mjs` (or `mongoDb.mjs` fallback), comparing against `user.imageQuotaOverride ?? admin_config.maxImagesPerUser ?? 3`.
- Return **HTTP `413 Payload Too Large`** (single file too big) or **HTTP `429 Too Many Requests`** (`code: "IMAGE_QUOTA_EXCEEDED"`).
- Decrement / reclaim quota cleanly when a user deletes an uploaded image.

## Consequences

### Positive
- One unified dialog handles both photo upload/paste limits and AI limits consistently.
- With 3 compressed WebP images (~500 KB each) + ~100 KB maps (~1.6 MB/user), **Turso Free (5 GB)** fits **~3,125 signed-in image-uploading users** for **\$0**.
- Admins gain a structured `quota_requests` queue with explicit user contact details + verified account email.

### Negative / Trade-offs
- Client-side `<canvas>` WebP re-encoding adds ~100–300 ms per upload/paste on mobile devices.
- Requires rate-limiting `POST /api/quota-requests` (e.g., max 1 pending request per type per `uid`).

## Alternatives Considered

- **Static mailto-only contact popup:** Rejected in favor of an in-app `POST /api/quota-requests` workflow so Admins never have to manually hunt down user UIDs/emails from external chats.
- **Waiting for external object storage (Sprint 7):** Rejected because free database storage remains exposed during Sprints 4–6.
