import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  Document as DocxDocument,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import {
  MEDIA_TYPES,
  ProcessedOutput,
  ProcessingError,
  ProgressCallback,
  stemOf,
  toWinAnsiSafe,
  validateClientFile,
} from "./types";

// ------------------------------------------------------------------ PDF.js loader
async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjs;
}

interface PdfLine {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  bold: boolean;
}

interface ParsedPdfPage {
  width: number;
  height: number;
  lines: PdfLine[];
  pngBytes?: Uint8Array;
}

async function extractPdfPages(
  bytes: Uint8Array,
  onProgress: ProgressCallback,
  renderImagesWhenEmpty = true
): Promise<ParsedPdfPage[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useWorkerFetch: false,
  });
  const pdf = await loadingTask.promise;
  const pages: ParsedPdfPage[] = [];

  for (let p = 1; p <= pdf.numPages; p += 1) {
    onProgress(10 + Math.round((50 * (p - 1)) / pdf.numPages), `Reading PDF page ${p} of ${pdf.numPages}`);
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    // Group spans into visual lines by Y coordinate
    const lineBuckets: { y: number; items: { x: number; text: string; size: number; bold: boolean }[] }[] = [];
    for (const raw of textContent.items) {
      if (!("str" in raw)) continue;
      const str = raw.str;
      if (!str || !str.trim()) continue;
      const tx = raw.transform;
      const x = tx[4];
      const y = viewport.height - tx[5]; // top-down
      const size = Math.max(6, Math.hypot(tx[0], tx[1]) || raw.height || 12);
      const fontName = (raw.fontName || "").toLowerCase();
      const bold = fontName.includes("bold") || fontName.includes("black") || fontName.includes("heavy");

      let bucket = lineBuckets.find((b) => Math.abs(b.y - y) <= Math.max(3, size * 0.45));
      if (!bucket) {
        bucket = { y, items: [] };
        lineBuckets.push(bucket);
      }
      bucket.items.push({ x, text: str, size, bold });
    }

    lineBuckets.sort((a, b) => a.y - b.y);
    const lines: PdfLine[] = lineBuckets.map((b) => {
      b.items.sort((a, c) => a.x - c.x);
      const text = b.items.map((it) => it.text).join(" ").replace(/\s+/g, " ").trim();
      const maxSize = Math.max(...b.items.map((it) => it.size));
      return {
        text,
        x: b.items[0].x,
        y: b.y,
        fontSize: maxSize,
        bold: b.items.some((it) => it.bold),
      };
    });

    let pngBytes: Uint8Array | undefined;
    if (lines.length === 0 && renderImagesWhenEmpty && typeof document !== "undefined") {
      const renderVp = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(renderVp.width);
      canvas.height = Math.round(renderVp.height);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
        if (blob) pngBytes = new Uint8Array(await blob.arrayBuffer());
      }
      canvas.width = 0;
      canvas.height = 0;
    }

    pages.push({ width: viewport.width, height: viewport.height, lines, pngBytes });
  }

  await loadingTask.destroy();
  return pages;
}

