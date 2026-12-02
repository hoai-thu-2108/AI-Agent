import type { ProductCategory } from "@/types/agent";

/**
 * Skill 03 — Photorealistic Try-on & Veo 3 Camera Prompt Craft Skill
 * Distilled from Veo 3 Image-to-Video prompt engineering patterns (social-media-skills/veo-3)
 * and tailored for vertical 9:16 fashion/footwear fidelity.
 */
export function getVeoPromptCraftSkill(category: ProductCategory): string {
  const categoryMotionGuide =
    category === "dress"
      ? `- Dress-specific motion: subtle 20-35° body turn to show hemline drape and fabric sway; gentle hand brush along waist or skirt edge; avoid fast 360° spins that warp prints/slits.`
      : category === "footwear"
        ? `- Footwear-specific motion: low-angle tracking shot showing 1-2 slow confident steps on clean floor/pavement, gentle ankle tilt to showcase toe box, heel height, and sole profile.`
        : `- Clothing-specific motion: relaxed weight shift, subtle shoulder turn to reveal collar/buttons/fit, natural hand movement into pocket or lightly smoothing fabric texture.`;

  return `[SKILL: VEO 3 9:16 IMAGE-TO-VIDEO PROMPT CRAFT]
Structure EVERY veoVideoPrompt using this 4-layer order for maximum visual stability:
1. Subject & Product Lock: Explicitly anchor the KOC identity + exact garment/footwear details from the first frame (zero color shift, zero print morphing).
2. Micro-Motion (LOW motion_level):
   ${categoryMotionGuide}
   - Strictly NO lip movement / NO speaking (voiceover is added separately). Natural blink and relaxed soft smile only.
   - Keep hands natural and simple (avoid complex finger gestures near face/patterns).
3. Camera Trajectory: Use ONLY 1 smooth single-axis move per scene (slow handheld push-in, gentle vertical tilt, or locked static tripod with subtle breathing).
4. Lighting & Realism: Real UGC / editorial daylight, true-to-life fabric creases, natural skin texture, zero plastic AI sheen; natural subtle ambient sound only, no spoken dialogue, no music.`;
}

export function getTryOnPromptCraftSkill(category: ProductCategory): string {
  if (category === "footwear") {
    return `FOOTWEAR FIDELITY CRAFT: Ensure full-body framing includes the entire shoes down to the ground contact shadow; preserve exact toe shape, heel height, straps/laces, and sole thickness without distorting ankle/foot anatomy.`;
  }
  if (category === "dress") {
    return `DRESS FIDELITY CRAFT: Preserve exact neckline cut, sleeve structure, waistline cinch, slit height, hemline length, and realistic fabric drape/sheen (satin/chiffon/lace/tweed) with authentic body shadows.`;
  }
  return `GARMENT FIDELITY CRAFT: Preserve exact collar, buttons/zippers, pockets, print density, fabric weave, and natural fit/drape on the KOC's body proportions with authentic lighting shadows.`;
}

