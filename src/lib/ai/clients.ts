import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { GoogleGenAI } from "@google/genai";

export function getGeminiApiKey(): string {
  const key =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      "Thiếu biến môi trường GOOGLE_GENERATIVE_AI_API_KEY. Hãy lấy key miễn phí tại Google AI Studio và thêm vào .env.local hoặc Vercel Settings."
    );
  }
  return key;
}

export function getGoogleProvider() {
  return createGoogleGenerativeAI({
    apiKey: getGeminiApiKey(),
  });
}

export function getGenAiClient() {
  return new GoogleGenAI({
    apiKey: getGeminiApiKey(),
  });
}

export const AI_MODELS = {
  text: process.env.GEMINI_TEXT_MODEL || "gemini-2.5-flash",
  creative: process.env.GEMINI_CREATIVE_MODEL || "gemini-2.5-flash",
  image: process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image-preview",
  veo: process.env.VEO_MODEL || "veo-3.0-generate-preview",
};

