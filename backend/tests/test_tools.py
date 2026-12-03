from __future__ import annotations

import io
import os
import time
import zipfile

import fitz
import pytest
from docx import Document
from pptx import Presentation

from app.services import libreoffice
from tests.conftest import DOCX, PPTX, make_photo, run_tool

needs_lo = pytest.mark.skipif(not libreoffice.available(), reason="LibreOffice not installed")


def _pdf_files(b, name="a.pdf"):
    return {"files": (name, b, "application/pdf")}


# ----------------------------------------------------------- conversions
def test_pdf_to_word(client, sample_pdf):
    job, out = run_tool(client, "pdf-to-word", _pdf_files(sample_pdf))
    assert job["status"] == "done", job
    doc = Document(io.BytesIO(out))
    text = "\n".join(p.text for p in doc.paragraphs)
    assert "Hello PDF page 1" in text
    assert job["result"]["details"]["editable"] is True


def test_pdf_to_pptx_editable_text(client, sample_pdf):
    job, out = run_tool(client, "pdf-to-pptx", _pdf_files(sample_pdf))
    assert job["status"] == "done", job
    prs = Presentation(io.BytesIO(out))
    assert len(prs.slides) == 3
    texts = [sh.text_frame.text for sh in prs.slides[0].shapes if sh.has_text_frame]
    assert any("Hello PDF page 1" in t for t in texts)
    assert job["result"]["details"]["editable"] is True


def test_pdf_to_pptx_scanned_is_honest(client):
    # A PDF containing only an image has no text layer -> must be reported as image based.
    doc = fitz.open()
    doc.new_page().insert_image(fitz.Rect(50, 50, 500, 500), stream=make_photo())
    job, out = run_tool(client, "pdf-to-pptx", _pdf_files(doc.tobytes()))
    assert job["status"] == "done"
    assert job["result"]["details"]["editable"] is False
    assert job["result"]["details"]["fidelity"] == "image"


def test_word_to_pptx_editable(client, sample_docx):
    job, out = run_tool(client, "word-to-pptx", {"files": ("r.docx", sample_docx, DOCX)})
    assert job["status"] == "done", job
    prs = Presentation(io.BytesIO(out))
    titles = [s.shapes.title.text for s in prs.slides if s.shapes.title is not None]
    assert "Quarterly Report" in titles and any("Introduction" in t for t in titles)
    kinds = {sh.shape_type for s in prs.slides for sh in s.shapes}
    assert any(getattr(sh, "has_table", False) and sh.has_table for s in prs.slides for sh in s.shapes)
    assert 13 in kinds  # picture


def test_pptx_to_word_editable(client, sample_pptx):
    job, out = run_tool(client, "pptx-to-word", {"files": ("d.pptx", sample_pptx, PPTX)})
    assert job["status"] == "done", job
    doc = Document(io.BytesIO(out))
    text = "\n".join(p.text for p in doc.paragraphs)
    assert "Deck A 1" in text and "Bullet text for slide 2" in text and "Notes Deck A 1" in text
    assert any(n.startswith("word/media/") for n in zipfile.ZipFile(io.BytesIO(out)).namelist())


@needs_lo
def test_word_to_pdf(client, sample_docx):
    job, out = run_tool(client, "word-to-pdf", {"files": ("r.docx", sample_docx, DOCX)})
    assert job["status"] == "done", job
    with fitz.open(stream=out, filetype="pdf") as d:
        assert "Quarterly Report" in d[0].get_text()


@needs_lo
def test_pptx_to_pdf(client, sample_pptx):
    job, out = run_tool(client, "pptx-to-pdf", {"files": ("d.pptx", sample_pptx, PPTX)})
    assert job["status"] == "done", job
    with fitz.open(stream=out, filetype="pdf") as d:
        assert d.page_count == 2


def test_word_to_pdf_reports_missing_libreoffice(client, sample_docx):
    if libreoffice.available():
        pytest.skip("LibreOffice present")
    job, out = run_tool(client, "word-to-pdf", {"files": ("r.docx", sample_docx, DOCX)})
    assert job["status"] == "error" and "LibreOffice" in job["error"]


# --------------------------------------------------------------- merges
def test_merge_pdf(client, sample_pdf, sample_pdf_b):
    files = [("files", ("a.pdf", sample_pdf, "application/pdf")), ("files", ("b.pdf", sample_pdf_b, "application/pdf"))]
    job, out = run_tool(client, "merge-pdf", files)
    assert job["status"] == "done", job
    with fitz.open(stream=out, filetype="pdf") as d:
        assert d.page_count == 4
        assert "Second PDF" in d[3].get_text()  # order preserved


