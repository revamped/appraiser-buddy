# Appraiser Buddy: product and business plan

*Draft, December 2026. Prices and competitor details come from public store listings and websites read on that date; check them before quoting.*

## 1. Who it's for and the promise

**Everyday used-car shoppers who don't know much about cars.** They worry about being ripped off, don't know what to look at, and don't know what a fair price is. Many buy privately (Facebook Marketplace, Kijiji, Craigslist), with no dealer and no warranty.

> **"Check a used car like a mechanic, and know exactly what to pay, in about 30 minutes."**

Buddy, the mascot, guides every step in plain language. Every check says what to look at, what it means, and what it costs to fix. Nobody needs car jargon.

## 2. Competitors

### Closest to what we do

| App | What it does | What it's missing (our gap) |
|---|---|---|
| **Car Inspector: Used Car Check** (iOS) | About 90 photo-guided checks, a verdict, a PDF report for a seller or mechanic. The closest match. | No repair costs, test-drive plan, price check, offer, or computer scan |
| **Kaime** (iOS) | AI-assisted inspection report, estimated value, known chronic defects | No test-drive plan, offer script, or computer scan |
| **CarIntel** (iOS) | "AI co-pilot": vehicle analysis, market value, recall alerts, negotiation tips | No guided inspection or test drive |
| **Inspectrai, Vehixly, FairMoto, CarMark** | AI photo damage scans, or reliability info from a photo | One feature each. Accuracy isn't independently tested, and a photo can't hear a CVT whine or read an erased code. |
| **CarCheck, Checklist Used Cars, Used Car Buying Guide** | Checklists; free, about $5, or in-app purchases | Generic lists, no prices or offer |

### Next door (different job, same buyer)

| Product | What it does | Price | What it means for us |
|---|---|---|---|
| **Carfax / AutoCheck** | Vehicle history reports | Carfax about $45–50; AutoCheck about $30 | Paper history. We check condition and price, and can refer people to them. |
| **Mobile inspectors** (Lemon Squad and others) | A mechanic inspects the car for you | About $220 on site, about $60 live video; local shops about $70–200 | The gold standard, but costly and slow (24–48 h). We cost far less, and refer people to them for major red flags. |
| **CarEdge** | Price data, AI negotiator, concierge | About $50 per car (AI); monthly Pro; $999 concierge | People pay for negotiation help. A common pattern is to subscribe for a month during the search, then cancel. |
| **FIXD** | OBD2 sensor and app | Sensor about $60; Premium about $70–100 a year | Shows people will buy a sensor. Many complaints about trials turning into subscriptions; **we never auto-renew.** |
| **CarGurus, Autotrader, Carfax app** | Listings and deal ratings | Free | Where shoppers start. Help them *find* the car, not *check* it. |

### Where we stand
No product we found combines a **guided inspection**, a **test-drive route that exposes hidden problems**, **known issues for the model**, a **computer scan that catches erased codes**, the **market price**, and a **ready-to-use offer** in one simple flow at an impulse price. The AI-photo apps are new and growing, so this category is heating up and speed matters.

## 3. Features: what sets us apart

Status: **Built** = in the app now (this repository). **Next** = before or right after launch. **Later** = after launch, once there's traction.

### Built
1. **15-Minute Diagnostic Loop** *(our signature feature, and nobody else has it)*. It plans a 12–18 minute route from the seller's address with four legs: cold start and crawl, a parking lot, a highway merge, and a hot return. Then it hands off to Google Maps for voice navigation (works with Android Auto and CarPlay). Sellers' 5-minute neighbourhood loops hide highway vibration, wheel-bearing hum, alignment pull and transmission slip; this loop doesn't.
2. **Checklists that match the drivetrain.** Automatic, CVT, dual-clutch, manual, hybrid, EV and AWD each get the right test cues.
3. **Known issues for the model, from the VIN.** 34 rules for model-year failure traps: Nissan CVT, Ford PowerShift, Hyundai/Kia Theta II, and more. Each says why it matters, how to check, and what it costs.
4. **Computer check with an OBD2 adapter** *(new)*:
   - **Catches erased codes.** It reads how many km and warm-ups have passed since the codes were cleared, plus the emissions self-checks a reset leaves unfinished.
   - **Permanent codes** the car keeps even after an erase.
   - **VIN in the engine computer vs. the car's paperwork.** A mismatch is a deal-breaker.
   - **Was the engine warmed up before you arrived?** Coolant temperature vs. outside temperature.
   - **Battery and charging voltage, and fuel mixture.**
   - **Trouble codes in plain English,** with repair ranges.
   - Uses a Bluetooth LE adapter (about $20–30) through Chrome on Android. FIXD reads codes; we frame it as **"what is the seller hiding?"**
