# AI Vector Tracer v2.1 — Focused Vector Studio Design Spec

**Date:** 2026-12-22
**Goal:** Resolve Anna's review feedback by evolving AI Vector Tracer from a single conversion screen into a cohesive, on-device **Image → Trace & Refine → Compare & Inspect → Review & Export** studio.

## Constraints
- **Zero external origins:** No CDNs, web fonts, or remote assets (`external_origins: []` in Anna).
- **On-device first:** Tracing, layer editing, comparison, SVG review, and SVG/PDF/PNG export run 100% locally. Optional AI assist stays off by default.
- **Anna compliance:** Inside Anna (`window.AVTR_ANNA === true`), durable state goes through APS (`rt.storage` keys `settings/v1` and `ai/v1`), never `localStorage`. Web/Electron keep `localStorage`.
- **Anna default window:** `900×720` must render as a true side-by-side desktop studio (stacked mobile layout moved to `max-width: 720px`).
- **Existing IDs/AI compatibility:** Keep `ai-client.js`, `vendor/*`, Electron main/preload, and existing MCP server compatible. Preserve core AI DOM IDs and existing `trace-core.js` test contracts.

## Architecture & Key Modules

### 1. `trace-core.js` (Engine + Pure SVG Post-Processing)
Add backwards-compatible capabilities without breaking existing callers:
- **`detectedBg`:** Return the dominant border hex detected by background removal (even when `removeBg` is false, compute cheaply so the UI can show the detected border swatch).
- **`bgColor` (optional hex override):** When supplied, `removeEdgeBackground` seeds/matches against the user-picked color instead of `dominantBorderColor`.
- **`speckle` / decoupled `pathomit`:** Keep `pathomit` working identically; allow `payload.speckle` (minimum connected fragment area in working pixels) to override the default `pathomit * 2` so users can keep crisp resolution while dropping dust specks.
- **`invertMono` (boolean):** In `mono` mode, swap foreground/background polarity (`black` ↔ `white`) cleanly.
- **`segments` and `layerStats`:** Return exact total segment count (`M/L/Q`), plus per-layer `{ index, color, shapes, segments, share }` where `share` is the approximate pixel coverage % (computed directly from `ranks`).
- **Pure SVG Utilities (exported on `TraceCore.svgUtils`):**
  - `transformSvg(rawSvg, options)`: applies per-layer visibility (`hiddenLayers`), live color overrides (`colorOverrides`), `precision` (0/1/2 decimals), `responsive` (`viewBox` only without `width`/`height`), `backdrop` (`none` or hex `<rect>` inserted behind paths), and `minify` vs pretty-printed multi-line SVG.
  - `measureSvg(svgString)`: returns exact `{ bytes, layers, shapes, segments, width, height, viewBox }`.

### 2. Visual System & Layout (`index.html`, `styles.css`)
Preserve the warm-paper (`#f4f2ec`), ink (`#171715`), and cobalt (`#2f45e0`) brand identity, refined for stronger hierarchy and clarity:
- **Typography:** Consistent system sans + mono families, clear stepped hierarchy:
  - Eyebrow / section title: `11px` uppercase, `0.09em` tracking, muted ink (one consistent style across sidebar, AI panel, empty state, and Review modal).
  - Control label: `13px` semibold, primary ink.
  - Data readouts & pills: `tabular-nums`, mono `11.5–12px`, unified pill styling across `Colors`, `Threshold`, `Tolerance`, and `Speckle`.
- **Topbar:** Brand + version (`v2.1`), clickable workflow stepper (`1. Image` · `2. Trace & Refine` · `3. Review & Export`), active file chip, Privacy + AI cluster, `New image` button.
- **Responsive breakpoint fix:**
  - `>= 721px`: side-by-side studio (`grid-template-columns: minmax(0, 1fr) clamp(292px, 31vw, 356px)`). Works cleanly at Anna's default **`900×720`**.
  - `<= 720px`: stacked layout with compact toolbar and scrollable inspector.
- **Canvas bar (View scope):**
  - Compare modes: `Vector` | `Original` | `Split` | `Side-by-side` | `Overlay` (with compact inline opacity slider in Overlay mode).
  - Render mode toggle: `Fill` | `Outline` | `Both`.
  - Backdrop swatches: Light grid · Dark grid · White · Black.
  - Zoom controls (`−`, `%`, `+`, `Fit`).
