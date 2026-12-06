import { generateObject } from "ai";
import { z } from "zod";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "./clients";
import { getVeoPromptCraftSkill, getViralHookPacingSkill } from "./skills";
import {
  getCreativeStyleMeta,
  getScenarioMeta,
  getViralPlaybookMeta,
  type CreativeStyleId,
  type VideoScenario,
  type ViralPlaybookId,
} from "@/lib/concept-library";
import {
  VIDEO_FORMATS,
  type AsmrPreset,
  type AudioBeatMap,
  type DeliveryMode,
  type ProductAnalysis,
  type ProductCategory,
  type StylingAccessoryItem,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";

const SceneSchema = z.object({
  sceneNumber: z.number().int().min(1),
  title: z
    .string()
    .describe("Tên ngắn của cảnh bằng tiếng Việt (VD: Trung-cận Hook nói thẳng nỗi lo)"),
  durationSec: z.number().int().min(4).max(10),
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
  imagePrompt: z
    .string()
    .describe(
      "English prompt for generating this scene's 9:16 keyframe image from the Master Try-on image. CRITICAL: If speakingMode is 'veo_lip_sync', MUST explicitly frame as an eye-level medium close-up (chest-up framing) so facial articulation has maximum sharpness; strictly preserve KOC identity and 100% of product details/color/length."
    ),
  veoVideoPrompt: z
    .string()
    .describe(
      "English Image-to-Video prompt for Veo 3 (vertical 9:16, 8s 3-beat choreography). If speakingMode is 'veo_lip_sync', MUST embed the exact Voice DNA Lock, Vietnamese Lip-Sync articulation rules, and exact Vietnamese Dialogue string from `voice`. If 'silent_broll', MUST strictly enforce closed lips / no speech. Embed the active Optional ASMR foley block if asmrPreset != 'none'. Always command 0% BGM and preserve 100% garment/KOC/environment fidelity."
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
  totalDurationSec: z.number().int().min(8).max(48),
  scenes: z.array(SceneSchema).min(1).max(6),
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
  audioBeatMap?: AudioBeatMap | null;
  preferredAesthetic?: string;
  customNotes?: string;
}): Promise<GeneratedVideoBrief> {
  const google = getGoogleProvider();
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
  const requestedSceneCount =
    typeof params.sceneCount === "number" &&
    Number.isFinite(params.sceneCount) &&
    params.sceneCount >= 1 &&
    params.sceneCount <= 6
      ? Math.round(params.sceneCount)
      : playbookMeta?.defaultSceneCount || formatMeta.defaultSceneCount || 3;
  const effectiveSceneCount = Math.max(1, Math.min(6, requestedSceneCount));
  const targetDurationSec = effectiveSceneCount * 8;

  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

  const stylingLockEnglish = (params.stylingItems ?? [])
    .filter((s) => s.name?.trim() || s.englishVisualLock?.trim())
    .map((s) => s.englishVisualLock?.trim() || s.name.trim())
    .join("; ");
  const stylingLockVietnamese = (params.stylingItems ?? [])
    .filter((s) => s.name?.trim())
    .map((s) => s.name.trim())
    .join(", ");

  // Smart scene choreography allocation tailored to flexible sceneCount & deliveryMode
  const sceneAllocationGuide =
    deliveryMode === "veo_talking_head"
      ? effectiveSceneCount === 1
        ? "- 1 cảnh duy nhất (8s): Trung-cận cảnh (chest-up, veo_lip_sync) nói trọn câu Hook + 1 ưu điểm thật + chốt mềm (18–24 từ)."
        : effectiveSceneCount === 2
          ? "- Cảnh 1 (veo_lip_sync · Trung-cận chest-up): Hook nói trực tiếp đánh thẳng nỗi lo (18–24 từ).\n- Cảnh 2 (silent_broll · Toàn thân/Tự bước tới cam): Im môi mỉm cười chứng minh phom dáng & chất vải (voice = \"\")."
          : `- Phân bổ xen kẽ Talking-Head & B-roll chuẩn ref-05/30/36/37 cho đúng ${effectiveSceneCount} cảnh:\n  * Cảnh 1: \`speakingMode: "veo_lip_sync"\` (Trung-cận chest-up, nói 18–24 từ Hook).\n  * Các cảnh giữa (SC-02..SC-0${effectiveSceneCount - 1}): Ưu tiên \`speakingMode: "silent_broll"\` (Toàn thân xoay dáng / Cận chất vải / Self-zoom, đặt \`voice: ""\`), chỉ dùng thêm tối đa 1 cảnh \`veo_lip_sync\` trung-cận nếu ${effectiveSceneCount} >= 4.\n  * Cảnh cuối (SC-0${effectiveSceneCount}): \`speakingMode: "veo_lip_sync"\` (Trung-cận chest-up, nói 18–24 từ chốt anti-hype + CTA mềm, 0.8s cuối khép môi cười).`
      : `- Chia đúng **${effectiveSceneCount} cảnh** dọc 9:16 (mỗi cảnh 8s, tổng ${targetDurationSec}s), TẤT CẢ đều đặt \`speakingMode: "silent_broll"\`, đa dạng cỡ cảnh trong cùng 1 không gian (Toàn thân -> Trung cảnh/Tương tác vải -> Cận chi tiết/Góc 3/4 -> Kết dáng).`;

  const perModelTimeoutMs = effectiveSceneCount >= 5 ? 28_000 : 22_000;

  const { object } = await runWithModelFallback(
    AI_MODELS.creative,
    (modelId, signal) =>
      generateObject({
        model: google(modelId),
        maxRetries: 0,
        abortSignal: signal,
        schema: VideoBriefSchema,
        prompt: `Bạn là Agent 03 — Creative Director (Giám đốc Sáng tạo Video Thời trang TikTok/Reels Đa Phương Thức).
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
- Makeup Preset Lock: ${params.makeupDirective || "Minimal fresh natural makeup"}
- Hair Style Preset Lock: ${params.hairDirective || "Long straight jet-black hair with wispy see-through bangs"}
- Character DNA (PHẢI giữ nguyên 100% trong mọi imagePrompt và veoVideoPrompt):
${params.characterDna}

=== 3. CẤU HÌNH CONCEPT, CHẾ ĐỘ THỂ HIỆN & SỐ PHÂN CẢNH ===
- Chế độ thể hiện (\`deliveryMode\`): **${deliveryMode}**
- Âm thanh ASMR nền (\`asmrPreset\`): **${asmrPreset}**
- Số phân cảnh BẮT BUỘC: Đúng **${effectiveSceneCount} cảnh** dọc 9:16 (mỗi cảnh 8 giây -> \`totalDurationSec = ${targetDurationSec}\`)
- Trục 1 — Format: ${formatMeta.label} (${formatMeta.durationRange}) · ${formatMeta.description}
- Trục 2 — Bối cảnh (Scenario): ${scenarioMeta.label} (${scenarioMeta.subtitle})${params.backgroundLabel ? ` · Ảnh nền khóa cố định: "${params.backgroundLabel}"` : ""}
  → Environment & Lighting Lock (giữ nhất quán 100% xuyên suốt ${effectiveSceneCount} cảnh để KHÔNG lệch màu vải):
  "${params.backgroundLabel ? `Exact room/location from the locked reference background photo (${params.backgroundLabel}) — keep identical walls, furniture, lighting, and perspective across every scene.` : scenarioMeta.englishEnvironmentLock}"
- Trục 3 — Phong cách thể hiện (Creative Style): ${styleMeta.label} (${styleMeta.description})
  → Camera & Motion Config: ${styleMeta.cameraStyle} | motion_level = ${styleMeta.motionLevel}
  → English Style Directive: "${styleMeta.englishStyleDirective}"
${params.customNotes ? `- Yêu cầu thêm từ người dùng: ${params.customNotes}` : ""}
${
  playbookMeta
    ? `
=== 3B. KHUÔN MẪU VIRAL PLAYBOOK (BÁM SÁT CẤU TRÚC, VẪN TÔN TRỌNG ĐÚNG ${effectiveSceneCount} CẢNH & CHẾ ĐỘ ${deliveryMode}) ===
- Playbook đã chọn: ${playbookMeta.label} (${playbookMeta.targetTag})
- Công thức Hook mẫu: ${playbookMeta.hookFormula}
- Sườn định hướng:
${playbookMeta.directorBlueprint}
`
    : ""
}
${
  params.audioBeatMap
    ? `
=== 3C. NHỊP NHẠC MUSIC-FIRST (AUDIO BEAT MAP TỪ AGENT 06A — BIÊN ĐẠO KHỚP BEAT-DROP) ===
- Nhịp nhạc: ${params.audioBeatMap.bpm} BPM | Energy: ${params.audioBeatMap.energyCurve} | Tổng dài: ${params.audioBeatMap.durationSec}s
- Điểm Beat-Drop mạnh nhất: **${params.audioBeatMap.beatDropSec} giây** | Các mốc cắt đề xuất: ${params.audioBeatMap.recommendedCutsSec.join("s, ")}s
- Quy tắc biên đạo khớp nhạc (chỉ khớp mốc năng lượng & chuyển cảnh, không ép Veo 3 hát nhép):
  * Cảnh 1 (Intro build-up trước ${params.audioBeatMap.beatDropSec}s): Động tác tạo đà nhẹ nhàng/chỉ Text Hook, kết thúc bằng 1 cử chỉ kích hoạt chuyển cảnh rõ ràng (chỉ cam / xoay vai / vung tay nhẹ), đặt \`transitionHint: "beat_drop"\`.
  * Cảnh 2 (Ngay cú Beat-Drop): Mở bùng năng lượng ngay từ giây 0.0 của clip (biến hình lên đồ, bước tiến tự tin tới cam, xoay bung tà váy) để khi Auto-Edit cắt đúng ${params.audioBeatMap.beatDropSec}s video ăn khớp 90–95% nhịp drop!
`
    : ""
}
=== 4. QUY TẮC BẮT BUỘC CHO PHÂN CẢNH, IMAGE PROMPT & VEO 3 ===
1. BẢO TOÀN SẢN PHẨM & PHỐI ĐỒ 100%: Mọi \`imagePrompt\` và \`veoVideoPrompt\` PHẢI khóa chặt chi tiết từ "englishProductLockPrompt":
   "${params.analysis.englishProductLockPrompt}"
   - Khóa màu sắc đang quay: "${params.selectedColor || "exact colorway in reference image"}".
   ${stylingLockEnglish ? `- Khóa bộ đồ phối kèm (KHÔNG tự đổi quần/váy/giày/túi): "${stylingLockEnglish}".` : ""}
   - Khóa Makeup & Tóc: Makeup="${params.makeupDirective || "natural fresh makeup"}" | Hair="${params.hairDirective || "long straight jet-black hair with wispy see-through bangs"}".
   - KHÔNG thay đổi họa tiết, đường may, màu sắc, chiều dài sản phẩm hay tự biến áo thường thành croptop.
2. KHÓA BỐI CẢNH THỐNG NHẤT & PHÂN BỔ ĐÚNG ${effectiveSceneCount} CẢNH:
   - Mọi cảnh PHẢI giữ **cùng 1 không gian thống nhất** (${params.backgroundLabel ? `exact locked reference background "${params.backgroundLabel}"` : scenarioMeta.label}), KHÔNG đổi sang phòng/quán khác.
   ${sceneAllocationGuide}
3. ÉP KHUNG HÌNH CHEST-UP CHO CẢNH NÓI KHỚP MIỆNG (\`veo_lip_sync\`):
   - BẤT KỲ cảnh nào có \`speakingMode: "veo_lip_sync"\` BẮT BUỘC viết \`imagePrompt\` ở khung hình **"vertical 9:16 eye-level medium close-up (chest-up framing)"** để mặt Xu đủ lớn và sắc nét khi đưa vào Veo 3 lip-sync.
   - BẤT KỲ cảnh nào là toàn thân (\`full-body\`) hoặc cận vải/giày PHẢI đặt \`speakingMode: "silent_broll"\`.
4. Nếu nhóm hàng là "footwear" (giày dép), có ít nhất 1 cảnh low-angle/cafe POV cận dáng giày và 1 cảnh toàn thân phối đồ.
5. Ghi đúng \`asmrPreset: "${asmrPreset}"\` vào từng cảnh (trừ cảnh bạn chủ động để "none" nếu không có tiếp xúc vật lý).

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
})}`,
      }),
    { label: "Agent03-CreativeDirector", perModelTimeoutMs }
  );

  // Normalize deliveryMode & scene speakingMode/asmrPreset cleanly
  const normalizedScenes: VideoBriefScene[] = object.scenes.map((scene) => {
    const isLipSync =
      deliveryMode === "veo_talking_head" && scene.speakingMode === "veo_lip_sync";
    return {
      ...scene,
      speakingMode: isLipSync ? "veo_lip_sync" : "silent_broll",
      asmrPreset: scene.asmrPreset || asmrPreset,
      voice:
        deliveryMode === "visual_music_only"
          ? ""
          : deliveryMode === "veo_talking_head" && !isLipSync
            ? ""
            : scene.voice,
    };
  });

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
    scenes: normalizedScenes,
  };
}
