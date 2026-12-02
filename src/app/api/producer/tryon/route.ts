import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  kocProfiles,
  products,
  videoAssets,
  videoBriefs,
  type TryOnHistoryItem,
} from "@/db/schema";
import {
  evaluateTryOnFidelity,
  generateMasterTryOnImage,
} from "@/lib/ai/video-producer";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      action?: "generate" | "manual" | "qa" | "select_history" | "approve_images";
      imageUrl?: string;
      approved?: boolean;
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

    if (!brief) {
      return NextResponse.json({ error: "Không tìm thấy Video Brief." }, { status: 404 });
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, brief.productId))
      .limit(1);

    const [koc] = await db.select().from(kocProfiles).limit(1);

    if (!product || !product.analysis || !koc) {
      return NextResponse.json(
        { error: "Thiếu thông tin sản phẩm, phân tích hoặc hồ sơ KOC cố định." },
        { status: 400 }
      );
    }

    const [existingAsset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, brief.id))
      .limit(1);

    if (body.action === "approve_images") {
      if (!existingAsset?.masterTryOnImageUrl) {
        return NextResponse.json(
          { error: "Chưa có ảnh Master Try-on để phê duyệt." },
          { status: 400 }
        );
      }
      const [updated] = await db
        .update(videoAssets)
        .set({
          imagesApproved: body.approved !== false,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    if (body.action === "select_history") {
      if (!existingAsset || !body.imageUrl) {
        return NextResponse.json(
          { error: "Không tìm thấy ảnh lịch sử để khôi phục." },
          { status: 400 }
        );
      }
      const [updated] = await db
        .update(videoAssets)
        .set({
          masterTryOnImageUrl: body.imageUrl,
          imagesApproved: false,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    let masterTryOnUrl = existingAsset?.masterTryOnImageUrl ?? null;

    if (body.action === "manual") {
      if (!body.imageUrl) {
        return NextResponse.json(
          { error: "Thiếu đường dẫn ảnh Try-on đã upload." },
          { status: 400 }
        );
      }
      masterTryOnUrl = body.imageUrl;
    } else if (body.action !== "qa") {
      masterTryOnUrl = await generateMasterTryOnImage({
        kocFullBodyUrl: koc.fullBodyImageUrl,
        kocFaceUrl: koc.faceImageUrl,
        kocExtraImageUrls: koc.extraImageUrls,
        characterDna: koc.characterDna,
        productImageUrls: product.imageUrls,
        productAnalysis: product.analysis,
        aestheticStyle: brief.aestheticStyle,
        scenario: brief.scenario,
        backgroundImageUrl: brief.backgroundImageUrl,
        backgroundLabel: brief.backgroundLabel,
      });
    }

    if (!masterTryOnUrl) {
      return NextResponse.json(
        { error: "Chưa có ảnh Master Try-on để kiểm tra QA." },
        { status: 400 }
      );
    }

    // Automatically run AI Vision QA comparing Try-on vs Original Product & KOC
    const qaReport = await evaluateTryOnFidelity({
      tryOnImageUrl: masterTryOnUrl,
      kocFaceUrl: koc.faceImageUrl,
      productImageUrls: product.imageUrls,
      productAnalysis: product.analysis,
    });

    const prevHistory: TryOnHistoryItem[] = existingAsset?.tryOnHistory ?? [];
    const nextHistory: TryOnHistoryItem[] = [
      {
        imageUrl: masterTryOnUrl,
        qaScore: qaReport.overallScore,
        createdAt: new Date().toISOString(),
      },
      ...prevHistory.filter((h) => h.imageUrl !== masterTryOnUrl),
    ].slice(0, 5);

    if (existingAsset) {
      const [updated] = await db
        .update(videoAssets)
        .set({
          masterTryOnImageUrl: masterTryOnUrl,
          tryOnHistory: nextHistory,
          qaReport,
          ...(body.action !== "qa" ? { imagesApproved: false } : {}),
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    const [created] = await db
      .insert(videoAssets)
      .values({
        briefId: brief.id,
        masterTryOnImageUrl: masterTryOnUrl,
        tryOnHistory: nextHistory,
        qaReport,
        sceneAssets: brief.scenes.map((s) => ({
          sceneNumber: s.sceneNumber,
          status: "idle" as const,
        })),
      })
      .returning();

    return NextResponse.json({ videoAsset: created });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tạo ảnh Master Try-on thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
