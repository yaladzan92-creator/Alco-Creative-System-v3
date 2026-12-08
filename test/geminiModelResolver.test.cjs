const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGeminiResolver, classifyGeminiError, MODEL_CACHE_TTL } = require('../src/lib/geminiModelResolver.ts');

const fixture = (id, changes = {}) => ({
  name: 'models/' + id, supportedGenerationMethods: ['generateContent'],
  inputTokenLimit: 100000, outputTokenLimit: 8192, ...changes,
});
const lite = fixture('gemini-8.5-flash-lite');
const flash = fixture('gemini-8.5-flash');
const pro = fixture('gemini-8.5-pro');
const opts = { prompt: 'prompt asli', systemInstruction: 'instruksi asli', responseMimeType: 'application/json' };
const reply = (models) => Response.json({ models });
const fails = (code) => error => error.code === code;
const fakeError = (code, message, details = []) => ({ status: code, message: JSON.stringify({ error: { code, message, details } }) });

test('ListModels paginates with a header, filters unsupported families, and coalesces matching keys', async () => {
  const calls = [];
  const resolver = createGeminiResolver({ request: async (url, init) => {
    assert.equal(url.origin, 'https://generativelanguage.googleapis.com');
    assert.equal(url.pathname, '/v1beta/models');
    assert.equal(init.headers['x-goog-api-key'], 'private-key');
    assert.ok(!url.search.includes('private-key'));
    calls.push(url.searchParams.get('pageToken'));
    if (calls.length === 1) return Response.json({ models: [flash,
      fixture('gemini-9.0-flash-preview'), fixture('gemini-9.0-flash-exp'),
      fixture('gemini-9.0-flash-image'), fixture('gemini-flash-latest'),
      fixture('gemini-9.0-pro', { supportedGenerationMethods: ['embedContent'] }),
      fixture('gemini-9.0-flash', { outputTokenLimit: 100 })], nextPageToken: 'two' });
    return reply([lite, flash, pro]);
  } });
  const [a, b] = await Promise.all([resolver.models('private-key'), resolver.models('private-key')]);
  assert.deepEqual(a, b);
  assert.deepEqual(calls, [null, 'two']);
  assert.deepEqual(a.models.map(model => model.id), ['gemini-8.5-flash', 'gemini-8.5-flash-lite', 'gemini-8.5-pro']);
  assert.equal(a.activeModel, 'gemini-8.5-flash-lite');
  assert.ok(!JSON.stringify(a).includes('private-key'));
});

test('cache lasts 24 hours, separates API keys, and supports explicit refresh', async () => {
  let time = 100;
  const calls = [];
  const resolver = createGeminiResolver({ now: () => time, request: async (_url, init) => {
    const key = init.headers['x-goog-api-key'];
    calls.push(key);
    return reply(key === 'key-a' ? [lite] : [flash]);
  } });
  assert.equal((await resolver.models('key-a')).activeModel, 'gemini-8.5-flash-lite');
  time += MODEL_CACHE_TTL - 1;
  await resolver.models('key-a');
  assert.equal((await resolver.models('key-b')).activeModel, 'gemini-8.5-flash');
  time++;
  await resolver.models('key-a');
  await resolver.models('key-a', undefined, true);
  assert.deepEqual(calls, ['key-a', 'key-b', 'key-a', 'key-a']);
});

test('active compatible model stays selected when a preferred listing appears', async () => {
  let listing = [flash];
  const resolver = createGeminiResolver({ request: async () => reply(listing) });
  await resolver.generate('key', opts, async model => model);
  listing = [lite, flash];
  assert.equal((await resolver.models('key', undefined, true)).activeModel, 'gemini-8.5-flash');
});

test('retired model triggers one refresh and fallback without reusing the retired model', async () => {
  let loads = 0;
  const calls = [];
  const resolver = createGeminiResolver({ request: async () => reply(++loads === 1 ? [lite] : [lite, flash]) });
  const output = await resolver.generate('key', opts, async model => {
    calls.push(model);
    if (model.endsWith('-lite')) throw fakeError(404, 'Model not found');
    return '{"result":"existing output contract"}';
  });
  assert.equal(loads, 2);
  assert.deepEqual(calls, ['gemini-8.5-flash-lite', 'gemini-8.5-flash']);
  assert.equal(output.result, '{"result":"existing output contract"}');
  assert.equal((await resolver.models('key')).activeModel, output.model);
});

