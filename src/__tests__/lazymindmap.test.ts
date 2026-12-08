import { describe, expect, it, vi } from "vitest";
import type { LayoutNodeInfo } from "../types/mindmap";
import {
  buildExportSvgString,
  importMapFromFileContent,
  serializeMapAsFreeMind,
  serializeMapAsMarkdown,
  serializeMapAsMindMup,
} from "../utils/exporters";
import { extractMarkdownFromHtml, renderRichNodeContent } from "../utils/llmMathNormalizer";
import {
  buildMindMapSystemPrompt,
  callLlmProvider,
  clearLlmComposerDraft,
  createNewConversation,
  deriveConversationTitle,
  findRelatedNodes,
  LLM_CONVERSATIONS_STORAGE_KEY,
  LLM_DRAFT_STORAGE_KEY,
  LLM_HISTORY_STORAGE_KEY,
  LlmApiError,
  loadLlmComposerDraftSync,
  loadLlmConversations,
  parseAndApplyLlmResponse,
  saveLlmComposerDraftSync,
  saveLlmConversations,
} from "../utils/llmMindMapAgent";
import { parseMarkdownToSubtree } from "../utils/markdownToSubtree";
import {
  hasSeenOnboardingBit,
  markOnboardingBitSeen,
  ONBOARDING_BIT_AI_TIP,
  ONBOARDING_BIT_FIRST_NODE,
  ONBOARDING_BIT_SEARCH_TIP,
  ONBOARDING_BIT_TOUR_SEEN,
  ONBOARDING_MAX_BITMASK,
  ONBOARDING_SCHEMA_VERSION,
  ONBOARDING_STORAGE_KEY,
  parseOnboardingState,
  readOnboardingState,
  shouldShowGuestOnboarding,
  writeOnboardingState,
} from "../utils/storage";
import {
  applyPinchAndPanTransform,
  computeDampedZoomFactor,
  computeKeyboardInset,
  computeNodeKeyboardPanOffset,
  computeResizedNodeDimensions,
  getTwoPointerMetrics,
  hasExceededSlop,
  isTouchOrPenPointer,
  MAX_ZOOM_SCALE,
  MIN_ZOOM_SCALE,
  shouldEnterEditOnSelectedClick,
  shouldStartNodeDrag,
  ZOOM_SENSITIVITY,
} from "../utils/pointerGestures";
import {
  buildCrossLinkPath,
  clampCrossLinkLabel,
  clampViewport,
  computeFitViewport,
  computeMindMapLayout,
  countSentences,
  DEFAULT_NODE_MAX_WIDTH,
  DEFAULT_NODE_MIN_WIDTH,
  getNodeEdgeMidpoint,
  hasLayoutOverlap,
  MAX_CROSSLINK_LABEL_CHARS,
  MAX_CROSSLINK_LABEL_SENTENCES,
  resolveBoundingBoxOverlaps,
  ROOT_TREE_GAP,
  TIDY_GRID_SIZE,
  wrapCrossLinkLabelLines,
} from "../utils/layoutEngine";
import {
  findSearchMatches,
  formatSearchIndexBadge,
  getNodeBreadcrumb,
  getPageForMatchIndex,
  getWrappedSearchIndex,
  paginateSearchResults,
  SEARCH_PAGE_SIZE,
  splitTextByQuery,
} from "../utils/searchUtils";
import {
  addChildNode,
  addDetachedRootNode,
  addSiblingNode,
  applyCollapseState,
  collapseToLevel,
  computeDragDropHint,
  createBlankMap,
  createInitialMap,
  detachNodesToRoots,
  detachNodeToRoot,
  expandAllNodes,
  expandAncestors,
  getMaxDepth,
  getNodeFormattingState,
  getNodeMoveCapabilities,
  getVisibleDragPreviewIds,
  insertParentNode,
  moveNodeRelative,
  nodeHasContent,
  removeAllPhotosFromNodes,
  reorderSibling,
  repositionNode,
  resetNodesColor,
  resizeNodesBatch,
  setBatchCollapse,
  setNodesColor,
  tidyUpDocument,
  toggleAllTasksInNodes,
  toggleBatchFormatting,
  toggleCollapseNode,
  updateBatchPhotoProps,
} from "../utils/treeOps";

describe("Universal LLM Math Normalizer", () => {
  it("renders ChatGPT/DeepSeek \\(...\\) and \\[...\\] delimiters via KaTeX", () => {
    const html = renderRichNodeContent(
      "Inline \\(E = mc^2\\) and block:\n\\[\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n\\]"
    );
    expect(html).toContain('class="katex"');
    expect(html).toContain('class="katex-display"');
    expect(html).not.toContain("\\(");
    expect(html).not.toContain("\\[");
  });

  it("renders double-escaped \\\\(...\\\\) and \\\\[...\\\\] delimiters", () => {
    const html = renderRichNodeContent("Inline \\\\(a^2 + b^2 = c^2\\\\) and \\\\[\\sum_{i=1}^n i\\\\]");
    expect(html).toContain('class="katex"');
    expect(html).toContain('class="katex-display"');
  });

  it("renders standard $...$, $$...$$, spaced $ x^2 $, and GitHub $`...`$ while protecting underscores", () => {
    const html = renderRichNodeContent(
      "Vars $x_{i,1} + x_{i,2}$, spaced $ y^2 + 1 $, GitHub $`\\alpha + \\beta`$\n$$\nz = \\frac{1}{2}\n$$"
    );
    expect(html).toContain('class="katex"');
    expect(html).toContain('class="katex-display"');
    expect(html).not.toContain("<em>");
  });

  it("keeps plain currency text like $100 to $200 unparsed as plain prose", () => {
    const html = renderRichNodeContent("Budget is $100 to $200 for Q1.");
    expect(html).not.toContain('class="katex"');
    expect(html).toContain("$100 to $200");
  });

  it("renders Claude bare LaTeX environments (align, pmatrix) and mhchem formulas", () => {
    const html = renderRichNodeContent(
      "\\begin{align} a &= b + c \\\\ d &= e + f \\end{align}\n\n\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}\n\n$\\ce{H2O}$"
    );
    expect(html).toContain('class="katex-display"');
    expect(html).toContain('class="katex"');
  });

  it("renders Gemini ```math and ```latex fenced blocks as KaTeX display math", () => {
    const mathHtml = renderRichNodeContent("```math\n\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J}\n```");
    const latexHtml = renderRichNodeContent("```latex\n\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1\n```");
    expect(mathHtml).toContain('class="katex-display"');
    expect(latexHtml).toContain('class="katex-display"');
  });

  it("renders syntax-highlighted code blocks with Copy button and Mermaid SVG flowcharts", () => {
    const codeHtml = renderRichNodeContent("```python\ndef add(a, b):\n    return a + b\n```");
    expect(codeHtml).toContain("mf-copy-code-btn");
    expect(codeHtml).toContain("hljs-keyword");

    const mermaidHtml = renderRichNodeContent("```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```");
    expect(mermaidHtml).toContain("<svg");
    expect(mermaidHtml).toContain("Start");
  });

  it("extracts KaTeX annotation LaTeX from DOM clipboard HTML without duplicating visual text", () => {
    const chatGptCopiedHtml =
      '<p>Formula: <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>E</mi></mrow><annotation encoding="application/x-tex">E = mc^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">Emc2</span></span> done.</p>';
    const md = extractMarkdownFromHtml(chatGptCopiedHtml);
    expect(md).toContain("$E = mc^2$");
    expect(md).not.toContain("Emc2");
  });

  it("marks task checklist items with mf-task-item without altering rich inline formatting or normal bullets", () => {
    const html = renderRichNodeContent(
      "Tasks:\n- [x] Universal **LLM** math $E=mc^2$\n- [ ] Press `Space` to edit me\n\nBullets:\n- Regular bullet"
    );
    expect(html).toContain('<li class="mf-task-item">');
    expect(html).toContain("mf-task-checkbox");
    expect(html).toContain("<strong>LLM</strong>");
    expect(html).toContain('class="katex"');
    expect(html).toContain('<code class="mf-inline-code">Space</code>');
    expect(html).toContain("<li>Regular bullet</li>");
  });
});

describe("LLM Markdown Subtree Parser", () => {
  it("splits headings, nested lists, code blocks, and block math into hierarchical nodes", () => {
    const md = `# Physics Review
## Kinematics
- Velocity: \\(v = \\frac{dx}{dt}\\)
  - Acceleration: $a = \\frac{dv}{dt}$
## Simulation
\`\`\`python
print("simulating")
\`\`\`
\\[
F = ma
\\]`;

    const branches = parseMarkdownToSubtree(md);
    expect(branches).toHaveLength(1);
    expect(branches[0].text).toBe("Physics Review");
    expect(branches[0].children).toHaveLength(2);
    expect(branches[0].children[0].text).toBe("Kinematics");
    expect(branches[0].children[0].children[0].children[0].text).toContain("Acceleration");
    expect(branches[0].children[1].text).toContain("```python");
    expect(branches[0].children[1].text).toContain("F = ma");
  });
});

