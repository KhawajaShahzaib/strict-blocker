// Stand-in for Google AdSense: the queue exists and "works", but no ads load.
(function () {
  var w = window;
  var q = w.adsbygoogle;
  var stub = {
    loaded: true,
    push: function () {}
  };
  if (q && typeof q.length === "number") { q.loaded = true; q.push = stub.push; }
  else { try { w.adsbygoogle = stub; } catch (e) {} }
  try {
    var ins = document.querySelectorAll("ins.adsbygoogle");
    for (var i = 0; i < ins.length; i++) {
      ins[i].setAttribute("data-adsbygoogle-status", "done");
      ins[i].setAttribute("data-ad-status", "filled");
    }
  } catch (e) {}
})();
