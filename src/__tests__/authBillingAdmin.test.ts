import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  isDisposableEmail,
  maskApiKey,
  normalizeEmailForAntiAbuse,
  validateExternalBaseUrl,
} from "../../server/crypto.mjs";
import { createApiMiddleware, getDefaultDataDir } from "../../server/api.mjs";
import { createFirebaseIdTokenVerifier } from "../../server/auth.mjs";
import { createMongoDatabase } from "../../server/mongoDb.mjs";
import { createVercelHandler, restoreRequestUrl } from "../../server/vercelHandler.mjs";
// @ts-expect-error api/index.mjs intentionally has no .d.mts inside api/ for Vercel function discovery
import vercelEntrypoint from "../../api/index.mjs";
import {
  LLM_CONFIG_STORAGE_KEY,
  loadLlmConfig,
  saveLlmConfig,
} from "../utils/llmMindMapAgent";

function makeDevToken(payload: {
  uid: string;
  email: string;
  displayName?: string;
  emailVerified?: boolean;
  isAdmin?: boolean;
}) {
  const b64 = Buffer.from(
    JSON.stringify({
      uid: payload.uid,
      email: payload.email,
      displayName: payload.displayName || "Test User",
      emailVerified: payload.emailVerified ?? true,
      isAdmin: payload.isAdmin ?? false,
      providers: ["password"],
    }),
    "utf8"
  ).toString("base64url");
  return `dev:${b64}`;
}

