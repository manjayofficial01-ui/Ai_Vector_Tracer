# VectorTrace research report

Date: 19 December 2026
Goal: turn research on `my_vector_tracer.html` and `https://one.design/vector-trace` into a better, private, on-device image-to-vector app.
Outcome: a working static app in this folder (`index.html`, `styles.css`, `app.js`, `trace-core.js`, `trace-worker.js`, local `vendor/` libraries, `tests/trace-core.test.cjs`). The original `my_vector_tracer.html` was preserved unchanged.

---

## 1. Scope and provenance

**Supplied**

- `my_vector_tracer.html` (1,431 lines, attached copy). I inspected the full file: markup, CSS, and script. Line numbers below refer to the extracted copy of that file.

**Inspected**

- The live reference landing page and its public markdown notes at `https://one.design/vector-trace.md`.
- The public reference client bundle `index-DFwIsVpv.js` and worker `trace.worker-DRFZxAwS.js`.
- The vendored engine `vendor/imagetracer.js` (ImageTracer.js 1.2.6, Unlicense), including `getsvgstring` at lines 975–1002.
- The new application source and tests in this folder.
- The new app in a local Chromium preview at `http://127.0.0.1:4173/`, at 1360 × 860 and 390 × 844.

**Deferred, or unavailable**

- No signed-in side-by-side export from the reference tool was compared with ours pixel for pixel.
- Our SVGs and PDF were not imported into Figma, Illustrator, or Inkscape.
- No broad corpus of photos, scans, or line art was timed.
- No Firefox, Safari, or mobile-browser run; no real screen-reader pass; no real PDF file was opened.
- The reference worker is minified. Some internals are read from option names and code shape, not from documentation. These are marked **inference** below.

---

## 2. The 80/20 model: six ideas that control the result

Image-to-vector tracing looks like one feature. It is six separate decisions. Each one can ruin the output on its own.

| Idea | What it decides | What breaks without it | Where it lives in the new app |
| --- | --- | --- | --- |
| 1. Palette reduction | Which few colours represent the image | Too many near-identical shades; anti-aliased pixels steal slots; slivers and bloat | `buildColorRanks`, weighted k-means, merge in `trace-core.js` |
| 2. Colour masks and painter layers | Which pixels belong to each colour, and in what order layers paint | Recolouring one layer shows the wrong colour underneath; holes are filled in | `assignRanksToPalette`, `traceLayers`, `holesToD` |
| 3. Contours and tolerance | How boundaries become curves and points | Jagged edges, or huge paths full of noise | ImageTracer `pathscan` / `internodes` / `batchtracepaths`, driven by Detail and Smoothness |
| 4. Mask edits before palette | What is removed before tracing | White interiors vanish; halos stay; erasing cannot be undone cleanly | `eraseStrokes`, `removeEdgeBackground`, `despeckleRanks` |
| 5. Scheduling and isolation | When tracing runs and which result is allowed to win | UI freezes; stale jobs overwrite new settings; slider changes are lost | Worker client, abort, queue, debounce in `app.js` |
| 6. Output geometry | Pixel size, `viewBox`, and how layers are written | Blurry scaling, giant files, one path per contour instead of one per colour | `outWidth` / `outHeight` vs working `viewBox`; one `<path>` per colour |

These are the few ideas that explain most of the output quality. I did not measure that they deliver "80%"; the ranking is by leverage and dependency.

### The pipeline in one line

`source image → working raster → eraser strokes → optional edge-connected background removal → palette (interior pixels only) → optional blur and remap to that palette → despeckle → per-colour rank masks with holes → SVG → PDF`.

### Worked example (Logo sample, final build, local preview)

| Setting | Colours | Shapes | SVG size | Trace time | `viewBox` |
| --- | --- | --- | --- | --- | --- |
| Detail High, Smoothness Sharp, Remove background on (Logo preset) | 3 | 48 | 10.7 KB | 426 ms | 0 0 1400 1400 |
| Same, Smoothness changed to Smooth | 3 | 21 | 4.0 KB | 437 ms | 0 0 1400 1400 |
| Detail Low | 3 | 20 | 4.1 KB | 437 ms | 0 0 500 500 |
| Detail Max | 3 | 146 | 20.2 KB | 4.08 s | 0 0 2000 2000 |

The picture never gains colours between rows. Detail changes raster resolution. Smoothness changes curve tolerance and simplification. The exported SVG keeps `width="900" height="900"` for this sample while its `viewBox` uses the working resolution. That is why the vector stays sharp when scaled.

---

## 3. What the reference does

