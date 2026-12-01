import type { MindMapNode } from "../types/mindmap";
import { makeId } from "./treeOps";

interface HtmlTextNode {
  type: "text";
  text: string;
}

interface HtmlElementNode {
  type: "element";
  tag: string;
  attrs: Record<string, string>;
  children: HtmlAstNode[];
}

type HtmlAstNode = HtmlTextNode | HtmlElementNode;

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const IMPLICIT_CLOSE_P_TRIGGERS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "details",
  "div",
  "dl",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul",
]);

const CONTAINER_TAGS = new Set([
  "body",
  "div",
  "section",
  "article",
  "main",
  "header",
  "footer",
  "details",
  "summary",
  "figure",
  "figcaption",
  "span",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rarr: "→",
  larr: "←",
  uarr: "↑",
  darr: "↓",
  harr: "↔",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  divide: "÷",
  plusmn: "±",
  le: "≤",
  ge: "≥",
  ne: "≠",
};

const NOTE_CLASS_RE = /(?:^|\s)(?:note-content|note|notes|comment|annotation|description)(?:\s|$)/i;
const NOTE_WRAPPER_IGNORE_RE = /(?:^|\s)(?:note-sticky|note-connection)(?:\s|$)/i;
const HEADING_RE = /^h([1-6])$/;

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (full, entity) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const cp = Number.parseInt(entity.slice(2), 16);
      if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
        return String.fromCodePoint(cp);
      }
      return full;
    }
    if (entity.startsWith("#")) {
      const cp = Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff) {
        return String.fromCodePoint(cp);
      }
      return full;
    }
    const mapped = NAMED_ENTITIES[entity.toLowerCase()];
    return mapped !== undefined ? mapped : full;
  });
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(rawAttrs))) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeHtmlEntities(rawVal);
  }
  return attrs;
}

function extractHtmlTitle(rawHtml: string): string {
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch) return "";
  return decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

function parseHtmlToAst(rawHtml: string): HtmlElementNode {
  const cleaned = rawHtml
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "");

  const root: HtmlElementNode = { type: "element", tag: "root", attrs: {}, children: [] };
  const stack: HtmlElementNode[] = [root];

  const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\s+[^<>]*?)?)\s*(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  const currentParent = () => stack[stack.length - 1];

  const closeTagIfOpen = (tagName: string) => {
    for (let i = stack.length - 1; i >= 1; i--) {
      if (stack[i].tag === tagName) {
        stack.length = i;
        return true;
      }
    }
    return false;
  };

  while ((match = tokenRe.exec(cleaned))) {
    if (match[5] !== undefined) {
      const text = decodeHtmlEntities(match[5]);
      if (text) {
        currentParent().children.push({ type: "text", text });
      }
      continue;
    }

    const isClosing = match[1] === "/";
    const tag = match[2].toLowerCase();
    const rawAttrs = match[3] || "";
    const isSelfClosing = match[4] === "/" || VOID_TAGS.has(tag);

    if (isClosing) {
      closeTagIfOpen(tag);
      continue;
    }

    // Handle implicit HTML tag closures for malformed / unclosed tags
    if (tag === "li") {
      for (let i = stack.length - 1; i >= 1; i--) {
        const ancestorTag = stack[i].tag;
        if (ancestorTag === "ul" || ancestorTag === "ol") break;
        if (ancestorTag === "li") {
          stack.length = i;
          break;
        }
      }
    } else if (IMPLICIT_CLOSE_P_TRIGGERS.has(tag)) {
      if (currentParent().tag === "p") {
        stack.pop();
      }
    }

    const elem: HtmlElementNode = {
      type: "element",
      tag,
      attrs: rawAttrs.trim() ? parseAttributes(rawAttrs) : {},
      children: [],
    };
    currentParent().children.push(elem);

    if (!isSelfClosing) {
      stack.push(elem);
    }
  }

  // Locate <body> if present so metadata outside body is ignored
  const findBody = (node: HtmlElementNode): HtmlElementNode | null => {
    if (node.tag === "body") return node;
    for (const child of node.children) {
      if (child.type === "element") {
        const found = findBody(child);
        if (found) return found;
      }
    }
    return null;
  };

  return findBody(root) || root;
}

