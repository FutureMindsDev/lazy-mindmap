#!/usr/bin/env python3
"""Generate Mindmap_Assets_Batch.xlsx with Assets, Summary, and Instructions sheets."""

from __future__ import annotations

from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

BUILD_DIR = Path(__file__).resolve().parent
OUT_XLSX = BUILD_DIR.parent / "Mindmap_Assets_Batch.xlsx"

DEFAULT_URL = "github.com/FutureMindsDev/lazy-mindmap"

HEADERS = [
    "Filename",
    "Size",
    "Template",
    "Background",
    "Badge / Category",
    "Kicker",
    "Title",
    "Subtitle",
    "Chips",
    "Author / Label",
    "CTA / Pill",
    "Photo File",
    "Footer URL",
    "Show Logo",
    "Show Footer",
    "Show Artwork",
    "Status",
]

COL_WIDTHS = [
    30,  # A Filename
    12,  # B Size
    14,  # C Template
    14,  # D Background
    18,  # E Badge / Category
    24,  # F Kicker
    46,  # G Title
    36,  # H Subtitle
    38,  # I Chips
    18,  # J Author / Label
    18,  # K CTA / Pill
    32,  # L Photo File
    36,  # M Footer URL
    12,  # N Show Logo
    12,  # O Show Footer
    13,  # P Show Artwork
    14,  # Q Status
]

SAMPLE_ROWS = [
    [
        "yt_keyboard_first_mindmapping",
        "yt",
        "youtube",
        "dark",
        "TUTORIAL",
        "LazyMindmap in 5 minutes",
        "Map Your Ideas at the Speed of Thought — Keyboard-First Mind Mapping With Markdown, Math & AI",
        "No mouse needed. Tab, Enter, done.",
        "Tab|Enter|Shift+Tab|Ctrl+D",
        "",
        "Watch now",
        "",
        DEFAULT_URL,
        True,
        True,
        True,
    ],
    [
        "post_ai_assistant.png",
        "post",
        "feature",
        "nodewash",
        "NEW FEATURE",
        "Ask lazily",
        "Just speak or type — let AI map it",
        "Turn a voice note or a paragraph into a tidy mind map.",
        "Voice or text input|Bring your own key|Works with 9 AI providers",
        "",
        "Try it free",
        "../src/assets/lazy-bear-empty.webp",
        DEFAULT_URL,
        True,
        True,
        False,
    ],
    [
        "square_myanmar_tip",
        "square",
        "workflow",
        "paper",
        "အကြံပြုချက်",
        "LazyMindmap Tip",
        "အသံ သို့မဟုတ် စာဖြင့် AI ကို မေးပြီး Mind Map ကို အလွယ်တကူ ဖန်တီးပါ",
        "",
        "AI ခလုတ်ကို နှိပ်ပါ|အသံ သို့မဟုတ် စာ ရိုက်ထည့်ပါ|Mind Map အသစ်ကို ပြင်ဆင်ပါ",
        "",
        "",
        "",
        DEFAULT_URL,
        True,
        True,
        True,
    ],
    [
        "square_lazy_quote",
        "square",
        "quote",
        "dotgrid",
        "INSIGHT",
        "",
        "The best mind map is the one you actually finish. Let the bear do the heavy lifting.",
        "Calm productivity",
        "",
        "Lazy Bear",
        "",
        "",
        DEFAULT_URL,
        True,
        True,
        True,
    ],
    [
        "story_free_forever",
        "story",
        "announce",
        "accent",
        "LAUNCH",
        "",
        "LazyMindmap is free forever",
        "Mind maps, exports & BYOK AI — 100% free.",
        "",
        "",
        "Start mapping",
        "",
        DEFAULT_URL,
        True,
        True,
        True,
    ],
    [
        "yt_myanmar_intro",
        "yt",
        "youtube",
        "paper",
        "သင်ခန်းစာ",
        "LazyMindmap မိတ်ဆက်",
        "စိတ်ကူးတွေကို မိနစ်ပိုင်းအတွင်း Mind Map အဖြစ် ပြောင်းလဲလိုက်ပါ",
        "ကီးဘုတ်ဖြင့် မြန်ဆန်စွာ",
        "Tab|Enter|Ctrl+F",
        "",
        "",
        "",
        DEFAULT_URL,
        True,
        True,
        True,
    ],
]


