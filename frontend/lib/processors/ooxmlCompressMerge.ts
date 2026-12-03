import JSZip from "jszip";
import {
  MEDIA_TYPES,
  ProcessedOutput,
  ProcessingError,
  ProgressCallback,
  stemOf,
  validateClientFile,
} from "./types";
import { recompressImageBytes } from "./canvasUtils";

const LEVEL_SETTINGS = {
  low: { quality: 0.85, maxSide: 2400 },
  recommended: { quality: 0.7, maxSide: 1600 },
  high: { quality: 0.45, maxSide: 1100 },
} as const;

const META_PATTERNS: [RegExp, string][] = [
  [/(<dc:creator>)[^<]*(<\/dc:creator>)/g, "$1$2"],
  [/(<cp:lastModifiedBy>)[^<]*(<\/cp:lastModifiedBy>)/g, "$1$2"],
  [/(<dc:description>)[^<]*(<\/dc:description>)/g, "$1$2"],
  [/(<Company>)[^<]*(<\/Company>)/g, "$1$2"],
  [/(<Manager>)[^<]*(<\/Manager>)/g, "$1$2"],
];

export async function compressOoxmlClient(
  file: File,
  kind: "docx" | "pptx",
  level: "low" | "recommended" | "high",
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  onProgress(8, `Reading ${kind.toUpperCase()} package`);
  const origBytes = await validateClientFile(file, kind);
  const origSize = origBytes.byteLength;
  const { quality, maxSide } = LEVEL_SETTINGS[level];

  const zin = await JSZip.loadAsync(origBytes);
  const zout = new JSZip();
  const names = Object.keys(zin.files);
  let removedThumbnail = false;

  for (let i = 0; i < names.length; i += 1) {
    const name = names[i];
    const entry = zin.files[name];
    if (entry.dir) continue;
    const lower = name.toLowerCase();

    if (lower === "docprops/thumbnail.jpeg") {
      removedThumbnail = true;
      continue;
    }

    const dot = lower.lastIndexOf(".");
    const ext = dot >= 0 ? lower.slice(dot) : "";

    if (lower.includes("/media/") && (ext === ".jpg" || ext === ".jpeg" || ext === ".png")) {
      const raw = await entry.async("uint8array");
      const mime = ext === ".png" ? "image/png" : "image/jpeg";
      const smaller = await recompressImageBytes(raw, mime, quality, maxSide, mime);
      zout.file(name, smaller ?? raw, {
        compression: ext === ".png" ? "DEFLATE" : "STORE",
        compressionOptions: { level: 9 },
      });
    } else if (lower === "docprops/core.xml" || lower === "docprops/app.xml") {
      let xml = await entry.async("string");
      for (const [pat, rep] of META_PATTERNS) {
        xml = xml.replace(pat, rep);
      }
      zout.file(name, xml, { compression: "DEFLATE", compressionOptions: { level: 9 } });
    } else {
      const raw = await entry.async("uint8array");
      zout.file(name, raw, { compression: "DEFLATE", compressionOptions: { level: 9 } });
    }

    if (i % 8 === 0) {
      onProgress(12 + Math.round((76 * i) / Math.max(names.length, 1)), "Optimizing document package");
    }
  }

  if (removedThumbnail && zout.file("_rels/.rels")) {
    const rels = await zout.file("_rels/.rels")!.async("string");
    const cleaned = rels.replace(/<Relationship [^>]*thumbnail[^>]*\/>/gi, "");
    zout.file("_rels/.rels", cleaned, { compression: "DEFLATE", compressionOptions: { level: 9 } });
  }

  onProgress(92, "Validating compressed file");
  const candidate = await zout.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });

  // Verify output ZIP can be re-opened cleanly
  const checkZip = await JSZip.loadAsync(candidate);
  const marker = kind === "docx" ? "word/document.xml" : "ppt/presentation.xml";
  if (!checkZip.file(marker)) {
    throw new ProcessingError(`Compressed ${kind.toUpperCase()} failed validation.`);
  }

  const saved = origSize - candidate.byteLength;
  const reduced = saved > 0 && saved / origSize >= 0.01;
  const finalBytes = reduced ? candidate : origBytes;
  const pct = reduced ? Math.round((saved / origSize) * 1000) / 10 : 0;

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(finalBytes)], { type: MEDIA_TYPES[kind] }),
    filename: `${stemOf(file.name)}-compressed.${kind}`,
    mediaType: MEDIA_TYPES[kind],
    details: {
      original_size: origSize,
      compressed_size: finalBytes.byteLength,
      saved_bytes: reduced ? saved : 0,
      reduction_percent: pct,
      reduced,
      note: reduced
        ? "Safely optimized in your browser while preserving document structure."
        : "This file is already well optimized — we could not make it smaller, so the original is returned unchanged.",
    },
  };
}

