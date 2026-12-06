import { describe, expect, it } from "vitest";
import en from "../i18n/locales/en.json";
import my from "../i18n/locales/my.json";
import th from "../i18n/locales/th.json";
import ja from "../i18n/locales/ja.json";
import zhHans from "../i18n/locales/zh-Hans.json";
import {
  detectInitialLocale,
  loadLocaleCatalog,
  normalizeLocale,
  SUPPORTED_LOCALES,
  translateApiError,
  translateFromCatalog,
  type LocaleId,
  type TranslationCatalog,
} from "../i18n";

const CATALOGS: Record<LocaleId, TranslationCatalog> = {
  en,
  my,
  th,
  ja,
  "zh-Hans": zhHans,
};

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)]
    .map((m) => m[1])
    .sort();
}

describe("i18n catalogs & runtime", () => {
  const enKeys = Object.keys(en).sort();

  it("maintains exact sorted key parity across all supported locales", () => {
    expect(SUPPORTED_LOCALES).toEqual(["en", "my", "th", "ja", "zh-Hans"]);
    for (const locale of SUPPORTED_LOCALES) {
      const cat = CATALOGS[locale];
      const keys = Object.keys(cat).sort();
      expect(keys, `${locale}.json keys must match en.json`).toEqual(enKeys);
    }
  });

  it("ensures every translation value is non-empty and preserves all placeholder tokens", () => {
    for (const key of enKeys) {
      const enVal = en[key as keyof typeof en];
      expect(typeof enVal).toBe("string");
      expect(enVal.trim().length, `en.json[${key}]`).toBeGreaterThan(0);
      const expectedPlaceholders = extractPlaceholders(enVal);

      for (const locale of SUPPORTED_LOCALES) {
        const val = CATALOGS[locale][key];
        expect(typeof val, `${locale}.json[${key}]`).toBe("string");
        expect(val.trim().length, `${locale}.json[${key}] non-empty`).toBeGreaterThan(0);
        expect(
          extractPlaceholders(val),
          `${locale}.json[${key}] placeholders`
        ).toEqual(expectedPlaceholders);
      }
    }
  });

  it("interpolates named parameters and falls back cleanly on missing keys", () => {
    expect(
      translateFromCatalog("toast.autoSaveIntervalSet", "en", en, { seconds: 45 })
    ).toBe("Auto-save interval set to 45s");
    expect(
      translateFromCatalog("toast.autoSaveIntervalSet", "ja", ja, { seconds: 45 })
    ).toContain("45");

    const partialCatalog: TranslationCatalog = { "common.close": "Custom Close" };
    expect(translateFromCatalog("common.save", "my", partialCatalog)).toBe("Save");
    expect(
      translateFromCatalog(
        "nonexistent.testKey" as keyof typeof en,
        "en",
        partialCatalog
      )
    ).toBe("nonexistent.testKey");
  });

  it("resolves singular and plural forms via Intl.PluralRules across locales", () => {
    // English: count 1 -> _one, count 0/2/5 -> _other
    expect(translateFromCatalog("nodeToolbar.selectedCount", "en", en, { count: 1 })).toBe(
      "1 node selected"
    );
    expect(translateFromCatalog("nodeToolbar.selectedCount", "en", en, { count: 0 })).toBe(
      "0 nodes selected"
    );
    expect(translateFromCatalog("nodeToolbar.selectedCount", "en", en, { count: 5 })).toBe(
      "5 nodes selected"
    );

    // Zero / one / two / five across my, th, ja, zh-Hans (all use "other" in CLDR)
    for (const locale of ["my", "th", "ja", "zh-Hans"] as const) {
      for (const count of [0, 1, 2, 5]) {
        const res = translateFromCatalog(
          "ai.history.msgCount",
          locale,
          CATALOGS[locale],
          { count }
        );
        expect(res, `${locale} count=${count}`).toContain(String(count));
      }
    }
  });

  it("normalizes BCP-47 tags and detects initial locale cleanly", () => {
    expect(normalizeLocale("en-US")).toBe("en");
    expect(normalizeLocale("my-MM")).toBe("my");
    expect(normalizeLocale("th_TH")).toBe("th");
    expect(normalizeLocale("ja-JP")).toBe("ja");
    expect(normalizeLocale("zh-CN")).toBe("zh-Hans");
    expect(normalizeLocale("zh-SG")).toBe("zh-Hans");
    expect(normalizeLocale("zh-Hans-CN")).toBe("zh-Hans");
    expect(normalizeLocale("fr-FR")).toBeNull();

    expect(
      detectInitialLocale({
        storage: { getItem: () => "th" },
        languages: ["ja-JP", "en-US"],
        language: "en-US",
      })
    ).toBe("th");

    expect(
      detectInitialLocale({
        storage: { getItem: () => null },
        languages: ["fr-FR", "my-MM"],
        language: "en-US",
      })
    ).toBe("my");

    expect(
      detectInitialLocale({
        storage: { getItem: () => null },
        languages: ["es-ES"],
        language: "zh-CN",
      })
    ).toBe("zh-Hans");

    expect(
      detectInitialLocale({
        storage: {
          getItem: () => {
            throw new Error("SecurityError");
          },
        },
        languages: [],
        language: "de-DE",
      })
    ).toBe("en");
  });

  it("lazy-loads each non-English locale catalog asynchronously", async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const loaded = await loadLocaleCatalog(locale);
      expect(loaded["topbar.floating"]).toBe(CATALOGS[locale]["topbar.floating"]);
    }
  });

  it("maps backend API error codes and canonical server messages in active locale", () => {
    expect(translateApiError("TRIAL_EXHAUSTED", undefined, "en", en)).toContain(
      "free AI trials"
    );
    expect(translateApiError("TRIAL_EXHAUSTED", undefined, "ja", ja)).toBe(
      ja["errors.TRIAL_EXHAUSTED"]
    );
    expect(translateApiError("EMAIL_NOT_VERIFIED", undefined, "my", my)).toBe(
      my["errors.EMAIL_NOT_VERIFIED"]
    );
    expect(translateApiError("UPLOAD_TOO_LARGE", undefined, "th", th)).toBe(
      th["errors.UPLOAD_TOO_LARGE"]
    );
    expect(translateApiError("MANAGED_ADMIN_ONLY", undefined, "zh-Hans", zhHans)).toBe(
      zhHans["errors.MANAGED_ADMIN_ONLY"]
    );
    expect(
      translateApiError(undefined, "Account is suspended.", "ja", ja)
    ).toBe(ja["errors.ACCOUNT_SUSPENDED"]);
    expect(
      translateApiError("UNKNOWN_FUTURE_CODE", "Custom upstream msg", "en", en)
    ).toBe("Custom upstream msg");
    expect(translateApiError(undefined, undefined, "en", en)).toBe(en["errors.generic"]);
  });
});
