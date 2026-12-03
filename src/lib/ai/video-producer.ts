import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  getGenAiClient,
  getGeminiApiKey,
  getGoogleProvider,
  runWithModelFallback,
} from "./clients";
import { getQaDefectRubricSkill, getTryOnPromptCraftSkill } from "./skills";
import { fetchMediaAsBase64, uploadMediaBuffer } from "@/lib/storage";
import { getScenarioMeta } from "@/lib/concept-library";
import type {
  ProductAnalysis,
  ProductCategory,
  TryOnQaReport,
  VideoBriefScene,
} from "@/types/agent";

const TryOnQaSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  passed: z
    .boolean()
    .describe("true nếu overallScore >= 80 và họa tiết/thiết kế khớp chuẩn"),
  kocIdentityMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Độ giống khuôn mặt, tóc và dáng của KOC cố định"),
  patternAndPrintMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Độ chính xác của họa tiết, hoa văn, logo, đường may so với sản phẩm gốc"),
  silhouetteAndCutMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Độ chuẩn của phom dáng, cổ áo, tay áo, chiều dài hoặc dáng giày"),
  colorAccuracy: z.number().int().min(0).max(100),
  issues: z
    .array(z.string())
    .describe("Các lỗi sai lệch cụ thể bằng tiếng Việt (nếu có, để trống nếu chuẩn)"),
  verdict: z
    .string()
    .describe("Kết luận ngắn gọn bằng tiếng Việt: nên duyệt hay tạo lại"),
});

function extractInlineImageFromGenAiResponse(response: unknown): {
  buffer: Buffer;
  mimeType: string;
} {
  const res = response as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
        }>;
      };
    }>;
  };

  for (const candidate of res.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.inlineData?.data) {
        return {
          buffer: Buffer.from(part.inlineData.data, "base64"),
          mimeType: part.inlineData.mimeType || "image/png",
        };
      }
    }
  }

  throw new Error(
    "Gemini Image model không trả về dữ liệu hình ảnh. Hãy thử tạo lại hoặc kiểm tra model GEMINI_IMAGE_MODEL."
  );
}

/**
 * Agent 04 — Step 2: Generate Master Try-on Image (Fixed KOC wearing exact product)
 */
