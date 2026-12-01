import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export async function uploadFileToServer(
  file: File,
  folder: "koc" | "products" | "tryon" | "angles" | "videos" | "final"
): Promise<string> {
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
