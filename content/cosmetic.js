// Strict Blocker - page cleanup (runs in the extension's isolated world).
// 1) Removes "please disable your ad blocker" walls and unlocks scrolling.
// 2) Skips / fast-forwards YouTube video ads.
(() => {
  "use strict";

  const WALL_TEXT = /(\bad[\s-]?block|blocking ads|disable your ad|turn off your ad|whitelist (us|our|this)|allowlist (us|our|this)|support us by (disabling|allowing)|ads? (are|is) blocked|detected an ad|using an ad)/i;

  function isOverlay(el) {
    if (!(el instanceof HTMLElement)) return false;
    const cs = getComputedStyle(el);
    if (cs.position !== "fixed" && cs.position !== "absolute" && cs.position !== "sticky") return false;
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    const z = parseInt(cs.zIndex, 10) || 0;
    const big = r.width * r.height > window.innerWidth * window.innerHeight * 0.15;
    return z >= 10 && big;
  }

  function unlockScroll() {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.overflow === "hidden" || cs.overflowY === "hidden") {
        el.style.setProperty("overflow", "auto", "important");
        el.style.setProperty("overflow-y", "auto", "important");
      }
      if (cs.position === "fixed") el.style.setProperty("position", "static", "important");
      if (cs.filter && cs.filter !== "none") el.style.setProperty("filter", "none", "important");
    }
    // Content blurred behind the wall
    for (const el of document.querySelectorAll("body > *")) {
      const f = getComputedStyle(el).filter;
      if (f && f.includes("blur")) el.style.setProperty("filter", "none", "important");
    }
  }

  function removeWalls() {
    if (!document.body) return;
    let removed = false;
    const candidates = document.querySelectorAll(
      "body > div, body > section, body > aside, body > dialog, body > div > div, [role='dialog'], [aria-modal='true'], dialog[open]"
    );
    for (const el of candidates) {
      if (!el.isConnected) continue;
      const text = (el.innerText || "").slice(0, 2000);
      if (!WALL_TEXT.test(text)) continue;
      if (!isOverlay(el) && !(el.matches("dialog[open], [aria-modal='true']"))) continue;
      el.remove();
      removed = true;
    }
    if (removed) {
      // Remove empty full-screen backdrops left behind.
      for (const el of document.querySelectorAll("body > div")) {
        if (isOverlay(el) && !(el.innerText || "").trim() && !el.querySelector("video, img, iframe, canvas")) {
          el.remove();
        }
      }
      unlockScroll();
    }
  }

  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; removeWalls(); }, 250);
  }

  function startWallWatcher() {
    removeWalls();
    const mo = new MutationObserver(schedule);
    mo.observe(document.documentElement, { childList: true, subtree: true });
    // Most walls appear within the first minute; stop watching after that to save CPU,
    // but keep a light periodic check.
    setTimeout(() => { mo.disconnect(); setInterval(removeWalls, 5000); }, 60000);
  }

  // ---------------------------------------------------------------------------
  // Video ad skipping helpers (shared by YouTube and other sites).
  // ---------------------------------------------------------------------------
  function isVisible(el) {
    if (!el.isConnected || el.disabled || el.getAttribute("aria-disabled") === "true") return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity) > 0.05 &&
      cs.pointerEvents !== "none";
  }

  // Some players ignore a bare .click(); send the full pointer/mouse sequence
  // at the button's centre, like a real click.
  function realClick(el) {
    const r = el.getBoundingClientRect();
    const opts = {
      bubbles: true, cancelable: true, composed: true, view: window, button: 0, buttons: 1,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true,
      pointerType: "mouse"
    };
    try {
      el.dispatchEvent(new PointerEvent("pointerover", opts));
      el.dispatchEvent(new PointerEvent("pointerdown", opts));
      el.dispatchEvent(new MouseEvent("mousedown", opts));
      el.focus?.({ preventScroll: true });
      el.dispatchEvent(new PointerEvent("pointerup", { ...opts, buttons: 0 }));
      el.dispatchEvent(new MouseEvent("mouseup", { ...opts, buttons: 0 }));
    } catch (_) {}
    el.click();
  }

  // Fast-forward an ad video; remember what we changed so it can be undone
  // when the real video starts (YouTube reuses the same <video> element).
  const touched = new WeakMap();
  function fastForward(v) {
    if (!touched.has(v)) touched.set(v, { muted: v.muted, rate: v.playbackRate });
    v.muted = true;
    if (isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.3) {
      v.currentTime = Math.max(v.duration - 0.1, 0);
    }
    if (v.playbackRate !== 16) v.playbackRate = 16;
    if (v.paused) v.play().catch(() => {});
  }
  function restore(v) {
    const saved = touched.get(v);
    if (!saved) return;
    touched.delete(v);
    v.muted = saved.muted;
    v.playbackRate = saved.rate === 16 ? 1 : saved.rate;
  }

  // ---------------------------------------------------------------------------
  // YouTube: skip ads in the player and remove the "ad blockers not allowed" popup.
  // ---------------------------------------------------------------------------
  const YT_SKIP = [
    ".ytp-ad-skip-button", ".ytp-ad-skip-button-modern", ".ytp-skip-ad-button",
    ".ytp-ad-skip-button-slot button", ".ytp-ad-skip-button-container button",
    "[class*='ytp-skip-ad'] button", "button[class*='ytp-skip-ad']", "button[id^='skip-button']",
    ".ytp-ad-skip-button-text", ".ytp-skip-ad-button__text"
  ].join(",");

  function youtube() {
    setInterval(() => {
      const player = document.querySelector(".html5-video-player");
      const v = player && player.querySelector("video");
      const adShowing = player && (player.classList.contains("ad-showing") ||
        player.classList.contains("ad-interrupting"));
      if (v) {
        if (adShowing) fastForward(v);
        else restore(v);
      }
      for (const b of document.querySelectorAll(YT_SKIP)) {
        const btn = b.closest("button") || b;
        if (isVisible(btn)) realClick(btn);
      }
      for (const o of document.querySelectorAll(".ytp-ad-overlay-close-button")) o.click();

      const enforcement = document.querySelector("ytd-enforcement-message-view-model");
      if (enforcement) {
        const popup = enforcement.closest("tp-yt-paper-dialog") || enforcement;
        popup.remove();
        const backdrop = document.querySelector("tp-yt-iron-overlay-backdrop");
        if (backdrop) backdrop.remove();
        const v = document.querySelector("video.html5-main-video");
        if (v && v.paused) v.play().catch(() => {});
      }
    }, 300);
  }

  // ---------------------------------------------------------------------------
  // Other sites: video ads from Google IMA, JW Player, Video.js, Brightcove and
  // similar players. Clicks "Skip Ad" as soon as it appears and fast-forwards
  // videos that are clearly ads.
  // ---------------------------------------------------------------------------
  const SKIP_SELECTORS = [
    ".videoAdUiSkipButton", ".videoAdUiSkipContainer button", ".ima-skip-button",
    ".jw-skip", ".jw-skip-button", ".vjs-ad-skip", ".videojs-ads-skip", ".vast-skip-button",
    ".skip-ad", ".skipAd", ".skip-ads", ".ad-skip", ".adSkip", ".ad-skip-button",
    "[class*='skip-ad' i]", "[class*='skipad' i]", "[class*='ad-skip' i]", "[class*='adskip' i]",
    "[id*='skip-ad' i]", "[id*='skipad' i]", "[aria-label*='skip ad' i]",
    "[aria-label*='skip advert' i]", "[title*='skip ad' i]"
  ].join(",");
  // "Skip Ad", "Skip Ads >", "Skip advertisement", "Skip ▶" - but not "Skip in 5".
  const SKIP_TEXT = /^skip(\s+(this\s+)?(ad|ads|advert|advertisement))?\s*[›»>▶⏭→]*$/i;
  // Exact class names only: loose matches (e.g. "ad-container" inside
  // "head-container") would fast-forward real videos.
  const AD_CONTEXT = [
    ".jw-flag-ads", ".jw-flag-ads-vpaid", ".vjs-ad-playing", ".vjs-ad-loading", ".ima-ad-container",
    ".videoAdUi", ".preroll", ".pre-roll", ".preroll-ad", ".video-ad", ".videoAd", ".video-ads",
    ".ad-playing", ".ad-showing", ".vast-ad", ".vast-player", ".bc-ad-playing", "#preroll",
    "[data-ad-playing='true']"
  ].join(",");
  const AD_FRAME_HOST = /(^|\.)(imasdk\.googleapis\.com|googlesyndication\.com|doubleclick\.net|innovid\.com|springserve\.com|spotxchange\.com|teads\.tv|aniview\.com|vidoomy\.com|connatix\.com|primis\.tech|exoclick\.com|ad\.[^.]+\.[a-z]+)$/i;

  function genericVideoAds() {
    const inAdFrame = AD_FRAME_HOST.test(host);
    const videos = document.getElementsByTagName("video"); // live list, cheap to check

    setInterval(() => {
      if (!inAdFrame && !videos.length) return;

      // 1) Click any visible skip button.
      const candidates = new Set(document.querySelectorAll(SKIP_SELECTORS));
      for (const el of document.querySelectorAll("button, [role='button'], a, div[class*='skip' i], span[class*='skip' i]")) {
        const t = (el.innerText || el.textContent || "").trim();
        if (t.length > 25 || !SKIP_TEXT.test(t)) continue;
        // A bare "Skip" only counts inside an ad frame or ad container.
        if (/^skip\s*[›»>▶⏭→]*$/i.test(t) && !inAdFrame && !el.closest(AD_CONTEXT)) continue;
        candidates.add(el);
      }
      for (const el of candidates) {
        const t = (el.innerText || "").trim();
        if (/\d/.test(t) && !/^skip/i.test(t)) continue; // still counting down ("Ad ends in 5")
        if (/skip\s+(ad\s+)?in\s+\d/i.test(t)) continue;
        if (isVisible(el)) realClick(el);
      }

      // 2) Fast-forward videos that are inside an ad frame/container.
      for (const v of videos) {
        if (inAdFrame || v.closest(AD_CONTEXT)) fastForward(v);
        else restore(v);
      }
    }, 400);
  }

  const host = location.hostname;
  if (/(^|\.)youtube\.com$/.test(host)) youtube();
  else genericVideoAds();

  if (window === window.top) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", startWallWatcher, { once: true });
    } else {
      startWallWatcher();
    }
  }
})();
