import type {
  ActingMode,
  AsmrPreset,
  DeliveryMode,
  LookbookTemplateId,
  ProductCategory,
} from "@/types/agent";
import { LOOKBOOK_BLUEPRINTS } from "@/lib/lookbook-blueprints";

/**
 * Comprehensive Anti-AI Expression, Pose & Finger Choreography Bank (#11).
 * Designed to eliminate robotic AI stares, frozen half-smiles, and stiff hands
 * across BOTH Lookbook and single-product Review campaigns.
 */
export const ANTI_AI_EXPRESSIVE_BANK = `=== ANTI-AI EXPRESSIVE ACTING & FINGER CHOREOGRAPHY BANK (ZERO ROBOTIC AI FACE) ===
- STRICT ANTI-AI FACE RULE: FORBID constant staring straight into the lens with a frozen identical half-smile. Vary eyes, mouth, head angle, and posture organically across seconds and across scenes:
  * EYE GAZE VARIATIONS (rotate naturally): brief relaxed eye-close, candid glance off-camera left/right, eyes following own hand movement, looking down at garment/shoes/bag then lifting gaze back up, genuine crescent eye-smile ("mắt cười híp"), bright surprised-delighted widening.
  * MOUTH & EXPRESSION VARIATIONS (0% speech/talking; follow active deliveryMode mouth lock): calm neutral poise, observing focus, relaxed closed-lip smile, gentle softening release; when visual_music_only allows, natural open smile or playful subtle pout.
  * BODY & SILHOUETTE VARIATIONS (rotate across scenes): weight-bearing leg shift before stepping, crossed-ankle poise, 3/4 side profile turn, near-back turn glancing back over shoulder, one hand resting lightly on hip or in pocket (only if garment has pockets), hair tuck behind ear, fingertips grazing lapel/hem/belt.
  * FINGER MICRO-CHOREOGRAPHY (NATURAL FLEXIBLE FINGERS — ZERO STIFF MITTENS): fingers curve softly at varied angles (never glued together flat), thumb and index lightly pinch bag strap or real accessory, ring/pinky relaxed softly curled, gentle fingertip glide along fabric weave/buttons/waistband, smooth unhurried transitions so anatomy stays 100% realistic.`;

export function getActingModeVeoDirective(
  actingMode?: ActingMode | null,
  templateId?: LookbookTemplateId | null,
  options?: {
    /** When true, emits a lean 2-line scene-specific directive instead of the 180-word full bank (prevents Veo 3 prompt dilution) */
    compactForScene?: boolean;
    sceneExpression?: string | null;
  }
): string {
  if (actingMode === "template_clone" && templateId && templateId in LOOKBOOK_BLUEPRINTS) {
    const bp = LOOKBOOK_BLUEPRINTS[templateId];
    return `=== ACTING MODE: 1:1 VIDEO TEMPLATE CLONE (${bp.blueprintVersion} · ${bp.creatorHandle}) ===
Strictly replicate the exact gaze transitions, micro-expressions, posture cadence, and finger movements of ${bp.creatorHandle} (${bp.blueprintVersion}):
${bp.templateCloneDirective}
Keep finger anatomy 100% relaxed and flexible (zero stiff frozen hands, zero robotic camera-locked stare).`;
  }
  if (options?.compactForScene) {
    const exprCue = options.sceneExpression?.trim()
      ? `Target scene expression & gaze: ${options.sceneExpression.trim()}.`
      : "Follow the exact two-beat expression shift and physical action in Section 5.";
    return `=== ACTING MODE: EXPRESSIVE ANTI-AI (SCENE-LOCKED — ZERO ROBOTIC FREEZE) ===
- ${exprCue}
- Keep fingers softly curved and naturally flexible (zero stiff mittens), eye blinking organic, and strictly avoid holding a frozen identical half-smile across the clip.`;
  }
  return ANTI_AI_EXPRESSIVE_BANK;
}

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
  creativeStyleId?: string | null;
  scenario?: string | null;
  bpm?: number | null;
}

