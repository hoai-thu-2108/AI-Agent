import {
  DECOR_ACTOR_MODES,
  DECOR_ROOM_STYLES,
  DECOR_SUB_NICHES,
} from "@/lib/decor-blueprints";
import type {
  DecorActorMode,
  DecorFlowerStyleMode,
  DecorKeyframeSlot,
  DecorRoomStyleId,
  DecorSubNiche,
  DecorVideoEngine,
} from "@/types/agent";

export const GROK_MAX_PROMPT_CHARS = 2100;

/**
 * Dedicated Faceless Decor Voice DNA Lock (100% independent of KOC Xu).
 * Guarantees the exact same warm, sweet Vietnamese female narrator voice across Scene 1 and Scene 2 on Veo 3.1.
 */
export const DECOR_VOICE_DNA_LOCK =
  "Same warm Northern Vietnamese female voice (22–25), natural decor-review tone, consistent timbre and cadence.";

/**
 * Concise, non-redundant Hand Grip & Off-Frame Fetch Lock for Veo 3.1 / Grok.
 */
export const DECOR_HAND_ANATOMY_LOCK =
  "Enter/exit from right. One full main stem per reach (for dense multi-branched flowers, each main stem naturally fans out into 3–5 attached sub-branches gripped firmly at its single base so 4–5 insertions fill the full volume without sudden popping). Full empty-hand withdrawal between insertions.";

/**
 * Deterministically builds the identical Shared Continuity Lock block appended in code
 * to BOTH SC-01 and SC-02 (never rewritten or paraphrased by Agent 04v).
 * Generic across all vases, flowers, and decor sub-niches (~660-720 chars + voiceover).
 */
export function buildDecorSharedLockBlock(params: {
  subNiche: DecorSubNiche;
  actorMode: DecorActorMode;
  productName: string;
  englishProductLock: string;
  voiceoverLine?: string | null;
}): string {
  const actorMeta =
    DECOR_ACTOR_MODES.find((a) => a.id === params.actorMode) ??
    DECOR_ACTOR_MODES[0];
  const isFlower = params.subNiche === "flower_vase";

  const productLine = isFlower
    ? `Product: Preserve exact reference vase proportions, color, glaze, texture and rim; stationary after placement.`
    : `Product: Preserve exact reference product proportions, color, material, texture and details; stationary after placement.`;

  const identityLine = isFlower
    ? `Floral: Reference flowers, foliage and branch structure only. No invented materials.`
    : `Decor: Reference items, colors and materials only. No invented props.`;

  const permanenceLine = isFlower
    ? `Permanence: Every new stem must be visibly carried in and placed by her hand; preserve existing and inserted stems with no self-appearing, duplication, disappearance, teleportation or movement without hand contact.`
    : `Permanence: Every new item must be visibly carried in and placed by hand; preserve existing and placed items with no self-appearing, duplication, disappearance, teleportation or movement without hand contact.`;

  const handsLine =
    params.actorMode === "faceless_hands"
      ? `Hands: ${actorMeta.englishActorLock}. ${isFlower ? DECOR_HAND_ANATOMY_LOCK : "Enter/exit from right. One item per reach, firm physical grip, full empty-hand withdrawal between placements."}`
      : `Actor: ${actorMeta.englishActorLock}.`;

  const voiceLine = (params.voiceoverLine || "").trim();
  const voiceBlock = voiceLine
    ? `Voice: ${DECOR_VOICE_DNA_LOCK}\nVietnamese Voiceover (0.3s–7.2s): "${voiceLine}"`
    : `Voice: ${DECOR_VOICE_DNA_LOCK}`;

  return [
    `[SHARED CONTINUITY LOCK]`,
    `Camera: Static 9:16 4K tripod; preserve reference framing, perspective, lighting and background. No camera movement.`,
    productLine,
    identityLine,
    permanenceLine,
    handsLine,
    voiceBlock,
    `Audio: Synchronized subtle ${isFlower ? "ceramic and stem rustling" : "placement foley"}, no music.`,
  ].join("\n");
}

/**
 * Cleanly splits a combined Vietnamese voiceover script into Scene 1 (first half) and Scene 2 (second half)
 * at a natural sentence/punctuation boundary so SC-01 and SC-02 never repeat the same lines.
 */
