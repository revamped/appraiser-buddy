/* Appraiser Buddy UI: Home -> Inspect -> Drive -> Price -> Report, with free and paid (pass) features. */
(function () {
  'use strict';
  var AB = window.AB, CL = AB.checklists, G = AB.gotchas, R = AB.route, S = AB.score, V = AB.vin, ST = AB.store;
  var MT = AB.maintenance, TR = AB.tracker, TL = AB.total, BK = AB.backup, M = AB.market, PASS = AB.pass, U = AB.ui, OBD = AB.obd, SH = AB.shield, L = AB.listing, CFG = window.AB_CONFIG || PASS.CONFIG;
  var scanning = false, scanMsg = '', scanFrac = 0, scanErr = '', adapterHelp = false;
  var simName = (location.search.match(/[?&]obdsim=(\w+)/) || [])[1]; // demo/test: ?obdsim=cleared|clean|mil

  var list = ST.load();
  var settings = ST.settings();
  var cur = list.filter(function (a) { return a.id === ST.current(); })[0] || list[0];
  if (!cur) { cur = ST.blank(); list.unshift(cur); }
  var TABS = ['home', 'inspect', 'drive', 'price', 'report'];
  var tab = TABS.concat('prep', 'garage').indexOf(location.hash.slice(1)) >= 0 ? location.hash.slice(1) : 'home';
  var openSec = {}, openHow = {};
  var planning = false, planMsg = '', planErr = '', decodeMsg = '';
  var imp = { busy: false, msg: '', frac: 0, err: '', found: null, meta: null, changes: [], picks: {} };
  var showDetails = false, openCard = {};

  var $ = function (s, el) { return (el || document).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var I = U.icon;

  function persist() {
    cur.updated = Date.now();
    if (!ST.save(list)) toast('Storage is full: delete old appraisals to keep saving.');
    ST.setCurrent(cur.id);
  }
  function paid() { return PASS.has(cur.id); }

  function speeds(s) {
    return String(s).replace(/\{(\d+)\}/g, function (m, n) {
      return settings.units === 'mi' ? Math.round(n / 1.609 / 5) * 5 + ' mph' : n + ' km/h';
    }).replace(/(\d+ (?:km\/h|mph))–(\d+ (?:km\/h|mph))/g, function (m, a, b) { return a.split(' ')[0] + '–' + b; });
  }
  function money(n) { return S.money(n, settings.currency); }
  function range(c) { return S.range(c, settings.currency); }
  function km(n) { return settings.units === 'mi' ? (n / 1.609).toFixed(1) + ' mi' : n.toFixed(1) + ' km'; }
  function odoUnit() { return settings.units === 'mi' ? 'mi' : 'km'; }

  // ---------- item sets ----------
  function tags() { return CL.tagsFor(cur.vehicle); }
  function gotchaItems() {
    var v = cur.vehicle;
    var model = [v.model, v.trim].filter(Boolean).join(' ');
    return G.match({ make: v.make, model: model, year: v.year, disp: v.disp, trans: v.trans, transGuessed: !v.transKnown, fuel: v.fuel }).map(G.asItem);
  }
  function walkItems() {
    var t = tags(), out = [];
    CL.WALKAROUND.forEach(function (sec) { sec.items.forEach(function (it) { if (CL.applies(it, t)) out.push(it); }); });
    return out;
  }
  function legItems(leg) { var t = tags(); return leg.items.filter(function (it) { return CL.applies(it, t); }); }
  function driveItems() { var out = []; CL.LEGS.forEach(function (l) { out = out.concat(legItems(l)); }); return out; }
  function scanFindings() { return cur.scan ? OBD.analyze(cur.scan, cur.vehicle.vin) : []; }
  function scanItems() {
    return scanFindings().map(function (f) { return { id: f.id, obd: true, text: f.title, how: f.detail, issues: [f.issue] }; });
  }
  function maint() { return MT.due(cur.vehicle, { units: odoUnit(), tags: tags() }); }
  function maintItems() { return maint().due; }
  function allItems() { return walkItems().concat(maintItems(), driveItems(), gotchaItems(), scanItems()); }
  function itemById(id) { return allItems().filter(function (i) { return i.id === id; })[0]; }
  function st(id) { return cur.state[id] || {}; }
  function done(items) { return items.filter(function (i) { return st(i.id).status; }).length; }
  function market() { return M.estimate(cur.comps || [], cur.vehicle.odo); }

  // ---------- shared pieces ----------
  function sevChip(sev) { return '<span class="sev sev-' + sev + '">' + CL.SEVERITY[sev].label + '</span>'; }
  function lockBtn(text) { return '<button class="lock-btn" data-act="paywall">' + I('lock') + '<span>' + esc(text || 'Unlock') + '</span></button>'; }
  function tip(mood, html) { return '<div class="tip">' + U.buddy(mood, 58) + '<div class="bubble">' + html + '</div></div>'; }

  function row(it) {
    var s = st(it.id), status = s.status || '';
    var h = '<div class="item ' + (status ? 'is-' + status : '') + (it.gotcha ? ' gotcha' : '') + '" id="row-' + esc(it.id) + '" data-item="' + esc(it.id) + '">';
    h += '<div class="item-main"><div class="item-text">' + (it.gotcha ? '<span class="tag">' + I('spark') + 'Known issue' + (it.possible ? ' · possible' : '') + '</span>' : '') + esc(speeds(it.text)) + '</div>';
    if (it.how || it.why) h += '<button class="how-btn" data-act="how" aria-expanded="' + !!openHow[it.id] + '" aria-label="How to check">' + (openHow[it.id] ? '–' : '?') + '</button>';
    h += '</div>';
    if ((it.how || it.why) && openHow[it.id]) {
      h += '<div class="how">' + (it.why ? '<p>' + esc(speeds(it.why)) + '</p>' : '') + (it.how ? '<p><b>How to check:</b> ' + esc(speeds(it.how)) + '</p>' : '') + '</div>';
    }
    h += '<div class="seg" role="group" aria-label="Result">' + btn('ok', 'Looks good', status) + btn('issue', 'Problem', status) + btn('na', 'Skip', status) + '</div>';
    if (status === 'issue') {
      var chosen = s.issue || it.issues[0].id;
      h += '<div class="issue-box">';
      if (it.issues.length > 1) {
        h += '<p class="mini-label">What did you find?</p><div class="issue-pick">' + it.issues.map(function (x) {
          return '<label class="radio"><input type="radio" name="iss-' + esc(it.id) + '" value="' + esc(x.id) + '"' + (x.id === chosen ? ' checked' : '') + ' data-act="pick"><span>' + esc(x.label) + '</span>' + sevChip(x.sev) + '</label>';
        }).join('') + '</div>';
      } else {
        h += '<div class="issue-one">' + esc(it.issues[0].label) + ' ' + sevChip(it.issues[0].sev) + '</div>';
      }
      var iss = it.issues.filter(function (x) { return x.id === chosen; })[0] || it.issues[0];
      var c = s.cost || iss.cost;
      if (!c[1] && !s.cost) {
        // no repair cost attached (e.g. a warning sign rather than a part to fix)
      } else if (paid()) {
        h += '<div class="cost-row"><span>Repair estimate</span>' + esc(settings.currency) +
          '<input type="number" inputmode="numeric" min="0" step="50" class="cost" data-act="cost" data-i="0" value="' + c[0] + '" aria-label="Low estimate">–' +
          '<input type="number" inputmode="numeric" min="0" step="50" class="cost" data-act="cost" data-i="1" value="' + c[1] + '" aria-label="High estimate">' +
          (s.cost ? ' <button class="link" data-act="reset-cost">reset</button>' : '') + '</div>';
      } else if (c[1]) {
        h += '<div class="cost-row locked"><span>Repair estimate</span><span class="blur">' + esc(settings.currency) + '1,234–2,345</span>' + lockBtn('See the cost') + '</div>';
      }
      h += '<textarea class="note" data-act="note" rows="2" placeholder="Note: what you saw or heard">' + esc(s.note || '') + '</textarea>';
      h += photoStrip(it.id);
      h += '</div>';
    }
    return h + '</div>';
  }
  function btn(v, label, status) {
    return '<button class="seg-btn ' + v + (status === v ? ' on' : '') + '" data-act="status" data-v="' + v + '" aria-pressed="' + (status === v) + '">' + label + '</button>';
  }
  function photoStrip(owner) {
    var ids = cur.photos[owner] || [];
    return '<div class="photos" data-owner="' + esc(owner) + '">' + ids.map(function (p) {
      return '<span class="thumb"><img data-photo="' + p + '" alt="Inspection photo"><button class="x" data-act="del-photo" data-photo-id="' + p + '" aria-label="Delete photo">×</button></span>';
    }).join('') + '<label class="add-photo">' + I('camera') + 'Photo<input type="file" accept="image/*" capture="environment" data-act="photo" hidden></label></div>';
  }
  function field(id, label, val, attrs) {
    return '<label class="field"><span>' + label + '</span><input id="f-' + id + '" data-field="' + id + '" value="' + esc(val == null ? '' : val) + '" ' + (attrs || '') + '></label>';
  }
  function select(id, label, val, opts) {
    return '<label class="field"><span>' + label + '</span><select id="f-' + id + '" data-field="' + id + '">' + opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select></label>';
  }
  function title(a) {
    var v = a.vehicle;
    var t = [v.year, v.make && V.titleCase(v.make), v.model].filter(Boolean).join(' ');
    return t || 'New car · ' + new Date(a.created).toLocaleDateString();
  }

  // ---------- render ----------
  function render() {
    document.querySelectorAll('.tabbar button').forEach(function (b) {
      var on = b.dataset.tab === (tab === 'prep' || tab === 'garage' ? 'home' : tab);
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    $('#main').innerHTML = ({ home: homeTab, prep: prepTab, garage: garageTab, inspect: inspectTab, drive: driveTab, price: priceTab, report: reportTab })[tab]();
    renderTop();
    loadThumbs();
  }
  function renderTop() {
    $('#pick').innerHTML = list.map(function (a) {
      return '<option value="' + a.id + '"' + (a.id === cur.id ? ' selected' : '') + '>' + esc(title(a)) + '</option>';
    }).join('');
    var p = PASS.active(cur.id);
    if (!p && PASS.isPro()) p = { kind: 'pro' };
    $('#pass-chip').innerHTML = p ? I('check') + (p.kind === 'car' ? 'Deal Pass' : p.kind === 'pro' ? 'Pro' : 'Hunt Pass') + (p.demo ? ' (demo)' : '') : I('spark') + 'Free';
    $('#pass-chip').classList.toggle('on', !!p);
  }
  function go(t) { tab = t; history.replaceState(null, '', '#' + t); render(); window.scrollTo(0, 0); }

  // ---------- Home ----------
  function homeTab() {
    var v = cur.vehicle, g = gotchaItems(), hasCar = v.make && v.year;
    var w = walkItems().concat(maintItems(), g.filter(function (x) { return x.leg === 'walkaround'; }), scanItems());
    var d = driveItems().concat(g.filter(function (x) { return x.leg !== 'walkaround'; }));
    var comps = (cur.comps || []).filter(function (c) { return +c.price > 0; }).length;
    var res = S.compute(allItems(), cur.state, v.asking, market());
    var h = '';
    var greet = !hasCar && v.make && v.model && !v.year
      ? 'Let\'s check this <b>' + esc(V.titleCase(v.make) + ' ' + v.model) + '</b>! <b>What year is it?</b> Type it below (or the VIN) and I\'ll show what this model is known for.'
      : !hasCar
      ? '<b>Hi, I\'m Buddy!</b> Let\'s check out a used car together. No car knowledge needed: I\'ll tell you what to look at, what it means, and what to pay.'
      : nextStep(w, d, comps);
    h += '<section class="hero">' + U.buddy(hasCar ? 'happy' : 'party', 92) + '<div class="bubble big">' + greet + '</div></section>';
    h += priceBanner(cur);
    h += movedPassBanner();

    h += '<section class="card"><div class="card-head"><h2>' + (hasCar ? esc(title(cur)) : 'Which car are we looking at?') + '</h2></div>' +
      '<div class="vin-row">' + field('vin', 'VIN (on the dash or door frame)', v.vin, 'maxlength="17" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="17 characters"') +
      '<button class="btn primary" data-act="decode">Look up</button></div>' +
      (cur.ad ? '' : '<button class="link import-link" data-act="go-import">' + I('arrow') + 'Have the ad? Import it from a link or screenshots</button>') +
      (decodeMsg ? '<p class="note-line">' + decodeMsg + '</p>' : '') +
      '<div class="grid">' + field('year', 'Year', v.year, 'inputmode="numeric" maxlength="4"') +
      field('make', 'Make', v.make && V.titleCase(v.make), 'list="makes" autocomplete="off"') +
      field('model', 'Model', v.model, 'autocomplete="off"') +
      field('asking', 'Asking price', v.asking, 'inputmode="numeric" placeholder="' + esc(settings.currency) + '"') + '</div>' + allInLine();
    var more = showDetails || !v.transKnown;
    h += '<details class="more"' + (more ? ' open' : '') + ' data-more="1"><summary>Engine, transmission & mileage</summary><div class="grid">' +
      field('trim', 'Trim', v.trim, 'autocomplete="off"') +
      field('disp', 'Engine (litres)', v.disp, 'inputmode="decimal" placeholder="e.g. 2.5"') +
      select('trans', 'Transmission', v.trans, [['auto', 'Automatic'], ['cvt', 'CVT (no gears)'], ['dct', 'Dual-clutch'], ['manual', 'Manual / stick']]) +
      select('fuel', 'Fuel', v.fuel, [['gas', 'Gasoline'], ['diesel', 'Diesel'], ['hybrid', 'Hybrid'], ['ev', 'Electric']]) +
      select('drive', 'Drive', v.drive, [['fwd', 'Front-wheel'], ['rwd', 'Rear-wheel'], ['awd', 'All-wheel'], ['4wd', '4x4']]) +
      field('odo', 'Odometer (' + odoUnit() + ')', v.odo, 'inputmode="numeric"') + '</div>' +
      (!v.transKnown && v.fuel !== 'ev' ? '<p class="note-line warn">Not sure about the transmission? Ask the seller or check the listing. CVTs, dual-clutches and manuals fail in different ways, so the test drive changes.</p>' : '') +
      '</details></section>';

    if (hasCar) h += gotchaCard(g);

    var pr = prep(), risk = shieldResult();
    var prepFrac = (pr.sent ? 0.5 : 0) + (pr.listing || Object.keys(pr.checks).length ? 0.5 : 0);
    h += '<section class="card"><h2>Your plan</h2><div class="journey">' +
      step('prep', '0', 'Before you go', 'Questions for the seller and a scam check', prepFrac, risk.level === 'high' ? '!' : prepFrac >= 1 ? '✓' : Math.round(prepFrac * 2) + '/2', risk.level === 'high' ? 'bad' : '') +
      step('inspect', '1', 'Look it over', '10 min walkaround, photos and a computer check', done(w) / (w.length || 1), done(w) + '/' + w.length) +
      step('drive', '2', 'Test-drive loop', 'A 15-min route that catches what sellers hide', done(d) / (d.length || 1), done(d) + '/' + d.length) +
      step('price', '3', 'Check the price', 'Compare with similar cars for sale', Math.min(comps, 3) / 3, comps + '/3') +
      step('report', '4', 'Make your offer', 'Score, repair costs and what to say', res.coverage, res.checked ? res.score + '' : '–') +
      '</div></section>';
    if (list.length > 1) h += '<button class="card garage-link" data-act="tab" data-tab="garage">' + I('report') + '<span><b>Your shortlist</b><small>' + list.length + ' cars, ranked by real cost and condition</small></span>' + I('arrow', 'chev') + '</button>';

    h += faqCard() + backupCard() + passesCard() + businessCard();
    h += '<p class="small center"><a href="problems/">Browse known problems by make and model</a></p>';
    h += '<details class="card settings"><summary>' + I('gear') + '<h2>Settings & saved cars</h2></summary><div class="grid">' +
      select('s-units', 'Units', settings.units, [['km', 'km and km/h'], ['mi', 'miles and mph']]) +
      field('s-currency', 'Currency symbol', settings.currency, 'maxlength="4"') +
      select('s-voice', 'Voice tips on the drive', settings.voice ? 'on' : 'off', [['on', 'On'], ['off', 'Off']]) +
      '</div><div class="row-btns"><button class="btn" data-act="new">' + I('plus') + 'Check another car</button><button class="btn danger" data-act="delete">Delete this car</button>' +
      (PASS.demo() && PASS.list().some(function (p) { return p.demo; }) ? '<button class="btn" data-act="clear-demo">Reset demo passes</button>' : '') + '</div></details>';
    return h;
  }
  function nextStep(w, d, comps) {
    if (shieldResult().level === 'high') return '<b>Careful!</b> This listing shows <b>scam warning signs</b>. Read the Scam Shield before you send any money or go see the car.';
    if (!done(w) && !prep().sent) return 'First, <b>message the seller</b>: I wrote the questions that save you a wasted trip, and I\'ll check the listing for scam signs.';
    if (!done(w)) return 'Nice! Start with a <b>walkaround</b>. Ask the seller <b>not to start the car</b> before you arrive: a cold engine tells the truth.';
    if (done(w) < w.length * 0.6) return 'Good start! Keep going on the <b>walkaround</b>: ' + (w.length - done(w)) + ' checks left.';
    if (!done(d)) return 'Walkaround done! Now the <b>test-drive loop</b>: I\'ll plan a route that includes the highway, so nothing gets hidden.';
    if (comps < 3) return 'Almost there. Add <b>3 similar listings</b> so we know what this car is really worth.';
    return 'All set! Your <b>report</b> has the score and what to offer.';
  }
  function step(t, n, name, sub, frac, label, tone) {
    return '<button class="step" data-act="tab" data-tab="' + t + '">' + U.ring(frac, label, tone || (frac >= 1 ? 'full' : '')) +
      '<span class="step-text"><b>' + n + '. ' + name + '</b><small>' + sub + '</small></span>' + I('arrow', 'chev') + '</button>';
  }
  function gotchaCard(g) {
    var h = '<section class="card gotchas"><div class="card-head"><h2>Known issues for this car</h2><span class="count">' + g.length + '</span></div>';
    if (!g.length) return h + '<p class="muted">No model-specific problems on file for this one. The full inspection still applies.</p></section>';
    h += '<p class="muted">Problems this model and year are known for, and where to check for each one.</p>';
    g.forEach(function (it, i) {
      var s = st(it.id), iss = it.issues[0];
      var open = paid() || i === 0;
      h += '<div class="gcard' + (s.status ? ' is-' + s.status : '') + (open ? '' : ' locked') + '"><div class="gtitle">' + sevChip(iss.sev) + ' ' + esc(it.text) + (it.possible ? ' <span class="tag">possible</span>' : '') + '</div>';
      if (open) {
        h += '<p>' + esc(speeds(it.why)) + '</p><p><b>How to check:</b> ' + esc(speeds(it.how)) + '</p>' +
          '<p class="gmeta">Check during: <b>' + legName(it.leg) + '</b>' + (iss.cost[1] ? ' · Typical repair ' + (paid() ? range(iss.cost) : '<span class="blur">$0,000</span>') : '') + '</p>';
      } else {
        h += '<p class="blur-text">Why this fails on this model, what it sounds and feels like, and what it costs to fix.</p>';
      }
      h += '</div>';
    });
    if (!paid() && g.length > 1) h += '<div class="unlock-row">' + lockBtn('See all ' + g.length + ' with repair costs') + '</div>';
    return h + '</section>';
  }
  function legName(id) {
    if (id === 'walkaround') return 'Walkaround';
    var l = CL.LEGS.filter(function (x) { return x.id === id; })[0];
    return l ? 'Drive, leg ' + l.n + ' (' + l.title + ')' : id;
  }

  // ---------- Before you go: seller questions + Scam Shield ----------
  function prep() {
    var p = cur.prep = cur.prep || {};
    p.skip = p.skip || {}; p.answers = p.answers || {}; p.checks = p.checks || {};
    if (p.footer == null) p.footer = true;
    return p;
  }
  function sellerQuestions() { return SH.questions(cur.vehicle, gotchaItems(), settings.units); }
  function chosenQuestions() { var p = prep(); return sellerQuestions().filter(function (x) { return !p.skip[x.id]; }); }
  function askText() { var t = title(cur); return SH.message(chosenQuestions(), /^New car/.test(t) ? '' : t, prep().footer); }
  function shieldResult() {
    var p = prep(), v = cur.vehicle, m = market();
    return SH.assess({ text: p.listing || '', vehicle: v, market: m && m.n >= 3 ? m : null, asking: v.asking, checks: p.checks, units: settings.units, vinCheck: v.vin ? V.decodeLocal(v.vin) : null });
  }
  var RISK = {
    low: ['good', 'happy', 'No warning signs yet', 'Nothing suspicious found so far. Keep going: do the in-person checks below when you meet.'],
    caution: ['warn', 'think', 'Be careful', 'A few things to ask about before you go.'],
    high: ['bad', 'worry', 'High scam risk', 'This has the signs of a scam or a stolen car. Don\'t send money, and don\'t go alone.']
  };
  function riskHtml(r) {
    var k = RISK[r.level], pr = r.parsed;
    var h = '<div class="risk ' + k[0] + '" id="risk-badge">' + U.buddy(k[1], 56) + '<div><b>' + k[2] + '</b><p class="small">' + k[3] + '</p></div></div>';
    if (r.flags.length) h += '<ul class="flags">' + r.flags.map(function (f) {
      return '<li class="' + (f.level === 'high' ? 'bad' : 'warn') + '">' + esc(f.text) + (f.quote ? ' <q>' + esc(f.quote) + '</q>' : '') + '</li>';
    }).join('') + '</ul>';
    var found = [];
    if (pr.price) found.push('price ' + money(pr.price));
    if (pr.year) found.push('year ' + pr.year);
    if (pr.mileage) found.push(pr.mileage.toLocaleString() + ' ' + pr.mileageUnit);
    if (pr.vins.length) found.push('VIN ' + pr.vins.join(', '));
    if (found.length) h += '<p class="small muted">Found in the ad: ' + esc(found.join(' · ')) + '</p>';
    var v = cur.vehicle;
    if (pr.vins.length === 1 && !v.vin) h += '<button class="btn" data-act="use-ad-vin" data-vin="' + esc(pr.vins[0]) + '">Use VIN ' + esc(pr.vins[0]) + '</button>';
    return h;
  }
  function prepTab() {
    var p = prep(), qs = sellerQuestions(), r = shieldResult(), v = cur.vehicle;
    var h = tip('happy', '<b>Before you go</b>, a 2-minute message to the seller saves wasted trips. Their answers (or silence) tell you a lot.');
    h += importCard();
    h += '<section class="card ask" id="ask-card"><div class="card-head"><h2>' + I('spark') + 'Ask the seller first</h2><span class="tag">Free</span></div>' +
      '<p class="muted small">Picked for ' + esc(/^New car/.test(title(cur)) ? 'any used car' : title(cur)) + '. Untick what you don\'t need. The <span class="flag-ico">!</span> notes are just for you: what a worrying answer sounds like.</p><ul class="qs">';
    qs.forEach(function (x) {
      var on = !p.skip[x.id];
      h += '<li class="q' + (on ? '' : ' off') + '" data-q="' + esc(x.id) + '"><label class="check"><input type="checkbox" data-act="q-toggle"' + (on ? ' checked' : '') + '><span>' + esc(x.text) + '</span></label>' +
        (x.why ? '<small class="why">' + esc(x.why) + '</small>' : '') +
        (x.flag ? '<small class="flag"><span class="flag-ico">!</span>' + esc(x.flag) + '</small>' : '') +
        (p.sent ? '<input class="answer" data-act="q-answer" placeholder="What they said" value="' + esc(p.answers[x.id] || '') + '">' : '') + '</li>';
    });
    h += '</ul><label class="check small"><input type="checkbox" data-act="ask-footer"' + (p.footer ? ' checked' : '') + '><span>Add "Sent with Appraiser Buddy"</span></label>' +
      '<textarea id="ask-msg" rows="8" readonly>' + esc(askText()) + '</textarea>' +
      '<div class="row-btns"><button class="btn primary" data-act="ask-copy">Copy message</button>' + (navigator.share ? '<button class="btn" data-act="ask-share">Share</button>' : '') +
      '<a class="btn" id="ask-sms" data-act="ask-sent" href="' + smsHref() + '">Text it</a></div>' +
      (p.sent ? '<p class="small muted">Sent. Jot down their answers above: they go in your report.</p>' : '') + '</section>';

    h += '<section class="card shield" id="shield-card"><div class="card-head"><h2>' + I('lock') + 'Scam Shield</h2><span class="tag">Free</span></div>' +
      '<p class="muted small">Paste the ad text (and their replies). I check it on your phone for scam signs, wrong VINs and too-good prices. Nothing is sent anywhere.</p>' +
      '<textarea id="listing" data-act="listing" rows="5" placeholder="Paste the listing or the seller\'s messages here">' + esc(p.listing || '') + '</textarea>' +
      '<div id="risk">' + riskHtml(r) + '</div>' +
      (cur.comps && cur.comps.length >= 3 ? '' : '<p class="small muted">Tip: add 3 similar listings on the Price tab and I\'ll also warn you if the price is too good to be true.</p>') +
      '<label class="field"><span>Photo link from the ad (optional)</span><input id="ad-photo" data-act="ad-photo" type="url" inputmode="url" placeholder="https://..." value="' + esc(p.photo || '') + '"></label>' +
      '<div id="img-links">' + imgLinks(p.photo) + '</div>' +
      '<h3>Check in person</h3><div class="checks">' + SH.CHECKS.map(function (c) {
        var val = p.checks[c.id];
        return '<div class="chk ' + (val === true ? 'is-ok' : val === false ? 'is-issue' : '') + '" data-chk="' + c.id + '"><span>' + esc(c.text) + '</span><div class="seg small">' +
          '<button class="seg-btn ok' + (val === true ? ' on' : '') + '" data-act="chk" data-v="1" aria-pressed="' + (val === true) + '">Yes</button>' +
          '<button class="seg-btn issue' + (val === false ? ' on' : '') + '" data-act="chk" data-v="0" aria-pressed="' + (val === false) + '">No</button></div></div>';
      }).join('') + '</div>' +
      '<h3>Free official checks</h3><ul class="links">' + SH.LOOKUPS.map(function (l) {
        return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a> <span class="tag">' + esc(l.region) + '</span></li>';
      }).join('') + '</ul>' + (v.vin ? '<p class="small muted">Your VIN to paste: <b class="mono">' + esc(v.vin) + '</b></p>' : '') +
      '<details class="more"><summary>Stay safe when you meet and pay</summary><ul class="tips">' + SH.SAFETY.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></details></section>';
    h += '<div class="row-btns center"><button class="btn primary" data-act="tab" data-tab="inspect">At the car? Start the walkaround' + I('arrow') + '</button></div>';
    return h;
  }
  function smsHref() { return 'sms:?&body=' + encodeURIComponent(askText()); }
  function imgLinks(u) {
    if (!/^https?:\/\/\S+$/.test(u || '')) return '';
    var e = encodeURIComponent(u);
    return '<p class="small">Is the photo stolen from another ad? <a href="https://lens.google.com/uploadbyurl?url=' + e + '" target="_blank" rel="noopener">Search with Google Lens</a> · <a href="https://tineye.com/search?url=' + e + '" target="_blank" rel="noopener">TinEye</a></p>';
  }
  function refreshAsk() {
    var m = $('#ask-msg'); if (m) m.value = askText();
    var a = $('#ask-sms'); if (a) a.href = smsHref();
  }
  function refreshRisk() { var el = $('#risk'); if (el) el.innerHTML = riskHtml(shieldResult()); }
  function copyText(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied'); }, function () {
      var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast('Copied');
    });
  }
  function markSent() { var p = prep(); if (!p.sent) { p.sent = Date.now(); persist(); setTimeout(render, 50); } }

  // ---------- Import the ad (link, pasted text, screenshots, or shared from another app) ----------
  function importCard() {
    if (imp.car !== cur.id) { imp.found = null; imp.changes = []; imp.err = ''; }
    var ad = cur.ad, h = '<section class="card import" id="import-card"><div class="card-head"><h2>' + I('camera') + 'Import the ad</h2><span class="tag">Free</span></div>';
    if (!imp.found) {
      h += '<p class="muted small">Paste the ad\'s link, or add screenshots of it. I\'ll fill in the car and check the ad for scam signs. Screenshots are read on your phone.</p>' +
        '<div class="vin-row"><label class="field"><span>Ad link (or the ad text)</span><input id="ad-url" type="text" inputmode="url" autocomplete="off" placeholder="https://..." value=""></label>' +
        '<button class="btn primary" data-act="import-link"' + (imp.busy ? ' disabled' : '') + '>Get details</button></div>' +
        '<label class="btn wide' + (imp.busy ? ' disabled' : '') + '">' + I('camera') + 'Add screenshots of the ad<input type="file" accept="image/*" multiple data-act="import-shots" hidden' + (imp.busy ? ' disabled' : '') + '></label>';
    }
    if (imp.busy) h += '<p class="note-line" role="status" id="imp-msg">' + esc(imp.msg) + '</p><div class="progress"><span id="imp-bar" style="width:' + Math.round(imp.frac * 100) + '%"></span></div>';
    if (imp.err) h += '<p class="note-line bad" role="alert">' + esc(imp.err) + '</p>';
    if (imp.found) {
      var m = imp.meta || {};
      h += '<p class="small"><b>From ' + esc(m.source || 'the ad') + '</b>' + (m.title ? ': ' + esc(m.title) : '') + '</p>';
      if (m.note) h += '<p class="note-line warn">' + esc(m.note) + '</p>';
      (imp.found.conflicts || []).forEach(function (c) {
        if (c.field === 'trans') h += '<p class="note-line warn">The ad\'s details say <b>' + (c.spec === 'manual' ? 'manual' : 'automatic') + '</b>, but the seller\'s description says <b>' + (c.text === 'manual' ? 'manual' : 'automatic') + '</b>. Ask which it is: I\'ve left the transmission unticked.</p>';
        if (c.field === 'asking') h += '<p class="note-line warn">The ad\'s price is <b>' + money(c.spec) + '</b>, but the seller\'s description says <b>' + money(c.text) + '</b>. Ask which is the real price before you go: I\'ve left the asking price unticked.</p>';
      });
      if (m.priceChange) {
        var pc = m.priceChange;
        h += '<p class="note-line warn">Price ' + (pc.diff > 0 ? 'up ' : 'down ') + money(Math.abs(pc.diff)) + ' since you last imported it: ' + money(pc.from) + ' on ' + day(pc.since) + ', now ' + money(pc.to) + '.</p>';
      }
      if (m.siteMedian) {
        var askAd = imp.found.price, gap = askAd ? (askAd - m.siteMedian) / m.siteMedian : 0;
        h += '<p class="small muted">' + esc(m.source) + '\'s own price check: similar cars list for about <b>' + money(m.siteMedian) + '</b>' +
          (askAd && Math.abs(gap) >= 0.05 ? ', so this one is ' + Math.round(Math.abs(gap) * 100) + '% ' + (gap < 0 ? 'below' : 'above') + ' that' : '') +
          (m.seller ? ' · ' + esc(m.seller) + ' seller' : '') + '. Add a few similar ads on the Price tab for your own fair price.</p>';
      }
      if (!imp.changes.length) h += '<p class="muted">Nothing new in the ad: it matches what you already have.</p>';
      else {
        h += '<ul class="imp-list">' + imp.changes.map(function (c) {
          return '<li><label class="check"><input type="checkbox" data-act="imp-pick" data-f="' + c.field + '"' + (imp.picks[c.field] ? ' checked' : '') + '><span><small>' + esc(c.label) + '</small><b>' + esc(c.show) + '</b>' +
            (c.current ? '<em>now: ' + esc(c.current) + '</em>' : '') + '</span></label></li>';
        }).join('') + '</ul>';
        if (imp.changes.some(function (c) { return c.current && !c.pick; })) h += '<p class="small muted">Unticked lines differ from what the VIN or you entered. The ad may be wrong, and the Scam Shield below flags mismatches.</p>';
      }
      h += '<div class="row-btns">' + (imp.changes.length ? '<button class="btn primary" data-act="import-apply">Use these</button>' : '') + '<button class="btn" data-act="import-cancel">' + (imp.changes.length ? 'Not now' : 'OK') + '</button></div>';
    } else if (ad && !imp.busy) {
      h += '<p class="small muted">Imported from ' + esc(ad.source) + (ad.url ? ' · <a href="' + esc(ad.url) + '" target="_blank" rel="noopener">open the ad</a>' : '') + ' · ' + new Date(ad.at).toLocaleDateString() + '</p>';
    }
    return h + '</section>';
  }
  function fill(a, b) { var o = {}; Object.keys(b || {}).forEach(function (k) { o[k] = b[k]; }); Object.keys(a || {}).forEach(function (k) { if (a[k] != null) o[k] = a[k]; }); return o; }
  function impStatus(msg, frac) {
    imp.msg = msg; imp.frac = frac;
    var el = $('#imp-msg'), bar = $('#imp-bar');
    if (el) { el.textContent = msg; if (bar) bar.style.width = Math.round(frac * 100) + '%'; } else render();
  }
  function importLink(raw) {
    var s = String(raw || '').trim();
    if (!s) { toast('Paste the ad\'s link first.'); return; }
    var url = L.isUrl(s) ? s : L.firstUrl(s), extra = url ? s.replace(url, '').trim() : s;
    imp.err = '';
    if (!url) { finishImport(L.fromText(s), { source: 'the text you pasted', text: s }); return; }
    var info = L.site(url) || { name: 'the link', fetchable: false };
    var base = fill(L.fromText(extra), L.fromUrl(url));
    var proxy = CFG.listingProxy;
    if (!info.fetchable || !proxy) {
      finishImport(base, { url: url, source: info.name, text: extra, note: info.note || 'I could only read what the link itself says. Add screenshots of the ad for the price, mileage and the rest.' });
      return;
    }
    imp.busy = true; impStatus('Opening the ad on ' + info.name + '…', 0.3);
    readAd(url).then(function (f) {
      imp.busy = false;
      finishImport(fill(fill(L.fromText(extra), f), base), { url: f.url || url, source: info.name, title: f.title, image: f.image, siteMedian: f.siteMedian, seller: f.seller, text: [extra, f.text].filter(Boolean).join('\n') });
    }).catch(function (e) {
      imp.busy = false;
      finishImport(base, { url: url, source: info.name, text: extra, note: 'Couldn\'t open the ad (' + (e.message || 'no answer') + '). I read what the link says: add screenshots for the rest.' });
    });
  }
  // Read an ad through the listing reader. Rejects with the reader's message ("The site said 404", ...).
  function readAd(url) {
    var proxy = CFG.listingProxy;
    return fetch(proxy + (proxy.indexOf('?') >= 0 ? '&' : '?') + 'url=' + encodeURIComponent(url)).then(function (r) {
      return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || ('HTTP ' + r.status)); return j; });
    }).then(function (j) { return L.parseHtml(j.html, j.url || url); });
  }

  // ---------- price tracking ----------
  var checkingPrices = false;
  function day(t) { return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  // Re-read saved ads that are due (or, with `force`, this car's ad) and flag any price change or removed ad.
  function checkPrices(force) {
    if (checkingPrices || !CFG.listingProxy || (navigator.onLine === false)) return Promise.resolve([]);
    var cars = list.filter(function (a) {
      return force ? a.id === cur.id && a.ad && a.ad.url && a.ad.prices && a.ad.prices.length : TR.due(a);
    }).slice(0, 6);
    if (!cars.length) { if (force) toast('Import the ad from a link first, then I can watch its price.'); return Promise.resolve([]); }
    checkingPrices = true;
    var changed = [];
    return cars.reduce(function (p, a) {
      return p.then(function () {
        return readAd(a.ad.url).then(function (f) {
          // A removed ad often redirects to search results: only trust a price read from the same ad.
          if (f.url && !TR.sameAd(f.url, a.ad.url)) { if (TR.markGone(a.ad)) changed.push(a); return; }
          var ch = f.price ? TR.record(a.ad, f.price) : null;
          if (!f.price) a.ad.checked = Date.now();
          if (ch) {
            if (+a.vehicle.asking === ch.from) { a.vehicle.asking = ch.to; a.ad.alert.updatedAsking = true; }
            changed.push(a);
          }
        }, function (e) {
          if (/\b(404|410)\b/.test(e.message || '')) { if (TR.markGone(a.ad)) changed.push(a); }
          else a.ad.checked = Date.now();
        });
      });
    }, Promise.resolve()).then(function () {
      checkingPrices = false;
      ST.save(list);
      if (changed.length) {
        var a = changed[0], al = a.ad.alert;
        toast(al.gone ? 'The ad for ' + title(a) + ' is gone: it may have sold' :
          'Price ' + (al.to > al.from ? 'up' : 'down') + ' ' + money(Math.abs(al.to - al.from)) + ' on ' + title(a) + (changed.length > 1 ? ' (and ' + (changed.length - 1) + ' more)' : ''));
        render();
      } else if (force) {
        var ps = cur.ad.prices; toast('No change: still ' + money(ps[ps.length - 1].price) + ' on ' + (cur.ad.source || 'the ad'));
        render();
      }
      return changed;
    });
  }
  function priceBanner(a) {
    var ad = a.ad, al = ad && ad.alert;
    if (!al || al.seen) return '';
    var src = esc(ad.source || 'the ad'), h;
    if (al.gone) {
      h = '<b>This car\'s ad is gone from ' + src + '.</b><p class="small">It may have sold, or the seller took it down. Call before you go.</p>';
    } else {
      var up = al.to > al.from, d = money(Math.abs(al.to - al.from));
      h = '<b>Price ' + (up ? 'went up ' : 'dropped ') + d + '</b><p class="small">' + src + ' now lists it at <b>' + money(al.to) + '</b>, ' + (up ? 'up' : 'down') + ' from ' + money(al.from) + ' on ' + day(al.since) + '. ' +
        (al.updatedAsking ? 'I\'ve updated your asking price. ' : '') +
        (up ? 'Open with the old price: "It was listed at ' + money(al.from) + ' on ' + day(al.since) + '."' : 'The seller may be keen to sell: a good time to make an offer.') + '</p>' +
        (!al.updatedAsking && +a.vehicle.asking !== al.to ? '<button class="btn primary" data-act="price-use">Use ' + money(al.to) + ' as the asking price</button> ' : '');
    }
    return '<section class="card moved price-alert ' + (al.gone ? 'gone' : al.to > al.from ? 'up' : 'down') + '" id="price-alert">' + I(al.gone ? 'close' : 'spark') + '<div>' + h +
      '<button class="link" data-act="price-seen">Got it</button></div></section>';
  }
  function priceHistoryCard() {
    var ad = cur.ad;
    if (!ad || !ad.prices || !ad.prices.length) return '';
    var ps = ad.prices, tr = TR.trend(ad), canCheck = !!(CFG.listingProxy && ad.url);
    var h = '<section class="card" id="price-history"><div class="card-head"><h2>Ad price</h2>' + (ad.gone ? '<span class="pill bad">Ad gone</span>' : tr ? '<span class="pill ' + (tr.diff > 0 ? 'bad' : tr.diff < 0 ? 'good' : 'warn') + '">' + (tr.diff > 0 ? '↑ ' : tr.diff < 0 ? '↓ ' : '') + money(Math.abs(tr.diff)) + '</span>' : '') + '</div>';
    h += '<ol class="price-hist">' + ps.slice().reverse().map(function (p, i, arr) {
      var prev = arr[i + 1], dd = prev ? p.price - prev.price : 0;
      return '<li><span>' + day(p.at) + '</span><b>' + money(p.price) + '</b>' + (dd ? '<em class="' + (dd > 0 ? 'badtxt' : 'goodtxt') + '">' + (dd > 0 ? '+' : '−') + money(Math.abs(dd)) + '</em>' : '') + '</li>';
    }).join('') + '</ol>';
    if (tr && tr.diff > 0) h += '<p class="small">It was listed at <b>' + money(tr.low) + '</b> on ' + day(tr.lowAt) + '. Use that as your opening: "It was ' + money(tr.low) + ' on ' + day(tr.lowAt) + '."</p>';
    else if (tr && tr.drops) h += '<p class="small">The price has dropped ' + (tr.drops > 1 ? tr.drops + ' times' : 'once') + ' since ' + day(tr.firstAt) + ': the seller may take a lower offer.</p>';
    h += '<p class="small muted">' + (canCheck ? 'I check the ad every few hours while the app is open, and tell you when the price changes or the ad disappears.' + (ad.checked ? ' Last checked ' + day(ad.checked) + ', ' + new Date(ad.checked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.' : '') : 'Import the ad again later to see if the price changed.') + '</p>';
    if (canCheck) h += '<button class="btn" data-act="price-check"' + (checkingPrices ? ' disabled' : '') + '>Check now</button>';
    return h + '</section>';
  }

  function importShots(files, shared) {
    shared = shared || {};
    imp.busy = true; imp.err = ''; impStatus('Getting the text reader ready…', 0.02);
    AB.ocr.read(files, impStatus).then(function (text) {
      imp.busy = false;
      var all = [shared.title, shared.text, text].filter(Boolean).join('\n');
      var f = fill(L.fromText(all), shared.url ? L.fromUrl(shared.url) : {});
      if (!Object.keys(f).length) { imp.err = 'I couldn\'t find car details in those screenshots. Try ones that show the title, price and mileage.'; render(); return; }
      finishImport(f, { url: shared.url || null, source: shared.url ? (L.site(shared.url) || {}).name : 'your screenshots', text: all });
    }).catch(function (e) { imp.busy = false; imp.err = e.message || String(e); render(); });
  }
  function finishImport(found, meta) {
    var p = prep();
    imp.car = cur.id;
    imp.found = found; imp.meta = meta; imp.changes = L.changes(cur.vehicle, found, settings.units); imp.picks = {};
    imp.changes.forEach(function (c) { imp.picks[c.field] = c.pick; });
    // The ad contradicts itself: leave that field unticked and say so.
    (found && found.conflicts || []).forEach(function (c) { imp.picks[c.field] = false; });
    var old = cur.ad && meta.url && TR.sameAd(cur.ad.url, meta.url) ? cur.ad : null;
    cur.ad = { url: meta.url || null, source: meta.source || 'the ad', title: meta.title || null, image: meta.image || null, at: Date.now(),
      prices: old ? old.prices || [] : [], checked: old ? old.checked : null };
    if (meta.url && found && found.price) {
      var ch = TR.record(cur.ad, found.price);
      if (ch) { meta.priceChange = ch; cur.ad.alert.seen = true; }
    }
    adDeal(meta);
    // Feed the Scam Shield: the ad's text (and its photo for the reverse-image search).
    var txt = String(meta.text || meta.title || '').trim().slice(0, 6000);
    if (txt && (p.listing || '').indexOf(txt.slice(0, 200)) < 0) p.listing = (p.listing ? p.listing + '\n\n' : '') + txt;
    if (meta.image && !p.photo) p.photo = meta.image;
    if (!found || !Object.keys(found).length) imp.err = 'I couldn\'t find car details there.';
    persist(); render();
  }
  function applyImport() {
    var v = cur.vehicle, newVin = null;
    imp.changes.forEach(function (c) {
      if (!imp.picks[c.field]) return;
      if (c.field === 'vin') { if (V.clean(c.value) !== v.vin) newVin = V.clean(c.value); return; }
      v[c.field] = c.value;
      if (c.field === 'trans' || (c.field === 'fuel' && c.value === 'ev')) v.transKnown = true;
    });
    var n = imp.changes.filter(function (c) { return imp.picks[c.field]; }).length;
    imp.found = null; imp.changes = []; persist();
    toast(n ? 'Filled in ' + n + ' detail' + (n > 1 ? 's' : '') + ' from the ad' : 'Nothing changed');
    go('home');
    if (newVin) decode(newVin);
  }
  function takeShared() {
    if (!/[?&]share=1/.test(location.search) || !window.caches) return;
    history.replaceState(null, '', location.pathname + '#prep');
    tab = 'prep';
    caches.open('ab-share').then(function (c) {
      return c.match('meta').then(function (r) { return r ? r.json() : null; }).then(function (meta) {
        if (!meta) return;
        var gets = [];
        for (var i = 0; i < meta.files; i++) gets.push(c.match('file-' + i).then(function (r) { return r && r.blob(); }));
        return Promise.all(gets).then(function (blobs) {
          return caches.delete('ab-share').then(function () {
            var files = blobs.filter(Boolean).map(function (b, i) { return new File([b], 'shared-' + i + '.png', { type: b.type || 'image/png' }); });
            go('prep');
            if (files.length) importShots(files, meta);
            else importLink([meta.url, meta.title, meta.text].filter(Boolean).join(' '));
          });
        });
      });
    }).catch(function () {});
  }

  // ---------- Inspect ----------
  function progress(items) {
    var d = done(items), bad = items.filter(function (i) { return st(i.id).status === 'issue'; }).length;
    return '<span class="prog">' + (bad ? '<b class="badtxt">' + bad + ' problem' + (bad > 1 ? 's' : '') + '</b> · ' : '') + d + '/' + items.length + '</span>';
  }
  // ---------- Computer check (OBD2) ----------
  function scanCard() {
    var sc = cur.scan, h = '<section class="card scan" id="scan-card"><div class="card-head"><h2>' + I('chip') + 'Computer check</h2>' + (sc ? '<span class="small muted">' + new Date(sc.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '</span>' : '<span class="tag">New</span>') + '</div>';
    if (scanning) {
      return h + '<p class="note-line" role="status">' + esc(scanMsg) + '</p><div class="progress"><span style="width:' + Math.round(scanFrac * 100) + '%"></span></div></section>';
    }
    if (!sc) {
      h += '<p>A small Bluetooth <b>OBD2 adapter</b> (about $20–30) plugs in under the dashboard and lets me read the car\'s computer, including <b>trouble codes a seller may have erased</b>.</p>' +
        '<ol class="steps"><li>Plug the adapter into the port under the dashboard, near your knees.</li><li>Turn the key to <b>ON</b>, engine off (best before the drive, while the engine is cold).</li><li>Tap <b>Scan the car</b> and pick the adapter.</li></ol>';
    } else {
      var f = scanFindings(), by = {};
      f.forEach(function (x) { by[x.id] = x; });
      var codes = f.filter(function (x) { return /^obd-dtc-/.test(x.id); }).length;
      var tiles = [
        tile('Check-engine light', sc.mil == null ? '–' : sc.mil ? 'ON' : 'Off', sc.mil ? 'bad' : sc.mil === false ? 'good' : ''),
        tile('Trouble codes', String(codes), codes ? 'bad' : 'good'),
        tile('Codes last cleared', sc.distSinceClear != null ? sc.distSinceClear.toLocaleString() + ' km ago' : sc.warmups != null ? sc.warmups + ' warm-ups ago' : '–', by['obd-cleared'] ? (by['obd-cleared'].status === 'ok' ? 'good' : 'bad') : ''),
        tile('Self-checks ready', sc.monitors && sc.monitors.length ? sc.monitors.filter(function (m) { return m.ready; }).length + '/' + sc.monitors.length : '–', by['obd-ready'] ? (by['obd-ready'].status === 'ok' ? 'good' : 'warn') : ''),
        tile('VIN', !sc.vin ? 'n/a' : by['obd-vin'] ? (by['obd-vin'].status === 'ok' ? 'Matches' : 'MISMATCH') : 'Read', by['obd-vin'] ? (by['obd-vin'].status === 'ok' ? 'good' : 'bad') : ''),
        tile(sc.running ? 'Charging' : 'Battery', sc.voltage != null ? sc.voltage + ' V' : '–', by['obd-volt'] ? (by['obd-volt'].status === 'ok' ? 'good' : 'warn') : '')
      ];
      var sneaky = ['obd-cleared', 'obd-erased', 'obd-vin', 'obd-cold'].filter(function (k) { return by[k] && by[k].status === 'issue'; });
      if (sneaky.length) h += tip('worry', '<b>Heads up!</b> ' + (by['obd-erased'] && by['obd-erased'].status === 'issue' ? 'The trouble codes were wiped, but the computer still remembers the fault. ' : by['obd-cleared'] && by['obd-cleared'].status === 'issue' ? 'The codes were cleared very recently. Ask the seller why. ' : '') + (by['obd-vin'] && by['obd-vin'].status === 'issue' ? 'The VIN in the computer doesn\'t match. ' : '') + (by['obd-cold'] && by['obd-cold'].status === 'issue' ? 'The engine was already warm.' : ''));
      h += '<div class="tiles">' + tiles.join('') + '</div>';
      var items = scanItems().sort(function (a, b) { return (st(b.id).status === 'issue') - (st(a.id).status === 'issue'); });
      h += '<div class="scan-items">' + items.map(row).join('') + '</div>';
      h += '<p class="small muted">' + (sc.running ? 'Scanned with the engine running.' : 'Scanned with the engine off. Scan again after the drive with the engine running to check charging and fuel mixture.') + '</p>';
    }
    if (scanErr) h += '<p class="note-line bad" role="alert">' + esc(scanErr) + '</p>';
    var can = OBD.supported() || simName;
    h += '<div class="row-btns"><button class="btn primary" data-act="scan"' + (can ? '' : ' disabled') + '>' + I('chip') + (sc ? 'Scan again' : 'Scan the car') + '</button>' +
      '<button class="btn" data-act="adapter-help">Which adapter?</button></div>';
    if (!can) h += '<p class="note-line warn">This browser can\'t use Bluetooth. Open the app in <b>Chrome on an Android phone</b>. iPhones can\'t connect to these adapters from a web app yet.</p>';
    if (adapterHelp) {
      var ad = CFG.partners && CFG.partners.adapter;
      h += '<div class="how"><p>Get an adapter that says <b>Bluetooth LE</b>, <b>BLE</b> or <b>Bluetooth 4.0</b> (for example Vgate iCar Pro BLE, Veepeak OBDCheck BLE or Vlinker MC+ BLE). Cheap "classic Bluetooth" adapters can\'t talk to a web app.</p>' +
        '<p>The port is on every car from 1996 on (2001 petrol / 2004 diesel in Europe and Canada), usually under the dashboard on the driver\'s side. Ask the seller first; most say yes.</p>' +
        (ad && ad.url ? '<p><a href="' + esc(ad.url) + '" target="_blank" rel="noopener sponsored">' + esc(ad.label) + '</a> <span class="small">(partner link)</span></p>' : '') + '</div>';
    }
    return h + '</section>';
  }
  function tile(label, value, tone) { return '<div class="tile ' + (tone || '') + '"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>'; }

  function runScan() {
    scanning = true; scanErr = ''; scanMsg = 'Pick your adapter in the list…'; scanFrac = 0; render();
    var tp = simName && OBD.SCENARIOS[simName] ? Promise.resolve(OBD.simTransport(OBD.SCENARIOS[simName], 30)) : OBD.connectBle();
    var transport;
    tp.then(function (t) {
      transport = t;
      return OBD.scan(t, function (msg, frac) {
        scanMsg = msg + '…'; scanFrac = frac;
        var el = document.querySelector('#scan-card .note-line'), bar = document.querySelector('#scan-card .progress span');
        if (el) el.textContent = scanMsg; if (bar) bar.style.width = Math.round(frac * 100) + '%';
      });
    }).then(function (sc) {
      if (transport) transport.close();
      cur.scan = sc;
      // Findings set their own check states; the buyer can still change them afterwards.
      Object.keys(cur.state).forEach(function (k) { if (/^obd-/.test(k)) delete cur.state[k]; });
      OBD.analyze(sc, cur.vehicle.vin).forEach(function (f) { cur.state[f.id] = { status: f.status, issue: 'found' }; });
      scanning = false;
      if (sc.vin && !cur.vehicle.vin) { cur.vehicle.vin = sc.vin; persist(); decode(sc.vin); }
      persist(); render();
    }).catch(function (e) {
      if (transport) transport.close();
      scanning = false;
      scanErr = e && e.name === 'NotFoundError' ? 'No adapter chosen. Make sure it\'s plugged in and the key is ON, then try again.' : (e && e.message) || String(e);
      render();
    });
  }

  function inspectTab() {
    var t = tags();
    var gw = gotchaItems().filter(function (i) { return i.leg === 'walkaround'; });
    var h = tip('think', 'Go in <b>daylight</b>, take your time, and tap <b>?</b> on anything you\'re unsure about. Photos of problems back up your offer later.');
    h += scanCard();
    if (gw.length) h += secCard('gw', 'Known issues to check', gw, null);
    CL.WALKAROUND.forEach(function (sec) {
      h += secCard(sec.id, sec.title, sec.items.filter(function (it) { return CL.applies(it, t); }), sec.photo);
      if (sec.id === 'papers') h += maintCard();
    });
    return h;
  }
  // Big services this car should have had by its mileage and age; anything not done goes into the offer.
  function maintCard() {
    var v = cur.vehicle, r = maint(), open = !!openSec.maint;
    var ttl = v.odo ? 'Maintenance due at ' + Number(v.odo).toLocaleString() + ' ' + odoUnit() : 'Maintenance by mileage';
    var h = '<details class="card sec maint" data-sec="maint"' + (open ? ' open' : '') + '><summary><h2>' + esc(ttl) + '</h2>' + progress(r.due) + '</summary>';
    if (!v.odo) {
      h += '<p class="small muted maint-intro">' + (r.known ? 'These are due by age alone. ' : '') + 'Enter the odometer reading on <button class="link" data-act="tab" data-tab="home">Home</button> and I\'ll list the big services this car should have had by now.</p>';
    } else {
      h += '<p class="small muted maint-intro">Typical intervals: the owner\'s manual has the exact ones. Tap <b>Looks good</b> if it\'s been done (best with a receipt), or <b>Problem</b> if it hasn\'t or there\'s no proof, and its cost goes into your offer.</p>';
    }
    if (r.soon.length) {
      h += '<p class="small maint-soon"><b>Coming up soon:</b> ' + r.soon.map(function (x) {
        return esc(x.name) + ' at ' + esc(x.at) + (paid() ? ' (' + range(x.cost) + ')' : '');
      }).join('; ') + '</p>';
    }
    return h + r.due.map(row).join('') + '</details>';
  }
  function secCard(id, ttl, items, photo) {
    var open = openSec[id] !== undefined ? openSec[id] : id === 'gw' || id === 'papers';
    var h = '<details class="card sec" data-sec="' + id + '"' + (open ? ' open' : '') + '><summary><h2>' + esc(ttl) + '</h2>' + progress(items) + '</summary>';
    if (photo) h += '<div class="photo-prompt"><span>' + I('camera') + esc(photo) + '</span>' + photoStrip('sec:' + id) + '</div>';
    return h + items.map(row).join('') + '</details>';
  }

  // ---------- Drive ----------
  function driveTab() {
    var r = cur.route;
    var h = tip('happy', '<b>You</b> drive, not the seller. I\'ll plan a 15-minute loop with side streets, a parking lot, the highway and stop-and-go traffic, because that\'s where problems show up.');
    h += '<section class="card"><h2>Plan the test-drive loop</h2>' +
      '<label class="field"><span>Where\'s the car? (address, or "lat, lon")</span><input id="addr" value="' + esc(cur.addr || '') + '" placeholder="123 Main St, Springfield" autocomplete="street-address"></label>' +
      '<div class="row-btns"><button class="btn" data-act="gps"' + (planning ? ' disabled' : '') + '>' + I('pin') + 'I\'m at the car</button><button class="btn primary" data-act="plan"' + (planning ? ' disabled' : '') + '>' + (r ? 'Plan again' : 'Plan my route') + '</button></div>' +
      (planMsg ? '<p class="note-line" role="status">' + esc(planMsg) + '</p>' : '') +
      (planErr ? '<p class="note-line bad" role="alert">' + esc(planErr) + '</p>' : '') + '</section>';
    if (r) {
      h += '<section class="card route"><div class="stats"><div><b>' + r.totalMin + ' min</b><span>total</span></div><div><b>' + km(r.km) + '</b><span>distance</span></div><div><b>' + km(r.fastKm) + '</b><span>at highway speed</span></div></div>' +
        mapSvg(r) +
        (r.warnings || []).map(function (w) { return '<p class="note-line warn">' + esc(w) + '</p>'; }).join('') +
        '<a class="btn primary big" href="' + esc(r.gmaps) + '" target="_blank" rel="noopener">' + I('drive') + 'Start in Google Maps</a>' +
        '<p class="small muted">Turn-by-turn voice directions, Android Auto and CarPlay. <a href="' + esc(r.osm) + '" target="_blank" rel="noopener">Preview on OpenStreetMap</a></p></section>';
    }
    var leg = cur.leg || 0;
    CL.LEGS.forEach(function (l, i) {
      var items = gotchaItems().filter(function (g) { return g.leg === l.id; }).concat(legItems(l));
      var lr = r && r.legs ? legStats(r, l.id) : '';
      h += '<details class="card leg' + (i === leg ? ' current' : '') + '" data-leg="' + i + '"' + (i === leg ? ' open' : '') + '>' +
        '<summary><span class="legno">' + l.n + '</span><h2>' + esc(l.title) + '</h2>' + progress(items) + '</summary>' +
        '<p class="road">' + esc(speeds(l.road)) + (lr ? ' · ' + lr : '') + '</p><p>' + esc(speeds(l.brief)) + '</p>' +
        '<div class="row-btns"><button class="btn" data-act="say" data-leg="' + i + '">' + I('speaker') + 'Read aloud</button>' +
        (i < CL.LEGS.length - 1 ? '<button class="btn" data-act="next-leg" data-leg="' + i + '">Next leg' + I('arrow') + '</button>' : '<button class="btn primary" data-act="tab" data-tab="price">Check the price' + I('arrow') + '</button>') + '</div>' +
        items.map(row).join('') + '</details>';
    });
    return h;
  }
  function legStats(r, id) {
    var L = r.legs, hasLot = L.length === 3;
    if (id === 'crawl' && hasLot) return '~' + Math.round(L[0].min) + ' min, ' + km(L[0].km);
    if (id === 'lot') return hasLot ? '~' + R.LOT_STOP_MIN + ' min of tests' : 'any quiet lot on the way';
    if (id === 'highway') { var x = hasLot ? L[1] : L[0]; return '~' + Math.round(x.min) + ' min, ' + km(x.km); }
    if (id === 'return') { var y = L[L.length - 1]; return '~' + Math.round(y.min) + ' min, ' + km(y.km); }
    return '';
  }
  function mapSvg(r) {
    var pts = r.path || [];
    if (pts.length < 2) return '';
    var W = 340, H = 210, pad = 18;
    var all = pts.concat([[r.origin.lat, r.origin.lon]]);
    var k = Math.cos(r.origin.lat * Math.PI / 180);
    var xs = all.map(function (p) { return p[1] * k; }), ys = all.map(function (p) { return p[0]; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var sc = Math.min((W - 2 * pad) / ((maxX - minX) || 1e-6), (H - 2 * pad) / ((maxY - minY) || 1e-6));
    var ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
    function P(lat, lon) { return [ox + (lon * k - minX) * sc, H - (oy + (lat - minY) * sc)]; }
    var d = pts.map(function (p, i) { var q = P(p[0], p[1]); return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('');
    function mark(p, label, cls) {
      if (!p) return '';
      var q = P(p.lat, p.lon);
      return '<g class="mk ' + cls + '"><circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="10"/><text x="' + q[0].toFixed(1) + '" y="' + (q[1] + 4).toFixed(1) + '">' + label + '</text></g>';
    }
    return '<svg class="map" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Route sketch">' +
      '<path d="' + d + '" class="line-shadow"/><path d="' + d + '" class="line"/>' +
      (r.stretch && r.stretch.from ? mark(r.stretch.from, 'H', 'hwy') + mark(r.stretch.to, 'H', 'hwy') : mark(r.hwy, 'H', 'hwy')) +
      mark(r.lot, 'P', 'lot') + mark(r.origin, 'S', 'start') + '</svg>' +
      '<p class="legend small muted"><b>S</b> start · <b>P</b> parking lot' + (r.lot && r.lot.name ? ' (' + esc(r.lot.name) + ')' : '') + ' · <b>H</b> highway' + (r.hwy && (r.hwy.ref || r.hwy.name) ? ' (' + esc(r.hwy.ref || r.hwy.name) + ')' : '') + '</p>';
  }

  // ---------- Price ----------
  function priceTab() {
    var v = cur.vehicle, comps = cur.comps || [];
    if (!comps.length) comps = cur.comps = [{}, {}, {}];
    var m = market(), links = M.searchLinks(v);
    var h = allInCard() + priceHistoryCard();
    h += tip('think', 'Find <b>3 to 5 similar cars</b> for sale near you: same model, a year or two either way, similar mileage. Type in their prices and I\'ll work out what this one is worth.');
    h += '<section class="card"><h2>Similar cars for sale</h2>' +
      (links.length ? '<div class="chips">' + links.map(function (l) { return '<a class="chip" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a>'; }).join('') + '</div>' : '<p class="muted">Add the year, make and model on the Home tab to get search links.</p>') +
      '<div class="comps">' + comps.map(function (c, i) {
        return '<div class="comp" data-comp="' + i + '"><span class="comp-n">' + (i + 1) + '</span>' +
          '<label class="field"><span>Price</span><input inputmode="numeric" data-comp-f="price" value="' + esc(c.price || '') + '" placeholder="' + esc(settings.currency) + '"></label>' +
          '<label class="field"><span>Mileage (' + odoUnit() + ')</span><input inputmode="numeric" data-comp-f="odo" value="' + esc(c.odo || '') + '"></label>' +
          '<button class="icon-btn" data-act="del-comp" aria-label="Remove listing ' + (i + 1) + '">' + I('close') + '</button></div>';
      }).join('') + '</div><button class="btn" data-act="add-comp">' + I('plus') + 'Add a listing</button></section>';
    h += '<section class="card" id="market-card">' + marketCard(m) + '</section>';
    return h;
  }
  function marketCard(m) {
    var v = cur.vehicle;
    if (!m) return '<h2>What it\'s worth</h2><p class="muted">Enter at least two prices to see the market price.</p>';
    var h = '<h2>What it\'s worth</h2>';
    if (!paid()) {
      return h + '<div class="big-num">' + money(Math.round(M.median((cur.comps || []).filter(function (c) { return +c.price > 0; }).map(function (c) { return +c.price; })))) + '<small>middle price of your ' + m.n + ' listings</small></div>' +
        '<div class="locked-panel"><p><b>Fair price for this car\'s mileage</b>, whether the asking price is too high, and how that feeds your offer.</p>' + lockBtn('Unlock the fair price') + '</div>';
    }
    var vd = M.verdict(v.asking, m);
    h += '<div class="big-num">' + money(m.lo) + '–' + money(m.hi) + '<small>fair price' + (m.method === 'mileage' ? ' for ' + Number(v.odo).toLocaleString() + ' ' + odoUnit() : ' (median of ' + m.n + ' listings)') + '</small></div>';
    if (v.asking) {
      var lo = Math.min(m.lo, v.asking) * 0.92, hi = Math.max(m.hi, v.asking) * 1.08;
      var pos = function (x) { return ((x - lo) / (hi - lo) * 100).toFixed(1) + '%'; };
      h += '<div class="pricebar"><div class="band" style="left:' + pos(m.lo) + ';width:calc(' + pos(m.hi) + ' - ' + pos(m.lo) + ')"></div><div class="pin ' + vd.key + '" style="left:' + pos(v.asking) + '"><span>Asking ' + money(v.asking) + '</span></div></div>' +
        '<p class="verdict-line ' + vd.key + '">' + esc(vd.label) + (vd.key !== 'fair' ? ': ' + money(Math.abs(vd.diff)) + ' (' + Math.round(Math.abs(vd.pct) * 100) + '%) ' + (vd.diff > 0 ? 'over' : 'under') + ' the middle' : '') + '.</p>';
    } else h += '<p class="muted">Add the asking price on the Home tab to compare.</p>';
    if (m.per10k) h += '<p class="small muted">In your listings, every 10,000 ' + odoUnit() + ' knocks about ' + money(m.per10k) + ' off the price.</p>';
    return h;
  }

  // ---------- Report ----------
  function reportTab() {
    var v = cur.vehicle, m = market();
    var res = S.compute(allItems(), cur.state, v.asking, paid() ? m : null);
    var tone = res.verdict.tone;
    var mood = !res.checked ? 'think' : tone === 'good' ? 'party' : tone === 'bad' ? 'worry' : 'happy';
    var h = brandHeader() + (paid() ? '' : movedPassBanner()) + '<section class="card report-hero ' + tone + '"><div class="score-wrap"><div class="ring ' + tone + '" style="--p:' + res.score + '"><span>' + (res.checked ? res.score : '–') + '</span></div>' +
      '<div><p class="eyebrow">' + esc(title(cur)) + '</p><p class="verdict ' + tone + '">' + (res.checked ? esc(res.verdict.label) : 'Nothing checked yet') + '</p>' +
      '<p class="muted small">' + res.checked + ' of ' + res.total + ' checks done</p></div>' + U.buddy(mood, 64) + '</div>';
    if (res.checked && res.coverage < 0.6) h += '<p class="note-line warn">Less than 60% of the checks are done, so this score may change.</p>';
    if (res.unchecked.length) h += '<p class="note-line warn">Still to check (known issues): ' + res.unchecked.map(function (i) { return esc(i.text); }).join('; ') + '.</p>';
    h += '</section>';

    h += '<section class="card"><h2>What we found</h2>';
    if (!res.findings.length) h += '<p class="muted">No problems flagged yet.</p>';
    else {
      h += '<ul class="findings">' + res.findings.map(function (f) {
        return '<li><div>' + sevChip(f.issue.sev) + '<b>' + esc(f.issue.label) + '</b>' + (f.note ? '<small>' + esc(f.note) + '</small>' : '') + '</div><span class="cost">' + (paid() ? range(f.cost) : '<span class="blur">$000–$000</span>') + '</span></li>';
      }).join('') + '</ul><div class="total"><span>Repairs, roughly</span><b>' + (paid() ? range(res.repair) : '<span class="blur">$0,000–$0,000</span>') + '</b></div>';
    }
    h += '</section>';

    h += sellerCard();
    h += '<section class="card offer"><h2>Your offer</h2>';
    if (!paid()) {
      h += '<div class="locked-panel"><div class="ladder ghost"><div><span>Open at</span><b>$00,000</b></div><div><span>Aim for</span><b>$00,000</b></div><div><span>Walk away</span><b>$00,000</b></div></div>' +
        '<p>Get the <b>exact numbers to offer</b>, a word-for-word <b>script</b> to say or text the seller, and a report to share.</p>' + lockBtn('Unlock my offer') + '</div>';
    } else {
      var o = res.offer;
      if (!o) h += '<p class="muted">Add the asking price on the Home tab to get your offer.</p>';
      else if (o.none) h += '<p class="muted">No costly problems found, so the price is down to the market. Check the Price tab.</p>';
      else {
        h += (o.from === 'market' ? '<p class="small muted">Starting from the market price (' + money(o.base) + '), which is lower than the asking price.</p>' : '') +
          '<div class="ladder">' + (o.opening != null ? '<div class="open"><span>Open at</span><b>' + money(o.opening) + '</b></div>' : '') +
          (o.target != null ? '<div><span>Aim for</span><b>' + money(o.target) + '</b></div><div><span>Walk away above</span><b>' + money(o.walkaway) + '</b></div>' : '') + '</div>';
        if (res.dealbreakers) h += '<p class="note-line bad">A deal-breaker was found. A discount may not cover the risk: walk away, or get a mechanic\'s inspection first.</p>';
      }
      var text = S.script(res, { year: v.year, make: v.make, model: v.model }, settings.currency);
      h += '<h3>What to say</h3><textarea id="script" rows="9" readonly>' + esc(text) + '</textarea>' +
        '<div class="row-btns"><button class="btn primary" data-act="copy">Copy</button>' + (navigator.share ? '<button class="btn" data-act="share">Share</button>' : '') +
        '<button class="btn" data-act="print">Save PDF</button></div>';
    }
    h += '</section>';
    h += flipCard(res);
    h += partnerCard(res);
    h += '<p class="small muted center">Repair figures are rough independent-shop ranges for negotiating, not quotes. For anything major, get a mechanic\'s pre-purchase inspection.</p>';
    return h;
  }
  function sellerCard() {
    var p = prep(), r = shieldResult(), qs = sellerQuestions().filter(function (x) { return (p.answers[x.id] || '').trim(); });
    if (!p.listing && !Object.keys(p.checks).length && !qs.length) return '';
    var k = RISK[r.level], h = '<section class="card" id="seller-card"><div class="card-head"><h2>Seller & listing</h2><span class="pill ' + k[0] + '">' + k[2] + '</span></div>';
    if (r.flags.length) h += '<ul class="flags">' + r.flags.map(function (f) { return '<li class="' + (f.level === 'high' ? 'bad' : 'warn') + '">' + esc(f.text) + '</li>'; }).join('') + '</ul>';
    if (qs.length) h += '<h3>What the seller told you</h3><dl class="answers">' + qs.map(function (x) { return '<dt>' + esc(x.text) + '</dt><dd>' + esc(p.answers[x.id]) + '</dd>'; }).join('') + '</dl>';
    return h + '<p class="small muted">Scam signs don\'t change the condition score, but a high risk means: don\'t buy until it\'s cleared up.</p></section>';
  }
  function partnerCard(res) {
    var p = CFG.partners || {}, items = [];
    if (p.history && p.history.url) items.push('<a class="btn" href="' + esc(p.history.url) + '" target="_blank" rel="noopener sponsored">' + esc(p.history.label) + '</a>');
    if (p.inspection && p.inspection.url && (res.dealbreakers || res.score < 85)) items.push('<a class="btn" href="' + esc(p.inspection.url) + '" target="_blank" rel="noopener sponsored">' + esc(p.inspection.label) + '</a>');
    if (!items.length) return '';
    return '<section class="card"><h2>Before you hand over money</h2><div class="row-btns">' + items.join('') + '</div><p class="small muted">Partner links: we may earn a commission, at no extra cost to you.</p></section>';
  }

  // ---------- passes: restore, transfer, Deal Pass from another phone ----------
  function kindName(k) { return k === 'car' ? 'Deal Pass' : k === 'hunt' ? 'Car Hunt Pass' : 'Pro'; }
  function movedPassBanner() {
    if (paid()) return '';
    var orphan = PASS.unattached(list.map(function (a) { return a.id; })).filter(function (p) { return !p.demo; })[0];
    if (!orphan) return '';
    return '<section class="card moved" id="moved-pass">' + I('spark') + '<div><b>You have a Deal Pass from another phone.</b><p class="small">It was for a car that isn\'t saved here. Use it to unlock ' + esc(title(cur)) + '?</p>' +
      '<button class="btn primary" data-act="attach-pass" data-sid="' + esc(orphan.sid) + '">Use it for this car</button></div></section>';
  }
  function passesCard() {
    var all = PASS.list(), now = Date.now();
    var h = '<details class="card passes" id="passes-card" data-card="passes"' + (openCard.passes ? ' open' : '') + '><summary>' + I('lock') + '<h2>Passes & purchases</h2></summary>';
    if (!all.length) h += '<p class="muted small">No passes on this phone yet.</p>';
    else h += '<ul class="pass-list">' + all.map(function (p) {
      var car = p.kind === 'car' ? list.filter(function (a) { return a.id === (p.moved || p.car); })[0] : null;
      var left = p.exp ? Math.ceil((p.exp - now) / 864e5) : null;
      return '<li><b>' + kindName(p.kind) + (p.demo ? ' (demo)' : '') + '</b><small>' +
        (p.kind === 'car' ? (car ? esc(title(car)) : 'A car from another phone') : 'Every car') + ' · ' +
        (left == null ? 'never expires' : left > 0 ? left + ' day' + (left > 1 ? 's' : '') + ' left' + (p.kind === 'pro' ? ', renews automatically' : '') : 'ended') + '</small></li>';
    }).join('') + '</ul>';
    h += '<div class="row-btns"><button class="btn" data-act="restore">Restore purchases</button>' +
      (PASS.live().length ? '<button class="btn" data-act="transfer">Move to another phone</button>' : '') +
      (PASS.isPro() && CFG.portal ? '<a class="btn" href="' + esc(CFG.portal) + '" target="_blank" rel="noopener">Manage Pro subscription</a>' : '') + '</div></details>';
    return h;
  }
  function openRestore() {
    var el = $('#sheet'), can = !!(CFG.server || PASS.CONFIG.server);
    el.innerHTML = '<div class="sheet-card" role="dialog" aria-modal="true" aria-labelledby="rs-title"><button class="icon-btn close" data-act="close-sheet" aria-label="Close">' + I('close') + '</button>' +
      '<div class="pw-head">' + U.buddy('happy', 72) + '<h2 id="rs-title">Restore your passes</h2><p class="muted">New phone, or cleared your browser? Type the email you used to pay and I\'ll send you a link that brings your passes back.</p></div>' +
      '<div id="restore-body">' + (can
        ? '<label class="field"><span>Email used at checkout</span><input id="restore-email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com"></label>' +
          '<div class="row-btns"><button class="btn primary wide" data-act="restore-send">Email me a restore link</button></div>'
        : '<p class="note-line warn">Restoring by email works once payments are connected. Passes bought in demo mode stay on this phone.</p>') + '</div>' +
      '<p class="small muted center">No account needed: Stripe already knows what you bought. Open the link on the phone you want to use.</p></div>';
    el.hidden = false; document.body.classList.add('no-scroll');
    var f = $('#restore-email'); if (f) f.focus();
  }
  function sendRestore() {
    var input = $('#restore-email'), b = $('[data-act=restore-send]');
    b.disabled = true; b.textContent = 'Sending…';
    PASS.restore(input.value).then(function () {
      $('#restore-body').innerHTML = '<div class="risk good">' + I('check') + '<div><b>Check your email</b><p class="small">If <b>' + esc(input.value.trim()) + '</b> has any passes, the link is on its way. It can take a minute; check spam too.</p></div></div>';
    }, function (e) { b.disabled = false; b.textContent = 'Email me a restore link'; toast(e.message); });
  }
  function transfer() {
    var link = PASS.transferLink(location.href);
    if (!link) { toast('No passes to move.'); return; }
    var done = function () { toast('Link copied. Open it on the other phone. Keep it private: it carries your passes.'); };
    if (navigator.share) navigator.share({ title: 'My Appraiser Buddy passes', url: link }).catch(function () { copyText(link); done(); });
    else { copyText(link); done(); }
  }

  // ---------- FAQ ----------
  function faqCard() {
    var got = (cur.prep && cur.prep.bring) || {};
    return '<details class="card passes" id="faq-card" data-card="faq"' + (openCard.faq ? ' open' : '') + '><summary>' + I('check') + '<h2>FAQ</h2></summary>' +
      '<details class="more" data-card="bring"' + (openCard.bring ? ' open' : '') + '><summary>What should I bring to a test drive?</summary>' +
      CL.BRING.map(function (g) {
        return '<h3 class="bring-h">' + esc(g.title) + '</h3><ul class="bring">' + g.items.map(function (x) {
          var t = '<span><b>' + esc(x.text) + '</b><small>' + esc(x.why) + '</small></span>';
          return '<li>' + (x.no ? t : '<label><input type="checkbox" data-act="bring" value="' + x.id + '"' + (got[x.id] ? ' checked' : '') + '>' + t + '</label>') + '</li>';
        }).join('') + '</ul>';
      }).join('') + '</details>' +
      CL.FAQ.map(function (f) {
        return '<details class="more" id="faq-' + f.id + '"><summary>' + esc(f.q) + (f.on ? ' <span class="tag">Ontario</span>' : '') + '</summary>' +
          f.a.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
          (f.src ? '<p class="small"><a href="' + esc(f.src[1]) + '" target="_blank" rel="noopener">' + esc(f.src[0]) + '</a></p>' : '') + '</details>';
      }).join('') + '<p class="small muted">General information, not legal advice. Rules differ outside Ontario.</p></details>';
  }

  // ---------- backup ----------
  var backingUp = false;
  function lastBackup() { return +localStorage.getItem('ab.backup') || 0; }
  function changedSince(t) { return list.filter(function (a) { return !BK.isBlank(a) && a.updated > t; }).length; }
  function backupCard() {
    var last = lastBackup(), n = changedSince(last), big = list.some(function (a) { return a.updated > last && Object.keys(a.state).length >= 10; });
    var when = last ? 'Last backup ' + new Date(last).toLocaleDateString([], { month: 'short', day: 'numeric' }) + (n ? ' · ' + n + (n > 1 ? ' cars' : ' car') + ' changed since' : ' · up to date') : 'Your cars are only saved on this phone';
    return '<details class="card passes" id="backup-card" data-card="backup"' + (openCard.backup || big ? ' open' : '') + '><summary>' + I('report') + '<h2>Backup</h2></summary>' +
      '<p class="' + (big ? 'note-line warn' : 'small muted') + '" id="backup-when">' + when + (big ? '. You\'ve done a lot of checks, so save a copy.' : '') + '</p>' +
      '<p class="small">One file with every car, note and photo. Keep it somewhere safe, like your email or cloud drive.</p>' +
      '<div class="row-btns"><button class="btn primary" data-act="backup-save">Save a backup</button>' +
      (canSendFile() ? '<button class="btn" data-act="backup-send">Send a copy</button>' : '') +
      '<label class="btn">Restore a backup<input type="file" data-act="backup-open" hidden></label></div>' +
      '<p class="small muted">It holds your notes, addresses and seller messages, so only share it with people you trust. Passes aren\'t in it.</p></details>';
  }
  function canSendFile() {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })); } catch (e) { return false; }
  }
  function readUrl(blob) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(blob); });
  }
  function saveBackup(send) {
    if (backingUp) return;
    var cars = list.filter(function (a) { return !BK.isBlank(a); });
    if (!cars.length) { toast('There\'s nothing to back up yet.'); return; }
    backingUp = true; ST.keep();
    var photos = {}, missing = 0, at = Date.now(), n = 0;
    // One photo at a time, so a full garage doesn't fill the phone's memory.
    cars.reduce(function (p, c) { return p.concat(BK.photoIds(c)); }, []).reduce(function (chain, id) {
      return chain.then(function () { return ST.getPhoto(id); }).then(function (b) {
        if (!(b instanceof Blob)) { missing++; return; }
        return readUrl(b).then(function (u) { photos[id] = u; n++; });
      }, function () { missing++; });
    }, Promise.resolve()).then(function () {
      var parts = BK.build(cars, settings, photos, at), name = 'appraiser-buddy-backup-' + new Date(at).toISOString().slice(0, 10);
      var finish = function (how) {
        try { localStorage.setItem('ab.backup', at); } catch (e) { /* ignore */ }
        if (tab === 'home') { openCard.backup = true; render(); }
        toast(how + ': ' + cars.length + (cars.length > 1 ? ' cars' : ' car') + ', ' + n + (n === 1 ? ' photo' : ' photos') + (missing ? '. ' + missing + ' photo' + (missing > 1 ? 's' : '') + ' couldn\'t be read' : ''));
      };
      var download = function () {
        var url = URL.createObjectURL(new Blob(parts, { type: 'application/json' })), a = document.createElement('a');
        a.href = url; a.download = name + '.json';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        finish('Saved to your downloads');
      };
      if (!send) return download();
      // Phones only share known file types, so the copy goes out as .txt; Restore reads either.
      return navigator.share({ files: [new File(parts, name + '.txt', { type: 'text/plain' })], title: 'Appraiser Buddy backup' }).then(function () { finish('Backup sent'); }, function (e) {
        if (!e || e.name !== 'AbortError') download();
      });
    }).catch(function (e) { toast('Couldn\'t make the backup: ' + (e.message || e)); }).then(function () { backingUp = false; });
  }
  function dataBlob(u) {
    var bin = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: u.slice(5, u.indexOf(';')) });
  }
  function openBackup(file) {
    if (backingUp) return;
    backingUp = true;
    file.text().then(function (t) {
      var b = BK.parse(t), fresh = list.every(BK.isBlank), ids = Object.keys(b.photos);
      if (!confirm('Restore ' + b.cars.length + (b.cars.length > 1 ? ' cars' : ' car') + ' and ' + ids.length + (ids.length === 1 ? ' photo' : ' photos') + (b.made ? ' from ' + new Date(b.made).toLocaleDateString() : '') + '? Cars already on this phone stay. If a car is in both, the newer copy is kept.')) return;
      // Photos first: if the phone runs out of space, the saved cars haven't been touched.
      return ids.reduce(function (chain, id) {
        return chain.then(function () { return ST.getPhoto(id); }).then(function (have) { return have ? null : ST.putPhoto(dataBlob(b.photos[id]), id); });
      }, Promise.resolve()).then(function () {
        var m = BK.merge(list, b.cars);
        if (!ST.save(m.list)) { ST.save(list); throw new Error('this phone is out of space'); }
        list = m.list;
        cur = list.filter(function (a) { return a.id === cur.id; })[0] || list[0];
        ST.setCurrent(cur.id);
        m.dropped.forEach(function (p) { ST.delPhoto(p).catch(function () {}); });
        for (var k in b.settings) if (fresh || settings[k] == null) settings[k] = b.settings[k];
        ST.saveSettings(settings); ST.keep();
        imp.found = null; imp.changes = []; openCard.backup = true;
        go('home');
        toast(m.added + ' added, ' + m.updated + ' updated' + (m.kept ? ', ' + m.kept + ' already up to date' : ''));
      });
    }).catch(function (e) { toast('Couldn\'t restore: ' + (e.message || e)); render(); }).then(function () { backingUp = false; });
  }

  // ---------- all-in price ----------
  function num(s) { return parseInt(String(s).replace(/[^\d]/g, ''), 10) || null; }
  function setDeal(k, val) { cur.deal = cur.deal || {}; cur.deal[k] = val || null; (cur.deal.mine = cur.deal.mine || {})[k] = true; persist(); }
  // What the ad says about the seller and the safety certificate; never over what the shopper typed.
  function adDeal(meta) {
    var d = TL.readDeal([meta.title, meta.text].filter(Boolean).join('\n'), meta.seller), mine = cur.deal && cur.deal.mine || {};
    cur.deal = cur.deal || {};
    ['seller', 'cert', 'certCost'].forEach(function (k) { if (!mine[k] && (d[k] != null || String(meta.text || '').length > 100)) cur.deal[k] = d[k]; });
  }
  // Cars imported before the all-in price existed: read it from the ad text they kept.
  function backfillDeals() {
    var keep = cur;
    list.forEach(function (a) { if (!a.deal && a.prep && a.prep.listing) { cur = a; adDeal({ text: a.prep.listing }); } });
    cur = keep;
  }
  function allIn(res, withRepairs, price) {
    var d = cur.deal || {};
    return TL.allIn({ price: price || cur.vehicle.asking, seller: d.seller, cert: d.cert, certCost: d.certCost, fees: d.fees, wholesale: d.wholesale,
      plates: settings.plates, region: settings.region, taxDealer: settings.taxDealer, taxPrivate: settings.taxPrivate, repairs: withRepairs ? res.repair : null });
  }
  function rankInfo(a, res) {
    var v = a.vehicle, t = allIn(res, true), d = a.deal || {}, risk = 0;
    gotchaItems().forEach(function (g) {
      if (st(g.id).status) return;
      g.issues.forEach(function (i) { risk = Math.max(risk, i.sev === 'dealbreaker' ? 2 : i.sev === 'major' ? 1 : 0); });
    });
    var bad = a.prep && a.prep.listing && SH.phraseFlags(a.prep.listing).some(function (f) { return /been in an accident/.test(f.text); });
    var out = a.status === 'passed' ? 'passed' : a.status === 'sold' ? 'sold' : a.ad && a.ad.gone ? 'gone' : res.dealbreakers ? 'dealbreaker' : null;
    return { id: a.id, mid: t && t.mid, km: v.odo ? (settings.units === 'mi' ? v.odo * 1.609 : v.odo) : null, year: v.year, score: res.score, checked: res.checked, cert: d.cert, risk: risk, accident: bad, out: out };
  }
  var OUT = { passed: 'Ruled out', sold: 'Sold', gone: 'Ad is gone', dealbreaker: 'Deal-breaker found', 'no-price': 'Add the asking price to rank it' };
  function rankChips(k) {
    var c = k.out ? ['<span class="pill ' + (k.out === 'no-price' ? 'warn' : 'bad') + '">' + OUT[k.out] + '</span>'] :
      k.plus.map(function (x) { return '<span class="pill good">' + esc(x) + '</span>'; }).concat(k.minus.map(function (x) { return '<span class="pill warn">' + (x.over ? money(x.over) + ' over budget' : esc(x)) + '</span>'; }));
    return c.length ? '<div class="g-chips">' + c.join('') + '</div>' : '';
  }
  function allInLine() {
    var t = allIn(null, false);
    return t ? '<button class="link allin-line" data-act="tab" data-tab="price">' + I('arrow') + 'Really costs about ' + range(t.total) + ' with tax and fees</button>' : '';
  }
  function allInCard() {
    var d = cur.deal || {}, on = settings.region !== 'other';
    return '<section class="card" id="allin-card"><h2>All-in price</h2><div id="allin-out">' + allInOut() + '</div><div class="grid">' +
      select('d-seller', 'Who\'s selling it?', d.seller || '', [['', 'Not sure'], ['dealer', 'Dealer'], ['private', 'Private seller']]) +
      select('d-cert', 'Safety certificate', d.cert || '', [['', 'Not sure'], ['yes', 'Included'], ['no', 'Not included']]) +
      (d.cert === 'no' ? field('d-certCost', d.seller === 'dealer' ? 'Their certification price' : 'Cost to certify it', d.certCost, 'inputmode="numeric"') : '') +
      field('d-fees', d.seller === 'dealer' ? 'Dealer fees (admin, etc.)' : 'Other fees', d.fees, 'inputmode="numeric"') +
      (on && d.seller !== 'dealer' ? field('d-wholesale', 'Wholesale value (on the UVIP)', d.wholesale, 'inputmode="numeric"') : '') + '</div>' +
      '<details class="more" data-card="tax"' + (openCard.tax || (!on && settings.taxDealer == null && settings.taxPrivate == null) ? ' open' : '') + '><summary>Tax and plates</summary><div class="grid">' +
      select('s-region', 'Where you\'ll register it', settings.region, Object.keys(TL.REGIONS).map(function (k) { return [k, TL.REGIONS[k].label]; })) +
      field('s-plates', 'Plates and registration', settings.plates, 'inputmode="numeric"') +
      (on ? '' : field('s-taxDealer', 'Tax at a dealer (%)', settings.taxDealer, 'inputmode="decimal"') + field('s-taxPrivate', 'Tax on a private sale (%)', settings.taxPrivate, 'inputmode="decimal"')) + '</div></details></section>';
  }
  function allInOut() {
    var res = S.compute(allItems(), cur.state, cur.vehicle.asking, paid() ? market() : null), t = allIn(res, paid());
    if (!t) return '<p class="muted">Add the asking price on the Home tab to see what it really costs.</p>';
    var h = '<div class="big-num">' + range(t.total) + '<small>' + (paid() && res.repair[1] ? 'to buy it, register it and fix what you found' : 'to buy it and put it on the road') + '</small></div><ul class="allin">' +
      t.lines.map(function (l) { return '<li><span>' + esc(l.label) + (l.note ? '<small>' + esc(l.note) + '</small>' : '') + '</span><b>' + (l.cost[1] ? range(l.cost) : money(0)) + '</b></li>'; }).join('') +
      (!paid() && res.repair[1] ? '<li><span>Repairs you found</span>' + lockBtn('See the cost') + '</li>' : '') + '</ul>';
    var o = res.offer;
    if (paid() && o && !o.none && o.target) h += '<p class="small">Buy it at your target of <b>' + money(o.target) + '</b> and the total is about <b>' + range(allIn(res, true, o.target).total) + '</b>.</p>';
    if (settings.budget && t.mid > settings.budget) h += '<p class="note-line warn">That\'s about ' + money(t.mid - settings.budget) + ' over your ' + money(settings.budget) + ' budget.</p>';
    return h + t.ask.map(function (x) { return '<p class="small muted">' + esc(x) + '</p>'; }).join('');
  }
  function refreshAllIn() { var el = $('#allin-out'); if (el) el.innerHTML = allInOut(); }

  // ---------- Pro: your business on reports, flip math, garage ----------
  function biz() { return settings.biz || {}; }
  function businessCard() {
    var b = biz(), pro = PASS.isPro();
    var h = '<details class="card biz" id="biz-card" data-card="biz"' + (openCard.biz ? ' open' : '') + '><summary>' + I('spark') + '<h2>Your business</h2><span class="tag">Pro</span></summary>';
    if (!pro) return h + '<p class="small">Inspecting cars for clients or flipping them? <b>Pro</b> puts your business name, logo and contact details on every report, and adds a garage with deal status, flip profit and a spreadsheet export.</p>' + lockBtn('See Pro') + '</details>';
    h += '<p class="muted small">Shown at the top of your reports and PDFs.</p><div class="grid">' +
      field('b-name', 'Business name', b.name, 'autocomplete="organization"') + field('b-phone', 'Phone', b.phone, 'type="tel" autocomplete="tel"') +
      field('b-email', 'Email', b.email, 'type="email" autocomplete="email"') + field('b-web', 'Website', b.web, 'type="url" inputmode="url"') + '</div>' +
      '<div class="logo-row">' + (b.logo ? '<img class="biz-logo" src="' + esc(b.logo) + '" alt="Your logo">' : '') +
      '<label class="btn">' + I('camera') + (b.logo ? 'Change logo' : 'Add your logo') + '<input type="file" accept="image/*" data-act="biz-logo" hidden></label>' +
      (b.logo ? '<button class="link" data-act="biz-logo-del">Remove</button>' : '') + '</div></details>';
    return h;
  }
  function brandHeader() {
    var b = biz();
    if (!PASS.isPro() || !b.name) return '';
    var contact = [b.phone, b.email, b.web].filter(Boolean).map(esc).join(' · ');
    return '<section class="card biz-head" id="brand-card"><div class="brand-row">' + (b.logo ? '<img class="biz-logo" src="' + esc(b.logo) + '" alt="">' : '') +
      '<div><b>' + esc(b.name) + '</b>' + (contact ? '<small>' + contact + '</small>' : '') + '</div></div>' +
      '<div class="grid">' + field('c-client', 'Prepared for', cur.client, 'autocomplete="off" placeholder="Client name"') +
      field('c-date', 'Inspection date', cur.inspected || new Date().toISOString().slice(0, 10), 'type="date"') + '</div>' +
      '<p class="print-only small">Vehicle inspection report by ' + esc(b.name) + ' for ' + esc(cur.client || 'the buyer') + ', ' + esc(cur.inspected || new Date().toISOString().slice(0, 10)) + '.</p></section>';
  }
  function flip(res, a) {
    a = a || cur;
    var o = res.offer, resale = +a.resale || 0, fees = +a.fees || 0;
    if (!resale || !o || o.none || o.target == null) return null;
    var fix = Math.round((res.repair[0] + res.repair[1]) / 2);
    return { resale: resale, fix: fix, fees: fees, atTarget: resale - o.target - fix - fees, atWalk: resale - o.walkaway - fix - fees, buy: o.target };
  }
  function flipCard(res) {
    if (!PASS.isPro()) return '';
    var f = flip(res);
    var h = '<section class="card flip" id="flip-card"><div class="card-head"><h2>Flip math</h2><span class="tag">Pro</span></div><div class="grid">' +
      field('c-resale', 'You could sell it for', cur.resale, 'inputmode="numeric" placeholder="' + esc(settings.currency) + '"') +
      field('c-fees', 'Fees, detailing, safety', cur.fees, 'inputmode="numeric" placeholder="' + esc(settings.currency) + '0"') + '</div><div id="flip-out">' + flipOut(f) + '</div></section>';
    return h;
  }
  function flipOut(f) {
    if (!f) return '<p class="small muted">Add the asking price and what you could resell it for to see your profit.</p>';
    var tone = function (n) { return n >= 1000 ? 'good' : n >= 0 ? 'warn' : 'bad'; };
    return '<div class="ladder"><div class="' + tone(f.atTarget) + '"><span>Profit if you buy at ' + money(f.buy) + '</span><b>' + money(f.atTarget) + '</b></div>' +
      '<div class="' + tone(f.atWalk) + '"><span>At your walk-away price</span><b>' + money(f.atWalk) + '</b></div></div>' +
      '<p class="small muted">Resale ' + money(f.resale) + ' − buy − repairs (about ' + money(f.fix) + ')' + (f.fees ? ' − fees ' + money(f.fees) : '') + '.</p>';
  }
  function summary(a) {
    var keep = cur; cur = a;
    try {
      var m = market(), res = S.compute(allItems(), a.state, a.vehicle.asking, m);
      return { res: res, market: m, flip: flip(res, a), all: allIn(res, PASS.has(a.id)), rank: rankInfo(a, res) };
    } finally { cur = keep; }
  }
  var STATUS = [['looking', 'Looking'], ['offered', 'Offer made'], ['bought', 'Bought'], ['passed', 'Passed'], ['sold', 'Sold']];
  function garageTab() {
    var pro = PASS.isPro();
    var sums = {}, ranked, place = 0;
    list.forEach(function (a) { sums[a.id] = summary(a); });
    ranked = TL.rank(list.map(function (a) { return sums[a.id].rank; }), { budget: settings.budget });
    var h = tip('happy', '<b>Your shortlist.</b> Ranked by real cost, condition, mileage, age and safety certificate. Tap a car to open it.');
    h += '<section class="card"><div class="grid">' + field('s-budget', 'Most you\'ll spend, all-in', settings.budget, 'inputmode="numeric" placeholder="' + esc(settings.currency) + '"') + '</div></section>';
    h += '<section class="card"><div class="card-head"><h2>' + list.length + ' car' + (list.length > 1 ? 's' : '') + '</h2>' + (pro ? '<button class="btn" data-act="csv">Export spreadsheet</button>' : '<span class="tag">Pro: status, profit, export</span>') + '</div><ul class="garage">';
    ranked.forEach(function (k) {
      var a = list.filter(function (x) { return x.id === k.id; })[0], sm = sums[a.id], r = sm.res, show = PASS.has(a.id) || pro;
      if (!k.out) place++;
      h += '<li class="g-car' + (a.id === cur.id ? ' current' : '') + (k.out && k.out !== 'no-price' ? ' out' : '') + '" data-car="' + esc(a.id) + '"><button class="g-open" data-act="open-car">' +
        U.ring(r.checked ? r.score / 100 : 0, r.checked ? String(r.score) : '–', r.verdict.tone === 'good' ? 'full' : r.verdict.tone === 'bad' ? 'bad' : '') +
        '<span><b>' + (k.out ? '' : '<em class="g-rank">' + place + '</em>') + esc(title(a)) + '</b>' +
        (sm.all ? '<small class="g-all"><b>' + range(sm.all.total) + '</b> all-in' + (!show && r.repair[1] ? ' + repairs' : '') + (a.vehicle.odo ? ' · ' + Number(a.vehicle.odo).toLocaleString() + ' ' + odoUnit() : '') + '</small>' : '') +
        '<small>' + (a.vehicle.asking ? 'Asking ' + money(a.vehicle.asking) : 'No price yet') + (r.checked ? ' · ' + esc(r.verdict.label.split(':')[0]) : '') + priceTag(a) + '</small>' +
        (r.offer && r.offer.target != null && !r.offer.none ? '<small>Aim for ' + (show ? money(r.offer.target) : '<span class="blur">$00,000</span>') + '</small>' : '') + '</span></button>' + rankChips(k) +
        '<div class="g-acts">' + (a.ad && a.ad.url ? '<a class="link" href="' + esc(a.ad.url) + '" target="_blank" rel="noopener">View ad</a>' : '') +
        (k.out && k.out !== 'passed' ? '' : '<button class="link" data-act="rule-out">' + (k.out ? 'Put back' : 'Rule out') + '</button>') + '</div>';
      if (pro) {
        h += '<div class="g-pro"><select data-act="car-status" aria-label="Status">' + STATUS.map(function (x) { return '<option value="' + x[0] + '"' + ((a.status || 'looking') === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
          (sm.flip ? '<span class="pill ' + (sm.flip.atTarget >= 1000 ? 'good' : sm.flip.atTarget >= 0 ? 'warn' : 'bad') + '">Profit ' + money(sm.flip.atTarget) + '</span>' : '') + '</div>';
      }
      h += '</li>';
    });
    h += '</ul>' + (pro ? '' : '<div class="unlock-row">' + lockBtn('Track deals with Pro') + '</div>') + '</section>';
    return h;
  }
  function priceTag(a) {
    if (a.ad && a.ad.gone) return ' · <span class="badtxt">ad gone</span>';
    var t = a.ad && TR.trend(a.ad);
    return t && t.diff ? ' · <span class="' + (t.diff > 0 ? 'badtxt' : 'goodtxt') + '">' + (t.diff > 0 ? '↑ ' : '↓ ') + money(Math.abs(t.diff)) + '</span>' : '';
  }
  function csv() {
    var head = ['Car', 'VIN', 'Year', 'Make', 'Model', 'Trim', 'Odometer', 'Asking', 'All-in low', 'All-in high', 'Score', 'Verdict', 'Repairs low', 'Repairs high', 'Fair price', 'Open at', 'Aim for', 'Walk away above', 'Status', 'Resale', 'Profit at aim', 'Ad link', 'Updated'];
    var rows = list.map(function (a) {
      var sm = summary(a), r = sm.res, v = a.vehicle, o = r.offer || {};
      return [title(a), v.vin, v.year, v.make && V.titleCase(v.make), v.model, v.trim, v.odo, v.asking, sm.all ? sm.all.total[0] : '', sm.all ? sm.all.total[1] : '', r.checked ? r.score : '', r.checked ? r.verdict.label : '',
        r.repair[0], r.repair[1], sm.market && sm.market.fair ? Math.round(sm.market.fair) : '', o.opening, o.target, o.walkaway,
        (STATUS.filter(function (x) { return x[0] === (a.status || 'looking'); })[0] || [])[1], a.resale, sm.flip ? sm.flip.atTarget : '', a.ad && a.ad.url, new Date(a.updated).toISOString().slice(0, 10)];
    });
    var text = [head].concat(rows).map(function (r) {
      return r.map(function (c) { c = c == null ? '' : String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
    }).join('\r\n');
    var url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'appraiser-buddy-cars-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    return text;
  }
  // Logos stay PNG (keeps transparency), at most 320 px.
  function setLogo(file) {
    new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 320 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/png'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('That file isn\'t an image the browser can read')); };
      img.src = url;
    }).then(function (url) { settings.biz = biz(); settings.biz.logo = url; ST.saveSettings(settings); render(); }, function (e) { toast(e.message); });
  }

  // ---------- paywall ----------
  function openPaywall() {
    var pr = CFG.prices || PASS.CONFIG.prices, demo = PASS.demo();
    var el = $('#sheet');
    el.innerHTML = '<div class="sheet-card" role="dialog" aria-modal="true" aria-labelledby="pw-title"><button class="icon-btn close" data-act="close-sheet" aria-label="Close">' + I('close') + '</button>' +
      '<div class="pw-head">' + U.buddy('party', 84) + '<h2 id="pw-title">Know exactly what to pay</h2><p class="muted">It\'s easy to overpay or miss a costly problem. A pass shows you the numbers.</p></div>' +
      '<ul class="perks">' + ['Repair cost for every problem you flag', 'All known issues for this model, with costs', 'Fair price for this car\'s mileage', 'Your offer numbers and a word-for-word script', 'Shareable PDF report'].map(function (t) { return '<li>' + I('check') + t + '</li>'; }).join('') + '</ul>' +
      '<div class="plans">' +
      plan('hunt', 'Car Hunt Pass', pr.hunt, 'Every car you check for 30 days', true) +
      plan('car', 'Deal Pass', pr.car, 'Just this car, forever', false) + '</div>' +
      '<p class="small muted center">One-time payment. <b>No subscription, nothing renews.</b><br>For comparison: a history report is $30–50, a mobile inspection about $220.</p>' +
      '<div class="pro-plan"><div><b>Pro</b> <span class="tag">For flippers & inspectors</span><small>Unlimited cars, your logo on reports, deal tracking, flip profit and spreadsheet export. Cancel anytime.</small></div>' +
      '<button class="btn" data-act="buy" data-kind="pro">' + esc(pr.pro) + '</button></div>' +
      '<p class="small center"><button class="link" data-act="restore">Already bought a pass? Restore it</button></p>' +
      (demo ? '<p class="small center demo-note">Demo mode: payments aren\'t connected yet, so choosing a pass unlocks it for testing.</p>' : '') + '</div>';
    el.hidden = false;
    document.body.classList.add('no-scroll');
    var f = el.querySelector('.plan'); if (f) f.focus();
  }
  function plan(kind, name, price, sub, best) {
    return '<button class="plan' + (best ? ' best' : '') + '" data-act="buy" data-kind="' + kind + '">' + (best ? '<span class="ribbon">Most popular</span>' : '') +
      '<b>' + name + '</b><span class="price">' + esc(price) + '</span><small>' + sub + '</small></button>';
  }
  function closeSheet() { $('#sheet').hidden = true; document.body.classList.remove('no-scroll'); }
  function buy(kind) {
    var url = PASS.checkoutUrl(kind, cur.id);
    if (url) { location.href = url; return; }
    PASS.demoUnlock(kind, cur.id);
    closeSheet(); render(); toast('Unlocked (demo)');
  }

  // ---------- photos ----------
  var urlCache = {};
  function loadThumbs() {
    document.querySelectorAll('img[data-photo]').forEach(function (img) {
      var id = img.dataset.photo;
      if (urlCache[id]) { img.src = urlCache[id]; return; }
      ST.getPhoto(id).then(function (b) { if (b) { urlCache[id] = URL.createObjectURL(b); img.src = urlCache[id]; } }).catch(function () {});
    });
  }
  function addPhoto(input) {
    var file = input.files && input.files[0];
    if (!file) return;
    var owner = input.closest('.photos').dataset.owner;
    ST.keep();
    ST.resize(file).then(function (b) { return ST.putPhoto(b); }).then(function (pid) {
      (cur.photos[owner] = cur.photos[owner] || []).push(pid);
      persist(); refreshPhotos(owner);
    }).catch(function (e) { toast(e.message || 'Couldn\'t save the photo.'); });
  }
  function delPhoto(pid, owner) {
    cur.photos[owner] = (cur.photos[owner] || []).filter(function (x) { return x !== pid; });
    persist(); ST.delPhoto(pid).catch(function () {}); refreshPhotos(owner);
  }
  function refreshPhotos(owner) {
    var el = document.querySelector('.photos[data-owner="' + CSS.escape(owner) + '"]');
    if (el) { el.outerHTML = photoStrip(owner); loadThumbs(); }
  }

  // ---------- events ----------
  function rerow(id) {
    var el = document.getElementById('row-' + id), it = itemById(id);
    if (el && it) { el.outerHTML = row(it); loadThumbs(); }
    document.querySelectorAll('details.sec, details.leg').forEach(function (d) {
      var items = Array.prototype.map.call(d.querySelectorAll('.item'), function (n) { return itemById(n.dataset.item); }).filter(Boolean);
      var p = d.querySelector('summary .prog');
      if (p) p.outerHTML = progress(items);
    });
  }

  document.addEventListener('click', function (e) {
    if (e.target.id === 'sheet') { closeSheet(); return; }
    var b = e.target.closest('[data-act]');
    if (b && b.tagName !== 'INPUT') {
      var act = b.dataset.act, itemEl = b.closest('[data-item]'), id = itemEl && itemEl.dataset.item;
      if (act === 'status') {
        var s = cur.state[id] = cur.state[id] || {};
        s.status = s.status === b.dataset.v ? '' : b.dataset.v;
        if (s.status === 'issue' && !s.issue) s.issue = itemById(id).issues[0].id;
        persist(); rerow(id);
        if (s.status === 'ok' && navigator.vibrate) navigator.vibrate(8);
      } else if (act === 'how') { openHow[id] = !openHow[id]; rerow(id); }
      else if (act === 'reset-cost') { delete cur.state[id].cost; persist(); rerow(id); }
      else if (act === 'del-photo') delPhoto(b.dataset.photoId, b.closest('.photos').dataset.owner);
      else if (act === 'decode') decode();
      else if (act === 'scan') runScan();
      else if (act === 'adapter-help') { adapterHelp = !adapterHelp; render(); }
      else if (act === 'plan') planFromAddress();
      else if (act === 'gps') planFromGps();
      else if (act === 'say') say(+b.dataset.leg);
      else if (act === 'next-leg') {
        cur.leg = +b.dataset.leg + 1; persist(); render();
        var n = document.querySelector('details.leg.current'); if (n) n.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (settings.voice) say(cur.leg);
      }
      else if (act === 'tab') go(b.dataset.tab);
      else if (act === 'paywall') openPaywall();
      else if (act === 'close-sheet') closeSheet();
      else if (act === 'buy') buy(b.dataset.kind);
      else if (act === 'restore') openRestore();
      else if (act === 'restore-send') sendRestore();
      else if (act === 'transfer') transfer();
      else if (act === 'attach-pass') { if (PASS.attach(b.dataset.sid, cur.id)) { render(); toast('Deal Pass moved to this car'); } }
      else if (act === 'open-car') { cur = list.filter(function (a) { return a.id === b.closest('[data-car]').dataset.car; })[0] || cur; decodeMsg = planErr = planMsg = ''; persist(); go('home'); }
      else if (act === 'price-seen') { if (cur.ad && cur.ad.alert) cur.ad.alert.seen = true; persist(); render(); }
      else if (act === 'price-use') { var al0 = cur.ad && cur.ad.alert; if (al0) { cur.vehicle.asking = al0.to; al0.seen = true; persist(); render(); toast('Asking price set to ' + money(al0.to)); } }
      else if (act === 'price-check') { checkPrices(true); render(); }
      else if (act === 'rule-out') { var ro = list.filter(function (a) { return a.id === b.closest('[data-car]').dataset.car; })[0]; if (ro) { ro.status = ro.status === 'passed' ? 'looking' : 'passed'; ST.save(list); render(); } }
      else if (act === 'backup-save') saveBackup(false);
      else if (act === 'backup-send') saveBackup(true);
      else if (act === 'csv') { csv(); toast('Spreadsheet downloaded'); }
      else if (act === 'biz-logo-del') { delete biz().logo; ST.saveSettings(settings); render(); }
      else if (act === 'add-comp') { (cur.comps = cur.comps || []).push({}); persist(); render(); var ins = document.querySelectorAll('.comp input'); if (ins.length) ins[ins.length - 2].focus(); }
      else if (act === 'del-comp') { cur.comps.splice(+b.closest('[data-comp]').dataset.comp, 1); persist(); render(); }
      else if (act === 'copy') copy();
      else if (act === 'share') navigator.share({ title: 'Offer: ' + title(cur), text: $('#script').value }).catch(function () {});
      else if (act === 'print') window.print();
      else if (act === 'new') { cur = ST.blank(); list.unshift(cur); decodeMsg = planErr = planMsg = ''; persist(); go('home'); }
      else if (act === 'delete') removeCurrent();
      else if (act === 'clear-demo') { PASS.clearDemo(); render(); }
      else if (act === 'ask-copy') { copyText(askText()); markSent(); }
      else if (act === 'ask-share') { navigator.share({ text: askText() }).then(markSent, function () {}); }
      else if (act === 'ask-sent') { markSent(); return; }
      else if (act === 'chk') {
        var ck = b.closest('[data-chk]').dataset.chk, pc = prep().checks, nv = b.dataset.v === '1';
        if (pc[ck] === nv) delete pc[ck]; else pc[ck] = nv;
        persist(); render();
      }
      else if (act === 'use-ad-vin') decode(b.dataset.vin);
      else if (act === 'go-import') { go('prep'); var ai = $('#ad-url'); if (ai) ai.focus(); }
      else if (act === 'import-link') importLink($('#ad-url').value);
      else if (act === 'import-apply') applyImport();
      else if (act === 'import-cancel') { imp.found = null; imp.changes = []; imp.err = ''; render(); }
      return;
    }
    var tb = e.target.closest('.tabbar button');
    if (tb) go(tb.dataset.tab);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
    if (e.key === 'Enter' && e.target.id === 'ad-url') importLink(e.target.value);
  });

  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d.dataset) return;
    if (d.dataset.sec) openSec[d.dataset.sec] = d.open;
    if (d.dataset.more) showDetails = d.open;
    if (d.dataset.card) openCard[d.dataset.card] = d.open;
    if (d.dataset.leg && d.open && +d.dataset.leg !== cur.leg) {
      cur.leg = +d.dataset.leg; persist();
      document.querySelectorAll('details.leg').forEach(function (x) { x.classList.toggle('current', x === d); });
    }
  }, true);

  document.addEventListener('change', function (e) {
    var el = e.target, act = el.dataset.act, itemEl = el.closest('[data-item]'), id = itemEl && itemEl.dataset.item;
    if (act === 'pick') { cur.state[id].issue = el.value; delete cur.state[id].cost; persist(); rerow(id); return; }
    if (act === 'photo') { addPhoto(el); return; }
    if (act === 'bring') { var pb = prep(); (pb.bring = pb.bring || {})[el.value] = el.checked; persist(); return; }
    if (act === 'backup-open') { if (el.files && el.files[0]) openBackup(el.files[0]); return; }
    if (act === 'biz-logo') { if (el.files && el.files[0]) setLogo(el.files[0]); return; }
    if (act === 'car-status') { var ca = list.filter(function (a) { return a.id === el.closest('[data-car]').dataset.car; })[0]; if (ca) { ca.status = el.value; ST.save(list); render(); } return; }
    if (act === 'import-shots') { if (el.files && el.files.length) importShots(el.files); return; }
    if (act === 'imp-pick') { imp.picks[el.dataset.f] = el.checked; return; }
    if (act === 'q-toggle') {
      var qid = el.closest('[data-q]').dataset.q, sk = prep().skip;
      if (el.checked) delete sk[qid]; else sk[qid] = true;
      el.closest('[data-q]').classList.toggle('off', !el.checked); persist(); refreshAsk(); return;
    }
    if (act === 'ask-footer') { prep().footer = el.checked; persist(); refreshAsk(); return; }
    if (el.id === 'pick') { cur = list.filter(function (a) { return a.id === el.value; })[0]; decodeMsg = planErr = planMsg = ''; persist(); render(); return; }
    if (el.dataset.compF) { $('#market-card').innerHTML = marketCard(market()); return; }
    var f = el.dataset.field;
    if (!f) return;
    if (/^b-/.test(f)) { settings.biz = biz(); settings.biz[f.slice(2)] = el.value.trim(); ST.saveSettings(settings); return; }
    if (f === 'c-client') { cur.client = el.value.trim(); persist(); return; }
    if (f === 'c-date') { cur.inspected = el.value; persist(); return; }
    if (f === 'c-resale' || f === 'c-fees') return;
    if (/^d-/.test(f)) { if (el.tagName === 'SELECT') { setDeal(f.slice(2), el.value); render(); } return; }
    if (f === 's-region') { settings.region = el.value; ST.saveSettings(settings); render(); return; }
    if (f === 's-budget') { settings.budget = num(el.value); ST.saveSettings(settings); render(); return; }
    if (/^s-(plates|taxDealer|taxPrivate)$/.test(f)) return;
    if (f === 's-units') { settings.units = el.value; ST.saveSettings(settings); render(); return; }
    if (f === 's-voice') { settings.voice = el.value === 'on'; ST.saveSettings(settings); return; }
    if (f === 's-currency') { settings.currency = el.value.trim() || '$'; ST.saveSettings(settings); render(); return; }
    if (f === 'trans') cur.vehicle.transKnown = true;
    if (f === 'fuel' && el.value === 'ev') cur.vehicle.transKnown = true;
    setField(f, el.value);
    persist();
    if (/^(year|make|model|trim|disp|trans|fuel|drive|asking|odo)$/.test(f)) render();
  });
  document.addEventListener('input', function (e) {
    var el = e.target, act = el.dataset.act, itemEl = el.closest('[data-item]'), id = itemEl && itemEl.dataset.item;
    if (act === 'note') { cur.state[id].note = el.value; persist(); }
    else if (act === 'cost') {
      var s = cur.state[id], it = itemById(id);
      var iss = it.issues.filter(function (x) { return x.id === s.issue; })[0] || it.issues[0];
      var c = (s.cost || iss.cost).slice();
      c[+el.dataset.i] = Math.max(0, +el.value || 0);
      if (c[0] > c[1]) c[1] = c[0];
      s.cost = c; persist();
    } else if (el.id === 'addr') { cur.addr = el.value; persist(); }
    else if (el.dataset.field === 'c-resale' || el.dataset.field === 'c-fees') {
      cur[el.dataset.field.slice(2)] = parseInt(el.value.replace(/[^\d]/g, ''), 10) || null; persist();
      var v0 = cur.vehicle, r0 = S.compute(allItems(), cur.state, v0.asking, paid() ? market() : null);
      $('#flip-out').innerHTML = flipOut(flip(r0));
    }
    else if (/^d-/.test(el.dataset.field || '') && el.tagName === 'INPUT') { setDeal(el.dataset.field.slice(2), num(el.value)); refreshAllIn(); }
    else if (/^s-(plates|taxDealer|taxPrivate)$/.test(el.dataset.field || '')) {
      settings[el.dataset.field.slice(2)] = el.dataset.field === 's-plates' ? num(el.value) || 0 : el.value.trim() === '' ? null : Math.max(0, parseFloat(el.value.replace(',', '.')) || 0);
      ST.saveSettings(settings); refreshAllIn();
    }
    else if (act === 'listing') { prep().listing = el.value; persist(); refreshRisk(); }
    else if (act === 'ad-photo') { prep().photo = el.value.trim(); persist(); $('#img-links').innerHTML = imgLinks(prep().photo); }
    else if (act === 'q-answer') { prep().answers[el.closest('[data-q]').dataset.q] = el.value; persist(); }
    else if (el.dataset.compF) {
      var i = +el.closest('[data-comp]').dataset.comp;
      cur.comps[i][el.dataset.compF] = parseInt(el.value.replace(/[^\d]/g, ''), 10) || null;
      persist();
      $('#market-card').innerHTML = marketCard(market());
    }
  });

  function setField(f, val) {
    var v = cur.vehicle;
    if (f === 'year') v.year = parseInt(val, 10) || null;
    else if (f === 'make') v.make = val.trim().toUpperCase() || null;
    else if (f === 'disp') v.disp = parseFloat(val) || null;
    else if (f === 'odo' || f === 'asking') v[f] = parseInt(String(val).replace(/[^\d]/g, ''), 10) || null;
    else if (f === 'vin') v.vin = V.clean(val);
    else v[f] = val.trim ? val.trim() : val;
  }

  function decode(raw) {
    var loc = V.decodeLocal(raw || $('#f-vin').value);
    cur.vehicle.vin = loc.vin;
    if (!loc.valid) { decodeMsg = '<span class="badtxt">' + esc(loc.errors.join(' ')) + '</span>'; persist(); render(); return; }
    if (loc.year) cur.vehicle.year = loc.year;
    if (loc.make) cur.vehicle.make = loc.make;
    var warn = loc.errors.length ? ' <span class="badtxt">' + esc(loc.errors.join(' ')) + '</span>' : '';
    decodeMsg = 'Looking it up…' + warn;
    persist(); render();
    V.decodeOnline(loc.vin).then(function (d) {
      var v = cur.vehicle;
      ['year', 'make', 'model', 'trim', 'disp', 'drive', 'fuel'].forEach(function (k) { if (d[k]) v[k] = d[k]; });
      if (d.fuel === 'ev') v.transKnown = true;
      if (d.trans) { v.trans = d.trans; v.transKnown = true; }
      decodeMsg = 'Found it' + (d.model ? ': ' + esc([v.year, V.titleCase(v.make), v.model, v.trim].filter(Boolean).join(' ')) : '') + '.' +
        (d.trans || d.fuel === 'ev' ? '' : ' Please confirm the transmission below.') + warn;
      persist(); render();
    }).catch(function () {
      decodeMsg = 'Offline: year and make filled in' + (loc.make ? '' : ' (make not recognised)') + '. Add the model yourself.' + warn;
      render();
    });
  }

  // ---------- route planning ----------
  function slimPlan(p) {
    var path = p.eval.path, step = Math.max(1, Math.ceil(path.length / 300));
    var slim = path.filter(function (x, i) { return i % step === 0 || i === path.length - 1; }).map(function (x) { return [+x[0].toFixed(5), +x[1].toFixed(5)]; });
    return { origin: p.origin, lot: p.lot, hwy: p.hwy, stretch: p.eval.stretch, km: p.eval.km, fastKm: p.eval.fastKm, legs: p.eval.legs,
      totalMin: p.totalMin, warnings: p.warnings, tries: p.tries, gmaps: p.gmaps, osm: p.osm, path: slim, at: Date.now() };
  }
  function runPlan(originP) {
    planning = true; planErr = ''; planMsg = 'Finding where you are…'; render();
    originP.then(function (o) {
      return R.plan(o, { storage: localStorage, onProgress: function (m) { planMsg = m; var h = document.querySelector('.note-line[role=status]'); if (h) h.textContent = m; } });
    }).then(function (p) {
      cur.route = slimPlan(p); cur.leg = 0; planMsg = ''; planning = false; persist(); render();
    }).catch(function (e) { planning = false; planMsg = ''; planErr = e.message || String(e); render(); });
  }
  function planFromAddress() {
    var q = ($('#addr').value || '').trim();
    if (!q) { planErr = 'Type the address where the car is, or tap "I\'m at the car".'; render(); return; }
    cur.addr = q; persist();
    runPlan(R.geocode(q, fetch.bind(window)));
  }
  function planFromGps() {
    if (!navigator.geolocation) { planErr = 'This browser can\'t share your location. Type the address instead.'; render(); return; }
    runPlan(new Promise(function (res, rej) {
      navigator.geolocation.getCurrentPosition(function (pos) {
        res({ lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'Your location' });
      }, function (err) {
        rej(new Error(err.code === 1 ? 'Location permission was denied. Type the address instead.' : 'Couldn\'t get your location. Type the address instead.'));
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    }));
  }
  function say(i) {
    var l = CL.LEGS[i];
    if (!l || !window.speechSynthesis) return;
    speechSynthesis.cancel();
    var text = speeds(l.say) + ' ' + gotchaItems().filter(function (g) { return g.leg === l.id; }).concat(legItems(l)).slice(0, 6).map(function (it) { return speeds(it.text); }).join('. ') + '.';
    speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/km\/h/g, 'kilometres an hour').replace(/mph/g, 'miles an hour')));
  }

  function removeCurrent() {
    if (!confirm('Delete "' + title(cur) + '" and its photos?')) return;
    Object.keys(cur.photos).forEach(function (k) { cur.photos[k].forEach(function (p) { ST.delPhoto(p).catch(function () {}); }); });
    list = list.filter(function (a) { return a !== cur; });
    if (!list.length) list.push(ST.blank());
    cur = list[0]; persist(); go('home');
  }
  function copy() {
    var t = $('#script');
    (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(function () { toast('Copied'); }, function () { t.select(); document.execCommand('copy'); toast('Copied'); });
  }
  var toastTimer;
  function toast(msg) {
    var el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  // ---------- install, offline, purchases ----------
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; $('#install').hidden = false; });
  $('#install').addEventListener('click', function () { if (deferred) { deferred.prompt(); deferred = null; $('#install').hidden = true; } });
  $('#pass-chip').addEventListener('click', function () { if (!paid()) openPaywall(); else toast('Your pass is active for this car.'); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});

  function claimLink() {
    PASS.claimFromUrl().then(function (got) {
      if (!got || !got.length) return;
      render();
      toast(got.length > 1 ? 'Restored ' + got.length + ' passes' : 'Thanks! Your ' + kindName(got[0].kind) + ' is active.');
    }, function (e) { toast(e.message); });
  }
  claimLink();
  // A restore or transfer link opened in a tab where the app is already open only changes the #part.
  window.addEventListener('hashchange', function () { if (/unlock=/.test(location.hash)) claimLink(); });
  PASS.refreshPro().then(function (r) { if (r.length) render(); }, function () {});
  setTimeout(function () { checkPrices(false); }, 2000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkPrices(false); });
  // Links from the public problems pages: ?make=NISSAN&model=Rogue[&year=2015] starts a check of that car.
  (function fromLink() {
    var q = new URLSearchParams(location.search), make = q.get('make'), model = q.get('model');
    if (!make || !model) return;
    var v = cur.vehicle;
    if (v.make || v.vin) { cur = ST.blank(); list.unshift(cur); v = cur.vehicle; }
    v.make = make.toUpperCase().slice(0, 30); v.model = model.slice(0, 40);
    var y = parseInt(q.get('year'), 10); if (y > 1980 && y < 2100) v.year = y;
    history.replaceState(null, '', location.pathname + '#home');
    tab = 'home';
    if (!v.year) setTimeout(function () { var f = $('#f-year'); if (f) f.focus(); }, 0);
  })();
  backfillDeals();
  ST.save(list); ST.setCurrent(cur.id); // opening the app isn't a change, so "updated" stays as it is
  takeShared();
  render();
  window.__ab = { get cur() { return cur; }, render: render };
})();
