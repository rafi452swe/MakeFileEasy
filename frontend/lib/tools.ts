export type CategoryId = "convert" | "merge" | "compress" | "image-to-pdf";

export interface CategoryMeta {
  id: CategoryId;
  title: string;
  navLabel: string;
  description: string;
  href: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  icon: "convert" | "merge" | "compress" | "image";
}

export interface ToolMeta {
  id: string;
  category: Exclude<CategoryId, "image-to-pdf">;
  title: string;
  shortTitle: string;
  description: string;
  accept: string;
  acceptLabels: string[];
  extensions: string[];
  multiple: boolean;
  outputLabel: string;
  actionLabel: string;
  anotherLabel: string;
  hasLevels?: boolean;
  hasModeOption?: boolean;
  modeLabels?: {
    editable: { label: string; detail: string };
    layout: { label: string; detail: string };
  };
  limitationNote?: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: "convert",
    title: "Convert Files",
    navLabel: "CONVERT FILES",
    description: "6 File Conversions",
    href: "/convert",
    accent: "#3985DC",
    accentSoft: "rgba(57, 133, 220, 0.12)",
    accentBorder: "rgba(57, 133, 220, 0.35)",
    icon: "convert",
  },
  {
    id: "merge",
    title: "Merge Files",
    navLabel: "MERGE FILES",
    description: "PDF, DOCX, PPTX",
    href: "/merge",
    accent: "#F97316",
    accentSoft: "rgba(249, 115, 22, 0.12)",
    accentBorder: "rgba(249, 115, 22, 0.35)",
    icon: "merge",
  },
  {
    id: "compress",
    title: "Compress Files",
    navLabel: "COMPRESS FILES",
    description: "PDF, Word, PPTX",
    href: "/compress",
    accent: "#16A34A",
    accentSoft: "rgba(22, 163, 74, 0.12)",
    accentBorder: "rgba(22, 163, 74, 0.35)",
    icon: "compress",
  },
  {
    id: "image-to-pdf",
    title: "Image to PDF",
    navLabel: "IMAGE TO PDF",
    description: "Automatic Scan & Enhancement",
    href: "/image-to-pdf",
    accent: "#A855F7",
    accentSoft: "rgba(168, 85, 247, 0.12)",
    accentBorder: "rgba(168, 85, 247, 0.35)",
    icon: "image",
  },
];

