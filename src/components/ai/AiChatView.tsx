import {
  useId,
  type ClipboardEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileText,
  KeyRound,
  Loader2,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import type {
  LlmChatFile,
  LlmChatMessage,
  MindMapNode,
  UserAccountState,
} from "../../types/mindmap";
import { renderRichNodeContent } from "../../utils/llmMathNormalizer";
import { getNodeShortLabel } from "../../utils/llmMindMapAgent";
import { actionLabel, formatFileSize, formatTime } from "./formatters";

interface AiChatViewProps {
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
}

export function AiChatView({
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
}: AiChatViewProps) {
  const inputId = useId();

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
            <Sparkles size={26} aria-hidden="true" />
            <h4>Ask AI to Build or Update Your Map</h4>
            <p>
              Paste a prompt or drop any file (documents, code, PDFs, images, CSVs, archives). AI
              will create new branches or update matching nodes and show you every node it
              modified.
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
          <div className="mf-llm-msg is-assistant is-loading">
            <Loader2 size={15} className="mf-spin" aria-hidden="true" />
            <span>Analyzing map &amp; applying node updates…</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Composer with Live Related Nodes Target Preview & Universal File Upload */}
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
            {stagedFiles.map((f) => (
              <div key={f.id} className="mf-llm-staged-chip">
                <FileText size={12} aria-hidden="true" />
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
            ))}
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
            placeholder="Paste prompt or describe nodes to create/modify… (Enter to send, Shift+Enter for newline)"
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
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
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
            <button
              type="button"
              className="mf-chip-btn"
              title="Upload any file type"
              aria-label="Upload any file type"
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
