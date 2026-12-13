import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Analytics } from "@vercel/analytics/react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Maximize2,
  Mic,
  Minimize2,
  PlusSquare,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import lazyBear404Url from "./assets/lazy-bear-404.webp";
import lazyBearEmptyUrl from "./assets/lazy-bear-empty.webp";
import { AdminDashboardModal } from "./components/AdminDashboardModal";
import { AuthModal } from "./components/AuthModal";
import { DonateModal } from "./components/DonateModal";
import { FloatingCrossLinkToolbar } from "./components/FloatingCrossLinkToolbar";
import { FloatingNodeToolbar } from "./components/FloatingNodeToolbar";
import { PrivacyModal, TermsModal } from "./components/LegalModals";
import { LlmAssistantDrawer } from "./components/LlmAssistantDrawer";
import { LoadingSpinner } from "./components/LoadingSpinner";
import {
  GuestOnboardingCoach,
  ImageLightboxModal,
  ImagePickerModal,
  ShortcutsModal,
  SubtreePasteModal,
} from "./components/Modals";
import { MindMapNodeCard } from "./components/MindMapNodeCard";
import { NodeSideDrawer } from "./components/NodeSideDrawer";
import { SearchResultsPanel } from "./components/SearchResultsPanel";
import { TopToolbar } from "./components/TopToolbar";
import { useAccount } from "./hooks/useAccount";
import { useColorScheme } from "./hooks/useColorScheme";
import { useI18n } from "./i18n/I18nContext";
import { useMindMupShortcuts } from "./hooks/useMindMupShortcuts";
import { useVisualViewport } from "./hooks/useVisualViewport";
import type {
  CanvasTool,
  CrossLink,
  CrossLinkHeadType,
  LayoutNodeInfo,
  MapSummary,
  MindMapDocument,
  MindMapNode,
  NodeAttachment,
  NodeImage,
  NodeShape,
  SaveState,
} from "./types/mindmap";
import {
  exportMapAsFreeMind,
  exportMapAsJson,
  exportMapAsMarkdown,
  exportMapAsMindMup,
  exportMapAsPng,
  exportMapAsSvg,
  importMapFromFileContent,
} from "./utils/exporters";
import {
  buildConnectorPath,
  buildCrossLinkPath,
  clampCrossLinkLabel,
  clampViewport,
  computeFitViewport,
  computeMindMapLayout,
  DEFAULT_HORIZONTAL_GAP,
  getNodeEdgeMidpoint,
  wrapCrossLinkLabelLines,
  type SizeMap,
  type ViewportOverlayLock,
} from "./utils/layoutEngine";
import { getNodeShortLabel } from "./utils/llmMindMapAgent";
import { extractMarkdownFromClipboard } from "./utils/llmMathNormalizer";
import { parseMarkdownToSubtree } from "./utils/markdownToSubtree";
import {
  applyPinchAndPanTransform,
  computeDampedZoomFactor,
  computeNodeKeyboardPanOffset,
  getTwoPointerMetrics,
  hasExceededSlop,
  isTouchOrPenPointer,
  LONG_PRESS_DURATION_MS,
  LONG_PRESS_MOVE_SLOP_PX,
  MAX_ZOOM_SCALE,
  MIN_ZOOM_SCALE,
  MOBILE_SHEET_BREAKPOINT_PX,
  type PinchFrame,
  type Point2D,
} from "./utils/pointerGestures";
import {
  findSearchMatches,
  formatSearchIndexBadge,
  getPageForMatchIndex,
  getWrappedSearchIndex,
  SEARCH_PAGE_SIZE,
} from "./utils/searchUtils";
import {
  deleteMapDual,
  getLastOpenedMapId,
  listMapsDual,
  loadMapDual,
  markOnboardingBitSeen,
  ONBOARDING_BIT_TOUR_SEEN,
  readOnboardingState,
  saveMapDual,
  shouldShowGuestOnboarding,
  uploadFileDual,
} from "./utils/storage";
import { getContrastTextColor, NODE_COLOR_SWATCHES, STICKER_PRESETS, THEME_ORDER } from "./utils/themes";
import {
  addChildNode,
  addDetachedRootNode,
  addSiblingNode,
  adjustFontSize,
  applyCollapseState,
  cloneDocument,
  collapseToLevel,
  computeDragDropHint,
  createBlankMap,
  createInitialMap,
  deleteNodes,
  detachNodesToRoots,
  detachNodeToRoot,
  type DragDropHint,
  duplicateNodes,
  expandAllNodes,
  expandAncestors,
  getMaxDepth,
  getNodeMoveCapabilities,
  getSiblingIds,
  getSubtreeIds,
  getVisibleDragPreviewIds,
  insertParentNode,
  insertSubtreeBranches,
  makeId,
  moveNodeRelative,
  nodeHasContent,
  pasteSubtreeNodes,
  removeAllPhotosFromNodes,
  repositionNode,
  resetNodesColor,
  resizeNodesBatch,
  serializeClipboardSubtree,
  setBatchCollapse,
  setNodesAlign,
  setNodesColor,
  setNodesShape,
  tidyUpDocument,
  toggleAllTasksInNodes,
  toggleBatchFormatting,
  toggleCollapseNode,
  updateBatchPhotoProps,
  updateNodesStyle,
} from "./utils/treeOps";

interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

