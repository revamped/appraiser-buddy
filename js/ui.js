/* Visual building blocks: Buddy the mascot, icons, and small helpers shared by the screens. */
(function (root) {
  // Buddy: a friendly little car. mood: happy | think | worry | party
  function buddy(mood, size) {
    mood = mood || 'happy';
    var mouth = {
      happy: '<path d="M47 64 Q60 74 73 64" class="bd-line"/>',
      party: '<path d="M46 62 Q60 80 74 62 Z" class="bd-mouth"/>',
      think: '<path d="M50 67 L70 65" class="bd-line"/>',
      worry: '<path d="M48 69 Q60 60 72 69" class="bd-line"/>'
    }[mood];
    var eyes = mood === 'think'
      ? '<circle cx="50" cy="35" r="6" class="bd-eye"/><circle cx="74" cy="35" r="6" class="bd-eye"/><circle cx="52" cy="33" r="2" fill="#fff"/><circle cx="76" cy="33" r="2" fill="#fff"/>'
      : '<circle cx="47" cy="36" r="6.5" class="bd-eye"/><circle cx="73" cy="36" r="6.5" class="bd-eye"/><circle cx="49" cy="34" r="2.2" fill="#fff"/><circle cx="75" cy="34" r="2.2" fill="#fff"/>';
    var brows = mood === 'worry' ? '<path d="M40 26 L52 29 M80 26 L68 29" class="bd-line thin"/>' : mood === 'think' ? '<path d="M44 26 Q50 23 56 26" class="bd-line thin"/>' : '';
    var extra = mood === 'party' ? '<g class="bd-confetti"><rect x="6" y="10" width="5" height="9" rx="2" transform="rotate(-20 8 14)"/><rect x="108" y="6" width="5" height="9" rx="2" transform="rotate(25 110 10)"/><circle cx="104" cy="28" r="3"/><circle cx="14" cy="32" r="3"/></g>' : '';
    return '<svg class="buddy buddy-' + mood + '" width="' + (size || 72) + '" viewBox="0 0 120 100" aria-hidden="true">' + extra +
      '<rect x="18" y="80" width="20" height="14" rx="6" class="bd-wheel"/><rect x="82" y="80" width="20" height="14" rx="6" class="bd-wheel"/>' +
      '<rect x="24" y="14" width="72" height="40" rx="18" class="bd-body"/>' +
      '<rect x="8" y="42" width="104" height="44" rx="20" class="bd-body"/>' +
      '<rect x="31" y="21" width="58" height="27" rx="11" class="bd-glass"/>' +
      eyes + brows +
      '<circle cx="23" cy="60" r="7" class="bd-light"/><circle cx="97" cy="60" r="7" class="bd-light"/>' +
      '<circle cx="38" cy="66" r="4.5" class="bd-cheek"/><circle cx="82" cy="66" r="4.5" class="bd-cheek"/>' +
      mouth + '</svg>';
  }

  var P = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    inspect: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/><path d="M8 11l2 2 4-4"/>',
    drive: '<path d="M4 21L9 3"/><path d="M20 21L15 3"/><path d="M12 5v3M12 11v3M12 17v3"/>',
    price: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    report: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
    pin: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    speaker: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><path d="M10 10h4v4h-4z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
  };
  function icon(name, cls) {
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[name] || '') + '</svg>';
  }

  // Circular progress ring (0..1) with a label in the middle.
  function ring(frac, label, tone) {
    var r = 18, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, frac)));
    return '<svg class="mini-ring ' + (tone || '') + '" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="' + r + '" class="track"/>' +
      '<circle cx="22" cy="22" r="' + r + '" class="bar" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/>' +
      '<text x="22" y="26">' + label + '</text></svg>';
  }

  (root.AB = root.AB || {}).ui = { buddy: buddy, icon: icon, ring: ring };
})(this);
