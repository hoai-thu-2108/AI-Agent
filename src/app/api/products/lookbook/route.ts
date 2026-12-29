import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  kocProfiles,
  kocWardrobe,
  products,
  videoAssets,
  videoBriefs,
} from "@/db/schema";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithKeyAndModelFallback,
} from "@/lib/ai/clients";
import { getActingModeVeoDirective } from "@/lib/ai/skills/veo-prompt-craft.skill";
import {
  getHumanRealismDirective,
  normalizeMotionPlanV4,
  resolveHumanRealismEnvironment,
} from "@/lib/ai/skills/human-realism.skill";
import {
  assignCampaignChoreographyPlan,
  createFreshChoreographySeed,
  formatAssignedChoreographyPromptBlock,
  type AssignedSceneChoreography,
} from "@/lib/ai/expression-choreography-bank";
import {
  softenGlassSkinDirective,
  stripWardrobePositionTag,
} from "@/lib/lookbook-prompt";
import {
  LOOKBOOK_BLUEPRINTS,
  buildIntroBundlePromptDirective,
  checkLookbookRegenerateBlocked,
  scoreLookbookStoryboard,
} from "@/lib/lookbook-blueprints";
import { buildRef40IngredientsVeoPrompt } from "@/lib/lookbook-prompt";
import { detectIsCollageItem } from "@/lib/wardrobe-crop";
import {
  TIKTOK_TREND_PRESET_MAP,
  buildTrendStoryboardDirective,
  formatTrendActionDescriptionVi,
  looksLikeDanceActionVi,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import {
  assignPhotoDirectionForLook,
  PHOTO_LOOKBOOK_VIBES,
} from "@/lib/ai/skills/lookbook-photo-poses.skill";
import {
  DEFAULT_MAKEUP_PRESETS,
  DEFAULT_MAKEUP_PRESET_ID,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  getKocDefaultNailPresetId,
  resolveNailPresetDirective,
  type ActingMode,
  type AudioBeatMap,
  type LookbookBackgroundType,
  type LookbookCampaignConfig,
  type LookbookHookTheme,
  type LookbookIntroStyle,
  type LookbookOutputMode,
  type MotionMode,
  type PhotoLookbookVibe,
  type TrendSelectionMode,
  type LookbookOutdoorCameraMode,
  type LookbookTemplateId,
  type ProductAnalysis,
  type SceneActionBeat,
  type StylingAccessoryItem,
  type VideoBriefScene,
} from "@/types/agent";

export const maxDuration = 60;

export type { LookbookHookTheme, LookbookTemplateId };

const LookbookMotionPlanSchema = z
  .object({
    intent: z.string().optional(),
    primaryAction: z.string().optional(),
    startingPose: z.string().optional(),
    gazeTarget: z.string().optional(),
    expressionTrigger: z.string().optional(),
    expressionRelease: z.string().optional(),
    weightTransfer: z.string().optional(),
    secondaryMotion: z.array(z.string()).optional(),
    settleState: z.string().optional(),
    cameraBehavior: z.string().optional(),
    phases: z
      .array(
        z.object({
          startSec: z.number().optional(),
          endSec: z.number().optional(),
          action: z.string().optional(),
        })
      )
      .optional(),
  })
  .optional();

const LookbookSceneSchema = z.object({
  sceneNumber: z.number().optional(),
  title: z.string(),
  durationSec: z.number().optional(),
  shotType: z.string().optional().default("Full-body 9:16"),
  cameraMovement: z.string().optional().default("Static tripod"),
  actionDescription: z.string(),
  expressionAndGaze: z.string().optional().default("Natural relaxed editorial gaze"),
  microActions: z.array(z.string()).optional().default([]),
  productFocus: z.array(z.string()).optional().default([]),
  onScreenText: z
    .string()
    .optional()
    .default("")
    .describe("Ngắn gọn 3-8 chữ hoặc chuỗi rỗng nếu hookTheme là clean_no_text"),
  motionPlan: LookbookMotionPlanSchema.describe(
    "Structured Human Realism V4 motion plan (1 clear physical intent, startingPose, weightTransfer, gazeTarget, settleState, phases within clip duration)"
  ),
  imagePrompt: z
    .string()
    .optional()
    .default("")
    .describe(
      "Leave empty string '' in Stage 1 (Agent 03b compiles detailed imagePrompts upon Step 2 approval)."
    ),
  veoVideoPrompt: z
    .string()
    .optional()
    .default("")
    .describe(
      "Leave empty string '' in Stage 1 (Agent 04v Vision Video Director compiles 4-layer Veo prompts from real Step 3 images)."
    ),
});

const LookbookBriefSchema = z.object({
  campaignTitle: z.string().optional().default("Lookbook Phối Đồ Cùng Xu"),
  aestheticStyle: z.string().optional().default("Korean Minimalist Lookbook"),
  targetAudience: z.string().optional().default("Nữ 18-28 tuổi yêu thích phối đồ"),
  conceptSummary: z.string().optional().default("Video Lookbook thử nhanh nhiều set đồ ghép nhạc trend"),
  hook3s: z.string().optional().default("Phối đồ 1m67 48kg cùng Xu"),
  cta: z.string().optional().default("Bình luận số Look bạn thích nhất nhé!"),
  scenes: z.array(LookbookSceneSchema).min(1),
});

function parseStructuredJson<S extends z.ZodTypeAny>(rawText: string, schema: S): z.infer<S> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  const jsonSlice =
    firstBrace >= 0 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;
  const parsed: unknown = JSON.parse(jsonSlice);
  return schema.parse(parsed);
}

const LOOKBOOK_SUBAGENT_3A_JSON_CONTRACT = `
RETURN STRICT VALID JSON ONLY (NO markdown fences, NO commentary) matching this exact structure:
{
  "campaignTitle": "string (Vietnamese title)",
  "aestheticStyle": "string (e.g. Korean Minimalist Lookbook)",
  "targetAudience": "string (Vietnamese target audience)",
  "conceptSummary": "string (concise 1-2 sentence Vietnamese concept summary)",
  "hook3s": "string (short punchy Vietnamese 3s text hook)",
  "cta": "string (natural Hanoi Vietnamese CTA)",
  "scenes": [
    {
      "sceneNumber": 1,
      "title": "string (short Vietnamese scene title)",
      "durationSec": 4,
      "shotType": "string (9:16 framing)",
      "cameraMovement": "string (camera axis/movement)",
      "actionDescription": "string (concise 1-sentence Vietnamese outline for this Look)",
      "expressionAndGaze": "string (short Vietnamese vibe/gaze cue)",
      "microActions": ["string (1-2 short cues)"],
      "productFocus": ["string (1-2 key garment details)"],
      "onScreenText": "string (3-8 Vietnamese words, or empty string if clean_no_text)"
    }
  ]
}`;

const OUTDOOR_TRAVEL_CAMERA_ANGLES: Array<{
  id: string;
  shotType: string;
  cameraMovement: string;
  enDirective: string;
}> = [
  {
    id: "side_profile_tracking",
    shotType: "Side-profile full-body tracking shot (camera perpendicular to KOC, 9:16)",
    cameraMovement: "Candid handheld iPhone side-tracking follow at normal walking speed",
    enDirective:
      "Side-angle handheld iPhone camera walking parallel beside KOC at real-time everyday walking speed (subtle natural handheld micro-shake, NEVER slow-motion), capturing lively outfit motion and scenic parallax.",
  },
  {
    id: "low_angle_hero",
    shotType: "Wide-medium slight low-angle upward hero shot (9:16)",
    cameraMovement: "Handheld low-angle real-time step-in upward",
    enDirective:
      "Slight low-angle upward handheld smartphone perspective (~10-15° upward tilt from waist height) elongating her 167cm legs naturally against the sky/scenery, with a brisk natural step-in (NO slow-motion).",
  },
  {
    id: "left_3_4_pan",
    shotType: "Left 3/4 angled full-body shot (shifted ~20° left, 9:16)",
    cameraMovement: "Natural handheld left-to-right arc pan (real-time pace)",
    enDirective:
      "Handheld smartphone shifted ~20° to the left side of the same outdoor location, following her pose with a natural friend-filmed left-to-right arc pan at real-time speed.",
  },
  {
    id: "right_3_4_pan",
    shotType: "Right 3/4 angled full-body shot (shifted ~20° right, 9:16)",
    cameraMovement: "Natural handheld right-to-left arc pan (real-time pace)",
    enDirective:
      "Handheld smartphone shifted ~20° to the right side of the same outdoor location, following her movement with a natural friend-filmed right-to-left arc pan at real-time speed.",
  },
  {
    id: "brisk_zoom_in",
    shotType: "Full-body to medium 3/4 framing (9:16)",
    cameraMovement: "Natural handheld phone step-in / zoom-in (real-time pace)",
    enDirective:
      "Starts at full-body outdoor framing and steps/zooms in naturally at real-time TikTok vlog pace toward upper-body/waist to highlight fabric texture and candid expression (NEVER slow dreamy glide).",
  },
  {
    id: "brisk_zoom_out",
    shotType: "Medium-full expanding to wide scenic full-body (9:16)",
    cameraMovement: "Natural handheld pull-back reveal (real-time pace)",
    enDirective:
      "Starts medium-full and steps smoothly backward at real-time handheld speed to reveal her tall slender silhouette immersed in the expansive outdoor landscape.",
  },
  {
    id: "subtle_high_angle",
    shotType: "Subtle editorial high-angle (~15° above, full-body 9:16)",
    cameraMovement: "Natural handheld elevated angle tilt downward",
    enDirective:
      "Subtle handheld high-angle (~15° elevated, stepped far enough back so head stays small and 167cm legs remain long and proportional — never distorted bobblehead), real-time candid phone movement.",
  },
];

