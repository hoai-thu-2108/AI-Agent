import type { AsmrPreset, DeliveryMode, VideoBriefScene } from "@/types/agent";

export interface BriefQualityEvaluation {
  score: number; // 0-100
  grade: "pass" | "revise" | "fail";
  hardFailures: string[];
  suggestions: string[];
  stats: {
    sceneCount: number;
    speakingSceneCount: number;
    totalVoiceWords: number;
  };
}

const WRONG_KOC_HEIGHT_PATTERNS = [
  /\b1m5\d\b/i,
  /\b15[0-9]\s*cm\b/i,
  /nấm\s*lùn/i,
  /chân\s*ngắn/i,
  /thấp\s*bé/i,
];

const AI_CLICHE_PATTERNS = [
  /xin\s*chào\s*(tất\s*cả\s*)?(mọi\s*người|các\s*bạn)/i,
  /hôm\s*nay\s*mình\s*(sẽ\s*)?giới\s*thiệu/i,
  /siêu\s*phẩm/i,
  /không\s*thể\s*bỏ\s*qua/i,
  /lựa\s*chọn\s*hoàn\s*hảo/i,
  /hãy\s*nhanh\s*tay\s*sở\s*hữu/i,
  /tuyệt\s*vời\s*nhất/i,
];

const VEO_SPEECH_FORBIDDEN_TOKENS = [
  { regex: /\b\d+xx\b/i, label: "số viết tắt (2xx/5xx)" },
  { regex: /\bko\b/i, label: 'viết tắt "ko"' },
  { regex: /\bce\b/i, label: 'viết tắt "ce"' },
  { regex: /\bootd\b/i, label: 'từ tiếng Anh "OOTD"' },
  { regex: /\bfreesize\b/i, label: 'từ tiếng Anh "freesize"' },
  { regex: /\bbasic\b/i, label: 'từ tiếng Anh "basic"' },
  { regex: /\bmix\s*(&|and)?\s*match\b/i, label: 'từ tiếng Anh "mix & match"' },
  { regex: /\bhack\s*dáng\b/i, label: 'cụm tiếng Anh "hack dáng"' },
  { regex: /\bkoc\b/i, label: 'từ viết tắt "KOC"' },
];

const FULL_BODY_REGEX = /full[\s-]?body|toàn\s*thân|head[\s-]?to[\s-]?toe/i;
const CHEST_UP_REGEX = /chest[\s-]?up|medium[\s-]?close|trung[\s-]?cận|bán\s*thân|cận\s*mặt|waist[\s-]?up/i;

