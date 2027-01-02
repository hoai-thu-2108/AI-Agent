"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  Flower2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from "lucide-react";
import {
  DECOR_ACTOR_MODES,
  DECOR_FLOWER_STYLE_MODES,
  DECOR_ROOM_STYLES,
  DECOR_SUB_NICHES,
  DECOR_SUB_NICHE_LIST,
  DECOR_VIDEO_ENGINES,
  DECOR_VIDEO_ENGINE_LIST,
  normalizeDecorVideoEngine,
  resolveDecorConfig,
} from "@/lib/decor-blueprints";
import { GROK_MAX_PROMPT_CHARS } from "@/lib/ai/skills/decor-reverse-keyframe.skill";
import { copyToClipboard, triggerDownload, uploadFileToServer } from "@/lib/utils";
import {
  detectMarketplacePlatform,
  type DecorActorMode,
  type DecorFlowerStyleMode,
  type DecorKeyframeSlot,
  type DecorQaReport,
  type DecorRoomStyleId,
  type DecorSubNiche,
  type DecorVideoEngine,
  type ProductAnalysis,
  type SceneAsset,
  type StylingAccessoryItem,
  type VideoBriefScene,
} from "@/types/agent";

interface DecorProductLite {
  id: number;
  name: string;
  price?: string | null;
  sourceUrl?: string | null;
  imageUrls: string[];
  stylingItems: StylingAccessoryItem[];
  analysis: ProductAnalysis | null;
}

interface DecorBriefLite {
  id: number;
  hook3s: string;
  cta: string;
  voiceoverScript?: string | null;
  status: "draft" | "approved";
  scenes: VideoBriefScene[];
}

