import { put, del } from "@vercel/blob";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

// Hard safety guard for Cloudflare R2 10GB/month Free Tier:
// - Warn at 8.0 GB (80% of 10GB)
// - Hard block all new uploads at 9.0 GB (90% of 10GB) so user is NEVER charged!
export const R2_FREE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
export const R2_WARN_THRESHOLD_BYTES = 8 * 1024 * 1024 * 1024; // 8 GB
export const R2_HARD_BLOCK_BYTES = 9 * 1024 * 1024 * 1024; // 9 GB

export interface StorageUsageReport {
  provider: "r2" | "vercel_blob" | "local";
  usedBytes: number;
  objectCount: number;
  freeLimitBytes: number;
  warnThresholdBytes: number;
  hardBlockBytes: number;
  percentOfFreeLimit: number;
  status: "ok" | "warning" | "blocked";
}

export type MediaFolder =
  | "koc"
  | "products"
  | "tryon"
  | "angles"
  | "videos"
  | "final"
  | "poses";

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
let cachedUsageReport: { report: StorageUsageReport; expiresAt: number } | null = null;
const USAGE_CACHE_TTL_MS = 60_000; // 60 seconds

function invalidateUsageCache() {
  cachedUsageReport = null;
}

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

/**
 * Calculates live bucket usage on Cloudflare R2 (cached 60s to minimize Class A
 * ListObjectsV2 calls) so we can warn at 8GB and strictly block uploads at 9GB.
 */
export async function getStorageUsage(
  options?: { forceRefresh?: boolean }
): Promise<StorageUsageReport> {
  const cfg = getR2Config();
  if (!cfg) {
    return {
      provider: process.env.BLOB_READ_WRITE_TOKEN ? "vercel_blob" : "local",
      usedBytes: 0,
      objectCount: 0,
      freeLimitBytes: R2_FREE_LIMIT_BYTES,
      warnThresholdBytes: R2_WARN_THRESHOLD_BYTES,
      hardBlockBytes: R2_HARD_BLOCK_BYTES,
      percentOfFreeLimit: 0,
      status: "ok",
    };
  }

  if (
    !options?.forceRefresh &&
    cachedUsageReport &&
    Date.now() < cachedUsageReport.expiresAt
  ) {
    return cachedUsageReport.report;
  }

  const client = getR2Client(cfg);
  let usedBytes = 0;
  let objectCount = 0;
  let continuationToken: string | undefined;

  do {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: cfg.bucketName,
        ContinuationToken: continuationToken,
      })
    );
    for (const obj of res.Contents ?? []) {
      usedBytes += obj.Size ?? 0;
      objectCount += 1;
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  const percentOfFreeLimit = Math.min(
    100,
    Math.round((usedBytes / R2_FREE_LIMIT_BYTES) * 1000) / 10
  );
  const status: StorageUsageReport["status"] =
    usedBytes >= R2_HARD_BLOCK_BYTES
      ? "blocked"
      : usedBytes >= R2_WARN_THRESHOLD_BYTES
        ? "warning"
        : "ok";

  const report: StorageUsageReport = {
    provider: "r2",
    usedBytes,
    objectCount,
    freeLimitBytes: R2_FREE_LIMIT_BYTES,
    warnThresholdBytes: R2_WARN_THRESHOLD_BYTES,
    hardBlockBytes: R2_HARD_BLOCK_BYTES,
    percentOfFreeLimit,
    status,
  };

  cachedUsageReport = {
    report,
    expiresAt: Date.now() + USAGE_CACHE_TTL_MS,
  };

  return report;
}

export async function assertR2WithinFreeQuota(incomingBytes = 0): Promise<void> {
  if (!isR2Configured()) return;
  const usage = await getStorageUsage();
  const projected = usage.usedBytes + Math.max(0, incomingBytes);
  if (projected >= R2_HARD_BLOCK_BYTES) {
    const usedGb = (usage.usedBytes / (1024 * 1024 * 1024)).toFixed(2);
    throw new Error(
      `ĐÃ CHẶN UPLOAD ĐỂ BẢO VỆ GÓI FREE 10GB: Dung lượng Cloudflare R2 hiện tại là ${usedGb} GB / 9.00 GB trần an toàn (giới hạn free 10 GB). Hãy xóa bớt video/sản phẩm cũ trước khi upload hoặc tạo thêm media mới!`
    );
  }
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
 * Strictly enforces the 9.0 GB hard cap before signing!
 */
export async function createR2PresignedUpload(params: {
  filename: string;
  folder: MediaFolder;
  contentType: string;
  fileSize?: number;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string } | null> {
  const cfg = getR2Config();
  if (!cfg) return null;

  await assertR2WithinFreeQuota(params.fileSize ?? 0);

  const client = getR2Client(cfg);
  const key = buildObjectKey(params.folder, params.filename, params.contentType);

  const command = new PutObjectCommand({
    Bucket: cfg.bucketName,
    Key: key,
    ContentType: params.contentType || "application/octet-stream",
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 900 });
  const publicUrl = `${cfg.publicUrl}/${key}`;
  invalidateUsageCache();

  return { uploadUrl, publicUrl, key };
}

function sanitizeHeaderFilename(raw: string): string {
  const ascii = (raw || "video-9x16.mp4")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return ascii || "video-9x16.mp4";
}

/**
 * Generates a Cloudflare R2 Presigned GET URL with `Content-Disposition: attachment`
 * so iOS Safari downloads the MP4 file instead of opening the inline video player,
 * while streaming directly from Cloudflare R2 edge (0 Vercel bandwidth / size limit).
 */
export async function createR2PresignedDownload(
  publicUrl: string,
  filename: string
): Promise<string | null> {
  const cfg = getR2Config();
  if (!cfg || !publicUrl.startsWith(`${cfg.publicUrl}/`)) {
    return null;
  }

  const key = decodeURIComponent(publicUrl.slice(cfg.publicUrl.length + 1).split("?")[0]);
  if (!key) return null;

  const safeName = sanitizeHeaderFilename(filename);
  const contentType = safeName.toLowerCase().endsWith(".mp4")
    ? "video/mp4"
    : safeName.toLowerCase().endsWith(".mp3")
      ? "audio/mpeg"
      : "application/octet-stream";

  const client = getR2Client(cfg);
  const command = new GetObjectCommand({
    Bucket: cfg.bucketName,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${safeName}"`,
    ResponseContentType: contentType,
  });

  return getSignedUrl(client, command, { expiresIn: 600 });
}

/**
 * Priority: 1. Cloudflare R2 (with 9GB Hard Cap) -> 2. Vercel Blob -> 3. Local /public/uploads
 */
export async function uploadMediaBuffer(params: {
  buffer: Buffer;
  filename: string;
  folder: MediaFolder;
  contentType: string;
}): Promise<string> {
  const key = buildObjectKey(params.folder, params.filename, params.contentType);

  // 1. Cloudflare R2 (Preferred: 10GB free, 0 egress, strictly capped at 9GB)
  const r2Cfg = getR2Config();
  if (r2Cfg) {
    await assertR2WithinFreeQuota(params.buffer.byteLength);
    const client = getR2Client(r2Cfg);
    await client.send(
      new PutObjectCommand({
        Bucket: r2Cfg.bucketName,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType || "application/octet-stream",
      })
    );
    invalidateUsageCache();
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
      invalidateUsageCache();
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
  url: string, signal?: AbortSignal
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

  const res = await fetch(url, { signal });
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
