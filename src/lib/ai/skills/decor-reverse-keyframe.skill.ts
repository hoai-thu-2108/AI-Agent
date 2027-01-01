import {
  DECOR_ACTOR_MODES,
  DECOR_ROOM_STYLES,
  DECOR_SUB_NICHES,
  normalizeDecorVideoEngine,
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
  "Same warm, friendly Northern Vietnamese female voice (22–25), natural everyday step-by-step home-tutorial tone (unhurried, conversational, not salesy), consistent timbre and cadence.";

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
  durationSec?: number;
}): string {
  const actorMeta =
    DECOR_ACTOR_MODES.find((a) => a.id === params.actorMode) ??
    DECOR_ACTOR_MODES[0];
  const isFlower = params.subNiche === "flower_vase";
  const isTray = params.subNiche === "tet_table_tray";
  const isTower = params.subNiche === "tet_tower_diy";

  const productLine = isFlower
    ? `Product: Preserve exact reference vase proportions, color, glaze, texture and rim; stationary after placement.`
    : isTower
      ? `Product: Preserve exact reference DIY Tet snack/beverage tower accessory set (mesh wrap, decorative fan, velvet flowers, branches, lucky cat, gold ingot, calligraphy tag, exact colorway & proportions) and keep the central snack box & beverage cans stationary throughout.`
      : `Product: Preserve exact reference product proportions, color, material, texture and details; stationary after placement.`;

  const identityLine = isFlower
    ? `Floral: Reference flowers, foliage and branch structure only. No invented materials.`
    : isTray || isTower
      ? `Items: Preserve exact reference item species, count, aesthetic shape, true scale, colors, and orientation from Image 2 immediately upon entry — zero invented props, resizing, morphing, or self-rotation.`
      : `Decor: Reference items, colors and materials only. No invented props.`;

  const permanenceLine = isFlower
    ? `Permanence: Every new stem must be visibly carried in and placed by her hand; preserve existing and inserted stems with no self-appearing, duplication, disappearance, teleportation or movement without hand contact.`
    : isTray || isTower
      ? `Permanence: Every accessory piece, mesh wrap, decorative fan, floral cluster, or accent is visibly carried and attached by hand at its exact final Image 2 scale and position; once placed, items stay firmly anchored with zero shifting, duplication, disappearance, or morphing.`
      : `Permanence: Every new item must be visibly carried in and placed by hand; preserve existing and placed items with no self-appearing, duplication, disappearance, teleportation or movement without hand contact.`;

  const handsLine =
    params.actorMode === "faceless_hands"
      ? isTray || isTower
        ? `Hands: ${actorMeta.englishActorLock} Strictly maximum TWO hands of one woman (one left, one right — NEVER a third hand). Brisk, smoothly accelerated real-time hand assembly placing/attaching one accessory layer at a time; withdraw both hands cleanly off-frame only at the end.`
        : `Hands: ${actorMeta.englishActorLock}. ${isFlower ? DECOR_HAND_ANATOMY_LOCK : "Enter/exit from right. One item per reach, firm physical grip, full empty-hand withdrawal between placements."}`
      : `Actor: ${actorMeta.englishActorLock}.`;

  const voiceLine = (params.voiceoverLine || "").trim();
  const dur = Math.max(3, Math.min(15, Math.round(params.durationSec || 8)));
  const voEnd = Math.max(1.8, Number((dur - 0.8).toFixed(1)));
  const voiceBlock = voiceLine
    ? `Voice: ${DECOR_VOICE_DNA_LOCK}\nVietnamese Voiceover (0.3s–${voEnd}s): "${voiceLine}"`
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
 * Cleanly splits a combined Vietnamese voiceover script across 2 or 3 scenes
 * at natural sentence boundaries so each scene gets its own distinct narration.
 */
export function splitDecorVoiceoverForScenes(
  fullScript: string,
  sceneNumber: number,
  totalScenes: number = 2
): string {
  const cleaned = fullScript.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (totalScenes <= 1) return cleaned;

  const idx = Math.max(0, Math.min(totalScenes - 1, sceneNumber - 1));
  const sentences = cleaned
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length >= totalScenes) {
    const chunkSize = Math.ceil(sentences.length / totalScenes);
    const start = idx * chunkSize;
    const end = idx === totalScenes - 1 ? sentences.length : start + chunkSize;
    return sentences.slice(start, end).join(" ");
  }

  const words = cleaned.split(/\s+/);
  if (words.length <= totalScenes * 4) return cleaned;
  const chunkW = Math.ceil(words.length / totalScenes);
  const startW = idx * chunkW;
  const endW = idx === totalScenes - 1 ? words.length : startW + chunkW;
  return words.slice(startW, endW).join(" ");
}

