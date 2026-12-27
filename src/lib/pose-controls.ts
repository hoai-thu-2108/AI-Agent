import {
  PHOTO_POSE_PRESETS,
  type PhotoLookbookPosePreset,
} from "@/lib/ai/skills/lookbook-photo-poses.skill";
import type {
  PoseAssetType,
  PoseCameraAngle,
  PoseCategory,
  PoseOutfitTag,
  ScenePoseControl,
} from "@/types/agent";

export const POSE_CATEGORIES: Array<{
  id: PoseCategory;
  labelVi: string;
  shortVi: string;
}> = [
  { id: "standing", labelVi: "Đứng tạo dáng", shortVi: "Đứng" },
  { id: "walking", labelVi: "Bước đi / Street", shortVi: "Bước đi" },
  { id: "sitting", labelVi: "Ngồi / Tựa ghế", shortVi: "Ngồi" },
  { id: "leaning_twist", labelVi: "Nghiêng hông / Xoay", shortVi: "Nghiêng/Xoay" },
  { id: "upper_body", labelVi: "Nửa thân / Cận mặt", shortVi: "Nửa thân" },
];

export const POSE_CAMERA_ANGLES: Array<{
  id: PoseCameraAngle;
  labelVi: string;
  shortVi: string;
  englishDirective: string;
  upperBodyDirective?: string;
}> = [
  {
    id: "default",
    labelVi: "Góc mặc định",
    shortVi: "Mặc định",
    englishDirective: "",
  },
  {
    id: "front",
    labelVi: "Chính diện (Front)",
    shortVi: "Chính diện",
    englishDirective:
      "CAMERA ANGLE OVERRIDE (FRONT EYE/WAIST-LEVEL): Direct clean front-facing camera perspective aligned straight with the subject, showing full garment symmetry and clean silhouette.",
    upperBodyDirective:
      "CAMERA ANGLE OVERRIDE (FRONT PORTRAIT): Direct straight-on chest-to-eye-level portrait perspective showing clean facial symmetry and collar/neckline details.",
  },
  {
    id: "three_quarter",
    labelVi: "Góc 3/4 có chiều sâu",
    shortVi: "Góc 3/4",
    englishDirective:
      "CAMERA ANGLE OVERRIDE (THREE-QUARTER EDITORIAL): Natural 35°–45° three-quarter camera perspective adding editorial depth, flattering jawline, and three-dimensional garment drape.",
    upperBodyDirective:
      "CAMERA ANGLE OVERRIDE (THREE-QUARTER PORTRAIT): Natural 35°–45° three-quarter upper-body perspective highlighting facial contours and shoulder/collar structure.",
  },
  {
    id: "low_angle",
    labelVi: "Góc thấp kéo chân 1m67",
    shortVi: "Góc thấp",
    englishDirective:
      "CAMERA ANGLE OVERRIDE (SLIGHT LOW-ANGLE LEG ELONGATION): Camera positioned slightly below waist height angled gently upward (~8°–12°) for editorial long-leg 167cm presence without distorting face proportions.",
    upperBodyDirective:
      "CAMERA ANGLE OVERRIDE (SUBTLE LOW-ANGLE): Slightly low chest-level angle tilted gently upward for confident Seoul editorial poise without distorting facial features.",
  },
  {
    id: "high_angle",
    labelVi: "Góc cao nhẹ kiểu Hàn",
    shortVi: "Góc cao",
    englishDirective:
      "CAMERA ANGLE OVERRIDE (GENTLE HIGH-ANGLE KOREAN LOOKBOOK): Subtle elevated camera angle (~12°–15° above eye level) angled gently downward for charming youthful Seoul lookbook aesthetic while keeping Xu's 167cm slender proportions natural (never extreme top-down).",
    upperBodyDirective:
      "CAMERA ANGLE OVERRIDE (GENTLE HIGH-ANGLE PORTRAIT): Subtle elevated camera angle (~12°–15° above eye level) angled softly downward for flattering soft Korean lookbook portrait.",
  },
  {
    id: "side",
    labelVi: "Góc nghiêng khoe form",
    shortVi: "Góc nghiêng",
    englishDirective:
      "CAMERA ANGLE OVERRIDE (SIDE-PROFILE / CANDID STREET ANGLE): Crisp 75°–90° side-profile editorial angle showcasing garment side silhouette, waistline taper, and natural movement with her head turned softly toward camera.",
    upperBodyDirective:
      "CAMERA ANGLE OVERRIDE (SIDE-PROFILE PORTRAIT): Refined side-profile upper-body angle with head turned gently toward lens, highlighting outfit side cut and sleek neckline.",
  },
];

