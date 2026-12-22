/* ============================================================
   AI Vector Tracer v2.1 — Focused Vector Studio UI Controller
   100% on-device. Optional AI assist is off by default.
   ============================================================ */
(() => {
  'use strict';

  /* ---------- Constants ---------- */
  const DETAILS = {
    low:    { edge: 500,  omit: 24, hint: 'Fastest trace · drops small shapes and specks.' },
    medium: { edge: 900,  omit: 12, hint: 'Good balance for photos and web graphics.' },
    high:   { edge: 1400, omit: 6,  hint: 'Crisp edges and fine detail for logos & icons.' },
    max:    { edge: 2000, omit: 2,  hint: 'Maximum precision · largest SVG output.' }
  };
  const SMOOTHS = {
    sharp:    { ltres: 0.5, qtres: 0.5, rightangle: false, smoothScale: 0.8 / 1400, smoothPasses: 1 },
    balanced: { ltres: 1,   qtres: 1,   rightangle: false, smoothScale: 1.5 / 1400, smoothPasses: 1 },
    smooth:   { ltres: 3,   qtres: 3,   rightangle: false, smoothScale: 6 / 1400,   smoothPasses: 2 }
  };
  const SMOOTH_HINTS = {
    sharp: 'Keeps corners crisp and fits edges tightly. Best for logos, type and icons.',
    balanced: 'Light smoothing that rounds tiny steps while keeping corners clear.',
    smooth: 'Rounds corners into fewer, flowing curves. Best for drawings and photos.'
  };
  const PRESETS = {
    logo:         { mode: 'color', colors: 6,  threshold: 128, invertMono: false, detail: 'high',   smooth: 'sharp',    removeBg: true,  bgTolerance: 60, speckle: 0, curve: 0 },
    illustration: { mode: 'color', colors: 16, threshold: 128, invertMono: false, detail: 'high',   smooth: 'balanced', removeBg: false, bgTolerance: 60, speckle: 0, curve: 0 },
    photo:        { mode: 'color', colors: 24, threshold: 128, invertMono: false, detail: 'medium', smooth: 'smooth',   removeBg: false, bgTolerance: 60, speckle: 0, curve: 0 },
    sketch:       { mode: 'mono',  colors: 8,  threshold: 140, invertMono: false, detail: 'high',   smooth: 'balanced', removeBg: true,  bgTolerance: 90, speckle: 0, curve: 0 }
  };
  const SAMPLE_PRESETS = { logo: 'logo', icon: 'logo', art: 'illustration', sketch: 'sketch' };
  const DEFAULTS = {
    preset: 'custom', mode: 'color', colors: 8, threshold: 128, invertMono: false,
    detail: 'high', smooth: 'balanced', removeBg: false, bgTolerance: 60,
    bgColor: null, speckle: 0, curve: 0
  };
  const DEFAULT_EXPORT = {
    precision: 1, responsive: false, minify: false, backdrop: 'none'
  };
  const MAX_FILE_BYTES = 25 * 1024 * 1024;
  const MAX_PIXELS = 60 * 1000 * 1000;
  const VIEWS = ['vector', 'original', 'compare', 'side', 'overlay'];
  const RENDERS = ['fill', 'outline', 'both'];
  const BACKDROPS = ['light', 'dark', 'white', 'black'];
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 10;
  const MAX_HISTORY = 30;

  /* ---------- DOM ---------- */
  const $ = (id) => document.getElementById(id);
  const els = {
    // Topbar
    brandHome: $('brandHome'),
    wfStepInput: $('wfStepInput'),
    wfStepTrace: $('wfStepTrace'),
    wfStepExport: $('wfStepExport'),
    fileChip: $('fileChip'),
    fileName: $('fileName'),
    fileDims: $('fileDims'),
    newImageBtn: $('newImageBtn'),
    privacyPill: $('privacyPill'),
    privacyPillText: $('privacyPillText'),
    // Canvas
    workspace: $('workspace'),
    dropzone: $('dropzone'),
    fileInput: $('fileInput'),
    previewWrap: $('previewWrap'),
    stage: $('stage'),
    originalImg: $('originalImg'),
    vectorLayer: $('vectorLayer'),
    outlineLayer: $('outlineLayer'),
    eraseOverlay: $('eraseOverlay'),
    splitRightLabel: $('splitRightLabel'),
    compareDivider: $('compareDivider'),
    comparePct: $('comparePct'),
    // Side-by-side
    sbsWrap: $('sbsWrap'),
    sbsLeftPane: $('sbsLeftPane'),
    sbsRightPane: $('sbsRightPane'),
    sbsLeftStage: $('sbsLeftStage'),
    sbsRightStage: $('sbsRightStage'),
    sbsOriginalImg: $('sbsOriginalImg'),
    sbsVectorLayer: $('sbsVectorLayer'),
    sbsOutlineLayer: $('sbsOutlineLayer'),
    sbsRightLabel: $('sbsRightLabel'),
    sbsCrossLeft: $('sbsCrossLeft'),
    sbsCrossRight: $('sbsCrossRight'),
    // Overlay / Peek / Eyedropper
    overlayBar: $('overlayBar'),
    overlaySlider: $('overlaySlider'),
    overlayVal: $('overlayVal'),
    peekBadge: $('peekBadge'),
    eyedropperBanner: $('eyedropperBanner'),
    eyedropperBannerText: $('eyedropperBannerText'),
    cancelEyedropperBtn: $('cancelEyedropperBtn'),
    // Tools & quick bar
    canvasTools: $('canvasTools'),
    toolHand: $('toolHand'),
    toolErase: $('toolErase'),
    toolWand: $('toolWand'),
    eraserOptions: $('eraserOptions'),
    brushSlider: $('brushSlider'),
    brushVal: $('brushVal'),
    undoEraseBtn: $('undoEraseBtn'),
    clearEraseBtn: $('clearEraseBtn'),
    eraseBadge: $('eraseBadge'),
    eraseBadgeText: $('eraseBadgeText'),
    editEraseBadgeBtn: $('editEraseBadgeBtn'),
    clearEraseBadgeBtn: $('clearEraseBadgeBtn'),
    eraseCursor: $('eraseCursor'),
    historyUndoBtn: $('historyUndoBtn'),
    historyRedoBtn: $('historyRedoBtn'),
    snapshotPinBtn: $('snapshotPinBtn'),
    snapshotPinLabel: $('snapshotPinLabel'),
    snapshotToggleBtn: $('snapshotToggleBtn'),
    snapshotToggleLabel: $('snapshotToggleLabel'),
    // Zoom
    zoomOut: $('zoomOut'),
    zoomIn: $('zoomIn'),
    zoomLevel: $('zoomLevel'),
    zoomFit: $('zoomFit'),
    // Messages & Footer
    previewMessage: $('previewMessage'),
    previewMessageTitle: $('previewMessageTitle'),
    previewMessageText: $('previewMessageText'),
    loadingOverlay: $('loadingOverlay'),
    loadingText: $('loadingText'),
    statColors: $('statColors'),
    statShapes: $('statShapes'),
    statSegments: $('statSegments'),
    statSize: $('statSize'),
    statTime: $('statTime'),
    traceStatus: $('traceStatus'),
    traceStatusText: $('traceStatusText'),
    traceDelta: $('traceDelta'),
    // Inspector tabs
    panelTrace: $('panelTrace'),
    panelLayers: $('panelLayers'),
    panelExport: $('panelExport'),
    layersCount: $('layersCount'),
    // Trace controls
    presetSelect: $('presetSelect'),
    resetSettingsBtn: $('resetSettingsBtn'),
    colorsField: $('colorsField'),
    colorsSlider: $('colorsSlider'),
    colorsNumber: $('colorsNumber'),
    aiPaletteNote: $('aiPaletteNote'),
    aiPaletteSwatches: $('aiPaletteSwatches'),
    clearPaletteBtn: $('clearPaletteBtn'),
    thresholdField: $('thresholdField'),
    thresholdSlider: $('thresholdSlider'),
    thresholdVal: $('thresholdVal'),
    invertMonoField: $('invertMonoField'),
    invertMono: $('invertMono'),
    modeHint: $('modeHint'),
    detailMeta: $('detailMeta'),
    detailHint: $('detailHint'),
    smoothHint: $('smoothHint'),
    removeBg: $('removeBg'),
    bgSourceRow: $('bgSourceRow'),
    bgSwatchDot: $('bgSwatchDot'),
    bgSwatchLabel: $('bgSwatchLabel'),
    bgEyedropperBtn: $('bgEyedropperBtn'),
    bgWandBtn: $('bgWandBtn'),
    bgAutoBtn: $('bgAutoBtn'),
    bgPocketRow: $('bgPocketRow'),
    bgSeedsRow: $('bgSeedsRow'),
    bgSeedsText: $('bgSeedsText'),
    bgSeedsClearBtn: $('bgSeedsClearBtn'),
    toleranceField: $('toleranceField'),
    toleranceSlider: $('toleranceSlider'),
    toleranceVal: $('toleranceVal'),
    bgFeedback: $('bgFeedback'),
    advSummaryNote: $('advSummaryNote'),
    speckleSlider: $('speckleSlider'),
    speckleVal: $('speckleVal'),
    curveSlider: $('curveSlider'),
    curveVal: $('curveVal'),
    // Layers tab
    layersList: $('layersList'),
    layersEmpty: $('layersEmpty'),
    layersShowAllBtn: $('layersShowAllBtn'),
    layersResetBtn: $('layersResetBtn'),
    // Export tab
    exportNameInput: $('exportNameInput'),
    expDims: $('expDims'),
    expViewBox: $('expViewBox'),
    expLayers: $('expLayers'),
    expShapes: $('expShapes'),
    expSegments: $('expSegments'),
    expBytes: $('expBytes'),
    expHygieneNote: $('expHygieneNote'),
    svgResponsive: $('svgResponsive'),
    svgMinify: $('svgMinify'),
    svgBackdropCustom: $('svgBackdropCustom'),
    openReviewFromTab: $('openReviewFromTab'),
    copySvgTabBtn: $('copySvgTabBtn'),
    exportPngTabBtn: $('exportPngTabBtn'),
    // Footer actions
    sizeWarning: $('sizeWarning'),
    reviewExportBtn: $('reviewExportBtn'),
    exportSvgBtn: $('exportSvgBtn'),
    exportPdfBtn: $('exportPdfBtn'),
    // Review modal
    reviewModal: $('reviewModal'),
    reviewFilePill: $('reviewFilePill'),
    reviewCloseBtn: $('reviewCloseBtn'),
    reviewCanvas: $('reviewCanvas'),
    reviewSvgHost: $('reviewSvgHost'),
    revBytes: $('revBytes'),
    revDims: $('revDims'),
    revLayers: $('revLayers'),
    revSegments: $('revSegments'),
    revWarnings: $('revWarnings'),
    rpanelOptions: $('rpanelOptions'),
    rpanelCode: $('rpanelCode'),
    revNameInput: $('revNameInput'),
    revResponsive: $('revResponsive'),
    revMinify: $('revMinify'),
    revSwatches: $('revSwatches'),
    revLayersNote: $('revLayersNote'),
    revCodeMeta: $('revCodeMeta'),
    revCodeViewer: $('revCodeViewer'),
    copyCodeBtn: $('copyCodeBtn'),
    revCopyBtn: $('revCopyBtn'),
    revPngBtn: $('revPngBtn'),
    revPdfBtn: $('revPdfBtn'),
    revSvgBtn: $('revSvgBtn'),
    // Toasts
    toastContainer: $('toastContainer'),
    // AI assist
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
  const renderBtns = Array.from(document.querySelectorAll('[data-render]'));
  const backdropDots = Array.from(document.querySelectorAll('[data-backdrop]'));
  const inspectorTabs = Array.from(document.querySelectorAll('.inspector-tab'));
  const presetCards = Array.from(document.querySelectorAll('.preset-card'));
  const reviewTabs = Array.from(document.querySelectorAll('.review-tab'));
  const rBackdropDots = Array.from(document.querySelectorAll('[data-rbackdrop]'));
  const rRenderBtns = Array.from(document.querySelectorAll('[data-rrender]'));

  /* ---------- State ---------- */
  const state = {
    settings: Object.assign({}, DEFAULTS),
    exportOpts: Object.assign({}, DEFAULT_EXPORT),
    source: null,
    releaseSource: null,
    sampleCanvas: null,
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
    lastMetrics: null,
    hiddenLayers: new Set(),
    colorOverrides: {},
    highlightLayer: null,
    soloLayer: null,
    strokes: [],
    bgSeeds: [],
    liveStroke: null,
    erasing: false,
    pickingBg: false,
    wandingBg: false,
    bgRowRevealed: false,
    brush: 24,
    view: 'vector',
    renderMode: 'fill',
    backdrop: 'light',
    overlayOpacity: 0.65,
    peeking: false,
    reviewBackdrop: 'light',
    reviewRender: 'fill',
    reviewOpen: false,
    inspectorTab: 'trace',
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
    snapshot: null,
    viewingSnapshot: false,
    history: [],
    historyIdx: -1,
    applyingHistory: false,
    ai: { config: null, models: [], result: null, busy: false, abort: null }
  };

  let traceTimer = 0;
  let loadingDelay = 0;
  let deltaTimer = 0;
  let overlayOwner = null;
  let dragDepth = 0;
  let dividerPointer = null;
  let spaceHeld = false;

  /* ---------- Small Utilities ---------- */
  const svgUtils = () => (window.TraceCore && window.TraceCore.svgUtils) ? window.TraceCore.svgUtils : null;
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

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
    const ms = duration || (type === 'error' ? 5000 : 3000);
    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 200);
    }, ms);
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  /* ---------- History (Undo / Redo) ---------- */
  function captureHistoryEntry() {
    return {
      settings: Object.assign({}, state.settings),
      paletteOverride: state.paletteOverride ? state.paletteOverride.slice() : null,
      strokes: state.strokes.map((s) => ({ r: s.r, pts: s.pts.slice() })),
      bgSeeds: state.bgSeeds.map((s) => ({ x: s.x, y: s.y })),
      hiddenLayers: Array.from(state.hiddenLayers),
      colorOverrides: Object.assign({}, state.colorOverrides)
    };
  }

  function entriesEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function pushHistory() {
    if (state.applyingHistory || !state.source) return;
    const snap = captureHistoryEntry();
    if (state.historyIdx >= 0 && entriesEqual(state.history[state.historyIdx], snap)) {
      updateHistoryButtons();
      return;
    }
    state.history = state.history.slice(0, state.historyIdx + 1);
    state.history.push(snap);
    if (state.history.length > MAX_HISTORY) {
      state.history.shift();
    }
    state.historyIdx = state.history.length - 1;
    updateHistoryButtons();
  }

  function restoreHistoryEntry(entry, retrace) {
    state.applyingHistory = true;
    Object.assign(state.settings, entry.settings);
    state.paletteOverride = entry.paletteOverride ? entry.paletteOverride.slice() : null;
    state.strokes = entry.strokes.map((s) => ({ r: s.r, pts: s.pts.slice() }));
    state.bgSeeds = (entry.bgSeeds || []).map((s) => ({ x: s.x, y: s.y }));
    state.hiddenLayers = new Set(entry.hiddenLayers || []);
    state.colorOverrides = Object.assign({}, entry.colorOverrides || {});
    state.soloLayer = null;
    syncControls();
    renderPaletteNote();
    updateEraseButtons();
    renderEraseOverlay();
    state.applyingHistory = false;
    updateHistoryButtons();
    if (retrace) {
      requestTrace({ skipHistory: true });
    } else {
      refreshRenderedVector();
    }
  }

  function undoHistory() {
    if (state.historyIdx <= 0) return;
    const prev = state.history[state.historyIdx];
    state.historyIdx--;
    const target = state.history[state.historyIdx];
    const needsRetrace = JSON.stringify(prev.settings) !== JSON.stringify(target.settings)
      || JSON.stringify(prev.strokes) !== JSON.stringify(target.strokes)
      || JSON.stringify(prev.bgSeeds) !== JSON.stringify(target.bgSeeds)
      || JSON.stringify(prev.paletteOverride) !== JSON.stringify(target.paletteOverride);
    restoreHistoryEntry(target, needsRetrace);
    showToast('Undid last change.', 'info', 1800);
  }

  function redoHistory() {
    if (state.historyIdx >= state.history.length - 1) return;
    const prev = state.history[state.historyIdx];
    state.historyIdx++;
    const target = state.history[state.historyIdx];
    const needsRetrace = JSON.stringify(prev.settings) !== JSON.stringify(target.settings)
      || JSON.stringify(prev.strokes) !== JSON.stringify(target.strokes)
      || JSON.stringify(prev.bgSeeds) !== JSON.stringify(target.bgSeeds)
      || JSON.stringify(prev.paletteOverride) !== JSON.stringify(target.paletteOverride);
    restoreHistoryEntry(target, needsRetrace);
    showToast('Redid change.', 'info', 1800);
  }

  function updateHistoryButtons() {
    const hasSrc = !!state.source;
    els.historyUndoBtn.disabled = !hasSrc || state.historyIdx <= 0;
    els.historyRedoBtn.disabled = !hasSrc || state.historyIdx >= state.history.length - 1;
  }

  /* ---------- Workflow Stepper ---------- */
  function updateWorkflowSteps() {
    const hasSource = !!state.source;
    const hasResult = !!state.result;
    els.wfStepInput.classList.toggle('is-active', !hasSource);
    els.wfStepInput.classList.toggle('is-done', hasSource);
    els.wfStepTrace.classList.toggle('is-active', hasSource && !state.reviewOpen);
    els.wfStepTrace.classList.toggle('is-done', hasResult && state.reviewOpen);
    els.wfStepExport.classList.toggle('is-active', state.reviewOpen);
    els.wfStepExport.disabled = !hasResult;
  }

  /* ---------- Loading Overlay ---------- */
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

  /* ---------- Active SVG & Post-processing ---------- */
  function getActiveRawResult() {
    if (state.viewingSnapshot && state.snapshot) return state.snapshot.result;
    return state.result;
  }

  function getExportSvg(overrideOpts) {
    const res = state.result;
    if (!res) return '';
    const utils = svgUtils();
    if (!utils) return res.svg;
    const opts = Object.assign({
      hiddenLayers: state.hiddenLayers,
      colorOverrides: state.colorOverrides,
      precision: state.exportOpts.precision,
      responsive: state.exportOpts.responsive,
      minify: state.exportOpts.minify,
      backdrop: state.exportOpts.backdrop
    }, overrideOpts || {});
    return utils.transformSvg(res.svg, opts);
  }

  function refreshRenderedVector() {
    const activeRes = getActiveRawResult();
    if (!activeRes) return;
    const utils = svgUtils();
    const isSnap = state.viewingSnapshot && !!state.snapshot;
    const hidden = isSnap ? new Set() : state.hiddenLayers;
    const overrides = isSnap ? {} : state.colorOverrides;
    const highlight = isSnap ? null : state.highlightLayer;

    const fillSvg = utils
      ? utils.transformSvg(activeRes.svg, {
          hiddenLayers: hidden,
          colorOverrides: overrides,
          precision: 1,
          responsive: false,
          minify: true,
          backdrop: 'none',
          highlightLayer: highlight
        })
      : activeRes.svg;

    const outlineSvg = utils
      ? utils.transformSvg(activeRes.svg, {
          hiddenLayers: hidden,
          colorOverrides: overrides,
          precision: 1,
          responsive: false,
          minify: true,
          backdrop: 'none',
          outline: true,
          outlineDark: state.backdrop === 'dark' || state.backdrop === 'black',
          highlightLayer: highlight
        })
      : '';

    els.vectorLayer.innerHTML = fillSvg;
    els.sbsVectorLayer.innerHTML = fillSvg;
    els.outlineLayer.innerHTML = outlineSvg;
    els.sbsOutlineLayer.innerHTML = outlineSvg;

    const svgEl = els.vectorLayer.querySelector('svg');
    if (svgEl) {
      svgEl.style.width = '100%';
      svgEl.style.height = '100%';
      svgEl.setAttribute('focusable', 'false');
      state.svgElement = svgEl;
    }

    const label = isSnap ? 'Snapshot A' : 'Vector';
    els.splitRightLabel.textContent = label;
    els.sbsRightLabel.textContent = label;

    updateStatsAndSummary();
    if (state.reviewOpen) renderReviewModal();
  }

  function updateStatsAndSummary() {
    const res = state.result;
    if (!res) {
      resetStats();
      els.expDims.textContent = '–';
      els.expViewBox.textContent = '–';
      els.expLayers.textContent = '–';
      els.expShapes.textContent = '–';
      els.expSegments.textContent = '–';
      els.expBytes.textContent = '–';
      els.expHygieneNote.classList.add('hidden');
      els.layersCount.classList.add('hidden');
      return;
    }
    const utils = svgUtils();
    const outSvg = getExportSvg();
    const measured = utils ? utils.measureSvg(outSvg) : {
      bytes: new Blob([outSvg]).size,
      layers: res.colors,
      segments: res.segments || 0,
      width: String(state.imageW),
      height: String(state.imageH),
      viewBox: `0 0 ${res.workingWidth} ${res.workingHeight}`
    };
    state.svgBytes = measured.bytes;

    // Visible shape count
    let visibleShapes = 0;
    const stats = res.layerStats || [];
    stats.forEach((l) => {
      if (!state.hiddenLayers.has(l.index)) visibleShapes += l.shapes;
    });
    if (!stats.length) visibleShapes = res.shapes;

    els.statColors.textContent = String(measured.layers);
    els.statShapes.textContent = Number(visibleShapes).toLocaleString('en-US');
    els.statSegments.textContent = Number(measured.segments).toLocaleString('en-US');
    els.statSize.textContent = formatBytes(measured.bytes);
    els.statTime.textContent = res.ms >= 1000 ? (res.ms / 1000).toFixed(2) + ' s' : res.ms + ' ms';

    // Layers badge
    els.layersCount.textContent = String(res.colors);
    els.layersCount.classList.toggle('hidden', res.colors === 0);

    // Export tab summary
    els.expDims.textContent = state.imageW + ' × ' + state.imageH + ' px';
    els.expViewBox.textContent = measured.viewBox || '–';
    els.expLayers.textContent = measured.layers + (state.hiddenLayers.size ? ' (' + state.hiddenLayers.size + ' hidden)' : '');
    els.expShapes.textContent = Number(visibleShapes).toLocaleString('en-US');
    els.expSegments.textContent = Number(measured.segments).toLocaleString('en-US');
    els.expBytes.textContent = formatBytes(measured.bytes);

    // Hygiene notes
    const warnings = [];
    if (measured.layers === 0) warnings.push('All layers are hidden. Enable at least one layer before exporting.');
    if (measured.bytes > 500 * 1024) warnings.push('Large file (' + formatBytes(measured.bytes) + '). Try 0-dec precision, fewer colors, or lower Detail.');
    if (measured.segments > 2500) warnings.push('High path complexity (' + measured.segments.toLocaleString('en-US') + ' segments). Raising Smoothness simplifies curves.');
    if (warnings.length) {
      els.expHygieneNote.textContent = warnings[0];
      els.expHygieneNote.classList.remove('hidden');
    } else {
      els.expHygieneNote.classList.add('hidden');
    }

    const big = measured.bytes > 4 * 1024 * 1024;
    els.sizeWarning.classList.toggle('hidden', !big);
    els.sizeWarning.textContent = big
      ? 'Large SVG (' + formatBytes(measured.bytes) + '). Lower Detail or colors for smoother editing.'
      : '';
  }

  /* ---------- Change Delta Badge ---------- */
  function showDeltaBadge(prev, next) {
    if (!prev || !next) {
      els.traceDelta.classList.add('hidden');
      return;
    }
    const dBytes = next.bytes - prev.bytes;
    const dShapes = next.shapes - prev.shapes;
    const dColors = next.colors - prev.colors;
    const parts = [];
    if (Math.abs(dBytes) >= 100) {
      parts.push((dBytes > 0 ? '+' : '−') + formatBytes(Math.abs(dBytes)));
    }
    if (dShapes !== 0) {
      parts.push((dShapes > 0 ? '+' : '−') + Math.abs(dShapes) + ' shapes');
    }
    if (dColors !== 0) {
      parts.push((dColors > 0 ? '+' : '−') + Math.abs(dColors) + ' colors');
    }
    if (!parts.length) {
      els.traceDelta.classList.add('hidden');
      return;
    }
    els.traceDelta.textContent = parts.join(' · ');
    els.traceDelta.classList.remove('hidden', 'is-better', 'is-heavier');
    if (dBytes < -200 || (dBytes <= 0 && dShapes < 0)) {
      els.traceDelta.classList.add('is-better');
    } else if (dBytes > 1024 || dShapes > 12) {
      els.traceDelta.classList.add('is-heavier');
    }
    clearTimeout(deltaTimer);
    deltaTimer = setTimeout(() => {
      els.traceDelta.classList.add('hidden');
    }, 6500);
  }

  /* ---------- Inspector Tabs ---------- */
  function setInspectorTab(name) {
    if (!['trace', 'layers', 'export'].includes(name)) return;
    state.inspectorTab = name;
    inspectorTabs.forEach((tab) => {
      const active = tab.dataset.itab === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    els.panelTrace.classList.toggle('hidden', name !== 'trace');
    els.panelLayers.classList.toggle('hidden', name !== 'layers');
    els.panelExport.classList.toggle('hidden', name !== 'export');
    if (name === 'layers') renderLayersList();
    if (name === 'export') updateStatsAndSummary();
  }

  /* ---------- Layers Panel ---------- */
  function renderLayersList() {
    const res = state.result;
    const list = els.layersList;
    list.textContent = '';
    if (!res || !res.layerStats || !res.layerStats.length) {
      list.appendChild(el('div', 'layers-empty', 'Trace an image to inspect, hide, solo, or recolor each SVG <path> layer.'));
      els.layersShowAllBtn.disabled = true;
      els.layersResetBtn.disabled = true;
      return;
    }

    const hasHidden = state.hiddenLayers.size > 0;
    const hasEdits = hasHidden || Object.keys(state.colorOverrides).length > 0;
    els.layersShowAllBtn.disabled = !hasHidden;
    els.layersResetBtn.disabled = !hasEdits;

    res.layerStats.forEach((layer) => {
      const idx = layer.index;
      const isHidden = state.hiddenLayers.has(idx);
      const isSolo = state.soloLayer === idx;
      const activeHex = state.colorOverrides[idx] || layer.color;
      const isRecolored = !!state.colorOverrides[idx] && state.colorOverrides[idx].toLowerCase() !== layer.color.toLowerCase();

      const row = el('div', 'layer-row' + (isHidden ? ' is-hidden' : '') + (isRecolored ? ' is-edited' : ''));
      row.dataset.layerIdx = String(idx);

      // Color swatch with native color input
      const swWrap = el('label', 'layer-swatch-wrap');
      swWrap.style.background = activeHex;
      swWrap.title = 'Click to recolor ' + activeHex.toUpperCase();
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = activeHex;
      picker.setAttribute('aria-label', 'Recolor layer ' + (idx + 1));
      picker.addEventListener('input', () => {
        swWrap.style.background = picker.value;
        state.colorOverrides[idx] = picker.value;
        hexBtn.textContent = picker.value.toUpperCase();
        refreshRenderedVector();
      });
      picker.addEventListener('change', () => {
        state.colorOverrides[idx] = picker.value;
        pushHistory();
        renderLayersList();
      });
      swWrap.appendChild(picker);

      // Meta column
      const meta = el('div', 'layer-meta');
      const top = el('div', 'layer-top');
      const hexBtn = el('button', 'layer-hex', activeHex.toUpperCase());
      hexBtn.type = 'button';
      hexBtn.title = 'Copy hex color';
      hexBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(activeHex.toUpperCase())
            .then(() => showToast('Copied ' + activeHex.toUpperCase(), 'success', 1600))
            .catch(() => {});
        }
      });
      const sub = el('span', 'layer-sub', layer.shapes + (layer.shapes === 1 ? ' shape' : ' shapes') + ' · ' + layer.share + '%');
      top.appendChild(hexBtn);
      top.appendChild(sub);

      const bar = el('div', 'layer-bar');
      const fill = document.createElement('i');
      fill.style.width = Math.max(3, Math.min(100, layer.share)) + '%';
      fill.style.background = activeHex;
      bar.appendChild(fill);
      meta.appendChild(top);
      meta.appendChild(bar);

      // Action buttons (Solo + Hide/Show)
      const btns = el('div', 'layer-btns');
      const soloBtn = el('button', 'layer-icon-btn' + (isSolo ? ' is-active' : ''), 'S');
      soloBtn.type = 'button';
      soloBtn.title = isSolo ? 'Exit solo' : 'Solo this layer';
      soloBtn.setAttribute('aria-pressed', String(isSolo));
      soloBtn.setAttribute('aria-label', isSolo ? 'Exit solo for layer ' + (idx + 1) : 'Solo layer ' + (idx + 1));
      soloBtn.addEventListener('click', () => {
        state.highlightLayer = null;
        if (state.soloLayer === idx) {
          state.soloLayer = null;
          state.hiddenLayers.clear();
        } else {
          state.soloLayer = idx;
          state.hiddenLayers = new Set();
          res.layerStats.forEach((other) => {
            if (other.index !== idx) state.hiddenLayers.add(other.index);
          });
        }
        pushHistory();
        renderLayersList();
        refreshRenderedVector();
      });

      const eyeBtn = el('button', 'layer-icon-btn' + (isHidden ? '' : ' is-active'));
      eyeBtn.type = 'button';
      eyeBtn.title = isHidden ? 'Show layer' : 'Hide layer';
      eyeBtn.setAttribute('aria-pressed', String(!isHidden));
      eyeBtn.setAttribute('aria-label', isHidden ? 'Show layer ' + (idx + 1) : 'Hide layer ' + (idx + 1));
      eyeBtn.innerHTML = isHidden
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.77 21.77 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19"/><path d="M1 1l22 22"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z"/><circle cx="12" cy="12" r="3"/></svg>';
      eyeBtn.addEventListener('click', () => {
        state.highlightLayer = null;
        state.soloLayer = null;
        if (state.hiddenLayers.has(idx)) state.hiddenLayers.delete(idx);
        else state.hiddenLayers.add(idx);
        pushHistory();
        renderLayersList();
        refreshRenderedVector();
      });

      btns.appendChild(soloBtn);
      btns.appendChild(eyeBtn);

      row.addEventListener('mouseenter', () => {
        if (isHidden) return;
        state.highlightLayer = idx;
        refreshRenderedVector();
      });
      row.addEventListener('mouseleave', () => {
        if (state.highlightLayer !== null) {
          state.highlightLayer = null;
          refreshRenderedVector();
        }
      });

      row.appendChild(swWrap);
      row.appendChild(meta);
      row.appendChild(btns);
      list.appendChild(row);
    });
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
      r.checked = (String(r.value) === String(value));
    });
  }

  function markCustom() {
    if (state.settings.preset !== 'custom') {
      state.settings.preset = 'custom';
      els.presetSelect.value = 'custom';
      syncPresetCards();
    }
  }

  function syncPresetCards() {
    presetCards.forEach((card) => {
      card.classList.toggle('is-active', card.dataset.preset === state.settings.preset);
    });
  }

  function refreshBgSwatch() {
    const customHex = state.settings.bgColor;
    const detected = state.result && state.result.detectedBg;
    const displayHex = customHex || detected || '#ffffff';
    els.bgSwatchDot.style.background = displayHex;
    els.bgSwatchLabel.textContent = customHex ? customHex.toUpperCase() + ' (picked)' : (detected ? detected.toUpperCase() + ' (auto)' : 'Auto border');
    els.bgAutoBtn.classList.toggle('hidden', !customHex);
  }

  // The pocket-wand row sits deep in the scrollable Trace panel; on shorter
  // windows it lands below the fold where the non-scrolling footer eats the
  // clicks (the button looks dead). Bring it into view when it becomes relevant.
  function revealBgPocketRow() {
    const row = els.bgPocketRow;
    if (!row || typeof row.scrollIntoView !== 'function') return;
    try { row.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (err) {}
  }

  function refreshSettingUI() {
    const s = state.settings;
    els.colorsNumber.value = String(s.colors);
    els.colorsNumber.classList.remove('is-invalid');
    els.thresholdVal.textContent = String(s.threshold);
    els.toleranceVal.textContent = String(s.bgTolerance);
    els.invertMono.checked = !!s.invertMono;
    els.colorsField.classList.toggle('hidden', s.mode !== 'color');
    els.thresholdField.classList.toggle('hidden', s.mode !== 'mono');
    els.invertMonoField.classList.toggle('hidden', s.mode !== 'mono');
    els.modeHint.textContent = s.mode === 'mono'
      ? 'Pure black & white paths — ideal for line art, stamps and signatures.'
      : 'One editable <path> layer per color.';
    const dObj = DETAILS[s.detail] || DETAILS.high;
    els.detailMeta.textContent = dObj.edge + ' px';
    els.detailHint.textContent = dObj.hint;
    els.smoothHint.textContent = SMOOTH_HINTS[s.smooth] || '';
    els.toleranceField.classList.toggle('hidden', !s.removeBg);
    els.bgSourceRow.classList.toggle('hidden', !s.removeBg);
    if (!s.removeBg) els.bgFeedback.classList.add('hidden');
    els.brushVal.textContent = String(state.brush);
    els.speckleVal.textContent = s.speckle > 0 ? s.speckle + ' px' : 'Auto';
    els.curveVal.textContent = s.curve > 0 ? String(s.curve) : 'Auto';
    const hasAdv = s.speckle > 0 || s.curve > 0;
    els.advSummaryNote.textContent = hasAdv ? 'Custom' : 'Auto';
    refreshBgSwatch();
    const seedN = state.bgSeeds.length;
    els.bgSeedsRow.classList.toggle('hidden', seedN === 0);
    els.bgSeedsText.textContent = seedN + (seedN === 1 ? ' pocket removed' : ' pockets removed');
    syncPresetCards();
    [els.colorsSlider, els.thresholdSlider, els.toleranceSlider, els.brushSlider, els.speckleSlider, els.curveSlider, els.overlaySlider].forEach(updateRangeFill);
  }

  function syncControls() {
    const s = state.settings;
    els.presetSelect.value = s.preset;
    setRadio('mode', s.mode);
    setRadio('detail', s.detail);
    setRadio('smooth', s.smooth);
    els.colorsSlider.value = String(s.colors);
    els.colorsNumber.value = String(s.colors);
    els.thresholdSlider.value = String(s.threshold);
    els.invertMono.checked = !!s.invertMono;
    els.toleranceSlider.value = String(s.bgTolerance);
    els.removeBg.checked = !!s.removeBg;
    els.speckleSlider.value = String(s.speckle || 0);
    els.curveSlider.value = String(s.curve || 0);
    els.brushSlider.value = String(state.brush);
    refreshSettingUI();
  }

  function applyPreset(name) {
    if (name === 'custom') return;
    const preset = PRESETS[name];
    if (!preset) return;
    Object.assign(state.settings, preset, { preset: name, bgColor: null });
    setPaletteOverride(null);
    syncControls();
    requestTrace();
  }

  function resetSettings() {
    Object.assign(state.settings, DEFAULTS);
    setPaletteOverride(null);
    state.hiddenLayers.clear();
    state.colorOverrides = {};
    state.soloLayer = null;
    syncControls();
    requestTrace();
    showToast('Trace settings reset to defaults.', 'info', 2000);
  }

  /* ---------- Preview message / stats / export buttons ---------- */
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
    els.statSegments.textContent = '–';
    els.statSize.textContent = '–';
    els.statTime.textContent = '–';
    els.traceDelta.classList.add('hidden');
  }
  function updateExportButtons() {
    const off = state.busy || state.exporting || !state.result;
    [els.exportSvgBtn, els.exportPdfBtn, els.reviewExportBtn, els.openReviewFromTab,
     els.copySvgTabBtn, els.exportPngTabBtn, els.snapshotPinBtn].forEach((b) => {
      if (b) b.disabled = off;
    });
    updateWorkflowSteps();
  }

  /* ---------- Empty UI toggle ---------- */
  function setEmptyUI(empty) {
    els.workspace.classList.toggle('is-empty', !!empty);
    els.previewWrap.classList.toggle('is-empty', !!empty);
    viewTabs.forEach((tab) => { tab.disabled = !!empty; });
    renderBtns.forEach((btn) => { btn.disabled = !!empty; });
    backdropDots.forEach((dot) => { dot.disabled = !!empty; });
    [els.zoomOut, els.zoomIn, els.zoomLevel, els.zoomFit, els.toolHand, els.toolErase, els.toolWand, els.brushSlider, els.bgWandBtn].forEach((n) => {
      if (n) n.disabled = !!empty;
    });
    if (empty) {
      setView('vector');
      els.overlayBar.hidden = true;
      els.snapshotToggleBtn.hidden = true;
      els.eraseBadge.hidden = true;
      state.snapshot = null;
      state.viewingSnapshot = false;
    }
    updateHistoryButtons();
    updateAiRunState();
    updateWorkflowSteps();
  }

  /* ---------- AI Palette Note ---------- */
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

  /* ---------- Colors Numeric + Slider ---------- */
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
    scheduleTrace(200);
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

  /* ---------- View / Render / Backdrop ---------- */
  function setView(view, opts = {}) {
    if (!VIEWS.includes(view)) return;
    if (state.erasing && view !== 'vector') setErasing(false);
    if (state.pickingBg && (view === 'side')) setPickingBg(false);
    if (state.wandingBg && (view === 'side')) setWandingBg(false);
    state.view = view;
    els.previewWrap.dataset.view = view;
    els.overlayBar.hidden = view !== 'overlay' || !state.source;
    viewTabs.forEach((tab) => {
      const active = tab.dataset.view === view;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    els.previewWrap.setAttribute('aria-labelledby', 'tab-' + view);
    if (view === 'side') {
      layoutStage();
    } else if (opts.force) {
      renderEraseOverlay();
    }
    applyTransform();
  }

  function setRenderMode(mode) {
    if (!RENDERS.includes(mode)) return;
    state.renderMode = mode;
    els.previewWrap.dataset.render = mode;
    renderBtns.forEach((b) => {
      const active = b.dataset.render === mode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  function setBackdrop(bd) {
    if (!BACKDROPS.includes(bd)) return;
    state.backdrop = bd;
    els.previewWrap.dataset.backdrop = bd;
    backdropDots.forEach((d) => {
      const active = d.dataset.backdrop === bd;
      d.classList.toggle('is-active', active);
      d.setAttribute('aria-pressed', String(active));
    });
    if (state.result) refreshRenderedVector();
  }

  /* ---------- Zoom & Transform ---------- */
  function applyTransform() {
    const t = 'translate(' + state.panX + 'px,' + state.panY + 'px) scale(' + state.zoom + ')';
    els.stage.style.transform = t;
    els.sbsLeftStage.style.transform = t;
    els.sbsRightStage.style.transform = t;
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
    const wrap = els.previewWrap;
    const cs = getComputedStyle(wrap);
    const availW = Math.max(1, wrap.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
    const availH = Math.max(1, wrap.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0));

    // Main stage
    const scale = Math.min(availW / state.imageW, availH / state.imageH);
    const fw = Math.max(1, Math.round(state.imageW * scale));
    const fh = Math.max(1, Math.round(state.imageH * scale));
    state.fitW = fw;
    state.fitH = fh;
    els.stage.style.width = fw + 'px';
    els.stage.style.height = fh + 'px';

    // Side-by-side stages (half width minus gap)
    const sbsW = Math.max(1, (availW - 24) / 2);
    const sbsScale = Math.min(sbsW / state.imageW, availH / state.imageH);
    const sw = Math.max(1, Math.round(state.imageW * sbsScale));
    const sh = Math.max(1, Math.round(state.imageH * sbsScale));
    els.sbsLeftStage.style.width = sw + 'px';
    els.sbsLeftStage.style.height = sh + 'px';
    els.sbsRightStage.style.width = sw + 'px';
    els.sbsRightStage.style.height = sh + 'px';

    applyTransform();
    renderEraseOverlay();
    refreshCursor();
  }

  /* ---------- Background Eyedropper & Pocket Wand ---------- */
  function setPickingBg(on) {
    if (on && !state.source) return;
    state.pickingBg = !!on;
    if (on) {
      state.wandingBg = false;
      if (state.erasing) setErasing(false);
      if (state.view === 'side') setView('original');
    }
    syncBgToolUI();
  }

  function setWandingBg(on) {
    if (on && !state.source) {
      showToast('Load an image first to remove pockets.', 'info', 2000);
      return;
    }
    const next = !!on;
    if (next === state.wandingBg) return;
    state.wandingBg = next;
    if (state.wandingBg) {
      state.pickingBg = false;
      if (state.erasing) setErasing(false);
      if (state.view === 'side') setView('vector');
      showToast('Pocket wand active — click any remaining background area on the image.', 'info', 2800);
    }
    syncBgToolUI();
  }

  function syncBgToolUI() {
    const any = state.pickingBg || state.wandingBg;
    els.bgEyedropperBtn.classList.toggle('is-active', state.pickingBg);
    els.bgEyedropperBtn.setAttribute('aria-pressed', String(state.pickingBg));
    els.bgWandBtn.classList.toggle('is-active', state.wandingBg);
    els.bgWandBtn.setAttribute('aria-pressed', String(state.wandingBg));
    const wandSpan = els.bgWandBtn.querySelector('span');
    if (wandSpan) wandSpan.textContent = state.wandingBg ? 'Done picking' : 'Remove pocket';
    if (els.toolWand) {
      els.toolWand.classList.toggle('is-active', state.wandingBg);
      els.toolWand.setAttribute('aria-pressed', String(state.wandingBg));
    }
    els.toolHand.classList.toggle('is-active', !state.erasing && !state.wandingBg);
    els.toolHand.setAttribute('aria-pressed', String(!state.erasing && !state.wandingBg));
    if (state.wandingBg) {
      els.eyedropperBannerText.textContent = 'Click any remaining background pocket to remove it · Done when finished';
    } else if (state.pickingBg) {
      els.eyedropperBannerText.textContent = 'Click the background color on the image to remove';
    }
    els.eyedropperBanner.hidden = !any;
    els.previewWrap.classList.toggle('is-eyedropper', any);
  }

  function sampleColorAtStagePoint(normX, normY) {
    if (!state.source || !state.imageW || !state.imageH) return null;
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const sx = clamp(Math.floor(normX * state.imageW), 0, state.imageW - 1);
    const sy = clamp(Math.floor(normY * state.imageH), 0, state.imageH - 1);
    ctx.drawImage(state.source, sx, sy, 1, 1, 0, 0, 1, 1);
    const px = ctx.getImageData(0, 0, 1, 1).data;
    if (px[3] < 32) return null;
    return '#' + [px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /* ---------- Eraser Overlay ---------- */
  function brushNorm() {
    return state.brush / Math.max(state.fitW || 1, state.fitH || 1);
  }
  function drawOverlayStroke(ctx, stroke, fw, fh) {
    const pts = stroke.pts || [];
    const n = Math.floor(pts.length / 2);
    if (!n) return;
    const rPx = Math.max(1, stroke.r * Math.max(fw, fh));
    ctx.lineWidth = Math.max(1.5, rPx * 2);
    if (n === 1) {
      ctx.beginPath(); ctx.arc(pts[0] * fw, pts[1] * fh, rPx, 0, Math.PI * 2); ctx.fill();
      return;
    }
    ctx.beginPath(); ctx.moveTo(pts[0] * fw, pts[1] * fh);
    for (let i = 1; i < n; i++) ctx.lineTo(pts[i * 2] * fw, pts[i * 2 + 1] * fh);
    ctx.stroke();
  }
  function renderEraseOverlay() {
    const canvas = els.eraseOverlay;
    const fw = state.fitW || 0, fh = state.fitH || 0;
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
    if (!state.erasing || !state.source) { els.eraseCursor.style.display = 'none'; return; }
    const r = els.stage.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) {
      els.eraseCursor.style.display = 'none'; return;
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
    const count = state.strokes.length;
    const none = count === 0;
    els.undoEraseBtn.disabled = none;
    els.clearEraseBtn.disabled = none;
    els.eraseBadge.hidden = none || state.erasing || !state.source;
    els.eraseBadgeText.textContent = count + (count === 1 ? ' mask stroke' : ' mask strokes');
  }
  function syncEraseToolUI() {
    els.toolHand.classList.toggle('is-active', !state.erasing && !state.wandingBg);
    els.toolHand.setAttribute('aria-pressed', String(!state.erasing && !state.wandingBg));
    els.toolErase.classList.toggle('is-active', state.erasing);
    els.toolErase.setAttribute('aria-pressed', String(state.erasing));
    els.eraserOptions.hidden = !state.erasing;
    els.previewWrap.classList.toggle('is-erasing', state.erasing);
    if (!state.erasing) els.eraseCursor.style.display = 'none';
    updateEraseButtons();
  }
  function cancelGesture() {
    const g = state.gesture;
    if (!g) return;
    try { els.stage.releasePointerCapture(g.pointerId); } catch (err) {}
    state.gesture = null;
    els.previewWrap.classList.remove('is-panning');
  }
  function setErasing(on) {
    if (on) {
      if (!state.source) return;
      if (state.pickingBg || state.wandingBg) { state.pickingBg = false; state.wandingBg = false; syncBgToolUI(); }
      if (state.view !== 'vector') setView('vector');
      if (state.erasing) return;
    } else if (!state.erasing) {
      syncEraseToolUI(); return;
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

  /* ---------- Snapshot A/B ---------- */
  function pinSnapshot() {
    if (!state.result) return;
    state.snapshot = {
      result: state.result,
      label: state.settings.mode === 'mono'
        ? 'B&W · thr ' + state.settings.threshold
        : state.result.colors + ' colors · ' + state.settings.smooth
    };
    state.viewingSnapshot = false;
    els.snapshotPinLabel.textContent = 'Re-pin A';
    els.snapshotToggleBtn.hidden = false;
    els.snapshotToggleBtn.classList.remove('is-active');
    els.snapshotToggleBtn.setAttribute('aria-pressed', 'false');
    els.snapshotToggleLabel.textContent = 'View A';
    els.snapshotToggleBtn.title = 'Compare with pinned Snapshot A (' + state.snapshot.label + ')';
    showToast('Pinned Snapshot A (' + state.snapshot.label + '). Tweak settings and toggle View A to compare.', 'success', 3600);
  }
  function toggleSnapshotView() {
    if (!state.snapshot) return;
    state.viewingSnapshot = !state.viewingSnapshot;
    els.snapshotToggleBtn.classList.toggle('is-active', state.viewingSnapshot);
    els.snapshotToggleBtn.setAttribute('aria-pressed', String(state.viewingSnapshot));
    els.snapshotToggleLabel.textContent = state.viewingSnapshot ? 'Viewing A' : 'View A';
    refreshRenderedVector();
  }

  /* ---------- Compare Divider ---------- */
  function setComparePos(pct) {
    state.comparePos = clamp(pct, 0, 100);
    els.previewWrap.style.setProperty('--compare', state.comparePos + '%');
    els.compareDivider.style.left = state.comparePos + '%';
    const p = Math.round(state.comparePos);
    els.comparePct.textContent = p + '%';
    els.compareDivider.setAttribute('aria-valuenow', String(p));
    els.compareDivider.setAttribute('aria-valuetext', p + '% original on left, ' + (100 - p) + '% vector on right');
  }
  function updateCompareFromX(clientX) {
    const r = els.stage.getBoundingClientRect();
    setComparePos(Math.round(clamp(((clientX - r.left) / (r.width || 1)) * 100, 0, 100) * 10) / 10);
  }

  /* ---------- Stage & SBS Pointer Gestures ---------- */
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
      const dx = (p.x - s.pts[(n - 1) * 2]) * p.rect.width;
      const dy = (p.y - s.pts[(n - 1) * 2 + 1]) * p.rect.height;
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

    if (state.wandingBg) {
      const p = stagePoint(e);
      state.bgSeeds.push({ x: round4(p.x), y: round4(p.y) });
      refreshSettingUI();
      requestTrace();
      showToast('Removing clicked pocket…', 'info', 1400);
      return;
    }

    if (state.pickingBg) {
      const p = stagePoint(e);
      const picked = sampleColorAtStagePoint(p.x, p.y);
      setPickingBg(false);
      if (picked) {
        state.settings.bgColor = picked;
        state.settings.removeBg = true;
        markCustom();
        syncControls();
        requestTrace();
        showToast('Background target set to ' + picked.toUpperCase(), 'success');
      } else {
        showToast('That spot is already transparent. Pick a solid background color.', 'info');
      }
      return;
    }

    if (state.erasing) {
      const p = stagePoint(e);
      state.gesture = { type: 'erase', pointerId: e.pointerId };
      state.liveStroke = { r: brushNorm(), pts: [round4(p.x), round4(p.y)] };
      try { els.stage.setPointerCapture(e.pointerId); } catch (err) {}
      renderEraseOverlay();
      updateCursorAt(e.clientX, e.clientY);
    } else {
      state.gesture = { type: 'pan', pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, panX: state.panX, panY: state.panY };
      try { els.stage.setPointerCapture(e.pointerId); } catch (err) {}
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
    try { els.stage.releasePointerCapture(e.pointerId); } catch (err) {}
    state.gesture = null;
    if (g.type === 'pan') { els.previewWrap.classList.remove('is-panning'); return; }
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
    try { els.stage.releasePointerCapture(e.pointerId); } catch (err) {}
    state.gesture = null;
    els.previewWrap.classList.remove('is-panning');
    if (g.type === 'erase') { state.liveStroke = null; renderEraseOverlay(); }
  }

  /* Side-by-side synced pan & mirrored crosshair */
  function bindSbsPane(pane, otherCross, ownCross) {
    pane.addEventListener('pointerdown', (e) => {
      if (!state.source || state.gesture) return;
      state.gesture = { type: 'sbs-pan', pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, panX: state.panX, panY: state.panY, el: pane };
      try { pane.setPointerCapture(e.pointerId); } catch (err) {}
      els.previewWrap.classList.add('is-panning');
    });
    pane.addEventListener('pointermove', (e) => {
      const r = pane.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      otherCross.style.left = x + 'px';
      otherCross.style.top = y + 'px';
      otherCross.style.display = 'block';
      ownCross.style.display = 'none';
      const g = state.gesture;
      if (g && g.type === 'sbs-pan' && g.pointerId === e.pointerId) {
        state.panX = g.panX + (e.clientX - g.startX);
        state.panY = g.panY + (e.clientY - g.startY);
        applyTransform();
      }
    });
    pane.addEventListener('pointerleave', () => {
      otherCross.style.display = 'none';
      ownCross.style.display = 'none';
    });
    const end = (e) => {
      const g = state.gesture;
      if (!g || g.type !== 'sbs-pan' || g.pointerId !== e.pointerId) return;
      try { pane.releasePointerCapture(e.pointerId); } catch (err) {}
      state.gesture = null;
      els.previewWrap.classList.remove('is-panning');
    };
    pane.addEventListener('pointerup', end);
    pane.addEventListener('pointercancel', end);
  }

  /* ---------- Trace Client (Web Worker with fallback) ---------- */
  function runOnMainThread(payload) {
    if (!window.TraceCore || !window.ImageTracer) {
      throw new Error('The tracing engine did not load. Reload the page and try again.');
    }
    return window.TraceCore.trace(payload, window.ImageTracer);
  }

  class TraceClient {
    constructor() { this.worker = null; this.workerBroken = false; this.seq = 0; this.cancelPending = null; }
    abort() {
      if (this.cancelPending) { const c = this.cancelPending; this.cancelPending = null; c(); }
      if (this.worker) { try { this.worker.terminate(); } catch (err) {} this.worker = null; }
    }
    run(payload) {
      this.abort();
      const seq = ++this.seq;
      if (this.workerBroken) {
        return new Promise((resolve, reject) => {
          setTimeout(() => { try { resolve(runOnMainThread(payload)); } catch (err) { reject(err); } }, 16);
        });
      }
      return new Promise((resolve, reject) => {
        let worker;
        try { worker = new Worker('trace-worker.js?v=2.1.1'); }
        catch (err) {
          this.workerBroken = true;
          setTimeout(() => { try { resolve(runOnMainThread(payload)); } catch (e) { reject(e); } }, 16);
          return;
        }
        this.worker = worker;
        let settled = false;
        const cancelPending = () => { if (!settled) { settled = true; reject(new Error('Trace cancelled.')); } };
        this.cancelPending = cancelPending;
        const finish = (isErr, val) => {
          if (settled) return;
          settled = true;
          if (this.cancelPending === cancelPending) this.cancelPending = null;
          if (this.worker === worker) { try { worker.terminate(); } catch (err) {} this.worker = null; }
          if (isErr) reject(val); else resolve(val);
        };
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.id !== seq) return;
          if (msg.error) finish(true, new Error(msg.error)); else finish(false, msg.result);
        };
        worker.onerror = (ev) => {
          if (settled) return;
          if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
          if (this.worker === worker) { try { worker.terminate(); } catch (err) {} this.worker = null; }
          this.workerBroken = true;
          settled = true;
          if (this.cancelPending === cancelPending) this.cancelPending = null;
          setTimeout(() => { try { resolve(runOnMainThread(payload)); } catch (err) { reject(err); } }, 16);
        };
        try { worker.postMessage(Object.assign({}, payload, { id: seq })); } catch (err) { finish(true, err); }
      });
    }
  }
  const traceClient = new TraceClient();

  /* ---------- Trace Pipeline ---------- */
  function buildWorkingRaster() {
    const detail = DETAILS[state.settings.detail] || DETAILS.high;
    const maxOrig = Math.max(state.imageW, state.imageH);
    const scale = Math.min(4, detail.edge / maxOrig);
    const w = Math.max(1, Math.round(state.imageW * scale));
    const h = Math.max(1, Math.round(state.imageH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('This browser could not prepare the image for tracing.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.source, 0, 0, w, h);
    return { data: ctx.getImageData(0, 0, w, h).data, width: w, height: h, scale };
  }

  function buildTracePayload(raster) {
    const s = state.settings;
    const smooth = SMOOTHS[s.smooth] || SMOOTHS.balanced;
    const detail = DETAILS[s.detail] || DETAILS.high;
    const side = Math.max(raster.width, raster.height);
    const smoothPx = smooth.smoothScale ? Math.max(0.1, Math.round(side * smooth.smoothScale * 10) / 10) : 0;
    const tolOverride = s.curve > 0 ? Number(s.curve) : null;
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
      invertMono: !!s.invertMono,
      ltres: tolOverride !== null ? tolOverride : smooth.ltres,
      qtres: tolOverride !== null ? tolOverride : smooth.qtres,
      rightangle: smooth.rightangle,
      smooth: smoothPx,
      smoothPasses: smooth.smoothPasses,
      pathomit: detail.omit,
      speckle: s.speckle > 0 ? Number(s.speckle) : null,
      removeBg: !!s.removeBg,
      bgTolerance: s.bgTolerance,
      bgColor: s.bgColor || null,
      bgSeeds: state.bgSeeds.map((sd) => ({ x: sd.x, y: sd.y })),
      palette: state.paletteOverride ? state.paletteOverride.slice() : null,
      strokes: state.strokes.map((st) => ({ r: st.r, pts: st.pts.slice() }))
    };
  }

  function showTracingUI() {
    els.previewWrap.classList.add('is-busy');
    els.previewWrap.setAttribute('aria-busy', 'true');
    els.traceStatus.classList.remove('hidden');
    els.traceStatusText.textContent = 'Tracing…';
    updateExportButtons();
    clearTimeout(loadingDelay);
    // Keep fast traces clean with the inline footer pill; show canvas overlay only for slow traces.
    loadingDelay = setTimeout(() => {
      if (state.busy && !state.exporting) {
        els.loadingOverlay.setAttribute('aria-hidden', 'false');
        showOverlay('Tracing image…', 'trace');
      }
    }, 450);
  }

  function hideTracingUI() {
    els.previewWrap.classList.remove('is-busy');
    els.previewWrap.setAttribute('aria-busy', 'false');
    els.traceStatus.classList.add('hidden');
    els.loadingOverlay.setAttribute('aria-hidden', 'true');
    clearTimeout(loadingDelay);
    hideOverlay('trace');
  }

  function applyTraceResult(result, opts = {}) {
    const prevMetrics = state.lastMetrics;
    state.result = result;
    // Clear stale layer indices if palette size shrank
    const maxLayers = (result.layerStats || []).length;
    Array.from(state.hiddenLayers).forEach((idx) => { if (idx >= maxLayers) state.hiddenLayers.delete(idx); });
    Object.keys(state.colorOverrides).forEach((k) => { if (Number(k) >= maxLayers) delete state.colorOverrides[k]; });
    if (state.soloLayer !== null && state.soloLayer >= maxLayers) state.soloLayer = null;

    els.previewWrap.classList.add('has-result');
    hidePreviewMessage();
    refreshBgSwatch();

    // Helpful feedback if Remove background found nothing to remove
    if (state.settings.removeBg && result.bgRemovedPixels === 0) {
      els.bgFeedback.textContent = 'No edge pixels matched. Try raising Tolerance or click Pick to choose the background color.';
      els.bgFeedback.classList.remove('hidden');
    } else {
      els.bgFeedback.classList.add('hidden');
    }

    refreshRenderedVector();
    renderLayersList();

    // First trace with background removal on (e.g. via a preset): make sure the
    // pocket wand is actually reachable in the settings panel.
    if (state.settings.removeBg && !state.bgRowRevealed) {
      state.bgRowRevealed = true;
      revealBgPocketRow();
    }

    const nextMetrics = {
      bytes: state.svgBytes,
      shapes: result.shapes,
      colors: result.colors
    };
    if (prevMetrics && !opts.isFirst) {
      showDeltaBadge(prevMetrics, nextMetrics);
    }
    state.lastMetrics = nextMetrics;
    updateExportButtons();
    if (!opts.skipHistory) pushHistory();
  }

  function failTrace(err) {
    state.result = null;
    state.svgElement = null;
    state.svgBytes = 0;
    els.vectorLayer.innerHTML = '';
    els.outlineLayer.innerHTML = '';
    els.sbsVectorLayer.innerHTML = '';
    els.sbsOutlineLayer.innerHTML = '';
    els.previewWrap.classList.remove('has-result');
    resetStats();
    updateStatsAndSummary();
    renderLayersList();
    updateExportButtons();
    const message = (err && err.message) ? err.message : 'Adjust the settings and try again.';
    showPreviewMessage('Nothing to trace', message);
    showToast(message, 'error');
  }

  async function requestTrace(opts = {}) {
    if (!state.source) return;
    if (state.exporting || state.busy) { state.queued = true; return; }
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
      applyTraceResult(result, opts);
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

  function scheduleTrace(delay = 200) {
    if (!state.source) return;
    clearTimeout(traceTimer);
    traceTimer = setTimeout(() => { traceTimer = 0; requestTrace(); }, delay);
  }

  /* ---------- Review & Export Modal ---------- */
  function highlightSvgMarkup(svg) {
    const escaped = String(svg || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    // Limit syntax highlight work on huge SVGs so UI stays snappy
    if (escaped.length > 60000) return escaped;
    return escaped.replace(/(&lt;\/?)([\w:-]+)([\s\S]*?)(\/?&gt;)/g, (_, open, tag, attrs, close) => {
      const hiAttrs = attrs.replace(/([\w:-]+)=(&quot;|")([^"]*?)(\2)/g,
        '<span class="tok-attr">$1</span>=<span class="tok-val">"$3"</span>');
      return '<span class="tok-pun">' + open + '</span><span class="tok-tag">' + tag + '</span>' + hiAttrs + '<span class="tok-pun">' + close + '</span>';
    });
  }

  function syncExportInputs() {
    els.exportNameInput.value = state.fileName;
    els.revNameInput.value = state.fileName;
    els.reviewFilePill.textContent = state.fileName + '.svg';
    setRadio('svgPrecision', String(state.exportOpts.precision));
    setRadio('revPrecision', String(state.exportOpts.precision));
    els.svgResponsive.checked = !!state.exportOpts.responsive;
    els.revResponsive.checked = !!state.exportOpts.responsive;
    els.svgMinify.checked = !!state.exportOpts.minify;
    els.revMinify.checked = !!state.exportOpts.minify;

    document.querySelectorAll('[data-expbg]').forEach((b) => {
      const on = b.dataset.expbg === state.exportOpts.backdrop;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('[data-revbg]').forEach((b) => {
      const on = b.dataset.revbg === state.exportOpts.backdrop;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function renderReviewModal() {
    if (!state.result) return;
    const utils = svgUtils();
    const outSvg = getExportSvg();
    const previewSvg = utils
      ? utils.transformSvg(state.result.svg, {
          hiddenLayers: state.hiddenLayers,
          colorOverrides: state.colorOverrides,
          precision: state.exportOpts.precision,
          responsive: false,
          minify: true,
          backdrop: state.exportOpts.backdrop,
          outline: state.reviewRender === 'outline',
          outlineDark: state.reviewBackdrop === 'dark' || state.reviewBackdrop === 'black'
        })
      : outSvg;

    els.reviewCanvas.dataset.backdrop = state.reviewBackdrop;
    els.reviewSvgHost.innerHTML = previewSvg;
    const measured = utils ? utils.measureSvg(outSvg) : {
      bytes: new Blob([outSvg]).size, layers: state.result.colors, segments: state.result.segments || 0, viewBox: ''
    };
    els.revBytes.textContent = formatBytes(measured.bytes);
    els.revDims.textContent = state.exportOpts.responsive ? 'Responsive' : (state.imageW + ' × ' + state.imageH);
    els.revLayers.textContent = String(measured.layers);
    els.revSegments.textContent = Number(measured.segments).toLocaleString('en-US');

    // Swatches summary
    els.revSwatches.textContent = '';
    measured.palette.forEach((hex) => {
      const s = el('i', 'rev-swatch');
      s.style.background = hex;
      s.title = hex.toUpperCase();
      els.revSwatches.appendChild(s);
    });
    const hiddenN = state.hiddenLayers.size;
    els.revLayersNote.textContent = hiddenN
      ? measured.layers + ' included · ' + hiddenN + ' hidden in Layers tab excluded from export.'
      : measured.layers + ' editable <path> layer' + (measured.layers === 1 ? '' : 's') + '.';

    // Hygiene warnings
    const warns = [];
    if (measured.layers === 0) warns.push('Warning: all layers are hidden — exported SVG will be empty.');
    if (measured.bytes > 500 * 1024) warns.push('Tip: file is over 500 KB. Lower precision to 0 dec or reduce colors to shrink it.');
    if (warns.length) {
      els.revWarnings.textContent = warns.join(' ');
      els.revWarnings.classList.remove('hidden');
    } else {
      els.revWarnings.classList.add('hidden');
    }

    // Source code tab
    const lines = outSvg.split('\n').length;
    els.revCodeMeta.textContent = lines + (lines === 1 ? ' line' : ' lines') + ' · ' + formatBytes(measured.bytes);
    if (outSvg.length > 120000) {
      els.revCodeViewer.textContent = outSvg.slice(0, 120000) + '\n\n… (truncated for display; Download or Copy gets the full SVG)';
    } else {
      els.revCodeViewer.innerHTML = highlightSvgMarkup(outSvg);
    }
    syncExportInputs();
  }

  function openReviewModal(tab = 'options') {
    if (!state.result) return;
    state.reviewOpen = true;
    els.reviewModal.classList.remove('hidden');
    setReviewTab(tab);
    renderReviewModal();
    updateWorkflowSteps();
  }
  function closeReviewModal() {
    state.reviewOpen = false;
    els.reviewModal.classList.add('hidden');
    updateWorkflowSteps();
  }
  function setReviewTab(tab) {
    reviewTabs.forEach((t) => {
      const active = t.dataset.rtab === tab;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    els.rpanelOptions.classList.toggle('hidden', tab !== 'options');
    els.rpanelCode.classList.toggle('hidden', tab !== 'code');
  }

  /* ---------- Downloads & Clipboard ---------- */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportSVG() {
    if (!state.result) { showToast('Trace an image before downloading.', 'info'); return; }
    const outSvg = getExportSvg();
    downloadBlob(new Blob([outSvg], { type: 'image/svg+xml;charset=utf-8' }), state.fileName + '.svg');
    showToast('Saved ' + state.fileName + '.svg (' + formatBytes(new Blob([outSvg]).size) + ')', 'success');
  }

  function copySVG() {
    if (!state.result) return;
    const outSvg = getExportSvg();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(outSvg)
        .then(() => showToast('SVG markup copied (' + formatBytes(new Blob([outSvg]).size) + ')', 'success'))
        .catch(() => showToast('Clipboard write blocked by browser.', 'error'));
    } else {
      showToast('Clipboard is not available in this browser.', 'error');
    }
  }

  function exportPNG() {
    if (!state.result) return;
    const outSvg = getExportSvg({ responsive: false });
    const scale = 2;
    const w = Math.max(1, state.imageW * scale);
    const h = Math.max(1, state.imageH * scale);
    const svgBlob = new Blob([outSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob((blob) => {
        if (!blob) { showToast('Could not export PNG.', 'error'); return; }
        downloadBlob(blob, state.fileName + '-2x.png');
        showToast('Saved ' + state.fileName + '-2x.png', 'success');
      }, 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); showToast('PNG export failed.', 'error'); };
    img.src = url;
  }

  const pdfLibs = { loading: null, ready: false };
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load ' + src + '.'));
      document.head.appendChild(s);
    });
  }
  async function ensurePdfLibs() {
    if (pdfLibs.ready) return;
    if (!pdfLibs.loading) {
      pdfLibs.loading = (async () => {
        if (!window.jspdf || !window.jspdf.jsPDF) await loadScript('vendor/jspdf.umd.min.js');
        if (!window.jspdf || !window.jspdf.jsPDF) throw new Error('PDF library failed to initialise.');
        if (!pdfLibs.svgLoaded) { await loadScript('vendor/svg2pdf.umd.min.js'); pdfLibs.svgLoaded = true; }
        pdfLibs.ready = true;
      })().catch((err) => { pdfLibs.loading = null; throw err; });
    }
    await pdfLibs.loading;
  }
  async function exportPDF() {
    if (!state.result) { showToast('Trace an image before downloading.', 'info'); return; }
    if (state.busy || state.exporting) return;
    state.exporting = true;
    updateExportButtons();
    showOverlay('Building vector PDF…', 'pdf');
    let clone = null;
    try {
      await ensurePdfLibs();
      const { jsPDF } = window.jspdf;
      const outSvg = getExportSvg({ responsive: false });
      const holder = document.createElement('div');
      holder.innerHTML = outSvg;
      clone = holder.querySelector('svg');
      if (!clone) throw new Error('Could not prepare SVG for PDF.');
      clone.setAttribute('data-pdf-clone', 'true');
      clone.style.position = 'fixed'; clone.style.left = '-100000px'; clone.style.top = '0';
      clone.style.width = state.imageW + 'px'; clone.style.height = state.imageH + 'px';
      document.body.appendChild(clone);
      const ptW = state.imageW * 72 / 96;
      const ptH = state.imageH * 72 / 96;
      const pdf = new jsPDF({ orientation: ptW > ptH ? 'landscape' : 'portrait', unit: 'pt', format: [ptW, ptH], compress: true });
      if (typeof pdf.svg !== 'function') throw new Error('Vector PDF renderer unavailable.');
      await pdf.svg(clone, { x: 0, y: 0, width: ptW, height: ptH });
      pdf.save(state.fileName + '.pdf');
      showToast('Saved ' + state.fileName + '.pdf', 'success');
    } catch (err) {
      showToast('PDF export failed. ' + (err.message || ''), 'error');
    } finally {
      if (clone) clone.remove();
      document.querySelectorAll('svg[data-pdf-clone]').forEach((n) => n.remove());
      state.exporting = false;
      hideOverlay('pdf');
      updateExportButtons();
      if (state.queued) { state.queued = false; requestTrace(); }
    }
  }

  /* ---------- Image Loading ---------- */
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
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => { if (bmp.close) bmp.close(); } };
    } catch (e) {}
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => { if (bmp.close) bmp.close(); } };
    } catch (e) {}
    const url = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(url);
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('This image has no readable size.');
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
    } catch (err) { URL.revokeObjectURL(url); throw err; }
  }
  function stopCurrentWork() {
    clearTimeout(traceTimer); traceTimer = 0;
    clearTimeout(loadingDelay);
    traceClient.abort();
    state.jobSeq++; state.busy = false; state.queued = false; state.exporting = false; state.gesture = null;
    hideOverlay(); els.traceStatus.classList.add('hidden');
  }

  async function handleFile(file) {
    if (!file) return;
    if (!isImageFile(file)) { showToast('Use PNG, JPG, WEBP, GIF, BMP or SVG.', 'error'); return; }
    if (file.size > MAX_FILE_BYTES) { showToast('File too large (limit 25 MB).', 'error'); return; }
    const loadId = ++state.loadSeq;
    let decoded;
    try { decoded = await decodeImage(file); }
    catch (err) { if (loadId === state.loadSeq) showToast(err.message || 'Could not open image.', 'error'); return; }
    if (loadId !== state.loadSeq) { decoded.release(); return; }
    if (decoded.width * decoded.height > MAX_PIXELS) { decoded.release(); showToast('Image exceeds 60 megapixels.', 'error'); return; }

    if (state.ai.abort) { try { state.ai.abort.abort(); } catch (e) {} }
    stopCurrentWork();
    if (state.releaseSource) { try { state.releaseSource(); } catch (e) {} state.releaseSource = null; }
    if (state.originalUrl) { URL.revokeObjectURL(state.originalUrl); state.originalUrl = ''; }

    state.source = decoded.source;
    state.releaseSource = decoded.release;
    state.imageW = decoded.width;
    state.imageH = decoded.height;
    state.originalUrl = URL.createObjectURL(file);
    els.originalImg.src = state.originalUrl;
    els.sbsOriginalImg.src = state.originalUrl;
    els.originalImg.alt = 'Original: ' + (file.name || 'Pasted image');

    state.file = file;
    state.fileName = baseName(file.name || 'vector-artwork');
    clearAiResult();
    setPaletteOverride(null);
    state.result = null; state.svgElement = null; state.svgBytes = 0; state.lastMetrics = null;
    state.hiddenLayers.clear(); state.colorOverrides = {}; state.soloLayer = null; state.highlightLayer = null;
    state.strokes = []; state.bgSeeds = []; state.liveStroke = null; state.erasing = false; state.pickingBg = false; state.wandingBg = false;
    state.snapshot = null; state.viewingSnapshot = false;
    state.history = []; state.historyIdx = -1;
    state.settings.bgColor = null;
    state.zoom = 1; state.panX = 0; state.panY = 0; state.comparePos = 50;

    els.vectorLayer.innerHTML = ''; els.outlineLayer.innerHTML = '';
    els.sbsVectorLayer.innerHTML = ''; els.sbsOutlineLayer.innerHTML = '';
    els.previewWrap.classList.remove('has-result', 'is-busy', 'is-panning', 'is-erasing', 'is-eyedropper');
    els.eyedropperBanner.hidden = true;
    els.snapshotPinLabel.textContent = 'Pin A';
    els.snapshotToggleBtn.hidden = true;
    setComparePos(50);
    hidePreviewMessage();
    resetStats();
    syncExportInputs();
    updateExportButtons();
    syncEraseToolUI();
    setView('vector', { force: true });

    els.fileChip.classList.remove('hidden');
    els.fileChip.title = file.name || 'Pasted image';
    els.fileName.textContent = file.name || 'Pasted image';
    els.fileDims.textContent = state.imageW + '×' + state.imageH;
    els.newImageBtn.classList.remove('hidden');
    setEmptyUI(false);
    document.body.classList.remove('is-dragging');
    els.dropzone.classList.remove('is-dragover');

    layoutStage();
    requestAnimationFrame(() => layoutStage());
    requestTrace({ isFirst: true });
  }

  function goHome() {
    state.loadSeq++;
    if (state.ai.abort) { try { state.ai.abort.abort(); } catch (e) {} }
    stopCurrentWork();
    closeReviewModal();
    setPickingBg(false);
    setWandingBg(false);
    state.erasing = false; state.liveStroke = null;
    if (state.releaseSource) { try { state.releaseSource(); } catch (e) {} state.releaseSource = null; }
    if (state.originalUrl) { URL.revokeObjectURL(state.originalUrl); state.originalUrl = ''; }
    state.source = null; state.file = null; state.fileName = 'vector-artwork';
    state.imageW = 0; state.imageH = 0; state.result = null; state.svgElement = null;
    state.svgBytes = 0; state.lastMetrics = null; state.strokes = []; state.bgSeeds = []; state.bgRowRevealed = false;
    state.hiddenLayers.clear(); state.colorOverrides = {}; state.soloLayer = null;
    state.history = []; state.historyIdx = -1;
    els.originalImg.removeAttribute('src'); els.sbsOriginalImg.removeAttribute('src');
    els.vectorLayer.innerHTML = ''; els.outlineLayer.innerHTML = '';
    els.sbsVectorLayer.innerHTML = ''; els.sbsOutlineLayer.innerHTML = '';
    els.fileInput.value = '';
    els.previewWrap.classList.remove('has-result', 'is-busy', 'is-panning', 'is-erasing');
    els.fileChip.classList.add('hidden');
    els.newImageBtn.classList.add('hidden');
    els.bgFeedback.classList.add('hidden');
    clearAiResult();
    setPaletteOverride(null);
    setComparePos(50);
    setEmptyUI(true);
    setInspectorTab('trace');
    hidePreviewMessage();
    resetStats();
    updateStatsAndSummary();
    renderLayersList();
    updateExportButtons();
    syncEraseToolUI();
  }

  /* ---------- Sample Artwork (deterministic, local) ---------- */
  function pathRoundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y); ctx.closePath();
  }
  function drawSample(type, ctx, s) {
    ctx.clearRect(0, 0, s, s); ctx.save();
    if (type === 'logo') {
      const cream = '#F5F0E6', navy = '#1B2B3F', orange = '#E8622C';
      ctx.fillStyle = cream; ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = navy; ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cream; ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = orange; ctx.beginPath(); ctx.arc(s * 0.575, s * 0.335, s * 0.062, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(s * 0.5, s * 0.4, s * 0.19, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = navy; ctx.beginPath();
      ctx.moveTo(s * 0.27, s * 0.53); ctx.lineTo(s * 0.43, s * 0.325);
      ctx.lineTo(s * 0.50, s * 0.41); ctx.lineTo(s * 0.56, s * 0.35);
      ctx.lineTo(s * 0.73, s * 0.53); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = navy; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(s * 0.07) + 'px "Segoe UI", Arial, sans-serif';
      ctx.fillText('NORTH & CO.', s * 0.5, s * 0.765);
      ctx.fillStyle = orange; ctx.fillRect(s * 0.425, s * 0.824, s * 0.15, Math.max(1.5, s * 0.012));
    } else if (type === 'icon') {
      ctx.fillStyle = '#F3F1FA'; ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#3D4AE8'; pathRoundRect(ctx, s * 0.14, s * 0.13, s * 0.68, s * 0.68, s * 0.16); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath();
      ctx.moveTo(s * 0.56, s * 0.22); ctx.lineTo(s * 0.35, s * 0.53);
      ctx.lineTo(s * 0.49, s * 0.53); ctx.lineTo(s * 0.43, s * 0.74);
      ctx.lineTo(s * 0.66, s * 0.44); ctx.lineTo(s * 0.52, s * 0.44); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#FF6B4A'; ctx.beginPath(); ctx.arc(s * 0.76, s * 0.76, s * 0.095, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(s * 0.76, s * 0.76, s * 0.036, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'art') {
      const sand = '#F2E8D5', teal = '#1F6F78', orange = '#F0642C', navy = '#1B2B3F';
      ctx.fillStyle = sand; ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = orange;
      for (let i = 0; i < 3; i++) { pathRoundRect(ctx, s * 0.09, s * (0.11 + i * 0.045), s * (0.16 - i * 0.03), s * 0.018, s * 0.009); ctx.fill(); }
      ctx.fillStyle = teal; ctx.beginPath(); ctx.moveTo(s * 0.14, s * 0.86); ctx.lineTo(s * 0.14, s * 0.5);
      ctx.arc(s * 0.5, s * 0.5, s * 0.36, Math.PI, 0, false); ctx.lineTo(s * 0.86, s * 0.86); ctx.closePath(); ctx.fill();
      ctx.fillStyle = orange; ctx.beginPath(); ctx.arc(s * 0.745, s * 0.235, s * 0.095, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sand; ctx.beginPath(); ctx.moveTo(s * 0.29, s * 0.86); ctx.lineTo(s * 0.29, s * 0.5);
      ctx.arc(s * 0.5, s * 0.5, s * 0.21, Math.PI, 0, false); ctx.lineTo(s * 0.71, s * 0.86); ctx.closePath(); ctx.fill();
      ctx.fillStyle = navy; ctx.beginPath(); ctx.arc(s * 0.5, s * 0.86, s * 0.13, Math.PI, 0, false); ctx.closePath(); ctx.fill();
    } else if (type === 'sketch') {
      ctx.fillStyle = '#FBF8F1'; ctx.fillRect(0, 0, s, s);
      const main = Math.max(1.2, s * 0.011), ink = '#23211D';
      ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = main;
      const seg = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1 * s, y1 * s); ctx.lineTo(x2 * s, y2 * s); ctx.stroke(); };
      const rrect = (x1, y1, x2, y2) => { seg(x1, y1, x2, y1); seg(x2, y1, x2, y2); seg(x2, y2, x1, y2); seg(x1, y2, x1, y1); };
      const circ = (cx, cy, r) => { ctx.beginPath(); ctx.arc(cx * s, cy * s, r * s, 0, Math.PI * 2); ctx.stroke(); };
      seg(0.1, 0.84, 0.9, 0.84); seg(0.27, 0.49, 0.27, 0.84); seg(0.65, 0.49, 0.65, 0.84);
      seg(0.21, 0.5, 0.46, 0.28); seg(0.46, 0.28, 0.71, 0.5); rrect(0.57, 0.35, 0.63, 0.44);
      rrect(0.42, 0.64, 0.53, 0.84); rrect(0.31, 0.55, 0.39, 0.63); seg(0.35, 0.55, 0.35, 0.63); seg(0.31, 0.59, 0.39, 0.59);
      rrect(0.54, 0.55, 0.62, 0.63); seg(0.58, 0.55, 0.58, 0.63); seg(0.54, 0.59, 0.62, 0.59);
      circ(0.16, 0.2, 0.065);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        seg(0.16 + Math.cos(a) * 0.095, 0.2 + Math.sin(a) * 0.095, 0.16 + Math.cos(a) * 0.13, 0.2 + Math.sin(a) * 0.13);
      }
      seg(0.8, 0.84, 0.8, 0.62); seg(0.8, 0.72, 0.74, 0.65); seg(0.8, 0.68, 0.86, 0.62);
      circ(0.8, 0.52, 0.1); circ(0.73, 0.59, 0.075); circ(0.87, 0.59, 0.075);
    }
    ctx.restore();
  }
  function drawSampleThumbs() {
    document.querySelectorAll('.sample-thumb').forEach((canvas) => {
      const ctx = canvas.getContext('2d');
      if (ctx) drawSample(canvas.dataset.thumb, ctx, canvas.width);
    });
  }
  function loadExample(type) {
    const presetName = SAMPLE_PRESETS[type];
    if (!presetName) return;
    Object.assign(state.settings, PRESETS[presetName], { preset: presetName, bgColor: null });
    syncControls();
    const canvas = document.createElement('canvas');
    canvas.width = 900; canvas.height = 900;
    drawSample(type, canvas.getContext('2d'), 900);
    canvas.toBlob((blob) => {
      if (!blob) { showToast('Could not create sample image.', 'error'); return; }
      handleFile(new File([blob], 'sample-' + type + '.png', { type: 'image/png' }));
    }, 'image/png');
  }

  /* ---------- Drag, Drop & Paste ---------- */
  function hasFilePayload(e) {
    const dt = e.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length) return true;
    return !!(dt.types && Array.from(dt.types).includes('Files'));
  }
  function firstImageFile(fileList) {
    if (!fileList) return null;
    for (let i = 0; i < fileList.length; i++) if (isImageFile(fileList[i])) return fileList[i];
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
      e.preventDefault(); dragDepth++; document.body.classList.add('is-dragging');
      if (els.workspace.classList.contains('is-empty')) els.dropzone.classList.add('is-dragover');
    });
    window.addEventListener('dragover', (e) => {
      if (!hasFilePayload(e)) return; e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
    });
    window.addEventListener('dragleave', () => {
      if (!document.body.classList.contains('is-dragging')) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) clearDragUI();
    });
    window.addEventListener('drop', (e) => {
      if (!hasFilePayload(e)) return;
      e.preventDefault(); const files = e.dataTransfer.files; clearDragUI();
      const file = firstImageFile(files);
      if (file) handleFile(file); else showToast('Drop PNG, JPG, WEBP, GIF, BMP or SVG.', 'error');
    });
    window.addEventListener('blur', clearDragUI);
    document.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && items[i].type && items[i].type.startsWith('image/')) {
          const f = items[i].getAsFile();
          if (f) { e.preventDefault(); handleFile(f); break; }
        }
      }
    });
  }

  /* ---------- AI Assist (optional, APS-safe in Anna) ---------- */
  const AI_STORE_KEY = 'vectorTracer.ai.v2';
  const AI_CLIENT = window.AiClient || null;

  function defaultAiConfig() {
    const def = (AI_CLIENT && AI_CLIENT.PROVIDERS.openai) || { baseUrl: 'https://api.openai.com/v1', defaultModel: '' };
    return { enabled: false, provider: 'openai', baseUrl: def.baseUrl, apiKey: '', model: def.defaultModel || '', smartContext: true, jsonMode: true, extraHeaders: {} };
  }
  function loadAiConfig() {
    let saved = null;
    if (window.AVTR_ANNA && window.AVTR_ANNA_AI_CONFIG) {
      try { saved = JSON.parse(JSON.stringify(window.AVTR_ANNA_AI_CONFIG)); } catch (e) { saved = window.AVTR_ANNA_AI_CONFIG; }
    } else if (!window.AVTR_ANNA) {
      try { saved = JSON.parse(localStorage.getItem(AI_STORE_KEY) || 'null'); } catch (e) { saved = null; }
    }
    if (!saved || typeof saved !== 'object') return defaultAiConfig();
    return AI_CLIENT ? AI_CLIENT.normalizeConfig(Object.assign(defaultAiConfig(), saved)) : defaultAiConfig();
  }
  function saveAiConfig() {
    const cfg = state.ai.config;
    if (window.AVTR_ANNA && window.AVTR_ANNA_AI_STORAGE) { window.AVTR_ANNA_AI_STORAGE.set(cfg); return; }
    if (!window.AVTR_ANNA) {
      try { localStorage.setItem(AI_STORE_KEY, JSON.stringify(cfg)); } catch (e) {}
    }
  }
  function providerDef(id) { return (AI_CLIENT && AI_CLIENT.PROVIDERS && AI_CLIENT.PROVIDERS[id]) || null; }
  function aiEffectiveBase(cfg) { const def = providerDef(cfg.provider); return String(cfg.baseUrl || (def && def.baseUrl) || '').trim(); }
  function aiHostLabel(cfg) { try { return new URL(aiEffectiveBase(cfg || state.ai.config)).host; } catch (e) { return 'your provider'; } }
  function populateAiProviders() {
    els.aiProvider.textContent = '';
    (AI_CLIENT ? AI_CLIENT.providerList() : []).forEach((p) => {
      const opt = document.createElement('option'); opt.value = p.id; opt.textContent = p.name; els.aiProvider.appendChild(opt);
    });
  }
  function aiConfigFromInputs() {
    const c = state.ai.config;
    c.provider = els.aiProvider.value; c.baseUrl = els.aiBaseUrl.value.trim();
    c.apiKey = els.aiApiKey.value.trim(); c.model = els.aiModel.value.trim();
    c.smartContext = els.aiSmartContext.checked; c.jsonMode = els.aiJsonMode.checked;
    return c;
  }
  function updateAiRunState() {
    if (!state.ai.config) return;
    const c = state.ai.config, def = providerDef(c.provider);
    const needsKey = !(def && def.noKey), base = aiEffectiveBase(c);
    const ready = !!(state.source && base && c.model && (!needsKey || c.apiKey));
    els.aiRunBtn.disabled = state.ai.busy || !ready;
    els.aiRunLabel.textContent = state.ai.busy ? 'Analyzing…' : 'Analyze & tune trace';
    els.aiCancelBtn.classList.toggle('hidden', !state.ai.busy);
    els.aiStatusText.textContent = c.enabled ? (state.ai.busy ? 'Working…' : (c.model || 'Choose a model')) : 'Off — tracing stays on this device';
    if (state.ai.busy) els.aiSendNote.textContent = 'Waiting for ' + (def ? def.name : 'provider') + '…';
    else if (!state.source) els.aiSendNote.textContent = 'Add an image to run AI analysis.';
    else if (!ready) els.aiSendNote.textContent = !base ? 'Add base URL.' : !c.model ? 'Add model name.' : 'Add API key.';
    else els.aiSendNote.textContent = c.smartContext ? 'Sends preview (max 896 px) + stats to ' + aiHostLabel(c) + '.' : 'Sends trace stats only to ' + aiHostLabel(c) + '.';
  }
  function syncAiUI() {
    const c = state.ai.config; if (!c) return;
    const on = !!c.enabled;
    els.aiToggle.classList.toggle('is-on', on);
    els.aiToggle.setAttribute('aria-pressed', String(on));
    els.aiToggleState.textContent = on ? 'On' : 'Off';
    els.aiPanel.classList.toggle('hidden', !on);
    els.aiProvider.value = c.provider; els.aiBaseUrl.value = c.baseUrl || '';
    els.aiApiKey.value = c.apiKey || ''; els.aiModel.value = c.model || '';
    els.aiSmartContext.checked = c.smartContext !== false; els.aiJsonMode.checked = c.jsonMode !== false;
    els.aiPrivacyNote.textContent = on
      ? 'AI is on. Nothing is sent until you press Analyze. Requests go directly to your provider.'
      : 'AI is off. Tracing stays on this device.';
    els.privacyPill.classList.toggle('is-ai', on);
    els.privacyPillText.textContent = on ? 'AI · opt-in' : 'On-device';
    updateAiRunState();
  }
  function clearAiResult() {
    state.ai.result = null;
    els.aiResult.classList.add('hidden'); els.aiResult.textContent = '';
  }
  async function fetchAiModels() {
    if (!AI_CLIENT) return;
    const cfg = aiConfigFromInputs(); saveAiConfig();
    const def = providerDef(cfg.provider);
    if (!aiEffectiveBase(cfg)) { showToast('Add base URL first.', 'error'); return; }
    if (def && !def.noKey && !cfg.apiKey) { showToast('Add API key first.', 'error'); return; }
    els.aiFetchModels.disabled = true; els.aiFetchModels.textContent = '…';
    try {
      const models = await AI_CLIENT.listModels(cfg);
      state.ai.models = models; els.aiModelList.textContent = '';
      models.slice(0, 800).forEach((id) => { const o = document.createElement('option'); o.value = id; els.aiModelList.appendChild(o); });
      els.aiModelsHint.textContent = models.length + ' models loaded.';
      showToast(models.length + ' models loaded.', 'success');
    } catch (err) {
      els.aiModelsHint.textContent = err.message || 'Failed to fetch models.';
      showToast('Model fetch failed.', 'error');
    } finally { els.aiFetchModels.disabled = false; els.aiFetchModels.textContent = 'Fetch'; }
  }
  function applyCurlCommand() {
    if (!AI_CLIENT) return;
    const res = AI_CLIENT.parseCurl(els.aiCurlInput.value);
    if (!res.ok) { els.aiCurlHint.textContent = res.error || 'Could not parse cURL.'; showToast(els.aiCurlHint.textContent, 'error'); return; }
    Object.assign(state.ai.config, { provider: res.provider, baseUrl: res.baseUrl || '', apiKey: res.apiKey || '', model: res.model || '', extraHeaders: res.extraHeaders || {} });
    saveAiConfig(); syncAiUI();
    els.aiCurlHint.textContent = 'Imported ' + (res.model || res.provider) + '.';
    showToast('cURL imported.', 'success');
  }
  function buildAiPreviewImage() {
    if (!state.source) return null;
    const scale = Math.min(1, 896 / Math.max(state.imageW, state.imageH));
    const w = Math.max(1, Math.round(state.imageW * scale)), h = Math.max(1, Math.round(state.imageH * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const opaque = !!(state.file && /^image\/jpe?g$/i.test(state.file.type || ''));
    if (!opaque) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(state.source, 0, 0, w, h);
    return { dataUrl: c.toDataURL('image/jpeg', 0.86), mattedOn: opaque ? null : '#ffffff', width: w, height: h };
  }
  function renderAiResult(res) {
    const box = els.aiResult; box.textContent = ''; box.classList.remove('hidden');
    const plan = res && res.plan, usePlan = !!(plan && plan.valid);
    const head = el('div', 'ai-result-head');
    if (plan && plan.contentType && plan.contentType !== 'other') head.appendChild(el('span', 'ai-badge', plan.contentType));
    head.appendChild(el('span', 'ai-badge ai-badge-quiet', res.imageSent ? 'Smart context' : 'Stats only'));
    box.appendChild(head);
    if (usePlan) {
      if (plan.summary) box.appendChild(el('p', 'ai-summary', plan.summary));
      const acts = el('div', 'ai-result-actions');
      const applyBtn = el('button', 'btn-mini btn-mini-accent', 'Apply to trace');
      applyBtn.type = 'button'; applyBtn.dataset.aiAction = 'apply';
      const disBtn = el('button', 'btn-mini', 'Dismiss');
      disBtn.type = 'button'; disBtn.dataset.aiAction = 'dismiss';
      acts.appendChild(applyBtn); acts.appendChild(disBtn); box.appendChild(acts);
    } else {
      box.appendChild(el('p', 'ai-summary', res.text || 'Reply received.'));
    }
  }
  async function runAiAnalyze() {
    if (!AI_CLIENT || state.ai.busy || !state.source) return;
    const cfg = aiConfigFromInputs(); saveAiConfig();
    state.ai.busy = true; state.ai.abort = new AbortController(); updateAiRunState();
    try {
      const preview = cfg.smartContext ? buildAiPreviewImage() : null;
      const report = {
        app: 'AI Vector Tracer 2.1',
        image: { width: state.imageW, height: state.imageH, fileType: (state.file && state.file.type) || 'unknown' },
        currentSettings: Object.assign({}, state.settings),
        trace: state.result ? { colors: state.result.colors, shapes: state.result.shapes, palette: state.result.palette, svgBytes: state.svgBytes } : null
      };
      const out = await AI_CLIENT.runAnalysis(cfg, {
        system: AI_CLIENT.buildSystemPrompt(cfg.jsonMode),
        prompt: AI_CLIENT.buildPrompt(report, !!preview),
        imageDataUrl: preview ? preview.dataUrl : null,
        jsonMode: cfg.jsonMode,
        fallbackSettings: Object.assign({}, state.settings)
      }, { signal: state.ai.abort.signal });
      state.ai.result = out; renderAiResult(out);
      showToast('AI plan ready.', 'success');
    } catch (err) {
      if (err && err.name !== 'AbortError') showToast('AI error: ' + err.message, 'error');
    } finally { state.ai.busy = false; state.ai.abort = null; updateAiRunState(); }
  }

  /* ---------- Event Wiring ---------- */
  function bindEvents() {
    // Topbar
    els.brandHome.addEventListener('click', () => { if (!els.workspace.classList.contains('is-empty')) goHome(); });
    els.newImageBtn.addEventListener('click', goHome);
    els.wfStepExport.addEventListener('click', () => openReviewModal('options'));

    // Upload
    els.dropzone.addEventListener('click', () => els.fileInput.click());
    els.dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.fileInput.click(); } });
    els.fileInput.addEventListener('change', () => { const f = els.fileInput.files && els.fileInput.files[0]; els.fileInput.value = ''; if (f) handleFile(f); });
    document.querySelectorAll('.sample-btn').forEach((btn) => btn.addEventListener('click', () => loadExample(btn.dataset.sample)));
    bindDragAndDrop();

    // Inspector tabs
    inspectorTabs.forEach((tab) => tab.addEventListener('click', () => setInspectorTab(tab.dataset.itab)));

    // Preset cards + hidden select (for Anna APS hydration)
    presetCards.forEach((card) => card.addEventListener('click', () => applyPreset(card.dataset.preset)));
    els.presetSelect.addEventListener('change', () => {
      if (els.presetSelect.value !== state.settings.preset) applyPreset(els.presetSelect.value);
    });
    els.resetSettingsBtn.addEventListener('click', resetSettings);

    // Trace settings
    document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return; state.settings.mode = r.value; markCustom(); refreshSettingUI(); renderPaletteNote(); requestTrace();
    }));
    els.colorsSlider.addEventListener('input', () => applyColors(els.colorsSlider.value));
    els.colorsNumber.addEventListener('input', () => {
      const n = Number(els.colorsNumber.value.trim());
      if (els.colorsNumber.value.trim() === '' || !isFinite(n) || n < 2 || n > 32) { els.colorsNumber.classList.add('is-invalid'); return; }
      applyColors(n);
    });
    els.colorsNumber.addEventListener('change', commitColorsNumber);
    els.colorsNumber.addEventListener('blur', commitColorsNumber);
    els.colorsNumber.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitColorsNumber(); } });
    els.clearPaletteBtn.addEventListener('click', () => { setPaletteOverride(null); requestTrace(); showToast('AI palette cleared.', 'info'); });

    els.thresholdSlider.addEventListener('input', () => {
      state.settings.threshold = Number(els.thresholdSlider.value); els.thresholdVal.textContent = String(state.settings.threshold);
      updateRangeFill(els.thresholdSlider); markCustom(); scheduleTrace(200);
    });
    els.invertMono.addEventListener('change', () => {
      state.settings.invertMono = els.invertMono.checked; markCustom(); requestTrace();
    });
    document.querySelectorAll('input[name="detail"]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return; state.settings.detail = r.value; markCustom(); refreshSettingUI(); scheduleTrace(120);
    }));
    document.querySelectorAll('input[name="smooth"]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return; state.settings.smooth = r.value; markCustom(); refreshSettingUI(); scheduleTrace(120);
    }));
    els.removeBg.addEventListener('change', () => {
      state.settings.removeBg = els.removeBg.checked; markCustom(); refreshSettingUI(); requestTrace();
      if (els.removeBg.checked) { state.bgRowRevealed = true; revealBgPocketRow(); }
    });
    els.toleranceSlider.addEventListener('input', () => {
      state.settings.bgTolerance = Number(els.toleranceSlider.value); els.toleranceVal.textContent = String(state.settings.bgTolerance);
      updateRangeFill(els.toleranceSlider); markCustom(); scheduleTrace(200);
    });
    els.bgEyedropperBtn.addEventListener('click', () => setPickingBg(!state.pickingBg));
    els.bgWandBtn.addEventListener('click', () => setWandingBg(!state.wandingBg));
    els.cancelEyedropperBtn.addEventListener('click', () => { setPickingBg(false); setWandingBg(false); });
    els.bgSeedsClearBtn.addEventListener('click', () => {
      state.bgSeeds = []; refreshSettingUI(); requestTrace(); showToast('Cleared removed pockets.', 'info', 1800);
    });
    els.bgAutoBtn.addEventListener('click', () => {
      state.settings.bgColor = null; refreshBgSwatch(); requestTrace(); showToast('Using auto border color.', 'info', 1800);
    });
    els.speckleSlider.addEventListener('input', () => {
      state.settings.speckle = Number(els.speckleSlider.value); markCustom(); refreshSettingUI(); scheduleTrace(200);
    });
    els.curveSlider.addEventListener('input', () => {
      state.settings.curve = Number(els.curveSlider.value); markCustom(); refreshSettingUI(); scheduleTrace(200);
    });

    // Layers tab actions
    els.layersShowAllBtn.addEventListener('click', () => {
      state.hiddenLayers.clear(); state.soloLayer = null; pushHistory(); renderLayersList(); refreshRenderedVector();
    });
    els.layersResetBtn.addEventListener('click', () => {
      state.hiddenLayers.clear(); state.colorOverrides = {}; state.soloLayer = null; pushHistory(); renderLayersList(); refreshRenderedVector();
      showToast('Layer colors & visibility reset.', 'info', 1800);
    });

    // Export options (shared sync between Export tab & Review modal)
    const onNameChange = (val) => {
      state.fileName = baseName(val);
      els.reviewFilePill.textContent = state.fileName + '.svg';
    };
    els.exportNameInput.addEventListener('input', () => { onNameChange(els.exportNameInput.value); els.revNameInput.value = els.exportNameInput.value; });
    els.revNameInput.addEventListener('input', () => { onNameChange(els.revNameInput.value); els.exportNameInput.value = els.revNameInput.value; });
    document.querySelectorAll('input[name="svgPrecision"], input[name="revPrecision"]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return; state.exportOpts.precision = Number(r.value); syncExportInputs(); updateStatsAndSummary(); if (state.reviewOpen) renderReviewModal();
    }));
    const toggleResp = (val) => { state.exportOpts.responsive = !!val; syncExportInputs(); updateStatsAndSummary(); if (state.reviewOpen) renderReviewModal(); };
    els.svgResponsive.addEventListener('change', () => toggleResp(els.svgResponsive.checked));
    els.revResponsive.addEventListener('change', () => toggleResp(els.revResponsive.checked));
    const toggleMin = (val) => { state.exportOpts.minify = !!val; syncExportInputs(); updateStatsAndSummary(); if (state.reviewOpen) renderReviewModal(); };
    els.svgMinify.addEventListener('change', () => toggleMin(els.svgMinify.checked));
    els.revMinify.addEventListener('change', () => toggleMin(els.revMinify.checked));
    document.querySelectorAll('[data-expbg], [data-revbg]').forEach((btn) => btn.addEventListener('click', () => {
      state.exportOpts.backdrop = btn.dataset.expbg || btn.dataset.revbg || 'none';
      syncExportInputs(); updateStatsAndSummary(); if (state.reviewOpen) renderReviewModal();
    }));
    els.svgBackdropCustom.addEventListener('input', () => {
      state.exportOpts.backdrop = els.svgBackdropCustom.value;
      syncExportInputs(); updateStatsAndSummary(); if (state.reviewOpen) renderReviewModal();
    });

    // Export buttons
    els.reviewExportBtn.addEventListener('click', () => openReviewModal('options'));
    els.openReviewFromTab.addEventListener('click', () => openReviewModal('code'));
    els.exportSvgBtn.addEventListener('click', exportSVG);
    els.exportPdfBtn.addEventListener('click', exportPDF);
    els.copySvgTabBtn.addEventListener('click', copySVG);
    els.exportPngTabBtn.addEventListener('click', exportPNG);

    // Review modal
    els.reviewCloseBtn.addEventListener('click', closeReviewModal);
    els.reviewModal.addEventListener('click', (e) => { if (e.target === els.reviewModal) closeReviewModal(); });
    reviewTabs.forEach((t) => t.addEventListener('click', () => setReviewTab(t.dataset.rtab)));
    rBackdropDots.forEach((d) => d.addEventListener('click', () => {
      state.reviewBackdrop = d.dataset.rbackdrop;
      rBackdropDots.forEach((x) => { const on = x === d; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on)); });
      renderReviewModal();
    }));
    rRenderBtns.forEach((b) => b.addEventListener('click', () => {
      state.reviewRender = b.dataset.rrender;
      rRenderBtns.forEach((x) => { const on = x === b; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on)); });
      renderReviewModal();
    }));
    els.copyCodeBtn.addEventListener('click', copySVG);
    els.revCopyBtn.addEventListener('click', copySVG);
    els.revSvgBtn.addEventListener('click', exportSVG);
    els.revPdfBtn.addEventListener('click', exportPDF);
    els.revPngBtn.addEventListener('click', exportPNG);

    // View / Render / Backdrop bars
    viewTabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => setView(tab.dataset.view));
      tab.addEventListener('keydown', (e) => {
        let next = -1;
        if (e.key === 'ArrowRight') next = (idx + 1) % viewTabs.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + viewTabs.length) % viewTabs.length;
        if (next >= 0) { e.preventDefault(); setView(viewTabs[next].dataset.view); viewTabs[next].focus(); }
      });
    });
    renderBtns.forEach((b) => b.addEventListener('click', () => setRenderMode(b.dataset.render)));
    backdropDots.forEach((d) => d.addEventListener('click', () => setBackdrop(d.dataset.backdrop)));

    // Overlay opacity
    els.overlaySlider.addEventListener('input', () => {
      const pct = Number(els.overlaySlider.value);
      state.overlayOpacity = pct / 100;
      els.overlayVal.textContent = pct + '%';
      els.previewWrap.style.setProperty('--overlay-opacity', String(state.overlayOpacity));
      updateRangeFill(els.overlaySlider);
    });

    // Zoom
    els.zoomIn.addEventListener('click', () => zoomBy(1.25));
    els.zoomOut.addEventListener('click', () => zoomBy(0.8));
    els.zoomFit.addEventListener('click', fitView);
    els.zoomLevel.addEventListener('click', fitView);
    els.previewWrap.addEventListener('wheel', (e) => {
      if (!state.source) return;
      e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });

    // Tools / History / Snapshot
    els.toolHand.addEventListener('click', () => { setErasing(false); setWandingBg(false); setPickingBg(false); });
    els.toolErase.addEventListener('click', () => setErasing(true));
    if (els.toolWand) els.toolWand.addEventListener('click', () => setWandingBg(!state.wandingBg));
    els.brushSlider.addEventListener('input', () => setBrush(els.brushSlider.value));
    els.undoEraseBtn.addEventListener('click', undoErase);
    els.clearEraseBtn.addEventListener('click', clearErase);
    els.editEraseBadgeBtn.addEventListener('click', () => setErasing(true));
    els.clearEraseBadgeBtn.addEventListener('click', clearErase);
    els.historyUndoBtn.addEventListener('click', undoHistory);
    els.historyRedoBtn.addEventListener('click', redoHistory);
    els.snapshotPinBtn.addEventListener('click', pinSnapshot);
    els.snapshotToggleBtn.addEventListener('click', toggleSnapshotView);

    // Stage gestures + SBS
    els.stage.addEventListener('pointerdown', onStagePointerDown);
    els.stage.addEventListener('pointermove', onStagePointerMove);
    els.stage.addEventListener('pointerup', onStagePointerUp);
    els.stage.addEventListener('pointercancel', onStagePointerCancel);
    els.stage.addEventListener('dblclick', (e) => {
      if (state.erasing || state.pickingBg || state.wandingBg) return;
      if (e.target.closest && e.target.closest('.compare-divider')) return;
      fitView();
    });
    bindSbsPane(els.sbsLeftPane, els.sbsCrossRight, els.sbsCrossLeft);
    bindSbsPane(els.sbsRightPane, els.sbsCrossLeft, els.sbsCrossRight);
    els.previewWrap.addEventListener('pointermove', (e) => { if (state.erasing) updateCursorAt(e.clientX, e.clientY); });
    els.previewWrap.addEventListener('pointerleave', () => { els.eraseCursor.style.display = 'none'; });

    // Compare divider
    els.compareDivider.addEventListener('pointerdown', (e) => {
      if (!els.previewWrap.classList.contains('has-result')) return;
      e.stopPropagation(); e.preventDefault();
      dividerPointer = e.pointerId;
      els.compareDivider.classList.add('is-dragging');
      try { els.compareDivider.setPointerCapture(e.pointerId); } catch (err) {}
      updateCompareFromX(e.clientX);
    });
    els.compareDivider.addEventListener('pointermove', (e) => { if (dividerPointer === e.pointerId) updateCompareFromX(e.clientX); });
    const endDiv = (e) => {
      if (dividerPointer !== e.pointerId) return;
      try { els.compareDivider.releasePointerCapture(e.pointerId); } catch (err) {}
      dividerPointer = null;
      els.compareDivider.classList.remove('is-dragging');
    };
    els.compareDivider.addEventListener('pointerup', endDiv);
    els.compareDivider.addEventListener('pointercancel', endDiv);
    els.compareDivider.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setComparePos(state.comparePos - step); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setComparePos(state.comparePos + step); }
      else if (e.key === 'Home') { e.preventDefault(); setComparePos(0); }
      else if (e.key === 'End') { e.preventDefault(); setComparePos(100); }
    });

    // AI events
    if (AI_CLIENT) {
      els.aiToggle.addEventListener('click', () => { state.ai.config.enabled = !state.ai.config.enabled; saveAiConfig(); syncAiUI(); });
      els.aiCloseBtn.addEventListener('click', () => { state.ai.config.enabled = false; saveAiConfig(); syncAiUI(); });
      els.aiProvider.addEventListener('change', () => {
        const def = providerDef(els.aiProvider.value);
        Object.assign(state.ai.config, { provider: els.aiProvider.value, baseUrl: def ? def.baseUrl : '', model: def ? (def.defaultModel || '') : '', apiKey: '', extraHeaders: {} });
        saveAiConfig(); syncAiUI();
      });
      [els.aiBaseUrl, els.aiApiKey, els.aiModel, els.aiSmartContext, els.aiJsonMode].forEach((n) => {
        n.addEventListener(n.type === 'checkbox' ? 'change' : 'input', () => { aiConfigFromInputs(); saveAiConfig(); updateAiRunState(); });
      });
      els.aiKeyToggle.addEventListener('click', () => {
        const show = els.aiApiKey.type === 'password';
        els.aiApiKey.type = show ? 'text' : 'password';
        els.aiKeyToggle.textContent = show ? 'Hide' : 'Show';
      });
      els.aiFetchModels.addEventListener('click', fetchAiModels);
      els.aiCurlApply.addEventListener('click', applyCurlCommand);
      els.aiRunBtn.addEventListener('click', runAiAnalyze);
      els.aiCancelBtn.addEventListener('click', () => { if (state.ai.abort) state.ai.abort.abort(); });
      els.aiResult.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ai-action]'); if (!b) return;
        if (b.dataset.aiAction === 'dismiss') clearAiResult();
        if (b.dataset.aiAction === 'apply' && state.ai.result && state.ai.result.plan && state.ai.result.plan.valid) {
          const rec = state.ai.result.plan.recommended;
          Object.assign(state.settings, { preset: 'custom', mode: rec.mode, colors: rec.colors, threshold: rec.threshold, detail: rec.detail, smooth: rec.smooth, removeBg: rec.removeBg, bgTolerance: rec.bgTolerance });
          syncControls();
          setPaletteOverride(rec.mode === 'color' && state.ai.result.plan.palette.length >= 2 ? state.ai.result.plan.palette : []);
          requestTrace(); showToast('AI plan applied.', 'success');
        }
      });
    }

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (e.key === 'Escape') {
        if (state.reviewOpen) { e.preventDefault(); closeReviewModal(); return; }
        if (state.pickingBg || state.wandingBg) { e.preventDefault(); setPickingBg(false); setWandingBg(false); return; }
        if (state.erasing) { e.preventDefault(); setErasing(false); return; }
      }
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || (t && t.isContentEditable)) return;
      if (els.workspace.classList.contains('is-empty') || state.reviewOpen) return;

      // Hold Space to peek original
      if (e.code === 'Space' && !e.repeat && state.result && state.view !== 'original' && state.view !== 'side') {
        e.preventDefault();
        spaceHeld = true;
        els.previewWrap.classList.add('is-peeking');
        els.peekBadge.hidden = false;
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoHistory(); else undoHistory();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key.toLowerCase()) {
        case 'v': setView('vector'); break;
        case 'o': setView('original'); break;
        case 'c': setView('compare'); break;
        case 's': setView('side'); break;
        case 'x': setView('overlay'); break;
        case 'w': setRenderMode(state.renderMode === 'outline' ? 'fill' : 'outline'); break;
        case 'h': setErasing(false); setWandingBg(false); setPickingBg(false); break;
        case 'e': setErasing(true); break;
        case 'p': setWandingBg(!state.wandingBg); break;
        case '+': case '=': e.preventDefault(); zoomBy(1.2); break;
        case '-': case '_': e.preventDefault(); zoomBy(1 / 1.2); break;
        case '0': e.preventDefault(); fitView(); break;
        case '[': if (state.erasing) { e.preventDefault(); setBrush(state.brush - 4); } break;
        case ']': if (state.erasing) { e.preventDefault(); setBrush(state.brush + 4); } break;
      }
    });
    document.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && spaceHeld) {
        spaceHeld = false;
        els.previewWrap.classList.remove('is-peeking');
        els.peekBadge.hidden = true;
      }
    });
    window.addEventListener('blur', () => {
      if (spaceHeld) {
        spaceHeld = false;
        els.previewWrap.classList.remove('is-peeking');
        els.peekBadge.hidden = true;
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => { if (state.source) layoutStage(); }).observe(els.previewWrap);
    } else {
      window.addEventListener('resize', layoutStage);
    }
  }

  /* ---------- Init ---------- */
  async function init() {
    if (window.AVTR_ANNA_READY) {
      try { await window.AVTR_ANNA_READY; } catch (e) {}
    }
    drawSampleThumbs();
    state.ai.config = loadAiConfig();
    populateAiProviders();
    bindEvents();
    syncControls();
    syncAiUI();
    syncExportInputs();
    setEmptyUI(true);
    renderPaletteNote();
    syncEraseToolUI();
    setComparePos(50);
    els.previewWrap.style.setProperty('--overlay-opacity', String(state.overlayOpacity));
    updateExportButtons();
    resetStats();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