describe("Layout Engine and Tree Operations", () => {
  it("computes valid layouts across mindmap, tree-right, and org-chart modes", () => {
    const doc = createInitialMap();
    const radial = computeMindMapLayout(doc);
    expect(Object.keys(radial).length).toBe(Object.keys(doc.nodes).length);

    const tree = computeMindMapLayout({ ...doc, layout: "tree-right" });
    const rootRight = tree[doc.rootIds[0]];
    const childRight = tree[doc.nodes[doc.rootIds[0]].childrenIds[0]];
    expect(childRight.x).toBeGreaterThan(rootRight.x);

    const org = computeMindMapLayout({ ...doc, layout: "org-chart" });
    const rootOrg = org[doc.rootIds[0]];
    const childOrg = org[doc.nodes[doc.rootIds[0]].childrenIds[0]];
    expect(childOrg.y).toBeGreaterThan(rootOrg.y);
  });

  it("allocates auto node widths between min and max bounds and allows explicit width overrides", () => {
    let doc = createBlankMap("Root");
    const rootId = doc.rootIds[0];

    const shortRes = addChildNode(doc, rootId, "Short");
    doc = shortRes.doc;
    const mediumRes = addChildNode(doc, rootId, "Spanning Trees and Minimum Weight");
    doc = mediumRes.doc;
    const longRes = addChildNode(
      doc,
      rootId,
      "This is a very long node description that should grow automatically up to the default max width and wrap cleanly without stretching across the entire canvas."
    );
    doc = longRes.doc;
    const wideRes = addChildNode(doc, rootId, "Explicitly wide custom node");
    doc = resizeNodesBatch(wideRes.doc, [wideRes.newId], { width: 520 });

    const layout = computeMindMapLayout(doc);
    expect(layout[shortRes.newId].width).toBeGreaterThanOrEqual(DEFAULT_NODE_MIN_WIDTH);
    expect(layout[shortRes.newId].width).toBeLessThan(layout[mediumRes.newId].width);
    expect(layout[mediumRes.newId].width).toBeLessThanOrEqual(DEFAULT_NODE_MAX_WIDTH);
    expect(layout[longRes.newId].width).toBe(DEFAULT_NODE_MAX_WIDTH);
    expect(layout[wideRes.newId].width).toBe(520);
  });

  it("respects custom horizontalGap for edge distance between nodes", () => {
    const doc = createInitialMap();
    const compact = computeMindMapLayout({ ...doc, layout: "tree-right", horizontalGap: 48 });
    const wide = computeMindMapLayout({ ...doc, layout: "tree-right", horizontalGap: 180 });
    const childId = doc.nodes[doc.rootIds[0]].childrenIds[0];
    const compactGap = compact[childId].x - (compact[doc.rootIds[0]].x + compact[doc.rootIds[0]].width);
    const wideGap = wide[childId].x - (wide[doc.rootIds[0]].x + wide[doc.rootIds[0]].width);
    expect(compactGap).toBe(48);
    expect(wideGap).toBe(180);
  });

  it("supports contrast, colorful, and custom node/edge color modes and switches to custom automatically", () => {
    const base = createInitialMap();
    const rootId = base.rootIds[0];
    const firstChildId = base.nodes[rootId].childrenIds[0];

    const contrastLight = computeMindMapLayout({ ...base, colorMode: "contrast" }, undefined, false);
    const contrastDark = computeMindMapLayout({ ...base, colorMode: "contrast" }, undefined, true);
    expect(contrastLight[rootId].branchColor).toBe("#1e293b");
    expect(contrastLight[firstChildId].branchColor).toBe("#1e293b");
    expect(contrastDark[rootId].branchColor).toBe("#e2e8f0");
    expect(contrastDark[firstChildId].branchColor).toBe("#e2e8f0");

    const customDoc = setNodesColor(base, [firstChildId], {
      edgeColor: "#ff00aa",
      borderColor: "#ff00aa",
    });
    expect(customDoc.colorMode).toBe("custom");
    const customLayout = computeMindMapLayout(customDoc);
    expect(customLayout[firstChildId].branchColor).toBe("#ff00aa");
    const grandChildId = customDoc.nodes[firstChildId].childrenIds[0];
    expect(customLayout[grandChildId].branchColor).toBe("#ff00aa");

    const backToColorful = computeMindMapLayout({ ...customDoc, colorMode: "colorful" });
    expect(backToColorful[firstChildId].branchColor).not.toBe("#ff00aa");
  });

  it("supports collapseToLevel, expandAllNodes, toggleCollapseNode, and hierarchy edits", () => {
    let doc = createInitialMap();
    const rootId = doc.rootIds[0];

    // Collapse to level 1 (root children visible, level 2 hidden)
    doc = collapseToLevel(doc, 1);
    let layouts = computeMindMapLayout(doc);
    expect(layouts[doc.nodes[rootId].childrenIds[0]]).toBeDefined();
    expect(layouts["node-math-chatgpt"]).toBeUndefined();

    // Expand all restores grandchildren
    doc = expandAllNodes(doc);
    layouts = computeMindMapLayout(doc);
    expect(layouts["node-math-chatgpt"]).toBeDefined();

    // Fold single branch
    doc = toggleCollapseNode(doc, "node-math");
    expect(doc.nodes["node-math"].collapsed).toBe(true);

    // Add child, sibling above, insert parent, reorder, detach, and detached root
    const childRes = addChildNode(doc, rootId, "Branch X");
    doc = childRes.doc;
    const sibRes = addSiblingNode(doc, childRes.newId, "above", "Branch Before X");
    doc = sibRes.doc;
    const parentChildren = doc.nodes[rootId].childrenIds;
    expect(parentChildren.indexOf(sibRes.newId)).toBeLessThan(parentChildren.indexOf(childRes.newId));

    const insRes = insertParentNode(doc, childRes.newId, "Wrapper");
    doc = insRes.doc;
    expect(doc.nodes[childRes.newId].parentId).toBe(insRes.newId);

    doc = reorderSibling(doc, childRes.newId, -1);
    doc = detachNodeToRoot(doc, childRes.newId, { x: 200, y: 200 });
    expect(doc.rootIds).toContain(childRes.newId);

    const detRes = addDetachedRootNode(doc, { x: 300, y: 300 }, "Detached");
    expect(detRes.doc.rootIds).toContain(detRes.newId);
  });

  it("supports batch color selection, node resizing, task toggling, formatting, and photo actions", () => {
    let doc = createInitialMap();
    const allIds = Object.keys(doc.nodes);

    // 1. Batch color updates + reset across all selected nodes
    doc = setNodesColor(doc, allIds, {
      color: "#1e293b",
      borderColor: "#38bdf8",
      textColor: "#f8fafc",
    });
    for (const id of allIds) {
      expect(doc.nodes[id].style?.color).toBe("#1e293b");
      expect(doc.nodes[id].style?.borderColor).toBe("#38bdf8");
      expect(doc.nodes[id].style?.textColor).toBe("#f8fafc");
    }
    doc = resetNodesColor(doc, allIds);
    expect(doc.nodes[allIds[0]].style?.color).toBeUndefined();

    // 2. Resizable nodes reflected in layout engine
    doc = resizeNodesBatch(doc, ["node-math"], { width: 420, minHeight: 160 });
    const resizedLayout = computeMindMapLayout(doc)["node-math"];
    expect(resizedLayout.width).toBe(420);
    expect(resizedLayout.height).toBeGreaterThanOrEqual(160);
    doc = resizeNodesBatch(doc, ["node-math"], "auto");
    expect(doc.nodes["node-math"].style?.width).toBeUndefined();

    // 3. Batch task toggling & formatting & collapse
    doc = toggleAllTasksInNodes(doc, ["node-media-check"], true);
    expect(doc.nodes["node-media-check"].text).not.toContain("- [ ]");
    doc = toggleBatchFormatting(doc, ["node-math-chatgpt"], "**");
    expect(doc.nodes["node-math-chatgpt"].text.startsWith("**")).toBe(true);
    doc = setBatchCollapse(doc, ["node-math", "node-code"], true);
    expect(doc.nodes["node-math"].collapsed).toBe(true);
    expect(doc.nodes["node-code"].collapsed).toBe(true);

    // 4. Photo actions across selected nodes
    doc.nodes["node-media"].images = [
      { id: "img-1", url: "/uploads/test.png", name: "test.png", width: 180 },
    ];
    doc = updateBatchPhotoProps(doc, allIds, {
      width: 300,
      position: "bottom",
      align: "center",
      fit: "cover",
      caption: "Architecture",
    });
    expect(doc.nodes["node-media"].images?.[0].width).toBe(300);
    expect(doc.nodes["node-media"].images?.[0].position).toBe("bottom");
    expect(doc.nodes["node-media"].images?.[0].caption).toBe("Architecture");

    doc = removeAllPhotosFromNodes(doc, ["node-media"]);
    expect(doc.nodes["node-media"].images).toEqual([]);
  });

  it("computes getMaxDepth regardless of collapsed state and preserves collapse state across undo/redo snapshots", () => {
    const blank = createBlankMap();
    expect(getMaxDepth(blank)).toBe(0);

    const initial = createInitialMap();
    expect(getMaxDepth(initial)).toBeGreaterThanOrEqual(2);

    // Collapsing branches does not reduce getMaxDepth
    const collapsedLevel1 = collapseToLevel(initial, 1);
    expect(getMaxDepth(collapsedLevel1)).toBe(getMaxDepth(initial));

    // When nothing differs (treating undefined as false), applyCollapseState returns exact same reference
    const expanded = expandAllNodes(initial);
    expect(applyCollapseState(initial, expanded)).toBe(initial);

    // Copies collapsed state for shared IDs while leaving target-only nodes untouched
    const targetWithExtra = addChildNode(initial, "node-math", "Target only child");
    targetWithExtra.doc.nodes[targetWithExtra.newId].collapsed = true;
    targetWithExtra.doc.nodes["node-code"].collapsed = true;
    const sourceWithChanges = toggleCollapseNode(
      collapseToLevel(initial, 1),
      "node-code"
    );
    const merged = applyCollapseState(targetWithExtra.doc, sourceWithChanges);
    expect(merged).not.toBe(targetWithExtra.doc);
    expect(merged.updatedAt).toBe(targetWithExtra.doc.updatedAt);
    expect(merged.nodes["node-math"].collapsed).toBe(true);
    expect(merged.nodes["node-code"].collapsed).toBe(false);
    expect(merged.nodes[targetWithExtra.newId].collapsed).toBe(true);
  });

  it("reorders same-side siblings up/down and moves branches left/right relative to parent", () => {
    const initial = createInitialMap();
    const beforeLayout = computeMindMapLayout(initial);
    // In starter map: node-math & node-shortcuts are on right; node-code & node-media are on left
    expect(beforeLayout["node-math"].side).toBe("right");
    expect(beforeLayout["node-shortcuts"].side).toBe("right");
    expect(beforeLayout["node-shortcuts"].y).toBeGreaterThan(beforeLayout["node-math"].y);

    // Moving node-shortcuts up swaps it above node-math on the right side
    const movedUp = moveNodeRelative(initial, "node-shortcuts", "up");
    const upLayout = computeMindMapLayout(movedUp);
    expect(upLayout["node-shortcuts"].y).toBeLessThan(upLayout["node-math"].y);
    expect(upLayout["node-code"].side).toBe("left");
    expect(upLayout["node-media"].side).toBe("left");

    // Capabilities reflect top/bottom/side boundaries
    const shortcutsCaps = getNodeMoveCapabilities(movedUp, "node-shortcuts");
    expect(shortcutsCaps).toEqual({
      canMoveUp: false,
      canMoveDown: true,
      canMoveLeft: true,
      canMoveRight: false,
    });

    // Moving node-math from right to left flips both it and its children to left side
    const movedLeft = moveNodeRelative(movedUp, "node-math", "left");
    const leftLayout = computeMindMapLayout(movedLeft);
    expect(leftLayout["node-math"].side).toBe("left");
    expect(leftLayout["node-math"].x).toBeLessThan(leftLayout[movedLeft.rootIds[0]].x);
    expect(leftLayout["node-math-chatgpt"].side).toBe("left");

    // Moving node-math back to right restores it to right side
    const movedBackRight = moveNodeRelative(movedLeft, "node-math", "right");
    expect(computeMindMapLayout(movedBackRight)["node-math"].side).toBe("right");

    // In tree-right mode, moving one child left switches layout to mindmap while preserving other right children
    const treeDoc = { ...initial, layout: "tree-right" as const };
    const treeMovedLeft = moveNodeRelative(treeDoc, "node-code", "left");
    expect(treeMovedLeft.layout).toBe("mindmap");
    const treeMovedLayout = computeMindMapLayout(treeMovedLeft);
    expect(treeMovedLayout["node-code"].side).toBe("left");
    expect(treeMovedLayout["node-math"].side).toBe("right");

    // In org-chart mode, left/right moves siblings horizontally
    const orgDoc = { ...initial, layout: "org-chart" as const };
    const orgBefore = computeMindMapLayout(orgDoc);
    expect(orgBefore["node-code"].x).toBeGreaterThan(orgBefore["node-math"].x);
    const orgSwapped = moveNodeRelative(orgDoc, "node-code", "left");
    const orgAfter = computeMindMapLayout(orgSwapped);
    expect(orgAfter["node-code"].x).toBeLessThan(orgAfter["node-math"].x);
  });

  it("repositions nodes via drag-and-drop before/after siblings, across sides, and inside new parents", () => {
    const initial = createInitialMap();

    // Drag node-math (right) before node-code (left) -> moves to left side above node-code
    const movedToLeftTop = repositionNode(initial, "node-math", "node-code", "before", "left");
    const leftTopLayout = computeMindMapLayout(movedToLeftTop);
    expect(leftTopLayout["node-math"].side).toBe("left");
    expect(leftTopLayout["node-math"].y).toBeLessThan(leftTopLayout["node-code"].y);
    expect(leftTopLayout["node-math-chatgpt"].side).toBe("left");

    // Drag node-math-chatgpt inside node-shortcuts -> reparents under node-shortcuts on right side
    const reparented = repositionNode(movedToLeftTop, "node-math-chatgpt", "node-shortcuts", "inside");
    expect(reparented.nodes["node-math-chatgpt"].parentId).toBe("node-shortcuts");
    expect(reparented.nodes["node-math"].childrenIds).not.toContain("node-math-chatgpt");
    expect(computeMindMapLayout(reparented)["node-math-chatgpt"].side).toBe("right");

    // Dropping a parent inside its own descendant is ignored
    const invalidDrop = repositionNode(initial, "node-math", "node-math-chatgpt", "inside");
    expect(invalidDrop).toBe(initial);
  });
});

