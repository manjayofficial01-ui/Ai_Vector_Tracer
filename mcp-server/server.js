#!/usr/bin/env node
/* AI Vector Tracer — MCP server.
 * Exposes the application's real trace engine as Model Context Protocol tools.
 * Transport: stdio. No network calls, no API keys, no data leaves the machine.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema
} from '@modelcontextprotocol/sdk/types.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ImageTracer = require(path.join(ROOT, 'vendor', 'imagetracer.js'));
const TraceCore = require(path.join(ROOT, 'trace-core.js'));

const PRESETS = {
  logo:         { mode: 'color', colors: 6,  threshold: 128, detail: 'high',   smooth: 'sharp',    removeBg: true,  bgTolerance: 60 },
  illustration: { mode: 'color', colors: 16, threshold: 128, detail: 'high',   smooth: 'balanced', removeBg: false, bgTolerance: 60 },
  photo:        { mode: 'color', colors: 24, threshold: 128, detail: 'medium', smooth: 'smooth',   removeBg: false, bgTolerance: 60 },
  sketch:       { mode: 'mono',  colors: 8,  threshold: 140, detail: 'high',   smooth: 'balanced', removeBg: true,  bgTolerance: 90 }
};
const DETAILS = {
  low:    { edge: 500,  omit: 24 },
  medium: { edge: 900,  omit: 12 },
  high:   { edge: 1400, omit: 6 },
  max:    { edge: 2000, omit: 2 }
};
const SMOOTHS = {
  sharp:    { ltres: 0.5, qtres: 0.5, rightangle: false, smoothScale: 0.8 / 1400,  smoothPasses: 1 },
  balanced: { ltres: 1,   qtres: 1,   rightangle: false, smoothScale: 1.5 / 1400,  smoothPasses: 1 },
  smooth:   { ltres: 3,   qtres: 3,   rightangle: false, smoothScale: 6 / 1400,    smoothPasses: 2 }
};
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_PIXELS = 60_000_000;

function decodeImage(buffer, mime) {
  if (mime === 'image/png' || buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    const png = PNG.sync.read(buffer);
    return { rgba: new Uint8ClampedArray(png.data), width: png.width, height: png.height };
  }
  if (mime === 'image/jpeg' || buffer[0] === 0xff && buffer[1] === 0xd8) {
    const img = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    return { rgba: img.data, width: img.width, height: img.height };
  }
  throw new Error('Unsupported image format. Provide a PNG or JPEG.');
}

function buildPayload(image, options) {
  const preset = options.preset && PRESETS[options.preset] ? options.preset : 'custom';
  const p = Object.assign({}, preset === 'custom' ? {} : PRESETS[preset], {
    mode: 'color', colors: 8, threshold: 128, detail: 'high', smooth: 'balanced',
    removeBg: false, bgTolerance: 60
  }, options);
  const d = DETAILS[p.detail] || DETAILS.high;
  const s = SMOOTHS[p.smooth] || SMOOTHS.balanced;
  const longest = Math.max(image.width, image.height);
  const scale = d.edge / longest;
  const outW = Math.max(1, Math.round(image.width * scale));
  const outH = Math.max(1, Math.round(image.height * scale));
  return {
    rgba: image.rgba, width: image.width, height: image.height,
    outWidth: outW, outHeight: outH,
    mode: p.mode === 'mono' ? 'mono' : 'color',
    colors: Math.min(32, Math.max(2, Math.round(Number(p.colors) || 8))),
    threshold: Math.min(235, Math.max(20, Math.round(Number(p.threshold) || 128))),
    detail: p.detail, smooth: p.smooth,
    ltres: s.ltres, qtres: s.qtres, rightangle: s.rightangle,
    smoothScale: s.smoothScale, smoothPasses: s.smoothPasses,
    pathomit: d.omit,
    removeBg: !!p.removeBg,
    bgTolerance: Math.min(150, Math.max(10, Math.round(Number(p.bgTolerance) || 60))),
    palette: p.palette || null,
    strokes: []
  };
}

function loadImage(arg) {
  let buffer;
  if (arg.image_base64) buffer = Buffer.from(arg.image_base64, 'base64');
  else if (arg.image_path) buffer = readFileSync(path.resolve(arg.image_path));
  else throw new Error('Provide image_path or image_base64.');
  if (!buffer.length) throw new Error('Image is empty.');
  if (buffer.length > MAX_BYTES) throw new Error('Image exceeds the 25 MB limit.');
  const image = decodeImage(buffer, arg.mime_type);
  if (image.width * image.height > MAX_PIXELS) throw new Error('Image exceeds the 60 megapixel limit.');
  return image;
}

const server = new Server(
  { name: 'ai-vector-tracer', version: '2.0.0' },
  { capabilities: { tools: {}, resources: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'trace_image_to_svg',
      description: 'Convert a raster image (PNG or JPEG) into a clean, editable SVG using the AI Vector Tracer engine. Returns the full SVG markup plus color/shape counts. Tracing is entirely on-device.',
      inputSchema: {
        type: 'object',
        properties: {
          image_path: { type: 'string', description: 'Absolute path to a PNG or JPEG file.' },
          image_base64: { type: 'string', description: 'Base64-encoded PNG or JPEG bytes (alternative to image_path).' },
          mime_type: { type: 'string', enum: ['image/png', 'image/jpeg'], description: 'Required when using image_base64.' },
          preset: { type: 'string', enum: ['custom', 'logo', 'illustration', 'photo', 'sketch'], description: 'Starting preset. Defaults to custom.' },
          mode: { type: 'string', enum: ['color', 'mono'], description: 'Color or black-and-white output.' },
          colors: { type: 'integer', minimum: 2, maximum: 32, description: 'Maximum number of colors (color mode).' },
          threshold: { type: 'integer', minimum: 20, maximum: 235, description: 'Black/white cutoff (mono mode).' },
          detail: { type: 'string', enum: ['low', 'medium', 'high', 'max'], description: 'Contour fidelity.' },
          smooth: { type: 'string', enum: ['sharp', 'balanced', 'smooth'], description: 'Curve smoothing.' },
          remove_bg: { type: 'boolean', description: 'Remove background connected to the image edge.' },
          bg_tolerance: { type: 'integer', minimum: 10, maximum: 150, description: 'Background removal tolerance.' },
          palette: { type: 'array', items: { type: 'string' }, description: 'Optional fixed hex palette (e.g. ["#1B2A3C","#F2A03D"]).' }
        }
      }
    },
    {
      name: 'list_presets',
      description: 'List the built-in trace presets and their parameters.',
      inputSchema: { type: 'object', properties: {} }
    },
    {
      name: 'get_trace_defaults',
      description: 'Return the default trace settings, valid ranges, and output format documentation.',
      inputSchema: { type: 'object', properties: {} }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  try {
    if (name === 'trace_image_to_svg') {
      const image = loadImage(args);
      const options = Object.assign({}, args);
      if ('remove_bg' in options) { options.removeBg = options.remove_bg; delete options.remove_bg; }
      const payload = buildPayload(image, options);
      const result = TraceCore.trace(payload, ImageTracer);
      return {
        content: [{ type: 'text', text: JSON.stringify({
          svg: result.svg,
          colors: result.colors,
          shapes: result.shapes,
          palette: result.palette,
          width: result.workingWidth,
          height: result.workingHeight,
          trace_ms: result.ms,
          bytes: Buffer.byteLength(result.svg, 'utf8')
        }, null, 2) }]
      };
    }
    if (name === 'list_presets') {
      return { content: [{ type: 'text', text: JSON.stringify(PRESETS, null, 2) }] };
    }
    if (name === 'get_trace_defaults') {
      return { content: [{ type: 'text', text: JSON.stringify({
        defaults: { preset: 'custom', mode: 'color', colors: 8, threshold: 128, detail: 'high', smooth: 'balanced', removeBg: false, bgTolerance: 60 },
        ranges: { colors: [2, 32], threshold: [20, 235], bgTolerance: [10, 150], maxBytes: MAX_BYTES, maxPixels: MAX_PIXELS },
        details: DETAILS, smooths: SMOOTHS,
        output: 'SVG string with one <path> per color, plus colors, shapes, palette and timing.'
      }, null, 2) }] };
    }
    throw new Error(`Unknown tool: ${name}`);
  } catch (err) {
    return { content: [{ type: 'text', text: `Error: ${err && err.message ? err.message : String(err)}` }], isError: true };
  }
});

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    { uri: 'aivt://docs/usage', name: 'AI Vector Tracer MCP usage', mimeType: 'text/markdown' }
  ]
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  if (request.params.uri === 'aivt://docs/usage') {
    return { contents: [{ uri: request.params.uri, mimeType: 'text/markdown', text:
      '# AI Vector Tracer MCP\n\nUse `trace_image_to_svg` with `image_path` or `image_base64`.\n' +
      'All tracing is local. Use `list_presets` and `get_trace_defaults` to discover options.\n' }] };
  }
  throw new Error('Unknown resource');
});

const transport = new StdioServerTransport();
await server.connect(transport);
