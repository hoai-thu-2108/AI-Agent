// Executed in the selected tab. Keep all dependencies inside this function.
export function readListing() {
  const { hostname, pathname, origin } = location;
  const isHost = (host) => hostname === host || hostname.endsWith("." + host);
  const isShopee = isHost("shopee.vn");
  const isTikTok = isHost("tiktok.com") || isHost("tiktokshop.com");
  const isFacebook = isHost("facebook.com");
  if (!(
    (isShopee && /(?:\/product\/\d+\/\d+|-i\.\d+\.\d+)/i.test(pathname)) ||
    (isTikTok && /\/(?:view\/product|product|shop\/pdp)\//i.test(pathname)) ||
    (isFacebook && /\/marketplace\/item\/\d+/i.test(pathname))
  )) return null;

  const meta = (name) => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content;
  function findProduct(node) {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const entry of node) {
        const product = findProduct(entry);
        if (product) return product;
      }
      return null;
    }
    if ([node["@type"]].flat().some((type) => typeof type === "string" && /(?:^|\/)Product$/.test(type)) && node.name) return node;
    return findProduct(node["@graph"]) || findProduct(node.mainEntity);
  }
  let product;
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      product = findProduct(JSON.parse(script.textContent));
      if (product) break;
    } catch { /* Other metadata may still be available. */ }
  }

  const clean = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
  const heading = document.querySelector("h1");
  const name = clean(product?.name, 250) ||
    clean(heading?.innerText, 250) || clean(meta("og:title"), 250);
  if (!name || /^(?:Shopee(?: Việt Nam)?|TikTok(?: Shop)?|Facebook|Marketplace|Đăng nhập|Log in|Captcha)$/i.test(name)) return null;
  const description = clean(product?.description, 8000) ||
    clean(document.querySelector('[itemprop="description"]')?.textContent, 8000) ||
    clean(meta("og:description"), 8000);
  const offer = [product?.offers].flat().find((entry) => entry && typeof entry === "object");
  const amount = offer?.price ?? offer?.lowPrice ?? meta("product:price:amount");
  const currency = clean(offer?.priceCurrency || meta("product:price:currency"), 10);
  const priceElement = document.querySelector('[itemprop="price"]');
  const nearbyText = heading?.parentElement?.parentElement?.innerText?.slice(0, 1000) || "";
  const visiblePrice = nearbyText.match(/(?:[₫đ]\s*\d[\d.,]*|\d[\d.,]*\s*(?:₫|đ|VND))(?:\s*[-–]\s*(?:[₫đ]\s*\d[\d.,]*|\d[\d.,]*\s*(?:₫|đ|VND)))?/i)?.[0];
  const price = amount != null && /\d/.test(String(amount))
    ? clean([amount, offer?.highPrice && offer.highPrice !== amount ? `– ${offer.highPrice}` : "", currency].filter(Boolean).join(" "), 80)
    : clean(priceElement?.getAttribute("content") || priceElement?.textContent || visiblePrice, 80);
  const imageUrls = [...new Set([
    ...[product?.image].flat().map((image) => typeof image === "string" ? image : image?.contentUrl || image?.url),
    ...Array.from(document.querySelectorAll('meta[property="og:image"], img[itemprop="image"]'),
      (element) => element.content || element.currentSrc || element.src),
  ].flatMap((value) => {
    if (!value || typeof value !== "string") return [];
    try {
      const url = new URL(value, origin);
      return url.protocol === "https:" ? [url.href] : [];
    } catch {
      return [];
    }
  }))].slice(0, 6);
  return { url: origin + pathname, name, description, price, imageUrls };
}