5. **Guided walkaround** with plain-language "how to check" help and photo evidence.
6. **Price check** from 3–5 comparable listings: a fair price for this car's mileage, and whether the asking price is too high.
7. **Report and offer.** A score and verdict, the problems with repair costs, and an offer ladder (open at / aim for / walk away above) that starts from the market price when a car is overpriced. Plus a word-for-word script and a PDF.
8. **Buddy design:** friendly, modern, dark mode, one-handed use, km/h or mph.
9. **Scam Shield for private sales (free).** Paste the ad text or the seller's messages. Checking runs on the phone and flags:
   - about 20 scam and curbsider phrases (shipping, "deployed", gift cards, wires, crypto, fake escrow, deposits, verification codes, "selling for a friend", lost ownership, no test drive, branded title)
   - a price 20% or 40% or more below your listings
   - a VIN, year or mileage in the ad that doesn't match the car
   - in-person checks: seller's ID matches the ownership, VIN matches the papers, no deposit asked, lien and stolen checks done

   It also gives reverse-image links (Google Lens and TinEye) for the ad photo, official lookups (CPIC, Ontario UVIP, NICB VINCheck, NMVTIS) and safe-meeting and payment tips. The risk level shows on Home and in the report.
9b. **Import the ad from a link, screenshots or the Android share menu (free).** It fills in the car, the price and the odometer, and feeds the Scam Shield.
   - **Link:** read through our listing reader (schema.org data, Open Graph tags, page text), falling back to the words in the link.
   - **Screenshots:** read on the phone. This is the only way in for Facebook Marketplace, where most private sales happen.
   - **Share sheet:** a shortcut that makes the app the place people send every ad they're considering.
10. **Questions to send the seller before you go (free).** Tailored to the car: drivetrain, mileage (timing belt, major repairs), AWD, age (rust), EV battery, and one question per known issue (13 rules have their own wording). Each question comes with a private "what a worrying answer sounds like" note. You can copy, share or text the message, which ends with an optional "Sent with Appraiser Buddy" line. Their answers are saved into the report.

11. **Pro plan for flippers and inspectors ($12.99 a month, cancel anytime):**
    - unlimited cars
    - your business name, logo and contact details on every report, with the client's name and inspection date
    - flip math: profit at your target and walk-away prices
    - deal status for each car in the Garage, and CSV export

    It renews itself while the subscription is active. Stripe's customer portal handles card changes and cancelling.
12. **Restore my pass without accounts:**
    - by email: we look up the purchases in Stripe and email a restore link, with the same reply whether or not any were found
    - a "move to another phone" link
    - a Deal Pass bought on another phone can be used for a car here

13. **Public "known problems" pages:** 248 static pages built from the app's rules. Each model page has its problems by year, symptoms, how to check on a test drive, repair costs and seller questions, plus a button that opens the app with that car filled in. There are also pages for each make and each problem, structured data and a sitemap. This is the main SEO channel (section 6).

### Next (to launch)
14. **Grow the problem data:** the pages and the app grow with every rule. Now 73 rules over 220 models (324 pages), including big open recalls (GM L87 6.2, Toyota V35A, Ford 1.5 three-cylinder, Bolt battery), hybrid and EV batteries, and German-car classics. Next: about 150 rules, then recall lookups by VIN through NHTSA so a recall shows for the exact car, not just the model.

