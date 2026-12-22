/**
 * Shared KOC Xu Body Proportion Lock, Camera Framing (decoupled from body proportions),
 * and Single-Moment Static Expression helper.
 *
 * Single source of truth used across:
 * - Google Flow / manual Lookbook image prompts (`src/lib/lookbook-prompt.ts`)
 * - API Master Try-on, Multi-Angle & QA Repair (`src/lib/ai/video-producer.ts`)
 * - Veo 3 Image-to-Video prompt assembly (`src/lib/ai/veo-prompt-builder.ts`)
 */

export interface KocBodyLockParams {
  heightCm?: number | null;
  weightKg?: number | null;
  context?: "image" | "video" | "qa_repair";
}

/**
 * Anatomical proportion lock strictly anchored to KOC Xu's original full-body profile photo
 * (no unverified fixed head-count or leg-percentage guesses — match her real original photo).
 * Completely decoupled from camera distance / subject-to-frame percentage.
 */
export function buildKocBodyProportionLockDirective(
  params: KocBodyLockParams = {}
): string {
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;

  if (params.context === "video") {
    return (
      `BODY LOCK (${heightCm}cm/${weightKg}kg FULL-BODY REF): Keep Xu's exact tall slender proportions ` +
      `(head/shoulders/waist/hips, torso/arms/thighs/calves & elbow/wrist/knee/ankle alignment; natural foreshortening; outfit is outer layer).`
    );
  }

  return (
    `EXACT KOC BODY PROPORTION LOCK (${heightCm}cm / ${weightKg}kg — TALL SLENDER MODEL SILHOUETTE, ~7.5–7.8 HEAD-HEIGHTS TALL, ANCHORED TO REFERENCE 2 FULL-BODY PHOTO): ` +
    `Match Xu's exact tall, lean, long-legged physique from Reference 2 (KOC Full-Body photo) across every environment and pose: ` +
    `keep her head small, delicate, and naturally proportioned (~1/7.5 to 1/8 of her total standing height, matching Reference 2's full-body head-to-shoulder ratio rather than Reference 1's close-up portrait scale), ` +
    `narrow shoulders, slim elongated waist, slender arms, and long naturally tapered lean thighs & calves (legs visibly >52% of total standing height, soft natural inner-thigh taper/hollow above the knee, realistic kneecap definition, gentle organic calf curve, and accurate ankle placement — STRICTLY ZERO ruler-straight, stiff cylindrical, or mannequin/doll-like tube legs). ` +
    `Render hair volume, hats, bags, and ruffled/layered outfits strictly as outer layers over this exact tall slender ${heightCm}cm frame.`
  );
}

/**
 * Returns true when the scene uses an outdoor or custom-uploaded background
 * (either explicitly marked `outdoor_custom` OR using any uploaded background image
 * different from KOC's fixed `homeBackgrounds` room photos).
 */
export function isCustomUploadedBackground(params: {
  backgroundType?: string | null;
  backgroundImageUrl?: string | null;
  homeBackgroundUrls?: Array<string | null | undefined> | null;
}): boolean {
  if (params.backgroundType === "outdoor_custom") return true;
  const bgUrl = (params.backgroundImageUrl || "").trim();
  if (!bgUrl) return false;
  const fixedUrls = (params.homeBackgroundUrls ?? [])
    .map((u) => (u || "").trim())
    .filter(Boolean);
  if (fixedUrls.length === 0) return false;
  return !fixedUrls.includes(bgUrl);
}

/**
 * Decoupled camera framing & subject-to-frame scale directive.
 * - Outdoor / custom uploaded background (any bg other than fixed home rooms):
 *   unified ~70% head-to-shoe-sole height (~22–23% top headroom, ~7–8% bottom ground margin)
 *   so outdoor scenery breathes WITHOUT compressing Xu's proportions.
 * - Indoor fixed room full-body: ~80–82% head-to-shoe-sole height (~10–12% headroom, ~7–8% floor margin).
 */