const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("Security, Encryption, SSRF & Anti-Abuse Helpers", () => {
  it("encrypts/decrypts secrets with AES-256-GCM AAD binding and masks keys", () => {
    const enc = encryptSecret("sk-super-secret-value-9876", "byok:user_1");
    expect(enc.ciphertext).not.toContain("sk-super-secret");
    expect(decryptSecret(enc, "byok:user_1")).toBe("sk-super-secret-value-9876");
    expect(() => decryptSecret(enc, "byok:user_2")).toThrow();
    expect(maskApiKey("AIzaSyDummyKey12345")).toBe("AIza••••2345");
    expect(maskApiKey("short")).toBe("••••rt");
  });

  it("blocks private, loopback, metadata, and non-HTTPS custom LLM URLs against SSRF", () => {
    expect(() => validateExternalBaseUrl("http://127.0.0.1:8080/v1")).toThrow();
    expect(() => validateExternalBaseUrl("https://169.254.169.254/latest")).toThrow();
    expect(() => validateExternalBaseUrl("https://10.0.0.12/v1")).toThrow();
    expect(() => validateExternalBaseUrl("https://192.168.1.50/v1")).toThrow();
    expect(() => validateExternalBaseUrl("https://localhost/v1")).toThrow();
    expect(() => validateExternalBaseUrl("https://metadata.internal/v1")).toThrow();
    expect(validateExternalBaseUrl("https://api.deepseek.com/v1/")).toBe(
      "https://api.deepseek.com/v1"
    );
  });

  it("normalizes Gmail dot/+alias tricks and detects disposable email domains", () => {
    expect(normalizeEmailForAntiAbuse("Alice.Bob+trial99@googlemail.com")).toBe(
      "alicebob@gmail.com"
    );
    expect(normalizeEmailForAntiAbuse("user+work@outlook.com")).toBe("user@outlook.com");
    expect(isDisposableEmail("tester@mailinator.com")).toBe(true);
    expect(isDisposableEmail("sub@yopmail.com")).toBe(true);
    expect(isDisposableEmail("real.person@gmail.com")).toBe(false);
  });

  it("verifies bundled KBZPay QR image SHA-256 matches lazy-translator original", () => {
    const qrPath = path.resolve(process.cwd(), "src/assets/kbzpay_qr.jpg");
    const bytes = fs.readFileSync(qrPath);
    const sha = crypto.createHash("sha256").update(bytes).digest("hex");
    expect(sha).toBe("b2b641a01b62a1dc9bb6d851ea62c20fdbf15a01aad9162dad6f2b4d43dfd3c8");
  });

  it("never persists plaintext BYOK API keys to localStorage and scrubs legacy keys", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      saveLlmConfig({
        provider: "openai",
        apiKey: "sk-live-never-persist-me",
        model: "gpt-4o-mini",
        mode: "byok_session",
        byokStorage: "session",
      });
      const raw = store.get(LLM_CONFIG_STORAGE_KEY) || "";
      expect(raw).not.toContain("sk-live-never-persist-me");

      // Legacy plaintext apiKey stored previously should be scrubbed on load
      store.set(
        LLM_CONFIG_STORAGE_KEY,
        JSON.stringify({
          provider: "gemini",
          apiKey: "AIzaLegacyPlaintextKey",
          model: "gemini-3.1-flash-lite",
        })
      );
      const loaded = loadLlmConfig();
      expect(loaded.apiKey).toBe("");
      expect(store.get(LLM_CONFIG_STORAGE_KEY)).not.toContain("AIzaLegacyPlaintextKey");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Multi-User Maps, BYOK Vault, 3-Trial Anti-Abuse, Donations Mode & Admin API", () => {
  const tempDirs: string[] = [];
  const servers: http.Server[] = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function startTestApiServer() {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lazymindmap-api-"));
    tempDirs.push(tempDir);

    const llmCalls: Array<{ url: string; body: string }> = [];
    const mockLlmFetch = async (url: string | URL, init?: RequestInit) => {
      llmCalls.push({ url: String(url), body: String(init?.body || "") });
      const u = String(url);
      if (u.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        explanation: "Updated map via Gemini",
                        operations: [],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "OpenAI mock response" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const middleware = createApiMiddleware(tempDir, {
      forceLocal: true,
      requireAuthForCloudMaps: true,
      llmFetch: mockLlmFetch as typeof fetch,
    });

    const server = http.createServer((req, res) => {
      void middleware(req, res, () => {
        res.writeHead(404);
        res.end("Not found");
      });
    });
    servers.push(server);

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;
    return { baseUrl, llmCalls };
  }

  it("isolates cloud mind maps per user and blocks guests on cloud map endpoints", async () => {
    const { baseUrl } = await startTestApiServer();
    const tokenA = makeDevToken({ uid: "user_a", email: "alice@example.com" });
    const tokenB = makeDevToken({ uid: "user_b", email: "bob@example.com" });

    // Guest cannot access cloud maps endpoint
    const guestRes = await fetch(`${baseUrl}/api/maps`);
    expect(guestRes.status).toBe(401);

    // User A saves a map
    const saveRes = await fetch(`${baseUrl}/api/maps/map-alpha`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ id: "map-alpha", title: "Alice Map", nodes: { r: {} } }),
    });
    expect(saveRes.status).toBe(200);

    // User A sees their map; User B sees empty list and cannot read User A's map
    const listA = await (
      await fetch(`${baseUrl}/api/maps`, { headers: { Authorization: `Bearer ${tokenA}` } })
    ).json();
    expect(listA).toHaveLength(1);
    expect(listA[0].title).toBe("Alice Map");

    const listB = await (
      await fetch(`${baseUrl}/api/maps`, { headers: { Authorization: `Bearer ${tokenB}` } })
    ).json();
    expect(listB).toHaveLength(0);

    const readB = await fetch(`${baseUrl}/api/maps/map-alpha`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(readB.status).toBe(404);
  });

  it("encrypts BYOK keys in Cloud Vault, never leaks plaintext, and uses them for LLM chat", async () => {
    const { baseUrl, llmCalls } = await startTestApiServer();
    const tokenA = makeDevToken({ uid: "vault_u1", email: "vault@example.com" });

    const putRes = await fetch(`${baseUrl}/api/ai/byok`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        provider: "openai",
        model: "gpt-4o-mini",
        apiKey: "sk-test-vault-9988",
      }),
    });
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as { keyHint: string };
    expect(putJson.keyHint).toBe("sk-t••••9988");

    const getRes = await fetch(`${baseUrl}/api/ai/byok`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const getText = await getRes.text();
    expect(getText).not.toContain("sk-test-vault-9988");

    const chatRes = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        mode: "byok_vault",
        systemPrompt: "Sys",
        messages: [{ role: "user", content: "Hello" }],
      }),
    });
    expect(chatRes.status).toBe(200);
    expect(llmCalls).toHaveLength(1);

    // SSRF guard rejects localhost custom base URL
    const ssrfRes = await fetch(`${baseUrl}/api/ai/byok`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        provider: "custom",
        model: "llama",
        baseUrl: "http://127.0.0.1:11434/v1",
        apiKey: "sk-local",
      }),
    });
    expect(ssrfRes.status).toBe(400);

    const delRes = await fetch(`${baseUrl}/api/ai/byok`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(delRes.status).toBe(200);
  });

  it("enforces 3 free trials, email verification, disposable email block, and multi-account anti-abuse", async () => {
    const { baseUrl } = await startTestApiServer();
    const adminToken = makeDevToken({
      uid: "admin_1",
      email: "owner@lazymindmap.app",
      isAdmin: true,
    });

    // Configure Trial AI Studio key via Admin API
    const cfgRes = await fetch(`${baseUrl}/api/admin/ai-config`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        trialApiKey: "AIzaTrialKey123456",
        managedApiKey: "AIzaManagedKey654321",
        trialModel: "gemini-3.1-flash-lite",
        managedModel: "gemini-3.1-flash-lite",
      }),
    });
    expect(cfgRes.status).toBe(200);

    // Unverified user is blocked
    const unverifiedToken = makeDevToken({
      uid: "unv_1",
      email: "unverified@gmail.com",
      emailVerified: false,
    });
    const unvRes = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${unverifiedToken}`,
        "X-Device-Fingerprint": "fp-unv",
      },
      body: JSON.stringify({ mode: "trial", messages: [{ role: "user", content: "Hi" }] }),
    });
    expect(unvRes.status).toBe(403);
    expect((await unvRes.json()).code).toBe("EMAIL_NOT_VERIFIED");

    // Disposable email user is blocked
    const dispToken = makeDevToken({
      uid: "disp_1",
      email: "throwaway@mailinator.com",
      emailVerified: true,
    });
    const dispRes = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${dispToken}`,
        "X-Device-Fingerprint": "fp-disp",
      },
      body: JSON.stringify({ mode: "trial", messages: [{ role: "user", content: "Hi" }] }),
    });
    expect(dispRes.status).toBe(403);
    expect((await dispRes.json()).code).toBe("DISPOSABLE_EMAIL");

    // Legitimate verified user gets exactly 3 trials
    const alice1 = makeDevToken({
      uid: "alice_1",
      email: "Alice.Smith@gmail.com",
      emailVerified: true,
    });
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${baseUrl}/api/llm/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${alice1}`,
          "X-Device-Fingerprint": "device-fp-shared",
          "X-Forwarded-For": "203.0.113.10",
        },
        body: JSON.stringify({ mode: "trial", messages: [{ role: "user", content: `Try ${i}` }] }),
      });
      expect(r.status).toBe(200);
      const data = await r.json();
      expect(data.usage.trialRemaining).toBe(2 - i);
    }

    // 4th try is blocked
    const fourth = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${alice1}`,
        "X-Device-Fingerprint": "device-fp-shared",
        "X-Forwarded-For": "203.0.113.10",
      },
      body: JSON.stringify({ mode: "trial", messages: [{ role: "user", content: "Try 4" }] }),
    });
    expect(fourth.status).toBe(403);
    expect((await fourth.json()).code).toBe("TRIAL_EXHAUSTED");

    // Second account using Gmail +alias trick from different IP/FP is blocked by normalized email
    const aliceAlias = makeDevToken({
      uid: "alice_2",
      email: "alicesmith+promo2@googlemail.com",
      emailVerified: true,
    });
    const aliasBlocked = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aliceAlias}`,
        "X-Device-Fingerprint": "device-fp-other",
        "X-Forwarded-For": "198.51.100.77",
      },
      body: JSON.stringify({ mode: "trial", messages: [{ role: "user", content: "Bypass?" }] }),
    });
    expect(aliasBlocked.status).toBe(403);
    expect((await aliasBlocked.json()).code).toBe("TRIAL_ABUSE_EMAIL");

    // Second account with completely different email on the SAME device fingerprint is blocked
    const otherUserSameDevice = makeDevToken({
      uid: "bob_same_dev",
      email: "bob.completely.new@outlook.com",
      emailVerified: true,
    });
    const fpBlocked = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${otherUserSameDevice}`,
        "X-Device-Fingerprint": "device-fp-shared",
        "X-Forwarded-For": "198.51.100.88",
      },
      body: JSON.stringify({ mode: "trial", messages: [{ role: "user", content: "Bypass FP?" }] }),
    });
    expect(fpBlocked.status).toBe(403);
    expect((await fpBlocked.json()).code).toBe("TRIAL_ABUSE_DEVICE");
  });

  it("handles Admin user/AI management, rejects removed billing routes with 404, and restricts managed AI to admins", async () => {
    const { baseUrl } = await startTestApiServer();
    const adminToken = makeDevToken({
      uid: "admin_master",
      email: "admin@lazymindmap.app",
      isAdmin: true,
    });
    const user1 = makeDevToken({ uid: "u1", email: "u1@example.com", displayName: "User One" });
    const user2 = makeDevToken({ uid: "u2", email: "u2@example.com", displayName: "User Two" });
    const user3 = makeDevToken({ uid: "u3", email: "u3@example.com", displayName: "User Three" });

    // Non-admin blocked from admin routes
    const nonAdminRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: `Bearer ${user1}` },
    });
    expect(nonAdminRes.status).toBe(403);

    // Sync users & configure managed key
    await Promise.all([
      fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${user1}` } }),
      fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${user2}` } }),
      fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${user3}` } }),
      fetch(`${baseUrl}/api/admin/ai-config`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          managedApiKey: "AIzaManagedProdKey7777",
          managedModel: "gemini-3.1-flash-lite",
        }),
      }),
    ]);

    // Admin AI config GET never leaks plaintext API key and omits legacy pricing fields
    const aiCfgText = await (
      await fetch(`${baseUrl}/api/admin/ai-config`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).text();
    expect(aiCfgText).not.toContain("AIzaManagedProdKey7777");
    expect(aiCfgText).toContain("AIza••••7777");
    const aiCfgJson = JSON.parse(aiCfgText) as Record<string, unknown>;
    expect(aiCfgJson.monthlyPriceMmk).toBeUndefined();
    expect(aiCfgJson.yearlyPriceMmk).toBeUndefined();

    // Server-side pagination & role filter on /api/admin/users
    const page1 = await (
      await fetch(`${baseUrl}/api/admin/users?page=1&pageSize=2`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    const page2 = await (
      await fetch(`${baseUrl}/api/admin/users?page=2&pageSize=2`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(page1.items).toHaveLength(2);
    expect(page1.total).toBeGreaterThanOrEqual(4);
    expect(page1.hasNextPage).toBe(true);
    expect(page2.page).toBe(2);
    expect(page2.hasPrevPage).toBe(true);

    const adminsOnly = await (
      await fetch(`${baseUrl}/api/admin/users?role=admin`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    expect(adminsOnly.items.some((u: { uid: string }) => u.uid === "admin_master")).toBe(true);

    // Admin can suspend/activate user via PATCH /api/admin/users/:uid
    const suspendRes = await fetch(`${baseUrl}/api/admin/users/u1`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: "suspended" }),
    });
    expect(suspendRes.status).toBe(200);
    expect((await suspendRes.json()).user.status).toBe("suspended");

    // Removed billing/payment/receipt routes return 404
    const removedRoutes = await Promise.all([
      fetch(`${baseUrl}/api/billing/status`, { headers: { Authorization: `Bearer ${user1}` } }),
      fetch(`${baseUrl}/api/billing/kbzpay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${user1}` },
        body: JSON.stringify({ plan: "monthly", transactionId: "KBZ9988776655" }),
      }),
      fetch(`${baseUrl}/api/admin/payments`, { headers: { Authorization: `Bearer ${adminToken}` } }),
      fetch(`${baseUrl}/api/admin/payments/pay_1/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: "approve" }),
      }),
      fetch(`${baseUrl}/api/admin/receipts/pay_1`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    ]);
    for (const r of removedRoutes) {
      expect(r.status).toBe(404);
    }

    // Non-admin cannot use server-managed AI mode (must use free trials or BYOK)
    const nonAdminManaged = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user2}`,
      },
      body: JSON.stringify({
        mode: "managed",
        systemPrompt: "Sys",
        messages: [{ role: "user", content: "Generate branches" }],
      }),
    });
    expect(nonAdminManaged.status).toBe(403);
    expect((await nonAdminManaged.json()).code).toBe("MANAGED_ADMIN_ONLY");

    // Admin can run unlimited managed AI calls
    const adminManagedRes = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        mode: "managed",
        systemPrompt: "Sys",
        messages: [{ role: "user", content: "Generate branches" }],
      }),
    });
    expect(adminManagedRes.status).toBe(200);
    const managedData = await adminManagedRes.json();
    expect(managedData.usage.mode).toBe("managed");
    expect(managedData.usage.unlimited).toBe(true);
  });

  it("reports truncated=true and finishReason=MAX_TOKENS when upstream Gemini hits output token limit", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lazymindmap-trunc-test-"));
    tempDirs.push(tempDir);

    const middleware = createApiMiddleware(tempDir, {
      forceLocal: true,
      requireAuthForCloudMaps: true,
      llmFetch: (async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "MAX_TOKENS",
                content: {
                  parts: [{ text: '{"explanation": "cut off mid-sentence' }],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch,
    });

    const server = http.createServer((req, res) => {
      void middleware(req, res, () => {
        res.writeHead(404);
        res.end("Not found");
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    const chatRes = await fetch(`${baseUrl}/api/llm/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BYOK-Key": "AIza-test-key",
      },
      body: JSON.stringify({
        mode: "byok_session",
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
        systemPrompt: "Sys",
        messages: [{ role: "user", content: "Import huge file" }],
      }),
    });

    expect(chatRes.status).toBe(200);
    const body = (await chatRes.json()) as {
      ok: boolean;
      text: string;
      truncated: boolean;
      finishReason: string;
    };
    expect(body.ok).toBe(true);
    expect(body.truncated).toBe(true);
    expect(body.finishReason).toBe("MAX_TOKENS");
  });
});

