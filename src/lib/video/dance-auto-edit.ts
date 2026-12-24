import type {
  DanceCampaignPlan,
  DanceRenderClip,
} from "@/lib/ai/choreography-planner";

// ============================================================================
// Phase 2D — Master Audio & Frame-Quantized Dance Auto-Edit Timeline Builder
// Strictly obeys DanceCampaignPlan:
//  - Uses exact renderClipId & outfitId in chronological master order
//  - Trims each clip to [trimInSec, trimOutSec] (exact usedDurationSec)
//  - 1.0x speed, hard cuts only (no crossfades, no Paper-Doll 1.4s cuts)
//  - Single master audio track throughout (strips all Veo clip audio)
//  - Quantizes cuts to output FPS grid without cumulative rounding drift
// ============================================================================

export interface ProvidedRenderClipMedia {
  clipId: string;
  lookId: string;
  outfitId: string;
  mediaUrl: string;
  measuredDurationSec: number;
  sourceFps?: number;
}

export interface QuantizedDanceEditClip {
  clipId: string;
  lookId: string;
  outfitId: string;
  mediaUrl: string;
  /** Exact trim window in local clip time (seconds) */
  trimInSec: number;
  trimOutSec: number;
  /** Quantized display window on output master timeline */
  outputStartSec: number;
  outputEndSec: number;
  outputDurationSec: number;
  outputStartFrame: number;
  outputEndFrame: number;
  outputFrameCount: number;
  /** Always 1.0x for Dance Trend */
  playbackSpeed: 1;
  /** Always hard cut between looks/clips */
  transitionAfter: "cut" | "none";
  /** Always mute Veo clip audio */
  stripClipAudio: true;
}

export interface DanceMasterAudioSpec {
  audioUrl: string;
  /** Offset into master audio (applied ONCE, never double-applied) */
  audioStartOffsetSec: number;
  musicStartSec: number;
  targetDurationSec: number;
  sourceBpm: number;
  preserveOriginalTempo: true;
}

export interface DanceAutoEditTimeline {
  planVersion: "2d@v1";
  trendId: string;
  outputFps: number;
  sourceDurationSec: number;
  quantizedTotalDurationSec: number;
  totalOutputFrames: number;
  /** Absolute difference between quantizedTotalDurationSec and sourceDurationSec (must be <= 1 output frame) */
  durationDriftSec: number;
  clips: readonly QuantizedDanceEditClip[];
  masterAudio: DanceMasterAudioSpec;
}

export interface DanceAutoEditValidationError {
  code:
    | "MISSING_CLIPS"
    | "DUPLICATE_CLIP_ID"
    | "CLIP_OUTFIT_MISMATCH"
    | "CLIP_TOO_SHORT"
    | "MISSING_MASTER_AUDIO"
    | "INVALID_SOURCE_DURATION"
    | "FRAME_DRIFT_EXCEEDED";
  clipId?: string;
  message: string;
}

