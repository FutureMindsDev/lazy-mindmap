import { useEffect, useId, useRef, useState, type ClipboardEvent } from "react";
import { Clock, Keyboard, RotateCcw, X } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { NodeImage } from "../types/mindmap";
import { extractMarkdownFromClipboard } from "../utils/llmMathNormalizer";
import { LoadingSpinner } from "./LoadingSpinner";
import { NativeDialog } from "./NativeDialog";

export function ShortcutsModal({
  open,
  onClose,
  onReplayTour,
}: {
  open: boolean;
  onClose: () => void;
  onReplayTour?: () => void;
}) {
  const { t } = useI18n();
  const sections = [
    {
      title: t("modals.secStructure"),
      items: [
        ["Tab", t("modals.scAddChild")],
        ["Enter", t("modals.scAddSibling")],
        ["Shift + Enter", t("modals.scAddSiblingAbove")],
        ["Shift + Tab", t("modals.scInsertParent")],
        ["Backspace / Delete", t("modals.scDeleteNodes")],
        ["Ctrl/Cmd + D", t("modals.scDetachedRoot")],
        ["D", t("modals.scDetachNode")],
        ["Ctrl/Cmd + Up/Down", t("modals.scMoveSibling")],
        ["Ctrl/Cmd + Left/Right", t("modals.scMoveBranch")],
        [t("modals.scDragKey"), t("modals.scDragNode")],
      ],
    },
    {
      title: t("modals.secEditing"),
      items: [
        [t("modals.scEditTriggerKey"), t("modals.scEditNode")],
        [t("modals.scLineBreakKey"), t("modals.scLineBreak")],
        ["I", t("modals.scAddPhoto")],
        ["A", t("modals.scOpenDrawer")],
        ["Shift + Space", t("modals.scStylePicker")],
        ["Shift + S", t("modals.scStickers")],
        [t("modals.scCrossLinkKey"), t("modals.scCrossLink")],
        ["T / Shift+T / Alt+T", t("modals.scFontSize")],
        ["Shift + Ctrl + L / E / R", t("modals.scAlign")],
      ],
    },
    {
      title: t("modals.secNavigation"),
      items: [
        ["Ctrl/Cmd + A", t("modals.scSelectAll")],
        [t("modals.scArrowKeys"), t("modals.scArrowNav")],
        [t("modals.scShiftArrowKeys"), t("modals.scExtendSelect")],
        ["{  (Shift + [)", t("modals.scSelectNodeSubtree")],
        ["[", t("modals.scSelectSubtreeOnly")],
        ["=", t("modals.scSelectSiblings")],
        ["F", t("modals.scFoldUnfold")],
        ["Alt + 1 .. 9", t("modals.scCollapseLevel")],
        ["Alt + 0 / Shift + F", t("modals.scExpandAll")],
      ],
    },
    {
      title: t("modals.secCanvas"),
      items: [
        ["V / H", t("modals.scTools")],
        ["Ctrl/Cmd + 0 / 1", t("modals.scZoomFit")],
        ["Scroll / Shift+Scroll / Ctrl+Scroll", t("modals.scPanZoom")],
        ["U or Ctrl/Cmd + Z", t("modals.scUndo")],
        ["R / Ctrl+Y / Ctrl+Shift+Z", t("modals.scRedo")],
        ["Ctrl/Cmd + C / X / V", t("modals.scClipboard")],
        ["Ctrl/Cmd + Shift + V", t("modals.scAiAssistant")],
        ["Alt + D / Alt + M", t("modals.scLightDarkTheme")],
        ["Alt + L", t("modals.scTidyUp")],
        ["Ctrl/Cmd + F", t("modals.scSearch")],
        ["Ctrl/Cmd + S", t("modals.scSaveMap")],
      ],
    },
  ];

  return (
    <NativeDialog open={open} onClose={onClose} title={t("modals.shortcutsTitle")} maxWidth="840px">
      {onReplayTour && (
        <div className="mf-shortcuts-tour-bar">
          <span className="mf-shortcuts-tour-copy">
            {t("modals.replayTourCopy")}
          </span>
          <button
            type="button"
            className="mf-btn mf-btn-primary mf-replay-tour-btn"
            onClick={() => {
              onClose();
              onReplayTour();
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t("modals.replayTourBtn")}</span>
          </button>
        </div>
      )}
      <div className="mf-shortcut-grid">
        {sections.map((sec) => (
          <div key={sec.title} className="mf-shortcut-card">
            <h3>{sec.title}</h3>
            {sec.items.map(([k, desc]) => (
              <div key={k} className="mf-shortcut-row">
                <span>{desc}</span>
                <kbd className="mf-kbd">{k}</kbd>
              </div>
            ))}
          </div>
        ))}
      </div>
    </NativeDialog>
  );
}

export function ImagePickerModal({
  open,
  onClose,
  onUploadFiles,
  onAddImageUrl,
}: {
  open: boolean;
  onClose: () => void;
  onUploadFiles: (files: FileList) => Promise<void>;
  onAddImageUrl: (url: string, caption?: string) => void;
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) setUploading(false);
  }, [open]);

  return (
    <NativeDialog open={open} onClose={onClose} title={t("modals.imagePickerTitle")} maxWidth="480px">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <label htmlFor="mf-upload-photo" style={{ fontWeight: 600, fontSize: "0.85rem" }}>
            {t("modals.uploadFromComputer")}
          </label>
          <input
            id="mf-upload-photo"
            type="file"
            accept="image/*"
            multiple
            disabled={uploading}
            style={{ display: "block", marginTop: 8 }}
            onChange={async (e) => {
              if (e.target.files && e.target.files.length > 0) {
                setUploading(true);
                try {
                  await onUploadFiles(e.target.files);
                  e.target.value = "";
                  onClose();
                } finally {
                  setUploading(false);
                }
              }
            }}
          />
          {uploading && (
            <div className="mf-upload-status" role="status" aria-live="polite">
              <LoadingSpinner size={16} />
              <span>{t("modals.uploadingImage")}</span>
            </div>
          )}
          <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "6px 0 0" }}>
            {t("modals.imageUploadTip")}
          </p>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-color)", width: "100%" }} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!url.trim()) return;
            onAddImageUrl(url.trim(), caption.trim() || undefined);
            setUrl("");
            setCaption("");
            onClose();
          }}
          style={{ display: "flex", flexDirection: "column", gap: 8 }}
        >
          <label htmlFor="mf-img-url" style={{ fontWeight: 600, fontSize: "0.85rem" }}>
            {t("modals.embedImageUrl")}
          </label>
          <input
            id="mf-img-url"
            type="url"
            placeholder={t("modals.imageUrlPlaceholder")}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            style={{
              padding: "7px 10px",
              borderRadius: 8,
              border: "1px solid var(--border-color)",
              background: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          />
          <input
            type="text"
            placeholder={t("modals.imageCaptionPlaceholder")}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            style={{
              padding: "7px 10px",
              borderRadius: 8,
              border: "1px solid var(--border-color)",
              background: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          />
          <button type="submit" className="mf-btn mf-btn-primary" style={{ alignSelf: "flex-end" }}>
            {t("modals.insertImageUrl")}
          </button>
        </form>
      </div>
    </NativeDialog>
  );
}

export function SubtreePasteModal({
  open,
  onClose,
  initialMarkdown,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  initialMarkdown: string;
  onConfirm: (markdown: string) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(initialMarkdown);

  useEffect(() => {
    if (open) {
      setText(initialMarkdown);
    }
  }, [open, initialMarkdown]);

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const { text: extracted, hasRichHtmlMath } = extractMarkdownFromClipboard(e.clipboardData);
    if (hasRichHtmlMath && extracted) {
      e.preventDefault();
      setText(extracted);
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={t("modals.subtreeModalTitle")}
      maxWidth="640px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>
          {t("modals.subtreeModalDesc")}
        </p>
        <textarea
          rows={11}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={handlePaste}
          placeholder={"# Topic\n## Key Equations\n- Inline: \\(E = mc^2\\)\n- Block:\n\\[\n\\sum_{i=1}^n i = \\frac{n(n+1)}{2}\n\\]"}
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 8,
            border: "1px solid var(--border-color)",
            background: "var(--bg-elevated)",
            color: "var(--text-primary)",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: "0.83rem",
          }}
        />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            type="button"
            className="mf-btn"
            onClick={() => {
              setText("");
              onClose();
            }}
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="mf-btn mf-btn-primary"
            onClick={() => {
              if (text.trim()) {
                onConfirm(text);
                setText("");
              }
              onClose();
            }}
          >
            {t("modals.buildSubtreeBranches")}
          </button>
        </div>
      </div>
    </NativeDialog>
  );
}

export function ImageLightboxModal({
  image,
  onClose,
}: {
  image: NodeImage | null;
  onClose: () => void;
}) {
  const { t } = useI18n();

  return (
    <NativeDialog
      open={Boolean(image)}
      onClose={onClose}
      title={image?.caption || image?.name || t("modals.photoPreview")}
      maxWidth="90vw"
    >
      {image && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <img
            src={image.url}
            alt={image.caption || image.name}
            style={{ maxWidth: "100%", maxHeight: "72vh", borderRadius: 8 }}
          />
          <a href={image.url} target="_blank" rel="noopener noreferrer" download={image.name} className="mf-btn mf-btn-primary">
            {t("modals.downloadOriginal")}
          </a>
        </div>
      )}
    </NativeDialog>
  );
}