function createInMemoryMongoClient() {
  const collections = new Map<string, Array<Record<string, any>>>();

  const getByPath = (obj: Record<string, any>, key: string): any => {
    return key.split(".").reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
  };

  const matchesFilter = (doc: Record<string, any>, query: Record<string, any>): boolean => {
    for (const [key, cond] of Object.entries(query || {})) {
      if (key === "$or" && Array.isArray(cond)) {
        if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
        continue;
      }
      const val = getByPath(doc, key);
      if (cond instanceof RegExp) {
        if (!cond.test(String(val || ""))) return false;
      } else if (cond && typeof cond === "object" && !Array.isArray(cond)) {
        if ("$in" in cond && Array.isArray(cond.$in)) {
          if (!cond.$in.includes(val)) return false;
        }
        if ("$gt" in cond && !(val > cond.$gt)) return false;
        if ("$gte" in cond && !(val >= cond.$gte)) return false;
      } else if (val !== cond) {
        return false;
      }
    }
    return true;
  };

  const getCollection = (name: string) => {
    if (!collections.has(name)) collections.set(name, []);
    const rows = collections.get(name)!;

    return {
      async createIndex() {
        return `${name}_idx`;
      },
      async findOne(query: Record<string, any>) {
        return rows.find((r) => matchesFilter(r, query)) || null;
      },
      async insertOne(doc: Record<string, any>) {
        rows.push({ ...doc });
        return { insertedId: doc.id || doc.uid || "mock" };
      },
      async updateOne(
        query: Record<string, any>,
        update: { $set: Record<string, any> },
        opts?: { upsert?: boolean }
      ) {
        const idx = rows.findIndex((r) => matchesFilter(r, query));
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...update.$set };
          return { modifiedCount: 1 };
        }
        if (opts?.upsert) {
          rows.push({ ...query, ...update.$set });
          return { upsertedCount: 1 };
        }
        return { modifiedCount: 0 };
      },
      async deleteOne(query: Record<string, any>) {
        const idx = rows.findIndex((r) => matchesFilter(r, query));
        if (idx >= 0) {
          rows.splice(idx, 1);
          return { deletedCount: 1 };
        }
        return { deletedCount: 0 };
      },
      async findOneAndUpdate(
        query: Record<string, any>,
        update: { $set: Record<string, any> }
      ) {
        const idx = rows.findIndex((r) => matchesFilter(r, query));
        if (idx < 0) return null;
        rows[idx] = { ...rows[idx], ...update.$set };
        return rows[idx];
      },
      async countDocuments(query: Record<string, any> = {}) {
        return rows.filter((r) => matchesFilter(r, query)).length;
      },
      find(query: Record<string, any> = {}) {
        let result = rows.filter((r) => matchesFilter(r, query));
        let skipN = 0;
        let limitN = result.length;
        const cursor = {
          sort(spec: Record<string, 1 | -1>) {
            const [[field, dir]] = Object.entries(spec);
            result = [...result].sort((a, b) => {
              const av = getByPath(a, field) ?? "";
              const bv = getByPath(b, field) ?? "";
              if (av < bv) return -1 * dir;
              if (av > bv) return 1 * dir;
              return 0;
            });
            return cursor;
          },
          skip(n: number) {
            skipN = n;
            return cursor;
          },
          limit(n: number) {
            limitN = n;
            return cursor;
          },
          async toArray() {
            return result.slice(skipN, skipN + limitN);
          },
        };
        return cursor;
      },
      aggregate() {
        return {
          async toArray() {
            return [];
          },
        };
      },
    };
  };

  return {
    async connect() {},
    db() {
      return { collection: getCollection };
    },
  };
}

