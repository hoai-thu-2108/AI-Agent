import assert from "node:assert/strict";
import {
  REALISM_GROUP_WEIGHTS,
  buildLocalRealismPatch,
  computeBriefVersion,
  computeRealismScoreFromGroups,
  computeSceneFingerprint,
  evaluateBriefRealism,
  evaluateSceneRealism,
  stripNegatedAndQuotedSegments,
  type EvaluateSceneRealismContext,
  type RealismGroupKey,
  type RealismGroupResult,
} from "../src/lib/ai/skills/human-realism-critic.skill";
import { extractSceneOpeningMotionContext } from "../src/lib/ai/skills/human-realism.skill";
import {
  checkSceneMediaLock,
  sanitizeAllowedScenePatch,
} from "../src/lib/db/optimistic-jsonb";
import { normalizeImageMotionReadiness } from "../src/lib/ai/video-producer";
import type {
  LookbookCampaignConfig,
  RealismFinding,
  VideoBriefScene,
} from "../src/types/agent";

function baseScene(overrides: Partial<VideoBriefScene> = {}): VideoBriefScene {
  return {
    sceneNumber: 1,
    title: "Look 1",
    durationSec: 4,
    recommendedClipSec: 4,
    shotType: "Full-body 9:16",
    cameraMovement: "Static locked tripod",
    actionDescription: "Shift weight onto supporting leg and adjust bag strap",
    expressionAndGaze: "Glance at bag strap then meet camera softly",
    microActions: ["Shift weight onto right leg"],
    speakingMode: "silent_broll",
    voice: "",
    onScreenText: "Look 1",
    imagePrompt: "Full-body 9:16 photo of Xu standing on locked floor",
    veoVideoPrompt:
      "0-1.5s: Standing with weight on right leg, looks down at bag strap. 1.5-3.0s: Touches strap lightly then relaxes. 3.0-4.0s: Settles into balanced stance with gentle expression.",
    motionPlan: {
      version: 4,
      intent: "Show bag & fit",
      primaryAction: "Weight shift and strap touch",
      startingPose: "Grounded contrapposto stance",
      startEvidence: "planned",
      settleState: "Balanced stance",
      phases: [
        { startSec: 0, endSec: 1.5, action: "Weight shift" },
        { startSec: 1.5, endSec: 3.0, action: "Strap touch" },
        { startSec: 3.0, endSec: 4.0, action: "Settle" },
      ],
    },
    ...overrides,
  };
}

const rawCtx: EvaluateSceneRealismContext = {
  useRawScenePromptOnly: true,
  deliveryMode: "visual_music_only",
};

