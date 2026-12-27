"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  ClipboardPaste,
  Dices,
  FolderHeart,
  Loader2,
  PersonStanding,
  Save,
  Search,
  Upload,
  X,
  AlertTriangle,
} from "lucide-react";
import { cn, uploadFileToServer } from "@/lib/utils";
import {
  POSE_ASSET_TYPES,
  POSE_CAMERA_ANGLES,
  POSE_CATEGORIES,
  getPhotoPosePresetById,
  pickShuffledPhotoPose,
} from "@/lib/pose-controls";
import type { KocPoseItem } from "@/db/schema";
import type {
  PoseAssetType,
  PoseCameraAngle,
  PoseCategory,
  ScenePoseControl,
} from "@/types/agent";

export interface PoseControlBarProps {
  value: ScenePoseControl;
  onChange: (next: ScenePoseControl) => void;
  outfitText?: string | null;
  isOutdoor?: boolean;
  isLipSync?: boolean;
  isDance?: boolean;
  compact?: boolean;
  label?: string;
}

export function PoseControlBar({
  value,
  onChange,
  outfitText,
  isOutdoor,
  isLipSync,
  isDance,
  compact,
  label,
}: PoseControlBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [libraryItems, setLibraryItems] = useState<KocPoseItem[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingToLib, setSavingToLib] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Picker filters
  const [filterCat, setFilterCat] = useState<PoseCategory | "all">("all");
  const [filterType, setFilterType] = useState<PoseAssetType | "all">("all");
  const [searchQ, setSearchQ] = useState("");

  const fileRef = useRef<HTMLInputElement | null>(null);
  const activePreset = getPhotoPosePresetById(value.photoPosePresetId);
  const activeAngle: PoseCameraAngle = value.cameraAngle || "default";
  const activeAssetType: PoseAssetType = value.poseRefAssetType || "mannequin";

  const openPicker = async () => {
    setPickerOpen(true);
    setLoadingLibrary(true);
    try {
      const res = await fetch("/api/poses", { cache: "no-store" });
      const data = (await res.json()) as { items?: KocPoseItem[] };
      setLibraryItems(data.items ?? []);
    } catch {
      setLibraryItems([]);
    } finally {
      setLoadingLibrary(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    setSavedNotice(false);
    try {
      const url = await uploadFileToServer(file, "poses");
      onChange({
        ...value,
        poseRefImageUrl: url,
        poseRefId: null,
        poseRefAssetType: value.poseRefAssetType || "mannequin",
      });
    } catch {
      // Ignore silent failure
    } finally {
      setUploading(false);
    }
  };

  const handlePasteZone = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of Array.from(items)) {
      if (it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) {
          e.preventDefault();
          void handleUploadFile(f);
          return;
        }
      }
    }
  };

  const handleSaveAdHocToLibrary = async () => {
    if (!value.poseRefImageUrl || value.poseRefId) return;
    setSavingToLib(true);
    try {
      const res = await fetch("/api/poses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: value.poseRefImageUrl,
          assetType: activeAssetType,
          cameraAngle:
            activeAngle !== "default" ? activeAngle : "front",
          category: "standing",
        }),
      });
      const data = (await res.json()) as { item?: KocPoseItem };
      if (res.ok && data.item) {
        onChange({
          ...value,
          poseRefId: data.item.id,
        });
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2500);
      }
    } finally {
      setSavingToLib(false);
    }
  };

  const handleShuffle = (mode: "similar" | "all") => {
    const picked = pickShuffledPhotoPose({
      currentPresetId: value.photoPosePresetId,
      mode,
      outfitText,
      isOutdoor,
    });
    onChange({
      ...value,
      // When user explicitly shuffles text pose, clear Pose Ref so text pose takes effect
      poseRefImageUrl: null,
      poseRefId: null,
      photoPosePresetId: picked.id,
    });
  };

  const filteredLibrary = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return libraryItems.filter((it) => {
      if (filterCat !== "all" && it.category !== filterCat) return false;
      if (filterType !== "all" && it.assetType !== filterType) return false;
      if (q && !it.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [libraryItems, filterCat, filterType, searchQ]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen]);

  return (
    <div
      onPaste={handlePasteZone}
      className={cn(
        "rounded-xl border border-violet-200/80 bg-violet-50/40 p-2.5 text-xs space-y-2",
        compact && "p-2"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-violet-900">
          <PersonStanding className="h-3.5 w-3.5 text-violet-600" />
          <span>{label || "Dáng Pose & Góc máy (0 token)"}</span>
        </div>

        {(isLipSync || isDance) && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
            <AlertTriangle className="h-3 w-3" />
            {isLipSync
              ? "Cảnh nói Lip-Sync (ưu tiên cận ngực)"
              : "Chế độ TikTok Dance (ưu tiên 2 tay trống)"}
          </span>
        )}
      </div>

      {/* Row 1: Pose Ref Picker / Paste + Shuffle */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUploadFile(f);
            e.target.value = "";
          }}
        />

        {value.poseRefImageUrl ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-300 bg-white p-1.5 pr-2">
            <img
              src={value.poseRefImageUrl}
              alt="Pose Ref"
              className="h-10 w-8 rounded object-contain bg-slate-50 border border-slate-200"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-1">
                {POSE_ASSET_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      onChange({ ...value, poseRefAssetType: t.id })
                    }
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold transition",
                      activeAssetType === t.id
                        ? "bg-violet-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {t.shortVi}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void openPicker()}
                  className="text-[10px] font-medium text-violet-700 hover:underline"
                >
                  Đổi ảnh
                </button>
                {!value.poseRefId && (
                  <button
                    type="button"
                    disabled={savingToLib}
                    onClick={() => void handleSaveAdHocToLibrary()}
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                  >
                    <Save className="h-2.5 w-2.5" />
                    {savingToLib ? "Đang lưu..." : "Lưu vào Kho"}
                  </button>
                )}
                {savedNotice && (
                  <span className="text-[10px] font-medium text-emerald-600">
                    ✓ Đã lưu Kho
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      poseRefImageUrl: null,
                      poseRefId: null,
                    })
                  }
                  className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-600 hover:underline"
                >
                  <X className="h-2.5 w-2.5" />
                  Bỏ Pose Ref
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void openPicker()}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100/70"
            >
              <FolderHeart className="h-3 w-3" />
              Chọn Kho Dáng
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              title="Hoặc click vào khung này rồi nhấn Ctrl+V để dán ảnh Pose Ref"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Upload className="h-3 w-3" />
              )}
              Tải / Ctrl+V Pose
            </button>
          </div>
        )}

        {/* 0-Token Shuffle Buttons */}
        <div className="flex flex-wrap items-center gap-1 border-l border-violet-200 pl-2">
          <button
            type="button"
            onClick={() => handleShuffle("similar")}
            title="Đổi 0-token sang dáng khác cùng gu & hợp đúng đồ/túi hiện tại"
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
          >
            <Dices className="h-3 w-3" />
            Đổi dáng (Cùng gu)
          </button>
          <button
            type="button"
            onClick={() => handleShuffle("all")}
            title="Đổi ngẫu nhiên 0-token từ 28 dáng editorial"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
          >
            Ngẫu nhiên
          </button>
        </div>
      </div>

      {/* Active Shuffled Text Pose Badge */}
      {!value.poseRefImageUrl && activePreset && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[11px] text-indigo-900">
          <span className="truncate">
            <strong>Dáng đang chọn:</strong> {activePreset.labelVi}
          </span>
          <button
            type="button"
            onClick={() =>
              onChange({ ...value, photoPosePresetId: null })
            }
            className="shrink-0 text-[10px] font-semibold text-indigo-600 hover:underline"
          >
            Về mặc định
          </button>
        </div>
      )}

      {/* Row 2: 5 Independent Camera Angle Pills */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600">
          <Camera className="h-3 w-3 text-slate-500" />
          Góc máy:
        </span>
        {POSE_CAMERA_ANGLES.map((ang) => (
          <button
            key={ang.id}
            type="button"
            onClick={() =>
              onChange({
                ...value,
                cameraAngle: ang.id === "default" ? null : ang.id,
              })
            }
            className={cn(
              "rounded-md border px-2 py-0.5 text-[10px] font-semibold transition",
              activeAngle === ang.id
                ? "border-violet-600 bg-violet-600 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            )}
          >
            {ang.shortVi}
          </button>
        ))}
      </div>

      {/* Pose Library Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <PersonStanding className="h-4 w-4 text-violet-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Chọn Pose Ref từ Kho Dáng ({libraryItems.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-5 py-2.5">
              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Tìm tên dáng..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2 pl-8 text-xs"
                />
              </div>
              <select
                value={filterCat}
                onChange={(e) =>
                  setFilterCat(e.target.value as PoseCategory | "all")
                }
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
              >
                <option value="all">Mọi nhóm dáng</option>
                {POSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.labelVi}
                  </option>
                ))}
              </select>
              <select
                value={filterType}
                onChange={(e) =>
                  setFilterType(e.target.value as PoseAssetType | "all")
                }
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
              >
                <option value="all">Mọi loại ảnh</option>
                {POSE_ASSET_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.labelVi}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loadingLibrary ? (
                <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-600" />
                  Đang tải Kho Dáng...
                </div>
              ) : filteredLibrary.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  <ClipboardPaste className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                  Chưa có dáng nào trong Kho. Bạn có thể vào menu{" "}
                  <strong>Kho Dáng Pose (/poses)</strong> để thêm hoặc bấm{" "}
                  <strong>Tải / Ctrl+V Pose</strong> ngay trên thẻ Look!
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {filteredLibrary.map((pose) => {
                    const isSelected = value.poseRefId === pose.id;
                    return (
                      <button
                        key={pose.id}
                        type="button"
                        onClick={() => {
                          onChange({
                            ...value,
                            poseRefImageUrl: pose.imageUrl,
                            poseRefId: pose.id,
                            poseRefAssetType: pose.assetType,
                            // Keep user's explicit camera angle if already set, else inherit pose's angle
                            cameraAngle:
                              value.cameraAngle || pose.cameraAngle || null,
                          });
                          setPickerOpen(false);
                        }}
                        className={cn(
                          "overflow-hidden rounded-xl border text-left transition hover:border-violet-400 hover:shadow",
                          isSelected
                            ? "border-violet-600 ring-2 ring-violet-300"
                            : "border-slate-200"
                        )}
                      >
                        <div className="aspect-[3/4] bg-white">
                          <img
                            src={pose.imageUrl}
                            alt={pose.name}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="p-2">
                          <div className="truncate text-[11px] font-semibold text-slate-800">
                            {pose.name}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {
                              POSE_ASSET_TYPES.find(
                                (t) => t.id === pose.assetType
                              )?.shortVi
                            }{" "}
                            ·{" "}
                            {
                              POSE_CAMERA_ANGLES.find(
                                (a) => a.id === pose.cameraAngle
                              )?.shortVi
                            }
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
