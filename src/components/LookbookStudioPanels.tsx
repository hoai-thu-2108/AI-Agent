"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  Crop,
  Download,
  Film,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  LOOKBOOK_BLUEPRINTS,
  buildIntroBundlePromptDirective,
  checkLookbookRegenerateBlocked,
  scoreLookbookStoryboard,
} from "@/lib/lookbook-blueprints";
import {
  checkWardrobeCropReady,
  cropImageUrlOnClient,
} from "@/lib/wardrobe-crop";
import { LookbookCropModal } from "./LookbookCropModal";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  KOC_NAIL_PRESETS,
  resolveNailPresetDirective,
  type ActingMode,
  type KocMakeupPreset,
  type LookbookCampaignConfig,
  type LookbookHookTheme,
  type LookbookIntroStyle,
  type LookbookTemplateId,
  type SceneAsset,
  type StylingAccessoryItem,
  type TryOnQaReport,
  type VideoBriefScene,
} from "@/types/agent";
import type { KocProfile, Product, VideoAsset, VideoBrief } from "@/db/schema";

/* ============================================================================
 * STEP 01: LOOKBOOK SETS LIST (REPLACES SINGLE-PRODUCT REVIEW FORM)
 * ==========================================================================*/
interface LookbookStep1SetsPanelProps {
  product: Product;
  lookbookConfig: LookbookCampaignConfig;
  stylingItems: StylingAccessoryItem[];
  onUpdateStylingItems: (items: StylingAccessoryItem[]) => Promise<void>;
  onGoToStep2: () => void;
}

export function LookbookStep1SetsPanel({
  product,
  lookbookConfig,
  stylingItems,
  onUpdateStylingItems,
  onGoToStep2,
}: LookbookStep1SetsPanelProps) {
  const [editingCropIndex, setEditingCropIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const bp = LOOKBOOK_BLUEPRINTS[lookbookConfig.templateId];

  const unapprovedCollageCount = stylingItems.filter(
    (item) => !checkWardrobeCropReady(item, stylingItems).ready
  ).length;

  async function saveItems(next: StylingAccessoryItem[]) {
    setSaving(true);
    try {
      await onUpdateStylingItems(next);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="studio-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-100 px-2.5 py-0.5 text-[11px] font-bold text-fuchsia-800">
              <Film className="h-3.5 w-3.5" />
              <span>Chế độ Video Lookbook · {bp.titleVi} ({bp.blueprintVersion})</span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-zinc-900">
              Danh sách {stylingItems.length} Set đồ Lookbook ({product.name})
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Màn hình tinh gọn dành riêng cho Lookbook: kiểm tra mô tả khóa trang phục, duyệt vùng cắt (nếu set từ ảnh ghép collage) và gắn link Affiliate từng set để Bước 5 tự điền bình luận.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToStep2}
            className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-bold text-white hover:bg-fuchsia-700"
          >
            <span>Sang Bước 2 · Kịch bản &amp; Storyboard</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {unapprovedCollageCount > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Có <strong>{unapprovedCollageCount}</strong> set trích từ ảnh ghép collage chưa duyệt khung cắt (<code>cropBox</code>). Hãy bấm <strong>Chỉnh &amp; Duyệt vùng cắt</strong> để không gửi nhầm ảnh ghép sang Flow/QA.
            </span>
          </div>
        )}

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {stylingItems.map((item, idx) => {
            const cropCheck = checkWardrobeCropReady(item, stylingItems);
            return (
              <div
                key={item.id || idx}
                className="flex gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5"
              >
                <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-white">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-zinc-400">
                      No img
                    </div>
                  )}
                  <span className="absolute top-1 left-1 rounded bg-fuchsia-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    Look {idx + 1}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="text-xs font-bold text-zinc-900">
                      {item.name}
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        cropCheck.ready
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      )}
                    >
                      {!cropCheck.isCollage
                        ? "Ảnh đơn sẵn sàng"
                        : cropCheck.ready
                          ? "Đã duyệt cropBox"
                          : "Cần duyệt vùng cắt"}
                    </span>
                  </div>

                  <p className="line-clamp-2 text-[11px] text-zinc-600">
                    <strong>Visual Lock:</strong> {item.englishVisualLock}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      defaultValue={item.affiliateUrl || ""}
                      placeholder="Link Affiliate cho Look này (tùy chọn cho Bước 5)..."
                      onBlur={(e) => {
                        const val = e.target.value.trim() || null;
                        if (val !== (item.affiliateUrl || null)) {
                          const next = [...stylingItems];
                          next[idx] = { ...item, affiliateUrl: val };
                          void saveItems(next);
                        }
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px]"
                    />
                    {item.imageUrl && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setEditingCropIndex(idx)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                          cropCheck.ready
                            ? "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100"
                            : "border-fuchsia-400 bg-fuchsia-50 text-fuchsia-800 hover:bg-fuchsia-100"
                        )}
                      >
                        <Crop className="h-3 w-3" />
                        <span>
                          {cropCheck.ready ? "Chỉnh crop" : "Duyệt vùng cắt"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editingCropIndex !== null && stylingItems[editingCropIndex] && (
        <LookbookCropModal
          key={`${stylingItems[editingCropIndex].id || editingCropIndex}-${stylingItems[editingCropIndex].sourceImageUrl || stylingItems[editingCropIndex].imageUrl || ""}`}
          item={stylingItems[editingCropIndex]}
          onClose={() => setEditingCropIndex(null)}
          onSaveApproved={async (updated) => {
            const next = [...stylingItems];
            next[editingCropIndex] = updated;
            await saveItems(next);
          }}
        />
      )}
    </div>
  );
}

/* ============================================================================
 * STEP 02: LOOKBOOK CONFIG PANEL + STRICT >98/100 STORYBOARD FIDELITY BADGE
 * ==========================================================================*/