export function App() {
  const { t } = useI18n();
  const [doc, setDoc] = useState<MindMapDocument>(() => createInitialMap());
  const [maps, setMaps] = useState<MapSummary[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const syncStatusLabel =
    saveState === "saving"
      ? t("topbar.syncSaving")
      : saveState === "unsaved"
      ? t("topbar.syncUnsaved")
      : saveState === "error"
      ? t("topbar.syncFailed")
      : !lastSavedTime
      ? t("topbar.syncLoading")
      : t("topbar.syncSaved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveErrorDismissed, setSaveErrorDismissed] = useState(false);
  const [autoSaveIntervalSec, setAutoSaveIntervalSec] = useState<number>(45);
  const [past, setPast] = useState<MindMapDocument[]>([]);
  const [future, setFuture] = useState<MindMapDocument[]>([]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => [doc.rootIds[0]]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [measuredSizes, setMeasuredSizes] = useState<SizeMap>({});

  const [viewport, setViewport] = useState<ViewportTransform>({ x: 520, y: 320, scale: 1 });
  const [containerRect, setContainerRect] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800,
  });
  const [isPanning, setIsPanning] = useState(false);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [subtreeModalOpen, setSubtreeModalOpen] = useState(false);
  const [subtreePrefill, setSubtreePrefill] = useState("");
  const [lightboxImage, setLightboxImage] = useState<NodeImage | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [donateModalOpen, setDonateModalOpen] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerFocusSection, setDrawerFocusSection] = useState<"notes" | "attachments" | null>(null);
  const [drawerFocusNonce, setDrawerFocusNonce] = useState(0);
  const [llmChatOpen, setLlmChatOpen] = useState(false);
  const [stylePopoverOpen, setStylePopoverOpen] = useState(false);
  const [stickerPopoverOpen, setStickerPopoverOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const [searchPage, setSearchPage] = useState(1);
  const [isSmoothPanning, setIsSmoothPanning] = useState(false);
  const [isTidying, setIsTidying] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [uploadingImageCounts, setUploadingImageCounts] = useState<Record<string, number>>({});
  const [crossLinkSourceId, setCrossLinkSourceId] = useState<string | null>(null);
  const [crossLinkPointer, setCrossLinkPointer] = useState<{ x: number; y: number } | null>(null);
  const [selectedCrossLinkId, setSelectedCrossLinkId] = useState<string | null>(null);
  const [autoEditCrossLinkId, setAutoEditCrossLinkId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{ nodeId: string; dx: number; dy: number } | null>(null);
  const [dragDropHint, setDragDropHint] = useState<DragDropHint | null>(null);
  const [draggingRootId, setDraggingRootId] = useState<string | null>(null);
  const [isMovingNode, setIsMovingNode] = useState(false);
  const [missingNotice, setMissingNotice] = useState<{
    title: string;
    detail: string;
    isRoute404?: boolean;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    const path = window.location.pathname || "/";
    if (path !== "/" && path !== "/index.html") {
      return {
        title: t("canvas.notFound404Title"),
        detail: t("canvas.notFound404Detail", { path }),
        isRoute404: true,
      };
    }
    return null;
  });

  const [liveStatus, setLiveStatus] = useState("");
  const [toast, setToast] = useState<{ msg: string; actionLabel?: string; onAction?: () => void } | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasWorldRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const internalClipboardRef = useRef<{ nodes: MindMapNode[]; plainFingerprint: string } | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const smoothPanTimerRef = useRef<number | null>(null);
  const tidyTimerRef = useRef<number | null>(null);
  const pendingCenterNodeRef = useRef<string | null>(null);
  const lastSearchSyncKeyRef = useRef<string>("");
  const initializedRef = useRef(false);
  const onboardingAutoCheckedRef = useRef(false);
  const initialFitPendingRef = useRef(true);
  const initialFitTimerRef = useRef<number | null>(null);
  const docRef = useRef<MindMapDocument>(doc);
  docRef.current = doc;
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const pendingNewNodeRef = useRef<{
    nodeId: string;
    prevDoc: MindMapDocument;
    prevSelectedIds: string[];
  } | null>(null);
  const dirtyRef = useRef(false);
  const saveSeqRef = useRef(0);

  const { isDark, toggleDarkLight } = useColorScheme();
  const visualViewport = useVisualViewport();
  const {
    account,
    loading: accountLoading,
    signingOut: accountSigningOut,
    authVersion,
    refreshAccount,
    signInDevUser,
    signOut,
  } = useAccount();

  const isAppLoading = accountLoading || workspaceLoading;

  const announce = useCallback((msg: string, actionLabel?: string, onAction?: () => void) => {
    setLiveStatus(msg);
    setToast({ msg, actionLabel, onAction });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), actionLabel ? 5500 : 2400);
  }, []);

  const dismissOnboarding = useCallback(() => {
    markOnboardingBitSeen(ONBOARDING_BIT_TOUR_SEEN);
    setOnboardingOpen(false);
  }, []);

  const replayOnboarding = useCallback(() => {
    setOnboardingOpen(true);
    announce(t("toast.replayingTour"));
  }, [announce, t]);

  useEffect(() => {
    if (isAppLoading || missingNotice) return;
    if (account.authenticated) return;
    if (onboardingAutoCheckedRef.current) return;
    onboardingAutoCheckedRef.current = true;
    const state = readOnboardingState();
    if (shouldShowGuestOnboarding(account.authenticated, state)) {
      setOnboardingOpen(true);
    }
  }, [isAppLoading, account.authenticated, missingNotice]);

  const hasSelection = useMemo(
    () => selectedIds.some((id) => Boolean(doc.nodes[id])),
    [selectedIds, doc.nodes]
  );

  const primarySelectedId = useMemo(() => {
    const valid = selectedIds.find((id) => doc.nodes[id]);
    return valid || doc.rootIds[0];
  }, [selectedIds, doc.nodes, doc.rootIds]);

  const layouts = useMemo(
    () =>
      computeMindMapLayout(doc, measuredSizes, isDark, {
        ignoreOverlapRootId: draggingRootId,
      }),
    [doc, measuredSizes, isDark, draggingRootId]
  );
  const layoutsRef = useRef(layouts);
  layoutsRef.current = layouts;
  const measuredSizesRef = useRef(measuredSizes);
  measuredSizesRef.current = measuredSizes;
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const viewportStateRef = useRef(viewport);
  viewportStateRef.current = viewport;
  const overlayLockRef = useRef<ViewportOverlayLock | null>(null);
  const containerRectRef = useRef(containerRect);
  containerRectRef.current = containerRect;

  const clampWithCurrentBounds = useCallback(
    (v: ViewportTransform, lockOverride?: ViewportOverlayLock | null): ViewportTransform => {
      const el = viewportRef.current;
      const w = containerRectRef.current.width || el?.clientWidth || 0;
      const h = containerRectRef.current.height || el?.clientHeight || 0;
      const lock = lockOverride !== undefined ? lockOverride : overlayLockRef.current;
      return clampViewport(v, layoutsRef.current, w, h, lock);
    },
    []
  );

  const handleActivePopoverLockChange = useCallback(
    (lock: ViewportOverlayLock | null) => {
      const prev = overlayLockRef.current;
      const same =
        prev === lock ||
        (prev !== null &&
          lock !== null &&
          prev.targetX === lock.targetX &&
          prev.targetY === lock.targetY &&
          prev.targetWidth === lock.targetWidth &&
          prev.targetHeight === lock.targetHeight &&
          prev.topClearance === lock.topClearance &&
          prev.bottomClearance === lock.bottomClearance &&
          prev.halfWidth === lock.halfWidth);
      if (same) return;
      overlayLockRef.current = lock;
      if (lock) {
        setViewport((v) => clampWithCurrentBounds(v, lock));
      }
    },
    [clampWithCurrentBounds]
  );

  const maxDepth = useMemo(() => getMaxDepth(doc), [doc]);
  const levelOptions = useMemo(
    () => Array.from({ length: Math.max(1, maxDepth) }, (_, i) => i + 1),
    [maxDepth]
  );

  const commitDoc = useCallback((nextDoc: MindMapDocument, recordHistory = true) => {
    setDoc((prev) => {
      if (nextDoc === prev) return prev;
      if (recordHistory) {
        setPast((p) => [...p.slice(-79), prev]);
        setFuture([]);
      }
      return nextDoc;
    });
  }, []);

  const collapseMapToLevel = useCallback(
    (level: number) => {
      commitDoc(collapseToLevel(doc, level), false);
      announce(t("toast.collapsedLevel", { level }));
    },
    [doc, commitDoc, announce, t]
  );

  const expandAll = useCallback(() => {
    commitDoc(expandAllNodes(doc), false);
    announce(t("toast.expandedAll"));
  }, [doc, commitDoc, announce, t]);

  const refreshMapList = useCallback(async (currentDoc: MindMapDocument) => {
    const { summaries } = await listMapsDual();
    const hasCurrent = summaries.some((s) => s.id === currentDoc.id);
    if (!hasCurrent) {
      summaries.unshift({
        id: currentDoc.id,
        title: currentDoc.title,
        updatedAt: currentDoc.updatedAt,
        nodeCount: Object.keys(currentDoc.nodes).length,
      });
    }
    setMaps(summaries);
  }, []);

  const performSave = useCallback(
    async (targetDoc: MindMapDocument, isManual = false) => {
      const seq = ++saveSeqRef.current;
      setSaveState("saving");

      const res = await saveMapDual(targetDoc);
      if (seq !== saveSeqRef.current) return res;

      if (res.ok) {
        dirtyRef.current = false;
        setSaveState("saved");
        setSaveError(null);
        setSaveErrorDismissed(false);
        const timeStr = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        setLastSavedTime(timeStr);
        void refreshMapList(targetDoc);
        if (isManual) announce(t("toast.mapSaved"));
      } else {
        setSaveState("error");
        const errMsg =
          res.error || t("toast.autoSaveFailedGeneric");
        setSaveError(errMsg);
        setSaveErrorDismissed(false);
        if (isManual) announce(errMsg);
      }
      return res;
    },
    [refreshMapList, announce, t]
  );

  // Load workspace for the current user scope (guest or signed-in) once auth state settles
  useEffect(() => {
    if (accountLoading) {
      setWorkspaceLoading(true);
      return;
    }
    let active = true;
    setWorkspaceLoading(true);
    initializedRef.current = false;
    dirtyRef.current = false;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    (async () => {
      try {
        const { summaries, backendOnline } = await listMapsDual();
        const lastId = getLastOpenedMapId();
        const targetId =
          (lastId && summaries.some((s) => s.id === lastId) ? lastId : summaries[0]?.id) || null;

        let loaded: MindMapDocument | null = null;
        if (targetId) {
          loaded = await loadMapDual(targetId);
        }

        const guestLocalOnly = !account.authenticated && account.firebaseConfigured;
        let initialSaveOk = guestLocalOnly ? true : backendOnline;
        let initialSaveErr: string | undefined = initialSaveOk
          ? undefined
          : t("toast.serverUnreachableCache");

        if (!loaded) {
          loaded = createInitialMap();
          const saveRes = await saveMapDual(loaded);
          initialSaveOk = saveRes.ok;
          initialSaveErr = saveRes.error;
        }

        if (!active) return;
        pendingNewNodeRef.current = null;
        setDoc(loaded);
        setPast([]);
        setFuture([]);
        setSelectedIds([loaded.rootIds[0]]);
        setSelectedCrossLinkId(null);
        setEditingId(null);
        await refreshMapList(loaded);

        if (initialSaveOk) {
          setSaveState("saved");
          setSaveError(null);
          setSaveErrorDismissed(false);
          const timeStr = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          setLastSavedTime(timeStr);
        } else {
          setSaveState("error");
          setSaveError(initialSaveErr || t("toast.serverUnreachableLocal"));
          setSaveErrorDismissed(false);
        }

        initializedRef.current = true;
        initialFitPendingRef.current = true;
        if (initialFitTimerRef.current) window.clearTimeout(initialFitTimerRef.current);
        initialFitTimerRef.current = window.setTimeout(() => {
          initialFitPendingRef.current = false;
        }, 350);

        requestAnimationFrame(() => {
          const el = viewportRef.current;
          if (!el) return;
          const fit = computeFitViewport(layoutsRef.current, el.clientWidth, el.clientHeight);
          if (fit) {
            setViewport(fit);
          }
        });
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    })();
    return () => {
      active = false;
      if (initialFitTimerRef.current) window.clearTimeout(initialFitTimerRef.current);
    };
  }, [accountLoading, authVersion, account.authenticated, account.firebaseConfigured, refreshMapList, t]);

  // Debounced dual persistence whenever doc updates
  useEffect(() => {
    if (!initializedRef.current) return;
    dirtyRef.current = true;
    setSaveState((prev) => (prev === "error" ? "error" : "unsaved"));

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void performSave(doc, false);
    }, 4500);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [doc, performSave]);

  // Regular interval auto-save (default 45s) + visibilitychange safeguard
  useEffect(() => {
    const intervalMs = Math.max(15, autoSaveIntervalSec) * 1000;
    const id = window.setInterval(() => {
      if (!initializedRef.current) return;
      void performSave(docRef.current, false);
    }, intervalMs);

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden" && initializedRef.current && dirtyRef.current) {
        void performSave(docRef.current, false);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [autoSaveIntervalSec, performSave]);

  const handleSizeChange = useCallback((nodeId: string, width: number, height: number) => {
    setMeasuredSizes((prev) => {
      const cur = prev[nodeId];
      if (cur && Math.abs(cur.width - width) < 2 && Math.abs(cur.height - height) < 2) {
        return prev;
      }
      return { ...prev, [nodeId]: { width, height } };
    });
  }, []);

  const recenterView = useCallback(() => {
    initialFitPendingRef.current = false;
    const el = viewportRef.current;
    if (!el) return;
    const rootLayout = layouts[doc.rootIds[0]];
    const cx = rootLayout ? rootLayout.x + rootLayout.width / 2 : 0;
    const cy = rootLayout ? rootLayout.y + rootLayout.height / 2 : 0;
    setViewport({
      x: el.clientWidth / 2 - cx,
      y: el.clientHeight / 2 - cy,
      scale: 1,
    });
  }, [layouts, doc.rootIds]);

  const zoomToFit = useCallback(() => {
    initialFitPendingRef.current = false;
    const el = viewportRef.current;
    if (!el) return;
    const fit = computeFitViewport(layouts, el.clientWidth, el.clientHeight);
    if (fit) {
      setViewport(fit);
    }
  }, [layouts]);

  useEffect(() => {
    if (!initializedRef.current || !initialFitPendingRef.current) return;
    const el = viewportRef.current;
    if (!el) return;
    const fit = computeFitViewport(layouts, el.clientWidth, el.clientHeight);
    if (fit) {
      setViewport(fit);
    }
  }, [layouts]);

  useEffect(() => {
    return () => {
      if (smoothPanTimerRef.current) window.clearTimeout(smoothPanTimerRef.current);
      if (tidyTimerRef.current) window.clearTimeout(tidyTimerRef.current);
    };
  }, []);

  const cancelCanvasTransitions = useCallback(() => {
    if (smoothPanTimerRef.current) {
      window.clearTimeout(smoothPanTimerRef.current);
      smoothPanTimerRef.current = null;
    }
    if (tidyTimerRef.current) {
      window.clearTimeout(tidyTimerRef.current);
      tidyTimerRef.current = null;
    }
    setIsSmoothPanning(false);
    setIsTidying(false);
  }, []);

  const centerOnNode = useCallback(
    (nodeId: string, rightOverlayWidth = 0, leftOverlayWidth = 0, smooth = false) => {
      const el = viewportRef.current;
      const info = layouts[nodeId];
      if (!el || !info) return;
      if (smooth) {
        if (smoothPanTimerRef.current) window.clearTimeout(smoothPanTimerRef.current);
        setIsSmoothPanning(true);
        smoothPanTimerRef.current = window.setTimeout(() => {
          setIsSmoothPanning(false);
          smoothPanTimerRef.current = null;
        }, 340);
      } else {
        setIsSmoothPanning(false);
      }
      const cx = info.x + info.width / 2;
      const cy = info.y + info.height / 2;
      const usableWidth = Math.max(220, el.clientWidth - rightOverlayWidth - leftOverlayWidth);
      setViewport((v) => ({
        ...v,
        x: leftOverlayWidth + usableWidth / 2 - cx * v.scale,
        y: el.clientHeight / 2 - cy * v.scale,
      }));
    },
    [layouts]
  );

  // Measure canvas container dimensions for floating contextual toolbar clamping
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextW = Math.round(entry.contentRect.width);
        const nextH = Math.round(entry.contentRect.height);
        containerRectRef.current = { width: nextW, height: nextH };
        setContainerRect({ width: nextW, height: nextH });
        if (initializedRef.current) {
          setViewport((v) =>
            clampViewport(v, layoutsRef.current, nextW, nextH, overlayLockRef.current)
          );
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel pan & cursor-centered zoom (Ctrl+Scroll / Shift+Scroll / Scroll)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    let rafId: number | null = null;
    let pendingZoomDelta = 0;
    let pendingPanX = 0;
    let pendingPanY = 0;
    let lastCursorX = 0;
    let lastCursorY = 0;

    const flushWheel = () => {
      rafId = null;
      const zoomDelta = pendingZoomDelta;
      const panX = pendingPanX;
      const panY = pendingPanY;
      const cx = lastCursorX;
      const cy = lastCursorY;
      pendingZoomDelta = 0;
      pendingPanX = 0;
      pendingPanY = 0;

      setViewport((v) => {
        let nextX = v.x - panX;
        let nextY = v.y - panY;
        let nextScale = v.scale;
        if (zoomDelta !== 0) {
          const factor = computeDampedZoomFactor(-zoomDelta);
          nextScale = Math.min(MAX_ZOOM_SCALE, Math.max(MIN_ZOOM_SCALE, v.scale * factor));
          const ratio = nextScale / v.scale;
          nextX = cx - (cx - nextX) * ratio;
          nextY = cy - (cy - nextY) * ratio;
        }
        return clampWithCurrentBounds({ x: nextX, y: nextY, scale: nextScale });
      });
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      initialFitPendingRef.current = false;
      setIsSmoothPanning(false);
      const rawX = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
      const rawY = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        lastCursorX = e.clientX - rect.left;
        lastCursorY = e.clientY - rect.top;
        pendingZoomDelta += Math.max(-60, Math.min(60, rawY));
      } else if (e.shiftKey) {
        pendingPanX += rawY || rawX;
      } else {
        pendingPanX += rawX;
        pendingPanY += rawY;
      }
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushWheel);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [clampWithCurrentBounds]);

  // Pan active inline node editor into view when mobile soft keyboard shrinks visualViewport
  useEffect(() => {
    if (!editingId || visualViewport.keyboardInset <= 0) return;
    const el = viewportRef.current;
    const info = layoutsRef.current[editingId];
    if (!el || !info) return;
    const rect = el.getBoundingClientRect();
    const vp = viewportStateRef.current;
    const screenTop = rect.top + vp.y + info.y * vp.scale;
    const screenBottom = rect.top + vp.y + (info.y + info.height) * vp.scale;
    const visibleTop = Math.max(rect.top, visualViewport.offsetTop);
    const visibleBottom = visualViewport.offsetTop + visualViewport.height;
    const deltaY = computeNodeKeyboardPanOffset(screenTop, screenBottom, visibleTop, visibleBottom, 16);
    if (deltaY !== 0) {
      setViewport((v) => ({ ...v, y: v.y + deltaY }));
    }
  }, [editingId, visualViewport.keyboardInset, visualViewport.height, visualViewport.offsetTop]);

  const attachFilesToNode = useCallback(
    async (nodeId: string, files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const imageCount = list.filter(
        (f) => f.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(f.name)
      ).length;
      if (imageCount > 0) {
        setUploadingImageCounts((prev) => ({
          ...prev,
          [nodeId]: (prev[nodeId] || 0) + imageCount,
        }));
      }

      const addedImages: NodeImage[] = [];
      const addedAttachments: NodeAttachment[] = [];

      try {
        for (const file of list) {
          const uploaded = await uploadFileDual(file);
          if (uploaded.mimeType.startsWith("image/")) {
            addedImages.push({
              id: makeId("img"),
              url: uploaded.url,
              name: uploaded.name,
              width: 210,
            });
          } else {
            addedAttachments.push({
              id: makeId("att"),
              url: uploaded.url,
              name: uploaded.name,
              mimeType: uploaded.mimeType,
              size: uploaded.size,
            });
          }
        }

        commitDoc(
          updateNodesStyle(docRef.current, [nodeId], (n) => {
            if (addedImages.length > 0) {
              n.images = [...(n.images || []), ...addedImages];
            }
            if (addedAttachments.length > 0) {
              n.attachments = [...(n.attachments || []), ...addedAttachments];
            }
          })
        );
        announce(t("toast.attachedFiles", { count: list.length }));
      } finally {
        if (imageCount > 0) {
          setUploadingImageCounts((prev) => {
            const nextCount = (prev[nodeId] || 0) - imageCount;
            if (nextCount <= 0) {
              const rest = { ...prev };
              delete rest[nodeId];
              return rest;
            }
            return { ...prev, [nodeId]: nextCount };
          });
        }
      }
    },
    [commitDoc, announce, t]
  );

  // Global canvas Paste handler (Ctrl/Cmd+V outside editor)
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      if (
        isAppLoading ||
        editingId ||
        shortcutsOpen ||
        imageModalOpen ||
        subtreeModalOpen ||
        authModalOpen ||
        donateModalOpen ||
        termsModalOpen ||
        privacyModalOpen ||
        adminModalOpen
      )
        return;
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName;
      if (
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeEl?.closest?.(".mf-llm-drawer")
      ) {
        return;
      }
      if (!e.clipboardData) return;
      if (!hasSelection) {
        announce(t("toast.selectNodeBeforePaste"));
        return;
      }

      // 1. Check pasted image files/screenshots
      const items = Array.from(e.clipboardData.items || []);
      const imgItem = items.find((it) => it.type.startsWith("image/"));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (file) {
          e.preventDefault();
          await attachFilesToNode(primarySelectedId, [file]);
          return;
        }
      }

      // 2. Check internal mind map node clipboard vs new external LLM text
      const { text: extracted, hasRichHtmlMath } = extractMarkdownFromClipboard(e.clipboardData);
      const internal = internalClipboardRef.current;
      if (internal && (!extracted || extracted === internal.plainFingerprint)) {
        e.preventDefault();
        const { doc: nextDoc, pastedRootIds } = pasteSubtreeNodes(
          doc,
          primarySelectedId,
          internal.nodes
        );
        commitDoc(nextDoc);
        if (pastedRootIds.length > 0) setSelectedIds(pastedRootIds);
        announce(t("toast.pastedNodes", { count: internal.nodes.length }));
        return;
      }

      // 3. External text / LLM Markdown pasted onto selected node
      if (extracted.trim()) {
        e.preventDefault();
        const current = doc.nodes[primarySelectedId];
        if (!current) return;
        const shouldReplace = current.text === "New Idea" || current.text === "New Sibling";
        const mergedText = shouldReplace ? extracted : `${current.text}\n\n${extracted}`;
        commitDoc(
          updateNodesStyle(doc, [primarySelectedId], (n) => {
            n.text = mergedText;
          })
        );
        const looksStructured = /(?:^#{1,6}\s|^\s*[-*+]\s+)/m.test(extracted);
        announce(
          hasRichHtmlMath ? t("toast.pastedMath") : t("toast.pastedText"),
          looksStructured ? t("modals.buildSubtreeBranches") : undefined,
          looksStructured
            ? () => {
                setSubtreePrefill(extracted);
                setSubtreeModalOpen(true);
              }
            : undefined
        );
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [
    isAppLoading,
    editingId,
    shortcutsOpen,
    imageModalOpen,
    subtreeModalOpen,
    authModalOpen,
    donateModalOpen,
    termsModalOpen,
    privacyModalOpen,
    adminModalOpen,
    doc,
    primarySelectedId,
    attachFilesToNode,
    commitDoc,
    announce,
    hasSelection,
    t,
  ]);

  useEffect(() => {
    if (!crossLinkSourceId) {
      setCrossLinkPointer(null);
    }
  }, [crossLinkSourceId]);

  const connectNodesWithCrossLink = useCallback(
    (fromId: string, toId: string) => {
      if (!fromId || !toId || fromId === toId) return;
      const existing = doc.crossLinks.find(
        (xl) => xl.fromId === fromId && xl.toId === toId
      );
      if (existing) {
        setSelectedIds([]);
        setSelectedCrossLinkId(existing.id);
        setAutoEditCrossLinkId(existing.id);
        announce(t("toast.selectedExistingCrossLink"));
        return;
      }
      const next = cloneDocument(doc);
      const newId = makeId("xl");
      next.crossLinks.push({ id: newId, fromId, toId });
      next.updatedAt = new Date().toISOString();
      commitDoc(next);
      setSelectedIds([]);
      setSelectedCrossLinkId(newId);
      setAutoEditCrossLinkId(newId);
      announce(t("toast.addedCrossLink"));
    },
    [doc, commitDoc, announce, t]
  );

  const handleToggleCrossLinkMode = useCallback(() => {
    setStylePopoverOpen(false);
    setStickerPopoverOpen(false);
    if (selectedIds.length === 2 && doc.nodes[selectedIds[0]] && doc.nodes[selectedIds[1]]) {
      setCrossLinkSourceId(null);
      connectNodesWithCrossLink(selectedIds[0], selectedIds[1]);
      return;
    }
    if (crossLinkSourceId) {
      setCrossLinkSourceId(null);
      announce(t("toast.crossLinkCanceled"));
      return;
    }
    if (primarySelectedId && doc.nodes[primarySelectedId]) {
      setSelectedCrossLinkId(null);
      setCrossLinkSourceId(primarySelectedId);
      announce(t("toast.crossLinkModePrompt"));
    }
  }, [
    selectedIds,
    doc.nodes,
    crossLinkSourceId,
    primarySelectedId,
    connectNodesWithCrossLink,
    announce,
    t,
  ]);

  const handleSelectNode = useCallback(
    (id: string, additive: boolean) => {
      if (onboardingOpen) {
        dismissOnboarding();
      }
      setSelectedCrossLinkId(null);
      if (crossLinkSourceId) {
        if (crossLinkSourceId !== id) {
          connectNodesWithCrossLink(crossLinkSourceId, id);
        } else {
          announce(t("toast.crossLinkCanceled"));
        }
        setCrossLinkSourceId(null);
        return;
      }

      if (additive) {
        setSelectedIds((prev) =>
          prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
        );
      } else {
        setSelectedIds([id]);
      }
    },
    [onboardingOpen, dismissOnboarding, crossLinkSourceId, connectNodesWithCrossLink, announce, t]
  );

  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [doc, ...f.slice(0, 79)]);
      setDoc(applyCollapseState(previous, doc));
      announce(t("toast.undo"));
      return p.slice(0, -1);
    });
  }, [doc, announce, t]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const [nextDoc, ...rest] = f;
      setPast((p) => [...p, doc]);
      setDoc(applyCollapseState(nextDoc, doc));
      announce(t("toast.redo"));
      return rest;
    });
  }, [doc, announce, t]);

  const handleCopy = useCallback(() => {
    const copied = serializeClipboardSubtree(doc, selectedIds);
    const plain = copied.map((n) => n.text).join("\n");
    internalClipboardRef.current = { nodes: copied, plainFingerprint: plain };
    navigator.clipboard?.writeText(plain).catch(() => {});
    announce(t("toast.copiedNodes", { count: copied.length }));
  }, [doc, selectedIds, announce, t]);

  const handleCut = useCallback(() => {
    const copied = serializeClipboardSubtree(doc, selectedIds);
    const plain = copied.map((n) => n.text).join("\n");
    internalClipboardRef.current = { nodes: copied, plainFingerprint: plain };
    navigator.clipboard?.writeText(plain).catch(() => {});
    const { doc: nextDoc, nextSelectedId } = deleteNodes(doc, selectedIds);
    commitDoc(nextDoc);
    if (nextSelectedId) setSelectedIds([nextSelectedId]);
    announce(t("toast.cutNodes", { count: copied.length }));
  }, [doc, selectedIds, commitDoc, announce, t]);

  const handleTriggerSubtreeModal = useCallback(async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText) setSubtreePrefill(clipText);
    } catch {
      setSubtreePrefill("");
    }
    setSubtreeModalOpen(true);
  }, []);

  const beginPendingNewNode = useCallback(
    (prevDoc: MindMapDocument, nextDoc: MindMapDocument, newId: string) => {
      if (nextDoc === prevDoc) return;
      pendingNewNodeRef.current = {
        nodeId: newId,
        prevDoc,
        prevSelectedIds: selectedIdsRef.current,
      };
      commitDoc(nextDoc, false);
      setSelectedIds([newId]);
      setEditingId(newId);
    },
    [commitDoc]
  );

  const discardPendingNewNode = useCallback((id?: string): boolean => {
    const pending = pendingNewNodeRef.current;
    if (!pending) return false;
    if (id && pending.nodeId !== id) return false;
    pendingNewNodeRef.current = null;
    setDoc(pending.prevDoc);
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      if (prev.includes(pending.nodeId)) {
        const rest = prev.filter((x) => x !== pending.nodeId);
        return rest.length > 0 ? rest : pending.prevSelectedIds;
      }
      return prev;
    });
    return true;
  }, []);

  const handleAddChildNode = useCallback(() => {
    const curDoc = docRef.current;
    const targetId = hasSelection ? primarySelectedId : curDoc.rootIds[0];
    if (!targetId || !curDoc.nodes[targetId]) return;
    const { doc: next, newId } = addChildNode(curDoc, targetId, "");
    beginPendingNewNode(curDoc, next, newId);
  }, [hasSelection, primarySelectedId, beginPendingNewNode]);

  const handleAddSiblingNode = useCallback(
    (pos: "below" | "above" = "below") => {
      const curDoc = docRef.current;
      const targetId = hasSelection ? primarySelectedId : curDoc.rootIds[0];
      if (!targetId || !curDoc.nodes[targetId]) return;
      const { doc: next, newId } = addSiblingNode(curDoc, targetId, pos, "");
      beginPendingNewNode(curDoc, next, newId);
    },
    [hasSelection, primarySelectedId, beginPendingNewNode]
  );

  const handleInsertParentNode = useCallback(() => {
    const curDoc = docRef.current;
    const targetId = hasSelection ? primarySelectedId : curDoc.rootIds[0];
    if (!targetId || !curDoc.nodes[targetId]) return;
    const { doc: next, newId } = insertParentNode(curDoc, targetId, "");
    beginPendingNewNode(curDoc, next, newId);
  }, [hasSelection, primarySelectedId, beginPendingNewNode]);

  const handleAddDetachedRootNode = useCallback(() => {
    const curDoc = docRef.current;
    const cur = hasSelection ? layouts[primarySelectedId] : layouts[curDoc.rootIds[0]];
    const activeRootId = cur?.rootId || curDoc.rootIds[0];
    const activeRootLayout = activeRootId ? layouts[activeRootId] : undefined;
    let maxY = -Infinity;
    for (const info of Object.values(layouts)) {
      if (info.rootId === activeRootId) {
        maxY = Math.max(maxY, info.y + info.height);
      }
    }
    const pos =
      activeRootLayout && Number.isFinite(maxY)
        ? {
            x: Math.round(activeRootLayout.x + activeRootLayout.width / 2),
            y: Math.round(maxY + 110),
          }
        : cur
        ? { x: Math.round(cur.x + cur.width / 2), y: Math.round(cur.y + cur.height + 110) }
        : { x: 0, y: 180 };
    const { doc: next, newId } = addDetachedRootNode(curDoc, pos, "");
    beginPendingNewNode(curDoc, next, newId);
    announce(t("toast.addedDetachedRoot"));
  }, [hasSelection, layouts, primarySelectedId, beginPendingNewNode, announce, t]);

  const handleMoveNode = useCallback(
    (direction: "up" | "down" | "left" | "right") => {
      if (!hasSelection) return;
      const next = moveNodeRelative(doc, primarySelectedId, direction);
      if (next !== doc) {
        commitDoc(next);
        const msg =
          direction === "up"
            ? t("toast.movedUp")
            : direction === "down"
            ? t("toast.movedDown")
            : direction === "left"
            ? t("toast.movedLeft")
            : t("toast.movedRight");
        announce(msg);
      }
    },
    [hasSelection, doc, primarySelectedId, commitDoc, announce, t]
  );

  const handleDetachSelectedNodes = useCallback(() => {
    const idsToDetach = selectedIds.length > 0 ? selectedIds : [primarySelectedId];
    const positions: Record<string, { x: number; y: number }> = {};
    for (const id of idsToDetach) {
      const cur = layouts[id];
      if (cur) {
        positions[id] = {
          x: Math.round(cur.x + cur.width / 2),
          y: Math.round(cur.y + cur.height / 2),
        };
      }
    }
    const { doc: next, detachedIds } = detachNodesToRoots(doc, idsToDetach, positions);
    if (detachedIds.length > 0 && next !== doc) {
      commitDoc(next);
      setSelectedIds(detachedIds);
      announce(t("toast.detachedNodes", { count: detachedIds.length }));
    }
  }, [selectedIds, primarySelectedId, layouts, doc, commitDoc, announce, t]);

  const primaryMoveCapabilities = useMemo(() => {
    if (!hasSelection || selectedIds.length !== 1) return undefined;
    return getNodeMoveCapabilities(doc, primarySelectedId);
  }, [hasSelection, selectedIds.length, doc, primarySelectedId]);

  const anyDialogOpen =
    isAppLoading ||
    shortcutsOpen ||
    imageModalOpen ||
    subtreeModalOpen ||
    authModalOpen ||
    donateModalOpen ||
    termsModalOpen ||
    privacyModalOpen ||
    adminModalOpen ||
    Boolean(lightboxImage);

  useMindMupShortcuts({
    doc,
    layouts,
    selectedIds,
    primarySelectedId,
    editingId,
    anyDialogOpen,
    onSelect: setSelectedIds,
    onStartEdit: setEditingId,
    onAddChild: handleAddChildNode,
    onAddSibling: handleAddSiblingNode,
    onInsertParent: handleInsertParentNode,
    onDeleteSelected: () => {
      const { doc: next, nextSelectedId } = deleteNodes(doc, selectedIds);
      commitDoc(next);
      if (nextSelectedId) setSelectedIds([nextSelectedId]);
      announce(t("toast.deletedSelected"));
    },
    onAddDetachedRoot: handleAddDetachedRootNode,
    onDetachSelected: handleDetachSelectedNodes,
    onMoveNode: handleMoveNode,
    onToggleCollapse: () => {
      commitDoc(toggleCollapseNode(doc, primarySelectedId), false);
    },
    onCollapseToLevel: collapseMapToLevel,
    onExpandAll: expandAll,
    onFontSize: (mode) => {
      commitDoc(adjustFontSize(doc, selectedIds, mode));
    },
    onAlign: (align) => {
      commitDoc(setNodesAlign(doc, selectedIds, align));
    },
    onSelectSubtree: (includeRoot) => {
      const ids = getSubtreeIds(doc, primarySelectedId, includeRoot);
      if (ids.length > 0) setSelectedIds(ids);
    },
    onSelectSiblings: () => {
      const ids = getSiblingIds(doc, primarySelectedId);
      if (ids.length > 0) setSelectedIds(ids);
    },
    onSelectAll: () => {
      setSelectedCrossLinkId(null);
      const visibleIds = Object.keys(layouts);
      const allIds = Object.keys(doc.nodes);
      const nextIds =
        selectedIds.length >= visibleIds.length && allIds.length > visibleIds.length
          ? allIds
          : visibleIds;
      setSelectedIds(nextIds);
      announce(t("toast.selectedAll", { count: nextIds.length }));
    },
    onEscapeCanvas: () => {
      const hadUiOpen =
        onboardingOpen ||
        stylePopoverOpen ||
        stickerPopoverOpen ||
        searchOpen ||
        Boolean(crossLinkSourceId) ||
        Boolean(selectedCrossLinkId);
      if (onboardingOpen) {
        dismissOnboarding();
      }
      setStylePopoverOpen(false);
      setStickerPopoverOpen(false);
      setSearchOpen(false);
      setCrossLinkSourceId(null);
      setSelectedCrossLinkId(null);
      setAutoEditCrossLinkId(null);
      if (selectedIds.length > 1) {
        setSelectedIds([primarySelectedId]);
        announce(t("toast.clearedMultiSelection"));
      } else if (selectedIds.length === 1 && !hadUiOpen) {
        setSelectedIds([]);
        setDrawerOpen(false);
        announce(t("toast.deselectedNode"));
      }
    },
    onSetTool: (toolVal) => {
      setTool(toolVal);
      announce(toolVal === "hand" ? t("toast.toolHand") : t("toast.toolSelect"));
    },
    onRecenter: recenterView,
    onZoomFit: zoomToFit,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onCopy: handleCopy,
    onCut: handleCut,
    onTriggerPasteAction: (asSubtree) => {
      if (asSubtree) setLlmChatOpen((o) => !o);
    },
    onSaveNow: () => {
      void performSave(doc, true);
    },
    onOpenSearch: () => {
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    },
    onOpenImagePicker: () => setImageModalOpen(true),
    onToggleDrawer: () => setDrawerOpen((o) => !o),
    onToggleStylePopover: () => {
      setStickerPopoverOpen(false);
      setStylePopoverOpen((o) => !o);
    },
    onToggleStickerPopover: () => {
      setStylePopoverOpen(false);
      setStickerPopoverOpen((o) => !o);
    },
    onToggleCrossLinkMode: handleToggleCrossLinkMode,
    onToggleShortcuts: () => setShortcutsOpen((o) => !o),
    onToggleDarkLight: () => {
      const target = toggleDarkLight();
      announce(
        t("toast.switchedThemeMode", {
          mode: target === "dark" ? t("menu.darkMode") : t("menu.lightMode"),
        })
      );
    },
    onCycleTheme: () => {
      const idx = THEME_ORDER.indexOf(doc.theme);
      const nextTheme = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      commitDoc({ ...doc, theme: nextTheme, updatedAt: new Date().toISOString() });
      const themeLabel =
        nextTheme === "ocean"
          ? t("menu.theme.ocean")
          : nextTheme === "midnight"
          ? t("menu.theme.midnight")
          : nextTheme === "pastel"
          ? t("menu.theme.pastel")
          : nextTheme === "solarized"
          ? t("menu.theme.solarized")
          : t("menu.theme.emerald");
      announce(t("toast.themeChanged", { theme: themeLabel }));
    },
    onTidyUp: () => handleTidyUp(),
  });

  type CanvasGestureState =
    | { mode: "idle" }
    | {
        mode: "pan";
        pointerId: number;
        pointerType: string;
        startX: number;
        startY: number;
        prevX: number;
        prevY: number;
        latestX: number;
        latestY: number;
        moved: boolean;
        rafId: number | null;
      }
    | {
        mode: "marquee";
        pointerId: number;
        rectLeft: number;
        rectTop: number;
        startX: number;
        startY: number;
        moved: boolean;
      }
    | {
        mode: "pinch";
        prevFrame: PinchFrame;
        latestFrame: PinchFrame;
        rafId: number | null;
      };

  const activeCanvasPointersRef = useRef<Map<number, Point2D>>(new Map());
  const canvasGestureRef = useRef<CanvasGestureState>({ mode: "idle" });
  const cancelActiveNodeDragRef = useRef<(() => void) | null>(null);
  const cancelCrossLinkLongPressRef = useRef<(() => void) | null>(null);

  const tryCapturePointer = (el: Element | null, pointerId: number) => {
    if (!el) return;
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported capture errors
    }
  };

  const tryReleasePointer = (el: Element | null, pointerId: number) => {
    if (!el) return;
    try {
      if (el.hasPointerCapture(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic/unsupported release errors
    }
  };

  const cancelCanvasGestureRaf = (gesture: CanvasGestureState) => {
    if ((gesture.mode === "pan" || gesture.mode === "pinch") && gesture.rafId !== null) {
      window.cancelAnimationFrame(gesture.rafId);
      gesture.rafId = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelActiveNodeDragRef.current?.();
      cancelCrossLinkLongPressRef.current?.();
      cancelCanvasGestureRaf(canvasGestureRef.current);
      cancelCanvasTransitions();
      canvasGestureRef.current = { mode: "idle" };
      activeCanvasPointersRef.current.clear();
    };
  }, []);

  const handleCanvasPointerDownCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl?.closest(
        ".mf-context-toolbar-wrap, .mf-side-drawer, .mf-llm-drawer, .mf-crosslink-mode-banner, .mf-search-bar, .mf-search-panel, .mf-onboarding-coach"
      )
    ) {
      return;
    }
    if (editingId && targetEl?.closest(".mf-inline-editor-wrap")) {
      return;
    }

    activeCanvasPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activeCanvasPointersRef.current.size === 2) {
      cancelActiveNodeDragRef.current?.();
      cancelCrossLinkLongPressRef.current?.();
      cancelCanvasGestureRaf(canvasGestureRef.current);
      cancelCanvasTransitions();
      setMarquee(null);
      setStylePopoverOpen(false);
      setStickerPopoverOpen(false);
      initialFitPendingRef.current = false;

      const entries = Array.from(activeCanvasPointersRef.current.entries());
      const [id1, p1] = entries[0];
      const [id2, p2] = entries[1];
      const frame = getTwoPointerMetrics(p1, p2);
      const el = viewportRef.current;
      tryCapturePointer(el, id1);
      tryCapturePointer(el, id2);
      canvasGestureRef.current = {
        mode: "pinch",
        prevFrame: frame,
        latestFrame: frame,
        rafId: null,
      };
      setIsPanning(true);
    }
  };

  // Canvas pointer pan / marquee select
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (canvasGestureRef.current.mode === "pinch" || activeCanvasPointersRef.current.size >= 2) {
      return;
    }
    if (onboardingOpen) {
      dismissOnboarding();
    }
    initialFitPendingRef.current = false;
    cancelCanvasTransitions();
    setStylePopoverOpen(false);
    setStickerPopoverOpen(false);

    if (editingId) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && activeEl.tagName === "TEXTAREA") {
        activeEl.blur();
      } else {
        handleCancelEdit();
      }
      return;
    }

    if (e.button !== 0 && e.button !== 1) return;

    const el = viewportRef.current;
    if (!el) return;
    tryCapturePointer(el, e.pointerId);

    const usePan = tool === "hand" || e.button === 1 || e.pointerType === "touch";
    if (usePan) {
      const immediatePan = tool === "hand" || e.button === 1;
      if (immediatePan) {
        setIsPanning(true);
      }
      canvasGestureRef.current = {
        mode: "pan",
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        prevX: e.clientX,
        prevY: e.clientY,
        latestX: e.clientX,
        latestY: e.clientY,
        moved: immediatePan,
        rafId: null,
      };
      return;
    }

    // Marquee selection in Select tool (mouse / stylus)
    const rect = el.getBoundingClientRect();
    canvasGestureRef.current = {
      mode: "marquee",
      pointerId: e.pointerId,
      rectLeft: rect.left,
      rectTop: rect.top,
      startX: e.clientX - rect.left,
      startY: e.clientY - rect.top,
      moved: false,
    };
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (crossLinkSourceId) {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        const vp = viewportStateRef.current;
        setCrossLinkPointer({
          x: (e.clientX - rect.left - vp.x) / vp.scale,
          y: (e.clientY - rect.top - vp.y) / vp.scale,
        });
      }
    }

    if (activeCanvasPointersRef.current.has(e.pointerId)) {
      activeCanvasPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    const gesture = canvasGestureRef.current;
    if (gesture.mode === "pinch") {
      if (activeCanvasPointersRef.current.size < 2) return;
      const pts = Array.from(activeCanvasPointersRef.current.values());
      gesture.latestFrame = getTwoPointerMetrics(pts[0], pts[1]);
      if (gesture.rafId === null) {
        gesture.rafId = window.requestAnimationFrame(() => {
          gesture.rafId = null;
          if (canvasGestureRef.current !== gesture) return;
          const rect = viewportRef.current?.getBoundingClientRect();
          const origin = rect ? { x: rect.left, y: rect.top } : { x: 0, y: 0 };
          const prevFrame = gesture.prevFrame;
          const nextFrame = gesture.latestFrame;
          gesture.prevFrame = nextFrame;
          setViewport((v) =>
            clampWithCurrentBounds(
              applyPinchAndPanTransform(v, prevFrame, nextFrame, origin, {
                minScale: MIN_ZOOM_SCALE,
                maxScale: MAX_ZOOM_SCALE,
              })
            )
          );
        });
      }
      return;
    }

    if (gesture.mode === "pan" && e.pointerId === gesture.pointerId) {
      gesture.latestX = e.clientX;
      gesture.latestY = e.clientY;
      if (
        !gesture.moved &&
        hasExceededSlop({ x: gesture.startX, y: gesture.startY }, { x: e.clientX, y: e.clientY }, 4)
      ) {
        gesture.moved = true;
        setIsPanning(true);
      }
      if (!gesture.moved) return;
      if (gesture.rafId === null) {
        gesture.rafId = window.requestAnimationFrame(() => {
          gesture.rafId = null;
          if (canvasGestureRef.current !== gesture) return;
          const dx = gesture.latestX - gesture.prevX;
          const dy = gesture.latestY - gesture.prevY;
          gesture.prevX = gesture.latestX;
          gesture.prevY = gesture.latestY;
          if (dx === 0 && dy === 0) return;
          setViewport((v) => clampWithCurrentBounds({ ...v, x: v.x + dx, y: v.y + dy }));
        });
      }
      return;
    }

    if (gesture.mode === "marquee" && e.pointerId === gesture.pointerId) {
      const curX = e.clientX - gesture.rectLeft;
      const curY = e.clientY - gesture.rectTop;
      if (
        !gesture.moved &&
        (Math.abs(curX - gesture.startX) > 4 || Math.abs(curY - gesture.startY) > 4)
      ) {
        gesture.moved = true;
        setSelectedCrossLinkId(null);
        setAutoEditCrossLinkId(null);
      }
      if (!gesture.moved) return;
      const box = {
        x: Math.min(gesture.startX, curX),
        y: Math.min(gesture.startY, curY),
        w: Math.abs(curX - gesture.startX),
        h: Math.abs(curY - gesture.startY),
      };
      setMarquee(box);

      const vp = viewportStateRef.current;
      const wx1 = (box.x - vp.x) / vp.scale;
      const wy1 = (box.y - vp.y) / vp.scale;
      const wx2 = (box.x + box.w - vp.x) / vp.scale;
      const wy2 = (box.y + box.h - vp.y) / vp.scale;

      const hits = Object.values(layoutsRef.current)
        .filter((n) => n.x < wx2 && n.x + n.width > wx1 && n.y < wy2 && n.y + n.height > wy1)
        .map((n) => n.id);
      setSelectedIds(hits);
    }
  };

  const finishCanvasPointer = (pointerId: number, pointerType: string, isCancel: boolean) => {
    activeCanvasPointersRef.current.delete(pointerId);
    tryReleasePointer(viewportRef.current, pointerId);

    const gesture = canvasGestureRef.current;
    if (gesture.mode === "pinch") {
      cancelCanvasGestureRaf(gesture);
      if (activeCanvasPointersRef.current.size === 1) {
        const [remId, remPos] = Array.from(activeCanvasPointersRef.current.entries())[0];
        canvasGestureRef.current = {
          mode: "pan",
          pointerId: remId,
          pointerType,
          startX: remPos.x,
          startY: remPos.y,
          prevX: remPos.x,
          prevY: remPos.y,
          latestX: remPos.x,
          latestY: remPos.y,
          moved: true,
          rafId: null,
        };
        setIsPanning(true);
      } else if (activeCanvasPointersRef.current.size === 0) {
        canvasGestureRef.current = { mode: "idle" };
        setIsPanning(false);
      }
      return;
    }

    if (gesture.mode === "pan" && gesture.pointerId === pointerId) {
      if (gesture.rafId !== null) {
        window.cancelAnimationFrame(gesture.rafId);
        gesture.rafId = null;
        if (gesture.moved) {
          const dx = gesture.latestX - gesture.prevX;
          const dy = gesture.latestY - gesture.prevY;
          gesture.prevX = gesture.latestX;
          gesture.prevY = gesture.latestY;
          if (dx !== 0 || dy !== 0) {
            setViewport((v) => clampWithCurrentBounds({ ...v, x: v.x + dx, y: v.y + dy }));
          }
        }
      }
      setIsPanning(false);
      canvasGestureRef.current = { mode: "idle" };
      if (!isCancel && !gesture.moved && gesture.pointerType === "touch" && tool !== "hand") {
        setSelectedIds([]);
        setCrossLinkSourceId(null);
        setSelectedCrossLinkId(null);
        setAutoEditCrossLinkId(null);
        setDrawerOpen(false);
      }
      return;
    }

    if (gesture.mode === "marquee" && gesture.pointerId === pointerId) {
      if (!isCancel && !gesture.moved) {
        setSelectedIds([]);
        setCrossLinkSourceId(null);
        setSelectedCrossLinkId(null);
        setAutoEditCrossLinkId(null);
        setDrawerOpen(false);
      }
      setMarquee(null);
      canvasGestureRef.current = { mode: "idle" };
    }
  };

  const handleCanvasPointerEndCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    const isCancel = e.type === "pointercancel";
    if (canvasGestureRef.current.mode === "pinch" || activeCanvasPointersRef.current.has(e.pointerId)) {
      finishCanvasPointer(e.pointerId, e.pointerType, isCancel);
    }
  };

  // Drag root nodes freely in 2D, or drag non-root nodes to reorder/flip sides/reparent
  const handleDragNodeStart = useCallback(
    (nodeId: string, e: ReactPointerEvent<HTMLElement>) => {
      if (
        e.button !== 0 ||
        !e.isPrimary ||
        crossLinkSourceId ||
        activeCanvasPointersRef.current.size >= 2
      ) {
        return;
      }
      const node = docRef.current.nodes[nodeId];
      const layoutInfo = layoutsRef.current[nodeId];
      if (!node || !layoutInfo) return;

      cancelActiveNodeDragRef.current?.();

      const pointerId = e.pointerId;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const viewportEl = viewportRef.current;
      tryCapturePointer(viewportEl, pointerId);
      cancelCanvasTransitions();
      setIsMovingNode(true);

      if (node.parentId === null) {
        const preDragDoc = docRef.current;
        const origCenterX = layoutInfo.x + layoutInfo.width / 2;
        const origCenterY = layoutInfo.y + layoutInfo.height / 2;
        let moved = false;
        let cancelled = false;
        let rafId: number | null = null;
        let latestClientX = startClientX;
        let latestClientY = startClientY;
        let latestHint: DragDropHint | null = null;

        const applyDragPosition = () => {
          rafId = null;
          if (cancelled) return;
          const scale = viewportStateRef.current.scale;
          const dx = (latestClientX - startClientX) / scale;
          const dy = (latestClientY - startClientY) / scale;
          setDoc((prev) => {
            const next = cloneDocument(prev);
            if (next.nodes[nodeId]) {
              next.nodes[nodeId].position = {
                x: Math.round(origCenterX + dx),
                y: Math.round(origCenterY + dy),
              };
            }
            return next;
          });
        };

        const cleanupRootDrag = () => {
          if (cancelActiveNodeDragRef.current === cancelDrag) {
            cancelActiveNodeDragRef.current = null;
          }
          setIsMovingNode(false);
          setDraggingRootId(null);
          setDragDropHint(null);
          if (rafId !== null) {
            window.cancelAnimationFrame(rafId);
            rafId = null;
          }
          tryReleasePointer(viewportEl, pointerId);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onCancel);
          window.removeEventListener("blur", onCancel);
          window.removeEventListener("keydown", onKeyDown, true);
        };

        const cancelDrag = () => {
          if (cancelled) return;
          cancelled = true;
          cleanupRootDrag();
          if (moved) {
            setDoc(preDragDoc);
          }
        };
        cancelActiveNodeDragRef.current = cancelDrag;

        const onKeyDown = (kev: KeyboardEvent) => {
          if (kev.key === "Escape") {
            kev.preventDefault();
            kev.stopPropagation();
            cancelDrag();
            announce(t("toast.nodeMoveCancelled"));
          }
        };

        const onMove = (ev: PointerEvent) => {
          if (cancelled || ev.pointerId !== pointerId) return;
          const vp = viewportStateRef.current;
          if (
            !moved &&
            hasExceededSlop({ x: startClientX, y: startClientY }, { x: ev.clientX, y: ev.clientY }, 4)
          ) {
            moved = true;
            setDraggingRootId(nodeId);
          }
          if (!moved) return;
          latestClientX = ev.clientX;
          latestClientY = ev.clientY;
          if (rafId === null) {
            rafId = window.requestAnimationFrame(applyDragPosition);
          }

          const rect = viewportRef.current?.getBoundingClientRect();
          if (rect) {
            const worldX = (ev.clientX - rect.left - vp.x) / vp.scale;
            const worldY = (ev.clientY - rect.top - vp.y) / vp.scale;
            const hint = computeDragDropHint(
              nodeId,
              worldX,
              worldY,
              docRef.current,
              layoutsRef.current
            );
            latestHint = hint;
            setDragDropHint(hint);
          }
        };

        const onUp = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          const hintToApply = moved && !cancelled ? latestHint : null;
          cleanupRootDrag();
          if (cancelled) return;

          if (hintToApply && hintToApply.placement !== "detach") {
            const nextDoc = repositionNode(
              preDragDoc,
              hintToApply.draggedId,
              hintToApply.targetId,
              hintToApply.placement,
              hintToApply.side
            );
            if (nextDoc !== preDragDoc) {
              setPast((p) => [...p.slice(-79), preDragDoc]);
              setFuture([]);
              setDoc(nextDoc);
              setSelectedIds([hintToApply.draggedId]);
              announce(hintToApply.indicator.label || t("toast.attachedNodeToMap"));
              return;
            }
          }

          if (moved) {
            const scale = viewportStateRef.current.scale;
            const dx = (latestClientX - startClientX) / scale;
            const dy = (latestClientY - startClientY) / scale;
            const next = cloneDocument(preDragDoc);
            if (next.nodes[nodeId]) {
              next.nodes[nodeId].position = {
                x: Math.round(origCenterX + dx),
                y: Math.round(origCenterY + dy),
              };
            }
            const resolvedLayouts = computeMindMapLayout(
              next,
              measuredSizesRef.current,
              isDarkRef.current
            );
            const resolved = resolvedLayouts[nodeId];
            if (resolved && next.nodes[nodeId]) {
              next.nodes[nodeId].position = {
                x: Math.round(resolved.x + resolved.width / 2),
                y: Math.round(resolved.y + resolved.height / 2),
              };
            }
            next.updatedAt = new Date().toISOString();
            setPast((p) => [...p.slice(-79), preDragDoc]);
            setFuture([]);
            setDoc(next);
          }
        };

        const onCancel = (ev?: Event) => {
          if (ev && "pointerId" in ev && (ev as PointerEvent).pointerId !== pointerId) return;
          cancelDrag();
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onCancel);
        window.addEventListener("blur", onCancel);
        window.addEventListener("keydown", onKeyDown, true);
        return;
      }

      let moved = false;
      let cancelled = false;
      let latestHint: DragDropHint | null = null;

      const cleanup = () => {
        if (cancelActiveNodeDragRef.current === cancelSubtreeDrag) {
          cancelActiveNodeDragRef.current = null;
        }
        setIsMovingNode(false);
        setDragState(null);
        setDragDropHint(null);
        tryReleasePointer(viewportEl, pointerId);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("blur", onCancel);
        window.removeEventListener("keydown", onKeyDown, true);
      };

      const cancelSubtreeDrag = () => {
        if (cancelled) return;
        cancelled = true;
        cleanup();
      };
      cancelActiveNodeDragRef.current = cancelSubtreeDrag;

      const onKeyDown = (kev: KeyboardEvent) => {
        if (kev.key === "Escape") {
          kev.preventDefault();
          kev.stopPropagation();
          cancelSubtreeDrag();
          announce(t("toast.nodeMoveCancelled"));
        }
      };

      const onMove = (ev: PointerEvent) => {
        if (cancelled || ev.pointerId !== pointerId) return;
        const vp = viewportStateRef.current;
        if (
          !moved &&
          hasExceededSlop(
            { x: startClientX, y: startClientY },
            { x: ev.clientX, y: ev.clientY },
            LONG_PRESS_MOVE_SLOP_PX
          )
        ) {
          moved = true;
        }
        if (!moved) return;

        const dx = (ev.clientX - startClientX) / vp.scale;
        const dy = (ev.clientY - startClientY) / vp.scale;
        setDragState({ nodeId, dx, dy });

        const rect = viewportRef.current?.getBoundingClientRect();
        if (!rect) return;
        const worldX = (ev.clientX - rect.left - vp.x) / vp.scale;
        const worldY = (ev.clientY - rect.top - vp.y) / vp.scale;
        const hint = computeDragDropHint(
          nodeId,
          worldX,
          worldY,
          docRef.current,
          layoutsRef.current,
          { dx, dy }
        );
        latestHint = hint;
        setDragDropHint(hint);
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const hintToApply = moved && !cancelled ? latestHint : null;
        cleanup();
        if (hintToApply) {
          const curDoc = docRef.current;
          if (hintToApply.placement === "detach") {
            const nextDoc = detachNodeToRoot(
              curDoc,
              hintToApply.draggedId,
              hintToApply.detachPosition
            );
            if (nextDoc !== curDoc) {
              commitDoc(nextDoc);
              setSelectedIds([hintToApply.draggedId]);
              announce(t("toast.detachedNodes", { count: 1 }));
            }
            return;
          }
          const nextDoc = repositionNode(
            curDoc,
            hintToApply.draggedId,
            hintToApply.targetId,
            hintToApply.placement,
            hintToApply.side
          );
          if (nextDoc !== curDoc) {
            commitDoc(nextDoc);
            announce(hintToApply.indicator.label || t("toast.repositionedNode"));
          }
        }
      };

      const onCancel = (ev?: Event) => {
        if (ev && "pointerId" in ev && (ev as PointerEvent).pointerId !== pointerId) return;
        cancelSubtreeDrag();
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("blur", onCancel);
      window.addEventListener("keydown", onKeyDown, true);
    },
    [crossLinkSourceId, commitDoc, announce]
  );

  const searchMatches = useMemo(() => {
    if (!searchOpen) return [];
    return findSearchMatches(doc, searchQuery);
  }, [doc, searchQuery, searchOpen]);

  const searchMatchIdSet = useMemo(
    () => new Set(searchMatches.map((m) => m.nodeId)),
    [searchMatches]
  );

  const activeSearchNodeId =
    activeSearchIndex >= 0 && activeSearchIndex < searchMatches.length
      ? searchMatches[activeSearchIndex].nodeId
      : null;

  const getSearchOverlayInsets = useCallback(() => {
    const leftOverlayW =
      searchOpen && searchQuery.trim().length > 0 && containerRect.width > 720
        ? Math.min(354, containerRect.width * 0.42)
        : 0;
    const rightOverlayW =
      (llmChatOpen ? Math.min(420, containerRect.width * 0.94) : 0) +
      (drawerOpen ? Math.min(400, containerRect.width * 0.9) : 0);
    return { leftOverlayW, rightOverlayW };
  }, [searchOpen, searchQuery, containerRect.width, llmChatOpen, drawerOpen]);

  const focusSearchMatch = useCallback(
    (index: number) => {
      if (index < 0 || index >= searchMatches.length) return;
      const match = searchMatches[index];
      setActiveSearchIndex(index);
      setSearchPage(getPageForMatchIndex(index, SEARCH_PAGE_SIZE));
      setSelectedCrossLinkId(null);
      setSelectedIds([match.nodeId]);

      const { leftOverlayW, rightOverlayW } = getSearchOverlayInsets();
      if (match.isHiddenByCollapse) {
        pendingCenterNodeRef.current = match.nodeId;
        commitDoc(expandAncestors(docRef.current, match.nodeId), false);
      } else {
        pendingCenterNodeRef.current = null;
        centerOnNode(match.nodeId, rightOverlayW, leftOverlayW, true);
      }
    },
    [searchMatches, getSearchOverlayInsets, commitDoc, centerOnNode]
  );

  const stepSearchMatch = useCallback(
    (delta: 1 | -1) => {
      const nextIdx = getWrappedSearchIndex(activeSearchIndex, searchMatches.length, delta);
      if (nextIdx >= 0) {
        focusSearchMatch(nextIdx);
      }
    },
    [activeSearchIndex, searchMatches.length, focusSearchMatch]
  );

  useEffect(() => {
    if (!searchOpen) {
      lastSearchSyncKeyRef.current = "";
      setActiveSearchIndex(-1);
      setSearchPage(1);
      return;
    }
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      lastSearchSyncKeyRef.current = "";
      setActiveSearchIndex(-1);
      setSearchPage(1);
      return;
    }
    if (searchMatches.length === 0) {
      lastSearchSyncKeyRef.current = `${trimmed}::empty`;
      setActiveSearchIndex(-1);
      setSearchPage(1);
      return;
    }
    const firstId = searchMatches[0].nodeId;
    const queryKey = `${trimmed}::${firstId}`;
    if (lastSearchSyncKeyRef.current !== queryKey) {
      lastSearchSyncKeyRef.current = queryKey;
      setActiveSearchIndex(0);
      setSearchPage(1);
      setSelectedCrossLinkId(null);
      setSelectedIds([firstId]);
      const { leftOverlayW, rightOverlayW } = getSearchOverlayInsets();
      if (!searchMatches[0].isHiddenByCollapse) {
        centerOnNode(firstId, rightOverlayW, leftOverlayW, true);
      }
      return;
    }
    if (activeSearchIndex >= searchMatches.length) {
      const clamped = searchMatches.length - 1;
      setActiveSearchIndex(clamped);
      setSearchPage(getPageForMatchIndex(clamped, SEARCH_PAGE_SIZE));
    }
  }, [
    searchOpen,
    searchQuery,
    searchMatches,
    activeSearchIndex,
    getSearchOverlayInsets,
    centerOnNode,
  ]);

  useEffect(() => {
    const targetId = pendingCenterNodeRef.current;
    if (!targetId || !layouts[targetId]) return;
    pendingCenterNodeRef.current = null;
    const { leftOverlayW, rightOverlayW } = getSearchOverlayInsets();
    centerOnNode(targetId, rightOverlayW, leftOverlayW, true);
  }, [layouts, getSearchOverlayInsets, centerOnNode]);

  const handleTidyUp = useCallback(() => {
    const res = tidyUpDocument(docRef.current, measuredSizesRef.current, isDarkRef.current);
    if (!res.changed) {
      announce(t("toast.layoutAlreadyTidy"));
      return;
    }
    cancelCanvasTransitions();
    setIsTidying(true);
    tidyTimerRef.current = window.setTimeout(() => {
      setIsTidying(false);
      tidyTimerRef.current = null;
    }, 420);
    commitDoc(res.doc, true);
    announce(t("toast.tidiedLayout"));
  }, [announce, cancelCanvasTransitions, commitDoc, t]);

  const primaryNode = hasSelection ? doc.nodes[primarySelectedId] || null : null;

  const updateCrossLink = useCallback(
    (id: string, patch: Partial<CrossLink>) => {
      const next = cloneDocument(doc);
      const target = next.crossLinks.find((xl) => xl.id === id);
      if (!target) return;
      const normalizedPatch = { ...patch };
      if (typeof normalizedPatch.label === "string") {
        const clamped = clampCrossLinkLabel(normalizedPatch.label).trim();
        normalizedPatch.label = clamped || undefined;
      }
      Object.assign(target, normalizedPatch);
      next.updatedAt = new Date().toISOString();
      commitDoc(next);
    },
    [doc, commitDoc]
  );

  const deleteCrossLink = useCallback(
    (id: string) => {
      const next = cloneDocument(doc);
      const beforeLen = next.crossLinks.length;
      next.crossLinks = next.crossLinks.filter((xl) => xl.id !== id);
      if (next.crossLinks.length !== beforeLen) {
        next.updatedAt = new Date().toISOString();
        commitDoc(next);
        setSelectedCrossLinkId(null);
        setAutoEditCrossLinkId(null);
        announce(t("toast.deletedCrossLink"));
      }
    },
    [doc, commitDoc, announce, t]
  );

  useEffect(() => {
    if (!selectedCrossLinkId || selectedIds.length > 0 || editingId || anyDialogOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        deleteCrossLink(selectedCrossLinkId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCrossLinkId, selectedIds.length, editingId, anyDialogOpen, deleteCrossLink]);

  const crossLinkPathMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildCrossLinkPath>>();
    for (const xl of doc.crossLinks) {
      const fromL = layouts[xl.fromId];
      const toL = layouts[xl.toId];
      if (!fromL || !toL) continue;
      map.set(
        xl.id,
        buildCrossLinkPath(fromL, toL, {
          layouts,
          label: xl.label,
          layer: xl.layer || "above",
        })
      );
    }
    return map;
  }, [doc.crossLinks, layouts]);

  const activeCrossLinkData = useMemo(() => {
    if (!selectedCrossLinkId || selectedIds.length > 0) return null;
    const xl = doc.crossLinks.find((item) => item.id === selectedCrossLinkId);
    if (!xl) return null;
    const pathInfo = crossLinkPathMap.get(xl.id);
    if (!pathInfo) return null;
    return { crossLink: xl, anchorPoint: { x: pathInfo.labelX, y: pathInfo.labelY } };
  }, [selectedCrossLinkId, selectedIds.length, doc.crossLinks, crossLinkPathMap]);

  const getZoomScale = useCallback(() => viewportStateRef.current.scale, []);
  const cancelActiveNodeDrag = useCallback(() => {
    cancelActiveNodeDragRef.current?.();
  }, []);

  const handleCommitEdit = useCallback(
    (id: string, nextText: string) => {
      setEditingId(null);
      const curDoc = docRef.current;
      const cur = curDoc.nodes[id];
      const pending = pendingNewNodeRef.current;
      if (pending && pending.nodeId === id) {
        if (!nodeHasContent(cur, nextText)) {
          discardPendingNewNode(id);
          return;
        }
        pendingNewNodeRef.current = null;
        const nextDoc =
          cur && cur.text !== nextText
            ? updateNodesStyle(curDoc, [id], (n) => {
                n.text = nextText;
              })
            : curDoc;
        if (curDoc.rootIds[0] === id && nextText.trim()) {
          nextDoc.title = nextText.split("\n")[0].replace(/[*#`]/g, "").trim() || nextDoc.title;
        }
        setPast((p) => [...p.slice(-79), pending.prevDoc]);
        setFuture([]);
        setDoc(nextDoc);
        return;
      }

      if (cur && cur.text !== nextText) {
        const nextDoc = updateNodesStyle(curDoc, [id], (n) => {
          n.text = nextText;
        });
        if (curDoc.rootIds[0] === id) {
          nextDoc.title = nextText.split("\n")[0].replace(/[*#`]/g, "").trim() || nextDoc.title;
        }
        commitDoc(nextDoc);
      }
    },
    [commitDoc, discardPendingNewNode]
  );

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
    const pending = pendingNewNodeRef.current;
    if (pending) {
      const cur = docRef.current.nodes[pending.nodeId];
      if (!nodeHasContent(cur, "")) {
        discardPendingNewNode(pending.nodeId);
      } else {
        pendingNewNodeRef.current = null;
        setPast((p) => [...p.slice(-79), pending.prevDoc]);
        setFuture([]);
      }
    }
  }, [discardPendingNewNode]);

  const handleUpdateNodeTextDirect = useCallback(
    (id: string, nextText: string) => {
      commitDoc(
        updateNodesStyle(docRef.current, [id], (n) => {
          n.text = nextText;
        })
      );
    },
    [commitDoc]
  );

  const handleToggleCollapse = useCallback(
    (id: string) => commitDoc(toggleCollapseNode(docRef.current, id), false),
    [commitDoc]
  );

  const handleAddChildQuick = useCallback(
    (parentId: string) => {
      const curDoc = docRef.current;
      if (!curDoc.nodes[parentId]) return;
      const { doc: next, newId } = addChildNode(curDoc, parentId, "");
      beginPendingNewNode(curDoc, next, newId);
    },
    [beginPendingNewNode]
  );

  const handleAddSiblingQuick = useCallback(
    (targetId: string) => {
      const curDoc = docRef.current;
      if (!curDoc.nodes[targetId]) return;
      const { doc: next, newId } = addSiblingNode(curDoc, targetId, "below", "");
      beginPendingNewNode(curDoc, next, newId);
    },
    [beginPendingNewNode]
  );

  const handleResizeNode = useCallback(
    (nodeId: string, dims: { width?: number; minHeight?: number } | "auto") => {
      commitDoc(resizeNodesBatch(docRef.current, [nodeId], dims), false);
    },
    [commitDoc]
  );

  const handleResizeImage = useCallback(
    (nodeId: string, imgId: string, width: number) => {
      commitDoc(
        updateNodesStyle(docRef.current, [nodeId], (n) => {
          n.images = (n.images || []).map((img) =>
            img.id === imgId ? { ...img, width } : img
          );
        }),
        false
      );
    },
    [commitDoc]
  );

  const handleUpdateImageProps = useCallback(
    (nodeId: string, imgId: string, patch: Partial<NodeImage>) => {
      commitDoc(
        updateNodesStyle(docRef.current, [nodeId], (n) => {
          n.images = (n.images || []).map((img) =>
            img.id === imgId ? { ...img, ...patch } : img
          );
        })
      );
    },
    [commitDoc]
  );

  const handleRemoveImage = useCallback(
    (nodeId: string, imgId: string) => {
      commitDoc(
        updateNodesStyle(docRef.current, [nodeId], (n) => {
          n.images = (n.images || []).filter((img) => img.id !== imgId);
        })
      );
      announce(t("toast.removedPhoto"));
    },
    [commitDoc, announce, t]
  );

  const handlePasteImageInEditor = useCallback(
    async (nodeId: string, file: File) => {
      await attachFilesToNode(nodeId, [file]);
    },
    [attachFilesToNode]
  );

  const handleOpenDrawerForNode = useCallback((id: string) => {
    setSelectedIds([id]);
    setDrawerOpen(true);
  }, []);

  const renderCrossLinkSvgLayer = useCallback(
    (layerFilter: "behind" | "above") => {
      const filtered = doc.crossLinks.filter((xl) => (xl.layer || "above") === layerFilter);
      const elevatedBehindLabels =
        layerFilter === "above"
          ? doc.crossLinks.filter(
              (xl) => (xl.layer || "above") === "behind" && Boolean(xl.label?.trim())
            )
          : [];

      const makeSelectHandlers = (xlId: string) => ({
        onPointerDown: (e: ReactPointerEvent<SVGElement>) => {
          if (
            e.button !== 0 ||
            !e.isPrimary ||
            editingId ||
            crossLinkSourceId ||
            activeCanvasPointersRef.current.size >= 2
          ) {
            return;
          }
          e.stopPropagation();

          const selectThisCrossLink = () => {
            setStylePopoverOpen(false);
            setStickerPopoverOpen(false);
            setSelectedIds([]);
            setSelectedCrossLinkId(xlId);
          };

          if (!isTouchOrPenPointer(e.pointerType)) {
            selectThisCrossLink();
            return;
          }

          cancelCrossLinkLongPressRef.current?.();
          const pointerId = e.pointerId;
          const startPos: Point2D = { x: e.clientX, y: e.clientY };
          let moved = false;
          let longPressFired = false;

          const cleanupCrossLinkTouch = () => {
            if (cancelCrossLinkLongPressRef.current === cancelTouch) {
              cancelCrossLinkLongPressRef.current = null;
            }
            window.clearTimeout(timerId);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
          };

          const cancelTouch = () => {
            cleanupCrossLinkTouch();
          };
          cancelCrossLinkLongPressRef.current = cancelTouch;

          const timerId = window.setTimeout(() => {
            if (moved) return;
            longPressFired = true;
            cleanupCrossLinkTouch();
            selectThisCrossLink();
            navigator.vibrate?.(12);
            announce(t("toast.crossLinkSelected"));
          }, LONG_PRESS_DURATION_MS);

          const onMove = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            if (hasExceededSlop(startPos, { x: ev.clientX, y: ev.clientY }, LONG_PRESS_MOVE_SLOP_PX)) {
              moved = true;
              cleanupCrossLinkTouch();
            }
          };

          const onUp = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            cleanupCrossLinkTouch();
            if (!moved && !longPressFired) {
              selectThisCrossLink();
            }
          };

          const onCancel = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            cleanupCrossLinkTouch();
          };

          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
        },
        onDoubleClick: (e: ReactMouseEvent<SVGElement>) => {
          if (editingId || crossLinkSourceId) return;
          e.stopPropagation();
          setStylePopoverOpen(false);
          setStickerPopoverOpen(false);
          setSelectedIds([]);
          setSelectedCrossLinkId(xlId);
          setAutoEditCrossLinkId(xlId);
        },
        onContextMenu: (e: ReactMouseEvent<SVGElement>) => {
          e.preventDefault();
          e.stopPropagation();
        },
      });

      const renderLabelText = (
        xl: CrossLink,
        labelX: number,
        labelY: number,
        color: string,
        handlers: ReturnType<typeof makeSelectHandlers>
      ) => {
        const lines = xl.label ? wrapCrossLinkLabelLines(xl.label, 42) : [];
        if (lines.length === 0) return null;
        const lineHeight = 15;
        const startY = labelY - ((lines.length - 1) * lineHeight) / 2 + 4;
        return (
          <text
            x={labelX}
            y={startY}
            textAnchor="middle"
            fill={color}
            fontSize="12"
            fontWeight="700"
            className="mf-crosslink-label mf-crosslink-label-hit"
            onPointerDown={handlers.onPointerDown}
            onDoubleClick={handlers.onDoubleClick}
            onContextMenu={handlers.onContextMenu}
          >
            {lines.map((line, idx) => (
              <tspan key={idx} x={labelX} dy={idx === 0 ? 0 : lineHeight}>
                {line}
              </tspan>
            ))}
          </text>
        );
      };

      const renderCrossLinkMarker = (id: string, headType: CrossLinkHeadType, color: string) => {
        if (headType === "none") return null;
        if (headType === "circle-filled") {
          return (
            <marker
              key={id}
              id={id}
              viewBox="0 0 10 10"
              refX="8.2"
              refY="5"
              markerWidth="6.2"
              markerHeight="6.2"
              orient="auto-start-reverse"
            >
              <circle cx="5" cy="5" r="3.6" fill={color} />
            </marker>
          );
        }
        if (headType === "circle-outline") {
          return (
            <marker
              key={id}
              id={id}
              viewBox="0 0 10 10"
              refX="8.2"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <circle
                cx="5"
                cy="5"
                r="3.3"
                fill="var(--bg-surface)"
                stroke={color}
                strokeWidth="1.8"
              />
            </marker>
          );
        }
        return (
          <marker
            key={id}
            id={id}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
          </marker>
        );
      };

      return (
        <>
          <defs>
            {layerFilter === "above" && (
              <marker
                id="mf-xl-preview-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0d9488" />
              </marker>
            )}
            {filtered.flatMap((xl) => {
              const color = xl.color || "#0d9488";
              const startHead = xl.startHead || "none";
              const endHead = xl.endHead || "arrow";
              return [
                renderCrossLinkMarker(`mf-xl-start-${xl.id}`, startHead, color),
                renderCrossLinkMarker(`mf-xl-end-${xl.id}`, endHead, color),
              ];
            })}
          </defs>
          {filtered.map((xl) => {
            const pathInfo = crossLinkPathMap.get(xl.id);
            if (!pathInfo) return null;
            const { path, labelX, labelY, forceLabelAbove } = pathInfo;
            const color = xl.color || "#0d9488";
            const isSelected = selectedCrossLinkId === xl.id && selectedIds.length === 0;
            const startHead = xl.startHead || "none";
            const endHead = xl.endHead || "arrow";
            const dashArray =
              xl.strokeStyle === "solid"
                ? undefined
                : xl.strokeStyle === "dotted"
                ? "2 6"
                : "6 5";
            const handlers = makeSelectHandlers(xl.id);

            return (
              <g key={xl.id}>
                {isSelected && (
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth={7}
                    opacity={0.24}
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={22}
                  className="mf-crosslink-hit"
                  onPointerDown={handlers.onPointerDown}
                  onDoubleClick={handlers.onDoubleClick}
                  onContextMenu={handlers.onContextMenu}
                />
                <path
                  d={path}
                  fill="none"
                  stroke={color}
                  strokeWidth={isSelected ? 2.8 : 2}
                  strokeDasharray={dashArray}
                  strokeLinecap="round"
                  markerStart={startHead !== "none" ? `url(#mf-xl-start-${xl.id})` : undefined}
                  markerEnd={endHead !== "none" ? `url(#mf-xl-end-${xl.id})` : undefined}
                />
                {!forceLabelAbove && renderLabelText(xl, labelX, labelY, color, handlers)}
              </g>
            );
          })}
          {elevatedBehindLabels.map((xl) => {
            const pathInfo = crossLinkPathMap.get(xl.id);
            if (!pathInfo || !pathInfo.forceLabelAbove) return null;
            const { labelX, labelY } = pathInfo;
            const color = xl.color || "#0d9488";
            const handlers = makeSelectHandlers(xl.id);
            return (
              <g key={`elevated-lbl-${xl.id}`}>{renderLabelText(xl, labelX, labelY, color, handlers)}</g>
            );
          })}
          {layerFilter === "above" &&
            crossLinkSourceId &&
            layouts[crossLinkSourceId] &&
            crossLinkPointer &&
            (() => {
              const src = layouts[crossLinkSourceId];
              const startEdge = getNodeEdgeMidpoint(src, crossLinkPointer.x, crossLinkPointer.y);
              const sx = startEdge.x;
              const sy = startEdge.y;
              const tx = crossLinkPointer.x;
              const ty = crossLinkPointer.y;
              const dx = tx - sx;
              const dy = ty - sy;
              const cx = (sx + tx) / 2 - dy * 0.14;
              const cy = (sy + ty) / 2 + dx * 0.14 - 16;
              return (
                <path
                  d={`M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`}
                  fill="none"
                  stroke="#0d9488"
                  strokeWidth={2.4}
                  strokeDasharray="6 5"
                  strokeLinecap="round"
                  markerEnd="url(#mf-xl-preview-arrow)"
                  style={{ pointerEvents: "none" }}
                />
              );
            })()}
        </>
      );
    },
    [
      doc.crossLinks,
      layouts,
      crossLinkPathMap,
      editingId,
      crossLinkSourceId,
      crossLinkPointer,
      selectedCrossLinkId,
      selectedIds.length,
      announce,
    ]
  );

  const activeDragNodeId = dragState?.nodeId ?? draggingRootId;
  const dragPreviewIds = useMemo(
    () => getVisibleDragPreviewIds(doc, activeDragNodeId),
    [doc, activeDragNodeId]
  );

  const canvasWorldContent = useMemo(() => {
    const sharedDragOffset = dragState ? { dx: dragState.dx, dy: dragState.dy } : null;
    const staticBranchPaths: React.ReactElement[] = [];
    const draggedBranchPaths: React.ReactElement[] = [];

    for (const node of Object.values(doc.nodes)) {
      const pLayout = layouts[node.id];
      if (!pLayout || node.collapsed) continue;
      const parentInPreview = dragPreviewIds.has(node.id);
      for (const cid of node.childrenIds) {
        const cLayout = layouts[cid];
        if (!cLayout) continue;
        const path = buildConnectorPath(pLayout, cLayout, doc.connectorStyle, doc.layout);
        const strokeWidth = Math.max(1.8, 3.2 - cLayout.depth * 0.4);
        const childInPreview = dragPreviewIds.has(cid);

        if (parentInPreview && childInPreview) {
          draggedBranchPaths.push(
            <path
              key={`${node.id}-${cid}`}
              d={path}
              fill="none"
              stroke={cLayout.branchColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
          );
        } else {
          const isDetachingTether = Boolean(dragState && cid === dragState.nodeId);
          staticBranchPaths.push(
            <path
              key={`${node.id}-${cid}`}
              d={path}
              fill="none"
              stroke={cLayout.branchColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={isDetachingTether ? "5 5" : undefined}
              opacity={isDetachingTether ? 0.28 : undefined}
            />
          );
        }
      }
    }

    return (
      <>
        {/* Back SVG layer: tree branch connectors + cross-links layered behind nodes */}
        <svg className="mf-svg-layer mf-svg-branches">
          {staticBranchPaths}
          {renderCrossLinkSvgLayer("behind")}
        </svg>

        {Object.values(layouts).map((info: LayoutNodeInfo) => {
          const node = doc.nodes[info.id];
          if (!node) return null;
          const inPreview = dragPreviewIds.has(node.id);
          return (
            <MindMapNodeCard
              key={node.id}
              node={node}
              layout={info}
              colorMode={doc.colorMode || "colorful"}
              getZoomScale={getZoomScale}
              isSelected={selectedIds.includes(node.id)}
              isSoleSelected={selectedIds.length === 1 && selectedIds[0] === node.id}
              isEditing={editingId === node.id}
              isCrossLinkSource={crossLinkSourceId === node.id}
              isCrossLinkMode={Boolean(crossLinkSourceId)}
              isPrimaryRoot={node.id === doc.rootIds[0]}
              isDragging={inPreview}
              isSearchMatch={searchOpen && searchMatchIdSet.has(node.id)}
              isActiveSearchMatch={searchOpen && activeSearchNodeId === node.id}
              uploadingImageCount={uploadingImageCounts[node.id] || 0}
              dragOffset={inPreview && sharedDragOffset ? sharedDragOffset : null}
              onSelect={handleSelectNode}
              onStartEdit={setEditingId}
              onCommitEdit={handleCommitEdit}
              onCancelEdit={handleCancelEdit}
              onUpdateNodeTextDirect={handleUpdateNodeTextDirect}
              onToggleCollapse={handleToggleCollapse}
              onAddChildQuick={handleAddChildQuick}
              onAddSiblingQuick={handleAddSiblingQuick}
              onResizeNode={handleResizeNode}
              onOpenImageLightbox={setLightboxImage}
              onResizeImage={handleResizeImage}
              onUpdateImageProps={handleUpdateImageProps}
              onRemoveImage={handleRemoveImage}
              onDropFilesOnNode={attachFilesToNode}
              onPasteImageInEditor={handlePasteImageInEditor}
              onOpenDrawer={handleOpenDrawerForNode}
              onSizeChange={handleSizeChange}
              onAnnounce={announce}
              onDragNodeStart={handleDragNodeStart}
              onCancelDrag={cancelActiveNodeDrag}
            />
          );
        })}

        {draggedBranchPaths.length > 0 && (
          <svg className="mf-svg-layer mf-svg-drag-preview">
            <g
              transform={
                sharedDragOffset
                  ? `translate(${sharedDragOffset.dx}, ${sharedDragOffset.dy})`
                  : undefined
              }
            >
              {draggedBranchPaths}
            </g>
          </svg>
        )}

        {dragDropHint && (
          <div
            className={
              dragDropHint.indicator.kind === "line"
                ? "mf-drop-indicator-line"
                : dragDropHint.indicator.kind === "detach"
                ? "mf-drop-indicator-detach"
                : "mf-drop-indicator-box"
            }
            style={{
              transform: `translate(${dragDropHint.indicator.x}px, ${dragDropHint.indicator.y}px)`,
              width: `${dragDropHint.indicator.width}px`,
              height: `${dragDropHint.indicator.height}px`,
            }}
          >
            {dragDropHint.indicator.label && (
              <span className="mf-drop-indicator-badge">{dragDropHint.indicator.label}</span>
            )}
          </div>
        )}

        {/* Front SVG layer: cross-link lines layered above all node cards */}
        <svg className="mf-svg-layer mf-svg-crosslinks">
          {renderCrossLinkSvgLayer("above")}
        </svg>
      </>
    );
  }, [
    doc.nodes,
    doc.connectorStyle,
    doc.layout,
    doc.colorMode,
    layouts,
    selectedIds,
    editingId,
    crossLinkSourceId,
    dragState,
    dragPreviewIds,
    dragDropHint,
    searchOpen,
    searchMatchIdSet,
    activeSearchNodeId,
    uploadingImageCounts,
    getZoomScale,
    handleSelectNode,
    handleCommitEdit,
    handleCancelEdit,
    handleUpdateNodeTextDirect,
    handleToggleCollapse,
    handleAddChildQuick,
    handleAddSiblingQuick,
    handleResizeNode,
    handleResizeImage,
    handleUpdateImageProps,
    handleRemoveImage,
    attachFilesToNode,
    handlePasteImageInEditor,
    handleOpenDrawerForNode,
    handleSizeChange,
    announce,
    handleDragNodeStart,
    renderCrossLinkSvgLayer,
  ]);

  return (
    <div className="mf-app">
      <div
        className="mf-app-shell"
        inert={isAppLoading || undefined}
        aria-hidden={isAppLoading || undefined}
        aria-busy={isAppLoading || undefined}
      >
      {saveState === "error" && saveError && !saveErrorDismissed && (
        <div className="mf-save-error-banner" role="alert">
          <div className="mf-save-error-msg">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>
              <strong>{t("canvas.savingFailed")}</strong> {saveError}
            </span>
          </div>
          <div className="mf-save-error-actions">
            <button
              type="button"
              className="mf-chip-btn mf-save-retry-btn"
              onClick={() => void performSave(doc, true)}
            >
              {t("common.retryNow")}
            </button>
            <button
              type="button"
              className="mf-chip-btn mf-save-dismiss-btn"
              onClick={() => setSaveErrorDismissed(true)}
            >
              {t("common.dismiss")}
            </button>
          </div>
        </div>
      )}

      <TopToolbar
        maps={maps}
        activeMapId={doc.id}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        tool={tool}
        layout={doc.layout}
        theme={doc.theme}
        colorMode={doc.colorMode || "colorful"}
        connectorStyle={doc.connectorStyle}
        horizontalGap={doc.horizontalGap ?? DEFAULT_HORIZONTAL_GAP}
        backgroundPattern={doc.backgroundPattern || "dots"}
        isDark={isDark}
        saveState={saveState}
        syncStatus={syncStatusLabel}
        lastSavedTime={lastSavedTime}
        saveError={saveError}
        autoSaveIntervalSec={autoSaveIntervalSec}
        account={account}
        accountLoading={accountLoading}
        accountSigningOut={accountSigningOut}
        onSelectMap={async (id) => {
          const loaded = await loadMapDual(id);
          if (loaded) {
            setMissingNotice(null);
            pendingNewNodeRef.current = null;
            setDoc(loaded);
            setPast([]);
            setFuture([]);
            setSelectedIds([loaded.rootIds[0]]);
            setSelectedCrossLinkId(null);
            setEditingId(null);
            announce(t("toast.loadedMap", { title: loaded.title }));
          } else {
            setMissingNotice({
              title: t("canvas.mapNotFoundTitle"),
              detail: t("canvas.mapNotFoundDetail"),
            });
          }
        }}
        onCreateNewMap={async () => {
          const title = t("canvas.newMapTitle", { num: maps.length + 1 });
          const fresh = createBlankMap(title);
          await performSave(fresh, false);
          pendingNewNodeRef.current = null;
          setDoc(fresh);
          setPast([]);
          setFuture([]);
          setSelectedIds([fresh.rootIds[0]]);
          setSelectedCrossLinkId(null);
          setEditingId(fresh.rootIds[0]);
          await refreshMapList(fresh);
          announce(t("toast.createdMap", { title }));
        }}
        onDeleteCurrentMap={async () => {
          if (maps.length <= 1) {
            const fresh = createInitialMap();
            await deleteMapDual(doc.id);
            await performSave(fresh, false);
            setDoc(fresh);
            setSelectedIds([fresh.rootIds[0]]);
            setSelectedCrossLinkId(null);
            await refreshMapList(fresh);
            announce(t("toast.resetStarterMap"));
            return;
          }
          await deleteMapDual(doc.id);
          const remaining = maps.filter((m) => m.id !== doc.id);
          const next = (remaining[0] && (await loadMapDual(remaining[0].id))) || createInitialMap();
          setDoc(next);
          setSelectedIds([next.rootIds[0]]);
          setSelectedCrossLinkId(null);
          await refreshMapList(next);
          announce(t("toast.deletedMap"));
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSetTool={setTool}
        onAddDetachedRootNode={handleAddDetachedRootNode}
        onChangeLayout={(layout) => commitDoc({ ...doc, layout, updatedAt: new Date().toISOString() })}
        onChangeTheme={(theme) => commitDoc({ ...doc, theme, updatedAt: new Date().toISOString() })}
        onChangeColorMode={(colorMode) => {
          commitDoc({ ...doc, colorMode, updatedAt: new Date().toISOString() });
          const modeLabel =
            colorMode === "colorful"
              ? t("menu.colorModeColorful")
              : colorMode === "custom"
              ? t("menu.colorModeCustom")
              : isDark
              ? t("menu.colorModeContrastDark")
              : t("menu.colorModeContrastLight");
          announce(t("toast.colorMode", { mode: modeLabel }));
        }}
        onChangeConnector={(connectorStyle) =>
          commitDoc({ ...doc, connectorStyle, updatedAt: new Date().toISOString() })
        }
        onChangeHorizontalGap={(horizontalGap) =>
          commitDoc({ ...doc, horizontalGap, updatedAt: new Date().toISOString() })
        }
        onChangeBackgroundPattern={(backgroundPattern) => {
          commitDoc({ ...doc, backgroundPattern, updatedAt: new Date().toISOString() });
          const bgLabel =
            backgroundPattern === "dots"
              ? t("menu.bgDots")
              : backgroundPattern === "grid-sm"
              ? t("menu.bgGridSm")
              : backgroundPattern === "grid-md"
              ? t("menu.bgGridMd")
              : backgroundPattern === "grid-lg"
              ? t("menu.bgGridLg")
              : t("menu.bgPlain");
          announce(t("toast.backgroundChanged", { bg: bgLabel }));
        }}
        onChangeAutoSaveInterval={(sec) => {
          setAutoSaveIntervalSec(sec);
          announce(t("toast.autoSaveIntervalSet", { seconds: sec }));
        }}
        onToggleDarkLight={() => {
          const target = toggleDarkLight();
          announce(
            t("toast.switchedThemeMode", {
              mode: target === "dark" ? t("menu.darkMode") : t("menu.lightMode"),
            })
          );
        }}
        onOpenLlmChat={() => setLlmChatOpen(true)}
        onCloseLlmChat={() => setLlmChatOpen(false)}
        onOpenSearch={() => {
          setSearchOpen(true);
          requestAnimationFrame(() => searchInputRef.current?.focus());
        }}
        onSaveNow={() => {
          void performSave(doc, true);
        }}
        onExportAction={async (fmt) => {
          try {
            if (fmt === "json") exportMapAsJson(doc);
            else if (fmt === "md") exportMapAsMarkdown(doc);
            else if (fmt === "mup") exportMapAsMindMup(doc);
            else if (fmt === "mm") exportMapAsFreeMind(doc);
            else if (fmt === "svg") {
              await exportMapAsSvg(doc, layouts, isDark, { worldEl: canvasWorldRef.current });
            } else if (fmt === "png") {
              await exportMapAsPng(doc, layouts, isDark, { worldEl: canvasWorldRef.current });
            }
            announce(t("toast.exportedAs", { fmt }));
          } catch (err) {
            announce(err instanceof Error ? err.message : t("toast.exportFailed", { fmt }));
          }
        }}
        onImportFile={() => importInputRef.current?.click()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenDonate={() => setDonateModalOpen(true)}
        onOpenTerms={() => setTermsModalOpen(true)}
        onOpenPrivacy={() => setPrivacyModalOpen(true)}
        onOpenAdmin={() => setAdminModalOpen(true)}
        onTidyUp={handleTidyUp}
      />

      <input
        ref={importInputRef}
        type="file"
        accept=".json,.mup,.mm,.md,.markdown,.txt,.html,.htm"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const raw = await file.text();
            const imported = importMapFromFileContent(file.name, raw);
            await performSave(imported, false);
            pendingNewNodeRef.current = null;
            setDoc(imported);
            setPast([]);
            setFuture([]);
            setSelectedIds([imported.rootIds[0]]);
            setSelectedCrossLinkId(null);
            initialFitPendingRef.current = true;
            if (initialFitTimerRef.current) window.clearTimeout(initialFitTimerRef.current);
            initialFitTimerRef.current = window.setTimeout(() => {
              initialFitPendingRef.current = false;
            }, 400);
            await refreshMapList(imported);
            announce(t("toast.importedMap", { title: imported.title }));
          } catch (err) {
            announce(err instanceof Error ? err.message : t("toast.importFailed"));
          }
          e.target.value = "";
        }}
      />

      <div
        className={`mf-workspace${
          containerRect.width > 0 &&
          containerRect.width < MOBILE_SHEET_BREAKPOINT_PX &&
          !editingId &&
          !anyDialogOpen &&
          !dragState &&
          !isMovingNode &&
          !marquee &&
          (selectedIds.length > 0 || Boolean(activeCrossLinkData))
            ? " has-mobile-sheet"
            : ""
        }`}
      >
        <div
          ref={viewportRef}
          className={[
            "mf-canvas-viewport",
            `bg-${doc.backgroundPattern || "dots"}`,
            tool === "hand" ? "tool-hand" : "",
            isPanning ? "is-panning" : "",
            crossLinkSourceId ? "tool-crosslink" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onPointerDownCapture={handleCanvasPointerDownCapture}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUpCapture={handleCanvasPointerEndCapture}
          onPointerCancelCapture={handleCanvasPointerEndCapture}
        >
          <div
            ref={canvasWorldRef}
            className={[
              "mf-canvas-world",
              isSmoothPanning ? "is-smooth-pan" : "",
              isTidying ? "is-tidying" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{
              transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.scale})`,
            }}
          >
            {canvasWorldContent}
          </div>

          {!missingNotice && (doc.rootIds.length === 0 || Object.keys(doc.nodes).length === 0) && (
            <div
              className="mf-canvas-empty-state"
              role="region"
              aria-label={t("canvas.emptyAria")}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <img
                src={lazyBearEmptyUrl}
                alt={t("canvas.emptyAlt")}
                width={180}
                height={180}
                decoding="async"
                className="mf-bear-illustration"
              />
              <h2>{t("canvas.emptyTitle")}</h2>
              <p>{t("canvas.emptyDesc")}</p>
              <div className="mf-canvas-empty-actions">
                <button
                  type="button"
                  className="mf-btn mf-btn-primary"
                  onClick={() => setLlmChatOpen(true)}
                >
                  <Mic size={15} aria-hidden="true" />
                  <span>{t("canvas.askAiBtn")}</span>
                </button>
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={handleAddDetachedRootNode}
                >
                  <PlusSquare size={15} aria-hidden="true" />
                  <span>{t("canvas.addFloatingNode")}</span>
                </button>
              </div>
            </div>
          )}

          {missingNotice && (
            <div
              className="mf-missing-state-overlay"
              role="region"
              aria-label={missingNotice.title}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <img
                src={lazyBear404Url}
                alt={t("canvas.notFoundAlt")}
                width={168}
                height={168}
                decoding="async"
                className="mf-bear-illustration"
              />
              <h2>{missingNotice.title}</h2>
              <p>{missingNotice.detail}</p>
              <div className="mf-canvas-empty-actions">
                <button
                  type="button"
                  className="mf-btn mf-btn-primary"
                  onClick={() => {
                    if (missingNotice.isRoute404 && typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/");
                    }
                    setMissingNotice(null);
                  }}
                >
                  <span>{t("canvas.backToWorkspace")}</span>
                </button>
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={async () => {
                    const title = t("canvas.newMapTitle", { num: maps.length + 1 });
                    const fresh = createBlankMap(title);
                    await performSave(fresh, false);
                    pendingNewNodeRef.current = null;
                    setDoc(fresh);
                    setPast([]);
                    setFuture([]);
                    setSelectedIds([fresh.rootIds[0]]);
                    setSelectedCrossLinkId(null);
                    setEditingId(fresh.rootIds[0]);
                    await refreshMapList(fresh);
                    if (missingNotice.isRoute404 && typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/");
                    }
                    setMissingNotice(null);
                    announce(t("toast.createdMap", { title }));
                  }}
                >
                  <PlusSquare size={15} aria-hidden="true" />
                  <span>{t("menu.newMap")}</span>
                </button>
              </div>
            </div>
          )}

          {crossLinkSourceId && doc.nodes[crossLinkSourceId] && (
            <div
              className="mf-crosslink-mode-banner"
              role="status"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span>
                {t("canvas.crossLinkBanner")}{" "}
                <strong>“{getNodeShortLabel(doc.nodes[crossLinkSourceId])}”</strong>
              </span>
              <button
                type="button"
                className="mf-chip-btn"
                onClick={() => {
                  setCrossLinkSourceId(null);
                  announce(t("toast.crossLinkCanceled"));
                }}
              >
                {t("canvas.cancelEsc")}
              </button>
            </div>
          )}

          {!editingId && !anyDialogOpen && activeCrossLinkData && (
            <FloatingCrossLinkToolbar
              crossLink={activeCrossLinkData.crossLink}
              anchorPoint={activeCrossLinkData.anchorPoint}
              viewport={viewport}
              containerRect={containerRect}
              initialEditOpen={autoEditCrossLinkId === activeCrossLinkData.crossLink.id}
              onClearInitialEdit={() => setAutoEditCrossLinkId(null)}
              onUpdateCrossLink={(patch) =>
                updateCrossLink(activeCrossLinkData.crossLink.id, patch)
              }
              onDeleteCrossLink={() => deleteCrossLink(activeCrossLinkData.crossLink.id)}
              onDeselect={() => {
                setSelectedCrossLinkId(null);
                setAutoEditCrossLinkId(null);
              }}
              onActivePopoverLockChange={handleActivePopoverLockChange}
            />
          )}

          {!editingId && !anyDialogOpen && !dragState && !isMovingNode && !marquee && selectedIds.length > 0 && (
            <FloatingNodeToolbar
              selectedNodes={selectedIds
                .map((id) => doc.nodes[id])
                .filter((n): n is MindMapNode => Boolean(n))}
              totalVisibleCount={Object.keys(layouts).length}
              anchorLayout={layouts[primarySelectedId]}
              colorMode={doc.colorMode || "colorful"}
              viewport={viewport}
              containerRect={containerRect}
              onClearMultiSelect={() => setSelectedIds([primarySelectedId])}
              onAddChild={handleAddChildNode}
              onAddSibling={() => handleAddSiblingNode("below")}
              onInsertParent={handleInsertParentNode}
              moveCapabilities={primaryMoveCapabilities}
              onMoveNode={handleMoveNode}
              onSetColors={(colors) => commitDoc(setNodesColor(doc, selectedIds, colors))}
              onResetColors={() => {
                commitDoc(resetNodesColor(doc, selectedIds));
                announce(t("toast.resetColorsDefault"));
              }}
              onSetFontSize={(size) => {
                if (size === "reset") {
                  commitDoc(adjustFontSize(doc, selectedIds, "reset"));
                } else {
                  commitDoc(
                    updateNodesStyle(doc, selectedIds, (n) => {
                      n.style = { ...(n.style || {}), fontSize: size };
                    })
                  );
                }
              }}
              onSetShape={(sh) => commitDoc(setNodesShape(doc, selectedIds, sh))}
              onResizeNodes={(dims) => {
                commitDoc(resizeNodesBatch(doc, selectedIds, dims));
                announce(dims === "auto" ? t("toast.resetNodeSizeAuto") : t("toast.resizedNodes"));
              }}
              onSetAlign={(al) => commitDoc(setNodesAlign(doc, selectedIds, al))}
              onToggleFormatting={(wrapper) =>
                commitDoc(toggleBatchFormatting(doc, selectedIds, wrapper))
              }
              onToggleAllTasks={(checked) => {
                commitDoc(toggleAllTasksInNodes(doc, selectedIds, checked));
                announce(checked ? t("toast.checkedAllTasks") : t("toast.uncheckedAllTasks"));
              }}
              onAddTaskItem={() => {
                commitDoc(
                  updateNodesStyle(doc, selectedIds, (n) => {
                    n.text = `${n.text.trimEnd()}\n- [ ] New task`;
                  })
                );
              }}
              onOpenImagePicker={() => setImageModalOpen(true)}
              onUpdatePhotoProps={(patch) =>
                commitDoc(updateBatchPhotoProps(doc, selectedIds, patch))
              }
              onOpenPhotoLightbox={setLightboxImage}
              onRemovePhotos={() => {
                commitDoc(removeAllPhotosFromNodes(doc, selectedIds));
                announce(t("toast.removedPhotosSelection"));
              }}
              onOpenLlmChat={() => setLlmChatOpen(true)}
              onOpenDrawer={(section?: "notes" | "attachments") => {
                setDrawerFocusSection(section ?? null);
                setDrawerFocusNonce((n) => n + 1);
                setDrawerOpen(true);
              }}
              onToggleStickers={() => {
                setStylePopoverOpen(false);
                setStickerPopoverOpen((o) => !o);
              }}
              isCrossLinkMode={Boolean(crossLinkSourceId)}
              onToggleCrossLink={handleToggleCrossLinkMode}
              onDetachNodes={handleDetachSelectedNodes}
              onBatchCollapse={(collapsed) => {
                commitDoc(setBatchCollapse(doc, selectedIds, collapsed), false);
                announce(collapsed ? t("toast.collapsedBranches") : t("toast.expandedBranches"));
              }}
              onDuplicateNodes={() => {
                const { doc: next, newIds } = duplicateNodes(doc, selectedIds);
                commitDoc(next);
                if (newIds.length > 0) setSelectedIds(newIds);
                announce(t("toast.duplicatedNodes", { count: selectedIds.length }));
              }}
              onDeleteNodes={() => {
                const { doc: next, nextSelectedId } = deleteNodes(doc, selectedIds);
                commitDoc(next);
                if (nextSelectedId) setSelectedIds([nextSelectedId]);
                announce(t("toast.deletedSelected"));
              }}
              onActivePopoverLockChange={handleActivePopoverLockChange}
            />
          )}

          {marquee && (
            <div
              className="mf-marquee"
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
              }}
            />
          )}
        </div>

        {drawerOpen && primaryNode && (
          <NodeSideDrawer
            node={primaryNode}
            focusSection={drawerFocusSection}
            focusNonce={drawerFocusNonce}
            onClose={() => {
              setDrawerOpen(false);
              setDrawerFocusSection(null);
            }}
            onUpdateText={(id, text) =>
              commitDoc(
                updateNodesStyle(doc, [id], (n) => {
                  n.text = text;
                }),
                false
              )
            }
            onUpdateNotes={(id, notes) =>
              commitDoc(
                updateNodesStyle(doc, [id], (n) => {
                  n.notes = notes;
                }),
                false
              )
            }
            onRemoveImage={(nodeId, imgId) =>
              commitDoc(
                updateNodesStyle(doc, [nodeId], (n) => {
                  n.images = (n.images || []).filter((i) => i.id !== imgId);
                })
              )
            }
            onUploadAttachment={(nodeId, files) => attachFilesToNode(nodeId, files)}
            onRemoveAttachment={(nodeId, attId) =>
              commitDoc(
                updateNodesStyle(doc, [nodeId], (n) => {
                  n.attachments = (n.attachments || []).filter((a) => a.id !== attId);
                })
              )
            }
            onOpenImagePicker={() => setImageModalOpen(true)}
          />
        )}

        <LlmAssistantDrawer
          open={llmChatOpen}
          doc={doc}
          selectedIds={selectedIds}
          primarySelectedId={primarySelectedId}
          account={account}
          onToggleOpen={() => setLlmChatOpen((o) => !o)}
          onClose={() => setLlmChatOpen(false)}
          onApplyDocChange={(nextDoc, focusNodeId) => {
            commitDoc(nextDoc);
            if (focusNodeId && nextDoc.nodes[focusNodeId]) {
              setSelectedIds([focusNodeId]);
            }
          }}
          onFocusNode={(nodeId) => {
            if (!doc.nodes[nodeId]) return;
            setSelectedIds([nodeId]);
            const panelW = llmChatOpen ? Math.min(420, containerRect.width * 0.94) : 0;
            centerOnNode(nodeId, panelW);
          }}
          onOpenClassicMarkdownPaste={handleTriggerSubtreeModal}
          onOpenAuth={() => setAuthModalOpen(true)}
          onRefreshAccount={refreshAccount}
          onRequestQuotaIncrease={(kind) => {
            if (!account.authenticated) {
              setAuthModalOpen(true);
              announce(t("toast.signInQuotaOrByok"));
              return;
            }
            announce(
              kind === "ai"
                ? t("toast.aiQuotaReached")
                : t("toast.uploadQuotaReached")
            );
          }}
          onAnnounce={announce}
        />
      </div>

      {/* Floating Style Popover (Shift+Space) */}
      {stylePopoverOpen &&
        (() => {
          const useCustom = doc.colorMode === "custom";
          const isPrimaryRoot = primaryNode?.parentId === null;
          const rawStyleFill = primaryNode?.style?.color;
          const isNoFillActive =
            (useCustom && rawStyleFill === "none") ||
            (!isPrimaryRoot && (!useCustom || !rawStyleFill));
          const safeFillInput =
            !isNoFillActive &&
            rawStyleFill &&
            rawStyleFill !== "none" &&
            /^#[0-9a-f]{6}$/i.test(rawStyleFill)
              ? rawStyleFill
              : layouts[primarySelectedId]?.branchColor || "#2563eb";
          const rawBorder =
            primaryNode?.style?.borderColor ||
            layouts[primarySelectedId]?.branchColor ||
            "#2563eb";
          const safeBorderInput = /^#[0-9a-f]{6}$/i.test(rawBorder) ? rawBorder : "#2563eb";
          return (
            <div className="mf-floating-popover" role="region" aria-label={t("canvas.stylePopoverAria")}>
              <div style={{ fontWeight: 650, fontSize: "0.86rem" }}>{t("canvas.nodeStyleTitle")}</div>
              <div className="mf-swatch-grid mf-swatch-grid-fill">
                <button
                  type="button"
                  className={`mf-swatch mf-swatch-no-fill ${isNoFillActive ? "is-selected" : ""}`}
                  aria-label={t("canvas.noFill")}
                  aria-pressed={isNoFillActive}
                  title={t("canvas.noFill")}
                  onClick={() => commitDoc(setNodesColor(doc, selectedIds, { color: "none" }))}
                />
                {NODE_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`mf-swatch ${
                      !isNoFillActive && rawStyleFill?.toLowerCase() === swatch.toLowerCase()
                        ? "is-selected"
                        : ""
                    }`}
                    aria-label={t("canvas.setColor", { color: swatch })}
                    style={{ background: swatch }}
                    onClick={() =>
                      commitDoc(
                        setNodesColor(doc, selectedIds, {
                          color: swatch,
                          borderColor: swatch,
                          textColor: getContrastTextColor(swatch),
                        })
                      )
                    }
                  />
                ))}
              </div>
              <div className="mf-color-inputs-row">
                <label>
                  <span>{t("canvas.fill")}</span>
                  <input
                    type="color"
                    value={safeFillInput}
                    onChange={(e) =>
                      commitDoc(
                        setNodesColor(doc, selectedIds, {
                          color: e.target.value,
                          textColor: getContrastTextColor(e.target.value),
                        })
                      )
                    }
                  />
                </label>
                <label>
                  <span>{t("canvas.border")}</span>
                  <input
                    type="color"
                    value={safeBorderInput}
                    onChange={(e) =>
                      commitDoc(setNodesColor(doc, selectedIds, { borderColor: e.target.value }))
                    }
                  />
                </label>
                <label>
                  <span>{t("canvas.text")}</span>
                  <input
                    type="color"
                    value={primaryNode?.style?.textColor || "#0f172a"}
                    onChange={(e) =>
                      commitDoc(setNodesColor(doc, selectedIds, { textColor: e.target.value }))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="mf-chip-btn"
                  onClick={() => commitDoc(resetNodesColor(doc, selectedIds))}
                >
                  {t("common.auto")}
                </button>
              </div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
                {(["rounded", "card", "underline", "cloud"] as NodeShape[]).map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    className="mf-chip-btn"
                    onClick={() => commitDoc(setNodesShape(doc, selectedIds, sh))}
                  >
                    {sh === "rounded"
                      ? t("canvas.shapeRounded")
                      : sh === "card"
                      ? t("canvas.shapeCard")
                      : sh === "underline"
                      ? t("canvas.shapeUnderline")
                      : t("canvas.shapeCloud")}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

      {/* Floating Stickers Popover (Shift+S) */}
      {stickerPopoverOpen && (
        <div className="mf-floating-popover" role="region" aria-label={t("canvas.stickersPopoverAria")}>
          <div style={{ fontWeight: 650, fontSize: "0.86rem", marginBottom: 8 }}>
            {t("canvas.stickersTitle")}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {STICKER_PRESETS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="mf-btn"
                style={{ fontSize: "1.1rem" }}
                onClick={() =>
                  commitDoc(
                    updateNodesStyle(doc, selectedIds, (n) => {
                      const cur = n.stickers || [];
                      n.stickers = cur.includes(emoji)
                        ? cur.filter((s) => s !== emoji)
                        : [...cur, emoji];
                    })
                  )
                }
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search Bar & Paginated Side Results Panel (Ctrl+F) */}
      {searchOpen && (
        <>
          <div
            className="mf-search-bar"
            role="search"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <label htmlFor="mf-search-input" className="sr-only">
              {t("search.inputLabel")}
            </label>
            <Search size={15} className="mf-search-icon" aria-hidden="true" />
            <input
              id="mf-search-input"
              ref={searchInputRef}
              type="search"
              placeholder={t("search.placeholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setSearchOpen(false);
                } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
                  e.preventDefault();
                  e.currentTarget.select();
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) {
                    return;
                  }
                  stepSearchMatch(e.shiftKey ? -1 : 1);
                }
              }}
            />
            <span className="mf-search-index-badge" aria-live="polite">
              {formatSearchIndexBadge(activeSearchIndex, searchMatches.length)}
            </span>
            <button
              type="button"
              className="mf-btn mf-search-nav-btn"
              aria-label={t("search.prevTitle")}
              title={t("search.prevTitle")}
              disabled={searchMatches.length === 0}
              onClick={() => stepSearchMatch(-1)}
            >
              <ChevronUp size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="mf-btn mf-search-nav-btn"
              aria-label={t("search.nextTitle")}
              title={t("search.nextTitle")}
              disabled={searchMatches.length === 0}
              onClick={() => stepSearchMatch(1)}
            >
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="mf-btn mf-search-nav-btn"
              aria-label={t("search.closeTitle")}
              title={t("search.closeTitle")}
              onClick={() => setSearchOpen(false)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          {searchQuery.trim().length > 0 && (
            <SearchResultsPanel
              query={searchQuery}
              matches={searchMatches}
              activeIndex={activeSearchIndex}
              page={searchPage}
              onPageChange={setSearchPage}
              onSelectMatch={focusSearchMatch}
              onClose={() => setSearchOpen(false)}
            />
          )}
        </>
      )}

      {/* Bottom Zoom & Outline Level HUD */}
      <div className="mf-bottom-hud">
        <button
          type="button"
          className="mf-btn"
          aria-label={t("hud.zoomOut")}
          onClick={() =>
            setViewport((v) =>
              clampWithCurrentBounds({ ...v, scale: Math.max(0.2, v.scale - 0.15) })
            )
          }
        >
          <ZoomOut size={17} aria-hidden="true" />
        </button>
        <span className="mf-hud-zoom">{Math.round(viewport.scale * 100)}%</span>
        <button
          type="button"
          className="mf-btn"
          aria-label={t("hud.zoomIn")}
          onClick={() =>
            setViewport((v) =>
              clampWithCurrentBounds({ ...v, scale: Math.min(2.6, v.scale + 0.15) })
            )
          }
        >
          <ZoomIn size={17} aria-hidden="true" />
        </button>
        <span className="mf-hud-sep" aria-hidden="true" />
        <button type="button" className="mf-btn" title={t("hud.recenterTitle")} aria-label={t("hud.recenterTitle")} onClick={recenterView}>
          <Crosshair size={17} aria-hidden="true" />
        </button>
        <button type="button" className="mf-btn" title={t("hud.zoomFitTitle")} aria-label={t("hud.zoomFitTitle")} onClick={zoomToFit}>
          <Maximize2 size={17} aria-hidden="true" />
        </button>
        <span className="mf-hud-sep" aria-hidden="true" />
        <div className="mf-level-menu">
          <button
            type="button"
            className="mf-btn"
            aria-haspopup="menu"
            title={t("hud.expandLevelTitle")}
            onClick={() => collapseMapToLevel(1)}
          >
            <Minimize2 size={17} aria-hidden="true" /> {t("hud.expandLevel")}
          </button>
          <div className="mf-level-menu-list" role="menu" aria-label={t("hud.collapseToLevelAria")}>
            {levelOptions.map((lvl) => (
              <button
                key={lvl}
                type="button"
                role="menuitem"
                className="mf-level-menu-item"
                onClick={() => collapseMapToLevel(lvl)}
              >
                {t("hud.levelItem", { level: lvl })}
                {lvl <= 9 ? <kbd>Alt+{lvl}</kbd> : null}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              className="mf-level-menu-item"
              onClick={expandAll}
            >
              {t("hud.expandAll")} <kbd>Alt+0</kbd>
            </button>
          </div>
        </div>
      </div>

      {/* Live region & Toast */}
      <p role="status" className="sr-only">
        {liveStatus}
      </p>

      {toast && (
        <div className="mf-toast">
          <span>{toast.msg}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="mf-chip-btn"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      <GuestOnboardingCoach
        open={onboardingOpen}
        onDismiss={dismissOnboarding}
        onOpenAllShortcuts={() => setShortcutsOpen(true)}
        onOpenTerms={() => setTermsModalOpen(true)}
      />

      {/* Native Top-Layer <dialog> Modals */}
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onReplayTour={replayOnboarding}
      />
      <ImagePickerModal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        onUploadFiles={(files) => attachFilesToNode(primarySelectedId, files)}
        onAddImageUrl={(url, caption) => {
          commitDoc(
            updateNodesStyle(doc, [primarySelectedId], (n) => {
              n.images = [
                ...(n.images || []),
                { id: makeId("img"), url, name: caption || "image", width: 210, caption },
              ];
            })
          );
          announce(t("toast.addedImageUrl"));
        }}
      />
      <SubtreePasteModal
        open={subtreeModalOpen}
        onClose={() => setSubtreeModalOpen(false)}
        initialMarkdown={subtreePrefill}
        onConfirm={(md) => {
          const branches = parseMarkdownToSubtree(md);
          const { doc: nextDoc, firstAddedId } = insertSubtreeBranches(
            doc,
            primarySelectedId,
            branches
          );
          commitDoc(nextDoc);
          if (firstAddedId) setSelectedIds([firstAddedId]);
          announce(t("toast.insertedBranches", { count: branches.length }));
        }}
      />
      <ImageLightboxModal image={lightboxImage} onClose={() => setLightboxImage(null)} />
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        account={account}
        onRefreshAccount={refreshAccount}
        onSignInDevUser={signInDevUser}
        onSignOut={signOut}
        onOpenDonate={() => setDonateModalOpen(true)}
        onOpenTerms={() => setTermsModalOpen(true)}
        onOpenPrivacy={() => setPrivacyModalOpen(true)}
        onOpenAdmin={() => setAdminModalOpen(true)}
        onAnnounce={announce}
      />
      <DonateModal
        open={donateModalOpen}
        onClose={() => setDonateModalOpen(false)}
      />
      <TermsModal
        open={termsModalOpen}
        onClose={() => setTermsModalOpen(false)}
        onOpenPrivacy={() => {
          setTermsModalOpen(false);
          setPrivacyModalOpen(true);
        }}
      />
      <PrivacyModal
        open={privacyModalOpen}
        onClose={() => setPrivacyModalOpen(false)}
        onOpenTerms={() => {
          setPrivacyModalOpen(false);
          setTermsModalOpen(true);
        }}
      />
      {account.isAdmin && (
        <AdminDashboardModal
          open={adminModalOpen}
          onClose={() => setAdminModalOpen(false)}
          onRefreshAccount={refreshAccount}
          onAnnounce={announce}
        />
      )}
      </div>
      {isAppLoading && (
        <div
          className="mf-app-loading-overlay"
          role="status"
          aria-live="polite"
          aria-busy="true"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div className="mf-app-loading-card">
            <img
              src={lazyBear404Url}
              alt={t("canvas.loadingIllustrationAlt")}
              width={156}
              height={156}
              decoding="async"
              fetchPriority="high"
              className="mf-bear-illustration"
            />
            <h2>{t("canvas.loadingWorkspaceTitle")}</h2>
            <p className="mf-app-loading-status">
              <LoadingSpinner size={18} />
              <span>
                {accountLoading
                  ? t("canvas.loadingAccountDetail")
                  : t("canvas.loadingNodesDetail")}
              </span>
            </p>
          </div>
        </div>
      )}
      <Analytics />
    </div>
  );
}

export default App;
