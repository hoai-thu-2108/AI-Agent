import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "./clients";
import { getVeoPromptCraftSkill, getViralHookPacingSkill } from "./skills";
import {
  getHumanRealismDirective,
  normalizeMotionPlanV4,
  resolveEffectiveClipSec,
  resolveHumanRealismEnvironment,
} from "./skills/human-realism.skill";
import {
  assignCampaignChoreographyPlan,
  createFreshChoreographySeed,
  formatAssignedChoreographyPromptBlock,
} from "./expression-choreography-bank";
import { softenGlassSkinDirective } from "@/lib/lookbook-prompt";
import {
  getCreativeStyleMeta,
  getScenarioMeta,
  getViralPlaybookMeta,
  type CreativeStyleId,
  type VideoScenario,
  type ViralPlaybookId,
} from "@/lib/concept-library";
import {
  buildSceneBeatSlices,
  formatBeatChoreographyPromptBlock,
} from "@/lib/video/beat-choreography";
import {
  VIDEO_FORMATS,
  type AsmrPreset,
  type AudioBeatMap,
  type DeliveryMode,
  type MotionMode,
  type ProductAnalysis,
  type ProductCategory,
  type StylingAccessoryItem,
  type TrendSelectionMode,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";
import {
  TIKTOK_TREND_PRESET_MAP,
  formatTrendActionDescriptionVi,
  isSceneDanceEligible,
  looksLikeDanceActionVi,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "./skills/tiktok-dance-trends.skill";

function buildStylingLockTable(stylingItems?: StylingAccessoryItem[]): {
  vietnameseList: string;
  englishLockTable: string;
} {
  const validItems = (stylingItems ?? []).filter(
    (s) => s.name?.trim() || s.englishVisualLock?.trim()
  );
  if (validItems.length === 0) {
    return {
      vietnameseList: "Phối đồ tối giản thanh lịch hợp bối cảnh",
      englishLockTable: "",
    };
  }

  const vietnameseList = validItems
    .map((s) => `[${s.slot}] ${s.name.trim()}`)
    .join(", ");

  const rows = validItems.map((s, idx) => {
    const lock = s.englishVisualLock?.trim() || s.name.trim();
    return `  ${idx + 1}. [${s.slot}] ${s.name.trim()} -> MANDATORY ENGLISH LOCK: "${lock}"`;
  });

  const englishLockTable = `MANDATORY STYLING LOCK TABLE (COPY EXACT COLORS, MATERIALS & DETAILS VERBATIM INTO EVERY imagePrompt & veoVideoPrompt — ZERO COLOR/ITEM DRIFT ALLOWED):
${rows.join("\n")}
  * STRICT RULE: Every styling item above MUST keep its exact color, material, and shape in ALL scenes (e.g., NEVER turn a dark brown leather bag into a beige/cream bag, NEVER swap shoes/inner top/sunglasses across scenes).`;

  return { vietnameseList, englishLockTable };
}

const UNIVERSAL_POSE_DIVERSITY_BLOCK = `UNIVERSAL POSE & ACTION DIVERSITY RULES (APPLIES TO ALL 8 VIRAL PLAYBOOKS & FREEFORM CONCEPTS):
- STRICTLY FORBIDDEN for any two consecutive scenes (SC-0N and SC-0(N+1)) to repeat the same static straight-standing pose OR the same shot framing size.
- Actively alternate posture, body angle, and real-life human interaction across scenes (e.g., Seated candid with prop interaction -> Standing/leaning medium close-up tactile fabric detail -> Walking away & over-shoulder smile; OR Full-body asymmetric contrapposto -> 3/4 side/back drape turn -> Medium close-up expression & self-zoom).
- MANDATORY KEYFRAME POSE CHANGE: Every scene's \`imagePrompt\` MUST describe a starting pose, camera framing, and facial expression CLEARLY DIFFERENT from the neutral Master Try-on reference image (avoid cloning the exact standing Master Try-on pose across scenes).
- BACKGROUND LOCK (CRITICAL): Every scene's \`imagePrompt\` MUST include an explicit \`BACKGROUND LOCK:\` clause keeping 100% identical walls, flooring, furniture, decor, lighting direction, and color temperature from the locked environment.`;

const MotionPlanSchema = z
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

const SceneSchema = z.object({
  sceneNumber: z.number().int().min(1),
  title: z
    .string()
    .describe("Tên ngắn của cảnh bằng tiếng Việt (VD: Trung-cận Hook nói thẳng nỗi lo)"),
  durationSec: z.number().optional(),
  recommendedClipSec: z
    .number()
    .optional()
    .describe("Thời lượng clip Veo 3 gợi ý cho cảnh này (4, 6 hoặc 8 giây)"),
  beatSyncCue: z
    .string()
    .optional()
    .describe("Gợi ý nhịp cắt/bắt beat ngắn gọn bằng tiếng Việt cho UI (VD: '0.0–3.4s: Tạo đà chậm · 3.4s BEAT DROP: Đổi dáng')"),
  purpose: z
    .string()
    .describe("Mục đích phân cảnh: Hook / Chứng minh phom dáng / Cận chất vải / Phối đồ / CTA"),
  shotType: z
    .string()
    .describe(
      "Loại khung hình (VD: Trung-cận cảnh chest-up cho cảnh nói khớp miệng; Toàn thân 9:16, Tự bước tới cam, Cận chất vải/giày cho cảnh B-roll)"
    ),
  cameraMovement: z
    .string()
    .describe(
      "Chuyển động camera mượt và an toàn (VD: Static locked tripod, Self-zoom KOC steps closer, Slow push-in, Handheld cafe POV)"
    ),
  actionDescription: z
    .string()
    .describe("Kịch bản hành động 3 nhịp chi tiết của KOC trong cảnh bằng tiếng Việt"),
  expressionAndGaze: z
    .string()
    .describe(
      "Biểu cảm và chuyển đổi ánh mắt có lý do (VD: Nhìn xuống cổ tay áo 1.5s rồi ngước cười mỉm nhìn cam; hoặc candid tránh nhìn cam rồi ngoái cười chốt)"
    ),
  microActions: z
    .array(z.string())
    .min(1)
    .max(3)
    .describe("1–3 hành vi đời thường vô thức (VD: vén tóc qua tai, đổi trọng tâm 1 chân, vuốt nhẹ vạt áo)"),
  speakingMode: z
    .enum(["veo_lip_sync", "silent_broll"])
    .describe(
      'veo_lip_sync CHỈ dùng cho cảnh trung-cận (chest-up) ở chế độ veo_talking_head; mọi cảnh toàn thân/cận vải hoặc chế độ khác PHẢI là silent_broll'
    ),
  asmrPreset: z
    .enum([
      "none",
      "fabric_room",
      "unboxing_paper",
      "zipper_hardware",
      "cafe_lifestyle",
      "footwear_floor",
    ])
    .describe("Nhóm âm thanh ASMR nền áp dụng cho cảnh này"),
  voice: z
    .string()
    .describe(
      'Lời thoại tiếng Việt cho cảnh này (18–24 từ thuần Việt có dấu chuẩn nếu veo_lip_sync; "" rỗng nếu visual_music_only hoặc silent_broll trong chế độ veo_talking_head)'
    ),
  productFocus: z
    .array(z.string())
    .min(1)
    .max(4)
    .describe("Các chi tiết sản phẩm cần làm nổi bật ở cảnh này (VD: màu sắc, cổ áo, đường may, độ rủ vải)"),
  onScreenText: z
    .string()
    .describe(
      'Chữ chèn ngắn trên màn hình TikTok/Reels (dưới 10–12 từ, có thể dùng hội thoại 2 vai 🗣️/👧🏻 ở cảnh Hook hoặc "" nếu giữ khung hình sạch)'
    ),
  transitionHint: z
    .enum(["hard_cut", "match_cut", "beat_drop", "dissolve", "one_take"])
    .describe("Gợi ý kiểu chuyển cảnh tối ưu sang cảnh kế tiếp cho Auto-Edit Studio"),
  motionPlan: MotionPlanSchema.describe(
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
      "Leave empty string '' in Stage 1 (Agent 04v Vision Video Director compiles 4-layer Veo prompts directly from the real Step 3 images)."
    ),
});

const VideoBriefSchema = z.object({
  aestheticStyle: z
    .string()
    .describe("Phong cách video chủ đạo (VD: Natural UGC, Korean Minimalist, Luxury Editorial, Streetwear...)"),
  targetAudience: z.string().describe("Đối tượng khách hàng mục tiêu cụ thể"),
  conceptSummary: z.string().describe("Ý tưởng & concept video tổng thể (tiếng Việt, 2–4 câu)"),
  deliveryMode: z
    .enum(["veo_talking_head", "voiceover_broll", "visual_music_only"])
    .describe("Chế độ thể hiện âm thanh/thoại đang áp dụng"),
  hook3s: z.string().describe("Hook 3 giây đầu giữ chân người xem trên TikTok/Reels (tiếng Việt)"),
  cta: z.string().describe("Lời kêu gọi hành động mềm (CTA) tự nhiên kiểu KOC thật (tiếng Việt)"),
  voiceoverScript: z
    .string()
    .describe(
      'Lời thoại tổng hợp tiếng Việt tự nhiên (ghép các câu voice có lời; để "" nếu chế độ visual_music_only, không ghi chú ngoặc vuông hay emoji).'
    ),
  totalDurationSec: z.number().int().min(4).max(48),
  scenes: z.array(SceneSchema).min(1).max(6),
});

const RecompiledScenePromptsSchema = z.object({
  motionPlan: MotionPlanSchema.describe(
    "Updated structured Human Realism V4 motion plan matching the user-edited scene intent & duration"
  ),
  imagePrompt: z
    .string()
    .describe(
      "Updated English keyframe image prompt (9:16) reflecting all edited scene fields, with MANDATORY POSE & FRAMING CHANGE from Master Try-on, BACKGROUND LOCK, exact Product Lock, and verbatim Styling Lock items."
    ),
  veoVideoPrompt: z
    .string()
    .describe(
      "Detailed, production-grade English Veo 3 Image-to-Video prompt (9:16) matching the scene's exact durationSec (4s, 6s, or 8s). MUST include: (1) KOC Identity, Makeup & Hair Lock; (2) STRICT PRODUCT & HEMLINE/SILHOUETTE LOCK (exact hemline/length anchor, zero dress tail/hem elongation or shortening, zero pattern morphing); (3) Verbatim Styling Lock items; (4) Camera, Framing & Environment/Lighting Lock; (5) Explicit second-by-second action & micro-action timeline ('0-2s:', '2-4s:', '4-6s:', '6-8s:' for 8s clips; '0-1.5s:', '1.5-3s:', '3-4s:' for 4s clips) incorporating all edited actions, eye gaze shifts, and micro-actions; (6) Lip-sync or closed-lip rules, active ASMR preset, and 0% BGM."
    ),
});

export interface GeneratedVideoBrief {
  aestheticStyle: string;
  targetAudience: string;
  conceptSummary: string;
  deliveryMode: DeliveryMode;
  hook3s: string;
  cta: string;
  voiceoverScript: string;
  totalDurationSec: number;
  scenes: VideoBriefScene[];
}

export async function generateStructuredVideoBrief(params: {
  productName: string;
  category: ProductCategory;
  price?: string | null;
  selectedColor?: string | null;
  stylingItems?: StylingAccessoryItem[];
  analysis: ProductAnalysis;
  kocName: string;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  characterDna: string;
  voiceStyle?: string | null;
  makeupDirective?: string | null;
  hairDirective?: string | null;
  format: VideoFormat;
  scenario?: VideoScenario;
  backgroundLabel?: string | null;
  creativeStyleId?: CreativeStyleId;
  playbookId?: ViralPlaybookId | null;
  deliveryMode?: DeliveryMode | null;
  sceneCount?: number | null;
  asmrPreset?: AsmrPreset | null;
  motionMode?: MotionMode | null;
  trendSelectionMode?: TrendSelectionMode | null;
  audioBeatMap?: AudioBeatMap | null;
  preferredAesthetic?: string;
  customNotes?: string;
}): Promise<GeneratedVideoBrief> {
  const formatMeta =
    VIDEO_FORMATS.find((f) => f.id === params.format) || VIDEO_FORMATS[0];
  const scenarioMeta = getScenarioMeta(params.scenario);
  const styleMeta = getCreativeStyleMeta(
    params.creativeStyleId || params.preferredAesthetic
  );
  const playbookMeta = getViralPlaybookMeta(params.playbookId);

  const deliveryMode: DeliveryMode =
    params.deliveryMode || playbookMeta?.defaultDeliveryMode || "voiceover_broll";
  const asmrPreset: AsmrPreset =
    params.asmrPreset || playbookMeta?.defaultAsmrPreset || "none";
  const motionMode: MotionMode = normalizeMotionMode(params.motionMode);
  const trendSelectionMode: TrendSelectionMode = normalizeTrendSelectionMode(
    params.trendSelectionMode
  );
  const requestedSceneCount =
    typeof params.sceneCount === "number" &&
      Number.isFinite(params.sceneCount) &&
      params.sceneCount >= 1 &&
      params.sceneCount <= 6
      ? Math.round(params.sceneCount)
      : playbookMeta?.defaultSceneCount || formatMeta.defaultSceneCount || 3;
  const effectiveSceneCount = Math.max(1, Math.min(6, requestedSceneCount));
  const beatSlices = buildSceneBeatSlices({
    audioBeatMap: params.audioBeatMap,
    sceneCount: effectiveSceneCount,
    deliveryMode,
  });
  const targetDurationSec = Math.max(
    4,
    Math.min(
      48,
      beatSlices.reduce((sum, s) => sum + s.recommendedClipSec, 0)
    )
  );
  const beatChoreographyBlock = formatBeatChoreographyPromptBlock(
    beatSlices,
    params.audioBeatMap
  );

  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

  const { vietnameseList: stylingLockVietnamese, englishLockTable: stylingLockTable } =
    buildStylingLockTable(params.stylingItems);

  const environmentLockEnglish = params.backgroundLabel
    ? `Exact room/location from the locked reference background photo (${params.backgroundLabel}) — keep identical walls, flooring, furniture, decor, lighting direction, and perspective across every scene.`
    : scenarioMeta.englishEnvironmentLock;

  // Smart scene choreography allocation tailored to flexible sceneCount & deliveryMode
  const sceneAllocationGuide =
    deliveryMode === "veo_talking_head"
      ? effectiveSceneCount === 1
        ? "- 1 cảnh duy nhất (8s): Trung-cận cảnh (chest-up, veo_lip_sync) nói trọn câu Hook + 1 ưu điểm thật + chốt mềm (18–24 từ)."
        : effectiveSceneCount === 2
          ? "- Cảnh 1 (veo_lip_sync · Trung-cận chest-up · 8s): Hook nói trực tiếp đánh thẳng nỗi lo (18–24 từ).\n- Cảnh 2 (silent_broll · Toàn thân/Tự bước tới cam): Im môi mỉm cười chứng minh phom dáng & chất vải (voice = \"\")."
          : `- Phân bổ xen kẽ Talking-Head & B-roll chuẩn ref-05/30/36/37 cho đúng ${effectiveSceneCount} cảnh:\n  * Cảnh 1: \`speakingMode: "veo_lip_sync"\` (Trung-cận chest-up, 8s, nói 18–24 từ Hook).\n  * Các cảnh giữa (SC-02..SC-0${effectiveSceneCount - 1}): Ưu tiên \`speakingMode: "silent_broll"\` (Toàn thân xoay dáng / Ngồi tương tác / Cận chất vải / Self-zoom, đặt \`voice: ""\`), chỉ dùng thêm tối đa 1 cảnh \`veo_lip_sync\` trung-cận nếu ${effectiveSceneCount} >= 4.\n  * Cảnh cuối (SC-0${effectiveSceneCount}): \`speakingMode: "veo_lip_sync"\` (Trung-cận chest-up, 8s, nói 18–24 từ chốt anti-hype + CTA mềm, 0.8s cuối khép môi cười).`
      : `- Chia đúng **${effectiveSceneCount} cảnh** dọc 9:16 (thời lượng từng cảnh khớp 4s hoặc 8s theo bảng 3C, tổng ~${targetDurationSec}s), TẤT CẢ đều đặt \`speakingMode: "silent_broll"\`, đa dạng tư thế & cỡ cảnh trong cùng 1 không gian (KHÔNG lặp 2 cảnh đứng thẳng liên tiếp).`;

  const perModelTimeoutMs = effectiveSceneCount >= 4 ? 24_000 : 20_000;

  const reviewOutfitText = [
    params.productName,
    params.analysis.englishProductLockPrompt,
    ...(params.stylingItems ?? []).map((s) => `${s.name} ${s.englishVisualLock}`),
  ].join(" ");
  const reviewChoreographyPlan = assignCampaignChoreographyPlan({
    templateId: null,
    deliveryMode,
    category: params.category,
    actingMode: "expressive_anti_ai",
    seed: createFreshChoreographySeed(`review-${params.productName}-${effectiveSceneCount}`),
    scenes: Array.from({ length: effectiveSceneCount }, (_, idx) => {
      const isTalkingScene =
        deliveryMode === "veo_talking_head" &&
        (idx === 0 || (effectiveSceneCount >= 3 && idx === effectiveSceneCount - 1));
      return {
        sceneNumber: idx + 1,
        speakingMode: isTalkingScene ? "veo_lip_sync" : "silent_broll",
        outfitText: reviewOutfitText,
        isCloseOrMedium: isTalkingScene || idx === 1,
      };
    }),
  });
  const reviewChoreographyBlock = formatAssignedChoreographyPromptBlock(
    reviewChoreographyPlan,
    null
  );
  const envForDirector = resolveHumanRealismEnvironment({
    hasLockedBackground: Boolean(params.backgroundLabel),
  });
  const humanRealismBlock = getHumanRealismDirective({
    stage: "storyboard",
    category: params.category,
    deliveryMode,
    environment: envForDirector,
    clipSec: 8,
  });

  const briefPrompt = `Bạn là Agent 03 — Creative Director (Giám đốc Sáng tạo Video Thời trang TikTok/Reels Đa Phương Thức).
Nhiệm vụ của bạn là lập một **Multimodal Production Video Brief** hoàn chỉnh để chuyển thẳng cho Image Studio, Video Studio (Google Flow / Veo 3) & Auto-Edit Studio thực thi ngay.

=== 1. THÔNG TIN SẢN PHẨM (SOURCE OF TRUTH — CẤM SUY DIỄN) ===
- Tên: ${params.productName}
- Nhóm hàng: ${params.category}
- Màu sắc ĐANG KHÓA QUAY VIDEO: ${params.selectedColor || "Màu chính trong ảnh gốc"}
- Giá: ${params.price || "Chưa nêu"}
- Đồ phối kèm (Stylist Lock): ${stylingLockVietnamese || "Phối đồ tối giản thanh lịch hợp bối cảnh"}
- Phân tích sản phẩm: ${JSON.stringify(params.analysis, null, 2)}

=== 2. NHÂN VẬT KOC CỐ ĐỊNH (BẮT BUỘC KHÓA CỨNG) ===
- Tên KOC: ${params.kocName}
- Chỉ số thật KHÓA CỨNG: **${heightText} (${heightCm}cm) – ${weightKg}kg** (CẤM TUYỆT ĐỐI viết sai thành 1m52 / 1m55 / nấm lùn!)
- Phong cách giọng nói / văn phong KOC: ${params.voiceStyle || "Nữ Hà Nội 21 tuổi tự nhiên, gần gũi, chân thật kiểu review thời trang"}
- Makeup Preset Lock: ${softenGlassSkinDirective(params.makeupDirective) || "Minimal fresh natural makeup"}
- Hair Style Preset Lock: ${params.hairDirective || "Long straight jet-black hair with wispy see-through bangs"}
- Character DNA (PHẢI giữ nguyên 100% trong mọi imagePrompt và veoVideoPrompt):
${params.characterDna}

=== 3. CẤU HÌNH CONCEPT, CHẾ ĐỘ THỂ HIỆN & SỐ PHÂN CẢNH ===
- Chế độ thể hiện (\`deliveryMode\`): **${deliveryMode}**
- Âm thanh ASMR nền (\`asmrPreset\`): **${asmrPreset}**
- Số phân cảnh BẮT BUỘC: Đúng **${effectiveSceneCount} cảnh** dọc 9:16 (từng cảnh dài 4s hoặc 8s theo bảng 3C -> \`totalDurationSec = ${targetDurationSec}\`)
- Trục 1 — Format: ${formatMeta.label} (${formatMeta.durationRange}) · ${formatMeta.description}
- Trục 2 — Bối cảnh (Scenario): ${scenarioMeta.label} (${scenarioMeta.subtitle})${params.backgroundLabel ? ` · Ảnh nền khóa cố định: "${params.backgroundLabel}"` : ""}
  → Environment & Lighting Lock (giữ nhất quán 100% xuyên suốt ${effectiveSceneCount} cảnh để KHÔNG lệch màu vải):
  "${environmentLockEnglish}"
- Trục 3 — Phong cách thể hiện (Creative Style): ${styleMeta.label} (${styleMeta.description})
  → Camera & Motion Config: ${styleMeta.cameraStyle} | motion_level = ${styleMeta.motionLevel}
  → English Style Directive: "${styleMeta.englishStyleDirective}"
${params.customNotes ? `- Yêu cầu thêm từ người dùng: ${params.customNotes}` : ""}
${playbookMeta
            ? `
=== 3B. KHUÔN MẪU VIRAL PLAYBOOK (BÁM SÁT CẤU TRÚC, VẪN TÔN TRỌNG ĐÚNG ${effectiveSceneCount} CẢNH & CHẾ ĐỘ ${deliveryMode}) ===
- Playbook đã chọn: ${playbookMeta.label} (${playbookMeta.targetTag})
- Công thức Hook mẫu: ${playbookMeta.hookFormula}
- Sườn định hướng:
${playbookMeta.directorBlueprint}
`
            : ""
          }
${beatChoreographyBlock}

=== 4. QUY TẮC BẮT BUỘC CHO PHÂN CẢNH (STAGE 1 — CHỐT KỊCH BẢN & STORYBOARD KHUNG) ===
1. STAGE 1 PROGRESSIVE PIPELINE (CỰC QUAN TRỌNG):
   - ĐỂ TRỐNG \`imagePrompt: ""\` và \`veoVideoPrompt: ""\` trên tất cả các cảnh!
   - Agent 03b sẽ biên soạn \`imagePrompt\` chuyên sâu khi người dùng bấm Duyệt Bước 2, và Agent 04v (Vision Video Director) sẽ nhìn thẳng ảnh thật Bước 3 để biên soạn \`veoVideoPrompt\` 4 lớp cho Bước 4.
   - Hãy dồn 100% chất lượng vào: \`conceptSummary\`, \`hook3s\`, \`cta\`, \`voiceoverScript\`, lời thoại từng cảnh \`voice\`, \`onScreenText\`, \`actionDescription\`, \`expressionAndGaze\`, \`microActions\`, \`shotType\`, \`cameraMovement\`, \`speakingMode\`, \`productFocus\`, và \`motionPlan\`.
2. BẢO TOÀN SẢN PHẨM & PHỐI ĐỒ:
   - Màu sắc đang quay: "${params.selectedColor || "exact colorway in reference image"}".
   - Kích thước & phom dáng thật: "${params.analysis.exactDimensions || "Exact proportions from Frame 1"} | ${params.analysis.silhouetteAndFit}".
   - Chi tiết cấu trúc nổi bật: ${(params.analysis.patternAndDesignLock ?? []).join("; ")}.
   ${stylingLockTable ? `\n${stylingLockTable}\n` : ""}
   - Makeup="${params.makeupDirective || "natural fresh makeup"}" | Hair="${params.hairDirective || "long straight jet-black hair with wispy see-through bangs"}".
   - Chế độ chuyển động đang chọn: ${motionMode === "tiktok_dance" ? `Nhảy bắt trend TikTok (chỉ áp cho cảnh B-roll không thoại: viết \`actionDescription\` mô tả Xu nhảy bắt beat / nhún vai / múa tay theo nhạc trend thay vì đứng pose tĩnh; cảnh veo_lip_sync vẫn giữ chest-up nói chuyện tự nhiên)` : "Pose dáng / Review tự nhiên (Mặc định)"}.
3. ĐA DẠNG TƯ THẾ, HÀNH ĐỘNG & KHÓA NỀN 100%:
${UNIVERSAL_POSE_DIVERSITY_BLOCK}
${reviewChoreographyBlock ? `\n${reviewChoreographyBlock}\n` : ""}
4. KHÓA BỐI CẢNH THỐNG NHẤT & PHÂN BỔ ĐÚNG ${effectiveSceneCount} CẢNH:
   - Mọi cảnh PHẢI giữ **cùng 1 không gian thống nhất** (${params.backgroundLabel ? `exact locked reference background "${params.backgroundLabel}"` : scenarioMeta.label}), KHÔNG đổi sang phòng/quán khác.
   ${sceneAllocationGuide}
5. ÉP KHUNG HÌNH CHEST-UP CHO CẢNH NÓI KHỚP MIỆNG (\`veo_lip_sync\`):
   - BẤT KỲ cảnh nào có \`speakingMode: "veo_lip_sync"\` BẮT BUỘC đặt \`shotType\` là **"Medium close-up (chest-up framing)"** để mặt Xu đủ lớn và sắc nét khi đưa vào Veo 3 lip-sync.
   - BẤT KỲ cảnh nào là toàn thân (\`full-body\`) hoặc cận vải/giày PHẢI đặt \`speakingMode: "silent_broll"\`.
6. Nếu nhóm hàng là "footwear" (giày dép), có ít nhất 1 cảnh low-angle/cafe POV cận dáng giày và 1 cảnh toàn thân phối đồ.
7. Ghi đúng \`asmrPreset: "${asmrPreset}"\` vào từng cảnh (trừ cảnh bạn chủ động để "none" nếu không có tiếp xúc vật lý).

=== 5. BỘ SKILL CHUYÊN SÂU ĐƯỢC NẠP CHỌN LỌC (SELECTIVE INJECTION) ===
${getViralHookPacingSkill({
            targetDurationSec,
            sceneCount: effectiveSceneCount,
            deliveryMode,
            kocStats: { heightCm, weightKg },
          })}

${getVeoPromptCraftSkill(params.category, {
            deliveryMode,
            asmrPreset,
            sceneCount: effectiveSceneCount,
            creativeStyleId: styleMeta.id,
            scenario: scenarioMeta.id,
            bpm: params.audioBeatMap?.bpm ?? null,
          })}

${humanRealismBlock}`;

  const { object } = await runWithModelFallback(
    AI_MODELS.deep,
    (modelId, signal, googleProvider) =>
      generateObject({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("deep"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "deep"),
        abortSignal: signal,
        schema: VideoBriefSchema,
        prompt: briefPrompt,
      }),
    {
      label: "Agent03-CreativeDirector",
      agentId: "creative_director",
      perModelTimeoutMs,
      modalities: ["text"],
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: VideoBriefSchema,
          prompt: briefPrompt,
          maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
          signal,
          label: "Agent03-CreativeDirector",
        }),
    }
  );

  // Normalize deliveryMode, speakingMode, recommendedClipSec (4 | 6 | 8), motionPlan, beatSyncCue & totalDurationSec
  const normalizedScenes: VideoBriefScene[] = object.scenes.map((scene, idx) => {
    const isLipSync =
      deliveryMode === "veo_talking_head" && scene.speakingMode === "veo_lip_sync";
    const slice = beatSlices[idx];
    const rawClip = scene.recommendedClipSec ?? slice?.recommendedClipSec ?? scene.durationSec;
    const recommendedClipSec = resolveEffectiveClipSec({
      scene: {
        speakingMode: isLipSync ? "veo_lip_sync" : "silent_broll",
        recommendedClipSec:
          rawClip === 4 || rawClip === 6 || rawClip === 8 ? rawClip : undefined,
        durationSec: scene.durationSec ?? slice?.recommendedClipSec ?? 8,
      },
      deliveryMode,
    });
    const normalizedDurationSec = isLipSync
      ? 8
      : Math.max(4, Math.min(8, Math.round(scene.durationSec || recommendedClipSec)));

    const assignedChoreo =
      reviewChoreographyPlan.find((c) => c.sceneNumber === scene.sceneNumber) ??
      reviewChoreographyPlan[idx] ??
      null;
    const sceneActingPlan = assignedChoreo?.actingPlan ?? null;

    const motionPlan = normalizeMotionPlanV4(scene.motionPlan, recommendedClipSec, {
      intent: scene.purpose || scene.title,
      primaryAction: scene.actionDescription,
      startingPose:
        sceneActingPlan?.startFrameState ||
        "Grounded natural contrapposto stance matching scene framing",
      gazeTarget: sceneActingPlan?.gazeTarget || scene.expressionAndGaze,
      expressionTrigger: sceneActingPlan?.trigger,
      expressionRelease: sceneActingPlan?.release,
      weightTransfer: sceneActingPlan?.bodyWeightShift,
      settleState:
        sceneActingPlan?.endingState ||
        (isLipSync
          ? "Finish spoken line cleanly by 7.2s and hold warm closed-lip smile 7.2-8.0s"
          : "Settle smoothly into balanced stance with relaxed expression"),
      cameraBehavior: scene.cameraMovement,
    });

    const combinedOutfitText = `${params.productName} ${params.analysis.englishProductLockPrompt} ${(params.stylingItems ?? []).map((i) => `${i.name} ${i.englishVisualLock}`).join(" ")}`;
    const danceEligible = isSceneDanceEligible(
      {
        speakingMode: isLipSync ? "veo_lip_sync" : "silent_broll",
        shotType: scene.shotType,
      },
      motionMode
    );
    const assignedTrendPresetId = danceEligible
      ? resolveTrendPresetForScene({
          selectionMode: trendSelectionMode,
          outfitText: combinedOutfitText,
          sceneIndex: idx,
          productCategory: params.category,
          audioBeatMap: params.audioBeatMap ?? null,
        })
      : null;
    const assignedTrendPreset = assignedTrendPresetId
      ? TIKTOK_TREND_PRESET_MAP[assignedTrendPresetId]
      : null;

    return {
      ...scene,
      actionDescription:
        assignedTrendPreset && assignedTrendPresetId
          ? looksLikeDanceActionVi(scene.actionDescription)
            ? scene.actionDescription
            : formatTrendActionDescriptionVi(assignedTrendPresetId)
          : scene.actionDescription,
      shotType:
        assignedTrendPreset?.framing === "medium_upper_body"
          ? "Medium upper-body 9:16 (Mid-thigh up)"
          : scene.shotType,
      durationSec: assignedTrendPreset
        ? assignedTrendPreset.recommendedClipSec
        : normalizedDurationSec,
      recommendedClipSec: assignedTrendPreset
        ? assignedTrendPreset.recommendedClipSec
        : recommendedClipSec,
      beatSyncCue: scene.beatSyncCue?.trim() || slice?.beatSyncCue || undefined,
      speakingMode: isLipSync ? "veo_lip_sync" : "silent_broll",
      asmrPreset: scene.asmrPreset || asmrPreset,
      voice:
        deliveryMode === "visual_music_only"
          ? ""
          : deliveryMode === "veo_talking_head" && !isLipSync
            ? ""
            : scene.voice,
      motionMode,
      trendSelectionMode,
      trendPresetId: assignedTrendPresetId,
      imagePrompt: "",
      veoVideoPrompt: "",
      veoPromptSource: "draft" as const,
      motionPlan,
      actingPlan: sceneActingPlan,
      promptSource: "ai" as const,
    };
  });

  const normalizedTotalDurationSec = Math.max(
    4,
    Math.min(
      48,
      normalizedScenes.reduce((sum, s) => sum + (s.durationSec || 8), 0)
    )
  );

  const normalizedVoiceover =
    deliveryMode === "visual_music_only"
      ? ""
      : deliveryMode === "veo_talking_head"
        ? normalizedScenes
          .filter((s) => s.speakingMode === "veo_lip_sync" && s.voice?.trim())
          .map((s) => s.voice!.trim())
          .join(" ")
        : object.voiceoverScript;

  return {
    ...object,
    deliveryMode,
    voiceoverScript: normalizedVoiceover,
    totalDurationSec: normalizedTotalDurationSec,
    scenes: normalizedScenes,
  };
}

/**
 * Fast single-scene recompiler (3-5s) that regenerates ONLY `imagePrompt` and `veoVideoPrompt`
 * after the user manually edits a scene's storyboard fields in Step 02.
 */
export async function recompileScenePrompts(params: {
  productName: string;
  category: ProductCategory;
  selectedColor?: string | null;
  stylingItems?: StylingAccessoryItem[];
  analysis: ProductAnalysis;
  kocName: string;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  characterDna: string;
  makeupDirective?: string | null;
  hairDirective?: string | null;
  scenario?: VideoScenario;
  backgroundLabel?: string | null;
  aestheticStyle?: string | null;
  deliveryMode: DeliveryMode;
  asmrPreset?: AsmrPreset | null;
  audioBeatMap?: AudioBeatMap | null;
  totalScenes: number;
  scene: VideoBriefScene;
}): Promise<{
  imagePrompt: string;
  veoVideoPrompt: string;
  recommendedClipSec: 4 | 6 | 8;
  beatSyncCue?: string;
  motionPlan: NonNullable<VideoBriefScene["motionPlan"]>;
}> {
  const scenarioMeta = getScenarioMeta(params.scenario);
  const styleMeta = getCreativeStyleMeta(params.aestheticStyle);
  const totalScenes = Math.max(1, Math.min(6, Math.round(params.totalScenes || 3)));
  const isLipSync =
    params.deliveryMode === "veo_talking_head" &&
    params.scene.speakingMode === "veo_lip_sync";
  const effectiveAsmr: AsmrPreset =
    params.scene.asmrPreset || params.asmrPreset || "none";

  const beatSlices = buildSceneBeatSlices({
    audioBeatMap: params.audioBeatMap,
    sceneCount: totalScenes,
    deliveryMode: params.deliveryMode,
  });
  const matchedSlice =
    beatSlices.find((s) => s.sceneNumber === params.scene.sceneNumber) ||
    beatSlices[Math.max(0, Math.min(beatSlices.length - 1, params.scene.sceneNumber - 1))];

  const effectiveClipSec = resolveEffectiveClipSec({
    scene: params.scene,
    deliveryMode: params.deliveryMode,
    templateId: params.analysis.lookbookConfig?.templateId ?? null,
  });

  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

  const { englishLockTable: stylingLockTable } = buildStylingLockTable(
    params.stylingItems
  );
  const environmentLockEnglish = params.backgroundLabel
    ? `Exact room/location from the locked reference background photo (${params.backgroundLabel}) — keep 100% identical walls, flooring, furniture, decor, lighting direction, and color temperature.`
    : scenarioMeta.englishEnvironmentLock;
  const recompileRealism = getHumanRealismDirective({
    stage: "recompile",
    category: params.category,
    sceneRole: params.scene.sceneRole,
    deliveryMode: params.deliveryMode,
    speakingMode: isLipSync ? "veo_lip_sync" : "silent_broll",
    environment: resolveHumanRealismEnvironment({
      backgroundType: params.analysis.lookbookConfig?.backgroundType ?? null,
      outdoorCameraMode: params.analysis.lookbookConfig?.outdoorCameraMode ?? null,
      hasLockedBackground: Boolean(params.backgroundLabel),
    }),
    templateId: params.analysis.lookbookConfig?.templateId ?? null,
    clipSec: effectiveClipSec,
  });

  const recompilePrompt = `You are Agent 03 — Precision Prompt Compiler for vertical 9:16 fashion Keyframe Image & Veo 3 Image-to-Video.
Your job is to compile a fresh, production-ready \`imagePrompt\` and \`veoVideoPrompt\` strictly honoring the user's manually edited scene specification below.

=== 1. PRODUCT & STYLING LOCKS (100% FIDELITY — ZERO DRIFT) ===
- Product: ${params.productName} (${params.category})
- Active Colorway Lock: "${params.selectedColor || "exact colorway in reference image"}"
- English Product Lock: "${params.analysis.englishProductLockPrompt}"
- Immutable Pattern/Design Lock: ${(params.analysis.patternAndDesignLock ?? []).join("; ")}
${stylingLockTable ? `\n${stylingLockTable}\n` : ""}

=== 2. KOC CHARACTER & APPEARANCE LOCK ===
- KOC: ${params.kocName} (${heightText} / ${weightKg}kg)
- Character DNA: ${params.characterDna}
- Makeup Lock: ${params.makeupDirective || "Minimal fresh natural makeup"}
- Hair Lock: ${params.hairDirective || "Long straight jet-black hair with wispy see-through bangs"}

=== 3. ENVIRONMENT, STYLE & BACKGROUND LOCK ===
- Scenario: ${scenarioMeta.label}${params.backgroundLabel ? ` (Locked Photo: ${params.backgroundLabel})` : ""}
- BACKGROUND LOCK (CRITICAL — embed explicitly in imagePrompt): "${environmentLockEnglish}"
- Visual Aesthetic Style: ${styleMeta.label} — "${styleMeta.englishStyleDirective}"
- Camera Config: ${styleMeta.cameraStyle} | motion_level = LOW

=== 4. USER-EDITED SCENE SPECIFICATION (SC-0${params.scene.sceneNumber} / ${totalScenes}) ===
- Scene Title: ${params.scene.title}
- Target Clip Duration: **${effectiveClipSec} seconds** (user set durationSec=${params.scene.durationSec}s)
- Purpose: ${params.scene.purpose || "Fashion Showcase"}
- Shot Type / Framing: ${params.scene.shotType}
- Camera Movement: ${params.scene.cameraMovement}
- Action Description (MUST be reflected faithfully): ${params.scene.actionDescription}
- Expression & Eye Gaze: ${params.scene.expressionAndGaze || "Natural relaxed KOC expression"}
- Micro-Actions: ${(params.scene.microActions ?? []).join(", ") || "Natural subtle human micro-movement"}${params.scene.actingPlan
            ? `\n- Preserved Acting Plan (honor unless user explicitly overrode above): Start="${params.scene.actingPlan.startFrameState || params.scene.actingPlan.initialExpression || ""}" | Action="${params.scene.actingPlan.primaryAction || ""}" | Peak="${params.scene.actingPlan.peakExpression || ""}" | Hands="${params.scene.actingPlan.handOccupancy || ""}" | End="${params.scene.actingPlan.endingState || ""}"`
            : ""
          }
- Product Focus: ${(params.scene.productFocus ?? []).join(", ") || "Overall silhouette and texture"}
- On-Screen Text Context (do NOT render text inside image/video): ${params.scene.onScreenText || "(none)"}
- Speaking Mode: **${isLipSync ? "veo_lip_sync" : "silent_broll"}**
- Dialogue Voice Line: ${isLipSync ? `"${params.scene.voice || ""}"` : '(NONE — strictly closed lips, no speech)'}
- ASMR Preset: ${effectiveAsmr}
- Transition Hint: ${params.scene.transitionHint || "hard_cut"}

=== 5. BEAT CHOREOGRAPHY & TIMING DIRECTIVE ===
- Recommended Clip Duration: ${effectiveClipSec}s
${matchedSlice ? `- Beat Window: ${matchedSlice.startSec.toFixed(1)}–${matchedSlice.endSec.toFixed(1)}s | Cue: ${matchedSlice.beatSyncCue}\n- Choreography Directive (adapt to exact ${effectiveClipSec}s duration): ${matchedSlice.englishChoreographyDirective}` : `- Pace smoothly for a ${effectiveClipSec}s vertical 9:16 fashion clip.`}

=== 6. MANDATORY COMPILATION RULES ===
1. MANDATORY POSE & FRAMING CHANGE (CRITICAL) in \`imagePrompt\`:
   - Start in the exact pose, framing (${params.scene.shotType}), and expression (${params.scene.expressionAndGaze || "candid natural expression"}) described above — MUST clearly differ from the neutral Master Try-on standing pose.
   - ${isLipSync ? 'Because speakingMode is "veo_lip_sync", MUST frame as "vertical 9:16 eye-level medium close-up (chest-up framing)".' : "Keep framing faithful to the user's edited shotType."}
   - Include an explicit \`BACKGROUND LOCK:\` sentence keeping walls, floor, furniture, and lighting 100% identical to the locked environment.
   - Copy EVERY item from the MANDATORY STYLING LOCK TABLE verbatim (zero color/material drift).
2. \`veoVideoPrompt\` MUST be rich, thorough, and production-grade (comparable in detail to \`imagePrompt\`, NEVER a sparse 2-sentence summary):
   - Written for a **${effectiveClipSec}-second** vertical 9:16 Image-to-Video clip animating FROM this scene's keyframe image (Frame 1).
   - Explicitly lock **HERO PRODUCT & HEMLINE/SILHOUETTE**: embed "${params.analysis.englishProductLockPrompt}" + exact dimensions/fit ("${params.analysis.exactDimensions || "exact Frame 1 fit"} | ${params.analysis.silhouetteAndFit}") + explicit anti-drift rule keeping exact skirt/dress hemline & tail length, sleeve length, and patterns 100% identical to Frame 1 with ZERO elongation, shortening, or morphing during movement.
   - Explicitly embed a **SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE** (${effectiveClipSec === 8 ? "'0-2s:', '2-4s:', '4-6s:', '6-8s:'" : "'0-1.5s:', '1.5-3s:', '3-4s:'"}) translating \`actionDescription\`, \`expressionAndGaze\`, \`microActions\`, \`cameraMovement\`, and beat choreography into concrete physical movements, hand placement, gaze transitions, and realistic fabric/hair inertia.
   - Copy EVERY item from the MANDATORY STYLING LOCK TABLE verbatim and lock the exact environment/lighting from Frame 1.
   - Always command 0% BGM.

=== 7. VEO 3 PROMPT CRAFT SKILL ===
${getVeoPromptCraftSkill(params.category, {
            deliveryMode: params.deliveryMode,
            asmrPreset: effectiveAsmr,
            sceneCount: totalScenes,
            creativeStyleId: styleMeta.id,
            scenario: scenarioMeta.id,
            bpm: params.audioBeatMap?.bpm ?? null,
          })}

${recompileRealism}`;

  const { object } = await runWithModelFallback(
    AI_MODELS.deep,
    (modelId, signal, googleProvider) =>
      generateObject({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("deep"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "deep"),
        abortSignal: signal,
        schema: RecompiledScenePromptsSchema,
        prompt: recompilePrompt,
      }),
    {
      label: "Agent03-SceneRecompile",
      agentId: "creative_director",
      perModelTimeoutMs: 15_000,
      modalities: ["text"],
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: RecompiledScenePromptsSchema,
          prompt: recompilePrompt,
          maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
          signal,
          label: "Agent03-SceneRecompile",
        }),
    }
  );

  const normalizedMotionPlan = normalizeMotionPlanV4(
    object.motionPlan ?? params.scene.motionPlan,
    effectiveClipSec,
    {
      templateId: params.analysis.lookbookConfig?.templateId ?? null,
      sceneRole: params.scene.sceneRole,
      intent: params.scene.purpose || params.scene.title,
      primaryAction: params.scene.actionDescription,
      startingPose:
        params.scene.motionPlan?.startingPose ||
        params.scene.actingPlan?.startFrameState ||
        "Grounded stance matching scene shotType and Frame 1",
      gazeTarget:
        params.scene.actingPlan?.gazeTarget || params.scene.expressionAndGaze,
      expressionTrigger: params.scene.actingPlan?.trigger,
      expressionRelease: params.scene.actingPlan?.release,
      weightTransfer: params.scene.actingPlan?.bodyWeightShift,
      settleState:
        params.scene.actingPlan?.endingState ||
        (isLipSync
          ? "Finish Vietnamese line by 7.2s and hold relaxed closed-lip smile"
          : "Settle smoothly into poised balance"),
      cameraBehavior: params.scene.cameraMovement,
    }
  );

  return {
    imagePrompt: object.imagePrompt.trim(),
    veoVideoPrompt: object.veoVideoPrompt.trim(),
    recommendedClipSec: effectiveClipSec,
    beatSyncCue: params.scene.beatSyncCue?.trim() || matchedSlice?.beatSyncCue || undefined,
    motionPlan: normalizedMotionPlan,
  };
}

