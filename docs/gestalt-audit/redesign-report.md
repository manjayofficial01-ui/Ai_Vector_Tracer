# Gestalt Composition Redesign — Vector Tracer v2.0

**Mode:** C — REDESIGN · **Level:** 3 (page redesign) · **Date:** 2026-12-20
**Scope:** `index.html`, `styles.css`. No JavaScript, business logic, vendor libraries, tests, or data changed.

## Design law

> The perceived structure of the interface should correspond to its actual semantic, functional, and interaction structure.

## Product context

A single-purpose professional utility: raster image → clean editable SVG, with optional opt-in AI tuning.
Users range from hobbyists to designers; the workflow is repetitive and task-focused. A dense, ordered
professional workspace is appropriate — not a marketing page. The existing warm-paper / ink / cobalt
identity was preserved deliberately.

---

## Evidence and confidence

| Source | Used for |
|---|---|
| Chrome render at 1440, 1280, 768, 390 px (empty / AI-open / loaded) | OBSERVED composition |
| `index.html`, `styles.css`, `app.js`, `ai-client.js` inspection | VERIFIED structure and wiring |
| `elementFromPoint` hit-test on the AI toggle, before and after | VERIFIED occlusion defect and fix |
| WCAG contrast calculation from actual token hex values | VERIFIED contrast (not estimated) |
| Existing test suites + Playwright interaction script | VERIFIED behaviour |

**Untested:** screen-reader traversal, 200%/400% zoom, forced-colors, real AI API call (no credentials),
`prefers-reduced-motion` transitions beyond CSS inspection, viewport widths below 360 px.
The score below is therefore **provisional**.

---

## Baseline findings

| ID | Location | Severity | Evidence | Principles |
|---|---|---|---|---|
| AGC-001 | AI toggle in `.canvas-bar` beside zoom controls | P1 | VERIFIED | G01, G03, command scope |
| AGC-002 | AI panel occludes its own trigger at ≤600 px | P1 | VERIFIED (hit-test) | G06, G03, §20.4 |
| AGC-003 | Settings rendered as one undifferentiated list | P2 | VERIFIED | G01, G03, §17.3 |
| AGC-004 | Threshold / tolerance fields switch visibility with no ownership cue | P2 | VERIFIED | G01, G04, §17.1 |
| AGC-005 | AI panel fields flat; connection / behaviour / run intermingled | P2 | VERIFIED | G01, G03 |
| AGC-006 | Empty state showed four meaningless `–` statistics | P3 | OBSERVED | G14, §19 |
| AGC-007 | No semantic spacing tokens; uniform 16 px gaps imply false equivalence | P2 | VERIFIED | G01, G15, §11, §25 |
| AGC-008 | Document actions split between topbar and sidebar footer | P3 | VERIFIED | command scope |

**Root causes:** (1) no command-scope model in the shell — AI (application scope) was placed in a view-scope
bar; (2) no semantic grouping layer in the settings or AI panel; (3) the AI popover was positioned relative
to the canvas instead of its own trigger.

**Strength preserved:** measured contrast — ink/paper 16.04:1, ink/surface 17.95:1, muted/surface 5.84:1,
placeholder/surface 4.88:1, white/accent 6.89:1, control-line/surface 3.50:1. All meet applicable WCAG AA thresholds.

### Baseline score (internal heuristic)

| Category | Weight | Rating | Points |
|---|---:|---:|---:|
| C01 Semantic/functional grouping | 12 | 2 | 4.8 |
| C02 Proximity and spacing | 9 | 3 | 5.4 |
| C03 Similarity and consistency | 7 | 4 | 5.6 |
| C04 Common region and containment | 6 | 2 | 2.4 |
| C05 Alignment and continuity | 7 | 4 | 5.6 |
| C06 Figure–ground and negative space | 7 | 3 | 4.2 |
| C07 Visual hierarchy and attention | 10 | 3 | 6.0 |
| C08 Typography, colour, readability | 7 | 4 | 5.6 |
| C09 Architecture and command scope | 9 | 2 | 3.6 |
| C10 Interaction states and feedback | 6 | 3 | 3.6 |
| C11 Information density | 5 | 4 | 4.0 |
| C12 Responsive composition | 5 | 3 | 3.0 |
| C13 Accessibility | 7 | 3 | 4.2 |
| C14 Design-system consistency | 3 | 3 | 1.8 |
| **Total** | **100** | | **59.8** |

Coverage 100% of categories; score provisional due to untested states. Band: *weak composition — major
redesign opportunities*. Release decision: **NEEDS CORRECTION** (two confirmed P1 findings).

---

## Implemented changes

### 1. Command scope corrected (AGC-001, AGC-008)

- AI toggle moved out of the View-scope canvas bar into a new application-scope `.workspace-cluster`
  in the top bar, grouped with the privacy pill it controls. The state relationship is now visible:
  toggling AI turns the adjacent privacy pill into "AI on · opt-in".
