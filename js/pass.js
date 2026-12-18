/*
 * Paid features ("passes"). No accounts, no subscriptions that renew by surprise.
 *
 *   car  - Deal Pass: everything unlocked for one appraisal, forever.
 *   hunt - Car Hunt Pass: everything unlocked for every appraisal for 30 days.
 *   pro  - Pro (monthly, for flippers / inspectors): like hunt, renewed by the server while the subscription lasts.
 *
 * Purchase flow: the paywall opens a Stripe Payment Link (CONFIG.checkout[kind]) with client_reference_id set
 * to the appraisal id. Stripe redirects to the claim endpoint (server/claim-worker.js), which checks the paid
 * Checkout session and redirects back here with #unlock=<token>. The token is a payload signed with the
 * server's ECDSA P-256 key; the app verifies it with the public key below, so passes can't be forged by editing
 * localStorage. Until a checkout URL is configured the paywall runs in demo mode (a local test unlock).
 *
 * Restoring (no accounts): each pass keeps its signed token, so
 *   - transferLink() gives a link that carries all live passes to another phone or browser;
 *   - restore(email) asks the server to email a restore link for every purchase made with that address;
 *   - a Deal Pass whose car isn't on this phone (bought elsewhere) can be attached to a car here, once.
 * Pro renews itself: refreshPro() asks the server for a new token while the Stripe subscription is active.
 */
