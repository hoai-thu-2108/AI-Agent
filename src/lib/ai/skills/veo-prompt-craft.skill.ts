import type { AsmrPreset, DeliveryMode, ProductCategory } from "@/types/agent";

export const XU_VOICE_DNA_LOCK = `She speaks directly to the camera in Vietnamese with a clear, warm, natural Northern Vietnamese (Hanoi) accent — youthful 21-year-old female voice, soft-to-medium pitch, friendly conversational tone like chatting with a close friend, calm steady pacing (about 3 words per second), crisp syllable clarity, gentle natural breathing pauses at commas. Recorded close-up indoors in a quiet apartment, clean intimate natural room acoustics, zero studio reverb, zero background music.`;

export const VIETNAMESE_LIP_SYNC_DIRECTIVE = `Authentic Vietnamese lip-sync with restrained, relaxed jaw and lip movement, quick clean consonant closures, no exaggerated wide English-style mouth stretching. Natural smiling speech with subtly upturned lip corners, natural upper-teeth visibility only when smiling, gentle eyebrow raises on emphasized words, subtle 3-to-5 degree head tilts aligned with Vietnamese tonal inflections, and natural irregular eye blinking. In the final 0.8 seconds after finishing her line, she softly closes her lips into a warm, relaxed smile while maintaining gentle eye contact.`;

export const ASMR_FOLEY_PROMPTS: Record<Exclude<AsmrPreset, "none">, string> = {
  fabric_room:
    "Subtle natural fabric rustle as her hand gently smooths the garment and the fabric sways softly, paired with quiet warm apartment room tone.",
  unboxing_paper:
    "Crisp, delicate ASMR sound of lifting a box lid, soft rustling of thin tissue paper, and light paper hangtag touch in a quiet room.",
  zipper_hardware:
    "Clean, delicate metallic click of a handbag clasp or concealed zipper gliding smoothly with subtle garment movement.",
  cafe_lifestyle:
    "Very faint, cozy cafe ambience with a single gentle clink of ice cubes inside a glass and soft distant background warmth, zero intelligible chatter.",
  footwear_floor:
    "Crisp, light rhythmic taps of shoes stepping naturally on polished dark walnut hardwood flooring, subtle garment movement.",
};

export interface VeoPromptCraftOptions {
  deliveryMode?: DeliveryMode;
  asmrPreset?: AsmrPreset;
  sceneCount?: number;
}

/**
 * Skill 03 (v3) — Expert 4K Try-on, Veo 3 Lip-Sync, Human Realism & Optional ASMR Craft
 * Distilled from 36 real KOC refs + lip-sync/ASMR deep-dive with SELECTIVE branch injection.
 */
