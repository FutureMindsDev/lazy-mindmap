# ADR-0008: Offload Binary Uploads to Object Storage (Optional Scale Trigger)

- **Status:** Proposed *(Optional Scale Trigger — > 5 GB Turso)*
- **Date:** 2026-12-04 *(Revised for Hybrid Turso + Donations-Only)*
- **Target Sprint:** Sprint 7 *(Triggered only when Turso approaches 5 GB or paid tiers return)*

## Context

With [ADR-0011](./0011-hybrid-atlas-turso-storage-and-autosave.md) moving `user_maps` and compressed WebP `uploads` into **Turso Free (5 GB)** and pure voluntary donations eliminating `payment_receipts` ([ADR-0009](./0009-commercial-hosting-platform.md)), Turso absorbs ~3,125 signed-in image-uploading users (at 3 × ~500 KB WebP images) for \$0.

However, if LazyMindmap eventually outgrows Turso's **5 GB** limit (or re-introduces higher media quotas), storing image BLOBs inside a database should be replaced with dedicated object storage. Any object-storage provider must also account for **Myanmar ISP blocks on `*.r2.dev` / Cloudflare IPs**.

## Decision

Retain external object storage as an **on-demand scale trigger** once Turso storage reaches ~80% (`4 GB`) or media limits expand:

1. **Scope — Binaries Only:** Structured JSON (`users`, `byok_vault`, `trial_ledger`, `admin_config` in Atlas; `user_maps` in Turso) stays in databases. Only raw image/attachment blobs move to object storage, with lightweight pointers (`objectKey`, `mimeType`, `bytes`, `createdAt`) kept in DB.
2. **Candidate Providers (Selected After Myanmar ISP Reachability Spike per [ADR-0009](./0009-commercial-hosting-platform.md)):**

   | Provider | Free Allowance & Pricing | Pros | Cons / Myanmar Risk |
   | :--- | :--- | :--- | :--- |
   | **Firebase Storage / GCS** *(Preferred with Cloud Run route)* | ~5 GB no-cost in eligible US regions (requires Blaze plan); standard GCS egress beyond free tier | Same Google Cloud IAM/project as Firebase Auth; direct signed URLs; no Cloudflare dependency | Requires Blaze billing + budget alerts; egress charges beyond free quota |
   | **Backblaze B2** | **10 GB free** storage, 1 GB/day free download, S3-compatible API | Simple S3 API, generous 10 GB free tier, independent of Cloudflare | Lower daily free download cap if served directly without CDN |
   | **Cloudflare R2** | **10 GB free** storage, **\$0 egress**, 1M Class A / 10M Class B ops/mo | Best economics at scale (\$0 egress, S3-compatible) | **Myanmar Risk:** `*.r2.dev` blocked; custom domain behind Cloudflare may still hit IP/SNI blocks without VPN |

3. **Direct Presigned Uploads (`POST /api/uploads/presign`):**
   - Server verifies auth, per-user image quota ([ADR-0010](./0010-per-user-image-quota.md)), file type allowlist, and size limit before issuing a short-lived presigned `PUT` URL.
4. **Backward Compatibility:** Keep existing `turso:` / `mongo:<id>` and local `data/uploads/` fallback paths readable during migration.

## Consequences

### Positive
- Avoids unnecessary object-storage complexity and CORS/signing overhead while Turso's 5 GB free tier covers ~3,125 image-uploading users.
- Preserves a clean presigned-URL migration path once storage exceeds 4 GB.

### Negative / Trade-offs
- Requires a one-time backfill script when eventually migrating existing BLOBs from Turso `uploads` to object storage.

## Alternatives Considered

- **Immediate migration to Cloudflare R2 in Sprint 4:** Deferred because Turso 5 GB + 3-image WebP compression solves immediate capacity without introducing Myanmar Cloudflare reachability risks.
