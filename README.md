# Data Engineering Incident Investigator

**Every job passed. Why is revenue down 18%?** Replay the calculation, check which rows changed and show what evidence would disprove the explanation.

[Investigate the example](https://depthfirst.dev/skills/incidents#demo) · [Open your files](https://depthfirst.dev/skills/incidents) · [Offline app, CLI and agent skill](https://github.com/shafics/data-engineering-incident-investigator/releases/tag/v1.0.0)

![The example shows how two missing matches account for a $180,000 reporting discrepancy](docs/preview.png)

### Try it in one minute

1. Click **Prove it**. The fictional daily revenue report lost two of five settled payments after an inner join. A null channel accounts for $120,000 and an unmapped partner accounts for $60,000. These are missing from a report. There is no evidence that money was lost.
2. Pick **Duplicate key**. Repeating the join can produce the right difference while both totals are wrong. Check row counts and distinct IDs.
3. Pick **No deploy link**. The arithmetic still works. The investigator withholds attribution. Try **Partial gap** to see an unexplained $10,000.
4. Open **Recovery** to download a regression check or **Handoff** for the incident draft.

### Bring an incident

Only use exports you are authorized to process. Select **Open my files** for artifact analysis, or paste one redacted error. For a numerical replay, choose two UTF-8 CSVs together, map the fact and lookup columns, set the units, filters and grain, confirm the mapping and run. Input measures are whole units or integer USD cents. [Edit this synthetic case](examples/example.json) for an exact example of a linked deployment, prior SQL and observed dashboard value.

The core workflow is free. No account, model call, API key, warehouse connection or telemetry is required. Browser analysis runs in memory. Prefer the verified offline package for internal evidence. Hosting, browser extensions, clipboard, screenshots and saved files have separate risks. **Do not paste company evidence into a hosted chat or a public issue.** Read [privacy](PRIVACY.md).

### Run locally

Install Node 24. Download the appropriate ZIP and verify its SHA-256 against the release checksum file. Linux supports `sha256sum --check --ignore-missing SHA256SUMS.txt`. On macOS compare `shasum -a 256 incident-cli.zip`. On Windows compare `Get-FileHash incident-cli.zip`. Extract to a dedicated directory.

- **Browser** — From the unzipped `incident-offline.zip` directory run `node scripts/serve.mjs`, then open [the local page](http://127.0.0.1:4328/skills/incidents). Stop with Ctrl+C. The static server listens on loopback.
- **CLI** — Extract `incident-cli.zip`. Run these commands inside the extracted folder. No package downloads are needed.

```sh
node incident.cjs demo --case green-revenue --out ./demo
node incident.cjs analyze --case ./demo/case.json --format json --out ./report.json
node incident.cjs explain --report ./report.json --format md --out ./handoff.md
node incident.cjs verify --case ./demo/case.json --report ./report.json
node incident.cjs redact --case ./demo/case.json --preview
```

To register the optional `incident` command in a user-managed Node prefix run `npm link --offline` from the extracted CLI folder. On Windows use `incident.cmd` if appropriate. Reports have deterministic IDs. Successful commands return 0, verification failures 1, invalid inputs or write failures 2. Choose new output names. The CLI never overwrites. Run `node incident.cjs verify --case candidate.json --checks invariant.json` on a new complete, mapped case with a confirmed inclusion policy. It checks row coverage, grain and sum locally. Report verification separately compares recomputed output and evidence. Neither test certifies production.

- **Agent skill** — Extract `incident-skill.zip`. Use the complete `data-engineering-incident-investigator` folder with a client that supports local SKILL.md directories, such as a project’s `.agents/skills/` in Codex or `.claude/skills/` in Claude Code. Review it first and follow your client’s permissions. Ask “Use Data Engineering Incident Investigator on the bundled synthetic demo. Show the null-key contribution and challenge the result.” Test directly with `node scripts/incident.cjs demo` from the extracted skill. Only the packaged skill includes the built CLI and references.

**Standalone prompt for a client without tools**

> Help me triage a fictional data incident. Ask for the symptom, interval, timezone, expected grain and last comparable successful result. Use only the synthetic summary I give you. Separate observed facts, hypotheses and unknowns. Say explicitly you cannot run a replay. For each plausible explanation give a falsifying check. Draft a reversible validation plan with a control and a short update. Never invent totals, evidence IDs, runs or business losses. Request no private evidence.

### What is supported

| Evidence | What the investigation uses |
|---|---|
| dbt, Airflow | Manifest dependencies, results and tests, exported attempts and selected log patterns |
| Trino, Presto, Spark | Error codes, memory, stage and task summaries, outliers, spill and failed attempts |
| Lightdash subset, OpenLineage | Chart references, observed values and declared or observed edges |
| CSV, SQL, diffs, measurements | Mapped joins, predicates, exact totals, counts, missing keys, duplicates and residuals |

See [formats and limits](docs/adapters.md) and the [case schema](examples/schema.json). This is a deterministic review tool. It cannot execute arbitrary SQL, authenticate exports, continuously monitor a warehouse or act on a production incident. Unsupported and ambiguous evidence may yield no diagnosis. Signals can be wrong.

### Reproduce the tests

Use a clean Linux checkout with Node 24 and npm. Installation requires network access. The distributed analyzer runs offline.

```sh
npm ci
npm run check
npm run build
npm test
npm run benchmark
npm run verify
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
```

Use `npm run dev` to build and serve locally. The benchmark generates `work/bench.json` for parity checks. [Method and limitations](docs/benchmark.md) · [Architecture and operations](docs/operations.md) · [Market references](docs/context.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT](LICENSE) · [Notices](docs/THIRD-PARTY-NOTICES.txt)
