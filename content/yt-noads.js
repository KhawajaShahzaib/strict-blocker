// Strict Blocker - YouTube ad remover. Runs in the page's own JS world at
// document_start on youtube.com, before YouTube's scripts. It strips the ad
// schedule out of the video data YouTube downloads, so most video ads (incl.
// the "Skip in 5s" ones) are never scheduled to play at all.
(() => {
  "use strict";
  const AD_KEYS = ["adPlacements", "adSlots", "playerAds", "adBreakHeartbeatParams"];

  function prune(obj) {
    if (!obj || typeof obj !== "object") return obj;
    try {
      const targets = [obj, obj.playerResponse, obj.response?.playerResponse];
      if (Array.isArray(obj)) for (const item of obj) targets.push(item?.playerResponse);
      for (const t of targets) {
        if (!t || typeof t !== "object") continue;
        for (const k of AD_KEYS) if (k in t) delete t[k];
      }
    } catch (_) {}
    return obj;
  }

  const looksLikePlayerData = (s) =>
    typeof s === "string" && s.length > 200 && /"(adPlacements|adSlots|playerAds)"/.test(s);

  // Make wrapped functions look native (YouTube checks some of these).
  const nativeToString = Function.prototype.toString;
  function disguise(fake, original) {
    try {
      Object.defineProperty(fake, "name", { value: original.name, configurable: true });
      Object.defineProperty(fake, "toString", {
        value: () => nativeToString.call(original), configurable: true, writable: true
      });
    } catch (_) {}
    return fake;
  }

  // 1) JSON.parse - used for player data in embedded JSON and some XHRs.
  const origParse = JSON.parse;
  JSON.parse = disguise(function parse(text, reviver) {
    const out = origParse.apply(this, arguments);
    return looksLikePlayerData(text) ? prune(out) : out;
  }, origParse);

  // 2) fetch() responses for /youtubei/v1/player and /next (when you click a video).
  const origJson = Response.prototype.json;
  Response.prototype.json = disguise(function json() {
    const p = origJson.apply(this, arguments);
    if (/\/youtubei\/v1\/(player|next)/.test(this.url || "")) return p.then(prune);
    return p;
  }, origJson);

  const origText = Response.prototype.text;
  Response.prototype.text = disguise(function text() {
    const p = origText.apply(this, arguments);
    if (!/\/youtubei\/v1\/(player|next)/.test(this.url || "")) return p;
    return p.then((t) => {
      if (!looksLikePlayerData(t)) return t;
      try { return JSON.stringify(prune(origParse(t))); } catch (_) { return t; }
    });
  }, origText);

  // 3) The data embedded in the first page load (window.ytInitialPlayerResponse).
  for (const name of ["ytInitialPlayerResponse", "ytInitialData"]) {
    let value;
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        get() { return value; },
        set(v) { value = prune(v); }
      });
    } catch (_) {}
  }
})();
