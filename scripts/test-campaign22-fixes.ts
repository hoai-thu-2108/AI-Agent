import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { eq } from "drizzle-orm";
import { getDb } from "../src/db";
import { kocProfiles, products, videoBriefs, videoAssets } from "../src/db/schema";
import {
  buildCameraFramingDirective,
  buildKocBodyProportionLockDirective,
  extractSingleMomentExpressionForStill,
} from "../src/lib/ai/body-proportion-lock";
import {
  buildConciseQaFixDirectives,
  buildLookbookFlowImagePrompt,
} from "../src/lib/lookbook-prompt";
import {
  buildFullVeoScenePrompt,
  normalizeTimelineSmileArc,
} from "../src/lib/ai/veo-prompt-builder";
import {
  formatAssignedChoreographyPromptBlock,
  type AssignedSceneChoreography,
} from "../src/lib/ai/expression-choreography-bank";
import { evaluateTryOnFidelity } from "../src/lib/ai/video-producer";
import type { LookbookCampaignConfig, VideoBriefScene } from "../src/types/agent";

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

async function main() {
  const db = getDb();
  const [koc] = await db.select().from(kocProfiles).limit(1);
  const [prod22] = await db.select().from(products).where(eq(products.id, 22));
  const [brief22] = await db.select().from(videoBriefs).where(eq(videoBriefs.productId, 22));
  const [asset22] = brief22
    ? await db.select().from(videoAssets).where(eq(videoAssets.briefId, brief22.id))
    : [];

  assert.ok(koc?.fullBodyImageUrl, "Missing KOC Xu full-body photo in DB");
  assert.ok(prod22 && brief22 && asset22, "Missing Campaign 22 in DB");

  const cfg22 = (prod22.analysis as { lookbookConfig?: LookbookCampaignConfig })?.lookbookConfig!;
  const look2 = brief22.scenes.find((s) => s.sceneNumber === 2)!;
  const look5 = brief22.scenes.find((s) => s.sceneNumber === 5)!;

  // 1. Issue 1: Body Lock, Unified 65–68% Outdoor Framing, Single-Moment Still Expression
  await test("Issue1.1 Unified 65–68% outdoor framing (no 52–60%/52–58%/<65% cap) + Body Lock", () => {
    const outdoorCfg: LookbookCampaignConfig = {
      ...cfg22,
      backgroundType: "outdoor_custom",
      outdoorCameraMode: "locked_match_cut",
    };
    const dynCfg: LookbookCampaignConfig = {
      ...cfg22,
      backgroundType: "outdoor_custom",
      outdoorCameraMode: "dynamic_travel_angle",
    };

    for (const c of [cfg22, outdoorCfg, dynCfg]) {
      const p = buildLookbookFlowImagePrompt({
        scene: look2,
        scenes: brief22.scenes,
        assignedItem: prod22.stylingItems?.[1] ?? null,
        lookbookConfig: c,
        stylingItems: prod22.stylingItems ?? [],
        kocName: koc.name,
        kocHeightCm: koc.heightCm,
        kocWeightKg: koc.weightKg,
        characterDna: koc.characterDna,
      });
      assert.ok(!p.includes("52–60%"), "Must NOT contain legacy 52–60% outdoor shrink");
      assert.ok(!p.includes("52–58%"), "Must NOT contain legacy 52–58% outdoor shrink");
      assert.ok(!p.includes(">65%"), "Must NOT contain legacy >65% cap");
      assert.ok(!p.includes("~7.5–8"), "Must NOT use unverified fixed head-count guess");
      assert.ok(!p.includes("~52–54%"), "Must NOT use unverified fixed leg-% guess");
      if (c.backgroundType === "outdoor_custom") {
        assert.ok(p.includes("65–68%"), "Outdoor full-body must enforce 65–68% scale");
      } else {
        assert.ok(!p.includes("65–68%"), "Indoor/cafe must NOT force default 65–68% scale");
      }
      assert.ok(
        p.includes("EXACT KOC BODY PROPORTION LOCK") &&
          p.includes("elbow, wrist, knee, and ankle"),
        "Must include full anatomical Body Proportion Lock"
      );
      assert.ok(
        p.includes("SINGLE static candid expression"),
        "Static image prompt must lock ONE single expression at capture time"
      );
    }

    // Strictly > 95% boundary check (score === 95 MUST trigger repair; 96 must NOT)
    const fixesAt95 = buildConciseQaFixDirectives({
      overallScore: 95,
      passed: true,
      kocIdentityMatch: 98,
      patternAndPrintMatch: 98,
      silhouetteAndCutMatch: 98,
      colorAccuracy: 98,
      issues: [],
      verdict: "ok",
      bodyProportionQa: {
        score: 95,
        passed: false,
        measurementMethodVi: "Height-normalized",
        visibleLandmarks: ["đầu/thân"],
        occludedLandmarks: [],
        issues: ["Hơi nén thân trên"],
        fixPrompt: "Restore exact 1m67/48kg torso-to-leg ratio",
      },
    });
    assert.ok(
      fixesAt95.some((l) => l.includes("[Body Proportions · 95%")),
      "Boundary score=95 MUST trigger Body Proportion QA repair (target >95%)"
    );
    const fixesAt96 = buildConciseQaFixDirectives({
      overallScore: 96,
      passed: true,
      kocIdentityMatch: 98,
      patternAndPrintMatch: 98,
      silhouetteAndCutMatch: 98,
      colorAccuracy: 98,
      issues: [],
      verdict: "ok",
      bodyProportionQa: {
        score: 96,
        passed: true,
        measurementMethodVi: "Height-normalized",
        visibleLandmarks: ["đầu/thân"],
        occludedLandmarks: [],
        issues: [],
        fixPrompt: "",
      },
    });
    assert.equal(fixesAt96.length, 0, "score=96 (>95%) must NOT trigger repair");

    const singleExpr = extractSingleMomentExpressionForStill(
      "Soft open-tooth smile transitioning to playful cheek puff"
    );
    assert.ok(!/playful cheek puff/i.test(singleExpr), `Expected single moment, got: ${singleExpr}`);
    assert.ok(
      buildKocBodyProportionLockDirective({ context: "video" }).includes("BODY LOCK")
    );
    assert.ok(
      buildCameraFramingDirective({ isOutdoorCustom: true }).includes("65–68%")
    );
  });

  // 2. Issue 2: Step 1 -> Step 2 client flow + timeout budgets & 504 HTML handling
  await test("Issue2 Step 1->2 tab switch has 0 blocking fetch, suggest has totalBudgetMs<=24s, StudioClient handles 504 HTML", () => {
    const studioSrc = fs.readFileSync(path.resolve("src/components/StudioClient.tsx"), "utf8");
    assert.ok(
      studioSrc.includes('onGoToStep2={() => {\n            setActiveTab("director");\n            setDirectorSubTab("concept");\n          }}') ||
        studioSrc.includes('onGoToStep2={() => {\r\n            setActiveTab("director");\r\n            setDirectorSubTab("concept");\r\n          }}'),
      "Step 1->2 button must be pure client tab switch"
    );
    assert.ok(
      studioSrc.includes("AbortSignal.timeout(55_000)") &&
        studioSrc.includes("Quá thời gian xử lý trên server khi sinh lại Storyboard"),
      "Regenerate storyboard must guard 504 HTML & timeout"
    );

    const suggestSrc = fs.readFileSync(
      path.resolve("src/app/api/products/lookbook/suggest/route.ts"),
      "utf8"
    );
    assert.ok(
      suggestSrc.includes("totalBudgetMs: 24_000"),
      "Lookbook suggest route must cap totalBudgetMs <= 24s under maxDuration=30"
    );
  });

  // 3. Issue 3: Campaign 22 Look 2 & Look 5 smile deduplication, release beat & idempotency
  await test("Issue3.1 Campaign 22 Look 2 & Look 5 Veo prompt removes stacked double-smile & adds explicit release", () => {
    const compiledLook2 = buildFullVeoScenePrompt({
      scene: look2,
      productName: prod22.name,
      productCategory: prod22.category,
      productAnalysis: prod22.analysis,
      stylingItems: prod22.stylingItems ?? [],
      kocName: koc.name,
      kocHeightCm: koc.heightCm,
      kocWeightKg: koc.weightKg,
      characterDna: koc.characterDna,
      deliveryMode: brief22.deliveryMode,
    });

    assert.ok(
      !compiledLook2.includes("radiant open-tooth smile"),
      "Look 2 compiled prompt (including Target scene expression & gaze) must NOT contain conflicting 'radiant open-tooth smile'"
    );
    assert.ok(
      /Open naturally from Frame 1's existing smile|releasing lips and cheeks early/i.test(compiledLook2),
      "Look 2 must handle smiling Start Frame with early lip/cheek release"
    );
    assert.ok(
      /Expression Release \(2\.8-4\.0s\)|release.*smile|softens/i.test(compiledLook2),
      "Look 2 must include explicit smile release back to relaxed poise"
    );
    assert.ok(
      compiledLook2.includes("BODY LOCK"),
      "Veo prompt must include Body Proportion Lock"
    );

    // Idempotency check (R04): recompiling compiledLook2 produces identical output
    const recompiled = buildFullVeoScenePrompt({
      scene: { ...look2, veoVideoPrompt: compiledLook2 },
      productName: prod22.name,
      productCategory: prod22.category,
      productAnalysis: prod22.analysis,
      stylingItems: prod22.stylingItems ?? [],
      kocName: koc.name,
      kocHeightCm: koc.heightCm,
      kocWeightKg: koc.weightKg,
      characterDna: koc.characterDna,
      deliveryMode: brief22.deliveryMode,
    });
    assert.equal(recompiled, compiledLook2, "Recompiling Look 2 prompt must be 100% idempotent");

    // Look 5 check
    const compiledLook5 = buildFullVeoScenePrompt({
      scene: look5,
      productName: prod22.name,
      productCategory: prod22.category,
      productAnalysis: prod22.analysis,
      stylingItems: prod22.stylingItems ?? [],
      kocName: koc.name,
      kocHeightCm: koc.heightCm,
      kocWeightKg: koc.weightKg,
      characterDna: koc.characterDna,
      deliveryMode: brief22.deliveryMode,
    });
    assert.ok(
      /Expression Release \(2\.8-4\.0s\)/i.test(compiledLook5),
      "Look 5 must include explicit smile release beat"
    );

    // MotionPlan branch check
    const mpScene: VideoBriefScene = {
      ...look2,
      veoVideoPrompt: "",
      motionPlan: {
        version: 4,
        intent: "Show burgundy outfit fit",
        startingPose: "Standing centered",
        primaryAction: "Weight shift and gentle turn",
        startEvidence: "planned",
        settleState: "Relaxed neutral center stance",
        phases: [
          { startSec: 0, endSec: 1.5, action: "Soft smile while shifting weight" },
          { startSec: 1.5, endSec: 3.0, action: "Turn slightly with a brief smile" },
          { startSec: 3.0, endSec: 4.0, action: "Settle back to center" },
        ],
      },
    };
    const mpPrompt = buildFullVeoScenePrompt({
      scene: mpScene,
      productName: prod22.name,
      productCategory: prod22.category,
      productAnalysis: prod22.analysis,
      stylingItems: prod22.stylingItems ?? [],
      kocName: koc.name,
      kocHeightCm: koc.heightCm,
      kocWeightKg: koc.weightKg,
      characterDna: koc.characterDna,
      deliveryMode: brief22.deliveryMode,
    });
    assert.ok(
      /Expression Release \(2\.8-4\.0s\)/i.test(mpPrompt),
      "MotionPlan branch must also include explicit smile release"
    );

    // Single prolonged smile cue ("playful grin" spanning whole beat) + Start Frame already smiling
    const singleGrinFixed = normalizeTimelineSmileArc(
      "0.0-1.7s: Stands centered adjusting collar. 1.7-3.5s: Turns gently with a playful grin. 3.5-4.0s: Settles back.",
      { clipSec: 4, isLipSync: false, isClosedLipMode: false, startFrameSmiling: true }
    );
    assert.ok(
      singleGrinFixed.includes("brief ~0.9s natural smile that softens") &&
        /Match Frame 1's smile|Open naturally from Frame 1's existing smile/i.test(singleGrinFixed) &&
        singleGrinFixed.includes("Expression Release (2.8-4.0s)"),
      `Single prolonged grin + smiling Start Frame failed: ${singleGrinFixed}`
    );

    // User-edited prose preservation
    const userManual = "0.0-2.0s: Custom user pose with warm smile. 2.0-4.0s: Custom turn.";
    const userRes = normalizeTimelineSmileArc(userManual, {
      clipSec: 4,
      isLipSync: false,
      isClosedLipMode: false,
      isUserEdited: true,
    });
    assert.ok(userRes.includes(userManual), "Must preserve user_edited prose verbatim");
    assert.ok(userRes.includes("Expression Release (2.8-4.0s)"), "Must append release cue");

    // Choreography bank check (stacked smile opening + peak must be deduplicated & released)
    const sampleAssignment: AssignedSceneChoreography[] = [
      {
        sceneNumber: 2,
        isIntro: false,
        openingExpression: {
          id: "EXP_DREAMY_OFF_CAMERA_LOCK",
          labelVi: "Mơ màng cười",
          enDirective: "serene dreamy gaze with a warm genuine smile",
          mouthTone: "shy_pursed",
          vibes: ["coquette"],
          allowedTemplates: ["paper_doll_match_cut"],
          allowedDeliveryModes: ["visual_music_only"],
        },
        peakExpression: {
          id: "EXP_JOYFUL_OVER_SHOULDER_SMILE",
          labelVi: "Cười tươi",
          enDirective: "glances back with a radiant open-tooth smile",
          mouthTone: "open_smile",
          vibes: ["coquette"],
          allowedTemplates: ["paper_doll_match_cut"],
          allowedDeliveryModes: ["visual_music_only"],
        },
        primaryAction: {
          id: "ACT_SHOULDER_GLANCE",
          labelVi: "Ngoảnh vai",
          enDirective: "gentle weight shift and shoulder glance",
          axis: "body_legs",
          categories: ["clothing"],
          vibes: ["coquette"],
          allowedTemplates: ["paper_doll_match_cut"],
          allowedDeliveryModes: ["visual_music_only"],
          outdoorOnly: false,
        },
        secondaryAction: null,
      },
    ];
    const block = formatAssignedChoreographyPromptBlock(sampleAssignment, "paper_doll_match_cut");
    assert.ok(
      block.includes("NATURAL SMILE & RELEASE RULE") &&
        block.includes("[2.8-4.0s Settle & Release]") &&
        block.includes("calm composed gaze with relaxed neutral lips"),
      "Choreography bank must deduplicate stacked smiles & enforce explicit 2.8-4.0s release"
    );

    console.log("\n--- CAMPAIGN 22 LOOK 2 TIMELINE BEFORE ---\n" + look2.veoVideoPrompt);
    console.log(
      "\n--- CAMPAIGN 22 LOOK 2 TIMELINE AFTER ---\n" +
        normalizeTimelineSmileArc(look2.veoVideoPrompt, {
          clipSec: 4,
          isLipSync: false,
          isClosedLipMode: false,
        })
    );
  });

  // 4. Real Vision Body QA on Campaign 22 Look 2 image vs Xu's original Full-Body photo
  await test("Issue1.2 Real Vision Body QA on Campaign 22 Look 2 (separate Body QA vs Face Identity vs Overall)", async () => {
    const sa2 = asset22.sceneAssets.find((a) => a.sceneNumber === 2);
    assert.ok(sa2?.angleImageUrl, "Campaign 22 Look 2 image URL missing");
    const qa = await evaluateTryOnFidelity({
      tryOnImageUrl: sa2.angleImageUrl,
      kocFaceUrl: koc.faceImageUrl,
      kocFullBodyUrl: koc.fullBodyImageUrl,
      productImageUrls: [prod22.stylingItems?.[1]?.imageUrl || prod22.imageUrls[0]],
      productAnalysis: prod22.analysis!,
      productCategory: prod22.category,
      sceneFraming: look2.shotType,
    });
    assert.ok(qa.bodyProportionQa, "Expected separate bodyProportionQa report");
    console.log(
      "\n--- REAL BODY QA ON CAMPAIGN 22 LOOK 2 ---\n" +
        JSON.stringify(
          {
            overallScore: qa.overallScore,
            kocIdentityMatch_Face: qa.kocIdentityMatch,
            bodyProportionQa: qa.bodyProportionQa,
          },
          null,
          2
        )
    );
  });

  console.log(`\nALL CAMPAIGN 22 FIX TESTS PASSED (${passed}/${passed})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
