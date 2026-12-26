# Private incident handling

Treat every export as confidential. Obtain permission. Minimize it in an approved environment first. Never place real incident cases in this repository, a hosted chat, a public issue or a demo. For regulated or sensitive work prefer a verified offline bundle on a managed device with extensions disabled.

## Optional live connections

**Fetch and investigate** and **Refresh evidence** request a snapshot. On the public page, GitHub receives the public repository, ref and normal request metadata. A supported browser can also read the two dbt Core files directly from a directory you choose. The web app never asks for tokens. File analysis and demos work independently of these connections. To avoid all provider traffic use the offline bundle and file mode.

The private session is served by the extracted CLI at 127.0.0.1. Its ephemeral session link authorizes access to configured providers. Keep it private. Anyone with access to the local device and the link could collect authorized data. Close the process with Ctrl+C. Private provider requests go from your process to the configured endpoints. They can be logged by your providers or proxies. Local collection strips raw patches, logs, compiled SQL and credentials from its output. It retains operational identifiers including task and model names, times, commit hashes and dependencies. Treat the output as internal.

## File analysis

- The public host and its infrastructure see page requests, IP addresses and normal HTTP metadata. The app makes no evidence uploads, third-party analytic calls, remote model requests or background sync. The analysis worker is embedded. A small-case fallback runs locally if a browser refuses a worker.
- Keep the public site's shared origin in mind. Other scripts on the origin, browser extensions, service workers, compromised updates or a compromised machine can invalidate privacy assumptions. The offline package removes dependence on the public page for analysis. The local server binds to loopback. Keep case files outside its static directory.
- This app has no case database, local storage, session storage or account. Clear resets the active case. Closing a tab does not promise secure erasure of system memory, crash dumps, clipboard, printed pages, back-forward cache or saved files.
- Raw text is opt-in in the report. Intake fields and column mapping may show original content. Summary exports can contain amounts, counts, evidence aliases and diagnostic labels. CLI output includes file digests, timestamps and internal structure. Aliases and digests can permit correlation. A minimized replay retains real amounts, ordering, repeated IDs and key distributions. It is pseudonymized and can identify people. Review it locally before any transfer. Re-check approval for every recipient.
- Read downloaded files as untrusted text. Avoid spreadsheets that interpret cells as commands. If private data was exposed, stop sharing, restrict access, follow your organization's internal response procedure and notify its security or privacy team through an approved private channel.
