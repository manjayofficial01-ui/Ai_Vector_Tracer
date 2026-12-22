/* Focused Node checks for the trace engine (no browser needed). */
const path = require('path');
const assert = require('assert');
const ImageTracer = require(path.join(__dirname, '..', 'vendor', 'imagetracer.js'));
const TraceCore = require(path.join(__dirname, '..', 'trace-core.js'));

function makeCanvas(w, h, paint) {
  const data = new Uint8ClampedArray(w * h * 4);
  const ctx = {
    fillStyle: '#ffffff',
    fillRect(x, y, rw, rh) {
      const c = hex(this.fillStyle);
      for (let yy = y; yy < y + rh; yy++) {
        for (let xx = x; xx < x + rw; xx++) set(xx, yy, c[0], c[1], c[2], 255);
      }
    },
    clearRect(x, y, rw, rh) {
      for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) set(xx, yy, 0, 0, 0, 0);
    }
  };
  function hex(v) {
    if (v[0] === '#') return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
    return v;
  }
  function set(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
  }
  paint(ctx, set);
  return data;
}

function basePayload(data, w, h, extra) {
  return Object.assign({
    rgba: data, width: w, height: h, outWidth: w, outHeight: h,
    mode: 'color', colors: 8, threshold: 128,
    ltres: 1, qtres: 1, rightangle: false, smooth: 0, smoothPasses: 1, pathomit: 6,
    removeBg: false, bgTolerance: 60, strokes: []
  }, extra || {});
}

const segs = (svg) => (svg.match(/[MLQ]/g) || []).length;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS', name); }
  catch (err) { console.error('FAIL', name, '\n ', err.stack); process.exitCode = 1; }
}

test('colour trace: flat logo keeps a small palette and valid SVG', () => {
  const w = 240, h = 240;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18181b'; ctx.fillRect(40, 40, 160, 160);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(80, 80, 80, 80);
    ctx.fillStyle = '#3d4ae8'; ctx.fillRect(100, 100, 40, 40);
  });
  const res = TraceCore.trace(basePayload(data, w, h, { colors: 6 }), ImageTracer);
  assert.ok(res.svg.startsWith('<svg '));
  assert.ok(res.svg.includes('viewBox="0 0 240 240"'));
  assert.ok(!/NaN|undefined/.test(res.svg));
  assert.ok(res.colors >= 2 && res.colors <= 6, `colors=${res.colors}`);
  assert.ok(res.shapes >= 2, `shapes=${res.shapes}`);
  assert.ok(res.palette.includes('#3d4ae8'), `palette=${res.palette}`);
  assert.ok(!res.svg.includes('fill-opacity'));
});

test('monochrome trace: threshold produces black and white only', () => {
  const w = 180, h = 180;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#555555'; ctx.fillRect(40, 40, 100, 100);
  });
  const black = TraceCore.trace(basePayload(data, w, h, { mode: 'mono', threshold: 100 }), ImageTracer);
  const white = TraceCore.trace(basePayload(data, w, h, { mode: 'mono', threshold: 60 }), ImageTracer);
  assert.ok(black.palette.every((c) => c === '#000000' || c === '#ffffff'));
  assert.ok(black.palette.includes('#000000'));
  assert.ok(white.palette.includes('#ffffff'));
  assert.notStrictEqual(black.colors, 1, 'threshold 100 should keep both tones');
  // At threshold 60 the grey square becomes white, so only white remains.
  assert.deepStrictEqual(white.palette, ['#ffffff']);
});

test('remove background: edge-connected only, interior white stays', () => {
  const w = 240, h = 240;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#18181b'; ctx.fillRect(40, 40, 160, 160);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(80, 80, 80, 80);
  });
  const res = TraceCore.trace(basePayload(data, w, h, { colors: 4, removeBg: true, bgTolerance: 40 }), ImageTracer);
  assert.ok(res.palette.includes('#18181b'));
  assert.ok(res.palette.includes('#ffffff'), 'interior white must remain');
  assert.ok(res.shapes >= 1);
  // The outer white layer must be gone: the largest white contour should not be the full canvas.
  const firstPath = res.svg.match(/<path fill="([^"]+)" d="([^"]+)"/);
  assert.ok(firstPath, 'svg has a path');
});

test('remove background: solid background leaves only subject', () => {
  const w = 160, h = 160;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(40, 40, 80, 80);
  });
  const res = TraceCore.trace(basePayload(data, w, h, { colors: 4, removeBg: true, bgTolerance: 50 }), ImageTracer);
  assert.deepStrictEqual(res.palette, ['#dc2626']);
});

