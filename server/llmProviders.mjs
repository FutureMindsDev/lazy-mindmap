import { validateExternalBaseUrl } from "./crypto.mjs";

export const PROVIDER_REGISTRY = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    family: "gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-3.1-flash-lite",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    family: "openai-compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1-mini",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic Claude",
    family: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-sonnet-4-20250514",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    family: "openai-compatible",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4.1-mini",
    extraHeaders: { "X-Title": "LazyMindmap" },
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    family: "openai-compatible",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
  },
  groq: {
    id: "groq",
    label: "Groq",
    family: "openai-compatible",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
  },
  mistral: {
    id: "mistral",
    label: "Mistral AI",
    family: "openai-compatible",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
  },
  xai: {
    id: "xai",
    label: "xAI (Grok)",
    family: "openai-compatible",
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-3-mini",
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    family: "openai-compatible",
    defaultBaseUrl: "",
    defaultModel: "gpt-4o-mini",
  },
};

export const ALLOWED_PROVIDERS = new Set(Object.keys(PROVIDER_REGISTRY));

export function resolveProviderBaseUrl(provider, rawBaseUrl = "") {
  const pid = String(provider || "").toLowerCase().trim();
  const entry = PROVIDER_REGISTRY[pid];
  if (!entry) {
    const err = new Error("Unsupported LLM provider.");
    err.statusCode = 400;
    err.code = "UNSUPPORTED_PROVIDER";
    throw err;
  }
  if (pid === "custom") {
    return validateExternalBaseUrl(rawBaseUrl);
  }
  return entry.defaultBaseUrl;
}

export function sanitizeTemperature(raw, max = 2) {
  if (raw === undefined || raw === null || raw === "") return 0.2;
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0.2;
  return Math.max(0, Math.min(max, Math.round(num * 100) / 100));
}

function extractBase64FromDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([^;,]+)?(?:;[^,]+)*;base64,(.*)$/i);
  if (!match) return null;
  return {
    mimeType: match[1] || "application/octet-stream",
    base64: match[2] || "",
  };
}

function buildFileSummaryText(file) {
  const sizeKb = Math.max(1, Math.round((Number(file.size) || 0) / 1024));
  const header = `[Attached file: ${file.name} | type: ${file.mimeType || "application/octet-stream"} | size: ${sizeKb} KB | url: ${file.url || ""}]`;
  if (file.textContent) {
    const trimmed =
      file.textContent.length > 60000
        ? `${file.textContent.slice(0, 60000)}\n...(truncated)`
        : file.textContent;
    return `${header}\n\`\`\`\n${trimmed}\n\`\`\``;
  }
  return header;
}

function extractApiErrorMessage(rawText, fallbackStatusText) {
  if (!rawText) return fallbackStatusText || "Unknown API error";
  try {
    const parsed = JSON.parse(rawText);
    if (Array.isArray(parsed) && parsed[0]?.error?.message) {
      return String(parsed[0].error.message);
    }
    if (parsed?.error?.message) return String(parsed.error.message);
    if (typeof parsed?.error === "string") return parsed.error;
    if (parsed?.message) return String(parsed.message);
    if (parsed?.detail) return String(parsed.detail);
  } catch {
    // Non-JSON error body
  }
  return rawText.slice(0, 1000);
}

