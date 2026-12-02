export const PIN_COOKIE_NAME = "studio_pin_session";

/**
 * Edge-compatible SHA-256 token derived from STUDIO_ACCESS_PIN.
 * Used by both Next.js Middleware (Edge) and API Route (Node).
 */
export async function derivePinToken(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`ai-fashion-studio::${pin.trim()}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function getConfiguredPin(): string {
  return (process.env.STUDIO_ACCESS_PIN || "").trim();
}