export function splitDecorVoiceoverForTwoScenes(
  fullScript: string,
  sceneNumber: number
): string {
  return splitDecorVoiceoverForScenes(fullScript, sceneNumber, 2);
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
  hasRefPhoto?: boolean;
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

    // Tet Table / Fruit Tray / Sweet Box with optional 2-image style transfer
    if (params.subNiche === "tet_table_tray") {
      const decorNoteVi = userThemeNote ? ` (${userThemeNote})` : "";
      const decorNoteEn = userThemeNote ? ` (${userThemeNote})` : "";
      if (params.hasRefPhoto) {
        return {
          vi: `Tạo 1 ảnh 9:16 thành phẩm mâm ngũ quả / khay mứt Tết từ 2 ảnh tham chiếu: giữ nguyên 100% chiếc khay/đĩa/đế "${params.productName}" ở ảnh bên trái và tái hiện CHÍNH XÁC 100% dáng bày mâm, loại hoa quả/bánh mứt, màu sắc và phụ kiện trang trí ở ảnh bên phải${decorNoteVi}.
• KHÓA KHAY/ĐẾ GỐC 100%: giữ đúng kích thước, tỷ lệ, chất liệu, màu sắc và hoa văn của chiếc khay/đĩa gốc — tuyệt đối không thay đổi hay biến dạng khay.
• BỐI CẢNH & KHOẢNG CÁCH MÁY: ${room.labelVi} (nền Tết ấm áp xóa phông nhẹ với cành đào/mai mờ). Máy tripod đặt chính diện ngang tầm khay ở khoảng cách trung-rộng (~1.2–1.5m), lấy trọn toàn bộ khay và đỉnh mâm có khoảng thoáng xung quanh. 4K chân thực, không người, không chữ quảng cáo, không watermark.`,
          en: `Create a photorealistic 9:16 4K finished Vietnamese Tet fruit platter / sweet tray photograph combining two reference images: preserve 100% of the exact tray/bowl/base from Reference Image 1 (${productLock}) and faithfully recreate ONLY the exact arrangement silhouette, fruits/treats, floral accents, and layering shown in Reference Image 2${decorNoteEn}. LOCK TRAY 100%: keep identical proportions, colorway, glaze/material, and rim details. ENVIRONMENT: ${room.englishEnvPrompt} Softly blurred bright festive Tet backdrop (subtle pink peach / yellow apricot blossoms). Straight-on eye-level medium-wide tripod shot (~1.2–1.5m distance) with comfortable breathing room around the tray and top accents. Zero people, zero UI overlays, zero watermark.`,
        };
      }
      return {
        vi: `Tạo ảnh 9:16 thành phẩm bày mâm ngũ quả / khay mứt Tết hoàn chỉnh trên đúng chiếc "${params.productName}" từ ảnh tham chiếu${decorNoteVi}.
• KHÓA KHAY/ĐẾ 100%: giữ nguyên kích thước, hình dáng, chất liệu, màu sắc và họa tiết chiếc khay/đĩa gốc.
• BỐI CẢNH: ${room.labelVi} (phông nền Tết sáng đẹp xóa phông nhẹ). Góc máy tripod chính diện trung-rộng (~1.2–1.5m) lấy trọn khay & toàn bộ mâm bày trí. 4K chân thực như chụp thật, không người, không chữ quảng cáo, không watermark.`,
        en: `Create a photorealistic 9:16 4K finished Vietnamese Tet fruit platter / sweet tray photograph styled on the exact uploaded tray/base (${productLock})${decorNoteEn}. LOCK TRAY 100%: preserve exact proportions, material finish, colorway, and rim silhouette. ENVIRONMENT: ${room.englishEnvPrompt} Softly blurred festive Tet backdrop. Straight-on locked medium-wide tripod shot (~1.2–1.5m) with comfortable margin around edges. Zero people, zero logos, zero watermark.`,
      };
    }

    // Tet DIY Snack / Beverage Tower Accessory Set (with optional 2-image desired silhouette reference)
    if (params.subNiche === "tet_tower_diy") {
      const decorNoteVi = userThemeNote ? ` (${userThemeNote})` : "";
      const decorNoteEn = userThemeNote ? ` (${userThemeNote})` : "";
      if (params.hasRefPhoto) {
        return {
          vi: `Tạo 1 ảnh 9:16 thành phẩm tháp bánh kẹo / nước ngọt Tết hoàn chỉnh từ 2 ảnh tham chiếu: giữ nguyên 100% đúng màu sắc, chất liệu và từng món phụ kiện trong set "${params.productName}" ở ảnh bên trái (quạt, hoa nhung, lưới tuyết, cành hoa, mèo thần tài, liễn, đế...) và tái hiện CHÍNH XÁC 100% dáng tháp, bố cục xếp tầng và tỷ lệ ở ảnh dáng mẫu bên phải${decorNoteVi}.
• KHÓA SET PHỤ KIỆN 100%: giữ chuẩn sắc màu, họa tiết và kiểu dáng của toàn bộ phụ kiện gốc — tuyệt đối không đổi màu hay làm biến dạng phụ kiện; giữ chữ/logo gọn gàng tự nhiên.
• BỐI CẢNH & KHOẢNG CÁCH MÁY: ${room.labelVi} (nền Tết ấm áp xóa phông nhẹ). Máy tripod đặt chính diện ngang tầm tháp ở khoảng cách trung-rộng (~1.2–1.5m), lấy trọn toàn bộ tháp từ đế tới đỉnh quạt có khoảng thoáng xung quanh. 4K chân thực, không người, không chữ quảng cáo, không watermark.`,
          en: `Create a photorealistic 9:16 4K finished Vietnamese Tet DIY snack and beverage gift tower photograph combining two reference images: preserve 100% of the exact decorative accessory set, colorway, and materials from Reference Image 1 (${productLock} — decorative fan, velvet blooms, snow mesh wrap, branches, lucky cat, ornaments, base) and faithfully recreate the exact tower silhouette, tiered stacking layout, and proportions shown in Reference Image 2${decorNoteEn}. LOCK ACCESSORIES 100%: keep identical colors, textures, and proportions with crisp, clean details. ENVIRONMENT: ${room.englishEnvPrompt} Softly blurred warm festive Tet backdrop. Straight-on eye-level medium-wide tripod shot (~1.2–1.5m distance) showing the full tower from base to top fan with comfortable breathing room around all edges. Zero people, zero UI overlays, zero watermark.`,
        };
      }
      return {
        vi: `Tạo ảnh 9:16 thành phẩm tháp bánh kẹo / nước ngọt Tết hoàn chỉnh giữ nguyên 100% đúng mẫu tháp và toàn bộ set phụ kiện "${params.productName}" từ ảnh tham chiếu${decorNoteVi}.
• KHÓA THÁP & PHỤ KIỆN 100%: giữ nguyên đúng màu sắc, hình dáng, vị trí quạt, hoa nhung, lưới tuyết, phụ kiện và cụm bánh/lon nước như ảnh gốc; tuyệt đối không làm biến dạng phụ kiện.
• BỐI CẢNH: ${room.labelVi} (nền Tết ấm áp xóa phông nhẹ). Góc máy tripod chính diện trung-rộng (~1.2–1.5m) lấy trọn toàn bộ tháp có khoảng thoáng xung quanh. 4K chân thực như chụp thật, không người, không chữ quảng cáo, không watermark.`,
        en: `Create a photorealistic 9:16 4K finished Vietnamese Tet DIY snack and beverage gift tower photograph preserving 100% of the exact tower and all decorative accessories from the uploaded reference (${productLock})${decorNoteEn}. LOCK TOWER & ACCESSORIES 100%: preserve exact colorway, fan, velvet flowers, snow mesh wrap, ornaments, and central cans/snack box proportions. ENVIRONMENT: ${room.englishEnvPrompt} Softly blurred warm festive Tet backdrop. Straight-on locked medium-wide tripod shot (~1.2–1.5m) showing the full tower with comfortable margin around edges. Zero people, zero logos, zero watermark.`,
      };
    }

    // Other 2 decor niches (wall_room_makeover, kitchen_desk_cafe)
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
  const engine = normalizeDecorVideoEngine(params.videoEngine);

  // 2-slot engines: Gemini 10s OR Veo 1x8s ([1: Empty Vase/Tray] -> [2: Final Finished])
  if (engine === "gemini_10s" || engine === "veo_1x8s") {
    if (params.subNiche === "flower_vase") {
      return [
        {
          slotNumber: 1,
          role: "before",
          labelVi: "Ảnh 1 · Bình trống (First Frame)",
          promptVi: `Đính kèm Ảnh 2 (Thành phẩm) hoặc ảnh bình "${params.productName}" gốc:
Giữ nguyên 100% góc máy tripod chính diện, ánh sáng, mặt bàn, hậu cảnh và chiếc bình gốc (${params.productName}). Xóa sạch toàn bộ hoa lá để chiếc bình hoàn toàn trống sạch đứng giữa bàn trong bối cảnh ${room.labelVi}. Ảnh dọc 9:16, 4K siêu thật, không người, không chữ.`,
          promptEn: `Using Slot 2 (or exact uploaded vase ${productLock}), keep 100% of the exact tripod angle, lighting, tabletop, and background. Place the completely EMPTY vase centered on the table with ZERO flowers, stems, or foliage inside. Vertical 9:16 4K photorealistic daylight, zero people, zero text.`,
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

    if (params.subNiche === "tet_table_tray") {
      return [
        {
          slotNumber: 1,
          role: "before",
          labelVi: "Ảnh 1 · Khay / Đĩa trống (Xóa ngược từ Ảnh 2)",
          promptVi: `Đính kèm Ảnh 2 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa ngược:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn, hậu cảnh và chiếc khay/đĩa/đế gốc (${params.productName}) ở giữa bàn. Chỉ xóa sạch toàn bộ hoa quả, bánh mứt, hoa trang trí và xốp phía trên để chiếc khay/đĩa hoàn toàn trống sạch tự nhiên. Không thay đổi phối cảnh."`,
          promptEn: `Using the attached Finished Photo (Slot 2), preserve 100% of the exact tripod camera angle, lighting, tabletop, background, and the exact tray/bowl/base (${productLock}) centered on the table. Cleanly remove all fruits, sweets, flowers, and foam on top so the tray/base sits completely empty and clean. Zero camera shift.`,
          imageUrl: existingImageBySlot.get(1) ?? null,
        },
        {
          slotNumber: 2,
          role: "after",
          labelVi: "Ảnh 2 · Mâm / Khay thành phẩm 100% (Tạo trước)",
          promptVi: finalPrompt.vi,
          promptEn: finalPrompt.en,
          imageUrl: existingImageBySlot.get(2) ?? null,
        },
      ];
    }

    if (params.subNiche === "tet_tower_diy") {
      return [
        {
          slotNumber: 1,
          role: "before",
          labelVi: "Ảnh 1 · Tháp bánh / nước trần chưa gắn phụ kiện (Xóa ngược từ Ảnh 2)",
          promptVi: `Đính kèm Ảnh 2 (Thành phẩm) vào Gemini/Whisk và gõ lệnh xóa ngược:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn, hậu cảnh và phần đế + cụm hộp bánh/lon nước ngọt trần ở chính giữa bàn. Xóa sạch toàn bộ set phụ kiện trang trí xung quanh (lưới tuyết, quạt, hoa nhung, cành hoa, mèo thần tài, thỏi vàng, liễn chữ, nơ) để chỉ còn cụm bánh/lon nước trần đặt gọn trên đế sạch sẽ. Không thay đổi phối cảnh."`,
          promptEn: `Using the attached Finished Photo (Slot 2), preserve 100% of the exact tripod camera angle, lighting, tabletop, background, and keep ONLY the bare undecorated base and central snack box / beverage cans standing cleanly in the exact same center position. Cleanly remove all DIY decorative accessories (snow mesh wrap, decorative fan, velvet flowers, blossom branches, lucky cat, gold ingot, hanging banner, ribbons) so only the plain undecorated cans/box remain on the clean base. Zero camera shift.`,
          imageUrl: existingImageBySlot.get(1) ?? null,
        },
        {
          slotNumber: 2,
          role: "after",
          labelVi: "Ảnh 2 · Tháp bánh kẹo Tết thành phẩm 100% (Tạo trước)",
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

  // Veo 4-Scene Storyboard (5 slots: 1 Empty Vase -> 2 Foam Placed -> 3 Foliage Frame -> 4 Focal Blooms -> 5 Final 100%)
  if (engine === "veo_4_storyboard") {
    if (params.subNiche === "flower_vase") {
      return [
        {
          slotNumber: 1,
          role: "before",
          labelVi: "Ảnh 1 · Bình trống (Xóa ngược từ Ảnh 5)",
          promptVi: `Đính kèm Ảnh 5 (Thành phẩm) vào Gemini/Whisk:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn và chiếc bình gốc (${params.productName}). Xóa sạch toàn bộ hoa, lá và xốp để chiếc bình hoàn toàn trống sạch đứng ngay giữa bàn."`,
          promptEn: `Using Slot 5 (Finished Photo), preserve 100% exact tripod camera angle, lighting, tabletop, and original vase (${productLock}). Cleanly remove all flowers, foliage, and floral foam so the completely empty vase stands cleanly centered.`,
          imageUrl: existingImageBySlot.get(1) ?? null,
        },
        {
          slotNumber: 2,
          role: "mid",
          labelVi: "Ảnh 2 · Bình đã đặt xốp xanh (Xóa ngược từ Ảnh 5)",
          promptVi: `Đính kèm Ảnh 5 (Thành phẩm) vào Gemini/Whisk:
"Giữ nguyên 100% góc máy tripod, ánh sáng, mặt bàn và chiếc bình gốc. Xóa sạch toàn bộ hoa và lá, chỉ đặt gọn một cục xốp cắm hoa màu xanh ẩm khớp vừa vặn vào miệng bình (nhô nhẹ ~2-3cm trên vành bình để chuẩn bị cắm)."`,
          promptEn: `Using Slot 5, preserve 100% exact tripod framing, lighting, tabletop, and original vase. Remove all flowers and foliage, placing ONLY a neatly trimmed wet green floral foam block seated snugly in the vase mouth (~2-3cm above the rim, ready for stems).`,
          imageUrl: existingImageBySlot.get(2) ?? null,
        },
        {
          slotNumber: 3,
          role: "mid2",
          labelVi: "Ảnh 3 · Đã cắm khung lá xanh (Xóa ngược từ Ảnh 5)",
          promptVi: `Đính kèm Ảnh 5 (Thành phẩm) vào Gemini/Whisk:
"Giữ nguyên 100% góc máy tripod, ánh sáng, chiếc bình và cục xốp ở miệng bình. Xóa sạch toàn bộ hoa chính, hoa phụ và lá chân mặt trước — CHỈ GIỮ LẠI bộ khung lá xanh định hình dài nhất ở ngoài cùng & đỉnh cao (như Ảnh 5) cắm chắc vào cục xốp."`,
          promptEn: `Using Slot 5, preserve 100% exact tripod framing, lighting, vase, and green floral foam block in the mouth. Remove ALL flowers and front base leaves — KEEP ONLY the tallest/outer green structural framing foliage skeleton in its exact Image 5 positions inserted into the foam.`,
          imageUrl: existingImageBySlot.get(3) ?? null,
        },
        {
          slotNumber: 4,
          role: "mid3",
          labelVi: "Ảnh 4 · Đã cắm hoa chính theo tầng (Xóa bớt từ Ảnh 5)",
          promptVi: `Đính kèm Ảnh 5 (Thành phẩm) vào Gemini/Whisk:
"Giữ nguyên 100% góc máy tripod, chiếc bình, khung lá xanh và toàn bộ các bông hoa chính theo tầng của Ảnh 5. Chỉ xóa lớp lá chân/lá đệm che miệng bình phía trước và hoa phụ nhỏ xung quanh để lộ rõ bước vừa cắm xong hoa chính."`,
          promptEn: `Using Slot 5, preserve 100% exact tripod framing, vase, green framing foliage, and all primary focal blooms in their exact Image 5 positions. Remove only the front rim-covering base leaves and surrounding small filler accents to depict the completed focal-flower step.`,
          imageUrl: existingImageBySlot.get(4) ?? null,
        },
        {
          slotNumber: 5,
          role: "after",
          labelVi: "Ảnh 5 · Thành phẩm hoàn chỉnh 100% (Tạo trước)",
          promptVi: finalPrompt.vi,
          promptEn: finalPrompt.en,
          imageUrl: existingImageBySlot.get(5) ?? null,
        },
      ];
    }

    return [
      {
        slotNumber: 1,
        role: "before",
        labelVi: "Ảnh 1 · Không gian trống (Xóa ngược từ Ảnh 5)",
        promptVi: `Đính kèm Ảnh 5 (Thành phẩm): "Giữ nguyên 100% góc máy, ánh sáng và nền. Xóa sạch toàn bộ đồ decor để mặt bàn/tường trống sạch."`,
        promptEn: `Using Slot 5, keep exact tripod framing and background. Remove all new decor items so the surface/wall is completely bare.`,
        imageUrl: existingImageBySlot.get(1) ?? null,
      },
      {
        slotNumber: 2,
        role: "mid",
        labelVi: "Ảnh 2 · Đặt món chính trung tâm (Xóa bớt từ Ảnh 5)",
        promptVi: `Đính kèm Ảnh 5: "Giữ nguyên góc máy & nền. Chỉ giữ sản phẩm chính (${params.productName}) ở vị trí trung tâm, xóa hết phụ kiện xung quanh."`,
        promptEn: `Using Slot 5, keep ONLY the main anchor product (${productLock}) in position and remove all surrounding accessories.`,
        imageUrl: existingImageBySlot.get(2) ?? null,
      },
      {
        slotNumber: 3,
        role: "mid2",
        labelVi: "Ảnh 3 · Thêm phụ kiện lớn 50% (Xóa bớt từ Ảnh 5)",
        promptVi: `Đính kèm Ảnh 5: "Giữ sản phẩm chính và ~50% phụ kiện lớn tạo khung, xóa phần còn lại."`,
        promptEn: `Using Slot 5, keep the main product and ~50% of major framing accessories, removing the rest.`,
        imageUrl: existingImageBySlot.get(3) ?? null,
      },
      {
        slotNumber: 4,
        role: "mid3",
        labelVi: "Ảnh 4 · Hoàn thiện 80% (Xóa bớt từ Ảnh 5)",
        promptVi: `Đính kèm Ảnh 5: "Giữ sản phẩm chính và ~80% phụ kiện, chỉ xóa vài chi tiết điểm nhấn cuối cùng."`,
        promptEn: `Using Slot 5, keep the main product and ~80% of accessories, removing only the final small accents.`,
        imageUrl: existingImageBySlot.get(4) ?? null,
      },
      {
        slotNumber: 5,
        role: "after",
        labelVi: "Ảnh 5 · Thành phẩm hoàn chỉnh 100% (Tạo trước)",
        promptVi: finalPrompt.vi,
        promptEn: finalPrompt.en,
        imageUrl: existingImageBySlot.get(5) ?? null,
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
  durationSec?: number;
  productName: string;
  englishProductLock: string;
  voiceoverLine?: string | null;
}): string {
  const actorMeta =
    DECOR_ACTOR_MODES.find((a) => a.id === params.actorMode) ??
    DECOR_ACTOR_MODES[0];
  const isFlower = params.subNiche === "flower_vase";
  const isTray = params.subNiche === "tet_table_tray";
  const isTower = params.subNiche === "tet_tower_diy";
  const engine = normalizeDecorVideoEngine(params.videoEngine);

  if (engine === "gemini_10s") {
    if (isTower) {
      return `You are an elite TikTok/Facebook Reels Vietnamese Tet DIY Snack/Beverage Tower Assembly Director specializing in **Gemini 10-second Image-to-Video** prompts.

You are given TWO exact reference photos:
- IMAGE 1 (First Frame): Bare undecorated snack box / beverage cans on the base — absolute lock for base/cans position, room, lighting, and static tripod camera.
- IMAGE 2 (Final Frame): Completed decorated Tet gift tower with full DIY accessory set — absolute lock for exact accessory colorway, fan, snow mesh, velvet flowers, branches, mascot, and banner positions.

STRICT RULES:
1. 100% LOCK CENTRAL TOWER & TRIPOD CAMERA: Static locked 9:16 4K tripod, photorealistic daylight, zero zoom/pan/shake. Keep the central base, snack box, and cans stationary; preserve exact accessory details of (${params.englishProductLock || params.productName}) with crisp, undistorted textures.
2. STRICT TWO-HAND LIMIT: ${actorMeta.englishActorLock} Strictly maximum TWO hands of one woman (one left, one right — NEVER a third hand). Brisk, smoothly accelerated real-time hand assembly attaching one accessory layer at a time.
3. TRUE-SCALE ENTRY & PERMANENCE: NEVER use the word "time-lapse" or passive voice. Every accessory MUST be visibly carried and attached by hand at its exact final Image 2 scale and position; once placed, items stay firmly anchored with zero morphing or shifting.
4. EXACT 10-SECOND PHYSICAL 4-LAYER TIMELINE:
   - 0.0–1.8s: Starting at 0.0s from Image 1 (bare cans/box on base), both hands wrap and tuck the decorative snow mesh / ribbon skirt neatly around the bottom base.
   - 1.8–4.4s: Hands mount the large rear decorative fan behind the tower and tuck the side blossom branches cleanly in place matching Image 2.
   - 4.4–7.2s: Hands attach the focal large velvet flower and front/lower floral clusters cleanly onto the front of the tower matching Image 2.
   - 7.2–9.2s: Hands place the finishing top accents (lucky cat, gold ingot, hanging calligraphy tag, butterfly/ornaments visible in Image 2 — never invent extra props).
   - 9.2–9.6s: Both hands withdraw cleanly off-frame (zero final micro-adjustments).
   - 9.6–10.0s: Crisp static hold matching Image 2 cleanly with zero hands in frame.
5. VIETNAMESE VOICEOVER (EMBEDDED):
   - Include a natural, friendly Northern Vietnamese female step-by-step tutorial voiceover (~26–32 words, everyday conversational tone — NOT salesy, proper diacritics, finishes cleanly before 9.2s)${params.voiceoverLine ? `. Use/refine: "${params.voiceoverLine}"` : ""}.
6. HARD LENGTH CAP: Keep the ENTIRE output prompt crisp and strictly under 1,850 characters total. Write technical/motion instructions in English and ONLY the voiceover in Vietnamese. Return ONE ready-to-paste prompt with NO markdown fences.`;
    }
    if (isTray) {
      return `You are an elite TikTok/Facebook Reels Vietnamese Tet Platter / Tray Assembly Director specializing in **Gemini 10-second Image-to-Video** prompts.

You are given TWO exact reference photos:
- IMAGE 1 (First Frame): Empty tray/base centered on table — absolute lock for tray proportions, room, lighting, and static tripod camera.
- IMAGE 2 (Final Frame): Completed platter/tray arrangement — absolute lock for exact item species, counts, aesthetic shapes, positions, and orientations.

MANDATORY PRE-WRITING INVENTORY (inspect Image 2 carefully before writing):
Count and specify the EXACT quantity, aesthetic quality (neat, symmetrical, upright/fan-shaped, labels facing camera), and exact position of EVERY visible item in Image 2 (never invent items not in Image 2).

STRICT RULES:
1. 100% LOCK TRAY & TRIPOD CAMERA: Static locked 9:16 4K tripod, photorealistic daylight, zero zoom/pan/shake. Preserve exact proportions, color, and finish of (${params.englishProductLock || params.productName}).
2. STRICT TWO-HAND LIMIT: ${actorMeta.englishActorLock} Strictly maximum TWO hands of one woman (one left, one right — NEVER a third hand). Brisk, smoothly accelerated real-time hand assembly placing one whole bunch, centerpiece, symmetrical pair, or floral spray at a time.
3. TRUE-SCALE ENTRY & PERMANENCE: NEVER use the word "time-lapse" or passive voice. Every item MUST be visibly carried and placed by hand at its exact final Image 2 scale, shape, count, and orientation upon entry (zero morphing, resizing, or shifting after placement).
4. EXACT 10-SECOND PHYSICAL 4-LAYER TIMELINE:
   - 0.0–1.3s: Starting at 0.0s from Image 1 (empty tray), both hands place the bottom foundation layer neatly into the tray (exact shape, symmetry, curving upward/hugging rim, leaving center ready).
   - 1.3–3.6s: Hands seat the large central anchor item (centered, best face/label facing camera) and place symmetrical flanking large items on left and right.
   - 3.6–6.8s: Hands briskly arrange the exact counted front-layer and middle-layer fruits/treats/clusters matching Image 2 positions and drape.
   - 6.8–9.2s: Hands insert/place the top floral arch, decorative fan, ribbons, and greenery accents matching Image 2.
   - 9.2–9.6s: Both hands withdraw cleanly off-frame (zero final micro-adjustments).
   - 9.6–10.0s: Crisp static hold matching Image 2 cleanly with zero hands in frame.
5. VIETNAMESE VOICEOVER (EMBEDDED):
   - Include a natural, friendly Northern Vietnamese female step-by-step tutorial voiceover (~26–32 words, everyday conversational tone — NOT salesy or poetic clichés, proper diacritics, finishes cleanly before 9.2s)${params.voiceoverLine ? `. Use/refine: "${params.voiceoverLine}"` : ""}.
6. HARD LENGTH CAP: Keep the ENTIRE output prompt crisp and strictly under 1,850 characters total. Write technical/motion instructions in English and ONLY the voiceover in Vietnamese. Return ONE ready-to-paste prompt with NO markdown fences.`;
    }
    return `You are an elite TikTok/Facebook Reels DIY ${isFlower ? "Floral Arrangement" : "Home Decor"} Director specializing in **Gemini 10-second Image-to-Video** prompts for simple, clean arrangements.

You are given TWO exact reference photos:
- IMAGE 1 (First Frame): Empty vase / empty surface — absolute lock for product proportions, room, lighting, and static tripod camera.
- IMAGE 2 (Final Frame): Completed ${isFlower ? "flower arrangement" : "decor setup"} — absolute lock for exact flower species/decor items, colors, heights, tilt angles, and placement.

STRICT RULES:
1. 100% LOCK PRODUCT & TRIPOD CAMERA: Static locked 9:16 4K tripod, photorealistic daylight, zero zoom/pan/shake. Preserve exact reference proportions, colorway, glaze/texture, and rim of (${params.englishProductLock || params.productName}).
2. FACELESS ACTOR LOCK: ${actorMeta.englishActorLock}. ${DECOR_HAND_ANATOMY_LOCK}
3. VISIBLE HAND PLACEMENT & OBJECT PERMANENCE: NEVER use the word "time-lapse" or passive voice. Every single stem/item MUST be visibly carried in from the right and placed by her hand (no self-appearing, no morphing, no duplication).
4. EXACT 10-SECOND TIMELINE (REAL FLORIST ORDER — 9.4s active hand placement):
   - 0.0–2.8s: Starting immediately at 0.0s from Image 1, hands carry in and insert the outer framing ${isFlower ? "green leaves (if present) and 1–3 tallest/widest framing stems" : "anchor pieces"} to establish the silhouette.
   - 2.8–6.6s: Hands briskly insert the primary focal ${isFlower ? "flower stems into the center and front" : "decor elements"} one by one matching Image 2.
   - 6.6–9.4s: Hands add any remaining ${isFlower ? "filler blooms and surrounding accent leaves" : "accent details"} visible in Image 2 (never invent extra materials).
   - 9.4–9.7s: Immediately after placing the final ${isFlower ? "stem" : "piece"}, hands withdraw briskly and completely off-frame (zero extra touching or micro-adjustments).
   - 9.7–10.0s: Crisp static beauty hold matching Image 2 cleanly with zero hands in frame.
5. VIETNAMESE VOICEOVER (EMBEDDED):
   - Include a natural, friendly Northern Vietnamese female step-by-step tutorial voiceover (~26–32 words, everyday conversational tone — NOT salesy or poetic clichés, proper diacritics, finishes cleanly before 9.2s)${params.voiceoverLine ? `. Use/refine: "${params.voiceoverLine}"` : ""}.
6. HARD LENGTH CAP: Keep the ENTIRE output prompt crisp and strictly under 1,850 characters total. Write technical/motion instructions in English and ONLY the voiceover in Vietnamese. Return ONE ready-to-paste prompt with NO markdown fences.`;
  }

  // Veo 3.1 (2x8s OR 3-scene Storyboard with flexible 3s–15s per scene)
  const dur = Math.max(3, Math.min(15, Math.round(params.durationSec || 8)));
  const fmt = (n: number) => Number(n.toFixed(1));

  let timelineRule = "";
  if (engine === "veo_1x8s") {
    if (isTray) {
      const staticHold = 0.3;
      const withdrawDur = 0.4;
      const workTotal = Math.max(2.0, dur - staticHold - withdrawDur);
      const baseEnd = fmt(workTotal * (1.0 / 7.3));
      const coreEnd = fmt(workTotal * (2.8 / 7.3));
      const frontEnd = fmt(workTotal * (5.3 / 7.3));
      const topEnd = fmt(workTotal);
      const withdrawEnd = fmt(dur - staticHold);
      timelineRule = `- 0.0–${baseEnd}s (Foundation Layer): Starting immediately at 0.0s from Image 1 (empty tray/base), both hands briskly place the exact bottom foundation item(s) seen in Image 2 — describe exact count, neat symmetrical aesthetic shape, orientation hugging the inner rim, resting stably with the center open.
- ${baseEnd}–${coreEnd}s (Central Anchor + Flanking Pair): Hands seat the main central anchor item firmly at center (exact species/shape, best face/label facing camera) and place any large symmetrical flanking items on left and right matching Image 2.
- ${coreEnd}–${frontEnd}s (Front & Mid Layers): Hands briskly place each counted front-layer and middle-layer fruit/treat/cluster (specify exact counts, positions, and drape/stacking as seen in Image 2) at true final scale.
- ${frontEnd}–${topEnd}s (Top Accents & Arch): Hands insert/place the top floral stems/arch, decorative fan, ribbons, or greenery accents seen in Image 2 to complete the exact silhouette.
- ${topEnd}–${withdrawEnd}s: Immediately after placing the final top accent, both hands withdraw cleanly and completely off-frame (zero extra touching or micro-adjustments).
- ${withdrawEnd}–${dur}.0s: Crisp static beauty hold matching Image 2 cleanly with zero hands in frame.`;
    } else {
      const staticHold = 0.3;
      const withdrawDur = 0.3;
      const workTotal = Math.max(1.8, dur - staticHold - withdrawDur);
      const frameEnd = fmt(workTotal * (2.4 / 7.4));
      const focalEnd = fmt(workTotal * (5.4 / 7.4));
      const fillerEnd = fmt(workTotal);
      const withdrawEnd = fmt(dur - staticHold);
      if (isFlower) {
        timelineRule = `- 0.0–${frameEnd}s: Starting immediately at 0.0s from Image 1 (empty vase), the woman's hands briskly carry in and insert the outer framing green leaves (if present) and 1–3 tallest/widest framing stems to establish the silhouette in Image 2.
- ${frameEnd}–${focalEnd}s: Hands briskly insert the primary focal flower stems evenly into the center and front matching Image 2.
- ${focalEnd}–${fillerEnd}s: Hands add any remaining secondary filler blooms and surrounding accent leaves visible in Image 2 (never invent extra materials).
- ${fillerEnd}–${withdrawEnd}s: Immediately after placing the final stem, both hands withdraw briskly and completely off-frame (zero extra touching or micro-adjustments).
- ${withdrawEnd}–${dur}.0s: Crisp static beauty hold matching Image 2 cleanly with zero visible hands.`;
      } else {
        timelineRule = `- 0.0–${fillerEnd}s: Starting immediately at 0.0s from Image 1, hands briskly place the main anchor product first, then add surrounding reference decor pieces sequentially to match Image 2.
- ${fillerEnd}–${withdrawEnd}s: Immediately after placing the final piece, both hands withdraw briskly and completely off-frame (zero extra touching).
- ${withdrawEnd}–${dur}.0s: Crisp static beauty hold matching Image 2 cleanly with zero visible hands.`;
      }
    }
  } else if (engine === "veo_4_storyboard") {
    const withdrawStart = fmt(Math.max(dur - 0.6, dur * 0.78));
    if (params.sceneNumber === 1) {
      timelineRule = isFlower
        ? `- 0.0–${withdrawStart}s: Starting from Image 1 (empty vase), both hands enter carrying the wet green floral foam block and press it firmly, neatly into the vase mouth matching Image 2.
- ${withdrawStart}–${dur}.0s: Hands withdraw completely off-frame so the final frame matches Image 2 with no visible hands.`
        : `- 0.0–${withdrawStart}s: Both hands place and align the main anchor decor item firmly at center matching Image 2.
- ${withdrawStart}–${dur}.0s: Hands withdraw completely off-frame matching Image 2 with no visible hands.`;
    } else if (params.sceneNumber === 2) {
      timelineRule = isFlower
        ? `- 0.0–${withdrawStart}s: Starting immediately at 0.0s from Image 1, the woman's hands briskly carry in and insert ONLY the outer/tallest green framing foliage leaves one by one into the foam to build the exact framing silhouette in Image 2.
- ${withdrawStart}–${dur}.0s: Hands withdraw completely off-frame matching Image 2 with no visible hands.`
        : `- 0.0–${withdrawStart}s: Starting at 0.0s from Image 1, hands briskly place the framing accessories one by one matching Image 2.
- ${withdrawStart}–${dur}.0s: Hands withdraw completely off-frame matching Image 2 with no visible hands.`;
    } else if (params.sceneNumber === 3) {
      timelineRule = isFlower
        ? `- 0.0–${withdrawStart}s: Starting immediately at 0.0s from Image 1 (keeping the existing green framing foliage untouched), the woman's hands briskly carry in and insert the primary focal flower stems tier-by-tier from top to bottom one main stem at a time until matching Image 2 (every flower visibly carried and placed by hand).
- ${withdrawStart}–${dur}.0s: Hands withdraw completely off-frame matching Image 2 with no visible hands.`
        : `- 0.0–${withdrawStart}s: Starting at 0.0s from Image 1, hands briskly place the main supporting decor items one by one matching Image 2.
- ${withdrawStart}–${dur}.0s: Hands withdraw completely off-frame matching Image 2 with no visible hands.`;
    } else {
      const workEnd = fmt(Math.max(1.5, dur - 0.9));
      timelineRule = isFlower
        ? `- 0.0–${workEnd}s: Starting immediately at 0.0s from Image 1 (keeping framing foliage and focal blooms untouched), hands briskly insert the front rim-covering base leaves and surrounding filler accents visible in Image 2 one by one.
- ${workEnd}–${dur}.0s: Briefly adjust 1–2 stems (~0.4s) then smoothly withdraw hands completely off-frame so the final frame matches Image 2 cleanly with no visible hands.`
        : `- 0.0–${workEnd}s: Starting at 0.0s from Image 1, hands place the final accent details matching Image 2.
- ${workEnd}–${dur}.0s: Briefly align 1–2 details then withdraw hands completely off-frame matching Image 2 cleanly with no visible hands.`;
    }
  } else {
    // Veo 2x8s (scales cleanly if user customizes scene duration 3s-12s; exact 1.0s/0.3s/6.7s & 7.4s/0.3s/0.3s at 8s)
    const placeEnd = fmt(Math.min(1.2, Math.max(0.8, dur * 0.125))); // 1.0s at 8s
    const clearEnd = fmt(placeEnd + 0.3); // 1.3s at 8s
    const sc2WorkEnd = fmt(Math.max(1.5, dur - 0.6)); // 7.4s at 8s
    const sc2WithdrawEnd = fmt(Math.max(sc2WorkEnd + 0.2, dur - 0.3)); // 7.7s at 8s

    timelineRule =
      params.sceneNumber === 1 && isFlower
        ? `- 0.0–${placeEnd}s: Two hands support both sides of the empty reference vase with real weight, lower it firmly upright at center, release once stable.
- ${placeEnd}–${clearEnd}s: Empty hands withdraw briskly and completely off-frame, leaving the empty vase alone.
- ${clearEnd}–${dur}.0s (REAL FLORIST FRAMING ORDER — steady brisk pace matching Scene 2, adapting strictly to Image 2): If Image 2 includes green framing leaves, the woman's hands FIRST insert those tall/outer green framing leaves one by one to build the height and left-right silhouette, THEN insert the 1–3 tall/main focal flower stems shown in Image 2 (if Image 2 has pure blossom branches with no separate leaves, insert the tallest/widest outer framing branches first) until matching the mid-stage framing skeleton in Image 2 — NEVER describe it as "full" or "finished". In the final ~0.3s before ${dur}.0s, her hands withdraw briskly and completely off-frame so the final frame matches Image 2 with zero visible hands.`
        : params.sceneNumber === 2
          ? `- 0.0–${sc2WorkEnd}s (REAL FLORIST COMPLETION ORDER — matching Scene 1's steady brisk hand pace): Starting immediately at 0.0s from Image 1 (keeping the existing framing foliage and main stems untouched), the woman's hands briskly bring in and insert FIRST the remaining ${isFlower ? "primary focal flower stems into the center/front, THEN any secondary filler blooms and surrounding accent leaves visible in Image 2" : "missing reference decor pieces"} one main stem/piece at a time until the full arrangement matches Image 2 (every new stem is visibly carried in and placed by hand).
- ${sc2WorkEnd}–${sc2WithdrawEnd}s: Immediately after placing the final ${isFlower ? "stem" : "piece"}, both hands withdraw briskly and completely off-frame (zero extra touching or micro-adjustments).
- ${sc2WithdrawEnd}–${dur}.0s: Crisp static beauty hold matching Image 2 cleanly with zero visible hands.`
          : `- 0.0–2.0s: Hands place the main anchor item firmly in position matching Image 2.
- 2.0–${sc2WithdrawEnd}s: Hands briskly carry in and place each remaining reference item one by one to match Image 2, then withdraw briskly off-frame in the final ~0.3s.
- ${sc2WithdrawEnd}–${dur}.0s: Crisp static hold matching Image 2 with zero visible hands.`;
  }

  if (isTray) {
    return `Write ONLY the structured **${dur}-second Scene Action Timeline** transitioning from IMAGE 1 (0.0s, empty tray/base) to IMAGE 2 (${dur}.0s, finished arrangement).

MANDATORY 6-PART ACTION FORMULA (inspect IMAGE 2 thoroughly first — NEVER hardcode or invent items not visible in IMAGE 2):
For EVERY step below, explicitly specify: (1) active hand verb, (2) exact object & exact count visible in IMAGE 2, (3) aesthetic standard (full, even, symmetrical, neat fan/arch, crisp upright orientation), (4) exact position & facing direction (e.g., center, flanking left/right, front tier, draping center, label facing camera), (5) stable resting state after placement, and (6) true final IMAGE 2 scale from the moment it enters frame.

CRITICAL RULES FOR THIS TIMELINE:
- STRICTLY NEVER use the word "time-lapse" or passive voice — use brisk, smoothly accelerated active hand verbs ("her two hands place...", "her hands seat...") so every bunch, centerpiece, symmetrical pair, and floral spray is visibly carried and placed by her two hands with ZERO pop-in or morphing.
- Respect true physical bottom-up order: Foundation layer FIRST → Central anchor + flanking large items SECOND → Front & middle counted items THIRD → Top floral/fan/ribbon accents FOURTH.
- STRICTLY DO NOT repeat Camera Lock, Product Lock, Hand Anatomy, True-Scale Permanence, Voiceover, or Audio — our system appends [SHARED CONTINUITY LOCK] automatically right below your timeline.

Target **480–680 characters (~80–115 words)** strictly following these timestamps:
${timelineRule}`;
  }

  return `Write ONLY the concise **${dur}-second Scene Action Timeline** transitioning from IMAGE 1 (0.0s) to IMAGE 2 (${dur}.0s).

CRITICAL RULES FOR THIS TIMELINE:
- STRICTLY NEVER use the word "time-lapse" or passive voice ("branches being inserted") — always use active voice with "her hand / the woman's hand" visibly carrying and inserting EVERY single stem/item.
- ADAPTIVE BRANCH FULLNESS: Match each carried stem's size to the visual density jump from Image 1 to Image 2. For dense, fine multi-branched flowers, explicitly describe her hand carrying **full, lush multi-branched main stems (each branching into 3–5 naturally attached sub-twigs, gripped firmly at the joined base)** across brisk insertions so the vase fills completely by hand with ZERO sudden popping.
- For Scene 2 and Scene 3, hands MUST be actively carrying and inserting stems right from 0.0s (NEVER write "hands enter" halfway through).
- STRICTLY DO NOT repeat Camera Lock, Product Lock, Hand Anatomy/Grip, Floral Identity, Object Permanence, Voiceover, or Audio — our system appends [SHARED CONTINUITY LOCK] automatically right below your timeline.

Target **260–380 characters (~45–65 words)** strictly following these timestamps:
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

