"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  GripVertical,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  ApiError,
  JobStatus,
  MAX_UPLOAD_BYTES,
  deleteJob,
  getJobStatus,
  jobDownloadUrl,
  submitToolJob,
} from "@/lib/api";
import { formatBytes, hasAllowedExtension } from "@/lib/format";
import { ToolMeta, getCategory } from "@/lib/tools";

interface QueuedFile {
  uid: string;
  file: File;
}

const COMPRESSION_LEVELS = [
  {
    id: "low",
    title: "Low Compression",
    desc: "Highest visual quality, moderate size reduction.",
  },
  {
    id: "recommended",
    title: "Recommended Compression",
    desc: "Balanced quality and file size for everyday sharing.",
  },
  {
    id: "high",
    title: "High Compression",
    desc: "Smallest file size with stronger image optimization.",
  },
] as const;

function SortableFileRow({
  item,
  index,
  total,
  onMove,
  onRemove,
  disabled,
}: {
  item: QueuedFile;
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  onRemove: (uid: string) => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.uid, disabled });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 transition-colors"
    >
      <button
        type="button"
        aria-label={`Drag to reorder ${item.file.name}`}
        disabled={disabled}
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none rounded p-1 text-[var(--text-subtle)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] active:cursor-grabbing disabled:opacity-40"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-muted)]">
        {index + 1}
      </span>

      <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--text)]">{item.file.name}</p>
        <p className="text-xs text-[var(--text-subtle)]">{formatBytes(item.file.size)}</p>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Move ${item.file.name} up`}
          disabled={disabled || index === 0}
          onClick={() => onMove(index, index - 1)}
          className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-30"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label={`Move ${item.file.name} down`}
          disabled={disabled || index === total - 1}
          onClick={() => onMove(index, index + 1)}
          className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-30"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${item.file.name}`}
          disabled={disabled}
          onClick={() => onRemove(item.uid)}
          className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500 disabled:opacity-30"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ToolWorkspace({ tool }: { tool: ToolMeta }) {
  const category = getCategory(tool.category);
  const inputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);
  const [level, setLevel] = useState<"low" | "recommended" | "high">("recommended");
  const [mode, setMode] = useState<"editable" | "layout">("editable");

  const [phase, setPhase] = useState<"idle" | "uploading" | "processing" | "done" | "error">("idle");
  const [uploadPct, setUploadPct] = useState(0);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pollTimer = useRef<number | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const clearPoll = () => {
    if (pollTimer.current !== null) {
      window.clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  };

  useEffect(() => clearPoll, []);

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (!list.length) return;
      setError(null);

      const valid: QueuedFile[] = [];
      const rejected: string[] = [];

      for (const f of list) {
        if (!hasAllowedExtension(f.name, tool.extensions)) {
          rejected.push(`${f.name} (unsupported type)`);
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
        valid.push({ uid: `${Date.now()}-${Math.random().toString(36).slice(2)}`, file: f });
      }

      if (rejected.length) {
        setError(`Skipped invalid file(s): ${rejected.join(", ")}. Allowed: ${tool.acceptLabels.join(", ")}.`);
      }

      if (!valid.length) return;
      if (tool.multiple) {
        setFiles((prev) => [...prev, ...valid]);
      } else {
        setFiles([valid[0]]);
      }
      setPhase("idle");
      setJob(null);
    },
    [tool.acceptLabels, tool.extensions, tool.multiple]
  );

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingOver(false);
    if (phase === "uploading" || phase === "processing") return;
    addFiles(e.dataTransfer.files);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setFiles((items) => {
      const oldIndex = items.findIndex((i) => i.uid === active.id);
      const newIndex = items.findIndex((i) => i.uid === over.id);
      return arrayMove(items, oldIndex, newIndex);
    });
  };

  const moveFile = (from: number, to: number) => {
    setFiles((items) => arrayMove(items, from, to));
  };

  const removeFile = (uid: string) => {
    setFiles((items) => items.filter((i) => i.uid !== uid));
  };

  const pollJob = useCallback((jobId: string) => {
    const tick = async () => {
      try {
        const status = await getJobStatus(jobId);
        setJob(status);
        if (status.status === "done") {
          setPhase("done");
          return;
        }
        if (status.status === "error") {
          setError(status.error || "Processing failed. Please try again.");
          setPhase("error");
          return;
        }
        pollTimer.current = window.setTimeout(tick, 400);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Lost connection while checking status.");
        setPhase("error");
      }
    };
    tick();
  }, []);

  const handleProcess = async () => {
    setError(null);
    if (files.length === 0) {
      setError("Please select a file first.");
      return;
    }
    if (tool.multiple && files.length < 2) {
      setError("Please add at least two files to merge.");
      return;
    }

    clearPoll();
    setPhase("uploading");
    setUploadPct(0);
    setJob(null);

    try {
      const { job_id } = await submitToolJob(
        tool.id,
        files.map((f) => f.file),
        {
          level: tool.hasLevels ? level : undefined,
          mode: tool.hasModeOption ? mode : undefined,
        },
        (pct) => setUploadPct(pct)
      );
      setPhase("processing");
      pollJob(job_id);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Could not upload your file. Please check your connection and try again.";
      setError(msg);
      setPhase("error");
    }
  };

  const handleReset = () => {
    clearPoll();
    if (job?.id) {
      void deleteJob(job.id);
    }
    setFiles([]);
    setPhase("idle");
    setUploadPct(0);
    setJob(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const busy = phase === "uploading" || phase === "processing";
  const details = job?.result?.details ?? {};
  const isCompression = tool.category === "compress";
  const origSize = typeof details.original_size === "number" ? details.original_size : null;
  const compSize = typeof details.compressed_size === "number" ? details.compressed_size : null;
  const savedBytes = typeof details.saved_bytes === "number" ? details.saved_bytes : 0;
  const reductionPct = typeof details.reduction_percent === "number" ? details.reduction_percent : 0;
  const reduced = Boolean(details.reduced);
  const resultNote = typeof details.note === "string" ? details.note : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      {/* Back link */}
      <Link
        href={category.href}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to {category.title}</span>
      </Link>

      {/* Header */}
      <div className="mt-5">
        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-semibold"
            style={{ backgroundColor: category.accentSoft, color: category.accent }}
          >
            {category.title}
          </span>
          <span className="text-xs text-[var(--text-subtle)]">
            Supports {tool.acceptLabels.join(", ")}
          </span>
        </div>
        <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
          {tool.title}
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)] sm:text-base">{tool.description}</p>
      </div>

      {/* Hidden file input */}
      <input
        ref={inputRef}
        type="file"
        accept={tool.accept}
        multiple={tool.multiple}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="flex-1">{error}</p>
        </div>
      )}

      {/* Main card */}
      <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs sm:p-8">
        {phase === "done" && job?.result ? (
          /* Success view */
          <div className="text-center">
            <div
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
              style={{ backgroundColor: category.accentSoft, color: category.accent }}
            >
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-[var(--text)]">
              Your {tool.outputLabel} is ready
            </h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {job.result.filename} &middot; {formatBytes(job.result.size)}
            </p>

            {/* Compression stats */}
            {isCompression && origSize !== null && compSize !== null && (
              <div className="mt-6 grid grid-cols-2 gap-3 text-left sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5">
                  <p className="text-xs text-[var(--text-subtle)]">Original Size</p>
                  <p className="mt-1 text-base font-semibold text-[var(--text)]">
                    {formatBytes(origSize)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5">
                  <p className="text-xs text-[var(--text-subtle)]">Final Size</p>
                  <p className="mt-1 text-base font-semibold text-[var(--text)]">
                    {formatBytes(compSize)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5">
                  <p className="text-xs text-[var(--text-subtle)]">Space Saved</p>
                  <p className="mt-1 text-base font-semibold text-[var(--text)]">
                    {reduced ? formatBytes(savedBytes) : "0 B"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5">
                  <p className="text-xs text-[var(--text-subtle)]">Reduced</p>
                  <p
                    className="mt-1 text-base font-semibold"
                    style={{ color: reduced ? category.accent : "var(--text-muted)" }}
                  >
                    {reduced ? `${reductionPct}%` : "0%"}
                  </p>
                </div>
              </div>
            )}

            {/* Honest note / limitations from backend */}
            {resultNote && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 text-left text-xs text-[var(--text-muted)]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-subtle)]" />
                <p>{resultNote}</p>
              </div>
            )}

            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a
                href={jobDownloadUrl(job.id)}
                download={job.result.filename}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 sm:w-auto"
                style={{ backgroundColor: category.accent }}
              >
                <Download className="h-4 w-4" />
                <span>Download {tool.category === "convert" ? "Converted" : tool.category === "merge" ? "Merged" : "Compressed"} File</span>
              </a>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] sm:w-auto"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{tool.anotherLabel}</span>
              </button>
            </div>
          </div>
        ) : (
          /* Upload + Options + Progress view */
          <>
            {/* Dropzone */}
            {files.length === 0 ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingOver(true);
                }}
                onDragLeave={() => setDraggingOver(false)}
                onDrop={onDrop}
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  draggingOver
                    ? "bg-[var(--surface-hover)]"
                    : "bg-[var(--bg-subtle)]/60 hover:bg-[var(--bg-subtle)]"
                }`}
                style={{
                  borderColor: draggingOver ? category.accent : "var(--border-strong)",
                }}
              >
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-xl"
                  style={{ backgroundColor: category.accentSoft, color: category.accent }}
                >
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="mt-4 text-base font-medium text-[var(--text)]">
                  {tool.multiple ? "Drop your files here" : "Drop your file here"}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Supported: {tool.acceptLabels.join(", ")} &middot; Max 50 MB per file
                </p>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: category.accent }}
                >
                  <span>Browse Files</span>
                </button>
              </div>
            ) : (
              /* Selected file(s) list */
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    {tool.multiple
                      ? `Selected Files (${files.length}) — Drag to reorder`
                      : "Selected File"}
                  </h2>
                  <div className="flex items-center gap-2">
                    {tool.multiple && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => inputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add More Files</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReset}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-40"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggingOver(true);
                  }}
                  onDragLeave={() => setDraggingOver(false)}
                  onDrop={onDrop}
                  className="mt-3 space-y-2"
                >
                  {tool.multiple ? (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={files.map((f) => f.uid)}
                        strategy={verticalListSortingStrategy}
                      >
                        {files.map((item, idx) => (
                          <SortableFileRow
                            key={item.uid}
                            item={item}
                            index={idx}
                            total={files.length}
                            onMove={moveFile}
                            onRemove={removeFile}
                            disabled={busy}
                          />
                        ))}
                      </SortableContext>
                    </DndContext>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <FileText className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text)]">
                            {files[0].file.name}
                          </p>
                          <p className="text-xs text-[var(--text-subtle)]">
                            {formatBytes(files[0].file.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => inputRef.current?.click()}
                        className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                      >
                        Change
                      </button>
                    </div>
                  )}
                </div>

                {/* Compression level options */}
                {tool.hasLevels && (
                  <div className="mt-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                      Compression Level
                    </p>
                    <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                      {COMPRESSION_LEVELS.map((opt) => {
                        const selected = level === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={busy}
                            onClick={() => setLevel(opt.id)}
                            className={`rounded-xl border p-3.5 text-left transition-all ${
                              selected
                                ? "bg-[var(--bg-subtle)] shadow-xs"
                                : "border-[var(--border)] hover:bg-[var(--surface-hover)]"
                            }`}
                            style={{
                              borderColor: selected ? category.accent : undefined,
                            }}
                          >
                            <p className="text-sm font-semibold text-[var(--text)]">{opt.title}</p>
                            <p className="mt-1 text-xs text-[var(--text-muted)]">{opt.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Conversion mode option for Word->PPTX and PPTX->Word */}
                {tool.hasModeOption && tool.modeLabels && (
                  <div className="mt-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                      Conversion Mode
                    </p>
                    <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                      {(["editable", "layout"] as const).map((key) => {
                        const selected = mode === key;
                        const info = tool.modeLabels![key];
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={busy}
                            onClick={() => setMode(key)}
                            className={`rounded-xl border p-3.5 text-left transition-all ${
                              selected
                                ? "bg-[var(--bg-subtle)] shadow-xs"
                                : "border-[var(--border)] hover:bg-[var(--surface-hover)]"
                            }`}
                            style={{
                              borderColor: selected ? category.accent : undefined,
                            }}
                          >
                            <p className="text-sm font-semibold text-[var(--text)]">{info.label}</p>
                            <p className="mt-1 text-xs text-[var(--text-muted)]">{info.detail}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Real progress indicator */}
                {busy && (
                  <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
                    <div className="flex items-center justify-between text-xs font-medium text-[var(--text)]">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>
                          {phase === "uploading"
                            ? "Uploading file(s)..."
                            : job?.stage || "Processing..."}
                        </span>
                      </span>
                      <span>
                        {phase === "uploading"
                          ? `${uploadPct}%`
                          : job?.progress != null
                          ? `${Math.round(job.progress)}%`
                          : ""}
                      </span>
                    </div>
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border)]">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${
                            phase === "uploading"
                              ? uploadPct
                              : job?.progress != null
                              ? Math.max(4, job.progress)
                              : 15
                          }%`,
                          backgroundColor: category.accent,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Primary action button */}
                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    disabled={busy || (tool.multiple && files.length < 2)}
                    onClick={handleProcess}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    style={{ backgroundColor: category.accent }}
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{busy ? "Working..." : tool.actionLabel}</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Honest limitation / privacy note */}
      {tool.limitationNote && (
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-xs text-[var(--text-muted)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-subtle)]" />
          <p>{tool.limitationNote}</p>
        </div>
      )}
    </div>
  );
}
