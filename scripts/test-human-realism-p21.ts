import assert from "node:assert/strict";
import {
  MOTION_QA_RUBRIC_VERSION,
  buildAnonymousFeedbackExample,
  computeClipVersion,
  isMotionQaStale,
  mergeSceneAssetsMotionQa,
  normalizeMotionQaFindings,
  reconcileMotionQaBatchResponse,
  refreshCachedMotionQaForContext,
  validateSuggestedMotionFixPrompt,
} from "../src/lib/ai/video-motion-qa-shared";
import {
  fetchSourceClipForMotionQa,
  inspectSourceClipMotion,
} from "../src/lib/ai/video-motion-qa";
import {
  computeImageQaFingerprint,
  computeSceneFingerprint,
} from "../src/lib/ai/skills/human-realism-critic.skill";
import type {
  SceneAsset,
  SceneMotionQaReport,
  TryOnQaReport,
  VideoBriefScene,
} from "../src/types/agent";

const sampleScene: VideoBriefScene = {
  sceneNumber: 1,
  title: "Look 1",
  durationSec: 4,
  recommendedClipSec: 4,
  shotType: "Full-body 9:16",
  cameraMovement: "Static locked tripod",
  actionDescription: "Shift weight onto right leg and touch bag strap",
  expressionAndGaze: "Look down at strap then meet camera",
  microActions: ["Shift weight"],
  speakingMode: "silent_broll",
  voice: "",
  onScreenText: "Look 1",
  cameraAxisEnum: "static_tripod_locked",
  imagePrompt: "Full-body 9:16 photo",
  veoVideoPrompt: "0-2s: Weight shift onto right leg. 2-4s: Settle.",
};

