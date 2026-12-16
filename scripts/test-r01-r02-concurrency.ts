import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";

// Load .env.local BEFORE importing db/pin-auth
function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}
loadEnvLocal();

import { getDb } from "../src/db";
import { products, videoAssets, videoBriefs } from "../src/db/schema";
import {
  PIN_COOKIE_NAME,
  derivePinToken,
  getConfiguredPin,
} from "../src/lib/pin-auth";
import {
  computeBriefVersion,
  computeImageQaFingerprint,
  computeSceneFingerprint,
} from "../src/lib/ai/skills/human-realism-critic.skill";
import {
  MOTION_QA_RUBRIC_VERSION,
  computeClipVersion,
  reconcileMotionQaBatchResponse,
} from "../src/lib/ai/video-motion-qa-shared";
import {
  checkSceneMediaLock,
  sanitizeAllowedScenePatch,
  updateVideoAssetAtomic,
  updateVideoBriefAtomic,
} from "../src/lib/db/optimistic-jsonb";
import type {
  SceneAsset,
  SceneMotionQaReport,
  TryOnQaReport,
  VideoBriefScene,
} from "../src/types/agent";

const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3099";

async function buildAuthCookie(): Promise<string> {
  const pin = getConfiguredPin();
  if (!pin) return "";
  const token = await derivePinToken(pin);
  return `${PIN_COOKIE_NAME}=${token}`;
}

async function apiJson(
  urlPath: string,
  opts: { method: string; body?: unknown; cookie: string }
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: opts.method,
    headers: {
      "Content-Type": "application/json",
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { rawText: text.slice(0, 300) };
  }
  return { status: res.status, json };
}

