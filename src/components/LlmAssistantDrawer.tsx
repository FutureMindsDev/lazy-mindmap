import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  GripVertical,
  History,
  KeyRound,
  MessageSquarePlus,
  X,
} from "lucide-react";
import lazyAiIconUrl from "../assets/lazy-ai-icon.webp";
import type {
  AiAccessMode,
  ByokStorageMode,
  LlmChatFile,
  LlmChatMessage,
  LlmConfig,
  LlmConversation,
  LlmModelInfo,
  MindMapDocument,
  UserAccountState,
} from "../types/mindmap";
import { deleteByokVaultKey, saveByokVaultKey } from "../utils/accountApi";
import {
  buildMindMapSystemPrompt,
  callLlmProvider,
  clearLlmComposerDraft,
  createNewConversation,
  deriveConversationTitle,
  fetchLiveModelsWithFallback,
  findRelatedNodes,
  getProviderFallbackModels,
  LLM_PROVIDER_META,
  LlmApiError,
  loadActiveConversationId,
  loadLlmComposerDraftAsync,
  loadLlmComposerDraftSync,
  loadLlmConfig,
  loadLlmConversations,
  parseAndApplyLlmResponse,
  readFileForChat,
  saveActiveConversationId,
  saveLlmComposerDraft,
  saveLlmComposerDraftIdb,
  saveLlmComposerDraftSync,
  saveLlmConfig,
  saveLlmConversations,
} from "../utils/llmMindMapAgent";
import { makeId } from "../utils/treeOps";
import { useI18n } from "../i18n/I18nContext";
import { AiChatView } from "./ai/AiChatView";
import { AiHistoryView } from "./ai/AiHistoryView";
import { AiSettingsPanel } from "./ai/AiSettingsPanel";

interface LlmAssistantDrawerProps {
  open: boolean;
  doc: MindMapDocument;
  selectedIds: string[];
  primarySelectedId: string;
  account: UserAccountState;
  onToggleOpen: () => void;
  onClose: () => void;
  onApplyDocChange: (nextDoc: MindMapDocument, focusNodeId: string | null) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenClassicMarkdownPaste: () => void;
  onOpenAuth: () => void;
  onRefreshAccount: () => Promise<unknown>;
  onRequestQuotaIncrease?: (kind: "ai" | "photo") => void;
  onAnnounce: (msg: string) => void;
}

const DRAWER_WIDTH_STORAGE_KEY = "lazymindmap_llm_drawer_width";
const DEFAULT_DRAWER_WIDTH = 440;
const WIDE_DRAWER_WIDTH = 680;
const MIN_DRAWER_WIDTH = 340;
const MAX_DRAWER_WIDTH = 920;

function getMaxDrawerWidth(): number {
  if (typeof window === "undefined") return MAX_DRAWER_WIDTH;
  return Math.min(MAX_DRAWER_WIDTH, Math.max(MIN_DRAWER_WIDTH, window.innerWidth - 48));
}

function clampDrawerWidth(width: number): number {
  return Math.round(Math.min(getMaxDrawerWidth(), Math.max(MIN_DRAWER_WIDTH, width)));
}

function loadSavedDrawerWidth(): number {
  try {
    const raw = localStorage.getItem(DRAWER_WIDTH_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return clampDrawerWidth(parsed);
      }
    }
  } catch {}
  return DEFAULT_DRAWER_WIDTH;
}

