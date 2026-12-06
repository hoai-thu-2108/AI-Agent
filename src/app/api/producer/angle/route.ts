import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { generateSceneAngleImage } from "@/lib/ai/video-producer";
import { formatFriendlyAiError } from "@/lib/ai/clients";
import { deleteMediaUrl } from "@/lib/storage";
import type { SceneAsset } from "@/types/agent";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      sceneNumber?: number;
      manualImageUrl?: string;
    };

    if (!body.briefId || !body.sceneNumber) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc sceneNumber." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);

    const [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    if (!brief || !asset) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief hoặc Asset." },
        { status: 404 }
      );
    }

    const scene = brief.scenes.find((s) => s.sceneNumber === body.sceneNumber);
    if (!scene) {
      return NextResponse.json({ error: "Không tìm thấy cảnh yêu cầu." }, { status: 404 });
    }

    let angleImageUrl = body.manualImageUrl || null;

    if (!angleImageUrl) {
      if (!asset.masterTryOnImageUrl) {
        return NextResponse.json(
          { error: "Hãy tạo và duyệt Ảnh Master Try-on (Bước 2) trước khi tạo các góc quay." },
          { status: 400 }
        );
      }
      const [product] = await db
        .select()
        .from(products)
        .where(eq(products.id, brief.productId))
        .limit(1);
      const [koc] = await db.select().from(kocProfiles).limit(1);

      if (!product?.analysis || !koc) {
        return NextResponse.json(
          { error: "Thiếu dữ liệu sản phẩm hoặc hồ sơ KOC." },
          { status: 400 }
        );
      }

      angleImageUrl = await generateSceneAngleImage({
        masterTryOnUrl: asset.masterTryOnImageUrl,
        kocFaceUrl: koc.faceImageUrl,
        kocExtraImageUrls: koc.extraImageUrls,
        productImageUrl: product.imageUrls[0],
        characterDna: koc.characterDna,
        productAnalysis: product.analysis,
        stylingItems: product.stylingItems ?? [],
        scenario: brief.scenario,
        backgroundImageUrl: brief.backgroundImageUrl,
        backgroundLabel: brief.backgroundLabel,
        scene,
      });
    }

    const previousAngleUrl =
      asset.sceneAssets.find((sa) => sa.sceneNumber === body.sceneNumber)
        ?.angleImageUrl ?? null;

    const updatedScenes: SceneAsset[] = brief.scenes.map((s) => {
      const existing = asset.sceneAssets.find(
        (sa) => sa.sceneNumber === s.sceneNumber
      );
      if (s.sceneNumber !== body.sceneNumber) {
        return existing ?? { sceneNumber: s.sceneNumber, status: "idle" };
      }
      return {
        ...(existing ?? { sceneNumber: s.sceneNumber }),
        angleImageUrl,
        status: existing?.videoUrl ? "done" : "image_ready",
        errorMessage: null,
      };
    });

    const [updated] = await db
      .update(videoAssets)
      .set({ sceneAssets: updatedScenes, updatedAt: new Date() })
      .where(eq(videoAssets.id, asset.id))
      .returning();

    if (
      previousAngleUrl &&
      previousAngleUrl !== angleImageUrl &&
      previousAngleUrl !== asset.masterTryOnImageUrl
    ) {
      await deleteMediaUrl(previousAngleUrl).catch(() => {});
    }

    return NextResponse.json({ videoAsset: updated });
  } catch (error) {
    const formatted = formatFriendlyAiError(
      error,
      "Tạo ảnh góc quay thất bại.",
      "image"
    );
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}

