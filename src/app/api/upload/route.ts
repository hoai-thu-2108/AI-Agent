import { NextResponse } from "next/server";
import { deleteMediaUrl, uploadMediaBuffer } from "@/lib/storage";

export const maxDuration = 60;

const ALLOWED_FOLDERS = new Set([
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
    const formData = await request.formData();
    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") || "products");
    const folder = ALLOWED_FOLDERS.has(folderRaw)
      ? (folderRaw as "koc" | "products" | "tryon" | "angles" | "videos" | "final" | "poses")
      : "products";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Không tìm thấy file upload." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const url = await uploadMediaBuffer({
      buffer: Buffer.from(arrayBuffer),
      filename: file.name || "upload.bin",
      folder,
      contentType: file.type || "application/octet-stream",
    });

    return NextResponse.json({ url });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Upload file thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json()) as { url?: string };
    if (!body.url) {
      return NextResponse.json({ error: "Thiếu URL file cần xóa." }, { status: 400 });
    }
    await deleteMediaUrl(body.url);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Xóa file thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