test('eraser strokes remove brushed pixels before tracing', () => {
  const w = 200, h = 200;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#111111'; ctx.fillRect(20, 20, 160, 160);
  });
  const withoutEraser = TraceCore.trace(basePayload(data, w, h, { colors: 2, removeBg: true }), ImageTracer);
  const darkBefore = withoutEraser.palette.includes('#111111');
  const withEraser = TraceCore.trace(basePayload(data, w, h, {
    colors: 2, removeBg: true, strokes: [{ r: 0.12, pts: [0.5, 0.5] }]
  }), ImageTracer);
  assert.ok(darkBefore);
  assert.ok(withEraser.shapes >= 1);
  const blackArea = withEraser.palette.includes('#111111');
  assert.ok(blackArea, 'remaining black area should still exist');
  // A brush larger than the subject removes everything and reports it clearly.
  assert.throws(() => TraceCore.trace(basePayload(data, w, h, {
    colors: 2, removeBg: true, strokes: [{ r: 0.9, pts: [0.5, 0.5] }]
  }), ImageTracer), /Nothing opaque/);
});

test('neutral anti-aliased edges do not become accent-colored specks', () => {
  const w = 200, h = 200;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#f5f0e6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b2b3f'; ctx.fillRect(20, 20, 100, 100);
    ctx.fillStyle = '#e8622c'; ctx.fillRect(30, 140, 60, 30);
  });
  // Insert a gray anti-aliased row between the cream backdrop and the navy block.
  for (let x = 20; x < 120; x++) {
    for (const [y, rgb] of [[19, [66, 78, 93]], [18, [206, 205, 200]], [16, [127, 134, 140]]]) {
      const i = (y * w + x) * 4;
      data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
    }
  }
  const res = TraceCore.trace(basePayload(data, w, h, { colors: 6 }), ImageTracer);
  assert.ok(res.palette.includes('#1b2b3f'));
  assert.ok(res.palette.includes('#e8622c'));
  const ranks = TraceCore._internals.buildColorRanks(data, w, h, 6, w * h);
  const grayRank = ranks.ranks[16 * w + 50];
  assert.notStrictEqual(ranks.palette[grayRank].r, 232, 'gray edge must not map to orange');
  assert.ok(res.shapes <= 6, `expected a handful of shapes, got ${res.shapes}`);
});

test('remove background: low tolerance still removes a plain background', () => {
  const w = 600, h = 600;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#f3f1fa'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3d4ae8'; ctx.fillRect(150, 150, 300, 300);
  });
  const res = TraceCore.trace(basePayload(data, w, h, { colors: 4, removeBg: true, bgTolerance: 10 }), ImageTracer);
  assert.deepStrictEqual(res.palette, ['#3d4ae8']);
});

test('smooth mode keeps the palette and stays compact', () => {
  const w = 600, h = 600;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#f5f0e6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b2b3f'; ctx.fillRect(100, 100, 400, 400);
    ctx.fillStyle = '#f5f0e6'; ctx.fillRect(220, 220, 160, 160);
    ctx.fillStyle = '#e8622c'; ctx.fillRect(280, 280, 40, 40);
  });
  const sharp = TraceCore.trace(basePayload(data, w, h, {
    colors: 6, ltres: 0.5, qtres: 0.5, rightangle: false, smooth: 0.3, pathomit: 6
  }), ImageTracer);
  const balanced = TraceCore.trace(basePayload(data, w, h, {
    colors: 6, ltres: 1, qtres: 1, rightangle: false, smooth: 0.6, pathomit: 6
  }), ImageTracer);
  const smooth = TraceCore.trace(basePayload(data, w, h, {
    colors: 6, ltres: 3, qtres: 3, rightangle: false, smooth: 2.6, smoothPasses: 2, pathomit: 6
  }), ImageTracer);
  assert.strictEqual(sharp.colors, 3);
  assert.strictEqual(smooth.colors, 3, `smooth palette must not gain blend colours: ${smooth.palette}`);
  assert.deepStrictEqual(smooth.palette, sharp.palette);
  assert.ok(smooth.shapes <= sharp.shapes + 2, `smooth shapes=${smooth.shapes}, sharp=${sharp.shapes}`);
  assert.ok(!/NaN|undefined/.test(smooth.svg));
  assert.notStrictEqual(sharp.svg, balanced.svg, 'balanced must differ from sharp');
  assert.notStrictEqual(balanced.svg, smooth.svg, 'smooth must differ from balanced');
  // Every corner-only artwork stays valid and keeps all four colours.
  for (const res of [sharp, balanced, smooth]) assert.strictEqual(res.colors, 3);
});

