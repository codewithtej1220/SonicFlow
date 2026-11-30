"""
PDF report generator for completed SonicFlow sessions.

Produces a single-page (or multi-page for long feedback lists) report with:
  - Branded header with session metadata
  - Score gauges drawn as SVG-style arcs using ReportLab canvas primitives
  - Speech metrics bar chart (filler words, WPM)
  - Strengths / weaknesses / recommendations sections
  - Feedback timeline (all events, chronologically)
  - Footer with page numbers

All dimensions are in points (72 pt = 1 inch). Letter/A4 compatible.
"""
import io
import re
from xml.sax.saxutils import escape as xml_escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Flowable,
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

# SonicFlow's dark theme, from the frontend palette.
INK = colors.HexColor("#0f0d14")
INK_RAISED = colors.HexColor("#1a1722")
NAVY = colors.HexColor("#181d36")
SIGNAL = colors.HexColor("#c7b8ff")
PULSE = colors.HexColor("#aebfff")
PINK = colors.HexColor("#ffb8e1")
LILAC = colors.HexColor("#b7a4ff")
SKY = colors.HexColor("#7fd6f5")
PAPER = colors.HexColor("#f3eff8")
SLATE = colors.HexColor("#c4bad1")
LINE = colors.HexColor("#383244")

PAGE_W, PAGE_H = A4


def escape(text: str) -> str:
    """Escape for Paragraph. The PDF fonts have no Devanagari, which would print as black boxes."""
    return xml_escape(re.sub(r"[\u0900-\u097f]+(?:\s+[\u0900-\u097f]+)*", "[Hindi]", text))


# ---------------------------------------------------------------------------
# Custom flowable: arc-based score gauge
# ---------------------------------------------------------------------------

class ScoreGauge(Flowable):
    """Draws a ¾-circle arc gauge with a numeric score and label."""

    def __init__(self, score: float, label: str, size: float = 60):
        super().__init__()
        self.score = score
        self.label = label
        self.size = size
        self.width = size
        self.height = size + 14

    def _score_color(self) -> colors.HexColor:
        if self.score >= 70:
            return PULSE
        if self.score >= 45:
            return SIGNAL
        return PINK

    def draw(self):
        c = self.canv
        cx, cy = self.size / 2, self.size / 2 + 8
        r = self.size / 2 - 6
        stroke = 5 if self.size < 70 else 8

        # Track arc (dark)
        c.setStrokeColor(LINE)
        c.setLineWidth(stroke)
        c.arc(cx - r, cy - r, cx + r, cy + r, startAng=225, extent=-270)

        # Fill arc (coloured) — skip if score is 0 to avoid bezierArc ZeroDivisionError
        fill_angle = (self.score / 100) * 270
        if fill_angle > 0.5:   # ReportLab throws on extent values near zero
            c.setStrokeColor(self._score_color())
            c.arc(cx - r, cy - r, cx + r, cy + r, startAng=225, extent=-fill_angle)

        # Score number
        c.setFillColor(PAPER)
        font_size = 14 if self.size < 70 else 20
        c.setFont("Helvetica-Bold", font_size)
        text = str(int(round(self.score)))
        tw = c.stringWidth(text, "Helvetica-Bold", font_size)
        c.drawString(cx - tw / 2, cy - font_size / 3, text)

        # Label
        c.setFillColor(SLATE)
        c.setFont("Helvetica", 7)
        lw = c.stringWidth(self.label.upper(), "Helvetica", 7)
        c.drawString(cx - lw / 2, 2, self.label.upper())


# ---------------------------------------------------------------------------
# Custom flowable: horizontal bar with benchmark marker
# ---------------------------------------------------------------------------