const results: Array<{ id: string; status: "PASS" | "FAIL"; detail: string }> = [];
async function test(id: string, fn: () => string | Promise<string>) {
  try {
    const detail = await fn();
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

async function main() {
  // T14 & T16 + R05: Clip version & stale invalidation vs prompt/imageQA drift separation
  await test("T14 & T16 Cache & Stale Scope", () => {
    const urlA = "https://r2.example.com/clips/sc1-v1.mp4";
    const urlB = "https://r2.example.com/clips/sc1-v2.mp4";
    const fp1 = computeSceneFingerprint(sampleScene);
    const fp2 = computeSceneFingerprint({
      ...sampleScene,
      veoVideoPrompt: "0-2s: Edited prompt after render. 2-4s: Settle.",
    });
    const imgQa1: TryOnQaReport = {
      overallScore: 92,
      passed: true,
      kocIdentityMatch: 94,
      patternAndPrintMatch: 92,
      silhouetteAndCutMatch: 91,
      colorAccuracy: 92,
      issues: [],
      verdict: "OK",
      evaluatedImageUrl: "https://r2.example.com/img1.jpg",
    };
    const imgQa2: TryOnQaReport = { ...imgQa1, overallScore: 81, verdict: "Updated QA" };
    const imgFp1 = computeImageQaFingerprint(imgQa1);
    const imgFp2 = computeImageQaFingerprint(imgQa2);

    const report: SceneMotionQaReport = {
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion: computeClipVersion(urlA),
      promptFingerprint: fp1,
      imageQaFingerprint: imgFp1,
      status: "complete",
      measuredDurationSec: 4.0,
      summaryVi: "Clip ổn",
      attribution: "motion_model",
      attributionNoteVi: "OK",
      findings: [
        {
          code: "MQ_PHYSICS",
          severity: "warning",
          startSec: 1.0,
          endSec: 2.0,
          confidence: "medium",
          evidence: "Minor heel slide",
          suggestionVi: "Add weight transfer",
          source: "clip",
        },
      ],
      suggestedFixPrompt: "0-2s: Shift weight cleanly. 2-4s: Settle.",
      suggestedFixCriticScore: 95,
      checkedAt: new Date().toISOString(),
    };

    // 1) Same clip, prompt & image QA -> fresh hit
    assert.deepEqual(isMotionQaStale(report, urlA, fp1, imgFp1), {
      clipStale: false,
      promptDrifted: false,
      imageQaDrifted: false,
      suggestionsStale: false,
    });

    // 2) Same clip, edited prompt -> clip observations STILL valid, suggestionsStale = true
    assert.deepEqual(isMotionQaStale(report, urlA, fp2, imgFp1), {
      clipStale: false,
      promptDrifted: true,
      imageQaDrifted: false,
      suggestionsStale: true,
    });
    const refreshedPrompt = refreshCachedMotionQaForContext(report, {
      scene: { ...sampleScene, veoVideoPrompt: "0-2s: Edited prompt after render. 2-4s: Settle." },
      currentVideoUrl: urlA,
      currentPromptFingerprint: fp2,
      currentImageQaFingerprint: imgFp1,
    });
    assert.equal(refreshedPrompt.suggestionsStale, true);
    assert.equal(refreshedPrompt.report.findings.length, 1, "Clip observations must stay intact when only prompt changed");

    // 3) Same clip, changed Image QA -> clip observations STILL valid, imageQaDrifted & suggestionsStale = true
    assert.deepEqual(isMotionQaStale(report, urlA, fp1, imgFp2), {
      clipStale: false,
      promptDrifted: false,
      imageQaDrifted: true,
      suggestionsStale: true,
    });

    // 4) Swapped clip -> clipStale = true
    assert.deepEqual(isMotionQaStale(report, urlB, fp1, imgFp1), {
      clipStale: true,
      promptDrifted: false,
      imageQaDrifted: false,
      suggestionsStale: false,
    });

    // 5) Different rubric version -> clipStale = true
    assert.equal(
      isMotionQaStale({ ...report, rubricVersion: "old-v0" }, urlA, fp1, imgFp1).clipStale,
      true
    );

    return "Clip cache vs prompt/imageQA suggestion drift separation PASS";
  });

  // T15: Timestamp clamping, inverted/empty drop, and overlap merging
  await test("T15 Timestamp Normalization", () => {
    const normalized = normalizeMotionQaFindings(
      [
        {
          code: "mq_physics",
          severity: "warning",
          startSec: -1,
          endSec: 1.5,
          confidence: "high",
          evidence: "Foot slid slightly",
          suggestionVi: "Add weight transfer",
        },
        {
          code: "MQ_PHYSICS",
          severity: "error",
          startSec: 1.4,
          endSec: 2.8,
          confidence: "medium",
          evidence: "Second foot slide",
          suggestionVi: "Keep supporting knee grounded",
        },
        {
          code: "MQ_HANDS",
          severity: "error",
          startSec: 3.0,
          endSec: 1.0,
          evidence: "Bad inverted",
          suggestionVi: "Ignore",
        },
        {
          code: "MQ_IDENTITY",
          severity: "warning",
          startSec: 2.0,
          endSec: 2.01,
          evidence: "Empty",
          suggestionVi: "Ignore",
        },
        {
          code: "MQ_BG_FLICKER",
          severity: "warning",
          startSec: 5.0,
          endSec: 7.0,
          evidence: "Out of bounds",
          suggestionVi: "Ignore",
        },
      ],
      4.0
    );

    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].code, "MQ_PHYSICS");
    assert.equal(normalized[0].startSec, 0);
    assert.equal(normalized[0].endSec, 2.8);
    assert.equal(normalized[0].severity, "error");
    assert.equal(normalized[0].confidence, "high");
    assert.equal(normalized[0].source, "clip");
    return "Timestamp clamp [0, durationSec], inverted/empty drop, and overlap merge PASS";
  });

  // T20: P1 Critic sanitization of Vision suggestedFixPrompt + anonymized feedback
  await test("T20 Suggested Fix Validation & Anonymization", () => {
    const dirtyFix =
      "0-2s: Lip corners lift first with an open-tooth smile.\n2-4s: Handheld micro-shake pan while weight transfers.";
    const validated = validateSuggestedMotionFixPrompt(dirtyFix, sampleScene, {
      deliveryMode: "voiceover_broll",
    });
    assert.ok(validated.prompt !== null);
    assert.ok(!/lip\s+corners?\s+lift\s+first/i.test(validated.prompt!));
    assert.ok(!/open-tooth\s+smile/i.test(validated.prompt!));
    assert.ok(validated.criticScore === null || validated.criticScore >= 75);

    const anon = buildAnonymousFeedbackExample({
      scene: {
        ...sampleScene,
        veoVideoPrompt: "Xu stands at https://r2.dev/secret.mp4 in Tà Xùa",
      },
      category: "dress",
      finding: {
        code: "MQ_PHYSICS",
        severity: "warning",
        evidence: "Xu slipped at https://r2.dev/clip.mp4 in Tà Xùa",
        suggestionVi: "Add grounded foot transfer",
        source: "clip",
        confidence: "high",
      },
    });
    assert.ok(!JSON.stringify(anon).includes("https://"));
    assert.ok(!JSON.stringify(anon).includes("Tà Xùa"));
    assert.ok(!/\bXu\b/.test(JSON.stringify(anon)));
    return "Suggested fix prompt sanitized/critic-checked & feedback anonymized cleanly";
  });

  // R05: Streaming byte cap without Content-Length, shared deadline timeout, batch budget, & estimated timestamps
  await test("R05 Streaming Byte Cap, Shared Deadline & Estimated Timestamps", async () => {
    // 1) Chunked stream WITHOUT Content-Length exceeding maxBytes -> aborts early without reading remaining chunks
    let chunksPulled = 0;
    const oversizedChunkedFetch: typeof fetch = async () => {
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          chunksPulled += 1;
          if (chunksPulled > 20) {
            controller.close();
            return;
          }
          controller.enqueue(new Uint8Array(600)); // 600 bytes per chunk
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "content-type": "video/mp4" }, // intentionally NO Content-Length
      });
    };
    const streamRes = await fetchSourceClipForMotionQa("https://r2.example.com/big.mp4", {
      maxBytes: 1_500, // should cancel on chunk #3 (1800 > 1500)
      deadlineAt: Date.now() + 5_000,
      fetchImpl: oversizedChunkedFetch,
    });
    assert.ok("errorVi" in streamRes && streamRes.exceededBytes === true, "Oversized chunked stream must reject");
    assert.ok(chunksPulled <= 4, `Stream must abort early (pulled ${chunksPulled} chunks instead of 20)`);

    // 2) Slow download exceeding shared deadline -> aborts cleanly within deadline
    const slowFetch: typeof fetch = async (_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error("Should have aborted before 5s"));
        }, 5_000);
        init?.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    };
    const t0 = Date.now();
    const slowReport = await inspectSourceClipMotion({
      videoUrl: "https://r2.example.com/slow.mp4",
      scene: sampleScene,
      measuredDurationSec: 4,
      deliveryMode: "visual_music_only",
      category: "clothing",
      deadlineAt: Date.now() + 2_000, // shared 2s budget
      fetchImpl: slowFetch,
    });
    const elapsedSlow = Date.now() - t0;
    assert.equal(slowReport.status, "unavailable");
    assert.ok(elapsedSlow < 3_500, `Shared deadline must stop slow fetch quickly (${elapsedSlow}ms)`);

    // 3) Batch budget exhausted before next clip -> immediately returns unavailable (0 fetch calls)
    let fetchCalled = false;
    const exhaustedReport = await inspectSourceClipMotion({
      videoUrl: "https://r2.example.com/clip2.mp4",
      scene: sampleScene,
      measuredDurationSec: null,
      deliveryMode: "visual_music_only",
      category: "clothing",
      deadlineAt: Date.now() + 500, // < 1500ms minimum remaining
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response(new Uint8Array(10), { headers: { "content-type": "video/mp4" } });
      },
    });
    assert.equal(exhaustedReport.status, "unavailable");
    assert.equal(fetchCalled, false, "Exhausted budget must not even start fetch");
    assert.equal(exhaustedReport.measuredDurationSec, null);
    assert.equal(exhaustedReport.timestampEstimated, true);

    // 4) Unmeasured duration with successful mock Vision -> measuredDurationSec=null, timestampEstimated=true, estimatedDurationSec=4
    const smallValidFetch: typeof fetch = async () =>
      new Response(new Uint8Array([0, 1, 2, 3]), {
        status: 200,
        headers: { "content-type": "video/mp4" },
      });
    const estReport = await inspectSourceClipMotion({
      videoUrl: "https://r2.example.com/est.mp4",
      scene: sampleScene,
      measuredDurationSec: null, // unmeasured!
      deliveryMode: "visual_music_only",
      category: "clothing",
      deadlineAt: Date.now() + 5_000,
      fetchImpl: smallValidFetch,
      visionRunner: async () =>
        JSON.stringify({
          status: "complete",
          summaryVi: "Chuyển động ổn định",
          attribution: "motion_model",
          attributionNoteVi: "OK",
          findings: [
            {
              code: "MQ_PHYSICS",
              severity: "warning",
              startSec: 1.0,
              endSec: 2.2,
              confidence: "medium",
              evidence: "Nhịp chân hơi trượt nhẹ",
              suggestionVi: "Thêm chuyển trọng tâm",
            },
          ],
          suggestedFixPrompt: "",
        }),
    });
    assert.equal(estReport.status, "complete");
    assert.equal(estReport.measuredDurationSec, null, "Unmeasured duration must stay null");
    assert.equal(estReport.estimatedDurationSec, 4);
    assert.equal(estReport.timestampEstimated, true);
    assert.equal(estReport.findings[0].startSec, 1.0);

    return "R05 chunked stream byte cap (no Content-Length), shared deadline, exhausted batch budget & estimated timestamps PASS";
  });

  // R05 UI Reconciliation: Mixed batch (complete + budget unavailable + mid-flight clip swapped stale) + cache re-run after prompt edit
  await test("R05 UI Per-Scene Batch & Cache Reconciliation", () => {
    const clip1Url = "https://r2.example.com/clips/sc1-v1.mp4";
    const clip2Url = "https://r2.example.com/clips/sc2-v1.mp4";
    const clip3NewUrl = "https://r2.example.com/clips/sc3-v2.mp4";
    const fp1Before = computeSceneFingerprint(sampleScene);

    const sc1Complete: SceneMotionQaReport = {
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion: computeClipVersion(clip1Url),
      promptFingerprint: fp1Before,
      imageQaFingerprint: "",
      status: "complete",
      measuredDurationSec: 4.0,
      summaryVi: "SC-01 chuyển động tốt, hơi trượt nhẹ mũi chân",
      attribution: "motion_model",
      attributionNoteVi: "Lỗi nhẹ ở giây 1.2",
      findings: [
        {
          code: "MQ_PHYSICS",
          severity: "warning",
          startSec: 1.2,
          endSec: 2.0,
          confidence: "medium",
          evidence: "Heel slid slightly",
          suggestionVi: "Thêm bước chuyển trọng tâm",
          source: "clip",
        },
      ],
      suggestedFixPrompt: "0-2s: Lip corners lift first with open-tooth smile. 2-4s: Settle.",
      suggestedFixCriticScore: 70,
      checkedAt: new Date().toISOString(),
    };

    const sc2BudgetUnavailable: SceneMotionQaReport = {
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion: computeClipVersion(clip2Url),
      status: "unavailable",
      measuredDurationSec: null,
      estimatedDurationSec: 4,
      timestampEstimated: true,
      summaryVi: "Chưa đủ ngân sách thời gian chung (28s) trong lượt batch này.",
      attribution: "uncertain",
      attributionNoteVi: "Cần thử lại riêng từng cảnh.",
      findings: [],
      checkedAt: new Date().toISOString(),
      errorMessage: "Hết ngân sách thời gian batch (28s).",
    };

    const sc3SwappedStale: SceneMotionQaReport = {
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion: computeClipVersion("https://r2.example.com/clips/sc3-v1.mp4"),
      status: "stale",
      stale: true,
      staleReasonVi: "Clip nguồn đã bị thay đổi trong lúc AI Vision phân tích — kết quả cũ đã bị bỏ qua.",
      measuredDurationSec: 4.0,
      summaryVi: "Old summary",
      attribution: "motion_model",
      attributionNoteVi: "Old",
      findings: [],
      checkedAt: new Date().toISOString(),
    };

    // Mixed batch response: SC-01 persisted complete, SC-02 only in results (unavailable), SC-03 stale in results & staleScenes
    const batchRec = reconcileMotionQaBatchResponse({
      prevOverrides: {},
      requestedScenes: [1, 2, 3],
      videoAsset: {
        sceneAssets: [
          { sceneNumber: 1, status: "done", videoUrl: clip1Url, motionQa: sc1Complete },
          { sceneNumber: 2, status: "done", videoUrl: clip2Url, motionQa: null },
          { sceneNumber: 3, status: "done", videoUrl: clip3NewUrl, motionQa: null },
        ],
      },
      results: {
        "1": sc1Complete,
        "2": sc2BudgetUnavailable,
        "3": sc3SwappedStale,
      },
      staleScenes: [3],
    });

    assert.deepEqual(batchRec.summary.completedScenes, [1]);
    assert.deepEqual(batchRec.summary.unavailableScenes, [2]);
    assert.deepEqual(batchRec.summary.staleScenes, [3]);
    assert.equal(batchRec.nextOverrides[1].status, "complete");
    assert.equal(batchRec.nextOverrides[2].status, "unavailable");
    assert.equal(batchRec.nextOverrides[3].status, "stale");
    assert.equal(batchRec.nextOverrides[3].stale, true);
    assert.ok(
      batchRec.summary.toastMessageVi.includes("SC-01") &&
        batchRec.summary.toastMessageVi.includes("SC-02") &&
        batchRec.summary.toastMessageVi.includes("SC-03"),
      "Toast must report exact status for all 3 scenes without falsely claiming full completion"
    );

    // Next: Edit prompt on SC-01, keep SAME clip, re-run from cache (0 Vision calls) -> results[1] carries refreshed suggestion
    const editedScene1: VideoBriefScene = {
      ...sampleScene,
      veoVideoPrompt: "0-2s: New edited prompt after QA. 2-4s: Relaxed closed-lip settle.",
    };
    const fp1After = computeSceneFingerprint(editedScene1);
    const cacheRefresh = refreshCachedMotionQaForContext(sc1Complete, {
      scene: editedScene1,
      currentVideoUrl: clip1Url,
      currentPromptFingerprint: fp1After,
      currentImageQaFingerprint: "",
      criticContext: { deliveryMode: "voiceover_broll" },
    });
    assert.equal(cacheRefresh.report.fromCache, true);
    assert.equal(cacheRefresh.suggestionsStale, true);
    assert.ok(!/lip\s+corners?\s+lift\s+first/i.test(cacheRefresh.report.suggestedFixPrompt || ""));
    assert.ok(!/open-tooth\s+smile/i.test(cacheRefresh.report.suggestedFixPrompt || ""));
    assert.ok(Boolean(cacheRefresh.report.suggestionNoteVi));

    const cacheUiRec = reconcileMotionQaBatchResponse({
      prevOverrides: batchRec.nextOverrides,
      requestedScenes: [1],
      videoAsset: {
        sceneAssets: [
          { sceneNumber: 1, status: "done", videoUrl: clip1Url, motionQa: sc1Complete },
        ],
      },
      results: { "1": cacheRefresh.report },
      staleScenes: [],
    });
    assert.deepEqual(cacheUiRec.summary.cachedScenes, [1]);
    assert.deepEqual(cacheUiRec.summary.completedScenes, []);
    assert.equal(cacheUiRec.nextOverrides[1].fromCache, true);
    assert.equal(cacheUiRec.nextOverrides[1].suggestionsStale, true);
    assert.equal(cacheUiRec.nextOverrides[1].suggestedFixPrompt, cacheRefresh.report.suggestedFixPrompt);
    assert.ok(cacheUiRec.summary.toastMessageVi.includes("cache"));

    return "R05 mixed batch (complete/unavailable/stale) & cache-refreshed suggestion UI reconciliation PASS";
  });

  // R05 Out-of-Order Responses: 2 concurrent requests on same brief (both return orders) + late response after clip swap or newer report
  await test("R05 Out-of-Order Responses, Clip Swap & Newer-Report Protection", () => {
    const sc1Url = "https://r2.example.com/clips/sc1-v1.mp4";
    const sc2Url = "https://r2.example.com/clips/sc2-v1.mp4";
    const sc1NewUrl = "https://r2.example.com/clips/sc1-v2.mp4";

    const makeReport = (url: string, summary: string, iso: string): SceneMotionQaReport => ({
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion: computeClipVersion(url),
      promptFingerprint: "fp1",
      imageQaFingerprint: "",
      status: "complete",
      measuredDurationSec: 4,
      summaryVi: summary,
      attribution: "motion_model",
      attributionNoteVi: "OK",
      findings: [],
      checkedAt: iso,
    });

    const oldSc1 = makeReport(sc1Url, "OLD_SC1", "2026-12-16T01:00:00.000Z");
    const oldSc2 = makeReport(sc2Url, "OLD_SC2", "2026-12-16T01:00:00.000Z");
    const newSc1 = makeReport(sc1Url, "NEW_SC1", "2026-12-16T02:00:00.000Z");
    const newSc2 = makeReport(sc2Url, "NEW_SC2", "2026-12-16T02:01:00.000Z");
    const newerSc1 = makeReport(sc1Url, "NEWER_SC1_V3", "2026-12-16T03:00:00.000Z");

    const baseSceneAssets = [
      { sceneNumber: 1, status: "done" as const, videoUrl: sc1Url, motionQa: oldSc1 },
      { sceneNumber: 2, status: "done" as const, videoUrl: sc2Url, motionQa: oldSc2 },
    ];

    // Order A: SC-02 returns FIRST, then SC-01 returns SECOND (both merge into latest state -> BOTH new reports kept!)
    let stateA: Record<number, SceneMotionQaReport> = { 1: oldSc1, 2: oldSc2 };
    let assetsA: SceneAsset[] = [...baseSceneAssets];
    const resp2First = reconcileMotionQaBatchResponse({
      prevOverrides: stateA,
      requestedScenes: [2],
      currentSceneAssets: assetsA,
      videoAsset: {
        sceneAssets: [
          { sceneNumber: 1, status: "done", videoUrl: sc1Url, motionQa: oldSc1 },
          { sceneNumber: 2, status: "done", videoUrl: sc2Url, motionQa: newSc2 },
        ],
      },
      results: { "2": newSc2 },
    });
    stateA = { ...stateA, ...resp2First.updatedEntries };
    assetsA = mergeSceneAssetsMotionQa({
      latestSceneAssets: assetsA,
      incomingSceneAssets: [
        { sceneNumber: 1, status: "done", videoUrl: sc1Url, motionQa: oldSc1 },
        { sceneNumber: 2, status: "done", videoUrl: sc2Url, motionQa: newSc2 },
      ],
      requestedScenes: [2],
    });
    // Now SC-01 returns late (carrying an older videoAsset snapshot that still had oldSc2!)
    const resp1Second = reconcileMotionQaBatchResponse({
      prevOverrides: stateA,
      requestedScenes: [1],
      currentSceneAssets: assetsA,
      videoAsset: {
        sceneAssets: [
          { sceneNumber: 1, status: "done", videoUrl: sc1Url, motionQa: newSc1 },
          { sceneNumber: 2, status: "done", videoUrl: sc2Url, motionQa: oldSc2 },
        ],
      },
      results: { "1": newSc1 },
    });
    stateA = { ...stateA, ...resp1Second.updatedEntries };
    assetsA = mergeSceneAssetsMotionQa({
      latestSceneAssets: assetsA,
      incomingSceneAssets: [
        { sceneNumber: 1, status: "done", videoUrl: sc1Url, motionQa: newSc1 },
        { sceneNumber: 2, status: "done", videoUrl: sc2Url, motionQa: oldSc2 },
      ],
      requestedScenes: [1],
    });
    assert.equal(stateA[1].summaryVi, "NEW_SC1");
    assert.equal(stateA[2].summaryVi, "NEW_SC2", "SC-01 late response must NEVER revert SC-02 back to OLD_SC2");
    assert.equal(assetsA.find((s) => s.sceneNumber === 1)?.motionQa?.summaryVi, "NEW_SC1");
    assert.equal(assetsA.find((s) => s.sceneNumber === 2)?.motionQa?.summaryVi, "NEW_SC2");

    // Order B (reversed): SC-01 returns FIRST, then SC-02 returns SECOND -> BOTH new reports kept!
    let stateB: Record<number, SceneMotionQaReport> = { 1: oldSc1, 2: oldSc2 };
    const resp1First = reconcileMotionQaBatchResponse({
      prevOverrides: stateB,
      requestedScenes: [1],
      currentSceneAssets: baseSceneAssets,
      results: { "1": newSc1 },
    });
    stateB = { ...stateB, ...resp1First.updatedEntries };
    const resp2Second = reconcileMotionQaBatchResponse({
      prevOverrides: stateB,
      requestedScenes: [2],
      currentSceneAssets: baseSceneAssets,
      results: { "2": newSc2 },
    });
    stateB = { ...stateB, ...resp2Second.updatedEntries };
    assert.equal(stateB[1].summaryVi, "NEW_SC1");
    assert.equal(stateB[2].summaryVi, "NEW_SC2");

    // Guard 1: Late OLDER response for SC-01 arriving AFTER SC-01 already received NEWER_SC1_V3 -> ignored!
    const stateWithNewer: Record<number, SceneMotionQaReport> = { 1: newerSc1, 2: newSc2 };
    const lateOlderResp = reconcileMotionQaBatchResponse({
      prevOverrides: stateWithNewer,
      requestedScenes: [1],
      currentSceneAssets: assetsA,
      results: { "1": newSc1 }, // older than newerSc1!
    });
    assert.deepEqual(lateOlderResp.summary.ignoredOlderScenes, [1]);
    assert.equal(Object.keys(lateOlderResp.updatedEntries).length, 0);
    assert.equal(lateOlderResp.nextOverrides[1].summaryVi, "NEWER_SC1_V3");

    // Guard 2: Late response for old clip sc1-v1 arriving AFTER clip was swapped to sc1-v2 -> marked stale (never valid for v2)
    const assetsSwapped = [
      { sceneNumber: 1, status: "done" as const, videoUrl: sc1NewUrl, motionQa: null },
      { sceneNumber: 2, status: "done" as const, videoUrl: sc2Url, motionQa: newSc2 },
    ];
    const lateAfterSwap = reconcileMotionQaBatchResponse({
      prevOverrides: { 2: newSc2 },
      requestedScenes: [1],
      currentSceneAssets: assetsSwapped,
      results: { "1": newSc1 }, // clipVersion is sc1-v1 != sc1-v2!
    });
    assert.deepEqual(lateAfterSwap.summary.staleScenes, [1]);
    assert.equal(lateAfterSwap.nextOverrides[1].status, "stale");
    assert.equal(lateAfterSwap.nextOverrides[1].stale, true);

    // Guard 3: If sc1-v2 ALREADY has a valid report, late sc1-v1 response is completely ignored (does NOT downgrade v2 report to stale!)
    const validV2Report = makeReport(sc1NewUrl, "VALID_V2", "2026-12-16T03:05:00.000Z");
    const lateAfterV2Scored = reconcileMotionQaBatchResponse({
      prevOverrides: { 1: validV2Report, 2: newSc2 },
      requestedScenes: [1],
      currentSceneAssets: [
        { sceneNumber: 1, status: "done", videoUrl: sc1NewUrl, motionQa: validV2Report },
        { sceneNumber: 2, status: "done", videoUrl: sc2Url, motionQa: newSc2 },
      ],
      results: { "1": newSc1 },
    });
    assert.deepEqual(lateAfterV2Scored.summary.ignoredOlderScenes, [1]);
    assert.equal(lateAfterV2Scored.nextOverrides[1].summaryVi, "VALID_V2");
    assert.equal(lateAfterV2Scored.nextOverrides[1].status, "complete");

    return "R05 out-of-order (SC-2->SC-1 & SC-1->SC-2), late older-report ignore & post-clip-swap protection PASS";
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
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