### 3.1 Settings surface (read from the public bundle)

| Control | Observed mapping / range |
| --- | --- |
| Mode | Colour, Black & white |
| Colours | 2–32; default 8 |
| Threshold (B&W) | 20–235 |
| Detail | Low `{ edge: 500, omit: 24 }`, Medium `{ edge: 900, omit: 12 }`, High `{ edge: 1400, omit: 6 }`, Max `{ edge: 2000, omit: 2 }` |
| Smoothness | Sharp `{ ltres: 0.5, qtres: 0.5, rightangle: true, blur: 0, corner: 30 }`; Balanced `{ 1, 1, false, 0, corner: 40 }`; Smooth `{ 2.5, 2.5, false, 2, corner: 60 }` |
| Defaults | Colour, 8 colours, High, Balanced, Remove background off |

`ltres`, `qtres`, `rightangle`, and `blur` are ImageTracer option names. `edge` and `omit` line up with raster size and `pathomit`. The bundle also carries a field named `corner` (30 / 40 / 60). I could not isolate what `corner` changes in the minified worker. The new app therefore implements the four geometry fields and does not claim to reproduce `corner`.

### 3.2 Workflow and output (bundle + landing notes; parts are inference)

- Upload, drop, or paste an image; work stays in the browser.
- Remove background by an edge-connected flood, not by deleting every white pixel. **Inference:** the worker uses border seeds and colour tolerance.
- Eraser strokes edit the source mask before tracing; strokes are part of the trace job.
- Tracing runs in a Web Worker. **Inference:** from the separate `trace.worker` bundle and message-passing shape.
- Palette reduction merges close colours before tracing. **Inference:** from palette merge helpers and the worker option names.
- Output writes one path per colour with hole contours, so each colour can be recoloured or moved as one object. **Inference:** from the SVG writer in the worker and the landing notes.

### 3.3 Why the reference feels clean

1. It removes the main source of noise (background and eraser marks) before colour reduction.
2. It exposes small, fixed, named quality steps instead of raw engine numbers.
3. It separates geometry controls (Detail, Smoothness) from colour controls.
4. It keeps work off the UI thread and treats the latest job as the only valid one.
5. It writes editable layers, not contour confetti.

The new app follows those principles. The exact implementation below is our own; no reference code was copied.

---

## 4. Audit of the supplied `my_vector_tracer.html`

### 4.1 What it already had

A complete single-page tool: upload/drop/paste, four examples (Logo, Icon, Artwork, Sketch), Original / Vector / Compare views, compare drag, zoom/pan, a settings sidebar with Mode, Preset, Colors, Detail, Smoothing, Noise Removal, Threshold, "Remove white background", and Advanced settings (Path Precision, Max Image Size). It uses ImageTracer 1.2.6, jsPDF 2.5.2, and svg2pdf.js 2.2.4. It has a privacy claim and SVG/PDF export.

### 4.2 Defects that change behaviour

| # | Finding | Evidence (attached copy) | Why it matters |
| --- | --- | --- | --- |
| 1 | **Network dependency.** Google Fonts and three CDN scripts load from the internet. | Lines 9–15 | The app is not truly local-first: offline use fails, and the privacy claim coexists with third-party requests. |
| 2 | **Global white removal.** Every near-white pixel is made transparent, with fixed tolerance 20. | `removeWhiteBackground` lines 854–861; called at 907–909 | Deletes white inside logos and illustrations. Cannot remove non-white backgrounds. Label says "white background", so behaviour is at least honest, but it is destructive. |
| 3 | **Tracing blocks the main thread.** `doTrace` runs `ImageTracer.imagedataToSVG` inside a `setTimeout(…, 50)`. | Lines 896–931 (trace at 915) | Large images freeze the page. There is no worker and no abort. `resetApp` (1375–1386) does not cancel an in-flight trace. |
| 4 | **Settings are ignored while processing.** Auto-retrace is skipped when `state.processing` is true. | Line 1108 | A slider or preset change during a trace can be lost, leaving controls and picture out of sync. |
| 5 | **Preset change can trace twice.** `applyPreset` calls `setMode`, which calls `doTrace`; `applyPreset` then calls `doTrace` again. | `setMode` call at 1125; `applyPreset` at 1128; second trace at 1156 | Wasted time. Sketch preset also switches mode as a side effect. |
| 6 | **Max Image Size is a no-op after load.** It is read only inside `loadAndTrace`. | Line 820; slider at 633–635 | Changing it after upload retraces the already-resized bitmap. |
| 7 | **SVG is one path per contour, and holes are skipped.** ImageTracer writes every non-hole contour as its own path. | `vendor/imagetracer.js` `getsvgstring`, lines 975–1002 | Recolouring or moving one shape can expose the wrong layer. Not one editable object per colour. |
| 8 | **Examples are inconsistent.** The Icon example draws a stroke before setting `lineWidth = 12`, so part of the icon uses the default 1 px line. Artwork uses `Math.random()`. Examples do not apply a matching preset. | Icon: lines 1302–1303. Random: 1312–1314. `loadExample` at 1276 only creates a file | A first-time user sees a broken icon tip and cannot reproduce the artwork. |
| 9 | **Accessibility gaps.** Clickable `<div>`s (upload zone, Advanced toggle); labels are not tied to sliders; toggle buttons lack pressed state; tabs lack tab semantics; compare divider is mouse-only. | Upload zone 455; labels 565, 577, etc.; Advanced toggle 617 | Keyboard and screen-reader users cannot reliably operate settings or compare. |

