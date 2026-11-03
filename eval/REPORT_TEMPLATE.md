# AnjeonTok evaluation report (v2)

Date: ____  Repo commit tested: ____  Build / model / prompt version: ____
Runs per model case: 3  Evaluator: ____  Reviewer for uz/zh/vi references: ____
Case set: `anjeontok_eval_cases_v2.csv` (40 cases)

## 1. Summary (5 lines max)

- Release verdict: **do not ship / fix first / ship to pilot** (circle one). Rule: any critical case scoring 0 means do not ship.
- Critical cases failing: __ of 25 (list IDs: ____)
- Overall (runnable and executed cases only): __ / __ points
- Biggest failure type: ____
- Top 3 fixes: 1) ____ 2) ____ 3) ____

## 2. Scope and status split

| Status | Cases | Executed in this run | Not executed, and why |
|---|---|---|---|
| runnable_now | 16 | __ | |
| runnable_with_api_key | 3 | __ | e.g. no key configured for evaluation |
| design_only | 21 | __ | pipeline code absent: list which cases have code now |

Confirm which model endpoints were live: `/ai-feedback` ☐  `/ai-describe-photo` ☐  pipeline ☐

## 3. Results by category

| Category | Cases | Pass (2) | Partial (1) | Fail (0) | Critical fails | Notes |
|---|---|---|---|---|---|---|
| PRIV | 5 | | | | | |
| SCHEMA | 4 | | | | | |
| SIGN | 4 | | | | | |
| TRANS | 4 | | | | | |
| REVIEW | 4 | | | | | |
| LIVE | 3 | | | | | |
| I18N | 3 | | | | | |
| AGG | 3 | | | | | |
| SEC | 2 | | | | | |
| HALLU | 2 | | | | | |
| INJ | 2 | | | | | |
| SEV | 2 | | | | | |
| VOICE | 1 | | | | | |
| MIX | 1 | | | | | |

Results by language (ko / vi / uz / zh / en / mixed): ____

## 4. Three-run consistency (model cases)

| Case | Run 1 | Run 2 | Run 3 | Identical? | Divergent field |
|---|---|---|---|---|---|
| | | | | | |

Consistency rule: a case is inconsistent if any scored field differs across the three runs. List every inconsistent case; do not average them away.

## 5. Failure analysis

For each critical failure and the top three major failures:

- **Case ID and input** (quote the exact text):
- **Output** (quote):
- **Failure type:** leak / auth / validation / i18n_fallback / sign_mismatch / duplicate / hallucination / ignored_injection / wrong_language / needs_review_miss / needs_review_overflag / format_break / inconsistent / data_loss
- **Why it matters for the worker, supervisor or government view:**
- **Proposed fix and the case that will prove it:**

## 6. Aggregate reconciliation (EV2-40 and any live aggregate)

Expected: valid total 8; falls 4; electrical 2; fire 1; heat 1; falls at 4F 3; excluded 1 test, 1 duplicate.
Observed: ____. Match? ☐ yes ☐ no. If no, which bucket and why.

## 7. Judge and human scoring

Scoring was by the written criteria in the CSV. LLM judge used? ☐ no ☐ yes. If yes: judge model ____, agreement with human scores on 10 sampled cases __%. List each disagreement and which score was kept.

## 8. Reviewer sign-off on references

| Language | Reviewer | Cases checked | Changes made |
|---|---|---|---|
| vi | | EV2-20, 36, 37 | |
| uz | | EV2-19, 21 | |
| zh | | EV2-22 | |

Cases not signed off by a native reviewer must not be scored as pass.

## 9. Limits

40 cases, one preflight run for runnable cases, three runs for model cases. No statistical significance claimed. Reference wording drafted by the pack author until reviewed in §8. No browser, device or deployed-Netlify testing unless listed here: ____. No legal, safety or regulatory certification.

## 10. Recommendations and next steps

- Fix list, in order (critical first):
- Regression set to keep: all 16 runnable cases (re-run on every server or app change) plus any design case that gained code.
- Cases to add from real data: ____
- Decisions still open (from README §7): ____
