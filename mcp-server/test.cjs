/* End-to-end check of the MCP server over stdio. */
const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

(async () => {
  const serverPath = path.join(__dirname, 'server.js');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    cwd: path.join(__dirname, '..')
  });
  const client = new Client({ name: 'aivt-test-client', version: '1.0.0' }, { capabilities: {} });
  await client.connect(transport);

  const tools = await client.listTools();
  assert.deepStrictEqual(tools.tools.map(t => t.name).sort(),
    ['get_trace_defaults', 'list_presets', 'trace_image_to_svg']);
  console.log('PASS tools/list exposes 3 tools');

  const presets = await client.callTool({ name: 'list_presets', arguments: {} });
  const p = JSON.parse(presets.content[0].text);
  assert.ok(p.logo && p.sketch && p.photo);
  console.log('PASS list_presets');

  const defaults = await client.callTool({ name: 'get_trace_defaults', arguments: {} });
  const d = JSON.parse(defaults.content[0].text);
  assert.strictEqual(d.defaults.colors, 8);
  console.log('PASS get_trace_defaults');

  // Build a tiny PNG (4x4, two colors) using pngjs.
  const { PNG } = require('pngjs');
  const png = new PNG({ width: 16, height: 16 });
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const i = (y * 16 + x) * 4;
    const dark = x < 8;
    png.data[i] = dark ? 20 : 240; png.data[i+1] = dark ? 30 : 240;
    png.data[i+2] = dark ? 50 : 240; png.data[i+3] = 255;
  }
  const b64 = PNG.sync.write(png).toString('base64');
  const traced = await client.callTool({
    name: 'trace_image_to_svg',
    arguments: { image_base64: b64, mime_type: 'image/png', preset: 'logo', colors: 2 }
  });
  assert.ok(!traced.isError, JSON.stringify(traced).slice(0, 500));
  const r = JSON.parse(traced.content[0].text);
  assert.ok(r.svg.startsWith('<svg'));
  assert.ok(r.colors >= 1);
  assert.ok(r.shapes >= 1);
  console.log(`PASS trace_image_to_svg (${r.colors} colors, ${r.shapes} shapes, ${r.bytes} bytes)`);

  const bad = await client.callTool({ name: 'trace_image_to_svg', arguments: { image_base64: 'not-an-image', mime_type: 'image/png' } });
  assert.ok(bad.isError);
  console.log('PASS invalid input returns MCP error');

  await client.close();
  console.log('All MCP checks passed.');
})().catch(err => { console.error(err); process.exit(1); });
