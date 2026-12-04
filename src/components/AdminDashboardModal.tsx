import { useCallback, useEffect, useId, useState, type CSSProperties, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Loader2,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
} from "lucide-react";
import type {
  AdminAiConfig,
  AdminOverview,
  AdminUserRow,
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
import { NativeDialog } from "./NativeDialog";

type AdminTab = "users" | "ai";

interface AdminDashboardModalProps {
  open: boolean;
  onClose: () => void;
  onRefreshAccount: () => Promise<unknown>;
  onAnnounce: (msg: string) => void;
}

export function AdminDashboardModal({
  open,
  onClose,
  onRefreshAccount,
  onAnnounce,
}: AdminDashboardModalProps) {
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

  // AI settings state
  const [aiConfig, setAiConfig] = useState<AdminAiConfig | null>(null);
  const [managedModel, setManagedModel] = useState("gemini-3.1-flash-lite");
  const [trialModel, setTrialModel] = useState("gemini-3.1-flash-lite");
  const [monthlyQuota, setMonthlyQuota] = useState(150);
  const [dailyQuota, setDailyQuota] = useState(15);
  const [maxTrialCount, setMaxTrialCount] = useState(3);
  const [managedApiKeyInput, setManagedApiKeyInput] = useState("");
  const [trialApiKeyInput, setTrialApiKeyInput] = useState("");
  const [savingAi, setSavingAi] = useState(false);
  const [testingTarget, setTestingTarget] = useState<"managed" | "trial" | null>(null);

  const usersCaptionId = useId();
  const modelListId = useId();

  const loadOverview = useCallback(async () => {
    try {
      const ov = await fetchAdminOverview();
      setOverview(ov);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin overview.");
    }
  }, []);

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
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoadingUsers(false);
    }
  }, [usersPage, usersPageSize, usersSearch, usersRoleFilter, usersStatusFilter]);

  const loadAiConfig = useCallback(async () => {
    try {
      const cfg = await fetchAdminAiConfig();
      setAiConfig(cfg);
      setManagedModel(cfg.managedModel);
      setTrialModel(cfg.trialModel);
      setMonthlyQuota(cfg.monthlyQuota);
      setDailyQuota(cfg.dailyQuota);
      setMaxTrialCount(cfg.maxTrialCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load AI configuration.");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadOverview();
    void loadAiConfig();
  }, [open, loadOverview, loadAiConfig]);

  useEffect(() => {
    if (!open) return;
    if (tab === "users") void loadUsers();
  }, [open, tab, loadUsers]);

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
      setError(err instanceof Error ? err.message : "Failed to update user.");
    }
  };

  const handleSaveAiConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveAdminAiConfig({
        managedModel: managedModel.trim(),
        trialModel: trialModel.trim(),
        monthlyQuota,
        dailyQuota,
        maxTrialCount,
        managedApiKey: managedApiKeyInput.trim() || undefined,
        trialApiKey: trialApiKeyInput.trim() || undefined,
      });
      setAiConfig(res.config);
      setManagedApiKeyInput("");
      setTrialApiKeyInput("");
      setNotice("Saved AI model, quota, and encrypted API keys.");
      onAnnounce("Admin AI settings saved");
      await onRefreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save AI settings.");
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
      setAiConfig(res.config);
      setNotice(`Cleared vaulted ${target} API key.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear key.");
    } finally {
      setSavingAi(false);
    }
  };

  const handleTestKey = async (target: "managed" | "trial") => {
    setTestingTarget(target);
    setError(null);
    setNotice(null);
    try {
      const res = await testAdminAiKey({
        target,
        apiKey: (target === "managed" ? managedApiKeyInput : trialApiKeyInput).trim() || undefined,
        model: (target === "managed" ? managedModel : trialModel).trim() || undefined,
      });
      setNotice(`Gemini ${target} test passed on ${res.model}: "${res.reply}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gemini test request failed.");
    } finally {
      setTestingTarget(null);
    }
  };

  const usersTableVars = {
    "--label-2": '"Trials"',
    "--label-3": '"Monthly AI"',
    "--label-4": '"Signals"',
    "--label-5": '"Status"',
    "--label-6": '"Actions"',
  } as CSSProperties;

  return (
    <NativeDialog open={open} onClose={onClose} title="Admin Dashboard" maxWidth="1040px">
      <div className="mf-admin-wrap">
        {overview && (
          <div className="mf-admin-kpis">
            <div className="mf-kpi-card">
              <span>Total Users</span>
              <strong>{overview.totalUsers}</strong>
            </div>
            <div className="mf-kpi-card">
              <span>Trials Used</span>
              <strong>{overview.totalTrialsUsed}</strong>
            </div>
            <div className="mf-kpi-card">
              <span>Monthly AI Calls</span>
              <strong>{overview.monthlyManagedCalls}</strong>
            </div>
          </div>
        )}

        <div className="mf-admin-tabs" role="tablist" aria-label="Admin sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "users"}
            className={`mf-chip-btn ${tab === "users" ? "is-active" : ""}`}
            onClick={() => setTab("users")}
          >
            <Users size={14} aria-hidden="true" /> Users
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "ai"}
            className={`mf-chip-btn ${tab === "ai" ? "is-active" : ""}`}
            onClick={() => setTab("ai")}
          >
            <Sparkles size={14} aria-hidden="true" /> AI Keys &amp; Models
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
                aria-label="Search users"
                placeholder="Search email, name, or UID…"
                value={usersSearch}
                onChange={(e) => {
                  setUsersSearch(e.target.value);
                  setUsersPage(1);
                }}
              />
              <select
                className="mf-select"
                aria-label="Filter by role"
                value={usersRoleFilter}
                onChange={(e) => {
                  setUsersRoleFilter(e.target.value);
                  setUsersPage(1);
                }}
              >
                <option value="all">All Roles</option>
                <option value="user">Users</option>
                <option value="admin">Admins</option>
              </select>
              <select
                className="mf-select"
                aria-label="Filter by status"
                value={usersStatusFilter}
                onChange={(e) => {
                  setUsersStatusFilter(e.target.value);
                  setUsersPage(1);
                }}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
              <select
                className="mf-select"
                aria-label="Rows per page"
                value={usersPageSize}
                onChange={(e) => {
                  setUsersPageSize(Number(e.target.value));
                  setUsersPage(1);
                }}
              >
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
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
                  Registered LazyMindmap users (server-side paginated)
                </caption>
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Trials</th>
                    <th scope="col">Monthly AI</th>
                    <th scope="col">Signals</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(usersData?.items || []).map((u) => (
                    <tr key={u.uid}>
                      <th scope="row">
                        <div className="mf-cell-title">
                          {u.email || u.uid}
                          {u.role === "admin" && (
                            <span className="mf-pill-badge is-admin">admin</span>
                          )}
                        </div>
                        <div className="mf-cell-sub">
                          {u.displayName || "No name"} ·{" "}
                          {u.emailVerified ? "Verified" : "Unverified"}
                        </div>
                      </th>
                      <td>
                        {u.trial.used} / {u.trial.limit}
                      </td>
                      <td>
                        {u.quota.monthlyUsed} / {u.quota.monthlyLimit}
                        <div className="mf-cell-sub">
                          Today: {u.quota.dailyUsed}/{u.quota.dailyLimit}
                        </div>
                      </td>
                      <td>
                        {u.lastGeo?.country || "—"}
                        <div className="mf-cell-sub">
                          {u.lastIpHashPrefix ? `IP#${u.lastIpHashPrefix}` : "No IP"}
                          {u.hasDeviceSignal ? " · DevFP" : ""}
                        </div>
                      </td>
                      <td>
                        <span className={`mf-status-pill is-${u.status}`}>{u.status}</span>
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
                                `Reset AI trials for ${u.email || u.uid}`
                              )
                            }
                          >
                            Reset Trials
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
                                `${
                                  u.status === "suspended" ? "Activated" : "Suspended"
                                } ${u.email || u.uid}`
                              )
                            }
                          >
                            {u.status === "suspended" ? "Activate" : "Suspend"}
                          </button>
                          <button
                            type="button"
                            className="mf-chip-btn"
                            onClick={() =>
                              void handleUserAction(
                                u.uid,
                                { role: u.role === "admin" ? "user" : "admin" },
                                `Updated role for ${u.email || u.uid}`
                              )
                            }
                          >
                            <Shield size={11} /> {u.role === "admin" ? "Demote" : "Make Admin"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loadingUsers && (usersData?.items.length || 0) === 0 && (
                    <tr>
                      <td colSpan={6} className="mf-empty-cell">
                        No users match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {usersData && (
              <div className="mf-pagination-bar">
                <span>
                  Page {usersData.page} of {usersData.totalPages} ({usersData.total} total)
                </span>
                <div className="mf-inline-actions">
                  <button
                    type="button"
                    className="mf-btn"
                    disabled={!usersData.hasPrevPage || loadingUsers}
                    onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} aria-hidden="true" /> Prev
                  </button>
                  <button
                    type="button"
                    className="mf-btn"
                    disabled={!usersData.hasNextPage || loadingUsers}
                    onClick={() => setUsersPage((p) => p + 1)}
                  >
                    Next <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "ai" && (
          <form className="mf-admin-ai-form" onSubmit={handleSaveAiConfig}>
            <datalist id={modelListId}>
              {(
                aiConfig?.curatedModels || [
                  "gemini-3.1-flash-lite",
                  "gemini-3.1-flash",
                  "gemini-2.5-flash",
                  "gemini-2.5-flash-lite",
                  "gemini-2.5-pro",
                ]
              ).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>

            <div className="mf-admin-ai-grid">
              <div className="mf-form-field">
                <label htmlFor="admin-managed-model">Admin / Managed Gemini Model</label>
                <input
                  id="admin-managed-model"
                  type="text"
                  list={modelListId}
                  value={managedModel}
                  onChange={(e) => setManagedModel(e.target.value)}
                  required
                />
              </div>

              <div className="mf-form-field">
                <label htmlFor="admin-trial-model">Free Trial (AI Studio) Model</label>
                <input
                  id="admin-trial-model"
                  type="text"
                  list={modelListId}
                  value={trialModel}
                  onChange={(e) => setTrialModel(e.target.value)}
                  required
                />
              </div>

              <div className="mf-form-field">
                <label htmlFor="admin-managed-key">
                  Managed Gemini API Key{" "}
                  {aiConfig?.hasManagedKey ? `(${aiConfig.managedKeyHint} · ${aiConfig.managedKeySource})` : "(Not set)"}
                </label>
                <div className="mf-password-row">
                  <input
                    id="admin-managed-key"
                    type="password"
                    autoComplete="off"
                    value={managedApiKeyInput}
                    onChange={(e) => setManagedApiKeyInput(e.target.value)}
                    placeholder="Enter new key to encrypt & rotate…"
                  />
                  <button
                    type="button"
                    className="mf-btn"
                    disabled={testingTarget !== null}
                    onClick={() => void handleTestKey("managed")}
                  >
                    {testingTarget === "managed" ? "Testing…" : "Test"}
                  </button>
                  {aiConfig?.managedKeySource === "vault" && (
                    <button
                      type="button"
                      className="mf-btn"
                      onClick={() => void handleClearKey("managed")}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="mf-form-field">
                <label htmlFor="admin-trial-key">
                  Trial AI Studio API Key{" "}
                  {aiConfig?.hasTrialKey ? `(${aiConfig.trialKeyHint} · ${aiConfig.trialKeySource})` : "(Falls back to Managed key)"}
                </label>
                <div className="mf-password-row">
                  <input
                    id="admin-trial-key"
                    type="password"
                    autoComplete="off"
                    value={trialApiKeyInput}
                    onChange={(e) => setTrialApiKeyInput(e.target.value)}
                    placeholder="Enter AI Studio key to encrypt & save…"
                  />
                  <button
                    type="button"
                    className="mf-btn"
                    disabled={testingTarget !== null}
                    onClick={() => void handleTestKey("trial")}
                  >
                    {testingTarget === "trial" ? "Testing…" : "Test"}
                  </button>
                  {aiConfig?.trialKeySource === "vault" && (
                    <button
                      type="button"
                      className="mf-btn"
                      onClick={() => void handleClearKey("trial")}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="mf-form-field">
                <label htmlFor="admin-monthly-quota">Monthly Fair-Use Msg Cap</label>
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
                <label htmlFor="admin-daily-quota">Daily Fair-Use Msg Cap</label>
                <input
                  id="admin-daily-quota"
                  type="number"
                  min={1}
                  max={2000}
                  value={dailyQuota}
                  onChange={(e) => setDailyQuota(Number(e.target.value))}
                />
              </div>

              <div className="mf-form-field">
                <label htmlFor="admin-trial-count">Free Trials Per Account/Device</label>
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

            <div className="mf-admin-ai-footer">
              <span className="mf-help-text">
                <KeyRound size={12} aria-hidden="true" /> Keys are encrypted at rest with
                AES-256-GCM and never returned in plaintext to any client.
              </span>
              <button type="submit" className="mf-btn mf-btn-primary" disabled={savingAi}>
                {savingAi && <Loader2 size={14} className="mf-spin" aria-hidden="true" />}
                <span>Save AI Settings</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </NativeDialog>
  );
}