export function getVeoPromptCraftSkill(
  category: ProductCategory,
  options?: VeoPromptCraftOptions
): string {
  const deliveryMode: DeliveryMode = options?.deliveryMode || "voiceover_broll";
  const asmrPreset: AsmrPreset = options?.asmrPreset || "none";

  const categoryProofGuide =
    category === "dress"
      ? `- Dress Visual Proof (Veo-safe): grounded step forward -> smooth 35-to-60 degree turn letting skirt hem/chiffon drape with real inertia -> fingertip touch along waistline/pleats/neckline -> subtle self-zoom closer to camera to show texture & tailoring.`
      : category === "footwear"
        ? `- Footwear Visual Proof (Veo-safe): grounded 2-step walk with crisp floor contact shadows -> seated cafe POV or standing subtle heel-lift/ankle-tilt showing toe box, straps, sole thickness, and specular leather highlight -> clean tilt-up to full outfit.`
        : `- Clothing Visual Proof (Veo-safe): relaxed contrapposto weight shift -> one hand gently smooths lapel, collar, or sleeve drape to prove real weave/thickness -> natural 35-degree turn or casual hand-in-pocket posture showing true fit & exact length.`;

  // SELECTIVE INJECTION 1: Audio + Lip-Sync branch strictly for active deliveryMode
  const deliveryBranch =
    deliveryMode === "veo_talking_head"
      ? `2. CHẾ ĐỘ NÓI KHỚP MIỆNG VEO 3 (TALKING-HEAD + SILENT B-ROLL MIX — CHẾ ĐỘ ĐANG CHỌN):
   - **Với cảnh \`speakingMode: "veo_lip_sync"\` (BẮT BUỘC góc Trung-cận Chest-up):**
     * \`imagePrompt\` BẮT BUỘC tạo khung hình **eye-level medium close-up (chest-up framing)**, đủ pixel gương mặt rõ nét cho Veo 3 lip-sync (CẤM góc toàn thân xa).
     * KHÔNG vừa đi catwalk/xoay mạnh vừa nói. Neo 1 tay tự nhiên (đặt nhẹ gần eo hoặc giữ tư thế thư giãn), tay còn lại chỉ nhẹ vào cổ áo/nếp vải đang nói.
     * BẮT BUỘC nhúng trọn vẹn nguyên tắc Voice DNA & Khẩu hình tiếng Việt này vào \`veoVideoPrompt\`:
       - Voice DNA: "${XU_VOICE_DNA_LOCK}"
       - Lip-Sync: "${VIETNAMESE_LIP_SYNC_DIRECTIVE}"
       - Exact Dialogue line: Dialogue (Vietnamese): "<chính xác nội dung trường voice của cảnh này>"
   - **Với cảnh \`speakingMode: "silent_broll"\` (Toàn thân khoe dáng / Cận chất vải):**
     * Giữ môi khép mỉm cười tự nhiên suốt 8 giây: "Her lips remain completely closed and relaxed in a soft natural smile throughout the clip — strictly no talking, no mouth opening, no lip movement, zero speech, zero background music."`
      : `2. KHÓA MÔI IM LẶNG (STRICT CLOSED-LIP LOCK — CHẾ ĐỘ ${deliveryMode === "visual_music_only" ? "VISUAL + NHẠC NỀN" : "VOICEOVER ĐỌC NỀN"}):
   - MỌI cảnh đều đặt \`speakingMode: "silent_broll"\`.
   - MỌI \`veoVideoPrompt\` PHẢI ghi rõ: "the exact 21-year-old Vietnamese woman from the first frame keeps her lips naturally closed with relaxed authentic smile and natural eye blinking — strictly NO talking, NO mouth opening, NO lip movement, NO singing, zero spoken dialogue, zero background music."`;

  // SELECTIVE INJECTION 2: Exact ASMR Foley layer ONLY for active asmrPreset
  const asmrBranch =
    asmrPreset === "none"
      ? `3. ÂM THANH NỀN (ASMR TẮT):
   - ${deliveryMode === "veo_talking_head" ? 'Cảnh nói chỉ giữ "clean intimate apartment room acoustics, zero background music, zero sound effects"; cảnh B-roll giữ "quiet natural room tone only, zero speech, zero background music".' : 'Ghi rõ "quiet subtle natural room tone only, zero spoken dialogue, zero background music, zero artificial sound effects".'}`
      : `3. LỚP ÂM THANH ASMR NỀN (OPTIONAL FOLEY ĐANG BẬT: \`${asmrPreset}\`):
   - Mô tả foley chuẩn để nhúng vào \`veoVideoPrompt\`: "${ASMR_FOLEY_PROMPTS[asmrPreset]}"
   - ${deliveryMode === "veo_talking_head" ? 'Với cảnh nói (`veo_lip_sync`): BẮT BUỘC thêm câu khóa cân bằng: "All ambient and fabric foley stays very subtle and low in volume (10-15%) strictly underneath her voice, never competing with or masking her Vietnamese speech." Với cảnh `silent_broll`: giữ ASMR rõ nét tự nhiên (40-60%), zero speech.' : 'Giữ ASMR foley rõ nét tự nhiên (40-60%) gắn trực tiếp với chuyển động vải/giày/đồ vật trong hình, zero speech, zero background music.'}
   - TUYỆT ĐỐI CẤM yêu cầu Veo 3 tự sinh nhạc nền (BGM) hoặc hiệu ứng pop/ting (hậu kỳ sẽ xử lý riêng).`;

  return `[SKILL 03 (v3): VEO 3 9:16 LIP-SYNC, HUMAN REALISM, ANTI-AI & ASMR CRAFT]
1. KHÓA DANH TÍNH, MÃ MÀU & KHÔNG GIAN THỐNG NHẤT (ANTI-AI TỪ ref-10, 11, 13):
   - Luôn gọi chủ thể là "the exact 21-year-old Vietnamese woman from the first frame" (CẤM dùng tên người nổi tiếng hay từ khóa dễ kích hoạt filter "prominent people" của Google Flow).
   - Khóa 100% mã màu sản phẩm, chiều dài/phom dáng thật, đường may/cúc, đồ phối kèm, makeup, kiểu tóc và ĐÚNG 1 không gian bối cảnh thống nhất từ khung hình đầu (không để đổi màu vải hay đổi tỷ lệ mặt/chân giữa các cảnh).
   - TRÁNH đặt KOC xoay sát gương lớn phía sau (gương là tử huyệt dễ gây lỗi phản chiếu sai vật lý trên Veo 3).

${deliveryBranch}

${asmrBranch}

4. SHOW DON'T TELL, EYE GAZE & HUMAN REALISM (3 NHỊP TRỌN 8 GIÂY):
   ${categoryProofGuide}
   - Chia rõ 3 nhịp liên hoàn có chuỗi **Anticipation -> Action -> Recovery** (0.0–2.5s / 2.5–5.5s / 5.5–8.0s).
   - **Eye Gaze (Cấm nhìn trừng trừng cam 100%):** Mô tả ánh mắt chuyển tự nhiên — liếc xuống chi tiết áo/tay trong 1–2s rồi quay lại giao tiếp mắt với ống kính, hoặc phong cách candid nhìn lơ đãng rồi ngoái cười chốt cuối clip (ref-23, 24).
   - **Bất đối xứng & Quán tính thật:** Dáng đứng contrapposto dồn trọng tâm 1 chân, hai tay KHÔNG làm động tác đối xứng giống hệt nhau, KHÔNG đóng băng bàn tay quá 2 giây (tránh lỗi ref-10); tóc mai, tà váy, dây túi xách chuyển động có độ trễ quán tính tự nhiên; ưu tiên kỹ thuật **Self-Zoom** (tự bước nhẹ lại gần cam để đổi cỡ cảnh mượt).
   - **Chất ảnh UGC thật:** Authentic smartphone UGC daylight aesthetics, realistic natural skin micro-texture (zero plastic/waxy skin), true fabric creases and grounded floor contact shadows, zero text overlays, zero watermarks.`;
}

