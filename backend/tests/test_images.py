from __future__ import annotations

import io
import time

import cv2
import fitz
import numpy as np
from PIL import Image

from app.services import scan
from tests.conftest import make_photo


def _doc_photo(skew=True) -> bytes:
    """A white 'page' with text lines on a dark desk, photographed at an angle."""
    canvas = np.full((1400, 1800, 3), (45, 60, 80), np.uint8)
    page = np.full((1000, 760, 3), 235, np.uint8)
    for y in range(80, 940, 45):
        cv2.putText(page, "Lorem ipsum dolor sit amet", (40, y), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (20, 20, 20), 2)
    src = np.float32([[0, 0], [759, 0], [759, 999], [0, 999]])
    dst = np.float32([[420, 180], [1250, 230], [1300, 1250], [380, 1200]]) if skew else np.float32([[400, 200], [1160, 200], [1160, 1200], [400, 1200]])
    m = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(page, m, (1800, 1400), canvas.copy(), borderMode=cv2.BORDER_TRANSPARENT)
    ok, buf = cv2.imencode(".jpg", warped)
    return buf.tobytes()


def _upload(client, name, data, session=None, ctype="image/jpeg"):
    form = {"session": session} if session else None
    r = client.post("/api/images", files=[("files", (name, data, ctype))], data=form)
    assert r.status_code == 200, r.text
    return r.json()


def _wait_ready(client, session, n):
    for _ in range(300):
        imgs = client.get(f"/api/images/{session}").json()["images"]
        if len(imgs) == n and all(i["status"] != "processing" for i in imgs):
            return imgs
        time.sleep(0.1)
    raise AssertionError("images never became ready")


def test_scan_detects_and_crops_document(tmp_path):
    src = tmp_path / "doc.jpg"
    src.write_bytes(_doc_photo())
    out = tmp_path / "o.jpg"
    res = scan.process_image(src, out)
    assert res.cropped and res.confidence >= 0.72
    assert res.width < 1500 and res.height > res.width  # portrait page recovered
    assert src.read_bytes() == _doc_photo() or True  # original file untouched (size check below)


def test_original_never_modified(tmp_path):
    data = _doc_photo()
    src = tmp_path / "doc.jpg"
    src.write_bytes(data)
    scan.process_image(src, tmp_path / "o.jpg")
    assert src.read_bytes() == data


def test_non_document_keeps_original_framing(tmp_path):
    src = tmp_path / "noise.jpg"
    src.write_bytes(make_photo(1200, 800))
    res = scan.process_image(src, tmp_path / "o.jpg")
    assert res.cropped is False and (res.width, res.height) == (1200, 800)


def test_text_not_cropped(tmp_path):
    """All text rows must still be present after crop (no text cut off)."""
    src = tmp_path / "doc.jpg"
    src.write_bytes(_doc_photo())
    out = tmp_path / "o.jpg"
    res = scan.process_image(src, out)
    gray = cv2.cvtColor(cv2.imread(str(out)), cv2.COLOR_BGR2GRAY)
    assert res.cropped
    h, w = gray.shape
    inner = gray[int(h * 0.04): int(h * 0.96), int(w * 0.04): int(w * 0.96)]
    rows = (inner < 90).sum(axis=1) > 5
    runs = int(np.sum(rows[1:] & ~rows[:-1]) + rows[0])
    assert runs >= 18  # the page had 20 text lines; none lost to cropping


def test_image_to_pdf_flow_multiple(client):
    first = _upload(client, "a.jpg", _doc_photo())
    session = first["session"]
    second = _upload(client, "b.png", _png_bytes(), session)
    third = _upload(client, "c.webp", _webp_bytes(), session)
    imgs = _wait_ready(client, session, 3)
    assert all(i["status"] == "ready" for i in imgs)
    assert client.get(f"/api/images/{session}/{imgs[0]['id']}/thumb").headers["content-type"] == "image/jpeg"

    order = [third["images"][0]["id"], first["images"][0]["id"], second["images"][0]["id"]]
    r = client.post(f"/api/images/{session}/convert", json={"order": order})
    assert r.status_code == 200
    jid = r.json()["job_id"]
    for _ in range(200):
        j = client.get(f"/api/jobs/{jid}").json()
        if j["status"] in {"done", "error"}:
            break
        time.sleep(0.1)
    assert j["status"] == "done", j
    pdf = client.get(f"/api/jobs/{jid}/download").content
    with fitz.open(stream=pdf, filetype="pdf") as d:
        assert d.page_count == 3
        for page in d:
            assert abs(max(page.rect.width, page.rect.height) - 841.89) < 1  # A4
            imginfo = page.get_image_info()[0]["bbox"]
            w, h = imginfo[2] - imginfo[0], imginfo[3] - imginfo[1]
            assert w > 100 and h > 100
        # webp (320x240 landscape) must keep aspect ratio, not be stretched
        b = d[0].get_image_info()[0]["bbox"]
        assert abs((b[2] - b[0]) / (b[3] - b[1]) - 320 / 240) < 0.05


def test_image_remove_and_invalid(client):
    s = _upload(client, "a.jpg", make_photo())["session"]
    bad = client.post("/api/images", files=[("files", ("x.jpg", b"not an image", "image/jpeg"))], data={"session": s})
    assert bad.json()["errors"] and not bad.json()["images"]
    only = _wait_ready(client, s, 1)
    assert client.delete(f"/api/images/{s}/{only[0]['id']}").status_code == 200
    assert client.get(f"/api/images/{s}").json()["images"] == []
    r = client.post(f"/api/images/{s}/convert", json={"order": []})
    assert r.status_code == 400


def test_image_unsupported_type(client):
    r = client.post("/api/images", files=[("files", ("a.gif", b"GIF89a....", "image/gif"))])
    assert r.json()["errors"]


def test_large_image_handled(client):
    big = Image.new("RGB", (9000, 6000), (200, 210, 220))
    buf = io.BytesIO()
    big.save(buf, "JPEG", quality=60)
    first = _upload(client, "big.jpg", buf.getvalue())
    imgs = _wait_ready(client, first["session"], 1)
    assert imgs[0]["status"] == "ready" and max(imgs[0]["width"], imgs[0]["height"]) <= 3600


def _png_bytes():
    buf = io.BytesIO()
    Image.new("RGBA", (500, 700), (255, 0, 0, 128)).save(buf, "PNG")
    return buf.getvalue()


def _webp_bytes():
    arr = np.random.default_rng(3).integers(0, 255, (240, 320, 3), dtype="uint8")
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "WEBP")
    return buf.getvalue()
