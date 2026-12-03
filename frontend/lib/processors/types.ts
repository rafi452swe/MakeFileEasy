import JSZip from "jszip";

export type ProgressCallback = (progress: number, stage: string) => void;

export interface ProcessedOutput {
  blob: Blob;
  filename: string;
  mediaType: string;
  details: Record<string, unknown>;
}

export class ProcessingError extends Error {
  code: string;
  constructor(message: string, code = "processing_failed") {
    super(message);
    this.name = "ProcessingError";
    this.code = code;
  }
}

export const CLIENT_MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB per file

export const MEDIA_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;

export function stemOf(name: string): string {
  const clean = name.replace(/[/\\]+/g, "").trim() || "file";
  const dot = clean.lastIndexOf(".");
  return dot > 0 ? clean.slice(0, dot) : clean;
}

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWithBytes(buf: Uint8Array, prefix: number[]): boolean {
  if (buf.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (buf[i] !== prefix[i]) return false;
  }
  return true;
}

export type ExpectedKind = "pdf" | "docx" | "pptx" | "image";

/**
 * Validates file size, extension, and actual file magic bytes/internal structure.
 * Rejects empty files, spoofed extensions, and legacy binary .doc/.ppt files with clear messages.
 */
export async function validateClientFile(
  file: File,
  expected: ExpectedKind
): Promise<Uint8Array> {
  if (file.size === 0) {
    throw new ProcessingError(`"${file.name}" is empty.`, "empty_file");
  }
  if (file.size > CLIENT_MAX_FILE_BYTES) {
    throw new ProcessingError(
      `"${file.name}" exceeds the 50 MB browser processing limit.`,
      "file_too_large"
    );
  }

  const lower = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (startsWithBytes(bytes, OLE2_MAGIC)) {
    const ext = lower.endsWith(".doc") ? ".doc" : lower.endsWith(".ppt") ? ".ppt" : "legacy Office";
    const target = ext === ".ppt" ? ".pptx" : ".docx";
    throw new ProcessingError(
      `"${file.name}" uses the legacy binary ${ext} format, which cannot be processed directly in the browser. Please re-save it as ${target} in Word/PowerPoint/Google Docs and upload again.`,
      "legacy_format"
    );
  }

  if (expected === "pdf") {
    if (!lower.endsWith(".pdf")) {
      throw new ProcessingError(`"${file.name}" must be a .pdf file.`, "unsupported_type");
    }
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
    if (!head.includes("%PDF-")) {
      throw new ProcessingError(
        `"${file.name}" does not look like a valid PDF file. It may be damaged or renamed.`,
        "signature_mismatch"
      );
    }
    return bytes;
  }

  if (expected === "image") {
    const isJpeg = startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    const isPng = startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const isWebp =
      startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
      bytes.length >= 12 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    if (!isJpeg && !isPng && !isWebp) {
      throw new ProcessingError(
        `"${file.name}" is not a valid JPG, PNG, or WEBP image.`,
        "signature_mismatch"
      );
    }
    return bytes;
  }

  // OOXML (docx / pptx)
  const wantExt = expected === "docx" ? ".docx" : ".pptx";
  if (!lower.endsWith(wantExt)) {
    throw new ProcessingError(
      `"${file.name}" must be a ${wantExt.toUpperCase()} file.`,
      "unsupported_type"
    );
  }
  if (!startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    throw new ProcessingError(
      `"${file.name}" is not a valid ${wantExt.toUpperCase()} document.`,
      "signature_mismatch"
    );
  }

  try {
    const zip = await JSZip.loadAsync(bytes);
    const marker = expected === "docx" ? "word/document.xml" : "ppt/presentation.xml";
    if (!zip.file("[Content_Types].xml") || !zip.file(marker)) {
      throw new ProcessingError(
        `"${file.name}" is missing required ${wantExt.toUpperCase()} structure.`,
        "signature_mismatch"
      );
    }
  } catch (err) {
    if (err instanceof ProcessingError) throw err;
    throw new ProcessingError(
      `"${file.name}" is damaged or password-protected and cannot be opened.`,
      "corrupt_file"
    );
  }

  return bytes;
}

/**
 * Normalize text for pdf-lib's built-in StandardFonts (WinAnsi encoding)
 * so non-WinAnsi Unicode characters never throw encoding errors.
 */
export function toWinAnsiSafe(text: string): string {
  return text
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013|\u2014/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF\n\t]/g, " ");
}