### 4.3 Other limits

- Detail and Smoothness are raw 1–100 sliders. Detail sets `ltres` and `qtres` together; Smoothing sets blur radius 0–5 with fixed `blurdelta = 20`; right-angle enhancement is always on. It is hard for a user to predict a result.
- Colour sampling is ImageTracer's internal quantiser; there is no interior-pixel guard against anti-aliased edge colours.
- No eraser, no undo, no keyboard shortcuts for editing, no drop target outside the upload card, and no queued-trace logic.
- 25 MB file limit and 25 MB-type validation exist, but there is no pixel-count limit; decoding a very large image can still exhaust memory.
- `colors` allows 64 colours while the reference uses 32. This is not a bug, just a different range.

---

## 5. Gap analysis and build decisions

| Area | Supplied HTML | Reference | New VectorTrace |
| --- | --- | --- | --- |
| Runtime | Single file, CDN scripts and fonts | Worker-based | Dependency-free static app; local `vendor/`; no network URLs in app source |
| Tracing | Main-thread, no cancel | Worker, latest job wins | Worker per job with abort; queue latest; main-thread fallback if worker fails |
| Background | Delete near-white everywhere, fixed 20 | Edge-connected | Edge-connected from border colour; raw-or-blurred match; fringe pass; tolerance 10–150; interior whites stay |
| Eraser | None | Brush strokes | Brush 8–96, strokes stored in source-normalised coordinates, undo, clear, re-trace, Ctrl/Cmd+Z |
| Palette | Engine quantiser | Merged palette (inference) | Interior sampling with radius scaled to upscale factor; weighted k-means; merge distance 24; drop tiny clusters; chroma-weighted YCbCr assignment |
| Smoothing | Raw slider | Sharp / Balanced / Smooth presets | Same four geometry values as reference presets; palette chosen before blur, then blurred pixels remapped to the fixed palette |
| Noise | `pathomit` from slider | Detail omits | Despeckle tiny connected fragments before tracing (`minArea = 2 × pathomit`) |
| SVG layers | One path per contour | One path per colour with holes (inference) | Cumulative rank masks; one `<path>` per colour; reversed hole contours appended to the same path; coverage order |
| Settings | Mode, preset, 7 sliders, checkbox | Small preset surface | Colour / B&W, 2–32 colours, threshold 20–235, Detail Low–Max, Smoothness Sharp–Smooth, Remove background + tolerance, 4 presets, Custom on edit |
| Output | SVG + vector PDF | SVG + PDF (workflow) | SVG with original pixel width/height and working-resolution viewBox; vector PDF rendered from a clone, sized in points from original pixels |
| Examples | Mixed quality, random artwork | — | Four deterministic, locally drawn samples; each loads its matching preset |
| Feedback | Toast + spinner | — | Busy state, delayed overlay to avoid flashing, error panel, stats, size warning over 4 MB, disabled exports when not ready |

### 5.1 Settings to engine mapping (new app)

- Detail: Low `{ edge: 500, omit: 24 }`; Medium `{ 900, 12 }`; High `{ 1400, 6 }`; Max `{ 2000, 2 }`.
- Smoothness: Sharp `{ ltres: 0.5, qtres: 0.5, rightangle: true, blur: 0 }`; Balanced `{ 1, 1, false, 0 }`; Smooth `{ 2.5, 2.5, false, 2 }`.
- Presets:
  - Logo: colour, 6 colours, High, Sharp, Remove background on, tolerance 60.
  - Illustration: colour, 16 colours, High, Balanced, background off.
  - Photo: colour, 24 colours, Medium, Smooth, background off.
  - Sketch: black & white, threshold 140, High, Balanced, Remove background on, tolerance 90.
