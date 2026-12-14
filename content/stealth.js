// Strict Blocker - stealth layer. Runs in the page's own JS world at
// document_start, before site scripts, so common anti-adblock checks see a
// "normal" browser. Everything lives inside one closure: no globals leak.
(() => {
  "use strict";
  const W = window;
  const nativeToString = Function.prototype.toString;
  const disguised = new WeakMap(); // patched fn -> native source string

  // Make patched functions report themselves as native code.
  function disguise(fake, original) {
    try {
      disguised.set(fake, nativeToString.call(original));
      Object.defineProperty(fake, "name", { value: original.name, configurable: true });
      Object.defineProperty(fake, "length", { value: original.length, configurable: true });
    } catch (_) {}
    return fake;
  }
  const toStringProxy = new Proxy(nativeToString, {
    apply(target, thisArg, args) {
      if (disguised.has(thisArg)) return disguised.get(thisArg);
      return Reflect.apply(target, thisArg, args);
    }
  });
  disguised.set(toStringProxy, nativeToString.call(nativeToString));
  try { Function.prototype.toString = toStringProxy; } catch (_) {}

  // ---------------------------------------------------------------------------
  // 1) Neutralize the common anti-adblock libraries (FuckAdBlock, BlockAdBlock,
  //    SniffAdBlock and clones). They always report "no adblock detected".
  // ---------------------------------------------------------------------------
  function FakeDetector() {}
  FakeDetector.prototype = {
    _creatBait() {}, _destroyBait() {}, _checkBait() {}, _stopLoop() {},
    check() { return false; },
    emitEvent() { return this; },
    clearEvent() {},
    setOption() { return this; },
    onDetected() { return this; },
    onNotDetected(fn) { if (typeof fn === "function") setTimeout(fn, 1); return this; },
    on(detected, fn) { if (!detected && typeof fn === "function") setTimeout(fn, 1); return this; }
  };
  const fakeInstance = new FakeDetector();

  function lockGlobal(name, value) {
    try {
      Object.defineProperty(W, name, {
        configurable: true,
        enumerable: false,
        get() { return value; },
        set() { /* ignore site attempts to install the real detector */ }
      });
    } catch (_) {}
  }
  for (const n of ["fuckAdBlock", "blockAdBlock", "sniffAdBlock", "FuckAdBlockInstance", "BlockAdBlockInstance"]) {
    lockGlobal(n, fakeInstance);
  }
  for (const n of ["FuckAdBlock", "BlockAdBlock", "SniffAdBlock"]) lockGlobal(n, FakeDetector);

  // Flags many sites read after loading a bait "ads.js".
  const flags = {
    canRunAds: true, canShowAds: true, isAdBlockActive: false, adblockDetected: false,
    adBlockDetected: false, adblock: false, isAdblocking: false, adsBlocked: false,
    google_ad_status: 1
  };
  for (const [k, v] of Object.entries(flags)) {
    if (!(k in W)) {
      try { Object.defineProperty(W, k, { value: v, writable: true, configurable: true, enumerable: false }); } catch (_) {}
    }
  }

  // ---------------------------------------------------------------------------
  // 2) Bait elements. Detectors create an element like <div class="adsbox">,
  //    then check whether it was hidden (offsetHeight == 0, display:none ...).
  //    For elements that look like bait, report them as visible and sized.
  // ---------------------------------------------------------------------------
  const BAIT = [
    ".adsbox", ".ad-box", ".adbox", ".ad-banner", ".adBanner", ".banner-ad", ".ad-placement",
    ".ad-placeholder", ".adbadge", ".BannerAd", ".adsbygoogle", ".pub_300x250", ".pub_300x250m",
    ".pub_728x90", ".text-ad", ".textAd", ".text_ad", ".text_ads", ".text-ads", ".text-ad-links",
    ".ad-text", ".adtext", ".sponsor-ad", ".afs_ads", ".ad_unit", ".ad-unit", ".adunit",
    ".ad-zone", ".adslot", ".ad-slot", ".ad.ads", ".ads.ad", "#ad-banner", "#adBanner",
    "#ad_banner", "#adbox", "#ads", "#ad", "#adsbox", "#adblock-test", "#adblock_test",
    "#bait", ".bait", "[id^='adblock']", "[class*='adblock-bait']", "[class*='ad-bait']",
    "#google_ads_frame", "#ad-container", ".ad-container", "#banner_ad", ".advertisement",
    ".advertising", "#advertisement", ".ads", ".ad"
  ].join(",");

  const ElProto = Element.prototype;
  const HTMLProto = HTMLElement.prototype;
  const matches = ElProto.matches;
  function isBait(el) {
    try { return el instanceof Element && matches.call(el, BAIT); } catch (_) { return false; }
  }

  function patchGetter(proto, prop, fakeValue) {
    const d = Object.getOwnPropertyDescriptor(proto, prop);
    if (!d || !d.get) return;
    const orig = d.get;
    const get = disguise({ get [prop]() {
      const v = orig.call(this);
      if ((v === 0 || v === null) && isBait(this)) return fakeValue(this);
      return v;
    } }.__lookupGetter__(prop), orig);
    Object.defineProperty(proto, prop, { ...d, get });
  }
  const sizeOf = (el, dim) => {
    const m = /(\d{2,4})x(\d{2,4})/.exec(el.className || "");
    if (m) return +(dim === "w" ? m[1] : m[2]);
    return dim === "w" ? 300 : 250;
  };
  patchGetter(HTMLProto, "offsetHeight", (el) => sizeOf(el, "h"));
  patchGetter(HTMLProto, "offsetWidth", (el) => sizeOf(el, "w"));
  patchGetter(ElProto, "clientHeight", (el) => sizeOf(el, "h"));
  patchGetter(ElProto, "clientWidth", (el) => sizeOf(el, "w"));
  patchGetter(HTMLProto, "offsetParent", () => document.body);

  // getBoundingClientRect / getClientRects
  const gbcr = ElProto.getBoundingClientRect;
  ElProto.getBoundingClientRect = disguise(function getBoundingClientRect() {
    const r = gbcr.call(this);
    if (r.width === 0 && r.height === 0 && isBait(this)) {
      const w = sizeOf(this, "w"), h = sizeOf(this, "h");
      return new DOMRect(r.x || 10, r.y || 10, w, h);
    }
    return r;
  }, gbcr);

  // getComputedStyle: hidden bait reports display:block / visibility:visible.
  const gcs = W.getComputedStyle;
  const HIDDEN_FIX = { display: "block", visibility: "visible", opacity: "1", height: "250px", width: "300px" };
  W.getComputedStyle = disguise(function getComputedStyle(el, pseudo) {
    const style = gcs.call(W, el, pseudo);
    if (style.display !== "none" && style.visibility !== "hidden") return style;
    if (!isBait(el)) return style;
    return new Proxy(style, {
      get(target, prop) {
        if (typeof prop === "string" && prop in HIDDEN_FIX) return HIDDEN_FIX[prop];
        if (prop === "getPropertyValue") {
          return disguise(function getPropertyValue(name) {
            return name in HIDDEN_FIX ? HIDDEN_FIX[name] : target.getPropertyValue(name);
          }, CSSStyleDeclaration.prototype.getPropertyValue);
        }
        const v = Reflect.get(target, prop, target);
        return typeof v === "function" ? v.bind(target) : v;
      }
    });
  }, gcs);

  // ---------------------------------------------------------------------------
  // 3) Popups: block window.open calls that were not triggered by the user.
  // ---------------------------------------------------------------------------
  const nativeOpen = W.open;
  W.open = disguise(function open(url, target, features) {
    const ua = navigator.userActivation;
    if (ua && !ua.isActive) {
      // Return a harmless fake window so the site doesn't detect a blocked popup.
      return { closed: false, close() { this.closed = true; }, focus() {}, blur() {},
               document: { write() {}, close() {} }, location: { href: String(url || "") },
               postMessage() {} };
    }
    return nativeOpen.apply(this, arguments);
  }, nativeOpen);
})();
