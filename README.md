<div align="center">

<img src="build/icon.png" alt="AI Vector Tracer" width="96">

# AI Vector Tracer

**Turn logos, icons, drawings and scans into clean, editable SVG — on your own device.**

🇳🇵 Made in Nepal by **ViboCoder — Manjay Dongol**

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-blue.svg)](LICENSE)
[![GitHub](https://img.shields.io/badge/GitHub-manjoyofficial01--ui-181717?logo=github)](https://github.com/manjayofficial01-ui)

[GitHub Profile](https://github.com/manjayofficial01-ui) · [Web App](https://ai-vector-tracer.vercel.app) · [Anna App](https://anna.partners)

</div>

---

## What it does

AI Vector Tracer converts raster images (PNG, JPG, WEBP, GIF, BMP, SVG) into clean vector paths:

- **One editable `<path>` per color** — recolor anything in your design app
- **100% on-device tracing** — your image is never uploaded
- **Optional AI assist** — off by default; opt in to tune trace settings with your own API key
- **No watermark, no account, no signup**
- **PNG / JPEG → SVG**, plus vector PDF export

Four ways to run it: **Electron desktop app**, **static web app**, **MCP server**, and **Anna App**.

---

## Screenshots

| | |
|---|---|
| **Start** — drop an image or try a sample | **Traced logo** — editable SVG, ready to export |
| ![Start](docs/screenshots/01-empty-start.png) | ![Traced](docs/screenshots/02-traced-logo.png) |
| **Compare** — original vs vector split view | **AI assist** — opt-in tuning panel |
| ![Compare](docs/screenshots/03-compare-view.png) | ![AI](docs/screenshots/04-ai-assist.png) |
| **Mobile** — responsive workspace | |
| ![Mobile](docs/screenshots/05-mobile.png) | |

---

## Install

### Desktop app (Windows) — recommended

1. Go to [Releases](https://github.com/manjayofficial01-ui/Ai_Vector_Tracer/releases) and download
   `AI-Vector-Tracer-2.0.0-x64.exe` (installer) or `AI-Vector-Tracer-2.0.0-portable.exe` (no install).
2. **Installer:** double-click and follow the setup wizard. Choose "Install for me".
3. **Portable:** double-click to run; no installation required.
4. Launch **AI Vector Tracer** from the Start menu or desktop shortcut.

> Windows may show a SmartScreen warning for unsigned executables. Choose **More info → Run anyway**.

### Web app

Open the hosted version at [ai-vector-tracer.vercel.app](https://ai-vector-tracer.vercel.app)
— no install needed. Everything runs in your browser.

### Run from source

```bash
git clone https://github.com/manjayofficial01-ui/Ai_Vector_Tracer.git
cd Ai_Vector_Tracer
npm install

# Desktop app (Electron)
npm start

# Local web app
python -m http.server 8765
# open http://localhost:8765
```

Node.js 22+ is required for the desktop build.

### MCP server

See [mcp-server/README.md](mcp-server/README.md).

```bash
cd mcp-server && npm install && npm start
```

Add it to your MCP client config:

```json
{
  "mcpServers": {
    "ai-vector-tracer": {
      "command": "node",
      "args": ["<repo-path>/mcp-server/server.js"],
      "cwd": "<repo-path>"
    }
  }
}
```

---

## How to use

1. **Add an image** — drop it on the canvas, paste from clipboard, or choose a sample.
2. **Tune settings** in the right sidebar, grouped as **Output**, **Shape quality**, and **Background**:
   - Preset, mode (color / black & white), number of colors or threshold
   - Detail and smoothness
   - Remove background and tolerance
3. **Preview** in Vector / Original / Compare mode. Use the Hand and Erase tools on the canvas.
4. **Download SVG** or **Download PDF** from the sidebar footer.

AI assist is optional. Turn it on via the topbar AI toggle, add your provider key, and press
**Analyze & tune trace**. Nothing is sent until you press that button.

---

## Build the installer yourself

```bash
npm install
npm run dist
# Outputs: dist/AI-Vector-Tracer-2.0.0-x64.exe
#          dist/AI-Vector-Tracer-2.0.0-portable.exe
```

---

## Project structure

```
.
├── index.html, styles.css          # Renderer / web app
├── app.js                          # UI controller
├── trace-core.js, trace-worker.js  # Trace engine + worker
├── ai-client.js                    # Optional AI provider client
├── vendor/                         # ImageTracer, jsPDF, svg2pdf
├── electron/                       # Electron main + preload
├── mcp-server/                     # Model Context Protocol server
├── docs/screenshots/               # Application screenshots
├── tests/                          # Node test suites
└── build/                          # App icon
```

---

## Tests

```bash
npm test                 # 25 trace + AI client checks
cd mcp-server && npm test # MCP protocol end-to-end checks
```

---

## Privacy

Tracing runs entirely in your browser or desktop app. No analytics, no telemetry, no uploads.
AI assist is off by default and only sends data when you explicitly press **Analyze & tune trace**;
your API key is stored locally in the browser and requests go directly to your provider.

---

## License

[MITNC-1.0](LICENSE) — © 2026 Manjay Dongol (ViboCoder), Nepal 🇳🇵

[GitHub Profile](https://github.com/manjayofficial01-ui)
