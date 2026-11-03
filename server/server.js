// Minimal shared store for the hackathon demo: the AnjeonTok mobile app
// POSTs hazard reports here, and the management dashboard polls GET
// /reports to display them. In-memory only — restarting the process
// clears it, which is fine for a live demo.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Falls back to server/.env (one line: ANTHROPIC_API_KEY=sk-...) when the
// key isn't already in the environment. Every restart this session needed
// the key re-exported in the exact shell that ran `node server/server.js`
// -- easy to forget, and each miss silently breaks AI generation. A file
// on disk survives a restart in any shell. Never committed (see .gitignore).
if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const envContent = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const match = envContent.match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1].trim();
  } catch (e) { /* no server/.env file -- falls through to the warning below */ }
}

const PORT = process.env.PORT || 4001;

// Admin gate for mutating dashboard routes. Callers send the shared secret in
// the x-admin-secret header. With ADMIN_SECRET unset, admin routes are denied
// (default deny). DEMO_OPEN=1 is the explicit opt-out for a local demo.
const ADMIN_SECRET = process.env.ADMIN_SECRET || '';
const DEMO_OPEN = process.env.DEMO_OPEN === '1';

function hasAdminSecret(req) {
  const given = req.headers['x-admin-secret'];
  if (!ADMIN_SECRET || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(ADMIN_SECRET);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Sends the error and returns false when the request may not run an admin action.
function requireAdmin(req, res) {
  if (DEMO_OPEN) return true;
  if (!ADMIN_SECRET) { send(res, 403, { error: 'admin disabled: set ADMIN_SECRET' }); return false; }
  if (req.headers['x-admin-secret'] === undefined) { send(res, 401, { error: 'admin secret required' }); return false; }
  if (!hasAdminSecret(req)) { send(res, 403, { error: 'invalid admin secret' }); return false; }
  return true;
}

const reports = [];
const trainingMaterials = [];
// Idempotency-Key -> id of the report it created (cleared on dev reset).
const idempotencyIndex = new Map();

// Fallback duplicate guard for POSTs without an Idempotency-Key. Window is
// 10 s by default; REPORT_DEDUP_MS overrides it (the e2e test uses a short one).
const DEDUP_WINDOW_MS = Number(process.env.REPORT_DEDUP_MS) || 10 * 1000;
// "client|hash" -> { id, at } of the last report stored for that body.
const recentBodies = new Map();

// Behind the Cloudflare tunnel every request arrives from localhost, so prefer
// the address Cloudflare sets. Cloudflare replaces any client-sent copy.
function clientId(req) {
  return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown');
}

// Stable hash of the stored fields: keys sorted, strings trimmed.
function bodyHash(report) {
  const fields = Object.keys(report).sort().map((k) => [k, typeof report[k] === 'string' ? report[k].trim() : report[k]]);
  return crypto.createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

function rememberBody(fallbackKey, id) {
  const now = Date.now();
  for (const [k, v] of recentBodies) if (now - v.at >= DEDUP_WINDOW_MS) recentBodies.delete(k);
  recentBodies.set(fallbackKey, { id, at: now });
}

// Limits and allowed values for POST /reports. Unknown fields are dropped.
const MAX_REPORT_BYTES = 16 * 1024;
const CATEGORIES = ['falls', 'electrical', 'fire', 'heat', 'chemical', 'other'];
const SEVERITIES = ['low', 'medium', 'high'];
const OPTIONAL_REPORT_FIELDS = { categoryLabel: 60, severityLabel: 60, note: 2000, lang: 10, langLabel: 60, photoUri: 500 };

// Keeps only the known fields, with the expected types and lengths.
// Returns { report } on success or { error } with a message.
function validateReport(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'body must be a JSON object' };
  const category = typeof data.category === 'string' ? data.category.trim().toLowerCase() : '';
  if (!CATEGORIES.includes(category)) return { error: 'category must be one of: ' + CATEGORIES.join(', ') };
  const severity = typeof data.severity === 'string' ? data.severity.trim().toLowerCase() : '';
  if (!SEVERITIES.includes(severity)) return { error: 'severity must be one of: ' + SEVERITIES.join(', ') };
  const location = typeof data.location === 'string' ? data.location.trim() : '';
  if (!location || location.length > 100) return { error: 'location is required (max 100 characters)' };
  const report = { category, severity, location };
  for (const [field, max] of Object.entries(OPTIONAL_REPORT_FIELDS)) {
    if (data[field] === undefined || data[field] === null) continue;
    if (typeof data[field] !== 'string' || data[field].length > max) {
      return { error: field + ' must be a string (max ' + max + ' characters)' };
    }
    report[field] = data[field];
  }
  return { report };
}

// Collects the request body up to `limit` bytes, then calls onBody(text).
// Over the limit the body is drained and the caller gets 413.
function readBody(req, res, limit, onBody) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  req.on('data', (chunk) => {
    if (tooLarge) return;
    size += chunk.length;
    if (size > limit) { tooLarge = true; chunks.length = 0; return; }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (tooLarge) return send(res, 413, { error: 'payload too large (max ' + limit + ' bytes)' });
    onBody(Buffer.concat(chunks).toString('utf8'));
  });
}

// Last-generated AI report per dashboard (key: "site" or "gov"), so a
// reload shows the previous result immediately instead of an empty state.
const aiReportCache = {};
const AI_REPORT_KEYS = ['site', 'gov'];
const MAX_AI_REPORT_BYTES = 256 * 1024;

// The dashboards only need these tags, and none of them keep attributes.
const AI_REPORT_TAGS = ['h3', 'h4', 'p', 'ul', 'ol', 'li', 'b', 'strong', 'i', 'em', 'br', 'span', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td'];

// Removes script/style/iframe/object/embed blocks, keeps allow-listed tags
// without attributes, drops other tags, and escapes any remaining "<".
function sanitizeReportHtml(input) {
  return String(input)
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?[a-zA-Z][^>]*>|</g, (m) => {
      if (m === '<') return '&lt;';
      const tag = m.match(/^<\/?([a-zA-Z][a-zA-Z0-9]*)/)[1].toLowerCase();
      if (!AI_REPORT_TAGS.includes(tag)) return '';
      return m.charAt(1) === '/' ? '</' + tag + '>' : '<' + tag + '>';
    });
}

// Fields returned to unauthenticated callers. Worker language and the device
// photo path identify the worker, so they are left out of the public view.
const PUBLIC_REPORT_FIELDS = ['id', 'receivedAt', 'category', 'categoryLabel', 'severity', 'severityLabel', 'location', 'note'];

function publicReport(r) {
  const out = {};
  for (const k of PUBLIC_REPORT_FIELDS) if (k in r) out[k] = r[k];
  return out;
}

// Real LLM call when an API key is configured; otherwise (or on any
// failure/timeout) falls back to `fallback: true` with no feedback text,
// and the app shows its own localized "looks good" message. Never throws,
// never blocks — the worker-report flow must not stall on this.
const AI_TIMEOUT_MS = 4500;
// Vision calls (photo + prompt) genuinely take longer than a plain text
// call -- a short timeout here was making a slow-but-working call look
// identical to a broken one. Client-side timeout is 14s, so this must
// stay comfortably under that.
const AI_VISION_TIMEOUT_MS = 9000;

if (!process.env.ANTHROPIC_API_KEY) {
  console.warn('ANTHROPIC_API_KEY not set -- /ai-feedback and /ai-describe-photo will always fall back (no AI text/description). Export it before starting this server if you want real AI output in the demo.');
}

async function getAiFeedback({ note, category, severity, location, lang }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !note || !note.trim()) {
    return { ok: true, feedback: null, fallback: true };
  }

  const prompt = [
    'You are a construction-site safety assistant helping a worker improve a hazard report before it is sent to their safety manager.',
    `The worker's report: category=${category || 'unspecified'}, severity=${severity || 'unspecified'}, location=${location || 'unspecified'}.`,
    `Worker's own description: "${note}"`,
    `Reply in this language: ${lang || 'en'}.`,
    'If the description is missing an important detail (exact spot, what makes it dangerous, who is at risk), give ONE short, specific, actionable tip to improve it — under 20 words, plain language, no preamble.',
    'If the description is already clear and specific enough to act on, reply with a short encouraging confirmation instead (e.g. "Looks good — this is clear enough to send.").',
    'Reply with ONLY that one sentence. Do not repeat the input. Do not add a greeting or sign-off.',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 80,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: true, feedback: null, fallback: true };
    const data = await res.json();
    const text = data && data.content && data.content[0] && data.content[0].text;
    if (!text) return { ok: true, feedback: null, fallback: true };
    return { ok: true, feedback: text.trim(), fallback: false };
  } catch (e) {
    return { ok: true, feedback: null, fallback: true };
  } finally {
    clearTimeout(timer);
  }
}

