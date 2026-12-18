/*
 * OBD2 "computer check" through a Bluetooth LE ELM327 adapter (Web Bluetooth: Chrome on Android, desktop
 * Chrome/Edge; not iPhone). Classic-Bluetooth-only adapters can't be reached from a browser, so the app
 * asks for a "BLE" / "Bluetooth 4.0" adapter.
 *
 *   transport  { write(text) -> Promise, onData(cb), close() }  (BLE, or a simulator for demos and tests)
 *   Elm        sends AT/OBD commands, waits for the ">" prompt, returns the cleaned response
 *   scan()     reads everything the check needs and returns a plain object (stored with the appraisal)
 *   analyze()  turns a scan into findings: codes, recently-cleared codes, readiness, VIN match, warm engine,
 *              battery/charging, fuel trims
 *
 * The parsers and analyze() are pure and run in Node for tests.
 */
(function (root) {
  var DTC = root.AB && root.AB.dtc || (typeof require !== 'undefined' ? require('./data/dtc.js') : null);

  // ---------- response parsing ----------
  function lines(resp) {
    return String(resp || '').replace(/>/g, '').split(/[\r\n]+/).map(function (l) { return l.trim(); })
      .filter(function (l) { return l && !/^SEARCHING/i.test(l) && !/^BUS INIT/i.test(l); });
  }
  function bad(resp) { return /NO DATA|UNABLE TO CONNECT|\?|ERROR|STOPPED|NO RESPONSE/i.test(resp); }
  function hex(s) { return s.replace(/[^0-9A-Fa-f]/g, '').toUpperCase(); }

  /*
   * Group a response into messages. CAN multi-frame answers look like "014", "0: 49 02 01 ..", "1: ..";
   * those frames are joined into one message. Single-frame answers (one per ECU) stay separate.
   */
  function messages(resp) {
    var ls = lines(resp), out = [], cur = null;
    ls.forEach(function (l) {
      if (/^[0-9A-F]{3}$/i.test(l.replace(/\s/g, ''))) { cur = ''; out.push(cur); return; } // byte count header
      var m = l.match(/^([0-9A-F]):\s*(.*)$/i);
      if (m) {
        if (cur === null) { cur = ''; out.push(cur); }
        out[out.length - 1] += hex(m[2]);
        return;
      }
      cur = null;
      out.push(hex(l));
    });
    return out.filter(Boolean);
  }
  function bytesOf(h) { var b = []; for (var i = 0; i + 1 < h.length; i += 2) b.push(parseInt(h.substr(i, 2), 16)); return b; }

  // Data bytes for a mode 01 PID ("41 0C 1A F8" -> [0x1A, 0xF8]), from the first ECU that answered.
  function pid01(resp, pid) {
    if (bad(resp)) return null;
    var want = '41' + pid.toUpperCase();
    var ms = messages(resp);
    for (var i = 0; i < ms.length; i++) {
      var k = ms[i].indexOf(want);
      if (k >= 0) return bytesOf(ms[i].slice(k + 4));
    }
    return null;
  }

  function dtcName(b1, b2) {
    return 'PCBU'[b1 >> 6] + ((b1 >> 4) & 3) + (b1 & 15).toString(16).toUpperCase() + ('0' + b2.toString(16).toUpperCase()).slice(-2);
  }
  /* Trouble codes from a mode 03 / 07 / 0A response. isCan: the protocol puts a code count first. */
  function parseDtcs(resp, mode, isCan) {
    if (bad(resp)) return [];
    var head = { '03': '43', '07': '47', '0A': '4A' }[mode];
    var out = [];
    messages(resp).forEach(function (m) {
      var k = m.indexOf(head);
      if (k !== 0) return;
      var b = bytesOf(m.slice(2));
      if (isCan || b.length % 2 === 1) b = b.slice(1, 1 + 2 * b[0]);
      for (var i = 0; i + 1 < b.length; i += 2) {
        if (b[i] === 0 && b[i + 1] === 0) continue;
        var c = dtcName(b[i], b[i + 1]);
        if (out.indexOf(c) < 0) out.push(c);
      }
    });
    return out;
  }

  /* VIN from mode 09 PID 02 (CAN multi-frame or older one-line-per-frame). */
  function parseVin(resp) {
    if (bad(resp)) return null;
    var chars = '';
    messages(resp).forEach(function (m) {
      var k = m.indexOf('4902');
      if (k < 0) return;
      bytesOf(m.slice(k + 6)).forEach(function (c) { if (c >= 48 && c <= 90) chars += String.fromCharCode(c); });
    });
    chars = chars.replace(/[^A-HJ-NPR-Z0-9]/g, '');
    return chars.length >= 17 ? chars.slice(-17) : null;
  }

  var SPARK = ['Catalytic converter', 'Heated catalyst', 'Fuel vapour (EVAP) system', 'Secondary air', null, 'Oxygen sensors', 'Oxygen sensor heaters', 'EGR / variable valve timing'];
  var DIESEL = ['NMHC catalyst', 'NOx / SCR', null, 'Boost pressure', null, 'Exhaust gas sensor', 'Particulate filter', 'EGR / variable valve timing'];
  /* Monitor status since codes cleared (PID 01): MIL, code count and readiness of each supported monitor. */
  function parseStatus(b) {
    if (!b || b.length < 4) return null;
    var A = b[0], B = b[1], C = b[2], D = b[3], diesel = !!(B & 8);
    var mons = [];
    [['Misfire', 0], ['Fuel system', 1], ['Engine components', 2]].forEach(function (x) {
      if (B & (1 << x[1])) mons.push({ name: x[0], ready: !(B & (1 << (x[1] + 4))), continuous: true });
    });
    (diesel ? DIESEL : SPARK).forEach(function (n, i) {
      if (n && (C & (1 << i))) mons.push({ name: n, ready: !(D & (1 << i)), evap: i === 2 && !diesel });
    });
    return { mil: !!(A & 128), count: A & 127, diesel: diesel, monitors: mons };
  }
  function word(b) { return b && b.length >= 2 ? b[0] * 256 + b[1] : null; }

  // ---------- ELM327 session ----------
  function Elm(transport, opts) {
    this.t = transport; this.buf = ''; this.wait = null;
    this.log = (opts && opts.log) || function () {};
    var self = this;
    transport.onData(function (s) {
      self.buf += s;
      if (self.buf.indexOf('>') >= 0 && self.wait) {
        var r = self.buf; self.buf = '';
        var w = self.wait; self.wait = null; clearTimeout(w.timer); w.res(r);
      }
    });
  }
  Elm.prototype.send = function (cmd, ms) {
    var self = this;
    return new Promise(function (res, rej) {
      self.buf = '';
      self.wait = { res: res, timer: setTimeout(function () { self.wait = null; rej(new Error('The adapter stopped answering (' + cmd + ').')); }, ms || 5000) };
      self.t.write(cmd + '\r').catch(function (e) { clearTimeout(self.wait && self.wait.timer); self.wait = null; rej(e); });
    }).then(function (r) { self.log(cmd, r); return r; });
  };

  /*
   * Run the full check. progress(text, fraction). Resolves to the scan object; individual PIDs a car doesn't
   * support are simply left null.
   */
  function scan(transport, progress, opts) {
    progress = progress || function () {};
    var e = new Elm(transport, opts), s = { at: Date.now() };
    var steps = [
      ['ATZ', 'Waking up the adapter', 6000], ['ATE0'], ['ATL0'], ['ATS1'], ['ATH0'], ['ATSP0'],
      ['0100', 'Connecting to the car\'s computer', 15000]
    ];
    var n = 0, total = 22;
    function tick(label) { n++; if (label) progress(label, Math.min(.98, n / total)); }
    function q(cmd, ms) { return e.send(cmd, ms).catch(function () { return 'NO DATA'; }); }
    return steps.reduce(function (p, st) {
      return p.then(function () { tick(st[1]); return e.send(st[0], st[2]); }).then(function (r) {
        if (st[0] === '0100' && (bad(r) || !pid01(r, '00'))) throw new Error('The adapter is connected but the car didn\'t answer. Turn the key to ON (or start the engine) and try again.');
      });
    }, Promise.resolve()).then(function () {
      return q('ATDPN');
    }).then(function (r) {
      var p = (lines(r)[0] || '').replace(/^A/, '');
      s.protocol = p; s.can = /^[6-9AB]$/i.test(p);
      tick('Reading the check-engine status');
      return q('0101');
    }).then(function (r) {
      var st = parseStatus(pid01(r, '01'));
      if (st) { s.mil = st.mil; s.dtcCount = st.count; s.diesel = st.diesel; s.monitors = st.monitors; }
      tick('Reading trouble codes'); return q('03', 8000);
    }).then(function (r) {
      s.stored = parseDtcs(r, '03', s.can);
      tick('Reading pending codes'); return q('07', 8000);
    }).then(function (r) {
      s.pending = parseDtcs(r, '07', s.can);
      tick('Reading permanent codes'); return q('0A', 8000);
    }).then(function (r) {
      s.permanent = parseDtcs(r, '0A', s.can);
      tick('Checking when codes were last cleared'); return q('0131');
    }).then(function (r) {
      s.distSinceClear = word(pid01(r, '31'));
      return q('014E');
    }).then(function (r) {
      s.minSinceClear = word(pid01(r, '4E'));
      return q('0130');
    }).then(function (r) {
      var b = pid01(r, '30'); s.warmups = b ? b[0] : null;
      return q('0121');
    }).then(function (r) {
      s.distMilOn = word(pid01(r, '21'));
      tick('Reading the VIN stored in the computer'); return q('0902', 8000);
    }).then(function (r) {
      s.vin = parseVin(r);
      tick('Reading temperatures and voltage'); return q('0105');
    }).then(function (r) {
      var b = pid01(r, '05'); s.coolant = b ? b[0] - 40 : null;
      return q('0146');
    }).then(function (r) {
      var b = pid01(r, '46'); s.ambient = b ? b[0] - 40 : null;
      return q('010F');
    }).then(function (r) {
      var b = pid01(r, '0F'); s.intake = b ? b[0] - 40 : null;
      return q('010C');
    }).then(function (r) {
      var b = pid01(r, '0C'); s.rpm = b ? Math.round(word(b) / 4) : null;
      return q('0142');
    }).then(function (r) {
      var b = pid01(r, '42');
      if (b) s.voltage = Math.round(word(b) / 100) / 10;
      return b ? null : q('ATRV');
    }).then(function (r) {
      if (r && s.voltage == null) { var m = String(r).match(/(\d+(?:\.\d+)?)\s*V/i); if (m) s.voltage = +m[1]; }
      tick('Reading fuel trims');
      return q('0107');
    }).then(function (r) {
      var b = pid01(r, '07'); s.ltft1 = b ? Math.round((b[0] - 128) * 1000 / 128) / 10 : null;
      return q('0109');
    }).then(function (r) {
      var b = pid01(r, '09'); s.ltft2 = b ? Math.round((b[0] - 128) * 1000 / 128) / 10 : null;
      s.running = s.rpm != null ? s.rpm > 300 : null;
      progress('Done', 1);
      return s;
    });
  }

  // ---------- analysis ----------
  var CLEAR_KM = 160, CLEAR_MIN = 1200, CLEAR_WARMUPS = 10;

  /*
   * Findings from a scan: [{ id, title, detail, status: 'ok'|'issue', issue: { id, label, sev, cost } }].
   * vehicleVin: the VIN the buyer entered (for the match check).
   */
  function analyze(s, vehicleVin) {
    var out = [];
    function add(id, title, ok, detail, label, sev, cost) {
      out.push({ id: 'obd-' + id, title: title, detail: detail, status: ok ? 'ok' : 'issue', issue: { id: 'found', label: label || title, sev: sev || 'moderate', cost: cost || [0, 0] } });
    }
    if (!s) return out;
    var stored = s.stored || [], pending = s.pending || [], perm = s.permanent || [];

    // Every code once: stored beats permanent beats pending.
    var codes = {};
    stored.forEach(function (c) { codes[c] = 'stored'; });
    perm.forEach(function (c) { if (!codes[c]) codes[c] = 'permanent'; });
    pending.forEach(function (c) { if (!codes[c]) codes[c] = 'pending'; });
    var list = Object.keys(codes);

    // Check-engine light. When codes explain it, its own cost is zero so it isn't counted twice.
    if (s.mil != null) {
      add('mil', 'Check-engine light', !s.mil,
        s.mil ? 'The check-engine light is on' + (s.distMilOn ? ' and has been for ' + s.distMilOn + ' km' : '') + '.' : 'The check-engine light is off.',
        'Check-engine light is on', 'major', list.length ? [0, 0] : [100, 1500]);
    }
    if (!list.length && (s.stored || s.pending)) add('codes', 'Trouble codes', true, 'No trouble codes stored or pending.');
    list.forEach(function (c) {
      var d = DTC.describe(c), kind = codes[c];
      var sev = kind === 'pending' && d.sev !== 'dealbreaker' ? lower(d.sev) : d.sev;
      add('dtc-' + c, c + ': ' + d.text, false,
        kind === 'pending' ? 'Pending: the computer has seen this once but hasn\'t confirmed it yet.' : kind === 'permanent' ? 'Permanent: the fault is still present, even if codes were erased.' : 'Stored trouble code.',
        c + ' ' + (kind === 'stored' ? '' : '(' + kind + ') ') + d.text, sev, d.cost);
    });

    // Erased codes. Permanent codes with no stored codes means someone cleared them but the fault remains.
    if (perm.length && !stored.length) {
      add('erased', 'Codes erased, fault still there', false, 'The computer still remembers ' + perm.join(', ') + ' as permanent codes after the stored codes were cleared.', 'Trouble codes were erased but the fault is still there', 'major', [0, 0]);
    }
    var recent = (s.distSinceClear != null && s.distSinceClear < CLEAR_KM) || (s.minSinceClear != null && s.minSinceClear < CLEAR_MIN) || (s.warmups != null && s.warmups < CLEAR_WARMUPS);
    if (s.distSinceClear != null || s.minSinceClear != null || s.warmups != null) {
      var bits = [];
      if (s.distSinceClear != null) bits.push(s.distSinceClear + ' km');
      if (s.warmups != null) bits.push(s.warmups + ' warm-ups');
      if (s.minSinceClear != null) bits.push(Math.round(s.minSinceClear / 60) + ' h of running');
      add('cleared', 'Codes not cleared recently', !recent,
        (recent ? 'Codes or the computer\'s memory were reset only ' : 'Last reset ') + bits.join(', ') + ' ago.' +
        (recent ? ' Sellers sometimes clear codes to hide a check-engine light. A new battery also resets this, so ask why.' : ''),
        'Trouble codes cleared recently (' + bits[0] + ' ago)', 'major', [0, 0]);
    }

    // Readiness monitors. One unfinished EVAP monitor is common and fine.
    if (s.monitors && s.monitors.length) {
      var notReady = s.monitors.filter(function (m) { return !m.ready; });
      var worrying = notReady.filter(function (m) { return !m.evap; });
      var ok = !notReady.length || (notReady.length === 1 && !worrying.length);
      add('ready', 'Emissions self-checks complete', ok,
        notReady.length ? 'Not finished: ' + notReady.map(function (m) { return m.name; }).join(', ') + '. ' + (ok ? 'One unfinished EVAP check is normal.' : 'Several unfinished checks usually means codes were cleared or the battery was disconnected recently.')
          : 'All ' + s.monitors.length + ' self-checks are complete.',
        notReady.length + ' emissions self-checks not finished', 'moderate', [0, 0]);
    }

    // VIN in the computer vs. the car's paperwork.
    if (s.vin) {
      var v = String(vehicleVin || '').toUpperCase();
      if (v.length === 17) add('vin', 'Computer VIN matches the car', v === s.vin, 'Computer says ' + s.vin + (v === s.vin ? ': matches.' : ', but the car / papers say ' + v + '. The engine computer may be from another car, or the VIN plate may not be original.'), 'VIN in the engine computer doesn\'t match the car', 'dealbreaker', [0, 0]);
    }

    // Engine pre-warmed? Only meaningful with the engine off (or just started).
    if (s.coolant != null && !s.running) {
      var ref = s.ambient != null ? s.ambient : s.intake;
      var warm = ref != null ? s.coolant - ref > 15 : s.coolant > 45;
      add('cold', 'Engine is cold', !warm, 'Coolant ' + s.coolant + '°C' + (ref != null ? ', outside ' + ref + '°C' : '') + '.' + (warm ? ' The engine was run before you arrived, which can hide hard starts, smoke and noises.' : ''), 'Engine was warmed up before you arrived', 'moderate', [0, 0]);
    }

    // Battery (engine off) or charging (engine running).
    if (s.voltage != null) {
      if (s.running) {
        var chargeOk = s.voltage >= 13.2 && s.voltage <= 15;
        add('volt', 'Charging system', chargeOk, s.voltage + ' V with the engine running (normal 13.5–14.7 V).', s.voltage < 13.2 ? 'Alternator not charging properly' : 'Charging voltage too high', 'moderate', [300, 800]);
      } else {
        add('volt', 'Battery', s.voltage >= 12.2, s.voltage + ' V with the engine off (healthy is about 12.4–12.8 V).', 'Weak battery', 'minor', [150, 300]);
      }
    }

    // Long-term fuel trims (need a warm, running engine).
    if (s.running && (s.ltft1 != null || s.ltft2 != null)) {
      var t = [s.ltft1, s.ltft2].filter(function (x) { return x != null; });
      var worst = t.reduce(function (a, x) { return Math.abs(x) > Math.abs(a) ? x : a; }, 0);
      add('trim', 'Fuel mixture normal', Math.abs(worst) <= 10, 'Long-term fuel trim ' + t.map(function (x) { return (x > 0 ? '+' : '') + x + '%'; }).join(' / ') + ' (normal is within ±10%).',
        worst > 0 ? 'Engine running lean (vacuum leak or fuel delivery)' : 'Engine running rich', 'moderate', [100, 800]);
    }
    return out;
  }
  function lower(sev) { return { major: 'moderate', moderate: 'minor', minor: 'minor' }[sev] || sev; }

  // ---------- Web Bluetooth transport ----------
  // Common BLE serial services used by ELM327 clones: FFF0 (Vgate, many generics), FFE0 (HM-10 style),
  // 18F0 (IOS-Vlink and others), and the Nordic UART service.
  var SERVICES = [0xfff0, 0xffe0, 0x18f0, '6e400001-b5a3-f393-e0a9-e50e24dcca9e', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
  function supported() { return !!(root.navigator && navigator.bluetooth && navigator.bluetooth.requestDevice); }

  function connectBle() {
    if (!supported()) return Promise.reject(new Error('This browser can\'t use Bluetooth. Use Chrome on an Android phone.'));
    var dev, notifyCh, writeCh;
    return navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }).then(function (d) {
      dev = d; return d.gatt.connect();
    }).then(function (server) {
      return server.getPrimaryServices();
    }).then(function (services) {
      // Find a notify characteristic and a write characteristic on the same service.
      return services.reduce(function (p, svc) {
        return p.then(function () {
          if (notifyCh && writeCh) return;
          return svc.getCharacteristics().then(function (chs) {
            var n = chs.filter(function (c) { return c.properties.notify || c.properties.indicate; })[0];
            var w = chs.filter(function (c) { return c.properties.write || c.properties.writeWithoutResponse; })[0];
            if (n && w) { notifyCh = n; writeCh = w; }
          }).catch(function () {});
        });
      }, Promise.resolve());
    }).then(function () {
      if (!notifyCh) throw new Error('That device doesn\'t look like an OBD2 adapter. Pick the adapter (often named OBDII, Vgate, Vlink or Veepeak).');
      return notifyCh.startNotifications();
    }).then(function () {
      var cb = function () {}, dec = new TextDecoder();
      notifyCh.addEventListener('characteristicvaluechanged', function (ev) { cb(dec.decode(ev.target.value)); });
      var enc = new TextEncoder(), nr = writeCh.properties.writeWithoutResponse && writeCh.writeValueWithoutResponse;
      return {
        name: dev.name || 'OBD2 adapter',
        onData: function (f) { cb = f; },
        write: function (text) {
          var b = enc.encode(text), p = Promise.resolve();
          for (var i = 0; i < b.length; i += 20) {
            (function (chunk) { p = p.then(function () { return nr ? writeCh.writeValueWithoutResponse(chunk) : writeCh.writeValue(chunk); }); })(b.slice(i, i + 20));
          }
          return p;
        },
        close: function () { try { dev.gatt.disconnect(); } catch (e) { /* already gone */ } }
      };
    });
  }

  // ---------- simulator (demos and tests) ----------
  /* responses: { 'ATZ': 'ELM327 v1.5', '0101': '41 01 82 07 E5 00', ... }; anything else answers NO DATA. */
  function simTransport(responses, delay) {
    var cb = function () {};
    return {
      name: 'Simulated adapter',
      onData: function (f) { cb = f; },
      write: function (text) {
        var cmd = text.trim().toUpperCase();
        var r = responses[cmd] != null ? responses[cmd] : (/^AT/.test(cmd) ? 'OK' : 'NO DATA');
        setTimeout(function () { cb(r + '\r\r>'); }, delay == null ? 5 : delay);
        return Promise.resolve();
      },
      close: function () {}
    };
  }
  var BASE = { ATZ: 'ELM327 v1.5', ATDPN: 'A6', '0100': '41 00 BE 3F A8 13', '0902': '014\r0: 49 02 01 4A 4E 38\r1: 41 53 35 4D 56 34 46\r2: 57 31 32 33 34 35 36' };
  function scenario(over) { var o = {}; for (var k in BASE) o[k] = BASE[k]; for (var j in over) o[j] = over[j]; return o; }
  var SCENARIOS = {
    // Seller cleared the codes yesterday: no stored codes, but a permanent misfire code, few km since clear,
    // most self-checks unfinished, engine warm before the buyer arrived.
    cleared: scenario({ '0101': '41 01 00 07 65 61', '03': '43 00', '07': '47 01 03 01', '0A': '4A 01 03 01', '0131': '41 31 00 1C', '014E': '41 4E 00 5A', '0130': '41 30 03',
      '0105': '41 05 5A', '0146': '41 46 32', '010C': '41 0C 00 00', '0142': '41 42 31 10' }),
    // Honest car: no codes, everything ready, cold engine, healthy battery.
    clean: scenario({ '0101': '41 01 00 07 65 00', '03': '43 00', '07': '47 00', '0A': '4A 00', '0131': '41 31 2E E0', '014E': '41 4E 27 10', '0130': '41 30 FF',
      '0105': '41 05 30', '0146': '41 46 2E', '010C': '41 0C 00 00', '0142': '41 42 31 D4' }),
    // Light on with a transmission code; running engine, lean trims.
    mil: scenario({ '0101': '41 01 82 07 65 00', '03': '43 02 07 30 01 71', '07': '47 00', '0A': '4A 02 07 30 01 71', '0131': '41 31 4E 20', '0121': '41 21 01 F4', '0130': '41 30 FF',
      '0105': '41 05 82', '010C': '41 0C 0B B8', '0142': '41 42 36 B0', '0107': '41 07 93', '0109': '41 09 8C' })
  };

  var api = { lines: lines, messages: messages, pid01: pid01, parseDtcs: parseDtcs, parseVin: parseVin, parseStatus: parseStatus,
    Elm: Elm, scan: scan, analyze: analyze, supported: supported, connectBle: connectBle, simTransport: simTransport, SCENARIOS: SCENARIOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).obd = api;
})(this);
