import type {
  ConnectorStyle,
  CrossLinkLayer,
  LayoutMode,
  LayoutNodeInfo,
  MindMapDocument,
  MindMapNode,
} from "../types/mindmap";
import { MIND_THEMES } from "./themes";

export type SizeMap = Record<string, { width: number; height: number }>;

export const DEFAULT_HORIZONTAL_GAP = 80;
export const MIN_HORIZONTAL_GAP = 36;
export const MAX_HORIZONTAL_GAP = 260;
export const DEFAULT_NODE_MIN_WIDTH = 120;
export const DEFAULT_NODE_MAX_WIDTH = 380;
export const ROOT_TREE_GAP = 64;
export const TIDY_GRID_SIZE = 24;
export const TIDY_ROOT_GAP = 72;
const V_GAP = 22;
const ROOT_GAP_Y = 96;

function estimateNodeSize(node: MindMapNode, measuredSizes?: SizeMap): { width: number; height: number } {
  const measured = measuredSizes?.[node.id];
  if (measured && measured.width > 20 && measured.height > 20) {
    return {
      width: Math.max(measured.width, node.style?.width || 0),
      height: Math.max(measured.height, node.style?.minHeight || 0),
    };
  }

  const lines = (node.text || "").split("\n");
  const maxChars = Math.max(10, ...lines.map((l) => l.length));
  const hasCode = /```/.test(node.text);
  const hasBlockMath = /\$\$|\\\[|\\begin\{/.test(node.text);
  const hasTable = /\|.+\|/.test(node.text);
  const hasImage = (node.images?.length ?? 0) > 0;

  let width = Math.min(DEFAULT_NODE_MAX_WIDTH, Math.max(DEFAULT_NODE_MIN_WIDTH, maxChars * 8 + 38));
  if (hasCode || hasTable) width = Math.max(width, 280);
  if (hasImage) {
    const imgW = Math.max(...(node.images || []).map((i) => i.width || 180));
    width = Math.max(width, Math.min(DEFAULT_NODE_MAX_WIDTH, imgW + 28));
  }
  if (node.style?.width) {
    width = node.style.width;
  }

  let height = Math.max(44, lines.length * 22 + 22);
  if (hasBlockMath) height += 26;
  if (hasCode) height += 36;
  if (hasImage) height += 110;
  if ((node.stickers?.length ?? 0) > 0) height += 6;
  if (node.style?.minHeight) {
    height = Math.max(height, node.style.minHeight);
  }

  return { width, height };
}

function getVisibleChildren(doc: MindMapDocument, node: MindMapNode): MindMapNode[] {
  if (node.collapsed) return [];
  return node.childrenIds
    .map((id) => doc.nodes[id])
    .filter((child): child is MindMapNode => Boolean(child));
}

export function measureSubtreeSpanHorizontal(
  doc: MindMapDocument,
  nodeId: string,
  measuredSizes?: SizeMap
): number {
  const node = doc.nodes[nodeId];
  if (!node) return 44;
  const selfSize = estimateNodeSize(node, measuredSizes);
  const children = getVisibleChildren(doc, node);
  if (children.length === 0) return selfSize.height;

  const childrenTotal =
    children.reduce(
      (sum, child) => sum + measureSubtreeSpanHorizontal(doc, child.id, measuredSizes),
      0
    ) +
    V_GAP * (children.length - 1);

  return Math.max(selfSize.height, childrenTotal);
}

function measureSubtreeSpanVertical(
  doc: MindMapDocument,
  nodeId: string,
  siblingGap: number,
  measuredSizes?: SizeMap
): number {
  const node = doc.nodes[nodeId];
  if (!node) return 140;
  const selfSize = estimateNodeSize(node, measuredSizes);
  const children = getVisibleChildren(doc, node);
  if (children.length === 0) return selfSize.width;

  const childrenTotal =
    children.reduce(
      (sum, child) => sum + measureSubtreeSpanVertical(doc, child.id, siblingGap, measuredSizes),
      0
    ) +
    siblingGap * (children.length - 1);

  return Math.max(selfSize.width, childrenTotal);
}

interface RectBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface TreeBox extends RectBox {
  rootId: string;
  nodeIds: string[];
  nodeBoxes: RectBox[];
}

function boxesOverlap(a: RectBox, b: RectBox, pad: number): boolean {
  return (
    a.minX < b.maxX + pad &&
    a.maxX + pad > b.minX &&
    a.minY < b.maxY + pad &&
    a.maxY + pad > b.minY
  );
}

/**
 * Automatically shifts subsequent detached root trees so nodes from separate mind maps
 * never collide with each other, while allowing detached roots to sit freely in open
 * whitespace pockets around or above another tree without coarse bounding-box walls.
 */
export function resolveOverlappingRootTrees(
  rootIds: string[],
  result: Record<string, LayoutNodeInfo>,
  gap = ROOT_TREE_GAP
): void {
  if (rootIds.length <= 1) return;

  const byRoot = new Map<string, LayoutNodeInfo[]>();
  for (const info of Object.values(result)) {
    const list = byRoot.get(info.rootId);
    if (list) list.push(info);
    else byRoot.set(info.rootId, [info]);
  }

  const trees: TreeBox[] = [];
  for (const rootId of rootIds) {
    const nodes = byRoot.get(rootId);
    if (!nodes || nodes.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const nodeIds: string[] = [];
    const nodeBoxes: RectBox[] = [];
    for (const n of nodes) {
      nodeIds.push(n.id);
      const box: RectBox = {
        minX: n.x,
        minY: n.y,
        maxX: n.x + n.width,
        maxY: n.y + n.height,
      };
      nodeBoxes.push(box);
      if (box.minX < minX) minX = box.minX;
      if (box.minY < minY) minY = box.minY;
      if (box.maxX > maxX) maxX = box.maxX;
      if (box.maxY > maxY) maxY = box.maxY;
    }
    trees.push({ rootId, nodeIds, nodeBoxes, minX, minY, maxX, maxY });
  }

  if (trees.length <= 1) return;

  const placedTrees: TreeBox[] = [trees[0]];

  const findFirstCollision = (
    tree: TreeBox,
    dx: number,
    dy: number
  ): { placedTree: TreeBox; placedNode: RectBox; movingNode: RectBox } | null => {
    const shiftedOuter: RectBox = {
      minX: tree.minX + dx,
      minY: tree.minY + dy,
      maxX: tree.maxX + dx,
      maxY: tree.maxY + dy,
    };
    for (const placed of placedTrees) {
      if (!boxesOverlap(shiftedOuter, placed, gap)) continue;
      for (const nb of tree.nodeBoxes) {
        const shiftedNb: RectBox = {
          minX: nb.minX + dx,
          minY: nb.minY + dy,
          maxX: nb.maxX + dx,
          maxY: nb.maxY + dy,
        };
        for (const pb of placed.nodeBoxes) {
          if (boxesOverlap(shiftedNb, pb, gap)) {
            return { placedTree: placed, placedNode: pb, movingNode: nb };
          }
        }
      }
    }
    return null;
  };

  const commitShift = (tree: TreeBox, dx: number, dy: number) => {
    if (dx !== 0 || dy !== 0) {
      for (const nid of tree.nodeIds) {
        const info = result[nid];
        if (info) {
          info.x += dx;
          info.y += dy;
        }
      }
    }
    placedTrees.push({
      rootId: tree.rootId,
      nodeIds: tree.nodeIds,
      nodeBoxes: tree.nodeBoxes.map((b) => ({
        minX: b.minX + dx,
        minY: b.minY + dy,
        maxX: b.maxX + dx,
        maxY: b.maxY + dy,
      })),
      minX: tree.minX + dx,
      minY: tree.minY + dy,
      maxX: tree.maxX + dx,
      maxY: tree.maxY + dy,
    });
  };

  for (let i = 1; i < trees.length; i++) {
    const tree = trees[i];
    if (!findFirstCollision(tree, 0, 0)) {
      placedTrees.push(tree);
      continue;
    }

    const queue: Array<{ dx: number; dy: number; cost: number }> = [{ dx: 0, dy: 0, cost: 0 }];
    const visited = new Set<string>(["0,0"]);
    let resolved = false;
    let pops = 0;

    while (queue.length > 0 && pops < 256) {
      let bestIdx = 0;
      for (let q = 1; q < queue.length; q++) {
        if (queue[q].cost < queue[bestIdx].cost) {
          bestIdx = q;
        }
      }
      const cur = queue.splice(bestIdx, 1)[0];
      pops++;

      const collision = findFirstCollision(tree, cur.dx, cur.dy);
      if (!collision) {
        commitShift(tree, cur.dx, cur.dy);
        resolved = true;
        break;
      }

      const { placedTree, placedNode, movingNode } = collision;
      const eps = 1e-6;
      const nodeDownDy = placedNode.maxY + gap - movingNode.minY;
      const nodeUpDy = placedNode.minY - gap - movingNode.maxY;
      const nodeRightDx = placedNode.maxX + gap - movingNode.minX;
      const nodeLeftDx = placedNode.minX - gap - movingNode.maxX;

      const treeDownDy = placedTree.maxY + gap - tree.minY;
      const treeUpDy = placedTree.minY - gap - tree.maxY;
      const treeRightDx = placedTree.maxX + gap - tree.minX;
      const treeLeftDx = placedTree.minX - gap - tree.maxX;

      const rawEscapes: Array<[number, number, number]> = [
        [cur.dx, movingNode.minY + nodeDownDy < placedNode.maxY + gap ? nodeDownDy + eps : nodeDownDy, 0],
        [cur.dx, movingNode.maxY + nodeUpDy > placedNode.minY - gap ? nodeUpDy - eps : nodeUpDy, 0.005],
        [movingNode.minX + nodeRightDx < placedNode.maxX + gap ? nodeRightDx + eps : nodeRightDx, cur.dy, 0.01],
        [movingNode.maxX + nodeLeftDx > placedNode.minX - gap ? nodeLeftDx - eps : nodeLeftDx, cur.dy, 0.015],
        [cur.dx, tree.minY + treeDownDy < placedTree.maxY + gap ? treeDownDy + eps : treeDownDy, 0.02],
        [cur.dx, tree.maxY + treeUpDy > placedTree.minY - gap ? treeUpDy - eps : treeUpDy, 0.025],
        [tree.minX + treeRightDx < placedTree.maxX + gap ? treeRightDx + eps : treeRightDx, cur.dy, 0.03],
        [tree.maxX + treeLeftDx > placedTree.minX - gap ? treeLeftDx - eps : treeLeftDx, cur.dy, 0.035],
      ];

      for (const [candDx, candDy, tieBreak] of rawEscapes) {
        const key = `${Math.round(candDx)},${Math.round(candDy)}`;
        if (visited.has(key)) continue;
        visited.add(key);
        queue.push({
          dx: candDx,
          dy: candDy,
          cost: Math.hypot(candDx, candDy) + tieBreak,
        });
      }
    }

    if (!resolved) {
      const maxPlacedY = Math.max(...placedTrees.map((b) => b.maxY));
      const fallbackDy = maxPlacedY + gap - tree.minY;
      commitShift(
        tree,
        0,
        tree.minY + fallbackDy < maxPlacedY + gap ? fallbackDy + 1e-6 : fallbackDy
      );
    }
  }
}

export function computeMindMapLayout(
  doc: MindMapDocument,
  measuredSizes?: SizeMap,
  isDark = false,
  options?: { ignoreOverlapRootId?: string | null }
): Record<string, LayoutNodeInfo> {
  const result: Record<string, LayoutNodeInfo> = {};
  const theme = MIND_THEMES[doc.theme] || MIND_THEMES.ocean;
  const palette = theme.branchColors;
  const colorMode = doc.colorMode || "colorful";
  const contrastColor = isDark ? "#e2e8f0" : "#1e293b";
  const hGap = Math.max(
    MIN_HORIZONTAL_GAP,
    Math.min(MAX_HORIZONTAL_GAP, doc.horizontalGap ?? DEFAULT_HORIZONTAL_GAP)
  );
  const orgSiblingGap = Math.max(24, Math.round(hGap * 0.4));

  let nextDetachedRootY = 0;

  doc.rootIds.forEach((rootId, rootIdx) => {
    const root = doc.nodes[rootId];
    if (!root) return;

    const rootSize = estimateNodeSize(root, measuredSizes);
    const rootCenterX = root.position?.x ?? 0;
    const rootCenterY =
      root.position?.y ?? (rootIdx === 0 ? 0 : nextDetachedRootY + rootSize.height / 2);

    const rootX = rootCenterX - rootSize.width / 2;
    const rootY = rootCenterY - rootSize.height / 2;

    const rootCustomFill =
      root.style?.color && root.style.color !== "none" ? root.style.color : undefined;
    const rootBranchColor =
      colorMode === "contrast"
        ? contrastColor
        : colorMode === "colorful"
        ? theme.rootBg
        : root.style?.edgeColor || root.style?.borderColor || rootCustomFill || theme.rootBg;

    result[rootId] = {
      id: rootId,
      x: rootX,
      y: rootY,
      width: rootSize.width,
      height: rootSize.height,
      depth: 0,
      branchColor: rootBranchColor,
      side: "center",
      rootId,
    };

    const children = getVisibleChildren(doc, root);

    if (doc.layout === "org-chart") {
      const placeDownSubtree = (
        node: MindMapNode,
        centerX: number,
        topY: number,
        depth: number,
        branchColor: string
      ) => {
        const size = estimateNodeSize(node, measuredSizes);
        const customFillAsBranch =
          node.style?.color && node.style.color !== "none" ? node.style.color : undefined;
        const resolvedColor =
          colorMode === "contrast"
            ? contrastColor
            : colorMode === "colorful"
            ? branchColor
            : node.style?.edgeColor || node.style?.borderColor || customFillAsBranch || branchColor;

        if (node.id !== rootId) {
          result[node.id] = {
            id: node.id,
            x: centerX - size.width / 2,
            y: topY,
            width: size.width,
            height: size.height,
            depth,
            branchColor: resolvedColor,
            side: "down",
            rootId,
          };
        }

        const kids = getVisibleChildren(doc, node);
        if (kids.length === 0) return;

        const childSpans = kids.map((k) =>
          measureSubtreeSpanVertical(doc, k.id, orgSiblingGap, measuredSizes)
        );
        const totalWidth =
          childSpans.reduce((a, b) => a + b, 0) + orgSiblingGap * Math.max(0, kids.length - 1);
        let cursorX = centerX - totalWidth / 2;
        const nextTopY = topY + size.height + 54;

        kids.forEach((kid, idx) => {
          const span = childSpans[idx];
          const kidCenterX = cursorX + span / 2;
          const color =
            colorMode === "contrast"
              ? contrastColor
              : depth === 0
              ? palette[idx % palette.length]
              : resolvedColor;
          placeDownSubtree(kid, kidCenterX, nextTopY, depth + 1, color);
          cursorX += span + orgSiblingGap;
        });
      };

      placeDownSubtree(root, rootCenterX, rootY, 0, rootBranchColor);
    } else {
      const placeHorizontalSide = (
        kids: MindMapNode[],
        direction: "left" | "right",
        startIdxOffset: number
      ) => {
        if (kids.length === 0) return;

        const spans = kids.map((k) => measureSubtreeSpanHorizontal(doc, k.id, measuredSizes));
        const totalHeight = spans.reduce((a, b) => a + b, 0) + V_GAP * Math.max(0, kids.length - 1);
        let cursorY = rootCenterY - totalHeight / 2;

        const placeNode = (
          node: MindMapNode,
          edgeX: number,
          centerY: number,
          depth: number,
          branchColor: string
        ) => {
          const size = estimateNodeSize(node, measuredSizes);
          const x = direction === "right" ? edgeX : edgeX - size.width;
          const y = centerY - size.height / 2;
          const customFillAsBranch =
            node.style?.color && node.style.color !== "none" ? node.style.color : undefined;
          const resolvedColor =
            colorMode === "contrast"
              ? contrastColor
              : colorMode === "colorful"
              ? branchColor
              : node.style?.edgeColor || node.style?.borderColor || customFillAsBranch || branchColor;

          result[node.id] = {
            id: node.id,
            x,
            y,
            width: size.width,
            height: size.height,
            depth,
            branchColor: resolvedColor,
            side: direction,
            rootId,
          };

          const grandKids = getVisibleChildren(doc, node);
          if (grandKids.length === 0) return;

          const kidSpans = grandKids.map((gk) =>
            measureSubtreeSpanHorizontal(doc, gk.id, measuredSizes)
          );
          const kidTotalH =
            kidSpans.reduce((a, b) => a + b, 0) + V_GAP * Math.max(0, grandKids.length - 1);
          let kidCursorY = centerY - kidTotalH / 2;
          const nextEdgeX = direction === "right" ? x + size.width + hGap : x - hGap;

          grandKids.forEach((gk, gkIdx) => {
            const gkSpan = kidSpans[gkIdx];
            placeNode(gk, nextEdgeX, kidCursorY + gkSpan / 2, depth + 1, resolvedColor);
            kidCursorY += gkSpan + V_GAP;
          });
        };

        kids.forEach((kid, idx) => {
          const span = spans[idx];
          const branchColor =
            colorMode === "contrast"
              ? contrastColor
              : palette[(idx + startIdxOffset) % palette.length];
          const edgeX =
            direction === "right" ? rootX + rootSize.width + hGap : rootX - hGap;
          placeNode(kid, edgeX, cursorY + span / 2, 1, branchColor);
          cursorY += span + V_GAP;
        });
      };

      if (doc.layout === "tree-right") {
        placeHorizontalSide(children, "right", 0);
      } else {
        // Classic radial balanced mind map
        const rightKids: MindMapNode[] = [];
        const leftKids: MindMapNode[] = [];
        children.forEach((kid, idx) => {
          if (kid.side === "left") {
            leftKids.push(kid);
          } else if (kid.side === "right") {
            rightKids.push(kid);
          } else if (idx % 2 === 0) {
            rightKids.push(kid);
          } else {
            leftKids.push(kid);
          }
        });
        placeHorizontalSide(rightKids, "right", 0);
        placeHorizontalSide(leftKids, "left", rightKids.length);
      }
    }

    // Track bottom-most Y of this root tree for positioning any subsequent detached roots
    let maxY = rootY + rootSize.height;
    for (const info of Object.values(result)) {
      if (info.rootId === rootId) {
        maxY = Math.max(maxY, info.y + info.height);
      }
    }
    nextDetachedRootY = Math.max(nextDetachedRootY, maxY + ROOT_GAP_Y);
  });

  if (doc.rootIds.length > 1) {
    const activeRootIds = options?.ignoreOverlapRootId
      ? doc.rootIds.filter((id) => id !== options.ignoreOverlapRootId)
      : doc.rootIds;
    resolveOverlappingRootTrees(activeRootIds, result, ROOT_TREE_GAP);
  }

  return result;
}

export function buildConnectorPath(
  parent: LayoutNodeInfo,
  child: LayoutNodeInfo,
  style: ConnectorStyle,
  layoutMode: LayoutMode
): string {
  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;

  if (layoutMode === "org-chart") {
    x1 = parent.x + parent.width / 2;
    y1 = parent.y + parent.height;
    x2 = child.x + child.width / 2;
    y2 = child.y;

    if (style === "straight") {
      return `M ${x1} ${y1} L ${x2} ${y2}`;
    }
    const midY = (y1 + y2) / 2;
    if (style === "orthogonal") {
      return `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
    }
    return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
  }

  const goesLeft = child.x + child.width / 2 < parent.x + parent.width / 2;
  x1 = goesLeft ? parent.x : parent.x + parent.width;
  y1 = parent.y + parent.height / 2;
  x2 = goesLeft ? child.x + child.width : child.x;
  y2 = child.y + child.height / 2;

  if (style === "straight") {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const midX = (x1 + x2) / 2;
  if (style === "orthogonal") {
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  }
  return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
}

