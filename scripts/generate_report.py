#!/usr/bin/env python3
"""
CEO Intelligence Platform — Deal Analysis Report Generator
Produces a polished, information-mapped PDF from analysis markdown output.
"""
import sys
import json
import re
import urllib.request
from pathlib import Path
from datetime import datetime

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.colors import HexColor, white, black
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics

# ── Fonts ───────────────────────────────────────────────────
FONT_DIR = Path("/tmp/fonts")
FONT_DIR.mkdir(exist_ok=True)

FONTS = {
    "Inter": "https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf",
    "Inter-Bold": "https://github.com/google/fonts/raw/main/ofl/inter/Inter-Italic%5Bopsz%2Cwght%5D.ttf",
}

def load_fonts():
    # Use Helvetica as reliable fallback
    pass

# ── Colors ──────────────────────────────────────────────────
NAVY = HexColor("#0f2b3c")
DARK_SLATE = HexColor("#1a3a4a")
TEAL = HexColor("#20808D")
LIGHT_BG = HexColor("#f8f9fa")
CARD_BG = HexColor("#ffffff")
BORDER = HexColor("#e2e5e9")
TEXT = HexColor("#1a1e23")
TEXT_MUTED = HexColor("#6b7280")
GREEN = HexColor("#16a34a")
YELLOW = HexColor("#d97706")
RED = HexColor("#dc2626")
GREEN_BG = HexColor("#f0fdf4")
YELLOW_BG = HexColor("#fffbeb")
RED_BG = HexColor("#fef2f2")
GREEN_BORDER = HexColor("#bbf7d0")
YELLOW_BORDER = HexColor("#fde68a")
RED_BORDER = HexColor("#fecaca")

# ── Styles ──────────────────────────────────────────────────
def build_styles():
    return {
        "title": ParagraphStyle(
            "Title", fontName="Helvetica-Bold", fontSize=20, leading=26,
            textColor=NAVY, spaceAfter=4,
        ),
        "subtitle": ParagraphStyle(
            "Subtitle", fontName="Helvetica", fontSize=11, leading=14,
            textColor=TEXT_MUTED, spaceAfter=16,
        ),
        "h1": ParagraphStyle(
            "H1", fontName="Helvetica-Bold", fontSize=14, leading=18,
            textColor=NAVY, spaceBefore=18, spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "H2", fontName="Helvetica-Bold", fontSize=12, leading=16,
            textColor=DARK_SLATE, spaceBefore=14, spaceAfter=6,
        ),
        "h3": ParagraphStyle(
            "H3", fontName="Helvetica-Bold", fontSize=10, leading=14,
            textColor=DARK_SLATE, spaceBefore=10, spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "Body", fontName="Helvetica", fontSize=9.5, leading=14,
            textColor=TEXT, spaceAfter=6,
        ),
        "body_bold": ParagraphStyle(
            "BodyBold", fontName="Helvetica-Bold", fontSize=9.5, leading=14,
            textColor=TEXT, spaceAfter=6,
        ),
        "bullet": ParagraphStyle(
            "Bullet", fontName="Helvetica", fontSize=9.5, leading=14,
            textColor=TEXT, spaceAfter=3, leftIndent=18, bulletIndent=8,
        ),
        "small": ParagraphStyle(
            "Small", fontName="Helvetica", fontSize=8, leading=11,
            textColor=TEXT_MUTED, spaceAfter=4,
        ),
        "green_rating": ParagraphStyle(
            "GreenRating", fontName="Helvetica-Bold", fontSize=9.5, leading=13,
            textColor=GREEN, spaceAfter=2,
        ),
        "yellow_rating": ParagraphStyle(
            "YellowRating", fontName="Helvetica-Bold", fontSize=9.5, leading=13,
            textColor=YELLOW, spaceAfter=2,
        ),
        "red_rating": ParagraphStyle(
            "RedRating", fontName="Helvetica-Bold", fontSize=9.5, leading=13,
            textColor=RED, spaceAfter=2,
        ),
        "footer": ParagraphStyle(
            "Footer", fontName="Helvetica", fontSize=7.5, leading=10,
            textColor=TEXT_MUTED,
        ),
    }


# ── Rating Detection ────────────────────────────────────────
def detect_rating(text):
    """Detect traffic light rating from text content."""
    t = text.lower()
    if any(w in t for w in ["🟢", "green", "favorable", "in-range", "in range", "standard", "competitive"]):
        return "green"
    if any(w in t for w in ["🔴", "red", "concern", "dangerous", "punitive", "well above", "aggressive"]):
        return "red"
    if any(w in t for w in ["🟡", "yellow", "watch", "amber", "expensive", "slightly", "elevated", "above"]):
        return "yellow"
    return None


def rating_indicator(rating):
    """Return a colored dot string for the rating."""
    if rating == "green": return "●"
    if rating == "yellow": return "●"
    if rating == "red": return "●"
    return ""


