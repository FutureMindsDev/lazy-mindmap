# LazyMindmap — Visual Asset & Thumbnail Studio

Self-contained visual asset & thumbnail generation workflow matching the **LazyMindmap** ("Lazy Bear · Deep Teal") brand system. Supports both interactive one-off creation in any browser (`file://`) and bulk PNG generation via Excel + Playwright.

---

## 1. Interactive One-Off Studio

Open [`Mindmap_Asset_Maker.html`](./Mindmap_Asset_Maker.html) directly in Chrome, Safari, Edge, or Firefox (works 100% offline with all fonts and Lazy Bear brand assets embedded as base64 data URLs):

1. Pick a **Size Preset**:
   - `yt`: YouTube Thumbnail — `1280×720` (16:9)
   - `post`: Social Feed Photo Post — `1080×1350` (4:5)
   - `square`: Square Photo Post — `1080×1080` (1:1)
   - `story`: Story / Reel Cover — `1080×1920` (9:16 with safe top/bottom margins)
2. Pick a **Template** (`youtube`, `feature`, `workflow`, `quote`, `announce`) and **Background Theme** (`dark`, `dotgrid`, `paper`, `nodewash`, `accent`).
3. Fill text fields (supports both English and Myanmar Unicode), optionally drop a screenshot/image (or leave blank to render the built-in mock mindmap), toggle sections, and click **Export PNG**.

> **Footer URL Note:** No deployed production domain is configured in the repository yet, so the footer URL defaults to `github.com/FutureMindsDev/lazy-mindmap`. Edit **Footer URL** in the UI or column `M` in the Excel sheet once you publish to a custom domain.

---

## 2. Batch Export via Excel + Playwright

### Setup (one time)
```sh
cd marketing_assets
pip install -r requirements.txt
python3 -m playwright install chromium
```

### Edit & Run
1. Open [`Mindmap_Assets_Batch.xlsx`](./Mindmap_Assets_Batch.xlsx) and add rows starting at **Row 4** on the `Assets` sheet (use `|` to separate multiple `Chips` / `Steps`; leave `Photo File` blank for the built-in mock mindmap, or supply a path relative to `marketing_assets/`).
2. Run the batch exporter:
   ```sh
   python3 export_assets.py
   ```
   Optional flags:
   ```sh
   python3 export_assets.py \
     --excel Mindmap_Assets_Batch.xlsx \
     --html Mindmap_Asset_Maker.html \
     --sheet Assets \
     --out ./output_assets
   ```
3. Generated PNGs appear in `marketing_assets/output_assets/` (gitignored).

---

## 3. Regenerating the Studio HTML or Workbook

- Rebuild [`Mindmap_Asset_Maker.html`](./Mindmap_Asset_Maker.html) after editing [`build/studio.src.html`](./build/studio.src.html):
  ```sh
  python3 build/build_studio.py
  ```
  *(Uses the cached `.woff2` files + `fonts_manifest.json` in `build/fonts/` automatically, so it works offline too.)*
- Regenerate [`Mindmap_Assets_Batch.xlsx`](./Mindmap_Assets_Batch.xlsx):
  ```sh
  python3 build/build_workbook.py
  ```

---

## 4. Font Licenses

Embedded `.woff2` subsets (`Inter`, `Instrument Serif`, `JetBrains Mono`, and `Noto Sans Myanmar`) are cached in [`build/fonts/`](./build/fonts/) under the **SIL Open Font License 1.1** (see [`build/fonts/OFL.txt`](./build/fonts/OFL.txt)).
