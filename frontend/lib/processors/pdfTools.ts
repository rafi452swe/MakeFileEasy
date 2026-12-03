import { PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import {
  MEDIA_TYPES,
  ProcessedOutput,
  ProcessingError,
  ProgressCallback,
  stemOf,
  validateClientFile,
} from "./types";
import { recompressImageBytes } from "./canvasUtils";

const A4_W = 595.28;
const A4_H = 841.89;
const MARGIN = 18;

const LEVEL_SETTINGS = {
  low: { quality: 0.85, maxSide: 2400 },
  recommended: { quality: 0.7, maxSide: 1600 },
  high: { quality: 0.45, maxSide: 1100 },
} as const;

export async function mergePdfClient(
  files: File[],
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  if (files.length < 2) {
    throw new ProcessingError("Please add at least two PDF files to merge.", "need_two_files");
  }

  onProgress(5, "Validating PDF files");
  const merged = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    onProgress(10 + Math.round((75 * i) / files.length), `Adding file ${i + 1} of ${files.length}`);
    const bytes = await validateClientFile(file, "pdf");
    let src: PDFDocument;
    try {
      src = await PDFDocument.load(bytes, { ignoreEncryption: false });
    } catch {
      throw new ProcessingError(
        `"${file.name}" is password-protected or damaged and cannot be merged.`,
        "corrupt_file"
      );
    }
    const indices = src.getPageIndices();
    if (indices.length === 0) {
      throw new ProcessingError(`"${file.name}" has no pages.`, "empty_document");
    }
    const copied = await merged.copyPages(src, indices);
    for (const page of copied) {
      merged.addPage(page);
      totalPages += 1;
    }
  }

  onProgress(90, "Building merged PDF");
  const outBytes = await merged.save({ useObjectStreams: true });

  // Verify output
  const check = await PDFDocument.load(outBytes);
  if (check.getPageCount() !== totalPages || outBytes.byteLength === 0) {
    throw new ProcessingError("Merged PDF validation failed.");
  }

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(outBytes)], { type: MEDIA_TYPES.pdf }),
    filename: "merged.pdf",
    mediaType: MEDIA_TYPES.pdf,
    details: { pages: totalPages, files: files.length },
  };
}

