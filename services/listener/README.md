# Jarvis listener

The always-on half of Jarvis, deployed to Railway (root directory `services/listener`, volume at `/data`). The site at abiolaonikoyi.com/jarvis is the face; this service is the ears and hands.

- `whatsapp.js`: the owner's number as a linked device (Baileys). Quiet by design: never online, no read receipts, no history sync, slow cached group lookups, approved sends only with a typing pause and a daily cap. Voice notes go to the voice service (Whisper).
- `gmail.js`, `outlook.js`: History API / Graph delta polling with jitter, all connected accounts in turn, inbox and sent. Promotions, social and Focused "Other" mail are skipped.
- `brain.js`: triage into `JarvisSignal` rows in three cost-ordered steps: a free code prefilter (`gate.js`: acknowledgements, OTPs, media without caption, automated senders), a `claude-haiku-5-5` gate that drops what clearly needs nothing (unsure means keep; `TRIAGE_GATE=off` disables it), then `claude-sonnet-5-5` structured output on batches held up to `TRIAGE_MAX_WAIT_MIN` (15) minutes or `TRIAGE_MIN_BATCH` (10) messages, important people skip the wait. The instructions and the owner context are cached system blocks (1 hour TTL, snapshot rebuilt hourly, sorted by stable keys); `TRIAGE_MAX_CALLS_PER_HOUR` (30) caps runaway loops. `GET /health` shows per-step token use, cache reads and an estimated cost. Code decides autonomy: calendar holds for agreed meetings and private tasks run automatically; anything that sends a message waits for approval.
- `executor.js` + `jobs.js`: the `JarvisJob` queue shared with the site (push buttons, signal cards, chat tools insert jobs).
- `calendar.js`: Outlook for work, Google for personal (`calendar_routing` setting overrides).
- `push.js`: Web Push with quiet hours, family time, hourly and daily caps; held items retry later.
- `planner.js`: morning plan (`claude-sonnet-5-5`), stop-work push, nightly rhythm learning, housekeeping (inbound kept 120 days).

Tables are the site's Prisma models (`JarvisConnection`, `JarvisInbound`, `JarvisSignal`, `JarvisJob`, `JarvisPerson`, ...); `src/ddl.sql` creates them if missing. Inserts always set `updatedAt` explicitly so a later `prisma db push` (which drops the DB default) cannot break them.

Env vars: see `docs/JARVIS-V2-SETUP.md`. Health: `GET /health`. Admin page with the WhatsApp QR: `GET /admin?key=LISTENER_ADMIN_KEY` (the site's Connect page shows the same QR).

Tests: `npm test` (unit). Integration against a throwaway Postgres (never production):
`DATABASE_URL=postgres://... DB_POOL_MAX=1 node test/integration.mjs`.

## Local model first, Claude fallback

The gate and triage steps can run on a local model: `qwen3:14b` (Ollama) on the owner's PC, reached over HTTPS through a gateway that needs a key (`POST {LOCAL_LLM_URL}/v1/chat`, `Authorization: Bearer {LOCAL_LLM_KEY}`). `src/local.js` holds the client, the routing and the shadow comparison. Everything after the model call (prefilter, mustKeep, important senders, id validation, code-decided autonomy, the hourly limiter) is unchanged and runs on whichever answer arrives.

Env vars (Railway):

- `LOCAL_LLM_URL`, `LOCAL_LLM_KEY`: gateway address and key. Missing either one means mode `off`.
- `LOCAL_LLM_MODE`: `off` (default), `shadow` or `on`.
- `LOCAL_LLM_TIMEOUT_MS` (default 150000, triage) and `LOCAL_LLM_GATE_TIMEOUT_MS` (default 90000, gate). The first call after idle can take about 75 s while the model loads.
- `TRIAGE_FALLBACK_MODEL` (default `claude-haiku-5-5`): the model that serves a triage batch when the local model cannot. The gate falls back to `GATE_MODEL`.

Modes:

- `off`: Claude only, exactly as before.
- `on`: local first. A 503 (busy, queue_full, unavailable), 401, 400, 413, network error, timeout or unusable answer falls back to Claude for that call. After 3 consecutive real failures local is skipped for 5 minutes (a busy GPU does not count as a failure).
- `shadow`: Claude serves the call as before; the same input also goes to the local model in the background (never awaited, errors swallowed, one in flight per step) and one comparison line is appended to `DATA_DIR/local-shadow.jsonl` (`{at, label, claudeMs, localMs, localOk, error?, claude, local}`). Only ids, kinds, scores, titles, project ids and due times are stored, never message bodies or reply texts. The file rotates to `.1` above about 5 MB.

`GET /health` has `local: { mode, breakerOpen, stats, shadow }`: per-step call counts, fallbacks by reason, tokens and time, plus shadow agreement (gate exact match and average Jaccard; triage item count difference, kind agreement and average score difference). No url or key is shown.

Suggested rollout: run `shadow` for a few days, read `/health` and the jsonl, then switch to `on`.