// ------------------------------------------------------------------ 1. PDF -> Word
export async function pdfToWordClient(
  file: File,
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(5, "Validating PDF");
  const bytes = await validateClientFile(file, "pdf");
  const pages = await extractPdfPages(bytes, onProgress, true);
  if (pages.length === 0) throw new ProcessingError("The PDF has no pages.");

  const hasText = pages.some((p) => p.lines.length > 0);
  const children: (Paragraph | Table)[] = [];

  for (let i = 0; i < pages.length; i += 1) {
    const pg = pages[i];
    onProgress(65 + Math.round((25 * i) / pages.length), `Building Word page ${i + 1} of ${pages.length}`);

    if (pg.lines.length > 0) {
      for (const line of pg.lines) {
        const isHeading = line.fontSize >= 17;
        children.push(
          new Paragraph({
            heading: isHeading ? HeadingLevel.HEADING_2 : undefined,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: line.text,
                bold: line.bold || isHeading,
                size: Math.min(48, Math.max(18, Math.round(line.fontSize * 2))),
              }),
            ],
          })
        );
      }
    } else if (pg.pngBytes) {
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              data: pg.pngBytes,
              type: "png",
              transformation: { width: 580, height: Math.round((580 * pg.height) / Math.max(pg.width, 1)) },
            }),
          ],
        })
      );
    }

    if (i < pages.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  if (children.length === 0) {
    throw new ProcessingError("No extractable content was found in this PDF.");
  }

  onProgress(92, "Packaging DOCX");
  const doc = new DocxDocument({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  if (blob.size === 0) throw new ProcessingError("Generated Word document is empty.");

  onProgress(100, "Done");
  return {
    blob,
    filename: `${stemOf(file.name)}.docx`,
    mediaType: MEDIA_TYPES.docx,
    details: {
      pages: pages.length,
      editable: hasText,
      fidelity: hasText ? "good" : "image",
      note: hasText
        ? "Text is fully editable in Word. Complex multi-column or graphic PDF layouts may be simplified."
        : "This PDF has no selectable text layer (it is a scan), so each page was embedded as an image. Text is not editable.",
    },
  };
}

// ------------------------------------------------------------------ 2. PDF -> PPTX
export async function pdfToPptxClient(
  file: File,
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(5, "Validating PDF");
  const bytes = await validateClientFile(file, "pdf");
  const pages = await extractPdfPages(bytes, onProgress, true);
  if (pages.length === 0) throw new ProcessingError("The PDF has no pages.");

  const PptxGenJS = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJS();

  const first = pages[0];
  const slideW = 13.333;
  const slideH = Math.max(4, Math.min(18, (slideW * first.height) / Math.max(first.width, 1)));
  pptx.defineLayout({ name: "PDF_MATCH", width: slideW, height: slideH });
  pptx.layout = "PDF_MATCH";

  let editablePages = 0;

  for (let i = 0; i < pages.length; i += 1) {
    const pg = pages[i];
    onProgress(62 + Math.round((28 * i) / pages.length), `Building slide ${i + 1} of ${pages.length}`);
    const slide = pptx.addSlide();

    if (pg.lines.length > 0) {
      editablePages += 1;
      const sx = slideW / Math.max(pg.width, 1);
      const sy = slideH / Math.max(pg.height, 1);
      for (const line of pg.lines) {
        const x = Math.max(0.2, Math.min(slideW - 1.5, line.x * sx));
        const y = Math.max(0.15, Math.min(slideH - 0.5, line.y * sy));
        slide.addText(line.text, {
          x,
          y,
          w: Math.max(2, slideW - x - 0.3),
          h: Math.max(0.35, (line.fontSize * 1.4) / 72),
          fontSize: Math.max(9, Math.min(36, Math.round(line.fontSize * 0.9))),
          bold: line.bold,
          color: "1F2937",
          margin: 0,
        });
      }
    } else if (pg.pngBytes) {
      slide.addImage({
        data: `image/png;base64,${uint8ToBase64(pg.pngBytes)}`,
        x: 0,
        y: 0,
        w: slideW,
        h: slideH,
      });
    }
  }

  onProgress(92, "Packaging PPTX");
  const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  if (!out || out.byteLength === 0) throw new ProcessingError("Generated presentation is empty.");

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(out)], { type: MEDIA_TYPES.pptx }),
    filename: `${stemOf(file.name)}.pptx`,
    mediaType: MEDIA_TYPES.pptx,
    details: {
      pages: pages.length,
      editable: editablePages > 0,
      fidelity: editablePages > 0 ? "layout-preserving" : "image",
      note:
        editablePages > 0
          ? `${editablePages} of ${pages.length} slide(s) contain editable text boxes positioned from the PDF. Complex vector graphics and custom fonts may be simplified.`
          : "This PDF has no text layer (it is a scan), so every slide is an image of the page. Text is not editable.",
    },
  };
}

