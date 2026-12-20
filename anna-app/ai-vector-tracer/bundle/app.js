/* ============================================================
   AI Vector Tracer v2.0 UI controller
   ============================================================ */
(() => {
  'use strict';

  /* ---------- Constants ---------- */
  const DETAILS = {
    low:    { edge: 500,  omit: 24 },
    medium: { edge: 900,  omit: 12 },
    high:   { edge: 1400, omit: 6 },
    max:    { edge: 2000, omit: 2 }
  };
  // Smoothness works on the traced contour points, before curve fitting.
  // smoothScale is the smoothing radius as a share of the working raster's
  // longest side, so the look stays the same at every Detail level. ImageTracer
  // line/curve tolerances (ltres/qtres) then set how tightly curves are fitted.
  // Sharp keeps corners crisp (smallest radius, tightest fit), Balanced
  // rounds tiny steps, Smooth rounds corners and fits fewer, longer curves.
  // Each step must change the SVG.
  const SMOOTHS = {
    sharp:    { ltres: 0.5, qtres: 0.5, rightangle: false, smoothScale: 0.8 / 1400, smoothPasses: 1 },
    balanced: { ltres: 1,   qtres: 1,   rightangle: false, smoothScale: 1.5 / 1400, smoothPasses: 1 },
    smooth:   { ltres: 3,   qtres: 3,   rightangle: false, smoothScale: 6 / 1400,   smoothPasses: 2 }
  };
  const SMOOTH_HINTS = {
    sharp: 'Keeps corners crisp and fits edges tightly. Best for logos, type and icons.',
    balanced: 'Light smoothing that rounds small steps but keeps corners clear. Good for most pictures.',
    smooth: 'Rounds corners and fits fewer, flowing curves. Best for drawings, photos and rough scans.'
  };
  const PRESETS = {
    logo:         { mode: 'color', colors: 6,  threshold: 128, detail: 'high',   smooth: 'sharp',    removeBg: true,  bgTolerance: 60 },
    illustration: { mode: 'color', colors: 16, threshold: 128, detail: 'high',   smooth: 'balanced', removeBg: false, bgTolerance: 60 },
    photo:        { mode: 'color', colors: 24, threshold: 128, detail: 'medium', smooth: 'smooth',   removeBg: false, bgTolerance: 60 },
    sketch:       { mode: 'mono',  colors: 8,  threshold: 140, detail: 'high',   smooth: 'balanced', removeBg: true,  bgTolerance: 90 }
  };
  const SAMPLE_PRESETS = { logo: 'logo', icon: 'logo', art: 'illustration', sketch: 'sketch' };
  const DEFAULTS = {
    preset: 'custom', mode: 'color', colors: 8, threshold: 128,
    detail: 'high', smooth: 'balanced', removeBg: false, bgTolerance: 60
  };
  const MAX_FILE_BYTES = 25 * 1024 * 1024;
  const MAX_PIXELS = 60 * 1000 * 1000;
  const VIEWS = ['vector', 'original', 'compare'];
  const MIN_ZOOM = 0.3;
  const MAX_ZOOM = 8;

  /* ---------- DOM ---------- */
  const $ = (id) => document.getElementById(id);
  const els = {
    brandHome: $('brandHome'),
    fileChip: $('fileChip'),
    fileName: $('fileName'),
    newImageBtn: $('newImageBtn'),
    privacyPill: $('privacyPill'),
    privacyPillText: $('privacyPillText'),
    dropzone: $('dropzone'),
    fileInput: $('fileInput'),
    workspace: $('workspace'),
    previewWrap: $('previewWrap'),
    stage: $('stage'),
    originalImg: $('originalImg'),
    vectorLayer: $('vectorLayer'),
    eraseOverlay: $('eraseOverlay'),
    compareDivider: $('compareDivider'),
    canvasTools: $('canvasTools'),
    toolHand: $('toolHand'),
    toolErase: $('toolErase'),
    eraserOptions: $('eraserOptions'),
    brushSlider: $('brushSlider'),
    brushVal: $('brushVal'),
    undoEraseBtn: $('undoEraseBtn'),
    clearEraseBtn: $('clearEraseBtn'),
    eraseCursor: $('eraseCursor'),
    previewMessage: $('previewMessage'),
    previewMessageTitle: $('previewMessageTitle'),
    previewMessageText: $('previewMessageText'),
    loadingOverlay: $('loadingOverlay'),
    loadingText: $('loadingText'),
    zoomOut: $('zoomOut'),
    zoomIn: $('zoomIn'),
    zoomLevel: $('zoomLevel'),
    zoomFit: $('zoomFit'),
    presetSelect: $('presetSelect'),
    colorsField: $('colorsField'),
    colorsSlider: $('colorsSlider'),
    colorsNumber: $('colorsNumber'),
    aiPaletteNote: $('aiPaletteNote'),
    aiPaletteSwatches: $('aiPaletteSwatches'),
    clearPaletteBtn: $('clearPaletteBtn'),
    thresholdField: $('thresholdField'),
    thresholdSlider: $('thresholdSlider'),
    thresholdVal: $('thresholdVal'),
    modeHint: $('modeHint'),
    smoothHint: $('smoothHint'),
    removeBg: $('removeBg'),
    toleranceField: $('toleranceField'),
    toleranceSlider: $('toleranceSlider'),
    toleranceVal: $('toleranceVal'),
    exportSvgBtn: $('exportSvgBtn'),
    exportPdfBtn: $('exportPdfBtn'),
    sizeWarning: $('sizeWarning'),
    statColors: $('statColors'),
    statShapes: $('statShapes'),
    statSize: $('statSize'),
    statTime: $('statTime'),
    toastContainer: $('toastContainer'),
    aiToggle: $('aiToggle'),
    aiToggleState: $('aiToggleState'),
    aiPanel: $('aiPanel'),
    aiStatusText: $('aiStatusText'),
    aiCloseBtn: $('aiCloseBtn'),
    aiPrivacyNote: $('aiPrivacyNote'),
    aiProvider: $('aiProvider'),
    aiBaseUrl: $('aiBaseUrl'),
    aiApiKey: $('aiApiKey'),
    aiKeyToggle: $('aiKeyToggle'),
    aiModel: $('aiModel'),
    aiModelList: $('aiModelList'),
    aiFetchModels: $('aiFetchModels'),
    aiModelsHint: $('aiModelsHint'),
    aiSmartContext: $('aiSmartContext'),
    aiJsonMode: $('aiJsonMode'),
    aiCurlInput: $('aiCurlInput'),
    aiCurlApply: $('aiCurlApply'),
    aiCurlHint: $('aiCurlHint'),
    aiRunBtn: $('aiRunBtn'),
    aiRunLabel: $('aiRunLabel'),
    aiCancelBtn: $('aiCancelBtn'),
    aiSendNote: $('aiSendNote'),
    aiResult: $('aiResult')
  };
  const viewTabs = Array.from(document.querySelectorAll('.view-tab'));

  /* ---------- State ---------- */
  const state = {
    settings: Object.assign({}, DEFAULTS),
    source: null,
    releaseSource: null,
    file: null,
    fileName: 'vector-artwork',
    originalUrl: '',
    imageW: 0,
    imageH: 0,
    fitW: 0,
    fitH: 0,
    result: null,
    svgElement: null,
    svgBytes: 0,
    strokes: [],
    liveStroke: null,
    erasing: false,
    brush: 24,
    view: 'vector',
    zoom: 1,
    panX: 0,
    panY: 0,
    comparePos: 50,
    gesture: null,
    pointerX: undefined,
    pointerY: undefined,
    busy: false,
    queued: false,
    exporting: false,
    jobSeq: 0,
    loadSeq: 0,
    paletteOverride: null,
    ai: { config: null, models: [], result: null, busy: false, abort: null }
  };

  let traceTimer = 0;
  let loadingDelay = 0;
  let overlayOwner = null;
  let dragDepth = 0;
  let dividerPointer = null;

  /* ---------- Small utilities ---------- */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function markCustom() {
    if (state.settings.preset !== 'custom') {
      state.settings.preset = 'custom';
      els.presetSelect.value = 'custom';
    }
  }

  function baseName(name) {
    const base = String(name || '').replace(/\.[^.]+$/, '').trim();
    const safe = base.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
    return safe || 'vector-artwork';
  }

  function formatBytes(bytes) {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + ' MB';
    return Math.max(0.1, bytes / 1024).toFixed(1) + ' KB';
  }

  function showToast(message, type = 'info', duration) {
    const toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    while (els.toastContainer.children.length > 3) {
      els.toastContainer.firstElementChild.remove();
    }
    const ms = duration || (type === 'error' ? 5200 : 3200);
    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 220);
    }, ms);
  }

  /* ---------- Loading overlay ---------- */
  function showOverlay(text, owner) {
    if (overlayOwner && overlayOwner !== owner) return;
    overlayOwner = owner;
    els.loadingText.textContent = text;
    els.loadingOverlay.classList.add('active');
  }
  function hideOverlay(owner) {
    if (owner && overlayOwner !== owner) return;
    overlayOwner = null;
    els.loadingOverlay.classList.remove('active');
  }

  /* ---------- Settings UI ---------- */
  function updateRangeFill(el) {
    const min = Number(el.min) || 0;
    const max = Number(el.max) || 100;
    const val = Number(el.value);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--fill', pct.toFixed(2) + '%');
  }

  function setRadio(name, value) {
    document.querySelectorAll('input[name="' + name + '"]').forEach((r) => {
      r.checked = (r.value === value);
    });
  }

  function refreshSettingUI() {
    const s = state.settings;
    els.colorsNumber.value = String(s.colors);
    els.colorsNumber.classList.remove('is-invalid');
    els.thresholdVal.textContent = String(s.threshold);
    els.toleranceVal.textContent = String(s.bgTolerance);
    els.colorsField.classList.toggle('hidden', s.mode !== 'color');
    els.thresholdField.classList.toggle('hidden', s.mode !== 'mono');
    els.modeHint.textContent = s.mode === 'mono'
      ? 'Every pixel becomes black or white: the cleanest result for signatures, line art, stamps and scans.'
      : 'Each color becomes its own shape, ready to recolor in any design app.';
    els.smoothHint.textContent = SMOOTH_HINTS[s.smooth] || '';
    els.toleranceField.classList.toggle('hidden', !s.removeBg);
    els.brushVal.textContent = String(state.brush);
    [els.colorsSlider, els.thresholdSlider, els.toleranceSlider, els.brushSlider].forEach(updateRangeFill);
  }

  function syncControls() {
    const s = state.settings;
    els.presetSelect.value = s.preset;
    setRadio('mode', s.mode);
    setRadio('detail', s.detail);
    setRadio('smooth', s.smooth);
    els.colorsSlider.value = String(s.colors);
    els.colorsNumber.value = String(s.colors);
    els.colorsNumber.classList.remove('is-invalid');
    els.thresholdSlider.value = String(s.threshold);
    els.toleranceSlider.value = String(s.bgTolerance);
    els.removeBg.checked = !!s.removeBg;
    els.brushSlider.value = String(state.brush);
    refreshSettingUI();
  }

  function applyPreset(name) {
    if (name === 'custom') return;
    const preset = PRESETS[name];
    if (!preset) return;
    Object.assign(state.settings, preset, { preset: name });
    setPaletteOverride(null);
    syncControls();
    requestTrace();
  }

  /* ---------- Preview message / stats / export state ---------- */
  function showPreviewMessage(title, text) {
    els.previewMessageTitle.textContent = title;
    els.previewMessageText.textContent = text;
    els.previewMessage.classList.remove('hidden');
  }
  function hidePreviewMessage() {
    els.previewMessage.classList.add('hidden');
  }
  function resetStats() {
    els.statColors.textContent = '–';
    els.statShapes.textContent = '–';
    els.statSize.textContent = '–';
    els.statTime.textContent = '–';
  }
  function updateExportButtons() {
    const off = state.busy || state.exporting || !state.result;
    els.exportSvgBtn.disabled = off;
    els.exportPdfBtn.disabled = off;
  }

  /* ---------- Empty state (upload lives inside the workspace) ---------- */
  function setEmptyUI(empty) {
    els.workspace.classList.toggle('is-empty', !!empty);
    viewTabs.forEach((tab) => { tab.disabled = !!empty; });
    [els.zoomOut, els.zoomIn, els.zoomLevel, els.zoomFit, els.toolHand, els.toolErase, els.brushSlider].forEach((el) => {
      if (el) el.disabled = !!empty;
    });
    if (empty) {
      const active = 'vector';
      state.view = active;
      els.previewWrap.dataset.view = active;
      viewTabs.forEach((tab) => {
        const on = tab.dataset.view === active;
        tab.classList.toggle('active', on);
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
      });
      els.previewWrap.setAttribute('aria-labelledby', 'tab-vector');
    }
    updateAiRunState();
  }

  /* ---------- AI palette override note ---------- */
  function renderPaletteNote() {
    const pal = state.paletteOverride;
    const show = !!(pal && pal.length >= 2 && state.settings.mode === 'color');
    els.aiPaletteNote.classList.toggle('hidden', !show);
    if (!show) return;
    els.aiPaletteSwatches.textContent = '';
    pal.forEach((hex) => {
      const sw = document.createElement('i');
      sw.style.background = hex;
      sw.title = hex;
      els.aiPaletteSwatches.appendChild(sw);
    });
  }
  function setPaletteOverride(list) {
    const clean = Array.isArray(list) ? list.slice(0, 32) : [];
    state.paletteOverride = clean.length >= 2 ? clean : null;
    renderPaletteNote();
  }

  /* ---------- Number of colors: slider + numeric input ---------- */
  function applyColors(value) {
    const n = clamp(Math.round(Number(value)), 2, 32);
    const changed = n !== state.settings.colors;
    state.settings.colors = n;
    els.colorsSlider.value = String(n);
    const typed = els.colorsNumber.value.trim();
    if (typed === '' || Number(typed) !== n) els.colorsNumber.value = String(n);
    els.colorsNumber.classList.remove('is-invalid');
    updateRangeFill(els.colorsSlider);
    if (changed && state.paletteOverride) setPaletteOverride(null);
    markCustom();
    scheduleTrace(220);
  }
  function commitColorsNumber() {
    const raw = els.colorsNumber.value.trim();
    let n = Number(raw);
    if (raw === '' || !isFinite(n)) n = state.settings.colors;
    const clamped = clamp(Math.round(n), 2, 32);
    els.colorsNumber.value = String(clamped);
    els.colorsNumber.classList.remove('is-invalid');
    if (!isFinite(n) || n !== clamped || clamped !== state.settings.colors) {
      applyColors(clamped);
    }
  }

  /* ---------- View tabs ---------- */
  function setView(view, opts = {}) {
    if (!VIEWS.includes(view)) return;
    if (state.erasing && view !== 'vector') {
      setErasing(false);
    }
    const changed = state.view !== view;
    state.view = view;
    els.previewWrap.dataset.view = view;
    viewTabs.forEach((tab) => {
      const active = tab.dataset.view === view;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    els.previewWrap.setAttribute('aria-labelledby', 'tab-' + view);
    if (changed || opts.force) {
      state.liveStroke = null;
      renderEraseOverlay();
    }
  }

  /* ---------- Zoom / transform ---------- */
  function applyTransform() {
    els.stage.style.transform = 'translate(' + state.panX + 'px,' + state.panY + 'px) scale(' + state.zoom + ')';
    const pct = Math.round(state.zoom * 100);
    els.zoomLevel.textContent = pct + '%';
    els.zoomLevel.setAttribute('aria-label', 'Zoom ' + pct + '%. Reset to fit.');
  }
  function zoomBy(factor) {
    if (!state.source) return;
    const next = clamp(state.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (next === state.zoom) return;
    state.zoom = next;
    applyTransform();
    refreshCursor();
  }
  function fitView() {
    if (!state.source) return;
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    applyTransform();
    refreshCursor();
  }

  function layoutStage() {
    if (!state.source || !state.imageW || !state.imageH) return;
    if (els.workspace.classList.contains('hidden')) return;
    const wrap = els.previewWrap;
    const cs = getComputedStyle(wrap);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const availW = Math.max(1, wrap.clientWidth - padL - padR);
    const availH = Math.max(1, wrap.clientHeight - padT - padB);
    const scale = Math.min(availW / state.imageW, availH / state.imageH);
    const fw = Math.max(1, Math.round(state.imageW * scale));
    const fh = Math.max(1, Math.round(state.imageH * scale));
    state.fitW = fw;
    state.fitH = fh;
    els.stage.style.width = fw + 'px';
    els.stage.style.height = fh + 'px';
    applyTransform();
    renderEraseOverlay();
    refreshCursor();
  }

  /* ---------- Eraser overlay ---------- */
  function brushNorm() {
    const span = Math.max(state.fitW || 1, state.fitH || 1);
    return state.brush / span;
  }

  function drawOverlayStroke(ctx, stroke, fw, fh) {
    const pts = stroke.pts || [];
    const n = Math.floor(pts.length / 2);
    if (!n) return;
    const rPx = Math.max(1, stroke.r * Math.max(fw, fh));
    ctx.lineWidth = Math.max(1.5, rPx * 2);
    if (n === 1) {
      ctx.beginPath();
      ctx.arc(pts[0] * fw, pts[1] * fh, rPx, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0] * fw, pts[1] * fh);
    for (let i = 1; i < n; i++) {
      ctx.lineTo(pts[i * 2] * fw, pts[i * 2 + 1] * fh);
    }
    ctx.stroke();
  }

  function renderEraseOverlay() {
    const canvas = els.eraseOverlay;
    const fw = state.fitW || 0;
    const fh = state.fitH || 0;
    if (!fw || !fh) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(fw * dpr));
    const ch = Math.max(1, Math.round(fh * dpr));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, fw, fh);
    if (!state.erasing) return;
    ctx.fillStyle = 'rgba(201, 42, 42, 0.34)';
    ctx.strokeStyle = 'rgba(201, 42, 42, 0.34)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of state.strokes) drawOverlayStroke(ctx, stroke, fw, fh);
    if (state.liveStroke) drawOverlayStroke(ctx, state.liveStroke, fw, fh);
  }

  function updateCursorAt(clientX, clientY) {
    state.pointerX = clientX;
    state.pointerY = clientY;
    if (!state.erasing || !state.source) {
      els.eraseCursor.style.display = 'none';
      return;
    }
    const r = els.stage.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) {
      els.eraseCursor.style.display = 'none';
      return;
    }
    const size = Math.max(6, 2 * state.brush * state.zoom);
    els.eraseCursor.style.display = 'block';
    els.eraseCursor.style.width = size + 'px';
    els.eraseCursor.style.height = size + 'px';
    els.eraseCursor.style.left = clientX + 'px';
    els.eraseCursor.style.top = clientY + 'px';
  }
  function refreshCursor() {
    if (state.pointerX !== undefined) updateCursorAt(state.pointerX, state.pointerY);
  }

  function updateEraseButtons() {
    const none = state.strokes.length === 0;
    els.undoEraseBtn.disabled = none;
    els.clearEraseBtn.disabled = none;
  }

  function syncEraseToolUI() {
    els.toolHand.classList.toggle('is-active', !state.erasing);
    els.toolHand.setAttribute('aria-pressed', String(!state.erasing));
    els.toolErase.classList.toggle('is-active', state.erasing);
    els.toolErase.setAttribute('aria-pressed', String(state.erasing));
    els.eraserOptions.hidden = !state.erasing;
    els.previewWrap.classList.toggle('is-erasing', state.erasing);
    if (!state.erasing) els.eraseCursor.style.display = 'none';
  }

  function cancelGesture() {
    const g = state.gesture;
    if (!g) return;
    try { els.stage.releasePointerCapture(g.pointerId); } catch (err) { /* noop */ }
    state.gesture = null;
    els.previewWrap.classList.remove('is-panning');
  }

  function setErasing(on) {
    if (on) {
      if (!state.source) return;
      if (state.view !== 'vector') setView('vector');
      if (state.erasing) return;
    } else if (!state.erasing) {
      syncEraseToolUI();
      return;
    }
    state.erasing = on;
    if (!on) {
      state.liveStroke = null;
      if (state.gesture && state.gesture.type === 'erase') cancelGesture();
    }
    syncEraseToolUI();
    renderEraseOverlay();
    refreshCursor();
  }

  function setBrush(value) {
    const v = clamp(Math.round(Number(value) / 2) * 2, 8, 96);
    state.brush = v;
    els.brushSlider.value = String(v);
    els.brushVal.textContent = String(v);
    updateRangeFill(els.brushSlider);
    refreshCursor();
  }

  function undoErase() {
    if (!state.strokes.length) return;
    state.strokes.pop();
    updateEraseButtons();
    renderEraseOverlay();
    requestTrace();
  }
  function clearErase() {
    if (!state.strokes.length) return;
    state.strokes = [];
    updateEraseButtons();
    renderEraseOverlay();
    requestTrace();
  }

  /* ---------- Compare divider ---------- */
  function updateCompareAria() {
    const p = Math.round(state.comparePos);
    els.compareDivider.setAttribute('aria-valuenow', String(p));
    els.compareDivider.setAttribute('aria-valuetext', p + '% original on the left, ' + (100 - p) + '% vector on the right');
  }
  function setComparePos(pct) {
    state.comparePos = clamp(pct, 0, 100);
    els.previewWrap.style.setProperty('--compare', state.comparePos + '%');
    els.compareDivider.style.left = state.comparePos + '%';
    updateCompareAria();
  }
  function updateCompareFromX(clientX) {
    const r = els.stage.getBoundingClientRect();
    const pct = ((clientX - r.left) / (r.width || 1)) * 100;
    setComparePos(Math.round(clamp(pct, 0, 100) * 10) / 10);
  }

  /* ---------- Pointer gestures on the stage ---------- */
  function stagePoint(e) {
    const r = els.stage.getBoundingClientRect();
    return {
      x: clamp((e.clientX - r.left) / (r.width || 1), 0, 1),
      y: clamp((e.clientY - r.top) / (r.height || 1), 0, 1),
      rect: r
    };
  }
  function round4(v) { return Math.round(v * 10000) / 10000; }

  function addStrokePoint(e) {
    const s = state.liveStroke;
    if (!s) return;
    const p = stagePoint(e);
    const n = s.pts.length / 2;
    if (n) {
      const lx = s.pts[(n - 1) * 2];
      const ly = s.pts[(n - 1) * 2 + 1];
      const dx = (p.x - lx) * p.rect.width;
      const dy = (p.y - ly) * p.rect.height;
      if (dx * dx + dy * dy < 3) return;
    }
    s.pts.push(round4(p.x), round4(p.y));
  }

  function onStagePointerDown(e) {
    if (!state.source) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    if (state.gesture) return;
    if (e.target.closest && e.target.closest('.compare-divider')) return;
    e.preventDefault();

    if (state.erasing) {
      const p = stagePoint(e);
      state.gesture = { type: 'erase', pointerId: e.pointerId };
      state.liveStroke = { r: brushNorm(), pts: [round4(p.x), round4(p.y)] };
      try { els.stage.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      renderEraseOverlay();
      updateCursorAt(e.clientX, e.clientY);
    } else {
      state.gesture = {
        type: 'pan',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: state.panX,
        panY: state.panY
      };
      try { els.stage.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      els.previewWrap.classList.add('is-panning');
    }
  }

  function onStagePointerMove(e) {
    const g = state.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.type === 'erase') {
      addStrokePoint(e);
      renderEraseOverlay();
      updateCursorAt(e.clientX, e.clientY);
    } else if (g.type === 'pan') {
      state.panX = g.panX + (e.clientX - g.startX);
      state.panY = g.panY + (e.clientY - g.startY);
      applyTransform();
    }
  }

  function onStagePointerUp(e) {
    const g = state.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    try { els.stage.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    state.gesture = null;
    if (g.type === 'pan') {
      els.previewWrap.classList.remove('is-panning');
      return;
    }
    if (g.type === 'erase') {
      const stroke = state.liveStroke;
      state.liveStroke = null;
      if (stroke && stroke.pts.length) {
        state.strokes.push(stroke);
        updateEraseButtons();
        renderEraseOverlay();
        requestTrace();
      }
    }
  }

  function onStagePointerCancel(e) {
    const g = state.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    try { els.stage.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    state.gesture = null;
    els.previewWrap.classList.remove('is-panning');
    if (g.type === 'erase') {
      state.liveStroke = null;
      renderEraseOverlay();
    }
  }

  /* ---------- Trace client ---------- */
  function runOnMainThread(payload) {
    if (!window.TraceCore || !window.ImageTracer) {
      throw new Error('The tracing engine did not load. Reload the page and try again.');
    }
    return window.TraceCore.trace(payload, window.ImageTracer);
  }

  class TraceClient {
    constructor() {
      this.worker = null;
      this.workerBroken = false;
      this.seq = 0;
      this.cancelPending = null;
    }
    abort() {
      if (this.cancelPending) {
        const cancel = this.cancelPending;
        this.cancelPending = null;
        cancel();
      }
      if (this.worker) {
        try { this.worker.terminate(); } catch (err) { /* noop */ }
        this.worker = null;
      }
    }
    run(payload) {
      this.abort();
      const seq = ++this.seq;

      if (this.workerBroken) {
        return new Promise((resolve, reject) => {
          setTimeout(() => {
            try { resolve(runOnMainThread(payload)); } catch (err) { reject(err); }
          }, 20);
        });
      }

      return new Promise((resolve, reject) => {
        let worker;
        try {
          worker = new Worker('trace-worker.js');
        } catch (err) {
          this.workerBroken = true;
          setTimeout(() => {
            try { resolve(runOnMainThread(payload)); } catch (e) { reject(e); }
          }, 20);
          return;
        }
        this.worker = worker;
        let settled = false;
        const cancelPending = () => {
          if (settled) return;
          settled = true;
          reject(new Error('Trace cancelled.'));
        };
        this.cancelPending = cancelPending;

        const finish = (isError, value) => {
          if (settled) return;
          settled = true;
          if (this.cancelPending === cancelPending) this.cancelPending = null;
          if (this.worker === worker) {
            try { worker.terminate(); } catch (err) { /* noop */ }
            this.worker = null;
          }
          if (isError) reject(value); else resolve(value);
        };

        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.id !== seq) return;
          if (msg.error) finish(true, new Error(msg.error));
          else finish(false, msg.result);
        };

        worker.onerror = (ev) => {
          if (settled) return;
          if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
          if (this.worker === worker) {
            try { worker.terminate(); } catch (err) { /* noop */ }
            this.worker = null;
          }
          this.workerBroken = true;
          settled = true;
          if (this.cancelPending === cancelPending) this.cancelPending = null;
          // The payload was cloned, not transferred, so it is still usable here.
          setTimeout(() => {
            try { resolve(runOnMainThread(payload)); } catch (err) { reject(err); }
          }, 20);
        };

        try {
          worker.postMessage(Object.assign({}, payload, { id: seq }));
        } catch (err) {
          finish(true, err);
        }
      });
    }
  }

  const traceClient = new TraceClient();

  /* ---------- Trace pipeline ---------- */
  function buildWorkingRaster() {
    const detail = DETAILS[state.settings.detail] || DETAILS.high;
    const maxOrig = Math.max(state.imageW, state.imageH);
    const scale = Math.min(4, detail.edge / maxOrig);
    const w = Math.max(1, Math.round(state.imageW * scale));
    const h = Math.max(1, Math.round(state.imageH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('This browser could not prepare the image for tracing.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.source, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    return { data: imageData.data, width: w, height: h, scale: scale };
  }

  function buildTracePayload(raster) {
    const s = state.settings;
    const smooth = SMOOTHS[s.smooth] || SMOOTHS.balanced;
    const detail = DETAILS[s.detail] || DETAILS.high;
    const side = Math.max(raster.width, raster.height);
    const smoothPx = smooth.smoothScale
      ? Math.max(0.1, Math.round(side * smooth.smoothScale * 10) / 10)
      : 0;
    return {
      rgba: raster.data,
      width: raster.width,
      height: raster.height,
      outWidth: state.imageW,
      outHeight: state.imageH,
      paletteRadius: raster.scale > 1 ? Math.min(8, Math.ceil(raster.scale)) : 1,
      mode: s.mode,
      colors: s.colors,
      threshold: s.threshold,
      ltres: smooth.ltres,
      qtres: smooth.qtres,
      rightangle: smooth.rightangle,
      smooth: smoothPx,
      smoothPasses: smooth.smoothPasses,
      pathomit: detail.omit,
      removeBg: !!s.removeBg,
      bgTolerance: s.bgTolerance,
      palette: state.paletteOverride ? state.paletteOverride.slice() : null,
      strokes: state.strokes.map((stroke) => ({ r: stroke.r, pts: stroke.pts.slice() }))
    };
  }

  function showTracingUI() {
    els.previewWrap.classList.add('is-busy');
    els.previewWrap.setAttribute('aria-busy', 'true');
    els.loadingOverlay.setAttribute('aria-hidden', 'false');
    updateExportButtons();
    clearTimeout(loadingDelay);
    loadingDelay = setTimeout(() => {
      if (state.busy && !state.exporting) showOverlay('Tracing image…', 'trace');
    }, 120);
  }

  function hideTracingUI() {
    els.previewWrap.classList.remove('is-busy');
    els.previewWrap.setAttribute('aria-busy', 'false');
    els.loadingOverlay.setAttribute('aria-hidden', 'true');
    clearTimeout(loadingDelay);
    hideOverlay('trace');
  }

  function applyTraceResult(result) {
    state.result = result;
    state.svgElement = null;
    els.vectorLayer.innerHTML = result.svg;
    const svg = els.vectorLayer.querySelector('svg');
    if (svg) {
      svg.style.width = '100%';
      svg.style.height = '100%';
      svg.setAttribute('focusable', 'false');
      state.svgElement = svg;
    }
    els.previewWrap.classList.add('has-result');
    hidePreviewMessage();
    const bytes = new Blob([result.svg]).size;
    state.svgBytes = bytes;
    els.statColors.textContent = String(result.colors);
    els.statShapes.textContent = Number(result.shapes).toLocaleString('en-US');
    els.statSize.textContent = formatBytes(bytes);
    els.statTime.textContent = result.ms >= 1000 ? (result.ms / 1000).toFixed(2) + ' s' : result.ms + ' ms';
    updateExportButtons();
    const big = bytes > 4 * 1024 * 1024;
    els.sizeWarning.classList.toggle('hidden', !big);
    els.sizeWarning.textContent = big
      ? 'This trace is large (' + formatBytes(bytes) + '). Lower Detail or the number of colors if a design app is slow to open it.'
      : '';
  }

  function failTrace(err) {
    state.result = null;
    state.svgElement = null;
    state.svgBytes = 0;
    els.vectorLayer.innerHTML = '';
    els.previewWrap.classList.remove('has-result');
    resetStats();
    updateExportButtons();
    els.sizeWarning.classList.add('hidden');
    const message = (err && err.message) ? err.message : 'Adjust the settings and try again.';
    showPreviewMessage('Nothing to trace', message);
    showToast(message, 'error');
  }

  async function requestTrace() {
    if (!state.source) return;
    if (state.exporting) { state.queued = true; return; }
    if (state.busy) { state.queued = true; return; }

    state.busy = true;
    state.queued = false;
    const job = ++state.jobSeq;
    clearTimeout(traceTimer);
    traceTimer = 0;
    hidePreviewMessage();
    showTracingUI();

    try {
      const raster = buildWorkingRaster();
      const payload = buildTracePayload(raster);
      const result = await traceClient.run(payload);
      if (job !== state.jobSeq) return;
      applyTraceResult(result);
    } catch (err) {
      if (job !== state.jobSeq) return;
      failTrace(err);
    } finally {
      if (job === state.jobSeq) {
        state.busy = false;
        hideTracingUI();
        updateExportButtons();
        if (state.queued) {
          state.queued = false;
          requestTrace();
        }
      }
    }
  }

  function scheduleTrace(delay = 220) {
    if (!state.source) return;
    clearTimeout(traceTimer);
    traceTimer = setTimeout(() => {
      traceTimer = 0;
      requestTrace();
    }, delay);
  }

  /* ---------- Image loading ---------- */
  function isImageFile(file) {
    if (!file) return false;
    if (file.type && file.type.startsWith('image/')) return true;
    return /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name || '');
  }

  function loadHtmlImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('This image could not be opened.'));
      img.src = url;
    });
  }

  async function decodeImage(file) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bmp,
        width: bmp.width,
        height: bmp.height,
        release: () => { if (bmp.close) bmp.close(); }
      };
    } catch (err) {
      /* try the plain call, then the <img> fallback below */
    }
    try {
      const bmp = await createImageBitmap(file);
      return {
        source: bmp,
        width: bmp.width,
        height: bmp.height,
        release: () => { if (bmp.close) bmp.close(); }
      };
    } catch (err) {
      /* fall through to <img> */
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(url);
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) throw new Error('This image has no readable size.');
      return {
        source: img,
        width,
        height,
        release: () => URL.revokeObjectURL(url)
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }

  function stopCurrentWork() {
    clearTimeout(traceTimer);
    traceTimer = 0;
    clearTimeout(loadingDelay);
    traceClient.abort();
    state.jobSeq++;
    state.busy = false;
    state.queued = false;
    state.exporting = false;
    state.gesture = null;
    hideOverlay();
    els.loadingOverlay.classList.remove('active');
  }

  async function handleFile(file) {
    if (!file) return;
    if (!isImageFile(file)) {
      showToast('That file is not an image. Use PNG, JPG, WEBP, GIF, BMP or SVG.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast('That file is too large. The limit is 25 MB.', 'error');
      return;
    }

    const loadId = ++state.loadSeq;
    let decoded;
    try {
      decoded = await decodeImage(file);
    } catch (err) {
      if (loadId === state.loadSeq) showToast(err.message || 'This image could not be opened.', 'error');
      return;
    }
    if (loadId !== state.loadSeq) { decoded.release(); return; }
    if (decoded.width * decoded.height > MAX_PIXELS) {
      decoded.release();
      showToast('That image is too large to trace safely (maximum 60 megapixels).', 'error');
      return;
    }

    // Cancel a reply for the previous image; its result no longer applies.
    if (state.ai.abort) {
      try { state.ai.abort.abort(); } catch (err) { /* noop */ }
    }
    stopCurrentWork();

    // Swap the source.
    if (state.releaseSource) {
      try { state.releaseSource(); } catch (err) { /* noop */ }
      state.releaseSource = null;
    }
    if (state.originalUrl) {
      URL.revokeObjectURL(state.originalUrl);
      state.originalUrl = '';
    }
    state.source = decoded.source;
    state.releaseSource = decoded.release;
    state.imageW = decoded.width;
    state.imageH = decoded.height;
    state.originalUrl = URL.createObjectURL(file);
    els.originalImg.src = state.originalUrl;
    els.originalImg.alt = 'Original image: ' + (file.name || 'Pasted image');
    if (loadId !== state.loadSeq) return;

    state.file = file;
    state.fileName = baseName(file.name || 'vector-artwork');
    clearAiResult();
    setPaletteOverride(null);
    state.result = null;
    state.svgElement = null;
    state.svgBytes = 0;
    state.strokes = [];
    state.liveStroke = null;
    state.erasing = false;
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.comparePos = 50;
    state.gesture = null;
    state.pointerX = undefined;
    state.pointerY = undefined;
    state.busy = false;
    state.queued = false;

    els.vectorLayer.innerHTML = '';
    els.previewWrap.classList.remove('has-result', 'is-busy', 'is-panning', 'is-erasing');
    els.previewWrap.setAttribute('aria-busy', 'false');
    setComparePos(50);
    hidePreviewMessage();
    resetStats();
    updateExportButtons();
    els.sizeWarning.classList.add('hidden');
    syncEraseToolUI();
    updateEraseButtons();
    setView('vector', { force: true });

    els.fileChip.classList.remove('hidden');
    els.fileChip.title = file.name || 'Pasted image';
    els.fileName.textContent = file.name || 'Pasted image';
    els.newImageBtn.classList.remove('hidden');
    setEmptyUI(false);
    document.body.classList.remove('is-dragging');
    els.dropzone.classList.remove('is-dragover');

    layoutStage();
    requestAnimationFrame(() => layoutStage());
    requestTrace();
  }

  function goHome() {
    state.loadSeq++;
    if (state.ai.abort) {
      try { state.ai.abort.abort(); } catch (err) { /* noop */ }
    }
    stopCurrentWork();
    state.erasing = false;
    state.liveStroke = null;
    if (state.releaseSource) {
      try { state.releaseSource(); } catch (err) { /* noop */ }
      state.releaseSource = null;
    }
    if (state.originalUrl) {
      URL.revokeObjectURL(state.originalUrl);
      state.originalUrl = '';
    }
    state.source = null;
    state.file = null;
    state.fileName = 'vector-artwork';
    state.imageW = 0;
    state.imageH = 0;
    state.result = null;
    state.svgElement = null;
    state.svgBytes = 0;
    state.strokes = [];
    state.busy = false;
    state.queued = false;
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.gesture = null;
    state.pointerX = undefined;
    state.pointerY = undefined;
    els.originalImg.removeAttribute('src');
    els.vectorLayer.innerHTML = '';
    els.fileInput.value = '';
    els.previewWrap.classList.remove('has-result', 'is-busy', 'is-panning', 'is-erasing');
    els.previewWrap.setAttribute('aria-busy', 'false');
    els.fileChip.classList.add('hidden');
    els.newImageBtn.classList.add('hidden');
    document.body.classList.remove('is-dragging');
    els.dropzone.classList.remove('is-dragover');
    clearAiResult();
    setPaletteOverride(null);
    setComparePos(50);
    setEmptyUI(true);
    setView('vector', { force: true });
    hidePreviewMessage();
    resetStats();
    updateExportButtons();
    updateEraseButtons();
    syncEraseToolUI();
    updateAiRunState();
  }

  /* ---------- Sample artwork (drawn locally, deterministic) ---------- */
  function pathRoundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawSample(type, ctx, s) {
    ctx.clearRect(0, 0, s, s);
    ctx.save();

    if (type === 'logo') {
      const cream = '#F5F0E6';
      const navy = '#1B2B3F';
      const orange = '#E8622C';
      ctx.fillStyle = cream; ctx.fillRect(0, 0, s, s);
      // Seal
      ctx.fillStyle = navy;
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cream;
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = orange;
      ctx.beginPath(); ctx.arc(s * 0.575, s * 0.335, s * 0.062, 0, Math.PI * 2); ctx.fill();
      // Mountains clipped to the inner circle
      ctx.save();
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.19, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = navy;
      ctx.beginPath();
      ctx.moveTo(s * 0.27, s * 0.53);
      ctx.lineTo(s * 0.43, s * 0.325);
      ctx.lineTo(s * 0.50, s * 0.41);
      ctx.lineTo(s * 0.56, s * 0.35);
      ctx.lineTo(s * 0.73, s * 0.53);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      // Wordmark
      ctx.fillStyle = navy;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(s * 0.07) + 'px "Segoe UI", Arial, sans-serif';
      ctx.fillText('NORTH & CO.', s * 0.5, s * 0.765);
      ctx.fillStyle = orange;
      ctx.fillRect(s * 0.425, s * 0.824, s * 0.15, Math.max(1.5, s * 0.012));
    } else if (type === 'icon') {
      const bg = '#F3F1FA';
      const indigo = '#3D4AE8';
      const white = '#FFFFFF';
      const coral = '#FF6B4A';
      ctx.fillStyle = bg; ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = indigo;
      pathRoundRect(ctx, s * 0.14, s * 0.13, s * 0.68, s * 0.68, s * 0.16);
      ctx.fill();
      // Lightning bolt
      ctx.fillStyle = white;
      ctx.beginPath();
      ctx.moveTo(s * 0.56, s * 0.22);
      ctx.lineTo(s * 0.35, s * 0.53);
      ctx.lineTo(s * 0.49, s * 0.53);
      ctx.lineTo(s * 0.43, s * 0.74);
      ctx.lineTo(s * 0.66, s * 0.44);
      ctx.lineTo(s * 0.52, s * 0.44);
      ctx.closePath(); ctx.fill();
      // Accent badge
      ctx.fillStyle = coral;
      ctx.beginPath(); ctx.arc(s * 0.76, s * 0.76, s * 0.095, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = white;
      ctx.beginPath(); ctx.arc(s * 0.76, s * 0.76, s * 0.036, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'art') {
      const sand = '#F2E8D5';
      const teal = '#1F6F78';
      const orange = '#F0642C';
      const navy = '#1B2B3F';
      ctx.fillStyle = sand; ctx.fillRect(0, 0, s, s);
      // Top-left bars
      ctx.fillStyle = orange;
      for (let i = 0; i < 3; i++) {
        pathRoundRect(ctx, s * 0.09, s * (0.11 + i * 0.045), s * (0.16 - i * 0.03), s * 0.018, s * 0.009);
        ctx.fill();
      }
      // Outer arch
      ctx.fillStyle = teal;
      ctx.beginPath();
      ctx.moveTo(s * 0.14, s * 0.86);
      ctx.lineTo(s * 0.14, s * 0.5);
      ctx.arc(s * 0.5, s * 0.5, s * 0.36, Math.PI, 0, false);
      ctx.lineTo(s * 0.86, s * 0.86);
      ctx.closePath(); ctx.fill();
      // Sun
      ctx.fillStyle = orange;
      ctx.beginPath(); ctx.arc(s * 0.745, s * 0.235, s * 0.095, 0, Math.PI * 2); ctx.fill();
      // Inner arch (negative space)
      ctx.fillStyle = sand;
      ctx.beginPath();
      ctx.moveTo(s * 0.29, s * 0.86);
      ctx.lineTo(s * 0.29, s * 0.5);
      ctx.arc(s * 0.5, s * 0.5, s * 0.21, Math.PI, 0, false);
      ctx.lineTo(s * 0.71, s * 0.86);
      ctx.closePath(); ctx.fill();
      // Half disc at the base
      ctx.fillStyle = navy;
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.86, s * 0.13, Math.PI, 0, false); ctx.closePath(); ctx.fill();
    } else if (type === 'sketch') {
      const paper = '#FBF8F1';
      const ink = '#23211D';
      ctx.fillStyle = paper; ctx.fillRect(0, 0, s, s);
      const main = Math.max(1.2, s * 0.0105);
      const ghost = Math.max(0.7, s * 0.0055);
      ctx.strokeStyle = ink;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      function seg(x1, y1, x2, y2, w) {
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x1 * s, y1 * s);
        ctx.lineTo(x2 * s, y2 * s);
        ctx.stroke();
      }
      function line(x1, y1, x2, y2, dx, dy, w) {
        seg(x1 + dx, y1 + dy, x2 + dx, y2 + dy, w);
      }
      function rline(x1, y1, x2, y2) {
        line(x1, y1, x2, y2, 0, 0, main);
        line(x1, y1, x2, y2, 0.0035, -0.0022, ghost);
      }
      function rrect(x1, y1, x2, y2) {
        rline(x1, y1, x2, y1);
        rline(x2, y1, x2, y2);
        rline(x2, y2, x1, y2);
        rline(x1, y2, x1, y1);
      }
      function rarc(cx, cy, r, a0, a1) {
        const steps = Math.min(44, Math.max(8, Math.round(r * s * 0.9)));
        let px = cx + r * Math.cos(a0);
        let py = cy + r * Math.sin(a0);
        for (let i = 1; i <= steps; i++) {
          const a = a0 + ((a1 - a0) * i) / steps;
          const qx = cx + r * Math.cos(a);
          const qy = cy + r * Math.sin(a);
          rline(px, py, qx, qy);
          px = qx;
          py = qy;
        }
      }

      // Ground line
      rline(0.1, 0.84, 0.9, 0.84);
      // House
      rline(0.27, 0.49, 0.27, 0.84);
      rline(0.65, 0.49, 0.65, 0.84);
      rline(0.21, 0.5, 0.46, 0.28);
      rline(0.46, 0.28, 0.71, 0.5);
      rrect(0.57, 0.35, 0.63, 0.44);
      // Door + knob
      rrect(0.42, 0.64, 0.53, 0.84);
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.745, Math.max(1, s * 0.007), 0, Math.PI * 2); ctx.fill();
      // Windows
      rrect(0.31, 0.55, 0.39, 0.63);
      rline(0.35, 0.55, 0.35, 0.63);
      rline(0.31, 0.59, 0.39, 0.59);
      rrect(0.54, 0.55, 0.62, 0.63);
      rline(0.58, 0.55, 0.58, 0.63);
      rline(0.54, 0.59, 0.62, 0.59);
      // Sun
      rarc(0.16, 0.2, 0.065, 0, Math.PI * 2);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        rline(0.16 + Math.cos(a) * 0.095, 0.2 + Math.sin(a) * 0.095, 0.16 + Math.cos(a) * 0.13, 0.2 + Math.sin(a) * 0.13);
      }
      // Tree
      rline(0.8, 0.84, 0.8, 0.62);
      rline(0.8, 0.72, 0.74, 0.65);
      rline(0.8, 0.68, 0.86, 0.62);
      rarc(0.8, 0.52, 0.1, 0, Math.PI * 2);
      rarc(0.73, 0.59, 0.075, 0, Math.PI * 2);
      rarc(0.87, 0.59, 0.075, 0, Math.PI * 2);
    }

    ctx.restore();
  }

  function drawSampleThumbs() {
    document.querySelectorAll('.sample-thumb').forEach((canvas) => {
      const type = canvas.dataset.thumb;
      const ctx = canvas.getContext('2d');
      if (ctx) drawSample(type, ctx, canvas.width);
    });
  }

  function loadExample(type) {
    const presetName = SAMPLE_PRESETS[type];
    if (!presetName) return;
    Object.assign(state.settings, PRESETS[presetName], { preset: presetName });
    syncControls();
    const canvas = document.createElement('canvas');
    const size = 900;
    canvas.width = size;
    canvas.height = size;
    drawSample(type, canvas.getContext('2d'), size);
    canvas.toBlob((blob) => {
      if (!blob) { showToast('Could not create the sample image.', 'error'); return; }
      const file = new File([blob], 'sample-' + type + '.png', { type: 'image/png' });
      handleFile(file);
    }, 'image/png');
  }

  /* ---------- Export ---------- */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportSVG() {
    if (!state.result) { showToast('Trace an image before downloading.', 'info'); return; }
    try {
      const blob = new Blob([state.result.svg], { type: 'image/svg+xml;charset=utf-8' });
      downloadBlob(blob, state.fileName + '.svg');
      showToast('SVG downloaded.', 'success');
    } catch (err) {
      showToast('SVG export failed. ' + (err.message || ''), 'error');
    }
  }

  const pdfLibs = { loading: null, ready: false };
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load ' + src + '.'));
      document.head.appendChild(s);
    });
  }
  async function ensurePdfLibs() {
    if (pdfLibs.ready) return;
    if (!pdfLibs.loading) {
      pdfLibs.loading = (async () => {
        if (!window.jspdf || !window.jspdf.jsPDF) {
          await loadScript('vendor/jspdf.umd.min.js');
        }
        if (!window.jspdf || !window.jspdf.jsPDF) throw new Error('The PDF library did not initialise.');
        if (!pdfLibs.svgLoaded) {
          await loadScript('vendor/svg2pdf.umd.min.js');
          pdfLibs.svgLoaded = true;
        }
        pdfLibs.ready = true;
      })().catch((err) => {
        pdfLibs.loading = null;
        throw err;
      });
    }
    await pdfLibs.loading;
  }

  async function exportPDF() {
    if (!state.result || !state.svgElement) { showToast('Trace an image before downloading.', 'info'); return; }
    if (state.busy || state.exporting) return;

    state.exporting = true;
    updateExportButtons();
    showOverlay('Building vector PDF…', 'pdf');
    let clone = null;
    try {
      await ensurePdfLibs();
      const { jsPDF } = window.jspdf;
      clone = state.svgElement.cloneNode(true);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('data-pdf-clone', 'true');
      clone.style.position = 'fixed';
      clone.style.left = '-100000px';
      clone.style.top = '0';
      clone.style.width = state.imageW + 'px';
      clone.style.height = state.imageH + 'px';
      document.body.appendChild(clone);

      const ptW = state.imageW * 72 / 96;
      const ptH = state.imageH * 72 / 96;
      const pdf = new jsPDF({
        orientation: ptW > ptH ? 'landscape' : 'portrait',
        unit: 'pt',
        format: [ptW, ptH],
        compress: true
      });
      if (typeof pdf.svg !== 'function') throw new Error('The vector PDF renderer is not available.');
      await pdf.svg(clone, { x: 0, y: 0, width: ptW, height: ptH });
      pdf.save(state.fileName + '.pdf');
      showToast('Vector PDF downloaded.', 'success');
    } catch (err) {
      console.error('PDF export failed:', err);
      showToast('PDF export failed. ' + (err.message || 'Try the SVG download instead.'), 'error');
    } finally {
      if (clone) clone.remove();
      document.querySelectorAll('svg[data-pdf-clone]').forEach((node) => node.remove());
      state.exporting = false;
      hideOverlay('pdf');
      updateExportButtons();
      if (state.queued) {
        state.queued = false;
        requestTrace();
      }
    }
  }

  /* ---------- Drag and drop / paste ---------- */
  function hasFilePayload(e) {
    const dt = e.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length) return true;
    if (dt.types) {
      for (let i = 0; i < dt.types.length; i++) {
        if (dt.types[i] === 'Files') return true;
      }
    }
    return false;
  }
  function firstImageFile(fileList) {
    if (!fileList) return null;
    for (let i = 0; i < fileList.length; i++) {
      if (isImageFile(fileList[i])) return fileList[i];
    }
    return null;
  }
  function clearDragUI() {
    dragDepth = 0;
    document.body.classList.remove('is-dragging');
    els.dropzone.classList.remove('is-dragover');
  }

  function bindDragAndDrop() {
    window.addEventListener('dragenter', (e) => {
      if (!hasFilePayload(e)) return;
      e.preventDefault();
      dragDepth++;
      document.body.classList.add('is-dragging');
      if (els.workspace.classList.contains('is-empty')) els.dropzone.classList.add('is-dragover');
    });
    window.addEventListener('dragover', (e) => {
      if (!hasFilePayload(e)) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch (err) { /* noop */ }
    });
    window.addEventListener('dragleave', () => {
      if (!document.body.classList.contains('is-dragging')) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) clearDragUI();
    });
    window.addEventListener('drop', (e) => {
      if (!hasFilePayload(e)) return;
      e.preventDefault();
      const files = e.dataTransfer.files;
      clearDragUI();
      const file = firstImageFile(files);
      if (file) handleFile(file);
      else showToast('Drop an image file: PNG, JPG, WEBP, GIF, BMP or SVG.', 'error');
    });
    window.addEventListener('blur', clearDragUI);

    document.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            break;
          }
        }
      }
    });
  }

  /* ---------- AI assist: config and UI ---------- */
  const AI_STORE_KEY = 'vectorTracer.ai.v2';
  const AI_CLIENT = window.AiClient || null;

  function defaultAiConfig() {
    const def = (AI_CLIENT && AI_CLIENT.PROVIDERS.openai) || { baseUrl: 'https://api.openai.com/v1', defaultModel: '' };
    return {
      enabled: false, provider: 'openai', baseUrl: def.baseUrl, apiKey: '', model: def.defaultModel || '',
      smartContext: true, jsonMode: true, extraHeaders: {}
    };
  }

  function loadAiConfig() {
    let saved = null;
    // Anna host: APS is the source of truth. The adapter preloads the snapshot
    // before this renderer initializes; desktop/web keep their local behavior.
    if (window.AVTR_ANNA && window.AVTR_ANNA_AI_CONFIG) {
      try { saved = JSON.parse(JSON.stringify(window.AVTR_ANNA_AI_CONFIG)); } catch (err) { saved = window.AVTR_ANNA_AI_CONFIG; }
    } else {
      try { saved = JSON.parse(localStorage.getItem(AI_STORE_KEY) || 'null'); } catch (err) { saved = null; }
    }
    if (!saved || typeof saved !== 'object') return defaultAiConfig();
    if (AI_CLIENT) return AI_CLIENT.normalizeConfig(Object.assign(defaultAiConfig(), saved));
    return defaultAiConfig();
  }

  function saveAiConfig() {
    const cfg = state.ai.config;
    if (window.AVTR_ANNA && window.AVTR_ANNA_AI_STORAGE) {
      window.AVTR_ANNA_AI_STORAGE.set(cfg);
      return;
    }
    try { localStorage.setItem(AI_STORE_KEY, JSON.stringify(cfg)); } catch (err) { /* storage can be blocked */ }
  }

  function providerDef(id) {
    return (AI_CLIENT && AI_CLIENT.PROVIDERS && AI_CLIENT.PROVIDERS[id]) || null;
  }

  // The AI client falls back to the provider's default base URL when the field
  // is empty, so the UI checks and messages use the same effective value.
  function aiEffectiveBase(cfg) {
    const def = providerDef(cfg.provider);
    return String(cfg.baseUrl || (def && def.baseUrl) || '').trim();
  }

  function populateAiProviders() {
    els.aiProvider.textContent = '';
    const list = AI_CLIENT ? AI_CLIENT.providerList() : [];
    list.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      els.aiProvider.appendChild(opt);
    });
  }

  function aiConfigFromInputs() {
    const c = state.ai.config;
    c.provider = els.aiProvider.value;
    c.baseUrl = els.aiBaseUrl.value.trim();
    c.apiKey = els.aiApiKey.value.trim();
    c.model = els.aiModel.value.trim();
    c.smartContext = els.aiSmartContext.checked;
    c.jsonMode = els.aiJsonMode.checked;
    return c;
  }

  function aiHostLabel(cfg) {
    const raw = aiEffectiveBase(cfg || state.ai.config);
    try { return new URL(raw).host; } catch (err) { return raw || 'your provider'; }
  }

  function updateAiRunState() {
    if (!state.ai || !state.ai.config) return;
    const c = state.ai.config;
    const def = providerDef(c.provider);
    const needsKey = !(def && def.noKey);
    const base = aiEffectiveBase(c);
    const ready = !!(state.source && base && c.model && (!needsKey || c.apiKey));
    els.aiRunBtn.disabled = state.ai.busy || !ready;
    els.aiRunLabel.textContent = state.ai.busy ? 'Analyzing…' : 'Analyze & tune trace';
    els.aiCancelBtn.classList.toggle('hidden', !state.ai.busy);
    if (c.enabled) {
      els.aiStatusText.textContent = state.ai.busy
        ? 'Working with ' + (def ? def.name : 'provider') + '…'
        : (c.model || 'Choose a provider and model');
    } else {
      els.aiStatusText.textContent = 'Off — tracing stays on this device';
    }
    if (state.ai.busy) {
      els.aiSendNote.textContent = 'Waiting for ' + (def ? def.name : 'the provider') + '…';
    } else if (!state.source) {
      els.aiSendNote.textContent = 'Add an image to run AI analysis.';
    } else if (!ready) {
      els.aiSendNote.textContent = !base ? 'Add the provider base URL.'
        : !c.model ? 'Add or fetch a model name.'
        : 'Add the API key for ' + (def ? def.name : 'this provider') + '.';
    } else if (c.smartContext) {
      els.aiSendNote.textContent = 'Sends a small preview (max 896 px) and trace stats to ' + aiHostLabel(c) + ' when you press Analyze.';
    } else {
      els.aiSendNote.textContent = 'Sends trace stats only (no image) to ' + aiHostLabel(c) + ' when you press Analyze.';
    }
  }

  function syncAiUI() {
    const c = state.ai.config;
    if (!c) return;
    const on = !!c.enabled;
    els.aiToggle.classList.toggle('is-on', on);
    els.aiToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.aiToggleState.textContent = on ? 'On' : 'Off';
    els.aiToggle.title = on ? 'AI assist is on. Click to turn it off.' : 'AI assist is off. Click to turn it on.';
    els.aiPanel.classList.toggle('hidden', !on);
    els.aiProvider.value = c.provider;
    els.aiBaseUrl.value = c.baseUrl || '';
    els.aiApiKey.value = c.apiKey || '';
    els.aiModel.value = c.model || '';
    els.aiSmartContext.checked = c.smartContext !== false;
    els.aiJsonMode.checked = c.jsonMode !== false;
    els.aiPrivacyNote.textContent = on
      ? 'AI is on. Nothing is sent until you press Analyze. Requests go directly from this browser to your provider.'
      : 'AI is off. Tracing stays on this device. Turn AI on to send a preview and trace stats to your provider.';
    els.privacyPill.classList.toggle('is-ai', on);
    els.privacyPillText.textContent = on ? 'AI on · opt-in' : 'Private · on-device';
    els.privacyPill.title = on
      ? 'AI assist is on. A downscaled preview and trace stats go to your provider only when you press Analyze.'
      : 'Tracing runs in your browser. AI assist is off.';
    updateAiRunState();
  }

  function setAiEnabled(on) {
    state.ai.config.enabled = !!on;
    saveAiConfig();
    syncAiUI();
  }

  function clearAiResult() {
    state.ai.result = null;
    if (!els.aiResult) return;
    els.aiResult.classList.add('hidden');
    els.aiResult.textContent = '';
  }

  async function fetchAiModels() {
    if (!AI_CLIENT) return;
    const cfg = aiConfigFromInputs();
    saveAiConfig();
    if (!aiEffectiveBase(cfg)) { showToast('Add the provider base URL first.', 'error'); els.aiBaseUrl.focus(); return; }
    const def = providerDef(cfg.provider);
    if (def && !def.noKey && !cfg.apiKey) { showToast('Add the API key before fetching models.', 'error'); els.aiApiKey.focus(); return; }
    const btn = els.aiFetchModels;
    btn.disabled = true;
    btn.textContent = 'Fetching…';
    els.aiModelsHint.textContent = 'Fetching models from ' + aiHostLabel(cfg) + '…';
    const providerAtStart = cfg.provider;
    const baseAtStart = cfg.baseUrl;
    try {
      const models = await AI_CLIENT.listModels(cfg);
      const cur = state.ai.config;
      // The provider may have changed while the request was in flight.
      if (cur.provider !== providerAtStart || cur.baseUrl !== baseAtStart) return;
      state.ai.models = models;
      els.aiModelList.textContent = '';
      const frag = document.createDocumentFragment();
      models.slice(0, 800).forEach((id) => {
        const opt = document.createElement('option');
        opt.value = id;
        frag.appendChild(opt);
      });
      els.aiModelList.appendChild(frag);
      if (!models.length) {
        els.aiModelsHint.textContent = 'No chat models were returned. Type a model name.';
      } else {
        let picked = '';
        if (!cfg.model) {
          const defModel = def && def.defaultModel;
          if (defModel && models.indexOf(defModel) >= 0) picked = defModel;
        }
        els.aiModelsHint.textContent = models.length + ' models loaded. ' + (picked ? 'Selected ' + picked + '.' : 'Pick one from the list or type a name.');
        if (picked) { cfg.model = picked; els.aiModel.value = picked; saveAiConfig(); }
        updateAiRunState();
      }
      showToast(models.length + ' AI models loaded.', 'success');
    } catch (err) {
      const msg = (err && err.message) ? err.message : 'Could not fetch models.';
      els.aiModelsHint.textContent = msg;
      showToast('Model fetch failed. ' + msg, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Fetch';
    }
  }

  function applyCurlCommand() {
    if (!AI_CLIENT) return;
    const res = AI_CLIENT.parseCurl(els.aiCurlInput.value);
    if (!res.ok) {
      els.aiCurlHint.textContent = res.error || 'Could not read that cURL command.';
      showToast(els.aiCurlHint.textContent, 'error');
      return;
    }
    const cfg = state.ai.config;
    cfg.provider = res.provider;
    cfg.baseUrl = res.baseUrl || '';
    cfg.apiKey = res.apiKey || '';
    cfg.model = res.model || '';
    cfg.extraHeaders = res.extraHeaders || {};
    saveAiConfig();
    syncAiUI();
    const def = providerDef(res.provider);
    const parts = [(def ? def.name : 'Custom')];
    if (res.model) parts.push(res.model);
    if (!res.apiKey) parts.push('add the API key');
    const warn = (res.warnings && res.warnings.length) ? ' ' + res.warnings[0] : '';
    els.aiCurlHint.textContent = 'Imported: ' + parts.join(' · ') + '.' + warn;
    showToast('cURL imported. Check the fields, then run AI.', 'success');
  }

  /* ---------- AI assist: run, result and apply ---------- */
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function buildAiPreviewImage() {
    if (!state.source || !state.imageW || !state.imageH) return null;
    const maxEdge = 896;
    const scale = Math.min(1, maxEdge / Math.max(state.imageW, state.imageH));
    const w = Math.max(1, Math.round(state.imageW * scale));
    const h = Math.max(1, Math.round(state.imageH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const opaque = !!(state.file && /^image\/jpe?g$/i.test(state.file.type || ''));
    if (!opaque) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.source, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.86), mattedOn: opaque ? null : '#ffffff', width: w, height: h };
  }

  function buildAiReport(preview, imageIncluded) {
    const s = state.settings;
    const res = state.result;
    return {
      app: 'AI Vector Tracer 2.0',
      image: {
        width: state.imageW,
        height: state.imageH,
        aspect: Number((state.imageW / Math.max(1, state.imageH)).toFixed(3)),
        megapixels: Number(((state.imageW * state.imageH) / 1e6).toFixed(2)),
        fileType: (state.file && state.file.type) || 'unknown',
        eraserStrokes: state.strokes.length,
        previewIncluded: !!imageIncluded,
        previewWidth: preview ? preview.width : null,
        previewHeight: preview ? preview.height : null,
        previewMattedOn: preview ? preview.mattedOn : null
      },
      currentSettings: {
        mode: s.mode, colors: s.colors, threshold: s.threshold, detail: s.detail,
        smooth: s.smooth, removeBg: !!s.removeBg, bgTolerance: s.bgTolerance, preset: s.preset
      },
      trace: res ? {
        colors: res.colors, shapes: res.shapes, palette: res.palette, svgBytes: state.svgBytes,
        workingWidth: res.workingWidth, workingHeight: res.workingHeight
      } : null,
      aiPaletteActive: !!(state.paletteOverride && state.paletteOverride.length >= 2),
      limits: {
        colors: [2, 32], threshold: [20, 235], bgTolerance: [10, 150],
        details: ['low', 'medium', 'high', 'max'], smooths: ['sharp', 'balanced', 'smooth']
      }
    };
  }

  function formatPlanValue(field, v) {
    if (field === 'mode') return v === 'mono' ? 'B&W' : 'Color';
    if (field === 'removeBg') return v ? 'On' : 'Off';
    if (field === 'detail' || field === 'smooth') return v[0].toUpperCase() + v.slice(1);
    return String(v);
  }

  function buildPlanRows(rec) {
    const s = state.settings;
    const fields = ['mode', rec.mode === 'mono' ? 'threshold' : 'colors', 'detail', 'smooth', 'removeBg'];
    if (rec.removeBg) fields.push('bgTolerance');
    const labels = { mode: 'Mode', colors: 'Colors', threshold: 'Threshold', detail: 'Detail', smooth: 'Smoothness', removeBg: 'Remove bg', bgTolerance: 'Bg tolerance' };
    return fields.map((f) => {
      const cur = f === 'removeBg' ? !!s[f] : s[f];
      const changed = rec[f] !== cur;
      return {
        label: labels[f],
        changed: changed,
        text: changed ? formatPlanValue(f, cur) + ' → ' + formatPlanValue(f, rec[f]) : formatPlanValue(f, rec[f])
      };
    });
  }

  function renderAiResult(res) {
    const box = els.aiResult;
    box.textContent = '';
    box.classList.remove('hidden');
    const plan = res && res.plan;
    const usePlan = !!(plan && plan.valid);

    const head = el('div', 'ai-result-head');
    if (plan && plan.contentType && plan.contentType !== 'other') head.appendChild(el('span', 'ai-badge', plan.contentType));
    head.appendChild(el('span', 'ai-badge ai-badge-quiet', res.imageSent ? 'Smart context' : 'Report only'));
    head.appendChild(el('span', 'ai-badge ai-badge-quiet', res.usesJson ? 'JSON' : 'Text'));
    if (res.jsonFallback) head.appendChild(el('span', 'ai-badge ai-badge-warn', 'JSON off · retry'));
    box.appendChild(head);

    if (usePlan) {
      if (plan.summary) box.appendChild(el('p', 'ai-summary', plan.summary));
      if (plan.subject) box.appendChild(el('p', 'ai-subject', 'Subject: ' + plan.subject));
      if (!plan.hasChanges) box.appendChild(el('p', 'ai-summary', 'The current settings already match the recommendation.'));
      const grid = el('div', 'ai-plan-grid');
      buildPlanRows(plan.recommended).forEach((row) => {
        const item = el('div', 'ai-plan-item' + (row.changed ? ' is-change' : ''));
        item.appendChild(el('span', null, row.label));
        item.appendChild(el('strong', null, row.text));
        grid.appendChild(item);
      });
      box.appendChild(grid);
      if (plan.recommended.mode === 'color' && plan.palette.length >= 2) {
        const palRow = el('div', 'ai-palette-row');
        palRow.appendChild(el('span', 'ai-palette-label', 'AI palette · ' + plan.palette.length + ' colors'));
        const sw = el('span', 'ai-swatches');
        plan.palette.forEach((hex) => {
          const chip = el('i', 'ai-swatch');
          chip.style.background = hex;
          chip.title = hex;
          sw.appendChild(chip);
        });
        palRow.appendChild(sw);
        box.appendChild(palRow);
      }
      if (plan.background && plan.background.isPlain && plan.background.hex) {
        box.appendChild(el('p', 'ai-bg-note', 'Background: plain ' + plan.background.hex + (plan.background.shouldRemove ? ' · remove it' : ' · keep it')));
      }
      if (plan.why && plan.why.length) {
        const ul = el('ul', 'ai-why');
        plan.why.slice(0, 6).forEach((reason) => ul.appendChild(el('li', null, reason)));
        box.appendChild(ul);
      }
      const actions = el('div', 'ai-result-actions');
      const applyBtn = el('button', 'btn-mini btn-mini-accent', 'Apply to trace');
      applyBtn.type = 'button';
      applyBtn.dataset.aiAction = 'apply';
      const dismissBtn = el('button', 'btn-mini', 'Dismiss');
      dismissBtn.type = 'button';
      dismissBtn.dataset.aiAction = 'dismiss';
      actions.appendChild(applyBtn);
      actions.appendChild(dismissBtn);
      box.appendChild(actions);
      if (res.json) {
        const raw = el('details', 'ai-raw');
        raw.appendChild(el('summary', null, 'Show JSON reply'));
        raw.appendChild(el('pre', null, JSON.stringify(res.json, null, 2)));
        box.appendChild(raw);
      }
    } else {
      box.appendChild(el('div', 'ai-text', res.text));
      const actions = el('div', 'ai-result-actions');
      const copyBtn = el('button', 'btn-mini btn-mini-accent', 'Copy reply');
      copyBtn.type = 'button';
      copyBtn.dataset.aiAction = 'copy';
      const dismissBtn = el('button', 'btn-mini', 'Dismiss');
      dismissBtn.type = 'button';
      dismissBtn.dataset.aiAction = 'dismiss';
      actions.appendChild(copyBtn);
      actions.appendChild(dismissBtn);
      box.appendChild(actions);
    }
    try { box.scrollIntoView({ block: 'nearest' }); } catch (err) { /* noop */ }
  }

  function renderAiError(msg) {
    els.aiResult.textContent = '';
    els.aiResult.classList.remove('hidden');
    const head = el('div', 'ai-result-head');
    head.appendChild(el('span', 'ai-badge ai-badge-error', 'Error'));
    els.aiResult.appendChild(head);
    els.aiResult.appendChild(el('p', 'ai-summary', msg));
  }

  function applyAiPlan() {
    const res = state.ai.result;
    const plan = res && res.plan;
    if (!plan || !plan.valid) return;
    const rec = plan.recommended;
    Object.assign(state.settings, {
      preset: 'custom', mode: rec.mode, colors: rec.colors, threshold: rec.threshold,
      detail: rec.detail, smooth: rec.smooth, removeBg: rec.removeBg, bgTolerance: rec.bgTolerance
    });
    const pal = rec.mode === 'color' && plan.palette.length >= 2 ? plan.palette.slice(0, 32) : [];
    syncControls();
    setPaletteOverride(pal);
    requestTrace();
    showToast(pal.length ? 'AI plan applied with its palette.' : 'AI plan applied to the trace.', 'success');
  }

  async function runAiAnalyze() {
    if (!AI_CLIENT || state.ai.busy) return;
    if (!state.source) { showToast('Add an image before running AI analysis.', 'info'); return; }
    const cfg = aiConfigFromInputs();
    saveAiConfig();
    const def = providerDef(cfg.provider);
    if (!aiEffectiveBase(cfg)) { showToast('Add the provider base URL.', 'error'); els.aiBaseUrl.focus(); return; }
    if (!cfg.model) { showToast('Add or fetch a model name.', 'error'); els.aiModel.focus(); return; }
    if (!(def && def.noKey) && !cfg.apiKey) {
      showToast('Add the API key for ' + (def ? def.name : 'this provider') + '.', 'error');
      els.aiApiKey.focus();
      return;
    }

    const jobLoad = state.loadSeq;
    state.ai.busy = true;
    state.ai.abort = new AbortController();
    updateAiRunState();
    els.aiResult.classList.add('hidden');
    try {
      const preview = cfg.smartContext ? buildAiPreviewImage() : null;
      const report = buildAiReport(preview, !!preview);
      const out = await AI_CLIENT.runAnalysis(cfg, {
        system: AI_CLIENT.buildSystemPrompt(cfg.jsonMode),
        prompt: AI_CLIENT.buildPrompt(report, !!preview),
        imageDataUrl: preview ? preview.dataUrl : null,
        jsonMode: cfg.jsonMode,
        fallbackSettings: Object.assign({}, state.settings)
      }, { signal: state.ai.abort.signal });
      if (jobLoad !== state.loadSeq) return;
      state.ai.result = out;
      renderAiResult(out);
      if (out.plan && out.plan.valid) {
        showToast(out.plan.hasChanges ? 'AI plan ready. Review it and apply.' : 'AI checked the trace. The current settings already match.', 'success');
      } else {
        showToast(cfg.jsonMode ? 'AI replied as text, not JSON. Showing the reply.' : 'AI reply ready.', 'success');
      }
    } catch (err) {
      if (jobLoad !== state.loadSeq) return;
      if (err && err.name === 'AbortError') {
        showToast('AI request cancelled.', 'info');
      } else {
        const msg = (err && err.message) ? err.message : 'AI request failed.';
        renderAiError(msg);
        showToast('AI request failed. ' + msg, 'error');
      }
    } finally {
      state.ai.busy = false;
      state.ai.abort = null;
      updateAiRunState();
    }
  }

  function cancelAi() {
    if (state.ai.abort) {
      try { state.ai.abort.abort(); } catch (err) { /* noop */ }
    }
  }

  function bindAiEvents() {
    if (!AI_CLIENT) return;
    els.aiToggle.addEventListener('click', () => setAiEnabled(!state.ai.config.enabled));
    els.aiCloseBtn.addEventListener('click', () => setAiEnabled(false));
    els.aiProvider.addEventListener('change', () => {
      const def = providerDef(els.aiProvider.value);
      const cfg = state.ai.config;
      cfg.provider = els.aiProvider.value;
      cfg.baseUrl = def ? def.baseUrl : '';
      cfg.model = def ? (def.defaultModel || '') : '';
      cfg.apiKey = '';
      cfg.extraHeaders = {};
      state.ai.models = [];
      els.aiModelList.textContent = '';
      els.aiModelsHint.textContent = def && def.noKey
        ? 'Local Ollama needs no key. Click Fetch to list your installed models.'
        : 'Fetch models to fill the list. You can also type a model name.';
      els.aiCurlHint.textContent = 'Fills provider, base URL, key and model.';
      saveAiConfig();
      syncAiUI();
    });
    const onFieldInput = () => {
      aiConfigFromInputs();
      saveAiConfig();
      updateAiRunState();
    };
    [els.aiBaseUrl, els.aiApiKey, els.aiModel, els.aiSmartContext, els.aiJsonMode].forEach((node) => {
      node.addEventListener(node.type === 'checkbox' ? 'change' : 'input', onFieldInput);
    });
    els.aiKeyToggle.addEventListener('click', () => {
      const show = els.aiApiKey.type === 'password';
      els.aiApiKey.type = show ? 'text' : 'password';
      els.aiKeyToggle.textContent = show ? 'Hide' : 'Show';
      els.aiKeyToggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
    els.aiFetchModels.addEventListener('click', fetchAiModels);
    els.aiCurlApply.addEventListener('click', applyCurlCommand);
    els.aiRunBtn.addEventListener('click', runAiAnalyze);
    els.aiCancelBtn.addEventListener('click', cancelAi);
    els.aiCurlInput.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); applyCurlCommand(); }
    });
    els.aiResult.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-ai-action]') : null;
      if (!btn) return;
      const action = btn.dataset.aiAction;
      if (action === 'apply') applyAiPlan();
      else if (action === 'dismiss') clearAiResult();
      else if (action === 'copy') {
        const text = state.ai.result ? state.ai.result.text : '';
        if (!text) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text)
            .then(() => showToast('AI reply copied.', 'success'))
            .catch(() => showToast('Could not copy the reply.', 'error'));
        } else {
          showToast('Clipboard is not available in this browser.', 'error');
        }
      }
    });
  }

  /* ---------- Event wiring ---------- */
  function bindEvents() {
    // Header
    els.brandHome.addEventListener('click', () => {
      if (!els.workspace.classList.contains('is-empty')) goHome();
    });
    els.newImageBtn.addEventListener('click', goHome);

    // Upload controls
    els.dropzone.addEventListener('click', () => els.fileInput.click());
    els.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        els.fileInput.click();
      }
    });
    els.fileInput.addEventListener('change', () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = '';
      if (file) handleFile(file);
    });
    document.querySelectorAll('.sample-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadExample(btn.dataset.sample));
    });
    bindDragAndDrop();

    // Settings
    els.presetSelect.addEventListener('change', () => applyPreset(els.presetSelect.value));

    document.querySelectorAll('input[name="mode"]').forEach((r) => {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        state.settings.mode = r.value;
        markCustom();
        refreshSettingUI();
        renderPaletteNote();
        requestTrace();
      });
    });
    els.colorsSlider.addEventListener('input', () => {
      applyColors(els.colorsSlider.value);
    });
    els.colorsNumber.addEventListener('input', () => {
      const raw = els.colorsNumber.value.trim();
      const n = Number(raw);
      if (raw === '' || !isFinite(n) || n < 2 || n > 32) {
        els.colorsNumber.classList.add('is-invalid');
        return;
      }
      applyColors(n);
    });
    els.colorsNumber.addEventListener('change', commitColorsNumber);
    els.colorsNumber.addEventListener('blur', commitColorsNumber);
    els.colorsNumber.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitColorsNumber(); }
    });
    els.clearPaletteBtn.addEventListener('click', () => {
      setPaletteOverride(null);
      requestTrace();
      showToast('AI palette cleared. Local colors are used again.', 'info');
    });
    els.thresholdSlider.addEventListener('input', () => {
      state.settings.threshold = Number(els.thresholdSlider.value);
      els.thresholdVal.textContent = String(state.settings.threshold);
      updateRangeFill(els.thresholdSlider);
      markCustom();
      scheduleTrace(220);
    });
    document.querySelectorAll('input[name="detail"]').forEach((r) => {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        state.settings.detail = r.value;
        markCustom();
        scheduleTrace(120);
      });
    });
    document.querySelectorAll('input[name="smooth"]').forEach((r) => {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        state.settings.smooth = r.value;
        markCustom();
        refreshSettingUI();
        scheduleTrace(120);
      });
    });
    els.removeBg.addEventListener('change', () => {
      state.settings.removeBg = els.removeBg.checked;
      markCustom();
      refreshSettingUI();
      requestTrace();
    });
    els.toleranceSlider.addEventListener('input', () => {
      state.settings.bgTolerance = Number(els.toleranceSlider.value);
      els.toleranceVal.textContent = String(state.settings.bgTolerance);
      updateRangeFill(els.toleranceSlider);
      markCustom();
      scheduleTrace(220);
    });

    // Export
    els.exportSvgBtn.addEventListener('click', exportSVG);
    els.exportPdfBtn.addEventListener('click', exportPDF);

    // View tabs
    viewTabs.forEach((tab, index) => {
      tab.addEventListener('click', () => setView(tab.dataset.view));
      tab.addEventListener('keydown', (e) => {
        let next = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % viewTabs.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + viewTabs.length) % viewTabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = viewTabs.length - 1;
        if (next >= 0) {
          e.preventDefault();
          setView(viewTabs[next].dataset.view);
          viewTabs[next].focus();
        }
      });
    });

    // Zoom
    els.zoomIn.addEventListener('click', () => zoomBy(1.25));
    els.zoomOut.addEventListener('click', () => zoomBy(0.8));
    els.zoomFit.addEventListener('click', fitView);
    els.zoomLevel.addEventListener('click', fitView);
    els.previewWrap.addEventListener('wheel', (e) => {
      if (!state.source) return;
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });

    // Tools
    els.toolHand.addEventListener('click', () => setErasing(false));
    els.toolErase.addEventListener('click', () => setErasing(true));
    els.brushSlider.addEventListener('input', () => setBrush(els.brushSlider.value));
    els.undoEraseBtn.addEventListener('click', undoErase);
    els.clearEraseBtn.addEventListener('click', clearErase);

    // Stage gestures
    els.stage.addEventListener('pointerdown', onStagePointerDown);
    els.stage.addEventListener('pointermove', onStagePointerMove);
    els.stage.addEventListener('pointerup', onStagePointerUp);
    els.stage.addEventListener('pointercancel', onStagePointerCancel);
    els.stage.addEventListener('dblclick', (e) => {
      if (state.erasing) return;
      if (e.target.closest && e.target.closest('.compare-divider')) return;
      fitView();
    });
    els.previewWrap.addEventListener('pointermove', (e) => {
      if (state.erasing) updateCursorAt(e.clientX, e.clientY);
    });
    els.previewWrap.addEventListener('pointerleave', () => {
      els.eraseCursor.style.display = 'none';
    });

    // Compare divider
    els.compareDivider.addEventListener('pointerdown', (e) => {
      if (!els.previewWrap.classList.contains('has-result')) return;
      e.stopPropagation();
      e.preventDefault();
      dividerPointer = e.pointerId;
      try { els.compareDivider.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      updateCompareFromX(e.clientX);
    });
    els.compareDivider.addEventListener('pointermove', (e) => {
      if (dividerPointer !== e.pointerId) return;
      updateCompareFromX(e.clientX);
    });
    const endDivider = (e) => {
      if (dividerPointer !== e.pointerId) return;
      try { els.compareDivider.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
      dividerPointer = null;
    };
    els.compareDivider.addEventListener('pointerup', endDivider);
    els.compareDivider.addEventListener('pointercancel', endDivider);
    els.compareDivider.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 2;
      let next = null;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = state.comparePos - step;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = state.comparePos + step;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = 100;
      if (next !== null) {
        e.preventDefault();
        setComparePos(next);
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || (t && t.isContentEditable)) return;
      const inWorkspace = !els.workspace.classList.contains('hidden');

      if (e.key === 'Escape') {
        if (state.erasing) { e.preventDefault(); setErasing(false); }
        return;
      }
      if (!inWorkspace) return;
      if (els.workspace.classList.contains('is-empty')) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        if (state.erasing && state.strokes.length) {
          e.preventDefault();
          undoErase();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key) {
        case 'v': case 'V': setView('vector'); break;
        case 'o': case 'O': setView('original'); break;
        case 'c': case 'C': setView('compare'); break;
        case '+': case '=': e.preventDefault(); zoomBy(1.2); break;
        case '-': case '_': e.preventDefault(); zoomBy(1 / 1.2); break;
        case '0': e.preventDefault(); fitView(); break;
        case 'h': case 'H': setErasing(false); break;
        case 'e': case 'E': setErasing(true); break;
        case '[': if (state.erasing) { e.preventDefault(); setBrush(state.brush - 4); } break;
        case ']': if (state.erasing) { e.preventDefault(); setBrush(state.brush + 4); } break;
        default: break;
      }
    });

    // Resize handling
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (state.source && !els.workspace.classList.contains('hidden')) layoutStage();
      });
      ro.observe(els.previewWrap);
    } else {
      window.addEventListener('resize', () => layoutStage());
    }
  }

  /* ---------- Init ---------- */
  async function init() {
    // In Anna the host adapter hydrates APS state before the renderer starts.
    if (window.AVTR_ANNA_READY) {
      try { await window.AVTR_ANNA_READY; } catch (err) { /* keep renderer usable */ }
    }
    drawSampleThumbs();
    state.ai.config = loadAiConfig();
    populateAiProviders();
    bindEvents();
    bindAiEvents();
    syncControls();
    syncAiUI();
    setEmptyUI(true);
    renderPaletteNote();
    syncEraseToolUI();
    updateEraseButtons();
    setComparePos(50);
    updateExportButtons();
    resetStats();
    if (typeof window.ImageTracer === 'undefined') {
      console.error('ImageTracer did not load from vendor/imagetracer.js');
    }
    if (typeof window.TraceCore === 'undefined') {
      console.error('TraceCore did not load from trace-core.js');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
