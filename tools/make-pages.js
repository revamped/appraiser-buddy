/*
 * Builds the public "known problems" pages (static HTML, no JavaScript) from the app's own data:
 *
 *   problems/index.html                    every make and every problem
 *   problems/<make>/index.html             that make's models
 *   problems/<make>/<model>/index.html     a model's problems by year: symptoms, how to check, cost, seller questions
 *   problems/issue/<id>/index.html         one problem and every model it affects
 *   sitemap.xml
 *
 * Run: node tools/make-pages.js [site-url] [out-dir]
 *   site-url defaults to https://revamped.github.io/appraiser-buddy/ (used for canonical links and the sitemap)
 */
var fs = require('fs');
var path = require('path');
var G = require('../js/data/gotchas.js');
var SH = require('../js/shield.js');

var SITE = (process.argv[2] || 'https://revamped.github.io/appraiser-buddy/').replace(/\/?$/, '/');
var OUT = process.argv[3] || path.join(__dirname, '..');
var LAST = 2025;

// Models people shop for used in Canada and the US, with the years they were sold there (approximate).
// ev: battery-electric. Only models that match at least one rule get a page.
var CATALOG = {
  NISSAN: [['Altima', 1993], ['Sentra', 1982], ['Rogue', 2008], ['Versa', 2007], ['Versa Note', 2014, 2019], ['Pathfinder', 1987], ['Murano', 2003], ['Juke', 2011, 2017], ['Kicks', 2018], ['Qashqai', 2017], ['X-Trail', 2005, 2006], ['Maxima', 1982], ['Quest', 1993, 2017], ['Frontier', 1998], ['Xterra', 2000, 2015], ['Leaf', 2011, null, 'ev']],
  FORD: [['Focus', 2000, 2018], ['Fiesta', 2011, 2019], ['Escape', 2001], ['Fusion', 2006, 2020], ['Edge', 2007, 2024], ['Explorer', 1991], ['Transit Connect', 2010, 2023], ['Bronco Sport', 2021], ['Flex', 2009, 2019], ['Taurus', 1986, 2019], ['Transit', 2015], ['F-150', 1975], ['Expedition', 1997], ['F-250', 1999], ['F-350', 1999], ['Excursion', 2000, 2005], ['Mustang', 1965], ['Ranger', 2019], ['Mustang Mach-E', 2021, null, 'ev']],
  LINCOLN: [['MKC', 2015, 2019], ['MKX', 2007, 2018], ['MKT', 2010, 2019], ['MKS', 2009, 2016], ['MKZ', 2007, 2020], ['Navigator', 1998], ['Aviator', 2020]],
  HYUNDAI: [['Sonata', 1989], ['Santa Fe', 2001], ['Tucson', 2005], ['Elantra', 1992], ['Kona', 2018], ['Veloster', 2012, 2022], ['Accent', 1995, 2022], ['Ioniq 5', 2022, null, 'ev'], ['Kona Electric', 2019, null, 'ev']],
  KIA: [['Optima', 2001, 2020], ['Sorento', 2003], ['Sportage', 1995], ['Forte', 2010], ['Soul', 2010], ['Seltos', 2021], ['Rio', 2001, 2023], ['Niro EV', 2019, null, 'ev'], ['EV6', 2022, null, 'ev']],
  MAZDA: [['Mazda3', 2004], ['Mazda5', 2006, 2015], ['Mazda6', 2003, 2021], ['CX-7', 2007, 2012], ['CX-9', 2007, 2023], ['Tribute', 2001, 2011], ['Protege', 1990, 2003], ['MPV', 1989, 2006], ['RX-8', 2004, 2011], ['Mazdaspeed3', 2007, 2013], ['CX-5', 2013], ['CX-3', 2016, 2021]],
  HONDA: [['CR-V', 1997], ['Civic', 1973], ['Accord', 1976], ['Odyssey', 1995], ['Pilot', 2003], ['Element', 2003, 2011], ['Ridgeline', 2006], ['Passport', 2019]],
  ACURA: [['MDX', 2001], ['TL', 1996, 2014], ['CL', 1997, 2003], ['RL', 1996, 2012], ['RDX', 2007], ['TLX', 2015]],
  TOYOTA: [['Camry', 1983], ['RAV4', 1996], ['Corolla', 1968], ['Matrix', 2003, 2014], ['Highlander', 2001], ['Solara', 1999, 2008], ['Tacoma', 1995], ['Tundra', 2000], ['Sequoia', 2001], ['Sienna', 1998], ['Avalon', 1995, 2022], ['Prius', 2001, null, 'hybrid']],
  LEXUS: [['IS 250', 2006, 2015], ['ES 350', 2007, 2018], ['RX 350', 2007], ['LX 600', 2022]],
  SCION: [['tC', 2005, 2016], ['xB', 2004, 2015]],
  SUBARU: [['Forester', 1998], ['Outback', 1995], ['Legacy', 1990], ['Impreza', 1993], ['Baja', 2003, 2006], ['Tribeca', 2006, 2014], ['Crosstrek', 2013], ['WRX', 2002], ['Ascent', 2019]],
  CHEVROLET: [['Cruze', 2011, 2019], ['Sonic', 2012, 2020], ['Trax', 2013], ['Equinox', 2005], ['Malibu', 1997], ['Captiva', 2012, 2015], ['Traverse', 2009], ['Impala', 2000, 2020], ['Camaro', 2010, 2024], ['Silverado', 1999], ['Tahoe', 1995], ['Suburban', 1992], ['Colorado', 2004], ['Corvette', 1997], ['Blazer', 2019], ['Avalanche', 2002, 2013], ['Bolt EV', 2017, 2023, 'ev']],
  GMC: [['Terrain', 2010], ['Acadia', 2007], ['Sierra', 1999], ['Yukon', 1992], ['Canyon', 2004]],
  BUICK: [['Encore', 2013], ['LaCrosse', 2005, 2019], ['Regal', 2011, 2020], ['Enclave', 2008]],
  CADILLAC: [['CTS', 2003, 2019], ['ATS', 2013, 2019], ['XTS', 2013, 2019], ['SRX', 2004, 2016], ['Escalade', 1999], ['CT6', 2016, 2020]],
  PONTIAC: [['G6', 2005, 2010], ['Torrent', 2006, 2009]],
  SATURN: [['Vue', 2002, 2010], ['Aura', 2007, 2009], ['Outlook', 2007, 2010]],
  JEEP: [['Cherokee', 2014, 2023], ['Renegade', 2015, 2023], ['Compass', 2007], ['Grand Cherokee', 1993], ['Wrangler', 1987], ['Gladiator', 2020], ['Patriot', 2007, 2017]],
  CHRYSLER: [['200', 2011, 2017], ['Town & Country', 1990, 2016], ['300', 2005, 2023], ['Pacifica', 2017]],
  DODGE: [['Dart', 2013, 2016], ['Durango', 1998], ['Journey', 2009, 2020], ['Grand Caravan', 1987, 2020], ['Charger', 2006], ['Challenger', 2008, 2023], ['Avenger', 2008, 2014], ['Caliber', 2007, 2012]],
  FIAT: [['500X', 2016, 2023]],
  RAM: [['1500', 2011], ['ProMaster City', 2015, 2022]],
  VOLKSWAGEN: [['GTI', 2006], ['Jetta', 1980], ['Passat', 1990, 2022], ['Tiguan', 2009], ['CC', 2009, 2017], ['Eos', 2007, 2016], ['Golf', 1985, 2021], ['Beetle', 1998, 2019], ['Routan', 2009, 2014], ['Touareg', 2004, 2017], ['ID.4', 2021, null, 'ev']],
  AUDI: [['A3', 2006], ['A4', 1996], ['A5', 2008], ['Q5', 2009], ['TT', 2000, 2023], ['e-tron', 2019, 2024, 'ev']],
  BMW: [['128i', 2008, 2013], ['228i', 2014, 2016], ['320i', 2012, 2019], ['328i', 2007, 2016], ['428i', 2014, 2016], ['528i', 2008, 2016], ['135i', 2008, 2013], ['335i', 2007, 2015], ['535i', 2008, 2016], ['550i', 2009, 2016], ['750i', 2009, 2015], ['X1', 2012], ['X3', 2004], ['X4', 2015], ['X5', 2000], ['X6', 2008], ['Z4', 2003]],
  MINI: [['Cooper', 2002], ['Clubman', 2008], ['Countryman', 2011], ['Paceman', 2013, 2016]],
  MITSUBISHI: [['Outlander', 2003], ['Lancer', 2002, 2017], ['RVR', 2011], ['Outlander Sport', 2011], ['Eclipse Cross', 2018], ['Mirage', 2014]],
  'MERCEDES-BENZ': [['C-Class', 2001], ['E-Class', 1996], ['M-Class', 1998, 2015], ['GL-Class', 2007, 2016], ['CLK-Class', 1998, 2009]],
  TESLA: [['Model 3', 2017, null, 'ev'], ['Model S', 2012, null, 'ev'], ['Model X', 2016, null, 'ev'], ['Model Y', 2020, null, 'ev']]
};
var MAKE_NAMES = { BMW: 'BMW', GMC: 'GMC', MINI: 'MINI', RAM: 'Ram', KIA: 'Kia' };
var SEV = { minor: 'Minor', moderate: 'Moderate', major: 'Major', dealbreaker: 'Deal-breaker' };
var LEG = { walkaround: 'the walkaround, before the drive', crawl: 'the first minutes: cold start and slow streets', lot: 'the parking-lot tests: full lock turns, reverse, hard braking', highway: 'the highway stretch', return: 'the drive back and the hot idle at the end' };
var TRANS = { cvt: 'CVT automatic', dct: 'dual-clutch automatic', auto: 'automatic', manual: 'manual' };

