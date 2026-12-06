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
  ChevronDown,
  ChevronRight,
  Cpu,
  FileText,
  KeyRound,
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
        setVoiceFeedback("Audio recording failed. You can upload an audio clip instead.");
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
            onAnnounceRef.current("Attached voice recording for AI");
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
      onAnnounceRef.current("Recording audio prompt");
    } catch (err) {
      const msg =
        err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
          ? "Microphone permission was denied. You can upload an audio clip instead."
          : "Could not access microphone. You can upload an audio clip instead.";
      setVoiceMode("idle");
      setVoiceFeedback(msg);
      onAnnounceRef.current(msg);
    }
  };

  const handleToggleVoice = async () => {
    if (voiceMode === "dictating") {
      stopVoiceCapture(true);
      onAnnounce("Stopped voice dictation");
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
            setVoiceFeedback("Microphone permission blocked. Upload an audio clip or allow mic access.");
            return;
          }
          if (code === "no-speech") {
            setVoiceFeedback("No speech detected — tap the mic to try again.");
            return;
          }
          if (isMediaRecorderSupported()) {
            setVoiceFeedback("Speech-to-text unavailable; recording audio clip instead.");
            void startMediaRecording();
          } else {
            setVoiceFeedback("Voice dictation unavailable in this browser. Upload an audio clip instead.");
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
        onAnnounce("Listening for voice prompt");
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

    setVoiceFeedback("Live microphone capture is unavailable here — pick an audio file to send.");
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

  return (
    <>
      <div className="mf-llm-messages" role="log" aria-live="polite" aria-label="Chat messages">
        {messages.length === 0 && (
          <div className="mf-llm-empty-state">
            <img
              src={lazyBearEmptyUrl}
              alt="Lazy Bear lounging beside a mind map with a microphone and chat bubble"
              width={168}
              height={168}
              loading="lazy"
              decoding="async"
              className="mf-bear-illustration"
            />
            <h4>Just speak or type — let AI map it</h4>
            <p>
              Tap the microphone to dictate, attach an audio clip or any file (PDFs, images, docs,
              code), or type a prompt — Lazy Bear will branch and update matching nodes for you.
            </p>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={onOpenClassicMarkdownPaste}
            >
              Or paste raw Markdown as Subtree (offline)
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
                    ? "You"
                    : msg.role === "error"
                    ? "API Error"
                    : "LazyMindmap AI"}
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
                      <RotateCcw size={12} aria-hidden="true" /> Retry
                    </button>
                    {(code === "AUTH_REQUIRED" ||
                      code === "EMAIL_NOT_VERIFIED" ||
                      (!account.authenticated && code === "AI_QUOTA_EXCEEDED")) && (
                      <button type="button" className="mf-chip-btn" onClick={onOpenAuth}>
                        <UserCheck size={12} aria-hidden="true" /> Sign In / Verify
                      </button>
                    )}
                    {account.authenticated && isQuotaCode && onRequestQuotaIncrease && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={() => onRequestQuotaIncrease("ai")}
                      >
                        <Sparkles size={12} aria-hidden="true" /> Request Higher Quota
                      </button>
                    )}
                    {isByokPromptCode && (
                      <button
                        type="button"
                        className="mf-chip-btn"
                        onClick={onSwitchToByokAndOpenSettings}
                      >
                        <KeyRound size={12} aria-hidden="true" /> Use BYOK (Free)
                      </button>
                    )}
                    <button type="button" className="mf-chip-btn" onClick={onOpenSettings}>
                      <KeyRound size={12} aria-hidden="true" /> AI Settings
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
                        Raw API response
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
                        Nodes Modified / Created ({msg.affectedNodes.length})
                      </div>
                      <div className="mf-llm-affected-chips">
                        {msg.affectedNodes.map((item, idx) => (
                          <button
                            key={`${item.nodeId}-${idx}`}
                            type="button"
                            className={`mf-llm-node-chip is-${item.action}`}
                            title={`Click to focus node "${item.nodeLabel}"`}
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
                </>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="mf-llm-msg is-assistant is-loading" role="status">
            <LazyBearMark size={26} animated />
            <span>Lazy Bear is mapping your ideas…</span>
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
          title="Related existing nodes that will be considered for modification or branching"
        >
          <span className="mf-llm-target-label">Target / Related Nodes:</span>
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
                    aria-label={`Remove ${f.name}`}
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
                  ? `Listening: “${interimTranscript}”`
                  : "Listening… speak naturally to fill your prompt."
                : voiceMode === "recording"
                ? `Recording audio clip (${formatDuration(recordingSeconds)})… tap Stop to attach.`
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
                  <span>Upload audio clip</span>
                </button>
                <button
                  type="button"
                  className="mf-btn mf-llm-voice-dismiss"
                  aria-label="Dismiss voice notice"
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
            Prompt for AI Mind Map Assistant
          </label>
          <textarea
            ref={textareaRef}
            id={inputId}
            rows={3}
            className="mf-llm-textarea"
            placeholder="Speak with the mic or type what to map… (Enter to send, Shift+Enter for newline)"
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
                  ? "Stop voice dictation"
                  : voiceMode === "recording"
                  ? "Stop audio recording"
                  : "Speak prompt with microphone"
              }
              title={
                voiceMode === "dictating"
                  ? "Stop voice dictation"
                  : voiceMode === "recording"
                  ? "Stop & attach audio recording"
                  : "Speak prompt (voice-to-text or audio clip)"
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
                  ? "Stop"
                  : voiceMode === "recording"
                  ? formatDuration(recordingSeconds)
                  : "Voice"}
              </span>
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title="Upload file or audio clip"
              aria-label="Upload file or audio clip"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFiles}
            >
              {uploadingFiles ? (
                <Loader2 size={14} className="mf-spin" aria-hidden="true" />
              ) : (
                <Paperclip size={14} aria-hidden="true" />
              )}
              <span>Upload File</span>
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title="Open offline Markdown to Subtree paste dialog"
              onClick={onOpenClassicMarkdownPaste}
            >
              MD Paste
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
            <span>{sending ? "Applying…" : "Send"}</span>
          </button>
        </div>

        <div className="mf-llm-composer-footer">
          <button
            type="button"
            className={`mf-llm-model-btn ${settingsOpen ? "is-active" : ""}`}
            aria-expanded={settingsOpen}
            title="Active LLM model — click to open AI Settings"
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