export function buildCameraFramingDirective(params: {
  isOutdoorCustom: boolean;
  isDynamicOutdoorAngle?: boolean;
  isIntroCloseup?: boolean;
  isMediumUpperBody?: boolean;
  targetBodyHeightPercent?: number;
  shotType?: string | null;
  cameraMovement?: string | null;
  resolvedBg?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
}): string {
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;
  const bg = params.resolvedBg || (params.isOutdoorCustom ? "outdoor location" : "indoor room");

  if (params.isIntroCloseup) {
    return (
      `CAMERA DISTANCE & COMPOSITION (DECOUPLED FROM BODY LOCK): ` +
      `Place KOC at a relaxed natural 35mm medium/3-4 tripod distance leaving clean open ` +
      `${params.isOutdoorCustom ? "background" : "empty wall"} headroom above her head and comfortable breathing room on both sides — ` +
      `NEVER crop tightly onto her face, and keep exact ${heightCm}cm/${weightKg}kg head-to-shoulder and arm proportions from her original full-body photo.`
    );
  }

  if (params.isMediumUpperBody) {
    return (
      `MEDIUM UPPER-BODY FRAMING LOCK (MID-THIGH UP — NO SHOES): ` +
      `Position the tripod at chest-to-eye level with a clean 45mm–50mm portrait perspective in "${bg}". ` +
      `Frame KOC Xu cleanly from MID-THIGH UP to just above her head (leaving comfortable headroom above her head and generous elbow room on both sides so both hands can dance/gesture cleanly without touching frame edges). ` +
      `Do NOT frame shoes or floor; keep her exact ${heightCm}cm/${weightKg}kg head-to-shoulder and slender waist proportions from Reference 2 100% intact.`
    );
  }

  if (params.isOutdoorCustom) {
    const angleNote = params.isDynamicOutdoorAngle
      ? `Compose "${params.shotType || "Full-body"}"${params.cameraMovement ? ` (${params.cameraMovement})` : ""} within the SAME outdoor/custom location ("${bg}"). `
      : `Shoot at a natural waist-to-chest height with a level 45mm–50mm portrait perspective in "${bg}". `;
    return (
      `OUTDOOR / CUSTOM BACKGROUND FULL-BODY COMPOSITION & FRAME SCALE (~70% HEAD-TO-SHOE-SOLE — DECOUPLED FROM BODY LOCK): ` +
      `${angleNote}` +
      `Frame Xu's full figure from top of head to bottom of shoe soles at ~70% of the vertical 9:16 frame height, ` +
      `leaving ~22–23% breathable open sky/scenery headroom above her head and ~7–8% clean ground/pathway margin below her uncropped shoes so the outdoor/custom scene breathes while her ${heightCm}cm/${weightKg}kg tall slender proportions from her original full-body reference stay 100% intact.`
    );
  }

  if (params.targetBodyHeightPercent && params.targetBodyHeightPercent >= 78) {
    const pct = Math.round(params.targetBodyHeightPercent);
    const headroomPct = Math.max(6, Math.round((100 - pct) * 0.55));
    const floorPct = Math.max(5, 100 - pct - headroomPct);
    return (
      `PAPER-DOLL MATCH-CUT FULL-BODY SCALE LOCK (~${pct}% FRAME HEIGHT — TRUE ${heightCm}cm PROPORTIONS): ` +
      `Shoot from a closer locked full-body tripod distance (~2.5–2.7 meters away) with the camera positioned at WAIST-TO-HIP HEIGHT (~100–110cm off the floor) using a completely level 50mm portrait perspective in "${bg}". ` +
      `Frame "${params.shotType || "Full-body centered"}" so Xu's entire figure from top of head to bottom of shoe soles occupies ~${pct}% of the vertical 9:16 frame height ` +
      `(leaving ~${headroomPct}% clean headroom above the top of her head and ~${floorPct}% floor margin below her uncropped shoes), ` +
      `centered strictly on the X=50% axis across every Look while keeping her tall slender ${heightCm}cm/${weightKg}kg ~7.5-head-tall silhouette and long lean legs from Reference 2 100% intact.`
    );
  }

  return (
    `INDOOR / CAFE CAMERA HEIGHT, DISTANCE & FULL-BODY SCALE LOCK (80–82% FRAME HEIGHT — TRUE ${heightCm}cm PROPORTIONS): ` +
    `Shoot from a closer natural full-body tripod distance (~2.5–2.7 meters away) with the camera positioned at WAIST-TO-HIP HEIGHT (~100–110cm off the floor) using a completely level 50mm portrait perspective in "${bg}". ` +
    `Frame "${params.shotType || "Full-body"}" so Xu's entire figure from top of head to bottom of shoe soles occupies ~80–82% of the vertical 9:16 frame height, ` +
    `leaving clean natural headroom (~10–12% of frame height above her head) and clean floor margin (~7–8%) below her uncropped shoes, with comfortable open space on both sides, ` +
    `keeping her tall slender ${heightCm}cm/${weightKg}kg ~7.5-head-tall silhouette and long lean legs from Reference 2 100% intact.`
  );
}

/**
 * Isolated Still-Photo Lookbook Body Lock (TikTok Photo Carousel ONLY — zero impact on Video flows).
 * Prioritizes Reference 2's actual underlying body geometry without competing adjectives
 * or unverified hardcoded geometric ratios.
 */
