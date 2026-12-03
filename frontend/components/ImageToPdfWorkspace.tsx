"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  GripVertical,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { MAX_UPLOAD_BYTES } from "@/lib/api";
import { formatBytes, hasAllowedExtension } from "@/lib/format";
import { BackLink } from "@/components/BackLink";
import {
  ProcessedOutput,
  ProcessingError,
  buildImagesPdfClient,
  processUploadedImageClient,
} from "@/lib/processors";

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
const ACCENT = "#A855F7";
const ACCENT_SOFT = "rgba(168, 85, 247, 0.12)";

interface LocalImageCard {
  id: string;
  name: string;
  size: number;
  status: "processing" | "ready" | "error";
  error?: string;
  note?: string;
  cropped: boolean;
  width: number;
  height: number;
  previewUrl: string;
  jpegBytes?: Uint8Array;
}

function SortableImageCard({
  item,
  index,
  total,
  onMove,
  onRemove,
  disabled,
}: {
  item: LocalImageCard;
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] transition-shadow hover:shadow-sm"
    >
      {/* Thumbnail area */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[var(--bg-subtle)]">
        {item.previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.previewUrl}
            alt={item.name}
            className="h-full w-full object-contain p-2"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-subtle)]">
            No preview
          </div>
        )}

        {/* Order badge */}
        <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">
          {index + 1}
        </span>

        {/* Drag handle */}
        <button
          type="button"
          aria-label={`Drag to reorder ${item.name}`}
          disabled={disabled}
          {...attributes}
          {...listeners}
          className="absolute right-2 top-2 cursor-grab touch-none rounded-md bg-black/60 p-1 text-white/90 hover:bg-black/80 active:cursor-grabbing disabled:opacity-40"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        {/* Processing overlay */}
        {item.status === "processing" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 text-white backdrop-blur-[1px]">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="mt-1.5 text-xs font-medium">Auto-enhancing...</span>
          </div>
        )}
      </div>

      {/* Info + controls */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <div>
          <p className="truncate text-xs font-medium text-[var(--text)]" title={item.name}>
            {item.name}
          </p>
          <div className="mt-1 flex items-center gap-1.5 text-[11px]">
            {item.status === "ready" && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <Sparkles className="h-3 w-3" />
                <span>{item.cropped ? "Scanned & enhanced" : "Auto-enhanced"}</span>
              </span>
            )}
            {item.status === "processing" && (
              <span className="text-[var(--text-subtle)]">Scanning...</span>
            )}
            {item.status === "error" && (
              <span className="text-red-500">{item.error || "Failed"}</span>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border)] pt-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`Move ${item.name} earlier`}
              disabled={disabled || index === 0}
              onClick={() => onMove(index, index - 1)}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-30"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Move ${item.name} later`}
              disabled={disabled || index === total - 1}
              onClick={() => onMove(index, index + 1)}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-30"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            disabled={disabled}
            onClick={() => onRemove(item.id)}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500 disabled:opacity-30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ImageToPdfWorkspace() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [images, setImages] = useState<LocalImageCard[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);

  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("Creating PDF...");
  const [pdfResult, setPdfResult] = useState<ProcessedOutput | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Clean up object URLs on unmount
  const imagesRef = useRef<LocalImageCard[]>([]);
  imagesRef.current = images;
  useEffect(() => {
    return () => {
      imagesRef.current.forEach((i) => {
        if (i.previewUrl) URL.revokeObjectURL(i.previewUrl);
      });
    };
  }, []);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const clearPdfResult = useCallback(() => {
    setDownloadUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPdfResult(null);
  }, []);

  const handleFiles = useCallback(
    async (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (!list.length) return;
      setError(null);

      const valid: File[] = [];
      const rejected: string[] = [];
      for (const f of list) {
        if (!hasAllowedExtension(f.name, IMAGE_EXTENSIONS)) {
          rejected.push(`${f.name} (unsupported format)`);
          continue;
        }
        if (f.size === 0) {
          rejected.push(`${f.name} (empty file)`);
          continue;
        }
        if (f.size > MAX_UPLOAD_BYTES) {
          rejected.push(`${f.name} (exceeds 50 MB limit)`);
          continue;
        }
        valid.push(f);
      }

      if (rejected.length) {
        setError(`Skipped: ${rejected.join(", ")}. Supported formats: JPG, JPEG, PNG, WEBP.`);
      }
      if (!valid.length) return;

      clearPdfResult();

      // Add placeholders first, then enhance sequentially to keep browser memory usage low
      const staged = valid.map((f) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file: f,
        initialUrl: URL.createObjectURL(f),
      }));

      setImages((prev) => [
        ...prev,
        ...staged.map((s) => ({
          id: s.id,
          name: s.file.name,
          size: s.file.size,
          status: "processing" as const,
          cropped: false,
          width: 0,
          height: 0,
          previewUrl: s.initialUrl,
        })),
      ]);

      for (const s of staged) {
        try {
          const enhanced = await processUploadedImageClient(s.file);
          if (enhanced.thumbnailUrl) {
            URL.revokeObjectURL(s.initialUrl);
          }
          setImages((prev) =>
            prev.map((item) =>
              item.id === s.id
                ? {
                    ...item,
                    status: "ready",
                    cropped: enhanced.cropped,
                    width: enhanced.width,
                    height: enhanced.height,
                    note: enhanced.note,
                    jpegBytes: enhanced.jpegBytes,
                    previewUrl: enhanced.thumbnailUrl || item.previewUrl,
                  }
                : item
            )
          );
        } catch (err) {
          const msg =
            err instanceof ProcessingError
              ? err.message
              : "This image could not be processed.";
          setImages((prev) =>
            prev.map((item) =>
              item.id === s.id ? { ...item, status: "error", error: msg } : item
            )
          );
        }
      }
    },
    [clearPdfResult]
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setImages((items) => {
      const oldIndex = items.findIndex((i) => i.id === active.id);
      const newIndex = items.findIndex((i) => i.id === over.id);
      return arrayMove(items, oldIndex, newIndex);
    });
  };

  const moveImage = (from: number, to: number) => {
    setImages((items) => arrayMove(items, from, to));
  };

  const removeImage = (id: string) => {
    const target = images.find((i) => i.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    setImages((prev) => prev.filter((i) => i.id !== id));
  };

  const handleConvert = async () => {
    if (images.length === 0) return;
    setError(null);
    setConverting(true);
    setProgress(5);
    setStage("Building A4 PDF...");
    clearPdfResult();

    try {
      const readyItems = images
        .filter((i) => i.status === "ready" && i.jpegBytes)
        .map((i) => ({ jpegBytes: i.jpegBytes!, name: i.name }));
      const output = await buildImagesPdfClient(readyItems, (pct, stg) => {
        setProgress(pct);
        setStage(stg);
      });
      const url = URL.createObjectURL(output.blob);
      setPdfResult(output);
      setDownloadUrl(url);
    } catch (err) {
      setError(
        err instanceof ProcessingError
          ? err.message
          : "Could not create PDF from the uploaded images."
      );
    } finally {
      setConverting(false);
    }
  };

  const handleReset = () => {
    images.forEach((i) => {
      if (i.previewUrl) URL.revokeObjectURL(i.previewUrl);
    });
    clearPdfResult();
    setImages([]);
    setError(null);
    setConverting(false);
    setProgress(0);
    if (inputRef.current) inputRef.current.value = "";
  };

  const anyProcessing = images.some((i) => i.status === "processing");
  const readyToConvert =
    images.length > 0 &&
    !converting &&
    !anyProcessing &&
    images.every((i) => i.status === "ready" && Boolean(i.jpegBytes));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Top-left Back Navigation */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <BackLink label="Back to All Categories" href="/" accent="image" />
        {pdfResult && (
          <BackLink
            label="Back to Image to PDF"
            onClick={clearPdfResult}
            accent="image"
          />
        )}
      </div>

      {/* Page Header */}
      <div className="text-left">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
          Convert Images to PDF
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)] sm:text-base">
          Upload your images and create a PDF in seconds.
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="flex-1">{error}</p>
        </div>
      )}

      {/* Result state */}
      {pdfResult && downloadUrl ? (
        <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-xs">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
            style={{ backgroundColor: ACCENT_SOFT, color: ACCENT }}
          >
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-semibold text-[var(--text)]">
            Your PDF is ready
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {pdfResult.filename} &middot; {formatBytes(pdfResult.blob.size)} &middot;{" "}
            {String(pdfResult.details.pages ?? images.length)} page
            {Number(pdfResult.details.pages ?? images.length) === 1 ? "" : "s"} (A4)
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={downloadUrl}
              download={pdfResult.filename}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 sm:w-auto"
              style={{ backgroundColor: ACCENT }}
            >
              <Download className="h-4 w-4" />
              <span>Download PDF</span>
            </a>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] sm:w-auto"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Convert More Images</span>
            </button>
          </div>
        </div>
      ) : images.length === 0 ? (
        /* Initial Upload Area */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingOver(true);
          }}
          onDragLeave={() => setDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDraggingOver(false);
            void handleFiles(e.dataTransfer.files);
          }}
          className="mt-8 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-[var(--surface)] px-6 py-16 text-center transition-colors sm:py-20"
          style={{
            borderColor: draggingOver ? ACCENT : "var(--border-strong)",
          }}
        >
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: ACCENT_SOFT, color: ACCENT }}
          >
            <ImagePlus className="h-7 w-7" />
          </div>

          <h2 className="mt-5 text-lg font-semibold text-[var(--text)]">
            Upload Your First Image
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Drag and drop images here, or browse from your device.
          </p>
          <p className="mt-1 text-xs text-[var(--text-subtle)]">
            Supported formats: JPG, JPEG, PNG, WEBP &middot; Automatically scanned and enhanced in your browser
          </p>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: ACCENT }}
          >
            <span>Choose Images</span>
          </button>
        </div>
      ) : (
        /* Ordered Image Grid + Add More + Convert to PDF */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingOver(true);
          }}
          onDragLeave={() => setDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDraggingOver(false);
            if (!converting) void handleFiles(e.dataTransfer.files);
          }}
          className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Uploaded Images ({images.length})
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Drag to reorder pages. Automatic document scan and enhancement is applied.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={converting}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add More Images</span>
              </button>
              <button
                type="button"
                disabled={converting}
                onClick={handleReset}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-40"
              >
                Clear All
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={images.map((i) => i.id)}
                strategy={rectSortingStrategy}
              >
                {images.map((item, idx) => (
                  <SortableImageCard
                    key={item.id}
                    item={item}
                    index={idx}
                    total={images.length}
                    onMove={moveImage}
                    onRemove={removeImage}
                    disabled={converting}
                  />
                ))}
              </SortableContext>
            </DndContext>

            {/* + Add More Images tile */}
            <button
              type="button"
              disabled={converting}
              onClick={() => inputRef.current?.click()}
              className="flex aspect-[3/4] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 p-4 text-center text-[var(--text-muted)] transition-colors hover:border-[#A855F7] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-40"
            >
              <Plus className="h-6 w-6" />
              <span className="mt-2 text-xs font-semibold">+ Add More Images</span>
            </button>
          </div>

          {/* Processing bar when assembling PDF */}
          {converting && (
            <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--text)]">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{stage}</span>
                </span>
                <span>{Math.round(progress)}%</span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border)]">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.max(8, progress)}%`,
                    backgroundColor: ACCENT,
                  }}
                />
              </div>
            </div>
          )}

          {/* Main Action Button */}
          <div className="mt-6 flex flex-col items-center justify-between gap-3 border-t border-[var(--border)] pt-5 sm:flex-row">
            <p className="text-xs text-[var(--text-subtle)]">
              {anyProcessing
                ? "Enhancing uploaded images automatically..."
                : "Ready. Images will be fitted proportionally to A4 pages."}
            </p>
            <button
              type="button"
              disabled={!readyToConvert}
              onClick={handleConvert}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-7 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              style={{ backgroundColor: ACCENT }}
            >
              {converting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileCheck2 className="h-4 w-4" />
              )}
              <span>{converting ? "Creating PDF..." : "Convert to PDF"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
