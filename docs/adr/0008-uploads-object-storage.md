# ADR-0008: Offload Binary Uploads to S3-Compatible Object Storage (Cloudflare R2)

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 7

## Context

Currently, `server/api.mjs` and `server/mongoDb.mjs` store user-uploaded node images/attachments in the MongoDB `uploads` collection (`mongo:<filename>`) and KBZPay payment screenshots in `payment_receipts` (`mongo:<paymentId>`), serving them back through the Vercel serverless function `/uploads/*`.

As documented in the [Storage, Deployment & Capacity Report](../architecture/storage-and-deployment.md):
- MongoDB Atlas M0 allows only **512 MB** total storage (~150 max-size 3 MB images fill the entire database).
- Routing binary uploads and downloads through `api/index.mjs` subjects uploads to Vercel's **4.5 MB** request payload ceiling and consumes serverless invocations, active CPU, and Vercel fast data transfer bandwidth.

## Decision

Offload binary storage from MongoDB (`uploads` and `payment_receipts`) to **Cloudflare R2** (S3-compatible object storage with 10 GB free storage and zero egress fees):

1. **Direct Presigned Uploads (`POST /api/uploads/presign`):**
   - Authenticated users request a short-lived (e.g., 60 s) presigned `PUT` URL from `/api/uploads/presign` with declared `contentType`, `byteLength`, and `purpose` (`node_asset` | `payment_receipt`).
   - Server validates auth, file type allowlist, size limit, and per-`uid` quota before signing an object key (`users/<uid>/assets/<uuid>.<ext>` or `receipts/<uid>/<paymentId>.<ext>`).
   - Client uploads the binary directly to R2 via `PUT`, bypassing Vercel's 4.5 MB request body limit and serverless execution time.
2. **Delivery & Access Control:**
   - **Public/semi-public node assets:** Served via a custom CDN domain / R2 public bucket with immutable `Cache-Control` headers.
   - **Private KBZPay receipts:** Stored in a private R2 prefix/bucket and served only to the owning `uid` or `admin` via short-lived presigned `GET` URLs from `/api/admin/receipts/:id`.
3. **Backward Compatibility & Fallback:**
   - Keep `mongo:<id>` and local `data/uploads/` fallback paths readable so existing records continue working seamlessly during migration; run a one-time backfill script to move existing MongoDB `uploads` blobs to R2.
   - Store only lightweight metadata (`objectKey`, `mimeType`, `bytes`, `createdAt`) in MongoDB.

## Consequences

### Positive
- Frees ~90%+ of MongoDB Atlas storage so Atlas only holds small JSON maps, users, and indexes.
- Eliminates Vercel 4.5 MB payload bottlenecks and serverless bandwidth burn for images/attachments.
- Leverages Cloudflare R2's 10 GB free tier and **$0 egress** economics.

### Negative / Trade-offs
- Requires configuring R2 bucket CORS rules, S3 signing credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`), and an orphan-cleanup job for deleted maps/attachments.

## Alternatives Considered

- **Firebase Cloud Storage:** Rejected because default buckets now require the Firebase Blaze plan and Google Cloud egress fees apply beyond small free allowances.
- **Vercel Blob:** Rejected due to higher per-GB storage and bandwidth costs compared to R2's zero-egress pricing.
- **Keeping binaries in MongoDB GridFS / Atlas Flex:** Rejected because storing static blobs inside operational database storage costs significantly more per GB and degrades backup/restore times.