describe("LLM Mind Map Assistant Agent", () => {
  it("identifies related existing nodes from user prompt and falls back to selection", () => {
    const doc = createInitialMap();

    const mathMatches = findRelatedNodes(doc, "Update the Universal LLM Math equations", ["node-code"]);
    expect(mathMatches[0].id).toBe("node-math");

    const fallbackMatches = findRelatedNodes(doc, "add three fresh brainstorming ideas", ["node-shortcuts"]);
    expect(fallbackMatches[0].id).toBe("node-shortcuts");
  });

  it("modifies existing nodes, creates child/root nodes, attaches all file types, and reports affected nodes", () => {
    const doc = createInitialMap();
    const uploadedFiles = [
      {
        id: "f-pdf",
        name: "spec.pdf",
        url: "/uploads/spec.pdf",
        mimeType: "application/pdf",
        size: 12000,
      },
      {
        id: "f-zip",
        name: "bundle.zip",
        url: "/uploads/bundle.zip",
        mimeType: "application/zip",
        size: 48000,
      },
      {
        id: "f-img",
        name: "diagram.png",
        url: "/uploads/diagram.png",
        mimeType: "image/png",
        size: 9500,
      },
    ];

    const llmReply = `\`\`\`json
{
  "explanation": "Updated **Universal LLM Math** with Euler's identity, added a branch under **Code, Diagrams & Tables**, and created a new root.",
  "operations": [
    {
      "type": "modify_node",
      "nodeId": "node-math",
      "appendText": "Euler: $e^{i\\\\pi} + 1 = 0$",
      "newNotes": "Derived from Taylor series",
      "attachFiles": true
    },
    {
      "type": "create_child_nodes",
      "parentId": "node-code",
      "branches": [
        {
          "text": "API Reference",
          "children": [{ "text": "POST /api/llm/chat" }]
        }
      ]
    },
    {
      "type": "create_root_node",
      "text": "Deployment Checklist"
    }
  ]
}
\`\`\``;

    const applied = parseAndApplyLlmResponse(doc, llmReply, doc.rootIds[0], uploadedFiles);
    expect(applied.doc.nodes["node-math"].text).toContain("Euler:");
    expect(applied.doc.nodes["node-math"].notes).toBe("Derived from Taylor series");
    expect(applied.doc.nodes["node-math"].attachments).toHaveLength(2);
    expect(applied.doc.nodes["node-math"].attachments?.map((a) => a.name)).toEqual([
      "spec.pdf",
      "bundle.zip",
    ]);
    expect(applied.doc.nodes["node-math"].images).toHaveLength(1);
    expect(applied.doc.nodes["node-math"].images?.[0].name).toBe("diagram.png");

    const codeChildren = applied.doc.nodes["node-code"].childrenIds;
    const apiRefId = codeChildren.find((id) => applied.doc.nodes[id]?.text === "API Reference");
    expect(apiRefId).toBeDefined();
    expect(applied.doc.nodes[apiRefId!].childrenIds).toHaveLength(1);

    expect(applied.doc.rootIds.length).toBe(2);
    expect(applied.affectedNodes.some((n) => n.nodeId === "node-math" && n.action === "modified")).toBe(
      true
    );
    expect(
      applied.affectedNodes.some((n) => n.nodeId === "node-code" && n.action === "created_under")
    ).toBe(true);
    expect(applied.affectedNodes.some((n) => n.action === "created_root")).toBe(true);
  });

  it("falls back to Markdown subtree insertion and reports created nodes when LLM returns plain Markdown", () => {
    const doc = createInitialMap();
    const mdReply = `# Research Plan
- Literature Review
- Prototype`;
    const applied = parseAndApplyLlmResponse(doc, mdReply, "node-code", []);
    expect(applied.doc.nodes["node-code"].childrenIds.length).toBeGreaterThan(
      doc.nodes["node-code"].childrenIds.length
    );
    expect(applied.affectedNodes.some((n) => n.nodeId === "node-code" && n.action === "created_under")).toBe(
      true
    );
    expect(applied.affectedNodes.some((n) => n.action === "created_node")).toBe(true);
  });

  it("rejects missing API key and surfaces exact API error messages", async () => {
    await expect(
      callLlmProvider({
        config: { provider: "openai", apiKey: "   ", model: "gpt-4o-mini" },
        systemPrompt: "sys",
        messages: [],
      })
    ).rejects.toThrow(/API key/i);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Incorrect API key provided: sk-bad" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      await callLlmProvider({
        config: { provider: "openai", apiKey: "sk-bad", model: "gpt-4o-mini" },
        systemPrompt: "sys",
        messages: [
          { id: "m1", role: "user", content: "Hello", createdAt: new Date().toISOString() },
        ],
      });
      expect.unreachable("Expected callLlmProvider to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(LlmApiError);
      expect((err as LlmApiError).message).toBe("Incorrect API key provided: sk-bad");
      expect((err as LlmApiError).status).toBe(401);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends active trial model/provider and omits baseUrl and temperature in trial mode", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, text: "{\"explanation\":\"ok\",\"operations\":[]}" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      await callLlmProvider({
        config: {
          provider: "gemini",
          apiKey: "",
          model: "gemini-4-hydrogen",
          baseUrl: "https://custom.invalid/v1",
          mode: "trial",
          temperature: 0.2,
        },
        mode: "trial",
        authToken: "tok_test",
        deviceFingerprint: "fp_test",
        systemPrompt: "sys",
        messages: [
          { id: "m1", role: "user", content: "Hello", createdAt: new Date().toISOString() },
        ],
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("/api/llm/chat");
      const sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      expect(sentBody.mode).toBe("trial");
      expect(sentBody.provider).toBe("gemini");
      expect(sentBody.model).toBe("gemini-4-hydrogen");
      expect("baseUrl" in sentBody).toBe(false);
      expect("temperature" in sentBody).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("derives conversation titles, migrates legacy history, and persists conversations without heavy dataUrls", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      expect(deriveConversationTitle([])).toBe("New Conversation");
      expect(
        deriveConversationTitle([
          {
            id: "u1",
            role: "user",
            content: "# Add **Quantum Computing**\nwith `qubits` and gates for beginners and experts",
            createdAt: "2026-11-24T00:00:00.000Z",
          },
        ])
      ).toBe("Add Quantum Computing with qubits and g…");

      // Legacy migration from lazymindmap:llmChatHistory
      store.set(
        LLM_HISTORY_STORAGE_KEY,
        JSON.stringify([
          {
            id: "legacy-1",
            role: "user",
            content: "Summarize physics nodes",
            createdAt: "2026-11-24T00:00:00.000Z",
          },
        ])
      );
      const migrated = loadLlmConversations();
      expect(migrated).toHaveLength(1);
      expect(migrated[0].title).toBe("Summarize physics nodes");
      expect(migrated[0].messages).toHaveLength(1);

      // Saving strips dataUrl blobs while retaining metadata
      const conv = createNewConversation([
        {
          id: "m-file",
          role: "user",
          content: "Inspect PDF",
          createdAt: "2026-11-24T00:01:00.000Z",
          files: [
            {
              id: "f1",
              name: "paper.pdf",
              url: "/uploads/paper.pdf",
              mimeType: "application/pdf",
              size: 2048,
              dataUrl: "data:application/pdf;base64,AAAA",
            },
          ],
        },
      ]);
      saveLlmConversations([conv, ...migrated]);
      const rawSaved = store.get(LLM_CONVERSATIONS_STORAGE_KEY);
      expect(rawSaved).toBeDefined();
      expect(rawSaved).not.toContain("data:application/pdf;base64,AAAA");

      const reloaded = loadLlmConversations();
      expect(reloaded).toHaveLength(2);
      expect(reloaded[0].messages[0].files?.[0].name).toBe("paper.pdf");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("persists AI composer prompt text and staged files across reloads and clears on submit", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      saveLlmComposerDraftSync("Draft prompt about Quantum Computing", [
        {
          id: "chatf_1",
          name: "diagram.png",
          url: "/uploads/diagram.png",
          mimeType: "image/png",
          size: 4096,
          dataUrl: "data:image/png;base64,iVBORw0KGgo=",
          textContent: undefined,
        },
        {
          id: "chatf_2",
          name: "notes.md",
          url: "/uploads/notes.md",
          mimeType: "text/markdown",
          size: 120,
          textContent: "# Quantum Notes\n- Qubit",
        },
      ]);

      const loaded = loadLlmComposerDraftSync();
      expect(loaded.prompt).toBe("Draft prompt about Quantum Computing");
      expect(loaded.files).toHaveLength(2);
      expect(loaded.files[0]).toMatchObject({
        id: "chatf_1",
        name: "diagram.png",
        mimeType: "image/png",
        dataUrl: "data:image/png;base64,iVBORw0KGgo=",
      });
      expect(loaded.files[1].textContent).toBe("# Quantum Notes\n- Qubit");

      // Saving empty prompt + files clears draft from localStorage
      saveLlmComposerDraftSync("", []);
      expect(store.has(LLM_DRAFT_STORAGE_KEY)).toBe(false);
      expect(loadLlmComposerDraftSync()).toEqual({ prompt: "", files: [], updatedAt: 0 });

      // Oversized file payload still preserves prompt text with hasIdbFiles flag
      saveLlmComposerDraftSync("Keep my prompt even with huge file", [
        {
          id: "chatf_big",
          name: "large.pdf",
          url: "/uploads/large.pdf",
          mimeType: "application/pdf",
          size: 2_000_000,
          dataUrl: `data:application/pdf;base64,${"A".repeat(1_600_000)}`,
        },
      ]);
      const largeLoaded = loadLlmComposerDraftSync();
      expect(largeLoaded.prompt).toBe("Keep my prompt even with huge file");
      expect(largeLoaded.files).toEqual([]);
      expect(largeLoaded.hasIdbFiles).toBe(true);

      await clearLlmComposerDraft();
      expect(store.has(LLM_DRAFT_STORAGE_KEY)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("preserves prompt text in localStorage if QuotaExceededError is thrown on full draft payload", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (v.length > 500) {
          throw new Error("QuotaExceededError");
        }
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      saveLlmComposerDraftSync("Urgent prompt text", [
        {
          id: "chatf_q",
          name: "medium.txt",
          url: "/uploads/medium.txt",
          mimeType: "text/plain",
          size: 1000,
          textContent: "X".repeat(800),
        },
      ]);
      const loaded = loadLlmComposerDraftSync();
      expect(loaded.prompt).toBe("Urgent prompt text");
      expect(loaded.files).toEqual([]);
      expect(loaded.hasIdbFiles).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Cross-Link Label Limits and Smart Behind-Layer Placement", () => {
  it("enforces max 5 sentences and ~500 char limit for cross-link labels and wraps cleanly", () => {
    expect(countSentences("")).toBe(0);
    expect(countSentences("v1.2 connects cleanly. Next?")).toBe(2);

    const fiveSentences =
      "First sentence. Second sentence! Third sentence? Fourth sentence. Fifth sentence.";
    expect(countSentences(fiveSentences)).toBe(MAX_CROSSLINK_LABEL_SENTENCES);
    expect(clampCrossLinkLabel(fiveSentences)).toBe(fiveSentences);

    const sixSentences = `${fiveSentences} Sixth sentence should be trimmed.`;
    expect(clampCrossLinkLabel(sixSentences)).toBe(fiveSentences);

    const longProse = "a".repeat(MAX_CROSSLINK_LABEL_CHARS + 120);
    expect(clampCrossLinkLabel(longProse).length).toBe(MAX_CROSSLINK_LABEL_CHARS);

    const wrapped = wrapCrossLinkLabelLines(fiveSentences, 36);
    expect(wrapped.length).toBeGreaterThan(1);
    expect(wrapped.join(" ")).toBe(fiveSentences);
  });

  it("relocates obscured Behind-layer cross-link labels to the middle of available horizontal space and elevates label alone when map has no free space", () => {
    const from: LayoutNodeInfo = {
      id: "from",
      x: 0,
      y: 100,
      width: 120,
      height: 50,
      depth: 1,
      branchColor: "#2563eb",
      side: "left",
      rootId: "root",
    };
    const to: LayoutNodeInfo = {
      id: "to",
      x: 520,
      y: 100,
      width: 120,
      height: 50,
      depth: 1,
      branchColor: "#2563eb",
      side: "right",
      rootId: "root",
    };
    const blocker: LayoutNodeInfo = {
      id: "blocker",
      x: 240,
      y: 80,
      width: 140,
      height: 120,
      depth: 0,
      branchColor: "#2563eb",
      side: "center",
      rootId: "root",
    };

    // Unobscured Behind layer keeps default midpoint
    const clearBehind = buildCrossLinkPath(from, to, {
      layouts: { from, to },
      label: "depends on",
      layer: "behind",
    });
    expect(clearBehind.relocated).toBe(false);
    expect(clearBehind.forceLabelAbove).toBe(false);

    // Above layer stays at default midpoint even over a node
    const aboveOverNode = buildCrossLinkPath(from, to, {
      layouts: { from, to, blocker },
      label: "depends on",
      layer: "above",
    });
    expect(aboveOverNode.relocated).toBe(false);
    expect(aboveOverNode.forceLabelAbove).toBe(false);

    // Obscured Behind layer relocates into the open horizontal gap [380, 520] (middle ~450)
    const relocated = buildCrossLinkPath(from, to, {
      layouts: { from, to, blocker },
      label: "depends on",
      layer: "behind",
    });
    expect(relocated.relocated).toBe(true);
    expect(relocated.forceLabelAbove).toBe(false);
    expect(relocated.labelX).toBeGreaterThan(blocker.x + blocker.width);
    expect(relocated.labelX).toBeLessThan(to.x);

    // Densely packed map with no free horizontal or vertical space elevates text label alone
    const denseLayouts: Record<string, LayoutNodeInfo> = { from, to };
    let idx = 0;
    for (let x = 110; x <= 480; x += 110) {
      for (let y = 40; y <= 260; y += 60) {
        const id = `dense-${idx++}`;
        denseLayouts[id] = {
          id,
          x,
          y,
          width: 104,
          height: 54,
          depth: 1,
          branchColor: "#2563eb",
          side: "right",
          rootId: "root",
        };
      }
    }
    const denseResult = buildCrossLinkPath(from, to, {
      layouts: denseLayouts,
      label: "Dense cross-link dependency label",
      layer: "behind",
    });
    expect(denseResult.forceLabelAbove).toBe(true);
  });

  it("anchors cross-link endpoints to the middle edge of each node rather than node centers", () => {
    const leftNode: LayoutNodeInfo = {
      id: "left",
      x: 100,
      y: 200,
      width: 140,
      height: 60,
      depth: 1,
      branchColor: "#2563eb",
      side: "left",
      rootId: "root",
    };
    const rightNode: LayoutNodeInfo = {
      id: "right",
      x: 420,
      y: 200,
      width: 160,
      height: 80,
      depth: 1,
      branchColor: "#2563eb",
      side: "right",
      rootId: "root",
    };
    const bottomNode: LayoutNodeInfo = {
      id: "bottom",
      x: 110,
      y: 400,
      width: 120,
      height: 50,
      depth: 2,
      branchColor: "#2563eb",
      side: "down",
      rootId: "root",
    };

    const horizontalLink = buildCrossLinkPath(leftNode, rightNode);
    expect(horizontalLink.startPoint).toEqual({ x: 240, y: 230, side: "right" });
    expect(horizontalLink.endPoint).toEqual({ x: 420, y: 240, side: "left" });
    expect(horizontalLink.path.startsWith("M 240 230 Q ")).toBe(true);
    expect(horizontalLink.path.endsWith(" 420 240")).toBe(true);

    const verticalLink = buildCrossLinkPath(leftNode, bottomNode);
    expect(verticalLink.startPoint).toEqual({ x: 170, y: 260, side: "bottom" });
    expect(verticalLink.endPoint).toEqual({ x: 170, y: 400, side: "top" });

    expect(getNodeEdgeMidpoint(leftNode, 0, 230)).toEqual({ x: 100, y: 230, side: "left" });
    expect(getNodeEdgeMidpoint(leftNode, 170, 50)).toEqual({ x: 170, y: 200, side: "top" });
  });
});

describe("Multi-Root Non-Overlapping Layout & Node No-Fill State", () => {
  const getTreeBounds = (layouts: Record<string, LayoutNodeInfo>, rootId: string) => {
    const items = Object.values(layouts).filter((n) => n.rootId === rootId);
    return {
      minX: Math.min(...items.map((n) => n.x)),
      minY: Math.min(...items.map((n) => n.y)),
      maxX: Math.max(...items.map((n) => n.x + n.width)),
      maxY: Math.max(...items.map((n) => n.y + n.height)),
    };
  };

  const getMinNodePairGap = (
    layouts: Record<string, LayoutNodeInfo>,
    rootA: string,
    rootB: string
  ) => {
    const nodesA = Object.values(layouts).filter((n) => n.rootId === rootA);
    const nodesB = Object.values(layouts).filter((n) => n.rootId === rootB);
    let minGap = Infinity;
    for (const a of nodesA) {
      for (const b of nodesB) {
        const dx = Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width));
        const dy = Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height));
        minGap = Math.min(minGap, Math.max(dx, dy));
      }
    }
    return minGap;
  };

  it("automatically separates overlapping detached mind maps with at least ROOT_TREE_GAP across all layout modes", () => {
    let doc = createBlankMap("Primary Map");
    const root1 = doc.rootIds[0];
    doc = addChildNode(doc, root1, "Branch A").doc;
    doc = addChildNode(doc, root1, "Branch B").doc;

    // Add second detached root intentionally overlapping root1 at (0, 0)
    const det = addDetachedRootNode(doc, { x: 20, y: 10 }, "Second Mind Map");
    doc = det.doc;
    const root2 = det.newId;
    doc = addChildNode(doc, root2, "Second Branch 1").doc;

    for (const mode of ["mindmap", "tree-right", "org-chart"] as const) {
      const layouts = computeMindMapLayout({ ...doc, layout: mode });
      expect(getMinNodePairGap(layouts, root1, root2)).toBeGreaterThanOrEqual(ROOT_TREE_GAP);
    }
  });

  it("shifts an adjacent mind map automatically when an editing tree grows into it, and resolves 3 clustered maps", () => {
    let doc = createBlankMap("Root 1");
    const r1 = doc.rootIds[0];

    // Place Root 2 comfortably below Root 1 initially (not overlapping)
    const det2 = addDetachedRootNode(doc, { x: 0, y: 200 }, "Root 2");
    doc = det2.doc;
    const r2 = det2.newId;

    // Place Root 3 clustered tightly near Root 1 & Root 2
    const det3 = addDetachedRootNode(doc, { x: 30, y: 190 }, "Root 3");
    doc = det3.doc;
    const r3 = det3.newId;

    // Grow Root 1 with tall nodes so it expands vertically into Root 2 & Root 3
    for (let i = 0; i < 6; i++) {
      const res = addChildNode(doc, r1, `Topic ${i + 1}`);
      doc = resizeNodesBatch(res.doc, [res.newId], { width: 220, minHeight: 110 });
    }

    const layouts = computeMindMapLayout(doc);
    const rootList = [r1, r2, r3];
    for (let i = 0; i < rootList.length; i++) {
      for (let j = i + 1; j < rootList.length; j++) {
        expect(getMinNodePairGap(layouts, rootList[i], rootList[j])).toBeGreaterThanOrEqual(
          ROOT_TREE_GAP
        );
      }
    }

    // Distant non-overlapping root retains its exact coordinates
    let farDoc = createBlankMap("Near");
    const farDet = addDetachedRootNode(farDoc, { x: 1800, y: 1400 }, "Far Away");
    farDoc = farDet.doc;
    const farLayouts = computeMindMapLayout(farDoc);
    const farLayout = farLayouts[farDet.newId];
    expect(farLayout.x + farLayout.width / 2).toBe(1800);
    expect(farLayout.y + farLayout.height / 2).toBe(1400);
  });

  it("allows detached roots to move freely above and into open pockets around another tree without a bounding-box ceiling wall", () => {
    let doc = createInitialMap();
    const r1 = doc.rootIds[0];
    const baseLayouts = computeMindMapLayout(doc);
    const mainBounds = getTreeBounds(baseLayouts, r1);

    // 1. Placing a detached root in open whitespace directly above the main tree stays above it
    const abovePos = { x: 0, y: Math.round(mainBounds.minY - 140) };
    const detAbove = addDetachedRootNode(doc, abovePos, "Moved Above");
    const aboveLayouts = computeMindMapLayout(detAbove.doc);
    const placedAbove = aboveLayouts[detAbove.newId];
    expect(placedAbove.y + placedAbove.height / 2).toBe(abovePos.y);

    // 2. Placing a detached root inside an open whitespace pocket beside shorter branches (inside outer bbox, no node collision) stays put
    const pocketPos = { x: Math.round(mainBounds.maxX - 40), y: Math.round(mainBounds.minY - 90) };
    const detPocket = addDetachedRootNode(doc, pocketPos, "Open Pocket");
    const pocketLayouts = computeMindMapLayout(detPocket.doc);
    const placedPocket = pocketLayouts[detPocket.newId];
    expect(placedPocket.y + placedPocket.height / 2).toBe(pocketPos.y);

    // 3. During active drag (ignoreOverlapRootId), the dragged root moves freely even across another tree without snapping back
    const midCrossPos = { x: 0, y: 0 };
    const detDrag = addDetachedRootNode(doc, midCrossPos, "Dragging Across");
    const dragLayouts = computeMindMapLayout(detDrag.doc, undefined, false, {
      ignoreOverlapRootId: detDrag.newId,
    });
    const draggingInfo = dragLayouts[detDrag.newId];
    expect(Math.round(draggingInfo.x + draggingInfo.width / 2)).toBe(0);
    expect(Math.round(draggingInfo.y + draggingInfo.height / 2)).toBe(0);
  });

  it("supports explicit no-fill ('none') color option without leaking into branch/edge colors", () => {
    const base = createInitialMap();
    const targetId = "node-math";
    let doc = setNodesColor(base, [targetId], {
      color: "#2563eb",
      borderColor: "#10b981",
      edgeColor: "#e11d48",
      textColor: "#ffffff",
    });

    // Switching node fill to 'none' clears textColor, preserves border/edge color, and keeps custom mode
    doc = setNodesColor(doc, [targetId], { color: "none" });
    expect(doc.colorMode).toBe("custom");
    expect(doc.nodes[targetId].style?.color).toBe("none");
    expect(doc.nodes[targetId].style?.textColor).toBeUndefined();
    expect(doc.nodes[targetId].style?.borderColor).toBe("#10b981");
    expect(doc.nodes[targetId].style?.edgeColor).toBe("#e11d48");

    // A node with only color: "none" (no borderColor/edgeColor) must never turn branchColor into "none"
    const onlyNoFill = setNodesColor(base, [targetId], { color: "none" });
    const layouts = computeMindMapLayout(onlyNoFill);
    expect(layouts[targetId].branchColor).not.toBe("none");
    expect(layouts[targetId].branchColor.startsWith("#")).toBe(true);
  });

  it("computes zoom-to-fit viewport transform centered on all nodes", () => {
    const doc = createInitialMap();
    const layouts = computeMindMapLayout(doc);
    const fit = computeFitViewport(layouts, 1200, 800);
    expect(fit).not.toBeNull();
    expect(fit!.scale).toBeGreaterThanOrEqual(0.25);
    expect(fit!.scale).toBeLessThanOrEqual(1.35);

    // Every node bounding box fits inside the 1200x800 container
    for (const node of Object.values(layouts)) {
      const left = fit!.x + node.x * fit!.scale;
      const top = fit!.y + node.y * fit!.scale;
      const right = left + node.width * fit!.scale;
      const bottom = top + node.height * fit!.scale;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(1200);
      expect(bottom).toBeLessThanOrEqual(800);
    }

    expect(computeFitViewport({}, 1200, 800)).toBeNull();
  });
});

describe("Export / Import Fidelity & Rich Visual SVG Export", () => {
  it("imports multi-root plain Markdown without wrapping in an extra root node and keeps checklists inside their node", () => {
    const md = `# First Map Root
## Interactive Tasks
- [x] Universal LLM math pipeline
- [ ] Press \`Space\` to edit me

# Second Independent Root
## Marketing
- Social Media
- Print`;

    const imported = importMapFromFileContent("notes.md", md);
    expect(imported.rootIds).toHaveLength(2);
    const rootTexts = imported.rootIds.map((rid) => imported.nodes[rid].text);
    expect(rootTexts).toEqual(["First Map Root", "Second Independent Root"]);

    // First root has 1 child ("Interactive Tasks") containing the task checkboxes inline
    const firstRoot = imported.nodes[imported.rootIds[0]];
    expect(firstRoot.childrenIds).toHaveLength(1);
    const taskNode = imported.nodes[firstRoot.childrenIds[0]];
    expect(taskNode.text).toContain("- [x] Universal LLM math pipeline");
    expect(taskNode.text).toContain("- [ ] Press `Space` to edit me");
    expect(taskNode.childrenIds).toHaveLength(0);

    // Second root preserves its exact hierarchy
    const secondRoot = imported.nodes[imported.rootIds[1]];
    expect(secondRoot.childrenIds).toHaveLength(1);
    const mktNode = imported.nodes[secondRoot.childrenIds[0]];
    expect(mktNode.text).toBe("Marketing");
    expect(mktNode.childrenIds.map((cid) => imported.nodes[cid].text)).toEqual([
      "Social Media",
      "Print",
    ]);
  });

  it("preserves exact multi-root hierarchy, colors, formatting, stickers, and cross-links across .md, .mup, .mm, and .json round-trips", () => {
    let doc = createInitialMap();
    const detached = addDetachedRootNode(doc, { x: 420, y: 520 }, "Second Root 🚀");
    doc = detached.doc;
    const secondChild = addChildNode(doc, detached.newId, "**Bold** and $E=mc^2$");
    doc = secondChild.doc;
    doc = setNodesColor(doc, ["node-math", secondChild.newId], {
      color: "#1e293b",
      borderColor: "#ec4899",
      edgeColor: "#ec4899",
      textColor: "#f8fafc",
    });
    doc.nodes["node-math"].notes = "Extended physics notes";
    doc.nodes[secondChild.newId].style = {
      ...doc.nodes[secondChild.newId].style,
      shape: "cloud",
      fontSize: 18,
      align: "center",
    };

    // 1. Markdown round-trip (unmodified)
    const mdRaw = serializeMapAsMarkdown(doc);
    const fromMd = importMapFromFileContent("export.md", mdRaw);
    expect(fromMd.rootIds).toHaveLength(2);
    expect(fromMd.colorMode).toBe("custom");
    expect(fromMd.nodes["node-math"]?.style?.color).toBe("#1e293b");
    expect(fromMd.nodes["node-math"]?.style?.edgeColor).toBe("#ec4899");
    expect(fromMd.nodes["node-math"]?.notes).toBe("Extended physics notes");
    expect(fromMd.crossLinks).toHaveLength(doc.crossLinks.length);

    // Edited Markdown export falls back to parsing edited Markdown without extra wrapper node
    const editedMd = mdRaw.replace("Second Root 🚀", "Renamed Root ✨");
    const fromEditedMd = importMapFromFileContent("edited.md", editedMd);
    expect(fromEditedMd.rootIds).toHaveLength(2);
    expect(fromEditedMd.nodes[fromEditedMd.rootIds[1]].text).toBe("Renamed Root ✨");

    // 2. MindMup (.mup) round-trip
    const mupRaw = serializeMapAsMindMup(doc);
    const fromMup = importMapFromFileContent("export.mup", mupRaw);
    expect(fromMup.rootIds).toHaveLength(2);
    expect(fromMup.colorMode).toBe("custom");
    const mupSecondRoot = fromMup.nodes[fromMup.rootIds[1]];
    expect(mupSecondRoot.text).toBe("Second Root 🚀");
    expect(mupSecondRoot.position).toEqual({ x: 420, y: 520 });
    const mupSecondChild = fromMup.nodes[mupSecondRoot.childrenIds[0]];
    expect(mupSecondChild.style?.color).toBe("#1e293b");
    expect(mupSecondChild.style?.edgeColor).toBe("#ec4899");
    expect(mupSecondChild.style?.shape).toBe("cloud");
    expect(mupSecondChild.style?.fontSize).toBe(18);
    expect(fromMup.crossLinks).toHaveLength(doc.crossLinks.length);

    // External MindMup file with background color automatically activates colorMode = "custom"
    const extMup = JSON.stringify({
      formatVersion: 3,
      title: "External Map",
      ideas: {
        "1": {
          id: 1,
          title: "Central",
          attr: { style: { background: "#ff5500", color: "#ffffff" } },
          ideas: { "1": { id: 2, title: "Child A" } },
        },
      },
    });
    const fromExtMup = importMapFromFileContent("external.mup", extMup);
    expect(fromExtMup.rootIds).toHaveLength(1);
    expect(fromExtMup.colorMode).toBe("custom");
    expect(fromExtMup.nodes[fromExtMup.rootIds[0]].style?.color).toBe("#ff5500");

    // 3. FreeMind (.mm) round-trip
    const mmRaw = serializeMapAsFreeMind(doc);
    const fromMm = importMapFromFileContent("export.mm", mmRaw);
    expect(fromMm.rootIds).toHaveLength(2);
    expect(fromMm.colorMode).toBe("custom");
    const mmSecondRoot = fromMm.nodes[fromMm.rootIds[1]];
    expect(mmSecondRoot.text).toBe("Second Root 🚀");
    const mmSecondChild = fromMm.nodes[mmSecondRoot.childrenIds[0]];
    expect(mmSecondChild.style?.color).toBe("#1e293b");
    expect(mmSecondChild.style?.edgeColor).toBe("#ec4899");
    expect(mmSecondChild.style?.fontSize).toBe(18);
    expect(fromMm.crossLinks).toHaveLength(doc.crossLinks.length);

    // 4. Native JSON round-trip
    const fromJson = importMapFromFileContent("export.json", JSON.stringify(doc));
    expect(fromJson.rootIds).toHaveLength(2);
    expect(fromJson.colorMode).toBe("custom");
    expect(fromJson.nodes[secondChild.newId].style?.color).toBe("#1e293b");
  });

  it("includes images, emojis/stickers, code snippets, formatted KaTeX math, Mermaid diagrams, and cross-links in rich SVG export", () => {
    const doc = createInitialMap();
    doc.nodes["node-media"].images = [
      { id: "img-export", url: "data:image/png;base64,iVBORw0KGgo=", name: "diagram.png", width: 200 },
    ];
    const layouts = computeMindMapLayout(doc);
    const svg = buildExportSvgString(doc, layouts, false);

    expect(svg).toContain("<foreignObject");
    expect(svg).toContain("data:image/png;base64,iVBORw0KGgo=");
    expect(svg).toContain("🚀");
    expect(svg).toContain("🧮");
    expect(svg).toContain('class="katex"');
    expect(svg).toContain("mf-code-block");
    expect(svg).toContain("hljs-keyword");
    expect(svg).toContain("mf-mermaid-diagram");
    expect(svg).toContain("supports math");
  });
});

describe("Node Detaching (Floating Toolbar Batch & Drag Far Away)", () => {
  it("detaches selected non-root nodes into independent roots while preserving selected subtrees", () => {
    const doc = createInitialMap();
    // Selecting parent ("node-math") + its descendant ("node-math-chatgpt") + root should detach only "node-math" with its subtree intact
    const res = detachNodesToRoots(
      doc,
      [doc.rootIds[0], "node-math", "node-math-chatgpt"],
      { "node-math": { x: 640, y: 320 } }
    );
    expect(res.detachedIds).toEqual(["node-math"]);
    expect(res.doc.rootIds).toContain("node-math");
    expect(res.doc.nodes["node-math"].parentId).toBeNull();
    expect(res.doc.nodes["node-math"].position).toEqual({ x: 640, y: 320 });
    expect(res.doc.nodes["node-math-chatgpt"].parentId).toBe("node-math");

    // Selecting only root nodes is a no-op
    const rootOnly = detachNodesToRoots(doc, [doc.rootIds[0]]);
    expect(rootOnly.detachedIds).toEqual([]);
    expect(rootOnly.doc).toBe(doc);
  });

  it("triggers drag-to-detach hint when a child node is dragged far away from its parent into empty space", () => {
    const doc = createInitialMap();
    const layouts = computeMindMapLayout(doc);
    const mathLayout = layouts["node-math"];
    const rootLayout = layouts[doc.rootIds[0]];

    // Small drag away from parent does NOT detach
    const smallDrag = computeDragDropHint(
      "node-math",
      mathLayout.x + mathLayout.width / 2 + 60,
      mathLayout.y + mathLayout.height / 2,
      doc,
      layouts,
      { dx: 60, dy: 0 }
    );
    expect(smallDrag?.placement).not.toBe("detach");

    // Dragging far away to the right into empty space triggers detach at the dropped coordinates
    const farDx = 420;
    const farDy = -180;
    const detachHint = computeDragDropHint(
      "node-math",
      mathLayout.x + mathLayout.width / 2 + farDx,
      mathLayout.y + mathLayout.height / 2 + farDy,
      doc,
      layouts,
      { dx: farDx, dy: farDy }
    );
    expect(detachHint).not.toBeNull();
    expect(detachHint?.placement).toBe("detach");
    expect(detachHint?.indicator.kind).toBe("detach");
    expect(detachHint?.indicator.label).toBe("Release to detach");
    expect(detachHint?.detachPosition).toEqual({
      x: Math.round(mathLayout.x + mathLayout.width / 2 + farDx),
      y: Math.round(mathLayout.y + mathLayout.height / 2 + farDy),
    });

    // Dragging directly onto another node still reparents/reorders instead of detaching
    const shortcutsLayout = layouts["node-shortcuts"];
    const reparentHint = computeDragDropHint(
      "node-math",
      shortcutsLayout.x + shortcutsLayout.width / 2,
      shortcutsLayout.y + shortcutsLayout.height / 2,
      doc,
      layouts,
      {
        dx: shortcutsLayout.x - mathLayout.x,
        dy: shortcutsLayout.y - mathLayout.y,
      }
    );
    expect(reparentHint?.placement).toBe("inside");
    expect(reparentHint?.targetId).toBe("node-shortcuts");

    // Dragging a right-side branch just across the root center still flips to left side instead of detaching
    const flipX = rootLayout.x - 40;
    const flipY = rootLayout.y - 160;
    const flipHint = computeDragDropHint("node-math", flipX, flipY, doc, layouts, {
      dx: flipX - (mathLayout.x + mathLayout.width / 2),
      dy: flipY - (mathLayout.y + mathLayout.height / 2),
    });
    expect(flipHint?.placement).toBe("inside");
    expect(flipHint?.side).toBe("left");
  });

  it("allows dragging a detached root node back onto an existing mind map to attach as child or sibling", () => {
    let doc = createInitialMap();
    // Detach "node-math" (which has children "node-math-chatgpt" & "node-math-claude")
    doc = detachNodeToRoot(doc, "node-math", { x: 600, y: 500 });
    expect(doc.rootIds).toContain("node-math");
    expect(doc.nodes["node-math"].parentId).toBeNull();

    const layouts = computeMindMapLayout(doc);
    const shortcutsLayout = layouts["node-shortcuts"];
    const mainRootLayout = layouts[doc.rootIds[0]];

    // Hovering empty canvas space returns null (stays floating root)
    const emptyHint = computeDragDropHint("node-math", 1200, 900, doc, layouts);
    expect(emptyHint).toBeNull();

    // Hovering over the middle of "node-shortcuts" offers "Make child"
    const childHint = computeDragDropHint(
      "node-math",
      shortcutsLayout.x + shortcutsLayout.width / 2,
      shortcutsLayout.y + shortcutsLayout.height / 2,
      doc,
      layouts
    );
    expect(childHint?.placement).toBe("inside");
    expect(childHint?.targetId).toBe("node-shortcuts");
    expect(childHint?.indicator.label).toBe("Make child");

    // Dropping attaches "node-math" (and its subtree) under "node-shortcuts" and removes it from rootIds
    const attachedAsChild = repositionNode(
      doc,
      "node-math",
      "node-shortcuts",
      "inside",
      childHint?.side
    );
    expect(attachedAsChild.rootIds).not.toContain("node-math");
    expect(attachedAsChild.nodes["node-math"].parentId).toBe("node-shortcuts");
    expect(attachedAsChild.nodes["node-math"].position).toBeUndefined();
    expect(attachedAsChild.nodes["node-shortcuts"].childrenIds).toContain("node-math");
    expect(attachedAsChild.nodes["node-math-chatgpt"].parentId).toBe("node-math");

    // Hovering top edge of "node-shortcuts" offers "Insert above" as sibling
    const siblingHint = computeDragDropHint(
      "node-math",
      shortcutsLayout.x + shortcutsLayout.width / 2,
      shortcutsLayout.y + 4,
      doc,
      layouts
    );
    expect(siblingHint?.placement).toBe("before");
    expect(siblingHint?.indicator.label).toBe("Insert above");

    const attachedAsSibling = repositionNode(
      doc,
      "node-math",
      "node-shortcuts",
      "before",
      siblingHint?.side
    );
    expect(attachedAsSibling.rootIds).not.toContain("node-math");
    expect(attachedAsSibling.nodes["node-math"].parentId).toBe(doc.rootIds[0]);

    // Hovering over left half of main root offers "Attach to Left"
    const rootAttachHint = computeDragDropHint(
      "node-math",
      mainRootLayout.x + 12,
      mainRootLayout.y + mainRootLayout.height / 2,
      doc,
      layouts
    );
    expect(rootAttachHint?.placement).toBe("inside");
    expect(rootAttachHint?.side).toBe("left");
    expect(rootAttachHint?.indicator.label).toBe("Attach to Left");
  });

  it("includes all visible children and nested descendants in the drag preview while excluding collapsed children and unrelated nodes", () => {
    let doc = createInitialMap();
    const grandChild = addChildNode(doc, "node-math-chatgpt", "Nested Integral");
    doc = grandChild.doc;

    const previewIds = getVisibleDragPreviewIds(doc, "node-math");
    expect(previewIds.has("node-math")).toBe(true);
    expect(previewIds.has("node-math-chatgpt")).toBe(true);
    expect(previewIds.has("node-math-claude")).toBe(true);
    expect(previewIds.has(grandChild.newId)).toBe(true);
    expect(previewIds.has(doc.rootIds[0])).toBe(false);
    expect(previewIds.has("node-shortcuts")).toBe(false);

    // Collapsed descendants are excluded from the visible drag preview
    const collapsedDoc = toggleCollapseNode(doc, "node-math-chatgpt");
    const collapsedPreview = getVisibleDragPreviewIds(collapsedDoc, "node-math");
    expect(collapsedPreview.has("node-math-chatgpt")).toBe(true);
    expect(collapsedPreview.has(grandChild.newId)).toBe(false);

    // Null/unknown drag id yields empty preview set
    expect(getVisibleDragPreviewIds(doc, null).size).toBe(0);
  });

  it("imports MindMup (.outline.html), MindMeister (nested lists), and generic HTML outlines with rich notes", () => {
    // 1. MindMup outline HTML with multiple <h1> roots, <h2>-<h5> nesting, <ul><li>, <br>, and <div class="note-content">
    const mindMupHtml = `<!DOCTYPE html>
<html>
<head><title>CSE</title></head>
<body>
  <h1>CSE326<br>Javascript</h1>
  <h2>VARIABLES</h2>
  <h3>var</h3>
  <h4>redeclared &amp; updated</h4>
  <h1>CSE423<br>VIRTUALIZATION</h1>
  <h2>COMPONENTS</h2>
  <h3>I/O</h3>
  <h4>mechanism</h4>
  <h5>Xen: Indirect driver model</h5>
  <ul>
    <li>Split Driver Model
      <ul>
        <li>front-end =&gt; Domain U</li>
        <li>back-end =&gt; Domain 0</li>
      </ul>
    </li>
  </ul>
  <h2>TYPES OF HYPERVISORS</h2>
  <h3>by architecture</h3>
  <h4>Type 1: bare metal</h4>
  <div class="note-content"><p>Runs <b>directly on hardware</b>.</p><ul><li><b>Architecture:</b> Hardware <span>$\\rightarrow$</span> Hypervisor</li></ul></div>
  <h5>installed directly on hardware</h5>
</body>
</html>`;

    const fromMindMupHtml = importMapFromFileContent("CSE.outline.html", mindMupHtml);
    expect(fromMindMupHtml.title).toBe("CSE");
    expect(fromMindMupHtml.rootIds).toHaveLength(2);

    const root1 = fromMindMupHtml.nodes[fromMindMupHtml.rootIds[0]];
    expect(root1.text).toBe("CSE326\nJavascript");
    const varsNode = fromMindMupHtml.nodes[root1.childrenIds[0]];
    expect(varsNode.text).toBe("VARIABLES");
    const varNode = fromMindMupHtml.nodes[varsNode.childrenIds[0]];
    expect(varNode.text).toBe("var");
    const redeclaredNode = fromMindMupHtml.nodes[varNode.childrenIds[0]];
    expect(redeclaredNode.text).toBe("redeclared & updated");

    const root2 = fromMindMupHtml.nodes[fromMindMupHtml.rootIds[1]];
    expect(root2.text).toBe("CSE423\nVIRTUALIZATION");
    const compNode = fromMindMupHtml.nodes[root2.childrenIds[0]];
    const ioNode = fromMindMupHtml.nodes[compNode.childrenIds[0]];
    const mechNode = fromMindMupHtml.nodes[ioNode.childrenIds[0]];
    const xenNode = fromMindMupHtml.nodes[mechNode.childrenIds[0]];
    expect(xenNode.text).toBe("Xen: Indirect driver model");
    const splitNode = fromMindMupHtml.nodes[xenNode.childrenIds[0]];
    expect(splitNode.text).toBe("Split Driver Model");
    expect(splitNode.childrenIds).toHaveLength(2);
    expect(fromMindMupHtml.nodes[splitNode.childrenIds[0]].text).toBe("front-end => Domain U");

    const hyperNode = fromMindMupHtml.nodes[root2.childrenIds[1]];
    const byArchNode = fromMindMupHtml.nodes[hyperNode.childrenIds[0]];
    const type1Node = fromMindMupHtml.nodes[byArchNode.childrenIds[0]];
    expect(type1Node.text).toBe("Type 1: bare metal");
    expect(type1Node.notes).toContain("**directly on hardware**");
    expect(type1Node.notes).toContain("- **Architecture:** Hardware $\\rightarrow$ Hypervisor");
    expect(fromMindMupHtml.nodes[type1Node.childrenIds[0]].text).toBe(
      "installed directly on hardware"
    );

    // 2. MindMeister / pure nested <ul><li> HTML outline with <p class="note"> and links
    const mindMeisterHtml = `<html><body>
      <ul>
        <li>Project Plan
          <p class="note">Created in <em>MindMeister</em></p>
          <ul>
            <li>Research <a href="https://example.com/docs">Docs</a></li>
            <li>Implementation</li>
          </ul>
        </li>
      </ul>
    </body></html>`;

    const fromListHtml = importMapFromFileContent("plan.html", mindMeisterHtml);
    expect(fromListHtml.rootIds).toHaveLength(1);
    const listRoot = fromListHtml.nodes[fromListHtml.rootIds[0]];
    expect(listRoot.text).toBe("Project Plan");
    expect(listRoot.notes).toBe("Created in *MindMeister*");
    expect(listRoot.childrenIds).toHaveLength(2);
    expect(fromListHtml.nodes[listRoot.childrenIds[0]].text).toBe(
      "Research [Docs](https://example.com/docs)"
    );

    // 3. Generic HTML outline with <article>/<section> containers and <p> notes
    const genericHtml = `<main><article>
      <h1>Main Topic</h1>
      <p>Introductory context paragraph.</p>
      <section><h2>Subtopic A</h2><blockquote>Key quote</blockquote></section>
    </article></main>`;

    const fromGenericHtml = importMapFromFileContent("notes.htm", genericHtml);
    expect(fromGenericHtml.rootIds).toHaveLength(1);
    const genRoot = fromGenericHtml.nodes[fromGenericHtml.rootIds[0]];
    expect(genRoot.text).toBe("Main Topic");
    expect(genRoot.notes).toBe("Introductory context paragraph.");
    const subA = fromGenericHtml.nodes[genRoot.childrenIds[0]];
    expect(subA.text).toBe("Subtopic A");
    expect(subA.notes).toBe("> Key quote");
  });

  it("refuses to dump truncated or malformed JSON into a single node and reports truncation cleanly", () => {
    const doc = createInitialMap();
    const truncatedJson = `{
  "explanation": "### Phase 1: Hierarchy & Structure Analysis Findings\\n\\n6. **CSE202 OOPS (C++):** \`<iomanip>\` manipulators, \`static\` variables with code snippet`;

    const applied = parseAndApplyLlmResponse(doc, truncatedJson, doc.rootIds[0], [], {
      truncated: true,
      finishReason: "MAX_TOKENS",
    });

    expect(applied.doc).toBe(doc);
    expect(applied.affectedNodes).toHaveLength(0);
    expect(applied.firstAffectedNodeId).toBeNull();
    expect(applied.explanation).toMatch(/token limit|MAX_TOKENS/i);
    expect(applied.explanation).toMatch(/Menu → Import/i);

    const malformedNoFlag = parseAndApplyLlmResponse(
      doc,
      '```json\n{\n  "operations": [\n    { "type": "create_root_node", "text": "Cut off',
      doc.rootIds[0]
    );
    expect(malformedNoFlag.doc).toBe(doc);
    expect(malformedNoFlag.affectedNodes).toHaveLength(0);
    expect(malformedNoFlag.explanation).toMatch(/incomplete or malformed JSON/i);
  });
});

describe("pointer & pinch gesture geometry helpers", () => {
  it("computes two-pointer midpoint and Euclidean distance", () => {
    const frame = getTwoPointerMetrics({ x: 100, y: 120 }, { x: 260, y: 240 });
    expect(frame.midpoint).toEqual({ x: 180, y: 180 });
    expect(frame.distance).toBeCloseTo(200, 6);
  });

  it("uses the damped Math.exp sensitivity curve and clamps delta at ±60", () => {
    expect(computeDampedZoomFactor(0)).toBe(1);
    expect(computeDampedZoomFactor(20)).toBeCloseTo(Math.exp(20 * ZOOM_SENSITIVITY), 8);
    expect(computeDampedZoomFactor(20) * computeDampedZoomFactor(-20)).toBeCloseTo(1, 8);
    expect(computeDampedZoomFactor(180)).toBeCloseTo(Math.exp(60 * ZOOM_SENSITIVITY), 8);
    expect(computeDampedZoomFactor(-180)).toBeCloseTo(Math.exp(-60 * ZOOM_SENSITIVITY), 8);
  });

  it("applies pure two-finger pan without changing zoom scale", () => {
    const startVp = { x: 200, y: 150, scale: 1.25 };
    const prev = getTwoPointerMetrics({ x: 100, y: 100 }, { x: 200, y: 100 });
    const next = getTwoPointerMetrics({ x: 135, y: 120 }, { x: 235, y: 120 });
    const updated = applyPinchAndPanTransform(startVp, prev, next);
    expect(updated.scale).toBeCloseTo(1.25, 8);
    expect(updated.x).toBeCloseTo(235, 6);
    expect(updated.y).toBeCloseTo(170, 6);
  });

  it("keeps the world point at the gesture midpoint anchored during pinch-zoom and pan", () => {
    const startVp = { x: 300, y: 220, scale: 1.0 };
    const origin = { x: 20, y: 52 };
    const prev = getTwoPointerMetrics({ x: 140, y: 200 }, { x: 240, y: 200 });
    const next = getTwoPointerMetrics({ x: 120, y: 210 }, { x: 280, y: 210 });

    const prevLocalX = prev.midpoint.x - origin.x;
    const prevLocalY = prev.midpoint.y - origin.y;
    const worldX = (prevLocalX - startVp.x) / startVp.scale;
    const worldY = (prevLocalY - startVp.y) / startVp.scale;

    const updated = applyPinchAndPanTransform(startVp, prev, next, origin);
    const nextLocalX = next.midpoint.x - origin.x;
    const nextLocalY = next.midpoint.y - origin.y;
    expect(updated.scale).toBeCloseTo(Math.exp(60 * ZOOM_SENSITIVITY), 8);
    expect(updated.x + worldX * updated.scale).toBeCloseTo(nextLocalX, 6);
    expect(updated.y + worldY * updated.scale).toBeCloseTo(nextLocalY, 6);
  });

  it("clamps pinch scale to MIN_ZOOM_SCALE..MAX_ZOOM_SCALE and guards zero-distance frames", () => {
    const zoomedOut = applyPinchAndPanTransform(
      { x: 0, y: 0, scale: MIN_ZOOM_SCALE },
      { midpoint: { x: 100, y: 100 }, distance: 120 },
      { midpoint: { x: 100, y: 100 }, distance: 40 }
    );
    expect(zoomedOut.scale).toBe(MIN_ZOOM_SCALE);

    const zoomedIn = applyPinchAndPanTransform(
      { x: 0, y: 0, scale: MAX_ZOOM_SCALE },
      { midpoint: { x: 100, y: 100 }, distance: 40 },
      { midpoint: { x: 100, y: 100 }, distance: 120 }
    );
    expect(zoomedIn.scale).toBe(MAX_ZOOM_SCALE);

    const degenerate = applyPinchAndPanTransform(
      { x: 40, y: 60, scale: 1.5 },
      { midpoint: { x: 100, y: 100 }, distance: 0 },
      { midpoint: { x: 112, y: 115 }, distance: 30 }
    );
    expect(degenerate.scale).toBe(1.5);
    expect(degenerate.x).toBeCloseTo(52, 6);
    expect(degenerate.y).toBeCloseTo(75, 6);
  });

  it("evaluates touch/pen pointer types and movement slop thresholds", () => {
    expect(isTouchOrPenPointer("touch")).toBe(true);
    expect(isTouchOrPenPointer("pen")).toBe(true);
    expect(isTouchOrPenPointer("mouse")).toBe(false);
    expect(isTouchOrPenPointer(undefined)).toBe(false);

    expect(hasExceededSlop({ x: 10, y: 10 }, { x: 13, y: 15 })).toBe(false);
    expect(hasExceededSlop({ x: 10, y: 10 }, { x: 16, y: 10 })).toBe(false);
    expect(hasExceededSlop({ x: 10, y: 10 }, { x: 15, y: 15 })).toBe(true);
  });

  it("computes visualViewport keyboard insets and node editor pan offsets", () => {
    expect(computeKeyboardInset(844, null)).toBe(0);
    expect(computeKeyboardInset(844, { height: 820, offsetTop: 0 })).toBe(0);
    expect(computeKeyboardInset(844, { height: 520, offsetTop: 12 })).toBe(312);

    // Node already visible above keyboard -> no pan needed
    expect(computeNodeKeyboardPanOffset(140, 260, 56, 532, 16)).toBe(0);
    // Node covered by soft keyboard -> pan upward cleanly
    expect(computeNodeKeyboardPanOffset(440, 580, 56, 532, 16)).toBe(-64);
    // Tall node clamped so its top edge stays visible below topbar
    expect(computeNodeKeyboardPanOffset(90, 620, 56, 532, 16)).toBe(-18);
    // Node clipped above visible top -> pan downward into view
    expect(computeNodeKeyboardPanOffset(40, 120, 56, 532, 16)).toBe(32);
  });
});

describe("Search Pagination, Index Cycling, Breadcrumbs & Highlighting", () => {
  it("finds matches in DFS reading order with full untruncated text, notes, breadcrumbs, and collapse status", () => {
    let doc = createBlankMap("Quantum Systems");
    const rootId = doc.rootIds[0];
    const longTopic =
      "Quantum Entanglement Protocol with full multi-sentence explanation that must never be truncated in search results panel display even when very long.";
    const c1 = addChildNode(doc, rootId, longTopic);
    doc = c1.doc;
    const c2 = addChildNode(doc, c1.newId, "Bell Inequality Proof");
    doc = c2.doc;
    doc.nodes[c2.newId].notes = "Contains quantum measurement derivation";
    doc = toggleCollapseNode(doc, c1.newId);

    const matches = findSearchMatches(doc, "quantum");
    expect(matches.map((m) => m.nodeId)).toEqual([rootId, c1.newId, c2.newId]);
    expect(matches[1].node.text).toBe(longTopic);
    expect(matches[1].matchedInText).toBe(true);
    expect(matches[2].matchedInText).toBe(false);
    expect(matches[2].matchedInNotes).toBe(true);
    expect(matches[2].isHiddenByCollapse).toBe(true);
    expect(getNodeBreadcrumb(doc, c2.newId)).toEqual([
      "Quantum Systems",
      "Quantum Entanglement Protocol with…",
      "Bell Inequality Proof",
    ]);

    // expandAncestors reveals deeply collapsed node and is a no-op when nothing is collapsed
    const expanded = expandAncestors(doc, c2.newId);
    expect(expanded.nodes[c1.newId].collapsed).toBe(false);
    expect(expandAncestors(expanded, c2.newId)).toBe(expanded);
  });

  it("handles wrap-around index cycling, badge formatting, 3-per-page pagination, and query highlighting", () => {
    expect(formatSearchIndexBadge(-1, 0)).toBe("0 / 0");
    expect(formatSearchIndexBadge(2, 12)).toBe("3 / 12");
    expect(formatSearchIndexBadge(-1, 5)).toBe("0 / 5");

    expect(getWrappedSearchIndex(-1, 0, 1)).toBe(-1);
    expect(getWrappedSearchIndex(-1, 5, 1)).toBe(0);
    expect(getWrappedSearchIndex(-1, 5, -1)).toBe(4);
    expect(getWrappedSearchIndex(4, 5, 1)).toBe(0);
    expect(getWrappedSearchIndex(0, 5, -1)).toBe(4);
    expect(getWrappedSearchIndex(2, 5, 1)).toBe(3);

    expect(SEARCH_PAGE_SIZE).toBe(3);
    expect(getPageForMatchIndex(0)).toBe(1);
    expect(getPageForMatchIndex(2)).toBe(1);
    expect(getPageForMatchIndex(3)).toBe(2);
    expect(getPageForMatchIndex(6)).toBe(3);

    const emptyPage = paginateSearchResults([], 2, SEARCH_PAGE_SIZE);
    expect(emptyPage).toEqual({
      items: [],
      page: 1,
      totalPages: 0,
      pageSize: 3,
      startIndex: 0,
      endIndex: 0,
      total: 0,
      hasPrevPage: false,
      hasNextPage: false,
    });

    const sample = ["a", "b", "c", "d", "e", "f", "g"];
    const p1 = paginateSearchResults(sample, 1, SEARCH_PAGE_SIZE);
    expect(p1.items).toEqual(["a", "b", "c"]);
    expect(p1.totalPages).toBe(3);
    expect(p1.hasPrevPage).toBe(false);
    expect(p1.hasNextPage).toBe(true);

    const p2 = paginateSearchResults(sample, 2, SEARCH_PAGE_SIZE);
    expect(p2.items).toEqual(["d", "e", "f"]);
    expect(p2.startIndex).toBe(3);
    expect(p2.endIndex).toBe(6);
    expect(p2.hasPrevPage).toBe(true);
    expect(p2.hasNextPage).toBe(true);

    const pClamped = paginateSearchResults(sample, 99, SEARCH_PAGE_SIZE);
    expect(pClamped.page).toBe(3);
    expect(pClamped.items).toEqual(["g"]);
    expect(pClamped.hasPrevPage).toBe(true);
    expect(pClamped.hasNextPage).toBe(false);

    // Regex metacharacters in search query are escaped safely without losing text
    const segments = splitTextByQuery("Energy: $E = mc^2$ (v1)", "$E = mc^2$");
    expect(segments).toEqual([
      { text: "Energy: ", match: false },
      { text: "$E = mc^2$", match: true },
      { text: " (v1)", match: false },
    ]);
  });
});

describe("Mac-Style Tidy Up Arrange & Overlap Resolution", () => {
  it("resolves arbitrary overlapping bounding boxes with grid-snapped displacements", () => {
    const overlapping: Record<string, LayoutNodeInfo> = {
      a: {
        id: "a",
        x: 0,
        y: 0,
        width: 140,
        height: 48,
        depth: 0,
        branchColor: "#2563eb",
        side: "center",
        rootId: "a",
      },
      b: {
        id: "b",
        x: 20,
        y: 12,
        width: 140,
        height: 48,
        depth: 0,
        branchColor: "#2563eb",
        side: "center",
        rootId: "b",
      },
      c: {
        id: "c",
        x: 40,
        y: 24,
        width: 140,
        height: 48,
        depth: 0,
        branchColor: "#2563eb",
        side: "center",
        rootId: "c",
      },
    };
    expect(hasLayoutOverlap(overlapping, 0)).toBe(true);
    const resolved = resolveBoundingBoxOverlaps(overlapping, TIDY_GRID_SIZE, TIDY_GRID_SIZE);
    expect(hasLayoutOverlap(resolved, 0)).toBe(false);
    expect(hasLayoutOverlap(resolved, TIDY_GRID_SIZE - 1)).toBe(false);
  });

  it("arranges overlapping multi-root maps across mindmap, tree-right, and org-chart, balances branches, and stays idempotent", () => {
    let doc = createBlankMap("Primary Hub");
    const root1 = doc.rootIds[0];
    // Add 4 children all forced onto the right side so radial layout is lopsided
    for (let i = 1; i <= 4; i++) {
      const res = addChildNode(doc, root1, `Branch ${i}`);
      doc = res.doc;
      doc.nodes[res.newId].side = "right";
    }
    // Place root1 off-grid and add two overlapping detached roots right on top of it
    doc.nodes[root1].position = { x: 13, y: 19 };
    const r2 = addDetachedRootNode(doc, { x: 18, y: 22 }, "Detached Alpha");
    doc = r2.doc;
    const r2Child = addChildNode(doc, r2.newId, "Alpha Child");
    doc = r2Child.doc;
    const r3 = addDetachedRootNode(doc, { x: 25, y: 31 }, "Detached Beta");
    doc = r3.doc;

    // 1. Radial mindmap mode: balances 4 children 2 right / 2 left, snaps roots to 24px grid, eliminates overlaps
    const tidyRadial = tidyUpDocument(doc);
    expect(tidyRadial.changed).toBe(true);
    expect(tidyRadial.rebalancedBranches).toBeGreaterThan(0);

    const r1Kids = tidyRadial.doc.nodes[root1].childrenIds.map(
      (id) => tidyRadial.doc.nodes[id].side
    );
    expect(r1Kids.filter((s) => s === "right")).toHaveLength(2);
    expect(r1Kids.filter((s) => s === "left")).toHaveLength(2);

    for (const rid of tidyRadial.doc.rootIds) {
      const pos = tidyRadial.doc.nodes[rid].position!;
      expect(pos.x % TIDY_GRID_SIZE).toBe(0);
      expect(pos.y % TIDY_GRID_SIZE).toBe(0);
    }
    const radialLayout = computeMindMapLayout(tidyRadial.doc);
    expect(hasLayoutOverlap(radialLayout, 0)).toBe(false);

    // Idempotent second pass makes zero changes
    const tidyRadialAgain = tidyUpDocument(tidyRadial.doc);
    expect(tidyRadialAgain.changed).toBe(false);
    expect(tidyRadialAgain.doc).toBe(tidyRadial.doc);

    // 2. Right Tree mode: left-aligns roots in a clean column and assigns side === "right"
    const treeDoc = { ...doc, layout: "tree-right" as const };
    const tidyTree = tidyUpDocument(treeDoc);
    expect(tidyTree.changed).toBe(true);
    expect(tidyTree.doc.nodes[root1].position!.x).toBe(tidyTree.doc.nodes[r2.newId].position!.x);
    expect(tidyTree.doc.nodes[r2.newId].position!.x).toBe(tidyTree.doc.nodes[r3.newId].position!.x);
    expect(hasLayoutOverlap(computeMindMapLayout(tidyTree.doc), 0)).toBe(false);
    expect(tidyUpDocument(tidyTree.doc).changed).toBe(false);

    // 3. Org Chart mode: arranges roots in aligned rows without overlaps
    const orgDoc = { ...doc, layout: "org-chart" as const };
    const tidyOrg = tidyUpDocument(orgDoc);
    expect(tidyOrg.changed).toBe(true);
    expect(hasLayoutOverlap(computeMindMapLayout(tidyOrg.doc), 0)).toBe(false);
    expect(tidyUpDocument(tidyOrg.doc).changed).toBe(false);
  });

  it("supports a single Undo/Redo snapshot that restores exact pre-tidy positions and branch sides", () => {
    let doc = createInitialMap();
    const rootId = doc.rootIds[0];
    doc.nodes[rootId].position = { x: 37, y: -19 };
    const extra = addDetachedRootNode(doc, { x: 43, y: -11 }, "Overlapping Root");
    doc = extra.doc;

    const preTidySnapshot = doc;
    const tidyRes = tidyUpDocument(preTidySnapshot);
    expect(tidyRes.changed).toBe(true);

    // Simulate App commitDoc(tidyRes.doc, true) -> 1 entry pushed to past
    const past: typeof doc[] = [preTidySnapshot];
    let current = tidyRes.doc;
    expect(current.nodes[rootId].position).toEqual({ x: 48, y: -24 });
    expect(preTidySnapshot.nodes[rootId].position).toEqual({ x: 37, y: -19 });

    // Single Undo restores exact pre-tidy snapshot cleanly
    const future: typeof doc[] = [current];
    current = past.pop()!;
    expect(past).toHaveLength(0);
    expect(current.nodes[rootId].position).toEqual({ x: 37, y: -19 });
    expect(current.nodes[extra.newId].position).toEqual({ x: 43, y: -11 });

    // Single Redo restores the tidied layout
    current = future.shift()!;
    expect(current.nodes[rootId].position).toEqual({ x: 48, y: -24 });
  });
});

describe("Node Formatting State & Nested Toggling", () => {
  it("reports plain text as having no active formats", () => {
    expect(getNodeFormattingState("Study scholarships")).toEqual({
      bold: false,
      italic: false,
      strike: false,
      code: false,
    });
  });

  it("detects and toggles bold, italic, strike, and code cleanly including combinations", () => {
    let doc = createBlankMap("Formatting Test");
    const rootId = doc.rootIds[0];

    doc = toggleBatchFormatting(doc, [rootId], "**");
    expect(doc.nodes[rootId].text.startsWith("**")).toBe(true);
    expect(getNodeFormattingState(doc.nodes[rootId].text)).toEqual({
      bold: true,
      italic: false,
      strike: false,
      code: false,
    });

    // Adding italic on top of bold produces ***...*** and keeps both active
    doc = toggleBatchFormatting(doc, [rootId], "*");
    expect(doc.nodes[rootId].text.startsWith("***")).toBe(true);
    expect(doc.nodes[rootId].text.endsWith("***")).toBe(true);
    expect(getNodeFormattingState(doc.nodes[rootId].text)).toEqual({
      bold: true,
      italic: true,
      strike: false,
      code: false,
    });

    // Toggling bold off leaves *...* with italic still active
    doc = toggleBatchFormatting(doc, [rootId], "**");
    expect(doc.nodes[rootId].text).toMatch(/^\*[^*].*[^*]\*$/);
    expect(getNodeFormattingState(doc.nodes[rootId].text)).toEqual({
      bold: false,
      italic: true,
      strike: false,
      code: false,
    });

    // Strike + Code + Bold combination
    doc = toggleBatchFormatting(doc, [rootId], "*");
    expect(getNodeFormattingState(doc.nodes[rootId].text).italic).toBe(false);

    doc = toggleBatchFormatting(doc, [rootId], "`");
    doc = toggleBatchFormatting(doc, [rootId], "~~");
    doc = toggleBatchFormatting(doc, [rootId], "**");
    expect(getNodeFormattingState(doc.nodes[rootId].text)).toEqual({
      bold: true,
      italic: false,
      strike: true,
      code: true,
    });

    // Partial inline formatting does not report whole-node bold as active
    expect(getNodeFormattingState("**foo** and **bar**").bold).toBe(false);
  });
});

describe("Viewport Pan Clamping & Sub-Floating Overlay Lock", () => {
  it("clamps map panning so the map cannot drift completely off-screen in any direction", () => {
    const doc = createInitialMap();
    const layouts = computeMindMapLayout(doc);
    const items = Object.values(layouts);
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

    const cw = 1200;
    const ch = 800;

    // Far pan to left / right / top / bottom is clamped back into safe viewport bounds
    const farLeft = clampViewport({ x: -10000, y: 300, scale: 1 }, layouts, cw, ch);
    expect(farLeft.x + maxX).toBeGreaterThanOrEqual(260 - 0.01);

    const farRight = clampViewport({ x: 10000, y: 300, scale: 1 }, layouts, cw, ch);
    expect(farRight.x + minX).toBeLessThanOrEqual(cw - 260 + 0.01);

    const farUp = clampViewport({ x: 400, y: -10000, scale: 1 }, layouts, cw, ch);
    expect(farUp.y + maxY).toBeGreaterThanOrEqual(180 - 0.01);

    const farDown = clampViewport({ x: 400, y: 10000, scale: 1 }, layouts, cw, ch);
    expect(farDown.y + minY).toBeLessThanOrEqual(ch - 160 + 0.01);

    // Every edge node can still be centered in view
    const centerLeftmost = clampViewport({ x: cw / 2 - minX, y: ch / 2 - minY, scale: 1 }, layouts, cw, ch);
    expect(centerLeftmost.x).toBe(cw / 2 - minX);
  });

  it("locks node + floating bar + unshrunk sub-floating panel inside the viewport", () => {
    let doc = createBlankMap("Locked Node");
    doc = addDetachedRootNode(doc, { x: -400, y: -400 }, "Top Left Anchor").doc;
    doc = addDetachedRootNode(doc, { x: 400, y: 400 }, "Bottom Right Anchor").doc;
    const layouts = computeMindMapLayout(doc);
    const node = layouts[doc.rootIds[0]];
    const cw = 1000;
    const ch = 720;

    const lock = {
      targetX: node.x,
      targetY: node.y,
      targetWidth: node.width,
      targetHeight: node.height,
      topClearance: 280,
      bottomClearance: 0,
      halfWidth: 195,
    };

    // Panning up too far stops before sub-floating panel top goes above PAD_TOP (12px)
    const pushedTooHigh = clampViewport({ x: 400, y: -500, scale: 1 }, layouts, cw, ch, lock);
    const topOfSubPanel = pushedTooHigh.y + node.y - lock.topClearance;
    expect(topOfSubPanel).toBeCloseTo(12, 2);

    // Panning down too far stops before node bottom goes below ch - PAD_BOTTOM (16px)
    const pushedTooLow = clampViewport({ x: 400, y: 1500, scale: 1 }, layouts, cw, ch, lock);
    const bottomOfNode = pushedTooLow.y + node.y + node.height;
    expect(bottomOfNode).toBeCloseTo(ch - 16, 2);

    // Panning left/right stops before halfWidth (195px) clips past PAD_X (16px)
    const pushedTooLeft = clampViewport({ x: -1000, y: 400, scale: 1 }, layouts, cw, ch, lock);
    const leftEdgeOfUnit = pushedTooLeft.x + node.x + node.width / 2 - lock.halfWidth;
    expect(leftEdgeOfUnit).toBeCloseTo(16, 2);

    const pushedTooRight = clampViewport({ x: 2000, y: 400, scale: 1 }, layouts, cw, ch, lock);
    const rightEdgeOfUnit = pushedTooRight.x + node.x + node.width / 2 + lock.halfWidth;
    expect(rightEdgeOfUnit).toBeCloseTo(cw - 16, 2);

    // Already within bounds returns exact same reference
    const valid = { x: pushedTooHigh.x, y: pushedTooHigh.y, scale: 1 };
    expect(clampViewport(valid, layouts, cw, ch, lock)).toBe(valid);
  });
});

describe("Selected Node Click-to-Edit Guard", () => {
  const baseParams = {
    wasSoleSelected: true,
    isEditing: false,
    isCrossLinkMode: false,
    hasModifierKey: false,
    hitInteractiveControl: false,
    moved: false,
    cancelled: false,
    longPressTriggered: false,
  };

  it("enters edit mode when clicking a solely-selected node without dragging", () => {
    expect(shouldEnterEditOnSelectedClick(baseParams)).toBe(true);
  });

  it("blocks edit mode on first click, drags, modifiers, child controls, cross-link mode, cancels, or long-press", () => {
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, wasSoleSelected: false })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, isEditing: true })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, isCrossLinkMode: true })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, hasModifierKey: true })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, hitInteractiveControl: true })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, moved: true })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, cancelled: true })).toBe(false);
    expect(shouldEnterEditOnSelectedClick({ ...baseParams, longPressTriggered: true })).toBe(false);
  });
});