export function LlmAssistantDrawer({
  open,
  doc,
  selectedIds,
  primarySelectedId,
  account,
  onToggleOpen,
  onClose,
  onApplyDocChange,
  onFocusNode,
  onOpenClassicMarkdownPaste,
  onOpenAuth,
  onRefreshAccount,
  onRequestQuotaIncrease,
  onAnnounce,
}: LlmAssistantDrawerProps) {
  const { t, translateError } = useI18n();
  const [config, setConfig] = useState<LlmConfig>(() => loadLlmConfig());
  const [draftConfig, setDraftConfig] = useState<LlmConfig>(() => loadLlmConfig());
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);
  const [historyViewOpen, setHistoryViewOpen] = useState(false);

  // Memory-only live model discovery state (never persisted to localStorage)
  const modelCacheRef = useRef<Map<string, LlmModelInfo[]>>(new Map());
  const modelsAbortRef = useRef<AbortController | null>(null);
  const [liveModels, setLiveModels] = useState<LlmModelInfo[]>(() =>
    getProviderFallbackModels(config.provider)
  );
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsSource, setModelsSource] = useState<"live" | "cache" | "fallback" | "idle">("idle");
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [conversations, setConversations] = useState<LlmConversation[]>(() =>
    loadLlmConversations()
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(() =>
    loadActiveConversationId(conversations)
  );
  const initialDraftRef = useRef<ReturnType<typeof loadLlmComposerDraftSync> | null>(null);
  if (initialDraftRef.current === null) {
    initialDraftRef.current = loadLlmComposerDraftSync();
  }
  const [prompt, setPrompt] = useState<string>(() => initialDraftRef.current?.prompt || "");
  const [stagedFiles, setStagedFiles] = useState<LlmChatFile[]>(
    () => initialDraftRef.current?.files || []
  );
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [sending, setSending] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [expandedRawErrors, setExpandedRawErrors] = useState<Record<string, boolean>>({});
  const [errorCodes, setErrorCodes] = useState<Record<string, string>>({});
  const [drawerWidth, setDrawerWidth] = useState<number>(() => loadSavedDrawerWidth());
  const [isResizing, setIsResizing] = useState(false);

  const draftDirtyRef = useRef(false);
  const promptRef = useRef(prompt);
  promptRef.current = prompt;
  const stagedFilesRef = useRef(stagedFiles);
  stagedFilesRef.current = stagedFiles;
  const draftIdbTimerRef = useRef<number | null>(null);

  const drawerId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const apiKeyInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const primarySelectedIdRef = useRef(primarySelectedId);
  primarySelectedIdRef.current = primarySelectedId;

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || conversations[0],
    [conversations, activeConversationId]
  );
  const messages = activeConversation?.messages || [];

  const isUsingByok = config.mode === "byok_vault" || config.mode === "byok_session";
  const isDraftByok = draftConfig.mode === "byok_vault" || draftConfig.mode === "byok_session";
  const isAdminManaged = Boolean(account.authenticated && account.isAdmin);

  const effectiveRunMode: AiAccessMode = useMemo(() => {
    if (isUsingByok) {
      return config.byokStorage === "session" ? "byok_session" : "byok_vault";
    }
    return isAdminManaged ? "managed" : "trial";
  }, [isUsingByok, config.byokStorage, isAdminManaged]);

  const isAiReady = useMemo(() => {
    if (effectiveRunMode === "byok_session") return Boolean(config.apiKey.trim());
    if (effectiveRunMode === "byok_vault") {
      return Boolean(account.authenticated && account.byok?.configured);
    }
    if (effectiveRunMode === "managed") {
      return Boolean(account.authenticated && account.isAdmin);
    }
    return Boolean(
      account.authenticated &&
        (account.isAdmin ||
          ((account.user?.emailVerified || !account.firebaseConfigured) &&
            (account.trial?.remaining ?? 0) > 0))
    );
  }, [effectiveRunMode, config.apiKey, account]);

  const { activeModelName, activeModeBadge } = useMemo(() => {
    if (effectiveRunMode === "byok_session") {
      return {
        activeModelName:
          config.model.trim() || LLM_PROVIDER_META[config.provider].defaultModel,
        activeModeBadge: `${t("ai.chat.modeSessionBadge")} · ${LLM_PROVIDER_META[config.provider].label}`,
      };
    }
    if (effectiveRunMode === "byok_vault") {
      const p = account.byok?.provider || config.provider;
      const meta = LLM_PROVIDER_META[p] || LLM_PROVIDER_META.openai;
      return {
        activeModelName: account.byok?.model || config.model.trim() || meta.defaultModel,
        activeModeBadge: `${t("ai.chat.modeVaultBadge")} · ${meta.label}`,
      };
    }
    if (effectiveRunMode === "managed") {
      const mp = account.aiLimits.managedProvider || "gemini";
      const label = LLM_PROVIDER_META[mp]?.label || mp;
      return {
        activeModelName: account.aiLimits.managedModel,
        activeModeBadge: `${t("ai.chat.modeAdminBadge")} · ${label}`,
      };
    }
    const tp = account.aiLimits.trialProvider || "gemini";
    const tLabel = LLM_PROVIDER_META[tp]?.label || tp;
    return {
      activeModelName: account.aiLimits.trialModel,
      activeModeBadge: !account.authenticated
        ? t("ai.chat.modeTrialBadge", {
            remaining: account.aiLimits.maxTrialCount,
            limit: account.aiLimits.maxTrialCount,
          })
        : account.isAdmin
        ? `${t("ai.chat.modeAdminBadge")} · ${tLabel}`
        : `${tLabel} · ${t("ai.chat.modeTrialBadge", {
            remaining: account.trial?.remaining ?? 0,
            limit: account.aiLimits.maxTrialCount,
          })}`,
    };
  }, [effectiveRunMode, config.provider, config.model, account, t]);

  const triggerFetchModels = useCallback(async () => {
    modelsAbortRef.current?.abort();
    const controller = new AbortController();
    modelsAbortRef.current = controller;

    const provider = !isDraftByok
      ? isAdminManaged
        ? account.aiLimits.managedProvider || "gemini"
        : account.aiLimits.trialProvider || "gemini"
      : draftConfig.provider;
    const typedKey = draftConfig.apiKey.trim();
    const byokStorage = draftConfig.byokStorage === "session" ? "session" : "vault";

    let fetchMode: AiAccessMode;
    let apiKeyForFetch = "";

    if (!isDraftByok) {
      fetchMode = isAdminManaged ? "managed" : "trial";
    } else if (typedKey) {
      // Allow live discovery using a newly entered key before saving
      fetchMode = "byok_session";
      apiKeyForFetch = typedKey;
    } else if (
      byokStorage === "vault" &&
      account.authenticated &&
      account.byok?.configured &&
      account.byok.provider === provider
    ) {
      fetchMode = "byok_vault";
    } else {
      fetchMode = "byok_session";
      apiKeyForFetch = config.provider === provider ? config.apiKey.trim() : "";
    }

    if (fetchMode === "byok_session" && !apiKeyForFetch) {
      const cacheKey = `${provider}:${provider === "custom" ? (draftConfig.baseUrl || "").trim() : ""}`;
      const cached = modelCacheRef.current.get(cacheKey);
      if (cached && cached.length > 0) {
        setLiveModels(cached);
        setModelsSource("cache");
        setModelsError("Enter an API key and click Refresh for live models.");
      } else {
        setLiveModels(getProviderFallbackModels(provider));
        setModelsSource("fallback");
        setModelsError("Enter an API key and click Refresh to fetch live models.");
      }
      setModelsLoading(false);
      return;
    }

    setModelsLoading(true);
    setModelsError(null);
    try {
      const result = await fetchLiveModelsWithFallback(
        {
          provider,
          mode: fetchMode,
          apiKey: apiKeyForFetch,
          baseUrl: draftConfig.baseUrl,
          signal: controller.signal,
        },
        modelCacheRef.current
      );
      if (controller.signal.aborted) return;
      setLiveModels(result.models);
      setModelsSource(result.source);
      setModelsError(result.error || null);
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        return;
      }
      if (!controller.signal.aborted) {
        setLiveModels(getProviderFallbackModels(provider));
        setModelsSource("fallback");
        setModelsError(err instanceof Error ? err.message : "Failed to load models.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setModelsLoading(false);
      }
    }
  }, [
    draftConfig.provider,
    draftConfig.apiKey,
    draftConfig.baseUrl,
    draftConfig.byokStorage,
    isDraftByok,
    isAdminManaged,
    account.authenticated,
    account.byok?.configured,
    account.byok?.provider,
    account.aiLimits.managedProvider,
    account.aiLimits.trialProvider,
    config.provider,
    config.apiKey,
  ]);

  const triggerFetchModelsRef = useRef(triggerFetchModels);
  triggerFetchModelsRef.current = triggerFetchModels;

  // Fetch live models every time the AI settings screen opens or provider/auth changes while open
  useEffect(() => {
    if (!open || !settingsOpen) {
      modelsAbortRef.current?.abort();
      return;
    }
    void triggerFetchModelsRef.current();
    return () => {
      modelsAbortRef.current?.abort();
    };
  }, [
    open,
    settingsOpen,
    draftConfig.provider,
    draftConfig.byokStorage,
    draftConfig.mode,
    account.authenticated,
    account.byok?.configured,
  ]);

  useEffect(() => {
    if (isResizing) return;
    try {
      localStorage.setItem(DRAWER_WIDTH_STORAGE_KEY, String(drawerWidth));
    } catch {}
  }, [drawerWidth, isResizing]);

  useEffect(() => {
    const onWindowResize = () => {
      setDrawerWidth((prev) => clampDrawerWidth(prev));
    };
    window.addEventListener("resize", onWindowResize);
    return () => window.removeEventListener("resize", onWindowResize);
  }, []);

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = drawerWidth;
    setIsResizing(true);
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";

    const onPointerMove = (ev: PointerEvent) => {
      setDrawerWidth(clampDrawerWidth(startWidth + (startX - ev.clientX)));
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setIsResizing(false);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  };

  const handleResizeDoubleClick = () => {
    const wide = clampDrawerWidth(WIDE_DRAWER_WIDTH);
    const next = Math.abs(drawerWidth - DEFAULT_DRAWER_WIDTH) < 40 ? wide : DEFAULT_DRAWER_WIDTH;
    setDrawerWidth(next);
    onAnnounce(t("ai.settings.panelWidthToast", { width: next }));
  };

  const handleResizeKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setDrawerWidth((w) => clampDrawerWidth(w + 32));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setDrawerWidth((w) => clampDrawerWidth(w - 32));
    } else if (e.key === "Home") {
      e.preventDefault();
      setDrawerWidth(DEFAULT_DRAWER_WIDTH);
    } else if (e.key === "End") {
      e.preventDefault();
      setDrawerWidth(clampDrawerWidth(WIDE_DRAWER_WIDTH));
    }
  };

  // Wipe in-memory session key and model cache if user signs out
  const prevUidRef = useRef<string | null>(account.user?.uid || null);
  useEffect(() => {
    const nextUid = account.user?.uid || null;
    if (prevUidRef.current && prevUidRef.current !== nextUid) {
      setConfig((prev) => ({ ...prev, apiKey: "" }));
      setDraftConfig((prev) => ({ ...prev, apiKey: "" }));
      modelCacheRef.current.clear();
    }
    prevUidRef.current = nextUid;
  }, [account.user?.uid]);

  // Sync non-secret provider/model display from vaulted BYOK when configured
  useEffect(() => {
    if (account.byok?.configured && account.byok.provider) {
      setDraftConfig((prev) => ({
        ...prev,
        provider: account.byok?.provider || prev.provider,
        model: account.byok?.model || prev.model,
        baseUrl: account.byok?.baseUrl ?? prev.baseUrl,
      }));
    }
  }, [account.byok]);

  useEffect(() => {
    saveLlmConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    if (activeConversation?.id) {
      saveActiveConversationId(activeConversation.id);
    }
  }, [activeConversation?.id]);

  // Hydrate oversized draft files without overwriting edits made before IDB resolves
  useEffect(() => {
    let cancelled = false;
    const initial = initialDraftRef.current;
    void loadLlmComposerDraftAsync().then((idbDraft) => {
      if (cancelled || draftDirtyRef.current || !idbDraft) return;
      if (
        idbDraft.files.length > 0 &&
        ((initial?.files.length || 0) === 0 || idbDraft.updatedAt >= (initial?.updatedAt || 0))
      ) {
        stagedFilesRef.current = idbDraft.files;
        setStagedFiles(idbDraft.files);
      }
      if (!initial?.prompt && idbDraft.prompt) {
        promptRef.current = idbDraft.prompt;
        setPrompt(idbDraft.prompt);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Flush pending draft writes if user reloads or closes the browser tab
  useEffect(() => {
    const flushDraft = () => {
      if (!draftDirtyRef.current) return;
      if (draftIdbTimerRef.current !== null) {
        window.clearTimeout(draftIdbTimerRef.current);
        draftIdbTimerRef.current = null;
      }
      saveLlmComposerDraftSync(promptRef.current, stagedFilesRef.current);
      void saveLlmComposerDraftIdb(promptRef.current, stagedFilesRef.current);
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener("beforeunload", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener("beforeunload", flushDraft);
      if (draftIdbTimerRef.current !== null) {
        window.clearTimeout(draftIdbTimerRef.current);
        draftIdbTimerRef.current = null;
      }
    };
  }, []);

  const updatePromptDraft = (nextPrompt: string) => {
    draftDirtyRef.current = true;
    promptRef.current = nextPrompt;
    setPrompt(nextPrompt);
    saveLlmComposerDraftSync(nextPrompt, stagedFilesRef.current);
    if (draftIdbTimerRef.current !== null) {
      window.clearTimeout(draftIdbTimerRef.current);
    }
    draftIdbTimerRef.current = window.setTimeout(() => {
      draftIdbTimerRef.current = null;
      void saveLlmComposerDraftIdb(promptRef.current, stagedFilesRef.current);
    }, 250);
  };

  const updateStagedFilesDraft = (updater: (prev: LlmChatFile[]) => LlmChatFile[]) => {
    draftDirtyRef.current = true;
    if (draftIdbTimerRef.current !== null) {
      window.clearTimeout(draftIdbTimerRef.current);
      draftIdbTimerRef.current = null;
    }
    const nextFiles = updater(stagedFilesRef.current);
    stagedFilesRef.current = nextFiles;
    setStagedFiles(nextFiles);
    void saveLlmComposerDraft(promptRef.current, nextFiles);
  };

  const resetComposerDraft = () => {
    draftDirtyRef.current = true;
    if (draftIdbTimerRef.current !== null) {
      window.clearTimeout(draftIdbTimerRef.current);
      draftIdbTimerRef.current = null;
    }
    promptRef.current = "";
    stagedFilesRef.current = [];
    setPrompt("");
    setStagedFiles([]);
    void clearLlmComposerDraft();
  };

  useEffect(() => {
    if (open && !historyViewOpen && !settingsOpen) {
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
  }, [open, historyViewOpen, settingsOpen]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector("dialog[open]")) return;
        if (document.querySelector(".mf-llm-combobox-listbox")) return;
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  useEffect(() => {
    if (open && !historyViewOpen && !settingsOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, sending, open, historyViewOpen, settingsOpen]);

  const relatedTargetNodes = useMemo(
    () => findRelatedNodes(doc, prompt, selectedIds),
    [doc, prompt, selectedIds]
  );

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    setUploadingFiles(true);
    try {
      const processed: LlmChatFile[] = [];
      for (const file of incoming) {
        processed.push(await readFileForChat(file));
      }
      updateStagedFilesDraft((prev) => [...prev, ...processed]);
      onAnnounce(t("ai.chat.stagedFiles", { count: processed.length }));
    } catch (err) {
      onAnnounce(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("ai.chat.attachFailed")
        )
      );
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleSwitchMode = (nextMode: "managed" | "byok") => {
    const resolvedMode: AiAccessMode =
      nextMode === "byok"
        ? draftConfig.byokStorage === "session"
          ? "byok_session"
          : "byok_vault"
        : isAdminManaged
        ? "managed"
        : "trial";
    const nextCfg: LlmConfig = { ...config, mode: resolvedMode };
    setConfig(nextCfg);
    setDraftConfig((prev) => ({ ...prev, mode: resolvedMode }));
    saveLlmConfig(nextCfg);
    const msg =
      nextMode === "byok"
        ? t("ai.settings.switchedByok")
        : isAdminManaged
        ? t("ai.settings.switchedManaged")
        : t("ai.settings.switchedTrial");
    setSettingsFeedback(msg);
    onAnnounce(msg);
  };

  const handleDeleteVaultKey = async () => {
    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      await deleteByokVaultKey();
      await onRefreshAccount();
      setSettingsFeedback(t("ai.settings.deletedVaultNotice"));
      onAnnounce(t("ai.settings.deletedVaultToast"));
    } catch (err) {
      setSettingsFeedback(
        translateError(
          (err as { code?: string })?.code,
          err instanceof Error ? err.message : t("ai.settings.deleteVaultFailed")
        )
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveConfig = async (e?: FormEvent) => {
    e?.preventDefault();
    setSettingsFeedback(null);
    const storageMode: ByokStorageMode = draftConfig.byokStorage === "session" ? "session" : "vault";
    const resolvedMode: AiAccessMode = storageMode === "session" ? "byok_session" : "byok_vault";
    const model =
      draftConfig.model.trim() || LLM_PROVIDER_META[draftConfig.provider].defaultModel;
    const baseUrl = draftConfig.baseUrl?.trim() || "";
    const trimmedKey = draftConfig.apiKey.trim();
    const temperature =
      typeof draftConfig.temperature === "number" && Number.isFinite(draftConfig.temperature)
        ? draftConfig.temperature
        : 0.2;
    const systemPromptOverride = draftConfig.systemPromptOverride?.trim() || "";

    if (storageMode === "vault") {
      if (!account.authenticated) {
        setSettingsFeedback(t("ai.settings.signInForVault"));
        onOpenAuth();
        return;
      }
      if (!trimmedKey && !account.byok?.configured) {
        setSettingsFeedback(t("ai.settings.enterVaultKey"));
        return;
      }
      setSavingSettings(true);
      try {
        await saveByokVaultKey({
          provider: draftConfig.provider,
          model,
          baseUrl,
          apiKey: trimmedKey || undefined,
        });
        await onRefreshAccount();
        const cleaned: LlmConfig = {
          provider: draftConfig.provider,
          apiKey: "", // Never retained in client memory once vaulted
          model,
          baseUrl,
          mode: "byok_vault",
          byokStorage: "vault",
          temperature,
          systemPromptOverride,
        };
        setConfig(cleaned);
        setDraftConfig(cleaned);
        saveLlmConfig(cleaned);
        setSettingsOpen(false);
        onAnnounce(t("ai.settings.savedVaultToast"));
        requestAnimationFrame(() => textareaRef.current?.focus());
      } catch (err) {
        setSettingsFeedback(
          translateError(
            (err as { code?: string })?.code,
            err instanceof Error ? err.message : t("ai.settings.saveVaultFailed")
          )
        );
      } finally {
        setSavingSettings(false);
      }
      return;
    }

    // Session-Only (RAM): kept strictly in React state, never written to localStorage
    if (!trimmedKey) {
      setSettingsFeedback(t("ai.settings.enterSessionKey"));
      return;
    }
    const sessionCfg: LlmConfig = {
      provider: draftConfig.provider,
      apiKey: trimmedKey,
      model,
      baseUrl,
      mode: resolvedMode,
      byokStorage: "session",
      temperature,
      systemPromptOverride,
    };
    setConfig(sessionCfg);
    setDraftConfig(sessionCfg);
    saveLlmConfig(sessionCfg); // Automatically strips apiKey before localStorage persistence
    setSettingsOpen(false);
    onAnnounce(
      t("ai.settings.sessionReadyToast", {
        provider: LLM_PROVIDER_META[sessionCfg.provider].label,
      })
    );
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const updateConversationMessages = (
    convId: string,
    updater: (prevMsgs: LlmChatMessage[]) => LlmChatMessage[]
  ) => {
    const now = new Date().toISOString();
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== convId) return c;
        const nextMsgs = updater(c.messages);
        return {
          ...c,
          title: deriveConversationTitle(nextMsgs),
          updatedAt: now,
          messages: nextMsgs,
        };
      })
    );
  };

  const handleNewConversation = () => {
    if (activeConversation && activeConversation.messages.length === 0) {
      setHistoryViewOpen(false);
      setSettingsOpen(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
      return;
    }
    const fresh = createNewConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConversationId(fresh.id);
    setHistoryViewOpen(false);
    setSettingsOpen(false);
    resetComposerDraft();
    onAnnounce(t("ai.history.startedToast"));
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleDeleteConversation = (convId: string) => {
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== convId);
      if (remaining.length === 0) {
        const fresh = createNewConversation();
        setActiveConversationId(fresh.id);
        return [fresh];
      }
      if (convId === activeConversation?.id) {
        setActiveConversationId(remaining[0].id);
      }
      return remaining;
    });
    onAnnounce(t("ai.history.deletedToast"));
  };

  const handleClearAllConversations = () => {
    const fresh = createNewConversation();
    setConversations([fresh]);
    setActiveConversationId(fresh.id);
    onAnnounce(t("ai.history.clearedToast"));
  };

  const executeLlmTurn = async (
    convId: string,
    historyUpToUserMsg: LlmChatMessage[],
    userFiles: LlmChatFile[]
  ) => {
    setSending(true);
    try {
      const curDoc = docRef.current;
      const curSelected = selectedIdsRef.current;
      const curPrimary = primarySelectedIdRef.current;
      const systemPrompt = buildMindMapSystemPrompt(
        curDoc,
        curSelected,
        userFiles,
        isUsingByok ? config.systemPromptOverride : undefined
      );
      const effectiveConfig: LlmConfig =
        effectiveRunMode === "managed"
          ? (() => {
              const provider = account.aiLimits.managedProvider || "gemini";
              const model =
                account.aiLimits.managedModel || LLM_PROVIDER_META[provider].defaultModel;
              return {
                ...config,
                provider,
                model,
                apiKey: "",
                baseUrl: "",
                mode: "managed",
                temperature: undefined,
                systemPromptOverride: "",
              };
            })()
          : effectiveRunMode === "trial"
          ? (() => {
              const provider = account.aiLimits.trialProvider || "gemini";
              const model =
                account.aiLimits.trialModel || LLM_PROVIDER_META[provider].defaultModel;
              return {
                ...config,
                provider,
                model,
                apiKey: "",
                baseUrl: "",
                mode: "trial",
                temperature: undefined,
                systemPromptOverride: "",
              };
            })()
          : config;
      let replyMeta: { truncated?: boolean; finishReason?: string } = {};
      const rawReply = await callLlmProvider({
        config: effectiveConfig,
        mode: effectiveRunMode,
        systemPrompt,
        messages: historyUpToUserMsg,
        onMeta: (meta) => {
          replyMeta = meta;
        },
      });

      const applied = parseAndApplyLlmResponse(
        docRef.current,
        rawReply,
        curPrimary,
        userFiles,
        replyMeta
      );

      if (applied.doc !== docRef.current) {
        onApplyDocChange(applied.doc, applied.firstAffectedNodeId);
      }

      const assistantMessage: LlmChatMessage = {
        id: makeId("msg"),
        role: "assistant",
        content: applied.explanation,
        createdAt: new Date().toISOString(),
        affectedNodes: applied.affectedNodes,
        followUps: applied.followUps.length > 0 ? applied.followUps : undefined,
      };
      updateConversationMessages(convId, (prev) => [...prev, assistantMessage]);
      if (effectiveRunMode === "trial" || effectiveRunMode === "managed") {
        void onRefreshAccount();
      }
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : t("common.unknownError");
      const status = err instanceof LlmApiError && err.status ? ` (HTTP ${err.status})` : "";
      const rawError = err instanceof LlmApiError ? err.rawError : undefined;
      const errCode = err instanceof LlmApiError ? err.code : undefined;
      const localizedErr = translateError(errCode, rawMsg);
      const msgId = makeId("msg");

      if (errCode) {
        setErrorCodes((prev) => ({ ...prev, [msgId]: errCode }));
      }

      updateConversationMessages(convId, (prev) => [
        ...prev,
        {
          id: msgId,
          role: "error",
          content: `${t("ai.chat.roleError")}${status}: ${localizedErr}`,
          createdAt: new Date().toISOString(),
          rawError,
        },
      ]);

      if (errCode === "AI_QUOTA_EXCEEDED" && account.authenticated && onRequestQuotaIncrease) {
        onRequestQuotaIncrease("ai");
      }
    } finally {
      setSending(false);
    }
  };

  const pushPreflightError = (convId: string, msgText: string, code: string) => {
    const errId = makeId("msg");
    setErrorCodes((prev) => ({ ...prev, [errId]: code }));
    updateConversationMessages(convId, (prev) => [
      ...prev,
      {
        id: errId,
        role: "error",
        content: msgText,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const checkPreflightAccess = (convId: string): boolean => {
    if (effectiveRunMode === "byok_session" && !config.apiKey.trim()) {
      setSettingsOpen(true);
      setHistoryViewOpen(false);
      pushPreflightError(
        convId,
        t("ai.settings.preflightSessionMissing"),
        "BYOK_MISSING"
      );
      requestAnimationFrame(() => apiKeyInputRef.current?.focus());
      return false;
    }
    if (effectiveRunMode === "byok_vault") {
      if (!account.authenticated) {
        pushPreflightError(
          convId,
          t("ai.settings.preflightVaultAuth"),
          "AUTH_REQUIRED"
        );
        return false;
      }
      if (!account.byok?.configured) {
        setSettingsOpen(true);
        setHistoryViewOpen(false);
        pushPreflightError(
          convId,
          t("ai.settings.preflightVaultMissing"),
          "BYOK_NOT_CONFIGURED"
        );
        return false;
      }
    }
    if (effectiveRunMode === "trial") {
      if (!account.authenticated) {
        pushPreflightError(
          convId,
          t("ai.settings.preflightTrialAuth", { count: account.aiLimits.maxTrialCount }),
          "AUTH_REQUIRED"
        );
        return false;
      }
      if (!account.isAdmin && account.firebaseConfigured && !account.user?.emailVerified) {
        pushPreflightError(
          convId,
          t("ai.settings.preflightVerifyEmail"),
          "EMAIL_NOT_VERIFIED"
        );
        return false;
      }
      if (!account.isAdmin && (account.trial?.remaining ?? 0) <= 0) {
        pushPreflightError(
          convId,
          t("ai.settings.preflightTrialExhausted", { count: account.aiLimits.maxTrialCount }),
          "TRIAL_EXHAUSTED"
        );
        return false;
      }
    }
    return true;
  };

  const submitPrompt = async (overridePrompt?: string) => {
    const isFollowUp = typeof overridePrompt === "string";
    const trimmed = (isFollowUp ? overridePrompt : prompt).trim();
    const currentFiles = isFollowUp ? [] : stagedFiles;
    if ((!trimmed && currentFiles.length === 0) || sending || uploadingFiles) return;
    if (!activeConversation) return;

    const convId = activeConversation.id;
    const userMessage: LlmChatMessage = {
      id: makeId("msg"),
      role: "user",
      content:
        trimmed ||
        t("ai.chat.analyzeAttachedFiles", {
          files: currentFiles.map((f) => f.name).join(", "),
        }),
      createdAt: new Date().toISOString(),
      files: currentFiles,
    };

    const nextHistory = [...activeConversation.messages, userMessage];
    updateConversationMessages(convId, () => nextHistory);
    if (!isFollowUp) {
      resetComposerDraft();
    }
    setHistoryViewOpen(false);
    setSettingsOpen(false);

    if (!checkPreflightAccess(convId)) return;

    await executeLlmTurn(convId, nextHistory, currentFiles);
  };

  const handleRetryError = async (errorMessageId: string) => {
    if (sending || uploadingFiles || !activeConversation) return;

    const convId = activeConversation.id;
    const msgs = activeConversation.messages;
    const errIdx = msgs.findIndex((m) => m.id === errorMessageId);
    if (errIdx < 0) return;

    let userIdx = -1;
    for (let i = errIdx - 1; i >= 0; i--) {
      if (msgs[i].role === "user") {
        userIdx = i;
        break;
      }
    }

    if (userIdx < 0) {
      updateConversationMessages(convId, (prev) => prev.filter((m) => m.id !== errorMessageId));
      return;
    }

    if (!checkPreflightAccess(convId)) return;

    const userFiles = msgs[userIdx].files || [];
    const retryHistory = msgs.slice(0, userIdx + 1);
    updateConversationMessages(convId, (prev) => prev.filter((m) => m.id !== errorMessageId));
    await executeLlmTurn(convId, retryHistory, userFiles);
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) {
      await handleFilesSelected(files);
    }
  };

  const sortedConversations = useMemo(() => {
    return [...conversations].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [conversations]);

  return (
    <>
      {/* Bottom-right Circular LLM Trigger Button */}
      <button
        type="button"
        className={`mf-llm-fab ${open ? "is-open" : ""}`}
        aria-label={
          open ? t("ai.fabCloseAria") : t("ai.fabOpenAria")
        }
        aria-expanded={open}
        aria-controls={drawerId}
        title={t("ai.fabTitle")}
        onClick={onToggleOpen}
      >
        {open ? (
          <X size={22} aria-hidden="true" />
        ) : (
          <img
            src={lazyAiIconUrl}
            alt=""
            aria-hidden="true"
            width={50}
            height={50}
            decoding="async"
            className="mf-llm-fab-icon"
          />
        )}
        <span
          className={`mf-llm-fab-status ${isAiReady ? "is-ready" : "is-missing-key"}`}
          aria-hidden="true"
        />
      </button>

      {/* Right-side Sliding Chatbox Section */}
      <aside
        id={drawerId}
        className={`mf-llm-drawer ${open ? "is-open" : ""} ${dragActive ? "is-drag-over" : ""} ${
          isResizing ? "is-resizing" : ""
        }`}
        style={{ "--llm-drawer-width": `${drawerWidth}px` } as React.CSSProperties}
        aria-label={t("ai.drawerAria")}
        aria-hidden={!open}
        {...(!open ? ({ inert: "" } as Record<string, string>) : {})}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragActive(false);
        }}
        onDrop={(e) => void handleDrop(e)}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("ai.resizeAria")}
          aria-valuemin={MIN_DRAWER_WIDTH}
          aria-valuemax={getMaxDrawerWidth()}
          aria-valuenow={Math.round(drawerWidth)}
          title={t("ai.resizeTitle")}
          className={`mf-llm-resize-handle ${isResizing ? "is-resizing" : ""}`}
          onPointerDown={handleResizePointerDown}
          onDoubleClick={handleResizeDoubleClick}
          onKeyDown={handleResizeKeyDown}
        >
          <span className="mf-llm-resize-pill" aria-hidden="true">
            <GripVertical size={14} />
          </span>
        </button>

        <div className="mf-llm-drawer-inner">
          <header className="mf-llm-drawer-header">
            <div className="mf-llm-drawer-title">
              <img
                src={lazyAiIconUrl}
                alt=""
                aria-hidden="true"
                width={20}
                height={20}
                decoding="async"
                className="mf-llm-header-icon"
              />
              <span>{t("ai.title")}</span>
            </div>

            <div className="mf-llm-header-actions">
              <button
                type="button"
                className="mf-btn"
                title={t("ai.newConversation")}
                aria-label={t("ai.newConversation")}
                onClick={handleNewConversation}
              >
                <MessageSquarePlus size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`mf-btn ${historyViewOpen ? "is-active" : ""}`}
                aria-pressed={historyViewOpen}
                title={t("ai.historyTitle")}
                aria-label={t("ai.historyTitle")}
                onClick={() => {
                  setHistoryViewOpen((v) => !v);
                  setSettingsOpen(false);
                }}
              >
                <History size={16} aria-hidden="true" />
                <span className="mf-llm-badge-count">{conversations.length}</span>
              </button>
              <button
                type="button"
                className={`mf-btn ${settingsOpen ? "is-active" : ""}`}
                aria-pressed={settingsOpen}
                title={t("ai.settingsTitle")}
                aria-label={t("ai.settingsTitle")}
                onClick={() => {
                  setSettingsOpen((v) => !v);
                  setHistoryViewOpen(false);
                }}
              >
                <KeyRound size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mf-btn"
                title={t("ai.closeAssistantTitle")}
                aria-label={t("ai.closeAssistant")}
                onClick={onClose}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          {settingsOpen ? (
            <AiSettingsPanel
              account={account}
              draftConfig={draftConfig}
              setDraftConfig={setDraftConfig}
              isUsingByok={isUsingByok}
              isDraftByok={isDraftByok}
              isAdminManaged={isAdminManaged}
              savingSettings={savingSettings}
              settingsFeedback={settingsFeedback}
              liveModels={liveModels}
              modelsLoading={modelsLoading}
              modelsSource={modelsSource}
              modelsError={modelsError}
              apiKeyInputRef={apiKeyInputRef}
              onSwitchMode={handleSwitchMode}
              onSaveConfig={handleSaveConfig}
              onDeleteVaultKey={handleDeleteVaultKey}
              onRefreshModels={() => void triggerFetchModels()}
              onOpenAuth={onOpenAuth}
              onRequestQuotaIncrease={onRequestQuotaIncrease}
              onBackToChat={() => setSettingsOpen(false)}
            />
          ) : historyViewOpen ? (
            <AiHistoryView
              conversations={sortedConversations}
              activeConversationId={activeConversation?.id}
              hasMessagesInActive={messages.length > 0}
              onSelectConversation={(convId) => {
                setActiveConversationId(convId);
                setHistoryViewOpen(false);
              }}
              onNewConversation={handleNewConversation}
              onBackToChat={() => setHistoryViewOpen(false)}
              onDeleteConversation={handleDeleteConversation}
              onClearAllConversations={handleClearAllConversations}
            />
          ) : (
            <AiChatView
              drawerOpen={open}
              messages={messages}
              sending={sending}
              uploadingFiles={uploadingFiles}
              prompt={prompt}
              stagedFiles={stagedFiles}
              relatedTargetNodes={relatedTargetNodes}
              expandedRawErrors={expandedRawErrors}
              errorCodes={errorCodes}
              account={account}
              activeModelName={activeModelName}
              activeModeBadge={activeModeBadge}
              settingsOpen={settingsOpen}
              textareaRef={textareaRef}
              fileInputRef={fileInputRef}
              messagesEndRef={messagesEndRef}
              onUpdatePrompt={updatePromptDraft}
              onRemoveStagedFile={(fileId) =>
                updateStagedFilesDraft((prev) => prev.filter((item) => item.id !== fileId))
              }
              onFilesSelected={handleFilesSelected}
              onSubmitPrompt={() => submitPrompt()}
              onSendFollowUp={(q) => void submitPrompt(q)}
              onRetryError={handleRetryError}
              onToggleRawError={(msgId) =>
                setExpandedRawErrors((prev) => ({
                  ...prev,
                  [msgId]: !prev[msgId],
                }))
              }
              onFocusNode={onFocusNode}
              onOpenClassicMarkdownPaste={onOpenClassicMarkdownPaste}
              onOpenAuth={onOpenAuth}
              onSwitchToByokAndOpenSettings={() => {
                handleSwitchMode("byok");
                setSettingsOpen(true);
              }}
              onOpenSettings={() => {
                setSettingsOpen(true);
                requestAnimationFrame(() => apiKeyInputRef.current?.focus());
              }}
              onRequestQuotaIncrease={onRequestQuotaIncrease}
              onAnnounce={onAnnounce}
            />
          )}
        </div>
      </aside>
    </>
  );
}