async function callGeminiChat({
  entry,
  apiKey,
  model,
  systemPrompt,
  conversation,
  maxOutputTokens,
  temperature,
  fetchImpl,
}) {
  const targetModel = model || entry.defaultModel;
  const endpoint = `${entry.defaultBaseUrl}/models/${encodeURIComponent(
    targetModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const contents = [];

  for (const msg of conversation) {
    const role = msg.role === "assistant" ? "model" : "user";
    if (contents.length === 0 && role !== "user") continue;
    const parts = [];
    const files = Array.isArray(msg.files) ? msg.files : [];
    const textSegments = [];
    if (msg.content) textSegments.push(String(msg.content));
    for (const f of files) {
      const parsed = f.dataUrl ? extractBase64FromDataUrl(f.dataUrl) : null;
      const mime = (f.mimeType || parsed?.mimeType || "").toLowerCase();
      const isGeminiInline =
        parsed &&
        parsed.base64 &&
        (mime.startsWith("image/") ||
          mime === "application/pdf" ||
          mime.startsWith("audio/") ||
          mime.startsWith("video/"));
      if (isGeminiInline) {
        parts.push({
          inlineData: {
            mimeType: mime,
            data: parsed.base64,
          },
        });
      }
      textSegments.push(buildFileSummaryText(f));
    }
    parts.unshift({
      text: textSegments.join("\n\n") || "Analyze the attached files.",
    });
    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }

  const generationConfig = { temperature: sanitizeTemperature(temperature, 2) };
  if (maxOutputTokens) generationConfig.maxOutputTokens = maxOutputTokens;

  const upstreamRes = await fetchImpl(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig,
    }),
  });

  const rawText = await upstreamRes.text();
  if (!upstreamRes.ok) {
    return {
      ok: false,
      status: upstreamRes.status,
      error: extractApiErrorMessage(rawText, upstreamRes.statusText),
      rawError: rawText,
    };
  }
  const data = JSON.parse(rawText);
  const candidate = data?.candidates?.[0];
  const replyText = (candidate?.content?.parts || [])
    .map((p) => p?.text || "")
    .join("")
    .trim();
  const finishReason = String(candidate?.finishReason || "");
  return {
    ok: true,
    text: replyText,
    finishReason,
    truncated: finishReason === "MAX_TOKENS",
  };
}

async function callAnthropicChat({
  entry,
  apiKey,
  model,
  systemPrompt,
  conversation,
  maxOutputTokens,
  temperature,
  fetchImpl,
}) {
  const targetModel = model || entry.defaultModel;
  const messages = [];
  for (const msg of conversation) {
    const role = msg.role === "assistant" ? "assistant" : "user";
    if (messages.length === 0 && role !== "user") continue;
    const blocks = [];
    const textSegments = [];
    if (msg.content) textSegments.push(String(msg.content));
    const files = Array.isArray(msg.files) ? msg.files : [];
    for (const f of files) {
      const parsed = f.dataUrl ? extractBase64FromDataUrl(f.dataUrl) : null;
      const mime = (f.mimeType || parsed?.mimeType || "").toLowerCase();
      if (
        parsed &&
        parsed.base64 &&
        ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(mime)
      ) {
        blocks.push({
          type: "image",
          source: { type: "base64", media_type: mime, data: parsed.base64 },
        });
      } else if (parsed && parsed.base64 && mime === "application/pdf") {
        blocks.push({
          type: "document",
          source: {
            type: "base64",
            media_type: "application/pdf",
            data: parsed.base64,
          },
        });
      }
      textSegments.push(buildFileSummaryText(f));
    }
    blocks.push({
      type: "text",
      text: textSegments.join("\n\n") || "Analyze the attached files.",
    });
    if (messages.length > 0 && messages[messages.length - 1].role === role) {
      messages[messages.length - 1].content.push(...blocks);
    } else {
      messages.push({ role, content: blocks });
    }
  }

  const upstreamRes = await fetchImpl(`${entry.defaultBaseUrl}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: targetModel,
      max_tokens: maxOutputTokens || 8192,
      temperature: sanitizeTemperature(temperature, 1),
      system: systemPrompt,
      messages,
    }),
  });

  const rawText = await upstreamRes.text();
  if (!upstreamRes.ok) {
    return {
      ok: false,
      status: upstreamRes.status,
      error: extractApiErrorMessage(rawText, upstreamRes.statusText),
      rawError: rawText,
    };
  }
  const data = JSON.parse(rawText);
  const replyText = (data?.content || [])
    .filter((c) => c?.type === "text")
    .map((c) => c.text || "")
    .join("")
    .trim();
  const finishReason = String(data?.stop_reason || "");
  return {
    ok: true,
    text: replyText,
    finishReason,
    truncated: finishReason === "max_tokens",
  };
}

