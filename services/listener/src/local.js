// Local model first, Claude fallback. The local model is qwen3:14b on the owner's PC behind a
// keyed HTTPS gateway (POST {LOCAL_LLM_URL}/v1/chat). Three modes (LOCAL_LLM_MODE):
//   off     Claude only (today's behaviour).
//   on      try local first; on any fallback error call Claude.
//   shadow  Claude serves the call; local runs in the background and is compared in a jsonl file.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

export const localStats = {};
export const shadowCounters = {};
const breaker = { failures: 0, openUntil: 0 };
const BREAKER_FAILS = 3;
const BREAKER_MS = 5 * 60e3;
const MAX_FILE = 5 * 1024 * 1024;
const warned = new Set();
const inflight = new Set();

export function resetLocalState() {
  for (const k of Object.keys(localStats)) delete localStats[k];
  for (const k of Object.keys(shadowCounters)) delete shadowCounters[k];
  breaker.failures = 0;
  breaker.openUntil = 0;
  warned.clear();
  inflight.clear();
}

export function effectiveMode() {
  const l = config.localLlm;
  if (!l.url || !l.key) return 'off';
  return l.mode;
}

function statsFor(label) {
  return (localStats[label] ||= { calls: 0, ok: 0, fallbacks: {}, inputTokens: 0, outputTokens: 0, totalMs: 0, lastError: null });
}

function count(label, reason, message) {
  const s = statsFor(label);
  s.fallbacks[reason] = (s.fallbacks[reason] || 0) + 1;
  s.lastError = `${reason}: ${message}`.slice(0, 200);
}

function fallbackError(reason, message) {
  const e = new Error(`local model unavailable (${reason}): ${message}`);
  e.fallback = true;
  e.reason = reason;
  return e;
}

// A real failure (not a busy GPU) counts toward the circuit breaker.
function fail(label, reason, message) {
  count(label, reason, message);
  breaker.failures += 1;
  if (breaker.failures >= BREAKER_FAILS) breaker.openUntil = Date.now() + BREAKER_MS;
  return fallbackError(reason, message);
}

// system may be a string or an array of { type: 'text', text } blocks; blocks carry their own
// newlines, so they are joined with no separator and cache_control is dropped.
export function systemText(system) {
  if (Array.isArray(system)) return system.map((b) => (typeof b === 'string' ? b : b?.text || '')).join('');
  return String(system || '');
}

