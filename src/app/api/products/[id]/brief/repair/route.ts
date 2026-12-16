import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { repairBriefIssues } from "@/lib/ai/creative-director";
import { computeBriefVersion } from "@/lib/ai/skills/human-realism-critic.skill";
import { evaluateBriefQuality } from "@/lib/ai/skills/script-critic.skill";
import {
  OptimisticLockConflictError,
  checkBriefMediaLock,
  updateVideoBriefAtomic,
} from "@/lib/db/optimistic-jsonb";
import type { VideoBriefScene } from "@/types/agent";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isFinite(productId) || productId <= 0) {
      return NextResponse.json(
        { error: "productId không hợp lệ." },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      briefId?: number;
      hook3s?: string;
      cta?: string;
      voiceoverScript?: string;
      scenes?: VideoBriefScene[];
      previewOnly?: boolean;
      expectedBriefVersion?: string | null;
    };

    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);

    if (!brief || brief.productId !== productId) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief tương ứng với sản phẩm." },
        { status: 404 }
      );
    }

    const baseBriefVersion =
      (typeof body.expectedBriefVersion === "string" &&
        body.expectedBriefVersion.trim()) ||
      computeBriefVersion(brief);

    if (
      body.expectedBriefVersion &&
      body.expectedBriefVersion.trim() !== computeBriefVersion(brief)
    ) {
      return NextResponse.json(
        {
          error:
            "Kịch bản đã thay đổi ở tab khác trước khi sửa. Bản nháp của bạn vẫn được giữ — hãy kiểm tra bản mới nhất.",
          conflict: true,
          latestBrief: brief,
          latestBriefVersion: computeBriefVersion(brief),
        },
        { status: 409 }
      );
    }

    if (!body.previewOnly) {
      const [asset] = await db
        .select()
        .from(videoAssets)
        .where(eq(videoAssets.briefId, brief.id))
        .limit(1);
      const lock = checkBriefMediaLock(asset);
      if (lock.locked) {
        return NextResponse.json(
          {
            error: lock.reasonVi,
            conflict: true,
            locked: true,
            latestBrief: brief,
          },
          { status: 409 }
        );
      }
    }

    const [[product], [koc]] = await Promise.all([
      db.select().from(products).where(eq(products.id, productId)).limit(1),
      db.select().from(kocProfiles).limit(1),
    ]);

    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm." },
        { status: 404 }
      );
    }

    const currentHook3s = body.hook3s ?? brief.hook3s ?? "";
    const currentCta = body.cta ?? brief.cta ?? "";
    const currentVoiceover = body.voiceoverScript ?? brief.voiceoverScript ?? "";
    const currentScenes =
      Array.isArray(body.scenes) && body.scenes.length > 0
        ? body.scenes
        : brief.scenes;

    const beforeEval = evaluateBriefQuality({
      hook3s: currentHook3s,
      cta: currentCta,
      voiceoverScript: currentVoiceover,
      scenes: currentScenes,
      deliveryMode: brief.deliveryMode,
      asmrPreset: brief.asmrPreset,
      kocHeightCm: koc?.heightCm ?? 167,
      kocWeightKg: koc?.weightKg ?? 48,
    });

    if (
      beforeEval.hardFailures.length === 0 &&
      beforeEval.suggestions.length === 0
    ) {
      return NextResponse.json({
        brief,
        beforeScore: beforeEval.score,
        afterScore: beforeEval.score,
        repairedSceneNumbers: [],
        repairSummaryVi: "Kịch bản đã đạt chuẩn 100%, không cần sửa thêm (0 token).",
      });
    }

    const repaired = await repairBriefIssues({
      productName: product.name,
      kocName: koc?.name ?? "Xu",
      kocHeightCm: koc?.heightCm ?? 167,
      kocWeightKg: koc?.weightKg ?? 48,
      deliveryMode: brief.deliveryMode,
      asmrPreset: brief.asmrPreset,
      hook3s: currentHook3s,
      cta: currentCta,
      voiceoverScript: currentVoiceover,
      scenes: currentScenes,
      hardFailures: beforeEval.hardFailures,
      suggestions: beforeEval.suggestions,
    });

    const afterEval = evaluateBriefQuality({
      hook3s: repaired.hook3s,
      cta: repaired.cta,
      voiceoverScript: repaired.voiceoverScript,
      scenes: repaired.scenes,
      deliveryMode: brief.deliveryMode,
      asmrPreset: brief.asmrPreset,
      kocHeightCm: koc?.heightCm ?? 167,
      kocWeightKg: koc?.weightKg ?? 48,
    });

    if (body.previewOnly) {
      return NextResponse.json({
        previewOnly: true,
        proposedBrief: {
          hook3s: repaired.hook3s,
          cta: repaired.cta,
          voiceoverScript: repaired.voiceoverScript,
          scenes: repaired.scenes,
        },
        baseBriefVersion,
        beforeScore: beforeEval.score,
        afterScore: afterEval.score,
        repairedSceneNumbers: repaired.repairedSceneNumbers,
        repairSummaryVi: repaired.repairSummaryVi,
      });
    }

    // R02: Write-time lock & version check via conditional CAS
    type RepairAtomicDecision =
      | { kind: "locked"; reasonVi: string }
      | { kind: "conflict" }
      | { kind: "ok" };

    const atomicSave = await updateVideoBriefAtomic<RepairAtomicDecision>({
      briefId: brief.id,
      productId,
      requireMediaUnlocked: { scope: "brief" },
      computeNext: async (latestBrief) => {
        const [latestAsset] = await db
          .select()
          .from(videoAssets)
          .where(eq(videoAssets.briefId, latestBrief.id))
          .limit(1);
        const lock = checkBriefMediaLock(latestAsset);
        if (lock.locked) {
          return {
            skip: true,
            result: {
              kind: "locked",
              reasonVi:
                lock.reasonVi ||
                "Chiến dịch đã khóa media — không thể ghi đè kịch bản.",
            },
          };
        }
        if (computeBriefVersion(latestBrief) !== baseBriefVersion) {
          return { skip: true, result: { kind: "conflict" } };
        }
        return {
          setValues: {
            hook3s: repaired.hook3s,
            cta: repaired.cta,
            voiceoverScript: repaired.voiceoverScript,
            scenes: repaired.scenes,
          },
          result: { kind: "ok" },
        };
      },
    });

    if (atomicSave.result?.kind === "locked") {
      return NextResponse.json(
        {
          error: atomicSave.result.reasonVi,
          conflict: true,
          locked: true,
          proposedBrief: {
            hook3s: repaired.hook3s,
            cta: repaired.cta,
            voiceoverScript: repaired.voiceoverScript,
            scenes: repaired.scenes,
          },
          latestBrief: atomicSave.brief,
        },
        { status: 409 }
      );
    }

    if (atomicSave.result?.kind === "conflict" || !atomicSave.brief) {
      return NextResponse.json(
        {
          error:
            "Kịch bản vừa thay đổi ở tab khác trong lúc AI sửa lỗi. Bản đề xuất vẫn được giữ — vui lòng kiểm tra lại trước khi lưu.",
          conflict: true,
          proposedBrief: {
            hook3s: repaired.hook3s,
            cta: repaired.cta,
            voiceoverScript: repaired.voiceoverScript,
            scenes: repaired.scenes,
          },
          latestBrief: atomicSave.brief,
          latestBriefVersion: atomicSave.brief
            ? computeBriefVersion(atomicSave.brief)
            : null,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      brief: atomicSave.brief,
      briefVersion: computeBriefVersion(atomicSave.brief),
      beforeScore: beforeEval.score,
      afterScore: afterEval.score,
      repairedSceneNumbers: repaired.repairedSceneNumbers,
      repairSummaryVi: repaired.repairSummaryVi,
    });
  } catch (error) {
    if (error instanceof OptimisticLockConflictError) {
      return NextResponse.json(
        { error: error.message, conflict: true },
        { status: 409 }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "AI tự sửa lỗi kịch bản thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