function buildOutdoorDynamicAnglesBlock(lookCount: number): string {
  const lines: string[] = [];
  for (let i = 0; i < lookCount; i++) {
    const angle =
      OUTDOOR_TRAVEL_CAMERA_ANGLES[i % OUTDOOR_TRAVEL_CAMERA_ANGLES.length];
    lines.push(
      `- Look ${i + 1}: [${angle.id}] Shot="${angle.shotType}" | Camera="${angle.cameraMovement}" — ${angle.enDirective}`
    );
  }
  return lines.join("\n");
}

function buildLookbookEnvironmentPromptBlock(params: {
  backgroundType: LookbookBackgroundType;
  outdoorCameraMode?: LookbookOutdoorCameraMode;
  resolvedBgLabel: string;
  setCount: number;
  category?: "clothing" | "dress" | "footwear";
}): string {
  const { backgroundType, outdoorCameraMode, resolvedBgLabel, setCount, category = "dress" } = params;
  const isDynamicOutdoor =
    backgroundType === "outdoor_custom" && outdoorCameraMode === "dynamic_travel_angle";
  const env = resolveHumanRealismEnvironment({
    backgroundType,
    outdoorCameraMode,
    hasLockedBackground: true,
  });
  const realismRules = getHumanRealismDirective({
    stage: "storyboard",
    category,
    deliveryMode: "visual_music_only",
    environment: env,
    clipSec: 4,
  });

  const envHeader =
    backgroundType === "outdoor_custom"
      ? isDynamicOutdoor
        ? `- Outdoor Travel Vlog Environment (SAME location & lighting, DIVERSE camera angles — HIGHEST PRIORITY OVERRIDE): "${resolvedBgLabel}" — keep the EXACT same outdoor location, sky color, scenery palette, and natural ambient daylight across all scenes so it feels like one cohesive real trip, while giving EACH Look its own fresh camera angle & movement below.
- CRITICAL ENVIRONMENT OVERRIDE: STRICTLY IGNORE & REPLACE any indoor apartment room, warm off-white walls, dark walnut wood flooring, locked static tripod, or indoor doorway references inside the Blueprint template below.
- ASSIGNED PER-LOOK CAMERA ANGLES (MUST APPLY EXACTLY IN EACH LOOK'S shotType, cameraMovement, imagePrompt & veoVideoPrompt):
${buildOutdoorDynamicAnglesBlock(setCount)}`
        : `- Locked Outdoor / Custom Environment (IDENTICAL across ALL scenes — HIGHEST PRIORITY OVERRIDE): "${resolvedBgLabel}" — stationary locked eye-level tripod (ZERO handheld camera shake), exact same outdoor/custom location, ground surface, background scenery, natural ambient lighting, and framing across every scene.
- CRITICAL ENVIRONMENT OVERRIDE: STRICTLY IGNORE & REPLACE any indoor apartment room, warm off-white walls, dark walnut wood flooring, or indoor doorway references inside the Blueprint template below. Adapt the exact camera rhythm, pose beats, and transitions naturally to "${resolvedBgLabel}" (e.g., for doorway_walk_editorial, step smoothly into frame from the left side along the outdoor pathway instead of an apartment doorway).`
      : `- Locked Background Room (IDENTICAL across ALL scenes): "${resolvedBgLabel}" — stationary locked eye-level tripod (ZERO handheld shake, ZERO outdoor wind), exact same walls, dark walnut floor, lighting, and framing across every scene.`;

  return `${envHeader}\n\n${realismRules}`;
}

interface LookbookSetDescriptor {
  id: number;
  name: string;
  englishVisualLock: string;
  colorTags: string[];
}

