/*
 * Mileage- and age-based maintenance: which big services a car at this odometer reading should already have had.
 *
 * Intervals are typical figures for normal driving, in km and years. The owner's manual for the exact car is the
 * authority; these are for asking the seller the right questions and pricing what hasn't been done.
 *   km:     first service at this reading; again every `km` after (or `then` if it changes after the first)
 *   years:  first service at this age; again every `years` after (or `thenYears`)
 *   only:   the same powertrain tags as checklists.js (auto, cvt, dct, manual, ev, hybrid, ice, awd)
 *   cost:   rough independent-shop price for doing it now
 */
(function (root) {
  var ITEMS = [
    { id: 'timing', name: 'Timing belt', km: 160000, years: 8, sev: 'major', cost: [600, 1200], only: ['ice', 'hybrid'],
      text: 'Timing belt replaced, if this engine has one',
      how: 'Many engines use a timing chain that lasts the life of the engine: ask the seller, or search "[year make model engine] timing belt or chain". If it has a belt and it\'s overdue, a snapped belt can wreck the engine. Skip this if it has a chain.' },
    { id: 'plugs', text: 'Spark plugs replaced', name: 'Spark plugs', km: 160000, sev: 'minor', cost: [150, 350], only: ['ice', 'hybrid'],
      how: 'Ask for the receipt. Long-life plugs are usually due around 160,000 km; overdue plugs cause misfires and poor fuel economy.' },
    { id: 'coolant', text: 'Coolant flushed', name: 'Coolant', km: 160000, then: 80000, years: 10, thenYears: 5, sev: 'minor', cost: [120, 250], only: ['ice', 'hybrid'],
      how: 'Old coolant eats water pumps and radiators from the inside. Clean, brightly coloured coolant is a good sign; rusty or murky means it\'s overdue.' },
    { id: 'atf', text: 'Transmission fluid changed', name: 'Automatic transmission fluid', km: 100000, sev: 'moderate', cost: [150, 350], only: ['auto'],
      how: '"Lifetime fluid" often means the life of the warranty. Fresh fluid is red or pink; dark brown or burnt-smelling fluid is overdue. If it\'s never been changed at high mileage, some shops advise leaving it: ask a mechanic.' },
    { id: 'cvtf', text: 'CVT fluid changed', name: 'CVT fluid', km: 80000, sev: 'moderate', cost: [150, 300], only: ['cvt'],
      how: 'CVTs are hard on their fluid, and replacing a CVT costs thousands. Regular fluid changes are the best thing an owner can do for one.' },
    { id: 'dctf', text: 'Gearbox fluid and filter changed', name: 'Dual-clutch transmission fluid', km: 60000, sev: 'moderate', cost: [200, 400], only: ['dct'],
      how: 'Wet dual-clutch gearboxes (VW/Audi DSG and others) need regular fluid and filter changes.' },
    { id: 'mtf', text: 'Gearbox oil changed', name: 'Manual gearbox oil', km: 100000, sev: 'minor', cost: [80, 150], only: ['manual'],
      how: 'Cheap to do, and it keeps the shifts smooth. Notchy or grinding shifts suggest it\'s overdue.' },
    { id: 'diff', text: 'Differential and transfer case fluid changed', name: 'Differential and transfer case fluid', km: 80000, sev: 'minor', cost: [150, 350], only: ['awd'],
      how: 'AWD and 4WD systems have one to three extra gearboxes. Neglected fluid leads to whining and expensive repairs.' },
    { id: 'brakefluid', text: 'Brake fluid flushed', name: 'Brake fluid', years: 3, sev: 'minor', cost: [100, 160],
      how: 'Brake fluid absorbs water over time, which corrodes the brake lines and ABS unit. Fresh fluid is clear to light amber; dark brown is overdue.' },
    { id: 'drivebelt', text: 'Drive belt replaced', name: 'Drive belt (serpentine belt)', km: 150000, sev: 'minor', cost: [100, 250], only: ['ice', 'hybrid'],
      how: 'Look at the belt with the engine off: cracks across the ribs, fraying or glazing mean it\'s due. If it snaps you lose charging and power steering.' },
    { id: 'cabinfilter', text: 'Cabin air filter replaced', name: 'Cabin air filter', km: 25000, years: 2, sev: 'minor', cost: [30, 80],
      how: 'Usually behind the glove box. A dirty filter means weak airflow and musty smells, and it\'s where leaves and rodent nests end up.' },
    { id: 'struts', text: 'Shocks / struts replaced, or still firm', name: 'Shocks / struts', km: 160000, sev: 'moderate', cost: [600, 1500],
      how: 'Push down hard on each corner: it should come back up once and stop. Bouncing, leaking struts or floaty handling over bumps means they\'re worn.' }
  ];

  var KM_PER_MI = 1.609344;
  function toKm(odo, units) { return units === 'mi' ? odo * KM_PER_MI : odo; }
  // Round an interval into the user's units, to a number people would say out loud.
  function show(km, units) {
    var v = units === 'mi' ? km / KM_PER_MI : km, step = v >= 20000 ? 5000 : 1000;
    return (Math.round(v / step) * step).toLocaleString('en-US') + ' ' + (units === 'mi' ? 'mi' : 'km');
  }
  // The most recent service point at or below x, given a first point and a repeat interval; null if not reached yet.
  function lastPoint(x, first, then) {
    if (x < first) return null;
    return first + Math.floor((x - first) / then) * then;
  }
  function nextPoint(x, first, then) { return x < first ? first : lastPoint(x, first, then) + then; }

  /*
   * due(vehicle, opts) -> { known, due: [...], soon: [...] }
   *   vehicle: { odo, year, trans, fuel, drive }, opts: { units: 'km'|'mi', tags, year (this year), soonKm }
   *   known: false when there's no odometer reading or year to go on.
   */
  function due(v, opts) {
    opts = opts || {};
    var units = opts.units === 'mi' ? 'mi' : 'km', tags = opts.tags || {}, out = [], soon = [];
    var km = v && +v.odo ? toKm(+v.odo, units) : null;
    var age = v && +v.year ? Math.max(0, (opts.year || new Date().getFullYear()) - +v.year) : null;
    if (km == null && age == null) return { known: false, due: [], soon: [] };
    var soonKm = opts.soonKm || 15000;
    ITEMS.forEach(function (m) {
      if (m.only && !m.only.some(function (t) { return tags[t]; })) return;
      var byKm = m.km && km != null ? lastPoint(km, m.km, m.then || m.km) : null;
      var byAge = m.years && age != null ? lastPoint(age, m.years, m.thenYears || m.years) : null;
      var first = [m.km && show(m.km, units), m.years && m.years + ' years'].filter(Boolean).join(' or ');
      var repeat = [m.km && show(m.then || m.km, units), m.years && (m.thenYears || m.years) + ' years'].filter(Boolean).join(' or ');
      var interval = m.then || m.thenYears ? 'first at ' + first + ', then every ' + repeat : 'every ' + first;
      if (byKm != null || byAge != null) {
        var often = (m.km && (m.then || m.km) <= 50000) || !m.km;
        var at = byKm != null ? show(byKm, units) : 'age ' + byAge;
        var text = m.text + ' (due ' + (often ? interval : 'at ' + at) + ')';
        out.push({
          id: 'm-' + m.id, maint: true, text: text,
          how: 'Typical interval: ' + interval + '. Ask for receipts; "it\'s been done" without paperwork is worth less. ' + m.how,
          issues: [{ id: 'due', label: m.name + ': not done or no proof', sev: m.sev, cost: m.cost }]
        });
      } else if (m.km && km != null && nextPoint(km, m.km, m.then || m.km) - km <= soonKm) {
        soon.push({ id: m.id, name: m.name, at: show(nextPoint(km, m.km, m.then || m.km), units), cost: m.cost });
      }
    });
    // Services already done that come round again soon are worth knowing about too.
    ITEMS.forEach(function (m) {
      if (m.only && !m.only.some(function (t) { return tags[t]; })) return;
      if (!m.km || km == null || km < m.km) return;
      var nxt = nextPoint(km, m.km, m.then || m.km);
      if (nxt - km <= soonKm && nxt - km > 0 && !soon.some(function (s) { return s.id === m.id; })) {
        soon.push({ id: m.id, name: m.name, at: show(nxt, units), cost: m.cost, again: true });
      }
    });
    return { known: true, due: out, soon: soon };
  }

  var api = { ITEMS: ITEMS, due: due, show: show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).maintenance = api;
})(this);