def test_merge_pdf_needs_two(client, sample_pdf):
    r = client.post("/api/tools/merge-pdf", files=[("files", ("a.pdf", sample_pdf, "application/pdf"))])
    assert r.status_code == 400 and r.json()["code"] == "need_two_files"


def test_merge_word(client, sample_docx, sample_docx_b):
    files = [("files", ("a.docx", sample_docx, DOCX)), ("files", ("b.docx", sample_docx_b, DOCX))]
    job, out = run_tool(client, "merge-word", files)
    assert job["status"] == "done", job
    doc = Document(io.BytesIO(out))
    text = "\n".join(p.text for p in doc.paragraphs)
    assert text.index("Quarterly Report") < text.index("Second Document")
    assert len(doc.tables) == 1
    assert any(n.startswith("word/media/") for n in zipfile.ZipFile(io.BytesIO(out)).namelist())


def test_merge_pptx(client, sample_pptx, sample_pptx_b):
    files = [("files", ("a.pptx", sample_pptx, PPTX)), ("files", ("b.pptx", sample_pptx_b, PPTX))]
    job, out = run_tool(client, "merge-pptx", files)
    assert job["status"] == "done", job
    prs = Presentation(io.BytesIO(out))
    assert len(prs.slides) == 5
    titles = [s.shapes.title.text for s in prs.slides]
    assert titles == ["Deck A 1", "Deck A 2", "Deck B 1", "Deck B 2", "Deck B 3"]
    assert prs.slides[0].shapes[2].shape_type == 13  # image kept
    assert prs.slides[2].notes_slide.notes_text_frame.text == "Notes Deck B 1"
    # package integrity: no duplicate zip names
    names = zipfile.ZipFile(io.BytesIO(out)).namelist()
    assert len(names) == len(set(names))


# ------------------------------------------------------------ compress
def test_compress_pdf_levels(client, sample_pdf):
    sizes = {}
    for level in ("low", "recommended", "high"):
        job, out = run_tool(client, "compress-pdf", _pdf_files(sample_pdf), level=level)
        assert job["status"] == "done", job
        d = job["result"]["details"]
        assert d["original_size"] == len(sample_pdf)
        assert d["compressed_size"] == len(out)
        if d["reduced"]:
            assert d["reduction_percent"] > 0 and len(out) < len(sample_pdf)
        else:
            assert out == sample_pdf or len(out) == len(sample_pdf)
        with fitz.open(stream=out, filetype="pdf") as doc:
            assert doc.page_count == 3
        sizes[level] = len(out)
    assert sizes["high"] <= sizes["low"]


def test_compress_pdf_already_small_is_honest(client, sample_pdf_b):
    # Pre-compress once so the input is genuinely already optimal.
    _, already_small = run_tool(client, "compress-pdf", _pdf_files(sample_pdf_b), level="high")
    job, out = run_tool(client, "compress-pdf", _pdf_files(already_small), level="recommended")
    d = job["result"]["details"]
    assert d["reduced"] is False and d["reduction_percent"] == 0 and "note" in d
    assert d["compressed_size"] == d["original_size"]


def _big_docx():
    from docx import Document
    from docx.shared import Inches

    d = Document()
    d.add_heading("Big", 1)
    d.add_picture(io.BytesIO(make_photo(3600, 2400, seed=5)), width=Inches(5))
    d.core_properties.author = "Secret Author"
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def test_compress_word(client):
    src = _big_docx()
    job, out = run_tool(client, "compress-word", {"files": ("big.docx", src, DOCX)}, level="high")
    assert job["status"] == "done", job
    d = job["result"]["details"]
    assert d["reduced"] is True and len(out) < len(src)
    doc = Document(io.BytesIO(out))
    assert doc.paragraphs[0].text == "Big"
    assert doc.core_properties.author == ""
    assert len(doc.inline_shapes) == 1


def test_compress_pptx(client):
    from pptx import Presentation
    from pptx.util import Inches

    prs = Presentation()
    s = prs.slides.add_slide(prs.slide_layouts[6])
    s.shapes.add_picture(io.BytesIO(make_photo(3600, 2400, seed=9)), Inches(1), Inches(1), width=Inches(4))
    buf = io.BytesIO()
    prs.save(buf)
    src = buf.getvalue()
    job, out = run_tool(client, "compress-pptx", {"files": ("p.pptx", src, PPTX)}, level="high")
    assert job["status"] == "done", job
    assert job["result"]["details"]["reduced"] is True
    assert len(Presentation(io.BytesIO(out)).slides) == 1


# ------------------------------------------------------- invalid input
def test_unsupported_extension(client):
    r = client.post("/api/tools/pdf-to-word", files={"files": ("x.txt", b"hello", "text/plain")})
    assert r.status_code == 400 and r.json()["code"] == "unsupported_type"


