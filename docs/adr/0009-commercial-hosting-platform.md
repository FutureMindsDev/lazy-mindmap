# ADR-0009: Hosting Platform Strategy (Donations-First Vercel Hobby + Scale Trigger)

- **Status:** Proposed
- **Date:** 2026-12-04 *(Revised for Pure Voluntary Donations)*
- **Target Sprint:** Sprint 7

## Context

LazyMindmap currently deploys on **Vercel Hobby** (`vercel.json` + `api/index.mjs`). Previously, paid KBZPay Pro subscriptions violated Vercel Hobby's **non-commercial Terms of Service**, forcing either a paid Vercel Pro upgrade (\$20/mo) or a hosting migration. Additionally:
1. **Voluntary Donations Policy:** Under Vercel's Fair Use Guidelines, **purely voluntary support/donations** (e.g., *"Buy me a coffee"* via KBZPay QR with **no** unlocked features, **no** Managed Pro AI quota, **no** extra image quota, and **no** goods/services in return) are permitted on the Hobby plan for personal/community projects. Users retain full free access to BYOK AI (9 providers) and core mind mapping.
2. **Myanmar Reachability Caveat:** Myanmar ISPs under junta censorship have blanket-blocked Cloudflare developer domains (`*.pages.dev`, `*.workers.dev`, `*.r2.dev`), and reports indicate broader/intermittent filtering of Cloudflare IPs — meaning Cloudflare-hosted sites may require a VPN (which is restricted/criminalized in Myanmar).
3. **Cloudflare Runtime Caveats:** Cloudflare Workers Free enforces **10 ms CPU/request** and **100k req/day**; Node `http` and `firebase-admin` cannot run natively without porting `server/api.mjs` to Web Fetch API, and MongoDB Atlas Data API was retired on **Sep 30, 2025**.

## Decision

**Keep Vercel Hobby (\$0) under a Pure Voluntary Donations model** as the baseline hosting platform, and treat hosting migration as a **conditional scale/reachability trigger** rather than a mandatory upfront rewrite:

1. **Baseline (Sprint 7 Donations Mode):**
   - Convert `SubscriptionModal.tsx` to a **100% voluntary donations** UI (no paid plans, no feature unlocks, no receipt uploads, no `payment_receipts` storage).
   - Remain on **Vercel Hobby (\$0)** provided voluntary donations carry zero commercial perks.
2. **When the Migration Trigger Fires (Re-introducing Paid Plans, Hitting Hobby Bandwidth/CPU Limits, or Myanmar `vercel.app` Blocking):**
   Run a **Myanmar Multi-ISP Reachability Spike** (without VPN across **MPT, ATOM, Ooredoo/U9, and Mytel**, mobile + fiber) testing `*.pages.dev`, Cloudflare-proxied custom domain, `*.web.app` + Google Cloud Run, and `*.vercel.app`:

| Platform | Commercial Free Tier? | Key Caveats vs Vercel | Effort / Rewrite | Myanmar Reachability |
| :--- | :--- | :--- | :--- | :--- |
| **Vercel Hobby** *(Current Baseline)* | **No** (Pure voluntary donations only) | 100 GB transfer/mo, 1M invocations/mo, 4.5 MB body limit | **Zero** | Verify `vercel.app` / custom domain in spike |
| **Firebase Hosting + Cloud Run** *(Recommended Commercial Upgrade)* | **Yes** (Spark Hosting free; Cloud Run on Blaze ~2M req/mo free tier) | Requires Blaze billing + budget alerts; ~1–2s cold start at `min-instances=0`; **32 MB** body limit | **Zero rewrite:** existing `Dockerfile` + `server/index.mjs` + `mongodb` + `@libsql/client` run natively | Verify Google Cloud reachability in spike |
| **Cloudflare Pages + Workers** | **Yes** (Unlimited static bandwidth; Workers Free: 100k req/day, 10 ms CPU/req; Paid $5/mo) | 10 ms CPU cap; `mongodb` needs `nodejs_compat` + TCP `connect()` cold handshakes or Durable Objects | **High rewrite:** port `server/api.mjs` to Web Fetch + replace `firebase-admin` with `jose` | **HIGH RISK:** `*.pages.dev` & `*.workers.dev` blocked; Cloudflare IPs may need VPN |
| **Vercel Pro** | **No** (\$20/seat/mo) | 1 TB fast transfer, Spend Management; 4.5 MB body limit | **Zero rewrite** | Verify in spike |
| **Netlify Free** | **Yes** (300 credits/mo shared) | **Hard pause:** ~15 GB bandwidth or ~20 deploys pauses all sites | **Low-Medium** | Verify in spike |

## Consequences

### Positive
- Preserves **\$0/month** hosting on Vercel Hobby with zero premature migration or `server/api.mjs` rewrite.
- Prevents locking Myanmar users behind VPN-dependent Cloudflare domains.
- Keeps a clear, zero-rewrite **Firebase Hosting + Cloud Run** escape hatch ready if commercial monetization returns or Hobby quotas are exceeded.

### Negative / Trade-offs
- Cannot offer paid perks, donor badges tied to higher quotas, or Managed Pro AI subscriptions while remaining on Vercel Hobby.

## Alternatives Considered

- **Immediate migration to Cloudflare Pages/Workers:** Rejected due to Myanmar ISP blocking risks, 10 ms CPU cap, and heavy rewrite cost when Vercel Hobby + voluntary donations already satisfies current needs.
- **Upgrading immediately to Vercel Pro (\$20/mo):** Unnecessary expense once paid Pro tiers are replaced with voluntary donations.