function makeName(m) { return MAKE_NAMES[m] || m.charAt(0) + m.slice(1).toLowerCase().replace(/-([a-z])/g, function (x, c) { return '-' + c.toUpperCase(); }); }
function slug(s) { return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function speeds(s) { return String(s).replace(/\{(\d+)\}/g, function (m, n) { return n + ' km/h (' + Math.round(n / 1.609 / 5) * 5 + ' mph)'; }); }
function money(n) { return '$' + Number(n).toLocaleString('en-US'); }
function cost(c) { return c && c[1] ? money(c[0]) + '–' + money(c[1]) : 'free at a dealer under the recall'; }
function years(a, b) { return a === b ? String(a) : a + '–' + b; }
// Lower-case the first letter only for ordinary words (most titles start with a name: Jatco, PowerShift, Theta II).
function lowerFirst(s) { return /^(Early|Frame|Rear|Traction)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

// When a rule applies within a model's years: engine size, transmission, fuel.
function condition(r) {
  var bits = [];
  if (r.disp) bits.push((r.disp[0] === r.disp[1] ? r.disp[0].toFixed(1) : r.disp[0].toFixed(1) + '–' + r.disp[1].toFixed(1)) + ' L engine');
  if (r.trans) bits.push(r.trans.map(function (t) { return TRANS[t]; }).join(' or ') + ' transmission');
  if (r.fuel && r.fuel[0] !== 'ev' && r.make[0] !== '*') bits.push(r.fuel.map(function (f) { return f === 'gas' ? 'gasoline' : f; }).join(' or '));
  return bits.join(', ');
}

// ---------- which problems each model has, by year ----------
function analyse() {
  var models = [];
  Object.keys(CATALOG).forEach(function (make) {
    CATALOG[make].forEach(function (m) {
      var name = m[0], from = Math.max(m[1], 1999), to = m[2] || LAST, ev = m[3] === 'ev', hybrid = m[3] === 'hybrid';
      var byYear = {}, rules = {};
      for (var y = from; y <= to; y++) {
        var hits = G.match({ make: make, model: name, year: y, fuel: ev ? 'ev' : hybrid ? 'hybrid' : undefined });
        byYear[y] = hits.map(function (h) { return h.rule.id; }).sort();
        hits.forEach(function (h) {
          var e = rules[h.rule.id] = rules[h.rule.id] || { rule: h.rule, from: y, to: y, possible: h.possible };
          e.to = y;
        });
      }
      var list = Object.keys(rules).map(function (k) { return rules[k]; });
      if (!list.length) return;
      // Year groups with the same set of problems ("2013–2016: these three").
      var groups = [], prev = null;
      for (var yy = from; yy <= to; yy++) {
        var key = byYear[yy].join(',');
        if (prev && prev.key === key) prev.to = yy;
        else { prev = { key: key, from: yy, to: yy, ids: byYear[yy] }; groups.push(prev); }
      }
      list.sort(function (a, b) { return ['dealbreaker', 'major', 'moderate', 'minor'].indexOf(a.rule.sev) - ['dealbreaker', 'major', 'moderate', 'minor'].indexOf(b.rule.sev) || b.rule.cost[1] - a.rule.cost[1]; });
      models.push({ make: make, makeName: makeName(make), name: name, from: from, to: to, ev: ev, issues: list, groups: groups.filter(function (g) { return g.ids.length; }),
        url: 'problems/' + slug(makeName(make)) + '/' + slug(name) + '/' });
    });
  });
  return models;
}

// ---------- page shell ----------
function page(o) {
  var depth = o.url.split('/').length - 1, up = new Array(depth + 1).join('../');
  var ld = [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: o.crumbs.map(function (c, i) { return { '@type': 'ListItem', position: i + 1, name: c[0], item: SITE + c[1] }; }) }].concat(o.ld || []);
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + esc(o.title) + '</title><meta name="description" content="' + esc(o.description) + '">' +
    '<link rel="canonical" href="' + SITE + o.url + '">' +
    '<meta property="og:type" content="article"><meta property="og:title" content="' + esc(o.title) + '"><meta property="og:description" content="' + esc(o.description) + '">' +
    '<meta property="og:url" content="' + SITE + o.url + '"><meta property="og:image" content="' + SITE + 'icons/icon-512.png"><meta property="og:site_name" content="Appraiser Buddy">' +
    '<link rel="icon" href="' + up + 'icons/favicon.png"><link rel="stylesheet" href="' + up + 'css/pages.css">' +
    ld.map(function (x) { return '<script type="application/ld+json">' + JSON.stringify(x).replace(/</g, '\\u003c') + '</script>'; }).join('') +
    '</head><body><header class="top"><a class="logo" href="' + up + 'problems/">Appraiser Buddy <span>Known problems</span></a><a class="cta-s" href="' + up + '">Open the app</a></header>' +
    '<nav class="crumbs" aria-label="Breadcrumb">' + o.crumbs.map(function (c, i) { return i < o.crumbs.length - 1 ? '<a href="' + up + c[1] + '">' + esc(c[0]) + '</a>' : '<span>' + esc(c[0]) + '</span>'; }).join(' › ') + '</nav>' +
    '<main>' + o.body + '</main><footer><p>Problems listed here are widely reported issues for these models, collected for used-car shoppers. Not every car will have them, and many have been fixed under warranty or recall: check the car itself and confirm recalls by VIN with a dealer. Repair costs are rough independent-shop ranges for negotiating, not quotes.</p>' +
    '<p><a href="' + up + 'problems/">All makes and problems</a> · <a href="' + up + '">Appraiser Buddy</a>: the free used-car inspection buddy.</p></footer></body></html>\n';
}
function appLink(up, m, year) {
  var q = 'make=' + encodeURIComponent(m.make) + '&model=' + encodeURIComponent(m.name) + (year ? '&year=' + year : '');
  return up + '?' + q.replace(/&/g, '&amp;') + '#home';
}
function issueBlock(e, m, up) {
  var r = e.rule, cond = condition(r);
  return '<section class="issue" id="' + esc(r.id) + '"><h3><span class="sev sev-' + r.sev + '">' + SEV[r.sev] + '</span> ' + esc(r.title) + '</h3>' +
    '<p class="meta"><b>' + years(e.from, e.to) + '</b>' + (cond ? ' · ' + esc(cond) + ' only' : '') + ' · typical repair <b>' + cost(r.cost) + '</b></p>' +
    '<p>' + esc(speeds(r.why)) + '</p>' +
    '<h4>How to check before you buy</h4><p>' + esc(speeds(r.check)) + '</p><p class="small">Best moment: ' + esc(LEG[r.leg] || r.leg) + '.</p>' +
    (r.ask ? '<h4>Ask the seller</h4><p class="ask">“' + esc(r.ask) + '”</p>' : '') +
    '<p class="small"><a href="' + up + 'problems/issue/' + slug(r.id) + '/">Other models with this problem</a></p></section>';
}

// ---------- model page ----------
function modelPage(m, all) {
  var url = m.url, up = '../../../', full = m.makeName + ' ' + m.name, span = years(m.issues.reduce(function (a, e) { return Math.min(a, e.from); }, 9999), m.issues.reduce(function (a, e) { return Math.max(a, e.to); }, 0));
  var top = m.issues.slice(0, 3).map(function (e) { return lowerFirst(e.rule.title.split(' (')[0]); });
  var title = 'Used ' + full + ' problems by year (' + span + '): what to check before you buy';
  var description = 'Known problems with the used ' + full + ': ' + top.join('; ') + '. Which years, how to spot each one on a test drive, typical repair costs and what to ask the seller.';
  var qs = SH.questions({ make: m.make, model: m.name, fuel: m.ev ? 'ev' : undefined }, m.issues.map(function (e) { return { id: e.rule.id, text: e.rule.title, ask: e.rule.ask }; }), 'km')
    .filter(function (q) { return /^(ask-|lien|accident|lights|records|cold|drive|inspection)/.test(q.id); });
  var body = '<h1>Used ' + esc(full) + ' problems by year</h1>' +
    '<p class="lede">Shopping for a used ' + esc(full) + '? These are the problems this model is known for, which years they affect, how to spot each one before you buy, and roughly what they cost to fix.</p>' +
    '<div class="cta"><div><b>Checking a ' + esc(full) + ' in person?</b><p>Appraiser Buddy walks you through it: these checks, a guided 15-minute test drive, the fair price and what to offer. Free to start.</p></div><a class="btn" href="' + appLink(up, m) + '">Check this car with Buddy</a></div>' +
    '<h2>At a glance: problems by model year</h2><table class="years"><thead><tr><th>Years</th><th>What to watch for</th></tr></thead><tbody>' +
    m.groups.map(function (g) {
      return '<tr><td>' + years(g.from, g.to) + '</td><td>' + g.ids.map(function (id) {
        var e = m.issues.filter(function (x) { return x.rule.id === id; })[0], cond = condition(e.rule);
        return '<a href="#' + id + '">' + esc(e.rule.title) + '</a>' + (cond ? ' <small>(' + esc(cond) + ')</small>' : '');
      }).join('<br>') + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<h2>The problems in detail</h2>' + m.issues.map(function (e) { return issueBlock(e, m, up); }).join('') +
    '<h2>Questions to send the seller first</h2><ol class="qs">' + qs.map(function (q) { return '<li>' + esc(q.text) + (q.flag ? '<small>' + esc(q.flag) + '</small>' : '') + '</li>'; }).join('') + '</ol>' +
    '<h2>Also check on any used car</h2><ul>' +
    ['Start it cold: hard starts, smoke and rattles show up in the first seconds.', 'Plug in a cheap OBD2 reader: it shows trouble codes, and whether they were cleared recently to hide a problem.', 'Drive it on the highway, not just around the block.', 'Look under it for rust and fresh leaks, and at all four tires for uneven wear.', 'Run a lien and stolen-vehicle check, and only buy from the person named on the ownership.']
      .map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
    '<div class="cta"><div><b>Don\'t overpay for a ' + esc(full) + '</b><p>Buddy turns what you find into repair costs and an offer: open at, aim for, and walk away above.</p></div><a class="btn" href="' + appLink(up, m) + '">Start a free check</a></div>';
  var same = all.filter(function (x) { return x.make === m.make && x !== m; });
  if (same.length) body += '<h2>Other ' + esc(m.makeName) + ' models</h2><p class="chips">' + same.map(function (x) { return '<a href="' + up + x.url + '">' + esc(x.name) + '</a>'; }).join('') + '</p>';
  var faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'What are the most common problems with a used ' + full + '?',
    acceptedAnswer: { '@type': 'Answer', text: m.issues.map(function (e) { return e.rule.title + ' (' + years(e.from, e.to) + (condition(e.rule) ? ', ' + condition(e.rule) : '') + ')'; }).join('; ') + '.' } }]
    .concat(m.issues.map(function (e) { return { '@type': 'Question', name: 'How do I check a used ' + full + ' for ' + lowerFirst(e.rule.title) + '?', acceptedAnswer: { '@type': 'Answer', text: speeds(e.rule.check) + ' Typical repair: ' + cost(e.rule.cost) + '.' } }; })) };
  return { url: url, html: page({ url: url, title: title, description: description, body: body, ld: [faq], crumbs: [['Known problems', 'problems/'], [m.makeName, 'problems/' + slug(m.makeName) + '/'], [m.name, url]] }) };
}

