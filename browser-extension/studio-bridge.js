// Lightweight 0-token bridge between Xu Studio tab and Chrome Side Panel
(function initXuStudioBridge() {
  const STORAGE_KEY = "xuSidekickCampaign";
  const LOCAL_KEY = "xu-studio:sidekick-campaign";

  function saveCampaign(payload) {
    if (!payload || !Array.isArray(payload.scenes)) return;
    try {
      chrome.storage.local
        .set({ [STORAGE_KEY]: payload })
        .then(() => {
          window.postMessage(
            { type: "XU_STUDIO_SYNC_ACK", briefId: payload.briefId },
            window.location.origin
          );
        })
        .catch(() => {});
    } catch {
      // Extension context may have been reloaded; sidepanel.js will actively pull from localStorage
    }
  }

  // Sync any previously saved campaign on page load
  try {
    const existingRaw = localStorage.getItem(LOCAL_KEY);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw);
      if (parsed && parsed.briefId) saveCampaign(parsed);
    }
  } catch {
    // Ignore storage read errors
  }

  // Listen to live sync button clicks in StudioClient
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === "XU_STUDIO_SYNC_CAMPAIGN" && event.data?.payload) {
      saveCampaign(event.data.payload);
    }
  });
})();

