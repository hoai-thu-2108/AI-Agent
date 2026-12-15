import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb } from "@/db";
import {
  kocProfiles,
  kocWardrobe,
  products,
  videoAssets,
  videoBriefs,
} from "@/db/schema";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "@/lib/ai/clients";
import { getActingModeVeoDirective } from "@/lib/ai/skills/veo-prompt-craft.skill";
import {
  assignCampaignChoreographyPlan,
  formatAssignedChoreographyPromptBlock,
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
  DEFAULT_MAKEUP_PRESETS,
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
  type LookbookOutdoorCameraMode,
  type LookbookTemplateId,
  type ProductAnalysis,
  type SceneActionBeat,
  type StylingAccessoryItem,
  type VideoBriefScene,
} from "@/types/agent";

export const maxDuration = 60;

export type { LookbookHookTheme, LookbookTemplateId };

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
  imagePrompt: z
    .string()
    .describe(
      "Full vertical 9:16 photorealistic English prompt for generating this exact Look on KOC Xu in the locked room background"
    ),
  veoVideoPrompt: z
    .string()
    .describe(
      "Rich 4-second vertical 9:16 Veo 3 Image-to-Video prompt with second-by-second pose/movement timeline, 0% speech (closed lips), 0% BGM"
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

const HOOK_THEME_DIRECTIVES: Record<LookbookHookTheme, string> = {
  color_pairing: `HOOK THEME = "PHỐI MÀU (COLOR-PAIRING)" — Tạo hook tò mò về cách kết hợp màu sắc dựa trên đúng bảng màu các set đồ (VD: "Màu nâu kết hợp màu kem sữa thì ra vibe gì?", "3 công thức phối màu trung tính cho dáng 1m67"). Nhãn onScreenText mỗi cảnh nêu rõ tên công thức màu (VD: "Look 1 · Đen + Nâu caramel", tối đa 8 chữ).`,
  tryon_haul_rating: `HOOK THEME = "TRY-ON HAUL CHẤM ĐIỂM" — Tạo hook kéo bình luận chọn set đẹp nhất (VD: "1m67 48kg thử nhanh 4 set đồ mới — chấm điểm set nào đỉnh nhất?"). Nhãn onScreenText mỗi cảnh ghi rõ "Look 1", "Look 2"... kèm 2-3 từ điểm nhấn.`,
  occasion_styling: `HOOK THEME = "PHỐI ĐỒ THEO HOÀN CẢNH" — Gắn mỗi set với 1 dịp mặc cụ thể (đi cafe, đi học, đi làm, hẹn hò cuối tuần — VD: "Cuối tuần đi cafe hay hẹn hò mặc set nào?"). Nhãn onScreenText ghi dịp mặc ngắn gọn cho từng cảnh.`,
  clean_no_text: `HOOK THEME = "CLEAN AESTHETIC (KHÔNG CHỮ TRÊN VIDEO)" — Toàn bộ onScreenText của các cảnh BẮT BUỘC để chuỗi rỗng "". Chỉ viết hook3s & cta gọn để dùng cho caption đăng bài; video sạch 100% tập trung vào visual & chuyển cảnh bắt beat nhạc trend.`,
};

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
      nailPresetId?: string | null;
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

    const includeIntroBundle = Boolean(body.includeIntroBundle);
    const introStyle: LookbookIntroStyle =
      body.introStyle === "rack_touch" ? "rack_touch" : "arm_bundle";
    const actingMode: ActingMode =
      body.actingMode === "expressive_anti_ai"
        ? "expressive_anti_ai"
        : "template_clone";

    const maxSets = includeIntroBundle ? 7 : 8;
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

    const actingDirective = getActingModeVeoDirective(actingMode, templateId);
    const choreographyPlan =
      actingMode === "expressive_anti_ai"
        ? assignCampaignChoreographyPlan({
            templateId,
            deliveryMode: "visual_music_only",
            category: "dress",
            isOutdoor: backgroundType === "outdoor_custom",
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
    const choreographyPlanBlock = formatAssignedChoreographyPromptBlock(
      choreographyPlan,
      templateId,
      introStyle
    );
    const postRawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
    const postAvailableMakeups = postRawMakeups.some((m) => m.id === "bare_face")
      ? postRawMakeups
      : [DEFAULT_MAKEUP_PRESETS[0], ...postRawMakeups];
    const activeMakeupMeta =
      postAvailableMakeups.find((m) => m.id === "daily_clean") ??
      postAvailableMakeups[0];
    const activeHairMeta = KOC_HAIR_PRESETS[0];

    const google = getGoogleProvider("creative");
    const { object } = await runWithModelFallback(
      AI_MODELS.creative,
      (modelId, signal) =>
        generateObject({
          model: google(modelId),
          maxRetries: 0,
          abortSignal: signal,
          schema: LookbookBriefSchema,
          prompt: `You are Agent 03 — Viral TikTok Fashion Lookbook Director for Vietnamese KOC "${koc.name}" (${heightText} / ${weightKg}kg).
Design a high-retention **Multi-Set Try-On Haul / Lookbook** vertical 9:16 storyboard in **visual_music_only** mode (0% spoken dialogue, trending BGM drives beat-synced outfit transitions) strictly conforming to Blueprint **${bp.blueprintVersion}** (${bp.creatorHandle}).

=== KOC, NAILS & FIXED ROOM LOCK ===
- KOC: ${koc.name} (${heightText} / ${weightKg}kg) — NEVER mention 1m5x or "nấm lùn".
- Character DNA (bone structure & proportions ONLY): ${koc.characterDna}
- REQUIRED Makeup for Look scenes (${activeMakeupMeta?.name}): ${softenGlassSkinDirective(activeMakeupMeta?.englishDirective)} (SUPERSEDES any bare-face/no-makeup in Character DNA; Intro scene uses bare face)
- REQUIRED Hairstyle (${activeHairMeta?.name}): ${activeHairMeta?.englishDirective}
- Nails Lock: ${nailDirective}
${
  backgroundType === "outdoor_custom"
    ? isDynamicOutdoor
      ? `- Outdoor Travel Vlog Environment (SAME location & lighting, DIVERSE camera angles across Looks — HIGHEST PRIORITY OVERRIDE): "${resolvedBgLabel}" — keep the EXACT same outdoor location, sky color, scenery palette, and natural ambient daylight across all scenes so it feels like one cohesive real trip, while giving EACH Look its own fresh camera angle & movement below.
- CRITICAL ENVIRONMENT OVERRIDE: STRICTLY IGNORE & REPLACE any indoor apartment room, warm off-white walls, dark walnut wood flooring, locked static tripod, or indoor doorway references inside the Blueprint template below.
- ASSIGNED PER-LOOK CAMERA ANGLES (MUST APPLY EXACTLY IN EACH LOOK'S shotType, cameraMovement, imagePrompt & veoVideoPrompt):
${buildOutdoorDynamicAnglesBlock(orderedSets.length)}`
      : `- Locked Outdoor / Custom Environment (IDENTICAL across ALL scenes — HIGHEST PRIORITY OVERRIDE): "${resolvedBgLabel}" — stationary vertical 9:16 camera, exact same outdoor/custom location, ground surface, background scenery, natural ambient lighting, and framing across every scene.
- CRITICAL ENVIRONMENT OVERRIDE: STRICTLY IGNORE & REPLACE any indoor apartment room, warm off-white walls, dark walnut wood flooring, or indoor doorway references inside the Blueprint template below. Adapt the exact camera rhythm, pose beats, and transitions naturally to "${resolvedBgLabel}" (e.g., for doorway_walk_editorial, step smoothly into frame from the left side along the outdoor pathway instead of an apartment doorway).`
    : `- Locked Background Room (IDENTICAL across ALL scenes): "${resolvedBgLabel}" — stationary vertical 9:16 camera, exact same walls, dark walnut floor, lighting, and framing across every scene.`
}

=== SELECTED OUTFIT SETS (${orderedSets.length} looks — STRICT 1:1 ORDER) ===
${setsManifest}

=== MANDATORY TEMPLATE BLUEPRINT (${bp.blueprintVersion}) ===
${bp.templateCloneDirective}

=== ACTING & EXPRESSION DIRECTIVE ===
${actingDirective}
${choreographyPlanBlock ? `\n${choreographyPlanBlock}\n` : ""}

${introDirective ? `=== INTRO SCENE SC-01 DIRECTIVE (BARE FACE + ZERO FLOATING HANGERS) ===\n${introDirective}\n` : ""}
=== HOOK & STYLE DIRECTIVE ===
- ${HOOK_THEME_DIRECTIVES[hookTheme]}
${mainIdea ? `- USER MAIN CONCEPT / CORE THEME (HIGHEST PRIORITY — align campaignTitle, conceptSummary, hook3s, cta, and every Look's onScreenText tightly to this concept): "${mainIdea}"` : ""}
${body.customHookHint?.trim() ? `- User custom hook idea: "${body.customHookHint.trim()}"` : ""}
${body.title?.trim() ? `- Preferred Campaign Title: "${body.title.trim()}"` : ""}
- EXACT Total Scenes: **${totalScenes}** scenes (${includeIntroBundle ? `SC-01 = Intro Bundle Tease (${introStyle}), then SC-02..SC-0${totalScenes} = Look 1..Look ${orderedSets.length}` : `SC-01..SC-0${totalScenes} = Look 1..Look ${orderedSets.length}`}).

=== MANDATORY SCENE RULES (STRICT >98% BLUEPRINT COMPLIANCE) ===
1. Delivery Mode is **visual_music_only**: ZERO spoken dialogue, ZERO talking/singing, ZERO BGM inside Veo 3 prompts — allow natural varied expressions (bright open smiles, playful pouts, cool editorial neutrality, half-smirks, winks) freely per scene.
2. Each Look scene MUST embed ONLY the EXACT \`English Visual Lock\` of its assigned outfit set (ZERO bleed from other Looks).
3. Set \`durationSec\` = ${bp.targetLookSec} (target kept duration >=85% of ${bp.clipDurationSec}s clip) for EVERY Look scene and include the exact 3-beat second-by-second timeline matching ${bp.blueprintVersion} in every \`veoVideoPrompt\`.
4. **LOOK 1 (ROOM ANCHOR) ANTI-STIFFNESS RULE (CRITICAL):** Look 1 anchors ONLY the room/environment architecture, lighting, and camera distance — NEVER a stiff straight-on mannequin/ID-photo pose or blank deadpan face! For Look 1's \`imagePrompt\`, \`actionDescription\`, and \`expressionAndGaze\`, ALWAYS direct KOC Xu into a relaxed, candid stance expressing Look 1's assigned unique expression.
5. **ANTI-AI REAL-TIME VEO 3 PACING RULE (CRITICAL):** In every \`veoVideoPrompt\`, NEVER use slow-motion trigger words like "smoothly", "gracefully", "delicately", "unhurried", "slow push-in", or "cinematic". Always write crisp **real-time 1.0x everyday walking/moving speed** as candid handheld iPhone 30fps TikTok footage filmed by a friend (subtle real handheld camera motion, authentic wind blowing hair/fabric). Keep 2–3 natural, relatable expression shifts per 8s clip (NEVER robotic anatomical face-scripting like "lip corners lift first").
6. Keep all Vietnamese text natural, Gen-Z Hanoi anti-hype (NO "siêu phẩm", "xin chào mọi người", "không thể bỏ qua").`,
        }),
      { label: "Agent03-LookbookMultiSet", perModelTimeoutMs: 18_000, totalBudgetMs: 45_000 }
    );

    // Deterministic structured normalization enforcing 100% Blueprint fields for >98.00/100 fidelity
    const normalizedScenes: VideoBriefScene[] = [];
    for (let idx = 0; idx < totalScenes; idx++) {
      const isIntro = includeIntroBundle && idx === 0;
      const lookIndex = includeIntroBundle ? idx - 1 : idx;
      const assignedSet = isIntro ? null : orderedSets[lookIndex];
      const rawSc = object.scenes[idx];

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
              description: "Nháy mắt / nghiêng đầu cười tinh nghịch tạo nhịp chuyển vào Look 1",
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
            ? `${orderedSets.length} set phối đồ 1m67`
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

      const resolvedImagePrompt =
        rawSc?.imagePrompt && rawSc.imagePrompt.trim().length >= 30
          ? rawSc.imagePrompt.trim()
          : isIntro
            ? `${introDirective} Photorealistic 9:16 vertical 4K fashion photo of KOC Xu (${heightText}/${weightKg}kg) in ${resolvedBgLabel}, fresh bare face, nails: ${nailDirective}.`
            : `Photorealistic 9:16 vertical 4K fashion photo of KOC Xu (${heightText}/${weightKg}kg) wearing ${assignedSet?.englishVisualLock || "outfit"}, framing ${bp.expectedFraming} in ${backgroundType === "outdoor_custom" ? `outdoor/custom setting ${resolvedBgLabel}` : `locked room ${resolvedBgLabel}`}, nails: ${nailDirective}.`;

      const assignedOutdoorAngle =
        isDynamicOutdoor && !isIntro
          ? OUTDOOR_TRAVEL_CAMERA_ANGLES[
              lookIndex % OUTDOOR_TRAVEL_CAMERA_ANGLES.length
            ]
          : null;

      const isRef40Look =
        templateId === "doorway_walk_editorial" && !isIntro;
      const resolvedVeoPrompt = isRef40Look
        ? buildRef40IngredientsVeoPrompt({
            outfitSummary: assignedSet?.englishVisualLock || assignedSet?.name,
            kocHeightCm: heightCm,
            kocWeightKg: weightKg,
            hairDirective: activeHairMeta?.englishDirective,
            roomLabel: resolvedBgLabel,
            backgroundType,
            outdoorCameraMode,
            cameraAngleDirective: assignedOutdoorAngle?.enDirective,
          })
        : rawSc?.veoVideoPrompt && rawSc.veoVideoPrompt.trim().length >= 30
          ? rawSc.veoVideoPrompt.trim()
          : bp.requiredActionBeats.map((b) => b.enDirective).join("\n");

      normalizedScenes.push({
        sceneNumber: idx + 1,
        title: rawSc?.title?.trim() || defaultTitle,
        durationSec: isIntro
          ? 1.8
          : isRef40Look
            ? bp.clipDurationSec
            : bp.targetLookSec,
        recommendedClipSec: isIntro ? 4 : bp.clipDurationSec,
        purpose: isIntro
          ? `Intro Tease (${introStyle === "rack_touch" ? "Giá chữ A" : "Ôm chồng đồ"})`
          : `Lookbook Try-On — Look ${lookIndex + 1}`,
        shotType: isIntro
          ? "Medium-full 9:16 (Intro)"
          : rawSc?.shotType || `${bp.expectedFraming} (9:16)`,
        cameraMovement: rawSc?.cameraMovement || bp.expectedCameraAxis,
        actionDescription:
          rawSc?.actionDescription ||
          (isIntro
            ? "Cầm/giới thiệu cụm đồ nhá hàng trước khi biến hình"
            : bp.requiredActionBeats.map((b) => b.labelVi).join(" → ")),
        expressionAndGaze:
          rawSc?.expressionAndGaze ||
          (isIntro
            ? "Mặt mộc tươi tắn, nháy mắt tinh nghịch nhìn camera"
            : "Biểu cảm tự nhiên theo nhịp Template, ánh mắt chuyển động linh hoạt"),
        microActions: (rawSc?.microActions ?? []).slice(0, 3),
        productFocus: (rawSc?.productFocus ?? []).slice(0, 3),
        speakingMode: "silent_broll",
        voice: "",
        onScreenText: resolvedOnScreenText,
        imagePrompt: resolvedImagePrompt,
        veoVideoPrompt: resolvedVeoPrompt,
        transitionHint: bp.expectedTransitionHint,
        // Per-scene overrides: Intro defaults to bare_face (mặt mộc)
        makeupPresetId: isIntro ? "bare_face" : null,
        hairPresetId: null,
        nailPresetId,
        // Structured fields for strict >98.00/100 Blueprint Fidelity evaluation
        assignedWardrobeItemId: assignedSet?.id ?? null,
        sceneRole: isIntro ? "intro_bundle" : "look_tryon",
        framingEnum: isIntro ? "medium_closeup_intro" : bp.expectedFraming,
        cameraAxisEnum: bp.expectedCameraAxis,
        actionBeats: structuredBeats,
        actingMode,
      });
    }

    const lookbookConfig: LookbookCampaignConfig = {
      isLookbook: true,
      templateId,
      blueprintVersion: bp.blueprintVersion,
      hookTheme,
      mainIdea: mainIdea || null,
      customHookHint: body.customHookHint?.trim() || null,
      backgroundType,
      ...(outdoorCameraMode ? { outdoorCameraMode } : {}),
      includeIntroBundle,
      introStyle,
      actingMode,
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
    const includeIntroBundle =
      typeof body.lookbookConfig?.includeIntroBundle === "boolean"
        ? body.lookbookConfig.includeIntroBundle
        : Boolean(prevCfg?.includeIntroBundle);
    const introStyle: LookbookIntroStyle =
      body.lookbookConfig?.introStyle === "rack_touch" || body.lookbookConfig?.introStyle === "arm_bundle"
        ? body.lookbookConfig.introStyle
        : prevCfg?.introStyle ?? "arm_bundle";
    const actingMode: ActingMode =
      body.lookbookConfig?.actingMode === "expressive_anti_ai" || body.lookbookConfig?.actingMode === "template_clone"
        ? body.lookbookConfig.actingMode
        : prevCfg?.actingMode ?? "template_clone";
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
    if (includeIntroBundle && stylingSets.length >= 8) {
      return NextResponse.json(
        {
          error:
            "Chiến dịch đang có 8 set đồ — không thể bật thêm cảnh SC-01 Intro (tối đa 8 cảnh tổng).",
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
        : brief.makeupPresetId || "daily_clean";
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
      availableMakeups.find((m) => m.id === "daily_clean") ??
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
    const actingDirective = getActingModeVeoDirective(actingMode, mergedTemplateId);
    const patchChoreographyPlan =
      actingMode === "expressive_anti_ai"
        ? assignCampaignChoreographyPlan({
            templateId: mergedTemplateId,
            deliveryMode: "visual_music_only",
            category: product.category || "dress",
            isOutdoor: patchBackgroundType === "outdoor_custom",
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
    const patchChoreographyBlock = formatAssignedChoreographyPromptBlock(
      patchChoreographyPlan,
      mergedTemplateId,
      introStyle
    );

    const setsManifest = stylingSets
      .map(
        (s, idx) =>
          `Look ${idx + 1} [wardrobeItemId=${s.wardrobeItemId ?? idx + 1}]: "${s.name}" | English Visual Lock: "${stripWardrobePositionTag(s.englishVisualLock)}"`
      )
      .join("\n");

    const google = getGoogleProvider("creative");
    const { object } = await runWithModelFallback(
      AI_MODELS.creative,
      (modelId, signal) =>
        generateObject({
          model: google(modelId),
          maxRetries: 0,
          abortSignal: signal,
          schema: LookbookBriefSchema,
          prompt: `You are Agent 03 — Viral TikTok Fashion Lookbook Director for Vietnamese KOC "${koc.name}" (${heightText} / ${weightKg}kg).
Regenerate the complete **${totalScenes}-scene** vertical 9:16 Lookbook storyboard strictly conforming to Blueprint **${bp.blueprintVersion}** (${bp.creatorHandle}).
- Character DNA (bone structure & proportions ONLY): ${koc.characterDna}
- REQUIRED Makeup for Look scenes (${activeMakeupMeta?.name}): ${softenGlassSkinDirective(activeMakeupMeta?.englishDirective)} (SUPERSEDES any bare-face/no-makeup in Character DNA; Intro scene uses bare face)
- REQUIRED Hairstyle (${activeHairMeta?.name}): ${activeHairMeta?.englishDirective}
- Nails Lock: ${nailDirective}
${
  patchBackgroundType === "outdoor_custom"
    ? isPatchDynamicOutdoor
      ? `- Outdoor Travel Vlog Environment (SAME location & lighting, DIVERSE camera angles — HIGHEST PRIORITY OVERRIDE): "${resolvedBgLabel}" — STRICTLY IGNORE any indoor apartment walls, dark walnut wood flooring, locked static tripod, or indoor doorway references inside the Blueprint below. Apply each Look's assigned camera angle:\n${buildOutdoorDynamicAnglesBlock(stylingSets.length)}`
      : `- Locked Outdoor / Custom Environment (HIGHEST PRIORITY OVERRIDE): "${resolvedBgLabel}" — STRICTLY IGNORE any indoor apartment walls, dark walnut wood flooring, or indoor doorway references inside the Blueprint below; adapt all poses & camera beats naturally to "${resolvedBgLabel}".`
    : `- Locked Room: "${resolvedBgLabel}"`
}
- Sets (${stylingSets.length}):
${setsManifest}
- Blueprint:
${bp.templateCloneDirective}
- Acting Mode:
${actingDirective}
${patchChoreographyBlock ? `\n${patchChoreographyBlock}\n` : ""}${introDirective ? `- Intro SC-01:\n${introDirective}` : ""}
- Hook Theme: ${HOOK_THEME_DIRECTIVES[hookTheme]}
${patchMainIdea ? `- User Main Concept / Core Theme (align hook, concept & Look onScreenText): "${patchMainIdea}"` : ""}
${prevCfg?.customHookHint ? `- Custom Hook Hint: "${prevCfg.customHookHint}"` : ""}
- Mode: visual_music_only (0% speech, natural varied candid reactions at real-time 1.0x brisk everyday pace — STRICTLY NO slow-motion words like "gracefully/delicately/cinematic/slow push-in", candid handheld iPhone 30fps TikTok vlog look, 0% BGM).
- Keep each scene's \`imagePrompt\` and \`veoVideoPrompt\` concise (2–3 crisp sentences, <= 70 words each) so all ${totalScenes} scenes return fast and cleanly.`,
        }),
      { label: "Agent03-LookbookRegenerate", perModelTimeoutMs: 18_000, totalBudgetMs: 45_000 }
    );

    const expectedWardrobeIds = stylingSets.map((s, idx) => s.wardrobeItemId ?? idx + 1);
    const normalizedScenes: VideoBriefScene[] = [];
    for (let idx = 0; idx < totalScenes; idx++) {
      const isIntro = includeIntroBundle && idx === 0;
      const lookIndex = includeIntroBundle ? idx - 1 : idx;
      const assignedSet = isIntro ? null : stylingSets[lookIndex];
      const assignedId = isIntro ? null : expectedWardrobeIds[lookIndex];
      const rawSc = object.scenes[idx] ?? object.scenes[object.scenes.length - 1];

      const structuredBeats: SceneActionBeat[] = isIntro
        ? [
            {
              startSec: 0,
              endSec: 2.0,
              beatType: introStyle === "rack_touch" ? "intro_rack_reveal" : "intro_arm_bundle_hold",
              description:
                introStyle === "rack_touch"
                  ? "Đứng cạnh giá treo chữ A lướt tay chạm nhẹ các set đồ"
                  : "Ôm gọn chồng đồ trước ngực khoe bảng màu các set (0 móc treo)",
            },
            {
              startSec: 2.0,
              endSec: 4.0,
              beatType: "intro_beat_trigger",
              description: "Nháy mắt / nghiêng đầu cười tinh nghịch tạo nhịp chuyển vào Look 1",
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
            ? `${stylingSets.length} set phối đồ ${heightText}`
            : `Look ${lookIndex + 1} · OOTD`;
      const rawText = (rawSc?.onScreenText || "").trim();
      const resolvedOnScreenText =
        hookTheme === "clean_no_text"
          ? ""
          : rawText && rawText.split(/\s+/).length <= 12
            ? rawText
            : fallbackText;

      const patchOutdoorAngle =
        isPatchDynamicOutdoor && !isIntro
          ? OUTDOOR_TRAVEL_CAMERA_ANGLES[
              lookIndex % OUTDOOR_TRAVEL_CAMERA_ANGLES.length
            ]
          : null;

      const isRef40Look =
        mergedTemplateId === "doorway_walk_editorial" && !isIntro;
      const resolvedPatchVeoPrompt = isRef40Look
        ? buildRef40IngredientsVeoPrompt({
            outfitSummary: assignedSet?.englishVisualLock || assignedSet?.name,
            kocHeightCm: heightCm,
            kocWeightKg: weightKg,
            hairDirective: activeHairMeta?.englishDirective,
            roomLabel: resolvedBgLabel,
            backgroundType: patchBackgroundType,
            outdoorCameraMode: patchOutdoorCameraMode,
            cameraAngleDirective: patchOutdoorAngle?.enDirective,
          })
        : rawSc?.veoVideoPrompt && rawSc.veoVideoPrompt.trim().length >= 30
          ? rawSc.veoVideoPrompt.trim()
          : bp.requiredActionBeats.map((b) => b.enDirective).join("\n");

      normalizedScenes.push({
        sceneNumber: idx + 1,
        title:
          rawSc?.title?.trim() ||
          (isIntro
            ? `Intro Nhá Hàng (${introStyle === "rack_touch" ? "Giá Treo Chữ A" : "Ôm Chồng Đồ"})`
            : `Look ${lookIndex + 1}: ${assignedSet?.name.slice(0, 38) || `Set ${lookIndex + 1}`}`),
        durationSec: isIntro
          ? 1.8
          : isRef40Look
            ? bp.clipDurationSec
            : bp.targetLookSec,
        recommendedClipSec: isIntro ? 4 : bp.clipDurationSec,
        purpose: isIntro
          ? `Intro Tease (${introStyle === "rack_touch" ? "Giá chữ A" : "Ôm chồng đồ"})`
          : `Lookbook Try-On — Look ${lookIndex + 1}`,
        shotType: isIntro ? "Medium-full 9:16 (Intro)" : rawSc?.shotType || `${bp.expectedFraming} (9:16)`,
        cameraMovement: rawSc?.cameraMovement || bp.expectedCameraAxis,
        actionDescription:
          rawSc?.actionDescription ||
          (isIntro
            ? "Cầm/giới thiệu cụm đồ nhá hàng trước khi biến hình"
            : bp.requiredActionBeats.map((b) => b.labelVi).join(" → ")),
        expressionAndGaze:
          rawSc?.expressionAndGaze ||
          (isIntro ? "Mặt mộc tươi tắn, nháy mắt tinh nghịch" : "Biểu cảm tự nhiên theo nhịp Template"),
        microActions: (rawSc?.microActions ?? []).slice(0, 3),
        productFocus: (rawSc?.productFocus ?? []).slice(0, 3),
        speakingMode: "silent_broll",
        voice: "",
        onScreenText: resolvedOnScreenText,
        imagePrompt:
          rawSc?.imagePrompt && rawSc.imagePrompt.trim().length >= 30
            ? rawSc.imagePrompt.trim()
            : `Photorealistic 9:16 vertical 4K fashion photo of KOC Xu (${heightText}/${weightKg}kg) wearing ${assignedSet?.englishVisualLock || "outfit"} in ${resolvedBgLabel}, nails: ${nailDirective}.`,
        veoVideoPrompt: resolvedPatchVeoPrompt,
        transitionHint: bp.expectedTransitionHint,
        makeupPresetId: isIntro ? "bare_face" : null,
        hairPresetId: null,
        nailPresetId,
        assignedWardrobeItemId: assignedId,
        sceneRole: isIntro ? "intro_bundle" : "look_tryon",
        framingEnum: isIntro ? "medium_closeup_intro" : bp.expectedFraming,
        cameraAxisEnum: bp.expectedCameraAxis,
        actionBeats: structuredBeats,
        actingMode,
      });
    }

    const nextLookbookConfig: LookbookCampaignConfig = {
      isLookbook: true,
      templateId: mergedTemplateId,
      blueprintVersion: bp.blueprintVersion,
      hookTheme,
      mainIdea: patchMainIdea || null,
      customHookHint: prevCfg?.customHookHint ?? null,
      backgroundType: patchBackgroundType,
      ...(patchOutdoorCameraMode ? { outdoorCameraMode: patchOutdoorCameraMode } : {}),
      includeIntroBundle,
      introStyle,
      actingMode,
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
