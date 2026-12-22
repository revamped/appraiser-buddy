/*
 * Backup file: every saved car with its notes and photos, plus settings, in one JSON file the shopper keeps.
 * Passes are left out on purpose, so sending someone a backup doesn't hand over a purchase.
 *   build(cars, settings, photos, now) -> parts for a Blob (photos: { id: 'data:image/...' })
 *   parse(text)                        -> { cars, settings, photos, made }, checked and cleaned; throws a readable Error
 *   merge(local, incoming)             -> { list, added, updated, kept, dropped } (the newer copy of a car wins)
 */
(function (root) {
  var APP = 'appraiser-buddy', VERSION = 1;
  var ID = /^[a-z0-9_-]{3,60}$/i, IMG = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+\/]+=*$/i;
  var URL_KEY = /^(?:url|href|image|gmaps|osm|photo)$/i;
  var NUM_KEY = /^(?:created|updated|at|checked|gone|year|odo|asking|resale|leg|lat|lon|lng|certCost|fees|wholesale|plates|budget|taxDealer|taxPrivate|price|km|min|totalMin|fastKm|path)$/;

  function photoIds(car) {
    var out = [];
    for (var k in car.photos || {}) out = out.concat(car.photos[k]);
    return out;
  }
  function build(cars, settings, photos, now) {
    var head = JSON.stringify({ app: APP, version: VERSION, made: now || Date.now(), cars: cars, settings: settings });
    var parts = [head.slice(0, -1) + ',"photos":{'], first = true;
    for (var id in photos) { parts.push((first ? '' : ',') + JSON.stringify(id) + ':' + JSON.stringify(photos[id])); first = false; }
    parts.push('}}');
    return parts;
  }

  // The file comes from outside, so nothing in it is trusted: links must be web links, numbers must be numbers.
  function clean(v, key, depth) {
    if (v == null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string') {
      if (NUM_KEY.test(key)) return v.trim() !== '' && isFinite(+v) ? +v : null;
      if (URL_KEY.test(key) && !/^https?:\/\//i.test(v)) return '';
      return v.slice(0, 200000);
    }
    if (typeof v !== 'object' || depth > 12) return null;
    if (Array.isArray(v)) return v.map(function (x) { return clean(x, key, depth + 1); });
    var o = {};
    Object.keys(v).forEach(function (k) { if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = clean(v[k], k, depth + 1); });
    return o;
  }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function routeOk(r) {
    var num = function (o, keys) { return !!o && keys.every(function (k) { return typeof o[k] === 'number' && isFinite(o[k]); }); };
    return num(r, ['totalMin', 'km', 'fastKm']) && num(r.origin, ['lat', 'lon']) && Array.isArray(r.legs) && r.legs.length > 0 &&
      r.legs.every(function (l) { return num(l, ['min', 'km']); }) && (r.path == null || (Array.isArray(r.path) && r.path.every(function (p) { return num(p, [0, 1]); })));
  }
  function car(raw) {
    if (!raw || typeof raw !== 'object' || !ID.test(raw.id) || !raw.vehicle || typeof raw.vehicle !== 'object') return null;
    var c = clean(raw, '', 0), k;
    c.created = +c.created || 0; c.updated = +c.updated || 0; c.leg = +c.leg || 0;
    c.vehicle = obj(c.vehicle); c.state = obj(c.state); c.photos = obj(c.photos);
    for (k in c.state) {
      var s = c.state[k] = obj(c.state[k]);
      if (s.cost) s.cost = Array.isArray(s.cost) ? [+s.cost[0] || 0, +s.cost[1] || 0] : null;
      if (!s.cost) delete s.cost;
      if (s.status && !/^(?:ok|issue|na)$/.test(s.status)) delete s.status;
    }
    if (!routeOk(c.route)) c.route = null; // it can be planned again
    for (k in c.photos) c.photos[k] = (Array.isArray(c.photos[k]) ? c.photos[k] : []).filter(function (p) { return ID.test(p); });
    return c;
  }
  function parse(text) {
    var j;
    try { j = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch (e) { throw new Error('That isn\'t a complete backup file.'); }
    if (!j || j.app !== APP || !Array.isArray(j.cars)) throw new Error('That isn\'t an Appraiser Buddy backup.');
    if (j.version > VERSION) throw new Error('This backup comes from a newer version of the app. Reopen the app to update it, then try again.');
    var seen = {}, cars = j.cars.map(car).filter(function (c) { if (!c || seen[c.id]) return false; return (seen[c.id] = true); });
    if (!cars.length) throw new Error('There are no cars in that backup.');
    var photos = {}, raw = obj(j.photos);
    cars.forEach(function (c) { photoIds(c).forEach(function (id) { if (typeof raw[id] === 'string' && IMG.test(raw[id])) photos[id] = raw[id]; }); });
    var s = clean(obj(j.settings), '', 0), logo = s.biz && s.biz.logo;
    if (s.biz) s.biz = obj(s.biz);
    if (logo && !IMG.test(logo)) delete s.biz.logo;
    return { cars: cars, settings: s, photos: photos, made: +j.made || null };
  }

  function isBlank(c) {
    var v = c.vehicle || {}, p = c.prep || {}, any = function (o) { return Object.keys(o || {}).length > 0; };
    return !(v.make || v.model || v.vin || v.year || v.asking || v.odo) && !Object.keys(c.state || {}).length && !photoIds(c).length && !c.ad && !p.listing && !p.sent && !p.photo && !any(p.answers) && !any(p.checks);
  }
  function merge(local, incoming) {
    var out = { list: [], added: 0, updated: 0, kept: 0, dropped: [] }, by = {}, have = {};
    incoming.forEach(function (c) { by[c.id] = c; });
    local.forEach(function (c) {
      var n = by[c.id];
      have[c.id] = true;
      if (n && n.updated > c.updated) {
        out.list.push(n); out.updated++;
        var still = photoIds(n);
        photoIds(c).forEach(function (p) { if (still.indexOf(p) < 0) out.dropped.push(p); });
      } else {
        if (n) out.kept++;
        if (n || !isBlank(c)) out.list.push(c);
      }
    });
    incoming.forEach(function (c) { if (!have[c.id]) { out.list.push(c); out.added++; } });
    return out;
  }

  var api = { build: build, parse: parse, merge: merge, photoIds: photoIds, isBlank: isBlank };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).backup = api;
})(this);
