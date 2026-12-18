/*
 * Hero Route planner: the 15-Minute Diagnostic Loop.
 *
 *   1. Origin: the seller's address (OpenStreetMap Nominatim), live GPS, or "lat, lon" typed in.
 *   2. Anchors (Overpass API): public surface parking lots within LOT_R of the origin, and motorway / trunk /
 *      fast primary roads within HWY_R.
 *   3. Candidate loops Start -> Lot -> Highway point -> Start are routed with OSRM (keyless demo server) and
 *      scored: the drive should take 10-20 minutes and include a real stretch at highway speed, measured from
 *      OSRM's per-segment speed annotations. Up to MAX_TRIES highway candidates are tried ("re-rolls").
 *   4. Hand-off: a Google Maps directions URL with the lot plus the start and end of the measured highway
 *      stretch as waypoints. Using points from the routed path (not the raw highway point) keeps Google on the
 *      same carriageway, avoiding the wrong-side-of-a-divided-highway detour.
 *
 * Every network function takes a fetch function so tests can replace the network.
 */
(function (root) {
  var LOT_R = 2500, HWY_R = 5500, HWY_R_WIDE = 9000;
  var MAX_TRIES = 4;
  var WINDOW = [10, 20];           // acceptable drive minutes
  var TARGET = 14;                 // ideal drive minutes (plus a few minutes of parking-lot tests)
  var TIME_FACTOR = 1.2;           // OSRM's free-flow times are optimistic: lights, merges, test manoeuvres
  var FAST_MS = 70 / 3.6;          // a segment at >= 70 km/h counts as "highway speed"
  var GOOD_FAST_KM = 2;            // a loop with at least this much highway-speed driving is accepted at once
  var LOT_STOP_MIN = 3;            // time spent on the parking-lot tests
  var OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  var NOMINATIM = 'https://nominatim.openstreetmap.org';
  var OSRM = 'https://router.project-osrm.org/route/v1/driving/';
  var CACHE_DAYS = 7;

  // ---------- geometry helpers ----------
  function rad(d) { return d * Math.PI / 180; }
  function dist(a, b) { // metres
    var R = 6371000, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function geohash(lat, lon, prec) {
    var B32 = '0123456789bcdefghjkmnpqrstuvwxyz', out = '', bits = 0, ch = 0, even = true;
    var la = [-90, 90], lo = [-180, 180];
    while (out.length < prec) {
      var r = even ? lo : la, v = even ? lon : lat, mid = (r[0] + r[1]) / 2;
      if (v >= mid) { ch = (ch << 1) | 1; r[0] = mid; } else { ch = ch << 1; r[1] = mid; }
      even = !even;
      if (++bits === 5) { out += B32[ch]; bits = 0; ch = 0; }
    }
    return out;
  }
  function parseLatLon(s) {
    var m = String(s || '').trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!m) return null;
    var lat = +m[1], lon = +m[2];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat: lat, lon: lon };
  }
  function fmt(p) { return p.lat.toFixed(6) + ',' + p.lon.toFixed(6); }

  // ---------- 1. origin ----------
  function geocode(q, fetchFn) {
    var ll = parseLatLon(q);
    if (ll) return Promise.resolve({ lat: ll.lat, lon: ll.lon, label: fmt(ll) });
    var url = NOMINATIM + '/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q);
    return fetchFn(url, { headers: { Accept: 'application/json' } }).then(function (res) {
      if (!res.ok) throw new Error('Address search answered ' + res.status + '. Try again, or use GPS.');
      return res.json();
    }).then(function (j) {
      if (!j || !j.length) throw new Error('No match for that address. Add the city, or use GPS.');
      return { lat: +j[0].lat, lon: +j[0].lon, label: j[0].display_name };
    });
  }

  // ---------- 2. anchors ----------
  function overpassQuery(o, lotR, hwyR) {
    var c = o.lat.toFixed(6) + ',' + o.lon.toFixed(6);
    return '[out:json][timeout:25];' +
      'nwr["amenity"="parking"](around:' + lotR + ',' + c + ');out center 120;' +
      'way["highway"~"^(motorway|trunk)$"](around:' + hwyR + ',' + c + ');out geom 150;' +
      'way["highway"="primary"](around:' + hwyR + ',' + c + ');out center 250;';
  }

  // OSM maxspeed to km/h. Returns null when absent or not a number ("signals", "CA:urban" ...).
  function parseMaxspeed(s) {
    if (!s) return null;
    var m = String(s).match(/^(\d+(?:\.\d+)?)\s*(mph)?/i);
    if (!m) return null;
    return Math.round(m[2] ? +m[1] * 1.609 : +m[1]);
  }

  var BAD_PARKING = /underground|multi-storey|rooftop|street_side|lane|on_street|carports|garage_boxes/;
  var BAD_ACCESS = /^(private|no|permit|delivery)$/;
  var CLASS_RANK = { motorway: 0, trunk: 1, primary: 2 };

  function pointOf(el) {
    if (el.lat != null) return { lat: el.lat, lon: el.lon };
    if (el.center) return { lat: el.center.lat, lon: el.center.lon };
    if (el.geometry && el.geometry.length) {
      var g = el.geometry[Math.floor(el.geometry.length / 2)];
      return { lat: g.lat, lon: g.lon };
    }
    return null;
  }

  function parseAnchors(json, origin) {
    var lots = [], highways = [];
    ((json && json.elements) || []).forEach(function (el) {
      var t = el.tags || {};
      var p = pointOf(el);
      if (!p) return;
      var d = dist(origin, p);
      if (t.amenity === 'parking') {
        if (BAD_PARKING.test(t.parking || '') || BAD_ACCESS.test(t.access || '')) return;
        lots.push({ lat: p.lat, lon: p.lon, d: d, name: t.name || null, fee: t.fee === 'yes', capacity: parseInt(t.capacity, 10) || null, kind: 'lot' });
      } else if (CLASS_RANK[t.highway] != null) {
        if (t.access === 'no' || t.construction) return;
        var ms = parseMaxspeed(t.maxspeed);
        // Missing maxspeed: motorway/trunk still count as high speed; a primary road needs a tagged limit of 70+.
        if (t.highway === 'primary' && !(ms >= 70)) return;
        if (ms && ms < 60) return;
        highways.push({ lat: p.lat, lon: p.lon, d: d, cls: t.highway, maxspeed: ms, name: t.name || null, ref: t.ref || null, kind: 'hwy' });
      }
    });
    lots.sort(function (a, b) { return lotScore(a) - lotScore(b); });
    return { lots: lots, highways: highways };
  }

  // Lower is better: 600-1800 m away (enough of a crawl leg first), free, bigger.
  function lotScore(l) {
    var s = l.d < 300 ? 3000 : Math.abs(l.d - 1200);
    if (l.fee) s += 800;
    if (l.capacity && l.capacity >= 50) s -= 200;
    return s;
  }

  // Up to n highway candidates on distinct roads, best class first, ideally 1.5-4.5 km away.
  function pickHighways(hw, n) {
    var scored = hw.map(function (h) {
      var band = h.d < 1500 ? (1500 - h.d) * 0.8 : h.d > 4500 ? (h.d - 4500) * 0.6 : 0;
      return { h: h, s: CLASS_RANK[h.cls] * 1500 + band + h.d * 0.1 };
    }).sort(function (a, b) { return a.s - b.s; });
    var seen = {}, out = [];
    scored.forEach(function (x) {
      if (out.length >= n) return;
      var key = (x.h.ref || x.h.name || '') + '|' + x.h.cls;
      // The same named road is allowed twice only if the points are far apart (different stretches).
      if (seen[key] && seen[key].some(function (p) { return dist(p, x.h) < 2500; })) return;
      (seen[key] = seen[key] || []).push(x.h);
      out.push(x.h);
    });
    return out;
  }

  // The lot that adds the least detour on the way from the start to this highway point.
  function bestLotFor(lots, origin, hwy) {
    var best = null, bs = Infinity;
    lots.slice(0, 40).forEach(function (l) {
      if (l.d < 300) return;
      var s = dist(origin, l) + dist(l, hwy) - dist(origin, hwy) + (l.fee ? 600 : 0);
      if (s < bs) { bs = s; best = l; }
    });
    return best;
  }

  function cacheGet(storage, key) {
    if (!storage) return null;
    try {
      var v = JSON.parse(storage.getItem(key));
      if (v && Date.now() - v.t < CACHE_DAYS * 864e5) return v.data;
    } catch (e) { /* ignore */ }
    return null;
  }
  function cacheSet(storage, key, data) {
    if (!storage) return;
    try { storage.setItem(key, JSON.stringify({ t: Date.now(), data: data })); } catch (e) { /* full: skip */ }
  }

  function fetchAnchors(origin, fetchFn, storage, hwyR) {
    hwyR = hwyR || HWY_R;
    // Cached per ~1.2 km geohash tile, so re-planning from the same address costs no Overpass call.
    var key = 'ab.anchors.' + geohash(origin.lat, origin.lon, 6) + '.' + hwyR;
    var hit = cacheGet(storage, key);
    if (hit) return Promise.resolve(parseAnchors(hit, origin));
    var body = 'data=' + encodeURIComponent(overpassQuery(origin, LOT_R, hwyR));
    var i = 0;
    function attempt() {
      var url = OVERPASS[i];
      return fetchFn(url, { method: 'POST', body: body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
        .then(function (res) {
          if (!res.ok) throw new Error('Map data server answered ' + res.status);
          return res.json();
        })
        .catch(function (e) {
          if (++i < OVERPASS.length) return attempt();
          throw new Error('Couldn\'t load nearby roads and parking (' + e.message + '). Wait a moment and try again.');
        });
    }
    return attempt().then(function (json) {
      // Keep only what parseAnchors reads, so the cache stays small.
      var slim = { elements: (json.elements || []).map(function (el) {
        var p = pointOf(el);
        return p && { lat: p.lat, lon: p.lon, tags: el.tags };
      }).filter(Boolean) };
      cacheSet(storage, key, slim);
      return parseAnchors(slim, origin);
    });
  }

  // ---------- 3. routing + evaluation ----------
  function osrmUrl(points) {
    return OSRM + points.map(function (p) { return p.lon.toFixed(6) + ',' + p.lat.toFixed(6); }).join(';') +
      '?overview=full&geometries=geojson&annotations=distance,duration,speed&steps=false';
  }

  /*
   * Measure an OSRM route: adjusted drive minutes, per-leg numbers, and the longest run at highway speed
   * (runs separated by under 400 m of slower road are joined, e.g. through an interchange). Only legs from
   * minLeg on can hold that stretch, so it comes after the parking lot, in the order the waypoints are given.
   */
  function evaluate(route, minLeg) {
    minLeg = minLeg || 0;
    var coords = (route.geometry && route.geometry.coordinates) || [];
    var segs = [];
    route.legs.forEach(function (leg, li) {
      var a = leg.annotation || {};
      (a.distance || []).forEach(function (d, k) { segs.push({ d: d, s: (a.speed || [])[k] || 0, leg: li }); });
    });
    var aligned = coords.length === segs.length + 1;
    var fastKm = 0, runs = [], cur = null, gap = 0;
    segs.forEach(function (sg, i) {
      if (sg.s >= FAST_MS) fastKm += sg.d / 1000;
      if (sg.s >= FAST_MS && sg.leg >= minLeg) {
        if (cur && gap < 400) { cur.end = i; cur.m += sg.d; }
        else { cur = { start: i, end: i, m: sg.d }; runs.push(cur); }
        gap = 0;
      } else if (cur) {
        gap += sg.d;
      }
    });
    var best = runs.sort(function (a, b) { return b.m - a.m; })[0] || null;
    var stretch = null;
    if (best && aligned) {
      var c0 = coords[best.start], c1 = coords[best.end + 1];
      stretch = { from: { lat: c0[1], lon: c0[0] }, to: { lat: c1[1], lon: c1[0] }, km: best.m / 1000 };
    } else if (best) {
      stretch = { km: best.m / 1000 };
    }
    return {
      driveMin: route.duration / 60 * TIME_FACTOR,
      km: route.distance / 1000,
      fastKm: fastKm,
      stretch: stretch,
      legs: route.legs.map(function (l) { return { min: l.duration / 60 * TIME_FACTOR, km: l.distance / 1000 }; }),
      path: coords.map(function (c) { return [c[1], c[0]]; })
    };
  }

  // Lower is better.
  function score(ev) {
    var s = Math.abs(ev.driveMin - TARGET);
    if (ev.driveMin < WINDOW[0] || ev.driveMin > WINDOW[1]) s += 10;
    if (ev.fastKm < 1) s += 12; else if (ev.fastKm < GOOD_FAST_KM) s += 4;
    s -= Math.min(ev.fastKm, 4) * 0.8;
    return s;
  }
  function acceptable(ev) {
    return ev.driveMin >= WINDOW[0] && ev.driveMin <= WINDOW[1] && ev.fastKm >= GOOD_FAST_KM;
  }

  function routeLoop(origin, lot, hwy, fetchFn) {
    var pts = lot ? [origin, lot, hwy, origin] : [origin, hwy, origin];
    return fetchFn(osrmUrl(pts)).then(function (res) {
      if (!res.ok) throw new Error('Routing server answered ' + res.status);
      return res.json();
    }).then(function (j) {
      if (!j || j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error((j && j.message) || 'No route found');
      return evaluate(j.routes[0], lot ? 1 : 0);
    });
  }

  /*
   * Plan a loop. opts: { fetch, storage, onProgress(msg) }.
   * Resolves to { origin, lot, hwy, eval, tries: [...], warnings: [], gmaps, osm }.
   */
  function plan(origin, opts) {
    opts = opts || {};
    var fetchFn = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    var progress = opts.onProgress || function () {};
    var warnings = [];
    progress('Finding parking lots and fast roads nearby…');
    return fetchAnchors(origin, fetchFn, opts.storage).then(function (a) {
      if (a.highways.length) return a;
      progress('No fast road within ' + (HWY_R / 1000) + ' km; looking further out…');
      return fetchAnchors(origin, fetchFn, opts.storage, HWY_R_WIDE).then(function (b) {
        if (b.highways.length) warnings.push('The nearest fast road is over ' + (HWY_R / 1000) + ' km away, so the loop may run long.');
        b.lots = a.lots.length ? a.lots : b.lots;
        return b;
      });
    }).then(function (a) {
      if (!a.highways.length) throw new Error('No highway or fast road (70+ km/h) found within ' + (HWY_R_WIDE / 1000) + ' km. Start from somewhere closer to a highway.');
      if (!a.lots.length) warnings.push('No public surface parking lot found nearby: do the leg-2 tests in any quiet, empty lot you pass.');
      var cands = pickHighways(a.highways, MAX_TRIES);
      var tries = [];
      var i = 0;
      function next() {
        if (i >= cands.length) return Promise.resolve();
        var h = cands[i++];
        var lot = a.lots.length ? bestLotFor(a.lots, origin, h) : null;
        progress('Routing loop ' + i + ' of ' + cands.length + (h.ref || h.name ? ' via ' + (h.ref || h.name) : '') + '…');
        return routeLoop(origin, lot, h, fetchFn).then(function (ev) {
          tries.push({ lot: lot, hwy: h, eval: ev, score: score(ev) });
          if (acceptable(ev)) return; // good enough: stop re-rolling
          return next();
        }, function (e) {
          tries.push({ lot: lot, hwy: h, error: e.message });
          return next();
        });
      }
      return next().then(function () {
        var ok = tries.filter(function (t) { return t.eval; }).sort(function (x, y) { return x.score - y.score; });
        if (!ok.length) throw new Error('Couldn\'t route a loop: ' + (tries[0] && tries[0].error || 'routing failed') + '.');
        var b = ok[0];
        if (b.eval.driveMin > WINDOW[1]) warnings.push('This is the shortest loop found, about ' + Math.round(b.eval.driveMin) + ' min of driving.');
        if (b.eval.driveMin < WINDOW[0]) warnings.push('Short loop (about ' + Math.round(b.eval.driveMin) + ' min): consider driving one extra highway exit.');
        if (b.eval.fastKm < 1) warnings.push('Little highway-speed driving on this loop. Try to reach ' + (b.hwy.maxspeed || 80) + ' km/h somewhere safe.');
        return {
          origin: origin, lot: b.lot, hwy: b.hwy, eval: b.eval, warnings: warnings,
          tries: tries.map(function (t) { return { road: t.hwy.ref || t.hwy.name || t.hwy.cls, min: t.eval ? Math.round(t.eval.driveMin) : null, fastKm: t.eval ? +t.eval.fastKm.toFixed(1) : null, error: t.error || null }; }),
          totalMin: Math.round(b.eval.driveMin + (b.lot ? LOT_STOP_MIN : 0)),
          gmaps: gmapsUrl(origin, waypointsFor(b)),
          osm: osmUrl(origin, waypointsFor(b))
        };
      });
    });
  }

  // Lot, then where the routed path joins and leaves highway speed (or the raw highway point as a fallback).
  function waypointsFor(b) {
    var w = [];
    if (b.lot) w.push(b.lot);
    var st = b.eval.stretch;
    if (st && st.from && st.to && dist(st.from, st.to) > 300) { w.push(st.from); w.push(st.to); }
    else w.push(b.hwy);
    return w;
  }

  // ---------- 4. hand-off ----------
  function gmapsUrl(origin, wps) {
    return 'https://www.google.com/maps/dir/?api=1&origin=' + fmt(origin) + '&destination=' + fmt(origin) +
      '&travelmode=driving' + (wps.length ? '&waypoints=' + wps.map(fmt).join('%7C') : '');
  }
  function osmUrl(origin, wps) {
    var pts = [origin].concat(wps, [origin]).map(function (p) { return p.lat.toFixed(5) + ',' + p.lon.toFixed(5); });
    return 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=' + pts.join('%3B');
  }

  var api = {
    LOT_R: LOT_R, HWY_R: HWY_R, WINDOW: WINDOW, LOT_STOP_MIN: LOT_STOP_MIN,
    dist: dist, geohash: geohash, parseLatLon: parseLatLon, parseMaxspeed: parseMaxspeed,
    geocode: geocode, overpassQuery: overpassQuery, parseAnchors: parseAnchors, pickHighways: pickHighways, bestLotFor: bestLotFor,
    fetchAnchors: fetchAnchors, osrmUrl: osrmUrl, evaluate: evaluate, score: score, acceptable: acceptable,
    plan: plan, gmapsUrl: gmapsUrl, osmUrl: osmUrl, waypointsFor: waypointsFor
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).route = api;
})(this);
