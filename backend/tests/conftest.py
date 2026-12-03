"""Shared fixtures that generate REAL sample documents on the fly."""

from __future__ import annotations

import io
import os
import tempfile
import time

import pytest

_tmp = tempfile.mkdtemp(prefix="mfe_test_")
os.environ["STORAGE_DIR"] = _tmp
os.environ["RATE_LIMIT_UPLOADS_PER_MINUTE"] = "100000"
os.environ["RATE_LIMIT_REQUESTS_PER_MINUTE"] = "100000"
os.environ["FILE_RETENTION_MINUTES"] = "30"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.utils.ratelimit import limiter  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def _reset_limiter():
    limiter.reset()


def make_photo(w=1600, h=1200, seed=1) -> bytes:
    import numpy as np
    from PIL import Image

    rng = np.random.default_rng(seed)
    arr = rng.integers(0, 255, (h // 8, w // 8, 3), dtype="uint8")
    im = Image.fromarray(arr).resize((w, h), Image.BICUBIC)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=95)
    return buf.getvalue()


@pytest.fixture(scope="session")
def sample_docx() -> bytes:
    from docx import Document
    from docx.shared import Inches

    d = Document()
    d.add_heading("Quarterly Report", 0)
    d.add_heading("Introduction", 1)
    d.add_paragraph("This is the introduction paragraph with some real text.")
    d.add_heading("Numbers", 1)
    t = d.add_table(rows=3, cols=3)
    for r in range(3):
        for c in range(3):
            t.cell(r, c).text = f"R{r}C{c}"
    d.add_paragraph("After the table.")
    d.add_picture(io.BytesIO(make_photo(1400, 900)), width=Inches(4))
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


@pytest.fixture(scope="session")
def sample_docx_b() -> bytes:
    from docx import Document

    d = Document()
    d.add_heading("Second Document", 1)
    d.add_paragraph("Content of the second document.")
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def _make_pptx(title: str, slides: int = 2, with_image: bool = True) -> bytes:
    from pptx import Presentation
    from pptx.util import Inches

    prs = Presentation()
    for i in range(slides):
        s = prs.slides.add_slide(prs.slide_layouts[1])
        s.shapes.title.text = f"{title} {i + 1}"
        s.placeholders[1].text = f"Bullet text for slide {i + 1}"
        if with_image:
            s.shapes.add_picture(io.BytesIO(make_photo(1200, 800, seed=i)), Inches(1), Inches(4), width=Inches(3))
        s.notes_slide.notes_text_frame.text = f"Notes {title} {i + 1}"
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


@pytest.fixture(scope="session")
def sample_pptx() -> bytes:
    return _make_pptx("Deck A")


@pytest.fixture(scope="session")
def sample_pptx_b() -> bytes:
    return _make_pptx("Deck B", slides=3, with_image=False)


@pytest.fixture(scope="session")
def sample_pdf() -> bytes:
    import fitz

    doc = fitz.open()
    for i in range(3):
        page = doc.new_page()
        page.insert_text((72, 100), f"Hello PDF page {i + 1}", fontsize=24)
        page.insert_text((72, 140), "Some body text that should be extracted.", fontsize=12)
        page.insert_image(fitz.Rect(72, 200, 400, 400), stream=make_photo(1500, 1000, seed=i))
    return doc.tobytes()


@pytest.fixture(scope="session")
def sample_pdf_b() -> bytes:
    import fitz

    doc = fitz.open()
    doc.new_page().insert_text((72, 100), "Second PDF", fontsize=20)
    return doc.tobytes()


DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


def run_tool(client, tool, files, **data):
    """Upload, poll until finished, return (job_json, download_bytes|None)."""
    r = client.post(f"/api/tools/{tool}", files=files, data=data)
    assert r.status_code == 200, r.text
    job_id = r.json()["job_id"]
    for _ in range(600):
        j = client.get(f"/api/jobs/{job_id}").json()
        if j["status"] in {"done", "error"}:
            break
        time.sleep(0.2)
    if j["status"] == "done":
        d = client.get(f"/api/jobs/{job_id}/download")
        assert d.status_code == 200
        return j, d.content
    return j, None
