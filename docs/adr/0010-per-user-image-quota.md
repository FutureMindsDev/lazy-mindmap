# ADR-0010: Per-User Image Quota & Client-Side Compression

- **Status:** Proposed
- **Date:** 2026-12-04 *(Revised for Uniform Free Quota + Turso Hybrid Storage)*
- **Target Sprint:** Sprint 4

## Context

Currently, `server/api.mjs` enforces a per-file upload limit (3 MB on Vercel, 25 MB self-hosted) but imposes **no per-user image count or total byte quota**. Under the hybrid Atlas M0 + Turso architecture ([ADR-0011](./0011-hybrid-atlas-turso-storage-and-autosave.md)):
- Without a per-user cap, a single user uploading dozens of images can exhaust Turso's **5 GB** free pool (or Atlas M0's 512 MB fallback).
- Turso/libSQL buffers inline BLOB payloads in memory over HTTP/Hrana, so large multi-megabyte image writes degrade edge latency and memory.

Client-side compression and a strict per-user quota protect free-tier storage regardless of hosting platform.

## Decision

Implement **uniform per-user upload quotas** and **automatic client-side WebP compression** in Sprint 4:

1. **Tier Quotas (Server-Enforced — Donations-Only Compatible):**
   - **Guests:** Local IndexedDB only — **0 bytes** on server, no server quota.
   - **Signed-In Users:** Maximum **3 images** total (`maxImagesPerUser`, configurable globally in `admin_config`), each `<= 3 MB` pre-compression (`<= 600 KB` post-compression target), unless granted a per-user `imageQuotaOverride` by an Admin. *(Limit increases are completely free — never tied to payments or donations — to preserve Vercel Hobby ToS compliance per [ADR-0009](./0009-commercial-hosting-platform.md).)*
   - **Admin Accounts:** Unlimited.
2. **Limit-Increase Request Contact Dialog (`NativeDialog.tsx`) & Admin Override:**
   - When a signed-in user hits their image cap (`IMAGE_QUOTA_EXCEEDED`) or clicks *"Request more photo storage"*, display a clean native `<dialog>` (`NativeDialog.tsx`) showing their current usage (e.g., `3 / 3 cloud images used`) and the owner's contact details (`admin_config.supportContact` / `VITE_SUPPORT_CONTACT`) so they can message the owner to request a free quota bump.
   - Store optional per-user `imageQuotaOverride` on the `users` collection in `server/mongoDb.mjs`, editable from the Users table in `AdminDashboardModal.tsx`, so the owner can approve extra photo capacity per account.
3. **Client-Side WebP Compression (`src/utils/storage.ts`):**
   - Before uploading any photo (`image/*`, preserving SVGs/animated GIFs within raw byte limits), resize longest edge to **`<= 1600 px`** and encode as **WebP** targeting **`<= 600 KB`** via offscreen `<canvas>`.
   - Reject raw files exceeding **3 MB** (or configured server limit) with an inline validation message before network upload.
4. **Server Enforcement (`POST /api/uploads` & `DELETE /api/uploads/:id`):**
   - Track per-`uid` `uploadCount` and `uploadBytes` via `getUserUploadStats(uid)` in `server/tursoDb.mjs` (or `mongoDb.mjs` fallback), comparing against `user.imageQuotaOverride ?? admin_config.maxImagesPerUser ?? 3`.
   - Return **HTTP `413 Payload Too Large`** (single file too big) or **HTTP `429 Too Many Requests`** with machine-readable `code: "IMAGE_QUOTA_EXCEEDED"` and clear user guidance (`"Signed-in accounts can store up to 3 cloud images. Delete an existing image or contact us to request more space."`).
   - Decrement / reclaim quota cleanly when a user deletes an uploaded image.

## Consequences

### Positive
- With 3 compressed WebP images (~500 KB each) + ~100 KB maps (~1.6 MB/user), **Turso Free (5 GB)** fits **~3,125 signed-in image-uploading users** for **\$0** (and ~549 users worst-case at 3 × 3 MB).
- Keeps individual Turso BLOBs compact (`<= 600 KB`) for fast Hrana HTTP reads/writes.
- Eliminates single-user storage exhaustion / DoS risk immediately in Sprint 4.

### Negative / Trade-offs
- Client-side `<canvas>` WebP re-encoding strips EXIF metadata (desirable for privacy) and adds ~100–300 ms per upload on mobile devices.
- Requires attributing `uid` ownership on all `uploads` rows/documents.

## Alternatives Considered

- **Size limit per image only (no count cap):** Rejected because a user can still upload hundreds of 500 KB images and fill Turso's 5 GB limit.
- **Waiting for external object storage (Sprint 7):** Rejected because free database storage remains exposed during Sprints 4–6.
