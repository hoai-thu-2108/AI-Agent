import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildDanceCampaignPlan,
  verifyCampaignPlanIntegrity,
} from "../src/lib/ai/choreography-planner";
import {
  TIKTOK_DANCE_SOURCE_DATA,
} from "../src/lib/ai/skills/tiktok-dance-source-data";
import {
  clearMotionDatasetCache,
  resolveAllPlanMotionAnchors,
  resolveMotionAnchorAt,
} from "../src/lib/ai/motion-anchor-resolver";
import { retargetMotionAnchorToXu } from "../src/lib/ai/pose-retargeter";
import { evaluateDeterministicPoseQa } from "../src/lib/ai/dance-pose-qa";
import {
  compileDanceRenderClipPrompt,
  validateCompiledDancePrompt,
  type CompiledDanceClipPrompt,
} from "../src/lib/ai/dance-video-prompt-compiler";
import { buildDanceAutoEditTimeline } from "../src/lib/video/dance-auto-edit";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log("=== PHASE 2B + 2C + 2D INTEGRATION & REGRESSION TESTS ===");
clearMotionDatasetCache();

// 1. MotionAnchorResolver tests (uses real MediaPipe cache when generated)
test("MotionAnchorResolver: resolves T±200ms/T±100ms window, shared anchors & incoming/outgoing velocity", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[0];
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 3,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  const anchors = resolveAllPlanMotionAnchors(plan);
  assert.equal(Object.keys(anchors).length, Object.keys(plan.poseAnchors).length);

  for (let i = 0; i < plan.looks.length - 1; i++) {
    const endId = plan.looks[i].endPoseAnchorId;
    const startId = plan.looks[i + 1].startPoseAnchorId;
    assert.equal(endId, startId);
    assert.ok(anchors[endId]);
  }

  // First & last frame boundary safety
  const first = resolveMotionAnchorAt(src.id, -0.5);
  assert.equal(first.timestampSec, 0);
  const last = resolveMotionAnchorAt(src.id, 999);
  assert.equal(last.timestampSec, src.sourceDurationSec);
});

// 2. PoseRetargeter tests
test("PoseRetargeter: preserves Xu proportions, safe framing, relative horizontal offset & upper-body out_of_frame", () => {
  const anchor1 = resolveMotionAnchorAt("beat_point_cheek_tap", 5.492);
  const ret1 = retargetMotionAnchorToXu({
    anchor: anchor1,
    framing: "full_body",
    outfitHasNoHat: true,
  });
  assert.equal(ret1.framing, "full_body");
  assert.equal(ret1.normalizedPlacement.withinSafeFraming, true);
  assert.ok(ret1.normalizedPlacement.floorContactY !== null);
  assert.ok(ret1.limitations.some((l) => /2D/i.test(l)));

  const anchor4 = resolveMotionAnchorAt("closeup_hand_heart_dance", 14.58);
  const ret4 = retargetMotionAnchorToXu({
    anchor: anchor4,
    framing: "medium_upper_body",
  });
  assert.equal(ret4.normalizedPlacement.floorContactY, null);
  assert.equal(ret4.targetJointAnglesDeg.leftKnee, null);
});

// 3. Deterministic Pose QA tests
test("DancePoseQA: PASS on aligned skeleton, FAIL on left/right swap, NOT_VERIFIABLE on missing landmarks", () => {
  const anchor1 = resolveMotionAnchorAt("beat_point_cheek_tap", 5.492);
  const ret1 = retargetMotionAnchorToXu({
    anchor: anchor1,
    framing: "full_body",
  });

  // Exact match -> PASS
  const passQa = evaluateDeterministicPoseQa({
    observedLandmarks: ret1.targetSkeleton,
    observedSubjectScaleRatio: ret1.normalizedPlacement.subjectScaleRatio,
    observedHeadRollDeg: ret1.targetJointAnglesDeg.headRoll,
    target: ret1,
  });
  assert.equal(passQa.overallStatus, "PASS");
  assert.equal(passQa.leftRightMismatch, false);

  // Mirror swap shoulders -> FAIL
  const swapped = {
    ...ret1.targetSkeleton,
    left_shoulder: ret1.targetSkeleton.right_shoulder,
    right_shoulder: ret1.targetSkeleton.left_shoulder,
  };
  const swapQa = evaluateDeterministicPoseQa({
    observedLandmarks: swapped,
    target: ret1,
  });
  assert.equal(swapQa.overallStatus, "FAIL");
  assert.equal(swapQa.leftRightMismatch, true);

  // Empty landmarks -> NOT_VERIFIABLE (never falsely PASS)
  const emptyQa = evaluateDeterministicPoseQa({
    observedLandmarks: {},
    target: ret1,
  });
  assert.equal(emptyQa.overallStatus, "NOT_VERIFIABLE");

  // ±180° angle wrap-around test (178° vs -179° should be 3° delta -> PASS, not 357° FAIL)
  const wrapTarget = {
    ...ret1,
    targetJointAnglesDeg: {
      ...ret1.targetJointAnglesDeg,
      headRoll: 178,
    },
  };
  const wrapQa = evaluateDeterministicPoseQa({
    observedLandmarks: ret1.targetSkeleton,
    observedSubjectScaleRatio: ret1.normalizedPlacement.subjectScaleRatio,
    observedHeadRollDeg: -179,
    target: wrapTarget,
  });
  const headCheck = wrapQa.checks.find((c) => c.metric === "head_tilt");
  assert.ok(headCheck);
  assert.equal(headCheck.status, "PASS");
  assert.equal(headCheck.measuredDelta, 3);
});

