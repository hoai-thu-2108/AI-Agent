import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb } from "@/db";
import { kocWardrobe } from "@/db/schema";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "@/lib/ai/clients";
import { isValidCropBox } from "@/lib/wardrobe-crop";
import { fetchMediaAsBase64 } from "@/lib/storage";

export const maxDuration = 60;

const DetectedOutfitSetsSchema = z.object({
  totalSetsDetected: z.number().optional(),
  sets: z
    .array(
      z.object({
        cropBox: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional(),
        positionLabel: z
          .string()
          .describe(
            "Vị trí bộ đồ trong ảnh bằng tiếng Anh ngắn nếu là ảnh ghép nhiều set (vd: 'TOP-LEFT outfit', 'CENTER outfit', 'BOTTOM-RIGHT outfit'); để 'SINGLE FULL OUTFIT' nếu ảnh chỉ có 1 bộ"
          ),
        nameVi: z
          .string()
          .describe(
            "Tên tiếng Việt ngắn gọn mô tả trọn bộ đồ (vd: 'Set Nâu Kem: Áo len cổ lọ kem + Váy xếp ly nâu + Boots đen')"
          ),
        colorTags: z
          .array(z.string())
          .describe("2-4 tag màu tiếng Việt chính của bộ đồ (vd: ['nâu', 'kem', 'đen'])"),
        styleTags: z
          .array(z.string())
          .describe("2-3 tag phong cách tiếng Việt (vd: ['hàn quốc', 'đi cafe', 'thu đông'])"),
        englishVisualLock: z
          .string()
          .describe(
            "Detailed English visual lock describing the COMPLETE head-to-toe outfit (top/outerwear + bottom/dress + footwear + bag/accessories + exact colors, textures, lengths, silhouettes) so an image generator can reproduce ONLY this exact set accurately without mixing adjacent outfits."
          ),
      })
    ),
});

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { wardrobeItemId?: number };
    const itemId = Number(body.wardrobeItemId);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return NextResponse.json(
        { error: "Thiếu wardrobeItemId hợp lệ." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [item] = await db
      .select()
      .from(kocWardrobe)
      .where(eq(kocWardrobe.id, itemId))
      .limit(1);

    if (!item) {
      return NextResponse.json(
        { error: "Không tìm thấy mục trong Tủ đồ." },
        { status: 404 }
      );
    }

    if (!item.imageUrl) {
      return NextResponse.json(
        { error: "Mục này chưa có ảnh để AI phân tích Nguyên Set." },
        { status: 400 }
      );
    }

    const media = await fetchMediaAsBase64(item.imageUrl, AbortSignal.timeout(8_000));
    const budget = AbortSignal.timeout(38_000);
    const google = getGoogleProvider();

    const { object } = await runWithModelFallback(
      AI_MODELS.text,
      (modelId, signal) =>
        generateObject({
          model: google(modelId),
          maxRetries: 0,
          abortSignal: AbortSignal.any([signal, budget]),
          schema: DetectedOutfitSetsSchema,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `You are an expert Vietnamese fashion stylist & lookbook cataloger.
Inspect this wardrobe photo carefully. It contains either 1 complete fashion outfit OR a collage/grid of 2 to 6 separate outfits.

RULES:
1. Count the exact number of distinct complete outfits visible in the image (1 to 6).
2. For EACH distinct outfit, output an entry in "sets" ordered left-to-right, top-to-bottom:
   - "cropBox": bounding rectangle (x, y, w, h normalized to 0..1000, origin top-left of upright image) enclosing the complete outfit including shoes and accessories, excluding adjacent looks.
   - "positionLabel": exact location in English (e.g. "TOP-LEFT outfit", "TOP-RIGHT outfit", "BOTTOM-CENTER outfit", or "SINGLE FULL OUTFIT" if only 1 outfit).
   - "nameVi": concise Vietnamese outfit name highlighting key pieces + colors (max 70 chars, e.g. "Áo vest đen + Chân váy xếp ly nâu caramel + Boots đen").
   - "colorTags": 2-4 main Vietnamese color tags (e.g. ["đen", "nâu caramel", "kem"]).
   - "styleTags": 2-3 Vietnamese vibe/occasion tags (e.g. ["hàn quốc", "đi cafe", "tiểu thư"]).
   - "englishVisualLock": COMPLETE head-to-toe English garment lock starting with "[<positionLabel>] " describing EVERY piece in that outfit (outerwear, top, bottom/dress, shoes/boots, bag, socks/accessories, exact colors, fabrics, cuts, lengths) so an AI Try-on generator dresses the model in ONLY this specific set with zero bleed from neighboring outfits.`,
                },
                {
                  type: "image",
                  image: `data:${media.mimeType};base64,${media.data}`,
                },
              ],
            },
          ],
        }),
      { label: "Wardrobe-AnalyzeSets", perModelTimeoutMs: 18_000 }
    );

    const detectedSets = object.sets;
    if (!detectedSets.length || detectedSets.length > 6) {
      return NextResponse.json({ error: "Chọn ảnh có từ 1 đến 6 set phân biệt." }, { status: 422 });
    }
    const isCollage = detectedSets.length > 1;
    function cropFields(set: typeof detectedSets[number]) {
      const full = { x: 0, y: 0, w: 1000, h: 1000 };
      return { isCollage, cropApproved: !isCollage, cropBox: isCollage ? (isValidCropBox(set.cropBox) ? set.cropBox : null) : full };
    }
    const baseName = item.name.replace(/\s*[-–]\s*Look\s*\d+.*$/i, "").trim();

    // Update first set onto the existing row
    const first = detectedSets[0];
    const updateFirst = db
      .update(kocWardrobe)
      .set({
        ...cropFields(first),
        slot: "full_set",
        name:
          detectedSets.length > 1
            ? `${baseName} · Look 1 (${first.nameVi})`
            : `${baseName}: ${first.nameVi}`,
        colorTags: first.colorTags.slice(0, 4),
        styleTags: first.styleTags.slice(0, 4),
        englishVisualLock: first.englishVisualLock,
        updatedAt: new Date(),
      })
      .where(eq(kocWardrobe.id, item.id))
      .returning();

    // Create additional rows sharing the exact same R2 imageUrl (0 extra storage!)
    const extraRows = detectedSets.slice(1).map((set, index) => ({
      ...cropFields(set),
      slot: "full_set" as const,
      name: `${baseName} · Look ${index + 2} (${set.nameVi})`,
      colorTags: set.colorTags.slice(0, 4),
      styleTags: set.styleTags.slice(0, 4),
      englishVisualLock: set.englishVisualLock,
      imageUrl: item.imageUrl,
      affiliateUrl: item.affiliateUrl,
      priceNote: item.priceNote,
      platform: item.platform,
    }));
    const [[updatedFirst], createdExtras] = extraRows.length
      ? await db.batch([updateFirst, db.insert(kocWardrobe).values(extraRows).returning()])
      : [await updateFirst, []];

    return NextResponse.json({
      totalSetsDetected: detectedSets.length,
      updatedItem: updatedFirst,
      createdItems: createdExtras,
    });
  } catch (error) {
    if (error instanceof Error && /timeout|timed out|abort/i.test(error.name + error.message)) {
      return NextResponse.json({ error: "AI tách set quá thời gian. Vui lòng thử lại." }, { status: 504 });
    }
    const message =
      error instanceof Error
        ? error.message
        : "AI phân tích & tách Nguyên Set thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

