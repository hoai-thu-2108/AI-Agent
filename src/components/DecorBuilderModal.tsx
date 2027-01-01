"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookmarkPlus,
  Flower2,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DECOR_ACTOR_MODES,
  DECOR_FLOWER_STYLE_MODES,
  DECOR_ROOM_STYLES,
  DECOR_SUB_NICHES,
  DECOR_SUB_NICHE_LIST,
  DECOR_VIDEO_ENGINES,
  DECOR_VIDEO_ENGINE_LIST,
} from "@/lib/decor-blueprints";
import { uploadFileToServer } from "@/lib/utils";
import {
  detectMarketplacePlatform,
  type DecorActorMode,
  type DecorFlowerStyleMode,
  type DecorRoomStyleId,
  type DecorSubNiche,
  type DecorVideoEngine,
  type StylingAccessoryItem,
} from "@/types/agent";

interface DecorBuilderModalProps {
  open: boolean;
  onClose: () => void;
  onDraftSaved?: () => void;
}

export function DecorBuilderModal({
  open,
  onClose,
  onDraftSaved,
}: DecorBuilderModalProps) {
  const router = useRouter();
  const [subNiche, setSubNiche] = useState<DecorSubNiche>("flower_vase");
  const [flowerStyleMode, setFlowerStyleMode] =
    useState<DecorFlowerStyleMode>("auto_from_vase");
  const [roomStyleId, setRoomStyleId] =
    useState<DecorRoomStyleId>("neoclassic_sage");
  const [actorMode, setActorMode] = useState<DecorActorMode>("faceless_hands");
  const [videoEngine, setVideoEngine] = useState<DecorVideoEngine>("veo_2x8s");

  const [sourceUrl, setSourceUrl] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [decorThemeNote, setDecorThemeNote] = useState("");
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [flowerRefImageUrl, setFlowerRefImageUrl] = useState<string | null>(null);
  const [accessories, setAccessories] = useState<
    Array<{ id: string; name: string; affiliateUrl: string }>
  >([]);

  const [ingesting, setIngesting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const activeNiche = DECOR_SUB_NICHES[subNiche];

  const handleSelectNiche = (next: DecorSubNiche) => {
    setSubNiche(next);
    setRoomStyleId(DECOR_SUB_NICHES[next].defaultRoomStyleId);
    setActorMode(DECOR_SUB_NICHES[next].defaultActorMode);
    if (next === "tet_tower_diy") {
      setVideoEngine("gemini_10s");
    } else if (next === "tet_table_tray") {
      setVideoEngine("veo_1x8s");
    } else if (videoEngine === "veo_1x8s") {
      setVideoEngine("veo_2x8s");
    }
  };

  const handleIngestUrl = async () => {
    if (!sourceUrl.trim()) return;
    setIngesting(true);
    setError(null);
    try {
      const res = await fetch("/api/products/ingest-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: sourceUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không đọc được link sản phẩm.");
      }
      if (data.blocked) {
        throw new Error(
          data.warning ||
            data.error ||
            "Sàn đang yêu cầu đăng nhập / xác minh. Bạn hãy nhập tên & dán ảnh Ctrl+V trực tiếp nhé."
        );
      }
      if (data.name && !name.trim()) setName(data.name);
      if (data.price && !price.trim()) setPrice(data.price);
      if (Array.isArray(data.imageUrls) && data.imageUrls.length > 0) {
        const cleanUrls = data.imageUrls
          .filter((u: unknown): u is string => typeof u === "string" && u.trim().length > 0)
          .slice(0, 3);
        if (cleanUrls.length > 0) {
          setImageUrls((prev) => Array.from(new Set([...cleanUrls, ...prev])));
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không lấy được thông tin từ link. Bạn có thể tự nhập tên & dán ảnh Ctrl+V."
      );
    } finally {
      setIngesting(false);
    }
  };

  const handleUploadProductImage = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const url = await uploadFileToServer(file, "products");
      setImageUrls((prev) => [url, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải ảnh thất bại.");
    } finally {
      setUploading(false);
    }
  };

  const handleUploadFlowerRef = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const url = await uploadFileToServer(file, "products");
      setFlowerRefImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tải ảnh dáng hoa thất bại.");
    } finally {
      setUploading(false);
    }
  };

  const canSaveDraft = Boolean(
    name.trim() ||
      sourceUrl.trim() ||
      imageUrls.length > 0 ||
      flowerRefImageUrl ||
      decorThemeNote.trim()
  );

  const handleSubmit = async (isDraft = false) => {
    if (!isDraft && !name.trim()) {
      setError("Vui lòng nhập tên sản phẩm chính (VD: Bình gốm nâu mộc).");
      return;
    }
    if (isDraft && !canSaveDraft) {
      setError(
        "Hãy dán link FB/Shopee, tải 1 ảnh tạm thời, ghi chú hoặc nhập tên trước khi lưu nháp."
      );
      return;
    }
    if (isDraft) {
      setSavingDraft(true);
    } else {
      setSubmitting(true);
    }
    setError(null);
    try {
      const stylingItems: StylingAccessoryItem[] = accessories
        .filter((a) => a.name.trim())
        .map((a) => ({
          id: a.id,
          slot: "accessory",
          name: a.name.trim(),
          englishVisualLock: a.name.trim(),
          searchKeyword: a.name.trim(),
          platform: detectMarketplacePlatform(a.affiliateUrl),
          affiliateUrl: a.affiliateUrl.trim() || null,
        }));

      const res = await fetch("/api/products/decor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          price: price.trim() || null,
          sourceUrl: sourceUrl.trim() || null,
          platform: detectMarketplacePlatform(sourceUrl),
          imageUrls,
          stylingItems,
          subNiche,
          flowerStyleMode,
          flowerRefImageUrl,
          roomStyleId,
          actorMode,
          videoEngine,
          decorThemeNote: decorThemeNote.trim() || null,
          isDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isDraft ? "Lưu nháp Decor thất bại." : "Tạo chiến dịch Decor thất bại.")
        );
      }
      if (isDraft) {
        setSourceUrl("");
        setName("");
        setPrice("");
        setDecorThemeNote("");
        setImageUrls([]);
        setFlowerRefImageUrl(null);
        setAccessories([]);
        onClose();
        onDraftSaved?.();
        router.refresh();
      } else {
        onClose();
        router.push(`/studio/${data.product.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setSubmitting(false);
      setSavingDraft(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onPaste={(e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of Array.from(items)) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void handleUploadProductImage(file);
              break;
            }
          }
        }
      }}
    >
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-500/30 bg-[#141126] p-5 text-white shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <Flower2 className="h-4 w-4" />
              </span>
              <h2 className="text-lg font-bold text-white">
                Tạo Video Cắm Hoa &amp; Decor (Kênh Faceless)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Kênh độc lập 100% không dính Xu · Hỗ trợ Veo 1×8s / Gemini 1×10s (2 ảnh), Veo 2×8s (3 ảnh) &amp; Veo 4 cảnh Storyboard (5 ảnh).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {/* 1. Chọn nhóm Decor */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-emerald-300">
              1. Chọn nhóm nội dung
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DECOR_SUB_NICHE_LIST.map((item) => {
                const selected = subNiche === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNiche(item.id)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? "border-emerald-400 bg-emerald-500/15"
                        : "border-white/10 bg-white/5 hover:border-white/25"
                    }`}
                  >
                    <div className="text-xs font-bold text-white">
                      {item.titleVi}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-300">
                      {item.subtitleVi}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Sản phẩm chính + Link Affiliate + Ảnh */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wide text-emerald-300">
              2. Sản phẩm chính (Bình hoa / Set decor)
            </label>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="Dán link Shopee / TikTok / Facebook mẫu tham khảo (tùy chọn)..."
                  className="w-full rounded-xl border border-white/15 bg-black/30 py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={ingesting || !sourceUrl.trim()}
                onClick={() => void handleIngestUrl()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
              >
                {ingesting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                )}
                Đọc link
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tên sản phẩm (VD: Bình gốm nâu mộc)"
                className="sm:col-span-2 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Giá (VD: 145k)"
                className="rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {/* Product image upload + Ctrl+V */}
            <div className="flex flex-wrap items-center gap-2">
              {imageUrls.map((url, idx) => (
                <div key={url} className="relative h-16 w-16 overflow-hidden rounded-lg border border-white/20">
                  <img src={url} alt={`SP ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setImageUrls((prev) => prev.filter((u) => u !== url))
                    }
                    className="absolute right-0.5 top-0.5 rounded bg-black/70 p-0.5 text-rose-300 hover:bg-black"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-emerald-400/50 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20">
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Tải ảnh bình/SP (hoặc Ctrl+V)
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadProductImage(f);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          </div>

          {/* 3. Chế độ cắm hoa (riêng flower_vase) */}
          {subNiche === "flower_vase" && (
            <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-2.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-emerald-300">
                3. Kiểu tạo ảnh cắm hoa
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {DECOR_FLOWER_STYLE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setFlowerStyleMode(m.id);
                      if (m.id === "tet_altar_pair") {
                        setRoomStyleId("tet_altar_vn");
                      }
                    }}
                    className={`rounded-xl border p-2 text-left transition ${
                      flowerStyleMode === m.id
                        ? "border-emerald-400 bg-emerald-500/15"
                        : "border-white/10 bg-black/20 hover:border-white/25"
                    }`}
                  >
                    <div className="text-[11px] font-bold text-white">{m.labelVi}</div>
                    <div className="mt-0.5 text-[10px] text-slate-300">
                      {m.descriptionVi}
                    </div>
                  </button>
                ))}
              </div>

              {flowerStyleMode === "transfer_from_ref" && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5">
                  {flowerRefImageUrl ? (
                    <img
                      src={flowerRefImageUrl}
                      alt="Dáng hoa mẫu"
                      className="h-14 w-14 rounded-lg object-cover border border-white/20"
                    />
                  ) : null}
                  <div className="flex-1 text-xs text-amber-100">
                    <div className="font-semibold">Ảnh dáng hoa mẫu (Ảnh phải)</div>
                    <div className="text-[11px] text-amber-200/80">
                      Tải ảnh bình hoa cắm sẵn bạn thích để ghép dáng hoa vào chiếc bình của bạn.
                    </div>
                  </div>
                  <label className="cursor-pointer rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-amber-400">
                    {flowerRefImageUrl ? "Đổi ảnh mẫu" : "Tải ảnh mẫu"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadFlowerRef(f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* 3b. Ảnh dáng mâm ngũ quả / khay mứt / tháp bánh kẹo mong muốn */}
          {(subNiche === "tet_table_tray" || subNiche === "tet_tower_diy") && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-amber-200">
                {subNiche === "tet_tower_diy"
                  ? "3. Ảnh dáng tháp bánh kẹo / nước ngọt Tết mong muốn (tùy chọn)"
                  : "3. Ảnh dáng mâm ngũ quả / khay mứt / tháp Tết mong muốn (tùy chọn)"}
              </label>
              <div className="flex items-center gap-3">
                {flowerRefImageUrl ? (
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-white/20">
                    <img
                      src={flowerRefImageUrl}
                      alt={subNiche === "tet_tower_diy" ? "Dáng tháp mẫu" : "Dáng mâm mẫu"}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setFlowerRefImageUrl(null)}
                      className="absolute right-0.5 top-0.5 rounded bg-black/70 p-0.5 text-rose-300 hover:bg-black"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
                <div className="flex-1 text-xs text-amber-100">
                  <div className="font-semibold">
                    {subNiche === "tet_tower_diy"
                      ? "Ảnh dáng tháp mong muốn (Ảnh phải)"
                      : "Ảnh mẫu dáng bày trí (Ảnh phải)"}
                  </div>
                  <div className="text-[11px] text-amber-200/80">
                    {subNiche === "tet_tower_diy"
                      ? "Tải ảnh dáng tháp bánh kẹo / nước ngọt bạn thích để AI ghép đúng set phụ kiện (quạt, hoa nhung, lưới tuyết, liễn...) theo bố cục đó, rồi tạo bộ 2 ảnh (Tháp trần → Thành phẩm) cho clip 8s–10s."
                      : "Tải ảnh mâm ngũ quả / khay mứt bạn thích để AI ghép đúng bố cục đó lên chiếc khay/đĩa sản phẩm chính của bạn, rồi tạo bộ 2 ảnh (Khay trống → Thành phẩm) cho clip 8s."}
                  </div>
                </div>
                <label className="shrink-0 cursor-pointer rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-black hover:bg-amber-400">
                  {flowerRefImageUrl ? "Đổi ảnh mẫu" : "Tải ảnh mẫu"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadFlowerRef(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* 4. Engine Video + Bối cảnh + Actor + Ghi chú hoa/decor */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-200">
                Engine xuất Video
              </label>
              <div className="space-y-1.5">
                {DECOR_VIDEO_ENGINE_LIST.map((meta) => (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => setVideoEngine(meta.id)}
                    className={`w-full rounded-xl border p-2 text-left transition ${
                      videoEngine === meta.id
                        ? "border-emerald-400 bg-emerald-500/15"
                        : "border-white/10 bg-white/5 hover:border-white/25"
                    }`}
                  >
                    <div className="text-xs font-bold text-white">{meta.labelVi}</div>
                    <div className="text-[10px] text-slate-300">{meta.descriptionVi}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">
                  Bối cảnh phòng
                </label>
                <select
                  value={roomStyleId}
                  onChange={(e) => setRoomStyleId(e.target.value as DecorRoomStyleId)}
                  className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                >
                  {DECOR_ROOM_STYLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.labelVi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">
                  Nhân vật (100% Faceless)
                </label>
                <select
                  value={actorMode}
                  onChange={(e) => setActorMode(e.target.value as DecorActorMode)}
                  className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                >
                  {DECOR_ACTOR_MODES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.labelVi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-200">
                  Loại hoa / Chi tiết decor mong muốn
                </label>
                <input
                  value={decorThemeNote}
                  onChange={(e) => setDecorThemeNote(e.target.value)}
                  placeholder={activeNiche.defaultThemePlaceholderVi}
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 5. Phụ kiện gắn link kèm (tùy chọn) */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Link phụ kiện gắn kèm comment đầu (tùy chọn)
              </span>
              <button
                type="button"
                onClick={() =>
                  setAccessories((prev) => [
                    ...prev,
                    { id: `acc_${Date.now()}`, name: "", affiliateUrl: "" },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-white/20"
              >
                <Plus className="h-3 w-3" /> Thêm phụ kiện
              </button>
            </div>
            {accessories.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                VD: {activeNiche.exampleAffiliateItemsVi}
              </p>
            ) : (
              <div className="space-y-1.5">
                {accessories.map((acc) => (
                  <div key={acc.id} className="flex gap-1.5">
                    <input
                      value={acc.name}
                      onChange={(e) =>
                        setAccessories((prev) =>
                          prev.map((x) =>
                            x.id === acc.id ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Tên (VD: Cành đào đông)"
                      className="w-1/3 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      value={acc.affiliateUrl}
                      onChange={(e) =>
                        setAccessories((prev) =>
                          prev.map((x) =>
                            x.id === acc.id
                              ? { ...x, affiliateUrl: e.target.value }
                              : x
                          )
                        )
                      }
                      placeholder="Link Shopee / TikTok..."
                      className="flex-1 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAccessories((prev) => prev.filter((x) => x.id !== acc.id))
                      }
                      className="rounded-lg bg-rose-500/20 px-2 text-rose-300 hover:bg-rose-500/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/20"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={savingDraft || submitting || !canSaveDraft}
            onClick={() => void handleSubmit(true)}
            title="Lưu nhanh link FB / ảnh tạm thời về Dashboard (0 token AI), vào chỉnh thêm sau"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
          >
            {savingDraft ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <BookmarkPlus className="h-4 w-4" />
            )}
            Lưu nháp (0 token)
          </button>
          <button
            type="button"
            disabled={submitting || savingDraft || !name.trim()}
            onClick={() => void handleSubmit(false)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Flower2 className="h-4 w-4" />
            )}
            Tạo chiến dịch Decor
          </button>
        </div>
      </div>
    </div>
  );
}

