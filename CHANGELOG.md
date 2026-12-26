## Incident Investigator v1.1.0

[Connect live sources](https://depthfirst.dev/skills/incidents#connect) · [Setup guide](https://github.com/shafics/data-engineering-incident-investigator/blob/v1.1.0/docs/integrations.md)

- Read a GitHub commit, inspect SQL join and predicate changes and check its SHA against a dbt Cloud run where available.
- Use dbt Core artifacts from an approved target directory or collect a completed Cloud run. Refuse mixed artifact invocations.
- Read Airflow DAG run task instances with optional diagnostics from up to five failed attempts.
- Refresh a snapshot after a fix. Retain the last snapshot with a warning if the refresh fails.

For private connections extract incident-cli.zip and use Node 24 to run `node incident.cjs serve`. Keep the printed session link private. The CLI, agent skill and browser app support the original file workflows. Compare your download with SHA256SUMS.txt before extraction.

Validation used public GitHub, local dbt Core with DuckDB and a local Airflow 3 server. Authenticated private GitHub, dbt Cloud and the legacy Airflow API used simulated responses. No customer environments were accessed.

[Previous release](https://github.com/shafics/data-engineering-incident-investigator/releases/tag/v1.0.0)
