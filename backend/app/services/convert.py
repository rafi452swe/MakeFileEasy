"""The six document conversions.

Strategy summary (also documented in the README and shown to users):

* DOC/DOCX -> PDF, PPT/PPTX -> PDF: LibreOffice headless (high fidelity).
* PDF -> DOCX: pdf2docx (editable text, tables and images; complex layouts
  are approximated).
* PDF -> PPTX: "editable" mode keeps each page's graphics/images as a slide
  background and re-creates the text as real, editable text boxes at the
  original positions. Scanned PDFs without a text layer fall back to
  image-only slides, and the result says so.
* DOC/DOCX -> PPTX: "editable" mode builds slides from headings, paragraphs,
  tables and pictures. "layout" mode renders every page as an image.
* PPT/PPTX -> DOCX: "editable" mode extracts titles, text, tables, pictures
  and notes per slide. "layout" mode renders every slide as an image.
"""

from __future__ import annotations

import io
import logging
import math
from pathlib import Path
from typing import Callable

import fitz
from docx import Document
from docx.shared import Inches, Pt
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Emu
from pptx.util import Inches as PInches
from pptx.util import Pt as PPt

from app.services import libreoffice, verify
from app.utils.errors import ProcessingFailed

logger = logging.getLogger(__name__)
Progress = Callable[[float | None, str], None]

RENDER_ZOOM = 2.0


# ---------------------------------------------------------------- to PDF
def to_pdf(src: Path, kind: str, out_dir: Path, progress: Progress) -> tuple[Path, dict]:
    progress(15, "Converting with LibreOffice")
    out = libreoffice.to_pdf(src, out_dir, kind)
    progress(85, "Validating PDF")
    pages = verify.verify_pdf(out)
    return out, {"pages": pages, "fidelity": "high", "note": "Converted with LibreOffice."}


# ------------------------------------------------------------- PDF -> DOCX
def pdf_to_docx(src: Path, out_dir: Path, progress: Progress) -> tuple[Path, dict]:
    from pdf2docx import Converter

    out = out_dir / "converted.docx"
    with fitz.open(src) as d:
        pages = d.page_count
        has_text = any(p.get_text("text").strip() for p in d)
    if not has_text:
        progress(20, "Scanned PDF detected - embedding pages as images")
        return _pdf_pages_to_docx_images(src, out, progress), {
            "pages": pages,
            "fidelity": "image",
            "editable": False,
            "note": "This PDF has no text layer (it is a scan), so each page was placed in the Word "
            "document as an image. The text is not editable.",
        }
    progress(15, "Analysing PDF layout")
    cv = Converter(str(src))
    try:
        cv.convert(str(out), start=0, end=None)
    except Exception as exc:  # noqa: BLE001
        logger.warning("pdf2docx failed: %s", exc)
        raise ProcessingFailed("The PDF could not be converted to Word.") from exc
    finally:
        cv.close()
    progress(85, "Validating Word document")
    verify.verify_docx(out)
    return out, {
        "pages": pages,
        "fidelity": "good",
        "editable": True,
        "note": "Text, tables and images are editable. Very complex layouts may differ slightly from the PDF.",
    }


def _pdf_pages_to_docx_images(src: Path, out: Path, progress: Progress) -> Path:
    doc = Document()
    sec = doc.sections[0]
    sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Inches(0.4)
    avail_w = sec.page_width - sec.left_margin - sec.right_margin
    with fitz.open(src) as pdf:
        n = pdf.page_count
        for i, page in enumerate(pdf):
            pix = page.get_pixmap(matrix=fitz.Matrix(RENDER_ZOOM, RENDER_ZOOM))
            doc.add_picture(io.BytesIO(pix.tobytes("png")), width=avail_w)
            if i < n - 1:
                doc.add_page_break()
            progress(20 + 65 * (i + 1) / n, f"Embedding page {i + 1} of {n}")
    doc.save(str(out))
    verify.verify_docx(out)
    return out


