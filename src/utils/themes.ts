import type { ThemeId } from "../types/mindmap";

export interface MindTheme {
  id: ThemeId;
  name: string;
  rootBg: string;
  rootText: string;
  branchColors: string[];
}

export const MIND_THEMES: Record<ThemeId, MindTheme> = {
  ocean: {
    id: "ocean",
    name: "Deep Teal",
    rootBg: "#0F766E",
    rootText: "#ffffff",
    branchColors: ["#0891b2", "#0284c7", "#059669", "#2563eb", "#be123c", "#0e7490"],
  },
  midnight: {
    id: "midnight",
    name: "Midnight Teal",
    rootBg: "#0e7490",
    rootText: "#ffffff",
    branchColors: ["#2dd4bf", "#38bdf8", "#34d399", "#60a5fa", "#fb7185", "#a3e635"],
  },
  pastel: {
    id: "pastel",
    name: "Rose & Sea",
    rootBg: "#be185d",
    rootText: "#ffffff",
    branchColors: ["#0ea5e9", "#10b981", "#14b8a6", "#f43f5e", "#0284c7", "#65a30d"],
  },
  solarized: {
    id: "solarized",
    name: "Lagoon Pro",
    rootBg: "#1f7a73",
    rootText: "#ffffff",
    branchColors: ["#268bd2", "#2aa198", "#859900", "#d33682", "#dc322f", "#0e7490"],
  },
  emerald: {
    id: "emerald",
    name: "Emerald Studio",
    rootBg: "#047857",
    rootText: "#ffffff",
    branchColors: ["#0d9488", "#0284c7", "#65a30d", "#dc2626", "#0891b2", "#0f766e"],
  },
};

export const THEME_ORDER: ThemeId[] = ["ocean", "midnight", "pastel", "solarized", "emerald"];

export const NODE_COLOR_SWATCHES = [
  "#0F766E",
  "#0891b2",
  "#2563eb",
  "#059669",
  "#65a30d",
  "#0e7490",
  "#dc2626",
  "#e11d48",
  "#334155",
  "#d5efea",
  "#cffafe",
  "#dbeafe",
  "#d1fae5",
  "#ffe4e6",
  "#f1f5f9",
];

export const NODE_PALETTE_SWATCHES = NODE_COLOR_SWATCHES.filter(
  (swatch) => swatch !== "#65a30d"
).slice(0, 13);

export const FONT_SIZE_PRESETS = [
  { label: "Small", size: 12 },
  { label: "Medium", size: 14 },
  { label: "Large", size: 18 },
  { label: "XL", size: 22 },
];

/**
 * Computes accessible dark or white foreground text color for a given hex background.
 */
export function getContrastTextColor(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? "#0f172a" : "#ffffff";
}

export const STICKER_PRESETS = [
  "⭐",
  "🔥",
  "💡",
  "🚀",
  "✅",
  "⚠️",
  "📌",
  "🧮",
  "💻",
  "📸",
  "🎯",
  "🧠",
  "1️⃣",
  "2️⃣",
  "3️⃣",
];