// ------------------------------------------------------------------ Shared OOXML parsers
type DocxBlock =
  | { kind: "heading"; text: string; level: number }
  | { kind: "para"; text: string }
  | { kind: "table"; rows: string[][] }
  | { kind: "image"; bytes: Uint8Array; ext: string };

async function parseDocxBlocks(bytes: Uint8Array): Promise<DocxBlock[]> {
  const zip = await JSZip.loadAsync(bytes);
  const docXml = await zip.file("word/document.xml")!.async("string");
  const parser = new DOMParser();
  const doc = parser.parseFromString(docXml, "application/xml");
  const body = doc.getElementsByTagNameNS("*", "body")[0];
  if (!body) return [];

  // Map rId -> target path
  const ridMap = new Map<string, string>();
  const relsFile = zip.file("word/_rels/document.xml.rels");
  if (relsFile) {
    const relsDoc = parser.parseFromString(await relsFile.async("string"), "application/xml");
    const rels = relsDoc.getElementsByTagName("Relationship");
    for (let i = 0; i < rels.length; i += 1) {
      ridMap.set(rels[i].getAttribute("Id") || "", rels[i].getAttribute("Target") || "");
    }
  }

  const blocks: DocxBlock[] = [];

  for (let i = 0; i < body.children.length; i += 1) {
    const child = body.children[i];
    if (child.localName === "p") {
      const pStyle = child.getElementsByTagNameNS("*", "pStyle")[0];
      const styleVal = (pStyle?.getAttribute("w:val") || pStyle?.getAttribute("val") || "").toLowerCase();
      const texts = Array.from(child.getElementsByTagNameNS("*", "t")).map((t) => t.textContent || "");
      const text = texts.join("").trim();

      if (text) {
        if (styleVal === "title") {
          blocks.push({ kind: "heading", text, level: 1 });
        } else if (styleVal.startsWith("heading")) {
          const lvl = Number(styleVal.replace(/\D/g, "")) || 1;
          blocks.push({ kind: "heading", text, level: lvl });
        } else {
          blocks.push({ kind: "para", text });
        }
      }

      // Embedded pictures in paragraph
      const blips = child.getElementsByTagNameNS("*", "blip");
      for (let b = 0; b < blips.length; b += 1) {
        const rid =
          blips[b].getAttribute("r:embed") ||
          blips[b].getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed");
        if (!rid) continue;
        const target = ridMap.get(rid);
        if (!target) continue;
        const path = target.startsWith("/") ? target.slice(1) : `word/${target.replace(/^\.\//, "")}`;
        const entry = zip.file(path);
        if (entry) {
          const ext = (path.split(".").pop() || "png").toLowerCase();
          blocks.push({ kind: "image", bytes: await entry.async("uint8array"), ext });
        }
      }
    } else if (child.localName === "tbl") {
      const rows: string[][] = [];
      const trs = child.getElementsByTagNameNS("*", "tr");
      for (let r = 0; r < trs.length; r += 1) {
        const cells: string[] = [];
        const tcs = trs[r].getElementsByTagNameNS("*", "tc");
        for (let c = 0; c < tcs.length; c += 1) {
          const cellText = Array.from(tcs[c].getElementsByTagNameNS("*", "t"))
            .map((t) => t.textContent || "")
            .join("")
            .trim();
          cells.push(cellText);
        }
        if (cells.length) rows.push(cells);
      }
      if (rows.length) blocks.push({ kind: "table", rows });
    }
  }

  return blocks;
}

interface ParsedSlide {
  index: number;
  title: string;
  bullets: string[];
  tables: string[][][];
  images: { bytes: Uint8Array; ext: string }[];
  notes: string;
}

