"""
Build a professional international company profile DOCX for Efnan Business PLC.
Primary source: original company profile text. Brand assets: Efnan logos + coffee photos.
"""
from __future__ import annotations

from pathlib import Path
from typing import Optional

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn, nsmap
from docx.shared import Cm, Inches, Pt, RGBColor, Twips
from PIL import Image

ASSETS = Path(r"c:\Users\Csolve\Documents\AI-Powerd-Stock-Mngt\docs\profile-assets")
OUT = Path(
    r"c:\Users\Csolve\Documents\AI-Powerd-Stock-Mngt\docs\EFNAN_BUSINESS_PLC_Company_Profile.docx"
)

# Brand colors from Efnan logo
BROWN = RGBColor(0x4B, 0x2C, 0x20)
BROWN_MID = RGBColor(0x6F, 0x4E, 0x37)
GREEN = RGBColor(0x2D, 0x5A, 0x27)
GREEN_MID = RGBColor(0x3F, 0x8F, 0x6B)
GOLD = RGBColor(0xB8, 0x96, 0x3E)
CREAM = RGBColor(0xF6, 0xF1, 0xE8)
MUTED = RGBColor(0x5A, 0x4A, 0x3C)
BLACK = RGBColor(0x22, 0x22, 0x22)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def set_run_font(run, name="Calibri", size=11, bold=False, italic=False, color=BLACK):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    run.font.color.rgb = color


def add_para(
    doc_or_cell,
    text="",
    *,
    font="Calibri",
    size=11,
    bold=False,
    italic=False,
    color=BLACK,
    align=WD_ALIGN_PARAGRAPH.LEFT,
    space_before=0,
    space_after=8,
    line_spacing=1.15,
):
    p = doc_or_cell.add_paragraph()
    p.alignment = align
    pf = p.paragraph_format
    pf.space_before = Pt(space_before)
    pf.space_after = Pt(space_after)
    pf.line_spacing = line_spacing
    if text:
        run = p.add_run(text)
        set_run_font(run, font, size, bold, italic, color)
    return p


def add_runs(p, parts):
    """parts: list of (text, kwargs for set_run_font)"""
    for text, kwargs in parts:
        run = p.add_run(text)
        set_run_font(run, **kwargs)
    return p


def shade_cell(cell, hex_color: str):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hex_color)
    shd.set(qn("w:val"), "clear")
    tcPr.append(shd)


def set_cell_border(cell, **kwargs):
    """kwargs: top/left/bottom/right = (sz, color_hex) or None to remove"""
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcBorders = OxmlElement("w:tcBorders")
    for edge in ("top", "left", "bottom", "right"):
        edge_data = kwargs.get(edge)
        element = OxmlElement(f"w:{edge}")
        if edge_data is None:
            element.set(qn("w:val"), "nil")
        else:
            sz, color = edge_data
            element.set(qn("w:val"), "single")
            element.set(qn("w:sz"), str(sz))
            element.set(qn("w:space"), "0")
            element.set(qn("w:color"), color)
        tcBorders.append(element)
    tcPr.append(tcBorders)


def clear_table_borders(table):
    tbl = table._tbl
    tblPr = tbl.tblPr if tbl.tblPr is not None else OxmlElement("w:tblPr")
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "nil")
        borders.append(el)
    tblPr.append(borders)


def set_narrow_margins(section, top=1.6, bottom=1.6, left=1.8, right=1.8):
    section.top_margin = Cm(top)
    section.bottom_margin = Cm(bottom)
    section.left_margin = Cm(left)
    section.right_margin = Cm(right)


def add_page_number(paragraph):
    run = paragraph.add_run()
    fldChar1 = OxmlElement("w:fldChar")
    fldChar1.set(qn("w:fldCharType"), "begin")
    instrText = OxmlElement("w:instrText")
    instrText.set(qn("xml:space"), "preserve")
    instrText.text = " PAGE "
    fldChar2 = OxmlElement("w:fldChar")
    fldChar2.set(qn("w:fldCharType"), "end")
    run._r.append(fldChar1)
    run._r.append(instrText)
    run._r.append(fldChar2)
    set_run_font(run, "Calibri", 9, color=MUTED)


