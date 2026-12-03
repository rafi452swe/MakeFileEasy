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
import {
  ApiError,
  ImageItem,
  JobStatus,
  MAX_UPLOAD_BYTES,
  clearImageSession,
  convertImagesToPdf,
  deleteJob,
  getJobStatus,
  getSessionImages,
  imageThumbUrl,
  jobDownloadUrl,
  removeSessionImage,
  uploadImages,
} from "@/lib/api";
import { formatBytes, hasAllowedExtension } from "@/lib/format";
import { BackLink } from "@/components/BackLink";

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
const ACCENT = "#A855F7";
const ACCENT_SOFT = "rgba(168, 85, 247, 0.12)";

interface LocalImageCard extends ImageItem {
  localPreviewUrl?: string;
}

function SortableImageCard({
  item,
  session,
  index,
  total,
  onMove,
  onRemove,
  disabled,
}: {
  item: LocalImageCard;
  session: string;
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

  const previewSrc =
    item.status === "ready" ? imageThumbUrl(session, item.id) : item.localPreviewUrl;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] transition-shadow hover:shadow-sm"
    >
      {/* Thumbnail area */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[var(--bg-subtle)]">
        {previewSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewSrc}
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
  const [session, setSession] = useState<string | null>(null);
  const [images, setImages] = useState<LocalImageCard[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [converting, setConverting] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const imagePollRef = useRef<number | null>(null);
  const jobPollRef = useRef<number | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Clean up object URLs & timers on unmount
  useEffect(() => {
    return () => {
      if (imagePollRef.current !== null) window.clearTimeout(imagePollRef.current);
      if (jobPollRef.current !== null) window.clearTimeout(jobPollRef.current);
    };
  }, []);

  // Poll session while any image is still auto-enhancing
  const anyProcessing = images.some((i) => i.status === "processing");
  useEffect(() => {
    if (!session || !anyProcessing) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await getSessionImages(session);
        if (cancelled) return;
        const byId = new Map(res.images.map((im) => [im.id, im]));
        setImages((prev) =>
          prev.map((item) => {
            const updated = byId.get(item.id);
            return updated ? { ...item, ...updated } : item;
          })
        );
      } catch {
        // retry on next tick
      }
      if (!cancelled) {
        imagePollRef.current = window.setTimeout(poll, 450);
      }
    };
    imagePollRef.current = window.setTimeout(poll, 350);
    return () => {
      cancelled = true;
      if (imagePollRef.current !== null) window.clearTimeout(imagePollRef.current);
    };
  }, [session, anyProcessing]);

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

      const localUrls = valid.map((f) => URL.createObjectURL(f));
      setUploading(true);
      setUploadPct(0);
      try {
        const res = await uploadImages(valid, session, (pct) => setUploadPct(pct));
        setSession(res.session);
        if (res.errors.length) {
          setError(res.errors.map((e) => `${e.name}: ${e.error}`).join(" "));
        }
        const added: LocalImageCard[] = res.images.map((img, i) => ({
          ...img,
          localPreviewUrl: localUrls[i],
        }));
        setImages((prev) => [...prev, ...added]);
        setJob(null);
      } catch (err) {
        localUrls.forEach((u) => URL.revokeObjectURL(u));
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not upload image(s). Please check your connection and try again."
        );
      } finally {
        setUploading(false);
        setUploadPct(0);
      }
    },
    [session]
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

  const removeImage = async (id: string) => {
    const target = images.find((i) => i.id === id);
    if (target?.localPreviewUrl) URL.revokeObjectURL(target.localPreviewUrl);
    setImages((prev) => prev.filter((i) => i.id !== id));
    if (session) {
      await removeSessionImage(session, id).catch(() => {});
    }
  };

  const handleConvert = async () => {
    if (!session || images.length === 0) return;
    setError(null);
    setConverting(true);
    setJob(null);
    try {
      const { job_id } = await convertImagesToPdf(
        session,
        images.map((i) => i.id)
      );
      const poll = async () => {
        try {
          const status = await getJobStatus(job_id);
          setJob(status);
          if (status.status === "done") {
            setConverting(false);
            return;
          }
          if (status.status === "error") {
            setError(status.error || "Could not create PDF.");
            setConverting(false);
            return;
          }
          jobPollRef.current = window.setTimeout(poll, 350);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Lost connection while creating PDF.");
          setConverting(false);
        }
      };
      poll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start PDF creation.");
      setConverting(false);
    }
  };

  const handleReset = () => {
    if (imagePollRef.current !== null) window.clearTimeout(imagePollRef.current);
    if (jobPollRef.current !== null) window.clearTimeout(jobPollRef.current);
    images.forEach((i) => {
      if (i.localPreviewUrl) URL.revokeObjectURL(i.localPreviewUrl);
    });
    if (session) void clearImageSession(session);
    if (job?.id) void deleteJob(job.id);
    setSession(null);
    setImages([]);
    setJob(null);
    setError(null);
    setConverting(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const readyToConvert =
    Boolean(session) &&
    images.length > 0 &&
    !uploading &&
    !converting &&
    !anyProcessing &&
    images.every((i) => i.status === "ready");

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Top-left Back Navigation */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <BackLink label="Back to All Categories" href="/" accent="image" />
        {job?.status === "done" && (
          <BackLink
            label="Back to Image to PDF"
            onClick={() => setJob(null)}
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
      {job?.status === "done" && job.result ? (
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
            {job.result.filename} &middot; {formatBytes(job.result.size)} &middot;{" "}
            {String(job.result.details.pages ?? images.length)} page
            {Number(job.result.details.pages ?? images.length) === 1 ? "" : "s"} (A4)
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={jobDownloadUrl(job.id)}
              download={job.result.filename}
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
            {uploading ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : (
              <ImagePlus className="h-7 w-7" />
            )}
          </div>

          <h2 className="mt-5 text-lg font-semibold text-[var(--text)]">
            {uploading ? `Uploading... ${uploadPct}%` : "Upload Your First Image"}
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Drag and drop images here, or browse from your device.
          </p>
          <p className="mt-1 text-xs text-[var(--text-subtle)]">
            Supported formats: JPG, JPEG, PNG, WEBP &middot; Automatically scanned and enhanced
          </p>

          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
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
                disabled={uploading || converting}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add More Images</span>
              </button>
              <button
                type="button"
                disabled={uploading || converting}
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
                    session={session!}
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
              disabled={uploading || converting}
              onClick={() => inputRef.current?.click()}
              className="flex aspect-[3/4] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 p-4 text-center text-[var(--text-muted)] transition-colors hover:border-[#A855F7] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-40"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-[#A855F7]" />
                  <span className="mt-2 text-xs font-medium">Uploading {uploadPct}%</span>
                </>
              ) : (
                <>
                  <Plus className="h-6 w-6" />
                  <span className="mt-2 text-xs font-semibold">+ Add More Images</span>
                </>
              )}
            </button>
          </div>

          {/* Processing bar when assembling PDF */}
          {converting && (
            <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--text)]">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{job?.stage || "Creating PDF..."}</span>
                </span>
                <span>{job?.progress != null ? `${Math.round(job.progress)}%` : ""}</span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border)]">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${job?.progress != null ? Math.max(8, job.progress) : 15}%`,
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
