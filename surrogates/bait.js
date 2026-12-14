// Stand-in for anti-adblock "bait" scripts: report that ads can run.
(function () {
  var w = window;
  try { w.canRunAds = true; w.canShowAds = true; w.isAdBlockActive = false;
        w.adblockDetected = false; w.adBlockDetected = false; w.google_ad_status = 1; } catch (e) {}
  try {
    var d = document.createElement("div");
    d.id = "tester"; d.className = "adsbox"; d.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px";
    (document.body || document.documentElement).appendChild(d);
  } catch (e) {}
})();
