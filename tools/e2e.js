/*
 * End-to-end check in headless Chromium with the outside services mocked (NHTSA vPIC, Nominatim, Overpass, OSRM).
 * Run from the repository root: node tools/e2e.js [screenshot-dir]
 * The screenshot-reading test needs Tesseract.js locally: set OCR_LIB to a node_modules folder that has
 * tesseract.js, tesseract.js-core and @tesseract.js-data/eng (npm i tesseract.js@6.0.1 @tesseract.js-data/eng). Without it, that part is skipped.
 */
var path = require('path');
var http = require('http');
var fs = require('fs');
var assert = require('assert');
var { chromium } = require('playwright');
var { webcrypto } = require('crypto');

var ROOT = path.join(__dirname, '..');
var SHOTS = process.argv[2];
var OCR_LIB = process.env.OCR_LIB;
var TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.json': 'application/json' };

function serve() {
  return new Promise(function (res) {
    var s = http.createServer(function (req, rsp) {
      var u = decodeURIComponent(req.url.split('?')[0]);
      var p = OCR_LIB && u.indexOf('/ocr-lib/') === 0 ? path.join(OCR_LIB, u.slice(9)) : path.join(ROOT, u);
      if (p.endsWith('/')) p += 'index.html';
      fs.readFile(p, function (err, data) {
        if (err) { rsp.writeHead(404); rsp.end(); return; }
        rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
        rsp.end(data);
      });
    }).listen(0, function () { res(s); });
  });
}

var O = { lat: 43.6532, lon: -79.3832 };
var overpass = { elements: [
  { type: 'way', id: 1, center: { lat: 43.6620, lon: -79.3800 }, tags: { amenity: 'parking', parking: 'surface', name: 'Plaza lot' } },
  { type: 'way', id: 2, center: { lat: 43.6560, lon: -79.3840 }, tags: { amenity: 'parking', parking: 'underground' } },
  { type: 'way', id: 3, geometry: [{ lat: 43.676, lon: -79.40 }, { lat: 43.678, lon: -79.39 }, { lat: 43.680, lon: -79.38 }], tags: { highway: 'motorway', ref: '401', maxspeed: '100' } }
] };
function osrm() {
  var c = [[-79.3832, 43.6532], [-79.3815, 43.6575], [-79.3800, 43.6620], [-79.3950, 43.6700], [-79.4000, 43.6760], [-79.3900, 43.6780], [-79.3800, 43.6800], [-79.3700, 43.6650], [-79.3832, 43.6532]];
  return { code: 'Ok', routes: [{ duration: 690, distance: 11800, geometry: { type: 'LineString', coordinates: c }, legs: [
    { duration: 150, distance: 1300, annotation: { distance: [600, 700], duration: [70, 80], speed: [8.5, 8.7] } },
    { duration: 200, distance: 3000, annotation: { distance: [1500, 1500], duration: [100, 100], speed: [13, 15] } },
    { duration: 340, distance: 7500, annotation: { distance: [1400, 1300, 2400, 2400], duration: [50, 47, 120, 123], speed: [27, 27.6, 20, 12] } }
  ] }] };
}