- Defaults: Custom, Colour, 8 colours, High, Balanced, background off, tolerance 60, threshold 128.

### 5.2 Engine choices worth knowing

1. **Palette from interior pixels only.** A pixel votes only if the eight samples at ±`sampleR` pixels agree with it within a small total difference. `sampleR` grows when a small image is upscaled, because its anti-aliasing band grows. Without this, a 300 × 200 PNG upscaled 4× produced extra grey/brown palette entries.
2. **Chroma-weighted YCbCr assignment.** Neutral edge greys are far from saturated accents in chroma, so they map to black/white/neutral rather than to orange.
3. **Palette first, blur second.** Smooth mode blurs a copy and remaps it to the fixed palette. Blur can never invent a colour. Tiny fragments made by remapping are removed by the despeckle pass.
4. **Connected-fragment despeckle.** Tiny components merge into the largest adjacent colour region. Isolated small details with no opaque neighbour are kept. Threshold scales with `pathomit`, so Low detail is cleaner and Max detail keeps more.
5. **Background match uses raw OR blurred pixel.** A blurred-only test kept a tinted halo at low tolerance. The raw check removes plain background; the blurred check still tolerates noise. A fringe pass removes anti-aliased pixels near the mask within 1.6 × tolerance.
6. **Cumulative layers with holes.** Layer 0 covers all opaque pixels. Layer 1 covers all pixels not in layer 0, and so on. Each colour is one editable path; holes are real subpaths, so a layer can be moved or recoloured without exposing a wrong layer.

### 5.3 New files

- `index.html`, `styles.css`: landing page and workspace (upload, samples, tabs, stage, toolbar, stats, sidebar, overlays, toasts).
- `app.js`: UI state, trace client/worker management, samples, export, drag/drop/paste, shortcuts, responsive stage layout.
- `trace-core.js`: full trace pipeline and test hooks.
- `trace-worker.js`: worker entry.
- `vendor/imagetracer.js`, `vendor/jspdf.umd.min.js`, `vendor/svg2pdf.umd.min.js`: local copies.
- `tests/trace-core.test.cjs`: 11 Node checks.

Run locally: serve this folder with any static server bound to `127.0.0.1` (for example `python -m http.server 4173 --bind 127.0.0.1`) and open `http://127.0.0.1:4173/`. No build step.

---

## 6. Verification record (what was actually observed)

### 6.1 Automated checks

`node --check app.js`, `node --check trace-core.js`, `node --check trace-worker.js`, and `node tests/trace-core.test.cjs`: **11 checks passed**.

The checks cover: flat logo palette and valid SVG; monochrome threshold; edge-connected background keeps interior white; solid background leaves only subject; eraser strokes remove pixels; grey anti-aliased edges do not map to accents; low tolerance removes a plain background; Smooth keeps the palette and stays compact; wide anti-aliased bands from upscaled images do not become palette colours; fully transparent image gives a clear error; 1400 × 1400 trace is deterministic (about 0.5–0.7 s per run in Node on this machine).

### 6.2 Browser checks (local Chromium preview)

