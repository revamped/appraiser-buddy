/*
 * What a car really costs, and how saved cars compare.
 *   readDeal(text, seller) -> { seller, cert, certCost } read from an ad (null when the ad doesn't say)
 *   allIn(o)               -> lines and a [low, high] total: price, fees, certification, tax, plates, repairs
 *   rank(cars, opts)       -> the shortlist, best first, with the reasons
 */
(function (root) {
  // Ontario: 13% HST at a dealer. Private sale: 13% RST at ServiceOntario on the price or the Red Book wholesale
  // value, whichever is higher (ontario.ca/document/retail-sales-tax/specified-vehicles).
  var REGIONS = { ON: { label: 'Ontario', dealer: 13, private: 13, wholesale: true }, other: { label: 'Somewhere else', dealer: null, private: null, wholesale: false } };
  var INSPECTION = [100, 150]; // the safety inspection alone, a rough shop price

  var NO_CERT = /\bas[- ]?[il1|][s5]\b|\bas[- ]traded\b|\bnot (?:being )?(?:sold )?certified\b|\bun-?certified\b|\bno safety\b|\bsafety not inc|\bwithout (?:a )?(?:safety|certification)|\byou (?:certify|safety)\b|\bnot safetied\b|\b(?:needs|requires) (?:a )?safety\b|\bbuyer (?:is )?responsible for (?:the )?safety/i;
  var CERT = /\bcertified\b|\bsafetied\b|\bsafety (?:certified|included|done)\b|\bsafety (?:standards )?certificate (?:is )?included\b|\b(?:comes|sold|included?s?)(?: with)?(?: an?| the)?(?: ontario)? (?:safety|certification)\b/i;
  var STALE = /\bsafetied\b[^.]{0,25}\b(?:ago|last year|in (?:20\d\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i;

  function readDeal(text, seller) {
    var t = String(text || '').replace(/certified pre-owned(?: cars)?(?: for sale)?/gi, ' ').replace(/\s+/g, ' '), out = { seller: null, cert: null, certCost: null };
    var s = String(seller || '');
    if (/private/i.test(s)) out.seller = 'private';
    else if (/dealer/i.test(s)) out.seller = 'dealer';
    else {
      var k = t.match(/Listed By .{1,60}? (Dealer|Owner) (?:Reveal|View)/); // Kijiji
      if (!k) k = t.match(/\bSeller (Dealer|Private)\b/); // AutoTrader.ca
      if (k) out.seller = k[1] === 'Dealer' ? 'dealer' : 'private';
      else if (/\bOMVIC\b|\+ ?(?:HST|tax)|\bplus (?:HST|tax)|\bHST (?:&|and|extra)|\bst(?:oc)?k ?#/i.test(t)) out.seller = 'dealer';
      else if (/\bselling my\b|\bprivate sale\b|\bI(?:'ve| have)? (?:bought|owned)\b/i.test(t)) out.seller = 'private';
    }
    if (NO_CERT.test(t)) out.cert = 'no';
    else if (STALE.test(t)) out.cert = 'no'; // a safety certificate only lasts 36 days
    else if (CERT.test(t)) out.cert = 'yes';
    if (out.cert === 'no') {
      var c = t.match(/(?:certification|safety)(?: (?:and|&) \w+)? (?:package|fee|cost)?[^$.]{0,40}\$ ?(\d{1,2},?\d{3}|\d{3})\b/i);
      var n = c ? +c[1].replace(',', '') : 0;
      if (n >= 200 && n <= 2500) out.certCost = n; // more than that is the car's own price
    }
    return out;
  }

  /*
   * o: { price, seller: 'dealer'|'private'|null, cert: 'yes'|'no'|null, certCost, fees, wholesale, plates,
   *      region, taxDealer, taxPrivate, repairs: [lo, hi] | null }
   */
  function allIn(o) {
    var price = +o.price || 0;
    if (!price) return null;
    var reg = REGIONS[o.region] || REGIONS.ON, dealer = o.seller === 'dealer', lines = [], ask = [];
    function add(id, label, lo, hi, note) { lines.push({ id: id, label: label, cost: [Math.round(lo), Math.round(hi == null ? lo : hi)], note: note || '' }); }
    add('price', 'Price', price);
    var fees = Math.max(0, +o.fees || 0), certCost = o.cert === 'no' ? Math.max(0, +o.certCost || 0) : 0;
    if (fees) add('fees', dealer ? 'Dealer fees' : 'Other fees', fees);
    if (certCost) add('cert', dealer ? 'Certification package' : 'Safety certificate', certCost);
    var rate = o.region === 'other' ? (dealer ? o.taxDealer : o.taxPrivate) : reg[dealer ? 'dealer' : 'private'];
    rate = rate == null || rate === '' ? null : +rate;
    if (rate == null) ask.push('Set your sales tax rate below.');
    else {
      var whole = !dealer && reg.wholesale ? +o.wholesale || 0 : 0;
      var base = dealer ? price + fees + certCost : Math.max(price, whole);
      add('tax', 'Sales tax (' + rate + '%)', base * rate / 100, null, whole > price ? 'on the wholesale value, which is higher than the price' : dealer ? '' : 'paid when you register it');
      if (!dealer && reg.wholesale && !whole) ask.push('Tax could be higher: Ontario charges it on the wholesale value if that\'s more than the price. It\'s in the seller\'s used-vehicle information package (UVIP).');
    }
    if (o.cert === 'no' && !certCost) {
      add('inspect', 'Safety inspection', INSPECTION[0], INSPECTION[1], 'repairs to pass are extra');
      ask.push(dealer ? 'Ask what they charge to certify it.' : 'It has no safety certificate, so repairs to pass one are on you.');
    } else if (!o.cert) { add('inspect', 'Safety inspection', 0, INSPECTION[1], 'if it isn\'t included'); ask.push('Ask if a safety certificate is included.'); }
    if (!o.seller) ask.push('Is it a dealer or a private seller? It changes the tax.');
    if (+o.plates) add('plates', 'Plates and registration', +o.plates, null, 'estimate');
    if (o.repairs && o.repairs[1]) add('repairs', 'Repairs you found', o.repairs[0], o.repairs[1]);
    var t = lines.reduce(function (s, l) { return [s[0] + l.cost[0], s[1] + l.cost[1]]; }, [0, 0]);
    return { lines: lines, total: t, mid: (t[0] + t[1]) / 2, ask: ask };
  }

  function clamp(x) { return Math.max(0, Math.min(1, x)); }
  /*
   * cars: [{ id, mid (all-in, repairs included), km, year, score, checked, cert, risk (0-2, worst known issue still
   *          unchecked: 1 major, 2 deal-breaker), out: reason it's out | null }]
   * Out of 100: cost 35, condition 25, mileage 20, age 10, certificate 10, less known-issue risk and going over budget.
   * A car nobody has inspected yet gets a middling condition, so an inspected good one beats it.
   */
  function rank(cars, opts) {
    opts = opts || {};
    var year = opts.year || new Date().getFullYear(), budget = +opts.budget || 0;
    var inn = cars.filter(function (c) { return !c.out && c.mid; });
    var best = function (f, dir) { var v = inn.map(f).filter(function (x) { return x != null && !isNaN(x); }); return v.length > 1 ? Math[dir].apply(null, v) : null; };
    var minCost = Math.min.apply(null, inn.map(function (c) { return c.mid; }));
    var lowKm = best(function (c) { return c.km || null; }, 'min'), newest = best(function (c) { return c.year || null; }, 'max');
    var topScore = best(function (c) { return c.checked >= 10 ? c.score : null; }, 'max');
    var out = cars.map(function (c) {
      var r = { id: c.id, out: c.out || (c.mid ? null : 'no-price'), points: 0, plus: [], minus: [] };
      if (r.out) return r;
      var seen = clamp((c.checked || 0) / 20);
      r.points = 35 * minCost / c.mid + 25 * (seen * (c.score || 0) / 100 + (1 - seen) * 0.6) + 20 * (c.km ? clamp(1 - (c.km - 40000) / 260000) : 0.4) +
        10 * (c.year ? clamp(1 - (year - c.year) / 20) : 0.3) + (c.cert === 'yes' ? 10 : c.cert === 'no' ? 0 : 4) - 5 * (c.risk || 0) - (c.accident ? 5 : 0);
      if (budget && c.mid > budget) { r.points -= 15; r.minus.push({ over: Math.round(c.mid - budget) }); }
      if (inn.length > 1 && c.mid === minCost) r.plus.push('Lowest all-in');
      if (lowKm && c.km === lowKm) r.plus.push('Lowest mileage');
      if (newest && c.year === newest && inn.filter(function (x) { return x.year === newest; }).length === 1) r.plus.push('Newest');
      if (topScore != null && c.checked >= 10 && c.score === topScore) r.plus.push('Best inspection');
      if (c.cert === 'yes') r.plus.push('Certified');
      if (c.cert === 'no') r.minus.push('No safety');
      if (c.risk === 2) r.minus.push('Known deal-breaker to check');
      else if (c.risk === 1) r.minus.push('Major known issue to check');
      if (c.accident) r.minus.push('Accident in the ad');
      if (!c.checked) r.minus.push('Not inspected yet');
      return r;
    });
    return out.sort(function (a, b) { return (a.out ? 1 : 0) - (b.out ? 1 : 0) || b.points - a.points; });
  }

  var api = { REGIONS: REGIONS, readDeal: readDeal, allIn: allIn, rank: rank };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).total = api;
})(this);
