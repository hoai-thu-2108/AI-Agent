export { getFashionSpecSkill } from "./fashion-spec.skill";
export { getViralHookPacingSkill } from "./viral-hook-pacing.skill";
export {
  getTryOnPromptCraftSkill,
  getVeoPromptCraftSkill,
} from "./veo-prompt-craft.skill";
export { getQaDefectRubricSkill } from "./qa-defect-rubric.skill";
export { getSocialPolicyCroSkill } from "./social-policy-cro.skill";
export {
  getAutoEditPresetForBrief,
  type AutoEditPacingPreset,
  type AutoEditTextPosition,
  type AutoEditTextPreset,
  type AutoEditTransitionMode,
} from "./auto-edit-pacing.skill";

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
    name: "Viral Hook & Voice Pacing Skill",
    targetAgent: "Agent 03 · Creative Director",
    tokenCost: "low",
    description:
      "5 công thức Hook 3s giữ chân & định lượng độ dài Voiceover (~3 chữ/giây) khớp thời lượng video.",
  },
  {
    id: "veo-prompt-craft",
    name: "Try-on & Veo 3 Prompt Craft Skill",
    targetAgent: "Agent 03 & Agent 04",
    tokenCost: "low",
    description:
      "Cấu trúc prompt 4 lớp cho Veo 3 9:16 và chuyển động an toàn theo từng danh mục sản phẩm.",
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
    name: "Auto-Edit Pacing Preset Skill",
    targetAgent: "Auto-Edit Video Studio",
    tokenCost: "zero",
    description:
      "Tự động chọn preset dựng video (Cut/Fade, Speed, kiểu chữ) tối ưu theo Format & Phong cách — 0 token.",
  },
];

