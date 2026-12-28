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
  "Same consistent off-screen Vietnamese female narrator (22-25yo, warm, sweet, gentle, clear Northern Vietnamese accent, soft intimate home-decor storytelling tone, relaxed natural cadence, identical vocal timbre and pitch across both scenes, clean close-mic studio clarity, zero background music).";

/**
 * Strict Hand Anatomy, 2-Hand Ceiling & Off-Frame Fetch Lock for Veo 3.1 / Grok.
 * Prevents 3-hand glitches, deformed fingers/wrists, inverted thumbs, and magic in-frame stem spawning.
 */
export const DECOR_HAND_ANATOMY_LOCK =
  "STRICT HAND ANATOMY & PHYSICS LOCK: Maximum TWO hands total in frame at any moment (strictly 1 left hand + 1 right hand of one single person — NEVER 3 hands, NEVER extra wrists). Anatomically accurate 5 fingers per hand, natural thumb-inward grip orientation, natural wrist angles entering cleanly from lower-side edges (NEVER fused/extra fingers, NEVER backward thumbs, NEVER twisted wrists). STRICT OFF-FRAME FETCH: An empty visible hand NEVER magically spawns or materializes a stem/object in mid-air; it must fully exit the frame edge first before re-entering carrying the next single item.";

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
  const themeVi =
    params.decorThemeNote?.trim() ||
    DECOR_SUB_NICHES[params.subNiche].defaultThemePlaceholderVi.replace(/^VD:\s*/i, "");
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
        return {
          vi: `Tạo 1 ảnh thành phẩm cắm hoa từ 2 ảnh tham chiếu: giữ nguyên 100% chiếc bình "${params.productName}" ở ảnh bên trái và tái hiện đúng dáng cắm hoa ở ảnh bên phải (${themeVi}).
• KHÓA BÌNH GỐC 100%: giữ nguyên tuyệt đối kích thước thực tế, tỷ lệ cao/rộng, sắc men, màu sắc, đường vân/họa tiết, miệng bình và cổ bình đúng như ảnh gốc — tuyệt đối không thu nhỏ, phóng to hay biến dạng bình.
• ƯU TIÊN CAO NHẤT — CHE KÍN LÒNG MIỆNG BÌNH: đặt gốc cụm hoa thấp ngay trong miệng bình, xếp lá chân hoa sát vành phủ kín toàn bộ lòng bình, chỉ lộ viền gốm mảnh phía trước. Không lộ lòng bình bên trong, không lộ xốp/vật liệu cố định.
• BỐI CẢNH: ${room.labelVi}. Ảnh dọc 9:16, 4K chân thực như chụp thật, máy đặt chính diện ngang tầm miệng bình, lấy trọn đáy bình đến ngọn hoa cao nhất. Không chữ, không logo, không watermark.`,
          en: `Create a photorealistic 9:16 4K finished floral arrangement photograph combining two reference images: preserve 100% of the exact vase from Reference Image 1 (${productLock}) and faithfully recreate the exact floral arrangement silhouette, branch angles, foliage layering, and colors from Reference Image 2 (${themeVi}). HIGHEST PRIORITY — CONCEAL VASE OPENING: seat flower stems deep inside the rim and tuck base leaves neatly along the rim edge so the interior mouth is completely covered, leaving only a thin clean rim edge visible with zero exposed foam, stem bases, or hollow gaps. ENVIRONMENT: ${room.englishEnvPrompt} Straight-on eye-level tripod framing capturing the entire vase base to the highest blossom tip with breathing room. Zero text, zero logos, zero UI overlays.`,
        };
      }

      if (params.flowerStyleMode === "tet_altar_pair") {
        return {
          vi: `Dựa trên ảnh bình "${params.productName}" tham chiếu, thiết kế bình hoa Tết nghệ thuật (${themeVi}) giữ nguyên 100% hình dáng, chất liệu, màu sắc bình gốc (cắm kín miệng bình, không lộ xốp).
• NHÂN BẢN ĐỐI XỨNG: đặt 2 bình hoa giống hệt nhau cân đối 2 bên bàn thờ gia tiên ngày Tết Việt Nam.
• BỐI CẢNH: bàn thờ gỗ sang trọng kèm mâm ngũ quả, bát hương, đỉnh đồng, ánh sáng tự nhiên kết hợp ánh vàng ấm áp, trang nghiêm nhưng không che khuất 2 bình hoa.
• Ảnh dọc 9:16, 4K siêu chân thực, góc máy chính diện bao quát bàn thờ. Không người, không chữ, không watermark.`,
          en: `Using the uploaded vase (${productLock}), design a balanced festive Vietnamese Tet floral arrangement (${themeVi}) keeping 100% of the original vase shape, glaze, and pattern with base foliage neatly concealing the rim. DUPLICATE SYMMETRICALLY: place two identical finished flower vases symmetrically on the left and right sides of a dignified Vietnamese Lunar New Year ancestral altar with a five-fruit tray, bronze incense burner, and warm ambient golden light mixed with soft natural daylight. Keep both vases unobstructed as the main focal point. Vertical 9:16, 4K photorealistic straight-on tripod shot, zero people, zero text, zero watermark.`,
        };
      }

      // Default: auto_from_vase
      return {
        vi: `Bạn là chuyên gia cắm hoa và nhiếp ảnh nội thất. Dựa trên ảnh chiếc bình "${params.productName}" đính kèm, hãy tự thiết kế một bình hoa nghệ thuật thật sang trọng (${themeVi}) hợp với dáng, màu và kích thước bình.
• KHÓA BÌNH 100%: giữ nguyên tuyệt đối kích thước thực tế, tỷ lệ cao/rộng, hình dáng miệng/cổ/thân bình, màu sắc, sắc men và mọi đặc điểm/họa tiết trên bình gốc (không phóng to, thu nhỏ hay biến đổi bình). Che kín lòng miệng bình tự nhiên bằng lá chân hoa, không lộ xốp.
• BỐI CẢNH: ${room.labelVi}. Ảnh dọc 9:16, 4K siêu nét, ánh sáng ban ngày tự nhiên, góc máy chính diện ngang tầm bình lấy trọn từ đáy bình tới ngọn hoa. Không chữ, không logo, không watermark.`,
        en: `Act as an editorial floral designer and interior photographer. Using the exact vase in the uploaded reference (${productLock}), design an exquisite, balanced modern floral arrangement (${themeVi}) scaled harmoniously to the vase. LOCK VASE 100%: preserve exact silhouette, rim shape, surface texture, and colorway. Tuck base foliage neatly around the rim to conceal the inner opening with zero exposed foam. ENVIRONMENT: ${room.englishEnvPrompt} Vertical 9:16, 4K photorealistic straight-on tripod framing showing the complete vase base to top blossoms with natural daylight. Zero text, zero logos, zero watermark.`,
      };
    }

    // Other 3 decor niches (tet_table_tray, wall_room_makeover, kitchen_desk_cafe)
    return {
      vi: `Tạo ảnh 9:16 thành phẩm decor hoàn chỉnh sử dụng đúng sản phẩm "${params.productName}" từ ảnh tham chiếu kết hợp ${themeVi}.
• KHÓA SẢN PHẨM 100%: giữ đúng hình dáng, chất liệu, màu sắc, tỷ lệ sản phẩm gốc; tuyệt đối không tự thêm chữ tiếng Việt nhỏ dễ bị méo.
• BỐI CẢNH: ${room.labelVi}. Bố cục gọn đẹp, ánh sáng ban ngày tự nhiên, góc máy tripod chính diện rõ toàn bộ khu vực decor. 4K chân thực như ảnh chụp thật, không người, không chữ quảng cáo, không watermark.`,
      en: `Create a photorealistic 9:16 4K interior styling photograph showcasing the exact uploaded product (${productLock}) styled harmoniously with ${themeVi}. LOCK PRODUCT 100%: preserve exact geometry, material finish, colors, and real-world proportions; avoid tiny illegible Vietnamese text or clutter. ENVIRONMENT: ${room.englishEnvPrompt} Straight-on locked tripod composition showing the complete styled scene cleanly with natural daylight and realistic contact shadows. Zero people, zero text overlays, zero logos, zero watermarks.`,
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
        labelVi: "Ảnh 2 · Bình cắm 50% khung hoa (Xóa bớt từ Ảnh 3)",
        promptVi: `Đính kèm Ảnh 3 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa bớt 50%:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn và chiếc bình gốc (giữ đúng tuyệt đối kích thước, màu sắc, sắc men và đặc điểm của bình). Chỉ giữ lại khoảng 45–50% các cành hoa khung chính định hình chiều cao và độ xòe, xóa toàn bộ hoa phụ, cành điểm nhấn và lớp lá đệm xung quanh để trông như đang cắm dở giữa chừng."`,
        promptEn: `Using the attached Finished Photo (Slot 3), preserve 100% of the exact tripod camera angle, lighting, tabletop, and the EXACT original vase (identical real-world size, scale, colorway, glaze, and surface details). Keep only ~45-50% of the main structural flower stems establishing height and width, cleanly removing secondary filler blooms, accent stems, and outer foliage to depict an authentic mid-arrangement progress state.`,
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
4. EXACT 15-SECOND TIMELINE:
   - 0–2s: Immediate hook starting cleanly from Image 1, hands/people immediately place the first anchor piece.
   - 2–5s: Establish main structural frame (height, width, silhouette matching Image 2).
   - 5–9s: Place primary focal ${isFlower ? "blossoms/stems" : "decor elements"} into exact Image 2 positions.
   - 9–12s: Fill supporting ${isFlower ? "foliage, secondary stems, and rim-covering base leaves" : "secondary accents and balance details"} matching Image 2.
   - 12–13s: Final micro-adjustment, then hands/people withdraw cleanly out of frame.
   - 13–15s: Artistic cinematic beauty reveal with zero hands/people — transition smoothly from static tripod into a silky slow editorial push-in / subtle 5–8° gentle orbital arc letting soft daylight shimmer across the vase glaze and petals while preserving 100% exact vase scale and geometry matching Image 2.
5. VIETNAMESE VOICEOVER (EMBEDDED):
   - Include a natural, warm Vietnamese voiceover (60–65 words, with proper diacritics) matching the exact product & actions in Image 2${params.voiceoverLine ? `. Suggested voiceover to refine/use: "${params.voiceoverLine}"` : ""}.
6. HARD LENGTH CAP FOR GROK (ANTI "Caption too long" ERROR):
   - Keep the ENTIRE output prompt concise and tightly packed: **STRICTLY between 1,450 and 1,950 characters total** (NEVER exceed 2,050 characters!).
   - Write all technical, visual, and motion instructions in crisp English; write ONLY the voiceover line in Vietnamese with diacritics.
   - Return ONE single ready-to-paste prompt with NO markdown fences, NO extra commentary, and NO placeholders.`;
  }

  // Veo 3.1 Fast (2 scenes x 8s, First + Last Frame)
  const sceneRoleNote =
    params.sceneNumber === 1
      ? isFlower
        ? "SCENE 1 (8s · Bare Table -> Empty Vase Placed -> Empty Hands Withdraw Off-Frame -> Re-enter With Stems -> 50% Main Frame): Starts from Image 1 (bare tabletop) and ends cleanly on Image 2 (vase at center with ~50% primary structural stems). CRITICAL PHYSICAL CONTINUITY RULE: (1) Place the EMPTY vase down (0.0–1.4s), (2) BOTH empty hands MUST release the vase and withdraw COMPLETELY off-frame leaving the empty vase alone for ~0.3s (1.4–2.1s), (3) ONLY THEN re-enter from outside the frame holding the first flower stem (2.1s+). STRICTLY FORBIDDEN: NEVER spawn or materialize a flower stem directly inside a hand that just placed the vase without leaving the frame first!"
        : "SCENE 1 (8s · Empty Space -> Half-Done Setup): Starts from Image 1 (empty table/wall) and ends cleanly on Image 2 (main anchor product placed/hung accurately in position with fast, crisp pacing; hands must withdraw off-frame to pick up each new item from outside the shot)."
      : isFlower
        ? "SCENE 2 (8s · 50% Main Frame -> 100% Completed Arrangement + Cinematic Reveal): Starts from Image 1 (vase with 50% primary frame) and ends cleanly on Image 2 (full 100% finished arrangement). Insert remaining focal blooms, filler stems, and rim-covering base leaves one-by-one (0.0–5.8s), withdraw hands cleanly (5.8–6.5s), then perform a silky editorial beauty camera reveal (6.5–8.0s)."
        : "SCENE 2 (8s · Half-Done -> Completed Decor + Cinematic Reveal): Starts from Image 1 (half-finished setup) and ends cleanly on Image 2 (fully styled final decor). Add remaining accessories smoothly one-by-one (0.0–5.8s), withdraw cleanly (5.8–6.5s), then perform a silky editorial beauty camera reveal (6.5–8.0s).";

  const timelineRule =
    params.sceneNumber === 1 && isFlower
      ? `4. EXACT 8-SECOND TIMELINE (STRICT OFF-FRAME HAND RESET — ZERO MAGIC SPAWNING):
   - 0.0–1.4s: Starting strictly from Image 1 (bare tabletop), hands enter from off-frame carrying the completely EMPTY vase and set it swiftly, crisply onto the exact center spot matching Image 2 (natural speed, ZERO slow-motion, ZERO flowers inside).
   - 1.4–2.1s (MANDATORY EMPTY-HAND WITHDRAWAL): Both empty hands immediately let go of the vase and withdraw COMPLETELY outside the frame edges, leaving the empty vase standing alone on the table for a crisp ~0.3s beat. NEVER materialize a stem inside a hand that is still in frame!
   - 2.1–4.8s: Hands RE-ENTER from outside the frame holding ONLY the tallest central anchor stem, align its base to the vase mouth, insert it cleanly, release, then reach back off-frame to fetch the next flanking stem one-by-one.
   - 4.8–7.6s: Repeat the strict physical cycle (reach off-frame -> enter holding 1 stem -> insert -> release -> reach off-frame) with Smooth Speed Ramping until the ~50% primary structural silhouette matches Image 2.
   - 7.6–8.0s: Hands release the final structural stem cleanly for a seamless cut into Scene 2.`
      : params.sceneNumber === 2
        ? `4. EXACT 8-SECOND TIMELINE (WITH ARTISTIC CINEMATIC REVEAL):
   - 0.0–3.5s: Starting strictly from Image 1 on a locked static tripod, hands sequentially insert focal blooms / remaining accent pieces one-by-one matching Image 2 positions.
   - 3.5–5.8s: ${isFlower ? "Tuck rim-covering base leaves and supporting foliage neatly around the vase opening so the inner rim is concealed, gently adjusting blossom angles." : "Add final balance details and align every piece cleanly matching Image 2."}
   - 5.8–6.5s: Hands/people withdraw cleanly and completely out of frame.
   - 6.5–8.0s (ARTISTIC BEAUTY REVEAL): Smoothly transition from static tripod into a silky, refined editorial slow push-in (subtle 6–10% macro zoom-in) combined with a gentle 5–8° graceful orbital arc/tilt so natural daylight softly highlights the vase glaze, surface texture, and delicate petals — keeping 100% exact vase scale, shape, and crisp focus with ZERO distortion.`
        : `4. EXACT 8-SECOND TIMELINE:
   - 0.0–2.5s: Start strictly from Image 1; hands/people briskly place the main anchor product in position (natural crisp pace, no slow-motion).
   - 2.5–6.5s: Sequentially add supporting elements matching Image 2 positions with Object Permanence.
   - 6.5–8.0s: Crisp settle matching Image 2, ready for seamless cut into Scene 2.`;

  return `You are an elite DIY ${isFlower ? "Floral Arrangement" : "Home Decor"} Director writing a **Google Flow / Veo 3.1 (8-second First+Last Frame)** Image-to-Video prompt.

You are given TWO exact reference photos:
- IMAGE 1 (Start Frame): Exact 0.0s state.
- IMAGE 2 (End Frame): Exact 8.0s target state.

${sceneRoleNote}

STRICT RULES:
1. 100% LOCK PRODUCT SCALE, COLOR & FEATURES: Preserve 100% exact real-world size, proportions, colorway, glaze/material finish, rim/neck silhouette, and every surface marking of (${params.englishProductLock || params.productName}) throughout all 8 seconds — NEVER resize, warp, recolor, or alter the product. Vertical 9:16, 4K photorealistic daylight. Keep camera strictly static locked tripod during all hand placement${params.sceneNumber === 2 ? " (0.0–6.5s), then perform the subtle silky editorial reveal (6.5–8.0s)" : ""}.
2. FACELESS ACTOR LOCK: ${actorMeta.englishActorLock}
   - ${DECOR_HAND_ANATOMY_LOCK}
   - Keep hand choreography clean and non-overlapping (one hand carries & inserts the stem while the other either lightly steadies or stays off-frame so hands never collide or duplicate).
3. PHYSICS & OBJECT PERMANENCE: Continuous Sequential Placement, Realistic Natural Physics, Smooth Speed Ramping. Every placed item remains stationary in its exact spot. ZERO morphing, ZERO teleporting, ZERO self-growing objects, ZERO hallucinated text.
${timelineRule}
5. AUDIO & OFF-SCREEN VIETNAMESE VOICEOVER (CONSISTENT WARM SWEET FEMALE VOICE ACROSS BOTH SCENES):
   - Include this exact voice anchor verbatim in the prompt so Scene 1 and Scene 2 share the identical narrator voice:
     [DECOR VOICE DNA LOCK]: ${DECOR_VOICE_DNA_LOCK}
   - Off-screen Vietnamese Voiceover (spoken smoothly from 0.3s to 7.4s, pure Vietnamese with full diacritics, ZERO abbreviations or English tokens): "${(params.voiceoverLine || "").trim() || (params.sceneNumber === 1 ? "Góc nhà đang trống mà đặt chiếc bình hoa này lên rồi cắm vài cành tạo dáng là nhìn sáng bừng luôn." : "Cắm thêm vài cành điểm nhấn và xếp lá che kín miệng bình là xong ngay một góc cực sang, link bình hoa mình để dưới bình luận nhé.")}"
   - Mix gently over soft natural ambient room tone + subtle realistic foley (gentle ceramic placement, crisp stem/leaf rustle, soft cloth/decor touch). Strictly ZERO background music so the sweet Vietnamese voice stays crystal clear.
6. OUTPUT: Concise, production-ready English prompt (210–290 words) with the exact [DECOR VOICE DNA LOCK] and verbatim Vietnamese voiceover line embedded inside.`;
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

