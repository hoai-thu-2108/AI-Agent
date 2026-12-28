import type {
  DecorActorMode,
  DecorCampaignConfig,
  DecorFlowerStyleMode,
  DecorKeyframeSlot,
  DecorRoomStyleId,
  DecorSubNiche,
  DecorVideoEngine,
  ProductAnalysis,
  SceneAsset,
} from "@/types/agent";

export interface DecorSubNicheMeta {
  id: DecorSubNiche;
  titleVi: string;
  shortLabelVi: string;
  subtitleVi: string;
  keyframeStrategy: "mid_anchor" | "reverse_3_2_1";
  defaultActorMode: DecorActorMode;
  defaultRoomStyleId: DecorRoomStyleId;
  defaultThemePlaceholderVi: string;
  exampleAffiliateItemsVi: string;
}

export const DECOR_SUB_NICHES: Record<DecorSubNiche, DecorSubNicheMeta> = {
  flower_vase: {
    id: "flower_vase",
    titleVi: "Cắm hoa & Bình hoa",
    shortLabelVi: "Cắm hoa",
    subtitleVi:
      "Đào đông, tuyết mai, lay ơn, hoa ly Tết hoặc hoa bàn trà quanh năm — khóa chuẩn dáng bình thật.",
    keyframeStrategy: "reverse_3_2_1",
    defaultActorMode: "faceless_hands",
    defaultRoomStyleId: "neoclassic_sage",
    defaultThemePlaceholderVi:
      "VD: Lay ơn hồng xòe quạt, cành đào đông đỏ 60cm, tuyết mai trắng...",
    exampleAffiliateItemsVi: "Bình hoa (chính) + cành hoa, đế gỗ, kéo cắt cành",
  },
  tet_table_tray: {
    id: "tet_table_tray",
    titleVi: "Bàn trà, Khay mứt & Tháp Tết",
    shortLabelVi: "Bàn & Mâm Tết",
    subtitleVi:
      "Xếp khay mứt Tết, bộ ấm trà, mâm ngũ quả, tháp bánh kẹo/nước ngọt — cực dễ ăn lượt Save & Share.",
    keyframeStrategy: "reverse_3_2_1",
    defaultActorMode: "faceless_hands",
    defaultRoomStyleId: "modern_cream_marble",
    defaultThemePlaceholderVi:
      "VD: Khay mứt gốm nắp gỗ + bộ ấm trà sứ trắng + cành đào nhỏ...",
    exampleAffiliateItemsVi: "Khay mứt / Khung tháp (chính) + đế xoay, đèn led",
  },
  wall_room_makeover: {
    id: "wall_room_makeover",
    titleVi: "Decor Tường & Góc Phòng",
    shortLabelVi: "Decor Tường/Phòng",
    subtitleVi:
      "Treo quạt giấy, mẹt tre, đèn lồng Tết hoặc makeover góc phòng khách/ngủ với đèn, thảm, tranh.",
    keyframeStrategy: "reverse_3_2_1",
    defaultActorMode: "couple_back_view",
    defaultRoomStyleId: "indochine_walnut",
    defaultThemePlaceholderVi:
      "VD: Set quạt giấy đỏ Tết + đèn lồng nhỏ cạnh sofa kem (ưu tiên ít chữ nhỏ)...",
    exampleAffiliateItemsVi: "Set decor tường / Đèn cây / Thảm (chính)",
  },
  kitchen_desk_cafe: {
    id: "kitchen_desk_cafe",
    titleVi: "Góc Bếp, Home Cafe & Desk",
    shortLabelVi: "Bếp & Home Cafe",
    subtitleVi:
      "Setup góc pha trà/cà phê, kệ gia vị, bộ bát đĩa gốm bàn ăn hoặc bàn làm việc thẩm mỹ quanh năm.",
    keyframeStrategy: "reverse_3_2_1",
    defaultActorMode: "faceless_hands",
    defaultRoomStyleId: "home_cafe_wood",
    defaultThemePlaceholderVi:
      "VD: Góc pha cà phê gỗ ấm + bộ ly thủy tinh + kệ 2 tầng...",
    exampleAffiliateItemsVi: "Kệ gỗ / Bộ ly tách / Đèn bàn (chính)",
  },
};