export function countVietnameseWords(text?: string | null): number {
  const cleaned = (text || "").trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Skill 07 — Deterministic Script Critic & Quality Gate (0 LLM tokens!)
 * Enforces the 4 Hard Constraints & 100-point rubric from KOC_24_Refs_Creative_Knowledge_Base.md
 * instantaneously in both API & live Step 02 UI editing.
 */
export function evaluateBriefQuality(params: {
  hook3s?: string | null;
  cta?: string | null;
  voiceoverScript?: string | null;
  scenes: VideoBriefScene[];
  deliveryMode?: DeliveryMode | null;
  asmrPreset?: AsmrPreset | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
}): BriefQualityEvaluation {
  const deliveryMode: DeliveryMode = params.deliveryMode || "voiceover_broll";
  const heightCm = params.kocHeightCm || 167;
  const scenes = params.scenes || [];
  const hardFailures: string[] = [];
  const suggestions: string[] = [];
  let score = 100;

  const allVietnameseCopy = [
    params.hook3s || "",
    params.cta || "",
    params.voiceoverScript || "",
    ...scenes.map((s) => `${s.voice || ""} ${s.onScreenText || ""}`),
  ].join(" ");

  // Hard Constraint 1: KOC physical stats lock (e.g. 1m67 - 48kg)
  if (heightCm >= 162) {
    for (const pat of WRONG_KOC_HEIGHT_PATTERNS) {
      if (pat.test(allVietnameseCopy)) {
        hardFailures.push(
          `Sai chỉ số KOC thật (${heightCm}cm): phát hiện từ khóa sai dáng ("${allVietnameseCopy.match(pat)?.[0]}").`
        );
        score -= 25;
        break;
      }
    }
  }

  // Hard Constraint 2: Anti-AI copy cliché check
  const foundCliches: string[] = [];
  for (const pat of AI_CLICHE_PATTERNS) {
    const match = allVietnameseCopy.match(pat);
    if (match?.[0]) foundCliches.push(match[0]);
  }
  if (foundCliches.length > 0) {
    hardFailures.push(
      `Phát hiện văn mẫu "mùi AI": ${foundCliches.slice(0, 3).map((c) => `"${c}"`).join(", ")}.`
    );
    score -= Math.min(20, foundCliches.length * 10);
  }

  // Check speaking scenes & Veo 3 Lip-Sync Readiness
  let speakingSceneCount = 0;
  let totalVoiceWords = 0;

  scenes.forEach((scene) => {
    const words = countVietnameseWords(scene.voice);
    totalVoiceWords += words;
    const isLipSync =
      deliveryMode === "veo_talking_head" &&
      (scene.speakingMode === "veo_lip_sync" ||
        (!scene.speakingMode && words > 0));

    if (isLipSync) {
      speakingSceneCount += 1;

      // Word count rule: golden 18-24 words (hard limit 12..26)
      if (words === 0) {
        hardFailures.push(
          `SC-0${scene.sceneNumber} ở chế độ nói khớp miệng nhưng đang trống lời thoại.`
        );
        score -= 15;
      } else if (words > 26) {
        hardFailures.push(
          `SC-0${scene.sceneNumber} có ${words} từ (vượt mức tối đa 26 từ cho clip 8s Veo 3 — dễ bị nuốt chữ/cắt âm).`
        );
        score -= 15;
      } else if (words < 14) {
        suggestions.push(
          `SC-0${scene.sceneNumber} hơi ngắn (${words} từ; chuẩn vàng là 18–24 từ cho 8s).`
        );
        score -= 5;
      }

      // Forbidden abbreviations / English tokens that cause Veo 3 accent drift
      const badTokens = VEO_SPEECH_FORBIDDEN_TOKENS.filter((t) =>
        t.regex.test(scene.voice || "")
      ).map((t) => t.label);
      if (badTokens.length > 0) {
        hardFailures.push(
          `SC-0${scene.sceneNumber} chứa từ dễ làm Veo 3 trượt giọng Tây: ${badTokens.join(", ")}.`
        );
        score -= 15;
      }

      // Chest-up framing rule for Veo 3 Lip-Sync
      const frameText = `${scene.shotType || ""} ${scene.imagePrompt || ""}`;
      if (FULL_BODY_REGEX.test(frameText) && !CHEST_UP_REGEX.test(frameText)) {
        hardFailures.push(
          `SC-0${scene.sceneNumber} là cảnh nói khớp miệng nhưng khung hình đang là Toàn thân — nên đổi sang Trung-cận (chest-up) để không vỡ môi.`
        );
        score -= 12;
      }

      // Dialogue embedded in veoVideoPrompt check (only when veoVideoPrompt has been compiled)
      const cleanVoiceHead = (scene.voice || "").trim().slice(0, 18).toLowerCase();
      const hasCompiledVeoPrompt = (scene.veoVideoPrompt || "").trim().length > 0;
      if (
        hasCompiledVeoPrompt &&
        cleanVoiceHead &&
        !(scene.veoVideoPrompt || "").toLowerCase().includes(cleanVoiceHead)
      ) {
        suggestions.push(
          `SC-0${scene.sceneNumber}: lời thoại chưa khớp trong veoVideoPrompt (hãy sửa nhẹ ô lời thoại để tự đồng bộ).`
        );
        score -= 6;
      }
    } else if (deliveryMode === "visual_music_only" && words > 0) {
      suggestions.push(
        `SC-0${scene.sceneNumber}: đang ở chế độ 0% thoại nhưng vẫn có lời thoại (${words} từ).`
      );
      score -= 5;
    }

    // Check Flow safety / mirror reflection warning
    if (/celebrity|famous|influencer\s+name/i.test(scene.veoVideoPrompt || "")) {
      hardFailures.push(
        `SC-0${scene.sceneNumber}: veoVideoPrompt có từ nhạy cảm dễ kích hoạt bộ lọc prominent people.`
      );
      score -= 15;
    }

    // Soft V3 choreography checks (0-token warnings only — never adds subjective hard gates)
    if (
      isLipSync &&
      /\b(?:cover(?:s|ing)?\s+(?:her\s+)?mouth|hand\s+over\s+mouth|fingers?\s+(?:on|touching)\s+lips)\b/i.test(
        `${scene.actionDescription || ""} ${scene.veoVideoPrompt || ""}`
      )
    ) {
      suggestions.push(
        `SC-0${scene.sceneNumber}: cảnh nói khớp miệng có cử chỉ tay che miệng/chạm môi — dễ làm vỡ lip-sync.`
      );
      score -= 4;
    }
    if (
      scene.actingPlan?.peakExpression &&
      /^\s*(?:she\s+)?smiles?\s+naturally\.?\s*$/i.test(scene.expressionAndGaze || "")
    ) {
      suggestions.push(
        `SC-0${scene.sceneNumber}: expressionAndGaze đang quá chung ("smile naturally") so với actingPlan đã chọn.`
      );
      score -= 2;
    }

    // Bonus/check for multimodal depth
    if (!scene.expressionAndGaze) {
      score -= 2;
    }
    if (!scene.microActions || scene.microActions.length === 0) {
      score -= 2;
    }
  });

  // Soft anti-repetition check across adjacent scenes (expressionId / movementId / identical gaze)
  for (let i = 1; i < scenes.length; i++) {
    const prev = scenes[i - 1];
    const curr = scenes[i];
    if (
      prev.actingPlan?.movementId &&
      curr.actingPlan?.movementId &&
      prev.actingPlan.movementId === curr.actingPlan.movementId
    ) {
      suggestions.push(
        `SC-0${prev.sceneNumber} và SC-0${curr.sceneNumber} đang lặp cùng movementId (${curr.actingPlan.movementId}).`
      );
      score -= 3;
    }
    if (
      prev.actingPlan?.peakExpressionId &&
      curr.actingPlan?.peakExpressionId &&
      prev.actingPlan.peakExpressionId === curr.actingPlan.peakExpressionId
    ) {
      suggestions.push(
        `SC-0${prev.sceneNumber} và SC-0${curr.sceneNumber} đang lặp cùng peakExpressionId (${curr.actingPlan.peakExpressionId}).`
      );
      score -= 3;
    }
  }

  if (deliveryMode === "veo_talking_head" && speakingSceneCount === 0) {
    hardFailures.push(
      `Đang chọn chế độ Talking-Head Veo 3 nhưng không có cảnh nào ở trạng thái nói khớp miệng (veo_lip_sync).`
    );
    score -= 20;
  }

  if (
    deliveryMode === "voiceover_broll" &&
    scenes.length > 0 &&
    countVietnameseWords(params.voiceoverScript) < scenes.length * 14
  ) {
    suggestions.push(
      `Lời thoại tổng hơi ngắn so với ${scenes.length} cảnh (~${scenes.length * 8}s); nên viết khoảng ${scenes.length * 22}–${scenes.length * 26} từ.`
    );
    score -= 6;
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const grade: "pass" | "revise" | "fail" =
    hardFailures.length > 0 || finalScore < 70
      ? "fail"
      : finalScore >= 85
        ? "pass"
        : "revise";

  return {
    score: finalScore,
    grade,
    hardFailures,
    suggestions,
    stats: {
      sceneCount: scenes.length,
      speakingSceneCount,
      totalVoiceWords,
    },
  };
}

