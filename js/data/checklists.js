/*
 * Walkaround sections and the four Diagnostic Loop legs.
 *
 * Every checkable thing is an "item": { id, text, how?, only?, issues: [{ id, label, sev, cost: [lo, hi] }] }.
 *   sev:  minor | moderate | major | dealbreaker
 *   cost: rough independent-shop repair range in local currency (parts + labour), for negotiation, not a quote.
 *   only: limits an item to some powertrains: auto, cvt, dct, manual, ev, hybrid, ice (any combustion engine),
 *         awd (AWD or 4WD).
 * Speeds are written as {50} (km/h) and shown in the user's unit.
 */
(function (root) {
  var WALKAROUND = [
    {
      id: 'papers', title: 'Paperwork & history', photo: 'VIN plate on the dash and the door-jamb sticker',
      items: [
        { id: 'vin-match', text: 'VIN on the dash, door jamb and ownership papers all match',
          how: 'Read the VIN through the windshield and on the driver door-jamb sticker. Compare to the papers character by character.',
          issues: [{ id: 'mismatch', label: 'VIN mismatch or tampered plate', sev: 'dealbreaker', cost: [0, 0] }] },
        { id: 'records', text: 'Service records cover the mileage',
          how: 'Look for regular oil changes and any big-ticket items (timing belt, transmission fluid, brakes).',
          issues: [
            { id: 'gaps', label: 'Big gaps in service history', sev: 'moderate', cost: [200, 600] },
            { id: 'none', label: 'No records at all', sev: 'moderate', cost: [300, 900] }] },
        { id: 'history', text: 'History report: no salvage, flood, or unreported accidents; odometer consistent',
          issues: [
            { id: 'accident', label: 'Reported accident / structural damage', sev: 'major', cost: [0, 0] },
            { id: 'brand', label: 'Salvage, rebuilt or flood brand', sev: 'dealbreaker', cost: [0, 0] },
            { id: 'odo', label: 'Odometer inconsistency', sev: 'dealbreaker', cost: [0, 0] }] },
        { id: 'recalls', text: 'No open safety recalls (or seller will have them done)',
          how: 'Check the VIN on the manufacturer or government recall site. Recall work is free at a dealer, but it takes your time.',
          issues: [{ id: 'open', label: 'Open recall(s)', sev: 'minor', cost: [0, 100] }] },
        { id: 'keys', text: 'Two keys/fobs, owner\'s manual, locking wheel-nut key',
          issues: [{ id: 'onekey', label: 'Only one key / missing wheel-lock key', sev: 'minor', cost: [150, 500] }] }
      ]
    },
    {
      id: 'body', title: 'Body & glass', photo: 'All four corners from 45°, then each rocker panel and wheel arch close up',
      items: [
        { id: 'gaps', text: 'Panel gaps even; paint colour and texture match panel to panel',
          how: 'Crouch at each corner and look down the side in daylight. Check door and hood edges for overspray or tape lines.',
          issues: [
            { id: 'repaint', label: 'Repainted panel(s): undisclosed repair', sev: 'moderate', cost: [300, 1200] },
            { id: 'structural', label: 'Uneven gaps / misaligned panels (possible structural repair)', sev: 'major', cost: [1000, 4000] }] },
        { id: 'rockers', text: 'Rocker panels (below the doors) solid, no bubbling or holes',
          how: 'Run a hand along the underside of the rockers and press gently. Bubbles under paint are rust coming through.',
          issues: [
            { id: 'surface', label: 'Rocker panels: surface rust / bubbling', sev: 'moderate', cost: [300, 900] },
            { id: 'through', label: 'Rocker panels: rust-through / soft metal', sev: 'major', cost: [800, 3000] }] },
        { id: 'arches', text: 'Wheel arches and lower door edges rust-free',
          how: 'Check the rear arch lips (a classic rust trap) and the bottom edges of every door and the tailgate.',
          issues: [
            { id: 'surface', label: 'Wheel arches: surface rust / bubbling', sev: 'moderate', cost: [300, 900] },
            { id: 'through', label: 'Wheel arches: rust-through', sev: 'major', cost: [800, 2500] }] },
        { id: 'dents', text: 'No significant dents, scrapes or bumper damage',
          issues: [
            { id: 'minor', label: 'Dings / scrapes (cosmetic)', sev: 'minor', cost: [100, 500] },
            { id: 'bumper', label: 'Cracked or loose bumper cover', sev: 'moderate', cost: [400, 1200] }] },
        { id: 'glass', text: 'Windshield free of cracks and chips in the driver\'s view',
          issues: [
            { id: 'chip', label: 'Chip (repairable)', sev: 'minor', cost: [50, 150] },
            { id: 'crack', label: 'Crack: needs replacement', sev: 'moderate', cost: [300, 1200] }] },
        { id: 'lights', text: 'All lights work; lenses clear and not fogged with water',
          how: 'Have the seller work lights, signals, brake lights and reverse lights while you walk around.',
          issues: [
            { id: 'bulb', label: 'Bulb(s) out', sev: 'minor', cost: [20, 150] },
            { id: 'lens', label: 'Cracked / fogged headlight', sev: 'minor', cost: [100, 600] }] }
      ]
    },
    {
      id: 'tires', title: 'Tires, wheels & brakes', photo: 'Each tire tread straight on, plus the sidewall date code',
      items: [
        { id: 'tread', text: 'Tread depth is healthy on all four (4/32" / 3 mm or more)',
          how: 'Coin test: a coin edge into the groove. Check the inner and outer edges too, not only the middle.',
          issues: [
            { id: 'two', label: 'Two tires near the wear bars', sev: 'moderate', cost: [300, 700] },
            { id: 'four', label: 'All four tires need replacing', sev: 'major', cost: [600, 1400] }] },
        { id: 'wear', text: 'Even wear across each tread (no inner/outer edge wear or cupping)',
          how: 'Edge wear points to alignment or worn suspension parts; scalloped "cupping" points to worn shocks.',
          issues: [
            { id: 'align', label: 'Edge wear: alignment needed', sev: 'minor', cost: [100, 200] },
            { id: 'cupping', label: 'Cupping: worn shocks/struts', sev: 'moderate', cost: [400, 1200] }] },
        { id: 'age', text: 'Tires under ~6 years old and a matched set',
          how: 'The last four digits of the DOT code are week and year (e.g. 2319 = week 23 of 2019).',
          issues: [{ id: 'old', label: 'Tires aged out / mismatched brands', sev: 'moderate', cost: [500, 1200] }] },
        { id: 'wheels', text: 'Wheels straight; no cracks or heavy curb rash',
          issues: [{ id: 'bent', label: 'Bent or cracked wheel', sev: 'moderate', cost: [150, 500] }] },
        { id: 'brakes', text: 'Rotors smooth with no deep lip; pads visibly thick',
          how: 'Look through the spokes. A raised lip on the rotor edge you can feel means it\'s worn.',
          issues: [
            { id: 'one', label: 'Brakes: one axle due (pads + rotors)', sev: 'moderate', cost: [300, 600] },
            { id: 'both', label: 'Brakes: both axles due', sev: 'moderate', cost: [600, 1200] }] }
      ]
    },
    {
      id: 'under', title: 'Underbody', photo: 'Underneath at the front, the middle (exhaust) and the rear subframe',
      items: [
        { id: 'frame', text: 'Frame rails and subframes solid (scale is OK; holes or flaking chunks are not)',
          how: 'Use your phone flashlight. Tap suspect spots with a key: solid metal rings, rotten metal crunches.',
          issues: [
            { id: 'heavy', label: 'Heavy scale on subframe', sev: 'major', cost: [1000, 3000] },
            { id: 'rotten', label: 'Frame/structural rot', sev: 'dealbreaker', cost: [0, 0] }] },
        { id: 'leaks', text: 'No fresh oil, coolant or transmission fluid drips',
          how: 'Check the ground where the car was parked too. Brown/black = oil, green/pink/orange = coolant, red = ATF.',
          only: ['ice', 'hybrid'],
          issues: [
            { id: 'seep', label: 'Light oil seepage', sev: 'minor', cost: [100, 400] },
            { id: 'oil', label: 'Active oil leak', sev: 'moderate', cost: [200, 1200] },
            { id: 'trans', label: 'Transmission fluid leak', sev: 'moderate', cost: [200, 900] }] },
        { id: 'exhaust', text: 'Exhaust intact: no holes, broken hangers or loud blow at idle',
          only: ['ice', 'hybrid'],
          issues: [
            { id: 'hanger', label: 'Exhaust: broken hanger / minor leak', sev: 'minor', cost: [100, 300] },
            { id: 'section', label: 'Exhaust: rotted section or catalytic converter', sev: 'moderate', cost: [400, 2000] }] },
        { id: 'boots', text: 'CV axle boots intact (no grease flung around the wheel well)',
          issues: [{ id: 'torn', label: 'Torn CV boot', sev: 'moderate', cost: [200, 600] }] },
        { id: 'lines', text: 'Brake and fuel lines not badly corroded',
          issues: [{ id: 'rusty', label: 'Corroded brake lines', sev: 'major', cost: [500, 1500] }] }
      ]
    },
    {
      id: 'engine', title: 'Engine bay (before the drive)', photo: 'Whole engine bay, oil dipstick, and coolant reservoir',
      items: [
        { id: 'cold', text: 'Engine is stone-cold when you arrive (seller didn\'t pre-warm it)',
          how: 'Put a hand on the hood and the upper radiator hose. A warm engine can hide hard starts, smoke and noises.',
          only: ['ice', 'hybrid'],
          issues: [{ id: 'warm', label: 'Engine pre-warmed before you arrived', sev: 'moderate', cost: [0, 0] }] },
        { id: 'oil', text: 'Oil at the full mark, honey-to-brown, no milky residue under the cap',
          only: ['ice', 'hybrid'],
          issues: [
            { id: 'low', label: 'Low or overdue oil (neglect / consumption)', sev: 'moderate', cost: [100, 1500] },
            { id: 'milky', label: 'Milky oil / cap: possible head gasket', sev: 'dealbreaker', cost: [1500, 3500] }] },
        { id: 'coolant', text: 'Coolant at the line and clean, not rusty or oily',
          issues: [
            { id: 'low', label: 'Low coolant (leak somewhere)', sev: 'moderate', cost: [150, 900] },
            { id: 'dirty', label: 'Oily / rusty coolant', sev: 'major', cost: [800, 3000] }] },
        { id: 'belts', text: 'Belts and hoses not cracked, swollen or glazed',
          issues: [{ id: 'worn', label: 'Worn belt / soft hose', sev: 'minor', cost: [100, 400] }] },
        { id: 'battery', text: '12V battery terminals clean; battery under ~5 years old',
          issues: [{ id: 'old', label: 'Old or corroded battery', sev: 'minor', cost: [150, 300] }] },
        { id: 'washed', text: 'Engine not freshly steam-cleaned (can hide leaks)',
          issues: [{ id: 'washed', label: 'Freshly washed engine bay', sev: 'minor', cost: [0, 0] }] }
      ]
    },
    {
      id: 'cabin', title: 'Cabin & electronics', photo: 'The dashboard at key-on (all lights) and again with the engine running',
      items: [
        { id: 'bulbcheck', text: 'At key-on, every warning light illuminates, then goes out once running',
          how: 'A warning light that never lights at key-on may have had its bulb pulled to hide a fault.',
          issues: [
            { id: 'cel', label: 'Check-engine light stays on', sev: 'major', cost: [100, 1500] },
            { id: 'abs', label: 'ABS / traction light on', sev: 'moderate', cost: [150, 1000] },
            { id: 'srs', label: 'Airbag (SRS) light on', sev: 'major', cost: [150, 800] },
            { id: 'missing', label: 'A warning light never lit (possibly hidden)', sev: 'major', cost: [100, 1500] }] },
        { id: 'cabin-wear', text: 'Seat, wheel and pedal wear matches the odometer',
          issues: [{ id: 'mismatch', label: 'Interior wear far beyond the mileage', sev: 'major', cost: [0, 0] }] },
        { id: 'smell', text: 'No damp, mildew, sweet (coolant) or burning smell; carpets dry',
          how: 'Press the carpet in the footwells and the trunk spare-tire well. Damp = leak or flood.',
          issues: [
            { id: 'damp', label: 'Damp carpet / water leak', sev: 'moderate', cost: [200, 1000] },
            { id: 'flood', label: 'Silt, rust on seat rails: flood car', sev: 'dealbreaker', cost: [0, 0] },
            { id: 'heater', label: 'Sweet smell / foggy glass: heater core', sev: 'moderate', cost: [600, 1500] }] },
        { id: 'tobacco', text: 'No cigarette, cannabis or vape smell',
          how: 'Sniff the headliner, seat fabric and seat belts, then run the fan on high and sniff the vents. Look for burn holes, ash in the vents or door pockets, and a yellow film on the inside of the glass. An air freshener bomb or a strong perfume can be covering it up.',
          issues: [
            { id: 'smoke', label: 'Smoked in: needs an odour treatment and may never fully clear', sev: 'moderate', cost: [150, 500] },
            { id: 'burns', label: 'Burn holes in the seats or headliner', sev: 'minor', cost: [100, 400] }] },
        { id: 'clean', text: 'Interior reasonably clean: no heavy grime, stains, pet hair or sticky surfaces',
          how: 'Used cars are rarely cleaned properly before sale. If you\'ll buy it as is, plan on a full interior detail (shampoo, steam, plastics), usually $100–300 for a good one, and use that in your offer.',
          issues: [
            { id: 'dirty', label: 'Dirty all round: plan for a full detail', sev: 'minor', cost: [100, 300] },
            { id: 'stains', label: 'Stained or torn upholstery / carpet', sev: 'minor', cost: [150, 600] },
            { id: 'pets', label: 'Pet hair and odour throughout', sev: 'minor', cost: [120, 350] }] },
        { id: 'power-features', text: 'Windows, locks, mirrors, seats, sunroof all work',
          issues: [{ id: 'fault', label: 'One or more power features faulty', sev: 'minor', cost: [150, 600] }] },
        { id: 'tech', text: 'Infotainment, Bluetooth, backup camera, sensors work',
          issues: [{ id: 'fault', label: 'Screen / camera / sensor fault', sev: 'minor', cost: [200, 1200] }] },
        { id: 'wipers', text: 'Wipers work on every speed, clear the glass and park; washers spray',
          how: 'Try every wiper speed and the intermittent setting, then the washers, front and rear. Watch for streaks, chatter, a slow or stuck arm, or wipers that don\'t return to rest. Open the hood and look at the cowl below the windshield: rust there is where wiper linkages seize first.',
          issues: [
            { id: 'blades', label: 'Worn blades: streaks or chatter', sev: 'minor', cost: [30, 80] },
            { id: 'motor', label: 'Slow, stuck or not parking: motor or rusted linkage', sev: 'moderate', cost: [150, 500] },
            { id: 'washer', label: 'Washers don\'t spray (pump or lines)', sev: 'minor', cost: [50, 200] }] },
        { id: 'safety', text: 'Seatbelts retract and latch; horn works',
          issues: [{ id: 'fault', label: 'Seatbelt / horn fault', sev: 'moderate', cost: [100, 500] }] }
      ]
    }
  ];

  /*
   * The 15-Minute Diagnostic Loop. `road` names the road type the route planner aims for in that leg.
   */
  // What to bring to a test drive (Home > FAQ).
  var BRING = [
    { title: 'Must have', items: [
      { id: 'licence', text: 'Driver\'s licence', why: 'You can\'t test drive without it, and dealers may copy it.' },
      { id: 'phone', text: 'Charged phone, with a cable', why: 'For this app, photos, the flashlight and maps.' },
      { id: 'insurance', text: 'Proof of insurance', why: 'Ask the seller first who covers the test drive.' }
    ] },
    { title: 'Good to have', items: [
      { id: 'tape', text: 'Tape measure and the size of your big stuff', why: 'Ladder, stroller, bike, dog crate: check it fits with the seats up and folded.' },
      { id: 'friend', text: 'A friend', why: 'They can watch the exhaust and lights while you drive, and keep you from rushing.' },
      { id: 'towel', text: 'Paper towel and gloves', why: 'To wipe the dipstick and check the oil.' },
      { id: 'light', text: 'Flashlight', why: 'For rust and leaks underneath. Your phone is fine too.' },
      { id: 'magnet', text: 'Small soft magnet', why: 'It won\'t stick to steel panels that hide thick body filler. Some cars have aluminum or plastic panels, where it never sticks.' },
      { id: 'tread', text: 'Tire depth gauge', why: 'To see how much tread is left on all four tires.' },
      { id: 'obd', text: 'Bluetooth OBD2 adapter', why: 'Reads hidden warning codes on the Inspect tab.' },
      { id: 'seat', text: 'Your child\'s car seat', why: 'If you use one, make sure it fits and the anchors work.' },
      { id: 'music', text: 'Music on your phone', why: 'To test Bluetooth and the speakers. Do it parked, then drive with it off so you can hear the car.' }
    ] },
    { title: 'Leave at home', items: [
      { id: 'cash', text: 'Large amounts of cash', why: 'Pay only once the inspection and papers check out, somewhere safe like a bank.', no: true }
    ] }
  ];
  // Home > FAQ, after the bring list. on: true marks an answer that is about Ontario rules; src: where it comes from.
  var OMVIC = 'https://www.omvic.ca/buying/';
  var FAQ = [
    { id: 'cancel', q: 'Can I change my mind after I sign?', on: true, src: ['Ontario: your rights', 'https://www.ontario.ca/page/buying-new-or-used-vehicle-your-rights'], a: [
      'Usually not. There\'s no cooling-off period for cars. Once you sign with a dealer, you\'re committed, and you could lose some or all of your deposit if you back out.',
      'One exception: you may be able to cancel within 90 days if the dealer got certain facts wrong, such as the make, model or year, a salvage or rebuilt brand, or past taxi, police or rental use.',
      'If you want a mechanic to check it first, have "subject to my mechanic\'s inspection" written into the agreement before you sign or pay.'] },
    { id: 'certified', q: 'What does "certified" mean?', on: true, src: ['OMVIC: shopping tips', OMVIC + 'shopping-tips/'], a: [
      'The car met minimum safety standards on the day it was inspected. The certificate is valid for 36 days.',
      'It isn\'t a warranty, and it doesn\'t mean the engine or transmission is in good shape. Get the certificate included in writing.'] },
    { id: 'asis', q: 'What does "as is" mean?', on: true, src: ['OMVIC: as-is sales', 'https://www.omvic.ca/?p=6128'], a: [
      'The car hasn\'t had a safety inspection and may not meet minimum safety standards. Expect to pay for the inspection and any repairs it needs to pass.',
      'If the ad says certified but the paperwork says as is, stop and ask why.'] },
    { id: 'dealer', q: 'Is it safer to buy from a dealer or a private seller?', on: true, src: ['OMVIC: your rights', OMVIC + 'your-rights/'], a: [
      'You have more protection with a registered dealer. They must tell you certain facts about the car, and OMVIC, the dealer regulator, can help if something goes wrong.',
      'OMVIC can\'t help with a private sale. The price may be lower, so put the savings toward an inspection and check for money owed on the car.'] },
    { id: 'mechanic', q: 'Do I still need a mechanic if I use this app?', a: [
      'Yes, before you buy. A mechanic can lift the car and test things you can\'t. Expect to pay roughly $100 to $200.',
      'Use the app first, so you only pay to inspect a car that\'s worth it.'] },
    { id: 'mileage', q: 'Is high mileage bad?', a: [
      'Not always. Steady highway driving can wear a car less than short, stop-and-go trips.',
      'Service records matter too. A higher-mileage car with regular oil changes can be a better buy than a lower-mileage one with none on record.'] },
    { id: 'walk', q: 'When should I walk away?', a: [
      'When the seller won\'t allow a test drive or an independent inspection, rushes you to pay, or tells a story that doesn\'t match the car or its papers.',
      'Also walk away if a check here shows a deal-breaker, unless a mechanic tells you otherwise.'] },
    { id: 'saved', q: 'Where are my cars saved?', a: [
      'Only on this phone, in this browser. We can\'t see them. Clearing your browser\'s data deletes them.',
      'Use Backup on the Home tab to keep a copy or move them to another phone.'] },
    { id: 'score', q: 'How is the score worked out?', a: [
      'It starts at 100 and drops for each problem you find: 2 points for a minor one, 6 for moderate, 15 for major and 30 for a deal-breaker.',
      'It only counts what you\'ve checked, so a high score after a few checks doesn\'t mean much yet. Repair costs don\'t change it.'] }
  ];
  var LEGS = [
    {
      id: 'crawl', n: 1, title: 'Cold-start & crawl', road: 'Residential / side streets, {30}–{50}',
      brief: 'Start the engine yourself, cold. Then drive slowly over side streets and any speed bumps with the radio off and windows down.',
      say: 'Leg one. Cold start and crawl. Radio off, windows down. Listen for rattles at start-up and clunks over bumps.',
      items: [
        { id: 'start', text: 'Starts quickly; no rattle in the first 1–3 seconds', only: ['ice', 'hybrid'],
          how: 'A brief metallic rattle at cold start is a classic stretched timing chain / tensioner sign.',
          issues: [
            { id: 'crank', label: 'Long crank / hard start', sev: 'moderate', cost: [150, 800] },
            { id: 'rattle', label: 'Cold-start rattle (timing chain)', sev: 'major', cost: [1200, 2800] }] },
        { id: 'smoke', text: 'No blue, thick white or black smoke from the exhaust', only: ['ice', 'hybrid'],
          how: 'Have someone watch the tailpipe at start-up. Blue = burning oil, sweet white = coolant, black = running rich.',
          issues: [
            { id: 'blue', label: 'Blue smoke: burning oil', sev: 'major', cost: [1500, 5000] },
            { id: 'white', label: 'Sweet white smoke: coolant (head gasket)', sev: 'dealbreaker', cost: [1500, 3500] },
            { id: 'black', label: 'Black smoke: running rich', sev: 'moderate', cost: [200, 1000] }] },
        { id: 'idle', text: 'Cold idle is smooth and settles down within a minute', only: ['ice', 'hybrid'],
          issues: [{ id: 'rough', label: 'Rough idle / misfire shake', sev: 'moderate', cost: [150, 800] }] },
        { id: 'ev-start', text: 'Ready mode with no warnings; range estimate sensible for the charge level', only: ['ev'],
          how: 'Compare the displayed range at the current charge with the original rated range. Over ~20% lower suggests battery wear.',
          issues: [
            { id: 'warning', label: 'Battery / powertrain warning', sev: 'dealbreaker', cost: [0, 0] },
            { id: 'range', label: 'Range well below original (battery wear)', sev: 'major', cost: [1000, 4000] }] },
        { id: 'bumps', text: 'No clunks or knocks over speed bumps and potholes',
          how: 'Clunks from a front corner usually mean sway-bar links, struts or ball joints.',
          issues: [
            { id: 'links', label: 'Light clunk: sway-bar links / bushings', sev: 'minor', cost: [150, 450] },
            { id: 'struts', label: 'Heavy knock: struts / ball joints', sev: 'moderate', cost: [400, 1500] }] },
        { id: 'auto-shift', text: 'Low-speed upshifts (1-2-3) are smooth and prompt', only: ['auto'],
          issues: [
            { id: 'harsh', label: 'Harsh or delayed shifts', sev: 'major', cost: [300, 4500] }] },
        { id: 'cvt-judder', text: 'No judder or shudder pulling away from a stop', only: ['cvt'],
          how: 'Accelerate gently from a stop. A vibration like driving over rumble strips is CVT judder.',
          issues: [{ id: 'judder', label: 'CVT judder from a stop', sev: 'dealbreaker', cost: [3500, 6000] }] },
        { id: 'dct-launch', text: 'Pulls away cleanly: no shudder, hesitation or slipping smell', only: ['dct'],
          issues: [{ id: 'shudder', label: 'Launch shudder / hesitation', sev: 'major', cost: [1500, 3500] }] },
        { id: 'clutch', text: 'Clutch bites in the middle of the pedal travel; no chatter or grinding into 1st/2nd', only: ['manual'],
          how: 'A clutch that only bites at the very top of the pedal is near the end of its life.',
          issues: [
            { id: 'high', label: 'High bite point (clutch worn)', sev: 'moderate', cost: [1200, 2500] },
            { id: 'grind', label: 'Grinding into gear (synchros)', sev: 'major', cost: [1500, 3500] }] },
        { id: 'brake-light', text: 'Gentle braking is quiet and straight with no pulsing pedal',
          issues: [{ id: 'pulse', label: 'Pulsing pedal / squeal', sev: 'moderate', cost: [300, 600] }] },
        { id: 'steer-play', text: 'Steering feels tight on-centre with no free play',
          issues: [{ id: 'play', label: 'Loose steering / tie-rod play', sev: 'moderate', cost: [250, 900] }] }
      ]
    },
    {
      id: 'lot', n: 2, title: 'Open parking lot', road: 'Nearby public surface lot',
      brief: 'Find an empty corner of the lot. Do slow full-lock circles both ways, test reverse, then one firm stop from {40}.',
      say: 'Leg two. Parking lot. Full-lock circles both ways, reverse engagement, then one firm stop. Check that the lot is clear first.',
      items: [
        { id: 'cv', text: 'Full-lock circles both ways: no clicking or popping', how: 'Rhythmic clicking that speeds up with the wheels = worn outer CV joint.',
          issues: [{ id: 'click', label: 'CV joint clicking', sev: 'moderate', cost: [250, 700] }] },
        { id: 'ps', text: 'No groan, whine or heavy spots in the steering at full lock',
          issues: [{ id: 'groan', label: 'Power-steering groan / heavy spot', sev: 'moderate', cost: [300, 1200] }] },
        { id: 'awd-bind', text: 'No binding, hopping or scrubbing in tight turns', only: ['awd'],
          how: 'On AWD/4WD, a hopping or crow-hopping feeling in tight turns points to transfer case or coupling trouble.',
          issues: [{ id: 'bind', label: 'Drivetrain binding in turns', sev: 'major', cost: [800, 3000] }] },
        { id: 'reverse', text: 'Reverse engages within about a second, without a clunk',
          issues: [{ id: 'delay', label: 'Delayed / harsh reverse engagement', sev: 'major', cost: [500, 4500] }] },
        { id: 'manual-rev', text: 'Reverse selects without grinding', only: ['manual'],
          issues: [{ id: 'grind', label: 'Reverse grinds', sev: 'minor', cost: [0, 500] }] },
        { id: 'firm-brake', text: 'Firm stop from {40} is straight, with no pull, shudder or warning lights',
          issues: [
            { id: 'pull', label: 'Pulls to one side when braking (caliper)', sev: 'moderate', cost: [250, 700] },
            { id: 'abs', label: 'ABS fault or grinding', sev: 'major', cost: [300, 1500] }] },
        { id: 'park', text: 'Holds in Park / with the parking brake on a slope', issues: [
          { id: 'roll', label: 'Parking brake weak', sev: 'minor', cost: [100, 400] }] },
        { id: 'camera', text: 'Backup camera and parking sensors work in reverse', issues: [
          { id: 'fault', label: 'Camera / sensor fault', sev: 'minor', cost: [150, 800] }] }
      ]
    },
    {
      id: 'highway', n: 3, title: 'Highway / express merge', road: 'Nearest {80}–{100}+ highway or trunk road',
      brief: 'Merge with a firm, full-throttle pull, then hold a steady {90}–{110}. On a straight stretch, lighten your grip to check for pull.',
      say: 'Leg three. Highway. Firm throttle on the merge, then a steady cruise. Listen for humming that rises with speed.',
      items: [
        { id: 'kickdown', text: 'Firm throttle: kicks down promptly, revs and speed rise together', only: ['auto'],
          how: 'Revs flaring up without the car pulling harder = slipping transmission.',
          issues: [{ id: 'slip', label: 'Transmission slip / flare', sev: 'dealbreaker', cost: [2500, 5000] }] },
        { id: 'cvt-pull', text: 'CVT: no whine or drone, no shudder at light throttle {40}–{80}', only: ['cvt'],
          how: 'Hold light, steady throttle between {40} and {80}: shudder there is the classic CVT failure sign. A loud rising whine is bearing wear.',
          issues: [
            { id: 'whine', label: 'CVT whine / drone', sev: 'major', cost: [3500, 6000] },
            { id: 'shudder', label: 'CVT shudder at cruise', sev: 'dealbreaker', cost: [3500, 6000] }] },
        { id: 'dct-pull', text: 'Quick, smooth upshifts under full throttle', only: ['dct'],
          issues: [{ id: 'slip', label: 'Slipping / clunky shifts', sev: 'major', cost: [1500, 3500] }] },
        { id: 'clutch-slip', text: 'Clutch-slip test: in 4th or 5th at low revs, full throttle; revs and speed climb together', only: ['manual'],
          issues: [{ id: 'slip', label: 'Clutch slipping', sev: 'major', cost: [1200, 2500] }] },
        { id: 'power', text: 'Pulls strongly with no hesitation, misfire or reduced-power warning',
          issues: [
            { id: 'hesitate', label: 'Hesitation / misfire under load', sev: 'moderate', cost: [150, 1200] },
            { id: 'limp', label: 'Reduced power / limp mode', sev: 'major', cost: [300, 3000] }] },
        { id: 'bearing', text: 'No hum or roar that rises with speed and changes as you weave gently',
          how: 'A wheel bearing hum gets louder in a gentle curve that loads that side of the car.',
          issues: [{ id: 'hum', label: 'Wheel bearing hum', sev: 'moderate', cost: [300, 700] }] },
        { id: 'vibe', text: 'No vibration through the wheel or seat at {90}–{110}',
          how: 'Wheel vibration = front balance or bent wheel. Seat/floor vibration = rear tires or driveshaft.',
          issues: [
            { id: 'balance', label: 'Wheel balance / bent wheel', sev: 'minor', cost: [60, 400] },
            { id: 'driveline', label: 'Driveline vibration', sev: 'major', cost: [500, 2000] }] },
        { id: 'pull', text: 'Tracks straight with a centred steering wheel on a flat stretch',
          issues: [{ id: 'pull', label: 'Pulls / off-centre wheel (alignment)', sev: 'minor', cost: [100, 200] }] },
        { id: 'cruise', text: 'Cruise control sets, holds and resumes', issues: [
          { id: 'fault', label: 'Cruise control fault', sev: 'minor', cost: [100, 500] }] },
        { id: 'wind', text: 'No whistling wind noise from doors or windows', issues: [
          { id: 'noise', label: 'Wind noise (seals or poor body repair)', sev: 'minor', cost: [100, 400] }] }
      ]
    },
    {
      id: 'return', n: 4, title: 'Hot return leg', road: 'Arterial road with lights / stop-and-go',
      brief: 'Now fully warm: watch the temperature gauge in stop-and-go traffic, cycle the heat and A/C, and feel the idle at every red light.',
      say: 'Leg four. Hot return. Watch the temperature gauge, try the heat and A/C, and feel the idle at red lights.',
      items: [
        { id: 'temp', text: 'Temperature gauge stays mid-scale in stop-and-go; fans cycle on', only: ['ice', 'hybrid'],
          issues: [{ id: 'hot', label: 'Running hot / fan not cycling', sev: 'major', cost: [300, 2500] }] },
        { id: 'hot-idle', text: 'Hot idle at lights is smooth, with no stalling', only: ['ice', 'hybrid'],
          issues: [{ id: 'rough', label: 'Rough hot idle / stall', sev: 'moderate', cost: [150, 1000] }] },
        { id: 'hot-shift', text: 'Shifts stay smooth now that the fluid is hot', only: ['auto', 'cvt', 'dct'],
          issues: [{ id: 'harsh', label: 'Harsh / slipping when hot', sev: 'major', cost: [1500, 5000] }] },
        { id: 'ac', text: 'A/C blows cold at idle', issues: [
          { id: 'recharge', label: 'Weak A/C (recharge / leak)', sev: 'minor', cost: [150, 500] },
          { id: 'compressor', label: 'No cold air (compressor)', sev: 'moderate', cost: [800, 1800] }] },
        { id: 'heat', text: 'Heater blows hot; defrost clears the glass', issues: [
          { id: 'cold', label: 'Weak heat (thermostat / heater core)', sev: 'moderate', cost: [150, 1500] }] },
        { id: 'regen', text: 'Regenerative braking and stop-start feel smooth', only: ['ev', 'hybrid'],
          issues: [{ id: 'fault', label: 'Jerky regen / hybrid system warning', sev: 'major', cost: [500, 4000] }] },
        { id: 'after', text: 'Back at the start: no burning smell, fresh drips, or new warning lights on a hot restart',
          how: 'Leave it idling for a minute, look under the car, then switch off and restart it while hot.',
          issues: [
            { id: 'burn', label: 'Burning oil/coolant smell', sev: 'moderate', cost: [200, 1500] },
            { id: 'light', label: 'New warning light after the drive', sev: 'major', cost: [100, 2000] }] }
      ]
    }
  ];

  var SEVERITY = {
    minor: { label: 'Minor', weight: 2 },
    moderate: { label: 'Moderate', weight: 6 },
    major: { label: 'Major', weight: 15 },
    dealbreaker: { label: 'Deal-breaker', weight: 30 }
  };

  // Which powertrain tags apply to a vehicle profile.
  function tagsFor(v) {
    var t = {};
    var trans = (v && v.trans) || 'auto';
    var fuel = (v && v.fuel) || 'gas';
    if (fuel === 'ev') { t.ev = true; }
    else {
      t[trans] = true;
      if (fuel === 'hybrid') t.hybrid = true; else t.ice = true;
    }
    if (v && (v.drive === 'awd' || v.drive === '4wd')) t.awd = true;
    return t;
  }
  function applies(item, tags) {
    if (!item.only) return true;
    for (var i = 0; i < item.only.length; i++) if (tags[item.only[i]]) return true;
    return false;
  }

  var api = { WALKAROUND: WALKAROUND, LEGS: LEGS, BRING: BRING, FAQ: FAQ, SEVERITY: SEVERITY, tagsFor: tagsFor, applies: applies };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.AB = root.AB || {}).checklists = api;
})(this);