export const DECOR_SUB_NICHE_LIST: DecorSubNicheMeta[] = [
  DECOR_SUB_NICHES.flower_vase,
  DECOR_SUB_NICHES.tet_table_tray,
  DECOR_SUB_NICHES.wall_room_makeover,
  DECOR_SUB_NICHES.kitchen_desk_cafe,
];

export interface DecorFlowerStyleMeta {
  id: DecorFlowerStyleMode;
  labelVi: string;
  descriptionVi: string;
}

export const DECOR_FLOWER_STYLE_MODES: DecorFlowerStyleMeta[] = [
  {
    id: "auto_from_vase",
    labelVi: "AI tự phối hoa từ 1 ảnh bình",
    descriptionVi:
      "Chỉ cần 1 ảnh chiếc bình bạn bán — AI tự thiết kế loại hoa, màu sắc và dáng cắm sang trọng hợp dáng bình.",
  },
  {
    id: "transfer_from_ref",
    labelVi: "Ghép dáng hoa từ ảnh mẫu (2 ảnh)",
    descriptionVi:
      "Giữ 100% chiếc bình gốc (trái) + tái hiện đúng dáng cắm từ ảnh hoa mẫu (phải), kèm luật che kín lòng miệng bình.",
  },
  {
    id: "tet_altar_pair",
    labelVi: "2 bình đối xứng Bàn thờ Tết VN",
    descriptionVi:
      "Nhân bản bình hoa thành 2 bình giống hệt đặt cân đối 2 bên bàn thờ gia tiên ngày Tết (mâm ngũ quả, ánh vàng ấm).",
  },
];

export interface DecorRoomStyleMeta {
  id: DecorRoomStyleId;
  labelVi: string;
  englishEnvPrompt: string;
}

export const DECOR_ROOM_STYLES: DecorRoomStyleMeta[] = [
  {
    id: "neoclassic_sage",
    labelVi: "Phòng khách tân cổ điển (Tường xanh sage & bàn đá kem)",
    englishEnvPrompt:
      "Centered on a polished cream marble coffee table inside a refined Vietnamese neoclassical living room with soft sage-green paneled wainscoting walls, cream sofa, sheer white curtains, and soft natural daylight entering from the left, softly blurred background.",
  },
  {
    id: "modern_cream_marble",
    labelVi: "Phòng khách hiện đại (Sofa kem & bàn trà đá marble)",
    englishEnvPrompt:
      "Placed on a clean modern cream travertine/marble coffee table in a bright contemporary Vietnamese apartment living room with cream boucle sofa, warm off-white walls, dark walnut flooring, and airy natural daylight.",
  },
  {
    id: "indochine_walnut",
    labelVi: "Đông Dương thanh lịch (Indochine — phào chỉ & tủ gỗ óc chó)",
    englishEnvPrompt:
      "Styled in an elegant Vietnamese Indochine living room featuring cream wall moldings, rich dark walnut wood console cabinet, warm natural daylight, subtle traditional architectural charm, clean uncluttered composition.",
  },
  {
    id: "sunlit_sheer_curtain",
    labelVi: "Góc nắng rèm voan (Tối giản Hàn Quốc)",
    englishEnvPrompt:
      "Placed near a sunlit window with flowing translucent white sheer curtains, light oak table surface, soft golden-hour morning sunbeams casting gentle natural shadows, clean Korean-Vietnamese minimalist aesthetic.",
  },
  {
    id: "tet_altar_vn",
    labelVi: "Bàn thờ gia tiên ngày Tết Việt Nam",
    englishEnvPrompt:
      "Placed symmetrically on a dignified carved dark-wood Vietnamese ancestral altar prepared for Lunar New Year (Tết) with traditional five-fruit tray, bronze incense burner, warm golden ambient candlelight mixed with soft natural daylight, solemn and balanced composition.",
  },
  {
    id: "home_cafe_wood",
    labelVi: "Bàn ăn / Góc bếp gỗ ấm (Home Cafe)",
    englishEnvPrompt:
      "Set on a warm natural oak dining/kitchen counter in a cozy bright Vietnamese home cafe corner with ceramic textures, soft matte plaster wall, and crisp natural daylight.",
  },
  {
    id: "custom_room",
    labelVi: "Bối cảnh phòng tùy chỉnh / Ảnh phòng thật",
    englishEnvPrompt:
      "Placed naturally inside the exact uploaded real room background, preserving original table/wall perspective, ambient daylight direction, and realistic contact shadows.",
  },
];