| Check | Observed result |
| --- | --- |
| Landing at 1360 × 860 | Fits viewport; headline, drop card, sample cards, steps visible; no horizontal overflow |
| Workspace at 1360 × 860 and 390 × 844 | Sidebar/right column and stacked narrow layout fit; `scrollWidth == clientWidth` at 390; export buttons visible |
| Logo sample | 3 colours, 48 shapes, 10.7 KB, 426 ms; Smooth: 3 colours, 21 shapes, 4.0 KB |
| Icon sample | 3 colours, 4 shapes, 6.2 KB |
| Artwork sample | 4 colours, 12 shapes, 4.1 KB |
| Sketch sample | 2 colours, 24 shapes, 10.7 KB |
| Photo preset on Icon | 24 colour setting, Medium, Smooth, background off; output 4 colours, 8 shapes, 2.0 KB |
| B&W threshold | Switching to black & white hides colours and shows threshold; threshold 200 changed output (8 → 7 shapes, 7.3 → 4.2 KB) |
| Colours slider | 2 colours gave 2 fills (`#3d4ae8`, `#ffcec3`); preset became Custom; fill indicator updated |
| Remove background | Off added the lavender background layer (4 colours, 13 shapes); on returned to 3 colours, 8 shapes |
| Tolerance | 10 → 3 colours, 31 shapes (no background halo); 150 → 3 colours, 4 shapes |
| Detail | Low: 20 shapes, 4.1 KB, viewBox 0 0 500 500. Max: 146 shapes, 20.2 KB, 4.08 s, viewBox 0 0 2000 2000 |
| File upload | 400 × 300 PNG → 4 colours, 5 shapes, 1.9 KB; SVG width/height 400 × 300, viewBox 0 0 1400 1050; file name kept |
| Drag and drop | Synthetic drop opened the workspace, cleared drag state, traced 300 × 200 PNG to 2 colours, 2 shapes, 1.2 KB |
| Invalid file | `.txt` upload gave an error toast and stayed on landing |
| Transparent PNG | Error panel "Nothing to trace", stats reset, export buttons disabled, error toast |
| Compare tab / divider | Tab switches view; ArrowRight (Shift) moved divider 50 → 60%; pointer-down at 30% set 30% and `aria-valuetext` |
| Zoom / pan | Zoom In 125%, wheel 140%, `+` 120%, `0` fit 100%; pan moved stage to `translate(40px, 25px)` and ended panning state |
| Keyboard shortcuts | `v`, `o`, `c`, `e`, `[`, `]`, Escape, Hand click all changed the expected UI state |
| Eraser | Synthetic stroke changed output (8 → 10 shapes, 6.7 → 7.2 KB); Undo restored 8 shapes / 6.7 KB; Clear removed overlay and restored 8 shapes / 6.7 KB |
| Export SVG | Programmatic click showed toast "SVG downloaded." |
| Export PDF | Programmatic click loaded local `jspdf.umd.min.js` and `svg2pdf.umd.min.js`, showed "Vector PDF downloaded.", cleaned up clone |
| Console / network | No console errors; all requests were local `127.0.0.1:4173` files, blob URLs, or data URIs; PDF libraries loaded locally with HTTP 200 |

Notes:

- Interaction checks (compare, zoom, eraser, shortcuts, export, upload/drop) ran during the verification pass. After the last trace-engine refinements, the preset, Smooth, Detail Low/Max, upload, drop, and export paths were re-run.
- Real OS-level file drag/drop and clipboard paste were not exercised; drag/drop was tested with a synthetic `DragEvent` carrying a real PNG `File`.
- Download toasts and PDF library loading were observed. The downloaded SVG and PDF files were not opened or checked in a viewer.
- The preview shell's "Freebuff" badge overlapped the brand mark; that overlay is not part of the app.

### 6.3 Not verified

- Import of exported SVG/PDF into design tools or a PDF viewer.
- Tablet-width visual review between 390 and 1360 px; only 390 and 1360 were viewed.
- Firefox, Safari, iPad/phone browsers, and workers disabled in those browsers.
- Large photos/scans (for example 20 MP JPEG), memory pressure, and 4+ MB size warning.
- Screen-reader output and full keyboard-only traversal of every control.
- Clipboard paste and OS file drag/drop.
- Any numerical parity with the reference tool.

---

## 7. Deferred scope and risks

1. **Photo/scan quality is unproven.** Photo preset exists and ran on the icon sample only. It needs a real photo, scan, and noisy JPEG set before tuning colours/detail further.
2. **SVG compatibility is untested in design apps.** Hole subpaths are reversed to cut holes, and fills are hex colours. Import into Figma, Illustrator, Inkscape, and a browser SVG viewer should be checked before release.
3. **PDF text conversion is untested.** The app draws vectors via svg2pdf; it should stay vector. Opening a PDF in Acrobat/Preview is the next check.
4. **Very large inputs.** Working raster max edge is 2000 px; 60 MP input limit exists. A 4+ MB output warning exists but was not triggered in tests.
5. **Reference `corner` field.** Not implemented because its effect was not isolated.
6. **Accessibility audit.** The new UI uses real buttons, labels tied with `for`, `role="tablist"` / `tab` semantics, `aria-pressed`, `aria-valuetext`, focus-visible styles, and a keyboard divider. A screen-reader pass is still due.

---

## 8. Retrieval prompts (optional)

Answer from memory first; the key is below. Each prompt has one target idea.

1. Why did the first Smooth implementation produce hundreds of extra tiny subpaths? What two changes fixed it?
2. A 300 × 200 PNG traced with 8 colours came out with 4 colours instead of 2. Explain the cause and the fix.
3. Why does the exported SVG use `width="400" height="300"` but `viewBox="0 0 1400 1050"`?
4. Name two bugs in `my_vector_tracer.html` that relate to timing (not to tracing quality), and one fix for each.
5. Why is a path per colour with hole subpaths better than one path per contour?
6. What does "edge-connected background removal" protect that the original "remove white background" does not?
7. What is the difference between the jobs of Detail and Smoothness?
8. You lower background tolerance to 10 and see more shapes. Is the tracer broken? Explain.