async function parsePptxSlides(bytes: Uint8Array): Promise<ParsedSlide[]> {
  const zip = await JSZip.loadAsync(bytes);
  const parser = new DOMParser();
  const presDoc = parser.parseFromString(
    await zip.file("ppt/presentation.xml")!.async("string"),
    "application/xml"
  );
  const presRelsDoc = parser.parseFromString(
    await zip.file("ppt/_rels/presentation.xml.rels")!.async("string"),
    "application/xml"
  );

  const relMap = new Map<string, string>();
  const relEls = presRelsDoc.getElementsByTagName("Relationship");
  for (let i = 0; i < relEls.length; i += 1) {
    relMap.set(relEls[i].getAttribute("Id") || "", relEls[i].getAttribute("Target") || "");
  }

  const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const sldIds = presDoc.getElementsByTagNameNS("*", "sldId");
  const slides: ParsedSlide[] = [];

  for (let i = 0; i < sldIds.length; i += 1) {
    const rid = sldIds[i].getAttributeNS(R_NS, "id") || sldIds[i].getAttribute("r:id") || "";
    const target = relMap.get(rid);
    if (!target) continue;
    const slidePath = target.startsWith("/") ? target.slice(1) : `ppt/${target.replace(/^\.\//, "")}`;
    const slideEntry = zip.file(slidePath);
    if (!slideEntry) continue;

    const sDoc = parser.parseFromString(await slideEntry.async("string"), "application/xml");
    const slideFilename = slidePath.split("/").pop()!;
    const sRelsEntry = zip.file(`ppt/slides/_rels/${slideFilename}.rels`);
    const sRels = new Map<string, { type: string; target: string }>();
    if (sRelsEntry) {
      const rDoc = parser.parseFromString(await sRelsEntry.async("string"), "application/xml");
      const rels = rDoc.getElementsByTagName("Relationship");
      for (let r = 0; r < rels.length; r += 1) {
        sRels.set(rels[r].getAttribute("Id") || "", {
          type: rels[r].getAttribute("Type") || "",
          target: rels[r].getAttribute("Target") || "",
        });
      }
    }

    let title = "";
    const bullets: string[] = [];
    const tables: string[][][] = [];
    const images: { bytes: Uint8Array; ext: string }[] = [];

    // Shapes with text
    const sps = sDoc.getElementsByTagNameNS("*", "sp");
    for (let s = 0; s < sps.length; s += 1) {
      const sp = sps[s];
      const ph = sp.getElementsByTagNameNS("*", "ph")[0];
      const phType = (ph?.getAttribute("type") || "").toLowerCase();
      const paras = sp.getElementsByTagNameNS("*", "p");
      const lines: string[] = [];
      for (let p = 0; p < paras.length; p += 1) {
        const txt = Array.from(paras[p].getElementsByTagNameNS("*", "t"))
          .map((t) => t.textContent || "")
          .join("")
          .trim();
        if (txt) lines.push(txt);
      }
      if (!lines.length) continue;
      if (!title && (phType === "title" || phType === "ctrtitle")) {
        title = lines.join(" ");
      } else {
        bullets.push(...lines);
      }
    }

    if (!title && bullets.length > 0) {
      title = bullets.shift()!;
    }

    // Tables
    const tbls = sDoc.getElementsByTagNameNS("*", "tbl");
    for (let t = 0; t < tbls.length; t += 1) {
      const rows: string[][] = [];
      const trs = tbls[t].getElementsByTagNameNS("*", "tr");
      for (let r = 0; r < trs.length; r += 1) {
        const cells: string[] = [];
        const tcs = trs[r].getElementsByTagNameNS("*", "tc");
        for (let c = 0; c < tcs.length; c += 1) {
          cells.push(
            Array.from(tcs[c].getElementsByTagNameNS("*", "t"))
              .map((el) => el.textContent || "")
              .join("")
              .trim()
          );
        }
        if (cells.length) rows.push(cells);
      }
      if (rows.length) tables.push(rows);
    }

    // Images
    const blips = sDoc.getElementsByTagNameNS("*", "blip");
    for (let b = 0; b < blips.length; b += 1) {
      const id = blips[b].getAttributeNS(R_NS, "embed") || blips[b].getAttribute("r:embed");
      if (!id) continue;
      const rel = sRels.get(id);
      if (!rel || !rel.type.endsWith("/image")) continue;
      const imgPath = rel.target.startsWith("../") ? `ppt/${rel.target.slice(3)}` : `ppt/slides/${rel.target}`;
      const imgEntry = zip.file(imgPath);
      if (imgEntry) {
        images.push({
          bytes: await imgEntry.async("uint8array"),
          ext: (imgPath.split(".").pop() || "png").toLowerCase(),
        });
      }
    }

    // Speaker notes
    let notes = "";
    for (const rel of sRels.values()) {
      if (rel.type.endsWith("/notesSlide")) {
        const nPath = rel.target.startsWith("../") ? `ppt/${rel.target.slice(3)}` : `ppt/slides/${rel.target}`;
        const nEntry = zip.file(nPath);
        if (nEntry) {
          const nDoc = parser.parseFromString(await nEntry.async("string"), "application/xml");
          const texts = Array.from(nDoc.getElementsByTagNameNS("*", "t"))
            .map((t) => t.textContent || "")
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
          if (texts && texts !== String(i + 1)) notes = texts;
        }
      }
    }

    slides.push({ index: i + 1, title: title || `Slide ${i + 1}`, bullets, tables, images, notes });
  }

  return slides;
}