interface LookbookStep2ConfigPanelProps {
  lookbookConfig: LookbookCampaignConfig;
  scenes: VideoBriefScene[];
  audioBeatMap?: VideoBrief["audioBeatMap"];
  bgmTrackUrl?: VideoBrief["bgmTrackUrl"];
  koc: KocProfile | null;
  activeAsset?: VideoAsset | null;
  makeupPresetId: string;
  hairPresetId: string;
  nailPresetId: string;
  backgroundLabel?: string | null;
  onChangeMakeup: (id: string) => void;
  onChangeHair: (id: string) => void;
  onChangeNail: (id: string) => void;
  onChangeLookbookConfig: (patch: Partial<LookbookCampaignConfig>) => void;
  onRegenerateStoryboard?: () => Promise<void> | void;
  regeneratingStoryboard?: boolean;
  hasUnsavedHairMakeup?: boolean;
  savingHairMakeup?: boolean;
  onSaveHairMakeup?: () => Promise<void> | void;
}

export function LookbookStep2ConfigPanel({
  lookbookConfig,
  scenes,
  audioBeatMap,
  bgmTrackUrl,
  koc,
  activeAsset,
  makeupPresetId,
  hairPresetId,
  nailPresetId,
  backgroundLabel,
  onChangeMakeup,
  onChangeHair,
  onChangeNail,
  onChangeLookbookConfig,
  onRegenerateStoryboard,
  regeneratingStoryboard,
  hasUnsavedHairMakeup,
  savingHairMakeup,
  onSaveHairMakeup,
}: LookbookStep2ConfigPanelProps) {
  const bp = LOOKBOOK_BLUEPRINTS[lookbookConfig.templateId];
  const fidelity = scoreLookbookStoryboard(lookbookConfig, { scenes, audioBeatMap, bgmTrackUrl });
  const regenerateGuard = checkLookbookRegenerateBlocked(activeAsset ?? null);

  const rawMakeups: KocMakeupPreset[] = (
    koc?.makeupPresets?.length ? koc.makeupPresets : DEFAULT_MAKEUP_PRESETS
  ).filter((m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID);
  const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
    ? rawMakeups
    : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];

  return (
    <div className="space-y-4">
      <div className="studio-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
              <Sparkles className="h-4 w-4 text-fuchsia-600" />
              <span>Cấu hình Lookbook chuẩn ({bp.blueprintVersion})</span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              Đã ẩn các mục của luồng Review đơn (3 trục Concept, 8 Playbook, Lip-sync/Voiceover, ASMR). Góc phòng khóa: <strong>{backgroundLabel || "Phòng cố định của Xu"}</strong>.
            </p>
          </div>

          <div
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold",
              fidelity.status === "PASS"
                ? "bg-emerald-100 text-emerald-800"
                : fidelity.status === "UNSCORABLE"
                  ? "bg-zinc-200 text-zinc-700"
                  : fidelity.diagnosticTier === "near_miss_95_to_98"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-rose-100 text-rose-800"
            )}
            title={fidelity.summaryVi}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {fidelity.status === "UNSCORABLE"
                ? "Storyboard: Chưa đánh giá được"
                : `Storyboard Fidelity: ${fidelity.rawScore?.toFixed(2)}/100 (${fidelity.status})`}
            </span>
          </div>
        </div>

        {/* Fidelity breakdown bar */}
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 text-[11px]">
          <div className="font-semibold text-zinc-800">{fidelity.summaryVi}</div>
          {fidelity.components.length > 0 && (
            <div className="mt-2 grid gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
              {fidelity.components.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-zinc-200 bg-white px-2 py-1"
                >
                  <div className="font-bold text-zinc-800">
                    {c.id}: {c.earnedPoints.toFixed(2)}/{c.maxPoints}
                  </div>
                  <div className="truncate text-[10px] text-zinc-500">
                    {c.labelVi}
                  </div>
                </div>
              ))}
            </div>
          )}
          {fidelity.gates.some((g) => !g.passed) && (
            <div className="mt-2 space-y-0.5 text-rose-700">
              {fidelity.gates
                .filter((g) => !g.passed)
                .map((g) => (
                  <div key={g.id}>
                    • [{g.id}] {g.reasonVi || g.labelVi}
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Compact Lookbook controls */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px]",
            regenerateGuard.blocked
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-fuchsia-100 bg-fuchsia-50/50 text-fuchsia-900"
          )}
        >
          <span>
            {regenerateGuard.blocked ? (
              <>
                <strong>Đã khóa sinh lại Storyboard:</strong> {regenerateGuard.messageVi}
              </>
            ) : (
              <>
                Mọi thay đổi <strong>Template / Hook / Biểu cảm / Intro / Nails</strong> được lưu tự động. Nếu đổi <strong>Template</strong> hoặc <strong>kiểu Intro</strong>, hãy bấm nút bên cạnh để sinh lại Storyboard khớp chuẩn &gt;98/100.
              </>
            )}
          </span>
          {onRegenerateStoryboard && (
            <button
              type="button"
              disabled={regeneratingStoryboard || regenerateGuard.blocked}
              title={regenerateGuard.messageVi ?? undefined}
              onClick={() => void onRegenerateStoryboard()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-fuchsia-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {regeneratingStoryboard ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {regenerateGuard.blocked
                  ? "Đã khóa sinh lại (đang có media)"
                  : regeneratingStoryboard
                    ? "Đang sinh lại Storyboard..."
                    : "Sinh lại Storyboard theo Template này"}
              </span>
            </button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Template Lookbook
            </label>
            <select
              value={lookbookConfig.templateId}
              disabled={regenerateGuard.blocked}
              onChange={(e) => {
                const nextTpl = e.target.value as LookbookTemplateId;
                onChangeLookbookConfig({
                  templateId: nextTpl,
                  blueprintVersion: LOOKBOOK_BLUEPRINTS[nextTpl].blueprintVersion,
                });
              }}
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:opacity-65"
            >
              {(Object.keys(LOOKBOOK_BLUEPRINTS) as LookbookTemplateId[]).map(
                (id) => (
                  <option key={id} value={id}>
                    {LOOKBOOK_BLUEPRINTS[id].titleVi}
                  </option>
                )
              )}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Kiểu Hook
            </label>
            <select
              value={lookbookConfig.hookTheme}
              disabled={regenerateGuard.blocked}
              onChange={(e) =>
                onChangeLookbookConfig({
                  hookTheme: e.target.value as LookbookHookTheme,
                })
              }
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:opacity-65"
            >
              <option value="color_pairing">Phối màu (Color-Pairing)</option>
              <option value="tryon_haul_rating">Try-on Haul chấm điểm</option>
              <option value="occasion_styling">Phối theo hoàn cảnh</option>
              <option value="clean_no_text">Clean Aesthetic (0 chữ)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Chế độ Biểu cảm Veo 3
            </label>
            <select
              value={lookbookConfig.actingMode}
              onChange={(e) =>
                onChangeLookbookConfig({
                  actingMode: e.target.value as ActingMode,
                })
              }
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="template_clone">Sao chép 1:1 Video Template</option>
              <option value="expressive_anti_ai">Diễn xuất Sống động Anti-AI</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Kiểu Intro Bundle
            </label>
            <select
              value={lookbookConfig.introStyle}
              disabled={regenerateGuard.blocked || !lookbookConfig.includeIntroBundle}
              onChange={(e) =>
                onChangeLookbookConfig({
                  introStyle: e.target.value as LookbookIntroStyle,
                })
              }
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:opacity-65"
            >
              <option value="arm_bundle">Kiểu A · Ôm chồng đồ (0 móc)</option>
              <option value="rack_touch">Kiểu B · Giá chữ A lướt tay</option>
            </select>
          </div>
        </div>

        <label
          className={cn(
            "inline-flex items-center gap-2 text-xs font-medium",
            regenerateGuard.blocked || lookbookConfig.wardrobeItemIds.length >= 8
              ? "cursor-not-allowed text-zinc-400"
              : "cursor-pointer text-zinc-700"
          )}
          title={
            regenerateGuard.blocked
              ? regenerateGuard.messageVi ?? undefined
              : lookbookConfig.wardrobeItemIds.length >= 8
                ? "Chiến dịch đang có 8 set đồ (tối đa 7 set nếu bật cảnh Intro)"
                : undefined
          }
        >
          <input
            type="checkbox"
            checked={lookbookConfig.includeIntroBundle}
            disabled={
              regenerateGuard.blocked ||
              lookbookConfig.wardrobeItemIds.length >= 8
            }
            onChange={(e) =>
              onChangeLookbookConfig({ includeIntroBundle: e.target.checked })
            }
            className="h-3.5 w-3.5 rounded accent-fuchsia-600 disabled:opacity-50"
          />
          <span>
            Bật cảnh SC-01 Intro nhá hàng (mặt mộc, tối đa 7 set)
            {lookbookConfig.wardrobeItemIds.length >= 8
              ? " — đang có 8 set nên tự khóa"
              : regenerateGuard.blocked
                ? " — đã khóa do đang có media"
                : ""}
          </span>
        </label>

        {/* Default Hair, Makeup & Nails */}
        <div className="space-y-2 border-t border-zinc-100 pt-3">
          {hasUnsavedHairMakeup && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
              <span>
                <strong>Chưa lưu Tóc/Makeup mặc định vào Brief:</strong> thay đổi mới chỉ nằm tạm trên màn hình và sẽ mất nếu F5 trước khi lưu.
              </span>
              {onSaveHairMakeup && (
                <button
                  type="button"
                  disabled={savingHairMakeup}
                  onClick={() => void onSaveHairMakeup()}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {savingHairMakeup ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  <span>Lưu Tóc &amp; Makeup ngay</span>
                </button>
              )}
            </div>
          )}
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Kiểu tóc mặc định (có thể đổi riêng từng cảnh bên dưới)
            </label>
            <select
              value={hairPresetId}
              onChange={(e) => onChangeHair(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
            >
              {KOC_HAIR_PRESETS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Makeup mặc định (Intro tự gợi ý Mặt mộc)
            </label>
            <select
              value={makeupPresetId}
              onChange={(e) => onChangeMakeup(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
            >
              {availableMakeups.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-zinc-700">
              Móng tay (Nails — Phương án A)
            </label>
            <select
              value={nailPresetId}
              onChange={(e) => onChangeNail(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
            >
              {KOC_NAIL_PRESETS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * STEP 03: LOOKBOOK IMAGE STUDIO (LOOK 1 ROOM ANCHOR + 4-IMAGE CHECKLIST + PER-LOOK QA)
 * ==========================================================================*/
interface LookbookStep3ImagesPanelProps {
  product: Product;
  koc: KocProfile | null;
  activeBrief: VideoBrief;
  activeAsset: VideoAsset | null;
  lookbookConfig: LookbookCampaignConfig;
  stylingItems: StylingAccessoryItem[];
  makeupPresetId: string;
  hairPresetId: string;
  nailPresetId: string;
  angleLoadingScene: number | null;
  angleQaLoadingScene: number | null;
  angleQaReports: Record<number, TryOnQaReport>;
  onUploadSceneImage: (sceneNumber: number, file: File) => Promise<void>;
  onGenerateLook: (sceneNumber: number, crop: string | null) => Promise<void>;
  onRunLookQa: (
    sceneNumber: number,
    croppedOutfitDataUrl?: string | null
  ) => Promise<void>;
  onUpdateStylingItems: (items: StylingAccessoryItem[]) => Promise<void>;
  onUpdateScenePresets: (
    sceneNumber: number,
    patch: { hairPresetId?: string | null; makeupPresetId?: string | null }
  ) => Promise<void>;
  onApproveImages: (approved: boolean) => Promise<void>;
  onCopyText: (text: string, toastMsg: string) => Promise<void>;
  onDownloadUrl: (url: string, filename: string) => void;
  onShowToast: (msg: string) => void;
}

function getItemCropKey(item: StylingAccessoryItem): string {
  const src = item.sourceImageUrl || item.imageUrl || "";
  const cb = item.cropBox
    ? `${item.cropBox.x},${item.cropBox.y},${item.cropBox.w},${item.cropBox.h}`
    : "full";
  return `${item.id || item.wardrobeItemId || ""}|${src}|${cb}|${item.cropApproved ? 1 : 0}`;
}

export function LookbookStep3ImagesPanel({
  koc,
  activeBrief,
  activeAsset,
  lookbookConfig,
  stylingItems,
  makeupPresetId,
  hairPresetId,
  nailPresetId,
  angleLoadingScene,
  angleQaLoadingScene,
  angleQaReports,
  onUploadSceneImage,
  onGenerateLook,
  onRunLookQa,
  onUpdateStylingItems,
  onUpdateScenePresets,
  onApproveImages,
  onCopyText,
  onDownloadUrl,
  onShowToast,
}: LookbookStep3ImagesPanelProps) {
  const [editingCropItemIdx, setEditingCropItemIdx] = useState<number | null>(
    null
  );
  const [downloadingCropFor, setDownloadingCropFor] = useState<number | null>(
    null
  );
  const [savingPresetScene, setSavingPresetScene] = useState<number | null>(
    null
  );
  const [croppedPreviews, setCroppedPreviews] = useState<Record<string, string>>(
    {}
  );
  const renderedCropKeysRef = useRef<Set<string>>(new Set());

  // Render cropped set previews automatically so Look cards show the exact cropped outfit until Look image is ready
  useEffect(() => {
    let cancelled = false;
    async function renderApprovedCrops() {
      for (const item of stylingItems) {
        if (cancelled) return;
        const cropCheck = checkWardrobeCropReady(item, stylingItems);
        const src = item.sourceImageUrl || item.imageUrl;
        if (!src || !cropCheck.ready) continue;
        const key = getItemCropKey(item);
        if (renderedCropKeysRef.current.has(key)) continue;
        if (!cropCheck.isCollage) {
          if (!cancelled) {
            renderedCropKeysRef.current.add(key);
            setCroppedPreviews((prev) =>
              prev[key] ? prev : { ...prev, [key]: src }
            );
          }
          continue;
        }
        try {
          const { dataUrl } = await cropImageUrlOnClient({
            imageUrl: src,
            cropBox: item.cropBox,
            maxDimension: 640,
          });
          if (!cancelled) {
            renderedCropKeysRef.current.add(key);
            setCroppedPreviews((prev) => ({ ...prev, [key]: dataUrl }));
          }
        } catch {
          // Non-fatal: leave uncached so a future render can retry
        }
      }
    }
    void renderApprovedCrops();
    return () => {
      cancelled = true;
    };
  }, [stylingItems]);

  // Identify Look 1 (first non-intro scene) as the Room Anchor
  const look1Scene =
    activeBrief.scenes.find((s) => s.sceneRole !== "intro_bundle") ??
    activeBrief.scenes[0];
  const look1Asset = activeAsset?.sceneAssets.find(
    (sa) => sa.sceneNumber === look1Scene?.sceneNumber
  );
  const roomAnchorUrl = look1Asset?.angleImageUrl || null;

  const rawMakeups: KocMakeupPreset[] = (
    koc?.makeupPresets?.length ? koc.makeupPresets : DEFAULT_MAKEUP_PRESETS
  ).filter((m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID);
  const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
    ? rawMakeups
    : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];

  // Put Look 1 first visually so user creates Room Anchor first
  const orderedScenes = [...activeBrief.scenes].sort((a, b) => {
    if (a.sceneNumber === look1Scene?.sceneNumber) return -1;
    if (b.sceneNumber === look1Scene?.sceneNumber) return 1;
    return a.sceneNumber - b.sceneNumber;
  });

  const uploadedCount = activeBrief.scenes.filter((sc) =>
    Boolean(
      activeAsset?.sceneAssets.find((sa) => sa.sceneNumber === sc.sceneNumber)
        ?.angleImageUrl
    )
  ).length;

  function findAssignedItem(scene: VideoBriefScene): {
    item: StylingAccessoryItem | null;
    index: number;
  } {
    if (scene.sceneRole === "intro_bundle") return { item: null, index: -1 };
    if (typeof scene.assignedWardrobeItemId === "number") {
      const idx = stylingItems.findIndex(
        (s) => s.wardrobeItemId === scene.assignedWardrobeItemId
      );
      if (idx !== -1) return { item: stylingItems[idx], index: idx };
    }
    const lookScenes = activeBrief.scenes.filter(
      (s) => s.sceneRole !== "intro_bundle"
    );
    const lookIdx = lookScenes.findIndex(
      (s) => s.sceneNumber === scene.sceneNumber
    );
    if (lookIdx >= 0 && stylingItems[lookIdx]) {
      return { item: stylingItems[lookIdx], index: lookIdx };
    }
    return { item: null, index: -1 };
  }

  async function handleDownloadApprovedCrop(
    sceneNumber: number,
    item: StylingAccessoryItem
  ) {
    const cropCheck = checkWardrobeCropReady(item, stylingItems);
    if (!cropCheck.ready) {
      onShowToast(
        cropCheck.reasonVi || "Cần duyệt khung cắt (cropBox) trước khi tải."
      );
      return;
    }
    const src = item.sourceImageUrl || item.imageUrl;
    if (!src) return;
    if (!cropCheck.isCollage) {
      onDownloadUrl(src, `look-SC0${sceneNumber}-outfit.jpg`);
      return;
    }
    setDownloadingCropFor(sceneNumber);
    try {
      const { blob } = await cropImageUrlOnClient({
        imageUrl: src,
        cropBox: item.cropBox,
      });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `look-SC0${sceneNumber}-cropped-outfit.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      onShowToast(`Đã tải ảnh crop riêng cho SC-0${sceneNumber}!`);
    } catch (e) {
      onShowToast(
        e instanceof Error ? e.message : "Tải ảnh crop thất bại."
      );
    } finally {
      setDownloadingCropFor(null);
    }
  }

  async function handleCopyLookPrompt(
    scene: VideoBriefScene,
    assignedItem: StylingAccessoryItem | null
  ) {
    const isIntro = scene.sceneRole === "intro_bundle";
    const isLook1 = scene.sceneNumber === look1Scene?.sceneNumber;

    if (!isIntro && assignedItem) {
      const cropCheck = checkWardrobeCropReady(assignedItem, stylingItems);
      if (!cropCheck.ready) {
        onShowToast(
          cropCheck.reasonVi ||
            "Cần duyệt vùng cắt (cropBox) trước khi copy prompt gửi Flow."
        );
        return;
      }
    }

    const effHairId = scene.hairPresetId || hairPresetId;
    const effMakeupId =
      scene.makeupPresetId || (isIntro ? "bare_face" : makeupPresetId);
    const effNailId = scene.nailPresetId || nailPresetId;
    const hairMeta =
      KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ?? KOC_HAIR_PRESETS[0];
    const makeupMeta =
      availableMakeups.find((m) => m.id === effMakeupId) ??
      availableMakeups.find((m) => m.id === "daily_clean") ??
      availableMakeups[0];
    const nailDirective = resolveNailPresetDirective(effNailId);

    const refChecklist = isIntro
      ? [
          `1. KOC Face Lock photo (${koc?.name || "Xu"} front portrait)`,
          `2. KOC Full-Body photo (${koc?.heightCm || 167}cm / ${koc?.weightKg || 48}kg)`,
          roomAnchorUrl
            ? `3. Look 1 Room Anchor photo (LOCKS 100% identical room lighting, walls, walnut floor & camera distance)`
            : `3. Fixed Room Background photo ("${activeBrief.backgroundLabel || "Locked room"}")`,
        ]
      : [
          `1. KOC Face Lock photo (${koc?.name || "Xu"} front portrait — 100% facial identity lock)`,
          `2. KOC Full-Body photo (${koc?.heightCm || 167}cm / ${koc?.weightKg || 48}kg proportions)`,
          !isLook1 && roomAnchorUrl
            ? `3. Look 1 Room Anchor photo (LOCKS 100% identical room architecture, camera distance, floor line & daylight)`
            : `3. Fixed Room Background photo ("${activeBrief.backgroundLabel || "Locked room"}")`,
          `4. Approved cropped outfit photo for ONLY this Look ("${assignedItem?.name || scene.title}")`,
        ];

    const introBlock = isIntro
      ? buildIntroBundlePromptDirective({
          introStyle: lookbookConfig.introStyle,
          setCount: stylingItems.length,
          colorSummary: stylingItems
            .map((s) => s.name)
            .slice(0, 4)
            .join(", "),
        })
      : null;

    const saForCopy = activeAsset?.sceneAssets.find(
      (x) => x.sceneNumber === scene.sceneNumber
    );
    const activeQaForCopy =
      angleQaReports[scene.sceneNumber] ?? saForCopy?.qaReport ?? null;
    const qaUpdatedPrompt =
      activeQaForCopy?.fullFixedPrompt?.trim() ||
      (scene.imagePrompt &&
      assignedItem?.englishVisualLock &&
      scene.imagePrompt.trim() !== assignedItem.englishVisualLock.trim()
        ? scene.imagePrompt.trim()
        : null);

    const promptText = [
      `=== GOOGLE FLOW 4-IMAGE REFERENCE CHECKLIST (SC-0${scene.sceneNumber} · ${scene.title}) ===`,
      ...refChecklist,
      ``,
      `=== NON-NEGOTIABLE 100% EXACT KOC FACE IDENTITY, HAIR, MAKEUP & NAILS LOCK (HIGHEST PRIORITY) ===`,
      `- EXACT FACE LOCK (ZERO DRIFT): The woman in the output MUST be a 100% IDENTICAL, unmistakable match to Reference 1 (KOC Face Lock) and Reference 2 (${koc?.heightCm || 167}cm / ${koc?.weightKg || 48}kg). Preserve verbatim her EXACT eye shape, eyelid fold, eyebrow arch, nose bridge & tip, lip shape & fullness, cheekbone & jawline contour, chin, fair rosy skin undertone, and hairline.`,
      `- STRICTLY FORBIDDEN: Do NOT generate a generic AI Vietnamese face, do NOT alter or beauty-filter her facial bone structure, and STRICTLY IGNORE & DISCARD the head, face, hair, and body of any model shown in Reference 4 (Outfit photo) or Reference 3 (Room Anchor). Transfer ONLY the garments from Reference 4 onto Xu's exact face & body from Reference 1 & 2.`,
      koc?.characterDna ? `- Character DNA (facial bone structure & body proportions ONLY): ${koc.characterDna}` : null,
      `- REQUIRED MAKEUP & HAIR OVERRIDE (SUPERSEDES ANY BARE-FACE / NO-MAKEUP LOOK IN REFERENCE 1 OR CHARACTER DNA):`,
      `  * Makeup (${makeupMeta?.name}): ${makeupMeta?.englishDirective}`,
      `  * Hairstyle (${hairMeta?.name}): ${hairMeta?.englishDirective}`,
      `  * Nails: ${nailDirective}`,
      ``,
      isIntro
        ? `=== INTRO SCENE DIRECTION (ZERO FLOATING HANGERS) ===\n${introBlock}`
        : `=== SINGLE-LOOK OUTFIT LOCK (100% ISOLATED — ZERO BLEED FROM OTHER LOOKS) ===\n- Dress KOC Xu ONLY in Reference 4 ("${assignedItem?.name || scene.title}"):\n- Visual Lock: ${assignedItem?.englishVisualLock || scene.imagePrompt}`,
      qaUpdatedPrompt
        ? `\n=== UPDATED SCENE / QA FIX DIRECTIVE (PRIORITY) ===\n${qaUpdatedPrompt}`
        : null,
      ``,
      `=== FRAMING, POSE & ROOM ANCHOR LOCK ===`,
      `- Shot / Framing: ${scene.shotType} (${scene.framingEnum || "full_body_centered"})`,
      `- Action & Pose: ${scene.actionDescription}`,
      scene.expressionAndGaze
        ? `- Expression & Eye Gaze: ${scene.expressionAndGaze}`
        : `- Expression & Eye Gaze: Bright lively eyes, warm relaxed closed-lip smile, gentle natural ±5° head tilt (NEVER blank deadpan expression).`,
      !isIntro
        ? `- ANTI-STIFFNESS & NATURAL CANDID POSE (CRITICAL — DO NOT CLONE PASSPORT/MANNEQUIN STANCE): Keep Xu's exact facial identity and centered floor spot, but DO NOT copy the stiff straight-on standing pose or blank neutral face from Reference 1 & 2. Pose her NATURALLY like a real candid fashion KOC: relaxed contrapposto weight shift (one foot slightly forward, soft shoulder line), natural asymmetric hand placement (one hand lightly resting on hip/pocket/bag strap/skirt hem or gently tucking hair), bright lively eyes, and a warm effortless closed-lip smile.${isLook1 ? " Look 1 Room Anchor locks ONLY the room architecture, camera tripod distance & lighting — NEVER a stiff frozen body." : ""}`
        : null,
      !isLook1 && roomAnchorUrl
        ? `- ROOM ANCHOR LOCK (CRITICAL): Preserve 100% IDENTICAL walls, dark walnut floor, door/furniture, camera distance, and directional daylight from Reference 3 (Look 1 Room Anchor) so outfit match-cuts seamlessly.`
        : `- ROOM BACKGROUND LOCK (CRITICAL): Place KOC inside the EXACT room from Reference 3 ("${activeBrief.backgroundLabel || "Locked room"}"), identical walls, walnut flooring, and natural daylight.`,
      ``,
      `Photorealistic 9:16 vertical 4K fashion photograph, natural skin micro-texture, realistic fabric creases, grounded floor contact shadows, ZERO text or watermarks.`,
    ]
      .filter((l) => l !== null)
      .join("\n");

    await onCopyText(
      promptText,
      `Đã copy Prompt tạo ảnh SC-0${scene.sceneNumber} (Checklist 4 ảnh + khóa đúng 1 Look)!`
    );
  }

  async function runWithOutfitReference(
    scene: VideoBriefScene,
    assignedItem: StylingAccessoryItem | null,
    run: (sceneNumber: number, crop: string | null) => Promise<void>
  ) {
    let croppedDataUrl: string | null = null;
    if (scene.sceneRole !== "intro_bundle" && assignedItem) {
      const cropCheck = checkWardrobeCropReady(assignedItem, stylingItems);
      if (!cropCheck.ready) {
        onShowToast(
          cropCheck.reasonVi ||
            "Set ghép cần duyệt khung cắt (cropBox) trước khi chấm QA."
        );
        return;
      }
      const src = assignedItem.sourceImageUrl || assignedItem.imageUrl;
      if (cropCheck.isCollage && src) {
        try {
          const { dataUrl } = await cropImageUrlOnClient({
            imageUrl: src,
            cropBox: assignedItem.cropBox,
            maxDimension: 1024,
          });
          croppedDataUrl = dataUrl;
        } catch (e) {
          onShowToast(
            e instanceof Error
              ? e.message
              : "Không thể cắt ảnh để gửi QA."
          );
          return;
        }
      }
    }
    await run(scene.sceneNumber, croppedDataUrl);
  }

  return (
    <div className="space-y-4">
      {/* Header & Room Anchor Banner */}
      <div className="rounded-2xl border border-violet-500/30 bg-[#151129] p-5 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/20 px-2.5 py-0.5 text-[11px] font-bold text-fuchsia-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Bước 3 · Bộ Ảnh Từng Look (Look 1 Room Anchor · 0 gộp Master chung)</span>
            </div>
            <h2 className="mt-1.5 text-base font-bold">
              Tạo &amp; Chấm QA Độc Lập Từng Look ({uploadedCount}/{activeBrief.scenes.length} ảnh đã có)
            </h2>
            <p className="mt-0.5 text-xs text-purple-200/80">
              1) Tạo <strong>Look 1 (Room Anchor)</strong> trước bằng 4 ảnh gốc → 2) Các Look 2..N &amp; Intro đính kèm thêm <strong>Look 1</strong> để khóa 100% góc máy, ánh sáng &amp; mặt KOC Xu.
            </p>
          </div>

          <button
            type="button"
            disabled={uploadedCount === 0}
            onClick={() => onApproveImages(!activeAsset?.imagesApproved)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-40",
              activeAsset?.imagesApproved
                ? "bg-emerald-500 text-white hover:bg-emerald-600"
                : "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white hover:brightness-110"
            )}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {activeAsset?.imagesApproved
                ? "Đã duyệt Bộ Ảnh (Mở khóa Bước 4)"
                : "Duyệt Bộ Ảnh → Mở khóa Bước 4"}
            </span>
          </button>
        </div>

        {/* Quick KOC ref downloads */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-[11px]">
          <span className="font-semibold text-purple-200/80">
            Ảnh tham chiếu cố định:
          </span>
          {koc?.faceImageUrl && (
            <button
              type="button"
              onClick={() =>
                onDownloadUrl(koc.faceImageUrl, "01-koc-face-lock.jpg")
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 hover:bg-white/20"
            >
              <Download className="h-3 w-3" />
              <span>1. Face KOC gốc</span>
            </button>
          )}
          {koc?.fullBodyImageUrl && (
            <button
              type="button"
              onClick={() =>
                onDownloadUrl(koc.fullBodyImageUrl, "02-koc-fullbody.jpg")
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 hover:bg-white/20"
            >
              <Download className="h-3 w-3" />
              <span>2. Toàn thân KOC gốc</span>
            </button>
          )}
          {activeBrief.backgroundImageUrl && (
            <button
              type="button"
              onClick={() =>
                onDownloadUrl(
                  activeBrief.backgroundImageUrl!,
                  "03-room-background.jpg"
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 hover:bg-white/20"
            >
              <Download className="h-3 w-3" />
              <span>3. Phòng cố định</span>
            </button>
          )}
          {roomAnchorUrl && (
            <button
              type="button"
              onClick={() =>
                onDownloadUrl(roomAnchorUrl, "03-look1-room-anchor.jpg")
              }
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-500/30"
            >
              <Download className="h-3 w-3" />
              <span>3*. Look 1 Room Anchor</span>
            </button>
          )}
        </div>
      </div>

      {/* Per-Look Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {orderedScenes.map((scene) => {
          const isIntro = scene.sceneRole === "intro_bundle";
          const isLook1 = scene.sceneNumber === look1Scene?.sceneNumber;
          const sa: SceneAsset = activeAsset?.sceneAssets.find(
            (x) => x.sceneNumber === scene.sceneNumber
          ) ?? { sceneNumber: scene.sceneNumber, status: "idle" };
          const qa = angleQaReports[scene.sceneNumber] ?? sa.qaReport ?? null;
          const { item: assignedItem, index: itemIdx } =
            findAssignedItem(scene);
          const cropCheck = assignedItem
            ? checkWardrobeCropReady(assignedItem, stylingItems)
            : { ready: true, isCollage: false };

          return (
            <div
              key={scene.sceneNumber}
              className={cn(
                "flex flex-col space-y-3 rounded-2xl border p-4",
                isLook1
                  ? "border-fuchsia-400 bg-fuchsia-50/40 ring-1 ring-fuchsia-300"
                  : "border-stone-200 bg-white"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-zinc-900">
                      SC-0{scene.sceneNumber}: {scene.title}
                    </span>
                    {isLook1 && (
                      <span className="rounded-full bg-fuchsia-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        Room Anchor (Tạo trước)
                      </span>
                    )}
                    {isIntro && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Intro · Mặt mộc
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500">
                    {scene.shotType}
                  </div>
                  {!isIntro && assignedItem && (
                    <div className="mt-0.5 line-clamp-1 text-[10px] font-medium text-fuchsia-700">
                      Set: {assignedItem.name}
                    </div>
                  )}
                </div>
                {sa.angleImageUrl && !isIntro && (
                  <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    Đã có ảnh
                  </span>
                )}
              </div>

              {/* Per-Look Hair & Makeup Override */}
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={scene.hairPresetId || ""}
                  disabled={savingPresetScene === scene.sceneNumber}
                  onChange={async (e) => {
                    const nextVal = e.target.value || null;
                    setSavingPresetScene(scene.sceneNumber);
                    try {
                      await onUpdateScenePresets(scene.sceneNumber, {
                        hairPresetId: nextVal,
                      });
                    } finally {
                      setSavingPresetScene(null);
                    }
                  }}
                  title="Chọn kiểu tóc riêng cho Look này (mặc định kế thừa chiến dịch)"
                  className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1 text-[10px] font-medium text-zinc-700 disabled:opacity-50"
                >
                  <option value="">
                    Tóc: Theo 2.1 (
                    {(
                      KOC_HAIR_PRESETS.find((h) => h.id === hairPresetId) ??
                      KOC_HAIR_PRESETS[0]
                    )?.name || "Mặc định"}
                    )
                  </option>
                  {KOC_HAIR_PRESETS.map((h) => (
                    <option key={h.id} value={h.id}>
                      Tóc: {h.name}
                    </option>
                  ))}
                </select>
                <select
                  value={scene.makeupPresetId || ""}
                  disabled={savingPresetScene === scene.sceneNumber}
                  onChange={async (e) => {
                    const nextVal = e.target.value || null;
                    setSavingPresetScene(scene.sceneNumber);
                    try {
                      await onUpdateScenePresets(scene.sceneNumber, {
                        makeupPresetId: nextVal,
                      });
                    } finally {
                      setSavingPresetScene(null);
                    }
                  }}
                  title="Chọn kiểu makeup riêng cho Look này (mặc định kế thừa chiến dịch)"
                  className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1 text-[10px] font-medium text-zinc-700 disabled:opacity-50"
                >
                  <option value="">
                    {isIntro
                      ? "Make: Mặt mộc (mặc định)"
                      : `Make: Theo 2.1 (${(availableMakeups.find((m) => m.id === makeupPresetId) ?? availableMakeups.find((m) => m.id === "daily_clean") ?? availableMakeups[0])?.name || "Mặc định"})`}
                  </option>
                  {availableMakeups.map((m) => (
                    <option key={m.id} value={m.id}>
                      Make: {m.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Fail-closed Crop Warning if Collage item not approved */}
              {!isIntro && assignedItem && !cropCheck.ready && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                  <div className="font-semibold">
                    Chưa duyệt vùng cắt (cropBox)
                  </div>
                  <p className="mt-0.5 text-[10px]">{cropCheck.reasonVi}</p>
                  <button
                    type="button"
                    onClick={() => setEditingCropItemIdx(itemIdx)}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-amber-700"
                  >
                    <Crop className="h-3 w-3" />
                    <span>Chỉnh &amp; Duyệt vùng cắt ngay</span>
                  </button>
                </div>
              )}

              {/* Generated Look Keyframe Preview (shows cropped outfit reference until Look image exists) */}
              <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
                {sa.angleImageUrl ? (
                  <img
                    src={sa.angleImageUrl}
                    alt={scene.title}
                    className="h-full w-full object-cover"
                  />
                ) : !isIntro &&
                  assignedItem &&
                  cropCheck.ready &&
                  croppedPreviews[getItemCropKey(assignedItem)] ? (
                  <>
                    <img
                      src={croppedPreviews[getItemCropKey(assignedItem)]}
                      alt={`Set mẫu · ${assignedItem.name}`}
                      className="h-full w-full object-contain bg-white p-1.5"
                    />
                    <span className="absolute top-2 left-2 rounded-full bg-zinc-900/75 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                      Ảnh Set mẫu · Chờ ảnh Look
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingCropItemIdx(itemIdx)}
                      className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-[10px] font-semibold text-zinc-800 shadow hover:bg-white"
                    >
                      <Crop className="h-3 w-3 text-fuchsia-600" />
                      <span>Sửa crop</span>
                    </button>
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-stone-400">
                    <span>
                      {isLook1
                        ? "Duyệt vùng cắt Set hoặc upload ảnh Look 1 để làm Room Anchor"
                        : !roomAnchorUrl
                          ? "Khuyên tạo Look 1 trước để khóa góc phòng"
                          : "Copy Prompt + tải ảnh set rồi Upload ảnh Look"}
                    </span>
                  </div>
                )}
              </div>

              {/* 4-image Checklist actions */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!isIntro && !cropCheck.ready}
                  onClick={() => handleCopyLookPrompt(scene, assignedItem)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  <span>Copy Prompt (4 ref)</span>
                </button>

                {!isIntro && assignedItem?.imageUrl && (
                  <button
                    type="button"
                    disabled={!cropCheck.ready || downloadingCropFor === scene.sceneNumber}
                    onClick={() =>
                      handleDownloadApprovedCrop(scene.sceneNumber, assignedItem)
                    }
                    title="Tải ảnh set đồ đã duyệt (ảnh crop riêng nếu từ collage)"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                  >
                    {downloadingCropFor === scene.sceneNumber ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>Ảnh Set</span>
                  </button>
                )}

                {!isIntro && assignedItem && (
                  <button
                    type="button"
                    disabled={angleLoadingScene !== null || !cropCheck.ready || (!isLook1 && !roomAnchorUrl)}
                    onClick={() => void runWithOutfitReference(scene, assignedItem, onGenerateLook)}
                    className="rounded-lg border border-violet-300 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800 disabled:opacity-40"
                  >
                    {angleLoadingScene === scene.sceneNumber ? "Đang tạo…" : "Tạo ảnh AI"}
                  </button>
                )}
                <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-fuchsia-300 bg-fuchsia-50 px-2.5 py-1.5 text-[11px] font-semibold text-fuchsia-800 hover:bg-fuchsia-100">
                  {angleLoadingScene === scene.sceneNumber ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={angleLoadingScene === scene.sceneNumber}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void onUploadSceneImage(scene.sceneNumber, f);
                    }}
                  />
                </label>

                {sa.angleImageUrl && !isIntro && (
                  <button
                    type="button"
                    disabled={
                      angleQaLoadingScene === scene.sceneNumber ||
                      (!isIntro && !cropCheck.ready)
                    }
                    onClick={() => runWithOutfitReference(scene, assignedItem, onRunLookQa)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                  >
                    {angleQaLoadingScene === scene.sceneNumber ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    <span>Chấm QA</span>
                  </button>
                )}
              </div>

              {/* Per-Look QA Score Card */}
              {qa && (
                <div className="space-y-1.5 rounded-xl border border-violet-200 bg-violet-50/70 p-2.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-violet-900">
                      QA Look: {qa.overallScore}/100 ({qa.passed ? "Đạt" : "Cần sửa"})
                    </span>
                    <span className="text-[10px] text-zinc-600">
                      KOC {qa.kocIdentityMatch}% · Form {qa.silhouetteAndCutMatch}% · Màu {qa.colorAccuracy}%
                    </span>
                  </div>
                  {qa.issues?.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-[10px] text-rose-700">
                      {qa.issues.slice(0, 3).map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                  {qa.fullFixedPrompt && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold text-emerald-700">
                        ✓ Đã tự cập nhật Prompt sửa lỗi vào Prompt gốc của SC-0{scene.sceneNumber}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onCopyText(
                            qa.fullFixedPrompt!,
                            `Đã copy Full Fixed Prompt sửa lỗi cho SC-0${scene.sceneNumber}!`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-700"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        <span>Copy Prompt sửa lỗi (từ ảnh KOC + Set gốc)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {editingCropItemIdx !== null && stylingItems[editingCropItemIdx] && (
        <LookbookCropModal
          key={`${stylingItems[editingCropItemIdx].id || editingCropItemIdx}-${stylingItems[editingCropItemIdx].sourceImageUrl || stylingItems[editingCropItemIdx].imageUrl || ""}`}
          item={stylingItems[editingCropItemIdx]}
          onClose={() => setEditingCropItemIdx(null)}
          onSaveApproved={async (updated) => {
            const next = [...stylingItems];
            next[editingCropItemIdx] = updated;
            await onUpdateStylingItems(next);
          }}
        />
      )}
    </div>
  );
}
