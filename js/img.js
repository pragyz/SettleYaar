// Picture helper: accepts PNG or JPG only, shrinks it, and returns a small JPEG.
// Re-saving the picture also drops hidden details such as the place a photo was taken.
var Img = (function () {
  var TYPES = ['image/png', 'image/jpeg'];

  function load(file) {
    return new Promise(function (resolve, reject) {
      if (!file || TYPES.indexOf(file.type) === -1) { reject(new Error('Please choose a PNG or JPG picture.')); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error('That picture is too big. Choose one under 15 MB.')); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('We could not read that picture. Try another PNG or JPG.')); };
      img.src = url;
    });
  }

  // opts: max (longest side in pixels), quality (0 to 1), maxChars (size limit), square (crop to a square)
  function shrink(file, opts) {
    return load(file).then(function (img) {
      var side = opts.max;
      for (var round = 0; round < 6; round++) {
        var w = img.width, h = img.height, sx = 0, sy = 0, sw = w, sh = h, cw, ch;
        if (opts.square) {
          var m = Math.min(w, h); sx = (w - m) / 2; sy = (h - m) / 2; sw = m; sh = m;
          cw = ch = Math.min(side, m);
        } else {
          var scale = Math.min(1, side / Math.max(w, h));
          cw = Math.round(w * scale); ch = Math.round(h * scale);
        }
        var canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); // see-through PNGs get a white background
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        for (var q = opts.quality; q >= 0.4; q -= 0.1) {
          var data = canvas.toDataURL('image/jpeg', q);
          if (data.length <= opts.maxChars) return data;
        }
        side = Math.round(side * 0.8);
      }
      throw new Error('That picture is too detailed to save. Try a smaller one.');
    });
  }

  return {
    bill: function (file) { return shrink(file, { max: 1280, quality: 0.7, maxChars: 430000 }); },
    avatar: function (file) { return shrink(file, { max: 192, quality: 0.8, maxChars: 38000, square: true }); },
    qr: function (file) { return shrink(file, { max: 900, quality: 0.85, maxChars: 430000 }); }
  };
})();