// ------------------------------------------------------------------ 3. Word -> PPTX
export async function wordToPptxClient(
  file: File,
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(8, "Reading Word document");
  const bytes = await validateClientFile(file, "docx");
  const blocks = await parseDocxBlocks(bytes);
  if (blocks.length === 0) throw new ProcessingError("The Word document has no content to convert.");

  const PptxGenJS = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";

  let currentTitle = stemOf(file.name);
  let currentBullets: string[] = [];
  let slideCount = 0;

  const flushTextSlide = () => {
    if (currentBullets.length === 0) return;
    // Chunk bullets so slides stay readable
    for (let i = 0; i < currentBullets.length; i += 7) {
      const chunk = currentBullets.slice(i, i + 7);
      const slide = pptx.addSlide();
      slide.addText(i === 0 ? currentTitle : `${currentTitle} (cont.)`, {
        x: 0.6,
        y: 0.45,
        w: 12.1,
        h: 0.75,
        fontSize: 26,
        bold: true,
        color: "1F2937",
      });
      slide.addText(
        chunk.map((line) => ({ text: line, options: { bullet: true, breakLine: true } })),
        {
          x: 0.7,
          y: 1.4,
          w: 11.9,
          h: 5.5,
          fontSize: 16,
          color: "374151",
          valign: "top",
        }
      );
      slideCount += 1;
    }
    currentBullets = [];
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const blk = blocks[i];
    onProgress(15 + Math.round((70 * i) / blocks.length), "Building PowerPoint slides");

    if (blk.kind === "heading") {
      if (slideCount === 0 && currentBullets.length === 0 && blk.level === 1) {
        const titleSlide = pptx.addSlide();
        titleSlide.addText(blk.text, {
          x: 0.8,
          y: 2.3,
          w: 11.7,
          h: 1.4,
          fontSize: 38,
          bold: true,
          align: "center",
          color: "111827",
        });
        titleSlide.addText("Converted by MakeFileEasy", {
          x: 0.8,
          y: 3.9,
          w: 11.7,
          h: 0.6,
          fontSize: 16,
          align: "center",
          color: "6B7280",
        });
        currentTitle = blk.text;
        slideCount += 1;
      } else {
        flushTextSlide();
        currentTitle = blk.text;
      }
    } else if (blk.kind === "para") {
      currentBullets.push(blk.text);
    } else if (blk.kind === "table") {
      flushTextSlide();
      const slide = pptx.addSlide();
      slide.addText(currentTitle || "Table", {
        x: 0.6,
        y: 0.45,
        w: 12.1,
        h: 0.7,
        fontSize: 24,
        bold: true,
        color: "1F2937",
      });
      slide.addTable(
        blk.rows.slice(0, 15).map((r) => r.map((text) => ({ text }))),
        {
          x: 0.6,
          y: 1.35,
          w: 12.1,
          fontSize: 12,
          border: { pt: 1, color: "D1D5DB" },
        }
      );
      slideCount += 1;
    } else if (blk.kind === "image") {
      flushTextSlide();
      const mime = blk.ext === "png" ? "image/png" : "image/jpeg";
      if (blk.ext === "png" || blk.ext === "jpg" || blk.ext === "jpeg") {
        const slide = pptx.addSlide();
        slide.addText(currentTitle || "Image", {
          x: 0.6,
          y: 0.4,
          w: 12.1,
          h: 0.65,
          fontSize: 22,
          bold: true,
          color: "1F2937",
        });
        slide.addImage({
          data: `${mime};base64,${uint8ToBase64(blk.bytes)}`,
          x: 1.5,
          y: 1.3,
          w: 10.3,
          h: 5.5,
          sizing: { type: "contain", w: 10.3, h: 5.5 },
        });
        slideCount += 1;
      }
    }
  }
  flushTextSlide();

  if (slideCount === 0) throw new ProcessingError("No slides could be generated from this document.");

  onProgress(92, "Packaging PPTX");
  const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(out)], { type: MEDIA_TYPES.pptx }),
    filename: `${stemOf(file.name)}.pptx`,
    mediaType: MEDIA_TYPES.pptx,
    details: {
      slides: slideCount,
      editable: true,
      fidelity: "restructured",
      note: "Headings became slide titles; text, tables, and images were placed on editable slides directly in your browser.",
    },
  };
}

