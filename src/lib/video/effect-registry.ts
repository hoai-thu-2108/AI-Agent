import { FFMPEG_WASM_CAPABILITY_MANIFEST } from "./capability-manifest";
import type { SilenceInterval } from "./timeline-mapper";
import type {
  AutoEditSpeedProfile,
  AutoEditTransitionMode,
  CameraAnchorPreset,
  CameraKenBurnsConfig,
  CameraKeyframeConfig,
  CameraKeyframeEasing,
  CameraKeyframePoint,
  CameraPanConfig,
  CameraPunchInConfig,
  CameraSmoothZoomConfig,
  CameraTiltConfig,
  CameraTransformConfig,
  SpeedCurveSegment,
  TimeBoomerangConfig,
  TimeFreezeFrameConfig,
  TimeLapseConfig,
  TimeLapseFactor,
  TimeReverseConfig,
  TimeSpeedCurveConfig,
} from "@/types/agent";

export type EffectVeoPolicy = "allowed" | "restricted" | "blocked";
export type EffectResourceClass = "low" | "medium" | "high";

export interface RegisteredEffectDef {
  id: string;
  label: string;
  group:
    | "transition"
    | "camera"
    | "time"
    | "typography"
    | "color"
    | "audio"
    | "mask"
    | "cut"
    | "qc"
    | "render";
  phase: "P0" | "P1" | "P2" | "P3";
  defaultEnabled: false;
  uiEnabled: boolean;
  devHarnessOnly?: boolean;
  requiredFilters: string[];
  veoLipSyncPolicy: EffectVeoPolicy;
  resourceClass: EffectResourceClass;
  notes?: string;
}

const ALL_BUILD_FILTERS = new Set<string>([
  ...FFMPEG_WASM_CAPABILITY_MANIFEST.prodVerifiedFilters,
  ...FFMPEG_WASM_CAPABILITY_MANIFEST.buildConfirmedCandidateFilters,
]);

/**
 * Whitelisted Effect Registry (P0 foundation).
 * Only registered effects with `enabled: true` are ever compiled;
 * arbitrary user/LLM filter strings are strictly rejected.
 */
