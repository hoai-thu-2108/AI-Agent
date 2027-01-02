import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { products, videoAssets, videoBriefs } from "@/db/schema";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithKeyAndModelFallback,
} from "@/lib/ai/clients";
import {
  DECOR_ROOM_STYLES,
  DECOR_SUB_NICHES,
  DECOR_VIDEO_ENGINES,
  isDecorCampaign,
  mapDecorSlotsToSceneAssets,
  normalizeDecorVideoEngine,
  resolveDecorConfig,
} from "@/lib/decor-blueprints";
import {
  buildDecorKeyframeSlots,
  splitDecorVoiceoverForScenes,
} from "@/lib/ai/skills/decor-reverse-keyframe.skill";
import { fetchMediaAsBase64 } from "@/lib/storage";
import type {
  DecorActorMode,
  DecorCampaignConfig,
  DecorFlowerStyleMode,
  DecorKeyframeSlot,
  DecorRoomStyleId,
  DecorSubNiche,
  DecorVideoEngine,
  MarketplacePlatform,
  ProductAnalysis,
  StylingAccessoryItem,
  VideoBriefScene,
} from "@/types/agent";

export const maxDuration = 60;

const DecorVisionInitSchema = z.object({
  summary: z.string(),
  materialEstimate: z.string(),
  colorPalette: z.array(z.string()).default([]),
  patternAndDesignLock: z.array(z.string()).default([]),
  englishProductLockPrompt: z.string(),
  hasSmallVietnameseTextRisk: z.boolean().default(false),
  hook3s: z.string(),
  cta: z.string(),
  voiceoverScript: z.string(),
  sceneVoiceovers: z.array(z.string()).default([]),
});

function parseJsonObject<S extends z.ZodTypeAny>(rawText: string, schema: S): z.infer<S> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  const slice = first >= 0 && last > first ? candidate.slice(first, last + 1) : candidate;
  return schema.parse(JSON.parse(slice));
}

function inferShortProductNounVi(
  productName: string,
  subNiche: DecorSubNiche
): string {
  const lower = productName.toLowerCase();
  if (lower.includes("lọ hoa")) return "lọ hoa";
  if (lower.includes("bình gốm")) return "bình hoa gốm";
  if (lower.includes("bình hoa") || lower.includes("bình ")) return "bình hoa";
  if (lower.includes("đĩa sen") || lower.includes("đĩa hoa sen")) return "đĩa hoa sen";
  if (lower.includes("đế nhung")) return "đế nhung";
  if (lower.includes("đế mâm")) return "đế mâm";
  if (lower.includes("mâm ngũ quả")) return "mâm ngũ quả";
  if (lower.includes("khay mứt")) return "khay mứt";
  if (lower.includes("khay")) return "khay";
  if (lower.includes("ấm trà") || lower.includes("ấm chén")) return "bộ ấm trà";
  if (lower.includes("tháp")) return "set tháp Tết";
  if (lower.includes("đèn")) return "đèn decor";
  if (lower.includes("tranh")) return "tranh treo tường";
  if (lower.includes("thảm")) return "thảm trải sàn";
  if (lower.includes("kệ")) return "kệ gỗ";
  if (lower.includes("ly") || lower.includes("tách")) return "bộ ly tách";
  if (subNiche === "flower_vase") return "bình hoa";
  if (subNiche === "tet_table_tray") return "khay mâm Tết";
  if (subNiche === "tet_tower_diy") return "set phụ kiện tháp Tết";
  if (subNiche === "wall_room_makeover") return "set decor";
  return "món decor này";
}