(async function () {
  var server = await serve();
  var base = 'http://127.0.0.1:' + server.address().port + '/';
  var browser = await chromium.launch();
  var ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 1, geolocation: { latitude: O.lat, longitude: O.lon }, permissions: ['geolocation'] });
  var page = await ctx.newPage();
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  page.on('console', function (m) { if (m.type() === 'error') errors.push(m.text()); });
  var calls = [];
  await ctx.route(/vpic\.nhtsa\.dot\.gov/, function (r) {
    calls.push('vpic');
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ Results: [{ ModelYear: '2015', Make: 'NISSAN', Model: 'Rogue', Trim: 'SV', DisplacementL: '2.5', EngineCylinders: '4', TransmissionStyle: '', DriveType: 'AWD/All-Wheel Drive', FuelTypePrimary: 'Gasoline', ErrorCode: '0' }] }) });
  });
  await ctx.route(/nominatim\.openstreetmap\.org/, function (r) {
    calls.push('nominatim');
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ lat: String(O.lat), lon: String(O.lon), display_name: '100 Queen St W, Toronto' }]) });
  });
  await ctx.route(/overpass/, function (r) {
    calls.push('overpass');
    assert.ok(/amenity/.test(decodeURIComponent(r.request().postData())));
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(overpass) });
  });
  await ctx.route(/project-osrm\.org/, function (r) {
    calls.push('osrm');
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(osrm()) });
  });

  await page.goto(base);
  // ---- Home ----
  assert.ok(await page.isVisible('text=Hi, I\'m Buddy!'));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '0-welcome.png') });
  await page.fill('#f-vin', 'jn8as5mv4fw123456');
  await page.click('[data-act=decode]');
  await page.waitForSelector('text=Found it: 2015 Nissan Rogue SV');
  assert.strictEqual(await page.inputValue('#f-model'), 'Rogue');
  await page.waitForSelector('.gotchas >> text=Jatco CVT judder');
  await page.selectOption('#f-trans', 'cvt');
  await page.waitForSelector('.gcard:not(:has-text("possible"))');
  await page.fill('#f-asking', '14500');
  await page.press('#f-asking', 'Tab');
  await page.fill('#f-odo', '120000');
  await page.press('#f-odo', 'Tab');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '1-home.png'), fullPage: true });

  // ---- Before you go: seller questions + Scam Shield ----
  assert.ok(/message the seller/.test(await page.textContent('.hero .bubble')));
  await page.click('.journey [data-tab=prep]');
  assert.ok(await page.isVisible('.tabbar [data-tab=home].on'), 'home stays highlighted');
  assert.ok(await page.isVisible('[data-q=ask-nissan-cvt]'), 'model-specific question');
  assert.ok(await page.isVisible('[data-q=awd]') && await page.isVisible('[data-q=transfluid]'));
  assert.ok(!(await page.isVisible('[data-q=vin]')), 'VIN already known');
  var msg = await page.inputValue('#ask-msg');
  assert.ok(/your 2015 Nissan Rogue/.test(msg) && /Why are you selling/.test(msg) && /Sent with Appraiser Buddy/.test(msg), msg);
  await page.uncheck('[data-q=why] input');
  await page.uncheck('[data-act=ask-footer]');
  msg = await page.inputValue('#ask-msg');
  assert.ok(!/Why are you selling/.test(msg) && !/Sent with/.test(msg), msg);
  assert.ok(decodeURIComponent(await page.getAttribute('#ask-sms', 'href')).indexOf('CVT') > 0, 'sms link carries the message');
  await page.click('[data-act=ask-copy]');
  await page.waitForSelector('#toast >> text=Copied');
  await page.waitForSelector('[data-q=lien] .answer');
  await page.fill('[data-q=lien] .answer', 'Paid off last year');
  assert.ok(await page.isVisible('#risk-badge.good'));
  await page.fill('#listing', 'Hi, I am deployed overseas so a transport company will deliver to your door. Payment through eBay Motors protection. VIN JN8AS5MV4FW999999. 2015 Rogue, 95,000 km.');
  await page.waitForSelector('#risk-badge.bad');
  var flags = await page.textContent('#risk .flags');
  assert.ok(/ship/i.test(flags) && /buyer protection/.test(flags) && /JN8AS5MV4FW999999/.test(flags) && /odometer reads higher/.test(flags), flags);
  await page.fill('#ad-photo', 'https://example.com/car.jpg');
  await page.waitForSelector('#img-links >> text=Google Lens');
  await page.click('[data-chk=owner] [data-v="0"]');
  await page.waitForSelector('[data-chk=owner].is-issue');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '1b-prep.png'), fullPage: true });
  await page.click('.tabbar [data-tab=home]');
  assert.ok(/scam warning signs/.test(await page.textContent('.hero .bubble')));
  // Clear the scam text so the rest of the flow runs as a normal deal.
  await page.click('.journey [data-tab=prep]');
  await page.fill('#listing', '');
  await page.click('[data-chk=owner] [data-v="1"]');
  await page.waitForSelector('#risk-badge.good');

  // ---- Inspect (free: costs are locked) ----
  await page.click('.tabbar [data-tab=inspect]');
  await page.click('#row-records [data-v=ok]');
  await page.click('details[data-sec=tires] summary');
  await page.click('#row-tread [data-v=issue]');
  await page.click('#row-tread input[value=four]');
  await page.fill('#row-tread textarea', 'Inner edges at the wear bars');
  assert.ok(await page.isVisible('#row-tread .cost-row.locked'), 'cost locked on free');
  await page.click('details[data-sec=body] summary');
  await page.click('#row-rockers [data-v=issue]');
  var png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8Dwn4EIwMjAwMDAAAAmCwP/kwKTxwAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('#row-rockers input[type=file]', { name: 'rust.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('#row-rockers .thumb img[src^="blob:"]');
  if (SHOTS) { await page.locator('#row-tread').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, '2-inspect.png') }); }

  // ---- Drive ----
  await page.click('.tabbar [data-tab=drive]');
  assert.strictEqual(await page.locator('#row-cvt-pull').count(), 1, 'CVT cue present');
  assert.strictEqual(await page.locator('#row-clutch-slip').count(), 0, 'manual cue absent');
  await page.fill('#addr', '100 Queen St W, Toronto');
  await page.click('[data-act=plan]');
  await page.waitForSelector('a:has-text("Start in Google Maps")');
  var href = await page.getAttribute('a:has-text("Start in Google Maps")', 'href');
  assert.ok(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=43\.653200,-79\.383200&destination=43\.653200,-79\.383200&travelmode=driving&waypoints=43\.662000,-79\.380000%7C/.test(href), href);
  assert.strictEqual(href.split('%7C').length, 3, 'lot + highway entry + exit');
  assert.ok(/17 min/.test(await page.textContent('.route .stats')));
  var before = calls.filter(function (c) { return c === 'overpass'; }).length;
  await page.click('[data-act=gps]');
  await page.waitForSelector('a:has-text("Start in Google Maps")');
  assert.strictEqual(calls.filter(function (c) { return c === 'overpass'; }).length, before, 'anchor cache used');
  if (SHOTS) { await page.evaluate(function () { window.scrollTo(0, 0); }); await page.screenshot({ path: path.join(SHOTS, '3-drive.png') }); }
  await page.click('details[data-leg="2"] summary');
  await page.click('#row-g-nissan-cvt [data-v=issue]');
  await page.click('#row-bearing [data-v=issue]');

  // ---- Price ----
  await page.click('.tabbar [data-tab=price]');
  var rows = [['14000', '60000'], ['12000', '100000'], ['10000', '140000']];
  for (var i = 0; i < rows.length; i++) {
    await page.fill('[data-comp="' + i + '"] [data-comp-f=price]', rows[i][0]);
    await page.fill('[data-comp="' + i + '"] [data-comp-f=odo]', rows[i][1]);
  }
  await page.click('[data-act=add-comp]');
  await page.fill('[data-comp="3"] [data-comp-f=price]', '13100');
  await page.fill('[data-comp="3"] [data-comp-f=odo]', '80000');
  await page.waitForSelector('#market-card >> text=middle price of your 4 listings');
  assert.ok(await page.isVisible('#market-card .lock-btn'), 'fair price locked on free');

  // ---- Report (free) ----
  await page.click('.tabbar [data-tab=report]');
  assert.ok(/Walk away/.test(await page.textContent('.verdict')));
  assert.strictEqual(await page.locator('.findings li').count(), 4);
  assert.ok(await page.isVisible('text=Unlock my offer'));
  assert.strictEqual(await page.locator('#script').count(), 0, 'script hidden on free');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '4-report-free.png'), fullPage: true });

  // ---- Paywall (demo mode) ----
  await page.click('text=Unlock my offer');
  await page.waitForSelector('.sheet-card');
  assert.ok(await page.isVisible('text=No subscription, nothing renews'));
  if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, '5-paywall.png') }); }
  await page.click('[data-act=buy][data-kind=car]');
  await page.waitForSelector('#script');
  // Base is the market price (~11,000 at 120,000 km) because asking (14,500) is above it.
  var ladder = await page.textContent('.ladder');
  assert.ok(/Starting from the market price/.test(await page.textContent('.offer')), 'market base');
  assert.ok(/\$6,3\d\d|\$6,2\d\d|\$6,4\d\d/.test(ladder), ladder);
  assert.ok(/\$4,700–\$9,000/.test(await page.textContent('.total')));
  assert.ok(/Comparable cars are listed for around/.test(await page.inputValue('#script')));
  assert.ok(/Deal Pass \(demo\)/.test(await page.textContent('#pass-chip')));
  assert.ok(/Paid off last year/.test(await page.textContent('#seller-card')), 'seller answers in the report');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '6-report-paid.png'), fullPage: true });
  await page.click('.tabbar [data-tab=price]');
  assert.ok(/Priced above market/.test(await page.textContent('#market-card')));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '7-price.png'), fullPage: true });

  // ---- Persistence ----
  await page.reload();
  await page.click('.tabbar [data-tab=report]');
  assert.ok(/Walk away/.test(await page.textContent('.verdict')));
  await page.waitForSelector('#script');
  await page.click('.tabbar [data-tab=inspect]');
  await page.click('details[data-sec=body] summary');
  await page.waitForSelector('#row-rockers .thumb img[src^="blob:"]');

  // ---- Units ----
  await page.click('.tabbar [data-tab=home]');
  await page.click('.settings summary');
  await page.selectOption('#f-s-units', 'mi');
  await page.click('.tabbar [data-tab=drive]');
  assert.ok(/20–30 mph/.test(await page.textContent('details[data-leg="0"] .road')), 'mph conversion');

  // ---- Computer check with a simulated adapter (seller cleared codes yesterday) ----
  await page.goto(base + '?obdsim=cleared#inspect');
  await page.click('[data-act=scan]');
  await page.waitForSelector('#scan-card .tiles', { timeout: 15000 });
  var tiles = await page.textContent('#scan-card .tiles');
  assert.ok(/Off/.test(tiles) && /28 km ago/.test(tiles) && /Matches/.test(tiles) && /12\.6 V/.test(tiles), tiles);
  assert.ok(await page.isVisible('#scan-card >> text=Heads up!'));
  for (var id of ['obd-erased', 'obd-cleared', 'obd-ready', 'obd-cold', 'obd-dtc-P0301']) {
    assert.ok(await page.isVisible('#row-' + id + '.is-issue'), id);
  }
  assert.ok(await page.isVisible('#row-obd-vin.is-ok'));
  if (SHOTS) { await page.locator('#scan-card').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, '8-scan.png'), fullPage: true }); }
  await page.click('.tabbar [data-tab=report]');
  assert.ok(/Trouble codes were erased but the fault is still there/.test(await page.textContent('.findings')));
  assert.ok(/P0301 \(permanent\)/.test(await page.textContent('.findings')));
  // Survives a reload.
  await page.reload();
  await page.click('.tabbar [data-tab=inspect]');
  await page.waitForSelector('#scan-card .tiles');

  // ---- Pro (demo mode): your business on reports, flip math, garage ----
  await page.click('.tabbar [data-tab=home]');
  await page.click('.settings summary');
  await page.click('[data-act=clear-demo]');
  await page.click('#pass-chip');
  assert.ok(await page.isVisible('.pro-plan'));
  await page.click('.sheet [data-act=restore]');
  await page.waitForSelector('#restore-body >> text=once payments are connected');
  await page.click('[data-act=close-sheet]');
  await page.click('#pass-chip');
  await page.click('.pro-plan [data-act=buy]');
  await page.waitForSelector('#pass-chip:has-text("Pro (demo)")');
  await page.click('#biz-card summary');
  await page.fill('#f-b-name', 'North Star Inspections');
  await page.press('#f-b-name', 'Tab');
  await page.fill('#f-b-phone', '416-555-0100');
  await page.press('#f-b-phone', 'Tab');
  await page.setInputFiles('[data-act=biz-logo]', { name: 'logo.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('#biz-card img.biz-logo');
  await page.click('.tabbar [data-tab=report]');
  var brand = await page.textContent('#brand-card');
  assert.ok(/North Star Inspections/.test(brand) && /416-555-0100/.test(brand), brand);
  await page.fill('#f-c-client', 'Sam Lee');
  await page.press('#f-c-client', 'Tab');
  await page.fill('#f-c-resale', '17500');
  assert.ok(/Profit if you buy at/.test(await page.textContent('#flip-out')));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '11-report-pro.png'), fullPage: true });
  await page.click('.tabbar [data-tab=home]');
  await page.click('.settings summary');
  await page.click('[data-act=new]');
  await page.click('[data-act=tab][data-tab=garage]');
  assert.strictEqual(await page.locator('.g-car').count(), 2);
  await page.selectOption('.g-car:has-text("Rogue") select', 'offered');
  assert.ok(/Profit/.test(await page.textContent('.g-car:has-text("Rogue")')));
  var dl = page.waitForEvent('download');
  await page.click('[data-act=csv]');
  var file = await (await dl).path();
  var rows = fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '').split('\r\n');
  assert.strictEqual(rows.length, 3);
  assert.ok(/^Car,VIN,Year/.test(rows[0]));
  var rogue = rows.filter(function (r) { return /Rogue/.test(r); })[0];
  assert.ok(/JN8AS5MV4FW123456/.test(rogue) && /Offer made/.test(rogue) && /17500/.test(rogue), rogue);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '12-garage.png'), fullPage: true });
  await page.click('.g-car:has-text("Rogue") [data-act=open-car]');
  assert.ok(/Rogue/.test(await page.textContent('#pick option:checked')));

  // ---- Real purchase tokens (signed) on a fresh page with payments configured ----
  var kp = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  var pub = await webcrypto.subtle.exportKey('jwk', kp.publicKey);
  var ctx2 = await browser.newContext({ viewport: { width: 400, height: 860 } });
  ctx2._cfgRoute = function (r) {
    r.fulfill({ contentType: 'text/javascript', body: 'window.AB_CONFIG=' + JSON.stringify({ prices: { car: '$7.99', hunt: '$14.99', pro: '$12.99/mo' },
      checkout: { car: 'https://buy.stripe.com/test_car', hunt: 'https://buy.stripe.com/test_hunt', pro: '' }, publicKeyJwk: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y }, partners: {}, server: 'https://srv.test' }) + ';' });
  };
  await ctx2.route(/js\/config\.js/, ctx2._cfgRoute);
  var restoreAsked = [];
  await ctx2.route(/srv\.test\/restore/, function (r) {
    restoreAsked.push(JSON.parse(r.request().postData()));
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
  });
  var p2 = await ctx2.newPage();
  p2.on('pageerror', function (e) { errors.push(e.message); });
  async function token(payload, key) {
    var head = Buffer.from(JSON.stringify(payload)).toString('base64url');
    var sig = await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(head));
    return head + '.' + Buffer.from(sig).toString('base64url');
  }
  var other = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  await p2.goto(base + '#unlock=' + await token({ kind: 'hunt', sid: 'cs_fake', exp: Date.now() + 864e5 }, other.privateKey));
  await p2.waitForSelector('#toast:has-text("isn\'t valid")');
  assert.ok(/Free/.test(await p2.textContent('#pass-chip')), 'forged token rejected');
  // Paywall in paid mode links to Stripe with the car id, and has no demo note.
  await p2.click('#pass-chip');
  assert.strictEqual(await p2.locator('.demo-note').count(), 0);
  var nav = new Promise(function (res) { p2.route('https://buy.stripe.com/**', function (r) { res(r.request().url()); r.abort(); }); });
  await p2.click('[data-act=buy][data-kind=hunt]');
  var stripeUrl = await nav;
  assert.ok(/^https:\/\/buy\.stripe\.com\/test_hunt\?client_reference_id=[a-z0-9]+$/.test(stripeUrl), stripeUrl);
  await p2.goto(base + '#unlock=' + await token({ kind: 'hunt', sid: 'cs_real', exp: Date.now() + 30 * 864e5 }, kp.privateKey));
  await p2.waitForSelector('#toast:has-text("Your Car Hunt Pass is active")');
  assert.ok(/Hunt Pass/.test(await p2.textContent('#pass-chip')));
  assert.ok(!/unlock=/.test(p2.url()), 'token removed from the address bar');

  // Restore by email (the server is mocked here; tools/test.js runs the real worker).
  await p2.click('.tabbar [data-tab=home]');
  await p2.click('#passes-card summary');
  assert.ok(/Car Hunt Pass/.test(await p2.textContent('.pass-list')) && /days? left/.test(await p2.textContent('.pass-list')));
  await p2.click('#passes-card [data-act=restore]');
  await p2.fill('#restore-email', 'Pat@Example.com');
  await p2.click('[data-act=restore-send]');
  await p2.waitForSelector('#restore-body >> text=Check your email');
  assert.deepStrictEqual(restoreAsked, [{ email: 'pat@example.com' }]);
  await p2.click('[data-act=close-sheet]');
  // Move to another phone: the transfer link carries the signed pass.
  var transferLink = await p2.evaluate(function () { return AB.pass.transferLink(location.href); });
  assert.ok(/#unlock=[\w-]+\.[\w-]+$/.test(transferLink), transferLink);
  await p2.click('#passes-card [data-act=transfer]');
  await p2.waitForSelector('#toast:has-text("Open it on the other phone")');
  var ctx6 = await browser.newContext({ viewport: { width: 400, height: 860 } });
  await ctx6.route(/js\/config\.js/, function (r) { ctx2._cfgRoute(r); });
  var p6 = await ctx6.newPage();
  p6.on('pageerror', function (e) { errors.push(e.message); });
  // A Deal Pass bought on another phone, for a car that isn't saved here.
  await p6.goto(base + '#unlock=' + await token({ kind: 'car', sid: 'cs_deal', car: 'car-on-old-phone' }, kp.privateKey));
  await p6.waitForSelector('#moved-pass');
  assert.ok(/Free/.test(await p6.textContent('#pass-chip')));
  await p6.click('[data-act=attach-pass]');
  await p6.waitForSelector('#pass-chip:has-text("Deal Pass")');
  assert.strictEqual(await p6.locator('#moved-pass').count(), 0);
  await p6.goto(transferLink.replace(/^[^#]+/, base));
  await p6.waitForSelector('#toast:has-text("Car Hunt Pass is active")');
  await p6.click('#passes-card summary');
  var pl = await p6.textContent('.pass-list');
  assert.ok(/Deal Pass/.test(pl) && /Car Hunt Pass/.test(pl), pl);
  await ctx6.close();
  await ctx2.close();

  // ---- Import the ad: link (through the listing reader), screenshots (read on the phone), Android share ----
  var cfg3 = { prices: { car: '$7.99', hunt: '$14.99', pro: '$12.99/mo' }, checkout: { car: '', hunt: '', pro: '' }, publicKeyJwk: null, partners: {},
    listingProxy: 'https://reader.test/listing',
    ocr: { script: base + 'ocr-lib/tesseract.js/dist/tesseract.min.js', workerPath: base + 'ocr-lib/tesseract.js/dist/worker.min.js', corePath: base + 'ocr-lib/tesseract.js-core', langPath: base + 'ocr-lib/@tesseract.js-data/eng/4.0.0_best_int' } };
  var ctx3 = await browser.newContext({ viewport: { width: 400, height: 860 }, serviceWorkers: 'block' });
  await ctx3.route(/js\/config\.js/, function (r) { r.fulfill({ contentType: 'text/javascript', body: 'window.AB_CONFIG=' + JSON.stringify(cfg3) + ';' }); });
  var asked = [];
  await ctx3.route(/reader\.test/, function (r) {
    asked.push(new URL(r.request().url()).searchParams.get('url'));
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ url: asked[asked.length - 1], status: 200, html: fs.readFileSync(path.join(__dirname, 'fixtures', 'listing-jsonld.html'), 'utf8') }) });
  });
  await ctx3.route(/vpic\.nhtsa\.dot\.gov/, function (r) {
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ Results: [{ ModelYear: '2016', Make: 'HONDA', Model: 'Civic', Trim: 'EX', DisplacementL: '2.0', TransmissionStyle: 'Continuously Variable Transmission (CVT)', DriveType: 'FWD/Front-Wheel Drive', FuelTypePrimary: 'Gasoline', ErrorCode: '0' }] }) });
  });
  var p3 = await ctx3.newPage();
  p3.on('pageerror', function (e) { errors.push(e.message); });
  await p3.goto(base);
  await p3.click('[data-act=go-import]');
  await p3.fill('#ad-url', 'https://www.kijiji.ca/v-cars-trucks/city-of-toronto/2016-honda-civic-ex/1712345678');
  await p3.click('[data-act=import-link]');
  await p3.waitForSelector('.imp-list');
  assert.deepStrictEqual(asked, ['https://www.kijiji.ca/v-cars-trucks/city-of-toronto/2016-honda-civic-ex/1712345678']);
  var il = await p3.textContent('.imp-list');
  ['Civic', '$13,900', '98,500 km', 'CVT', '2HGFC2F59GH123456'].forEach(function (x) { assert.ok(il.indexOf(x) >= 0, x + ' in ' + il); });
  assert.ok(/From Kijiji/.test(await p3.textContent('#import-card')));
  if (SHOTS) await p3.screenshot({ path: path.join(SHOTS, '9-import-link.png'), fullPage: true });
  await p3.click('[data-act=import-apply]');
  await p3.waitForSelector('text=Found it: 2016 Honda Civic');
  var car = await p3.evaluate(function () { return window.__ab.cur; });
  assert.deepStrictEqual([car.vehicle.asking, car.vehicle.odo, car.vehicle.trans, car.vehicle.vin], [13900, 98500, 'cvt', '2HGFC2F59GH123456']);
  assert.ok(/One owner/.test(car.prep.listing), 'ad text goes to the Scam Shield');
  assert.strictEqual(car.prep.photo, 'https://www.kijiji.ca/photos/civic-1.jpg');
  await p3.click('.journey [data-tab=prep]');
  assert.ok(/open the ad/.test(await p3.textContent('#import-card')));

  if (OCR_LIB) {
    // A dark-mode phone screenshot of an ad (made up here), read by the real Tesseract in the browser.
    var shotPage = await ctx3.newPage();
    await shotPage.setViewportSize({ width: 390, height: 700 });
    await shotPage.setContent('<body style="margin:0;background:#18191a;color:#e4e6eb;font:17px Arial,sans-serif;padding:24px">' +
      '<div style="height:220px;background:#333;border-radius:8px;margin-bottom:18px"></div>' +
      '<div style="font-size:24px;font-weight:bold">2014 Mazda 3 GS Sport</div><div style="font-size:22px;margin:8px 0 16px">$6,500</div>' +
      '<div>Listed 2 days ago in Ottawa, ON</div><h3 style="margin-top:22px">About this vehicle</h3>' +
      '<div style="line-height:2">Driven 142,000 km<br>Manual transmission<br>Exterior colour: Red<br>Fuel type: Gasoline</div></body>');
    var shot = await shotPage.screenshot();
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'fake-ad-screenshot.png'), shot);
    await shotPage.close();
    await p3.click('.tabbar [data-tab=home]');
    await p3.click('.settings summary');
    await p3.click('[data-act=new]');
    await p3.click('[data-act=go-import]');
    await p3.setInputFiles('[data-act=import-shots]', { name: 'ad.png', mimeType: 'image/png', buffer: shot });
    await p3.waitForSelector('#imp-msg');
    await p3.waitForSelector('.imp-list', { timeout: 120000 });
    var ol = await p3.textContent('.imp-list');
    ['2014', 'Mazda', 'GS Sport', '$6,500', '142,000 km', 'Manual'].forEach(function (x) { assert.ok(ol.indexOf(x) >= 0, x + ' in ' + ol); });
    if (SHOTS) await p3.screenshot({ path: path.join(SHOTS, '10-import-shots.png'), fullPage: true });
    await p3.click('[data-act=import-apply]');
    await p3.click('.tabbar [data-tab=home]');
    assert.ok(/2014 Mazda 3/.test(await p3.textContent('#pick')));
  } else console.log('(screenshot reading skipped: set OCR_LIB to test it)');
  await ctx3.close();

  // ---- Price tracking: the app re-reads a saved ad and warns when its price changes or the ad goes away ----
  var adPrice = 11900, adGone = false, adUrl = 'https://www.autotrader.ca/offers/mazda-mazda3-gs-cat_test-1';
  var ctx7 = await browser.newContext({ viewport: { width: 400, height: 860 }, serviceWorkers: 'block' });
  await ctx7.route(/js\/config\.js/, function (r) { r.fulfill({ contentType: 'text/javascript', body: 'window.AB_CONFIG=' + JSON.stringify(cfg3) + ';' }); });
  await ctx7.route(/reader\.test/, function (r) {
    var h = { 'access-control-allow-origin': '*' };
    if (adGone) return r.fulfill({ status: 502, contentType: 'application/json', headers: h, body: JSON.stringify({ error: 'The site said 404' }) });
    var html = fs.readFileSync(path.join(__dirname, 'fixtures', 'listing-nextdata.html'), 'utf8').replace(/11900/g, String(adPrice)).replace(/11,900/g, adPrice.toLocaleString('en-US'));
    r.fulfill({ contentType: 'application/json', headers: h, body: JSON.stringify({ url: adUrl, status: 200, html: html }) });
  });
  await ctx7.route(/vpic\.nhtsa\.dot\.gov/, function (r) { r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ Results: [{ ModelYear: '2016', Make: 'MAZDA', Model: 'Mazda3', ErrorCode: '0' }] }) }); });
  var p7 = await ctx7.newPage();
  p7.on('pageerror', function (e) { errors.push(e.message); });
  await p7.goto(base);
  await p7.click('[data-act=go-import]');
  await p7.fill('#ad-url', adUrl + '?utm_source=android-share&utm_campaign=share&utm_medium=copy');
  await p7.click('[data-act=import-link]');
  await p7.waitForSelector('.imp-list');
  assert.ok(/own price check: similar cars list for about \$12,800/.test(await p7.textContent('#import-card')));
  await p7.click('[data-act=import-apply]');
  var stored = function () { return p7.evaluate(function () { var l = JSON.parse(localStorage.getItem('ab.appraisals')); return l[0]; }); };
  assert.strictEqual((await stored()).vehicle.asking, 11900);
  // A day later the dealer raises the price: on the next open the app notices.
  adPrice = 12400;
  await p7.evaluate(function () { var l = JSON.parse(localStorage.getItem('ab.appraisals')); l[0].ad.checked = Date.now() - 7 * 3600000; localStorage.setItem('ab.appraisals', JSON.stringify(l)); });
  await p7.reload();
  await p7.waitForSelector('#price-alert.up', { timeout: 8000 });
  var al = await p7.textContent('#price-alert');
  ['Price went up $500', '$12,400', 'up from $11,900', 'updated your asking price', 'It was listed at $11,900'].forEach(function (x) { assert.ok(al.indexOf(x) >= 0, x + ' in ' + al); });
  assert.strictEqual((await stored()).vehicle.asking, 12400);
  if (SHOTS) await p7.screenshot({ path: path.join(SHOTS, '13-price-up.png') });
  await p7.click('.tabbar [data-tab=price]');
  var ph = await p7.textContent('#price-history');
  ['$11,900', '$12,400', '+$500', 'Use that as your opening'].forEach(function (x) { assert.ok(ph.indexOf(x) >= 0, x + ' in ' + ph); });
  // Check now: a drop.
  adPrice = 11500;
  await p7.click('[data-act=price-check]');
  await p7.click('.tabbar [data-tab=home]');
  await p7.waitForSelector('#price-alert.down');
  assert.ok(/Price dropped \$900/.test(await p7.textContent('#price-alert')));
  await p7.click('[data-act=price-seen]');
  assert.strictEqual(await p7.$('#price-alert'), null);
  await p7.goto(base + '#garage'); await p7.reload();
  assert.ok((await p7.textContent('.garage')).indexOf('↓ $400') >= 0, 'garage shows the drop since the first price');
  // The ad comes down (often: sold).
  adGone = true;
  await p7.click('.tabbar [data-tab=price]');
  await p7.click('[data-act=price-check]');
  await p7.click('.tabbar [data-tab=home]');
  await p7.waitForSelector('#price-alert.gone');
  assert.ok(/ad is gone/.test(await p7.textContent('#price-alert')));
  await ctx7.close();

  // ---- Opening the app contacts nobody else, and the font comes with it ----
  var ctxF = await browser.newContext(), pF = await ctxF.newPage(), outside = [];
  ctxF.on('request', function (r) { if (/^http/.test(r.url()) && r.url().indexOf(new URL(base).origin) !== 0) outside.push(r.url()); });
  await pF.goto(base, { waitUntil: 'networkidle' });
  assert.deepStrictEqual(outside, []);
  assert.deepStrictEqual(await pF.evaluate(function () { return document.fonts.ready.then(function () { return Array.from(document.fonts).filter(function (f) { return f.status === 'loaded'; }).map(function (f) { return f.family.replace(/"/g, ''); }); }); }), ['Plus Jakarta Sans']);
  await ctxF.close();

  // ---- All-in price and the shortlist ----
  var ctx8 = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 });
  var p8 = await ctx8.newPage();
  p8.on('pageerror', function (e) { errors.push(e.message); });
  await p8.goto(base);
  await p8.evaluate(function () {
    var car = function (id, year, make, model, asking, odo, deal, extra) {
      var c = { id: id, created: 1, updated: 1, vehicle: { year: year, make: make, model: model, asking: asking, odo: odo, trans: 'manual', transKnown: true, fuel: 'gas', drive: 'fwd' }, state: {}, photos: {}, deal: deal };
      for (var k in extra) c[k] = extra[k]; return c;
    };
    localStorage.setItem('ab.appraisals', JSON.stringify([
      car('a', 2015, 'MITSUBISHI', 'Lancer', 5998, 179352, { seller: 'dealer', cert: 'no', certCost: 999 }),
      car('b', 2015, 'FORD', 'Focus', 5990, 154019, { seller: 'dealer', cert: 'yes' }, { ad: { url: 'https://www.autotrader.ca/offers/x', prices: [] } }),
      car('c', 2013, 'HYUNDAI', 'Elantra', 5200, 123500, { seller: 'private', cert: 'yes' }, { ad: { url: 'https://www.autotrader.ca/offers/y', gone: Date.now(), prices: [] } }),
      car('d', 2014, 'KIA', 'Soul', null, null, null),
      car('e', 2010, 'SUBARU', 'Impreza', 9000, 250000, null, { prep: { listing: 'Sold as is. Safety package $799. Buy report Seller Dealer' }, status: 'passed' })]));
    localStorage.setItem('ab.current', 'a');
  });
  await p8.reload();
  assert.ok(/Really costs about \$7,967/.test(await p8.textContent('.allin-line')), await p8.textContent('.allin-line'));
  await p8.click('.allin-line');
  var ai = await p8.textContent('#allin-out');
  ['$7,967', 'Certification package', '$999', 'Sales tax (13%)', '$910'].forEach(function (x) { assert.ok(ai.indexOf(x) >= 0, x + ' in ' + ai); });
  await p8.fill('#f-d-fees', '400');
  assert.ok(/\$8,419/.test(await p8.textContent('#allin-out')), 'updates while typing');
  await p8.fill('#f-d-fees', '');
  await p8.selectOption('#f-d-seller', 'private');
  await p8.fill('#f-d-wholesale', '7000');
  assert.ok(/on the wholesale value/.test(await p8.textContent('#allin-out')));
  await p8.selectOption('#f-d-seller', 'dealer');
  assert.ok(/\$7,967/.test(await p8.textContent('#allin-out')));
  if (SHOTS) await p8.screenshot({ path: path.join(SHOTS, '14-allin.png'), fullPage: true });
  await p8.goto(base + '#garage'); await p8.reload();
  var names = function () { return p8.$$eval('.g-car', function (l) { return l.map(function (x) { return x.dataset.car; }).join(); }); };
  assert.strictEqual(await names(), 'b,a,c,d,e');
  assert.ok(/\$11,133/.test(await p8.textContent('.g-car[data-car=e]')), 'an older import gets its fees from the saved ad text');
  assert.ok(/Ad is gone/.test(await p8.textContent('.g-car[data-car=c]')));
  assert.ok(/Add the asking price/.test(await p8.textContent('.g-car[data-car=d]')));
  await p8.fill('#f-s-budget', '7500'); await p8.press('#f-s-budget', 'Tab');
  assert.ok(/\$467 over budget/.test(await p8.textContent('.g-car[data-car=a]')), await p8.textContent('.g-car[data-car=a]'));
  if (SHOTS) await p8.screenshot({ path: path.join(SHOTS, '15-shortlist.png'), fullPage: true });
  await p8.click('.g-car[data-car=b] [data-act=rule-out]');
  assert.ok((await names()).indexOf('a,') === 0, 'a ruled-out car drops');
  await p8.click('.g-car[data-car=b] [data-act=rule-out]');
  assert.ok((await names()).indexOf('b,') === 0, 'and can be put back');
  await ctx8.close();

  // ---- FAQ: what to bring, ticks saved with the car ----
  var ctxQ = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 }), pQ = await ctxQ.newPage();
  pQ.on('pageerror', function (e) { errors.push(e.message); });
  await pQ.goto(base);
  await pQ.click('#faq-card > summary');
  assert.ok(/What should I bring/.test(await pQ.textContent('#faq-card')));
  assert.strictEqual(await pQ.locator('#faq-card > details').count(), 10);
  await pQ.click('#faq-cancel summary');
  assert.ok(/no cooling-off period/.test(await pQ.innerText('#faq-cancel')));
  if (SHOTS) await pQ.screenshot({ path: path.join(SHOTS, '18-faq-answers.png') });
  await pQ.click('#faq-card summary:has-text("What should I bring")');
  await pQ.check('#faq-card input[value=tape]');
  if (SHOTS) await (await pQ.$('#faq-card')).screenshot({ path: path.join(SHOTS, '17-faq.png') });
  await pQ.reload(); await pQ.click('#faq-card > summary');
  await pQ.click('#faq-card summary:has-text("What should I bring")');
  assert.ok(await pQ.isChecked('#faq-card input[value=tape]') && !(await pQ.isChecked('#faq-card input[value=licence]')));
  await ctxQ.close();

  // ---- Backup on one phone, restore on another ----
  // The first page holds a full check (route, scan, comps, ad): add a photo, save, and open it elsewhere.
  page.on('dialog', function () {});
  await page.click('.tabbar [data-tab=inspect]');
  await page.evaluate(function () { document.querySelectorAll('details.sec').forEach(function (d) { d.open = true; }); });
  await page.setInputFiles('.photos input[data-act=photo] >> nth=0', path.join(__dirname, '..', 'icons', 'icon-192.png'));
  await page.waitForSelector('.thumb img[src^="blob:"]', { state: 'attached' });
  await page.click('.tabbar [data-tab=home]');
  var openCardIf = async function (p) { if (!(await p.isVisible('[data-act=backup-save]'))) await p.click('#backup-card summary'); };
  await openCardIf(page);
  var bdl = page.waitForEvent('download');
  await page.click('[data-act=backup-save]');
  var bfile = await bdl, bpath = await bfile.path();
  assert.ok(/^appraiser-buddy-backup-\d{4}-\d\d-\d\d\.json$/.test(bfile.suggestedFilename()));
  await page.waitForSelector('#backup-when >> text=up to date');
  var bjson = JSON.parse(fs.readFileSync(bpath, 'utf8'));
  assert.ok(Object.keys(bjson.photos).length >= 1 && !/ab\.passes|token/.test(Object.keys(bjson).join()), 'photos in, passes out');
  var before = await page.evaluate(function () { return JSON.parse(localStorage.getItem('ab.appraisals')); });
  var restoreOn = async function (file) {
    var c = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 }), p = await c.newPage();
    p.on('pageerror', function (e) { errors.push(e.message); });
    p.on('dialog', function (d) { d.accept(); });
    await p.goto(base); await openCardIf(p);
    if (typeof file === 'string') file = { name: 'backup.txt', mimeType: 'text/plain', buffer: Buffer.from(file) };
    await p.setInputFiles('[data-act=backup-open]', file);
    await p.waitForSelector('#toast >> text=/added|Couldn/');
    return { c: c, p: p, toast: await p.textContent('#toast') };
  };
  var r9 = await restoreOn(fs.readFileSync(bpath, 'utf8'));
  assert.ok(/added, 0 updated/.test(r9.toast), r9.toast);
  var after = await r9.p.evaluate(function () { return JSON.parse(localStorage.getItem('ab.appraisals')); });
  assert.deepStrictEqual(after, before.filter(function (c) { return bjson.cars.some(function (b) { return b.id === c.id; }); }), 'every car comes back the same');
  var withPhoto = after.filter(function (c) { return Object.keys(c.photos).some(function (k) { return c.photos[k].length; }); })[0];
  await r9.p.evaluate(function (id) { localStorage.setItem('ab.current', id); }, withPhoto.id);
  await r9.p.goto(base + '#inspect'); await r9.p.reload();
  await r9.p.waitForFunction(function () { return Array.prototype.some.call(document.querySelectorAll('.thumb img'), function (i) { return i.naturalWidth > 0; }); });
  if (SHOTS) { await r9.p.goto(base + '#home'); await r9.p.reload(); await openCardIf(r9.p); await (await r9.p.$('#backup-card')).screenshot({ path: path.join(SHOTS, '16-backup.png') }); }
  await openCardIf.call(null, (await r9.p.goto(base + '#home'), await r9.p.reload(), r9.p));
  await r9.p.setInputFiles('[data-act=backup-open]', bpath);
  await r9.p.waitForSelector('#toast >> text=/0 added, 0 updated, \\d+ already/');
  await r9.p.setInputFiles('[data-act=backup-open]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app"') });
  await r9.p.waitForSelector('#toast >> text=complete backup');
  await r9.c.close();
  // A hostile file: script in every text value must never run, on any screen.
  var evil = '"><img src=x onerror="window.__pwn=1">';
  var taint = function (v, k) {
    if (typeof v === 'string') return /^(id|url|image|trans|fuel|drive|status|issue)$/.test(k) ? v : v + evil;
    if (typeof v === 'number') return /^(updated|created)$/.test(k) ? v : v + evil;
    if (Array.isArray(v)) return v.map(function (x) { return taint(x, k); });
    if (v && typeof v === 'object') { var o = {}; for (var q in v) o[q] = q === 'photos' ? v[q] : taint(v[q], q); return o; }
    return v;
  };
  var rich = Object.assign({}, bjson, { cars: bjson.cars.map(function (c) { return taint(c, ''); }), settings: taint(bjson.settings, '') });
  var r10 = await restoreOn(JSON.stringify(rich));
  assert.ok(/added/.test(r10.toast), r10.toast);
  for (var bc of rich.cars) {
    await r10.p.evaluate(function (id) { localStorage.setItem('ab.current', id); }, bc.id);
    for (var tb of ['home', 'prep', 'inspect', 'drive', 'price', 'report', 'garage']) {
      await r10.p.goto(base + '#' + tb); await r10.p.reload();
      await r10.p.evaluate(function () { document.querySelectorAll('details').forEach(function (d) { d.open = true; }); });
      assert.strictEqual(await r10.p.$('img[onerror]'), null, 'injected markup on ' + tb);
    }
  }
  assert.strictEqual(await r10.p.evaluate(function () { return window.__pwn; }), undefined);
  await r10.c.close();

  // "Share to Appraiser Buddy" from another app goes through the service worker.
  var ctx4 = await browser.newContext({ viewport: { width: 400, height: 860 } });
  var p4 = await ctx4.newPage();
  p4.on('pageerror', function (e) { errors.push(e.message); });
  await p4.goto(base);
  await p4.evaluate(function () { return navigator.serviceWorker.ready; });
  await p4.reload();
  await p4.waitForFunction(function () { return !!navigator.serviceWorker.controller; });
  var landed = await p4.evaluate(function () {
    var fd = new FormData();
    fd.append('title', '2012 Toyota Corolla CE');
    fd.append('text', '2012 Toyota Corolla CE · $5,200 · 160,000 km');
    fd.append('url', 'https://www.facebook.com/marketplace/item/123456789/');
    return fetch('share', { method: 'POST', body: fd }).then(function (r) { return caches.has('ab-share').then(function (h) { return h || JSON.stringify([r.status, r.redirected, r.url, !!navigator.serviceWorker.controller]); }); });
  });
  assert.strictEqual(landed, true, 'service worker kept the shared ad: ' + landed);
  await p4.goto(base + '?share=1#prep');
  await p4.waitForSelector('.imp-list');
  var sl = await p4.textContent('#import-card');
  ['Corolla', '$5,200', '160,000 km', 'logged in'].forEach(function (x) { assert.ok(sl.indexOf(x) >= 0, x + ' in ' + sl); });
  assert.ok(!/share=1/.test(p4.url()), 'share flag removed');
  assert.strictEqual(await p4.evaluate(function () { return caches.has('ab-share'); }), false, 'shared data cleaned up');
  // Public problems pages load as themselves even with the app's service worker active, and their button starts a check.
  await p4.goto(base + 'problems/nissan/rogue/');
  assert.ok(/Used Nissan Rogue problems by year/.test(await p4.textContent('h1')), 'problems page, not the app');
  assert.ok(await p4.evaluate(function () { return !!navigator.serviceWorker.controller; }), 'service worker is active');
  if (SHOTS) await p4.screenshot({ path: path.join(SHOTS, '13-problems-page.png'), fullPage: true });
  await p4.click('.cta >> nth=0 >> a');
  await p4.waitForSelector('.hero >> text=What year is it?');
  assert.strictEqual(await p4.evaluate(function () { return document.activeElement.id; }), 'f-year');
  await p4.fill('#f-year', '2015');
  await p4.press('#f-year', 'Tab');
  await p4.waitForSelector('.gotchas >> text=Jatco CVT judder');
  assert.strictEqual(await p4.inputValue('#f-make'), 'Nissan');
  assert.strictEqual(await p4.inputValue('#f-model'), 'Rogue');
  assert.ok(!/make=/.test(p4.url()), 'link parameters removed');
  await p4.goto(base + 'problems/');
  assert.ok(await p4.locator('.makes a').count() > 20);
  await p4.click('.makes a:has-text("Jeep")');
  await p4.click('.models a:has-text("Grand Cherokee")');
  assert.ok(!/Tigershark/.test(await p4.textContent('main')));
  await ctx4.close();

  assert.deepStrictEqual(errors, []);
  console.log('e2e ok; calls:', calls.join(','));
  await browser.close();
  server.close();
})().catch(function (e) { console.error('E2E FAIL', e); process.exit(1); });