function isHttpUrl(url: string | undefined): url is string {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

function normalizeMultilineTitle(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim());

  while (lines.length > 0 && lines[0] === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

  // Collapse 3+ consecutive blank lines to at most 2 newlines (1 blank line)
  const out: string[] = [];
  let blankRun = 0;
  for (const line of lines) {
    if (line === "") {
      blankRun += 1;
      if (blankRun <= 1) out.push("");
    } else {
      blankRun = 0;
      out.push(line);
    }
  }
  return out.join("\n").trim();
}

function extractInlineText(nodes: HtmlAstNode[], preserveWhitespace = false): string {
  let buf = "";
  for (const node of nodes) {
    if (node.type === "text") {
      buf += preserveWhitespace ? node.text : node.text.replace(/\r?\n/g, " ");
      continue;
    }

    const { tag, attrs, children } = node;
    if (tag === "br") {
      buf += "\n";
      continue;
    }
    if (tag === "hr") {
      buf += "\n";
      continue;
    }
    if (tag === "a") {
      const inner = extractInlineText(children, preserveWhitespace).trim();
      const href = attrs.href?.trim();
      if (isHttpUrl(href) && inner && inner !== href) {
        buf += `[${inner}](${href})`;
      } else {
        buf += inner || href || "";
      }
      continue;
    }
    if (tag === "code") {
      const inner = extractInlineText(children, true).trim();
      if (inner) buf += `\`${inner}\``;
      continue;
    }
    if (tag === "img") {
      const alt = attrs.alt?.trim();
      if (alt) buf += alt;
      continue;
    }

    const inner = extractInlineText(children, preserveWhitespace);
    buf += inner;
  }
  return buf;
}

function extractNodeTitle(el: HtmlElementNode): string {
  return normalizeMultilineTitle(extractInlineText(el.children));
}

function renderInlineMarkdown(nodes: HtmlAstNode[]): string {
  let buf = "";
  for (const node of nodes) {
    if (node.type === "text") {
      buf += node.text.replace(/\r?\n/g, " ");
      continue;
    }

    const { tag, attrs, children } = node;
    if (tag === "br") {
      buf += "\n";
      continue;
    }
    if (tag === "b" || tag === "strong") {
      const inner = renderInlineMarkdown(children);
      const trimmed = inner.trim();
      if (trimmed) {
        const leadingSpace = inner.startsWith(" ") ? " " : "";
        const trailingSpace = inner.endsWith(" ") ? " " : "";
        buf += `${leadingSpace}**${trimmed}**${trailingSpace}`;
      }
      continue;
    }
    if (tag === "i" || tag === "em") {
      const inner = renderInlineMarkdown(children);
      const trimmed = inner.trim();
      if (trimmed) {
        const leadingSpace = inner.startsWith(" ") ? " " : "";
        const trailingSpace = inner.endsWith(" ") ? " " : "";
        buf += `${leadingSpace}*${trimmed}*${trailingSpace}`;
      }
      continue;
    }
    if (tag === "code") {
      const inner = extractInlineText(children, true).trim();
      if (inner) buf += `\`${inner}\``;
      continue;
    }
    if (tag === "a") {
      const inner = renderInlineMarkdown(children).trim();
      const href = attrs.href?.trim();
      if (isHttpUrl(href)) {
        buf += inner && inner !== href ? `[${inner}](${href})` : href;
      } else {
        buf += inner || href || "";
      }
      continue;
    }
    if (tag === "img") {
      const alt = attrs.alt?.trim() || "image";
      if (isHttpUrl(attrs.src)) {
        buf += `![${alt}](${attrs.src.trim()})`;
      } else if (attrs.alt?.trim()) {
        buf += attrs.alt.trim();
      }
      continue;
    }
    if (tag === "p" || tag === "div") {
      const inner = normalizeMultilineTitle(renderInlineMarkdown(children));
      if (inner) buf += `${buf.endsWith("\n") || !buf ? "" : "\n"}${inner}\n`;
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      const listMd = renderListMarkdown(node, 0);
      if (listMd) buf += `${buf.endsWith("\n") || !buf ? "" : "\n"}${listMd}\n`;
      continue;
    }
    buf += renderInlineMarkdown(children);
  }
  return buf;
}

function renderListMarkdown(listEl: HtmlElementNode, depth: number): string {
  const isOrdered = listEl.tag === "ol";
  const lines: string[] = [];
  let index = 1;

  for (const child of listEl.children) {
    if (child.type !== "element" || child.tag !== "li") continue;
    const inlineParts: HtmlAstNode[] = [];
    const nestedLists: HtmlElementNode[] = [];

    for (const liChild of child.children) {
      if (liChild.type === "element" && (liChild.tag === "ul" || liChild.tag === "ol")) {
        nestedLists.push(liChild);
      } else {
        inlineParts.push(liChild);
      }
    }

    const itemText = normalizeMultilineTitle(renderInlineMarkdown(inlineParts)).replace(/\n+/g, " ");
    const indent = "  ".repeat(depth);
    const bullet = isOrdered ? `${index}.` : "-";
    index += 1;

    if (itemText) {
      lines.push(`${indent}${bullet} ${itemText}`);
    }
    for (const nested of nestedLists) {
      const nestedMd = renderListMarkdown(nested, depth + 1);
      if (nestedMd) lines.push(nestedMd);
    }
  }

  return lines.join("\n");
}

export function htmlElementToMarkdown(el: HtmlElementNode): string {
  const blocks: string[] = [];

  const pushBlock = (text: string) => {
    const normalized = normalizeMultilineTitle(text);
    if (normalized) blocks.push(normalized);
  };

  const walkBlocks = (nodes: HtmlAstNode[]) => {
    let inlineAcc: HtmlAstNode[] = [];
    const flushInline = () => {
      if (inlineAcc.length === 0) return;
      const text = renderInlineMarkdown(inlineAcc);
      inlineAcc = [];
      pushBlock(text);
    };

    for (const node of nodes) {
      if (node.type === "text") {
        inlineAcc.push(node);
        continue;
      }

      const { tag, children } = node;
      const hMatch = tag.match(HEADING_RE);
      if (hMatch) {
        flushInline();
        const headingText = normalizeMultilineTitle(renderInlineMarkdown(children)).replace(/\n+/g, " ");
        if (headingText) blocks.push(`${"#".repeat(Number(hMatch[1]))} ${headingText}`);
        continue;
      }

      if (tag === "pre") {
        flushInline();
        const codeText = extractInlineText(children, true).replace(/^\n+|\n+$/g, "");
        if (codeText) blocks.push(`\`\`\`\n${codeText}\n\`\`\``);
        continue;
      }

      if (tag === "ul" || tag === "ol") {
        flushInline();
        const listMd = renderListMarkdown(node, 0);
        if (listMd) blocks.push(listMd);
        continue;
      }

      if (tag === "blockquote") {
        flushInline();
        const innerMd = htmlElementToMarkdown(node);
        if (innerMd) {
          blocks.push(
            innerMd
              .split("\n")
              .map((l) => `> ${l}`)
              .join("\n")
          );
        }
        continue;
      }

      if (tag === "hr") {
        flushInline();
        blocks.push("---");
        continue;
      }

      if (tag === "p" || tag === "div" || tag === "section" || tag === "article" || tag === "aside") {
        flushInline();
        const hasBlockKids = children.some(
          (c) =>
            c.type === "element" &&
            (HEADING_RE.test(c.tag) ||
              c.tag === "p" ||
              c.tag === "div" ||
              c.tag === "ul" ||
              c.tag === "ol" ||
              c.tag === "pre" ||
              c.tag === "blockquote")
        );
        if (hasBlockKids) {
          walkBlocks(children);
        } else {
          pushBlock(renderInlineMarkdown(children));
        }
        continue;
      }

      inlineAcc.push(node);
    }

    flushInline();
  };

  if (el.tag === "pre") {
    const codeText = extractInlineText(el.children, true).replace(/^\n+|\n+$/g, "");
    return codeText ? `\`\`\`\n${codeText}\n\`\`\`` : "";
  }
  if (el.tag === "ul" || el.tag === "ol") {
    return renderListMarkdown(el, 0);
  }
  if (el.tag === "p") {
    return normalizeMultilineTitle(renderInlineMarkdown(el.children));
  }

  walkBlocks(el.children);
  const joined = blocks.join("\n\n").trim();
  if (el.tag === "blockquote" && joined) {
    return joined
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
  }
  return joined;
}

function containsStructuralOutlineElements(el: HtmlElementNode): boolean {
  for (const child of el.children) {
    if (child.type !== "element") continue;
    if (HEADING_RE.test(child.tag)) return true;
    if (child.tag === "ul" || child.tag === "ol") return true;
    if (containsStructuralOutlineElements(child)) return true;
  }
  return false;
}

function isNoteContainerElement(el: HtmlElementNode): boolean {
  if (el.tag === "blockquote" || el.tag === "aside") return true;
  const cls = el.attrs.class || "";
  if (!cls || NOTE_WRAPPER_IGNORE_RE.test(cls)) return false;
  if (!NOTE_CLASS_RE.test(cls)) return false;
  // A <div class="note-content"> often has <h1>/<ul> inside the note itself,
  // whereas an outer wrapper containing outline sections shouldn't be swallowed as a single note.
  if (cls.split(/\s+/).some((c) => c.toLowerCase() === "note-content")) {
    return true;
  }
  return !containsStructuralOutlineElements(el);
}

export interface ParsedHtmlOutlineResult {
  title: string;
  rootIds: string[];
  nodes: Record<string, MindMapNode>;
}

/**
 * Parses HTML outline exports from MindMup (.outline.html), MindMeister, XMind, FreeMind,
 * Notion, or standard heading/list HTML documents into MindMapDocument roots, nodes, and notes.
 */
export function parseHtmlOutline(rawHtml: string, fallbackTitle: string): ParsedHtmlOutlineResult {
  const htmlTitle = extractHtmlTitle(rawHtml);
  const body = parseHtmlToAst(rawHtml);

  const nodes: Record<string, MindMapNode> = {};
  const rootIds: string[] = [];
  const headingStack: Array<{ level: number; nodeId: string }> = [];
  let lastNodeId: string | null = null;

  const createNode = (parentId: string | null, rawText: string): string | null => {
    const text = normalizeMultilineTitle(rawText);
    if (!text) return null;

    if (parentId === null) {
      const rootId = makeId("root");
      rootIds.push(rootId);
      nodes[rootId] = {
        id: rootId,
        parentId: null,
        childrenIds: [],
        text,
        style: { shape: "rounded", fontSize: 16 },
      };
      lastNodeId = rootId;
      return rootId;
    }

    const parent = nodes[parentId];
    if (!parent) return null;

    const id = makeId("node");
    const side: "left" | "right" =
      parent.parentId === null
        ? parent.childrenIds.length % 2 === 0
          ? "right"
          : "left"
        : parent.side || "right";

    nodes[id] = {
      id,
      parentId,
      childrenIds: [],
      text,
      side,
    };
    parent.childrenIds.push(id);
    lastNodeId = id;
    return id;
  };

  const appendNote = (nodeId: string | null, md: string) => {
    const trimmed = md.trim();
    if (!trimmed || !nodeId || !nodes[nodeId]) return;
    const existing = nodes[nodeId].notes?.trim();
    nodes[nodeId].notes = existing ? `${existing}\n\n${trimmed}` : trimmed;
  };

  const walkList = (listEl: HtmlElementNode, parentId: string | null) => {
    for (const child of listEl.children) {
      if (child.type !== "element" || child.tag !== "li") continue;

      const titleInlineParts: HtmlAstNode[] = [];
      const nestedLists: HtmlElementNode[] = [];
      const noteElements: HtmlElementNode[] = [];
      let foundTitleParagraph = false;

      for (const liChild of child.children) {
        if (liChild.type === "text") {
          titleInlineParts.push(liChild);
          continue;
        }
        if (liChild.tag === "ul" || liChild.tag === "ol") {
          nestedLists.push(liChild);
          continue;
        }
        if (isNoteContainerElement(liChild)) {
          noteElements.push(liChild);
          continue;
        }
        if (liChild.tag === "p" || liChild.tag === "div") {
          const hasOnlyText = !containsStructuralOutlineElements(liChild);
          if (!foundTitleParagraph && titleInlineParts.every((n) => n.type === "text" && !n.text.trim()) && hasOnlyText) {
            foundTitleParagraph = true;
            titleInlineParts.push(liChild);
          } else {
            noteElements.push(liChild);
          }
          continue;
        }
        titleInlineParts.push(liChild);
      }

      const itemTitle = normalizeMultilineTitle(extractInlineText(titleInlineParts));
      const itemId = createNode(parentId, itemTitle || "Topic");
      if (!itemId) continue;

      for (const noteEl of noteElements) {
        appendNote(itemId, htmlElementToMarkdown(noteEl));
      }

      for (const nested of nestedLists) {
        walkList(nested, itemId);
      }
    }
  };

  const walkBlockElements = (elements: HtmlAstNode[]) => {
    let strayInline: HtmlAstNode[] = [];
    const flushStrayInline = () => {
      if (strayInline.length === 0) return;
      const text = normalizeMultilineTitle(renderInlineMarkdown(strayInline));
      strayInline = [];
      if (!text) return;
      if (lastNodeId) {
        appendNote(lastNodeId, text);
      } else {
        createNode(null, text);
      }
    };

    for (const node of elements) {
      if (node.type === "text") {
        if (node.text.trim()) {
          strayInline.push(node);
        }
        continue;
      }

      const { tag } = node;

      if (isNoteContainerElement(node)) {
        flushStrayInline();
        const noteMd = htmlElementToMarkdown(node);
        if (noteMd) {
          if (lastNodeId) {
            appendNote(lastNodeId, noteMd);
          } else {
            createNode(null, noteMd);
          }
        }
        continue;
      }

      const hMatch = tag.match(HEADING_RE);
      if (hMatch) {
        flushStrayInline();
        const level = Number(hMatch[1]);
        const titleText = extractNodeTitle(node);
        if (!titleText) continue;

        while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= level) {
          headingStack.pop();
        }
        const parentId =
          headingStack.length > 0 ? headingStack[headingStack.length - 1].nodeId : null;
        const createdId = createNode(parentId, titleText);
        if (createdId) {
          headingStack.push({ level, nodeId: createdId });
        }
        continue;
      }

      if (tag === "ul" || tag === "ol") {
        flushStrayInline();
        const parentId =
          headingStack.length > 0 ? headingStack[headingStack.length - 1].nodeId : null;
        walkList(node, parentId);
        continue;
      }

      if (tag === "p" || tag === "pre") {
        flushStrayInline();
        const md = htmlElementToMarkdown(node);
        if (md) {
          if (lastNodeId) {
            appendNote(lastNodeId, md);
          } else {
            createNode(null, md);
          }
        }
        continue;
      }

      if (CONTAINER_TAGS.has(tag)) {
        flushStrayInline();
        walkBlockElements(node.children);
        continue;
      }

      strayInline.push(node);
    }

    flushStrayInline();
  };

  walkBlockElements(body.children);

  if (rootIds.length === 0) {
    throw new Error("No mind map outline headings or list items found in HTML file");
  }

  const resolvedTitle =
    htmlTitle ||
    nodes[rootIds[0]]?.text.split("\n")[0].replace(/[*#`]/g, "").trim().slice(0, 60) ||
    fallbackTitle;

  return {
    title: resolvedTitle,
    rootIds,
    nodes,
  };
}
