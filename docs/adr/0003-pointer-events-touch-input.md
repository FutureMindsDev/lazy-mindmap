# ADR-0003: Unified Pointer Events & Touch Input Architecture

- **Status:** Proposed
- **Date:** 2026-12-04
- **Target Sprint:** Sprint 2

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
