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

  const clean = (value, limit) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
  const heading = document.querySelector("h1");
  const name = clean(product?.name, 250) ||
    clean(heading?.innerText, 250) || clean(meta("og:title"), 250);
  if (!name || /^(?:Shopee(?: Việt Nam)?|TikTok(?: Shop)?|Facebook|Marketplace|Đăng nhập|Log in|Captcha)$/i.test(name)) return null;

  // Collect richer visible description + specification blocks on Shopee / TikTok Shop
  const descCandidates = [
    product?.description,
    document.querySelector('[itemprop="description"]')?.textContent,
    document.querySelector(".product-detail")?.innerText,
    document.querySelector('[data-testid="pdp-product-description"]')?.innerText,
    meta("og:description"),
  ].filter((v) => typeof v === "string" && v.trim().length > 0);

  // Extract visible variation labels (colors / sizes) when present
  const variantTexts = Array.from(
    document.querySelectorAll('button[aria-label], [role="radio"], .product-variation')
  )
    .map((el) => clean(el.innerText || el.getAttribute("aria-label"), 40))
    .filter((t) => t && t.length <= 35 && !/^(mua ngay|thêm vào giỏ|chat ngay|xem shop|theo dõi)$/i.test(t));
  const uniqueVariants = [...new Set(variantTexts)].slice(0, 16);

  const longestDesc = descCandidates.sort((a, b) => b.length - a.length)[0] || "";
  const description = clean(
    uniqueVariants.length > 0
      ? `${longestDesc}\nPhân loại trên trang: ${uniqueVariants.join(", ")}`
      : longestDesc,
    8000
  );

  const offer = [product?.offers].flat().find((entry) => entry && typeof entry === "object");
  const amount = offer?.price ?? offer?.lowPrice ?? meta("product:price:amount");
  const currency = clean(offer?.priceCurrency || meta("product:price:currency"), 10);
  const priceElement = document.querySelector('[itemprop="price"]');
  const nearbyText = heading?.parentElement?.parentElement?.innerText?.slice(0, 1000) || "";
  const visiblePrice = nearbyText.match(/(?:[₫đ]\s*\d[\d.,]*|\d[\d.,]*\s*(?:₫|đ|VND))(?:\s*[-–]\s*(?:[₫đ]\s*\d[\d.,]*|\d[\d.,]*\s*(?:₫|đ|VND)))?/i)?.[0];
  const price = amount != null && /\d/.test(String(amount))
    ? clean([amount, offer?.highPrice && offer.highPrice !== amount ? `– ${offer.highPrice}` : "", currency].filter(Boolean).join(" "), 80)
    : clean(priceElement?.getAttribute("content") || priceElement?.textContent || visiblePrice, 80);

  const toHttps = (value) => {
    if (typeof value !== "string" || !value.trim() || value.startsWith("data:")) return null;
    try {
      const url = new URL(value, origin);
      if (url.protocol !== "https:") return null;
      if (/\.(svg|ico|gif)(\?|$)/i.test(url.pathname)) return null;
      return url.href;
    } catch {
      return null;
    }
  };

  // Primary gallery images
  const galleryImgs = Array.from(document.querySelectorAll("img"))
    .filter((img) => {
      const rect = img.getBoundingClientRect();
      return rect.width >= 160 && rect.height >= 160;
    })
    .map((img) => ({
      url: toHttps(img.currentSrc || img.src),
      alt: `${img.alt || ""} ${img.className || ""}`.toLowerCase(),
      top: img.getBoundingClientRect().top,
    }))
    .filter((x) => Boolean(x.url));

  const primarySet = new Set();
  for (const raw of [
    ...[product?.image].flat().map((image) => typeof image === "string" ? image : image?.contentUrl || image?.url),
    ...Array.from(document.querySelectorAll('meta[property="og:image"], img[itemprop="image"]'),
      (element) => element.content || element.currentSrc || element.src),
    ...galleryImgs.filter((g) => g.top < 1100 && !/size|bảng|chart|color|màu/i.test(g.alt)).map((g) => g.url),
  ]) {
    const resolved = toHttps(raw);
    if (resolved) primarySet.add(resolved);
  }
  const imageUrls = [...primarySet].slice(0, 6);

  // Spec / Size-chart / Color-table images (from description area or size-keyword images)
  const specSet = new Set();
  for (const g of galleryImgs) {
    if (primarySet.has(g.url)) continue;
    if (/size|bảng|chart|thông số|color|màu/i.test(g.alt) || g.top >= 1100) {
      specSet.add(g.url);
    }
  }
  const specImageUrls = [...specSet].slice(0, 4);

  return { url: origin + pathname, name, description, price, imageUrls, specImageUrls };
}