export const POSE_ASSET_TYPES: Array<{
  id: PoseAssetType;
  labelVi: string;
  shortVi: string;
  hintVi: string;
}> = [
  {
    id: "mannequin",
    labelVi: "Mannequin 3D",
    shortVi: "Mannequin",
    hintVi: "Sạch & chuẩn dáng nhất (từ ai-pose-gallery)",
  },
  {
    id: "depth",
    labelVi: "Depth Map",
    shortVi: "Depth",
    hintVi: "Bản đồ chiều sâu xám đen",
  },
  {
    id: "photo",
    labelVi: "Ảnh mẫu thật",
    shortVi: "Ảnh mẫu",
    hintVi: "Ảnh từ Pinterest / TikTok — tự khóa bỏ mặt & đồ mẫu gốc",
  },
];

export const POSE_OUTFIT_TAGS: Array<{
  id: PoseOutfitTag;
  labelVi: string;
}> = [
  { id: "skirt_dress", labelVi: "Váy / Đầm" },
  { id: "pants_shorts", labelVi: "Quần dài / Short" },
  { id: "bag", labelVi: "Có túi xách" },
  { id: "outdoor", labelVi: "Ngoài trời" },
  { id: "casual", labelVi: "Năng động / Casual" },
  { id: "office", labelVi: "Công sở / Thanh lịch" },
];

export function hasActivePoseOverride(
  control?: ScenePoseControl | null
): boolean {
  if (!control) return false;
  return Boolean(
    (control.poseRefImageUrl && control.poseRefImageUrl.trim()) ||
      (control.cameraAngle && control.cameraAngle !== "default") ||
      (control.photoPosePresetId && control.photoPosePresetId.trim())
  );
}

export function buildCameraAngleDirective(
  cameraAngle?: PoseCameraAngle | null,
  options?: { isUpperBody?: boolean }
): string {
  if (!cameraAngle || cameraAngle === "default") return "";
  const entry = POSE_CAMERA_ANGLES.find((a) => a.id === cameraAngle);
  if (!entry) return "";
  if (options?.isUpperBody && entry.upperBodyDirective) {
    return entry.upperBodyDirective;
  }
  return entry.englishDirective;
}

/**
 * Generates an explicit anti-artifact lock directive tailored to the Pose Ref source type
 * (`mannequin`, `depth`, or `photo`), always keeping Xu's 1m67/48kg face & body (Ref 1-2)
 * and the actual outfit (Ref 4) as immutable identity & garment anchors.
 */
