import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Automatically resizes & compresses large client images (max 1600px, JPEG 0.86)
 * before uploading to R2, saving ~80-90% storage and speeding up Gemini Vision.
 */
async function compressImageFileIfNeeded(file: File): Promise<File> {
  if (
    typeof window === "undefined" ||
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.type === "image/svg+xml"
  ) {
    return file;
  }

  const MAX_DIM = 1600;
  const MIN_COMPRESS_BYTES = 350 * 1024; // 350 KB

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

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.86)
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
  folder: "koc" | "products" | "tryon" | "angles" | "videos" | "final"
): Promise<string> {
  const file = await compressImageFileIfNeeded(rawFile);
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

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.target = "_blank";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
