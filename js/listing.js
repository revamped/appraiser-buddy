/*
 * Listing import: turn an ad (its web page, its link, its text, or the text read from screenshots)
 * into car details.
 *
 *   site(url)              -> { id, name, fetchable, note } for the marketplace the link points to
 *   fromText(text)         -> { year, make, model, trim, price, mileage, mileageUnit, vin, trans, fuel, drive, disp, color }
 *   fromUrl(url)           -> the same, read from the link itself (many sites put "2015-nissan-rogue-sv" in it)
 *   parseHtml(html, url)   -> the same plus { title, text, image, url }, from schema.org data, Open Graph tags and the page text
 *   changes(vehicle, found, units) -> [{ field, label, value, show, current, pick }] what the ad would fill or change
 *
 * Pure functions, tested in Node. Nothing here touches the network.
 */
(function (root) {
  var SH = (typeof module !== 'undefined' && module.exports) ? require('./shield.js') : root.AB.shield;

  // name -> canonical make (as the VIN decoder spells it); longer aliases first so "land rover" beats "rover".
  var MAKES = {
    'alfa romeo': 'ALFA ROMEO', 'aston martin': 'ASTON MARTIN', 'land rover': 'LAND ROVER', 'mercedes-benz': 'MERCEDES-BENZ',
    'mercedes benz': 'MERCEDES-BENZ', mercedes: 'MERCEDES-BENZ', 'range rover': 'LAND ROVER',
    acura: 'ACURA', audi: 'AUDI', bmw: 'BMW', buick: 'BUICK', cadillac: 'CADILLAC', chevrolet: 'CHEVROLET', chevy: 'CHEVROLET',
    chrysler: 'CHRYSLER', dodge: 'DODGE', fiat: 'FIAT', ford: 'FORD', genesis: 'GENESIS', gmc: 'GMC', honda: 'HONDA',
    hyundai: 'HYUNDAI', infiniti: 'INFINITI', jaguar: 'JAGUAR', jeep: 'JEEP', kia: 'KIA', lexus: 'LEXUS', lincoln: 'LINCOLN',
    mazda: 'MAZDA', mini: 'MINI', mitsubishi: 'MITSUBISHI', nissan: 'NISSAN', polestar: 'POLESTAR', pontiac: 'PONTIAC',
    porsche: 'PORSCHE', ram: 'RAM', rivian: 'RIVIAN', saturn: 'SATURN', scion: 'SCION', smart: 'SMART', subaru: 'SUBARU',
    suzuki: 'SUZUKI', tesla: 'TESLA', toyota: 'TOYOTA', volkswagen: 'VOLKSWAGEN', vw: 'VOLKSWAGEN', volvo: 'VOLVO'
  };
  // Models with a space in the name (the rest are one word, like CR-V, F-150 or RAV4).
  var TWO_WORD = /^(grand (?:cherokee|caravan|vitara|marquis)|santa (?:fe|cruz)|model [3sxy]|range rover|town (?:&|and) country|crown victoria|transit connect|land cruiser|ioniq [56]|niro ev|kona electric|soul ev|e-tron gt|id\.? ?4|cx-\d+|mx-\d+|wrangler unlimited|sierra \d{4}|silverado \d{4}|ram \d{4}|f-?\d{3}|e-?pace|f-?pace)\b/i;
  var STOP = /^(for|sale|in|at|with|and|only|low|km|kms|mi|miles|price|obo|cash|clean|certified|safety|one|owner|used|great|mint|good|condition|loaded|asking|negotiable|city|of|cars|trucks|v|a|the|ad|listing|item|marketplace|detail|details|vehicle|vehicles|ontario|quebec|toronto|manual|automatic|auto|transmission|\d+-?speed|speed)$/i;
  var MAKE_RE = new RegExp('\\b(' + Object.keys(MAKES).sort(function (a, b) { return b.length - a.length; }).map(function (k) { return k.replace(/[-.]/g, '[- ]?'); }).join('|') + ')\\b', 'i');

  function titleCase(s) {
    return String(s).toLowerCase().replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(Awd|Fwd|Rwd|4wd|Ex|Lx|Se|Sel|Le|Xle|Sv|Sl|Gt|Gti|Rs|Ss|Lt|Ltz|Xlt|Sxt|Gls|Dx|Si|Crv|Cx|Mx|Ev|Phev|Tdi|Hse|Se-r|Srt|Trd|Amg|Xse|Gsx|Ltd)\b/g, function (m) { return m.toUpperCase(); })
      .replace(/\b(Cr-v|Hr-v|Br-v|Cx-\d+|Mx-\d+|Rav4|Gx|Rx|Nx|Is|Es)\b/gi, function (m) { return m.toUpperCase(); });
  }
  function entities(s) {
    return String(s || '').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
      .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  }
  function num(s) { var n = parseFloat(String(s).replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; }

  // ---------- which site ----------
  var SITES = [
    [/(^|\.)facebook\.com$|(^|\.)fb\.com$/, 'facebook', 'Facebook Marketplace', false, 'Facebook only shows listings to people who are logged in, so the link can\'t be read. Take screenshots of the ad instead.'],
    [/(^|\.)kijiji\.ca$/, 'kijiji', 'Kijiji', true],
    [/(^|\.)autotrader\.(ca|com)$/, 'autotrader', 'AutoTrader', true],
    [/(^|\.)cargurus\.(ca|com)$/, 'cargurus', 'CarGurus', true],
    [/(^|\.)craigslist\.org$/, 'craigslist', 'Craigslist', true],
    [/(^|\.)cars\.com$/, 'carscom', 'Cars.com', true],
    [/(^|\.)carpages\.ca$/, 'carpages', 'Carpages', true],
    [/(^|\.)clutch\.ca$/, 'clutch', 'Clutch', true],
    [/(^|\.)carvana\.com$/, 'carvana', 'Carvana', true],
    [/(^|\.)offerup\.com$/, 'offerup', 'OfferUp', true]
  ];
  function site(url) {
    var host;
    try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return null; }
    for (var i = 0; i < SITES.length; i++) {
      if (SITES[i][0].test(host)) return { id: SITES[i][1], name: SITES[i][2], fetchable: SITES[i][3], note: SITES[i][4] || null, host: host };
    }
    return { id: 'other', name: host.replace(/^www\./, ''), fetchable: true, note: null, host: host };
  }
  function isUrl(s) { return /^https?:\/\/[^\s]+$/i.test(String(s || '').trim()); }
  function firstUrl(s) { var m = String(s || '').match(/https?:\/\/[^\s<>"']+/i); return m ? m[0].replace(/[).,]+$/, '') : null; }

  // ---------- text ----------
  function fromText(text, opts) {
    opts = opts || {};
    var t = String(text || '').replace(/\u00a0/g, ' '), out = {};
    var p = SH.parseListing(t);
    // Year + make + model ("2015 Nissan Rogue SV AWD"), the usual ad title.
    var ymm = new RegExp('\\b(19[89]\\d|20[0-4]\\d)\\s+' + MAKE_RE.source + '\\s+([^\\n|•·,;:()$]{1,60})', 'i').exec(t);
    var mk = ymm ? { make: ymm[2], rest: ymm[3], year: +ymm[1] } : null;
    if (!mk) {
      var m2 = MAKE_RE.exec(t);
      if (m2) mk = { make: m2[1], rest: t.slice(m2.index + m2[0].length).replace(/^\s+/, '').split(/[\n|•·,;:()$]/)[0], year: null };
    }
    if (mk) {
      var key = mk.make.toLowerCase().replace(/\s+/g, ' ');
      out.make = MAKES[key] || MAKES[key.replace(/[- ]/g, '')] || MAKES[key.replace(' ', '-')] || mk.make.toUpperCase();
      if (key === 'range rover') mk.rest = 'Range Rover ' + mk.rest;
      var rest = mk.rest.trim(), two = TWO_WORD.exec(rest), model, after;
      if (two) { model = two[0]; after = rest.slice(two[0].length); }
      else { var w = rest.split(/\s+/); model = w[0]; after = w.slice(1).join(' '); }
      model = (model || '').replace(/[^A-Za-z0-9&.\- ]/g, '');
      if (model && !STOP.test(model) && !/^\d{5,}$/.test(model)) {
        out.model = titleCase(model).replace(/\bF(\d{3})\b/, 'F-$1');
        if (!opts.noTrim) {
          var trim = [];
          after.trim().split(/\s+/).some(function (x) {
            if (!x || STOP.test(x) || /^\d{4,}$/.test(x) || /^\$/.test(x) || /^\d[\d,.]*k?$/i.test(x) || trim.length >= 3) return true;
            if (/^[A-Za-z0-9+\-\/]+$/.test(x)) trim.push(x);
            else return true;
          });
          if (trim.length) out.trim = titleCase(trim.join(' ')).replace(/\b[A-Za-z]{1,3}\b/g, function (w) { return /^(and|of|the|w)$/i.test(w) ? w : w.toUpperCase(); });
        }
      }
      if (mk.year) out.year = mk.year;
    }
    if (!out.year && p.year) out.year = p.year;
    if (p.price) out.price = p.price;
    else {
      var pr = t.match(/\b(?:price|asking)\b[:\s]*(?:CA)?\$?\s?(\d{1,3}(?:[,\s]\d{3})+|\d{4,6})/i);
      if (pr) out.price = Math.round(num(pr[1]));
    }
    if (p.mileage) { out.mileage = p.mileage; out.mileageUnit = p.mileageUnit; }
    else {
      var mi = t.match(/\b(?:mileage|odometer|kilometres|kilometers|driven)\b[:\s]*(\d{1,3}(?:[,\s]\d{3})+|\d{4,6})/i);
      if (mi) { out.mileage = Math.round(num(mi[1])); out.mileageUnit = null; }
    }
    if (p.vins.length) out.vin = p.vins[0];
    if (/\bCVT\b|continuously variable|x-?tronic|lineartronic/i.test(t)) out.trans = 'cvt';
    else if (/dual[- ]clutch|\bDCT\b|\bDSG\b|\bPDK\b|powershift/i.test(t)) out.trans = 'dct';
    else if (/\bmanual\b(?! seats?| mode)|stick[- ]?shift|\b\d-?speed manual\b|\b[56]MT\b/i.test(t)) out.trans = 'manual';
    else if (/\bautomatic\b|\bauto(?:matic)? trans|\b\d{1,2}-?speed auto/i.test(t)) out.trans = 'auto';
    if (/plug-?in hybrid|\bPHEV\b|\bhybrid\b/i.test(t)) out.fuel = 'hybrid';
    else if (/fuel type[:\s]*electric|\bBEV\b|\bEV\b|\belectric (?:vehicle|car|suv)\b|\b(?:all|fully)[- ]electric\b/i.test(t)) out.fuel = 'ev';
    else if (/\bdiesel\b|\bTDI\b/i.test(t)) out.fuel = 'diesel';
    else if (/\b(?:gasoline|petrol)\b|fuel type[:\s]*gas/i.test(t)) out.fuel = 'gas';
    if (/\bAWD\b|all[- ]wheel|\b4MATIC\b|\bxDrive\b|quattro|\b4Motion\b|SH-AWD/i.test(t)) out.drive = 'awd';
    else if (/\b4x4\b|\b4WD\b|four[- ]wheel drive/i.test(t)) out.drive = '4wd';
    else if (/\bFWD\b|front[- ]wheel/i.test(t)) out.drive = 'fwd';
    else if (/\bRWD\b|rear[- ]wheel/i.test(t)) out.drive = 'rwd';
    if (!out.fuel && /^(TESLA|POLESTAR|RIVIAN)$/.test(out.make || '')) out.fuel = 'ev';
    var d = t.match(/\b([1-8]\.\d)\s?(?:L|litre|liter)\b(?!\s*\/\s*100)/i); // not fuel economy ("6.9 L/100 km")
    if (d) out.disp = +d[1];
    return out;
  }

  function fromUrl(url) {
    var u;
    try { u = new URL(url); } catch (e) { return {}; }
    // AutoTrader slugs end in a category code and an id ("...-gasoline-cat_ma67gr2013...-fc985375-..."): not words.
    var path = decodeURIComponent(u.pathname).replace(/[-_]cat_[a-z0-9]+.*$/i, '').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '');
    var slug = path.replace(/[-_\/+]+/g, ' ');
    var f = fromText(slug, { noTrim: !/(19|20)\d\d/.test(slug) });
    if (f.trim && /^(?:gasoline|gas|petrol|diesel|hybrid|electric)\b/i.test(f.trim)) delete f.trim;
    ['price', 'mileage', 'mileageUnit', 'vin', 'disp'].forEach(function (k) { delete f[k]; });
    return f;
  }

  // ---------- web page ----------
  function jsonLd(html) {
    var out = [], re = /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi, m;
    while ((m = re.exec(html))) {
      try { walk(JSON.parse(m[1].trim()), out); } catch (e) { /* bad JSON: skip */ }
    }
    return out;
  }
  function walk(node, out) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(function (n) { walk(n, out); }); return; }
    out.push(node);
    if (node['@graph']) walk(node['@graph'], out);
    if (node.itemOffered) walk(node.itemOffered, out);
    if (node.mainEntity) walk(node.mainEntity, out);
  }
  function types(n) { return [].concat(n['@type'] || []).map(function (x) { return String(x).toLowerCase(); }); }
  function str(x) { if (x == null) return null; if (typeof x === 'object') return str(x.name || x['@value'] || x.value || null); return entities(String(x)).trim() || null; }
  function meta(html, name) {
    var re = new RegExp('<meta[^>]+(?:property|name)=["\']' + name.replace(/[:.]/g, '\\$&') + '["\'][^>]*>', 'i'), m = html.match(re);
    if (!m) return null;
    var c = m[0].match(/content=["']([^"']*)["']/i) || m[0].match(/content=([^\s>]+)/i);
    return c ? entities(c[1]).trim() : null;
  }
  function visibleText(html) {
    return entities(html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|dt|dd|span)>/gi, '\n').replace(/<[^>]+>/g, ' '))
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  }

  // Next.js listing pages (AutoTrader.ca and other AutoScout24-platform sites) carry the ad as JSON in __NEXT_DATA__.
  function nextListing(html) {
    var m = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if (!m) return null;
    var d; try { d = JSON.parse(m[1]); } catch (e) { return null; }
    var ld = d && d.props && d.props.pageProps && d.props.pageProps.listingDetails;
    if (!ld || !ld.vehicle) return null;
    var v = ld.vehicle, out = {}, raw = JSON.stringify(ld);
    if (+v.modelYear > 1900) out.year = +v.modelYear;
    if (v.make) out.make = MAKES[String(v.make).toLowerCase()] || String(v.make).toUpperCase();
    var model = v.modelGroup || v.variant || v.model;
    if (model) out.model = /^[A-Z0-9 -]+$/.test(model) && model.length > 3 ? model.charAt(0) + model.slice(1).toLowerCase() : String(model);
    // Dealers stuff the trim field ("L Man MANUAL FWD 2.0L 4cyl~SAFETY CERTIFIE"): keep the words before the specs.
    var tr = String(v.modelVersionInput || '').split(/[~*|(,]|(?:^|\s)(?:man|manual|auto|automatic|cvt|dct|fwd|awd|4wd|4x4|rwd|\d\.\dl?|\d+cyl|\d+dr|sdn|sedan|hatchback|suv)\b/i)[0].trim();
    // ...or a sales slogan ("END OF YEAR SALE", "FULLY CERTIFIED WITH WARRANTY"): no trim then.
    if (tr && tr.length <= 30 && !/\b(?:sale|clearance|certified|warranty|special|deal|price|must see|low km|one owner|as[- ]?is|financ\w*|approved|reduced|new arrival)\b/i.test(tr)) out.trim = tr;
    if (+v.mileageInKmRaw > 0) { out.mileage = +v.mileageInKmRaw; out.mileageUnit = 'km'; }
    var ft = fromText([v.transmissionType, v.driveTrain].filter(Boolean).join(' ') + (v.fuelCategory && v.fuelCategory.formatted ? ' fuel type: ' + v.fuelCategory.formatted : ''));
    ['trans', 'drive', 'fuel'].forEach(function (k) { if (ft[k]) out[k] = ft[k]; });
    var disp = num(v.motorTypeName);
    if (disp && disp > 0.5 && disp < 9) out.disp = disp;
    var vin = raw.match(/[?&"]vin[=":]+([A-HJ-NPR-Z0-9]{17})\b/i);
    if (vin) out.vin = vin[1].toUpperCase();
    var pub = ld.prices && ld.prices.public;
    if (pub && +pub.priceRaw > 0) out.price = +pub.priceRaw;
    if (pub && +pub.median > 0) out.siteMedian = +pub.median;
    if (ld.description) out.description = visibleText(String(ld.description).replace(/<br\s*\/?>/gi, '\n'));
    if (ld.seller && ld.seller.type) out.seller = String(ld.seller.type);
    return out;
  }

  function parseHtml(html, url) {
    html = String(html || '');
    var nodes = jsonLd(html), out = {}, car = null, offer = null;
    nodes.forEach(function (n) {
      var t = types(n);
      if (!car && t.some(function (x) { return /^(car|vehicle|motorcycle|product|individualproduct)$/.test(x); }) && (t.indexOf('car') >= 0 || t.indexOf('vehicle') >= 0 || n.vehicleIdentificationNumber || n.mileageFromOdometer || n.brand)) car = n;
      if (!offer && t.indexOf('offer') >= 0) offer = n;
    });
    if (car) {
      var brand = str(car.brand) || str(car.manufacturer);
      if (brand) { var mk = MAKES[brand.toLowerCase()]; out.make = mk || brand.toUpperCase(); }
      var model = str(car.model);
      if (model) out.model = model;
      var yr = str(car.vehicleModelDate) || str(car.modelDate) || str(car.productionDate) || str(car.releaseDate);
      if (yr && /(19|20)\d\d/.test(yr)) out.year = +yr.match(/(19|20)\d\d/)[0];
      var odo = car.mileageFromOdometer;
      if (odo) {
        var v = num(typeof odo === 'object' ? odo.value : odo), unit = typeof odo === 'object' ? String(odo.unitCode || odo.unitText || '') : '';
        if (v) { out.mileage = Math.round(v); out.mileageUnit = /SMI|mi/i.test(unit) ? 'mi' : /KMT|km/i.test(unit) ? 'km' : null; }
      }
      if (car.vehicleIdentificationNumber) out.vin = String(car.vehicleIdentificationNumber).toUpperCase().trim();
      var trans = str(car.vehicleTransmission);
      if (trans) { var ft = fromText(trans); if (ft.trans) out.trans = ft.trans; }
      var fuel = str(car.fuelType);
      if (fuel) { var ff = fromText('fuel type: ' + fuel); if (ff.fuel) out.fuel = ff.fuel; }
      var dw = str(car.driveWheelConfiguration);
      if (dw) { var fd = fromText(dw.replace(/https?:\/\/schema\.org\//, '').replace(/([a-z])([A-Z])/g, '$1 $2')); if (fd.drive) out.drive = fd.drive; }
      var eng = car.vehicleEngine && [].concat(car.vehicleEngine)[0], disp = eng && eng.engineDisplacement;
      if (disp) { var dv = num(disp.value != null ? disp.value : disp); if (dv) out.disp = /CMQ|cc|cm/i.test(String(disp.unitCode || disp.unitText || '')) || dv > 50 ? Math.round(dv / 100) / 10 : dv; }
      if (car.vehicleConfiguration && !out.trim) out.trim = str(car.vehicleConfiguration);
      if (!offer && car.offers) offer = [].concat(car.offers)[0];
      out.title = str(car.name);
      out.image = str([].concat(car.image || [])[0] && ([].concat(car.image)[0].url || [].concat(car.image)[0]));
      out.description = str(car.description);
    }
    var nx = nextListing(html);
    if (nx) {
      Object.keys(nx).forEach(function (k) { if (out[k] == null || k === 'description') out[k] = nx[k]; });
    }
    if (offer) {
      var price = num(offer.price != null ? offer.price : offer.lowPrice != null ? offer.lowPrice : offer.priceSpecification && offer.priceSpecification.price);
      if (price) out.price = Math.round(price);
      if (offer.priceCurrency) out.currency = String(offer.priceCurrency);
    }
    var ogTitle = meta(html, 'og:title') || meta(html, 'twitter:title');
    var pageTitle = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    out.title = out.title || ogTitle || (pageTitle && entities(pageTitle).trim()) || null;
    out.image = out.image || meta(html, 'og:image') || meta(html, 'twitter:image');
    var desc = out.description || meta(html, 'og:description') || meta(html, 'description');
    var priceMeta = meta(html, 'product:price:amount') || meta(html, 'og:price:amount');
    if (!out.price && priceMeta && num(priceMeta)) out.price = Math.round(num(priceMeta));
    var body = visibleText(html.replace(/^[\s\S]*?<body[^>]*>/i, '')).slice(0, 20000);
    out.text = [out.title, desc, body].filter(Boolean).join('\n').slice(0, 20000);
    // Fill gaps from the title first (most reliable), then the description and page text, then the link.
    var fromTitle = fromText([out.title, desc].filter(Boolean).join('\n'));
    var fromBody = fromText(out.text);
    var fromLink = url ? fromUrl(url) : {};
    ['year', 'make', 'model', 'trim', 'price', 'mileage', 'mileageUnit', 'vin', 'trans', 'fuel', 'drive', 'disp'].forEach(function (k) {
      if (out[k] == null) out[k] = fromTitle[k] != null ? fromTitle[k] : fromBody[k] != null ? fromBody[k] : fromLink[k] != null ? fromLink[k] : null;
    });
    // "2013 Hyundai Elantra, White, Manual": a colour is not a trim.
    if (/^(?:white|black|gr[ae]y|silver|red|blue|green|gold|beige|brown|orange|yellow)$/i.test(out.trim || '')) out.trim = null;
    if (out.mileage && !out.mileageUnit) out.mileageUnit = fromBody.mileageUnit || null;
    // The ad's own words sometimes contradict its spec fields (AutoTrader ads saying "Manual" in the specs and
    // "automatic transmission" in the description): flag it rather than guess.
    var d = String(desc || '').replace(/owner'?s manuals?|manuals? (?:and|&) (?:keys|records)/gi, '')
      .replace(/android ?auto|auto[- ]?(?:start|stop|dimming|dim|headlights?|lights?|climate|temp|wipers?|hold|high ?beams?|up|down|lock|park|pilot|trader)\b|\bauto (?:body|shop|repair|insurance|loan|sales|source|group|cent(?:re|er)|trading|mart|mall|gallery|dealer|service|financ|inc\b|ltd\b)/gi, '');
    var saysAuto = /\bauto(?:matic)?\b|\bcvt\b|\d-?speed auto/i.test(d), saysManual = /\bmanual\b|\bstick ?shift\b|\d-?speed man/i.test(d);
    out.conflicts = [];
    if (out.trans === 'manual' && saysAuto) out.conflicts.push({ field: 'trans', spec: 'manual', text: 'auto' });
    else if (out.trans && out.trans !== 'manual' && saysManual && !saysAuto) out.conflicts.push({ field: 'trans', spec: out.trans, text: 'manual' });
    // A price in the seller's own words ("Asking $3,500 OBO") that's far from the price field: the field may be a typo,
    // a stale edit or a bait price.
    var said = d.match(/(?:asking|price|selling for)\W{0,4}(?:is\W{0,2})?\$\s?(\d{1,3}(?:,\d{3})+|\d{3,6})\b|\$\s?(\d{1,3}(?:,\d{3})+|\d{3,6})(?:\.\d\d)?\s*(?:obo|o\.b\.o|firm|or best offer|negotiable)\b/i);
    var saidPrice = said ? +(said[1] || said[2]).replace(/,/g, '') : null;
    if (out.price && saidPrice >= 300 && Math.abs(saidPrice - out.price) / out.price > 0.1) out.conflicts.push({ field: 'asking', spec: out.price, text: saidPrice });
    if (!out.conflicts.length) delete out.conflicts;
    if (out.image && url) { try { out.image = new URL(out.image, url).href; } catch (e) { /* keep */ } }
    out.url = url || null;
    delete out.description;
    Object.keys(out).forEach(function (k) { if (out[k] == null) delete out[k]; });
    return out;
  }

  // ---------- what the ad would change ----------
  var FIELDS = [
    ['year', 'Year'], ['make', 'Make'], ['model', 'Model'], ['trim', 'Trim'], ['asking', 'Asking price'], ['odo', 'Odometer'],
    ['vin', 'VIN'], ['trans', 'Transmission'], ['fuel', 'Fuel'], ['drive', 'Drive'], ['disp', 'Engine (litres)']
  ];
  var NAMES = {
    trans: { auto: 'Automatic', cvt: 'CVT', dct: 'Dual-clutch', manual: 'Manual' },
    fuel: { gas: 'Gasoline', diesel: 'Diesel', hybrid: 'Hybrid', ev: 'Electric' },
    drive: { fwd: 'Front-wheel', rwd: 'Rear-wheel', awd: 'All-wheel', '4wd': '4x4' }
  };
  function show(field, val, units) {
    if (val == null || val === '') return '';
    if (NAMES[field]) return NAMES[field][val] || val;
    if (field === 'make') return titleCase(val);
    if (field === 'odo') return Number(val).toLocaleString('en-US') + ' ' + (units === 'mi' ? 'mi' : 'km');
    if (field === 'asking') return '$' + Number(val).toLocaleString('en-US');
    if (field === 'disp') return Number(val).toFixed(1) + ' L';
    return String(val);
  }
  /*
   * vehicle: the app's car; found: parse result; units: 'km' | 'mi' (the app's setting).
   * pick: ticked by default. Empty fields are filled; values the VIN decoder or the buyer set are kept unless
   * the buyer ticks the change (the ad can be wrong, and a mismatch is itself a warning sign).
   */
  function changes(vehicle, found, units) {
    var v = vehicle || {}, f = found || {}, out = [];
    var odo = null;
    if (f.mileage) {
      var unit = f.mileageUnit || units || 'km';
      odo = unit === (units || 'km') ? f.mileage : unit === 'mi' ? Math.round(f.mileage * 1.609) : Math.round(f.mileage / 1.609);
    }
    var vals = { year: f.year, make: f.make, model: f.model, trim: f.trim, asking: f.price, odo: odo, vin: f.vin, trans: f.trans, fuel: f.fuel, drive: f.drive, disp: f.disp };
    var decoded = !!(v.vin && v.make); // the VIN lookup already said what this car is
    FIELDS.forEach(function (x) {
      var k = x[0], val = vals[k], now = v[k];
      if (val == null || val === '') return;
      if (now != null && String(now).toUpperCase() === String(val).toUpperCase()) return;
      var empty = now == null || now === '';
      var soft = (k === 'trans' && !v.transKnown) || ((k === 'fuel' || k === 'drive') && !decoded) || ((k === 'model' || k === 'trim') && !decoded);
      out.push({ field: k, label: x[1], value: val, show: show(k, val, units), current: empty ? null : show(k, now, units), pick: empty || soft });
    });
    return out;
  }

  var api = { site: site, isUrl: isUrl, firstUrl: firstUrl, fromText: fromText, fromUrl: fromUrl, parseHtml: parseHtml, changes: changes, MAKES: MAKES, titleCase: titleCase };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).listing = api;
})(this);
