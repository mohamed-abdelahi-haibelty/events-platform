import { MEDIA } from "@/lib/config";
import { MEDIA_KIND_RULES, type ImageKind } from "@/lib/cloudinary/media";
import type { ErrorCode } from "@/lib/errors/codes";

/** A failed step; `retry` marks failures worth another attempt (network, outage). */
export class UploadFailure extends Error {
  override name = "UploadFailure";
  constructor(
    readonly code: ErrorCode | "NETWORK" | "ABORTED",
    readonly retry = false,
  ) {
    super(code);
  }
}

/** Checked before anything is sent: allowed type and the size before resizing. */
export function checkFile(
  file: File,
  kind: ImageKind,
): "FILE_TYPE_NOT_ALLOWED" | "FILE_TOO_LARGE" | null {
  if (!MEDIA_KIND_RULES[kind].mimeTypes.includes(file.type)) return "FILE_TYPE_NOT_ALLOWED";
  if (file.size > MEDIA.maxUploadBytes) return "FILE_TOO_LARGE";
  return null;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Resizes to at most `MEDIA.maxEdgePx` on the long edge and re-encodes: photos as JPEG,
 * logos as WebP (PNG where the browser cannot encode WebP) to keep transparency.
 */
export async function prepareImage(file: File, kind: ImageKind): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UploadFailure("FILE_TYPE_NOT_ALLOWED");
  }
  const scale = Math.min(1, MEDIA.maxEdgePx / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new UploadFailure("UNEXPECTED");
  const keepsTransparency = kind === "organizer_logo";
  if (!keepsTransparency) {
    // JPEG has no transparency: flatten onto white rather than black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = keepsTransparency
    ? ((await toBlob(canvas, "image/webp", 0.9)) ?? (await toBlob(canvas, "image/png", 1)))
    : await toBlob(canvas, "image/jpeg", 0.85);
  if (!blob) throw new UploadFailure("UNEXPECTED");
  if (blob.size > MEDIA.maxUploadBytes) throw new UploadFailure("FILE_TOO_LARGE");
  return blob;
}

type Signed = {
  uploadUrl: string;
  apiKey: string;
  params: Record<string, string | number>;
  signature: string;
};

export async function requestSignature(
  kind: ImageKind,
  blob: Blob,
  signal: AbortSignal,
): Promise<Signed> {
  let response: Response;
  try {
    response = await fetch("/api/uploads/sign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, type: blob.type, size: blob.size }),
      signal,
    });
  } catch {
    throw new UploadFailure(signal.aborted ? "ABORTED" : "NETWORK", !signal.aborted);
  }
  if (response.ok) return (await response.json()) as Signed;
  const body = (await response.json().catch(() => null)) as { error?: { code?: ErrorCode } } | null;
  throw new UploadFailure(body?.error?.code ?? "UNEXPECTED", response.status >= 500);
}

/** Direct upload to Cloudinary with progress; XMLHttpRequest because fetch has no upload progress. */
export function uploadToCloudinary(
  signed: Signed,
  blob: Blob,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(signed.params)) form.set(key, String(value));
    form.set("api_key", signed.apiKey);
    form.set("signature", signed.signature);
    form.set("file", blob);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", signed.uploadUrl);
    xhr.timeout = MEDIA.uploadTimeoutMs;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      const publicId = (() => {
        try {
          return (JSON.parse(xhr.responseText) as { public_id?: unknown }).public_id;
        } catch {
          return undefined;
        }
      })();
      if (xhr.status === 200 && typeof publicId === "string") resolve(publicId);
      else if (xhr.status === 400) reject(new UploadFailure("FILE_TYPE_NOT_ALLOWED"));
      else reject(new UploadFailure("UNEXPECTED", xhr.status >= 500 || xhr.status === 0));
    };
    xhr.onerror = () => reject(new UploadFailure("NETWORK", true));
    xhr.ontimeout = () => reject(new UploadFailure("NETWORK", true));
    xhr.onabort = () => reject(new UploadFailure("ABORTED"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}
