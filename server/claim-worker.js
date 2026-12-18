/*
 * Pass server (Cloudflare Worker, or any runtime with fetch + WebCrypto). No accounts, no database: Stripe is
 * the record of who bought what, and the app keeps signed tokens.
 *
 *   GET  /claim?session_id=cs_...   Stripe Payment Link "after payment" redirect. Checks the Checkout session is
 *                                   paid, signs a pass and redirects to APP_URL#unlock=<token>.
 *   POST /restore {email}           Finds that address's purchases in Stripe and emails a link that restores them
 *                                   (APP_URL#unlock=<token>~<token>...). Always answers the same way, so it
 *                                   doesn't reveal whether an address has bought anything.
 *   POST /pro {sid}                 Pro renewal: a fresh token while the subscription is active.
 *
 * Secrets / vars:
 *   STRIPE_SECRET_KEY   restricted key: read access to Checkout Sessions and Subscriptions
 *   PRIVATE_JWK         the private key JSON printed by tools/make-keys.js
 *   APP_URL             e.g. https://revamped.github.io/appraiser-buddy/
 *   LINK_CAR, LINK_HUNT, LINK_PRO   Stripe Payment Link ids (plink_...) for each pass
 *   RESEND_API_KEY, MAIL_FROM       for restore emails (Resend; MAIL_FROM like "Appraiser Buddy <help@yourdomain>")
 *
 * Put a Cloudflare rate-limiting rule on /restore (for example 5 requests per minute per IP).
 */
var DAY = 864e5;

function b64u(buf) {
  // strings are UTF-8 encoded first; buffers (the signature) are used byte for byte
  var bytes = typeof buf === 'string' ? new TextEncoder().encode(buf) : new Uint8Array(buf), s = '';
  for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(payload, jwk) {
  var key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  var head = b64u(JSON.stringify(payload));
  var sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head));
  return head + '.' + b64u(sig);
}

function stripe(env, path) {
  return fetch('https://api.stripe.com/v1/' + path, { headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY } }).then(function (r) {
    if (!r.ok) throw new Error('stripe ' + r.status);
    return r.json();
  });
}

function kindOf(s, env) {
  return s.payment_link === env.LINK_CAR ? 'car' : s.payment_link === env.LINK_HUNT ? 'hunt' : s.payment_link === env.LINK_PRO ? 'pro' : null;
}

// End of the paid period (newer Stripe API versions keep it on the subscription item).
function periodEnd(sub) {
  var end = sub.current_period_end || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end);
  return end ? end * 1000 : null;
}

// The pass payload for a Checkout session, or null if it isn't one of ours, isn't paid, or has run out.
async function payloadFor(s, env, now) {
  var kind = kindOf(s, env);
  if (!kind) return null;
  if (s.payment_status !== 'paid' && s.status !== 'complete') return null;
  var p = { kind: kind, sid: s.id, iat: now };
  if (kind === 'car') p.car = s.client_reference_id || null;
  if (kind === 'hunt') { p.exp = s.created * 1000 + 30 * DAY; if (p.exp < now) return null; }
  if (kind === 'pro') {
    if (!s.subscription) return null;
    var sub = await stripe(env, 'subscriptions/' + encodeURIComponent(typeof s.subscription === 'string' ? s.subscription : s.subscription.id));
    if (sub.status !== 'active' && sub.status !== 'trialing' && sub.status !== 'past_due') return null;
    p.exp = (periodEnd(sub) || now + 31 * DAY) + 2 * DAY; // a little grace for renewals that are a day late
  }
  return p;
}

function json(body, status, env) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: {
    'Content-Type': 'application/json', 'Access-Control-Allow-Origin': env.APP_ORIGIN || '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' } });
}

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

async function sendMail(env, to, subject, text, html) {
  var r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: subject, text: text, html: html })
  });
  if (!r.ok) throw new Error('mail ' + r.status);
}

var NAMES = { car: 'Deal Pass', hunt: 'Car Hunt Pass', pro: 'Pro' };

