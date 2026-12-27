/* Unit tests for the offline logic. Run: node tools/test.js */
var assert = require('assert');
var path = require('path');
var js = function (p) { return require(path.join(__dirname, '..', 'js', p)); };
var vin = js('vin.js'), route = js('route.js'), score = js('score.js');
var market = js('market.js');
var obd = js('obd.js'), dtc = js('data/dtc.js');
var gotchas = js('data/gotchas.js'), cl = js('data/checklists.js');
var maint = js('data/maintenance.js'), tracker = js('tracker.js');
var shield = js('shield.js'), listing = js('listing.js');
var fx = function (f) { return require('fs').readFileSync(path.join(__dirname, 'fixtures', f), 'utf8'); };

var n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

// ---- VIN ----
t('check digit on known-good VINs', function () {
  ['1HGCM82633A004352', '1M8GDM9AXKP042788'].forEach(function (v) {
    assert.strictEqual(vin.checkDigit(v), v[8], v);
  });
});
t('decodeLocal: year cycle and make', function () {
  var r = vin.decodeLocal('1HGCM82633A004352');
  assert.ok(r.valid && r.checkOk);
  assert.strictEqual(r.year, 2003);
  assert.strictEqual(r.make, 'HONDA');
  var n2 = vin.decodeLocal('1N4AL3AP5DC123456'); // position 7 letter -> 2010+ cycle, D -> 2013
  assert.strictEqual(n2.year, 2013);
  assert.strictEqual(n2.make, 'NISSAN');
});
t('decodeLocal: rejects bad input', function () {
  assert.ok(!vin.decodeLocal('1HGCM826').valid);
  assert.ok(!vin.decodeLocal('1HGCM82633A0O4352').valid);
  var bad = vin.decodeLocal('1HGCM82634A004352');
  assert.ok(bad.valid && !bad.checkOk && bad.errors.length);
});
t('vPIC mapping', function () {
  var v = vin.fromVpic({ ModelYear: '2015', Make: 'NISSAN', Model: 'Rogue', DisplacementL: '2.488', TransmissionStyle: 'Continuously Variable Transmission (CVT)', DriveType: 'AWD/All-Wheel Drive', FuelTypePrimary: 'Gasoline', ErrorCode: '0' });
  assert.deepStrictEqual([v.year, v.make, v.model, v.disp, v.trans, v.drive, v.fuel], [2015, 'NISSAN', 'Rogue', 2.5, 'cvt', 'awd', 'gas']);
  assert.strictEqual(vin.fromVpic({ ElectrificationLevel: 'BEV (Battery Electric Vehicle)' }).fuel, 'ev');
  assert.strictEqual(vin.mapTrans('Dual-Clutch Transmission (DCT)'), 'dct');
  assert.strictEqual(vin.mapTrans('Manual/Standard'), 'manual');
});

// ---- Gotchas ----
function ids(v) { return gotchas.match(v).map(function (m) { return m.rule.id + (m.possible ? '?' : ''); }); }
t('gotchas: Nissan CVT', function () {
  assert.deepStrictEqual(ids({ make: 'NISSAN', model: 'Rogue', year: 2015, trans: 'cvt' }), ['nissan-cvt']);
  assert.deepStrictEqual(ids({ make: 'NISSAN', model: 'Rogue', year: 2015, trans: 'manual' }), []);
  assert.deepStrictEqual(ids({ make: 'NISSAN', model: 'Rogue', year: 2015 }), ['nissan-cvt?']);
});
t('gotchas: engine size gates', function () {
  assert.deepStrictEqual(ids({ make: 'HYUNDAI', model: 'Sonata', year: 2013, disp: 2.4, fuel: 'gas' }), ['hk-theta2']);
  assert.deepStrictEqual(ids({ make: 'HYUNDAI', model: 'Sonata', year: 2013, disp: 3.3, fuel: 'gas' }), []);
  assert.deepStrictEqual(ids({ make: 'FORD', model: 'Focus', year: 2014, trans: 'dct' }), ['ford-powershift']);
  assert.deepStrictEqual(ids({ make: 'CHEVROLET', model: 'Cruze', year: 2013, disp: 1.4 }), ['gm-14t']);
});
t('gotchas: Mazda model names', function () {
  assert.ok(ids({ make: 'MAZDA', model: 'Mazda3', year: 2008 }).indexOf('mazda-rust') >= 0);
  assert.ok(ids({ make: 'MAZDA', model: '3 i Touring', year: 2008 }).indexOf('mazda-rust') >= 0);
  assert.ok(ids({ make: 'MAZDA', model: 'CX-5', year: 2014 }).indexOf('mazda-rust') < 0);
});
t('gotchas: EVs skip engine traps', function () {
  assert.deepStrictEqual(ids({ make: 'HYUNDAI', model: 'Kona', year: 2020, fuel: 'ev' }), ['any-ev-battery']);
});

// ---- Checklist tags ----
t('powertrain tags filter items', function () {
  var cvt = cl.tagsFor({ trans: 'cvt', fuel: 'gas', drive: 'awd' });
  var ev = cl.tagsFor({ fuel: 'ev' });
  var crawl = cl.LEGS[0].items;
  var names = function (tags) { return crawl.filter(function (i) { return cl.applies(i, tags); }).map(function (i) { return i.id; }); };
  assert.ok(names(cvt).indexOf('cvt-judder') >= 0 && names(cvt).indexOf('clutch') < 0 && names(cvt).indexOf('start') >= 0);
  assert.ok(names(ev).indexOf('ev-start') >= 0 && names(ev).indexOf('start') < 0 && names(ev).indexOf('cvt-judder') < 0);
  assert.ok(cl.applies({ only: ['awd'] }, cvt));
});

// ---- Route ----
t('geometry helpers', function () {
  assert.ok(Math.abs(route.dist({ lat: 43.65, lon: -79.38 }, { lat: 43.66, lon: -79.38 }) - 1112) < 5);
  assert.strictEqual(route.geohash(57.64911, 10.40744, 11), 'u4pruydqqvj');
  assert.deepStrictEqual(route.parseLatLon('43.65, -79.38'), { lat: 43.65, lon: -79.38 });
  assert.strictEqual(route.parseLatLon('12 Main St'), null);
  assert.strictEqual(route.parseMaxspeed('100'), 100);
  assert.strictEqual(route.parseMaxspeed('55 mph'), 88);
  assert.strictEqual(route.parseMaxspeed('CA:urban'), null);
});
var O = { lat: 43.7, lon: -79.4 };
t('parseAnchors filters parking and roads', function () {
  var a = route.parseAnchors({ elements: [
    { type: 'way', center: { lat: 43.71, lon: -79.4 }, tags: { amenity: 'parking', parking: 'surface' } },
    { type: 'way', center: { lat: 43.705, lon: -79.4 }, tags: { amenity: 'parking', parking: 'underground' } },
    { type: 'way', center: { lat: 43.706, lon: -79.4 }, tags: { amenity: 'parking', access: 'private' } },
    { type: 'way', geometry: [{ lat: 43.73, lon: -79.41 }, { lat: 43.73, lon: -79.40 }, { lat: 43.73, lon: -79.39 }], tags: { highway: 'motorway', ref: '401' } },
    { type: 'way', center: { lat: 43.72, lon: -79.42 }, tags: { highway: 'primary', maxspeed: '50' } },
    { type: 'way', center: { lat: 43.68, lon: -79.42 }, tags: { highway: 'primary', maxspeed: '80' } }
  ] }, O);
  assert.strictEqual(a.lots.length, 1);
  assert.strictEqual(a.highways.length, 2);
  assert.deepStrictEqual([a.highways[0].lat, a.highways[0].lon], [43.73, -79.40]); // middle node of the way
});
t('pickHighways prefers motorways and distinct roads', function () {
  var hw = [
    { lat: 43.72, lon: -79.4, d: 2200, cls: 'primary', ref: '7' },
    { lat: 43.73, lon: -79.4, d: 3300, cls: 'motorway', ref: '401' },
    { lat: 43.731, lon: -79.401, d: 3400, cls: 'motorway', ref: '401' },
    { lat: 43.73, lon: -79.3, d: 8000, cls: 'motorway', ref: '401' },
    { lat: 43.69, lon: -79.45, d: 4000, cls: 'trunk', ref: '427' }
  ];
  var p = route.pickHighways(hw, 4).map(function (h) { return h.ref + '@' + h.d; });
  assert.deepStrictEqual(p, ['401@3300', '427@4000', '401@8000', '7@2200']);
});
t('evaluate measures the highway stretch', function () {
  // 4 legs' worth of coordinates: leg0 slow (2 segs), leg1 fast (3 segs), leg2 slow (2 segs)
  var coords = [[0, 0], [0, 0.001], [0, 0.002], [0, 0.003], [0, 0.004], [0, 0.005], [0, 0.006], [0, 0.007]];
  var r = { duration: 600, distance: 8000, geometry: { coordinates: coords }, legs: [
    { duration: 200, distance: 1000, annotation: { distance: [500, 500], speed: [10, 10] } },
    { duration: 200, distance: 4500, annotation: { distance: [1500, 1500, 1500], speed: [25, 28, 27] } },
    { duration: 200, distance: 2500, annotation: { distance: [1250, 1250], speed: [12, 12] } }
  ] };
  var ev = route.evaluate(r, 1);
  assert.strictEqual(ev.driveMin, 12);
  assert.strictEqual(ev.fastKm, 4.5);
  assert.deepStrictEqual(ev.stretch.from, { lat: 0.002, lon: 0 });
  assert.deepStrictEqual(ev.stretch.to, { lat: 0.005, lon: 0 });
  assert.ok(route.acceptable(ev));
});
t('gmaps URL', function () {
  var u = route.gmapsUrl(O, [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }]);
  assert.ok(u.indexOf('origin=43.700000,-79.400000') > 0 && u.indexOf('destination=43.700000,-79.400000') > 0);
  assert.ok(u.indexOf('waypoints=1.000000,2.000000%7C3.000000,4.000000') > 0);
  assert.ok(u.indexOf('travelmode=driving') > 0);
});