def add_hyperlink(paragraph, text: str, url: str, *, size=7.5, color=GREEN, bold=False):
    """Add a clickable hyperlink run to a paragraph."""
    from docx.opc.constants import RELATIONSHIP_TYPE as RT

    part = paragraph.part
    r_id = part.relate_to(url, RT.HYPERLINK, is_external=True)
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)

    new_run = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")

    rFonts = OxmlElement("w:rFonts")
    rFonts.set(qn("w:ascii"), "Calibri")
    rFonts.set(qn("w:hAnsi"), "Calibri")
    rPr.append(rFonts)

    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), str(int(size * 2)))
    rPr.append(sz)
    szCs = OxmlElement("w:szCs")
    szCs.set(qn("w:val"), str(int(size * 2)))
    rPr.append(szCs)

    color_el = OxmlElement("w:color")
    color_el.set(qn("w:val"), f"{color[0]:02X}{color[1]:02X}{color[2]:02X}")
    rPr.append(color_el)

    u = OxmlElement("w:u")
    u.set(qn("w:val"), "single")
    rPr.append(u)

    if bold:
        b = OxmlElement("w:b")
        rPr.append(b)

    new_run.append(rPr)
    text_el = OxmlElement("w:t")
    text_el.set(qn("xml:space"), "preserve")
    text_el.text = text
    new_run.append(text_el)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)
    return hyperlink


def _clear_header_footer_body(hf):
    el = hf._element
    for child in list(el):
        if child.tag.endswith("}p") or child.tag.endswith("}tbl"):
            el.remove(child)


def _compact_para(p, space_before=0, space_after=0, align=WD_ALIGN_PARAGRAPH.RIGHT):
    p.alignment = align
    pf = p.paragraph_format
    pf.space_before = Pt(space_before)
    pf.space_after = Pt(space_after)
    pf.line_spacing = 1.0


def setup_header_footer(section, include_header=True):
    header = section.header
    header.is_linked_to_previous = False
    footer = section.footer
    footer.is_linked_to_previous = False

    _clear_header_footer_body(header)
    _clear_header_footer_body(footer)

    # Keep header distance tight
    section.header_distance = Cm(0.6)
    section.footer_distance = Cm(0.6)

    if include_header:
        table = header.add_table(1, 2, width=Cm(17.4))
        clear_table_borders(table)
        c0, c1 = table.rows[0].cells

        # Left: compact logo
        p0 = c0.paragraphs[0]
        _compact_para(p0, align=WD_ALIGN_PARAGRAPH.LEFT)
        logo = ASSETS / "logo-rectangular.png"
        if logo.exists():
            p0.add_run().add_picture(str(logo), height=Cm(0.72))

        # Right: compact contact block
        p_tel = c1.paragraphs[0]
        _compact_para(p_tel)
        add_runs(
            p_tel,
            [
                ("Tel: ", {"name": "Calibri", "size": 7.5, "bold": True, "color": BROWN}),
                (
                    "+251953432042, +251931461313",
                    {"name": "Calibri", "size": 7.5, "color": MUTED},
                ),
            ],
        )

        p_mail = c1.add_paragraph()
        _compact_para(p_mail)
        add_runs(p_mail, [("Email: ", {"name": "Calibri", "size": 7.5, "bold": True, "color": BROWN})])
        add_hyperlink(
            p_mail,
            "info@efnanbusinessplc.com",
            "mailto:info@efnanbusinessplc.com",
            size=7.5,
            color=GREEN,
        )

        p_web = c1.add_paragraph()
        _compact_para(p_web)
        add_runs(p_web, [("Web: ", {"name": "Calibri", "size": 7.5, "bold": True, "color": BROWN})])
        add_hyperlink(
            p_web,
            "www.efnanbusinessplc.com",
            "http://www.efnanbusinessplc.com",
            size=7.5,
            color=GREEN,
        )

        line = header.add_paragraph()
        line.paragraph_format.space_before = Pt(1)
        line.paragraph_format.space_after = Pt(0)
        pPr = line._p.get_or_add_pPr()
        pBdr = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        bottom.set(qn("w:val"), "single")
        bottom.set(qn("w:sz"), "10")
        bottom.set(qn("w:space"), "1")
        bottom.set(qn("w:color"), "B8963E")
        pBdr.append(bottom)
        pPr.append(pBdr)

    # Footer rule + content
    rule = footer.add_paragraph()
    rule.paragraph_format.space_before = Pt(0)
    rule.paragraph_format.space_after = Pt(1)
    pPr = rule._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    top = OxmlElement("w:top")
    top.set(qn("w:val"), "single")
    top.set(qn("w:sz"), "8")
    top.set(qn("w:space"), "1")
    top.set(qn("w:color"), "B8963E")
    pBdr.append(top)
    pPr.append(pBdr)

    table = footer.add_table(1, 2, width=Cm(17.4))
    clear_table_borders(table)
    left, right = table.rows[0].cells
    lp = left.paragraphs[0]
    _compact_para(lp, align=WD_ALIGN_PARAGRAPH.LEFT)
    add_runs(
        lp,
        [
            ("Efnan Business PLC  ·  ", {"name": "Calibri", "size": 7.5, "color": BROWN, "bold": True}),
            (
                "Building a Sustainable Future Together",
                {"name": "Calibri", "size": 7.5, "color": GREEN, "italic": True},
            ),
        ],
    )
    rp = right.paragraphs[0]
    _compact_para(rp)
    run = rp.add_run("Page ")
    set_run_font(run, "Calibri", 7.5, color=MUTED)
    add_page_number(rp)


