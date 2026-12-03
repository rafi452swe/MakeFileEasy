"""Automatic document scan & enhancement using OpenCV.

Design goals: be *conservative*. The original upload is never modified; a new
processed JPEG is produced. A crop/perspective correction is only applied when
a clean four-corner document boundary is found with high confidence and a
safety check shows no image content (edges) lies outside it. Otherwise the
full original frame is kept and only gentle enhancement is applied.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

logger = logging.getLogger(__name__)

MAX_SIDE = 3600  # processed images are limited to this size (memory safety)
MIN_AREA_RATIO = 0.30
MIN_CONFIDENCE = 0.72


@dataclass
class ScanResult:
    cropped: bool
    confidence: float
    enhanced: bool
    width: int
    height: int
    note: str


def load_image(path: Path) -> np.ndarray:
    """Load with EXIF orientation applied; return BGR uint8, size-limited."""
    Image.MAX_IMAGE_PIXELS = 200_000_000
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGB", im.size, (255, 255, 255))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = im.convert("RGB")
        if max(im.size) > MAX_SIDE:
            im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
        arr = np.asarray(im)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def order_points(pts: np.ndarray) -> np.ndarray:
    pts = pts.reshape(4, 2).astype("float32")
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], dtype="float32")


def _angle_score(quad: np.ndarray) -> float:
    """1.0 when all corners are right angles."""
    scores = []
    for i in range(4):
        a, b, c = quad[i - 1], quad[i], quad[(i + 1) % 4]
        v1, v2 = a - b, c - b
        cos = abs(np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-9))
        scores.append(1 - min(cos / 0.6, 1))  # cos 0 -> 1, cos >=0.6 (~53deg off) -> 0
    return float(np.mean(scores))


def detect_document(img: np.ndarray) -> tuple[np.ndarray | None, float]:
    """Return (quad in original coords | None, confidence 0..1)."""
    h, w = img.shape[:2]
    scale = 600.0 / max(h, w)
    small = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (7, 7), 0)

    candidates: list[np.ndarray] = []
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
    # Strategy 1: Canny edges. Strategy 2: Otsu brightness mask (paper is usually brighter).
    edges = cv2.dilate(cv2.Canny(blur, 40, 140), kernel, iterations=2)
    _, otsu = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    otsu = cv2.morphologyEx(otsu, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (25, 25)))
    for mask in (edges, otsu):
        cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:4]:
            hull = cv2.convexHull(c)
            peri = cv2.arcLength(hull, True)
            approx = cv2.approxPolyDP(hull, 0.02 * peri, True)
            if len(approx) == 4:
                candidates.append(approx)

    sh, sw = small.shape[:2]
    best, best_conf = None, 0.0
    for quad in candidates:
        q = order_points(quad)
        area = cv2.contourArea(q)
        ratio = area / float(sh * sw)
        if ratio < MIN_AREA_RATIO or ratio > 0.97:
            continue
        if not cv2.isContourConvex(q.astype(np.int32)):
            continue
        conf = 0.45 * _angle_score(q) + 0.35 * min(ratio / 0.6, 1.0) + 0.2 * _contrast_score(gray, q)
        if conf > best_conf:
            best, best_conf = q, conf
    if best is None:
        return None, 0.0
    return best / scale, float(best_conf)


def _contrast_score(gray: np.ndarray, quad: np.ndarray) -> float:
    mask = np.zeros(gray.shape, np.uint8)
    cv2.fillConvexPoly(mask, quad.astype(np.int32), 255)
    inside = gray[mask == 255]
    outside = gray[mask == 0]
    if inside.size == 0 or outside.size < 50:
        return 0.0
    return float(min(abs(float(inside.mean()) - float(outside.mean())) / 50.0, 1.0))


def _content_outside(img: np.ndarray, quad: np.ndarray) -> float:
    """Fraction of edge pixels (likely content) lying outside the quad."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 60, 160)
    mask = np.zeros(gray.shape, np.uint8)
    cv2.fillConvexPoly(mask, quad.astype(np.int32), 255)
    # Ignore the quad's border band (the paper edge itself produces edges).
    band = cv2.dilate(mask, np.ones((25, 25), np.uint8)) - cv2.erode(mask, np.ones((25, 25), np.uint8))
    edges[band > 0] = 0
    total = int(np.count_nonzero(edges))
    if total == 0:
        return 0.0
    outside = int(np.count_nonzero(edges[mask == 0]))
    return outside / total