### Answer key

1. Blur ran before palette selection and then pixels were reassigned; in addition, tiny anti-aliasing fragments and pin-holes survived. The palette is now chosen before blur and blurred pixels remap to the fixed palette; `despeckleRanks` merges tiny connected fragments.
2. The small image is upscaled, so its anti-aliasing band widens and those blend pixels were sampled as interior colours. Interior sampling now uses a radius that scales with the upscale factor (and 8-neighbour agreement); near-identical clusters within RGB distance 24 also merge.
3. The vector geometry is traced at working resolution (Detail High = 1400 edge), while width/height record the original pixel size (400 × 300). The viewBox maps the detailed coordinate system into the original display size.
4. Settings changed while `state.processing` was true were skipped (auto-retrace only when not processing); presets could trace twice because `setMode` and `applyPreset` both called `doTrace`. The new app debounces, queues the latest request, and runs one trace per settled state.
5. A colour layer must stay editable as one object. Without hole subpaths, moving or recolouring a layer exposes whatever was painted beneath. One path per contour also bloats the object list.
6. Edge-connected removal only removes pixels connected to the image border and close to the border colour, so enclosed white areas (logo counters, white shirt on a coloured background) stay opaque.
7. Detail sets working resolution and `pathomit` (noise threshold and geometry detail). Smoothness sets curve tolerances, right-angle enhancement, and blur (how angular or flowing the curves are).
8. No. Lower tolerance keeps more anti-aliased edge pixels, so more small edge shapes can survive; raising tolerance removes more fringe pixels and gives fewer, cleaner shapes. If the subject is being eaten, the hint's advice to lower tolerance applies in the other direction.

Suggested review if this report is used for study: repair failed items now; retry the same eight prompts unaided after a day; then try a new case, for example "an image with a grey background and white interior must keep the white interior" and trace the expected code path before reading `trace-core.js`.

---

## 9. Version 2.0: workspace, numeric colors and AI assist

### 9.1 AI research: what helps vector accuracy

- **End-to-end SVG generators are not reliable enough for precise tracing.** StarVector (CVPR 2025) and VectorArk (CVPR 2026) need specialised SVG-native models. Constrained-iterative-refinement work on off-the-shelf vision-language models (2026) finds that general VLMs still show weak visual reasoning and self-correction for SVG code, and constrained decoding can lower visual quality even when compilation improves. Eval of LLM SVG output also notes that small coordinate errors can wreck a drawing.
- **Hybrid design used here.** Keep deterministic geometry (ImageTracer + local palette/background pipeline) and use the VLM only for decisions it is good at: what the image is, which trace preset fits, how many colors are real, whether the backdrop should be removed, and which exact ink/fill colors to keep. The app validates and clamps every returned value before it can change a setting.
- **AI-chosen palette as a first-class input.** `trace-core.js` accepts a fixed palette (`payload.palette`): pixels are assigned in the same chroma-weighted YCbCr space and layers are ordered by coverage. This lets the model improve color fidelity without touching path geometry. If the palette fails validation (< 2 valid hex colors), the automatic palette runs as before.
- **Smart context instead of raw uploads.** A 896 px JPEG preview (about 40 KB for the sample logo) plus a compact trace report (dimensions, current settings, actual palette, shape count, SVG bytes, limits) is attached. With Smart context off, only the text report is sent. The model never receives the full-resolution image, file name, or SVG path data.
- **JSON output with fallback.** OpenAI-compatible providers get `response_format: {type: "json_object"}`; Gemini gets `responseMimeType: "application/json"`; Anthropic gets a strict JSON system prompt. If an OpenAI-compatible provider rejects `response_format` with HTTP 400, the client retries once without it. Parsing strips code fences, extracts the outer JSON object, repairs trailing commas, and clamps fields.

### 9.2 Provider support and browser access