export interface DecorActorModeMeta {
  id: DecorActorMode;
  labelVi: string;
  descriptionVi: string;
  englishActorLock: string;
}

export const DECOR_ACTOR_MODES: DecorActorModeMeta[] = [
  {
    id: "faceless_hands",
    labelVi: "Faceless · Tay thiếu nữ mảnh mai nail ngọc trai (Khuyên dùng)",
    descriptionVi:
      "Đôi bàn tay thiếu nữ 20 tuổi trắng trẻo, mảnh mai, ngón thon dài mềm mại, nail ngọc trai tráng gương độ dài vừa phải, không lộ mặt/cơ thể.",
    englishActorLock:
      "Only a pair of dainty, petite, graceful 20-year-old Vietnamese young woman's hands with soft porcelain-fair smooth skin, slim tapered fingers, delicate narrow wrists, and neat medium-length sheer pearl-glazed nails (strictly soft feminine hands — NEVER thick, rough, wide, or masculine hands; zero rings/bracelets; face and body NEVER shown).",
  },
  {
    id: "couple_back_view",
    labelVi: "2 người quay lưng (Vợ chồng decor)",
    descriptionVi:
      "1 nữ + 1 nam mặc đồ tối giản quay lưng treo đồ/bày trí, 2 giây cuối bước gọn ra khỏi khung hình.",
    englishActorLock:
      "A Vietnamese couple viewed strictly from behind (woman in light beige knitwear, man in dark navy casual top) collaboratively placing and adjusting the decor, never showing faces, then stepping cleanly out of frame in the final 2 seconds.",
  },
  {
    id: "single_back_view",
    labelVi: "1 người nữ quay lưng (Không lộ mặt)",
    descriptionVi:
      "1 người nữ mặc đồ sáng tối giản quay lưng/góc nghiêng 3/4 sắp đặt không gian rồi bước ra ngoài khung.",
    englishActorLock:
      "One Vietnamese woman viewed from behind in minimalist cream/beige homewear neatly arranging the space without ever showing her face, stepping cleanly out of frame for the final clean reveal.",
  },
];

export interface DecorVideoEngineMeta {
  id: DecorVideoEngine;
  labelVi: string;
  shortLabelVi: string;
  slotCount: 2 | 3;
  sceneCount: 1 | 2;
  clipDurationSec: 8 | 15;
  descriptionVi: string;
}

export const DECOR_VIDEO_ENGINES: Record<DecorVideoEngine, DecorVideoEngineMeta> = {
  grok_15s: {
    id: "grok_15s",
    labelVi: "Grok Video · 1 clip liền 15s (2 ảnh)",
    shortLabelVi: "Grok 1×15s",
    slotCount: 2,
    sceneCount: 1,
    clipDurationSec: 15,
    descriptionVi:
      "Chuẩn công thức Ngô Hằng: chỉ cần 2 ảnh (Bình trống → Thành phẩm), xuất 1 prompt duy nhất ≤2.100 ký tự kèm lời thoại 60–65 từ.",
  },
  veo_2x8s: {
    id: "veo_2x8s",
    labelVi: "Google Flow / Veo 3.1 · 2 cảnh × 8s (3 ảnh)",
    shortLabelVi: "Veo 2×8s",
    slotCount: 3,
    sceneCount: 2,
    clipDurationSec: 8,
    descriptionVi:
      "Tạo 3 ảnh (Trống → Bình rỗng/Đang bày → Thành phẩm), tự ghép thành 2 cảnh First+Last Frame (1→2 và 2→3) rồi xuất CapCut.",
  },
};

export function isDecorCampaign(
  product?: { category?: string | null; analysis?: ProductAnalysis | null } | null
): boolean {
  if (!product) return false;
  return (
    product.category === "home_decor" ||
    Boolean(product.analysis?.decorConfig?.isDecor)
  );
}

