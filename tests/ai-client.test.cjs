/* Focused Node checks for the AI client (no browser, mock fetch). */
const path = require('path');
const assert = require('assert');
const AI = require(path.join(__dirname, '..', 'ai-client.js'));

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

function mockFetch(handler) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push({ url, opts });
    const r = handler(url, opts, calls.length);
    const status = r.status || 200;
    const body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
    return { ok: status >= 200 && status < 300, status, statusText: r.statusText || '', text: async () => body };
  };
  fn.calls = calls;
  return fn;
}

test('cURL import: OpenAI with Bearer key, JSON body and line continuations', () => {
  const curl = `curl https://api.openai.com/v1/chat/completions \\\n    -H "Content-Type: application/json" \\\n    -H "Authorization: Bearer sk-test-123" \\\n    -d '{"model":"gpt-4.1-mini","messages":[{"role":"user","content":"hi"}]}'`;
  const r = AI.parseCurl(curl);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.provider, 'openai');
  assert.strictEqual(r.baseUrl, 'https://api.openai.com/v1');
  assert.strictEqual(r.apiKey, 'sk-test-123');
  assert.strictEqual(r.model, 'gpt-4.1-mini');
});

test('cURL import: Anthropic with x-api-key and version header', () => {
  const curl = `curl https://api.anthropic.com/v1/messages -H 'x-api-key: sk-ant-abc' -H 'anthropic-version: 2023-06-01' -H 'content-type: application/json' -d '{"model":"claude-sonnet-4-5","max_tokens":100,"messages":[]}'`;
  const r = AI.parseCurl(curl);
  assert.strictEqual(r.provider, 'anthropic');
  assert.strictEqual(r.baseUrl, 'https://api.anthropic.com/v1');
  assert.strictEqual(r.apiKey, 'sk-ant-abc');
  assert.strictEqual(r.model, 'claude-sonnet-4-5');
  assert.strictEqual(r.extraHeaders['anthropic-version'], '2023-06-01');
});

