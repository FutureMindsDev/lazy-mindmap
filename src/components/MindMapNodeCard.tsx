import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Eye, Paperclip, Plus, StickyNote, Trash2 } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { ColorMode, LayoutNodeInfo, MindMapNode, NodeImage } from "../types/mindmap";
import {
  decodeUtf8Base64,
  extractMarkdownFromClipboard,
  hasRichSyntax,
  renderRichNodeContent,
} from "../utils/llmMathNormalizer";
import {
  computeResizedNodeDimensions,
  hasExceededSlop,
  isTouchOrPenPointer,
  LONG_PRESS_DURATION_MS,
  LONG_PRESS_MOVE_SLOP_PX,
  type NodeResizeSide,
  shouldEnterEditOnSelectedClick,
  shouldStartNodeDrag,
} from "../utils/pointerGestures";
import { getContrastTextColor } from "../utils/themes";
import { toggleCheckboxLine } from "../utils/treeOps";
import { LoadingSpinner } from "./LoadingSpinner";

interface MindMapNodeCardProps {
  node: MindMapNode;
  layout: LayoutNodeInfo;
  colorMode?: ColorMode;
  getZoomScale: () => number;
  isSelected: boolean;
  isSoleSelected?: boolean;
  isEditing: boolean;
  isCrossLinkSource: boolean;
  isCrossLinkMode?: boolean;
  isPrimaryRoot?: boolean;
  isDragging?: boolean;
  isSearchMatch?: boolean;
  isActiveSearchMatch?: boolean;
  uploadingImageCount?: number;
  dragOffset?: { dx: number; dy: number } | null;
  onSelect: (id: string, additive: boolean) => void;
  onStartEdit: (id: string) => void;
  onCommitEdit: (id: string, nextText: string) => void;
  onCancelEdit: () => void;
  onUpdateNodeTextDirect: (id: string, nextText: string) => void;
  onToggleCollapse: (id: string) => void;
  onAddChildQuick: (parentId: string) => void;
  onAddSiblingQuick: (nodeId: string) => void;
  onResizeNode: (nodeId: string, dims: { width?: number; minHeight?: number } | "auto") => void;
  onOpenImageLightbox: (img: NodeImage) => void;
  onResizeImage: (nodeId: string, imgId: string, width: number) => void;
  onUpdateImageProps: (nodeId: string, imgId: string, patch: Partial<NodeImage>) => void;
  onRemoveImage: (nodeId: string, imgId: string) => void;
  onDropFilesOnNode: (nodeId: string, files: FileList | File[]) => void;
  onPasteImageInEditor: (nodeId: string, file: File) => Promise<void>;
  onOpenDrawer: (nodeId: string) => void;
  onSizeChange: (nodeId: string, width: number, height: number) => void;
  onAnnounce: (msg: string) => void;
  onDragNodeStart?: (nodeId: string, e: ReactPointerEvent<HTMLElement>) => void;
  onCancelDrag?: () => void;
}

