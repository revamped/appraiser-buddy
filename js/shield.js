/*
 * Before you go: questions to send the seller, and the Scam Shield.
 *
 *   questions(vehicle, gotchaItems, units) -> [{ id, text, why, flag }] tailored to the car
 *   message(list, carTitle, withFooter)    -> the text to send
 *   parseListing(text)                     -> price, year, mileage, VINs, phones, emails found in pasted ad text
 *   assess({ text, vehicle, market, checks, vinCheck }) -> { level: low|caution|high, flags: [...], parsed }
 *
 * Everything runs on the phone; no listing is sent anywhere. Pure functions, tested in Node.
 */
(function (root) {
  // ---------- seller questions ----------
  // flag: what a worrying answer sounds like (shown to the buyer, not sent).
  var BASE = [
    { id: 'available', text: 'Is the car still available, and is it registered in your name?', flag: 'Selling "for a friend" or the name on the papers isn\'t theirs: possible curbsider (an unlicensed dealer) or stolen car.' },
    { id: 'why', text: 'Why are you selling it?' },
    { id: 'lien', text: 'Is there any money still owing on it (a loan or lease)?', flag: 'Money owing can stay attached to the car after you buy it. Get it paid off at the lender during the sale.' },
    { id: 'accident', text: 'Has it been in any accidents, or had body or paint work?' },
    { id: 'lights', text: 'Are any warning lights on the dashboard? Have any been cleared recently?', flag: '"The light just came on, it\'s nothing" usually isn\'t nothing.' },
    { id: 'records', text: 'Do you have service records? When was the last oil change?' },
    { id: 'problems', text: 'Any known problems, leaks, noises, or things that don\'t work?', flag: '"Just needs an A/C recharge" or "just a sensor" can hide expensive repairs.' },
    { id: 'smoke', text: 'Has anyone smoked in it, or carried pets?', flag: 'Smoke and pet smells are hard to get out. An odour treatment and a full detail can cost a few hundred dollars.' },
    { id: 'cold', text: 'Could you please not start or drive it before I arrive? I\'d like to see it start cold.', flag: 'If it\'s already warm when you arrive, they may be hiding a hard start, smoke or noise.' },
    { id: 'drive', text: 'Can I take it on a 15-minute test drive, including the highway, and plug in a code reader?', flag: 'Refusing a highway drive or a code reader is a red flag.' },
    { id: 'inspection', text: 'If I\'m interested, would you be OK with an independent mechanic inspection?', flag: 'A seller with nothing to hide almost always says yes.' },
    { id: 'meet', text: 'Can I see it at your home address (the one on the ownership papers)?', flag: 'Wants to meet in a parking lot "to save you the trip": common with curbsiders and stolen cars.' }
  ];

  function q(id, text, why, flag) { return { id: id, text: text, why: why || null, flag: flag || null }; }

  function questions(v, gotchas, units) {
    v = v || {};
    var out = BASE.map(function (x) { return q(x.id, x.text, null, x.flag); });
    var odoKm = v.odo ? (units === 'mi' ? v.odo * 1.609 : v.odo) : null;
    var age = v.year ? new Date().getFullYear() - v.year : null;
    if (!v.vin) out.splice(1, 0, q('vin', 'Could you send me the VIN? (It\'s on the dashboard by the windshield, or on the driver\'s door frame.)', 'So the app can check known problems before you go.', 'Won\'t share the VIN: walk away. Honest sellers have no reason to hide it.'));
    if (!v.odo) out.push(q('mileage', 'What\'s the exact mileage?'));
    if (v.fuel === 'ev' || v.fuel === 'hybrid') out.push(q('battery', 'Do you have a battery health report? What range does it get on a full charge?', 'The battery is the most expensive part.'));
    else {
      if (v.trans === 'cvt' || v.trans === 'auto' || v.trans === 'dct') out.push(q('transfluid', 'Has the transmission fluid ever been changed? When?', 'Skipped fluid changes are a top cause of transmission failure.'));
      if (v.trans === 'manual') out.push(q('clutch', 'Has the clutch ever been replaced?'));
      if (odoKm && odoKm > 110000) out.push(q('timing', 'Does it have a timing belt or chain? If it\'s a belt, has it been replaced?', 'A belt that snaps can destroy the engine; replacing it costs $500–1,200.'));
    }
    if (odoKm && odoKm > 150000) out.push(q('major', 'Any major repairs done, like engine, transmission or suspension work?'));
    if (v.drive === 'awd' || v.drive === '4wd') out.push(q('awd', 'Any noises or vibration from the all-wheel-drive system, especially in tight turns?'));
    if (age != null && age >= 6) out.push(q('rust', 'Has it been rust-proofed, and is there any rust underneath?'));
    out.push(q('tires', 'How old are the tires? Does it come with a second set?'));
    (gotchas || []).forEach(function (g) {
      out.push(q('ask-' + String(g.id).replace(/^g-/, ''), g.ask || ('This model is known for ' + lowerFirst(g.text) + '. Has that been checked or repaired? Any receipts?'), 'Known issue for this model.'));
    });
    return out;
  }
  function lowerFirst(s) { s = String(s); return s.charAt(0).toLowerCase() + s.slice(1); }

  function message(list, carTitle, footer) {
    var head = 'Hi! I\'m interested in your ' + (carTitle || 'car') + '. A few quick questions before I come see it:';
    var body = list.map(function (x, i) { return (i + 1) + '. ' + x.text; }).join('\n');
    return head + '\n\n' + body + '\n\nThanks!' + (footer ? '\n\n(Sent with Appraiser Buddy)' : '');
  }

  // ---------- listing parsing ----------
  function num(s) { return parseInt(String(s).replace(/[^\d]/g, ''), 10); }
  function parseListing(text) {
    var t = String(text || ''), out = { price: null, year: null, mileage: null, mileageUnit: null, vins: [], phones: [], emails: [] };
    var p = t.match(/(?:\$|CA\$|C\$|US\$)\s?(\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+(?![,\d])|\d{3,6})(?!\s*(?:k\s*)?(?:km|kms|kilomet|mi\b|miles))/i);
    var suf = t.match(/(\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+|\d{3,6})\s?\$(?!\d)/); // "18 500 $" (French Canadian)
    if (suf && (!p || suf.index < p.index)) out.price = num(suf[1]);
    else if (p) out.price = num(p[1]);
    var y = t.match(/\b(19[89]\d|20[0-4]\d)\b/);
    if (y) out.year = +y[1];
    var m = t.match(/(\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+|\d{2,6}(?:\.\d)?\s?k?)\s?(km|kms|kilometres|kilometers|mi|miles)\b/i);
    if (m) {
      var raw = m[1].trim(), n = /k$/i.test(raw) ? parseFloat(raw) * 1000 : num(raw);
      out.mileage = Math.round(n); out.mileageUnit = /^k/i.test(m[2]) ? 'km' : 'mi';
    }
    out.vins = (t.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g) || []).filter(function (x) { return /\d/.test(x) && /[A-Z]/.test(x); });
    out.phones = t.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g) || [];
    out.emails = t.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
    return out;
  }

  // ---------- red-flag phrases ----------
  // [pattern, level (high = classic scam, caution = risk or curbsider sign), what it means]
  var PHRASES = [
    [/gift ?cards?|itunes|steam card|google play card/i, 'high', 'Asks for gift cards: always a scam.'],
    [/western union|moneygram|wire (?:transfer|the money)|bank wire/i, 'high', 'Asks for a wire transfer: money you can\'t get back.'],
    [/bitcoin|crypto|usdt|ethereum/i, 'high', 'Asks for cryptocurrency: money you can\'t get back.'],
    [/(?:ebay|amazon|paypal|google) (?:motors )?(?:protection|escrow|agent|purchase protection)|escrow (?:service|company|agent)/i, 'high', 'Fake "buyer protection" or escrow: a well-known scam. Real platforms don\'t handle private car sales this way.'],
    // Away + shipping or remote payment is the classic scam; "moving overseas, pick up in town" is usually a real quick sale.
    [/\b(?:deployed|military|stationed|overseas|out of (?:the )?country|moved abroad|relocat(?:ed|ing))\b/i, 'high', 'Seller is "away" and will ship the car: classic non-existent-car scam.',
      { needs: /\bship(?:s|ping|ped)?\b|transport|deliver|courier|agent|escrow|wire|gift ?card|deposit|e-?transfer|paypal|ebay/i,
        otherwise: ['caution', 'Seller is leaving the country: often a genuine quick sale, but see the car and the ownership papers in person, and never pay before you have both.'] }],
    [/ship(?:ping|ped)? (?:the car|it|to you)|deliver(?:y|ed)? to your (?:door|home)|transport company/i, 'high', 'Offers to ship the car to you before you\'ve seen it.'],
    [/(?:passed away|late husband|late wife|divorce|deceased)\b.*\b(?:quick|fast|cheap|low price)|must sell (?:today|asap|quickly)|urgent sale/i, 'caution', 'Sob story or rush: pressure to skip checks.'],
    [/deposit (?:to hold|first|before)|hold (?:it|the car) (?:with|for) (?:a )?deposit|e-?transfer (?:a )?deposit|send (?:a )?deposit/i, 'high', 'Wants a deposit before you\'ve seen the car.'],
    [/verification code|send (?:me )?(?:the|a) code|google voice/i, 'high', 'Asks for a verification code: an account-takeover scam.'],
    [/(?:email|text|whatsapp|telegram) me (?:at|on)|contact me (?:at|on) (?:my )?(?:email|whatsapp)|reply (?:to|at) my email/i, 'caution', 'Pushes you off the platform to email or WhatsApp: common in scams.'],
    [/carfax (?:link|report) (?:at|from)|vehicle history (?:report )?(?:at|from) (?:this|my) (?:site|link)|(?:check|get) the report (?:at|on) /i, 'caution', 'Sends you to a history-report site they chose: fake report sites exist. Use Carfax, AutoCheck or the official government check yourself.'],
    [/selling (?:it )?for (?:a|my) (?:friend|cousin|brother|sister|uncle|aunt|mom|dad|neighbou?r)|not (?:in|under) my name|title (?:is )?not in my name|open title/i, 'caution', 'Car isn\'t in the seller\'s name: curbsider or worse. Only buy from the registered owner.'],
    [/(?:lost|no|missing) (?:the )?(?:ownership|title|registration|papers)|ownership (?:is )?(?:lost|coming)|title (?:is )?(?:lost|coming|in the mail)/i, 'high', 'No ownership papers: you may not be able to register it, or it may be stolen.'],
    [/no test ?drives?|no (?:mechanic|inspections?)|no lowballers?.*no test/i, 'caution', 'Refuses test drives or inspections.'],
    [/\b(?:salvage|rebuilt|branded|flood(?:ed)?|irreparable|non-?repairable|write-?off)\b/i, 'caution', 'Branded title (salvage / rebuilt / flood): worth much less and harder to insure.'],
    [/\bas[- ]?[il1|][s5]\b|no safety|not certified|needs (?:a )?safety|uncertified/i, 'caution', 'Sold "as-is" / without a safety certificate: budget for repairs to pass one.'],
    // Only a warning when the ad doesn't say it's from a registered dealer (financing talk is normal for one).
    [/(?:have|got|selling) (?:a few|several|other|more) (?:cars|vehicles)|(?:more|other) cars (?:for sale|available)|dealer price|we finance|financing available/i, 'caution', 'Sounds like a dealer posing as a private seller (curbsider): you lose dealer protections.',
      { skipIf: /\bOMVIC\b|\bUCDA\b|\bAMVIC\b|\bVSA\b|registered dealer|licen[cs]ed dealer|dealership|\bstk\s*#|\bstock\s*(?:#|number|no)/i }],
    [/first come,? first serve|lots of interest|many (?:buyers|people) (?:coming|interested)|other buyers? (?:coming|today)/i, 'caution', 'Pressure tactic: don\'t let it rush your checks.'],
    [/cash only.*(?:parking lot|meet (?:at|in))|meet (?:at|in) (?:a )?(?:parking lot|mall|gas station)/i, 'caution', 'Wants to meet in a public lot instead of their home: ask why.'],
    [/test ?drive around the block|(?:short|quick|brief) (?:\d+\s*(?:-|to)?\s*\d*[- ]?min(?:ute)?s? )?test ?drive|test ?drives? (?:are )?(?:limited|restricted) to/i, 'caution', 'Only a short test drive allowed. Many problems show only once the engine is hot and at highway speed: ask for 15 minutes including the highway, or a mechanic inspection before you buy.'],
    [/\bas[- ](?:1s|ls|l5|i5)\b/i, 'caution', 'The ad spells "as-is" oddly ("as-lS", "as 1s"). That trick keeps the ad out of "as-is" search filters: treat it as sold as-is, with no safety.'],
    [/\b(?:had|has had|was in|been in|involved in|minor|small|previous|prior|past|reported)\s+(?:an?\s+)?(?:minor\s+|small\s+)?(?:accidents?|collisions?|fender[- ]benders?)\b|\b(?:accident|collision|cosmetic|insurance|body ?work) (?:reported|damage|claims?)\b|\b(?:minor|small|one|a|single) (?:\w+ )?(?:insurance |cosmetic )?claims? (?:of|for) \$|\b(?:accident|collision) history\s*[:\-](?!\s*(?:none|no\b|clean))/i, 'caution',
      'The ad says it has been in an accident. Ask how bad: the Carfax shows each claim amount. Check for uneven panel gaps, mismatched paint and overspray, and expect it to be worth less (often 10-20%).',
      { skipIf: /\b(?:no|zero|never (?:been )?in an?)\s+(?:reported\s+)?(?:accidents?|collisions?)\b|accident[- ]free|no accident (?:history|claims?)/i }]
  ];

  function phraseFlags(text) {
    var out = [];
    PHRASES.forEach(function (p, i) {
      var m = String(text || '').match(p[0]);
      if (!m) return;
      if (p[3] && p[3].skipIf && p[3].skipIf.test(String(text))) return;
      var soft = p[3] && p[3].needs && !p[3].needs.test(String(text)) ? p[3].otherwise : null;
      out.push({ id: 'phrase-' + i, level: soft ? soft[0] : p[1], text: soft ? soft[1] : p[2], quote: m[0] });
    });
    return out;
  }

  // Manual checks the buyer confirms in person. yes = good answer.
  var CHECKS = [
    { id: 'owner', text: 'The seller\'s ID matches the name on the ownership papers', bad: 'Seller isn\'t the registered owner.', level: 'high' },
    { id: 'address', text: 'You\'re seeing the car at the address on the ownership papers', bad: 'Not meeting at the owner\'s address.', level: 'caution' },
    { id: 'novin', text: 'The VIN on the car matches the ownership papers', bad: 'VIN on the car doesn\'t match the papers.', level: 'high' },
    { id: 'nodeposit', text: 'No deposit or payment asked for before seeing the car', bad: 'Asked for money before you saw the car.', level: 'high' },
    { id: 'lien', text: 'Lien / money-owing check done (and clear)', bad: 'Money may be owing on the car.', level: 'high' },
    { id: 'stolen', text: 'Stolen-vehicle check done (and clear)', bad: 'Stolen-vehicle check not clear.', level: 'high' }
  ];

  /*
   * opts: { text, vehicle, market: { fair }, asking, checks: { id: true|false }, units }
   * level: high if any high flag; caution if any caution flag; low otherwise.
   */
  function assess(opts) {
    opts = opts || {};
    var v = opts.vehicle || {}, flags = [], parsed = parseListing(opts.text);
    flags = flags.concat(phraseFlags(opts.text));
    var asking = opts.asking || parsed.price;
    var fair = opts.market && opts.market.fair;
    if (asking && fair) {
      var r = asking / fair;
      if (r < 0.6) flags.push({ id: 'price', level: 'high', text: 'Priced ' + Math.round((1 - r) * 100) + '% below similar cars. Prices this far below the market are the #1 sign of a scam or a hidden problem.' });
      else if (r < 0.8) flags.push({ id: 'price', level: 'caution', text: 'Priced ' + Math.round((1 - r) * 100) + '% below similar cars. Find out why before you go.' });
    }
    var vin = String(v.vin || '').toUpperCase();
    parsed.vins.forEach(function (x) {
      if (vin.length === 17 && x !== vin) flags.push({ id: 'vin-' + x, level: 'high', text: 'The listing shows VIN ' + x + ', but the car / papers say ' + vin + '.' });
    });
    if (opts.vinCheck && opts.vinCheck.valid && opts.vinCheck.checkOk === false && /^[1-5]/.test(vin)) flags.push({ id: 'vin-check', level: 'caution', text: 'This VIN fails its check digit: it may be mistyped, or not genuine. Compare it with the car.' });
    if (parsed.year && v.year && parsed.year !== +v.year && Math.abs(parsed.year - v.year) <= 15) flags.push({ id: 'year', level: 'caution', text: 'The ad says ' + parsed.year + ', but the VIN says ' + v.year + '.' });
    if (parsed.mileage && v.odo) {
      var adKm = parsed.mileageUnit === 'mi' ? parsed.mileage * 1.609 : parsed.mileage;
      var carKm = opts.units === 'mi' ? v.odo * 1.609 : v.odo;
      if (carKm > adKm * 1.15 && carKm - adKm > 5000) flags.push({ id: 'odo', level: 'caution', text: 'The odometer reads higher than the ad said (' + parsed.mileage.toLocaleString() + ' ' + parsed.mileageUnit + ').' });
    }
    var checks = opts.checks || {};
    CHECKS.forEach(function (c) { if (checks[c.id] === false) flags.push({ id: 'check-' + c.id, level: c.level, text: c.bad }); });
    var level = flags.some(function (f) { return f.level === 'high'; }) ? 'high' : flags.length ? 'caution' : 'low';
    return { level: level, flags: flags, parsed: parsed };
  }

  // Official lookups by country (opened in the browser; nothing is sent by the app).
  var LOOKUPS = [
    { region: 'Canada', label: 'Stolen-vehicle search (Canadian Police Information Centre)', url: 'https://www.cpic-cipc.ca/index-eng.htm' },
    { region: 'Ontario', label: 'Used Vehicle Information Package (history and liens, required for private sales)', url: 'https://www.ontario.ca/page/used-vehicle-information-package' },
    { region: 'USA', label: 'NICB VINCheck (free stolen / salvage check)', url: 'https://www.nicb.org/vincheck' },
    { region: 'USA', label: 'NMVTIS title history (official government database)', url: 'https://vehiclehistory.bja.ojp.gov/' }
  ];

  var SAFETY = [
    'Meet at the seller\'s home (the address on the ownership papers) in daylight, or at a police "safe exchange" spot. Bring a friend.',
    'Never send a deposit, wire, gift card or crypto for a car you haven\'t seen.',
    'Pay at the seller\'s bank, or with a bank draft you watch being issued. Avoid carrying large amounts of cash.',
    'If money is owing on the car, pay the lender directly at the bank and get the lien discharge in writing.',
    'Get a signed bill of sale and the signed ownership before you hand over payment.'
  ];

  var api = { questions: questions, message: message, parseListing: parseListing, phraseFlags: phraseFlags, assess: assess, CHECKS: CHECKS, LOOKUPS: LOOKUPS, SAFETY: SAFETY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).shield = api;
})(this);
