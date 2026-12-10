import { readListing } from "./read-listing.js";

const button = document.querySelector("#capture");
const openSidePanelBtn = document.querySelector("#open-sidepanel");
const status = document.querySelector("#status");

openSidePanelBtn?.addEventListener("click", async () => {
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active?.windowId !== undefined && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: active.windowId });
      window.close();
    } else {
      status.textContent = "Trình duyệt chưa hỗ trợ Chrome Side Panel.";
    }
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Không thể mở Side Panel.";
  }
});
const studioOrigins = new Set(["https://ai-agent-aki.vercel.app", "http://localhost:3000"]);
const imageHosts = [
  "shopee.vn", "susercontent.com", "shopeemobile.com", "tiktokcdn.com",
  "tiktokcdn-us.com", "tiktokcdn-eu.com", "ibytedtos.com", "fbcdn.net",
];

async function readImage(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        !imageHosts.some((host) => url.hostname === host || url.hostname.endsWith("." + host))) return null;
    const response = await fetch(url, {
      credentials: "omit", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    const mime = response.headers.get("content-type")?.split(";")[0];
    if (!response.ok || !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(mime)) return null;
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      size += chunk.length;
      if (size > 8_000_000) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk);
    }
    let blob = new Blob(chunks, { type: mime });
    if (blob.size > 850_000 || mime === "image/avif") {
      const bitmap = await createImageBitmap(blob);
      try {
        const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.83));
      } finally {
        bitmap.close();
      }
    }
    if (!blob || blob.size === 0 || blob.size > 850_000) return null;
    return await new Promise((resolve) => {
      const fileReader = new FileReader();
      fileReader.onload = () => resolve(fileReader.result);
      fileReader.onerror = () => resolve(null);
      fileReader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "Đang đọc thông tin và ảnh sản phẩm…";
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    const dashboards = await chrome.tabs.query({
      url: ["https://ai-agent-aki.vercel.app/*", "http://localhost/*"],
    });
    const dashboard = dashboards.filter(({ url }) => {
      if (!url) return false;
      const parsed = new URL(url);
      return studioOrigins.has(parsed.origin) && parsed.pathname === "/";
    }).sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
    if (!dashboard) throw new Error("Hãy mở Dashboard Studio trước.");
    if (!active?.id || !active.url?.startsWith("https://")) {
      throw new Error("Hãy mở trang chi tiết sản phẩm Shopee, TikTok Shop hoặc Facebook Marketplace.");
    }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: active.id }, func: readListing,
    });
    if (!result?.name) {
      throw new Error("Chưa đọc được tên sản phẩm. Hãy mở trang chi tiết, đợi tải xong rồi thử lại.");
    }
    const { imageUrls, specImageUrls = [], ...listing } = result;
    const images = (await Promise.all(imageUrls.map(readImage))).filter(Boolean).slice(0, 3);
    const specImages = (await Promise.all(specImageUrls.map(readImage))).filter(Boolean).slice(0, 2);
    await chrome.scripting.executeScript({
      target: { tabId: dashboard.id },
      args: [{ ...listing, images, specImages, capturedAt: Date.now() }, new URL(dashboard.url).origin],
      func: (listing, origin) => {
        if (location.origin !== origin || location.pathname !== "/") throw new Error("Tab Studio đã đổi trang.");
        sessionStorage.setItem("xu-studio:product-capture", JSON.stringify(listing));
      },
    });
    status.textContent = "Đã gửi dữ liệu. Trong form chiến dịch, bấm “Đọc dữ liệu đã gửi”.";
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Không đọc được trang sản phẩm.";
  } finally {
    button.disabled = false;
  }
});
