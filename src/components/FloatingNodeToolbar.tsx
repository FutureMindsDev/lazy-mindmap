import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useToolbarFocusGroup } from "../hooks/useToolbarFocusGroup";
import { useI18n } from "../i18n/I18nContext";
import { CustomColorPicker } from "./CustomColorPicker";
import { FloatingToolbarTooltip } from "./FloatingToolbarTooltip";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Baseline,
  Bold,
  CheckSquare,
  Code,
  CopyPlus,
  CornerDownRight,
  Eye,
  FolderMinus,
  FolderPlus,
  GitBranchPlus,
  GitFork,
  ImagePlus,
  Italic,
  Maximize2,
  MessageSquareText,
  MoreHorizontal,
  Paperclip,
  Pipette,
  RotateCcw,
  Shapes,
  Smile,
  Sparkles,
  Spline,
  Strikethrough,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import type {
  ColorMode,
  LayoutNodeInfo,
  MindMapNode,
  NodeAlign,
  NodeImage,
  NodeShape,
} from "../types/mindmap";
import type { ViewportOverlayLock } from "../utils/layoutEngine";
import { MOBILE_SHEET_BREAKPOINT_PX } from "../utils/pointerGestures";
import { getContrastTextColor, NODE_PALETTE_SWATCHES } from "../utils/themes";
import { getNodeFormattingState } from "../utils/treeOps";

type ActivePanel = "color" | "edge-color" | "shape" | "text" | "photo" | "tasks" | "more" | null;

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperInstance {
  open: (options?: { signal?: AbortSignal }) => Promise<EyeDropperResult>;
}

type EyeDropperCtor = new () => EyeDropperInstance;