describe("MongoDB Atlas Database Adapter", () => {
  it("supports user upsert, server-side paginated search/role filter, per-user map isolation, BYOK vault, and admin overview", async () => {
    const mockClient = createInMemoryMongoClient();
    const db = createMongoDatabase({
      dbName: "lazymindmap_test",
      firebaseAuth: { verifyIdToken: async () => ({}) },
      client: mockClient,
    });

    expect(db.dbBackend).toBe("mongodb");
    expect(db.isFirebaseEnabled).toBe(true);

    // Upsert users & test server-side paginated search/filter
    await db.upsertUser("m_u1", { email: "alice@example.com", displayName: "Alice", role: "admin" });
    await db.upsertUser("m_u2", { email: "bob@example.com", displayName: "Bob" });
    await db.upsertUser("m_u3", { email: "carol@example.com", displayName: "Carol" });

    const page1 = await db.listUsersPaginated({ page: 1, pageSize: 2 });
    expect(page1.total).toBe(3);
    expect(page1.items).toHaveLength(2);
    expect(page1.hasNextPage).toBe(true);

    const searchAlice = await db.listUsersPaginated({ page: 1, pageSize: 10, search: "alice" });
    expect(searchAlice.total).toBe(1);
    expect(searchAlice.items[0].uid).toBe("m_u1");

    const admins = await db.listUsersPaginated({ page: 1, pageSize: 10, roleFilter: "admin" });
    expect(admins.total).toBe(1);
    expect(admins.items[0].uid).toBe("m_u1");

    // Per-user cloud maps CRUD & isolation
    await db.saveUserMap("m_u1", "map-1", { id: "map-1", title: "Alice Mindmap", nodes: { a: {} } });
    expect(await db.listUserMaps("m_u1")).toHaveLength(1);
    expect(await db.listUserMaps("m_u2")).toHaveLength(0);
    expect(await db.getUserMap("m_u2", "map-1")).toBeNull();
    expect(await db.deleteUserMap("m_u1", "map-1")).toBe(true);
    expect(await db.listUserMaps("m_u1")).toHaveLength(0);

    // BYOK vault CRUD
    await db.saveByokVault("m_u1", {
      provider: "openai",
      model: "gpt-4o-mini",
      encryptedKey: { v: 1, iv: "iv", authTag: "tag", ciphertext: "cipher" },
      keyHint: "sk-t••••1234",
    });
    const vault = await db.getByokVault("m_u1");
    expect(vault?.provider).toBe("openai");
    await db.deleteByokVault("m_u1");
    expect(await db.getByokVault("m_u1")).toBeNull();

    const overview = await db.getAdminOverview();
    expect(overview.totalUsers).toBe(3);
    expect(overview.pendingPayments).toBeUndefined();
    expect(overview.activeSubscribers).toBeUndefined();
  });
});