def section_heading(doc, number: str, title: str):
    p = add_para(doc, "", space_before=14, space_after=4)
    add_runs(
        p,
        [
            (f"{number}  ", {"name": "Calibri", "size": 13, "bold": True, "color": GOLD}),
            (title.upper(), {"name": "Calibri", "size": 13, "bold": True, "color": BROWN}),
        ],
    )
    # underline accent
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "10")
    bottom.set(qn("w:space"), "4")
    bottom.set(qn("w:color"), "2D5A27")
    pBdr.append(bottom)
    pPr.append(pBdr)
    return p


def subheading(doc, text: str):
    return add_para(
        doc,
        text,
        size=11.5,
        bold=True,
        color=GREEN,
        space_before=10,
        space_after=4,
    )


def body(doc, text: str, space_after=7):
    return add_para(doc, text, size=10.5, color=BLACK, space_after=space_after, line_spacing=1.2)


def bullet(doc, text: str):
    p = add_para(doc, "", size=10.5, space_before=0, space_after=3, line_spacing=1.15)
    add_runs(
        p,
        [
            ("●  ", {"name": "Calibri", "size": 9, "color": GREEN, "bold": True}),
            (text, {"name": "Calibri", "size": 10.5, "color": BLACK}),
        ],
    )
    return p


def pick_image(*candidates: str) -> Optional[Path]:
    for name in candidates:
        path = ASSETS / name
        if path.exists() and path.stat().st_size > 5000:
            return path
    return None


def add_picture_full(doc, path: Path, width_cm=17.4, caption: str | None = None):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    run = p.add_run()
    run.add_picture(str(path), width=Cm(width_cm))
    if caption:
        add_para(
            doc,
            caption,
            size=8.5,
            italic=True,
            color=MUTED,
            align=WD_ALIGN_PARAGRAPH.CENTER,
            space_before=0,
            space_after=8,
        )


def add_picture_pair(doc, left: Path, right: Path, caption: str | None = None, height_cm=5.2):
    table = doc.add_table(rows=1, cols=2)
    clear_table_borders(table)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for cell, img in zip(table.rows[0].cells, (left, right)):
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run()
        # Fit by height to keep visual balance
        run.add_picture(str(img), height=Cm(height_cm))
    if caption:
        add_para(
            doc,
            caption,
            size=8.5,
            italic=True,
            color=MUTED,
            align=WD_ALIGN_PARAGRAPH.CENTER,
            space_before=2,
            space_after=8,
        )


def add_horizontal_rule(doc, color="B8963E", sz="12"):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(4)
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), sz)
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), color)
    pBdr.append(bottom)
    pPr.append(pBdr)


def info_card_table(doc, rows: list[tuple[str, str]]):
    table = doc.add_table(rows=len(rows), cols=2)
    clear_table_borders(table)
    table.autofit = True
    for i, (label, value) in enumerate(rows):
        c0, c1 = table.rows[i].cells
        shade_cell(c0, "F6F1E8")
        set_cell_border(c0, bottom=("4", "E0D3C2"), top=None, left=("18", "2D5A27"), right=None)
        set_cell_border(c1, bottom=("4", "E0D3C2"), top=None, left=None, right=None)
        p0 = c0.paragraphs[0]
        p0.paragraph_format.space_before = Pt(4)
        p0.paragraph_format.space_after = Pt(4)
        add_runs(p0, [(label, {"name": "Calibri", "size": 9.5, "bold": True, "color": BROWN})])
        p1 = c1.paragraphs[0]
        p1.paragraph_format.space_before = Pt(4)
        p1.paragraph_format.space_after = Pt(4)
        add_runs(p1, [(value, {"name": "Calibri", "size": 9.5, "color": BLACK})])
    doc.add_paragraph().paragraph_format.space_after = Pt(4)


def cover_fact_grid(doc, items: list[tuple[str, str]]):
    """Compact 2-column company facts for the cover page."""
    data = list(items)
    if len(data) % 2:
        data.append(("", ""))
    rows = len(data) // 2
    table = doc.add_table(rows=rows, cols=2)
    clear_table_borders(table)
    table.autofit = True
    for r in range(rows):
        for c in range(2):
            label, value = data[r * 2 + c]
            cell = table.rows[r].cells[c]
            shade_cell(cell, "F6F1E8")
            set_cell_border(
                cell,
                top=None,
                bottom=("6", "E0D3C2"),
                left=("16", "2D5A27"),
                right=("6", "FFFFFF"),
            )
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(0)
            if label:
                add_runs(p, [(label.upper(), {"name": "Calibri", "size": 7.5, "bold": True, "color": GOLD})])
                p2 = cell.add_paragraph()
                p2.paragraph_format.space_before = Pt(0)
                p2.paragraph_format.space_after = Pt(3)
                add_runs(p2, [(value, {"name": "Calibri", "size": 9, "bold": True, "color": BROWN})])
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(2)


