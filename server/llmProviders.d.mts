export interface ProviderRegistryEntry {
  id: string;
  label: string;
  family: "gemini" | "anthropic" | "openai-compatible";
  defaultBaseUrl: string;
  defaultModel: string;
  extraHeaders?: Record<string, string>;
}

export interface NormalizedModelInfo {
  id: string;
  label: string;
  contextWindow?: number;
  supportsVision?: boolean;
}

export const PROVIDER_REGISTRY: Record<string, ProviderRegistryEntry>;
export const ALLOWED_PROVIDERS: Set<string>;

export function resolveProviderBaseUrl(provider: string, rawBaseUrl?: string): string;
export function sanitizeTemperature(raw: unknown, max?: number): number;

export function callUpstreamLlm(params: {
  provider: string;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  systemPrompt: string;
  conversation: Array<Record<string, unknown>>;
  maxOutputTokens?: number;
  temperature?: number;
  fetchImpl: typeof fetch;
}): Promise<{
  ok: boolean;
  text?: string;
  finishReason?: string;
  truncated?: boolean;
  status?: number;
  error?: string;
  rawError?: string;
}>;

export function fetchUpstreamModels(params: {
  provider: string;
  apiKey: string;
  baseUrl?: string;
  fetchImpl: typeof fetch;
}): Promise<{
  ok: boolean;
  models?: NormalizedModelInfo[];
  status?: number;
  error?: string;
  rawError?: string;
}>;
