# ADR-0009: Commercial Hosting Platform & Myanmar Reachability Gate

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 7

## Context

LazyMindmap currently runs on **Vercel Hobby** (`vercel.json` + `api/index.mjs`). However:
1. **Vercel Hobby Non-Commercial ToS:** Vercel's Hobby plan explicitly forbids commercial use (including SaaS, paid KBZPay Pro subscriptions, or pre-revenue commercial apps). Scaling commercially on Vercel requires **Vercel Pro ($20/mo per seat)**.
2. **Cloudflare Myanmar Reachability Caveat:** While Cloudflare Pages + Workers allow commercial use on the free tier, Myanmar ISPs under junta censorship have blanket-blocked Cloudflare developer domains (`*.pages.dev`, `*.workers.dev`, `*.r2.dev`), and reports indicate broader/intermittent Cloudflare IP/SNI filtering. Requiring users inside Myanmar—where VPN usage is itself restricted or criminalized—to use a VPN is unacceptable for an app targeting KBZPay users.
3. **Runtime Compatibility:** Cloudflare Workers Free enforces a strict **10 ms CPU/request** and **100k requests/day** limit; its isolate runtime cannot run Node's `http` server or `firebase-admin` directly without rewriting `server/api.mjs` into a fetch handler, and the MongoDB Atlas Data API was retired on **September 30, 2025** (requiring `nodejs_compat` + TCP `connect()` with cold TCP/TLS handshakes per isolate).

## Decision

**Do not commit to Cloudflare (or any commercial host) until a live Myanmar multi-ISP reachability spike completes in Sprint 7.**

### 1. Mandatory Pre-Migration Reachability Spike
Before modifying deployment infrastructure, deploy a minimal health-check endpoint + static page on every candidate and test **without a VPN** on **mobile data and fiber** across **MPT, ATOM, Ooredoo/U9, and Mytel**:
1. `*.pages.dev` (Cloudflare Pages default domain)
2. Custom domain proxied via Cloudflare DNS/CDN (Workers/Pages)
3. `*.web.app` + Google **Cloud Run** (Firebase Hosting + Cloud Run)
4. `*.vercel.app` + custom domain on Vercel

### 2. Candidate Platform Comparison & Preferred Path

| Platform | Commercial Free Tier? | Key Limits & Caveats vs Vercel | Code / Rewrite Effort | Myanmar Reachability |
| :--- | :--- | :--- | :--- | :--- |
| **Firebase Hosting + Cloud Run** *(Recommended if Google reachable)* | **Yes** (Spark Hosting is commercial-safe; Cloud Run requires Blaze pay-as-you-go with ~2M requests/mo free tier) | Budget alert needed on Blaze; cold start ~1–2s if min-instances=0; **32 MB** request limit (vs Vercel 4.5 MB) | **Zero rewrite:** existing `Dockerfile` + `server/index.mjs` + `mongodb` driver + `firebase-admin` run natively | Typically high (unless Google Cloud IPs are blocked — verify in spike) |
| **Cloudflare Pages + Workers** | **Yes** (Unlimited static bandwidth; Workers Free: **100k req/day**, **10 ms CPU/req**; Paid: $5/mo) | 10 ms CPU cap breaks heavy SSR/crypto; **Atlas Data API deprecated (Sep 2025)** so `mongodb` requires `nodejs_compat` + TCP `connect()` cold handshakes or Durable Objects | **High rewrite:** port `server/api.mjs` from Node `http` to Web Fetch API; replace `firebase-admin` with `jose` everywhere | **HIGH RISK:** `*.pages.dev` & `*.workers.dev` blocked; custom domain behind Cloudflare IPs may need VPN |
| **Vercel Pro** | **No** ($20/seat/mo required for commercial use; Hobby is non-commercial only) | 1 TB fast transfer, Fluid Compute, Spend Management; 4.5 MB default body limit (20 MiB beta on 4 GB memory) | **Zero rewrite:** already deployed (`vercel.json`) | Unverified (`vercel.app` & custom domain must be tested in spike) |
| **Netlify Free** | **Yes** (300 credits/mo shared across bandwidth, builds & functions) | **Hard pause:** ~15 GB bandwidth or 20 deploys exhausts 300 credits and pauses *all* sites until next billing cycle | **Low-Medium:** wrap `server/api.mjs` in Netlify Functions | Unverified — verify in spike |

### 3. Selection Rule
- If **Firebase Hosting + Cloud Run** passes all four Myanmar ISPs without VPN, adopt it as the primary commercial host (with Blaze budget alerts at $5 / $15).
- Only adopt **Cloudflare Pages + Workers** if a **custom domain** passes all four Myanmar ISPs reliably without VPN *and* the team accepts porting `server/api.mjs` to Web Fetch + Durable Object connection pooling (or Workers Paid $5/mo).
- Otherwise, retain **Vercel Pro ($20/mo)** on a clean reachable custom domain.

## Consequences

### Positive
- Prevents shipping a paid KBZPay launch on infrastructure blocked inside Myanmar or non-compliant with Vercel's Hobby ToS.
- Keeps Firebase Hosting + Cloud Run as a zero-rewrite Node container path alongside the existing `Dockerfile`.

### Negative / Trade-offs
- Hosting migration remains deferred until Sprint 7's physical ISP verification.
- Using Blaze on Google Cloud requires setting strict billing alerts before production traffic.

## Alternatives Considered

- **Immediate migration to Cloudflare Pages/Workers:** Rejected due to Myanmar `*.pages.dev`/`*.workers.dev` blocks, potential Cloudflare IP filtering without VPN, 10 ms CPU cap, and `server/api.mjs` rewrite cost.
- **Staying on Vercel Hobby after commercial launch:** Rejected as a direct violation of Vercel's non-commercial Hobby Terms of Service.
