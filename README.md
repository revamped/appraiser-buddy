# Appraiser Buddy: used-car inspection companion (MVP)

A pocket mechanic for everyday used-car shoppers. It helps you spot money pits while the seller is standing next to you, then turns what you found into a counter-offer you can back up line by line.

Open `index.html` in a browser, or use the hosted copy: `https://revamped.github.io/appraiser-buddy/`. On Android, open it in Chrome and choose **Install** (or menu → **Add to Home screen**) to get an app icon that opens full-screen and works offline. There's no build step, no account, and no API keys.

## The flow

The app has five tabs. Buddy, the mascot, gives a tip in plain language at each step. The **Home** tab suggests what to do next.

1. **Home**: type the VIN and tap **Look up**.
   - Offline, it checks the VIN's format and check digit and reads the year and make.
   - Online, NHTSA's free vPIC service fills in the model, engine, drive and fuel. It rarely includes the transmission, so you're asked to confirm it.
   - **Known issues for this car** lists traps for that model and year (76 rules in `js/data/gotchas.js`, covering the best-selling used trucks, SUVs and sedans, plus open safety recalls that the dealer fixes free). **Your plan** shows your progress through the four steps.
   - **Before you go** (step 0 in **Your plan**, free) opens the import, seller-questions and Scam Shield screen:
     - **Import the ad** (also reachable from Home: "Have the ad? Import it"). Three ways in:
       - **Link:** paste it and tap **Get details**. With the listing reader set up (`listingProxy` in `js/config.js`, see below), the app reads the ad's schema.org car data, Open Graph tags and page text. Without it, or when a site blocks the reader, it still reads the link itself (Kijiji, Craigslist and others put "2015-nissan-rogue-sv-awd" in the address). Facebook Marketplace needs a login, so the app suggests screenshots.
       - **Screenshots:** pick up to 6. The text is read on the phone with Tesseract.js, downloaded the first time (about 6 MB from jsDelivr; set `ocr` in `config.js` to self-host). Dark-mode screenshots are inverted before reading.
       - **Share:** with the app installed on Android, **Share → Appraiser Buddy** from a browser or a marketplace app sends the link, text or screenshots straight in (`share_target` in the manifest, handled by `sw.js`).

       - **Price tracking:** a car imported from a link keeps the ad's price history. While the app is open, it re-reads saved ads through the listing reader every 6 hours or so (and on **Check now** in the Price tab), then warns on Home when the price goes up or down or the ad disappears (often: sold). A rise comes with an opening line ("It was listed at $5,950 on Dec 18"); the asking price follows the ad unless you changed it. The Garage shows ↑/↓ since the first price (`js/tracker.js`).

       You then see what was found (year, make, model, trim, price, odometer, VIN, transmission, fuel, drive, engine) and tick what to use. Empty fields are ticked; values from the VIN lookup aren't, because a mismatch is a warning sign in itself. A VIN from the ad runs the VIN lookup. The ad's text and photo also go to the Scam Shield.
     - **Ask the seller first**: questions picked for this car (transmission fluid, timing belt by mileage, AWD, rust by age, battery for EVs and hybrids, and one per known issue). Untick the ones you don't need, then copy, share or text the message. A note under each question says what a worrying answer sounds like; it's for you only and isn't sent. After sending, you can write their answers down, and they appear in the report.
     - **Scam Shield**: paste the ad or the seller's messages. Checking happens on the phone, and it flags:
       - classic scam phrases (shipping, "deployed overseas", gift cards, wires, crypto, fake escrow, deposits, verification codes)
       - signs of a curbsider (an unlicensed dealer posing as a private seller)
       - a price far below your listings
       - a VIN, year or mileage in the ad that doesn't match the car
       - **Check in person** answers (ID matches the ownership, VIN matches the papers, lien and stolen checks)

       A photo link from the ad gets Google Lens and TinEye reverse-search links. Links to official stolen-vehicle and lien checks (CPIC, Ontario UVIP, NICB, NMVTIS) and safe-payment tips round it out. The risk level shows in **Your plan** and the report. It does not change the condition score.
