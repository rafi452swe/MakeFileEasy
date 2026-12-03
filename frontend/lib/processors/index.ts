import {
  ProcessedOutput,
  ProcessingError,
  ProgressCallback,
  validateClientFile,
} from "./types";
import { scanAndEnhanceImage, EnhancedImageResult } from "./canvasUtils";
import { compressPdfClient, imagesToPdfClient, mergePdfClient } from "./pdfTools";
import { compressOoxmlClient, mergePptxClient, mergeWordClient } from "./ooxmlCompressMerge";
import {
  pdfToPptxClient,
  pdfToWordClient,
  pptxToPdfClient,
  pptxToWordClient,
  wordToPdfClient,
  wordToPptxClient,
} from "./convertTools";

export { ProcessingError };
export type { ProcessedOutput, ProgressCallback, EnhancedImageResult };

export async function runClientTool(
  toolId: string,
  files: File[],
  options: { level?: "low" | "recommended" | "high"; mode?: "editable" | "layout" },
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  const level = options.level ?? "recommended";

  switch (toolId) {
    case "word-to-pdf":
      return wordToPdfClient(files[0], onProgress);
    case "word-to-pptx":
      return wordToPptxClient(files[0], onProgress);
    case "pdf-to-word":
      return pdfToWordClient(files[0], onProgress);
    case "pdf-to-pptx":
      return pdfToPptxClient(files[0], onProgress);
    case "pptx-to-word":
      return pptxToWordClient(files[0], onProgress);
    case "pptx-to-pdf":
      return pptxToPdfClient(files[0], onProgress);
    case "merge-pdf":
      return mergePdfClient(files, onProgress);
    case "merge-word":
      return mergeWordClient(files, onProgress);
    case "merge-pptx":
      return mergePptxClient(files, onProgress);
    case "compress-pdf":
      return compressPdfClient(files[0], level, onProgress);
    case "compress-word":
      return compressOoxmlClient(files[0], "docx", level, onProgress);
    case "compress-pptx":
      return compressOoxmlClient(files[0], "pptx", level, onProgress);
    default:
      throw new ProcessingError("Unknown tool.", "unknown_tool");
  }
}

export async function processUploadedImageClient(file: File): Promise<EnhancedImageResult> {
  await validateClientFile(file, "image");
  return scanAndEnhanceImage(file);
}

export async function buildImagesPdfClient(
  images: { jpegBytes: Uint8Array; name: string }[],
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  return imagesToPdfClient(images, onProgress);
}
