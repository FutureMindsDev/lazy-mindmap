export const MIN_ZOOM_SCALE = 0.2;
export const MAX_ZOOM_SCALE = 2.6;
export const ZOOM_SENSITIVITY = 0.00495;
export const ZOOM_MAX_STEP = 60;
export const LONG_PRESS_DURATION_MS = 450;
export const LONG_PRESS_MOVE_SLOP_PX = 6;
export const MOBILE_SHEET_BREAKPOINT_PX = 768;

export interface Point2D {
  x: number;
  y: number;
}

export interface PinchFrame {
  midpoint: Point2D;
  distance: number;
}

export interface ViewportState {
  x: number;
  y: number;
  scale: number;
}

/**
 * Computes the midpoint and Euclidean distance between two active pointers.
 */
export function getTwoPointerMetrics(p1: Point2D, p2: Point2D): PinchFrame {
  return {
    midpoint: {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2,
    },
    distance: Math.hypot(p2.x - p1.x, p2.y - p1.y),
  };
}

/**
 * Smooth damped exponential zoom factor matching AGENTS.md §2.4.
 */
export function computeDampedZoomFactor(
  delta: number,
  sensitivity = ZOOM_SENSITIVITY,
  maxStep = ZOOM_MAX_STEP
): number {
  const clamped = Math.max(-maxStep, Math.min(maxStep, delta));
  return Math.exp(clamped * sensitivity);
}

/**
 * Updates viewport pan + scale for a 2-pointer pinch-and-pan frame while keeping
 * the world point under the previous midpoint aligned with the next midpoint.
 */
export function applyPinchAndPanTransform(
  viewport: ViewportState,
  prev: PinchFrame,
  next: PinchFrame,
  containerOrigin: Point2D = { x: 0, y: 0 },
  opts?: {
    sensitivity?: number;
    minScale?: number;
    maxScale?: number;
    maxStep?: number;
  }
): ViewportState {
  const sensitivity = opts?.sensitivity ?? ZOOM_SENSITIVITY;
  const minScale = opts?.minScale ?? MIN_ZOOM_SCALE;
  const maxScale = opts?.maxScale ?? MAX_ZOOM_SCALE;
  const maxStep = opts?.maxStep ?? ZOOM_MAX_STEP;

  const prevLocalX = prev.midpoint.x - containerOrigin.x;
  const prevLocalY = prev.midpoint.y - containerOrigin.y;
  const nextLocalX = next.midpoint.x - containerOrigin.x;
  const nextLocalY = next.midpoint.y - containerOrigin.y;

  const safeScale = viewport.scale > 0 ? viewport.scale : 1;
  const worldX = (prevLocalX - viewport.x) / safeScale;
  const worldY = (prevLocalY - viewport.y) / safeScale;

  const distanceDelta =
    prev.distance > 0 && next.distance > 0 ? next.distance - prev.distance : 0;
  const factor = computeDampedZoomFactor(distanceDelta, sensitivity, maxStep);
  const nextScale = Math.min(maxScale, Math.max(minScale, safeScale * factor));

  return {
    x: nextLocalX - worldX * nextScale,
    y: nextLocalY - worldY * nextScale,
    scale: nextScale,
  };
}

/**
 * Returns true when pointer movement exceeds the tap/long-press slop threshold.
 */
export function hasExceededSlop(
  start: Point2D,
  current: Point2D,
  slopPx = LONG_PRESS_MOVE_SLOP_PX
): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) > slopPx;
}

/**
 * Returns true for touch or pen/stylus pointers.
 */
export function isTouchOrPenPointer(pointerType: string | undefined): boolean {
  return pointerType === "touch" || pointerType === "pen";
}

/**
 * Estimates mobile virtual keyboard inset height from window.visualViewport.
 */
