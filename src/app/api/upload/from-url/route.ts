import { NextResponse } from "next/server";
import { uploadMediaBuffer, type MediaFolder } from "@/lib/storage";

export const maxDuration = 60;

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function isSafePublicUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      imageUrl?: string;
      imageUrls?: string[];
      folder?: MediaFolder;
    };

    const rawList = [
      ...(body.imageUrl ? [body.imageUrl] : []),
      ...(Array.isArray(body.imageUrls) ? body.imageUrls : []),
    ]
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    if (rawList.length === 0) {
      return NextResponse.json(
        { error: "Thiếu link ảnh cần tải lên." },
        { status: 400 }
      );
    }

    const folder: MediaFolder = body.folder || "products";
    const uploadedUrls: string[] = [];
    const failed: string[] = [];

    for (let i = 0; i < rawList.length; i++) {
      const targetUrl = rawList[i];
      if (!isSafePublicUrl(targetUrl)) {
        failed.push(`${targetUrl} (URL không hợp lệ)`);
        continue;
      }
      try {
        const res = await fetch(targetUrl, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(8_000),
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            Accept: "image/avif,image/webp,image/png,image/jpeg,*/*",
          },
        });
        if (!res.ok) {
          failed.push(`Ảnh #${i + 1}: HTTP ${res.status}`);
          continue;
        }
        const mime = (res.headers.get("content-type") || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (!ALLOWED_IMAGE_MIMES.has(mime)) {
          failed.push(`Ảnh #${i + 1}: không phải định dạng ảnh (${mime || "unknown"})`);
          continue;
        }
        const arr = await res.arrayBuffer();
        if (arr.byteLength === 0 || arr.byteLength > MAX_IMAGE_BYTES) {
          failed.push(`Ảnh #${i + 1}: dung lượng không hợp lệ`);
          continue;
        }
        const ext = mime.split("/")[1] || "jpg";
        const savedUrl = await uploadMediaBuffer({
          buffer: Buffer.from(arr),
          filename: `url-import-${Date.now()}-${i + 1}.${ext}`,
          folder,
          contentType: mime,
        });
        uploadedUrls.push(savedUrl);
      } catch (err) {
        failed.push(
          `Ảnh #${i + 1}: ${err instanceof Error ? err.message : "tải thất bại"}`
        );
      }
    }

    if (uploadedUrls.length === 0) {
      return NextResponse.json(
        {
          error:
            failed[0] ||
            "Không thể tải ảnh từ link này (có thể server ảnh chặn tải trực tiếp). Hãy copy ảnh và bấm Ctrl+V vào form.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ urls: uploadedUrls, failed });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Kéo ảnh từ URL thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