function buildDecorScenesFromSlots(params: {
  videoEngine: DecorVideoEngine;
  subNiche: DecorSubNiche;
  productName?: string;
  slots: DecorKeyframeSlot[];
  sceneVoiceovers?: string[];
  fallbackVoiceover?: string;
}): VideoBriefScene[] {
  const isFlower = params.subNiche === "flower_vase";
  const shortNoun = inferShortProductNounVi(
    params.productName || "",
    params.subNiche
  );
  const engine = normalizeDecorVideoEngine(params.videoEngine);
  if (engine === "veo_1x8s") {
    const slot1 = params.slots.find((s) => s.slotNumber === 1);
    const slot2 = params.slots.find((s) => s.slotNumber === 2);
    const isTray = params.subNiche === "tet_table_tray";
    const isTower = params.subNiche === "tet_tower_diy";
    return [
      {
        sceneNumber: 1,
        title: isTower
          ? "Cảnh 1 · Lắp set phụ kiện tháp bánh kẹo Tết 8s (Ảnh 1 → Ảnh 2)"
          : isTray
            ? "Cảnh 1 · Bày mâm / Khay Tết hoàn thiện 8s (Ảnh 1 → Ảnh 2)"
            : isFlower
              ? "Cảnh 1 · Cắm hoa gọn đẹp 8s (Ảnh 1 → Ảnh 2)"
              : "Cảnh 1 · Decor hoàn thiện 8s (Ảnh 1 → Ảnh 2)",
        durationSec: 8,
        shotType: "Static Tripod 9:16 Straight-On",
        cameraMovement: "Static locked tripod (no camera movement)",
        onScreenText: "",
        actionDescription: isTower
          ? "Từ cụm bánh/nước trần trên đế (Ảnh 1), đôi tay lần lượt bọc lưới tuyết, gắn quạt, hoa nhung và phụ kiện khớp Ảnh 2 trong 8 giây, rồi rút sạch tay."
          : isTray
            ? "Từ khay/đĩa trống (Ảnh 1), đôi tay lần lượt xếp từng tầng quả/mứt & điểm hoa từ dưới lên trên khớp Ảnh 2 trong 8 giây, rồi rút sạch tay."
            : isFlower
              ? "Từ bình trống (Ảnh 1), đôi tay cắm lần lượt từng cành hoa khớp Ảnh 2 trong 8 giây, rồi rút sạch tay."
              : "Từ không gian trống (Ảnh 1), sắp đặt hoàn thiện khớp Ảnh 2 trong 8 giây.",
        voice:
          params.sceneVoiceovers?.[0] ||
          params.fallbackVoiceover ||
          (isTower
            ? `Đầu tiên bọc lưới tuyết quanh chân tháp, tiếp theo gắn quạt và hoa nhung lên cho nổi bật, điểm thêm phụ kiện là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`
            : isTray
              ? `Đầu tiên xếp lớp nền, tiếp theo đặt quả lên theo tầng, điểm thêm hoa lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
              : isFlower
                ? `Đầu tiên cắm khung ngoài trước, tiếp theo xếp đều hoa xung quanh, điểm thêm lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
                : `Đầu tiên đặt ${shortNoun} ở giữa, rồi xếp thêm phụ kiện xung quanh cho gọn đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`),
        speakingMode: "silent_broll",
        imagePrompt: slot2?.promptEn || slot1?.promptEn || "Photorealistic 9:16 decor setup",
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "one_take",
      },
    ];
  }

  if (engine === "gemini_10s") {
    const slot1 = params.slots.find((s) => s.slotNumber === 1);
    const slot2 = params.slots.find((s) => s.slotNumber === 2);
    const isTower = params.subNiche === "tet_tower_diy";
    return [
      {
        sceneNumber: 1,
        title: isTower
          ? "Lắp set phụ kiện tháp bánh kẹo Tết 10s (Tháp trần → Thành phẩm)"
          : isFlower
            ? "Cắm hoa đơn giản 10s (Bình trống → Thành phẩm)"
            : "Biến hóa không gian Before → After (10s)",
        durationSec: 10,
        shotType: "Static Tripod 9:16 Straight-On",
        cameraMovement: "Static locked tripod (no camera movement)",
        onScreenText: "",
        actionDescription: isTower
          ? "Đôi tay lần lượt bọc lưới tuyết, gắn quạt, hoa nhung và phụ kiện trang trí lên cụm bánh/lon nước trần (Ảnh 1) thành tháp Tết hoàn chỉnh (Ảnh 2) trong 10 giây."
          : isFlower
            ? "Đôi tay cắm lần lượt từng cành hoa từ bình trống (Ảnh 1) thành thành phẩm (Ảnh 2) trong 10 giây."
            : "Sắp đặt từng món decor từ không gian trống (Ảnh 1) đến thành phẩm (Ảnh 2) trong 10 giây.",
        voice:
          params.sceneVoiceovers?.[0] ||
          params.fallbackVoiceover ||
          (isTower
            ? `Đầu tiên bọc lưới tuyết quanh chân tháp, tiếp theo gắn quạt và hoa nhung lên cho nổi bật, điểm thêm phụ kiện là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`
            : isFlower
              ? `Đầu tiên cắm khung ngoài trước, tiếp theo xếp đều hoa xung quanh, điểm thêm lá xanh cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
              : `Đầu tiên xếp lớp nền lên ${shortNoun}, tiếp theo bày từng món từ dưới lên trên cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`),
        speakingMode: "silent_broll",
        imagePrompt: slot2?.promptEn || slot1?.promptEn || "Photorealistic 9:16 decor setup",
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "one_take",
      },
    ];
  }

  if (engine === "veo_4_storyboard") {
    const getSlotPrompt = (n: number) =>
      params.slots.find((s) => s.slotNumber === n)?.promptEn || "Photorealistic 9:16 decor step";
    return [
      {
        sceneNumber: 1,
        title: isFlower
          ? "Cảnh 1 · Đặt xốp vào miệng bình (Ảnh 1 → Ảnh 2)"
          : "Cảnh 1 · Đặt món chính trung tâm (Ảnh 1 → Ảnh 2)",
        durationSec: 3,
        shotType: "Static Tripod 9:16 Straight-On",
        cameraMovement: "Static locked tripod (no camera movement)",
        onScreenText: "",
        actionDescription: isFlower
          ? "Hai tay đặt & ấn chắc cục xốp xanh vào miệng bình (3s), rút sạch tay khớp Ảnh 2."
          : "Đặt món decor chính cố định ở trung tâm (3s), rút sạch tay khớp Ảnh 2.",
        voice:
          params.sceneVoiceovers?.[0] ||
          `Đầu tiên mình đặt gọn xốp vào miệng ${shortNoun} nhé.`,
        speakingMode: "silent_broll",
        imagePrompt: getSlotPrompt(2),
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "hard_cut",
      },
      {
        sceneNumber: 2,
        title: isFlower
          ? "Cảnh 2 · Cắm khung lá xanh định hình (Ảnh 2 → Ảnh 3)"
          : "Cảnh 2 · Thêm phụ kiện khung 50% (Ảnh 2 → Ảnh 3)",
        durationSec: 5,
        shotType: "Static Tripod 9:16 Straight-On",
        cameraMovement: "Static locked tripod (no camera movement)",
        onScreenText: "",
        actionDescription: isFlower
          ? "Cắm lần lượt các lá xanh định hình ngoài cùng tạo dáng chóp quạt (5s), rút sạch tay khớp Ảnh 3."
          : "Thêm các phụ kiện khung lớn 50% (5s), rút sạch tay khớp Ảnh 3.",
        voice:
          params.sceneVoiceovers?.[1] ||
          "Tiếp theo cắm khung lá xanh ngoài cùng để chốt dáng nhé.",
        speakingMode: "silent_broll",
        imagePrompt: getSlotPrompt(3),
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "hard_cut",
      },
      {
        sceneNumber: 3,
        title: isFlower
          ? "Cảnh 3 · Cắm hoa chính theo tầng (Ảnh 3 → Ảnh 4)"
          : "Cảnh 3 · Hoàn thiện 80% chi tiết chính (Ảnh 3 → Ảnh 4)",
        durationSec: 6,
        shotType: "Static Tripod 9:16 Straight-On",
        cameraMovement: "Static locked tripod (no camera movement)",
        onScreenText: "",
        actionDescription: isFlower
          ? "Giữ nguyên khung lá, cắm lần lượt từng bông hoa chính theo tầng từ trên xuống (6s), rút sạch tay khớp Ảnh 4."
          : "Thêm các món phụ kiện chính còn lại (6s), rút sạch tay khớp Ảnh 4.",
        voice:
          params.sceneVoiceovers?.[2] ||
          "Rồi cắm đều các cành hoa chính theo tầng từ trên xuống.",
        speakingMode: "silent_broll",
        imagePrompt: getSlotPrompt(4),
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "hard_cut",
      },
      {
        sceneNumber: 4,
        title: isFlower
          ? "Cảnh 4 · Điểm lá chân che xốp & Hoàn thiện (Ảnh 4 → Ảnh 5)"
          : "Cảnh 4 · Điểm nhấn cuối & Thành phẩm (Ảnh 4 → Ảnh 5)",
        durationSec: 4,
        shotType: "Static Tripod 9:16 Straight-On",
        cameraMovement: "Static locked tripod (no camera movement)",
        onScreenText: "",
        actionDescription: isFlower
          ? "Cắm lá chân che xốp & hoa phụ xung quanh, chỉnh nhẹ rồi rút sạch tay khớp Ảnh 5 (4s)."
          : "Thêm chi tiết điểm nhấn cuối cùng, rút sạch tay khớp Ảnh 5 (4s).",
        voice:
          params.sceneVoiceovers?.[3] ||
          `Điểm thêm lá chân là xong, mẫu ${shortNoun} em để dưới bình luận nhé!`,
        speakingMode: "silent_broll",
        imagePrompt: getSlotPrompt(5),
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "hard_cut",
      },
    ];
  }

  const slot1 = params.slots.find((s) => s.slotNumber === 1);
  const slot2 = params.slots.find((s) => s.slotNumber === 2);
  const slot3 = params.slots.find((s) => s.slotNumber === 3);

  return [
    {
      sceneNumber: 1,
      title: isFlower
        ? "Cảnh 1 · Đặt bình (1.0s) + Cắm khung hoa (Ảnh 1 → Ảnh 2)"
        : "Cảnh 1 · Bắt đầu bày/treo món chính (Ảnh 1 → Ảnh 2)",
      durationSec: 8,
      shotType: "Static Tripod 9:16 Straight-On",
      cameraMovement: "Static locked tripod (no camera movement)",
      onScreenText: "",
      actionDescription: isFlower
        ? "0–1.0s: 2 tay đặt bình trống đứng vững giữa bàn. 1.0–1.3s: Rút nhanh tay rỗng. 1.3–8.0s: Cắm bộ khung lá & 1–3 cành chủ đạo (~6.4s) rồi rút nhanh tay (~0.3s cuối) khớp Ảnh 2."
        : "0–2.0s: Đặt sản phẩm chính cố định. 2.0–7.7s: Thêm phụ kiện khớp Ảnh 2 rồi rút nhanh tay. 7.7–8.0s: Giữ tĩnh sạch tay.",
      voice:
        params.sceneVoiceovers?.[0] ||
        (isFlower
          ? `Đầu tiên đặt ${shortNoun} lên bàn, cắm khung lá ngoài cùng trước rồi thêm vài cành chính lấy dáng nhé.`
          : `Đầu tiên đặt ${shortNoun} ở giữa, rồi xếp lớp nền xung quanh trước cho gọn nhé.`),
      speakingMode: "silent_broll",
      imagePrompt: slot2?.promptEn || slot1?.promptEn || "Photorealistic 9:16 mid-frame decor",
      veoVideoPrompt: "",
      veoPromptSource: "draft",
      transitionHint: "hard_cut",
    },
    {
      sceneNumber: 2,
      title: isFlower
        ? "Cảnh 2 · Cắm hoàn thiện 100% (Ảnh 2 → Ảnh 3)"
        : "Cảnh 2 · Hoàn thiện 100% (Ảnh 2 → Ảnh 3)",
      durationSec: 8,
      shotType: "Static Tripod 9:16 Straight-On",
      cameraMovement: "Static locked tripod (no camera movement)",
      onScreenText: "",
      actionDescription: isFlower
        ? "0–7.4s: Tiếp nối đều tay cắm nốt hoa chính + hoa phụ/lá đệm khớp Ảnh 3. 7.4–7.7s: Rút nhanh sạch tay (0.3s). 7.7–8.0s: Giữ tĩnh sạch tay khớp Ảnh 3."
        : "0–7.4s: Thêm các phụ kiện còn thiếu khớp Ảnh 3. 7.4–7.7s: Rút nhanh sạch tay. 7.7–8.0s: Giữ tĩnh sạch tay khớp Ảnh 3.",
      voice:
        params.sceneVoiceovers?.[1] ||
        (isFlower
          ? `Tiếp theo cắm đều hoa xung quanh, điểm thêm lá chân là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`
          : `Tiếp theo xếp nốt phần trên, điểm thêm vài chi tiết là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`),
      speakingMode: "silent_broll",
      imagePrompt: slot3?.promptEn || slot2?.promptEn || "Photorealistic 9:16 finished decor",
      veoVideoPrompt: "",
      veoPromptSource: "draft",
      transitionHint: "hard_cut",
    },
  ];
}

async function analyzeDecorProductAndStoryboard(params: {
  productName: string;
  price?: string | null;
  imageUrl?: string | null;
  subNiche: DecorSubNiche;
  roomStyleId: DecorRoomStyleId;
  videoEngine: DecorVideoEngine;
  decorThemeNote?: string | null;
}): Promise<z.infer<typeof DecorVisionInitSchema>> {
  const nicheMeta = DECOR_SUB_NICHES[params.subNiche];
  const roomMeta =
    DECOR_ROOM_STYLES.find((r) => r.id === params.roomStyleId) ??
    DECOR_ROOM_STYLES[0];
  const engine = normalizeDecorVideoEngine(params.videoEngine);
  const isGemini10 = engine === "gemini_10s";
  const isVeo1x8 = engine === "veo_1x8s";
  const isStoryboard4 = engine === "veo_4_storyboard";

  const shortNoun = inferShortProductNounVi(params.productName, params.subNiche);

  const promptText = `Bạn là người thật làm kênh Facebook Reels chia sẻ mẹo cắm hoa, bày mâm ngũ quả và trang trí nhà cửa tại Việt Nam (tuyệt đối KHÔNG nhắc tên KOC thời trang hay Xu).

Phân tích sản phẩm decor:
- Tên: ${params.productName}
- Danh từ gọi gọn tự nhiên: ${shortNoun}
- Giá: ${params.price || "Chưa nêu"}
- Nhóm: ${nicheMeta.titleVi}
- Bối cảnh: ${roomMeta.labelVi}
- Chủ đề hoa / đồ phối: ${params.decorThemeNote || nicheMeta.defaultThemePlaceholderVi}
- Định dạng video: ${
    isVeo1x8
      ? "Veo 3.1 1 cảnh × 8 giây (1 đoạn thoại ngắn 18–22 từ tiếng Việt để đọc chậm rãi, tự nhiên, không bị vội hay cắt ngang)"
      : isGemini10
        ? "Gemini 1 clip 10 giây (1 đoạn thoại 26–32 từ tiếng Việt)"
        : isStoryboard4
          ? "Veo 3.1 Storyboard 4 cảnh (3s · 5s · 6s · 4s = 18s, 4 câu thoại ngắn theo từng bước: 7–10 từ · 10–14 từ · 12–16 từ · 11–14 từ)"
          : "Veo 3.1 2 cảnh × 8 giây (2 câu thoại ngắn gọn, MỖI CÂU 16–20 từ tiếng Việt, tối đa 22 từ)"
  }

PHONG CÁCH HOOK & VOICE BẮT BUỘC (THEO CLIP TRIỆU VIEW FB REELS THỰC TẾ):
1. **Giọng hướng dẫn từng bước mộc mạc, đời thường (xưng "em" / gọi "các chị" hoặc "cả nhà"):**
   - Voiceover PHẢI tường thuật trực tiếp thao tác tay đang làm theo trình tự ("Đầu tiên...", "Tiếp theo...", "Điểm thêm... cho đẹp"), y như các clip triệu view thật:
     - Mẫu bày mâm ngũ quả (3,2M view): "Đầu tiên xếp chuối làm nền, tiếp theo đặt bưởi, thanh long, táo cam, điểm thêm hoa lan với lá xanh cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!"
     - Mẫu cắm hoa: "Đầu tiên đặt bình rồi cắm khung lá xanh ngoài cùng lấy dáng nhé. Tiếp theo cắm đều hoa xung quanh, điểm thêm lá chân là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!"
2. **CẤM TUYỆT ĐỐI VĂN QUẢNG CÁO SƯỢNG TRÂN / VĂN AI:**
   - Cấm các cụm sến/quảng cáo: "Biến góc phòng trống", "điểm nhấn cực sang", "sáng bừng ngay", "chuẩn phong cách", "nâng tầm không gian", "không gian tinh tế", "siêu đỉnh", "link đồ", "giỏ hàng góc trái".
3. **Hook 3s & CTA thật giản dị:**
   - Hook 3s (6–12 chữ): đi thẳng vào mẫu cho người xem tham khảo, VD: "Em lên thêm 1 mẫu bày trên ${shortNoun} cho các chị tham khảo", "Cách cắm ${shortNoun} đơn giản dễ làm tại nhà".
   - Câu kết thúc lời thoại: nhắc nhẹ nhàng tự nhiên ("Mẫu ${shortNoun} em để dưới bình luận nhé!" hoặc "Follow em xem thêm mẫu đẹp, mẫu ${shortNoun} ở dưới bình luận nhé!").

Trả về JSON hợp lệ theo schema:
{
  "summary": "Tóm tắt ngắn 1-2 câu về sản phẩm và cách bày trí gọn đẹp",
  "materialEstimate": "Chất liệu & bề mặt ước lượng từ ảnh/tên (VD: gốm men nâu mộc, thủy tinh gân, đĩa hoa sen vàng...)",
  "colorPalette": ["màu 1", "màu 2"],
  "patternAndDesignLock": ["chi tiết hình dáng/miệng/cổ/họa tiết cần khóa 100%"],
  "englishProductLockPrompt": "Concise 25-45 word English visual lock describing exact silhouette, rim, neck, material finish, colorway, and proportions of the product.",
  "hasSmallVietnameseTextRisk": false,
  "hook3s": "Câu hook đời thường 6-12 chữ kiểu chia sẻ mẫu tham khảo (KHÔNG giật tít sến/quảng cáo)",
  "cta": "Câu nhắc nhẹ nhàng kiểu FB Reels thật (VD: Cả nhà nhớ lưu lại để có thêm ý tưởng nhé! Mẫu ${shortNoun} em để dưới bình luận.)",
  "voiceoverScript": "Toàn bộ lời thoại tường thuật từng bước đời thường, ấm áp (${isVeo1x8 ? "18-22 từ vừa khít 1 clip 8 giây" : isGemini10 ? "26-32 từ vừa khít 10 giây" : isStoryboard4 ? "42-52 từ chia 4 bước gọn" : "34-40 từ chia đều 2 cảnh"})",
  "sceneVoiceovers": ${
    isVeo1x8
      ? `["1 đoạn thoại tường thuật 18-22 từ (Đầu tiên... tiếp theo... điểm thêm... Mẫu ${shortNoun} em để dưới bình luận nhé!)"]`
      : isGemini10
        ? `["1 đoạn thoại tường thuật 26-32 từ (Đầu tiên... tiếp theo... điểm thêm... Mẫu ${shortNoun} em để dưới bình luận nhé!)"]`
        : isStoryboard4
          ? `["Cảnh 1 (7-10 từ: Đầu tiên đặt gọn xốp...)", "Cảnh 2 (10-14 từ: Tiếp theo cắm khung lá xanh...)", "Cảnh 3 (12-16 từ: Rồi cắm đều hoa chính theo tầng...)", "Cảnh 4 (11-14 từ: Điểm thêm lá chân là xong, mẫu ${shortNoun} em để dưới bình luận nhé!)"]`
          : `["Lời thoại cảnh 1 (16-20 từ: Đầu tiên đặt bình / dựng khung trước...)", "Lời thoại cảnh 2 (16-20 từ: Tiếp theo cắm đều phần còn lại là xong, mẫu ${shortNoun} em để dưới bình luận nhé!)"]`
  }
}`;

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: promptText }];

  if (params.imageUrl) {
    try {
      const img = await fetchMediaAsBase64(params.imageUrl);
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
    } catch {
      // Proceed with text-only analysis if image fetch fails
    }
  }

  try {
    const result = await runWithKeyAndModelFallback<
      z.infer<typeof DecorVisionInitSchema>
    >(
      "creative",
      AI_MODELS.lite,
      async (ai, modelId, signal) => {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: [{ role: "user", parts }],
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: getRecommendedMaxOutputTokens("lite"),
            thinkingConfig: buildGenAiThinkingConfig(modelId, "lite"),
            abortSignal: signal,
          },
        });
        return parseJsonObject(response.text || "", DecorVisionInitSchema);
      },
      {
        label: "Decor-InitAnalyzer",
        agentId: "product_analyst",
        perModelTimeoutMs: 14_000,
        totalBudgetMs: 36_000,
        modalities: params.imageUrl ? ["text", "image"] : ["text"],
        cloudflareFallback: async (cfModelId, signal) => {
          const cfRes = await runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: DecorVisionInitSchema,
            prompt: promptText,
            maxOutputTokens: getRecommendedMaxOutputTokens("lite"),
            signal,
            label: "Decor-InitAnalyzer",
          });
          return cfRes.object;
        },
      }
    );
    return result;
  } catch {
    // Graceful deterministic fallback so campaign creation NEVER blocks
    return {
      summary: `${params.productName} phù hợp decor ${roomMeta.labelVi}, tạo điểm nhấn gọn đẹp và dễ lên xu hướng Facebook Reels.`,
      materialEstimate: "Chất liệu tự nhiên theo ảnh sản phẩm gốc",
      colorPalette: ["Tự nhiên"],
      patternAndDesignLock: [`Giữ nguyên 100% dáng và màu sắc của ${params.productName}`],
      englishProductLockPrompt: `Exact ${params.productName} from reference photo preserving true silhouette, material texture, finish, and natural proportions`,
      hasSmallVietnameseTextRisk: false,
      hook3s:
        params.subNiche === "tet_tower_diy"
          ? `Em lên thêm 1 mẫu tháp bánh kẹo Tết dễ làm tại nhà cho các chị tham khảo`
          : params.subNiche === "tet_table_tray"
            ? `Em lên thêm 1 mẫu bày trên ${shortNoun} cho các chị tham khảo`
            : `Cách cắm ${shortNoun} đơn giản dễ làm tại nhà cho các chị`,
      cta: `Cả nhà nhớ lưu lại để có thêm ý tưởng nhé! Mẫu ${shortNoun} em để dưới bình luận.`,
      voiceoverScript: isVeo1x8
        ? params.subNiche === "tet_tower_diy"
          ? `Đầu tiên bọc lưới tuyết quanh chân tháp, tiếp theo gắn quạt và hoa nhung lên cho nổi bật, điểm thêm phụ kiện là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`
          : params.subNiche === "tet_table_tray"
            ? `Đầu tiên xếp lớp nền, tiếp theo đặt quả lên theo tầng, điểm thêm hoa lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
            : `Đầu tiên cắm khung ngoài trước, tiếp theo xếp đều hoa xung quanh, điểm thêm lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
        : isGemini10
          ? params.subNiche === "tet_tower_diy"
            ? `Đầu tiên bọc lưới tuyết quanh chân tháp, tiếp theo gắn quạt và hoa nhung lên cho nổi bật, điểm thêm phụ kiện là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`
            : params.subNiche === "tet_table_tray"
              ? `Đầu tiên xếp lớp nền lên ${shortNoun}, tiếp theo đặt quả theo tầng, điểm thêm hoa lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
              : `Đầu tiên cắm khung ngoài trước, tiếp theo xếp đều hoa xung quanh, điểm thêm lá xanh cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
          : isStoryboard4
            ? `Đầu tiên mình đặt gọn xốp vào miệng ${shortNoun} nhé. Tiếp theo cắm khung lá xanh ngoài cùng để chốt dáng. Rồi cắm đều các cành hoa chính theo tầng từ trên xuống. Điểm thêm lá chân là xong, mẫu ${shortNoun} em để dưới bình luận nhé!`
            : `Đầu tiên đặt ${shortNoun} lên bàn, cắm khung lá ngoài cùng trước rồi thêm vài cành chính lấy dáng nhé. Tiếp theo cắm đều hoa xung quanh, điểm thêm lá chân là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`,
      sceneVoiceovers: isVeo1x8
        ? [
            params.subNiche === "tet_table_tray"
              ? `Đầu tiên xếp lớp nền, tiếp theo đặt quả lên theo tầng, điểm thêm hoa lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
              : `Đầu tiên cắm khung ngoài trước, tiếp theo xếp đều hoa xung quanh, điểm thêm lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`,
          ]
        : isGemini10
          ? [
              params.subNiche === "tet_table_tray"
                ? `Đầu tiên xếp lớp nền lên ${shortNoun}, tiếp theo đặt quả theo tầng, điểm thêm hoa lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
                : `Đầu tiên cắm khung ngoài trước, tiếp theo xếp đều hoa xung quanh, điểm thêm lá xanh cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`,
            ]
          : isStoryboard4
            ? [
                `Đầu tiên mình đặt gọn xốp vào miệng ${shortNoun} nhé.`,
                "Tiếp theo cắm khung lá xanh ngoài cùng để chốt dáng nhé.",
                "Rồi cắm đều các cành hoa chính theo tầng từ trên xuống.",
                `Điểm thêm lá chân là xong, mẫu ${shortNoun} em để dưới bình luận nhé!`,
              ]
            : [
                `Đầu tiên đặt ${shortNoun} lên bàn, cắm khung lá ngoài cùng trước rồi thêm vài cành chính lấy dáng nhé.`,
                `Tiếp theo cắm đều hoa xung quanh, điểm thêm lá chân là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`,
              ],
    };
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      price?: string | null;
      sourceUrl?: string | null;
      platform?: MarketplacePlatform;
      imageUrls?: string[];
      stylingItems?: StylingAccessoryItem[];
      subNiche?: DecorSubNiche;
      flowerStyleMode?: DecorFlowerStyleMode;
      flowerRefImageUrl?: string | null;
      roomStyleId?: DecorRoomStyleId;
      customRoomImageUrl?: string | null;
      actorMode?: DecorActorMode;
      videoEngine?: DecorVideoEngine;
      decorThemeNote?: string | null;
      isDraft?: boolean;
    };

    const isDraft = body.isDraft === true;
    const subNiche: DecorSubNiche =
      body.subNiche && body.subNiche in DECOR_SUB_NICHES
        ? body.subNiche
        : "flower_vase";
    const nicheMeta = DECOR_SUB_NICHES[subNiche];
    const imageUrls = Array.isArray(body.imageUrls)
      ? body.imageUrls.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
      : [];
    const hasAnyDraftContent = Boolean(
      (body.name || "").trim() ||
        (body.sourceUrl || "").trim() ||
        imageUrls.length > 0 ||
        (body.flowerRefImageUrl || "").trim() ||
        (body.decorThemeNote || "").trim()
    );

    let name = (body.name || "").trim();
    if (!name) {
      if (isDraft && hasAnyDraftContent) {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const stamp = `${pad(now.getDate())}/${pad(now.getMonth() + 1)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
        const shortLabel =
          subNiche === "tet_tower_diy"
            ? "Tháp Bánh Kẹo Tết"
            : subNiche === "tet_table_tray"
              ? "Mâm Tết / Khay"
              : subNiche === "flower_vase"
                ? "Cắm hoa"
                : "Decor";
        name = `Nháp ${shortLabel} (${stamp})`;
      } else {
        return NextResponse.json(
          {
            error: isDraft
              ? "Vui lòng nhập ít nhất tên, link FB/Shopee, ghi chú hoặc tải 1 ảnh trước khi lưu nháp."
              : "Vui lòng nhập tên sản phẩm chính (VD: Bình gốm nâu mộc).",
          },
          { status: 400 }
        );
      }
    }

    const flowerStyleMode: DecorFlowerStyleMode =
      body.flowerStyleMode || "auto_from_vase";
    const roomStyleId: DecorRoomStyleId =
      body.roomStyleId ||
      (flowerStyleMode === "tet_altar_pair"
        ? "tet_altar_vn"
        : nicheMeta.defaultRoomStyleId);
    const actorMode: DecorActorMode =
      body.actorMode || nicheMeta.defaultActorMode;
    const videoEngine = normalizeDecorVideoEngine(
      body.videoEngine ||
        (subNiche === "tet_tower_diy"
          ? "gemini_10s"
          : subNiche === "tet_table_tray"
            ? "veo_1x8s"
            : "veo_2x8s")
    );
    const stylingItems = Array.isArray(body.stylingItems) ? body.stylingItems : [];

    const shortNoun = inferShortProductNounVi(name, subNiche);
    const roomMetaForInit =
      DECOR_ROOM_STYLES.find((r) => r.id === roomStyleId) ?? DECOR_ROOM_STYLES[0];

    const aiInit = isDraft
      ? {
          summary: `Bản nháp ${nicheMeta.titleVi} — lưu nhanh (0 token AI), bổ sung ảnh & tên sản phẩm sau tại Bước 1.`,
          materialEstimate: "Chưa phân tích (bản nháp)",
          colorPalette: ["Tự nhiên"],
          patternAndDesignLock: [`Giữ nguyên 100% dáng & màu sắc của ${name}`],
          englishProductLockPrompt: `Exact ${name} from reference photo preserving true silhouette, material texture, finish, and natural proportions`,
          hasSmallVietnameseTextRisk: false,
          hook3s:
            subNiche === "tet_tower_diy"
              ? `Em lên thêm 1 mẫu tháp bánh kẹo Tết dễ làm tại nhà cho các chị tham khảo`
              : subNiche === "tet_table_tray"
                ? `Em lên thêm 1 mẫu bày trên ${shortNoun} cho các chị tham khảo`
                : `Cách cắm ${shortNoun} đơn giản dễ làm tại nhà cho các chị`,
          cta: `Cả nhà nhớ lưu lại để có thêm ý tưởng nhé! Mẫu ${shortNoun} em để dưới bình luận.`,
          voiceoverScript:
            subNiche === "tet_tower_diy"
              ? `Đầu tiên bọc lưới tuyết quanh chân tháp, tiếp theo gắn quạt và hoa nhung lên cho nổi bật, điểm thêm phụ kiện là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`
              : subNiche === "tet_table_tray"
                ? `Đầu tiên xếp lớp nền, tiếp theo đặt quả lên theo tầng, điểm thêm hoa lá cho đẹp. Mẫu ${shortNoun} em để dưới bình luận nhé!`
                : `Đầu tiên đặt ${shortNoun} lên bàn, cắm khung lá ngoài cùng trước rồi thêm vài cành chính lấy dáng nhé. Tiếp theo cắm đều hoa xung quanh, điểm thêm lá chân là xong. Mẫu ${shortNoun} em để dưới bình luận nhé!`,
          sceneVoiceovers: [],
        }
      : await analyzeDecorProductAndStoryboard({
          productName: name,
          price: body.price,
          imageUrl: imageUrls[0] || null,
          subNiche,
          roomStyleId,
          videoEngine,
          decorThemeNote: body.decorThemeNote,
        });
    void roomMetaForInit;

    const keyframeSlots = buildDecorKeyframeSlots({
      subNiche,
      flowerStyleMode,
      roomStyleId,
      videoEngine,
      productName: name,
      englishProductLock: aiInit.englishProductLockPrompt,
      decorThemeNote: body.decorThemeNote,
      hasRefPhoto: Boolean(body.flowerRefImageUrl?.trim()),
    });

    const decorConfig: DecorCampaignConfig = {
      isDecor: true,
      subNiche,
      flowerStyleMode,
      flowerRefImageUrl: body.flowerRefImageUrl?.trim() || null,
      roomStyleId,
      customRoomImageUrl: body.customRoomImageUrl?.trim() || null,
      actorMode,
      videoEngine,
      decorThemeNote: body.decorThemeNote?.trim() || null,
      keyframeSlots,
      decorQaReport: null,
    };

    const analysis: ProductAnalysis = {
      summary: aiInit.summary,
      garmentType: nicheMeta.titleVi,
      colorPalette: aiInit.colorPalette.length > 0 ? aiInit.colorPalette : ["Tự nhiên"],
      materialEstimate: aiInit.materialEstimate,
      silhouetteAndFit: aiInit.hasSmallVietnameseTextRisk
        ? "Lưu ý: Sản phẩm có chữ tiếng Việt nhỏ — ưu tiên góc quay ổn định để tránh méo chữ trên video AI."
        : "Tỷ lệ sản phẩm hài hòa, phù hợp quay tripod cố định 9:16.",
      patternAndDesignLock:
        aiInit.patternAndDesignLock.length > 0
          ? aiInit.patternAndDesignLock
          : [`Giữ nguyên 100% dáng & màu sắc của ${name}`],
      priceSegment: body.price || "Phổ thông / Quà tặng Tết",
      targetAudience: "Phụ nữ 25–45+, gia đình yêu thích cắm hoa và trang trí nhà cửa trên Facebook Reels",
      usp: [aiInit.summary],
      painPointsSolved: ["Trang trí góc nhà nhanh gọn, đẹp sang như studio"],
      recommendedAesthetics: [
        DECOR_ROOM_STYLES.find((r) => r.id === roomStyleId)?.labelVi || "Tối giản",
      ],
      reviewAngles: ["Before → After", "Hướng dẫn DIY cắm từng cành"],
      englishProductLockPrompt: aiInit.englishProductLockPrompt,
      decorConfig,
    };

    const db = getDb();
    const [createdProduct] = await db
      .insert(products)
      .values({
        name,
        category: "home_decor",
        price: body.price?.trim() || null,
        sourceUrl: body.sourceUrl?.trim() || null,
        platform: body.platform || "shopee",
        imageUrls,
        stylingItems,
        analysis,
        specApproved: !isDraft,
      })
      .returning();

    const scenes = buildDecorScenesFromSlots({
      videoEngine,
      subNiche,
      productName: name,
      slots: keyframeSlots,
      sceneVoiceovers: aiInit.sceneVoiceovers,
      fallbackVoiceover: aiInit.voiceoverScript,
    });

    const roomMeta =
      DECOR_ROOM_STYLES.find((r) => r.id === roomStyleId) ?? DECOR_ROOM_STYLES[0];

    const [createdBrief] = await db
      .insert(videoBriefs)
      .values({
        productId: createdProduct.id,
        format: "product_showcase",
        scenario: "koc_home",
        sceneCount: scenes.length,
        backgroundImageUrl: decorConfig.customRoomImageUrl || null,
        backgroundLabel: roomMeta.labelVi,
        aestheticStyle: roomMeta.labelVi,
        targetAudience: analysis.targetAudience,
        conceptSummary: `${nicheMeta.titleVi} · ${DECOR_VIDEO_ENGINES[videoEngine].shortLabelVi}`,
        hook3s: aiInit.hook3s,
        cta: aiInit.cta,
        voiceoverScript: aiInit.voiceoverScript,
        deliveryMode: "voiceover_broll",
        asmrPreset: "none",
        status: "draft",
        totalDurationSec: scenes.reduce((sum, s) => sum + (s.durationSec || 8), 0),
        scenes,
      })
      .returning();

    const mappedSceneAssets = mapDecorSlotsToSceneAssets({
      videoEngine,
      slots: keyframeSlots,
    });

    const [createdAsset] = await db
      .insert(videoAssets)
      .values({
        briefId: createdBrief.id,
        masterTryOnImageUrl:
          keyframeSlots.find((s) => s.role === "after")?.imageUrl ||
          imageUrls[0] ||
          null,
        sceneAssets: mappedSceneAssets,
        imagesApproved: false,
      })
      .returning();

    return NextResponse.json(
      {
        product: createdProduct,
        brief: createdBrief,
        asset: createdAsset,
      },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tạo chiến dịch Decor thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      productId?: number;
      briefId?: number;
      name?: string;
      price?: string | null;
      sourceUrl?: string | null;
      imageUrls?: string[];
      stylingItems?: StylingAccessoryItem[];
      englishProductLockPrompt?: string;
      decorConfig?: Partial<DecorCampaignConfig>;
      /** Optional direct slot image update: { slotNumber: 1|2|3|4|5, imageUrl: string | null } */
      slotImageUpdate?: { slotNumber: 1 | 2 | 3 | 4 | 5; imageUrl: string | null };
      /** Optional direct scene rendered MP4 video upload update */
      sceneVideoUpdate?: { sceneNumber: number; videoUrl: string | null };
      /** Optional per-scene clip duration update (3s–15s) */
      sceneDurationUpdate?: { sceneNumber: number; durationSec: number };
      /** When true, regenerates keyframe slot prompts from latest config (keeping uploaded images) */
      rebuildSlotPrompts?: boolean;
      /** When true, re-runs AI to rewrite hook3s, CTA, and voiceoverScript with the latest natural tutorial style */
      regenerateCopy?: boolean;
      /** Optional updates to brief text fields */
      hook3s?: string;
      cta?: string;
      voiceoverScript?: string;
      /** Explicitly approve Step 1 Spec (e.g. clicking "Lưu & Sang Bước 2") */
      approveSpec?: boolean;
    };

    const productId = Number(body.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "Thiếu productId hợp lệ." }, { status: 400 });
    }

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product || !isDecorCampaign(product)) {
      return NextResponse.json(
        { error: "Không tìm thấy chiến dịch Decor." },
        { status: 404 }
      );
    }

    const existingAnalysis = product.analysis!;
    const currentCfg = resolveDecorConfig(existingAnalysis);

    const nextCfg: DecorCampaignConfig = {
      ...currentCfg,
      ...(body.decorConfig ?? {}),
      videoEngine: normalizeDecorVideoEngine(
        body.decorConfig?.videoEngine ?? currentCfg.videoEngine
      ),
      isDecor: true,
    };

    const nextName = body.name?.trim() || product.name;
    const nextEnglishLock =
      body.englishProductLockPrompt !== undefined
        ? body.englishProductLockPrompt
        : existingAnalysis.englishProductLockPrompt;

    // Start from existing slots (or updated slots passed in)
    let nextSlots: DecorKeyframeSlot[] =
      body.decorConfig?.keyframeSlots && body.decorConfig.keyframeSlots.length > 0
        ? body.decorConfig.keyframeSlots
        : currentCfg.keyframeSlots ?? [];

    // Apply single slot image update cleanly
    if (body.slotImageUpdate) {
      const { slotNumber, imageUrl } = body.slotImageUpdate;
      const found = nextSlots.some((s) => s.slotNumber === slotNumber);
      if (found) {
        nextSlots = nextSlots.map((s) =>
          s.slotNumber === slotNumber ? { ...s, imageUrl } : s
        );
      }
      // Invalidate previous QA report when any slot image changes
      nextCfg.decorQaReport = null;
    }

    const normalizedNextEngine = normalizeDecorVideoEngine(nextCfg.videoEngine);
    const engineChanged =
      normalizeDecorVideoEngine(currentCfg.videoEngine) !== normalizedNextEngine;
    const configChanged =
      engineChanged ||
      currentCfg.subNiche !== nextCfg.subNiche ||
      currentCfg.flowerStyleMode !== nextCfg.flowerStyleMode ||
      currentCfg.flowerRefImageUrl !== nextCfg.flowerRefImageUrl ||
      currentCfg.roomStyleId !== nextCfg.roomStyleId ||
      currentCfg.decorThemeNote !== nextCfg.decorThemeNote ||
      body.rebuildSlotPrompts === true ||
      nextSlots.length !== DECOR_VIDEO_ENGINES[normalizedNextEngine].slotCount;

    if (configChanged) {
      nextSlots = buildDecorKeyframeSlots({
        subNiche: nextCfg.subNiche,
        flowerStyleMode: nextCfg.flowerStyleMode,
        roomStyleId: nextCfg.roomStyleId,
        videoEngine: nextCfg.videoEngine,
        productName: nextName,
        englishProductLock: nextEnglishLock,
        decorThemeNote: nextCfg.decorThemeNote,
        hasRefPhoto: Boolean(nextCfg.flowerRefImageUrl),
        existingSlots: nextSlots,
      });
    }

    nextCfg.keyframeSlots = nextSlots;

    const nextAnalysis: ProductAnalysis = {
      ...existingAnalysis,
      englishProductLockPrompt: nextEnglishLock,
      decorConfig: nextCfg,
    };

    const [updatedProduct] = await db
      .update(products)
      .set({
        name: nextName,
        price: body.price !== undefined ? body.price : product.price,
        sourceUrl: body.sourceUrl !== undefined ? body.sourceUrl : product.sourceUrl,
        imageUrls: body.imageUrls !== undefined ? body.imageUrls : product.imageUrls,
        stylingItems:
          body.stylingItems !== undefined ? body.stylingItems : product.stylingItems,
        analysis: nextAnalysis,
        specApproved:
          product.specApproved ||
          body.approveSpec === true ||
          Boolean(body.briefId) ||
          !nextName.startsWith("Nháp "),
      })
      .where(eq(products.id, productId))
      .returning();

    // Sync latest brief + videoAssets
    const briefRows = body.briefId
      ? await db
          .select()
          .from(videoBriefs)
          .where(eq(videoBriefs.id, body.briefId))
          .limit(1)
      : await db
          .select()
          .from(videoBriefs)
          .where(eq(videoBriefs.productId, productId))
          .orderBy(desc(videoBriefs.createdAt))
          .limit(1);

    let updatedBrief = briefRows[0] ?? null;
    let updatedAsset = null;

    if (updatedBrief) {
      const targetSceneCount = DECOR_VIDEO_ENGINES[normalizedNextEngine].sceneCount;
      const needRebuildScenes =
        engineChanged ||
        currentCfg.subNiche !== nextCfg.subNiche ||
        (updatedBrief.scenes?.length ?? 0) !== targetSceneCount;

      const regenerated = body.regenerateCopy
        ? await analyzeDecorProductAndStoryboard({
            productName: nextName,
            price: updatedProduct.price,
            imageUrl: updatedProduct.imageUrls?.[0] || null,
            subNiche: nextCfg.subNiche,
            roomStyleId: nextCfg.roomStyleId,
            videoEngine: normalizedNextEngine,
            decorThemeNote: nextCfg.decorThemeNote,
          })
        : null;

      const effectiveHook3s = regenerated
        ? regenerated.hook3s
        : body.hook3s !== undefined
          ? body.hook3s
          : updatedBrief.hook3s;
      const effectiveCta = regenerated
        ? regenerated.cta
        : body.cta !== undefined
          ? body.cta
          : updatedBrief.cta;
      const effectiveScript = regenerated
        ? regenerated.voiceoverScript
        : body.voiceoverScript !== undefined
          ? body.voiceoverScript
          : updatedBrief.voiceoverScript ?? "";

      let nextScenes = needRebuildScenes
        ? buildDecorScenesFromSlots({
            videoEngine: normalizedNextEngine,
            subNiche: nextCfg.subNiche,
            productName: nextName,
            slots: nextSlots,
            sceneVoiceovers:
              regenerated?.sceneVoiceovers && regenerated.sceneVoiceovers.length > 0
                ? regenerated.sceneVoiceovers
                : targetSceneCount > 1 && effectiveScript.trim()
                  ? Array.from({ length: targetSceneCount }, (_, i) =>
                      splitDecorVoiceoverForScenes(
                        effectiveScript,
                        i + 1,
                        targetSceneCount
                      )
                    )
                  : undefined,
            fallbackVoiceover: effectiveScript || undefined,
          })
        : (updatedBrief.scenes ?? []).map((sc, idx) => {
            const refSlot =
              normalizedNextEngine === "gemini_10s" ||
              normalizedNextEngine === "veo_1x8s"
                ? nextSlots.find((s) => s.slotNumber === 2)
                : nextSlots.find((s) => s.slotNumber === idx + 2);
            const nextVoice = regenerated
              ? regenerated.sceneVoiceovers?.[idx] ||
                (targetSceneCount > 1
                  ? splitDecorVoiceoverForScenes(
                      effectiveScript,
                      sc.sceneNumber,
                      targetSceneCount
                    )
                  : effectiveScript.trim())
              : body.voiceoverScript !== undefined
                ? targetSceneCount > 1
                  ? splitDecorVoiceoverForScenes(
                      effectiveScript,
                      sc.sceneNumber,
                      targetSceneCount
                    )
                  : effectiveScript.trim()
                : sc.voice;
            return {
              ...sc,
              voice: nextVoice,
              imagePrompt: refSlot?.promptEn || sc.imagePrompt,
            };
          });

      if (body.sceneDurationUpdate) {
        const clampedDur = Math.max(
          3,
          Math.min(15, Math.round(body.sceneDurationUpdate.durationSec))
        );
        nextScenes = nextScenes.map((sc) =>
          sc.sceneNumber === body.sceneDurationUpdate!.sceneNumber
            ? { ...sc, durationSec: clampedDur }
            : sc
        );
      }

      const roomMeta =
        DECOR_ROOM_STYLES.find((r) => r.id === nextCfg.roomStyleId) ??
        DECOR_ROOM_STYLES[0];

      [updatedBrief] = await db
        .update(videoBriefs)
        .set({
          sceneCount: nextScenes.length,
          totalDurationSec: nextScenes.reduce(
            (sum, s) => sum + (s.durationSec || 8),
            0
          ),
          backgroundLabel: roomMeta.labelVi,
          backgroundImageUrl: nextCfg.customRoomImageUrl || null,
          aestheticStyle: roomMeta.labelVi,
          conceptSummary: `${DECOR_SUB_NICHES[nextCfg.subNiche].titleVi} · ${DECOR_VIDEO_ENGINES[normalizedNextEngine].shortLabelVi}`,
          hook3s: effectiveHook3s,
          cta: effectiveCta,
          voiceoverScript: effectiveScript,
          scenes: nextScenes,
        })
        .where(eq(videoBriefs.id, updatedBrief.id))
        .returning();

      const [existingAsset] = await db
        .select()
        .from(videoAssets)
        .where(eq(videoAssets.briefId, updatedBrief.id))
        .limit(1);

      let mappedSceneAssets = mapDecorSlotsToSceneAssets({
        videoEngine: nextCfg.videoEngine,
        slots: nextSlots,
        existingSceneAssets: existingAsset?.sceneAssets ?? [],
      });

      if (body.sceneVideoUpdate) {
        const { sceneNumber, videoUrl } = body.sceneVideoUpdate;
        mappedSceneAssets = mappedSceneAssets.map((sa) =>
          sa.sceneNumber === sceneNumber
            ? {
                ...sa,
                videoUrl,
                status: videoUrl ? ("done" as const) : ("image_ready" as const),
              }
            : sa
        );
      }

      const afterSlotUrl =
        nextSlots.find((s) => s.role === "after")?.imageUrl ||
        updatedProduct.imageUrls?.[0] ||
        null;

      if (existingAsset) {
        [updatedAsset] = await db
          .update(videoAssets)
          .set({
            masterTryOnImageUrl: afterSlotUrl,
            sceneAssets: mappedSceneAssets,
            updatedAt: new Date(),
          })
          .where(eq(videoAssets.id, existingAsset.id))
          .returning();
      } else {
        [updatedAsset] = await db
          .insert(videoAssets)
          .values({
            briefId: updatedBrief.id,
            masterTryOnImageUrl: afterSlotUrl,
            sceneAssets: mappedSceneAssets,
            imagesApproved: false,
          })
          .returning();
      }
    }

    return NextResponse.json({
      product: updatedProduct,
      brief: updatedBrief,
      asset: updatedAsset,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Cập nhật chiến dịch Decor thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