// ------------------------------------------------------------------ 4. PPTX -> Word
export async function pptxToWordClient(
  file: File,
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(8, "Reading PowerPoint presentation");
  const bytes = await validateClientFile(file, "pptx");
  const slides = await parsePptxSlides(bytes);
  if (slides.length === 0) throw new ProcessingError("This presentation has no slides.");

  const children: (Paragraph | Table)[] = [];

  for (let i = 0; i < slides.length; i += 1) {
    const s = slides[i];
    onProgress(15 + Math.round((70 * i) / slides.length), `Converting slide ${i + 1} of ${slides.length}`);

    children.push(
      new Paragraph({
        text: s.title,
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 160 },
      })
    );

    for (const line of s.bullets) {
      children.push(
        new Paragraph({
          text: line,
          bullet: { level: 0 },
          spacing: { after: 80 },
        })
      );
    }

    for (const rows of s.tables) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: rows.map(
            (r) =>
              new TableRow({
                children: r.map(
                  (cellText) =>
                    new TableCell({
                      children: [new Paragraph(cellText)],
                    })
                ),
              })
          ),
        })
      );
    }

    for (const img of s.images) {
      if (img.ext === "png" || img.ext === "jpg" || img.ext === "jpeg") {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 120 },
            children: [
              new ImageRun({
                data: img.bytes,
                type: img.ext === "png" ? "png" : "jpg",
                transformation: { width: 460, height: 300 },
              }),
            ],
          })
        );
      }
    }

    if (s.notes) {
      children.push(
        new Paragraph({
          spacing: { before: 140 },
          children: [new TextRun({ text: `Speaker notes: ${s.notes}`, italics: true, size: 18 })],
        })
      );
    }

    if (i < slides.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  onProgress(92, "Packaging DOCX");
  const doc = new DocxDocument({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  if (blob.size === 0) throw new ProcessingError("Generated Word document is empty.");

  onProgress(100, "Done");
  return {
    blob,
    filename: `${stemOf(file.name)}.docx`,
    mediaType: MEDIA_TYPES.docx,
    details: {
      slides: slides.length,
      editable: true,
      fidelity: "restructured",
      note: "Each slide became an editable Word page with its title, bullet text, tables, pictures, and speaker notes. Slide themes and animations are not reproduced.",
    },
  };
}

// ------------------------------------------------------------------ 5. Word -> PDF (Best-effort client-side)
export async function wordToPdfClient(
  file: File,
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(8, "Reading Word document");
  const bytes = await validateClientFile(file, "docx");
  const blocks = await parseDocxBlocks(bytes);
  if (blocks.length === 0) throw new ProcessingError("The Word document has no content to convert.");

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 52;
  const maxW = pageW - margin * 2;

  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([pageW, pageH]);
      y = pageH - margin;
    }
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const blk = blocks[i];
    onProgress(15 + Math.round((72 * i) / blocks.length), "Laying out PDF pages");

    if (blk.kind === "heading" || blk.kind === "para") {
      const size = blk.kind === "heading" ? (blk.level <= 1 ? 20 : 15) : 11;
      const activeFont = blk.kind === "heading" ? boldFont : font;
      const lineH = size * 1.45;
      const wrapped = wrapLines(toWinAnsiSafe(blk.text), activeFont, size, maxW);
      if (blk.kind === "heading") y -= 6;
      for (const ln of wrapped) {
        ensureSpace(lineH);
        page.drawText(ln, {
          x: margin,
          y: y - size,
          size,
          font: activeFont,
          color: blk.kind === "heading" ? rgb(0.09, 0.11, 0.16) : rgb(0.18, 0.21, 0.27),
        });
        y -= lineH;
      }
      y -= blk.kind === "heading" ? 8 : 6;
    } else if (blk.kind === "table") {
      const size = 9.5;
      const cols = Math.max(1, ...blk.rows.map((r) => r.length));
      const colW = maxW / cols;
      for (let r = 0; r < blk.rows.length; r += 1) {
        const row = blk.rows[r];
        const rowH = 22;
        ensureSpace(rowH + 4);
        for (let c = 0; c < cols; c += 1) {
          const x = margin + c * colW;
          page.drawRectangle({
            x,
            y: y - rowH,
            width: colW,
            height: rowH,
            borderColor: rgb(0.78, 0.81, 0.85),
            borderWidth: 0.6,
            color: r === 0 ? rgb(0.95, 0.96, 0.98) : undefined,
          });
          const cellText = toWinAnsiSafe(row[c] || "").slice(0, 42);
          page.drawText(cellText, {
            x: x + 5,
            y: y - rowH + 6,
            size,
            font: r === 0 ? boldFont : font,
            color: rgb(0.15, 0.18, 0.24),
          });
        }
        y -= rowH;
      }
      y -= 10;
    } else if (blk.kind === "image") {
      try {
        const embedded =
          blk.ext === "png"
            ? await pdf.embedPng(blk.bytes)
            : blk.ext === "jpg" || blk.ext === "jpeg"
            ? await pdf.embedJpg(blk.bytes)
            : null;
        if (embedded) {
          const scale = Math.min(1, maxW / embedded.width, 320 / embedded.height);
          const w = embedded.width * scale;
          const h = embedded.height * scale;
          ensureSpace(h + 12);
          page.drawImage(embedded, { x: margin, y: y - h, width: w, height: h });
          y -= h + 14;
        }
      } catch {
        // skip unsupported image format gracefully
      }
    }
  }

  onProgress(92, "Validating PDF");
  const outBytes = await pdf.save({ useObjectStreams: true });
  const check = await PDFDocument.load(outBytes);
  onProgress(100, "Done");

  return {
    blob: new Blob([new Uint8Array(outBytes)], { type: MEDIA_TYPES.pdf }),
    filename: `${stemOf(file.name)}.pdf`,
    mediaType: MEDIA_TYPES.pdf,
    details: {
      pages: check.getPageCount(),
      fidelity: "best-effort",
      note: "Converted directly in your browser (best-effort layout). Text is selectable and headings, tables, and images are preserved, but custom Word fonts, complex columns, headers, and exact pagination may differ from Microsoft Word.",
    },
  };
}

