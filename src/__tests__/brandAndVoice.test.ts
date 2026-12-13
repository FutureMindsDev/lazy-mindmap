import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeMindMapLayout } from "../utils/layoutEngine";
import {
  hexToHsv,
  hexToRgb as parseHexToRgb,
  hslToRgb,
  hsvToHex,
  normalizeHex,
  rgbToHex,
  rgbToHsl as convertRgbToHsl,
} from "../utils/colorMath";
import { MIND_THEMES, NODE_COLOR_SWATCHES, NODE_PALETTE_SWATCHES } from "../utils/themes";
import { buildExportSvgString } from "../utils/exporters";
import { createInitialMap } from "../utils/treeOps";
import {
  audioExtensionForMime,
  getSpeechRecognitionCtor,
  isMediaRecorderSupported,
  isWebSpeechSupported,
  mergeVoiceTranscript,
  pickPreferredAudioMimeType,
} from "../utils/voiceInput";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) throw new Error(`Invalid hex color: ${hex}`);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance([r8, g8, b8]: [number, number, number]): number {
  const channel = (c: number) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r8) + 0.7152 * channel(g8) + 0.0722 * channel(b8);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(hexToRgb(fgHex));
  const l2 = relativeLuminance(hexToRgb(bgHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendRgbaOver(
  fgHex: string,
  alpha: number,
  bgHex: string
): string {
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  const mix = (f: number, b: number) => Math.round(f * alpha + b * (1 - alpha));
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(fr, br))}${toHex(mix(fg, bg))}${toHex(mix(fb, bb))}`;
}

function rgbToHsl([r8, g8, b8]: [number, number, number]): { h: number; s: number; l: number } {
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function assertNotOrangeOrViolet(hex: string, label: string) {
  const { h, s } = rgbToHsl(hexToRgb(hex));
  if (s < 25) return;
  const isOrange = h >= 15 && h <= 40;
  const isViolet = h >= 260 && h <= 300;
  expect(isOrange, `${label} (${hex}, hue=${h.toFixed(1)}°) must not be orange`).toBe(false);
  expect(isViolet, `${label} (${hex}, hue=${h.toFixed(1)}°) must not be violet`).toBe(false);
}

describe("Sprint 8 — Deep Teal Brand System & WCAG AA Contrast", () => {
  it("meets WCAG 2.1 AA (>= 4.5:1) for all Deep Teal accent pairs in light and dark modes", () => {
    const lightPairs: Array<[string, string, string]> = [
      ["#FFFFFF", "#0F766E", "light on-accent on accent-color"],
      ["#FFFFFF", "#115E59", "light on-accent on accent-hover"],
      ["#0F766E", "#F8F9FA", "light accent-color on bg-surface"],
      ["#0F766E", "#E8EAED", "light accent-color on bg-canvas"],
      ["#0F766E", "#D5EFEA", "light accent-color on accent-soft"],
    ];

    for (const [fg, bg, desc] of lightPairs) {
      expect(contrastRatio(fg, bg), desc).toBeGreaterThanOrEqual(4.5);
    }

    const darkSoftOverSurface = blendRgbaOver("#2DD4BF", 0.14, "#16171A");
    const darkPairs: Array<[string, string, string]> = [
      ["#042F2E", "#2DD4BF", "dark on-accent on accent-color"],
      ["#042F2E", "#5EEAD4", "dark on-accent on accent-hover"],
      ["#2DD4BF", "#16171A", "dark accent-color on bg-surface"],
      ["#2DD4BF", "#0D0E10", "dark accent-color on bg-canvas"],
      ["#2DD4BF", darkSoftOverSurface, "dark accent-color on accent-soft"],
    ];

    for (const [fg, bg, desc] of darkPairs) {
      expect(contrastRatio(fg, bg), desc).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses Deep Teal as the default theme and bans orange/violet hues across MIND_THEMES and swatches", () => {
    expect(MIND_THEMES.ocean.rootBg).toBe("#0F766E");
    expect(NODE_COLOR_SWATCHES[0]).toBe("#0F766E");
    expect(NODE_PALETTE_SWATCHES.length).toBe(13);
    expect(NODE_PALETTE_SWATCHES).not.toContain("#65a30d");

    for (const theme of Object.values(MIND_THEMES)) {
      assertNotOrangeOrViolet(theme.rootBg, `${theme.id}.rootBg`);
      expect(
        contrastRatio(theme.rootText, theme.rootBg),
        `${theme.id} rootText on rootBg`
      ).toBeGreaterThanOrEqual(4.5);
      theme.branchColors.forEach((color, idx) => {
        assertNotOrangeOrViolet(color, `${theme.id}.branchColors[${idx}]`);
      });
    }

    NODE_COLOR_SWATCHES.forEach((swatch, idx) => {
      assertNotOrangeOrViolet(swatch, `NODE_COLOR_SWATCHES[${idx}]`);
    });
  });

  it("embeds Deep Teal tokens in standalone SVG exports with no vermilion or violet leftovers", () => {
    const doc = createInitialMap();
    const lightLayouts = computeMindMapLayout(doc, {}, false);
    const lightSvg = buildExportSvgString(doc, lightLayouts, false);
    expect(lightSvg).toContain("--accent-color:#0F766E");
    expect(lightSvg).not.toContain("#b03a0a");
    expect(lightSvg).not.toContain("#8b5cf6");

    const darkLayouts = computeMindMapLayout(doc, {}, true);
    const darkSvg = buildExportSvgString(doc, darkLayouts, true);
    expect(darkSvg).toContain("--accent-color:#2DD4BF");
    expect(darkSvg).not.toContain("#ff9a5c");
  });
});

describe("Sprint 8 — Optimized Lazy Bear Assets & PWA Manifest", () => {
  const rootDir = path.resolve(__dirname, "../..");

  it("ships all required favicons, manifest, and compact WebP mascot assets with raw PNGs removed", () => {
    const requiredPublic = [
      "public/favicon.ico",
      "public/favicon-32x32.png",
      "public/apple-touch-icon.png",
      "public/icon-192.png",
      "public/icon-512.png",
      "public/site.webmanifest",
    ];
    for (const rel of requiredPublic) {
      const full = path.join(rootDir, rel);
      expect(fs.existsSync(full), `${rel} should exist`).toBe(true);
      expect(fs.statSync(full).size, `${rel} should be non-empty`).toBeGreaterThan(0);
    }

    const markPath = path.join(rootDir, "src/assets/lazy-bear-mark.webp");
    const emptyPath = path.join(rootDir, "src/assets/lazy-bear-empty.webp");
    const notFoundPath = path.join(rootDir, "src/assets/lazy-bear-404.webp");
    expect(fs.existsSync(markPath)).toBe(true);
    expect(fs.existsSync(emptyPath)).toBe(true);
    expect(fs.existsSync(notFoundPath)).toBe(true);
    expect(fs.statSync(emptyPath).size).toBeLessThanOrEqual(80 * 1024);
    expect(fs.statSync(notFoundPath).size).toBeLessThanOrEqual(80 * 1024);

    const removedRawPngs = [
      "src/assets/favicon.png",
      "src/assets/lazy-bear-mark.png",
      "src/assets/lazy-bear-empty.png",
      "src/assets/lazy-bear-404.png",
    ];
    for (const rel of removedRawPngs) {
      expect(fs.existsSync(path.join(rootDir, rel)), `${rel} should be removed`).toBe(false);
    }

    const manifest = JSON.parse(
      fs.readFileSync(path.join(rootDir, "public/site.webmanifest"), "utf8")
    ) as { theme_color: string; icons: Array<{ src: string }> };
    expect(manifest.theme_color).toBe("#0F766E");
    expect(manifest.icons.map((i) => i.src)).toEqual(["/icon-192.png", "/icon-512.png"]);
  });
});

describe("Sprint 8 — Audio & Voice Input Helpers", () => {
  it("merges dictated speech cleanly with existing prompt text", () => {
    expect(mergeVoiceTranscript("", "  brainstorm study plan  ")).toBe("brainstorm study plan");
    expect(mergeVoiceTranscript("Study plan", "with weekly quizzes")).toBe(
      "Study plan with weekly quizzes"
    );
    expect(mergeVoiceTranscript("Study plan\n", "focus on physics")).toBe(
      "Study plan\nfocus on physics"
    );
    expect(mergeVoiceTranscript("Existing", "   ")).toBe("Existing");
  });

  it("detects Web Speech and MediaRecorder capability safely", () => {
    const fakeSpeechCtor = function FakeSpeech() {} as unknown as NonNullable<
      ReturnType<typeof getSpeechRecognitionCtor>
    >;
    expect(isWebSpeechSupported({ webkitSpeechRecognition: fakeSpeechCtor } as unknown as Window)).toBe(
      true
    );
    expect(isWebSpeechSupported({} as unknown as Window)).toBe(false);

    expect(
      isMediaRecorderSupported(
        { MediaRecorder: function () {} } as unknown as Window,
        { mediaDevices: { getUserMedia: async () => ({}) } } as unknown as Navigator
      )
    ).toBe(true);
    expect(isMediaRecorderSupported({} as unknown as Window, {} as unknown as Navigator)).toBe(false);
  });

  it("picks preferred audio MIME types and maps extensions accurately", () => {
    expect(pickPreferredAudioMimeType((m) => m === "audio/mp4")).toBe("audio/mp4");
    expect(pickPreferredAudioMimeType(() => false)).toBe("");
    expect(audioExtensionForMime("audio/webm;codecs=opus")).toBe("webm");
    expect(audioExtensionForMime("audio/mp4")).toBe("m4a");
    expect(audioExtensionForMime("audio/ogg;codecs=opus")).toBe("ogg");
    expect(audioExtensionForMime("audio/wav")).toBe("wav");
  });
});

describe("CustomColorPicker — Color Math Conversions", () => {
  it("normalizes 3-digit and 6-digit hex codes and rejects invalid strings", () => {
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("0F766E")).toBe("#0f766e");
    expect(normalizeHex("  #2563EB  ")).toBe("#2563eb");
    expect(normalizeHex("#xyz")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
  });

  it("round-trips RGB, HSV, and HSL color values accurately with clamping", () => {
    expect(parseHexToRgb("#0f766e")).toEqual({ r: 15, g: 118, b: 110 });
    expect(rgbToHex({ r: 15, g: 118, b: 110 })).toBe("#0f766e");
    expect(rgbToHex({ r: -10, g: 300, b: 128.4 })).toBe("#00ff80");

    const hsv = hexToHsv("#2563eb");
    expect(hsvToHex(hsv)).toBe("#2563eb");

    const hsl = convertRgbToHsl({ r: 37, g: 99, b: 235 });
    const roundTripped = hslToRgb(hsl);
    expect(Math.abs(roundTripped.r - 37)).toBeLessThanOrEqual(2);
    expect(Math.abs(roundTripped.g - 99)).toBeLessThanOrEqual(2);
    expect(Math.abs(roundTripped.b - 235)).toBeLessThanOrEqual(2);
  });
});
