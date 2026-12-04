import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useToolbarFocusGroup } from "../hooks/useToolbarFocusGroup";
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
  const [panel, setPanel] = useState<ActivePanel>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  useToolbarFocusGroup(toolbarRef);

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
              ? `All ${selectedNodes.length} nodes selected`
              : `${selectedNodes.length} nodes selected`}
          </span>
          <button
            type="button"
            className="mf-selection-clear"
            title="Clear multi-selection (Esc)"
            onClick={onClearMultiSelect}
          >
            <X size={12} aria-hidden="true" /> Esc
          </button>
        </div>
      )}

      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Selected node styling and actions"
        className="mf-context-toolbar"
        {...({ focusgroup: "toolbar wrap" } as Record<string, string>)}
      >
        {/* Section 1: AI Assistant */}
        <div role="group" aria-label="AI assistant" className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn mf-ctx-btn-ai"
            aria-label="Open AI Assistant for selected node (Ctrl+Shift+V)"
            title="AI Assistant (Ctrl+Shift+V)"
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
        <div role="group" aria-label="Style and typography" className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={effectiveFill ? "Node fill color picker" : "Node fill color picker (No fill)"}
            aria-expanded={panel === "color"}
            title={effectiveFill ? "Choose node fill color" : "Node fill color (No fill)"}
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
            aria-label="Node and edge color picker"
            aria-expanded={panel === "edge-color"}
            title="Change node & connected edge color"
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
            aria-label="Node shape and dimensions"
            aria-expanded={panel === "shape"}
            title="Node shape & resize presets"
            onClick={() => togglePanel("shape")}
          >
            <Shapes size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label="Typography, formatting and alignment"
            aria-expanded={panel === "text"}
            title="Typography, formatting & alignment"
            onClick={() => togglePanel("text")}
          >
            <Baseline size={16} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Section 3: Media, Attachments, Tasks & Connections */}
        <div role="group" aria-label="Media, tasks and connections" className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label="Photo actions"
            aria-expanded={panel === "photo"}
            title="Photo upload, resize, placement & actions"
            onClick={() => togglePanel("photo")}
          >
            <ImagePlus size={16} aria-hidden="true" />
            {totalPhotos > 0 && <span className="mf-ctx-badge">{totalPhotos}</span>}
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label="File attachments and inspector (A)"
            title="Attachments (A)"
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
            aria-label="Checklist actions"
            aria-expanded={panel === "tasks"}
            title="Checklist & task actions"
            onClick={() => togglePanel("tasks")}
          >
            <CheckSquare size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={
              !canCrossLink
                ? "Select 1 or 2 nodes to draw a cross-link"
                : selectedNodes.length === 2
                ? "Connect selected nodes with cross-link (Alt+X)"
                : isCrossLinkMode
                ? "Cancel cross-link mode (Esc)"
                : "Draw cross-link (Alt+X)"
            }
            aria-pressed={selectedNodes.length === 1 ? isCrossLinkMode : undefined}
            aria-disabled={!canCrossLink ? "true" : undefined}
            title={
              !canCrossLink
                ? "Select 1 or 2 nodes to connect"
                : selectedNodes.length === 2
                ? "Connect these 2 nodes with cross-link (Alt+X)"
                : isCrossLinkMode
                ? "Cancel cross-link mode (Esc)"
                : "Draw cross-link arrow (Alt+X)"
            }
            onClick={() => canCrossLink && onToggleCrossLink()}
          >
            <Spline size={16} aria-hidden="true" />
          </button>
        </div>

        <span role="separator" aria-orientation="vertical" className="mf-ctx-sep" />

        {/* Section 4: Notes & More Actions */}
        <div role="group" aria-label="Notes and more actions" className="mf-toolbar-group">
          <button
            type="button"
            className="mf-ctx-btn"
            aria-label={hasNotes ? "Extended notes (has notes) (A)" : "Extended notes (A)"}
            title="Extended Notes (A)"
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
            aria-label="More node actions"
            aria-haspopup="menu"
            aria-expanded={panel === "more"}
            title="More actions"
            onClick={() => togglePanel("more")}
            onKeyDown={handleMoreTriggerKeyDown}
          >
            <MoreHorizontal size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Sub-Panels */}
      {panel === "color" && (
        <div className="mf-ctx-popover">
          <div className="mf-ctx-popover-title">
            <span>{isMulti ? `Color for ${selectedNodes.length} Selected Nodes` : "Node Colors"}</span>
            <button
              type="button"
              className="mf-chip-btn mf-popover-reset"
              title="Reset to theme branch color"
              onClick={onResetColors}
            >
              <RotateCcw size={12} aria-hidden="true" /> Auto
            </button>
          </div>

          <div className="mf-swatch-grid mf-swatch-grid-fill">
            <label className="mf-swatch mf-swatch-picker" title="Custom color">
              <Pipette size={14} aria-hidden="true" />
              <input
                type="color"
                aria-label="Custom fill color"
                value={pickerFillValue}
                onChange={(e) =>
                  onSetColors({
                    color: e.target.value,
                    textColor: getContrastTextColor(e.target.value),
                  })
                }
              />
            </label>
            <button
              type="button"
              className={`mf-swatch mf-swatch-no-fill ${!effectiveFill ? "is-selected" : ""}`}
              aria-label="No fill"
              aria-pressed={!effectiveFill}
              title="No fill"
              onClick={() => onSetColors({ color: "none" })}
            />
            {NODE_PALETTE_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`mf-swatch ${
                  effectiveFill?.toLowerCase() === swatch.toLowerCase() ? "is-selected" : ""
                }`}
                aria-label={`Fill color ${swatch}`}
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
        </div>
      )}

      {panel === "edge-color" && (
        <div className="mf-ctx-popover">
          <div className="mf-ctx-popover-title">
            <span>
              {isMulti
                ? `Node + Edge Color (${selectedNodes.length} Nodes)`
                : "Node & Connected Edge Color"}
            </span>
            <button
              type="button"
              className="mf-chip-btn mf-popover-reset"
              title="Reset to theme branch color"
              onClick={onResetColors}
            >
              <RotateCcw size={12} aria-hidden="true" /> Auto
            </button>
          </div>

          <div className="mf-swatch-grid">
            <label className="mf-swatch mf-swatch-picker" title="Custom color">
              <Pipette size={14} aria-hidden="true" />
              <input
                type="color"
                aria-label="Custom border and edge color"
                value={pickerEdgeValue}
                onChange={(e) => {
                  const v = e.target.value;
                  onSetColors({ edgeColor: v, borderColor: v });
                }}
              />
            </label>
            {NODE_PALETTE_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className="mf-swatch"
                aria-label={`Border and edge color ${swatch}`}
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
        </div>
      )}

      {panel === "text" && (
        <div className="mf-ctx-popover" style={{ minWidth: 300 }}>
          <div className="mf-ctx-popover-title">Typography &amp; Alignment</div>

          <div className="mf-ctx-popover-sub">Formatting</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            <button
              type="button"
              className={`mf-chip-btn ${isBold ? "is-active" : ""}`}
              aria-pressed={isBold}
              title="Toggle Bold (**text**)"
              onClick={() => onToggleFormatting("**")}
            >
              <Bold size={13} aria-hidden="true" /> Bold
            </button>
            <button
              type="button"
              className={`mf-chip-btn ${isItalic ? "is-active" : ""}`}
              aria-pressed={isItalic}
              title="Toggle Italic (*text*)"
              onClick={() => onToggleFormatting("*")}
            >
              <Italic size={13} aria-hidden="true" /> Italic
            </button>
            <button
              type="button"
              className={`mf-chip-btn ${isStrike ? "is-active" : ""}`}
              aria-pressed={isStrike}
              title="Toggle Strikethrough (~~text~~)"
              onClick={() => onToggleFormatting("~~")}
            >
              <Strikethrough size={13} aria-hidden="true" /> Strike
            </button>
            <button
              type="button"
              className={`mf-chip-btn ${isCode ? "is-active" : ""}`}
              aria-pressed={isCode}
              title="Toggle Inline Code (`text`)"
              onClick={() => onToggleFormatting("`")}
            >
              <Code size={13} aria-hidden="true" /> Code
            </button>
          </div>

          <div className="mf-ctx-popover-sub">Alignment</div>
          <div
            role="group"
            aria-label="Text alignment"
            style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}
          >
            {(
              [
                { id: "left", label: "Left", shortcut: "Shift+Ctrl+L", Icon: AlignLeft },
                { id: "center", label: "Center", shortcut: "Shift+Ctrl+E", Icon: AlignCenter },
                { id: "right", label: "Right", shortcut: "Shift+Ctrl+R", Icon: AlignRight },
              ] as const
            ).map(({ id, label, shortcut, Icon }) => (
              <button
                key={id}
                type="button"
                className={`mf-chip-btn ${currentAlign === id ? "is-active" : ""}`}
                aria-pressed={currentAlign === id}
                title={`Align ${label} (${shortcut})`}
                onClick={() => onSetAlign(id)}
              >
                <Icon size={13} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          <div className="mf-font-slider-header">
            <label htmlFor="mf-font-size-slider" className="mf-ctx-popover-sub" style={{ marginBottom: 0 }}>
              Font Size
            </label>
            <button
              type="button"
              className="mf-chip-btn"
              title="Reset font size to default"
              onClick={() => onSetFontSize("reset")}
            >
              <RotateCcw size={11} aria-hidden="true" /> Reset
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
              aria-valuetext={`${currentFont} pixels`}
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
          aria-label="More node actions"
          className="mf-ctx-popover mf-ctx-more-popover"
          onKeyDown={handleMoreMenuKeyDown}
        >
          {!isMulti && (
            <>
              <div className="mf-ctx-popover-sub">Create</div>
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
                  <span>Add Child</span>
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
                  <span>Add Sibling</span>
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
                  <span>Insert Parent</span>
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
              <div className="mf-ctx-popover-sub">Move Node</div>
              <div className="mf-ctx-move-grid">
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label="Move node up among siblings (Ctrl+Up)"
                  title="Move up (Ctrl+Up)"
                  aria-disabled={!moveCapabilities.canMoveUp ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveUp && onMoveNode("up")}
                >
                  <ArrowUp size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label="Move node down among siblings (Ctrl+Down)"
                  title="Move down (Ctrl+Down)"
                  aria-disabled={!moveCapabilities.canMoveDown ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveDown && onMoveNode("down")}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label="Move node left of parent (Ctrl+Left)"
                  title="Move left (Ctrl+Left)"
                  aria-disabled={!moveCapabilities.canMoveLeft ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveLeft && onMoveNode("left")}
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mf-chip-btn"
                  aria-label="Move node right of parent (Ctrl+Right)"
                  title="Move right (Ctrl+Right)"
                  aria-disabled={!moveCapabilities.canMoveRight ? "true" : undefined}
                  onClick={() => moveCapabilities.canMoveRight && onMoveNode("right")}
                >
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
              <hr className="mf-ctx-menu-sep" />
            </>
          )}

          <div className="mf-ctx-popover-sub">Node Actions</div>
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
              <span>Stickers</span>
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
              <span>Detach to Root</span>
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
              <span>Fold Branch</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mf-ctx-menu-item"
              onClick={() => onBatchCollapse(false)}
            >
              <FolderPlus size={14} aria-hidden="true" />
              <span>Unfold Branch</span>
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
              <span>Duplicate</span>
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
              <span>Delete</span>
              <span className="mf-ctx-menu-hint" aria-hidden="true">
                Backspace
              </span>
            </button>
          </div>
        </div>
      )}

      {panel === "shape" && (
        <div className="mf-ctx-popover" style={{ minWidth: 336 }}>
          <div className="mf-ctx-popover-title">Shape &amp; Node Dimensions</div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-4" style={{ marginBottom: 12 }}>
            {(
              [
                { id: "rounded", label: "Rounded" },
                { id: "card", label: "Card" },
                { id: "underline", label: "Underline" },
                { id: "cloud", label: "Cloud" },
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
            Node Width (or drag corner handle)
          </div>
          <div className="mf-preview-chip-grid mf-preview-chip-grid-4">
            {(
              [
                { id: "auto", label: "Auto Fit", sub: "Hug", active: !currentWidth },
                { id: 180, label: "Compact", sub: "180px", active: currentWidth === 180 },
                { id: 280, label: "Medium", sub: "280px", active: currentWidth === 280 },
                { id: 400, label: "Wide", sub: "400px", active: currentWidth === 400 },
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
          <div className="mf-ctx-popover-title">Checklist Actions</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" className="mf-chip-btn" onClick={onAddTaskItem}>
              + Add Task Line
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => onToggleAllTasks(true)}
            >
              Check All Tasks
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => onToggleAllTasks(false)}
            >
              Uncheck All Tasks
            </button>
          </div>
        </div>
      )}

      {panel === "photo" && (
        <div className="mf-ctx-popover" style={{ minWidth: 290 }}>
          <div className="mf-ctx-popover-title">
            Photo Actions ({totalPhotos} on {isMulti ? `${selectedNodes.length} nodes` : "node"})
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
              <ImagePlus size={12} aria-hidden="true" /> Add / Upload Photo (I)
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
                <Eye size={12} aria-hidden="true" /> Full Preview
              </button>
            )}
          </div>

          {totalPhotos > 0 && (
            <>
              <div className="mf-ctx-popover-sub">Photo Size</div>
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

              <div className="mf-ctx-popover-sub">Placement &amp; Fit</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.position !== "bottom" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ position: "top" })}
                >
                  Above Text
                </button>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.position === "bottom" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ position: "bottom" })}
                >
                  Below Text
                </button>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.fit !== "cover" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ fit: "contain" })}
                >
                  Contain
                </button>
                <button
                  type="button"
                  className={`mf-chip-btn ${firstPhoto?.fit === "cover" ? "is-active" : ""}`}
                  onClick={() => onUpdatePhotoProps({ fit: "cover", height: 140 })}
                >
                  Crop Cover
                </button>
              </div>

              <div className="mf-ctx-popover-sub">Photo Alignment</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                {(["left", "center", "right"] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    className={`mf-chip-btn ${(firstPhoto?.align || "left") === al ? "is-active" : ""}`}
                    onClick={() => onUpdatePhotoProps({ align: al })}
                  >
                    {al}
                  </button>
                ))}
              </div>

              <div className="mf-ctx-popover-sub">Caption</div>
              <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                <input
                  type="text"
                  value={captionDraft}
                  placeholder="Photo caption…"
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
                  Save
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
                <Trash2 size={12} aria-hidden="true" /> Remove Photo(s)
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