export function GuestOnboardingCoach({
  open,
  onDismiss,
  onOpenAllShortcuts,
  onOpenTerms,
}: {
  open: boolean;
  onDismiss: () => void;
  onOpenAllShortcuts: () => void;
  onOpenTerms?: () => void;
}) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  const coachShortcuts = [
    { keycap: "Tab", label: t("modals.onboardingAddChild"), title: t("nodeToolbar.addChild") },
    { keycap: "Enter", label: t("modals.onboardingAddSibling"), title: t("nodeToolbar.addSibling") },
    { keycap: "Shift+Tab", label: t("modals.onboardingInsertParent"), title: t("nodeToolbar.insertParent") },
    {
      keycap: "I",
      label: t("modals.onboardingEditPhoto"),
      title: t("modals.onboardingEditPhotoTitle"),
    },
    { keycap: "Ctrl+F", label: t("modals.onboardingSearch"), title: t("topbar.searchNodesAria") },
    { keycap: "Ctrl+/", label: t("modals.onboardingAllShortcuts"), title: t("modals.shortcutsTitle") },
  ];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.show === "function") {
        dialog.show();
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="mf-onboarding-coach"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onPointerDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onDismiss();
        }
      }}
    >
      <div className="mf-onboarding-header">
        <div className="mf-onboarding-title-group">
          <span className="mf-onboarding-badge" aria-hidden="true">
            <Keyboard size={15} />
          </span>
          <h2 id={titleId}>{t("modals.onboardingTitle")}</h2>
        </div>
        <button
          type="button"
          className="mf-btn mf-onboarding-close"
          aria-label={t("modals.onboardingCloseAria")}
          onClick={onDismiss}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <p id={descId} className="mf-onboarding-sub">
        {t("modals.onboardingSub")}
      </p>

      <ul className="mf-onboarding-shortcuts" aria-label={t("modals.onboardingListAria")}>
        {coachShortcuts.map((item) => (
          <li key={item.keycap} className="mf-onboarding-shortcut-item" title={item.title}>
            <kbd className="mf-kbd">{item.keycap}</kbd>
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      <div className="mf-onboarding-retention" role="note">
        <Clock size={14} aria-hidden="true" className="mf-onboarding-retention-icon" />
        <p>
          <strong>{t("modals.onboardingRetentionLabel")}</strong> {t("modals.onboardingRetentionBody")}
          {onOpenTerms && (
            <>
              {" "}
              <button
                type="button"
                className="mf-onboarding-link-btn"
                onClick={() => {
                  onDismiss();
                  onOpenTerms();
                }}
              >
                {t("modals.onboardingTermsBtn")}
              </button>
            </>
          )}
        </p>
      </div>

      <div className="mf-onboarding-actions">
        <button
          type="button"
          className="mf-onboarding-link-btn"
          onClick={() => {
            onDismiss();
            onOpenAllShortcuts();
          }}
        >
          {t("modals.onboardingAllShortcuts")}
        </button>
        <div className="mf-onboarding-actions-right">
          <button type="button" className="mf-btn" onClick={onDismiss}>
            {t("modals.onboardingSkip")}
          </button>
          <button type="button" className="mf-btn mf-btn-primary" onClick={onDismiss}>
            {t("modals.onboardingGotIt")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