test('manual model validates discovery and never switches automatically', async () => {
  let loads = 0;
  const calls = [];
  const resolver = createGeminiResolver({ request: async () => { loads++; return reply([lite, pro]); } });
  await assert.rejects(resolver.generate('key', { ...opts, model: 'gemini-8.5-pro' }, async model => {
    calls.push(model);
    throw fakeError(404, 'Model retired');
  }), fails('MODEL_UNAVAILABLE'));
  assert.deepEqual(calls, ['gemini-8.5-pro']);
  assert.equal(loads, 2);
  assert.equal((await resolver.models('key', 'gemini-8.5-pro')).activeModel, null);
  await assert.rejects(resolver.generate('key', { ...opts, model: 'gemini-9.0-flash-preview' }, async () => assert.fail()), fails('MODEL_UNAVAILABLE'));
});

test('quota, rate limits, invalid key and invalid request never retry generation', async () => {
  for (const [error, expected] of [
    [fakeError(429, 'Quota exceeded', [{ quotaId: 'GenerateRequestsPerDay' }]), 'QUOTA_EXCEEDED'],
    [fakeError(429, 'Rate limit', [{ quotaId: 'GenerateRequestsPerMinute' }]), 'RATE_LIMITED'],
    [fakeError(400, 'API key not valid'), 'API_KEY_INVALID'],
    [fakeError(400, 'Bad input'), 'INVALID_REQUEST'],
  ]) {
    const resolver = createGeminiResolver({ request: async () => reply([lite, flash]) });
    let calls = 0;
    await assert.rejects(resolver.generate('key', opts, async () => { calls++; throw error; }), fails(expected));
    assert.equal(calls, 1);
  }
});

test('transient server failures retry the same model before one fallback; network failure never switches', async () => {
  const resolver = createGeminiResolver({ request: async () => reply([lite, flash]), sleep: async () => {} });
  const calls = [];
  await resolver.generate('key', opts, async model => {
    calls.push(model);
    if (calls.length < 3) throw fakeError(503, 'Unavailable');
    return 'ok';
  });
  assert.deepEqual(calls, ['gemini-8.5-flash-lite', 'gemini-8.5-flash-lite', 'gemini-8.5-flash']);
  calls.length = 0;
  await assert.rejects(resolver.generate('key', opts, async model => {
    calls.push(model);
    throw new TypeError('fetch failed');
  }), fails('NETWORK_ERROR'));
  assert.deepEqual(calls, ['gemini-8.5-flash', 'gemini-8.5-flash']);
});

test('failed discovery is surfaced and can be retried without a hardcoded model', async () => {
  let canList = false;
  const resolver = createGeminiResolver({ request: async () => {
    if (!canList) return Response.json({ error: { code: 503, message: 'Sensitive detail' } }, { status: 503 });
    return reply([lite]);
  } });
  await assert.rejects(resolver.generate('key', opts, async () => assert.fail()),
    error => error.code === 'SERVER_ERROR' && !error.message.includes('Sensitive'));
  canList = true;
  assert.equal((await resolver.models('key')).activeModel, 'gemini-8.5-flash-lite');
  assert.equal(classifyGeminiError({ status: 400, message: 'Invalid MIME' }).code, 'INVALID_REQUEST');
});

test('unsupported MIME or insufficient context never reaches generateContent', async () => {
  const resolver = createGeminiResolver({ request: async () => reply([lite]) });
  await assert.rejects(resolver.generate('key', { ...opts, responseMimeType: 'audio/wav' }, async () => assert.fail()), fails('INVALID_REQUEST'));
  await assert.rejects(resolver.generate('key', { ...opts, prompt: 'x'.repeat(100000) }, async () => assert.fail()), fails('MODEL_UNAVAILABLE'));
});
