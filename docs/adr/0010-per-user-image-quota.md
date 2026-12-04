# ADR-0010: Per-User Image Quota & Client-Side Compression

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 4

## Context

Currently, `server/api.mjs` enforces a per-file upload limit (3 MB on Vercel, 25 MB self-hosted) but imposes **no per-user image count or total byte quota**. On MongoDB Atlas M0's **512 MB** limit (with ~450 MB usable after indexes, user profiles, trial ledgers, and AI logs):
- A single user uploading unlimited 3 MB photos can exhaust the cluster for everyone.
- Even at 3 images × 3 MB uncompressed (~9.1 MB/user with ~100 KB of mind map JSON), Atlas M0 fits only **~49 active image-uploading users**.

Regardless of which hosting provider or object store is chosen in Sprint 7 ([ADR-0008](./0008-uploads-object-storage.md), [ADR-0009](./0009-commercial-hosting-platform.md)), client-side compression and per-user quotas are required early to protect the free database.

## Decision

Implement **per-user upload quotas** and **automatic client-side image compression** in Sprint 4:

1. **Tier Quotas (Server-Enforced):**
   - **Guests:** Local IndexedDB only — **0 bytes** on server, no server quota.
   - **Free Signed-In Users:** Maximum **3 images** total, each `<= 3 MB` pre-compression (or `<= 1.8 MB` post-compression total per user).
   - **Pro Users (KBZPay):** Default **30 images** total (configurable via `admin_config` in MongoDB).
   - **Admin Accounts:** Unlimited.
2. **Client-Side WebP Compression (`src/utils/storage.ts`):**
   - Before uploading any photo (`image/*`, excluding animated GIFs/SVGs if preserved), resize longest edge to **`<= 1600 px`** and encode as **WebP** targeting **`<= 600 KB`** via offscreen `<canvas>`.
   - Reject raw files exceeding **3 MB** (or configured server limit) with an inline validation message before network upload.
3. **Server Enforcement (`POST /api/uploads` & `DELETE /api/uploads/:id`):**
   - Maintain per-`uid` `uploadCount` and `uploadBytes` checks across `uploads` (indexed by `uid`) before persisting.
   - Return **HTTP `413 Payload Too Large`** (single file too big) or **HTTP `429 Too Many Requests` / `403` quota-exceeded** with a clear machine-readable `code` (`IMAGE_QUOTA_EXCEEDED`) and human-readable explanation (`"Free accounts can store up to 3 cloud images. Delete an existing image or upgrade to Pro."`).
   - Decrement / reclaim quota cleanly when a user deletes an uploaded image.

## Consequences

### Positive
- Raises realistic Atlas M0 capacity from **~49 users** (worst-case 3 × 3 MB) to **~280 users** (3 × ~500 KB compressed) while images remain in MongoDB, and **~4,500+ users** once binaries offload in Sprint 7.
- Eliminates single-user storage exhaustion / DoS risk immediately in Sprint 4.

### Negative / Trade-offs
- Client-side `<canvas>` WebP re-encoding strips EXIF metadata (desirable for privacy) and adds ~100–300 ms per image upload on mobile devices.
- Requires indexing `uploads` by `uid` and attributing ownership on existing `uploads` documents (`mongoDb.mjs`).

## Alternatives Considered

- **Size limit per image only (no count cap):** Rejected because a user can still upload hundreds of 500 KB images and fill Atlas M0.
- **Waiting until Sprint 7 (object storage offload):** Rejected because Atlas M0 remains vulnerable during beta testing in Sprints 4–6.