async function restore(req, env) {
  var body = await req.json().catch(function () { return {}; });
  var email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ error: 'That doesn\'t look like an email address.' }, 400, env);
  var now = Date.now(), list = await stripe(env, 'checkout/sessions?limit=50&status=complete&customer_details[email]=' + encodeURIComponent(email));
  var jwk = JSON.parse(env.PRIVATE_JWK), tokens = [], names = [];
  for (var i = 0; i < (list.data || []).length; i++) {
    var p = await payloadFor(list.data[i], env, now).catch(function () { return null; });
    if (!p) continue;
    tokens.push(await sign(p, jwk));
    names.push(NAMES[p.kind] + (p.exp ? ' (until ' + new Date(p.exp).toISOString().slice(0, 10) + ')' : ''));
  }
  var text, html;
  if (tokens.length) {
    var link = env.APP_URL + '#unlock=' + tokens.join('~');
    text = 'Here is your link to restore your Appraiser Buddy purchases on this phone or browser:\n\n' + link + '\n\nIt restores: ' + names.join(', ') + '.\n\nOpen it on the phone you want to use. Don\'t share it: anyone with the link gets the passes.';
    html = '<p>Tap the button on the phone you want to use:</p><p><a href="' + esc(link) + '" style="display:inline-block;background:#ff6a3d;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:bold">Restore my passes</a></p>' +
      '<p>It restores: ' + esc(names.join(', ')) + '.</p><p style="color:#666;font-size:13px">Don\'t share this email: anyone with the link gets the passes.</p>';
  } else {
    text = 'Someone asked to restore Appraiser Buddy purchases for this address, but we couldn\'t find any that are still active.\n\nIf you paid with another email address, try that one. If you didn\'t ask for this, you can ignore this email.';
    html = '<p>' + esc(text).replace(/\n\n/g, '</p><p>') + '</p>';
  }
  await sendMail(env, email, 'Restore your Appraiser Buddy passes', text, html);
  return json({ ok: true }, 200, env);
}

async function pro(req, env) {
  var body = await req.json().catch(function () { return {}; });
  var sid = String(body.sid || '');
  if (!/^cs_[A-Za-z0-9_]+$/.test(sid)) return json({ error: 'Bad request' }, 400, env);
  var s = await stripe(env, 'checkout/sessions/' + sid);
  if (kindOf(s, env) !== 'pro') return json({ error: 'Not a Pro purchase' }, 400, env);
  var p = await payloadFor(s, env, Date.now());
  if (!p) return json({ error: 'Your Pro subscription isn\'t active.' }, 402, env);
  return json({ token: await sign(p, JSON.parse(env.PRIVATE_JWK)) }, 200, env);
}

async function claim(url, env) {
  var sid = url.searchParams.get('session_id') || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(sid)) return new Response('Missing or bad session_id', { status: 400 });
  var s;
  try { s = await stripe(env, 'checkout/sessions/' + sid); } catch (e) { return new Response('Couldn\'t look up that purchase', { status: 502 }); }
  if (!kindOf(s, env)) return new Response('Unknown product', { status: 400 });
  // Claiming the same session again gives the same pass back (useful on a second phone).
  var p = await payloadFor(s, env, Date.now());
  if (!p) return new Response('That purchase isn\'t paid, or has run out', { status: 402 });
  return Response.redirect(env.APP_URL + '#unlock=' + await sign(p, JSON.parse(env.PRIVATE_JWK)), 302);
}

export default {
  async fetch(req, env) {
    var url = new URL(req.url);
    if (req.method === 'OPTIONS') { var pre = json({}, 200, env); return new Response(null, { status: 204, headers: pre.headers }); }
    try {
      if (url.pathname === '/claim' && req.method === 'GET') return await claim(url, env);
      if (url.pathname === '/restore' && req.method === 'POST') return await restore(req, env);
      if (url.pathname === '/pro' && req.method === 'POST') return await pro(req, env);
    } catch (e) {
      return json({ error: 'Something went wrong on our side. Try again in a minute.' }, 502, env);
    }
    return new Response('Not found', { status: 404 });
  }
};
