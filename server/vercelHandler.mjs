import { createApiMiddleware, getDefaultDataDir } from "./api.mjs";

/**
 * Restores the original `/api/...` or `/uploads/...` path when Vercel rewrites
 * requests to `/api/index?__lm_route=...` while preserving all original query params.
 */
export function restoreRequestUrl(req) {
  const parsed = new URL(req.url || "/", "http://localhost");
  const rewrittenRoute = parsed.searchParams.get("__lm_route");
  if (rewrittenRoute !== null) {
    parsed.searchParams.delete("__lm_route");
    if (
      (parsed.pathname === "/api/index" || parsed.pathname === "/api/index.mjs") &&
      (rewrittenRoute.startsWith("/api/") || rewrittenRoute.startsWith("/uploads/"))
    ) {
      parsed.pathname = rewrittenRoute;
    }
  }
  const remainingQuery = parsed.searchParams.toString();
  return `${parsed.pathname}${remainingQuery ? `?${remainingQuery}` : ""}`;
}

/**
 * Wraps `createApiMiddleware` for Vercel Node.js Serverless Functions `(req, res)`.
 */
export function createVercelHandler(options = {}) {
  const middleware = createApiMiddleware(options.dataDir || getDefaultDataDir(), options);

  return async function vercelHandler(req, res) {
    req.url = restoreRequestUrl(req);
    await middleware(req, res, () => {
      if (!res.writableEnded) {
        const body = JSON.stringify({ error: "Not found" });
        res.writeHead(404, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": Buffer.byteLength(body),
          "Cache-Control": "no-store",
        });
        res.end(body);
      }
    });
  };
}
