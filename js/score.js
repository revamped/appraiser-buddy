/*
 * AI-free appraisal scorecard: an objective condition score from the findings, a repair-cost range, and an
 * offer ladder (opening offer, target, walk-away) that the buyer can justify line by line.
 */
(function (root) {
  var WEIGHT = { minor: 2, moderate: 6, major: 15, dealbreaker: 30 };

  /*
   * items: every applicable checklist item (walkaround, loop legs, gotchas) with .issues.
   * state: { [itemId]: { status: 'ok' | 'issue' | 'na', issue: issueId, cost: [lo, hi]?, note } }
   *   An item may carry a user-edited cost that replaces the default range.
   */
  function compute(items, state, askingPrice, market) {
    var findings = [], checked = 0, total = 0, deduct = 0, lo = 0, hi = 0, dealbreakers = 0;
    var unchecked = [];
    items.forEach(function (it) {
      var st = state[it.id];
      if (st && st.status === 'na') return;
      total++;
      if (!st || !st.status) { if (it.gotcha) unchecked.push(it); return; }
      checked++;
      if (st.status !== 'issue') return;
      var iss = it.issues.filter(function (x) { return x.id === st.issue; })[0] || it.issues[0];
      var cost = st.cost && st.cost.length === 2 ? st.cost : iss.cost;
      deduct += WEIGHT[iss.sev] || 0;
      lo += cost[0]; hi += cost[1];
      if (iss.sev === 'dealbreaker') dealbreakers++;
      findings.push({ item: it, issue: iss, cost: cost, note: st.note || '' });
    });
    var sevOrder = { dealbreaker: 0, major: 1, moderate: 2, minor: 3 };
    findings.sort(function (a, b) { return (sevOrder[a.issue.sev] - sevOrder[b.issue.sev]) || (b.cost[1] - a.cost[1]); });
    var scoreVal = Math.max(0, 100 - deduct);
    var verdict;
    if (dealbreakers) verdict = { key: 'walk', label: 'Walk away, or get a professional inspection', tone: 'bad' };
    else if (scoreVal >= 85) verdict = { key: 'clean', label: 'Clean: buy at a fair market price', tone: 'good' };
    else if (scoreVal >= 70) verdict = { key: 'fair', label: 'Fair: negotiate on the findings', tone: 'warn' };
    else if (scoreVal >= 50) verdict = { key: 'rough', label: 'Rough: big discount or a pre-purchase inspection', tone: 'warn' };
    else verdict = { key: 'walk', label: 'Walk away', tone: 'bad' };
    return {
      score: scoreVal, verdict: verdict, findings: findings, checked: checked, total: total,
      coverage: total ? checked / total : 0, repair: [lo, hi], dealbreakers: dealbreakers, unchecked: unchecked,
      offer: offer(askingPrice, lo, hi, market)
    };
  }

  function round(n, step) { return Math.max(0, Math.round(n / step) * step); }

  /*
   * The starting point is the asking price, or the market price from comparable listings when that is lower
   * (an overpriced car shouldn't anchor the negotiation). Opening offer = base minus the high repair estimate;
   * target = minus the midpoint; walk-away = minus the low estimate (above that you pay for the car's faults).
   */
  function offer(asking, lo, hi, market) {
    asking = +asking || 0;
    if (!asking) return null;
    var base = asking, from = 'asking';
    if (market && market.fair && market.fair < asking) { base = market.fair; from = 'market'; }
    var step = base >= 10000 ? 100 : 50;
    if (!hi) return { asking: asking, base: base, from: from, opening: from === 'market' ? round(base, step) : null, target: null, walkaway: null, none: from !== 'market' };
    return {
      asking: asking, base: base, from: from,
      opening: round(base - hi, step),
      target: round(base - (lo + hi) / 2, step),
      walkaway: round(base - lo, step)
    };
  }

  function money(n, sym) {
    sym = sym == null ? '$' : sym;
    return sym + Math.round(n).toLocaleString('en-US');
  }
  function range(c, sym) {
    if (!c[0] && !c[1]) return 'n/a';
    return c[0] === c[1] ? money(c[0], sym) : money(c[0], sym) + '–' + money(c[1], sym);
  }

  // A short script the buyer can read or send. vehicle: { year, make, model }.
  function script(r, vehicle, sym) {
    var car = [vehicle.year, vehicle.make && cap(vehicle.make), vehicle.model].filter(Boolean).join(' ') || 'the car';
    var lines = [];
    if (!r.findings.length) {
      lines.push('Thanks for letting me look over ' + car + '. It checked out well on my inspection and test drive.');
      if (r.offer && r.offer.from === 'market') lines.push('Similar cars are listed for around ' + money(r.offer.base, sym) + ', so I can offer ' + money(r.offer.opening, sym) + '.');
      else if (r.offer && r.offer.asking) lines.push('I\'d like to offer ' + money(round(r.offer.asking * 0.95, r.offer.asking >= 10000 ? 100 : 50), sym) + '.');
      return lines.join('\n\n');
    }
    lines.push('Thanks for letting me look over ' + car + '. I went through it carefully and found some things that will cost money to put right:');
    lines.push(r.findings.slice(0, 8).map(function (f) {
      var c = f.cost[1] ? ' (about ' + range(f.cost, sym) + ')' : '';
      return '• ' + f.issue.label + c + (f.note ? ': ' + f.note : '');
    }).join('\n'));
    if (r.findings.length > 8) lines.push('…plus ' + (r.findings.length - 8) + ' smaller items.');
    if (r.repair[1]) lines.push('All together that\'s roughly ' + range(r.repair, sym) + ' in repairs.');
    if (r.offer && r.offer.from === 'market') lines.push('Comparable cars are listed for around ' + money(r.offer.base, sym) + ', which is below your asking price.');
    if (r.offer && r.offer.opening != null) {
      lines.push('With that in mind, I can offer ' + money(r.offer.opening, sym) + ' today.');
    }
    return lines.join('\n\n');
  }
  function cap(s) { s = String(s).toLowerCase(); return s.replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }

  var api = { WEIGHT: WEIGHT, compute: compute, offer: offer, script: script, money: money, range: range };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).score = api;
})(this);
