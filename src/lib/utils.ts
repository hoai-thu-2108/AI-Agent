import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Automatically resizes & compresses large client images before uploading to R2.
 * Preserves sharp Full-HD+ resolution (2160px, JPEG 0.93, high-quality smoothing)
 * for generated Look/Try-on keyframes (`angles`/`tryon`) so web previews and Veo 3
 * inputs stay crisp, while keeping reference photos lightweight (1600px, JPEG 0.88).
 */
async function compressImageFileIfNeeded(
  file: File,
  folder: "koc" | "products" | "tryon" | "angles" | "videos" | "final" | "poses"
): Promise<File> {
  if (
    typeof window === "undefined" ||
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.type === "image/svg+xml"
  ) {
    return file;
  }

  const isHighResRender = folder === "angles" || folder === "tryon";
  const isPoseRef = folder === "poses";
  const MAX_DIM = isHighResRender ? 2160 : isPoseRef ? 1024 : 1600;
  const QUALITY = isHighResRender ? 0.93 : isPoseRef ? 0.82 : 0.88;
  const MIN_COMPRESS_BYTES = isHighResRender
    ? 700 * 1024
    : isPoseRef
      ? 120 * 1024
      : 350 * 1024;

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const needsResize = img.naturalWidth > MAX_DIM || img.naturalHeight > MAX_DIM;
    if (!needsResize && file.size <= MIN_COMPRESS_BYTES) {
      return file;
    }

    const scale = needsResize
      ? Math.min(MAX_DIM / img.naturalWidth, MAX_DIM / img.naturalHeight)
      : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }

    const nextName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nextName, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

export async function uploadFileToServer(
  rawFile: File,
  folder: "koc" | "products" | "tryon" | "angles" | "videos" | "final" | "poses"
): Promise<string> {
  const file = await compressImageFileIfNeeded(rawFile, folder);
  const contentType = file.type || "application/octet-stream";

  // 1. Try Cloudflare R2 Presigned Direct Upload first (bypasses Vercel 4.5MB limit & enforces 9GB hard cap!)
  const presignRes = await fetch("/api/upload/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name || "upload.bin",
      folder,
      contentType,
      fileSize: file.size,
    }),
  });

  if (presignRes.status === 403) {
    const errData = (await presignRes.json()) as { error?: string };
    throw new Error(
      errData.error ||
        "Đã đạt ngưỡng trần an toàn 9GB/10GB Free trên Cloudflare R2. Hãy xóa bớt file cũ."
    );
  }

  if (presignRes.ok) {
    const presignData = (await presignRes.json()) as {
      mode?: "r2_direct" | "server_fallback";
      uploadUrl?: string;
      publicUrl?: string;
    };

    if (
      presignData.mode === "r2_direct" &&
      presignData.uploadUrl &&
      presignData.publicUrl
    ) {
      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": contentType,
        },
        body: file,
      });

      if (!putRes.ok) {
        throw new Error(
          `Upload trực tiếp lên Cloudflare R2 thất bại (HTTP ${putRes.status}). Hãy kiểm tra cấu hình CORS của R2 bucket.`
        );
      }
      return presignData.publicUrl;
    }
  }

  // 2. Fallback to server upload (Vercel Blob or Local /public/uploads)
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  const res = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || "Upload file thất bại.");
  }
  return data.url;
}

export function copyToClipboard(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

export function sanitizeDownloadFilename(raw: string, fallbackExt = ".mp4"): string {
  const ascii = (raw || `video${fallbackExt}`)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (!ascii) return `video${fallbackExt}`;
  return ascii.includes(".") ? ascii : `${ascii}${fallbackExt}`;
}

/**
 * Wraps remote R2/Blob/local media URLs with `/api/media/download` so iOS Safari
 * receives `Content-Disposition: attachment` and downloads the file instead of
 * opening the native inline video player.
 */
export function buildMediaDownloadUrl(url: string, filename: string): string {
  if (!url || url.startsWith("blob:") || url.startsWith("data:")) {
    return url;
  }
  const safeName = sanitizeDownloadFilename(filename);
  return `/api/media/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(safeName)}`;
}

/**
 * On iPhone/iPad (iOS Safari), triggers the native Share Sheet ("Lưu video" -> Photos)
 * when a local MP4 Blob is available; falls back to direct attachment download.
 */
export async function shareOrDownloadVideoBlob(
  blob: Blob,
  filename: string,
  fallbackRemoteUrl?: string | null
): Promise<void> {
  const safeName = sanitizeDownloadFilename(filename, ".mp4");
  const isTouchMobile =
    typeof navigator !== "undefined" &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  if (isTouchMobile && typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([blob], safeName, { type: blob.type || "video/mp4" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: safeName });
        return;
      }
    } catch (err) {
      // User dismissed share sheet -> do not force extra download
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
    }
  }

  if (fallbackRemoteUrl) {
    window.location.assign(buildMediaDownloadUrl(fallbackRemoteUrl, safeName));
    return;
  }

  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
}

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = buildMediaDownloadUrl(url, filename);
  a.download = sanitizeDownloadFilename(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Sorts wardrobe items by recency ("newest" | "oldest").
 * - Distinct sets uploaded together in one batch (5s bucket) follow the active direction
 *   (e.g. Set 50 -> Set 49 -> ... -> Set 45 for "newest").
 * - Sibling Looks split from the SAME collage (same Set N or shared imageUrl) stay in
 *   natural Look 1 -> Look N ascending order in BOTH directions.
 */
export function sortWardrobeItemsByRecency<
  T extends {
    id: number;
    name?: string | null;
    imageUrl?: string | null;
    createdAt?: Date | string | null;
  },
>(items: T[], order: "newest" | "oldest" = "newest"): T[] {
  const bucketOf = (item: T) => {
    const ts = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    return Number.isFinite(ts) ? Math.floor(ts / 5000) : 0;
  };
  const parseSetLook = (name?: string | null) => {
    const raw = (name || "").trim();
    const setMatch = raw.match(/^Set\s*(\d+)\b/i);
    const lookMatch = raw.match(/\bLook\s*(\d+)\b/i);
    return {
      setNum: setMatch ? Number(setMatch[1]) : null,
      lookNum: lookMatch ? Number(lookMatch[1]) : null,
    };
  };
  return [...items].sort((a, b) => {
    const ba = bucketOf(a);
    const bb = bucketOf(b);
    if (ba !== bb) {
      return order === "newest" ? bb - ba : ba - bb;
    }
    const pa = parseSetLook(a.name);
    const pb = parseSetLook(b.name);
    const sameCollageGroup =
      (pa.setNum !== null && pa.setNum === pb.setNum) ||
      Boolean(a.imageUrl && b.imageUrl && a.imageUrl === b.imageUrl);
    if (sameCollageGroup) {
      if (pa.lookNum !== null && pb.lookNum !== null && pa.lookNum !== pb.lookNum) {
        return pa.lookNum - pb.lookNum;
      }
      return a.id - b.id;
    }
    if (pa.setNum !== null && pb.setNum !== null && pa.setNum !== pb.setNum) {
      return order === "newest" ? pb.setNum - pa.setNum : pa.setNum - pb.setNum;
    }
    return order === "newest" ? b.id - a.id : a.id - b.id;
  });
}
