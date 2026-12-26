# Architecture and operations

The static React client, CLI and local agent script share the TypeScript interpreter. The build produces an embedded worker, a standalone worker for parity testing, static assets and self-contained Node archives. The web route has no case API. The downloadable offline browser runs from a loopback HTTP server. No warehouse, external model or paid service is required.

## From artifact to draft

1. Validate names and input limits. For time views withhold undated and future files. Sort by name, compute SHA-256 digests, and identify observations with a shortened name digest plus record locator. These identifiers are for navigation. Never treat them as authenticity evidence.
2. Extract typed signals from documented subsets. Link supplied identifiers, collapse repeated rule matches, keep supporting observations and distinguish the highest supplied Airflow attempt. Separate incompatible environments and dbt invocations. Users must isolate unrelated runs. Missing environment fields and incomplete logs cannot establish run identity.
3. Replay explicitly mapped equality joins over identical inputs with exact integers. Compute old and new logic on the current snapshot, optionally also on the previous snapshot. The signed interaction is the difference between those two logic effects. Unexplained residual equals reported minus replayed. The reference is a policy comparison, which can differ from yesterday's actual value.
4. Rank by fixed support scores with deterministic tie-breaking. Repeated keys outrank a simple sum discrepancy. A support level expresses the kind of evidence, never a probability. The implementation has no causal inference model or global incident clock. Generic log patterns can be incidental. Unconnected graph nodes and partial windows require operator review. Observations retain raw facts for local inspection. Handoffs omit original source text. No actions execute automatically.

## Release and rollback

The canonical site is https://depthfirst.dev/skills/incidents. The independent static subproject is depthfirst-incident-investigator.vercel.app. Build one tested revision and serve only the contents of dist using the versioned rewrites and security headers. The public application path and its assets go through a single host-scoped rewrite. No DNS or site-wide header change is required. The parent initially had no investigator route. The v1 baseline is the parent production deployment immediately preceding the incident rewrite, recorded in provider history.

Before promotion verify the isolated site and both path variants, review the staged diff for only the scoped rule, then check hashes, headers and existing sites. For an asset regression restore the last good investigator deployment on the subproject. For the first launch disable only the incident rewrite and publish that one change after checking for concurrent edits. Preserve all other routes and test existing products. Do not restore a whole parent project or discard others' staged changes. A source push alone does not update this independent static project.

## Launch draft

> The Airflow run is green and revenue is down 18%. Can you find the two missing payments? Try the fictional incident, remove the deployment record and see which conclusion survives. https://depthfirst.dev/skills/incidents#demo

## Walkthrough draft

Show the symptom for five seconds. Open **Prove it** and reconcile the two amounts. Change the experiment to **Duplicate key** and compare rows with unique IDs. Choose **No deploy link** to demonstrate uncertainty. Finish on **Recovery**, download checks and show a saved Markdown handoff. Use invented data only.

## v1.1 live collection

Live adapters are shared by the local Node process and the public client where supported. The public connect policy permits only GitHub's repository API. Offline analysis makes no provider requests. The local client uses a separate same-origin policy. Its UI is embedded in the CLI and skill releases. It sends validated selectors to a loopback-only process. No hosted credential store, scheduled job, database or additional Vercel route was introduced.

Roll back a v1.1 regression by restoring the previous verified v1.0.0 deployment of the investigator subproject. Leave the existing parent rewrite and other site routes in place. The original tagged CLI and offline releases remain available.