const results: Array<{ id: string; status: "PASS" | "FAIL"; detail: string }> = [];
function test(id: string, fn: () => string) {
  try {
    const detail = fn();
    results.push({ id, status: "PASS", detail });
  } catch (err) {
    results.push({
      id,
      status: "FAIL",
      detail: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

// T13: HR01-HR12 Positive + Negative/Exempt Matrix
test("T13 HR01-HR12 Pos+Neg", () => {
  // HR01: constant smile vs motivated smile + soften
  const hr01Pos = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt:
        "0-1.5s: Smiling wide at camera. 1.5-3.0s: Keeps smiling continuously while touching skirt. 3.0-4.0s: Constant smile holds.",
    }),
    rawCtx
  );
  assert.ok(hr01Pos.findings.some((f) => f.code === "HR01"));
  const hr01Neg = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt:
        "0-1.5s: Brief genuine smile meeting camera. 1.5-3.0s: Smile softens as she inspects fabric. 3.0-4.0s: Relaxed neutral settle.",
    }),
    rawCtx
  );
  assert.ok(!hr01Neg.findings.some((f) => f.code === "HR01"));

  // HR02: closed-lip mode with open-tooth smile vs negated "NO open-tooth grin"
  const hr02Pos = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt:
        "0-2s: Keeps lips closed with an open-tooth smile toward lens.",
    }),
    { ...rawCtx, deliveryMode: "voiceover_broll" }
  );
  assert.ok(hr02Pos.findings.some((f) => f.code === "HR02" && f.severity === "error"));
  const hr02Neg = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt:
        "0-2s: Keeps lips naturally closed and relaxed (strictly NO open-tooth grin, NO talking). 2-4s: Looks down at cuff.",
    }),
    { ...rawCtx, deliveryMode: "voiceover_broll" }
  );
  assert.ok(!hr02Neg.findings.some((f) => f.code === "HR02"));

  // HR03: overloaded actions vs ref-41 mandatory beat exemption
  const hr03Pos = evaluateSceneRealism(
    baseScene({
      actionDescription: "Walk forward, then touch hat, then flip hair, then wave hand, then wink",
      microActions: ["Adjust sunglasses", "Tuck hair", "Pop hip"],
    }),
    rawCtx
  );
  assert.ok(hr03Pos.findings.some((f) => f.code === "HR03"));
  const ref41Cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "indoor_haul_detail",
    blueprintVersion: "ref-41@v1",
    hookTheme: "color_pairing",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "template_clone",
    wardrobeItemIds: [101, 102],
  };
  const hr03Exempt = evaluateSceneRealism(
    baseScene({
      durationSec: 8,
      recommendedClipSec: 8,
      actionDescription: "Chic stance, then 360 turn hair flip, then step closer, then detail touch",
      microActions: ["Adjust sunglasses", "Pop hip", "Brush button"],
    }),
    { ...rawCtx, lookbookConfig: ref41Cfg }
  );
  assert.ok(!hr03Exempt.findings.some((f) => f.code === "HR03"));

  // HR04: image QA contradiction vs matching pose
  const hr04Pos = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt: "0-1.5s: Stands with both feet grounded calmly.",
    }),
    {
      ...rawCtx,
      imageMotionReadiness: {
        readyForVideo: false,
        summaryVi: "Chân phải đang nhấc",
        observedPose: "Standing on left leg",
        observedFeet: "Right foot lifted slightly off floor",
        checks: {},
      },
    }
  );
  assert.ok(hr04Pos.findings.some((f) => f.code === "HR04" && f.severity === "error"));
  const hr04Neg = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt: "0-1.5s: Lowers lifted right foot onto floor then shifts weight.",
    }),
    {
      ...rawCtx,
      imageMotionReadiness: {
        readyForVideo: true,
        summaryVi: "Sẵn sàng",
        observedPose: "Standing",
        observedFeet: "Right foot lifted slightly off floor",
        checks: {},
      },
    }
  );
  assert.ok(!hr04Neg.findings.some((f) => f.code === "HR04"));

  // HR05: full-body walk without weight transfer vs chest-up N/A exemption
  const hr05Pos = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt: "0-2s: Walks forward across the room and pivots toward camera. 2-4s: Stops.",
    }),
    rawCtx
  );
  assert.ok(hr05Pos.findings.some((f) => f.code === "HR05"));
  const hr05ChestExempt = evaluateSceneRealism(
    baseScene({
      shotType: "Medium close-up (chest-up)",
      imagePrompt: "Vertical 9:16 eye-level medium close-up (chest-up framing)",
      veoVideoPrompt: "0-2s: Subtle shoulder pivot while speaking. 2-4s: Settles.",
    }),
    rawCtx
  );
  assert.ok(!hr05ChestExempt.findings.some((f) => f.code === "HR05"));
  assert.equal(
    hr05ChestExempt.groups.find((g) => g.key === "physics")?.status,
    "not_applicable"
  );

  // HR06: adjacent scene repetition vs template_clone exemption
  const s1 = baseScene({ sceneNumber: 1, actionDescription: "Look down at hem then smile at camera", expressionAndGaze: "Glance hem then smile" });
  const s2 = baseScene({ sceneNumber: 2, actionDescription: "Look down at hem then smile at camera", expressionAndGaze: "Glance hem then smile" });
  const hr06Pos = evaluateSceneRealism(s2, { ...rawCtx, adjacentScene: s1, actingMode: "expressive_anti_ai" });
  assert.ok(hr06Pos.findings.some((f) => f.code === "HR06"));
  const hr06Exempt = evaluateSceneRealism(s2, { ...rawCtx, adjacentScene: s1, actingMode: "template_clone" });
  assert.ok(!hr06Exempt.findings.some((f) => f.code === "HR06"));

  // HR07: anatomical muscle scripting vs negated phrase
  const hr07Pos = evaluateSceneRealism(
    baseScene({ veoVideoPrompt: "0-2s: Lip corners lift first followed by cheeks." }),
    rawCtx
  );
  assert.ok(hr07Pos.findings.some((f) => f.code === "HR07" && f.severity === "error"));
  const hr07Neg = evaluateSceneRealism(
    baseScene({ veoVideoPrompt: "0-2s: Natural smile (ZERO lip corners lift first)." }),
    rawCtx
  );
  assert.ok(!hr07Neg.findings.some((f) => f.code === "HR07"));

  // HR08: locked tripod with handheld shake vs clean tripod
  const hr08Pos = evaluateSceneRealism(
    baseScene({
      cameraAxisEnum: "static_tripod_locked",
      veoVideoPrompt: "0-2s: Handheld micro-shake pan following her step.",
    }),
    rawCtx
  );
  assert.ok(hr08Pos.findings.some((f) => f.code === "HR08" && f.severity === "error"));
  const hr08Neg = evaluateSceneRealism(
    baseScene({
      cameraAxisEnum: "static_tripod_locked",
      veoVideoPrompt: "0-2s: Static tripod locked, weight shift onto right leg. 2-4s: Settle.",
    }),
    rawCtx
  );
  assert.ok(!hr08Neg.findings.some((f) => f.code === "HR08"));

  // HR09: rapid pose switching without settle vs explicit settle
  const hr09Pos = evaluateSceneRealism(
    baseScene({
      veoVideoPrompt: "0-1s: Turns left.\n1-2s: Jumps to hip pop.\n2-3s: Spins right.\n3-4s: Waves fast.",
      motionPlan: {
        version: 4,
        intent: "Showcase",
        primaryAction: "Spin",
        startingPose: "Standing",
        startEvidence: "planned",
        settleState: "",
        phases: [
          { startSec: 0, endSec: 1.5, action: "Turn left" },
          { startSec: 1.5, endSec: 4, action: "Spin right" },
        ],
      },
    }),
    rawCtx
  );
  assert.ok(hr09Pos.findings.some((f) => f.code === "HR09"));
  const hr09Neg = evaluateSceneRealism(baseScene(), rawCtx);
  assert.ok(!hr09Neg.findings.some((f) => f.code === "HR09"));

  // HR10: over-rigid hair/fabric freeze vs valid hemline lock
  const hr10Pos = evaluateSceneRealism(
    baseScene({ veoVideoPrompt: "0-2s: Freeze every hair strand and keep rigid motionless fabric folds." }),
    rawCtx
  );
  assert.ok(hr10Pos.findings.some((f) => f.code === "HR10"));
  const hr10Neg = evaluateSceneRealism(
    baseScene({ veoVideoPrompt: "0-2s: Keep hemline length 100% locked while skirt fabric sways naturally." }),
    rawCtx
  );
  assert.ok(!hr10Neg.findings.some((f) => f.code === "HR10"));

  // HR11: impossible single-hand dual task on arm_bundle intro vs dedicated carrying arm
  const hr11Pos = evaluateSceneRealism(
    baseScene({
      sceneRole: "intro_bundle",
      veoVideoPrompt: "0-2s: Carrying forearm also tucks hair behind ear while holding bundle.",
    }),
    rawCtx
  );
  assert.ok(hr11Pos.findings.some((f) => f.code === "HR11" && f.severity === "error"));
  const hr11Neg = evaluateSceneRealism(
    baseScene({
      sceneRole: "intro_bundle",
      veoVideoPrompt: "0-2s: Carrying forearm holds bundle steadily; ONLY the free arm sweeps outward.",
    }),
    rawCtx
  );
  assert.ok(!hr11Neg.findings.some((f) => f.code === "HR11"));

  // HR12: timeline exceeds clipSec vs clamped timeline
  const hr12Pos = evaluateSceneRealism(
    baseScene({
      durationSec: 4,
      recommendedClipSec: 4,
      veoVideoPrompt: "0-2s: Step.\n2-6s: Turn.\n6-8s: Hold.",
    }),
    rawCtx
  );
  assert.ok(hr12Pos.findings.some((f) => f.code === "HR12" && f.severity === "error"));
  const hr12Neg = evaluateSceneRealism(baseScene(), rawCtx);
  assert.ok(!hr12Neg.findings.some((f) => f.code === "HR12"));

  // Strip helper check
  assert.ok(!stripNegatedAndQuotedSegments("Keep lips closed (ZERO open-tooth grin)").includes("open-tooth"));
  return "All 12 HR01-HR12 positive and negative/exempt/negated assertions PASS";
});