def test_signature_mismatch(client):
    r = client.post("/api/tools/pdf-to-word", files={"files": ("fake.pdf", b"not a pdf at all" * 10, "application/pdf")})
    assert r.status_code == 400 and r.json()["code"] == "signature_mismatch"


def test_renamed_docx_as_pdf_rejected(client, sample_docx):
    r = client.post("/api/tools/pdf-to-word", files={"files": ("a.pdf", sample_docx, "application/pdf")})
    assert r.status_code == 400


def test_empty_file(client):
    r = client.post("/api/tools/pdf-to-word", files={"files": ("e.pdf", b"", "application/pdf")})
    assert r.status_code == 400 and r.json()["code"] == "empty_file"


def test_corrupt_pdf(client):
    r = client.post("/api/tools/pdf-to-word", files={"files": ("c.pdf", b"%PDF-1.4\ngarbage" * 20, "application/pdf")})
    assert r.status_code == 400


def test_unknown_tool(client, sample_pdf):
    r = client.post("/api/tools/nope", files={"files": ("a.pdf", sample_pdf, "application/pdf")})
    assert r.status_code == 404


def test_size_limit(client, sample_pdf, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "max_upload_size", 1000)
    r = client.post("/api/tools/pdf-to-word", files={"files": ("a.pdf", sample_pdf, "application/pdf")})
    assert r.status_code == 400 and r.json()["code"] == "file_too_large"


def test_encrypted_pdf_rejected(client, sample_pdf_b):
    with fitz.open(stream=sample_pdf_b, filetype="pdf") as d:
        enc = d.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="x", owner_pw="y")
    r = client.post("/api/tools/pdf-to-word", files={"files": ("a.pdf", enc, "application/pdf")})
    assert r.status_code == 400 and r.json()["code"] == "encrypted"


def test_zip_bomb_guard(tmp_path):
    from app.utils.errors import ValidationFailed
    from app.utils.validation import check_zip_safety

    p = tmp_path / "x.docx"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("../evil.txt", "x")
    with pytest.raises(ValidationFailed):
        check_zip_safety(p)


# ------------------------------------------------- security & cleanup
def test_path_traversal_ids(client):
    for bad in ("..", "../../etc/passwd", "a" * 31, "%2e%2e"):
        assert client.get(f"/api/jobs/{bad}").status_code in (404, 422)
        assert client.get(f"/api/jobs/{bad}/download").status_code in (404, 422)


def test_error_does_not_leak_paths(client):
    r = client.post("/api/tools/pdf-to-word", files={"files": ("../../evil.pdf", b"nope", "application/pdf")})
    assert "makefileeasy" not in r.text.lower() and "\\" not in r.json()["detail"]


def test_rate_limit(client, sample_pdf_b, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "rate_limit_uploads_per_minute", 3)
    codes = [client.post("/api/tools/pdf-to-word", files={"files": ("x.txt", b"a", "text/plain")}).status_code for _ in range(6)]
    assert 429 in codes


def test_cors_header(client):
    r = client.options("/api/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"
    r = client.options("/api/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in r.headers


def test_cleanup_and_inputs_deleted(client, sample_pdf_b):
    from pathlib import Path

    from app.config import get_settings
    from app.utils import storage
    from app.utils.jobs import jobs

    r = client.post("/api/tools/compress-pdf", files={"files": ("a.pdf", sample_pdf_b, "application/pdf")})
    jid = r.json()["job_id"]
    for _ in range(100):
        if client.get(f"/api/jobs/{jid}").json()["status"] == "done":
            break
        time.sleep(0.1)
    workdir = Path(get_settings().storage_dir) / "jobs" / jid
    assert not (workdir / "in").exists()  # uploaded original removed after processing
    assert (workdir / "out").exists()
    old = time.time() - 3 * 3600
    os.utime(workdir, (old, old))
    jobs.get(jid).created_at = old
    jobs.purge_expired()
    storage.cleanup_expired()
    assert not workdir.exists()
    assert client.get(f"/api/jobs/{jid}").status_code == 404


def test_delete_job(client, sample_pdf_b):
    r = client.post("/api/tools/compress-pdf", files={"files": ("a.pdf", sample_pdf_b, "application/pdf")})
    jid = r.json()["job_id"]
    time.sleep(1)
    assert client.delete(f"/api/jobs/{jid}").status_code == 200
    assert client.get(f"/api/jobs/{jid}").status_code == 404


def test_health(client):
    j = client.get("/api/health").json()
    assert j["status"] == "ok" and "libreoffice" in j
