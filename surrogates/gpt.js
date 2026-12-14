// Stand-in for Google Publisher Tag (googletag): API exists, no ads are served.
(function () {
  var w = window;
  var noop = function () {};
  var self = function () { return this; };
  var gt = w.googletag || {};
  var cmd = gt.cmd || [];
  function Slot(path, sizes, div) {
    this._p = path; this._d = div;
  }
  Slot.prototype = {
    addService: self, clearCategoryExclusions: self, clearTargeting: self,
    defineSizeMapping: self, setCategoryExclusion: self, setClickUrl: self,
    setCollapseEmptyDiv: self, setTargeting: self, setForceSafeFrame: self,
    setSafeFrameConfig: self, updateTargetingFromMap: self, setConfig: self,
    get: function () { return null; }, getAdUnitPath: function () { return this._p; },
    getAttributeKeys: function () { return []; }, getTargeting: function () { return []; },
    getTargetingKeys: function () { return []; }, getSlotElementId: function () { return this._d; },
    getResponseInformation: function () { return null; }, getSizes: function () { return []; }
  };
  var listeners = [];
  var pubads = {
    addEventListener: function (n, f) { listeners.push([n, f]); return this; },
    removeEventListener: function () { return true; },
    clear: noop, clearCategoryExclusions: self, clearTagForChildDirectedTreatment: self,
    clearTargeting: self, collapseEmptyDivs: self, defineOutOfPagePassback: function () { return new Slot(); },
    definePassback: function () { return new Slot(); }, disableInitialLoad: noop, display: noop,
    enableAsyncRendering: noop, enableLazyLoad: noop, enableSingleRequest: noop,
    enableSyncRendering: noop, enableVideoAds: noop, get: function () { return null; },
    getAttributeKeys: function () { return []; }, getTargeting: function () { return []; },
    getTargetingKeys: function () { return []; }, getSlots: function () { return []; },
    isInitialLoadDisabled: function () { return true; }, refresh: noop, set: self,
    setCategoryExclusion: self, setCentering: noop, setCookieOptions: self, setForceSafeFrame: self,
    setLocation: self, setPrivacySettings: self, setPublisherProvidedId: self,
    setRequestNonPersonalizedAds: self, setSafeFrameConfig: self, setTagForChildDirectedTreatment: self,
    setTargeting: self, setVideoContent: self, updateCorrelator: noop
  };
  gt.apiReady = true;
  gt.pubadsReady = true;
  gt.pubads = function () { return pubads; };
  gt.companionAds = function () { return { addEventListener: self, enableSyncLoading: noop, setRefreshUnfilledSlots: noop }; };
  gt.content = function () { return { addEventListener: self, setContent: noop }; };
  gt.defineSlot = function (p, s, d) { return new Slot(p, s, d); };
  gt.defineOutOfPageSlot = function (p, d) { return new Slot(p, [], d); };
  gt.destroySlots = function () { return true; };
  gt.disablePublisherConsole = noop; gt.display = noop; gt.enableServices = noop;
  gt.getVersion = function () { return ""; }; gt.openConsole = noop;
  gt.setAdIframeTitle = noop; gt.setConfig = noop;
  gt.sizeMapping = function () { return { addSize: self, build: function () { return []; } }; };
  gt.cmd = { push: function (f) { try { f(); } catch (e) {} return 1; } };
  w.googletag = gt;
  for (var i = 0; i < cmd.length; i++) { try { cmd[i](); } catch (e) {} }
})();