export async function localStructured({ system, user, schema, maxTokens = 4000, label = 'local', timeoutMs }) {
  const l = config.localLlm;
  const s = statsFor(label);
  s.calls += 1;
  if (Date.now() < breaker.openUntil) {
    count(label, 'breaker', 'circuit breaker open');
    throw fallbackError('breaker', 'circuit breaker open');
  }
  const started = Date.now();
  let res;
  try {
    res = await fetch(`${l.url}/v1/chat`, {
      method: 'POST',
      headers: { authorization: `Bearer ${l.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ system: systemText(system), user, schema, max_tokens: maxTokens, purpose: label }),
      signal: AbortSignal.timeout(timeoutMs || l.timeoutMs),
    });
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw fail(label, timedOut ? 'timeout' : 'network', e?.message || String(e));
  }
  if (!res.ok) {
    let err = '';
    try { err = (await res.json())?.error || ''; } catch { /* no body */ }
    if ([401, 400, 413].includes(res.status) && !warned.has(res.status)) {
      warned.add(res.status);
      console.error(`[local] gateway answered ${res.status} (${err || 'no detail'}); falling back to Claude`);
    }
    if (res.status === 503) {
      // Busy or down is expected from time to time: fall back, but it is not a breaker strike
      // unless Ollama is actually unavailable.
      const reason = String(err || 'unavailable');
      if (reason === 'busy' || reason === 'queue_full') {
        count(label, reason, 'gateway busy');
        throw fallbackError(reason, 'gateway busy');
      }
      throw fail(label, reason, 'status 503');
    }
    throw fail(label, `http_${res.status}`, `status ${res.status}`);
  }
  let body;
  let parsed;
  try {
    body = await res.json();
    parsed = JSON.parse(body.content);
  } catch (e) {
    throw fail(label, 'bad_json', e?.message || 'unparseable');
  }
  if (parsed === null || typeof parsed !== 'object') throw fail(label, 'bad_json', 'not an object');
  breaker.failures = 0;
  s.ok += 1;
  s.inputTokens += body.usage?.input_tokens || 0;
  s.outputTokens += body.usage?.output_tokens || 0;
  s.totalMs += Date.now() - started;
  console.log(`[local] ${label} ok in=${body.usage?.input_tokens || 0} out=${body.usage?.output_tokens || 0} ${Date.now() - started}ms`);
  return parsed;
}

// ---- Shadow comparison ----------------------------------------------------------------------
function appendShadow(record) {
  try {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const file = path.join(config.dataDir, 'local-shadow.jsonl');
    try {
      if (fs.statSync(file).size > MAX_FILE) fs.renameSync(file, `${file}.1`);
    } catch { /* no file yet */ }
    fs.appendFileSync(file, `${JSON.stringify(record)}\n`);
  } catch (e) {
    console.error('[local] could not write shadow record:', e.message);
  }
}

function compare(label, claude, local) {
  const c = (shadowCounters[label] ||= { n: 0 });
  c.n += 1;
  if (label === 'gate') {
    const a = new Set(claude);
    const b = new Set(local);
    const inter = [...a].filter((x) => b.has(x)).length;
    const union = new Set([...a, ...b]).size;
    c.exact = (c.exact || 0) + (a.size === b.size && inter === a.size ? 1 : 0);
    c.jaccardSum = (c.jaccardSum || 0) + (union ? inter / union : 1);
    return;
  }
  c.itemCountDiffSum = (c.itemCountDiffSum || 0) + Math.abs(claude.items.length - local.items.length);
  const byId = new Map();
  for (const it of local.items) for (const id of it.ids) if (!byId.has(id)) byId.set(id, it);
  for (const it of claude.items) {
    const o = it.ids[0] && byId.get(it.ids[0]);
    if (!o) continue;
    c.kindTotal = (c.kindTotal || 0) + 1;
    if (o.kind === it.kind) c.kindMatch = (c.kindMatch || 0) + 1;
    c.scoreN = (c.scoreN || 0) + 1;
    c.scoreDiffSum = (c.scoreDiffSum || 0) + Math.abs((Number(o.score) || 0) - (Number(it.score) || 0));
  }
}

export function shadowHealth() {
  const out = {};
  const g = shadowCounters.gate;
  if (g) out.gate = { n: g.n, exactAgreement: Number(((g.exact || 0) / g.n).toFixed(3)), avgJaccard: Number((g.jaccardSum / g.n).toFixed(3)) };
  const t = shadowCounters.triage;
  if (t) {
    out.triage = {
      n: t.n,
      avgItemCountDiff: Number((t.itemCountDiffSum / t.n).toFixed(2)),
      kindAgreement: t.kindTotal ? Number(((t.kindMatch || 0) / t.kindTotal).toFixed(3)) : null,
      avgScoreDiff: t.scoreN ? Number((t.scoreDiffSum / t.scoreN).toFixed(1)) : null,
    };
  }
  return out;
}

// For /health: no urls, no keys.
export function localHealth() {
  return { mode: effectiveMode(), breakerOpen: Date.now() < breaker.openUntil, stats: localStats, shadow: shadowHealth() };
}

// ---- Routing --------------------------------------------------------------------------------
// claude(which): which is 'primary' (today's call) or 'fallback' (after local failed).
// validate(result): throws if the local answer is unusable (then Claude serves the call).
// summarize(result): privacy-safe summary for the shadow file (never message text).
// Returns { result, path } with path 'claude' | 'local' | 'claude-fallback'.
export async function routed({ label, system, user, schema, maxTokens, timeoutMs, claude, validate, summarize }) {
  const mode = effectiveMode();
  if (mode === 'off') return { result: await claude('primary'), path: 'claude' };

  if (mode === 'on') {
    try {
      const result = await localStructured({ system, user, schema, maxTokens, label, timeoutMs });
      validate?.(result);
      console.log(`[local] ${label} served by local`);
      return { result, path: 'local' };
    } catch (e) {
      if (!e.fallback) count(label, 'invalid', e.message);
      console.log(`[local] ${label} falling back to Claude: ${e.message}`);
      return { result: await claude('fallback'), path: 'claude-fallback' };
    }
  }

  // shadow: Claude serves; local is compared in the background, never awaited.
  const t0 = Date.now();
  const result = await claude('primary');
  const claudeMs = Date.now() - t0;
  if (!inflight.has(label)) {
    inflight.add(label);
    (async () => {
      const t1 = Date.now();
      const rec = { at: new Date().toISOString(), label, claudeMs };
      try {
        rec.claude = summarize(result);
        const local = await localStructured({ system, user, schema, maxTokens, label: `shadow-${label}`, timeoutMs });
        validate?.(local);
        rec.local = summarize(local);
        rec.localMs = Date.now() - t1;
        rec.localOk = true;
        compare(label, rec.claude, rec.local);
      } catch (e) {
        rec.localMs = Date.now() - t1;
        rec.localOk = false;
        rec.error = String(e?.message || e).slice(0, 200);
      }
      appendShadow(rec);
    })().catch(() => {}).finally(() => inflight.delete(label));
  }
  return { result, path: 'claude' };
}

export function summarizeGate(r) {
  return [...(r?.drop_ids || [])].map(String).sort();
}

export function summarizeTriage(r) {
  return {
    items: (r?.items || []).map((i) => ({ ids: i.inbound_ids || [], kind: i.kind, score: i.score, title: i.title, project_id: i.project_id || '', due_at: i.due_at || '' })),
    resolved: (r?.resolved || []).map((x) => x.id),
  };
}

export function validateGate(r) {
  if (!Array.isArray(r?.drop_ids)) throw new Error('gate answer has no drop_ids');
}

export function validateTriage(r) {
  if (!Array.isArray(r?.items)) throw new Error('triage answer has no items');
  if (r.resolved !== undefined && !Array.isArray(r.resolved)) throw new Error('triage resolved is not a list');
}
