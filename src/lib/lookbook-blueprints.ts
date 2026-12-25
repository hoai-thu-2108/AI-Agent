import { isDanceScene } from "@/lib/ai/skills/tiktok-dance-trends.skill";
import type {
  AudioBeatMap,
  BgmTrackItem,
  LookbookCampaignConfig,
  LookbookHookTheme,
  LookbookIntroStyle,
  LookbookTemplateId,
  ProductAnalysis,
  SceneActionBeat,
  SceneCameraAxisEnum,
  SceneFramingEnum,
  SceneTransitionHint,
  VideoBriefScene,
} from "@/types/agent";

export interface LookbookBlueprintSpec {
  id: LookbookTemplateId;
  blueprintVersion: string;
  refSource: string;
  creatorHandle: string;
  titleVi: string;
  shortTitleVi: string;
  subtitleVi: string;
  descriptionVi: string;
  /** Empirical ref metrics from docs/refs/Lookbook_3_Templates_Deep_Analysis.md */
  refMeasuredTotalSec: number;
  refMeasuredLookCount: number;
  refMeasuredLookSecMean: number;
  refMeasuredLookSecSd: number;
  /** Target edit duration per Look for KOC Xu (e.g. ref-39 slowed from 0.20s to 1.40s for outfit readability) */
  targetLookSec: number;
  /** Grounded tolerances derived from measured SD + Veo 3 / FFmpeg limits */
  clipDurationSec: 4 | 6 | 8;
  clipDurationToleranceSec: number;
  beatCutToleranceSec: number;
  /** Structured storyboard expectations */
  expectedFraming: SceneFramingEnum;
  expectedCameraAxis: SceneCameraAxisEnum;
  expectedTransitionHint: SceneTransitionHint;
  requiredActionBeats: Array<{
    beatType: string;
    startSec: number;
    endSec: number;
    labelVi: string;
    enDirective: string;
  }>;
  /** Adaptation rules for 2–6 looks + optional Intro */
  minLooks: number;
  maxLooks: number;
  recommendedRoomRegex: RegExp;
  bgmRefKeywords: string[];
  preferredBpmRange: [number, number];
  preferredMoodKeywords: string[];
  /** Detailed prompt directive for Agent 03 & Veo 3 */
  templateCloneDirective: string;
  postProdSummaryVi: string;
}