- Providers: OpenAI, Anthropic (Claude), Google Gemini, OpenRouter, Groq, Mistral AI, DeepSeek, xAI, Together AI, Ollama (local) and Custom (OpenAI-compatible). Custom accepts any base URL, including bases that already carry a query string (for example Azure `api-version`).
- Browser CORS: Gemini, Groq, OpenRouter, Mistral, DeepSeek, xAI, Together and Ollama accept browser `fetch`; Anthropic needs `anthropic-dangerous-direct-browser-access: true`; OpenAI allows preflight but blocks wrong-key errors at the network layer, so a bad key can look like a network error. Ollama needs `OLLAMA_ORIGINS` to allow the page origin.
- Model listing: `GET {base}/models` for OpenAI-compatible and Anthropic (`limit=1000`); `GET {base}/models?pageSize=1000` with `x-goog-api-key` for Gemini, filtered to models that support `generateContent`. Obvious non-chat models (embedding, TTS, whisper, image generators, rerankers) are hidden from the list.
- cURL import: parses quoted tokens, backslash or caret line continuations, `$'...'` quoting, `-H`/`--header`, `-d`/`--data*`, `-X`, `--url`, and attached forms such as `-H"..."` and `-d'...'`. It detects the provider from the host, derives the base URL from the endpoint path, reads `Authorization: Bearer`, `x-api-key`, `api-key`, `x-goog-api-key` or Gemini `?key=`, reads the model from the JSON body or Gemini path, and keeps `HTTP-Referer`, `X-Title` and `anthropic-version` as extra headers. Environment-variable keys are not stored; the UI asks for the real key.
- Key storage: `localStorage` key `vectorTracer.ai.v2`, in this browser only. Nothing is sent until AI is on and the user presses Analyze. The top-bar pill switches from "Private · on-device" to "AI on · opt-in" so the state is always visible.

### 9.3 Other 2.0 changes

- App renamed to **Vector Tracer v2.0** (brand, title, footer).
- The separate welcome page is removed. The workspace is always shown; when empty, the "Drop an image here / Choose image" card and sample buttons sit inside the preview panel. "New image" returns to that state.
- Number of colors has a numeric input (2–32) beside the slider. Valid values apply immediately; out-of-range values are flagged while typing and clamped on blur or Enter. Both controls stay in sync and switch the preset to Custom.
- `ai-client.js` is a dependency-free UMD module (browser + Node tests); `tests/ai-client.test.cjs` adds 12 checks and `tests/trace-core.test.cjs` adds a fixed-palette check (12 total).

### 9.4 Verification record for 2.0

- Node: `node --check` passes for `app.js`, `ai-client.js`, `trace-core.js`, `trace-worker.js`; `tests/trace-core.test.cjs` 12 checks passed; `tests/ai-client.test.cjs` 12 checks passed (cURL import for OpenAI/Anthropic/Gemini/OpenRouter/Ollama/custom, model listing and filtering, request shapes, reply parsing, plan clamping, JSON-mode retry with mock fetch).
- Browser (local Chromium preview): empty workspace shows the drop card and samples with tabs/zoom/export disabled; Logo sample loaded to 3 colors / 48 shapes; typing `4` in the numeric colors field moved the slider to 4 and re-traced; AI toggle showed the panel beside zoom and switched the privacy pill to "AI on · opt-in"; cURL import filled Anthropic provider, base URL, key and model; with a local mock OpenAI-compatible server: Fetch listed 2 chat models (embedding model filtered out), Analyze sent Bearer key, model, JSON mode and a 39 KB preview (Smart context on) and rendered a plan with 3 swatches; Apply set Sharp, Remove background on, tolerance 55, colors 3, activated the AI palette note, and the SVG used exactly the AI palette (`#1b2b3f`, `#f5f0e6`, `#e8622c`). With Smart context off, the server received no image (Report only badge). Clear palette, New image reset, and 390 × 844 layout (no horizontal overflow; empty state fits without scrolling; AI panel spans 8–382 px) were checked.
- Not verified: real calls to OpenAI, Anthropic, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together or Ollama (no live keys were used); those request shapes are covered by unit tests only. AI text-only mode with a live model, clipboard copy, AbortController cancel against a slow server, and screen-reader output were not exercised in the browser.

Sources: StarVector (CVPR 2025) `openaccess.thecvf.com/content/CVPR2025/papers/Rodriguez_StarVector...`; VectorArk (CVPR 2026); DuetSVG / RefineSVG / constrained iterative refinement (arXiv 2025–2026); Anthropic Messages, Vision and Models API docs; Gemini `generateContent` and models list docs; OpenRouter structured outputs docs; Ollama OpenAI compatibility docs; cors.dev browser-CORS survey; OpenAI chat completions docs.

---

## 10. Smoothness fix: Sharp, Balanced and Smooth now map to real changes

### 10.1 What was wrong

- The three modes only changed `ltres`, `qtres`, `rightangle` and a fixed pre-blur radius of 0–2 px. On flat art, straight-line fits pass at any tolerance, so **Sharp and Balanced produced byte-identical SVG** (for example, the Logo sample was 10.7 KB / 48 shapes / 966 segments in both).
- The Smooth pre-blur was clamped to 4 px and then remapped to the nearest palette colour. That did not round shapes; it only added stair-steps, so the segment count on curved art rose instead of fell.
- `blur` was also ignored in Black & white mode, so Smooth did nothing there beyond the tolerances.

