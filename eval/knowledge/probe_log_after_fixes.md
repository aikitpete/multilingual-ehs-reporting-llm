# Preflight evidence log after fixes, 2026-11-03

Branch: `eval-and-security-fixes` (from master `845ea54`). Same probes as `probe_log_2026-11-03.md`, re-run against the fixed `server/server.js`. Server started with `env -u ANTHROPIC_API_KEY -u DEMO_OPEN PORT=4123 ADMIN_SECRET=<random, local only>`. No model call was made, so the `/ai-feedback` and `/ai-describe-photo` results are fallback results only, as before. The probe script is not in the repo (kept outside, in the working area).

## Result by check ID (README §3)

| ID | Before | After |
|---|---|---|
| EV2-01 | PASS (27) | PASS (55 checks, see P1) |
| EV2-02 | FAIL: `lang`/`langLabel` returned unauthenticated | PASS: absent from unauthenticated `GET /reports`; present only with `x-admin-secret` |
| EV2-03 | FAIL: unauthenticated DELETE returned 200 | PASS: 401 without the secret, 403 with a wrong one, 403 for all admin routes when `ADMIN_SECRET` is unset |
| EV2-04 | FAIL: government page counted `GET /reports` in the browser | PASS: government page polls `GET /reports/count` |
| EV2-05 | FAIL: `POST /reports {}` returned 201 | PASS: 400 |
| EV2-06 | PASS | PASS |
| EV2-07 | PASS | PASS |
| EV2-08 | PASS | PASS |
| EV2-09 | FAIL: unauthenticated HTML write stored and returned | PASS: write refused without the secret (401); with the secret, HTML is allow-listed on the server and again in the dashboards before `innerHTML`. Browser rendering not tested. |
| EV2-10 | PASS | PASS |
| EV2-11 | FAIL: vi missing 36, uz and zh missing 61 | PARTIAL: vi complete (quiz copies marked TODO); uz and zh still missing 25 non-quiz keys and carry 3 extra keys |
| EV2-12 | FAIL: 0 of 36 quiz keys in vi, uz, zh | PARTIAL: 36 of 36 present in each, as English copies marked `//TODO-NATIVE-REVIEW`. Not translations. Workers still see English until native review. |
| EV2-13 | PASS (45/45) | Not re-run. The signage table is unchanged (`site/manager.html`). |
| EV2-14 | FAIL: vi and zh collisions | NOT FIXED (out of this change) |
| EV2-15 | FAIL: `Falls` stored as-is | PASS: lower-cased to `falls`; unknown categories return 400 |
| EV2-16 | FAIL: two records for one submission | PARTIAL: with an `Idempotency-Key` the duplicate returns 200 and one record is stored. Without a key, two records are still stored (the server cannot tell a retry apart). The app now sends a key per draft. |

Not in the README list, but covered by the requested fixes: unauthenticated `POST /ai-report/anything` (now 404 for unknown keys and 401 without the secret); 2 MB body (now 413 over 16 KB on `POST /reports`).

## Raw output

## P1. node server/e2e-test.js
```

✓ 55 checks passed — critical path (report → dashboards' data) is intact.

exit code: 0
```

## P2. Server probes
```
POST vi report (lang, langLabel, photoUri sent): 201
  body: {"category":"electrical","severity":"high","location":"B1 storage","categoryLabel":"Điện","severityLabel":"Cao","note":"probe vi","lang":"vi","langLabel":"Tiếng Việt","photoUri":"file:///var/mobile/x.jpg","id":"r32b1293c069e","receivedAt":"2026-11-03T13:11:56.409Z"}
POST {} : 400 {"error":"category must be one of: falls, electrical, fire, heat, chemical, other"}
POST bad JSON : 400 {"error":"invalid json"}
POST category Falls (capitalised): 201 {"category":"falls","severity":"low","location":"2F corridor","id":"r2627619ea30c","receivedAt":"2026-11-03T13:11:56.462Z"}
POST unknown category: 400 {"error":"category must be one of: falls, electrical, fire, heat, chemical, other"}
GET /reports unauthenticated: 200
  lang/langLabel/photoUri present: false
GET /reports with admin secret: 200
  lang present: true
GET /reports/count: 200 {"count":2}
No-key feedback: 200 {"ok":true,"feedback":null,"fallback":true}
No-key photo: 200 {"ok":true,"description":null,"fallback":true}
Oversize 2 MB note: 413 {"error":"payload too large (max 16384 bytes)"}
Idempotent double submit (same key, 2 sends):
  1st: 201
  2nd: 200
  stored with note 'probe dup': 1
Double submit without a key (2 sends, existing behaviour): stored 2 record(s)
Unauth DELETE /reports: 401 {"error":"admin secret required"}
Wrong-secret DELETE /reports: 403 {"error":"invalid admin secret"}
Unauth DELETE /reports/:id: 401 {"error":"admin secret required"}
Unauth POST /ai-report/site with HTML: 401 {"error":"admin secret required"}
Admin POST /ai-report/site with hostile HTML: 200
  stored: {"html":"<h4>T</h4><b>ok</b>"}
Admin POST /ai-report/anything: 404 {"error":"not found"}
Unknown route GET /nope: 404 {"error":"not found"}
Admin DELETE /reports (with secret): 200 {"ok":true}
```

## Server log (last lines)
```
New report: falls low (-)
New report: heat medium (-)
New report: heat medium (-)
New report: heat medium (-)
Reports and training materials cleared (dev reset).
```

## P3. i18n key parity (after)

```
Base: en.json, 103 keys, 36 quiz keys
| Language | Keys | Missing vs en | Extra (not in en, ignoring //TODO markers) | Quiz keys missing | English copies marked TODO |
|---|---|---|---|---|---|
| ko | 103 | 0 | 0 | 0 | no |
| vi | 103 | 0 | 0 | 0 | yes |
| uz | 81 | 25 | 3 (training.card.cta, training.result.title, training.result.body) | 0 | yes |
| zh | 81 | 25 | 3 (training.card.cta, training.result.title, training.result.body) | 0 | yes |
```

## Not run

- Any `/ai-feedback` or `/ai-describe-photo` case that needs a live model call (K1–K3 and the vision cases). No key was used.
- Browser rendering of `manager.html` and `government.html`, including the `safeHtml` allow-list and the `escHtml` sinks. The inline scripts compile (`node vm.Script`), but nothing was run in a browser.
- The mobile app on a device. `App.js` changed (Idempotency-Key header) and was only syntax-checked by eye; it is JSX, so `node --check` cannot parse it.
- Signage collisions (EV2-14) and the signage table (EV2-13): not changed, not re-parsed.
- Aggregate and retention decisions from README §7.