describe("All-Side Node Border Resize Math", () => {
  it("computes width changes from east and west borders", () => {
    expect(
      computeResizedNodeDimensions({
        side: "e",
        startWidth: 240,
        startHeight: 80,
        deltaX: 60,
        deltaY: 0,
        zoomScale: 1,
      })
    ).toEqual({ width: 300 });

    expect(
      computeResizedNodeDimensions({
        side: "e",
        startWidth: 240,
        startHeight: 80,
        deltaX: -40,
        deltaY: 0,
        zoomScale: 1,
      })
    ).toEqual({ width: 200 });

    expect(
      computeResizedNodeDimensions({
        side: "w",
        startWidth: 240,
        startHeight: 80,
        deltaX: -60,
        deltaY: 0,
        zoomScale: 1,
      })
    ).toEqual({ width: 300 });

    expect(
      computeResizedNodeDimensions({
        side: "w",
        startWidth: 240,
        startHeight: 80,
        deltaX: 40,
        deltaY: 0,
        zoomScale: 1,
      })
    ).toEqual({ width: 200 });
  });

  it("computes minHeight changes from north and south borders", () => {
    expect(
      computeResizedNodeDimensions({
        side: "s",
        startWidth: 240,
        startHeight: 80,
        deltaX: 0,
        deltaY: 50,
        zoomScale: 1,
      })
    ).toEqual({ minHeight: 130 });

    expect(
      computeResizedNodeDimensions({
        side: "s",
        startWidth: 240,
        startHeight: 80,
        deltaX: 0,
        deltaY: -20,
        zoomScale: 1,
      })
    ).toEqual({ minHeight: 60 });

    expect(
      computeResizedNodeDimensions({
        side: "n",
        startWidth: 240,
        startHeight: 80,
        deltaX: 0,
        deltaY: -50,
        zoomScale: 1,
      })
    ).toEqual({ minHeight: 130 });

    expect(
      computeResizedNodeDimensions({
        side: "n",
        startWidth: 240,
        startHeight: 80,
        deltaX: 0,
        deltaY: 20,
        zoomScale: 1,
      })
    ).toEqual({ minHeight: 60 });
  });

  it("scales pointer deltas by zoomScale and clamps dimensions to bounds", () => {
    expect(
      computeResizedNodeDimensions({
        side: "e",
        startWidth: 200,
        startHeight: 80,
        deltaX: 50,
        deltaY: 0,
        zoomScale: 0.5,
      })
    ).toEqual({ width: 300 });

    // Zoom scale below 0.2 is clamped to 0.2 (5x multiplier)
    expect(
      computeResizedNodeDimensions({
        side: "s",
        startWidth: 200,
        startHeight: 80,
        deltaX: 0,
        deltaY: 10,
        zoomScale: 0.05,
      })
    ).toEqual({ minHeight: 130 });

    // Clamps width to [120, 860] and minHeight to [42, 800]
    expect(
      computeResizedNodeDimensions({
        side: "w",
        startWidth: 200,
        startHeight: 80,
        deltaX: 500,
        deltaY: 0,
        zoomScale: 1,
      })
    ).toEqual({ width: 120 });

    expect(
      computeResizedNodeDimensions({
        side: "e",
        startWidth: 700,
        startHeight: 80,
        deltaX: 500,
        deltaY: 0,
        zoomScale: 1,
      })
    ).toEqual({ width: 860 });

    expect(
      computeResizedNodeDimensions({
        side: "n",
        startWidth: 200,
        startHeight: 80,
        deltaX: 0,
        deltaY: 200,
        zoomScale: 1,
      })
    ).toEqual({ minHeight: 42 });

    expect(
      computeResizedNodeDimensions({
        side: "s",
        startWidth: 200,
        startHeight: 700,
        deltaX: 0,
        deltaY: 300,
        zoomScale: 1,
      })
    ).toEqual({ minHeight: 800 });
  });

  it("computes both width and minHeight simultaneously from all four diagonal corners", () => {
    expect(
      computeResizedNodeDimensions({
        side: "se",
        startWidth: 240,
        startHeight: 80,
        deltaX: 60,
        deltaY: 40,
        zoomScale: 1,
      })
    ).toEqual({ width: 300, minHeight: 120 });

    expect(
      computeResizedNodeDimensions({
        side: "sw",
        startWidth: 240,
        startHeight: 80,
        deltaX: -60,
        deltaY: 40,
        zoomScale: 1,
      })
    ).toEqual({ width: 300, minHeight: 120 });

    expect(
      computeResizedNodeDimensions({
        side: "ne",
        startWidth: 240,
        startHeight: 80,
        deltaX: 60,
        deltaY: -40,
        zoomScale: 1,
      })
    ).toEqual({ width: 300, minHeight: 120 });

    expect(
      computeResizedNodeDimensions({
        side: "nw",
        startWidth: 240,
        startHeight: 80,
        deltaX: -60,
        deltaY: -40,
        zoomScale: 1,
      })
    ).toEqual({ width: 300, minHeight: 120 });

    // Zoom-scaled diagonal resize with clamping
    expect(
      computeResizedNodeDimensions({
        side: "nw",
        startWidth: 200,
        startHeight: 80,
        deltaX: 300,
        deltaY: 150,
        zoomScale: 0.5,
      })
    ).toEqual({ width: 120, minHeight: 42 });
  });
});