export function splitDecorVoiceoverForTwoScenes(
  fullScript: string,
  sceneNumber: number
): string {
  const cleaned = fullScript.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  const sentences = cleaned
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length >= 2) {
    const mid = Math.ceil(sentences.length / 2);
    return sceneNumber === 1
      ? sentences.slice(0, mid).join(" ")
      : sentences.slice(mid).join(" ");
  }

  const words = cleaned.split(/\s+/);
  if (words.length <= 12) return cleaned;
  const half = Math.ceil(words.length / 2);
  return sceneNumber === 1
    ? words.slice(0, half).join(" ")
    : words.slice(half).join(" ");
}

/**
 * Builds deterministic, ready-to-copy Vietnamese + English keyframe prompts for
 * Mid-Anchor (flower_vase) or Reverse (3->2->1) workflows.
 * Incorporates proven techniques from real Vietnamese viral DIY flower/decor workflows:
 * - Mouth-covering rule ("CHE KÍN LÒNG MIỆNG BÌNH")
 * - 2-image transfer (Left: Vase, Right: Reference flower arrangement)
 * - 2-vase symmetric Vietnamese Tet ancestral altar option
 * - Reverse-inpainting ("Để tường/bàn trống") for 100% locked tripod framing
 */
export function buildDecorKeyframeSlots(params: {
  subNiche: DecorSubNiche;
  flowerStyleMode?: DecorFlowerStyleMode;
  roomStyleId: DecorRoomStyleId;
  videoEngine: DecorVideoEngine;
  productName: string;
  englishProductLock: string;
  decorThemeNote?: string | null;
  existingSlots?: DecorKeyframeSlot[];
}): DecorKeyframeSlot[] {
  const room =
    DECOR_ROOM_STYLES.find((r) => r.id === params.roomStyleId) ??
    DECOR_ROOM_STYLES[0];
  const userThemeNote = params.decorThemeNote?.trim() || "";
  const productLock =
    params.englishProductLock?.trim() ||
    `the exact ${params.productName} from the uploaded product photo`;

  const existingImageBySlot = new Map(
    (params.existingSlots ?? []).map((s) => [s.slotNumber, s.imageUrl || null])
  );

  // Build Final (After) Prompt
  const buildFinalPrompts = (): { vi: string; en: string } => {
    if (params.subNiche === "flower_vase") {
      if (params.flowerStyleMode === "transfer_from_ref") {
        const extraNoteVi = userThemeNote ? ` (${userThemeNote})` : "";
        const extraNoteEn = userThemeNote ? ` (${userThemeNote})` : "";
        return {
          vi: `Tạo 1 ảnh thành phẩm cắm hoa từ 2 ảnh tham chiếu: giữ nguyên 100% chiếc bình "${params.productName}" ở ảnh bên trái và tái hiện CHÍNH XÁC 100% loại hoa, màu sắc, lá và dáng cắm của ảnh bên phải${extraNoteVi}.
• KHÓA HOA THEO ẢNH PHẢI: chỉ sử dụng đúng loại hoa & lá có trong ảnh bên phải — TUYỆT ĐỐI KHÔNG tự thêm hay trộn lẫn loại hoa khác không có trong ảnh mẫu.
• KHÓA BÌNH GỐC 100%: giữ nguyên tuyệt đối kích thước thực tế, tỷ lệ cao/rộng, sắc men, màu sắc, đường vân/họa tiết, miệng bình và cổ bình đúng như ảnh gốc — tuyệt đối không thu nhỏ, phóng to hay biến dạng bình.
• CẮM TỰ NHIÊN TẠI MIỆNG BÌNH: gốc cành cắm gọn trực tiếp vào trong miệng bình một cách tự nhiên, giữ đúng tỷ lệ hở/phủ vành bình theo ảnh mẫu (không lộ xốp cắm hoa, không cảm giác cắt dán giả, không cố bịa thêm lá che miệng bình nếu ảnh mẫu không có).
• BỐI CẢNH & KHOẢNG CÁCH MÁY: ${room.labelVi}. Ảnh dọc 9:16, 4K chân thực như chụp thật. Máy tripod đặt chính diện ngang tầm bình ở khoảng cách trung-rộng (~1.2–1.5m), để bình hoa & tán hoa chiếm khoảng 55–65% chiều cao khung hình, chừa khoảng thoáng rộng rãi phía trên ngọn hoa và hai bên mặt bàn. Không chữ, không logo, không watermark.`,
          en: `Create a photorealistic 9:16 4K finished floral arrangement photograph combining two reference images: preserve 100% of the exact vase from Reference Image 1 (${productLock}) and faithfully recreate ONLY the exact flower species, colors, foliage, and arrangement silhouette shown in Reference Image 2${extraNoteEn} — STRICTLY DO NOT invent or mix in any other flower species not present in Reference Image 2. NATURAL STEM SEATING: seat flower stems cleanly and naturally inside the vase opening matching the reference arrangement's exact foliage density (zero exposed floral foam, zero cut-and-paste floating look, do NOT artificially stuff extra leaves over the rim if not present in Reference Image 2). ENVIRONMENT & CAMERA DISTANCE: ${room.englishEnvPrompt} Straight-on eye-level medium-wide tripod shot positioned ~1.2–1.5m back so the vase and blossoms occupy ~55–65% of the vertical frame height with generous breathing room above the highest tip and on both sides of the tabletop. Zero text, zero logos, zero UI overlays.`,
        };
      }

      if (params.flowerStyleMode === "tet_altar_pair") {
        const themeViPart = userThemeNote ? ` (${userThemeNote})` : "";
        const themeEnPart = userThemeNote ? ` (${userThemeNote})` : "";
        return {
          vi: `Dựa trên ảnh bình "${params.productName}" tham chiếu, thiết kế bình hoa Tết nghệ thuật${themeViPart} giữ nguyên 100% hình dáng, kích thước, chất liệu, màu sắc bình gốc (cắm tự nhiên gọn gàng vào miệng bình, không lộ xốp).
• NHÂN BẢN ĐỐI XỨNG: đặt 2 bình hoa giống hệt nhau cân đối 2 bên bàn thờ gia tiên ngày Tết Việt Nam.
• BỐI CẢNH: bàn thờ gỗ sang trọng kèm mâm ngũ quả, bát hương, đỉnh đồng, ánh sáng tự nhiên kết hợp ánh vàng ấm áp, trang nghiêm nhưng không che khuất 2 bình hoa.
• Ảnh dọc 9:16, 4K siêu chân thực, góc máy chính diện trung-rộng (~1.3–1.6m) bao quát cân đối bàn thờ. Không người, không chữ, không watermark.`,
          en: `Using the uploaded vase (${productLock}), design a balanced festive Vietnamese Tet floral arrangement${themeEnPart} keeping 100% of the original vase proportions, shape, glaze, and pattern with stems seated naturally inside the rim (zero exposed foam). DUPLICATE SYMMETRICALLY: place two identical finished flower vases symmetrically on the left and right sides of a dignified Vietnamese Lunar New Year ancestral altar with a five-fruit tray, bronze incense burner, and warm ambient golden light mixed with soft natural daylight. Keep both vases unobstructed as the main focal point. Vertical 9:16, 4K photorealistic straight-on medium-wide tripod shot (~1.3–1.6m distance), zero people, zero text, zero watermark.`,
        };
      }

      // Default: auto_from_vase
      const autoThemeVi = userThemeNote
        ? ` (${userThemeNote})`
        : " (tự chọn 1–2 loại hoa & lá hài hòa nhất với màu men và dáng bình)";
      const autoThemeEn = userThemeNote
        ? ` (${userThemeNote})`
        : " (harmoniously select 1-2 refined flower species complementing the vase colorway and silhouette)";
      return {
        vi: `Bạn là chuyên gia cắm hoa và nhiếp ảnh nội thất. Dựa trên ảnh chiếc bình "${params.productName}" đính kèm, hãy tự thiết kế một bình hoa nghệ thuật thật sang trọng${autoThemeVi} hợp với dáng, màu và kích thước bình.
• KHÓA BÌNH 100%: giữ nguyên tuyệt đối kích thước thực tế, tỷ lệ cao/rộng, hình dáng miệng/cổ/thân bình, màu sắc, sắc men và mọi đặc điểm/họa tiết trên bình gốc (không phóng to, thu nhỏ hay biến đổi bình). Gốc cành cắm gọn tự nhiên vào trong miệng bình (không lộ xốp, khoe dáng cổ bình thanh thoát tự nhiên).
• BỐI CẢNH & KHOẢNG CÁCH MÁY: ${room.labelVi}. Ảnh dọc 9:16, 4K siêu nét, ánh sáng ban ngày tự nhiên. Góc máy tripod chính diện đặt lùi khoảng trung-rộng (~1.2–1.5m), để bình & tán hoa chiếm khoảng 55–65% chiều cao khung hình, chừa khoảng thoáng đẹp trên ngọn hoa và hai bên mặt bàn. Không chữ, không logo, không watermark.`,
        en: `Act as an editorial floral designer and interior photographer. Using the exact vase in the uploaded reference (${productLock}), design an exquisite, balanced modern floral arrangement${autoThemeEn} scaled harmoniously to the vase. LOCK VASE 100%: preserve exact real-world size, silhouette, rim shape, surface texture, and colorway. Seat stems naturally inside the vase opening with zero exposed foam while showcasing the vase's authentic neck and rim silhouette. ENVIRONMENT & CAMERA DISTANCE: ${room.englishEnvPrompt} Vertical 9:16, 4K photorealistic straight-on medium-wide tripod shot positioned ~1.2–1.5m back so the vase and blossoms occupy ~55–65% of frame height with generous breathing room above and around the tabletop. Zero text, zero logos, zero watermark.`,
      };
    }

    // Other 3 decor niches (tet_table_tray, wall_room_makeover, kitchen_desk_cafe)
    const decorNoteVi = userThemeNote ? ` kết hợp ${userThemeNote}` : "";
    const decorNoteEn = userThemeNote ? ` styled harmoniously with ${userThemeNote}` : "";
    return {
      vi: `Tạo ảnh 9:16 thành phẩm decor hoàn chỉnh sử dụng đúng sản phẩm "${params.productName}" từ ảnh tham chiếu${decorNoteVi}.
• KHÓA SẢN PHẨM 100%: giữ đúng kích thước thực tế, hình dáng, chất liệu, màu sắc, tỷ lệ sản phẩm gốc; tuyệt đối không tự thêm chữ tiếng Việt nhỏ dễ bị méo.
• BỐI CẢNH & KHOẢNG CÁCH MÁY: ${room.labelVi}. Bố cục gọn đẹp, ánh sáng ban ngày tự nhiên, góc máy tripod chính diện trung-rộng (~1.3–1.6m) chừa khoảng thoáng bao quanh khu vực decor. 4K chân thực như ảnh chụp thật, không người, không chữ quảng cáo, không watermark.`,
      en: `Create a photorealistic 9:16 4K interior styling photograph showcasing the exact uploaded product (${productLock})${decorNoteEn}. LOCK PRODUCT 100%: preserve exact real-world size, geometry, material finish, colors, and proportions; avoid tiny illegible Vietnamese text or clutter. ENVIRONMENT & CAMERA DISTANCE: ${room.englishEnvPrompt} Straight-on locked medium-wide tripod shot (~1.3–1.6m distance) showing the complete styled scene with comfortable breathing room around edges and realistic contact shadows. Zero people, zero text overlays, zero logos, zero watermarks.`,
    };
  };

  const finalPrompt = buildFinalPrompts();

  // Grok 15s uses exactly 2 slots: [1: Empty Vase / Empty Space] -> [2: Final Finished]
  if (params.videoEngine === "grok_15s") {
    if (params.subNiche === "flower_vase") {
      return [
        {
          slotNumber: 1,
          role: "before",
          labelVi: "Ảnh 1 · Bình trống (First Frame)",
          promptVi: `Đính kèm ảnh bình "${params.productName}" (hoặc dùng Ảnh 2 đã cắm hoa và yêu cầu xóa hoa):
Giữ nguyên 100% góc máy tripod chính diện, ánh sáng, mặt bàn, hậu cảnh và chiếc bình gốc (${params.productName}). Đặt chiếc bình hoàn toàn trống (chưa cắm hoa, chưa có lá/xốp) ngay chính giữa bàn trong bối cảnh ${room.labelVi}. Ảnh dọc 9:16, 4K siêu thật, không người, không chữ.`,
          promptEn: `Place the exact empty vase (${productLock}) centered on the table with ZERO flowers, ZERO stems, and ZERO foliage inside. ${room.englishEnvPrompt} Straight-on locked tripod camera at eye level with the vase rim, matching exact framing, daylight, and shadows for a 9:16 4K photograph. Zero people, zero text, zero watermark.`,
          imageUrl: existingImageBySlot.get(1) ?? null,
        },
        {
          slotNumber: 2,
          role: "after",
          labelVi: "Ảnh 2 · Thành phẩm cắm xong (Final Frame)",
          promptVi: finalPrompt.vi,
          promptEn: finalPrompt.en,
          imageUrl: existingImageBySlot.get(2) ?? null,
        },
      ];
    }

    return [
      {
        slotNumber: 1,
        role: "before",
        labelVi: "Ảnh 1 · Không gian trống (Reverse từ Ảnh 2)",
        promptVi: `Đính kèm Ảnh 2 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa ngược:
"Giữ nguyên 100% góc máy, ánh sáng, màu tường, mặt bàn và toàn bộ nội thất nền trong ảnh này. Chỉ xóa sạch toàn bộ đồ decor / khay / phụ kiện mới đặt vào để mặt bàn hoặc mảng tường hoàn toàn trống sạch tự nhiên. Không thay đổi phối cảnh."`,
        promptEn: `Using the attached Finished Photo (Slot 2), keep 100% of the exact camera angle, tripod perspective, lighting, wall texture, table surface, and background furniture untouched. Cleanly remove all newly placed decor items/props so the table or wall is completely empty and natural. Zero camera shift.`,
        imageUrl: existingImageBySlot.get(1) ?? null,
      },
      {
        slotNumber: 2,
        role: "after",
        labelVi: "Ảnh 2 · Thành phẩm hoàn chỉnh (Tạo trước)",
        promptVi: finalPrompt.vi,
        promptEn: finalPrompt.en,
        imageUrl: existingImageBySlot.get(2) ?? null,
      },
    ];
  }

  // Veo 2x8s uses 3 slots: [1: Empty Surface] -> [2: Mid (50% frame)] -> [3: Final 100%]
  if (params.subNiche === "flower_vase") {
    // Option 2 Reverse 3->2->1 strategy:
    // Create Slot 3 (Final 100%) first -> reverse-edit Slot 2 (50% primary frame) & Slot 1 (Empty table)
    return [
      {
        slotNumber: 1,
        role: "before",
        labelVi: "Ảnh 1 · Bàn trống (Xóa ngược từ Ảnh 3)",
        promptVi: `Đính kèm Ảnh 3 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa ngược:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn và toàn bộ hậu cảnh căn phòng trong ảnh này. Xóa sạch chiếc bình hoa và toàn bộ hoa lá để mặt bàn hoàn toàn trống sạch tự nhiên. Không thay đổi phối cảnh."`,
        promptEn: `Using the attached Finished Photo (Slot 3), preserve 100% of the exact tripod camera angle, lighting, table surface, and room background. Cleanly remove the entire vase and all flowers/foliage so the tabletop is completely bare and natural. Zero perspective shift.`,
        imageUrl: existingImageBySlot.get(1) ?? null,
      },
      {
        slotNumber: 2,
        role: "mid",
        labelVi: "Ảnh 2 · Dựng khung lá & 1–3 cành chủ đạo (Xóa bớt từ Ảnh 3)",
        promptVi: `Đính kèm Ảnh 3 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa bớt theo đúng trình tự cắm hoa thật:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn và chiếc bình gốc (giữ đúng tuyệt đối kích thước, màu sắc, sắc men và đặc điểm của bình). Chỉ giữ lại BỘ KHUNG ĐỊNH HÌNH ngoài cùng: giữ các cành lá xanh dài nhất tạo khung chiều cao & độ xòe trái-phải (nếu ảnh có lá xanh) cùng 1–3 cành hoa chủ đạo cao/lớn nhất giữ nguyên đúng vị trí như Ảnh 3. Xóa hết các cành hoa chính còn lại ở lõi giữa/mặt trước, xóa toàn bộ hoa phụ và các nhánh lá đệm nhỏ xung quanh để trông như mới dựng xong bộ khung."`,
        promptEn: `Using the attached Finished Photo (Slot 3), preserve 100% of the exact tripod camera angle, lighting, tabletop, and the EXACT original vase (identical proportions, colorway, glaze, and surface details). Keep ONLY the outer structural framing skeleton in its exact Image 3 positions: retain the longest outer/tallest green framing foliage (if present in Image 3) plus 1–3 tallest/largest focal flower stems establishing height and left-right width. Cleanly remove the remaining inner/front focal blooms, all secondary filler flowers, and surrounding small accent leaves to depict an authentic skeleton-framing stage.`,
        imageUrl: existingImageBySlot.get(2) ?? null,
      },
      {
        slotNumber: 3,
        role: "after",
        labelVi: "Ảnh 3 · Thành phẩm cắm xong 100% (Tạo trước)",
        promptVi: finalPrompt.vi,
        promptEn: finalPrompt.en,
        imageUrl: existingImageBySlot.get(3) ?? null,
      },
    ];
  }

  // Reverse 3->2->1 strategy for wall_room_makeover / tet_table_tray / kitchen_desk_cafe
  return [
    {
      slotNumber: 1,
      role: "before",
      labelVi: "Ảnh 1 · Tường / Bàn trống (Xóa ngược từ Ảnh 3)",
      promptVi: `Đính kèm Ảnh 3 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa ngược:
"Giữ nguyên 100% góc máy, ánh sáng, màu tường, mặt bàn và nội thất nền. Xóa sạch toàn bộ đồ decor mới bày/treo để tường hoặc mặt bàn trống trơn tự nhiên."`,
      promptEn: `Using the attached Finished Photo (Slot 3), preserve 100% of the exact camera angle, lighting, wall, table, and background furniture. Cleanly remove all new decor items so the wall/table is completely empty and natural. Zero camera shift.`,
      imageUrl: existingImageBySlot.get(1) ?? null,
    },
    {
      slotNumber: 2,
      role: "mid",
      labelVi: "Ảnh 2 · Đang bày / treo dở (Xóa bớt từ Ảnh 3)",
      promptVi: `Đính kèm Ảnh 3 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa bớt 50%:
"Giữ nguyên 100% góc máy, ánh sáng và bối cảnh phòng. Chỉ giữ lại sản phẩm chính (${params.productName}) ở vị trí trung tâm, xóa hết khoảng 50–60% các phụ kiện trang trí xung quanh để trông như mới bày dở."`,
      promptEn: `Using the attached Finished Photo (Slot 3), preserve 100% of the exact tripod angle, lighting, and room. Keep only the main anchor item (${productLock}) placed in position while removing 50-60% of surrounding smaller accessories to depict a realistic half-finished setup.`,
      imageUrl: existingImageBySlot.get(2) ?? null,
    },
    {
      slotNumber: 3,
      role: "after",
      labelVi: "Ảnh 3 · Thành phẩm hoàn chỉnh (Tạo trước)",
      promptVi: finalPrompt.vi,
      promptEn: finalPrompt.en,
      imageUrl: existingImageBySlot.get(3) ?? null,
    },
  ];
}

