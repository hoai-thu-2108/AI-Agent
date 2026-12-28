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
  resolveDecorConfig,
} from "@/lib/decor-blueprints";
import {
  buildDecorKeyframeSlots,
  splitDecorVoiceoverForTwoScenes,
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
  if (lower.includes("khay mứt")) return "khay mứt";
  if (lower.includes("ấm trà") || lower.includes("ấm chén")) return "bộ ấm trà";
  if (lower.includes("tháp")) return "set tháp Tết";
  if (lower.includes("đèn")) return "đèn decor";
  if (lower.includes("tranh")) return "tranh treo tường";
  if (lower.includes("thảm")) return "thảm trải sàn";
  if (lower.includes("kệ")) return "kệ gỗ";
  if (lower.includes("ly") || lower.includes("tách")) return "bộ ly tách";
  if (subNiche === "flower_vase") return "bình hoa";
  if (subNiche === "tet_table_tray") return "khay mứt";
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
  if (params.videoEngine === "grok_15s") {
    const slot1 = params.slots.find((s) => s.slotNumber === 1);
    const slot2 = params.slots.find((s) => s.slotNumber === 2);
    return [
      {
        sceneNumber: 1,
        title: isFlower
          ? "Cắm hoa từng cành (Bình trống → Thành phẩm)"
          : "Biến hóa không gian Before → After (15s)",
        durationSec: 15,
        shotType: "Static Tripod 9:16 Straight-On",
      cameraMovement: "Static locked tripod (zero zoom/pan/shake)",
      onScreenText: "",
        actionDescription: isFlower
          ? "Đôi tay nữ VN cắm từng cành hoa tuần tự từ bình trống (Ảnh 1) thành thành phẩm hoàn chỉnh (Ảnh 2), 2 giây cuối rút tay khỏi khung hình."
          : "Sắp đặt từng món decor từ không gian trống (Ảnh 1) đến thành phẩm hoàn chỉnh (Ảnh 2), 2 giây cuối rút khỏi khung hình.",
        voice:
          params.sceneVoiceovers?.[0] ||
          params.fallbackVoiceover ||
          "Chỉ cần một chiếc bình xinh và vài phút cắm khéo là góc phòng khách đã bừng sáng đón Tết ngay. Lưu lại để thử dịp Tết này nhé!",
        speakingMode: "silent_broll",
        imagePrompt: slot2?.promptEn || slot1?.promptEn || "Photorealistic 9:16 decor setup",
        veoVideoPrompt: "",
        veoPromptSource: "draft",
        transitionHint: "one_take",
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
        ? "Cảnh 1 · Đặt bình (1.8s) + Cắm 50% khung hoa (Ảnh 1 → Ảnh 2)"
        : "Cảnh 1 · Bắt đầu bày/treo món chính (Ảnh 1 → Ảnh 2)",
      durationSec: 8,
      shotType: "Static Tripod 9:16 Straight-On",
      cameraMovement: "Static locked tripod (zero zoom/pan/shake)",
      onScreenText: "",
      actionDescription: isFlower
        ? "0–1.8s: Đôi tay đặt nhanh chiếc bình trống lên bàn (Ảnh 1). 1.8–8s: Cắm liên tục 50% cành khung chính định hình dáng hoa (Ảnh 2)."
        : "Bắt đầu từ không gian trống (Ảnh 1), đặt/treo sản phẩm chính cố định (Ảnh 2).",
      voice:
        params.sceneVoiceovers?.[0] ||
        "Góc nhà đang trống trơn mà chỉ cần đặt chiếc bình này lên, cắm vài cành khung chính là nhìn khác hẳn luôn.",
      speakingMode: "silent_broll",
      imagePrompt: slot2?.promptEn || slot1?.promptEn || "Photorealistic 9:16 mid-frame decor",
      veoVideoPrompt: "",
      veoPromptSource: "draft",
      transitionHint: "hard_cut",
    },
    {
      sceneNumber: 2,
      title: isFlower
        ? "Cảnh 2 · Cắm hoàn thiện 100% + Zoom nghệ thuật (Ảnh 2 → Ảnh 3)"
        : "Cảnh 2 · Hoàn thiện 100% + Zoom nghệ thuật (Ảnh 2 → Ảnh 3)",
      durationSec: 8,
      shotType: "Static Tripod -> Silky Editorial Push-In (6.5-8s)",
      cameraMovement: "Locked tripod 0-6.5s, silky slow push-in + subtle 5-8deg orbital reveal 6.5-8s",
      onScreenText: "",
      actionDescription: isFlower
        ? "0–5.8s: Cắm nốt hoa phụ & lá chân che kín miệng bình (Ảnh 3). 5.8–6.5s: Rút tay gọn. 6.5–8s: Camera zoom tiến chậm + lia nghiêng nhẹ nghệ thuật."
        : "0–5.8s: Thêm các phụ kiện hoàn thiện (Ảnh 3). 5.8–6.5s: Rút khỏi khung. 6.5–8s: Camera zoom tiến chậm + lia nghiêng nhẹ nghệ thuật.",
      voice:
        params.sceneVoiceovers?.[1] ||
        `Cắm lần lượt từng cành cao thấp xen kẽ, che kín miệng bình là xong ngay một góc cực sang. Link ${shortNoun} mình để dưới bình luận nhé!`,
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
  const isGrok = params.videoEngine === "grok_15s";

  const shortNoun = inferShortProductNounVi(params.productName, params.subNiche);

  const promptText = `Bạn là Chuyên gia Nội thất, Cắm hoa & Sáng tạo nội dung Facebook Reels Faceless tại Việt Nam (tuyệt đối KHÔNG nhắc tên KOC thời trang hay Xu).

Phân tích sản phẩm decor:
- Tên: ${params.productName}
- Danh từ gọi gọn tự nhiên: ${shortNoun}
- Giá: ${params.price || "Chưa nêu"}
- Nhóm: ${nicheMeta.titleVi}
- Bối cảnh: ${roomMeta.labelVi}
- Chủ đề hoa / đồ phối: ${params.decorThemeNote || nicheMeta.defaultThemePlaceholderVi}
- Định dạng video: ${isGrok ? "Grok 1 clip 15 giây (lời thoại ~60-65 từ tiếng Việt)" : "Veo 3.1 2 cảnh × 8 giây (2 câu thoại ngắn gọn, MỖI CÂU 16-20 từ tiếng Việt, tối đa 22 từ để đọc ấm áp không bị vội hay cắt ngang)"}

QUY TẮC BẮT BUỘC CHO LỜI THOẠI & CTA:
- Mỗi câu thoại Veo 8s PHẢI gọn trong 16–20 từ (tối đa 22 từ), tự nhiên nhẹ nhàng kiểu review decor, kết thúc trọn câu trước giây 7.2.
- Câu kết thúc lời thoại & CTA BẮT BUỘC gọi đúng tên sản phẩm cụ thể ("link ${shortNoun} mình để dưới bình luận nhé!"), TUYỆT ĐỐI KHÔNG dùng chữ chung chung "link đồ" và KHÔNG nói "giỏ hàng góc trái" (vì đăng Facebook Reels gắn link ở bình luận đầu tiên).

Trả về JSON hợp lệ theo schema:
{
  "summary": "Tóm tắt ngắn 1-2 câu về sản phẩm và sức hút khi bày trí",
  "materialEstimate": "Chất liệu & bề mặt ước lượng từ ảnh/tên (VD: gốm men nâu mộc, thủy tinh gân, gỗ óc chó...)",
  "colorPalette": ["màu 1", "màu 2"],
  "patternAndDesignLock": ["chi tiết hình dáng/miệng/cổ/họa tiết cần khóa 100%"],
  "englishProductLockPrompt": "Concise 25-45 word English visual lock describing exact silhouette, rim, neck, material finish, colorway, and proportions of the product.",
  "hasSmallVietnameseTextRisk": false,
  "hook3s": "Câu hook ngắn 8-14 chữ đánh vào thẩm mỹ hoặc chi phí để giữ người xem FB Reels",
  "cta": "Câu kêu gọi Lưu (Save) & xem link ${shortNoun} ở bình luận đầu tiên",
  "voiceoverScript": "Toàn bộ lời thoại tiếng Việt tự nhiên, ấm áp (${isGrok ? "60-65 từ vừa khít 15 giây" : "34-40 từ chia đều 2 cảnh"})",
  "sceneVoiceovers": ${isGrok ? '["Toàn bộ lời thoại 60-65 từ cho clip 15s"]' : '["Lời thoại cảnh 1 (16-20 từ, tối đa 22 từ)", "Lời thoại cảnh 2 (16-20 từ, tối đa 22 từ, kết bằng link ' + shortNoun + ' mình để dưới bình luận nhé!)"]'}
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
      hook3s: `Biến góc phòng trống thành điểm nhấn cực sang chỉ với ${params.productName}`,
      cta: `Lưu lại để áp dụng dịp Tết này, link ${shortNoun} mình để ở bình luận đầu tiên nhé!`,
      voiceoverScript: isGrok
        ? `Góc phòng khách đang trống mà chỉ cần đặt chiếc ${params.productName} này lên rồi cắm lần lượt từng cành hoa cao thấp xen kẽ là không gian bừng sáng ngay lập tức. Mọi người nhớ xếp lá chân hoa sát vành để che kín miệng bình nhìn cực tự nhiên và sang như khách sạn luôn. Lưu lại ngay để thử dịp Tết này, link ${shortNoun} mình để ở bình luận đầu tiên nhé!`
        : `Góc bàn đang trống mà đặt ${shortNoun} này lên cắm vài cành là sáng bừng ngay. Cắm thêm vài cành cho tròn dáng là xong, link ${shortNoun} mình để dưới bình luận nhé!`,
      sceneVoiceovers: isGrok
        ? [
            `Góc phòng khách đang trống mà chỉ cần đặt chiếc ${params.productName} này lên rồi cắm lần lượt từng cành hoa cao thấp xen kẽ là không gian bừng sáng ngay lập tức. Mọi người nhớ xếp lá chân hoa sát vành để che kín miệng bình nhìn cực tự nhiên và sang như khách sạn luôn. Lưu lại ngay để thử dịp Tết này, link ${shortNoun} mình để ở bình luận đầu tiên nhé!`,
          ]
        : [
            `Góc bàn đang trống mà đặt ${shortNoun} này lên cắm vài cành là sáng bừng ngay.`,
            `Cắm thêm vài cành cho tròn dáng là xong, link ${shortNoun} mình để dưới bình luận nhé!`,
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
    };

    const name = (body.name || "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên sản phẩm chính (VD: Bình gốm nâu mộc)." },
        { status: 400 }
      );
    }

    const subNiche: DecorSubNiche =
      body.subNiche && body.subNiche in DECOR_SUB_NICHES
        ? body.subNiche
        : "flower_vase";
    const nicheMeta = DECOR_SUB_NICHES[subNiche];
    const flowerStyleMode: DecorFlowerStyleMode =
      body.flowerStyleMode || "auto_from_vase";
    const roomStyleId: DecorRoomStyleId =
      body.roomStyleId ||
      (flowerStyleMode === "tet_altar_pair"
        ? "tet_altar_vn"
        : nicheMeta.defaultRoomStyleId);
    const actorMode: DecorActorMode =
      body.actorMode || nicheMeta.defaultActorMode;
    const videoEngine: DecorVideoEngine =
      body.videoEngine && body.videoEngine in DECOR_VIDEO_ENGINES
        ? body.videoEngine
        : "grok_15s";
    const imageUrls = Array.isArray(body.imageUrls)
      ? body.imageUrls.filter((u): u is string => typeof u === "string" && u.trim().length > 0)
      : [];
    const stylingItems = Array.isArray(body.stylingItems) ? body.stylingItems : [];

    const aiInit = await analyzeDecorProductAndStoryboard({
      productName: name,
      price: body.price,
      imageUrl: imageUrls[0] || null,
      subNiche,
      roomStyleId,
      videoEngine,
      decorThemeNote: body.decorThemeNote,
    });

    const keyframeSlots = buildDecorKeyframeSlots({
      subNiche,
      flowerStyleMode,
      roomStyleId,
      videoEngine,
      productName: name,
      englishProductLock: aiInit.englishProductLockPrompt,
      decorThemeNote: body.decorThemeNote,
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
        specApproved: true,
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
        totalDurationSec: videoEngine === "grok_15s" ? 15 : 16,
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
      /** Optional direct slot image update: { slotNumber: 1|2|3, imageUrl: string | null } */
      slotImageUpdate?: { slotNumber: 1 | 2 | 3; imageUrl: string | null };
      /** Optional direct scene rendered MP4 video upload update */
      sceneVideoUpdate?: { sceneNumber: number; videoUrl: string | null };
      /** When true, regenerates keyframe slot prompts from latest config (keeping uploaded images) */
      rebuildSlotPrompts?: boolean;
      /** Optional updates to brief text fields */
      hook3s?: string;
      cta?: string;
      voiceoverScript?: string;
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

    const engineChanged = currentCfg.videoEngine !== nextCfg.videoEngine;
    const configChanged =
      engineChanged ||
      currentCfg.subNiche !== nextCfg.subNiche ||
      currentCfg.flowerStyleMode !== nextCfg.flowerStyleMode ||
      currentCfg.roomStyleId !== nextCfg.roomStyleId ||
      currentCfg.decorThemeNote !== nextCfg.decorThemeNote ||
      body.rebuildSlotPrompts === true ||
      nextSlots.length !== DECOR_VIDEO_ENGINES[nextCfg.videoEngine].slotCount;

    if (configChanged) {
      nextSlots = buildDecorKeyframeSlots({
        subNiche: nextCfg.subNiche,
        flowerStyleMode: nextCfg.flowerStyleMode,
        roomStyleId: nextCfg.roomStyleId,
        videoEngine: nextCfg.videoEngine,
        productName: nextName,
        englishProductLock: nextEnglishLock,
        decorThemeNote: nextCfg.decorThemeNote,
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
      const targetSceneCount = DECOR_VIDEO_ENGINES[nextCfg.videoEngine].sceneCount;
      const needRebuildScenes =
        engineChanged ||
        currentCfg.subNiche !== nextCfg.subNiche ||
        (updatedBrief.scenes?.length ?? 0) !== targetSceneCount;

      const effectiveScript =
        body.voiceoverScript !== undefined
          ? body.voiceoverScript
          : updatedBrief.voiceoverScript ?? "";

      const nextScenes = needRebuildScenes
        ? buildDecorScenesFromSlots({
            videoEngine: nextCfg.videoEngine,
            subNiche: nextCfg.subNiche,
            productName: nextName,
            slots: nextSlots,
            sceneVoiceovers:
              nextCfg.videoEngine === "veo_2x8s" && effectiveScript.trim()
                ? [
                    splitDecorVoiceoverForTwoScenes(effectiveScript, 1),
                    splitDecorVoiceoverForTwoScenes(effectiveScript, 2),
                  ]
                : undefined,
            fallbackVoiceover: effectiveScript || undefined,
          })
        : (updatedBrief.scenes ?? []).map((sc, idx) => {
            const refSlot =
              nextCfg.videoEngine === "grok_15s"
                ? nextSlots.find((s) => s.slotNumber === 2)
                : nextSlots.find((s) => s.slotNumber === idx + 2);
            const nextVoice =
              body.voiceoverScript !== undefined
                ? nextCfg.videoEngine === "veo_2x8s"
                  ? splitDecorVoiceoverForTwoScenes(effectiveScript, sc.sceneNumber)
                  : effectiveScript.trim()
                : sc.voice;
            return {
              ...sc,
              voice: nextVoice,
              imagePrompt: refSlot?.promptEn || sc.imagePrompt,
            };
          });

      const roomMeta =
        DECOR_ROOM_STYLES.find((r) => r.id === nextCfg.roomStyleId) ??
        DECOR_ROOM_STYLES[0];

      [updatedBrief] = await db
        .update(videoBriefs)
        .set({
          sceneCount: nextScenes.length,
          totalDurationSec: nextCfg.videoEngine === "grok_15s" ? 15 : 16,
          backgroundLabel: roomMeta.labelVi,
          backgroundImageUrl: nextCfg.customRoomImageUrl || null,
          aestheticStyle: roomMeta.labelVi,
          conceptSummary: `${DECOR_SUB_NICHES[nextCfg.subNiche].titleVi} · ${DECOR_VIDEO_ENGINES[nextCfg.videoEngine].shortLabelVi}`,
          hook3s: body.hook3s !== undefined ? body.hook3s : updatedBrief.hook3s,
          cta: body.cta !== undefined ? body.cta : updatedBrief.cta,
          voiceoverScript:
            body.voiceoverScript !== undefined
              ? body.voiceoverScript
              : updatedBrief.voiceoverScript,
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

