# Live integrations · v1.1.0

Each fetch is a point-in-time read. Choose **Refresh evidence** to collect again. A refresh replaces the current findings on success and shows changes to the source summaries. A failed refresh leaves the last snapshot visible with a warning. No scheduled polling or job control. The connector never executes a dbt command or triggers or retries a DAG.

## Try a public commit

1. Open [Connect live sources](https://depthfirst.dev/skills/incidents#connect). Keep the example repository or enter an approved public owner/repository and a branch, tag or full commit SHA.
2. Select **Fetch and investigate**. The browser contacts api.github.com directly. A commit without SQL edits may correctly yield insufficient evidence. A patch with a removed LEFT JOIN and an added INNER JOIN raises a hypothesis. Reproduce the effect on the same inputs before assigning blame.
3. On browsers with a directory picker, you can select **dbt Core**, grant read access to the target directory and fetch again. Only manifest.json and run_results.json are read. In other browsers, use the local app or open the files manually.

## Local app for private sources

Get the [CLI ZIP](https://github.com/shafics/data-engineering-incident-investigator/releases/download/v1.1.0/incident-cli.zip). Verify SHA-256 against the [release](https://github.com/shafics/data-engineering-incident-investigator/releases/tag/v1.1.0), then extract. Use Node 24 in that directory. Have your credential manager inject short-lived, read-only environment variables for the desired providers. Use only authorized endpoints. Never enter credentials into the website, a file, a chat, a command line argument or a shared shell history.

| Source | Process configuration | Selection |
|---|---|---|
| Public GitHub | None | Owner/repo and ref, default HEAD in CLI |
| Private GitHub.com | INCIDENT_GITHUB_REPO set to one exact owner/repo, INCIDENT_GITHUB_TOKEN with read access to that repo's contents | Set the same repo and explicitly choose private access |
| dbt Core | DBT_TARGET_DIR pointing at the approved run's target directory | Select Core. Any change is read on refresh |
| dbt Cloud | DBT_CLOUD_HOST, DBT_CLOUD_ACCOUNT_ID, DBT_CLOUD_TOKEN with run and artifact read access | Numeric run ID from a completed job, success or error |
| Airflow | AIRFLOW_URL including any proxy prefix, AIRFLOW_TOKEN for Bearer auth. AIRFLOW_API_VERSION defaults to v2, set v1 for a compatible older API | Exact DAG and DAG run IDs, optional failed-task logs |

Use a hostname alone for dbt, such as your account prefix followed by .us1.dbt.com. The default is cloud.getdbt.com. Use the correct regional hostname to avoid redirects. Airflow takes an HTTPS base address without /api/v2. Plain HTTP is accepted only for loopback test environments. An omitted Airflow token sends no authorization header. Browser SSO, Basic auth and GitHub Enterprise Server are outside this version.

```sh
node incident.cjs serve
```

Open the private 127.0.0.1 link printed in your terminal. The local app reads only the configuration flags. Select the providers, identify the run and fetch. The CLI attaches credentials when contacting each configured API. **Configured** means settings are present. Successful collection verifies access. Reopen the original terminal link after a reload. Clear forgets the active investigation but keeps the process running. Stop it with Ctrl+C to close the session. Keep the terminal and its launch link private.

## Use the command line

Use any one provider or a combination. Choose only one dbt mode. The normal command prints a report. Adding --out saves a compact, sensitive case for authorized local review. Existing output files are protected.

```sh
node incident.cjs live --github shafics/data-engineering-incident-investigator --ref v1.0.0
node incident.cjs live --github team/warehouse --ref main --private --dbt-run 12345
node incident.cjs live --dbt-core --dag daily_sales --run scheduled__2026-06-15T00:00:00+00:00 --logs --out collected.json
node incident.cjs analyze --case collected.json --out report.json
node incident.cjs verify --case collected.json --report report.json
```

## Boundaries and troubleshooting

- Outbound provider requests are GET only, approved at fetch time. Requests stop on redirects and time out after 20 seconds each, with a 75-second budget for a local collection. Check private network access, TLS trust, run identifiers, read permissions and API limits on failure. Never disable certificate checks. A required source failure prevents a new combined report.
- GitHub inspects one commit, up to its first 300 file entries and 8 MB. The scanner counts SQL files and detects a narrow set of changed lines. Patches can be missing, incomplete or misleading. No raw patch, author email or commit message is retained. This is not pull request history or deployment proof.
- dbt Cloud requests /api/v2/accounts/{account}/runs/{run}/ and the manifest.json and run_results.json artifact endpoints under that run. The connector uses the default artifact step. Core reads the same pair from disk. Both require manifest v12, run results v6, matching invocation IDs, a 24 MB limit per file and at most 3,600 nodes plus results. The reduced manifest keeps dependency IDs and a flag for compiled SQL availability. A full Git SHA can be matched to the GitHub commit. A mismatch blocks deployment attribution.
- Airflow pages through up to 1,000 task instances for one DAG run. Optional logs inspect only the current attempt on the first five failed instances, up to 1 MB each. The connector keeps diagnostic categories instead of raw logs. When logs are missing or partial, task metadata can still be useful. A success after a refresh does not reconstruct older attempts.
- A collection time tells you when the evidence was read. Confirm environments, event times, partitions and causal links independently. Exact amounts require separate CSV replay. Treat saved cases, operational identifiers, terminal output and local previews as sensitive.

## API references

[GitHub commits](https://docs.github.com/en/rest/commits/commits) · [dbt Administrative API](https://docs.getdbt.com/docs/dbt-apis/admin-api) · [dbt regions](https://docs.getdbt.com/docs/platform/about-platform/access-regions-ip-addresses) · [Airflow v2](https://airflow.apache.org/docs/apache-airflow/stable/stable-rest-api-ref.html) · [Airflow v1](https://airflow.apache.org/docs/apache-airflow/2.10.4/stable-rest-api-ref.html)
