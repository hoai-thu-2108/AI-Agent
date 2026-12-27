import { NextResponse } from "next/server";
import { createR2PresignedUpload, type MediaFolder } from "@/lib/storage";

const ALLOWED_FOLDERS = new Set<MediaFolder>([
  "koc",
  "products",
  "tryon",
  "angles",
  "videos",
  "final",
  "poses",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      filename?: string;
      folder?: string;
      contentType?: string;
      fileSize?: number;
    };

    const folder: MediaFolder = ALLOWED_FOLDERS.has(body.folder as MediaFolder)
      ? (body.folder as MediaFolder)
      : "products";

    const presigned = await createR2PresignedUpload({
      filename: body.filename || "upload.bin",
      folder,
      contentType: body.contentType || "application/octet-stream",
      fileSize: typeof body.fileSize === "number" ? body.fileSize : 0,
    });

    if (!presigned) {
      return NextResponse.json({ mode: "server_fallback" });
    }

    return NextResponse.json({
      mode: "r2_direct",
      uploadUrl: presigned.uploadUrl,
      publicUrl: presigned.publicUrl,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể tạo Presigned URL cho R2.";
    const isQuotaBlocked = message.includes("ĐÃ CHẶN UPLOAD");
    return NextResponse.json(
      { error: message, quotaBlocked: isQuotaBlocked },
      { status: isQuotaBlocked ? 403 : 500 }
    );
  }
}
