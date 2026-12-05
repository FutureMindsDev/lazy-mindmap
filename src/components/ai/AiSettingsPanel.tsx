import { useId, useState, type FormEvent, type RefObject } from "react";
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  LlmConfig,
  LlmModelInfo,
  LlmProviderId,
  UserAccountState,
} from "../../types/mindmap";
import { LLM_PROVIDER_IDS, LLM_PROVIDER_META } from "../../utils/llmMindMapAgent";
import { AiModelCombobox } from "./AiModelCombobox";

interface AiSettingsPanelProps {
  account: UserAccountState;
  draftConfig: LlmConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<LlmConfig>>;
  isDraftByok: boolean;
  isAdminManaged: boolean;
  savingSettings: boolean;
  settingsFeedback: string | null;
  liveModels: LlmModelInfo[];
  modelsLoading: boolean;
  modelsSource: "live" | "cache" | "fallback" | "idle";
  modelsError: string | null;
  apiKeyInputRef: RefObject<HTMLInputElement | null>;
  onSwitchMode: (mode: "managed" | "byok") => void;
  onSaveConfig: (e?: FormEvent) => Promise<void>;
  onDeleteVaultKey: () => Promise<void>;
  onRefreshModels: () => void;
  onOpenAuth: () => void;
  onRequestQuotaIncrease?: (kind: "ai" | "photo") => void;
  onBackToChat: () => void;
}

