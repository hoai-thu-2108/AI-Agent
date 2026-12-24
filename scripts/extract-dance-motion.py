import os
import sys
import json
import math
import hashlib
import zipfile
import subprocess
import tempfile
import cv2
import numpy as np
import imageio_ffmpeg
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
from docx import Document
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

EXTRACTOR_VERSION = "2b.1-mediapipe-1.5.0"
SCRATCH_DIR = r"C:\Users\thunth\.gemini\antigravity\brain\8fa8a940-22c1-4a22-b7ff-38b7da9ad327\scratch"
REFS_DIR = os.path.join(SCRATCH_DIR, "tiktok-refs")
MODEL_DIR = os.path.join(SCRATCH_DIR, "mp-models")
CACHE_ROOT = r"c:\Users\thunth\Desktop\AI-Agent\docs\refs\dance-references"
REVIEW_DIR = r"c:\Users\thunth\Desktop\AI-Agent\docs\refs\phase2b-review"
XU_FULLBODY_PATH = r"c:\Users\thunth\Desktop\AI-Agent\koc-assets\02_fullbody_master_4k.png"
FFMPEG_EXE = imageio_ffmpeg.get_ffmpeg_exe()

os.makedirs(CACHE_ROOT, exist_ok=True)
os.makedirs(REVIEW_DIR, exist_ok=True)

# Exact color convention (BGR for OpenCV):
# Torso/shoulders/hips: blue (255, 140, 30)
# Anatomical left: green (60, 220, 60)
# Anatomical right: red (50, 60, 245)
# Fingers: yellow (40, 235, 255)
# Low confidence: orange (20, 155, 255)
# Occluded/inferred: gray (150, 150, 150)
# Motion direction arrows: white (255, 255, 255)
COL_TORSO = (255, 140, 30)
COL_LEFT = (60, 220, 60)
COL_RIGHT = (50, 60, 245)
COL_FINGER = (40, 235, 255)
COL_LOW = (20, 155, 255)
COL_OCC = (150, 150, 150)
COL_WHITE = (255, 255, 255)

POSE_IDX = {
    "nose": 0,
    "left_ear": 7,
    "right_ear": 8,
    "left_shoulder": 11,
    "right_shoulder": 12,
    "left_elbow": 13,
    "right_elbow": 14,
    "left_wrist": 15,
    "right_wrist": 16,
    "left_hip": 23,
    "right_hip": 24,
    "left_knee": 25,
    "right_knee": 26,
    "left_ankle": 27,
    "right_ankle": 28,
    "left_heel": 29,
    "right_heel": 30,
    "left_foot_index": 31,
    "right_foot_index": 32,
}

LOWER_BODY_KEYS = {
    "left_knee", "right_knee", "left_ankle", "right_ankle",
    "left_heel", "right_heel", "left_foot_index", "right_foot_index",
}

HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (17, 18), (18, 19), (19, 20), (0, 17),
]

TRENDS = [
    {
        "trendId": "beat_point_cheek_tap",
        "shortKey": "bai1",
        "title": "Bai #1: @monbecon (Hat mua vuong van)",
        "mp4": os.path.join(REFS_DIR, "ref4_ZSGHFycPB.mp4"),
        "framing": "full_body",
        "multiDancerCenterRoi": (0.27, 0.73),  # Lock center dancer (black top + white cargo)
        "segments": [
            ("S1", 0.00, 0.62), ("S2", 0.62, 3.00), ("S3", 3.00, 5.50),
            ("S4", 5.50, 6.92), ("S5", 6.92, 7.67), ("S6", 7.67, 8.58),
            ("S7", 8.58, 9.33), ("S8", 9.33, 10.87), ("S9", 10.87, 11.83),
            ("S10", 11.83, 13.133),
        ],
        "handZooms": [
            ("Point Cam", 7.05), ("Knee+Palm", 8.33), ("Wrist Roll", 10.40), ("Index+Pinky", 11.55),
        ],
        "pilotName": "bai1_3looks",
        "pilotCuts": [5.492, 9.330],
    },
    {
        "trendId": "skirt_sway_joyful_bounce",
        "shortKey": "bai2",
        "title": "Bai #2: @_sinhpeu_ (Tu Co Nuong)",
        "mp4": os.path.join(REFS_DIR, "ref6_ZSGH2TLFA.mp4"),
        "framing": "full_body",
        "multiDancerCenterRoi": None,
        "segments": [
            ("S1", 0.00, 0.88), ("S2", 0.88, 1.62), ("S3", 1.62, 2.25),
            ("S4", 2.25, 2.75), ("S5", 2.75, 3.62), ("S6", 3.62, 5.12),
            ("S7", 5.12, 6.12), ("S8", 6.12, 7.25), ("S9", 7.25, 8.16),
            ("S10", 8.16, 9.25), ("S11", 9.25, 10.08), ("S12", 10.08, 11.920),
        ],
        "handZooms": [
            ("Cheeks #1", 1.95), ("Chest Roll", 2.50), ("Forehead Salute", 7.65), ("Temple Hold", 11.15),
        ],
        "pilotName": "bai2_6looks",
        "pilotCuts": [2.250, 3.704, 6.095, 8.160, 10.080],
    },
    {
        "trendId": "closeup_hand_heart_dance",
        "shortKey": "bai4",
        "title": "Bai #4: @ndp_2002",
        "mp4": os.path.join(REFS_DIR, "ref3_ZSGHFymP2.mp4"),
        "framing": "medium_upper_body",
        "multiDancerCenterRoi": None,
        "segments": [
            ("S1", 0.00, 1.38), ("S2", 1.38, 2.75), ("S3", 2.75, 4.38),
            ("S4", 4.38, 6.38), ("S5", 6.38, 8.12), ("S6", 8.12, 9.75),
            ("S7", 9.75, 11.67), ("S8", 11.67, 14.58), ("S9", 14.58, 16.83),
            ("S10", 16.83, 20.12), ("S11", 20.12, 21.867),
        ],
        "handZooms": [
            ("Chest Heart", 10.70), ("2-Finger Salute", 13.45), ("Wink+L-Frame", 15.95),
            ("Point Cam", 19.45), ("Cheek Touch", 21.40),
        ],
        "pilotName": "bai4_3looks",
        "pilotCuts": [7.721, 14.580],
    },
]


