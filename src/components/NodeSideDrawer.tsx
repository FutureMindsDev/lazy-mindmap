import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, FileUp, ImagePlus, Pencil, Trash2, X } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { MindMapNode } from "../types/mindmap";
import { renderRichNodeContent } from "../utils/llmMathNormalizer";

interface NodeSideDrawerProps {
  node: MindMapNode;
  focusSection?: "notes" | "attachments" | null;
  focusNonce?: number;
  onClose: () => void;
  onUpdateText: (id: string, text: string) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onRemoveImage: (nodeId: string, imgId: string) => void;
  onUploadAttachment: (nodeId: string, files: FileList) => void;
  onRemoveAttachment: (nodeId: string, attId: string) => void;
  onOpenImagePicker: () => void;
}

export function NodeSideDrawer({
  node,
  focusSection = null,
  focusNonce = 0,
  onClose,
  onUpdateText,
  onUpdateNotes,
  onRemoveImage,
  onUploadAttachment,
  onRemoveAttachment,
  onOpenImagePicker,
}: NodeSideDrawerProps) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const notesSectionRef = useRef<HTMLDivElement>(null);
  const attachmentsSectionRef = useRef<HTMLDivElement>(null);
  const [isNotesOpen, setIsNotesOpen] = useState(focusSection === "notes");
  const [isEditingNotes, setIsEditingNotes] = useState(false);

  useEffect(() => {
    setIsEditingNotes(false);
    setIsNotesOpen(focusSection === "notes");
  }, [node.id]);

  useEffect(() => {
    if (!focusSection) return;
    if (focusSection === "notes") {
      setIsNotesOpen(true);
      setIsEditingNotes(false);
      notesSectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } else if (focusSection === "attachments" && attachmentsSectionRef.current) {
      attachmentsSectionRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [focusSection, focusNonce, node.id]);

  const handleToggleNotes = () => {
    const next = !isNotesOpen;
    setIsNotesOpen(next);
    if (!next) {
      setIsEditingNotes(false);
    }
  };

  const handleStartEditNotes = () => {
    setIsEditingNotes(true);
    requestAnimationFrame(() => notesRef.current?.focus());
  };

  const handleConfirmNotes = () => {
    setIsEditingNotes(false);
  };

  return (
    <aside className="mf-side-drawer" aria-label={t("drawer.aria")}>
      <div className="mf-drawer-header">
        <span>{t("drawer.title")}</span>
        <button type="button" className="mf-btn" aria-label={t("drawer.closeAria")} onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="mf-drawer-body">
        <div>
          <label htmlFor="drawer-node-md" style={{ fontWeight: 600, fontSize: "0.84rem" }}>
            {t("drawer.nodeContentLabel")}
          </label>
          <textarea
            id="drawer-node-md"
            className="mf-drawer-textarea"
            style={{ marginTop: 6 }}
            value={node.text}
            onChange={(e) => onUpdateText(node.id, e.target.value)}
          />
        </div>

        <div>
          <div style={{ fontWeight: 600, fontSize: "0.84rem", marginBottom: 4 }}>
            {t("drawer.renderedOutput")}
          </div>
          <div
            className="mf-node-content"
            style={{
              border: "1px solid var(--border-color)",
              borderRadius: 8,
              padding: 10,
              background: "var(--bg-elevated)",
              maxHeight: 220,
              overflow: "auto",
            }}
            dangerouslySetInnerHTML={{ __html: renderRichNodeContent(node.text) }}
          />
        </div>

        <div ref={notesSectionRef}>
          <div className="mf-drawer-notes-header">
            <button
              type="button"
              className="mf-drawer-notes-toggle"
              aria-expanded={isNotesOpen}
              aria-controls="drawer-node-notes"
              onClick={handleToggleNotes}
            >
              <span className="mf-drawer-notes-toggle-text">
                {t("drawer.extendedNotes")}
              </span>
              {isNotesOpen ? (
                <ChevronUp size={15} className="mf-drawer-notes-chevron" aria-hidden="true" />
              ) : (
                <ChevronDown size={15} className="mf-drawer-notes-chevron" aria-hidden="true" />
              )}
            </button>
            {isNotesOpen &&
              (isEditingNotes ? (
                <button
                  type="button"
                  className="mf-chip-btn mf-drawer-notes-action-btn is-confirm"
                  onClick={handleConfirmNotes}
                >
                  <Check size={13} aria-hidden="true" /> {t("drawer.confirmNotes")}
                </button>
              ) : (
                <button
                  type="button"
                  className="mf-chip-btn mf-drawer-notes-action-btn"
                  onClick={handleStartEditNotes}
                >
                  <Pencil size={13} aria-hidden="true" /> {t("drawer.editNotes")}
                </button>
              ))}
          </div>
          {isNotesOpen &&
            (isEditingNotes ? (
              <textarea
                ref={notesRef}
                id="drawer-node-notes"
                aria-label={t("drawer.extendedNotes")}
                className="mf-drawer-textarea"
                style={{ marginTop: 6, minHeight: 96 }}
                placeholder={t("drawer.extendedNotesPlaceholder")}
                value={node.notes || ""}
                onChange={(e) => onUpdateNotes(node.id, e.target.value)}
              />
            ) : (
              <div id="drawer-node-notes" className="mf-node-content mf-drawer-notes-preview">
                {(node.notes || "").trim() ? (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: renderRichNodeContent(node.notes || ""),
                    }}
                  />
                ) : (
                  <span className="mf-drawer-notes-empty">{t("drawer.extendedNotesEmpty")}</span>
                )}
              </div>
            ))}
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 600, fontSize: "0.84rem" }}>
              {t("drawer.photosCount", { count: node.images?.length || 0 })}
            </span>
            <button type="button" className="mf-chip-btn" onClick={onOpenImagePicker}>
              <ImagePlus size={15} aria-hidden="true" /> {t("drawer.addPhoto")}
            </button>
          </div>
          {node.images && node.images.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
              {node.images.map((img) => (
                <div
                  key={img.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: 6,
                    border: "1px solid var(--border-color)",
                    borderRadius: 8,
                  }}
                >
                  <img
                    src={img.url}
                    alt={img.name}
                    style={{ width: 42, height: 42, objectFit: "cover", borderRadius: 6 }}
                  />
                  <span style={{ flex: 1, fontSize: "0.78rem", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {img.name}
                  </span>
                  <button
                    type="button"
                    className="mf-btn"
                    aria-label={t("drawer.removeImageAria", { name: img.name })}
                    onClick={() => onRemoveImage(node.id, img.id)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div ref={attachmentsSectionRef}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 600, fontSize: "0.84rem" }}>
              {t("drawer.attachmentsCount", { count: node.attachments?.length || 0 })}
            </span>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={15} aria-hidden="true" /> {t("drawer.attachFile")}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadAttachment(node.id, e.target.files);
                  e.target.value = "";
                }
              }}
            />
          </div>
          {node.attachments && node.attachments.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
              {node.attachments.map((att) => (
                <div
                  key={att.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 8px",
                    border: "1px solid var(--border-color)",
                    borderRadius: 8,
                    fontSize: "0.78rem",
                  }}
                >
                  <a href={att.url} download={att.name} target="_blank" rel="noreferrer" style={{ flex: 1 }}>
                    {att.name} ({Math.max(1, Math.round(att.size / 1024))} KB)
                  </a>
                  <button
                    type="button"
                    className="mf-btn"
                    aria-label={t("drawer.removeAttachmentAria", { name: att.name })}
                    onClick={() => onRemoveAttachment(node.id, att.id)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