export const MAX_CROSSLINK_LABEL_CHARS = 500;
export const MAX_CROSSLINK_LABEL_SENTENCES = 5;

export function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const terminators = Array.from(trimmed.matchAll(/[.!?]+(?=\s|$)/g));
  if (terminators.length === 0) return 1;
  const last = terminators[terminators.length - 1];
  const endIdx = (last.index ?? 0) + last[0].length;
  const trailing = trimmed.slice(endIdx).trim();
  return terminators.length + (trailing.length > 0 ? 1 : 0);
}

export function clampCrossLinkLabel(text: string): string {
  if (!text) return "";
  let clamped = text.slice(0, MAX_CROSSLINK_LABEL_CHARS);
  const terminators = Array.from(clamped.matchAll(/[.!?]+(?=\s|$)/g));
  if (terminators.length >= MAX_CROSSLINK_LABEL_SENTENCES) {
    const fifth = terminators[MAX_CROSSLINK_LABEL_SENTENCES - 1];
    const cutoff = (fifth.index ?? 0) + fifth[0].length;
    if (clamped.slice(cutoff).trim().length > 0) {
      clamped = clamped.slice(0, cutoff);
    }
  }
  return clamped;
}

export function wrapCrossLinkLabelLines(label: string, maxCharsPerLine = 42): string[] {
  const trimmed = label.trim();
  if (!trimmed) return [];
  const paragraphs = trimmed.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    const words = clean.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        if (word.length <= maxCharsPerLine) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += maxCharsPerLine) {
            const chunk = word.slice(i, i + maxCharsPerLine);
            if (i + maxCharsPerLine < word.length) {
              lines.push(chunk);
            } else {
              current = chunk;
            }
          }
        }
      } else if (current.length + 1 + word.length <= maxCharsPerLine) {
        current = `${current} ${word}`;
      } else {
        lines.push(current);
        if (word.length <= maxCharsPerLine) {
          current = word;
        } else {
          current = "";
          for (let i = 0; i < word.length; i += maxCharsPerLine) {
            const chunk = word.slice(i, i + maxCharsPerLine);
            if (i + maxCharsPerLine < word.length) {
              lines.push(chunk);
            } else {
              current = chunk;
            }
          }
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

export type CrossLinkAnchorSide = "left" | "right" | "top" | "bottom";

export interface CrossLinkAnchorPoint {
  x: number;
  y: number;
  side: CrossLinkAnchorSide;
}

export function getNodeEdgeMidpoint(
  node: LayoutNodeInfo,
  targetX: number,
  targetY: number
): CrossLinkAnchorPoint {
  const ncx = node.x + node.width / 2;
  const ncy = node.y + node.height / 2;
  const dx = targetX - ncx;
  const dy = targetY - ncy;
  const halfW = Math.max(1, node.width / 2);
  const halfH = Math.max(1, node.height / 2);

  if (Math.abs(dx) / halfW >= Math.abs(dy) / halfH) {
    return dx >= 0
      ? { x: node.x + node.width, y: ncy, side: "right" }
      : { x: node.x, y: ncy, side: "left" };
  }
  return dy >= 0
    ? { x: ncx, y: node.y + node.height, side: "bottom" }
    : { x: ncx, y: node.y, side: "top" };
}

export interface CrossLinkPathResult {
  path: string;
  labelX: number;
  labelY: number;
  startPoint: CrossLinkAnchorPoint;
  endPoint: CrossLinkAnchorPoint;
  relocated: boolean;
  forceLabelAbove: boolean;
}

function estimateLabelBox(label: string): { width: number; height: number } {
  const lines = wrapCrossLinkLabelLines(label, 42);
  if (lines.length === 0) return { width: 64, height: 22 };
  const maxLen = Math.max(4, ...lines.map((l) => l.length));
  return {
    width: Math.min(340, Math.max(48, maxLen * 7.2 + 16)),
    height: Math.max(20, lines.length * 16 + 8),
  };
}

function overlapsRect(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  pad: number,
  node: LayoutNodeInfo
): boolean {
  return (
    cx + halfW + pad > node.x &&
    cx - halfW - pad < node.x + node.width &&
    cy + halfH + pad > node.y &&
    cy - halfH - pad < node.y + node.height
  );
}

export function buildCrossLinkPath(
  from: LayoutNodeInfo,
  to: LayoutNodeInfo,
  options?: {
    layouts?: Record<string, LayoutNodeInfo>;
    label?: string;
    layer?: CrossLinkLayer;
  }
): CrossLinkPathResult {
  const fromCenterX = from.x + from.width / 2;
  const fromCenterY = from.y + from.height / 2;
  const toCenterX = to.x + to.width / 2;
  const toCenterY = to.y + to.height / 2;

  const startPoint = getNodeEdgeMidpoint(from, toCenterX, toCenterY);
  const endPoint = getNodeEdgeMidpoint(to, fromCenterX, fromCenterY);

  const fx = startPoint.x;
  const fy = startPoint.y;
  const tx = endPoint.x;
  const ty = endPoint.y;

  const dx = tx - fx;
  const dy = ty - fy;
  const cx = (fx + tx) / 2 - dy * 0.18;
  const cy = (fy + ty) / 2 + dx * 0.18 - 28;

  const path = `M ${fx} ${fy} Q ${cx} ${cy} ${tx} ${ty}`;
  const midX = 0.25 * fx + 0.5 * cx + 0.25 * tx;
  const midY = 0.25 * fy + 0.5 * cy + 0.25 * ty;

  const layer = options?.layer || "above";
  const label = options?.label?.trim() || "";
  const allNodes = options?.layouts ? Object.values(options.layouts) : [];

  if (layer !== "behind" || !label || allNodes.length === 0) {
    return {
      path,
      labelX: midX,
      labelY: midY,
      startPoint,
      endPoint,
      relocated: false,
      forceLabelAbove: false,
    };
  }

  const { width: labelW, height: labelH } = estimateLabelBox(label);
  const halfW = labelW / 2;
  const halfH = labelH / 2;
  const pad = 6;

  const isObscured = (x: number, y: number): boolean =>
    allNodes.some((node) => overlapsRect(x, y, halfW, halfH, pad, node));

  if (!isObscured(midX, midY)) {
    return {
      path,
      labelX: midX,
      labelY: midY,
      startPoint,
      endPoint,
      relocated: false,
      forceLabelAbove: false,
    };
  }

  const evalCurve = (t: number) => {
    const u = 1 - t;
    return {
      t,
      x: u * u * fx + 2 * u * t * cx + t * t * tx,
      y: u * u * fy + 2 * u * t * cy + t * t * ty,
    };
  };

  const curveSamples = Array.from({ length: 29 }, (_, idx) => {
    const t = 0.15 + (idx / 28) * 0.7;
    return evalCurve(t);
  });

  const minCurveDist = (x: number, y: number): number => {
    let best = Infinity;
    for (const pt of curveSamples) {
      const d = Math.hypot(x - pt.x, y - pt.y);
      if (d < best) best = d;
    }
    return best;
  };

  const corridorMinX = Math.min(from.x, to.x) - 32;
  const corridorMaxX = Math.max(from.x + from.width, to.x + to.width) + 32;
  const leftNode = from.x + from.width <= to.x ? from : to.x + to.width <= from.x ? to : null;
  const rightNode = leftNode === from ? to : leftNode === to ? from : null;
  const betweenMinX = leftNode ? leftNode.x + leftNode.width + pad : corridorMinX;
  const betweenMaxX = rightNode ? rightNode.x - pad : corridorMaxX;
  const hasBetweenSpan = leftNode !== null && betweenMaxX - betweenMinX >= labelW;

  interface Candidate {
    x: number;
    y: number;
    score: number;
  }
  const candidates: Candidate[] = [];

  const evaluateHorizontalClearance = (x: number, y: number): number => {
    let leftDist = x - corridorMinX;
    let rightDist = corridorMaxX - x;
    for (const node of allNodes) {
      if (y + halfH + pad > node.y && y - halfH - pad < node.y + node.height) {
        const nodeRight = node.x + node.width;
        if (nodeRight <= x) {
          leftDist = Math.min(leftDist, x - nodeRight);
        }
        if (node.x >= x) {
          rightDist = Math.min(rightDist, node.x - x);
        }
      }
    }
    return Math.min(leftDist, rightDist);
  };

  const pushCandidate = (x: number, y: number, bonus = 0) => {
    if (isObscured(x, y)) return;
    const distToMid = Math.hypot(x - midX, y - midY);
    const distToCurve = minCurveDist(x, y);
    if (distToCurve > 85) return;
    const hClearance = Math.max(0, evaluateHorizontalClearance(x, y));
    // Lower score is better: stay close to the curve and midpoint while favoring horizontal clearance
    const score = distToCurve * 2.4 + distToMid * 0.45 - Math.min(100, hClearance) * 0.55 - bonus;
    candidates.push({ x, y, score });
  };

  // 1. Check unobstructed points directly along the curve
  for (const pt of curveSamples) {
    pushCandidate(pt.x, pt.y, 4);
  }

  // 2. Find middle positions of available horizontal gaps between nodes at curve row heights
  const yRows = new Set<number>();
  yRows.add(Math.round(midY));
  for (const pt of curveSamples) {
    yRows.add(Math.round(pt.y));
  }

  for (const rowY of yRows) {
    const pushGapsInRange = (rangeMin: number, rangeMax: number, gapBonus: number) => {
      const blockingIntervals: Array<[number, number]> = [];
      for (const node of allNodes) {
        if (rowY + halfH + pad > node.y && rowY - halfH - pad < node.y + node.height) {
          const start = Math.max(rangeMin, node.x - pad);
          const end = Math.min(rangeMax, node.x + node.width + pad);
          if (end > start) {
            blockingIntervals.push([start, end]);
          }
        }
      }

      blockingIntervals.sort((a, b) => a[0] - b[0]);
      const merged: Array<[number, number]> = [];
      for (const iv of blockingIntervals) {
        if (merged.length === 0 || iv[0] > merged[merged.length - 1][1]) {
          merged.push([iv[0], iv[1]]);
        } else {
          merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
        }
      }

      let cursor = rangeMin;
      const gaps: Array<[number, number]> = [];
      for (const [bStart, bEnd] of merged) {
        if (bStart > cursor) {
          gaps.push([cursor, bStart]);
        }
        cursor = Math.max(cursor, bEnd);
      }
      if (cursor < rangeMax) {
        gaps.push([cursor, rangeMax]);
      }

      for (const [gStart, gEnd] of gaps) {
        if (gEnd - gStart >= labelW) {
          const gapMidX = (gStart + gEnd) / 2;
          pushCandidate(gapMidX, rowY, gapBonus);
        }
      }
    };

    if (hasBetweenSpan) {
      pushGapsInRange(betweenMinX, betweenMaxX, 28);
    }
    pushGapsInRange(corridorMinX, corridorMaxX, 14);
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => a.score - b.score);
    return {
      path,
      labelX: candidates[0].x,
      labelY: candidates[0].y,
      startPoint,
      endPoint,
      relocated: true,
      forceLabelAbove: false,
    };
  }

  // No collision-free horizontal space left anywhere in a dense/complex map:
  // keep the connecting line behind nodes, and elevate the text label alone above nodes.
  return {
    path,
    labelX: midX,
    labelY: midY,
    startPoint,
    endPoint,
    relocated: false,
    forceLabelAbove: true,
  };
}

export function findArrowNavigationTarget(
  currentId: string,
  key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
  layouts: Record<string, LayoutNodeInfo>,
  doc: MindMapDocument
): string | null {
  const current = layouts[currentId];
  const currentNode = doc.nodes[currentId];
  if (!current || !currentNode) return null;

  // Prefer tree hierarchy along primary axes when exact match exists
  if (doc.layout !== "org-chart") {
    if (key === "ArrowRight") {
      if (current.side === "left" && currentNode.parentId && layouts[currentNode.parentId]) {
        return currentNode.parentId;
      }
      const rightChildren = (currentNode.collapsed ? [] : currentNode.childrenIds).filter(
        (cid) => layouts[cid] && layouts[cid].x >= current.x
      );
      if (rightChildren.length > 0) {
        return rightChildren[Math.floor(rightChildren.length / 2)];
      }
    }
    if (key === "ArrowLeft") {
      if (current.side === "right" && currentNode.parentId && layouts[currentNode.parentId]) {
        return currentNode.parentId;
      }
      const leftChildren = (currentNode.collapsed ? [] : currentNode.childrenIds).filter(
        (cid) => layouts[cid] && layouts[cid].x <= current.x
      );
      if (leftChildren.length > 0) {
        return leftChildren[Math.floor(leftChildren.length / 2)];
      }
    }
  } else {
    if (key === "ArrowUp" && currentNode.parentId && layouts[currentNode.parentId]) {
      return currentNode.parentId;
    }
    if (key === "ArrowDown" && !currentNode.collapsed && currentNode.childrenIds.length > 0) {
      const mid = Math.floor(currentNode.childrenIds.length / 2);
      if (layouts[currentNode.childrenIds[mid]]) return currentNode.childrenIds[mid];
    }
  }

  // Fallback: geometric nearest neighbor in the arrow direction
  const cx = current.x + current.width / 2;
  const cy = current.y + current.height / 2;
  let bestId: string | null = null;
  let bestScore = Infinity;

  for (const candidate of Object.values(layouts)) {
    if (candidate.id === currentId) continue;
    const tx = candidate.x + candidate.width / 2;
    const ty = candidate.y + candidate.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let valid = false;
    let primary = 0;
    let perp = 0;

    if (key === "ArrowRight") {
      valid = dx > 12;
      primary = dx;
      perp = Math.abs(dy);
    } else if (key === "ArrowLeft") {
      valid = dx < -12;
      primary = -dx;
      perp = Math.abs(dy);
    } else if (key === "ArrowDown") {
      valid = dy > 8;
      primary = dy;
      perp = Math.abs(dx);
    } else if (key === "ArrowUp") {
      valid = dy < -8;
      primary = -dy;
      perp = Math.abs(dx);
    }

    if (!valid) continue;
    const score = primary + perp * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }

  return bestId;
}

export interface ViewportOverlayLock {
  targetX: number;
  targetY: number;
  targetWidth: number;
  targetHeight: number;
  topClearance: number;
  bottomClearance: number;
  halfWidth: number;
}

export function clampViewport<T extends { x: number; y: number; scale: number }>(
  viewport: T,
  layouts: Record<string, LayoutNodeInfo>,
  containerWidth: number,
  containerHeight: number,
  overlayLock?: ViewportOverlayLock | null
): T {
  if (containerWidth <= 0 || containerHeight <= 0) return viewport;

  const { scale } = viewport;
  let x = viewport.x;
  let y = viewport.y;

  const items = Object.values(layouts);
  if (items.length > 0) {
    let mapMinX = Infinity;
    let mapMinY = Infinity;
    let mapMaxX = -Infinity;
    let mapMaxY = -Infinity;
    for (const item of items) {
      mapMinX = Math.min(mapMinX, item.x);
      mapMinY = Math.min(mapMinY, item.y);
      mapMaxX = Math.max(mapMaxX, item.x + item.width);
      mapMaxY = Math.max(mapMaxY, item.y + item.height);
    }

    const edgeKeepX = Math.min(260, containerWidth * 0.35);
    const edgeKeepTop = Math.min(180, containerHeight * 0.3);
    const edgeKeepBottom = Math.min(160, containerHeight * 0.25);

    const mapMinBoundX = edgeKeepX - mapMaxX * scale;
    const mapMaxBoundX = containerWidth - edgeKeepX - mapMinX * scale;
    const mapMinBoundY = edgeKeepTop - mapMaxY * scale;
    const mapMaxBoundY = containerHeight - edgeKeepBottom - mapMinY * scale;

    x =
      mapMinBoundX <= mapMaxBoundX
        ? Math.min(mapMaxBoundX, Math.max(mapMinBoundX, x))
        : (mapMinBoundX + mapMaxBoundX) / 2;
    y =
      mapMinBoundY <= mapMaxBoundY
        ? Math.min(mapMaxBoundY, Math.max(mapMinBoundY, y))
        : (mapMinBoundY + mapMaxBoundY) / 2;
  }

  if (overlayLock) {
    const PAD_X = 16;
    const PAD_TOP = 12;
    const PAD_BOTTOM = 16;

    const targetCenterX = overlayLock.targetX + overlayLock.targetWidth / 2;
    const unitHalfW = Math.max(overlayLock.halfWidth, (overlayLock.targetWidth * scale) / 2);
    const lockMinX = PAD_X + unitHalfW - targetCenterX * scale;
    const lockMaxX = containerWidth - PAD_X - unitHalfW - targetCenterX * scale;
    x =
      lockMinX <= lockMaxX
        ? Math.min(lockMaxX, Math.max(lockMinX, x))
        : (lockMinX + lockMaxX) / 2;

    const lockMinY = PAD_TOP + overlayLock.topClearance - overlayLock.targetY * scale;
    const lockMaxY =
      containerHeight -
      PAD_BOTTOM -
      overlayLock.bottomClearance -
      (overlayLock.targetY + overlayLock.targetHeight) * scale;
    y =
      lockMinY <= lockMaxY
        ? Math.min(lockMaxY, Math.max(lockMinY, y))
        : lockMinY;
  }

  if (Math.abs(x - viewport.x) < 0.01 && Math.abs(y - viewport.y) < 0.01) {
    return viewport;
  }
  return { ...viewport, x, y };
}

export function computeFitViewport(
  layouts: Record<string, LayoutNodeInfo>,
  containerWidth: number,
  containerHeight: number
): { x: number; y: number; scale: number } | null {
  const items = Object.values(layouts);
  if (items.length === 0 || containerWidth <= 0 || containerHeight <= 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.x);
    minY = Math.min(minY, item.y);
    maxX = Math.max(maxX, item.x + item.width);
    maxY = Math.max(maxY, item.y + item.height);
  }

  const boxW = Math.max(200, maxX - minX);
  const boxH = Math.max(150, maxY - minY);
  const pad = 72;
  const scale = Math.min(
    1.35,
    Math.max(0.25, Math.min((containerWidth - pad) / boxW, (containerHeight - pad) / boxH))
  );
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return {
    x: containerWidth / 2 - cx * scale,
    y: containerHeight / 2 - cy * scale,
    scale,
  };
}