async function callOpenAiCompatibleChat({
  provider,
  entry,
  apiKey,
  model,
  baseUrl,
  systemPrompt,
  conversation,
  maxOutputTokens,
  temperature,
  fetchImpl,
}) {
  const cleanBase = resolveProviderBaseUrl(provider, baseUrl).replace(/\/+$/, "");
  const endpoint = cleanBase.endsWith("/chat/completions")
    ? cleanBase
    : `${cleanBase}/chat/completions`;
  const targetModel = model || entry.defaultModel;

  const messages = [{ role: "system", content: systemPrompt }];
  for (const msg of conversation) {
    const files = Array.isArray(msg.files) ? msg.files : [];
    const imageParts = [];
    const textSegments = [];
    if (msg.content) textSegments.push(String(msg.content));
    for (const f of files) {
      const mime = (f.mimeType || "").toLowerCase();
      if (f.dataUrl && mime.startsWith("image/")) {
        imageParts.push({ type: "image_url", image_url: { url: f.dataUrl } });
      }
      textSegments.push(buildFileSummaryText(f));
    }
    const combinedText = textSegments.join("\n\n") || "Analyze the attached files.";
    if (imageParts.length > 0 && msg.role === "user") {
      messages.push({
        role: "user",
        content: [{ type: "text", text: combinedText }, ...imageParts],
      });
    } else {
      messages.push({
        role: msg.role === "assistant" ? "assistant" : "user",
        content: combinedText,
      });
    }
  }

  const payload = {
    model: targetModel,
    messages,
    temperature: sanitizeTemperature(temperature, 2),
  };
  if (maxOutputTokens) payload.max_tokens = maxOutputTokens;

  const upstreamRes = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...(entry.extraHeaders || {}),
    },
    body: JSON.stringify(payload),
  });

  const rawText = await upstreamRes.text();
  if (!upstreamRes.ok) {
    return {
      ok: false,
      status: upstreamRes.status,
      error: extractApiErrorMessage(rawText, upstreamRes.statusText),
      rawError: rawText,
    };
  }
  const data = JSON.parse(rawText);
  const choice = data?.choices?.[0];
  const replyText = String(choice?.message?.content || "").trim();
  const finishReason = String(choice?.finish_reason || "");
  return {
    ok: true,
    text: replyText,
    finishReason,
    truncated: finishReason === "length",
  };
}

export async function callUpstreamLlm({
  provider,
  apiKey,
  model,
  baseUrl,
  systemPrompt,
  conversation,
  maxOutputTokens,
  temperature,
  fetchImpl,
}) {
  const pid = String(provider || "openai").toLowerCase().trim();
  const entry = PROVIDER_REGISTRY[pid];
  if (!entry) {
    const err = new Error("Unsupported LLM provider.");
    err.statusCode = 400;
    err.code = "UNSUPPORTED_PROVIDER";
    throw err;
  }

  if (entry.family === "gemini") {
    return callGeminiChat({
      entry,
      apiKey,
      model,
      systemPrompt,
      conversation,
      maxOutputTokens,
      temperature,
      fetchImpl,
    });
  }

  if (entry.family === "anthropic") {
    return callAnthropicChat({
      entry,
      apiKey,
      model,
      systemPrompt,
      conversation,
      maxOutputTokens,
      temperature,
      fetchImpl,
    });
  }

  return callOpenAiCompatibleChat({
    provider: pid,
    entry,
    apiKey,
    model,
    baseUrl,
    systemPrompt,
    conversation,
    maxOutputTokens,
    temperature,
    fetchImpl,
  });
}

const NON_CHAT_MODEL_RE =
  /(^|\/|-)(text-embedding|embedding|embed|whisper|tts|dall-e|sora|moderation|omni-moderation|babbage|davinci|realtime|audio-preview|transcribe|rerank|guard)/i;
const GEMINI_NON_CHAT_RE = /(embedding|imagen|veo|lyria|aqa|tts)/i;

function inferVisionSupport(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  if (typeof raw.supports_vision === "boolean") return raw.supports_vision;
  if (typeof raw.capabilities?.vision === "boolean") return raw.capabilities.vision;
  const inputModalities = raw.architecture?.input_modalities;
  if (Array.isArray(inputModalities)) {
    return inputModalities.some((m) => String(m).toLowerCase() === "image");
  }
  const modality = String(raw.architecture?.modality || "").toLowerCase();
  if (modality.includes("image")) return true;
  return undefined;
}

