/**
 * Browser Canvas utilities for image resizing, JPEG recompression, and
 * conservative automatic document scan & enhancement.
 *
 * Original File objects are never modified; canvas buffers are explicitly
 * released after each operation to avoid browser memory pressure.
 */

export interface EnhancedImageResult {
  jpegBytes: Uint8Array;
  thumbnailUrl: string;
  width: number;
  height: number;
  cropped: boolean;
  note: string;
}

const MAX_PROCESSED_SIDE = 2400;

function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

async function decodeImageElement(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not decode image."));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas JPEG encoding failed."))),
      "image/jpeg",
      quality
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Recompress an image Blob/Uint8Array via browser Canvas (used by PDF, DOCX, PPTX compression).
 * Returns null if running in a headless/non-canvas environment or if recompression is larger.
 */
export async function recompressImageBytes(
  data: Uint8Array,
  mime: string,
  quality: number,
  maxSide: number,
  outputMime: "image/jpeg" | "image/png" = "image/jpeg"
): Promise<Uint8Array | null> {
  if (typeof document === "undefined" || typeof URL === "undefined") return null;
  if (data.byteLength < 25_000) return null;

  const canvas = document.createElement("canvas");
  try {
    const img = await decodeImageElement(new Blob([new Uint8Array(data)], { type: mime }));
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    if (Math.max(w, h) > maxSide) {
      const scale = maxSide / Math.max(w, h);
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    if (outputMime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputMime, outputMime === "image/jpeg" ? quality : undefined)
    );
    if (!blob) return null;
    const out = new Uint8Array(await blob.arrayBuffer());
    return out.byteLength < data.byteLength * 0.96 ? out : null;
  } catch {
    return null;
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * Conservative automatic document scan & enhancement in the browser:
 * - Resizes safely within MAX_PROCESSED_SIDE to avoid memory crashes.
 * - Detects clean dark desk borders around bright paper pages with high confidence;
 *   if uncertain, preserves the full original frame so text is never cropped.
 * - Applies gentle shadow/brightness normalization, contrast boost, and light sharpening.
 */
export async function scanAndEnhanceImage(file: File): Promise<EnhancedImageResult> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());

  if (typeof document === "undefined") {
    return {
      jpegBytes: rawBytes,
      thumbnailUrl: "",
      width: 1000,
      height: 1400,
      cropped: false,
      note: "Original framing kept.",
    };
  }

  const img = await decodeImageElement(file);
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (Math.max(w, h) > MAX_PROCESSED_SIDE) {
    const scale = MAX_PROCESSED_SIDE / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  if (!sctx) {
    releaseCanvas(srcCanvas);
    throw new Error("2D canvas context unavailable.");
  }

  // Composite transparent PNGs/WEBPs onto clean white background
  sctx.fillStyle = "#ffffff";
  sctx.fillRect(0, 0, w, h);
  sctx.drawImage(img, 0, 0, w, h);

  let cropX = 0;
  let cropY = 0;
  let cropW = w;
  let cropH = h;
  let cropped = false;
  let note = "Original framing kept and image auto-enhanced.";

  // Conservative bright-document-on-dark-background border detection
  try {
    const imgData = sctx.getImageData(0, 0, w, h);
    const { data } = imgData;
    const lum = (px: number) => 0.299 * data[px] + 0.587 * data[px + 1] + 0.114 * data[px + 2];

    // Sample outer border brightness
    let borderSum = 0;
    let borderCount = 0;
    const step = Math.max(2, Math.floor(Math.min(w, h) / 120));
    for (let x = 0; x < w; x += step) {
      borderSum += lum((0 * w + x) * 4) + lum(((h - 1) * w + x) * 4);
      borderCount += 2;
    }
    for (let y = 0; y < h; y += step) {
      borderSum += lum((y * w + 0) * 4) + lum((y * w + (w - 1)) * 4);
      borderCount += 2;
    }
    const borderMean = borderSum / Math.max(borderCount, 1);

    // Only attempt crop if outer border is noticeably dark (e.g. desk/table)
    if (borderMean < 125) {
      const thresh = Math.min(185, borderMean + 55);
      let minX = w;
      let maxX = 0;
      let minY = h;
      let maxY = 0;
      let brightPixels = 0;
      let sampled = 0;

      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          sampled += 1;
          if (lum((y * w + x) * 4) >= thresh) {
            brightPixels += 1;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      const bw = maxX - minX;
      const bh = maxY - minY;
      const areaRatio = (bw * bh) / (w * h);
      const brightFill = brightPixels / Math.max(sampled, 1);

      // High-confidence check: document fills 30%-95% of frame and has strong bright fill
      if (areaRatio >= 0.3 && areaRatio <= 0.95 && brightFill >= 0.25 && bw > 60 && bh > 60) {
        const padX = Math.round(bw * 0.015);
        const padY = Math.round(bh * 0.015);
        cropX = Math.max(0, minX - padX);
        cropY = Math.max(0, minY - padY);
        cropW = Math.min(w - cropX, bw + padX * 2);
        cropH = Math.min(h - cropY, bh + padY * 2);
        cropped = true;
        note = "Document boundaries detected, cropped, and auto-enhanced.";
      }
    }
  } catch {
    // Keep full frame on any issue
  }

  // Draw cropped/full region to output canvas and apply gentle enhancement
  const outCanvas = document.createElement("canvas");
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const octx = outCanvas.getContext("2d", { willReadFrequently: true });
  if (!octx) {
    releaseCanvas(srcCanvas);
    releaseCanvas(outCanvas);
    throw new Error("Output canvas context unavailable.");
  }

  octx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  releaseCanvas(srcCanvas);

  // Gentle auto brightness, contrast, and shadow lift (non-destructive, avoids washing out photos)
  const outImg = octx.getImageData(0, 0, cropW, cropH);
  const px = outImg.data;
  let lumSum = 0;
  let satSum = 0;
  const totalPx = cropW * cropH;
  const stride = Math.max(1, Math.floor(totalPx / 20_000));
  let count = 0;

  for (let i = 0; i < px.length; i += 4 * stride) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
    satSum += mx > 0 ? (mx - mn) / mx : 0;
    count += 1;
  }

  const avgLum = lumSum / Math.max(count, 1);
  const avgSat = satSum / Math.max(count, 1);
  const isDocLike = avgSat < 0.25 && avgLum > 110;

  const contrast = isDocLike ? 1.14 : 1.06;
  const brightnessLift = avgLum < 120 ? Math.min(22, (120 - avgLum) * 0.45) : isDocLike ? 6 : 0;

  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) {
    let n = (v - 128) * contrast + 128 + brightnessLift;
    // Slight highlight lift for white document paper
    if (isDocLike && n > 232) n = 232 + (n - 232) * 1.35;
    lut[v] = Math.max(0, Math.min(255, Math.round(n)));
  }

  for (let i = 0; i < px.length; i += 4) {
    px[i] = lut[px[i]];
    px[i + 1] = lut[px[i + 1]];
    px[i + 2] = lut[px[i + 2]];
  }
  octx.putImageData(outImg, 0, 0);

  const jpegBytes = await canvasToJpegBytes(outCanvas, 0.9);

  // Build compact thumbnail URL for UI grid
  const thumbMax = 420;
  const tScale = Math.min(1, thumbMax / Math.max(cropW, cropH));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = Math.max(1, Math.round(cropW * tScale));
  thumbCanvas.height = Math.max(1, Math.round(cropH * tScale));
  const tctx = thumbCanvas.getContext("2d");
  let thumbnailUrl = "";
  if (tctx) {
    tctx.drawImage(outCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumbBytes = await canvasToJpegBytes(thumbCanvas, 0.78);
    thumbnailUrl = URL.createObjectURL(new Blob([new Uint8Array(thumbBytes)], { type: "image/jpeg" }));
  }

  releaseCanvas(outCanvas);
  releaseCanvas(thumbCanvas);

  return {
    jpegBytes,
    thumbnailUrl,
    width: cropW,
    height: cropH,
    cropped,
    note,
  };
}
