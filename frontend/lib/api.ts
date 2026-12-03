export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB default client hint (backend also enforces)

export interface JobResult {
  filename: string;
  size: number;
  media_type: string;
  details: Record<string, unknown>;
}

export interface JobStatus {
  id: string;
  tool: string;
  status: "queued" | "processing" | "done" | "error";
  progress: number | null;
  stage: string;
  error: string | null;
  error_code: string | null;
  expires_at: number;
  result?: JobResult;
}

export interface ImageItem {
  id: string;
  name: string;
  size: number;
  status: "processing" | "ready" | "error";
  error: string | null;
  note: string | null;
  cropped: boolean;
  width: number;
  height: number;
}

export interface ImageUploadResponse {
  session: string;
  images: ImageItem[];
  errors: { name: string; error: string }[];
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function parseErrorPayload(text: string, fallback: string): { detail: string; code?: string } {
  try {
    const data = JSON.parse(text);
    if (typeof data?.detail === "string") {
      return { detail: data.detail, code: data.code };
    }
  } catch {
    // ignore
  }
  return { detail: fallback };
}

/**
 * Upload files to a tool endpoint using XMLHttpRequest so we get real upload
 * byte progress events rather than faking progress.
 */
export function submitToolJob(
  toolId: string,
  files: File[],
  options: { level?: string; mode?: string },
  onUploadProgress?: (pct: number) => void
): Promise<{ job_id: string }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const f of files) {
      form.append("files", f, f.name);
    }
    if (options.level) form.append("level", options.level);
    if (options.mode) form.append("mode", options.mode);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/tools/${encodeURIComponent(toolId)}`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onUploadProgress) {
        onUploadProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new ApiError("Unexpected response from server.", xhr.status));
        }
      } else {
        const parsed = parseErrorPayload(xhr.responseText, "Upload failed. Please try again.");
        reject(new ApiError(parsed.detail, xhr.status, parsed.code));
      }
    };
    xhr.onerror = () => {
      reject(
        new ApiError(
          "Could not reach the processing server. Make sure the backend is running and try again.",
          0,
          "network_error"
        )
      );
    };
    xhr.send(form);
  });
}

export async function getJobStatus(jobId: string): Promise<JobStatus> {
  const res = await fetch(`${API_URL}/api/jobs/${encodeURIComponent(jobId)}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    const parsed = parseErrorPayload(await res.text(), "Could not check job status.");
    throw new ApiError(parsed.detail, res.status, parsed.code);
  }
  return res.json();
}

export function jobDownloadUrl(jobId: string): string {
  return `${API_URL}/api/jobs/${encodeURIComponent(jobId)}/download`;
}

export async function deleteJob(jobId: string): Promise<void> {
  await fetch(`${API_URL}/api/jobs/${encodeURIComponent(jobId)}`, { method: "DELETE" }).catch(() => {});
}

export function uploadImages(
  files: File[],
  session: string | null,
  onUploadProgress?: (pct: number) => void
): Promise<ImageUploadResponse> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const f of files) {
      form.append("files", f, f.name);
    }
    if (session) form.append("session", session);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/images`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onUploadProgress) {
        onUploadProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new ApiError("Unexpected response from server.", xhr.status));
        }
      } else {
        const parsed = parseErrorPayload(xhr.responseText, "Image upload failed.");
        reject(new ApiError(parsed.detail, xhr.status, parsed.code));
      }
    };
    xhr.onerror = () => {
      reject(
        new ApiError(
          "Could not reach the processing server. Make sure the backend is running and try again.",
          0,
          "network_error"
        )
      );
    };
    xhr.send(form);
  });
}

export async function getSessionImages(session: string): Promise<{ session: string; images: ImageItem[] }> {
  const res = await fetch(`${API_URL}/api/images/${encodeURIComponent(session)}`, { cache: "no-store" });
  if (!res.ok) {
    const parsed = parseErrorPayload(await res.text(), "Could not refresh images.");
    throw new ApiError(parsed.detail, res.status, parsed.code);
  }
  return res.json();
}

export function imageThumbUrl(session: string, imageId: string): string {
  return `${API_URL}/api/images/${encodeURIComponent(session)}/${encodeURIComponent(imageId)}/thumb`;
}

export async function removeSessionImage(session: string, imageId: string): Promise<void> {
  await fetch(`${API_URL}/api/images/${encodeURIComponent(session)}/${encodeURIComponent(imageId)}`, {
    method: "DELETE",
  });
}

export async function clearImageSession(session: string): Promise<void> {
  await fetch(`${API_URL}/api/images/${encodeURIComponent(session)}`, { method: "DELETE" }).catch(() => {});
}

export async function convertImagesToPdf(session: string, order: string[]): Promise<{ job_id: string }> {
  const res = await fetch(`${API_URL}/api/images/${encodeURIComponent(session)}/convert`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ order }),
  });
  if (!res.ok) {
    const parsed = parseErrorPayload(await res.text(), "Could not start PDF conversion.");
    throw new ApiError(parsed.detail, res.status, parsed.code);
  }
  return res.json();
}