export interface DanceAutoEditBuildResult {
  ok: boolean;
  timeline: DanceAutoEditTimeline | null;
  errors: readonly DanceAutoEditValidationError[];
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Validates all required render clips & master audio against `DanceCampaignPlan`,
 * then builds a frame-accurate, drift-free `DanceAutoEditTimeline` (zero silent fallback).
 */
export function buildDanceAutoEditTimeline(params: {
  plan: DanceCampaignPlan;
  providedClips: readonly ProvidedRenderClipMedia[];
  masterAudioUrl: string | null | undefined;
  /** Offset in master audio file corresponding to t=0.000s of source choreography (default 0) */
  masterAudioOffsetSec?: number;
  musicStartSec?: number;
  outputFps?: number;
}): DanceAutoEditBuildResult {
  const {
    plan,
    providedClips,
    masterAudioUrl,
    masterAudioOffsetSec = 0,
    musicStartSec = 0,
    outputFps = 30,
  } = params;

  const errors: DanceAutoEditValidationError[] = [];

  if (!Number.isFinite(plan.sourceDurationSec) || plan.sourceDurationSec <= 0) {
    errors.push({
      code: "INVALID_SOURCE_DURATION",
      message: `Invalid sourceDurationSec: ${plan.sourceDurationSec}`,
    });
  }

  if (!masterAudioUrl || !masterAudioUrl.trim()) {
    errors.push({
      code: "MISSING_MASTER_AUDIO",
      message: "Thiếu masterAudioUrl cho chiến dịch TikTok Dance Trend.",
    });
  }

  // Check duplicate clip IDs in providedClips
  const mediaById = new Map<string, ProvidedRenderClipMedia>();
  for (const m of providedClips) {
    if (mediaById.has(m.clipId)) {
      errors.push({
        code: "DUPLICATE_CLIP_ID",
        clipId: m.clipId,
        message: `Trùng clipId "${m.clipId}" trong danh sách render clips đầu vào.`,
      });
    } else {
      mediaById.set(m.clipId, m);
    }
  }

  // Flatten expected render clips in strict chronological master order
  const expectedClips: DanceRenderClip[] = [];
  for (const look of plan.looks) {
    for (const rc of look.renderClips) {
      expectedClips.push(rc);
    }
  }

  for (const rc of expectedClips) {
    const media = mediaById.get(rc.clipId);
    if (!media || !media.mediaUrl?.trim()) {
      errors.push({
        code: "MISSING_CLIPS",
        clipId: rc.clipId,
        message: `Thiếu file video render cho clip "${rc.clipId}" (${rc.lookId}, outfit ${rc.outfitId}).`,
      });
      continue;
    }
    if (media.outfitId && media.outfitId !== rc.outfitId) {
      errors.push({
        code: "CLIP_OUTFIT_MISMATCH",
        clipId: rc.clipId,
        message: `Clip "${rc.clipId}" gắn outfit "${media.outfitId}" nhưng plan yêu cầu "${rc.outfitId}".`,
      });
    }
    if (media.measuredDurationSec + 0.04 < rc.trimOutSec) {
      errors.push({
        code: "CLIP_TOO_SHORT",
        clipId: rc.clipId,
        message: `Clip "${rc.clipId}" dài ${media.measuredDurationSec.toFixed(2)}s < trimOutSec yêu cầu ${rc.trimOutSec.toFixed(2)}s.`,
      });
    }
  }

  if (errors.length > 0) {
    return { ok: false, timeline: null, errors: Object.freeze(errors) };
  }

  // Quantize cut boundaries on the GLOBAL output frame timeline to prevent cumulative rounding drift!
  const quantizedClips: QuantizedDanceEditClip[] = [];
  let prevEndFrame = 0;

  for (let i = 0; i < expectedClips.length; i++) {
    const rc = expectedClips[i];
    const media = mediaById.get(rc.clipId)!;
    const isLast = i === expectedClips.length - 1;

    const startFrame = prevEndFrame;
    const endFrame = Math.max(
      startFrame + 1,
      Math.round(rc.sourceEndSec * outputFps)
    );
    const frameCount = endFrame - startFrame;
    const outputStartSec = round4(startFrame / outputFps);
    const outputEndSec = round4(endFrame / outputFps);
    const outputDurationSec = round4(frameCount / outputFps);

    // Adjust trimOut slightly (<= 0.5 frame) to match exact quantized output duration
    const trimInSec = round4(rc.trimInSec);
    const trimOutSec = round4(
      Math.min(media.measuredDurationSec, trimInSec + outputDurationSec)
    );

    quantizedClips.push({
      clipId: rc.clipId,
      lookId: rc.lookId,
      outfitId: rc.outfitId,
      mediaUrl: media.mediaUrl,
      trimInSec,
      trimOutSec,
      outputStartSec,
      outputEndSec,
      outputDurationSec,
      outputStartFrame: startFrame,
      outputEndFrame: endFrame,
      outputFrameCount: frameCount,
      playbackSpeed: 1,
      transitionAfter: isLast ? "none" : "cut",
      stripClipAudio: true,
    });

    prevEndFrame = endFrame;
  }

  const totalOutputFrames = prevEndFrame;
  const quantizedTotalDurationSec = round4(totalOutputFrames / outputFps);
  const durationDriftSec = round4(
    Math.abs(quantizedTotalDurationSec - plan.sourceDurationSec)
  );
  const maxAllowedDriftSec = round4(1 / outputFps + 0.001);

  if (durationDriftSec > maxAllowedDriftSec) {
    errors.push({
      code: "FRAME_DRIFT_EXCEEDED",
      message: `Output duration drift ${durationDriftSec}s exceeds 1 frame (${maxAllowedDriftSec}s at ${outputFps} FPS).`,
    });
    return { ok: false, timeline: null, errors: Object.freeze(errors) };
  }

  return {
    ok: true,
    timeline: {
      planVersion: "2d@v1",
      trendId: plan.trendId,
      outputFps,
      sourceDurationSec: plan.sourceDurationSec,
      quantizedTotalDurationSec,
      totalOutputFrames,
      durationDriftSec,
      clips: Object.freeze(quantizedClips),
      masterAudio: {
        audioUrl: masterAudioUrl!.trim(),
        audioStartOffsetSec: Math.max(0, masterAudioOffsetSec),
        musicStartSec: Math.max(0, musicStartSec),
        targetDurationSec: quantizedTotalDurationSec,
        sourceBpm: plan.sourceBpm,
        preserveOriginalTempo: true,
      },
    },
    errors: Object.freeze([]),
  };
}