function makePage(make, models) {
  var name = makeName(make), url = 'problems/' + slug(name) + '/', up = '../../';
  var body = '<h1>Used ' + esc(name) + ' problems by model</h1><p class="lede">Known problems for used ' + esc(name) + ' models, with the years they affect and how to check for each one before you buy.</p><ul class="models">' +
    models.map(function (m) {
      return '<li><a href="' + up + m.url + '"><b>' + esc(m.name) + '</b><small>' + m.issues.length + ' known problem' + (m.issues.length > 1 ? 's' : '') + ': ' + esc(m.issues.slice(0, 2).map(function (e) { return e.rule.title.split(' (')[0]; }).join('; ')) + '</small></a></li>';
    }).join('') + '</ul>';
  return { url: url, html: page({ url: url, title: 'Used ' + name + ' problems by model and year | Appraiser Buddy', description: 'Known problems for used ' + name + ' ' + models.map(function (m) { return m.name; }).slice(0, 6).join(', ') + ' and more: which years, how to check, and repair costs.', body: body, crumbs: [['Known problems', 'problems/'], [name, url]] }) };
}

function issuePage(r, models) {
  var url = 'problems/issue/' + slug(r.id) + '/', up = '../../../', cond = condition(r);
  var body = '<h1>' + esc(r.title) + '</h1><p class="meta"><span class="sev sev-' + r.sev + '">' + SEV[r.sev] + '</span> Typical repair <b>' + cost(r.cost) + '</b>' + (cond ? ' · ' + esc(cond) + ' only' : '') + '</p>' +
    '<p class="lede">' + esc(speeds(r.why)) + '</p><h2>How to check before you buy</h2><p>' + esc(speeds(r.check)) + '</p><p class="small">Best moment: ' + esc(LEG[r.leg] || r.leg) + '.</p>' +
    (r.ask ? '<h2>Ask the seller</h2><p class="ask">“' + esc(r.ask) + '”</p>' : '') +
    '<h2>Models and years affected</h2><ul class="models">' + models.map(function (x) {
      return '<li><a href="' + up + x.m.url + '#' + esc(r.id) + '"><b>' + esc(x.m.makeName + ' ' + x.m.name) + '</b><small>' + years(x.e.from, x.e.to) + '</small></a></li>';
    }).join('') + '</ul>';
  return { url: url, html: page({ url: url, title: r.title + ': affected models, symptoms and repair cost', description: 'Which models and years have ' + lowerFirst(r.title) + ', how to spot it on a test drive, and what it costs to fix (' + cost(r.cost) + ').', body: body, crumbs: [['Known problems', 'problems/'], [r.title.split(' (')[0], url]] }) };
}

