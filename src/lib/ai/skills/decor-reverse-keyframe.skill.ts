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
• KHÓA BÌNH GỐC: giữ chuẩn miệng bình, cổ bình, thân bình, chất liệu men, màu sắc và họa tiết gốc.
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
• KHÓA BÌNH 100%: giữ nguyên hình dáng, miệng bình, cổ bình, màu men và họa tiết bình gốc. Che kín lòng miệng bình tự nhiên bằng lá chân hoa, không lộ xốp.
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

  // Veo 2x8s uses 3 slots: [1: Empty Surface] -> [2: Mid / Empty Vase] -> [3: Final Finished]
  if (params.subNiche === "flower_vase") {
    // Mid-Anchor strategy: Create Slot 2 (Empty Vase) first -> derive Slot 3 (Final) & Slot 1 (Empty Table)
    return [
      {
        slotNumber: 1,
        role: "before",
        labelVi: "Ảnh 1 · Bàn trống (Xóa ngược từ Ảnh 2)",
        promptVi: `Đính kèm Ảnh 2 (Bình trống trên bàn) vào Gemini/Whisk và gõ lệnh xóa ngược:
"Giữ nguyên 100% góc máy, ánh sáng, mặt bàn và toàn bộ hậu cảnh căn phòng trong ảnh này. Chỉ xóa chiếc bình hoa để mặt bàn hoàn toàn trống sạch tự nhiên."`,
        promptEn: `Using the attached Mid-Anchor Photo (Slot 2), preserve 100% of the exact tripod camera angle, lighting, table surface, and room background. Cleanly remove the vase so the tabletop is completely bare and natural. Zero perspective shift.`,
        imageUrl: existingImageBySlot.get(1) ?? null,
      },
      {
        slotNumber: 2,
        role: "mid",
        labelVi: "Ảnh 2 · Bình trống trên bàn (Mỏ neo · Tạo trước)",
        promptVi: `Đính kèm ảnh sản phẩm "${params.productName}" gốc để khóa dáng bình 100%:
Đặt đúng chiếc bình trống (chưa có hoa) ngay giữa bàn trong bối cảnh ${room.labelVi}. Góc máy tripod chính diện ngang tầm miệng bình, chừa khoảng trống phía trên để cắm hoa cao. Ảnh dọc 9:16, 4K siêu chân thực, không người, không chữ.`,
        promptEn: `Using the exact uploaded vase (${productLock}), place the completely EMPTY vase centered on the table with generous headroom above the rim for tall flowers. ${room.englishEnvPrompt} Locked straight-on tripod shot, vertical 9:16, 4K photorealistic daylight. Zero people, zero text, zero watermark.`,
        imageUrl: existingImageBySlot.get(2) ?? null,
      },
      {
        slotNumber: 3,
        role: "after",
        labelVi: "Ảnh 3 · Thành phẩm cắm xong (Tạo từ Ảnh 2)",
        promptVi: `Đính kèm Ảnh 2 (Bình trống)${params.flowerStyleMode === "transfer_from_ref" ? " + Ảnh dáng hoa mẫu" : ""} để giữ nguyên 100% góc máy và chiếc bình:\n${finalPrompt.vi}`,
        promptEn: `Keep 100% of the exact room, table, lighting, camera angle, and vase from Slot 2 unchanged. ${finalPrompt.en}`,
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
1. 100% LOCK PRODUCT & TRIPOD CAMERA: Static locked tripod, 9:16 vertical, 4K photorealistic daylight, zero zoom/pan/shake. Preserve exact product (${params.englishProductLock || params.productName}).
2. FACELESS ACTOR LOCK: ${actorMeta.englishActorLock}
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
   - 13–15s: Unobstructed clean beauty hold matching Image 2 with zero hands/people in frame.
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
        ? "SCENE 1 (8s · Before -> Empty Vase): Starts from Image 1 (bare tabletop) and ends cleanly on Image 2 (exact empty vase centered and stabilized on the table, hands withdrawing smoothly)."
        : "SCENE 1 (8s · Empty Space -> Half-Done Setup): Starts from Image 1 (empty table/wall) and ends cleanly on Image 2 (main anchor product placed/hung accurately in position)."
      : isFlower
        ? "SCENE 2 (8s · Empty Vase -> Finished Arrangement): Starts from Image 1 (empty vase on table) and ends cleanly on Image 2 (full finished floral arrangement). Place stems sequentially one-by-one (Continuous Sequential Placement + Object Permanence + Smooth Speed Ramping), NEVER insert a whole bouquet at once, NEVER morph."
        : "SCENE 2 (8s · Half-Done -> Completed Decor): Starts from Image 1 (half-finished setup) and ends cleanly on Image 2 (fully styled final decor). Add remaining accessories smoothly one-by-one with Object Permanence.";

  return `You are an elite DIY ${isFlower ? "Floral Arrangement" : "Home Decor"} Director writing a **Google Flow / Veo 3.1 (8-second First+Last Frame)** Image-to-Video prompt.

You are given TWO exact reference photos:
- IMAGE 1 (Start Frame): Exact 0.0s state.
- IMAGE 2 (End Frame): Exact 8.0s target state.

${sceneRoleNote}

STRICT RULES:
1. 100% LOCK PRODUCT & TRIPOD CAMERA: Static locked tripod, 9:16 vertical, 4K photorealistic daylight, zero zoom/pan/shake. Preserve exact product (${params.englishProductLock || params.productName}).
2. FACELESS ACTOR LOCK: ${actorMeta.englishActorLock}
3. PHYSICS & OBJECT PERMANENCE: Continuous Sequential Placement, Realistic Natural Physics, Smooth Speed Ramping. Every placed item remains stationary in its exact spot. ZERO morphing, ZERO teleporting, ZERO self-growing objects, ZERO hallucinated text.
4. EXACT 8-SECOND TIMELINE:
   - 0.0–3.0s: Start strictly from Image 1; hands/people enter naturally and perform the first placement/anchor step.
   - 3.0–6.0s: Continue sequential placement/arrangement matching the exact visual geometry and positions visible in Image 2.
   - 6.0–8.0s: Gentle final touch, then hands/people withdraw cleanly out of frame by 6.8s, holding a crisp, unobstructed final reveal matching Image 2 through 8.0s.
5. AUDIO: Soft natural ambient room tone + subtle realistic foley (gentle ceramic placement, crisp stem/leaf rustle, soft cloth/decor touch). Zero background music, zero spoken dialogue (voiceover will be added separately via Edge TTS in CapCut).
6. OUTPUT: Concise, production-ready English prompt (180–260 words).`;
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

