// Stand-in for Google Analytics (analytics.js): sites can call ga() without errors.
(function () {
  var w = window;
  var name = w.GoogleAnalyticsObject || "ga";
  var queue = w[name] && w[name].q;
  var noop = function () {};
  var tracker = { get: noop, set: noop, send: noop };
  var ga = function () {
    var args = arguments;
    var last = args[args.length - 1];
    if (last && typeof last === "object" && typeof last.hitCallback === "function") {
      try { last.hitCallback(); } catch (e) {}
    }
    if (typeof args[0] === "function") { try { args[0](tracker); } catch (e) {} }
  };
  ga.create = function () { return tracker; };
  ga.getByName = function () { return tracker; };
  ga.getAll = function () { return [tracker]; };
  ga.remove = noop;
  ga.loaded = true;
  w[name] = ga;
  if (Array.isArray(queue)) for (var i = 0; i < queue.length; i++) { try { ga.apply(null, queue[i]); } catch (e) {} }
})();
