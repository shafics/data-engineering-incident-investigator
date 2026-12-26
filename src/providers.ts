import fs from "node:fs";
import path from "node:path";
import {
  type Read,
  type RequestSpec,
  type BundlePart,
  cloudPair,
  githubSource,
  readRemote,
  diagnostic,
  need,
  now,
  liveFile,
  sha,
  finish,
  requestSpec,
  LiveError,
} from "./live.ts";

type Env = Record<string, string | undefined>;
export function capabilities(e: Env) {
  return {
    github: !!(e.INCIDENT_GITHUB_REPO && e.INCIDENT_GITHUB_TOKEN),
    cloud: !!(e.DBT_CLOUD_ACCOUNT_ID && e.DBT_CLOUD_TOKEN),
    core: !!e.DBT_TARGET_DIR,
    airflow: !!e.AIRFLOW_URL,
  };
}
function credential(s: string | undefined, name: string) {
  need(
    s && /^[\x21-\x7e]{1,4096}$/.test(s),
    "Configure " + name + " in the local process environment.",
  );
  return s;
}
function core(dir: string | undefined) {
  need(dir, "Configure DBT_TARGET_DIR with the approved target directory.");
  try {
    const root = fs.realpathSync(dir);
    function artifact(name: string) {
      const file = path.join(root, name);
      need(
        !fs.lstatSync(file).isSymbolicLink() && fs.realpathSync(file) === file,
        "dbt Core refuses symlinked artifacts.",
      );
      const s = fs.statSync(file);
      need(
        s.isFile() && s.size <= 24000000,
        "dbt Core requires regular files under 24 MB.",
      );
      return JSON.parse(fs.readFileSync(file, "utf8"));
    }
    return cloudPair(
      artifact("manifest.json"),
      artifact("run_results.json"),
      "dbt Core",
    );
  } catch (e) {
    if (e instanceof LiveError) throw e;
    throw new LiveError(
      "Cannot read dbt Core. Check the local target directory and both JSON files.",
    );
  }
}
async function cloud(run: string, e: Env, read: Read, signal: AbortSignal) {
  const account = e.DBT_CLOUD_ACCOUNT_ID;
  const host = e.DBT_CLOUD_HOST || "cloud.getdbt.com";
  need(
    account &&
      /^[1-9]\d{0,17}$/.test(account) &&
      /^(?:[a-z0-9][a-z0-9-]*\.)+(?:getdbt|dbt)\.com$/i.test(host),
    "Check DBT_CLOUD_ACCOUNT_ID and the dbt Cloud hostname ending in .dbt.com or .getdbt.com.",
  );
  const auth = "Token " + credential(e.DBT_CLOUD_TOKEN, "DBT_CLOUD_TOKEN");
  const root =
    "https://" + host + "/api/v2/accounts/" + account + "/runs/" + run + "/";
  const get = async (name: string) =>
    (await readRemote("dbt Cloud", root + name, auth, 24000000, read, signal))
      .data;
  const meta = (await get(""))?.data;
  need(
    String(meta?.id) === run && String(meta?.account_id) === account,
    "The returned dbt run or account does not match.",
  );
  need(
    [10, 20].includes(meta.status),
    "Choose a completed success or error run in dbt Cloud.",
  );
  const manifest = await get("artifacts/manifest.json");
  const results = await get("artifacts/run_results.json");
  return cloudPair(manifest, results, "dbt Cloud", run, sha(meta.git_sha));
}
function airflowBase(e: Env) {
  const raw = e.AIRFLOW_URL;
  need(raw, "Configure AIRFLOW_URL for this local session.");
  const url = new URL(raw);
  const loop = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  need(
    !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.protocol === "https:" || (loop && url.protocol === "http:")),
    "Airflow needs HTTPS or loopback HTTP. No credentials or queries in the URL.",
  );
  const version = e.AIRFLOW_API_VERSION || "v2";
  need(["v1", "v2"].includes(version), "AIRFLOW_API_VERSION must be v1 or v2.");
  return url.href.replace(/\/+$/, "") + "/api/" + version;
}
function logDiagnostic(data: any) {
  const lines = typeof data === "string" ? data : data?.content;
  const items = Array.isArray(lines) ? lines : [lines];
  for (const line of items) {
    const raw = typeof line === "string" ? line : JSON.stringify(line);
    if (!raw) continue;
    for (const text of raw.split("\n").slice(-10000)) {
      const code = diagnostic(text);
      if (code && code !== "failure") return code;
    }
  }
}
async function airflow(
  s: NonNullable<RequestSpec["airflow"]>,
  e: Env,
  read: Read,
  signal: AbortSignal,
): Promise<BundlePart> {
  const enc = encodeURIComponent;
  const url =
    airflowBase(e) +
    "/dags/" +
    enc(s.dag) +
    "/dagRuns/" +
    enc(s.run) +
    "/taskInstances";
  const auth = e.AIRFLOW_TOKEN
    ? "Bearer " + credential(e.AIRFLOW_TOKEN, "AIRFLOW_TOKEN")
    : "";
  const get = async (path: string, log = false) =>
    (
      await readRemote(
        "Airflow",
        url + path,
        auth,
        log ? 1000000 : 6000000,
        read,
        signal,
        log,
      )
    ).data;
  const tasks: any[] = [],
    seen = new Set<string>(),
    warnings: string[] = [];
  let count;
  for (let page = 0; page < 12; page++) {
    const data = await get("?limit=100&offset=" + tasks.length);
    need(
      Array.isArray(data?.task_instances) &&
        Number.isSafeInteger(data.total_entries) &&
        data.total_entries >= 0 &&
        data.total_entries <= 1000,
      "Expected an Airflow task list of up to 1,000 instances.",
    );
    count ??= data.total_entries;
    need(
      count === data.total_entries,
      "Airflow changed during collection. Refresh the run.",
    );
    for (const t of data.task_instances) {
      const id = t.task_id,
        ix = t.map_index ?? -1,
        attempt = t.try_number ?? 0;
      need(
        t.dag_id === s.dag &&
          (t.dag_run_id || t.run_id) === s.run &&
          typeof id === "string" &&
          /^[\w.-]{1,250}$/.test(id) &&
          ![".", ".."].includes(id) &&
          Number.isSafeInteger(ix) &&
          ix >= -1 &&
          Number.isSafeInteger(attempt) &&
          attempt >= 0,
        "Airflow returned a different DAG, run or invalid task.",
      );
      const k = JSON.stringify([id, ix]);
      need(
        !seen.has(k),
        "Repeated task across Airflow pages. Refresh the run.",
      );
      seen.add(k);
      tasks.push({
        dag_id: s.dag,
        task_id: id,
        run_id: s.run,
        map_index: ix,
        try_number: attempt,
        state: t.state ?? "pending",
        duration: typeof t.duration === "number" ? t.duration : undefined,
      });
    }
    if (tasks.length >= count || !data.task_instances.length) break;
  }
  need(
    tasks.length && tasks.length === count,
    "No complete list of Airflow task instances. Check this run and refresh.",
  );
  const failures = tasks.filter((t) => t.state === "failed");
  let logs = 0;
  if (s.logs) {
    for (const task of failures.slice(0, 5)) {
      if (!task.try_number) continue;
      try {
        const data = await get(
          "/" +
            enc(task.task_id) +
            "/logs/" +
            task.try_number +
            "?full_content=true&map_index=" +
            task.map_index,
          true,
        );
        const code = logDiagnostic(data);
        if (code) task.diagnostic = code;
        if (data?.continuation_token)
          warnings.push(
            "Airflow returned a partial log. Review the task in Airflow.",
          );
        if (
          Array.isArray(data?.content)
            ? data.content.length
            : typeof data === "string" || data?.content
        )
          logs++;
      } catch {
        if (signal.aborted) throw new LiveError("Airflow collection stopped.");
      }
    }
    if (logs < failures.length)
      warnings.push(
        "Airflow logs are incomplete. Up to five failed attempts are read. Check permissions and log availability.",
      );
  }
  const at = now(),
    details =
      tasks.length +
      (tasks.length === 1 ? " task" : " tasks") +
      " · " +
      failures.length +
      " failed · " +
      logs +
      (logs === 1 ? " log read" : " logs read");
  return {
    files: [liveFile("airflow-tasks.json", tasks, at)],
    items: [{ source: "Airflow", details, at }],
    warnings,
  };
}
export async function collect(
  raw: unknown,
  e: Env = process.env,
  read: Read = fetch,
  stop?: AbortSignal,
) {
  const s = requestSpec(raw),
    signal = AbortSignal.any([
      AbortSignal.timeout(75000),
      ...(stop ? [stop] : []),
    ]);
  const parts: BundlePart[] = [];
  if (s.github) {
    const sel = s.github;
    if (sel.private)
      need(
        e.INCIDENT_GITHUB_REPO?.toLowerCase() === sel.repo.toLowerCase(),
        "Private access is restricted to INCIDENT_GITHUB_REPO.",
      );
    const auth = sel.private
      ? "Bearer " + credential(e.INCIDENT_GITHUB_TOKEN, "INCIDENT_GITHUB_TOKEN")
      : "";
    parts.push(await githubSource(sel, auth, read, signal));
  }
  if (s.dbt)
    parts.push(
      s.dbt.mode === "core"
        ? core(e.DBT_TARGET_DIR)
        : await cloud(s.dbt.run, e, read, signal),
    );
  if (s.airflow) parts.push(await airflow(s.airflow, e, read, signal));
  if (signal.aborted)
    throw new LiveError("Collection stopped. Retry with fewer sources.");
  return finish(parts);
}
