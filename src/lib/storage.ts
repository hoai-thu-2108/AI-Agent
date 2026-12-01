import { put, del } from "@vercel/blob";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

function sanitizeExt(filename: string, contentType?: string): string {
  const extFromName = path.extname(filename).toLowerCase();
  if (extFromName && extFromName.length <= 6) return extFromName;
  if (contentType?.includes("png")) return ".png";
  if (contentType?.includes("webp")) return ".webp";
  if (contentType?.includes("mp4")) return ".mp4";
  if (contentType?.includes("mpeg")) return ".mp3";
  return ".jpg";
}

export async function uploadMediaBuffer(params: {
  buffer: Buffer;
  filename: string;
  folder: "koc" | "products" | "tryon" | "angles" | "videos" | "final";
  contentType: string;
}): Promise<string> {
  const ext = sanitizeExt(params.filename, params.contentType);
  const uniqueName = `${params.folder}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(uniqueName, params.buffer, {
      access: "public",
      contentType: params.contentType,
      addRandomSuffix: false,
    });
    return blob.url;
  }

  // Local fallback when running without Vercel Blob token
  const localPath = path.join(LOCAL_UPLOAD_DIR, uniqueName);
  await mkdir(path.dirname(localPath), { recursive: true });
  await writeFile(localPath, params.buffer);
  return `/uploads/${uniqueName}`;
}

export async function deleteMediaUrl(url: string): Promise<void> {
  if (!url) return;
  if (url.startsWith("https://") && url.includes("blob.vercel-storage.com")) {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      await del(url);
    }
    return;
  }
  if (url.startsWith("/uploads/")) {
    const rel = url.replace(/^\/uploads\//, "");
    const localPath = path.join(LOCAL_UPLOAD_DIR, rel);
    try {
      await unlink(localPath);
    } catch {
      // Ignore if file already deleted
    }
  }
}

export async function fetchMediaAsBase64(
  url: string
): Promise<{ data: string; mimeType: string }> {
  if (url.startsWith("/uploads/")) {
    const rel = url.replace(/^\/uploads\//, "");
    const localPath = path.join(LOCAL_UPLOAD_DIR, rel);
    const buffer = await readFile(localPath);
    const ext = path.extname(localPath).toLowerCase();
    const mimeType =
      ext === ".png"
        ? "image/png"
        : ext === ".webp"
          ? "image/webp"
          : ext === ".mp4"
            ? "video/mp4"
            : "image/jpeg";
    return { data: buffer.toString("base64"), mimeType };
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Không thể tải file media từ ${url} (HTTP ${res.status})`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const mimeType = res.headers.get("content-type") || "image/jpeg";
  return {
    data: Buffer.from(arrayBuffer).toString("base64"),
    mimeType,
  };
}