describe("Pending New Node Content & Empty Initialization", () => {
  it("detects empty vs non-empty node content across text, notes, images, and attachments", () => {
    expect(nodeHasContent(undefined)).toBe(false);
    expect(
      nodeHasContent({
        id: "n1",
        parentId: "root",
        childrenIds: [],
        text: "   \n\t ",
        notes: "   ",
      })
    ).toBe(false);

    expect(
      nodeHasContent({
        id: "n1",
        parentId: "root",
        childrenIds: [],
        text: "Hello",
      })
    ).toBe(true);

    expect(
      nodeHasContent(
        {
          id: "n1",
          parentId: "root",
          childrenIds: [],
          text: "Draft",
        },
        "   "
      )
    ).toBe(false);

    expect(
      nodeHasContent(
        {
          id: "n1",
          parentId: "root",
          childrenIds: [],
          text: "",
        },
        "Typed text"
      )
    ).toBe(true);

    expect(
      nodeHasContent({
        id: "n1",
        parentId: "root",
        childrenIds: [],
        text: "",
        notes: "Side note",
      })
    ).toBe(true);

    expect(
      nodeHasContent({
        id: "n1",
        parentId: "root",
        childrenIds: [],
        text: "",
        images: [{ id: "img-1", url: "https://example.com/a.png", name: "a.png" }],
      })
    ).toBe(true);

    expect(
      nodeHasContent({
        id: "n1",
        parentId: "root",
        childrenIds: [],
        text: "",
        attachments: [
          {
            id: "att-1",
            url: "https://example.com/a.pdf",
            name: "a.pdf",
            size: 100,
            mimeType: "application/pdf",
          },
        ],
      })
    ).toBe(true);
  });

  it("supports empty initial text on node creation helpers while keeping defaults when omitted", () => {
    const doc = createInitialMap();
    const rootId = doc.rootIds[0];

    const childDefault = addChildNode(doc, rootId);
    expect(childDefault.doc.nodes[childDefault.newId].text).toBe("New Idea");

    const childEmpty = addChildNode(doc, rootId, "");
    expect(childEmpty.doc.nodes[childEmpty.newId].text).toBe("");
    expect(nodeHasContent(childEmpty.doc.nodes[childEmpty.newId])).toBe(false);

    const siblingDefault = addSiblingNode(childEmpty.doc, childEmpty.newId, "below");
    expect(siblingDefault.doc.nodes[siblingDefault.newId].text).toBe("New Sibling");

    const siblingEmpty = addSiblingNode(childEmpty.doc, childEmpty.newId, "below", "");
    expect(siblingEmpty.doc.nodes[siblingEmpty.newId].text).toBe("");

    const parentDefault = insertParentNode(doc, "node-math");
    expect(parentDefault.doc.nodes[parentDefault.newId].text).toBe("Parent Topic");

    const parentEmpty = insertParentNode(doc, "node-math", "");
    expect(parentEmpty.doc.nodes[parentEmpty.newId].text).toBe("");

    const rootDefault = addDetachedRootNode(doc, { x: 100, y: 200 });
    expect(rootDefault.doc.nodes[rootDefault.newId].text).toBe("Floating Topic");

    const rootEmpty = addDetachedRootNode(doc, { x: 100, y: 200 }, "");
    expect(rootEmpty.doc.nodes[rootEmpty.newId].text).toBe("");
  });
});