export function buildPhotoLookbookBodyLockDirective(params: {
  heightCm?: number | null;
  weightKg?: number | null;
}): string {
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;
  return [
    `- Preserve Xu's exact underlying slender body geometry from Reference 2 (${heightCm}cm / ${weightKg}kg supporting context): small naturally proportioned head (never enlarged to match close-up Reference 1), slender neck, delicate narrow shoulders, slim defined waist, narrow proportional hips, and long naturally tapered lean thighs, realistic kneecaps, and slender calves (never stiff mannequin-like or unnaturally thickened/shortened legs).`,
    `- Thick knitwear, scarves, coats, or layered garments add outer fabric volume only while keeping her slender underlying silhouette from Reference 2 intact.`,
  ].join("\n");
}

/**
 * Isolated Still-Photo Lookbook Camera & Framing directive (TikTok Photo Carousel ONLY).
 * Drops conflicting 50mm / 2.5-2.7m constraints and respects Reference 3's true perspective & room scale.
 * - Indoor fixed rooms: ~76-78% frame height, ~7-8% bottom floor margin.
 * - Outdoor / custom uploaded background (any bg other than fixed rooms): ~70% frame height, ~7-8% ground margin.
 */
export function buildPhotoLookbookCameraDirective(params: {
  isOutdoorCustom: boolean;
  isDynamicOutdoorAngle?: boolean;
  shotType?: string | null;
  cameraMovement?: string | null;
  resolvedBg?: string | null;
  useRoomAnchor?: boolean;
}): string {
  const bg =
    params.resolvedBg ||
    (params.isOutdoorCustom ? "Outdoor / Custom location" : "Fixed indoor room");

  if (params.isOutdoorCustom) {
    const angleClause =
      params.isDynamicOutdoorAngle && params.useRoomAnchor
        ? `Keep the same outdoor location ("${bg}"), sky palette, and ambient daylight from Reference 3 while shifting camera angle naturally by 15–25° for "${params.shotType || "Full-body"}".`
        : `Preserve the original outdoor/custom environment, perspective, depth of field, and ambient daylight of Reference 3 ("${bg}").`;
    return [
      `- Vertical 9:16 raw candid iPhone 1x main camera photograph shot from waist-to-hip height with a subtle ~5° flattering upward tilt (naturally elongating her legs and keeping her head petite while keeping background lines natural — never dramatic low-angle distortion, never high-angle top-down).`,
      `- ${angleClause}`,
      `- Frame Xu's full head-to-shoe-sole figure at ~70% of vertical 9:16 frame height, leaving ~22–23% breathable sky/scenery headroom above her head and ~7–8% clean ground margin below her uncropped shoes with grounded contact shadows.`,
    ].join("\n");
  }

  return [
    `- Vertical 9:16 raw candid iPhone 1x main camera photograph shot from waist-to-hip height with a subtle ~5° flattering upward tilt (naturally elongating her legs and keeping her head petite while keeping room doors and walls clean and natural — never dramatic low-angle distortion, never high-angle top-down, never telephoto compression).`,
    `- Preserve the original wide room architecture, perspective, furniture scale, and natural daylight of Reference 3 ("${bg}"; keep all interior lamps switched OFF). Do not distort room scale to force subject size.`,
    `- Frame Xu's full head-to-shoe-sole figure at ~76–78% of vertical 9:16 frame height with realistic human scale relative to room doors and furniture, clean upper headroom below the ceiling soffit, and ~7–8% open floor margin below her uncropped shoes with grounded contact shadows.`,
  ].join("\n");
}

/**
 * Converts a multi-beat video expression description (e.g. "Soft open-tooth smile transitioning to playful cheek puff")
 * into ONE single natural expression at capture time for static still photographs.
 */
export function extractSingleMomentExpressionForStill(
  rawExpression?: string | null
): string {
  const cleaned = (rawExpression || "").trim();
  if (!cleaned) {
    return "Bright lively eyes, soft relaxed closed-lip smile, gentle natural ±5° head tilt (single candid moment at shutter capture)";
  }

  const singleMoment = cleaned
    .split(
      /\s*(?:\btransitioning\s+(?:in)?to\b|\bshifting\s+(?:in)?to\b|\bturning\s+(?:in)?to\b|\bmoving\s+(?:in)?to\b|\bfollowed\s+by\b|,?\s*\bthen\b|\bbefore\s+snapping\s+into\b|\bbefore\s+shifting\s+into\b|\bwhile\s+transitioning\b)/i
    )[0]
    .replace(/[,;:\-–—]+$/g, "")
    .trim();

  const chosen = singleMoment.length >= 6 ? singleMoment : cleaned;
  return `${chosen} (SINGLE static candid expression captured cleanly at shutter moment — do NOT blend two sequential expressions)`;
}