export function buildPoseRefLockDirective(params: {
  assetType?: PoseAssetType | null;
  refNumber?: number;
  cameraAngle?: PoseCameraAngle | null;
  isUpperBody?: boolean;
}): string {
  const assetType: PoseAssetType = params.assetType || "mannequin";
  const refLabel = params.refNumber
    ? `Reference ${params.refNumber} (Pose Reference)`
    : "the attached Pose Reference image";
  const angleLine = buildCameraAngleDirective(params.cameraAngle, {
    isUpperBody: params.isUpperBody,
  });

  let baseLock: string;
  if (assetType === "depth") {
    baseLock =
      `POSE REFERENCE LOCK (DEPTH MAP — ${refLabel}): ` +
      `Replicate ONLY the exact 3D body posture, shoulder/hip tilt, head angle, limb placement, and camera perspective encoded in ${refLabel}. ` +
      `STRICTLY IGNORE the grayscale depth-map shading; render a real human Vietnamese woman with natural authentic skin tone seamlessly matching Reference 1's face and exposed body skin, keeping Xu's exact 167cm/48kg tall slender proportions from Reference 2 and wearing the exact outfit from the Outfit Reference.`;
  } else if (assetType === "photo") {
    baseLock =
      `POSE REFERENCE LOCK (REAL PHOTO — ${refLabel}): ` +
      `Copy ONLY the exact body posture, weight shift, hand/arm placement, leg stance, and camera framing from ${refLabel}. ` +
      `STRICTLY IGNORE 100% of the reference model's face, hairstyle, body build, clothing, accessories, and background in ${refLabel} — the final person MUST be strictly KOC Xu (Reference 1 face + Reference 2 exact 167cm/48kg tall slender body proportions) wearing the exact Outfit Reference in the locked environment.`;
  } else {
    baseLock =
      `POSE REFERENCE LOCK (3D MANNEQUIN — ${refLabel}): ` +
      `Replicate ONLY the exact body posture, shoulder/hip tilt, hand/arm placement, leg stance, and camera perspective shown in ${refLabel}. ` +
      `STRICTLY IGNORE the grey/line-art 3D mannequin surface, joint seams, and mannequin body scale — render a 100% real human woman with natural realistic skin texture matching Reference 1's face and exposed skin, keeping Xu's exact 167cm/48kg tall slender proportions from Reference 2 and wearing the exact Outfit Reference.`;
  }

  return angleLine ? `${baseLock}\n${angleLine}` : baseLock;
}

/**
 * 0-token smart shuffle across the 28 curated editorial poses in `PHOTO_POSE_PRESETS`.
 * - `similar`: respects current outfit constraints (bag, skirt/dress, pants/shorts, outdoor)
 *   and prioritizes the same vibe affinity when available.
 * - `all`: picks from any distinct pose in the bank.
 */
export function pickShuffledPhotoPose(params: {
  currentPresetId?: string | null;
  mode: "similar" | "all";
  outfitText?: string | null;
  isOutdoor?: boolean;
}): PhotoLookbookPosePreset {
  const current = params.currentPresetId
    ? PHOTO_POSE_PRESETS.find((p) => p.id === params.currentPresetId) || null
    : null;
  const text = (params.outfitText || "").toLowerCase();
  const hasBag =
    /\b(bag|handbag|tote|purse|clutch|crossbody|shoulder bag|túi|cầm tay)\b/i.test(
      text
    ) && !/\b(no\s+bag|without\s+bag|không\s+túi)\b/i.test(text);
  const hasHat = /\b(hat|cap|beret|beanie|mũ|nón)\b/i.test(text);
  const hasGlasses = /\b(glasses|sunglasses|eyewear|kính)\b/i.test(text);
  const hasJacket =
    /\b(jacket|blazer|cardigan|coat|trench|áo khoác|vest)\b/i.test(text);
  const hasSkirtOrDress =
    /\b(skirt|dress|gown|váy|đầm|chân váy)\b/i.test(text);
  const hasPantsOrShorts =
    /\b(pants|trousers|jeans|shorts|slacks|denim|quần)\b/i.test(text);

  const outfitCompatible = PHOTO_POSE_PRESETS.filter((p) => {
    if (p.requiresBag && !hasBag) return false;
    if (p.requiresHat && !hasHat) return false;
    if (p.requiresGlasses && !hasGlasses) return false;
    if (p.requiresJacketOrCardigan && !hasJacket) return false;
    if (p.requiresSkirtOrDress && !hasSkirtOrDress && hasPantsOrShorts) {
      return false;
    }
    return true;
  });

  let pool: PhotoLookbookPosePreset[];
  if (params.mode === "similar") {
    const sameVibe = outfitCompatible.filter(
      (p) =>
        p.id !== params.currentPresetId &&
        (!current?.vibeAffinity || p.vibeAffinity === current.vibeAffinity)
    );
    pool =
      sameVibe.length > 0
        ? sameVibe
        : outfitCompatible.filter((p) => p.id !== params.currentPresetId);
  } else {
    pool = PHOTO_POSE_PRESETS.filter((p) => p.id !== params.currentPresetId);
  }

  if (pool.length === 0) {
    pool = PHOTO_POSE_PRESETS;
  }

  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx];
}

