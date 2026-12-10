import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoBriefs } from "@/db/schema";
import { repairBriefIssues } from "@/lib/ai/creative-director";
import { evaluateBriefQuality } from "@/lib/ai/skills/script-critic.skill";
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

    const [updatedBrief] = await db
      .update(videoBriefs)
      .set({
        hook3s: repaired.hook3s,
        cta: repaired.cta,
        voiceoverScript: repaired.voiceoverScript,
        scenes: repaired.scenes,
      })
      .where(eq(videoBriefs.id, brief.id))
      .returning();

    const afterEval = evaluateBriefQuality({
      hook3s: updatedBrief.hook3s,
      cta: updatedBrief.cta,
      voiceoverScript: updatedBrief.voiceoverScript,
      scenes: updatedBrief.scenes,
      deliveryMode: updatedBrief.deliveryMode,
      asmrPreset: updatedBrief.asmrPreset,
      kocHeightCm: koc?.heightCm ?? 167,
      kocWeightKg: koc?.weightKg ?? 48,
    });

    return NextResponse.json({
      brief: updatedBrief,
      beforeScore: beforeEval.score,
      afterScore: afterEval.score,
      repairedSceneNumbers: repaired.repairedSceneNumbers,
      repairSummaryVi: repaired.repairSummaryVi,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "AI tự sửa lỗi kịch bản thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