### 10.2 What the research says

- ImageTracer options docs (`options.md`, v1.2.6) define `ltres` and `qtres` as **error thresholds** for straight-line and quadratic-spline fitting (compared against squared distance in `fitseq`), `rightangleenhance` as right-angle corner enhancement, and `blurradius` (1–5) as optional selective Gaussian preprocessing. Tolerance alone cannot smooth pixel stair-steps on anti-aliased curves: at `ltres = 0.5` the icon sample produced 733 segments, and any pre-blur with hard palette remap turned clean curves into zigzags.
- Standard vectorizers (for example Potrace-style pipelines) smooth the **boundary geometry**, not the pixel colours, before fitting curves. So the fix moves smoothing to the traced contour points.

### 10.3 What changed

- `trace-core.js`: new `smoothInodes()` runs after `internodes()` and before `batchtracepaths()`. It applies a circular moving average (prefix sums, wrap-around) to each closed contour loop, then recomputes each point's travel direction with `nt.getdirection()` so the curve fitter sees long runs of one direction on smooth curves. The palette, layer order, holes and transparency are untouched because only point positions change. Parameters: `payload.smooth` (radius in working-raster pixels) and `payload.smoothPasses` (1–4). The old `smoothOpaque` pixel blur was removed.
- `app.js`: `SMOOTHS` now maps each label to a radius share, a pass count and a fitting tolerance, so the look is the same at every Detail level (radius scales with the working raster's longest side, reference 1400 px):

| Mode | `ltres`/`qtres` | Smoothing radius at 1400 px | Passes | Hint |
|---|---|---|---|---|
| Sharp | 0.5 | 0.8 px | 1 | Keeps corners crisp and fits edges tightly. |
| Balanced | 1 | 1.5 px | 1 | Light smoothing that rounds small steps but keeps corners clear. |
| Smooth | 3 | 6 px | 2 | Rounds corners and fits fewer, flowing curves. |

- `tests/trace-core.test.cjs`: the smooth check now uses the real app mapping; a new check asserts that Sharp, Balanced and Smooth differ pairwise, that Smooth has the fewest segments on curved and noisy art, and that all three keep the same palette. A mono check confirms Smooth differs from Sharp in Black & white mode too.

### 10.4 Verification record

- Node: `node --check` passes for `app.js`, `ai-client.js`, `trace-core.js`, `trace-worker.js`; `tests/trace-core.test.cjs` 13 checks passed; `tests/ai-client.test.cjs` 12 checks passed.
- Node measurements with the app mapping (segments = M/L/Q commands):
  - Noisy 800 × 600 photo-like image: Sharp 47,798 → Balanced 30,433 → Smooth 19,556 segments (file 519 KB → 391 KB → 224 KB).
  - Anti-aliased circle at 600 px: Sharp 34 → Balanced 26 → Smooth 19 segments.
  - Flat nested rectangles at 600 px: Sharp 25 (exact 90° corners) → Balanced 45 → Smooth 48 (rounded corners drawn with Q curves).
  - Fully transparent input still throws the clear "Nothing opaque" error; repeated runs give identical SVG.
- Browser (local Chromium preview, 1360 × 860):
  - Logo sample (48 shapes): Sharp 484 segments / 7.6 KB, Balanced 421 / 7.1 KB, Smooth 345 / 5.9 KB. All three differ, and each click updates the hint text and the selected radio.
  - Icon sample (4 shapes): Sharp 110 segments / 2.2 KB, Balanced 75 / 1.5 KB, Smooth 56 / 1.3 KB. A screenshot of the Smooth result showed clean rounded corners.
  - Presets still select the right mode (Logo → Sharp, Illustration → Balanced, Photo → Smooth, Sketch → Balanced) and editing a mode switches the preset to Custom.
- Not verified: visual side-by-side screenshots for Sharp and Balanced on the Logo sample (only Smooth screenshots were captured), large-photo tracing timings on a busy machine (timings varied between runs, from about 1.3 s to 4 s for the Logo sample), and print/PDF export after the change.

Sources: ImageTracer.js `options.md` (github.com/jankovicsandras/imagetracerjs/blob/master/options.md) and `imagetracer.js` 1.2.6 (`internodes`, `testrightangle`, `tracepath`, `fitseq`, option presets); DeepWiki ImageTracer configuration options.
