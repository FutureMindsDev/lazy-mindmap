#!/usr/bin/env python3
"""Batch PNG exporter reading Mindmap_Assets_Batch.xlsx via Mindmap_Asset_Maker.html + Playwright."""

from __future__ import annotations

import argparse
import base64
import mimetypes
import re
import sys
from pathlib import Path
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

SCRIPT_DIR = Path(__file__).resolve().parent
VALID_SIZES = {"yt", "post", "square", "story"}
VALID_TEMPLATES = {"youtube", "feature", "workflow", "quote", "announce"}
VALID_GROUNDS = {"dark", "dotgrid", "paper", "nodewash", "accent"}

mimetypes.add_type("image/webp", ".webp")


def cell_str(val) -> str:
    if val is None:
        return ""
    return str(val).strip()


def parse_bool(val, default: bool = True) -> bool:
    if val is None or str(val).strip() == "":
        return default
    if isinstance(val, bool):
        return val
    return str(val).strip().lower() in {"true", "1", "yes", "y", "on"}


def sanitize_filename(raw: str, fallback_title: str, used: set[str]) -> str:
    base = cell_str(raw)
    if not base:
        base = re.sub(r"[^\w\-. ]+", "_", fallback_title, flags=re.UNICODE).strip(" ._")
        if not base:
            base = "lazymindmap_asset"
    if base.lower().endswith(".png"):
        base = base[:-4]
    clean = re.sub(r"[^\w\-. ]+", "_", base, flags=re.UNICODE).strip()
    clean = re.sub(r"_+", "_", clean).strip("._ ") or "lazymindmap_asset"

    candidate = f"{clean}.png"
    idx = 2
    while candidate.lower() in used:
        candidate = f"{clean}_{idx}.png"
        idx += 1
    used.add(candidate.lower())
    return candidate