/**
 * Core Physics & Anti-AI Prompt Rules for Agent 04v (Decor & Flower Arrangement branch).
 * Distilled from viral DIY flower/decor workflows (Ngô Hằng + Phương Nguyễn).
 */
export function buildDecorVideoDirectorSystemPrompt(params: {
  subNiche: DecorSubNiche;
  actorMode: DecorActorMode;
  videoEngine: DecorVideoEngine;
  sceneNumber: number;
  productName: string;
  englishProductLock: string;
  voiceoverLine?: string | null;
}): string {
  const actorMeta =
    DECOR_ACTOR_MODES.find((a) => a.id === params.actorMode) ??
    DECOR_ACTOR_MODES[0];
  const isFlower = params.subNiche === "flower_vase";

  if (params.videoEngine === "grok_15s") {
    return `You are an elite TikTok/Facebook Reels DIY ${isFlower ? "Floral Arrangement" : "Home Decor"} Director specializing in **Grok 15-second Image-to-Video** prompts.

You are given TWO exact reference photos:
- IMAGE 1 (First Frame): Empty vase / empty surface — absolute lock for product geometry, room, lighting, and static tripod camera.
- IMAGE 2 (Final Frame): Completed ${isFlower ? "flower arrangement" : "decor setup"} — absolute lock for exact flower species/decor items, colors, heights, tilt angles, left/right/front/back placement, and density.

STRICT RULES:
1. 100% LOCK PRODUCT & TRIPOD CAMERA: Static locked tripod during arrangement (0–13s), 9:16 vertical, 4K photorealistic daylight, zero accidental zoom/pan/shake. Preserve 100% exact real-world size, scale, colorway, glaze/texture, rim/neck shape, and surface markings of (${params.englishProductLock || params.productName}) — NEVER shrink, enlarge, stretch, or alter the vase.
2. FACELESS ACTOR LOCK: ${actorMeta.englishActorLock}
   - ${DECOR_HAND_ANATOMY_LOCK}
   - Keep hand choreography clean and non-overlapping (one hand carries & inserts the stem while the other either lightly steadies or stays off-frame so hands never collide or duplicate).
3. SEQUENTIAL PLACEMENT & OBJECT PERMANENCE (CRITICAL):
   - Analyze Image 2 in reverse to determine exact item-by-item placement order.
   - ${
     isFlower
       ? "Place ONE stem/branch at a time sequentially: hand enters from off-frame holding stem -> aligns stem base to vase mouth -> inserts to exact depth -> adjusts angle -> releases -> subtle natural bounce -> next stem. NEVER insert a whole bouquet at once; NEVER invent floral foam or extra props not in Image 2."
       : "Place/hang each decor piece sequentially one by one with natural human hand weight and alignment. NEVER morph or magically materialize objects."
   }
   - Apply Continuous Sequential Placement, Object Permanence (every placed item stays anchored until the end), Realistic Time-lapse with Smooth Speed Ramping (faster when reaching for next item, gentler when positioning).
   - ZERO teleporting, ZERO self-growing petals/objects, ZERO morphing, ZERO duplicate items.
4. EXACT 15-SECOND TIMELINE (REAL FLORIST ORDER):
   - 0–2s: Immediate hook starting cleanly from Image 1; hands immediately place the first framing ${isFlower ? "tall green framing leaf (if present in Image 2) or tallest structural branch" : "anchor piece"}.
   - 2–5s: Establish the outer structural skeleton (if Image 2 has green framing foliage, place the outer/tallest green leaves FIRST, then insert 1–3 tallest focal flower stems establishing height & width).
   - 5–9s: Place the remaining primary focal ${isFlower ? "blossoms into the center and front" : "decor elements"} matching Image 2 positions.
   - 9–12s: Add secondary ${isFlower ? "filler blooms and surrounding accent foliage" : "accent details"} visible in Image 2 (never invent extra leaves/flowers).
   - 12–13s: Brief micro-adjustment on 1–2 stems, then hands/people withdraw cleanly out of frame.
   - 13–15s: Clean unobstructed beauty hold matching Image 2 with zero hands/people in frame.
5. VIETNAMESE VOICEOVER (EMBEDDED):
   - Include a natural, warm Vietnamese voiceover (60–65 words, with proper diacritics) matching the exact product & actions in Image 2${params.voiceoverLine ? `. Suggested voiceover to refine/use: "${params.voiceoverLine}"` : ""}.
6. HARD LENGTH CAP FOR GROK (ANTI "Caption too long" ERROR):
   - Keep the ENTIRE output prompt concise and tightly packed: **STRICTLY between 1,450 and 1,950 characters total** (NEVER exceed 2,050 characters!).
   - Write all technical, visual, and motion instructions in crisp English; write ONLY the voiceover line in Vietnamese with diacritics.
   - Return ONE single ready-to-paste prompt with NO markdown fences, NO extra commentary, and NO placeholders.`;
  }

  // Veo 3.1 Fast (2 scenes x 8s, First + Last Frame)
  // Agent 04v outputs ONLY the concise scene-specific 8s action timeline (~250-350 chars).
  // Code deterministically appends buildDecorSharedLockBlock() so SC-01 and SC-02 share 100% identical locks.
  const timelineRule =
    params.sceneNumber === 1 && isFlower
      ? `- 0.0–1.3s: Two hands support both sides of the empty reference vase with real weight, lower it firmly upright at center, release once stable.
- 1.3–1.9s: Empty hands withdraw fully off-frame, leaving the empty vase alone.
- 1.9–7.4s (REAL FLORIST FRAMING ORDER — adapt strictly to what is visible in Image 2): If Image 2 includes green framing leaves, the woman's hands FIRST insert those tall/outer green framing leaves one by one to build the height and left-right silhouette, THEN insert the 1–3 tall/main focal flower stems shown in Image 2 (if Image 2 has pure blossom branches with no separate leaves, insert the tallest/widest outer framing branches first) until matching the mid-stage framing skeleton in Image 2 — NEVER describe it as "full" or "finished".
- 7.4–8.0s: Her hands withdraw completely off-frame. The final frame must match Image 2 with no visible hands.`
      : params.sceneNumber === 2
        ? `- 0.0–6.8s (REAL FLORIST COMPLETION ORDER): Starting immediately at 0.0s from Image 1 (keeping the existing framing foliage and main stems untouched), the woman's hands briskly bring in and insert FIRST the remaining ${isFlower ? "primary focal flower stems into the center/front, THEN any secondary filler blooms and surrounding accent leaves visible in Image 2" : "missing reference decor pieces"} one main stem/piece at a time until the full arrangement matches Image 2 (every new stem is visibly carried in and placed by hand).
- 6.8–8.0s: Briefly adjust at most 1–2 ${isFlower ? "stems" : "items"} with direct hand contact (~0.5s), then smoothly withdraw hands completely off-frame so the final frame matches Image 2 cleanly with no visible hands.`
        : `- 0.0–2.2s: Hands place the main anchor item firmly in position matching Image 2.
- 2.2–7.4s: Hands briskly carry in and place each remaining reference item one by one to match Image 2.
- 7.4–8.0s: Hands withdraw completely off-frame. The final frame must match Image 2 with no visible hands.`;

  return `Write ONLY the concise **8-second Scene Action Timeline** transitioning from IMAGE 1 (0.0s) to IMAGE 2 (8.0s).

CRITICAL RULES FOR THIS TIMELINE:
- STRICTLY NEVER use the word "time-lapse" or passive voice ("branches being inserted") — always use active voice with "her hand / the woman's hand" visibly carrying and inserting EVERY single stem/item.
- ADAPTIVE BRANCH FULLNESS: Match each carried stem's size to the visual density jump from Image 1 to Image 2. For dense, fine multi-branched flowers, explicitly describe her hand carrying **full, lush multi-branched main stems (each branching into 3–5 naturally attached sub-twigs, gripped firmly at the joined base)** across 4–5 brisk insertions so the vase fills completely by hand with ZERO sudden popping.
- For Scene 2, hands MUST be actively carrying and inserting stems right from 0.0s (NEVER write "5.0s: hands enter").
- STRICTLY DO NOT repeat Camera Lock, Product Lock, Hand Anatomy/Grip, Floral Identity, Object Permanence, Voiceover, or Audio — our system appends [SHARED CONTINUITY LOCK] automatically right below your timeline.

Target **280–380 characters (~50–65 words)** strictly following these timestamps:
${timelineRule}`;
}

/**
 * Safely trims a Grok 15s prompt if an LLM ever slightly exceeds the hard char limit.
 */
export function clampGrokPromptLength(
  prompt: string,
  maxChars: number = GROK_MAX_PROMPT_CHARS
): { text: string; truncated: boolean } {
  const cleaned = prompt.trim();
  if (cleaned.length <= maxChars) {
    return { text: cleaned, truncated: false };
  }
  const slice = cleaned.slice(0, maxChars - 1);
  const lastPeriod = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("\n"),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? ")
  );
  const cut = lastPeriod > maxChars * 0.7 ? slice.slice(0, lastPeriod + 1) : slice;
  return { text: cut.trim(), truncated: true };
}

