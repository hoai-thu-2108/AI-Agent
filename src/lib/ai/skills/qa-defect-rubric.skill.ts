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
- Mọi lỗi phát hiện trong "issues" phải viết cực kỳ cụ thể bằng tiếng Việt để hệ thống tự động nạp vào Feedback Loop sửa chính xác ở lần tạo lại.

[MOTION READINESS & VISUAL REALISM (CHẤM KÈM TRONG CÙNG LƯỢT VISION)]
- Kiểm tra thêm 7 mục độ tự nhiên & sẵn sàng quay Veo 3 trong "motionReadiness":
  1. skinToneAndTexture: sắc độ da đồng đều mặt-cổ-tay-chân (không trắng bệch nhựa hay ám màu sai).
  2. lightingAndBackground: ánh sáng, bóng đổ tiếp xúc nền và bối cảnh khớp tự nhiên.
  3. footGroundContact: CHỈ xác nhận các điểm tiếp xúc chân/giày nhìn thấy trực tiếp trong ảnh. NẾU chân/giày bị cắt khung, nằm ngoài khung hình cận/nửa người (chest-up, waist-up, close-up) hoặc bị che khuất, BẮT BUỘC ghi status = "occluded" (khi bị che/cắt ngoài ý muốn) hoặc "not_applicable" (khi đúng khung cận cảnh không cần thấy chân) và ghi observedFeet là "Khuất / ngoài khung hình — chưa xác minh" (TUYỆT ĐỐI không khẳng định chân chạm đất nếu không nhìn thấy!).
  4. posePlausibility: tư thế trọng tâm hợp lý, không đơ cứng tượng sáp hay vặn khớp bất thường.
  5. expressionNaturalness: biểu cảm tự nhiên (không trừ điểm vì makeup đậm/tây đã chọn hoặc bóng nhẹ tự nhiên dưới vành mũ/tóc).
  6. handObjectInteraction: ngón tay, tay chạm đồ/túi thật (không lỗi giải phẫu hay cầm vật vô hình).
  7. openingMotionFit: đối chiếu TRỰC TIẾP vị trí & tư thế thực tế trong Ảnh 1 với "Hành động mở cảnh giây 0 trong timeline" (KHÔNG chỉ đối chiếu mỗi tư thế đứng!). Nếu Ảnh 1 đã đứng sẵn giữa khung trong khi hành động mở cảnh yêu cầu bước từ ngoài khung/cửa vào, BẮT BUỘC đánh dấu "fail" và đặt readyForVideo = false. Không đoán bừa trái/phải nếu không rõ.
- Mỗi mục chỉ dùng 1 trong 5 trạng thái: "pass" | "suspect" | "fail" | "occluded" | "not_applicable", kèm bằng chứng nhìn thấy thực tế.
- Nếu sản phẩm/danh tính đã chuẩn và CHỈ tư thế ảnh lệch với hành động giây 0, giữ nguyên điểm trung thực và gợi ý cách chỉnh chỉ dẫn chuyển động ở "suggestedMotionAdjustmentVi" (VD: "Ảnh đang đứng sẵn giữa khung — đổi hành động mở cảnh 0.0s thành đứng chuyển trọng tâm tại chỗ thay vì bước từ ngoài khung vào").`;
}