### Later
14. **Record the cold start.** Record the first seconds of the engine starting, with a guide to what a chain rattle, lifter tick or belt squeal sounds like. Later, AI sound classification.
15. **True cost of ownership:** maintenance due at this mileage (timing belt, transmission fluid, brakes), fuel and insurance estimates, the next big service. Answers "can I afford it?", not only "is it fair?".
16. **Phone a friend:** share the live checklist with a knowledgeable friend, or book a paid mechanic on video (referral fee).
17. **Paperwork step:** a bill of sale template and ownership-transfer steps for each province or state, safety certificate and emissions test notes.
18. **AI photo checks** (paint mismatch, panel gaps, rust, tire wear), feeding the same scorecard.
19. **Hands-free audio during the drive,** with one-tap voice notes to flag a problem at a red light.
20. **Phone sensors in the cupholder:** accelerometer and GPS to measure highway vibration and pull under hard braking.
21. **Owner mode (Garage):** after the purchase, maintenance reminders for the model's known issues and recall alerts. This keeps people in the app until their next purchase.
22. **More known issues:** grow the database from 34 to 100+ rules, prioritised by search demand.

### Canada first
Our test-drive cues already speak km/h, and private sales there have their own steps: the Ontario lien package, safety certificates, provincial transfer rules. There's also less competition than in the US. Launch in Canada and the US together, and lead the marketing in Canada.

## 4. Business model

### Free (the hook: useful on its own, so people trust it and share it)
- VIN lookup, car details
- **Seller questions and Scam Shield:** safety builds trust, and every message sent to a seller carries the app's name
- First known issue in full; the rest listed with severity
- Full walkaround and test-drive checklists, photos, notes
- The 15-minute loop and the Google Maps hand-off
- **The computer check:** codes, erased-code detection, VIN match. This is the "wow" that gets the app talked about.
- Price check: median of the listings entered
- Score, verdict, list of problems found

### Passes (one-time, nothing renews: our trust promise)
| Pass | Price | What it is |
|---|---|---|
| **Deal Pass** | $7.99 | Everything for one car, forever |
| **Car Hunt Pass** | $14.99 | Every car for 30 days (most shoppers look at 2–5) |

A pass unlocks repair costs for every problem and trouble code, all known issues with costs, the fair price for the car's mileage and how the asking price compares, the offer numbers, the offer script, and the PDF to share.

**Why these prices:** the buyer is about to spend $5,000–30,000. A Carfax costs about $45–50 and an inspection about $220, so $8–15 is an easy yes if it saves $100.

### Recurring and extra revenue
1. **Pro, $12.99 a month (built),** for flippers, small lots and mobile inspectors, who buy cars weekly. It includes unlimited cars, branded reports, flip math, deal tracking and CSV export. Inspectors charge clients $150–250 a report, so a branded report pays for a month of Pro on the first job.
2. **OBD2 adapter sales:**
   - affiliate links to recommended Bluetooth LE adapters (wired in: `partners.adapter` in `js/config.js`)
   - later, our own branded adapter bundled with a Car Hunt Pass, as FIXD does with its sensor but without a subscription
3. **Partner referrals,** always labelled and never affecting the score or verdict:
   - history reports
   - mobile or video inspections, suggested when the score is low
   - later: loans, insurance and warranties
4. **Garage plan** (optional, about $19.99 a year) for owner mode, or keep it free to retain users.
5. **Business deals:** a white-label version for credit unions and lenders to offer their borrowers.

### Rough numbers
- Stripe takes about 2.9% + $0.30, so a $7.99 pass nets about $7.45 and a $14.99 pass about $14.25.
- Running costs are close to zero: static hosting plus one small claim worker. The free public map and routing servers are for testing only; budget about $50–200 a month at scale.
- **Example:** 10,000 monthly users × 4% buying a pass × $12 average ≈ **$4,800 a month**, plus Pro, adapter and referral income. These are placeholders until real conversion data exists.

## 5. Being found in the app stores (ASO)

The stores don't publish exact search numbers and don't use hashtags. Ranking comes from words in specific listing fields, plus downloads, ratings and engagement.