function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, "application/xml");
}

function serializeXml(doc: Document): string {
  return new XMLSerializer().serializeToString(doc);
}

function maxRelNum(relsDoc: Document): number {
  let max = 0;
  const els = relsDoc.getElementsByTagName("Relationship");
  for (let i = 0; i < els.length; i += 1) {
    const id = els[i].getAttribute("Id") || "";
    const m = /^rId(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

function ensureContentTypeDefault(ctDoc: Document, ext: string, mime: string) {
  const defaults = ctDoc.getElementsByTagName("Default");
  const lower = ext.toLowerCase();
  for (let i = 0; i < defaults.length; i += 1) {
    if ((defaults[i].getAttribute("Extension") || "").toLowerCase() === lower) return;
  }
  const el = ctDoc.createElementNS("http://schemas.openxmlformats.org/package/2006/content-types", "Default");
  el.setAttribute("Extension", lower);
  el.setAttribute("ContentType", mime);
  ctDoc.documentElement.appendChild(el);
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/**
 * Browser-based DOCX merge: appends each document's body (with page break) into the
 * first document, remapping image & hyperlink relationship IDs and copying media parts.
 */
export async function mergeWordClient(
  files: File[],
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  if (files.length < 2) {
    throw new ProcessingError("Please add at least two Word (.docx) files to merge.", "need_two_files");
  }

  onProgress(8, "Reading base Word document");
  const baseBytes = await validateClientFile(files[0], "docx");
  const baseZip = await JSZip.loadAsync(baseBytes);

  const baseDocXml = parseXml(await baseZip.file("word/document.xml")!.async("string"));
  const baseBody = baseDocXml.getElementsByTagNameNS("*", "body")[0];
  if (!baseBody) throw new ProcessingError("Base Word document has no body.");

  const baseRelsStr =
    (await baseZip.file("word/_rels/document.xml.rels")?.async("string")) ??
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
  const baseRelsDoc = parseXml(baseRelsStr);
  const ctDoc = parseXml(await baseZip.file("[Content_Types].xml")!.async("string"));

  let nextRel = maxRelNum(baseRelsDoc) + 1;
  let mediaCounter = 1;
  const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";

  // Keep base sectPr at the end of body
  const findSectPr = (body: Element) => {
    for (let i = body.childNodes.length - 1; i >= 0; i -= 1) {
      const n = body.childNodes[i];
      if (n.nodeType === 1 && (n as Element).localName === "sectPr") return n as Element;
    }
    return null;
  };

  for (let idx = 1; idx < files.length; idx += 1) {
    onProgress(15 + Math.round((70 * idx) / files.length), `Merging document ${idx + 1} of ${files.length}`);
    const bytes = await validateClientFile(files[idx], "docx");
    const srcZip = await JSZip.loadAsync(bytes);
    const srcDocXml = parseXml(await srcZip.file("word/document.xml")!.async("string"));
    const srcBody = srcDocXml.getElementsByTagNameNS("*", "body")[0];
    if (!srcBody) continue;

    // Map source relationships (images & external hyperlinks) into base package
    const ridMap = new Map<string, string>();
    const srcRelsFile = srcZip.file("word/_rels/document.xml.rels");
    if (srcRelsFile) {
      const srcRelsDoc = parseXml(await srcRelsFile.async("string"));
      const rels = srcRelsDoc.getElementsByTagName("Relationship");
      for (let r = 0; r < rels.length; r += 1) {
        const rel = rels[r];
        const oldId = rel.getAttribute("Id") || "";
        const type = rel.getAttribute("Type") || "";
        const target = rel.getAttribute("Target") || "";
        const targetMode = rel.getAttribute("TargetMode");

        if (targetMode === "External") {
          const newId = `rId${nextRel++}`;
          ridMap.set(oldId, newId);
          const newRel = baseRelsDoc.createElementNS(REL_NS, "Relationship");
          newRel.setAttribute("Id", newId);
          newRel.setAttribute("Type", type);
          newRel.setAttribute("Target", target);
          newRel.setAttribute("TargetMode", "External");
          baseRelsDoc.documentElement.appendChild(newRel);
        } else if (type.endsWith("/image")) {
          const srcPath = target.startsWith("/") ? target.slice(1) : `word/${target.replace(/^\.\//, "")}`;
          const mediaEntry = srcZip.file(srcPath);
          if (mediaEntry) {
            const ext = (srcPath.split(".").pop() || "png").toLowerCase();
            let destName = `media/merged_${idx}_${mediaCounter++}.${ext}`;
            while (baseZip.file(`word/${destName}`)) {
              destName = `media/merged_${idx}_${mediaCounter++}.${ext}`;
            }
            baseZip.file(`word/${destName}`, await mediaEntry.async("uint8array"));
            if (MIME_BY_EXT[ext]) ensureContentTypeDefault(ctDoc, ext, MIME_BY_EXT[ext]);

            const newId = `rId${nextRel++}`;
            ridMap.set(oldId, newId);
            const newRel = baseRelsDoc.createElementNS(REL_NS, "Relationship");
            newRel.setAttribute("Id", newId);
            newRel.setAttribute("Type", type);
            newRel.setAttribute("Target", destName);
            baseRelsDoc.documentElement.appendChild(newRel);
          }
        }
      }
    }

    // Insert page break paragraph before appending next document
    const sectPr = findSectPr(baseBody);
    const pbP = baseDocXml.createElementNS(W_NS, "w:p");
    const pbR = baseDocXml.createElementNS(W_NS, "w:r");
    const pbBr = baseDocXml.createElementNS(W_NS, "w:br");
    pbBr.setAttributeNS(W_NS, "w:type", "page");
    pbR.appendChild(pbBr);
    pbP.appendChild(pbR);
    baseBody.insertBefore(pbP, sectPr);

    // Clone every body child except sectPr and remap rIds
    for (let c = 0; c < srcBody.childNodes.length; c += 1) {
      const child = srcBody.childNodes[c];
      if (child.nodeType !== 1 || (child as Element).localName === "sectPr") continue;
      const imported = baseDocXml.importNode(child, true) as Element;
      remapAttrIds(imported, R_NS, ridMap);
      baseBody.insertBefore(imported, sectPr);
    }
  }

  onProgress(90, "Saving merged Word document");
  baseZip.file("word/document.xml", serializeXml(baseDocXml));
  baseZip.file("word/_rels/document.xml.rels", serializeXml(baseRelsDoc));
  baseZip.file("[Content_Types].xml", serializeXml(ctDoc));

  const outBytes = await baseZip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  // Validate
  const verifyZip = await JSZip.loadAsync(outBytes);
  if (!verifyZip.file("word/document.xml") || outBytes.byteLength === 0) {
    throw new ProcessingError("Merged Word document failed validation.");
  }

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(outBytes)], { type: MEDIA_TYPES.docx }),
    filename: "merged.docx",
    mediaType: MEDIA_TYPES.docx,
    details: { files: files.length },
  };
}

function remapAttrIds(root: Element, relNs: string, ridMap: Map<string, string>) {
  const walk = (el: Element) => {
    for (const attr of Array.from(el.attributes)) {
      if (attr.namespaceURI === relNs || attr.name === "r:embed" || attr.name === "r:id" || attr.name === "r:link") {
        const mapped = ridMap.get(attr.value);
        if (mapped) attr.value = mapped;
      }
    }
    for (let i = 0; i < el.children.length; i += 1) {
      walk(el.children[i]);
    }
  };
  walk(root);
}

/**
 * Browser-based PPTX merge: imports every slide and its referenced images/external links
 * from subsequent decks into the base deck in order.
 */
export async function mergePptxClient(
  files: File[],
  onProgress: ProgressCallback
): Promise<ProcessedOutput> {
  if (files.length < 2) {
    throw new ProcessingError("Please add at least two PowerPoint (.pptx) files to merge.", "need_two_files");
  }

  onProgress(8, "Reading base presentation");
  const baseBytes = await validateClientFile(files[0], "pptx");
  const baseZip = await JSZip.loadAsync(baseBytes);

  const presDoc = parseXml(await baseZip.file("ppt/presentation.xml")!.async("string"));
  const presRelsDoc = parseXml(await baseZip.file("ppt/_rels/presentation.xml.rels")!.async("string"));
  const ctDoc = parseXml(await baseZip.file("[Content_Types].xml")!.async("string"));

  const P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
  const CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types";

  const sldIdLst = presDoc.getElementsByTagNameNS("*", "sldIdLst")[0];
  if (!sldIdLst) throw new ProcessingError("Base presentation has no slide list.");

  // Find a valid base slide layout target so imported slides always reference an existing layout
  let baseLayoutTarget = "../slideLayouts/slideLayout1.xml";
  for (const name of Object.keys(baseZip.files)) {
    const m = /^ppt\/slideLayouts\/(slideLayout\d+\.xml)$/.exec(name);
    if (m) {
      baseLayoutTarget = `../slideLayouts/${m[1]}`;
      break;
    }
  }

  let nextSlideNum = 1;
  while (baseZip.file(`ppt/slides/slide${nextSlideNum}.xml`)) nextSlideNum += 1;

  let maxSldId = 255;
  const existingSldIds = sldIdLst.getElementsByTagNameNS("*", "sldId");
  let totalSlides = existingSldIds.length;
  for (let i = 0; i < existingSldIds.length; i += 1) {
    maxSldId = Math.max(maxSldId, Number(existingSldIds[i].getAttribute("id") || "255"));
  }

  let nextPresRel = maxRelNum(presRelsDoc) + 1;
  let mediaCounter = 1;

  for (let idx = 1; idx < files.length; idx += 1) {
    onProgress(15 + Math.round((70 * idx) / files.length), `Adding slides from presentation ${idx + 1} of ${files.length}`);
    const bytes = await validateClientFile(files[idx], "pptx");
    const srcZip = await JSZip.loadAsync(bytes);
    const srcPres = parseXml(await srcZip.file("ppt/presentation.xml")!.async("string"));
    const srcPresRels = parseXml(await srcZip.file("ppt/_rels/presentation.xml.rels")!.async("string"));

    // Resolve ordered slide paths in source deck
    const relTarget = new Map<string, string>();
    const relEls = srcPresRels.getElementsByTagName("Relationship");
    for (let i = 0; i < relEls.length; i += 1) {
      relTarget.set(relEls[i].getAttribute("Id") || "", relEls[i].getAttribute("Target") || "");
    }

    const srcSldIds = srcPres.getElementsByTagNameNS("*", "sldId");
    for (let s = 0; s < srcSldIds.length; s += 1) {
      const rid =
        srcSldIds[s].getAttributeNS(R_NS, "id") || srcSldIds[s].getAttribute("r:id") || "";
      const target = relTarget.get(rid);
      if (!target) continue;
      const srcSlidePath = target.startsWith("/") ? target.slice(1) : `ppt/${target.replace(/^\.\//, "")}`;
      const srcSlideFile = srcZip.file(srcSlidePath);
      if (!srcSlideFile) continue;

      const slideXml = await srcSlideFile.async("string");
      const newSlideName = `slide${nextSlideNum++}.xml`;
      const newSlidePath = `ppt/slides/${newSlideName}`;

      // Build clean .rels for the imported slide (pointing to base layout + copied media + external links)
      const newSlideRels = parseXml(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"></Relationships>`
      );
      const srcSlideFilename = srcSlidePath.split("/").pop()!;
      const srcSlideRelsFile = srcZip.file(`ppt/slides/_rels/${srcSlideFilename}.rels`);

      let layoutAdded = false;
      if (srcSlideRelsFile) {
        const sRelsDoc = parseXml(await srcSlideRelsFile.async("string"));
        const sRels = sRelsDoc.getElementsByTagName("Relationship");
        for (let r = 0; r < sRels.length; r += 1) {
          const rel = sRels[r];
          const id = rel.getAttribute("Id") || "";
          const type = rel.getAttribute("Type") || "";
          const t = rel.getAttribute("Target") || "";
          const mode = rel.getAttribute("TargetMode");

          if (type.endsWith("/slideLayout")) {
            const el = newSlideRels.createElementNS(REL_NS, "Relationship");
            el.setAttribute("Id", id);
            el.setAttribute("Type", type);
            el.setAttribute("Target", baseLayoutTarget);
            newSlideRels.documentElement.appendChild(el);
            layoutAdded = true;
          } else if (mode === "External") {
            const el = newSlideRels.createElementNS(REL_NS, "Relationship");
            el.setAttribute("Id", id);
            el.setAttribute("Type", type);
            el.setAttribute("Target", t);
            el.setAttribute("TargetMode", "External");
            newSlideRels.documentElement.appendChild(el);
          } else if (type.endsWith("/image")) {
            const resolved = t.startsWith("../") ? `ppt/${t.slice(3)}` : `ppt/slides/${t}`;
            const mediaEntry = srcZip.file(resolved);
            if (mediaEntry) {
              const ext = (resolved.split(".").pop() || "png").toLowerCase();
              let destMedia = `media/merged_${idx}_${mediaCounter++}.${ext}`;
              while (baseZip.file(`ppt/${destMedia}`)) {
                destMedia = `media/merged_${idx}_${mediaCounter++}.${ext}`;
              }
              baseZip.file(`ppt/${destMedia}`, await mediaEntry.async("uint8array"));
              if (MIME_BY_EXT[ext]) ensureContentTypeDefault(ctDoc, ext, MIME_BY_EXT[ext]);

              const el = newSlideRels.createElementNS(REL_NS, "Relationship");
              el.setAttribute("Id", id);
              el.setAttribute("Type", type);
              el.setAttribute("Target", `../${destMedia}`);
              newSlideRels.documentElement.appendChild(el);
            }
          }
        }
      }

      if (!layoutAdded) {
        const el = newSlideRels.createElementNS(REL_NS, "Relationship");
        el.setAttribute("Id", "rId999");
        el.setAttribute(
          "Type",
          "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout"
        );
        el.setAttribute("Target", baseLayoutTarget);
        newSlideRels.documentElement.appendChild(el);
      }

      baseZip.file(newSlidePath, slideXml);
      baseZip.file(`ppt/slides/_rels/${newSlideName}.rels`, serializeXml(newSlideRels));

      // Register slide in presentation.xml.rels, presentation.xml, and [Content_Types].xml
      const presRid = `rId${nextPresRel++}`;
      const pRel = presRelsDoc.createElementNS(REL_NS, "Relationship");
      pRel.setAttribute("Id", presRid);
      pRel.setAttribute(
        "Type",
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"
      );
      pRel.setAttribute("Target", `slides/${newSlideName}`);
      presRelsDoc.documentElement.appendChild(pRel);

      const newSldId = presDoc.createElementNS(P_NS, "p:sldId");
      newSldId.setAttribute("id", String(++maxSldId));
      newSldId.setAttributeNS(R_NS, "r:id", presRid);
      sldIdLst.appendChild(newSldId);

      const override = ctDoc.createElementNS(CT_NS, "Override");
      override.setAttribute("PartName", `/ppt/slides/${newSlideName}`);
      override.setAttribute(
        "ContentType",
        "application/vnd.openxmlformats-officedocument.presentationml.slide+xml"
      );
      ctDoc.documentElement.appendChild(override);

      totalSlides += 1;
    }
  }

  onProgress(92, "Saving merged presentation");
  baseZip.file("ppt/presentation.xml", serializeXml(presDoc));
  baseZip.file("ppt/_rels/presentation.xml.rels", serializeXml(presRelsDoc));
  baseZip.file("[Content_Types].xml", serializeXml(ctDoc));

  const outBytes = await baseZip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const checkZip = await JSZip.loadAsync(outBytes);
  if (!checkZip.file("ppt/presentation.xml") || totalSlides === 0) {
    throw new ProcessingError("Merged PowerPoint failed validation.");
  }

  onProgress(100, "Done");
  return {
    blob: new Blob([new Uint8Array(outBytes)], { type: MEDIA_TYPES.pptx }),
    filename: "merged.pptx",
    mediaType: MEDIA_TYPES.pptx,
    details: { files: files.length, slides: totalSlides },
  };
}