export function getTryOnPromptCraftSkill(category: ProductCategory): string {
  const baseCraft = `EXPERT 4K GOOGLE FLOW TRY-ON CRAFT (ANTI-AI VERIFIED):
- Ultra-sharp 4K candid fashion photography (vertical 9:16), authentic smartphone/35mm daylight aesthetics, realistic skin micro-texture uniformly matched across face, neck, arms, and legs—strictly ZERO plastic/porcelain AI sheen and ZERO identity/scale drift.
- Editorial-natural contrapposto pose with genuine life (asymmetric weight shift onto one leg, one hand casually smoothing fabric/pocket or holding bag, subtle natural head tilt and relaxed effortless expression)—STRICTLY AVOID stiff passport standing or frozen robotic hands.
- Strictly preserve 100% of the locked background environment, soft natural daylight, grounded floor contact shadows, paired styling outfit/shoes/bag, makeup tone, and hairstyle.`;

  if (category === "footwear") {
    return `${baseCraft}\n- FOOTWEAR FIDELITY: Full-body framing including the entire shoes down to crisp floor contact shadows and realistic specular highlights on leather/patent surfaces; preserve exact toe shape, heel height, straps/laces, and sole thickness with natural slender 167cm/48kg leg and ankle anatomy.`;
  }
  if (category === "dress") {
    return `${baseCraft}\n- DRESS FIDELITY: Preserve exact neckline cut, sleeve structure, waistline cinch, slit height, exact hemline length (never shorten/lengthen), and authentic multi-layer fabric drape/opacity with natural body shadows.`;
  }
  return `${baseCraft}\n- GARMENT FIDELITY: Preserve exact collar, buttons/zippers, pockets, exact garment length & fit from the product spec (never turn regular-length tops/jackets into croptops), exact selected colorway (no color washout), and true-to-life fabric weave.`;
}