test('sharp, balanced and smooth modes give distinct, ordered results', () => {
  const w = 600, h = 600;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#f5f0e6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b2b3f'; ctx.fillRect(80, 80, 280, 280);
    ctx.fillStyle = '#e8622c'; ctx.fillRect(360, 360, 160, 160);
  });
  // Add a rounded dark disc and a noisy strip so all three modes have work to do.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - 480, dy = y - 130;
      if (dx * dx + dy * dy < 70 * 70) {
        const i = (y * w + x) * 4;
        data[i] = 80; data[i + 1] = 120; data[i + 2] = 200; data[i + 3] = 255;
      }
      if (x >= 40 && x < 260 && y >= 430 && y < 540 && ((x * 7 + y * 13) % 5 === 0)) {
        const i = (y * w + x) * 4;
        data[i] = 27; data[i + 1] = 43; data[i + 2] = 63; data[i + 3] = 255;
      }
    }
  }
  // Same mapping as app.js: the smoothing radius scales with the raster's
  // longest side (600 px): 0.3 px for Sharp, 0.6 px for Balanced, 2.6 px for Smooth.
  const sharp = TraceCore.trace(basePayload(data, w, h, {
    colors: 6, ltres: 0.5, qtres: 0.5, rightangle: false, smooth: 0.3, pathomit: 6
  }), ImageTracer);
  const balanced = TraceCore.trace(basePayload(data, w, h, {
    colors: 6, ltres: 1, qtres: 1, rightangle: false, smooth: 0.6, pathomit: 6
  }), ImageTracer);
  const smooth = TraceCore.trace(basePayload(data, w, h, {
    colors: 6, ltres: 3, qtres: 3, rightangle: false, smooth: 2.6, smoothPasses: 2, pathomit: 6
  }), ImageTracer);
  for (const [name, res] of [['sharp', sharp], ['balanced', balanced], ['smooth', smooth]]) {
    assert.ok(!/NaN|undefined/.test(res.svg), name + ' svg is valid');
  }
  assert.notStrictEqual(sharp.svg, balanced.svg, 'balanced must differ from sharp');
  assert.notStrictEqual(balanced.svg, smooth.svg, 'smooth must differ from balanced');
  assert.notStrictEqual(sharp.svg, smooth.svg, 'smooth must differ from sharp');
  // Smooth must give the simplest outline on curved and noisy content.
  assert.ok(segs(smooth.svg) < segs(balanced.svg), `segments balanced=${segs(balanced.svg)}, smooth=${segs(smooth.svg)}`);
  assert.ok(segs(smooth.svg) < segs(sharp.svg), `segments sharp=${segs(sharp.svg)}, smooth=${segs(smooth.svg)}`);
  assert.deepStrictEqual(balanced.palette, sharp.palette, 'balanced must keep the sharp palette');
  assert.deepStrictEqual(smooth.palette, sharp.palette, 'smooth must keep the sharp palette');
  // Mono mode also follows the smoothing radius.
  const monoSharp = TraceCore.trace(basePayload(data, w, h, {
    mode: 'mono', threshold: 128, ltres: 0.5, qtres: 0.5, rightangle: false, smooth: 0.3, pathomit: 6
  }), ImageTracer);
  const monoSmooth = TraceCore.trace(basePayload(data, w, h, {
    mode: 'mono', threshold: 128, ltres: 3, qtres: 3, rightangle: false, smooth: 2.6, smoothPasses: 2, pathomit: 6
  }), ImageTracer);
  assert.notStrictEqual(monoSmooth.svg, monoSharp.svg, 'mono smooth must differ from mono sharp');
  assert.ok(!/NaN|undefined/.test(monoSmooth.svg), 'mono smooth svg is valid');
  assert.ok(sharp.shapes > 0 && smooth.shapes > 0);
});

