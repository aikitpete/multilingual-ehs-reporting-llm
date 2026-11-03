# AnjeonTok (안전톡): product specification, as built at commit 845ea54

Date of review: 2026-11-03. Source: `aikitpete/multilingual-ehs-reporting-llm`, master at 845ea54. The repo is private. This spec describes what the code and documents say. It is not a product guarantee.

## 0. Status labels

| Label | Meaning |
|---|---|
| **RUNS** | Code exists and was exercised in this review. Evidence: `knowledge/probe_log_2026-11-03.md`. |
| **RUNS, NEEDS CONFIG** | Code exists but needs a key or URL to do its real job. The no-key path was exercised. |
| **STATIC** | Shipped as a UI or static page. It works visually. It is not data-driven and was not tested. |
| **DESIGN** | Documented in the repo, no code. |
| **CONFLICT** | Two repo documents, or a document and the code, disagree. |

## 1. What the system is meant to do

A construction worker who reads little or no Korean reports a hazard in their own language (ko, vi, uz, zh, en). The system turns that report into one structured record and sends it to four audiences:

1. **Site report** for the supervisor / safety manager (review, owner, corrective action).
2. **Warning sign** for the site, Korean plus the worker's language, with the signal word and hazard name from a fixed table.
3. **Training card** for the crew (photo, caption, short quiz).
4. **Compliance aggregate** for government: counts and trends only.

The design rules (README, GOVERNANCE.md) are: language and worker identity are hidden from supervisor and government views; the model does not write signal words; output is structured JSON with a `needs_review` flag; the worker's original text is kept unedited; severity is never changed by the model.

## 2. Actors (from docs/GOVERNANCE.md)

Worker, Site Supervisor, Safety & Health Manager, Business Owner, Government (MOEL/KOSHA), and the system itself. Each has MUST / SHOULD / CAN obligations mapped to seven system capabilities (report intake, triage, label generation, training, compliance dashboard, access control, audit trail). The governance document is written as requirements. Most of its requirements are DESIGN, not RUNS (see §5).

## 3. Components

| Component | Path | Status | What it actually does |
|---|---|---|---|
| Mobile app (Expo / React Native) | `mobile-app/App.js` | **RUNS** (not built or run in this review) | Welcome and language choice (once), report form (photo, pin, category, severity, location, note), training list with quiz. Posts reports to `SERVER_URL`. `DEMO_MODE = true` shows a presenter-only pre-fill sheet. |
| Demo server | `server/server.js` | **RUNS, NEEDS CONFIG** | Node HTTP, in-memory store, no auth, no persistence, no validation (see §4). Two endpoints call the Anthropic API when `ANTHROPIC_API_KEY` is set. |
| Server test | `server/e2e-test.js` | **RUNS** | 27 checks pass on 845ea54. It does not check identity fields and does not render any UI. |
| Management dashboard | `site/manager.html` | **RUNS against server**, plus STATIC parts | Polls `GET /reports` every 3 s. Signage table is client-side. "Generate management report" builds HTML from table rows in the browser (`buildSiteReportHtml`, L1156). No model call. "Save & mark investigated" changes the DOM only. Nothing is persisted. Modal reveals worker language on click. |
| Government dashboard | `site/government.html` | **RUNS against server** (count only), plus STATIC parts | Polls `GET /reports` every 4 s and shows `list.length`. Default count `1,204` is in the HTML until the first poll succeeds. Training-by-language bars are hardcoded. |
| Supervisor and worker mockup | `site/supervisor.html` | **STATIC** | Click-through mockup with its own 5-language i18n. Not connected to the server. |
| Deck and knowledge pages | `site/index.html`, `knowledge.html`, `governance.html`, `backend.html`, `pitch-prep.html` | **STATIC** | Presentation material. `backend.html` labels which steps are running and which are design. |
| Sample PDFs | `reports/*.pdf`, `site/reports/*.pdf` | **STATIC** | Hand-built HTML rendered to PDF. Contents are sample text, not generated from data. The worker-report section is labelled "auto-translated" but no translation runs. |
| Access gate | `netlify/edge-functions/auth.ts` | **RUNS** (Netlify) | Page-level login for the static site: public deck, team pages, admin pages. It does not protect `server/server.js`. |

## 4. Endpoints (server/server.js), as built

