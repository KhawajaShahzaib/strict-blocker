// Strict Blocker - background service worker.
// Keeps the network rules and page scripts in sync with the user's settings.

const DEFAULTS = {
  enabled: true,     // master switch
  adult: true,       // adult / vulgar site blocking
  safesearch: true,  // force SafeSearch + YouTube Restricted Mode
  stealth: true,     // anti-adblock detection countermeasures
  allowlist: []      // hostnames where blocking is paused
};

const ALLOWLIST_RULE_ID = 1;

async function getState() {
  const s = await chrome.storage.local.get(DEFAULTS);
  return { ...DEFAULTS, ...s };
}

function hostPatterns(hosts) {
  const out = [];
  for (const h of hosts) out.push(`*://${h}/*`, `*://*.${h}/*`);
  return out;
}

async function applyRulesets(s) {
  const enable = [];
  const disable = [];
  (s.enabled ? enable : disable).push("ads");
  (s.enabled && s.adult ? enable : disable).push("adult");
  (s.enabled && s.safesearch ? enable : disable).push("safesearch");
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: enable,
    disableRulesetIds: disable
  });

  // Per-site allowlist: allow everything on those pages. Priority 100 is above
  // the ad rules (1-3) but below the adult (200) and SafeSearch (300) rules.
  const addRules = s.allowlist.length
    ? [{
        id: ALLOWLIST_RULE_ID,
        priority: 100,
        action: { type: "allowAllRequests" },
        condition: { requestDomains: s.allowlist, resourceTypes: ["main_frame", "sub_frame"] }
      }]
    : [];
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [ALLOWLIST_RULE_ID],
    addRules
  });
}

async function applyContentScripts(s) {
  const existing = await chrome.scripting.getRegisteredContentScripts();
  if (existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: existing.map((c) => c.id) });
  }
  if (!s.enabled) return;

  const base = {
    matches: ["<all_urls>"],
    allFrames: true,
    runAt: "document_start",
    persistAcrossSessions: true
  };
  if (s.allowlist.length) base.excludeMatches = hostPatterns(s.allowlist);

  const scripts = [
    // CSS injected this way is not visible to the page (no <style> tag to find).
    { ...base, id: "cosmetic", css: ["content/cosmetic.css"], js: ["content/cosmetic.js"] }
  ];
  // Removes the ad schedule from YouTube's video data before the player sees it.
  scripts.push({
    ...base, id: "yt-noads", js: ["content/yt-noads.js"], world: "MAIN",
    matches: ["*://*.youtube.com/*", "*://*.youtube-nocookie.com/*"]
  });
  if (s.stealth) {
    scripts.push({ ...base, id: "stealth", js: ["content/stealth.js"], world: "MAIN" });
  }
  await chrome.scripting.registerContentScripts(scripts);
}

async function applyBadge(s) {
  await chrome.declarativeNetRequest.setExtensionActionOptions({
    displayActionCountAsBadgeText: s.enabled
  });
  await chrome.action.setBadgeBackgroundColor({ color: s.enabled ? "#b3261e" : "#777" });
  if (!s.enabled) await chrome.action.setBadgeText({ text: "off" });
  else await chrome.action.setBadgeText({ text: "" });
}

let applying = Promise.resolve();
function applyAll() {
  applying = applying.then(async () => {
    const s = await getState();
    await applyRulesets(s);
    await applyContentScripts(s);
    await applyBadge(s);
  }).catch((e) => console.error("Strict Blocker apply failed:", e));
  return applying;
}

chrome.runtime.onInstalled.addListener(applyAll);
chrome.runtime.onStartup.addListener(applyAll);

function normalizeHost(h) {
  return String(h || "").trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    const s = await getState();
    switch (msg && msg.type) {
      case "getState":
        return reply(s);
      case "setOption": {
        if (!(msg.key in DEFAULTS) || msg.key === "allowlist") return reply(s);
        await chrome.storage.local.set({ [msg.key]: !!msg.value });
        break;
      }
      case "setAllowed": {
        const host = normalizeHost(msg.host);
        if (!host) return reply(s);
        const list = new Set(s.allowlist);
        if (msg.allowed) list.add(host); else list.delete(host);
        await chrome.storage.local.set({ allowlist: [...list].sort() });
        break;
      }
      default:
        return reply(s);
    }
    await applyAll();
    reply(await getState());
  })();
  return true; // async reply
});
