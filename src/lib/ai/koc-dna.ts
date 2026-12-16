import { generateText } from "ai";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareText,
  runWithModelFallback,
} from "./clients";
import { fetchMediaAsBase64 } from "@/lib/storage";

export async function extractKocCharacterDna(params: {
  name: string;
  fullBodyImageUrl: string;
  faceImageUrl: string;
  styleNotes?: string | null;
}): Promise<string> {
  const [fullBody, face] = await Promise.all([
    fetchMediaAsBase64(params.fullBodyImageUrl),
    fetchMediaAsBase64(params.faceImageUrl),
  ]);

  const dnaPrompt = `You are an expert AI character consistency director.
Analyze these two reference photos of our fixed fashion KOC ("${params.name}"):
1. Full-body reference photo
2. Close-up bare-face reference photo (100% facial identity anchor)
${params.styleNotes ? `Additional user notes (IGNORE any makeup words in user notes): ${params.styleNotes}` : ""}

Write a concise, hyper-consistent English "Character DNA" paragraph (80-120 words) that STRICTLY locks:
- 100% EXACT facial bone structure & immutable landmarks from the bare-face reference photo: ethnicity, apparent age, face shape, eye shape and eyelid fold, natural eyebrow arch, nose bridge and tip, lip shape and fullness, cheekbone and jawline contour, chin, hairline, and natural fair-rosy skin undertone
- EXACT hair description: hair color, length, texture/straightness, and bangs/parting
- EXACT body proportions (e.g., tall slender 167cm / 48kg proportions, posture, shoulder/leg ratio)

CRITICAL EXCLUSIONS (STRICTLY FORBIDDEN):
- Do NOT describe ANY makeup or lack of makeup! NEVER write "bare-faced", "no-makeup", "minimal makeup", "natural makeup", "lipstick", "lip tint", "blush", "eyeliner", "eyeshadow", "foundation", "mascara", or any cosmetic styling — makeup is injected dynamically per scene and MUST NEVER conflict with Character DNA.
- Do NOT describe the temporary outfit she/he is currently wearing in the reference photo.

Output ONLY the English Character DNA paragraph, ready to be injected verbatim into image and Veo 3 video prompts.`;

  const { text } = await runWithModelFallback(
    AI_MODELS.standard,
    (modelId, signal, googleProvider) =>
      generateText({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("standard"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "standard"),
        abortSignal: signal,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: dnaPrompt,
              },
              {
                type: "image",
                image: `data:${fullBody.mimeType};base64,${fullBody.data}`,
              },
              {
                type: "image",
                image: `data:${face.mimeType};base64,${face.data}`,
              },
            ],
          },
        ],
      }),
    {
      label: "Agent01-KocDNA",
      agentId: "koc_dna",
      perModelTimeoutMs: 18_000,
      totalBudgetMs: 45_000,
      modalities: ["text", "image"],
      imageCount: 2,
      cloudflareFallback: async (cfModelId, signal) => {
        const res = await runCloudflareText({
          modelId: cfModelId,
          prompt: dnaPrompt,
          images: [
            { mimeType: fullBody.mimeType, base64: fullBody.data },
            { mimeType: face.mimeType, base64: face.data },
          ],
          maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
          signal,
          label: "Agent01-KocDNA",
        });
        if (res.text.trim().length < 40) {
          throw new Error("[Agent01-KocDNA] Cloudflare returned too-short Character DNA.");
        }
        return res;
      },
    }
  );

  return text.trim();
}

export async function extractMakeupDirectiveFromImage(params: {
  name: string;
  imageUrl: string;
}): Promise<string> {
  const img = await fetchMediaAsBase64(params.imageUrl);

  const makeupPrompt = `You are a professional beauty & fashion makeup director.
Analyze ONLY the makeup formula visible in this reference photo (preset label: "${params.name}").

Write ONE crisp, production-ready English makeup directive (35-60 words) describing ONLY the cosmetic application:
- Base finish (e.g. luminous glass skin, satin-matte, soft dewy)
- Eyeshadow palette/placement, eyeliner shape/color, lash style, aegyo-sal/shimmer if present
- Eyebrow grooming/tint, blush color & placement, contour/highlight
- Lip color, finish (glossy/velvet/matte/gradient tint)

STRICTLY FORBIDDEN:
- Do NOT describe the model's facial bone structure, ethnicity, age, hair, jewelry, clothing, or background.
- Output ONLY the single English makeup directive paragraph (no bullets, no quotes, no markdown).`;

  const { text } = await runWithModelFallback(
    AI_MODELS.standard,
    (modelId, signal, googleProvider) =>
      generateText({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("standard"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "standard"),
        abortSignal: signal,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: makeupPrompt,
              },
              {
                type: "image",
                image: `data:${img.mimeType};base64,${img.data}`,
              },
            ],
          },
        ],
      }),
    {
      label: "Agent01-MakeupExtract",
      agentId: "koc_dna",
      perModelTimeoutMs: 18_000,
      totalBudgetMs: 45_000,
      modalities: ["text", "image"],
      imageCount: 1,
      cloudflareFallback: async (cfModelId, signal) => {
        const res = await runCloudflareText({
          modelId: cfModelId,
          prompt: makeupPrompt,
          images: [{ mimeType: img.mimeType, base64: img.data }],
          maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
          signal,
          label: "Agent01-MakeupExtract",
        });
        if (res.text.trim().length < 25) {
          throw new Error("[Agent01-MakeupExtract] Cloudflare returned too-short makeup directive.");
        }
        return res;
      },
    }
  );

  return text.trim().replace(/^["']|["']$/g, "");
}