2. **Inspect**: a walkaround covering paperwork, body, tires and brakes, underbody, engine bay and cabin. Mark each check **Looks good / Problem / Skip**. After Paperwork, **Maintenance due at [odometer]** lists the big services the car should have had by its mileage and age (timing belt, spark plugs, coolant, transmission or CVT fluid, AWD fluids, brake fluid, drive belt, cabin filter, shocks), plus what's coming up soon. Anything not done, or without proof, goes into the offer at a typical shop price (`js/data/maintenance.js`).
   - Tap **?** for what to look at and why.
   - For a problem, pick what you found, then add a note and photos. Photos are stored on the phone only.
   - **Computer check (OBD2)** sits at the top of Inspect. Plug in a Bluetooth LE ELM327 adapter (about $20–30) and tap **Scan the car**. It works in Chrome on Android, and in Chrome or Edge on a computer; iPhone browsers can't reach Bluetooth. The scan reads:
     - the check-engine light and stored, pending and permanent trouble codes, explained in plain English
     - the km, warm-ups and running time since codes were last cleared, and which emissions self-checks aren't finished, which together catch erased codes
     - the VIN stored in the engine computer, checked against the car (it also fills in the VIN if you haven't)
     - coolant vs. outside temperature (was the engine warmed up before you arrived?)
     - battery or charging voltage, and fuel trims when the engine is running

     Each result becomes a check in the report.
   - To try the check without an adapter, add `?obdsim=cleared`, `?obdsim=clean` or `?obdsim=mil` to the URL to use a simulated adapter.
3. **Drive**: the 15-Minute Diagnostic Loop (below). Each leg has checks that match the drivetrain, with the model's known issues at the top. **Read aloud** speaks a leg's brief.
4. **Price**: starts with the **all-in price** (`js/total.js`): asking price, dealer fees, certification, sales tax, plates and, with a pass, the repairs you found. The seller type, safety certificate and certification fee are read from the ad and can be changed.
   - Ontario is built in: 13% HST at a dealer; on a private sale, 13% of the price or the wholesale value, whichever is higher. Elsewhere, type in your own rates.
   - The plates figure is an editable estimate, not an official fee.

   Then enter 3–5 similar listings. Search shortcuts open Google, Facebook Marketplace, CarGurus and AutoTrader.
   - With 3 or more listings that differ in mileage, the app fits price against mileage to estimate a fair price at this car's mileage. Otherwise it uses the median.
   - It also says whether the asking price is above or below the market.
5. **Report**: the condition score, a verdict (any deal-breaker means "walk away or get an inspection"), the problems found, and the total repairs.
   - The offer ladder (open at / aim for / walk away above) starts from the market price when the car is overpriced, and from the asking price otherwise.
   - There's an offer script to copy or share, and the page saves as a PDF.

### Free and paid

`STRATEGY.md` covers the research and the business model behind this split.

| Free | With a pass |
|---|---|
| VIN lookup, car details | — |
| Seller questions, Scam Shield, official stolen/lien check links | — |
| Computer check: codes, erased-code detection, VIN match | Repair ranges for each trouble code |
| First known issue in full; the others' titles and severity | All known issues with typical repair costs |
| Full walkaround and drive checklists, photos, notes | Repair estimate for every problem (editable) |
| Test-drive loop planning and Google Maps hand-off | — |
| Median price of your listings | Fair price for this car's mileage, and whether the asking price is too high |
| Score, verdict, list of problems | Repair totals, offer ladder, offer script, PDF/share |
| All-in price without repairs; shortlist ranked by all-in price, condition, mileage, age and safety certificate, with a budget | Repairs in the all-in price |
| Rule out / put back cars | Pro: your logo on reports, client name, flip profit, deal status, CSV export |

There are two passes, both one-time with nothing to renew:
- **Deal Pass** ($7.99): one car, forever
- **Car Hunt Pass** ($14.99): every car for 30 days

**Pro** ($12.99 a month, cancel anytime) is for flippers and inspectors. It includes:
- every paid feature on unlimited cars
- **Your business** (in Settings): your name, phone, email, website and logo appear at the top of every report and PDF, with "Prepared for" (the client) and the inspection date
- **Flip math** on the report: profit if you buy at your target, and at your walk-away price, after repairs and fees
- **Garage** status for each car (looking, offer made, bought, passed, sold), profit at a glance, and a **spreadsheet export** (CSV). Everyone gets the Garage list of saved cars.

The app renews Pro on its own while the Stripe subscription is active: a few days before the token runs out, it asks the server for a new one.

Prices are set in `js/config.js`.

### Restoring passes (no accounts)

Settings → **Passes & purchases** lists your passes and has three options:
- **Restore purchases:** type the email used at checkout. The server finds those purchases in Stripe and emails a link that restores them. The reply is the same whether or not anything was found, so it doesn't reveal who has bought what.
- **Move to another phone:** shares or copies a link carrying your signed passes. Keep it private: anyone with it gets them.
- **Deal Pass from another phone:** a Deal Pass is tied to one car. If that car isn't saved on this phone, Home offers to use the pass for the current car, once.

The paywall also has an "Already bought a pass? Restore it" link.

### FAQ

Home → **FAQ** starts with "What should I bring to a test drive?", a list to tick off, saved per car. Nine short answers follow. Four are about Ontario rules and are marked that way, with a link to the official page. Both lists are in `js/data/checklists.js` (`BRING`, `FAQ`).

### Backup

Home → **Backup** saves every car, note and photo, plus settings, in one file (`js/backup.js`). **Send a copy** shares it to email or a cloud drive. **Restore a backup** adds the cars to what's on the phone; if a car is in both, the newer copy is kept. Everything read from a backup file is checked and cleaned first. Passes aren't included: use Restore purchases or Move to another phone.

### Turning on the listing reader

Browsers can't read other sites' pages, so links go through a small worker, `server/listing-worker.js`:
1. Deploy it to Cloudflare Workers (the free plan is enough) with `APP_ORIGIN` set to the app's origin, for example `https://revamped.github.io`. You can also set `HOSTS` to the list of allowed sites.
2. Put its address in `js/config.js` as `listingProxy`, for example `'https://listing.<you>.workers.dev/listing'`.

It's live as the `appraiser-listing` worker, allowed for AutoTrader, Kijiji, CarGurus, Craigslist, Cars.com, Carpages, Clutch, Carvana and OfferUp. It returns only the page head, the JSON-LD blocks, the listing part of a Next.js page's `__NEXT_DATA__` (AutoTrader.ca keeps the VIN, trim and its own price check there) and the start of the text, and stores nothing. Big sites sometimes block automated requests. When that happens, the app falls back to the link and screenshots, so check your main sites after deploying.

### Turning on real payments

There are no accounts: a purchase gives a signed token, and the app checks it. While `js/config.js` has no checkout links, the paywall runs in **demo mode**: choosing a pass unlocks it locally for testing, and nothing is charged.

1. Run `node tools/make-keys.js`. Put the **public** key in `js/config.js` as `publicKeyJwk`, and keep the **private** key secret.
2. In Stripe, create a Payment Link for each pass. Set each link's after-payment redirect to `https://<your-worker>/claim?session_id={CHECKOUT_SESSION_ID}`, then put the link URLs in `js/config.js` under `checkout`.
3. Deploy `server/claim-worker.js` (a Cloudflare Worker, or any runtime with fetch and WebCrypto) with these settings:
   - `STRIPE_SECRET_KEY`: a restricted key that can read Checkout Sessions
   - `PRIVATE_JWK`: the private key from step 1
   - `APP_URL`
   - `LINK_CAR`, `LINK_HUNT`, `LINK_PRO`: the Payment Link IDs (Pro's link is for a monthly subscription)
   - `RESEND_API_KEY` and `MAIL_FROM` for restore emails (Resend; any email API works with a small change to `sendMail`)
   - `APP_ORIGIN`, for example `https://revamped.github.io`

   Then set `server` in `js/config.js` to the worker's address. Add a Cloudflare rate-limiting rule on `/restore`, for example 5 requests per minute per IP.
   - Optional: turn on Stripe's customer portal and put its login link in `js/config.js` as `portal`. Pro subscribers can then update their card or cancel from Settings.
4. After a purchase, the worker confirms the payment and redirects to the app with `#unlock=<token>`. The app checks the signature with the public key, so a pass can't be forged by editing browser storage.
5. Optional: partner links (a history report, a mobile inspection) go in `js/config.js` under `partners`. They appear on the report, labelled as partner links.

## Public "known problems" pages (`problems/`)

These are static pages for search engines and for sharing, generated from the same rules the app uses (`js/data/gotchas.js`). There's one for each model, make and problem, plus an index, 324 pages in all, and `sitemap.xml`. Each model page has:
- the problems by model year
- for each problem: what fails and why, when it applies (engine, transmission), how to check on a test drive and when, a typical repair cost, and a question for the seller
- questions to send the seller and the basics for any used car
- a "Check this car with Buddy" button that opens the app with the make and model filled in (`?make=…&model=…`)

They use plain HTML and CSS (`css/pages.css`), with no JavaScript, canonical links, Open Graph tags, and FAQ and breadcrumb structured data.

- **Rebuild after changing a rule:** `node tools/make-pages.js [site-url]`. The site URL defaults to `https://revamped.github.io/appraiser-buddy/`. The unit tests fail if the committed pages are out of date.
- **Models:** the list of models and the years they were sold is in `CATALOG` in `tools/make-pages.js`. A model gets a page when at least one rule matches it.
- **Search engines:** the app's service worker leaves these pages alone. Once this is on the live site, submit `sitemap.xml` in Google Search Console and Bing Webmaster Tools; GitHub Pages can't serve a `robots.txt` for a project folder.

## How the loop is planned (`js/route.js`)

1. **Start point**: the seller's address (OpenStreetMap Nominatim), the phone's GPS, or a typed `lat, lon`.
2. **Anchors**: one Overpass API query finds:
   - public surface parking within 2.5 km. Underground, multi-storey, rooftop, street-side and private lots are skipped.
   - motorway and trunk roads within 5.5 km, which count as fast even when `maxspeed` is missing.
   - primary roads within 5.5 km, but only those tagged 70 km/h or more.
   - If no fast road is found, it searches again out to 9 km.
   - If the first Overpass server fails, a second one is tried. Results are cached for 7 days per geohash-6 tile (about 1.2 km), so planning again from the same address makes no Overpass call.
3. **Candidates**: up to 4 highway points on different roads, best road class first, ideally 1.5–4.5 km away. For each one, the lot that adds the least detour is chosen.
4. **Routing and re-rolls**: each loop (Start → Lot → Highway → Start) is routed with the public OSRM server, with per-segment speed annotations.
   - Drive time is OSRM's estimate × 1.2, to allow for lights and the test manoeuvres.
   - The **highway-speed distance** is measured from the segments at 70 km/h or more.
   - The first loop that takes 10–20 minutes and has at least 2 km at highway speed is accepted. Otherwise the next candidate is tried, and the best-scoring loop is kept.
5. **Hand-off**: **Start in Google Maps** opens a directions URL with three waypoints: the parking lot, and the points where the routed path joins and leaves highway speed. Those points come from the routed path itself, so they are on the correct carriageway. This prevents the divided-highway mistake, where a point on the wrong side of the road forces a long interchange detour. You get Google's voice navigation and Android Auto/CarPlay at no cost.
   - Google may still choose slightly different streets between the waypoints.
   - **Check the route on OpenStreetMap** shows the same waypoints in OSRM.

## Files

| Path | What it is |
|---|---|
| `js/data/maintenance.js` | Service intervals by mileage, age and drivetrain, for the maintenance-due checklist |
| `js/data/checklists.js` | Walkaround sections and the four loop legs: items, issues, severity and repair ranges, and the drivetrain filters |
| `js/data/gotchas.js` | VIN gotcha rules and the matcher |
| `js/vin.js` | VIN validation, check digit, model year, WMI → make, and the vPIC decode |
| `js/route.js` | Loop planner (geocode, anchors, scoring, OSRM evaluation, Google/OSM links) |
| `js/score.js` | Score, verdict, offer ladder and offer script |
| `fonts/` | Plus Jakarta Sans, served with the app (SIL Open Font License) |
| `js/store.js` | localStorage for appraisals and settings; IndexedDB for photos |
| `js/total.js` | All-in price, reading the seller and certificate from an ad, and the shortlist ranking |
| `js/backup.js` | Building, checking and merging backup files |
| `js/market.js` | Fair price from comparable listings (mileage fit or median), price verdict, search links |
| `js/pass.js`, `js/config.js` | Passes: checking the signed token, checkout links, demo mode; shop settings |
| `js/listing.js`, `js/ocr.js` | Listing import: page, link and text parsers, and what to fill in; the screenshot reader |
| `server/listing-worker.js` | Listing reader that fetches an ad for the app |
| `js/shield.js` | Seller questions, message builder, listing parser, scam phrases, risk assessment, official lookups |
| `js/ui.js` | Buddy mascot, icons, progress rings |
| `js/obd.js`, `js/data/dtc.js` | OBD2 over Web Bluetooth: ELM327 session, response parsers, scan, analysis, simulator; trouble-code meanings |
| `server/claim-worker.js`, `tools/make-keys.js` | Pass server (claim after checkout, restore by email, Pro renewal) and signing-key generator |
| `STRATEGY.md` | Competitors, business model, pricing, growth and roadmap |
| `js/app.js` | The screens (Home, Before you go, Inspect, Drive, Price, Report) and the paywall |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and installation (`tools/make-icons.py` redraws the icons) |
| `tools/make-pages.js`, `css/pages.css`, `problems/`, `sitemap.xml` | Public known-problems pages: generator, styles and the generated pages |
| `tools/test.js` | Unit tests: `node tools/test.js` |
| `tools/e2e.js` | Browser test of the whole flow, with the services mocked: `node tools/e2e.js [screenshot-dir]` (needs Playwright) |

## Limits of this MVP

- The public Nominatim, Overpass and OSRM servers are free but rate-limited, with fair-use policies. They suit field testing, not a launch. For production, move anchor lookups to a backend with a geohash tile cache, and use a self-hosted or paid router.
- Repair figures are rough independent-shop ranges for negotiating, not quotes. Gotcha rules summarise widely reported problems; check warranty extensions and recalls by VIN.
- Listing import was tested against sample pages, a generated screenshot and simulated shares, not yet against live marketplace pages. Sites change their markup and some block automated readers; the link and screenshot fallbacks cover that.
- While Google Maps is navigating, the browser app is in the background, so it can't speak prompts on its own. Tap **Read aloud** when stopped, or have a passenger use it.

## Next steps (v2)

- Hands-free audio cues triggered by each leg, and one-tap voice memos to flag an issue.
- Passive phone telemetry from the accelerometer and GPS in the cupholder: highway vibration, and pull under hard braking.
- An AI pass over the walkaround photos (panel-gap, rust and tire-wear detection) that feeds the same scorecard.
- Wrapping it as a native Android app (Expo/EAS) for background audio and location, if field tests show the PWA isn't enough.