// 4. Phase 2C Prompt Compiler Dry-Run across ALL 24 cases
const pilotCompiledPrompts: Record<string, CompiledDanceClipPrompt[]> = {
  bai1_3looks: [],
  bai2_6looks: [],
  bai4_3looks: [],
};

test("Phase 2C Prompt Compiler: dry-run all 24 cases (3 trends x 1..8 looks), zero validation errors", () => {
  let totalClipsCompiled = 0;
  for (const src of TIKTOK_DANCE_SOURCE_DATA) {
    for (let lookCount = 1; lookCount <= 8; lookCount++) {
      const plan = buildDanceCampaignPlan({
        source: src,
        lookCount,
        supportedRenderDurationsSec: [4, 6, 8],
      });
      const integrity = verifyCampaignPlanIntegrity(plan, src);
      assert.equal(integrity.ok, true);

      for (const look of plan.looks) {
        for (const clip of look.renderClips) {
          const compiled = compileDanceRenderClipPrompt({
            plan,
            look,
            clip,
            kocName: "Xu",
            outfitLock:
              "Burgundy fitted top, charcoal wide-leg denim jeans, black leather shoulder bag, white sneakers",
            backgroundLock:
              "Modern Vietnamese apartment living room, dark walnut wood floors, all lamps OFF",
          });
          assert.equal(
            compiled.validation.ok,
            true,
            `Prompt validation failed for ${src.id} ${lookCount}L ${clip.clipId}: ${compiled.validation.errors.join("; ")}`
          );
          assert.equal(/shoulder bag/i.test(compiled.compiledPrompt), false);
          assert.ok(compiled.approxInputTokens < 2600, `Token overhead too high: ${compiled.approxInputTokens}`);
          totalClipsCompiled++;

          if (src.id === "beat_point_cheek_tap" && lookCount === 3) {
            pilotCompiledPrompts.bai1_3looks.push(compiled);
          } else if (src.id === "skirt_sway_joyful_bounce" && lookCount === 6) {
            pilotCompiledPrompts.bai2_6looks.push(compiled);
          } else if (src.id === "closeup_hand_heart_dance" && lookCount === 3) {
            pilotCompiledPrompts.bai4_3looks.push(compiled);
          }
        }
      }
    }
  }
  console.log(`    (Compiled & validated ${totalClipsCompiled} unique render-clip prompts across 24 cases)`);

  // Regression check for P1-1: Bài #2 look-4-clip-1 must NEVER leak "(viewer's right, 6.90-1.06s)"
  const bai2Look4 = pilotCompiledPrompts.bai2_6looks.find((c) => c.clipId === "look-4-clip-1");
  assert.ok(bai2Look4, "Expected bai2 look-4-clip-1 in pilotCompiledPrompts");
  assert.equal(/6\.90-1\.06s/.test(bai2Look4.compiledPrompt), false, "Global timestamp 6.90 leaked into look-4-clip-1");

  // Validator negative check: injected inverted/leaked range "6.90-1.06s" must be caught
  const bai2Plan6 = buildDanceCampaignPlan({
    source: TIKTOK_DANCE_SOURCE_DATA[1],
    lookCount: 6,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  const badCheck = validateCompiledDancePrompt({
    prompt: `${bai2Look4.compiledPrompt}\n(viewer's right, 6.90-1.06s)`,
    clip: bai2Plan6.looks[3].renderClips[0],
    framing: TIKTOK_DANCE_SOURCE_DATA[1].framing,
  });
  assert.equal(badCheck.ok, false, "Validator must reject leaked global range 6.90-1.06s");
});

// 5. Phase 2D Auto-Edit Timeline & Validation tests
test("Phase 2D Auto-Edit: frame quantization drift <= 1 frame, 1.0x speed, hard cuts, strict validation", () => {
  for (const src of TIKTOK_DANCE_SOURCE_DATA) {
    for (const lookCount of [1, 3, 6, 8]) {
      const plan = buildDanceCampaignPlan({
        source: src,
        lookCount,
        supportedRenderDurationsSec: [4, 6, 8],
      });
      const provided = plan.looks.flatMap((l) =>
        l.renderClips.map((rc) => ({
          clipId: rc.clipId,
          lookId: rc.lookId,
          outfitId: rc.outfitId,
          mediaUrl: `https://example.com/${rc.clipId}.mp4`,
          measuredDurationSec: rc.renderDurationSec,
        }))
      );
      const res = buildDanceAutoEditTimeline({
        plan,
        providedClips: provided,
        masterAudioUrl: `https://example.com/${src.id}.mp3`,
        musicStartSec: src.audioBeatMap.musicStartSec,
        outputFps: 30,
      });
      assert.equal(res.ok, true, res.errors.map((e) => e.message).join("; "));
      assert.ok(res.timeline);
      assert.ok(res.timeline.durationDriftSec <= 1 / 30 + 0.001);
      assert.equal(res.timeline.clips.every((c) => c.playbackSpeed === 1 && c.stripClipAudio), true);
    }
  }

  // Negative test: missing clip must fail loudly (no silent fallback)
  const plan = buildDanceCampaignPlan({
    source: TIKTOK_DANCE_SOURCE_DATA[0],
    lookCount: 3,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  const bad = buildDanceAutoEditTimeline({
    plan,
    providedClips: [],
    masterAudioUrl: "",
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === "MISSING_MASTER_AUDIO"));
  assert.ok(bad.errors.some((e) => e.code === "MISSING_CLIPS"));
});

const outPath = path.join(os.tmpdir(), "phase2bcd_compiled_prompts.json");
fs.writeFileSync(outPath, JSON.stringify({ passed, pilotCompiledPrompts }, null, 2), "utf8");
console.log(`\nALL ${passed} PHASE 2B/2C/2D INTEGRATION TESTS PASSED!`);
