import React, { useState as use, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  FileUp,
  Terminal,
  ShieldCheck,
  Sun,
  Moon,
  Check,
  GitBranch,
  Database,
  Layers,
  Eye,
  RefreshCcw,
  Search,
  Download,
  ChevronRight,
  AlertTriangle,
  Copy,
  FlaskConical,
  Activity,
  Clock3,
  ArrowLeft,
} from "lucide-react";
import { sample, exercise, exercises, variants } from "./demo.ts";
import { analyze, type Report, handoff, recovery, summary } from "./engine.ts";
import { table, type Plan, type Pack, amount, percent } from "./replay.ts";
import { sanitized, importCase } from "./share.ts";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import { Connections, local, downloadBase } from "./connect.tsx";
import "./style.css";
declare const BUNDLED_ENGINE: string;
const workerPath = URL.createObjectURL(
  new Blob([BUNDLED_ENGINE], { type: "text/javascript" }),
);
const repo =
    "https://github.com/shafics/data-engineering-incident-investigator",
  base = downloadBase;
const money = (s: string | undefined | null, r: Report) =>
  amount(s, r.proof?.unit);
const btnNames = ["Finding", "Evidence", "Impact", "Recovery", "Handoff"];
function save(name: string, data: unknown) {
  const blob = new Blob(
    [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
    { type: "text/plain;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function Landing({
  connect,
  demo,
  open,
  paste,
  practice,
}: {
  connect: () => void;
  demo: () => void;
  open: () => void;
  paste: () => void;
  practice: (i: number) => void;
}) {
  return (
    <>
      <section className="intro">
        <article>
          <div className="label">
            <span className="pulse" /> Data engineering · Incident lab
          </div>
          <h1>
            Every job passed.
            <br />
            Why is revenue
            <br />
            <em>down 18%?</em>
          </h1>
          <p className="sub">
            Trace the discrepancy to the rows behind it. Compare two queries,
            challenge the explanation and leave with a test that catches it next
            time.
          </p>
          <div className="actions">
            <button className="primary" onClick={demo}>
              Investigate the example <ArrowRight />
            </button>
            <button onClick={open}>
              <FileUp />
              Open my files
            </button>
          </div>
          <button className="bare" onClick={paste}>
            <Terminal />
            Paste a redacted error <ChevronRight />
          </button>
        </article>
        <article className="instrument">
          <div className="spread">
            <span className="label">Fictional incident</span>
            <span className="tag darktag">INC · 015</span>
          </div>
          <div className="pipeline">
            {["Airflow", "dbt", "Dashboard"].map((x) => (
              <span key={x}>
                <i>
                  <Check />
                </i>
                {x}
              </span>
            ))}
          </div>
          <div className="spread">
            <div>
              <small>Reported revenue</small>
              <strong className="figure">$820,000</strong>
            </div>
            <span className="delta">−18%</span>
          </div>
          <div
            className="chart"
            role="img"
            aria-label="One million dollars expected. Eight hundred twenty thousand reported. A gap of one hundred eighty thousand dollars."
          >
            <div className="spread">
              <span>Reference</span>
              <b>$1,000,000</b>
            </div>
            <div className="bar"></div>
            <div className="spread">
              <span>Reported</span>
              <b>$820,000</b>
            </div>
            <div className="bar changed"></div>
          </div>
          <div className="spread end">
            <span className="label">Difference to explain</span>
            <strong>$180,000</strong>
          </div>
        </article>
      </section>
      <section className="connect-banner spread">
        <div>
          <div className="label">New in v1.1 · Read only</div>
          <b>GitHub, dbt and Airflow</b>
          <div>Collect fresh evidence and refresh it after a fix.</div>
        </div>
        <button className="primary" onClick={connect}>
          <GitBranch />
          Connect live sources
        </button>
      </section>
      <section className="row privacy">
        <ShieldCheck />
        <b>Runs in this browser</b>
        <span>Demo and file analysis need no account or API key.</span>
        <a href={repo + "/releases/latest"}>
          Offline download <ArrowUpRight />
        </a>
      </section>
      <div className="spread">
        <h2>Practice on call</h2>
        <span className="label">3 guided cases</span>
      </div>
      <div className="cards">
        {exercises.map((x, i) => (
          <button key={i} onClick={() => practice(i)}>
            <span className="label">
              0{i + 1} · {["SQL", "Spark", "Incremental"][i]}
            </span>
            <b>{x.title}</b>
            <ArrowUpRight />
          </button>
        ))}
      </div>
    </>
  );
}
function Intake({
  go,
  initial,
}: {
  go: (files: Pack["files"]) => void;
  initial: string;
}) {
  const [text, T] = use(""),
    [note, N] = use(""),
    [items, I] = use<Pack["files"]>([]),
    [sym, S] = use(""),
    [busy, B] = use(false);
  async function select(list: File[]) {
    B(true);
    N("");
    try {
      if (
        list.length + items.length > 32 ||
        list.reduce((n, x) => n + x.size, 0) > 10000000 ||
        list.some(
          (f) =>
            f.size > 3500000 ||
            !/\.(jsonl?|txt|log|sql|diff|patch|csv)$/i.test(f.name),
        )
      )
        throw Error();
      const a = [
        ...items,
        ...(await Promise.all(
          list.map(async (f) => ({
            name: f.name,
            text: new TextDecoder("utf-8", { fatal: true }).decode(
              await f.arrayBuffer(),
            ),
          })),
        )),
      ];
      if (
        a.reduce((s, x) => s + x.text.length, 0) > 8000000 ||
        new Set(a.map((z) => z.name)).size !== a.length
      )
        throw Error();
      I(a);
    } catch {
      N(
        "Choose distinct UTF-8 files. Limits are 32 files, 3 MB per file and 8 MB combined. No archives.",
      );
    } finally {
      B(false);
    }
  }
  return (
    <div className="narrow">
      <span className="label">Private workspace</span>
      <h1>What changed?</h1>
      <p>
        Use authorized, redacted exports. Files stay in memory until you clear
        or leave. Keep internal records on an approved device. Hosts receive
        ordinary page requests. For sensitive work, use the offline download.
      </p>
      <label>
        Symptom or first error (optional)
        <input
          value={sym}
          maxLength={260}
          onChange={(e) => S(e.target.value)}
          placeholder="e.g. Task failed after a schema change"
        />
      </label>
      <label className="upload">
        <FileUp />
        Choose local evidence
        <input
          type="file"
          multiple
          accept=".json,.log,.txt,.csv,.sql,.jsonl,.diff,.patch"
          onChange={(e) => {
            select([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
          disabled={busy}
        />
      </label>
      <small>
        dbt artifacts, scheduler logs, SQL or diffs, query JSON, Spark
        summaries, CSV pairs or one portable case.{" "}
        <a
          target="_blank"
          rel="noreferrer"
          href={repo + "/blob/main/docs/adapters.md"}
        >
          Format guide
        </a>
      </small>
      {items.map((f, i) => (
        <div key={i} className="spread item">
          <span>
            File {i + 1} · {f.name.split(".").at(-1)} · {f.text.length}{" "}
            characters
          </span>
          <button onClick={() => I(items.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <label>
        Paste a redacted error
        <textarea
          value={text}
          autoFocus={initial === "paste"}
          onChange={(e) => T(e.target.value)}
          maxLength={100000}
          placeholder="Paste a log excerpt here. Remove secrets and identifiers first."
        />
      </label>
      <details>
        <summary>Optional context and time window</summary>
        <p>
          These notes stay here for reference. Use a mapped comparison for
          numerical analysis.
        </p>
        {[
          "Expected, observed and units",
          "Time zone and target interval",
          "Last good run and first bad run",
        ].map((t) => (
          <label key={t}>
            {t}
            <input maxLength={250} />
          </label>
        ))}
      </details>
      {note && <p role="alert">{note}</p>}
      <button
        className="primary"
        disabled={busy || (!items.length && !text.trim() && !sym.trim())}
        onClick={() =>
          go([
            ...items,
            ...(text.trim() || sym.trim()
              ? [
                  {
                    name: "pasted-evidence.log",
                    text: [sym, text].filter(Boolean).join("\n"),
                  },
                ]
              : []),
          ])
        }
      >
        Analyze locally <ArrowRight />
      </button>
    </div>
  );
}
function Mapping({ pack, apply }: { pack: Pack; apply: (p: Pack) => void }) {
  const csv = pack.files.filter((f) => /\.csv$/i.test(f.name));
  const [facts, F] = use(csv[0]?.name),
    [dim, D] = use(csv[1]?.name);
  const [err, E] = use("");
  if (csv.length < 2)
    return (
      <p>
        Add two CSV files to a new investigation to compare joins. Use one fact
        table and one lookup table.
      </p>
    );
  let fc: string[] = [],
    dc: string[] = [];
  try {
    fc = table(csv.find((f) => f.name === facts)!.text).cols;
    dc = table(csv.find((f) => f.name === dim)!.text).cols;
  } catch {
    return <p>Check CSV headers and row lengths before mapping.</p>;
  }
  const sel = (k: string, label: string, options: string[], v?: string) => (
    <label>
      {label}
      <select name={k} defaultValue={v} required>
        {options.map((x) => (
          <option key={x} value={x}>
            {x || "None"}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <details className="mapping" open={!pack.plan}>
      <summary>Compare two joins · Map my columns</summary>
      <p>
        Column names below come from the selected files. Choose one snapshot and
        the same filters for both joins. Empty CSV fields and \N are null. Enter
        money in integer cents.
      </p>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          const data = new FormData(ev.currentTarget),
            v = (k: string) => String(data.get(k) || "");
          if (facts === dim || !v("confirmed")) {
            E("Select two different files and confirm the mapping.");
            return;
          }
          const filters: Plan["filters"] = [];
          for (let i = 0; i < 3; i++) {
            if (v("field" + i))
              filters.push({
                column: v("field" + i),
                op: v("op" + i) as "=",
                value: v("value" + i),
              });
          }
          apply({
            ...pack,
            plan: {
              facts,
              dimension: dim,
              measure: v("measure"),
              id: v("id"),
              key: v("key"),
              lookup: v("lookup"),
              before: v("before") as "left",
              after: v("after") as "inner",
              scope: v("scope") as "sample",
              observed: v("observed") || undefined,
              contract: !!v("contract"),
              unit: v("unit") as "units",
              group: v("group") || undefined,
              filters,
            },
          });
        }}
      >
        <div className="fields">
          {[facts, dim].map((value, i) => (
            <label key={i}>
              {i ? "Lookup file" : "Fact file"}
              <select
                value={value}
                onChange={(e) => (i ? D(e.target.value) : F(e.target.value))}
              >
                {csv.map((f, j) => (
                  <option key={j} value={f.name}>
                    CSV {j + 1} · {f.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="fields" key={facts + ":" + dim}>
          {sel("id", "Unique row ID", fc)}
          {sel(
            "measure",
            "Sum column",
            fc,
            fc.find((x) => /amount/i.test(x)),
          )}
          {sel(
            "key",
            "Fact join key",
            fc,
            fc.find((x) => dc.includes(x)),
          )}
          {sel(
            "lookup",
            "Lookup join key",
            dc,
            dc.find((x) => fc.includes(x)),
          )}
          {sel("before", "Reference join", ["left", "inner"])}
          {sel("after", "Changed join", ["inner", "left"])}
          {sel("unit", "Units", ["USD cents", "units"])}
          {sel("scope", "Coverage", ["sample", "full"])}
          <label>
            Observed total (optional)
            <input name="observed" pattern="-?[0-9]{1,35}" />
          </label>
          <label>
            Group by
            <select name="group">
              {["", ...fc].map((x) => (
                <option value={x} key={x}>
                  {x || "None"}
                </option>
              ))}
            </select>
          </label>
        </div>
        {[0, 1, 2].map((i) => (
          <div className="fields" key={i}>
            <label>
              Filter {i + 1}
              <select name={"field" + i}>
                {["", ...fc].map((x) => (
                  <option value={x} key={x}>
                    {x || "None"}
                  </option>
                ))}
              </select>
            </label>
            {sel("op" + i, "Operator", ["=", ">=", "<"])}
            <label>
              Value or ISO day
              <input name={"value" + i} />
            </label>
          </div>
        ))}
        <label className="check">
          <input name="contract" type="checkbox" />
          All eligible facts should count once, including unmapped keys.
        </label>
        <label className="check">
          <input required name="confirmed" type="checkbox" />I verified the
          grain, filters and shared snapshot.
        </label>
        {err && <p role="alert">{err}</p>}
        <button className="primary">Run comparison</button>
      </form>
    </details>
  );
}

function Proof({ r }: { r: Report }) {
  const p = r.proof;
  if (!p) return null;
  const a = p.a,
    b = p.b;
  return (
    <section className="panel">
      <div className="spread">
        <h2>Same snapshot, two joins</h2>
        <span className="tag">{percent(p.change, a.total)}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>Measure</th>
            <th>Reference</th>
            <th>Changed</th>
          </tr>
        </thead>
        <tbody>
          {[
            ["Sum", money(a.total, r), money(b.total, r)],
            ["Rows", a.count, b.count],
            ["Distinct IDs", a.distinct, b.distinct],
            ["Extra join rows", a.extra, b.extra],
            ["Repeated input IDs", a.duplicateIds, b.duplicateIds],
          ].map((x) => (
            <tr key={x[0]}>
              {x.map((s, i) => (
                <td key={i}>{s}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {b.groups.length > 1 && (
        <details>
          <summary>Changed output by group · {b.groups.length}</summary>
          <table>
            <thead>
              <tr>
                <th>Group</th>
                <th>Sum</th>
                <th>Rows</th>
                <th>IDs</th>
              </tr>
            </thead>
            <tbody>
              {b.groups.map((g) => (
                <tr key={g.group}>
                  <td>{g.group}</td>
                  <td>{money(g.total, r)}</td>
                  <td>{g.count}</td>
                  <td>{g.distinct}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <h3>Unmatched facts</h3>
      <p>
        These groups are disjoint. A left join retains both and an inner join
        drops them.
      </p>
      {[
        [a.nullCount, "Null join key", a.nulls],
        [a.unknownCount, "No lookup match", a.unmapped],
      ].map(([n, label, s]) => (
        <div className="spread line" key={label}>
          <span>
            {label} · {n} rows
          </span>
          <b>{money(String(s), r)}</b>
        </div>
      ))}
      <div className="spread line">
        <b>Replayed change</b>
        <b>{money(p.change, r)}</b>
      </div>
      <div className="spread line">
        <span>Observed change vs reference</span>
        <b>{money(p.observed, r)}</b>
      </div>
      <div className="spread line">
        <span>Unexplained residual</span>
        <b>{money(p.residual, r)}</b>
      </div>
      {p.grain && (
        <p className="warn">
          Duplicate keys can inflate both totals even when their difference is
          right. Withhold the fix.
        </p>
      )}
      {p.grid && (
        <details open>
          <summary>Input and logic changes</summary>
          <p>
            Old inputs · old logic {money(p.grid.oldOld, r)} · new logic{" "}
            {money(p.grid.oldNew, r)}
          </p>
          <p>
            New inputs · old logic {money(p.grid.newOld, r)} · new logic{" "}
            {money(p.grid.newNew, r)}
          </p>
          <p>Interaction {money(p.grid.interaction, r)}</p>
        </details>
      )}
      {b.groups.length > 1 && (
        <details>
          <summary>Changed result by group</summary>
          {b.groups.map((g) => (
            <p key={g.group}>
              Group {g.group} · {g.count} rows · {g.distinct} IDs ·{" "}
              {money(g.total, r)}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
function Share({ r, c }: { r: Report; c: Pack }) {
  const [mode, M] = use("engineer"),
    [msg, S] = use(""),
    [bundle, B] = use<Pack | null>(null);
  const note = handoff(r, mode);
  return (
    <div className="panel">
      <h2>Hand off the investigation</h2>
      <p>
        Review before copying. Amounts and internal details may be sensitive.
        Clipboard and downloads can persist outside this tab.
      </p>
      <label>
        Audience
        <select
          value={mode}
          onChange={(e) => {
            M(e.target.value);
            S("");
          }}
        >
          <option value="engineer">On-call engineer</option>
          <option value="stakeholder">Stakeholder</option>
          <option value="postmortem">Blameless postmortem</option>
        </select>
      </label>
      <pre>{note}</pre>
      <div className="actions">
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(note);
              S("Copied");
            } catch {
              S("Select the text to copy it.");
            }
          }}
        >
          <Copy />
          Copy draft
        </button>
        <button onClick={() => save("incident.md", note)}>Markdown</button>
        <button
          onClick={() =>
            save("summary.json", {
              version: 1,
              summary: summary(r),
              findings: r.insights,
              recovery: recovery(r),
              proof: r.proof,
            })
          }
        >
          Summary JSON
        </button>
        <button onClick={() => window.print()}>Print</button>
      </div>
      {r.proof && !r.cutoff && (
        <details>
          <summary>Share a minimized replay</summary>
          <p>
            Only for approved data. Preserves exact amounts and join patterns.
            IDs become local aliases. Names, original logs, dates, observed
            totals and deployment records are omitted. This reproduces the
            mechanism only.
          </p>
          <button
            onClick={() => {
              try {
                B(sanitized(c));
              } catch {
                S("Use a single snapshot pair with a valid mapping.");
              }
            }}
          >
            Preview replay
          </button>
          {bundle && (
            <>
              <pre>{JSON.stringify(bundle, null, 2)}</pre>
              <button onClick={() => save("replay.json", bundle)}>
                Download approved replay
              </button>
            </>
          )}
        </details>
      )}
      <p role="status">{msg}</p>
    </div>
  );
}
function Desk({
  pack: c,
  r,
  demo,
  variant,
  run,
  select,
  time,
}: {
  pack: Pack;
  r: Report;
  demo: boolean;
  variant: number;
  run: (p: Pack, t?: string) => void;
  select: (i: number) => void;
  time: string;
}) {
  const [tab, T] = use(0),
    [show, Z] = use(false),
    [challenge, Q] = use(false),
    [ref, R] = use(""),
    [raw, H] = use(false);
  const lead = r.insights[0],
    proof = r.proof,
    p = c.plan;
  const ordered = c.files
    .filter((f) => !time || (f.at && Date.parse(f.at) <= Date.parse(time)))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const times = [
    ...new Set(c.files.map((f) => f.at).filter((s): s is string => !!s)),
  ].sort((a, b) => Date.parse(a) - Date.parse(b));
  const row = r.facts.find((f) => f.ref === ref),
    src = row
      ? ordered[r.hashes.findIndex((h) => h.id === row.file)]
      : undefined;
  function inspect(id: string) {
    R(id);
    H(false);
    T(1);
  }
  const ids = (arr: string[]) =>
    arr.slice(0, 9).map((id) => (
      <button key={id} className="source" onClick={() => inspect(id)}>
        {r.facts.find((f) => f.ref === id)?.kind} · {id.slice(1, 6)}{" "}
        <ArrowUpRight />
      </button>
    ));
  const sections = [...new Set(r.facts.map((f) => f.kind))];
  return (
    <>
      <div className="spread">
        <span className="label">
          {demo ? "Fictional incident · Replay lab" : "Local investigation"} ·{" "}
          {r.inputs} files · {r.skipped} unrecognized
        </span>
        <button className="bare" onClick={() => T(4)}>
          Prepare handoff <ArrowRight />
        </button>
      </div>
      {demo && (
        <section className="toolbar">
          <label>
            Experiment
            <select value={variant} onChange={(e) => select(+e.target.value)}>
              {variants.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => select(0)}>
            <RefreshCcw />
            Reset
          </button>
        </section>
      )}
      {times.length > 0 &&
        !c.files.some((f) =>
          [
            "github-commit.json",
            "dbt-source.json",
            "airflow-tasks.json",
          ].includes(f.name),
        ) && (
          <label className="time">
            Evidence available by
            <select value={time} onChange={(e) => run(c, e.target.value)}>
              <option value="">All evidence</option>
              {times.map((t) => (
                <option key={t} value={t}>
                  {new Date(t)
                    .toISOString()
                    .replace(".000Z", " UTC")
                    .replace("T", " ")}
                </option>
              ))}
            </select>
          </label>
        )}
      {demo && variant !== 0 && (
        <p className="warn">
          Simulation · The source report stays fixed while the replay changes.
        </p>
      )}
      <nav aria-label="Report">
        {btnNames.map((x, i) => (
          <button aria-pressed={tab === i} key={i} onClick={() => T(i)}>
            {x}
          </button>
        ))}
      </nav>
      <div className="desk">
        <main>
          {tab === 0 && (
            <>
              <section className="panel focus">
                <div className="label">{lead.confidence}</div>
                <h1>{lead.title}</h1>
                <p>{lead.why}</p>
                {r.conflict && (
                  <p className="warn">
                    Resolve conflicting evidence before acting on this signal.
                  </p>
                )}
                <div className="tip">
                  <b>Next check</b>
                  <p>{lead.check}</p>
                </div>
                <div className="actions">
                  {proof && (
                    <button
                      className="primary"
                      onClick={() => Z(!show)}
                      aria-expanded={show}
                    >
                      <FlaskConical />
                      {show ? "Hide calculation" : "Prove it"}
                    </button>
                  )}
                  <button
                    onClick={() => Q(!challenge)}
                    aria-expanded={challenge}
                  >
                    Challenge this
                  </button>
                  <button onClick={() => T(1)}>What changed?</button>
                </div>
                {challenge && (
                  <div className="warn">
                    <b>What could change the answer?</b>
                    <p>{lead.alternative}</p>
                    <p>
                      {proof
                        ? "Check that both runs use the same rows, grain, cutoff and approved definition. A duplicate lookup can inflate both sums."
                        : "Compare a successful run under the same conditions. One message rarely proves causality."}
                    </p>
                  </div>
                )}
                <div className="actions">{ids(lead.refs)}</div>
              </section>
              {show && <Proof r={r} />}
              {r.insights.slice(1).map((h) => (
                <section className="panel" key={h.code}>
                  <small>{h.confidence}</small>
                  <h3>{h.title}</h3>
                  <p>{h.why}</p>
                  <p>{h.check}</p>
                  <p>Alternative · {h.alternative}</p>
                  <div className="actions">{ids(h.refs)}</div>
                </section>
              ))}
              {!demo && <Mapping pack={c} apply={run} />}
              <section className="panel">
                <h3>Follow the evidence</h3>
                <div className="path">
                  {sections.map((n) => (
                    <button
                      key={n}
                      onClick={() =>
                        inspect(r.facts.find((f) => f.kind === n)!.ref)
                      }
                    >
                      {n}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
                <small>
                  By artifact type. Open Impact for dependency paths.
                </small>
              </section>
            </>
          )}
          {tab === 1 && (
            <section className="panel">
              <h2>Evidence timeline</h2>
              <p>
                Ordered by observation time. Untimed records have no inferred
                sequence. IDs mask file names.
              </p>
              {p && (
                <div className="tip">
                  <b>Mapped join comparison</b>
                  <pre>
                    − {p.before.toUpperCase()} JOIN{"\n"}+{" "}
                    {p.after.toUpperCase()} JOIN
                  </pre>
                  {p.filters.length} filters · {p.scope} · {p.unit}
                </div>
              )}
              {row && src && (
                <section className="peek">
                  <h3>
                    {row.kind} · {row.where}
                  </h3>
                  <p>{row.note}</p>
                  <p>
                    File fingerprint ·{" "}
                    {r.hashes.find((h) => h.id === row.file)?.hash.slice(0, 16)}
                  </p>
                  {time ? (
                    <p>
                      Local source is hidden in time view to keep later events
                      out. Switch to all evidence to inspect the full file.
                    </p>
                  ) : (
                    <button onClick={() => H(!raw)}>
                      {raw ? "Hide source" : "Reveal local source"}
                    </button>
                  )}
                  {raw && (
                    <>
                      <p>
                        Private view · unmasked source. Avoid screen sharing.
                      </p>
                      <pre>
                        {src.name}
                        {"\n"}
                        {src.text}
                      </pre>
                    </>
                  )}
                </section>
              )}
              {r.facts.length > 100 && (
                <small>
                  Showing the first 100 events. Use the CLI report for all
                  observations.
                </small>
              )}
              {r.facts.slice(0, 100).map((f, i) => (
                <button
                  className="evidence"
                  key={i}
                  onClick={() => {
                    inspect(f.ref);
                    window.scrollTo(0, 0);
                  }}
                >
                  <span>
                    {f.at
                      ? f.at.slice(0, 19).replace("T", " ") + "Z"
                      : "Undated"}{" "}
                    · {f.ref.slice(1, 6)}
                  </span>
                  <b>{f.kind}</b>
                  <span>{f.note}</span>
                </button>
              ))}
            </section>
          )}
          {tab === 2 && (
            <>
              <section className="panel">
                <h2>Downstream impact</h2>
                <p>{summary(r)}</p>
                <p>
                  {r.complete
                    ? "The supplied report differs from the approved reference. This does not establish economic loss."
                    : "Impacted totals remain unverified."}
                </p>
                <b>{r.possible.length} potentially connected nodes</b>
                <p>
                  {r.control
                    ? "The control measurement matches its reference."
                    : "No verified control supplied."}
                </p>
                {r.links.map((l, i) => (
                  <div className="line spread" key={i}>
                    <span>
                      {l.from} → {l.to}
                    </span>
                    <small>{l.kind}</small>
                  </div>
                ))}
                <p>
                  Coverage beyond supplied edges is unknown. Validate affected
                  partitions with the owner.
                </p>
              </section>
              <Proof r={r} />
            </>
          )}
          {tab === 3 && (
            <section className="panel">
              <h2>Recovery plan</h2>
              <p>
                Review only. No jobs, writes or external messages are triggered.
              </p>
              {recovery(r).map((s, i) => (
                <label key={i} className="check step">
                  <input type="checkbox" />
                  {s}
                </label>
              ))}
              {proof && (
                <>
                  <h3>Regression invariant</h3>
                  <pre>
                    {
                      "eligible rows = output rows = distinct IDs\nsum(eligible measure) = sum(output measure)\nmax(lookup matches per key) ≤ 1"
                    }
                  </pre>
                  <p>
                    {proof.grain
                      ? "Resolve multiplicity before proposing a join change."
                      : p?.contract && lead.code === "loss"
                        ? "Candidate in staging · replace INNER JOIN with LEFT JOIN and retain unknown keys. Test the dimension for duplicates first."
                        : "Confirm the inclusion policy before changing logic."}
                  </p>
                  <button
                    onClick={() =>
                      save("invariant.json", {
                        version: 1,
                        checks: ["unique", "coverage", "sum"],
                      })
                    }
                  >
                    Download checks
                  </button>
                  <p>
                    Test a new case locally with the CLI after restoring
                    coverage.
                  </p>
                  <code>
                    incident verify --case case.json --checks invariant.json
                  </code>
                </>
              )}
            </section>
          )}
          {tab === 4 && <Share r={r} c={c} />}
        </main>
        <aside>
          <section className="instrument">
            <div className="label">
              {proof ? "Replayed difference" : "Investigation status"}
            </div>
            <strong className="figure">
              {proof ? money(proof.change, r) : "Open"}
            </strong>
            {proof && (
              <>
                {[
                  ["Reference", proof.a.total],
                  ["Changed", proof.b.total],
                  ["Residual", proof.residual],
                ].map(([s, v]) => (
                  <div className="spread line" key={s}>
                    <span>{s}</span>
                    <b>{money(v, r)}</b>
                  </div>
                ))}
                <p>
                  {r.complete
                    ? "The replay explains the reported gap."
                    : "Review assumptions and missing evidence."}
                </p>
              </>
            )}
            <div className="line">
              {r.bound
                ? "Query and deployment linked"
                : "Deployment unverified"}
            </div>
            <small>
              Parser {r.parser} · {r.facts.length} observations
            </small>
          </section>
          {r.warnings.map((s) => (
            <p className="warn" key={s}>
              {s}
            </p>
          ))}
          <p>
            <ShieldCheck /> Processed on this device. Leaving clears this
            workspace.
          </p>
        </aside>
      </div>
    </>
  );
}

function App() {
  const [connected, C] = use(false);
  const [mode, M] = use("home"),
    [dark, D] = use(false),
    [state, S] = use<{ pack: Pack; report: Report } | null>(null),
    [demo, V] = use(false),
    [variant, X] = use(0),
    [quiz, A] = use(0),
    [ans, Y] = use(-1),
    [hint, H] = use(false),
    [error, E] = use(false);
  const engine = useRef<Worker | null>(null),
    timer = useRef<number>(0);
  function stop() {
    engine.current?.terminate();
    engine.current = null;
    clearTimeout(timer.current);
  }
  function reset() {
    C(false);
    stop();
    S(null);
    V(false);
    X(0);
    M("home");
    E(false);
    Y(-1);
    H(false);
    history.replaceState(null, "", location.pathname);
    window.scrollTo(0, 0);
  }
  function start(req: { pack?: Pack; files?: Pack["files"]; time?: string }) {
    stop();
    M("loading");
    E(false);
    window.scrollTo(0, 0);
    const w = new Worker(workerPath);
    engine.current = w;
    function fail() {
      if (w !== engine.current) return;
      stop();
      E(true);
      M("home");
      S(null);
    }
    timer.current = window.setTimeout(fail, 16000);
    // Some embedded WebKit clients refuse even blob workers when disconnected.
    // Keep large workloads in the worker. Small inputs can use the identical interpreter in this tab.
    w.onerror = async (e) => {
      e.preventDefault();
      if (w !== engine.current) return;
      if (
        (req.pack?.files ?? req.files ?? []).reduce(
          (n, f) => n + f.text.length,
          0,
        ) > 120000
      ) {
        fail();
        return;
      }
      try {
        const pack = req.pack ?? importCase(req.files!);
        const report = await analyze(pack, req.time);
        if (w === engine.current) {
          stop();
          S({ pack, report });
          M("desk");
        }
      } catch {
        fail();
      }
    };
    w.onmessage = (e) => {
      if (w !== engine.current) return;
      if (e.data.error) fail();
      else {
        stop();
        S(e.data);
        M("desk");
      }
    };
    w.postMessage(req);
  }
  function select(i = 0) {
    V(true);
    X(i);
    history.replaceState(null, "", location.pathname + "#demo");
    start({ pack: sample(i) });
  }
  useEffect(() => {
    if (location.hash === "#demo") select();
    if (location.hash === "#connect") {
      C(true);
      M("live");
    }
    return stop;
  }, []);
  useEffect(() => {
    if (mode === "desk" && !demo) {
      const prevent = (e: BeforeUnloadEvent) => {
        e.preventDefault();
        e.returnValue = true;
      };
      window.addEventListener("beforeunload", prevent);
      return () => window.removeEventListener("beforeunload", prevent);
    }
  }, [mode, demo]);
  const q = exercises[quiz];
  return (
    <div className={dark ? "app night" : "app"}>
      <header>
        <div className="wrap spread">
          <div className="brand">
            <span className="logo">
              <Activity />
            </span>
            <div>
              DepthFirst<small>Incident Investigator</small>
            </div>
          </div>
          <div className="actions">
            <button
              className="bare"
              aria-label="Toggle theme"
              onClick={() => D(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {mode !== "home" ? (
              <button
                onClick={() => {
                  if (
                    demo ||
                    mode === "quiz" ||
                    mode === "loading" ||
                    confirm("Clear the investigation and unsaved work?")
                  )
                    reset();
                }}
              >
                Clear
              </button>
            ) : (
              <a
                className="github"
                href={repo}
                target="_blank"
                rel="noreferrer"
              >
                GitHub <ArrowUpRight />
              </a>
            )}
          </div>
        </div>
      </header>
      <div className="wrap body">
        {error && (
          <div role="alert" className="warn">
            Could not read this case. Use supported UTF-8 text, valid JSON or a
            smaller set of distinct files. No partial finding was retained.
          </div>
        )}
        {connected && (
          <Connections
            mode={mode}
            run={(pack) => {
              V(false);
              start({ pack });
            }}
            edit={() => {
              S(null);
              M("live");
              window.scrollTo(0, 0);
            }}
          />
        )}
        {mode === "home" && !connected && (
          <Landing
            connect={() => {
              C(true);
              M("live");
              history.replaceState(null, "", location.pathname + "#connect");
              window.scrollTo(0, 0);
            }}
            demo={() => select()}
            open={() => M("files")}
            paste={() => M("paste")}
            practice={(i) => {
              A(i);
              M("quiz");
              Y(-1);
              H(false);
              window.scrollTo(0, 0);
            }}
          />
        )}
        {mode === "quiz" && (
          <div className="narrow">
            <div className="label">Fictional incident · Practice</div>
            <h1>{q.title}</h1>
            <p>
              {
                [
                  "All runs succeeded. The report changed after a join edit.",
                  "One of five Spark tasks ran for 6.5 s. The median is 0.13 s.",
                  "The table contains 15,400 rows but only 15,000 distinct payment IDs.",
                ][quiz]
              }{" "}
              What would you check first?
            </p>
            {q.answers.map((a, i) => (
              <button className="evidence" key={i} onClick={() => Y(i)}>
                {a}
              </button>
            ))}
            <button className="bare" onClick={() => H(true)}>
              Hint
            </button>
            {hint && <p>{q.hint}</p>}
            {ans >= 0 && (
              <div role="status">
                <h3>
                  {ans === q.correct ? "Correct · 1 / 1" : "Try again · 0 / 1"}
                </h3>
                <p>{q.reason}</p>
                <button
                  onClick={() => {
                    if (!quiz) select();
                    else {
                      V(false);
                      start({ pack: exercise(quiz) });
                    }
                  }}
                >
                  Inspect the evidence
                </button>
              </div>
            )}
          </div>
        )}
        {["files", "paste"].includes(mode) && (
          <Intake
            initial={mode}
            go={(files) => {
              V(false);
              start({ files });
            }}
          />
        )}
        {mode === "loading" && (
          <div className="narrow" role="status">
            <h2>Checking local evidence…</h2>
            <button onClick={reset}>Cancel</button>
          </div>
        )}
        {mode === "desk" && state && (
          <Desk
            pack={state.pack}
            r={state.report}
            demo={demo}
            time={state.report.cutoff ?? ""}
            select={select}
            variant={variant}
            run={(pack, time) => start({ pack, time })}
          />
        )}
        <footer className="spread">
          <span>DepthFirst · v1.1.0</span>
          <a href={base + "incident-skill.zip"}>Agent skill</a>
          <a href={base + "incident-cli.zip"}>Local CLI</a>
          <a href={base + "example.json"} download>
            Example data
          </a>
          <a href={repo + "/blob/main/PRIVACY.md"}>Privacy</a>
          <a href={repo}>GitHub ↗</a>
        </footer>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