class StatBar(Flowable):
    def __init__(self, label: str, value: float, max_value: float,
                 benchmark: float, unit: str = "", width: float = 200):
        super().__init__()
        self.label = label
        self.value = value
        self.max_value = max_value
        self.benchmark = benchmark
        self.unit = unit
        self.width = width
        self.height = 32

    def _bar_color(self) -> colors.HexColor:
        if self.label.lower().startswith("filler"):
            return PULSE if self.value <= self.benchmark else (
                SIGNAL if self.value <= self.benchmark * 2 else PINK
            )
        # Highlight speaking pace within the target range.
        if 110 <= self.value <= 170:
            return PULSE
        return SIGNAL if 80 <= self.value <= 200 else PINK

    def draw(self):
        c = self.canv
        bar_w = self.width
        bar_h = 6
        bar_x, bar_y = 0, 5

        # Label + value
        c.setFillColor(SLATE)
        c.setFont("Helvetica", 8)
        c.drawString(0, 20, self.label)
        c.setFillColor(PAPER)
        c.setFont("Helvetica-Bold", 10)
        val_str = f"{int(self.value)}{self.unit}"
        c.drawRightString(self.width, 20, val_str)

        # Track
        c.setFillColor(LINE)
        c.roundRect(bar_x, bar_y, bar_w, bar_h, 3, fill=1, stroke=0)

        # Fill
        fill_w = min(self.value / self.max_value, 1.0) * bar_w
        if fill_w > 0:
            c.setFillColor(self._bar_color())
            c.roundRect(bar_x, bar_y, fill_w, bar_h, min(3, fill_w / 2), fill=1, stroke=0)

        # Benchmark tick
        tick_x = bar_x + (self.benchmark / self.max_value) * bar_w
        c.setStrokeColor(PAPER)
        c.setLineWidth(1)
        c.line(tick_x, bar_y - 3, tick_x, bar_y + bar_h + 3)


# ---------------------------------------------------------------------------
# Main PDF builder
# ---------------------------------------------------------------------------

