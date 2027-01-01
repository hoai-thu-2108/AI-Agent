"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  Crop,
  Download,
  ExternalLink,
  Film,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  LOOKBOOK_BLUEPRINTS,
  checkLookbookRegenerateBlocked,
  isLookbookPhotoMode,
  scoreLookbookStoryboard,
} from "@/lib/lookbook-blueprints";
import { isCustomUploadedBackground } from "@/lib/ai/body-proportion-lock";
import {
  buildLookbookFlowImagePrompt,
  findAssignedWardrobeItemForScene,
} from "@/lib/lookbook-prompt";
import {
  checkWardrobeCropReady,
  cropImageUrlOnClient,
} from "@/lib/wardrobe-crop";
import { LookbookCropModal } from "./LookbookCropModal";
import { ImageMotionReadinessBadge } from "./HumanRealismPanel";
import { PoseControlBar } from "./PoseControlBar";
import {
  ACTIVE_TIKTOK_TREND_PRESETS,
  TIKTOK_TREND_PRESETS,
  isDeprecatedTrendPresetId,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { PHOTO_LOOKBOOK_VIBES } from "@/lib/ai/skills/lookbook-photo-poses.skill";
import {
  DEFAULT_MAKEUP_PRESETS,
  DEFAULT_MAKEUP_PRESET_ID,
  KOC_HAIR_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  KOC_NAIL_PRESETS,
  resolveKocFaceRef,
  type ActingMode,
  type KocMakeupPreset,
  type LookbookCampaignConfig,
  type LookbookHookTheme,
  type LookbookIntroStyle,
  type LookbookOutputMode,
  type LookbookTemplateId,
  type MotionMode,
  type PhotoLookbookVibe,
  type SceneAsset,
  type StylingAccessoryItem,
  type TrendSelectionMode,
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
  onResumeStoryboardMotion?: () => Promise<void> | void;
  regeneratingStoryboard?: boolean;
  regeneratingStoryboardLabel?: string | null;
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
  onResumeStoryboardMotion,
  regeneratingStoryboard,
  regeneratingStoryboardLabel,
  hasUnsavedHairMakeup,
  savingHairMakeup,
  onSaveHairMakeup,
}: LookbookStep2ConfigPanelProps) {
  const bp = LOOKBOOK_BLUEPRINTS[lookbookConfig.templateId];
  const hasGeneratedScenes = scenes.length > 0;
  const pendingMotionScenes = scenes.filter((sc) => sc.motionEnriched === false);
  const hasPendingMotion = pendingMotionScenes.length > 0;
  const completedMotionCount = scenes.length - pendingMotionScenes.length;
  const fidelity = scoreLookbookStoryboard(lookbookConfig, { scenes, audioBeatMap, bgmTrackUrl });
  const regenerateGuard = checkLookbookRegenerateBlocked(activeAsset ?? null);

  const rawMakeups: KocMakeupPreset[] = (
    koc?.makeupPresets?.length ? koc.makeupPresets : DEFAULT_MAKEUP_PRESETS
  ).filter((m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID);
  const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
    ? rawMakeups
    : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];

  const isPhotoMode = isLookbookPhotoMode(lookbookConfig);
  const activePhotoVibe: PhotoLookbookVibe =
    lookbookConfig.photoVibe === "cool_editorial"
      ? "cool_editorial"
      : "natural_pretty";

  return (
    <div className="space-y-4">
      <div className="studio-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-zinc-900">
              <Sparkles className="h-4 w-4 text-fuchsia-600" />
              <span>
                {isPhotoMode
                  ? "Cấu hình Ảnh Lookbook (TikTok Photo Mode)"
                  : `Cấu hình Lookbook chuẩn (${bp.blueprintVersion})`}
              </span>
              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  disabled={regenerateGuard.blocked}
                  onClick={() =>
                    onChangeLookbookConfig({
                      outputMode: "video" as LookbookOutputMode,
                    })
                  }
                  className={cn(
                    "rounded-md px-2 py-0.5 transition disabled:cursor-not-allowed disabled:opacity-60",
                    !isPhotoMode
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  🎬 Video
                </button>
                <button
                  type="button"
                  disabled={regenerateGuard.blocked}
                  onClick={() =>
                    onChangeLookbookConfig({
                      outputMode: "photo_carousel" as LookbookOutputMode,
                      photoVibe: activePhotoVibe,
                      includeIntroBundle: false,
                    })
                  }
                  className={cn(
                    "rounded-md px-2 py-0.5 transition disabled:cursor-not-allowed disabled:opacity-60",
                    isPhotoMode
                      ? "bg-fuchsia-600 text-white"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  📸 Ảnh Lookbook
                </button>
              </div>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500">
              {isPhotoMode
                ? "Chế độ chuyên tạo bộ ảnh Lookbook 9:16 đăng TikTok Photo Mode (bỏ ràng buộc Start-Frame video, ẩn Bước Veo 3)."
                : "Đã ẩn các mục của luồng Review đơn (3 trục Concept, 8 Playbook, Lip-sync/Voiceover, ASMR)."}{" "}
              {lookbookConfig.backgroundType === "outdoor_custom" ? (
                <>
                  Bối cảnh ngoài trời / tùy chỉnh:{" "}
                  <strong>{backgroundLabel || "Bối cảnh ngoài trời"}</strong> (
                  {lookbookConfig.outdoorCameraMode === "dynamic_travel_angle"
                    ? "Góc máy linh hoạt Travel Vlog"
                    : "Khóa 1 góc 100% Match-Cut"}
                  ).
                </>
              ) : (
                <>
                  Góc phòng khóa:{" "}
                  <strong>{backgroundLabel || "Phòng cố định của Xu"}</strong>.
                </>
              )}
              {lookbookConfig.mainIdea ? (
                <>
                  {" "}
                  · Ý tưởng chủ đạo: <strong>{lookbookConfig.mainIdea}</strong>
                </>
              ) : null}
            </p>
          </div>

          <div
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold",
              !hasGeneratedScenes
                ? "bg-fuchsia-100 text-fuchsia-800"
                : fidelity.status === "PASS"
                  ? "bg-emerald-100 text-emerald-800"
                  : fidelity.status === "UNSCORABLE"
                    ? "bg-zinc-200 text-zinc-700"
                    : fidelity.diagnosticTier === "near_miss_95_to_98"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-rose-100 text-rose-800"
            )}
            title={hasGeneratedScenes ? fidelity.summaryVi : "Kiểm tra cấu hình 2.1 rồi bấm Sinh Storyboard cho Bước 2.2"}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {!hasGeneratedScenes
                ? "Bước 2.1 · Chờ sinh Storyboard"
                : fidelity.status === "UNSCORABLE"
                  ? "Storyboard: Chưa đánh giá được"
                  : `Storyboard Fidelity: ${fidelity.rawScore?.toFixed(2)}/100 (${fidelity.status})`}
            </span>
          </div>
        </div>

        {/* Fidelity breakdown bar (only shown after Storyboard has been generated) */}
        {hasGeneratedScenes && (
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
        )}

        {/* Checkpoint Resume Bar (only for Video Lookbook when Stage 2/2 interrupted partway) */}
        {!isPhotoMode && hasPendingMotion && !regenerateGuard.blocked && onResumeStoryboardMotion && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-950">
            <div className="space-y-0.5">
              <div className="font-bold">
                Đã lưu Chặng 1/2 ({completedMotionCount}/{scenes.length} cảnh đã xong Chặng 2/2)
              </div>
              <div>
                Còn <strong>{pendingMotionScenes.length} cảnh</strong> chưa biên đạo Motion V4 (
                {pendingMotionScenes.map((s) => `SC-0${s.sceneNumber}`).join(", ")}). Bấm nút bên cạnh để{" "}
                <strong>chạy tiếp đúng phần còn thiếu</strong> — không tốn token chạy lại Chặng 1/2 hay các cảnh đã xong.
              </div>
            </div>
            <button
              type="button"
              disabled={regeneratingStoryboard}
              onClick={() => void onResumeStoryboardMotion()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {regeneratingStoryboard ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {regeneratingStoryboard
                  ? regeneratingStoryboardLabel || "Đang tiếp tục Chặng 2/2..."
                  : `Tiếp tục Chặng 2/2 (${pendingMotionScenes.length} cảnh còn thiếu) →`}
              </span>
            </button>
          </div>
        )}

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
            ) : !hasGeneratedScenes ? (
              <>
                Rà soát hoặc chỉnh lại <strong>Template / Hook / Motion Mode / Tóc / Makeup / Móng tay</strong> bên dưới rồi bấm <strong>Sinh Storyboard</strong> để AI tạo kịch bản cho <strong>Bước 2.2</strong>.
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
                    ? regeneratingStoryboardLabel ||
                      (hasGeneratedScenes
                        ? "Đang sinh lại Storyboard..."
                        : "Đang sinh Storyboard...")
                    : hasGeneratedScenes
                      ? "Sinh lại Storyboard theo Template này"
                      : "Sinh Storyboard cho Bước 2.2 →"}
              </span>
            </button>
          )}
        </div>

        {isPhotoMode ? (
          <div className="space-y-2 rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/40 p-3">
            <div className="text-xs font-bold text-fuchsia-950">
              Vibe Biểu cảm &amp; Pose Ảnh Tĩnh (2 lựa chọn — tự phân bổ không trùng dáng giữa các Look)
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {PHOTO_LOOKBOOK_VIBES.map((v) => {
                const active = activePhotoVibe === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={regenerateGuard.blocked}
                    onClick={() => onChangeLookbookConfig({ photoVibe: v.id })}
                    className={cn(
                      "rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-65",
                      active
                        ? "border-fuchsia-500 bg-white ring-1 ring-fuchsia-400"
                        : "border-zinc-200 bg-white/75 hover:border-zinc-300"
                    )}
                  >
                    <div className="text-xs font-bold text-zinc-900">{v.labelVi}</div>
                    <p className="mt-0.5 text-[11px] leading-snug text-zinc-600">
                      {v.shortDescVi}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
        <>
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
            regenerateGuard.blocked || lookbookConfig.wardrobeItemIds.length >= 10
              ? "cursor-not-allowed text-zinc-400"
              : "cursor-pointer text-zinc-700"
          )}
          title={
            regenerateGuard.blocked
              ? regenerateGuard.messageVi ?? undefined
              : lookbookConfig.wardrobeItemIds.length >= 10
                ? "Chiến dịch đang có 10 set đồ (tối đa 9 set nếu bật cảnh Intro)"
                : undefined
          }
        >
          <input
            type="checkbox"
            checked={lookbookConfig.includeIntroBundle}
            disabled={
              regenerateGuard.blocked ||
              lookbookConfig.wardrobeItemIds.length >= 10
            }
            onChange={(e) =>
              onChangeLookbookConfig({ includeIntroBundle: e.target.checked })
            }
            className="h-3.5 w-3.5 rounded accent-fuchsia-600 disabled:opacity-50"
          />
          <span>
            Bật cảnh SC-01 Intro nhá hàng (mặt mộc, tối đa 9 set)
            {lookbookConfig.wardrobeItemIds.length >= 10
              ? " — đang có 10 set nên tự khóa"
              : regenerateGuard.blocked
                ? " — đã khóa do đang có media"
                : ""}
          </span>
        </label>

        {/* Motion Mode (Pose dáng vs Nhảy bắt trend TikTok) */}
        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-indigo-950">
                Chế độ Chuyển động (Motion Mode — áp dụng chung cả video)
              </label>
              <select
                value={lookbookConfig.motionMode ?? "pose_default"}
                onChange={(e) =>
                  onChangeLookbookConfig({
                    motionMode: e.target.value as MotionMode,
                    trendSelectionMode:
                      lookbookConfig.trendSelectionMode ?? "auto_by_accessories",
                  })
                }
                className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900"
              >
                <option value="pose_default">
                  Pose dáng / Tự nhiên (Mặc định · 3.5–4s đa dạng)
                </option>
                <option value="tiktok_dance">
                  Nhảy bắt trend TikTok (6s · Chuẩn Veo 3 · 4 tổ hợp)
                </option>
              </select>
            </div>

            {(lookbookConfig.motionMode ?? "pose_default") === "tiktok_dance" ? (
              <div>
                <label className="mb-1 block text-[11px] font-bold text-indigo-950">
                  Bài nhảy Trend (lưu cố định trên từng Look khi duyệt)
                </label>
                <select
                  value={lookbookConfig.trendSelectionMode ?? "auto_by_accessories"}
                  onChange={(e) =>
                    onChangeLookbookConfig({
                      trendSelectionMode: e.target.value as TrendSelectionMode,
                    })
                  }
                  className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900"
                >
                  <option value="auto_by_accessories">
                    Tự chọn theo nhạc (BPM) &amp; khung hình (ưu tiên bài Đã kiểm chứng)
                  </option>
                  {ACTIVE_TIKTOK_TREND_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      [{preset.validationBadgeVi}] {preset.labelVi} ({preset.shortTagVi})
                    </option>
                  ))}
                  {isDeprecatedTrendPresetId(lookbookConfig.trendSelectionMode) && (
                    <option value={lookbookConfig.trendSelectionMode} disabled>
                      [Ngừng dùng - Legacy]{" "}
                      {TIKTOK_TREND_PRESETS.find((p) => p.id === lookbookConfig.trendSelectionMode)?.labelVi}
                    </option>
                  )}
                </select>
                {(() => {
                  const selMode = lookbookConfig.trendSelectionMode ?? "auto_by_accessories";
                  const chosen = TIKTOK_TREND_PRESETS.find((p) => p.id === selMode);
                  if (!chosen) {
                    return (
                      <p className="mt-1 text-[10px] text-indigo-800/80">
                        Chế độ Dance tự động loại bỏ túi xách/đạo cụ cầm tay ở Bước 3 để 2 tay tự do nhảy chuẩn (hợp cả quần dài lẫn váy) và chọn bài khớp BPM &amp; khung hình.
                      </p>
                    );
                  }
                  return (
                    <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-semibold",
                          chosen.validationStatus === "verified"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        )}
                      >
                        {chosen.validationBadgeVi}
                      </span>
                      <span className="text-zinc-600">{chosen.validationNoteVi}</span>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="flex items-center text-[11px] leading-relaxed text-indigo-900/80">
                Giữ nguyên kho diễn xuất đa dạng của Lookbook. Khi bấm{" "}
                <strong className="mx-1">Duyệt Kịch bản</strong> sẽ tự biên soạn{" "}
                <strong className="mx-1">Image Prompt</strong>, và khi{" "}
                <strong className="mx-1">Duyệt ảnh Bước 3</strong> Vision Director sẽ nhìn thẳng ảnh thật để viết Prompt Video 4 lớp.
              </div>
            )}
          </div>
        </div>
        </>
        )}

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

        {!hasGeneratedScenes && onRegenerateStoryboard && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-fuchsia-100 pt-4">
            <span className="text-xs text-zinc-500">
              Đã chốt xong cấu hình Bước 2.1? Bấm để AI tạo Storyboard chi tiết cho Bước 2.2.
            </span>
            <button
              type="button"
              disabled={regeneratingStoryboard || regenerateGuard.blocked}
              onClick={() => void onRegenerateStoryboard()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              {regeneratingStoryboard ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {regeneratingStoryboard
                  ? regeneratingStoryboardLabel || "Đang sinh Storyboard..."
                  : "Sinh Storyboard cho Bước 2.2 →"}
              </span>
            </button>
          </div>
        )}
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
  angleQaLoadingScenes: number[];
  angleQaQueuedScenes: number[];
  batchQaProgress: { current: number; total: number } | null;
  angleQaReports: Record<number, TryOnQaReport>;
  onUploadSceneImage: (sceneNumber: number, file: File) => Promise<void>;
  onUploadBackgroundImage?: (file: File) => Promise<void>;
  onGenerateLook: (sceneNumber: number, crop: string | null) => Promise<void>;
  onRunLookQa: (
    sceneNumber: number,
    croppedOutfitDataUrl?: string | null
  ) => Promise<void>;
  onRunBatchLookQa: (
    tasks: Array<{ sceneNumber: number; croppedOutfitDataUrl?: string | null }>
  ) => void;
  onCancelBatchLookQa: () => void;
  onUpdateStylingItems: (items: StylingAccessoryItem[]) => Promise<void>;
  onUpdateScenePresets: (
    sceneNumber: number,
    patch: {
      hairPresetId?: string | null;
      makeupPresetId?: string | null;
      poseRefImageUrl?: string | null;
      poseRefId?: number | null;
      poseRefAssetType?: "mannequin" | "depth" | "photo" | null;
      cameraAngle?:
        | "default"
        | "front"
        | "three_quarter"
        | "low_angle"
        | "high_angle"
        | "side"
        | null;
      photoPosePresetId?: string | null;
    }
  ) => Promise<void>;
  onApproveImages: (approved: boolean) => Promise<void>;
  visionProgressText?: string | null;
  onCopyText: (text: string, toastMsg: string) => Promise<void>;
  onDownloadUrl: (url: string, filename: string) => void;
  onSendToExtensionImages: () => void;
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
  angleQaLoadingScenes,
  angleQaQueuedScenes,
  batchQaProgress,
  angleQaReports,
  onUploadSceneImage,
  onUploadBackgroundImage,
  onGenerateLook,
  onRunLookQa,
  onRunBatchLookQa,
  onCancelBatchLookQa,
  onUpdateStylingItems,
  onUpdateScenePresets,
  onApproveImages,
  visionProgressText,
  onCopyText,
  onDownloadUrl,
  onSendToExtensionImages,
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
  const [dragOverScene, setDragOverScene] = useState<number | null>(null);
  const [preparingBatchQa, setPreparingBatchQa] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [downloadingAllLooks, setDownloadingAllLooks] = useState(false);
  const isPhotoMode = isLookbookPhotoMode(lookbookConfig);
  const isOutdoorCustomBg = isCustomUploadedBackground({
    backgroundType: lookbookConfig.backgroundType,
    backgroundImageUrl: activeBrief.backgroundImageUrl,
    homeBackgroundUrls: (koc?.homeBackgrounds ?? []).map((b) => b.imageUrl),
  });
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
  const activeCampaignMakeup =
    availableMakeups.find((m) => m.id === makeupPresetId) ??
    availableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
    availableMakeups.find((m) => m.id === "korean_cafe") ??
    availableMakeups[0] ??
    null;
  const activeFaceRef = resolveKocFaceRef({
    kocFaceUrl: koc?.faceImageUrl,
    makeupPreset: activeCampaignMakeup,
  });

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
    return findAssignedWardrobeItemForScene(
      scene,
      activeBrief.scenes,
      stylingItems
    );
  }

  const eligibleQaLooks = orderedScenes
    .map((scene) => {
      const isIntro = scene.sceneRole === "intro_bundle";
      const sa = activeAsset?.sceneAssets.find(
        (x) => x.sceneNumber === scene.sceneNumber
      );
      const { item: assignedItem } = findAssignedItem(scene);
      const cropCheck = assignedItem
        ? checkWardrobeCropReady(assignedItem, stylingItems)
        : { ready: true, isCollage: false };
      const hasQa = Boolean(angleQaReports[scene.sceneNumber] ?? sa?.qaReport);
      return {
        scene,
        assignedItem,
        cropCheck,
        eligible: Boolean(sa?.angleImageUrl) && (isIntro || cropCheck.ready),
        hasQa,
      };
    })
    .filter((entry) => entry.eligible);

  const unscoredQaLooks = eligibleQaLooks.filter((entry) => !entry.hasQa);
  const batchTargetLooks =
    unscoredQaLooks.length > 0 ? unscoredQaLooks : eligibleQaLooks;
  const isBatchQaActive =
    preparingBatchQa ||
    Boolean(batchQaProgress) ||
    angleQaLoadingScenes.length > 0 ||
    angleQaQueuedScenes.length > 0;

  async function handleStartBatchQa() {
    if (batchTargetLooks.length === 0 || isBatchQaActive) return;
    setPreparingBatchQa(true);
    try {
      const tasks: Array<{
        sceneNumber: number;
        croppedOutfitDataUrl?: string | null;
      }> = [];
      for (const entry of batchTargetLooks) {
        let croppedDataUrl: string | null = null;
        if (entry.assignedItem && entry.cropCheck.isCollage) {
          const src =
            entry.assignedItem.sourceImageUrl || entry.assignedItem.imageUrl;
          if (src) {
            try {
              const { dataUrl } = await cropImageUrlOnClient({
                imageUrl: src,
                cropBox: entry.assignedItem.cropBox,
                maxDimension: 1024,
              });
              croppedDataUrl = dataUrl;
            } catch {
              // Skip failed crop item cleanly
              continue;
            }
          }
        }
        tasks.push({
          sceneNumber: entry.scene.sceneNumber,
          croppedOutfitDataUrl: croppedDataUrl,
        });
      }
      if (tasks.length === 0) {
        onShowToast("Không có Look nào sẵn sàng để chấm QA.");
        return;
      }
      onRunBatchLookQa(tasks);
    } finally {
      setPreparingBatchQa(false);
    }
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
      a.download = `${activeBrief.productId}_look-SC0${sceneNumber}-cropped-outfit.jpg`;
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

    const saForCopy = activeAsset?.sceneAssets.find(
      (x) => x.sceneNumber === scene.sceneNumber
    );
    const activeQaForCopy =
      angleQaReports[scene.sceneNumber] ?? saForCopy?.qaReport ?? null;

    const promptText = buildLookbookFlowImagePrompt({
      scene,
      scenes: activeBrief.scenes,
      assignedItem,
      stylingItems,
      lookbookConfig,
      kocName: koc?.name,
      kocHeightCm: koc?.heightCm,
      kocWeightKg: koc?.weightKg,
      characterDna: koc?.characterDna,
      makeupPresets: koc?.makeupPresets,
      campaignMakeupPresetId: makeupPresetId,
      campaignHairPresetId: hairPresetId,
      campaignNailPresetId: nailPresetId,
      backgroundLabel: activeBrief.backgroundLabel,
      backgroundImageUrl: activeBrief.backgroundImageUrl,
      homeBackgroundUrls: (koc?.homeBackgrounds ?? []).map((b) => b.imageUrl),
      roomAnchorUrl,
      qaReport: activeQaForCopy,
    });

    await onCopyText(
      promptText,
      scene.poseRefImageUrl
        ? `Đã copy Prompt tạo ảnh SC-0${scene.sceneNumber} (Checklist 5 ảnh kèm Pose Ref + khóa đúng 1 Look)!`
        : `Đã copy Prompt tạo ảnh SC-0${scene.sceneNumber} (Checklist 4 ảnh + khóa đúng 1 Look)!`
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSendToExtensionImages}
              title="Gửi toàn bộ Prompt tạo ảnh 4-ref + bộ ảnh tham chiếu (Face, Toàn thân, Phòng, Ảnh Set từng Look) sang Chrome Side Panel mà không cần duyệt bộ ảnh trước"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-500/25 px-3.5 py-2 text-xs font-bold text-indigo-100 transition hover:bg-indigo-500/40"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Gửi Extension (Tạo Ảnh)</span>
            </button>

            {eligibleQaLooks.length > 0 && (
              batchQaProgress ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-100">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>
                    Đang chấm QA {batchQaProgress.current}/{batchQaProgress.total} Look
                  </span>
                  <button
                    type="button"
                    onClick={onCancelBatchLookQa}
                    className="ml-1 rounded-md bg-rose-500/80 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-600"
                  >
                    Dừng
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isBatchQaActive}
                  onClick={() => void handleStartBatchQa()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-45"
                >
                  {preparingBatchQa ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {unscoredQaLooks.length > 0
                      ? `Chấm QA tất cả Look chưa chấm (${unscoredQaLooks.length})`
                      : `Chấm lại QA tất cả Look (${eligibleQaLooks.length})`}
                  </span>
                </button>
              )
            )}

            {uploadedCount > 0 && (
              <button
                type="button"
                disabled={downloadingAllLooks}
                onClick={async () => {
                  const readyLooks = activeBrief.scenes
                    .map((sc) => {
                      const sa = activeAsset?.sceneAssets.find(
                        (x) => x.sceneNumber === sc.sceneNumber
                      );
                      return sa?.angleImageUrl
                        ? { sceneNumber: sc.sceneNumber, url: sa.angleImageUrl }
                        : null;
                    })
                    .filter((x): x is { sceneNumber: number; url: string } => Boolean(x));
                  if (readyLooks.length === 0) return;
                  setDownloadingAllLooks(true);
                  try {
                    for (const item of readyLooks) {
                      onDownloadUrl(
                        item.url,
                        `look-${String(item.sceneNumber).padStart(2, "0")}.jpg`
                      );
                      await new Promise((r) => setTimeout(r, 350));
                    }
                  } finally {
                    setDownloadingAllLooks(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {downloadingAllLooks ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>Tải tất cả ảnh Look ({uploadedCount})</span>
              </button>
            )}

            <button
              type="button"
              disabled={uploadedCount === 0 || Boolean(visionProgressText)}
              onClick={() => onApproveImages(!activeAsset?.imagesApproved)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-40",
                activeAsset?.imagesApproved
                  ? "bg-emerald-500 text-white hover:bg-emerald-600"
                  : "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white hover:brightness-110"
              )}
            >
              {visionProgressText ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>
                {visionProgressText
                  ? visionProgressText
                  : activeAsset?.imagesApproved
                    ? isPhotoMode
                      ? "Đã duyệt Bộ Ảnh (Mở Bước 04 Caption)"
                      : "Đã duyệt Bộ Ảnh (Mở khóa Bước 4)"
                    : isPhotoMode
                      ? "Duyệt Bộ Ảnh → Bước 04 Caption"
                      : "Duyệt Bộ Ảnh → Vision viết Prompt Video"}
              </span>
            </button>
          </div>
        </div>

        {/* Quick KOC ref downloads */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-[11px]">
          <span className="font-semibold text-purple-200/80">
            Ảnh tham chiếu cố định:
          </span>
          {activeFaceRef.url && (
            <button
              type="button"
              onClick={() =>
                onDownloadUrl(
                  activeFaceRef.url,
                  activeFaceRef.isMakeupRef
                    ? `01-koc-face-${activeCampaignMakeup?.id || "makeup"}.jpg`
                    : "01-koc-face-lock.jpg"
                )
              }
              title={
                activeFaceRef.isMakeupRef
                  ? `Đang dùng ảnh mặt KOC theo tone Makeup "${activeFaceRef.label}"`
                  : "Đang dùng ảnh mặt KOC gốc"
              }
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1",
                activeFaceRef.isMakeupRef
                  ? "border-fuchsia-400/50 bg-fuchsia-500/25 font-semibold text-fuchsia-100 hover:bg-fuchsia-500/35"
                  : "border-white/15 bg-white/10 hover:bg-white/20"
              )}
            >
              <Download className="h-3 w-3" />
              <span>
                {activeFaceRef.isMakeupRef
                  ? `1. Face KOC (${activeFaceRef.label})`
                  : "1. Face KOC gốc"}
              </span>
            </button>
          )}
          {activeFaceRef.isMakeupRef && koc?.faceImageUrl && (
            <button
              type="button"
              onClick={() =>
                onDownloadUrl(koc.faceImageUrl, "01-koc-face-bare.jpg")
              }
              title="Ảnh mặt mộc gốc (dùng riêng cho cảnh Intro mặt mộc nếu có)"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-purple-200/80 hover:bg-white/15"
            >
              <Download className="h-3 w-3" />
              <span>Face mộc (Intro)</span>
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
                  isOutdoorCustomBg ? "03-outdoor-background.jpg" : "03-room-background.jpg"
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 hover:bg-white/20"
            >
              <Download className="h-3 w-3" />
              <span>
                {isOutdoorCustomBg
                  ? `3. Bối cảnh (${activeBrief.backgroundLabel || "Ngoài trời"})`
                  : "3. Phòng cố định"}
              </span>
            </button>
          )}
          {onUploadBackgroundImage && (
            <label
              title={
                roomAnchorUrl
                  ? "Đổi ảnh bối cảnh (lưu ý: chỉ áp dụng khi bạn tạo lại Look 1 vì Look 2..N đang khóa theo Look 1)"
                  : "Tải lên hoặc đổi ảnh bối cảnh (Ref 3 cho Look 1)"
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/20 px-2.5 py-1 font-semibold text-fuchsia-100 hover:bg-fuchsia-500/30"
            >
              {uploadingBg ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Upload className="h-3 w-3" />
              )}
              <span>
                {activeBrief.backgroundImageUrl
                  ? "Đổi ảnh bối cảnh"
                  : "Tải ảnh bối cảnh (Ref 3)"}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingBg}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setUploadingBg(true);
                  try {
                    await onUploadBackgroundImage(file);
                  } finally {
                    setUploadingBg(false);
                  }
                }}
              />
            </label>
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
              <span>
                {isOutdoorCustomBg ? "3*. Look 1 Scene Anchor" : "3*. Look 1 Room Anchor"}
              </span>
            </button>
          )}
          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-200">
            4. Ảnh Set riêng ở từng thẻ Look bên dưới
          </span>
        </div>

        {!activeBrief.backgroundImageUrl && !roomAnchorUrl && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Chiến dịch đang dùng chế độ{" "}
                <strong>
                  {activeBrief.backgroundLabel || "Ngoài trời / Bối cảnh khác"}
                </strong>{" "}
                nhưng chưa có ảnh nền tham chiếu (Ref 3). Hãy tải ảnh bối cảnh lên trước khi tạo Look 1!
              </span>
            </div>
            {onUploadBackgroundImage && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-amber-300">
                {uploadingBg ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Tải ảnh bối cảnh ngay</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingBg}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setUploadingBg(true);
                    try {
                      await onUploadBackgroundImage(file);
                    } finally {
                      setUploadingBg(false);
                    }
                  }}
                />
              </label>
            )}
          </div>
        )}
      </div>

      {/* Per-Look Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {orderedScenes.map((scene) => {
          const isIntro = scene.sceneRole === "intro_bundle";
          const isLook1 = scene.sceneNumber === look1Scene?.sceneNumber;
          const sa: SceneAsset = activeAsset?.sceneAssets.find(
            (x) => x.sceneNumber === scene.sceneNumber
          ) ?? { sceneNumber: scene.sceneNumber, status: "idle" };
          const rawQa = angleQaReports[scene.sceneNumber] ?? sa.qaReport ?? null;
          const qa =
            rawQa &&
            !rawQa.stale &&
            (!rawQa.evaluatedImageUrl ||
              !sa.angleImageUrl ||
              rawQa.evaluatedImageUrl === sa.angleImageUrl)
              ? rawQa
              : null;
          const { item: assignedItem, index: itemIdx } =
            findAssignedItem(scene);
          const cropCheck = assignedItem
            ? checkWardrobeCropReady(assignedItem, stylingItems)
            : { ready: true, isCollage: false };
          const sceneEffMakeupId =
            scene.makeupPresetId ||
            (isIntro ? "bare_face" : makeupPresetId) ||
            DEFAULT_MAKEUP_PRESET_ID;
          const sceneMakeupObj =
            availableMakeups.find((m) => m.id === sceneEffMakeupId) ??
            activeCampaignMakeup;
          const sceneFaceRef = resolveKocFaceRef({
            kocFaceUrl: koc?.faceImageUrl,
            makeupPreset: sceneMakeupObj,
          });
          const hasSceneCustomFaceRef =
            !isIntro &&
            Boolean(scene.makeupPresetId) &&
            Boolean(sceneFaceRef.url) &&
            sceneFaceRef.url !== activeFaceRef.url;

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
                      : `Make: Theo 2.1 (${(availableMakeups.find((m) => m.id === makeupPresetId) ?? availableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ?? availableMakeups.find((m) => m.id === "korean_cafe") ?? availableMakeups[0])?.name || "Mặc định"})`}
                  </option>
                  {availableMakeups.map((m) => (
                    <option key={m.id} value={m.id}>
                      Make: {m.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 0-Token Pose Ref + 5 Camera Angles + Shuffle */}
              <PoseControlBar
                compact
                value={{
                  poseRefImageUrl: scene.poseRefImageUrl ?? null,
                  poseRefId: scene.poseRefId ?? null,
                  poseRefAssetType: scene.poseRefAssetType ?? null,
                  cameraAngle: scene.cameraAngle ?? null,
                  photoPosePresetId: scene.photoPosePresetId ?? null,
                }}
                outfitText={`${assignedItem?.name || ""} ${assignedItem?.englishVisualLock || ""}`.trim()}
                isOutdoor={isOutdoorCustomBg}
                isLipSync={scene.speakingMode === "veo_lip_sync"}
                isDance={Boolean(
                  !isIntro &&
                    !isPhotoMode &&
                    scene.trendPresetId &&
                    !isDeprecatedTrendPresetId(scene.trendPresetId)
                )}
                onChange={async (nextPose) => {
                  setSavingPresetScene(scene.sceneNumber);
                  try {
                    await onUpdateScenePresets(scene.sceneNumber, {
                      poseRefImageUrl: nextPose.poseRefImageUrl ?? null,
                      poseRefId: nextPose.poseRefId ?? null,
                      poseRefAssetType: nextPose.poseRefAssetType ?? null,
                      cameraAngle: nextPose.cameraAngle ?? null,
                      photoPosePresetId: nextPose.photoPosePresetId ?? null,
                    });
                  } finally {
                    setSavingPresetScene(null);
                  }
                }}
              />

              {scene.poseRefImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onDownloadUrl(
                      scene.poseRefImageUrl!,
                      `05-SC0${scene.sceneNumber}-pose-ref.jpg`
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-[11px] font-semibold text-violet-800 hover:bg-violet-100"
                >
                  <Download className="h-3 w-3" />
                  <span>Tải ảnh Pose Ref (Ref #{isIntro ? 4 : 5})</span>
                </button>
              )}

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

              {/* Generated Look Keyframe Preview (shows cropped outfit reference until Look image exists) — supports Drag & Drop (#11) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragOverScene !== scene.sceneNumber) {
                    setDragOverScene(scene.sceneNumber);
                  }
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragOverScene === scene.sceneNumber) {
                    setDragOverScene(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverScene(null);
                  const file = e.dataTransfer?.files?.[0];
                  if (!file) return;
                  if (!file.type.startsWith("image/")) {
                    onShowToast(
                      `File "${file.name}" không phải ảnh (chỉ hỗ trợ JPG/PNG/WebP).`
                    );
                    return;
                  }
                  void onUploadSceneImage(scene.sceneNumber, file);
                }}
                className={cn(
                  "relative aspect-[9/16] overflow-hidden rounded-xl border bg-stone-50 transition",
                  dragOverScene === scene.sceneNumber
                    ? "border-2 border-dashed border-violet-500 ring-2 ring-violet-400/60"
                    : "border-stone-200"
                )}
              >
                {dragOverScene === scene.sceneNumber && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-violet-950/75 p-4 text-center text-xs font-bold text-white backdrop-blur-[1px]">
                    <Upload className="mb-2 h-6 w-6 text-violet-300" />
                    <span>
                      Thả ảnh vào đây để upload cho SC-0{scene.sceneNumber}
                    </span>
                  </div>
                )}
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

                {hasSceneCustomFaceRef && (
                  <button
                    type="button"
                    onClick={() =>
                      onDownloadUrl(
                        sceneFaceRef.url,
                        `01-koc-face-SC0${scene.sceneNumber}-${sceneMakeupObj?.id || "custom"}.jpg`
                      )
                    }
                    title={`Tải ảnh Face KOC riêng cho SC-0${scene.sceneNumber} theo tone "${sceneFaceRef.label}"`}
                    className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-400 bg-fuchsia-50 px-2.5 py-1.5 text-[11px] font-bold text-fuchsia-800 hover:bg-fuchsia-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>1*. Face ({sceneFaceRef.label})</span>
                  </button>
                )}

                {!isIntro && assignedItem && (
                  assignedItem.imageUrl ? (
                    <button
                      type="button"
                      disabled={!cropCheck.ready || downloadingCropFor === scene.sceneNumber}
                      onClick={() =>
                        handleDownloadApprovedCrop(scene.sceneNumber, assignedItem)
                      }
                      title="Tải ảnh tham chiếu #4 — Ảnh Set đồ đã duyệt (ảnh crop riêng nếu từ collage)"
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-40"
                    >
                      {downloadingCropFor === scene.sceneNumber ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>4. Tải Ảnh Set</span>
                    </button>
                  ) : (
                    <span
                      title="Set đồ này trong Tủ đồ chưa có ảnh sản phẩm để đính kèm làm ảnh tham chiếu #4"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Thiếu ảnh Set #4</span>
                    </span>
                  )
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

                {sa.angleImageUrl && (() => {
                  const isQaRunning = angleQaLoadingScenes.includes(scene.sceneNumber);
                  const isQaQueued = angleQaQueuedScenes.includes(scene.sceneNumber);
                  return (
                    <button
                      type="button"
                      disabled={
                        isQaRunning ||
                        isQaQueued ||
                        (!isIntro && !cropCheck.ready)
                      }
                      onClick={() => runWithOutfitReference(scene, assignedItem, onRunLookQa)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-60",
                        isQaQueued
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      )}
                    >
                      {isQaRunning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isQaRunning
                          ? "Đang chấm QA..."
                          : isQaQueued
                            ? "Đang chờ..."
                            : isIntro
                              ? "Chấm QA Intro"
                              : "Chấm QA"}
                      </span>
                    </button>
                  );
                })()}
              </div>

              {/* Per-Look QA Score Card */}
              {qa && (
                <div className="space-y-1.5 rounded-xl border border-violet-200 bg-violet-50/70 p-2.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-violet-900">
                      QA Tổng hợp: {qa.overallScore}/100 ({qa.passed ? "Đạt" : "Cần sửa"})
                    </span>
                    <span className="text-[10px] text-zinc-600">
                      Face {qa.kocIdentityMatch}%
                      {qa.bodyProportionQa ? ` · Body ${qa.bodyProportionQa.score}%` : ""}
                      {" "}· Form {qa.silhouetteAndCutMatch}% · Màu {qa.colorAccuracy}%
                    </span>
                  </div>
                  {qa.bodyProportionQa && (
                    <div
                      className={`mt-1.5 rounded-lg border px-2 py-1 text-[10px] ${
                        qa.bodyProportionQa.passed
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-amber-200 bg-amber-50 text-amber-900"
                      }`}
                    >
                      <strong>
                        Body QA (Chuẩn Full-Body Xu · ngưỡng &gt;95%): {qa.bodyProportionQa.score}%{" "}
                        ({qa.bodyProportionQa.score > 95 ? "Đạt" : "Cần sửa dáng"})
                      </strong>
                      {qa.bodyProportionQa.measurementMethodVi && (
                        <div>Cách đo: {qa.bodyProportionQa.measurementMethodVi}</div>
                      )}
                      {qa.bodyProportionQa.unevaluatedReasonVi && (
                        <div>Phần chưa đánh giá được: {qa.bodyProportionQa.unevaluatedReasonVi}</div>
                      )}
                      {qa.bodyProportionQa.occludedLandmarks.length > 0 && (
                        <div>Mốc bị che: {qa.bodyProportionQa.occludedLandmarks.join(", ")}</div>
                      )}
                    </div>
                  )}
                  {qa.issues?.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-[10px] text-rose-700">
                      {qa.issues.slice(0, 3).map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                  {qa.motionReadiness && (
                    <ImageMotionReadinessBadge
                      motionReadiness={qa.motionReadiness}
                      variant="light"
                      onCopySuggestion={() =>
                        onShowToast("Đã copy gợi ý chỉnh motion từ QA ảnh!")
                      }
                    />
                  )}
                  {(qa.fullFixedPrompt || qa.issues?.length > 0) && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold text-emerald-700">
                        ✓ Đã tự gắn các điểm cần sửa từ QA vào Prompt 4-ref của SC-0{scene.sceneNumber}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyLookPrompt(scene, assignedItem)}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-700"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        <span>Copy Prompt 4-ref sửa lỗi (khóa đủ KOC + Phòng + Set)</span>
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
