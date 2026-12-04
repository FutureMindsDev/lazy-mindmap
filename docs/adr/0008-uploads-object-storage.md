# ADR-0008: Offload Binary Uploads to S3-Compatible Object Storage

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 7

## Context

Currently, `server/api.mjs` and `server/mongoDb.mjs` store user-uploaded node images/attachments in the MongoDB `uploads` collection (`mongo:<filename>`) and KBZPay payment screenshots in `payment_receipts` (`mongo:<paymentId>`), serving them back through `/uploads/*`.

As documented in [Storage, Deployment & Capacity Report](../architecture/storage-and-deployment.md):
- MongoDB Atlas M0 allows only **512 MB** total storage (~49 users at 3 × 3 MB images, or ~280 users at 3 × 500 KB compressed images).
- Routing binary uploads and downloads through serverless functions consumes payload headroom, invocations, and outbound bandwidth.
- **Myanmar Reachability Caveat:** Because Myanmar ISPs have blocked Cloudflare developer domains (`*.r2.dev`, `*.pages.dev`, `*.workers.dev`) and have intermittently restricted Cloudflare IPs, the object-storage provider must pass a multi-ISP Myanmar reachability test (per [ADR-0009](./0009-commercial-hosting-platform.md)) before committing.

## Decision

Offload binary files (`uploads` and `payment_receipts`) out of MongoDB into dedicated **object storage**, keeping only lightweight metadata/pointers (`objectKey`, `mimeType`, `bytes`, `createdAt`) in MongoDB:

1. **Scope — Binaries Only:** Structured JSON (`users`, `user_maps`, `byok_vault`, `trial_ledger`, `payment_submissions`, `ai_usage_logs`, `admin_config`) remains in MongoDB. Only raw image/attachment blobs leave MongoDB.
2. **Candidate Providers (Chosen After Sprint 7 Reachability Spike):**

   | Provider | Free Allowance & Pricing | Pros | Cons / Myanmar Risk |
   | :--- | :--- | :--- | :--- |
   | **Firebase Storage / GCS** *(Preferred with Cloud Run route)* | ~5 GB no-cost in eligible US regions (requires Blaze plan); standard GCS egress beyond free tier | Same Google Cloud IAM/project as Firebase Auth & Cloud Run; direct signed URLs; no Cloudflare dependency | Requires Blaze billing account + budget alerts; egress charges beyond free quota |
   | **Backblaze B2** | **10 GB free** storage, 1 GB/day free download (or free egress via partner CDNs), S3-compatible API | Simple S3 API, generous 10 GB free tier, independent of Cloudflare | Lower daily free download cap if served directly without CDN |
   | **Cloudflare R2** | **10 GB free** storage, **$0 egress**, 1M Class A / 10M Class B ops/mo | Best economics at scale ($0 egress, S3-compatible) | **Myanmar Risk:** `*.r2.dev` blocked; custom domain behind Cloudflare may still hit IP/SNI blocks without VPN |

3. **Direct Presigned Uploads (`POST /api/uploads/presign`):**
   - Server verifies auth, per-user image quota ([ADR-0010](./0010-per-user-image-quota.md)), file type allowlist, and size limit before issuing a short-lived presigned `PUT` URL.
   - Client uploads directly to object storage; private KBZPay receipts remain behind owner/admin presigned `GET` URLs (`/api/admin/receipts/:id`).
4. **Backward Compatibility & Fallback:**
   - Keep `mongo:<id>` and local `data/uploads/` fallback paths readable during migration, with a backfill script to migrate existing blobs.

## Consequences

### Positive
- Frees ~90%+ of MongoDB Atlas M0 storage so Atlas holds only small JSON maps and records (~4,500+ users on M0).
- Eliminates serverless 4.5 MB body bottlenecks and bandwidth waste for images.

### Negative / Trade-offs
- Requires bucket CORS setup, S3/GCS signing credentials, and orphan cleanup when nodes/maps are deleted.

## Alternatives Considered

- **Committing unconditionally to Cloudflare R2:** Deferred until Myanmar ISP reachability without VPN is verified in Sprint 7.
- **Keeping binaries in MongoDB GridFS / Atlas Flex:** Rejected because storing static blobs inside operational database storage costs more per GB and bloats backup/restore times.