describe("Node Drag Start Guard", () => {
  it("starts drag only for non-additive pointerdowns outside controls and photos", () => {
    expect(shouldStartNodeDrag({ additive: false, hitControl: false, hitImage: false })).toBe(true);
    expect(shouldStartNodeDrag({ additive: false, hitControl: false, hitImage: true })).toBe(false);
    expect(shouldStartNodeDrag({ additive: false, hitControl: true, hitImage: false })).toBe(false);
    expect(shouldStartNodeDrag({ additive: true, hitControl: false, hitImage: false })).toBe(false);
  });
});

describe("Guest Keyboard Onboarding State (lm_onboarding)", () => {
  it("falls back to { v: 1, seen: 0, ts: 0 } when empty or missing and triggers for guests only", () => {
    const empty = parseOnboardingState(null, 1796360000);
    expect(empty).toEqual({ v: ONBOARDING_SCHEMA_VERSION, seen: 0, ts: 0 });
    expect(parseOnboardingState(undefined, 1796360000)).toEqual(empty);
    expect(parseOnboardingState("   ", 1796360000)).toEqual(empty);

    expect(shouldShowGuestOnboarding(false, empty)).toBe(true);
    expect(shouldShowGuestOnboarding(true, empty)).toBe(false);
  });

  it("parses valid v1 bitmask state and checks individual bit flags", () => {
    const parsed = parseOnboardingState('{"v":1,"seen":1,"ts":1796360000}', 1796369999);
    expect(parsed).toEqual({ v: 1, seen: 1, ts: 1796360000 });
    expect(hasSeenOnboardingBit(parsed, ONBOARDING_BIT_TOUR_SEEN)).toBe(true);
    expect(hasSeenOnboardingBit(parsed, ONBOARDING_BIT_FIRST_NODE)).toBe(false);
    expect(shouldShowGuestOnboarding(false, parsed)).toBe(false);

    // Other onboarding bits without bit 0 still keep guest tour eligible
    const onlyFirstNode = parseOnboardingState(
      JSON.stringify({ v: 1, seen: ONBOARDING_BIT_FIRST_NODE, ts: 1796360000 })
    );
    expect(hasSeenOnboardingBit(onlyFirstNode, ONBOARDING_BIT_FIRST_NODE)).toBe(true);
    expect(shouldShowGuestOnboarding(false, onlyFirstNode)).toBe(true);

    // Combining multiple bits still suppresses tour when bit 0 is set
    const multiBit = parseOnboardingState('{"v":1,"seen":5,"ts":1796360000}');
    expect(hasSeenOnboardingBit(multiBit, ONBOARDING_BIT_TOUR_SEEN)).toBe(true);
    expect(hasSeenOnboardingBit(multiBit, ONBOARDING_BIT_SEARCH_TIP)).toBe(true);
    expect(shouldShowGuestOnboarding(false, multiBit)).toBe(false);
  });

  it("migrates legacy v0, boolean, numeric, millisecond-ts, and future-version formats", () => {
    expect(parseOnboardingState('{"v":0,"seen":1,"ts":1700000000}', 1796360000)).toEqual({
      v: 1,
      seen: 1,
      ts: 1700000000,
    });
    expect(parseOnboardingState("true", 1796360000)).toEqual({
      v: 1,
      seen: ONBOARDING_BIT_TOUR_SEEN,
      ts: 1796360000,
    });
    expect(parseOnboardingState("false", 1796360000)).toEqual({
      v: 1,
      seen: 0,
      ts: 0,
    });
    expect(parseOnboardingState("5", 1796360000)).toEqual({
      v: 1,
      seen: 5,
      ts: 1796360000,
    });
    expect(parseOnboardingState("0", 1796360000)).toEqual({
      v: 1,
      seen: 0,
      ts: 0,
    });
    expect(parseOnboardingState('{"tourSeen":true}', 1796360000)).toEqual({
      v: 1,
      seen: ONBOARDING_BIT_TOUR_SEEN,
      ts: 1796360000,
    });
    expect(parseOnboardingState('{"dismissed":true}', 1796360000)).toEqual({
      v: 1,
      seen: ONBOARDING_BIT_TOUR_SEEN,
      ts: 1796360000,
    });
    // Millisecond epoch timestamp normalized to seconds
    expect(parseOnboardingState('{"v":1,"seen":1,"ts":1796360000123}', 1796369999)).toEqual({
      v: 1,
      seen: 1,
      ts: 1796360000,
    });
    // Future version preserves sanitized bitmask safely
    expect(parseOnboardingState('{"v":2,"seen":3,"ts":1796360000}', 1796369999)).toEqual({
      v: 1,
      seen: 3,
      ts: 1796360000,
    });
  });

  it("handles corrupt JSON and out-of-range bitmasks gracefully without throwing", () => {
    expect(parseOnboardingState("{broken", 1796360000)).toEqual({ v: 1, seen: 0, ts: 0 });
    expect(parseOnboardingState("[1]", 1796360000)).toEqual({ v: 1, seen: 0, ts: 0 });
    expect(parseOnboardingState('"abc"', 1796360000)).toEqual({ v: 1, seen: 0, ts: 0 });
    expect(parseOnboardingState('{"v":1,"seen":-4,"ts":-9}', 1796360000)).toEqual({
      v: 1,
      seen: 0,
      ts: 0,
    });
    expect(parseOnboardingState('{"v":1,"seen":"bad","ts":"bad"}', 1796360000)).toEqual({
      v: 1,
      seen: 0,
      ts: 0,
    });

    // Fractional & >31-bit values are truncated and masked to 31 bits
    const masked = parseOnboardingState('{"v":1,"seen":4294967299.9,"ts":1796360000}');
    expect(masked.seen).toBe(3 & ONBOARDING_MAX_BITMASK);
  });

  it("reads, writes, and ORs bitmasks compactly under lm_onboarding and tolerates throwing storage", () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    expect(readOnboardingState(mockStorage, 1796360000)).toEqual({ v: 1, seen: 0, ts: 0 });

    const first = markOnboardingBitSeen(ONBOARDING_BIT_TOUR_SEEN, mockStorage, 1796360000);
    expect(first).toEqual({ v: 1, seen: 1, ts: 1796360000 });
    const raw = store.get(ONBOARDING_STORAGE_KEY);
    expect(raw).toBe('{"v":1,"seen":1,"ts":1796360000}');
    expect(raw!.length).toBeLessThan(50);

    const second = markOnboardingBitSeen(ONBOARDING_BIT_AI_TIP, mockStorage, 1796360120);
    expect(second).toEqual({
      v: 1,
      seen: ONBOARDING_BIT_TOUR_SEEN | ONBOARDING_BIT_AI_TIP,
      ts: 1796360120,
    });
    expect(readOnboardingState(mockStorage)).toEqual(second);

    // Null or throwing storage never throws
    expect(readOnboardingState(null, 1796360000)).toEqual({ v: 1, seen: 0, ts: 0 });
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readOnboardingState(throwingStorage, 1796360000)).toEqual({ v: 1, seen: 0, ts: 0 });
    expect(writeOnboardingState(1, throwingStorage, 1796360000)).toEqual({
      v: 1,
      seen: 1,
      ts: 1796360000,
    });
    expect(markOnboardingBitSeen(ONBOARDING_BIT_TOUR_SEEN, throwingStorage, 1796360000)).toEqual({
      v: 1,
      seen: 1,
      ts: 1796360000,
    });
  });
});

