import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";

export const FLOATING_TOOLTIP_OPEN_DELAY_MS = 100;
export const FLOATING_TOOLTIP_CLOSE_DELAY_MS = 90;
export const FLOATING_TOOLTIP_WARM_WINDOW_MS = 300;

interface FloatingTooltipState {
  text: string;
  left: number;
  top: number;
  placement: "above" | "below";
}

interface UseFloatingToolbarTooltipOptions {
  toolbarRef: RefObject<HTMLDivElement | null>;
  wrapRef: RefObject<HTMLDivElement | null>;
  hasOpenPopover: boolean;
}

export function FloatingToolbarTooltip({
  toolbarRef,
  wrapRef,
  hasOpenPopover,
}: UseFloatingToolbarTooltipOptions) {
  const tooltipId = useId();
  const [tooltip, setTooltip] = useState<FloatingTooltipState | null>(null);

  const tooltipRef = useRef<HTMLDivElement>(null);
  const activeBtnRef = useRef<HTMLElement | null>(null);
  const ownedDescribedByRef = useRef<HTMLElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const lastVisibleAtRef = useRef<number>(0);
  const isOpenRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearDescribedBy = useCallback(() => {
    const owned = ownedDescribedByRef.current;
    if (owned) {
      if (owned.getAttribute("aria-describedby") === tooltipId) {
        owned.removeAttribute("aria-describedby");
      }
      ownedDescribedByRef.current = null;
    }
  }, [tooltipId]);

  const hideNow = useCallback(
    (recordWarm = true) => {
      clearTimers();
      clearDescribedBy();
      activeBtnRef.current = null;
      if (isOpenRef.current && recordWarm) {
        lastVisibleAtRef.current = Date.now();
      }
      isOpenRef.current = false;
      setTooltip(null);
    },
    [clearTimers, clearDescribedBy]
  );

  const showForButton = useCallback(
    (btn: HTMLElement) => {
      const text = btn.getAttribute("data-tooltip")?.trim();
      const wrapEl = wrapRef.current;
      const toolbarEl = toolbarRef.current;
      if (!text || !wrapEl || !toolbarEl) return;

      const wrapRect = wrapEl.getBoundingClientRect();
      const toolbarRect = toolbarEl.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();

      const placement: "above" | "below" = toolbarRect.top < 56 ? "below" : "above";
      const rawLeft = btnRect.left + btnRect.width / 2 - wrapRect.left;
      const minLeft = 12 - wrapRect.left;
      const maxLeft = (typeof window !== "undefined" ? window.innerWidth : 1200) - 12 - wrapRect.left;
      const clampedLeft = Math.max(minLeft, Math.min(maxLeft, rawLeft));
      const top =
        placement === "above"
          ? toolbarRect.top - wrapRect.top - 8
          : toolbarRect.bottom - wrapRect.top + 8;

      clearDescribedBy();
      const ariaLabel = btn.getAttribute("aria-label")?.trim();
      if (ariaLabel !== text && !btn.hasAttribute("aria-describedby")) {
        btn.setAttribute("aria-describedby", tooltipId);
        ownedDescribedByRef.current = btn;
      }

      isOpenRef.current = true;
      lastVisibleAtRef.current = Date.now();
      setTooltip({ text, left: clampedLeft, top, placement });
    },
    [wrapRef, toolbarRef, clearDescribedBy, tooltipId]
  );

  const scheduleShow = useCallback(
    (btn: HTMLElement) => {
      clearTimers();
      activeBtnRef.current = btn;
      const isWarm =
        isOpenRef.current || Date.now() - lastVisibleAtRef.current <= FLOATING_TOOLTIP_WARM_WINDOW_MS;
      if (isWarm) {
        showForButton(btn);
        return;
      }
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        if (activeBtnRef.current === btn) {
          showForButton(btn);
        }
      }, FLOATING_TOOLTIP_OPEN_DELAY_MS);
    },
    [clearTimers, showForButton]
  );

  const scheduleHide = useCallback(() => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      hideNow(true);
    }, FLOATING_TOOLTIP_CLOSE_DELAY_MS);
  }, [clearTimers, hideNow]);

  useEffect(() => {
    if (hasOpenPopover) {
      hideNow(false);
    }
  }, [hasOpenPopover, hideNow]);

  useEffect(() => {
    const toolbarEl = toolbarRef.current;
    if (!toolbarEl) return;

    const findTooltipBtn = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>(".mf-ctx-btn[data-tooltip]");
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const btn = findTooltipBtn(e.target);
      if (!btn) return;
      if (activeBtnRef.current === btn && isOpenRef.current) {
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        return;
      }
      scheduleShow(btn);
    };

    const onPointerOut = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const btn = findTooltipBtn(e.target);
      if (!btn) return;
      const related = e.relatedTarget as Node | null;
      if (related && (btn.contains(related) || tooltipRef.current?.contains(related))) {
        return;
      }
      if (activeBtnRef.current === btn) {
        scheduleHide();
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const btn = findTooltipBtn(e.target);
      if (!btn) return;
      scheduleShow(btn);
    };

    const onFocusOut = (e: FocusEvent) => {
      const btn = findTooltipBtn(e.target);
      if (!btn) return;
      const related = e.relatedTarget as Node | null;
      if (related && (btn.contains(related) || tooltipRef.current?.contains(related))) {
        return;
      }
      if (activeBtnRef.current === btn) {
        hideNow(false);
      }
    };

    const onPointerDown = () => {
      hideNow(false);
    };

    toolbarEl.addEventListener("pointerover", onPointerOver);
    toolbarEl.addEventListener("pointerout", onPointerOut);
    toolbarEl.addEventListener("focusin", onFocusIn);
    toolbarEl.addEventListener("focusout", onFocusOut);
    toolbarEl.addEventListener("pointerdown", onPointerDown);

    return () => {
      toolbarEl.removeEventListener("pointerover", onPointerOver);
      toolbarEl.removeEventListener("pointerout", onPointerOut);
      toolbarEl.removeEventListener("focusin", onFocusIn);
      toolbarEl.removeEventListener("focusout", onFocusOut);
      toolbarEl.removeEventListener("pointerdown", onPointerDown);
      hideNow(false);
    };
  }, [toolbarRef, scheduleShow, scheduleHide, hideNow]);

  useEffect(() => {
    if (!tooltip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hideNow(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [tooltip, hideNow]);

  if (!tooltip) return null;

  return (
    <div
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      className={`mf-ctx-tooltip is-${tooltip.placement}`}
      style={{
        left: `${tooltip.left}px`,
        top: `${tooltip.top}px`,
      }}
      onPointerEnter={() => {
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
      }}
      onPointerLeave={() => {
        scheduleHide();
      }}
    >
      {tooltip.text}
    </div>
  );
}
