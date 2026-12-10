import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb } from "@/db";
import {
  kocProfiles,
  kocWardrobe,
  products,
  videoBriefs,
} from "@/db/schema";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "@/lib/ai/clients";
import type {
  AudioBeatMap,
  ProductAnalysis,
  StylingAccessoryItem,
  VideoBriefScene,
} from "@/types/agent";

export const maxDuration = 60;

export type LookbookHookTheme =
  | "color_pairing"
  | "tryon_haul_rating"
  | "occasion_styling"
  | "clean_no_text";

export type LookbookTemplateId =
  | "paper_doll_match_cut"
  | "doorway_walk_editorial"
  | "indoor_haul_detail";

const LookbookSceneSchema = z.object({
  sceneNumber: z.number().optional(),
  title: z.string(),
  durationSec: z.number().optional(),
  shotType: z.string().optional().default("Full-body 9:16"),
  cameraMovement: z.string().optional().default("Static tripod"),
  actionDescription: z.string(),
  expressionAndGaze: z.string().optional().default("Natural relaxed smile"),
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

const TEMPLATE_DIRECTIVES: Record<
  LookbookTemplateId,
  { label: string; clipSec: 4; transitionHint: "match_cut" | "beat_drop" | "hard_cut"; directive: string }
> = {
  paper_doll_match_cut: {
    label: "Template 1 · Paper-Doll Match-Cut (Khóa trục đứng thay đồ)",
    clipSec: 4,
    transitionHint: "match_cut",
    directive: `TEMPLATE 1 — "PAPER-DOLL / DRESS-UP MATCH-CUT" (Inspired by @mania.cutie, slowed down slightly for comfortable garment viewing):
- Camera: 100% locked static tripod, centered straight-on full-body 9:16 shot (head-to-toe with generous headroom above head, identical camera distance & floor line across EVERY single scene so outfits snap seamlessly on the beat).
- Posing & Motion: Minimal-motion doll-like straight-on stance (feet together or slight A-stance, arms relaxed at sides or gently holding handbag/prop, facing camera directly with soft relaxed smile). In Veo 3 4-second clip: 0-1.5s hold centered straight-on stance cleanly so viewer absorbs full outfit & layering; 1.5-3s subtle natural breathing, gentle head tilt or slight hand touch on bag/skirt; 3-4s return to exact neutral centered stance for seamless match-cut into next outfit.
- Rhythm: Medium-steady hold (~2.8-3.2s final cut per look — slightly slower than rapid flash cuts so viewers clearly see fabric, layering, socks/shoes, and accessories).`,
  },
  doorway_walk_editorial: {
    label: "Template 2 · Doorway Walk-In Editorial (Bước từ cửa khoe Look)",
    clipSec: 4,
    transitionHint: "match_cut",
    directive: `TEMPLATE 2 — "DOORWAY WALK-IN / WALK-OUT EDITORIAL" (Inspired by @heynew_girl4 Douyin lookbook):
- Camera: Static tripod, full-body 9:16 vertical framing slightly off-center in the clean hallway/doorway room (white wall, paneled door, dark walnut wood floor, soft natural daylight).
- Posing & Motion (CRITICAL — continuous doorway loop): In EVERY Look scene:
  * 0-1.3s: KOC Xu steps smoothly out from the left doorway into the center of the frame wearing the full outfit, natural confident stride.
  * 1.3-2.8s: Brief natural pause in a 3/4 turn glancing warmly toward the camera to showcase the full silhouette, skirt/trouser movement, socks & footwear, and bag.
  * 2.8-4.0s: Smooth pivot and walk back toward the left doorway, creating a seamless doorway exit/re-entry match-cut into the next Look.
- Editorial feel: Refined feminine Korean/Douyin chic, effortless movement, clear Look 1..N rhythm.`,
  },
  indoor_haul_detail: {
    label: "Template 3 · POV Try-On Chic (@quinneeeee — Xoay 360° & Khoe chi tiết)",
    clipSec: 4,
    transitionHint: "beat_drop",
    directive: `TEMPLATE 3 — "POV TRY-ON CHIC & CUTAWAY DETAIL" (Directly modeled on @quinneeeee ref-41.mp4):
- Camera: Static eye-level 9:16 vertical tripod in minimalist bright room (white wall, dark wood floor, brown wooden door, soft indoor daylight). Mix full-body framing with quick close-up/medium detail feel (chest-to-thigh) to showcase fabric texture and cut.
- Posing & Motion (CRITICAL — confident chic KOC energy):
  * 0-1.5s: Full-body confident stance, subtle hip pop or casual step forward toward camera showcasing silhouette, boots/shoes, and bag.
  * 1.5-3.0s: Signature chic movement — smooth 360-degree turn / gentle hair flip / putting on or adjusting sunglasses with relaxed confident expression.
  * 3.0-4.0s: Step slightly closer to camera (shifting toward chest-to-thigh medium detail) to highlight neckline, fabric texture, and accessories before snapping on the beat into the next outfit.
- Intro/Title vibe: Ultra-clean minimal top-center header ("POV Try On" style, brief 1s intro) then pure high-fashion visual pacing synced to beat drops.`,
  },
};

const HOOK_THEME_DIRECTIVES: Record<LookbookHookTheme, string> = {
  color_pairing: `HOOK THEME = "PHỐI MÀU (COLOR-PAIRING)" — Tạo hook tò mò về cách kết hợp màu sắc dựa trên đúng bảng màu các set đồ (VD: "Màu nâu kết hợp màu kem sữa thì ra vibe gì?", "Đen + Nâu caramel phối sao cho sang mà không dừ?", "3 công thức phối màu trung tính cho dáng 1m67"). Nhãn onScreenText mỗi cảnh nêu rõ tên công thức màu (VD: "Look 1 · Đen + Nâu caramel").`,
  tryon_haul_rating: `HOOK THEME = "TRY-ON HAUL CHẤM ĐIỂM" — Tạo hook kéo bình luận chọn set đẹp nhất (VD: "1m67 48kg thử nhanh 4 set đồ mới — chấm điểm set nào đỉnh nhất?"). Nhãn onScreenText mỗi cảnh ghi rõ "Look 1", "Look 2"... kèm 2-3 từ điểm nhấn.`,
  occasion_styling: `HOOK THEME = "PHỐI ĐỒ THEO HOÀN CẢNH" — Gắn mỗi set với 1 dịp mặc cụ thể (đi cafe, đi học, đi làm, hẹn hò cuối tuần — VD: "Cuối tuần đi cafe hay hẹn hò mặc set nào?"). Nhãn onScreenText ghi dịp mặc ngắn gọn cho từng cảnh.`,
  clean_no_text: `HOOK THEME = "CLEAN AESTHETIC (KHÔNG CHỮ TRÊN VIDEO — STYLE NAMI COLLECTION)" — Toàn bộ onScreenText của các cảnh để chuỗi rỗng "". Chỉ viết hook3s & cta gọn để dùng cho caption đăng bài; video sạch 100% tập trung vào visual & chuyển cảnh bắt beat nhạc trend.`,
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      wardrobeItemIds?: number[];
      title?: string;
      templateId?: LookbookTemplateId;
      hookTheme?: LookbookHookTheme;
      customHookHint?: string;
      bgmTrackUrl?: string | null;
      audioBeatMap?: AudioBeatMap | null;
      backgroundImageUrl?: string | null;
      backgroundLabel?: string | null;
      includeIntroBundle?: boolean;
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
    const maxSets = includeIntroBundle ? 5 : 6;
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
      body.templateId && body.templateId in TEMPLATE_DIRECTIVES
        ? body.templateId
        : "paper_doll_match_cut";
    const templateMeta = TEMPLATE_DIRECTIVES[templateId];

    const hookTheme: LookbookHookTheme =
      body.hookTheme && body.hookTheme in HOOK_THEME_DIRECTIVES
        ? body.hookTheme
        : "color_pairing";

    const homeBgs = koc.homeBackgrounds ?? [];
    const resolvedBgUrl =
      body.backgroundImageUrl || homeBgs[0]?.imageUrl || null;
    const resolvedBgLabel =
      body.backgroundLabel || homeBgs[0]?.name || "Phòng khách chính (Toàn thân)";

    const heightCm = koc.heightCm || 167;
    const weightKg = koc.weightKg || 48;
    const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

    const setsManifest = orderedSets
      .map(
        (s, idx) =>
          `Look ${idx + 1}: "${s.name}" | Colors: [${s.colorTags.join(", ") || "neutral"}] | Styles: [${s.styleTags.join(", ") || "Korean minimalist"}] | English Visual Lock: "${s.englishVisualLock}"`
      )
      .join("\n");

    const totalScenes = orderedSets.length + (includeIntroBundle ? 1 : 0);

    const google = getGoogleProvider("creative");
    const { object } = await runWithModelFallback(
      AI_MODELS.creative,
      (modelId, signal) =>
        generateObject({
          model: google(modelId),
          maxRetries: 1,
          abortSignal: signal,
          schema: LookbookBriefSchema,
          prompt: `You are Agent 03 — Viral TikTok Fashion Lookbook Director for Vietnamese KOC "${koc.name}" (${heightText} / ${weightKg}kg).
Design a snappy, high-retention **Multi-Set Try-On Haul / Lookbook** vertical 9:16 video in **visual_music_only** mode (0% spoken dialogue, trending BGM drives fast jump-cut outfit transitions — inspired by clean Korean / Vietnamese local-brand try-on haul reels).

=== KOC & FIXED ROOM LOCK ===
- KOC: ${koc.name} (${heightText} / ${weightKg}kg) — NEVER mention 1m5x or "nấm lùn".
- Character DNA: ${koc.characterDna}
- Locked Background Room (IDENTICAL across ALL scenes for seamless jump-cut outfit swaps): "${resolvedBgLabel}" — stationary vertical 9:16 camera, exact same walls, dark walnut floor, lighting, and framing across every scene.

=== SELECTED OUTFIT SETS (${orderedSets.length} looks) ===
${setsManifest}

=== SELECTED LOOKBOOK TEMPLATE (STRICTLY FOLLOW CAMERA, POSE & MOTION) ===
${templateMeta.directive}

=== HOOK & STYLE DIRECTIVE ===
- ${HOOK_THEME_DIRECTIVES[hookTheme]}
${body.customHookHint?.trim() ? `- User custom hook idea: "${body.customHookHint.trim()}"` : ""}
${body.title?.trim() ? `- Preferred Campaign Title: "${body.title.trim()}"` : ""}
- Total Scenes: **${totalScenes}** scenes (${includeIntroBundle ? `SC-01 = Intro Bundle Tease (Xu smiling in casual home base top + shorts holding up the bundle of ${orderedSets.length} outfits toward camera), then SC-02..SC-0${totalScenes} = Look 1..Look ${orderedSets.length}` : `SC-01..SC-0${totalScenes} = Look 1..Look ${orderedSets.length}`}).

=== MANDATORY SCENE RULES ===
1. Delivery Mode is **visual_music_only**: ZERO spoken dialogue, lips closed or natural relaxed smile, ZERO BGM inside Veo 3 prompts (BGM is added in post-production).
2. Each Look scene MUST embed the EXACT \`English Visual Lock\` of its assigned outfit set (head-to-toe: top, bottom/dress, shoes, bag, accessories) so there is ZERO bleed between looks.
3. Keep framing predominantly **full-body 9:16** (with optional subtle step closer to camera in the last 1.5s to show texture/buttons/neckline, just like Nami Collection try-on hauls).
4. Set \`durationSec\` = 4 for every scene (snappy 4s beat-synced clips) and include a concrete second-by-second timeline ('0-1.5s:', '1.5-3s:', '3-4s:') in every \`veoVideoPrompt\`.
5. Keep all Vietnamese text natural, Gen-Z Hanoi anti-hype (NO "siêu phẩm", "xin chào mọi người", "không thể bỏ qua").`,
        }),
      { label: "Agent03-LookbookMultiSet", perModelTimeoutMs: 28_000 }
    );

    const normalizedScenes: VideoBriefScene[] = object.scenes
      .slice(0, 6)
      .map((sc, idx) => ({
        sceneNumber: idx + 1,
        title: sc.title,
        durationSec: 4,
        recommendedClipSec: 4,
        purpose:
          includeIntroBundle && idx === 0
            ? "Intro Tease (Cầm cụm đồ nhá hàng)"
            : `Lookbook Try-On — Look ${includeIntroBundle ? idx : idx + 1}`,
        shotType: sc.shotType || "Full-body 9:16",
        cameraMovement: sc.cameraMovement || "Static tripod",
        actionDescription: sc.actionDescription,
        expressionAndGaze: sc.expressionAndGaze || "Natural relaxed smile",
        microActions: (sc.microActions ?? []).slice(0, 3),
        productFocus: (sc.productFocus ?? []).slice(0, 3),
        speakingMode: "silent_broll",
        voice: "",
        onScreenText:
          hookTheme === "clean_no_text" ? "" : sc.onScreenText || "",
        imagePrompt: sc.imagePrompt,
        veoVideoPrompt: sc.veoVideoPrompt,
        transitionHint: templateMeta.transitionHint,
      }));

    // Build synthetic ProductAnalysis for this Lookbook campaign so StudioClient works seamlessly
    const allColorTags = Array.from(
      new Set(orderedSets.flatMap((s) => s.colorTags))
    );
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
        `Video Lookbook thử nhanh ${orderedSets.length} set đồ kéo view & tương tác`,
        "Nhạc trend bắt beat, chuyển cảnh nhanh trong cùng góc phòng nhà Xu",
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
          title: `Lookbook ${orderedSets.length} Set (${object.aestheticStyle})`,
          format: "outfit_transformation",
          scenario: "koc_home",
          creativeStyle: "korean_minimalist",
          matchScore: 95,
          reason: object.conceptSummary,
        },
      ],
      recommendedStyling: [],
      englishProductLockPrompt: orderedSets
        .map((s, i) => `LOOK ${i + 1}: ${s.englishVisualLock}`)
        .join(" | "),
    };

    // Preserve wardrobeItemId on every set so deleting this campaign NEVER deletes shared wardrobe images on R2
    const lookbookStylingItems: StylingAccessoryItem[] = orderedSets.map((s) => ({
      id: `wardrobe-set-${s.id}`,
      slot: s.slot,
      name: s.name,
      englishVisualLock: s.englishVisualLock,
      searchKeyword: s.name,
      platform: s.platform,
      affiliateUrl: s.affiliateUrl || null,
      imageUrl: s.imageUrl || null,
      priceNote: s.priceNote || null,
      wardrobeItemId: s.id,
    }));

    // Deduplicated preview thumbnails (NOTE: do not put shared wardrobe URLs into product.imageUrls if delete would remove them;
    // instead keep unique URLs and protect koc_wardrobe URLs in DELETE /api/products/[id])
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
        notes: `Chế độ Video Lookbook (${orderedSets.length} set · ${templateMeta.label} · Hook: ${hookTheme})`,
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
        totalDurationSec: normalizedScenes.length * 4,
        voiceoverScript: "",
        scenes: normalizedScenes,
        status: "draft",
      })
      .returning();

    return NextResponse.json(
      { product: createdProduct, brief: createdBrief },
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