// ------------------------------------------------------------------ 6. PPTX -> PDF (Best-effort client-side)
export async function pptxToPdfClient(
  file: File,
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(8, "Reading PowerPoint presentation");
  const bytes = await validateClientFile(file, "pptx");
  const slides = await parsePptxSlides(bytes);
  if (slides.length === 0) throw new ProcessingError("This presentation has no slides.");

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

  // 16:9 widescreen PDF page
  const pageW = 960;
  const pageH = 540;
  const margin = 48;
  const maxW = pageW - margin * 2;

  for (let i = 0; i < slides.length; i += 1) {
    const s = slides[i];
    onProgress(15 + Math.round((72 * i) / slides.length), `Rendering slide ${i + 1} of ${slides.length}`);
    const page = pdf.addPage([pageW, pageH]);

    // Clean slide background & subtle top accent bar
    page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(1, 1, 1) });
    page.drawRectangle({ x: 0, y: pageH - 6, width: pageW, height: 6, color: rgb(0.22, 0.52, 0.86) });

    let y = pageH - 54;
    const titleLines = wrapLines(toWinAnsiSafe(s.title), boldFont, 24, maxW);
    for (const tl of titleLines.slice(0, 2)) {
      page.drawText(tl, { x: margin, y: y - 24, size: 24, font: boldFont, color: rgb(0.09, 0.11, 0.16) });
      y -= 32;
    }
    y -= 10;

    // Bullets
    const contentW = s.images.length > 0 ? maxW * 0.56 : maxW;
    for (const b of s.bullets) {
      const wrapped = wrapLines(toWinAnsiSafe(`* ${b}`), font, 14, contentW);
      for (const ln of wrapped) {
        if (y < margin + 24) break;
        page.drawText(ln, { x: margin + 8, y: y - 14, size: 14, font, color: rgb(0.2, 0.24, 0.3) });
        y -= 22;
      }
      y -= 4;
    }

    // First image placed cleanly on the right side (or centered if no bullets)
    if (s.images.length > 0) {
      const img = s.images[0];
      try {
        const embedded =
          img.ext === "png"
            ? await pdf.embedPng(img.bytes)
            : img.ext === "jpg" || img.ext === "jpeg"
            ? await pdf.embedJpg(img.bytes)
            : null;
        if (embedded) {
          const boxX = s.bullets.length > 0 ? margin + maxW * 0.6 : margin + 60;
          const boxW = s.bullets.length > 0 ? maxW * 0.4 : maxW - 120;
          const boxH = 340;
          const scale = Math.min(boxW / embedded.width, boxH / embedded.height);
          const w = embedded.width * scale;
          const h = embedded.height * scale;
          page.drawImage(embedded, {
            x: boxX + (boxW - w) / 2,
            y: 90 + (boxH - h) / 2,
            width: w,
            height: h,
          });
        }
      } catch {
        // skip unsupported image
      }
    }

    // Slide number footer
    page.drawText(`${s.index} / ${slides.length}`, {
      x: pageW - margin - 40,
      y: 20,
      size: 10,
      font,
      color: rgb(0.5, 0.54, 0.6),
    });
  }

  onProgress(92, "Validating PDF");
  const outBytes = await pdf.save({ useObjectStreams: true });
  const check = await PDFDocument.load(outBytes);
  onProgress(100, "Done");

  return {
    blob: new Blob([new Uint8Array(outBytes)], { type: MEDIA_TYPES.pdf }),
    filename: `${stemOf(file.name)}.pdf`,
    mediaType: MEDIA_TYPES.pdf,
    details: {
      pages: check.getPageCount(),
      fidelity: "best-effort",
      note: "Converted directly in your browser (best-effort layout). Slide titles, text, and images are preserved with selectable text, but custom PowerPoint themes, SmartArt, charts, and animations are simplified.",
    },
  };
}

// ------------------------------------------------------------------ Helpers
function wrapLines(
  text: string,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  size: number,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