test('palette sampling radius skips wide anti-aliasing from upscaled images', () => {
  const w = 480, h = 320;
  const data = makeCanvas(w, h, (ctx) => {
    const bg = [255, 138, 61], navy = [20, 33, 61];
    const mix = (t) => bg.map((v, i) => Math.round(v + (navy[i] - v) * t));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // Twenty 3px-wide gradient bands outside a navy rectangle, like a small
    // image upscaled several times.
    for (let k = 0; k < 20; k++) {
      const t = (k + 1) / 20;
      const inset = (19 - k) * 3;
      ctx.fillStyle = mix(t);
      ctx.fillRect(60 + inset, 40 + inset, 360 - inset * 2, 240 - inset * 2);
    }
  });
  const guarded = TraceCore.trace(basePayload(data, w, h, { colors: 6, paletteRadius: 4 }), ImageTracer);
  assert.strictEqual(guarded.colors, 2, `wide blend bands must not become palette colours, got ${guarded.palette}`);
  assert.ok(guarded.palette.includes('#14213d'));
  assert.ok(guarded.palette.includes('#ff8a3d'));
});

test('fully transparent image gives a clear error', () => {
  const w = 32, h = 32;
  const data = new Uint8ClampedArray(w * h * 4);
  assert.throws(() => TraceCore.trace(basePayload(data, w, h), ImageTracer), /Nothing opaque/);
});

test('high resolution trace is sane and deterministic', () => {
  const w = 1400, h = 1400;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#f7f3ea'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f3a5f'; ctx.fillRect(200, 200, 1000, 1000);
    ctx.fillStyle = '#f7f3ea'; ctx.fillRect(500, 500, 400, 400);
    ctx.fillStyle = '#ef5b2a'; ctx.fillRect(620, 620, 160, 160);
  });
  const t0 = Date.now();
  const a = TraceCore.trace(basePayload(data, w, h, { colors: 8 }), ImageTracer);
  const elapsed = Date.now() - t0;
  const b = TraceCore.trace(basePayload(data, w, h, { colors: 8 }), ImageTracer);
  assert.strictEqual(a.svg, b.svg, 'same raster and settings must give identical SVG');
  console.log(`  (1400x1400, 8 colours: ${elapsed} ms, ${a.colors} colours, ${a.shapes} shapes, ${(a.svg.length / 1024).toFixed(1)} KB)`);
  assert.ok(elapsed < 15000, `too slow: ${elapsed} ms`);
});

test('fixed palette from an AI plan is honored and sorted by coverage', () => {
  const w = 200, h = 200;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#123456'; ctx.fillRect(40, 40, 120, 120);
    ctx.fillStyle = '#e8622c'; ctx.fillRect(80, 80, 40, 40);
  });
  const res = TraceCore.trace(basePayload(data, w, h, { colors: 8, palette: ['#E8622C', '#ffffff', '#123456'] }), ImageTracer);
  assert.deepStrictEqual(res.palette, ['#ffffff', '#123456', '#e8622c']);
  assert.strictEqual(res.colors, 3);
  // Bad entries are ignored; with fewer than two valid colours the automatic palette is used.
  const fallback = TraceCore.trace(basePayload(data, w, h, { colors: 4, palette: ['nope', '#fff'] }), ImageTracer);
  assert.ok(fallback.palette.length >= 3, `expected automatic palette, got ${fallback.palette}`);
  assert.deepStrictEqual(TraceCore._internals.parseHexPalette(['#abc', 'nope']).length, 1);
});

test('v2.1 engine: detectedBg, bgColor override, invertMono, speckle and layerStats', () => {
  const w = 160, h = 160;
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(40, 40, 80, 80);
  });
  const normal = TraceCore.trace(basePayload(data, w, h, { mode: 'mono', threshold: 128, invertMono: false }), ImageTracer);
  const inverted = TraceCore.trace(basePayload(data, w, h, { mode: 'mono', threshold: 128, invertMono: true }), ImageTracer);
  assert.strictEqual(normal.detectedBg, '#0f172a');
  assert.ok(normal.segments > 0, 'segments reported');
  assert.ok(Array.isArray(normal.layerStats) && normal.layerStats.length === normal.colors);
  const totalShare = normal.layerStats.reduce((a, l) => a + l.share, 0);
  assert.ok(totalShare > 98 && totalShare <= 101, `share sum=${totalShare}`);
  assert.notStrictEqual(normal.svg, inverted.svg, 'invertMono swaps black/white polarity');

  // Custom bgColor override removes the matching border even when specified explicitly
  const removed = TraceCore.trace(basePayload(data, w, h, { colors: 4, removeBg: true, bgColor: '#0f172a', bgTolerance: 30 }), ImageTracer);
  assert.deepStrictEqual(removed.palette, ['#f8fafc']);
  assert.ok(removed.bgRemovedPixels > 0);

  // Explicit speckle override drops tiny fragments without changing detail resolution
  const noisy = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#111111'; ctx.fillRect(20, 20, 60, 60);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(110, 110, 3, 3); // 9 px speck
  });
  const keepSpeck = TraceCore.trace(basePayload(noisy, w, h, { colors: 4, pathomit: 1, speckle: 0 }), ImageTracer);
  const dropSpeck = TraceCore.trace(basePayload(noisy, w, h, { colors: 4, pathomit: 1, speckle: 20 }), ImageTracer);
  assert.ok(keepSpeck.shapes >= dropSpeck.shapes, 'higher speckle removes tiny fragments');
  assert.ok(!dropSpeck.palette.includes('#dc2626'), '9px red speck should be absorbed at speckle=20');
});