def _expand(quad: np.ndarray, pct: float, w: int, h: int) -> np.ndarray:
    c = quad.mean(axis=0)
    out = c + (quad - c) * (1 + pct)
    out[:, 0] = np.clip(out[:, 0], 0, w - 1)
    out[:, 1] = np.clip(out[:, 1], 0, h - 1)
    return out.astype("float32")


def warp(img: np.ndarray, quad: np.ndarray) -> np.ndarray:
    tl, tr, br, bl = quad
    width = int(max(np.linalg.norm(br - bl), np.linalg.norm(tr - tl)))
    height = int(max(np.linalg.norm(tr - br), np.linalg.norm(tl - bl)))
    dst = np.array([[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]], dtype="float32")
    m = cv2.getPerspectiveTransform(quad, dst)
    return cv2.warpPerspective(img, m, (width, height), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def _looks_like_document(img: np.ndarray) -> bool:
    """Bright, low-saturation page-like image (not a colourful photograph)."""
    hsv = cv2.cvtColor(cv2.resize(img, (200, int(200 * img.shape[0] / img.shape[1]) or 1)), cv2.COLOR_BGR2HSV)
    sat_med = float(np.median(hsv[..., 1]))
    val_med = float(np.median(hsv[..., 2]))
    return sat_med < 60 and val_med > 110


def reduce_shadows(img: np.ndarray, strength: float = 0.85) -> np.ndarray:
    """Divide by an estimate of the illumination (background) per channel."""
    out = []
    for ch in cv2.split(img):
        k = max(15, (min(ch.shape) // 20) | 1)
        dilated = cv2.dilate(ch, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        bg = cv2.GaussianBlur(dilated, (0, 0), k / 2)
        norm = cv2.divide(ch, np.maximum(bg, 1), scale=255)
        out.append(norm)
    merged = cv2.merge(out)
    return cv2.addWeighted(merged, strength, img, 1 - strength, 0)


def enhance(img: np.ndarray, document_like: bool) -> np.ndarray:
    if document_like:
        img = reduce_shadows(img)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    # Brightness: gentle gamma only when the image is dark.
    mean_l = float(l.mean())
    if mean_l < 115:
        gamma = max(0.65, mean_l / 115)
        lut = np.array([((i / 255.0) ** gamma) * 255 for i in range(256)], dtype="uint8")
        l = cv2.LUT(l, lut)
    # Contrast: mild CLAHE.
    l = cv2.createCLAHE(clipLimit=1.6 if document_like else 1.2, tileGridSize=(8, 8)).apply(l)
    img = cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)
    # Sharpness: unsharp mask.
    blur = cv2.GaussianBlur(img, (0, 0), 1.4)
    return cv2.addWeighted(img, 1.5, blur, -0.5, 0)


def process_image(src: Path, dest: Path, auto: bool = True) -> ScanResult:
    """Create the processed JPEG at *dest*. The original at *src* is untouched."""
    img = load_image(src)
    cropped, confidence, note = False, 0.0, "Original framing kept."
    if auto:
        try:
            h, w = img.shape[:2]
            quad, confidence = detect_document(img)
            if quad is not None and confidence >= MIN_CONFIDENCE:
                if _content_outside(img, quad) <= 0.10:
                    img = warp(img, _expand(quad, 0.012, w, h))
                    cropped = True
                    note = "Document edges detected, cropped and straightened."
                else:
                    note = "Original framing kept (content found outside detected edges)."
            else:
                note = "Document edges not detected reliably - original framing kept."
            document_like = _looks_like_document(img)
            img = enhance(img, document_like)
        except Exception:  # noqa: BLE001 - never lose the user's image
            logger.exception("auto enhancement failed; using original")
            img = load_image(src)
            note = "Enhancement skipped; original image used."
            auto = False
    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    Image.fromarray(rgb).save(dest, "JPEG", quality=90, subsampling=0)
    return ScanResult(cropped, round(confidence, 2), auto, rgb.shape[1], rgb.shape[0], note)


def make_thumbnail(src: Path, dest: Path, size: int = 480) -> None:
    with Image.open(src) as im:
        im = im.convert("RGB")
        im.thumbnail((size, size), Image.LANCZOS)
        im.save(dest, "JPEG", quality=80)