const BriefRepairSchema = z.object({
  hook3s: z.string().describe("Hook 3s đã sửa hết lỗi văn mẫu AI / sai chỉ số KOC"),
  cta: z.string().describe("CTA cuối video đã sửa hết lỗi văn mẫu AI"),
  voiceoverScript: z
    .string()
    .describe("Lời thoại/voiceover tổng đã sửa sạch (để trống nếu visual_music_only)"),
  patchedScenes: z
    .array(
      z.object({
        sceneNumber: z.number().int().min(1).max(6),
        shotType: z.string(),
        voice: z.string(),
        onScreenText: z.string(),
        imagePrompt: z.string(),
        veoVideoPrompt: z.string(),
      })
    )
    .describe("Chỉ trả về các cảnh có lỗi cần sửa; giữ nguyên cảnh đã đạt chuẩn"),
  repairSummaryVi: z
    .string()
    .describe("Tóm tắt 1 câu tiếng Việt những lỗi đã sửa"),
});

/**
 * Self-Healing Script Critic (Agent 03b)
 * Repairs ONLY the issues flagged by Skill 07 (script-critic) so token usage stays minimal (~1.5k-2.5k).
 */
export async function repairBriefIssues(params: {
  productName: string;
  kocName: string;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  deliveryMode: DeliveryMode;
  asmrPreset?: AsmrPreset | null;
  hook3s: string;
  cta: string;
  voiceoverScript: string;
  scenes: VideoBriefScene[];
  hardFailures: string[];
  suggestions: string[];
}): Promise<{
  hook3s: string;
  cta: string;
  voiceoverScript: string;
  scenes: VideoBriefScene[];
  repairedSceneNumbers: number[];
  repairSummaryVi: string;
}> {
  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

  const compactScenes = params.scenes.map((s) => ({
    sceneNumber: s.sceneNumber,
    title: s.title,
    durationSec: s.durationSec,
    speakingMode: s.speakingMode || "silent_broll",
    shotType: s.shotType,
    voice: s.voice || "",
    onScreenText: s.onScreenText || "",
    imagePrompt: s.imagePrompt,
    veoVideoPrompt: s.veoVideoPrompt,
  }));

  const repairRealism = getHumanRealismDirective({
    stage: "repair",
    category: "clothing",
    deliveryMode: params.deliveryMode,
    clipSec: 8,
  });

  const repairPrompt = `You are Agent 03b — Precision Script Repair Editor for Vietnamese KOC "${params.kocName}" (${heightText} / ${weightKg}kg, giọng Hà Nội tự nhiên anti-hype).
Your ONLY job is to fix the exact Quality Gate issues listed below while preserving the original concept, product accuracy, and clean scenes.

=== CONTEXT ===
- Product: ${params.productName}
- Delivery Mode: ${params.deliveryMode}
- ASMR Preset: ${params.asmrPreset || "none"}
- KOC Real Stats Lock: ${heightText} / ${weightKg}kg (NEVER mention 1m5x, "nấm lùn", "chân ngắn").

=== QUALITY GATE ISSUES TO FIX ===
Hard Failures (MUST FIX 100%):
${params.hardFailures.length > 0 ? params.hardFailures.map((f, i) => `${i + 1}. ${f}`).join("\n") : "(None)"}

Suggestions (FIX IF APPLICABLE):
${params.suggestions.length > 0 ? params.suggestions.map((s, i) => `${i + 1}. ${s}`).join("\n") : "(None)"}

=== CURRENT BRIEF ===
- hook3s: "${params.hook3s}"
- cta: "${params.cta}"
- voiceoverScript: "${params.voiceoverScript}"
- scenes: ${JSON.stringify(compactScenes)}

=== STRICT REPAIR RULES ===
1. Anti-AI Copy: Remove ALL clichés ("xin chào mọi người", "hôm nay mình sẽ giới thiệu", "siêu phẩm", "không thể bỏ qua", "lựa chọn hoàn hảo", "nhanh tay sở hữu", "tuyệt vời nhất"). Use natural casual Hanoi Gen-Z Vietnamese.
2. If deliveryMode is "veo_talking_head":
   - Every scene with speakingMode="veo_lip_sync" MUST have **18–24 pure Vietnamese words** (hard cap 26 words, minimum 14 words).
   - ZERO English words or abbreviations in spoken \`voice\` (replace "2xx/5xx" → "hai trăm mấy/năm trăm mấy", "ko" → "không", "ce" → "chị em", "OOTD" → "bộ đồ", "freesize" → "một cỡ", "basic" → "đơn giản", "mix & match" → "phối đồ", "hack dáng" → "tôn dáng", "KOC" → "mình").
   - Every speaking scene MUST have chest-up medium close-up framing in \`shotType\` and \`imagePrompt\` (e.g. "vertical 9:16 eye-level medium close-up (chest-up framing)"). Remove any "full-body" / "head-to-toe" / "toàn thân" from lip-sync scenes.
   - Sync the exact repaired Vietnamese line into \`veoVideoPrompt\` as \`Dialogue (Vietnamese): "<exact repaired voice>"\` and ensure \`[VOICE DNA LOCK\` is present.
3. If deliveryMode is "visual_music_only":
   - \`voiceoverScript\` and every scene \`voice\` MUST be empty "".
   - Ensure Scene 1 has concise \`onScreenText\` (3–10 words).
4. Keep \`imagePrompt\` and \`veoVideoPrompt\` rich and faithful to the original scene (only patch the broken constraints; do NOT shorten or strip product/background/styling locks).
5. In \`patchedScenes\`, return ONLY scenes that actually changed.
${repairRealism}`;

  const { object } = await runWithModelFallback(
    AI_MODELS.deep,
    (modelId, signal, googleProvider) =>
      generateObject({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("deep"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "deep"),
        abortSignal: signal,
        schema: BriefRepairSchema,
        prompt: repairPrompt,
      }),
    {
      label: "Agent03b-ScriptRepair",
      agentId: "script_repair",
      perModelTimeoutMs: 18_000,
      modalities: ["text"],
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: BriefRepairSchema,
          prompt: repairPrompt,
          maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
          signal,
          label: "Agent03b-ScriptRepair",
        }),
    }
  );

  const patchMap = new Map(object.patchedScenes.map((p) => [p.sceneNumber, p]));
  const mergedScenes: VideoBriefScene[] = params.scenes.map((scene) => {
    const patch = patchMap.get(scene.sceneNumber);
    if (!patch) return scene;
    return {
      ...scene,
      shotType: patch.shotType.trim() || scene.shotType,
      voice:
        params.deliveryMode === "visual_music_only"
          ? ""
          : patch.voice.trim(),
      onScreenText: patch.onScreenText.trim(),
      imagePrompt: patch.imagePrompt.trim() || scene.imagePrompt,
      veoVideoPrompt: patch.veoVideoPrompt.trim() || scene.veoVideoPrompt,
    };
  });

  const finalVoiceoverScript =
    params.deliveryMode === "visual_music_only"
      ? ""
      : params.deliveryMode === "veo_talking_head"
        ? mergedScenes
          .filter((s) => s.speakingMode === "veo_lip_sync" && s.voice?.trim())
          .map((s) => s.voice!.trim())
          .join(" ")
        : object.voiceoverScript.trim() || params.voiceoverScript;

  return {
    hook3s: object.hook3s.trim() || params.hook3s,
    cta: object.cta.trim() || params.cta,
    voiceoverScript: finalVoiceoverScript,
    scenes: mergedScenes,
    repairedSceneNumbers: object.patchedScenes.map((p) => p.sceneNumber),
    repairSummaryVi:
      object.repairSummaryVi.trim() || "Đã tự động sửa các lỗi kịch bản theo Quality Gate.",
  };
}
