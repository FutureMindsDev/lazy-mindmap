import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type {
  AdminAiConfig,
  AdminOverview,
  AdminUserRow,
  LlmModelInfo,
  LlmProviderId,
  PaginatedResponse,
} from "../types/mindmap";
import {
  fetchAdminAiConfig,
  fetchAdminOverview,
  fetchAdminUsers,
  patchAdminUser,
  saveAdminAiConfig,
  testAdminAiKey,
} from "../utils/accountApi";
import {
  fetchLiveModelsWithFallback,
  getProviderFallbackModels,
  LLM_PROVIDER_IDS,
  LLM_PROVIDER_META,
} from "../utils/llmMindMapAgent";
import { AiModelCombobox } from "./ai/AiModelCombobox";
import { NativeDialog } from "./NativeDialog";
import { useI18n } from "../i18n/I18nContext";

type AdminTab = "users" | "ai";

interface AdminDashboardModalProps {
  open: boolean;
  onClose: () => void;
  onRefreshAccount: () => Promise<unknown>;
  onAnnounce: (msg: string) => void;
}

interface SectionModelsState {
  models: LlmModelInfo[];
  loading: boolean;
  source: "live" | "cache" | "fallback" | "idle";
  error: string | null;
}

export function AdminDashboardModal({
  open,
  onClose,
  onRefreshAccount,
  onAnnounce,
}: AdminDashboardModalProps) {
  const { t, translateError } = useI18n();
  const [tab, setTab] = useState<AdminTab>("users");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Users pagination & filters
  const [usersData, setUsersData] = useState<PaginatedResponse<AdminUserRow> | null>(null);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(10);
  const [usersSearch, setUsersSearch] = useState("");
  const [usersRoleFilter, setUsersRoleFilter] = useState("all");
  const [usersStatusFilter, setUsersStatusFilter] = useState("all");
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Admin Managed AI section state
  const [aiConfig, setAiConfig] = useState<AdminAiConfig | null>(null);
  const [managedProvider, setManagedProvider] = useState<LlmProviderId>("gemini");
  const [managedModel, setManagedModel] = useState(LLM_PROVIDER_META.gemini.defaultModel);
  const [managedBaseUrl, setManagedBaseUrl] = useState("");
  const [managedTemperature, setManagedTemperature] = useState(0.2);
  const [managedSystemPromptOverride, setManagedSystemPromptOverride] = useState("");
  const [managedApiKeyInput, setManagedApiKeyInput] = useState("");
  const [showManagedKey, setShowManagedKey] = useState(false);
  const [monthlyQuota, setMonthlyQuota] = useState(150);
  const [dailyQuota, setDailyQuota] = useState(15);

  // Free Trial AI section state
  const [trialProvider, setTrialProvider] = useState<LlmProviderId>("gemini");
  const [trialModel, setTrialModel] = useState(LLM_PROVIDER_META.gemini.defaultModel);
  const [trialBaseUrl, setTrialBaseUrl] = useState("");
  const [trialTemperature, setTrialTemperature] = useState(0.2);
  const [trialSystemPromptOverride, setTrialSystemPromptOverride] = useState("");
  const [trialApiKeyInput, setTrialApiKeyInput] = useState("");
  const [showTrialKey, setShowTrialKey] = useState(false);
  const [maxTrialCount, setMaxTrialCount] = useState(3);

  const [savingAi, setSavingAi] = useState(false);
  const [testingTarget, setTestingTarget] = useState<"managed" | "trial" | null>(null);

  // Memory-only live model discovery state per section (never persisted to localStorage)
  const managedModelCacheRef = useRef<Map<string, LlmModelInfo[]>>(new Map());
  const trialModelCacheRef = useRef<Map<string, LlmModelInfo[]>>(new Map());
  const managedAbortRef = useRef<AbortController | null>(null);
  const trialAbortRef = useRef<AbortController | null>(null);

  const [managedModelsState, setManagedModelsState] = useState<SectionModelsState>(() => ({
    models: getProviderFallbackModels("gemini"),
    loading: false,
    source: "idle",
    error: null,
  }));
  const [trialModelsState, setTrialModelsState] = useState<SectionModelsState>(() => ({
    models: getProviderFallbackModels("gemini"),
    loading: false,
    source: "idle",
    error: null,
  }));

  const usersCaptionId = useId();
  const managedSectionId = useId();
  const trialSectionId = useId();
  const managedProviderId = useId();
  const managedModelId = useId();
  const managedKeyId = useId();
  const managedBaseUrlId = useId();
  const managedTempId = useId();
  const managedPromptId = useId();
  const trialProviderId = useId();
  const trialModelId = useId();
  const trialKeyId = useId();
  const trialBaseUrlId = useId();
  const trialTempId = useId();
  const trialPromptId = useId();

  const loadOverview = useCallback(async () => {
    try {
      const ov = await fetchAdminOverview();
      setOverview(ov);
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errLoadOverview")
        )
      );
    }
  }, [t, translateError]);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setError(null);
    try {
      const res = await fetchAdminUsers({
        page: usersPage,
        pageSize: usersPageSize,
        search: usersSearch,
        role: usersRoleFilter,
        status: usersStatusFilter,
      });
      setUsersData(res);
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errLoadUsers")
        )
      );
    } finally {
      setLoadingUsers(false);
    }
  }, [usersPage, usersPageSize, usersSearch, usersRoleFilter, usersStatusFilter, t, translateError]);

  const applyAiConfigToState = useCallback((cfg: AdminAiConfig) => {
    setAiConfig(cfg);
    const mp: LlmProviderId =
      cfg.managedProvider && cfg.managedProvider in LLM_PROVIDER_META
        ? cfg.managedProvider
        : "gemini";
    const tp: LlmProviderId =
      cfg.trialProvider && cfg.trialProvider in LLM_PROVIDER_META
        ? cfg.trialProvider
        : "gemini";
    setManagedProvider(mp);
    setManagedModel(cfg.managedModel || LLM_PROVIDER_META[mp].defaultModel);
    setManagedBaseUrl(cfg.managedBaseUrl || "");
    setManagedTemperature(
      typeof cfg.managedTemperature === "number" ? cfg.managedTemperature : 0.2
    );
    setManagedSystemPromptOverride(cfg.managedSystemPromptOverride || "");

    setTrialProvider(tp);
    setTrialModel(cfg.trialModel || LLM_PROVIDER_META[tp].defaultModel);
    setTrialBaseUrl(cfg.trialBaseUrl || "");
    setTrialTemperature(typeof cfg.trialTemperature === "number" ? cfg.trialTemperature : 0.2);
    setTrialSystemPromptOverride(cfg.trialSystemPromptOverride || "");

    setMonthlyQuota(cfg.monthlyQuota);
    setDailyQuota(cfg.dailyQuota);
    setMaxTrialCount(cfg.maxTrialCount);
  }, []);

  const loadAiConfig = useCallback(async () => {
    try {
      const cfg = await fetchAdminAiConfig();
      applyAiConfigToState(cfg);
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errLoadAi")
        )
      );
    }
  }, [applyAiConfigToState, t, translateError]);

  useEffect(() => {
    if (!open) return;
    void loadOverview();
    void loadAiConfig();
  }, [open, loadOverview, loadAiConfig]);

  useEffect(() => {
    if (!open) return;
    if (tab === "users") void loadUsers();
  }, [open, tab, loadUsers]);

  const fetchSectionModels = useCallback(
    async (target: "managed" | "trial") => {
      const isTrial = target === "trial";
      const abortRef = isTrial ? trialAbortRef : managedAbortRef;
      const cacheRef = isTrial ? trialModelCacheRef : managedModelCacheRef;
      const setModelsState = isTrial ? setTrialModelsState : setManagedModelsState;
      const provider = isTrial ? trialProvider : managedProvider;
      const baseUrl = isTrial ? trialBaseUrl : managedBaseUrl;
      const typedKey = (isTrial ? trialApiKeyInput : managedApiKeyInput).trim();

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setModelsState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const result = await fetchLiveModelsWithFallback(
          {
            provider,
            mode: "managed",
            adminTarget: target,
            apiKey: typedKey || undefined,
            baseUrl: provider === "custom" ? baseUrl : undefined,
            signal: controller.signal,
          },
          cacheRef.current
        );
        if (controller.signal.aborted) return;
        setModelsState({
          models: result.models,
          loading: false,
          source: result.source,
          error: result.error || null,
        });
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        if (!controller.signal.aborted) {
          setModelsState({
            models: getProviderFallbackModels(provider),
            loading: false,
            source: "fallback",
            error: translateError(
              (err as { code?: string })?.code,
              err instanceof Error ? err.message : t("admin.errLoadModels")
            ),
          });
        }
      }
    },
    [
      trialProvider,
      managedProvider,
      trialBaseUrl,
      managedBaseUrl,
      trialApiKeyInput,
      managedApiKeyInput,
      t,
      translateError,
    ]
  );

  const fetchManagedRef = useRef(() => fetchSectionModels("managed"));
  fetchManagedRef.current = () => fetchSectionModels("managed");
  const fetchTrialRef = useRef(() => fetchSectionModels("trial"));
  fetchTrialRef.current = () => fetchSectionModels("trial");

  // Fetch live models for Managed AI whenever the AI tab opens or managedProvider/config changes
  useEffect(() => {
    if (!open || tab !== "ai") {
      managedAbortRef.current?.abort();
      return;
    }
    void fetchManagedRef.current();
    return () => managedAbortRef.current?.abort();
  }, [open, tab, managedProvider, aiConfig?.hasManagedKey, aiConfig?.managedProvider]);

  // Fetch live models for Free Trial AI whenever the AI tab opens or trialProvider/config changes
  useEffect(() => {
    if (!open || tab !== "ai") {
      trialAbortRef.current?.abort();
      return;
    }
    void fetchTrialRef.current();
    return () => trialAbortRef.current?.abort();
  }, [open, tab, trialProvider, aiConfig?.hasTrialKey, aiConfig?.trialProvider]);

  const handleUserAction = async (
    uid: string,
    payload: Parameters<typeof patchAdminUser>[1],
    label: string
  ) => {
    setError(null);
    setNotice(null);
    try {
      await patchAdminUser(uid, payload);
      setNotice(label);
      onAnnounce(label);
      await Promise.all([loadUsers(), loadOverview(), onRefreshAccount()]);
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errUpdateUser")
        )
      );
    }
  };

  const handleSaveAiConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveAdminAiConfig({
        managedProvider,
        managedModel: managedModel.trim() || LLM_PROVIDER_META[managedProvider].defaultModel,
        managedBaseUrl: managedProvider === "custom" ? managedBaseUrl.trim() : "",
        managedTemperature,
        managedSystemPromptOverride: managedSystemPromptOverride.trim(),
        trialProvider,
        trialModel: trialModel.trim() || LLM_PROVIDER_META[trialProvider].defaultModel,
        trialBaseUrl: trialProvider === "custom" ? trialBaseUrl.trim() : "",
        trialTemperature,
        trialSystemPromptOverride: trialSystemPromptOverride.trim(),
        monthlyQuota,
        dailyQuota,
        maxTrialCount,
        managedApiKey: managedApiKeyInput.trim() || undefined,
        trialApiKey: trialApiKeyInput.trim() || undefined,
      });
      applyAiConfigToState(res.config);
      setManagedApiKeyInput("");
      setTrialApiKeyInput("");
      setNotice(t("admin.noticeSavedAi"));
      onAnnounce(t("admin.toastSavedAi"));
      await onRefreshAccount();
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errSaveAi")
        )
      );
    } finally {
      setSavingAi(false);
    }
  };

  const handleClearKey = async (target: "managed" | "trial") => {
    setSavingAi(true);
    setError(null);
    try {
      const res = await saveAdminAiConfig(
        target === "managed" ? { clearManagedKey: true } : { clearTrialKey: true }
      );
      applyAiConfigToState(res.config);
      setNotice(t("admin.noticeClearedKey", { target }));
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errClearKey")
        )
      );
    } finally {
      setSavingAi(false);
    }
  };

  const handleTestKey = async (target: "managed" | "trial") => {
    setTestingTarget(target);
    setError(null);
    setNotice(null);
    const provider = target === "managed" ? managedProvider : trialProvider;
    const baseUrl = target === "managed" ? managedBaseUrl : trialBaseUrl;
    const temperature = target === "managed" ? managedTemperature : trialTemperature;
    try {
      const res = await testAdminAiKey({
        target,
        provider,
        baseUrl: provider === "custom" ? baseUrl.trim() : undefined,
        apiKey: (target === "managed" ? managedApiKeyInput : trialApiKeyInput).trim() || undefined,
        model: (target === "managed" ? managedModel : trialModel).trim() || undefined,
        temperature,
      });
      const label = LLM_PROVIDER_META[res.provider || provider]?.label || provider;
      setNotice(
        t("admin.noticeTestPassed", {
          provider: label,
          target,
          model: res.model,
          reply: res.reply,
        })
      );
    } catch (err) {
      setError(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("admin.errTestKey")
        )
      );
    } finally {
      setTestingTarget(null);
    }
  };

  const usersTableVars = {
    "--label-2": JSON.stringify(t("admin.colTrials")),
    "--label-3": JSON.stringify(t("admin.colMonthlyAi")),
    "--label-4": JSON.stringify(t("admin.colSignals")),
    "--label-5": JSON.stringify(t("admin.colStatus")),
    "--label-6": JSON.stringify(t("admin.colActions")),
  } as CSSProperties;

  const managedProviderMeta = LLM_PROVIDER_META[managedProvider];
  const trialProviderMeta = LLM_PROVIDER_META[trialProvider];

  return (
    <NativeDialog open={open} onClose={onClose} title={t("admin.title")} maxWidth="1040px">
      <div className="mf-admin-wrap">
        {overview && (
          <div className="mf-admin-kpis">
            <div className="mf-kpi-card">
              <span>{t("admin.totalUsers")}</span>
              <strong>{overview.totalUsers}</strong>
            </div>
            <div className="mf-kpi-card">
              <span>{t("admin.trialsUsed")}</span>
              <strong>{overview.totalTrialsUsed}</strong>
            </div>
            <div className="mf-kpi-card">
              <span>{t("admin.monthlyCalls")}</span>
              <strong>{overview.monthlyManagedCalls}</strong>
            </div>
          </div>
        )}

        <div className="mf-admin-tabs" role="tablist" aria-label={t("admin.sectionsAria")}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "users"}
            className={`mf-chip-btn ${tab === "users" ? "is-active" : ""}`}
            onClick={() => setTab("users")}
          >
            <Users size={14} aria-hidden="true" /> {t("admin.tabUsers")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "ai"}
            className={`mf-chip-btn ${tab === "ai" ? "is-active" : ""}`}
            onClick={() => setTab("ai")}
          >
            <Sparkles size={14} aria-hidden="true" /> {t("admin.tabAi")}
          </button>
        </div>

        {error && (
          <div className="mf-alert-box is-error" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mf-alert-box is-info" role="status">
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {tab === "users" && (
          <div className="mf-admin-section">
            <div className="mf-admin-filters">
              <input
                type="search"
                aria-label={t("admin.searchUsersAria")}
                placeholder={t("admin.searchUsersPlaceholder")}
                value={usersSearch}
                onChange={(e) => {
                  setUsersSearch(e.target.value);
                  setUsersPage(1);
                }}
              />
              <select
                className="mf-select"
                aria-label={t("admin.filterRoleAria")}
                value={usersRoleFilter}
                onChange={(e) => {
                  setUsersRoleFilter(e.target.value);
                  setUsersPage(1);
                }}
              >
                <option value="all">{t("admin.allRoles")}</option>
                <option value="user">{t("admin.rolesUsers")}</option>
                <option value="admin">{t("admin.rolesAdmins")}</option>
              </select>
              <select
                className="mf-select"
                aria-label={t("admin.filterStatusAria")}
                value={usersStatusFilter}
                onChange={(e) => {
                  setUsersStatusFilter(e.target.value);
                  setUsersPage(1);
                }}
              >
                <option value="all">{t("admin.allStatuses")}</option>
                <option value="active">{t("admin.statusActive")}</option>
                <option value="suspended">{t("admin.statusSuspended")}</option>
              </select>
              <select
                className="mf-select"
                aria-label={t("admin.rowsPerPageAria")}
                value={usersPageSize}
                onChange={(e) => {
                  setUsersPageSize(Number(e.target.value));
                  setUsersPage(1);
                }}
              >
                <option value={10}>{t("admin.perPage", { count: 10 })}</option>
                <option value={20}>{t("admin.perPage", { count: 20 })}</option>
                <option value={50}>{t("admin.perPage", { count: 50 })}</option>
              </select>
              <button type="button" className="mf-btn" onClick={() => void loadUsers()}>
                <RefreshCw size={14} className={loadingUsers ? "mf-spin" : ""} aria-hidden="true" />
              </button>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby={usersCaptionId}
              className="mf-table-wrapper"
            >
              <table style={usersTableVars}>
                <caption id={usersCaptionId} className="sr-only">
                  {t("admin.tableCaption")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("admin.colUser")}</th>
                    <th scope="col">{t("admin.colTrials")}</th>
                    <th scope="col">{t("admin.colMonthlyAi")}</th>
                    <th scope="col">{t("admin.colSignals")}</th>
                    <th scope="col">{t("admin.colStatus")}</th>
                    <th scope="col">{t("admin.colActions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(usersData?.items || []).map((u) => (
                    <tr key={u.uid}>
                      <th scope="row">
                        <div className="mf-cell-title">
                          {u.email || u.uid}
                          {u.role === "admin" && (
                            <span className="mf-pill-badge is-admin">{t("admin.roleAdmin")}</span>
                          )}
                        </div>
                        <div className="mf-cell-sub">
                          {u.displayName || t("admin.noName")} ·{" "}
                          {u.emailVerified ? t("admin.verified") : t("admin.unverified")}
                        </div>
                      </th>
                      <td>
                        {u.trial.used} / {u.trial.limit}
                      </td>
                      <td>
                        {u.quota.monthlyUsed} / {u.quota.monthlyLimit}
                        <div className="mf-cell-sub">
                          {t("admin.todayUsage", { used: u.quota.dailyUsed, limit: u.quota.dailyLimit })}
                        </div>
                      </td>
                      <td>
                        {u.lastGeo?.country || "—"}
                        <div className="mf-cell-sub">
                          {u.lastIpHashPrefix ? `IP#${u.lastIpHashPrefix}` : t("admin.noIp")}
                          {u.hasDeviceSignal ? " · DevFP" : ""}
                        </div>
                      </td>
                      <td>
                        <span className={`mf-status-pill is-${u.status}`}>
                          {u.status === "suspended" ? t("admin.statusSuspended") : t("admin.statusActive")}
                        </span>
                      </td>
                      <td>
                        <div className="mf-table-actions">
                          <button
                            type="button"
                            className="mf-chip-btn"
                            onClick={() =>
                              void handleUserAction(
                                u.uid,
                                { resetTrials: true },
                                t("admin.noticeResetTrials", { user: u.email || u.uid })
                              )
                            }
                          >
                            {t("admin.resetTrials")}
                          </button>
                          <button
                            type="button"
                            className="mf-chip-btn"
                            onClick={() =>
                              void handleUserAction(
                                u.uid,
                                {
                                  status: u.status === "suspended" ? "active" : "suspended",
                                },
                                u.status === "suspended"
                                  ? t("admin.noticeActivated", { user: u.email || u.uid })
                                  : t("admin.noticeSuspended", { user: u.email || u.uid })
                              )
                            }
                          >
                            {u.status === "suspended" ? t("admin.activate") : t("admin.suspend")}
                          </button>
                          <button
                            type="button"
                            className="mf-chip-btn"
                            onClick={() =>
                              void handleUserAction(
                                u.uid,
                                { role: u.role === "admin" ? "user" : "admin" },
                                t("admin.noticeUpdatedRole", { user: u.email || u.uid })
                              )
                            }
                          >
                            <Shield size={11} /> {u.role === "admin" ? t("admin.demote") : t("admin.makeAdmin")}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loadingUsers && (usersData?.items.length || 0) === 0 && (
                    <tr>
                      <td colSpan={6} className="mf-empty-cell">
                        {t("admin.noUsersMatch")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {usersData && (
              <div className="mf-pagination-bar">
                <span>
                  {t("admin.paginationInfo", {
                    page: usersData.page,
                    totalPages: usersData.totalPages,
                    total: usersData.total,
                  })}
                </span>
                <div className="mf-inline-actions">
                  <button
                    type="button"
                    className="mf-btn"
                    disabled={!usersData.hasPrevPage || loadingUsers}
                    onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} aria-hidden="true" /> {t("common.prev")}
                  </button>
                  <button
                    type="button"
                    className="mf-btn"
                    disabled={!usersData.hasNextPage || loadingUsers}
                    onClick={() => setUsersPage((p) => p + 1)}
                  >
                    {t("common.next")} <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "ai" && (
          <form className="mf-admin-ai-form" onSubmit={handleSaveAiConfig}>
            <div className="mf-admin-ai-sections">
              {/* Section 1: Admin Managed AI */}
              <section
                className="mf-admin-ai-section"
                aria-labelledby={managedSectionId}
              >
                <div className="mf-admin-ai-section-head">
                  <div className="mf-admin-ai-section-title">
                    <ShieldCheck size={16} aria-hidden="true" />
                    <h3 id={managedSectionId}>{t("admin.managedSectionTitle")}</h3>
                  </div>
                  <span className="mf-pill-badge is-admin">
                    {aiConfig?.hasManagedKey
                      ? `${aiConfig.managedKeyHint} · ${aiConfig.managedKeySource}`
                      : t("admin.keyNotSet")}
                  </span>
                </div>
                <p className="mf-help-text" style={{ margin: 0 }}>
                  {t("admin.managedSectionDesc")}
                </p>

                <div className="mf-admin-ai-section-grid">
                  <div className="mf-form-field">
                    <label htmlFor={managedProviderId}>{t("ai.settings.provider")}</label>
                    <select
                      id={managedProviderId}
                      className="mf-select"
                      value={managedProvider}
                      onChange={(e) => {
                        const nextProv = e.target.value as LlmProviderId;
                        setManagedProvider(nextProv);
                        setManagedModel(LLM_PROVIDER_META[nextProv].defaultModel);
                      }}
                    >
                      {LLM_PROVIDER_IDS.map((pid) => (
                        <option key={pid} value={pid}>
                          {LLM_PROVIDER_META[pid].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mf-form-field">
                    <label htmlFor={managedModelId}>{t("admin.modelLiveDiscovery")}</label>
                    <AiModelCombobox
                      id={managedModelId}
                      value={managedModel}
                      onChange={setManagedModel}
                      models={managedModelsState.models}
                      loading={managedModelsState.loading}
                      source={managedModelsState.source}
                      error={managedModelsState.error}
                      placeholder={managedProviderMeta.defaultModel}
                      onRefresh={() => void fetchSectionModels("managed")}
                    />
                  </div>
                </div>

                <div className="mf-form-field">
                  <label htmlFor={managedKeyId}>
                    {t("admin.managedApiKey")}{" "}
                    {aiConfig?.hasManagedKey
                      ? `(${aiConfig.managedKeyHint} · ${aiConfig.managedKeySource})`
                      : t("admin.notSetParen")}
                  </label>
                  <div className="mf-password-row">
                    <input
                      id={managedKeyId}
                      type={showManagedKey ? "text" : "password"}
                      autoComplete="off"
                      value={managedApiKeyInput}
                      onChange={(e) => setManagedApiKeyInput(e.target.value)}
                      placeholder={
                        aiConfig?.hasManagedKey
                          ? t("admin.rotateAdminKeyPlaceholder")
                          : managedProviderMeta.keyPlaceholder
                      }
                    />
                    <button
                      type="button"
                      className="mf-btn"
                      aria-label={showManagedKey ? t("admin.hideManagedKeyAria") : t("admin.showManagedKeyAria")}
                      onClick={() => setShowManagedKey((s) => !s)}
                    >
                      {showManagedKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      className="mf-btn"
                      disabled={testingTarget !== null}
                      onClick={() => void handleTestKey("managed")}
                    >
                      {testingTarget === "managed" ? t("admin.testing") : t("admin.test")}
                    </button>
                    {aiConfig?.managedKeySource === "vault" && (
                      <button
                        type="button"
                        className="mf-btn"
                        onClick={() => void handleClearKey("managed")}
                      >
                        {t("common.clear")}
                      </button>
                    )}
                  </div>
                </div>

                <details
                  className="mf-llm-advanced-details"
                  open={managedProvider === "custom" ? true : undefined}
                >
                  <summary className="mf-llm-advanced-summary">
                    {t("admin.advancedAdminManaged")}
                  </summary>
                  <div className="mf-llm-advanced-body">
                    <div className="mf-form-field">
                      <label htmlFor={managedBaseUrlId}>
                        {managedProvider === "custom"
                          ? t("ai.settings.customBaseUrl")
                          : t("ai.settings.providerBaseUrl")}
                      </label>
                      {managedProvider === "custom" ? (
                        <input
                          id={managedBaseUrlId}
                          type="url"
                          value={managedBaseUrl}
                          onChange={(e) => setManagedBaseUrl(e.target.value)}
                          placeholder={
                            managedProviderMeta.baseUrlPlaceholder || "https://api.example.com/v1"
                          }
                        />
                      ) : (
                        <input
                          id={managedBaseUrlId}
                          type="url"
                          readOnly
                          value={managedProviderMeta.defaultBaseUrl || ""}
                          aria-readonly="true"
                        />
                      )}
                    </div>

                    <div className="mf-llm-field">
                      <div className="mf-llm-range-header">
                        <label htmlFor={managedTempId}>{t("admin.defaultTemp")}</label>
                        <div className="mf-llm-range-actions">
                          <span className="mf-llm-range-value">
                            {managedTemperature.toFixed(1)}
                          </span>
                          {Math.abs(managedTemperature - 0.2) > 0.01 && (
                            <button
                              type="button"
                              className="mf-chip-btn"
                              onClick={() => setManagedTemperature(0.2)}
                            >
                              {t("common.reset")}
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        id={managedTempId}
                        type="range"
                        min={0}
                        max={managedProvider === "anthropic" ? 1 : 2}
                        step={0.1}
                        value={
                          managedProvider === "anthropic"
                            ? Math.min(1, managedTemperature)
                            : managedTemperature
                        }
                        onChange={(e) => setManagedTemperature(Number(e.target.value))}
                      />
                    </div>

                    <div className="mf-form-field">
                      <label htmlFor={managedPromptId}>
                        {t("admin.customAdminPrompt")}
                      </label>
                      <textarea
                        id={managedPromptId}
                        rows={2}
                        className="mf-llm-textarea"
                        value={managedSystemPromptOverride}
                        onChange={(e) => setManagedSystemPromptOverride(e.target.value)}
                        placeholder={t("admin.customAdminPromptPlaceholder")}
                      />
                    </div>

                    <div className="mf-admin-ai-section-grid">
                      <div className="mf-form-field">
                        <label htmlFor="admin-monthly-quota">{t("admin.monthlyCap")}</label>
                        <input
                          id="admin-monthly-quota"
                          type="number"
                          min={1}
                          max={10000}
                          value={monthlyQuota}
                          onChange={(e) => setMonthlyQuota(Number(e.target.value))}
                        />
                      </div>

                      <div className="mf-form-field">
                        <label htmlFor="admin-daily-quota">{t("admin.dailyCap")}</label>
                        <input
                          id="admin-daily-quota"
                          type="number"
                          min={1}
                          max={2000}
                          value={dailyQuota}
                          onChange={(e) => setDailyQuota(Number(e.target.value))}
                        />
                      </div>
                    </div>
                  </div>
                </details>
              </section>

              {/* Section 2: Free Trial AI */}
              <section
                className="mf-admin-ai-section"
                aria-labelledby={trialSectionId}
              >
                <div className="mf-admin-ai-section-head">
                  <div className="mf-admin-ai-section-title">
                    <Sparkles size={16} aria-hidden="true" />
                    <h3 id={trialSectionId}>{t("admin.trialSectionTitle")}</h3>
                  </div>
                  <span className="mf-pill-badge">
                    {aiConfig?.hasTrialKey
                      ? `${aiConfig.trialKeyHint} · ${aiConfig.trialKeySource}`
                      : trialProvider === managedProvider && aiConfig?.hasManagedKey
                      ? t("admin.fallsBackManaged")
                      : t("admin.keyNotSet")}
                  </span>
                </div>
                <p className="mf-help-text" style={{ margin: 0 }}>
                  {t("admin.trialSectionDesc")}
                </p>

                <div className="mf-admin-ai-section-grid">
                  <div className="mf-form-field">
                    <label htmlFor={trialProviderId}>{t("ai.settings.provider")}</label>
                    <select
                      id={trialProviderId}
                      className="mf-select"
                      value={trialProvider}
                      onChange={(e) => {
                        const nextProv = e.target.value as LlmProviderId;
                        setTrialProvider(nextProv);
                        setTrialModel(LLM_PROVIDER_META[nextProv].defaultModel);
                      }}
                    >
                      {LLM_PROVIDER_IDS.map((pid) => (
                        <option key={pid} value={pid}>
                          {LLM_PROVIDER_META[pid].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mf-form-field">
                    <label htmlFor={trialModelId}>{t("admin.modelLiveDiscovery")}</label>
                    <AiModelCombobox
                      id={trialModelId}
                      value={trialModel}
                      onChange={setTrialModel}
                      models={trialModelsState.models}
                      loading={trialModelsState.loading}
                      source={trialModelsState.source}
                      error={trialModelsState.error}
                      placeholder={trialProviderMeta.defaultModel}
                      onRefresh={() => void fetchSectionModels("trial")}
                    />
                  </div>
                </div>

                <div className="mf-form-field">
                  <label htmlFor={trialKeyId}>
                    {t("admin.trialApiKey")}{" "}
                    {aiConfig?.hasTrialKey
                      ? `(${aiConfig.trialKeyHint} · ${aiConfig.trialKeySource})`
                      : trialProvider === managedProvider
                      ? t("admin.fallsBackManagedParen")
                      : t("admin.requiredSeparateProvider")}
                  </label>
                  <div className="mf-password-row">
                    <input
                      id={trialKeyId}
                      type={showTrialKey ? "text" : "password"}
                      autoComplete="off"
                      value={trialApiKeyInput}
                      onChange={(e) => setTrialApiKeyInput(e.target.value)}
                      placeholder={
                        aiConfig?.hasTrialKey
                          ? t("admin.rotateTrialKeyPlaceholder")
                          : trialProviderMeta.keyPlaceholder
                      }
                    />
                    <button
                      type="button"
                      className="mf-btn"
                      aria-label={showTrialKey ? t("admin.hideTrialKeyAria") : t("admin.showTrialKeyAria")}
                      onClick={() => setShowTrialKey((s) => !s)}
                    >
                      {showTrialKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      className="mf-btn"
                      disabled={testingTarget !== null}
                      onClick={() => void handleTestKey("trial")}
                    >
                      {testingTarget === "trial" ? t("admin.testing") : t("admin.test")}
                    </button>
                    {aiConfig?.trialKeySource === "vault" && (
                      <button
                        type="button"
                        className="mf-btn"
                        onClick={() => void handleClearKey("trial")}
                      >
                        {t("common.clear")}
                      </button>
                    )}
                  </div>
                </div>

                <details
                  className="mf-llm-advanced-details"
                  open={trialProvider === "custom" ? true : undefined}
                >
                  <summary className="mf-llm-advanced-summary">
                    {t("admin.advancedAdminTrial")}
                  </summary>
                  <div className="mf-llm-advanced-body">
                    <div className="mf-form-field">
                      <label htmlFor={trialBaseUrlId}>
                        {trialProvider === "custom"
                          ? t("ai.settings.customBaseUrl")
                          : t("ai.settings.providerBaseUrl")}
                      </label>
                      {trialProvider === "custom" ? (
                        <input
                          id={trialBaseUrlId}
                          type="url"
                          value={trialBaseUrl}
                          onChange={(e) => setTrialBaseUrl(e.target.value)}
                          placeholder={
                            trialProviderMeta.baseUrlPlaceholder || "https://api.example.com/v1"
                          }
                        />
                      ) : (
                        <input
                          id={trialBaseUrlId}
                          type="url"
                          readOnly
                          value={trialProviderMeta.defaultBaseUrl || ""}
                          aria-readonly="true"
                        />
                      )}
                    </div>

                    <div className="mf-llm-field">
                      <div className="mf-llm-range-header">
                        <label htmlFor={trialTempId}>{t("admin.defaultTemp")}</label>
                        <div className="mf-llm-range-actions">
                          <span className="mf-llm-range-value">
                            {trialTemperature.toFixed(1)}
                          </span>
                          {Math.abs(trialTemperature - 0.2) > 0.01 && (
                            <button
                              type="button"
                              className="mf-chip-btn"
                              onClick={() => setTrialTemperature(0.2)}
                            >
                              {t("common.reset")}
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        id={trialTempId}
                        type="range"
                        min={0}
                        max={trialProvider === "anthropic" ? 1 : 2}
                        step={0.1}
                        value={
                          trialProvider === "anthropic"
                            ? Math.min(1, trialTemperature)
                            : trialTemperature
                        }
                        onChange={(e) => setTrialTemperature(Number(e.target.value))}
                      />
                    </div>

                    <div className="mf-form-field">
                      <label htmlFor={trialPromptId}>
                        {t("admin.customTrialPrompt")}
                      </label>
                      <textarea
                        id={trialPromptId}
                        rows={2}
                        className="mf-llm-textarea"
                        value={trialSystemPromptOverride}
                        onChange={(e) => setTrialSystemPromptOverride(e.target.value)}
                        placeholder={t("admin.customTrialPromptPlaceholder")}
                      />
                    </div>

                    <div className="mf-form-field">
                      <label htmlFor="admin-trial-count">{t("admin.freeTrialsPerAccount")}</label>
                      <input
                        id="admin-trial-count"
                        type="number"
                        min={0}
                        max={20}
                        value={maxTrialCount}
                        onChange={(e) => setMaxTrialCount(Number(e.target.value))}
                      />
                    </div>
                  </div>
                </details>
              </section>
            </div>

            <div className="mf-admin-ai-footer">
              <span className="mf-help-text">
                <KeyRound size={12} aria-hidden="true" /> {t("admin.encryptionNote")}
              </span>
              <button type="submit" className="mf-btn mf-btn-primary" disabled={savingAi}>
                {savingAi && <Loader2 size={14} className="mf-spin" aria-hidden="true" />}
                <span>{t("admin.saveAiSettings")}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </NativeDialog>
  );
}