- The canvas bar now contains **View scope only** (view tabs + zoom controls).
- Document scope is a separate top-right cluster: file chip + New image, with a divider that is hidden
  when no document is loaded.

### 2. AI panel anchored and grouped (AGC-002, AGC-005)

- Panel is now `position: fixed` under the top bar and owned by the toggle via `aria-controls`;
  it no longer sits inside the canvas. Hit-test at all four viewports confirms the toggle remains topmost
  and can be clicked to close the panel (previously impossible at 390 px).
- Contents regrouped into three labelled sections: **Connection**, **What is sent**, **Analyze**.
  Each is a real `<section>` with a heading, so the structure is available to assistive technology.

### 3. Settings grouped by meaning (AGC-003, AGC-004)

- Flat list replaced with three semantic sections: **Output** (preset, mode, colours/threshold),
  **Shape quality** (detail, smoothness), **Background** (remove background, tolerance).
- Each group has a heading and a one-line scope note; dividers separate groups.
- Threshold now sits inside Output and tolerance inside Background, so their ownership is perceptually
  and semantically clear when they appear.

### 4. Design tokens (AGC-007)

- Added a primitive spacing scale (`--space-1…8`) and semantic gaps (`--gap-icon-label`,
  `--gap-label-control`, `--gap-fields`, `--gap-groups`, `--gap-regions`), plus panel padding and radius
  roles. New regions reuse these tokens instead of ad-hoc values.

### 5. Empty-state status (AGC-006)

- Four placeholder `–` metrics are hidden when no image is loaded; a single "Ready to trace" line replaces them.
- Metrics reappear, with the same IDs, once a trace exists.

### Files changed

- `index.html` — structure, semantic groups, ARIA, no JS-coupled ID changed or removed.
- `styles.css` — tokens, scope clusters, grouped regions, popover anchoring, responsive rules.

---

## Findings resolution

| ID | Status |
|---|---|
| AGC-001 | RESOLVED — verified rendered at 4 viewports |
| AGC-002 | RESOLVED — verified by hit-test and close-click at 4 viewports |
| AGC-003 | RESOLVED — verified rendered + DOM |
| AGC-004 | RESOLVED — verified by interaction test |
| AGC-005 | RESOLVED — verified rendered + DOM |
| AGC-006 | RESOLVED — verified rendered + interaction test |
| AGC-007 | RESOLVED — tokens added and applied |
| AGC-008 | RESOLVED — verified rendered |

## Verification performed

- `node tests/trace-core.test.cjs` — **13 checks passed**
- `node tests/ai-client.test.cjs` — **12 AI checks passed**
- Playwright interaction script — settings groups, AI toggle on/off, mono/colour conditional fields,
  preset application, sample load, export buttons enabled, stats populated, view tabs, zoom in/fit,
  keyboard focus, zero horizontal overflow, zero page errors.
- Duplicate-ID check and full JS-coupled-ID presence check — clean.
- Before/after screenshots at equivalent routes, states, data, and viewports.

## Post-redesign score (equivalent coverage)

| Category | Weight | Rating | Points |
|---|---:|---:|---:|
| C01 Semantic/functional grouping | 12 | 4 | 9.6 |
| C02 Proximity and spacing | 9 | 4 | 7.2 |
| C03 Similarity and consistency | 7 | 4 | 5.6 |
| C04 Common region and containment | 6 | 4 | 4.8 |
| C05 Alignment and continuity | 7 | 4 | 5.6 |
| C06 Figure–ground and negative space | 7 | 4 | 5.6 |
| C07 Visual hierarchy and attention | 10 | 4 | 8.0 |
| C08 Typography, colour, readability | 7 | 4 | 5.6 |
| C09 Architecture and command scope | 9 | 4 | 7.2 |
| C10 Interaction states and feedback | 6 | 4 | 4.8 |
| C11 Information density | 5 | 4 | 4.0 |
| C12 Responsive composition | 5 | 4 | 4.0 |
| C13 Accessibility | 7 | 4 | 5.6 |
| C14 Design-system consistency | 3 | 4 | 2.4 |
| **Total** | **100** | | **80.0** |

Band: *good, with identifiable improvements*. **Provisional** — screen-reader, high-zoom, forced-colors,
and live AI API states remain untested. Score improvement is measured on equivalent evidence; no usability
performance claim is made.

## Remaining opportunities

- Tool labels collapse to icons below 600 px; recognition was not user-tested.
- Settings still require scrolling on short viewports; a compact density mode was not introduced.
- The AI panel overlays the canvas by design; a dedicated side-panel variant would trade workspace for
  persistence and was not authorized.
- Live AI result rendering was not exercised without credentials.

## Evidence files

`before-desktop-empty.png`, `before-mobile-ai-open.png`, `after-desktop-empty.png`,
`after-mobile-ai-open.png` — captured at matched viewports and states.