interface DecorAssetLite {
  id: number;
  imagesApproved: boolean;
  sceneAssets: SceneAsset[];
  voiceoverAudioUrl?: string | null;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * STEP 1: Sản phẩm chính + Ảnh dáng hoa mẫu + Phụ kiện Affiliate
 * ──────────────────────────────────────────────────────────────────────────── */
export function DecorStep1ProductPanel(props: {
  product: DecorProductLite;
  onUpdated: (data: {
    product?: DecorProductLite;
    brief?: DecorBriefLite | null;
    asset?: DecorAssetLite | null;
  }) => void;
  onNextStep: () => void;
}) {
  const cfg = resolveDecorConfig(props.product.analysis);
  const [name, setName] = useState(props.product.name);
  const [price, setPrice] = useState(props.product.price || "");
  const [sourceUrl, setSourceUrl] = useState(props.product.sourceUrl || "");
  const [englishLock, setEnglishLock] = useState(
    props.product.analysis?.englishProductLockPrompt || ""
  );
  const [stylingItems, setStylingItems] = useState<StylingAccessoryItem[]>(
    props.product.stylingItems ?? []
  );
  const [imageUrls, setImageUrls] = useState<string[]>(props.product.imageUrls ?? []);
  const [flowerRefImageUrl, setFlowerRefImageUrl] = useState<string | null>(
    cfg.flowerRefImageUrl || null
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSave = async (goNext = false) => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/products/decor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: props.product.id,
          name,
          price: price || null,
          sourceUrl: sourceUrl || null,
          imageUrls,
          stylingItems: stylingItems.filter((s) => s.name.trim()),
          englishProductLockPrompt: englishLock,
          decorConfig: { flowerRefImageUrl },
          rebuildSlotPrompts: true,
          approveSpec: goNext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu thất bại.");
      props.onUpdated(data);
      setMsg("Đã lưu sản phẩm & cập nhật lại Prompt Keyframe!");
      if (goNext) props.onNextStep();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Lỗi lưu dữ liệu.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-[#16132b] p-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
            <Flower2 className="h-3.5 w-3.5" /> Decor &amp; Cắm Hoa · Faceless Studio
          </span>
          <h3 className="mt-1 text-base font-bold">
            Bước 1 · Sản phẩm chính &amp; Link Phụ kiện Affiliate
          </h3>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            {saving ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(true)}
            className="rounded-xl bg-emerald-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            Lưu &amp; Sang Bước 2 →
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold text-slate-300">
            Tên sản phẩm chính
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
          />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Giá tham khảo
              </label>
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Link Affiliate sản phẩm chính
              </label>
              <input
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://shopee.vn/..."
                className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              English Product Lock (Khóa dáng &amp; chất liệu 100%)
            </label>
            <textarea
              rows={3}
              value={englishLock}
              onChange={(e) => setEnglishLock(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black/30 p-2.5 text-xs text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Ảnh sản phẩm chính (dùng làm ref khóa dáng bình/đồ)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {imageUrls.map((url, idx) => (
                <div
                  key={url}
                  className="relative h-20 w-20 overflow-hidden rounded-xl border border-white/15"
                >
                  <img src={url} alt={`SP ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setImageUrls((prev) => prev.filter((u) => u !== url))
                    }
                    className="absolute right-1 top-1 rounded bg-black/70 p-0.5 text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <label className="inline-flex h-20 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-emerald-400/40 bg-emerald-500/10 px-3 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20">
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span className="mt-1">Tải ảnh</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setUploading(true);
                    try {
                      const u = await uploadFileToServer(f, "products");
                      setImageUrls((prev) => [u, ...prev]);
                    } finally {
                      setUploading(false);
                      e.currentTarget.value = "";
                    }
                  }}
                />
              </label>
            </div>
          </div>

          {(cfg.subNiche === "flower_vase" ||
            cfg.subNiche === "tet_table_tray" ||
            cfg.subNiche === "tet_tower_diy") && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-200">
                  {cfg.subNiche === "tet_tower_diy"
                    ? "Ảnh dáng tháp bánh kẹo / nước ngọt mong muốn (Ảnh phải · tùy chọn)"
                    : cfg.subNiche === "tet_table_tray"
                      ? "Ảnh dáng mâm ngũ quả / khay mứt mẫu (Ảnh phải · tùy chọn)"
                      : "Ảnh dáng hoa mẫu (tùy chọn cho chế độ Ghép 2 ảnh)"}
                </span>
                <div className="flex items-center gap-1.5">
                  {flowerRefImageUrl && (
                    <button
                      type="button"
                      onClick={() => setFlowerRefImageUrl(null)}
                      className="rounded-lg bg-rose-500/25 px-2 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/35"
                    >
                      Xóa
                    </button>
                  )}
                  <label className="cursor-pointer rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-black">
                    {flowerRefImageUrl ? "Đổi ảnh mẫu" : "Tải ảnh mẫu"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setUploading(true);
                        try {
                          const u = await uploadFileToServer(f, "products");
                          setFlowerRefImageUrl(u);
                        } finally {
                          setUploading(false);
                          e.currentTarget.value = "";
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              {flowerRefImageUrl ? (
                <img
                  src={flowerRefImageUrl}
                  alt="Style Ref"
                  className="h-24 w-24 rounded-lg border border-white/20 object-cover"
                />
              ) : (
                <p className="text-[11px] text-amber-100/75">
                  {cfg.subNiche === "tet_tower_diy"
                    ? "Tải ảnh dáng tháp bánh kẹo / nước ngọt mẫu bạn thích để AI ghép đúng set phụ kiện của bạn theo bố cục tháp đó (nhớ bấm Lưu thay đổi)."
                    : cfg.subNiche === "tet_table_tray"
                      ? "Tải ảnh mâm ngũ quả / khay mứt mẫu bạn thích để AI ghép đúng dáng bày trí đó lên chiếc khay/đĩa của bạn (nhớ bấm Lưu thay đổi)."
                      : "Nếu muốn ghép dáng cắm từ 1 ảnh bình hoa đẹp khác vào bình của bạn, tải ảnh mẫu tại đây."}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Affiliate Accessories */}
      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-200">
            Phụ kiện gắn thêm vào Facebook First Comment (Cành hoa, đế gỗ, đèn led...)
          </span>
          <button
            type="button"
            onClick={() =>
              setStylingItems((prev) => [
                ...prev,
                {
                  id: `decor_acc_${Date.now()}`,
                  slot: "accessory",
                  name: "",
                  englishVisualLock: "",
                  searchKeyword: "",
                  platform: "shopee",
                  affiliateUrl: "",
                },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
          >
            <Plus className="h-3.5 w-3.5" /> Thêm phụ kiện
          </button>
        </div>
        <div className="space-y-2">
          {stylingItems.map((item) => (
            <div key={item.id} className="flex flex-wrap gap-2">
              <input
                value={item.name}
                onChange={(e) =>
                  setStylingItems((prev) =>
                    prev.map((x) =>
                      x.id === item.id
                        ? {
                            ...x,
                            name: e.target.value,
                            englishVisualLock: e.target.value,
                            searchKeyword: e.target.value,
                          }
                        : x
                    )
                  )
                }
                placeholder="Tên phụ kiện (VD: Cành đào đông đỏ)"
                className="w-48 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                value={item.affiliateUrl || ""}
                onChange={(e) =>
                  setStylingItems((prev) =>
                    prev.map((x) =>
                      x.id === item.id
                        ? {
                            ...x,
                            affiliateUrl: e.target.value,
                            platform: detectMarketplacePlatform(e.target.value),
                          }
                        : x
                    )
                  )
                }
                placeholder="Link Shopee / TikTok Affiliate..."
                className="flex-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={() =>
                  setStylingItems((prev) => prev.filter((x) => x.id !== item.id))
                }
                className="rounded-lg bg-rose-500/20 px-2.5 text-rose-300 hover:bg-rose-500/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
 * STEP 2: Cấu hình Decor + Kịch bản + Duyệt Brief
 * ──────────────────────────────────────────────────────────────────────────── */
export function DecorStep2ConfigPanel(props: {
  product: DecorProductLite;
  brief: DecorBriefLite;
  onUpdated: (data: {
    product?: DecorProductLite;
    brief?: DecorBriefLite | null;
    asset?: DecorAssetLite | null;
  }) => void;
  onApproveBrief: () => Promise<void>;
  approvingBrief: boolean;
}) {
  const cfg = resolveDecorConfig(props.product.analysis);
  const [subNiche, setSubNiche] = useState<DecorSubNiche>(cfg.subNiche);
  const [flowerStyleMode, setFlowerStyleMode] = useState<DecorFlowerStyleMode>(
    cfg.flowerStyleMode || "auto_from_vase"
  );
  const [roomStyleId, setRoomStyleId] = useState<DecorRoomStyleId>(cfg.roomStyleId);
  const [actorMode, setActorMode] = useState<DecorActorMode>(cfg.actorMode);
  const [videoEngine, setVideoEngine] = useState<DecorVideoEngine>(
    normalizeDecorVideoEngine(cfg.videoEngine)
  );
  const [decorThemeNote, setDecorThemeNote] = useState(cfg.decorThemeNote || "");
  const [hook3s, setHook3s] = useState(props.brief.hook3s || "");
  const [cta, setCta] = useState(props.brief.cta || "");
  const [voiceoverScript, setVoiceoverScript] = useState(
    props.brief.voiceoverScript || ""
  );
  const [saving, setSaving] = useState(false);
  const [regeneratingCopy, setRegeneratingCopy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleRegenerateCopy = async () => {
    setRegeneratingCopy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/products/decor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: props.product.id,
          briefId: props.brief.id,
          decorConfig: {
            subNiche,
            flowerStyleMode,
            roomStyleId,
            actorMode,
            videoEngine,
            decorThemeNote: decorThemeNote.trim() || null,
          },
          regenerateCopy: true,
          rebuildSlotPrompts: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Viết lại Hook & Lời thoại thất bại.");
      if (data.brief) {
        setHook3s(data.brief.hook3s || "");
        setCta(data.brief.cta || "");
        setVoiceoverScript(data.brief.voiceoverScript || "");
      }
      props.onUpdated(data);
      setMsg("Đã viết lại Hook, Lời thoại & CTA theo văn phong hướng dẫn tự nhiên!");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Lỗi viết lại lời thoại.");
    } finally {
      setRegeneratingCopy(false);
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/products/decor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: props.product.id,
          briefId: props.brief.id,
          decorConfig: {
            subNiche,
            flowerStyleMode,
            roomStyleId,
            actorMode,
            videoEngine,
            decorThemeNote: decorThemeNote.trim() || null,
          },
          hook3s,
          cta,
          voiceoverScript,
          rebuildSlotPrompts: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu cấu hình thất bại.");
      props.onUpdated(data);
      setMsg("Đã lưu cấu hình & tái tạo bộ Prompt Keyframe Bước 3!");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Lỗi lưu cấu hình.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-[#16132b] p-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-base font-bold">
            Bước 2 · Cấu hình Kịch bản, Engine &amp; Lời thoại
          </h3>
          <p className="text-xs text-slate-300">
            Chế độ Faceless độc lập ·{" "}
            {DECOR_VIDEO_ENGINES[normalizeDecorVideoEngine(videoEngine)].labelVi}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={regeneratingCopy || saving}
            onClick={() => void handleRegenerateCopy()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600/80 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            {regeneratingCopy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Viết lại Hook &amp; Lời thoại
          </button>
          <button
            type="button"
            disabled={saving || regeneratingCopy}
            onClick={() => void handleSaveConfig()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Lưu &amp; Cập nhật Prompt Ảnh
          </button>
          <button
            type="button"
            disabled={props.approvingBrief || saving}
            onClick={async () => {
              await handleSaveConfig();
              await props.onApproveBrief();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {props.approvingBrief ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {props.brief.status === "approved"
              ? "Đã duyệt · Sang Bước 3 →"
              : "Duyệt Brief & Sang Bước 3 →"}
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Nhóm Decor
          </label>
          <select
            value={subNiche}
            onChange={(e) => setSubNiche(e.target.value as DecorSubNiche)}
            className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white"
          >
            {DECOR_SUB_NICHE_LIST.map((n) => (
              <option key={n.id} value={n.id}>
                {n.titleVi}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Engine Video
          </label>
          <select
            value={normalizeDecorVideoEngine(videoEngine)}
            onChange={(e) => setVideoEngine(e.target.value as DecorVideoEngine)}
            className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white"
          >
            {DECOR_VIDEO_ENGINE_LIST.map((meta) => (
              <option key={meta.id} value={meta.id}>
                {meta.labelVi}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Nhân vật (Faceless)
          </label>
          <select
            value={actorMode}
            onChange={(e) => setActorMode(e.target.value as DecorActorMode)}
            className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white"
          >
            {DECOR_ACTOR_MODES.map((a) => (
              <option key={a.id} value={a.id}>
                {a.labelVi}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Bối cảnh phòng
          </label>
          <select
            value={roomStyleId}
            onChange={(e) => setRoomStyleId(e.target.value as DecorRoomStyleId)}
            className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white"
          >
            {DECOR_ROOM_STYLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.labelVi}
              </option>
            ))}
          </select>
        </div>

        {subNiche === "flower_vase" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Kiểu ảnh cắm hoa
            </label>
            <select
              value={flowerStyleMode}
              onChange={(e) =>
                setFlowerStyleMode(e.target.value as DecorFlowerStyleMode)
              }
              className="w-full rounded-xl border border-white/15 bg-[#1d1836] px-3 py-2 text-xs text-white"
            >
              {DECOR_FLOWER_STYLE_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.labelVi}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Mô tả hoa / đồ phối mong muốn
          </label>
          <input
            value={decorThemeNote}
            onChange={(e) => setDecorThemeNote(e.target.value)}
            placeholder={DECOR_SUB_NICHES[subNiche].defaultThemePlaceholderVi}
            className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Hook 3 giây đầu (Text Hook / Mở lời)
          </label>
          <input
            value={hook3s}
            onChange={(e) => setHook3s(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
          />
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-300">
            Lời thoại Voiceover tiếng Việt (
            {normalizeDecorVideoEngine(videoEngine) === "veo_1x8s"
              ? "18–22 từ · Nhúng trực tiếp vào 1 clip Veo 3.1 (8s)"
              : normalizeDecorVideoEngine(videoEngine) === "gemini_10s"
                ? "Khuyên dùng 30–36 từ · Nhúng thẳng vào prompt Gemini 10s"
                : normalizeDecorVideoEngine(videoEngine) === "veo_4_storyboard"
                  ? "45–55 từ · Tự chia đều vào 4 cảnh Storyboard (3s · 5s · 6s · 4s)"
                  : "34–40 từ · Tự chia đều & nhúng trực tiếp vào prompt Veo 3.1 (giọng nữ ấm áp đồng nhất 2 cảnh)"}
            )
          </label>
          <span className="text-[11px] text-emerald-300">
            {voiceoverScript.trim()
              ? `${voiceoverScript.trim().split(/\s+/).length} từ`
              : "0 từ"}
          </span>
        </div>
        <textarea
          rows={3}
          value={voiceoverScript}
          onChange={(e) => setVoiceoverScript(e.target.value)}
          className="w-full rounded-xl border border-white/15 bg-black/30 p-3 text-xs text-white"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-300">
          CTA (Kêu gọi Lưu / Share &amp; Link bình luận đầu)
        </label>
        <input
          value={cta}
          onChange={(e) => setCta(e.target.value)}
          className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white"
        />
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
 * STEP 3: Keyframe Studio (2 hoặc 3 slot tự map SC-01/SC-02) + Vision QA Decor
 * ──────────────────────────────────────────────────────────────────────────── */
export function DecorStep3KeyframesPanel(props: {
  product: DecorProductLite;
  brief: DecorBriefLite;
  asset: DecorAssetLite | null;
  onUpdated: (data: {
    product?: DecorProductLite;
    brief?: DecorBriefLite | null;
    asset?: DecorAssetLite | null;
  }) => void;
  onApproveImages: () => Promise<void>;
  approvingImages: boolean;
  onSyncExtension: (mode: "images" | "video") => void;
}) {
  const cfg = resolveDecorConfig(props.product.analysis);
  const engine = normalizeDecorVideoEngine(cfg.videoEngine);
  const slots = cfg.keyframeSlots ?? [];

  // Display in recommended creation order so user never gets confused
  // - Gemini 10s (flower): 1 (Empty Vase) -> 2 (Final)
  // - Gemini 10s (other): 2 (Final) -> 1 (Empty)
  // - Veo 2x8s & Veo 4-Scene Storyboard: Reverse (Final -> ... -> 1)
  const orderedSlots: DecorKeyframeSlot[] =
    engine === "gemini_10s"
      ? cfg.subNiche === "flower_vase"
        ? [...slots].sort((a, b) => a.slotNumber - b.slotNumber) // 1 -> 2
        : [...slots].sort((a, b) => b.slotNumber - a.slotNumber) // 2 -> 1
      : [...slots].sort((a, b) => b.slotNumber - a.slotNumber); // Reverse 5->4->3->2->1 or 3->2->1

  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [runningQa, setRunningQa] = useState(false);
  const [qaReport, setQaReport] = useState<DecorQaReport | null>(
    cfg.decorQaReport || null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const uploadedCount = slots.filter((s) => Boolean(s.imageUrl)).length;
  const allUploaded = slots.length > 0 && uploadedCount === slots.length;

  const handleUploadSlot = async (
    slotNumber: 1 | 2 | 3 | 4 | 5,
    file: File
  ) => {
    setUploadingSlot(slotNumber);
    setStatusMsg(null);
    try {
      const url = await uploadFileToServer(file, "angles");
      const res = await fetch("/api/products/decor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: props.product.id,
          briefId: props.brief.id,
          slotImageUpdate: { slotNumber, imageUrl: url },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu ảnh keyframe thất bại.");
      props.onUpdated(data);
      setQaReport(null);
      setStatusMsg(
        `Đã lưu Ảnh ${slotNumber} & tự động đồng bộ cặp Start→End sang Bước 4!`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Upload ảnh thất bại.");
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRunVisionQa = async () => {
    setRunningQa(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/producer/decor-qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: props.product.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Vision QA Decor thất bại.");
      setQaReport(data.qaReport);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Lỗi Vision QA.");
    } finally {
      setRunningQa(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-[#16132b] p-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-base font-bold">
            Bước 3 · Bộ ảnh Keyframe ({slots.length} ảnh ·{" "}
            {engine === "gemini_10s" || engine === "veo_1x8s"
              ? "Tự map SC-01: Ảnh 1 → Ảnh 2"
              : engine === "veo_4_storyboard"
                ? "Tự map 4 cảnh: 1→2 · 2→3 · 3→4 · 4→5"
                : "Tự map SC-01: 1→2 & SC-02: 2→3"}
            )
          </h3>
          <p className="text-xs text-slate-300">
            {engine === "veo_1x8s"
              ? "Reverse 2→1 (Veo 1×8s): Tạo Ảnh 2 (Thành phẩm 100%) trước → dùng prompt xóa ngược giữ nguyên khay/bình trống ra Ảnh 1, rồi render 1 clip 8s."
              : engine === "gemini_10s" && cfg.subNiche === "flower_vase"
                ? "Chuẩn Gemini 10s (hoa đơn giản): Chỉ cần đúng 2 ảnh — Ảnh 1 (Bình trống) và Ảnh 2 (Thành phẩm)."
                : engine === "gemini_10s"
                  ? "Reverse 2→1 (Gemini 10s): Tạo Ảnh 2 (Thành phẩm) trước → xóa ngược giữ nguyên khay/nền trống ra Ảnh 1."
                  : engine === "veo_4_storyboard"
                    ? "Storyboard 4 bước (Reverse 5→4→3→2→1): Tạo Ảnh 5 (Thành phẩm) trước → xóa ngược từng lớp (Hoa chính → Khung lá → Xốp → Bình trống) để giữ góc máy tripod 100%."
                    : cfg.subNiche === "flower_vase"
                      ? "Reverse 3→2→1: Tạo Ảnh 3 (Thành phẩm 100%) trước → xóa bớt ra Ảnh 2 (Khung lá & 1–3 cành chủ đạo) → xóa sạch ra Ảnh 1 (Bàn trống)."
                      : "Chiến lược Reverse 3→2→1: Tạo Ảnh Thành phẩm trước → dùng prompt xóa ngược để giữ góc máy tripod 100%."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => props.onSyncExtension("images")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500/25 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/35"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Gửi Extension (Tạo Ảnh)
          </button>
          <button
            type="button"
            disabled={runningQa || uploadedCount < 2}
            onClick={() => void handleRunVisionQa()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
          >
            {runningQa ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Chấm Vision QA Decor
          </button>
          <button
            type="button"
            disabled={props.approvingImages || !allUploaded}
            onClick={() => void props.onApproveImages()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            {props.approvingImages ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            Duyệt bộ ảnh &amp; Sang Bước 4 →
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Keyframe Slot Cards in Recommended Creation Order */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {orderedSlots.map((slot, stepIdx) => (
          <div
            key={slot.slotNumber}
            className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/25 p-3.5"
          >
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  Thứ tự tạo #{stepIdx + 1}
                </span>
                <span className="text-[11px] font-semibold text-slate-300">
                  Slot {slot.slotNumber}
                </span>
              </div>
              <div className="text-xs font-bold text-white">{slot.labelVi}</div>

              {/* Preview Box */}
              <div className="mt-2.5 flex aspect-[9/16] max-h-64 w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/40">
                {slot.imageUrl ? (
                  <img
                    src={slot.imageUrl}
                    alt={slot.labelVi}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="px-4 text-center text-[11px] text-slate-400">
                    Chưa có ảnh · Copy prompt bên dưới tạo ở Gemini/Whisk rồi tải lên đây
                  </span>
                )}
              </div>

              {/* Prompt Preview */}
              <div className="mt-2.5 rounded-xl border border-white/10 bg-white/5 p-2 text-[11px] text-slate-200">
                <div className="line-clamp-4 whitespace-pre-wrap">{slot.promptVi}</div>
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void copyToClipboard(slot.promptVi);
                    setCopiedKey(`vi_${slot.slotNumber}`);
                    setTimeout(() => setCopiedKey(null), 1800);
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-violet-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-500"
                >
                  {copiedKey === `vi_${slot.slotNumber}` ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <ClipboardCopy className="h-3 w-3" />
                  )}
                  Copy Prompt VN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void copyToClipboard(slot.promptEn);
                    setCopiedKey(`en_${slot.slotNumber}`);
                    setTimeout(() => setCopiedKey(null), 1800);
                  }}
                  className="flex items-center justify-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/20"
                >
                  {copiedKey === `en_${slot.slotNumber}` ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <ClipboardCopy className="h-3 w-3" />
                  )}
                  EN
                </button>
              </div>

              <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25">
                {uploadingSlot === slot.slotNumber ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {slot.imageUrl ? "Thay ảnh khác" : `Tải lên Ảnh ${slot.slotNumber}`}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadSlot(slot.slotNumber, f);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      {/* Vision QA Decor Report */}
      {qaReport && (
        <div
          className={`rounded-2xl border p-4 ${
            qaReport.passed
              ? "border-emerald-400/40 bg-emerald-500/10"
              : "border-amber-400/40 bg-amber-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold">
              Vision QA Decor: {qaReport.overallScore}/100 ·{" "}
              {qaReport.passed ? "ĐẠT CHUẨN QUAY VIDEO" : "CẦN CHỈNH LẠI ẢNH"}
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-lg bg-black/30 px-2 py-0.5">
                Khóa dáng SP: <b>{qaReport.productLockScore}</b>
              </span>
              <span className="rounded-lg bg-black/30 px-2 py-0.5">
                Khóa Tripod: <b>{qaReport.tripodLockScore}</b>
              </span>
              <span className="rounded-lg bg-black/30 px-2 py-0.5">
                Miệng bình / Thực tế: <b>{qaReport.realismMouthScore}</b>
              </span>
              <span className="rounded-lg bg-black/30 px-2 py-0.5">
                An toàn chữ: <b>{qaReport.textSafetyScore}</b>
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-200">{qaReport.verdict}</p>
          {qaReport.issues.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-200">
              {qaReport.issues.map((iss, i) => (
                <li key={i}>{iss}</li>
              ))}
            </ul>
          )}
          {qaReport.fixPrompt && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-black/30 p-2 text-xs text-slate-200">
              <span className="flex-1">Gợi ý sửa: {qaReport.fixPrompt}</span>
              <button
                type="button"
                onClick={() => void copyToClipboard(qaReport.fixPrompt || "")}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/20"
              >
                Copy lệnh sửa
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
 * STEP 4: Thuần Prompt Veo 3.1 / Grok 15s + Extension + Tải Edge TTS MP3 rời
 * (KHÔNG dùng Auto-Edit / VisualEditorStudio.tsx)
 * ──────────────────────────────────────────────────────────────────────────── */
export function DecorStep4VideoPanel(props: {
  product: DecorProductLite;
  brief: DecorBriefLite;
  asset: DecorAssetLite | null;
  onBriefUpdated: (brief: DecorBriefLite) => void;
  onAssetUpdated: (asset: DecorAssetLite) => void;
  onSyncExtension: (mode: "images" | "video") => void;
  onNextStep: () => void;
}) {
  const cfg = resolveDecorConfig(props.product.analysis);
  const engine = normalizeDecorVideoEngine(cfg.videoEngine);
  const isGemini10 = engine === "gemini_10s";
  const [generatingScene, setGeneratingScene] = useState<number | null>(null);
  const [updatingDurScene, setUpdatingDurScene] = useState<number | null>(null);
  const [uploadingVideoScene, setUploadingVideoScene] = useState<number | null>(
    null
  );
  const [copiedScene, setCopiedScene] = useState<number | null>(null);
  const [observedMap, setObservedMap] = useState<Record<number, string>>({});
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(
    props.asset?.voiceoverAudioUrl || null
  );
  const [error, setError] = useState<string | null>(null);

  const handleGenerateVisionPrompt = async (
    sceneNumber: number,
    forceRegenerate = true
  ) => {
    setGeneratingScene(sceneNumber);
    setError(null);
    try {
      const res = await fetch("/api/producer/vision-video-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: props.brief.id,
          sceneNumber,
          forceRegenerate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Tạo prompt video thất bại.");
      if (data.brief) props.onBriefUpdated(data.brief);
      if (data.observedStartFrameVi) {
        setObservedMap((prev) => ({
          ...prev,
          [sceneNumber]: data.observedStartFrameVi,
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi Agent 04v.");
    } finally {
      setGeneratingScene(null);
    }
  };

  const handleUpdateSceneDuration = async (
    sceneNumber: number,
    durationSec: number
  ) => {
    setUpdatingDurScene(sceneNumber);
    setError(null);
    try {
      const res = await fetch("/api/products/decor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: props.product.id,
          briefId: props.brief.id,
          sceneDurationUpdate: { sceneNumber, durationSec },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cập nhật thời lượng cảnh thất bại.");
      if (data.brief) props.onBriefUpdated(data.brief);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi đổi thời lượng.");
    } finally {
      setUpdatingDurScene(null);
    }
  };

  const handleUploadSceneVideo = async (sceneNumber: number, file: File) => {
    setUploadingVideoScene(sceneNumber);
    setError(null);
    try {
      const videoUrl = await uploadFileToServer(file, "videos");
      const res = await fetch("/api/products/decor", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: props.product.id,
          briefId: props.brief.id,
          sceneVideoUpdate: { sceneNumber, videoUrl },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu video MP4 thất bại.");
      if (data.asset) props.onAssetUpdated(data.asset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload video MP4 thất bại.");
    } finally {
      setUploadingVideoScene(null);
    }
  };

  const handleGenerateEdgeTts = async () => {
    const scriptText = (props.brief.voiceoverScript || "").trim();
    if (!scriptText) {
      setError("Chưa có lời thoại ở Bước 2 để tạo giọng đọc Edge TTS.");
      return;
    }
    setTtsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/producer/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: props.brief.id,
          text: scriptText,
          voice: "vi-VN-HoaiMyNeural",
          rate: "+5%",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Tạo giọng đọc MP3 thất bại.");
      const nextAsset = data.videoAsset ?? data.asset ?? null;
      const nextUrl =
        nextAsset?.voiceoverAudioUrl || data.audioUrl || null;
      if (nextUrl) setTtsAudioUrl(nextUrl);
      if (nextAsset) props.onAssetUpdated(nextAsset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi Edge TTS.");
    } finally {
      setTtsLoading(false);
    }
  };

  const saMap = new Map(
    (props.asset?.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
  );

  return (
    <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-[#16132b] p-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-base font-bold">
            Bước 4 · Prompt Video ({DECOR_VIDEO_ENGINES[engine].shortLabelVi}) &amp; Edge TTS rời
          </h3>
          <p className="text-xs text-slate-300">
            Agent 04v nhìn trực tiếp cặp ảnh Start + End để viết thao tác cắm từng cành &amp; Object Permanence · Ghép nhanh trên CapCut.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => props.onSyncExtension("video")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500/25 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/35"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Gửi Extension (Start + End)
          </button>
          <button
            type="button"
            onClick={props.onNextStep}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            Sang Bước 5 (Caption FB) →
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Scene Cards with Start + End thumbnails & Vision Prompt */}
      <div className="space-y-4">
        {props.brief.scenes.map((sc) => {
          const sa = saMap.get(sc.sceneNumber);
          const promptText = sc.veoVideoPrompt || "";
          const charCount = promptText.length;
          const overGrokCap = isGemini10 && charCount > GROK_MAX_PROMPT_CHARS;

          return (
            <div
              key={sc.sceneNumber}
              className="rounded-2xl border border-white/10 bg-black/25 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-bold text-violet-200">
                      {isGemini10 ? "GEMINI-10S" : `SC-0${sc.sceneNumber}`} · {sc.durationSec}s
                    </span>
                    {!isGemini10 && (
                      <select
                        value={sc.durationSec}
                        disabled={updatingDurScene === sc.sceneNumber}
                        onChange={(e) =>
                          void handleUpdateSceneDuration(
                            sc.sceneNumber,
                            Number(e.target.value)
                          )
                        }
                        title="Chọn thời lượng cảnh trên Veo 3 (3s–15s)"
                        className="rounded-lg border border-white/15 bg-[#1d1836] px-2 py-0.5 text-[11px] font-semibold text-emerald-200 focus:border-emerald-400 focus:outline-none"
                      >
                        {[3, 4, 5, 6, 7, 8, 10, 12, 15].map((sec) => (
                          <option key={sec} value={sec}>
                            {sec} giây
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <h4 className="mt-1 text-sm font-bold text-white">{sc.title}</h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={generatingScene === sc.sceneNumber}
                    onClick={() =>
                      void handleGenerateVisionPrompt(sc.sceneNumber, true)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50"
                  >
                    {generatingScene === sc.sceneNumber ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    {promptText
                      ? "Viết lại Prompt (Agent 04v)"
                      : "Tạo Prompt từ cặp Start+End"}
                  </button>
                  {promptText && (
                    <button
                      type="button"
                      onClick={() => {
                        void copyToClipboard(promptText);
                        setCopiedScene(sc.sceneNumber);
                        setTimeout(() => setCopiedScene(null), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      {copiedScene === sc.sceneNumber ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <ClipboardCopy className="h-3.5 w-3.5" />
                      )}
                      Copy Prompt ({charCount.toLocaleString()} ký tự)
                    </button>
                  )}
                </div>
              </div>

              {/* Start + End Frame Pair Preview */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-2">
                  {sa?.angleImageUrl ? (
                    <img
                      src={sa.angleImageUrl}
                      alt="Start Frame"
                      className="h-20 w-12 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-12 items-center justify-center rounded-lg bg-black/40 text-[10px] text-slate-400">
                      Thiếu
                    </div>
                  )}
                  <div className="text-[11px]">
                    <div className="font-bold text-emerald-300">Start Frame</div>
                    {sa?.angleImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            sa.angleImageUrl!,
                            isGemini10 || props.brief.scenes.length <= 1
                              ? `${props.product.id}_start_frame.jpg`
                              : `${props.product.id}_start_frame_SC0${sc.sceneNumber}.jpg`
                          )
                        }
                        className="mt-1 inline-flex items-center gap-1 text-slate-200 underline hover:text-white"
                      >
                        <Download className="h-3 w-3" /> Tải ảnh 1
                      </button>
                    )}
                  </div>
                </div>

                <span className="text-sm font-bold text-slate-400">→</span>

                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-2">
                  {sa?.endImageUrl ? (
                    <img
                      src={sa.endImageUrl}
                      alt="End Frame"
                      className="h-20 w-12 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-12 items-center justify-center rounded-lg bg-black/40 text-[10px] text-slate-400">
                      Thiếu
                    </div>
                  )}
                  <div className="text-[11px]">
                    <div className="font-bold text-amber-300">End Frame</div>
                    {sa?.endImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            sa.endImageUrl!,
                            isGemini10 || props.brief.scenes.length <= 1
                              ? `${props.product.id}_end_frame.jpg`
                              : `${props.product.id}_end_frame_SC0${sc.sceneNumber}.jpg`
                          )
                        }
                        className="mt-1 inline-flex items-center gap-1 text-slate-200 underline hover:text-white"
                      >
                        <Download className="h-3 w-3" /> Tải ảnh 2
                      </button>
                    )}
                  </div>
                </div>

                {observedMap[sc.sceneNumber] && (
                  <div className="flex-1 rounded-xl border border-violet-400/25 bg-violet-500/10 p-2.5 text-xs text-violet-100">
                    <span className="font-semibold text-violet-300">
                      Agent 04v quan sát:{" "}
                    </span>
                    {observedMap[sc.sceneNumber]}
                  </div>
                )}
              </div>

              {/* Prompt output box with Grok char limit meter */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-300">
                    {isGemini10
                      ? "Prompt Gemini 10s (Tối ưu ≤ 1.850 ký tự · Đã nhúng sẵn lời thoại tiếng Việt)"
                      : `Prompt Google Flow / Veo 3.1 (First + Last Frame · ${sc.durationSec}s · Voiceover nữ ấm áp đồng nhất)`}
                  </span>
                  {isGemini10 && (
                    <span
                      className={`font-bold ${
                        overGrokCap ? "text-rose-400" : "text-emerald-300"
                      }`}
                    >
                      {charCount} / {GROK_MAX_PROMPT_CHARS} ký tự
                    </span>
                  )}
                </div>
                <textarea
                  rows={isGemini10 ? 8 : 6}
                  readOnly
                  value={
                    promptText ||
                    "Bấm 'Tạo Prompt từ cặp Start+End' để Agent 04v nhìn trực tiếp 2 ảnh và viết prompt chuẩn vật lý."
                  }
                  className="w-full rounded-xl border border-white/15 bg-black/40 p-3 font-mono text-xs text-slate-100"
                />
              </div>

              {/* Upload rendered MP4 clip for preview & storage */}
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-200">
                    Video thành phẩm {isGemini10 ? "GEMINI-10S" : `SC-0${sc.sceneNumber}`}{" "}
                    {sa?.videoUrl ? (
                      <span className="ml-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        Đã tải lên
                      </span>
                    ) : (
                      <span className="ml-1 text-[11px] font-normal text-slate-400">
                        (Tải clip MP4 từ Flow/Grok lên đây để lưu &amp; xem lại)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30">
                      {uploadingVideoScene === sc.sceneNumber ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {sa?.videoUrl ? "Đổi file MP4" : "Tải lên MP4"}
                      <input
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadSceneVideo(sc.sceneNumber, f);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    {sa?.videoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            sa.videoUrl!,
                            `decor-p${props.product.id}-SC0${sc.sceneNumber}.mp4`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
                      >
                        <Download className="h-3 w-3" /> Tải về
                      </button>
                    )}
                  </div>
                </div>
                {sa?.videoUrl && (
                  <video
                    controls
                    src={sa.videoUrl}
                    className="mt-2.5 max-h-72 w-full rounded-xl border border-white/15 bg-black"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Standalone Edge TTS MP3 Download for CapCut */}
      <div className="rounded-2xl border border-cyan-400/25 bg-cyan-500/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-bold text-cyan-200">
              <Volume2 className="h-4 w-4" /> Tải giọng đọc Edge TTS (.mp3) rời ghép CapCut
            </div>
            <p className="mt-0.5 text-xs text-cyan-100/80">
              Tạo file MP3 tiếng Việt miễn phí từ lời thoại Bước 2 — kéo thẳng vào CapCut ghép cùng clip Veo/Grok.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={ttsLoading}
              onClick={() => void handleGenerateEdgeTts()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
            >
              {ttsLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {ttsAudioUrl ? "Tạo lại MP3" : "Tạo giọng đọc MP3"}
            </button>
            {ttsAudioUrl && (
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    ttsAudioUrl,
                    `decor-voiceover-brief-${props.brief.id}.mp3`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/25"
              >
                <Download className="h-3.5 w-3.5" /> Tải file .MP3
              </button>
            )}
          </div>
        </div>
        {ttsAudioUrl && (
          <audio controls src={ttsAudioUrl} className="mt-3 h-9 w-full" />
        )}
      </div>
    </div>
  );
}