// T14: Scene fingerprint & concurrent isolation
test("T14 Fingerprint & Isolation", () => {
  const s1 = baseScene({ sceneNumber: 1 });
  const fp1 = computeSceneFingerprint(s1);
  const s1Edited = { ...s1, veoVideoPrompt: "0-4s: Edited manually." };
  const fp2 = computeSceneFingerprint(s1Edited);
  assert.notEqual(fp1, fp2);
  assert.equal(computeSceneFingerprint(s1), fp1);
  return "computeSceneFingerprint deterministic and detects stale edits cleanly";
});

// T15: Missing/Partial Vision Readiness normalization (no fake scores)
test("T15 MotionReadiness Fallback", () => {
  assert.equal(normalizeImageMotionReadiness(null), null);
  assert.equal(normalizeImageMotionReadiness(undefined), null);
  assert.equal(normalizeImageMotionReadiness({}), null);
  const partial = normalizeImageMotionReadiness({
    observedPose: "Standing weight on left leg",
    checks: {
      footGroundContact: { status: "occluded", evidence: "Feet cropped at bottom" },
    },
  });
  assert.ok(partial !== null);
  assert.equal(partial!.checks.footGroundContact?.status, "occluded");
  assert.equal(partial!.readyForVideo, true);
  return "normalizeImageMotionReadiness returns null on empty/missing and normalizes partial payload safely";
});