function normalizeLookbookScenes(params: {
  rawScenes: Array<z.infer<typeof LookbookSceneSchema>>;
  orderedSets: LookbookSetDescriptor[];
  templateId: LookbookTemplateId;
  hookTheme: LookbookHookTheme;
  includeIntroBundle: boolean;
  introStyle: LookbookIntroStyle;
  actingMode: ActingMode;
  motionMode?: MotionMode;
  trendSelectionMode?: TrendSelectionMode;
  audioBeatMap?: AudioBeatMap | null;
  nailPresetId: string;
  nailDirective: string;
  heightCm: number;
  weightKg: number;
  heightText: string;
  hairDirective?: string | null;
  backgroundType: LookbookBackgroundType;
  outdoorCameraMode?: LookbookOutdoorCameraMode;
  resolvedBgLabel: string;
  introDirective: string;
  choreographyPlan?: AssignedSceneChoreography[];
}): VideoBriefScene[] {
  const {
    rawScenes,
    orderedSets,
    templateId,
    hookTheme,
    includeIntroBundle,
    introStyle,
    actingMode,
    motionMode = "pose_default",
    trendSelectionMode = "auto_by_accessories",
    audioBeatMap = null,
    nailPresetId,
    heightText,
    backgroundType,
    outdoorCameraMode,
    choreographyPlan,
  } = params;

  const bp = LOOKBOOK_BLUEPRINTS[templateId];
  const isDynamicOutdoor =
    backgroundType === "outdoor_custom" && outdoorCameraMode === "dynamic_travel_angle";
  const totalScenes = orderedSets.length + (includeIntroBundle ? 1 : 0);
  const normalizedScenes: VideoBriefScene[] = [];

  for (let idx = 0; idx < totalScenes; idx++) {
    const isIntro = includeIntroBundle && idx === 0;
    const lookIndex = includeIntroBundle ? idx - 1 : idx;
    const assignedSet = isIntro ? null : orderedSets[lookIndex];
    const rawSc = rawScenes[idx];

    const structuredBeats: SceneActionBeat[] = isIntro
      ? [
          {
            startSec: 0,
            endSec: 2.0,
            beatType:
              introStyle === "rack_touch" ? "intro_rack_reveal" : "intro_arm_bundle_hold",
            description:
              introStyle === "rack_touch"
                ? "Đứng cạnh giá treo chữ A lướt tay chạm nhẹ các set đồ"
                : "Ôm gọn chồng đồ trước ngực khoe bảng màu các set (0 móc treo)",
          },
          {
            startSec: 2.0,
            endSec: 4.0,
            beatType: "intro_beat_trigger",
            description: "Nháy mắt / nghiêng đầu cười nhẹ tạo nhịp chuyển vào Look 1",
          },
        ]
      : bp.requiredActionBeats.map((rb) => ({
          startSec: rb.startSec,
          endSec: rb.endSec,
          beatType: rb.beatType,
          description: rb.labelVi,
        }));

    const fallbackText =
      hookTheme === "clean_no_text"
        ? ""
        : isIntro
          ? `${orderedSets.length} set phối đồ ${heightText}`
          : `Look ${lookIndex + 1} · ${(assignedSet?.colorTags.slice(0, 2).join(" + ") || "OOTD")}`;

    const rawText = (rawSc?.onScreenText || "").trim();
    const resolvedOnScreenText =
      hookTheme === "clean_no_text"
        ? ""
        : rawText && rawText.split(/\s+/).length <= 12
          ? rawText
          : fallbackText;

    const defaultTitle = isIntro
      ? `Intro Nhá Hàng (${introStyle === "rack_touch" ? "Giá Treo Chữ A" : "Ôm Chồng Đồ"})`
      : `Look ${lookIndex + 1}: ${assignedSet?.name.slice(0, 38) || `Set ${lookIndex + 1}`}`;

    const assignedOutdoorAngle =
      isDynamicOutdoor && !isIntro
        ? OUTDOOR_TRAVEL_CAMERA_ANGLES[lookIndex % OUTDOOR_TRAVEL_CAMERA_ANGLES.length]
        : null;

    const assignedChoreo =
      choreographyPlan?.find((c) => c.sceneNumber === idx + 1) ?? null;
    const sceneActingPlan = assignedChoreo?.actingPlan ?? null;
    const resolvedExpressionAndGaze =
      rawSc?.expressionAndGaze?.trim() ||
      sceneActingPlan?.peakExpression ||
      (isIntro
        ? "Mặt mộc tươi tắn, ánh mắt thân thiện nhìn camera"
        : "Biểu cảm tự nhiên theo nhịp Template, ánh mắt chuyển động có lý do");
    const resolvedMicroActions =
      rawSc?.microActions?.length
        ? rawSc.microActions.slice(0, 3)
        : sceneActingPlan?.primaryAction
          ? [sceneActingPlan.primaryAction]
          : [];

    const isRef40Look = templateId === "doorway_walk_editorial" && !isIntro;
    const assignedTrendPresetId =
      motionMode === "tiktok_dance" && !isIntro
        ? resolveTrendPresetForScene({
            selectionMode: trendSelectionMode,
            outfitText: `${assignedSet?.name || ""} ${assignedSet?.englishVisualLock || ""}`,
            sceneIndex: lookIndex,
            audioBeatMap,
          })
        : null;
    const assignedTrendPreset = assignedTrendPresetId
      ? TIKTOK_TREND_PRESET_MAP[assignedTrendPresetId]
      : null;

    // Progressive Stage 1: defer imagePrompt to Step 2 approval (Agent 03b) and veoVideoPrompt to Step 3 image approval (Agent 04v Vision Director)
    const resolvedImagePrompt = "";
    const resolvedVeoPrompt = "";

    const clipSec: 4 | 6 | 8 = isIntro
      ? 4
      : assignedTrendPreset
        ? assignedTrendPreset.recommendedClipSec
        : bp.clipDurationSec;
    const motionPlan = normalizeMotionPlanV4(rawSc?.motionPlan, clipSec, {
      templateId,
      sceneRole: isIntro ? "intro_bundle" : "look_tryon",
      intent: isIntro
        ? "Tease selected outfit palette before transformation"
        : `Showcase Look ${lookIndex + 1} silhouette and fit`,
      primaryAction:
        rawSc?.actionDescription?.trim() ||
        (isIntro
          ? introStyle === "rack_touch"
            ? "Rest one hand lightly on A-frame rack and sweep free arm to present outfits"
            : "Hold draped bundle on dedicated forearm and sweep free arm outward"
          : bp.requiredActionBeats[1]?.enDirective || "Reveal garment silhouette with weight transfer"),
      startingPose: isIntro
        ? introStyle === "rack_touch"
          ? "Standing beside A-frame rack with one hand resting lightly on hanging garments"
          : "Standing relaxed holding folded outfit bundle securely over one forearm"
        : "Grounded contrapposto stance in center frame matching scene framing",
      gazeTarget: "Camera lens or garment detail with motivated eye transition",
      settleState: isIntro
        ? "Hold warm friendly eye contact ready for Look 1 cut"
        : isRef40Look
          ? "Pivot smoothly left and walk calmly out of frame"
          : "Settle into balanced posture with soft natural expression for clean cut",
      cameraBehavior:
        assignedOutdoorAngle?.cameraMovement ||
        rawSc?.cameraMovement ||
        bp.expectedCameraAxis,
      phases: structuredBeats.map((b) => ({
        startSec: b.startSec,
        endSec: b.endSec,
        action: b.description || b.beatType,
      })),
    });

    normalizedScenes.push({
      sceneNumber: idx + 1,
      title: rawSc?.title?.trim() || defaultTitle,
      durationSec: isIntro
        ? 1.8
        : assignedTrendPreset
          ? assignedTrendPreset.recommendedClipSec
          : isRef40Look
            ? bp.clipDurationSec
            : bp.targetLookSec,
      recommendedClipSec: clipSec,
      purpose: isIntro
        ? `Intro Tease (${introStyle === "rack_touch" ? "Giá chữ A" : "Ôm chồng đồ"})`
        : `Lookbook Try-On — Look ${lookIndex + 1}`,
      shotType: isIntro
        ? "Medium-full 9:16 (Intro)"
        : assignedTrendPreset?.framing === "medium_upper_body"
          ? "Medium upper-body 9:16 (Mid-thigh up)"
          : assignedOutdoorAngle?.shotType ||
            rawSc?.shotType ||
            `${bp.expectedFraming} (9:16)`,
      cameraMovement:
        assignedOutdoorAngle?.cameraMovement ||
        rawSc?.cameraMovement ||
        bp.expectedCameraAxis,
      actionDescription:
        assignedTrendPreset && assignedTrendPresetId
          ? looksLikeDanceActionVi(rawSc?.actionDescription)
            ? rawSc!.actionDescription.trim()
            : formatTrendActionDescriptionVi(assignedTrendPresetId)
          : rawSc?.actionDescription ||
            (isIntro
              ? "Cầm/giới thiệu cụm đồ nhá hàng trước khi biến hình"
              : bp.requiredActionBeats.map((b) => b.labelVi).join(" → ")),
      expressionAndGaze: resolvedExpressionAndGaze,
      microActions: resolvedMicroActions,
      productFocus: (rawSc?.productFocus ?? []).slice(0, 3),
      speakingMode: "silent_broll",
      voice: "",
      onScreenText: resolvedOnScreenText,
      imagePrompt: resolvedImagePrompt,
      veoVideoPrompt: resolvedVeoPrompt,
      veoPromptSource: "draft",
      transitionHint: bp.expectedTransitionHint,
      makeupPresetId: isIntro ? "bare_face" : null,
      hairPresetId: null,
      nailPresetId,
      assignedWardrobeItemId: assignedSet?.id ?? null,
      sceneRole: isIntro ? "intro_bundle" : "look_tryon",
      framingEnum: isIntro
        ? "medium_closeup_intro"
        : assignedTrendPreset?.framing === "medium_upper_body"
          ? "medium_upper_body"
          : bp.expectedFraming,
      cameraAxisEnum: bp.expectedCameraAxis,
      actionBeats: structuredBeats,
      actingMode,
      motionMode,
      trendSelectionMode,
      trendPresetId: assignedTrendPresetId,
      motionPlan,
      motionEnriched: false,
      actingPlan: sceneActingPlan,
      promptSource: "ai",
    });
  }

  return normalizedScenes;
}

const HOOK_THEME_DIRECTIVES: Record<LookbookHookTheme, string> = {
  color_pairing: `HOOK THEME = "PHỐI MÀU (COLOR-PAIRING)" — Tạo hook tò mò về cách kết hợp màu sắc dựa trên đúng bảng màu các set đồ (VD: "Màu nâu kết hợp màu kem sữa thì ra vibe gì?", "3 công thức phối màu trung tính cho dáng 1m67"). Nhãn onScreenText mỗi cảnh nêu rõ tên công thức màu (VD: "Look 1 · Đen + Nâu caramel", tối đa 8 chữ).`,
  tryon_haul_rating: `HOOK THEME = "TRY-ON HAUL CHẤM ĐIỂM" — Tạo hook kéo bình luận chọn set đẹp nhất (VD: "1m67 48kg thử nhanh 4 set đồ mới — chấm điểm set nào đỉnh nhất?"). Nhãn onScreenText mỗi cảnh ghi rõ "Look 1", "Look 2"... kèm 2-3 từ điểm nhấn.`,
  occasion_styling: `HOOK THEME = "PHỐI ĐỒ THEO HOÀN CẢNH" — Gắn mỗi set với 1 dịp mặc cụ thể (đi cafe, đi học, đi làm, hẹn hò cuối tuần — VD: "Cuối tuần đi cafe hay hẹn hò mặc set nào?"). Nhãn onScreenText ghi dịp mặc ngắn gọn cho từng cảnh.`,
  clean_no_text: `HOOK THEME = "CLEAN AESTHETIC (KHÔNG CHỮ TRÊN VIDEO)" — Toàn bộ onScreenText của các cảnh BẮT BUỘC để chuỗi rỗng "". Chỉ viết hook3s & cta gọn để dùng cho caption đăng bài; video sạch 100% tập trung vào visual & chuyển cảnh bắt beat nhạc trend.`,
};

