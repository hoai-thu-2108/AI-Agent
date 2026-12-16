import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb } from "@/db";
import { kocWardrobe } from "@/db/schema";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "@/lib/ai/clients";
import { isValidCropBox } from "@/lib/wardrobe-crop";
import { fetchMediaAsBase64 } from "@/lib/storage";

export const maxDuration = 60;

const DetectedOutfitSetsSchema = z.object({
  totalSetsDetected: z.number().nullish(),
  sets: z
    .array(
      z.object({
        cropBox: z
          .object({
            x: z.number().nullish(),
            y: z.number().nullish(),
            w: z.number().nullish(),
            h: z.number().nullish(),
          })
          .nullish(),
        positionLabel: z
          .string()
          .nullish()
          .describe(
            "Short English position label if collage (e.g. 'ROW1-COL1 outfit', 'TOP-LEFT outfit'); 'SINGLE FULL OUTFIT' if 1 outfit"
          ),
        nameVi: z
          .string()
          .nullish()
          .describe(
            "Short Vietnamese outfit name (max 65 chars, e.g. 'Set Nâu Kem: Áo len kem + Váy xếp ly nâu + Boots đen')"
          ),
        colorTags: z
          .array(z.string())
          .nullish()
          .describe("2-4 main Vietnamese color tags (e.g. ['nâu', 'kem', 'đen'])"),
        styleTags: z
          .array(z.string())
          .nullish()
          .describe("2-3 Vietnamese style tags (e.g. ['hàn quốc', 'đi cafe', 'thu đông'])"),
        englishVisualLock: z
          .string()
          .nullish()
          .describe(
            "Detailed 65-85 word English visual lock describing the COMPLETE head-to-toe outfit (neckline, straps/sleeves, bodice/waist/corset/buttons/3D flowers, skirt tier count/pleats/hemline length, fabric & lace texture, exact hue, socks/bows/ruffles, footwear shape/sole/hardware, bag, plus ALL visible hair accessories such as clips/bows/floral pins/headbands and jewelry such as rings/necklaces/earrings/bracelets) so an image generator reproduces ONLY this set with 100% fidelity."
          ),
      })
    )
    .min(1),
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

    // Prevent accidental re-splitting when sibling rows already share this collage imageUrl
    const existingSiblings = await db
      .select({ id: kocWardrobe.id })
      .from(kocWardrobe)
      .where(eq(kocWardrobe.imageUrl, item.imageUrl));
    if (existingSiblings.length > 1) {
      return NextResponse.json(
        {
          error: `Ảnh này đã được AI tách thành ${existingSiblings.length} Look rồi. Không cần bấm tách lại (nếu muốn tách lại từ đầu, hãy xóa các Look trùng trước).`,
        },
        { status: 409 }
      );
    }

    const media = await fetchMediaAsBase64(item.imageUrl, AbortSignal.timeout(8_000));
    const budget = AbortSignal.timeout(48_000);

    const wardrobePrompt = `You are an expert Vietnamese fashion stylist & lookbook cataloger.
Inspect this wardrobe photo carefully. It contains either 1 complete fashion outfit OR a collage/grid of 2 to 12 separate outfits (e.g. 2x2, 2x3, 2x4 = 8 sets, 3x3 = 9 sets).

RULES:
1. Count the exact number of distinct complete outfits visible in the image (1 to 12). Do NOT skip any outfit in a multi-row grid.
2. For EACH distinct outfit, output an entry in "sets" ordered left-to-right, top-to-bottom:
   - "cropBox": bounding rectangle {x, y, w, h} normalized to 0..1000 (origin top-left of upright image) enclosing ONLY this complete outfit (including shoes/bag), excluding neighboring outfits.
   - "positionLabel": short English location (e.g. "ROW1-COL1 outfit", "ROW2-COL4 outfit", or "SINGLE FULL OUTFIT" if only 1 outfit).
   - "nameVi": concise Vietnamese outfit name highlighting key pieces + colors (max 65 chars).
   - "colorTags": 2-4 main Vietnamese color tags.
   - "styleTags": 2-3 Vietnamese vibe/occasion tags.
   - "englishVisualLock": DETAILED 65-85 word English garment lock starting with "[<positionLabel>] " describing EVERY key piece with high visual precision so an AI Try-on generator reproduces ONLY this exact set without guessing:
     * Dress / Top / Outerwear: exact neckline (square, sweetheart, off-the-shoulder, ruffled collar), strap thickness & sleeve style (e.g., thin spaghetti straps vs wide straps, sleeveless, puff sleeves), bodice & surface texture (fine vertical ribbed knit, corset lacing with cinched boned waist, 3D floral appliqués, bodice embroidery, vertical front ruffles vs collar-only ruffles, buttons), exact color undertone separating pure bright white from warm cream/ivory.
     * Skirt / Bottom: silhouette & structure (structured crisp flared pleats vs soft flowing drape), number of ruffle tiers, lace/floral embroidery density, exact hemline length (mid-thigh, above-knee, midi).
     * Socks & Footwear: exact sock color (pure white vs cream), height, lace trims/bows/stripes/leg warmers, exact shoe silhouette (platform sneakers, chunky loafers, Mary Janes), sole height, laces/buckles/hardware color.
     * Bags, Hair Accessories, Eyewear & Jewelry (DO NOT MISS): bag shape, surface finish (explicitly specify unbranded smooth matte leather vs quilted leather to prevent hallucinated designer logos), charm details, AND every visible sunglasses/eyewear, hair accessory (hair clips, ribbon bows, floral hairpins, headbands), and jewelry piece (rings, necklaces/chokers, earrings, bracelets).`;

    const { object } = await runWithModelFallback(
      AI_MODELS.standard,
      (modelId, signal, googleProvider) =>
        generateObject({
          model: googleProvider(modelId),
          maxRetries: 0,
          maxTokens: getRecommendedMaxOutputTokens("standard"),
          providerOptions: buildAiSdkGoogleOptions(modelId, "standard"),
          abortSignal: AbortSignal.any([signal, budget]),
          schema: DetectedOutfitSetsSchema,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: wardrobePrompt,
                },
                {
                  type: "image",
                  image: `data:${media.mimeType};base64,${media.data}`,
                },
              ],
            },
          ],
        }),
      {
        label: "Wardrobe-AnalyzeSets",
        agentId: "wardrobe_analysis",
        perModelTimeoutMs: 18_000,
        modalities: ["text", "image"],
        imageCount: 1,
        cloudflareFallback: (cfModelId, signal) =>
          runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: DetectedOutfitSetsSchema,
            prompt: wardrobePrompt,
            images: [{ mimeType: media.mimeType, base64: media.data }],
            maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
            signal: AbortSignal.any([signal, budget]),
            label: "Wardrobe-AnalyzeSets",
          }),
      }
    );

    const detectedSets = (object.sets ?? []).slice(0, 12).map((raw, idx) => {
      const pos = (raw.positionLabel || "").trim() || (object.sets.length > 1 ? `SET ${idx + 1} outfit` : "SINGLE FULL OUTFIT");
      const nameVi = (raw.nameVi || "").trim() || `Bộ đồ ${idx + 1}`;
      const colorTags = (raw.colorTags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 4);
      const styleTags = (raw.styleTags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 4);
      const rawLock = (raw.englishVisualLock || "").trim();
      const englishVisualLock = rawLock || `[${pos}] Complete fashion outfit: ${nameVi}`;
      const cb = raw.cropBox;
      const candidateBox =
        cb &&
        typeof cb.x === "number" &&
        typeof cb.y === "number" &&
        typeof cb.w === "number" &&
        typeof cb.h === "number"
          ? { x: cb.x, y: cb.y, w: cb.w, h: cb.h }
          : null;
      return {
        cropBox: candidateBox,
        positionLabel: pos,
        nameVi,
        colorTags,
        styleTags,
        englishVisualLock,
      };
    });

    if (!detectedSets.length || detectedSets.length > 12) {
      return NextResponse.json({ error: "Chọn ảnh có từ 1 đến 12 set phân biệt." }, { status: 422 });
    }
    const isCollage = detectedSets.length > 1;
    function cropFields(set: typeof detectedSets[number]) {
      const full = { x: 0, y: 0, w: 1000, h: 1000 };
      return { isCollage, cropApproved: !isCollage, cropBox: isCollage ? (isValidCropBox(set.cropBox) ? set.cropBox : null) : full };
    }
    const baseName = item.name.replace(/\s*[·\-–]\s*Look\s*\d+.*$/i, "").trim();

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