test('cURL import: Gemini URL with key query and model path', () => {
  const curl = `curl "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIza-test" -H 'Content-Type: application/json' -d '{"contents":[{"parts":[{"text":"hi"}]}]}'`;
  const r = AI.parseCurl(curl);
  assert.strictEqual(r.provider, 'gemini');
  assert.strictEqual(r.baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
  assert.strictEqual(r.model, 'gemini-2.5-flash');
  assert.strictEqual(r.apiKey, 'AIza-test');
});

test('cURL import: OpenRouter, Ollama, custom host and unresolved key variable', () => {
  const or = AI.parseCurl(`curl https://openrouter.ai/api/v1/chat/completions -H "Authorization: Bearer or-key" -H "HTTP-Referer: http://localhost" -d '{"model":"openai/gpt-4.1-mini"}'`);
  assert.strictEqual(or.provider, 'openrouter');
  assert.strictEqual(or.baseUrl, 'https://openrouter.ai/api/v1');
  assert.strictEqual(or.extraHeaders['HTTP-Referer'], 'http://localhost');

  const ol = AI.parseCurl(`curl http://localhost:11434/v1/chat/completions -d '{"model":"llava"}'`);
  assert.strictEqual(ol.provider, 'ollama');
  assert.strictEqual(ol.baseUrl, 'http://localhost:11434/v1');
  assert.strictEqual(ol.model, 'llava');

  const custom = AI.parseCurl(`curl https://ai.example.com/v1/chat/completions -H "Authorization: Bearer $MY_KEY" -d '{"model":"my-model"}'`);
  assert.strictEqual(custom.provider, 'custom');
  assert.strictEqual(custom.baseUrl, 'https://ai.example.com/v1');
  assert.strictEqual(custom.apiKey, '');
  assert.ok(custom.warnings.some((w) => /variable/i.test(w)));

  const attached = AI.parseCurl(`curl -sS -X POST 'https://ai.example.com/openai/v1/chat/completions?api-version=2025-01-01' -H'Authorization: Bearer key-9' -d'{"model":"dep-1"}'`);
  assert.strictEqual(attached.provider, 'custom');
  assert.strictEqual(attached.baseUrl, 'https://ai.example.com/openai/v1?api-version=2025-01-01');
  assert.strictEqual(attached.apiKey, 'key-9');
  assert.strictEqual(attached.model, 'dep-1');

  assert.strictEqual(AI.parseCurl('').ok, false);
  assert.strictEqual(AI.parseCurl('curl not-a-url').ok, false);
});

test('model fetch: OpenAI-compatible URL, auth header and filtering', async () => {
  const fetch = mockFetch(() => ({
    body: { data: [{ id: 'gpt-4.1-mini' }, { id: 'text-embedding-3-small' }, { id: 'whisper-1' }, { id: 'o4-mini' }] }
  }));
  const cfg = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-1', model: 'gpt-4.1-mini' };
  const models = await AI.listModels(cfg, { fetch });
  assert.deepStrictEqual(models, ['gpt-4.1-mini', 'o4-mini']);
  assert.strictEqual(fetch.calls[0].url, 'https://api.openai.com/v1/models');
  assert.strictEqual(fetch.calls[0].opts.headers.Authorization, 'Bearer sk-1');
});

test('model fetch: Anthropic and Gemini endpoints and parsing', async () => {
  const af = mockFetch(() => ({ body: { data: [{ id: 'claude-sonnet-4-5' }, { id: 'claude-haiku-4-5' }] } }));
  const am = await AI.listModels({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk-ant' }, { fetch: af });
  assert.deepStrictEqual(am, ['claude-haiku-4-5', 'claude-sonnet-4-5']);
  assert.ok(af.calls[0].url.includes('/v1/models?limit=1000'));
  assert.strictEqual(af.calls[0].opts.headers['x-api-key'], 'sk-ant');
  assert.strictEqual(af.calls[0].opts.headers['anthropic-dangerous-direct-browser-access'], 'true');

  const gf = mockFetch(() => ({
    body: { models: [
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] }
    ] }
  }));
  const gm = await AI.listModels({ provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIza' }, { fetch: gf });
  assert.deepStrictEqual(gm, ['gemini-2.5-flash', 'gemini-2.5-pro']);
  assert.ok(gf.calls[0].url.includes('/v1beta/models?pageSize=1000'));
  assert.strictEqual(gf.calls[0].opts.headers['x-goog-api-key'], 'AIza');
});

test('chat request: OpenAI-compatible with and without image, JSON mode', () => {
  const cfg = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-1', model: 'gpt-4.1-mini' };
  const img = 'data:image/jpeg;base64,AAAA';
  const withImg = AI.buildChatRequest(cfg, { system: 'S', prompt: 'P', imageDataUrl: img, jsonMode: true });
  assert.strictEqual(withImg.url, 'https://api.openai.com/v1/chat/completions');
  assert.strictEqual(withImg.headers.Authorization, 'Bearer sk-1');
  assert.deepStrictEqual(withImg.body.response_format, { type: 'json_object' });
  const user = withImg.body.messages[1].content;
  assert.strictEqual(user[1].type, 'image_url');
  assert.strictEqual(user[1].image_url.url, img);

  const noImg = AI.buildChatRequest(cfg, { system: 'S', prompt: 'P', imageDataUrl: null, jsonMode: false });
  assert.strictEqual(typeof noImg.body.messages[1].content, 'string');
  assert.strictEqual(noImg.body.response_format, undefined);
});

test('chat request: Anthropic and Gemini formats', () => {
  const img = 'data:image/jpeg;base64,BBBB';
  const ant = AI.buildChatRequest({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', apiKey: 'k', model: 'claude-sonnet-4-5' }, { system: 'S', prompt: 'P', imageDataUrl: img });
  assert.strictEqual(ant.url, 'https://api.anthropic.com/v1/messages');
  assert.strictEqual(ant.headers['x-api-key'], 'k');
  assert.strictEqual(ant.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.strictEqual(ant.body.messages[0].content[0].source.media_type, 'image/jpeg');
  assert.strictEqual(ant.body.messages[0].content[0].source.data, 'BBBB');

  const gem = AI.buildChatRequest({ provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'g', model: 'gemini-2.5-flash' }, { system: 'S', prompt: 'P', imageDataUrl: img, jsonMode: true });
  assert.strictEqual(gem.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.strictEqual(gem.headers['x-goog-api-key'], 'g');
  assert.strictEqual(gem.body.contents[0].parts[0].inlineData.data, 'BBBB');
  assert.strictEqual(gem.body.generationConfig.responseMimeType, 'application/json');
});

test('reply parsing: all three provider shapes and provider errors', () => {
  assert.strictEqual(AI.parseChatResponse('openai', { choices: [{ message: { content: 'hello' } }] }), 'hello');
  assert.strictEqual(AI.parseChatResponse('openai', { choices: [{ message: { content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] } }] }), 'a\nb');
  assert.strictEqual(AI.parseChatResponse('anthropic', { content: [{ type: 'text', text: 'claude' }] }), 'claude');
  assert.strictEqual(AI.parseChatResponse('gemini', { candidates: [{ content: { parts: [{ text: 'gem' }] } }] }), 'gem');
  assert.throws(() => AI.parseChatResponse('openai', { error: { message: 'Invalid API key' } }), /Invalid API key/);
  assert.throws(() => AI.parseChatResponse('gemini', { promptFeedback: { blockReason: 'SAFETY' } }), /blocked/);
  assert.throws(() => AI.parseChatResponse('openai', { choices: [{ message: { content: '' } }] }), /empty/);
});

test('extractJson and normalizePlan clamp values, expand hex and trim palette', () => {
  const parsed = AI.extractJson('```json\n{"summary":"ok","recommended":{"mode":"color","colors":99,"detail":"ultra","smooth":"sharp","removeBg":"true","bgTolerance":5},"palette":["#ABC","#123456","#abc", "zzz"],"why":["r1","r2"]}\n```');
  assert.strictEqual(parsed.summary, 'ok');
  const fb = { mode: 'color', colors: 8, threshold: 128, detail: 'high', smooth: 'balanced', removeBg: false, bgTolerance: 60 };
  const plan = AI.normalizePlan(parsed, fb);
  assert.strictEqual(plan.valid, true);
  assert.strictEqual(plan.recommended.colors, 2, 'palette length wins');
  assert.strictEqual(plan.recommended.detail, 'high', 'unknown detail falls back');
  assert.strictEqual(plan.recommended.smooth, 'sharp');
  assert.strictEqual(plan.recommended.removeBg, true);
  assert.strictEqual(plan.recommended.bgTolerance, 10, 'clamped to min');
  assert.deepStrictEqual(plan.palette, ['#aabbcc', '#123456']);
  assert.strictEqual(plan.hasChanges, true);

  const mono = AI.normalizePlan({ recommended: { mode: 'mono', threshold: 300 }, palette: ['#112233', '#445566'] }, fb);
  assert.strictEqual(mono.recommended.mode, 'mono');
  assert.strictEqual(mono.recommended.threshold, 235);
  assert.deepStrictEqual(mono.palette, []);
  assert.deepStrictEqual(AI.normalizePlan({ recommended: fb }, fb).hasChanges, false);
  assert.strictEqual(AI.extractJson('no json here'), null);
});

test('runAnalysis: sends image only with smart context, returns plan and retries JSON-mode rejection', async () => {
  const reply = { summary: 'Flat logo', contentType: 'logo', recommended: { mode: 'color', colors: 4, threshold: 128, detail: 'high', smooth: 'sharp', removeBg: true, bgTolerance: 70 }, palette: ['#111111', '#eeeeee'], why: ['few flat fills'] };
  const fetch = mockFetch(() => ({ body: { choices: [{ message: { content: JSON.stringify(reply) } }] } }));
  const cfg = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-1', model: 'gpt-4.1-mini' };
  const fb = { mode: 'color', colors: 8, threshold: 128, detail: 'high', smooth: 'balanced', removeBg: false, bgTolerance: 60 };
  const out = await AI.runAnalysis(cfg, { prompt: 'P', imageDataUrl: 'data:image/jpeg;base64,ZZ', jsonMode: true, fallbackSettings: fb }, { fetch });
  assert.strictEqual(out.imageSent, true);
  assert.strictEqual(out.plan.valid, true);
  assert.strictEqual(out.plan.recommended.colors, 2);
  const sent = JSON.parse(fetch.calls[0].opts.body);
  assert.strictEqual(sent.messages[1].content[1].type, 'image_url');

  const fetch2 = mockFetch(() => ({ body: { choices: [{ message: { content: 'Use 4 colors.' } }] } }));
  const out2 = await AI.runAnalysis(cfg, { prompt: 'P', imageDataUrl: null, jsonMode: false, fallbackSettings: fb }, { fetch: fetch2 });
  assert.strictEqual(out2.imageSent, false);
  assert.strictEqual(out2.plan, null);
  assert.strictEqual(out2.text, 'Use 4 colors.');
  const sent2 = JSON.parse(fetch2.calls[0].opts.body);
  assert.strictEqual(typeof sent2.messages[1].content, 'string');

  const retryFetch = mockFetch((url, opts, n) => {
    if (n === 1) return { status: 400, body: { error: { message: 'response_format is not supported by this model' } } };
    return { body: { choices: [{ message: { content: JSON.stringify({ summary: 'ok' }) } }] } };
  });
  const out3 = await AI.runAnalysis(cfg, { prompt: 'P', jsonMode: true, fallbackSettings: fb }, { fetch: retryFetch });
  assert.strictEqual(retryFetch.calls.length, 2);
  assert.strictEqual(out3.jsonFallback, true);
  assert.strictEqual(JSON.parse(retryFetch.calls[1].opts.body).response_format, undefined);
  assert.strictEqual(out3.plan.valid, true);
});

test('normalizeConfig fills defaults and ignores unsafe header names', () => {
  const c = AI.normalizeConfig({ provider: 'nope', extraHeaders: { 'X-Title': 'VT', 'bad header': 'x', Authorization: 'nope' } });
  assert.strictEqual(c.provider, 'openai');
  assert.strictEqual(c.baseUrl, 'https://api.openai.com/v1');
  assert.strictEqual(c.smartContext, true);
  assert.strictEqual(c.jsonMode, true);
  assert.deepStrictEqual(Object.keys(c.extraHeaders).sort(), ['Authorization', 'X-Title']);
  assert.ok(AI.providerList().some((p) => p.id === 'custom' && p.kind === 'openai'));
  assert.ok(AI.providerList().some((p) => p.id === 'ollama' && p.noKey));
});

(async () => {
  let passed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      passed++;
      console.log('PASS', name);
    } catch (err) {
      console.error('FAIL', name, '\n ', err.stack || err);
      process.exitCode = 1;
    }
  }
  console.log(`\n${passed} AI checks passed.`);
})();