export const LOOKBOOK_BLUEPRINTS: Record<LookbookTemplateId, LookbookBlueprintSpec> = {
  paper_doll_match_cut: {
    id: "paper_doll_match_cut",
    blueprintVersion: "ref-39@v1",
    refSource: "docs/refs/ref-39.mp4",
    creatorHandle: "@mania.cutie",
    titleVi: "Template 1 · Paper-Doll Thay Đồ",
    shortTitleVi: "Paper-Doll Match-Cut",
    subtitleVi: "Style @mania.cutie (ref-39 · giữ ≥85% clip ~3.5s/Look · 2 biểu cảm chuyển nhịp · hợp 5–8 set)",
    descriptionVi:
      "Khóa chân máy trục giữa 100%, đứng trực diện thay đồ mượt theo beat — giữ ~3.5s/Look (≥85% clip 4s) với 2 biểu cảm chuyển nhịp & động tác rõ nét để người xem ngắm kỹ từng bộ váy.",
    refMeasuredTotalSec: 6.7,
    refMeasuredLookCount: 31,
    refMeasuredLookSecMean: 0.2,
    refMeasuredLookSecSd: 0.06,
    targetLookSec: 3.5,
    clipDurationSec: 4,
    clipDurationToleranceSec: 0.5,
    beatCutToleranceSec: 0.25,
    expectedFraming: "full_body_centered",
    expectedCameraAxis: "static_tripod_locked",
    expectedTransitionHint: "match_cut",
    requiredActionBeats: [
      {
        beatType: "axis_hold",
        startSec: 0.0,
        endSec: 1.5,
        labelVi: "Đứng trục giữa X=50% trực diện, đánh hông nhẹ hoặc nhấc nhẹ 1 chân mở dáng chuẩn Paper-Doll",
        enDirective:
          "0.0-1.5s: Start front-facing centered on the locked floor axis (X=50%) with calm, cool neutral editorial expression (relaxed closed lips, steady direct lens gaze — ZERO exaggerated grin or off-axis turn) and an effortless micro weight-shift or subtle 1-foot step-in on axis.",
      },
      {
        beatType: "micro_pose",
        startSec: 1.5,
        endSec: 3.5,
        labelVi: "Micro-pose đa dạng trên trục (vuốt tóc, bước nhẹ 1 nhịp, đánh hông, nghiêng đầu ±5°, chạm túi/váy/cổ áo)",
        enDirective:
          "1.5-3.5s: Perform ONE distinct, varied on-axis fashion micro-pose per Look staying centered on X=50% — rotate naturally across Looks from the authentic ref-39 bank: (a) light hair sweep / tucking a strand behind the ear, (b) subtle single-step weight shift forward/back on the spot with gentle hip-pop, (c) ±5° head tilt with slight shoulder angle, (d) graceful hand touch on real visible bag strap, collar, knit sleeve, or flared skirt hem — NEVER invent handheld props like phones; maintain poised cool-neutral editorial expression (ZERO 180° turns, ZERO open-tooth laugh, ZERO eyes closed).",
      },
      {
        beatType: "axis_reset",
        startSec: 3.5,
        endSec: 4.0,
        labelVi: "Look 1..N-1 giữ đỉnh pose mượt xuyên nhịp cắt (không thu tay về phí giây); chỉ Look cuối mới hạ tay chốt dáng kết",
        enDirective:
          "3.5-4.0s: For Look 1 through Look N-1, HOLD and carry the peak micro-pose smoothly through the beat cut on X=50% (DO NOT waste the final second dropping the hand back down or resetting to a stiff neutral stance before the cut). ONLY on the final Look (Look N), gently relax the hand and settle cleanly onto a poised closing stance.",
      },
    ],
    minLooks: 2,
    maxLooks: 10,
    recommendedRoomRegex: /phòng khách|toàn thân/i,
    bgmRefKeywords: ["ref-39", "ref 39", "mania", "paper", "#34", "34"],
    preferredBpmRange: [118, 134],
    preferredMoodKeywords: ["beat", "house", "upbeat", "ootd", "remix", "tươi"],
    templateCloneDirective: `BLUEPRINT ref-39@v1 — "PAPER-DOLL MATCH-CUT" (@mania.cutie · 3.5s/Look ≥85% clip):
- Framing: full_body_centered (100% locked static tripod, head-to-toe front-facing centered X=50%, occupying ~80–82% of vertical 9:16 frame height indoor with ~10–12% headroom and ~7–8% floor margin, or ~70% outdoor/custom uploaded background with ~22–23% headroom and ~7–8% ground margin in template_clone mode).
- Camera Axis: static_tripod_locked (ZERO pan, ZERO zoom, identical camera distance & floor horizon across EVERY Look so outfits match-cut 1:1 on the exact same body silhouette).
- Expression Lock (Template Clone 1:1): Cool, calm, neutral minimalist fashion-editorial expression with relaxed closed lips and steady gaze into the lens (STRICTLY ZERO open-tooth smile, ZERO exaggerated grin, ZERO winking, ZERO pouting, ZERO closed eyes, ZERO bashful/surprised acting).
- Pose Variety Bank (rotate so consecutive Looks NEVER repeat the same micro-pose, while staying centered on X=50% — ZERO 180° spins, ZERO stepping off-axis, ZERO back-turned poses, ZERO invented phones/props):
  * Light hair sweep / tucking a strand behind the ear with soft wrist.
  * Subtle 1-step forward/back weight shift on the spot with relaxed knee & gentle hip-pop.
  * Delicate ±5° head tilt + angled shoulder silhouette to highlight off-shoulder/collar/neckline.
  * Graceful fingertips touching ONLY real visible outfit details (bag strap, knit sleeve, ribbed collar, cardigan hem, pleated skirt drape).
- Required 3-beat choreography (4s clip, trimmed to ~3.4-3.5s):
  1) 0.0-1.5s [axis_hold]: Front-facing centered X=50% poised stance with calm neutral editorial gaze and natural weight-shift opening.
  2) 1.5-3.5s [micro_pose]: Distinct on-axis ref-39 micro-pose from the bank above (hair sweep, micro-step + hip-pop, ±5° head tilt, or real bag/garment touch) with cool neutral expression.
  3) 3.5-4.0s [axis_reset]: CRITICAL CUT PACING — For Look 1..N-1, hold & flow smoothly on the peak pose right into the beat cut (STRICTLY DO NOT drop/lower the hand back to neutral or write "thu tay về / thả tay về" on intermediate Looks — that wastes cuttable frames!). ONLY on the final Look (Look N), gently lower the hand into a clean closing stance.`,
    postProdSummaryVi:
      "Hard cut bắt beat, Clean Seoul + Glow nhẹ, Typography tối giản đỉnh khung, Loudness -14 LUFS & Loop Ending",
  },

  doorway_walk_editorial: {
    id: "doorway_walk_editorial",
    blueprintVersion: "ref-40@v1",
    refSource: "docs/refs/ref-40.mp4",
    creatorHandle: "@heynew_girl4",
    titleVi: "Template 2 · Bước Từ Cửa Editorial",
    shortTitleVi: "Doorway Walk-In",
    subtitleVi: "Style @heynew_girl4 (ref-40 · Ingredients to Video · 6s/Look · hợp 4–7 set)",
    descriptionVi:
      "Bước từ cửa bên trái vào giữa phòng, dừng chính diện khoe phom + giày rồi quay lưng bước lại vào cửa trái (Google Flow Ingredients to Video · 6s).",
    refMeasuredTotalSec: 18.55,
    refMeasuredLookCount: 7,
    refMeasuredLookSecMean: 2.65,
    refMeasuredLookSecSd: 0.33,
    targetLookSec: 5.5,
    clipDurationSec: 6,
    clipDurationToleranceSec: 0.5,
    beatCutToleranceSec: 0.35,
    expectedFraming: "full_body_hallway",
    expectedCameraAxis: "static_tripod_locked",
    expectedTransitionHint: "match_cut",
    requiredActionBeats: [
      {
        beatType: "doorway_enter",
        startSec: 0.0,
        endSec: 1.5,
        labelVi: "Bước mượt từ lối hành lang bên phải ra trung tâm phòng",
        enDirective:
          "0.0-1.5s: She steps smoothly out from the open right hallway doorway into center room with an effortless natural stride, eyes glancing briefly toward her step before lifting warmly to camera.",
      },
      {
        beatType: "center_pause_3_4",
        startSec: 1.5,
        endSec: 3.5,
        labelVi: "Dừng chính diện giữa phòng khoe phom, chạm nhẹ quai túi/vạt áo, xoay nhẹ vai",
        enDirective:
          "1.5-3.5s: She pauses facing forward in center frame to showcase the outfit silhouette, shifting weight gracefully onto one hip, fingers lightly touching her bag strap or garment hem with a relaxed closed-lip smile and gentle shoulder angle.",
      },
      {
        beatType: "doorway_exit",
        startSec: 3.5,
        endSec: 5.5,
        labelVi: "Xoay mượt sang phải khoe dáng lưng & bước khuất lại vào hành lang phải",
        enDirective:
          "3.5-5.5s: She pivots smoothly to her right, revealing the back drape and natural fabric movement as she walks calmly back through the right hallway doorway.",
      },
    ],
    minLooks: 2,
    maxLooks: 10,
    recommendedRoomRegex: /cửa|lối|ootd|giày/i,
    bgmRefKeywords: ["ref-40", "ref 40", "heynew", "doorway", "#35", "35"],
    preferredBpmRange: [95, 118],
    preferredMoodKeywords: ["r&b", "chill", "editorial", "ootd", "nhẹ", "douyin"],
    templateCloneDirective: `BLUEPRINT ref-40@v1 — "DOORWAY WALK-IN / WALK-OUT EDITORIAL" (@heynew_girl4 · Google Flow Ingredients to Video · 6s):
- Mode: Google Flow "Ingredients to Video" using Ingredient 1 (Look full-body front photo) and Ingredient 2 (KOC Face Lock photo), plus optional empty room background with open hallway doorway on the right.
- Framing & Perspective: Vertical 9:16 locked eye-level static tripod in a bright minimalist apartment living room with warm off-white walls, dark walnut wood floor, and open right hallway doorway; true-to-life 35mm perspective, tall slender 167cm/48kg proportions with long natural legs.
- Required 3-beat choreography (6s clip, ~130-145 words clean cinematic prose):
  1) 0.0-1.5s [doorway_enter]: Steps smoothly out from the open right hallway doorway into center room with an effortless natural stride.
  2) 1.5-3.5s [center_pause_3_4]: Pauses facing forward in center frame to showcase the outfit silhouette, shifting weight onto one hip, fingers lightly touching bag strap or hem, relaxed closed-lip smile.
  3) 3.5-5.5s [doorway_exit]: Pivots smoothly right revealing back drape and walks calmly back through the right hallway doorway.`,
    postProdSummaryVi:
      "Hard cut khớp nhịp cửa, nhãn Look 1..N mép trái tinh tế, Warm Editorial + Vignette nhẹ, Loudness -14 LUFS",
  },

  indoor_haul_detail: {
    id: "indoor_haul_detail",
    blueprintVersion: "ref-41@v1",
    refSource: "docs/refs/ref-41.mp4",
    creatorHandle: "@quinneeeee",
    titleVi: "Template 3 · POV Try-On Chic",
    shortTitleVi: "POV Try-On Chic",
    subtitleVi: "Style @quinneeeee (ref-41 · 2–3 Looks sâu)",
    descriptionVi:
      "Tự tin, thời thượng: đánh hông, xoay 360° hất tóc / chỉnh kính mát + bước gần camera khoe cận chất liệu & phụ kiện.",
    refMeasuredTotalSec: 18.27,
    refMeasuredLookCount: 2,
    refMeasuredLookSecMean: 7.85,
    refMeasuredLookSecSd: 0.85,
    targetLookSec: 7.85,
    clipDurationSec: 8,
    clipDurationToleranceSec: 0.5,
    beatCutToleranceSec: 0.4,
    expectedFraming: "full_body_to_closeup",
    expectedCameraAxis: "static_tripod_step_in",
    expectedTransitionHint: "beat_drop",
    requiredActionBeats: [
      {
        beatType: "chic_stance",
        startSec: 0.0,
        endSec: 2.8,
        labelVi: "Đứng toàn thân tự tin đánh hông nhẹ, chỉnh kính/chạm quai túi",
        enDirective:
          "0.0-2.8s: Confident full-body stance with subtle hip pop and one foot forward showcasing boots/shoes; thumb and index finger lightly adjust sunglasses temple or rest on hip/bag.",
      },
      {
        beatType: "turn_360_hair_flip",
        startSec: 2.8,
        endSec: 5.6,
        labelVi: "Xoay lưng 180–360° hất tóc mượt khoe phom lưng áo & túi",
        enDirective:
          "2.8-5.6s: Smooth 180-360° turn with relaxed splayed-finger hair flip showing back fit and handbag, glancing back over shoulder with chic half-smile.",
      },
      {
        beatType: "step_in_detail",
        startSec: 5.6,
        endSec: 8.0,
        labelVi: "Bước tiến gần camera (ngực–đùi) lướt ngón tay khoe chất vải & cúc/thắt lưng",
        enDirective:
          "5.6-8.0s: Step confidently closer toward camera (framing transitions into chest-to-thigh detail) while fingertips lightly brush neckline, buttons, or belt before beat-drop cut.",
      },
    ],
    minLooks: 2,
    maxLooks: 10,
    recommendedRoomRegex: /phòng khách|toàn thân|cửa/i,
    bgmRefKeywords: ["ref-41", "ref 41", "quinneeeee", "pov", "#36", "36"],
    preferredBpmRange: [92, 115],
    preferredMoodKeywords: ["hip", "club", "beat", "drop", "r&b", "chic", "remix"],
    templateCloneDirective: `BLUEPRINT ref-41@v1 — "POV OFFICIAL TRY-ON CHIC" (@quinneeeee):
- Framing: full_body_to_closeup (static eye-level tripod in bright minimalist room; KOC starts full-body then steps closer to chest-to-thigh detail).
- Camera Axis: static_tripod_step_in (locked camera, subject creates zoom-in energy by stepping closer).
- Required 3-beat choreography (8s clip):
  1) 0.0-2.8s [chic_stance]: Confident full-body hip-pop pose, subtle chin-up smirk, thumb+index fingers adjusting sunglasses or bag strap.
  2) 2.8-5.6s [turn_360_hair_flip]: Fluid 180-360° spin with natural hair flip and over-the-shoulder glance back at camera.
  3) 5.6-8.0s [step_in_detail]: Step forward toward lens into chest-to-thigh close-up, fingertips brushing buttons/waistband/fabric texture right onto the beat drop.`,
    postProdSummaryVi:
      "Header 'POV Try On' 1s đầu, Cut bắt beat drop + Zoom Punch-in nhẹ, Clean Seoul sắc nét, Loudness -14 LUFS",
  },
};