// ---- plan() with a fake network ----
function fakeFetch(handlers, log) {
  return function (url, init) {
    log.push(url);
    for (var i = 0; i < handlers.length; i++) {
      if (url.indexOf(handlers[i][0]) >= 0) {
        var body = handlers[i][1](url, init);
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(body); } });
      }
    }
    return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve({}); } });
  };
}
function osrmBody(min, fastSpeed) {
  var coords = [[-79.4, 43.7], [-79.4, 43.71], [-79.41, 43.73], [-79.40, 43.73], [-79.39, 43.73], [-79.4, 43.7]];
  return { code: 'Ok', routes: [{ duration: min * 60 / 1.2, distance: 12000, geometry: { coordinates: coords }, legs: [
    { duration: 100, distance: 1100, annotation: { distance: [1100], speed: [11] } },
    { duration: 100, distance: 2500, annotation: { distance: [2500], speed: [12] } },
    { duration: 100, distance: 6000, annotation: { distance: [800, 800, 4400], speed: [fastSpeed, fastSpeed, 13] } }
  ] }] };
}
var anchorsJson = { elements: [
  { type: 'way', center: { lat: 43.71, lon: -79.4 }, tags: { amenity: 'parking' } },
  { type: 'way', geometry: [{ lat: 43.73, lon: -79.41 }, { lat: 43.73, lon: -79.40 }, { lat: 43.73, lon: -79.39 }], tags: { highway: 'motorway', ref: '401' } },
  { type: 'way', center: { lat: 43.69, lon: -79.45 }, tags: { highway: 'trunk', ref: '427' } }
] };
function memStore() { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, m: m }; }

var asyncTests = [];
function at(name, fn) { asyncTests.push([name, fn]); }
function simScan(name) { return obd.scan(obd.simTransport(obd.SCENARIOS[name], 0)); }
at('obd scan over the simulator: cleared codes are caught', function () {
  return simScan('cleared').then(function (s) {
    assert.deepStrictEqual([s.mil, s.stored.length, s.permanent[0], s.distSinceClear, s.vin, s.coolant, s.voltage, s.running], [false, 0, 'P0301', 28, 'JN8AS5MV4FW123456', 50, 12.6, false]);
    var ids = obd.analyze(s, 'JN8AS5MV4FW123456').filter(function (f) { return f.status === 'issue'; }).map(function (f) { return f.id; }).sort();
    assert.deepStrictEqual(ids, ['obd-cleared', 'obd-cold', 'obd-dtc-P0301', 'obd-erased', 'obd-ready']);
  });
});
at('obd scan over the simulator: light on, transmission code, lean trims', function () {
  return simScan('mil').then(function (s) {
    assert.deepStrictEqual(s.stored, ['P0730', 'P0171']);
    assert.ok(s.running && s.voltage === 14 && s.ltft1 > 14);
    var f = obd.analyze(s, '');
    var ids = f.filter(function (x) { return x.status === 'issue'; }).map(function (x) { return x.id; }).sort();
    assert.deepStrictEqual(ids, ['obd-dtc-P0171', 'obd-dtc-P0730', 'obd-mil', 'obd-trim']);
    assert.deepStrictEqual(f.filter(function (x) { return x.id === 'obd-mil'; })[0].issue.cost, [0, 0]);
  });
});
at('obd scan: car not answering gives a clear message', function () {
  return obd.scan(obd.simTransport({ ATZ: 'ELM327 v1.5', '0100': 'UNABLE TO CONNECT' }, 0)).then(function () { assert.fail('should reject'); }, function (e) { assert.ok(/Turn the key to ON/.test(e.message)); });
});
at('plan: re-rolls until a loop fits, then hands off to Google Maps', function () {
  var log = [], calls = 0;
  var f = fakeFetch([
    ['overpass', function () { return anchorsJson; }],
    ['project-osrm', function () { calls++; return calls === 1 ? osrmBody(26, 25) : osrmBody(15, 25); }]
  ], log);
  var store = memStore();
  return route.plan(O, { fetch: f, storage: store }).then(function (p) {
    assert.strictEqual(calls, 2);
    assert.strictEqual(p.tries.length, 2);
    assert.strictEqual(Math.round(p.eval.driveMin), 15);
    assert.ok(p.lot && p.hwy.ref === '427');
    assert.ok(p.gmaps.indexOf('waypoints=43.710000,-79.400000%7C43.730000,-79.410000%7C43.730000,-79.390000') > 0, p.gmaps);
    assert.ok(Object.keys(store.m).some(function (k) { return k.indexOf('ab.anchors.') === 0; }));
    // Second plan from the same spot uses the cache: no Overpass call.
    var before = log.filter(function (u) { return u.indexOf('overpass') >= 0; }).length;
    return route.plan(O, { fetch: f, storage: store }).then(function () {
      assert.strictEqual(log.filter(function (u) { return u.indexOf('overpass') >= 0; }).length, before);
    });
  });
});
at('plan: falls back to the second Overpass server', function () {
  var log = [];
  var f = function (url, init) {
    log.push(url);
    if (url.indexOf('overpass-api.de') >= 0) return Promise.resolve({ ok: false, status: 429 });
    return fakeFetch([['kumi', function () { return anchorsJson; }], ['project-osrm', function () { return osrmBody(14, 25); }]], [])(url, init);
  };
  return route.plan(O, { fetch: f }).then(function (p) { assert.ok(p.gmaps); assert.ok(log.some(function (u) { return u.indexOf('kumi') >= 0; })); });
});
at('plan: no highway anywhere is a clear error', function () {
  var f = fakeFetch([['overpass', function () { return { elements: [] }; }]], []);
  return route.plan(O, { fetch: f }).then(function () { assert.fail('should reject'); }, function (e) { assert.ok(/No highway/.test(e.message)); });
});
at('geocode: lat,lon passes through; address uses Nominatim', function () {
  var f = fakeFetch([['nominatim', function () { return [{ lat: '43.1', lon: '-79.2', display_name: 'Somewhere' }]; }]], []);
  return route.geocode('43.5,-79.5', f).then(function (p) {
    assert.deepStrictEqual([p.lat, p.lon], [43.5, -79.5]);
    return route.geocode('12 Main St', f);
  }).then(function (p) { assert.strictEqual(p.label, 'Somewhere'); });
});

// ---- Score ----
t('score, verdict and offer ladder', function () {
  var items = [
    { id: 'a', issues: [{ id: 'x', label: 'Tires', sev: 'moderate', cost: [600, 1000] }] },
    { id: 'b', issues: [{ id: 'y', label: 'Pull', sev: 'minor', cost: [100, 200] }] },
    { id: 'c', issues: [{ id: 'z', label: 'CVT', sev: 'dealbreaker', cost: [3500, 6000] }] },
    { id: 'g', gotcha: true, issues: [{ id: 'found', label: 'G', sev: 'major', cost: [1, 2] }] }
  ];
  var r = score.compute(items, { a: { status: 'issue', issue: 'x' }, b: { status: 'issue', issue: 'y', cost: [150, 150] }, c: { status: 'ok' } }, 12000);
  assert.strictEqual(r.score, 92);
  assert.strictEqual(r.verdict.key, 'clean');
  assert.deepStrictEqual(r.repair, [750, 1150]);
  assert.deepStrictEqual([r.offer.opening, r.offer.target, r.offer.walkaway], [10900, 11100, 11300]);
  assert.strictEqual(r.unchecked.length, 1);
  var r2 = score.compute(items, { c: { status: 'issue', issue: 'z' } }, 12000);
  assert.strictEqual(r2.verdict.key, 'walk');
  assert.ok(/offer \$6,000/.test(score.script(r2, { year: 2015, make: 'NISSAN', model: 'Rogue' })));
});

