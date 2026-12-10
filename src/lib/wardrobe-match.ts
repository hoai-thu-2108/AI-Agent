import type { KocWardrobeItem } from "@/db/schema";
import type { MarketplacePlatform, StylingAccessoryItem } from "@/types/agent";

function normalizeVn(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  return normalizeVn(text)
    .split(" ")
    .filter((t) => t.length >= 2);
}

/**
 * Deterministic 0-token matcher that pairs Agent 02 recommended styling slots
 * with Xu's fixed wardrobe items (`koc_wardrobe`) when a strong slot + keyword match exists.
 */
export function matchStylingWithWardrobe(
  recommended: StylingAccessoryItem[],
  wardrobe: KocWardrobeItem[],
  fallbackPlatform: MarketplacePlatform
): StylingAccessoryItem[] {
  if (!wardrobe.length || !recommended.length) return recommended;

  const usedWardrobeIds = new Set<number>();

  return recommended.map((rec) => {
    const sameSlot = wardrobe.filter(
      (w) => w.slot === rec.slot && !usedWardrobeIds.has(w.id)
    );
    if (sameSlot.length === 0) return rec;

    const queryTokens = new Set([
      ...tokenize(rec.name),
      ...tokenize(rec.searchKeyword),
      ...tokenize(rec.englishVisualLock),
    ]);

    let best: KocWardrobeItem | null = null;
    let bestScore = -1;

    for (const candidate of sameSlot) {
      let score = 10; // Base score for exact slot match
      const candidateTokens = [
        ...tokenize(candidate.name),
        ...candidate.colorTags.flatMap(tokenize),
        ...candidate.styleTags.flatMap(tokenize),
        ...tokenize(candidate.englishVisualLock),
      ];
      for (const tok of candidateTokens) {
        if (queryTokens.has(tok)) score += 6;
      }
      if (candidate.imageUrl) score += 4;
      if (candidate.affiliateUrl) score += 3;

      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    if (!best) return rec;
    usedWardrobeIds.add(best.id);

    return {
      ...rec,
      name: best.name,
      englishVisualLock: best.englishVisualLock || rec.englishVisualLock,
      imageUrl: best.imageUrl || rec.imageUrl || null,
      affiliateUrl: best.affiliateUrl || rec.affiliateUrl || null,
      priceNote: best.priceNote || rec.priceNote || null,
      platform: best.platform || fallbackPlatform,
      wardrobeItemId: best.id,
    };
  });
}

