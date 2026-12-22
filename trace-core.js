/*
 * AI Vector Tracer v2.0 trace engine.
 * Pure raster-to-SVG pipeline that runs in a Web Worker or on the main thread.
 * It uses ImageTracer.js for contour tracing and adds:
 *   - edge-connected background removal with a tolerance
 *   - deterministic palette reduction (weighted k-means + close-color merge)
 *   - eraser strokes blended before tracing
 *   - coverage-ordered layers, one <path> per color, with proper holes
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.TraceCore = api;
  }
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  var TRANSPARENT = -1;
  var MERGE_DISTANCE = 24;

  function now() {
    if (typeof performance !== 'undefined' && performance.now) return performance.now();
    return Date.now();
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }

  function toHex(c) {
    return '#' + [c.r, c.g, c.b].map(function (v) {
      return clampByte(v).toString(16).padStart(2, '0');
    }).join('');
  }

  /* ---------------------------------------------------------------
   * Alpha normalisation: semi-transparent pixels become opaque and
   * fully transparent pixels become empty space.
   * ------------------------------------------------------------- */
  function normalizeAlpha(data, w, h) {
    var total = w * h;
    var opaque = 0;
    for (var p = 0, i = 0; p < total; p++, i += 4) {
      if (data[i + 3] < 128) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      } else {
        data[i + 3] = 255;
        opaque++;
      }
    }
    return opaque;
  }

  function countOpaque(data, w, h) {
    var total = w * h;
    var opaque = 0;
    for (var p = 0, i = 3; p < total; p++, i += 4) {
      if (data[i] >= 128) opaque++;
    }
    return opaque;
  }

  /* ---------------------------------------------------------------
   * Eraser strokes. Each stroke stores points normalised to 0..1
   * (x by width, y by height) and a radius normalised to the
   * image's longest side.
   * ------------------------------------------------------------- */
  function eraseStrokes(data, w, h, strokes) {
    if (!strokes || !strokes.length) return;
    var maxDim = Math.max(w, h);

    function clearRect(x0, y0, x1, y1) {
      x0 = Math.max(0, Math.floor(x0));
      y0 = Math.max(0, Math.floor(y0));
      x1 = Math.min(w - 1, Math.ceil(x1));
      y1 = Math.min(h - 1, Math.ceil(y1));
      for (var y = y0; y <= y1; y++) {
        for (var x = x0; x <= x1; x++) {
          var i = (y * w + x) * 4;
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          data[i + 3] = 0;
        }
      }
    }

    function clearDisc(cx, cy, r) {
      var r2 = r * r;
      var x0 = Math.max(0, Math.floor(cx - r));
      var x1 = Math.min(w - 1, Math.ceil(cx + r));
      var y0 = Math.max(0, Math.floor(cy - r));
      var y1 = Math.min(h - 1, Math.ceil(cy + r));
      for (var y = y0; y <= y1; y++) {
        var dy = y + 0.5 - cy;
        for (var x = x0; x <= x1; x++) {
          var dx = x + 0.5 - cx;
          if (dx * dx + dy * dy <= r2) {
            var i = (y * w + x) * 4;
            data[i] = 0;
            data[i + 1] = 0;
            data[i + 2] = 0;
            data[i + 3] = 0;
          }
        }
      }
    }

    function clearCapsule(ax, ay, bx, by, r) {
      var r2 = r * r;
      var x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r));
      var x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r));
      var y0 = Math.max(0, Math.floor(Math.min(ay, by) - r));
      var y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + r));
      var vx = bx - ax;
      var vy = by - ay;
      var len2 = vx * vx + vy * vy;
      for (var y = y0; y <= y1; y++) {
        var py = y + 0.5;
        for (var x = x0; x <= x1; x++) {
          var px = x + 0.5;
          var t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          var dx = px - (ax + t * vx);
          var dy = py - (ay + t * vy);
          if (dx * dx + dy * dy <= r2) {
            var i = (y * w + x) * 4;
            data[i] = 0;
            data[i + 1] = 0;
            data[i + 2] = 0;
            data[i + 3] = 0;
          }
        }
      }
    }

    for (var s = 0; s < strokes.length; s++) {
      var stroke = strokes[s];
      var pts = stroke.pts || [];
      var count = Math.floor(pts.length / 2);
      if (!count) continue;
      var r = Math.max(0.75, (stroke.r || 0.02) * maxDim);
      var px = pts[0] * w;
      var py = pts[1] * h;
      if (count === 1) {
        clearDisc(px, py, r);
        continue;
      }
      for (var p = 1; p < count; p++) {
        var qx = pts[p * 2] * w;
        var qy = pts[p * 2 + 1] * h;
        clearCapsule(px, py, qx, qy, r);
        px = qx;
        py = qy;
      }
    }
  }

  /* ---------------------------------------------------------------
   * Edge-connected background removal.
   * The backdrop colour is voted from the border. A blurred colour
   * field makes the flood fill tolerant of texture and JPEG noise.
   * Only pixels connected to the border are removed, so the same
   * colour inside the subject stays.
   * ------------------------------------------------------------- */
  function dominantBorderColor(data, w, h) {
    var bins = new Map();
    var borderCount = 0;

    function add(x, y) {
      var i = (y * w + x) * 4;
      if (data[i + 3] < 128) return;
      borderCount++;
      var r = data[i];
      var g = data[i + 1];
      var b = data[i + 2];
      var key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      var entry = bins.get(key);
      if (!entry) {
        entry = { n: 0, r: 0, g: 0, b: 0 };
        bins.set(key, entry);
      }
      entry.n++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    }

    var x, y;
    for (x = 0; x < w; x++) {
      add(x, 0);
      if (h > 1) add(x, h - 1);
    }
    for (y = 1; y < h - 1; y++) {
      add(0, y);
      if (w > 1) add(w - 1, y);
    }

    if (!borderCount) return null;
    var best = null;
    bins.forEach(function (entry) {
      if (!best || entry.n > best.n) best = entry;
    });
    return {
      r: best.r / best.n,
      g: best.g / best.n,
      b: best.b / best.n
    };
  }

  function boxBlurOpaque(data, w, h, radius) {
    var total = w * h;
    var hR = new Uint16Array(total);
    var hG = new Uint16Array(total);
    var hB = new Uint16Array(total);
    var hC = new Uint8Array(total);
    var x, y, k, i;

    // Horizontal pass: sums over opaque neighbours only.
    for (y = 0; y < h; y++) {
      var row = y * w;
      var sr = 0, sg = 0, sb = 0, sc = 0;
      for (k = 0; k <= radius && k < w; k++) {
        i = (row + k) * 4;
        if (data[i + 3] >= 128) {
          sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; sc++;
        }
      }
      for (x = 0; x < w; x++) {
        var p = row + x;
        hR[p] = sr; hG[p] = sg; hB[p] = sb; hC[p] = sc;

        var rem = x - radius;
        if (rem >= 0) {
          i = (row + rem) * 4;
          if (data[i + 3] >= 128) {
            sr -= data[i]; sg -= data[i + 1]; sb -= data[i + 2]; sc--;
          }
        }
        var addX = x + radius + 1;
        if (addX < w) {
          i = (row + addX) * 4;
          if (data[i + 3] >= 128) {
            sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; sc++;
          }
        }
      }
    }

    var out = new Uint8Array(total * 3);
    // Vertical pass.
    for (x = 0; x < w; x++) {
      var vsr = 0, vsg = 0, vsb = 0, vsc = 0;
      for (k = 0; k <= radius && k < h; k++) {
        var p0 = k * w + x;
        vsr += hR[p0]; vsg += hG[p0]; vsb += hB[p0]; vsc += hC[p0];
      }
      for (y = 0; y < h; y++) {
        var pp = y * w + x;
        if (vsc > 0) {
          var o = pp * 3;
          out[o] = Math.round(vsr / vsc);
          out[o + 1] = Math.round(vsg / vsc);
          out[o + 2] = Math.round(vsb / vsc);
        }

        var remY = y - radius;
        if (remY >= 0) {
          var pr = remY * w + x;
          vsr -= hR[pr]; vsg -= hG[pr]; vsb -= hB[pr]; vsc -= hC[pr];
        }
        var addY = y + radius + 1;
        if (addY < h) {
          var pa = addY * w + x;
          vsr += hR[pa]; vsg += hG[pa]; vsb += hB[pa]; vsc += hC[pa];
        }
      }
    }
    return out;
  }

  function removeEdgeBackground(data, w, h, tolerance, targetColor) {
    var total = w * h;
    var bg = targetColor || dominantBorderColor(data, w, h);
    if (!bg) return 0;

    var tol = Math.max(0, Math.min(255, Number(tolerance) || 0));
    var blurRadius = Math.max(1, Math.round(Math.max(w, h) / 300));
    var soft = boxBlurOpaque(data, w, h, blurRadius);
    var tol2 = tol * tol;
    var mask = new Uint8Array(total);
    var queue = new Int32Array(total);
    var head = 0, tail = 0;

    // Match either the raw pixel or its blurred neighbourhood. The raw check
    // keeps plain backgrounds fully removed at low tolerance (a blurred value
    // near the subject would otherwise leave a tinted halo); the blurred
    // check still tolerates noise and soft gradients in the background.
    function matchesBg(p) {
      var i = p * 4;
      if (data[i + 3] < 128) return true;
      var dr = data[i] - bg.r;
      var dg = data[i + 1] - bg.g;
      var db = data[i + 2] - bg.b;
      if (dr * dr + dg * dg + db * db <= tol2) return true;
      var o = p * 3;
      var sr = soft[o] - bg.r;
      var sg = soft[o + 1] - bg.g;
      var sb = soft[o + 2] - bg.b;
      return sr * sr + sg * sg + sb * sb <= tol2;
    }

    function seed(p) {
      if (!mask[p] && matchesBg(p)) {
        mask[p] = 1;
        queue[tail++] = p;
      }
    }

    var x, y;
    for (x = 0; x < w; x++) {
      seed(x);
      if (h > 1) seed((h - 1) * w + x);
    }
    for (y = 1; y < h - 1; y++) {
      seed(y * w);
      if (w > 1) seed(y * w + w - 1);
    }

    while (head < tail) {
      var p = queue[head++];
      var px = p % w;
      var py = (p - px) / w;
      if (px > 0) seed(p - 1);
      if (px < w - 1) seed(p + 1);
      if (py > 0) seed(p - w);
      if (py < h - 1) seed(p + w);
    }

    // Pull in the anti-aliased fringe just outside the hard flood mask.
    var fringeTol = Math.min(255, tol * 1.6);
    var fringeTol2 = fringeTol * fringeTol;
    var passes = Math.max(1, Math.round(Math.max(w, h) / 700));
    for (var pass = 0; pass < passes; pass++) {
      var next = [];
      for (y = 1; y < h - 1; y++) {
        var row = y * w;
        for (x = 1; x < w - 1; x++) {
          var idx = row + x;
          if (mask[idx]) continue;
          if (!(mask[idx - 1] || mask[idx + 1] || mask[idx - w] || mask[idx + w])) continue;
          var di = idx * 4;
          if (data[di + 3] < 128) {
            next.push(idx);
            continue;
          }
          var drr = data[di] - bg.r;
          var dgg = data[di + 1] - bg.g;
          var dbb = data[di + 2] - bg.b;
          if (drr * drr + dgg * dgg + dbb * dbb <= fringeTol2) next.push(idx);
        }
      }
      if (!next.length) break;
      for (var n = 0; n < next.length; n++) mask[next[n]] = 1;
    }

    var removed = 0;
    for (var idx = 0; idx < total; idx++) {
      if (mask[idx]) {
        var di = idx * 4;
        data[di] = 0;
        data[di + 1] = 0;
        data[di + 2] = 0;
        data[di + 3] = 0;
        removed++;
      }
    }
    return removed;
  }

  function removeSeededRegions(data, w, h, tolerance, seeds) {
    if (!seeds || !seeds.length) return 0;
    var total = w * h;
    var tol = Math.max(0, Math.min(255, Number(tolerance) || 0));
    var tol2 = tol * tol;
    var mask = new Uint8Array(total);
    var queue = new Int32Array(total);
    var removed = 0;

    for (var s = 0; s < seeds.length; s++) {
      var seed = seeds[s];
      var sx = Math.max(0, Math.min(w - 1, Math.round((Number(seed.x) || 0) * (w - 1))));
      var sy = Math.max(0, Math.min(h - 1, Math.round((Number(seed.y) || 0) * (h - 1))));
      var start = sy * w + sx;
      var si = start * 4;
      if (data[si + 3] < 128) continue;
      var sr = data[si], sg = data[si + 1], sb = data[si + 2];

      var head = 0, tail = 0;
      mask[start] = 1;
      queue[tail++] = start;

      while (head < tail) {
        var p = queue[head++];
        var px = p % w;
        var py = (p - px) / w;
        var nbs = [
          px > 0 ? p - 1 : -1,
          px < w - 1 ? p + 1 : -1,
          py > 0 ? p - w : -1,
          py < h - 1 ? p + w : -1
        ];
        for (var k = 0; k < 4; k++) {
          var nb = nbs[k];
          if (nb < 0 || mask[nb]) continue;
          var ni = nb * 4;
          if (data[ni + 3] < 128) continue;
          var dr = data[ni] - sr, dg = data[ni + 1] - sg, db = data[ni + 2] - sb;
          if (dr * dr + dg * dg + db * db <= tol2) {
            mask[nb] = 1;
            queue[tail++] = nb;
          }
        }
      }
    }

    for (var idx = 0; idx < total; idx++) {
      if (mask[idx]) {
        var di = idx * 4;
        data[di] = 0; data[di + 1] = 0; data[di + 2] = 0; data[di + 3] = 0;
        removed++;
      }
    }
    return removed;
  }

  /* ---------------------------------------------------------------
   * Smoothness: geometric smoothing of traced contour points.
   * ImageTracer hands back closed loops of densely spaced points on
   * pixel edges (about 0.5 px apart). A circular moving average over
   * those points removes pixel stair-steps and rounds corners before
   * curve fitting. Because only point positions change, the palette
   * and the layer structure stay exactly the same. The blur is done
   * on geometry, not on pixels, so clean edges never turn into
   * staircases and transparent pixels never bleed colour.
   * ------------------------------------------------------------- */
  function smoothInodes(inodes, nt, radiusPx, passes) {
    if (!inodes || !inodes.length || !(radiusPx > 0)) return inodes;
    // Inode spacing is about 0.5 working pixels, so the window in points
    // is twice the requested radius in pixels.
    var halfWin = Math.max(1, Math.round(radiusPx * 2));
    if (halfWin > 40) halfWin = 40;
    var passCount = Math.max(1, Math.min(4, Math.round(passes) || 1));

    for (var pacnt = 0; pacnt < inodes.length; pacnt++) {
      var path = inodes[pacnt];
      var pts = path && path.points;
      if (!pts || pts.length < halfWin * 2 + 3) continue;
      var n = pts.length;
      var xs = new Float64Array(n);
      var ys = new Float64Array(n);
      var i;
      for (i = 0; i < n; i++) { xs[i] = pts[i].x; ys[i] = pts[i].y; }

      for (var pass = 0; pass < passCount; pass++) {
        var nx = new Float64Array(n);
        var ny = new Float64Array(n);
        var span = halfWin * 2 + 1;
        // Prefix sums over a tripled copy make the wrap-around cheap.
        var pxs = new Float64Array(n * 3 + 1);
        var pys = new Float64Array(n * 3 + 1);
        for (i = 0; i < n * 3; i++) {
          var src = i % n;
          pxs[i + 1] = pxs[i] + xs[src];
          pys[i + 1] = pys[i] + ys[src];
        }
        for (i = 0; i < n; i++) {
          var lo = i + n - halfWin;
          var hi = i + n + halfWin + 1;
          nx[i] = (pxs[hi] - pxs[lo]) / span;
          ny[i] = (pys[hi] - pys[lo]) / span;
        }
        xs = nx;
        ys = ny;
      }

      for (i = 0; i < n; i++) {
        pts[i].x = xs[i];
        pts[i].y = ys[i];
      }
      // Recompute travel directions from the smoothed positions so the
      // curve fitter sees long runs of the same direction on smooth curves.
      var getdir = nt.getdirection;
      for (i = 0; i < n; i++) {
        var n1 = (i + 1) % n;
        var n2 = (i + 2) % n;
        pts[i].linesegment = getdir(
          (xs[i] + xs[n1]) / 2, (ys[i] + ys[n1]) / 2,
          (xs[n1] + xs[n2]) / 2, (ys[n1] + ys[n2]) / 2
        );
      }
    }
    return inodes;
  }

  /* ---------------------------------------------------------------
   * Palette reduction for colour mode.
   * 1. Histogram pixels into a 15-bit RGB grid (fast, deterministic).
   * 2. Weighted k-means over the occupied bins.
   * 3. Merge near-identical colours and drop tiny noise clusters.
   * 4. Assign every opaque pixel, then sort colours by coverage.
   * ------------------------------------------------------------- */
  function weightedKMeans(points, k) {
    var n = points.length;
    var centers = [];
    if (k < 1) return centers;

    var first = 0;
    for (var i = 1; i < n; i++) {
      if (points[i].w > points[first].w) first = i;
    }
    centers.push({ r: points[first].r, g: points[first].g, b: points[first].b });

    var minD = new Float64Array(n);
    for (i = 0; i < n; i++) minD[i] = Infinity;

    while (centers.length < k) {
      var best = -1;
      var bestScore = -1;
      for (i = 0; i < n; i++) {
        var p = points[i];
        var c = centers[0];
        var d2 = Infinity;
        for (var j = 0; j < centers.length; j++) {
          c = centers[j];
          var dx = p.r - c.r, dy = p.g - c.g, dz = p.b - c.b;
          var dd = dx * dx + dy * dy + dz * dz;
          if (dd < d2) d2 = dd;
        }
        if (d2 < minD[i]) minD[i] = d2;
        // Weight by sqrt(count) so small but distinct accents can win a slot
        // without letting single-pixel noise dominate.
        var score = minD[i] * Math.sqrt(p.w);
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      }
      if (best < 0 || bestScore <= 0) break;
      centers.push({ r: points[best].r, g: points[best].g, b: points[best].b });
    }

    var assign = new Int32Array(n);
    var accW = new Float64Array(centers.length);
    var accR = new Float64Array(centers.length);
    var accG = new Float64Array(centers.length);
    var accB = new Float64Array(centers.length);
    var moved = 0;

    for (var iter = 0; iter < 8; iter++) {
      accW.fill(0); accR.fill(0); accG.fill(0); accB.fill(0);
      moved = 0;
      for (i = 0; i < n; i++) {
        var pt = points[i];
        var bestC = 0;
        var bestD = Infinity;
        for (var cc = 0; cc < centers.length; cc++) {
          var ctr = centers[cc];
          var ex = pt.r - ctr.r, ey = pt.g - ctr.g, ez = pt.b - ctr.b;
          var e = ex * ex + ey * ey + ez * ez;
          if (e < bestD) { bestD = e; bestC = cc; }
        }
        if (assign[i] !== bestC + 1) moved++;
        assign[i] = bestC + 1;
        accW[bestC] += pt.w;
        accR[bestC] += pt.r * pt.w;
        accG[bestC] += pt.g * pt.w;
        accB[bestC] += pt.b * pt.w;
      }
      for (var q = 0; q < centers.length; q++) {
        if (accW[q] > 0) {
          centers[q] = { r: accR[q] / accW[q], g: accG[q] / accW[q], b: accB[q] / accW[q] };
        }
      }
      if (!moved) break;
    }

    var clusters = [];
    for (var z = 0; z < centers.length; z++) {
      clusters.push({ r: centers[z].r, g: centers[z].g, b: centers[z].b, w: accW[z] || 0 });
    }
    return clusters;
  }

  // Assign every opaque pixel to a fixed palette in a chroma-weighted YCbCr
  // space. Plain RGB puts neutral anti-aliased grey closer to a saturated
  // accent than to black or white, creating stray accent specks on edges.
  function assignRanksToPalette(data, w, h, palette) {
    var total = w * h;
    var palYC = palette.map(function (c) {
      var y = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
      return { y: y, cb: (c.b - y) * 0.564, cr: (c.r - y) * 0.713 };
    });
    var CHROMA_WEIGHT_SQ = 3.24; // 1.8 squared
    var ranks = new Int16Array(total).fill(TRANSPARENT);
    var assigned = new Uint32Array(palette.length);
    for (var p = 0, i = 0; p < total; p++, i += 4) {
      if (data[i + 3] < 128) continue;
      var pr = data[i], pg = data[i + 1], pb = data[i + 2];
      var py = 0.299 * pr + 0.587 * pg + 0.114 * pb;
      var pcb = (pb - py) * 0.564;
      var pcr = (pr - py) * 0.713;
      var best = 0;
      var bestDist = Infinity;
      for (var pi = 0; pi < palette.length; pi++) {
        var pc = palYC[pi];
        var dy = py - pc.y, dcb = pcb - pc.cb, dcr = pcr - pc.cr;
        var dist = dy * dy + CHROMA_WEIGHT_SQ * (dcb * dcb + dcr * dcr);
        if (dist < bestDist) { bestDist = dist; best = pi; }
      }
      ranks[p] = best;
      assigned[best]++;
    }
    return { ranks: ranks, assigned: assigned };
  }

  function buildColorRanks(data, w, h, targetColors, opaqueTotal, paletteRadius) {
    var total = w * h;
    var BIN_COUNT = 32768;
    var counts = new Uint32Array(BIN_COUNT);
    var sumsR = new Float64Array(BIN_COUNT);
    var sumsG = new Float64Array(BIN_COUNT);
    var sumsB = new Float64Array(BIN_COUNT);
    var p, i;
    var interiorSampled = 0;

    // Prefer flat interior pixels. Anti-aliased edge pixels are blends of the
    // real colours; letting them vote steals palette slots and creates thin
    // sliver shapes along every edge. The sampling radius grows when a small
    // image is upscaled, because its anti-aliasing band grows with it.
    var sampleR = Math.max(1, Math.min(8, Math.round(Number(paletteRadius) || 1)));
    if (w > sampleR * 2 && h > sampleR * 2) {
      for (var yy = sampleR; yy < h - sampleR; yy++) {
        var rowBase = yy * w;
        for (var xx = sampleR; xx < w - sampleR; xx++) {
          var pp = rowBase + xx;
          var ii = pp * 4;
          if (data[ii + 3] < 128) continue;
          var rr = data[ii], gg = data[ii + 1], bb = data[ii + 2];
          var diff = 0;
          var ok = true;
          for (var sy = -sampleR; sy <= sampleR && ok; sy += sampleR) {
            for (var sx = -sampleR; sx <= sampleR; sx += sampleR) {
              if (sx === 0 && sy === 0) continue;
              var ni = (pp + sy * w + sx) * 4;
              if (data[ni + 3] < 128) { ok = false; break; }
              diff += Math.abs(rr - data[ni]) + Math.abs(gg - data[ni + 1]) + Math.abs(bb - data[ni + 2]);
              if (diff > 96) { ok = false; break; }
            }
          }
          if (!ok) continue;
          var ibin = ((rr >> 3) << 10) | ((gg >> 3) << 5) | (bb >> 3);
          counts[ibin]++;
          sumsR[ibin] += rr;
          sumsG[ibin] += gg;
          sumsB[ibin] += bb;
          interiorSampled++;
        }
      }
    }

    // Heavily textured or very small images may have too few flat pixels.
    // In that case, fall back to every opaque pixel.
    var minInterior = Math.max(200, opaqueTotal * 0.02);
    if (interiorSampled < minInterior) {
      counts.fill(0); sumsR.fill(0); sumsG.fill(0); sumsB.fill(0);
      for (p = 0, i = 0; p < total; p++, i += 4) {
        if (data[i + 3] < 128) continue;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        counts[bin]++;
        sumsR[bin] += r;
        sumsG[bin] += g;
        sumsB[bin] += b;
      }
    }

    var points = [];
    for (var bIdx = 0; bIdx < BIN_COUNT; bIdx++) {
      if (!counts[bIdx]) continue;
      var n = counts[bIdx];
      points.push({
        r: sumsR[bIdx] / n,
        g: sumsG[bIdx] / n,
        b: sumsB[bIdx] / n,
        w: n
      });
    }
    if (!points.length) throw new Error('Nothing opaque was left to trace.');

    var wanted = Math.max(1, Math.min(64, Math.round(targetColors)));
    var k = Math.min(wanted, points.length);
    var clusters = k > 1 ? weightedKMeans(points, k) : [{ r: points[0].r, g: points[0].g, b: points[0].b, w: opaqueTotal }];
    clusters = clusters.filter(function (c) { return c.w > 0; });
    if (!clusters.length) clusters = [{ r: points[0].r, g: points[0].g, b: points[0].b, w: opaqueTotal }];

    // Merge near-identical clusters, heavier first.
    clusters.sort(function (a, b) { return b.w - a.w; });
    var merged = [];
    for (var ci = 0; ci < clusters.length; ci++) {
      var c = clusters[ci];
      var close = false;
      for (var mi = 0; mi < merged.length; mi++) {
        var m = merged[mi];
        var dx = c.r - m.r, dy = c.g - m.g, dz = c.b - m.b;
        if (dx * dx + dy * dy + dz * dz <= MERGE_DISTANCE * MERGE_DISTANCE) {
          m.w += c.w;
          close = true;
          break;
        }
      }
      if (!close) merged.push({ r: c.r, g: c.g, b: c.b, w: c.w });
    }

    var minWeight = Math.max(1, opaqueTotal * 0.0003);
    var palette = merged.filter(function (c) { return c.w >= minWeight; });
    if (!palette.length) palette = [merged[0]];
    if (palette.length === 1 && merged.length > 1) palette = merged.slice(0, Math.min(2, merged.length));

    palette = palette.map(function (c) {
      return { r: clampByte(c.r), g: clampByte(c.g), b: clampByte(c.b) };
    });

    var assignment = assignRanksToPalette(data, w, h, palette);
    return finalizeRankedPalette(palette, assignment.ranks, assignment.assigned, total);
  }

  // Drop unused colours and sort by coverage so large areas become the
  // bottom layers. Shared by automatic and fixed (AI-supplied) palettes.
  function finalizeRankedPalette(palette, ranks, assigned, total) {
    var order = palette.map(function (_, idx) { return idx; }).sort(function (a, b) {
      return assigned[b] - assigned[a];
    });
    var remap = new Int16Array(palette.length).fill(-1);
    var sortedPalette = [];
    for (var oi = 0; oi < order.length; oi++) {
      var oldIdx = order[oi];
      if (!assigned[oldIdx]) continue;
      remap[oldIdx] = sortedPalette.length;
      sortedPalette.push(palette[oldIdx]);
    }
    if (!sortedPalette.length) throw new Error('Nothing opaque was left to trace.');
    for (var p = 0; p < total; p++) {
      if (ranks[p] >= 0) ranks[p] = remap[ranks[p]];
    }
    return { palette: sortedPalette, ranks: ranks };
  }

  // Build ranks from an explicit palette (for example an AI-chosen one).
  function parseHexPalette(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < 64; i++) {
      var h = String(list[i] || '').trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{3}$/.test(h)) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (!/^[0-9a-fA-F]{6}$/.test(h)) continue;
      out.push({ r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) });
    }
    return out;
  }

  function buildFixedPaletteRanks(data, w, h, palette) {
    var total = w * h;
    var assignment = assignRanksToPalette(data, w, h, palette);
    return finalizeRankedPalette(palette, assignment.ranks, assignment.assigned, total);
  }

  // Merge tiny connected fragments of one colour into the largest adjacent
  // colour region. This removes stray anti-aliasing specks and pin-holes
  // before tracing, without blurring real edges or isolated small details.
  function despeckleRanks(ranks, w, h, minArea) {
    if (minArea < 2) return;
    var total = w * h;
    var labels = new Int32Array(total);
    var stack = new Int32Array(total);
    var compRank = [0];
    var compArea = [0];
    var small = [];
    var nextLabel = 0;

    for (var s = 0; s < total; s++) {
      if (labels[s] || ranks[s] < 0) continue;
      var label = ++nextLabel;
      var rank = ranks[s];
      var top = 0;
      stack[top++] = s;
      labels[s] = label;
      var area = 0;
      var pixels = [];
      while (top > 0) {
        var p = stack[--top];
        area++;
        pixels.push(p);
        var px = p % w;
        var py = (p - px) / w;
        var n;
        if (px > 0) { n = p - 1; if (!labels[n] && ranks[n] === rank) { labels[n] = label; stack[top++] = n; } }
        if (px < w - 1) { n = p + 1; if (!labels[n] && ranks[n] === rank) { labels[n] = label; stack[top++] = n; } }
        if (py > 0) { n = p - w; if (!labels[n] && ranks[n] === rank) { labels[n] = label; stack[top++] = n; } }
        if (py < h - 1) { n = p + w; if (!labels[n] && ranks[n] === rank) { labels[n] = label; stack[top++] = n; } }
      }
      compRank.push(rank);
      compArea.push(area);
      if (area < minArea) small.push({ label: label, pixels: pixels });
    }

    if (!small.length || nextLabel < 2) return;

    for (var si = 0; si < small.length; si++) {
      var comp = small[si];
      var counts = new Map();
      var list = comp.pixels;
      var k, q;
      for (k = 0; k < list.length; k++) {
        q = list[k];
        var qx = q % w;
        var qy = (q - qx) / w;
        var nb;
        if (qx > 0) { nb = labels[q - 1]; if (nb && nb !== comp.label && compArea[nb] > 0) counts.set(nb, (counts.get(nb) || 0) + 1); }
        if (qx < w - 1) { nb = labels[q + 1]; if (nb && nb !== comp.label && compArea[nb] > 0) counts.set(nb, (counts.get(nb) || 0) + 1); }
        if (qy > 0) { nb = labels[q - w]; if (nb && nb !== comp.label && compArea[nb] > 0) counts.set(nb, (counts.get(nb) || 0) + 1); }
        if (qy < h - 1) { nb = labels[q + w]; if (nb && nb !== comp.label && compArea[nb] > 0) counts.set(nb, (counts.get(nb) || 0) + 1); }
      }
      if (!counts.size) continue;
      var bestLabel = 0;
      var bestCount = 0;
      var bestArea = -1;
      counts.forEach(function (count, lab) {
        var a = compArea[lab];
        if (a > bestArea || (a === bestArea && count > bestCount)) {
          bestArea = a;
          bestLabel = lab;
          bestCount = count;
        }
      });
      if (!bestLabel) continue;
      var newRank = compRank[bestLabel];
      for (k = 0; k < list.length; k++) ranks[list[k]] = newRank;
      compArea[comp.label] = 0; // absorbed; do not attract later fragments
    }
  }

  function buildMonoRanks(data, w, h, threshold, invert) {
    var total = w * h;
    var ranks = new Int16Array(total).fill(TRANSPARENT);
    var black = 0, white = 0;
    var p, i;
    for (p = 0, i = 0; p < total; p++, i += 4) {
      if (data[i + 3] < 128) continue;
      var lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      var isDark = lum < threshold;
      if (invert) isDark = !isDark;
      if (isDark) {
        ranks[p] = 0; // black
        black++;
      } else {
        ranks[p] = 1; // white
        white++;
      }
    }
    if (!black && !white) throw new Error('Nothing opaque was left to trace.');

    var palette = [];
    var map = [-1, -1];
    var whiteFirst = white >= black;
    if (whiteFirst) {
      if (white) { map[1] = palette.length; palette.push({ r: 255, g: 255, b: 255 }); }
      if (black) { map[0] = palette.length; palette.push({ r: 0, g: 0, b: 0 }); }
    } else {
      if (black) { map[0] = palette.length; palette.push({ r: 0, g: 0, b: 0 }); }
      if (white) { map[1] = palette.length; palette.push({ r: 255, g: 255, b: 255 }); }
    }
    for (p = 0; p < total; p++) {
      if (ranks[p] >= 0) ranks[p] = map[ranks[p]];
    }
    return { palette: palette, ranks: ranks };
  }

  /* ---------------------------------------------------------------
   * SVG path construction.
   * One <path> per colour. Each non-hole contour is followed by its
   * holes, reversed, so the winding rule cuts them out.
   * ------------------------------------------------------------- */
  function fmt(n) {
    var v = Math.round(n * 10) / 10;
    if (v === 0) return '0';
    return String(v);
  }

  function contourToD(path) {
    var segs = path.segments;
    if (!segs || !segs.length) return '';
    var d = 'M' + fmt(segs[0].x1) + ' ' + fmt(segs[0].y1);
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (s.type === 'Q' && s.x3 !== undefined) {
        d += 'Q' + fmt(s.x2) + ' ' + fmt(s.y2) + ' ' + fmt(s.x3) + ' ' + fmt(s.y3);
      } else {
        d += 'L' + fmt(s.x2) + ' ' + fmt(s.y2);
      }
    }
    return d + 'Z';
  }

  function holesToD(layerPaths, path) {
    var holes = path.holechildren || [];
    var d = '';
    for (var h = 0; h < holes.length; h++) {
      var hole = layerPaths[holes[h]];
      if (!hole || !hole.segments || !hole.segments.length) continue;
      var segs = hole.segments;
      var last = segs[segs.length - 1];
      var sx = last.x3 !== undefined ? last.x3 : last.x2;
      var sy = last.y3 !== undefined ? last.y3 : last.y2;
      d += 'M' + fmt(sx) + ' ' + fmt(sy);
      for (var i = segs.length - 1; i >= 0; i--) {
        var s = segs[i];
        if (s.type === 'Q' && s.x3 !== undefined) {
          d += 'Q' + fmt(s.x2) + ' ' + fmt(s.y2) + ' ' + fmt(s.x1) + ' ' + fmt(s.y1);
        } else {
          d += 'L' + fmt(s.x1) + ' ' + fmt(s.y1);
        }
      }
      d += 'Z';
    }
    return d;
  }

  function traceLayers(ranks, w, h, palette, params, outW, outH, nt) {
    var options = {
      rightangleenhance: !!params.rightangle
    };
    var ltres = Number(params.ltres) || 1;
    var qtres = Number(params.qtres) || 1;
    var pathomit = Math.max(1, Math.round(Number(params.pathomit) || 1));
    var parts = [];
    var shapeCount = 0;
    var totalSegments = 0;
    var usedPalette = [];
    var layerStats = [];

    // Count exact pixel coverage per rank for accurate layer shares.
    var rankPixels = new Uint32Array(palette.length);
    var totalRanked = 0;
    for (var rp = 0; rp < ranks.length; rp++) {
      var rv = ranks[rp];
      if (rv >= 0 && rv < palette.length) {
        rankPixels[rv]++;
        totalRanked++;
      }
    }

    for (var layer = 0; layer < palette.length; layer++) {
      // ImageTracer expects an indexed array with a 1-pixel border of -1.
      // Interior 0 means "inside the current layer", -1 means outside.
      var arr = new Array(h + 2);
      for (var j = 0; j < h + 2; j++) {
        var row = new Array(w + 2);
        row.fill(-1);
        arr[j] = row;
      }
      for (var y = 0; y < h; y++) {
        var arrRow = arr[y + 1];
        var base = y * w;
        for (var x = 0; x < w; x++) {
          if (ranks[base + x] >= layer) arrRow[x + 1] = 0;
        }
      }

      var edge = nt.layeringstep({ array: arr, palette: palette }, 0);
      var scanned = nt.pathscan(edge, pathomit);
      if (!scanned.length) continue;
      var inodes = nt.internodes(scanned, options);
      if (params.smooth > 0) {
        inodes = smoothInodes(inodes, nt, Number(params.smooth), Number(params.smoothPasses) || 1);
      }
      var traced = nt.batchtracepaths(inodes, ltres, qtres);

      var d = '';
      var shapesHere = 0;
      for (var p = 0; p < traced.length; p++) {
        var path = traced[p];
        if (path.isholepath) continue;
        var sub = contourToD(path);
        if (!sub) continue;
        d += sub + holesToD(traced, path);
        shapesHere++;
      }
      if (!d) continue;

      var color = palette[layer];
      var hex = toHex(color);
      var segsHere = (d.match(/[MLQ]/g) || []).length;
      var pxHere = rankPixels[layer] || 0;
      parts.push('<path fill="' + hex + '" d="' + d + '"/>');
      layerStats.push({
        index: usedPalette.length,
        color: hex,
        shapes: shapesHere,
        segments: segsHere,
        pixels: pxHere,
        share: totalRanked > 0 ? Math.round((pxHere / totalRanked) * 1000) / 10 : 0
      });
      usedPalette.push(color);
      shapeCount += shapesHere;
      totalSegments += segsHere;
    }

    if (!parts.length) {
      throw new Error('Nothing was left to trace. Lower the background tolerance, turn off Remove background, or undo an eraser stroke.');
    }

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + outW + '" height="' + outH +
      '" viewBox="0 0 ' + w + ' ' + h + '" role="img">\n' +
      parts.join('\n') + '\n</svg>\n';

    return {
      svg: svg,
      colors: usedPalette.length,
      shapes: shapeCount,
      segments: totalSegments,
      layerStats: layerStats,
      palette: usedPalette.map(toHex)
    };
  }

  /* ---------------------------------------------------------------
   * Public entry point.
   * ------------------------------------------------------------- */
  function trace(payload, injectedTracer) {
    var started = now();
    var nt = injectedTracer || root.ImageTracer;
    if (!nt) throw new Error('Tracing engine is not loaded.');

    var w = Math.max(1, Math.round(payload.width));
    var h = Math.max(1, Math.round(payload.height));
    var outW = Math.max(1, Math.round(payload.outWidth || w));
    var outH = Math.max(1, Math.round(payload.outHeight || h));
    var data = payload.rgba instanceof Uint8ClampedArray
      ? payload.rgba
      : new Uint8ClampedArray(payload.rgba);
    if (data.length < w * h * 4) throw new Error('The image pixels are incomplete.');

    normalizeAlpha(data, w, h);
    if (payload.strokes && payload.strokes.length) {
      eraseStrokes(data, w, h, payload.strokes);
    }
    var borderBg = dominantBorderColor(data, w, h);
    var detectedBg = borderBg ? toHex(borderBg) : null;
    var bgRemovedPixels = 0;
    if (payload.removeBg) {
      var parsedBg = payload.bgColor ? parseHexPalette([payload.bgColor]) : [];
      var targetBg = parsedBg.length ? parsedBg[0] : null;
      bgRemovedPixels = removeEdgeBackground(data, w, h, payload.bgTolerance, targetBg);
    }
    if (payload.bgSeeds && payload.bgSeeds.length) {
      bgRemovedPixels += removeSeededRegions(data, w, h, payload.bgTolerance, payload.bgSeeds);
    }

    var opaque = countOpaque(data, w, h);
    if (!opaque) {
      throw new Error('Nothing opaque was left to trace. Lower the background tolerance, turn off Remove background, or undo an eraser stroke.');
    }

    var indexed;
    if (payload.mode === 'mono') {
      var threshold = Math.max(0, Math.min(255, Number(payload.threshold) || 128));
      indexed = buildMonoRanks(data, w, h, threshold, !!payload.invertMono);
    } else {
      // Pick the palette from the unblurred image. Smoothing runs on the
      // traced contour points, so it can never invent extra colours.
      // An explicit palette (from the AI plan) takes priority when valid.
      var fixedPalette = parseHexPalette(payload.palette);
      if (fixedPalette.length >= 2) {
        indexed = buildFixedPaletteRanks(data, w, h, fixedPalette);
      } else {
        indexed = buildColorRanks(data, w, h, payload.colors || 16, opaque, payload.paletteRadius);
      }
    }

    // Drop specks and pin-holes. Lower Detail settings drop larger fragments,
    // matching the idea that lower detail means less noise in a smaller file.
    // An explicit payload.speckle overrides the derived default.
    var minArea;
    if (payload.speckle !== undefined && payload.speckle !== null && isFinite(Number(payload.speckle))) {
      var sp = Number(payload.speckle);
      minArea = sp <= 0 ? 0 : Math.max(2, Math.round(sp));
    } else {
      minArea = Math.max(2, Math.round((Number(payload.pathomit) || 6) * 2));
    }
    despeckleRanks(indexed.ranks, w, h, minArea);

    var result = traceLayers(indexed.ranks, w, h, indexed.palette, payload, outW, outH, nt);
    result.detectedBg = detectedBg;
    result.bgRemovedPixels = bgRemovedPixels;
    result.workingWidth = w;
    result.workingHeight = h;
    result.ms = Math.round(now() - started);
    return result;
  }

  /* ---------------------------------------------------------------
   * Pure SVG post-processing & inspection helpers.
   * Used by the Layers panel and the Review & Export sheet.
   * ------------------------------------------------------------- */
  function normalizeHex(color) {
    var h = String(color || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(h)) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return '#' + h.toLowerCase();
  }

  function parseSvgParts(svg) {
    var src = String(svg || '');
    var openMatch = src.match(/<svg\b([^>]*)>/i);
    var attrs = openMatch ? openMatch[1] : '';
    function attrVal(name) {
      var m = attrs.match(new RegExp('\\b' + name + '="([^"]*)"', 'i'));
      return m ? m[1] : '';
    }
    var paths = [];
    var pathRe = /<path\b([^>]*)\/>/gi;
    var pm;
    while ((pm = pathRe.exec(src)) !== null) {
      var pa = pm[1];
      var fm = pa.match(/\bfill="([^"]*)"/i);
      var dm = pa.match(/\bd="([^"]*)"/i);
      if (dm) {
        paths.push({ fill: fm ? fm[1] : '#000000', d: dm[1] });
      }
    }
    return {
      width: attrVal('width'),
      height: attrVal('height'),
      viewBox: attrVal('viewBox'),
      paths: paths
    };
  }

  function roundPathD(d, precision) {
    var p = precision === 0 ? 0 : precision === 2 ? 2 : 1;
    var factor = Math.pow(10, p);
    return String(d || '').replace(/-?\d+(?:\.\d+)?/g, function (num) {
      var n = Math.round(Number(num) * factor) / factor;
      if (n === 0 || !isFinite(n)) return '0';
      return p === 0 ? String(Math.round(n)) : String(n);
    });
  }

  function transformSvg(rawSvg, options) {
    var opts = options || {};
    var parsed = parseSvgParts(rawSvg);
    var hidden = new Set();
    if (opts.hiddenLayers) {
      if (typeof opts.hiddenLayers.forEach === 'function') {
        opts.hiddenLayers.forEach(function (idx) { hidden.add(Number(idx)); });
      }
    }
    var overrides = opts.colorOverrides || {};
    var precision = opts.precision === 0 ? 0 : opts.precision === 2 ? 2 : 1;
    var responsive = !!opts.responsive;
    var minify = !!opts.minify;
    var backdrop = opts.backdrop && opts.backdrop !== 'none' ? normalizeHex(opts.backdrop) : null;
    var outline = !!opts.outline; // preview-only helper

    var vb = parsed.viewBox || ('0 0 ' + (parsed.width || 100) + ' ' + (parsed.height || 100));
    var vbParts = vb.trim().split(/[\s,]+/).map(Number);
    var vbX = isFinite(vbParts[0]) ? vbParts[0] : 0;
    var vbY = isFinite(vbParts[1]) ? vbParts[1] : 0;
    var vbW = isFinite(vbParts[2]) && vbParts[2] > 0 ? vbParts[2] : (Number(parsed.width) || 100);
    var vbH = isFinite(vbParts[3]) && vbParts[3] > 0 ? vbParts[3] : (Number(parsed.height) || 100);

    var openAttrs = ['xmlns="http://www.w3.org/2000/svg"'];
    if (!responsive && parsed.width && parsed.height) {
      openAttrs.push('width="' + parsed.width + '"');
      openAttrs.push('height="' + parsed.height + '"');
    }
    openAttrs.push('viewBox="' + vb + '"');
    openAttrs.push('role="img"');

    var children = [];
    if (backdrop) {
      children.push('<rect x="' + vbX + '" y="' + vbY + '" width="' + vbW + '" height="' + vbH + '" fill="' + backdrop + '"/>');
    }
    var highlightIdx = (opts.highlightLayer !== undefined && opts.highlightLayer !== null) ? Number(opts.highlightLayer) : -1;
    if (hidden.has(highlightIdx)) highlightIdx = -1;
    var outlineDark = !!opts.outlineDark;
    function hexLum(h) {
      var n = normalizeHex(h);
      if (!n) return 0;
      var r = parseInt(n.slice(1, 3), 16), g = parseInt(n.slice(3, 5), 16), b = parseInt(n.slice(5, 7), 16);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    for (var i = 0; i < parsed.paths.length; i++) {
      if (hidden.has(i)) continue;
      var orig = parsed.paths[i];
      var fill = normalizeHex(overrides[i]) || normalizeHex(orig.fill) || orig.fill;
      var d = (precision === 1) ? orig.d : roundPathD(orig.d, precision);
      var extra = '';
      if (highlightIdx >= 0 && highlightIdx !== i) extra += ' opacity="0.18"';
      if (outline) {
        var stroke = fill;
        var lum = hexLum(fill);
        if (!outlineDark && lum > 0.72) stroke = '#2f45e0';
        else if (outlineDark && lum < 0.25) stroke = '#7f93ff';
        extra += ' fill="none" stroke="' + stroke + '" stroke-width="' + Math.max(1.2, Math.round(Math.max(vbW, vbH) / 360) * 10) / 10 + '"';
        children.push('<path data-layer="' + i + '" d="' + d + '"' + extra + '/>');
      } else {
        children.push('<path fill="' + fill + '" d="' + d + '"' + extra + '/>');
      }
    }

    var nl = minify ? '' : '\n';
    var indent = minify ? '' : '  ';
    if (!children.length) {
      return '<svg ' + openAttrs.join(' ') + '></svg>' + (minify ? '' : '\n');
    }
    return '<svg ' + openAttrs.join(' ') + '>' + nl +
      children.map(function (c) { return indent + c; }).join(nl) +
      nl + '</svg>' + (minify ? '' : '\n');
  }

  function utf8ByteLength(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
    if (typeof Buffer !== 'undefined') return Buffer.byteLength(str, 'utf8');
    return String(str).length;
  }

  function measureSvg(svgString) {
    var src = String(svgString || '');
    var parsed = parseSvgParts(src);
    var shapes = 0;
    var segments = 0;
    var colors = [];
    var seen = new Set();
    for (var i = 0; i < parsed.paths.length; i++) {
      var p = parsed.paths[i];
      var mCount = (p.d.match(/M/g) || []).length;
      // Only count outer shapes approximately as M commands? Use segments accurately
      // and keep layerStats for exact outer shape counts when available.
      shapes += mCount;
      segments += (p.d.match(/[MLQ]/g) || []).length;
      var norm = normalizeHex(p.fill) || p.fill;
      if (!seen.has(norm)) { seen.add(norm); colors.push(norm); }
    }
    return {
      bytes: utf8ByteLength(src),
      layers: parsed.paths.length,
      colors: colors.length,
      palette: colors,
      subpaths: shapes,
      segments: segments,
      width: parsed.width,
      height: parsed.height,
      viewBox: parsed.viewBox
    };
  }

  return {
    trace: trace,
    svgUtils: {
      normalizeHex: normalizeHex,
      parseSvgParts: parseSvgParts,
      roundPathD: roundPathD,
      transformSvg: transformSvg,
      measureSvg: measureSvg
    },
    // Exported for focused tests.
    _internals: {
      normalizeAlpha: normalizeAlpha,
      eraseStrokes: eraseStrokes,
      removeEdgeBackground: removeEdgeBackground,
      removeSeededRegions: removeSeededRegions,
      dominantBorderColor: dominantBorderColor,
      buildColorRanks: buildColorRanks,
      assignRanksToPalette: assignRanksToPalette,
      despeckleRanks: despeckleRanks,
      buildMonoRanks: buildMonoRanks,
      smoothInodes: smoothInodes,
      parseHexPalette: parseHexPalette,
      buildFixedPaletteRanks: buildFixedPaletteRanks
    }
  };
});
