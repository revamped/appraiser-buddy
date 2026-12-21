/*
 * Ad price tracking. Each imported ad keeps its price history on the car:
 *   car.ad = { url, source, ..., prices: [{ at, price }], checked, gone, alert: { from, to, at, seen } }
 * The app re-reads saved ads through the listing reader now and then (see due()), records the price, and
 * raises an alert when it changes or when the ad disappears (often: sold).
 */
(function (root) {
  var EVERY = 6 * 3600 * 1000;   // re-check an ad at most this often
  var STOP_AFTER = 45 * 86400000; // stop checking ads for cars not touched in this long

  // Same ad, whatever tracking junk the share link carries.
  function key(url) {
    try { var u = new URL(url); return (u.hostname.replace(/^www\./, '') + u.pathname).toLowerCase().replace(/\/+$/, ''); }
    catch (e) { return null; }
  }
  function sameAd(a, b) { var x = key(a), y = key(b); return !!x && x === y; }

  // Add a price reading. Returns the change ({ from, to, diff, since }) when it differs from the last one.
  function record(ad, price, at) {
    at = at || Date.now();
    price = Math.round(+price || 0);
    ad.checked = at;
    if (!price) return null;
    var ps = ad.prices = ad.prices || [], last = ps[ps.length - 1];
    ad.gone = null;
    if (last && last.price === price) return null;
    ps.push({ at: at, price: price });
    if (ps.length > 30) ps.splice(0, ps.length - 30);
    if (!last) return null;
    var ch = { from: last.price, to: price, diff: price - last.price, since: last.at, at: at };
    ad.alert = { from: ch.from, to: ch.to, since: ch.since, at: at, seen: false };
    return ch;
  }
  function markGone(ad, at) {
    at = at || Date.now();
    ad.checked = at;
    if (ad.gone) return false;
    ad.gone = at;
    ad.alert = { gone: true, at: at, seen: false };
    return true;
  }

  // Should this car's ad be re-read now?
  function due(car, now) {
    now = now || Date.now();
    var ad = car && car.ad;
    if (!ad || !ad.url || !(ad.prices && ad.prices.length)) return false;
    if (ad.gone && now - ad.gone > 3 * 86400000) return false;
    if (car.status === 'bought' || car.status === 'passed') return false;
    if (now - (car.updated || 0) > STOP_AFTER && now - (ad.prices[ad.prices.length - 1].at || 0) > STOP_AFTER) return false;
    return !ad.checked || now - ad.checked >= EVERY;
  }

  // The first and the latest price, and how it moved overall.
  function trend(ad) {
    var ps = (ad && ad.prices) || [];
    if (ps.length < 2) return null;
    var first = ps[0], last = ps[ps.length - 1], drops = 0;
    for (var i = 1; i < ps.length; i++) if (ps[i].price < ps[i - 1].price) drops++;
    return { first: first.price, firstAt: first.at, now: last.price, diff: last.price - first.price, changes: ps.length - 1, drops: drops,
      low: Math.min.apply(null, ps.map(function (p) { return p.price; })),
      lowAt: ps.filter(function (p) { return p.price === Math.min.apply(null, ps.map(function (q) { return q.price; })); })[0].at };
  }

  var api = { EVERY: EVERY, key: key, sameAd: sameAd, record: record, markGone: markGone, due: due, trend: trend };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).tracker = api;
})(this);
