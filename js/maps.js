/* Plain Google Maps links for the test drive: no key, no account, and nothing is sent until the buyer taps one. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.AB = root.AB || {}).maps = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PLACES = {
    lot: { label: 'Find a parking lot nearby', q: 'parking lot' },
    highway: { label: 'Find the highway', q: 'highway on-ramp' }
  };
  function url(place, addr) {
    addr = String(addr == null ? '' : addr).replace(/\s+/g, ' ').trim();
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(PLACES[place].q + ' near ' + (addr || 'me'));
  }
  return { PLACES: PLACES, url: url };
});
