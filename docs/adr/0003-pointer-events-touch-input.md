# ADR-0003: Unified Pointer Events & Touch Input Architecture

- **Status:** Accepted
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 1

## Context

Inspection of `src/App.tsx` (`onMouseDown`, `window.addEventListener("mousemove"/"mouseup")` at lines ~1107, 1160, 1316, 1407, 1617, 2223) and `src/components/MindMapNodeCard.tsx` (lines ~360, 390) shows that **all** canvas panning, node dragging, subtree moving, marquee selection, and node/image resizing rely exclusively on mouse events. On tablets (iPadOS, Android tablets) and mobile phones:
- Touch dragging does not move nodes or pan the canvas reliably because native browser scroll/pan intercepts touches and mouse drag handlers do not track touch pointer IDs.
- Two-finger pinch zoom is unsupported on touchscreens (only `wheel` events at `App.tsx` L561 handle zoom).
- Hover-dependent UI and small `< 44px` controls hinder touch usability.

## Decision

Migrate all canvas and node direct-manipulation interactions to the **W3C Pointer Events** API (`onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel`):
1. **CSS Touch Discipline:** Set `touch-action: none` on the interactive canvas surface (`.mf-canvas-viewport`) while keeping `touch-action: pan-y` inside scrollable drawers, modals, and node text editors.
2. **Pointer Capture & Active Pointer Map:** Track active pointers by `pointerId` (`Map<number, { x, y }>`) and use `setPointerCapture(e.pointerId)` during node drag, subtree move, resize, and marquee gestures so drags never drop when fingers leave the element bounds.
3. **Multi-Touch Gestures (2 pointers):** When two pointers are active on the canvas, transition cleanly into **pinch-zoom + two-finger pan**, preserving the smooth damped `Math.exp` zoom curve (`AGENTS.md §2.4`) centered at the midpoint between pointers.
4. **Long-Press Context Menu:** On `pointerType === "touch"` or `"pen"`, a 450 ms stationary press on a node or cross-link selects it and opens its contextual floating toolbar (or mobile bottom-sheet toolbar at `< 768px`) without triggering browser text-selection callouts.
5. **Responsive Mobile Chrome & `visualViewport`:** Convert `.mf-context-toolbar` into an accessible docked bottom sheet below `768px`, ensure interactive touch targets are `>= 44px`, and listen to `window.visualViewport` resize events so mobile virtual keyboards do not occlude inline node editing or AI chat inputs.

## Consequences

### Positive
- Single unified code path handles mouse, trackpad, Apple Pencil/stylus, and multi-touch fingers.
- Resolves the complete inability to move nodes or pan smoothly on tablet and mobile devices.

### Negative / Trade-offs
- Requires careful state-machine transitions (e.g., 1-finger pan promoted to 2-finger pinch when a second finger lands, and cancelling long-press timers once movement exceeds ~6 px slop).
- Node text editing (`textarea` / `contenteditable`) must `stopPropagation` cleanly so native text selection inside an actively edited node still works.

## Alternatives Considered

- **Separate `onTouchStart`/`onTouchMove`/`onTouchEnd` handlers alongside mouse events:** Rejected because dual listeners create ghost-click bugs, duplicate drag state machines, and miss stylus tilt/pointer capture ergonomics.
- **Third-party gesture library (e.g., `@use-gesture/react`):** Rejected to avoid extra bundle weight and preserve exact parity with LazyMindmap's `requestAnimationFrame` zoom/pan loop.

## Implementation Notes

- **Geometry & Keyboard Helpers (`src/utils/pointerGestures.ts`):** Pure helpers for 2-pointer midpoint/distance (`getTwoPointerMetrics`), damped `Math.exp` zoom (`computeDampedZoomFactor`), midpoint-anchored pinch + pan (`applyPinchAndPanTransform`), movement slop (`hasExceededSlop`), pointer type filtering (`isTouchOrPenPointer`), and `visualViewport` keyboard offsets (`computeKeyboardInset`, `computeNodeKeyboardPanOffset`).
- **Visual Viewport Hook (`src/hooks/useVisualViewport.ts`):** Subscribes to `window.visualViewport` `resize`/`scroll` events and syncs `--vv-height`, `--vv-offset-top`, and `--vv-keyboard-inset` CSS custom properties so mobile soft keyboards never cover active inline node editors or AI chat inputs.
- **Unified Pointer State Machine (`src/App.tsx`, `src/components/MindMapNodeCard.tsx`):** Migrated canvas pan/marquee, root and subtree node dragging, node/image resize handles, and cross-link selection to Pointer Events with `setPointerCapture`/`releasePointerCapture`, seamless 1-finger pan ↔ 2-pointer pinch-zoom transitions, 450 ms touch/pen long-press selection (cancelled above 6 px slop), and touch double-tap editing while preserving native text selection when `editingId` is active.
- **Responsive Mobile Chrome (`src/components/FloatingNodeToolbar.tsx`, `src/components/FloatingCrossLinkToolbar.tsx`, `src/components/TopToolbar.tsx`, `src/index.css`):** Docks `.mf-context-toolbar` as a scrollable bottom sheet below `768px`, enforces `>= 44px` touch targets (including extended `::after` hit areas on node resize, quick-add, and fold badges), compacts the topbar cleanly across `375px–768px`, and uses `touch-action: none` on the canvas alongside `touch-action: pan-y` inside scrollable editors, drawers, and dialogs.