class OneEuro1D:
    def __init__(self, min_cutoff=2.2, beta=0.05, d_cutoff=1.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev = None
        self.dx_prev = 0.0
        self.t_prev = None

    def _alpha(self, dt, cutoff):
        tau = 1.0 / (2.0 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / max(1e-4, dt))

    def filter(self, t, x):
        if self.x_prev is None or self.t_prev is None:
            self.x_prev = x
            self.t_prev = t
            return x
        dt = max(1e-3, t - self.t_prev)
        if dt > 0.25:
            self.x_prev = x
            self.dx_prev = 0.0
            self.t_prev = t
            return x
        a_d = self._alpha(dt, self.d_cutoff)
        dx = (x - self.x_prev) / dt
        dx_hat = a_d * dx + (1.0 - a_d) * self.dx_prev
        cutoff = self.min_cutoff + self.beta * abs(dx_hat)
        a = self._alpha(dt, cutoff)
        x_hat = a * x + (1.0 - a) * self.x_prev
        self.x_prev = x_hat
        self.dx_prev = dx_hat
        self.t_prev = t
        return x_hat


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def seg_id_at(segments, t):
    for sid, s0, s1 in segments:
        if s0 <= t <= s1:
            return sid
    return segments[-1][0]


def draw_dashed_line(img, p1, p2, color, thickness=2, dash=8):
    dist = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    if dist < 2:
        return
    steps = max(1, int(dist / dash))
    for i in range(0, steps, 2):
        t0 = i / steps
        t1 = min(1.0, (i + 1) / steps)
        a = (int(p1[0] + (p2[0] - p1[0]) * t0), int(p1[1] + (p2[1] - p1[1]) * t0))
        b = (int(p1[0] + (p2[0] - p1[0]) * t1), int(p1[1] + (p2[1] - p1[1]) * t1))
        cv2.line(img, a, b, color, thickness, cv2.LINE_AA)


def draw_skeleton_on_frame(frame, fdata, draw_hands=True, thickness=2):
    out = frame.copy()
    h, w = out.shape[:2]
    lms = fdata["landmarks"]

    def pt(k):
        p = lms.get(k)
        if not p or p["status"] in ("missing", "out_of_frame"):
            return None
        return (int(p["x"] * w), int(p["y"] * h), p["visibility"], p["status"])

    edges = [
        ("left_shoulder", "right_shoulder", COL_TORSO),
        ("left_hip", "right_hip", COL_TORSO),
        ("left_shoulder", "left_hip", COL_TORSO),
        ("right_shoulder", "right_hip", COL_TORSO),
        ("left_shoulder", "left_elbow", COL_LEFT),
        ("left_elbow", "left_wrist", COL_LEFT),
        ("left_hip", "left_knee", COL_LEFT),
        ("left_knee", "left_ankle", COL_LEFT),
        ("right_shoulder", "right_elbow", COL_RIGHT),
        ("right_elbow", "right_wrist", COL_RIGHT),
        ("right_hip", "right_knee", COL_RIGHT),
        ("right_knee", "right_ankle", COL_RIGHT),
    ]
    for a_k, b_k, base_col in edges:
        pa, pb = pt(a_k), pt(b_k)
        if pa and pb:
            vis = min(pa[2], pb[2])
            occ = pa[3] in ("occluded", "inferred") or pb[3] in ("occluded", "inferred")
            col = COL_OCC if occ else (COL_LOW if vis < 0.55 else base_col)
            if occ:
                draw_dashed_line(out, (pa[0], pa[1]), (pb[0], pb[1]), col, thickness)
            else:
                cv2.line(out, (pa[0], pa[1]), (pb[0], pb[1]), col, thickness, cv2.LINE_AA)

    for k, p in lms.items():
        if k in ("hip_center", "shoulder_center"):
            continue
        if p["status"] in ("missing", "out_of_frame"):
            continue
        cx, cy = int(p["x"] * w), int(p["y"] * h)
        if p["status"] in ("occluded", "inferred"):
            col = COL_OCC
        elif p["visibility"] < 0.55:
            col = COL_LOW
        elif k.startswith("left_"):
            col = COL_LEFT
        elif k.startswith("right_"):
            col = COL_RIGHT
        else:
            col = COL_TORSO
        cv2.circle(out, (cx, cy), max(3, thickness + 1), col, -1, cv2.LINE_AA)

    if draw_hands:
        for side_key in ("leftHand", "rightHand"):
            hpts = fdata.get(side_key, [])
            if len(hpts) == 21:
                for i1, i2 in HAND_CONNECTIONS:
                    p1, p2 = hpts[i1], hpts[i2]
                    cv2.line(
                        out,
                        (int(p1["x"] * w), int(p1["y"] * h)),
                        (int(p2["x"] * w), int(p2["y"] * h)),
                        COL_FINGER,
                        max(1, thickness - 1),
                        cv2.LINE_AA,
                    )
                for hp in hpts:
                    cv2.circle(
                        out,
                        (int(hp["x"] * w), int(hp["y"] * h)),
                        max(2, thickness),
                        COL_FINGER,
                        -1,
                        cv2.LINE_AA,
                    )
    return out


def draw_legend(canvas, x, y):
    items = [
        ("Torso/Hips", COL_TORSO),
        ("Anat. Left", COL_LEFT),
        ("Anat. Right", COL_RIGHT),
        ("Fingers", COL_FINGER),
        ("Low Conf", COL_LOW),
        ("Occluded/Inferred", COL_OCC),
        ("Motion Arrow", COL_WHITE),
    ]
    cx = x
    for lbl, col in items:
        cv2.rectangle(canvas, (cx, y - 12), (cx + 14, y + 2), col, -1)
        cv2.putText(canvas, lbl, (cx + 18, y), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (235, 235, 235), 1, cv2.LINE_AA)
        cx += 28 + len(lbl) * 9


def extract_trend(spec):
    trend_id = spec["trendId"]
    mp4_path = spec["mp4"]
    framing = spec["framing"]
    roi = spec["multiDancerCenterRoi"]
    out_dir = os.path.join(CACHE_ROOT, trend_id)
    os.makedirs(out_dir, exist_ok=True)

    print(f"\n=== Extracting {trend_id} from {os.path.basename(mp4_path)} ===")
    source_hash = sha256_file(mp4_path)

    pose_opts = mp_vision.PoseLandmarkerOptions(
        base_options=mp_python.BaseOptions(
            model_asset_path=os.path.join(MODEL_DIR, "pose_landmarker_full.task")
        ),
        running_mode=mp_vision.RunningMode.IMAGE,
        num_poses=1,
        min_pose_detection_confidence=0.35,
        min_pose_presence_confidence=0.35,
        min_tracking_confidence=0.35,
    )
    hand_opts = mp_vision.HandLandmarkerOptions(
        base_options=mp_python.BaseOptions(
            model_asset_path=os.path.join(MODEL_DIR, "hand_landmarker.task")
        ),
        running_mode=mp_vision.RunningMode.IMAGE,
        num_hands=2,
        min_hand_detection_confidence=0.35,
        min_hand_presence_confidence=0.35,
        min_tracking_confidence=0.35,
    )
    face_opts = mp_vision.FaceLandmarkerOptions(
        base_options=mp_python.BaseOptions(
            model_asset_path=os.path.join(MODEL_DIR, "face_landmarker.task")
        ),
        running_mode=mp_vision.RunningMode.IMAGE,
        num_faces=1,
        output_face_blendshapes=True,
        min_face_detection_confidence=0.35,
        min_face_presence_confidence=0.35,
    )

    pose_lm = mp_vision.PoseLandmarker.create_from_options(pose_opts)
    hand_lm = mp_vision.HandLandmarker.create_from_options(hand_opts)
    face_lm = mp_vision.FaceLandmarker.create_from_options(face_opts)

    cap = cv2.VideoCapture(mp4_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    filters = {}
    frames_data = []
    raw_wrist_deltas = []
    smooth_wrist_deltas = []
    prev_raw_rw = None
    prev_sm_rw = None
    prev_hip_x = 0.5
    identity_switches = 0
    suspected_lr_swaps = 0
    prev_sh_dx_sign = 0
    prev_sh_dx_abs = 0.0
    tracked_body_frames = 0
    left_hand_frames = 0
    right_hand_frames = 0
    face_frames = 0
    occluded_frames = 0
    missing_frames = 0
    cur_gap = 0
    longest_gap = 0
    face_motion_records = []

    frame_idx = 0
    while True:
        ok, bgr = cap.read()
        if not ok:
            break
        pts_ms = cap.get(cv2.CAP_PROP_POS_MSEC)
        ts_sec = round(pts_ms / 1000.0, 4) if pts_ms > 0 or frame_idx == 0 else round(frame_idx / fps, 4)

        # For multi-dancer video (Bai #1), crop ROI around tracked center dancer so side dancers NEVER interfere
        if roi is not None:
            x1_norm = max(0.0, min(0.45, prev_hip_x - 0.23))
            x2_norm = min(1.0, max(0.55, prev_hip_x + 0.23))
            # Clamp inside initial central corridor to prevent drift onto side dancers
            x1_norm = max(roi[0] - 0.04, x1_norm)
            x2_norm = min(roi[1] + 0.04, x2_norm)
            px1, px2 = int(x1_norm * width), int(x2_norm * width)
            crop_bgr = bgr[:, px1:px2]
        else:
            x1_norm, x2_norm = 0.0, 1.0
            crop_bgr = bgr

        rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

        p_res = pose_lm.detect(mp_img)
        h_res = hand_lm.detect(mp_img)
        f_res = face_lm.detect(mp_img)

        landmarks_out = {}
        occluded_joints = []
        tracking_conf = 0.0
        body_facing = "unknown"
        supporting_leg = "out_of_frame" if framing == "medium_upper_body" else "unknown"
        subject_h_norm = 0.72
        head_roll = None
        head_yaw = None
        head_pitch = None

        if p_res.pose_landmarks and len(p_res.pose_landmarks) > 0:
            tracked_body_frames += 1
            cur_gap = 0
            plm = p_res.pose_landmarks[0]
            vis_sum = 0.0
            vis_cnt = 0

            for name, idx in POSE_IDX.items():
                lm = plm[idx]
                gx = x1_norm + lm.x * (x2_norm - x1_norm)
                gy = lm.y
                gz = lm.z
                vis = float(getattr(lm, "visibility", 0.9))

                if framing == "medium_upper_body" and name in LOWER_BODY_KEYS:
                    landmarks_out[name] = {
                        "x": round(gx, 4), "y": round(gy, 4), "z": round(gz, 4),
                        "visibility": 0.0, "status": "out_of_frame",
                    }
                    continue

                if gx < 0.0 or gx > 1.0 or gy < 0.0 or gy > 1.02:
                    status = "out_of_frame"
                elif vis < 0.45:
                    status = "occluded"
                    occluded_joints.append(name)
                else:
                    status = "measured"

                # One-Euro smoothing on measured coordinates
                if status == "measured":
                    fx = filters.setdefault(f"{name}_x", OneEuro1D()).filter(ts_sec, gx)
                    fy = filters.setdefault(f"{name}_y", OneEuro1D()).filter(ts_sec, gy)
                    vis_sum += vis
                    vis_cnt += 1
                else:
                    fx, fy = gx, gy

                if name == "right_wrist" and status == "measured":
                    if prev_raw_rw is not None:
                        raw_wrist_deltas.append(math.hypot(gx - prev_raw_rw[0], gy - prev_raw_rw[1]))
                        smooth_wrist_deltas.append(math.hypot(fx - prev_sm_rw[0], fy - prev_sm_rw[1]))
                    prev_raw_rw = (gx, gy)
                    prev_sm_rw = (fx, fy)

                landmarks_out[name] = {
                    "x": round(fx, 4), "y": round(fy, 4), "z": round(gz, 4),
                    "visibility": round(vis, 3), "status": status,
                }

            tracking_conf = round(vis_sum / max(1, vis_cnt), 3)

            # Derived hip_center & shoulder_center
            lh, rh = landmarks_out.get("left_hip"), landmarks_out.get("right_hip")
            ls, rs = landmarks_out.get("left_shoulder"), landmarks_out.get("right_shoulder")
            if lh and rh:
                hcx = round((lh["x"] + rh["x"]) / 2.0, 4)
                hcy = round((lh["y"] + rh["y"]) / 2.0, 4)
                landmarks_out["hip_center"] = {
                    "x": hcx, "y": hcy, "visibility": round(min(lh["visibility"], rh["visibility"]), 3),
                    "status": "measured" if lh["status"] == "measured" and rh["status"] == "measured" else "inferred",
                }
                if abs(hcx - prev_hip_x) > 0.14 and frame_idx > 0:
                    identity_switches += 1
                prev_hip_x = 0.8 * prev_hip_x + 0.2 * hcx

            if ls and rs:
                scx = round((ls["x"] + rs["x"]) / 2.0, 4)
                scy = round((ls["y"] + rs["y"]) / 2.0, 4)
                landmarks_out["shoulder_center"] = {
                    "x": scx, "y": scy, "visibility": round(min(ls["visibility"], rs["visibility"]), 3),
                    "status": "measured" if ls["status"] == "measured" and rs["status"] == "measured" else "inferred",
                }
                # Facing detection: in camera view, front-facing has right_shoulder.x < left_shoulder.x
                sh_dx = ls["x"] - rs["x"]
                nose = landmarks_out.get("nose")
                cur_sign = 1 if sh_dx > 0.03 else (-1 if sh_dx < -0.03 else 0)
                if (
                    ls["status"] == "measured"
                    and rs["status"] == "measured"
                    and ls["visibility"] >= 0.6
                    and rs["visibility"] >= 0.6
                    and prev_sh_dx_sign != 0
                    and cur_sign != 0
                    and cur_sign != prev_sh_dx_sign
                    and prev_sh_dx_abs > 0.08
                    and abs(sh_dx) > 0.08
                ):
                    # Abrupt 1-frame wide-shoulder sign inversion without passing through angled profile
                    suspected_lr_swaps += 1
                if cur_sign != 0:
                    prev_sh_dx_sign = cur_sign
                    prev_sh_dx_abs = abs(sh_dx)

                if sh_dx < -0.03:
                    body_facing = "back"
                elif sh_dx < 0.04:
                    body_facing = "angled_right" if (nose and nose["x"] > scx) else "angled_left"
                else:
                    body_facing = "front"
                if framing == "full_body" and ls["visibility"] > 0.5:
                    la, ra = landmarks_out.get("left_ankle"), landmarks_out.get("right_ankle")
                    if la and ra and nose:
                        low_y = max(la["y"], ra["y"])
                        subject_h_norm = round(max(0.35, min(0.95, low_y - nose["y"] + 0.08)), 3)
                        if la["status"] == "measured" and ra["status"] == "measured":
                            if ra["y"] < la["y"] - 0.05:
                                supporting_leg = "left"
                            elif la["y"] < ra["y"] - 0.05:
                                supporting_leg = "right"
                            else:
                                supporting_leg = "both"

            le, re = landmarks_out.get("left_ear"), landmarks_out.get("right_ear")
            if le and re and le["status"] == "measured" and re["status"] == "measured":
                head_roll = round(math.degrees(math.atan2(le["y"] - re["y"], le["x"] - re["x"])), 1)
        else:
            missing_frames += 1
            cur_gap += 1
            longest_gap = max(longest_gap, cur_gap)

        if len(occluded_joints) > 0:
            occluded_frames += 1

        # Hands: match detected hands to primary dancer's left/right wrist proximity
        left_hand_pts = []
        right_hand_pts = []
        if h_res.hand_landmarks:
            lw_pt = landmarks_out.get("left_wrist")
            rw_pt = landmarks_out.get("right_wrist")
            for h_idx, hlm in enumerate(h_res.hand_landmarks):
                pts = [
                    {
                        "x": round(x1_norm + p.x * (x2_norm - x1_norm), 4),
                        "y": round(p.y, 4),
                        "z": round(p.z, 4),
                        "visibility": 0.9,
                        "status": "measured",
                    }
                    for p in hlm
                ]
                wx, wy = pts[0]["x"], pts[0]["y"]
                dl = math.hypot(wx - lw_pt["x"], wy - lw_pt["y"]) if lw_pt else 9.9
                dr = math.hypot(wx - rw_pt["x"], wy - rw_pt["y"]) if rw_pt else 9.9
                if min(dl, dr) < 0.22:
                    if dl <= dr and not left_hand_pts:
                        left_hand_pts = pts
                    elif not right_hand_pts:
                        right_hand_pts = pts
                else:
                    # Fallback to handedness label if wrists occluded
                    if h_res.handedness and h_idx < len(h_res.handedness):
                        cat = h_res.handedness[h_idx][0].category_name.lower()
                        if cat == "left" and not left_hand_pts:
                            left_hand_pts = pts
                        elif cat == "right" and not right_hand_pts:
                            right_hand_pts = pts

        if left_hand_pts:
            left_hand_frames += 1
        if right_hand_pts:
            right_hand_frames += 1

        # Face expression cues (blendshapes only — ZERO identity stored)
        if f_res.face_blendshapes and len(f_res.face_blendshapes) > 0:
            face_frames += 1
            bs = {b.category_name: round(float(b.score), 3) for b in f_res.face_blendshapes[0]}
            face_motion_records.append({
                "frameIndex": frame_idx,
                "timestampSec": ts_sec,
                "eyeBlinkLeft": bs.get("eyeBlinkLeft", 0.0),
                "eyeBlinkRight": bs.get("eyeBlinkRight", 0.0),
                "mouthSmileLeft": bs.get("mouthSmileLeft", 0.0),
                "mouthSmileRight": bs.get("mouthSmileRight", 0.0),
                "jawOpen": bs.get("jawOpen", 0.0),
            })

        frames_data.append({
            "frameIndex": frame_idx,
            "timestampSec": ts_sec,
            "trackingConfidence": tracking_conf,
            "bodyFacing": body_facing,
            "supportingLeg": supporting_leg,
            "subjectHeightNorm": subject_h_norm,
            "headRollDeg": head_roll,
            "headYawDeg": head_yaw,
            "headPitchDeg": head_pitch,
            "landmarks": landmarks_out,
            "leftHand": left_hand_pts,
            "rightHand": right_hand_pts,
            "occludedJoints": occluded_joints,
        })
        frame_idx += 1

    cap.release()
    pose_lm.close()
    hand_lm.close()
    face_lm.close()

    total_frames = len(frames_data)
    raw_jitter = round(float(np.mean(raw_wrist_deltas)), 5) if raw_wrist_deltas else 0.0
    sm_jitter = round(float(np.mean(smooth_wrist_deltas)), 5) if smooth_wrist_deltas else 0.0

    report = {
        "trendId": trend_id,
        "sourceHash": source_hash,
        "extractorVersion": EXTRACTOR_VERSION,
        "fps": round(fps, 3),
        "resolution": f"{width}x{height}",
        "totalDecodedFrames": total_frames,
        "trackedBodyFrames": tracked_body_frames,
        "bodyCoveragePct": round(100.0 * tracked_body_frames / max(1, total_frames), 2),
        "leftHandFrames": left_hand_frames,
        "leftHandCoveragePct": round(100.0 * left_hand_frames / max(1, total_frames), 2),
        "rightHandFrames": right_hand_frames,
        "rightHandCoveragePct": round(100.0 * right_hand_frames / max(1, total_frames), 2),
        "faceTrackedFrames": face_frames,
        "faceCoveragePct": round(100.0 * face_frames / max(1, total_frames), 2),
        "occludedFrames": occluded_frames,
        "interpolatedFrames": 0,
        "missingFrames": missing_frames,
        "longestTrackingGapFrames": longest_gap,
        "primaryDancerIdentitySwitches": identity_switches,
        "suspectedLeftRightSwaps": suspected_lr_swaps,
        "rawWristJitterNorm": raw_jitter,
        "smoothedWristJitterNorm": sm_jitter,
    }

    with open(os.path.join(out_dir, "metadata.json"), "w", encoding="utf-8") as f:
        json.dump({
            "trendId": trend_id,
            "sourceFile": os.path.basename(mp4_path),
            "sourceHash": source_hash,
            "extractorVersion": EXTRACTOR_VERSION,
            "fps": round(fps, 3),
            "totalFrames": total_frames,
            "framing": framing,
        }, f, indent=2)

    with open(os.path.join(out_dir, "motion-features.json"), "w", encoding="utf-8") as f:
        json.dump({
            "trendId": trend_id,
            "sourceHash": source_hash,
            "extractorVersion": EXTRACTOR_VERSION,
            "fps": round(fps, 3),
            "totalFrames": total_frames,
            "frames": frames_data,
        }, f)

    with open(os.path.join(out_dir, "face-motion.json"), "w", encoding="utf-8") as f:
        json.dump({"trendId": trend_id, "frames": face_motion_records}, f)

    with open(os.path.join(out_dir, "extraction-report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print("REPORT:", json.dumps(report))
    return report, frames_data, fps


def find_frame_by_sec(frames_data, target_sec):
    best = frames_data[0]
    best_d = abs(best["timestampSec"] - target_sec)
    for fr in frames_data:
        d = abs(fr["timestampSec"] - target_sec)
        if d < best_d:
            best_d = d
            best = fr
    return best


def read_video_frame(cap, idx):
    cap.set(cv2.CAP_PROP_POS_FRAMES, max(0, idx))
    ok, fr = cap.read()
    return fr if ok else None


def generate_visuals_for_trend(spec, frames_data, fps):
    short = spec["shortKey"]
    mp4_path = spec["mp4"]
    cap = cv2.VideoCapture(mp4_path)

    # A) Full Body Skeleton Contact Sheet (START / MID / END per segment)
    cell_w, cell_h = 220, 390
    pad, header_h, label_w = 8, 76, 220
    rows = len(spec["segments"])
    canvas = np.full((header_h + rows * (cell_h + pad) + pad, label_w + 3 * (cell_w + pad) + pad, 3), 22, dtype=np.uint8)
    cv2.putText(canvas, f"{spec['title']} - Body Skeleton Overlay", (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.78, COL_WHITE, 2, cv2.LINE_AA)
    draw_legend(canvas, 14, 58)

    for r, (sid, s0, s1) in enumerate(spec["segments"]):
        y0 = header_h + r * (cell_h + pad)
        cv2.putText(canvas, sid, (14, y0 + 48), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (120, 220, 255), 2, cv2.LINE_AA)
        cv2.putText(canvas, f"{s0:.2f}s - {s1:.2f}s", (14, y0 + 82), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (220, 220, 220), 1, cv2.LINE_AA)
        for c, (tag, t) in enumerate([("START", s0), ("MID", (s0 + s1) / 2.0), ("END", s1)]):
            x0 = label_w + c * (cell_w + pad)
            fd = find_frame_by_sec(frames_data, t)
            bgr = read_video_frame(cap, fd["frameIndex"])
            if bgr is not None:
                ov = draw_skeleton_on_frame(bgr, fd, draw_hands=True, thickness=3)
                res = cv2.resize(ov, (cell_w, cell_h), interpolation=cv2.INTER_AREA)
                canvas[y0:y0 + cell_h, x0:x0 + cell_w] = res
                cv2.rectangle(canvas, (x0, y0), (x0 + cell_w, y0 + 28), (0, 0, 0), -1)
                cv2.putText(canvas, f"{sid} {tag} {fd['timestampSec']:.2f}s c={fd['trackingConfidence']:.2f}", (x0 + 5, y0 + 19), cv2.FONT_HERSHEY_SIMPLEX, 0.44, (255, 235, 120), 1, cv2.LINE_AA)
                if fd["occludedJoints"]:
                    cv2.rectangle(canvas, (x0, y0 + cell_h - 22), (x0 + cell_w, y0 + cell_h), (0, 0, 0), -1)
                    cv2.putText(canvas, f"Occ: {len(fd['occludedJoints'])} joints", (x0 + 6, y0 + cell_h - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.42, COL_LOW, 1, cv2.LINE_AA)

    body_sheet_path = os.path.join(REVIEW_DIR, f"{short}_body_skeleton_overlay.jpg")
    cv2.imwrite(body_sheet_path, canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    print("WROTE:", body_sheet_path)

    # B) Hand Landmark Zoom Contact Sheet
    hz = spec["handZooms"]
    hw, hh = 300, 300
    h_canvas = np.full((header_h + hh + 2 * pad, len(hz) * (hw + pad) + pad, 3), 22, dtype=np.uint8)
    cv2.putText(h_canvas, f"{spec['title']} - Hand Landmarks Review", (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.72, COL_WHITE, 2, cv2.LINE_AA)
    draw_legend(h_canvas, 14, 58)
    for c, (lbl, t) in enumerate(hz):
        x0 = pad + c * (hw + pad)
        y0 = header_h
        fd = find_frame_by_sec(frames_data, t)
        bgr = read_video_frame(cap, fd["frameIndex"])
        if bgr is not None:
            ov = draw_skeleton_on_frame(bgr, fd, draw_hands=True, thickness=3)
            ih, iw = ov.shape[:2]
            # Center crop around hands/upper torso
            pts = fd["leftHand"] + fd["rightHand"]
            if pts:
                xs = [p["x"] for p in pts]
                ys = [p["y"] for p in pts]
                cx, cy = (min(xs) + max(xs)) / 2.0, (min(ys) + max(ys)) / 2.0
                span = max(0.32, max(max(xs) - min(xs), max(ys) - min(ys)) * 1.65)
            else:
                cx, cy, span = 0.5, 0.45, 0.45
            bx1 = max(0, int((cx - span / 2) * iw))
            bx2 = min(iw, int((cx + span / 2) * iw))
            by1 = max(0, int((cy - span / 2) * ih))
            by2 = min(ih, int((cy + span / 2) * ih))
            crop = ov[by1:by2, bx1:bx2]
            if crop.size > 0:
                res = cv2.resize(crop, (hw, hh), interpolation=cv2.INTER_CUBIC)
                h_canvas[y0:y0 + hh, x0:x0 + hw] = res
            det_str = f"L:{len(fd['leftHand'])} R:{len(fd['rightHand'])}"
            cv2.rectangle(h_canvas, (x0, y0), (x0 + hw, y0 + 28), (0, 0, 0), -1)
            cv2.putText(h_canvas, f"{lbl} {fd['timestampSec']:.2f}s ({det_str})", (x0 + 6, y0 + 19), cv2.FONT_HERSHEY_SIMPLEX, 0.46, (255, 235, 120), 1, cv2.LINE_AA)
            if not pts:
                cv2.putText(h_canvas, "HAND LANDMARKS MISSING", (x0 + 24, y0 + hh // 2), cv2.FONT_HERSHEY_SIMPLEX, 0.55, COL_LOW, 2, cv2.LINE_AA)

    hand_sheet_path = os.path.join(REVIEW_DIR, f"{short}_hand_landmarks.jpg")
    cv2.imwrite(hand_sheet_path, h_canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
    print("WROTE:", hand_sheet_path)

    # C) Motion Anchor 5-Frame Contact Sheet (T-200ms | T-100ms | T | T+100ms | T+200ms)
    cuts = spec["pilotCuts"]
    aw, ah = 200, 355
    a_canvas = np.full((header_h + len(cuts) * (ah + pad) + pad, label_w + 5 * (aw + pad) + pad, 3), 22, dtype=np.uint8)
    cv2.putText(a_canvas, f"{spec['title']} ({spec['pilotName']}) - Transition Motion Anchors", (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.72, COL_WHITE, 2, cv2.LINE_AA)
    draw_legend(a_canvas, 14, 58)
    offsets = [-200, -100, 0, 100, 200]
    for r, ct in enumerate(cuts):
        y0 = header_h + r * (ah + pad)
        sid = seg_id_at(spec["segments"], ct)
        cv2.putText(a_canvas, f"anchor-{ct:.3f}s", (12, y0 + 44), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (120, 220, 255), 2, cv2.LINE_AA)
        cv2.putText(a_canvas, f"Cut #{r + 1} ({sid})", (12, y0 + 76), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (220, 220, 220), 1, cv2.LINE_AA)
        fd_prev = find_frame_by_sec(frames_data, max(0.0, ct - 0.1))
        fd_curr = find_frame_by_sec(frames_data, ct)
        fd_next = find_frame_by_sec(frames_data, ct + 0.1)
        for c, off in enumerate(offsets):
            x0 = label_w + c * (aw + pad)
            t_req = max(0.0, ct + off / 1000.0)
            fd = find_frame_by_sec(frames_data, t_req)
            bgr = read_video_frame(cap, fd["frameIndex"])
            if bgr is not None:
                ov = draw_skeleton_on_frame(bgr, fd, draw_hands=True, thickness=3)
                # Draw white motion direction arrows at T=0 for wrists
                if off == 0:
                    oh, ow = ov.shape[:2]
                    for wk in ("left_wrist", "right_wrist"):
                        p0 = fd_curr["landmarks"].get(wk)
                        p1 = fd_next["landmarks"].get(wk)
                        if p0 and p1 and p0["status"] == "measured" and p1["status"] == "measured":
                            a_pt = (int(p0["x"] * ow), int(p0["y"] * oh))
                            b_pt = (int((p0["x"] + (p1["x"] - p0["x"]) * 3.0) * ow), int((p0["y"] + (p1["y"] - p0["y"]) * 3.0) * oh))
                            cv2.arrowedLine(ov, a_pt, b_pt, COL_WHITE, 4, cv2.LINE_AA, tipLength=0.35)
                res = cv2.resize(ov, (aw, ah), interpolation=cv2.INTER_AREA)
                a_canvas[y0:y0 + ah, x0:x0 + aw] = res
                cv2.rectangle(a_canvas, (x0, y0), (x0 + aw, y0 + 26), (0, 0, 0), -1)
                tag = "T0 (CUT)" if off == 0 else (f"T+{off}ms" if off > 0 else f"T{off}ms")
                cv2.putText(a_canvas, f"{tag} {fd['timestampSec']:.2f}s c={fd['trackingConfidence']:.2f}", (x0 + 4, y0 + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 235, 120), 1, cv2.LINE_AA)

    anchor_sheet_path = os.path.join(REVIEW_DIR, f"{spec['pilotName']}_anchors.jpg")
    cv2.imwrite(anchor_sheet_path, a_canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    print("WROTE:", anchor_sheet_path)

    # D) Animated Skeleton Review Video (MP4 with original audio!)
    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    with tempfile.TemporaryDirectory() as tmp:
        raw_vid = os.path.join(tmp, f"{short}_noaudio.mp4")
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(raw_vid, fourcc, fps, (w, h))
        for fd in frames_data:
            ok, bgr = cap.read()
            if not ok:
                break
            ov = draw_skeleton_on_frame(bgr, fd, draw_hands=True, thickness=3)
            sid = seg_id_at(spec["segments"], fd["timestampSec"])
            cv2.rectangle(ov, (0, 0), (w, 46), (0, 0, 0), -1)
            cv2.putText(
                ov,
                f"{sid} | t={fd['timestampSec']:.2f}s | conf={fd['trackingConfidence']:.2f} | face={fd['bodyFacing']}",
                (12, 31),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.75,
                (255, 235, 120) if fd["trackingConfidence"] >= 0.55 else COL_LOW,
                2,
                cv2.LINE_AA,
            )
            writer.write(ov)
        writer.release()

        final_mp4 = os.path.join(REVIEW_DIR, f"{short}_skeleton_review.mp4")
        subprocess.run(
            [
                FFMPEG_EXE, "-y",
                "-i", raw_vid,
                "-i", mp4_path,
                "-map", "0:v:0", "-map", "1:a:0?",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-shortest",
                final_mp4,
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
        print("WROTE:", final_mp4, os.path.getsize(final_mp4))

    cap.release()
    return body_sheet_path, hand_sheet_path, anchor_sheet_path


def retarget_frame_to_xu(fd, origin_hip_x=0.5, framing="full_body"):
    """Reconstructs Xu's 1m67/48kg skeleton from unit joint direction vectors (mirrors pose-retargeter.ts)."""
    lm = fd.get("body") or {}
    if not lm:
        return fd

    def unit_vec(a, b, fb=(0.0, 1.0)):
        if not a or not b:
            return fb
        dx, dy = b["x"] - a["x"], b["y"] - a["y"]
        n = math.hypot(dx, dy)
        return (dx / n, dy / n) if n >= 1e-4 else fb

    def step_pt(origin, vec, length, src_pt):
        return {
            "x": max(0.02, min(0.98, origin["x"] + vec[0] * length)),
            "y": max(0.02, min(0.98, origin["y"] + vec[1] * length)),
            "visibility": src_pt.get("visibility", 0.9) if src_pt else 0.9,
            "status": src_pt.get("status", "measured") if src_pt else "inferred",
        }

    scale = 0.78 if framing == "full_body" else 0.95
    torso_len = 0.30 * scale
    sh_half = (0.215 * scale) / 2.0
    hip_half = (0.175 * scale) / 2.0
    upper_arm = 0.175 * scale
    forearm = 0.155 * scale
    thigh = 0.245 * scale
    shin = 0.235 * scale
    head_offset = 0.115 * scale

    src_hip = lm.get("hip_center") or {"x": origin_hip_x, "y": 0.52}
    hip_x = max(0.36, min(0.64, 0.50 + (src_hip["x"] - origin_hip_x)))
    hip_y = 0.52 if framing == "full_body" else 0.86
    hip_c = {"x": hip_x, "y": hip_y, "visibility": 0.95, "status": "measured"}

    torso_dir = unit_vec(lm.get("hip_center"), lm.get("shoulder_center"), (0.0, -1.0))
    sh_c = step_pt(hip_c, torso_dir, torso_len, lm.get("shoulder_center"))
    sh_dir = unit_vec(lm.get("right_shoulder"), lm.get("left_shoulder"), (1.0, 0.0))
    hip_dir = unit_vec(lm.get("right_hip"), lm.get("left_hip"), (1.0, 0.0))

    out_body = {
        "hip_center": hip_c,
        "shoulder_center": sh_c,
        "left_shoulder": step_pt(sh_c, sh_dir, sh_half, lm.get("left_shoulder")),
        "right_shoulder": step_pt(sh_c, (-sh_dir[0], -sh_dir[1]), sh_half, lm.get("right_shoulder")),
        "left_hip": step_pt(hip_c, hip_dir, hip_half, lm.get("left_hip")),
        "right_hip": step_pt(hip_c, (-hip_dir[0], -hip_dir[1]), hip_half, lm.get("right_hip")),
    }
    head_dir = unit_vec(lm.get("shoulder_center"), lm.get("nose"), (0.0, -1.0))
    out_body["nose"] = step_pt(sh_c, head_dir, head_offset, lm.get("nose"))

    for side in ("left", "right"):
        s_sh, s_el, s_wr = lm.get(f"{side}_shoulder"), lm.get(f"{side}_elbow"), lm.get(f"{side}_wrist")
        t_sh = out_body[f"{side}_shoulder"]
        t_el = step_pt(t_sh, unit_vec(s_sh, s_el, (0.0, 1.0)), upper_arm, s_el)
        t_wr = step_pt(t_el, unit_vec(s_el, s_wr, (0.0, 1.0)), forearm, s_wr)
        out_body[f"{side}_elbow"] = t_el
        out_body[f"{side}_wrist"] = t_wr

        if framing == "full_body":
            s_hi, s_kn, s_an = lm.get(f"{side}_hip"), lm.get(f"{side}_knee"), lm.get(f"{side}_ankle")
            t_hi = out_body[f"{side}_hip"]
            t_kn = step_pt(t_hi, unit_vec(s_hi, s_kn, (0.0, 1.0)), thigh, s_kn)
            t_an = step_pt(t_kn, unit_vec(s_kn, s_an, (0.0, 1.0)), shin, s_an)
            out_body[f"{side}_knee"] = t_kn
            out_body[f"{side}_ankle"] = t_an

    out_fd = dict(fd)
    out_fd["body"] = out_body
    out_fd["leftHand"] = None
    out_fd["rightHand"] = None
    return out_fd


def generate_xu_retargeting_preview(all_frames):
    if not os.path.exists(XU_FULLBODY_PATH):
        print("WARN: Xu fullbody missing")
        return None
    xu_img = cv2.imread(XU_FULLBODY_PATH)
    # Use 3 signature anchor timestamps from Bai #1 (5.492s, 9.330s) & Bai #2 (6.095s)
    samples = [
        ("Bai #1 t=5.49s", TRENDS[0], 5.492),
        ("Bai #1 t=9.33s", TRENDS[0], 9.330),
        ("Bai #2 t=6.10s", TRENDS[1], 6.095),
    ]
    cw, ch, pad, hh, lw = 240, 426, 10, 64, 150
    canvas = np.full((hh + len(samples) * (ch + pad) + pad, lw + 3 * (cw + pad) + pad, 3), 22, dtype=np.uint8)
    cv2.putText(canvas, "Xu Pose Retargeting Preview (Original | Source Skeleton | Xu-Retargeted Skeleton)", (14, 34), cv2.FONT_HERSHEY_SIMPLEX, 0.65, COL_WHITE, 2, cv2.LINE_AA)

    for r, (lbl, spec, t_sec) in enumerate(samples):
        y0 = hh + r * (ch + pad)
        cv2.putText(canvas, lbl, (12, y0 + 50), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (120, 220, 255), 2, cv2.LINE_AA)
        frames_list = all_frames[spec["trendId"]]
        origin_hip_x = (frames_list[0].get("body") or {}).get("hip_center", {}).get("x", 0.5) if frames_list else 0.5
        fd = find_frame_by_sec(frames_list, t_sec)
        cap = cv2.VideoCapture(spec["mp4"])
        bgr = read_video_frame(cap, fd["frameIndex"])
        cap.release()
        if bgr is None:
            continue
        ov = draw_skeleton_on_frame(bgr, fd, draw_hands=True, thickness=3)
        # Column 3: neutral dark canvas with faint Xu reference + Xu-proportioned retargeted skeleton
        xu_bg = cv2.resize(xu_img, (cw, ch), interpolation=cv2.INTER_AREA)
        xu_bg = (xu_bg.astype(np.float32) * 0.35).astype(np.uint8)
        retargeted_fd = retarget_frame_to_xu(fd, origin_hip_x=origin_hip_x, framing=spec["framing"])
        xu_ov = draw_skeleton_on_frame(xu_bg, retargeted_fd, draw_hands=False, thickness=2)

        for c, (tag, img) in enumerate([("Original", bgr), ("Source Skeleton", ov), ("Xu Target Skeleton", xu_ov)]):
            x0 = lw + c * (cw + pad)
            res = cv2.resize(img, (cw, ch), interpolation=cv2.INTER_AREA)
            canvas[y0:y0 + ch, x0:x0 + cw] = res
            cv2.rectangle(canvas, (x0, y0), (x0 + cw, y0 + 26), (0, 0, 0), -1)
            cv2.putText(canvas, tag, (x0 + 8, y0 + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (255, 235, 120), 1, cv2.LINE_AA)

    out_path = os.path.join(REVIEW_DIR, "xu_retargeting_preview.jpg")
    cv2.imwrite(out_path, canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    print("WROTE:", out_path)
    return out_path


def run_mock_auto_edit_pilots():
    """Phase 2D Offline Mock End-to-End Pilot: slices source MP4 into mock render clips, trims to quantized display windows, joins hard-cut + single master audio, verifies duration & audio drift <= 1 frame."""
    pilot_specs = [
        ("bai1_3looks", os.path.join(REFS_DIR, "ref4_ZSGHFycPB.mp4"), 13.133, [0.0, 5.492, 9.330, 13.133]),
        ("bai2_6looks", os.path.join(REFS_DIR, "ref6_ZSGH2TLFA.mp4"), 11.920, [0.0, 2.250, 3.704, 6.095, 8.160, 10.080, 11.920]),
        ("bai4_3looks", os.path.join(REFS_DIR, "ref3_ZSGHFymP2.mp4"), 21.867, [0.0, 7.721, 14.580, 21.867]),
    ]
    out_fps = 30
    pilot_reports = []
    for name, src_mp4, src_dur, bounds in pilot_specs:
        out_mp4 = os.path.join(REVIEW_DIR, f"mock_autoedit_{name}.mp4")
        with tempfile.TemporaryDirectory() as tmp:
            clip_paths = []
            prev_frame = 0
            for i in range(len(bounds) - 1):
                end_frame = max(prev_frame + 1, int(round(bounds[i + 1] * out_fps)))
                start_sec = prev_frame / out_fps
                dur_sec = (end_frame - prev_frame) / out_fps
                c_path = os.path.join(tmp, f"clip_{i}.mp4")
                subprocess.run(
                    [
                        FFMPEG_EXE, "-y",
                        "-ss", f"{start_sec:.4f}", "-i", src_mp4,
                        "-t", f"{dur_sec:.4f}",
                        "-an", "-r", str(out_fps),
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
                        c_path,
                    ],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
                )
                clip_paths.append(c_path)
                prev_frame = end_frame

            list_txt = os.path.join(tmp, "concat.txt")
            with open(list_txt, "w", encoding="utf-8") as f:
                for cp in clip_paths:
                    f.write(f"file '{cp.replace(os.sep, '/')}'\n")

            subprocess.run(
                [
                    FFMPEG_EXE, "-y",
                    "-f", "concat", "-safe", "0", "-i", list_txt,
                    "-i", src_mp4,
                    "-map", "0:v:0", "-map", "1:a:0",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-shortest",
                    out_mp4,
                ],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
            )

        cap = cv2.VideoCapture(out_mp4)
        out_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        actual_fps = cap.get(cv2.CAP_PROP_FPS) or out_fps
        cap.release()
        actual_dur = round(out_frames / actual_fps, 4)
        drift_sec = round(abs(actual_dur - src_dur), 4)
        pilot_reports.append({
            "pilot": name,
            "lookCount": len(bounds) - 1,
            "sourceDurationSec": src_dur,
            "outputDurationSec": actual_dur,
            "outputFrames": out_frames,
            "outputFps": round(actual_fps, 2),
            "durationDriftSec": drift_sec,
            "withinOneFrame": drift_sec <= (1.0 / out_fps + 0.005),
            "outputMp4": out_mp4,
        })
        print("MOCK PILOT:", pilot_reports[-1])

    with open(os.path.join(REVIEW_DIR, "mock_autoedit_sync_report.json"), "w", encoding="utf-8") as f:
        json.dump(pilot_reports, f, indent=2)
    return pilot_reports


def build_docx_and_zip(reports, visual_paths, xu_preview_path):
    doc = Document()
    for s in doc.sections:
        s.top_margin = Inches(0.5)
        s.bottom_margin = Inches(0.5)
        s.left_margin = Inches(0.5)
        s.right_margin = Inches(0.5)

    t = doc.add_heading("Phase 2B — Skeleton, Hand Landmarks & Motion Anchor Visual Review", level=0)
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    doc.add_paragraph(
        "Tài liệu tổng hợp ảnh kiểm chứng trực quan từ MediaPipe Pose/Hand/Face Landmarker 1.5.0 trên 3 video TikTok Dance gốc. Ảnh được nhúng trực tiếp trong DOCX."
    )

    # Summary table of extraction metrics
    doc.add_heading("1. Bảng tổng hợp chất lượng tracking 3 video gốc", level=1)
    tbl = doc.add_table(rows=1, cols=8)
    hdr = tbl.rows[0].cells
    for i, col_name in enumerate(["Trend", "Frames", "Body %", "L-Hand %", "R-Hand %", "Face %", "ID Switch", "Jitter (raw->sm)"]):
        hdr[i].text = col_name
    for r in reports:
        row = tbl.add_row().cells
        row[0].text = r["trendId"]
        row[1].text = str(r["totalDecodedFrames"])
        row[2].text = f"{r['bodyCoveragePct']}%"
        row[3].text = f"{r['leftHandCoveragePct']}%"
        row[4].text = f"{r['rightHandCoveragePct']}%"
        row[5].text = f"{r['faceCoveragePct']}%"
        row[6].text = str(r["primaryDancerIdentitySwitches"])
        row[7].text = f"{r['rawWristJitterNorm']:.4f} -> {r['smoothedWristJitterNorm']:.4f}"

    for spec, (body_p, hand_p, anchor_p) in zip(TRENDS, visual_paths):
        doc.add_page_break()
        doc.add_heading(f"{spec['title']} — Body Skeleton Overlay", level=1)
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(body_p, height=Inches(8.8))

        doc.add_page_break()
        doc.add_heading(f"{spec['title']} — Hand Landmarks & Transition Motion Anchors", level=1)
        p2 = doc.add_paragraph()
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p2.add_run().add_picture(hand_p, width=Inches(7.2))
        p3 = doc.add_paragraph()
        p3.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p3.add_run().add_picture(anchor_p, width=Inches(7.2))

    if xu_preview_path and os.path.exists(xu_preview_path):
        doc.add_page_break()
        doc.add_heading("Xu Pose Retargeting Preview (3-Column Comparison)", level=1)
        px = doc.add_paragraph()
        px.alignment = WD_ALIGN_PARAGRAPH.CENTER
        px.add_run().add_picture(xu_preview_path, height=Inches(8.5))

    docx_path = os.path.join(REVIEW_DIR, "Phase2B_Skeleton_Visual_Review.docx")
    doc.save(docx_path)
    print("WROTE DOCX:", docx_path, os.path.getsize(docx_path))

    zip_path = os.path.join(REVIEW_DIR, "Phase2B_Skeleton_Review_Assets.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for fn in os.listdir(REVIEW_DIR):
            if fn.endswith(".zip"):
                continue
            full = os.path.join(REVIEW_DIR, fn)
            if os.path.isfile(full):
                zf.write(full, arcname=fn)
    print("WROTE ZIP:", zip_path, os.path.getsize(zip_path))


if __name__ == "__main__":
    all_reports = []
    all_frames = {}
    visual_paths = []
    for spec in TRENDS:
        rep, frames_data, fps = extract_trend(spec)
        all_reports.append(rep)
        all_frames[spec["trendId"]] = frames_data
        vp = generate_visuals_for_trend(spec, frames_data, fps)
        visual_paths.append(vp)

    xu_prev = generate_xu_retargeting_preview(all_frames)
    run_mock_auto_edit_pilots()
    build_docx_and_zip(all_reports, visual_paths, xu_prev)
    print("\n=== ALL PHASE 2B.1 VISUALS & PHASE 2D MOCK PILOTS COMPLETE ===")