(function (root) {
  var CONFIG = root.AB_CONFIG || {
    prices: { car: '$7.99', hunt: '$14.99', pro: '$12.99/mo' },
    checkout: { car: '', hunt: '', pro: '' },   // Stripe Payment Link URLs
    publicKeyJwk: null                          // { kty: 'EC', crv: 'P-256', x, y } from tools/make-keys.js
  };
  var KEY = 'ab.passes';
  var mem = {};
  var store = root.localStorage || (typeof localStorage !== 'undefined' ? localStorage : { getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } });
  var DAY = 864e5;

  function load() { try { return JSON.parse(store.getItem(KEY)) || []; } catch (e) { return []; } }
  function save(l) { try { store.setItem(KEY, JSON.stringify(l)); } catch (e) { /* ignore */ } }
  function demo() { return !CONFIG.checkout.car && !CONFIG.checkout.hunt; }
  function server() { return String(CONFIG.server || '').replace(/\/$/, ''); }

  // The pass that covers this appraisal right now, if any.
  function active(carId, now) {
    now = now || Date.now();
    var best = null;
    load().forEach(function (p) {
      var ok = (p.kind === 'car' && (p.car === carId || p.moved === carId)) || ((p.kind === 'hunt' || p.kind === 'pro') && (!p.exp || p.exp > now));
      if (ok && (!best || (p.exp || Infinity) > (best.exp || Infinity))) best = p;
    });
    return best;
  }
  function has(carId) { return !!active(carId); }

  function b64u(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return atob(s); }
  function bytes(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

  // token = base64url(JSON payload) "." base64url(raw P-256 signature over the first part)
  function verify(token) {
    var parts = String(token || '').split('.');
    if (parts.length !== 2) return Promise.reject(new Error('That unlock link is incomplete.'));
    var payload;
    try { payload = JSON.parse(b64u(parts[0])); } catch (e) { return Promise.reject(new Error('That unlock link is damaged.')); }
    var crypto = root.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!CONFIG.publicKeyJwk || !crypto || !crypto.subtle) return Promise.reject(new Error('Unlocking isn\'t set up in this copy of the app.'));
    return crypto.subtle.importKey('jwk', CONFIG.publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
      .then(function (k) { return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, bytes(b64u(parts[1])), new TextEncoder().encode(parts[0])); })
      .then(function (ok) {
        if (!ok) throw new Error('That unlock link isn\'t valid.');
        return payload;
      });
  }

  // Adding the same purchase again keeps the later expiry and any car it was moved to.
  function add(p) {
    var l = load(), old = l.filter(function (x) { return p.sid && x.sid === p.sid; })[0];
    if (old) {
      if (old.moved && !p.moved) p.moved = old.moved;
      if (old.exp && p.exp && old.exp > p.exp) { p.exp = old.exp; p.token = old.token; }
    }
    l = l.filter(function (x) { return !(p.sid && x.sid === p.sid); });
    l.push(p); save(l);
    return p;
  }
  function fromToken(token) {
    return verify(token).then(function (p) { return add({ kind: p.kind, car: p.car || null, exp: p.exp || null, sid: p.sid, at: Date.now(), token: token }); });
  }

  // Called at start-up: picks up #unlock=<token>[~<token>...] after a purchase, a restore email or a transfer link.
  // Resolves to the list of passes added (empty if the link had none); rejects only if every token is bad.
  function claimFromUrl() {
    var m = (root.location ? location.hash : '').match(/unlock=([A-Za-z0-9_\-.~]+)/);
    if (!m) return Promise.resolve(null);
    history.replaceState(null, '', location.pathname + location.search);
    return claimTokens(m[1].split('~'));
  }
  function claimTokens(tokens) {
    var got = [], errs = [];
    return tokens.filter(Boolean).slice(0, 50).reduce(function (ch, t) {
      return ch.then(function () { return fromToken(t).then(function (p) { got.push(p); }, function (e) { errs.push(e); }); });
    }, Promise.resolve()).then(function () {
      if (!got.length && errs.length) throw errs[0];
      return got;
    });
  }

  // ---- restoring ----
  function live(now) {
    now = now || Date.now();
    return load().filter(function (p) { return !p.demo && p.token && (!p.exp || p.exp > now); });
  }
  // A link that adds every live pass in another browser. Anyone with it gets the passes: share it only with yourself.
  function transferLink(appUrl) {
    var t = live().map(function (p) { return p.token; });
    return t.length ? String(appUrl).split('#')[0] + '#unlock=' + t.join('~') : '';
  }
  // Deal Passes for cars that aren't on this phone (bought on another one) and not yet moved to a car here.
  function unattached(carIds) {
    var ids = {}; (carIds || []).forEach(function (id) { ids[id] = true; });
    return load().filter(function (p) { return p.kind === 'car' && !ids[p.car] && !(p.moved && ids[p.moved]); });
  }
  function attach(sid, carId) {
    var l = load(), done = false;
    l.forEach(function (p) { if (p.sid === sid && p.kind === 'car') { p.moved = carId; done = true; } });
    save(l);
    return done;
  }
  function post(path, body, fetchFn) {
    var f = fetchFn || (typeof fetch !== 'undefined' ? fetch : root.fetch);
    if (!server()) return Promise.reject(new Error('Restoring isn\'t set up in this copy of the app yet.'));
    return f(server() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The server didn\'t answer (' + r.status + '). Try again in a minute.'); return j; });
    });
  }
  function restore(email, fetchFn) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error('That doesn\'t look like an email address.'));
    return post('/restore', { email: email }, fetchFn);
  }
  // Pro: a token lasts a little over a month. Ask for a new one when it's close to running out.
  function refreshPro(fetchFn, now) {
    now = now || Date.now();
    var due = load().filter(function (p) { return p.kind === 'pro' && !p.demo && p.sid && p.exp && p.exp - now < 4 * DAY && now - p.exp < 60 * DAY; });
    if (!due.length || !server()) return Promise.resolve([]);
    return due.reduce(function (ch, p) {
      return ch.then(function (acc) {
        return post('/pro', { sid: p.sid }, fetchFn).then(function (j) { return j.token ? fromToken(j.token).then(function (np) { acc.push(np); return acc; }) : acc; }, function () { return acc; });
      });
    }, Promise.resolve([]));
  }

  function checkoutUrl(kind, carId) {
    var u = CONFIG.checkout[kind];
    if (!u) return '';
    return u + (u.indexOf('?') < 0 ? '?' : '&') + 'client_reference_id=' + encodeURIComponent(carId);
  }

  // Demo mode only: a local, unsigned pass so the paid features can be tried before payments are wired up.
  function demoUnlock(kind, carId) {
    if (!demo()) return null;
    return add({ kind: kind, car: kind === 'car' ? carId : null, exp: kind === 'car' ? null : Date.now() + 30 * DAY, demo: true, at: Date.now(), sid: 'demo-' + Date.now() });
  }
  function clearDemo() { save(load().filter(function (p) { return !p.demo; })); }
  function isPro(now) { now = now || Date.now(); return load().some(function (p) { return p.kind === 'pro' && (!p.exp || p.exp > now); }); }

  var api = { CONFIG: CONFIG, active: active, has: has, verify: verify, claimFromUrl: claimFromUrl, claimTokens: claimTokens,
    checkoutUrl: checkoutUrl, demo: demo, demoUnlock: demoUnlock, clearDemo: clearDemo, list: load, isPro: isPro,
    transferLink: transferLink, unattached: unattached, attach: attach, restore: restore, refreshPro: refreshPro, live: live,
    _reset: function () { save([]); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).pass = api;
})(this);
