import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { BringToFront, Pencil, SendToBack, Trash2, X } from "lucide-react";
import { useToolbarFocusGroup } from "../hooks/useToolbarFocusGroup";
import { useI18n } from "../i18n/I18nContext";
import { FloatingToolbarTooltip } from "./FloatingToolbarTooltip";
import { MOBILE_SHEET_BREAKPOINT_PX } from "../utils/pointerGestures";
import type {
  CrossLink,
  CrossLinkHeadType,
  CrossLinkLayer,
  CrossLinkStrokeStyle,
} from "../types/mindmap";
import {
  clampCrossLinkLabel,
  countSentences,
  MAX_CROSSLINK_LABEL_CHARS,
  MAX_CROSSLINK_LABEL_SENTENCES,
  type ViewportOverlayLock,
} from "../utils/layoutEngine";
import { NODE_COLOR_SWATCHES } from "../utils/themes";

interface FloatingCrossLinkToolbarProps {
  crossLink: CrossLink;
  anchorPoint: { x: number; y: number };
  viewport: { x: number; y: number; scale: number };
  containerRect: { width: number; height: number };
  initialEditOpen?: boolean;
  onClearInitialEdit?: () => void;
  onUpdateCrossLink: (patch: Partial<CrossLink>) => void;
  onDeleteCrossLink: () => void;
  onDeselect: () => void;
  onActivePopoverLockChange?: (lock: ViewportOverlayLock | null) => void;
}