describe("LazyAI follow-up suggestions & system prompt", () => {
  it("includes followUps schema and instructions in buildMindMapSystemPrompt", () => {
    const doc = createInitialMap();
    const prompt = buildMindMapSystemPrompt(doc, [doc.rootIds[0]], []);
    expect(prompt).toContain('"followUps"');
    expect(prompt).toContain("Follow-ups:");
  });

  it("extracts, trims, deduplicates, and caps followUps to 3 from structured responses", () => {
    const doc = createInitialMap();
    const rootId = doc.rootIds[0];
    const raw = JSON.stringify({
      operations: [
        {
          type: "create_child_nodes",
          parentId: rootId,
          branches: [{ text: "Q3 Launch Plan" }],
        },
      ],
      explanation: "Yawn... added Q3 Launch Plan.",
      followUps: [
        "  Add milestones to Q3 Launch Plan  ",
        "add milestones to q3 launch plan",
        "",
        "List top launch risks",
        "Create a launch checklist",
        "Extra fourth item should be dropped",
      ],
    });

    const result = parseAndApplyLlmResponse(doc, raw, rootId);
    expect(result.affectedNodes.length).toBeGreaterThan(0);
    expect(result.followUps).toEqual([
      "Add milestones to Q3 Launch Plan",
      "List top launch risks",
      "Create a launch checklist",
    ]);
  });

  it("provides contextual fallback followUps when the model omits followUps after editing nodes", () => {
    const doc = createInitialMap();
    const rootId = doc.rootIds[0];
    const raw = JSON.stringify({
      operations: [
        {
          type: "create_child_nodes",
          parentId: rootId,
          branches: [{ text: "Study Plan" }],
        },
      ],
      explanation: "Done.",
    });

    const result = parseAndApplyLlmResponse(doc, raw, rootId);
    expect(result.affectedNodes.length).toBeGreaterThan(0);
    expect(result.followUps).toHaveLength(3);
    expect(result.followUps[0]).toContain(result.affectedNodes[0].nodeLabel);
  });
});