# ── Markdown → Flowables ────────────────────────────────────
def clean_bold(text):
    """Convert **bold** to <b>bold</b> for ReportLab."""
    text = re.sub(r'\*\*(.*?)\*\*', r'<b>\1</b>', text)
    # Clean emoji
    text = text.replace("🟢", "● ").replace("🟡", "● ").replace("🔴", "● ")
    text = text.replace("⚠️", "▲ ").replace("✓", "✓ ").replace("⚠", "▲ ")
    return text


def parse_markdown_table(lines):
    """Parse markdown table lines into data rows."""
    rows = []
    for line in lines:
        line = line.strip()
        if not line.startswith("|"):
            continue
        if re.match(r'^\|[\s\-:|]+\|$', line):
            continue  # separator
        cells = [c.strip() for c in line.split("|")[1:-1]]
        if cells:
            rows.append(cells)
    return rows


def markdown_to_flowables(md_text, styles):
    """Convert analysis markdown to ReportLab flowables."""
    flowables = []
    lines = md_text.split("\n")
    i = 0
    
    while i < len(lines):
        line = lines[i].strip()
        
        # Skip empty lines
        if not line:
            flowables.append(Spacer(1, 4))
            i += 1
            continue
        
        # Headers
        if line.startswith("# ") and not line.startswith("## "):
            flowables.append(Paragraph(clean_bold(line[2:]), styles["h1"]))
            i += 1
            continue
        
        if line.startswith("## "):
            text = clean_bold(line[3:])
            rating = detect_rating(text)
            if rating:
                color_map = {"green": GREEN, "yellow": YELLOW, "red": RED}
                dot_style = ParagraphStyle(
                    f"H2_{rating}", parent=styles["h2"],
                    textColor=color_map.get(rating, DARK_SLATE),
                )
                flowables.append(Paragraph(text, dot_style))
            else:
                flowables.append(Paragraph(text, styles["h2"]))
            i += 1
            continue
        
        if line.startswith("### "):
            text = clean_bold(line[4:])
            rating = detect_rating(text)
            if rating:
                color_map = {"green": GREEN, "yellow": YELLOW, "red": RED}
                dot_style = ParagraphStyle(
                    f"H3_{rating}", parent=styles["h3"],
                    textColor=color_map.get(rating, DARK_SLATE),
                )
                flowables.append(Paragraph(text, dot_style))
            else:
                flowables.append(Paragraph(text, styles["h3"]))
            i += 1
            continue
        
        # Horizontal rule
        if line.startswith("---"):
            flowables.append(Spacer(1, 6))
            flowables.append(HRFlowable(
                width="100%", thickness=0.5, color=BORDER,
                spaceAfter=6, spaceBefore=6
            ))
            i += 1
            continue
        
        # Tables
        if line.startswith("|"):
            table_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_lines.append(lines[i])
                i += 1
            
            rows = parse_markdown_table(table_lines)
            if rows and len(rows) >= 2:
                # Build table
                table_data = []
                for ri, row in enumerate(rows):
                    styled_row = []
                    for cell in row:
                        cell_clean = clean_bold(cell)
                        rating = detect_rating(cell)
                        if ri == 0:
                            styled_row.append(Paragraph(
                                cell_clean,
                                ParagraphStyle("TH", fontName="Helvetica-Bold", fontSize=8.5,
                                               leading=11, textColor=white)
                            ))
                        elif rating:
                            color_map = {"green": GREEN, "yellow": YELLOW, "red": RED}
                            styled_row.append(Paragraph(
                                cell_clean,
                                ParagraphStyle(f"TD_{rating}", fontName="Helvetica-Bold",
                                               fontSize=8.5, leading=11, textColor=color_map[rating])
                            ))
                        else:
                            styled_row.append(Paragraph(
                                cell_clean,
                                ParagraphStyle("TD", fontName="Helvetica", fontSize=8.5,
                                               leading=11, textColor=TEXT)
                            ))
                    table_data.append(styled_row)
                
                ncols = max(len(r) for r in table_data)
                col_width = (6.5 * inch) / ncols
                col_widths = [col_width] * ncols
                
                t = Table(table_data, colWidths=col_widths, repeatRows=1)
                style_cmds = [
                    ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                    ("TEXTCOLOR", (0, 0), (-1, 0), white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("ALIGN", (0, 0), (-1, -1), "LEFT"),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [CARD_BG, LIGHT_BG]),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ]
                t.setStyle(TableStyle(style_cmds))
                flowables.append(Spacer(1, 4))
                flowables.append(t)
                flowables.append(Spacer(1, 8))
            continue
        
        # Bullet points
        if line.startswith("- ") or line.startswith("* ") or line.startswith("• "):
            bullet_text = clean_bold(line[2:])
            rating = detect_rating(bullet_text)
            if rating:
                color_map = {"green": GREEN, "yellow": YELLOW, "red": RED}
                bstyle = ParagraphStyle(
                    f"Bullet_{rating}", parent=styles["bullet"],
                    textColor=color_map[rating],
                )
            else:
                bstyle = styles["bullet"]
            flowables.append(Paragraph(f"• {bullet_text}", bstyle))
            i += 1
            continue
        
        # Regular paragraph
        text = clean_bold(line)
        rating = detect_rating(text)
        if rating:
            color_map = {"green": GREEN, "yellow": YELLOW, "red": RED}
            pstyle = ParagraphStyle(
                f"Body_{rating}", parent=styles["body"],
                textColor=color_map[rating], fontName="Helvetica-Bold",
            )
        else:
            pstyle = styles["body"]
        flowables.append(Paragraph(text, pstyle))
        i += 1
    
    return flowables