export function resolveDecorConfig(
  analysis?: ProductAnalysis | null
): DecorCampaignConfig {
  const cfg = analysis?.decorConfig;
  const subNiche: DecorSubNiche =
    cfg?.subNiche && cfg.subNiche in DECOR_SUB_NICHES
      ? cfg.subNiche
      : "flower_vase";
  const meta = DECOR_SUB_NICHES[subNiche];
  return {
    isDecor: true,
    subNiche,
    flowerStyleMode: cfg?.flowerStyleMode || "auto_from_vase",
    flowerRefImageUrl: cfg?.flowerRefImageUrl || null,
    roomStyleId: cfg?.roomStyleId || meta.defaultRoomStyleId,
    customRoomImageUrl: cfg?.customRoomImageUrl || null,
    actorMode: cfg?.actorMode || meta.defaultActorMode,
    videoEngine: cfg?.videoEngine || "grok_15s",
    decorThemeNote: cfg?.decorThemeNote || null,
    keyframeSlots: Array.isArray(cfg?.keyframeSlots) ? cfg.keyframeSlots : [],
    decorQaReport: cfg?.decorQaReport || null,
  };
}

/**
 * Deterministically maps 2 or 3 keyframe slots onto SceneAsset[] so the user NEVER uploads Slot 2 twice:
 * - grok_15s (2 slots): SC-01 uses Slot 1 (Start) -> Slot 2 (End)
 * - veo_2x8s (3 slots): SC-01 uses Slot 1 -> Slot 2, SC-02 uses Slot 2 -> Slot 3
 */
export function mapDecorSlotsToSceneAssets(params: {
  videoEngine: DecorVideoEngine;
  slots: DecorKeyframeSlot[];
  existingSceneAssets?: SceneAsset[];
}): SceneAsset[] {
  const slot1 = params.slots.find((s) => s.slotNumber === 1)?.imageUrl || null;
  const slot2 = params.slots.find((s) => s.slotNumber === 2)?.imageUrl || null;
  const slot3 = params.slots.find((s) => s.slotNumber === 3)?.imageUrl || null;

  const existingMap = new Map(
    (params.existingSceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
  );

  const pairs: Array<{ sceneNumber: number; start: string | null; end: string | null }> =
    params.videoEngine === "grok_15s"
      ? [{ sceneNumber: 1, start: slot1, end: slot2 }]
      : [
          { sceneNumber: 1, start: slot1, end: slot2 },
          { sceneNumber: 2, start: slot2, end: slot3 },
        ];

  return pairs.map((pair) => {
    const prev = existingMap.get(pair.sceneNumber);
    const hasBoth = Boolean(pair.start && pair.end);
    const nextStatus =
      prev?.status === "done" || prev?.status === "rendering_video"
        ? prev.status
        : hasBoth || pair.start
          ? "image_ready"
          : "idle";
    return {
      ...(prev ?? {}),
      sceneNumber: pair.sceneNumber,
      angleImageUrl: pair.start,
      endImageUrl: pair.end,
      veoOperationName: prev?.veoOperationName ?? null,
      status: nextStatus,
      videoUrl: prev?.videoUrl ?? null,
      mode: prev?.mode ?? "manual_pro",
      errorMessage: prev?.errorMessage ?? null,
      qaReport: prev?.qaReport ?? null,
      poseControl: null,
    };
  });
}

/**
 * Deterministic lightweight FNV-1a fingerprint for Decor Start+End vision video prompts.
 */
export function computeDecorVideoInputFingerprint(params: {
  startImageUrl?: string | null;
  endImageUrl?: string | null;
  videoEngine: DecorVideoEngine;
  actorMode: DecorActorMode;
  subNiche: DecorSubNiche;
  voiceoverLine?: string | null;
}): string {
  const payload = [
    (params.startImageUrl || "").trim(),
    (params.endImageUrl || "").trim(),
    params.videoEngine,
    params.actorMode,
    params.subNiche,
    (params.voiceoverLine || "").trim(),
  ].join("|");
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `decor_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

