"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Upload,
  Trash2,
  Loader2,
  Search,
  ClipboardPaste,
  Check,
  X,
  Pencil,
  PersonStanding,
} from "lucide-react";
import { cn, uploadFileToServer } from "@/lib/utils";
import {
  POSE_ASSET_TYPES,
  POSE_CAMERA_ANGLES,
  POSE_CATEGORIES,
  POSE_OUTFIT_TAGS,
} from "@/lib/pose-controls";
import type { KocPoseItem } from "@/db/schema";
import type {
  PoseAssetType,
  PoseCameraAngle,
  PoseCategory,
  PoseOutfitTag,
} from "@/types/agent";

type NonDefaultAngle = Exclude<PoseCameraAngle, "default">;

const LIBRARY_ANGLES = POSE_CAMERA_ANGLES.filter(
  (a): a is (typeof POSE_CAMERA_ANGLES)[number] & { id: NonDefaultAngle } =>
    a.id !== "default"
);

export function PosesClient() {
  const [items, setItems] = useState<KocPoseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Quick-add / batch upload state
  const [draftImageUrl, setDraftImageUrl] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftCategory, setDraftCategory] = useState<PoseCategory>("standing");
  const [draftAngle, setDraftAngle] = useState<NonDefaultAngle>("front");
  const [draftAssetType, setDraftAssetType] =
    useState<PoseAssetType>("mannequin");
  const [draftTags, setDraftTags] = useState<PoseOutfitTag[]>([]);
  const [draftNoteEn, setDraftNoteEn] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoTagging, setAutoTagging] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);

  // Filters
  const [filterCategory, setFilterCategory] = useState<PoseCategory | "all">(
    "all"
  );
  const [filterAngle, setFilterAngle] = useState<NonDefaultAngle | "all">(
    "all"
  );
  const [filterAssetType, setFilterAssetType] = useState<
    PoseAssetType | "all"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Edit modal state
  const [editingItem, setEditingItem] = useState<KocPoseItem | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const batchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadPoses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/poses", { cache: "no-store" });
      const data = (await res.json()) as {
        items?: KocPoseItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Không thể tải Kho Dáng.");
      setItems(data.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải Kho Dáng.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPoses();
  }, [loadPoses]);

  const handleUploadSingle = useCallback(
    async (file: File) => {
      setUploading(true);
      setError(null);
      try {
        const url = await uploadFileToServer(file, "poses");
        setDraftImageUrl(url);
        showToast("Đã tải ảnh lên — chọn tag hoặc bấm Lưu dáng!");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload ảnh thất bại.");
      } finally {
        setUploading(false);
      }
    },
    [showToast]
  );

  // Global Ctrl+V clipboard paste for ultra-fast pose collection from ai-pose-gallery / Pinterest
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const ci of Array.from(clipItems)) {
        if (ci.type.startsWith("image/")) {
          const file = ci.getAsFile();
          if (file) {
            e.preventDefault();
            void handleUploadSingle(file);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleUploadSingle]);

  const handleBatchUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const imageFiles = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (imageFiles.length === 0) return;

    setUploading(true);
    setError(null);
    let savedCount = 0;
    try {
      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        setBatchProgress(
          `Đang nén & lưu ảnh ${i + 1}/${imageFiles.length}...`
        );
        const url = await uploadFileToServer(file, "poses");
        const cleanBase = file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]+/g, " ")
          .trim();
        const res = await fetch("/api/poses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: cleanBase || `Pose #${items.length + savedCount + 1}`,
            category: draftCategory,
            cameraAngle: draftAngle,
            assetType: draftAssetType,
            outfitTags: draftTags,
            imageUrl: url,
          }),
        });
        if (res.ok) {
          savedCount++;
        }
      }
      await loadPoses();
      showToast(`Đã thêm nhanh ${savedCount} dáng vào Kho Pose!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload hàng loạt thất bại.");
    } finally {
      setUploading(false);
      setBatchProgress(null);
      if (batchInputRef.current) batchInputRef.current.value = "";
    }
  };

  const handleAutoTag = async (
    targetUrl: string,
    mode: "draft" | "edit" = "draft"
  ) => {
    setAutoTagging(true);
    setError(null);
    try {
      const res = await fetch("/api/poses/auto-tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: targetUrl }),
      });
      const data = (await res.json()) as {
        name?: string;
        category?: PoseCategory;
        cameraAngle?: NonDefaultAngle;
        assetType?: PoseAssetType;
        outfitTags?: PoseOutfitTag[];
        noteEn?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "AI tự điền tag thất bại.");

      if (mode === "draft") {
        if (data.name) setDraftName(data.name);
        if (data.category) setDraftCategory(data.category);
        if (data.cameraAngle) setDraftAngle(data.cameraAngle);
        if (data.assetType) setDraftAssetType(data.assetType);
        if (Array.isArray(data.outfitTags)) setDraftTags(data.outfitTags);
        if (data.noteEn) setDraftNoteEn(data.noteEn);
      } else if (editingItem) {
        setEditingItem({
          ...editingItem,
          name: data.name || editingItem.name,
          category: data.category || editingItem.category,
          cameraAngle: data.cameraAngle || editingItem.cameraAngle,
          assetType: data.assetType || editingItem.assetType,
          outfitTags: Array.isArray(data.outfitTags)
            ? data.outfitTags
            : editingItem.outfitTags,
          noteEn: data.noteEn || editingItem.noteEn,
        });
      }
      showToast("AI đã tự điền tên & phân loại xong!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI tự điền tag thất bại.");
    } finally {
      setAutoTagging(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!draftImageUrl) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/poses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draftName.trim() || undefined,
          category: draftCategory,
          cameraAngle: draftAngle,
          assetType: draftAssetType,
          outfitTags: draftTags,
          noteEn: draftNoteEn.trim() || null,
          imageUrl: draftImageUrl,
        }),
      });
      const data = (await res.json()) as {
        item?: KocPoseItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || "Không thể lưu dáng pose.");
      }
      setItems((prev) => [data.item!, ...prev]);
      setDraftImageUrl(null);
      setDraftName("");
      setDraftNoteEn("");
      showToast("Đã lưu dáng vào Kho Pose!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu dáng thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Xóa dáng pose này khỏi Kho (đồng thời xóa ảnh R2)?")) {
      return;
    }
    try {
      const res = await fetch(`/api/poses?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        throw new Error(d.error || "Xóa thất bại.");
      }
      setItems((prev) => prev.filter((item) => item.id !== id));
      showToast("Đã xóa dáng pose.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xóa thất bại.");
    }
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    setEditSaving(true);
    try {
      const res = await fetch("/api/poses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingItem.id,
          name: editingItem.name,
          category: editingItem.category,
          cameraAngle: editingItem.cameraAngle,
          assetType: editingItem.assetType,
          outfitTags: editingItem.outfitTags,
          noteEn: editingItem.noteEn,
        }),
      });
      const data = (await res.json()) as {
        item?: KocPoseItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || "Cập nhật thất bại.");
      }
      setItems((prev) =>
        prev.map((it) => (it.id === data.item!.id ? data.item! : it))
      );
      setEditingItem(null);
      showToast("Đã cập nhật dáng pose!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cập nhật thất bại.");
    } finally {
      setEditSaving(false);
    }
  };

  const toggleDraftTag = (tag: PoseOutfitTag) => {
    setDraftTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterCategory !== "all" && item.category !== filterCategory) {
        return false;
      }
      if (filterAngle !== "all" && item.cameraAngle !== filterAngle) {
        return false;
      }
      if (filterAssetType !== "all" && item.assetType !== filterAssetType) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.noteEn || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filterCategory, filterAngle, filterAssetType, searchQuery]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-200/70 bg-gradient-to-r from-violet-50 via-white to-fuchsia-50 p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <PersonStanding className="h-5 w-5 text-violet-600" />
            <h1 className="text-xl font-bold text-slate-900">
              Kho Dáng Pose của Xu
            </h1>
            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-700">
              {items.length} dáng
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Dán trực tiếp bằng <kbd className="rounded border bg-white px-1.5 py-0.5 font-mono text-[11px]">Ctrl+V</kbd> từ{" "}
            <span className="font-medium text-violet-700">ai-pose-gallery</span> / Pinterest hoặc upload hàng loạt — tự nén ~50KB trên R2, dùng 0-token ở Bước 3 Studio &amp; Xu Flow Sidekick.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadSingle(f);
              e.target.value = "";
            }}
          />
          <input
            ref={batchInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void handleBatchUpload(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-violet-700 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Tải 1 ảnh dáng
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => batchInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-white px-3.5 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload hàng loạt
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          ✓ {toast}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}
      {batchProgress && (
        <div className="flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-xs font-medium text-violet-800">
          <Loader2 className="h-4 w-4 animate-spin" />
          {batchProgress}
        </div>
      )}

      {/* Quick-Add / Ctrl+V Staging Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-5 md:grid-cols-[220px_1fr]">
          {/* Preview / Paste Zone */}
          <div
            onClick={() => !draftImageUrl && fileInputRef.current?.click()}
            className={cn(
              "relative flex aspect-[3/4] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition",
              draftImageUrl
                ? "border-violet-300 bg-slate-50"
                : "cursor-pointer border-slate-300 bg-slate-50/70 hover:border-violet-400 hover:bg-violet-50/30"
            )}
          >
            {uploading ? (
              <div className="flex flex-col items-center gap-2 text-xs text-violet-600">
                <Loader2 className="h-6 w-6 animate-spin" />
                Đang nén &amp; tải ảnh...
              </div>
            ) : draftImageUrl ? (
              <>
                <img
                  src={draftImageUrl}
                  alt="Draft pose"
                  className="h-full w-full object-contain bg-white"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDraftImageUrl(null);
                  }}
                  className="absolute top-2 right-2 rounded-full bg-slate-900/70 p-1 text-white hover:bg-slate-900"
                  title="Bỏ ảnh này"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <div className="px-4 text-center">
                <ClipboardPaste className="mx-auto mb-2 h-7 w-7 text-violet-500" />
                <div className="text-xs font-semibold text-slate-700">
                  Bấm Ctrl+V để dán ảnh dáng
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  hoặc click để chọn file (Mannequin 3D / Depth / Pinterest)
                </div>
              </div>
            )}
          </div>

          {/* 0-Token Fast Tagger */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-800">
                Phân loại dáng (0 token mặc định)
              </div>
              {draftImageUrl && (
                <button
                  type="button"
                  disabled={autoTagging}
                  onClick={() => void handleAutoTag(draftImageUrl, "draft")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-300 bg-fuchsia-50 px-3 py-1.5 text-xs font-semibold text-fuchsia-700 hover:bg-fuchsia-100 disabled:opacity-50"
                >
                  {autoTagging ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  ✨ AI tự điền tên &amp; tag
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Tên dáng (để trống sẽ tự đặt Pose #N)
                </label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="VD: Đứng chống hông chữ S, bước street..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Loại ảnh nguồn (để tự tạo lệnh khóa chống lỗi)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {POSE_ASSET_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDraftAssetType(t.id)}
                      title={t.hintVi}
                      className={cn(
                        "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition",
                        draftAssetType === t.id
                          ? "border-violet-500 bg-violet-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      {t.labelVi}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Nhóm dáng
              </label>
              <div className="flex flex-wrap gap-1.5">
                {POSE_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setDraftCategory(c.id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition",
                      draftCategory === c.id
                        ? "border-violet-500 bg-violet-100 text-violet-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {c.labelVi}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera Angle */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Góc máy của ảnh dáng
              </label>
              <div className="flex flex-wrap gap-1.5">
                {LIBRARY_ANGLES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setDraftAngle(a.id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition",
                      draftAngle === a.id
                        ? "border-indigo-500 bg-indigo-100 text-indigo-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {a.shortVi}
                  </button>
                ))}
              </div>
            </div>

            {/* Outfit tags */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Hợp với trang phục (tùy chọn)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {POSE_OUTFIT_TAGS.map((tag) => {
                  const active = draftTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleDraftTag(tag.id)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
                        active
                          ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      {active ? "✓ " : "+ "}
                      {tag.labelVi}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={!draftImageUrl || saving}
                onClick={() => void handleSaveDraft()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Lưu vào Kho Dáng
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên dáng..."
            className="w-full rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
          />
        </div>

        <select
          value={filterCategory}
          onChange={(e) =>
            setFilterCategory(e.target.value as PoseCategory | "all")
          }
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="all">Tất cả nhóm dáng</option>
          {POSE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.labelVi}
            </option>
          ))}
        </select>

        <select
          value={filterAngle}
          onChange={(e) =>
            setFilterAngle(e.target.value as NonDefaultAngle | "all")
          }
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="all">Tất cả góc máy</option>
          {LIBRARY_ANGLES.map((a) => (
            <option key={a.id} value={a.id}>
              {a.shortVi}
            </option>
          ))}
        </select>

        <select
          value={filterAssetType}
          onChange={(e) =>
            setFilterAssetType(e.target.value as PoseAssetType | "all")
          }
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
        >
          <option value="all">Mọi loại ảnh</option>
          {POSE_ASSET_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.labelVi}
            </option>
          ))}
        </select>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-600" />
          Đang tải Kho Dáng...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <PersonStanding className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <div className="text-sm font-semibold text-slate-700">
            {items.length === 0
              ? "Kho Dáng chưa có ảnh nào"
              : "Không tìm thấy dáng khớp bộ lọc"}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Copy 1 dáng mannequin từ{" "}
            <span className="font-medium text-violet-600">
              ai-pose-gallery.anhao.app/poses
            </span>{" "}
            rồi bấm <kbd className="rounded border px-1 py-0.5">Ctrl+V</kbd> ngay tại đây!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredItems.map((item) => {
            const cat = POSE_CATEGORIES.find((c) => c.id === item.category);
            const ang = POSE_CAMERA_ANGLES.find(
              (a) => a.id === item.cameraAngle
            );
            const assetMeta = POSE_ASSET_TYPES.find(
              (t) => t.id === item.assetType
            );
            return (
              <div
                key={item.id}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-violet-300 hover:shadow-md"
              >
                <div className="relative aspect-[3/4] bg-slate-50">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-full w-full object-contain bg-white"
                  />
                  <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                    <span className="rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {assetMeta?.shortVi || item.assetType}
                    </span>
                  </div>
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => setEditingItem(item)}
                      className="rounded-lg bg-white/90 p-1.5 text-slate-700 shadow hover:bg-white"
                      title="Sửa thông tin"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      className="rounded-lg bg-rose-600/90 p-1.5 text-white shadow hover:bg-rose-700"
                      title="Xóa dáng"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5 p-2.5">
                  <div className="truncate text-xs font-semibold text-slate-800">
                    {item.name}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {cat && (
                      <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                        {cat.shortVi}
                      </span>
                    )}
                    {ang && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                        {ang.shortVi}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Chỉnh sửa dáng pose
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={editingItem.name}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, name: e.target.value })
                  }
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={autoTagging}
                  onClick={() =>
                    void handleAutoTag(editingItem.imageUrl, "edit")
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-fuchsia-300 bg-fuchsia-50 px-2.5 py-2 text-xs font-semibold text-fuchsia-700"
                >
                  {autoTagging ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  AI Tag
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={editingItem.category}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      category: e.target.value as PoseCategory,
                    })
                  }
                  className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs"
                >
                  {POSE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.labelVi}
                    </option>
                  ))}
                </select>
                <select
                  value={editingItem.cameraAngle}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      cameraAngle: e.target.value as NonDefaultAngle,
                    })
                  }
                  className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs"
                >
                  {LIBRARY_ANGLES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.shortVi}
                    </option>
                  ))}
                </select>
                <select
                  value={editingItem.assetType}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      assetType: e.target.value as PoseAssetType,
                    })
                  }
                  className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs"
                >
                  {POSE_ASSET_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.labelVi}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={editSaving}
                  onClick={() => void handleSaveEdit()}
                  className="rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {editSaving ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