def cover_accent_bar(doc):
    """Thin dual-tone brand bar across the cover."""
    table = doc.add_table(rows=1, cols=2)
    clear_table_borders(table)
    table.autofit = True
    left, right = table.rows[0].cells
    shade_cell(left, "4B2C20")
    shade_cell(right, "2D5A27")
    for cell in (left, right):
        p = cell.paragraphs[0]
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(2)
        p.add_run(" ")
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(0)
    spacer.paragraph_format.space_after = Pt(4)


def cover_contact_strip(doc):
    """Bottom contact strip for the cover page."""
    table = doc.add_table(rows=1, cols=1)
    clear_table_borders(table)
    cell = table.rows[0].cells[0]
    shade_cell(cell, "4B2C20")
    set_cell_border(cell, top=None, bottom=None, left=None, right=None)

    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(1)
    add_runs(
        p,
        [
            ("Tel: ", {"name": "Calibri", "size": 8.5, "bold": True, "color": GOLD}),
            (
                "+251953432042  ·  +251931461313",
                {"name": "Calibri", "size": 8.5, "color": WHITE},
            ),
        ],
    )

    p2 = cell.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.space_before = Pt(0)
    p2.paragraph_format.space_after = Pt(6)
    add_runs(p2, [("Email: ", {"name": "Calibri", "size": 8.5, "bold": True, "color": GOLD})])
    add_hyperlink(
        p2,
        "info@efnanbusinessplc.com",
        "mailto:info@efnanbusinessplc.com",
        size=8.5,
        color=RGBColor(0xE4, 0xF0, 0xEA),
    )
    add_runs(p2, [("    Web: ", {"name": "Calibri", "size": 8.5, "bold": True, "color": GOLD})])
    add_hyperlink(
        p2,
        "www.efnanbusinessplc.com",
        "http://www.efnanbusinessplc.com",
        size=8.5,
        color=RGBColor(0xE4, 0xF0, 0xEA),
    )


def two_col_values(doc, items: list[tuple[str, str]]):
    """Compact 2-column value cards."""
    # pad to even
    data = list(items)
    if len(data) % 2:
        data.append(("", ""))
    rows = len(data) // 2
    table = doc.add_table(rows=rows, cols=2)
    clear_table_borders(table)
    for r in range(rows):
        for c in range(2):
            title, desc = data[r * 2 + c]
            cell = table.rows[r].cells[c]
            set_cell_border(
                cell,
                top=("4", "E0D3C2"),
                bottom=("4", "E0D3C2"),
                left=("12", "B8963E"),
                right=("4", "E0D3C2"),
            )
            shade_cell(cell, "FFFCF7")
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(5)
            p.paragraph_format.space_after = Pt(1)
            if title:
                add_runs(p, [(title, {"name": "Calibri", "size": 10, "bold": True, "color": GREEN})])
                p2 = cell.add_paragraph()
                p2.paragraph_format.space_before = Pt(0)
                p2.paragraph_format.space_after = Pt(5)
                add_runs(p2, [(desc, {"name": "Calibri", "size": 9.5, "color": BLACK})])
    add_para(doc, "", space_after=4)


def page_break(doc):
    doc.add_page_break()