def main() -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Assets"

    teal_fill = PatternFill("solid", fgColor="0F766E")
    soft_fill = PatternFill("solid", fgColor="D5EFEA")
    alt_fill = PatternFill("solid", fgColor="F7F5F0")
    white_bold = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    title_font = Font(name="Calibri", size=15, bold=True, color="0F766E")
    hint_font = Font(name="Calibri", size=10, italic=True, color="5D5A52")
    body_font = Font(name="Calibri", size=11, color="1B1A17")
    bold_font = Font(name="Calibri", size=11, bold=True, color="1B1A17")
    thin_side = Side(style="thin", color="DCD7CB")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    # Row 1 & 2
    ws["A1"] = "LazyMindmap — Marketing Assets Batch Sheet"
    ws["A1"].font = title_font
    ws.merge_cells("A1:Q1")
    ws.row_dimensions[1].height = 26

    ws["A2"] = (
        "Add one asset per row starting at Row 4. Separate multiple Chips/Steps with | (pipe). "
        "Leave Photo File blank to render the built-in mock mindmap."
    )
    ws["A2"].font = hint_font
    ws.merge_cells("A2:Q2")
    ws.row_dimensions[2].height = 20

    # Row 3 Headers
    ws.row_dimensions[3].height = 26
    for idx, header in enumerate(HEADERS, start=1):
        cell = ws.cell(row=3, column=idx, value=header)
        cell.fill = teal_fill
        cell.font = white_bold
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = cell_border
        ws.column_dimensions[get_column_letter(idx)].width = COL_WIDTHS[idx - 1]

    ws.freeze_panes = "A4"

    # Populate rows 4..53
    for r in range(4, 54):
        ws.row_dimensions[r].height = 38 if r < 4 + len(SAMPLE_ROWS) else 24
        sample = SAMPLE_ROWS[r - 4] if (r - 4) < len(SAMPLE_ROWS) else None
        for c in range(1, 18):
            cell = ws.cell(row=r, column=c)
            if c == 17:
                cell.value = f'=IF(AND(A{r}="",G{r}=""),"",IF(AND(A{r}<>"",G{r}<>""),"Ready","Missing Info"))'
                cell.alignment = Alignment(horizontal="center", vertical="center")
                cell.font = bold_font
            else:
                if sample is not None:
                    cell.value = sample[c - 1]
                cell.font = body_font
                if c in (2, 3, 4, 14, 15, 16):
                    cell.alignment = Alignment(horizontal="center", vertical="center")
                else:
                    cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            cell.border = cell_border
            if r % 2 == 1 and r > 3:
                cell.fill = alt_fill

    # Data validations (rows 4..53)
    dv_size = DataValidation(type="list", formula1='"yt,post,square,story"', allow_blank=True)
    dv_tpl = DataValidation(type="list", formula1='"youtube,feature,workflow,quote,announce"', allow_blank=True)
    dv_bg = DataValidation(type="list", formula1='"dark,dotgrid,paper,nodewash,accent"', allow_blank=True)
    dv_bool = DataValidation(type="list", formula1='"TRUE,FALSE"', allow_blank=True)

    ws.add_data_validation(dv_size)
    ws.add_data_validation(dv_tpl)
    ws.add_data_validation(dv_bg)
    ws.add_data_validation(dv_bool)

    dv_size.add("B4:B53")
    dv_tpl.add("C4:C53")
    dv_bg.add("D4:D53")
    dv_bool.add("N4:P53")

    # Summary sheet
    ws_sum = wb.create_sheet("Summary")
    ws_sum["A1"] = "Batch Summary"
    ws_sum["A1"].font = title_font
    ws_sum.column_dimensions["A"].width = 28
    ws_sum.column_dimensions["B"].width = 16

    sum_rows = [
        ("Metric", "Count"),
        ("Total Listed", '=COUNTIF(Assets!Q4:Q53,"Ready")+COUNTIF(Assets!Q4:Q53,"Missing Info")'),
        ("Ready to Export", '=COUNTIF(Assets!Q4:Q53,"Ready")'),
        ("Missing Info", '=COUNTIF(Assets!Q4:Q53,"Missing Info")'),
    ]
    for idx, (label, formula) in enumerate(sum_rows, start=3):
        c1 = ws_sum.cell(row=idx, column=1, value=label)
        c2 = ws_sum.cell(row=idx, column=2, value=formula)
        c1.border = cell_border
        c2.border = cell_border
        if idx == 3:
            c1.fill = teal_fill
            c2.fill = teal_fill
            c1.font = white_bold
            c2.font = white_bold
        else:
            c1.font = bold_font
            c2.font = body_font
            c2.alignment = Alignment(horizontal="right")

    # Breakdown by Size
    ws_sum["A9"] = "By Size"
    ws_sum["A9"].font = bold_font
    ws_sum["A9"].fill = soft_fill
    ws_sum["B9"].fill = soft_fill
    for offset, sz in enumerate(["yt", "post", "square", "story"], start=10):
        c1 = ws_sum.cell(row=offset, column=1, value=sz)
        c2 = ws_sum.cell(row=offset, column=2, value=f'=COUNTIFS(Assets!B4:B53,"{sz}",Assets!G4:G53,"<>")')
        c1.border = cell_border
        c2.border = cell_border

    # Breakdown by Template
    ws_sum["A16"] = "By Template"
    ws_sum["A16"].font = bold_font
    ws_sum["A16"].fill = soft_fill
    ws_sum["B16"].fill = soft_fill
    for offset, tpl in enumerate(["youtube", "feature", "workflow", "quote", "announce"], start=17):
        c1 = ws_sum.cell(row=offset, column=1, value=tpl)
        c2 = ws_sum.cell(row=offset, column=2, value=f'=COUNTIFS(Assets!C4:C53,"{tpl}",Assets!G4:G53,"<>")')
        c1.border = cell_border
        c2.border = cell_border

    # Instructions sheet
    ws_inst = wb.create_sheet("Instructions")
    ws_inst.column_dimensions["A"].width = 26
    ws_inst.column_dimensions["B"].width = 76
    ws_inst["A1"] = "LazyMindmap Batch Asset Exporter — Quick Guide"
    ws_inst["A1"].font = title_font

    guide = [
        ("1. Interactive Studio", "Open Mindmap_Asset_Maker.html directly in any browser (works offline via file://). Edit fields and click Export PNG."),
        ("2. Python Setup", "pip install -r requirements.txt  &&  python3 -m playwright install chromium"),
        ("3. Run Batch Export", "python3 export_assets.py   (reads Mindmap_Assets_Batch.xlsx and writes PNGs to ./output_assets/)"),
        ("4. Custom CLI Args", "python3 export_assets.py --excel my_batch.xlsx --html Mindmap_Asset_Maker.html --sheet Assets --out ./output_assets"),
        ("5. Size Keys", "yt (1280×720 16:9), post (1080×1350 4:5), square (1080×1080 1:1), story (1080×1920 9:16 with safe margins)"),
        ("6. Template Keys", "youtube, feature, workflow, quote, announce"),
        ("7. Background Keys", "dark (#0D0E10), dotgrid, paper (#F2EFE8 light), nodewash, accent (#0F766E Deep Teal)"),
        ("8. Chips & Steps", "Separate multiple items with a pipe character (|), e.g. Tab|Enter|Shift+Tab|Ctrl+D"),
        ("9. Photo File Paths", "Relative to this workbook folder (e.g. ../src/assets/lazy-bear-empty.webp) or absolute paths. Leave blank for mock mindmap."),
        ("10. Footer URL", "Defaults to github.com/FutureMindsDev/lazy-mindmap. Update per row once you have a custom domain."),
    ]
    for idx, (topic, detail) in enumerate(guide, start=3):
        c1 = ws_inst.cell(row=idx, column=1, value=topic)
        c2 = ws_inst.cell(row=idx, column=2, value=detail)
        c1.font = bold_font
        c2.font = body_font
        c1.alignment = Alignment(vertical="top")
        c2.alignment = Alignment(vertical="top", wrap_text=True)
        c1.border = cell_border
        c2.border = cell_border
        ws_inst.row_dimensions[idx].height = 28

    wb.save(OUT_XLSX)
    print(f"Wrote {OUT_XLSX}")


if __name__ == "__main__":
    main()