// T23: Local preview diff -> Cancel/Apply/Determinism
test("T23 Local Diff & Determinism", () => {
  const dirty = baseScene({
    veoVideoPrompt:
      "0-2s: Lip corners lift first followed by cheeks with open-tooth smile.\n2-4s: Handheld micro-shake pan.",
    cameraAxisEnum: "static_tripod_locked",
    cameraMovement: "Handheld pan",
  });
  const snapshotBefore = JSON.stringify(dirty);
  const eval1 = evaluateBriefRealism([dirty], { ...rawCtx, deliveryMode: "voiceover_broll" });
  const eval2 = evaluateBriefRealism([dirty], { ...rawCtx, deliveryMode: "voiceover_broll" });
  assert.deepEqual(eval1, eval2, "Critic must be 100% deterministic across repeated runs");

  const diff = buildLocalRealismPatch(dirty, { ...rawCtx, deliveryMode: "voiceover_broll" });
  assert.equal(JSON.stringify(dirty), snapshotBefore, "buildLocalRealismPatch must never mutate input");
  assert.equal(diff.hasChanges, true);
  assert.ok(!/lip\s+corners?\s+lift\s+first/i.test(diff.after.veoVideoPrompt));
  assert.ok(!/open-tooth\s+smile/i.test(diff.after.veoVideoPrompt));
  assert.equal(diff.after.cameraMovement, "Static locked tripod");
  return "Critic determinism, non-mutating Cancel safety, and local diff patcher verified";
});

