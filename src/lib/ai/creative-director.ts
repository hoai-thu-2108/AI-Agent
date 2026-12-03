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
  type ProductAnalysis,
  type ProductCategory,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";

const SceneSchema = z.object({
  sceneNumber: z.number().int().min(1),
  title: z.string().describe("Tên ngắn của cảnh bằng tiếng Việt (VD: Toàn thân khoe form dáng)"),
  durationSec: z.number().int().min(4).max(10),
  purpose: z
    .string()
    .describe("Mục đích phân cảnh: Hook / Khoe form dáng / Cận họa tiết & chất vải / CTA"),
  shotType: z
    .string()
    .describe("Loại khung hình (VD: Toàn thân 9:16, Cận cảnh họa tiết/chất vải, Góc nghiêng 3/4)"),
  cameraMovement: z
    .string()
    .describe("Chuyển động camera mượt và an toàn (VD: Slow push-in, Gentle pan dọc thân váy, Static locked)"),
  actionDescription: z
    .string()
    .describe("Kịch bản hành động chi tiết của KOC trong cảnh bằng tiếng Việt"),
  voice: z
    .string()
    .describe("Lời thoại voiceover tiếng Việt riêng cho cảnh này (1-2 câu ngắn khớp thời lượng cảnh, không emoji)"),
  productFocus: z
    .array(z.string())
    .min(1)
    .max(4)
    .describe("Các chi tiết sản phẩm cần làm nổi bật ở cảnh này (VD: màu sắc, cổ vuông, họa tiết hoa nhí)"),
  onScreenText: z
    .string()
    .describe("Gợi ý chữ chèn ngắn trên màn hình TikTok/Reels (tiếng Việt, dưới 10 từ)"),
  imagePrompt: z
    .string()
    .describe(
      "English prompt for generating this scene's 9:16 keyframe image from the Master Try-on image, strictly preserving the KOC's exact face/body and 100% of the product's pattern, seams, colors, and silhouette."
    ),
  veoVideoPrompt: z
    .string()
    .describe(
      "English Image-to-Video prompt for Veo 3 (vertical 9:16). Describe ONLY smooth, natural, slow-to-medium movement, lighting, and camera motion. Include ambient/silent audio instruction (no spoken dialogue). Explicitly command Veo 3 to preserve 100% of the garment pattern, stitching, design details, and KOC identity from the first frame."
    ),
});

const VideoBriefSchema = z.object({
  aestheticStyle: z
    .string()
    .describe("Phong cách video chủ đạo (VD: Korean, Minimalist, Vintage, Y2K, Streetwear...)"),
  targetAudience: z.string().describe("Đối tượng khách hàng mục tiêu cụ thể"),
  conceptSummary: z.string().describe("Ý tưởng & concept video tổng thể (tiếng Việt, 2-4 câu)"),
  hook3s: z.string().describe("Hook 3 giây đầu giữ chân người xem trên TikTok/Reels (tiếng Việt)"),
  cta: z.string().describe("Lời kêu gọi hành động (CTA) dẫn người xem đến sản phẩm (tiếng Việt)"),
  voiceoverScript: z
    .string()
    .describe(
      "Lời thoại đọc voiceover tiếng Việt tự nhiên kiểu KOC review (khoảng 45-75 chữ, đọc trôi chảy trong 15-25 giây, bắt đầu bằng hook và kết bằng CTA, không ghi chú ngoặc vuông hay emoji)."
    ),
  totalDurationSec: z.number().int().min(10).max(40),
  scenes: z.array(SceneSchema).min(2).max(4),
});

export interface GeneratedVideoBrief {
  aestheticStyle: string;
  targetAudience: string;
  conceptSummary: string;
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
  analysis: ProductAnalysis;
  kocName: string;
  characterDna: string;
  voiceStyle?: string | null;
  format: VideoFormat;
  scenario?: VideoScenario;
  backgroundLabel?: string | null;
  creativeStyleId?: CreativeStyleId;
  playbookId?: ViralPlaybookId | null;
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

