# Knowledge sources and licence notes

## What is in `knowledge/`

| File | What it is | Used by tests in the repo? |
|---|---|---|
| `signage_table.json` / `signage_table.md` | Signal words and hazard names, copied from `site/manager.html` L597–612 and the slug map at L958. | **No.** `server/e2e-test.js` does not reference the table. The table exists only in client-side JS. |
| `report_schema_draft.json` | A JSON Schema written for this pack. Required keys follow the illustrative JSON in `site/backend.html`. Other fields come from the design text (`README.md`, `docs/GOVERNANCE.md`). | **No.** The repo has no schema file. The only schema-like text is an illustrative example in `site/backend.html`. |
| `probe_log_2026-11-03.md` | Raw results of the runnable checks (R1–R16). | Not a repo file. Produced for this pack. |

Anything marked "x-proposed" in the draft schema is a test expectation written for this pack. It is not a repo fact.

## Repo files cited

- `README.md`, `docs/GOVERNANCE.md`, `docs/DECISIONS.md`, `docs/STATUS.md`, `docs/RESEARCH.md`, `docs/PROJECT_CONTEXT.md`, `docs/HANDOFF.md`: design and status.
- `site/backend.html`: the illustrative translation prompt and output.
- `server/server.js`, `server/e2e-test.js`, `server/README.md`: the running demo server and its test.
- `mobile-app/App.js`, `mobile-app/src/i18n/*.json`, `mobile-app/src/i18n/index.js`, `mobile-app/src/data/demoScenarios.js`: app payloads, i18n, demo inputs.
- `site/manager.html`, `site/government.html`: dashboard consumers of the server and the signage table.
- `netlify/edge-functions/auth.ts`: page-level login for the static site. It does not cover the API server.

## Licence and permission

- The repo is PolyForm Strict 1.0.0 (`LICENSE`). Its `NOTICE` grants permission to view, clone and run the code **to evaluate the work**. That permission does not cover use in a product, tender or client deliverable, redistribution, or changes.
- Excerpts in this pack (the signage strings, the example prompt and output) are quotations for evaluation. Before this pack goes to anyone outside the project, confirm with the repo owner that the excerpts are acceptable.
- `NOTICE` also prohibits using the repo to train or fine-tune models. Eval cases in this pack must not be used for that purpose.
- Names "AnjeonTok", "안전톡" and "AIKIMBO" are not licensed.

## Sources that are not verified here

`docs/RESEARCH.md` gives sources for the 286 fatalities figure, the June 18, 2026 OSH Act amendment and the ₩3.8B line. This pack did not re-verify any of them. The repo's own status notes say the ₩2B line and the September 22 date are unconfirmed.
