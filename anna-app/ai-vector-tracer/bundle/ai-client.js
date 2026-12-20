/*
 * AI Vector Tracer client.
 * Provider registry, cURL import, model fetch, request builders and
 * reply parsing. Runs in the browser (window.AiClient) and in Node for tests.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AiClient = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  var PROVIDERS = {
    openai:     { name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4.1-mini' },
    anthropic:  { name: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-sonnet-4-5' },
    gemini:     { name: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', defaultModel: 'gemini-2.5-flash' },
    openrouter: { name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openai/gpt-4.1-mini' },
    groq:       { name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', defaultModel: '' },
    mistral:    { name: 'Mistral AI', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', defaultModel: '' },
    deepseek:   { name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat' },
    xai:        { name: 'xAI (Grok)', kind: 'openai', baseUrl: 'https://api.x.ai/v1', defaultModel: '' },
    together:   { name: 'Together AI', kind: 'openai', baseUrl: 'https://api.together.xyz/v1', defaultModel: '' },
    ollama:     { name: 'Ollama (local)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', defaultModel: '', noKey: true },
    custom:     { name: 'Custom (OpenAI-compatible)', kind: 'openai', baseUrl: '', defaultModel: '' }
  };
  var PROVIDER_ORDER = ['openai', 'anthropic', 'gemini', 'openrouter', 'groq', 'mistral', 'deepseek', 'xai', 'together', 'ollama', 'custom'];
  var CONTENT_TYPES = ['logo', 'icon', 'illustration', 'photo', 'sketch', 'diagram', 'text', 'screenshot', 'other'];
  var DETAILS = ['low', 'medium', 'high', 'max'];
  var SMOOTHS = ['sharp', 'balanced', 'smooth'];
  var MAX_TOKENS = 1400;
  var NON_CHAT_MODEL = /(embed|whisper|tts|dall-e|moderation|rerank|transcribe|speech|audio-preview|realtime|sora|llama-guard|prompt-guard|gpt-image|flux|stable-diffusion|midjourney|seedream|imagen|ideogram)/i;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function trimBase(url) {
    return String(url || '').trim().replace(/\s+/g, '');
  }

  // Join a base URL (which may already carry a query such as api-version)
  // with an endpoint path and optional extra query parameters.
  function joinUrl(base, path, query) {
    var raw = String(base || '').trim();
    if (!raw) return '';
    var hashIdx = raw.indexOf('#');
    if (hashIdx >= 0) raw = raw.slice(0, hashIdx);
    var qIdx = raw.indexOf('?');
    var root = (qIdx >= 0 ? raw.slice(0, qIdx) : raw).replace(/\/+$/, '');
    var baseQuery = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
    var p = String(path || '');
    var pathQuery = '';
    var pq = p.indexOf('?');
    if (pq >= 0) { pathQuery = p.slice(pq + 1); p = p.slice(0, pq); }
    p = p.replace(/^\/+/, '');
    var all = [baseQuery, pathQuery, query || ''].filter(Boolean).join('&');
    var url = root + (p ? '/' + p : '');
    return all ? url + '?' + all : url;
  }

  function splitDataUrl(dataUrl) {
    var s = String(dataUrl || '');
    if (s.indexOf('data:') !== 0) return null;
    var comma = s.indexOf(',');
    if (comma < 0) return null;
    var meta = s.slice(5, comma);
    var data = s.slice(comma + 1);
    var mediaType = meta.split(';')[0] || 'image/jpeg';
    return { mediaType: mediaType, data: data };
  }

  function normalizeHex(value) {
    var h = String(value || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(h)) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return '#' + h.toLowerCase();
  }

  function intInRange(value, lo, hi, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    return clamp(Math.round(n), lo, hi);
  }

  function boolIn(value, fallback) {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1) return true;
    if (value === 'false' || value === 0) return false;
    return fallback;
  }

  function normalizeConfig(cfg) {
    cfg = cfg || {};
    var provider = PROVIDERS[cfg.provider] ? cfg.provider : 'openai';
    var def = PROVIDERS[provider];
    var extra = {};
    if (cfg.extraHeaders && typeof cfg.extraHeaders === 'object') {
      Object.keys(cfg.extraHeaders).forEach(function (k) {
        var v = cfg.extraHeaders[k];
        if (k && typeof v === 'string' && v.trim() && /^[A-Za-z0-9-]+$/.test(k)) extra[k] = v.trim();
      });
    }
    return {
      enabled: !!cfg.enabled,
      provider: provider,
      baseUrl: trimBase(cfg.baseUrl || def.baseUrl),
      apiKey: typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '',
      model: typeof cfg.model === 'string' ? cfg.model.trim() : (def.defaultModel || ''),
      smartContext: cfg.smartContext !== false,
      jsonMode: cfg.jsonMode !== false,
      extraHeaders: extra
    };
  }

  function providerList() {
    return PROVIDER_ORDER.map(function (id) {
      return { id: id, name: PROVIDERS[id].name, kind: PROVIDERS[id].kind, baseUrl: PROVIDERS[id].baseUrl, defaultModel: PROVIDERS[id].defaultModel, noKey: !!PROVIDERS[id].noKey };
    });
  }

  /* ---------- cURL import ---------- */

  function tokenizeCurl(input) {
    var s = String(input || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    s = s.replace(/\\[ \t]*\n/g, ' ').replace(/\^[ \t]*\n/g, ' ');
    var tokens = [];
    var cur = '';
    var has = false;
    var quote = null;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (quote) {
        if (ch === quote) { quote = null; continue; }
        if (quote === '"' && ch === '\\' && i + 1 < s.length) {
          var nx = s[i + 1];
          if (nx === '\n') { i++; continue; }
          if (nx === '"' || nx === '\\' || nx === '$' || nx === '`') { cur += nx; i++; continue; }
        }
        cur += ch;
        continue;
      }
      if (ch === '$' && s[i + 1] === "'") { quote = "'"; has = true; i++; continue; }
      if (ch === "'" || ch === '"') { quote = ch; has = true; continue; }
      if (ch === '\\' && i + 1 < s.length) { cur += s[i + 1]; has = true; i++; continue; }
      if (/\s/.test(ch)) {
        if (has) { tokens.push(cur); cur = ''; has = false; }
        continue;
      }
      cur += ch;
      has = true;
    }
    if (has) tokens.push(cur);
    return tokens;
  }

  var CURL_VALUE_FLAGS = ['-X', '--request', '-u', '--user', '-A', '--user-agent', '-e', '--referer', '-b', '--cookie',
    '-F', '--form', '-o', '--output', '-m', '--max-time', '--connect-timeout', '--retry', '--proxy', '-x', '--resolve', '--cacert', '--cert', '--key'];
  var DATA_FLAGS = ['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode'];

  function addHeader(headers, raw) {
    var s = String(raw || '');
    var idx = s.indexOf(':');
    if (idx < 1) return;
    var k = s.slice(0, idx).trim().toLowerCase();
    var v = s.slice(idx + 1).trim();
    if (k) headers[k] = v;
  }

  function realValue(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (/^\$/.test(v) || /^<.*>$/.test(v) || /^\{\{.*\}\}$/.test(v)) return '';
    if (/^(your[_-]?api[_-]?key|api[_-]?key|token|replace[_-]?me)$/i.test(v)) return '';
    return v;
  }

  function providerFromHost(host, port, pathname) {
    if (host === 'api.openai.com') return 'openai';
    if (host === 'api.anthropic.com') return 'anthropic';
    if (host === 'generativelanguage.googleapis.com') return pathname.indexOf('/openai') >= 0 ? 'custom' : 'gemini';
    if (host === 'openrouter.ai') return 'openrouter';
    if (host === 'api.groq.com') return 'groq';
    if (host === 'api.mistral.ai') return 'mistral';
    if (host === 'api.deepseek.com') return 'deepseek';
    if (host === 'api.x.ai') return 'xai';
    if (host === 'api.together.xyz') return 'together';
    if ((host === 'localhost' || host === '127.0.0.1') && port === '11434') return 'ollama';
    return 'custom';
  }

  function parseCurl(text) {
    var tokens = tokenizeCurl(text);
    if (!tokens.length) return { ok: false, error: 'Paste a cURL command first.' };
    var url = '';
    var headers = {};
    var dataParts = [];
    var method = '';
    var i, t, name, val, eq;

    for (i = 0; i < tokens.length; i++) {
      t = tokens[i];
      val = null;
      name = t;
      eq = t.indexOf('=');
      if (t.slice(0, 2) === '--' && eq > 0) {
        name = t.slice(0, eq);
        val = t.slice(eq + 1);
      } else if (/^-[HdXuAe]/.test(t) && t.length > 2) {
        name = t.slice(0, 2);
        val = t.slice(2);
      }

      if (name === '-H' || name === '--header') {
        addHeader(headers, val !== null ? val : tokens[++i]);
      } else if (DATA_FLAGS.indexOf(name) >= 0) {
        var d = val !== null ? val : tokens[++i];
        if (d !== undefined) dataParts.push(d);
      } else if (name === '--url') {
        url = val !== null ? val : (tokens[++i] || '');
      } else if (name === '-X' || name === '--request') {
        method = val !== null ? val : (tokens[++i] || '');
      } else if (CURL_VALUE_FLAGS.indexOf(name) >= 0) {
        if (val === null && tokens[i + 1] !== undefined && tokens[i + 1].charAt(0) !== '-') i++;
      } else if (/^https?:\/\//i.test(t) && !url) {
        url = t;
      }
    }

    if (!url) return { ok: false, error: 'No URL found in the cURL command.' };
    var parsed;
    try { parsed = new URL(url); } catch (err) { return { ok: false, error: 'The URL in the cURL command is not valid.' }; }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http and https URLs are supported.' };
    }

    var host = parsed.hostname.toLowerCase();
    var port = parsed.port;
    var pathname = parsed.pathname || '/';
    var provider = providerFromHost(host, port, pathname);
    var kind = PROVIDERS[provider].kind;
    var warnings = [];

    var dataText = dataParts.join('&');
    var body = null;
    if (dataText && dataText.charAt(0) === '@') {
      warnings.push('The request body comes from a file, so the model could not be read.');
    } else if (dataText && dataText.charAt(0) !== '$') {
      try { body = JSON.parse(dataText); } catch (err) { body = null; }
    }

    var model = '';
    if (body && typeof body === 'object') {
      if (body.model !== undefined) model = String(body.model);
      else if (body.modelId !== undefined) model = String(body.modelId);
    }

    var cleanPath = pathname.replace(/\/+$/, '');
    var base = '';
    if (provider === 'gemini') {
      var gm = cleanPath.match(/^(.*\/models)\/([^/:]+)(?::generateContent)?$/);
      if (gm) {
        base = parsed.origin + gm[1].replace(/\/models$/, '');
        if (!model) model = decodeURIComponent(gm[2]);
      } else {
        base = parsed.origin + cleanPath.replace(/\/models$/, '');
      }
    } else if (provider === 'anthropic') {
      base = parsed.origin + cleanPath.replace(/\/(messages|models|complete)$/, '');
    } else {
      base = parsed.origin + cleanPath.replace(/\/(chat\/completions|completions|responses|models)$/, '');
      if (provider === 'openai' && base === parsed.origin) base += '/v1';
    }
    if (!base || base === parsed.origin) base = base || (parsed.origin + cleanPath);

    var keyFromQuery = '';
    var queryParts = [];
    parsed.searchParams.forEach(function (v, k) {
      if (k.toLowerCase() === 'key' && provider === 'gemini') { keyFromQuery = v; return; }
      queryParts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    if (queryParts.length) base += '?' + queryParts.join('&');

    var apiKey = '';
    var sawUnresolvedKey = false;
    var auth = headers['authorization'];
    if (auth) {
      var bm = String(auth).match(/^Bearer\s+(.+)$/i);
      if (bm) {
        if (!realValue(bm[1])) sawUnresolvedKey = true;
        apiKey = realValue(bm[1]);
      } else if (/^\$|^<|\{\{/.test(String(auth).trim())) {
        sawUnresolvedKey = true;
      } else if (!/^Basic\s+/i.test(auth)) {
        apiKey = realValue(auth);
      }
    }
    if (!apiKey && headers['x-api-key']) {
      if (!realValue(headers['x-api-key'])) sawUnresolvedKey = true;
      apiKey = realValue(headers['x-api-key']);
    }
    if (!apiKey && headers['api-key']) {
      if (!realValue(headers['api-key'])) sawUnresolvedKey = true;
      apiKey = realValue(headers['api-key']);
    }
    if (!apiKey && headers['x-goog-api-key']) {
      if (!realValue(headers['x-goog-api-key'])) sawUnresolvedKey = true;
      apiKey = realValue(headers['x-goog-api-key']);
    }
    if (!apiKey && keyFromQuery) {
      if (!realValue(keyFromQuery)) sawUnresolvedKey = true;
      apiKey = realValue(keyFromQuery);
    }
    if (sawUnresolvedKey) warnings.push('The cURL command used a variable for the API key. Paste the real key.');
    if (method && method.toUpperCase() !== 'POST') warnings.push('The cURL method was ' + method.toUpperCase() + '; AI analysis sends POST requests.');

    var extraHeaders = {};
    if (headers['http-referer']) extraHeaders['HTTP-Referer'] = headers['http-referer'];
    if (headers['x-title']) extraHeaders['X-Title'] = headers['x-title'];
    if (headers['anthropic-version']) extraHeaders['anthropic-version'] = headers['anthropic-version'];

    return {
      ok: true,
      provider: provider,
      kind: kind,
      baseUrl: base,
      apiKey: apiKey,
      model: model,
      extraHeaders: extraHeaders,
      warnings: warnings
    };
  }

  /* ---------- Model listing ---------- */

  function modelsRequest(cfg) {
    var c = normalizeConfig(cfg);
    var def = PROVIDERS[c.provider];
    var base = trimBase(c.baseUrl) || def.baseUrl;
    if (!base) throw new Error('Set the provider base URL first.');
    var headers = { 'Accept': 'application/json' };
    var url;
    if (def.kind === 'anthropic') {
      url = joinUrl(base, '/models', 'limit=1000');
      if (c.apiKey) headers['x-api-key'] = c.apiKey;
      headers['anthropic-version'] = c.extraHeaders['anthropic-version'] || '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    } else if (def.kind === 'gemini') {
      url = joinUrl(base, '/models', 'pageSize=1000');
      if (c.apiKey) headers['x-goog-api-key'] = c.apiKey;
    } else {
      url = joinUrl(base, '/models');
      if (c.apiKey) headers['Authorization'] = 'Bearer ' + c.apiKey;
      if (c.extraHeaders['HTTP-Referer']) headers['HTTP-Referer'] = c.extraHeaders['HTTP-Referer'];
      if (c.extraHeaders['X-Title']) headers['X-Title'] = c.extraHeaders['X-Title'];
    }
    return { url: url, headers: headers, kind: def.kind, provider: c.provider };
  }

  function parseModels(kind, data) {
    var items;
    if (kind === 'gemini') items = (data && data.models) || [];
    else if (kind === 'anthropic') items = (data && data.data) || [];
    else items = (data && (data.data || data.models)) || (Array.isArray(data) ? data : []);
    var ids = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var id = '';
      if (typeof it === 'string') {
        id = it;
      } else if (it) {
        if (kind === 'gemini') {
          var methods = it.supportedGenerationMethods || it.supported_generation_methods;
          if (methods && methods.map(function (m) { return String(m).toLowerCase(); }).indexOf('generatecontent') < 0) continue;
          id = String(it.name || it.id || it.model || '').replace(/^models\//, '');
        } else {
          id = String(it.id || it.name || it.model || '');
        }
      }
      id = id.trim();
      if (!id || NON_CHAT_MODEL.test(id)) continue;
      ids.push(id);
    }
    var seen = Object.create(null);
    ids = ids.filter(function (id) {
      if (seen[id]) return false;
      seen[id] = true;
      return true;
    });
    ids.sort(function (a, b) { return a.localeCompare(b); });
    return ids;
  }

  function providerMessage(data) {
    if (!data) return '';
    if (typeof data === 'string') return data.slice(0, 300);
    if (typeof data.error === 'string') return data.error;
    if (data.error && data.error.message) return String(data.error.message);
    if (data.message) return typeof data.message === 'string' ? data.message : JSON.stringify(data.message).slice(0, 300);
    if (data.detail) return typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail).slice(0, 300);
    return '';
  }

  async function listModels(cfg, opts) {
    opts = opts || {};
    var fetchImpl = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    if (!fetchImpl) throw new Error('This environment cannot make network requests.');
    var req = modelsRequest(cfg);
    var res;
    try {
      res = await fetchImpl(req.url, { method: 'GET', headers: req.headers, signal: opts.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      var host = '';
      try { host = new URL(req.url).host; } catch (e) { /* noop */ }
      throw new Error('Could not reach ' + (host || 'the provider') + '. Check the base URL and provider CORS settings.');
    }
    var rawText = '';
    try { rawText = await res.text(); } catch (err) { rawText = ''; }
    var data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch (err) { data = null; }
    if (!res.ok) {
      var msg = providerMessage(data) || rawText.slice(0, 240) || (res.status + ' ' + res.statusText);
      throw new Error('HTTP ' + res.status + ': ' + msg);
    }
    if (!data) throw new Error('The model list was not valid JSON.');
    return parseModels(req.kind, data);
  }

  /* ---------- Chat request builders ---------- */

  function buildChatRequest(cfg, input) {
    var c = normalizeConfig(cfg);
    var def = PROVIDERS[c.provider];
    var base = trimBase(c.baseUrl) || def.baseUrl;
    if (!base) throw new Error('Set the provider base URL first.');
    var model = String(c.model || '').trim();
    if (!model) throw new Error('Choose a model first. Use Fetch to list models.');
    input = input || {};
    var system = String(input.system || '');
    var prompt = String(input.prompt || '');
    var image = input.imageDataUrl ? splitDataUrl(input.imageDataUrl) : null;
    var jsonMode = input.jsonMode !== undefined ? !!input.jsonMode : c.jsonMode;
    var headers = { 'Content-Type': 'application/json' };
    var body, url;

    if (def.kind === 'anthropic') {
      url = joinUrl(base, '/messages');
      if (c.apiKey) headers['x-api-key'] = c.apiKey;
      headers['anthropic-version'] = c.extraHeaders['anthropic-version'] || '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
      var content;
      if (image) {
        content = [
          { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
          { type: 'text', text: prompt }
        ];
      } else {
        content = prompt;
      }
      body = { model: model, max_tokens: MAX_TOKENS, system: system, messages: [{ role: 'user', content: content }] };
    } else if (def.kind === 'gemini') {
      var gmodel = model.replace(/^models\//, '');
      url = joinUrl(base, '/models/' + encodeURIComponent(gmodel) + ':generateContent');
      if (c.apiKey) headers['x-goog-api-key'] = c.apiKey;
      var parts = [];
      if (image) parts.push({ inlineData: { mimeType: image.mediaType, data: image.data } });
      parts.push({ text: prompt });
      var gen = { temperature: 0.2, maxOutputTokens: MAX_TOKENS };
      if (jsonMode) gen.responseMimeType = 'application/json';
      body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: parts }],
        generationConfig: gen
      };
    } else {
      url = joinUrl(base, '/chat/completions');
      if (c.apiKey) headers['Authorization'] = 'Bearer ' + c.apiKey;
      var userContent;
      if (image) {
        userContent = [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: input.imageDataUrl } }
        ];
      } else {
        userContent = prompt;
      }
      body = { model: model, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }] };
      if (jsonMode) body.response_format = { type: 'json_object' };
    }

    if (c.extraHeaders) {
      Object.keys(c.extraHeaders).forEach(function (k) {
        var lower = k.toLowerCase();
        if (lower === 'content-type' || lower === 'authorization' || lower === 'x-api-key' || lower === 'x-goog-api-key' || lower === 'host' || lower === 'content-length') return;
        if (lower === 'anthropic-version' && def.kind === 'anthropic') return;
        headers[k] = c.extraHeaders[k];
      });
    }
    return { url: url, headers: headers, body: body, kind: def.kind };
  }

  function parseChatResponse(kind, data) {
    var errMsg = providerMessage(data);
    if (data && data.error && errMsg) throw new Error(errMsg);
    var text = '';
    if (kind === 'anthropic') {
      var blocks = data && data.content;
      if (Array.isArray(blocks)) {
        text = blocks.filter(function (b) { return b && b.type === 'text' && typeof b.text === 'string'; })
          .map(function (b) { return b.text; }).join('\n');
      }
    } else if (kind === 'gemini') {
      if (data && data.promptFeedback && data.promptFeedback.blockReason) {
        throw new Error('The model blocked the request (' + data.promptFeedback.blockReason + ').');
      }
      var cand = data && data.candidates && data.candidates[0];
      var parts = cand && cand.content && cand.content.parts;
      if (Array.isArray(parts)) {
        text = parts.map(function (p) { return p && typeof p.text === 'string' ? p.text : ''; })
          .filter(Boolean).join('\n');
      }
    } else {
      var choice = data && data.choices && data.choices[0];
      var msg = choice && (choice.message || choice.delta);
      var content = msg ? msg.content : (choice && choice.text);
      if (typeof content === 'string') text = content;
      else if (Array.isArray(content)) {
        text = content.map(function (p) {
          return typeof p === 'string' ? p : (p && typeof p.text === 'string' ? p.text : '');
        }).filter(Boolean).join('\n');
      }
    }
    text = String(text || '').trim();
    if (!text) throw new Error('The model returned an empty reply.');
    return text;
  }

  /* ---------- Prompts and plan validation ---------- */

  var SYSTEM_JSON = [
    'You are the vector-trace analyst inside AI Vector Tracer, a raster-to-SVG tool.',
    'The app traces pixels locally with ImageTracer. You inspect the picture and trace report and choose settings that make the SVG more accurate, cleaner and smaller.',
    'You never write SVG path data. You only return decisions.',
    'Return ONLY one JSON object (no markdown, no prose) with this exact shape:',
    '{"summary":"one short sentence",',
    ' "contentType":"logo|icon|illustration|photo|sketch|diagram|text|screenshot|other",',
    ' "subject":"what the image shows (max 8 words)",',
    ' "background":{"isPlain":true,"hex":"#ffffff","shouldRemove":true},',
    ' "recommended":{"mode":"color|mono","colors":2-32,"threshold":20-235,"detail":"low|medium|high|max","smooth":"sharp|balanced|smooth","removeBg":true|false,"bgTolerance":10-150},',
    ' "palette":["#rrggbb", ...],',
    ' "why":["short reason", ...]}',
    'Decision rules:',
    '- Flat logos, icons, badges, screens: colors = number of real solid fills (2-8); detail high (max for small fine detail); smooth sharp; removeBg true only when a plain backdrop is not part of the design, with bgTolerance 40-90; palette = exact ink/fill colours if 2-8 clear colours exist, else [].',
    '- Line art, signatures, sketches, scans: mode mono; threshold 110-170 so strokes stay solid; detail high; smooth balanced; removeBg true when paper is the backdrop.',
    '- Flat illustrations and posters: colors 6-20; detail high; smooth balanced or sharp; removeBg false unless the backdrop is a plain solid.',
    '- Photos and textured art: colors 16-28; detail medium; smooth smooth; removeBg false (true only with a clean, plain studio backdrop); palette [].',
    '- If the current trace already fits, keep the values. Change only what improves accuracy or cleanliness.',
    '- Lower colors or detail when there are many stray specks or a huge file; raise detail when edges or small details are missing.',
    '- Keep palette colours faithful to the picture; never invent colours. palette length must be <= recommended.colors. When palette has 2 or more colours, set colors = palette.length and mode = color.',
    '- If no image is attached, decide from the trace report alone.',
    '- Keep the reply small (under 350 words).'
  ].join('\n');

  var SYSTEM_TEXT = [
    'You are the vector-trace analyst inside AI Vector Tracer, a raster-to-SVG tool.',
    'The app traces pixels locally with ImageTracer. You inspect the picture and trace report and advise how to make the SVG more accurate, cleaner and smaller.',
    'You never write SVG path data.',
    'Reply in at most 6 short lines (under 150 words). For each line give one concrete change: the setting name, its new value, and why. Mention palette colours as hex codes when useful.',
    'Settings: mode (color or mono), colors (2-32), threshold (20-235), detail (low, medium, high, max), smooth (sharp, balanced, smooth), removeBg (on or off), background tolerance (10-150).',
    'Reference: flat logos/icons -> few colors, detail high, smooth sharp, removeBg on for plain backdrop; line art -> mono, threshold 110-170, smooth balanced; flat art -> colors 6-20, detail high, smooth balanced; photos -> colors 16-28, detail medium, smooth smooth, removeBg off.'
  ].join('\n');

  function buildSystemPrompt(jsonMode) {
    return jsonMode === false ? SYSTEM_TEXT : SYSTEM_JSON;
  }

  function buildPrompt(report, imageIncluded) {
    var lines = [];
    lines.push(imageIncluded ? 'A downscaled preview of the image is attached.' : 'No image pixels are attached. Use the trace report only.');
    lines.push('Trace report (JSON):');
    lines.push(JSON.stringify(report));
    lines.push('Give your best trace plan for this image now.');
    return lines.join('\n');
  }

  function extractJson(text) {
    if (text && typeof text === 'object') return text;
    var s = String(text || '').trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try { return JSON.parse(s); } catch (err) { /* try harder */ }
    var start = s.indexOf('{');
    var end = s.lastIndexOf('}');
    if (start >= 0 && end > start) {
      var body = s.slice(start, end + 1);
      try { return JSON.parse(body); } catch (err2) { /* try repair */ }
      try { return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')); } catch (err3) { /* give up */ }
    }
    return null;
  }

  function normalizePlan(raw, fallback) {
    var fb = Object.assign({ mode: 'color', colors: 8, threshold: 128, detail: 'high', smooth: 'balanced', removeBg: false, bgTolerance: 60 }, fallback || {});
    var src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var valid = !!(src.recommended || src.settings || src.summary || src.palette || src.why || src.contentType || src.mode);
    var recIn = src.recommended && typeof src.recommended === 'object' ? src.recommended
      : (src.settings && typeof src.settings === 'object' ? src.settings : src);
    var rec = {
      mode: recIn.mode === 'mono' || recIn.mode === 'color' ? recIn.mode : fb.mode,
      colors: intInRange(recIn.colors, 2, 32, fb.colors),
      threshold: intInRange(recIn.threshold, 20, 235, fb.threshold),
      detail: DETAILS.indexOf(recIn.detail) >= 0 ? recIn.detail : fb.detail,
      smooth: SMOOTHS.indexOf(recIn.smooth) >= 0 ? recIn.smooth : fb.smooth,
      removeBg: boolIn(recIn.removeBg, !!fb.removeBg),
      bgTolerance: intInRange(recIn.bgTolerance, 10, 150, fb.bgTolerance)
    };

    var palette = [];
    var rawPal = Array.isArray(src.palette) ? src.palette : [];
    for (var i = 0; i < rawPal.length && palette.length < 32; i++) {
      var hex = normalizeHex(rawPal[i]);
      if (hex && palette.indexOf(hex) < 0) palette.push(hex);
    }
    if (rec.mode !== 'color' || palette.length < 2) palette = [];
    if (palette.length >= 2) {
      palette = palette.slice(0, 32);
      rec.colors = palette.length;
    }

    var summary = typeof src.summary === 'string' ? src.summary.trim().slice(0, 500) : '';
    var subject = typeof src.subject === 'string' ? src.subject.trim().slice(0, 200) : '';
    var contentType = CONTENT_TYPES.indexOf(src.contentType) >= 0 ? src.contentType : 'other';
    var why = Array.isArray(src.why) ? src.why.map(function (v) { return String(v || '').trim().slice(0, 300); }).filter(Boolean).slice(0, 8) : [];
    var bgIn = src.background && typeof src.background === 'object' ? src.background : {};
    var background = {
      isPlain: bgIn.isPlain === true,
      hex: normalizeHex(bgIn.hex),
      shouldRemove: bgIn.shouldRemove === true
    };

    var hasChanges = rec.mode !== fb.mode || rec.colors !== fb.colors || rec.threshold !== fb.threshold ||
      rec.detail !== fb.detail || rec.smooth !== fb.smooth || rec.removeBg !== !!fb.removeBg || rec.bgTolerance !== fb.bgTolerance;

    return {
      valid: valid,
      summary: summary,
      subject: subject,
      contentType: contentType,
      background: background,
      recommended: rec,
      palette: palette,
      why: why,
      hasChanges: hasChanges || palette.length >= 2
    };
  }

  async function runAnalysis(cfg, input, opts) {
    opts = opts || {};
    var fetchImpl = opts.fetch || (typeof fetch !== 'undefined' ? fetch.bind(root) : null);
    if (!fetchImpl) throw new Error('This environment cannot make network requests.');
    var c = normalizeConfig(cfg);
    input = input || {};
    var fallback = input.fallbackSettings || {};
    var jsonMode = input.jsonMode !== undefined ? !!input.jsonMode : c.jsonMode;
    var system = input.system || buildSystemPrompt(jsonMode);
    var prompt = input.prompt || '';
    var imageDataUrl = input.imageDataUrl || null;
    var attempt = 0;

    while (true) {
      var req = buildChatRequest(Object.assign({}, c, { jsonMode: jsonMode }), {
        system: system, prompt: prompt, imageDataUrl: imageDataUrl, jsonMode: jsonMode
      });
      var res;
      try {
        res = await fetchImpl(req.url, {
          method: 'POST',
          headers: req.headers,
          body: JSON.stringify(req.body),
          signal: opts.signal
        });
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        var host = '';
        try { host = new URL(req.url).host; } catch (e) { /* noop */ }
        throw new Error('Could not reach ' + (host || 'the provider') + '. Check the base URL, API key, and CORS settings.');
      }
      var rawText = '';
      try { rawText = await res.text(); } catch (err) { rawText = ''; }
      var data = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch (err) { data = null; }
      if (!res.ok) {
        var msg = providerMessage(data) || rawText.slice(0, 240) || (res.status + ' ' + res.statusText);
        // Some OpenAI-compatible models reject response_format. Retry once without it.
        if (attempt === 0 && jsonMode && req.kind === 'openai' && res.status === 400 && /response_format|json_object|json mode|structured/i.test(msg)) {
          attempt++;
          jsonMode = false;
          continue;
        }
        throw new Error('HTTP ' + res.status + ': ' + msg);
      }
      if (!data) throw new Error('The provider returned a response that is not JSON.');
      var text = parseChatResponse(req.kind, data);
      var json = extractJson(text);
      var plan = json ? normalizePlan(json, fallback) : null;
      return {
        text: text,
        json: json,
        plan: plan,
        usesJson: jsonMode,
        jsonFallback: attempt > 0,
        endpoint: req.url,
        imageSent: !!imageDataUrl
      };
    }
  }

  return {
    PROVIDERS: PROVIDERS,
    providerList: providerList,
    normalizeConfig: normalizeConfig,
    joinUrl: joinUrl,
    parseCurl: parseCurl,
    tokenizeCurl: tokenizeCurl,
    modelsRequest: modelsRequest,
    parseModels: parseModels,
    listModels: listModels,
    buildChatRequest: buildChatRequest,
    parseChatResponse: parseChatResponse,
    buildSystemPrompt: buildSystemPrompt,
    buildPrompt: buildPrompt,
    extractJson: extractJson,
    normalizePlan: normalizePlan,
    runAnalysis: runAnalysis
  };
});
