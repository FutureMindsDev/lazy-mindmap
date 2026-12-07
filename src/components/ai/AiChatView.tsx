import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  AlertCircle,
  AudioLines,
  BookOpen,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Cpu,
  FileText,
  FileUp,
  GitBranch,
  KeyRound,
  ListTree,
  Loader2,
  Mic,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  UserCheck,
  X,
} from "lucide-react";
import lazyBearEmptyUrl from "../../assets/lazy-bear-empty.webp";
import type {
  LlmChatFile,
  LlmChatMessage,
  MindMapNode,
  UserAccountState,
} from "../../types/mindmap";
import { renderRichNodeContent } from "../../utils/llmMathNormalizer";
import { getNodeShortLabel } from "../../utils/llmMindMapAgent";
import {
  audioExtensionForMime,
  getSpeechRecognitionCtor,
  isMediaRecorderSupported,
  mergeVoiceTranscript,
  pickPreferredAudioMimeType,
  type SpeechRecognitionLike,
} from "../../utils/voiceInput";
import { LazyBearMark } from "../LazyBearLockup";
import { useI18n } from "../../i18n/I18nContext";
import { actionLabel, formatFileSize, formatTime } from "./formatters";

interface AiChatViewProps {
  drawerOpen: boolean;
  messages: LlmChatMessage[];
  sending: boolean;
  uploadingFiles: boolean;
  prompt: string;
  stagedFiles: LlmChatFile[];
  relatedTargetNodes: MindMapNode[];
  expandedRawErrors: Record<string, boolean>;
  errorCodes: Record<string, string>;
  account: UserAccountState;
  activeModelName: string;
  activeModeBadge: string;
  settingsOpen: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  onUpdatePrompt: (next: string) => void;
  onRemoveStagedFile: (fileId: string) => void;
  onFilesSelected: (files: FileList | File[]) => Promise<void>;
  onSubmitPrompt: () => Promise<void>;
  onSendFollowUp: (question: string) => void;
  onRetryError: (errorMessageId: string) => Promise<void>;
  onToggleRawError: (msgId: string) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenClassicMarkdownPaste: () => void;
  onOpenAuth: () => void;
  onSwitchToByokAndOpenSettings: () => void;
  onOpenSettings: () => void;
  onRequestQuotaIncrease?: (kind: "ai" | "photo") => void;
  onAnnounce: (msg: string) => void;
}

type VoiceMode = "idle" | "dictating" | "recording";

