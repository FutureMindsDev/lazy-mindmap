import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Eye, Loader2, RefreshCw } from "lucide-react";
import type { LlmModelInfo } from "../../types/mindmap";
import { useI18n } from "../../i18n/I18nContext";
import { formatContextWindow } from "./formatters";

interface AiModelComboboxProps {
  id: string;
  value: string;
  onChange: (nextModel: string) => void;
  models: LlmModelInfo[];
  loading: boolean;
  source: "live" | "cache" | "fallback" | "idle";
  error: string | null;
  placeholder: string;
  onRefresh: () => void;
  disabled?: boolean;
}

export function AiModelCombobox({
  id,
  value,
  onChange,
  models,
  loading,
  source,
  error,
  placeholder,
  onRefresh,
  disabled = false,
}: AiModelComboboxProps) {
  const { t } = useI18n();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  useEffect(() => {
    if (!dropdownOpen) {
      setQuery("");
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [dropdownOpen]);

  const filteredModels = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return models;
    return models.filter(
      (m) =>
        m.id.toLowerCase().includes(needle) ||
        m.label.toLowerCase().includes(needle)
    );
  }, [models, query]);

  const trimmedValue = value.trim();
  const hasExactMatch = useMemo(
    () =>
      Boolean(
        trimmedValue &&
          models.some((m) => m.id.toLowerCase() === trimmedValue.toLowerCase())
      ),
    [models, trimmedValue]
  );
  const showCustomOption = Boolean(trimmedValue && !hasExactMatch);
  const totalOptions = filteredModels.length + (showCustomOption ? 1 : 0);

  useEffect(() => {
    setHighlightedIdx((prev) => {
      if (totalOptions <= 0) return -1;
      return Math.max(0, Math.min(prev, totalOptions - 1));
    });
  }, [totalOptions]);

  const selectModel = (modelId: string) => {
    onChange(modelId);
    setQuery("");
    setDropdownOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHighlightedIdx(0);
      } else if (totalOptions > 0) {
        setHighlightedIdx((prev) => (prev + 1) % totalOptions);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHighlightedIdx(Math.max(0, totalOptions - 1));
      } else if (totalOptions > 0) {
        setHighlightedIdx((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
      return;
    }
    if (e.key === "Enter" && dropdownOpen) {
      e.preventDefault();
      if (highlightedIdx >= 0 && highlightedIdx < filteredModels.length) {
        selectModel(filteredModels[highlightedIdx].id);
      } else if (showCustomOption && highlightedIdx === filteredModels.length) {
        selectModel(trimmedValue);
      } else {
        setDropdownOpen(false);
      }
      return;
    }
    if (e.key === "Escape" && dropdownOpen) {
      e.preventDefault();
      e.stopPropagation();
      setDropdownOpen(false);
    }
  };

  const activeDescendantId =
    dropdownOpen && highlightedIdx >= 0 && highlightedIdx < totalOptions
      ? `${listboxId}-opt-${highlightedIdx}`
      : undefined;

  return (
    <div className="mf-llm-combobox" ref={containerRef}>
      <div className="mf-llm-combobox-row">
        <div className="mf-llm-combobox-input-wrap">
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={dropdownOpen}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeDescendantId}
            value={value}
            disabled={disabled}
            placeholder={placeholder}
            autoComplete="off"
            onFocus={() => setDropdownOpen(true)}
            onClick={() => setDropdownOpen(true)}
            onChange={(e) => {
              const next = e.target.value;
              onChange(next);
              setQuery(next);
              setDropdownOpen(true);
              setHighlightedIdx(0);
            }}
            onKeyDown={handleKeyDown}
          />
          <button
            type="button"
            className="mf-llm-combobox-toggle"
            aria-label={dropdownOpen ? t("ai.models.hideList") : t("ai.models.showList")}
            aria-expanded={dropdownOpen}
            disabled={disabled}
            onClick={() => setDropdownOpen((v) => !v)}
          >
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="mf-btn"
          title={t("ai.models.refreshTitle")}
          aria-label={t("ai.models.refreshTitle")}
          disabled={disabled || loading}
          onClick={onRefresh}
        >
          {loading ? (
            <Loader2 size={14} className="mf-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={14} aria-hidden="true" />
          )}
        </button>
      </div>

      {dropdownOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={t("ai.models.availableAria")}
          className="mf-llm-combobox-listbox"
        >
          {filteredModels.length === 0 && !showCustomOption ? (
            <div className="mf-llm-combobox-empty">
              {loading ? t("ai.models.fetching") : t("ai.models.empty")}
            </div>
          ) : (
            <>
              {filteredModels.map((m, idx) => {
                const isSelected = m.id === trimmedValue;
                const isHighlighted = idx === highlightedIdx;
                const ctxLabel = formatContextWindow(m.contextWindow);
                return (
                  <button
                    key={m.id}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`mf-llm-combobox-option ${
                      isHighlighted ? "is-highlighted" : ""
                    } ${isSelected ? "is-selected" : ""}`}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectModel(m.id);
                    }}
                  >
                    <div className="mf-llm-combobox-main">
                      <span className="mf-llm-combobox-label">{m.label}</span>
                      {m.label !== m.id && (
                        <span className="mf-llm-combobox-id">{m.id}</span>
                      )}
                    </div>
                    <div className="mf-llm-combobox-meta">
                      {ctxLabel && (
                        <span className="mf-llm-combobox-badge">{ctxLabel}</span>
                      )}
                      {m.supportsVision && (
                        <span
                          className="mf-llm-combobox-badge"
                          title={t("ai.models.visionTitle")}
                        >
                          <Eye size={10} aria-hidden="true" /> {t("ai.models.vision")}
                        </span>
                      )}
                      {isSelected && <Check size={13} aria-hidden="true" />}
                    </div>
                  </button>
                );
              })}

              {showCustomOption && (
                <button
                  id={`${listboxId}-opt-${filteredModels.length}`}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className={`mf-llm-combobox-option ${
                    highlightedIdx === filteredModels.length ? "is-highlighted" : ""
                  }`}
                  onMouseEnter={() => setHighlightedIdx(filteredModels.length)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectModel(trimmedValue);
                  }}
                >
                  <div className="mf-llm-combobox-main">
                    <span className="mf-llm-combobox-label">
                      {t("ai.models.useCustom", { id: trimmedValue })}
                    </span>
                  </div>
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div
        className={`mf-llm-models-status ${
          source === "fallback" || source === "cache" ? "is-fallback" : ""
        }`}
        role="status"
      >
        {loading
          ? t("ai.models.fetchingLive")
          : source === "live"
          ? t("ai.models.liveLoaded", { count: models.length })
          : source === "cache"
          ? `${t("ai.models.usingCached", { count: models.length })}${
              error ? ` · ${error}` : ""
            }`
          : source === "fallback"
          ? `${t("ai.models.usingDefault", { model: models[0]?.id || placeholder })}${
              error ? ` · ${error}` : ""
            }`
          : t("ai.models.idleHint")}
      </div>
    </div>
  );
}
