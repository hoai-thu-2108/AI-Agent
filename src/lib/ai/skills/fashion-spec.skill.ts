import type { ProductCategory } from "@/types/agent";

/**
 * Skill 01 — Fashion & Footwear Technical Spec Skill (for Agent 02: Product Analyst)
 * Selective injection by ProductCategory so the Vision model only loads the exact
 * technical vocabulary needed for dresses (party/casual/office), clothing, or footwear.
 */
export function getFashionSpecSkill(category: ProductCategory): string {
  if (category === "dress") {
    return `[SKILL: DRESS TECHNICAL SPEC & SUB-TYPE DETECTION]
Tự nhận diện đúng tiểu loại đầm/váy từ ảnh và kiểm tra đủ các điểm khóa sau (chỉ ghi chi tiết THỰC SỰ thấy trong ảnh):
- Váy tiệc / Đầm dự tiệc: kiểu cổ (cúp ngực, trễ vai, cổ yếm, cổ V sâu), chi tiết đính kết (đá, sequin, ngọc trai, nơ bản to), vị trí & độ cao xẻ tà, dáng váy (đuôi cá, xòe tầng, ôm body), chất liệu bắt sáng (satin, lụa, organza, ren).
- Váy đi chơi / Dạo phố / Đi biển: đầm hoa nhí, babydoll, maxi, kiểu tay (tay bồng, dây buộc vai, sát nách), bèo nhún/xếp tầng, chiết eo (chun eo, thắt dây lưng, rập ly), chất voan/linen/cotton.
- Đầm công sở / Thanh lịch: dáng chữ A, bút chì, đầm vest, cổ vuông/cổ sơ mi, số lượng & màu cúc trang trí, chiều dài váy (trên gối / ngang gối / qua gối), chất tweed/tuyết mưa.
Gợi ý Concept khớp tiểu loại: váy tiệc -> date_night/luxury_editorial; váy đi chơi -> cafe/street/travel; đầm công sở -> office/korean_minimalist.`;
  }

  if (category === "footwear") {
    return `[SKILL: FOOTWEAR TECHNICAL SPEC & SUB-TYPE DETECTION]
Tự nhận diện đúng tiểu loại giày/dép từ ảnh và khóa chính xác các chi tiết sau (không tự suy diễn):
- Cao gót / Mary Jane / Slingback: dáng mũi (nhọn, vuông, tròn), dáng gót (gót nhọn, gót vuông, đế xuồng), ước lượng độ cao gót, kiểu quai (quai mảnh, quai ngang, khóa kim loại/nơ/đá).
- Sneaker / Loafer / Boots / Sandal: phom đế (chunky, đế bằng, đế răng cưa, màu viền đế), đường chỉ may nổi/welt, kiểu dây & màu dây, mảng phối chất liệu (da bóng, da lộn, lưới mesh, canvas), độ cao cổ giày.
Gợi ý Concept khớp tiểu loại: sneaker/loafer -> street/cafe; cao gót -> date_night/office; luôn ưu tiên cảnh low-angle cận bước chân.`;
  }

  return `[SKILL: CLOTHING & OUTFIT SET TECHNICAL SPEC]
Tự nhận diện đúng tiểu loại quần áo/set đồ từ ảnh và khóa chính xác các chi tiết sau:
- Áo kiểu / Sơ mi / Blazer / Cardigan: phom dáng (croptop, ôm, oversize), kiểu cổ & ve áo, cầu vai, túi nắp, hàng cúc/khóa kéo, kết cấu dệt (len gân, tweed, linen, cotton).
- Quần / Chân váy: độ cao cạp (cạp cao/cạp trễ), phom ống (suông, loe, baggy, chữ A), đường ly trước, túi, độ wash/rách (nếu là denim).
- Đồ mặc nhà / Pijama / Set đồ bộ: kiểu viền (bèo, viền phối màu tương phản), họa tiết in toàn thân (caro, kẻ sọc, hoa, nhân vật), độ rũ vải lụa/cotton/đũi.
Gợi ý Concept khớp tiểu loại: pijama/đồ bộ -> koc_home (biến hình hoặc review phòng); blazer/sơ mi -> office/cafe; streetwear/denim -> street.`;
}

