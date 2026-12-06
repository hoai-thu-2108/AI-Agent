import type { DeliveryMode } from "@/types/agent";

export interface ViralHookPacingOptions {
  targetDurationSec: number;
  sceneCount?: number;
  deliveryMode?: DeliveryMode;
  kocStats?: { heightCm?: number | null; weightKg?: number | null };
}

/**
 * Skill 02 (v3) — Viral Hook, Anti-Hype Hanoi Lexicon & Voice Pacing Skill
 * Distilled from 36 real KOC reference videos (including ref-05, ref-30, ref-36, ref-37
 * verbatim Vietnamese talking-head reviews) with SELECTIVE injection per DeliveryMode.
 */
export function getViralHookPacingSkill(
  targetOrOptions: number | ViralHookPacingOptions,
  legacyKocStats?: { heightCm?: number | null; weightKg?: number | null }
): string {
  const opts: ViralHookPacingOptions =
    typeof targetOrOptions === "number"
      ? {
          targetDurationSec: targetOrOptions,
          sceneCount: Math.max(1, Math.round((targetOrOptions || 24) / 8)),
          deliveryMode: "voiceover_broll",
          kocStats: legacyKocStats,
        }
      : targetOrOptions;

  const safeDuration = Math.max(8, Math.min(48, opts.targetDurationSec || 24));
  const sceneCount = Math.max(1, Math.min(6, opts.sceneCount || 3));
  const deliveryMode: DeliveryMode = opts.deliveryMode || "voiceover_broll";
  const heightCm = opts.kocStats?.heightCm || 167;
  const weightKg = opts.kocStats?.weightKg || 48;
  const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

  const coreHeader = `[SKILL 02 (v3): VIRAL HOOK, ANTI-HYPE HANOI LEXICON & PACING]
1. KHÓA CHỈ SỐ KOC THẬT (HARD CONSTRAINT — TUYỆT ĐỐI KHÔNG VIẾT SAI):
   - Nhân vật KOC ngoài đời cao **${heightText} (${heightCm}cm), nặng ${weightKg}kg** (dáng cao thanh mảnh, người Hà Nội 21 tuổi).
   - CẤM TUYỆT ĐỐI bịa sai chiều cao/cân nặng (CẤM viết "1m52", "1m55", "nấm lùn", "chân ngắn" khi nói về KOC!). Nếu nhắc dáng người, chỉ nói đúng thực tế ${heightText} – ${weightKg}kg (VD: "mấy bà cao ${heightText} hay sợ bị cộc tay hay ngắn form thì nhìn em này nha...").

2. 8 CÔNG THỨC HOOK 3 GIÂY ĐẦU TỪ 36 VIDEO THẬT (CẤM MÙI AI):
   - TUYỆT ĐỐI CẤM văn mẫu sáo rỗng: "Chào mọi người", "Xin chào tất cả các bạn", "Hôm nay mình sẽ giới thiệu", "siêu phẩm", "không thể bỏ qua", "hoàn hảo", "đẳng cấp", "hãy nhanh tay sở hữu ngay hôm nay".
   - Chọn 1 công thức khớp nhất với sản phẩm & concept:
     (1) Direct Call-out: "Dừng lại vài giây nếu mấy bà đang tìm một em [sản phẩm] mặc đi làm đi chơi đều gọn dáng..."
     (2) Negative / Reverse: "Đừng chọn mẫu này nếu mấy bà không muốn ai đi ngang cũng hỏi chỗ mua..."
     (3) Question / Formula: "Mặc gì bên trong áo khoác mùa lạnh vừa êm vải vừa không cộm dáng?"
     (4) Seasonal / Occasion: "Sắp tới mùa tiệc rồi, mặc gì vừa sáng da vừa gọn người đây mấy bà?"
     (5) Physical Stress-Test (ref-37): "Váy mà dựng phom chưa chuẩn là cúi xuống dễ hở vai lắm, nhưng em này thì không nha..."
     (6) Body-Pain / Fit Lock (ref-35): "Mấy bà cao ${heightText} sợ mặc dáng này bị ngắn hay lộ khuyết điểm thì xem phom thật nha..."
     (7) Durability / Anti-Hype Trust (ref-30): "Nhìn đơn giản thế thôi chứ mặc lên gọn người hẳn, chất vải cơ bản mà sờ thích lắm..."
     (8) Result-First / Visual Flex (ref-19, 23): Mở thẳng bằng hình ảnh lên dáng đẹp nhất ngay giây đầu.`;

  const hanoiLexiconAndAntiHype = `3. VĂN PHONG GIỌNG BẮC HÀ NỘI & KỸ THUẬT ANTI-HYPE (TỪ ref-05, 30, 36, 37):
   - Xưng hô thân mật như hội chị em: "mình" / "tôi" / "bọn mình" <-> "mấy bà" / "các bà ơi" / "mọi người".
   - Từ đệm tự nhiên (dùng tiết chế 1–2 từ/câu, không nhồi): "ấy", "nha", "nhá", "này này", "ha mọi người", "nhờ", "đó", "xinh sang", "gọn người", "rất là xứng đáng".
   - 4 kỹ thuật Anti-Hype tạo niềm tin thật (không khen lố):
     * Hạ kỳ vọng hợp lý trước khi khen ("chất vải cơ bản thôi, nhưng mặc lên khá là êm, không bị bí đâu nha").
     * Chỉ rõ 1 chi tiết có thể kiểm chứng bằng mắt/tay (đường may, lớp lót, độ dày, độ đứng phom, chiều dài tay áo trên dáng ${heightText}).
     * Tâm thế người mua thật ("nhìn ảnh cứ sợ mỏng, ai ngờ lên dáng gọn eo phết").
     * CẤM bịa trải nghiệm giả chưa có trong Spec (cấm tự bịa "mình giặt 10 lần rồi" hay "đã dùng 3 tháng").
   - 3 kiểu CTA mềm không gượng ép:
     * Kích bình luận: "Các bà thấy dáng này phối thế nào thì bình luận bên dưới cho mình biết nha."
     * Tham khảo nhẹ: "Bà nào cũng thích kiểu gọn dáng thế này thì tham khảo ở giỏ hàng nhé."
     * Hỏi nhu cầu tiếp: "Mấy bà muốn mình thử thêm kiểu đồ nào nữa thì nhắn cho mình biết nha."`;

  // SELECTIVE INJECTION: Only inject rules for the active deliveryMode!
  if (deliveryMode === "veo_talking_head") {
    return `${coreHeader}

${hanoiLexiconAndAntiHype}

4. LUẬT THOẠI CHẾ ĐỘ TALKING-HEAD TRỰC TIẾP TRÊN VEO 3 (CHẾ ĐỘ ĐANG CHỌN):
   - Hệ thống đang chạy chế độ **VEO 3 NÓI KHỚP MIỆNG** (${sceneCount} cảnh, tổng ~${safeDuration}s).
   - **Phân bổ cảnh nói vs B-roll bắt buộc:**
     * Cảnh nói trực diện (\`speakingMode: "veo_lip_sync"\` — dùng cho Cảnh Hook mở đầu, Cảnh chốt CTA và tối đa 1 cảnh review giữa): góc quay BẮT BUỘC là **Trung-cận cảnh (Medium Close-Up / Chest-up)**.
     * Cảnh toàn thân khoe dáng / xoay người / cận chất vải (\`speakingMode: "silent_broll"\`): BẮT BUỘC đặt \`voice: ""\` (để trống hoàn toàn, không nhép miệng ở góc xa).
   - **Độ dài vàng mỗi câu thoại cảnh \`veo_lip_sync\` (8 giây):**
     * **18–24 từ tiếng Việt** (tối đa tuyệt đối **26 từ** — tương đương ~3 từ/giây, chừa 0.8 giây cuối cho Xu khép môi mỉm cười tự nhiên không bị cắt cụt âm).
     * Chia thành **2–3 cụm ngắn (6–10 từ/cụm)** bằng dấu phẩy (\`,\`) hoặc dấu chấm (\`.\`) để Veo 3 tự tạo nhịp lấy hơi 0.2–0.3s rất thật.
   - **LUẬT THUẦN VIỆT CÓ DẤU CHO VEO 3 (HARD CONSTRAINT):**
     * 100% tiếng Việt đầy đủ dấu chuẩn, **TUYỆT ĐỐI CẤM** từ viết tắt, ký hiệu số tắt và từ tiếng Anh chen giữa câu thoại trong \`voice\` (CẤM: \`2xx\`, \`5xx\`, \`ko\`, \`ce\`, \`OOTD\`, \`KOC\`, \`freesize\`, \`basic\`, \`mix\`, \`match\`, \`hack dáng\`, \`item\`, \`form\`).
     * Thay hoàn toàn bằng tiếng Việt tròn vành rõ chữ: \`"hơn hai trăm"\`, \`"phối đồ"\`, \`"đủ cỡ"\`, \`"đơn giản dễ mặc"\`, \`"tôn dáng"\`, \`"phom dáng"\`, \`"mẫu này"\` để Veo 3 không trượt sang giọng Tây lơ lớ.
   - \`voiceoverScript\`: ghép nối các câu \`voice\` của những cảnh \`veo_lip_sync\` (không ghi chú ngoặc vuông, không emoji).`;
  }

  if (deliveryMode === "visual_music_only") {
    return `${coreHeader}

3. LUẬT CHẾ ĐỘ VISUAL + NHẠC NỀN + TEXT HOOK (0% LỜI THOẠI — CHẾ ĐỘ ĐANG CHỌN):
   - Hệ thống đang chạy chế độ **0% LỜI THOẠI** (${sceneCount} cảnh, tổng ~${safeDuration}s — chuẩn 30/34 video refs viral).
   - Đặt \`voiceoverScript: ""\` và đặt \`voice: ""\` cho TẤT CẢ các cảnh (và \`speakingMode: "silent_broll"\` cho mọi cảnh).
   - Dồn 100% sức mạnh câu chữ vào \`hook3s\` và \`onScreenText\` từng cảnh:
     * **Cảnh 1 (Hook 3s):** Dùng văn phong hội thoại 2 vai đời thực (\`🗣️: [Nỗi lo thật]\` -> \`👧🏻: [Giải pháp gọn]\`), hoặc câu hỏi/chấm điểm lẻ anti-hype (\`9,25/10 · Gọn eo, sáng da\`). Dưới 10–12 từ, cực dễ đọc trên màn hình dọc.
     * **Cảnh 2..N:** Nhãn cực gọn không che sản phẩm (\`LOOK 1 · Đi làm\`, \`Chất vải cận cảnh\`, hoặc để trống \`""\` ở cảnh Pure Aesthetic để khung hình sạch 100%).
     * **CTA mềm ở cảnh cuối:** Nhẹ nhàng kiểu \`Tham khảo ngay ở giỏ hàng nhé\` hoặc để trống cho phong cách Lookbook editorial.`;
  }

  // Default: voiceover_broll (Edge TTS / external voiceover over closed-lip B-roll)
  const minWords = Math.round(safeDuration * 2.8);
  const maxWords = Math.round(safeDuration * 3.3);
  const perSceneMin = Math.max(12, Math.round(minWords / sceneCount));
  const perSceneMax = Math.max(18, Math.round(maxWords / sceneCount));

  return `${coreHeader}

${hanoiLexiconAndAntiHype}

4. LUẬT THOẠI CHẾ ĐỘ VOICEOVER NỀN + B-ROLL (EDGE TTS — CHẾ ĐỘ ĐANG CHỌN):
   - Hệ thống đang chạy chế độ **VOICEOVER ĐỌC NỀN** (${sceneCount} cảnh, tổng ~${safeDuration}s; mọi cảnh đều đặt \`speakingMode: "silent_broll"\`).
   - Tốc độ đọc Edge TTS tiếng Việt tự nhiên ~2.9–3.2 chữ/giây.
   - Toàn bộ \`voiceoverScript\` PHẢI nằm trong khoảng **${minWords}–${maxWords} chữ**, chia đều vào \`voice\` của từng cảnh (mỗi cảnh khoảng **${perSceneMin}–${perSceneMax} chữ**) để khi ghép Auto-Edit không bị ngắn cụt hay hụt tiếng.
   - Không dùng [ngoặc vuông], không emoji trong \`voiceoverScript\` và \`voice\`, ngắt câu ngắn tự nhiên có dấu phẩy tạo nhịp thở.`;
}