// T25: Exact scoring math & boundary contract
test("T25 Scoring Math & Boundaries", () => {
  // 1) Missing prompt & plan -> insufficient_data
  const missingEval = evaluateSceneRealism(
    baseScene({ veoVideoPrompt: "", motionPlan: null }),
    rawCtx
  );
  assert.equal(missingEval.status, "insufficient_data");
  assert.equal(missingEval.score, null);

  // 2) All not_applicable -> insufficient_data
  const allNaGroups: RealismGroupResult[] = (Object.keys(REALISM_GROUP_WEIGHTS) as RealismGroupKey[]).map(
    (key) => ({
      key,
      labelVi: key,
      weight: REALISM_GROUP_WEIGHTS[key],
      status: "not_applicable",
      earnedPoints: 0,
      findingCodes: [],
    })
  );
  assert.equal(computeRealismScoreFromGroups(allNaGroups).status, "insufficient_data");

  // 3) Exactly 50% evaluated (<= 50% threshold) -> insufficient_data
  const halfEvalGroups: RealismGroupResult[] = (Object.keys(REALISM_GROUP_WEIGHTS) as RealismGroupKey[]).map(
    (key) => {
      const w = REALISM_GROUP_WEIGHTS[key];
      const evalFlag = ["startingPose", "physics", "expression"].includes(key); // 15+20+15 = 50%
      return {
        key,
        labelVi: key,
        weight: w,
        status: evalFlag ? "evaluated" : "unevaluated",
        earnedPoints: evalFlag ? w : 0,
        findingCodes: [],
      };
    }
  );
  assert.equal(computeRealismScoreFromGroups(halfEvalGroups).status, "insufficient_data");

  // 4) Unrounded 89.5 -> "review" (75 <= score < 90)
  const boundaryGroups: RealismGroupResult[] = (Object.keys(REALISM_GROUP_WEIGHTS) as RealismGroupKey[]).map(
    (key) => {
      const w = REALISM_GROUP_WEIGHTS[key];
      // Make camera(5) + environment(5) + consistency(5) + gaze(6) => wait: 100 applicable, lose 10.5?
      // Better: startingPose(15), physics(20), expression(15), gaze(10), density(15), inertia(10), environment(5), camera(5), consistency(5)
      // If 89.5 earned out of 100: e.g. 1 group with earnedPoints adjusted
      return {
        key,
        labelVi: key,
        weight: w,
        status: "evaluated",
        earnedPoints: key === "expression" ? 4.5 : w, // 100 - 10.5 = 89.5
        findingCodes: [],
      };
    }
  );
  const res895 = computeRealismScoreFromGroups(boundaryGroups);
  assert.equal(res895.score, 89.5);
  assert.equal(res895.band, "review");

  // 5) Exact plan example: 100 applicable, 20-pt physics warning (10 earned), 5-pt consistency error (0 earned) -> 85 + hardError
  const hardErr: RealismFinding = {
    code: "HR02",
    severity: "error",
    evidence: "Conflict",
    suggestionVi: "Fix",
    source: "prompt",
  };
  const exampleGroups: RealismGroupResult[] = (Object.keys(REALISM_GROUP_WEIGHTS) as RealismGroupKey[]).map(
    (key) => {
      const w = REALISM_GROUP_WEIGHTS[key];
      const earnedPoints =
        key === "physics" ? w * 0.5 : key === "consistency" ? 0 : w;
      return {
        key,
        labelVi: key,
        weight: w,
        status: "evaluated",
        severity: key === "physics" ? "warning" : key === "consistency" ? "error" : "pass",
        earnedPoints,
        findingCodes: [],
      };
    }
  );
  const res85 = computeRealismScoreFromGroups(exampleGroups, [hardErr]);
  assert.equal(res85.score, 85);
  assert.equal(res85.band, "review");
  assert.equal(res85.hardErrors.length, 1);

  return "All T25 scoring math boundaries (insufficient_data, <=50%, 89.5 review, 85 + independent hardError) PASS";
});

// R03: Separate startingPose vs 0s opening timeline action + center-frame walk-in conflict + close-up occluded feet
test("R03 Image QA Opening Motion & Occluded Feet", () => {
  // 1) Separate startingPose vs 0s opening timeline action extraction
  const walkInScene = baseScene({
    shotType: "Full-body 9:16",
    actionDescription: "Pause in center frame to showcase coat",
    motionPlan: {
      version: 4,
      intent: "Showcase coat",
      primaryAction: "Pause in center frame",
      startingPose: "Standing centered in room with relaxed shoulders",
      startEvidence: "planned",
      settleState: "Calm balanced stance",
      phases: [
        { startSec: 0, endSec: 1.5, action: "Walks into frame from off-screen left doorway" },
        { startSec: 1.5, endSec: 4, action: "Pause and settle" },
      ],
    },
    veoVideoPrompt: "0.0-1.5s: Walks into frame from off-screen left doorway.\n1.5-4.0s: Pauses in center frame.",
  });
  const ctx = extractSceneOpeningMotionContext(walkInScene);
  assert.equal(ctx.plannedStartingPose, "Standing centered in room with relaxed shoulders");
  assert.ok(ctx.plannedOpeningAction?.includes("Walks into frame from off-screen left doorway"));
  assert.equal(ctx.expectsVisibleFeet, true);

  // 2) Center-frame image vs off-screen walk-in opening action -> MUST fail openingMotionFit & readyForVideo=false
  const mismatchReadiness = normalizeImageMotionReadiness(
    {
      readyForVideo: true,
      observedPose: "KOC is already standing in center frame facing camera",
      observedFeet: "Both heels resting on floor",
      checks: {
        openingMotionFit: { status: "pass", evidence: "Standing centered cleanly" },
        footGroundContact: { status: "pass", evidence: "Heels grounded" },
      },
    },
    {
      sceneFraming: ctx.sceneFraming,
      plannedStartingPose: ctx.plannedStartingPose,
      plannedOpeningAction: ctx.plannedOpeningAction,
    }
  );
  assert.ok(mismatchReadiness !== null);
  assert.equal(mismatchReadiness!.readyForVideo, false, "Center-frame image vs off-screen walk-in must fail readiness");
  assert.equal(mismatchReadiness!.checks.openingMotionFit?.status, "fail");
  assert.ok(Boolean(mismatchReadiness!.suggestedMotionAdjustmentVi));

  // 3) Close-up / chest-up framing hiding feet -> NEVER falsely pass footGroundContact
  const closeUpScene = baseScene({ shotType: "Chest-up medium close-up 9:16" });
  const closeUpCtx = extractSceneOpeningMotionContext(closeUpScene);
  assert.equal(closeUpCtx.expectsVisibleFeet, false);
  const closeUpReadiness = normalizeImageMotionReadiness(
    {
      readyForVideo: true,
      observedPose: "Chest-up portrait facing camera",
      checks: {
        footGroundContact: { status: "pass", evidence: "Both feet firmly on floor" },
      },
    },
    {
      sceneFraming: closeUpCtx.sceneFraming,
      plannedStartingPose: closeUpCtx.plannedStartingPose,
      plannedOpeningAction: closeUpCtx.plannedOpeningAction,
    }
  );
  assert.ok(closeUpReadiness !== null);
  assert.notEqual(closeUpReadiness!.checks.footGroundContact?.status, "pass", "Chest-up shot cannot claim visible grounded feet");
  assert.ok(
    closeUpReadiness!.checks.footGroundContact?.status === "not_applicable" ||
      closeUpReadiness!.checks.footGroundContact?.status === "occluded"
  );
  assert.ok(/chưa xác minh|ngoài khung|khuất/i.test(closeUpReadiness!.observedFeet || ""));

  // 4) Full-body shot with occluded feet behind furniture -> status="occluded", never "pass"
  const occludedReadiness = normalizeImageMotionReadiness(
    {
      readyForVideo: true,
      observedPose: "Standing behind sofa table",
      observedFeet: "Feet hidden behind sofa edge",
      checks: {
        footGroundContact: { status: "pass", evidence: "Hidden behind sofa" },
      },
    },
    { sceneFraming: "Full-body 9:16" }
  );
  assert.equal(occludedReadiness!.checks.footGroundContact?.status, "occluded");

  return "R03 separate startingPose/openingAction, center-frame walk-in fail, and close-up/occluded feet guards PASS";
});