export function computeKeyboardInset(
  windowInnerHeight: number,
  visualViewport?: { height: number; offsetTop: number } | null,
  minThreshold = 60
): number {
  if (!visualViewport) return 0;
  const inset = Math.max(
    0,
    Math.round(windowInnerHeight - (visualViewport.height + visualViewport.offsetTop))
  );
  return inset > minThreshold ? inset : 0;
}

/**
 * Computes the vertical pan delta needed to keep an active node editor visible
 * above the mobile soft keyboard without pushing its top edge out of view.
 */
export function computeNodeKeyboardPanOffset(
  nodeScreenTop: number,
  nodeScreenBottom: number,
  visibleTop: number,
  visibleBottom: number,
  padding = 16
): number {
  if (nodeScreenBottom > visibleBottom - padding) {
    const desired = visibleBottom - padding - nodeScreenBottom;
    const minDelta = visibleTop + padding - nodeScreenTop;
    return Math.max(minDelta, desired);
  }
  if (nodeScreenTop < visibleTop + padding) {
    return visibleTop + padding - nodeScreenTop;
  }
  return 0;
}

export interface SelectedNodeClickEditParams {
  wasSoleSelected: boolean;
  isEditing: boolean;
  isCrossLinkMode: boolean;
  hasModifierKey: boolean;
  hitInteractiveControl: boolean;
  moved: boolean;
  cancelled: boolean;
  longPressTriggered: boolean;
}

/**
 * Returns true when clicking/tapping an already solely-selected node should enter
 * inline edit mode (no drag, modifier, cancel, long-press, cross-link, or child control hit).
 */
export function shouldEnterEditOnSelectedClick(params: SelectedNodeClickEditParams): boolean {
  return (
    params.wasSoleSelected &&
    !params.isEditing &&
    !params.isCrossLinkMode &&
    !params.hasModifierKey &&
    !params.hitInteractiveControl &&
    !params.moved &&
    !params.cancelled &&
    !params.longPressTriggered
  );
}

export type NodeResizeSide = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const NODE_MIN_WIDTH = 120;
export const NODE_MAX_WIDTH = 860;
export const NODE_MIN_HEIGHT = 42;
export const NODE_MAX_HEIGHT = 800;

export interface NodeResizeDeltaParams {
  side: NodeResizeSide;
  startWidth: number;
  startHeight: number;
  deltaX: number;
  deltaY: number;
  zoomScale: number;
}

/**
 * Computes clamped width and/or minHeight when resizing a node card from any of its borders or corners.
 */
export function computeResizedNodeDimensions(
  params: NodeResizeDeltaParams
): { width?: number; minHeight?: number } {
  const scale = Math.max(0.2, params.zoomScale);
  const dx = params.deltaX / scale;
  const dy = params.deltaY / scale;
  const patch: { width?: number; minHeight?: number } = {};

  if (params.side.includes("e")) {
    patch.width = Math.max(
      NODE_MIN_WIDTH,
      Math.min(NODE_MAX_WIDTH, Math.round(params.startWidth + dx))
    );
  } else if (params.side.includes("w")) {
    patch.width = Math.max(
      NODE_MIN_WIDTH,
      Math.min(NODE_MAX_WIDTH, Math.round(params.startWidth - dx))
    );
  }

  if (params.side.includes("s")) {
    patch.minHeight = Math.max(
      NODE_MIN_HEIGHT,
      Math.min(NODE_MAX_HEIGHT, Math.round(params.startHeight + dy))
    );
  } else if (params.side.includes("n")) {
    patch.minHeight = Math.max(
      NODE_MIN_HEIGHT,
      Math.min(NODE_MAX_HEIGHT, Math.round(params.startHeight - dy))
    );
  }

  return patch;
}

/**
 * Returns true when a primary pointerdown on a node card should initiate node dragging
 * (not additive multi-select, and not targeting a nested interactive control or photo).
 */
export function shouldStartNodeDrag(params: {
  additive: boolean;
  hitControl: boolean;
  hitImage: boolean;
}): boolean {
  return !params.additive && !params.hitControl && !params.hitImage;
}