def build():
    doc = Document()

    # --- Cover section (clean first page; body pages use branded header) ---
    cover = doc.sections[0]
    set_narrow_margins(cover, top=1.2, bottom=1.2, left=1.7, right=1.7)
    cover.different_first_page_header_footer = True
    cover.first_page_header.is_linked_to_previous = False
    cover.first_page_footer.is_linked_to_previous = False
    _clear_header_footer_body(cover.first_page_header)
    _clear_header_footer_body(cover.first_page_footer)

    setup_header_footer(cover, include_header=True)

    # COVER CONTENT — complete company identity on page 1 only
    cover_accent_bar(doc)

    logo = pick_image("efnan-logo.png", "logo-rectangular.png")
    if logo:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(6)
        p.paragraph_format.space_after = Pt(2)
        p.add_run().add_picture(str(logo), width=Cm(8.2))

    add_para(
        doc,
        "COMPANY PROFILE",
        size=13,
        bold=True,
        color=GOLD,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=4,
        space_after=1,
    )
    add_para(
        doc,
        "Ethiopian Coffee Exporter & International Business Partner",
        size=12,
        bold=True,
        color=BROWN,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=0,
        space_after=2,
    )
    add_horizontal_rule(doc, "2D5A27", "12")
    add_para(
        doc,
        "Building a Sustainable Future Together",
        size=11,
        italic=True,
        color=GREEN,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=1,
        space_after=6,
    )

    hero = pick_image(
        "farm-harvest.jpg",
        "eth-berry-sort.jpg",
        "eth-sorting.jpg",
        "eth-beans.jpg",
    )
    if hero:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(2)
        # Fixed height keeps the cover on a single page
        p.add_run().add_picture(str(hero), height=Cm(5.4))

    add_para(
        doc,
        "Company Snapshot",
        size=10,
        bold=True,
        color=GREEN,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=6,
        space_after=4,
    )

    cover_fact_grid(
        doc,
        [
            ("Established", "2012 G.C."),
            ("Founder & CEO", "Mr. Ahmed Jemal Ahmed"),
            ("Head Offices", "Dire Dawa & Addis Ababa, Ethiopia"),
            ("Business Focus", "Coffee sourcing, trading and export"),
            ("Key Origins", "Harar, Guji, Nakamte, Sidama, Yirgacheffe, Arsi, Jimma"),
            ("Target Markets", "Saudi Arabia, Europe, USA, China, Canada & beyond"),
        ],
    )

    add_para(
        doc,
        "Ethiopia — The Birthplace of Coffee",
        size=9.5,
        italic=True,
        color=MUTED,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=2,
        space_after=6,
    )

    cover_contact_strip(doc)

    # ================= BODY =================
    page_break(doc)

    # 1. Background
    section_heading(doc, "01", "Company Background")
    body(
        doc,
        "Efnan Business PLC is an Ethiopian family-owned company established in 2012 G.C., with head offices in Dire Dawa and Addis Ababa. The company was founded by Mr. Ahmed Jemal Ahmed, an Ethiopian entrepreneur with strong family roots in the Hararge region of eastern Ethiopia.",
    )
    body(
        doc,
        "The company was established with a vision of developing sustainable business operations, creating commercial opportunities, and contributing to economic development through trade and investment. Efnan Coffee is one of its important business operations and strategic products.",
    )
    body(
        doc,
        "The founder’s family coffee-growing background has shaped the company’s understanding of production, traditional farming practices, coffee quality, and the Ethiopian coffee trade. Combined with professional business experience, this heritage has supported relationships with producers, suppliers, and other stakeholders across the industry.",
    )
    body(
        doc,
        "Over more than 13 years, Efnan Coffee has built experience in sourcing and exporting high-quality Ethiopian coffee to international customers, particularly in Saudi Arabia and Europe. Building on this foundation, the company continues to expand its international presence — including in China and other markets — by developing relationships with importers, trading companies, wholesalers, distributors, and coffee roasters.",
    )
    body(
        doc,
        "Our business philosophy is based on quality, reliability, trust, institutional accountability, and long-term partnerships.",
    )

    # 2. Heritage
    section_heading(doc, "02", "Coffee Heritage & Specialization")
    body(
        doc,
        "Ethiopia is internationally recognized as the birthplace of coffee and is home to distinctive varieties and growing environments. Diverse geography, climate, altitude, soil, and traditional practices contribute to the unique character of Ethiopian coffee.",
    )
    body(
        doc,
        "Among Ethiopia’s producing regions, Hararge holds a particularly important place. Harar coffee is appreciated for its distinctive character, traditional processing methods, and unique flavour profiles, with a long-standing reputation among international traders and consumers.",
    )
    body(
        doc,
        "With the founder’s family background in Hararge and connection to the region’s coffee-growing communities, Efnan Business PLC has a particular interest in Harar coffee — an important part of the company’s identity and an opportunity to promote eastern Ethiopia’s coffee heritage in international markets.",
    )
    body(
        doc,
        "In addition to Harar, we source and supply coffee from other major Ethiopian origins according to buyers’ quality specifications, quantities, and requirements. Our objective is to connect Ethiopian producers with international markets through authentic supply and sustainable commercial relationships.",
    )

    img_a = pick_image("eth-sorting.jpg", "eth-berry-sort.jpg", "farm-harvest.jpg")
    img_b = pick_image("eth-beans.jpg", "eth-beans2.jpg", "beans-texture.jpg", "coffee-cherries.jpg")
    if img_a and img_b:
        add_picture_pair(
            doc,
            img_a,
            img_b,
            caption="From origin communities to carefully selected Ethiopian coffee — quality begins at source",
            height_cm=5.0,
        )
    elif img_a:
        add_picture_full(doc, img_a, width_cm=14.5, caption="Coffee selection and care at origin")

    # 3. Products
    section_heading(doc, "03", "Coffee Products & Sourcing")
    body(
        doc,
        "Efnan Coffee focuses on sourcing and exporting high-quality Ethiopian coffee for international markets. Our portfolio includes:",
        space_after=6,
    )

    origins = [
        ("Harar Coffee", "Flagship interest, reflecting our founder’s family heritage and connection to eastern Ethiopia."),
        ("Sidama Coffee", "Distinctive regional characteristics and quality profiles for discerning buyers."),
        ("Yirgacheffe Coffee", "Supplied to grade, processing method, and quality requirements."),
        ("Guji Coffee", "An important Ethiopian origin sourced to buyer specifications."),
        ("Jimma & Limu", "Sourcing opportunities from western and southwestern producing areas."),
        ("Other Origins", "Additional Ethiopian varieties and grades according to market demand."),
    ]
    two_col_values(doc, origins)

    subheading(doc, "Sourcing Considerations")
    for item in [
        "Coffee origin and geographical identification",
        "Grade and quality specifications",
        "Washed and natural processing methods, as applicable",
        "Cup quality and buyer requirements",
        "Organic certification, where applicable and properly documented",
        "Packaging, shipment requirements, contracted quantities, and delivery schedules",
    ]:
        bullet(doc, item)
    body(
        doc,
        "We are committed to understanding each buyer’s requirements and arranging coffee supply accordingly.",
        space_after=6,
    )

    # 4. Capacity
    page_break(doc)
    section_heading(doc, "04", "Experience, Resources & Export Capacity")
    body(
        doc,
        "Efnan Business PLC has more than 13 years of experience in coffee export and international business relationships. Serving customers in Saudi Arabia and Europe has provided practical knowledge of international coffee markets, buyer expectations, sourcing arrangements, export documentation, logistics, and contractual obligations.",
    )
    body(doc, "Institutional resources supporting our export business include:", space_after=4)
    for item in [
        "Financial capacity to support coffee procurement, preparation, and export operations",
        "Experienced personnel in coffee sourcing, business management, warehouse operations, and export activities",
        "Warehouse facilities for coffee storage, handling, and export preparation",
        "Business relationships with producers, suppliers, and other industry stakeholders",
        "Practical experience coordinating procurement, preparation, documentation, shipment, and customer communication",
        "Institutional management committed to fulfilling contracts and maintaining professional relationships",
    ]:
        bullet(doc, item)
    body(
        doc,
        "These resources enable us to organize substantial coffee quantities according to buyers’ requirements and agreed delivery schedules. International buyers need more than a supplier — they need a reliable partner capable of fulfilling orders, maintaining agreed quality, communicating effectively, and delivering within contractual deadlines. Efnan Business PLC is committed to meeting these expectations.",
    )

    img_w = pick_image("eth-bags.jpg", "eth-unloading.jpg", "doniya-sack.jpg")
    img_m = pick_image("eth-machine.jpg", "eth-unloading.jpg", "containers.jpg")
    if img_w and img_m and img_w != img_m:
        add_picture_pair(
            doc,
            img_w,
            img_m,
            caption="Warehouse handling and processing capacity supporting export fulfilment",
            height_cm=5.0,
        )
    elif img_w:
        add_picture_full(doc, img_w, width_cm=14.0, caption="Coffee storage and export preparation")

    # 5. Quality
    section_heading(doc, "05", "Quality Assurance")
    body(
        doc,
        "Quality is a fundamental principle guiding Efnan Coffee’s operations. The international reputation of Ethiopian coffee depends on maintaining standards throughout the supply chain — from production and sourcing to handling, storage, preparation, and shipment.",
    )
    body(doc, "Our quality-oriented approach includes:", space_after=4)
    for item in [
        "Careful selection of coffee suppliers and producers",
        "Attention to origin, grade, and processing methods",
        "Compliance with agreed buyer specifications",
        "Proper handling, storage, and preparation",
        "Coordination of quality inspection and sampling",
        "Appropriate export documentation",
        "Regular communication with buyers",
        "Attention to shipment schedules and contractual commitments",
    ]:
        bullet(doc, item)
    body(
        doc,
        "For buyers requiring certified organic coffee, we work with appropriately certified suppliers and ensure that relevant certification and documentation requirements are met. Customer satisfaction remains central to our business philosophy.",
    )
    q_img = pick_image("eth-sifting.jpg", "eth-sorting.jpg")
    if q_img:
        add_picture_full(
            doc,
            q_img,
            width_cm=15.0,
            caption="Hand sorting and grading — quality control across the coffee preparation chain",
        )

    # 6. Markets
    section_heading(doc, "06", "International Markets & Partnerships")
    body(
        doc,
        "Efnan Business PLC is committed to expanding its international coffee business and establishing sustainable commercial relationships. Building on export experience to Saudi Arabia and Europe, we are strengthening existing markets and developing new opportunities in China and other Asian countries.",
    )
    body(
        doc,
        "Our market development strategy focuses on long-term relationships with coffee importers, trading companies, wholesalers, distributors, coffee roasters, and other commercial partners.",
    )

    subheading(doc, "China — A Strategic Market for Expansion")
    body(
        doc,
        "China has been identified as an important strategic market for our future international coffee business. We recognize the opportunities presented by China’s expanding coffee industry and growing interest in international origins, specialty coffee, roasting, and distribution.",
    )
    body(
        doc,
        "We are particularly interested in introducing Ethiopian Harar coffee and other high-quality Ethiopian origins to Chinese importers, roasters, distributors, and consumers — and in establishing reliable, long-term partnerships with experienced Chinese coffee companies.",
    )

    subheading(doc, "Partnership Modalities")
    for item in [
        "Long-term coffee supply agreements for agreed quantities and quality specifications",
        "Annual and seasonal procurement and shipment arrangements",
        "Regular green coffee bean exports to importers, wholesalers, and roasting companies",
        "Strategic commercial partnerships with trading companies and distributors",
        "Private-label and product-development cooperation",
        "Other mutually agreed arrangements supporting sustainable Ethiopia–China coffee trade",
    ]:
        bullet(doc, item)

    subheading(doc, "What We Offer International Partners")
    for item in [
        "Access to high-quality Ethiopian coffee, with special interest and sourcing experience in Harar",
        "Coffee from other major Ethiopian producing regions",
        "Capacity to organize substantial quantities according to buyer requirements",
        "Warehouse and financial resources supporting export operations",
        "Commitment to agreed quality, delivery schedules, and long-term contractual relationships",
        "Professional communication and business coordination",
    ]:
        bullet(doc, item)
    body(
        doc,
        "We are ready to discuss origins, grades, processing methods, quality specifications, quantities, packaging, pricing, payment arrangements, and shipment schedules with interested partners.",
    )
    logistics = pick_image("containers.jpg", "doniya-sack.jpg")
    if logistics:
        add_picture_full(
            doc,
            logistics,
            width_cm=15.5,
            caption="International logistics — connecting Ethiopian coffee with global buyers",
        )

    # 7. Why choose
    page_break(doc)
    section_heading(doc, "07", "Why Partner with Efnan Coffee")
    body(
        doc,
        "Successful international coffee trade is built on trust, quality, reliability, and mutual benefit. We offer our buyers the following commitments:",
        space_after=6,
    )
    reasons = [
        ("High-Quality Ethiopian Coffee", "Carefully selected coffee from Harar and other major Ethiopian origins."),
        ("Reliable, Timely Delivery", "Attention to procurement planning, export preparation, logistics, and schedules."),
        ("Supply Capacity", "Financial, human resource, warehouse, and operational capacity for agreed volumes."),
        ("Sustainable Partnerships", "Long-term commercial relationships based on mutual trust and shared interests."),
        ("Trust & Accountability", "Serious commitment to contractual obligations and business agreements."),
        ("Clear Communication", "Regular, professional, and transparent communication throughout the relationship."),
        ("Customer Focus", "Understanding and responding to individual buyer requirements."),
        ("Professional Conduct", "Ethical practices, responsible management, and respect for international relationships."),
    ]
    two_col_values(doc, reasons)

    # 8. CSR
    section_heading(doc, "08", "Responsibility to Coffee Communities")
    body(
        doc,
        "We believe a successful business should contribute to the social and economic development of the communities in which it operates. As a company with strong family roots in the Hararge coffee-growing community, we recognize the contribution of smallholder farmers and their families to Ethiopia’s coffee industry.",
    )
    body(doc, "Through our corporate social responsibility initiatives, we seek to support coffee-producing communities through:", space_after=4)
    for item in [
        "Supporting children’s education in coffee-producing and farming families",
        "Encouraging improved productivity and farm management practices",
        "Promoting better harvesting, handling, and post-harvest practices for higher quality",
        "Strengthening producer–market relationships to support sustainable livelihoods",
    ]:
        bullet(doc, item)
    body(
        doc,
        "Our ambition is to grow our business while making a positive contribution to the communities that produce the coffee we introduce to international markets.",
    )

    img_csr = pick_image("farm-harvest.jpg", "eth-berry-sort.jpg", "farm-work.jpg")
    if img_csr:
        add_picture_full(
            doc,
            img_csr,
            width_cm=15.5,
            caption="Standing with coffee-producing communities — Building a Sustainable Future Together",
        )

    # 9. Vision / Mission / Values
    section_heading(doc, "09", "Vision, Mission & Values")
    subheading(doc, "Vision")
    body(
        doc,
        "To become a trusted and recognized Ethiopian coffee exporter in international markets, distinguished by quality, reliability, customer satisfaction, and sustainable partnerships with coffee producers and international buyers.",
    )
    subheading(doc, "Mission")
    body(
        doc,
        "To source and supply high-quality Ethiopian coffee to international customers by combining our coffee heritage, professional business experience, operational capacity, and commitment to customer satisfaction — creating sustainable commercial relationships that benefit customers, producers, and the wider Ethiopian coffee industry.",
    )
    subheading(doc, "Core Values")
    values = [
        ("Integrity", "Conducting business honestly, transparently, and responsibly."),
        ("Quality", "High standards in coffee sourcing, preparation, and delivery."),
        ("Reliability", "Honouring commitments and meeting contractual obligations."),
        ("Customer Focus", "Understanding and responding to buyer needs."),
        ("Trust", "Building long-term relationships based on mutual confidence."),
        ("Social Responsibility", "Contributing to the welfare of coffee-producing communities."),
        ("Professionalism", "Responsible management and high standards of business conduct."),
    ]
    for title, desc in values:
        p = add_para(doc, "", space_before=1, space_after=2)
        add_runs(
            p,
            [
                (f"{title}: ", {"name": "Calibri", "size": 10.5, "bold": True, "color": GREEN}),
                (desc, {"name": "Calibri", "size": 10.5, "color": BLACK}),
            ],
        )

    # 10. Commitment + Contact
    page_break(doc)
    section_heading(doc, "10", "Our Commitment to Partners")
    body(
        doc,
        "Efnan Business PLC welcomes cooperation with international coffee importers, wholesalers, roasters, distributors, trading companies, and other businesses interested in sourcing Ethiopian coffee. We are particularly interested in long-term supply partnerships with buyers in China, Saudi Arabia, Europe, the Middle East, Asia, and other international markets.",
    )
    body(
        doc,
        "Successful international relationships require consistency, trust, transparency, professional communication, and respect for contractual agreements. Our commitment is to build relationships that extend beyond individual transactions into sustainable commercial partnerships.",
    )
    body(
        doc,
        "We welcome potential partners to discuss requirements, request coffee samples, explore supply opportunities, and consider long-term cooperation with Efnan Business PLC.",
    )

    closing_img = pick_image(
        "doniya-sack.jpg",
        "containers.jpg",
        "eth-bags.jpg",
        "finished-cup.jpg",
    )
    if closing_img:
        add_picture_full(
            doc,
            closing_img,
            width_cm=11.5,
            caption="Ready for international shipment — Ethiopian coffee prepared for global partners",
        )

    add_horizontal_rule(doc, "2D5A27", "14")
    add_para(
        doc,
        "Partner with Efnan Coffee and experience the richness of Ethiopian coffee, supported by a committed and experienced Ethiopian business partner.",
        size=11,
        italic=True,
        color=BROWN,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=8,
        space_after=10,
    )

    section_heading(doc, "11", "Contact Information")
    add_para(
        doc,
        "EFNAN BUSINESS PLC — EFNAN COFFEE",
        size=11,
        bold=True,
        color=BROWN,
        space_before=6,
        space_after=8,
    )

    contact_rows = [
        ("Chief Executive Officer", "Mr. Ahmed Jemal Ahmed"),
        ("Head Offices", "Dire Dawa and Addis Ababa, Ethiopia"),
        ("Telephone / WhatsApp", "+251953432042, +251931461313"),
        ("Email", "info@efnanbusinessplc.com"),
        ("Website", "www.efnanbusinessplc.com"),
    ]
    info_card_table(doc, contact_rows)

    add_horizontal_rule(doc, "B8963E", "10")
    add_para(
        doc,
        "Ethiopia — The Birthplace of Coffee",
        size=10,
        italic=True,
        color=MUTED,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=10,
        space_after=2,
    )
    add_para(
        doc,
        "Efnan Coffee — Bringing the Rich Heritage of Ethiopian Coffee to the World",
        size=10,
        color=GREEN,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=0,
        space_after=2,
    )
    add_para(
        doc,
        "Building a Sustainable Future Together",
        size=11,
        bold=True,
        color=BROWN,
        align=WD_ALIGN_PARAGRAPH.CENTER,
        space_before=4,
        space_after=6,
    )

    icon = pick_image("icon-512.png")
    if icon:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(8)
        p.add_run().add_picture(str(icon), width=Cm(2.2))

    doc.save(OUT)
    print(f"Saved: {OUT}")


if __name__ == "__main__":
    build()
