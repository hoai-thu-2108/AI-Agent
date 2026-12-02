import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { generateStructuredVideoBrief } from "@/lib/ai/creative-director";
import {
  VIDEO_SCENARIOS,
  type CreativeStyleId,
  type VideoScenario,
  type ViralPlaybookId,
} from "@/lib/concept-library";
import type { SceneAsset, VideoBriefScene, VideoFormat } from "@/types/agent";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const body = (await request.json()) as {
      format?: VideoFormat;
      scenario?: VideoScenario;
      backgroundImageUrl?: string | null;
      backgroundLabel?: string | null;
      creativeStyleId?: CreativeStyleId;
      playbookId?: ViralPlaybookId | null;
      preferredAesthetic?: string;
      customNotes?: string;
    };

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }
    if (!product.analysis) {
      return NextResponse.json(
        { error: "Hãy chạy Agent 02 (Phân tích sản phẩm) trước khi lên Video Brief." },
        { status: 400 }
      );
    }

    const [koc] = await db.select().from(kocProfiles).limit(1);
    if (!koc) {
      return NextResponse.json(
        {
          error:
            "Bạn chưa thiết lập nhân vật KOC cố định. Hãy vào mục Hồ sơ KOC để upload ảnh và khóa Character DNA trước.",
        },
        { status: 400 }
      );
    }

    const format: VideoFormat =
      body.format === "product_review" ||
      body.format === "outfit_transformation" ||
      body.format === "product_showcase"
        ? body.format
        : "fashion_try_on";

    const scenario: VideoScenario = VIDEO_SCENARIOS.some(
      (s) => s.id === body.scenario
    )
      ? (body.scenario as VideoScenario)
      : "koc_home";

    const generated = await generateStructuredVideoBrief({
      productName: product.name,
      category: product.category,
      price: product.price,
      analysis: product.analysis,
      kocName: koc.name,
      characterDna: koc.characterDna,
      voiceStyle: koc.voiceStyle,
      format,
      scenario,
      backgroundLabel: body.backgroundLabel || null,
      creativeStyleId: body.creativeStyleId,
      playbookId: body.playbookId || null,
      preferredAesthetic: body.preferredAesthetic,
      customNotes: body.customNotes,
    });

    const [brief] = await db
      .insert(videoBriefs)
      .values({
        productId,
        format,
        scenario,
        backgroundImageUrl: body.backgroundImageUrl || null,
        backgroundLabel: body.backgroundLabel?.trim() || null,
        aestheticStyle: generated.aestheticStyle,
        targetAudience: generated.targetAudience,
        conceptSummary: generated.conceptSummary,
        hook3s: generated.hook3s,
        cta: generated.cta,
        voiceoverScript: generated.voiceoverScript,
        totalDurationSec: generated.totalDurationSec,
        scenes: generated.scenes,
      })
      .returning();

    const initialSceneAssets: SceneAsset[] = generated.scenes.map((s) => ({
      sceneNumber: s.sceneNumber,
      status: "idle",
      angleImageUrl: null,
      veoOperationName: null,
      videoUrl: null,
      mode: null,
      errorMessage: null,
    }));

    const [asset] = await db
      .insert(videoAssets)
      .values({
        briefId: brief.id,
        sceneAssets: initialSceneAssets,
      })
      .returning();

    return NextResponse.json({ brief, videoAsset: asset }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tạo Video Brief thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      aestheticStyle?: string;
      targetAudience?: string;
      conceptSummary?: string;
      hook3s?: string;
      cta?: string;
      voiceoverScript?: string;
      backgroundImageUrl?: string | null;
      backgroundLabel?: string | null;
      status?: "draft" | "approved";
      scenes?: VideoBriefScene[];
    };

    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
    }

    const db = getDb();
    const [updated] = await db
      .update(videoBriefs)
      .set({
        ...(body.aestheticStyle !== undefined
          ? { aestheticStyle: body.aestheticStyle }
          : {}),
        ...(body.targetAudience !== undefined
          ? { targetAudience: body.targetAudience }
          : {}),
        ...(body.conceptSummary !== undefined
          ? { conceptSummary: body.conceptSummary }
          : {}),
        ...(body.hook3s !== undefined ? { hook3s: body.hook3s } : {}),
        ...(body.cta !== undefined ? { cta: body.cta } : {}),
        ...(body.voiceoverScript !== undefined
          ? { voiceoverScript: body.voiceoverScript }
          : {}),
        ...(body.backgroundImageUrl !== undefined
          ? { backgroundImageUrl: body.backgroundImageUrl }
          : {}),
        ...(body.backgroundLabel !== undefined
          ? { backgroundLabel: body.backgroundLabel }
          : {}),
        ...(body.status === "draft" || body.status === "approved"
          ? { status: body.status }
          : {}),
        ...(body.scenes !== undefined ? { scenes: body.scenes } : {}),
      })
      .where(eq(videoBriefs.id, body.briefId))
      .returning();

    return NextResponse.json({ brief: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Cập nhật Video Brief thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

