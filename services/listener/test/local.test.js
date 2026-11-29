import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.JARVIS_ENCRYPTION_KEY = 'test-key-123';
process.env.DATABASE_URL = 'postgres://x:y@localhost:1/none';
const { config } = await import('../src/config.js');
const L = await import('../src/local.js');

const realFetch = globalThis.fetch;
let calls = [];
function fakeFetch(handler) {
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return handler(url, opts);
  };
}
const ok = (obj) => ({ ok: true, status: 200, json: async () => ({ content: JSON.stringify(obj), model: 'qwen3:14b', usage: { input_tokens: 10, output_tokens: 5 }, ms: 1 }) });
const status = (code, error) => ({ ok: false, status: code, json: async () => ({ error }) });

function setup(mode, dataDir) {
  L.resetLocalState();
  calls = [];
  Object.assign(config.localLlm, { url: 'https://gw.example', key: 'k', mode, timeoutMs: 1000, gateTimeoutMs: 1000 });
  if (dataDir) config.dataDir = dataDir;
}
test.afterEach(() => { globalThis.fetch = realFetch; });

const gateArgs = (claude) => ({ label: 'gate', system: 'sys', user: 'u', schema: {}, claude, validate: L.validateGate, summarize: L.summarizeGate });
const wait = async (cond) => { for (let i = 0; i < 100 && !cond(); i++) await new Promise((x) => setTimeout(x, 20)); };

test('off mode never calls local (also when url or key is missing)', async () => {
  setup('off');
  fakeFetch(() => { throw new Error('should not be called'); });
  const r = await L.routed(gateArgs(async () => ({ drop_ids: ['a'] })));
  assert.equal(r.path, 'claude');
  setup('on');
  config.localLlm.key = '';
  assert.equal(L.effectiveMode(), 'off');
  const r2 = await L.routed(gateArgs(async () => ({ drop_ids: [] })));
  assert.equal(r2.path, 'claude');
  assert.equal(calls.length, 0);
});

test('on mode uses the local result and sends the bearer key', async () => {
  setup('on');
  fakeFetch(() => ok({ drop_ids: ['x'] }));
  const r = await L.routed(gateArgs(async () => { throw new Error('claude should not run'); }));
  assert.deepEqual(r, { result: { drop_ids: ['x'] }, path: 'local' });
  assert.equal(calls[0].url, 'https://gw.example/v1/chat');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer k');
  assert.equal(L.localStats.gate.ok, 1);
  assert.equal(L.localStats.gate.inputTokens, 10);
});

test('on mode falls back to Claude on 503, timeout, bad JSON and invalid shape', async () => {
  setup('on');
  fakeFetch(() => status(503, 'busy'));
  let r = await L.routed(gateArgs(async () => ({ drop_ids: ['c'] })));
  assert.equal(r.path, 'claude-fallback');
  assert.deepEqual(r.result.drop_ids, ['c']);

  fakeFetch(() => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; });
  r = await L.routed(gateArgs(async () => ({ drop_ids: [] })));
  assert.equal(r.path, 'claude-fallback');
  assert.equal(L.localStats.gate.fallbacks.timeout, 1);

  fakeFetch(() => ({ ok: true, status: 200, json: async () => ({ content: 'not json {' }) }));
  r = await L.routed(gateArgs(async () => ({ drop_ids: [] })));
  assert.equal(r.path, 'claude-fallback');
  assert.equal(L.localStats.gate.fallbacks.bad_json, 1);

  setup('on');
  fakeFetch(() => ok({ nope: 1 }));
  r = await L.routed(gateArgs(async () => ({ drop_ids: [] })));
  assert.equal(r.path, 'claude-fallback');
});

test('triage fallback path is requested from Claude', async () => {
  setup('on');
  fakeFetch(() => status(401, 'bad key'));
  const seen = [];
  const r = await L.routed({
    label: 'triage', system: 's', user: 'u', schema: {},
    claude: async (which) => { seen.push(which); return { items: [], resolved: [] }; },
    validate: L.validateTriage, summarize: L.summarizeTriage,
  });
  assert.deepEqual(seen, ['fallback']);
  assert.equal(r.path, 'claude-fallback');
});

test('breaker opens after 3 failures and skips local for a while', async () => {
  setup('on');
  fakeFetch(() => status(500, 'boom'));
  for (let i = 0; i < 3; i++) await L.routed(gateArgs(async () => ({ drop_ids: [] })));
  assert.equal(calls.length, 3);
  await L.routed(gateArgs(async () => ({ drop_ids: [] })));
  assert.equal(calls.length, 3, 'fourth call must not reach the gateway');
  assert.equal(L.localStats.gate.fallbacks.breaker, 1);
  assert.equal(L.localHealth().breakerOpen, true);
});

test('system blocks are joined without separator and cache_control dropped', async () => {
  setup('on');
  fakeFetch(() => ok({ drop_ids: [] }));
  await L.localStructured({ system: [{ type: 'text', text: 'one\n\n', cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'two' }], user: 'u', schema: {}, label: 't' });
  assert.equal(calls[0].body.system, 'one\n\ntwo');
  assert.equal(L.systemText('plain'), 'plain');
});

test('shadow serves Claude, writes a jsonl line without message text, never throws', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-'));
  setup('shadow', dir);
  fakeFetch(() => ok({ items: [{ inbound_ids: ['m1'], kind: 'task', score: 60, title: 'T', project_id: '', due_at: '', reply: { text: 'SECRET REPLY' } }], resolved: [] }));
  const claudeOut = { items: [{ inbound_ids: ['m1'], kind: 'reply', score: 70, title: 'T', project_id: 'p', due_at: '', reply: { text: 'SECRET REPLY' } }], resolved: [{ id: 's1' }] };
  const r = await L.routed({
    label: 'triage', system: 's', user: 'BODY TEXT', schema: {}, claude: async () => claudeOut,
    validate: L.validateTriage, summarize: L.summarizeTriage,
  });
  assert.equal(r.result, claudeOut);
  assert.equal(r.path, 'claude');
  const file = path.join(dir, 'local-shadow.jsonl');
  await wait(() => fs.existsSync(file));
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes('SECRET REPLY') && !raw.includes('BODY TEXT'));
  const rec = JSON.parse(raw.trim());
  assert.equal(rec.localOk, true);
  assert.deepEqual(rec.claude.resolved, ['s1']);
  assert.equal(rec.local.items[0].kind, 'task');
  assert.equal(L.localHealth().shadow.triage.kindAgreement, 0);
  assert.equal(L.localHealth().shadow.triage.avgScoreDiff, 10);
});

test('shadow local failure is swallowed and recorded', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-'));
  setup('shadow', dir);
  fakeFetch(() => status(503, 'unavailable'));
  const r = await L.routed(gateArgs(async () => ({ drop_ids: ['b', 'a'] })));
  assert.equal(r.path, 'claude');
  const file = path.join(dir, 'local-shadow.jsonl');
  await wait(() => fs.existsSync(file));
  const rec = JSON.parse(fs.readFileSync(file, 'utf8').trim());
  assert.equal(rec.localOk, false);
  assert.deepEqual(rec.claude, ['a', 'b']);
});

test('gate comparison counters', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-'));
  setup('shadow', dir);
  fakeFetch(() => ok({ drop_ids: ['a', 'c'] }));
  await L.routed(gateArgs(async () => ({ drop_ids: ['a', 'b'] })));
  await wait(() => L.shadowCounters.gate);
  const h = L.localHealth().shadow.gate;
  assert.equal(h.exactAgreement, 0);
  assert.equal(h.avgJaccard, 0.333);
});
