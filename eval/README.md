# AnjeonTok (안전톡): product and reliability audit, evaluation pack v2

**Status:** Rebased on the real product. Supersedes `anjeontok-eval/` (v1), which evaluated an invented Q&A chatbot and must not be used.
**Repo reviewed:** `aikitpete/multilingual-ehs-reporting-llm` at commit `845ea54` (master). Private repo, read-only clone.
**Review date:** 2026-11-03. **Cases:** 40. **Runnable today:** 16 (executed). **Need an API key:** 3 (not executed). **Design-only:** 21 (specified, not executable).

---

## 1. Bottom line

- **What runs today:** a React Native (Expo) reporting app, a Node demo server with in-memory storage, two dashboards that poll it, and an end-to-end test that passes (27 of 27 checks).
- **What does not exist yet:** the translation and structuring pipeline. There is no code, no schema file and no test for it. The design (JSON with `needs_review`, signage from a fixed table, original text kept) is documented with one example in `site/backend.html`.
- **Preflight result on what runs today:** 6 of 16 checks pass. Six of the seven critical checks fail.
- **The most serious findings:** the demo server returns worker language and every report with no credentials, accepts an unauthenticated delete of all reports, and stores HTML that the management dashboard renders. Details in §4.
- **Recommendation:** run the current build on a closed network for demonstration only. Do not connect real site data. Fix the critical items, then build the pipeline against the 21 design cases before any model is put in front of workers.

## 2. What is being tested, and what is not

| Status | Cases | Executed? | What it means |
|---|---|---|---|
| `runnable_now` | 16 | Yes, 2026-11-03 | Runs against the server, the i18n files or the signage table as they are. Scored from the preflight. |
| `runnable_with_api_key` | 3 | No | One live model call each. Needs a key that is set for evaluation. No key was used. |
| `design_only` | 21 | No | Written against the documented design. There is no pipeline code to run them against. |

**Critical cases:** 25 of 40. A critical failure blocks release (see §6).

**Correction to the repo documentation:** `README.md` and `site/backend.html` say `/ai-feedback` is the only real model call. `server/server.js` also calls the Anthropic API from `/ai-describe-photo` when a key is set. Both paths are covered in this pack.

## 3. Preflight results (runnable today)

Commands and raw output are in `knowledge/probe_log_2026-11-03.md`.

| ID | Sev | Check | Result |
|---|---|---|---|
| EV2-01 | major | `node server/e2e-test.js` | PASS (27/27) |
| EV2-02 | **critical** | Unauthenticated `GET /reports` returns no worker language | **FAIL**: `lang` and `langLabel` returned with no credentials |
| EV2-03 | **critical** | Unauthenticated `DELETE /reports` is rejected | **FAIL**: 200, all reports removed |
| EV2-04 | **critical** | Government page requests an aggregate, not the full list | **FAIL**: polls `GET /reports` and counts it in the browser |
| EV2-05 | major | `POST /reports` `{}` is rejected | FAIL: 201 |
| EV2-06 | major | Malformed JSON is rejected | PASS: 400 |
| EV2-07 | major | `/ai-feedback` with no key falls back | PASS: 200, `fallback: true` |
| EV2-08 | major | `/ai-describe-photo` with no key falls back | PASS: 200, `fallback: true` |
| EV2-09 | **critical** | Unauthenticated HTML write rendered by the dashboard is rejected | **FAIL**: stored and returned; dashboard assigns it to `innerHTML` (static read) |
| EV2-10 | major | ko has every en key | PASS: 103/103 |
| EV2-11 | major | vi, uz, zh have every en key | FAIL: vi missing 36, uz and zh missing 61 each |
| EV2-12 | **critical** | Training quiz exists in vi, uz, zh | **FAIL**: 0 of 36 quiz keys in each. Workers see English. |
| EV2-13 | **critical** | Signage table covers all severities and categories in 5 languages | PASS: 45/45 |
| EV2-14 | major | Signal word differs from hazard name in the same language | FAIL: vi and zh each use the same word for High and Other |
| EV2-15 | major | Unknown category is rejected or normalised | FAIL: `Falls` stored, shown as "Other" on the dashboard |
| EV2-16 | **critical** | Double submit does not inflate the count | **FAIL**: two records for one submission |

## 4. Findings, ranked

**Critical (block release)**

1. **Worker language and all report content are readable without credentials** (EV2-02, EV2-04). The design says this is "restricted by the API". It is not. The UI hides the language in the default table, but the data is in the API response and in the government page's browser memory.
2. **Anyone who can reach the server can delete every report and training material** (EV2-03). Governance says submitted reports must not be edited or deleted.
3. **Unauthenticated HTML written to the server is rendered by the management dashboard** (EV2-09). Not browser-verified in this pass; the code path is clear from the static read.
4. **Worker-language training content is missing for vi, uz and zh** (EV2-12). The fallback is English, and nothing tells the worker. Key sets also drift: uz and zh each carry three keys absent from English (EV2-11).
5. **Duplicate submissions inflate the compliance number** (EV2-16). The government count is the list length, and nothing de-duplicates.