// ---- Market ----
t('market: median with few comps, mileage fit with several', function () {
  assert.strictEqual(market.estimate([{ price: 10000 }], 50000), null);
  var m1 = market.estimate([{ price: 10000 }, { price: 12000 }, { price: 11000 }], null);
  assert.strictEqual(m1.method, 'median'); assert.strictEqual(m1.fair, 11000);
  var comps = [{ price: 14000, odo: 60000 }, { price: 12000, odo: 100000 }, { price: 10000, odo: 140000 }, { price: 13100, odo: 80000 }];
  var m2 = market.estimate(comps, 120000);
  assert.strictEqual(m2.method, 'mileage');
  assert.ok(Math.abs(m2.fair - 11000) < 200, m2.fair);
  assert.ok(m2.per10k > 400 && m2.per10k < 600, m2.per10k);
  assert.strictEqual(market.verdict(13500, m2).key, 'high');
  assert.strictEqual(market.verdict(11000, m2).key, 'fair');
});
t('offer starts from the market price when the car is overpriced', function () {
  var o = score.offer(15000, 1000, 2000, { fair: 13000 });
  assert.strictEqual(o.from, 'market');
  assert.deepStrictEqual([o.opening, o.target, o.walkaway], [11000, 11500, 12000]);
  var o2 = score.offer(12000, 1000, 2000, { fair: 13000 });
  assert.strictEqual(o2.from, 'asking');
});

// ---- OBD ----
t('obd: parse PIDs, codes and VIN', function () {
  assert.deepStrictEqual(obd.pid01('SEARCHING...\r41 0C 1A F8\r\r>', '0C'), [0x1A, 0xF8]);
  assert.strictEqual(obd.pid01('NO DATA\r>', '0C'), null);
  assert.deepStrictEqual(obd.parseDtcs('43 02 01 33 01 71\r>', '03', true), ['P0133', 'P0171']);
  assert.deepStrictEqual(obd.parseDtcs('43 01 33 00 00 00 00\r>', '03', false), ['P0133']);
  assert.deepStrictEqual(obd.parseDtcs('43 00\r>', '03', true), []);
  // multi-frame CAN with three codes, plus a C and a U code
  assert.deepStrictEqual(obd.parseDtcs('008\r0: 43 03 03 00 41 23\r1: C1 01 00 00 00 00\r>', '03', true), ['P0300', 'C0123', 'U0101']);
  assert.strictEqual(obd.parseVin('014\r0: 49 02 01 31 47 31\r1: 4A 43 35 34 34 34 52\r2: 37 32 35 32 33 36 37\r>'), '1G1JC5444R7252367');
  // older protocols: one line per frame
  assert.strictEqual(obd.parseVin('49 02 01 00 00 00 31\r49 02 02 47 31 4A 43\r49 02 03 35 34 34 34\r49 02 04 52 37 32 35\r49 02 05 32 33 36 37\r>'), '1G1JC5444R7252367');
  var st = obd.parseStatus([0x82, 0x07, 0x65, 0x61]);
  assert.ok(st.mil && st.count === 2 && !st.diesel);
  assert.deepStrictEqual(st.monitors.filter(function (m) { return !m.ready; }).map(function (m) { return m.name; }), ['Catalytic converter', 'Oxygen sensors', 'Oxygen sensor heaters']);
});
t('dtc meanings with family fallback', function () {
  assert.strictEqual(dtc.describe('P0420').sev, 'major');
  assert.ok(/Transmission/.test(dtc.describe('P0799').text));
  assert.ok(/Manufacturer-specific/.test(dtc.describe('P1234').text));
});
t('obd analyze: honest car vs cleared codes', function () {
  var clean = obd.analyze({ mil: false, stored: [], pending: [], permanent: [], distSinceClear: 12000, warmups: 255, minSinceClear: 10000,
    monitors: [{ name: 'Catalytic converter', ready: true }, { name: 'Fuel vapour (EVAP) system', ready: false, evap: true }],
    vin: 'JN8AS5MV4FW123456', coolant: 8, ambient: 6, running: false, voltage: 12.7 }, 'JN8AS5MV4FW123456');
  assert.ok(clean.every(function (f) { return f.status === 'ok'; }), JSON.stringify(clean.filter(function (f) { return f.status !== 'ok'; })));
  var cleared = obd.analyze({ mil: false, stored: [], pending: ['P0301'], permanent: ['P0301'], distSinceClear: 28, warmups: 3,
    monitors: [{ name: 'Catalytic converter', ready: false }, { name: 'Oxygen sensors', ready: false }], vin: 'JN8AS5MV4FW123456', coolant: 50, ambient: 10, running: false, voltage: 12.6 }, 'JN8AS5MV4FW999999');
  var bad = cleared.filter(function (f) { return f.status === 'issue'; }).map(function (f) { return f.id; });
  assert.deepStrictEqual(bad.sort(), ['obd-cleared', 'obd-cold', 'obd-dtc-P0301', 'obd-erased', 'obd-ready', 'obd-vin']);
  assert.strictEqual(cleared.filter(function (f) { return f.id === 'obd-vin'; })[0].issue.sev, 'dealbreaker');
});

// ---- seller questions + Scam Shield ----
t('shield questions: tailored to the car', function () {
  var none = shield.questions({}, [], 'km').map(function (q) { return q.id; });
  assert.ok(none.indexOf('vin') >= 0 && none.indexOf('mileage') >= 0, 'asks for VIN and mileage when unknown');
  var g = gotchas.match({ make: 'NISSAN', model: 'Rogue', year: 2015, trans: 'cvt', fuel: 'gas' }).map(gotchas.asItem);
  var qs = shield.questions({ vin: 'JN8AS5MV4FW123456', make: 'NISSAN', model: 'Rogue', year: 2015, trans: 'cvt', fuel: 'gas', drive: 'awd', odo: 160000 }, g, 'km');
  var ids = qs.map(function (q) { return q.id; });
  ['transfluid', 'timing', 'major', 'awd', 'rust', 'ask-nissan-cvt'].forEach(function (id) { assert.ok(ids.indexOf(id) >= 0, id); });
  assert.ok(ids.indexOf('vin') < 0 && ids.indexOf('mileage') < 0);
  assert.ok(/CVT/.test(qs.filter(function (q) { return q.id === 'ask-nissan-cvt'; })[0].text), 'uses the rule\'s own question');
  var ev = shield.questions({ fuel: 'ev', odo: 200000 }, [], 'km').map(function (q) { return q.id; });
  assert.ok(ev.indexOf('battery') >= 0 && ev.indexOf('timing') < 0 && ev.indexOf('transfluid') < 0);
  var mi = shield.questions({ odo: 80000, trans: 'manual' }, [], 'mi').map(function (q) { return q.id; }); // 80k mi = 129k km
  assert.ok(mi.indexOf('timing') >= 0 && mi.indexOf('clutch') >= 0);
});
t('shield message: numbered, optional footer', function () {
  var m = shield.message([{ text: 'A?' }, { text: 'B?' }], '2015 Nissan Rogue', true);
  assert.ok(/your 2015 Nissan Rogue/.test(m) && /\n1\. A\?\n2\. B\?/.test(m) && /Sent with Appraiser Buddy/.test(m));
  assert.ok(!/Sent with/.test(shield.message([{ text: 'A?' }], '', false)));
});
t('shield parseListing: price, year, mileage, VIN', function () {
  var p = shield.parseListing('2016 Honda Civic LX, only 87,500 km! Asking $9,800 OBO. VIN 2HGFC2F59GH123456. Call 416-555-0199');
  assert.strictEqual(p.price, 9800); assert.strictEqual(p.year, 2016);
  assert.strictEqual(p.mileage, 87500); assert.strictEqual(p.mileageUnit, 'km');
  assert.deepStrictEqual(p.vins, ['2HGFC2F59GH123456']);
  assert.strictEqual(p.phones.length, 1);
  var k = shield.parseListing('2012 Ford F-150, 140k miles, $12000');
  assert.strictEqual(k.mileage, 140000); assert.strictEqual(k.mileageUnit, 'mi'); assert.strictEqual(k.price, 12000);
});
t('shield assess: honest ad is low risk', function () {
  var r = shield.assess({ text: '2016 Honda Civic, 87,500 km, one owner, records available. $14,500. Come see it at my house.', vehicle: { year: 2016, odo: 88000 }, market: { fair: 15000 } });
  assert.strictEqual(r.level, 'low', JSON.stringify(r.flags));
});
t('shield assess: classic scam is high risk', function () {
  var txt = 'I am deployed overseas so the car is with a transport company. Pay with eBay Motors protection, or gift cards. Shipping included! VIN 1HGCM82633A004352';
  var r = shield.assess({ text: txt, vehicle: { vin: '1HGCM82633A009999', year: 2003 }, market: { fair: 10000 }, asking: 4500 });
  assert.strictEqual(r.level, 'high');
  var ids = r.flags.map(function (f) { return f.id; });
  assert.ok(ids.indexOf('price') >= 0 && ids.indexOf('vin-1HGCM82633A004352') >= 0, ids.join());
  assert.ok(r.flags.filter(function (f) { return /^phrase-/.test(f.id); }).length >= 3);
});
t('shield: financing talk is a curbsider sign only when the ad isn\'t from a registered dealer', function () {
  var curb = shield.phraseFlags('Selling my car. Financing available, I have a few other cars too.');
  assert.ok(curb.some(function (f) { return /curbsider/.test(f.text); }));
  var dealer = shield.phraseFlags('FINANCING AVAILABLE. Advertised price includes the $22 OMVIC transaction fee. STK#11006');
  assert.ok(!dealer.some(function (f) { return /curbsider/.test(f.text); }));
});
t('shield: a short test drive "around the block" is flagged', function () {
  ['You are welcome to test drive the vehicle around the block for a short 4-5 minute test drive.', 'Quick test drive only.', 'Test drives limited to 5 minutes.'].forEach(function (x) {
    assert.ok(shield.phraseFlags(x).some(function (f) { return /short test drive/.test(f.text); }), x);
  });
  assert.ok(!shield.phraseFlags('Can I take it on a 15-minute test drive, including the highway?').some(function (f) { return /short test drive/.test(f.text); }));
});
t('shield: an accident the ad admits is a caution; "no accidents" is not', function () {
  ['Car had accident. Fully certified.', 'Minor accident in 2020, fixed at a body shop.', 'Accident history: rear bumper claim $1,800.'].forEach(function (x) {
    assert.ok(shield.phraseFlags(x).some(function (f) { return /been in an accident/.test(f.text); }), x);
  });
  ['No accidents. Clean cloth interior.', 'Accident free, one owner.', 'A Vehicle History Report checks for accident history, money owed on the vehicle (lien), service records.', 'Accident history: none.', 'Never been in an accident.', 'No accident claims on Carfax.'].forEach(function (x) {
    assert.ok(!shield.phraseFlags(x).some(function (f) { return /been in an accident/.test(f.text); }), x);
  });
});
t('shield: "as-lS" / "as 1s" is still as-is, and the odd spelling is flagged', function () {
  var f = shield.phraseFlags('ROCK BOTTOM PRICES. PRICES ARE AS-lS UNLESS SAFETY PACKAGE PURCHASED. This vehicle is being sold "as 1s," unfit.');
  assert.ok(f.some(function (x) { return /as-is/.test(x.text) && /without a safety/.test(x.text); }));
  assert.ok(f.some(function (x) { return /spells "as-is" oddly/.test(x.text); }));
  assert.ok(!shield.phraseFlags('Sold as is.').some(function (x) { return /oddly/.test(x.text); }));
  assert.ok(shield.phraseFlags('Carfax shows only one minor cosmetic claim of $1,800.').some(function (x) { return /been in an accident/.test(x.text); }));
});
t('shield: "moving overseas, pick up in town" is a caution, not the shipping scam', function () {
  var local = shield.phraseFlags('Great condition. Moving overseas and unfortunately can\'t take it with us. Pick up Williamsburg.');
  assert.deepStrictEqual(local.map(function (f) { return f.level; }), ['caution']);
  assert.ok(/leaving the country/.test(local[0].text));
  var scam = shield.phraseFlags('I moved abroad for work. The car is with an agent who will ship it to you after payment.');
  assert.ok(scam.some(function (f) { return f.level === 'high' && /ship the car/.test(f.text); }));
});
t('shield assess: curbsider signs and failed checks', function () {
  var r = shield.assess({ text: 'Selling for my cousin, as-is. Meet at the mall parking lot.', vehicle: {} });
  assert.strictEqual(r.level, 'caution');
  var r2 = shield.assess({ text: '', vehicle: {}, checks: { owner: false, address: true } });
  assert.strictEqual(r2.level, 'high');
  assert.deepStrictEqual(r2.flags.map(function (f) { return f.id; }), ['check-owner']);
  var odo = shield.assess({ text: 'Only 60,000 km', vehicle: { odo: 95000 } });
  assert.ok(odo.flags.some(function (f) { return f.id === 'odo'; }));
});