function getEyeDropperCtor(): EyeDropperCtor | undefined {
  return typeof window !== "undefined"
    ? (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
    : undefined;
}

interface FloatingNodeToolbarProps {
  selectedNodes: MindMapNode[];
  totalVisibleCount: number;
  anchorLayout: LayoutNodeInfo | undefined;
  colorMode?: ColorMode;
  viewport: { x: number; y: number; scale: number };
  containerRect: { width: number; height: number };
  onClearMultiSelect: () => void;
  onAddChild: () => void;
  onAddSibling: () => void;
  onInsertParent: () => void;
  moveCapabilities?: {
    canMoveUp: boolean;
    canMoveDown: boolean;
    canMoveLeft: boolean;
    canMoveRight: boolean;
  };
  onMoveNode: (direction: "up" | "down" | "left" | "right") => void;
  onSetColors: (colors: {
    color?: string;
    borderColor?: string;
    edgeColor?: string;
    textColor?: string | null;
  }) => void;
  onResetColors: () => void;
  onSetFontSize: (size: number | "reset") => void;
  onSetShape: (shape: NodeShape) => void;
  onResizeNodes: (dims: { width?: number; minHeight?: number } | "auto") => void;
  onSetAlign: (align: NodeAlign) => void;
  onToggleFormatting: (wrapper: "**" | "*" | "~~" | "`") => void;
  onToggleAllTasks: (checked: boolean) => void;
  onAddTaskItem: () => void;
  onOpenImagePicker: () => void;
  onUpdatePhotoProps: (patch: Partial<NodeImage>) => void;
  onOpenPhotoLightbox: (img: NodeImage) => void;
  onRemovePhotos: () => void;
  onOpenLlmChat: () => void;
  onOpenDrawer: (section?: "notes" | "attachments") => void;
  onToggleStickers: () => void;
  isCrossLinkMode?: boolean;
  onToggleCrossLink: () => void;
  onDetachNodes: () => void;
  onBatchCollapse: (collapsed: boolean) => void;
  onDuplicateNodes: () => void;
  onDeleteNodes: () => void;
  onActivePopoverLockChange?: (lock: ViewportOverlayLock | null) => void;
}

export function FloatingNodeToolbar({
  selectedNodes,
  totalVisibleCount,
  anchorLayout,
  colorMode = "colorful",
  viewport,
  containerRect,
  onClearMultiSelect,
  onAddChild,
  onAddSibling,
  onInsertParent,
  moveCapabilities,
  onMoveNode,
  onSetColors,
  onResetColors,
  onSetFontSize,
  onSetShape,
  onResizeNodes,
  onSetAlign,
  onToggleFormatting,
  onToggleAllTasks,
  onAddTaskItem,
  onOpenImagePicker,
  onUpdatePhotoProps,
  onOpenPhotoLightbox,
  onRemovePhotos,
  onOpenLlmChat,
  onOpenDrawer,
  onToggleStickers,
  isCrossLinkMode = false,
  onToggleCrossLink,
  onDetachNodes,
  onBatchCollapse,
  onDuplicateNodes,
  onDeleteNodes,
  onActivePopoverLockChange,
}: FloatingNodeToolbarProps) {
  const { t } = useI18n();
  const [panel, setPanel] = useState<ActivePanel>(null);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const eyeDropperAbortRef = useRef<AbortController | null>(null);
  useToolbarFocusGroup(toolbarRef);
  const isEyeDropperSupported = typeof getEyeDropperCtor() === "function";

  useEffect(() => {
    setCustomPickerOpen(false);
    return () => {
      eyeDropperAbortRef.current?.abort();
      eyeDropperAbortRef.current = null;
    };
  }, [panel]);

  const handleEyeDropperPick = async (target: "fill" | "edge") => {
    const EyeDropperClass = getEyeDropperCtor();
    if (!EyeDropperClass) return;
    eyeDropperAbortRef.current?.abort();
    const controller = new AbortController();
    eyeDropperAbortRef.current = controller;
    try {
      const result = await new EyeDropperClass().open({ signal: controller.signal });
      if (result?.sRGBHex) {
        if (target === "fill") {
          onSetColors({
            color: result.sRGBHex,
            textColor: getContrastTextColor(result.sRGBHex),
          });
        } else {
          onSetColors({
            edgeColor: result.sRGBHex,
            borderColor: result.sRGBHex,
          });
        }
      }
    } catch {
      // Ignore user cancellation / AbortError
    } finally {
      if (eyeDropperAbortRef.current === controller) {
        eyeDropperAbortRef.current = null;
      }
    }
  };

  const primary = selectedNodes[0];
  const isMulti = selectedNodes.length > 1;
  const isAll = isMulti && selectedNodes.length >= totalVisibleCount;
  const isRoot = primary?.parentId === null;
  const canDetach = selectedNodes.some((n) => n.parentId !== null);
  const useCustomColors = colorMode === "custom";
  const rawCustomFill = primary?.style?.color;
  const hasExplicitNoFill = useCustomColors && rawCustomFill === "none";
  const effectiveFill: string | null = hasExplicitNoFill
    ? null
    : useCustomColors && rawCustomFill
    ? rawCustomFill
    : isRoot
    ? anchorLayout?.branchColor || "#2563eb"
    : null;
  const pickerFillValue =
    effectiveFill && /^#[0-9a-f]{6}$/i.test(effectiveFill) ? effectiveFill : "#2563eb";
  const currentEdge = primary?.style?.edgeColor || anchorLayout?.branchColor || "#2563eb";
  const pickerEdgeValue = /^#[0-9a-f]{6}$/i.test(currentEdge) ? currentEdge : "#2563eb";
  const currentFont = primary?.style?.fontSize ?? (primary?.parentId === null ? 16 : 14);
  const currentShape = primary?.style?.shape || "rounded";
  const currentWidth = primary?.style?.width;
  const currentAlign: NodeAlign = primary?.style?.align || "left";
  const formattingStates = selectedNodes.map((n) => getNodeFormattingState(n.text));
  const isBold = formattingStates.length > 0 && formattingStates.every((f) => f.bold);
  const isItalic = formattingStates.length > 0 && formattingStates.every((f) => f.italic);
  const isStrike = formattingStates.length > 0 && formattingStates.every((f) => f.strike);
  const isCode = formattingStates.length > 0 && formattingStates.every((f) => f.code);

  const nodesWithImages = selectedNodes.filter((n) => n.images && n.images.length > 0);
  const totalPhotos = nodesWithImages.reduce((acc, n) => acc + (n.images?.length || 0), 0);
  const firstPhoto = nodesWithImages[0]?.images?.[0];
  const totalAttachments = selectedNodes.reduce((acc, n) => acc + (n.attachments?.length || 0), 0);
  const hasNotes = selectedNodes.some((n) => Boolean(n.notes && n.notes.trim().length > 0));
  const canCrossLink = selectedNodes.length <= 2;

  const [captionDraft, setCaptionDraft] = useState(firstPhoto?.caption || "");
  useEffect(() => {
    setCaptionDraft(firstPhoto?.caption || "");
  }, [firstPhoto?.id, firstPhoto?.caption]);

  // Close open sub-panel on Escape or outside click
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setPanel(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const wasMore = panel === "more";
        setPanel(null);
        if (wasMore) {
          moreBtnRef.current?.focus();
        }
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  const isMobileSheet = containerRect.width > 0 && containerRect.width < MOBILE_SHEET_BREAKPOINT_PX;

  useLayoutEffect(() => {
    if (!panel || isMulti || !anchorLayout || isMobileSheet) {
      onActivePopoverLockChange?.(null);
      return;
    }
    const popoverEl = barRef.current?.querySelector<HTMLElement>(".mf-ctx-popover");
    const measureAndReport = () => {
      const toolbarEl = toolbarRef.current;
      const currentPopoverEl = barRef.current?.querySelector<HTMLElement>(".mf-ctx-popover");
      const toolbarH = toolbarEl ? Math.ceil(toolbarEl.getBoundingClientRect().height) : 44;
      const toolbarW = toolbarEl ? Math.ceil(toolbarEl.getBoundingClientRect().width) : 390;
      const popoverH = currentPopoverEl ? Math.ceil(currentPopoverEl.scrollHeight) : 0;
      const popoverW = currentPopoverEl ? Math.ceil(currentPopoverEl.offsetWidth) : 0;
      const topClearance = toolbarH + 12 + (popoverH > 0 ? popoverH + 8 : 0);
      const halfWidth = Math.ceil(Math.max(toolbarW, popoverW) / 2);
      onActivePopoverLockChange?.({
        targetX: anchorLayout.x,
        targetY: anchorLayout.y,
        targetWidth: anchorLayout.width,
        targetHeight: anchorLayout.height,
        topClearance,
        bottomClearance: 0,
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
  }, [
    panel,
    isMulti,
    isMobileSheet,
    anchorLayout?.x,
    anchorLayout?.y,
    anchorLayout?.width,
    anchorLayout?.height,
    onActivePopoverLockChange,
  ]);

  if (!primary) return null;

  const hasLockedSubPanel = Boolean(panel && !isMulti && anchorLayout && !isMobileSheet);

  // Position toolbar cleanly above the selected node, or top-center when multiple nodes selected
  let leftPx = Math.max(16, containerRect.width / 2);
  let topPx = 64;
  let toolbarBelowNode = false;
  if (!isMulti && anchorLayout) {
    const screenCenterX = viewport.x + (anchorLayout.x + anchorLayout.width / 2) * viewport.scale;
    const screenTopY = viewport.y + anchorLayout.y * viewport.scale;
    if (hasLockedSubPanel) {
      leftPx = Math.min(Math.max(16, screenCenterX), Math.max(16, containerRect.width - 16));
      topPx = Math.max(12, screenTopY - 56);
    } else {
      leftPx = Math.min(Math.max(220, screenCenterX), Math.max(220, containerRect.width - 220));
      topPx = Math.max(60, Math.min(containerRect.height - 96, screenTopY - 56));
      if (screenTopY < 110) {
        toolbarBelowNode = true;
        topPx = Math.min(
          containerRect.height - 80,
          viewport.y + (anchorLayout.y + anchorLayout.height) * viewport.scale + 16
        );
      }
    }
  }
  const popoverPlacement = hasLockedSubPanel
    ? "above"
    : isMulti || toolbarBelowNode || topPx < 110
    ? "below"
    : "above";
  const popoverMaxHeight = hasLockedSubPanel
    ? Math.max(180, Math.floor(containerRect.height - 120))
    : Math.max(
        120,
        Math.floor(popoverPlacement === "above" ? topPx - 14 : containerRect.height - topPx - 68)
      );

  const togglePanel = (target: ActivePanel) => setPanel((p) => (p === target ? null : target));

  const getMoreMenuItems = () => {
    if (!moreMenuRef.current) return [];
    return Array.from(moreMenuRef.current.querySelectorAll<HTMLButtonElement>("button")).filter(
      (btn) => !btn.disabled && btn.getAttribute("aria-disabled") !== "true"
    );
  };

  const handleMoreTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (panel !== "more") setPanel("more");
      requestAnimationFrame(() => {
        const items = getMoreMenuItems();
        items[0]?.focus();
      });
    }
  };

  const handleMoreMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      setPanel(null);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setPanel(null);
      moreBtnRef.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = getMoreMenuItems();
    if (items.length === 0) return;
    e.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx = 0;
    if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = items.length - 1;
    else if (e.key === "ArrowDown") nextIdx = current < 0 ? 0 : (current + 1) % items.length;
    else if (e.key === "ArrowUp")
      nextIdx = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
    items[nextIdx]?.focus();
  };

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
      {isMulti && (
        <div className="mf-selection-pill">
          <span>
            {isAll
              ? t("nodeToolbar.allSelected", { count: selectedNodes.length })
              : t("nodeToolbar.selectedCount", { count: selectedNodes.length })}
          </span>
          <button
            type="button"
            className="mf-selection-clear"
            title={t("nodeToolbar.clearMultiTitle")}
            onClick={onClearMultiSelect}
          >
            <X size={12} aria-hidden="true" /> Esc
          </button>
        </div>
      )}

      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label={t("nodeToolbar.toolbarAria")}
        className="mf-context-toolbar"
        {...({ focusgroup: "toolbar wrap" } as Record<string, string>)}
      >
        {/* Section 1: AI Assistant */}
        <div role="group" aria-label={t("nodeToolbar.aiGroupAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn mf-ctx-btn-ai"
            aria-label={t("nodeToolbar.aiAria")}
            data-tooltip={t("nodeToolbar.aiTitle")}
            onClick={() => {
              setPanel(null);
              onOpenLlmChat();
            }}
          >
            <Sparkles size={16} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Section 2: Style & Typography */}
        <div role="group" aria-label={t("nodeToolbar.styleGroupAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={effectiveFill ? t("nodeToolbar.fillAria") : t("nodeToolbar.fillNoFillAria")}
            aria-expanded={panel === "color"}
            data-tooltip={effectiveFill ? t("nodeToolbar.fillTitle") : t("nodeToolbar.fillNoFillTitle")}
            onClick={() => togglePanel("color")}
          >
            <span
              className={`mf-color-dot mf-color-dot-solo ${effectiveFill ? "" : "is-no-fill"}`}
              style={effectiveFill ? { background: effectiveFill } : undefined}
            />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.edgeColorAria")}
            aria-expanded={panel === "edge-color"}
            data-tooltip={t("nodeToolbar.edgeColorTitle")}
            onClick={() => togglePanel("edge-color")}
          >
            <span
              className="mf-edge-color-line"
              style={{ background: currentEdge }}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.shapeAria")}
            aria-expanded={panel === "shape"}
            data-tooltip={t("nodeToolbar.shapeTitle")}
            onClick={() => togglePanel("shape")}
          >
            <Shapes size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.textAria")}
            aria-expanded={panel === "text"}
            data-tooltip={t("nodeToolbar.textTitle")}
            onClick={() => togglePanel("text")}
          >
            <Baseline size={16} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Section 3: Media, Attachments, Tasks & Connections */}
        <div role="group" aria-label={t("nodeToolbar.mediaGroupAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.photoAria")}
            aria-expanded={panel === "photo"}
            data-tooltip={t("nodeToolbar.photoTitle")}
            onClick={() => togglePanel("photo")}
          >
            <ImagePlus size={16} aria-hidden="true" />
            {totalPhotos > 0 && <span className="mf-ctx-badge">{totalPhotos}</span>}
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.attachmentsAria")}
            data-tooltip={t("nodeToolbar.attachmentsTitle")}
            onClick={() => {
              setPanel(null);
              onOpenDrawer("attachments");
            }}
          >
            <Paperclip size={16} aria-hidden="true" />
            {totalAttachments > 0 && <span className="mf-ctx-badge">{totalAttachments}</span>}
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.tasksAria")}
            aria-expanded={panel === "tasks"}
            data-tooltip={t("nodeToolbar.tasksTitle")}
            onClick={() => togglePanel("tasks")}
          >
            <CheckSquare size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={
              !canCrossLink
                ? t("nodeToolbar.crossLinkNeedTwo")
                : selectedNodes.length === 2
                ? t("nodeToolbar.crossLinkConnectTwo")
                : isCrossLinkMode
                ? t("nodeToolbar.crossLinkCancel")
                : t("nodeToolbar.crossLinkDraw")
            }
            aria-pressed={selectedNodes.length === 1 ? isCrossLinkMode : undefined}
            aria-disabled={!canCrossLink ? "true" : undefined}
            data-tooltip={
              !canCrossLink
                ? t("nodeToolbar.crossLinkNeedTwoTitle")
                : selectedNodes.length === 2
                ? t("nodeToolbar.crossLinkConnectTwoTitle")
                : isCrossLinkMode
                ? t("nodeToolbar.crossLinkCancel")
                : t("nodeToolbar.crossLinkDrawTitle")
            }
            onClick={() => canCrossLink && onToggleCrossLink()}
          >
            <Spline size={16} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Section 4: Notes & More Actions */}
        <div role="group" aria-label={t("nodeToolbar.notesGroupAria")} className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={hasNotes ? t("nodeToolbar.notesHasAria") : t("nodeToolbar.notesAria")}
            data-tooltip={t("nodeToolbar.notesTitle")}
            onClick={() => {
              setPanel(null);
              onOpenDrawer("notes");
            }}
          >
            <MessageSquareText size={16} aria-hidden="true" />
            {hasNotes && <span className="mf-ctx-dot" aria-hidden="true" />}
          </button>
          <button
            ref={moreBtnRef}
            type="button"
            className="mf-ctx-btn"
            aria-label={t("nodeToolbar.moreAria")}
            aria-haspopup="menu"
            aria-expanded={panel === "more"}
            data-tooltip={t("nodeToolbar.moreTitle")}
            onClick={() => togglePanel("more")}
            onKeyDown={handleMoreTriggerKeyDown}
          >
            <MoreHorizontal size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <FloatingToolbarTooltip
        toolbarRef={toolbarRef}
        wrapRef={barRef}
        hasOpenPopover={panel !== null}
      />

      {/* Sub-Panels */}
      {panel === "color" && (
        <div className="mf-ctx-popover">
          <div className="mf-ctx-popover-title">
            <span>
              {isMulti
                ? t("nodeToolbar.colorForNodes", { count: selectedNodes.length })
                : t("nodeToolbar.colorTitle")}
            </span>
            <button
              type="button"
              className="mf-chip-btn mf-popover-reset"
              title={t("nodeToolbar.resetThemeColorTitle")}
              onClick={onResetColors}
            >
              <RotateCcw size={12} aria-hidden="true" /> {t("common.auto")}
            </button>
          </div>

          <div className="mf-swatch-grid mf-swatch-grid-fill">
            <button
              type="button"
              className="mf-swatch mf-swatch-picker mf-swatch-eyedropper"
              aria-label={t("nodeToolbar.eyedropperFillAria")}
              aria-disabled={!isEyeDropperSupported ? "true" : undefined}
              title={
                isEyeDropperSupported
                  ? t("nodeToolbar.eyedropper")
                  : t("nodeToolbar.eyedropperUnsupported")
              }
              onClick={() => void handleEyeDropperPick("fill")}
            >
              <Pipette size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`mf-swatch mf-swatch-gradient ${customPickerOpen ? "is-selected" : ""}`}
              aria-label={t("nodeToolbar.customFillAria")}
              aria-expanded={customPickerOpen}
              aria-pressed={customPickerOpen}
              title={t("nodeToolbar.customColor")}
              onClick={() => setCustomPickerOpen((o) => !o)}
            />
            <button
              type="button"
              className={`mf-swatch mf-swatch-no-fill ${!effectiveFill ? "is-selected" : ""}`}
              aria-label={t("canvas.noFill")}
              aria-pressed={!effectiveFill}
              title={t("canvas.noFill")}
              onClick={() => onSetColors({ color: "none" })}
            />
            {NODE_PALETTE_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`mf-swatch ${
                  effectiveFill?.toLowerCase() === swatch.toLowerCase() ? "is-selected" : ""
                }`}
                aria-label={t("nodeToolbar.fillSwatchAria", { color: swatch })}
                style={{ background: swatch }}
                onClick={() =>
                  onSetColors({
                    color: swatch,
                    borderColor: swatch,
                    textColor: getContrastTextColor(swatch),
                  })
                }
              />
            ))}
          </div>
          {customPickerOpen && (
            <CustomColorPicker
              value={pickerFillValue}
              ariaLabel={t("nodeToolbar.customFillAria")}
              onChange={(hex) =>
                onSetColors({
                  color: hex,
                  textColor: getContrastTextColor(hex),
                })
              }
            />
          )}
        </div>
      )}

      {panel === "edge-color" && (
        <div className="mf-ctx-popover">
          <div className="mf-ctx-popover-title">
            <span>
              {isMulti
                ? t("nodeToolbar.edgeColorNodes", { count: selectedNodes.length })
                : t("nodeToolbar.edgeColorTitleSingle")}
            </span>
            <button
              type="button"
              className="mf-chip-btn mf-popover-reset"
              title={t("nodeToolbar.resetThemeColorTitle")}
              onClick={onResetColors}
            >
              <RotateCcw size={12} aria-hidden="true" /> {t("common.auto")}
            </button>
          </div>

          <div className="mf-swatch-grid">
            <button
              type="button"
              className="mf-swatch mf-swatch-picker mf-swatch-eyedropper"
              aria-label={t("nodeToolbar.eyedropperEdgeAria")}
              aria-disabled={!isEyeDropperSupported ? "true" : undefined}
              title={
                isEyeDropperSupported
                  ? t("nodeToolbar.eyedropper")
                  : t("nodeToolbar.eyedropperUnsupported")
              }
              onClick={() => void handleEyeDropperPick("edge")}
            >
              <Pipette size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`mf-swatch mf-swatch-gradient ${customPickerOpen ? "is-selected" : ""}`}
              aria-label={t("nodeToolbar.customEdgeAria")}
              aria-expanded={customPickerOpen}
              aria-pressed={customPickerOpen}
              title={t("nodeToolbar.customColor")}
              onClick={() => setCustomPickerOpen((o) => !o)}
            />
            {NODE_PALETTE_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className="mf-swatch"
                aria-label={t("nodeToolbar.edgeSwatchAria", { color: swatch })}
                style={{ background: swatch }}
                onClick={() =>
                  onSetColors({
                    edgeColor: swatch,
                    borderColor: swatch,
                  })
                }
              />
            ))}
          </div>
          {customPickerOpen && (
            <CustomColorPicker
              value={pickerEdgeValue}
              ariaLabel={t("nodeToolbar.customEdgeAria")}
              onChange={(hex) => onSetColors({ edgeColor: hex, borderColor: hex })}
            />
          )}
        </div>
      )}

      {panel === "text" && (
        <div className="mf-ctx-popover" style={{ minWidth: 300 }}>
          <div className="mf-ctx-popover-title">{t("nodeToolbar.typographyTitle")}</div>

          <div className="mf-ctx-popover-sub">{t("nodeToolbar.formatting")}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            <button
              type="button"
              className={`mf-chip-btn ${isBold ? "is-active" : ""}`}
              aria-pressed={isBold}
              title={t("nodeToolbar.boldTitle")}
              onClick={() => onToggleFormatting("**")}
            >
              <Bold size={13} aria-hidden="true" /> {t("nodeToolbar.bold")}
            </button>
            <button
              type="button"
              className={`mf-chip-btn ${isItalic ? "is-active" : ""}`}
              aria-pressed={isItalic}
              title={t("nodeToolbar.italicTitle")}
              onClick={() => onToggleFormatting("*")}
            >
              <Italic size={13} aria-hidden="true" /> {t("nodeToolbar.italic")}
            </button>
            <button
              type="button"
              className={`mf-chip-btn ${isStrike ? "is-active" : ""}`}
              aria-pressed={isStrike}
              title={t("nodeToolbar.strikeTitle")}
              onClick={() => onToggleFormatting("~~")}
            >
              <Strikethrough size={13} aria-hidden="true" /> {t("nodeToolbar.strike")}
            </button>
            <button
              type="button"
              className={`mf-chip-btn ${isCode ? "is-active" : ""}`}
              aria-pressed={isCode}
              title={t("nodeToolbar.codeTitle")}
              onClick={() => onToggleFormatting("`")}
            >
              <Code size={13} aria-hidden="true" /> {t("nodeToolbar.code")}
            </button>
          </div>

          <div className="mf-ctx-popover-sub">{t("nodeToolbar.alignment")}</div>
          <div
            role="group"
            aria-label={t("nodeToolbar.textAlignAria")}
            style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}
          >
            {(
              [
                { id: "left", label: t("common.left"), shortcut: "Shift+Ctrl+L", Icon: AlignLeft },
                { id: "center", label: t("common.center"), shortcut: "Shift+Ctrl+E", Icon: AlignCenter },
                { id: "right", label: t("common.right"), shortcut: "Shift+Ctrl+R", Icon: AlignRight },
              ] as const
            ).map(({ id, label, shortcut, Icon }) => (
              <button
                key={id}
                type="button"
                className={`mf-chip-btn ${currentAlign === id ? "is-active" : ""}`}
                aria-pressed={currentAlign === id}
                title={t("nodeToolbar.alignTitle", { align: label, shortcut })}
                onClick={() => onSetAlign(id)}
              >
                <Icon size={13} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          <div className="mf-font-slider-header">
            <label htmlFor="mf-font-size-slider" className="mf-ctx-popover-sub" style={{ marginBottom: 0 }}>
              {t("nodeToolbar.fontSize")}
            </label>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeToolbar.fontResetTitle")}
              onClick={() => onSetFontSize("reset")}
            >
              <RotateCcw size={11} aria-hidden="true" /> {t("common.reset")}
            </button>
          </div>
          <div className="mf-font-slider-row">
            <input
              id="mf-font-size-slider"
              type="range"
              className="mf-range-input mf-font-range"
              min={10}
              max={34}
              step={1}
              value={currentFont}
              aria-valuetext={t("nodeToolbar.fontPixels", { size: currentFont })}
              style={
                {
                  "--attr-min": 10,
                  "--attr-max": 34,
                  "--control-value": currentFont,
                } as CSSProperties
              }
              onChange={(e) => onSetFontSize(Number(e.target.value))}
            />
            <span className="mf-menu-value-badge mf-font-size-value">{currentFont}px</span>
          </div>
        </div>
      )}

      {panel === "more" && (
        <div
          ref={moreMenuRef}
          role="menu"
          aria-label={t("nodeToolbar.moreAria")}
          className="mf-ctx-popover mf-ctx-more-popover"
          onKeyDown={handleMoreMenuKeyDown}
        >
          {!isMulti && (
            <>
              <div className="mf-ctx-popover-sub">{t("nodeToolbar.create")}</div>
              <div className="mf-ctx-menu-list">
                <button
                  type="button"
                  role="menuitem"
                  className="mf-ctx-menu-item"
                  onClick={() => {
                    setPanel(null);
                    onAddChild();
                  }}
                >
                  <GitBranchPlus size={14} aria-hidden="true" />
                  <span>{t("nodeToolbar.addChild")}</span>
                  <span className="mf-ctx-menu-hint" aria-hidden="true">
                    Tab
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-ctx-menu-item"
                  onClick={() => {
                    setPanel(null);
                    onAddSibling();
                  }}
                >
                  <CornerDownRight size={14} aria-hidden="true" />
                  <span>{t("nodeToolbar.addSibling")}</span>
                  <span className="mf-ctx-menu-hint" aria-hidden="true">
                    Enter
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-ctx-menu-item"
                  onClick={() => {
                    setPanel(null);
                    onInsertParent();
                  }}
                >
                  <GitFork size={14} aria-hidden="true" />
                  <span>{t("nodeToolbar.insertParent")}</span>
                  <span className="mf-ctx-menu-hint" aria-hidden="true">
                    Shift+Tab
                  </span>
                </button>
              </div>
              <hr className="mf-ctx-menu-sep" />
            </>
          )}

          {!isMulti && primary.parentId !== null && moveCapabilities && (
            <>
              <div className="mf-ctx-popover-sub">{t("nodeToolbar.moveNode")}</div>
              <div className="mf-ctx-move-grid">
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label={t("nodeToolbar.moveUpAria")}
                  title={t("nodeToolbar.moveUpTitle")}
                  aria-disabled={!moveCapabilities.canMoveUp ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveUp && onMoveNode("up")}
                >
                  <ArrowUp size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label={t("nodeToolbar.moveDownAria")}
                  title={t("nodeToolbar.moveDownTitle")}
                  aria-disabled={!moveCapabilities.canMoveDown ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveDown && onMoveNode("down")}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label={t("nodeToolbar.moveLeftAria")}
                  title={t("nodeToolbar.moveLeftTitle")}
                  aria-disabled={!moveCapabilities.canMoveLeft ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveLeft && onMoveNode("left")}
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label={t("nodeToolbar.moveRightAria")}
                  title={t("nodeToolbar.moveRightTitle")}
                  aria-disabled={!moveCapabilities.canMoveRight ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveRight && onMoveNode("right")}
                >
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
              <hr className="mf-ctx-menu-sep" />
            </>
          )}

          <div className="mf-ctx-popover-sub">{t("nodeToolbar.nodeActions")}</div>
          <div className="mf-ctx-menu-list">
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item"
              onClick={() => {
                setPanel(null);
                onToggleStickers();
              }}
            >
              <Smile size={14} aria-hidden="true" />
              <span>{t("nodeToolbar.stickers")}</span>
              <span className="mf-ctx-menu-hint" aria-hidden="true">
                Shift+S
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item"
              aria-disabled={!canDetach ? "true" : undefined}
              onClick={() => {
                if (!canDetach) return;
                setPanel(null);
                onDetachNodes();
              }}
            >
              <Unlink size={14} aria-hidden="true" />
              <span>{t("nodeToolbar.detachToRoot")}</span>
              <span className="mf-ctx-menu-hint" aria-hidden="true">
                D
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item"
              onClick={() => onBatchCollapse(true)}
            >
              <FolderMinus size={14} aria-hidden="true" />
              <span>{t("nodeToolbar.foldBranch")}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item"
              onClick={() => onBatchCollapse(false)}
            >
              <FolderPlus size={14} aria-hidden="true" />
              <span>{t("nodeToolbar.unfoldBranch")}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item"
              onClick={() => {
                setPanel(null);
                onDuplicateNodes();
              }}
            >
              <CopyPlus size={14} aria-hidden="true" />
              <span>{t("nodeToolbar.duplicate")}</span>
            </button>
          </div>

          <hr className="mf-ctx-menu-sep" />

          <div className="mf-ctx-menu-list">
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item mf-ctx-menu-item-danger"
              onClick={() => {
                setPanel(null);
                onDeleteNodes();
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{t("common.delete")}</span>
              <span className="mf-ctx-menu-hint" aria-hidden="true">
                Backspace
              </span>
            </button>
          </div>
        </div>
      )}

      {panel === "shape" && (
        <div className="mf-ctx-popover" style={{ minWidth: 336 }}>
          <div className="mf-ctx-popover-title">{t("nodeToolbar.shapeAndDims")}</div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-4" style={{ marginBottom: 12 }}>
            {(
              [
                { id: "rounded", label: t("nodeToolbar.shapeRounded") },
                { id: "card", label: t("nodeToolbar.shapeCard") },
                { id: "underline", label: t("nodeToolbar.shapeUnderline") },
                { id: "cloud", label: t("nodeToolbar.shapeCloud") },
              ] as const
            ).map((sh) => (
              <button
                key={sh.id}
                type="button"
                className={`mf-chip-btn mf-preview-chip-btn ${currentShape === sh.id ? "is-active" : ""}`}
                aria-pressed={currentShape === sh.id}
                onClick={() => onSetShape(sh.id)}
              >
                <svg className="mf-option-preview-svg" viewBox="0 0 60 32" aria-hidden="true">
                  {sh.id === "rounded" && (
                    <>
                      <rect x="6" y="4" width="48" height="24" rx="7" className="mf-svg-node" />
                      <line x1="15" y1="13" x2="42" y2="13" className="mf-svg-edge" />
                      <line x1="15" y1="19" x2="33" y2="19" className="mf-svg-edge" />
                    </>
                  )}
                  {sh.id === "card" && (
                    <>
                      <rect x="6" y="4" width="48" height="24" rx="2" className="mf-svg-node" />
                      <rect x="6" y="4" width="48" height="4" rx="1" className="mf-svg-root" />
                      <line x1="15" y1="15" x2="42" y2="15" className="mf-svg-edge" />
                      <line x1="15" y1="21" x2="34" y2="21" className="mf-svg-edge" />
                    </>
                  )}
                  {sh.id === "underline" && (
                    <>
                      <line x1="12" y1="12" x2="46" y2="12" className="mf-svg-edge" />
                      <line x1="12" y1="18" x2="36" y2="18" className="mf-svg-edge" />
                      <line x1="6" y1="25" x2="54" y2="25" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                    </>
                  )}
                  {sh.id === "cloud" && (
                    <>
                      <rect x="5" y="4" width="50" height="24" rx="12" className="mf-svg-node" />
                      <line x1="16" y1="13" x2="43" y2="13" className="mf-svg-edge" />
                      <line x1="16" y1="19" x2="34" y2="19" className="mf-svg-edge" />
                    </>
                  )}
                </svg>
                <span className="mf-preview-chip-label">{sh.label}</span>
              </button>
            ))}
          </div>

          <div className="mf-ctx-popover-title">
            <Maximize2 size={11} style={{ marginRight: 4 }} aria-hidden="true" />
            {t("nodeToolbar.nodeWidth")}
          </div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-4">
            {(
              [
                { id: "auto", label: t("nodeToolbar.widthAuto"), sub: t("nodeToolbar.widthHug"), active: !currentWidth },
                { id: 180, label: t("nodeToolbar.widthCompact"), sub: "180px", active: currentWidth === 180 },
                { id: 280, label: t("nodeToolbar.widthMedium"), sub: "280px", active: currentWidth === 280 },
                { id: 400, label: t("nodeToolbar.widthWide"), sub: "400px", active: currentWidth === 400 },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.id)}
                type="button"
                className={`mf-chip-btn mf-preview-chip-btn ${opt.active ? "is-active" : ""}`}
                aria-pressed={opt.active}
                onClick={() =>
                  onResizeNodes(opt.id === "auto" ? "auto" : { width: opt.id })
                }
              >
                <svg className="mf-option-preview-svg" viewBox="0 0 60 30" aria-hidden="true">
                  {opt.id === "auto" && (
                    <>
                      <rect
                        x="6"
                        y="4"
                        width="48"
                        height="22"
                        rx="5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="2.5 2.5"
                        opacity="0.4"
                      />
                      <rect x="14" y="7" width="32" height="16" rx="4" className="mf-svg-node" />
                      <line x1="20" y1="15" x2="40" y2="15" className="mf-svg-edge" />
                      <polyline points="11,12 8,15 11,18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
                      <polyline points="49,12 52,15 49,18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
                    </>
                  )}
                  {opt.id === 180 && (
                    <>
                      <line x1="4" y1="26" x2="56" y2="26" stroke="currentColor" strokeWidth="1" opacity="0.28" />
                      <rect x="20" y="6" width="20" height="16" rx="4" className="mf-svg-node" />
                      <line x1="24" y1="14" x2="36" y2="14" className="mf-svg-edge" />
                    </>
                  )}
                  {opt.id === 280 && (
                    <>
                      <line x1="4" y1="26" x2="56" y2="26" stroke="currentColor" strokeWidth="1" opacity="0.28" />
                      <rect x="12" y="6" width="36" height="16" rx="4" className="mf-svg-node" />
                      <line x1="17" y1="14" x2="43" y2="14" className="mf-svg-edge" />
                    </>
                  )}
                  {opt.id === 400 && (
                    <>
                      <line x1="4" y1="26" x2="56" y2="26" stroke="currentColor" strokeWidth="1" opacity="0.28" />
                      <rect x="4" y="6" width="52" height="16" rx="4" className="mf-svg-node" />
                      <line x1="10" y1="14" x2="50" y2="14" className="mf-svg-edge" />
                    </>
                  )}
                </svg>
                <span className="mf-preview-chip-label">{opt.label}</span>
                <span className="mf-preview-chip-sub">{opt.sub}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {panel === "tasks" && (
        <div className="mf-ctx-popover">
          <div className="mf-ctx-popover-title">{t("nodeToolbar.checklistTitle")}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" className="mf-chip-btn" onClick={onAddTaskItem}>
              {t("nodeToolbar.addTaskLine")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => onToggleAllTasks(true)}
            >
              {t("nodeToolbar.checkAllTasks")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => onToggleAllTasks(false)}
            >
              {t("nodeToolbar.uncheckAllTasks")}
            </button>
          </div>
        </div>
      )}

      {panel === "photo" && (
        <div className="mf-ctx-popover" style={{ minWidth: 290 }}>
          <div className="mf-ctx-popover-title">
            {isMulti
              ? t("nodeToolbar.photoCountOnNodes", {
                  photos: totalPhotos,
                  count: selectedNodes.length,
                })
              : t("nodeToolbar.photoCountSingle", { photos: totalPhotos })}
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => {
                setPanel(null);
                onOpenImagePicker();
              }}
            >
              <ImagePlus size={12} aria-hidden="true" /> {t("nodeToolbar.addUploadPhoto")}
            </button>
            {firstPhoto && !isMulti && (
              <button
                type="button"
                className="mf-chip-btn"
                onClick={() => {
                  setPanel(null);
                  onOpenPhotoLightbox(firstPhoto);
                }}
              >
                <Eye size={12} aria-hidden="true" /> {t("nodeToolbar.fullPreview")}
              </button>
            )}
          </div>

          {totalPhotos > 0 && (
            <>
              <div className="mf-ctx-popover-sub">{t("nodeToolbar.photoSize")}</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                {[120, 200, 280, 380].map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={`mf-chip-btn ${firstPhoto?.width === w ? "is-active" : ""}`}
                    onClick={() => onUpdatePhotoProps({ width: w })}
                  >
                    {w}px
                  </button>
                ))}
              </div>

              <div className="mf-ctx-popover-sub">{t("nodeToolbar.placementFit")}</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.position !== "bottom" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ position: "top" })}
                >
                  {t("nodeToolbar.aboveText")}
                </button>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.position === "bottom" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ position: "bottom" })}
                >
                  {t("nodeToolbar.belowText")}
                </button>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.fit !== "cover" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ fit: "contain" })}
                >
                  {t("nodeToolbar.contain")}
                </button>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.fit === "cover" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ fit: "cover", height: 140 })}
                >
                  {t("nodeToolbar.cropCover")}
                </button>
              </div>

              <div className="mf-ctx-popover-sub">{t("nodeToolbar.photoAlign")}</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                {(["left", "center", "right"] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    className={`mf-chip-btn ${(firstPhoto?.align || "left") === al ? "is-active" : ""}`}
                    onClick={() => onUpdatePhotoProps({ align: al })}
                  >
                    {t(al === "left" ? "common.left" : al === "center" ? "common.center" : "common.right")}
                  </button>
                ))}
              </div>

              <div className="mf-ctx-popover-sub">{t("nodeToolbar.caption")}</div>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                <input
                  type="text"
                  value={captionDraft}
                  placeholder={t("nodeToolbar.captionPlaceholder")}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                      onUpdatePhotoProps({ caption: captionDraft.trim() || undefined });
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "4px 7px",
                    borderRadius: 6,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                    fontSize: "0.78rem",
                  }}
                />
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={() =>
                    onUpdatePhotoProps({ caption: captionDraft.trim() || undefined })
                  }
                >
                  {t("common.save")}
                </button>
              </div>

              <button
                type="button"
                className="mf-chip-btn mf-ctx-danger-btn"
                onClick={() => {
                  onRemovePhotos();
                  setPanel(null);
                }}
              >
                <Trash2 size={12} aria-hidden="true" /> {t("nodeToolbar.removePhotos")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