function indexPage(byMake, issues) {
  var url = 'problems/', up = '../';
  var body = '<h1>Used car known problems, by make and model</h1><p class="lede">Before you buy a used car, know what that model is known for. Pick a make for the problems, years, symptoms, repair costs and questions to ask the seller.</p>' +
    '<ul class="makes">' + Object.keys(byMake).map(function (mk) {
      return '<li><a href="' + up + 'problems/' + slug(makeName(mk)) + '/"><b>' + esc(makeName(mk)) + '</b><small>' + byMake[mk].map(function (m) { return m.name; }).join(', ') + '</small></a></li>';
    }).join('') + '</ul><h2>Problems we track</h2><ul class="models">' + issues.map(function (x) {
      return '<li><a href="' + up + 'problems/issue/' + slug(x.r.id) + '/"><b>' + esc(x.r.title) + '</b><small>' + x.n + ' model' + (x.n > 1 ? 's' : '') + ' · ' + SEV[x.r.sev] + ' · ' + cost(x.r.cost) + '</small></a></li>';
    }).join('') + '</ul>';
  return { url: url, html: page({ url: url, title: 'Used car known problems by make, model and year | Appraiser Buddy', description: 'Known problems for used cars from ' + Object.keys(byMake).length + ' makes: which years are affected, how to check on a test drive, repair costs and what to ask the seller.', body: body, crumbs: [['Known problems', 'problems/']] }) };
}

