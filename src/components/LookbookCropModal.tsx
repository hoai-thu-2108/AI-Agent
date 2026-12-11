"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Crop, Loader2, Move, Upload, X } from "lucide-react";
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

type DragMode = "draw" | "move" | "nw" | "ne" | "sw" | "se";

type CropField = "x" | "y" | "w" | "h";

function toDraftInputs(box: WardrobeCropBox): Record<CropField, string> {
  return {
    x: String(box.x),
    y: String(box.y),
    w: String(box.w),
    h: String(box.h),
  };
}

function boxSignature(b: WardrobeCropBox): string {
  return `${b.x},${b.y},${b.w},${b.h}`;
}

export function LookbookCropModal({
  item,
  onClose,
  onSaveApproved,
}: LookbookCropModalProps) {
  const sourceUrl = item.sourceImageUrl || item.imageUrl || "";
  const initialBox = isValidCropBox(item.cropBox)
    ? clampCropBox(item.cropBox)
    : { x: 50, y: 50, w: 420, h: 450 };

  const [box, setBox] = useState<WardrobeCropBox>(initialBox);
  const [draftInputs, setDraftInputs] = useState<Record<CropField, string>>(
    () => toDraftInputs(initialBox)
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [renderedBoxSig, setRenderedBoxSig] = useState<string | null>(null);
  const [renderingPreview, setRenderingPreview] = useState(false);
  const [uploadingSingle, setUploadingSingle] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const imgContainerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startPt: { x: number; y: number };
    startBox: WardrobeCropBox;
  } | null>(null);

  // Reset cleanly whenever switching to a different set or source image
  useEffect(() => {
    const nextBox = isValidCropBox(item.cropBox)
      ? clampCropBox(item.cropBox)
      : { x: 50, y: 50, w: 420, h: 450 };
    setBox(nextBox);
    setDraftInputs(toDraftInputs(nextBox));
    setPreviewDataUrl(null);
    setRenderedBoxSig(null);
    setError(null);
  }, [item.id, sourceUrl]);

  useEffect(() => {
    let cancelled = false;
    if (!sourceUrl) return;
    const targetSig = boxSignature(box);
    const timer = setTimeout(async () => {
      setRenderingPreview(true);
      setError(null);
      try {
        const res = await cropImageUrlOnClient({
          imageUrl: sourceUrl,
          cropBox: box,
          maxDimension: 720,
        });
        if (!cancelled) {
          setPreviewDataUrl(res.dataUrl);
          setRenderedBoxSig(targetSig);
        }
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "Không thể tạo ảnh preview vùng cắt."
          );
        }
      } finally {
        if (!cancelled) setRenderingPreview(false);
      }
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sourceUrl, box]);

  function updateBoxAndInputs(next: WardrobeCropBox) {
    const clamped = clampCropBox(next);
    setBox(clamped);
    setDraftInputs(toDraftInputs(clamped));
  }

  function getNormalizedPoint(clientX: number, clientY: number) {
    const rect = imgContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const nx = Math.max(
      0,
      Math.min(1000, ((clientX - rect.left) / rect.width) * 1000)
    );
    const ny = Math.max(
      0,
      Math.min(1000, ((clientY - rect.top) / rect.height) * 1000)
    );
    return { x: Math.round(nx), y: Math.round(ny) };
  }

  function startDrag(
    mode: DragMode,
    e: React.PointerEvent<HTMLElement>
  ) {
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    dragRef.current = {
      mode,
      startPt: pt,
      startBox: { ...box },
    };
    try {
      imgContainerRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  }

  function handleContainerPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    // Check if pointer is inside current box -> move; else draw a new box
    const inside =
      pt.x >= box.x &&
      pt.x <= box.x + box.w &&
      pt.y >= box.y &&
      pt.y <= box.y + box.h;
    startDrag(inside ? "move" : "draw", e);
  }

  function handleContainerPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    e.preventDefault();
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;

    const { mode, startPt, startBox } = drag;
    const dx = pt.x - startPt.x;
    const dy = pt.y - startPt.y;
    const minSize = 60;

    if (mode === "move") {
      const nextX = Math.max(0, Math.min(1000 - startBox.w, startBox.x + dx));
      const nextY = Math.max(0, Math.min(1000 - startBox.h, startBox.y + dy));
      updateBoxAndInputs({
        x: nextX,
        y: nextY,
        w: startBox.w,
        h: startBox.h,
      });
      return;
    }

    if (mode === "draw") {
      const left = Math.min(startPt.x, pt.x);
      const top = Math.min(startPt.y, pt.y);
      const width = Math.max(minSize, Math.abs(pt.x - startPt.x));
      const height = Math.max(minSize, Math.abs(pt.y - startPt.y));
      updateBoxAndInputs({ x: left, y: top, w: width, h: height });
      return;
    }

    // Corner resize handles: keep opposite corner anchored
    let left = startBox.x;
    let top = startBox.y;
    let right = startBox.x + startBox.w;
    let bottom = startBox.y + startBox.h;

    if (mode === "nw" || mode === "sw") {
      left = Math.max(0, Math.min(right - minSize, startBox.x + dx));
    }
    if (mode === "ne" || mode === "se") {
      right = Math.min(1000, Math.max(left + minSize, startBox.x + startBox.w + dx));
    }
    if (mode === "nw" || mode === "ne") {
      top = Math.max(0, Math.min(bottom - minSize, startBox.y + dy));
    }
    if (mode === "sw" || mode === "se") {
      bottom = Math.min(1000, Math.max(top + minSize, startBox.y + startBox.h + dy));
    }

    updateBoxAndInputs({
      x: left,
      y: top,
      w: right - left,
      h: bottom - top,
    });
  }

  function handleContainerPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      if (imgContainerRef.current?.hasPointerCapture(e.pointerId)) {
        imgContainerRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  }

  function handleNumericInputChange(field: CropField, raw: string) {
    // Allow clearing completely or typing digits freely without premature jumping to 50
    const cleaned = raw.replace(/[^\d]/g, "").slice(0, 4);
    if (cleaned === "") {
      setDraftInputs((prev) => ({ ...prev, [field]: "" }));
      return;
    }
    const num = Number(cleaned);
    if (!Number.isFinite(num)) {
      setDraftInputs((prev) => ({ ...prev, [field]: cleaned }));
      return;
    }
    const minVal = field === "w" || field === "h" ? 50 : 0;
    if (num >= minVal && num <= 1000) {
      const clamped = clampCropBox({ ...box, [field]: num });
      setBox(clamped);
      // Keep the actively edited field as typed, while syncing any other edge clamped by 1000-x / 1000-y
      setDraftInputs({
        ...toDraftInputs(clamped),
        [field]: cleaned,
      });
    } else {
      setDraftInputs((prev) => ({ ...prev, [field]: cleaned }));
    }
  }

  function commitNumericInputs() {
    const parsed: WardrobeCropBox = {
      x: draftInputs.x === "" ? box.x : Number(draftInputs.x),
      y: draftInputs.y === "" ? box.y : Number(draftInputs.y),
      w: draftInputs.w === "" ? box.w : Number(draftInputs.w),
      h: draftInputs.h === "" ? box.h : Number(draftInputs.h),
    };
    updateBoxAndInputs(parsed);
  }

  const draftMatchesBox =
    draftInputs.x === String(box.x) &&
    draftInputs.y === String(box.y) &&
    draftInputs.w === String(box.w) &&
    draftInputs.h === String(box.h);
  const previewMatchesBox =
    Boolean(previewDataUrl) &&
    !renderingPreview &&
    renderedBoxSig === boxSignature(box);
  const canApprove = !saving && draftMatchesBox && previewMatchesBox;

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
    if (!canApprove) {
      commitNumericInputs();
      return;
    }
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <Crop className="h-4 w-4 shrink-0 text-fuchsia-600" />
              <span className="truncate">
                Chỉnh &amp; Duyệt vùng cắt (cropBox) · {item.name}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Trên điện thoại &amp; máy tính: kéo <strong>4 nút tròn ở góc</strong> để co giãn khung, kéo <strong>bên trong khung</strong> để dịch chuyển, hoặc kéo ngoài khung để vẽ lại.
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

        {/* Prompt / Visual Lock Reference Banner so user never crops the wrong outfit */}
        <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2 text-[11px] text-violet-950">
          <div className="font-bold">
            Đối chiếu đúng bộ đồ với Prompt: <span className="text-fuchsia-700">{item.name}</span>
          </div>
          {item.englishVisualLock && (
            <p className="mt-0.5 line-clamp-2 text-[10px] text-violet-800/90">
              <strong>Visual Lock:</strong> {item.englishVisualLock}
            </p>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Left: Full collage with touch-friendly corner-handle crop overlay */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
              <span>Ảnh collage gốc (kéo góc hoặc di chuyển khung)</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-normal text-zinc-500">
                <Move className="h-3 w-3" />
                Hỗ trợ cảm ứng
              </span>
            </div>
            <div
              ref={imgContainerRef}
              onPointerDown={handleContainerPointerDown}
              onPointerMove={handleContainerPointerMove}
              onPointerUp={handleContainerPointerUp}
              onPointerCancel={handleContainerPointerUp}
              className="relative touch-none select-none overflow-hidden rounded-xl border border-zinc-300 bg-zinc-100 cursor-crosshair"
            >
              {sourceUrl ? (
                <img
                  key={sourceUrl}
                  src={sourceUrl}
                  alt={item.name}
                  draggable={false}
                  className="pointer-events-none block w-full object-contain"
                />
              ) : (
                <div className="py-20 text-center text-xs text-zinc-400">
                  Không có ảnh nguồn
                </div>
              )}

              {/* Active crop rectangle + 4 large mobile-friendly corner handles */}
              <div
                style={{
                  left: `${box.x / 10}%`,
                  top: `${box.y / 10}%`,
                  width: `${box.w / 10}%`,
                  height: `${box.h / 10}%`,
                }}
                onPointerDown={(e) => startDrag("move", e)}
                className="absolute cursor-move border-2 border-fuchsia-500 bg-fuchsia-500/12 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              >
                {/* NW Handle */}
                <button
                  type="button"
                  aria-label="Kéo góc trên trái"
                  onPointerDown={(e) => startDrag("nw", e)}
                  className="absolute -top-3 -left-3 flex h-7 w-7 touch-none items-center justify-center cursor-nwse-resize"
                >
                  <span className="h-4 w-4 rounded-full border-2 border-fuchsia-600 bg-white shadow" />
                </button>
                {/* NE Handle */}
                <button
                  type="button"
                  aria-label="Kéo góc trên phải"
                  onPointerDown={(e) => startDrag("ne", e)}
                  className="absolute -top-3 -right-3 flex h-7 w-7 touch-none items-center justify-center cursor-nesw-resize"
                >
                  <span className="h-4 w-4 rounded-full border-2 border-fuchsia-600 bg-white shadow" />
                </button>
                {/* SW Handle */}
                <button
                  type="button"
                  aria-label="Kéo góc dưới trái"
                  onPointerDown={(e) => startDrag("sw", e)}
                  className="absolute -bottom-3 -left-3 flex h-7 w-7 touch-none items-center justify-center cursor-nesw-resize"
                >
                  <span className="h-4 w-4 rounded-full border-2 border-fuchsia-600 bg-white shadow" />
                </button>
                {/* SE Handle */}
                <button
                  type="button"
                  aria-label="Kéo góc dưới phải"
                  onPointerDown={(e) => startDrag("se", e)}
                  className="absolute -bottom-3 -right-3 flex h-7 w-7 touch-none items-center justify-center cursor-nwse-resize"
                >
                  <span className="h-4 w-4 rounded-full border-2 border-fuchsia-600 bg-white shadow" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-[11px]">
              {(["x", "y", "w", "h"] as const).map((field) => (
                <label key={field} className="space-y-0.5">
                  <span className="font-semibold uppercase text-zinc-500">
                    {field} (0–1000)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={draftInputs[field]}
                    onChange={(e) =>
                      handleNumericInputChange(field, e.target.value)
                    }
                    onBlur={commitNumericInputs}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitNumericInputs();
                      }
                    }}
                    className="w-full rounded-lg border border-zinc-300 px-2 py-1.5 text-xs tabular-nums"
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

              {!draftMatchesBox && (
                <p className="text-[11px] font-medium text-amber-700">
                  Nhấn Enter hoặc chạm ra ngoài ô số để cập nhật lại ảnh preview khớp tọa độ trước khi bấm Duyệt.
                </p>
              )}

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
                  disabled={!canApprove}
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