describe("Vercel Serverless Handler & MongoDB Upload Persistence", () => {
  const tempDirs: string[] = [];
  const servers: http.Server[] = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function startVercelServer(options: Record<string, unknown> = {}) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "lazymindmap-vercel-"));
    tempDirs.push(tempDir);
    const handler = createVercelHandler({ dataDir: tempDir, ...options });
    const server = http.createServer((req, res) => {
      void handler(req, res);
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    return {
      baseUrl: `http://127.0.0.1:${port}`,
      tempDir,
      handler,
    };
  }

  it("routes /api/health, /api/auth/me, and /uploads/:filename directly and via Vercel rewrites", async () => {
    expect(typeof vercelEntrypoint).toBe("function");
    expect(restoreRequestUrl({ url: "/api/index?__lm_route=/api/admin/users&page=2&pageSize=10" })).toBe(
      "/api/admin/users?page=2&pageSize=10"
    );

    const { baseUrl } = await startVercelServer({ forceLocal: true });

    const healthDirect = await fetch(`${baseUrl}/api/health`);
    expect(healthDirect.status).toBe(200);
    const healthDirectJson = (await healthDirect.json()) as { status: string; dbBackend: string };
    expect(healthDirectJson.status).toBe("ok");
    expect(healthDirectJson.dbBackend).toBe("local");

    const healthRewritten = await fetch(`${baseUrl}/api/index?__lm_route=/api/health`);
    expect(healthRewritten.status).toBe(200);
    expect(((await healthRewritten.json()) as { status: string }).status).toBe("ok");

    const authMe = await fetch(`${baseUrl}/api/index?__lm_route=/api/auth/me`);
    expect(authMe.status).toBe(200);
    const authJson = (await authMe.json()) as { authenticated: boolean; aiLimits: { maxTrialCount: number } };
    expect(authJson.authenticated).toBe(false);
    expect(authJson.aiLimits.maxTrialCount).toBe(3);

    // Local filesystem upload + retrieval via Vercel rewrite
    const uploadRes = await fetch(`${baseUrl}/api/index?__lm_route=/api/uploads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "node-badge.png",
        mimeType: "image/png",
        dataUrl: SAMPLE_PNG_DATA_URL,
      }),
    });
    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as { url: string; name: string };
    expect(uploaded.url.startsWith("/uploads/")).toBe(true);

    const fetchedUpload = await fetch(
      `${baseUrl}/api/index?__lm_route=${encodeURIComponent(uploaded.url)}`
    );
    expect(fetchedUpload.status).toBe(200);
    expect(fetchedUpload.headers.get("content-type")).toBe("image/png");

    // Unhandled non-API route ends cleanly with 404 JSON
    const notFoundRes = await fetch(`${baseUrl}/not-an-api-route`);
    expect(notFoundRes.status).toBe(404);
  });

  it("persists uploaded files in MongoDB and serves them via GET /uploads/:filename", async () => {
    const mockClient = createInMemoryMongoClient();
    const mongoDb = createMongoDatabase({
      dbName: "lazymindmap_upload_test",
      firebaseAuth: null,
      client: mockClient,
    });

    const { baseUrl, tempDir, handler } = await startVercelServer({
      db: mongoDb,
      requireAuthForCloudMaps: true,
    });

    const uploadRes = await fetch(`${baseUrl}/api/uploads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "diagram photo.png",
        mimeType: "image/png",
        dataUrl: SAMPLE_PNG_DATA_URL,
      }),
    });
    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as {
      url: string;
      name: string;
      size: number;
      mimeType: string;
    };
    expect(uploaded.url).toMatch(/^\/uploads\/[a-f0-9-]+-diagram_photo\.png$/);
    expect(uploaded.mimeType).toBe("image/png");

    // Stored in MongoDB, NOT on the ephemeral local disk
    const storedFilename = uploaded.url.slice("/uploads/".length);
    expect(fs.existsSync(path.join(tempDir, "uploads", storedFilename))).toBe(false);

    const expectedBytes = Buffer.from(SAMPLE_PNG_DATA_URL.split(",")[1], "base64");

    const directGet = await fetch(`${baseUrl}${uploaded.url}`);
    expect(directGet.status).toBe(200);
    expect(directGet.headers.get("content-type")).toBe("image/png");
    expect(Buffer.compare(Buffer.from(await directGet.arrayBuffer()), expectedBytes)).toBe(0);

    const rewrittenGet = await fetch(
      `${baseUrl}/api/index?__lm_route=${encodeURIComponent(uploaded.url)}`
    );
    expect(rewrittenGet.status).toBe(200);
    expect(Buffer.compare(Buffer.from(await rewrittenGet.arrayBuffer()), expectedBytes)).toBe(0);

    // Pre-parsed req.body simulation (Vercel @vercel/node runtime behavior)
    let mockStatus = 0;
    let mockBody = "";
    const mockReq = {
      method: "POST",
      url: "/api/index?__lm_route=/api/uploads",
      headers: { "content-type": "application/json" },
      body: {
        name: "preparsed.png",
        mimeType: "image/png",
        dataUrl: SAMPLE_PNG_DATA_URL,
      },
    } as unknown as http.IncomingMessage;
    const mockResObj = {
      writableEnded: false,
      writeHead(code: number) {
        mockStatus = code;
      },
      end(chunk?: string | Buffer) {
        mockBody = chunk ? String(chunk) : "";
        mockResObj.writableEnded = true;
      },
    };
    const mockRes = mockResObj as unknown as http.ServerResponse;
    await handler(mockReq, mockRes);
    expect(mockStatus).toBe(200);
    const preParsedJson = JSON.parse(mockBody) as { url: string };
    expect(preParsedJson.url.startsWith("/uploads/")).toBe(true);

    const missingRes = await fetch(`${baseUrl}/uploads/does-not-exist.png`);
    expect(missingRes.status).toBe(404);
  });

  it("defaults dataDir to /tmp on Vercel and enforces the 4.5 MB payload / 3 MB upload limit", async () => {
    const prevVercel = process.env.VERCEL;
    const prevDataDir = process.env.DATA_DIR;
    process.env.VERCEL = "1";
    delete process.env.DATA_DIR;

    try {
      expect(getDefaultDataDir()).toBe("/tmp/lazymindmap-data");

      const { baseUrl } = await startVercelServer({ forceLocal: true });
      const overUploadBuf = Buffer.alloc(3 * 1024 * 1024 + 512, 65);
      const overUploadDataUrl = `data:image/png;base64,${overUploadBuf.toString("base64")}`;

      const uploadLimitRes = await fetch(`${baseUrl}/api/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "too-big.png",
          mimeType: "image/png",
          dataUrl: overUploadDataUrl,
        }),
      });
      expect(uploadLimitRes.status).toBe(413);
      const uploadLimitBody = (await uploadLimitRes.json()) as { error: string; code: string };
      expect(uploadLimitBody.code).toBe("UPLOAD_TOO_LARGE");
      expect(uploadLimitBody.error).toContain("4.5 MB");

      const overBodyBuf = Buffer.alloc(Math.floor(3.6 * 1024 * 1024), 66);
      const overBodyDataUrl = `data:image/png;base64,${overBodyBuf.toString("base64")}`;
      const bodyLimitRes = await fetch(`${baseUrl}/api/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "way-too-big.png",
          mimeType: "image/png",
          dataUrl: overBodyDataUrl,
        }),
      });
      expect(bodyLimitRes.status).toBe(413);
      const bodyLimitJson = (await bodyLimitRes.json()) as { error: string; code: string };
      expect(bodyLimitJson.code).toBe("PAYLOAD_TOO_LARGE");
      expect(bodyLimitJson.error).toContain("4.5 MB");
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevDataDir === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prevDataDir;
    }
  });

  it("verifies Firebase RS256 ID tokens via pure-ESM jose without loading firebase-admin", async () => {
    const { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } = await import("jose");
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "firebase-test-kid-1";
    jwk.alg = "RS256";
    jwk.use = "sig";

    const verifier = createFirebaseIdTokenVerifier("lazy-mindmap", {
      jwks: createLocalJWKSet({ keys: [jwk] }),
    });

    const nowSec = Math.floor(Date.now() / 1000);
    const validToken = await new SignJWT({
      email: "user@example.com",
      email_verified: true,
      name: "Test User",
      auth_time: nowSec - 10,
      firebase: { sign_in_provider: "google.com" },
    })
      .setProtectedHeader({ alg: "RS256", kid: "firebase-test-kid-1" })
      .setIssuer("https://securetoken.google.com/lazy-mindmap")
      .setAudience("lazy-mindmap")
      .setSubject("uid_firebase_123")
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(privateKey);

    const decoded = await verifier.verifyIdToken(validToken);
    expect(decoded.uid).toBe("uid_firebase_123");
    expect(decoded.email).toBe("user@example.com");
    expect(decoded.email_verified).toBe(true);
    expect(decoded.firebase?.sign_in_provider).toBe("google.com");

    const wrongAudienceToken = await new SignJWT({ email: "user@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "firebase-test-kid-1" })
      .setIssuer("https://securetoken.google.com/lazy-mindmap")
      .setAudience("other-project")
      .setSubject("uid_firebase_123")
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(privateKey);

    await expect(verifier.verifyIdToken(wrongAudienceToken)).rejects.toThrow();

    const wrongIssuerToken = await new SignJWT({ email: "user@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "firebase-test-kid-1" })
      .setIssuer("https://securetoken.google.com/other-project")
      .setAudience("lazy-mindmap")
      .setSubject("uid_firebase_123")
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 3600)
      .sign(privateKey);

    await expect(verifier.verifyIdToken(wrongIssuerToken)).rejects.toThrow();
  });
});
