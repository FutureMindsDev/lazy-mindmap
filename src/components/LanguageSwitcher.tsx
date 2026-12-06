import { useId } from "react";
import { Globe, Loader2 } from "lucide-react";
import type { LocaleId } from "../i18n";
import { useI18n } from "../i18n/I18nContext";

interface LanguageSwitcherProps {
  onLocaleChanged?: (locale: LocaleId) => void;
}

export function LanguageSwitcher({ onLocaleChanged }: LanguageSwitcherProps) {
  const { locale, setLocale, isLoadingLocale, locales, t } = useI18n();
  const selectId = useId();

  return (
    <div className="mf-menu-row mf-language-row">
      <label htmlFor={selectId} className="mf-menu-label mf-language-label">
        <Globe size={13} aria-hidden="true" />
        <span>{t("menu.language")}</span>
        {isLoadingLocale && <Loader2 size={12} className="mf-spin" aria-hidden="true" />}
      </label>
      <select
        id={selectId}
        aria-label={t("menu.languageAria")}
        className="mf-select mf-language-select"
        value={locale}
        onChange={(e) => {
          const next = e.target.value as LocaleId;
          void setLocale(next);
          onLocaleChanged?.(next);
        }}
      >
        {locales.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.nativeLabel}
          </option>
        ))}
      </select>
    </div>
  );
}
