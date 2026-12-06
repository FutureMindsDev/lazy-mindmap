import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Eye, Loader2, RefreshCw } from "lucide-react";
import type { LlmModelInfo } from "../../types/mindmap";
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
            aria-label={dropdownOpen ? "Hide model list" : "Show model list"}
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
          title="Refresh live models from provider"
          aria-label="Refresh live models from provider"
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
          aria-label="Available models"
          className="mf-llm-combobox-listbox"
        >
          {filteredModels.length === 0 && !showCustomOption ? (
            <div className="mf-llm-combobox-empty">
              {loading ? "Fetching models from provider…" : "No matching models found."}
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
                          title="Supports image / vision input"
                        >
                          <Eye size={10} aria-hidden="true" /> Vision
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
                      Use custom ID &ldquo;{trimmedValue}&rdquo;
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
          ? "Fetching live models from provider…"
          : source === "live"
          ? `${models.length} live model${models.length === 1 ? "" : "s"} loaded`
          : source === "cache"
          ? `Using ${models.length} cached model${models.length === 1 ? "" : "s"}${
              error ? ` · ${error}` : ""
            }`
          : source === "fallback"
          ? `Using default model (${models[0]?.id || placeholder})${
              error ? ` · ${error}` : ""
            }`
          : "Type a model ID or click Refresh to fetch live models"}
      </div>
    </div>
  );
}