function deduplicateModels(models) {
  const seen = new Set();
  const out = [];
  for (const m of models) {
    if (!m?.id || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

export async function fetchUpstreamModels({ provider, apiKey, baseUrl = "", fetchImpl }) {
  const pid = String(provider || "").toLowerCase().trim();
  const entry = PROVIDER_REGISTRY[pid];
  if (!entry) {
    const err = new Error("Unsupported LLM provider.");
    err.statusCode = 400;
    err.code = "UNSUPPORTED_PROVIDER";
    throw err;
  }

  const resolvedBaseUrl = resolveProviderBaseUrl(pid, baseUrl);

  if (entry.family === "gemini") {
    const endpoint = `${resolvedBaseUrl}/models?pageSize=200`;
    const upstreamRes = await fetchImpl(endpoint, {
      method: "GET",
      headers: {
        "x-goog-api-key": apiKey,
      },
    });
    const rawText = await upstreamRes.text();
    if (!upstreamRes.ok) {
      return {
        ok: false,
        status: upstreamRes.status,
        error: extractApiErrorMessage(rawText, upstreamRes.statusText),
        rawError: rawText,
      };
    }
    const data = JSON.parse(rawText);
    const items = Array.isArray(data?.models) ? data.models : [];
    const mapped = items
      .filter((m) => {
        const methods = m?.supportedGenerationMethods;
        if (Array.isArray(methods) && !methods.includes("generateContent")) {
          return false;
        }
        const id = String(m?.name || "").replace(/^models\//i, "");
        return Boolean(id) && !GEMINI_NON_CHAT_RE.test(id);
      })
      .map((m) => {
        const id = String(m.name || "").replace(/^models\//i, "").trim();
        const limit = Number(m.inputTokenLimit);
        const out = {
          id,
          label: String(m.displayName || "").trim() || id,
        };
        if (Number.isFinite(limit) && limit > 0) out.contextWindow = limit;
        if (/gemini/i.test(id)) out.supportsVision = true;
        return out;
      });
    return { ok: true, models: deduplicateModels(mapped) };
  }

  if (entry.family === "anthropic") {
    const endpoint = `${resolvedBaseUrl}/models?limit=100`;
    const upstreamRes = await fetchImpl(endpoint, {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
    });
    const rawText = await upstreamRes.text();
    if (!upstreamRes.ok) {
      return {
        ok: false,
        status: upstreamRes.status,
        error: extractApiErrorMessage(rawText, upstreamRes.statusText),
        rawError: rawText,
      };
    }
    const data = JSON.parse(rawText);
    const items = Array.isArray(data?.data) ? data.data : [];
    const mapped = items
      .filter((m) => m && typeof m.id === "string" && m.id.trim())
      .map((m) => {
        const id = m.id.trim();
        const limit = Number(m.context_window || m.max_input_tokens);
        const vision =
          typeof m.supports_vision === "boolean"
            ? m.supports_vision
            : /claude-(3|4|sonnet-4|opus-4|haiku-4)/i.test(id)
            ? true
            : undefined;
        const out = {
          id,
          label: String(m.display_name || "").trim() || id,
        };
        if (Number.isFinite(limit) && limit > 0) out.contextWindow = limit;
        if (vision !== undefined) out.supportsVision = vision;
        return out;
      });
    return { ok: true, models: deduplicateModels(mapped) };
  }

  // OpenAI-compatible family
  const cleanBase = resolvedBaseUrl
    .replace(/\/chat\/completions$/i, "")
    .replace(/\/+$/, "");
  const endpoint = cleanBase.endsWith("/models") ? cleanBase : `${cleanBase}/models`;
  const headers = {
    ...(entry.extraHeaders || {}),
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const upstreamRes = await fetchImpl(endpoint, {
    method: "GET",
    headers,
  });
  const rawText = await upstreamRes.text();
  if (!upstreamRes.ok) {
    return {
      ok: false,
      status: upstreamRes.status,
      error: extractApiErrorMessage(rawText, upstreamRes.statusText),
      rawError: rawText,
    };
  }

  const data = JSON.parse(rawText);
  const rawList = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data)
    ? data
    : Array.isArray(data?.models)
    ? data.models
    : [];

  const toModelInfo = (m) => {
    const id = String(m?.id || m?.name || "").trim();
    if (!id) return null;
    const limit = Number(
      m.context_length || m.max_context_length || m.context_window || m.top_provider?.context_length
    );
    const vision = inferVisionSupport(m);
    const out = {
      id,
      label: String(m.name || m.display_name || "").trim() || id,
    };
    if (Number.isFinite(limit) && limit > 0) out.contextWindow = limit;
    if (vision !== undefined) out.supportsVision = vision;
    return out;
  };

  const filtered = rawList
    .filter((m) => {
      if (!m || typeof m !== "object") return false;
      if (m.capabilities?.completion_chat === false) return false;
      const id = String(m.id || m.name || "").trim();
      if (!id) return false;
      return !NON_CHAT_MODEL_RE.test(id);
    })
    .map(toModelInfo)
    .filter(Boolean);

  const fallbackAll =
    filtered.length > 0 ? filtered : rawList.map(toModelInfo).filter(Boolean);

  return { ok: true, models: deduplicateModels(fallbackAll) };
}
