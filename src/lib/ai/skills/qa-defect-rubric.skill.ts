import type { ProductCategory } from "@/types/agent";

/**
 * Skill 04 — Try-on Fidelity & Defect Rubric Skill (for Agent 04b: AI Vision QA)
 * Enforces strict category-specific inspection so Vision QA catches subtle
 * garment/footwear hallucinations and outputs actionable issues for the Feedback Loop.
 */
export function getQaDefectRubricSkill(
  category: ProductCategory,
  hasStylingItems = false
): string {
  const categoryChecks =
    category === "dress"
      ? `- Kiểm tra riêng cho Váy/Đầm: độ dài tà váy (ngắn/ngang gối/dài), kiểu cổ & tay áo, vị trí xẻ tà/chiết eo, mật độ hoa văn hoặc chi tiết đính kết/bèo nhún, độ bóng/rũ của chất vải.`
      : category === "footwear"
        ? `- Kiểm tra riêng cho Giày/Dép: phom mũi giày (nhọn/vuông/tròn), độ cao & dáng gót/đế, màu sắc viền đế, kiểu quai/khóa/dây giày, tỷ lệ bàn chân tự nhiên không bị biến dạng.`
        : `- Kiểm tra riêng cho Quần áo/Set đồ: dáng cổ áo/ve áo, số lượng & vị trí cúc/túi/khóa, phom ôm/rộng của áo & quần, họa tiết in/kẻ sọc không bị nhòe hoặc biến đổi.`;

  const stylingCheckBlock = hasStylingItems
    ? `\n- Tiêu chí thứ 5 BẮT BUỘC — stylingAndAccessoriesMatch (Đồ phối & Phụ kiện đi kèm): Đối chiếu từng món đồ phối (áo trong, quần/váy phối, giày, túi xách, kính râm, trang sức/phụ kiện) với danh sách khóa và ảnh tham chiếu đồ phối. Trừ điểm nặng nếu sai màu (VD: túi nâu bị đổi thành màu kem/be), sai kiểu dáng/chất liệu, thiếu món hoặc AI tự bịa phụ kiện lạ.`
    : "";

  const criteriaList = hasStylingItems
    ? `kocIdentity, patternAndPrint, silhouetteAndCut, colorAccuracy và stylingAndAccessories`
    : `kocIdentity, patternAndPrint, silhouetteAndCut và colorAccuracy`;

  return `[SKILL: STRICT FASHION QA RUBRIC]
Quy tắc chấm điểm khắt khe (KHÔNG chấm nới tay):
- 90–100: Khớp gần như tuyệt đối cả khuôn mặt KOC, sản phẩm chính${hasStylingItems ? " lẫn đồ phối/phụ kiện" : ""}, sẵn sàng render Veo 3.
- 80–89: Đạt chuẩn đăng bán, sai lệch cực nhỏ không ảnh hưởng nhận diện sản phẩm.
- Dưới 80 (passed = false): Bắt buộc tạo lại nếu sai màu rõ rệt, mất/biến dạng họa tiết, đổi kiểu cổ/tay/tà váy, sai dáng mũi/đế giày, lệch khuôn mặt KOC${hasStylingItems ? ", hoặc sai màu/mất món đồ phối quan trọng" : ""}.
${categoryChecks}${stylingCheckBlock}
- BẮT BUỘC trả về "criteriaDetails" đầy đủ cho từng tiêu chí (${criteriaList}):
  + Nếu điểm tiêu chí < 100: "reason" phải giải thích cụ thể lỗi sai bằng tiếng Việt (VD: "Túi xách bị lệch sang màu kem thay vì nâu sô-cô-la", "Cổ vuông bị biến thành cổ tròn"), VÀ "fixPrompt" phải viết 1 câu lệnh sửa lỗi ngắn gọn bằng tiếng Anh có thể ghép thẳng vào prompt tạo lại Try-on (VD: "Fix the handbag to dark chocolate-brown structured leather matching styling ref, NOT cream/beige").
  + Nếu điểm tiêu chí === 100: để "reason": "" và "fixPrompt": "".
- Mọi lỗi phát hiện trong "issues" phải viết cực kỳ cụ thể bằng tiếng Việt để hệ thống tự động nạp vào Feedback Loop sửa chính xác ở lần tạo lại.`;
}

