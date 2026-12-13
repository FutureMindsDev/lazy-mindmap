import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronsUpDown } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import {
  hexToHsv,
  hexToRgb,
  hslToRgb,
  hsvToHex,
  normalizeHex,
  rgbToHex,
  rgbToHsl,
  type HsvColor,
} from "../utils/colorMath";

type ColorFormat = "rgb" | "hex" | "hsl";

interface CustomColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  ariaLabel: string;
}

const FORMAT_CYCLE: ColorFormat[] = ["rgb", "hex", "hsl"];

export function CustomColorPicker({ value, onChange, ariaLabel }: CustomColorPickerProps) {
  const { t } = useI18n();
  const [format, setFormat] = useState<ColorFormat>("rgb");
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState(() => value.toUpperCase());
  const svPadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHexDraft(value.toUpperCase());
    setHsv((prev) => {
      if (hsvToHex(prev).toLowerCase() === value.toLowerCase()) {
        return prev;
      }
      return hexToHsv(value);
    });
  }, [value]);

  const currentHex = hsvToHex(hsv);
  const rgb = hexToRgb(currentHex);
  const hsl = rgbToHsl(rgb);

  const commitHsv = (next: HsvColor) => {
    setHsv(next);
    const nextHex = hsvToHex(next);
    setHexDraft(nextHex.toUpperCase());
    onChange(nextHex);
  };

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const pad = svPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const v = Math.min(100, Math.max(0, (1 - (clientY - rect.top) / rect.height) * 100));
    commitHsv({ h: hsv.h, s, v });
  };

  const handleSvPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateSvFromPointer(e.clientX, e.clientY);
  };

  const handleSvKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    let nextS = hsv.s;
    let nextV = hsv.v;
    if (e.key === "ArrowLeft") nextS = Math.max(0, hsv.s - step);
    else if (e.key === "ArrowRight") nextS = Math.min(100, hsv.s + step);
    else if (e.key === "ArrowUp") nextV = Math.min(100, hsv.v + step);
    else if (e.key === "ArrowDown") nextV = Math.max(0, hsv.v - step);
    else return;
    e.preventDefault();
    e.stopPropagation();
    commitHsv({ h: hsv.h, s: nextS, v: nextV });
  };

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") {
      e.stopPropagation();
    }
  };

  const handleRgbChange = (channel: "r" | "g" | "b", rawValue: string) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(255, Math.max(0, Math.round(parsed)));
    const nextRgb = { ...rgb, [channel]: clamped };
    const nextHex = rgbToHex(nextRgb);
    setHsv(hexToHsv(nextHex));
    setHexDraft(nextHex.toUpperCase());
    onChange(nextHex);
  };

  const handleHslChange = (channel: "h" | "s" | "l", rawValue: string) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const max = channel === "h" ? 360 : 100;
    const clamped = Math.min(max, Math.max(0, Math.round(parsed)));
    const nextHsl = { ...hsl, [channel]: clamped };
    const nextHex = rgbToHex(hslToRgb(nextHsl));
    setHsv(hexToHsv(nextHex));
    setHexDraft(nextHex.toUpperCase());
    onChange(nextHex);
  };

  const handleHexChange = (raw: string) => {
    setHexDraft(raw);
    const cleaned = raw.trim().replace(/^#/, "");
    if (/^[0-9a-f]{6}$/i.test(cleaned)) {
      const normalized = `#${cleaned.toLowerCase()}`;
      setHsv(hexToHsv(normalized));
      onChange(normalized);
    }
  };

  const commitHexDraft = () => {
    const normalized = normalizeHex(hexDraft);
    if (normalized) {
      setHexDraft(normalized.toUpperCase());
      setHsv(hexToHsv(normalized));
      onChange(normalized);
    } else {
      setHexDraft(currentHex.toUpperCase());
    }
  };

  const cycleFormat = () => {
    const idx = FORMAT_CYCLE.indexOf(format);
    setFormat(FORMAT_CYCLE[(idx + 1) % FORMAT_CYCLE.length]);
  };

  return (
    <div className="mf-cp" role="group" aria-label={ariaLabel}>
      <div
        ref={svPadRef}
        role="slider"
        tabIndex={0}
        className="mf-cp-sv-pad"
        aria-label={t("colorPicker.saturationAria")}
        aria-valuetext={`${Math.round(hsv.s)}% ${Math.round(hsv.v)}%`}
        style={{
          background: `linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, hsl(${Math.round(
            hsv.h
          )}, 100%, 50%))`,
        }}
        onPointerDown={handleSvPointerDown}
        onPointerMove={handleSvPointerMove}
        onKeyDown={handleSvKeyDown}
      >
        <span
          className="mf-cp-sv-thumb"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            background: currentHex,
          }}
        />
      </div>

      <div className="mf-cp-hue-row">
        <span
          className="mf-cp-preview"
          style={{ background: currentHex }}
          aria-hidden="true"
        />
        <input
          type="range"
          min={0}
          max={360}
          step={1}
          value={Math.round(hsv.h)}
          aria-label={t("colorPicker.hueAria")}
          className="mf-cp-hue-slider"
          onChange={(e) => commitHsv({ ...hsv, h: Number(e.target.value) })}
          onKeyDown={handleInputKeyDown}
        />
      </div>

      <div className="mf-cp-values-row">
        <div className={`mf-cp-fields ${format === "hex" ? "is-hex" : ""}`}>
          {format === "rgb" && (
            <>
              <div className="mf-cp-field">
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb.r}
                  aria-label={t("colorPicker.redAria")}
                  className="mf-cp-input"
                  onChange={(e) => handleRgbChange("r", e.target.value)}
                  onKeyDown={handleInputKeyDown}
                />
                <span className="mf-cp-channel-label">R</span>
              </div>
              <div className="mf-cp-field">
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb.g}
                  aria-label={t("colorPicker.greenAria")}
                  className="mf-cp-input"
                  onChange={(e) => handleRgbChange("g", e.target.value)}
                  onKeyDown={handleInputKeyDown}
                />
                <span className="mf-cp-channel-label">G</span>
              </div>
              <div className="mf-cp-field">
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb.b}
                  aria-label={t("colorPicker.blueAria")}
                  className="mf-cp-input"
                  onChange={(e) => handleRgbChange("b", e.target.value)}
                  onKeyDown={handleInputKeyDown}
                />
                <span className="mf-cp-channel-label">B</span>
              </div>
            </>
          )}

          {format === "hex" && (
            <div className="mf-cp-field mf-cp-field-hex">
              <input
                type="text"
                maxLength={7}
                spellCheck={false}
                value={hexDraft}
                aria-label={t("colorPicker.hexAria")}
                className="mf-cp-input"
                onChange={(e) => handleHexChange(e.target.value)}
                onBlur={commitHexDraft}
                onKeyDown={(e) => {
                  handleInputKeyDown(e);
                  if (e.key === "Enter") {
                    commitHexDraft();
                  }
                }}
              />
              <span className="mf-cp-channel-label">HEX</span>
            </div>
          )}

          {format === "hsl" && (
            <>
              <div className="mf-cp-field">
                <input
                  type="number"
                  min={0}
                  max={360}
                  value={hsl.h}
                  aria-label={t("colorPicker.hueChannelAria")}
                  className="mf-cp-input"
                  onChange={(e) => handleHslChange("h", e.target.value)}
                  onKeyDown={handleInputKeyDown}
                />
                <span className="mf-cp-channel-label">H</span>
              </div>
              <div className="mf-cp-field">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={hsl.s}
                  aria-label={t("colorPicker.satChannelAria")}
                  className="mf-cp-input"
                  onChange={(e) => handleHslChange("s", e.target.value)}
                  onKeyDown={handleInputKeyDown}
                />
                <span className="mf-cp-channel-label">S%</span>
              </div>
              <div className="mf-cp-field">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={hsl.l}
                  aria-label={t("colorPicker.lightChannelAria")}
                  className="mf-cp-input"
                  onChange={(e) => handleHslChange("l", e.target.value)}
                  onKeyDown={handleInputKeyDown}
                />
                <span className="mf-cp-channel-label">L%</span>
              </div>
            </>
          )}
        </div>

        <div className="mf-cp-format-wrap">
          <button
            type="button"
            className="mf-cp-format-btn"
            data-cp-tooltip={t("colorPicker.formatSwitchTooltip")}
            aria-label={t("colorPicker.formatSwitchAria", { format: format.toUpperCase() })}
            title={t("colorPicker.formatSwitchTooltip")}
            onClick={cycleFormat}
          >
            <span>{format.toUpperCase()}</span>
            <ChevronsUpDown size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