function normalizeZero(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

export function snapToGrid(value: number, gridSize = TIDY_GRID_SIZE): number {
  const safe = Math.max(1, gridSize);
  return normalizeZero(Math.round(value / safe) * safe);
}

export function snapUpToGrid(value: number, gridSize = TIDY_GRID_SIZE): number {
  const safe = Math.max(1, gridSize);
  return normalizeZero(Math.ceil((value - 1e-9) / safe) * safe);
}

export function hasLayoutOverlap(
  layouts: Record<string, LayoutNodeInfo>,
  minGap = 0
): boolean {
  const items = Object.values(layouts);
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    const boxA: RectBox = {
      minX: a.x,
      minY: a.y,
      maxX: a.x + a.width,
      maxY: a.y + a.height,
    };
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      const boxB: RectBox = {
        minX: b.x,
        minY: b.y,
        maxX: b.x + b.width,
        maxY: b.y + b.height,
      };
      if (boxesOverlap(boxA, boxB, minGap)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Resolves pairwise bounding-box overlaps across layout nodes using monotone
 * minimum-penetration grid shifts so no two nodes collide.
 */
export function resolveBoundingBoxOverlaps(
  layouts: Record<string, LayoutNodeInfo>,
  minGap = TIDY_GRID_SIZE,
  gridSize = TIDY_GRID_SIZE
): Record<string, LayoutNodeInfo> {
  const next: Record<string, LayoutNodeInfo> = {};
  for (const [id, info] of Object.entries(layouts)) {
    next[id] = { ...info };
  }

  const orderedIds = Object.keys(next).sort((idA, idB) => {
    const a = next[idA];
    const b = next[idB];
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return idA.localeCompare(idB);
  });

  for (let pass = 0; pass < 64; pass++) {
    let moved = false;
    for (let i = 0; i < orderedIds.length; i++) {
      const a = next[orderedIds[i]];
      for (let j = i + 1; j < orderedIds.length; j++) {
        const b = next[orderedIds[j]];
        const boxA: RectBox = {
          minX: a.x,
          minY: a.y,
          maxX: a.x + a.width,
          maxY: a.y + a.height,
        };
        const boxB: RectBox = {
          minX: b.x,
          minY: b.y,
          maxX: b.x + b.width,
          maxY: b.y + b.height,
        };
        if (!boxesOverlap(boxA, boxB, minGap)) continue;

        const pushRight = boxA.maxX + minGap - boxB.minX;
        const pushDown = boxA.maxY + minGap - boxB.minY;
        if (pushRight > 0 && pushRight < pushDown) {
          b.x = normalizeZero(b.x + snapUpToGrid(pushRight, gridSize));
        } else if (pushDown > 0) {
          b.y = normalizeZero(b.y + snapUpToGrid(pushDown, gridSize));
        } else if (pushRight > 0) {
          b.x = normalizeZero(b.x + snapUpToGrid(pushRight, gridSize));
        }
        moved = true;
      }
    }
    if (!moved) break;
  }

  return next;
}

interface LocalRootMetrics {
  rootId: string;
  localMinX: number;
  localMinY: number;
  localMaxX: number;
  localMaxY: number;
}

function measureLocalRootTrees(
  doc: MindMapDocument,
  measuredSizes?: SizeMap,
  isDark = false
): LocalRootMetrics[] {
  const metrics: LocalRootMetrics[] = [];
  for (const rootId of doc.rootIds) {
    const root = doc.nodes[rootId];
    if (!root) continue;
    const isolatedDoc: MindMapDocument = {
      ...doc,
      rootIds: [rootId],
      nodes: {
        ...doc.nodes,
        [rootId]: {
          ...root,
          position: { x: 0, y: 0 },
        },
      },
    };
    const localLayout = computeMindMapLayout(isolatedDoc, measuredSizes, isDark);
    let localMinX = Infinity;
    let localMinY = Infinity;
    let localMaxX = -Infinity;
    let localMaxY = -Infinity;
    for (const info of Object.values(localLayout)) {
      if (info.x < localMinX) localMinX = info.x;
      if (info.y < localMinY) localMinY = info.y;
      if (info.x + info.width > localMaxX) localMaxX = info.x + info.width;
      if (info.y + info.height > localMaxY) localMaxY = info.y + info.height;
    }
    if (!Number.isFinite(localMinX)) {
      localMinX = -70;
      localMinY = -22;
      localMaxX = 70;
      localMaxY = 22;
    }
    metrics.push({ rootId, localMinX, localMinY, localMaxX, localMaxY });
  }
  return metrics;
}

/**
 * Computes Mac Finder / Freeform-style grid-snapped, overlap-free root positions
 * respecting `doc.layout` (`mindmap`, `tree-right`, `org-chart`).
 */
export function computeTidyRootPositions(
  doc: MindMapDocument,
  measuredSizes?: SizeMap,
  isDark = false,
  gridSize = TIDY_GRID_SIZE
): Record<string, { x: number; y: number }> {
  const roots = measureLocalRootTrees(doc, measuredSizes, isDark);
  const positions: Record<string, { x: number; y: number }> = {};
  if (roots.length === 0) return positions;

  const first = roots[0];
  const firstNode = doc.nodes[first.rootId];
  const anchorX = snapToGrid(firstNode?.position?.x ?? 0, gridSize);
  const anchorY = snapToGrid(firstNode?.position?.y ?? 0, gridSize);
  positions[first.rootId] = { x: anchorX, y: anchorY };

  if (roots.length === 1) {
    return positions;
  }

  if (doc.layout === "org-chart") {
    const cols = Math.max(2, Math.ceil(Math.sqrt(roots.length)));
    let rowTopY = anchorY + first.localMinY;
    let prevWorldMaxX = anchorX + first.localMaxX;
    let rowMaxBottomY = anchorY + first.localMaxY;

    for (let i = 1; i < roots.length; i++) {
      const m = roots[i];
      const colIdx = i % cols;
      if (colIdx === 0) {
        rowTopY = rowMaxBottomY + TIDY_ROOT_GAP;
        const cx = anchorX;
        const cy = snapUpToGrid(rowTopY - m.localMinY, gridSize);
        positions[m.rootId] = { x: cx, y: cy };
        prevWorldMaxX = cx + m.localMaxX;
        rowMaxBottomY = cy + m.localMaxY;
      } else {
        const cx = snapUpToGrid(prevWorldMaxX + TIDY_ROOT_GAP - m.localMinX, gridSize);
        const cy = snapUpToGrid(rowTopY - m.localMinY, gridSize);
        positions[m.rootId] = { x: cx, y: cy };
        prevWorldMaxX = cx + m.localMaxX;
        rowMaxBottomY = Math.max(rowMaxBottomY, cy + m.localMaxY);
      }
    }
    return positions;
  }

  // `mindmap` (center-axis aligned columns) & `tree-right` (left-aligned columns)
  const rowsPerCol = roots.length <= 4 ? roots.length : Math.ceil(Math.sqrt(roots.length));
  const topAlignY = anchorY + first.localMinY;
  let colCx = anchorX;
  let colMaxWorldX = anchorX + first.localMaxX;
  let prevWorldMaxY = anchorY + first.localMaxY;

  for (let i = 1; i < roots.length; i++) {
    const m = roots[i];
    const rowIdx = i % rowsPerCol;
    if (rowIdx === 0) {
      const nextColItems = roots.slice(i, i + rowsPerCol);
      const nextColMinLocalMinX = Math.min(...nextColItems.map((item) => item.localMinX));
      colCx = snapUpToGrid(colMaxWorldX + TIDY_ROOT_GAP - nextColMinLocalMinX, gridSize);
      const cy = snapUpToGrid(topAlignY - m.localMinY, gridSize);
      positions[m.rootId] = { x: colCx, y: cy };
      colMaxWorldX = colCx + m.localMaxX;
      prevWorldMaxY = cy + m.localMaxY;
    } else {
      const cy = snapUpToGrid(prevWorldMaxY + TIDY_ROOT_GAP - m.localMinY, gridSize);
      positions[m.rootId] = { x: colCx, y: cy };
      colMaxWorldX = Math.max(colMaxWorldX, colCx + m.localMaxX);
      prevWorldMaxY = cy + m.localMaxY;
    }
  }

  return positions;
}
