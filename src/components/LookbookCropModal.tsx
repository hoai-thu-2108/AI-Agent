"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Crop, Loader2, Upload, X } from "lucide-react";
import {
  clampCropBox,
  cropImageUrlOnClient,
  isValidCropBox,
} from "@/lib/wardrobe-crop";
import { uploadFileToServer } from "@/lib/utils";
import type { StylingAccessoryItem, WardrobeCropBox } from "@/types/agent";

interface LookbookCropModalProps {
  item: StylingAccessoryItem;
  onClose: () => void;
  onSaveApproved: (updated: StylingAccessoryItem) => Promise<void> | void;
}

export function LookbookCropModal({
  item,
  onClose,
  onSaveApproved,
}: LookbookCropModalProps) {
  const sourceUrl = item.sourceImageUrl || item.imageUrl || "";
  const [box, setBox] = useState<WardrobeCropBox>(() =>
    isValidCropBox(item.cropBox)
      ? clampCropBox(item.cropBox)
      : { x: 50, y: 50, w: 420, h: 450 }
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [renderingPreview, setRenderingPreview] = useState(false);
  const [uploadingSingle, setUploadingSingle] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imgContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!sourceUrl) return;
    const timer = setTimeout(async () => {
      setRenderingPreview(true);
      setError(null);
      try {
        const res = await cropImageUrlOnClient({
          imageUrl: sourceUrl,
          cropBox: box,
          maxDimension: 720,
        });
        if (!cancelled) setPreviewDataUrl(res.dataUrl);
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "Không thể tạo ảnh preview vùng cắt."
          );
        }
      } finally {
        if (!cancelled) setRenderingPreview(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceUrl, box]);

  function getNormalizedPoint(e: React.MouseEvent<HTMLDivElement>) {
    const rect = imgContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const nx = Math.max(0, Math.min(1000, ((e.clientX - rect.left) / rect.width) * 1000));
    const ny = Math.max(0, Math.min(1000, ((e.clientY - rect.top) / rect.height) * 1000));
    return { x: Math.round(nx), y: Math.round(ny) };
  }

  function handleMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    dragStartRef.current = pt;
  }

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    const start = dragStartRef.current;
    const left = Math.min(start.x, pt.x);
    const top = Math.min(start.y, pt.y);
    const width = Math.max(60, Math.abs(pt.x - start.x));
    const height = Math.max(60, Math.abs(pt.y - start.y));
    setBox(clampCropBox({ x: left, y: top, w: width, h: height }));
  }

  function handleMouseUp() {
    dragStartRef.current = null;
  }

  async function handleReplaceWithSingleImage(file: File) {
    setUploadingSingle(true);
    setError(null);
    try {
      const uploadedUrl = await uploadFileToServer(file, "products");
      await onSaveApproved({
        ...item,
        imageUrl: uploadedUrl,
        sourceImageUrl: uploadedUrl,
        isCollage: false,
        cropBox: { x: 0, y: 0, w: 1000, h: 1000 },
        cropApproved: true,
      });
      onClose();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Upload ảnh riêng cho set thất bại."
      );
    } finally {
      setUploadingSingle(false);
    }
  }

  async function handleApproveCrop() {
    setSaving(true);
    setError(null);
    try {
      await onSaveApproved({
        ...item,
        sourceImageUrl: sourceUrl,
        isCollage: true,
        cropBox: clampCropBox(box),
        cropApproved: true,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu vùng cắt thất bại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <Crop className="h-4 w-4 text-fuchsia-600" />
              <span>Chỉnh &amp; Duyệt vùng cắt (cropBox 0–1000) · {item.name}</span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Kéo chuột trực tiếp trên ảnh collage bên trái để khoanh đúng bộ đồ này, kiểm tra ảnh crop thực tế bên phải rồi bấm <strong>Duyệt vùng cắt</strong> (hoặc thay bằng ảnh riêng nếu bị chồng người/mất món).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Left: Full collage with draggable crop overlay */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-zinc-700">
              Ảnh collage gốc (kéo chuột để chọn khung mới)
            </div>
            <div
              ref={imgContainerRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className="relative cursor-crosshair select-none overflow-hidden rounded-xl border border-zinc-300 bg-zinc-100"
            >
              {sourceUrl ? (
                <img
                  src={sourceUrl}
                  alt={item.name}
                  draggable={false}
                  className="block w-full object-contain"
                />
              ) : (
                <div className="py-20 text-center text-xs text-zinc-400">
                  Không có ảnh nguồn
                </div>
              )}
              <div
                style={{
                  left: `${box.x / 10}%`,
                  top: `${box.y / 10}%`,
                  width: `${box.w / 10}%`,
                  height: `${box.h / 10}%`,
                }}
                className="pointer-events-none absolute border-2 border-fuchsia-500 bg-fuchsia-500/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]"
              />
            </div>

            <div className="grid grid-cols-4 gap-2 text-[11px]">
              {(["x", "y", "w", "h"] as const).map((field) => (
                <label key={field} className="space-y-0.5">
                  <span className="font-semibold uppercase text-zinc-500">
                    {field} (0–1000)
                  </span>
                  <input
                    type="number"
                    min={field === "w" || field === "h" ? 50 : 0}
                    max={1000}
                    value={box[field]}
                    onChange={(e) =>
                      setBox((prev) =>
                        clampCropBox({
                          ...prev,
                          [field]: Number(e.target.value) || 0,
                        })
                      )
                    }
                    className="w-full rounded-lg border border-zinc-300 px-2 py-1 text-xs"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Right: Actual cropped result preview */}
          <div className="flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
                <span>Ảnh crop thực tế gửi Flow / QA / Angle</span>
                {renderingPreview && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-fuchsia-600" />
                )}
              </div>
              <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border border-fuchsia-200 bg-zinc-50">
                {previewDataUrl ? (
                  <img
                    src={previewDataUrl}
                    alt="Cropped preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-zinc-400">Đang cắt ảnh...</span>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50">
                {uploadingSingle ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Hoặc thay bằng 1 ảnh riêng lẻ cho set này</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingSingle}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleReplaceWithSingleImage(f);
                  }}
                />
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={saving || !previewDataUrl}
                  onClick={handleApproveCrop}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-fuchsia-600 px-3 py-2 text-xs font-bold text-white hover:bg-fuchsia-700 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Duyệt vùng cắt này</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