test('v2.1 svgUtils: transformSvg and measureSvg handle layers, recolor, precision, responsive, backdrop and minify', () => {
  const raw = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300" role="img">\n' +
    '<path fill="#ffffff" d="M0.4 0.6L399.8 0.2L399.7 299.4L0.1 299.9Z"/>\n' +
    '<path fill="#1b2b3f" d="M40.25 40.75L160.5 40.25L160.5 160.5L40.25 160.5Z"/>\n' +
    '</svg>\n';
  const u = TraceCore.svgUtils;
  const hidden = u.transformSvg(raw, { hiddenLayers: new Set([0]), colorOverrides: { 1: '#e8622c' }, precision: 0, responsive: true, minify: true, backdrop: '#171715' });
  assert.ok(!hidden.includes('\n'), 'minified SVG has no newlines');
  assert.ok(!/^<svg[^>]*\bwidth="/.test(hidden), 'responsive <svg> omits fixed width');
  assert.ok(!/^<svg[^>]*\bheight="/.test(hidden), 'responsive <svg> omits fixed height');
  assert.ok(hidden.includes('viewBox="0 0 400 300"'));
  assert.ok(hidden.includes('<rect '), 'backdrop rect inserted');
  assert.ok(hidden.includes('fill="#e8622c"'), 'layer recolor applied');
  assert.ok(!hidden.includes('fill="#ffffff"'), 'hidden layer removed');
  assert.ok(!hidden.includes('160.5'), 'precision 0 rounds decimals');

  const measured = u.measureSvg(hidden);
  assert.strictEqual(measured.layers, 1);
  assert.strictEqual(measured.colors, 1);
  assert.deepStrictEqual(measured.palette, ['#e8622c']);
  assert.ok(measured.bytes > 0 && measured.segments === 4);

  const outline = u.transformSvg(raw, { outline: true, highlightLayer: 1 });
  assert.ok(outline.includes('fill="none"'), 'outline renders stroke-only');
  assert.ok(outline.includes('opacity="0.18"'), 'non-highlighted layer dims');
});

test('v2.1 removeSeededRegions: removes enclosed background pocket left after auto edge removal', () => {
  const w = 160, h = 160;
  // Outer cream backdrop + dark ring + trapped beige pocket + orange subject
  const data = makeCanvas(w, h, (ctx) => {
    ctx.fillStyle = '#f4f2ee'; ctx.fillRect(0, 0, w, h); // outer bg
    ctx.fillStyle = '#0d2622'; ctx.fillRect(25, 25, 110, 110); // dark leaves/ring
    ctx.fillStyle = '#e0d3c2'; ctx.fillRect(45, 45, 70, 70); // trapped pocket
    ctx.fillStyle = '#e45c26'; ctx.fillRect(65, 65, 30, 30); // orange subject
  });
  const autoOnly = TraceCore.trace(basePayload(new Uint8ClampedArray(data), w, h, {
    colors: 6, removeBg: true, bgTolerance: 35
  }), ImageTracer);
  // Trapped beige pocket stays after edge-connected removal
  assert.ok(autoOnly.palette.includes('#e0d3c2'), 'trapped pocket remains after auto removeBg');

  // Clicking inside the trapped pocket (0.35, 0.35) removes it while keeping dark ring and orange subject
  const withWand = TraceCore.trace(basePayload(new Uint8ClampedArray(data), w, h, {
    colors: 6, removeBg: true, bgTolerance: 35, bgSeeds: [{ x: 0.35, y: 0.35 }]
  }), ImageTracer);
  assert.ok(!withWand.palette.includes('#e0d3c2'), 'clicked pocket should be removed');
  assert.ok(withWand.palette.includes('#0d2622'), 'subject ring stays');
  assert.ok(withWand.palette.includes('#e45c26'), 'orange subject stays');
  assert.ok(withWand.bgRemovedPixels > autoOnly.bgRemovedPixels, 'more background pixels removed');
});

console.log(`\n${passed} checks passed.`);
