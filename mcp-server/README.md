# AI Vector Tracer — MCP Server

A [Model Context Protocol](https://modelcontextprotocol.io) server that exposes the real
AI Vector Tracer tracing engine as tools. It runs entirely over **stdio**, makes **no network
calls**, and never sends your images anywhere.

## Tools

| Tool | Purpose |
|---|---|
| `trace_image_to_svg` | Convert a PNG/JPEG (path or base64) into clean, editable SVG. Returns SVG markup, palette, color/shape counts, and timing. |
| `list_presets` | List built-in presets: `logo`, `illustration`, `photo`, `sketch`. |
| `get_trace_defaults` | Document defaults, valid ranges, and output format. |

Resource: `aivt://docs/usage` — short usage guide.

## Install

```bash
cd mcp-server
npm install
```

## Configure your MCP client

Add to your client's MCP config (e.g. Claude Desktop `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "ai-vector-tracer": {
      "command": "node",
      "args": ["D:/000000 Lab/Ai Vector Tracer/mcp-server/server.js"],
      "cwd": "D:/000000 Lab/Ai Vector Tracer"
    }
  }
}
```

Use the absolute path where you cloned the repository.

## Example tool call

```json
{
  "name": "trace_image_to_svg",
  "arguments": {
    "image_path": "C:/images/logo.png",
    "preset": "logo",
    "colors": 6,
    "remove_bg": true
  }
}
```

Or with inline bytes:

```json
{
  "name": "trace_image_to_svg",
  "arguments": {
    "image_base64": "<base64 png>",
    "mime_type": "image/png",
    "mode": "mono",
    "threshold": 140
  }
}
```

## Limits

- PNG and JPEG input only.
- Max file size 25 MB; max 60 megapixels.
- Colors 2–32, threshold 20–235, background tolerance 10–150.

## Test

```bash
npm test
```

The test launches the server over stdio, lists tools, and traces a generated PNG through the
actual MCP protocol.

## License

MIT — Manjay Dongol (ViboCoder), Nepal 🇳🇵
