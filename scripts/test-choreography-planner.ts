import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildDanceCampaignPlan,
  verifyCampaignPlanIntegrity,
  type DanceCampaignPlan,
} from "../src/lib/ai/choreography-planner";
import {
  TIKTOK_DANCE_SOURCE_DATA,
  getDanceSegmentAt,
  sliceDanceSegments,
} from "../src/lib/ai/skills/tiktok-dance-source-data";
import {
  ACTIVE_TIKTOK_TREND_PRESETS,
  TIKTOK_TREND_PRESET_MAP,
  buildEffectiveDanceOutfitLock,
  filterStylingItemsForDance,
  resolveTrendPresetForScene,
} from "../src/lib/ai/skills/tiktok-dance-trends.skill";

let passedTests = 0;
function test(name: string, fn: () => void) {
  fn();
  passedTests++;
  console.log(`  [PASS] ${name}`);
}

console.log("=== 1. UNIT & REGRESSION TESTS (PHASE 1.5 + PHASE 2A.1) ===");

test("Source data is deeply immutable (frozen) before and after planning", () => {
  const beforeSnap = JSON.stringify(TIKTOK_DANCE_SOURCE_DATA);
  assert.equal(Object.isFrozen(TIKTOK_DANCE_SOURCE_DATA), true);
  assert.equal(Object.isFrozen(TIKTOK_DANCE_SOURCE_DATA[0]), true);
  assert.equal(
    Object.isFrozen(TIKTOK_DANCE_SOURCE_DATA[0].choreographyTimeline),
    true
  );
  buildDanceCampaignPlan({
    source: TIKTOK_DANCE_SOURCE_DATA[0],
    lookCount: 4,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  assert.equal(JSON.stringify(TIKTOK_DANCE_SOURCE_DATA), beforeSnap);
});

test("Downbeat confidence & method are explicitly labeled", () => {
  for (const src of TIKTOK_DANCE_SOURCE_DATA) {
    assert.equal(src.audioBeatMap.downbeatMethod, "inferred_4beat_onset_phase");
    assert.ok(
      src.audioBeatMap.downbeatConfidence > 0 &&
        src.audioBeatMap.downbeatConfidence <= 1
    );
  }
});

test("Pure timestamp query helpers (getDanceSegmentAt & sliceDanceSegments)", () => {
  const s1 = getDanceSegmentAt("beat_point_cheek_tap", 7.05);
  assert.equal(s1?.segmentId, "S5");
  const s2 = getDanceSegmentAt("skirt_sway_joyful_bounce", 11.5);
  assert.equal(s2?.segmentId, "S12");
  const s4 = getDanceSegmentAt("closeup_hand_heart_dance", 15.5);
  assert.equal(s4?.segmentId, "S9");

  const slice = sliceDanceSegments("beat_point_cheek_tap", 6.8, 9.4);
  assert.deepEqual(
    slice.map((s) => s.segmentId),
    ["S4", "S5", "S6", "S7", "S8"]
  );
});

test("Deprecated Bài #3 hidden from active presets & never auto-selected, legacy still readable", () => {
  assert.equal(
    ACTIVE_TIKTOK_TREND_PRESETS.some((p) => p.id === "one_hand_bag_groove"),
    false
  );
  assert.equal(TIKTOK_TREND_PRESET_MAP.one_hand_bag_groove.deprecated, true);
  const autoWithBag = resolveTrendPresetForScene({
    selectionMode: "auto_by_accessories",
    outfitText: "Burgundy top, wide-leg jeans, black leather shoulder bag",
    sceneIndex: 0,
    productCategory: "clothing",
    audioBeatMap: { bpm: 126 } as never,
  });
  assert.notEqual(autoWithBag, "one_hand_bag_groove");

  const legacyManual = resolveTrendPresetForScene({
    selectionMode: "one_hand_bag_groove",
    outfitText: "Legacy campaign",
    sceneIndex: 0,
  });
  assert.equal(legacyManual, "one_hand_bag_groove");
});

test("Bài #2 works with trousers/jeans (no requiresSkirtMovement)", () => {
  const chosen = resolveTrendPresetForScene({
    selectionMode: "auto_by_accessories",
    outfitText: "Charcoal wide-leg denim jeans and burgundy knit sweater",
    sceneIndex: 0,
    productCategory: "clothing",
    audioBeatMap: { bpm: 126 } as never,
  });
  assert.equal(chosen, "skirt_sway_joyful_bounce");
});

test("Dance Mode bag/prop stripping creates effectiveOutfitLock without mutating original", () => {
  const original =
    "Burgundy off-the-shoulder cardigan, wide-leg jeans, black leather shoulder bag with silver buckle, burgundy velvet ballet flats.";
  const effective = buildEffectiveDanceOutfitLock(original);
  assert.equal(/shoulder bag/i.test(effective), false);
  assert.equal(/cardigan/i.test(effective), true);
  assert.equal(/ballet flats/i.test(effective), true);

  const styling = [
    {
      id: "1",
      slot: "bag" as const,
      name: "Túi đen",
      searchKeyword: "tui den",
      platform: "shopee" as const,
      englishVisualLock: "black leather shoulder bag",
      imageUrl: "",
    },
    {
      id: "2",
      slot: "shoes" as const,
      name: "Giày đỏ",
      searchKeyword: "giay do",
      platform: "shopee" as const,
      englishVisualLock: "burgundy ballet flats",
      imageUrl: "",
    },
  ];
  const filtered = filterStylingItemsForDance(styling);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].slot, "shoes");
  assert.equal(styling.length, 2);
});

