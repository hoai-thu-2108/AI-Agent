import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createR2PresignedDownload } from "@/lib/storage";

export const runtime = "nodejs";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

function sanitizeFilename(raw: string): string {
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

export async function GET(req: NextRequest) {
  try {
    const rawUrl = req.nextUrl.searchParams.get("url")?.trim() || "";
    const rawFilename = req.nextUrl.searchParams.get("filename")?.trim() || "video-9x16.mp4";

    if (!rawUrl) {
      return NextResponse.json({ error: "Thiếu tham số url." }, { status: 400 });
    }

    const safeName = sanitizeFilename(rawFilename);

    // 1. Cloudflare R2: redirect to a short-lived Presigned GET URL with
    //    ResponseContentDisposition=attachment so iOS Safari forces download
    //    directly from R2 edge (no Vercel serverless response size limit).
    const r2SignedUrl = await createR2PresignedDownload(rawUrl, safeName);
    if (r2SignedUrl) {
      return NextResponse.redirect(r2SignedUrl, { status: 302 });
    }

    // 2. Vercel Blob fallback (strict origin guard)
    if (rawUrl.startsWith("https://") && rawUrl.includes(".blob.vercel-storage.com/")) {
      const upstream = await fetch(rawUrl);
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json({ error: "Không thể tải file từ lưu trữ." }, { status: 502 });
      }
      return new NextResponse(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": upstream.headers.get("content-type") || "video/mp4",
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // 3. Local /uploads/... fallback (strict path-traversal guard)
    if (rawUrl.startsWith("/uploads/")) {
      const rel = rawUrl.replace(/^\/uploads\//, "");
      const resolved = path.resolve(LOCAL_UPLOAD_DIR, rel);
      if (!resolved.startsWith(LOCAL_UPLOAD_DIR)) {
        return NextResponse.json({ error: "Đường dẫn không hợp lệ." }, { status: 403 });
      }
      const buffer = await readFile(resolved);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": safeName.endsWith(".mp4") ? "video/mp4" : "application/octet-stream",
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      { error: "Nguồn URL không được phép tải qua proxy." },
      { status: 403 }
    );
  } catch (error) {
    console.error("Media download proxy error:", error);
    return NextResponse.json(
      { error: "Không thể tạo liên kết tải về." },
      { status: 500 }
    );
  }
}