function isInsideUnclosedBlock(text: string, cursorPos: number): boolean {
  const before = text.slice(0, cursorPos);
  const fences = (before.match(/^\s*```/gm) || []).length;
  if (fences % 2 === 1) return true;
  const doubleDollars = (before.match(/\$\$/g) || []).length;
  if (doubleDollars % 2 === 1) return true;
  return false;
}

const DEFAULT_PLACEHOLDER_TEXTS = new Set(["New Idea", "New Sibling", "Floating Topic"]);

interface NodeImageTileProps {
  img: NodeImage;
  nodeId: string;
  isSelected: boolean;
  isEditing: boolean;
  onOpenImageLightbox: (img: NodeImage) => void;
  onResizeImage: (nodeId: string, imgId: string, width: number) => void;
  onUpdateImageProps: (nodeId: string, imgId: string, patch: Partial<NodeImage>) => void;
  onRemoveImage: (nodeId: string, imgId: string) => void;
  onStartImageResize: (e: ReactPointerEvent<HTMLElement>, img: NodeImage) => void;
}

function NodeImageTile({
  img,
  nodeId,
  isSelected,
  isEditing,
  onOpenImageLightbox,
  onResizeImage,
  onUpdateImageProps,
  onRemoveImage,
  onStartImageResize,
}: NodeImageTileProps) {
  const { t } = useI18n();
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [img.url]);

  const alignStyle =
    img.align === "center"
      ? { alignSelf: "center" as const }
      : img.align === "right"
      ? { alignSelf: "flex-end" as const }
      : { alignSelf: "flex-start" as const };

  return (
    <figure
      className={`mf-node-img-wrap ${loaded ? "" : "is-loading mf-img-skeleton"}`.trim()}
      aria-busy={!loaded}
      style={{
        width: `${img.width || 180}px`,
        margin: 0,
        ...alignStyle,
      }}
    >
      <img
        ref={imgRef}
        src={img.url}
        alt={img.caption || img.name}
        draggable={false}
        style={{
          objectFit: img.fit || "contain",
          height: img.height ? `${img.height}px` : "auto",
          width: "100%",
        }}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        onClick={(e) => {
          e.stopPropagation();
          onOpenImageLightbox(img);
        }}
      />
      {!loaded && (
        <div className="mf-node-img-loading" role="status" aria-label={t("nodeCard.loadingImageAria")}>
          <LoadingSpinner size={22} />
        </div>
      )}
      {isSelected && !isEditing && (
        <div className="mf-img-actions" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            title={t("nodeCard.viewFullPhoto")}
            aria-label={t("nodeCard.previewPhotoAria")}
            onClick={(e) => {
              e.stopPropagation();
              onOpenImageLightbox(img);
            }}
          >
            <Eye size={11} aria-hidden="true" />
          </button>
          <button
            type="button"
            title={t("nodeCard.smallPhoto")}
            onClick={(e) => {
              e.stopPropagation();
              onResizeImage(nodeId, img.id, 120);
            }}
          >
            S
          </button>
          <button
            type="button"
            title={t("nodeCard.mediumPhoto")}
            onClick={(e) => {
              e.stopPropagation();
              onResizeImage(nodeId, img.id, 210);
            }}
          >
            M
          </button>
          <button
            type="button"
            title={t("nodeCard.largePhoto")}
            onClick={(e) => {
              e.stopPropagation();
              onResizeImage(nodeId, img.id, 320);
            }}
          >
            L
          </button>
          <button
            type="button"
            title={t("nodeCard.flipTopBottom")}
            onClick={(e) => {
              e.stopPropagation();
              onUpdateImageProps(nodeId, img.id, {
                position: img.position === "bottom" ? "top" : "bottom",
              });
            }}
          >
            {img.position === "bottom" ? "↑" : "↓"}
          </button>
          <button
            type="button"
            title={t("nodeCard.removePhoto")}
            aria-label={t("nodeCard.removePhoto")}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveImage(nodeId, img.id);
            }}
          >
            <Trash2 size={11} aria-hidden="true" />
          </button>
        </div>
      )}
      {loaded && (
        <span
          className="mf-img-resize-handle"
          title={t("nodeCard.resizePhoto")}
          onPointerDown={(e) => onStartImageResize(e, img)}
        >
          ↔
        </span>
      )}
      {img.caption && <figcaption className="mf-img-caption">{img.caption}</figcaption>}
    </figure>
  );
}

export const MindMapNodeCard = memo(function MindMapNodeCard({
  node,
  layout,
  colorMode = "colorful",
  getZoomScale,
  isSelected,
  isSoleSelected = false,
  isEditing,
  isCrossLinkSource,
  isCrossLinkMode = false,
  isPrimaryRoot,
  isDragging = false,
  isSearchMatch = false,
  isActiveSearchMatch = false,
  uploadingImageCount = 0,
  dragOffset = null,
  onSelect,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  onUpdateNodeTextDirect,
  onToggleCollapse,
  onAddChildQuick,
  onAddSiblingQuick,
  onResizeNode,
  onOpenImageLightbox,
  onResizeImage,
  onUpdateImageProps,
  onRemoveImage,
  onDropFilesOnNode,
  onPasteImageInEditor,
  onOpenDrawer,
  onSizeChange,
  onAnnounce,
  onDragNodeStart,
  onCancelDrag,
}: MindMapNodeCardProps) {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement>(null);
  const editorWrapRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTouchTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const cancelLongPressRef = useRef<(() => void) | null>(null);
  const cancelClickEditRef = useRef<(() => void) | null>(null);
  const [draft, setDraft] = useState(node.text);
  const [isDropTarget, setIsDropTarget] = useState(false);

  useEffect(() => {
    return () => {
      cancelLongPressRef.current?.();
      cancelClickEditRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (isEditing) {
      cancelLongPressRef.current?.();
      cancelClickEditRef.current?.();
      setDraft(node.text);
      requestAnimationFrame(() => {
        const ta = textareaRef.current;
        if (ta) {
          ta.focus({ preventScroll: true });
          if (DEFAULT_PLACEHOLDER_TEXTS.has(node.text.trim())) {
            ta.select();
          } else {
            const len = ta.value.length;
            ta.setSelectionRange(len, len);
          }
          ta.style.height = "auto";
          ta.style.height = `${Math.max(60, ta.scrollHeight)}px`;
        }
      });
    }
  }, [isEditing, node.text]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const box = entry.borderBoxSize?.[0];
        const w = box ? Math.ceil(box.inlineSize) : Math.ceil(el.offsetWidth);
        const h = box ? Math.ceil(box.blockSize) : Math.ceil(el.offsetHeight);
        if (w > 10 && h > 10) {
          onSizeChange(node.id, w, h);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [node.id, onSizeChange]);

  const renderedHtml = useMemo(() => renderRichNodeContent(node.text), [node.text]);
  const livePreviewHtml = useMemo(
    () => (isEditing && hasRichSyntax(draft) ? renderRichNodeContent(draft) : ""),
    [isEditing, draft]
  );

  const isRoot = layout.depth === 0;
  const shape = node.style?.shape || "rounded";
  const fontSize = node.style?.fontSize ?? (isRoot ? 16 : 14);
  const textAlign = node.style?.align || (isRoot ? "center" : "left");

  const useCustomColors = colorMode === "custom";
  const tx = layout.x + (dragOffset?.dx ?? 0);
  const ty = layout.y + (dragOffset?.dy ?? 0);
  const customStyle: React.CSSProperties = {
    transform: `translate(${tx}px, ${ty}px)`,
    fontSize: `${fontSize}px`,
    textAlign,
    "--node-border": useCustomColors
      ? node.style?.borderColor || node.style?.edgeColor || layout.branchColor
      : layout.branchColor,
  } as React.CSSProperties;

  if (node.style?.width) {
    customStyle.width = `${node.style.width}px`;
    customStyle.maxWidth = "none";
  }
  if (node.style?.minHeight) {
    customStyle.minHeight = `${node.style.minHeight}px`;
  }

  const hasCustomFill = Boolean(
    useCustomColors && node.style?.color && node.style.color !== "none"
  );
  const hasExplicitNoFill = Boolean(useCustomColors && node.style?.color === "none");

  if (isRoot && !hasCustomFill && !hasExplicitNoFill) {
    customStyle.background = layout.branchColor;
    customStyle.color =
      (useCustomColors ? node.style?.textColor : undefined) ||
      getContrastTextColor(layout.branchColor);
  } else if (hasCustomFill && node.style?.color) {
    customStyle.background = node.style.color;
    customStyle.color = node.style.textColor || getContrastTextColor(node.style.color);
  } else if (useCustomColors && node.style?.textColor) {
    customStyle.color = node.style.textColor;
  }

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();

    if (e.key === "Escape") {
      e.preventDefault();
      onCancelEdit();
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      onCommitEdit(node.id, draft);
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      const ta = e.currentTarget;
      if (isInsideUnclosedBlock(draft, ta.selectionStart)) {
        return;
      }
      e.preventDefault();
      onCommitEdit(node.id, draft);
    }
  };

  const handleEditorBlur = (e: FocusEvent<HTMLTextAreaElement>) => {
    const related = e.relatedTarget as Node | null;
    if (related && editorWrapRef.current?.contains(related)) {
      return;
    }
    onCommitEdit(node.id, draft);
  };

  const handleEditorPaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData.items || []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        await onPasteImageInEditor(node.id, file);
        return;
      }
    }

    const { text: extracted, hasRichHtmlMath } = extractMarkdownFromClipboard(e.clipboardData);
    if (hasRichHtmlMath && extracted) {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const updated = draft.slice(0, start) + extracted + draft.slice(end);
      setDraft(updated);
      onAnnounce(t("toast.extractedLatexPaste"));
    }
  };

  const insertSnippet = (kind: "math" | "block" | "code" | "task" | "table" | "callout") => {
    const ta = textareaRef.current;
    const templates: Record<typeof kind, string> = {
      math: "$x^2$",
      block: "$$\n\\int_a^b f(x)\\,dx\n$$",
      code: "```python\nprint('hello')\n```",
      task: "- [ ] Task item",
      table: "| Col A | Col B |\n| --- | --- |\n| 1 | 2 |",
      callout: "> [!NOTE]\n> Key insight here",
    };

    if (!ta) {
      setDraft((d) => `${d}${d ? "\n" : ""}${templates[kind]}`);
      return;
    }

    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = draft.slice(start, end);
    const fullSelected = start === 0 && end === draft.length && draft.length > 0;

    let nextVal = draft;
    let selStart = start;
    let selEnd = start;

    if (selected && !fullSelected && (kind === "math" || kind === "block" || kind === "code")) {
      const wrapped =
        kind === "math"
          ? `$${selected}$`
          : kind === "block"
          ? `\n$$\n${selected}\n$$\n`
          : `\n\`\`\`\n${selected}\n\`\`\`\n`;
      nextVal = draft.slice(0, start) + wrapped + draft.slice(end);
      selStart = start + wrapped.length;
      selEnd = selStart;
    } else if (fullSelected && kind !== "math") {
      // Never wipe out a whole node when clicking block helpers while all text is selected
      const sep = draft.endsWith("\n") ? "" : "\n";
      const suffix = `${sep}${templates[kind]}`;
      nextVal = draft + suffix;
      selStart = draft.length + sep.length;
      selEnd = nextVal.length;
    } else {
      const prefix =
        kind !== "math" && start > 0 && draft[start - 1] !== "\n" ? "\n" : "";
      const ins = `${prefix}${templates[kind]}`;
      nextVal = draft.slice(0, start) + ins + draft.slice(end);
      if (kind === "math") {
        selStart = start + prefix.length + 1;
        selEnd = selStart + 3; // highlights "x^2" for instant typing
      } else {
        selStart = start + ins.length;
        selEnd = selStart;
      }
    }

    setDraft(nextVal);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(selStart, selEnd);
      ta.style.height = "auto";
      ta.style.height = `${Math.max(60, ta.scrollHeight)}px`;
    });
  };

  const handleRenderedClick = async (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    const copyBtn = target.closest(".mf-copy-code-btn") as HTMLElement | null;
    if (copyBtn) {
      e.stopPropagation();
      const b64 = copyBtn.getAttribute("data-code-b64") || "";
      const code = decodeUtf8Base64(b64);
      try {
        await navigator.clipboard.writeText(code);
        copyBtn.textContent = t("nodeCard.copied");
        setTimeout(() => {
          copyBtn.textContent = t("nodeCard.copy");
        }, 1200);
        onAnnounce(t("toast.codeCopied"));
      } catch {
        onAnnounce(t("toast.copyFailedClipboard"));
      }
      return;
    }

    if (target instanceof HTMLInputElement && target.classList.contains("mf-task-checkbox")) {
      e.stopPropagation();
      const lineStr = target.getAttribute("data-checkbox-line");
      const lineIdx = lineStr ? Number(lineStr) : -1;
      if (lineIdx >= 0) {
        onUpdateNodeTextDirect(node.id, toggleCheckboxLine(node.text, lineIdx));
      }
      return;
    }

    if (target.closest("a")) {
      e.stopPropagation();
    }
  };

  const startImageResize = (e: ReactPointerEvent<HTMLElement>, img: NodeImage) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startW = img.width || 180;
    try {
      handleEl.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported capture errors
    }

    const onMove = (moveEv: PointerEvent) => {
      if (moveEv.pointerId !== pointerId) return;
      const scale = Math.max(0.2, getZoomScale());
      const delta = (moveEv.clientX - startX) / scale;
      const nextW = Math.max(64, Math.min(700, Math.round(startW + delta)));
      onResizeImage(node.id, img.id, nextW);
    };
    const cleanup = (ev?: Event) => {
      if (ev && "pointerId" in ev && (ev as PointerEvent).pointerId !== pointerId) return;
      try {
        if (handleEl.hasPointerCapture(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      handleEl.removeEventListener("lostpointercapture", cleanup);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
    handleEl.addEventListener("lostpointercapture", cleanup);
  };

  const startNodeResize = (e: ReactPointerEvent<HTMLElement>, side: NodeResizeSide) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    const handleEl = e.currentTarget;
    const pointerId = e.pointerId;
    const el = cardRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = el ? el.offsetWidth : layout.width;
    const startH = el ? el.offsetHeight : layout.height;
    try {
      handleEl.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported capture errors
    }

    const onMove = (moveEv: PointerEvent) => {
      if (moveEv.pointerId !== pointerId) return;
      const patch = computeResizedNodeDimensions({
        side,
        startWidth: startW,
        startHeight: startH,
        deltaX: moveEv.clientX - startX,
        deltaY: moveEv.clientY - startY,
        zoomScale: getZoomScale(),
      });
      onResizeNode(node.id, patch);
    };
    const cleanup = (ev?: Event) => {
      if (ev && "pointerId" in ev && (ev as PointerEvent).pointerId !== pointerId) return;
      try {
        if (handleEl.hasPointerCapture(pointerId)) {
          handleEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      handleEl.removeEventListener("lostpointercapture", cleanup);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
    handleEl.addEventListener("lostpointercapture", cleanup);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDropTarget(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnNode(node.id, e.dataTransfer.files);
    }
  };

  const foldSideClass =
    layout.side === "left" ? "side-left" : layout.side === "down" ? "side-down" : "side-right";

  const topImages = (node.images || []).filter((img) => img.position !== "bottom");
  const bottomImages = (node.images || []).filter((img) => img.position === "bottom");

  const renderImageGallery = (list: NodeImage[], showUploading = false) => {
    const pending = showUploading ? uploadingImageCount : 0;
    if (list.length === 0 && pending === 0) return null;
    return (
      <div className="mf-node-images">
        {list.map((img) => (
          <NodeImageTile
            key={img.id}
            img={img}
            nodeId={node.id}
            isSelected={isSelected}
            isEditing={isEditing}
            onOpenImageLightbox={onOpenImageLightbox}
            onResizeImage={onResizeImage}
            onUpdateImageProps={onUpdateImageProps}
            onRemoveImage={onRemoveImage}
            onStartImageResize={startImageResize}
          />
        ))}
        {pending > 0 && (
          <div className="mf-node-img-uploading mf-img-skeleton" role="status" aria-live="polite" aria-busy="true">
            <LoadingSpinner size={20} />
            <span>{t("nodeCard.uploadingImages", { count: pending })}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      ref={cardRef}
      data-node-id={node.id}
      className={[
        "mf-node",
        `shape-${shape}`,
        isRoot ? "is-root" : "",
        isRoot && isPrimaryRoot === false ? "is-floating-root" : "",
        isSelected ? "is-selected" : "",
        isEditing ? "is-editing" : "",
        isDragging ? "is-dragging" : "",
        isDropTarget ? "is-drop-target" : "",
        isCrossLinkSource ? "is-crosslink-source" : "",
        isSearchMatch ? "is-search-match" : "",
        isActiveSearchMatch ? "is-search-active" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={customStyle}
      onContextMenu={(e) => {
        if (!isEditing) {
          e.preventDefault();
        }
      }}
      onPointerDown={(e) => {
        if (isEditing) {
          e.stopPropagation();
          return;
        }
        if (!e.isPrimary) return;
        e.stopPropagation();
        if (e.button !== 0) return;

        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        const wasSoleSelected = Boolean(isSoleSelected);
        onSelect(node.id, additive);
        const targetEl = e.target as HTMLElement | null;
        const hitControl = Boolean(
          targetEl?.closest("button, input, a, .mf-img-resize-handle, .mf-node-resize-handle")
        );
        if (hitControl) return;
        const hitImage = Boolean(targetEl?.closest("img"));

        if (isTouchOrPenPointer(e.pointerType)) {
          cancelLongPressRef.current?.();
          const pointerId = e.pointerId;
          const startPos = { x: e.clientX, y: e.clientY };
          let moved = false;
          let longPressTriggered = false;

          const cleanupTouch = () => {
            if (cancelLongPressRef.current === cancelTouch) {
              cancelLongPressRef.current = null;
            }
            window.clearTimeout(timerId);
            window.removeEventListener("pointerdown", onSecondPointer, true);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
          };

          const cancelTouch = () => {
            cleanupTouch();
          };
          cancelLongPressRef.current = cancelTouch;

          const timerId = window.setTimeout(() => {
            if (moved) return;
            longPressTriggered = true;
            cleanupTouch();
            onCancelDrag?.();
            onSelect(node.id, false);
            navigator.vibrate?.(12);
            onAnnounce(t("toast.nodeSelected"));
          }, LONG_PRESS_DURATION_MS);

          const onSecondPointer = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) {
              moved = true;
              cleanupTouch();
            }
          };

          const onMove = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            if (hasExceededSlop(startPos, { x: ev.clientX, y: ev.clientY }, LONG_PRESS_MOVE_SLOP_PX)) {
              moved = true;
              cleanupTouch();
            }
          };

          const onUp = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            cleanupTouch();
            if (
              shouldEnterEditOnSelectedClick({
                wasSoleSelected,
                isEditing,
                isCrossLinkMode: Boolean(isCrossLinkMode),
                hasModifierKey: additive,
                hitInteractiveControl: hitControl || hitImage,
                moved,
                cancelled: false,
                longPressTriggered,
              })
            ) {
              lastTouchTapRef.current = null;
              onStartEdit(node.id);
            } else if (!moved && !longPressTriggered && !hitImage) {
              const now = Date.now();
              const prevTap = lastTouchTapRef.current;
              if (
                prevTap &&
                now - prevTap.time < 320 &&
                !hasExceededSlop(prevTap, startPos, 18)
              ) {
                lastTouchTapRef.current = null;
                onStartEdit(node.id);
              } else {
                lastTouchTapRef.current = { time: now, x: startPos.x, y: startPos.y };
              }
            } else {
              lastTouchTapRef.current = null;
            }
          };

          const onCancel = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            lastTouchTapRef.current = null;
            cleanupTouch();
          };

          window.addEventListener("pointerdown", onSecondPointer, true);
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
        } else if (wasSoleSelected && !isCrossLinkMode && !additive && !hitImage) {
          cancelClickEditRef.current?.();
          const pointerId = e.pointerId;
          const startPos = { x: e.clientX, y: e.clientY };
          const slopPx = isRoot ? 4 : LONG_PRESS_MOVE_SLOP_PX;
          let moved = false;
          let cancelled = false;

          const cleanupMouseEdit = () => {
            if (cancelClickEditRef.current === cancelMouseEdit) {
              cancelClickEditRef.current = null;
            }
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            window.removeEventListener("blur", onCancel);
            window.removeEventListener("keydown", onKeyDown, true);
          };

          const cancelMouseEdit = () => {
            cancelled = true;
            cleanupMouseEdit();
          };
          cancelClickEditRef.current = cancelMouseEdit;

          const onKeyDown = (kev: globalThis.KeyboardEvent) => {
            if (kev.key === "Escape") {
              cancelled = true;
              cleanupMouseEdit();
            }
          };

          const onMove = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            if (hasExceededSlop(startPos, { x: ev.clientX, y: ev.clientY }, slopPx)) {
              moved = true;
              cleanupMouseEdit();
            }
          };

          const onUp = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            cleanupMouseEdit();
            if (
              shouldEnterEditOnSelectedClick({
                wasSoleSelected,
                isEditing,
                isCrossLinkMode: Boolean(isCrossLinkMode),
                hasModifierKey: additive,
                hitInteractiveControl: hitControl || hitImage,
                moved,
                cancelled,
                longPressTriggered: false,
              })
            ) {
              onStartEdit(node.id);
            }
          };

          const onCancel = (ev?: Event) => {
            if (ev && "pointerId" in ev && (ev as PointerEvent).pointerId !== pointerId) return;
            cancelMouseEdit();
          };

          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
          window.addEventListener("blur", onCancel);
          window.addEventListener("keydown", onKeyDown, true);
        }

        if (shouldStartNodeDrag({ additive, hitControl, hitImage }) && onDragNodeStart) {
          onDragNodeStart(node.id, e);
        }
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        const targetEl = e.target as HTMLElement | null;
        if (
          targetEl?.closest(
            "button, input, a, img, .mf-img-resize-handle, .mf-node-resize-handle"
          )
        ) {
          return;
        }
        onStartEdit(node.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDropTarget(true);
      }}
      onDragLeave={() => setIsDropTarget(false)}
      onDrop={handleDrop}
    >
      {node.stickers && node.stickers.length > 0 && (
        <div className="mf-node-stickers" aria-label={t("nodeCard.stickersAria")}>
          {node.stickers.map((st, idx) => (
            <span key={`${st}-${idx}`}>{st}</span>
          ))}
        </div>
      )}

      {renderImageGallery(topImages, true)}

      {isEditing ? (
        <div
          ref={editorWrapRef}
          className="mf-inline-editor-wrap"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mf-editor-quickbar">
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.snippetMathTitle")}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet("math")}
            >
              {t("nodeCard.snippetMath")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.snippetBlockTitle")}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet("block")}
            >
              {t("nodeCard.snippetBlock")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.snippetCodeTitle")}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet("code")}
            >
              {t("nodeCard.snippetCode")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.snippetTaskTitle")}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet("task")}
            >
              {t("nodeCard.snippetTask")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.snippetTableTitle")}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet("table")}
            >
              {t("nodeCard.snippetTable")}
            </button>
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.snippetCalloutTitle")}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet("callout")}
            >
              {t("nodeCard.snippetCallout")}
            </button>
          </div>

          <textarea
            ref={textareaRef}
            className="mf-inline-textarea"
            placeholder={t("nodeCard.editorPlaceholder")}
            value={draft}
            aria-label={t("nodeCard.editorAria")}
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.max(60, e.target.scrollHeight)}px`;
            }}
            onKeyDown={handleEditorKeyDown}
            onPaste={handleEditorPaste}
            onBlur={handleEditorBlur}
          />

          {livePreviewHtml && (
            <div className="mf-live-preview">
              <div className="mf-live-preview-label">{t("nodeCard.livePreview")}</div>
              <div
                className="mf-node-content"
                dangerouslySetInnerHTML={{ __html: livePreviewHtml }}
              />
            </div>
          )}

          <div className="mf-editor-hint">
            {t("nodeCard.editorHint")}
          </div>
        </div>
      ) : (
        <div
          className="mf-node-content"
          onClick={handleRenderedClick}
          dangerouslySetInnerHTML={{ __html: renderedHtml || "<span>&nbsp;</span>" }}
        />
      )}

      {renderImageGallery(bottomImages)}

      {((node.notes && node.notes.trim().length > 0) ||
        (node.attachments && node.attachments.length > 0)) && (
        <div className="mf-node-meta-row">
          {node.notes && node.notes.trim() && (
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.openNotesTitle")}
              onClick={(e) => {
                e.stopPropagation();
                onOpenDrawer(node.id);
              }}
            >
              <StickyNote size={11} aria-hidden="true" /> {t("search.notesLabel")}
            </button>
          )}
          {node.attachments && node.attachments.length > 0 && (
            <button
              type="button"
              className="mf-chip-btn"
              title={t("nodeCard.openAttachmentsTitle")}
              onClick={(e) => {
                e.stopPropagation();
                onOpenDrawer(node.id);
              }}
            >
              <Paperclip size={11} aria-hidden="true" /> {node.attachments.length}
            </button>
          )}
        </div>
      )}

      {node.childrenIds.length > 0 && (
        <button
          type="button"
          className={`mf-fold-badge ${foldSideClass}`}
          title={node.collapsed ? t("nodeCard.unfoldSubtree") : t("nodeCard.foldSubtree")}
          aria-label={
            node.collapsed
              ? t("nodeCard.expandHiddenChildren", { count: node.childrenIds.length })
              : t("nodeCard.collapseSubtree")
          }
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(node.id);
          }}
        >
          {node.collapsed ? `+${node.childrenIds.length}` : "−"}
        </button>
      )}

      {/* Quick add-child handle & MindMeister-style node resize handles when selected */}
      {isSelected && !isEditing && (
        <>
          <button
            type="button"
            className={`mf-quick-add-btn ${layout.side === "left" ? "side-left" : "side-right"}`}
            title={t("nodeCard.addChildTitle")}
            aria-label={t("nodeCard.addChildAria")}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onAddChildQuick(node.id);
            }}
          >
            <Plus size={12} aria-hidden="true" />
          </button>

          {!isRoot && (
            <button
              type="button"
              className="mf-quick-add-btn mf-quick-add-sibling-btn"
              title={t("nodeCard.addSiblingTitle")}
              aria-label={t("nodeCard.addSiblingAria")}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onAddSiblingQuick(node.id);
              }}
            >
              <Plus size={12} aria-hidden="true" />
            </button>
          )}

          <span
            className="mf-node-resize-handle mf-node-resize-n"
            title={t("nodeCard.resizeHeightTitle")}
            onPointerDown={(e) => startNodeResize(e, "n")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-s"
            title={t("nodeCard.resizeHeightTitle")}
            onPointerDown={(e) => startNodeResize(e, "s")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-e"
            title={t("nodeCard.resizeWidthTitle")}
            onPointerDown={(e) => startNodeResize(e, "e")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-w"
            title={t("nodeCard.resizeWidthTitle")}
            onPointerDown={(e) => startNodeResize(e, "w")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-nw"
            title={t("nodeCard.resizeBothTitle")}
            onPointerDown={(e) => startNodeResize(e, "nw")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-ne"
            title={t("nodeCard.resizeBothTitle")}
            onPointerDown={(e) => startNodeResize(e, "ne")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-sw"
            title={t("nodeCard.resizeBothTitle")}
            onPointerDown={(e) => startNodeResize(e, "sw")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
          <span
            className="mf-node-resize-handle mf-node-resize-se"
            title={t("nodeCard.resizeBothTitle")}
            onPointerDown={(e) => startNodeResize(e, "se")}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResizeNode(node.id, "auto");
            }}
          />
        </>
      )}
    </div>
  );
});
