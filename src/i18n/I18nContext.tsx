import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  detectInitialLocale,
  EN_CATALOG,
  getCachedCatalog,
  loadLocaleCatalog,
  LOCALE_OPTIONS,
  persistLocale,
  setActiveLocaleCatalog,
  syncDocumentLang,
  translateApiError,
  translateFromCatalog,
  type AnyTranslationKey,
  type LocaleId,
  type LocaleOption,
  type TranslationCatalog,
  type TranslationParams,
} from "./index";

interface I18nContextValue {
  locale: LocaleId;
  setLocale: (next: LocaleId) => Promise<void>;
  isLoadingLocale: boolean;
  locales: ReadonlyArray<LocaleOption>;
  t: (key: AnyTranslationKey, params?: TranslationParams) => string;
  translateError: (code?: string | null, fallbackMessage?: string | null) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: async () => {},
  isLoadingLocale: false,
  locales: LOCALE_OPTIONS,
  t: (key, params) => translateFromCatalog(key, "en", EN_CATALOG, params),
  translateError: (code, fallback) => translateApiError(code, fallback, "en", EN_CATALOG),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleId>(() => {
    const initial = detectInitialLocale();
    syncDocumentLang(initial);
    const cached = getCachedCatalog(initial);
    setActiveLocaleCatalog(initial, cached);
    return initial;
  });

  const [catalog, setCatalog] = useState<TranslationCatalog>(() => getCachedCatalog(locale));
  const [isLoadingLocale, setIsLoadingLocale] = useState(false);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    syncDocumentLang(locale);
    setActiveLocaleCatalog(locale, catalog);
  }, [locale, catalog]);

  // Preload initial non-English locale catalog lazily
  useEffect(() => {
    if (locale === "en") return;
    const seq = ++loadSeqRef.current;
    let active = true;
    setIsLoadingLocale(true);
    void loadLocaleCatalog(locale).then((loaded) => {
      if (!active || seq !== loadSeqRef.current) return;
      setCatalog(loaded);
      setActiveLocaleCatalog(locale, loaded);
      setIsLoadingLocale(false);
    });
    return () => {
      active = false;
    };
  }, [locale]);

  const setLocale = useCallback(async (nextLocale: LocaleId) => {
    const seq = ++loadSeqRef.current;
    persistLocale(nextLocale);
    syncDocumentLang(nextLocale);

    if (nextLocale === "en") {
      setCatalog(EN_CATALOG);
      setActiveLocaleCatalog("en", EN_CATALOG);
      setLocaleState("en");
      setIsLoadingLocale(false);
      return;
    }

    setIsLoadingLocale(true);
    setLocaleState(nextLocale);
    const loaded = await loadLocaleCatalog(nextLocale);
    if (seq !== loadSeqRef.current) return;
    setCatalog(loaded);
    setActiveLocaleCatalog(nextLocale, loaded);
    setIsLoadingLocale(false);
  }, []);

  const tFn = useCallback(
    (key: AnyTranslationKey, params?: TranslationParams) =>
      translateFromCatalog(key, locale, catalog, params),
    [locale, catalog]
  );

  const translateErrorFn = useCallback(
    (code?: string | null, fallbackMessage?: string | null) =>
      translateApiError(code, fallbackMessage, locale, catalog),
    [locale, catalog]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      isLoadingLocale,
      locales: LOCALE_OPTIONS,
      t: tFn,
      translateError: translateErrorFn,
    }),
    [locale, setLocale, isLoadingLocale, tFn, translateErrorFn]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
