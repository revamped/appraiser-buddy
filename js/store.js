/*
 * Persistence. Appraisals and settings live in localStorage; photos are resized JPEG blobs in IndexedDB,
 * referenced from an appraisal by id. Nothing leaves the device.
 */
(function (root) {
  var KEY = 'ab.appraisals', SKEY = 'ab.settings', CUR = 'ab.current';

  function load() {
    var list;
    try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
    dropOldRoutes(list);
    return list;
  }
  // The app used to plan a route and keep it, with the exact starting point. It's no longer used.
  function dropOldRoutes(list) {
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('ab.anchors.') === 0) localStorage.removeItem(k); });
      var had = list.filter(function (a) { return 'route' in a; });
      had.forEach(function (a) { delete a.route; });
      if (had.length) save(list);
    } catch (e) { /* ignore */ }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  function settings() {
    var d = { units: 'km', currency: '$', voice: true, region: 'ON', plates: 60 };
    try { var s = JSON.parse(localStorage.getItem(SKEY)); if (s) for (var k in s) d[k] = s[k]; } catch (e) { /* defaults */ }
    return d;
  }
  function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
  function current() { return localStorage.getItem(CUR); }
  function setCurrent(id) { try { localStorage.setItem(CUR, id); } catch (e) { /* ignore */ } }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function blank() {
    return { id: uid(), created: Date.now(), updated: Date.now(),
      vehicle: { trans: 'auto', fuel: 'gas', drive: 'fwd', transKnown: false },
      state: {}, photos: {}, leg: 0 };
  }

  // ---- photos (IndexedDB) ----
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!root.indexedDB) return rej(new Error('No IndexedDB'));
      var r = indexedDB.open('appraiser-buddy', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('photos'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('photos', mode), st = t.objectStore('photos');
        var out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function putPhoto(blob, id) { id = id || 'p' + uid(); return tx('readwrite', function (s) { s.put(blob, id); }).then(function () { return id; }); }
  function getPhoto(id) { return tx('readonly', function (s) { return s.get(id); }).then(function (b) { return b instanceof Blob ? b : null; }); }
  function delPhoto(id) { return tx('readwrite', function (s) { s.delete(id); }); }

  // Ask the browser not to clear our data when the phone runs low on space (it may say no).
  function keep() { try { if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(function () { return false; }); } catch (e) { /* ignore */ } return Promise.resolve(false); }

  // Downscale to at most `max` px on the long side, JPEG ~80%: a phone photo goes from ~4 MB to ~200 KB.
  function resize(file, max) {
    max = max || 1280;
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? res(b) : rej(new Error('Couldn\'t process the photo')); }, 'image/jpeg', 0.8);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('That file isn\'t an image the browser can read')); };
      img.src = url;
    });
  }

  (root.AB = root.AB || {}).store = { load: load, save: save, settings: settings, saveSettings: saveSettings, current: current,
    setCurrent: setCurrent, blank: blank, putPhoto: putPhoto, getPhoto: getPhoto, delPhoto: delPhoto, keep: keep, resize: resize };
})(this);