function buildRefMovementLibraryBlock(
  category: ProductCategory,
  options?: VeoPromptCraftOptions
): string {
  const deliveryMode: DeliveryMode = options?.deliveryMode || "voiceover_broll";
  const styleId = (options?.creativeStyleId || "").toLowerCase();
  const scenario = (options?.scenario || "").toLowerCase();
  const bpm = typeof options?.bpm === "number" && Number.isFinite(options.bpm) ? options.bpm : null;

  const isUpbeatOrDanceFriendly =
    deliveryMode !== "veo_talking_head" &&
    (styleId === "cute_girly" ||
      styleId === "streetwear_y2k" ||
      deliveryMode === "visual_music_only" ||
      (bpm !== null && bpm >= 110));

  const isEditorial =
    styleId === "luxury_editorial" ||
    styleId === "cinematic_fashion" ||
    styleId === "korean_minimalist";

  const productInteractionBank =
    category === "dress"
      ? `- Product Interactions (Dress — from 39 refs): light two-finger skirt-hem lift & float letting ruffles/pleats sway with exact hemline locked (ref-11, 14, 16); controlled 35–55° waist/skirt turn (ref-12); adjusting off-the-shoulder/neckline edge neatly (ref-20, 21); fingertips tracing waistline/corset/pleats & pausing on lace detail (ref-03, 36); sweeping long hair to one side to reveal neckline/back strap (ref-23); natural seated hem-smoothing reflex (ref-24); smooth Self-Zoom stepping closer to show weave/lace (ref-12, 36).`
      : category === "footwear"
        ? `- Product Interactions (Footwear — from 39 refs): weight-transfer step with crisp floor/ground contact shadows; neat toe-point & light heel-tap on the ground/floor (ref-37); seated cafe POV subtle ankle-tilt & heel-lift showing toe box & straps (ref-06, 08); controlled single-heel lift back revealing sole/heel silhouette (ref-07, 21).`
        : `- Product Interactions (Clothing — from 39 refs): opening arms 30° to show fit & waist gap (ref-02, 15); gently pinching/stretching sleeve or hem closer to camera to prove fabric quality (ref-05); adjusting collar/cuff/strap once then releasing naturally (ref-17, 20); casual hands-in-pocket contrapposto stance (ref-20, 23); 3/4 turn smoothing side seam & pausing to inspect stitching (ref-02, 04).`;

  const expressionBank = isUpbeatOrDanceFriendly
    ? `- Expressions & Micro-Expressions (Upbeat/Playful — from 39 refs): playful nose-scrunch smile (ref-16), subtle single-eye wink (ref-16), tiny single-cheek puff or lip-pout, playful side-eye into bright open-tooth smile, sharp focus squint + chin tilt on beat trigger (ref-11, 18), two-contrast shift (cool chic ↔ crescent eye-smile, ref-37), warm over-shoulder grin (ref-04, 23).`
    : isEditorial
      ? `- Expressions & Micro-Expressions (Editorial/Minimalist — from 39 refs): dreamy off-camera gaze locking lens at key beat (ref-04, 23, 24), relaxed parted-lips editorial breath + 6° chin-up tilt, soft gaze down at fabric with gentle lip press then warm confident smile (ref-05, 15), chic High-Fashion poise switching to friendly warm smile (ref-37), slow natural double-blink & over-shoulder smile outro (ref-04, 12).`
      : `- Expressions & Micro-Expressions (Natural UGC — from 39 refs): realistic situational reactions (considering fit in mirror, discovering a crisp seam/button detail, quiet satisfaction nod after adjusting, smiling then softening naturally, honest hesitant lip press), friendly bestie eye-smile with gentle head tilt (ref-05, 36), subtle eyebrow raise on key point (ref-02, 03, 14).`;

  const gestureAndDanceBank = isUpbeatOrDanceFriendly
    ? `- Gestures, Beat-Synced Groove & Hand-Dance (Veo-Safe — from ref-02, 04, 09, 11, 14, 15, 16, 17, 25, 29, 32):
     * Body Groove: gentle left-to-right hip sway, playful ~10° forward lean, subtle alternating shoulder bounce + micro chin-nod on beat (ref-09, 17, 29), cute inward knee-tilt or playful toe-point/side-heel lift (ref-11, 16, 29) — always slightly asymmetric and natural, NEVER stiff robotic loops.
     * Hand-Dance & Info Triggers: index-finger pointing upward toward top-frame occasion text (ref-02, 17), crisp index-finger point toward camera on beat-drop (ref-11), light finger-snap at chest (ref-15), graceful open-palm push left/right (ref-29), cute palms framing chin ("pose hoa nở") or fingertip tap near cheek (ref-16), mini finger-heart / thumbs-up (ref-05, 15, 17), warm closing wave or subtle air-kiss outro (ref-04, 07, 25).
     * Veo 3 Finger-Safety Rule: keep hand motions smooth and moderate speed, never rapidly crossing fingers over face/mouth so anatomy stays 100% clean.`
    : `- Gestures & Natural Transitions (Editorial / UGC — from ref-02, 04, 05, 12, 17, 20, 23):
     * Silhouette & Transition Poses: step-and-settle standing leg weight shift, eye-then-head-then-shoulder turn when called, one hand casually resting on hip (ref-02, 15), arms open 30° silhouette reveal, smooth 2-step Self-Zoom closer to lens (ref-12), 3/4 turn with over-the-shoulder glance (ref-04, 12), warm friendly mini-wave or subtle nod outro (ref-04, 05).
     * Conversational / Talking-Head Gestures: open relaxed palm below chin height near lower frame edge (NEVER crossing mouth), fingertips lightly pausing on collar/waist/seam while inspecting (ref-05, 36).`;

  const scenarioMicroActions =
    scenario === "cafe"
      ? `lifting/stirring iced drink with straw, resting forearm candidly on cafe table, natural hem-smoothing while seated (ref-24, 26)`
      : scenario === "street" || scenario === "travel"
        ? `lightly adjusting sunglasses, slipping phone into pocket, candid glance down street before turning to smile (ref-04, 23)`
        : `lightly touching bag strap/clasp on shoulder (ref-21), grazing chair/doorway edge (ref-19, 20), smoothing collar or sleeve cuff (ref-20)`;

  return `5. KHO ĐỘNG TÁC, BIỂU CẢM & NHÚN NHẢY THẬT TỪ 36 VIDEO REF (BẮT BUỘC BỐC CHỌN ĐA DẠNG VÀO CÁC MỐC 0-2s / 2-4s / 4-6s / 6-8s — CẤM LẶP LẠI CÙNG 1 KIỂU ĐỨNG TĨNH):
   ${productInteractionBank}
   ${expressionBank}
   ${gestureAndDanceBank}
   - Unconscious Everyday Micro-Actions (from Mục 8, 36 refs): tucking loose hair strand behind ear (ref-04, 05, 20), sweeping hair over one shoulder (ref-23), smooth weight shift between legs (ref-02, 14), plus context micro-actions: ${scenarioMicroActions}.
   - ANTI-REPETITION RULE: Across scenes (SC-01..SC-0N), actively rotate different gestures, micro-actions, and expressions from this 36-Ref Bank so every scene feels alive, varied, and unmistakably like a real top Vietnamese KOC.`;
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
      ? `- Dress Visual Proof & HEMLINE LOCK (CRITICAL — ZERO SKIRT/TAIL LENGTH DRIFT):
     * LOCK EXACT DRESS/SKIRT HEMLINE & TAIL LENGTH identical to Frame 1 throughout the entire clip: specify the exact hem anchor (e.g., mid-thigh / knee / mid-calf / ankle) and strictly forbid hemline elongation, shortening, phantom trailing skirt tail growth, slit height shift, or silhouette inflation during steps or turns.
     * Veo-safe movement: grounded step forward -> controlled 35-to-55 degree turn letting the existing skirt fabric sway with natural gravity/inertia (never spawning extra train fabric) -> fingertip touch along waistline/pleats/neckline -> subtle self-zoom closer to camera to prove true weave & tailoring.`
      : category === "footwear"
        ? `- Footwear Visual Proof & PROPORTION LOCK (Veo-safe):
     * LOCK EXACT heel height, toe box shape, straps/laces/buckles, and sole thickness identical to Frame 1 (zero sole thickening or strap disappearing during steps).
     * Veo-safe movement: grounded 2-step walk with crisp floor contact shadows -> seated cafe POV or standing subtle heel-lift/ankle-tilt showing toe box, straps, sole thickness, and specular leather highlight -> clean tilt-up to full outfit.`
        : `- Clothing Visual Proof & LENGTH/FIT LOCK (Veo-safe):
     * LOCK EXACT garment hem length (never shorten regular tops into croptops or stretch jackets longer), collar/lapel shape, sleeve cuff position, buttons/zippers, and trouser/skirt hemline identical to Frame 1.
     * Veo-safe movement: relaxed contrapposto weight shift -> one hand gently smooths lapel, collar, or sleeve drape to prove real weave/thickness -> natural 35-degree turn or casual hand-in-pocket posture showing true fit & exact length.`;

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
     * Giữ môi khép thư giãn suốt clip (0% thoại): "Her lips remain naturally closed and relaxed throughout the clip — strictly no talking, no mouth opening, no lip movement, zero speech, zero background music."`
      : deliveryMode === "visual_music_only"
        ? `2. CHẾ ĐỘ VISUAL + NHẠC NỀN (0% THOẠI · BIỂU CẢM TỰ NHIÊN KHÔNG ĐÓNG BĂNG):
   - MỌI cảnh đặt \`speakingMode: "silent_broll"\` và \`voice: ""\`.
   - MỌI \`veoVideoPrompt\` PHẢI khóa 0% thoại & 0% BGM: "0% speech, strictly NO talking, NO singing, NO fake lip-sync, zero background music — while natural facial expressions (calm observing focus, soft closed-lip smile, or brief genuine smile with relaxed release) follow the scene's gaze and intent naturally."`
        : `2. KHÓA MÔI IM LẶNG (STRICT CLOSED-LIP LOCK — CHẾ ĐỘ VOICEOVER ĐỌC NỀN):
   - MỌI cảnh đều đặt \`speakingMode: "silent_broll"\`.
   - MỌI \`veoVideoPrompt\` PHẢI ghi rõ: "the exact 21-year-old Vietnamese woman from the first frame keeps her lips naturally closed and relaxed with soft poise and natural eye blinking — strictly NO talking, NO mouth opening, NO open-tooth grin, NO singing, zero spoken dialogue, zero background music."`;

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

4. SHOW DON'T TELL, TIMELINE HÀNH ĐỘNG THEO TỪNG MỐC GIÂY (BẮT BUỘC CHI TIẾT NGANG PROMPT ẢNH 4K):
   ${categoryProofGuide}
   - **BẮT BUỘC CHIA TIMELINE THEO GIÂY CỤ THỂ TRONG MỌI \`veoVideoPrompt\`** (CẤM viết prompt sơ sài 2-3 câu chung chung!):
     * Với clip **8 giây**: PHẢI viết rõ đủ **4 mốc 2 giây** theo cấu trúc:
       - \`0-2s:\` Tư thế xuất phát từ Frame 1 + chuyển động khởi đà + ánh mắt đầu tiên + micro-action tự nhiên (VD: đổi trọng tâm chân, nghiêng nhẹ đầu, chớp mắt thật).
       - \`2-4s:\` Hành động chính khoe sản phẩm (bước nhẹ / xoay 35-55° giữ nguyên tuyệt đối độ dài tà váy/vạt áo / tay vuốt nhẹ chất vải hoặc chạm cổ áo/cạp váy) + phản ứng quán tính thật của vải và tóc.
       - \`4-6s:\` Hành động phụ & micro-action đời thường tạo sự sống động (VD: vén lọn tóc mai qua tai, chỉnh nhẹ dây túi/cổ tay áo, bước self-zoom gần cam hơn, chuyển ánh mắt từ chi tiết sản phẩm ngước lên ống kính).
       - \`6-8s:\` Hồi dáng (Recovery) mượt mà, giữ tư thế tôn dáng nhất + nụ cười mỉm tự nhiên (nếu \`veo_lip_sync\`: kết câu thoại trước 7.2s, 7.2–8.0s khép môi cười ấm nhìn cam).
     * Với clip **4 giây**: PHẢI viết rõ **2–3 mốc giây** (\`0-1.5s:\`, \`1.5-3s:\`, \`3-4s:\` hoặc \`0-2s:\`, \`2-4s:\`) với hành động sắc gọn, 1 micro-action rõ ràng và hold cuối mượt.
   - **CẤU TRÚC ĐẦY ĐỦ CỦA MỖI \`veoVideoPrompt\`:** Phải chứa đủ 6 lớp thông tin rõ ràng: (1) Subject & KOC DNA Lock, (2) Hero Product & Hemline/Silhouette Anti-Drift Lock, (3) Paired Styling Lock, (4) Camera, Framing & Environment/Lighting Lock, (5) Second-by-Second Timeline (\`0-2s / 2-4s / 4-6s / 6-8s\`), (6) Audio/Lip-Sync or Closed-Lip + ASMR + 0% BGM + Anti-AI Realism Lock.
   - **Eye Gaze (Cấm nhìn trừng trừng cam 100%):** Mô tả ánh mắt chuyển tự nhiên — liếc xuống chi tiết áo/tay trong 1–2s rồi quay lại giao tiếp mắt với ống kính, hoặc phong cách candid nhìn lơ đãng rồi ngoái cười chốt cuối clip (ref-23, 24).
   - **Bất đối xứng & Quán tính thật:** Dáng đứng contrapposto dồn trọng tâm 1 chân, hai tay KHÔNG làm động tác đối xứng giống hệt nhau, KHÔNG đóng băng bàn tay quá 2 giây (tránh lỗi ref-10); tóc mai, tà váy, dây túi xách chuyển động có độ trễ quán tính tự nhiên nhưng TUYỆT ĐỐI giữ nguyên chiều dài/phom gốc; ưu tiên kỹ thuật **Self-Zoom** (tự bước nhẹ lại gần cam để đổi cỡ cảnh mượt).
   - **Chất ảnh UGC thật:** Authentic smartphone UGC daylight aesthetics, realistic natural skin micro-texture (zero plastic/waxy skin), true fabric creases and grounded floor contact shadows, zero garment morphing, zero hemline drift, zero text overlays, zero watermarks.

${buildRefMovementLibraryBlock(category, options)}`;
}