# ------------------------------------------------------------- PDF -> PPTX
def _rgb(color_int: int) -> RGBColor:
    return RGBColor((color_int >> 16) & 255, (color_int >> 8) & 255, color_int & 255)


def pdf_to_pptx(src: Path, out_dir: Path, progress: Progress) -> tuple[Path, dict]:
    out = out_dir / "converted.pptx"
    prs = Presentation()
    blank = prs.slide_layouts[6]
    editable_pages = 0
    with fitz.open(src) as pdf:
        n = pdf.page_count
        first = pdf[0].rect
        # Slide size follows the first page, scaled to 13.333in wide.
        scale_emu = PInches(13.333) / first.width
        prs.slide_width = Emu(int(first.width * scale_emu))
        prs.slide_height = Emu(int(first.height * scale_emu))
        for i, page in enumerate(pdf):
            progress(10 + 80 * i / n, f"Converting page {i + 1} of {n}")
            slide = prs.slides.add_slide(blank)
            text_dict = page.get_text("dict")
            blocks = [b for b in text_dict["blocks"] if b["type"] == 0 and any(
                s["text"].strip() for ln in b["lines"] for s in ln["spans"])]
            pw, ph = page.rect.width, page.rect.height
            sx = prs.slide_width / pw
            sy = prs.slide_height / ph
            if blocks:
                # Remove the text from a copy so only graphics remain as background.
                with fitz.open() as tmp:
                    tmp.insert_pdf(pdf, from_page=i, to_page=i)
                    tp = tmp[0]
                    for b in blocks:
                        tp.add_redact_annot(fitz.Rect(b["bbox"]))
                    tp.apply_redactions(
                        images=fitz.PDF_REDACT_IMAGE_NONE,
                        graphics=getattr(fitz, "PDF_REDACT_LINE_ART_NONE", 0),
                    )
                    pix = tp.get_pixmap(matrix=fitz.Matrix(RENDER_ZOOM, RENDER_ZOOM))
                editable_pages += 1
            else:
                pix = page.get_pixmap(matrix=fitz.Matrix(RENDER_ZOOM, RENDER_ZOOM))
            slide.shapes.add_picture(
                io.BytesIO(pix.tobytes("png")), 0, 0, prs.slide_width, prs.slide_height
            )
            for b in blocks:
                x0, y0, x1, y1 = b["bbox"]
                tb = slide.shapes.add_textbox(
                    Emu(int(x0 * sx)), Emu(int(y0 * sy)),
                    Emu(int((x1 - x0) * sx) + PInches(0.1)), Emu(int((y1 - y0) * sy)),
                )
                tf = tb.text_frame
                tf.word_wrap = False
                tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
                first_par = True
                for ln in b["lines"]:
                    par = tf.paragraphs[0] if first_par else tf.add_paragraph()
                    first_par = False
                    for sp in ln["spans"]:
                        if not sp["text"]:
                            continue
                        run = par.add_run()
                        run.text = sp["text"]
                        run.font.size = PPt(max(4, sp["size"] * scale_emu / 12700 if False else sp["size"] * (prs.slide_width / pw) / 12700))
                        run.font.bold = bool(sp["flags"] & 16)
                        run.font.italic = bool(sp["flags"] & 2)
                        run.font.name = _clean_font(sp["font"])
                        run.font.color.rgb = _rgb(sp["color"])
    prs.save(str(out))
    progress(92, "Validating presentation")
    verify.verify_pptx(out, min_slides=n)
    if editable_pages == 0:
        meta = {
            "fidelity": "image",
            "editable": False,
            "note": "This PDF has no text layer (it is a scan), so every slide is an image of the page. "
            "Text is not editable.",
        }
    else:
        meta = {
            "fidelity": "layout-preserving",
            "editable": True,
            "note": f"{editable_pages} of {n} slide(s) contain editable text boxes placed over the original "
            "page graphics. Exact fonts may differ if they are not installed. Pages without text are images.",
        }
    meta["pages"] = n
    return out, meta