// Vision call to draft a starting hazard description from a real photo, in
// the worker's own language -- or, when there's no real photo (a sample/demo
// photo has no bytes to send), a text-only call using just the known
// category. Same fail-proof contract as getAiFeedback: never throws, never
// blocks -- a missing key, error, or timeout just means the worker types
// their own description from a blank field.
async function getAiPhotoDescription({ imageBase64, mimeType, lang, category }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || (!imageBase64 && !category)) {
    return { ok: true, description: null, fallback: true };
  }

  const content = imageBase64
    ? [
        { type: 'image', source: { type: 'base64', media_type: mimeType || 'image/jpeg', data: imageBase64 } },
        { type: 'text', text: [
            'You are helping a construction-site worker file a hazard report.',
            'Look at the photo and write a short, factual, first-person draft description of the hazard shown (what it is, where it is, why it is dangerous).',
            `Write it in this language: ${lang || 'en'}.`,
            'Keep it under 30 words, plain language, no preamble, no markdown. If no clear hazard is visible, describe what is in the photo neutrally.',
            'Reply with ONLY the description text.',
          ].join('\n') },
      ]
    : [
        { type: 'text', text: [
            'You are helping a construction-site worker file a hazard report using a generic example photo for this hazard category (no real photo was taken).',
            `Hazard category: ${category}.`,
            `Write a short, plausible, first-person example description of this kind of hazard, in this language: ${lang || 'en'}.`,
            'Write it the way a busy worker would type it quickly on a phone -- short, direct, not grammatically polished. Not a formal report sentence.',
            'Keep it under 25 words, plain language, no preamble, no markdown.',
            'Reply with ONLY the description text.',
          ].join('\n') },
      ];

  const controller = new AbortController();
  // The text-only (sample-photo) path is much cheaper than a vision call --
  // give it its own shorter timeout so a dead key/network fails fast instead
  // of waiting out the vision budget for a call that never sends an image.
  const timer = setTimeout(() => controller.abort(), imageBase64 ? AI_VISION_TIMEOUT_MS : 5000);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 100,
        messages: [{ role: 'user', content: content }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn('ai-describe-photo: Anthropic API returned', res.status, await res.text().catch(() => ''));
      return { ok: true, description: null, fallback: true };
    }
    const data = await res.json();
    const text = data && data.content && data.content[0] && data.content[0].text;
    if (!text) return { ok: true, description: null, fallback: true };
    return { ok: true, description: text.trim(), fallback: false };
  } catch (e) {
    console.warn('ai-describe-photo: failed --', e.message);
    return { ok: true, description: null, fallback: true };
  } finally {
    clearTimeout(timer);
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, bypass-tunnel-reminder, x-admin-secret, Idempotency-Key',
  });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});

  if (req.url === '/reports' && req.method === 'GET') {
    // Worker language and photo path are returned only to admin callers.
    return send(res, 200, hasAdminSecret(req) ? reports : reports.map(publicReport));
  }

  // Aggregate count for the government page, so it never has to download
  // the full report list just to count it.
  if (req.url === '/reports/count' && req.method === 'GET') {
    return send(res, 200, { count: reports.length });
  }

  if (req.url === '/reports' && req.method === 'POST') {
    return readBody(req, res, MAX_REPORT_BYTES, (body) => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        return send(res, 400, { error: 'invalid json' });
      }
      const checked = validateReport(data);
      if (checked.error) return send(res, 400, { error: checked.error });

      // Double-submit guard: the app sends one Idempotency-Key per draft. A
      // repeat of a key already stored returns the original report (200), not a
      // second record.
      const key = req.headers['idempotency-key'];
      if (key !== undefined) {
        if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
          return send(res, 400, { error: 'Idempotency-Key must be 8-128 characters: letters, digits, . _ : -' });
        }
        const seenId = idempotencyIndex.get(key);
        const seen = seenId && reports.find((r) => r.id === seenId);
        if (seen) return send(res, 200, seen);
      }

      // Fallback for requests without an Idempotency-Key: the same normalised
      // body from the same client within DEDUP_WINDOW_MS returns the original.
      const fallbackKey = key === undefined ? clientId(req) + '|' + bodyHash(checked.report) : null;
      if (fallbackKey) {
        const recent = recentBodies.get(fallbackKey);
        const original = recent && reports.find((r) => r.id === recent.id);
        if (original && Date.now() - recent.at < DEDUP_WINDOW_MS) return send(res, 200, original);
      }

      const report = { ...checked.report, id: 'r' + crypto.randomBytes(6).toString('hex'), receivedAt: new Date().toISOString() };
      reports.unshift(report);
      if (key !== undefined) idempotencyIndex.set(key, report.id);
      if (fallbackKey) rememberBody(fallbackKey, report.id);
      console.log('New report:', report.categoryLabel || report.category, report.severityLabel || report.severity, '(' + (report.lang || '-') + ')');
      send(res, 201, report);
    });
  }

  if (req.url === '/ai-feedback' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', async () => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        return send(res, 400, { error: 'invalid json' });
      }
      const feedback = await getAiFeedback(data);
      send(res, 200, feedback);
    });
    return;
  }

  if (req.url === '/ai-describe-photo' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', async () => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        return send(res, 400, { error: 'invalid json' });
      }
      const described = await getAiPhotoDescription(data);
      send(res, 200, described);
    });
    return;
  }

  // Dev-only convenience: wipes mobile-submitted reports/materials so a
  // presenter can reset the demo data. Never surfaced in the app UI; only
  // the discrete dashboard control below calls this.
  if (req.url === '/reports' && req.method === 'DELETE') {
    if (!requireAdmin(req, res)) return;
    reports.length = 0;
    trainingMaterials.length = 0;
    idempotencyIndex.clear();
    recentBodies.clear();
    console.log('Reports and training materials cleared (dev reset).');
    return send(res, 200, { ok: true });
  }

  // Per-item delete for the dashboard's row-level delete button.
  if (req.url.indexOf('/reports/') === 0 && req.method === 'DELETE') {
    if (!requireAdmin(req, res)) return;
    const id = req.url.slice('/reports/'.length);
    const idx = reports.findIndex((r) => r.id === id);
    if (idx === -1) return send(res, 404, { error: 'not found' });
    reports.splice(idx, 1);
    for (let i = trainingMaterials.length - 1; i >= 0; i--) {
      if (trainingMaterials[i].reportId === id) trainingMaterials.splice(i, 1);
    }
    console.log('Report deleted:', id);
    return send(res, 200, { ok: true });
  }

  // Persists the last-generated AI report per dashboard (key "site" or
  // "gov") so a page reload shows it immediately, without needing to press
  // Generate again.
  if (req.url.indexOf('/ai-report/') === 0 && req.method === 'GET') {
    const key = req.url.slice('/ai-report/'.length);
    if (!AI_REPORT_KEYS.includes(key)) return send(res, 404, { error: 'not found' });
    return send(res, 200, { html: aiReportCache[key] || null });
  }

  if (req.url.indexOf('/ai-report/') === 0 && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const key = req.url.slice('/ai-report/'.length);
    if (!AI_REPORT_KEYS.includes(key)) return send(res, 404, { error: 'not found' });
    return readBody(req, res, MAX_AI_REPORT_BYTES, (body) => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        return send(res, 400, { error: 'invalid json' });
      }
      if (!data || typeof data.html !== 'string') return send(res, 400, { error: 'html must be a string' });
      aiReportCache[key] = sanitizeReportHtml(data.html);
      send(res, 200, { ok: true });
    });
  }

  if (req.url === '/training-materials' && req.method === 'GET') {
    return send(res, 200, trainingMaterials);
  }

  if (req.url === '/training-materials' && req.method === 'POST') {
    if (!requireAdmin(req, res)) return;
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      let data;
      try {
        data = JSON.parse(body);
      } catch (e) {
        return send(res, 400, { error: 'invalid json' });
      }
      // Upsert by reportId: the dashboard regenerates a card in place,
      // it doesn't create a new one each time.
      const idx = trainingMaterials.findIndex((m) => m.reportId === data.reportId);
      const material = { ...data, updatedAt: new Date().toISOString() };
      if (idx >= 0) trainingMaterials[idx] = material; else trainingMaterials.unshift(material);
      console.log('Training material synced:', material.reportId, material.titleEn);
      send(res, 201, material);
    });
    return;
  }

  send(res, 404, { error: 'not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AnjeonTok shared report store listening on :${PORT}`);
});
