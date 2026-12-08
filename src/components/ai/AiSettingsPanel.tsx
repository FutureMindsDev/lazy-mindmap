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
import { useI18n } from "../../i18n/I18nContext";
import { AiModelCombobox } from "./AiModelCombobox";

interface AiSettingsPanelProps {
  account: UserAccountState;
  draftConfig: LlmConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<LlmConfig>>;
  isUsingByok: boolean;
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
  isUsingByok,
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
  const { t } = useI18n();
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
  const isTrialReady = Boolean(
    account.authenticated &&
      !isAdminManaged &&
      (account.user?.emailVerified || !account.firebaseConfigured) &&
      (account.trial?.remaining ?? 0) > 0
  );

  return (
    <div className="mf-llm-settings-view" role="region" aria-label={t("ai.settings.aria")}>
      <div className="mf-llm-key-header">
        <div className="mf-llm-key-title">
          <Lock size={14} aria-hidden="true" />
          <span>{t("ai.settings.title")}</span>
        </div>
        <button type="button" className="mf-chip-btn" onClick={onBackToChat}>
          <ArrowLeft size={12} aria-hidden="true" /> {t("ai.settings.backToChat")}
        </button>
      </div>

      {/* Access Mode Tabs */}
      <div className="mf-llm-mode-tabs" role="tablist" aria-label={t("ai.settings.modeAria")}>
        <button
          type="button"
          role="tab"
          aria-selected={!isDraftByok}
          className={`mf-chip-btn ${!isDraftByok ? "is-active" : ""}`}
          onClick={() => onSwitchMode("managed")}
        >
          <Sparkles size={14} aria-hidden="true" />{" "}
          {account.isAdmin ? t("ai.settings.adminAiTab") : t("ai.settings.freeTrialTab")}
          {!isUsingByok && (
            <Check size={12} className="mf-llm-mode-tab-check" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isDraftByok}
          className={`mf-chip-btn ${isDraftByok ? "is-active" : ""}`}
          onClick={() => onSwitchMode("byok")}
        >
          <KeyRound size={14} aria-hidden="true" /> {t("ai.settings.byokTab")}
          {isUsingByok && (
            <Check size={12} className="mf-llm-mode-tab-check" aria-hidden="true" />
          )}
        </button>
      </div>

      {!isDraftByok ? (
        <div className="mf-llm-managed-card">
          {!account.authenticated ? (
            <>
              <p className="mf-llm-key-notice">
                {t("ai.settings.guestNotice", { count: account.aiLimits.maxTrialCount })}
              </p>
              <div className="mf-inline-actions">
                <button type="button" className="mf-btn mf-btn-primary" onClick={onOpenAuth}>
                  {t("auth.signInTitle")}
                </button>
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={() => onSwitchMode("byok")}
                >
                  {t("ai.settings.useByokInstead")}
                </button>
              </div>
            </>
          ) : isAdminManaged ? (
            <>
              <div className="mf-llm-active-status">
                <Check size={13} aria-hidden="true" />
                <span>
                  {t("ai.settings.activeBadge")} · {t("ai.settings.adminAiTab")}
                </span>
              </div>
              <p className="mf-llm-key-notice is-ready">
                {t("ai.settings.adminNotice", {
                  provider:
                    LLM_PROVIDER_META[account.aiLimits.managedProvider || "gemini"]?.label ||
                    account.aiLimits.managedProvider ||
                    "Google Gemini",
                  model: account.aiLimits.managedModel,
                })}
              </p>
              <div className="mf-inline-actions">
                <button type="button" className="mf-btn mf-btn-primary" onClick={onBackToChat}>
                  {t("ai.settings.continueToChat")}
                </button>
              </div>
            </>
          ) : (
            <>
              {isTrialReady && (
                <div className="mf-llm-active-status">
                  <Check size={13} aria-hidden="true" />
                  <span>
                    {t("ai.settings.activeBadge")} · {t("ai.settings.freeTrialTab")}
                  </span>
                </div>
              )}
              <p className={`mf-llm-key-notice ${isTrialReady ? "is-ready" : ""}`}>
                {t("ai.settings.trialNotice", {
                  remaining: account.trial?.remaining ?? 0,
                  limit: account.aiLimits.maxTrialCount,
                  provider:
                    LLM_PROVIDER_META[account.aiLimits.trialProvider || "gemini"]?.label ||
                    account.aiLimits.trialProvider ||
                    "Google Gemini",
                  model: account.aiLimits.trialModel,
                })}
              </p>
              <div className="mf-inline-actions">
                {isTrialReady ? (
                  <>
                    <button
                      type="button"
                      className="mf-btn mf-btn-primary"
                      onClick={onBackToChat}
                    >
                      {t("ai.settings.continueToChat")}
                    </button>
                    <button
                      type="button"
                      className="mf-btn"
                      onClick={() => onSwitchMode("byok")}
                    >
                      <KeyRound size={14} aria-hidden="true" /> {t("ai.settings.switchToByok")}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="mf-btn mf-btn-primary"
                      onClick={() => onSwitchMode("byok")}
                    >
                      <KeyRound size={14} aria-hidden="true" /> {t("ai.settings.switchToByok")}
                    </button>
                    {(account.trial?.remaining ?? 0) <= 0 && onRequestQuotaIncrease && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={() => onRequestQuotaIncrease("ai")}
                      >
                        {t("ai.chat.requestQuota")}
                      </button>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          {settingsFeedback && (
            <p className="mf-help-text mf-llm-mode-feedback" role="status">
              {settingsFeedback}
            </p>
          )}
        </div>
      ) : (
        <form className="mf-llm-settings-form" onSubmit={(e) => void onSaveConfig(e)}>
          <div className="mf-llm-storage-toggle" role="radiogroup" aria-label={t("ai.settings.storageAria")}>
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
              <ShieldCheck size={12} aria-hidden="true" /> {t("ai.settings.vaultLabel")}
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
              <Lock size={12} aria-hidden="true" /> {t("ai.settings.ramLabel")}
            </button>
          </div>

          <p className="mf-help-text" style={{ margin: 0 }}>
            {draftConfig.byokStorage === "session"
              ? t("ai.settings.ramDesc")
              : account.byok?.configured
              ? t("ai.settings.vaultSavedDesc", { hint: account.byok.keyHint || "" })
              : t("ai.settings.vaultUnsavedDesc")}
          </p>

          <div className="mf-llm-field">
            <label htmlFor={providerSelectId}>{t("ai.settings.provider")}</label>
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
            <label htmlFor={modelInputId}>{t("ai.settings.model")}</label>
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
              {draftConfig.byokStorage !== "session" && account.byok?.configured
                ? t("ai.settings.apiKeySaved", { hint: account.byok.keyHint || "" })
                : t("ai.settings.apiKey")}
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
                    ? t("ai.settings.rotateKeyPlaceholder")
                    : providerMeta.keyPlaceholder
                }
                autoComplete="off"
              />
              <button
                type="button"
                className="mf-btn"
                aria-label={showKey ? t("ai.settings.hideKey") : t("ai.settings.showKey")}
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
                <span>{t("common.save")}</span>
              </button>
              {draftConfig.byokStorage !== "session" && account.byok?.configured && (
                <button
                  type="button"
                  className="mf-btn"
                  title={t("ai.settings.deleteVaultKey")}
                  aria-label={t("ai.settings.deleteVaultKey")}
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
              {t("ai.settings.advanced")}
            </summary>
            <div className="mf-llm-advanced-body">
              <div className="mf-llm-field">
                <label htmlFor={baseUrlInputId}>
                  {draftConfig.provider === "custom"
                    ? t("ai.settings.customBaseUrl")
                    : t("ai.settings.providerBaseUrl")}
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
                  <label htmlFor={tempInputId}>{t("ai.settings.temperature")}</label>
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
                        {t("common.reset")}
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
                <label htmlFor={sysPromptId}>{t("ai.settings.customInstructions")}</label>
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
                  placeholder={t("ai.settings.customInstructionsPlaceholder")}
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
