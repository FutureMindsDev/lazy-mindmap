import type { MindMapDocument, MindMapNode } from "../types/mindmap";

export const SEARCH_PAGE_SIZE = 3;

export interface SearchResultItem {
  node: MindMapNode;
  nodeId: string;
  breadcrumb: string[];
  matchedInText: boolean;
  matchedInNotes: boolean;
  isHiddenByCollapse: boolean;
}

export interface SearchPageSlice<T> {
  items: T[];
  page: number;
  totalPages: number;
  pageSize: number;
  startIndex: number;
  endIndex: number;
  total: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Formats a compact single-line label for root-to-node breadcrumb segments.
 * Never used for node body display (which always preserves full text).
 */
export function formatBreadcrumbLabel(text: string): string {
  const lines = (text || "").split(/\r?\n/);
  const firstNonEmpty = lines.find((line) => line.trim().length > 0) || "";
  const cleaned = firstNonEmpty
    .replace(/^#{1,6}\s+/, "")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Untitled";
  if (cleaned.length <= 36) return cleaned;
  return `${cleaned.slice(0, 35).trimEnd()}…`;
}

/**
 * Returns the ordered root-to-node breadcrumb labels for `nodeId`.
 */
export function getNodeBreadcrumb(doc: MindMapDocument, nodeId: string): string[] {
  const chain: string[] = [];
  const visited = new Set<string>();
  let curId: string | null = nodeId;

  while (curId && !visited.has(curId)) {
    visited.add(curId);
    const node: MindMapNode | undefined = doc.nodes[curId];
    if (!node) break;
    chain.push(formatBreadcrumbLabel(node.text));
    curId = node.parentId;
  }

  return chain.reverse();
}

/**
 * Returns true if any ancestor of `nodeId` is currently collapsed.
 */
export function isNodeHiddenByCollapse(doc: MindMapDocument, nodeId: string): boolean {
  const node = doc.nodes[nodeId];
  if (!node) return false;
  const visited = new Set<string>([nodeId]);
  let curParentId = node.parentId;

  while (curParentId && !visited.has(curParentId)) {
    visited.add(curParentId);
    const parent = doc.nodes[curParentId];
    if (!parent) break;
    if (parent.collapsed) return true;
    curParentId = parent.parentId;
  }

  return false;
}

/**
 * Finds all matching nodes in deterministic root-to-child DFS pre-order.
 */
export function findSearchMatches(doc: MindMapDocument, query: string): SearchResultItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const orderedNodes: MindMapNode[] = [];
  const visited = new Set<string>();

  const walk = (id: string) => {
    if (visited.has(id)) return;
    const node = doc.nodes[id];
    if (!node) return;
    visited.add(id);
    orderedNodes.push(node);
    for (const cid of node.childrenIds) {
      walk(cid);
    }
  };

  for (const rootId of doc.rootIds) {
    walk(rootId);
  }
  for (const node of Object.values(doc.nodes)) {
    if (!visited.has(node.id)) {
      walk(node.id);
    }
  }

  const results: SearchResultItem[] = [];
  for (const node of orderedNodes) {
    const matchedInText = node.text.toLowerCase().includes(q);
    const matchedInNotes = Boolean(node.notes && node.notes.toLowerCase().includes(q));
    if (!matchedInText && !matchedInNotes) continue;
    results.push({
      node,
      nodeId: node.id,
      breadcrumb: getNodeBreadcrumb(doc, node.id),
      matchedInText,
      matchedInNotes,
      isHiddenByCollapse: isNodeHiddenByCollapse(doc, node.id),
    });
  }

  return results;
}

/**
 * Steps forward (+1) or backward (-1) across search matches with wrap-around.
 */
export function getWrappedSearchIndex(
  currentIndex: number,
  total: number,
  delta: 1 | -1
): number {
  if (total <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= total) {
    return delta === 1 ? 0 : total - 1;
  }
  return (((currentIndex + delta) % total) + total) % total;
}

/**
 * Formats the live "<current> / <total>" badge (e.g., "3 / 12" or "0 / 0").
 */
export function formatSearchIndexBadge(activeIndex: number, total: number): string {
  if (total <= 0) return "0 / 0";
  if (activeIndex < 0 || activeIndex >= total) return `0 / ${total}`;
  return `${activeIndex + 1} / ${total}`;
}

/**
 * Maps a 0-based match index to its 1-based page number.
 */
export function getPageForMatchIndex(
  matchIndex: number,
  pageSize = SEARCH_PAGE_SIZE
): number {
  if (matchIndex < 0) return 1;
  const safeSize = Math.max(1, Math.floor(pageSize));
  return Math.floor(matchIndex / safeSize) + 1;
}

/**
 * Slices search results into a 1-based page of size `pageSize` (default 3).
 */
export function paginateSearchResults<T>(
  items: T[],
  requestedPage: number,
  pageSize = SEARCH_PAGE_SIZE
): SearchPageSlice<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const total = items.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safeSize);
  const page =
    totalPages === 0
      ? 1
      : Math.max(1, Math.min(totalPages, Math.floor(requestedPage || 1)));
  const startIndex = totalPages === 0 ? 0 : (page - 1) * safeSize;
  const endIndex = totalPages === 0 ? 0 : Math.min(total, startIndex + safeSize);

  return {
    items: totalPages === 0 ? [] : items.slice(startIndex, endIndex),
    page,
    totalPages,
    pageSize: safeSize,
    startIndex,
    endIndex,
    total,
    hasPrevPage: totalPages > 0 && page > 1,
    hasNextPage: totalPages > 0 && page < totalPages,
  };
}

/**
 * Splits `text` into highlighted and non-highlighted segments without losing characters or newlines.
 */
export function splitTextByQuery(text: string, query: string): HighlightSegment[] {
  const q = query.trim();
  if (!q || !text) {
    return text ? [{ text, match: false }] : [];
  }
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(regex);
  const segments: HighlightSegment[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    segments.push({
      text: part,
      match: i % 2 === 1,
    });
  }
  return segments;
}