test("Shared pose anchor identity across looks & canonical poseAnchors registry", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[0];
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 4,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  for (let i = 0; i < plan.looks.length - 1; i++) {
    assert.equal(
      plan.looks[i].endPoseAnchorId,
      plan.looks[i + 1].startPoseAnchorId
    );
    assert.equal(
      plan.looks[i].endPoseRef,
      plan.poseAnchors[plan.looks[i].endPoseAnchorId]
    );
    assert.equal(
      plan.looks[i + 1].startPoseRef,
      plan.poseAnchors[plan.looks[i + 1].startPoseAnchorId]
    );
  }
});

test("Partial segment boundaries & micro-sliver transition_context handling", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[0]; // S3 ends 5.500s, beat at 5.492s (8ms sliver!)
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 3,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  for (const look of plan.looks) {
    for (const sl of look.choreographySlice) {
      assert.ok(sl.effectiveStartSec >= sl.originalStartSec);
      assert.ok(sl.effectiveEndSec <= sl.originalEndSec);
      assert.ok(sl.localEndSec >= sl.localStartSec);
      const effDur = sl.effectiveEndSec - sl.effectiveStartSec;
      if (effDur < 0.05 && (sl.isPartialStart || sl.isPartialEnd)) {
        assert.equal(sl.role, "transition_context");
      }
    }
  }
});

test("Duplicate boundary beats: zero duplicates across all looks (half-open [start, end))", () => {
  for (const src of TIKTOK_DANCE_SOURCE_DATA) {
    const plan = buildDanceCampaignPlan({
      source: src,
      lookCount: 5,
      supportedRenderDurationsSec: [4, 6, 8],
    });
    const integrity = verifyCampaignPlanIntegrity(plan, src);
    assert.equal(integrity.duplicateBeatCount, 0);
    const totalLookBeats = plan.looks.reduce(
      (acc, l) => acc + l.globalBeatTimestampsSec.length,
      0
    );
    assert.equal(totalLookBeats, src.audioBeatMap.beatTimestampsSec.length);
  }
});

test("Render overflow & explicit padding policy (natural_ending_hold when past sourceDurationSec)", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[0];
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 3,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  const lastLook = plan.looks[plan.looks.length - 1];
  const lastClip = lastLook.renderClips[lastLook.renderClips.length - 1];
  if (lastClip.renderEndSec > src.sourceDurationSec + 0.001) {
    assert.equal(lastClip.paddingWindow.policy, "natural_ending_hold");
    assert.ok(lastClip.paddingWindow.durationSec > 0);
    assert.equal(
      plan.warnings.some((w) => w.code === "RENDER_PADDING_PAST_SOURCE_END"),
      true
    );
  }
});

test("Motion continuity between render clips belonging to the same look (Bài #4 x 2 looks)", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[2]; // Bài #4: 21.867s
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 2,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  const multiClipLooks = plan.looks.filter((l) => l.renderClips.length >= 2);
  assert.ok(multiClipLooks.length >= 1);
  for (const look of multiClipLooks) {
    for (let c = 0; c < look.renderClips.length - 1; c++) {
      const cur = look.renderClips[c];
      const next = look.renderClips[c + 1];
      assert.equal(cur.sourceEndSec, next.sourceStartSec);
      assert.equal(cur.endPoseAnchorId, next.startPoseAnchorId);
      assert.equal(cur.outfitId, next.outfitId);
    }
  }
});

test("Render cost optimization: Bài #4 x 3 looks avoids unnecessary 8.1s -> 2-clip split", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[2]; // Bài #4: 21.867s
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 3,
    supportedRenderDurationsSec: [4, 6, 8],
  });
  // Before Phase 2A.1: Look 1 was 8.12s -> 4 total render clips (26s).
  // With Render-Aware DP: all 3 looks fit cleanly within 8s -> 3 total render clips (24s)!
  assert.equal(plan.summary.totalRenderClips, 3);
  assert.ok(plan.summary.totalRenderDurationSec <= 24);
  for (const l of plan.looks) {
    assert.ok(l.usedDurationSec <= 8.0 + 1e-6);
  }
});

test("Extreme look duration imbalance triggers EXTREME_LOOK_IMBALANCE when forced", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[1]; // Bài #2: 11.92s
  const plan = buildDanceCampaignPlan({
    source: src,
    lookCount: 8,
    supportedRenderDurationsSec: [4, 6, 8],
    balancingConfig: { minComfortableLookSec: 1.6 },
  });
  assert.equal(
    plan.warnings.some((w) => w.code === "EXTREME_LOOK_IMBALANCE"),
    true
  );
});