async function main() {
  const db = getDb();
  const cookie = await buildAuthCookie();
  const results: Array<{ id: string; status: "PASS" | "FAIL"; detail: string }> = [];

  const scene1: VideoBriefScene = {
    sceneNumber: 1,
    title: "Scene 1 Original",
    durationSec: 4,
    recommendedClipSec: 4,
    shotType: "Full-body 9:16",
    cameraMovement: "Static locked tripod",
    actionDescription: "Shift weight gently onto right leg",
    expressionAndGaze: "Brief warm smile then calm poise",
    microActions: ["Touch bag strap"],
    speakingMode: "silent_broll",
    voice: "",
    onScreenText: "Look 1",
    imagePrompt: "Full body 9:16 photo",
    veoVideoPrompt: "0-2s: Shift weight gently. 2-4s: Settle calmly.",
  };

  const scene2: VideoBriefScene = {
    sceneNumber: 2,
    title: "Scene 2 Original",
    durationSec: 4,
    recommendedClipSec: 4,
    shotType: "Medium shot 9:16",
    cameraMovement: "Static locked tripod",
    actionDescription: "Touch fabric collar lightly",
    expressionAndGaze: "Glance at collar then camera",
    microActions: ["Smooth lapel"],
    speakingMode: "silent_broll",
    voice: "",
    onScreenText: "Look 2",
    imagePrompt: "Medium shot 9:16 photo",
    veoVideoPrompt: "0-2s: Smooth collar gently. 2-4s: Hold calm gaze.",
  };

  let tempProductId: number | null = null;

  try {
    // Seed temporary isolated campaign in Neon Postgres (cleaned up in finally)
    const [prod] = await db
      .insert(products)
      .values({
        name: `[R01-R02-CONCURRENCY-TEST] ${Date.now()}`,
        category: "clothing",
        imageUrls: ["https://example.com/r01-r02-test-prod.jpg"],
        analysis: {
          summary: "Test Shirt",
          garmentType: "Test Shirt",
          exactDimensions: "Standard",
          colorPalette: ["White"],
          materialEstimate: "Cotton",
          silhouetteAndFit: "Relaxed",
          patternAndDesignLock: ["White button shirt"],
          priceSegment: "Mid",
          targetAudience: "Young women",
          usp: ["Breathable"],
          painPointsSolved: ["Easy styling"],
          recommendedAesthetics: ["Minimalist"],
          reviewAngles: ["Fit & fabric"],
          englishProductLockPrompt: "White cotton button shirt",
          recommendedConcepts: [],
        },
      })
      .returning();
    tempProductId = prod.id;

    const [brief] = await db
      .insert(videoBriefs)
      .values({
        productId: prod.id,
        format: "fashion_try_on",
        scenario: "koc_home",
        aestheticStyle: "Minimalist",
        targetAudience: "Young women",
        conceptSummary: "Concurrency test brief",
        hook3s: "Test hook",
        cta: "Test CTA",
        deliveryMode: "visual_music_only",
        asmrPreset: "none",
        totalDurationSec: 8,
        scenes: [scene1, scene2],
      })
      .returning();

    const [asset] = await db
      .insert(videoAssets)
      .values({
        briefId: brief.id,
        sceneAssets: [
          { sceneNumber: 1, status: "idle" },
          { sceneNumber: 2, status: "idle" },
        ],
      })
      .returning();

    // Verify dev server & script point to the EXACT SAME Neon Postgres DB by fetching our newly created campaign ID
    const dbIdentityProbe = await apiJson(`/api/products/${prod.id}`, {
      method: "GET",
      cookie,
    });
    assert.equal(
      dbIdentityProbe.status,
      200,
      `Dev server DB identity probe failed (${dbIdentityProbe.status}): ${JSON.stringify(dbIdentityProbe.json)}`
    );
    const probedProduct = dbIdentityProbe.json.product as { id?: number; name?: string } | undefined;
    assert.equal(probedProduct?.id, prod.id, "Dev server and script must read the exact same product ID from Neon DB");
    assert.equal(probedProduct?.name, prod.name, "Dev server and script must share the exact same Neon DB");
    results.push({
      id: "DB-IDENTITY Script & Dev Server Shared Neon DB Verified",
      status: "PASS",
      detail: `Verified isolated campaign productId=${prod.id}, briefId=${brief.id}, assetId=${asset.id} via live dev server GET /api/products/${prod.id}`,
    });

    // === R01-A: Live HTTP overlapping writes to SC-01 & SC-02 on angle & veo ===
    const [ang1, ang2] = await Promise.all([
      apiJson("/api/producer/angle", {
        method: "POST",
        cookie,
        body: {
          briefId: brief.id,
          sceneNumber: 1,
          manualImageUrl: "https://example.com/r01-sc1-v1.jpg",
        },
      }),
      apiJson("/api/producer/angle", {
        method: "POST",
        cookie,
        body: {
          briefId: brief.id,
          sceneNumber: 2,
          manualImageUrl: "https://example.com/r01-sc2-v1.jpg",
        },
      }),
    ]);
    assert.equal(ang1.status, 200, `SC-01 angle upload failed: ${JSON.stringify(ang1.json)}`);
    assert.equal(ang2.status, 200, `SC-02 angle upload failed: ${JSON.stringify(ang2.json)}`);

    const [veo1, veo2] = await Promise.all([
      apiJson("/api/producer/veo", {
        method: "POST",
        cookie,
        body: {
          briefId: brief.id,
          sceneNumber: 1,
          action: "upload_pro",
          videoUrl: "https://example.com/r01-clip1-v1.mp4",
        },
      }),
      apiJson("/api/producer/veo", {
        method: "POST",
        cookie,
        body: {
          briefId: brief.id,
          sceneNumber: 2,
          action: "upload_pro",
          videoUrl: "https://example.com/r01-clip2-v1.mp4",
        },
      }),
    ]);
    assert.equal(veo1.status, 200);
    assert.equal(veo2.status, 200);

    const [afterUploadAsset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.id, asset.id))
      .limit(1);
    const sa1After = afterUploadAsset.sceneAssets.find((s) => s.sceneNumber === 1);
    const sa2After = afterUploadAsset.sceneAssets.find((s) => s.sceneNumber === 2);
    assert.equal(sa1After?.angleImageUrl, "https://example.com/r01-sc1-v1.jpg");
    assert.equal(sa2After?.angleImageUrl, "https://example.com/r01-sc2-v1.jpg");
    assert.equal(sa1After?.videoUrl, "https://example.com/r01-clip1-v1.mp4");
    assert.equal(sa2After?.videoUrl, "https://example.com/r01-clip2-v1.mp4");
    results.push({
      id: "R01-A Live HTTP Overlapping Asset Uploads",
      status: "PASS",
      detail: "Concurrent SC-01 & SC-02 angle + video uploads preserved both scenes cleanly",
    });

    // === R01-B: Forced overlapping CAS write window for SC-01 QA & SC-02 QA ===
    const fakeQa = (score: number, imgUrl: string): TryOnQaReport => ({
      overallScore: score,
      passed: true,
      kocIdentityMatch: score,
      patternAndPrintMatch: score,
      silhouetteAndCutMatch: score,
      colorAccuracy: score,
      issues: [],
      verdict: `QA ${score}`,
      evaluatedImageUrl: imgUrl,
    });
    const [cas1, cas2] = await Promise.all([
      updateVideoAssetAtomic({
        assetId: asset.id,
        beforeWriteDelayMs: 140,
        computeNext: (latest) => {
          const next: SceneAsset[] = latest.sceneAssets.map((s) =>
            s.sceneNumber === 1
              ? { ...s, qaReport: fakeQa(93, "https://example.com/r01-sc1-v1.jpg") }
              : s
          );
          return { nextSceneAssets: next, result: 1 };
        },
      }),
      updateVideoAssetAtomic({
        assetId: asset.id,
        beforeWriteDelayMs: 140,
        computeNext: (latest) => {
          const next: SceneAsset[] = latest.sceneAssets.map((s) =>
            s.sceneNumber === 2
              ? { ...s, qaReport: fakeQa(95, "https://example.com/r01-sc2-v1.jpg") }
              : s
          );
          return { nextSceneAssets: next, result: 2 };
        },
      }),
    ]);
    assert.ok(
      cas1.attempts >= 2 || cas2.attempts >= 2,
      `Expected CAS contention retry (attempts=${cas1.attempts},${cas2.attempts})`
    );
    const [afterQaAsset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.id, asset.id))
      .limit(1);
    assert.equal(
      afterQaAsset.sceneAssets.find((s) => s.sceneNumber === 1)?.qaReport?.overallScore,
      93
    );
    assert.equal(
      afterQaAsset.sceneAssets.find((s) => s.sceneNumber === 2)?.qaReport?.overallScore,
      95
    );
    results.push({
      id: "R01-B Deterministic CAS Overlap Retry (SC-01 & SC-02 QA)",
      status: "PASS",
      detail: `CAS retry resolved overlapping QA writes (attempts=${cas1.attempts},${cas2.attempts}) with zero data loss`,
    });

    // === R01-C: Media swapped mid-Vision -> stale QA skipped and NOT saved onto new media ===
    const capturedImgUrl = "https://example.com/r01-sc1-v1.jpg";
    const swapRes = await apiJson("/api/producer/angle", {
      method: "POST",
      cookie,
      body: {
        briefId: brief.id,
        sceneNumber: 1,
        manualImageUrl: "https://example.com/r01-sc1-v2.jpg",
      },
    });
    assert.equal(swapRes.status, 200);
    const staleCheck = await updateVideoAssetAtomic<{ mediaChanged: boolean }>({
      assetId: asset.id,
      computeNext: (latest) => {
        const cur = latest.sceneAssets.find((s) => s.sceneNumber === 1);
        if (!cur || cur.angleImageUrl !== capturedImgUrl) {
          return { skip: true, result: { mediaChanged: true } };
        }
        return {
          nextSceneAssets: latest.sceneAssets,
          result: { mediaChanged: false },
        };
      },
    });
    assert.equal(staleCheck.skipped, true);
    assert.equal(staleCheck.result?.mediaChanged, true);
    const [afterSwapAsset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.id, asset.id))
      .limit(1);
    assert.equal(
      afterSwapAsset.sceneAssets.find((s) => s.sceneNumber === 1)?.angleImageUrl,
      "https://example.com/r01-sc1-v2.jpg"
    );
    assert.equal(
      afterSwapAsset.sceneAssets.find((s) => s.sceneNumber === 1)?.qaReport ?? null,
      null
    );
    results.push({
      id: "R01-C Mid-Flight Image Swap Stale Rejection",
      status: "PASS",
      detail: "Swapped SC-01 image rejected old QA save and preserved qaReport=null on new image",
    });

    // Clear clips on SC-01 & SC-02 so R02 prompt edit tests run on an unlocked brief first
    await Promise.all([
      apiJson("/api/producer/veo", {
        method: "POST",
        cookie,
        body: { briefId: brief.id, sceneNumber: 1, action: "delete_video" },
      }),
      apiJson("/api/producer/veo", {
        method: "POST",
        cookie,
        body: { briefId: brief.id, sceneNumber: 2, action: "delete_video" },
      }),
    ]);

    // === R02-A: Live HTTP — Two tabs saving DIFFERENT scenes simultaneously + allowlist ===
    const fp1Init = computeSceneFingerprint(scene1);
    const fp2Init = computeSceneFingerprint(scene2);
    const initialBriefVersion = computeBriefVersion(brief);

    const [diffTab1, diffTab2] = await Promise.all([
      apiJson(`/api/products/${prod.id}/brief`, {
        method: "PATCH",
        cookie,
        body: {
          briefId: brief.id,
          scenePatch: {
            sceneNumber: 1,
            expectedSceneFingerprint: fp1Init,
            patch: {
              veoVideoPrompt: "0-2s: Tab 1 edited SC-01 cleanly. 2-4s: Settle.",
              title: "SHOULD_BE_IGNORED_BY_ALLOWLIST",
              sceneRole: "intro_bundle",
            },
          },
        },
      }),
      apiJson(`/api/products/${prod.id}/brief`, {
        method: "PATCH",
        cookie,
        body: {
          briefId: brief.id,
          scenePatch: {
            sceneNumber: 2,
            expectedSceneFingerprint: fp2Init,
            patch: {
              veoVideoPrompt: "0-2s: Tab 2 edited SC-02 cleanly. 2-4s: Settle.",
            },
          },
        },
      }),
    ]);
    assert.equal(diffTab1.status, 200, `R02-A Tab1 failed: ${JSON.stringify(diffTab1.json)}`);
    assert.equal(diffTab2.status, 200, `R02-A Tab2 failed: ${JSON.stringify(diffTab2.json)}`);

    const [briefAfterDiff] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, brief.id))
      .limit(1);
    const s1AfterDiff = briefAfterDiff.scenes.find((s) => s.sceneNumber === 1)!;
    const s2AfterDiff = briefAfterDiff.scenes.find((s) => s.sceneNumber === 2)!;
    assert.equal(s1AfterDiff.veoVideoPrompt, "0-2s: Tab 1 edited SC-01 cleanly. 2-4s: Settle.");
    assert.equal(s2AfterDiff.veoVideoPrompt, "0-2s: Tab 2 edited SC-02 cleanly. 2-4s: Settle.");
    assert.equal(s1AfterDiff.title, "Scene 1 Original", "Disallowed title field must be stripped");
    assert.equal(s1AfterDiff.sceneRole, undefined, "Disallowed sceneRole must be stripped");
    results.push({
      id: "R02-A Two Tabs Saving Different Scenes Concurrently + Allowlist",
      status: "PASS",
      detail: "Both SC-01 & SC-02 patches returned 200 and merged cleanly; disallowed fields stripped",
    });

    // === R02-B: Missing token 400 + Two tabs saving SAME scene simultaneously -> one 200, one 409 ===
    const missingTokenRes = await apiJson(`/api/products/${prod.id}/brief`, {
      method: "PATCH",
      cookie,
      body: {
        briefId: brief.id,
        scenePatch: {
          sceneNumber: 1,
          patch: { veoVideoPrompt: "Should fail 400" },
        },
      },
    });
    assert.equal(missingTokenRes.status, 400, "Missing expectedSceneFingerprint must return 400");

    const fp1Current = computeSceneFingerprint(s1AfterDiff);
    const [sameTabA, sameTabB] = await Promise.all([
      apiJson(`/api/products/${prod.id}/brief`, {
        method: "PATCH",
        cookie,
        body: {
          briefId: brief.id,
          scenePatch: {
            sceneNumber: 1,
            expectedSceneFingerprint: fp1Current,
            patch: { veoVideoPrompt: "0-2s: Same-scene edit from Tab A. 2-4s: Settle." },
          },
        },
      }),
      apiJson(`/api/products/${prod.id}/brief`, {
        method: "PATCH",
        cookie,
        body: {
          briefId: brief.id,
          scenePatch: {
            sceneNumber: 1,
            expectedSceneFingerprint: fp1Current,
            patch: { veoVideoPrompt: "0-2s: Same-scene edit from Tab B. 2-4s: Settle." },
          },
        },
      }),
    ]);
    const statuses = [sameTabA.status, sameTabB.status].sort((a, b) => a - b);
    assert.deepEqual(
      statuses,
      [200, 409],
      `Expected [200, 409] for same-scene race, got ${JSON.stringify(statuses)}`
    );
    const conflictResp = sameTabA.status === 409 ? sameTabA.json : sameTabB.json;
    assert.equal(conflictResp.conflict, true);
    assert.ok(Boolean(conflictResp.latestScene), "409 must return latestScene for draft comparison");
    results.push({
      id: "R02-B Missing Token 400 + Two Tabs Saving Same Scene",
      status: "PASS",
      detail: "Missing version token -> 400; concurrent same-scene saves -> exact [200, 409] with latestScene",
    });

    // === R02-C: Old tab full-brief autosave with stale expectedBriefVersion -> 409 ===
    const staleFullSave = await apiJson(`/api/products/${prod.id}/brief`, {
      method: "PATCH",
      cookie,
      body: {
        briefId: brief.id,
        expectedBriefVersion: initialBriefVersion, // stale version from before R02-A/B!
        hook3s: "Stale old tab hook overwrite attempt",
        scenes: [scene1, scene2],
      },
    });
    assert.equal(staleFullSave.status, 409, `Expected 409 for stale autosave, got ${staleFullSave.status}`);
    assert.equal(staleFullSave.json.conflict, true);
    const [briefAfterStale] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, brief.id))
      .limit(1);
    assert.equal(briefAfterStale.hook3s, "Test hook", "Stale old tab autosave must not overwrite DB");
    results.push({
      id: "R02-C Stale Old-Tab Full-Brief Autosave Rejected (409)",
      status: "PASS",
      detail: "Old-tab full PATCH rejected with HTTP 409 and DB preserved newer edits",
    });

    // === R02-D: Controlled barrier race — Save reads UNLOCKED state, pauses, approve_images completes, save resumes -> blocked atomically & 409 ===
    const s2BeforeApprove = briefAfterStale.scenes.find((s) => s.sceneNumber === 2)!;
    const fp2Preview = computeSceneFingerprint(s2BeforeApprove);
    const originalPromptBeforeRace = s2BeforeApprove.veoVideoPrompt;

    let readUnlockedSawApprovedFalse = false;
    let approveFinishedDuringPause = false;

    const racedSave = await updateVideoBriefAtomic<
      { kind: "locked" } | { kind: "conflict" } | { kind: "ok" }
    >({
      briefId: brief.id,
      productId: prod.id,
      requireMediaUnlocked: { scope: "scene", sceneNumber: 2 },
      computeNext: async (latestBrief) => {
        const [latestAsset] = await db
          .select()
          .from(videoAssets)
          .where(eq(videoAssets.briefId, latestBrief.id))
          .limit(1);
        const lock = checkSceneMediaLock(latestAsset, 2);
        if (lock.locked) {
          return { skip: true, result: { kind: "locked" } };
        }
        readUnlockedSawApprovedFalse = true;
        const currentTarget = latestBrief.scenes.find((s) => s.sceneNumber === 2)!;
        if (computeSceneFingerprint(currentTarget) !== fp2Preview) {
          return { skip: true, result: { kind: "conflict" } };
        }
        const cleanPatch = sanitizeAllowedScenePatch({
          veoVideoPrompt: "0-2s: RACED_OVERWRITE_MUST_NOT_COMMIT. 2-4s: Settle.",
        });
        const nextScenes = latestBrief.scenes.map((s) =>
          s.sceneNumber === 2 ? { ...s, ...cleanPatch } : s
        );
        return {
          setValues: { scenes: nextScenes },
          result: { kind: "ok" },
        };
      },
      onBeforeAtomicWrite: async (attempt) => {
        if (attempt === 1) {
          // Barrier: save request already read imagesApproved=false; now complete approve_images via live HTTP!
          const approveRes = await apiJson("/api/producer/tryon", {
            method: "POST",
            cookie,
            body: {
              briefId: brief.id,
              action: "approve_images",
              approved: true,
            },
          });
          assert.equal(
            approveRes.status,
            200,
            `approve_images failed: ${JSON.stringify(approveRes.json)}`
          );
          approveFinishedDuringPause = true;
        }
      },
    });

    assert.equal(readUnlockedSawApprovedFalse, true, "Save must have read unlocked state first");
    assert.equal(approveFinishedDuringPause, true, "approve_images must have completed during pause");
    assert.equal(racedSave.attempts, 2, "Attempt 1 CTE must match 0 rows and attempt 2 must detect lock");
    assert.equal(racedSave.skipped, true);
    assert.equal(racedSave.result?.kind, "locked");

    const [briefAfterRace] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, brief.id))
      .limit(1);
    assert.equal(
      briefAfterRace.scenes.find((s) => s.sceneNumber === 2)?.veoVideoPrompt,
      originalPromptBeforeRace,
      "DB prompt MUST remain exact pre-save version after raced approve_images"
    );

    const applyAfterLock = await apiJson(`/api/products/${prod.id}/brief`, {
      method: "PATCH",
      cookie,
      body: {
        briefId: brief.id,
        scenePatch: {
          sceneNumber: 2,
          expectedSceneFingerprint: fp2Preview,
          patch: { veoVideoPrompt: "0-2s: Attempted apply after approval. 2-4s: Settle." },
        },
      },
    });
    assert.equal(applyAfterLock.status, 409, `Expected 409 locked, got ${applyAfterLock.status}`);
    assert.equal(applyAfterLock.json.locked, true);
    assert.equal(applyAfterLock.json.conflict, true);
    results.push({
      id: "R02-D Barrier Race (Read Unlocked -> Approve -> Atomic CTE Rejects & HTTP 409)",
      status: "PASS",
      detail:
        "Paused save after reading unlocked state; live approve_images committed; Postgres FOR SHARE CTE updated 0 rows -> locked & HTTP 409, DB prompt untouched",
    });

    // === R05-LIVE-CACHE: Live HTTP /api/producer/motion-qa cache hit after prompt edit (0 Vision calls) ===
    const clipUrlCache = "https://example.com/r05-cached-clip.mp4";
    const s1ForCache = briefAfterRace.scenes.find((s) => s.sceneNumber === 1)!;
    const oldPromptFp = computeSceneFingerprint(s1ForCache);
    const cachedReportSeed: SceneMotionQaReport = {
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion: computeClipVersion(clipUrlCache),
      promptFingerprint: oldPromptFp,
      imageQaFingerprint: computeImageQaFingerprint(null),
      status: "complete",
      measuredDurationSec: 4.0,
      summaryVi: "Quan sát clip từ cache: chân chạm đất ổn, hơi gượng cổ tay giây 1.5",
      attribution: "motion_model",
      attributionNoteVi: "Lỗi nhẹ ở giây 1.5",
      findings: [
        {
          code: "MQ_HANDS",
          severity: "warning",
          startSec: 1.5,
          endSec: 2.3,
          confidence: "medium",
          evidence: "Wrist looked stiff",
          suggestionVi: "Thả lỏng cổ tay",
          source: "clip",
        },
      ],
      suggestedFixPrompt: "0-2s: Lip corners lift first then relax wrist naturally. 2-4s: Settle.",
      suggestedFixCriticScore: 72,
      checkedAt: new Date().toISOString(),
    };

    // Seed videoUrl + cached motionQa on SC-01, then change SC-01 prompt in DB while keeping clip identical
    await db
      .update(videoAssets)
      .set({
        sceneAssets: [
          {
            sceneNumber: 1,
            status: "done",
            angleImageUrl: "https://example.com/r01-sc1-v2.jpg",
            videoUrl: clipUrlCache,
            motionQa: cachedReportSeed,
          },
          {
            sceneNumber: 2,
            status: "image_ready",
            angleImageUrl: "https://example.com/r01-sc2-v1.jpg",
          },
        ],
      })
      .where(eq(videoAssets.id, asset.id));

    await db
      .update(videoBriefs)
      .set({
        scenes: briefAfterRace.scenes.map((s) =>
          s.sceneNumber === 1
            ? { ...s, veoVideoPrompt: "0-2s: Prompt updated after clip QA. 2-4s: Calm poise." }
            : s
        ),
      })
      .where(eq(videoBriefs.id, brief.id));

    const cacheApiRes = await apiJson("/api/producer/motion-qa", {
      method: "POST",
      cookie,
      body: {
        briefId: brief.id,
        sceneNumbers: [1],
        forceRefresh: false,
      },
    });
    assert.equal(cacheApiRes.status, 200, `motion-qa cache call failed: ${JSON.stringify(cacheApiRes.json)}`);
    const apiResults = (cacheApiRes.json.results ?? {}) as Record<string, SceneMotionQaReport>;
    const sc1Res = apiResults["1"];
    assert.ok(Boolean(sc1Res), "results['1'] must be returned from cache");
    assert.equal(sc1Res.fromCache, true, "Must serve from cache without Vision");
    assert.equal(sc1Res.suggestionsStale, true, "Prompt change must flag suggestionsStale");
    assert.ok(Boolean(sc1Res.suggestionNoteVi), "Must include suggestionNoteVi for UI");
    assert.ok(!/lip\s+corners?\s+lift\s+first/i.test(sc1Res.suggestedFixPrompt || ""), "Cached suggestion must be re-validated for current prompt");

    const uiReconciled = reconcileMotionQaBatchResponse({
      prevOverrides: {},
      requestedScenes: [1],
      videoAsset: cacheApiRes.json.videoAsset as { sceneAssets?: SceneAsset[] },
      results: apiResults,
      staleScenes: (cacheApiRes.json.staleScenes as number[]) ?? [],
    });
    assert.deepEqual(uiReconciled.summary.cachedScenes, [1]);
    assert.equal(uiReconciled.nextOverrides[1].fromCache, true);
    assert.equal(uiReconciled.nextOverrides[1].suggestionsStale, true);
    results.push({
      id: "R05-LIVE-CACHE Live HTTP Motion QA Cache Re-Run After Prompt Change",
      status: "PASS",
      detail: `HTTP 200 fromCache=true, suggestionsStale=true, budgetUsedMs=${cacheApiRes.json.budgetUsedMs} (0 Vision calls), UI reconciled results['1'] cleanly`,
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
  } finally {
    if (tempProductId !== null) {
      await db.delete(products).where(eq(products.id, tempProductId));
      const [remainingProd] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, tempProductId))
        .limit(1);
      if (remainingProd) {
        throw new Error(`Cleanup failed: temporary productId=${tempProductId} still exists in DB!`);
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
