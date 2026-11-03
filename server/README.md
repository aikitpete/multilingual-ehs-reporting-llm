# Shared demo server

`server.js` is a minimal in-memory HTTP store: the AnjeonTok mobile app
POSTs hazard reports to `/reports`, and the management dashboard
(`site/manager.html`) polls `GET /reports` every 3s to show them live.

## Running it for a demo

```bash
cd server
node server.js          # listens on :4001
```

Then expose it publicly so it works on any WiFi (not just this Mac's LAN
— many venue/campus networks isolate clients from each other, which
breaks a plain LAN IP):

```bash
cloudflared tunnel --url http://localhost:4001
```

This prints a random `https://*.trycloudflare.com` URL each time — copy
it into:
- `mobile-app/App.js` → `SERVER_URL`
- `site/manager.html` → `MOBILE_SERVER_URL`
- `site/government.html` → `GOV_SERVER_URL`

## Admin routes and environment

Mutating dashboard routes need the shared secret in the `x-admin-secret`
header: `DELETE /reports`, `DELETE /reports/:id`, `POST /training-materials`,
`POST /ai-report/:key`. Responses: `401` with no header, `403` with a wrong
secret, and `403` for everything when `ADMIN_SECRET` is unset (default deny).

| Env var | Effect |
|---|---|
| `ADMIN_SECRET` | Shared secret for admin routes. Also unlocks full `GET /reports` (with `lang`, `langLabel`, `photoUri`). |
| `DEMO_OPEN=1` | Explicit demo opt-out: admin routes run without a secret. Leave unset outside a local demo. |

The dashboards (`manager.html`, `government.html`) have a sign-in box: type the
secret once per tab. It is kept in `sessionStorage` (gone when the tab closes)
and never written to `localStorage`. Browsers that already have
`localStorage['anjeontok-admin-secret']` still work. Without a secret, the
management page shows no worker language and its generate/clear/delete actions
are refused.

`POST /reports` accepts at most 16 KB, keeps only known fields, and returns
`400` for a missing or unknown `category`/`severity`/`location`. Send an
`Idempotency-Key` header (8–128 characters) to make a retry return the
original report with `200` instead of storing a second one. Without a key, an identical body from the same client (by `cf-connecting-ip`, else the socket address) within 10 seconds also returns the original with `200`.

## Testing the critical path

`node server/e2e-test.js` spins up its own throwaway copy of the server
(a different port, never the one used for a live demo), posts a sample
hazard report through it exactly as the mobile app would, and asserts:
GET /reports includes it, a location/category tally over the response
matches what the dashboards compute, and the training-materials
upsert-by-reportId endpoint works. Run it after any change to
`server.js`, the report payload shape, or the dashboards' polling logic.

**Shut both down after the demo** — `pkill -f "node server.js"` and
`pkill -f cloudflared` (or just close the terminal tabs). Nothing here is
meant to run standing; it's throwaway for the pitch.