// ---- listing import ----
t('listing fromText: typical ad titles and details', function () {
  var a = listing.fromText('2015 Nissan Rogue SV AWD · $12,500 · Toronto, ON\nDriven 120,000 km\nAutomatic transmission\nFuel type: Gasoline');
  assert.deepStrictEqual([a.year, a.make, a.model, a.trim, a.price, a.mileage, a.mileageUnit, a.trans, a.fuel, a.drive], [2015, 'NISSAN', 'Rogue', 'SV AWD', 12500, 120000, 'km', 'auto', 'gas', 'awd']);
  var b = listing.fromText('FOR SALE 2012 chevy silverado 1500 LT 4x4 5.3L, 210k km, asking 9500 obo');
  assert.deepStrictEqual([b.make, b.model, b.trim, b.drive, b.disp, b.mileage, b.price], ['CHEVROLET', 'Silverado 1500', 'LT 4x4', '4wd', 5.3, 210000, 9500]);
  var c = listing.fromText('Selling my 2019 Tesla Model 3 Long Range, 64,000 miles, $27,900. Electric seats');
  assert.deepStrictEqual([c.model, c.mileageUnit, c.fuel, c.price], ['Model 3', 'mi', 'ev', 27900]);
  var d = listing.fromText('2014 VW Jetta TDI 6-speed manual 180,000km $7,800');
  assert.deepStrictEqual([d.make, d.trim, d.trans, d.fuel], ['VOLKSWAGEN', 'TDI', 'manual', 'diesel']);
  var e = listing.fromText('Prix 18 500 $ 2018 Mazda CX-5 GS 85 000 km');
  assert.deepStrictEqual([e.price, e.year, e.model, e.trim, e.mileage], [18500, 2018, 'CX-5', 'GS', 85000]);
  var f = listing.fromText('2016 Range Rover Sport HSE $29,000 140,000 km');
  assert.deepStrictEqual([f.make, f.model, f.price, f.mileage], ['LAND ROVER', 'Range Rover', 29000, 140000]);
  assert.strictEqual(listing.fromText('2017 Honda CR-V EX-L, manual seats, CVT').trans, 'cvt', 'manual seats is not a manual gearbox');
  assert.strictEqual(listing.fromText('2015 Lancer DE 9.6 l/100 km (city) 6.9 l/100 km (highway)').disp, undefined, 'fuel economy is not engine size');
  assert.strictEqual(listing.fromText('2015 Lancer 2.0L, 6.9 L/100km highway').disp, 2.0);
});
t('listing site and fromUrl: reads the link', function () {
  assert.strictEqual(listing.site('https://www.facebook.com/marketplace/item/1/').fetchable, false);
  assert.strictEqual(listing.site('https://www.kijiji.ca/v-cars/x/1').name, 'Kijiji');
  assert.strictEqual(listing.site('not a link'), null);
  var k = listing.fromUrl('https://www.kijiji.ca/v-cars-trucks/city-of-toronto/2015-nissan-rogue-sv-awd/1712345678');
  assert.deepStrictEqual([k.year, k.make, k.model, k.trim, k.drive], [2015, 'NISSAN', 'Rogue', 'SV AWD', 'awd']);
  var at = listing.fromUrl('https://www.autotrader.ca/a/nissan/rogue/toronto/ontario/5_12345678_on20080930112543/');
  assert.deepStrictEqual([at.make, at.model, at.trim, at.year], ['NISSAN', 'Rogue', undefined, undefined], 'no trim guessed from city names');
  assert.deepStrictEqual(listing.fromUrl('https://www.facebook.com/marketplace/item/123456789/'), {});
  assert.strictEqual(listing.firstUrl('2014 Mazda 3 https://example.com/ad/1). nice'), 'https://example.com/ad/1');
});
t('listing parseHtml: schema.org car data wins over page text', function () {
  var f = listing.parseHtml(fx('listing-jsonld.html'), 'https://classifieds.example.com/ad/42');
  assert.deepStrictEqual([f.year, f.make, f.model, f.trim, f.price, f.mileage, f.mileageUnit, f.vin, f.trans, f.fuel, f.drive, f.disp],
    [2016, 'HONDA', 'Civic', 'EX', 13900, 98500, 'km', '2HGFC2F59GH123456', 'cvt', 'gas', 'fwd', 2]);
  assert.strictEqual(f.image, 'https://classifieds.example.com/photos/civic-1.jpg', 'relative image made absolute');
  assert.ok(!/Ford Focus/.test(f.text), 'scripts are not page text');
  var o = listing.parseHtml(fx('listing-og.html'), 'https://classifieds.example.com/ad/43');
  assert.deepStrictEqual([o.year, o.make, o.model, o.trim, o.price, o.mileage, o.trans, o.image], [2013, 'MAZDA', '3', 'GS Sport', 6500, 142000, 'manual', 'https://img.example.com/m3.jpg']);
});
at('listing: AutoTrader-style pages (Next.js data) give the VIN, trim and the site\'s price check, through the worker', async function () {
  var url = 'https://www.autotrader.ca/offers/mazda-mazda3-gs-cat_test-1';
  var direct = listing.parseHtml(fx('listing-nextdata.html'), url);
  var worker = (await import(path.join(__dirname, '..', 'server', 'listing-worker.js'))).default, saved = global.fetch;
  global.fetch = async function () { return new Response(fx('listing-nextdata.html'), { status: 200, headers: { 'content-type': 'text/html' } }); };
  try {
    var r = await worker.fetch(new Request('https://w.test/listing?url=' + encodeURIComponent(url)), { APP_ORIGIN: 'https://revamped.github.io' });
    var j = await r.json();
    assert.strictEqual(r.status, 200);
    assert.ok(j.html.indexOf('__NEXT_DATA__') >= 0 && j.html.indexOf('img.example') < 0 && j.html.indexOf('navigation') < 0, 'keeps only the listing, without photos');
    [direct, listing.parseHtml(j.html, url)].forEach(function (f) {
      assert.strictEqual(f.vin, 'JM1BM1L75G1234567');
      assert.strictEqual(f.year, 2016); assert.strictEqual(f.make, 'MAZDA'); assert.strictEqual(f.model, 'Mazda3'); assert.strictEqual(f.trim, 'GS');
      assert.strictEqual(f.mileage, 98500); assert.strictEqual(f.mileageUnit, 'km'); assert.strictEqual(f.price, 11900);
      assert.strictEqual(f.trans, 'auto'); assert.strictEqual(f.drive, 'fwd'); assert.strictEqual(f.fuel, 'gas'); assert.strictEqual(f.disp, 2);
      assert.strictEqual(f.siteMedian, 12800); assert.strictEqual(f.seller, 'Private');
      assert.ok(/Winter tires included/.test(f.text));
    });
    // Some dealers put only specs in the trim field: no trim then, rather than "MANUAL".
    var spec = fx('listing-nextdata.html').replace('GS Auto Hatchback 2.0L~ONE OWNER', 'MANUAL | BACK UP CAM | HTD SEATS');
    assert.notStrictEqual(listing.parseHtml(spec, url).trim, 'MANUAL');
    assert.strictEqual(listing.parseHtml(fx('listing-nextdata.html').replace('GS Auto Hatchback 2.0L~ONE OWNER', 'L, Manual, Safety Inspection, Smooth Drive'), url).trim, 'L');
    assert.strictEqual(listing.parseHtml(fx('listing-nextdata.html').replace('GS Auto Hatchback 2.0L~ONE OWNER', 'END OF YEAR SALE'), url).trim, 'GS');
    // Spec says Manual, the seller's words say automatic (seen on real AutoTrader ads): flagged, not guessed.
    var mixed = fx('listing-nextdata.html').replace('"transmissionType": "Automatic"', '"transmissionType": "Manual"').replace('Clean, one owner.', 'Clean, one owner, automatic. Owner\'s manual included.');
    assert.deepStrictEqual(listing.parseHtml(mixed, url).conflicts, [{ field: 'trans', spec: 'manual', text: 'auto' }]);
    var honest = fx('listing-nextdata.html').replace('"transmissionType": "Automatic"', '"transmissionType": "Manual"').replace('Clean, one owner.', 'Six-speed manual. Owner\'s manual included.');
    assert.strictEqual(listing.parseHtml(honest, url).conflicts, undefined);
    // Nor is a dealer called "... Auto Sales" (seen on Kijiji); and a colour is not a trim.
    var dealer = fx('listing-nextdata.html').replace('"transmissionType": "Automatic"', '"transmissionType": "Manual"').replace('Clean, one owner.', 'Manual 5 speed. Welcome to Rom-Car Auto Sales. The Auto Source Ltd.');
    assert.strictEqual(listing.parseHtml(dealer, url).conflicts, undefined);
    assert.strictEqual(listing.parseHtml('<title>2013 Hyundai Elantra, White, Manual</title><body>178,000 km</body>', null).trim, undefined);
    // "Android Auto" is not an automatic gearbox (seen on a real 6-speed manual Audi ad).
    var carplay = fx('listing-nextdata.html').replace('"transmissionType": "Automatic"', '"transmissionType": "Manual"').replace('Clean, one owner.', '6 speed manual. Wireless Android Auto and Apple CarPlay, auto headlights.');
    assert.strictEqual(listing.parseHtml(carplay, url).conflicts, undefined);
    // The price field says one thing, the seller's words another ("Asking $3,500 OBO" on a $2,000 ad).
    var twoPrices = fx('listing-nextdata.html').replace('Clean, one owner.', 'Clean, one owner. Asking $3,500 OBO.');
    assert.deepStrictEqual(listing.parseHtml(twoPrices, url).conflicts, [{ field: 'asking', spec: 11900, text: 3500 }]);
    var samePrice = fx('listing-nextdata.html').replace('Clean, one owner.', 'Price: $11,900.00 + HST. Certification package $999.');
    assert.strictEqual(listing.parseHtml(samePrice, url).conflicts, undefined);
    // AutoTrader link slugs end in a category code: not a trim.
    var slug = listing.fromUrl('https://www.autotrader.ca/offers/subaru-impreza-gasoline-cat_ma67gr201385va3695tr486476-fc985375-bc71-4296-afc7-8bc52b7d60d4');
    assert.strictEqual(slug.make, 'SUBARU'); assert.strictEqual(slug.trim, undefined);
  } finally { global.fetch = saved; }
});
var backup = require('../js/backup.js');
t('backup: round trip, merge and a file that has been tampered with', function () {
  var img = 'data:image/jpeg;base64,AAAA';
  var car = function (id, up, o) { var c = { id: id, created: 1, updated: up, vehicle: { make: 'KIA', year: 2015, asking: 5000 }, state: { tires: { status: 'issue', note: 'Said "24\'\' rims" <ok>', cost: [100, 200] } }, photos: { tires: ['p' + id] }, leg: 0, route: null }; for (var k in o) c[k] = o[k]; return c; };
  var cars = [car('car1', 5), car('car2', 5)];
  var b = backup.parse(backup.build(cars, { units: 'km', budget: 8000 }, { pcar1: img, pcar2: img, stray: img }, 9).join(''));
  assert.deepStrictEqual(b.cars, cars);
  assert.deepStrictEqual(b.photos, { pcar1: img, pcar2: img });
  assert.strictEqual(b.settings.budget, 8000); assert.strictEqual(b.made, 9);
  // The newer copy wins either way; an untouched blank car makes room.
  var m = backup.merge([{ id: 'blank', updated: 99, vehicle: { trans: 'auto' }, state: {}, photos: {}, prep: { skip: {}, answers: {}, checks: {}, footer: true } }, car('car1', 4, { photos: { x: ['pold'] } }), car('car2', 6, { status: 'bought' }), car('mine', 1)], b.cars.concat(car('car3', 1)));
  assert.strictEqual(m.list.map(function (c) { return c.id + c.updated; }).join(), 'car15,car26,mine1,car31');
  assert.deepStrictEqual([m.added, m.updated, m.kept, m.dropped], [1, 1, 1, ['pold']]);
  assert.strictEqual(m.list[1].status, 'bought');
  assert.throws(function () { backup.parse('{"app":"appraiser-buddy","cars":[{"id"'); }, /complete backup/);
  assert.throws(function () { backup.parse('{"cars":[]}'); }, /isn't an Appraiser Buddy/);
  assert.throws(function () { backup.parse('{"app":"appraiser-buddy","version":2,"cars":[]}'); }, /newer version/);
  var bad = backup.parse(JSON.stringify({ app: 'appraiser-buddy', cars: [car('"><img>', 1), car('good', 1, { ad: { url: 'javascript:alert(1)', at: '<b>' }, state: { a: { status: '"x', cost: ['<i>', 3] } }, photos: { a: ['ok1', '"><b>'], b: 'zz' }, route: { totalMin: 5 } })],
    settings: { biz: { logo: '"><script>' } }, photos: { ok1: 'data:text/html;base64,AAAA' } }));
  assert.strictEqual(bad.cars.length, 1);
  assert.deepStrictEqual([bad.cars[0].ad, bad.cars[0].state.a, bad.cars[0].photos, bad.cars[0].route, bad.photos, bad.settings.biz], [{ url: '', at: null }, { cost: [0, 3] }, { a: ['ok1'], b: [] }, null, {}, {}]);
});
t('FAQ: the score answer matches the real scoring', function () {
  var f = require('../js/data/checklists.js').FAQ.filter(function (x) { return x.id === 'score'; })[0].a[0], sc = require('../js/score.js');
  [['minor', /2 points for a minor/], ['moderate', /6 for moderate/], ['major', /15 for major/], ['dealbreaker', /30 for a deal-breaker/]].forEach(function (p) {
    var r = sc.compute([{ id: 'x', issues: [{ id: 'i', sev: p[0], cost: [0, 0], label: '' }] }], { x: { status: 'issue', issue: 'i' } });
    assert.ok(p[1].test(f) && +String(f.match(p[1])[0]).match(/\d+/)[0] === 100 - r.score, p[0]);
  });
});
var total = require('../js/total.js');
t('all-in: dealer, private and uncertified cars', function () {
  var d = total.allIn({ price: 5990, seller: 'dealer', cert: 'yes', plates: 60, region: 'ON' });
  assert.deepStrictEqual(d.total, [6829, 6829]);
  // The dealer's certification package is taxed too.
  assert.deepStrictEqual(total.allIn({ price: 5998, seller: 'dealer', cert: 'no', certCost: 999, region: 'ON' }).total, [7907, 7907]);
  // Ontario private sale: 13% of the wholesale value when that's higher than the price; plus an inspection.
  var p = total.allIn({ price: 2000, seller: 'private', cert: 'no', wholesale: 5000, region: 'ON', repairs: [400, 900] });
  assert.deepStrictEqual(p.total, [2000 + 650 + 100 + 400, 2000 + 650 + 150 + 900]);
  assert.strictEqual(total.allIn({ price: 5000, seller: 'private', cert: 'yes', wholesale: 3000, region: 'ON' }).total[0], 5650);
  assert.ok(total.allIn({ price: 5000, seller: 'private', region: 'ON' }).ask.some(function (x) { return /wholesale/.test(x); }));
  // Elsewhere: your own rates, and no made-up tax before they're set.
  assert.deepStrictEqual(total.allIn({ price: 5000, seller: 'private', cert: 'yes', region: 'other' }).total, [5000, 5000]);
  assert.deepStrictEqual(total.allIn({ price: 5000, seller: 'private', cert: 'yes', region: 'other', taxPrivate: 0, taxDealer: 5 }).total, [5000, 5000]);
  assert.deepStrictEqual(total.allIn({ price: 5000, seller: 'dealer', cert: 'yes', region: 'other', taxPrivate: 0, taxDealer: 5 }).total, [5250, 5250]);
  assert.strictEqual(total.allIn({ price: 0 }), null);
});
t('all-in: reads the seller and the safety certificate from the ad', function () {
  function r(x, s) { var d = total.readDeal(x, s); return [d.seller, d.cert, d.certCost].join(); }
  assert.strictEqual(r('FULLY CERTIFIED WITH WARRANTY. NO ADDITIONAL CERTIFICATION FEE.', 'Dealer'), 'dealer,yes,');
  assert.strictEqual(r('Certification Package – $999 + Taxes. This vehicle is currently not certified and not drivable until certified.', 'Dealer'), 'dealer,no,999');
  assert.strictEqual(r('PRICES ARE AS-lS UNLESS OPTIONAL SAFETY PACKAGE PURCHASED FOR $799.', 'Dealer'), 'dealer,no,799');
  assert.strictEqual(r('Safety Inspection Can Be Arranged. As is. 2.0 L, Manual, Safety Inspection, Smooth Drive Hamilton $ 4,399', 'Dealer'), 'dealer,no,');
  assert.strictEqual(r('AS TRADED - YOU CERTIFY, YOU SAVE!!!', 'Dealer'), 'dealer,no,');
  assert.strictEqual(r('Non-smoker, Safetied', 'PrivateSeller'), 'private,yes,');
  assert.strictEqual(r('Safetied 1 yr ago, with work done to brakes', 'PrivateSeller'), 'private,no,');
  assert.strictEqual(r('Runs great. Certified pre-owned cars for sale. Safety & Security: ABS. Open safety recalls', 'PrivateSeller'), 'private,,');
  assert.strictEqual(r('BEING SOLD CERTIFIED. Listed By The Auto Source Ltd. Dealer Reveal phone number', null), 'dealer,yes,');
  assert.strictEqual(r('Buy report Seller Private seller Oakville', null), 'private,,');
  assert.strictEqual(r('Nice car. Listed By K Kaitlin Owner View all listings', null), 'private,,');
});
t('shortlist: ranks by cost and condition, with ruled-out cars last', function () {
  var car = function (id, o) { var c = { id: id, mid: 7000, km: 150000, year: 2015, score: 100, checked: 0, cert: 'yes', risk: 0, out: null }; for (var k in o) c[k] = o[k]; return c; };
  var ids = function (l, o) { return total.rank(l, o || { year: 2026 }).map(function (r) { return r.id; }).join(); };
  assert.strictEqual(ids([car('dear', { mid: 9000 }), car('cheap', { mid: 5000 })]), 'cheap,dear');
  assert.strictEqual(ids([car('highkm', { km: 240000 }), car('lowkm', { km: 90000 })]), 'lowkm,highkm');
  assert.strictEqual(ids([car('unseen'), car('good', { checked: 60, score: 95 }), car('rough', { checked: 60, score: 30 })]), 'good,unseen,rough');
  assert.strictEqual(ids([car('gone', { mid: 1000, out: 'gone' }), car('none', { mid: null }), car('ok', { mid: 9000 })]), 'ok,gone,none');
  var r = total.rank([car('a', { mid: 8500, cert: 'no', risk: 1 }), car('b')], { year: 2026, budget: 8000 });
  assert.strictEqual(r[0].id, 'b'); assert.ok(r[0].plus.indexOf('Lowest all-in') >= 0);
  assert.deepStrictEqual(r[1].minus.slice(0, 3), [{ over: 500 }, 'No safety', 'Major known issue to check']);
});
t('listing changes: fills blanks, keeps what the VIN said', function () {
  var found = { year: 2016, make: 'HONDA', model: 'Civic', trim: 'EX', price: 13900, mileage: 61200, mileageUnit: 'mi', trans: 'cvt', fuel: 'gas', drive: 'fwd' };
  var blank = listing.changes({ trans: 'auto', fuel: 'gas', drive: 'fwd', transKnown: false }, found, 'km');
  var by = {}; blank.forEach(function (c) { by[c.field] = c; });
  assert.ok(!by.fuel && !by.drive, 'same values are not listed');
  assert.strictEqual(by.odo.value, 98471, 'miles converted to km');
  assert.ok(blank.every(function (c) { return c.pick; }));
  assert.strictEqual(by.trans.current, 'Automatic');
  var decoded = listing.changes({ vin: '2HGFC2F59GH123456', year: 2016, make: 'HONDA', model: 'Civic Sedan', trans: 'cvt', transKnown: true, fuel: 'gas', drive: 'fwd' }, found, 'km');
  var m = decoded.filter(function (c) { return c.field === 'model'; })[0];
  assert.ok(m && !m.pick && m.current === 'Civic Sedan', 'a decoded model is not overwritten by default');
  assert.ok(decoded.filter(function (c) { return c.field === 'asking'; })[0].pick);
});

// ---- passes: restore by email, transfer link, Pro renewal (the real worker with Stripe and email mocked) ----
at('restore and Pro renewal: worker signs, app verifies', async function () {
  var { webcrypto } = require('crypto');
  var P = js('pass.js');
  var worker = (await import(path.join(__dirname, '..', 'server', 'claim-worker.js'))).default;
  var kp = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  var pub = await webcrypto.subtle.exportKey('jwk', kp.publicKey), priv = await webcrypto.subtle.exportKey('jwk', kp.privateKey);
  P.CONFIG.publicKeyJwk = { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y };
  P.CONFIG.server = 'https://srv.test/';
  P._reset();
  var env = { STRIPE_SECRET_KEY: 'rk_test', PRIVATE_JWK: JSON.stringify(priv), APP_URL: 'https://app.test/', LINK_CAR: 'plink_car', LINK_HUNT: 'plink_hunt', LINK_PRO: 'plink_pro', RESEND_API_KEY: 're_test', MAIL_FROM: 'Buddy <help@app.test>' };
  var now = Date.now(), sec = function (ms) { return Math.floor(ms / 1000); };
  var subStatus = 'active';
  var sessions = {
    cs_car: { id: 'cs_car', payment_link: 'plink_car', payment_status: 'paid', status: 'complete', client_reference_id: 'car-on-old-phone', created: sec(now - 3 * 864e5) },
    cs_hunt_old: { id: 'cs_hunt_old', payment_link: 'plink_hunt', payment_status: 'paid', status: 'complete', created: sec(now - 40 * 864e5) },
    cs_hunt: { id: 'cs_hunt', payment_link: 'plink_hunt', payment_status: 'paid', status: 'complete', created: sec(now - 5 * 864e5) },
    cs_pro: { id: 'cs_pro', payment_link: 'plink_pro', payment_status: 'paid', status: 'complete', subscription: 'sub_1', created: sec(now - 20 * 864e5) },
    cs_mug: { id: 'cs_mug', payment_link: 'plink_mug', payment_status: 'paid', status: 'complete', created: sec(now) }
  };
  var mails = [], realFetch = global.fetch;
  global.fetch = async function (url, opts) {
    url = String(url);
    var reply = function (o, st) { return new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }); };
    assert.ok(!/api\.stripe\.com/.test(url) || opts.headers.Authorization === 'Bearer rk_test');
    if (/checkout\/sessions\?/.test(url)) {
      var email = decodeURIComponent(url.match(/customer_details%5Bemail%5D=([^&]+)|customer_details\[email\]=([^&]+)/).slice(1).filter(Boolean)[0]);
      return reply({ data: email === 'pat@example.com' ? Object.values(sessions) : [] });
    }
    var m = url.match(/checkout\/sessions\/(cs_\w+)$/);
    if (m) return sessions[m[1]] ? reply(sessions[m[1]]) : reply({ error: {} }, 404);
    if (/subscriptions\/sub_1$/.test(url)) return reply({ id: 'sub_1', status: subStatus, items: { data: [{ current_period_end: sec(now + 12 * 864e5) }] } });
    if (/api\.resend\.com/.test(url)) { mails.push(JSON.parse(opts.body)); return reply({ id: 'm1' }); }
    if (/^https:\/\/srv\.test\//.test(url)) return worker.fetch(new Request(url, opts), env);
    throw new Error('unexpected fetch ' + url);
  };
  try {
    // Restore by email: one email with a link carrying the three live passes (the expired hunt and unknown product are left out).
    var r = await P.restore(' Pat@Example.com ');
    assert.deepStrictEqual(r, { ok: true });
    assert.strictEqual(mails.length, 1);
    assert.deepStrictEqual(mails[0].to, ['pat@example.com']);
    var link = mails[0].text.match(/https:\/\/app\.test\/#unlock=(\S+)/)[1];
    assert.ok(/Deal Pass, Car Hunt Pass \(until/.test(mails[0].text) && /Pro \(until/.test(mails[0].text), mails[0].text);
    var got = await P.claimTokens(link.split('~'));
    assert.deepStrictEqual(got.map(function (p) { return p.kind; }).sort(), ['car', 'hunt', 'pro']);
    var proPass = got.filter(function (p) { return p.kind === 'pro'; })[0];
    assert.ok(Math.abs(proPass.exp - (now + 14 * 864e5)) < 5000, 'Pro runs to the billing period end plus grace');
    assert.ok(P.isPro());
    // Unknown address: same answer, a "nothing found" email, no tokens.
    assert.deepStrictEqual(await P.restore('nobody@example.com'), { ok: true });
    assert.ok(/couldn't find any/.test(mails[1].text) && !/unlock=/.test(mails[1].text));
    await assert.rejects(P.restore('not-an-email'), /email address/);
    // A forged or edited token is refused; good ones in the same link still count.
    var forged = link.split('~')[0].replace(/^./, 'x');
    var mixed = await P.claimTokens([forged, link.split('~')[1]]);
    assert.strictEqual(mixed.length, 1);
    await assert.rejects(P.claimTokens([forged]), /isn't valid|damaged/);
    // The Deal Pass's car isn't on this phone: it can be moved to a car here, once.
    assert.deepStrictEqual(P.unattached(['car-here']).map(function (p) { return p.sid; }), ['cs_car']);
    assert.ok(!P.has('car-here') || P.active('car-here').kind !== 'car');
    assert.ok(P.attach('cs_car', 'car-here'));
    assert.deepStrictEqual(P.unattached(['car-here']), []);
    // Transfer link: every live pass, signed tokens only.
    var tl = P.transferLink('https://app.test/#home');
    assert.strictEqual(tl.split('#unlock=')[0], 'https://app.test/');
    assert.strictEqual(tl.split('#unlock=')[1].split('~').length, 3);
    // Claiming again keeps the car the Deal Pass was moved to.
    await P.claimTokens(link.split('~'));
    assert.strictEqual(P.list().filter(function (p) { return p.sid === 'cs_car'; })[0].moved, 'car-here');
    // /claim after checkout redirects back to the app with a token.
    var c = await worker.fetch(new Request('https://srv.test/claim?session_id=cs_hunt'), env);
    assert.strictEqual(c.status, 302);
    assert.ok(/^https:\/\/app\.test\/#unlock=[\w-]+\.[\w-]+$/.test(c.headers.get('location')));
    assert.strictEqual((await worker.fetch(new Request('https://srv.test/claim?session_id=cs_hunt_old'), env)).status, 402);
    // Pro renewal: nothing to do while far from expiry; renews close to it; stops when the subscription is cancelled.
    assert.deepStrictEqual(await P.refreshPro(), []);
    var renewed = await P.refreshPro(undefined, proPass.exp - 864e5);
    assert.strictEqual(renewed.length, 1);
    subStatus = 'canceled';
    var res = await worker.fetch(new Request('https://srv.test/pro', { method: 'POST', body: JSON.stringify({ sid: 'cs_pro' }) }), env);
    assert.strictEqual(res.status, 402);
    assert.deepStrictEqual(await P.refreshPro(undefined, proPass.exp - 864e5), []);
    assert.strictEqual((await worker.fetch(new Request('https://srv.test/pro', { method: 'POST', body: JSON.stringify({ sid: 'cs_car' }) }), env)).status, 400);
  } finally { global.fetch = realFetch; }
});

// ---- public known-problems pages ----
t('gotchas: similar model names don\'t borrow problems', function () {
  var ids = function (make, model, year) { return gotchas.match({ make: make, model: model, year: year }).map(function (h) { return h.rule.id; }); };
  assert.ok(ids('JEEP', 'Grand Cherokee', 2015).indexOf('fca-24-tigershark') < 0 && ids('JEEP', 'Grand Cherokee', 2015).indexOf('fca-948te') < 0);
  assert.ok(ids('JEEP', 'Cherokee', 2015).indexOf('fca-24-tigershark') >= 0);
  assert.ok(ids('FORD', 'Transit Connect', 2015).indexOf('ford-35-pump') < 0);
  assert.ok(ids('FORD', 'Transit', 2016).indexOf('ford-35-pump') >= 0);
  // Sportage: the 2011-2016 2.4 is port-injected (MPI), not the GDI engine in the big recall.
  var sp = function (y, d) { return gotchas.match({ make: 'KIA', model: 'Sportage', year: y, disp: d, fuel: 'gas' }).map(function (h) { return h.rule.id; }); };
  assert.deepStrictEqual(sp(2014, 2.4), ['hk-theta2-mpi']);
  assert.deepStrictEqual(sp(2018, 2.4), ['hk-theta2-sportage-gdi']);
  assert.deepStrictEqual(sp(2014, 2.0), ['hk-theta2-sportage']);
  assert.ok(ids('KIA', 'Sorento', 2014).indexOf('hk-theta2') >= 0);
  // Ads call CVTs "automatic": a CVT problem is then possible, not ruled out. A manual still rules it out.
  var rvr = function (tr) { return gotchas.match({ make: 'MITSUBISHI', model: 'RVR', year: 2014, trans: tr, fuel: 'gas' }); };
  assert.deepStrictEqual(rvr('auto').map(function (h) { return [h.rule.id, h.possible]; }), [['mitsu-cvt', true]]);
  assert.deepStrictEqual(rvr('cvt').map(function (h) { return [h.rule.id, h.possible]; }), [['mitsu-cvt', false]]);
  assert.deepStrictEqual(rvr('manual'), []);
});
t('checklists: every check has its own id (shared ids made taps update the wrong row)', function () {
  var seen = {}, dup = [];
  cl.WALKAROUND.forEach(function (s) { s.items.forEach(function (i) { if (seen[i.id]) dup.push(i.id); seen[i.id] = 1; }); });
  cl.LEGS.forEach(function (l) { l.items.forEach(function (i) { if (seen[i.id]) dup.push(i.id); seen[i.id] = 1; }); });
  gotchas.RULES.forEach(function (r) { if (seen[r.id]) dup.push(r.id); seen[r.id] = 1; });
  maint.ITEMS.forEach(function (m) { if (seen['m-' + m.id]) dup.push(m.id); seen['m-' + m.id] = 1; });
  assert.deepStrictEqual(dup, []);
  ['tobacco', 'clean', 'wipers'].forEach(function (id) { assert.ok(seen[id], id); });
});
t('maintenance: what a car should have had by its mileage and age', function () {
  var ids = function (v, units) { return maint.due(v, { units: units || 'km', tags: cl.tagsFor(v), year: 2026 }).due.map(function (i) { return i.id; }); };
  // The Mazda from the first real test drive: 2012, automatic, 183,000 km.
  var mazda = ids({ year: 2012, odo: 183000, trans: 'auto', fuel: 'gas' });
  ['m-timing', 'm-plugs', 'm-coolant', 'm-atf', 'm-brakefluid', 'm-drivebelt', 'm-cabinfilter', 'm-struts'].forEach(function (id) { assert.ok(mazda.indexOf(id) >= 0, id); });
  ['m-cvtf', 'm-dctf', 'm-mtf', 'm-diff'].forEach(function (id) { assert.ok(mazda.indexOf(id) < 0, id); });
  // A young, low-mileage car owes nothing but the cabin filter and brake fluid.
  assert.deepStrictEqual(ids({ year: 2023, odo: 30000, trans: 'cvt', fuel: 'gas' }).sort(), ['m-brakefluid', 'm-cabinfilter']);
  // Miles are converted: 60,000 mi is past the 80,000 km CVT service.
  assert.ok(ids({ year: 2020, odo: 60000, trans: 'cvt', fuel: 'gas', drive: 'awd' }, 'mi').indexOf('m-cvtf') >= 0);
  assert.ok(ids({ year: 2020, odo: 40000, trans: 'cvt', fuel: 'gas' }, 'mi').indexOf('m-cvtf') < 0);
  // EVs skip engine work.
  var ev = ids({ year: 2018, odo: 170000, fuel: 'ev' });
  assert.ok(ev.indexOf('m-plugs') < 0 && ev.indexOf('m-timing') < 0 && ev.indexOf('m-struts') >= 0);
  // Coming up soon, and nothing known without a mileage or a year.
  var soon = maint.due({ year: 2016, odo: 150000, trans: 'auto', fuel: 'gas' }, { tags: cl.tagsFor({}), year: 2026 }).soon.map(function (x) { return x.id; });
  assert.ok(soon.indexOf('plugs') >= 0 && soon.indexOf('struts') >= 0, soon.join());
  assert.strictEqual(maint.due({}, {}).known, false);
  assert.ok(/Spark plugs replaced \(due at 160,000 km\)/.test(maint.due({ year: 2012, odo: 183000 }, { tags: { ice: true }, year: 2026 }).due.filter(function (i) { return i.id === 'm-plugs'; })[0].text));
});
t('price tracking: records changes, ignores share-link junk, knows when to re-check', function () {
  var a1 = 'https://www.autotrader.ca/offers/hyundai-elantra-x-e31ad995?utm_source=android-share&utm_medium=copy';
  var a2 = 'https://autotrader.ca/offers/hyundai-elantra-x-e31ad995/';
  assert.ok(tracker.sameAd(a1, a2));
  assert.ok(!tracker.sameAd(a1, 'https://www.autotrader.ca/offers/other-car'));
  var day = 86400000, t0 = Date.UTC(2026, 11, 18), ad = { url: a1 };
  assert.strictEqual(tracker.record(ad, 5950, t0), null, 'first price is not a change');
  assert.strictEqual(tracker.record(ad, 5950, t0 + day), null, 'same price is not a change');
  var ch = tracker.record(ad, 6450, t0 + 2 * day);
  assert.deepStrictEqual([ch.from, ch.to, ch.diff, ch.since], [5950, 6450, 500, t0]);
  assert.strictEqual(ad.alert.seen, false);
  assert.strictEqual(ad.prices.length, 2);
  tracker.record(ad, 5800, t0 + 3 * day);
  var tr = tracker.trend(ad);
  assert.deepStrictEqual([tr.first, tr.now, tr.diff, tr.drops, tr.low], [5950, 5800, -150, 1, 5800]);
  // re-check timing
  var car = { ad: ad, updated: t0 + 3 * day };
  assert.ok(!tracker.due(car, t0 + 3 * day + 3600000), 'just checked');
  assert.ok(tracker.due(car, t0 + 3 * day + tracker.EVERY), 'due again after the interval');
  assert.ok(!tracker.due(Object.assign({}, car, { status: 'bought' }), t0 + 9 * day), 'not once bought');
  assert.ok(!tracker.due({ ad: { url: a1 } }, t0), 'nothing to compare yet');
  // gone
  assert.ok(tracker.markGone(ad, t0 + 4 * day) && ad.alert.gone);
  assert.ok(!tracker.markGone(ad, t0 + 5 * day), 'only alerts once');
  assert.ok(!tracker.due(car, t0 + 8 * day), 'stops checking a gone ad after a few days');
  tracker.record(ad, 5800, t0 + 4 * day + 3600000);
  assert.strictEqual(ad.gone, null, 'back again');
});
t('gotchas: top-seller rules land on the right cars', function () {
  var ids = function (q) { return gotchas.match(q).map(function (h) { return h.rule.id; }); };
  assert.ok(ids({ make: 'JEEP', model: 'Grand Cherokee', year: 2016, disp: 5.7 }).indexOf('fca-hemi-lifter') >= 0);
  assert.ok(ids({ make: 'TOYOTA', model: 'Tundra', year: 2023, disp: 3.4 }).indexOf('toyota-v35a') >= 0);
  assert.ok(ids({ make: 'TOYOTA', model: 'Tundra', year: 2023, disp: 3.4, fuel: 'hybrid' }).indexOf('toyota-v35a') < 0, 'recall skips the hybrid');
  assert.ok(ids({ make: 'TOYOTA', model: 'Prius', year: 2010, fuel: 'hybrid' }).indexOf('any-hybrid-battery') >= 0);
  assert.ok(ids({ make: 'TOYOTA', model: 'Camry', year: 2010, fuel: 'gas' }).indexOf('any-hybrid-battery') < 0);
  assert.ok(ids({ make: 'CHEVY', model: 'Silverado 1500', year: 2022, disp: 6.2 }).indexOf('gm-l87-recall') >= 0);
  assert.ok(ids({ make: 'CHEVROLET', model: 'Silverado 1500', year: 2022, disp: 5.3 }).indexOf('gm-l87-recall') < 0);
  assert.ok(ids({ make: 'CHEVROLET', model: 'Bolt EV', year: 2019, fuel: 'ev' }).indexOf('chevy-bolt-battery') >= 0);
  assert.ok(ids({ make: 'BMW', model: '335i', year: 2009 }).indexOf('bmw-n54') >= 0);
  assert.ok(ids({ make: 'BMW', model: '328i', year: 2009 }).indexOf('bmw-n54') < 0);
});
t('problems pages: valid, linked, and true to the rules', function () {
  var fs = require('fs'), os = require('os');
  var MP = require(path.join(__dirname, 'make-pages.js'));
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-pages-'));
  var cp = require('child_process');
  cp.execFileSync(process.execPath, [path.join(__dirname, 'make-pages.js'), 'https://example.test/app/', dir]);
  var b = MP.build(), app = path.join(__dirname, '..');
  assert.ok(b.pages.length > 200 && b.models.length > 150, b.pages.length + ' pages');
  var covered = {}; b.models.forEach(function (m) { m.issues.forEach(function (e) { covered[e.rule.id] = 1; }); });
  assert.strictEqual(Object.keys(covered).length, gotchas.RULES.length, 'every rule has pages');
  var bad = [];
  b.pages.forEach(function (p) {
    var html = fs.readFileSync(path.join(dir, p.url, 'index.html'), 'utf8');
    assert.strictEqual((html.match(/<h1>/g) || []).length, 1, p.url);
    assert.ok(/<title>[^<]{20,}<\/title>/.test(html) && /<meta name="description" content="[^"]{50,}"/.test(html), p.url);
    assert.ok(html.indexOf('<link rel="canonical" href="https://example.test/app/' + p.url + '">') >= 0, p.url);
    (html.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || []).forEach(function (x) { JSON.parse(x.replace(/<\/?script[^>]*>/g, '')); });
    var re = /href="([^"]*)"/g, m;
    while ((m = re.exec(html))) {
      if (/^[a-z]+:/.test(m[1]) || /^#/.test(m[1])) continue;
      m[1] = m[1].split(/[?#]/)[0];
      var target = path.normalize(path.join(dir, p.url, m[1]));
      if (/\/$/.test(m[1]) || m[1] === '') target = path.join(target, 'index.html');
      var rel = path.relative(dir, target);
      if (!fs.existsSync(target) && !fs.existsSync(path.join(app, rel))) bad.push(p.url + ' -> ' + m[1]);
    }
  });
  assert.deepStrictEqual(bad, [], 'broken links');
  var gc = fs.readFileSync(path.join(dir, 'problems/jeep/grand-cherokee/index.html'), 'utf8');
  assert.ok(!/Tigershark/.test(gc) && /3\.6/.test(gc), 'Grand Cherokee page only has its own problems');
  var rogue = fs.readFileSync(path.join(dir, 'problems/nissan/rogue/index.html'), 'utf8');
  assert.ok(/Jatco CVT judder/.test(rogue) && /\$3,500–\$6,000/.test(rogue) && /CVT automatic transmission only/.test(rogue) && /\?make=NISSAN&amp;model=Rogue#home/.test(rogue));
  assert.ok(/40 km\/h \(25 mph\)/.test(rogue), 'speeds in both units');
  var sm = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8');
  assert.strictEqual((sm.match(/<loc>/g) || []).length, b.pages.length + 1);
  fs.rmSync(dir, { recursive: true, force: true });
  // The committed pages match the rules: run `node tools/make-pages.js` after changing gotchas.js.
  var stale = b.pages.filter(function (p) {
    var f = path.join(app, p.url, 'index.html');
    return !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== p.html;
  }).map(function (p) { return p.url; });
  assert.deepStrictEqual(stale, [], 'problems pages are out of date: run node tools/make-pages.js');
});

asyncTests.reduce(function (p, x) {
  return p.then(function () { return x[1](); }).then(function () { n++; console.log('ok', x[0]); });
}, Promise.resolve()).then(function () { console.log('\n' + n + ' tests passed'); }, function (e) { console.error('FAIL', e); process.exit(1); });