def _clean_font(name: str) -> str:
    name = name.split("+")[-1]
    for suffix in ("-Bold", "-Italic", "-BoldItalic", ",Bold", ",Italic", "-Regular", "MT", "PS"):
        name = name.replace(suffix, "")
    return name or "Calibri"


# ------------------------------------------------------------ image helpers
def _pdf_pages_to_pptx_images(pdf_path: Path, out: Path, progress: Progress) -> int:
    prs = Presentation()
    blank = prs.slide_layouts[6]
    with fitz.open(pdf_path) as pdf:
        n = pdf.page_count
        r = pdf[0].rect
        prs.slide_width = PInches(13.333)
        prs.slide_height = Emu(int(PInches(13.333) * r.height / r.width))
        for i, page in enumerate(pdf):
            pix = page.get_pixmap(matrix=fitz.Matrix(RENDER_ZOOM, RENDER_ZOOM))
            s = prs.slides.add_slide(blank)
            s.shapes.add_picture(io.BytesIO(pix.tobytes("png")), 0, 0, prs.slide_width, prs.slide_height)
            progress(30 + 55 * (i + 1) / n, f"Rendering page {i + 1} of {n}")
    prs.save(str(out))
    return n


# ------------------------------------------------------------- DOCX -> PPTX
MAX_LINES_PER_SLIDE = 9


def docx_to_pptx(src: Path, kind: str, out_dir: Path, progress: Progress, mode: str = "editable") -> tuple[Path, dict]:
    out = out_dir / "converted.pptx"
    if mode == "layout":
        progress(10, "Rendering document with LibreOffice")
        pdf = libreoffice.to_pdf(src, out_dir, kind)
        n = _pdf_pages_to_pptx_images(pdf, out, progress)
        verify.verify_pptx(out, n)
        return out, {
            "pages": n, "fidelity": "image", "editable": False,
            "note": "Each page of the document is shown as an image on its own slide. Text is not editable.",
        }
    work = src
    if kind == "doc":
        progress(8, "Converting legacy .doc to .docx")
        work, _ = libreoffice.normalize_ooxml(src, "doc", out_dir)
    doc = Document(str(work))
    prs = Presentation()
    prs.slide_width, prs.slide_height = PInches(13.333), PInches(7.5)
    title_layout, content_layout, title_only = prs.slide_layouts[0], prs.slide_layouts[1], prs.slide_layouts[5]

    items = list(_iter_docx_blocks(doc))
    total = max(1, len(items))
    slides = _SlideBuilder(prs, content_layout, title_only)
    first_title = next((t for k, t, *_ in items if k == "heading" and t), None)
    if first_title:
        s = prs.slides.add_slide(title_layout)
        s.shapes.title.text = first_title
        s.placeholders[1].text = "Converted by MakeFileEasy"
    for i, (kind_, *payload) in enumerate(items):
        progress(15 + 70 * i / total, "Building slides")
        if kind_ == "heading":
            text, level = payload
            if first_title and text == first_title and not slides.started_after_title:
                slides.started_after_title = True
                continue
            if level <= 2 or not slides.current:
                slides.new(text)
            else:
                slides.add_text(text, bold=True)
        elif kind_ == "para":
            slides.add_text(payload[0])
        elif kind_ == "table":
            slides.add_table(payload[0])
        elif kind_ == "image":
            slides.add_image(payload[0])
    if len(prs.slides) == 0:
        raise ProcessingFailed("The Word document has no content to convert.")
    prs.save(str(out))
    progress(92, "Validating presentation")
    n = verify.verify_pptx(out)
    return out, {
        "slides": n, "fidelity": "restructured", "editable": True,
        "note": "Headings became slide titles; text, tables and pictures were placed on slides. "
        "Word pages and PowerPoint slides are different layouts, so this is a restructured presentation, "
        "not a page-for-page copy. Use the 'Keep page layout' option for an exact visual copy (image based).",
    }