- **Canvas stage:**
  - **Labeled Split Wipe:** Corner pills (`Original` on left, `Vector` on right) + live % badge while dragging.
  - **Synced Side-by-Side:** Original pane left, Vector pane right, synchronized zoom/pan, mirrored crosshair cursor, corner labels.
  - **Overlay / Onion Skin:** Vector layered over Original at adjustable opacity (`0–100%`).
  - **Hold `Space` to peek Original** from any Vector/Split/Overlay view (with subtle floating `Viewing Original (Space)` pill).
  - **Active Eraser badge:** When in Hand mode with `strokes.length > 0`, show a subtle pill on the canvas toolbar (`N mask strokes · Edit · Clear`).
  - **Subtle inline trace progress:** Show animated status pill in canvas footer (`Tracing…`) without obscuring the artwork immediately; reserve full dimming overlay for slow jobs (> 450 ms) or PDF generation.
- **Canvas footer:**
  - Live metrics (`colors`, `shapes`, `segments`, `SVG size`, `time`) + **change delta badge** after tweaks (e.g., `−2.4 KB · −14 shapes`).
  - Clear empty-state message (`Ready to trace`).
- **Right Inspector (3 clean tabs, minimal scrolling):**
  1. **Trace:** Preset cards (4 compact 2×2 buttons with micro-summaries + active highlight + `Reset`), Mode (`Color` / `Black & white`), Colors slider + unified numeric input (or `Threshold` + `Invert B&W`), Detail (showing exact `px` readout on active pill, e.g., `1400 px`), Smoothness (with polar micro-labels), Background (`Remove bg` toggle + auto-detected swatch + `Eyedropper` pick button + Tolerance slider), and collapsible **Advanced** section (decoupled `Speckle filter`, `Curve tightness` override).
  2. **Layers:** Interactive output palette (`<path>` per color). Shows coverage bar + `%`, shape count, hex code, hover-to-highlight on canvas, eye show/hide toggle, click swatch for live color picker recolor, solo button, copy hex, and `Reset edits` button. Empty note when monochrome or un-traced.
  3. **Export:** Editable filename, quick export summary card (dimensions, viewBox, colors, shapes, segments, size + smart warnings), compact export toggles (Precision `0/1/2`, Responsive `viewBox`-only, Backdrop, Minify), primary **`Review & Export SVG`** button, plus quick `Download SVG`, `Copy SVG`, `PDF`, `PNG`.
- **Topbar / Inspector Actions:** Compact `Undo` / `Redo` (history across settings, palette edits, eraser strokes) and `Snapshot` pin (`Pin A` / `Compare A` toggle to A/B two different trace configurations!).
- **Review & Export Modal/Sheet:**
  - Spacious 2-column sheet (single column on narrow viewports).
  - Left: **Live Vector Preview** (reuses current edited SVG) with backdrop switcher (`Light` / `Dark` / `White` / `Black`) and `Fill` / `Outline` toggle + **Pre-flight Quality Report** (exact dimensions, viewBox, layers, shapes, segments, bytes, smart warnings).
  - Right: Tabs for **`Settings`** (filename, precision, responsive, backdrop, pretty/minified, include hidden toggle) and **`SVG Code`** (formatted line-numbered syntax-highlighted preview + live Copy button), with footer actions: `Copy SVG`, `Download SVG`, `Download PDF`, `Download PNG`.

## Verification Plan
1. `npm test` — all existing 25 checks pass + new tests for `detectedBg`, `bgColor` override, decoupled `speckle`, `invertMono`, `layerStats`/`segments`, `svgUtils.transformSvg` (precision, responsive, backdrop, layer hide/recolor, minify), and `svgUtils.measureSvg`.
2. `node scripts/build-anna-bundle.cjs` — clean bundle build; confirm zero external origins and APS-only persistence for settings (including new fields).
3. Playwright E2E suite across `1440×900`, `900×720` (Anna default!), `768×900`, and `390×844`:
   - Empty state & sample load
   - Preset switching, Color & Mono + Invert B&W, Advanced speckle, Eraser + Undo/Clear + badge
   - Background removal swatch + Eyedropper pick
   - All 5 view modes (Vector, Original, labeled Split, synced Side-by-Side, Overlay) + `Space` peek + Fill/Outline/Both + Backdrop switcher
   - Interactive Layers (hover highlight, hide/show, recolor, solo, reset)
   - Undo/Redo & Snapshot A/B
   - Live delta badge verification
   - Review & Export modal (rename, precision change updates bytes, responsive SVG, backdrop, SVG code syntax view, Copy SVG, SVG/PDF/PNG download verification & actual SVG XML checks)
   - Anna default `900×720` renders side-by-side (not stacked!) with zero horizontal overflow and zero page/console errors
   - Reset / New image
4. Capture and visually inspect fresh screenshots of every major state.