export async function generateMasterTryOnImage(params: {
  kocFullBodyUrl: string;
  kocFaceUrl: string;
  kocExtraImageUrls?: string[];
  characterDna: string;
  productImageUrls: string[];
  productAnalysis: ProductAnalysis;
  productCategory?: ProductCategory;
  aestheticStyle: string;
  scenario?: string | null;
  backgroundImageUrl?: string | null;
  backgroundLabel?: string | null;
  previousQaIssues?: string[];
  regenerationNotes?: string;
}): Promise<string> {
  const ai = getGenAiClient();
  const scenarioMeta = getScenarioMeta(params.scenario);

  const extraUrls = (params.kocExtraImageUrls ?? []).slice(0, 1);
  const [kocBody, kocFace, extraImgs, productImages, bgImage] =
    await Promise.all([
      fetchMediaAsBase64(params.kocFullBodyUrl),
      fetchMediaAsBase64(params.kocFaceUrl),
      Promise.all(extraUrls.map((u) => fetchMediaAsBase64(u))),
      Promise.all(
        params.productImageUrls.slice(0, 2).map((u) => fetchMediaAsBase64(u))
      ),
      params.backgroundImageUrl
        ? fetchMediaAsBase64(params.backgroundImageUrl)
        : Promise.resolve(null),
    ]);

  const lockList = params.productAnalysis.patternAndDesignLock.join("; ");
  const feedbackLines: string[] = [];
  if (params.previousQaIssues?.length) {
    feedbackLines.push(
      `Previous QA caught these defects (MUST FIX ALL): ${params.previousQaIssues.join("; ")}.`
    );
  }
  if (params.regenerationNotes?.trim()) {
    feedbackLines.push(
      `User specific adjustment request: ${params.regenerationNotes.trim()}.`
    );
  }
  const feedbackBlock =
    feedbackLines.length > 0
      ? `\n4. CRITICAL CORRECTIONS FOR THIS REGENERATION:\n   ${feedbackLines.join("\n   ")}`
      : "";

  const prompt = `STRICT FASHION VIRTUAL TRY-ON TASK (9:16 vertical portrait, photorealistic editorial photography).

INPUT IMAGES:
- Image 1: Fixed KOC full-body reference (KEEP exact person, body proportions, pose naturalness).
- Image 2: Fixed KOC face reference (KEEP exact facial features, eyes, nose, lips, skin tone, hair).
${extraImgs.length > 0 ? "- Next image: Additional KOC angle reference for facial & hair consistency.\n" : ""}- Product image(s): The REAL fashion product to dress the KOC in.${bgImage ? `\n- FINAL IMAGE: LOCKED BACKGROUND REFERENCE PHOTO (${params.backgroundLabel || "KOC Room / Location"}).` : ""}

NON-NEGOTIABLE RULES:
1. LOCK KOC IDENTITY 100%: The person in the output MUST be the exact same KOC from the KOC reference images. Character DNA: ${params.characterDna}. Do NOT alter her/his face, ethnicity, hairstyle, or body proportions.
2. LOCK PRODUCT DESIGN 100%: Dress the KOC in the EXACT product shown in the product reference image(s): ${params.productAnalysis.englishProductLockPrompt}.
   MUST preserve verbatim: ${lockList}.
   ZERO hallucination, ZERO simplified prints, ZERO changed patterns, ZERO altered seams, buttons, neckline, sleeve length, or footwear shape.
3. CONSISTENT SETTING & LIGHTING (${params.backgroundLabel || scenarioMeta.label} · ${params.aestheticStyle}):
   ${
     bgImage
       ? "LOCK BACKGROUND 100%: Place the KOC naturally standing inside the EXACT room/location shown in the FINAL Background Reference Image. Preserve the exact wall color, furniture, doorway/mirror layout, floor perspective, and natural light direction from the background image (natural shadows on the floor, realistic scale). Do NOT invent a different room or alter the background architecture."
       : scenarioMeta.englishEnvironmentLock
   }
   Vertical 9:16 framing, sharp focus on garment texture and patterns, full-body shot from head to toe.
   ${getTryOnPromptCraftSkill(params.productCategory || "clothing")}${feedbackBlock}`;

  const response = await ai.models.generateContent({
    model: AI_MODELS.image,
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          { inlineData: { data: kocBody.data, mimeType: kocBody.mimeType } },
          { inlineData: { data: kocFace.data, mimeType: kocFace.mimeType } },
          ...extraImgs.map((img) => ({
            inlineData: { data: img.data, mimeType: img.mimeType },
          })),
          ...productImages.map((img) => ({
            inlineData: { data: img.data, mimeType: img.mimeType },
          })),
          ...(bgImage
            ? [{ inlineData: { data: bgImage.data, mimeType: bgImage.mimeType } }]
            : []),
        ],
      },
    ],
    config: {
      responseModalities: ["TEXT", "IMAGE"],
    },
  });

  const { buffer, mimeType } = extractInlineImageFromGenAiResponse(response);
  return uploadMediaBuffer({
    buffer,
    filename: "master-tryon.png",
    folder: "tryon",
    contentType: mimeType,
  });
}

/**
 * Agent 04 — Step 2b: AI Vision QA Check comparing Master Try-on against Original Product & KOC
 */
