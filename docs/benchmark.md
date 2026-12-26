# Technical checks · 25 December 2026

Synthetic developer fixtures, **no production accuracy estimate**. The pattern rules and labels were written for known scenarios. This is a regression suite with tiny inputs, not a blind comparison to operators or other tools.

| Group | Measured result |
|---|---|
| Known failures | 20 of 20 correct first labels |
| Silent discrepancies | 15 of 15 correct first labels |
| Combined | 35 of 35 first choice, 35 of 35 in top three, zero misclassifications |
| Clean controls | 10 true negatives, 0 false positives |
| Ambiguous or incomplete | 10 of 10 abstentions, 0 definitive diagnoses |
| Multiple signals | 10 of 10 expected signals returned across 5 cases, 0 missed |
| Internal evidence links | 83 of 83 references resolve to an observation in the same report |
| Residual checks | All 7 numeric residuals matched across 8 interventions. The eighth had no replay because the dimension was absent |
| Independent SQL | Golden case and 100 seeded pairs of join outputs agreed on sum, row count and distinct IDs |

A resolved link only establishes that the corresponding observation exists. It cannot verify the file's external authenticity. Group labels are outside the analyzer in tests/bench.mjs. First-choice tests compare the leading rule ID. Multiple signals are scored for recall. Clean and ambiguous sets both expect abstention. The 60-case corpus has a maximum serialized input of 4,443 UTF-8 bytes. Source, CLI, installed skill command and browser worker reports are compared as complete JSON values. The packaging gate also serves a fresh offline extraction and checks release digests.

A separate generated test accepts 30,000 rows, rejects 30,001 rows and blocks a join above 500,000 output rows. The independent SQLite test uses fixed fixture SQL and bound synthetic values, seed 1123. Separate offset-equivalence examples were added after rule selection to check non-hour offsets and UTC day rollover. They are outside the 60, with no tuning against them. They are developer-selected, without a blind external test set. Peak process memory and sustained throughput are unmeasured.

## Browser checks

On a Debian 13 Linux VM reporting AMD EPYC 9V74, Node 24.24.0, Playwright 1.57.0, 2 workers, the first visible finding after clicking the loaded example at 1360 × 845 took 306 ms in Chromium 141.0.7390.0, 217 ms in Firefox 144.0.2 and 958 ms in WebKit 26.0. Single observations include test automation overhead and exclude first download. These are browser engines on Linux. Native Safari, Windows and macOS were not tested.

The 36 browser tests cover widths 320, 390, 768 and 1360, keyboard interaction while disconnected, selected WCAG axe checks in both themes, intervention changes, time filtering, worker parity, file mapping, replay export and reimport, a redacted synthetic error, source inspection, malformed and large inputs, and marker checks. This sample cannot certify accessibility or absence of every information leak.

## Independent user study still needed

Recruit five data engineers uninvolved in development. Give each two matched unseen fictional pairs, one batch failure and one silent regression per condition. Alternate tool-first order across participants, counterbalance the fixtures, keep case answers hidden and cap each investigation at 15 minutes. Start at the symptom. Stop at the first correct mechanism and safe next check. Two blinded reviewers score evidence, residual, refusal under uncertainty, unsafe actions and handoff quality. Record timeouts separately. Report paired times, medians, failure counts and raw anonymized task scores with consent. No participants have been tested.

## v1.1 integration validation

A public GitHub commit, a fresh dbt Core 1.11.17 build using DuckDB with a deliberately duplicated ID and a local Airflow 3.4.1 API v2 server with an intentionally failed task were exercised together. The local app, CLI and skill script found the schema diagnostic and dbt test failure. Refresh retrieved a new snapshot. The synthetic event deliberately joins unrelated evidence to verify separate leads. It is not a production incident.

The additional tests cover credential separation, the private server's origin and session checks, cross-source commit mismatch, response limits, refresh recovery, retries initiated by the user, dbt artifact identity, missing logs and pagination. Authenticated private GitHub, hosted dbt Cloud and Airflow v1 use simulated API responses. The original 60 fixtures measure the deterministic analyzer, not live provider availability.
