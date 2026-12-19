/*
 * Listing reader (Cloudflare Worker). Browsers can't read other websites' pages directly, so the app asks
 * this worker to fetch a car ad and send back the parts that describe the car: the <head> (title, Open
 * Graph tags), schema.org JSON-LD blocks and the start of the page text. The app does the parsing.
 *
 *   GET /listing?url=https://www.kijiji.ca/v-cars-trucks/...   ->  { url, status, html }
 *
 * Vars:
 *   APP_ORIGIN   e.g. https://revamped.github.io   (only this origin may call the worker)
 *   HOSTS        optional comma list of allowed sites, e.g. "kijiji.ca,autotrader.ca,cargurus.ca,craigslist.org"
 *
 * Nothing is stored. Some sites block automated requests or need a login (Facebook): the app then falls back
 * to what the link itself says, and suggests screenshots.
 */
var MAX = 1500000;

function cors(env) {
  return { 'Access-Control-Allow-Origin': env.APP_ORIGIN || '*', 'Vary': 'Origin', 'Content-Type': 'application/json' };
}
function bad(msg, status, env) { return new Response(JSON.stringify({ error: msg }), { status: status, headers: cors(env) }); }

function allowed(u, env) {
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  var h = u.hostname.toLowerCase();
  if (h === 'localhost' || /^[\d.]+$/.test(h) || h.indexOf(':') >= 0 || /\.(local|internal|lan)$/.test(h)) return false;
  if (!env.HOSTS) return true;
  return env.HOSTS.split(',').some(function (x) { x = x.trim().toLowerCase(); return x && (h === x || h.endsWith('.' + x)); });
}

// Keep what describes the car: <head>, JSON-LD, then visible text from the start of the body.
function slim(html) {
  var head = (html.match(/<head[\s\S]*?<\/head>/i) || [''])[0];
  var ld = html.match(/<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || [];
  var body = html.replace(/^[\s\S]*?<body[^>]*>/i, '').replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').slice(0, 300000);
  return head + '\n' + ld.join('\n') + '\n' + nextListing(html) + '\n<body>' + body + '</body>';
}
// Next.js listing pages (AutoTrader.ca and other AutoScout24-platform sites) keep the ad's details, VIN included,
// in a big __NEXT_DATA__ script. Keep only the listing part, without the photo lists.
function nextListing(html) {
  var m = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return '';
  try {
    var ld = JSON.parse(m[1]).props.pageProps.listingDetails;
    if (!ld || !ld.vehicle) return '';
    ['images', 'headerImage', 'threeSixty', 'ratings', 'partnerIntegrations', 'financingAndInsurance', 'leasingDetails'].forEach(function (k) { delete ld[k]; });
    var json = JSON.stringify({ props: { pageProps: { listingDetails: ld } } }).replace(/</g, '\\u003c');
    return json.length < 120000 ? '<script id="__NEXT_DATA__" type="application/json">' + json + '</script>' : '';
  } catch (e) { return ''; }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: Object.assign(cors(env), { 'Access-Control-Allow-Methods': 'GET' }) });
    var url = new URL(req.url);
    if (url.pathname !== '/listing') return bad('Not found', 404, env);
    var target;
    try { target = new URL(url.searchParams.get('url') || ''); } catch (e) { return bad('That isn\'t a link', 400, env); }
    if (!allowed(target, env)) return bad('That site isn\'t supported', 400, env);

    var res;
    try {
      res = await fetch(target.href, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AppraiserBuddy/1.0; listing preview)', 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-CA,en;q=0.9' },
        cf: { cacheTtl: 900, cacheEverything: true }
      });
    } catch (e) { return bad('Couldn\'t reach that site', 502, env); }
    if (!res.ok) return bad('The site said ' + res.status, 502, env);
    if (!/html/i.test(res.headers.get('content-type') || '')) return bad('That link isn\'t a web page', 415, env);
    var text = (await res.text()).slice(0, MAX);
    return new Response(JSON.stringify({ url: res.url || target.href, status: res.status, html: slim(text) }), { headers: Object.assign(cors(env), { 'Cache-Control': 'public, max-age=900' }) });
  }
};
