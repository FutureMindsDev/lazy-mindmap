#!/usr/bin/env python3
"""Build self-contained Mindmap_Asset_Maker.html from studio.src.html, fonts, and repo assets."""

from __future__ import annotations

import base64
import json
import re
import urllib.request
from pathlib import Path

BUILD_DIR = Path(__file__).resolve().parent
MARKETING_DIR = BUILD_DIR.parent
REPO_ROOT = MARKETING_DIR.parent
FONTS_DIR = BUILD_DIR / "fonts"
SRC_HTML = BUILD_DIR / "studio.src.html"
OUT_HTML = MARKETING_DIR / "Mindmap_Asset_Maker.html"

CHROME_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
)

FONT_SPECS = [
    ("inter", "Inter:wght@400;600;800", {"latin"}),
    ("instrument-serif", "Instrument+Serif:ital@0;1", {"latin"}),
    ("jetbrains-mono", "JetBrains+Mono:wght@500;700", {"latin"}),
    ("noto-sans-myanmar", "Noto+Sans+Myanmar:wght@400;700", {"myanmar", "latin"}),
]

ASSET_FILES = {
    "bearMark": REPO_ROOT / "src/assets/lazy-bear-mark.webp",
    "bearEmpty": REPO_ROOT / "src/assets/lazy-bear-empty.webp",
    "lazyAi": REPO_ROOT / "src/assets/lazy-ai-icon.webp",
    "appIcon": REPO_ROOT / "public/icon-512.png",
}

MIME_MAP = {
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
}

OFL_NOTICE = """Font Assets License Summary (SIL Open Font License 1.1)

The .woff2 font subsets cached in this directory are downloaded from Google Fonts
and embedded into Mindmap_Asset_Maker.html under the SIL Open Font License 1.1:

- Inter (Rasmus Andersson) — OFL-1.1
- Instrument Serif (Instrument) — OFL-1.1
- JetBrains Mono (JetBrains) — OFL-1.1
- Noto Sans Myanmar (Google) — OFL-1.1

Full OFL 1.1 text: https://openfontlicense.org/
"""


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": CHROME_UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def parse_font_blocks(css_text: str) -> list[tuple[str, str]]:
    pattern = re.compile(r"/\*\s*([a-z0-9-]+)\s*\*/\s*@font-face\s*\{([^}]*)\}", re.DOTALL)
    return [(m.group(1).strip(), m.group(2)) for m in pattern.finditer(css_text)]


def extract_prop(body: str, prop: str) -> str:
    m = re.search(rf"{re.escape(prop)}\s*:\s*([^;]+);", body)
    return m.group(1).strip() if m else ""


def build_font_faces(refresh: bool = False) -> str:
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    ofl_path = FONTS_DIR / "OFL.txt"
    if not ofl_path.exists():
        ofl_path.write_text(OFL_NOTICE, encoding="utf-8")

    manifest_path = FONTS_DIR / "fonts_manifest.json"
    if manifest_path.exists() and not refresh:
        entries = json.loads(manifest_path.read_text(encoding="utf-8"))
        if entries and all((FONTS_DIR / e["file"]).exists() for e in entries):
            css_rules = []
            for e in entries:
                b64 = base64.b64encode((FONTS_DIR / e["file"]).read_bytes()).decode("ascii")
                rule_lines = [
                    f"/* {e['slug']} {e['subset']} {e['weight']} {e['style']} */",
                    "@font-face {",
                    f"  font-family: {e['family']};",
                    f"  font-style: {e['style']};",
                    f"  font-weight: {e['weight']};",
                    "  font-display: swap;",
                    f"  src: url(data:font/woff2;base64,{b64}) format('woff2');",
                ]
                if e.get("unicode_range"):
                    rule_lines.append(f"  unicode-range: {e['unicode_range']};")
                rule_lines.append("}")
                css_rules.append("\n".join(rule_lines))
            print(f"Loaded {len(css_rules)} cached @font-face rules from {manifest_path.name}.")
            return "\n".join(css_rules)

    url_to_b64: dict[str, str] = {}
    url_to_file: dict[str, Path] = {}
    manifest_entries: list[dict[str, str]] = []
    css_rules: list[str] = []

    for slug, query, wanted_subsets in FONT_SPECS:
        css_url = f"https://fonts.googleapis.com/css2?family={query}&display=swap"
        css_text = fetch_bytes(css_url).decode("utf-8")

        for subset, body in parse_font_blocks(css_text):
            if subset not in wanted_subsets:
                continue

            family = extract_prop(body, "font-family")
            style = extract_prop(body, "font-style") or "normal"
            weight = extract_prop(body, "font-weight") or "400"
            unicode_range = extract_prop(body, "unicode-range")
            src_match = re.search(r"url\((https://[^)]+\.woff2)\)", body)
            if not src_match:
                continue
            woff_url = src_match.group(1)

            if woff_url not in url_to_b64:
                dest = FONTS_DIR / f"{slug}-{style}-{weight}-{subset}.woff2"
                if dest.exists() and dest.stat().st_size > 0 and not refresh:
                    raw = dest.read_bytes()
                else:
                    raw = fetch_bytes(woff_url)
                    dest.write_bytes(raw)
                url_to_b64[woff_url] = base64.b64encode(raw).decode("ascii")
                url_to_file[woff_url] = dest

            b64 = url_to_b64[woff_url]
            manifest_entries.append({
                "slug": slug,
                "subset": subset,
                "family": family,
                "style": style,
                "weight": weight,
                "unicode_range": unicode_range,
                "file": url_to_file[woff_url].name,
            })
            rule_lines = [
                f"/* {slug} {subset} {weight} {style} */",
                "@font-face {",
                f"  font-family: {family};",
                f"  font-style: {style};",
                f"  font-weight: {weight};",
                "  font-display: swap;",
                f"  src: url(data:font/woff2;base64,{b64}) format('woff2');",
            ]
            if unicode_range:
                rule_lines.append(f"  unicode-range: {unicode_range};")
            rule_lines.append("}")
            css_rules.append("\n".join(rule_lines))

    manifest_path.write_text(json.dumps(manifest_entries, indent=2), encoding="utf-8")
    print(f"Embedded {len(css_rules)} @font-face rules ({len(url_to_file)} unique .woff2 files cached in {FONTS_DIR}).")
    return "\n".join(css_rules)


def build_assets_json() -> str:
    encoded: dict[str, str] = {}
    for key, path in ASSET_FILES.items():
        if not path.exists():
            raise FileNotFoundError(f"Required brand asset missing: {path}")
        mime = MIME_MAP.get(path.suffix.lower())
        if not mime:
            raise ValueError(f"Unsupported asset extension: {path}")
        raw = path.read_bytes()
        encoded[key] = f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"
    return json.dumps(encoded, separators=(",", ":"))


def main() -> None:
    if not SRC_HTML.exists():
        raise FileNotFoundError(f"Source HTML template not found: {SRC_HTML}")

    font_css = build_font_faces()
    assets_json = build_assets_json()
    src = SRC_HTML.read_text(encoding="utf-8")

    if "/*__FONT_FACES__*/" not in src or "/*__ASSETS_JSON__*/" not in src:
        raise RuntimeError("studio.src.html is missing /*__FONT_FACES__*/ or /*__ASSETS_JSON__*/ placeholders.")

    out = src.replace("/*__FONT_FACES__*/", font_css, 1).replace("/*__ASSETS_JSON__*/", assets_json, 1)
    OUT_HTML.write_text(out, encoding="utf-8")
    size_kb = OUT_HTML.stat().st_size / 1024
    print(f"Wrote {OUT_HTML} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