export async function compressPdfClient(
  file: File,
  level: "low" | "recommended" | "high",
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(8, "Reading PDF");
  const origBytes = await validateClientFile(file, "pdf");
  const origSize = origBytes.byteLength;

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(origBytes, { ignoreEncryption: false });
  } catch {
    throw new ProcessingError(
      `"${file.name}" is password-protected or damaged and cannot be compressed.`,
      "corrupt_file"
    );
  }

  const origPages = doc.getPageCount();
  const { quality, maxSide } = LEVEL_SETTINGS[level];

  // Strip optional metadata to reduce overhead
  doc.setTitle("");
  doc.setAuthor("");
  doc.setSubject("");
  doc.setKeywords([]);
  doc.setCreator("");
  doc.setProducer("");

  // Inspect indirect objects and recompress embedded JPEG XObjects safely while preserving selectable text
  onProgress(25, "Optimizing embedded images");
  const entries = doc.context.enumerateIndirectObjects();
  let optimizedCount = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const [, obj] = entries[i];
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    const subtype = dict.get(PDFName.of("Subtype"));
    if (subtype !== PDFName.of("Image")) continue;
    // Skip images with alpha soft masks to preserve transparency
    if (dict.get(PDFName.of("SMask"))) continue;

    const filter = dict.get(PDFName.of("Filter"));
    if (filter === PDFName.of("DCTDecode")) {
      const raw = obj.contents;
      if (raw.byteLength >= 25_000) {
        const smaller = await recompressImageBytes(raw, "image/jpeg", quality, maxSide, "image/jpeg");
        if (smaller && smaller.byteLength < raw.byteLength) {
          // Read new dimensions from JPEG SOF marker if resized
          const dims = readJpegDimensions(smaller);
          if (dims) {
            dict.set(PDFName.of("Width"), PDFNumber.of(dims.width));
            dict.set(PDFName.of("Height"), PDFNumber.of(dims.height));
          }
          // Replace stream contents in-place
          (obj as unknown as { contents: Uint8Array }).contents = smaller;
          dict.set(PDFName.of("Length"), PDFNumber.of(smaller.byteLength));
          optimizedCount += 1;
        }
      }
    }
    if (i % 15 === 0) {
      onProgress(25 + Math.round((55 * i) / Math.max(entries.length, 1)), "Optimizing PDF streams");
    }
  }

  onProgress(86, "Saving optimized PDF");
  const candidate = await doc.save({ useObjectStreams: true, addDefaultPage: false });

  // Validate candidate
  let validCandidate = false;
  try {
    const verifyDoc = await PDFDocument.load(candidate);
    validCandidate = verifyDoc.getPageCount() === origPages && candidate.byteLength > 0;
  } catch {
    validCandidate = false;
  }

  const saved = origSize - candidate.byteLength;
  const reduced = validCandidate && saved > 0 && saved / origSize >= 0.01;
  const finalBytes = reduced ? candidate : origBytes;
  const finalSize = finalBytes.byteLength;
  const pct = reduced ? Math.round((saved / origSize) * 1000) / 10 : 0;

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(finalBytes)], { type: MEDIA_TYPES.pdf }),
    filename: `${stemOf(file.name)}-compressed.pdf`,
    mediaType: MEDIA_TYPES.pdf,
    details: {
      original_size: origSize,
      compressed_size: finalSize,
      saved_bytes: reduced ? saved : 0,
      reduction_percent: pct,
      reduced,
      optimized_images: optimizedCount,
      note: reduced
        ? "Optimized directly in your browser while preserving selectable text."
        : "This PDF is already well optimized — we could not reduce it further in the browser, so the original file is returned unchanged.",
    },
  };
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1];
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6];
      const width = (bytes[i + 7] << 8) | bytes[i + 8];
      return { width, height };
    }
    if (len < 2) break;
    i += 2 + len;
  }
  return null;
}

export async function imagesToPdfClient(
  images: { jpegBytes: Uint8Array; name: string }[],
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  if (images.length === 0) {
    throw new ProcessingError("Add at least one image first.", "no_images");
  }

  const doc = await PDFDocument.create();
  for (let i = 0; i < images.length; i += 1) {
    onProgress(5 + Math.round((85 * i) / images.length), `Adding image ${i + 1} of ${images.length}`);
    const item = images[i];
    const isPng =
      item.jpegBytes.length >= 4 &&
      item.jpegBytes[0] === 0x89 &&
      item.jpegBytes[1] === 0x50;
    const embedded = isPng
      ? await doc.embedPng(item.jpegBytes)
      : await doc.embedJpg(item.jpegBytes);

    const { width: iw, height: ih } = embedded;
    const landscape = iw > ih * 1.15;
    const pw = landscape ? A4_H : A4_W;
    const ph = landscape ? A4_W : A4_H;

    const page = doc.addPage([pw, ph]);
    const availW = pw - MARGIN * 2;
    const availH = ph - MARGIN * 2;
    const ratio = Math.min(availW / iw, availH / ih);
    const dw = iw * ratio;
    const dh = ih * ratio;

    page.drawImage(embedded, {
      x: MARGIN + (availW - dw) / 2,
      y: MARGIN + (availH - dh) / 2,
      width: dw,
      height: dh,
    });
  }

  onProgress(94, "Writing PDF");
  const outBytes = await doc.save({ useObjectStreams: true });
  const check = await PDFDocument.load(outBytes);
  if (check.getPageCount() !== images.length) {
    throw new ProcessingError("Generated PDF validation failed.");
  }

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(outBytes)], { type: MEDIA_TYPES.pdf }),
    filename: "images.pdf",
    mediaType: MEDIA_TYPES.pdf,
    details: { pages: images.length },
  };
}
