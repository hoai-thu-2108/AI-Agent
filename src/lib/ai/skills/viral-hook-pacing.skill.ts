/**
 * Skill 02 — Viral Hook & Voice Pacing Skill (for Agent 03: Creative Director)
 * Distilled from short-form retention patterns (vyralcontent/content-skills)
 * adapted for Vietnamese TikTok/Reels Fashion Affiliate.
 */
export function getViralHookPacingSkill(targetDurationSec: number): string {
  const safeDuration = Math.max(12, Math.min(35, targetDurationSec || 20));
  const minWords = Math.round(safeDuration * 2.6);
  const maxWords = Math.round(safeDuration * 3.3);

  return `[SKILL: VIRAL SHORT-FORM HOOK & VOICE PACING]
1. 5 CÔNG THỨC HOOK 3 GIÂY ĐẦU (chọn 1 công thức tự nhiên nhất, CẤM mở bài kiểu quảng cáo/robot như "Chào mọi người hôm nay mình giới thiệu..."):
   - Nỗi đau dáng người: đánh thẳng vào bắp tay to, bụng dưới, nấm lùn, chân ngắn nhưng mặc lên gọn bất ngờ.
   - Biến hình tương phản: từ bộ đồ ở nhà/đơn giản -> bật sang outfit chính ngay giây thứ 2-3.
   - Tình huống cụ thể: "Đi tiệc/đi cafe/đi làm cuối tuần mà chưa biết mặc gì thì nhìn em này..."
   - Soi cận chất liệu (Visual Proof): mở bằng cảnh cận họa tiết/đường may/phom đế kèm 1 câu nhận xét thật.
   - Giá trị bất ngờ: nhấn vào mức giá hời so với độ hoàn thiện form dáng/chất vải.
2. NHỊP GIỮ CHÂN (RETENTION):
   - Mỗi cảnh chỉ 4-7 giây, mỗi cảnh phải trả lời 1 thắc mắc của người mua (Lên dáng sao? Vải/đế thật nhìn gần thế nào? Phối đồ có dễ không?).
   - Chữ trên màn hình (onScreenText): ngắn gọn 3-7 từ, đánh đúng từ khóa người mua quan tâm (VD: "Hack eo gọn rõ rệt", "Cận chất vải không nhăn").
3. ĐỊNH LƯỢNG ĐỘ DÀI LỜI THOẠI VOICEOVER (BẮT BUỘC):
   - Tốc độ đọc tiếng Việt tự nhiên ~3.0 chữ/giây. Với video ${safeDuration} giây, toàn bộ voiceoverScript PHẢI nằm trong khoảng ${minWords}–${maxWords} chữ để giọng đọc không bị cắt cụt ở cuối video.
   - Văn phong nói chuyện đời thường như bạn thân rủ mua, không dùng ký hiệu [ngoặc vuông], không emoji.`;
}