test("Determinism & Motion overlap display-window isolation", () => {
  const src = TIKTOK_DANCE_SOURCE_DATA[0];
  const p1 = buildDanceCampaignPlan({
    source: src,
    lookCount: 4,
    supportedRenderDurationsSec: [4, 6, 8],
    overlapConfig: { enabled: true, overlapBeforeSec: 0.25, overlapAfterSec: 0.25 },
  });
  const p2 = buildDanceCampaignPlan({
    source: src,
    lookCount: 4,
    supportedRenderDurationsSec: [4, 6, 8],
    overlapConfig: { enabled: true, overlapBeforeSec: 0.25, overlapAfterSec: 0.25 },
  });
  assert.deepEqual(p1, p2);
  const integrity = verifyCampaignPlanIntegrity(p1, src);
  assert.equal(integrity.ok, true, integrity.errors.join("; "));
});

console.log("\n=== 2. RUNNING 24 TEST CASES (PHASE 2A.1: 3 TRENDS x 1..8 LOOKS) ===");

interface CaseRow2A1 {
  trendId: string;
  trendShort: string;
  sourceDurationSec: number;
  lookCount: number;
  cutTimestamps: string;
  minLookSec: number;
  maxLookSec: number;
  renderClips: number;
  totalRenderSec: number;
  totalUsedSec: number;
  surplusSec: number;
  motionSafetyWarnings: number;
  warningsList: string;
  avgPoseConfidence: number;
  anchorsRequiringExtraction: number;
  integrityOk: boolean;
}

const rows: CaseRow2A1[] = [];
const samplePlans: Record<string, DanceCampaignPlan> = {};

for (const src of TIKTOK_DANCE_SOURCE_DATA) {
  const shortName =
    src.id === "beat_point_cheek_tap"
      ? "Bài #1 (@monbecon)"
      : src.id === "skirt_sway_joyful_bounce"
        ? "Bài #2 (@_sinhpeu_)"
        : "Bài #4 (@ndp_2002)";

  for (let lookCount = 1; lookCount <= 8; lookCount++) {
    const plan = buildDanceCampaignPlan({
      source: src,
      lookCount,
      supportedRenderDurationsSec: [4, 6, 8],
    });
    const integrity = verifyCampaignPlanIntegrity(plan, src);
    assert.equal(
      integrity.ok,
      true,
      `Integrity FAILED for ${src.id} x ${lookCount} looks: ${integrity.errors.join("; ")}`
    );

    if (src.id === "beat_point_cheek_tap" && lookCount === 3) {
      samplePlans["bai1_3looks"] = plan;
    } else if (src.id === "skirt_sway_joyful_bounce" && lookCount === 6) {
      samplePlans["bai2_6looks"] = plan;
    } else if (src.id === "closeup_hand_heart_dance" && lookCount === 3) {
      samplePlans["bai4_3looks"] = plan;
    }

    const cuts =
      lookCount === 1
        ? "—"
        : plan.looks
            .slice(0, -1)
            .map((l) => `${l.sourceEndSec.toFixed(2)}s`)
            .join(", ");

    const safetyWarnings = plan.warnings.filter(
      (w) => w.code === "CUT_INSIDE_SIGNATURE_MOVE"
    );
    const nonInfoWarnings = plan.warnings
      .filter(
        (w) =>
          w.code !== "DOWNBEAT_HEURISTIC_CONFIDENCE" &&
          w.code !== "RENDER_PADDING_PAST_SOURCE_END"
      )
      .map((w) => `${w.code}${w.segmentId ? `(${w.segmentId})` : ""}`);

    rows.push({
      trendId: src.id,
      trendShort: shortName,
      sourceDurationSec: src.sourceDurationSec,
      lookCount,
      cutTimestamps: cuts,
      minLookSec: plan.summary.minLookSec,
      maxLookSec: plan.summary.maxLookSec,
      renderClips: plan.summary.totalRenderClips,
      totalRenderSec: plan.summary.totalRenderDurationSec,
      totalUsedSec: plan.summary.totalUsedDurationSec,
      surplusSec: plan.summary.totalSurplusSec,
      motionSafetyWarnings: safetyWarnings.length,
      warningsList: nonInfoWarnings.length > 0 ? nonInfoWarnings.join(", ") : "None",
      avgPoseConfidence: plan.summary.avgPoseConfidence,
      anchorsRequiringExtraction: plan.summary.anchorsRequiringExtraction,
      integrityOk: integrity.ok,
    });
    passedTests++;
  }
}

console.log(
  `ALL ${passedTests} TESTS PASSED (14 unit/regression + 24 matrix cases, 0 integrity errors)!`
);

const outJsonPath = path.join(
  "C:\\Users\\thunth\\.gemini\\antigravity\\brain\\8fa8a940-22c1-4a22-b7ff-38b7da9ad327\\scratch",
  "phase2a1_test_results.json"
);
fs.writeFileSync(
  outJsonPath,
  JSON.stringify({ passedTests, rows, samplePlans }, null, 2),
  "utf8"
);
console.log("WROTE:", outJsonPath);