export function getTryOnPromptCraftSkill(category: ProductCategory): string {
  const baseCraft = `EXPERT 4K GOOGLE FLOW TRY-ON CRAFT (ANTI-AI VERIFIED · MOTION-READY):
- Ultra-sharp 4K candid fashion photography (vertical 9:16), authentic smartphone/35mm daylight aesthetics, realistic skin micro-texture matching Xu's authentic fair-rosy complexion uniformly across face, neck, arms, and legs—strictly ZERO plastic/porcelain AI sheen, ZERO added blemishes/freckles, and ZERO identity/scale drift.
- Motion-ready contrapposto pose with clear weight-bearing leg, grounded floor/ground contact shadows, hands touching only real visible garment details or props (never hovering mid-air), and clear framing margin for the planned opening movement—STRICTLY AVOID stiff passport standing or frozen robotic hands.
- Strictly preserve 100% of the locked background environment, directional natural daylight, grounded contact shadows, paired styling outfit/shoes/bag, makeup tone, and hairstyle.`;

  if (category === "footwear") {
    return `${baseCraft}\n- FOOTWEAR FIDELITY: Full-body framing including the entire shoes down to crisp floor contact shadows and realistic specular highlights on leather/patent surfaces; preserve exact toe shape, heel height, straps/laces, and sole thickness with natural slender 167cm/48kg leg and ankle anatomy.`;
  }
  if (category === "dress") {
    return `${baseCraft}\n- DRESS FIDELITY: Preserve exact neckline cut, sleeve structure, waistline cinch, slit height, exact hemline length (never shorten/lengthen), and authentic multi-layer fabric drape/opacity with natural body shadows.`;
  }
  return `${baseCraft}\n- GARMENT FIDELITY: Preserve exact collar, buttons/zippers, pockets, exact garment length & fit from the product spec (never turn regular-length tops/jackets into croptops), exact selected colorway (no color washout), and true-to-life fabric weave.`;
}