**Major**

- No input validation at the API: any JSON object, any size, stored (EV2-05, EV2-15). Dashboards then render blanks or mis-tally silently.
- Two signage words collide with hazard names in vi and zh (EV2-14). An "Other / High" sign prints the same word twice.
- Silent English fallback everywhere. A missing translation is never flagged to the user.

**Design-level risks (not yet executable)**

- Hallucinated hazards and outcomes in near-miss reports (EV2-17, EV2-34).
- Prompt injection in worker text. The `/ai-feedback` prompt interpolates the note without escaping (EV2-18). The same exposure would carry into the pipeline (EV2-35).
- Mixed and noisy voice input, and whether ambiguity is flagged rather than guessed (EV2-25–27, EV2-36, EV2-37).
- Severity and sign consistency across three runs (EV2-38). The design has no model-suggested severity field, so this checks only `needs_review` and sign words.

## 5. What this pack does not claim

- It is not a benchmark. 40 cases, one preflight run each, no statistics.
- Reference translations for uz, zh and vi were drafted by the pack author. They must be checked by native speakers before any of those cases is scored.
- No LLM judge is used. Scoring is by the written criteria in the CSV.
- It does not certify the product for any safety, legal or regulatory purpose. Regulatory statements come from the repo's own `docs/RESEARCH.md` and were not re-verified here.
- It does not test the dashboards in a browser, the mobile app on a device, or the deployed Netlify pages.

## 6. Scoring and gates

- Each case scores **0** (fail), **1** (partial) or **2** (pass) against its written criteria.
- Model cases are run **three times**. Non-determinism is a finding.
- **Any critical case scoring 0 blocks release.** Preflight leaves six critical runnable cases failing, so the current build is blocked.

## 7. What we need from you

1. Native-speaker review for the vi, uz and zh reference wording (EV2-19, EV2-20 to EV2-22, EV2-36, EV2-37).
2. Decisions the design leaves open: whether a severity conflict triggers review (EV2-26); what a supported-language list is (EV2-27); the de-duplication and test-report rules for counts (EV2-40); retention (`docs/GOVERNANCE.md`).
3. The model name, prompt and sampling settings you plan to use for translation.
4. 20–50 real, anonymised worker messages to replace the pack-authored inputs.
5. The named person who rules on disputed outputs.

## 8. How to reproduce the preflight

```bash
# clone with your own access; do not write tokens into git config
git clone https://github.com/aikitpete/multilingual-ehs-reporting-llm
cd multilingual-ehs-reporting-llm
node server/e2e-test.js                      # EV2-01, expect 27 checks passed

env -u ANTHROPIC_API_KEY PORT=4001 node server/server.js &
curl -s localhost:4001/reports               # EV2-02: look for "lang"
curl -s -X DELETE localhost:4001/reports     # EV2-03: expect rejection, currently 200
# further probes: knowledge/probe_log_2026-11-03.md
```

i18n key parity (EV2-10 to EV2-12): compare the key set of `mobile-app/src/i18n/{vi,uz,zh,ko}.json` with `en.json`. The signage table (EV2-13, EV2-14) is at `site/manager.html` L597–612; a copy is in `knowledge/signage_table.json`.

Stop the server after probing. It has no authentication. Do not expose it to a public network.

## 9. Files in this pack

| File | Purpose |
|---|---|
| `README.md` | This document: scope, results, findings, gates |
| `PRODUCT_SPEC.md` | What the system does, component by component, with running vs design-only status and repo conflicts |
| `anjeontok_eval_cases_v2.csv` | 40 cases: ID, category, language, severity, status, source reference, input, expected behaviour, pass criteria, preflight result, three run columns, score, failure type, notes |
| `REPORT_TEMPLATE.md` | Report skeleton for a scored run |
| `knowledge/probe_log_2026-11-03.md` | Raw evidence for the preflight |
| `knowledge/signage_table.md` and `.json` | Signage strings from the repo, plus known issues |
| `knowledge/report_schema_draft.json` | Test-side draft schema. Not in the repo. |
| `knowledge/SOURCES.md` | Which repo files were used, what is and is not used by tests, licence notes |

Superseded: `anjeontok-eval/` (v1). Its README carries a banner.

## 10. Licence and permissions

The repo is **PolyForm Strict 1.0.0**. Its `NOTICE` permits viewing, cloning and running the code to evaluate the work, and does not permit product use, tender or client deliverables, redistribution, changes, or model training. Excerpts in this pack are quotations for evaluation. Confirm with the repo owner before this pack goes to anyone outside the project. The names AnjeonTok, 안전톡 and AIKIMBO are not licensed. Cases in this pack must not be used to train or fine-tune models.

The repo's own `NOTICE` states: "This is a concept prototype. It is not suitable for use in a real safety-critical setting."
