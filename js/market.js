/*
 * Market price check from comparable listings the shopper collects (no paid pricing API needed).
 * With three or more comps that differ in mileage, price is fitted against mileage (least squares) and read
 * off at this car's odometer; otherwise the median is used. The band is the typical spread of the comps.
 */
(function (root) {
  function median(a) {
    var s = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* comps: [{ price, odo }], odo: this car's odometer (same unit). Returns null with fewer than 2 prices. */
  function estimate(comps, odo) {
    var c = (comps || []).filter(function (x) { return +x.price > 0; }).map(function (x) { return { p: +x.price, o: +x.odo || null }; });
    if (c.length < 2) return null;
    var withOdo = c.filter(function (x) { return x.o; });
    var fair, slope = 0, method = 'median';
    if (odo && withOdo.length >= 3) {
      var n = withOdo.length, mo = 0, mp = 0;
      withOdo.forEach(function (x) { mo += x.o / n; mp += x.p / n; });
      var sxx = 0, sxy = 0;
      withOdo.forEach(function (x) { sxx += (x.o - mo) * (x.o - mo); sxy += (x.o - mo) * (x.p - mp); });
      // Mileage spread must be meaningful (> ~5,000) and the fit must say "more mileage, lower price".
      if (Math.sqrt(sxx / n) > 5000 && sxy < 0) {
        slope = sxy / sxx;
        fair = mp + slope * (odo - mo);
        // Don't extrapolate wildly beyond the comps.
        var ps = withOdo.map(function (x) { return x.p; });
        fair = Math.min(Math.max(fair, Math.min.apply(null, ps) * 0.85), Math.max.apply(null, ps) * 1.1);
        method = 'mileage';
      }
    }
    if (method === 'median') fair = median(c.map(function (x) { return x.p; }));
    var dev = median(c.map(function (x) { return Math.abs(x.p - (method === 'mileage' && x.o ? fair + slope * (x.o - odo) : fair)); }));
    var band = Math.max(dev, fair * 0.04);
    return { fair: Math.round(fair), lo: Math.round(fair - band), hi: Math.round(fair + band), n: c.length, method: method,
      per10k: slope ? Math.round(-slope * 10000) : null };
  }

  /* How the asking price sits against the market band. */
  function verdict(asking, m) {
    if (!asking || !m) return null;
    var d = asking - m.fair, pct = d / m.fair;
    if (asking > m.hi) return { key: 'high', diff: d, pct: pct, label: 'Priced above market' };
    if (asking < m.lo) return { key: 'low', diff: d, pct: pct, label: pct < -0.2 ? 'Suspiciously cheap: check for a reason' : 'Priced below market' };
    return { key: 'fair', diff: d, pct: pct, label: 'Priced about right for the market' };
  }

  function searchLinks(v) {
    var q = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ');
    if (!q.trim()) return [];
    var e = encodeURIComponent(q + ' for sale');
    return [
      { label: 'Google', url: 'https://www.google.com/search?q=' + e },
      { label: 'Facebook Marketplace', url: 'https://www.facebook.com/marketplace/search/?query=' + encodeURIComponent(q) },
      { label: 'CarGurus', url: 'https://www.google.com/search?q=' + encodeURIComponent(q + ' site:cargurus.com') },
      { label: 'AutoTrader', url: 'https://www.google.com/search?q=' + encodeURIComponent(q + ' site:autotrader.com OR site:autotrader.ca') }
    ];
  }

  var api = { estimate: estimate, verdict: verdict, searchLinks: searchLinks, median: median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).market = api;
})(this);