export async function evaluateTryOnFidelity(params: {
  tryOnImageUrl: string;
  kocFaceUrl: string;
  productImageUrls: string[];
  productAnalysis: ProductAnalysis;
  productCategory?: ProductCategory;
}): Promise<TryOnQaReport> {
  const google = getGoogleProvider();
  const [tryOnImg, kocFace, productImg] = await Promise.all([
    fetchMediaAsBase64(params.tryOnImageUrl),
    fetchMediaAsBase64(params.kocFaceUrl),
    fetchMediaAsBase64(params.productImageUrls[0]),
  ]);

  const { object } = await runWithModelFallback(
    AI_MODELS.text,
    (modelId, signal) =>
      generateObject({
        model: google(modelId),
        maxRetries: 0,
        abortSignal: signal,
        schema: TryOnQaSchema,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Bạn là hệ thống QA kiểm định chất lượng ảnh Try-on thời trang.
Hãy đối chiếu thật khắt khe 3 ảnh sau:
- Ảnh 1: Ảnh KOC mặc thử (Try-on output)
- Ảnh 2: Ảnh chân dung KOC gốc
- Ảnh 3: Ảnh sản phẩm gốc

Danh sách chi tiết sản phẩm BẮT BUỘC PHẢI KHỚP:
${params.productAnalysis.patternAndDesignLock.map((i) => `- ${i}`).join("\n")}

${getQaDefectRubricSkill(params.productCategory || "clothing")}

Hãy chấm điểm trung thực (0-100) cho độ giống KOC, độ khớp họa tiết/đường may, phom dáng, màu sắc và chỉ rõ các sai lệch (nếu có) bằng tiếng Việt.`,
              },
              {
                type: "image",
                image: `data:${tryOnImg.mimeType};base64,${tryOnImg.data}`,
              },
              {
                type: "image",
                image: `data:${kocFace.mimeType};base64,${kocFace.data}`,
              },
              {
                type: "image",
                image: `data:${productImg.mimeType};base64,${productImg.data}`,
              },
            ],
          },
        ],
      }),
    { label: "Agent04b-VisionQA", perModelTimeoutMs: 18_000 }
  );

  return object;
}

/**
 * Agent 04 — Step 3: Generate Scene-Specific Camera Angle Image from Master Try-on
 */
export async function generateSceneAngleImage(params: {
  masterTryOnUrl: string;
  kocFaceUrl: string;
  kocExtraImageUrls?: string[];
  productImageUrl: string;
  characterDna: string;
  productAnalysis: ProductAnalysis;
  scenario?: string | null;
  backgroundImageUrl?: string | null;
  backgroundLabel?: string | null;
  scene: VideoBriefScene;
}): Promise<string> {
  const ai = getGenAiClient();
  const scenarioMeta = getScenarioMeta(params.scenario);

  const extraUrls = (params.kocExtraImageUrls ?? []).slice(0, 2);
  const [masterTryOn, kocFace, extraImgs, productImg, bgImage] =
    await Promise.all([
      fetchMediaAsBase64(params.masterTryOnUrl),
      fetchMediaAsBase64(params.kocFaceUrl),
      Promise.all(extraUrls.map((u) => fetchMediaAsBase64(u))),
      fetchMediaAsBase64(params.productImageUrl),
      params.backgroundImageUrl
        ? fetchMediaAsBase64(params.backgroundImageUrl)
        : Promise.resolve(null),
    ]);

  const focusStr = params.scene.productFocus?.length
    ? `\n- Highlighted Product Focus for this shot: ${params.scene.productFocus.join(", ")}`
    : "";

  const prompt = `MULTI-ANGLE FASHION CONSISTENCY PHOTOGRAPHY (9:16 vertical frame).

INPUT IMAGES:
- Image 1: Master Try-on photo (our KOC already wearing the exact product — keep the SAME person, SAME outfit, SAME lighting/environment continuity).
- Image 2: KOC Face Reference (keep exact facial identity).
${extraImgs.length > 0 ? `- Next ${extraImgs.length} image(s): KOC side-angle / profile reference photos (use these to preserve exact side facial geometry & hair in 3/4 or angled shots).\n` : ""}- Product image: Original Product Reference (keep 100% exact garment pattern, stitching, buttons, cut, and color).${bgImage ? `\n- FINAL IMAGE: Locked Background Reference (${params.backgroundLabel || "KOC Room / Location"}) — keep the EXACT same room/location & lighting from Image 1 and this background photo.` : ""}

SCENE DIRECTION (Scene ${params.scene.sceneNumber} — ${params.scene.shotType}):
${params.scene.imagePrompt}

STRICT LOCKS:
- KOC Identity: ${params.characterDna}
- Product Lock: ${params.productAnalysis.englishProductLockPrompt}${focusStr}
- Environment & Lighting Lock (${params.backgroundLabel || scenarioMeta.label}): ${bgImage ? "Maintain the EXACT room/location, walls, furniture, and natural lighting shown in the Background Reference Image and Master Try-on photo." : scenarioMeta.englishEnvironmentLock}
- Never simplify, blur, or hallucinate any pattern or seam. Photorealistic 9:16 vertical shot.`;

  const response = await ai.models.generateContent({
    model: AI_MODELS.image,
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inlineData: {
              data: masterTryOn.data,
              mimeType: masterTryOn.mimeType,
            },
          },
          { inlineData: { data: kocFace.data, mimeType: kocFace.mimeType } },
          ...extraImgs.map((img) => ({
            inlineData: { data: img.data, mimeType: img.mimeType },
          })),
          {
            inlineData: {
              data: productImg.data,
              mimeType: productImg.mimeType,
            },
          },
          ...(bgImage
            ? [{ inlineData: { data: bgImage.data, mimeType: bgImage.mimeType } }]
            : []),
        ],
      },
    ],
    config: {
      responseModalities: ["TEXT", "IMAGE"],
    },
  });

  const { buffer, mimeType } = extractInlineImageFromGenAiResponse(response);
  return uploadMediaBuffer({
    buffer,
    filename: `scene-${params.scene.sceneNumber}.png`,
    folder: "angles",
    contentType: mimeType,
  });
}

/**
 * Agent 04 — Step 4a: Start Veo 3 Image-to-Video Async Operation (Never times out on Vercel)
 */
export async function startVeo3SceneRender(params: {
  sourceImageUrl: string;
  veoVideoPrompt: string;
}): Promise<{ operationName: string }> {
  const ai = getGenAiClient();
  const sourceImage = await fetchMediaAsBase64(params.sourceImageUrl);

  const operation = await ai.models.generateVideos({
    model: AI_MODELS.veo,
    prompt: params.veoVideoPrompt,
    image: {
      imageBytes: sourceImage.data,
      mimeType: sourceImage.mimeType,
    },
    config: {
      aspectRatio: "9:16",
      personGeneration: "allow_adult",
    },
  });

  if (!operation.name) {
    throw new Error("Veo 3 API không trả về operation name.");
  }

  return { operationName: operation.name };
}

/**
 * Agent 04 — Step 4b: Poll Veo 3 Async Operation & Upload Finished MP4 to Vercel Blob
 */
export async function pollVeo3Operation(operationName: string): Promise<{
  done: boolean;
  videoUrl?: string;
  error?: string;
}> {
  const apiKey = getGeminiApiKey();
  const pollUrl = `https://generativelanguage.googleapis.com/v1beta/${operationName}?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(pollUrl, { cache: "no-store" });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Lỗi kiểm tra tiến độ Veo 3 (HTTP ${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    done?: boolean;
    error?: { message?: string };
    response?: {
      generateVideoResponse?: {
        generatedSamples?: Array<{ video?: { uri?: string } }>;
      };
      generatedVideos?: Array<{ video?: { uri?: string } }>;
    };
  };

  if (!data.done) {
    return { done: false };
  }

  if (data.error) {
    return {
      done: true,
      error: data.error.message || "Veo 3 render thất bại.",
    };
  }

  const videoUri =
    data.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
    data.response?.generatedVideos?.[0]?.video?.uri;

  if (!videoUri) {
    return {
      done: true,
      error: "Veo 3 hoàn tất nhưng không tìm thấy đường dẫn video trả về.",
    };
  }

  // Download generated MP4 bytes using Gemini API key
  const downloadRes = await fetch(videoUri, {
    headers: { "x-goog-api-key": apiKey },
  });

  if (!downloadRes.ok) {
    return {
      done: true,
      error: `Không tải được file MP4 từ Veo 3 (HTTP ${downloadRes.status}).`,
    };
  }

  const videoBuffer = Buffer.from(await downloadRes.arrayBuffer());
  const storedUrl = await uploadMediaBuffer({
    buffer: videoBuffer,
    filename: `veo-scene-${Date.now()}.mp4`,
    folder: "videos",
    contentType: "video/mp4",
  });

  return {
    done: true,
    videoUrl: storedUrl,
  };
}