export function getPhotoPosePresetById(
  presetId?: string | null
): PhotoLookbookPosePreset | null {
  if (!presetId) return null;
  return PHOTO_POSE_PRESETS.find((p) => p.id === presetId) || null;
}

/**
 * Applies opt-in Pose Ref / Camera Angle / Photo Pose Preset overrides to an existing
 * image prompt cleanly:
 * - When nothing is active (all default/empty), returns `basePrompt` 100% verbatim.
 * - When `poseRefImageUrl` is set, REPLACES text pose lines with the concise Pose Ref lock
 *   (so text & image never fight and prompt length stays compact).
 * - When `photoPosePresetId` is set (without Pose Ref), replaces/injects the chosen pose preset.
 * - When `cameraAngle` !== "default", injects the concise ~15-20 word camera angle directive.
 */
export function applyPoseAndAngleToPrompt(
  basePrompt: string,
  control?: ScenePoseControl | null,
  options?: { refNumber?: number; isUpperBody?: boolean }
): string {
  if (!basePrompt || !hasActivePoseOverride(control)) {
    return basePrompt;
  }

  let result = basePrompt;
  const hasPoseRef = Boolean(control?.poseRefImageUrl?.trim());
  const preset = !hasPoseRef
    ? getPhotoPosePresetById(control?.photoPosePresetId)
    : null;
  const angleDirective = buildCameraAngleDirective(control?.cameraAngle, {
    isUpperBody: options?.isUpperBody,
  });

  if (hasPoseRef) {
    const poseLock = buildPoseRefLockDirective({
      assetType: control?.poseRefAssetType || "mannequin",
      refNumber: options?.refNumber,
      cameraAngle: control?.cameraAngle,
      isUpperBody: options?.isUpperBody,
    });

    // Replace existing POSE / ACTION text lines so text pose doesn't contradict Pose Ref
    const poseLineRe =
      /^(?:-\s*)?(?:STILL-PHOTO POSE|EDITORIAL POSE|POSE & STANCE|POSE|START-FRAME POSE|ACTION & POSE)[^\n]*$/gim;
    if (poseLineRe.test(result)) {
      let replaced = false;
      result = result.replace(poseLineRe, () => {
        if (replaced) return "";
        replaced = true;
        return `- ${poseLock}`;
      });
      result = result.replace(/\n{3,}/g, "\n\n").trim();
    } else {
      result = `${result.trim()}\n\n${poseLock}`;
    }
    return result;
  }

  if (preset) {
    const presetLine = `POSE OVERRIDE (${preset.id}): ${preset.poseEn}`;
    const poseLineRe =
      /^(?:-\s*)?(?:STILL-PHOTO POSE|EDITORIAL POSE|POSE & STANCE|POSE|START-FRAME POSE)[^\n]*$/gim;
    if (poseLineRe.test(result)) {
      let replaced = false;
      result = result.replace(poseLineRe, () => {
        if (replaced) return "";
        replaced = true;
        return `- ${presetLine}`;
      });
      result = result.replace(/\n{3,}/g, "\n\n").trim();
    } else {
      result = `${result.trim()}\n\n${presetLine}`;
    }
  }

  if (angleDirective) {
    result = `${result.trim()}\n${angleDirective}`;
  }

  return result;
}
