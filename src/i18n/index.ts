import en from "./locales/en.json";

export const LOCALE_STORAGE_KEY = "lm_locale";
export const SUPPORTED_LOCALES = ["en", "my", "th", "ja", "zh-Hans"] as const;
export type LocaleId = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleOption {
  id: LocaleId;
  nativeLabel: string;
  englishName: string;
}

export const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { id: "en", nativeLabel: "English", englishName: "English" },
  { id: "my", nativeLabel: "မြန်မာ", englishName: "Burmese" },
  { id: "th", nativeLabel: "ไทย", englishName: "Thai" },
  { id: "ja", nativeLabel: "日本語", englishName: "Japanese" },
  { id: "zh-Hans", nativeLabel: "简体中文", englishName: "Simplified Chinese" },
];

export type TranslationCatalog = Record<string, string>;
export type TranslationKey = keyof typeof en;
export type PluralBaseKey = {
  [K in TranslationKey]: K extends `${infer Base}_other` ? Base : never;
}[TranslationKey];
export type AnyTranslationKey = TranslationKey | PluralBaseKey;
export type TranslationParams = Record<string, string | number>;

const EN_CATALOG: TranslationCatalog = en;

const LOCALE_LOADERS: Record<
  Exclude<LocaleId, "en">,
  () => Promise<{ default: TranslationCatalog }>
> = {
  my: () => import("./locales/my.json"),
  th: () => import("./locales/th.json"),
  ja: () => import("./locales/ja.json"),
  "zh-Hans": () => import("./locales/zh-Hans.json"),
};

const catalogCache = new Map<LocaleId, TranslationCatalog>([["en", EN_CATALOG]]);
const pluralRulesCache = new Map<LocaleId, Intl.PluralRules>();

let activeLocale: LocaleId = "en";
let activeCatalog: TranslationCatalog = EN_CATALOG;

function getPluralRules(locale: LocaleId): Intl.PluralRules {
  let pr = pluralRulesCache.get(locale);
  if (!pr) {
    try {
      pr = new Intl.PluralRules(locale);
    } catch {
      pr = new Intl.PluralRules("en");
    }
    pluralRulesCache.set(locale, pr);
  }
  return pr;
}

export function normalizeLocale(input: string | null | undefined): LocaleId | null {
  if (!input || typeof input !== "string") return null;
  const cleaned = input.trim().toLowerCase().replace(/_/g, "-");
  if (!cleaned) return null;

  if (cleaned === "en" || cleaned.startsWith("en-")) return "en";
  if (cleaned === "my" || cleaned.startsWith("my-")) return "my";
  if (cleaned === "th" || cleaned.startsWith("th-")) return "th";
  if (cleaned === "ja" || cleaned.startsWith("ja-")) return "ja";
  if (
    cleaned === "zh" ||
    cleaned === "zh-hans" ||
    cleaned.startsWith("zh-hans-") ||
    cleaned === "zh-cn" ||
    cleaned === "zh-sg" ||
    cleaned.startsWith("zh-")
  ) {
    return "zh-Hans";
  }

  return null;
}

export function detectInitialLocale(options?: {
  storage?: Pick<Storage, "getItem"> | null;
  languages?: readonly string[] | null;
  language?: string | null;
}): LocaleId {
  let store: Pick<Storage, "getItem"> | null | undefined = options?.storage;
  if (store === undefined) {
    try {
      store = typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
      store = null;
    }
  }

  if (store) {
    try {
      const saved = normalizeLocale(store.getItem(LOCALE_STORAGE_KEY));
      if (saved) return saved;
    } catch {
      // Ignore storage access errors in private browsing
    }
  }

  const navLanguages =
    options?.languages !== undefined
      ? options.languages
      : typeof navigator !== "undefined"
      ? navigator.languages
      : null;

  if (navLanguages) {
    for (const candidate of navLanguages) {
      const matched = normalizeLocale(candidate);
      if (matched) return matched;
    }
  }

  const navLang =
    options?.language !== undefined
      ? options.language
      : typeof navigator !== "undefined"
      ? navigator.language
      : null;
  const matchedSingle = normalizeLocale(navLang);
  if (matchedSingle) return matchedSingle;

  return "en";
}

