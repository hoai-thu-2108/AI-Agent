import { z } from "zod";
import type { ProductCategory } from "@/types/agent";

export const productCaptureKey = "xu-studio:product-capture";

export const productCaptureSchema = z.object({
  url: z.string().url().max(2048),
  name: z.string().trim().min(1).max(250),
  description: z.string().max(8000),
  price: z.string().max(80),
  images: z.array(z.string().max(1_140_000).regex(
    /^data:image\/(?:jpeg|png|webp|avif);base64,[A-Za-z0-9+/]+=*$/
  )).max(3),
  specImages: z.array(z.string().max(1_140_000).regex(
    /^data:image\/(?:jpeg|png|webp|avif);base64,[A-Za-z0-9+/]+=*$/
  )).max(2).optional().default([]),
  capturedAt: z.number().min(0),
});

export type ProductCapture = z.infer<typeof productCaptureSchema>;

function identify(value: string) {
  try {
    const { protocol, hostname, pathname, username, password } = new URL(value.trim());
    if (protocol !== "https:" || username || password) return null;
    const on = (host: string) => hostname === host || hostname.endsWith("." + host);
    if (on("shopee.vn") || on("shp.ee")) {
      const match = pathname.match(/\/product\/(\d+)\/(\d+)|-i\.(\d+)\.(\d+)/i);
      return { site: "shopee", id: match && `${match[1] ?? match[3]}.${match[2] ?? match[4]}`, short: ["s.shopee.vn", "shp.ee"].includes(hostname) };
    }
    if (on("tiktok.com") || on("tiktokshop.com")) {
      const match = pathname.match(/\/(?:view\/product|product|shop\/pdp)\/(?:[^/]+\/)?(\d+)\/?$/i);
      return { site: "tiktok", id: match?.[1], short: ["vt.tiktok.com", "vm.tiktok.com"].includes(hostname) || /^\/t\//.test(pathname) };
    }
    if (on("facebook.com") || on("fb.com")) {
      const match = pathname.match(/\/marketplace\/item\/(\d+)/i);
      return { site: "facebook", id: match?.[1], short: /^\/share\//.test(pathname) };
    }
  } catch {
    return null;
  }
  return null;
}

export function matchProductCapture(input: string, captured: string): "match" | "short" | null {
  const source = identify(captured);
  const requested = identify(input);
  if (!source?.id || source.site !== requested?.site) return null;
  if (source.id === requested.id) return "match";
  return requested.short && !requested.id ? "short" : null;
}

export function inferProductCategory(name: string): ProductCategory | null {
  const normalized = name.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  if (/^(?:\[[^\]]+\]\s*)?(?:giay|dep|guoc|sneaker|sandal|loafer|boots?)\b/.test(normalized)) return "footwear";
  if (/\bchan vay\b/.test(normalized) || /^(?:\[[^\]]+\]\s*)?(?:ao|quan|blazer|jumpsuit|pijama)\b/.test(normalized)) return "clothing";
  if (/\b(?:vay|dam|dress)\b/.test(normalized)) return "dress";
  if (/\b(?:giay|sneakers?|sandals?|loafers?|boots?)\b/.test(normalized)) return "footwear";
  if (/\b(?:ao|quan|blazer|jumpsuit|pijama)\b/.test(normalized)) return "clothing";
  return null;
}