export interface RankedTemplateRecommendation {
  templateId: LookbookTemplateId;
  rank: 1 | 2 | 3;
  badgeVi: string;
  reasonVi: string;
  blueprint: LookbookBlueprintSpec;
}

/**
 * Empirically grounded template ranking by set count (from ref-39/40/41 analysis).
 * - 2–3 sets: #1 indoor_haul_detail (ref-41), #2 doorway_walk_editorial (ref-40), #3 paper_doll_match_cut (ref-39)
 * - 4 sets:   #1 doorway_walk_editorial (ref-40), #2 paper_doll_match_cut (ref-39), #3 indoor_haul_detail (ref-41)
 * - 5–6 sets: #1 paper_doll_match_cut (ref-39), #2 doorway_walk_editorial (ref-40), #3 indoor_haul_detail (ref-41)
 */
export function rankTemplatesForSetCount(
  setCount: number
): RankedTemplateRecommendation[] {
  const count = Math.max(2, Math.min(8, Math.round(setCount || 2)));

  let order: Array<{ id: LookbookTemplateId; reasonVi: string }>;
  if (count <= 3) {
    order = [
      {
        id: "indoor_haul_detail",
        reasonVi: `Với ${count} set, ref-41 (mẫu 2–3 Look) cho phép diễn sâu toàn thân + xoay 360° + bước cận chất liệu (tổng ~14–18s rất cuốn).`,
      },
      {
        id: "doorway_walk_editorial",
        reasonVi: `Phù hợp nhịp bước từ cửa thanh lịch (~2.65s/Look), giữ video gọn nhẹ ~9–11s.`,
      },
      {
        id: "paper_doll_match_cut",
        reasonVi: `Mẫu ref-39 thiên về thay đồ liên hoàn nhiều set (5–8 set); với ${count} set video sẽ khá ngắn.`,
      },
    ];
  } else if (count === 4) {
    order = [
      {
        id: "doorway_walk_editorial",
        reasonVi: `4 set khớp nhất với nhịp bước vào–dừng–bước ra (~2.65s/Look) của ref-40, tổng thời lượng ~11–13s cực vừa mắt.`,
      },
      {
        id: "paper_doll_match_cut",
        reasonVi: `Thay đồ trục đứng bắt beat mượt cho 4 set (~1.4s/Look), hợp khi muốn khoe rõ bảng màu đối lập.`,
      },
      {
        id: "indoor_haul_detail",
        reasonVi: `Nếu dùng 4 set cần cắt gọn từng góc để tránh video quá dài (>20s).`,
      },
    ];
  } else {
    order = [
      {
        id: "paper_doll_match_cut",
        reasonVi: `Với ${count} set, ref-39 (mẫu gốc nhiều set nhất ~31 cắt nhanh 0.2s/set) là chuẩn nhất — bản Xu giữ đúng trục đứng khóa cứng nhưng làm chậm nhịp xuống ~1.4s/Look để người xem kịp nhìn rõ từng bộ.`,
      },
      {
        id: "doorway_walk_editorial",
        reasonVi: `Ref-40 (mẫu gốc 7 Look · 2.65s/Look) cũng chạy rất mượt với ${count} set theo nhịp bước qua cửa (~${Math.round(count * 2.5)}s).`,
      },
      {
        id: "indoor_haul_detail",
        reasonVi: `Nhiều góc quay chi tiết nên ${count} set dễ làm video dài và giảm tỷ lệ xem hết.`,
      },
    ];
  }

  return order.map((entry, idx) => ({
    templateId: entry.id,
    rank: (idx + 1) as 1 | 2 | 3,
    badgeVi:
      idx === 0 ? "Phù hợp nhất #1" : idx === 1 ? "Hợp #2" : "Khá hợp #3",
    reasonVi: entry.reasonVi,
    blueprint: LOOKBOOK_BLUEPRINTS[entry.id],
  }));
}