class _SlideBuilder:
    def __init__(self, prs, content_layout, title_only):
        self.prs, self.content_layout, self.title_only = prs, content_layout, title_only
        self.current = None
        self.lines = 0
        self.title = ""
        self.started_after_title = False
        self.body = None

    def new(self, title: str, cont: bool = False):
        self.current = self.prs.slides.add_slide(self.content_layout)
        self.title = title
        self.current.shapes.title.text = title + (" (cont.)" if cont else "")
        self.body = self.current.placeholders[1]
        self.body.text_frame.clear()
        self.lines = 0
        self._first = True

    def _ensure(self):
        if self.current is None:
            self.new(self.title or "Document", cont=bool(self.title))
        elif self.lines >= MAX_LINES_PER_SLIDE:
            self.new(self.title, cont=True)

    def add_text(self, text: str, bold: bool = False):
        if not text.strip():
            return
        self._ensure()
        tf = self.body.text_frame
        tf.word_wrap = True
        par = tf.paragraphs[0] if self._first else tf.add_paragraph()
        self._first = False
        run = par.add_run()
        run.text = text
        run.font.size = PPt(20 if len(text) < 200 else 14)
        run.font.bold = bold
        self.lines += max(1, math.ceil(len(text) / 90))

    def add_table(self, rows: list[list[str]]):
        if not rows:
            return
        s = self.prs.slides.add_slide(self.title_only)
        s.shapes.title.text = self.title or "Table"
        rows = rows[:20]
        cols = max(len(r) for r in rows)
        w, h = self.prs.slide_width - PInches(1), PInches(0.4) * len(rows)
        tbl = s.shapes.add_table(len(rows), cols, PInches(0.5), PInches(1.6), w, h).table
        for r, row in enumerate(rows):
            for c in range(cols):
                cell = tbl.cell(r, c)
                cell.text = row[c] if c < len(row) else ""
                for p in cell.text_frame.paragraphs:
                    for run in p.runs:
                        run.font.size = PPt(12)
        self.current = None  # next text starts on a fresh slide with same title
        self._pending_title = self.title

    def add_image(self, blob: bytes):
        from PIL import Image

        s = self.prs.slides.add_slide(self.title_only)
        s.shapes.title.text = self.title or "Image"
        try:
            with Image.open(io.BytesIO(blob)) as im:
                iw, ih = im.size
        except Exception:  # noqa: BLE001
            return
        max_w, max_h = self.prs.slide_width - PInches(1), self.prs.slide_height - PInches(2.0)
        ratio = min(max_w / iw, max_h / ih)
        w, h = int(iw * ratio), int(ih * ratio)
        s.shapes.add_picture(io.BytesIO(blob), int((self.prs.slide_width - w) / 2), PInches(1.6), w, h)
        self.current = None


def _iter_docx_blocks(doc):
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    body = doc.element.body
    for child in body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = Paragraph(child, doc)
            style = (p.style.name or "").lower() if p.style is not None else ""
            text = p.text.strip()
            if style == "title" and text:
                yield ("heading", text, 1)
            elif style.startswith("heading") and text:
                digits = "".join(c for c in style if c.isdigit())
                yield ("heading", text, int(digits) if digits else 1)
            elif text:
                yield ("para", text)
            for blob in _paragraph_images(p, doc):
                yield ("image", blob)
        elif tag == "tbl":
            t = Table(child, doc)
            rows = [[c.text.strip() for c in row.cells] for row in t.rows]
            yield ("table", rows)


def _paragraph_images(p, doc) -> list[bytes]:
    blobs = []
    for blip in p._p.xpath(".//a:blip"):
        rid = blip.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
        if rid and rid in doc.part.related_parts:
            blobs.append(doc.part.related_parts[rid].blob)
    return blobs


