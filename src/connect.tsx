import React, { useEffect, useRef, useState } from "react";
import {
  GitBranch,
  Database,
  Activity,
  ArrowRight,
  RefreshCcw,
  ShieldCheck,
} from "lucide-react";
import { type Pack } from "./replay.ts";
import {
  type Bundle,
  LiveError,
  cloudPair,
  finish,
  githubSource,
  requestSpec,
  message,
  need,
} from "./live.ts";
const route = "/skills/incidents";
const ticket =
  location.hostname === "127.0.0.1"
    ? location.hash.match(/^#session=([a-f0-9]{64})$/)?.[1]
    : undefined;
export const local = !!ticket;
if (local) history.replaceState(null, "", location.pathname + "#connect");
const pick = (window as any).showDirectoryPicker;
const help =
  "https://github.com/shafics/data-engineering-incident-investigator/blob/main/docs/integrations.md";
export const downloadBase = local
  ? "https://depthfirst.dev" + route + "/"
  : route + "/";
type Config = {
  github: boolean;
  core: boolean;
  cloud: boolean;
  airflow: boolean;
};
async function call(endpoint: string, body: unknown, signal: AbortSignal) {
  const res = await fetch(route + "/" + endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-incident-session": ticket!,
    },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    body: JSON.stringify(body),
    signal,
  });
  const v = await res.json();
  if (!res.ok)
    throw new LiveError(
      v.error ||
        "Session expired. Open the private link printed by the local CLI.",
    );
  return v;
}
async function coreFromDirectory(dir: any) {
  need(dir, "Select your authorized dbt target folder first.");
  async function read(name: string) {
    try {
      const file = await (await dir.getFileHandle(name)).getFile();
      need(
        file.size <= 24000000,
        "A dbt artifact exceeds 24 MB. Use smaller extracts.",
      );
      return JSON.parse(await file.text());
    } catch (e) {
      if (e instanceof LiveError) throw e;
      throw new LiveError(
        "Cannot open " +
          name +
          ". Choose the target folder from one completed dbt command.",
      );
    }
  }
  return cloudPair(
    await read("manifest.json"),
    await read("run_results.json"),
    "dbt Core",
  );
}
export function Connections({
  run,
  mode,
  edit,
}: {
  run: (p: Pack) => void;
  mode: string;
  edit: () => void;
}) {
  const [config, setConfig] = useState<Config>({
    github: false,
    core: !local && !!pick,
    cloud: false,
    airflow: false,
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [bundle, setBundle] = useState<Bundle | null>(null);
  const [gh, setGh] = useState(!local),
    [repo, setRepo] = useState(
      local ? "" : "shafics/data-engineering-incident-investigator",
    ),
    [ref, setRef] = useState("main"),
    [priv, setPriv] = useState(false);
  const [dbt, setDbt] = useState(""),
    [runId, setRunId] = useState(""),
    [dir, setDir] = useState<any>();
  const [af, setAf] = useState(false),
    [dag, setDag] = useState(""),
    [id, setId] = useState(""),
    [logs, setLogs] = useState(false);
  const [diff, delta] = useState<string[]>([]);
  const current = useRef<AbortController | null>(null);
  useEffect(() => {
    const c = new AbortController();
    if (local)
      call("config", {}, c.signal)
        .then(setConfig)
        .catch(() => {
          if (!c.signal.aborted)
            setError(
              "Cannot reach your private session. Reopen the link from the running CLI.",
            );
        });
    return () => {
      c.abort();
      current.current?.abort();
    };
  }, []);
  async function collect() {
    if (busy) return;
    const ctrl = new AbortController();
    current.current = ctrl;
    setError("");
    setBusy(true);
    try {
      const query = requestSpec({
        github: gh
          ? { repo: repo.trim(), ref: ref.trim() || "HEAD", private: priv }
          : undefined,
        dbt:
          dbt === "cloud"
            ? { mode: dbt, run: runId.trim() }
            : dbt === "core"
              ? { mode: dbt }
              : undefined,
        airflow: af ? { dag: dag.trim(), run: id.trim(), logs } : undefined,
      });
      let b: Bundle;
      if (local) b = await call("collect", query, ctrl.signal);
      else {
        const d = query.dbt ? await coreFromDirectory(dir) : undefined;
        const g = query.github
          ? await githubSource(query.github, "", fetch, ctrl.signal)
          : undefined;
        b = finish([g, d]);
      }
      if (!ctrl.signal.aborted) {
        delta(
          mode === "desk" && bundle
            ? b.items.flatMap((x) => {
                const old = bundle.items.find((o) => o.source === x.source);
                return old && old.details !== x.details
                  ? [x.source + " previously showed " + old.details]
                  : [];
              })
            : [],
        );
        setBundle(b);
        run(b.pack);
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(message(e));
    } finally {
      if (current.current === ctrl) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  const actions = (
    <>
      {busy ? (
        <button
          onClick={() => {
            current.current?.abort();
            setBusy(false);
            setError("Collection cancelled. No new snapshot was applied.");
          }}
        >
          Cancel request
        </button>
      ) : null}
      <span role="status">{busy ? "Reading selected sources…" : ""}</span>
      {error && (
        <p className="warn" role="alert">
          {error}
          {mode === "desk" ? " The previous snapshot is still displayed." : ""}
        </p>
      )}
    </>
  );
  if (mode === "loading") return null;
  if (mode === "desk" && bundle)
    return (
      <section className="panel live-result">
        <div className="spread">
          <b>
            Source snapshot ·{" "}
            {new Date(bundle.items[0].at)
              .toISOString()
              .replace("T", " ")
              .slice(0, 19)}{" "}
            UTC
          </b>
          <div className="actions">
            <button disabled={busy} onClick={edit}>
              Edit sources
            </button>
            <button disabled={busy} onClick={collect}>
              <RefreshCcw />
              Refresh evidence
            </button>
          </div>
        </div>
        {bundle.items.map((x) => (
          <div className="line spread" key={x.source}>
            <strong>{x.source}</strong>
            <span>{x.details}</span>
          </div>
        ))}
        {diff.map((line) => (
          <p className="tip" key={line}>
            {line}
          </p>
        ))}
        {bundle.warnings.map((w) => (
          <p key={w} className="warn">
            {w}
          </p>
        ))}
        {actions}
      </section>
    );
  return (
    <main className="connect">
      <div className="spread">
        <div>
          <div className="label">
            {local ? "Private session · this device" : "Read-only · on demand"}
          </div>
          <h1>Connect live sources</h1>
        </div>
        <a href={help} target="_blank" rel="noreferrer">
          Setup guide ↗
        </a>
      </div>
      <p>
        {local
          ? "Select an authorized run. Requests go from your local process to the chosen providers. Close the process when done."
          : "Try a public GitHub commit now. Use the local app below for private repositories, dbt Cloud and Airflow. Never enter a token here."}
      </p>
      <div className="connect-grid">
        <div>
          <fieldset disabled={busy}>
            <section className="panel">
              <div className="actions">
                <GitBranch />
                <h2>GitHub</h2>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={gh}
                  onChange={(e) => setGh(e.target.checked)}
                />
                Read a commit
              </label>
              {gh && (
                <>
                  {local && config.github && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={priv}
                        onChange={(e) => setPriv(e.target.checked)}
                      />
                      Use the configured private repository token
                    </label>
                  )}
                  <label>
                    Repository
                    <input
                      value={repo}
                      onChange={(e) => setRepo(e.target.value)}
                      placeholder="owner/repository"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <label>
                    Branch, tag or commit
                    <input
                      value={ref}
                      onChange={(e) => setRef(e.target.value)}
                      placeholder="HEAD"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <small>
                    {priv
                      ? "Restricted to the repository approved at startup."
                      : "Public access sends the repository and ref to api.github.com."}{" "}
                    Checks SQL join and filter edits. Raw patches are discarded.
                  </small>
                </>
              )}
            </section>
            <section className="panel">
              <div className="actions">
                <Database />
                <h2>dbt</h2>
              </div>
              {config.core || config.cloud ? (
                <label>
                  Artifact source
                  <select value={dbt} onChange={(e) => setDbt(e.target.value)}>
                    <option value="">Off</option>
                    {config.core && (
                      <option value="core">dbt Core · target directory</option>
                    )}
                    {config.cloud && (
                      <option value="cloud">dbt Cloud · run artifacts</option>
                    )}
                  </select>
                </label>
              ) : (
                <p>
                  Configure a target directory or a Cloud account in the local
                  app.
                </p>
              )}
              {dbt === "core" && !local && (
                <button
                  onClick={async () => {
                    try {
                      setDir(await pick.call(window, { mode: "read" }));
                      setError("");
                    } catch {
                      setError(
                        "Folder access cancelled or unavailable. Use the local app if needed.",
                      );
                    }
                  }}
                >
                  {dir ? "Change target folder" : "Choose target folder"}
                </button>
              )}
              {dbt === "cloud" && (
                <label>
                  dbt Cloud run ID
                  <input
                    inputMode="numeric"
                    value={runId}
                    onChange={(e) => setRunId(e.target.value)}
                    autoComplete="off"
                  />
                </label>
              )}
              <p>
                Reads manifest.json and run_results.json from the same
                invocation. Refresh after a completed run.
              </p>
            </section>
            <section className="panel">
              <div className="actions">
                <Activity />
                <h2>Airflow</h2>
              </div>
              {config.airflow ? (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={af}
                      onChange={(e) => setAf(e.target.checked)}
                    />
                    Read task instances
                  </label>
                  {af && (
                    <>
                      <div className="fields">
                        <label>
                          DAG ID
                          <input
                            value={dag}
                            onChange={(e) => setDag(e.target.value)}
                            autoComplete="off"
                          />
                        </label>
                        <label>
                          DAG run ID
                          <input
                            value={id}
                            onChange={(e) => setId(e.target.value)}
                            autoComplete="off"
                          />
                        </label>
                      </div>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={logs}
                          onChange={(e) => setLogs(e.target.checked)}
                        />
                        Inspect up to five failed task logs locally
                      </label>
                    </>
                  )}
                </>
              ) : (
                <p>
                  Set the Airflow address and read-only access in the local app.
                  Supports API v1 and v2.
                </p>
              )}
            </section>
          </fieldset>
        </div>
        <aside>
          <section className="panel">
            <div className="label">Sources to read</div>
            <h2>{[gh, !!dbt, af].filter(Boolean).length} selected</h2>
            <p>
              Review one snapshot. No automatic polling, retries or production
              changes.
            </p>
            <button
              className="primary"
              onClick={collect}
              disabled={busy || !(gh || dbt || af)}
            >
              Fetch and investigate <ArrowRight />
            </button>
            {actions}
          </section>
          <section className="panel">
            <div className="actions">
              <ShieldCheck />
              <b>{local ? "Local configuration" : "Connect private sources"}</b>
            </div>
            {local ? (
              <>
                {Object.entries(config).map(([k, v]) => (
                  <div className="line spread" key={k}>
                    {
                      (
                        {
                          core: "dbt Core",
                          cloud: "dbt Cloud",
                          airflow: "Airflow",
                          github: "Private GitHub",
                        } as Record<string, string>
                      )[k]
                    }
                    <small>{v ? "Configured" : "Off"}</small>
                  </div>
                ))}
                <p>
                  Configuration shows available settings. Fetch to verify
                  access.
                </p>
              </>
            ) : (
              <>
                <p>
                  1.{" "}
                  <a href={downloadBase + "incident-cli.zip"}>
                    Download the CLI
                  </a>{" "}
                  and unzip it.
                </p>
                <p>
                  2. Set the{" "}
                  <a href={help} target="_blank" rel="noreferrer">
                    environment variables
                  </a>{" "}
                  for your providers.
                </p>
                <p>
                  3. Run this with Node 24 and open the local link it prints.
                </p>
                <pre>node incident.cjs serve</pre>
              </>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