**How to see what people search:**
- **Autocomplete in both stores** (free). Type "used car…", "car insp…", "vin…", "test drive…" and note the suggestions. They're ordered by popularity.
- **Apple Search Ads** (free account). Shows Apple's own 0–100 popularity score for any keyword. A small campaign (about $50) gives a report of the exact phrases people typed.
- **Google Play Console** (after launch). Shows the search terms that led to installs.
- **Google Trends and Keyword Planner** for web searches ("used car checklist", "pre purchase inspection").
- **Paid tools:** AppTweak, Sensor Tower, Appfigures, FoxData, Astro. On iOS they use Apple's popularity score; on Google Play every tool is estimating.
- **Allow 2–4 weeks** (Apple) **or 4–6 weeks** (Google) to judge any change.

**Where the words go:**
- **Apple:** name (30 characters), subtitle (30), a hidden keyword field (100, comma-separated, no repeats of words already in the name). In-app purchase names are indexed too.
- **Google:** title (30), short description (80), full description (4,000). Use the key phrases naturally a few times; there's no keyword field.

**Starting candidates:**
- Name: "Appraiser Buddy: Used Car Check"
- Subtitle or short description: "Inspect, test drive & offer"
- Keywords: used car inspection, used car checklist, car buying, test drive, OBD2 scanner, car price, car problems, mechanic, VIN

"VIN check" gets many searches but is dominated by Carfax-type apps, so keep it secondary. Confirm everything against the popularity scores before launch.

**Store screenshots** should lead with what's unique:
1. "Catches codes the seller erased"
2. "The 15-minute test drive that exposes hidden problems"
3. "Know exactly what to offer"

## 6. Growth beyond the stores
- **SEO pages from our data:** "2013–2018 Nissan Altima: known problems and what to check before buying", one per model and year range, each opening the app. These searches happen right before a purchase.
- **Things people share:** the pre-visit seller questions, offer scripts and PDF reports all carry a link.
- **Short videos:** "The seller cleared the check-engine light. Here's how to tell", and "The 15-minute test drive dealers don't want you to take".
- **Communities:** Reddit r/UsedCars and r/whatcarshouldIbuy, local buy-and-sell groups. Be helpful first.

## 7. Payments and app stores
- **Web app (now):** Stripe Payment Links, then a small claim worker that confirms payment and returns a signed pass token, which the app verifies. No accounts and no passwords (`server/claim-worker.js`).
- **Google Play:** if we list a wrapped version (TWA), Google's rules require Play Billing for digital unlocks bought inside that version (or Google's alternative-billing programme where offered). Web purchases stay on Stripe.
- **iPhone:** Safari can't reach Bluetooth from a web app, so **on iPhone the computer check needs a native app.** Plan a native iOS app with In-App Purchase once Android proves demand. Everything else works on iPhone today.

## 8. Principles (the brand)
1. Useful for free, no tricks: no auto-renewing trials, nothing to cancel.
2. Plain language everywhere; a buddy, not a lecture.
3. Partner links never change a score or verdict, and are always labelled.
4. Honest limits: estimates, not quotes; for big red flags, "get a professional inspection".
5. Data stays on the phone unless the user shares it.

## 9. What to measure
- **Activation:** decoded a VIN or entered a car
- **Depth:** finished 60% of the walkaround; planned a loop; ran a computer check
- **Paywall:** views → purchases; Car Hunt vs Deal split; which locked item was tapped
- **Adapter link clicks;** referral clicks and conversions
- **Pro:** trials → paid, churn
- **App stores:** impressions → installs, keyword rankings

## 10. Order of work
1. **Done:** the inspection, the loop, known issues, price check, report and offer, Buddy design, passes (demo mode), computer check, scam shield and seller questions, listing import (link, screenshots, share), Pro, restore my pass, known-problems pages.
2. **Next:**
   - connect Stripe (three Payment Links, customer portal), deploy the pass worker with restore emails, and deploy the listing reader
   - test the computer check on real adapters and cars (Vgate, Veepeak, Vlinker; CAN and older protocols)
   - submit the sitemap to Google and Bing once the app is live, then track which model pages bring visitors
   - analytics
   - store listings with the ASO keywords
3. **Then:** cold-start recording, true cost of ownership, phone a friend, paperwork, AI photos, hands-free audio and phone sensors, owner mode, the native iOS app.