// R02 pure helpers: brief version token, whitelisted scenePatch filter, write-time media lock
test("R02 Pure Concurrency Helpers", () => {
  const s1 = baseScene({ sceneNumber: 1 });
  const v1 = computeBriefVersion({ hook3s: "A", scenes: [s1] });
  const v2 = computeBriefVersion({ hook3s: "B", scenes: [s1] });
  assert.notEqual(v1, v2);

  const sanitized = sanitizeAllowedScenePatch({
    sceneNumber: 99,
    sceneRole: "intro_bundle",
    assignedWardrobeItemId: 999,
    title: "Hijacked Title",
    veoVideoPrompt: "0-4s: Safe updated prompt.",
    makeupPresetId: "soft_glam",
  } as Partial<VideoBriefScene>);
  assert.equal("sceneNumber" in sanitized, false);
  assert.equal("sceneRole" in sanitized, false);
  assert.equal("assignedWardrobeItemId" in sanitized, false);
  assert.equal("title" in sanitized, false);
  assert.equal(sanitized.veoVideoPrompt, "0-4s: Safe updated prompt.");
  assert.equal(sanitized.makeupPresetId, "soft_glam");

  assert.equal(
    checkSceneMediaLock(
      { imagesApproved: true, sceneAssets: [], finalMp4Url: null },
      1
    ).locked,
    true
  );
  assert.equal(
    checkSceneMediaLock(
      {
        imagesApproved: false,
        sceneAssets: [{ sceneNumber: 1, status: "done", videoUrl: "https://r2.dev/a.mp4" }],
        finalMp4Url: null,
      },
      1
    ).locked,
    true
  );
  assert.equal(
    checkSceneMediaLock(
      {
        imagesApproved: false,
        sceneAssets: [{ sceneNumber: 1, status: "image_ready", angleImageUrl: "https://r2.dev/a.jpg" }],
        finalMp4Url: null,
      },
      1
    ).locked,
    false
  );

  return "R02 briefVersion, strict scenePatch field allowlist, and write-time media lock PASS";
});

console.log(
  JSON.stringify(
    {
      total: results.length,
      passed: results.filter((r) => r.status === "PASS").length,
      results,
    },
    null,
    2
  )
);
