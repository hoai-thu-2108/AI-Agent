import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildProjectTimelineMap,
  mapFinalTimeToSource,
  mapSourceIntervalToFinal,
  mapSourceTimeToFinal,
} from "../src/lib/video/timeline-mapper";
import {
  mergeAutoDirectorPreviewWithLiveTrims,
  runAutoDirector,
  selectBestWindowFromMotionQa,
} from "../src/lib/ai/auto-director";
import { computeClipVersion } from "../src/lib/ai/video-motion-qa-shared";
import {
  buildFinalEditQaReport,
  detectDuplicateSegmentsFromSamples,
  detectTimelineDuplicateFootage,
  type VisualFrameSample,
} from "../src/lib/video/duplicate-footage-detector";
import {
  computeLocalFileFingerprint,
  createLocalScanRaceGuard,
} from "../src/lib/video/local-duplicate-scanner";
import type { SceneMotionQaReport, VideoBriefScene, SceneAsset } from "../src/types/agent";

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

function makeMotionQa(
  videoUrl: string,
  overrides: Partial<SceneMotionQaReport> = {}
): SceneMotionQaReport {
  return {
    rubricVersion: "motion-qa-v4.1",
    clipVersion: computeClipVersion(videoUrl),
    status: "complete",
    measuredDurationSec: 8,
    summaryVi: "Clip ổn định.",
    attribution: "motion_model",
    attributionNoteVi: "Không lỗi lớn.",
    findings: [],
    recommendedWindow: { startSec: 0.5, endSec: 5.5 },
    checkedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeSyntheticFrame(
  timeSec: number,
  patternSeed: number,
  opts?: { meanLuma?: number; bgSeed?: number }
): VisualFrameSample {
  const bgSeed = opts?.bgSeed ?? 0.45;
  const fullDesc: number[] = [];
  const centerDesc: number[] = [];
  for (let i = 0; i < 64; i++) {
    const bgVal = 0.35 + 0.25 * Math.sin(i * 0.4 + bgSeed);
    const subjVal = 0.5 + 0.45 * Math.sin(i * 0.7 + patternSeed * 1.9);
    fullDesc.push(Math.max(0, Math.min(1, 0.7 * bgVal + 0.3 * subjVal)));
    centerDesc.push(Math.max(0, Math.min(1, subjVal)));
  }
  return {
    timeSec,
    meanLuma: opts?.meanLuma ?? 128,
    fullDesc,
    centerDesc,
    motionEnergy: 0.05,
  };
}

async function main() {
  // -------------------------------------------------------------------------
  // T16: Final-edit timeline mapping (trim, speed, freeze, reverse, boomerang, loop, xfade)
  // -------------------------------------------------------------------------
  await test("T16.1 Constant speed + trim + xfade overlap mapping & reverse mapping", () => {
    const timeline = buildProjectTimelineMap({
      scenes: [
        {
          sceneNumber: 1,
          sourceClipId: "https://r2.test/sc1.mp4",
          rawDurationSec: 8,
          trimStartSec: 1.0,
          trimDurationSec: 4.0, // source [1.0, 5.0]
          speed: 1.0,
          speedProfile: "normal",
        },
        {
          sceneNumber: 2,
          sourceClipId: "https://r2.test/sc2.mp4",
          rawDurationSec: 8,
          trimStartSec: 0.5,
          trimDurationSec: 4.0, // source [0.5, 4.5] @ 2.0x -> 2.0s out
          speed: 2.0,
          speedProfile: "fast",
        },
      ],
      transitionMode: "dissolve", // default 0.35s xfade overlap
    });

    assert.equal(timeline.scenes[0].projectStartSec, 0);
    assert.equal(timeline.scenes[0].projectEndSec, 4);
    assert.equal(timeline.scenes[1].projectStartSec, 3.65); // 4.0 - 0.35 dissolve xfade
    assert.equal(timeline.scenes[1].projectEndSec, 5.65);

    // Formula: tFinal = startFinal + (tSource - trimIn) / speed
    // Scene 2: tSource = 2.5 -> 3.65 + (2.5 - 0.5) / 2.0 = 4.65s
    const mapped = mapSourceTimeToFinal(timeline, 2, 2.5);
    assert.equal(mapped.length, 1);
    assert.equal(mapped[0].tFinalSec, 4.65);

    // Reverse map back to source
    const rev = mapFinalTimeToSource(timeline, 4.65);
    assert.ok(rev);
    assert.equal(rev.sceneNumber, 2);
    assert.equal(rev.tSourceSec, 2.5);
    assert.equal(rev.inTransitionOverlap, false);

    // Inside overlap window [3.65, 4.0]
    const overlapRev = mapFinalTimeToSource(timeline, 3.8);
    assert.ok(overlapRev);
    assert.equal(overlapRev.inTransitionOverlap, true);
  });

  await test("T16.2 Freeze frame shift + Reverse + Boomerang + Loop Ending multiple occurrences", () => {
    const timeline = buildProjectTimelineMap({
      scenes: [
        {
          sceneNumber: 1,
          sourceClipId: "https://r2.test/sc1.mp4",
          rawDurationSec: 6,
          trimStartSec: 0,
          trimDurationSec: 4,
          speed: 1,
          speedProfile: "normal",
          freezeFrame: { enabled: true, atSec: 2.0, holdSec: 1.0 },
        },
        {
          sceneNumber: 2,
          sourceClipId: "https://r2.test/sc2.mp4",
          rawDurationSec: 6,
          trimStartSec: 1,
          trimDurationSec: 2, // source [1, 3]
          speed: 1,
          speedProfile: "normal",
          reverse: { enabled: true },
        },
        {
          sceneNumber: 3,
          sourceClipId: "https://r2.test/sc3.mp4",
          rawDurationSec: 6,
          trimStartSec: 0,
          trimDurationSec: 2, // source [0, 2] -> boomerang ~4s
          speed: 1,
          speedProfile: "normal",
          boomerang: { enabled: true },
        },
      ],
      transitionMode: "cut",
      loopEnding: { enabled: true, loopCount: 2, seamCrossfadeSec: 0.2 },
    });

    // Scene 1: source 3.0s is after freeze at 2.0s (+1.0s hold) -> 4.0s in cycle 0, and shifted in cycle 1
    const sc1Occs = mapSourceTimeToFinal(timeline, 1, 3.0);
    assert.equal(sc1Occs.length, 2);
    assert.equal(sc1Occs[0].tFinalSec, 4.0);
    assert.equal(sc1Occs[1].loopIteration, 1);
    assert.ok(sc1Occs[1].tFinalSec > sc1Occs[0].tFinalSec + 8);

    // Scene 2 (reverse): source 1.5s inside [1, 3] -> local reverse = (3 - 1.5) = 1.5s from projectStartSec (5.0s) = 6.5s
    const sc2Occs = mapSourceTimeToFinal(timeline, 2, 1.5);
    assert.equal(sc2Occs.length, 2);
    assert.equal(sc2Occs[0].pass, "reverse");
    assert.equal(sc2Occs[0].tFinalSec, 6.5);

    // Scene 3 (boomerang + 2x loop): 2 passes × 2 loops = 4 occurrences
    const sc3Occs = mapSourceTimeToFinal(timeline, 3, 0.5);
    assert.equal(sc3Occs.length, 4);
    assert.equal(sc3Occs[0].pass, "forward");
    assert.equal(sc3Occs[1].pass, "reverse");

    // Trimmed-out interval in Scene 2 (source [4.0, 5.0] outside kept [1, 3])
    const trimmedOut = mapSourceIntervalToFinal(timeline, 2, 4.0, 5.0);
    assert.equal(trimmedOut.length, 1);
    assert.equal(trimmedOut[0].trimmedOut, true);
  });

  // -------------------------------------------------------------------------
  // P2.2 Auto-Director: Motion QA reuse, manual trim guard, Veo lip-sync lock, Quick fallback
  // -------------------------------------------------------------------------
  await test("P2.2.1 selectBestWindowFromMotionQa avoids error intervals and flags needsReview when needed", () => {
    const qaCleanEnd = makeMotionQa("https://r2.test/a.mp4", {
      measuredDurationSec: 8,
      recommendedWindow: { startSec: 2.2, endSec: 6.2 },
      findings: [
        {
          code: "foot_slide",
          severity: "error",
          startSec: 0.0,
          endSec: 1.8,
          evidence: "Foot slides across floor",
          suggestionVi: "Chân trượt đầu clip",
          source: "clip",
        },
      ],
    });
    const pick = selectBestWindowFromMotionQa({
      motionQa: qaCleanEnd,
      videoUrl: "https://r2.test/a.mp4",
      minSec: 2.0,
      maxSec: 6.0,
      targetSec: 3.5,
      defaultStartSec: 0.3,
      fallbackClipDurSec: 8.0,
    });
    assert.ok(pick);
    assert.equal(pick.needsReview, false);
    assert.ok(pick.trimStartSec >= 1.8, `Expected trimStart >= 1.8, got ${pick.trimStartSec}`);
    assert.ok(pick.trimDurationSec >= 3.0);

    const qaMostlyBroken = makeMotionQa("https://r2.test/broken.mp4", {
      measuredDurationSec: 6,
      recommendedWindow: null,
      findings: [
        {
          code: "hand_artifact",
          severity: "error",
          startSec: 0.5,
          endSec: 5.5,
          evidence: "Hand morphing",
          suggestionVi: "Lỗi tay kéo dài",
          source: "clip",
        },
      ],
    });
    const pickBroken = selectBestWindowFromMotionQa({
      motionQa: qaMostlyBroken,
      videoUrl: "https://r2.test/broken.mp4",
      minSec: 2.0,
      maxSec: 5.0,
      targetSec: 3.0,
      defaultStartSec: 0.3,
      fallbackClipDurSec: 6.0,
    });
    assert.ok(pickBroken);
    assert.equal(pickBroken.needsReview, true);
  });

  await test("P2.2.2 runAutoDirector reuses Motion QA, protects manual trims, locks Veo lip-sync, falls back to Quick", async () => {
    const scenes: VideoBriefScene[] = [
      {
        sceneNumber: 1,
        title: "Hook nói trực tiếp",
        durationSec: 6,
        shotType: "Medium close-up (chest-up)",
        cameraMovement: "Static",
        actionDescription: "Nói hook",
        speakingMode: "veo_lip_sync",
        onScreenText: "Áo này cực tôn dáng",
        imagePrompt: "chest-up",
        veoVideoPrompt: "chest-up speaking",
      },
      {
        sceneNumber: 2,
        title: "Look 1 xoay dáng",
        durationSec: 8,
        shotType: "Full-body",
        cameraMovement: "Static",
        actionDescription: "Xoay nhẹ",
        speakingMode: "silent_broll",
        onScreenText: "Look 1",
        imagePrompt: "full body",
        veoVideoPrompt: "full body turn",
      },
      {
        sceneNumber: 3,
        title: "Look 2 chỉnh tay",
        durationSec: 8,
        shotType: "Full-body",
        cameraMovement: "Static",
        actionDescription: "Bước nhẹ",
        speakingMode: "silent_broll",
        onScreenText: "Look 2",
        imagePrompt: "full body",
        veoVideoPrompt: "full body step",
      },
      {
        sceneNumber: 4,
        title: "Look 3 thiếu Motion QA",
        durationSec: 8,
        shotType: "Full-body",
        cameraMovement: "Static",
        actionDescription: "Quay nhẹ",
        speakingMode: "silent_broll",
        onScreenText: "Look 3",
        imagePrompt: "full body",
        veoVideoPrompt: "full body pose",
      },
    ];

    const sceneAssets: SceneAsset[] = [
      {
        sceneNumber: 1,
        status: "done",
        videoUrl: "https://r2.test/sc1.mp4",
        motionQa: makeMotionQa("https://r2.test/sc1.mp4"),
      },
      {
        sceneNumber: 2,
        status: "done",
        videoUrl: "https://r2.test/sc2.mp4",
        motionQa: makeMotionQa("https://r2.test/sc2.mp4", {
          recommendedWindow: { startSec: 2.0, endSec: 6.5 },
          findings: [
            {
              code: "head_jitter",
              severity: "error",
              startSec: 0,
              endSec: 1.5,
              evidence: "Head jitters",
              suggestionVi: "Giật đầu",
              source: "clip",
            },
          ],
        }),
      },
      {
        sceneNumber: 3,
        status: "done",
        videoUrl: "https://r2.test/sc3.mp4",
        motionQa: makeMotionQa("https://r2.test/sc3.mp4"),
      },
      {
        sceneNumber: 4,
        status: "done",
        videoUrl: "https://r2.test/sc4.mp4",
        motionQa: null, // missing Motion QA -> Quick fallback
      },
    ];

    const res = await runAutoDirector({
      briefId: 999,
      productName: "Váy lụa công sở",
      format: "fashion_try_on",
      scenario: "Review chi tiết",
      deliveryMode: "veo_talking_head",
      asmrPreset: "none",
      scenes,
      sceneAssets,
      availableBgmTracks: [],
      existingVisual: {
        orderedScenes: [
          {
            sceneNumber: 3,
            overlayText: "Look 2",
            trimStartSec: "1.7",
            trimDurationSec: "3.1",
            speed: 1,
            speedProfile: "normal",
            manualTrim: true,
          },
        ],
      },
      preserveManualTrims: true,
      skipVision: true,
    });

    const n1 = res.sceneNotes.find((n) => n.sceneNumber === 1)!;
    const n2 = res.sceneNotes.find((n) => n.sceneNumber === 2)!;
    const n3 = res.sceneNotes.find((n) => n.sceneNumber === 3)!;
    const n4 = res.sceneNotes.find((n) => n.sceneNumber === 4)!;

    assert.equal(n1.trimSource, "veo_lipsync_locked");
    assert.equal(n1.trimStartSec, "0");
    assert.equal(res.config.visual?.transitionMode, "cut");

    assert.equal(n2.trimSource, "motion_qa");
    assert.ok(Number(n2.trimStartSec) >= 1.5);

    assert.equal(n3.trimSource, "manual_preserved");
    assert.equal(n3.trimStartSec, "1.7");
    assert.equal(n3.trimDurationSec, "3.1");
    assert.equal(n3.manualPreserved, true);

    assert.ok(n4.trimSource === "quick" || n4.trimSource === "quick_rule");
    assert.ok(res.usedMotionQaCount >= 1);
  });

  // -------------------------------------------------------------------------
  // T17: Duplicate footage detection (metadata-first + local 4-fps visual)
  // -------------------------------------------------------------------------
  await test("T17.1 Timeline metadata detects unintentional duplicate even at end of video (never guesses intentional)", () => {
    const timeline = buildProjectTimelineMap({
      scenes: [
        {
          sceneNumber: 1,
          sourceClipId: "https://r2.test/white-dress.mp4?token=1",
          rawDurationSec: 8,
          trimStartSec: 1.0,
          trimDurationSec: 3.0, // [1, 4]
          speed: 1,
          speedProfile: "normal",
        },
        {
          sceneNumber: 2,
          sourceClipId: "https://r2.test/black-dress.mp4",
          rawDurationSec: 8,
          trimStartSec: 0,
          trimDurationSec: 3.0,
          speed: 1,
          speedProfile: "normal",
        },
        {
          sceneNumber: 3,
          sourceClipId: "https://r2.test/white-dress.mp4?token=2", // same clip reused at end!
          rawDurationSec: 8,
          trimStartSec: 2.0,
          trimDurationSec: 3.0, // [2, 5] overlaps [1, 4] by 2.0s
          speed: 1,
          speedProfile: "normal",
        },
      ],
      transitionMode: "cut",
    });

    const pairs = detectTimelineDuplicateFootage(timeline, [
      { sceneNumber: 1, videoUrl: "https://r2.test/white-dress.mp4?token=1" },
      { sceneNumber: 2, videoUrl: "https://r2.test/black-dress.mp4" },
      { sceneNumber: 3, videoUrl: "https://r2.test/white-dress.mp4?token=2" },
    ]);

    assert.equal(pairs.length, 1);
    assert.equal(pairs[0].intentional, false);
    assert.equal(pairs[0].severity, "warning");
    assert.equal(pairs[0].mappedToSource, true);
    assert.equal(pairs[0].sourceOverlapSec?.overlapDurationSec, 2);
  });

  await test("T17.2 Explicit loopEnding, boomerang & intentionalRepeat are marked intentional (0 unintentional warnings)", () => {
    const timeline = buildProjectTimelineMap({
      scenes: [
        {
          sceneNumber: 1,
          sourceClipId: "https://r2.test/clipA.mp4",
          rawDurationSec: 6,
          trimStartSec: 0,
          trimDurationSec: 2,
          speed: 1,
          speedProfile: "normal",
          boomerang: { enabled: true },
        },
        {
          sceneNumber: 2,
          sourceClipId: "https://r2.test/clipA.mp4",
          rawDurationSec: 6,
          trimStartSec: 0,
          trimDurationSec: 2,
          speed: 1,
          speedProfile: "normal",
        },
      ],
      transitionMode: "cut",
      loopEnding: { enabled: true, loopCount: 2, seamCrossfadeSec: 0 },
    });

    const qa = buildFinalEditQaReport({
      timeline,
      scenesMeta: [
        {
          sceneNumber: 1,
          videoUrl: "https://r2.test/clipA.mp4",
          intentionalRepeat: true,
        },
        {
          sceneNumber: 2,
          videoUrl: "https://r2.test/clipA.mp4",
          intentionalRepeat: true,
        },
      ],
    });

    assert.equal(qa.unintentionalDuplicateCount, 0);
    assert.ok(qa.duplicatePairs.length >= 2);
    assert.ok(qa.duplicatePairs.every((p) => p.intentional && p.severity === "info"));
    assert.equal(qa.readOnlyRecommendation, true);
  });

  await test("T17.3 Local 4-fps visual scanner: catches true duplicate (+1.1x speed), rejects same-bg-different-motion & flash/fade", () => {
    const fps = 4;
    // Positive fixture: 0..2s motif A, 2..4s distinct motif B, 4..6s flash/fade, 6..8.2s motif A at ~1.1x speed
    const posSamples: VisualFrameSample[] = [];
    for (let k = 0; k < 36; k++) {
      const t = k / fps;
      if (t < 2.0) {
        posSamples.push(makeSyntheticFrame(t, 1.0 + t * 0.4));
      } else if (t < 4.0) {
        posSamples.push(makeSyntheticFrame(t, 10.0 + (t - 2) * 0.6));
      } else if (t < 5.0) {
        // Flash white & fade black transition
        posSamples.push(makeSyntheticFrame(t, 0, { meanLuma: t < 4.5 ? 248 : 8 }));
      } else if (t < 7.2) {
        // Mild speed-shifted repeat of motif A (1.1x)
        const mappedT = (t - 5.0) / 1.1;
        posSamples.push(makeSyntheticFrame(t, 1.0 + mappedT * 0.4));
      } else {
        posSamples.push(makeSyntheticFrame(t, 25.0 + t));
      }
    }
    const posRes = detectDuplicateSegmentsFromSamples(posSamples, { fps });
    assert.ok(posRes.ignoredFlashFrames >= 2);
    assert.ok(posRes.ignoredFadeFrames >= 2);
    assert.ok(
      posRes.duplicatePairs.length >= 1,
      `Expected >=1 duplicate pair, got ${posRes.duplicatePairs.length}`
    );
    assert.equal(posRes.duplicatePairs[0].mappedToSource, false);
    assert.equal(posRes.duplicatePairs[0].intentional, false);

    // Negative fixture: same static room background (bgSeed=0.45), completely different subject poses/motion
    const negSamples: VisualFrameSample[] = [];
    for (let k = 0; k < 32; k++) {
      const t = k / fps;
      if (t < 4.0) {
        // Scene A: front-facing pose with slow sway
        negSamples.push(makeSyntheticFrame(t, 0.5 + t * 0.15, { bgSeed: 0.45 }));
      } else {
        // Scene B: same room background (bgSeed=0.45), completely different subject silhouette/pose
        const fullDesc: number[] = [];
        const centerDesc: number[] = [];
        for (let i = 0; i < 64; i++) {
          const row = Math.floor(i / 8);
          const col = i % 8;
          const bgVal = 0.35 + 0.25 * Math.sin(i * 0.4 + 0.45);
          const subjVal = (row + col) % 2 === 0 ? 0.15 + 0.05 * ((t - 4) / 4) : 0.88 - 0.05 * ((t - 4) / 4);
          fullDesc.push(Math.max(0, Math.min(1, 0.7 * bgVal + 0.3 * subjVal)));
          centerDesc.push(Math.max(0, Math.min(1, subjVal)));
        }
        negSamples.push({
          timeSec: t,
          meanLuma: 128,
          fullDesc,
          centerDesc,
          motionEnergy: 0.04,
        });
      }
    }
    const negRes = detectDuplicateSegmentsFromSamples(negSamples, { fps });
    assert.equal(
      negRes.duplicatePairs.length,
      0,
      `Expected 0 false positives on same-background different-motion, got ${negRes.duplicatePairs.length}`
    );
  });

  // -------------------------------------------------------------------------
  // T18: Shared buildEffectiveRenderParams snapshot parity & FFmpeg.wasm guards
  // -------------------------------------------------------------------------
  await test("T18 Export, Proxy 360p & Batch REN05 share buildEffectiveRenderParams and preserve FFmpeg guards", () => {
    const visualSrc = fs.readFileSync(
      path.resolve("src/components/VisualEditorStudio.tsx"),
      "utf8"
    );
    const matches = visualSrc.match(/buildEffectiveRenderParams\(/g) ?? [];
    assert.ok(
      matches.length >= 3,
      `Expected buildEffectiveRenderParams used by Export, Proxy, and Batch (>=3 calls), found ${matches.length}`
    );

    const pipelineSrc = fs.readFileSync(
      path.resolve("src/lib/video/ffmpeg-pipeline.ts"),
      "utf8"
    );
    assert.ok(pipelineSrc.includes("normalize=0"), "Missing amix normalize=0 guard");
    assert.ok(pipelineSrc.includes('cache: "no-store"'), "Missing Chrome 206 no-store fetch guard");
    assert.ok(pipelineSrc.includes("BRAND_LOGO_URL"), "Missing post-transition Xu Brand Logo guard");
    assert.ok(
      pipelineSrc.includes("1080p >=5 scene guard") || pipelineSrc.includes("normalizedFiles.length <= 4"),
      "Missing 1080p >= 5 scenes xfade guard"
    );
  });

  // -------------------------------------------------------------------------
  // T24: Tab 4.3 local file fingerprint isolation & zero server upload
  // -------------------------------------------------------------------------
  await test("T24 Local file fingerprint isolates multiple exports of same brief & Tab 4.3 never uploads on scan", () => {
    const fp1 = computeLocalFileFingerprint({
      fileName: "brief-10-export-v1.mp4",
      sizeBytes: 12_345_678,
      lastModified: 1700000000000,
      durationSec: 18.4,
    });
    const fp2 = computeLocalFileFingerprint({
      fileName: "brief-10-export-v2.mp4",
      sizeBytes: 12_345_999,
      lastModified: 1700000060000,
      durationSec: 18.4,
    });
    assert.notEqual(fp1, fp2);

    const scannerSrc = fs.readFileSync(
      path.resolve("src/lib/video/local-duplicate-scanner.ts"),
      "utf8"
    );
    assert.ok(!scannerSrc.includes("uploadFileToServer"), "Local scanner must never upload files");
    assert.ok(!scannerSrc.includes("/api/producer/final"), "Local scanner must never touch finalMp4Url");
    assert.ok(scannerSrc.includes("mappedToSource: false"), "Local scanner must explicitly mark mappedToSource: false");
  });

  // -------------------------------------------------------------------------
  // HK01–HK04 Verification Tests
  // -------------------------------------------------------------------------
  await test("HK01 Montage toggle button & Veo lip-sync warning JSX intact", () => {
    const visualSrc = fs.readFileSync(
      path.resolve("src/components/VisualEditorStudio.tsx"),
      "utf8"
    );
    assert.ok(
      visualSrc.includes('{montageCfg?.enabled ? "Bật" : "Tắt"}'),
      "Missing Montage Bật/Tắt toggle button"
    );
    assert.ok(
      visualSrc.includes("{montageCfg?.enabled && (") &&
        visualSrc.includes("(hasVeoLipSyncScene ||"),
      "Missing conditional Montage lip-sync warning block"
    );
  });

  await test("HK02 Preview preserves baseRevision N -> N+1, merges live manual trims & blocks pre-PATCH apply", () => {
    const routeSrc = fs.readFileSync(
      path.resolve("src/app/api/producer/auto-director/route.ts"),
      "utf8"
    );
    assert.ok(
      routeSrc.includes("const baseRevision = existingConfig?.revision ?? 0") &&
        routeSrc.includes("baseRevision,"),
      "previewOnly route must return baseRevision"
    );

    const stitcherSrc = fs.readFileSync(
      path.resolve("src/components/VideoStitcher.tsx"),
      "utf8"
    );
    const persistIdx = stitcherSrc.indexOf("preview.baseRevision");
    const applyIdx = stitcherSrc.indexOf("applyAutoDirectorConfigToState(\n        saveRes.savedConfig");
    assert.ok(persistIdx > 0, "handleApplyAutoDirectorPreview must pass preview.baseRevision");
    assert.ok(
      applyIdx > persistIdx,
      "applyAutoDirectorConfigToState must ONLY run after persistConfig confirms success"
    );

    // Pure test: manual trim edited while preview was open is preserved on merge
    const merged = mergeAutoDirectorPreviewWithLiveTrims({
      previewConfig: {
        schemaVersion: 2,
        revision: 3,
        visual: {
          orderedScenes: [
            {
              sceneNumber: 1,
              overlayText: "SC1",
              trimStartSec: "0.5",
              trimDurationSec: "3.0",
              speed: 1,
              speedProfile: "normal",
            },
            {
              sceneNumber: 2,
              overlayText: "SC2",
              trimStartSec: "1.0",
              trimDurationSec: "3.5",
              speed: 1,
              speedProfile: "normal",
            },
          ],
        },
      },
      liveVisual: {
        orderedScenes: [
          {
            sceneNumber: 1,
            overlayText: "SC1",
            trimStartSec: "0.0",
            trimDurationSec: "3.0",
            speed: 1,
            speedProfile: "normal",
          },
          {
            sceneNumber: 2,
            overlayText: "SC2",
            trimStartSec: "2.2",
            trimDurationSec: "2.8",
            speed: 1,
            speedProfile: "normal",
            manualTrim: true,
          },
        ],
      },
      preserveManualTrims: true,
      previewSceneNotes: [
        {
          sceneNumber: 1,
          trimStartSec: "0.5",
          trimDurationSec: "3.0",
          reasonVi: "Motion QA",
          trimSource: "motion_qa",
        },
        {
          sceneNumber: 2,
          trimStartSec: "1.0",
          trimDurationSec: "3.5",
          reasonVi: "Motion QA",
          trimSource: "motion_qa",
        },
      ],
    });
    assert.deepEqual(merged.preservedSceneNumbers, [2]);
    assert.equal(merged.config.visual?.orderedScenes?.[1].trimStartSec, "2.2");
    assert.equal(merged.config.visual?.orderedScenes?.[1].trimDurationSec, "2.8");
    assert.equal(merged.sceneNotes[1].trimSource, "manual_preserved");
  });

  await test("HK03 Piecewise speedCurve (4s clip: 0.5x + 2.0x -> 2.0s maps to 4.0s, total 5.0s), reverse map, per-cut overlap & 1080p >=5 guard", () => {
    const timeline = buildProjectTimelineMap({
      scenes: [
        {
          sceneNumber: 1,
          sourceClipId: "https://r2.test/speed-curve.mp4",
          rawDurationSec: 4.0,
          durationSource: "measured_media",
          durationEstimated: false,
          trimStartSec: 0,
          trimDurationSec: 4.0,
          speed: 1,
          speedProfile: "normal",
          speedCurve: {
            enabled: true,
            segments: [
              { endRatio: 0.5, speed: 0.5 },
              { endRatio: 1.0, speed: 2.0 },
            ],
            muteAudio: true,
          },
        },
      ],
      transitionMode: "cut",
    });

    assert.equal(timeline.totalProjectDurationSec, 5.0);
    const fwdMid = mapSourceTimeToFinal(timeline, 1, 2.0);
    assert.equal(fwdMid.length, 1);
    assert.equal(fwdMid[0].tFinalSec, 4.0);

    const fwdLate = mapSourceTimeToFinal(timeline, 1, 3.0);
    assert.equal(fwdLate[0].tFinalSec, 4.5);

    const revMid = mapFinalTimeToSource(timeline, 4.0);
    assert.ok(revMid);
    assert.equal(revMid.tSourceSec, 2.0);

    const revLate = mapFinalTimeToSource(timeline, 4.5);
    assert.ok(revLate);
    assert.equal(revLate.tSourceSec, 3.0);

    // Per-cut transition overlap + 1080p >= 5 scenes guard + estimated duration flag
    const fiveScene1080p = buildProjectTimelineMap({
      scenes: [1, 2, 3, 4, 5].map((n) => ({
        sceneNumber: n,
        sourceClipId: `https://r2.test/s${n}.mp4`,
        rawDurationSec: 4.0,
        durationSource: n === 5 ? "fallback_estimated" : "measured_media",
        durationEstimated: n === 5,
        trimStartSec: 0,
        trimDurationSec: 3.0,
        speed: 1,
        speedProfile: "normal" as const,
      })),
      transitionMode: "dissolve",
      exportQuality: "1080p",
      perCutOverlapSec: [0.3, 0.5, 0.4, 0.3],
    });
    assert.equal(fiveScene1080p.effectiveTransitionMode, "cut");
    assert.equal(fiveScene1080p.xfadeGuarded1080p, true);
    assert.equal(fiveScene1080p.totalProjectDurationSec, 15.0);

    const qa5 = buildFinalEditQaReport({
      timeline: fiveScene1080p,
      scenesMeta: [1, 2, 3, 4, 5].map((n) => ({
        sceneNumber: n,
        videoUrl: `https://r2.test/s${n}.mp4`,
      })),
    });
    assert.equal(qa5.timestampsEstimated, true);
    assert.deepEqual(qa5.estimatedSceneNumbers, [5]);
    assert.equal(qa5.xfadeGuarded1080p, true);
  });

  await test("HK03.2 Loop Ending x2 + Dissolve + seamCrossfade 0 forces Cut (Scene 2 at 4.00s, total 16.00s)", () => {
    const loopDissolve = buildProjectTimelineMap({
      scenes: [
        {
          sceneNumber: 1,
          sourceClipId: "https://r2.test/clip1.mp4",
          rawDurationSec: 4.0,
          durationSource: "measured_media",
          durationEstimated: false,
          trimStartSec: 0,
          trimDurationSec: 4.0,
          speed: 1,
          speedProfile: "normal",
        },
        {
          sceneNumber: 2,
          sourceClipId: "https://r2.test/clip2.mp4",
          rawDurationSec: 4.0,
          durationSource: "measured_media",
          durationEstimated: false,
          trimStartSec: 0,
          trimDurationSec: 4.0,
          speed: 1,
          speedProfile: "normal",
        },
      ],
      transitionMode: "dissolve",
      exportQuality: "720p",
      loopEnding: { enabled: true, loopCount: 2, seamCrossfadeSec: 0 },
    });

    assert.equal(loopDissolve.effectiveTransitionMode, "cut");
    assert.equal(loopDissolve.forcedCutByPostStitch, true);
    assert.equal(loopDissolve.scenes[0].projectStartSec, 0);
    assert.equal(loopDissolve.scenes[0].projectEndSec, 4.0);
    assert.equal(loopDissolve.scenes[1].projectStartSec, 4.0);
    assert.equal(loopDissolve.scenes[1].projectEndSec, 8.0);
    assert.equal(loopDissolve.preLoopDurationSec, 8.0);
    assert.equal(loopDissolve.totalProjectDurationSec, 16.0);

    // Reverse map in cycle 1 & cycle 2
    const sc2Cycle1 = mapSourceTimeToFinal(loopDissolve, 2, 1.0);
    assert.equal(sc2Cycle1.length, 2);
    assert.equal(sc2Cycle1[0].tFinalSec, 5.0);
    assert.equal(sc2Cycle1[1].tFinalSec, 13.0);
  });

  await test("HK04 Local scan race guard: late file A progress/report/finally ignored after switching to file B or Cancel", () => {
    const guard = createLocalScanRaceGuard("file:1:A.mp4");
    const scanA = guard.beginScan();
    assert.equal(guard.isCurrent(scanA.token, scanA.sessionKey), true);

    // User switches to file B and starts scan B while A is still in flight
    guard.setSessionKey("file:2:B.mp4");
    const scanB = guard.beginScan();

    // Late A callbacks arrive: MUST be ignored
    assert.equal(guard.isCurrent(scanA.token, scanA.sessionKey), false);
    // Active B callbacks MUST remain valid
    assert.equal(guard.isCurrent(scanB.token, scanB.sessionKey), true);

    // User clicks Cancel during scan B -> invalidates B
    guard.invalidateActiveScan();
    assert.equal(guard.isCurrent(scanB.token, scanB.sessionKey), false);
  });

  console.log(`\nALL P2.2–P2.3 TESTS PASSED (${passed}/${passed})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
