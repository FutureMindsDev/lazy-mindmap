import { useEffect, useState } from "react";
import { computeKeyboardInset } from "../utils/pointerGestures";

export interface VisualViewportMetrics {
  height: number;
  offsetTop: number;
  keyboardInset: number;
  isKeyboardOpen: boolean;
}

function readVisualViewportMetrics(): VisualViewportMetrics {
  if (typeof window === "undefined") {
    return {
      height: 800,
      offsetTop: 0,
      keyboardInset: 0,
      isKeyboardOpen: false,
    };
  }
  const vv = window.visualViewport;
  const height = Math.round(vv?.height ?? window.innerHeight);
  const offsetTop = Math.round(vv?.offsetTop ?? 0);
  const keyboardInset = computeKeyboardInset(window.innerHeight, vv ?? null);
  return {
    height,
    offsetTop,
    keyboardInset,
    isKeyboardOpen: keyboardInset > 0,
  };
}

/**
 * Tracks window.visualViewport dimensions and syncs CSS custom properties
 * (--vv-height, --vv-offset-top, --vv-keyboard-inset) on documentElement so
 * fixed sheets and inline editors remain visible above mobile soft keyboards.
 */
export function useVisualViewport(): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>(readVisualViewportMetrics);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const rootStyle = document.documentElement.style;
    const sync = () => {
      const next = readVisualViewportMetrics();
      rootStyle.setProperty("--vv-height", `${next.height}px`);
      rootStyle.setProperty("--vv-offset-top", `${next.offsetTop}px`);
      rootStyle.setProperty("--vv-keyboard-inset", `${next.keyboardInset}px`);
      setMetrics((prev) =>
        prev.height === next.height &&
        prev.offsetTop === next.offsetTop &&
        prev.keyboardInset === next.keyboardInset
          ? prev
          : next
      );
    };

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);

    return () => {
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      rootStyle.removeProperty("--vv-height");
      rootStyle.removeProperty("--vv-offset-top");
      rootStyle.removeProperty("--vv-keyboard-inset");
    };
  }, []);

  return metrics;
}