function formatDuration(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function AiChatView({
  drawerOpen,
  messages,
  sending,
  uploadingFiles,
  prompt,
  stagedFiles,
  relatedTargetNodes,
  expandedRawErrors,
  errorCodes,
  account,
  activeModelName,
  activeModeBadge,
  settingsOpen,
  textareaRef,
  fileInputRef,
  messagesEndRef,
  onUpdatePrompt,
  onRemoveStagedFile,
  onFilesSelected,
  onSubmitPrompt,
  onSendFollowUp,
  onRetryError,
  onToggleRawError,
  onFocusNode,
  onOpenClassicMarkdownPaste,
  onOpenAuth,
  onSwitchToByokAndOpenSettings,
  onOpenSettings,
  onRequestQuotaIncrease,
  onAnnounce,
}: AiChatViewProps) {
  const { t } = useI18n();
  const inputId = useId();
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef(prompt);
  promptRef.current = prompt;

  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const onFilesSelectedRef = useRef(onFilesSelected);
  onFilesSelectedRef.current = onFilesSelected;
  const onUpdatePromptRef = useRef(onUpdatePrompt);
  onUpdatePromptRef.current = onUpdatePrompt;
  const onAnnounceRef = useRef(onAnnounce);
  onAnnounceRef.current = onAnnounce;

  const stopVoiceCapture = useCallback((discardRecording = false) => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }

    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      if (discardRecording) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
      }
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (discardRecording) {
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    setVoiceMode("idle");
    setInterimTranscript("");
    setRecordingSeconds(0);
  }, []);

  useEffect(() => {
    if (!drawerOpen) {
      stopVoiceCapture(true);
    }
  }, [drawerOpen, stopVoiceCapture]);

  useEffect(() => {
    return () => {
      stopVoiceCapture(true);
    };
  }, [stopVoiceCapture]);

  const startMediaRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickPreferredAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        if (recordTimerRef.current !== null) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setVoiceMode("idle");
        setRecordingSeconds(0);
        setVoiceFeedback(t("ai.chat.voiceRecordFailed"));
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        if (recordTimerRef.current !== null) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setVoiceMode("idle");
        setRecordingSeconds(0);

        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: finalMime });
          if (blob.size > 0) {
            const ext = audioExtensionForMime(finalMime);
            const file = new File([blob], `voice-prompt-${Date.now()}.${ext}`, {
              type: finalMime,
            });
            void onFilesSelectedRef.current([file]);
            onAnnounceRef.current(t("ai.chat.voiceAttached"));
          }
        }
      };

      setVoiceFeedback(null);
      setRecordingSeconds(0);
      setVoiceMode("recording");
      recorder.start(250);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
      onAnnounceRef.current(t("ai.chat.voiceRecording"));
    } catch (err) {
      const msg =
        err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
          ? t("ai.chat.voiceMicDenied")
          : t("ai.chat.voiceMicError");
      setVoiceMode("idle");
      setVoiceFeedback(msg);
      onAnnounceRef.current(msg);
    }
  };

  const handleToggleVoice = async () => {
    if (voiceMode === "dictating") {
      stopVoiceCapture(true);
      onAnnounce(t("ai.chat.voiceDictationStopped"));
      return;
    }
    if (voiceMode === "recording") {
      stopVoiceCapture(false);
      return;
    }

    setVoiceFeedback(null);
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (RecognitionCtor) {
      try {
        const recognition = new RecognitionCtor();
        recognition.lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";
        recognition.interimResults = true;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event) => {
          let finalSegment = "";
          let interimSegment = "";
          const startIdx = event.resultIndex ?? 0;
          for (let i = startIdx; i < event.results.length; i++) {
            const res = event.results[i];
            const transcript = res?.[0]?.transcript || "";
            if (res?.isFinal) {
              finalSegment += transcript;
            } else {
              interimSegment += transcript;
            }
          }
          setInterimTranscript(interimSegment.trim());
          if (finalSegment.trim()) {
            const merged = mergeVoiceTranscript(promptRef.current, finalSegment);
            onUpdatePromptRef.current(merged);
            textareaRef.current?.focus();
          }
        };

        recognition.onerror = (event) => {
          const code = event?.error || "";
          recognitionRef.current = null;
          setVoiceMode("idle");
          setInterimTranscript("");

          if (code === "aborted") return;
          if (code === "not-allowed" || code === "service-not-allowed") {
            setVoiceFeedback(t("ai.chat.voiceMicBlocked"));
            return;
          }
          if (code === "no-speech") {
            setVoiceFeedback(t("ai.chat.voiceNoSpeech"));
            return;
          }
          if (isMediaRecorderSupported()) {
            setVoiceFeedback(t("ai.chat.voiceFallbackRecord"));
            void startMediaRecording();
          } else {
            setVoiceFeedback(t("ai.chat.voiceUnavailable"));
          }
        };

        recognition.onend = () => {
          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
          }
          setVoiceMode((prev) => (prev === "dictating" ? "idle" : prev));
          setInterimTranscript("");
        };

        recognitionRef.current = recognition;
        setVoiceMode("dictating");
        recognition.start();
        onAnnounce(t("ai.chat.voiceListening"));
        return;
      } catch {
        recognitionRef.current = null;
        setVoiceMode("idle");
      }
    }

    if (isMediaRecorderSupported()) {
      await startMediaRecording();
      return;
    }

    setVoiceFeedback(t("ai.chat.voicePickFile"));
    audioFileInputRef.current?.click();
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      void onSubmitPrompt();
    }
  };

  const handlePaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length > 0) {
      e.preventDefault();
      await onFilesSelected(files);
    }
  };

  const promptTemplates = [
    {
      id: "from-file",
      icon: FileUp,
      label: t("ai.chat.tplFromFileLabel"),
      prompt: t("ai.chat.tplFromFilePrompt"),
      needsFile: true,
    },
    {
      id: "brainstorm",
      icon: GitBranch,
      label: t("ai.chat.tplBrainstormLabel"),
      prompt: t("ai.chat.tplBrainstormPrompt"),
      needsFile: false,
    },
    {
      id: "summarize",
      icon: ListTree,
      label: t("ai.chat.tplSummarizeLabel"),
      prompt: t("ai.chat.tplSummarizePrompt"),
      needsFile: false,
    },
    {
      id: "study",
      icon: BookOpen,
      label: t("ai.chat.tplStudyLabel"),
      prompt: t("ai.chat.tplStudyPrompt"),
      needsFile: false,
    },
  ];

  const handleApplyTemplate = (templatePrompt: string, needsFile: boolean) => {
    onUpdatePrompt(templatePrompt);
    if (needsFile && stagedFiles.length === 0) {
      fileInputRef.current?.click();
      return;
    }
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  return (
    <>
      <div className="mf-llm-messages" role="log" aria-live="polite" aria-label={t("ai.chat.messagesAria")}>
        {messages.length === 0 && (
          <div className="mf-llm-empty-state">
            <img
              src={lazyBearEmptyUrl}
              alt={t("ai.chat.emptyTitle")}
              width={168}
              height={168}
              loading="lazy"
              decoding="async"
              className="mf-bear-illustration"
            />
            <h4>{t("ai.chat.emptyTitle")}</h4>
            <p>{t("ai.chat.emptyDesc")}</p>
            <div className="mf-llm-templates" aria-label={t("ai.chat.templatesLabel")}>
              <span className="mf-llm-templates-label">{t("ai.chat.templatesLabel")}</span>
              <div className="mf-llm-template-grid">
                {promptTemplates.map((tpl) => {
                  const Icon = tpl.icon;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      className="mf-llm-template-btn"
                      title={tpl.prompt}
                      onClick={() => handleApplyTemplate(tpl.prompt, tpl.needsFile)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{tpl.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={onOpenClassicMarkdownPaste}
            >
              {t("ai.chat.pasteRawMdBtn")}
            </button>
          </div>
        )}

        {messages.map((msg) => {
          const showRaw = Boolean(expandedRawErrors[msg.id]);
          const code = errorCodes[msg.id];
          const isQuotaCode =
            code === "AI_QUOTA_EXCEEDED" ||
            code === "QUOTA_EXCEEDED" ||
            code === "TRIAL_EXHAUSTED";
          const isByokPromptCode =
            code === "TRIAL_EXHAUSTED" ||
            code === "MANAGED_ADMIN_ONLY" ||
            code === "AI_QUOTA_EXCEEDED" ||
            code === "QUOTA_EXCEEDED" ||
            Boolean(code?.startsWith("TRIAL_ABUSE_"));

          return (
            <div key={msg.id} className={`mf-llm-msg is-${msg.role}`}>
              <div className="mf-llm-msg-header">
                <span className="mf-llm-msg-role">
                  {msg.role === "user"
                    ? t("ai.chat.roleYou")
                    : msg.role === "error"
                    ? t("ai.chat.roleError")
                    : t("ai.chat.roleAssistant")}
                </span>
                <span className="mf-llm-msg-time">{formatTime(msg.createdAt)}</span>
              </div>

              {msg.role === "error" ? (
                <div className="mf-llm-error-box" role="alert">
                  <div className="mf-llm-error-head">
                    <AlertCircle size={15} aria-hidden="true" />
                    <span>{msg.content}</span>
                  </div>
                  <div className="mf-llm-error-actions">
                    <button
                      type="button"
                      className="mf-chip-btn mf-llm-retry-btn"
                      aria-disabled={sending || uploadingFiles ? "true" : undefined}
                      onClick={() => void onRetryError(msg.id)}
                    >
                      <RotateCcw size={12} aria-hidden="true" /> {t("common.retry")}
                    </button>
                    {(code === "AUTH_REQUIRED" ||
                      code === "EMAIL_NOT_VERIFIED" ||
                      (!account.authenticated && code === "AI_QUOTA_EXCEEDED")) && (
                      <button type="button" className="mf-chip-btn" onClick={onOpenAuth}>
                        <UserCheck size={12} aria-hidden="true" /> {t("ai.chat.signInVerify")}
                      </button>
                    )}
                    {account.authenticated && isQuotaCode && onRequestQuotaIncrease && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={() => onRequestQuotaIncrease("ai")}
                      >
                        <Sparkles size={12} aria-hidden="true" /> {t("ai.chat.requestQuota")}
                      </button>
                    )}
                    {isByokPromptCode && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={onSwitchToByokAndOpenSettings}
                      >
                        <KeyRound size={12} aria-hidden="true" /> {t("ai.chat.useByok")}
                      </button>
                    )}
                    <button type="button" className="mf-chip-btn" onClick={onOpenSettings}>
                      <KeyRound size={12} aria-hidden="true" /> {t("ai.chat.aiSettings")}
                    </button>
                    {msg.rawError && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={() => onToggleRawError(msg.id)}
                      >
                        {showRaw ? (
                          <ChevronDown size={12} aria-hidden="true" />
                        ) : (
                          <ChevronRight size={12} aria-hidden="true" />
                        )}
                        {t("ai.chat.rawResponse")}
                      </button>
                    )}
                  </div>
                  {showRaw && msg.rawError && (
                    <pre className="mf-llm-raw-error">{msg.rawError}</pre>
                  )}
                </div>
              ) : (
                <>
                  {msg.role === "assistant" ? (
                    <div
                      className="mf-node-content mf-llm-msg-body"
                      dangerouslySetInnerHTML={{
                        __html: renderRichNodeContent(msg.content),
                      }}
                    />
                  ) : (
                    <div className="mf-llm-msg-body mf-llm-user-text">{msg.content}</div>
                  )}

                  {msg.files && msg.files.length > 0 && (
                    <div className="mf-llm-msg-files">
                      {msg.files.map((f) => {
                        const isImg = (f.mimeType || "").startsWith("image/");
                        const isAudio = (f.mimeType || "").startsWith("audio/");
                        return (
                          <a
                            key={f.id}
                            href={f.url}
                            download={f.name}
                            target="_blank"
                            rel="noreferrer"
                            className="mf-llm-file-pill"
                            title={`${f.name} (${f.mimeType}, ${formatFileSize(f.size)})`}
                          >
                            {isImg ? (
                              <img src={f.url} alt={f.name} className="mf-llm-file-thumb" />
                            ) : isAudio ? (
                              <AudioLines size={13} aria-hidden="true" />
                            ) : (
                              <FileText size={13} aria-hidden="true" />
                            )}
                            <span className="mf-llm-file-name">{f.name}</span>
                            <span className="mf-llm-file-size">{formatFileSize(f.size)}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {msg.affectedNodes && msg.affectedNodes.length > 0 && (
                    <div className="mf-llm-affected-box">
                      <div className="mf-llm-affected-title">
                        {t("ai.chat.affectedNodes", { count: msg.affectedNodes.length })}
                      </div>
                      <div className="mf-llm-affected-chips">
                        {msg.affectedNodes.map((item, idx) => (
                          <button
                            key={`${item.nodeId}-${idx}`}
                            type="button"
                            className={`mf-llm-node-chip is-${item.action}`}
                            title={t("ai.chat.focusNodeTitle", { label: item.nodeLabel })}
                            onClick={() => onFocusNode(item.nodeId)}
                          >
                            <span className="mf-llm-node-action">
                              {actionLabel(item.action)}:
                            </span>{" "}
                            <span>{item.nodeLabel}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {msg.role === "assistant" && msg.followUps && msg.followUps.length > 0 && (
                    <div className="mf-llm-followups">
                      <div className="mf-llm-followups-title">{t("ai.chat.followUpsLabel")}</div>
                      <div className="mf-llm-followup-list">
                        {msg.followUps.map((question, idx) => (
                          <button
                            key={`${msg.id}-fu-${idx}`}
                            type="button"
                            className="mf-llm-followup-btn"
                            aria-disabled={sending || uploadingFiles ? "true" : undefined}
                            onClick={() => {
                              if (sending || uploadingFiles) return;
                              onSendFollowUp(question);
                            }}
                          >
                            <CornerDownRight size={13} aria-hidden="true" />
                            <span>{question}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="mf-llm-msg is-assistant is-loading" role="status">
            <LazyBearMark size={26} animated />
            <span>{t("ai.chat.thinking")}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Composer with Live Related Nodes Target Preview, Voice/Audio & Universal File Upload */}
      <form
        className="mf-llm-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void onSubmitPrompt();
        }}
      >
        <div
          className="mf-llm-target-preview"
          title={t("ai.chat.targetPreviewTitle")}
        >
          <span className="mf-llm-target-label">{t("ai.chat.targetPreviewLabel")}</span>
          <div className="mf-llm-target-chips">
            {relatedTargetNodes.map((n) => (
              <button
                key={n.id}
                type="button"
                className="mf-llm-target-chip"
                onClick={() => onFocusNode(n.id)}
              >
                {getNodeShortLabel(n)}
              </button>
            ))}
          </div>
        </div>

        {stagedFiles.length > 0 && (
          <div className="mf-llm-staged-files">
            {stagedFiles.map((f) => {
              const isAudio = (f.mimeType || "").startsWith("audio/");
              return (
                <div key={f.id} className="mf-llm-staged-chip">
                  {isAudio ? (
                    <AudioLines size={12} aria-hidden="true" />
                  ) : (
                    <FileText size={12} aria-hidden="true" />
                  )}
                  <span className="mf-llm-file-name">{f.name}</span>
                  <span className="mf-llm-file-size">{formatFileSize(f.size)}</span>
                  <button
                    type="button"
                    className="mf-llm-staged-remove"
                    aria-label={t("ai.chat.removeFileAria", { name: f.name })}
                    onClick={() => onRemoveStagedFile(f.id)}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {(voiceMode !== "idle" || voiceFeedback) && (
          <div
            className={`mf-llm-voice-status${voiceMode !== "idle" ? " is-live" : ""}`}
            role="status"
          >
            <span className="mf-llm-voice-status-text">
              {voiceMode === "dictating"
                ? interimTranscript
                  ? t("ai.chat.listeningInterim", { text: interimTranscript })
                  : t("ai.chat.listeningReady")
                : voiceMode === "recording"
                ? t("ai.chat.recordingClip", { duration: formatDuration(recordingSeconds) })
                : voiceFeedback}
            </span>
            {voiceMode === "idle" && voiceFeedback && (
              <div className="mf-llm-voice-status-actions">
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={() => audioFileInputRef.current?.click()}
                >
                  <AudioLines size={12} aria-hidden="true" />
                  <span>{t("ai.chat.uploadAudioClip")}</span>
                </button>
                <button
                  type="button"
                  className="mf-btn mf-llm-voice-dismiss"
                  aria-label={t("ai.chat.dismissVoiceNotice")}
                  onClick={() => setVoiceFeedback(null)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="mf-llm-input-wrap">
          <label htmlFor={inputId} className="sr-only">
            {t("ai.chat.promptAria")}
          </label>
          <textarea
            ref={textareaRef}
            id={inputId}
            rows={3}
            className="mf-llm-textarea"
            placeholder={t("ai.chat.promptPlaceholder")}
            value={prompt}
            onChange={(e) => onUpdatePrompt(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
            onFocus={(e) => {
              const target = e.currentTarget;
              requestAnimationFrame(() => {
                target.scrollIntoView({ block: "nearest" });
              });
            }}
            onPaste={(e) => void handlePaste(e)}
          />
        </div>

        <div className="mf-llm-composer-actions">
          <div className="mf-llm-composer-tools">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onFilesSelected(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <input
              ref={audioFileInputRef}
              type="file"
              accept="audio/*"
              hidden
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  setVoiceFeedback(null);
                  void onFilesSelected(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <button
              type="button"
              className={`mf-chip-btn mf-llm-voice-btn${
                voiceMode !== "idle" ? " is-active" : ""
              }`}
              aria-pressed={voiceMode !== "idle"}
              aria-label={
                voiceMode === "dictating"
                  ? t("ai.chat.stopDictation")
                  : voiceMode === "recording"
                  ? t("ai.chat.stopRecording")
                  : t("ai.chat.speakPromptAria")
              }
              title={
                voiceMode === "dictating"
                  ? t("ai.chat.stopDictation")
                  : voiceMode === "recording"
                  ? t("ai.chat.stopAndAttach")
                  : t("ai.chat.speakPromptTitle")
              }
              onClick={() => void handleToggleVoice()}
              disabled={sending || uploadingFiles}
            >
              {voiceMode !== "idle" ? (
                <Square size={13} aria-hidden="true" />
              ) : (
                <Mic size={14} aria-hidden="true" />
              )}
              <span>
                {voiceMode === "dictating"
                  ? t("ai.chat.voiceStop")
                  : voiceMode === "recording"
                  ? formatDuration(recordingSeconds)
                  : t("ai.chat.voice")}
              </span>
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("ai.chat.uploadFileTitle")}
              aria-label={t("ai.chat.uploadFileTitle")}
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFiles}
            >
              {uploadingFiles ? (
                <Loader2 size={14} className="mf-spin" aria-hidden="true" />
              ) : (
                <Paperclip size={14} aria-hidden="true" />
              )}
              <span>{t("ai.chat.uploadFile")}</span>
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("ai.chat.mdPasteTitle")}
              onClick={onOpenClassicMarkdownPaste}
            >
              {t("ai.chat.mdPaste")}
            </button>
          </div>

          <button
            type="submit"
            className="mf-btn mf-btn-primary mf-llm-send-btn"
            aria-disabled={
              sending || uploadingFiles || (!prompt.trim() && stagedFiles.length === 0)
                ? "true"
                : undefined
            }
          >
            {sending ? (
              <Loader2 size={15} className="mf-spin" aria-hidden="true" />
            ) : (
              <Send size={15} aria-hidden="true" />
            )}
            <span>{sending ? t("ai.chat.applying") : t("ai.chat.send")}</span>
          </button>
        </div>

        <div className="mf-llm-composer-footer">
          <button
            type="button"
            className={`mf-llm-model-btn ${settingsOpen ? "is-active" : ""}`}
            aria-expanded={settingsOpen}
            title={t("ai.chat.modelBtnTitle")}
            onClick={onOpenSettings}
          >
            <Cpu size={14} aria-hidden="true" />
            <span className="mf-llm-model-name">{activeModelName}</span>
            <span className="mf-llm-model-sep" aria-hidden="true">
              ·
            </span>
            <span className="mf-llm-model-mode">{activeModeBadge}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </div>
      </form>
    </>
  );
}
