"use client";

import { useEffect, useState } from "react";
import {
  Sparkles,
  Upload,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UserCheck,
  Home,
  Palette,
  Plus,
} from "lucide-react";
import { uploadFileToServer } from "@/lib/utils";
import type { KocBackgroundItem, KocProfile } from "@/db/schema";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  KOC_NAIL_PRESETS,
  getKocDefaultNailPresetId,
  type KocMakeupPreset,
} from "@/types/agent";

export function KocSetupClient() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractingMakeupId, setExtractingMakeupId] = useState<string | null>(
    null
  );
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const [name, setName] = useState("KOC Chính");
  const [heightCm, setHeightCm] = useState<number>(167);
  const [weightKg, setWeightKg] = useState<number>(48);
  const [fullBodyImageUrl, setFullBodyImageUrl] = useState("");
  const [faceImageUrl, setFaceImageUrl] = useState("");
  const [extraImageUrls, setExtraImageUrls] = useState<string[]>([]);
  const [homeBackgrounds, setHomeBackgrounds] = useState<KocBackgroundItem[]>(
    []
  );
  const [makeupPresets, setMakeupPresets] = useState<KocMakeupPreset[]>(
    DEFAULT_MAKEUP_PRESETS
  );
  const [defaultNailPresetId, setDefaultNailPresetId] =
    useState<string>("natural_clean");
  const [characterDna, setCharacterDna] = useState("");
  const [styleNotes, setStyleNotes] = useState("");
  const [voiceStyle, setVoiceStyle] = useState(
    "Nữ Việt Nam giọng Hà Nội nhẹ nhàng, tự nhiên, gần gũi kiểu review thật"
  );
  const [defaultTtsVoice, setDefaultTtsVoice] = useState("vi-VN-HoaiMyNeural");
  const [defaultTtsRate, setDefaultTtsRate] = useState("+5%");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/koc")
      .then((r) => r.json())
      .then((data: { koc?: KocProfile | null; error?: string }) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        if (data.koc) {
          setName(data.koc.name);
          setHeightCm(data.koc.heightCm ?? 167);
          setWeightKg(data.koc.weightKg ?? 48);
          setFullBodyImageUrl(data.koc.fullBodyImageUrl);
          setFaceImageUrl(data.koc.faceImageUrl);
          setExtraImageUrls(data.koc.extraImageUrls ?? []);
          setHomeBackgrounds(data.koc.homeBackgrounds ?? []);
          const loadedMakeups = (data.koc.makeupPresets ?? []).filter(
            (m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID
          );
          setMakeupPresets(
            loadedMakeups.length > 0 ? loadedMakeups : DEFAULT_MAKEUP_PRESETS
          );
          setDefaultNailPresetId(
            data.koc.defaultNailPresetId || getKocDefaultNailPresetId(data.koc.makeupPresets)
          );
          setCharacterDna(data.koc.characterDna);
          setStyleNotes(data.koc.styleNotes || "");
          setVoiceStyle(
            data.koc.voiceStyle ||
              "Nữ Việt Nam giọng Hà Nội nhẹ nhàng, tự nhiên, gần gũi kiểu review thật"
          );
          setDefaultTtsVoice(data.koc.defaultTtsVoice || "vi-VN-HoaiMyNeural");
          setDefaultTtsRate(data.koc.defaultTtsRate || "+5%");
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Lỗi tải dữ liệu KOC"))
      .finally(() => setLoading(false));
  }, []);

  async function handleFileUpload(
    file: File,
    field: "body" | "face" | "extra" | "bg"
  ) {
    setError(null);
    setSavedNotice(null);
    setUploadingField(field);
    try {
      const url = await uploadFileToServer(file, "koc");
      if (field === "body") setFullBodyImageUrl(url);
      else if (field === "face") setFaceImageUrl(url);
      else if (field === "extra")
        setExtraImageUrls((prev) => [...prev, url].slice(0, 2));
      else {
        setHomeBackgrounds((prev) => {
          const defaultNames = [
            "Góc gương phòng ngủ",
            "Lối cửa phòng khách",
            "Góc ban công / cửa sổ",
            "Phòng thử đồ của KOC",
          ];
          const nextName =
            defaultNames[prev.length] || `Góc phòng ${prev.length + 1}`;
          return [
            ...prev,
            { id: `home-${Date.now()}`, name: nextName, imageUrl: url },
          ].slice(0, 4);
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh thất bại.");
    } finally {
      setUploadingField(null);
    }
  }

  async function handleMakeupPhotoUpload(file: File, presetId: string) {
    setError(null);
    setSavedNotice(null);
    setUploadingField(`makeup-${presetId}`);
    try {
      const url = await uploadFileToServer(file, "koc");
      setMakeupPresets((prev) =>
        prev.map((m) => (m.id === presetId ? { ...m, imageUrl: url } : m))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh makeup thất bại.");
    } finally {
      setUploadingField(null);
    }
  }

  async function parseJsonSafely<T>(res: Response): Promise<T | null> {
    const raw = await res.text();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      if (res.status === 504) {
        throw new Error(
          "Server AI phản hồi quá thời gian chờ (504). Vui lòng thử lại sau vài giây."
        );
      }
      throw new Error(
        `Server trả về lỗi không hợp lệ (HTTP ${res.status}). Vui lòng thử lại.`
      );
    }
  }

  async function handleExtractDna() {
    if (!fullBodyImageUrl || !faceImageUrl) {
      setError("Hãy upload đủ cả ảnh toàn thân và ảnh chân dung trước khi trích xuất DNA.");
      return;
    }
    setError(null);
    setExtracting(true);
    try {
      const res = await fetch("/api/koc/extract-dna", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          fullBodyImageUrl,
          faceImageUrl,
          styleNotes,
        }),
      });
      const data = await parseJsonSafely<{ characterDna?: string; error?: string }>(res);
      if (!res.ok || !data?.characterDna) {
        throw new Error(data?.error || "Không trích xuất được Character DNA.");
      }
      setCharacterDna(data.characterDna);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi trích xuất DNA.");
    } finally {
      setExtracting(false);
    }
  }

  async function handleExtractMakeup(preset: KocMakeupPreset) {
    if (!preset.imageUrl) {
      setError("Hãy upload ảnh mẫu Makeup trước khi trích xuất công thức.");
      return;
    }
    setError(null);
    setSavedNotice(null);
    setExtractingMakeupId(preset.id);
    try {
      const res = await fetch("/api/koc/extract-makeup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: preset.name,
          imageUrl: preset.imageUrl,
        }),
      });
      const data = await parseJsonSafely<{
        englishDirective?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.englishDirective) {
        throw new Error(
          data?.error || "Không trích xuất được công thức Makeup."
        );
      }
      setMakeupPresets((prev) =>
        prev.map((m) =>
          m.id === preset.id
            ? { ...m, englishDirective: data.englishDirective! }
            : m
        )
      );
      setSavedNotice(
        `Đã trích xuất công thức Makeup cho "${preset.name}" — hãy bấm "Lưu Hồ sơ KOC" ở cuối trang để lưu vào DB!`
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Lỗi trích xuất công thức Makeup."
      );
    } finally {
      setExtractingMakeupId(null);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/koc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          heightCm,
          weightKg,
          fullBodyImageUrl,
          faceImageUrl,
          extraImageUrls,
          homeBackgrounds,
          makeupPresets,
          defaultNailPresetId,
          characterDna,
          styleNotes,
          voiceStyle,
          defaultTtsVoice,
          defaultTtsRate,
        }),
      });
      const data = await parseJsonSafely<{ koc?: KocProfile; error?: string }>(res);
      if (!res.ok || !data?.koc) {
        throw new Error(data?.error || "Lưu hồ sơ KOC thất bại.");
      }
      setSavedNotice("Đã khóa hồ sơ KOC cố định thành công! Toàn bộ Agent sẽ dùng nhân vật này.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu KOC.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-zinc-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Đang tải hồ sơ KOC cố định...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-900">
            <UserCheck className="h-6 w-6 text-zinc-900" />
            Thiết lập KOC Cố định (Khóa xuyên suốt dự án)
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Upload bộ ảnh chuẩn của nhân vật KOC duy nhất. Hệ thống sẽ khóa cứng khuôn mặt, vóc dáng và Character DNA trong mọi bước Try-on &amp; Veo 3.
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-zinc-900">
            1. Ảnh tham chiếu chuẩn của KOC
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Mẹo: Ảnh toàn thân nên đứng thẳng tự nhiên, ánh sáng đều, mặc đồ basic gọn gàng để AI ghép quần áo/váy/giày chuẩn form nhất.
          </p>

          <div className="mt-5 grid gap-5 sm:grid-cols-3">
            {/* 1. Full body */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-zinc-800">
                Ảnh toàn thân (Full-body đứng thẳng) *
              </label>
              <div className="relative flex aspect-[3/4] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50">
                {fullBodyImageUrl ? (
                  <img
                    src={fullBodyImageUrl}
                    alt="KOC Full Body"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    <Upload className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
                    Chưa có ảnh toàn thân
                  </div>
                )}
              </div>
              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
                {uploadingField === "body" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>
                  {fullBodyImageUrl ? "Đổi ảnh toàn thân" : "Upload ảnh toàn thân"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, "body");
                  }}
                />
              </label>
            </div>

            {/* 2. Face closeup */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-zinc-800">
                Ảnh chân dung rõ mặt (Face Lock) *
              </label>
              <div className="relative flex aspect-[3/4] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50">
                {faceImageUrl ? (
                  <img
                    src={faceImageUrl}
                    alt="KOC Face"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    <Upload className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
                    Chưa có ảnh chân dung rõ mặt
                  </div>
                )}
              </div>
              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
                {uploadingField === "face" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>
                  {faceImageUrl ? "Đổi ảnh chân dung" : "Upload ảnh chân dung"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, "face");
                  }}
                />
              </label>
            </div>

            {/* 3. Side-angle / 3/4 reference (up to 2 photos) */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-zinc-800">
                Ảnh góc nghiêng / 3/4 (Tùy chọn · {extraImageUrls.length}/2)
              </label>
              <div className="relative flex aspect-[3/4] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50">
                {extraImageUrls.length === 0 ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    <Upload className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
                    <div>Chưa có ảnh góc nghiêng</div>
                    <div className="mt-1 text-[10px] text-zinc-400">
                      Giúp giữ chuẩn mặt ở góc 3/4
                    </div>
                  </div>
                ) : extraImageUrls.length === 1 ? (
                  <div className="relative h-full w-full">
                    <img
                      src={extraImageUrls[0]}
                      alt="KOC Side Angle 1"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setExtraImageUrls([])}
                      className="absolute top-2 right-2 rounded-full bg-zinc-900/80 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-600"
                    >
                      Xóa
                    </button>
                  </div>
                ) : (
                  <div className="grid h-full w-full grid-rows-2 gap-1 bg-white p-1">
                    {extraImageUrls.map((url, idx) => (
                      <div
                        key={url}
                        className="relative h-full w-full overflow-hidden rounded-lg"
                      >
                        <img
                          src={url}
                          alt={`KOC Side Angle ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setExtraImageUrls((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="absolute top-1.5 right-1.5 rounded-full bg-zinc-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-red-600"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <label
                className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                  extraImageUrls.length >= 2
                    ? "cursor-not-allowed border-zinc-200 bg-zinc-100 text-zinc-400"
                    : "cursor-pointer border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                {uploadingField === "extra" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>
                  {extraImageUrls.length === 0
                    ? "Upload ảnh góc nghiêng"
                    : extraImageUrls.length === 1
                      ? "Thêm ảnh góc nghiêng (1/2)"
                      : "Đã đủ 2/2 ảnh góc nghiêng"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={extraImageUrls.length >= 2}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, "extra");
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Fixed KOC Home Room Backgrounds (1-4 indoor corners) */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
              <Home className="h-4 w-4 text-rose-600" />
              <span>2. Bối cảnh cố định tại nhà của KOC (1–4 góc phòng)</span>
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Upload sẵn 1–2 ảnh không gian quen thuộc của KOC (VD: <strong>Góc gương phòng ngủ</strong>, <strong>Lối cửa phòng khách</strong>). Khi tạo video Try-on/Review, bạn chỉ cần 1 click chọn phòng này để khóa ánh sáng và tạo độ nhận diện kênh cực tự nhiên.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {homeBackgrounds.map((bg, idx) => (
              <div
                key={bg.id}
                className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-2.5"
              >
                <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-zinc-200 bg-white">
                  <img
                    src={bg.imageUrl}
                    alt={bg.name}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setHomeBackgrounds((prev) =>
                        prev.filter((item) => item.id !== bg.id)
                      )
                    }
                    className="absolute top-1.5 right-1.5 rounded-full bg-zinc-900/80 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-600"
                  >
                    Xóa
                  </button>
                </div>
                <input
                  type="text"
                  value={bg.name}
                  onChange={(e) => {
                    const next = [...homeBackgrounds];
                    next[idx] = { ...bg, name: e.target.value };
                    setHomeBackgrounds(next);
                  }}
                  placeholder="Tên góc phòng..."
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            ))}

            {homeBackgrounds.length < 4 && (
              <label className="flex aspect-[9/16] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 p-4 text-center text-xs text-zinc-600 hover:border-zinc-400 hover:bg-zinc-100">
                {uploadingField === "bg" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
                ) : (
                  <>
                    <Upload className="mb-2 h-5 w-5 text-zinc-400" />
                    <span className="font-semibold text-zinc-700">
                      + Thêm góc phòng KOC
                    </span>
                    <span className="mt-1 text-[10px] text-zinc-500">
                      Ảnh dọc 9:16 phòng ngủ / phòng khách
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, "bg");
                  }}
                />
              </label>
            )}
          </div>
        </div>

        {/* 3. Master Face Makeup Presets (M Makeup x N Hair Hybrid) */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
                <Palette className="h-4 w-4 text-violet-600" />
                <span>3. Thư viện Master Mặt đã Makeup (Phối tự do M×N với Kiểu tóc)</span>
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Upload ảnh mặt KOC đã makeup 4K cho từng tone chủ đạo (dùng bộ prompt trong{" "}
                <code className="rounded bg-zinc-100 px-1 py-0.5 text-[11px]">
                  docs/KOC_4K_Master_Prompts.md
                </code>
                ). Kiểu tóc ({KOC_HAIR_PRESETS.map((h) => h.name).join(" · ")}) sẽ chọn độc lập ở Bước 02/03 để chỉ cần đính kèm 1 ảnh mặt sang Google Flow.
              </p>
            </div>
            {makeupPresets.length < 6 && (
              <button
                type="button"
                onClick={() =>
                  setMakeupPresets((prev) => [
                    ...prev,
                    {
                      id: `makeup-${Date.now()}`,
                      name: `Tone Makeup #${prev.length + 1}`,
                      englishDirective:
                        "Natural luminous Korean makeup matching exact KOC facial identity",
                      imageUrl: null,
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm Makeup Preset</span>
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {makeupPresets.map((preset, idx) => (
              <div
                key={preset.id}
                className="flex flex-col space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-2.5"
              >
                <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-zinc-200 bg-white">
                  {preset.imageUrl ? (
                    <>
                      <img
                        src={preset.imageUrl}
                        alt={preset.name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setMakeupPresets((prev) =>
                            prev.map((m) =>
                              m.id === preset.id ? { ...m, imageUrl: null } : m
                            )
                          )
                        }
                        className="absolute top-1.5 right-1.5 rounded-full bg-zinc-900/80 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-600"
                      >
                        Xóa ảnh
                      </button>
                    </>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-3 text-center text-[11px] text-zinc-400">
                      <Palette className="mb-1.5 h-5 w-5 text-zinc-300" />
                      <span>Chưa có ảnh mẫu</span>
                      <span className="mt-0.5 text-[10px]">
                        (Vẫn chạy tốt bằng Prompt Lock)
                      </span>
                    </div>
                  )}
                </div>

                <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50">
                  {uploadingField === `makeup-${preset.id}` ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Upload className="h-3 w-3" />
                  )}
                  <span>{preset.imageUrl ? "Đổi ảnh mặt 4K" : "Upload ảnh mặt 4K"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleMakeupPhotoUpload(f, preset.id);
                    }}
                  />
                </label>

                {preset.imageUrl && (
                  <button
                    type="button"
                    disabled={extractingMakeupId !== null}
                    onClick={() => void handleExtractMakeup(preset)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
                  >
                    {extractingMakeupId === preset.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    <span>
                      {extractingMakeupId === preset.id
                        ? "Đang trích xuất..."
                        : "AI trích xuất công thức Makeup"}
                    </span>
                  </button>
                )}

                <input
                  type="text"
                  value={preset.name}
                  onChange={(e) => {
                    const next = [...makeupPresets];
                    next[idx] = { ...preset, name: e.target.value };
                    setMakeupPresets(next);
                  }}
                  placeholder="Tên tone makeup..."
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 focus:border-zinc-900 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={preset.englishDirective}
                  onChange={(e) => {
                    const next = [...makeupPresets];
                    next[idx] = { ...preset, englishDirective: e.target.value };
                    setMakeupPresets(next);
                  }}
                  placeholder="English makeup directive..."
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-zinc-200 pt-4">
            <div className="text-xs font-semibold text-zinc-800">
              Móng tay (Nails) mặc định của KOC (Phương án A — 0 tốn R2, không loãng ref Flow)
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {KOC_NAIL_PRESETS.map((nail) => {
                const active = defaultNailPresetId === nail.id;
                return (
                  <button
                    key={nail.id}
                    type="button"
                    onClick={() => setDefaultNailPresetId(nail.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      active
                        ? "border-violet-500 bg-violet-50 font-semibold text-violet-900 ring-1 ring-violet-400"
                        : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                    }`}
                  >
                    <div className="font-semibold">{nail.name}</div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] font-normal text-zinc-500">
                      {nail.englishDirective}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                4. Thông tin, Chỉ số khóa cứng, Giọng đọc &amp; Character DNA
              </h2>
              <p className="text-xs text-zinc-500">
                Đoạn Character DNA bằng tiếng Anh sẽ được tự động chèn cứng vào mọi prompt ảnh &amp; Veo 3.
              </p>
            </div>
            <button
              type="button"
              disabled={extracting || !fullBodyImageUrl || !faceImageUrl}
              onClick={handleExtractDna}
              className="btn-ai-magic inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {extracting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>Trích xuất Character DNA tự động</span>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Tên KOC
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Xu"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Chiều cao khóa cứng (cm) *
              </label>
              <input
                type="number"
                min={130}
                max={210}
                value={heightCm}
                onChange={(e) => setHeightCm(Number(e.target.value) || 167)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Cân nặng khóa cứng (kg) *
              </label>
              <input
                type="number"
                min={30}
                max={150}
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value) || 48)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-zinc-700">
              Ghi chú phong cách riêng (tùy chọn)
            </label>
            <input
              type="text"
              value={styleNotes}
              onChange={(e) => setStyleNotes(e.target.value)}
              placeholder="VD: Nữ 21 tuổi, 1m67 - 48kg, vibe nhẹ nhàng Hàn Quốc, makeup trong trẻo"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Giọng đọc AI mặc định (TTS)
              </label>
              <select
                value={defaultTtsVoice}
                onChange={(e) => setDefaultTtsVoice(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              >
                <option value="vi-VN-HoaiMyNeural">Nữ · Hoài My (Neural)</option>
                <option value="vi-VN-NamMinhNeural">Nam · Nam Minh (Neural)</option>
              </select>
            </div>
            <div className="sm:col-span-1">
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Tốc độ đọc mặc định
              </label>
              <select
                value={defaultTtsRate}
                onChange={(e) => setDefaultTtsRate(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              >
                <option value="-5%">-5% (chậm rãi)</option>
                <option value="+0%">Chuẩn (0%)</option>
                <option value="+5%">+5% (nhịp TikTok)</option>
                <option value="+12%">+12% (nhanh)</option>
              </select>
            </div>
            <div className="sm:col-span-1">
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Văn phong giọng KOC
              </label>
              <input
                type="text"
                value={voiceStyle}
                onChange={(e) => setVoiceStyle(e.target.value)}
                placeholder="VD: Nữ 26 tuổi, giọng Hà Nội tự nhiên..."
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-zinc-700">
              Character DNA (Tiếng Anh — Khóa cố định khuôn mặt, tóc, vóc dáng) *
            </label>
            <textarea
              rows={5}
              value={characterDna}
              onChange={(e) => setCharacterDna(e.target.value)}
              placeholder="Bấm 'Trích xuất Character DNA tự động' phía trên sau khi upload 2 ảnh, hoặc tự nhập mô tả tiếng Anh..."
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm leading-relaxed focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving || !fullBodyImageUrl || !faceImageUrl || !characterDna.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              <span>Lưu &amp; Khóa KOC Cố định</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