export const EFFECT_REGISTRY: Record<string, RegisteredEffectDef> = {
  TR01: {
    id: "TR01",
    label: "Slide dọc lên/xuống",
    group: "transition",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["xfade"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
  },
  TR02: {
    id: "TR02",
    label: "Wipe ngang/dọc",
    group: "transition",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["xfade"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
  },
  TR03: {
    id: "TR03",
    label: "Diagonal Wipe",
    group: "transition",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["xfade"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
  },
  TR08: {
    id: "TR08",
    label: "Thời lượng chuyển cảnh theo từng điểm nối",
    group: "transition",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["xfade"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "low",
    notes: "Chỉnh thời lượng xfade từng điểm nối (0.15–1.0s), làm mốc chung videoOverlapSec cho hình, tiếng, caption & SFX; khóa Cut trên Veo thoại và guard >=5 cảnh 1080p.",
  },
  TR09: {
    id: "TR09",
    label: "Điều khiển Audio Crossfade theo điểm nối",
    group: "transition",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["acrossfade", "afade", "adelay", "amix"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "low",
    notes: "Bật/tắt, chỉnh thời lượng (<= videoOverlapSec) và đường cong tri/qsin/log cho audio crossfade từng điểm nối, neo 0ms lệch A/V theo videoOverlapSec.",
  },
  CAM01: {
    id: "CAM01",
    label: "Punch-in nội cảnh",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn zoom ≤ 1.20x và khóa neo khuôn mặt an toàn.",
  },
  CAM02: {
    id: "CAM02",
    label: "Smooth Zoom",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn zoom ≤ 1.20x và khóa neo khuôn mặt an toàn.",
  },
  CAM03: {
    id: "CAM03",
    label: "Pan ngang/dọc",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn oversample ≤ 1.15x và khóa vùng khuôn mặt an toàn.",
  },
  CAM04: {
    id: "CAM04",
    label: "Tilt 2D giả lập",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn oversample ≤ 1.15x và khóa hành trình dọc trong 55% vùng trên để không cắt mặt.",
  },
  CAM05: {
    id: "CAM05",
    label: "Ken Burns ảnh tĩnh",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
    notes: "Biến ảnh tĩnh (dọc hoặc ngang) thành clip 9:16 có pan/zoom nhẹ; khóa trên cảnh thoại Veo.",
  },
  CAM07: {
    id: "CAM07",
    label: "Xoay khung hình 90°/180°/270°",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["rotate"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Xoay thuận chiều kim đồng hồ 90°/180°/270° bằng bộ lọc transpose nhanh trước khi crop 9:16.",
  },
  CAM08: {
    id: "CAM08",
    label: "Lật ngang (Horizontal Flip)",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["hflip"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Lật gương theo trục ngang (áp dụng sau xoay, trước crop 9:16).",
  },
  CAM09: {
    id: "CAM09",
    label: "Lật dọc (Vertical Flip)",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["vflip"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Lật khung hình theo trục dọc (áp dụng sau xoay và lật ngang, trước crop 9:16).",
  },
  CAM12: {
    id: "CAM12",
    label: "Keyframe (Vị trí X/Y · Zoom · Xoay · Độ mờ)",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop", "rotate", "eq"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "medium",
    notes:
      "Nội suy mượt vị trí X/Y, Zoom, Xoay (-45°..+45°) và Độ mờ (0..1 hòa về nền đen #000000 trên lớp video cảnh trước lớp chữ/overlay) theo 2–8 mốc thời gian; cảnh thoại Veo tự giới hạn zoom ≤ 1.25x, khóa vùng mặt an toàn, khóa xoay 0° và độ mờ ≥ 0.5.",
  },
  TIME01: {
    id: "TIME01",
    label: "Freeze Frame",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["tpad", "trim", "concat"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Cảnh thoại Veo: chỉ cho phép sau khi nói xong hoặc trong khoảng im lặng đã xác minh.",
  },
  TIME02: {
    id: "TIME02",
    label: "Reverse Video",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    devHarnessOnly: false,
    requiredFilters: ["reverse"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "high",
    notes: "Đảo ngược đoạn nguồn sau trim (desktop: ≤ 4,0s ở 720p / ≤ 3,0s ở 1080p; mặc định tắt audio gốc); khóa trên cảnh thoại Veo 3 và thiết bị Mobile/Lite.",
  },
  TIME03: {
    id: "TIME03",
    label: "Boomerang",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    devHarnessOnly: false,
    requiredFilters: ["split", "reverse", "concat"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "high",
    notes: "Boomerang tiến-lùi mượt không trùng khung (desktop: đoạn nguồn sau trim ≤ 3,0s, xuất ~2× - 1 khung; mặc định tắt audio gốc); khóa trên cảnh thoại Veo 3 và thiết bị Mobile/Lite.",
  },
  TIME05: {
    id: "TIME05",
    label: "Time-lapse",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["setpts", "fps"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "low",
    notes: "Tua nhanh 2x–8x (mặc định tắt audio gốc); khóa trên cảnh thoại Veo 3 để bảo toàn khẩu hình.",
  },
  TIME06: {
    id: "TIME06",
    label: "Custom Speed Curve",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["split", "trim", "setpts", "concat"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
    notes: "Đường cong tốc độ 2–5 đoạn tùy chỉnh (0.5x–4.0x, mặc định tắt audio gốc); khóa trên cảnh thoại Veo 3.",
  },
  TXT02: {
    id: "TXT02",
    label: "Keyword Highlight",
    group: "typography",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
  },
  TXT09: {
    id: "TXT09",
    label: "Text Fade-out",
    group: "typography",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["fade", "overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
  },
  TXT16: {
    id: "TXT16",
    label: "Safe Area 9:16",
    group: "typography",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
  },
  TXT01: { id: "TXT01", label: "Word-by-Word Captions", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  TXT03: { id: "TXT03", label: "Karaoke Subtitle", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  TXT04: { id: "TXT04", label: "Typewriter", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["crop", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT05: { id: "TXT05", label: "Text Slide-in/out", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT06: { id: "TXT06", label: "Text Pop-up", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["fade", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT07: { id: "TXT07", label: "Text Bounce", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT08: { id: "TXT08", label: "Text Scale Animation", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["scale", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  TXT10: { id: "TXT10", label: "Text Gradient", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT11: { id: "TXT11", label: "Outline & Shadow tùy chỉnh", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT13: { id: "TXT13", label: "Animated CTA giỏ hàng", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  TXT14: { id: "TXT14", label: "Product Info Card (DB thật)", group: "typography", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL01: { id: "COL01", label: "LUT 3D (.cube + Intensity)", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["lut3d", "blend"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  COL02: { id: "COL02", label: "Brightness", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL03: { id: "COL03", label: "Contrast", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL04: { id: "COL04", label: "Saturation", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL05: { id: "COL05", label: "Exposure (EV)", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["exposure"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL06: { id: "COL06", label: "Temperature (White Balance)", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["colortemperature"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL07: { id: "COL07", label: "RGB Curves", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["curves"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL08: { id: "COL08", label: "Color Balance tùy chỉnh", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["colorbalance"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL10: { id: "COL10", label: "Vignette", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["vignette"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL11: { id: "COL11", label: "Sharpen tùy chỉnh", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["unsharp"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL16: { id: "COL16", label: "Custom Color Preset", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL18: { id: "COL18", label: "Preset Moody Street", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq", "colorbalance"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL19: { id: "COL19", label: "Preset Vintage Film", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq", "colorbalance", "curves"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL20: { id: "COL20", label: "Preset Soft Pastel", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq", "colorbalance"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  COL21: { id: "COL21", label: "Preset Luxury Fashion", group: "color", phase: "P1", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq", "unsharp", "colorbalance"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  AUD01: {
    id: "AUD01",
    label: "Multi-track Mixer (5 lớp + Ambience)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["amix", "volume", "aformat"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Thống nhất 5 track (Native, Voice, BGM, Ambience, SFX) qua amix normalize=0 không sụt giọng Xu.",
  },
  AUD02: {
    id: "AUD02",
    label: "Gain / Mute / Solo từng track",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["volume"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Dùng chung hàm tính effective gain/mute/solo giữa Web Audio preview và FFmpeg export.",
  },
  AUD03: {
    id: "AUD03",
    label: "Audio Ducking mượt (Attack / Release)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["volume"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Ramp tuyến tính mượt tại biên khoảng nói thay vì bước nhảy cứng.",
  },
  AUD05: {
    id: "AUD05",
    label: "Loudness Normalization (-16 LUFS)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["loudnorm", "alimiter"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Mặc định OFF (opt-in); áp 1-pass loudnorm trên master bus + alimiter tránh clipping.",
  },
  AUD10: {
    id: "AUD10",
    label: "Audio Fade-in / Fade-out từng track",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["afade"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Mượt đầu/cuối từng track (0–3s), tự giới hạn theo thời lượng thực của track.",
  },
  AUD14: {
    id: "AUD14",
    label: "Độ trễ âm thanh từng track (Delay)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["adelay"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Dịch mốc bắt đầu track (0–5000ms); khóa 0ms trên Native khi có cảnh thoại Veo lip-sync.",
  },
  AUD15: {
    id: "AUD15",
    label: "Time Stretch giữ pitch (atempo)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["atempo"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Chỉnh tốc độ track âm thanh 0.75x–1.50x giữ cao độ; khóa 1.0x trên cảnh thoại Veo lip-sync.",
  },
  CUT01: {
    id: "CUT01",
    label: "Smart Jump Cut",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["trim", "atrim", "concat", "scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cắt khoảng lặng từ AUD12 kèm punch-in nhẹ xen kẽ 1.06x, chừa 0.12s nhịp thở và bảo toàn 0.80s cuối clip.",
  },
  CUT02: {
    id: "CUT02",
    label: "Match Cut Metadata",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: [],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Lưu mốc neo & ghi chú Match Cut từ kịch bản/người dùng để căn điểm cắt giữa hai cảnh.",
  },
  CUT03: {
    id: "CUT03",
    label: "J-Cut",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["atrim", "adelay", "amix"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Cho tiếng cảnh sau vào sớm theo đoạn dư đầu thực tế (trimStartSec); tự giới hạn và cảnh báo nếu thiếu nguồn.",
  },
  CUT04: {
    id: "CUT04",
    label: "L-Cut",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["atrim", "adelay", "amix"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Giữ đuôi tiếng cảnh trước sang cảnh sau theo đoạn dư cuối thực tế; bảo toàn khẩu hình cảnh thoại Veo.",
  },
  CUT05: {
    id: "CUT05",
    label: "Cutaway",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "medium",
    notes: "Chèn shot minh họa toàn khung tại mốc chọn trong khi giữ audio chính chạy liên tục.",
  },
  CUT06: {
    id: "CUT06",
    label: "B-roll Overlay",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "medium",
    notes: "Chèn nhiều đoạn B-roll toàn khung trong các khoảng độc lập, giữ nguyên mạch audio A-roll.",
  },
  CUT07: {
    id: "CUT07",
    label: "Reaction Cut",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["overlay", "adelay", "amix"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "medium",
    notes: "Chèn shot phản ứng tại mốc nhấn; hỗ trợ tắt tiếng hoặc trộn nhẹ tiếng phản ứng theo cấu hình.",
  },
  CUT08: {
    id: "CUT08",
    label: "Montage",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["trim", "concat"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Ghép nhanh chuỗi shot theo thứ tự & nhịp thời lượng (0.6–2.5s/shot), hỗ trợ khớp beat map.",
  },
  CUT09: {
    id: "CUT09",
    label: "Insert Shot",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["trim", "concat"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "medium",
    notes: "Chèn nối shot cận sản phẩm vào timeline, cộng thêm thời lượng và tự dịch các mốc phía sau.",
  },
  CUT10: {
    id: "CUT10",
    label: "Loop Ending",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["concat", "xfade", "acrossfade"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes: "Lặp video thành phẩm 2×–3× kèm tùy chọn nối mượt ở điểm ghép vòng.",
  },
  AUD13: {
    id: "AUD13",
    label: "Silence Removal (Đồng bộ hình & tiếng)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["trim", "atrim", "concat"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cắt khoảng lặng đã xác minh từ AUD12 đồng bộ hình & tiếng, giữ 0.12s nhịp thở và 0.80s cuối clip.",
  },
  MASK01: { id: "MASK01", label: "Circle PiP", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["alphamerge", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  MASK02: { id: "MASK02", label: "Rounded PiP (Ảnh/Video)", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["alphamerge", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  MASK03: { id: "MASK03", label: "Custom Shape Mask", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["alphamerge", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  MASK04: { id: "MASK04", label: "Gradient Mask / Feather", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["alphamerge", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  MASK05: { id: "MASK05", label: "Regional Blur", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["crop", "gblur", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  MASK06: { id: "MASK06", label: "Green Screen / Chroma Key", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["chromakey", "overlay"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  MASK07: { id: "MASK07", label: "Multi-layer Composition (≤5 lớp/cảnh)", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  MASK08: { id: "MASK08", label: "Blend Modes (Screen/Overlay/Softlight/Multiply)", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["blend"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  MASK10: { id: "MASK10", label: "Double Exposure", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["blend"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  MASK11: { id: "MASK11", label: "Background Blur theo mask có sẵn", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["gblur", "maskedmerge"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  MASK12: { id: "MASK12", label: "Background Replacement theo mask có sẵn", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["maskedmerge"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  MASK13: { id: "MASK13", label: "Text Behind Subject theo mask có sẵn", group: "mask", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay", "maskedmerge"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  AUD12: {
    id: "AUD12",
    label: "Phát hiện khoảng lặng (Silence Detection)",
    group: "audio",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["silencedetect"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
    notes:
      "Phát hiện khoảng im lặng nguồn (Web Audio / silencedetect), tự ánh xạ lại sau trim để cấp verifiedSilenceIntervals cho TIME01 trên cảnh thoại Veo.",
  },
  AUD04: { id: "AUD04", label: "Khử nhiễu nền (Noise Reduction)", group: "audio", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["afftdn"], veoLipSyncPolicy: "allowed", resourceClass: "medium", notes: "Lọc tiếng quạt/nhiễu nền bằng afftdn (opt-in, mặc định tắt)." },
  AUD06: { id: "AUD06", label: "Voice Compressor", group: "audio", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["acompressor"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Nén động học giữ giọng nói đều và rõ kèm makeup gain." },
  AUD07: { id: "AUD07", label: "Voice EQ (Warm/Crisp/Broadcast/Custom)", group: "audio", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["equalizer"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Preset EQ giọng KOC nhẹ (±2–3dB) hoặc chỉnh tay 2 band." },
  AUD08: { id: "AUD08", label: "High-pass lọc rumble (<80Hz)", group: "audio", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["highpass"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Cắt tần số trầm/tiếng gió/va chạm mic trước khi lọc nhiễu và nén." },
  AUD09: { id: "AUD09", label: "De-esser giảm âm xì s/ch", group: "audio", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["deesser"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Làm dịu âm xì chói tai cho giọng đọc tiếng Việt." },
  AUD11: { id: "AUD11", label: "Peak Limiter tùy chỉnh ceiling", group: "audio", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["alimiter"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Tham số hóa ngưỡng giới hạn đỉnh trên master bus (mặc định OFF giữ 0.95)." },
  COL09: { id: "COL09", label: "Film Grain (Hạt film)", group: "color", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["noise"], veoLipSyncPolicy: "allowed", resourceClass: "medium", notes: "Tạo hạt film nhẹ ở cuối chuỗi màu (mặc định tắt)." },
  COL12: { id: "COL12", label: "Khử nhiễu hình (hqdn3d)", group: "color", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["hqdn3d"], veoLipSyncPolicy: "allowed", resourceClass: "medium", notes: "Khử nhiễu cảnh thiếu sáng bằng hqdn3d nhẹ (không dùng nlmeans)." },
  COL13: { id: "COL13", label: "Dreamy Glow (Highlight Glow)", group: "color", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["gblur", "blend"], veoLipSyncPolicy: "allowed", resourceClass: "high", notes: "Phát sáng nhẹ vùng highlight qua split + gblur + blend screen." },
  COL14: { id: "COL14", label: "HDR -> SDR Tone Mapping", group: "color", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["zscale", "tonemap"], veoLipSyncPolicy: "allowed", resourceClass: "high", notes: "Tự nhận diện metadata HLG/PQ/BT.2020 và chuyển về SDR BT.709 bằng zscale + tonemap." },
  COL15: { id: "COL15", label: "Color Match theo ảnh/cảnh tham chiếu", group: "color", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["eq", "colorbalance"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Lấy mẫu màu qua Canvas 160px, tự giới hạn biên an toàn bảo vệ tông da & màu sản phẩm." },
  TR04: { id: "TR04", label: "Chuyển cảnh Circle Open/Close", group: "transition", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["xfade"], veoLipSyncPolicy: "blocked", resourceClass: "medium", notes: "Mở/đóng vòng tròn bằng xfade circleopen/circleclose; khóa Cut trên cảnh thoại Veo." },
  TR05: { id: "TR05", label: "Chuyển cảnh Pixelize", group: "transition", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["xfade"], veoLipSyncPolicy: "blocked", resourceClass: "medium", notes: "Chuyển điểm ảnh bằng xfade pixelize; khóa Cut trên cảnh thoại Veo." },
  TR06: { id: "TR06", label: "Chuyển cảnh Blur (hblur)", group: "transition", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["xfade"], veoLipSyncPolicy: "blocked", resourceClass: "high", notes: "Chuyển mờ ngang 1 pass bằng xfade hblur; tuân thủ guard 1080p ≥5 cảnh." },
  TR07: { id: "TR07", label: "Custom Transition (Whitelist)", group: "transition", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["xfade"], veoLipSyncPolicy: "blocked", resourceClass: "high", notes: "3 biểu thức whitelist (Iris, Curtain, Soft Diag) đã kiểm chứng trên FFmpeg 5.1.4 WASM." },
  CAM06: { id: "CAM06", label: "Rung máy giả lập (Handheld Shake)", group: "camera", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["scale", "crop"], veoLipSyncPolicy: "restricted", resourceClass: "medium", notes: "Oversample 1.06–1.10x + sin/cos bounded, không lộ viền đen; cảnh thoại Veo giới hạn intensity ≤0.35." },
  CAM10: { id: "CAM10", label: "Chống rung cơ bản (deshake)", group: "camera", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["deshake"], veoLipSyncPolicy: "restricted", resourceClass: "high", notes: "Chống rung 1-pass deshake trong WASM (libvidstab không có trong core 0.12.6)." },
  CAM11: { id: "CAM11", label: "Reframe theo điểm neo (Anchor X/Y)", group: "camera", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["scale", "crop"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Chọn điểm neo thủ công (0–100%) khi crop 16:9→9:16 không cắt mất chủ thể." },
  CUT11: { id: "CUT11", label: "Phân tích lưới Beat (Beat Grid 20ms)", group: "cut", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Phát hiện beatGridSec & downbeatSec theo năng lượng 20ms (0-token)." },
  CUT12: { id: "CUT12", label: "Gợi ý B-roll theo quy tắc & Beat", group: "cut", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Rule engine 0-token khớp productFocus/voiceText với cảnh B-roll và bám mốc beatGridSec." },
  TXT12: { id: "TXT12", label: "Sticker động (Canvas ≤220px)", group: "typography", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Bộ 6 sticker KOC tích hợp (0 rủi ro bản quyền), giới hạn tối đa 3/cảnh trong safe area." },
  TXT15: { id: "TXT15", label: "Chữ chạy ngang (Marquee)", group: "typography", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["overlay"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "1 PNG strip đo chính xác tiếng Việt có dấu + overlay x(t) trong vùng an toàn." },
  QC01: { id: "QC01", label: "QC Phát hiện chuyển cảnh (scdet)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["scdet"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  QC02: { id: "QC02", label: "QC Khung hình đen (blackdetect)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["blackdetect"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  QC03: { id: "QC03", label: "QC Đứng hình (freezedetect)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["freezedetect"], veoLipSyncPolicy: "allowed", resourceClass: "medium", notes: "Tự loại trừ vùng TIME01 cố ý." },
  QC04: { id: "QC04", label: "QC Độ mờ (blurdetect / Laplacian)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["blurdetect"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  QC05: { id: "QC05", label: "QC Viền đen (cropdetect)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["cropdetect"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  QC06: { id: "QC06", label: "QC Frame lặp (mpdecimate)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["mpdecimate"], veoLipSyncPolicy: "allowed", resourceClass: "medium", notes: "Chỉ báo cáo tỷ lệ frame lặp, không tự xóa." },
  QC07: { id: "QC07", label: "QC Âm lượng / Clipping (volumedetect/ebur128)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["volumedetect", "ebur128"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  QC08: { id: "QC08", label: "QC Khoảng lặng bất thường (AUD12)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["silencedetect"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  QC09: { id: "QC09", label: "QC Metadata / Stream / FPS / HDR", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  QC10: { id: "QC10", label: "QC So sánh SSIM", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["ssim"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  QC11: { id: "QC11", label: "QC So sánh PSNR", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["psnr"], veoLipSyncPolicy: "allowed", resourceClass: "high" },
  QC13: { id: "QC13", label: "QC Dải khung hình mẫu (Filmstrip)", group: "qc", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  REN01: { id: "REN01", label: "Xem thử nhanh (Proxy 360p/15fps)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["scale"], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Chạy cục bộ, không upload R2." },
  REN02: { id: "REN02", label: "Cache local IndexedDB (≤250MB, TTL/LRU)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low", notes: "Tái dùng cảnh chưa đổi, không upload R2." },
  REN03: { id: "REN03", label: "Tỷ lệ khung hình (9:16, 4:5, 1:1, 16:9)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["scale", "crop"], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  REN04: { id: "REN04", label: "Tùy chỉnh nén (CRF 18–28 & maxrate)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  REN05: { id: "REN05", label: "Xuất hàng loạt tuần tự (Batch ≤4 biến thể)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  REN08: { id: "REN08", label: "Xuất ảnh bìa Thumbnail (JPG/PNG)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  REN09: { id: "REN09", label: "Xuất GIF ngắn (≤5s, ≤480px, ≤12fps)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: ["palettegen", "paletteuse"], veoLipSyncPolicy: "allowed", resourceClass: "medium" },
  REN10: { id: "REN10", label: "Tách Audio MP3 từ video thành phẩm", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low" },
  REN11: { id: "REN11", label: "Xuất video không tiếng (Mute -an)", group: "render", phase: "P2", defaultEnabled: false, uiEnabled: true, requiredFilters: [], veoLipSyncPolicy: "allowed", resourceClass: "low" },
};

export function validateEffectAllowed(params: {
  effectId: string;
  isVeoLipSync: boolean;
  allowDevHarness?: boolean;
}): { ok: boolean; reason?: string } {
  const def = EFFECT_REGISTRY[params.effectId];
  if (!def) {
    return {
      ok: false,
      reason: `Effect "${params.effectId}" không nằm trong whitelist Effect Registry.`,
    };
  }
  if (def.devHarnessOnly && !params.allowDevHarness) {
    return {
      ok: false,
      reason: `Effect "${def.label}" đang khóa ở chế độ dev harness chờ hoàn tất benchmark B05.`,
    };
  }
  if (params.isVeoLipSync && def.veoLipSyncPolicy === "blocked") {
    return {
      ok: false,
      reason: `Effect "${def.label}" bị khóa ở mức compiler trên cảnh thoại Veo 3 để bảo toàn khẩu hình.`,
    };
  }
  for (const f of def.requiredFilters) {
    if (!ALL_BUILD_FILTERS.has(f)) {
      return {
        ok: false,
        reason: `Filter "${f}" không có trong bản WASM ${FFMPEG_WASM_CAPABILITY_MANIFEST.corePackage}.`,
      };
    }
  }
  return { ok: true };
}

/**
 * Whitelisted mapping from AutoEditTransitionMode (excluding "cut") to FFmpeg `xfade` transition names.
 * Technical Safeguard #2: `warm_flash` maps to `fadewhite` (NEVER nonexistent `fadeorange`) + warm gradient PNG.
 */
export const XFADE_TRANSITION_MAP: Record<
  Exclude<AutoEditTransitionMode, "cut">,
  string
> = {
  dissolve: "dissolve",
  flash_white: "fadewhite",
  warm_flash: "fadewhite",
  slide_left: "smoothleft",
  zoom_in: "zoomin",
  slide_up: "smoothup",
  slide_down: "smoothdown",
  wipe_left: "wipeleft",
  wipe_right: "wiperight",
  wipe_up: "wipeup",
  wipe_down: "wipedown",
  diag_tl: "diagtl",
  diag_tr: "diagtr",
  diag_bl: "diagbl",
  diag_br: "diagbr",
  // P2.3 TR04-07
  circle_open: "circleopen",
  circle_close: "circleclose",
  pixelize: "pixelize",
  hblur: "hblur",
  custom_iris: "custom",
  custom_curtain: "custom",
  custom_diag_soft: "custom",
};

export function resolveXfadeTransitionName(
  mode: AutoEditTransitionMode
): string | null {
  if (mode === "cut") {
    return null;
  }
  return XFADE_TRANSITION_MAP[mode] ?? "dissolve";
}

function getAnchorRatios(
  anchor: CameraAnchorPreset | undefined,
  isVeoLipSync: boolean
): { ax: number; ay: number } {
  // On Veo talking-head scenes, keep vertical anchor in upper-face safe zone so face is never cropped
  if (isVeoLipSync) {
    return anchor === "center" ? { ax: 0.5, ay: 0.42 } : { ax: 0.5, ay: 0.30 };
  }
  switch (anchor) {
    case "face_upper":
      return { ax: 0.5, ay: 0.30 };
    case "product_lower":
      return { ax: 0.5, ay: 0.68 };
    default:
      return { ax: 0.5, ay: 0.5 };
  }
}

const VALID_KEYFRAME_EASINGS = new Set<CameraKeyframeEasing>([
  "linear",
  "ease_in_out",
  "ease_out",
]);

function formatExprNum(n: number): string {
  return String(Number(n.toFixed(4)));
}

/**
 * Sanitizes and validates CAM12 camera keyframe points (Position X/Y, Zoom,
 * Rotation -45°..+45°, Opacity 0..1) against clip duration and Veo lip-sync
 * safety bounds. Sorts ascending by `timeSec`, deduplicates points within 0.05s
 * (keeping the later value), and caps at 8 points.
 */
export function sanitizeCameraKeyframes(params: {
  points: CameraKeyframePoint[];
  clipDurationSec: number;
  isVeoLipSync: boolean;
}): { points: Required<CameraKeyframePoint>[]; warnings: string[] } {
  const safeDur = Math.max(
    0.8,
    Number.isFinite(params.clipDurationSec) ? params.clipDurationSec : 8
  );
  const durBound = Number(safeDur.toFixed(2));
  const maxZoom = params.isVeoLipSync ? 1.25 : 1.6;
  const minY = params.isVeoLipSync ? 0.2 : 0;
  const maxY = params.isVeoLipSync ? 0.55 : 1;
  const minOpacity = params.isVeoLipSync ? 0.5 : 0;

  let timeClamped = false;
  let zoomClamped = false;
  let xClamped = false;
  let yClamped = false;
  let rotClamped = false;
  let veoRotBlocked = false;
  let opClamped = false;
  let veoOpClamped = false;

  const normalized: Required<CameraKeyframePoint>[] = [];
  for (const pt of params.points ?? []) {
    if (
      !pt ||
      !Number.isFinite(pt.timeSec) ||
      !Number.isFinite(pt.zoom) ||
      !Number.isFinite(pt.x) ||
      !Number.isFinite(pt.y)
    ) {
      continue;
    }

    const rawTime = pt.timeSec;
    const rawZoom = pt.zoom;
    const rawX = pt.x;
    const rawY = pt.y;
    const rawRot =
      typeof pt.rotationDeg === "number" && Number.isFinite(pt.rotationDeg)
        ? pt.rotationDeg
        : 0;
    const rawOp =
      typeof pt.opacity === "number" && Number.isFinite(pt.opacity)
        ? pt.opacity
        : 1;

    const clampedTime = Math.max(0, Math.min(durBound, rawTime));
    const clampedZoom = Math.max(1.0, Math.min(maxZoom, rawZoom));
    const clampedX = Math.max(0, Math.min(1, rawX));
    const clampedY = Math.max(minY, Math.min(maxY, rawY));

    let clampedRot: number;
    if (params.isVeoLipSync) {
      if (rawRot !== 0) veoRotBlocked = true;
      clampedRot = 0;
    } else {
      clampedRot = Math.max(-45, Math.min(45, rawRot));
      if (clampedRot !== rawRot) rotClamped = true;
    }

    const clampedOp = Math.max(minOpacity, Math.min(1.0, rawOp));
    if (params.isVeoLipSync && rawOp < 0.5) {
      veoOpClamped = true;
    } else if (clampedOp !== rawOp) {
      opClamped = true;
    }

    if (clampedTime !== rawTime) timeClamped = true;
    if (clampedZoom !== rawZoom) zoomClamped = true;
    if (clampedX !== rawX) xClamped = true;
    if (clampedY !== rawY) yClamped = true;

    const easing: CameraKeyframeEasing =
      pt.easing && VALID_KEYFRAME_EASINGS.has(pt.easing)
        ? pt.easing
        : "ease_in_out";

    normalized.push({
      timeSec: Number(clampedTime.toFixed(2)),
      zoom: Number(clampedZoom.toFixed(3)),
      x: Number(clampedX.toFixed(3)),
      y: Number(clampedY.toFixed(3)),
      rotationDeg: Number(clampedRot.toFixed(1)) || 0,
      opacity: Number(clampedOp.toFixed(2)),
      easing,
    });
  }

  // Stable ascending sort by timeSec so later points remain later when equal
  normalized.sort((a, b) => a.timeSec - b.timeSec);

  // Deduplicate points within 0.05s, keeping the later value
  const deduped: Required<CameraKeyframePoint>[] = [];
  let dedupCount = 0;
  for (const pt of normalized) {
    const prev = deduped[deduped.length - 1];
    if (prev && pt.timeSec - prev.timeSec < 0.05 - 1e-6) {
      deduped[deduped.length - 1] = pt;
      dedupCount++;
    } else {
      deduped.push(pt);
    }
  }

  let truncatedCount = 0;
  if (deduped.length > 8) {
    truncatedCount = deduped.length - 8;
    deduped.length = 8;
  }

  const warnings: string[] = [];
  if (params.isVeoLipSync && (zoomClamped || yClamped)) {
    warnings.push(
      `CAM12 Keyframe trên cảnh thoại Veo đã tự động giới hạn zoom ≤ ${maxZoom}x và trục Y trong [${minY.toFixed(2)}..${maxY.toFixed(2)}] để bảo toàn khuôn mặt.`
    );
  } else if (zoomClamped || xClamped || yClamped || timeClamped) {
    warnings.push(
      "CAM12 Keyframe đã tự động hiệu chỉnh một số mốc vượt giới hạn hợp lệ (thời gian, zoom hoặc vị trí X/Y)."
    );
  }
  if (veoRotBlocked) {
    warnings.push(
      "CAM12 Xoay trên cảnh thoại Veo đã bị khóa về 0° để bảo toàn khẩu hình và góc mặt."
    );
  } else if (rotClamped) {
    warnings.push(
      "CAM12 Xoay đã tự động giới hạn trong khoảng [-45°..+45°]."
    );
  }
  if (veoOpClamped) {
    warnings.push(
      "CAM12 Độ mờ trên cảnh thoại Veo đã tự động giới hạn tối thiểu 0.50 để giữ rõ mặt người nói."
    );
  } else if (opClamped) {
    warnings.push(
      "CAM12 Độ mờ đã tự động giới hạn trong khoảng [0.00..1.00]."
    );
  }
  if (dedupCount > 0) {
    warnings.push(
      `CAM12 Keyframe đã gộp ${dedupCount} mốc quá sát nhau (< 0.05s), giữ lại giá trị sau cùng.`
    );
  }
  if (truncatedCount > 0) {
    warnings.push(
      `CAM12 Keyframe chỉ hỗ trợ tối đa 8 mốc; đã bỏ qua ${truncatedCount} mốc thừa.`
    );
  }

  return { points: deduped, warnings };
}

function buildPiecewiseKeyframeExpr(
  points: Required<CameraKeyframePoint>[],
  getVal: (p: Required<CameraKeyframePoint>) => number
): string {
  const firstVal = getVal(points[0]);
  if (points.every((p) => getVal(p) === firstVal)) {
    return formatExprNum(firstVal);
  }

  const lastIdx = points.length - 1;
  let expr = formatExprNum(getVal(points[lastIdx]));

  for (let k = lastIdx - 1; k >= 0; k--) {
    const p0 = points[k];
    const p1 = points[k + 1];
    const v0 = getVal(p0);
    const v1 = getVal(p1);
    const t0 = formatExprNum(p0.timeSec);
    const t1 = formatExprNum(p1.timeSec);

    let segExpr: string;
    if (v0 === v1) {
      segExpr = formatExprNum(v0);
    } else {
      const dt = formatExprNum(Math.max(0.05, p1.timeSec - p0.timeSec));
      const u = `clip((t-${t0})/${dt},0,1)`;
      let e: string;
      switch (p0.easing) {
        case "linear":
          e = u;
          break;
        case "ease_out":
          e = `(1-pow(1-${u},2))`;
          break;
        case "ease_in_out":
        default:
          e = `pow(${u},2)*(3-2*${u})`;
          break;
      }
      const dv = Number((v1 - v0).toFixed(4));
      const dvSigned = dv >= 0 ? `+${formatExprNum(dv)}` : formatExprNum(dv);
      segExpr = `(${formatExprNum(v0)}${dvSigned}*${e})`;
    }

    expr = `if(lt(t,${t1}),${segExpr},${expr})`;
  }

  const tFirst = formatExprNum(points[0].timeSec);
  return `if(lte(t,${tFirst}),${formatExprNum(firstVal)},${expr})`;
}

/**
 * Whitelisted compiler for CAM12 (Keyframe: Position X/Y · Zoom · Rotation · Opacity).
 * Runs inside the single per-scene normalize pass before overlays:
 * - Position/Zoom: `scale(eval=frame) + crop` with zero black bars.
 * - Rotation: `rotate` (-45°..+45° over black, locked 0° on Veo lip-sync).
 * - Opacity: fast YUV `eq` fade to solid black `#000000` (≥ 0.5 on Veo lip-sync).
 * Returns empty filter when disabled, fewer than 2 valid keyframes, or all channels are no-op.
 */
export function buildCameraKeyframeFilterExpr(params: {
  targetW: number;
  targetH: number;
  clipDurationSec: number;
  isVeoLipSync: boolean;
  keyframes?: CameraKeyframeConfig;
}): {
  filter: string;
  appliedEffectId: "CAM12" | null;
  warning?: string;
} {
  if (!params.keyframes?.enabled) {
    return { filter: "", appliedEffectId: null };
  }

  const { points, warnings } = sanitizeCameraKeyframes({
    points: params.keyframes.points ?? [],
    clipDurationSec: params.clipDurationSec,
    isVeoLipSync: params.isVeoLipSync,
  });

  if (points.length < 2) {
    return { filter: "", appliedEffectId: null };
  }

  const w = Math.max(2, Math.round(params.targetW));
  const h = Math.max(2, Math.round(params.targetH));

  const usePosZoom = params.keyframes.enablePositionZoom !== false;
  const useRotation =
    params.keyframes.enableRotation ??
    points.some((p) => Math.abs(p.rotationDeg) > 0.01);
  const useOpacity =
    params.keyframes.enableOpacity ?? points.some((p) => p.opacity < 0.999);

  const parts: string[] = [];

  // (a) Position X/Y + Zoom (skip identity when zoom === 1.0 across all points to save CPU)
  if (usePosZoom && points.some((p) => p.zoom > 1.001)) {
    const zExpr = buildPiecewiseKeyframeExpr(points, (p) => p.zoom);
    const axExpr = buildPiecewiseKeyframeExpr(points, (p) => p.x);
    const ayExpr = buildPiecewiseKeyframeExpr(points, (p) => p.y);

    // FFmpeg 5.1.4 vf_crop initializes `iw`/`ih` once in config_input and does not
    // refresh them when upstream `scale:eval=frame` changes frame dimensions, so
    // compute exact per-frame scaled dimensions directly from `zExpr`.
    const swExpr = `trunc(${w}*${zExpr}/2)*2`;
    const shExpr = `trunc(${h}*${zExpr}/2)*2`;
    parts.push(
      `scale=w='${swExpr}':h='${shExpr}':eval=frame,crop=${w}:${h}:x='clip((${swExpr}-${w})*${axExpr},0,${swExpr}-${w})':y='clip((${shExpr}-${h})*${ayExpr},0,${shExpr}-${h})'`
    );
  }

  // (b) Keyframe Rotation (-45°..+45°, blocked on Veo lip-sync)
  if (
    useRotation &&
    !params.isVeoLipSync &&
    points.some((p) => Math.abs(p.rotationDeg) > 0.01)
  ) {
    const rotExpr = buildPiecewiseKeyframeExpr(points, (p) => p.rotationDeg);
    parts.push(`rotate=a='(${rotExpr})*PI/180':ow=${w}:oh=${h}:c=black:bilinear=1`);
  }

  // (c) Keyframe Opacity (6x faster YUV `eq` fade to solid black #000000)
  if (useOpacity && points.some((p) => p.opacity < 0.999)) {
    const opExpr = buildPiecewiseKeyframeExpr(points, (p) => p.opacity);
    parts.push(
      `eq=contrast='${opExpr}':brightness='-(1-${opExpr})/2':saturation='${opExpr}':eval=frame`
    );
  }

  const warning = warnings.length > 0 ? warnings.join(" ") : undefined;
  if (parts.length === 0) {
    return { filter: "", appliedEffectId: null, warning };
  }

  return {
    filter: parts.join(","),
    appliedEffectId: "CAM12",
    warning,
  };
}

/**
 * Whitelisted compiler for CAM12 (Keyframes — highest priority), CAM01 (Punch-in),
 * CAM02 (Smooth Zoom In/Out), CAM03 (Pan horizontal/vertical), and CAM04 (Simulated 2D Tilt).
 * Runs inside the single per-scene normalize pass via `scale + crop`
 * to preserve exact PTS/FPS with zero extra encode passes.
 * Returns empty string when disabled (0 overhead).
 */
export function buildCameraZoomFilterExpr(params: {
  targetW: number;
  targetH: number;
  clipDurationSec: number;
  isVeoLipSync: boolean;
  keyframes?: CameraKeyframeConfig;
  punchIn?: CameraPunchInConfig;
  smoothZoom?: CameraSmoothZoomConfig;
  pan?: CameraPanConfig;
  tilt?: CameraTiltConfig;
}): {
  filter: string;
  appliedEffectId: "CAM01" | "CAM02" | "CAM03" | "CAM04" | "CAM12" | null;
  warning?: string;
} {
  const safeDur = Math.max(0.8, Number.isFinite(params.clipDurationSec) ? params.clipDurationSec : 8);
  const w = Math.max(2, Math.round(params.targetW));
  const h = Math.max(2, Math.round(params.targetH));

  // Priority / Mutual Exclusion: CAM12 Keyframes supersedes CAM01-CAM04 so motion is never stacked twice
  if (params.keyframes?.enabled) {
    const kfRes = buildCameraKeyframeFilterExpr({
      targetW: w,
      targetH: h,
      clipDurationSec: safeDur,
      isVeoLipSync: params.isVeoLipSync,
      keyframes: params.keyframes,
    });
    if (kfRes.filter) {
      return kfRes;
    }
  }

  if (params.punchIn?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.2 : 1.35;
    const rawScale = Number.isFinite(params.punchIn.scale) ? params.punchIn.scale : 1.15;
    const scale = Number(Math.max(1.04, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const startSec = Number(
      Math.max(0, Math.min(safeDur - 0.25, Number.isFinite(params.punchIn.startSec) ? params.punchIn.startSec : 1.2)).toFixed(2)
    );
    const durSec = Number(
      Math.max(0.15, Math.min(1.5, Number.isFinite(params.punchIn.durationSec) ? params.punchIn.durationSec : 0.4)).toFixed(2)
    );
    const delta = Number((scale - 1).toFixed(4));
    const { ax, ay } = getAnchorRatios(params.punchIn.anchor, params.isVeoLipSync);

    // Smoothstep ease-in-out: u = clip((t-start)/dur, 0, 1); z(t) = 1 + delta * u^2 * (3 - 2*u)
    const u = `clip((t-${startSec})/${durSec},0,1)`;
    const zExpr = `(1+${delta}*pow(${u},2)*(3-2*${u}))`;
    const filter = `scale=w='trunc(${w}*${zExpr}/2)*2':h='trunc(${h}*${zExpr}/2)*2':eval=frame,crop=${w}:${h}:x='(iw-${w})*${ax}':y='(ih-${h})*${ay}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM01 Punch-in trên cảnh thoại Veo đã giới hạn về ${maxScaleAllowed}x để bảo toàn khung khuôn mặt.`
        : undefined;
    return { filter, appliedEffectId: "CAM01", warning };
  }

  if (params.smoothZoom?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.2 : 1.3;
    const rawScale = Number.isFinite(params.smoothZoom.scale) ? params.smoothZoom.scale : 1.12;
    const scale = Number(Math.max(1.04, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const delta = Number((scale - 1).toFixed(4));
    const dir = params.smoothZoom.direction === "out" ? "out" : "in";
    const { ax, ay } = getAnchorRatios(params.smoothZoom.anchor, params.isVeoLipSync);
    const durFixed = Number(safeDur.toFixed(2));

    const zExpr =
      dir === "out"
        ? `(${scale}-${delta}*clip(t/${durFixed},0,1))`
        : `(1+${delta}*clip(t/${durFixed},0,1))`;
    const filter = `scale=w='trunc(${w}*${zExpr}/2)*2':h='trunc(${h}*${zExpr}/2)*2':eval=frame,crop=${w}:${h}:x='(iw-${w})*${ax}':y='(ih-${h})*${ay}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM02 Smooth Zoom trên cảnh thoại Veo đã giới hạn về ${maxScaleAllowed}x để bảo toàn khung khuôn mặt.`
        : undefined;
    return { filter, appliedEffectId: "CAM02", warning };
  }

  if (params.pan?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.15 : 1.25;
    const rawScale = Number.isFinite(params.pan.oversampleScale)
      ? params.pan.oversampleScale
      : 1.14;
    const scale = Number(Math.max(1.06, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const osW = Math.max(w + 2, Math.floor((w * scale) / 2) * 2);
    const osH = Math.max(h + 2, Math.floor((h * scale) / 2) * 2);
    const durFixed = Number(safeDur.toFixed(2));
    const p = `clip(t/${durFixed},0,1)`;
    const faceSafeY = params.isVeoLipSync ? 0.35 : 0.5;
    const maxY = params.isVeoLipSync ? 0.55 : 1;

    let xExpr: string;
    let yExpr: string;
    switch (params.pan.direction) {
      case "right_to_left":
        xExpr = `clip((iw-${w})*(1-${p}),0,iw-${w})`;
        yExpr = `(ih-${h})*${faceSafeY}`;
        break;
      case "top_to_bottom":
        xExpr = `(iw-${w})*0.5`;
        yExpr = `clip((ih-${h})*(${p}*${maxY}),0,ih-${h})`;
        break;
      case "bottom_to_top":
        xExpr = `(iw-${w})*0.5`;
        yExpr = `clip((ih-${h})*((1-${p})*${maxY}),0,ih-${h})`;
        break;
      case "left_to_right":
      default:
        xExpr = `clip((iw-${w})*${p},0,iw-${w})`;
        yExpr = `(ih-${h})*${faceSafeY}`;
        break;
    }

    const filter = `scale=${osW}:${osH},crop=${w}:${h}:x='${xExpr}':y='${yExpr}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM03 Pan trên cảnh thoại Veo đã giới hạn oversample về ${maxScaleAllowed}x để bảo toàn khung khuôn mặt.`
        : undefined;
    return { filter, appliedEffectId: "CAM03", warning };
  }

  if (params.tilt?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.15 : 1.28;
    const rawScale = Number.isFinite(params.tilt.oversampleScale)
      ? params.tilt.oversampleScale
      : 1.16;
    const scale = Number(Math.max(1.08, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const osW = Math.max(w + 2, Math.floor((w * scale) / 2) * 2);
    const osH = Math.max(h + 2, Math.floor((h * scale) / 2) * 2);
    const durFixed = Number(safeDur.toFixed(2));
    const p = `clip(t/${durFixed},0,1)`;
    const ease = `(pow(${p},2)*(3-2*${p}))`;
    const maxY = params.isVeoLipSync ? 0.55 : 1;
    const dir = params.tilt.direction === "bottom_to_top" ? "bottom_to_top" : "top_to_bottom";

    const xExpr = `(iw-${w})*0.5`;
    const yExpr =
      dir === "bottom_to_top"
        ? `clip((ih-${h})*((1-${ease})*${maxY}),0,ih-${h})`
        : `clip((ih-${h})*(${ease}*${maxY}),0,ih-${h})`;

    const filter = `scale=${osW}:${osH},crop=${w}:${h}:x='${xExpr}':y='${yExpr}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM04 Tilt 2D trên cảnh thoại Veo đã giới hạn oversample về ${maxScaleAllowed}x và khóa vùng mặt an toàn.`
        : undefined;
    return { filter, appliedEffectId: "CAM04", warning };
  }

  return { filter: "", appliedEffectId: null };
}

/**
 * Whitelisted compiler for CAM05 (Ken Burns on static portrait or landscape images).
 * Cover-scales to target 9:16 (or oversampled) canvas with zero black borders,
 * then applies bounded zoom or pan/tilt strictly inside image edges.
 */
export function buildKenBurnsFilterExpr(params: {
  targetW: number;
  targetH: number;
  config: CameraKenBurnsConfig;
}): { filter: string; durationSec: number; appliedEffectId: "CAM05" } {
  const w = Math.max(2, Math.round(params.targetW));
  const h = Math.max(2, Math.round(params.targetH));
  const rawDur = Number.isFinite(params.config.durationSec)
    ? params.config.durationSec
    : 4.0;
  const durationSec = Number(Math.max(1.5, Math.min(12.0, rawDur)).toFixed(2));
  const rawScale = Number.isFinite(params.config.scale)
    ? params.config.scale
    : 1.12;
  const scale = Number(Math.max(1.05, Math.min(1.25, rawScale)).toFixed(3));
  const delta = Number((scale - 1).toFixed(4));
  const durFixed = durationSec.toFixed(2);
  const preset = params.config.preset ?? "zoom_in_center";

  if (preset === "zoom_in_center" || preset === "zoom_out_center") {
    const zExpr =
      preset === "zoom_out_center"
        ? `(${scale}-${delta}*clip(t/${durFixed},0,1))`
        : `(1+${delta}*clip(t/${durFixed},0,1))`;
    const filter = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},scale=w='trunc(${w}*${zExpr}/2)*2':h='trunc(${h}*${zExpr}/2)*2':eval=frame,crop=${w}:${h}:x='(iw-${w})*0.5':y='(ih-${h})*0.38'`;
    return { filter, durationSec, appliedEffectId: "CAM05" };
  }

  const osW = Math.max(w + 2, Math.floor((w * scale) / 2) * 2);
  const osH = Math.max(h + 2, Math.floor((h * scale) / 2) * 2);
  const p = `clip(t/${durFixed},0,1)`;

  let xExpr: string;
  let yExpr: string;
  switch (preset) {
    case "pan_right_to_left":
      xExpr = `clip((iw-${w})*(1-${p}),0,iw-${w})`;
      yExpr = `clip((ih-${h})*0.42,0,ih-${h})`;
      break;
    case "tilt_top_to_bottom": {
      const ease = `(pow(${p},2)*(3-2*${p}))`;
      xExpr = `(iw-${w})*0.5`;
      yExpr = `clip((ih-${h})*${ease},0,ih-${h})`;
      break;
    }
    case "pan_left_to_right":
    default:
      xExpr = `clip((iw-${w})*${p},0,iw-${w})`;
      yExpr = `clip((ih-${h})*0.42,0,ih-${h})`;
      break;
  }

  const filter = `scale=${osW}:${osH}:force_original_aspect_ratio=increase,crop=${osW}:${osH},crop=${w}:${h}:x='${xExpr}':y='${yExpr}'`;
  return { filter, durationSec, appliedEffectId: "CAM05" };
}

/**
 * Whitelisted compiler for CAM07 (Rotate 90/180/270), CAM08 (Horizontal Flip),
 * and CAM09 (Vertical Flip).
 * Strict deterministic order:
 *   1. Rotate clockwise (`transpose=1`, `transpose=1,transpose=1`, `transpose=2`)
 *   2. Horizontal Flip (`hflip`)
 *   3. Vertical Flip (`vflip`)
 * Applied BEFORE 9:16 scale/crop and Ken Burns so sideways clips become upright first.
 * Returns `{ filter: "", appliedEffectIds: [] }` when all off (0 overhead).
 */
export function buildCameraTransformFilterExpr(
  transform?: CameraTransformConfig
): {
  filter: string;
  appliedEffectIds: Array<"CAM07" | "CAM08" | "CAM09">;
} {
  if (!transform) {
    return { filter: "", appliedEffectIds: [] };
  }

  const parts: string[] = [];
  const appliedEffectIds: Array<"CAM07" | "CAM08" | "CAM09"> = [];

  // Step 1: Rotate clockwise (fast transpose)
  switch (transform.rotateDeg) {
    case 90:
      parts.push("transpose=1");
      appliedEffectIds.push("CAM07");
      break;
    case 180:
      parts.push("transpose=1,transpose=1");
      appliedEffectIds.push("CAM07");
      break;
    case 270:
      parts.push("transpose=2");
      appliedEffectIds.push("CAM07");
      break;
    default:
      break;
  }

  // Step 2: Horizontal Flip
  if (transform.flipHorizontal) {
    parts.push("hflip");
    appliedEffectIds.push("CAM08");
  }

  // Step 3: Vertical Flip
  if (transform.flipVertical) {
    parts.push("vflip");
    appliedEffectIds.push("CAM09");
  }

  return {
    filter: parts.join(","),
    appliedEffectIds,
  };
}

export interface FreezeFramePlan {
  active: boolean;
  mode: "none" | "end" | "mid";
  atSec: number;
  holdSec: number;
  outDurSec: number;
  warning?: string;
}

/**
 * Resolves and validates a TIME01 Freeze Frame plan for a scene.
 * - Clamps `holdSec` to `[0.3, 3.0]` and `atSec` to `[0, baseOutDurSec]`.
 * - On Veo Lip-Sync scenes, ONLY allows end-of-clip freeze (`atSec >= baseOutDurSec - 0.15`)
 *   or freeze strictly inside a verified silence interval (`[start + 0.05, end - 0.05]`).
 * - For mid-scene freeze, clamps `atSec >= 0.08` so `trim=0:atSec` always has >= 2 frames at 24fps.
 */
export function resolveFreezeFramePlan(params: {
  freezeFrame?: TimeFreezeFrameConfig;
  baseOutDurSec: number;
  isVeoLipSync: boolean;
  verifiedSilenceIntervals?: SilenceInterval[];
}): FreezeFramePlan {
  const safeBaseDur = Math.max(
    0.4,
    Number.isFinite(params.baseOutDurSec) ? params.baseOutDurSec : 8
  );
  const ff = params.freezeFrame;
  if (!ff?.enabled || !Number.isFinite(ff.holdSec) || ff.holdSec <= 0) {
    return {
      active: false,
      mode: "none",
      atSec: 0,
      holdSec: 0,
      outDurSec: params.baseOutDurSec,
    };
  }

  const holdSec = Number(Math.max(0.3, Math.min(3.0, ff.holdSec)).toFixed(2));
  const rawAt = Number.isFinite(ff.atSec) ? ff.atSec : safeBaseDur;
  let atSec = Number(Math.max(0, Math.min(safeBaseDur, rawAt)).toFixed(2));
  const isAtEnd = atSec >= safeBaseDur - 0.15;

  if (params.isVeoLipSync) {
    const inVerifiedSilence = (params.verifiedSilenceIntervals ?? []).some(
      (iv) => atSec >= iv.startSec + 0.05 && atSec <= iv.endSec - 0.05
    );
    if (!isAtEnd && !inVerifiedSilence) {
      return {
        active: false,
        mode: "none",
        atSec: 0,
        holdSec: 0,
        outDurSec: params.baseOutDurSec,
        warning: `TIME01 Freeze Frame tại ${atSec.toFixed(2)}s bị từ chối trên cảnh thoại Veo 3 vì nằm giữa câu thoại (chỉ cho phép ở cuối cảnh hoặc trong khoảng im lặng đã xác minh).`,
      };
    }
  }

  if (isAtEnd) {
    return {
      active: true,
      mode: "end",
      atSec: Number(safeBaseDur.toFixed(2)),
      holdSec,
      outDurSec: Number((safeBaseDur + holdSec).toFixed(3)),
    };
  }

  atSec = Number(Math.min(safeBaseDur, Math.max(0.08, atSec)).toFixed(2));
  return {
    active: true,
    mode: "mid",
    atSec,
    holdSec,
    outDurSec: Number((safeBaseDur + holdSec).toFixed(3)),
  };
}

/**
 * Builds the FFmpeg video filtergraph snippet for TIME01 Freeze Frame.
 * Returns empty string when inactive.
 */
export function buildFreezeFrameVideoGraph(params: {
  inputLabel: string;
  outputLabel: string;
  plan: FreezeFramePlan;
  sceneIndex: number;
}): string {
  const { inputLabel, outputLabel, plan, sceneIndex: i } = params;
  if (!plan.active || plan.mode === "none") {
    return "";
  }
  if (plan.mode === "end") {
    return `${inputLabel}tpad=stop_mode=clone:stop_duration=${plan.holdSec}${outputLabel}`;
  }
  return `${inputLabel}split=2[frz_pre_${i}][frz_post_${i}];[frz_pre_${i}]trim=0:${plan.atSec},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${plan.holdSec}[frz_a_${i}];[frz_post_${i}]trim=start=${plan.atSec},setpts=PTS-STARTPTS[frz_b_${i}];[frz_a_${i}][frz_b_${i}]concat=n=2:v=1:a=0${outputLabel}`;
}

/**
 * Builds the FFmpeg audio filtergraph snippet synchronized with TIME01 Freeze Frame.
 * Uses bounded `apad=pad_dur=` for end-freeze and `anullsrc` silence insertion for mid-freeze.
 */
export function buildFreezeFrameAudioGraph(params: {
  inputStream: string;
  outputLabel: string;
  tempoFilter: string;
  plan: FreezeFramePlan;
  sceneIndex: number;
}): string {
  const { inputStream, outputLabel, tempoFilter, plan, sceneIndex: i } = params;
  const baseAudio = `${inputStream}${tempoFilter}aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo`;
  if (!plan.active || plan.mode === "none") {
    return `${baseAudio}${outputLabel}`;
  }
  if (plan.mode === "end") {
    return `${baseAudio},apad=pad_dur=${plan.holdSec}${outputLabel}`;
  }
  return `${baseAudio},asplit=2[afrz_pre_${i}][afrz_post_${i}];[afrz_pre_${i}]atrim=0:${plan.atSec},asetpts=PTS-STARTPTS[afrz_1_${i}];anullsrc=r=44100:cl=stereo,atrim=0:${plan.holdSec},asetpts=PTS-STARTPTS[afrz_sil_${i}];[afrz_post_${i}]atrim=start=${plan.atSec},asetpts=PTS-STARTPTS[afrz_2_${i}];[afrz_1_${i}][afrz_sil_${i}][afrz_2_${i}]concat=n=3:v=0:a=1${outputLabel}`;
}

export interface ResolvedSpeedSegment {
  srcStartSec: number;
  srcEndSec: number;
  speed: number;
  outDurSec: number;
}

export interface ResolvedSpeedPlan {
  mode:
    | "normal"
    | "time_lapse"
    | "speed_curve"
    | "ramp_editorial"
    | "reverse"
    | "boomerang";
  appliedEffectId: "TIME02" | "TIME03" | "TIME05" | "TIME06" | null;
  effectiveSpeed: number;
  segments: ResolvedSpeedSegment[];
  baseOutDurSec: number;
  muteNativeAudio: boolean;
  warning?: string;
}

const ALLOWED_TIME_LAPSE_FACTORS: readonly TimeLapseFactor[] = [2, 3, 4, 6, 8];

function snapTimeLapseFactor(rawFactor: number | undefined): TimeLapseFactor {
  if (!Number.isFinite(rawFactor)) {
    return 4;
  }
  const f = rawFactor as number;
  let best: TimeLapseFactor = 4;
  let bestDist = Infinity;
  for (const candidate of ALLOWED_TIME_LAPSE_FACTORS) {
    const dist = Math.abs(candidate - f);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function sanitizeSpeedCurveSegments(
  rawSegments: SpeedCurveSegment[] | undefined
): Array<{ endRatio: number; speed: number }> {
  const valid: Array<{ endRatio: number; speed: number }> = [];
  for (const seg of rawSegments ?? []) {
    if (!seg || !Number.isFinite(seg.endRatio) || !Number.isFinite(seg.speed)) {
      continue;
    }
    valid.push({
      endRatio: Math.max(0.05, Math.min(1.0, seg.endRatio)),
      speed: Number(Math.max(0.5, Math.min(4.0, seg.speed)).toFixed(2)),
    });
  }

  let working: Array<{ endRatio: number; speed: number }>;
  if (valid.length === 0) {
    working = [
      { endRatio: 0.5, speed: 1.0 },
      { endRatio: 1.0, speed: 1.0 },
    ];
  } else if (valid.length === 1) {
    const firstEnd =
      valid[0].endRatio < 0.95 ? Math.max(0.05, valid[0].endRatio) : 0.5;
    working = [
      { endRatio: firstEnd, speed: valid[0].speed },
      { endRatio: 1.0, speed: valid[0].speed },
    ];
  } else {
    valid.sort((a, b) => a.endRatio - b.endRatio);
    working = valid.slice(0, 5);
  }

  const n = working.length;
  const result: Array<{ endRatio: number; speed: number }> = [];
  let prevEnd = 0;

  for (let k = 0; k < n; k++) {
    const speed = working[k].speed;
    if (k === n - 1) {
      result.push({ endRatio: 1.0, speed });
    } else {
      const minAllowed = k === 0 ? 0.05 : prevEnd + 0.05;
      const maxAllowed = 1.0 - (n - 1 - k) * 0.05;
      const clampedEnd = Number(
        Math.max(minAllowed, Math.min(maxAllowed, working[k].endRatio)).toFixed(4)
      );
      result.push({ endRatio: clampedEnd, speed });
      prevEnd = clampedEnd;
    }
  }

  return result;
}

/**
 * Resolves the active speed/time plan for a scene:
 * TIME03 Boomerang > TIME02 Reverse > TIME06 Speed Curve > TIME05 Time-lapse > legacy ramp_editorial / normal.
 * Compiler-level Veo Lip-Sync lock ALWAYS forces 1.0x normal speed and blocks TIME02/TIME03/TIME05/TIME06.
 */
export function resolveSceneSpeedPlan(params: {
  effectiveRawDurSec: number;
  legacySpeed: number;
  legacySpeedProfile: AutoEditSpeedProfile;
  isVeoLipSync: boolean;
  keepNativeAudio: boolean;
  reverse?: TimeReverseConfig;
  boomerang?: TimeBoomerangConfig;
  timeLapse?: TimeLapseConfig;
  speedCurve?: TimeSpeedCurveConfig;
  targetFps?: number;
}): ResolvedSpeedPlan {
  const safeRawDur = Math.max(
    0.5,
    Number.isFinite(params.effectiveRawDurSec) ? params.effectiveRawDurSec : 8
  );

  // Veo Lip-Sync Lock: ALWAYS 1.0x normal
  if (params.isVeoLipSync) {
    let warning: string | undefined;
    if (
      params.boomerang?.enabled ||
      params.reverse?.enabled ||
      params.timeLapse?.enabled ||
      params.speedCurve?.enabled
    ) {
      warning =
        "Cảnh thoại Veo 3: compiler khóa tốc độ 1.0x (chặn Reverse / Boomerang / Time-lapse / Custom Speed Curve để bảo toàn khẩu hình).";
    } else if (
      (Number.isFinite(params.legacySpeed) && params.legacySpeed !== 1) ||
      (params.legacySpeedProfile && params.legacySpeedProfile !== "normal")
    ) {
      warning = "Cảnh thoại Veo 3: compiler khóa tốc độ 1.0x (normal).";
    }
    return {
      mode: "normal",
      appliedEffectId: null,
      effectiveSpeed: 1,
      segments: [],
      baseOutDurSec: Number(Math.max(0.4, safeRawDur).toFixed(3)),
      muteNativeAudio: false,
      warning,
    };
  }

  // Priority 1: TIME03 (Boomerang: forward + reverse without duplicate turnaround frame)
  if (params.boomerang?.enabled) {
    const fps =
      params.targetFps && Number.isFinite(params.targetFps) && params.targetFps > 0
        ? params.targetFps
        : 24;
    const baseOutDurSec = Number(
      Math.max(0.4, safeRawDur * 2 - 1 / fps).toFixed(3)
    );
    return {
      mode: "boomerang",
      appliedEffectId: "TIME03",
      effectiveSpeed: 1,
      segments: [],
      baseOutDurSec,
      muteNativeAudio: params.boomerang.muteAudio !== false,
    };
  }

  // Priority 2: TIME02 (Reverse)
  if (params.reverse?.enabled) {
    const baseOutDurSec = Number(Math.max(0.4, safeRawDur).toFixed(3));
    return {
      mode: "reverse",
      appliedEffectId: "TIME02",
      effectiveSpeed: 1,
      segments: [],
      baseOutDurSec,
      muteNativeAudio: params.reverse.muteAudio !== false,
    };
  }

  // Priority 3: TIME06 (Custom Speed Curve 2–5 segments)
  if (params.speedCurve?.enabled) {
    const sanitized = sanitizeSpeedCurveSegments(params.speedCurve.segments);
    const segments: ResolvedSpeedSegment[] = [];
    let prevSrcSec = 0;
    let sumOutDur = 0;

    for (let k = 0; k < sanitized.length; k++) {
      const seg = sanitized[k];
      const srcStartSec = prevSrcSec;
      const srcEndSec =
        k === sanitized.length - 1
          ? Number(safeRawDur.toFixed(3))
          : Number((safeRawDur * seg.endRatio).toFixed(3));
      const segDur = Math.max(0.02, srcEndSec - srcStartSec);
      const outDurSec = Number((segDur / seg.speed).toFixed(3));
      segments.push({
        srcStartSec,
        srcEndSec,
        speed: seg.speed,
        outDurSec,
      });
      prevSrcSec = srcEndSec;
      sumOutDur += outDurSec;
    }

    const baseOutDurSec = Number(Math.max(0.4, sumOutDur).toFixed(3));
    const avgSpeed = Number((safeRawDur / baseOutDurSec).toFixed(2));
    return {
      mode: "speed_curve",
      appliedEffectId: "TIME06",
      effectiveSpeed: avgSpeed,
      segments,
      baseOutDurSec,
      muteNativeAudio: params.speedCurve.muteAudio !== false,
    };
  }

  // Priority 2: TIME05 (Time-lapse 2x–8x)
  if (params.timeLapse?.enabled) {
    const factor = snapTimeLapseFactor(params.timeLapse.factor);
    const baseOutDurSec = Number(Math.max(0.4, safeRawDur / factor).toFixed(3));
    return {
      mode: "time_lapse",
      appliedEffectId: "TIME05",
      effectiveSpeed: factor,
      segments: [],
      baseOutDurSec,
      muteNativeAudio: params.timeLapse.muteAudio !== false,
    };
  }

  // Priority 3: Legacy ramp_editorial (preserved 1-to-1 when TIME05 & TIME06 are OFF)
  if (
    params.legacySpeedProfile === "ramp_editorial" &&
    !params.keepNativeAudio &&
    safeRawDur >= 3
  ) {
    const t1 = Number((safeRawDur * 0.22).toFixed(2));
    const t2 = Number((safeRawDur * 0.78).toFixed(2));
    const d1 = Number((t1 / 1.35).toFixed(3));
    const d2 = Number(((t2 - t1) / 0.85).toFixed(3));
    const d3 = Number((Math.max(0.4, safeRawDur - t2) / 1.3).toFixed(3));
    const baseOutDurSec = Number(Math.max(0.4, d1 + d2 + d3).toFixed(3));
    return {
      mode: "ramp_editorial",
      appliedEffectId: null,
      effectiveSpeed: 1,
      segments: [
        { srcStartSec: 0, srcEndSec: t1, speed: 1.35, outDurSec: d1 },
        { srcStartSec: t1, srcEndSec: t2, speed: 0.85, outDurSec: d2 },
        { srcStartSec: t2, srcEndSec: Number(safeRawDur.toFixed(3)), speed: 1.3, outDurSec: d3 },
      ],
      baseOutDurSec,
      muteNativeAudio: false,
    };
  }

  // Fallback: Legacy uniform speed
  const effectiveSpeed =
    Number.isFinite(params.legacySpeed) && params.legacySpeed > 0
      ? Number(params.legacySpeed)
      : 1;
  const baseOutDurSec = Number(Math.max(0.4, safeRawDur / effectiveSpeed).toFixed(3));
  return {
    mode: "normal",
    appliedEffectId: null,
    effectiveSpeed,
    segments: [],
    baseOutDurSec,
    muteNativeAudio: false,
  };
}

/**
 * Builds the FFmpeg video filtergraph for segmented speed curves (TIME06 & legacy ramp_editorial).
 * Final segment omits `end=` on `trim` so rounding never drops the last frame.
 */
export function buildSpeedCurveVideoGraph(params: {
  inputLabel: string;
  outputLabel: string;
  segments: ResolvedSpeedSegment[];
  sceneIndex: number;
}): string {
  const { inputLabel, outputLabel, segments, sceneIndex: i } = params;
  const n = segments.length;
  if (n === 0) {
    return `${inputLabel}setpts=PTS-STARTPTS${outputLabel}`;
  }
  if (n === 1) {
    const spd = Number(Math.max(0.5, Math.min(4.0, segments[0].speed)).toFixed(2));
    return `${inputLabel}setpts=(PTS-STARTPTS)/${spd}${outputLabel}`;
  }

  const splitLabels = segments.map((_, k) => `[sp_${i}_${k}]`).join("");
  const segFilters: string[] = [];
  const outLabels: string[] = [];

  for (let k = 0; k < n; k++) {
    const seg = segments[k];
    const s = Number(Math.max(0, seg.srcStartSec).toFixed(3));
    const e = Number(Math.max(s + 0.02, seg.srcEndSec).toFixed(3));
    const spd = Number(Math.max(0.5, Math.min(4.0, seg.speed)).toFixed(2));
    const trimExpr = k === n - 1 ? `trim=start=${s}` : `trim=start=${s}:end=${e}`;
    segFilters.push(
      `[sp_${i}_${k}]${trimExpr},setpts=(PTS-STARTPTS)/${spd}[sv_${i}_${k}]`
    );
    outLabels.push(`[sv_${i}_${k}]`);
  }

  return `${inputLabel}settb=1/10000,split=${n}${splitLabels};${segFilters.join(";")};${outLabels.join("")}concat=n=${n}:v=1:a=0${outputLabel}`;
}

/**
 * Builds the FFmpeg video filtergraph for TIME02 (Reverse) and TIME03 (Boomerang).
 * Normalizes FPS before buffering so frame count and RAM stay strictly bounded.
 * Boomerang drops the duplicate turnaround frame via `trim=start_frame=1`.
 */
export function buildReverseBoomerangVideoGraph(params: {
  inputLabel: string;
  outputLabel: string;
  mode: "reverse" | "boomerang";
  targetFps: number;
  sceneIndex: number;
}): string {
  const { inputLabel, outputLabel, mode, sceneIndex: i } = params;
  const targetFps =
    Number.isFinite(params.targetFps) && params.targetFps > 0
      ? Math.round(params.targetFps)
      : 24;
  if (mode === "reverse") {
    return `${inputLabel}fps=${targetFps},setpts=PTS-STARTPTS,reverse,setpts=PTS-STARTPTS${outputLabel}`;
  }
  return `${inputLabel}fps=${targetFps},setpts=PTS-STARTPTS,split=2[bm_f_${i}][bm_r_${i}];[bm_r_${i}]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[bm_rev_${i}];[bm_f_${i}][bm_rev_${i}]concat=n=2:v=1:a=0${outputLabel}`;
}

/**
 * TXT09 Whitelisted Compiler: Builds alpha fade-in / fade-out filter chain for static PNG text overlays.
 * Bounds fade durations dynamically against actual overlay `durationSec` so fade-in and fade-out
 * never collide or exceed the clip display window.
 */
export function buildTextOverlayFadeFilter(params: {
  durationSec: number;
  enableFadeIn: boolean;
  enableFadeOut: boolean;
  fadeInDurSec?: number;
  fadeOutDurSec?: number;
}): {
  needsLoopInput: boolean;
  filter: string;
  fadeInDur: number;
  fadeOutStart: number | null;
  fadeOutDur: number;
} {
  const dur = Number.isFinite(params.durationSec)
    ? Math.max(0, params.durationSec)
    : 0;
  if ((!params.enableFadeIn && !params.enableFadeOut) || dur < 0.35) {
    return {
      needsLoopInput: false,
      filter: "",
      fadeInDur: 0,
      fadeOutStart: null,
      fadeOutDur: 0,
    };
  }

  let reqIn = params.enableFadeIn
    ? Math.max(
        0.1,
        Math.min(
          1.0,
          Number.isFinite(params.fadeInDurSec) ? params.fadeInDurSec! : 0.25
        )
      )
    : 0;
  let reqOut = params.enableFadeOut
    ? Math.max(
        0.15,
        Math.min(
          1.0,
          Number.isFinite(params.fadeOutDurSec) ? params.fadeOutDurSec! : 0.25
        )
      )
    : 0;

  if (params.enableFadeIn && params.enableFadeOut) {
    const maxCombined = dur * 0.7;
    const sum = reqIn + reqOut;
    if (sum > maxCombined && sum > 0) {
      const scale = maxCombined / sum;
      reqIn *= scale;
      reqOut *= scale;
    }
  } else if (params.enableFadeIn) {
    reqIn = Math.min(reqIn, dur * 0.5);
  } else if (params.enableFadeOut) {
    reqOut = Math.min(reqOut, dur * 0.5);
  }

  const fadeInDur = params.enableFadeIn ? Number(reqIn.toFixed(3)) : 0;
  const fadeOutDur = params.enableFadeOut ? Number(reqOut.toFixed(3)) : 0;
  const fadeOutStart = params.enableFadeOut
    ? Number(Math.max(0, dur - fadeOutDur).toFixed(3))
    : null;

  const parts: string[] = ["format=rgba"];
  if (params.enableFadeIn && fadeInDur > 0) {
    parts.push(`fade=t=in:st=0:d=${fadeInDur}:alpha=1`);
  }
  if (params.enableFadeOut && fadeOutDur > 0 && fadeOutStart !== null) {
    parts.push(`fade=t=out:st=${fadeOutStart}:d=${fadeOutDur}:alpha=1`);
  }

  return {
    needsLoopInput: true,
    filter: parts.join(","),
    fadeInDur,
    fadeOutStart,
    fadeOutDur,
  };
}