export const TOOLS: ToolMeta[] = [
  // Convert (6)
  {
    id: "word-to-pdf",
    category: "convert",
    title: "Word to PDF",
    shortTitle: "Word to PDF",
    description: "Convert DOCX documents into selectable-text PDF files directly in your browser.",
    accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    acceptLabels: ["DOCX"],
    extensions: [".docx", ".doc"],
    multiple: false,
    outputLabel: "PDF",
    actionLabel: "Convert to PDF",
    anotherLabel: "Convert Another File",
    limitationNote:
      "Runs directly in your browser (best-effort layout). Headings, paragraphs, tables, and embedded images are preserved with selectable text, but custom Word fonts, complex columns, and headers may differ from Microsoft Word. Legacy .doc files must be re-saved as .docx.",
  },
  {
    id: "word-to-pptx",
    category: "convert",
    title: "Word to PPTX",
    shortTitle: "Word to PPTX",
    description: "Turn a Word DOCX document into editable PowerPoint slides from headings, text, tables, and images.",
    accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    acceptLabels: ["DOCX"],
    extensions: [".docx", ".doc"],
    multiple: false,
    outputLabel: "PPTX",
    actionLabel: "Convert to PPTX",
    anotherLabel: "Convert Another File",
    limitationNote:
      "Headings become slide titles; text, tables, and embedded images are placed onto editable slides. Legacy .doc files must be re-saved as .docx.",
  },
  {
    id: "pdf-to-word",
    category: "convert",
    title: "PDF to Word",
    shortTitle: "PDF to Word",
    description: "Convert PDF pages into an editable DOCX document preserving text and structure.",
    accept: ".pdf,application/pdf",
    acceptLabels: ["PDF"],
    extensions: [".pdf"],
    multiple: false,
    outputLabel: "DOCX",
    actionLabel: "Convert to Word",
    anotherLabel: "Convert Another File",
    limitationNote:
      "Text-based PDFs produce editable Word text. Scanned PDFs without a text layer are embedded as page images (non-editable).",
  },
  {
    id: "pdf-to-pptx",
    category: "convert",
    title: "PDF to PPTX",
    shortTitle: "PDF to PPTX",
    description: "Convert PDF pages into a PowerPoint presentation with positioned editable text.",
    accept: ".pdf,application/pdf",
    acceptLabels: ["PDF"],
    extensions: [".pdf"],
    multiple: false,
    outputLabel: "PPTX",
    actionLabel: "Convert to PPTX",
    anotherLabel: "Convert Another File",
    limitationNote:
      "Text-based PDFs produce editable text boxes positioned from the PDF. Scanned PDFs without a text layer produce image-based slides (non-editable).",
  },
  {
    id: "pptx-to-word",
    category: "convert",
    title: "PowerPoint to Word",
    shortTitle: "PowerPoint to Word",
    description: "Extract slide titles, bullet text, tables, images, and speaker notes into an editable Word DOCX.",
    accept: ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation",
    acceptLabels: ["PPTX"],
    extensions: [".pptx", ".ppt"],
    multiple: false,
    outputLabel: "DOCX",
    actionLabel: "Convert to Word",
    anotherLabel: "Convert Another File",
    limitationNote:
      "Extracts slide titles, bullet text, tables, pictures, and speaker notes into editable Word pages. Legacy .ppt files must be re-saved as .pptx.",
  },
  {
    id: "pptx-to-pdf",
    category: "convert",
    title: "PowerPoint to PDF",
    shortTitle: "PowerPoint to PDF",
    description: "Export PPTX presentations to selectable-text 16:9 PDF documents directly in your browser.",
    accept: ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation",
    acceptLabels: ["PPTX"],
    extensions: [".pptx", ".ppt"],
    multiple: false,
    outputLabel: "PDF",
    actionLabel: "Convert to PDF",
    anotherLabel: "Convert Another File",
    limitationNote:
      "Runs directly in your browser (best-effort layout). Slide titles, text, and images are preserved with selectable text, but custom PowerPoint themes, SmartArt, charts, and animations are simplified. Legacy .ppt files must be re-saved as .pptx.",
  },
  // Merge (3)
  {
    id: "merge-pdf",
    category: "merge",
    title: "Merge PDF",
    shortTitle: "Merge PDF",
    description: "Combine multiple PDF files into a single document in the exact order you choose.",
    accept: ".pdf,application/pdf",
    acceptLabels: ["PDF"],
    extensions: [".pdf"],
    multiple: true,
    outputLabel: "PDF",
    actionLabel: "Merge PDF Files",
    anotherLabel: "Merge More Files",
  },
  {
    id: "merge-word",
    category: "merge",
    title: "Merge Word",
    shortTitle: "Merge Word",
    description: "Combine multiple DOC or DOCX documents into one Word file preserving headings, tables, and images.",
    accept: ".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    acceptLabels: ["DOC", "DOCX"],
    extensions: [".doc", ".docx"],
    multiple: true,
    outputLabel: "DOCX",
    actionLabel: "Merge Word Files",
    anotherLabel: "Merge More Files",
  },
  {
    id: "merge-pptx",
    category: "merge",
    title: "Merge PowerPoint",
    shortTitle: "Merge PowerPoint",
    description: "Combine slides from multiple PPT or PPTX decks into one presentation keeping layouts and media.",
    accept: ".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation",
    acceptLabels: ["PPT", "PPTX"],
    extensions: [".ppt", ".pptx"],
    multiple: true,
    outputLabel: "PPTX",
    actionLabel: "Merge PowerPoint Files",
    anotherLabel: "Merge More Files",
  },
  // Compress (3)
  {
    id: "compress-pdf",
    category: "compress",
    title: "Compress PDF",
    shortTitle: "Compress PDF",
    description: "Reduce PDF file size by optimizing embedded images and removing unnecessary metadata.",
    accept: ".pdf,application/pdf",
    acceptLabels: ["PDF"],
    extensions: [".pdf"],
    multiple: false,
    outputLabel: "PDF",
    actionLabel: "Compress PDF",
    anotherLabel: "Compress Another File",
    hasLevels: true,
  },
  {
    id: "compress-word",
    category: "compress",
    title: "Compress Word",
    shortTitle: "Compress Word",
    description: "Shrink DOC or DOCX file size by safely optimizing embedded images and OOXML packaging.",
    accept: ".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    acceptLabels: ["DOC", "DOCX"],
    extensions: [".doc", ".docx"],
    multiple: false,
    outputLabel: "DOCX",
    actionLabel: "Compress Word File",
    anotherLabel: "Compress Another File",
    hasLevels: true,
  },
  {
    id: "compress-pptx",
    category: "compress",
    title: "Compress PowerPoint",
    shortTitle: "Compress PowerPoint",
    description: "Reduce PPT or PPTX size by optimizing oversized slide media while keeping transitions and layout intact.",
    accept: ".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation",
    acceptLabels: ["PPT", "PPTX"],
    extensions: [".ppt", ".pptx"],
    multiple: false,
    outputLabel: "PPTX",
    actionLabel: "Compress PowerPoint File",
    anotherLabel: "Compress Another File",
    hasLevels: true,
  },
];

export function getTool(id: string): ToolMeta | undefined {
  return TOOLS.find((t) => t.id === id);
}

export function getToolsByCategory(category: Exclude<CategoryId, "image-to-pdf">): ToolMeta[] {
  return TOOLS.filter((t) => t.category === category);
}

export function getCategory(id: CategoryId): CategoryMeta {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}