  const { object } = await runWithModelFallback(
    AI_MODELS.creative,
    (modelId, signal) =>
      generateObject({
        model: google(modelId),
        maxRetries: 0,
        abortSignal: signal,
        schema: VideoBriefSchema,
        prompt: `Bạn là Agent 03 — Creative Director (Giám đốc Sáng tạo Video Thời trang TikTok/Reels).
Nhiệm vụ của bạn là lập một **Video Brief có cấu trúc đầy đủ 8 mục** để chuyển thẳng cho Image Studio & Video Studio thực thi mà không cần suy nghĩ lại prompt.

=== 1. THÔNG TIN SẢN PHẨM ===
- Tên: ${params.productName}
- Nhóm hàng: ${params.category}
- Giá: ${params.price || "Chưa nêu"}
- Phân tích sản phẩm: ${JSON.stringify(params.analysis, null, 2)}

=== 2. NHÂN VẬT KOC CỐ ĐỊNH (BẮT BUỘC KHÓA CỨNG) ===
- Tên KOC: ${params.kocName}
- Phong cách giọng nói / văn phong KOC: ${params.voiceStyle || "Nữ Việt Nam tự nhiên, gần gũi, chân thật kiểu review thời trang"}
- Character DNA (PHẢI giữ nguyên 100% trong mọi imagePrompt và veoVideoPrompt):
${params.characterDna}

=== 3. CẤU HÌNH CONCEPT 3 TRỤC ĐÃ CHỌN (DATA-DRIVEN CONFIG) ===
- Trục 1 — Format: ${formatMeta.label} (${formatMeta.durationRange}) · ${formatMeta.description}
- Trục 2 — Bối cảnh (Scenario): ${scenarioMeta.label} (${scenarioMeta.subtitle})${params.backgroundLabel ? ` · Ảnh nền khóa cố định: "${params.backgroundLabel}"` : ""}
  → Environment & Lighting Lock (PHẢI giữ nhất quán 100% bối cảnh & ánh sáng này xuyên suốt các cảnh để KHÔNG bị lệch màu vải sản phẩm):
  "${params.backgroundLabel ? `Exact room/location from the locked reference background photo (${params.backgroundLabel}) — keep identical walls, furniture, lighting, and perspective across every scene.` : scenarioMeta.englishEnvironmentLock}"
- Trục 3 — Phong cách thể hiện (Creative Style): ${styleMeta.label} (${styleMeta.description})
  → Camera & Motion Config: ${styleMeta.cameraStyle} | motion_level = ${styleMeta.motionLevel}
  → English Style Directive: "${styleMeta.englishStyleDirective}"
- Số cảnh đề xuất: ${formatMeta.defaultSceneCount} cảnh dọc 9:16 (mỗi cảnh 5-8 giây)
${params.customNotes ? `- Yêu cầu thêm từ người dùng: ${params.customNotes}` : ""}
${
  playbookMeta
    ? `
=== 3B. KHUÔN MẪU VIRAL PLAYBOOK THỰC CHIẾN (BẮT BUỘC BÁM SÁT NHỊP & CẤU TRÚC) ===
- Playbook đã chọn: ${playbookMeta.label} (${playbookMeta.durationSec}s · Hợp: ${playbookMeta.targetTag})
- Công thức Hook mẫu: ${playbookMeta.hookFormula}
- Sườn phân cảnh chuẩn viral:
${playbookMeta.directorBlueprint}
`
    : ""
}
=== 4. QUY TẮC BẮT BUỘC CHO PROMPT HÌNH ẢNH & VEO 3 ===
1. BẢO TOÀN SẢN PHẨM 100%: Mọi imagePrompt và veoVideoPrompt PHẢI khóa chặt chi tiết từ "englishProductLockPrompt":
   "${params.analysis.englishProductLockPrompt}"
   Không được thay đổi họa tiết, đường may, màu sắc, cổ áo, nút/khóa hay kiểu dáng giày.
2. KHÓA BỐI CẢNH & ÁNH SÁNG ĐỒNG NHẤT: Mọi phân cảnh trong video PHẢI giữ cùng 1 bối cảnh & hướng sáng (${scenarioMeta.label}) — chỉ thay đổi góc máy (toàn thân → góc 3/4 → cận chất vải/họa tiết) để màu sản phẩm không bị lệch tông giữa các cảnh.
3. KHÓA KOC CỐ ĐỊNH & KHÔNG MẤP MÁY MÔI: Vì hệ thống dùng Voiceover lồng tiếng (Edge TTS), trong veoVideoPrompt PHẢI ghi rõ "KOC does NOT speak and does NOT move lips, only natural soft smile and subtle relaxed expression" (cấm nhép miệng để không bị lệch tiếng!).
4. CHUYỂN ĐỘNG AN TOÀN (motion_level: LOW): Chỉ dùng chuyển động chậm, mượt, tự nhiên (xoay nhẹ 30-45 độ, bước chậm, tay vuốt nhẹ tà váy/chất vải, camera push-in mượt). TRÁNH xoay 360 độ nhanh hoặc nhảy.
5. ÂM THANH: Ghi rõ trong veoVideoPrompt là "natural subtle ambient sound only, no spoken dialogue, no background music".
6. Nếu nhóm hàng là "footwear" (giày dép), có ít nhất 1 cảnh low-angle cận dáng giày bước đi và 1 cảnh toàn thân phối đồ.

=== 5. BỘ SKILL CHUYÊN SÂU ĐƯỢC NẠP TỰ ĐỘNG ===
${getViralHookPacingSkill(playbookMeta?.durationSec || 20)}

${getVeoPromptCraftSkill(params.category)}`,
      }),
    { label: "Agent03-CreativeDirector", perModelTimeoutMs: 22_000 }
  );

  return object;
}