def build_pdf(
    session_id: str,
    scenario_name: str,
    started_at: str,
    duration_seconds: int | None,
    scores: dict,          # {clarity, confidence, engagement, overall, filler_count, wpm}
    report_text: dict,     # {summary, strengths, weaknesses, recommendations}
    feedback_events: list[dict],  # [{category, severity, message, timestamp_offset}]
    insights: dict | None = None,  # SessionInsight.data — rubric, rewrites, delivery metrics
) -> bytes:
    """
    Generate a complete PDF report and return it as raw bytes.

    Args:
        session_id: UUID string (shown in header for reference)
        scenario_name: Display name of the scenario
        started_at: ISO timestamp string
        duration_seconds: Session duration
        scores: Dict of numeric scores
        report_text: Dict of text summaries
        feedback_events: List of feedback event dicts

    Returns:
        Raw PDF bytes, ready to stream as a response or write to disk.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=17.5 * mm,
        rightMargin=17.5 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"SonicFlow Session Report - {session_id[:8]}",
        author="SonicFlow",
    )

    styles = _build_styles()
    story = []

    # --- Header ---
    story.append(_header_table(session_id, scenario_name, started_at, duration_seconds))
    story.append(Spacer(1, 7 * mm))

    # --- Summary ---
    story.append(Paragraph("Session Summary", styles["section_head"]))
    story.append(Spacer(1, 2 * mm))
    story.append(Paragraph(escape(report_text.get("summary") or "—"), styles["body"]))
    story.append(Spacer(1, 5 * mm))

    # --- Score gauges ---
    story.append(Paragraph("Communication Scores", styles["section_head"]))
    story.append(Spacer(1, 3 * mm))
    gauge_table = _gauge_row(scores)
    story.append(gauge_table)
    story.append(Spacer(1, 5 * mm))

    # --- Speech metrics ---
    story.append(Paragraph("Speech Metrics", styles["section_head"]))
    story.append(Spacer(1, 3 * mm))
    story.append(_stat_bars(scores))
    story.append(Spacer(1, 6 * mm))

    if insights:
        story.extend(_insight_sections(insights, styles))

    # --- Strengths / weaknesses / recommendations ---
    for heading, key, color in [
        ("Strengths", "strengths", PULSE),
        ("Areas to Improve", "weaknesses", PINK),
        ("Recommendations", "recommendations", SIGNAL),
    ]:
        text = report_text.get(key, "—")
        if text and text != "—":
            story.append(_section_block(heading, text, color, styles))
            story.append(Spacer(1, 3 * mm))

    # --- Feedback timeline ---
    if feedback_events:
        story.append(HRFlowable(width="100%", thickness=0.5, color=LINE))
        story.append(Spacer(1, 4 * mm))
        story.append(Paragraph("Feedback Timeline", styles["section_head"]))
        story.append(Spacer(1, 2 * mm))
        story.extend(_feedback_table(feedback_events, styles))

    doc.build(story, onFirstPage=_draw_background, onLaterPages=_draw_background)
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Helper builders
# ---------------------------------------------------------------------------

def _build_styles() -> dict:
    return {
        "section_head": ParagraphStyle(
            "section_head",
            fontName="Helvetica-Bold",
            fontSize=13,
            leading=16,
            keepWithNext=True,
            textColor=PAPER,
            spaceAfter=2,
        ),
        "body": ParagraphStyle(
            "body",
            fontName="Helvetica",
            fontSize=9,
            textColor=SLATE,
            leading=14,
        ),
        "label": ParagraphStyle(
            "label",
            fontName="Helvetica-Bold",
            fontSize=8,
            textColor=SLATE,
        ),
        "feedback_cat": ParagraphStyle(
            "feedback_cat",
            fontName="Helvetica-Bold",
            fontSize=7,
            textColor=SLATE,
        ),
        "feedback_msg": ParagraphStyle(
            "feedback_msg",
            fontName="Helvetica",
            fontSize=8,
            textColor=PAPER,
            leading=12,
        ),
    }


def _draw_background(c: canvas.Canvas, doc) -> None:
    """Paint the page background dark and add a page number footer."""
    c.saveState()
    c.setFillColor(INK)
    c.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)

    accent = c.beginPath()
    accent.rect(0, PAGE_H - 3, PAGE_W, 3)
    c.saveState()
    c.clipPath(accent, stroke=0)
    c.linearGradient(0, 0, PAGE_W, 0, [PINK, LILAC, SKY])
    c.restoreState()

    c.setStrokeColor(LINE)
    c.setLineWidth(0.5)
    c.line(20 * mm, 15 * mm, PAGE_W - 20 * mm, 15 * mm)
    c.setFillColor(SLATE)
    c.setFont("Helvetica", 7)
    c.drawString(20 * mm, 10 * mm, "SonicFlow")
    c.drawRightString(PAGE_W - 20 * mm, 10 * mm, f"Page {doc.page}")
    c.restoreState()


def _header_table(session_id, scenario_name, started_at, duration_seconds):
    dur_str = "—"
    if duration_seconds is not None:
        m, s = divmod(duration_seconds, 60)
        dur_str = f"{m}m {s}s"

    brand_style = ParagraphStyle("brand", fontName="Helvetica-Bold",
                                 fontSize=25, leading=29, textColor=PAPER)
    title_style = ParagraphStyle("title", fontName="Helvetica-Bold",
                                  fontSize=10, leading=15, textColor=SLATE)
    sub_style = ParagraphStyle("sub", fontName="Helvetica", alignment=TA_RIGHT,
                                fontSize=8, textColor=SLATE, leading=13)
    data = [
        [
            [
                Paragraph(f'Sonic<font color="{SIGNAL.hexval()}"><i>Flow</i></font>', brand_style),
                Spacer(1, 4),
                Paragraph(f"Session Report / {escape(scenario_name)}", title_style),
            ],
            Paragraph(
                f"ID: {session_id[:8]}…<br/>"
                f"Date: {started_at[:10]}<br/>"
                f"Duration: {dur_str}",
                sub_style,
            ),
        ]
    ]
    t = Table(data, colWidths=[117 * mm, 53 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), NAVY),
        ("BOX", (0, 0), (-1, -1), 0.5, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 12),
        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
        ("TOPPADDING", (0, 0), (-1, -1), 12),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    return t


def _gauge_row(scores: dict):
    gauges = [
        ScoreGauge(scores.get("overall", 0), "Overall", size=80),
        ScoreGauge(scores.get("clarity", 0), "Clarity", size=55),
        ScoreGauge(scores.get("confidence", 0), "Confidence", size=55),
        ScoreGauge(scores.get("engagement", 0), "Engagement", size=55),
    ]
    widths = [45 * mm, 31 * mm, 31 * mm, 31 * mm]
    for key, label in (("body_language", "Body"), ("content", "Content")):
        if scores.get(key) is not None:
            gauges.append(ScoreGauge(scores[key], label, size=55))
            widths.append(31 * mm)
    scale = min(1.0, (170 * mm) / sum(widths))
    data = [gauges]
    t = Table(data, colWidths=[w * scale for w in widths])
    t.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    return t


def _stat_bars(scores: dict):
    bars = [
        StatBar("Filler words", scores.get("filler_count", 0), 20, 3, "", width=160 * mm),
        StatBar("Words/min", scores.get("wpm", 0), 280, 140, " wpm", width=160 * mm),
    ]
    data = [[b] for b in bars]
    t = Table(data, colWidths=[160 * mm])
    t.setStyle(TableStyle([("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return t


def _section_block(heading: str, text: str, color: colors.HexColor, styles: dict):
    data = [
        [Paragraph(heading, ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=9, textColor=color))],
        [Paragraph(escape(text), styles["body"])],
    ]
    t = Table(data, colWidths=[170 * mm])
    t.setStyle(TableStyle([
        ("NOSPLIT", (0, 0), (-1, -1)),
        ("BACKGROUND", (0, 0), (-1, 0), INK_RAISED),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, 0), 6),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
        ("TOPPADDING", (0, 1), (-1, 1), 5),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 5),
        ("LINEAFTER", (0, 0), (0, -1), 2, color),
    ]))
    return t


def _feedback_table(events: list[dict], styles: dict) -> list:
    severity_colors = {"warning": PINK, "positive": PULSE}
    CAT_LABELS = {
        "filler_words": "Fillers", "speaking_pace": "Pace",
        "clarity": "Clarity", "eye_contact": "Eye contact",
        "knowledge_gap": "Knowledge gap", "general": "General",
        "voice": "Voice", "body_language": "Body language", "head_movement": "Head movement",
        "gestures": "Gestures", "posture": "Posture",
    }

    if not events:
        return [Paragraph("No feedback events recorded.", styles["body"])]

    rows = [[Paragraph(label, styles["label"]) for label in ("Time", "Category", "Feedback")]]
    for ev in events[:40]:
        m, s = divmod(int(ev.get("timestamp_offset_seconds", 0)), 60)
        ts = f"{m:02d}:{s:02d}"
        cat = CAT_LABELS.get(ev.get("category", "general"), ev.get("category", ""))
        severity_color = severity_colors.get(ev.get("severity"), SLATE)
        row_data = [
            Paragraph(f'<font color="{severity_color.hexval()}">{ts}</font>', styles["body"]),
            Paragraph(f'<b>{cat}</b>', styles["feedback_cat"]),
            Paragraph(escape(ev.get("message", "")), styles["feedback_msg"]),
        ]
        rows.append(row_data)

    t = Table(rows, colWidths=[16 * mm, 28 * mm, 126 * mm], repeatRows=1)
    t.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [INK, INK_RAISED]),
        ("LINEBELOW", (0, 0), (-1, -1), 0.25, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return [t]


def _kv_table(rows: list[tuple[str, str]], styles: dict) -> Table:
    data = [[Paragraph(escape(k), styles["label"]), Paragraph(escape(v), styles["feedback_msg"])] for k, v in rows]
    t = Table(data, colWidths=[50 * mm, 120 * mm])
    t.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [INK, INK_RAISED]),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return t


def _insight_sections(ins: dict, styles: dict) -> list:
    """Delivery details, scenario rubric, rewrites, and drills from SessionInsight.data."""
    out: list = []
    sp = ins.get("speech") or {}
    voice = ins.get("voice") or {}
    body = ins.get("body") or {}

    rows: list[tuple[str, str]] = []
    if sp:
        lo, hi = (ins.get("scenario") or {}).get("wpm_range", [110, 170])
        rows.append(("Pace", f"{sp.get('words_per_minute', 0):.0f} wpm (target {lo:.0f}-{hi:.0f}), "
                             f"articulation {sp.get('articulation_rate', 0):.0f} wpm"))
        breakdown = ", ".join(f"{w} x{c}" for w, c in list((sp.get("filler_breakdown") or {}).items())[:6]) or "none"
        rows.append(("Fillers", f"{sp.get('filler_count', 0)} ({sp.get('fillers_per_minute', 0):.1f}/min): {breakdown}"))
        if "slips_per_minute" in sp:
            rows.append(("Hindi slips", f"{len(sp.get('bridges') or [])} ({sp['slips_per_minute']:.1f}/min), "
                                        f"{sp.get('hindi_share', 0) * 100:.0f}% of words"))
        rows.append(("Hedges / repeats", f"{sp.get('hedge_count', 0)} hedges, {sp.get('repetition_count', 0)} repeats"))
        pauses = sp.get("pauses") or {}
        rows.append(("Pauses", f"{pauses.get('count', 0)} pauses, {pauses.get('long_count', 0)} long "
                               f"(longest {pauses.get('longest', 0):.1f}s)"))
    if voice:
        rows.append(("Voice", f"pitch variation {voice.get('pitch_variability_st', 0):.1f} semitones"
                              f"{' (monotone)' if voice.get('is_monotone') else ''}, "
                              f"trailing off {voice.get('trailing_off_ratio', 0) * 100:.0f}%"
                              f"{', quiet' if voice.get('is_quiet') else ''}"))
    if body:
        posture = body.get("posture_score")
        fidget = body.get("fidget_rate")
        rows.append(("Eye contact", f"{body.get('eye_contact_rate', 0) * 100:.0f}% "
                                    f"({body.get('looking_away_events', 0)} look-away episodes)"))
        rows.append(("Head & posture", f"head stability {body.get('head_stability', 0):.0f}/100, "
                                       f"posture {f'{posture:.0f}/100' if posture is not None else 'n/a'}"))
        rows.append(("Hands", f"gesture activity {(body.get('gesture_activity') or 0) * 100:.0f}%, "
                              f"fidgeting {f'{fidget * 100:.0f}%' if fidget is not None else 'n/a'}, "
                              f"face touches {body.get('face_touch_count', 0)}"))
    if rows:
        out.append(Paragraph("Delivery Details", styles["section_head"]))
        out.append(Spacer(1, 2 * mm))
        out.append(_kv_table(rows, styles))
        out.append(Spacer(1, 5 * mm))

    rubric = ins.get("rubric") or []
    if rubric:
        name = escape((ins.get("scenario") or {}).get("name", ""))
        out.append(Paragraph(f"Scenario Rubric — {name}", styles["section_head"]))
        out.append(Spacer(1, 2 * mm))
        out.append(_kv_table(
            [(f"{r.get('label', '')}  ({r.get('score', 0):.0f})", r.get("feedback", "")) for r in rubric], styles,
        ))
        out.append(Spacer(1, 5 * mm))

    rewrites = ins.get("rewrites") or []
    if rewrites:
        out.append(Paragraph("Say It Better", styles["section_head"]))
        out.append(Spacer(1, 2 * mm))
        data = []
        for r in rewrites[:4]:
            data.append([
                Paragraph(f'<font color="{PINK.hexval()}">Before:</font> {escape(r.get("original", ""))}',
                          styles["feedback_msg"]),
                Paragraph(f'<font color="{PULSE.hexval()}">After:</font> {escape(r.get("improved", ""))}'
                          f'<br/><font color="{SLATE.hexval()}" size="7">{escape(r.get("why", ""))}</font>',
                          styles["feedback_msg"]),
            ])
        t = Table(data, colWidths=[85 * mm, 85 * mm])
        t.setStyle(TableStyle([
            ("ROWBACKGROUNDS", (0, 0), (-1, -1), [INK_RAISED, INK]),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        out.append(t)
        out.append(Spacer(1, 5 * mm))

    drills = ins.get("drills") or []
    if drills:
        out.append(_section_block("Practice Drills", " ".join(f"{i + 1}. {d}" for i, d in enumerate(drills)),
                                  PULSE, styles))
        out.append(Spacer(1, 4 * mm))
    return out