function build() {
  var models = analyse(), pages = [], byMake = {}, byIssue = {};
  models.forEach(function (m) {
    (byMake[m.make] = byMake[m.make] || []).push(m);
    m.issues.forEach(function (e) { (byIssue[e.rule.id] = byIssue[e.rule.id] || { r: e.rule, models: [] }).models.push({ m: m, e: e }); });
    pages.push(modelPage(m, models));
  });
  Object.keys(byMake).forEach(function (mk) { pages.push(makePage(mk, byMake[mk])); });
  var issues = Object.keys(byIssue).map(function (k) { var x = byIssue[k]; return { r: x.r, n: x.models.length, models: x.models }; });
  issues.forEach(function (x) { pages.push(issuePage(x.r, x.models)); });
  pages.push(indexPage(byMake, issues));
  return { pages: pages, models: models };
}

function write() {
  var b = build(), dir = path.join(OUT, 'problems');
  fs.rmSync(dir, { recursive: true, force: true });
  b.pages.forEach(function (p) {
    var f = path.join(OUT, p.url, 'index.html');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, p.html);
  });
  var today = new Date().toISOString().slice(0, 10);
  var sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [''].concat(b.pages.map(function (p) { return p.url; })).map(function (u) { return '  <url><loc>' + SITE + u + '</loc><lastmod>' + today + '</lastmod></url>'; }).join('\n') + '\n</urlset>\n';
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sm);
  return b;
}

module.exports = { build: build, write: write, CATALOG: CATALOG, slug: slug };
if (require.main === module) {
  var b = write();
  console.log(b.pages.length + ' pages (' + b.models.length + ' models) written to ' + path.join(OUT, 'problems') + ', plus sitemap.xml');
}
