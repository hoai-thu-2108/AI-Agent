import type { StylingAccessoryItem, WardrobeCropBox } from "@/types/agent";

export interface CropReadyCheckResult {
  ready: boolean;
  isCollage: boolean;
  reasonVi?: string;
}

/** Validate normalized 0–1000 crop box bounds */
export function isValidCropBox(box?: WardrobeCropBox | null): box is WardrobeCropBox {
  if (!box) return false;
  const { x, y, w, h } = box;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h)
  ) {
    return false;
  }
  return x >= 0 && y >= 0 && w >= 40 && h >= 40 && x + w <= 1000 && y + h <= 1000;
}

/** Clamp a crop box safely into 0..1000 bounds with minimum 50x50 size */
export function clampCropBox(box: WardrobeCropBox): WardrobeCropBox {
  const x = Math.max(0, Math.min(950, Math.round(box.x)));
  const y = Math.max(0, Math.min(950, Math.round(box.y)));
  const w = Math.max(50, Math.min(1000 - x, Math.round(box.w)));
  const h = Math.max(50, Math.min(1000 - y, Math.round(box.h)));
  return { x, y, w, h };
}

/**
 * Detect whether a Look item originates from a shared multi-set collage image.
 * Checks explicit `isCollage`, shared `imageUrl` across items, or `[TOP-LEFT ...]` position markers.
 */
export function detectIsCollageItem(
  item: StylingAccessoryItem,
  allItems: StylingAccessoryItem[] = []
): boolean {
  if (item.isCollage === true) return true;
  if (item.isCollage === false) return false;

  const url = item.sourceImageUrl || item.imageUrl;
  if (url && allItems.length > 1) {
    const shareCount = allItems.filter(
      (other) => (other.sourceImageUrl || other.imageUrl) === url
    ).length;
    if (shareCount > 1) return true;
  }

  const lock = (item.englishVisualLock || "").trim();
  if (/^\[(?!SINGLE FULL OUTFIT\])[^\]]+OUTFIT\]/i.test(lock)) {
    return true;
  }
  return false;
}

/**
 * Fail-closed contract agreed with Codex:
 * - Single-set photos (`isCollage === false`) are automatically ready with full-frame box.
 * - Multi-set collage items MUST have a valid `cropBox` AND `cropApproved === true`
 *   before being sent to Flow, Try-on, Angle, or QA. Never silently send raw full collage!
 */
export function checkWardrobeCropReady(
  item: StylingAccessoryItem,
  allItems: StylingAccessoryItem[] = []
): CropReadyCheckResult {
  const isCollage = detectIsCollageItem(item, allItems);
  if (!isCollage) {
    return { ready: true, isCollage: false };
  }
  if (!isValidCropBox(item.cropBox)) {
    return {
      ready: false,
      isCollage: true,
      reasonVi:
        "Set này trích từ ảnh ghép nhiều bộ nhưng chưa có khung cắt (cropBox). Hãy kéo chọn vùng hoặc thay ảnh riêng trước khi gửi Flow/QA.",
    };
  }
  if (item.cropApproved !== true) {
    return {
      ready: false,
      isCollage: true,
      reasonVi:
        "Khung cắt (cropBox) của set này chưa được duyệt. Hãy kiểm tra ảnh crop thực tế và bấm 'Duyệt vùng cắt' trước khi gửi Flow/QA.",
    };
  }
  return { ready: true, isCollage: true };
}

/**
 * Client-side EXIF-normalized image cropper using createImageBitmap(..., { imageOrientation: "from-image" }).
 * Produces a single deterministic cropped JPEG data URL used across Flow download, QA, and Angle upload.
 */
export async function cropImageUrlOnClient(params: {
  imageUrl: string;
  cropBox?: WardrobeCropBox | null;
  maxDimension?: number;
  quality?: number;
}): Promise<{ dataUrl: string; blob: Blob; width: number; height: number }> {
  const { imageUrl, cropBox, maxDimension = 1400, quality = 0.92 } = params;

  // Fetch via same-origin proxy fallback if CORS blocks direct R2 read
  let blob: Blob;
  try {
    const res = await fetch(imageUrl, { mode: "cors", cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    blob = await res.blob();
  } catch {
    const proxyRes = await fetch(
      `/api/media/download?url=${encodeURIComponent(imageUrl)}`,
      { cache: "no-store" }
    );
    if (!proxyRes.ok) {
      throw new Error("Không thể tải ảnh nguồn để cắt vùng set đồ.");
    }
    blob = await proxyRes.blob();
  }

  let source: ImageBitmap | HTMLImageElement;
  let naturalW = 0;
  let naturalH = 0;

  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(blob, {
        imageOrientation: "from-image",
      });
      source = bmp;
      naturalW = bmp.width;
      naturalH = bmp.height;
    } catch {
      const bmp = await createImageBitmap(blob);
      source = bmp;
      naturalW = bmp.width;
      naturalH = bmp.height;
    }
  } else {
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objUrl;
      });
      source = img;
      naturalW = img.naturalWidth;
      naturalH = img.naturalHeight;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  const box = isValidCropBox(cropBox)
    ? clampCropBox(cropBox)
    : { x: 0, y: 0, w: 1000, h: 1000 };

  const sx = Math.round((box.x / 1000) * naturalW);
  const sy = Math.round((box.y / 1000) * naturalH);
  const sw = Math.max(1, Math.round((box.w / 1000) * naturalW));
  const sh = Math.max(1, Math.round((box.h / 1000) * naturalH));

  const scale = Math.min(1, maxDimension / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ Canvas 2D để cắt ảnh.");
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);

  if ("close" in source && typeof source.close === "function") {
    source.close();
  }

  const outBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Xuất ảnh crop thất bại."))),
      "image/jpeg",
      quality
    );
  });

  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return { dataUrl, blob: outBlob, width: outW, height: outH };
}