def encode_photo(photo_ref: str, base_dir: Path) -> str | None:
    if not photo_ref:
        return None
    p = Path(photo_ref)
    if not p.is_absolute():
        p = (base_dir / p).resolve()
    if not p.exists() or not p.is_file():
        print(f"  [warn] Photo file not found, skipping photo: {p}", file=sys.stderr)
        return None
    mime, _ = mimetypes.guess_type(str(p))
    if not mime:
        mime = "image/png"
    b64 = base64.b64encode(p.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def build_jobs(excel_path: Path, sheet_name: str) -> tuple[list[dict], int]:
    wb = load_workbook(excel_path, data_only=False, read_only=True)
    if sheet_name not in wb.sheetnames:
        raise ValueError(f"Worksheet '{sheet_name}' not found in {excel_path}. Available: {wb.sheetnames}")
    ws = wb[sheet_name]

    jobs: list[dict] = []
    skipped = 0
    used_names: set[str] = set()

    for row_idx, row in enumerate(ws.iter_rows(min_row=4, max_col=17, values_only=True), start=4):
        vals = list(row) + [None] * max(0, 17 - len(row))
        fname_raw = cell_str(vals[0])
        title = cell_str(vals[6])

        if not fname_raw and not title:
            continue
        if not fname_raw or not title:
            print(f"Row {row_idx}: Missing Info (need both Filename and Title) — skipped.")
            skipped += 1
            continue

        size = cell_str(vals[1]).lower() or "yt"
        if size not in VALID_SIZES:
            print(f"Row {row_idx}: Unknown size '{size}', falling back to 'yt'.")
            size = "yt"

        tpl = cell_str(vals[2]).lower() or "youtube"
        if tpl not in VALID_TEMPLATES:
            print(f"Row {row_idx}: Unknown template '{tpl}', falling back to 'youtube'.")
            tpl = "youtube"

        bg = cell_str(vals[3]).lower() or "dark"
        if bg not in VALID_GROUNDS:
            print(f"Row {row_idx}: Unknown background '{bg}', falling back to 'dark'.")
            bg = "dark"

        chips_raw = cell_str(vals[8])
        chips = [c.strip() for c in chips_raw.split("|") if c.strip()] if chips_raw else []
        photo_url = encode_photo(cell_str(vals[11]), excel_path.parent)
        out_name = sanitize_filename(fname_raw, title, used_names)

        cfg = {
            "size": size,
            "tpl": tpl,
            "bg": bg,
            "sections": {
                "logo": parse_bool(vals[13], True),
                "footer": parse_bool(vals[14], True),
                "artwork": parse_bool(vals[15], True),
                "grid": False,
                "badge": True,
                "kicker": True,
                "subtitle": True,
                "chips": True,
                "photo": True,
                "mascot": True,
            },
            "data": {
                "badge": cell_str(vals[4]),
                "kicker": cell_str(vals[5]),
                "title": title,
                "subtitle": cell_str(vals[7]),
                "author": cell_str(vals[9]),
                "cta": cell_str(vals[10]),
                "footer": cell_str(vals[12]) or "github.com/FutureMindsDev/lazy-mindmap",
            },
            "hidden": [],
            "chips": chips,
            "photos": [photo_url] if photo_url else [],
        }
        jobs.append({"row": row_idx, "filename": out_name, "cfg": cfg})

    wb.close()
    return jobs, skipped


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch export LazyMindmap marketing PNGs from Excel.")
    parser.add_argument("--excel", type=Path, default=SCRIPT_DIR / "Mindmap_Assets_Batch.xlsx")
    parser.add_argument("--html", type=Path, default=SCRIPT_DIR / "Mindmap_Asset_Maker.html")
    parser.add_argument("--sheet", type=str, default="Assets")
    parser.add_argument("--out", type=Path, default=SCRIPT_DIR / "output_assets")
    args = parser.parse_args()

    excel_path = args.excel.resolve()
    html_path = args.html.resolve()
    out_dir = args.out.resolve()

    if not excel_path.exists():
        print(f"Error: Excel workbook not found: {excel_path}", file=sys.stderr)
        return 1
    if not html_path.exists():
        print(f"Error: Studio HTML not found: {html_path}", file=sys.stderr)
        return 1

    jobs, skipped = build_jobs(excel_path, args.sheet)
    out_dir.mkdir(parents=True, exist_ok=True)

    if not jobs:
        print(f"No ready rows found in '{args.sheet}'. Skipped={skipped}.")
        return 0

    exported = 0
    warn_count = 0
    errors = 0

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1400, "height": 1000}, device_scale_factor=1)
        page.on("console", lambda msg: print(f"  [browser:{msg.type}] {msg.text}", file=sys.stderr) if msg.type == "error" else None)
        page.on("pageerror", lambda err: print(f"  [pageerror] {err}", file=sys.stderr))

        page.goto(html_path.as_uri(), wait_until="load")
        page.evaluate("() => window.__assetsReady")

        for job in jobs:
            try:
                data_url = page.evaluate("cfg => window.renderFromConfig(cfg)", job["cfg"])
                warnings = page.evaluate("() => window.__lastWarnings || []")
                prefix = "data:image/png;base64,"
                if not isinstance(data_url, str) or not data_url.startswith(prefix):
                    raise RuntimeError("renderFromConfig did not return a valid PNG data URL.")
                png_bytes = base64.b64decode(data_url[len(prefix):])
                dest = out_dir / job["filename"]
                dest.write_bytes(png_bytes)
                exported += 1
                if warnings:
                    warn_count += len(warnings)
                    print(f"[ok+warn] Row {job['row']} -> {dest.name} | warnings: {warnings}")
                else:
                    print(f"[ok] Row {job['row']} -> {dest.name}")
            except Exception as exc:
                errors += 1
                print(f"[error] Row {job['row']} ({job['filename']}): {exc}", file=sys.stderr)

        browser.close()

    print(f"\nSummary: exported={exported}, skipped={skipped}, warnings={warn_count}, errors={errors} -> {out_dir}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