function buildPhotoCarouselScenes(params: {
  orderedSets: LookbookSetDescriptor[];
  photoVibe: PhotoLookbookVibe;
  isOutdoor: boolean;
  nailPresetId: string;
}): VideoBriefScene[] {
  const usedPoseIds = new Set<string>();
  return params.orderedSets.map((set, idx) => {
    const assigned = assignPhotoDirectionForLook({
      lookIndex: idx,
      outfitText: `${set.name} ${stripWardrobePositionTag(set.englishVisualLock)}`,
      vibe: params.photoVibe,
      isOutdoor: params.isOutdoor,
      usedPoseIds,
    });
    return {
      sceneNumber: idx + 1,
      title: `Look ${idx + 1}: ${set.name}`,
      purpose: `Ảnh Lookbook TikTok — Look ${idx + 1} (${assigned.pose.labelVi})`,
      durationSec: 0,
      recommendedClipSec: 4,
      shotType: "Full body 9:16 editorial",
      framingEnum: "full_body_centered",
      cameraAxisEnum: "static_tripod_locked",
      cameraMovement: "Static still photo",
      actionDescription: assigned.pose.poseVi,
      expressionAndGaze: assigned.expression.expressionVi,
      microActions: [
        `Dáng pose: ${assigned.pose.labelVi}`,
        `Sắc thái: ${assigned.expression.labelVi}`,
      ],
      productFocus: [set.name],
      onScreenText: "",
      voice: "",
      speakingMode: "silent_broll",
      transitionHint: undefined,
      imagePrompt: "",
      veoVideoPrompt: "",
      veoPromptSource: "draft",
      promptSource: "ai",
      sceneRole: "look_tryon",
      actingMode: "expressive_anti_ai",
      actingPlan: null,
      motionMode: "pose_default",
      trendSelectionMode: "auto_by_accessories",
      trendPresetId: null,
      motionEnriched: true,
      actionBeats: [],
      assignedWardrobeItemId: set.id,
      hairPresetId: null,
      makeupPresetId: null,
      nailPresetId: params.nailPresetId,
    };
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      wardrobeItemIds?: number[];
      title?: string;
      templateId?: LookbookTemplateId;
      hookTheme?: LookbookHookTheme;
      mainIdea?: string | null;
      customHookHint?: string;
      bgmTrackUrl?: string | null;
      audioBeatMap?: AudioBeatMap | null;
      backgroundType?: LookbookBackgroundType;
      outdoorCameraMode?: LookbookOutdoorCameraMode;
      backgroundImageUrl?: string | null;
      backgroundLabel?: string | null;
      includeIntroBundle?: boolean;
      introStyle?: LookbookIntroStyle;
      actingMode?: ActingMode;
      motionMode?: MotionMode;
      trendSelectionMode?: TrendSelectionMode;
      nailPresetId?: string | null;
      outputMode?: LookbookOutputMode;
      photoVibe?: PhotoLookbookVibe;
      deferStoryboard?: boolean;
    };

    const rawIds = Array.isArray(body.wardrobeItemIds)
      ? body.wardrobeItemIds.filter((id) => Number.isInteger(id) && id > 0)
      : [];

    if (rawIds.length < 2) {
      return NextResponse.json(
        { error: "Hãy chọn ít nhất 2 set đồ trong Tủ đồ để tạo Video Lookbook." },
        { status: 400 }
      );
    }

    const outputMode: LookbookOutputMode =
      body.outputMode === "photo_carousel" ? "photo_carousel" : "video";
    const isPhotoMode = outputMode === "photo_carousel";
    const photoVibe: PhotoLookbookVibe =
      body.photoVibe === "cool_editorial" ? "cool_editorial" : "natural_pretty";

    const includeIntroBundle = isPhotoMode ? false : Boolean(body.includeIntroBundle);
    const introStyle: LookbookIntroStyle =
      body.introStyle === "rack_touch" ? "rack_touch" : "arm_bundle";
    const actingMode: ActingMode = isPhotoMode
      ? "expressive_anti_ai"
      : body.actingMode === "expressive_anti_ai"
        ? "expressive_anti_ai"
        : "template_clone";
    const motionMode: MotionMode = isPhotoMode
      ? "pose_default"
      : normalizeMotionMode(body.motionMode);
    const trendSelectionMode: TrendSelectionMode = normalizeTrendSelectionMode(
      body.trendSelectionMode
    );

    const maxSets = includeIntroBundle ? 9 : 10;
    const selectedIds = rawIds.slice(0, maxSets);

    const db = getDb();
    const [kocRows, wardrobeRows] = await Promise.all([
      db.select().from(kocProfiles).limit(1),
      db
        .select()
        .from(kocWardrobe)
        .where(inArray(kocWardrobe.id, selectedIds)),
    ]);

    const koc = kocRows[0] ?? null;
    if (!koc) {
      return NextResponse.json(
        { error: "Hãy thiết lập KOC AI cố định (/koc) trước khi tạo Video Lookbook." },
        { status: 400 }
      );
    }

    // Preserve user selection order
    const rowMap = new Map(wardrobeRows.map((r) => [r.id, r]));
    const orderedSets = selectedIds
      .map((id) => rowMap.get(id))
      .filter((r): r is (typeof wardrobeRows)[number] => Boolean(r));

    if (orderedSets.length < 2) {
      return NextResponse.json(
        { error: "Không tìm thấy đủ set đồ đã chọn trong Tủ đồ." },
        { status: 404 }
      );
    }

    const templateId: LookbookTemplateId =
      body.templateId && body.templateId in LOOKBOOK_BLUEPRINTS
        ? body.templateId
        : "paper_doll_match_cut";
    const bp = LOOKBOOK_BLUEPRINTS[templateId];

    const hookTheme: LookbookHookTheme =
      body.hookTheme && body.hookTheme in HOOK_THEME_DIRECTIVES
        ? body.hookTheme
        : "color_pairing";

    const nailPresetId =
      body.nailPresetId || koc.defaultNailPresetId || getKocDefaultNailPresetId(koc.makeupPresets);
    const nailDirective = resolveNailPresetDirective(nailPresetId);

    const backgroundType: LookbookBackgroundType =
      body.backgroundType === "outdoor_custom" ? "outdoor_custom" : "indoor_home";
    const outdoorCameraMode: LookbookOutdoorCameraMode | undefined =
      backgroundType === "outdoor_custom"
        ? body.outdoorCameraMode === "locked_match_cut"
          ? "locked_match_cut"
          : "dynamic_travel_angle"
        : undefined;
    const isDynamicOutdoor =
      backgroundType === "outdoor_custom" &&
      outdoorCameraMode === "dynamic_travel_angle";
    const mainIdea = typeof body.mainIdea === "string" ? body.mainIdea.trim() : "";

    const homeBgs = koc.homeBackgrounds ?? [];
    const matchedBg =
      backgroundType === "outdoor_custom"
        ? null
        : homeBgs.find((b) => b.imageUrl === body.backgroundImageUrl) ??
          homeBgs.find((b) => bp.recommendedRoomRegex.test(b.name)) ??
          homeBgs[0];
    // CRITICAL: Never fall back to indoor homeBgs[0] when user selected outdoor_custom without uploading yet
    const resolvedBgUrl =
      backgroundType === "outdoor_custom"
        ? body.backgroundImageUrl?.trim() || null
        : body.backgroundImageUrl || matchedBg?.imageUrl || null;
    const resolvedBgLabel =
      backgroundType === "outdoor_custom"
        ? body.backgroundLabel?.trim() || "Bối cảnh ngoài trời / Tùy chỉnh"
        : body.backgroundLabel || matchedBg?.name || "Phòng khách chính (Toàn thân)";

    const heightCm = koc.heightCm || 167;
    const weightKg = koc.weightKg || 48;
    const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

    const allColorTags = Array.from(
      new Set(orderedSets.flatMap((s) => s.colorTags))
    );
    const colorSummary = allColorTags.length
      ? allColorTags.slice(0, 5).join(", ")
      : "neutral minimalist tones";

    const setsManifest = orderedSets
      .map(
        (s, idx) =>
          `Look ${idx + 1} [wardrobeItemId=${s.id}]: "${s.name}" | Colors: [${s.colorTags.join(", ") || "neutral"}] | Styles: [${s.styleTags.join(", ") || "Korean minimalist"}] | English Visual Lock: "${s.englishVisualLock}"`
      )
      .join("\n");

    const totalScenes = orderedSets.length + (includeIntroBundle ? 1 : 0);
    const introDirective = includeIntroBundle
      ? buildIntroBundlePromptDirective({
          introStyle,
          setCount: orderedSets.length,
          colorSummary,
        })
      : "";

    const choreographyPlan: AssignedSceneChoreography[] =
      actingMode === "expressive_anti_ai"
        ? assignCampaignChoreographyPlan({
            templateId,
            deliveryMode: "visual_music_only",
            category: "dress",
            isOutdoor: backgroundType === "outdoor_custom",
            isIntroArmBundle: introStyle === "arm_bundle",
            actingMode,
            seed: createFreshChoreographySeed(`lookbook-post-${templateId}-${orderedSets.length}`),
            scenes: Array.from({ length: totalScenes }, (_, idx) => {
              const isIntroSc = includeIntroBundle && idx === 0;
              const sObj = isIntroSc ? null : orderedSets[includeIntroBundle ? idx - 1 : idx];
              return {
                sceneNumber: idx + 1,
                isIntro: isIntroSc,
                outfitText: sObj ? `${sObj.name} ${sObj.englishVisualLock}` : "",
              };
            }),
          })
        : [];
    const choreographyPlanBlock =
      choreographyPlan.length > 0
        ? formatAssignedChoreographyPromptBlock(choreographyPlan, templateId, introStyle)
        : "";
    const postRawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
    const postAvailableMakeups = postRawMakeups.some((m) => m.id === "bare_face")
      ? postRawMakeups
      : [DEFAULT_MAKEUP_PRESETS[0], ...postRawMakeups];
    const activeMakeupMeta =
      postAvailableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
      postAvailableMakeups.find((m) => m.id === "korean_cafe") ??
      postAvailableMakeups.find((m) => m.id === "daily_clean") ??
      postAvailableMakeups[0];
    const activeHairMeta = KOC_HAIR_PRESETS[0];

    const postDancePromptBlock =
      motionMode === "tiktok_dance"
        ? [
            "=== HIGHEST PRIORITY OVERRIDE: TIKTOK TREND DANCE MODE (6s per Look) ===",
            "User selected Motion Mode = 'tiktok_dance'. For EVERY Look scene (except Intro SC-01 if enabled), IGNORE static standing/turning editorial poses from the Template Blueprint and write crisp Vietnamese `actionDescription`, `expressionAndGaze`, and `microActions` matching the assigned TikTok Dance routine below:",
            ...orderedSets.map((s, idx) => {
              const presetId = resolveTrendPresetForScene({
                selectionMode: trendSelectionMode,
                outfitText: `${s.name} ${s.englishVisualLock}`,
                sceneIndex: idx,
                audioBeatMap: body.audioBeatMap ?? null,
              });
              return `Look ${idx + 1} ("${s.name}"):\n${buildTrendStoryboardDirective(presetId, body.audioBeatMap ?? null)}`;
            }),
          ].join("\n\n")
        : "";

    const lookbookPostPrompt = `You are Agent 03 — Viral TikTok Fashion Lookbook Director for Vietnamese KOC "${koc.name}" (${heightText} / ${weightKg}kg).
Design a high-retention **Multi-Set Try-On Haul / Lookbook** vertical 9:16 storyboard in **visual_music_only** mode (0% spoken dialogue, trending BGM drives beat-synced outfit transitions) strictly conforming to Blueprint **${bp.blueprintVersion}** (${bp.creatorHandle}).

=== KOC, NAILS & FIXED ROOM LOCK ===
- KOC: ${koc.name} (${heightText} / ${weightKg}kg) — NEVER mention 1m5x or "nấm lùn".
- Character DNA (bone structure & proportions ONLY): ${koc.characterDna}
- REQUIRED Makeup for Look scenes (${activeMakeupMeta?.name}): ${softenGlassSkinDirective(activeMakeupMeta?.englishDirective)} (SUPERSEDES any bare-face/no-makeup in Character DNA; Intro scene uses bare face)
- REQUIRED Hairstyle (${activeHairMeta?.name}): ${activeHairMeta?.englishDirective}
- Nails Lock: ${nailDirective}
${buildLookbookEnvironmentPromptBlock({
  backgroundType,
  outdoorCameraMode,
  resolvedBgLabel,
  setCount: orderedSets.length,
})}

=== SELECTED OUTFIT SETS (${orderedSets.length} looks — STRICT 1:1 ORDER) ===
${setsManifest}

=== MANDATORY TEMPLATE BLUEPRINT (${bp.blueprintVersion}) ===
${bp.templateCloneDirective}

=== ACTING & EXPRESSION DIRECTIVE ===
${actingMode === "template_clone" ? `STRICT TEMPLATE CLONE 1:1 (${bp.blueprintVersion} · ${bp.creatorHandle}): Keep KOC expression calm, cool, neutral minimalist editorial (relaxed closed lips, steady direct lens gaze — STRICTLY ZERO open-tooth smile, ZERO wink, ZERO pout, ZERO closed eyes, ZERO bashful/surprised acting) and keep poses strictly faithful to the Template axis (for paper_doll_match_cut: front-facing centered X=50% only, ZERO 180° turns, ZERO stepping off-axis, ZERO back-turned over-the-shoulder poses).` : getActingModeVeoDirective(actingMode, templateId, { compactForScene: true })}
${postDancePromptBlock ? `\n${postDancePromptBlock}\n` : choreographyPlanBlock ? `\n${choreographyPlanBlock}\n` : ""}

${introDirective ? `=== INTRO SCENE SC-01 DIRECTIVE (BARE FACE + ZERO FLOATING HANGERS) ===\n${introDirective}\n` : ""}
=== HOOK & STYLE DIRECTIVE ===
- ${HOOK_THEME_DIRECTIVES[hookTheme]}
${mainIdea ? `- USER MAIN CONCEPT / CORE THEME (HIGHEST PRIORITY — align campaignTitle, conceptSummary, hook3s, cta, and every Look's onScreenText tightly to this concept): "${mainIdea}"` : ""}
${body.customHookHint?.trim() ? `- User custom hook idea: "${body.customHookHint.trim()}"` : ""}
${body.title?.trim() ? `- Preferred Campaign Title: "${body.title.trim()}"` : ""}
- EXACT Total Scenes: **${totalScenes}** scenes (${includeIntroBundle ? `SC-01 = Intro Bundle Tease (${introStyle}), then SC-02..SC-0${totalScenes} = Look 1..Look ${orderedSets.length}` : `SC-01..SC-0${totalScenes} = Look 1..Look ${orderedSets.length}`}).

=== MANDATORY SCENE RULES (SUB-AGENT 3A — CONCEPT, HOOK & BEAT OUTLINE) ===
1. SUB-AGENT 3A ONLY: Focus 100% of your creativity on crisp Vietnamese \`campaignTitle\`, \`conceptSummary\`, \`hook3s\`, \`cta\`, per-scene \`title\`, \`onScreenText\`, concise \`actionDescription\` outline, \`expressionAndGaze\`, and \`productFocus\`. Do NOT output \`imagePrompt\`, \`veoVideoPrompt\`, or \`motionPlan\` (Sub-Agent 3B will choreograph detailed Motion Plan V4 right after this step).
2. Delivery Mode is **visual_music_only**: ZERO spoken dialogue, ZERO talking/singing. Set \`durationSec\` = ${motionMode === "tiktok_dance" ? 6 : bp.targetLookSec} for EVERY Look scene.
3. Keep Look 1 relaxed and candid (NOT a stiff ID-photo pose).
4. Keep all Vietnamese text natural, Gen-Z Hanoi anti-hype (NO "siêu phẩm", "xin chào mọi người", "không thể bỏ qua").
${LOOKBOOK_SUBAGENT_3A_JSON_CONTRACT}`;

    const deferStoryboard = Boolean(body.deferStoryboard);
    const photoVibeMeta =
      PHOTO_LOOKBOOK_VIBES.find((v) => v.id === photoVibe) ??
      PHOTO_LOOKBOOK_VIBES[0];
    const object: z.infer<typeof LookbookBriefSchema> =
      deferStoryboard || isPhotoMode
        ? {
            campaignTitle:
              body.title?.trim() ||
              (isPhotoMode
                ? `Ảnh Lookbook ${orderedSets.length} Set — ${orderedSets[0].name.slice(0, 32)}`
                : `Lookbook ${orderedSets.length} Set — ${orderedSets[0].name.slice(0, 32)}`),
            aestheticStyle:
              isPhotoMode && photoVibe === "cool_editorial"
                ? "Seoul Cool Editorial Lookbook"
                : "Korean Minimalist Lookbook",
            targetAudience: "Nữ 18-28 tuổi yêu thích phối đồ",
            conceptSummary:
              mainIdea ||
              (isPhotoMode
                ? `Bộ Ảnh Lookbook TikTok ${orderedSets.length} set đồ (Vibe: ${photoVibeMeta.labelVi}) — pose dáng tự nhiên tôn dáng ${heightText} / ${weightKg}kg.`
                : `Video Lookbook thử nhanh ${orderedSets.length} set đồ (${bp.titleVi}) — sẵn sàng cấu hình ở Bước 2.1 trước khi sinh Storyboard.`),
            hook3s:
              body.customHookHint?.trim() ||
              (isPhotoMode
                ? `Lướt xem ${orderedSets.length} set phối đồ ${heightText} ${weightKg}kg cùng Xu`
                : `Phối ${orderedSets.length} set đồ ${heightText} ${weightKg}kg cùng Xu`),
            cta: isPhotoMode
              ? "Lướt hết rồi bình luận số Look bạn thích nhất nha!"
              : "Bình luận số Look bạn thích nhất nhé!",
            scenes: [],
          }
        : await runWithKeyAndModelFallback(
          "creative",
          AI_MODELS.deep,
          async (client, modelId, signal) => {
            const res = await client.models.generateContent({
              model: modelId,
              contents: lookbookPostPrompt,
              config: {
                responseMimeType: "application/json",
                maxOutputTokens: Math.min(getRecommendedMaxOutputTokens("deep"), 4096),
                thinkingConfig: buildGenAiThinkingConfig(modelId, "deep"),
                abortSignal: signal,
              },
            });
            const text = res.text ?? "";
            if (!text.trim()) throw new Error("Empty JSON response from Gemini (3A)");
            return parseStructuredJson(text, LookbookBriefSchema);
          },
          {
            label: "Agent03A-LookbookConcept",
            agentId: "lookbook_storyboard",
            perModelTimeoutMs: 16_000,
            totalBudgetMs: 54_000,
            modalities: ["text"],
            cloudflareFallback: (cfModelId, signal) =>
              runCloudflareStructuredObject({
                modelId: cfModelId,
                schema: LookbookBriefSchema,
                prompt: lookbookPostPrompt,
                maxOutputTokens: Math.min(getRecommendedMaxOutputTokens("deep"), 4096),
                signal,
                label: "Agent03A-LookbookConcept",
              }).then((r) => r.object),
          }
        );

    // Deterministic structured normalization shared by POST & PATCH (empty when deferred to Step 2.1)
    const normalizedScenes: VideoBriefScene[] = deferStoryboard
      ? []
      : isPhotoMode
        ? buildPhotoCarouselScenes({
            orderedSets,
            photoVibe,
            isOutdoor: backgroundType === "outdoor_custom",
            nailPresetId,
          })
        : normalizeLookbookScenes({
          rawScenes: object.scenes,
          orderedSets,
          templateId,
          hookTheme,
          includeIntroBundle,
          introStyle,
          actingMode,
          motionMode,
          trendSelectionMode,
          audioBeatMap: body.audioBeatMap ?? null,
          nailPresetId,
          nailDirective,
          heightCm,
          weightKg,
          heightText,
          hairDirective: activeHairMeta?.englishDirective,
          backgroundType,
          outdoorCameraMode,
          resolvedBgLabel,
          introDirective,
          choreographyPlan,
        });

    const lookbookConfig: LookbookCampaignConfig = {
      isLookbook: true,
      outputMode,
      ...(isPhotoMode ? { photoVibe } : {}),
      templateId,
      blueprintVersion: isPhotoMode ? "photo-carousel@v1" : bp.blueprintVersion,
      hookTheme,
      mainIdea: mainIdea || null,
      customHookHint: body.customHookHint?.trim() || null,
      backgroundType,
      ...(outdoorCameraMode ? { outdoorCameraMode } : {}),
      includeIntroBundle,
      introStyle,
      actingMode,
      motionMode,
      trendSelectionMode,
      nailPresetId,
      wardrobeItemIds: orderedSets.map((s) => s.id),
    };

    const fidelityReport = scoreLookbookStoryboard(lookbookConfig, {
      scenes: normalizedScenes,
      audioBeatMap: body.audioBeatMap,
      bgmTrackUrl: body.bgmTrackUrl,
    });

    const lookbookAnalysis: ProductAnalysis = {
      summary: object.conceptSummary,
      garmentType: `Lookbook ${orderedSets.length} Set đồ phối sẵn`,
      colorPalette: allColorTags.length ? allColorTags : ["Trung tính"],
      availableColors: allColorTags.length ? allColorTags : ["Mix màu Lookbook"],
      materialEstimate: "Đa chất liệu theo từng set trong Tủ đồ của Xu",
      silhouetteAndFit: `Phối sẵn ${orderedSets.length} bộ tôn dáng ${heightText} / ${weightKg}kg`,
      exactDimensions: "Khóa tỷ lệ theo từng set đồ trong Tủ đồ của Xu",
      patternAndDesignLock: orderedSets.map(
        (s, i) => `Look ${i + 1} (${s.name}): ${s.englishVisualLock}`
      ),
      usp: [
        `Video Lookbook thử nhanh ${orderedSets.length} set đồ (${bp.titleVi} · ${bp.blueprintVersion})`,
        "Nhạc trend bắt beat, chuyển cảnh khớp nhịp trong cùng góc phòng nhà Xu",
      ],
      priceSegment: "Lookbook Phối Đồ Kéo View",
      painPointsSolved: [
        "Gợi ý nhanh công thức phối màu & layering dễ mặc cho dáng 1m67 / 48kg",
      ],
      reviewAngles: [
        "So sánh phom dáng & vibe của từng set đồ trên cùng vóc dáng KOC Xu",
      ],
      targetAudience: object.targetAudience,
      recommendedAesthetics: [object.aestheticStyle],
      recommendedConcepts: [
        {
          title: `Lookbook ${orderedSets.length} Set (${bp.shortTitleVi})`,
          format: "outfit_transformation",
          scenario: "koc_home",
          creativeStyle: "korean_minimalist",
          matchScore: 98,
          reason: object.conceptSummary,
        },
      ],
      recommendedStyling: [],
      englishProductLockPrompt: orderedSets
        .map((s, i) => `LOOK ${i + 1}: ${s.englishVisualLock}`)
        .join(" | "),
      lookbookConfig,
    };

    // Build stylingItems with collage detection & single-set auto-approved cropBox
    const rawLookItems: StylingAccessoryItem[] = orderedSets.map((s) => ({
      id: `wardrobe-set-${s.id}`,
      slot: s.slot,
      name: s.name,
      englishVisualLock: s.englishVisualLock,
      searchKeyword: s.name,
      platform: s.platform,
      affiliateUrl: s.affiliateUrl || null,
      imageUrl: s.imageUrl || null,
      sourceImageUrl: s.imageUrl || null,
      isCollage: s.isCollage ?? undefined,
      cropBox: s.cropBox,
      cropApproved: s.cropApproved,
      priceNote: s.priceNote || null,
      wardrobeItemId: s.id,
    }));

    const lookbookStylingItems: StylingAccessoryItem[] = rawLookItems.map((item) => {
      const isCollage = detectIsCollageItem(item, rawLookItems);
      return {
        ...item,
        isCollage,
        cropBox: isCollage ? item.cropBox : { x: 0, y: 0, w: 1000, h: 1000 },
        cropApproved: !isCollage || !!item.cropApproved,
      };
    });

    const uniqueThumbUrls = Array.from(
      new Set(
        orderedSets
          .map((s) => s.imageUrl)
          .filter((u): u is string => Boolean(u))
      )
    ).slice(0, 3);

    const finalCampaignName =
      body.title?.trim() ||
      object.campaignTitle.trim() ||
      `Lookbook ${orderedSets.length} Set — ${orderedSets[0].name.slice(0, 32)}`;

    const [createdProduct] = await db
      .insert(products)
      .values({
        name: finalCampaignName,
        category: "clothing",
        price: null,
        sourceUrl: null,
        platform: "other",
        sourceSpecText: orderedSets
          .map((s, i) => `Look ${i + 1}: ${s.name}`)
          .join("\n"),
        specImageUrls: [],
        selectedColor: allColorTags[0] || "Multi-Look",
        stylingItems: lookbookStylingItems,
        notes: `Chế độ Video Lookbook (${orderedSets.length} set · ${bp.titleVi} · ${bp.blueprintVersion} · Hook: ${hookTheme})`,
        imageUrls: uniqueThumbUrls,
        analysis: lookbookAnalysis,
        specApproved: true,
      })
      .returning();

    const [createdBrief] = await db
      .insert(videoBriefs)
      .values({
        productId: createdProduct.id,
        format: "outfit_transformation",
        scenario: "koc_home",
        playbookId: "multi_ootd",
        sceneCount: normalizedScenes.length,
        deliveryMode: "visual_music_only",
        asmrPreset: "none",
        backgroundImageUrl: resolvedBgUrl,
        backgroundLabel: resolvedBgLabel,
        makeupPresetId: DEFAULT_MAKEUP_PRESET_ID,
        bgmTrackUrl: body.bgmTrackUrl || null,
        audioBeatMap: body.audioBeatMap || null,
        aestheticStyle: object.aestheticStyle,
        targetAudience: object.targetAudience,
        conceptSummary: object.conceptSummary,
        hook3s: object.hook3s,
        cta: object.cta,
        totalDurationSec: Math.round(normalizedScenes.reduce((sum, sc) => sum + sc.durationSec, 0)),
        voiceoverScript: "",
        scenes: normalizedScenes,
        status: "draft",
      })
      .returning();

    return NextResponse.json(
      { product: createdProduct, brief: createdBrief, fidelityReport },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Tạo chiến dịch Video Lookbook thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/products/lookbook — Regenerate Lookbook Storyboard for an existing campaign
 * after changing Template, Hook Theme, Intro Style, Acting Mode, or Nails in Step 2.
 */
export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      productId?: number;
      briefId?: number;
      lookbookConfig?: Partial<LookbookCampaignConfig>;
      makeupPresetId?: string | null;
      hairPresetId?: string | null;
    };

    const productId = Number(body.productId);
    const briefId = Number(body.briefId);
    if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(briefId) || briefId <= 0) {
      return NextResponse.json(
        { error: "Thiếu productId hoặc briefId hợp lệ để sinh lại Storyboard Lookbook." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [[product], [brief], [koc], [existingAsset]] = await Promise.all([
      db.select().from(products).where(eq(products.id, productId)).limit(1),
      db.select().from(videoBriefs).where(eq(videoBriefs.id, briefId)).limit(1),
      db.select().from(kocProfiles).limit(1),
      db.select().from(videoAssets).where(eq(videoAssets.briefId, briefId)).limit(1),
    ]);

    if (!product || !product.analysis || !brief || !koc) {
      return NextResponse.json(
        { error: "Không tìm thấy chiến dịch Lookbook, Brief hoặc hồ sơ KOC." },
        { status: 404 }
      );
    }

    if (brief.productId !== productId) {
      return NextResponse.json(
        { error: "Video Brief không thuộc chiến dịch Lookbook được yêu cầu." },
        { status: 400 }
      );
    }

    const guard = checkLookbookRegenerateBlocked(existingAsset ?? null);
    if (guard.blocked) {
      return NextResponse.json(
        {
          error: guard.messageVi,
          blocked: true,
          reasonsVi: guard.reasonsVi,
        },
        { status: 409 }
      );
    }

    const prevCfg = product.analysis.lookbookConfig;
    const patchOutputMode: LookbookOutputMode =
      body.lookbookConfig?.outputMode === "photo_carousel" ||
      body.lookbookConfig?.outputMode === "video"
        ? body.lookbookConfig.outputMode
        : prevCfg?.outputMode === "photo_carousel"
          ? "photo_carousel"
          : "video";
    const isPatchPhotoMode = patchOutputMode === "photo_carousel";
    const patchPhotoVibe: PhotoLookbookVibe =
      body.lookbookConfig?.photoVibe === "cool_editorial" ||
      body.lookbookConfig?.photoVibe === "natural_pretty"
        ? body.lookbookConfig.photoVibe
        : prevCfg?.photoVibe === "cool_editorial"
          ? "cool_editorial"
          : "natural_pretty";

    const mergedTemplateId: LookbookTemplateId =
      body.lookbookConfig?.templateId && body.lookbookConfig.templateId in LOOKBOOK_BLUEPRINTS
        ? body.lookbookConfig.templateId
        : prevCfg?.templateId && prevCfg.templateId in LOOKBOOK_BLUEPRINTS
          ? prevCfg.templateId
          : "paper_doll_match_cut";
    const bp = LOOKBOOK_BLUEPRINTS[mergedTemplateId];

    const hookTheme: LookbookHookTheme =
      body.lookbookConfig?.hookTheme && body.lookbookConfig.hookTheme in HOOK_THEME_DIRECTIVES
        ? body.lookbookConfig.hookTheme
        : prevCfg?.hookTheme ?? "color_pairing";
    const includeIntroBundle = isPatchPhotoMode
      ? false
      : typeof body.lookbookConfig?.includeIntroBundle === "boolean"
        ? body.lookbookConfig.includeIntroBundle
        : Boolean(prevCfg?.includeIntroBundle);
    const introStyle: LookbookIntroStyle =
      body.lookbookConfig?.introStyle === "rack_touch" || body.lookbookConfig?.introStyle === "arm_bundle"
        ? body.lookbookConfig.introStyle
        : prevCfg?.introStyle ?? "arm_bundle";
    const actingMode: ActingMode = isPatchPhotoMode
      ? "expressive_anti_ai"
      : body.lookbookConfig?.actingMode === "expressive_anti_ai" || body.lookbookConfig?.actingMode === "template_clone"
        ? body.lookbookConfig.actingMode
        : prevCfg?.actingMode ?? "template_clone";
    const patchMotionMode: MotionMode = isPatchPhotoMode
      ? "pose_default"
      : normalizeMotionMode(
          body.lookbookConfig?.motionMode ?? prevCfg?.motionMode
        );
    const patchTrendSelectionMode: TrendSelectionMode = normalizeTrendSelectionMode(
      body.lookbookConfig?.trendSelectionMode ?? prevCfg?.trendSelectionMode
    );
    const nailPresetId =
      body.lookbookConfig?.nailPresetId ||
      prevCfg?.nailPresetId ||
      getKocDefaultNailPresetId(koc.makeupPresets, koc.defaultNailPresetId);

    const stylingSets = (product.stylingItems ?? []).filter((s) => s.name?.trim());
    if (stylingSets.length < 2) {
      return NextResponse.json(
        { error: "Chiến dịch Lookbook cần tối thiểu 2 set đồ để sinh lại Storyboard." },
        { status: 400 }
      );
    }
    if (includeIntroBundle && stylingSets.length >= 10) {
      return NextResponse.json(
        {
          error:
            "Chiến dịch đang có 10 set đồ — không thể bật thêm cảnh SC-01 Intro (tối đa 10 cảnh tổng).",
        },
        { status: 400 }
      );
    }

    const heightCm = koc.heightCm || 167;
    const weightKg = koc.weightKg || 48;
    const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;
    const nailDirective = resolveNailPresetDirective(nailPresetId);
    const resolvedMakeupPresetId =
      body.makeupPresetId !== undefined
        ? body.makeupPresetId
        : brief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID;
    const resolvedHairPresetId =
      body.hairPresetId !== undefined
        ? body.hairPresetId
        : brief.hairPresetId || "straight_wispy";
    const rawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
    const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
      ? rawMakeups
      : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
    const activeMakeupMeta =
      availableMakeups.find((m) => m.id === resolvedMakeupPresetId) ??
      availableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
      availableMakeups.find((m) => m.id === "korean_cafe") ??
      availableMakeups[0];
    const activeHairMeta =
      KOC_HAIR_PRESETS.find((h) => h.id === resolvedHairPresetId) ??
      KOC_HAIR_PRESETS[0];
    const patchBackgroundType: LookbookBackgroundType =
      body.lookbookConfig?.backgroundType === "outdoor_custom" ||
      body.lookbookConfig?.backgroundType === "indoor_home"
        ? body.lookbookConfig.backgroundType
        : prevCfg?.backgroundType === "outdoor_custom"
          ? "outdoor_custom"
          : "indoor_home";
    const patchOutdoorCameraMode: LookbookOutdoorCameraMode | undefined =
      patchBackgroundType === "outdoor_custom"
        ? body.lookbookConfig?.outdoorCameraMode === "locked_match_cut" ||
          body.lookbookConfig?.outdoorCameraMode === "dynamic_travel_angle"
          ? body.lookbookConfig.outdoorCameraMode
          : prevCfg?.outdoorCameraMode === "locked_match_cut"
            ? "locked_match_cut"
            : "dynamic_travel_angle"
        : undefined;
    const isPatchDynamicOutdoor =
      patchBackgroundType === "outdoor_custom" &&
      patchOutdoorCameraMode === "dynamic_travel_angle";
    const patchMainIdea =
      typeof body.lookbookConfig?.mainIdea === "string"
        ? body.lookbookConfig.mainIdea.trim()
        : (prevCfg?.mainIdea ?? "").trim();
    const resolvedBgLabel =
      brief.backgroundLabel ||
      (patchBackgroundType === "outdoor_custom"
        ? "Bối cảnh ngoài trời / Tùy chỉnh"
        : "Phòng khách chính (Toàn thân)");
    const totalScenes = stylingSets.length + (includeIntroBundle ? 1 : 0);
    const colorSummary = (product.analysis.colorPalette ?? ["trung tính"]).slice(0, 5).join(", ");
    const introDirective = includeIntroBundle
      ? buildIntroBundlePromptDirective({ introStyle, setCount: stylingSets.length, colorSummary })
      : "";
    const patchChoreographyPlan: AssignedSceneChoreography[] =
      actingMode === "expressive_anti_ai"
        ? assignCampaignChoreographyPlan({
            templateId: mergedTemplateId,
            deliveryMode: "visual_music_only",
            category: product.category === "home_decor" ? "dress" : product.category || "dress",
            isOutdoor: patchBackgroundType === "outdoor_custom",
            isIntroArmBundle: introStyle === "arm_bundle",
            actingMode,
            seed: createFreshChoreographySeed(`lookbook-patch-${productId}-${mergedTemplateId}`),
            scenes: Array.from({ length: totalScenes }, (_, idx) => {
              const isIntroSc = includeIntroBundle && idx === 0;
              const sObj = isIntroSc ? null : stylingSets[includeIntroBundle ? idx - 1 : idx];
              return {
                sceneNumber: idx + 1,
                isIntro: isIntroSc,
                outfitText: sObj ? `${sObj.name} ${sObj.englishVisualLock}` : "",
              };
            }),
          })
        : [];
    const patchChoreographyBlock =
      patchChoreographyPlan.length > 0
        ? formatAssignedChoreographyPromptBlock(patchChoreographyPlan, mergedTemplateId, introStyle)
        : "";

    const setsManifest = stylingSets
      .map(
        (s, idx) =>
          `Look ${idx + 1} [wardrobeItemId=${s.wardrobeItemId ?? idx + 1}]: "${s.name}" | English Visual Lock: "${stripWardrobePositionTag(s.englishVisualLock)}"`
      )
      .join("\n");

    const patchDancePromptBlock =
      patchMotionMode === "tiktok_dance"
        ? [
            "=== HIGHEST PRIORITY OVERRIDE: TIKTOK TREND DANCE MODE (6s per Look) ===",
            "User selected Motion Mode = 'tiktok_dance'. For EVERY Look scene (except Intro SC-01 if enabled), IGNORE static standing/turning editorial poses from the Template Blueprint and write crisp Vietnamese `actionDescription`, `expressionAndGaze`, and `microActions` matching the assigned TikTok Dance routine below:",
            ...stylingSets.map((s, idx) => {
              const presetId = resolveTrendPresetForScene({
                selectionMode: patchTrendSelectionMode,
                outfitText: `${s.name} ${stripWardrobePositionTag(s.englishVisualLock)}`,
                sceneIndex: idx,
                audioBeatMap: brief.audioBeatMap ?? null,
              });
              return `Look ${idx + 1} ("${s.name}"):\n${buildTrendStoryboardDirective(presetId, brief.audioBeatMap ?? null)}`;
            }),
          ].join("\n\n")
        : "";

    const lookbookPatchPrompt = `You are Agent 03 — Viral TikTok Fashion Lookbook Director for Vietnamese KOC "${koc.name}" (${heightText} / ${weightKg}kg).
Regenerate the complete **${totalScenes}-scene** vertical 9:16 Lookbook storyboard strictly conforming to Blueprint **${bp.blueprintVersion}** (${bp.creatorHandle}).
- Character DNA (bone structure & proportions ONLY): ${koc.characterDna}
- REQUIRED Makeup for Look scenes (${activeMakeupMeta?.name}): ${softenGlassSkinDirective(activeMakeupMeta?.englishDirective)} (SUPERSEDES any bare-face/no-makeup in Character DNA; Intro scene uses bare face)
- REQUIRED Hairstyle (${activeHairMeta?.name}): ${activeHairMeta?.englishDirective}
- Nails Lock: ${nailDirective}
${buildLookbookEnvironmentPromptBlock({
  backgroundType: patchBackgroundType,
  outdoorCameraMode: patchOutdoorCameraMode,
  resolvedBgLabel,
  setCount: stylingSets.length,
  category: product.category === "home_decor" ? "dress" : product.category || "dress",
})}
- Sets (${stylingSets.length}):
${setsManifest}
- Blueprint:
${bp.templateCloneDirective}
- Acting Mode:
${actingMode === "template_clone" ? `STRICT TEMPLATE CLONE 1:1 (${bp.blueprintVersion} · ${bp.creatorHandle}): Keep KOC expression calm, cool, neutral minimalist editorial (relaxed closed lips, steady direct lens gaze — STRICTLY ZERO open-tooth smile, ZERO wink, ZERO pout, ZERO closed eyes, ZERO bashful/surprised acting) and keep poses strictly faithful to the Template axis (for paper_doll_match_cut: front-facing centered X=50% only, ZERO 180° turns, ZERO stepping off-axis, ZERO back-turned over-the-shoulder poses).` : getActingModeVeoDirective(actingMode, mergedTemplateId, { compactForScene: true })}
${patchDancePromptBlock ? `\n${patchDancePromptBlock}\n` : patchChoreographyBlock ? `\n${patchChoreographyBlock}\n` : ""}${introDirective ? `- Intro SC-01:\n${introDirective}` : ""}
- Hook Theme: ${HOOK_THEME_DIRECTIVES[hookTheme]}
${patchMainIdea ? `- User Main Concept / Core Theme (align hook, concept & Look onScreenText): "${patchMainIdea}"` : ""}
${prevCfg?.customHookHint ? `- Custom Hook Hint: "${prevCfg.customHookHint}"` : ""}
- SUB-AGENT 3A ONLY: Focus 100% on crisp Vietnamese \`conceptSummary\`, \`hook3s\`, \`cta\`, per-scene \`title\`, \`onScreenText\`, concise \`actionDescription\` outline, \`expressionAndGaze\`, and \`productFocus\`. Do NOT output \`imagePrompt\`, \`veoVideoPrompt\`, or \`motionPlan\` (Sub-Agent 3B will choreograph full Motion Plan V4 right after).
${LOOKBOOK_SUBAGENT_3A_JSON_CONTRACT}`;

    const object = isPatchPhotoMode
      ? {
          campaignTitle: product.name,
          aestheticStyle:
            patchPhotoVibe === "cool_editorial"
              ? "Seoul Cool Editorial Lookbook"
              : "Korean Minimalist Lookbook",
          targetAudience: brief.targetAudience || "Nữ 18-28 tuổi yêu thích phối đồ",
          conceptSummary:
            patchMainIdea ||
            brief.conceptSummary ||
            `Bộ Ảnh Lookbook TikTok ${stylingSets.length} set đồ cho dáng ${heightText} / ${weightKg}kg.`,
          hook3s:
            brief.hook3s ||
            `Lướt xem ${stylingSets.length} set phối đồ ${heightText} ${weightKg}kg cùng Xu`,
          cta: brief.cta || "Lướt hết rồi bình luận số Look bạn thích nhất nha!",
          scenes: [],
        }
      : await runWithKeyAndModelFallback(
      "creative",
      AI_MODELS.deep,
      async (client, modelId, signal) => {
        const res = await client.models.generateContent({
          model: modelId,
          contents: lookbookPatchPrompt,
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: Math.min(getRecommendedMaxOutputTokens("deep"), 4096),
            thinkingConfig: buildGenAiThinkingConfig(modelId, "deep"),
            abortSignal: signal,
          },
        });
        const text = res.text ?? "";
        if (!text.trim()) throw new Error("Empty JSON response from Gemini (3A Regenerate)");
        return parseStructuredJson(text, LookbookBriefSchema);
      },
      {
        label: "Agent03A-LookbookRegenerate",
        agentId: "lookbook_storyboard",
        perModelTimeoutMs: 16_000,
        totalBudgetMs: 54_000,
        modalities: ["text"],
        cloudflareFallback: (cfModelId, signal) =>
          runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: LookbookBriefSchema,
            prompt: lookbookPatchPrompt,
            maxOutputTokens: Math.min(getRecommendedMaxOutputTokens("deep"), 4096),
            signal,
            label: "Agent03A-LookbookRegenerate",
          }).then((r) => r.object),
      }
    );

    const expectedWardrobeIds = stylingSets.map((s, idx) => s.wardrobeItemId ?? idx + 1);
    const orderedPatchSets: LookbookSetDescriptor[] = stylingSets.map((s, idx) => ({
      id: expectedWardrobeIds[idx],
      name: s.name,
      englishVisualLock: stripWardrobePositionTag(s.englishVisualLock),
      colorTags: [],
    }));
    const normalizedScenes = isPatchPhotoMode
      ? buildPhotoCarouselScenes({
          orderedSets: orderedPatchSets,
          photoVibe: patchPhotoVibe,
          isOutdoor: patchBackgroundType === "outdoor_custom",
          nailPresetId,
        })
      : normalizeLookbookScenes({
      rawScenes: object.scenes,
      orderedSets: orderedPatchSets,
      templateId: mergedTemplateId,
      hookTheme,
      includeIntroBundle,
      introStyle,
      actingMode,
      motionMode: patchMotionMode,
      trendSelectionMode: patchTrendSelectionMode,
      audioBeatMap: brief.audioBeatMap ?? null,
      nailPresetId,
      nailDirective,
      heightCm,
      weightKg,
      heightText,
      hairDirective: activeHairMeta?.englishDirective,
      backgroundType: patchBackgroundType,
      outdoorCameraMode: patchOutdoorCameraMode,
      resolvedBgLabel,
      introDirective,
      choreographyPlan: patchChoreographyPlan,
    });

    const nextLookbookConfig: LookbookCampaignConfig = {
      isLookbook: true,
      outputMode: patchOutputMode,
      ...(isPatchPhotoMode ? { photoVibe: patchPhotoVibe } : {}),
      templateId: mergedTemplateId,
      blueprintVersion: isPatchPhotoMode ? "photo-carousel@v1" : bp.blueprintVersion,
      hookTheme,
      mainIdea: patchMainIdea || null,
      customHookHint: prevCfg?.customHookHint ?? null,
      backgroundType: patchBackgroundType,
      ...(patchOutdoorCameraMode ? { outdoorCameraMode: patchOutdoorCameraMode } : {}),
      includeIntroBundle,
      introStyle,
      actingMode,
      motionMode: patchMotionMode,
      trendSelectionMode: patchTrendSelectionMode,
      nailPresetId,
      wardrobeItemIds: expectedWardrobeIds,
    };

    const [updatedProduct] = await db
      .update(products)
      .set({
        analysis: { ...product.analysis, lookbookConfig: nextLookbookConfig },
        notes: `Chế độ Video Lookbook (${stylingSets.length} set · ${bp.titleVi} · ${bp.blueprintVersion} · Hook: ${hookTheme})`,
      })
      .where(eq(products.id, productId))
      .returning();

    const [updatedBrief] = await db
      .update(videoBriefs)
      .set({
        sceneCount: normalizedScenes.length,
        aestheticStyle: object.aestheticStyle || brief.aestheticStyle,
        conceptSummary: object.conceptSummary || brief.conceptSummary,
        hook3s: object.hook3s || brief.hook3s,
        cta: object.cta || brief.cta,
        makeupPresetId: resolvedMakeupPresetId,
        hairPresetId: resolvedHairPresetId,
        totalDurationSec: Math.round(normalizedScenes.reduce((sum, sc) => sum + sc.durationSec, 0)),
        scenes: normalizedScenes,
      })
      .where(eq(videoBriefs.id, briefId))
      .returning();

    // If an empty idle video_assets row already exists, resync its sceneAssets list to match new sceneNumbers
    if (existingAsset) {
      await db
        .update(videoAssets)
        .set({
          sceneAssets: normalizedScenes.map((sc) => ({
            sceneNumber: sc.sceneNumber,
            status: "idle" as const,
          })),
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id));
    }

    const fidelityReport = scoreLookbookStoryboard(nextLookbookConfig, {
      scenes: normalizedScenes,
      audioBeatMap: updatedBrief.audioBeatMap,
      bgmTrackUrl: updatedBrief.bgmTrackUrl,
    });

    return NextResponse.json({
      product: updatedProduct,
      brief: updatedBrief,
      fidelityReport,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Sinh lại Storyboard Lookbook thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
