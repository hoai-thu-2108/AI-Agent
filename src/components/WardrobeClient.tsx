"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpDown,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { sortWardrobeItemsByRecency, uploadFileToServer } from "@/lib/utils";
import type { KocWardrobeItem } from "@/db/schema";
import type { StylingSlot } from "@/types/agent";

const SLOT_OPTIONS: Array<{ id: StylingSlot; label: string }> = [
  { id: "full_set", label: "Nguyên Set / Lookbook" },
  { id: "shoes", label: "Giày / Dép" },
  { id: "bag", label: "Túi xách" },
  { id: "accessory", label: "Phụ kiện (Kính / Khuyên / Tóc)" },
  { id: "inner_top", label: "Áo trong / Áo phối" },
  { id: "bottom", label: "Quần / Chân váy phối" },
];

type WardrobeItemWithUsage = KocWardrobeItem & {
  usedCampaignCount?: number;
  usedCampaigns?: Array<{ id: number; name: string }>;
};

export function WardrobeClient() {
  const [items, setItems] = useState<WardrobeItemWithUsage[]>([]);
  const [loading, setLoading] = useState(true);
  const [slotFilter, setSlotFilter] = useState<StylingSlot | "all">("all");
  const [usageFilter, setUsageFilter] = useState<"all" | "used" | "unused">("all");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Form state
  const [slot, setSlot] = useState<StylingSlot>("full_set");
  const [name, setName] = useState("");
  const [colorTagsText, setColorTagsText] = useState("");
  const [styleTagsText, setStyleTagsText] = useState("");
  const [affiliateUrl, setAffiliateUrl] = useState("");
  const [priceNote, setPriceNote] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [englishVisualLock, setEnglishVisualLock] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [splittingId, setSplittingId] = useState<number | null>(null);

  async function handleAnalyzeFullSet(id: number) {
    setSplittingId(id);
    setError(null);
    try {
      const res = await fetch("/api/wardrobe/analyze-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wardrobeItemId: id }),
      });
      const data = (await res.json().catch(() => {
        throw new Error(`AI tách set trả phản hồi không hợp lệ (HTTP ${res.status}). Vui lòng thử lại.`);
      })) as {
        totalSetsDetected?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Phân tích Nguyên Set thất bại.");
      }
      await loadWardrobe();
      showToast(
        (data.totalSetsDetected ?? 1) > 1
          ? `AI đã tách thành ${data.totalSetsDetected} Look riêng biệt (dùng chung 1 ảnh R2)!`
          : "AI đã khóa lại mô tả Nguyên Set từ đầu đến chân!"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Phân tích Nguyên Set thất bại.");
    } finally {
      setSplittingId(null);
    }
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  async function loadWardrobe() {
    setLoading(true);
    try {
      const res = await fetch("/api/wardrobe");
      const data = (await res.json()) as {
        items?: WardrobeItemWithUsage[];
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      setItems(data.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải Tủ đồ của Xu.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWardrobe();
  }, []);

  async function handleUploadImage(file: File) {
    setUploading(true);
    setError(null);
    try {
      const url = await uploadFileToServer(file, "koc");
      setImageUrl(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh thất bại.");
    } finally {
      setUploading(false);
    }
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Vui lòng nhập tên món đồ.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/wardrobe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slot,
          name: name.trim(),
          colorTags: colorTagsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          styleTags: styleTagsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          affiliateUrl: affiliateUrl.trim() || null,
          priceNote: priceNote.trim() || null,
          imageUrl,
          englishVisualLock: englishVisualLock.trim(),
          autoAnalyzeVision: !englishVisualLock.trim(),
        }),
      });
      const data = (await res.json()) as {
        item?: KocWardrobeItem;
        error?: string;
      };
      if (!res.ok || !data.item) {
        throw new Error(data.error || "Thêm món vào Tủ đồ thất bại.");
      }
      setItems((prev) =>
        [data.item!, ...prev].sort((a, b) =>
          (a.name || "").localeCompare(b.name || "", "vi", {
            numeric: true,
            sensitivity: "base",
          })
        )
      );
      setName("");
      setColorTagsText("");
      setStyleTagsText("");
      setAffiliateUrl("");
      setPriceNote("");
      setImageUrl(null);
      setEnglishVisualLock("");
      showToast("Đã lưu món đồ vào Tủ đồ cố định của Xu!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi thêm món đồ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("Xóa món đồ này khỏi Tủ đồ của Xu?")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/wardrobe/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại.");
      setItems((prev) => prev.filter((it) => it.id !== id));
      showToast("Đã xóa khỏi Tủ đồ.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xóa thất bại.");
    } finally {
      setDeletingId(null);
    }
  }

  const slotFiltered =
    slotFilter === "all" ? items : items.filter((it) => it.slot === slotFilter);
  const usedCountInSlot = slotFiltered.filter(
    (it) => (it.usedCampaignCount ?? 0) > 0
  ).length;
  const unusedCountInSlot = slotFiltered.length - usedCountInSlot;

  const filtered = sortWardrobeItemsByRecency(
    slotFiltered.filter((it) => {
      const isUsed = (it.usedCampaignCount ?? 0) > 0;
      if (usageFilter === "used") return isUsed;
      if (usageFilter === "unused") return !isUsed;
      return true;
    }),
    sortOrder
  );

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-xs font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-900">
          <Shirt className="h-6 w-6 text-violet-600" />
          Tủ đồ cố định của Xu (Wardrobe Memory)
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Lưu sẵn các món cơ bản Xu hay phối lặp lại (giày Mary Jane, sneaker trắng, túi kẹp nách, kính…) kèm link affiliate. Khi tạo chiến dịch mới, hệ thống tự khớp sẵn (0 token) và vẫn giữ nút tìm đồ mới ngoài tủ đồ.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Add Wardrobe Item Form */}
      <form
        onSubmit={handleAddItem}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <Plus className="h-4 w-4 text-violet-600" />
          <span>Thêm món mới vào Tủ đồ của Xu</span>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              Nhóm món đồ
            </label>
            <select
              value={slot}
              onChange={(e) => setSlot(e.target.value as StylingSlot)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
            >
              {SLOT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              Tên món đồ *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Giày Mary Jane đen bóng đế bệt 3cm"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              Giá tham khảo
            </label>
            <input
              type="text"
              value={priceNote}
              onChange={(e) => setPriceNote(e.target.value)}
              placeholder="VD: 249k"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              Tag màu (phẩy ngăn cách)
            </label>
            <input
              type="text"
              value={colorTagsText}
              onChange={(e) => setColorTagsText(e.target.value)}
              placeholder="đen, kem, trắng"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              Tag phong cách
            </label>
            <input
              type="text"
              value={styleTagsText}
              onChange={(e) => setStyleTagsText(e.target.value)}
              placeholder="hàn quốc, tiểu thư, đi làm, năng động"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              Link Affiliate (tự kéo sang Social Copy)
            </label>
            <input
              type="url"
              value={affiliateUrl}
              onChange={(e) => setAffiliateUrl(e.target.value)}
              placeholder="https://shopee.vn/... hoặc link TikTok Shop"
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid items-center gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 px-3 py-2.5 text-xs font-semibold text-violet-700 hover:bg-violet-50">
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>{imageUrl ? "Đổi ảnh mẫu" : "Tải ảnh mẫu (R2)"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadImage(file);
                }}
              />
            </label>
            {imageUrl && (
              <div className="mt-2 flex items-center gap-2">
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="h-12 w-12 rounded-lg border border-zinc-200 object-cover"
                />
                <span className="text-[11px] text-emerald-700">Đã tải ảnh lên R2</span>
              </div>
            )}
          </div>
          <div className="md:col-span-6">
            <label className="mb-1 block text-xs font-semibold text-zinc-600">
              English Visual Lock (để trống = AI tự phân tích 1 lần duy nhất)
            </label>
            <input
              type="text"
              value={englishVisualLock}
              onChange={(e) => setEnglishVisualLock(e.target.value)}
              placeholder="Để trống để AI tự viết mô tả khóa hình ảnh tiếng Anh từ ảnh mẫu..."
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="md:col-span-2 md:self-end">
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{saving ? "Đang lưu..." : "Lưu tủ đồ"}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Filter Pills */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSlotFilter("all")}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              slotFilter === "all"
                ? "bg-zinc-900 text-white"
                : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            Tất cả ({items.length})
          </button>
          {SLOT_OPTIONS.map((opt) => {
            const count = items.filter((i) => i.slot === opt.id).length;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSlotFilter(opt.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  slotFilter === opt.id
                    ? "bg-violet-600 text-white"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                {opt.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Usage Status Filter (Đã dùng / Chưa dùng làm video) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold text-zinc-500">
            Trạng thái video:
          </span>
          <button
            type="button"
            onClick={() => setUsageFilter("all")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              usageFilter === "all"
                ? "bg-zinc-800 text-white"
                : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            Tất cả ({slotFiltered.length})
          </button>
          <button
            type="button"
            onClick={() => setUsageFilter("unused")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              usageFilter === "unused"
                ? "bg-amber-500 text-white"
                : "border border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/70"
            }`}
          >
            Chưa dùng ({unusedCountInSlot})
          </button>
          <button
            type="button"
            onClick={() => setUsageFilter("used")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
              usageFilter === "used"
                ? "bg-emerald-600 text-white"
                : "border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70"
            }`}
          >
            Đã dùng ({usedCountInSlot})
          </button>
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))
            }
            title="Đổi thứ tự hiển thị giữa Mới nhất và Cũ nhất"
            className="ml-auto inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-50"
          >
            <ArrowUpDown className="h-3 w-3 text-violet-600" />
            <span>{sortOrder === "newest" ? "Mới nhất" : "Cũ nhất"}</span>
          </button>
        </div>
      </div>

      {/* Wardrobe List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-zinc-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Đang tải Tủ đồ của Xu...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-14 text-center text-sm text-zinc-500">
          Chưa có món đồ nào trong nhóm này. Hãy thêm vài món Xu hay phối để tự khớp cho các chiến dịch sau!
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-start gap-3">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-20 w-20 shrink-0 rounded-xl border border-zinc-200 object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400">
                    <Shirt className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="rounded bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700 uppercase">
                      {SLOT_OPTIONS.find((s) => s.id === item.slot)?.label || item.slot}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {item.priceNote && (
                        <span className="text-[11px] font-semibold text-zinc-600">
                          {item.priceNote}
                        </span>
                      )}
                      {(item.usedCampaignCount ?? 0) > 0 && (
                        <span
                          title={
                            item.usedCampaigns?.length
                              ? `Đã dùng trong: ${item.usedCampaigns.map((c) => c.name).join(" • ")}`
                              : "Đã được dùng làm video"
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>
                            Đã dùng
                            {(item.usedCampaignCount ?? 0) > 1
                              ? ` (${item.usedCampaignCount})`
                              : ""}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  <h3 className="line-clamp-2 text-sm font-bold text-zinc-900">
                    {item.name}
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {item.colorTags.map((t, idx) => (
                      <span
                        key={`c-${idx}`}
                        className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-600"
                      >
                        {t}
                      </span>
                    ))}
                    {item.styleTags.map((t, idx) => (
                      <span
                        key={`s-${idx}`}
                        className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <p className="line-clamp-2 rounded-lg bg-zinc-50 p-2 text-[11px] text-zinc-600">
                <strong className="text-zinc-800">Visual Lock:</strong>{" "}
                {item.englishVisualLock}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2 text-xs">
                {item.affiliateUrl ? (
                  <a
                    href={item.affiliateUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
                  >
                    <span>Link Affiliate</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-[11px] text-zinc-400">Chưa gắn link</span>
                )}
                <div className="flex items-center gap-1.5">
                  {item.imageUrl && (
                    <button
                      type="button"
                      disabled={splittingId !== null}
                      onClick={() => handleAnalyzeFullSet(item.id)}
                      title="AI Vision đọc lại nguyên cả set đồ từ đầu đến chân (hoặc tự tách 2-6 Look nếu ảnh ghép nhiều set)"
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-60"
                    >
                      {splittingId === item.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      <span>
                        {splittingId === item.id ? "Đang tách..." : "AI Tách / Khóa Set"}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                    <span>Xóa</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