# ------------------------------------------------------------- PPTX -> DOCX
def pptx_to_docx(src: Path, kind: str, out_dir: Path, progress: Progress, mode: str = "editable") -> tuple[Path, dict]:
    out = out_dir / "converted.docx"
    if mode == "layout":
        progress(10, "Rendering slides with LibreOffice")
        pdf = libreoffice.to_pdf(src, out_dir, kind)
        _pdf_pages_to_docx_images(pdf, out, progress)
        return out, {
            "fidelity": "image", "editable": False,
            "note": "Each slide is placed in the Word document as an image. Text is not editable.",
        }
    work = src
    if kind == "ppt":
        progress(8, "Converting legacy .ppt to .pptx")
        work, _ = libreoffice.normalize_ooxml(src, "ppt", out_dir)
    prs = Presentation(str(work))
    doc = Document()
    sec = doc.sections[0]
    avail = sec.page_width - sec.left_margin - sec.right_margin
    n = len(prs.slides)
    for i, slide in enumerate(prs.slides, start=1):
        progress(10 + 75 * (i - 1) / max(n, 1), f"Converting slide {i} of {n}")
        title_shape = slide.shapes.title
        title = title_shape.text_frame.text.strip() if title_shape is not None and title_shape.has_text_frame else ""
        doc.add_heading(title or f"Slide {i}", level=1)
        for shape in _flatten(slide.shapes):
            if shape is title_shape:
                continue
            _shape_to_docx(shape, doc, avail)
        try:
            if slide.has_notes_slide:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    p = doc.add_paragraph()
                    r = p.add_run("Speaker notes: " + notes)
                    r.italic = True
                    r.font.size = Pt(9)
        except Exception:  # noqa: BLE001
            pass
        if i < n:
            doc.add_page_break()
    doc.save(str(out))
    progress(92, "Validating Word document")
    verify.verify_docx(out)
    return out, {
        "slides": n, "fidelity": "restructured", "editable": True,
        "note": "Each slide became a page with its title, text, tables, pictures and speaker notes. "
        "Slide design, animations and exact positioning are not reproduced. "
        "Use the 'Keep slide layout' option for an exact visual copy (image based).",
    }


def _flatten(shapes):
    ordered = sorted(shapes, key=lambda s: ((s.top or 0), (s.left or 0)))
    for s in ordered:
        if s.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from _flatten(s.shapes)
        else:
            yield s


def _shape_to_docx(shape, doc, avail) -> None:
    if shape.has_text_frame and shape.text_frame.text.strip():
        for para in shape.text_frame.paragraphs:
            text = "".join(r.text for r in para.runs).strip()
            if not text:
                continue
            style = "List Bullet" if para.level > 0 or _is_body(shape) else None
            p = doc.add_paragraph(style=style) if style else doc.add_paragraph()
            for r in para.runs:
                run = p.add_run(r.text)
                run.bold = r.font.bold
                run.italic = r.font.italic
            if para.level:
                p.paragraph_format.left_indent = Inches(0.25 * para.level)
    elif getattr(shape, "has_table", False) and shape.has_table:
        rows = shape.table.rows
        cols = len(shape.table.columns)
        t = doc.add_table(rows=len(rows), cols=cols)
        t.style = "Table Grid"
        for ri, row in enumerate(rows):
            for ci, cell in enumerate(row.cells):
                t.cell(ri, ci).text = cell.text
    elif shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
        try:
            doc.add_picture(io.BytesIO(shape.image.blob), width=min(avail, Emu(int(shape.width or avail))))
        except Exception:  # noqa: BLE001
            logger.info("skipped unsupported picture")


def _is_body(shape) -> bool:
    try:
        return shape.is_placeholder and shape.placeholder_format.type is not None and "BODY" in str(shape.placeholder_format.type)
    except Exception:  # noqa: BLE001
        return False
