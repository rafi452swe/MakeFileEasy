import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { Document as DocxDocument, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow } from "docx";
import {
  ProcessingError,
  buildImagesPdfClient,
  runClientTool,
} from "@/lib/processors";
import { validateClientFile } from "@/lib/processors/types";

function blobToBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

// Polyfill File.prototype.arrayBuffer if jsdom lacks it
function makeFile(bytes: Uint8Array, name: string, type: string): File {
  const copy = new Uint8Array(bytes);
  const f = new File([copy], name, { type });
  if (typeof f.arrayBuffer !== "function") {
    Object.defineProperty(f, "arrayBuffer", {
      value: async () => copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength),
    });
  }
  return f;
}

async function samplePdfFile(text: string, name = "sample.pdf"): Promise<File> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText(text, { x: 50, y: 760, size: 18, font });
  page.drawText("Body text paragraph for testing.", { x: 50, y: 720, size: 12, font });
  const bytes = await doc.save();
  return makeFile(bytes, name, "application/pdf");
}

async function sampleDocxFile(title: string, body: string, name = "sample.docx"): Promise<File> {
  const doc = new DocxDocument({
    sections: [
      {
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ text: body }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph("Col A")] }),
                  new TableCell({ children: [new Paragraph("Col B")] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph("Val 1")] }),
                  new TableCell({ children: [new Paragraph("Val 2")] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  const buf = await blobToBytes(blob);
  return makeFile(
    buf,
    name,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
}

async function samplePptxFile(title: string, bullet: string, name = "sample.pptx"): Promise<File> {
  const PptxGenJS = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJS();
  const s = pptx.addSlide();
  s.addText(title, { x: 0.5, y: 0.5, w: 9, h: 0.8, fontSize: 24, bold: true });
  s.addText(bullet, { x: 0.5, y: 1.6, w: 9, h: 1, fontSize: 16 });
  const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  return makeFile(
    out,
    name,
    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  );
}

// Minimal valid 1x1 PNG bytes
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

const noop = () => {};

describe("Client-side browser processors (real sample files)", () => {
  it("merges multiple PDFs and preserves page count", async () => {
    const f1 = await samplePdfFile("Page One", "a.pdf");
    const f2 = await samplePdfFile("Page Two", "b.pdf");
    const out = await runClientTool("merge-pdf", [f1, f2], {}, noop);
    expect(out.filename).toBe("merged.pdf");
    const doc = await PDFDocument.load(await blobToBytes(out.blob));
    expect(doc.getPageCount()).toBe(2);
  });

  it("compresses PDF honestly without corrupting pages", async () => {
    const f1 = await samplePdfFile("Compress Me", "a.pdf");
    const out = await runClientTool("compress-pdf", [f1], { level: "high" }, noop);
    expect(out.filename).toBe("a-compressed.pdf");
    const doc = await PDFDocument.load(await blobToBytes(out.blob));
    expect(doc.getPageCount()).toBe(1);
    expect(typeof out.details.original_size).toBe("number");
    expect(typeof out.details.compressed_size).toBe("number");
  });

  it("assembles multiple images into an A4 PDF", async () => {
    const out = await buildImagesPdfClient(
      [
        { jpegBytes: TINY_PNG, name: "one.png" },
        { jpegBytes: TINY_PNG, name: "two.png" },
      ],
      noop
    );
    expect(out.filename).toBe("images.pdf");
    const doc = await PDFDocument.load(await blobToBytes(out.blob));
    expect(doc.getPageCount()).toBe(2);
  });

  it("converts Word DOCX to valid PDF (best-effort) with honest note", async () => {
    const f = await sampleDocxFile("Quarterly Update", "Revenue grew cleanly.");
    const out = await runClientTool("word-to-pdf", [f], {}, noop);
    expect(out.filename).toBe("sample.pdf");
    const doc = await PDFDocument.load(await blobToBytes(out.blob));
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(String(out.details.note)).toMatch(/best-effort/i);
  });

  it("converts Word DOCX to valid PPTX", async () => {
    const f = await sampleDocxFile("Launch Plan", "Step 1: Ship cleanly.");
    const out = await runClientTool("word-to-pptx", [f], {}, noop);
    expect(out.filename).toBe("sample.pptx");
    const zip = await JSZip.loadAsync(await blobToBytes(out.blob));
    expect(zip.file("ppt/presentation.xml")).toBeTruthy();
    expect(Number(out.details.slides)).toBeGreaterThanOrEqual(1);
  });

  it("converts PowerPoint PPTX to valid Word DOCX", async () => {
    const f = await samplePptxFile("Slide Title", "Important bullet point");
    const out = await runClientTool("pptx-to-word", [f], {}, noop);
    expect(out.filename).toBe("sample.docx");
    const zip = await JSZip.loadAsync(await blobToBytes(out.blob));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Slide Title");
    expect(xml).toContain("Important bullet point");
  });

  it("converts PowerPoint PPTX to valid 16:9 PDF (best-effort) with honest note", async () => {
    const f = await samplePptxFile("Deck Title", "Key takeaway");
    const out = await runClientTool("pptx-to-pdf", [f], {}, noop);
    expect(out.filename).toBe("sample.pdf");
    const doc = await PDFDocument.load(await blobToBytes(out.blob));
    expect(doc.getPageCount()).toBe(1);
    expect(String(out.details.note)).toMatch(/best-effort/i);
  });

  it("merges multiple Word DOCX files preserving content in order", async () => {
    const f1 = await sampleDocxFile("First Doc", "Alpha content", "a.docx");
    const f2 = await sampleDocxFile("Second Doc", "Beta content", "b.docx");
    const out = await runClientTool("merge-word", [f1, f2], {}, noop);
    expect(out.filename).toBe("merged.docx");
    const zip = await JSZip.loadAsync(await blobToBytes(out.blob));
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml.indexOf("Alpha content")).toBeLessThan(xml.indexOf("Beta content"));
  });

  it("merges multiple PowerPoint PPTX files preserving slides", async () => {
    const f1 = await samplePptxFile("Deck One", "Point A", "a.pptx");
    const f2 = await samplePptxFile("Deck Two", "Point B", "b.pptx");
    const out = await runClientTool("merge-pptx", [f1, f2], {}, noop);
    expect(out.filename).toBe("merged.pptx");
    expect(out.details.slides).toBe(2);
    const zip = await JSZip.loadAsync(await blobToBytes(out.blob));
    expect(zip.file("ppt/slides/slide1.xml")).toBeTruthy();
    expect(zip.file("ppt/slides/slide2.xml")).toBeTruthy();
  });

  it("compresses Word DOCX and PowerPoint PPTX safely", async () => {
    const w = await sampleDocxFile("Compress Word", "Body text");
    const wOut = await runClientTool("compress-word", [w], { level: "recommended" }, noop);
    expect((await JSZip.loadAsync(await blobToBytes(wOut.blob))).file("word/document.xml")).toBeTruthy();

    const p = await samplePptxFile("Compress Deck", "Bullet");
    const pOut = await runClientTool("compress-pptx", [p], { level: "recommended" }, noop);
    expect((await JSZip.loadAsync(await blobToBytes(pOut.blob))).file("ppt/presentation.xml")).toBeTruthy();
  });

  it("rejects empty files, spoofed extensions, and legacy OLE2 .doc/.ppt files cleanly", async () => {
    const empty = makeFile(new Uint8Array([]), "empty.pdf", "application/pdf");
    await expect(validateClientFile(empty, "pdf")).rejects.toThrow(ProcessingError);

    const fakePdf = makeFile(new TextEncoder().encode("not a pdf"), "fake.pdf", "application/pdf");
    await expect(validateClientFile(fakePdf, "pdf")).rejects.toThrow(/valid PDF/i);

    const legacyDoc = makeFile(
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
      "old.doc",
      "application/msword"
    );
    await expect(validateClientFile(legacyDoc, "docx")).rejects.toThrow(/legacy binary \.doc/i);
  });
});
