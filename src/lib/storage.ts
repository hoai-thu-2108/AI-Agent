import { put, del } from "@vercel/blob";
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

export type MediaFolder =
  | "koc"
  | "products"
  | "tryon"
  | "angles"
  | "videos"
  | "final";

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");

  if (
    !accountId ||
    !accessKeyId ||
    !secretAccessKey ||
    !bucketName ||
    !publicUrl
  ) {
    return null;
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

let cachedR2Client: S3Client | null = null;

function getR2Client(cfg: R2Config): S3Client {
  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }
  return cachedR2Client;
}

function sanitizeExt(filename: string, contentType?: string): string {
  const extFromName = path.extname(filename).toLowerCase();
  if (extFromName && extFromName.length <= 6) return extFromName;
  if (contentType?.includes("png")) return ".png";
  if (contentType?.includes("webp")) return ".webp";
  if (contentType?.includes("mp4")) return ".mp4";
  if (contentType?.includes("mpeg")) return ".mp3";
  return ".jpg";
}

function buildObjectKey(
  folder: MediaFolder,
  filename: string,
  contentType?: string
): string {
  const ext = sanitizeExt(filename, contentType);
  return `${folder}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;
}

/**
 * Generates a Cloudflare R2 Presigned PUT URL so the browser can upload
 * large videos/images directly to R2 without hitting Vercel's 4.5MB limit.
 */
export async function createR2PresignedUpload(params: {
  filename: string;
  folder: MediaFolder;
  contentType: string;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string } | null> {
  const cfg = getR2Config();
  if (!cfg) return null;

  const client = getR2Client(cfg);
  const key = buildObjectKey(params.folder, params.filename, params.contentType);

  const command = new PutObjectCommand({
    Bucket: cfg.bucketName,
    Key: key,
    ContentType: params.contentType || "application/octet-stream",
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 900 });
  const publicUrl = `${cfg.publicUrl}/${key}`;

  return { uploadUrl, publicUrl, key };
}

/**
 * Priority: 1. Cloudflare R2 -> 2. Vercel Blob -> 3. Local /public/uploads
 */
export async function uploadMediaBuffer(params: {
  buffer: Buffer;
  filename: string;
  folder: MediaFolder;
  contentType: string;
}): Promise<string> {
  const key = buildObjectKey(params.folder, params.filename, params.contentType);

  // 1. Cloudflare R2 (Preferred: 10GB free, 0 egress, zero impact on Vercel account)
  const r2Cfg = getR2Config();
  if (r2Cfg) {
    const client = getR2Client(r2Cfg);
    await client.send(
      new PutObjectCommand({
        Bucket: r2Cfg.bucketName,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType || "application/octet-stream",
      })
    );
    return `${r2Cfg.publicUrl}/${key}`;
  }

  // 2. Vercel Blob fallback
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(key, params.buffer, {
      access: "public",
      contentType: params.contentType,
      addRandomSuffix: false,
    });
    return blob.url;
  }

  // 3. Local dev fallback
  const localPath = path.join(LOCAL_UPLOAD_DIR, key);
  await mkdir(path.dirname(localPath), { recursive: true });
  await writeFile(localPath, params.buffer);
  return `/uploads/${key}`;
}

export async function deleteMediaUrl(url: string): Promise<void> {
  if (!url) return;

  // 1. Cloudflare R2
  const r2Cfg = getR2Config();
  if (r2Cfg && url.startsWith(`${r2Cfg.publicUrl}/`)) {
    const key = url.slice(r2Cfg.publicUrl.length + 1);
    if (key) {
      const client = getR2Client(r2Cfg);
      await client.send(
        new DeleteObjectCommand({
          Bucket: r2Cfg.bucketName,
          Key: key,
        })
      );
    }
    return;
  }

  // 2. Vercel Blob
  if (url.startsWith("https://") && url.includes("blob.vercel-storage.com")) {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      await del(url);
    }
    return;
  }

  // 3. Local fallback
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
