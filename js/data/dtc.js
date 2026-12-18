/*
 * Plain-language meanings for common generic (SAE) trouble codes, with a rough severity and repair range.
 * Unknown codes fall back to their family (e.g. P03xx = ignition/misfire). Repair ranges are typical
 * independent-shop costs for the usual cause, for negotiating only; the real cause needs diagnosis.
 */
(function (root) {
  // code: [meaning, severity, low, high]
  var T = {
    P0008: ['Engine timing out of position (bank 1): often a stretched timing chain', 'major', 1200, 3000],
    P0009: ['Engine timing out of position (bank 2): often a stretched timing chain', 'major', 1200, 3000],
    P0011: ['Intake camshaft timing over-advanced (bank 1)', 'moderate', 150, 1200],
    P0016: ['Crankshaft/camshaft timing mismatch (bank 1): timing chain or sensor', 'major', 300, 2800],
    P0017: ['Crankshaft/camshaft timing mismatch (bank 1, exhaust cam)', 'major', 300, 2800],
    P0018: ['Crankshaft/camshaft timing mismatch (bank 2)', 'major', 300, 2800],
    P0087: ['Fuel pressure too low', 'moderate', 300, 1500],
    P0101: ['Mass air-flow sensor reading out of range', 'minor', 100, 400],
    P0113: ['Intake air temperature sensor reading high', 'minor', 50, 250],
    P0117: ['Coolant temperature sensor reading low', 'minor', 80, 250],
    P0118: ['Coolant temperature sensor reading high', 'minor', 80, 250],
    P0125: ['Engine takes too long to warm up (thermostat)', 'minor', 150, 400],
    P0128: ['Coolant runs below thermostat temperature (thermostat stuck open)', 'minor', 150, 400],
    P0130: ['Oxygen sensor circuit (bank 1, sensor 1)', 'minor', 150, 400],
    P0135: ['Oxygen sensor heater (bank 1, sensor 1)', 'minor', 150, 400],
    P0141: ['Oxygen sensor heater (bank 1, sensor 2)', 'minor', 150, 400],
    P0171: ['Engine running lean (bank 1): vacuum leak, air-flow sensor or fuel delivery', 'moderate', 100, 800],
    P0172: ['Engine running rich (bank 1)', 'moderate', 100, 800],
    P0174: ['Engine running lean (bank 2)', 'moderate', 100, 800],
    P0175: ['Engine running rich (bank 2)', 'moderate', 100, 800],
    P0217: ['Engine over-temperature', 'major', 300, 3000],
    P0234: ['Turbo over-boost', 'moderate', 200, 1500],
    P0299: ['Turbo under-boost: boost leak or failing turbo', 'moderate', 200, 2500],
    P0300: ['Random misfires', 'major', 150, 1500],
    P0301: ['Misfire in cylinder 1', 'moderate', 150, 1000],
    P0302: ['Misfire in cylinder 2', 'moderate', 150, 1000],
    P0303: ['Misfire in cylinder 3', 'moderate', 150, 1000],
    P0304: ['Misfire in cylinder 4', 'moderate', 150, 1000],
    P0305: ['Misfire in cylinder 5', 'moderate', 150, 1000],
    P0306: ['Misfire in cylinder 6', 'moderate', 150, 1000],
    P0325: ['Knock sensor circuit', 'moderate', 150, 600],
    P0326: ['Knock sensor reading out of range: can mean real engine knock', 'major', 150, 6000],
    P0335: ['Crankshaft position sensor', 'moderate', 150, 400],
    P0340: ['Camshaft position sensor', 'moderate', 150, 400],
    P0401: ['Exhaust gas recirculation (EGR) flow too low', 'moderate', 200, 800],
    P0420: ['Catalytic converter below efficiency (bank 1)', 'major', 800, 2500],
    P0430: ['Catalytic converter below efficiency (bank 2)', 'major', 800, 2500],
    P0440: ['Fuel vapour (EVAP) system fault', 'minor', 100, 500],
    P0442: ['Small fuel vapour (EVAP) leak: often the gas cap', 'minor', 20, 400],
    P0446: ['EVAP vent control circuit', 'minor', 100, 400],
    P0455: ['Large fuel vapour (EVAP) leak: often the gas cap or a hose', 'minor', 20, 500],
    P0456: ['Very small fuel vapour (EVAP) leak', 'minor', 20, 400],
    P0457: ['EVAP leak: gas cap loose or missing', 'minor', 10, 50],
    P0500: ['Vehicle speed sensor', 'moderate', 150, 400],
    P0505: ['Idle control system', 'minor', 100, 500],
    P0507: ['Idle speed higher than expected: often a vacuum leak', 'minor', 100, 500],
    P0520: ['Oil pressure sensor circuit', 'moderate', 100, 300],
    P0521: ['Oil pressure out of range: can mean real low oil pressure', 'major', 100, 4000],
    P0562: ['System voltage low: battery or alternator', 'moderate', 150, 800],
    P0563: ['System voltage high: charging system', 'moderate', 300, 800],
    P0600: ['Engine computer communication fault', 'major', 300, 1500],
    P0606: ['Engine computer internal fault', 'major', 500, 1800],
    P0700: ['Transmission fault stored: needs a transmission scan', 'major', 200, 4500],
    P0715: ['Transmission input speed sensor', 'moderate', 200, 600],
    P0720: ['Transmission output speed sensor', 'moderate', 200, 600],
    P0730: ['Incorrect gear ratio: transmission slipping', 'dealbreaker', 2500, 5000],
    P0731: ['Gear 1 ratio incorrect: transmission slipping', 'dealbreaker', 2500, 5000],
    P0732: ['Gear 2 ratio incorrect: transmission slipping', 'dealbreaker', 2500, 5000],
    P0733: ['Gear 3 ratio incorrect: transmission slipping', 'dealbreaker', 2500, 5000],
    P0734: ['Gear 4 ratio incorrect: transmission slipping', 'dealbreaker', 2500, 5000],
    P0740: ['Torque converter clutch circuit', 'major', 300, 2500],
    P0741: ['Torque converter clutch stuck off: shudder or slip', 'major', 500, 2500],
    P0744: ['Torque converter clutch intermittent', 'major', 500, 2500],
    P0750: ['Shift solenoid A', 'major', 300, 1200],
    P0755: ['Shift solenoid B', 'major', 300, 1200],
    P0776: ['Pressure control solenoid B stuck off', 'major', 400, 2500],
    P0841: ['Transmission fluid pressure sensor', 'moderate', 200, 800],
    P0868: ['Transmission fluid pressure low', 'major', 300, 4000],
    P0882: ['Transmission computer power input low', 'moderate', 150, 600],
    P2187: ['Engine lean at idle (bank 1): vacuum leak', 'moderate', 100, 600],
    P2188: ['Engine rich at idle (bank 1)', 'moderate', 100, 600],
    P2195: ['Oxygen sensor stuck lean (bank 1)', 'minor', 150, 500],
    P2270: ['Downstream oxygen sensor stuck lean', 'minor', 150, 400],
    P2463: ['Diesel particulate filter soot build-up', 'major', 500, 3000],
    U0100: ['Lost communication with the engine computer', 'major', 200, 1500],
    U0101: ['Lost communication with the transmission computer', 'major', 200, 1500],
    U0121: ['Lost communication with the ABS module', 'moderate', 200, 1200],
    U0140: ['Lost communication with the body module', 'moderate', 200, 800],
    U0155: ['Lost communication with the instrument cluster', 'moderate', 200, 800]
  };

  // Family fallbacks by the first two characters after the letter.
  var FAMILY = [
    [/^P1/, 'Manufacturer-specific engine/transmission code: look it up for this make', 'moderate', 100, 1500],
    [/^P0[01]/, 'Fuel and air metering', 'moderate', 100, 800],
    [/^P02/, 'Fuel injector or fuel system circuit', 'moderate', 150, 1000],
    [/^P03/, 'Ignition or misfire', 'moderate', 150, 1000],
    [/^P04/, 'Emissions control', 'minor', 100, 1500],
    [/^P05/, 'Speed, idle control or engine inputs', 'moderate', 100, 600],
    [/^P06/, 'Engine computer or its outputs', 'major', 200, 1500],
    [/^P0[789]/, 'Transmission', 'major', 300, 4500],
    [/^P2/, 'Fuel, air or emissions (extended)', 'moderate', 100, 1200],
    [/^P3/, 'Engine (extended)', 'moderate', 100, 1200],
    [/^C/, 'Chassis: brakes, ABS, steering or suspension', 'moderate', 150, 1200],
    [/^B/, 'Body: airbags, seats, lighting or comfort', 'moderate', 100, 1000],
    [/^U/, 'Network: modules not talking to each other', 'moderate', 200, 1200]
  ];

  function describe(code) {
    var t = T[code];
    if (t) return { code: code, text: t[0], sev: t[1], cost: [t[2], t[3]], known: true };
    for (var i = 0; i < FAMILY.length; i++) {
      var f = FAMILY[i];
      if (f[0].test(code)) return { code: code, text: f[1] + ' (' + code + ')', sev: f[2], cost: [f[3], f[4]], known: false };
    }
    return { code: code, text: 'Trouble code ' + code, sev: 'moderate', cost: [100, 1000], known: false };
  }

  var api = { TABLE: T, describe: describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).dtc = api;
})(this);