| Method and path | Auth | Validation | Stores | Notes |
|---|---|---|---|---|
| `POST /reports` | none | none (any JSON object, any size) | the full body, plus `id` and `receivedAt` | Invalid JSON returns 400. `lang` and `langLabel` are stored. |
| `GET /reports` | none | n/a | returns the whole list | `Access-Control-Allow-Origin: *`. Includes `lang` and `note`. |
| `DELETE /reports` | none | n/a | clears reports and training materials | Used by the manager's dev reset. |
| `DELETE /reports/{id}` | none | n/a | removes one report and its materials | Used by the manager's row delete. |
| `POST /ai-feedback` | none | none | nothing | **Real model call** (claude-haiku-4-5, max 80 tokens) when a key is set. Falls back otherwise. Note is interpolated into the prompt unescaped. |
| `POST /ai-describe-photo` | none | none | nothing | **Also a real model call** (same model, photo or category-only text) when a key is set. The repo docs do not mention this. |
| `GET /ai-report/{key}`, `POST /ai-report/{key}` | none | none (any key, any HTML) | last HTML per key | The manager renders `site` HTML with `innerHTML`. |
| `GET /training-materials`, `POST /training-materials` | none | none | upsert by `reportId` | Materials are generated in the browser and synced. |

Timeouts: `/ai-feedback` 4.5 s; `/ai-describe-photo` 9 s (vision) or 5 s (text). The app's own client timeout for photo description is 14 s. Fallback responses are HTTP 200 with `fallback: true`.

## 5. Flow, step by step, with status

| # | Step | Status | Evidence / gap |
|---|---|---|---|
| 1 | Worker picks a language once | RUNS (app) | Stored in React state only; the app does not persist it. |
| 2 | Photo, pin, category, severity, location, note | RUNS (app) | Photo travels as a local `file://` URI. No EXIF stripping. |
| 3 | Description assist (`/ai-describe-photo`) | RUNS, NEEDS CONFIG | No-key fallback verified (EV2-08). Live path not run. |
| 4 | Submit to server | RUNS | No validation, no idempotency (EV2-05, EV2-16). |
| 5 | Model translates and structures to JSON with `needs_review` | **DESIGN** | Example only, in `backend.html`. No code, no schema file, no test. |
| 6 | Original text kept unedited | **DESIGN** | The server keeps the note it received, which is the worker's text. No separate original-text field and no translation step exists, so this is not yet a tested property. |
| 7 | Signal word and hazard name from fixed table | **STATIC** | Table in `manager.html` L597–612, rendered in the browser for the Warning Labels tab. Not used by the server. Not used by any test. |
| 8 | Supervisor site report | STATIC template + RUNS list | Table rows come from the server, the report text is a browser template. |
| 9 | Warning sign printed | STATIC | Browser preview; no print pipeline in repo. |
| 10 | Training card + quiz | RUNS (quiz) / DESIGN (card generation) | Quiz content comes from i18n. vi, uz and zh have no quiz keys, so they fall back to English (EV2-12). |
| 11 | Government aggregate | RUNS as count only, **DESIGN** as aggregate | Government page counts the full list in the browser. No aggregate endpoint. |
| 12 | Identity and language stripping for supervisor and government | **CONFLICT** | Repo says "restricted by the API, not by hiding a column". The API returns `lang` to anyone (EV2-02). The UI hides it in the default table (`data-lang` attributes remain, EV2-32). |
| 13 | Corrective action recorded | **STATIC** | Field and button exist; nothing is saved. |
| 14 | Audit trail, retention, deletion policy | **DESIGN** | GOVERNANCE.md lists retention as undecided. No audit log. DELETE endpoints need no auth. |

## 6. Known conflicts between repo documents and code

1. **Number of real model calls.** `README.md` and `backend.html` say one (`/ai-feedback`). `server/server.js` makes two (`/ai-describe-photo` too). This pack treats both as live-model paths.
2. **Signal words from the model.** `backend.html` shows the model's example output including `signal_word` and `hazard_name`. `README.md` says the model must not write them. This pack follows the README (EV2-30).
3. **"Restricted by the API".** `README.md` and `backend.html` say government and supervisor views are restricted by the API. The server has no per-role access at all.
4. **"Original is kept".** True for the server's copy of the note. No translation pipeline exists, so there is nothing to compare it against yet.
5. **Stub numbers on the government dashboard.** `1,204` and the training-completion bars are hardcoded placeholders.
6. **Language lists.** `government.html` shows Khmer training completion. The app has no Khmer.
7. **Backend URL.** `docs/STATUS.md` says the trycloudflare URL in `App.js` and both dashboards is expired. The docs say the dashboards fall back to demo data.

## 7. Configuration you need to know about

- `ANTHROPIC_API_KEY`: env var, or `server/.env` (gitignored). Without it, both AI endpoints return fallback.
- `SERVER_URL` in `mobile-app/App.js`, `MOBILE_SERVER_URL` in `site/manager.html`, `GOV_SERVER_URL` in `site/government.html`: hardcoded hosts. Change all three together.
- `DEMO_MODE` in `mobile-app/App.js`: must be `false` before any non-presenter use.
- Port: `PORT` env var, default 4001.

## 8. What the repo says it is not

`NOTICE`: "This is a concept prototype. It is not suitable for use in a real safety-critical setting." `docs/HANDOFF.md`: "this is still a pitch/demo, not a build." This spec respects both statements.