# ── Header/Footer ───────────────────────────────────────────
def header_footer(canvas_obj, doc):
    canvas_obj.saveState()
    w, h = letter
    
    # Header bar
    canvas_obj.setFillColor(NAVY)
    canvas_obj.rect(0, h - 36, w, 36, fill=True, stroke=False)
    canvas_obj.setFillColor(white)
    canvas_obj.setFont("Helvetica-Bold", 9)
    canvas_obj.drawString(doc.leftMargin, h - 24, "CEO Intelligence Platform")
    canvas_obj.setFont("Helvetica", 8)
    canvas_obj.drawRightString(w - doc.rightMargin, h - 24, "CONFIDENTIAL")
    
    # Footer
    canvas_obj.setFillColor(TEXT_MUTED)
    canvas_obj.setFont("Helvetica", 7.5)
    canvas_obj.drawString(doc.leftMargin, 24, f"Independent Financial Partners — Generated {datetime.now().strftime('%B %d, %Y at %I:%M %p')}")
    canvas_obj.drawRightString(w - doc.rightMargin, 24, f"Page {doc.page}")
    
    # Footer line
    canvas_obj.setStrokeColor(BORDER)
    canvas_obj.line(doc.leftMargin, 36, w - doc.rightMargin, 36)
    
    canvas_obj.restoreState()


# ── Main ────────────────────────────────────────────────────
def generate_report(analysis_text, document_name="", mode="terms", output_path="/tmp/deal_report.pdf"):
    styles = build_styles()
    
    doc = SimpleDocTemplate(
        output_path,
        pagesize=letter,
        title=f"Deal Analysis Report — {document_name}" if document_name else "Deal Analysis Report",
        author="Perplexity Computer",
        topMargin=54,
        bottomMargin=48,
        leftMargin=54,
        rightMargin=54,
    )
    
    story = []
    
    # ── Cover section ──
    story.append(Spacer(1, 12))
    
    if mode == "terms":
        story.append(Paragraph("Deal Framework Analysis", styles["title"]))
    elif mode == "chatter":
        story.append(Paragraph("Social Chatter Analysis", styles["title"]))
    else:
        story.append(Paragraph("Document Analysis Report", styles["title"]))
    
    meta_parts = []
    if document_name:
        meta_parts.append(f"Document: {document_name}")
    meta_parts.append(f"Generated: {datetime.now().strftime('%B %d, %Y at %I:%M %p')}")
    meta_parts.append("Classification: CONFIDENTIAL")
    story.append(Paragraph(" &nbsp;|&nbsp; ".join(meta_parts), styles["subtitle"]))
    
    story.append(HRFlowable(width="100%", thickness=1.5, color=TEAL, spaceAfter=12, spaceBefore=4))
    
    # ── Rating legend ──
    if mode == "terms":
        legend_data = [[
            Paragraph('<b>Rating Key:</b>', ParagraphStyle("LK", fontName="Helvetica-Bold", fontSize=8, textColor=TEXT)),
            Paragraph('● GREEN — Favorable', ParagraphStyle("LG", fontName="Helvetica-Bold", fontSize=8, textColor=GREEN)),
            Paragraph('● YELLOW — Watch', ParagraphStyle("LY", fontName="Helvetica-Bold", fontSize=8, textColor=YELLOW)),
            Paragraph('● RED — Concern', ParagraphStyle("LR", fontName="Helvetica-Bold", fontSize=8, textColor=RED)),
        ]]
        legend = Table(legend_data, colWidths=[1.2*inch, 1.8*inch, 1.6*inch, 1.6*inch])
        legend.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), HexColor("#f0f4f8")),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ]))
        story.append(legend)
        story.append(Spacer(1, 12))
    
    # ── Analysis Content ──
    content_flowables = markdown_to_flowables(analysis_text, styles)
    story.extend(content_flowables)
    
    # ── Disclaimer ──
    story.append(Spacer(1, 24))
    story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER, spaceAfter=8))
    story.append(Paragraph(
        "This analysis is generated by AI and should be reviewed by qualified legal and financial professionals "
        "before making any business decisions. All benchmarks are indicative and based on general market data. "
        "Independent Financial Partners, Inc. — For internal use only.",
        styles["small"]
    ))
    
    # Build
    doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
    return output_path


if __name__ == "__main__":
    # Read from stdin: JSON with {analysis, documentName, mode}
    input_data = json.load(sys.stdin)
    analysis = input_data.get("analysis", "")
    doc_name = input_data.get("documentName", "")
    mode = input_data.get("mode", "terms")
    output = input_data.get("output", "/tmp/deal_report.pdf")
    
    result = generate_report(analysis, doc_name, mode, output)
    print(json.dumps({"path": result}))
