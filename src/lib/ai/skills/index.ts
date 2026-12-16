export { getFashionSpecSkill } from "./fashion-spec.skill";
export {
  getViralHookPacingSkill,
  type ViralHookPacingOptions,
} from "./viral-hook-pacing.skill";
export {
  ASMR_FOLEY_PROMPTS,
  VIETNAMESE_LIP_SYNC_DIRECTIVE,
  XU_VOICE_DNA_LOCK,
  getTryOnPromptCraftSkill,
  getVeoPromptCraftSkill,
  type VeoPromptCraftOptions,
} from "./veo-prompt-craft.skill";
export { getQaDefectRubricSkill } from "./qa-defect-rubric.skill";
export { getSocialPolicyCroSkill } from "./social-policy-cro.skill";
export {
  getAutoEditPresetForBrief,
  type AutoEditPacingPreset,
  type AutoEditSpeedProfile,
  type AutoEditTextPosition,
  type AutoEditTextPreset,
  type AutoEditTransitionMode,
} from "./auto-edit-pacing.skill";
export {
  countVietnameseWords,
  evaluateBriefQuality,
  type BriefQualityEvaluation,
} from "./script-critic.skill";
export {
  extractSceneOpeningMotionContext,
  getHumanRealismDirective,
  isUpperBodyOnlyFraming,
  normalizeMotionPlanV4,
  resolveEffectiveClipSec,
  resolveHumanRealismEnvironment,
  sanitizeRealismCliches,
  type HumanRealismContext,
  type HumanRealismEnvironment,
  type HumanRealismStage,
  type NormalizeMotionPlanFallback,
  type RawMotionPlanInput,
  type SceneOpeningMotionContext,
} from "./human-realism.skill";
export {
  REALISM_GROUP_WEIGHTS,
  buildLocalRealismPatch,
  computeBriefVersion,
  computeImageQaFingerprint,
  computeRealismScoreFromGroups,
  computeSceneFingerprint,
  evaluateBriefRealism,
  evaluateSceneRealism,
  stripNegatedAndQuotedSegments,
  type BriefRealismEvaluation,
  type EvaluateSceneRealismContext,
  type LocalRealismPatchResult,
  type RealismGroupKey,
  type RealismGroupResult,
  type RealismScoreBand,
  type SceneRealismEvaluation,
} from "./human-realism-critic.skill";

export interface AgentSkillMeta {
  id: string;
  name: string;
  targetAgent: string;
  tokenCost: "zero" | "low";
  description: string;
}

export const AGENT_SKILL_REGISTRY: AgentSkillMeta[] = [
  {
    id: "fashion-spec",
    name: "Fashion & Footwear Spec Skill",
    targetAgent: "Agent 02 · Product Analyst",
    tokenCost: "low",
    description:
      "Phân loại chuyên sâu Váy tiệc/Váy đi chơi/Đầm công sở, Quần áo/Pijama và Giày dép để khóa thiết kế chính xác.",
  },
  {
    id: "viral-hook-pacing",
    name: "Viral Hook, Anti-Hype & Voice Pacing Skill (v3)",
    targetAgent: "Agent 03 · Creative Director",
    tokenCost: "low",
    description:
      "8 công thức Hook từ 36 refs, khẩu ngữ giọng Bắc Hà Nội anti-hype cho Xu và định lượng thoại chọn lọc theo 3 Chế độ Thể hiện.",
  },
  {
    id: "veo-prompt-craft",
    name: "Veo 3 Lip-Sync, Human Realism & ASMR Skill (v3)",
    targetAgent: "Agent 03 & Agent 04",
    tokenCost: "low",
    description:
      "Khóa Voice DNA Hà Nội + khẩu hình tiếng Việt chuẩn (chest-up), 5 nhóm ASMR nền (optional), Visual Proof & bộ lọc Anti-AI.",
  },
  {
    id: "qa-defect-rubric",
    name: "QA Defect Rubric Skill",
    targetAgent: "Agent 04b · AI Vision QA",
    tokenCost: "low",
    description:
      "Bảng chấm lỗi khắt khe theo danh mục để tạo feedback sắc bén cho vòng lặp sửa ảnh.",
  },
  {
    id: "social-policy-cro",
    name: "TikTok/FB Policy & CRO Skill",
    targetAgent: "Agent 05 · Social Copywriter",
    tokenCost: "low",
    description:
      "Bộ lọc từ cấm sàn TikTok Shop/Facebook VN kết hợp khung viết bài chuyển đổi cao.",
  },
  {
    id: "auto-edit-pacing",
    name: "Auto-Edit Pacing, Native Audio & BGM Skill (v2)",
    targetAgent: "Auto-Edit Video Studio",
    tokenCost: "zero",
    description:
      "Tự động chọn preset dựng (Cut/Fade, giữ âm thanh gốc Veo 3, gợi ý dòng BGM chuẩn Concept & âm lượng) — 0 token.",
  },
  {
    id: "script-critic",
    name: "Script Critic & Quality Gate Skill",
    targetAgent: "Agent 03 · Creative Studio (Live)",
    tokenCost: "zero",
    description:
      "Kiểm duyệt xác định 4 Hard Constraints (1m67/48kg, chống mùi AI, chuẩn 18–26 từ lip-sync Veo 3, khung hình chest-up) — 0 token.",
  },
];