/**
 * 2-tier BGM matching for a Lookbook template:
 * - Tier 1: Exact ref/template track in /bgm (e.g. ref-39/40/41 or #34/#35/#36)
 * - Tier 2: Best BPM + mood match (supports `excludeAudioUrl` for "Đổi bài cùng vibe")
 */
export function pickTemplateMatchedBgm<T extends Omit<BgmTrackItem, "createdAt">>(
  tracks: T[],
  templateId: LookbookTemplateId,
  excludeAudioUrl?: string | null
): { track: T | null; tier: "template_exact" | "vibe_match" | "none" } {
  if (!tracks.length) return { track: null, tier: "none" };
  const bp = LOOKBOOK_BLUEPRINTS[templateId];
  const candidates = excludeAudioUrl
    ? tracks.filter((t) => t.audioUrl !== excludeAudioUrl)
    : tracks;
  const pool = candidates.length > 0 ? candidates : tracks;

  // Tier 1: Direct ref/template match (only when not explicitly cycling away from exact track)
  if (!excludeAudioUrl) {
    const exact = pool.find((t) => {
      const hay = `${t.title} ${t.moodTag || ""}`.toLowerCase();
      return bp.bgmRefKeywords.some((kw) => hay.includes(kw.toLowerCase()));
    });
    if (exact) {
      return { track: exact, tier: "template_exact" };
    }
  }

  // Tier 2: Score by BPM range + mood tags + beat drop availability
  let best = pool[0];
  let bestScore = -999;
  const [minBpm, maxBpm] = bp.preferredBpmRange;

  for (const t of pool) {
    let score = 0;
    const hay = `${t.title} ${t.moodTag || ""}`.toLowerCase();
    for (const kw of bp.preferredMoodKeywords) {
      if (hay.includes(kw)) score += 15;
    }
    if (typeof t.bpm === "number" && t.bpm > 0) {
      if (t.bpm >= minBpm && t.bpm <= maxBpm) score += 30;
      else if (Math.abs(t.bpm - (minBpm + maxBpm) / 2) <= 20) score += 12;
    }
    if (t.beatMapJson?.beatDropSec && t.beatMapJson.beatDropSec > 1.2) {
      score += 18;
    }
    if (t.beatMapJson?.energyCurve === "slow_build_then_drop" || t.beatMapJson?.energyCurve === "steady_upbeat") {
      score += 12;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }

  return { track: best, tier: "vibe_match" };
}

/** Master Intro Bundle Tease prompts — anatomically safe hands (NO floating metal hangers!) */
export function buildIntroBundlePromptDirective(params: {
  introStyle: LookbookIntroStyle;
  setCount: number;
  colorSummary: string;
}): string {
  const { introStyle, setCount, colorSummary } = params;
  if (introStyle === "rack_touch") {
    return `INTRO BUNDLE TEASE — STYLE B ("PAJAMA HOME LOOK + MINIMALIST RACK TOUCH", anatomically 100% natural, ZERO floating hangers):
- REQUIRED HOME PAJAMA OUTFIT (BEFORE TRANSFORMATION): KOC Xu wears a cute, cozy home pajama set (soft pastel cotton/modal short-sleeve button-up pajama top + matching comfy pajama shorts, fresh bare face with zero heavy makeup, relaxed home barefoot/house-slippers vibe) standing beside a sleek minimalist wooden/matte-white A-frame garment rack inside the exact locked room.
- The ${setCount} outfits (${colorSummary}) hang neatly and naturally on thick wooden hangers ALREADY resting solidly on the rack bar (KOC is NOT holding hanger hooks in mid-air).
- Natural Hand & Arm Motion (4s, single clear intent): One hand stays lightly resting on the hanging garments on the rack (dedicated to the rack, never simultaneously reaching for hair) while ONLY the free arm lifts smoothly to waist/chest height and sweeps outward to the side with soft relaxed fingers presenting the outfits.`;
  }

  return `INTRO BUNDLE TEASE — STYLE A ("PAJAMA HOME LOOK + FOREARM-DRAPED BUNDLE & ARM-SWEEP GESTURE", anatomically 100% natural, ZERO hangers):
- REQUIRED HOME PAJAMA OUTFIT (BEFORE TRANSFORMATION): KOC Xu wears a cute, cozy home pajama set (soft pastel cream/light-pink cotton-modal pajama top + matching comfy pajama shorts, fresh bare face with zero heavy makeup, natural home vibe) standing relaxed in the exact locked room.
- ZERO hangers and ZERO metal hooks: The neatly folded/draped stack of ${setCount} outfits (${colorSummary}) is draped securely over ONE forearm/bent arm at waist-to-chest height so the layered fabric textures and color palette are clearly visible. That carrying forearm remains dedicated to supporting the bundle throughout (never reaching up to tuck hair).
- Natural Arm-Sweep Presentation Gesture (4s, single clear intent): Her OTHER free arm starts relaxed down at her side, bends smoothly up to align horizontally with the draped clothes on her opposite forearm, then opens/sweeps outward in a soft natural arc to the side with relaxed, softly curved fingers (inviting "let's try these on" gesture — real-time 1.0x cadence, ZERO stiff mittens or theatrical AI motion).`;
}

/** Deterministic helper: detect whether a Lookbook config or product is in TikTok Photo Carousel mode */
export function isLookbookPhotoMode(
  configOrProduct?:
    | LookbookCampaignConfig
    | { analysis?: ProductAnalysis | null }
    | null
): boolean {
  if (!configOrProduct) return false;
  if ("outputMode" in configOrProduct) {
    return configOrProduct.outputMode === "photo_carousel";
  }
  if ("analysis" in configOrProduct) {
    return (
      configOrProduct.analysis?.lookbookConfig?.outputMode === "photo_carousel"
    );
  }
  return false;
}

/** Deterministic helper: detect whether a product/campaign is a Lookbook campaign */
export function isLookbookCampaign(product?: {
  notes?: string | null;
  analysis?: ProductAnalysis | null;
} | null): boolean {
  if (!product) return false;
  if (product.analysis?.lookbookConfig?.isLookbook) return true;
  if (typeof product.notes === "string" && product.notes.includes("Chế độ Video Lookbook")) {
    return true;
  }
  return false;
}

/** Resolve LookbookCampaignConfig with safe legacy fallback for older Lookbook campaigns */
export function resolveLookbookConfig(
  product?: {
    notes?: string | null;
    analysis?: ProductAnalysis | null;
    stylingItems?: Array<{ wardrobeItemId?: number | null }> | null;
  } | null
): LookbookCampaignConfig | null {
  if (!product || !isLookbookCampaign(product)) return null;
  if (product.analysis?.lookbookConfig?.isLookbook) {
    return product.analysis.lookbookConfig;
  }
  // Legacy fallback: infer from notes & stylingItems
  const notes = product.notes || "";
  let templateId: LookbookTemplateId = "paper_doll_match_cut";
  if (/doorway|bước từ cửa|heynew/i.test(notes)) {
    templateId = "doorway_walk_editorial";
  } else if (/pov|quinneeeee|xoay 360/i.test(notes)) {
    templateId = "indoor_haul_detail";
  }
  let hookTheme: LookbookHookTheme = "color_pairing";
  if (/tryon_haul_rating/i.test(notes)) hookTheme = "tryon_haul_rating";
  else if (/occasion_styling/i.test(notes)) hookTheme = "occasion_styling";
  else if (/clean_no_text/i.test(notes)) hookTheme = "clean_no_text";

  const wardrobeItemIds = (product.stylingItems ?? [])
    .map((s) => s.wardrobeItemId)
    .filter((id): id is number => typeof id === "number" && id > 0);

  return {
    isLookbook: true,
    templateId,
    blueprintVersion: LOOKBOOK_BLUEPRINTS[templateId].blueprintVersion,
    hookTheme,
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "template_clone",
    nailPresetId: "auto_ai",
    wardrobeItemIds,
  };
}

// ============================================================================
// STRICT > 98.00 / 100 STORYBOARD FIDELITY EVALUATOR (STEP 2 ONLY)
// Agreed contract with Codex:
// - Evaluates structured per-scene fields (NO free-text keyword grep)
// - Missing blueprint / required structured fields / beatMap (when required) => UNSCORABLE
// - 4 Hard Gates (G1..G4): failing any gate => FAIL regardless of score
// - 6 weighted components (S1..S6) summing to 100.00 (2 decimal places, NO rounding up)
// - 95.00 is diagnostic tier only; PASS strictly requires allHardGatesPassed && rawScore > 98
// ============================================================================

export type StoryboardFidelityStatus = "PASS" | "FAIL" | "UNSCORABLE";

export interface StoryboardGateResult {
  id: "G1" | "G2" | "G3" | "G4";
  labelVi: string;
  passed: boolean;
  reasonVi?: string;
}

export interface StoryboardComponentScore {
  id: "S1" | "S2" | "S3" | "S4" | "S5" | "S6";
  labelVi: string;
  maxPoints: number;
  earnedPoints: number;
  detailVi: string;
}

export interface LookbookStoryboardFidelityReport {
  status: StoryboardFidelityStatus;
  /** Raw score with 2 decimal places (null when UNSCORABLE) */
  rawScore: number | null;
  /** Diagnostic band: 'pass_gt_98' | 'near_miss_95_to_98' | 'below_95' | 'gate_failed' | 'unscorable' */
  diagnosticTier:
    | "pass_gt_98"
    | "near_miss_95_to_98"
    | "below_95"
    | "gate_failed"
    | "unscorable";
  blueprintVersion: string | null;
  allHardGatesPassed: boolean;
  gates: StoryboardGateResult[];
  components: StoryboardComponentScore[];
  missingFields: string[];
  summaryVi: string;
}

function floorTo2(n: number): number {
  return Math.floor(n * 100 + 1e-9) / 100;
}

export function scoreLookbookStoryboard(
  config: LookbookCampaignConfig,
  brief: Pick<Parameters<typeof evaluateLookbookStoryboardFidelity>[0], "scenes" | "audioBeatMap"> & {
    bgmTrackUrl?: string | null;
  }
): LookbookStoryboardFidelityReport {
  if (isLookbookPhotoMode(config)) {
    const scenes = brief.scenes ?? [];
    const expectedCount = config.wardrobeItemIds.length;
    const hasAllLooks = scenes.length >= Math.max(2, expectedCount);
    const allHavePoseAndExpr =
      scenes.length > 0 &&
      scenes.every(
        (s) =>
          (s.actionDescription || "").trim().length >= 12 &&
          (s.expressionAndGaze || "").trim().length >= 8
      );
    const uniquePoses = new Set(
      scenes.map((s) => (s.actionDescription || "").trim().toLowerCase())
    ).size;
    const score =
      scenes.length === 0
        ? null
        : Math.round(
            ((hasAllLooks ? 45 : 25) +
              (allHavePoseAndExpr ? 35 : 20) +
              (uniquePoses >= scenes.length ? 20 : 12)) *
              100
          ) / 100;
    const passed = score !== null && score >= 95 && hasAllLooks && allHavePoseAndExpr;
    return {
      status: score === null ? "UNSCORABLE" : passed ? "PASS" : "FAIL",
      rawScore: score,
      diagnosticTier: score === null ? "unscorable" : passed ? "pass_gt_98" : "gate_failed",
      blueprintVersion: "photo-carousel@v1",
      allHardGatesPassed: hasAllLooks && allHavePoseAndExpr && uniquePoses >= scenes.length,
      missingFields: [],
      summaryVi:
        score === null
          ? "Chưa sinh kịch bản Pose & Biểu cảm cho bộ Ảnh Lookbook."
          : passed
            ? `Bộ Ảnh Lookbook đạt ${score.toFixed(0)}/100 — đủ ${scenes.length} Look với pose & biểu cảm đa dạng.`
            : `Bộ Ảnh Lookbook đạt ${score.toFixed(0)}/100 — kiểm tra lại mô tả pose/biểu cảm cho đủ ${expectedCount} Look.`,
      gates: [
        {
          id: "G1",
          labelVi: "Đủ số lượng Look",
          passed: hasAllLooks,
          reasonVi: hasAllLooks
            ? undefined
            : `Cần đủ ${expectedCount} Look (hiện có ${scenes.length}).`,
        },
        {
          id: "G2",
          labelVi: "Pose dáng & biểu cảm riêng từng Look",
          passed: allHavePoseAndExpr && uniquePoses >= scenes.length,
          reasonVi:
            allHavePoseAndExpr && uniquePoses >= scenes.length
              ? undefined
              : "Mỗi Look cần mô tả pose & biểu cảm tự nhiên riêng biệt.",
        },
      ],
      components: [
        {
          id: "S1",
          labelVi: "Số lượng Look",
          earnedPoints: hasAllLooks ? 45 : 25,
          maxPoints: 45,
          detailVi: `${scenes.length}/${expectedCount} Look`,
        },
        {
          id: "S2",
          labelVi: "Pose & Biểu cảm",
          earnedPoints: allHavePoseAndExpr ? 35 : 20,
          maxPoints: 35,
          detailVi: allHavePoseAndExpr ? "Đủ pose & biểu cảm từng Look" : "Thiếu mô tả pose/biểu cảm",
        },
        {
          id: "S3",
          labelVi: "Độ đa dạng dáng",
          earnedPoints: uniquePoses >= scenes.length ? 20 : 12,
          maxPoints: 20,
          detailVi: `${uniquePoses}/${scenes.length} dáng pose riêng biệt`,
        },
      ],
    };
  }
  return evaluateLookbookStoryboardFidelity({
    templateId: config.templateId,
    blueprintVersion: config.blueprintVersion,
    hookTheme: config.hookTheme,
    includeIntroBundle: config.includeIntroBundle,
    expectedWardrobeItemIds: config.wardrobeItemIds,
    scenes: brief.scenes,
    audioBeatMap: brief.audioBeatMap,
    requireBeatMap: Boolean(brief.bgmTrackUrl),
  });
}

export interface LookbookRegenerateGuardResult {
  blocked: boolean;
  reasonsVi: string[];
  messageVi: string | null;
}

/**
 * Fail-closed guard for PATCH /api/products/lookbook:
 * Prevents regenerating storyboard scenes on a brief that already has images, QA,
 * video clips, voiceover, final MP4, or approved image gate — avoiding sceneNumber
 * shifts (e.g. toggling Intro ON/OFF) that would misalign or orphan existing media.
 */
export function checkLookbookRegenerateBlocked(asset?: {
  masterTryOnImageUrl?: string | null;
  imagesApproved?: boolean | null;
  qaReport?: unknown;
  voiceoverAudioUrl?: string | null;
  finalMp4Url?: string | null;
  sceneAssets?: Array<{
    angleImageUrl?: string | null;
    videoUrl?: string | null;
    qaReport?: unknown;
    veoOperationName?: string | null;
  }> | null;
} | null): LookbookRegenerateGuardResult {
  if (!asset) {
    return { blocked: false, reasonsVi: [], messageVi: null };
  }

  const reasonsVi: string[] = [];
  if (asset.imagesApproved) {
    reasonsVi.push("đã duyệt Bộ Ảnh (imagesApproved)");
  }
  const sceneList = asset.sceneAssets ?? [];
  const imageCount = sceneList.filter((sa) => Boolean(sa.angleImageUrl)).length;
  const qaCount =
    sceneList.filter((sa) => Boolean(sa.qaReport)).length +
    (asset.qaReport ? 1 : 0);
  const clipCount = sceneList.filter(
    (sa) => Boolean(sa.videoUrl || sa.veoOperationName)
  ).length;

  if (imageCount > 0 || asset.masterTryOnImageUrl) {
    reasonsVi.push(
      imageCount > 0
        ? `đã có ${imageCount} ảnh Look/cảnh`
        : "đã có ảnh Master/Room Anchor"
    );
  }
  if (qaCount > 0) {
    reasonsVi.push(`đã có ${qaCount} kết quả chấm QA`);
  }
  if (clipCount > 0) {
    reasonsVi.push(`đã có ${clipCount} clip video Veo 3`);
  }
  if (asset.voiceoverAudioUrl) {
    reasonsVi.push("đã có file giọng đọc");
  }
  if (asset.finalMp4Url) {
    reasonsVi.push("đã có video MP4 thành phẩm");
  }

  if (reasonsVi.length === 0) {
    return { blocked: false, reasonsVi: [], messageVi: null };
  }

  return {
    blocked: true,
    reasonsVi,
    messageVi: `Không thể sinh lại Storyboard vì Brief này ${reasonsVi.join(", ")}. Việc sinh lại (đặc biệt khi bật/tắt Intro) sẽ làm lệch số thứ tự cảnh với media đang có. Hãy tạo chiến dịch Lookbook mới nếu muốn đổi Template hoặc Intro.`,
  };
}

export function evaluateLookbookStoryboardFidelity(params: {
  templateId?: LookbookTemplateId | null;
  blueprintVersion?: string | null;
  hookTheme?: LookbookHookTheme | null;
  includeIntroBundle: boolean;
  expectedWardrobeItemIds: number[];
  scenes: VideoBriefScene[];
  audioBeatMap?: AudioBeatMap | null;
  requireBeatMap?: boolean;
}): LookbookStoryboardFidelityReport {
  const missingFields: string[] = [];

  if (!params.templateId || !(params.templateId in LOOKBOOK_BLUEPRINTS)) {
    missingFields.push("templateId / blueprintVersion");
  }
  if (!params.hookTheme) {
    missingFields.push("hookTheme");
  }
  if (!Array.isArray(params.expectedWardrobeItemIds) || params.expectedWardrobeItemIds.length < 2) {
    missingFields.push("expectedWardrobeItemIds (>= 2)");
  }
  if (!Array.isArray(params.scenes) || params.scenes.length === 0) {
    missingFields.push("scenes");
  }
  if (params.requireBeatMap && !params.audioBeatMap?.recommendedCutsSec?.some(t => Number.isFinite(t) && t > 0)) {
    missingFields.push("audioBeatMap");
  }

  const bp =
    params.templateId && params.templateId in LOOKBOOK_BLUEPRINTS
      ? LOOKBOOK_BLUEPRINTS[params.templateId]
      : null;

  if (bp && params.blueprintVersion !== bp.blueprintVersion) {
    missingFields.push(
      `blueprintVersion mismatch (got ${params.blueprintVersion}, expected ${bp.blueprintVersion})`
    );
  }

  // Check required structured fields on each scene (G4)
  if (Array.isArray(params.scenes) && params.scenes.length > 0) {
    params.scenes.forEach((sc, idx) => {
      const tag = `SC-0${sc.sceneNumber || idx + 1}`;
      if (!Number.isFinite(sc.durationSec) || sc.durationSec <= 0) missingFields.push(`${tag}.durationSec`);
      if (!sc.transitionHint) missingFields.push(`${tag}.transitionHint`);
      if (!sc.speakingMode) missingFields.push(`${tag}.speakingMode`);
      if (!sc.sceneRole) missingFields.push(`${tag}.sceneRole`);
      if (!sc.framingEnum) missingFields.push(`${tag}.framingEnum`);
      if (!sc.cameraAxisEnum) missingFields.push(`${tag}.cameraAxisEnum`);
      if (!Array.isArray(sc.actionBeats) || sc.actionBeats.length === 0) {
        missingFields.push(`${tag}.actionBeats`);
      }
      if (sc.sceneRole === "look_tryon" && typeof sc.assignedWardrobeItemId !== "number") {
        missingFields.push(`${tag}.assignedWardrobeItemId`);
      }
    });
  }

  if (missingFields.length > 0 || !bp || !params.hookTheme) {
    return {
      status: "UNSCORABLE",
      rawScore: null,
      diagnosticTier: "unscorable",
      blueprintVersion: bp?.blueprintVersion ?? null,
      allHardGatesPassed: false,
      gates: [
        {
          id: "G4",
          labelVi: "Đầy đủ trường cấu trúc bắt buộc & Blueprint",
          passed: false,
          reasonVi: `Thiếu dữ liệu cấu trúc: ${missingFields.slice(0, 6).join(", ")}`,
        },
      ],
      components: [],
      missingFields,
      summaryVi: `Chưa đánh giá được (UNSCORABLE): thiếu ${missingFields.length} trường dữ liệu cấu trúc.`,
    };
  }

  const expectedCount =
    params.expectedWardrobeItemIds.length + (params.includeIntroBundle ? 1 : 0);
  const lookScenes = params.scenes.filter((s) => s.sceneRole === "look_tryon");
  const introScenes = params.scenes.filter((s) => s.sceneRole === "intro_bundle");

  // --- 4 HARD GATES ---
  const g1OrderOk =
    params.scenes.length === expectedCount &&
    params.scenes.every((s, idx) => s.sceneNumber === idx + 1) &&
    (params.includeIntroBundle
      ? params.scenes[0]?.sceneRole === "intro_bundle" && introScenes.length === 1
      : introScenes.length === 0);

  const expectedIdSet = new Set(params.expectedWardrobeItemIds);
  const assignedIds = lookScenes.map((s) => s.assignedWardrobeItemId as number);
  const uniqueAssignedIds = new Set(assignedIds);
  const g2OutfitIdsOk =
    lookScenes.length === params.expectedWardrobeItemIds.length &&
    uniqueAssignedIds.size === params.expectedWardrobeItemIds.length &&
    assignedIds.every((id, idx) => expectedIdSet.has(id) && id === params.expectedWardrobeItemIds[idx]);

  const g3DeliveryOk = params.scenes.every((sc) => {
    const silentOk = sc.speakingMode === "silent_broll" && !(sc.voice || "").trim();
    const cleanTextOk =
      params.hookTheme !== "clean_no_text" || !(sc.onScreenText || "").trim();
    return silentOk && cleanTextOk;
  });

  const gates: StoryboardGateResult[] = [
    {
      id: "G1",
      labelVi: "Đúng số cảnh & thứ tự Intro / Look 1..N",
      passed: g1OrderOk,
      reasonVi: g1OrderOk
        ? undefined
        : `Kỳ vọng ${expectedCount} cảnh (${params.includeIntroBundle ? "SC-01 Intro + " : ""}${params.expectedWardrobeItemIds.length} Look), nhận ${params.scenes.length} cảnh.`,
    },
    {
      id: "G2",
      labelVi: "Khớp 1–1 assignedWardrobeItemId, không trùng/lẫn set",
      passed: g2OutfitIdsOk,
      reasonVi: g2OutfitIdsOk
        ? undefined
        : "Thứ tự hoặc ID set đồ gắn cho các cảnh Look không khớp 1–1 với danh sách đã chọn.",
    },
    {
      id: "G3",
      labelVi: "Khóa silent_broll, 0% thoại & đúng quy tắc clean_no_text",
      passed: g3DeliveryOk,
      reasonVi: g3DeliveryOk
        ? undefined
        : "Có cảnh vi phạm chế độ im môi (silent_broll / voice rỗng) hoặc còn chữ khi chọn clean_no_text.",
    },
    {
      id: "G4",
      labelVi: "Đầy đủ trường cấu trúc bắt buộc & Blueprint",
      passed: true,
    },
  ];

  const allHardGatesPassed = gates.every((g) => g.passed);

  // --- 6 WEIGHTED COMPONENTS (TOTAL = 100.00) ---
  // S1: Structure & Order (15 pts)
  const s1Ratio =
    params.scenes.reduce((acc, sc, idx) => {
      const expectedRole =
        params.includeIntroBundle && idx === 0 ? "intro_bundle" : "look_tryon";
      const roleMatch = sc.sceneRole === expectedRole ? 0.6 : 0;
      const numMatch = sc.sceneNumber === idx + 1 ? 0.4 : 0;
      return acc + roleMatch + numMatch;
    }, 0) / Math.max(1, expectedCount);
  const s1Points = floorTo2(Math.min(1, s1Ratio) * 15);

  // S2: Framing & Camera Axis (20 pts)
  const s2Ratio =
    params.scenes.reduce((acc, sc) => {
      const expectedFraming: SceneFramingEnum =
        sc.sceneRole === "intro_bundle" ? "medium_closeup_intro" : bp.expectedFraming;
      const framingOk =
        sc.framingEnum === expectedFraming ||
        (sc.sceneRole === "intro_bundle" && sc.framingEnum === "full_body_centered") ||
        (sc.trendPresetId === "closeup_hand_heart_dance" &&
          sc.framingEnum === "medium_upper_body")
          ? 0.55
          : 0;
      const axisOk = sc.cameraAxisEnum === bp.expectedCameraAxis ? 0.45 : 0;
      return acc + framingOk + axisOk;
    }, 0) / params.scenes.length;
  const s2Points = floorTo2(s2Ratio * 20);

  // S3: Timing vs Blueprint & Beat Map (20 pts)
  // Backward-compatible for legacy ref-39@v1 campaigns saved with 1.4s targetLookSec
  const cuts = params.audioBeatMap?.recommendedCutsSec ?? [];
  const s3Ratio =
    params.scenes.reduce((acc, sc, idx) => {
      const targetEditSec =
        sc.sceneRole === "intro_bundle"
          ? 1.8
          : isDanceScene(sc)
            ? (sc.recommendedClipSec ?? 6)
            : bp.targetLookSec;
      const durDiff =
        !isDanceScene(sc) &&
        params.templateId === "paper_doll_match_cut" &&
        sc.sceneRole !== "intro_bundle"
          ? Math.min(Math.abs(sc.durationSec - targetEditSec), Math.abs(sc.durationSec - 1.4))
          : Math.abs(sc.durationSec - targetEditSec);
      const durScore =
        durDiff <= bp.clipDurationToleranceSec
          ? 1
          : Math.max(0, 1 - (durDiff - bp.clipDurationToleranceSec) / 2);

      let beatScore = 1;
      if (cuts.length > 0 && idx < params.scenes.length - 1) {
        const cumulativeEnd = params.scenes
          .slice(0, idx + 1)
          .reduce((sum, x) => sum + (x.durationSec || 0), 0);
        // Check alignment against beat drop or scaled beat cadence within tolerance
        const nearestCut = cuts.reduce(
          (best, c) => (Math.abs(c - cumulativeEnd) < Math.abs(best - cumulativeEnd) ? c : best),
          cuts[0]
        );
        const beatDiff = Math.abs(nearestCut - cumulativeEnd);
        beatScore =
          beatDiff <= bp.beatCutToleranceSec
            ? 1
            : beatDiff <= bp.beatCutToleranceSec * 3
              ? 0.9
              : 0.75;
      }

      const beatsSpanOk = (sc.actionBeats ?? []).every(
        (b) =>
          b.startSec >= 0 &&
          b.endSec > b.startSec &&
          b.endSec <= (sc.recommendedClipSec ?? bp.clipDurationSec) + bp.clipDurationToleranceSec
      );
      return acc + durScore * 0.55 + beatScore * 0.25 + (beatsSpanOk ? 0.2 : 0);
    }, 0) / params.scenes.length;
  const s3Points = floorTo2(s3Ratio * 20);

  // S4: Signature Action Beats (25 pts) — structured beatType sequence check
  // Backward-compatible for legacy paper_doll_match_cut (0-1.5 / 1.5-3.0 / 3.0-4.0) AND v2 (0-1.7 / 1.7-3.5 / 3.5-4.0)
  const reqBeatTypes = bp.requiredActionBeats.map((b) => b.beatType);
  const legacyPaperDollBeats = [
    { beatType: "axis_hold", startSec: 0.0, endSec: 1.5 },
    { beatType: "micro_pose", startSec: 1.5, endSec: 3.0 },
    { beatType: "axis_reset", startSec: 3.0, endSec: 4.0 },
  ];
  const scoreBeatsAgainst = (
    beats: SceneActionBeat[],
    expected: Array<{ beatType: string; startSec: number; endSec: number }>
  ): number => {
    let matched = 0;
    let lastIdx = -1;
    for (const required of expected) {
      const foundIdx = beats.findIndex(
        (b, i) =>
          i > lastIdx &&
          b.beatType === required.beatType &&
          Math.abs(b.startSec - required.startSec) <= bp.beatCutToleranceSec &&
          Math.abs(b.endSec - required.endSec) <= bp.beatCutToleranceSec
      );
      if (foundIdx !== -1) {
        matched += 1;
        lastIdx = foundIdx;
      }
    }
    return matched / Math.max(1, expected.length);
  };
  const s4Ratio =
    params.scenes.reduce((acc, sc) => {
      const beats: SceneActionBeat[] = sc.actionBeats ?? [];
      if (sc.sceneRole === "intro_bundle") {
        // Intro requires at least 2 structured beats covering tease + transition
        return acc + (beats.length >= 2 ? 1 : beats.length === 1 ? 0.5 : 0);
      }
      const primaryScore = scoreBeatsAgainst(beats, bp.requiredActionBeats);
      const bestScore =
        params.templateId === "paper_doll_match_cut"
          ? Math.max(primaryScore, scoreBeatsAgainst(beats, legacyPaperDollBeats))
          : primaryScore;
      return acc + bestScore;
    }, 0) / params.scenes.length;
  const s4Points = floorTo2(s4Ratio * 25);

  // S5: Hook / Text Overlay / Transition Hint (10 pts)
  const s5Ratio =
    params.scenes.reduce((acc, sc) => {
      const text = (sc.onScreenText || "").trim();
      const textOk =
        params.hookTheme === "clean_no_text"
          ? text.length === 0
          : text.length > 0 && text.split(/\s+/).length <= 12;
      const transOk = sc.transitionHint === bp.expectedTransitionHint;
      return acc + (textOk ? 0.5 : 0) + (transOk ? 0.5 : 0);
    }, 0) / params.scenes.length;
  const s5Points = floorTo2(s5Ratio * 10);

  // S6: Outfit ID Lock & Isolation (10 pts)
  const s6Ratio =
    lookScenes.length > 0
      ? lookScenes.reduce((acc, sc, idx) => {
          const expectedId = params.expectedWardrobeItemIds[idx];
          const idMatch = sc.assignedWardrobeItemId === expectedId ? 0.7 : 0;
          const imgPromptTrimmed = (sc.imagePrompt || "").trim();
          const hasImagePrompt =
            imgPromptTrimmed.length >= 30 ||
            (imgPromptTrimmed.length === 0 && (sc.actionDescription || "").trim().length >= 10)
              ? 0.3
              : 0;
          return acc + idMatch + hasImagePrompt;
        }, 0) / lookScenes.length
      : 0;
  const s6Points = floorTo2(s6Ratio * 10);

  const components: StoryboardComponentScore[] = [
    {
      id: "S1",
      labelVi: "Cấu trúc & Thứ tự Look/Intro",
      maxPoints: 15,
      earnedPoints: s1Points,
      detailVi: `${s1Points.toFixed(2)}/15`,
    },
    {
      id: "S2",
      labelVi: "Khung hình & Trục Camera",
      maxPoints: 20,
      earnedPoints: s2Points,
      detailVi: `${s2Points.toFixed(2)}/20 (${bp.expectedFraming} · ${bp.expectedCameraAxis})`,
    },
    {
      id: "S3",
      labelVi: "Timing cảnh & Nhịp Beat",
      maxPoints: 20,
      earnedPoints: s3Points,
      detailVi: `${s3Points.toFixed(2)}/20 (dung sai ±${bp.clipDurationToleranceSec}s)`,
    },
    {
      id: "S4",
      labelVi: "Chuỗi Động tác Đặc trưng (actionBeats)",
      maxPoints: 25,
      earnedPoints: s4Points,
      detailVi: `${s4Points.toFixed(2)}/25 (${reqBeatTypes.join(" → ")})`,
    },
    {
      id: "S5",
      labelVi: "Hook / Text Overlay & Chuyển cảnh",
      maxPoints: 10,
      earnedPoints: s5Points,
      detailVi: `${s5Points.toFixed(2)}/10 (${params.hookTheme})`,
    },
    {
      id: "S6",
      labelVi: "Khóa Outfit ID & Cô lập Set",
      maxPoints: 10,
      earnedPoints: s6Points,
      detailVi: `${s6Points.toFixed(2)}/10`,
    },
  ];

  const rawScore = floorTo2(
    components.reduce((sum, c) => sum + c.earnedPoints, 0)
  );

  // Strict decision rule agreed with Codex:
  // PASS ONLY IF allHardGatesPassed && rawScore > 98 (strictly > 98.00)
  const passed = allHardGatesPassed && rawScore > 98;
  const status: StoryboardFidelityStatus = passed ? "PASS" : "FAIL";

  let diagnosticTier: LookbookStoryboardFidelityReport["diagnosticTier"];
  if (!allHardGatesPassed) {
    diagnosticTier = "gate_failed";
  } else if (rawScore > 98) {
    diagnosticTier = "pass_gt_98";
  } else if (rawScore >= 95) {
    diagnosticTier = "near_miss_95_to_98";
  } else {
    diagnosticTier = "below_95";
  }

  const summaryVi = passed
    ? `ĐẠT chuẩn Storyboard (${rawScore.toFixed(2)}/100 · >98 · ${bp.blueprintVersion})`
    : !allHardGatesPassed
      ? `CHƯA ĐẠT (trượt điều kiện bắt buộc · ${rawScore.toFixed(2)}/100 · ${bp.blueprintVersion})`
      : rawScore >= 95
        ? `CHƯA ĐẠT (${rawScore.toFixed(2)}/100 — mốc chẩn đoán ≥95 nhưng chưa vượt >98.00 · cần Repair nhẹ)`
        : `CHƯA ĐẠT (${rawScore.toFixed(2)}/100 < 95.00 · lệch nhiều so với ${bp.blueprintVersion})`;

  return {
    status,
    rawScore,
    diagnosticTier,
    blueprintVersion: bp.blueprintVersion,
    allHardGatesPassed,
    gates,
    components,
    missingFields: [],
    summaryVi,
  };
}