export function AiSettingsPanel({
  account,
  draftConfig,
  setDraftConfig,
  isDraftByok,
  isAdminManaged,
  savingSettings,
  settingsFeedback,
  liveModels,
  modelsLoading,
  modelsSource,
  modelsError,
  apiKeyInputRef,
  onSwitchMode,
  onSaveConfig,
  onDeleteVaultKey,
  onRefreshModels,
  onOpenAuth,
  onRequestQuotaIncrease,
  onBackToChat,
}: AiSettingsPanelProps) {
  const [showKey, setShowKey] = useState(false);

  const providerSelectId = useId();
  const modelInputId = useId();
  const apiKeyInputId = useId();
  const baseUrlInputId = useId();
  const tempInputId = useId();
  const sysPromptId = useId();

  const providerMeta = LLM_PROVIDER_META[draftConfig.provider];
  const temperature =
    typeof draftConfig.temperature === "number" && Number.isFinite(draftConfig.temperature)
      ? draftConfig.temperature
      : 0.2;

  return (
    <div className="mf-llm-settings-view" role="region" aria-label="AI settings">
      <div className="mf-llm-key-header">
        <div className="mf-llm-key-title">
          <Lock size={14} aria-hidden="true" />
          <span>AI Settings</span>
        </div>
        <button type="button" className="mf-chip-btn" onClick={onBackToChat}>
          <ArrowLeft size={12} aria-hidden="true" /> Back to Chat
        </button>
      </div>

      {/* Access Mode Tabs */}
      <div className="mf-llm-mode-tabs" role="tablist" aria-label="AI access mode">
        <button
          type="button"
          role="tab"
          aria-selected={!isDraftByok}
          className={`mf-chip-btn ${!isDraftByok ? "is-active" : ""}`}
          onClick={() => onSwitchMode("managed")}
        >
          <Sparkles size={14} aria-hidden="true" /> {account.isAdmin ? "Admin AI" : "Free Trial"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isDraftByok}
          className={`mf-chip-btn ${isDraftByok ? "is-active" : ""}`}
          onClick={() => onSwitchMode("byok")}
        >
          <KeyRound size={14} aria-hidden="true" /> BYOK (Free)
        </button>
      </div>

      {!isDraftByok ? (
        <div className="mf-llm-managed-card">
          {!account.authenticated ? (
            <>
              <p className="mf-llm-key-notice">
                Guests get unlimited free mind mapping. Sign in (Email or Google) to try AI{" "}
                {account.aiLimits.maxTrialCount} times for free, or switch to{" "}
                <strong>BYOK</strong> to use your own API key.
              </p>
              <div className="mf-inline-actions">
                <button type="button" className="mf-btn mf-btn-primary" onClick={onOpenAuth}>
                  Sign In / Create Account
                </button>
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={() => onSwitchMode("byok")}
                >
                  Use BYOK Instead
                </button>
              </div>
            </>
          ) : isAdminManaged ? (
            <p className="mf-llm-key-notice">
              <strong>Admin · Unlimited</strong> · Provider:{" "}
              <code>
                {LLM_PROVIDER_META[account.aiLimits.managedProvider || "gemini"]?.label ||
                  account.aiLimits.managedProvider ||
                  "Google Gemini"}
              </code>{" "}
              · Model: <code>{account.aiLimits.managedModel}</code> · Unlimited AI usage (no daily
              or monthly limits).
            </p>
          ) : (
            <>
              <p className="mf-llm-key-notice">
                Free trial: <strong>{account.trial?.remaining ?? 0}</strong> of{" "}
                {account.aiLimits.maxTrialCount} left (
                {LLM_PROVIDER_META[account.aiLimits.trialProvider || "gemini"]?.label ||
                  account.aiLimits.trialProvider ||
                  "Google Gemini"}{" "}
                · <code>{account.aiLimits.trialModel}</code>). Switch to free{" "}
                <strong>BYOK</strong> anytime to use your own API key with no limits from
                LazyMindmap.
              </p>
              <div className="mf-inline-actions">
                <button
                  type="button"
                  className="mf-btn mf-btn-primary"
                  onClick={() => onSwitchMode("byok")}
                >
                  <KeyRound size={14} aria-hidden="true" /> Switch to Free BYOK
                </button>
                {(account.trial?.remaining ?? 0) <= 0 && onRequestQuotaIncrease && (
                  <button
                    type="button"
                    className="mf-chip-btn"
                    onClick={() => onRequestQuotaIncrease("ai")}
                  >
                    Request Higher Quota
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <form className="mf-llm-settings-form" onSubmit={(e) => void onSaveConfig(e)}>
          <div className="mf-llm-storage-toggle" role="radiogroup" aria-label="BYOK key storage">
            <button
              type="button"
              role="radio"
              aria-checked={draftConfig.byokStorage !== "session"}
              className={`mf-chip-btn ${
                draftConfig.byokStorage !== "session" ? "is-active" : ""
              }`}
              onClick={() =>
                setDraftConfig((prev) => ({
                  ...prev,
                  mode: "byok_vault",
                  byokStorage: "vault",
                }))
              }
            >
              <ShieldCheck size={12} aria-hidden="true" /> Encrypted Cloud Vault
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={draftConfig.byokStorage === "session"}
              className={`mf-chip-btn ${
                draftConfig.byokStorage === "session" ? "is-active" : ""
              }`}
              onClick={() =>
                setDraftConfig((prev) => ({
                  ...prev,
                  mode: "byok_session",
                  byokStorage: "session",
                }))
              }
            >
              <Lock size={12} aria-hidden="true" /> Session-Only (RAM)
            </button>
          </div>

          <p className="mf-help-text" style={{ margin: 0 }}>
            {draftConfig.byokStorage === "session"
              ? "RAM-only key vanishes on tab close and never touches localStorage or our database."
              : account.byok?.configured
              ? `Vaulted key (${account.byok.keyHint}) is AES-256-GCM encrypted on the server.`
              : "AES-256-GCM encrypted on the server (never stored in localStorage)."}
          </p>

          <div className="mf-llm-field">
            <label htmlFor={providerSelectId}>Provider</label>
            <select
              id={providerSelectId}
              className="mf-select"
              value={draftConfig.provider}
              onChange={(e) => {
                const nextProv = e.target.value as LlmProviderId;
                setDraftConfig((prev) => ({
                  ...prev,
                  provider: nextProv,
                  model: LLM_PROVIDER_META[nextProv].defaultModel,
                }));
              }}
            >
              {LLM_PROVIDER_IDS.map((pid) => (
                <option key={pid} value={pid}>
                  {LLM_PROVIDER_META[pid].label}
                </option>
              ))}
            </select>
          </div>

          <div className="mf-llm-field">
            <label htmlFor={modelInputId}>Model</label>
            <AiModelCombobox
              id={modelInputId}
              value={draftConfig.model}
              onChange={(nextModel) =>
                setDraftConfig((prev) => ({ ...prev, model: nextModel }))
              }
              models={liveModels}
              loading={modelsLoading}
              source={modelsSource}
              error={modelsError}
              placeholder={providerMeta.defaultModel}
              onRefresh={onRefreshModels}
            />
          </div>

          <div className="mf-llm-field">
            <label htmlFor={apiKeyInputId}>
              API Key{" "}
              {draftConfig.byokStorage !== "session" && account.byok?.configured
                ? `(Saved: ${account.byok.keyHint})`
                : ""}
            </label>
            <div className="mf-llm-key-input-row">
              <input
                ref={apiKeyInputRef}
                id={apiKeyInputId}
                type={showKey ? "text" : "password"}
                value={draftConfig.apiKey}
                onChange={(e) =>
                  setDraftConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                }
                placeholder={
                  draftConfig.byokStorage !== "session" && account.byok?.configured
                    ? "Enter new key to rotate (or leave blank to keep)"
                    : providerMeta.keyPlaceholder
                }
                autoComplete="off"
              />
              <button
                type="button"
                className="mf-btn"
                aria-label={showKey ? "Hide API key" : "Show API key"}
                onClick={() => setShowKey((s) => !s)}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button type="submit" className="mf-btn mf-btn-primary" disabled={savingSettings}>
                {savingSettings ? (
                  <Loader2 size={14} className="mf-spin" aria-hidden="true" />
                ) : (
                  <Check size={14} aria-hidden="true" />
                )}
                <span>Save</span>
              </button>
              {draftConfig.byokStorage !== "session" && account.byok?.configured && (
                <button
                  type="button"
                  className="mf-btn"
                  title="Delete vaulted key"
                  aria-label="Delete vaulted key"
                  disabled={savingSettings}
                  onClick={() => void onDeleteVaultKey()}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Progressive Disclosure for Advanced Tuning */}
          <details
            className="mf-llm-advanced-details"
            open={draftConfig.provider === "custom" ? true : undefined}
          >
            <summary className="mf-llm-advanced-summary">
              Advanced tuning &amp; endpoint
            </summary>
            <div className="mf-llm-advanced-body">
              <div className="mf-llm-field">
                <label htmlFor={baseUrlInputId}>
                  {draftConfig.provider === "custom"
                    ? "Custom Base URL (HTTPS only)"
                    : "Provider Base URL"}
                </label>
                {draftConfig.provider === "custom" ? (
                  <input
                    id={baseUrlInputId}
                    type="url"
                    value={draftConfig.baseUrl || ""}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
                    }
                    placeholder={providerMeta.baseUrlPlaceholder || "https://api.example.com/v1"}
                  />
                ) : (
                  <input
                    id={baseUrlInputId}
                    type="url"
                    readOnly
                    value={providerMeta.defaultBaseUrl || ""}
                    aria-readonly="true"
                  />
                )}
              </div>

              <div className="mf-llm-field">
                <div className="mf-llm-range-header">
                  <label htmlFor={tempInputId}>Temperature</label>
                  <div className="mf-llm-range-actions">
                    <span className="mf-llm-range-value">{temperature.toFixed(1)}</span>
                    {Math.abs(temperature - 0.2) > 0.01 && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={() =>
                          setDraftConfig((prev) => ({ ...prev, temperature: 0.2 }))
                        }
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id={tempInputId}
                  type="range"
                  min={0}
                  max={draftConfig.provider === "anthropic" ? 1 : 2}
                  step={0.1}
                  value={
                    draftConfig.provider === "anthropic"
                      ? Math.min(1, temperature)
                      : temperature
                  }
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      temperature: Number(e.target.value),
                    }))
                  }
                />
              </div>

              <div className="mf-llm-field">
                <label htmlFor={sysPromptId}>Custom System Instructions (optional)</label>
                <textarea
                  id={sysPromptId}
                  rows={3}
                  className="mf-llm-textarea"
                  value={draftConfig.systemPromptOverride || ""}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      systemPromptOverride: e.target.value,
                    }))
                  }
                  placeholder="Optional extra tone, language, or formatting rules appended to the mind-map prompt…"
                />
              </div>
            </div>
          </details>

          {settingsFeedback && (
            <p className="mf-help-text" role="status">
              {settingsFeedback}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
