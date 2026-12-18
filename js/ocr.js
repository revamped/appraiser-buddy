/*
 * Reads the text in screenshots, on the phone (Tesseract.js, loaded the first time it's needed: about 6 MB,
 * then cached by the browser). The images never leave the phone.
 *
 *   AB.ocr.read(files, onProgress(message, fraction)) -> Promise<string>
 *
 * Where the library comes from is set in config.js (ocr: { script, workerPath, corePath, langPath }).
 */
(function (root) {
  var V = '6.0.1';
  var DEFAULTS = {
    script: 'https://cdn.jsdelivr.net/npm/tesseract.js@' + V + '/dist/tesseract.min.js',
    workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@' + V + '/dist/worker.min.js',
    corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2',
    langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int'
  };
  function cfg() {
    var c = (root.AB_CONFIG && root.AB_CONFIG.ocr) || {}, out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = c[k] || DEFAULTS[k]; });
    return out;
  }

  var libP = null, workerP = null, report = function () {};
  function loadLib() {
    if (root.Tesseract) return Promise.resolve(root.Tesseract);
    if (libP) return libP;
    libP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = cfg().script; s.async = true;
      s.onload = function () { root.Tesseract ? res(root.Tesseract) : rej(new Error('The text reader didn\'t load.')); };
      s.onerror = function () { libP = null; rej(new Error('Couldn\'t download the text reader. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  function getWorker() {
    if (workerP) return workerP;
    var c = cfg();
    workerP = loadLib().then(function (T) {
      return T.createWorker('eng', 1, {
        workerPath: c.workerPath, corePath: c.corePath, langPath: c.langPath,
        logger: function (m) { report(m); }
      });
    }).catch(function (e) { workerP = null; throw e; });
    return workerP;
  }

  // Grayscale, upscale small images, and flip dark-mode screenshots to dark-on-light: Tesseract reads that best.
  function prepare(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = img.naturalWidth < 900 ? 2 : img.naturalWidth > 2400 ? 2400 / img.naturalWidth : 1;
        var w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        var d = g.getImageData(0, 0, w, h), px = d.data, sum = 0, i;
        for (i = 0; i < px.length; i += 4) { var y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; px[i] = px[i + 1] = px[i + 2] = y; sum += y; }
        if (sum / (px.length / 4) < 110) for (i = 0; i < px.length; i += 4) { px[i] = px[i + 1] = px[i + 2] = 255 - px[i]; }
        g.putImageData(d, 0, 0);
        res(cv);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('That file isn\'t an image the phone can open.')); };
      img.src = url;
    });
  }

  function read(files, onProgress) {
    files = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type || 'image/'); }).slice(0, 6);
    if (!files.length) return Promise.reject(new Error('Pick one or more screenshots of the ad.'));
    var p = onProgress || function () {}, texts = [], n = files.length;
    p('Getting the text reader ready (first time only)…', 0.02);
    return getWorker().then(function (w) {
      return files.reduce(function (chain, f, i) {
        return chain.then(function () {
          report = function (m) {
            if (m.status === 'recognizing text') p('Reading screenshot ' + (i + 1) + ' of ' + n + '…', (i + m.progress) / n);
          };
          p('Reading screenshot ' + (i + 1) + ' of ' + n + '…', i / n);
          return prepare(f).then(function (cv) { return w.recognize(cv); }).then(function (r) { texts.push(r.data.text); });
        });
      }, Promise.resolve());
    }).then(function () { report = function () {}; p('Done', 1); return texts.join('\n'); });
  }

  (root.AB = root.AB || {}).ocr = { read: read, DEFAULTS: DEFAULTS };
})(this);
