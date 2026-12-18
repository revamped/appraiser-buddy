/*
 * VIN decoding. Offline: format and check-digit validation, model year, and the make from the WMI (first
 * three characters). Online: NHTSA's free vPIC decoder (no key) adds model, engine size, transmission,
 * drive type and fuel. Both return the same shape so the app can merge them.
 */
(function (root) {
  var TRANS = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
  var WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  var YEARS = 'ABCDEFGHJKLMNPRSTVWXY123456789'; // A = 1980 / 2010, cycle of 30

  // World manufacturer identifiers for the makes the gotcha sheet covers, plus common others.
  var WMI = {
    '1N4': 'NISSAN', '1N6': 'NISSAN', '3N1': 'NISSAN', '3N6': 'NISSAN', '5N1': 'NISSAN', 'JN1': 'NISSAN', 'JN8': 'NISSAN', '5BZ': 'NISSAN',
    '1FA': 'FORD', '1FB': 'FORD', '1FD': 'FORD', '1FM': 'FORD', '1FT': 'FORD', '2FA': 'FORD', '2FM': 'FORD', '2FT': 'FORD', '3FA': 'FORD', '3FM': 'FORD', '3FT': 'FORD', 'NM0': 'FORD', 'WF0': 'FORD',
    '1LN': 'LINCOLN', '2LM': 'LINCOLN', '5LM': 'LINCOLN',
    'KMH': 'HYUNDAI', '5NP': 'HYUNDAI', '5NM': 'HYUNDAI', 'KM8': 'HYUNDAI', '5XY': 'KIA', 'KNA': 'KIA', 'KND': 'KIA', '5XX': 'KIA', '3KP': 'KIA',
    'JM1': 'MAZDA', 'JM3': 'MAZDA', '3MZ': 'MAZDA', '3MV': 'MAZDA', '1YV': 'MAZDA', '4F2': 'MAZDA', '4F4': 'MAZDA',
    '1HG': 'HONDA', '2HG': 'HONDA', '2HK': 'HONDA', '5FN': 'HONDA', '5J6': 'HONDA', '19X': 'HONDA', 'JHM': 'HONDA', 'SHH': 'HONDA', 'SHS': 'HONDA', '5FP': 'HONDA', '7FA': 'HONDA',
    '19U': 'ACURA', 'JH4': 'ACURA', '2HN': 'ACURA', '5J8': 'ACURA',
    'JTD': 'TOYOTA', 'JTE': 'TOYOTA', 'JTH': 'LEXUS', 'JTJ': 'LEXUS', 'JTK': 'SCION', 'JTL': 'SCION', 'JTM': 'TOYOTA', 'JTN': 'TOYOTA', 'JT2': 'TOYOTA', 'JT3': 'TOYOTA',
    '2T1': 'TOYOTA', '2T2': 'LEXUS', '2T3': 'TOYOTA', '4T1': 'TOYOTA', '4T3': 'TOYOTA', '4T4': 'TOYOTA', '5TD': 'TOYOTA', '5TF': 'TOYOTA', '5TE': 'TOYOTA', '5TB': 'TOYOTA', '5YF': 'TOYOTA', '3TM': 'TOYOTA', '3TY': 'TOYOTA',
    'JF1': 'SUBARU', 'JF2': 'SUBARU', '4S3': 'SUBARU', '4S4': 'SUBARU',
    '1G1': 'CHEVROLET', '1GC': 'CHEVROLET', '1GN': 'CHEVROLET', '1GB': 'CHEVROLET', '2G1': 'CHEVROLET', '2GN': 'CHEVROLET', '3G1': 'CHEVROLET', '3GC': 'CHEVROLET', '3GN': 'CHEVROLET', 'KL1': 'CHEVROLET', 'KL7': 'CHEVROLET', 'KL8': 'CHEVROLET',
    '1GT': 'GMC', '1GK': 'GMC', '2GK': 'GMC', '3GK': 'GMC', '3GT': 'GMC', '4GD': 'BUICK', '1G4': 'BUICK', '2G4': 'BUICK', '5GA': 'BUICK', 'KL4': 'BUICK', '1G6': 'CADILLAC', '1GY': 'CADILLAC', '1G8': 'SATURN', '5GZ': 'SATURN', '1G2': 'PONTIAC',
    '1C4': 'JEEP', '1J4': 'JEEP', '1J8': 'JEEP', '3C4': 'CHRYSLER', '2C4': 'CHRYSLER', '2C3': 'CHRYSLER', '1C3': 'CHRYSLER', '2A4': 'CHRYSLER', 'ZAC': 'JEEP',
    '1B3': 'DODGE', '2B3': 'DODGE', '2D4': 'DODGE', '2D8': 'DODGE', '3D4': 'DODGE', '1D4': 'DODGE', '1D7': 'DODGE', '3D7': 'RAM', '1C6': 'RAM', '3C6': 'RAM', '3C7': 'RAM', 'ZFB': 'FIAT', '3C3': 'FIAT',
    'WVW': 'VOLKSWAGEN', 'WVG': 'VOLKSWAGEN', '3VW': 'VOLKSWAGEN', '1VW': 'VOLKSWAGEN', '3VV': 'VOLKSWAGEN', 'WAU': 'AUDI', 'WA1': 'AUDI', 'TRU': 'AUDI',
    'WBA': 'BMW', 'WBS': 'BMW', 'WBX': 'BMW', 'WBY': 'BMW', '5UX': 'BMW', '5UJ': 'BMW', '4US': 'BMW', 'WMW': 'MINI',
    'JA3': 'MITSUBISHI', 'JA4': 'MITSUBISHI', 'ML3': 'MITSUBISHI', '4A3': 'MITSUBISHI', '4A4': 'MITSUBISHI',
    'WDD': 'MERCEDES-BENZ', 'WDC': 'MERCEDES-BENZ', 'WDB': 'MERCEDES-BENZ', '4JG': 'MERCEDES-BENZ', '55S': 'MERCEDES-BENZ', 'W1K': 'MERCEDES-BENZ', 'W1N': 'MERCEDES-BENZ',
    '5YJ': 'TESLA', '7SA': 'TESLA', 'LRW': 'TESLA', 'YV1': 'VOLVO', 'YV4': 'VOLVO', '7JR': 'VOLVO', 'SAL': 'LAND ROVER', 'SAJ': 'JAGUAR', 'JS3': 'SUZUKI', 'JS2': 'SUZUKI', 'ZAR': 'ALFA ROMEO'
  };

  function clean(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  function checkDigit(vin) {
    var sum = 0;
    for (var i = 0; i < 17; i++) {
      var c = vin[i];
      var n = /[0-9]/.test(c) ? +c : TRANS[c];
      if (n === undefined) return null;
      sum += n * WEIGHTS[i];
    }
    var r = sum % 11;
    return r === 10 ? 'X' : String(r);
  }

  /*
   * Model year from position 10. Letters repeat every 30 years; for North-American light vehicles, a letter in
   * position 7 means 2010 or later, a digit means 2009 or earlier. Otherwise pick the latest year not in the future.
   */
  function modelYear(vin, now) {
    var i = YEARS.indexOf(vin[9]);
    if (i < 0) return null;
    var a = 1980 + i, b = 2010 + i;
    var thisYear = (now || new Date()).getFullYear() + 1;
    if (/[A-Z]/.test(vin[6]) && /^[1-5]/.test(vin[0])) return b;
    if (/[0-9]/.test(vin[6]) && /^[1-5]/.test(vin[0])) return a;
    return b <= thisYear ? b : a;
  }

  /* Offline decode. Returns { vin, valid, errors[], checkOk, year, make }. */
  function decodeLocal(raw, now) {
    var vin = clean(raw);
    var res = { vin: vin, valid: false, errors: [], checkOk: null, year: null, make: null, source: 'offline' };
    if (vin.length !== 17) { res.errors.push('A VIN has 17 characters; this one has ' + vin.length + '.'); return res; }
    if (/[IOQ]/.test(vin)) { res.errors.push('VINs never use the letters I, O or Q. Check for a 1 or 0.'); return res; }
    res.valid = true;
    var cd = checkDigit(vin);
    // The check digit is mandatory in North America; elsewhere it's optional, so only warn.
    res.checkOk = cd === vin[8];
    if (!res.checkOk && /^[1-5]/.test(vin)) res.errors.push('The check digit doesn\'t match: one character is probably mistyped.');
    res.year = modelYear(vin, now);
    res.make = WMI[vin.slice(0, 3)] || null;
    return res;
  }

  function mapTrans(s) {
    s = String(s || '').toLowerCase();
    if (!s) return null;
    if (/cvt|continuously/.test(s)) return 'cvt';
    if (/dct|dual.?clutch|dsg|powershift/.test(s)) return 'dct';
    if (/manual|standard/.test(s)) return 'manual';
    if (/auto/.test(s)) return 'auto';
    return null;
  }
  function mapDrive(s) {
    s = String(s || '').toLowerCase();
    if (/awd|all.?wheel/.test(s)) return 'awd';
    if (/4wd|4x4|four.?wheel|4-wheel/.test(s)) return '4wd';
    if (/rwd|rear/.test(s)) return 'rwd';
    if (/fwd|front/.test(s)) return 'fwd';
    return null;
  }
  function mapFuel(r) {
    var e = String(r.ElectrificationLevel || '').toLowerCase();
    var f = String(r.FuelTypePrimary || '').toLowerCase();
    if (/bev|battery electric/.test(e) || f === 'electric') return 'ev';
    if (/hev|phev|hybrid/.test(e)) return 'hybrid';
    if (/diesel/.test(f)) return 'diesel';
    if (f) return 'gas';
    return null;
  }
  function titleCase(s) {
    return String(s || '').toLowerCase().replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }

  /* Turn a vPIC DecodeVinValues result row into vehicle fields. Empty strings mean "unknown". */
  function fromVpic(r) {
    var disp = parseFloat(r.DisplacementL);
    return {
      year: parseInt(r.ModelYear, 10) || null,
      make: r.Make ? String(r.Make).toUpperCase() : null,
      model: r.Model || null,
      trim: [r.Trim, r.Series].filter(Boolean).join(' ') || null,
      disp: disp ? Math.round(disp * 10) / 10 : null,
      cyl: parseInt(r.EngineCylinders, 10) || null,
      trans: mapTrans(r.TransmissionStyle),
      drive: mapDrive(r.DriveType),
      fuel: mapFuel(r),
      body: r.BodyClass || null,
      errorText: r.ErrorCode && r.ErrorCode !== '0' ? r.ErrorText : null
    };
  }

  function decodeOnline(vin, fetchFn) {
    var f = fetchFn || fetch;
    var url = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/' + encodeURIComponent(clean(vin)) + '?format=json';
    return f(url).then(function (res) {
      if (!res.ok) throw new Error('VIN service answered ' + res.status);
      return res.json();
    }).then(function (j) {
      var r = j && j.Results && j.Results[0];
      if (!r) throw new Error('VIN service returned nothing');
      var out = fromVpic(r);
      out.source = 'NHTSA vPIC';
      return out;
    });
  }

  var api = { clean: clean, checkDigit: checkDigit, modelYear: modelYear, decodeLocal: decodeLocal, decodeOnline: decodeOnline,
    fromVpic: fromVpic, mapTrans: mapTrans, titleCase: titleCase, WMI: WMI };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).vin = api;
})(this);
