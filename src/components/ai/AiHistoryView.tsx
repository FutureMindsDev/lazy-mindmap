import { MessageSquare, MessageSquarePlus, Trash2 } from "lucide-react";
import type { LlmConversation } from "../../types/mindmap";
import { formatDateTime } from "./formatters";

interface AiHistoryViewProps {
  conversations: LlmConversation[];
  activeConversationId?: string;
  hasMessagesInActive: boolean;
  onSelectConversation: (convId: string) => void;
  onNewConversation: () => void;
  onBackToChat: () => void;
  onDeleteConversation: (convId: string) => void;
  onClearAllConversations: () => void;
}

export function AiHistoryView({
  conversations,
  activeConversationId,
  hasMessagesInActive,
  onSelectConversation,
  onNewConversation,
  onBackToChat,
  onDeleteConversation,
  onClearAllConversations,
}: AiHistoryViewProps) {
  return (
    <div className="mf-llm-history-view" role="region" aria-label="Conversations history">
      <div className="mf-llm-history-toolbar">
        <span className="mf-llm-history-title">
          Conversations ({conversations.length})
        </span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="mf-chip-btn" onClick={onNewConversation}>
            <MessageSquarePlus size={12} aria-hidden="true" /> New Chat
          </button>
          <button type="button" className="mf-chip-btn" onClick={onBackToChat}>
            <MessageSquare size={12} aria-hidden="true" /> Current Chat
          </button>
          {(conversations.length > 1 || hasMessagesInActive) && (
            <button
              type="button"
              className="mf-chip-btn mf-ctx-danger-btn"
              onClick={onClearAllConversations}
            >
              <Trash2 size={12} aria-hidden="true" /> Clear All
            </button>
          )}
        </div>
      </div>

      <div className="mf-llm-history-list">
        {conversations.map((conv) => {
          const isActive = conv.id === activeConversationId;
          const lastMsg = conv.messages[conv.messages.length - 1];
          const previewText = lastMsg
            ? lastMsg.content.replace(/\s+/g, " ").trim()
            : "No messages yet";
          const nodeTouchCount = conv.messages.reduce(
            (sum, m) => sum + (m.affectedNodes?.length || 0),
            0
          );
          return (
            <div
              key={conv.id}
              className={`mf-llm-conv-item ${isActive ? "is-active" : ""}`}
            >
              <button
                type="button"
                className="mf-llm-conv-main"
                onClick={() => onSelectConversation(conv.id)}
              >
                <div className="mf-llm-conv-top">
                  <span className="mf-llm-conv-title">{conv.title}</span>
                  {isActive && <span className="mf-llm-conv-active-pill">Active</span>}
                </div>
                <div className="mf-llm-conv-preview">{previewText}</div>
                <div className="mf-llm-conv-meta">
                  <span>
                    {conv.messages.length} msg{conv.messages.length === 1 ? "" : "s"}
                    {nodeTouchCount > 0 ? ` · ${nodeTouchCount} node update(s)` : ""}
                  </span>
                  <span>{formatDateTime(conv.updatedAt)}</span>
                </div>
              </button>
              <button
                type="button"
                className="mf-btn mf-llm-conv-delete"
                title={`Delete conversation "${conv.title}"`}
                aria-label={`Delete conversation ${conv.title}`}
                onClick={() => onDeleteConversation(conv.id)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