export function FloatingCrossLinkToolbar({
  crossLink,
  anchorPoint,
  viewport,
  containerRect,
  initialEditOpen = false,
  onClearInitialEdit,
  onUpdateCrossLink,
  onDeleteCrossLink,
  onDeselect,
  onActivePopoverLockChange,
}: FloatingCrossLinkToolbarProps) {
  const { t } = useI18n();
  const [activePopover, setActivePopover] = useState<"color" | "edit" | "heads" | null>(
    initialEditOpen ? "edit" : null
  );
  const [labelDraft, setLabelDraft] = useState(crossLink.label || "");
  const barRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const labelDraftRef = useRef(labelDraft);
  labelDraftRef.current = labelDraft;
  useToolbarFocusGroup(toolbarRef);

  const currentColor = crossLink.color || "#0d9488";
  const currentLayer: CrossLinkLayer = crossLink.layer || "above";
  const currentStyle: CrossLinkStrokeStyle = crossLink.strokeStyle || "dashed";
  const startHead: CrossLinkHeadType = crossLink.startHead || "none";
  const endHead: CrossLinkHeadType = crossLink.endHead || "arrow";
  const isBothSides = startHead !== "none" && endHead !== "none";
  const primaryHeadShape: Exclude<CrossLinkHeadType, "none"> =
    endHead !== "none" ? endHead : startHead !== "none" ? startHead : "arrow";

  const renderHeadGlyph = (side: "start" | "end", shape: CrossLinkHeadType) => {
    if (shape === "none") return null;
    if (shape === "arrow") {
      return side === "start" ? (
        <polygon points="1,5 7,2 7,8" fill="currentColor" />
      ) : (
        <polygon points="23,5 17,2 17,8" fill="currentColor" />
      );
    }
    const cx = side === "start" ? 4.5 : 19.5;
    if (shape === "circle-filled") {
      return <circle cx={cx} cy="5" r="2.8" fill="currentColor" />;
    }
    return (
      <circle cx={cx} cy="5" r="2.6" fill="#1f242d" stroke="currentColor" strokeWidth="1.6" />
    );
  };

  useEffect(() => {
    setLabelDraft(crossLink.label || "");
  }, [crossLink.id, crossLink.label]);

  useEffect(() => {
    if (initialEditOpen) {
      setLabelDraft(crossLink.label || "");
      setActivePopover("edit");
      onClearInitialEdit?.();
    }
  }, [initialEditOpen, crossLink.id, crossLink.label, onClearInitialEdit]);

  useEffect(() => {
    if (activePopover !== "edit") return;
    const raf = requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [activePopover, crossLink.id]);

  const commitLabelDraft = (raw: string) => {
    const cleaned = clampCrossLinkLabel(raw).trim();
    const existing = (crossLink.label || "").trim();
    if (cleaned !== existing) {
      onUpdateCrossLink({ label: cleaned || undefined });
    }
  };
  const commitLabelDraftRef = useRef(commitLabelDraft);
  commitLabelDraftRef.current = commitLabelDraft;

  useEffect(() => {
    if (!activePopover) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        if (activePopover === "edit") {
          commitLabelDraftRef.current(labelDraftRef.current);
        }
        setActivePopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activePopover === "edit") {
          setLabelDraft(crossLink.label || "");
        }
        setActivePopover(null);
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [activePopover, crossLink.label]);

  const isMobileSheet = containerRect.width > 0 && containerRect.width < MOBILE_SHEET_BREAKPOINT_PX;

  useLayoutEffect(() => {
    if (!activePopover || isMobileSheet) {
      onActivePopoverLockChange?.(null);
      return;
    }
    const popoverEl = barRef.current?.querySelector<HTMLElement>(".mf-ctx-popover");
    const measureAndReport = () => {
      const toolbarEl = toolbarRef.current;
      const currentPopoverEl = barRef.current?.querySelector<HTMLElement>(".mf-ctx-popover");
      const toolbarH = toolbarEl ? Math.ceil(toolbarEl.getBoundingClientRect().height) : 44;
      const toolbarW = toolbarEl ? Math.ceil(toolbarEl.getBoundingClientRect().width) : 340;
      const popoverH = currentPopoverEl ? Math.ceil(currentPopoverEl.scrollHeight) : 0;
      const popoverW = currentPopoverEl ? Math.ceil(currentPopoverEl.offsetWidth) : 0;
      const topClearance = toolbarH + 12 + (popoverH > 0 ? popoverH + 8 : 0);
      const halfWidth = Math.ceil(Math.max(toolbarW, popoverW) / 2);
      onActivePopoverLockChange?.({
        targetX: anchorPoint.x,
        targetY: anchorPoint.y,
        targetWidth: 0,
        targetHeight: 0,
        topClearance,
        bottomClearance: 16,
        halfWidth,
      });
    };

    measureAndReport();
    let ro: ResizeObserver | null = null;
    if (popoverEl && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measureAndReport);
      ro.observe(popoverEl);
    }
    return () => {
      ro?.disconnect();
      onActivePopoverLockChange?.(null);
    };
  }, [activePopover, isMobileSheet, anchorPoint.x, anchorPoint.y, onActivePopoverLockChange]);

  const hasLockedSubPanel = activePopover !== null && !isMobileSheet;
  const screenX = viewport.x + anchorPoint.x * viewport.scale;
  const screenY = viewport.y + anchorPoint.y * viewport.scale;
  const leftPx = hasLockedSubPanel
    ? Math.min(Math.max(16, screenX), Math.max(16, containerRect.width - 16))
    : Math.min(Math.max(210, screenX), Math.max(210, containerRect.width - 210));
  const topPx = hasLockedSubPanel
    ? Math.max(12, screenY - 56)
    : Math.max(60, Math.min(containerRect.height - 96, screenY - 56));
  const popoverPlacement = hasLockedSubPanel ? "above" : topPx < 110 ? "below" : "above";
  const popoverMaxHeight = hasLockedSubPanel
    ? Math.max(180, Math.floor(containerRect.height - 120))
    : Math.max(
        120,
        Math.floor(popoverPlacement === "above" ? topPx - 14 : containerRect.height - topPx - 68)
      );

  const sentenceCount = countSentences(labelDraft);

  const handleTextareaKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      setLabelDraft(crossLink.label || "");
      setActivePopover(null);
      return;
    }
    if ((e.key === "Enter" && !e.shiftKey) || ((e.metaKey || e.ctrlKey) && e.key === "Enter")) {
      e.preventDefault();
      commitLabelDraft(labelDraft);
      setActivePopover(null);
    }
  };

  const renderPreviewHead = (side: "start" | "end", shape: CrossLinkHeadType) => {
    if (shape === "none") return null;
    if (shape === "arrow") {
      return side === "start" ? (
        <polygon points="15,12 22,8.5 22,15.5" fill="currentColor" />
      ) : (
        <polygon points="57,12 50,8.5 50,15.5" fill="currentColor" />
      );
    }
    const cx = side === "start" ? 18.5 : 53.5;
    if (shape === "circle-filled") {
      return <circle cx={cx} cy="12" r="3.4" fill="currentColor" />;
    }
    return (
      <circle
        cx={cx}
        cy="12"
        r="3.1"
        fill="var(--bg-surface)"
        stroke="currentColor"
        strokeWidth="1.7"
      />
    );
  };

  const renderOptionPreviewSvg = (
    sHead: CrossLinkHeadType,
    eHead: CrossLinkHeadType,
    dash?: string
  ) => (
    <svg
      className="mf-option-preview-svg"
      viewBox="0 0 72 24"
      width="72"
      height="24"
      aria-hidden="true"
    >
      <rect x="2" y="5" width="13" height="14" rx="3.5" className="mf-svg-node" />
      <rect x="57" y="5" width="13" height="14" rx="3.5" className="mf-svg-node" />
      <line
        x1={sHead === "none" ? 15 : 21}
        y1="12"
        x2={eHead === "none" ? 57 : 51}
        y2="12"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeDasharray={dash}
      />
      {renderPreviewHead("start", sHead)}
      {renderPreviewHead("end", eHead)}
    </svg>
  );

  return (
    <div
      ref={barRef}
      className={
        isMobileSheet
          ? "mf-context-toolbar-wrap is-mobile-sheet"
          : `mf-context-toolbar-wrap mf-popover-${popoverPlacement}`
      }
      style={
        isMobileSheet
          ? undefined
          : ({
              left: `${leftPx}px`,
              top: `${topPx}px`,
              transform: "translateX(-50%)",
              "--popover-max-h": `${popoverMaxHeight}px`,
            } as CSSProperties)
      }
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label={t("crossLinkToolbar.aria")}
        className="mf-context-toolbar"
        {...({ focusgroup: "toolbar wrap" } as Record<string, string>)}
      >
        {/* Cross-link Color */}
        <div role="group" aria-label={t("crossLinkToolbar.lineColorGroup")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("crossLinkToolbar.lineColorAria")}
            aria-expanded={activePopover === "color"}
            data-tooltip={t("crossLinkToolbar.lineColorTitle")}
            onClick={() => setActivePopover((o) => (o === "color" ? null : "color"))}
          >
            <span
              className="mf-color-dot mf-color-dot-solo"
              style={{ background: currentColor, borderColor: "#ffffff" }}
            />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Edit Cross-link Label */}
        <div role="group" aria-label={t("crossLinkToolbar.editGroup")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("crossLinkToolbar.editAria")}
            aria-expanded={activePopover === "edit"}
            data-tooltip={t("crossLinkToolbar.editTitle")}
            onClick={() => {
              setLabelDraft(crossLink.label || "");
              setActivePopover((o) => (o === "edit" ? null : "edit"));
            }}
          >
            <Pencil size={14} aria-hidden="true" />
            <span className="mf-ctx-label">{t("crossLinkToolbar.edit")}</span>
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Layer (Above / Behind Nodes) */}
        <div role="group" aria-label={t("crossLinkToolbar.layerGroup")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("crossLinkToolbar.aboveAria")}
            aria-pressed={currentLayer === "above"}
            data-tooltip={t("crossLinkToolbar.aboveTitle")}
            onClick={() => onUpdateCrossLink({ layer: "above" })}
          >
            <BringToFront size={14} aria-hidden="true" />
            <span className="mf-ctx-label">{t("crossLinkToolbar.above")}</span>
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("crossLinkToolbar.behindAria")}
            aria-pressed={currentLayer === "behind"}
            data-tooltip={t("crossLinkToolbar.behindTitle")}
            onClick={() => onUpdateCrossLink({ layer: "behind" })}
          >
            <SendToBack size={14} aria-hidden="true" />
            <span className="mf-ctx-label">{t("crossLinkToolbar.behind")}</span>
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Line Pattern (Dashed / Dotted / Continuous) */}
        <div role="group" aria-label={t("crossLinkToolbar.patternGroup")} className="mf-toolbar-group">
          {(
            [
              { id: "dashed", label: t("crossLinkToolbar.dashed"), dash: "4 3" },
              { id: "dotted", label: t("crossLinkToolbar.dotted"), dash: "1.5 3" },
              { id: "solid", label: t("crossLinkToolbar.solid"), dash: undefined },
            ] as const
          ).map((pat) => (
            <button
              key={pat.id}
              type="button"
              className="mf-ctx-btn"
              aria-label={t("crossLinkToolbar.patternAria", { pattern: pat.label })}
              aria-pressed={currentStyle === pat.id}
              data-tooltip={t("crossLinkToolbar.patternTitle", { pattern: pat.label })}
              onClick={() => onUpdateCrossLink({ strokeStyle: pat.id })}
            >
              <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
                <line
                  x1="1"
                  y1="5"
                  x2="17"
                  y2="5"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeDasharray={pat.dash}
                />
              </svg>
              <span className="mf-ctx-label">{pat.label}</span>
            </button>
          ))}
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Arrowheads (Pointed / Circular Unfilled / Circular Filled, One / Both Sides) */}
        <div role="group" aria-label={t("crossLinkToolbar.headsGroup")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("crossLinkToolbar.headsAria")}
            aria-expanded={activePopover === "heads"}
            data-tooltip={t("crossLinkToolbar.headsTitle")}
            onClick={() => setActivePopover((o) => (o === "heads" ? null : "heads"))}
          >
            <svg width="24" height="10" viewBox="0 0 24 10" aria-hidden="true">
              <line
                x1={startHead === "none" ? 2 : 5}
                y1="5"
                x2={endHead === "none" ? 22 : 19}
                y2="5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {renderHeadGlyph("start", startHead)}
              {renderHeadGlyph("end", endHead)}
            </svg>
            <span className="mf-ctx-label">
              {isBothSides ? t("crossLinkToolbar.bothSidesShort") : t("crossLinkToolbar.oneSideShort")}
            </span>
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Delete & Deselect */}
        <div role="group" aria-label={t("crossLinkToolbar.actionsGroup")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn mf-ctx-danger"
            aria-label={t("crossLinkToolbar.deleteAria")}
            data-tooltip={t("crossLinkToolbar.deleteTitle")}
            onClick={onDeleteCrossLink}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("crossLinkToolbar.deselectAria")}
            data-tooltip={t("crossLinkToolbar.deselectTitle")}
            onClick={onDeselect}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <FloatingToolbarTooltip
        toolbarRef={toolbarRef}
        wrapRef={barRef}
        hasOpenPopover={activePopover !== null}
      />

      {activePopover === "edit" && (
        <div className="mf-ctx-popover" style={{ minWidth: 300 }}>
          <div className="mf-ctx-popover-title">{t("crossLinkToolbar.labelPopoverTitle")}</div>
          <textarea
            ref={textareaRef}
            className="mf-crosslink-edit-textarea"
            rows={3}
            maxLength={MAX_CROSSLINK_LABEL_CHARS}
            value={labelDraft}
            aria-label={t("crossLinkToolbar.labelAria")}
            placeholder={t("crossLinkToolbar.labelPlaceholder")}
            onChange={(e) => setLabelDraft(clampCrossLinkLabel(e.target.value))}
            onKeyDown={handleTextareaKeyDown}
          />
          <div className="mf-crosslink-edit-meta">
            <span>
              {t("crossLinkToolbar.labelMeta", {
                chars: labelDraft.length,
                maxChars: MAX_CROSSLINK_LABEL_CHARS,
                sentences: sentenceCount,
                maxSentences: MAX_CROSSLINK_LABEL_SENTENCES,
              })}
            </span>
          </div>
          <div className="mf-crosslink-edit-actions">
            {labelDraft.trim().length > 0 && (
              <button
                type="button"
                className="mf-chip-btn"
                onClick={() => {
                  setLabelDraft("");
                  onUpdateCrossLink({ label: undefined });
                  setActivePopover(null);
                }}
              >
                {t("common.clear")}
              </button>
            )}
            <div style={{ marginLeft: "auto", display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className="mf-chip-btn"
                onClick={() => {
                  setLabelDraft(crossLink.label || "");
                  setActivePopover(null);
                }}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="mf-chip-btn is-active"
                onClick={() => {
                  commitLabelDraft(labelDraft);
                  setActivePopover(null);
                }}
              >
                {t("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {activePopover === "heads" && (
        <div className="mf-ctx-popover" style={{ minWidth: 330 }}>
          <div className="mf-ctx-popover-title">{t("crossLinkToolbar.headsPopoverTitle")}</div>

          <div className="mf-ctx-popover-sub">{t("crossLinkToolbar.sides")}</div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-2" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={`mf-chip-btn mf-preview-chip-btn ${!isBothSides && (startHead !== "none" || endHead !== "none") ? "is-active" : ""}`}
              aria-pressed={!isBothSides && (startHead !== "none" || endHead !== "none")}
              onClick={() =>
                onUpdateCrossLink({
                  startHead: "none",
                  endHead: primaryHeadShape,
                })
              }
            >
              {renderOptionPreviewSvg("none", primaryHeadShape)}
              <span className="mf-preview-chip-label">{t("crossLinkToolbar.oneSide")}</span>
            </button>
            <button
              type="button"
              className={`mf-chip-btn mf-preview-chip-btn ${isBothSides ? "is-active" : ""}`}
              aria-pressed={isBothSides}
              onClick={() =>
                onUpdateCrossLink({
                  startHead: primaryHeadShape,
                  endHead: primaryHeadShape,
                })
              }
            >
              {renderOptionPreviewSvg(primaryHeadShape, primaryHeadShape)}
              <span className="mf-preview-chip-label">{t("crossLinkToolbar.bothSides")}</span>
            </button>
          </div>

          <div className="mf-ctx-popover-sub">{t("crossLinkToolbar.headStyle")}</div>
          <div className="mf-preview-chip-grid" style={{ marginBottom: 10 }}>
            {(
              [
                { id: "arrow", label: t("crossLinkToolbar.headPointedArrow") },
                { id: "circle-outline", label: t("crossLinkToolbar.headCircleOutline") },
                { id: "circle-filled", label: t("crossLinkToolbar.headCircleFilled") },
              ] as const
            ).map((opt) => {
              const active =
                (startHead !== "none" || endHead !== "none") && primaryHeadShape === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`mf-chip-btn mf-preview-chip-btn ${active ? "is-active" : ""}`}
                  aria-pressed={active}
                  onClick={() => {
                    if (isBothSides) {
                      onUpdateCrossLink({ startHead: opt.id, endHead: opt.id });
                    } else if (startHead !== "none" && endHead === "none") {
                      onUpdateCrossLink({ startHead: opt.id, endHead: "none" });
                    } else {
                      onUpdateCrossLink({ startHead: "none", endHead: opt.id });
                    }
                  }}
                >
                  {renderOptionPreviewSvg(isBothSides ? opt.id : "none", opt.id)}
                  <span className="mf-preview-chip-label">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mf-ctx-popover-sub">{t("crossLinkToolbar.startSide")}</div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-4" style={{ marginBottom: 8 }}>
            {(
              [
                { id: "none", label: t("crossLinkToolbar.headNone") },
                { id: "arrow", label: t("crossLinkToolbar.headPointed") },
                { id: "circle-outline", label: t("crossLinkToolbar.headUnfilled") },
                { id: "circle-filled", label: t("crossLinkToolbar.headFilled") },
              ] as const
            ).map((opt) => (
              <button
                key={`start-${opt.id}`}
                type="button"
                className={`mf-chip-btn mf-preview-chip-btn ${startHead === opt.id ? "is-active" : ""}`}
                aria-pressed={startHead === opt.id}
                onClick={() => onUpdateCrossLink({ startHead: opt.id })}
              >
                {renderOptionPreviewSvg(opt.id, "none")}
                <span className="mf-preview-chip-label">{opt.label}</span>
              </button>
            ))}
          </div>

          <div className="mf-ctx-popover-sub">{t("crossLinkToolbar.endSide")}</div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-4">
            {(
              [
                { id: "none", label: t("crossLinkToolbar.headNone") },
                { id: "arrow", label: t("crossLinkToolbar.headPointed") },
                { id: "circle-outline", label: t("crossLinkToolbar.headUnfilled") },
                { id: "circle-filled", label: t("crossLinkToolbar.headFilled") },
              ] as const
            ).map((opt) => (
              <button
                key={`end-${opt.id}`}
                type="button"
                className={`mf-chip-btn mf-preview-chip-btn ${endHead === opt.id ? "is-active" : ""}`}
                aria-pressed={endHead === opt.id}
                onClick={() => onUpdateCrossLink({ endHead: opt.id })}
              >
                {renderOptionPreviewSvg("none", opt.id)}
                <span className="mf-preview-chip-label">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activePopover === "color" && (
        <div className="mf-ctx-popover">
          <div className="mf-ctx-popover-title">{t("crossLinkToolbar.colorPopoverTitle")}</div>
          <div className="mf-swatch-grid">
            {NODE_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className="mf-swatch"
                aria-label={t("crossLinkToolbar.colorSwatchAria", { color: swatch })}
                style={{ background: swatch }}
                onClick={() => onUpdateCrossLink({ color: swatch })}
              />
            ))}
          </div>
          <div className="mf-color-inputs-row">
            <label>
              <span>{t("crossLinkToolbar.custom")}</span>
              <input
                type="color"
                value={currentColor}
                onChange={(e) => onUpdateCrossLink({ color: e.target.value })}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