export function persistLocale(
  locale: LocaleId,
  storage?: Pick<Storage, "setItem"> | null
): void {
  let store: Pick<Storage, "setItem"> | null | undefined = storage;
  if (store === undefined) {
    try {
      store = typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
      store = null;
    }
  }
  if (!store) return;
  try {
    store.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function syncDocumentLang(locale: LocaleId): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

export function getCachedCatalog(locale: LocaleId): TranslationCatalog {
  return catalogCache.get(locale) || EN_CATALOG;
}

export async function loadLocaleCatalog(locale: LocaleId): Promise<TranslationCatalog> {
  const cached = catalogCache.get(locale);
  if (cached) return cached;
  if (locale === "en") return EN_CATALOG;

  try {
    const mod = await LOCALE_LOADERS[locale]();
    const loaded = mod?.default || EN_CATALOG;
    catalogCache.set(locale, loaded);
    return loaded;
  } catch {
    return EN_CATALOG;
  }
}

export function setActiveLocaleCatalog(locale: LocaleId, catalog: TranslationCatalog): void {
  activeLocale = locale;
  activeCatalog = catalog;
}

export function getActiveLocale(): LocaleId {
  return activeLocale;
}

export function interpolateMessage(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, name: string) => {
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      return String(params[name]);
    }
    return full;
  });
}

export function translateFromCatalog(
  key: AnyTranslationKey,
  locale: LocaleId,
  catalog: TranslationCatalog,
  params?: TranslationParams
): string {
  const keyStr = String(key);
  let template: string | undefined;

  if (params && typeof params.count === "number" && Number.isFinite(params.count)) {
    const category = getPluralRules(locale).select(params.count);
    const catKey = `${keyStr}_${category}`;
    const otherKey = `${keyStr}_other`;
    template =
      catalog[catKey] ??
      catalog[otherKey] ??
      catalog[keyStr] ??
      EN_CATALOG[catKey] ??
      EN_CATALOG[otherKey] ??
      EN_CATALOG[keyStr];
  } else {
    template = catalog[keyStr] ?? EN_CATALOG[keyStr];
  }

  return interpolateMessage(template ?? keyStr, params);
}

export function t(key: AnyTranslationKey, params?: TranslationParams): string {
  return translateFromCatalog(key, activeLocale, activeCatalog, params);
}

const KNOWN_API_ERROR_CODES = new Set<string>([
  "UNSUPPORTED_PROVIDER",
  "UPLOAD_TOO_LARGE",
  "BYOK_MISSING",
  "BYOK_NOT_CONFIGURED",
  "BYOK_PROVIDER_MISMATCH",
  "MANAGED_ADMIN_ONLY",
  "SERVER_AI_NOT_CONFIGURED",
  "UPSTREAM_MODELS_ERROR",
  "EMAIL_NOT_VERIFIED",
  "DISPOSABLE_EMAIL",
  "TRIAL_EXHAUSTED",
  "TRIAL_ABUSE_EMAIL",
  "TRIAL_ABUSE_DEVICE",
  "TRIAL_ABUSE_IP",
  "AI_QUOTA_EXCEEDED",
  "ACCOUNT_SUSPENDED",
  "AUTH_REQUIRED",
  "MAP_NOT_FOUND",
  "FILE_NOT_FOUND",
  "NETWORK_ERROR",
]);

const MESSAGE_TO_ERROR_CODE: Record<string, string> = {
  "Account is suspended.": "ACCOUNT_SUSPENDED",
  "Sign in required for cloud map sync.": "AUTH_REQUIRED",
  "Map not found": "MAP_NOT_FOUND",
  "File not found": "FILE_NOT_FOUND",
  "Unsupported AI provider.": "UNSUPPORTED_PROVIDER",
  "Failed to fetch": "NETWORK_ERROR",
  "NetworkError when attempting to fetch resource.": "NETWORK_ERROR",
};

export function translateApiError(
  code?: string | null,
  fallbackMessage?: string | null,
  localeOverride?: LocaleId,
  catalogOverride?: TranslationCatalog
): string {
  const loc = localeOverride ?? activeLocale;
  const cat = catalogOverride ?? activeCatalog;
  const trimmedCode = code?.trim();
  const trimmedFallback = fallbackMessage?.trim();

  const resolvedCode =
    trimmedCode && KNOWN_API_ERROR_CODES.has(trimmedCode)
      ? trimmedCode
      : trimmedFallback && MESSAGE_TO_ERROR_CODE[trimmedFallback]
      ? MESSAGE_TO_ERROR_CODE[trimmedFallback]
      : null;

  if (resolvedCode) {
    return translateFromCatalog(`errors.${resolvedCode}` as AnyTranslationKey, loc, cat);
  }
  if (trimmedFallback) return trimmedFallback;
  return translateFromCatalog("errors.generic", loc, cat);
}

export { EN_CATALOG };
