import {
  type Pack,
  type Plan,
  amount,
  replay,
  validatePack,
  table,
} from "./replay.ts";
import { type Code, rules, patterns } from "./rules.ts";
export { validatePack };
export type Fact = {
  ref: string;
  file: string;
  where: string;
  kind: string;
  at: string;
  note: string;
};
type Link = {
  from: string;
  to: string;
  kind: "declared" | "observed" | "manual";
};
export function digestText(s: string) {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(s))
    .then((buf) =>
      Array.from(new Uint8Array(buf), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join(""),
    );
}
export function parseJSON(s: string) {
  const a = JSON.parse(s);
  let n = 0;
  function walk(x: any, d = 0) {
    if (++n > 220000 || d > 32) throw Error("Input too complex");
    if (x && typeof x === "object")
      for (const k of Object.keys(x)) {
        if (["__proto__", "constructor", "prototype"].includes(k))
          throw Error("Unsafe field");
        walk(x[k], d + 1);
      }
  }
  walk(a);
  return a;
}
export const sortText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sort = (a: Fact, b: Fact) =>
  sortText(a.at, b.at) || sortText(a.ref, b.ref);
const ptr = (s: string) => s.replaceAll("~", "~0").replaceAll("/", "~1");
function mappedSql(p: Plan) {
  if (!p.filters.every((a) => a.op === "=" && /^[\w -]+$/.test(a.value)))
    return "";
  return (
    "SELECT SUM(p." +
    p.measure +
    ") FROM " +
    p.facts.replace(/\.csv$/i, "") +
    " p " +
    p.after.toUpperCase() +
    " JOIN " +
    p.dimension.replace(/\.csv$/i, "") +
    " c ON p." +
    p.key +
    " = c." +
    p.lookup +
    (p.filters.length
      ? " WHERE " +
        p.filters
          .map((a) => "p." + a.column + " = '" + a.value + "'")
          .join(" AND ")
      : "")
  );
}
export async function analyze(input: unknown, cutoff?: string) {
  const all = validatePack(input);
  if (cutoff && !Number.isFinite(Date.parse(cutoff)))
    throw Error("Invalid cutoff");
  const files = all.files
    .filter((f) => !cutoff || (f.at && Date.parse(f.at) <= Date.parse(cutoff)))
    .sort((a, b) => sortText(a.name, b.name));
  const p = all.plan;
  const facts: Fact[] = [],
    warnings: string[] = [],
    links: Link[] = [],
    edges = new Set<string>(),
    nodes = new Map<string, string>();
  let limited = false;
  function warn(s: string) {
    if (!warnings.includes(s) && warnings.length < 30) warnings.push(s);
  }
  const env = new Set(files.map((f) => f.env).filter(Boolean)),
    inv = new Set<string>();
  let conflict = env.size > 1,
    trace = false;
  const alias = (id: string) => {
    if (!nodes.has(id)) nodes.set(id, "Asset " + (nodes.size + 1));
    return nodes.get(id)!;
  };
  function link(a: unknown, b: unknown, kind: Link["kind"]) {
    if (typeof a !== "string" || typeof b !== "string" || !a || !b) return;
    if (links.length >= 500) {
      warn("Graph display capped at 500 edges. Scope is partial.");
      return;
    }
    const from = alias(a),
      to = alias(b),
      key = [from, to, kind].join("/");
    if (!edges.has(key)) {
      edges.add(key);
      links.push({ from, to, kind });
    }
  }
  if (cutoff && files.length !== all.files.length)
    warn(
      "Later and undated artifacts excluded. Treat the time view as partial.",
    );
  const votes = new Map<
    Code,
    { score: number; refs: Set<string>; why: string }
  >();
  function vote(code: Code, ref: string, score: number, why: string) {
    const prior = votes.get(code);
    if (!prior) votes.set(code, { score, refs: new Set([ref]), why });
    else {
      prior.refs.add(ref);
      if (score > prior.score) {
        prior.score = score;
        prior.why = why;
      }
    }
  }
  const hashes = await Promise.all(
    files.map(async (f) => ({
      hash: await digestText(f.text),
      id: (await digestText(f.name)).slice(0, 12),
    })),
  );
  const parsed = new Map<string, any>(),
    dashboards: { ref: string; obj: any }[] = [],
    sourceRef = new Map<string, string>();
  const tries = new Map<
    string,
    {
      attempt: number;
      state: string;
      ref: string;
      diagnostic?: Code;
      message: string;
    }[]
  >();
  const sqlVersions: string[] = [];
  const recognized = new Set<string>();
  for (const [i, f] of files.entries()) {
    const { id } = hashes[i],
      raw = f.text.trim();
    const at = f.at ? new Date(f.at).toISOString() : "";
    function mark(kind: string, note: string, where = "/", when = at) {
      if (facts.length >= 4000) {
        limited = true;
        throw Error("Too many records");
      }
      const ref = "E" + id + "@" + where.slice(0, 180);
      facts.push({
        file: id,
        ref,
        at: when,
        kind,
        note,
        where: where.slice(0, 180),
      });
      if (!sourceRef.has(f.name)) sourceRef.set(f.name, ref);
      recognized.add(id);
      return ref;
    }
    function detect(msg: string, ref: string, score = 60) {
      for (const [code, rx] of patterns)
        if (rx.test(msg.slice(0, 3000))) {
          vote(
            code,
            ref,
            code === "failure" ? 10 : score,
            "A diagnostic message contains this signal. Verify it against the matching run.",
          );
          break;
        }
    }
    function json(o: any, path: string) {
      if (!o || typeof o !== "object" || Array.isArray(o)) return;
      const meta = o.metadata;
      if (o.incidentSource === "github") {
        if (
          ![o.files, o.sql, o.join, o.filter].every(
            (n) => Number.isSafeInteger(n) && n >= 0 && n <= 300,
          ) ||
          !/^[a-f0-9]{40}$/.test(o.sha)
        )
          throw Error();
        const ref = mark(
          "GitHub",
          "Commit " +
            o.sha.slice(0, 12) +
            " · " +
            o.files +
            " changed files · " +
            o.sql +
            " SQL · " +
            o.join +
            " join edits · " +
            o.filter +
            " filter edits",
          path,
        );
        if (o.join)
          vote(
            "change",
            ref,
            43,
            "A GitHub SQL patch removes LEFT JOIN and adds INNER JOIN. Match the deployed version and measure unmatched rows.",
          );
        if (o.filter)
          vote(
            "filter",
            ref,
            36,
            "The GitHub SQL patch edits a WHERE predicate. Compare both windows before attributing the discrepancy.",
          );
        return;
      }
      if (o.incidentSource === "dbt") {
        if (
          ![o.count, o.failed].every(
            (n) => Number.isSafeInteger(n) && n >= 0 && n <= 3600,
          )
        )
          throw Error();
        mark(
          "dbt artifacts",
          o.count +
            " results · " +
            o.failed +
            " failed" +
            (typeof o.commit === "string" && /^[a-f0-9]{40}$/.test(o.commit)
              ? " · commit " + o.commit.slice(0, 12)
              : ""),
          path,
        );
        return;
      }
      if (o.incidentSource === "collection") {
        mark("Collection", "Source scope or coverage needs review", path);
        warn(
          "Check source coverage, environment, commit and run alignment before attributing a cause.",
        );
        if (
          o.warnings?.some(
            (x: unknown) =>
              typeof x === "string" &&
              x.startsWith("GitHub and dbt Cloud commit SHAs differ"),
          )
        ) {
          conflict = true;
          warn(
            "GitHub and dbt Cloud commit SHAs differ. Deployment attribution withheld.",
          );
        }
        return;
      }
      if (meta?.invocation_id) inv.add(String(meta.invocation_id));
      if (o.nodes && meta?.dbt_schema_version) {
        if (!meta.dbt_schema_version.endsWith("/manifest/v12.json"))
          throw Error();
        for (const [name, node] of Object.entries<any>(o.nodes)) {
          mark(
            "dbt manifest",
            node.compiled_code ? "Node with compiled SQL" : "Declared node",
            "/nodes/" + alias(name),
          );
          for (const up of node.depends_on?.nodes || [])
            link(up, name, "declared");
        }
      } else if (Array.isArray(o.results) && meta?.dbt_schema_version) {
        if (
          !/\/(run-results\/v6|sources\/v[1-3]|freshness\/v1)\.json$/.test(
            meta.dbt_schema_version,
          )
        )
          throw Error();
        for (const [j, r] of o.results.entries()) {
          let failed = ["error", "fail", "runtime error"].includes(r.status);
          let ref = mark(
            "dbt run",
            (failed
              ? "Failed"
              : r.status === "success" || r.status === "pass"
                ? "Passed"
                : "Other status") +
              (Number.isFinite(r.execution_time)
                ? " · " + r.execution_time + " s"
                : ""),
            "/results/" + j,
          );
          if (failed) {
            detect(String(r.message), ref, 75);
            const code = patterns.find(([k]) => k === r.diagnostic)?.[0];
            if (code)
              vote(
                code,
                ref,
                75,
                "The dbt failure message matched this diagnostic. Review the selected run locally.",
              );
            vote(
              /^test\./.test(r.unique_id)
                ? "test"
                : /^source\./.test(r.unique_id)
                  ? "stale"
                  : "failure",
              ref,
              50,
              "A result has a failure status. Check the failing assertion or query.",
            );
          }
        }
      } else if (o.dag_id && o.task_id) {
        const state = String(o.state).toLowerCase(),
          attempt = Number(o.try_number) || 1;
        const duration =
          Number.isFinite(o.duration) && o.duration >= 0
            ? " · " + o.duration + " s"
            : "";
        const ref = mark(
          "Airflow",
          "Attempt " +
            attempt +
            duration +
            " · " +
            ([
              "failed",
              "success",
              "skipped",
              "upstream_failed",
              "up_for_retry",
              "running",
            ].includes(state)
              ? state
              : "other"),
          path,
        );
        let k = JSON.stringify([
          f.env,
          o.dag_id,
          o.run_id || o.logical_date || id,
          o.task_id,
          o.map_index ?? -1,
        ]);
        if (!tries.has(k)) tries.set(k, []);
        tries.get(k)!.push({
          state,
          attempt,
          ref,
          message: String(o.error ?? o.message),
          diagnostic: patterns.find(([code]) => code === o.diagnostic)?.[0],
        });
      } else if (o.queryId || o.query_id) {
        const failed = !!(
            o.failureInfo ||
            o.errorCode ||
            o.error ||
            o.state === "FAILED"
          ),
          stats = o.queryStats ?? o.stats ?? {};
        const size = (v: unknown) =>
          typeof v === "string" && /^[0-9.]+[kmgti]*b$/i.test(v)
            ? v
            : Number.isSafeInteger(v)
              ? String(v) + " B"
              : "unknown";
        const ref = mark(
          o.query_id || o.engine === "presto" ? "Presto" : "Query engine",
          (failed ? "Failure reported" : "Query recorded") +
            " · peak " +
            size(stats.peakUserMemoryReservation ?? stats.peakMemoryBytes) +
            " · input " +
            size(stats.processedInputDataSize ?? stats.processedBytes) +
            (o.outputStage ? " · stage tree present" : ""),
          path,
        );
        if (failed) {
          detect(
            [
              o.errorCode?.name,
              o.error?.errorName,
              o.failureInfo?.message,
              o.error?.message,
            ].join(" "),
            ref,
            85,
          );
          vote(
            "failure",
            ref,
            15,
            "The query reported an error. Collect its first failure message.",
          );
        }
      } else if (
        o.stageId != null ||
        o.Event?.startsWith("SparkListener") ||
        o.appId
      ) {
        const tasks = Object.values<any>(o.tasks || {}),
          times = tasks
            .map((t) => t.duration)
            .filter((n) => Number.isFinite(n) && n >= 0)
            .sort((a, b) => a - b);
        const max = times.at(-1),
          med = times[Math.floor(times.length / 2)];
        const ref = mark(
          "Spark",
          "Stage or event · " +
            (Number.isSafeInteger(o.numFailedTasks) && o.numFailedTasks >= 0
              ? o.numFailedTasks + " failed tasks · "
              : "") +
            times.length +
            " task durations" +
            (times.length
              ? " · median " + med + " ms · max " + max + " ms"
              : ""),
          path,
        );
        if (
          o.status === "FAILED" ||
          (o.Event === "SparkListenerStageCompleted" &&
            o["Stage Info"]?.["Failure Reason"])
        )
          vote(
            "failure",
            ref,
            20,
            "A stage attempt failed. Check later attempts before intervening.",
          );
        if (times.length >= 5 && med > 0 && max >= med * 5)
          vote(
            "skew",
            ref,
            55,
            "The longest of at least five tasks ran ≥5× the median. Compare bytes before attributing skew.",
          );
        if (
          o.diskBytesSpilled > 0 ||
          tasks.some((t) => t.taskMetrics?.diskBytesSpilled > 0) ||
          o["Task Metrics"]?.["Disk Bytes Spilled"] > 0
        )
          vote("spill", ref, 39, "Nonzero disk spill is a performance lead.");
        if (
          /executor lost/i.test(String(o["Removed Reason"])) ||
          (o.Event === "SparkListenerExecutorRemoved" &&
            /lost|failure/i.test(o["Removed Reason"]))
        )
          vote("executor", ref, 60, "An executor removal indicates failure.");
      } else if (o.eventType && o.job?.name) {
        mark("OpenLineage", "Run event with declared inputs or outputs", path);
        const key = (a: any) => a.namespace + "/" + a.name;
        for (const a of o.inputs || []) link(key(a), key(o.job), "observed");
        for (const a of o.outputs || []) link(key(o.job), key(a), "observed");
      } else if (o.metricQuery?.exploreName) {
        const ref = mark(
          "BI chart",
          "Metric definition · " +
            (o.observed != null
              ? "reported value available"
              : "no observed total"),
          path,
        );
        dashboards.push({ ref, obj: o });
        link(o.metricQuery.exploreName, id, "declared");
      } else if (o.measurement) {
        const ref = mark(
          "Measurement",
          "Operator-supplied aggregate check",
          path,
        );
        const num = (...keys: string[]) =>
          keys.every((k) => typeof o[k] === "number" && Number.isFinite(o[k]));
        const time = (s: string) =>
          typeof s === "string" && /(Z|[+-]\d\d:\d\d)$/.test(s)
            ? Date.parse(s)
            : NaN;
        const add = (code: Code, why: string) => vote(code, ref, 70, why);
        switch (o.measurement) {
          case "merge":
            if (
              o.uniqueRequired === true &&
              num("rows", "distinct") &&
              o.rows > o.distinct &&
              o.distinct >= 0
            )
              add(
                "merge",
                "Reported row count exceeds the distinct count at required unique grain.",
              );
            break;
          case "null-rate":
            if (
              num("rate", "upper") &&
              o.rate <= 1 &&
              o.upper >= 0 &&
              o.rate > o.upper
            )
              add(
                "nulls",
                "Reported null fraction exceeds the supplied threshold.",
              );
            break;
          case "partition":
            if (
              Array.isArray(o.required) &&
              Array.isArray(o.available) &&
              o.complete === true
            ) {
              const seen = new Set(o.available);
              if (o.required.some((x: string) => !seen.has(x)))
                add(
                  "partition",
                  "A required partition is absent from the complete inventory.",
                );
            }
            break;
          case "arrival":
            if (time(o.received) > time(o.deadline))
              add("late", "Receipt time exceeds the supplied cutoff.");
            break;
          case "refresh":
            if (time(o.published) < time(o.required))
              add(
                "dashboard",
                "Published snapshot precedes the required watermark.",
              );
            break;
          case "window":
            if (
              o.sameInterval === true &&
              time(o.oldStart) !== time(o.newStart) &&
              Number.isFinite(time(o.oldStart) + time(o.newStart))
            )
              add(
                "filter",
                "UTC bounds differ for a window declared comparable.",
              );
            break;
          case "schema": {
            const valid = (m: unknown) =>
              !!m &&
              typeof m === "object" &&
              !Array.isArray(m) &&
              Object.values(m).every((x) => typeof x === "string");
            if (o.sameAsset === true && valid(o.before) && valid(o.after)) {
              const removed = Object.keys(o.before).filter(
                (k) => !Object.hasOwn(o.after, k),
              ).length;
              const changed = Object.keys(o.before).filter(
                (k) => Object.hasOwn(o.after, k) && o.after[k] !== o.before[k],
              ).length;
              if (removed || changed)
                add(
                  "schema",
                  removed +
                    " columns removed and " +
                    changed +
                    " types changed. Confirm downstream dependencies.",
                );
            } else warn("Supply comparable schema maps for the same asset.");
            break;
          }
          case "dependency":
            link(o.from, o.to, "manual");
            break;
          default:
            warn("Unrecognized measurement. See the adapter guide.");
        }
      } else if (o.commit && o.sql)
        mark("Deployment", "Commit and statement recorded", path);
      else if (o.definition && o.grain)
        mark("Contract", "Definition and grain supplied", path);
      else if (o.error || o.message) {
        const ref = mark("Event", "Message found", path);
        detect(String(o.error || o.message), ref);
      } else warn("Unsupported object skipped. See the accepted formats.");
    }
    try {
      if (!raw) throw Error();
      if (/\.csv$/i.test(f.name)) {
        let t = table(f.text);
        mark(
          "CSV",
          t.rows.length + " records · " + t.cols.length + " fields",
          "records",
        );
      } else if (
        /\.json$/i.test(f.name) ||
        (/^[{]/.test(raw) && !f.name.endsWith(".jsonl") && !raw.includes("\n"))
      ) {
        let obj = parseJSON(raw);
        parsed.set(f.name, obj);
        if (Array.isArray(obj)) obj.forEach((o, j) => json(o, "/" + j));
        else json(obj, "/");
      } else if (/\.jsonl$/i.test(f.name)) {
        raw.split(/\r?\n/).forEach((s, j) => {
          if (s.trim()) json(parseJSON(s), "L" + (j + 1));
        });
      } else if (/\.(sql|diff|patch)$/i.test(f.name)) {
        sqlVersions.push(raw);
        const ref = mark("SQL", "Statement or patch · inert text", "L1");
        if (
          /^[-+].*\bwhere\b/im.test(raw) &&
          /^-.+\bwhere\b/im.test(raw) &&
          /^\+.+\bwhere\b/im.test(raw)
        )
          vote(
            "filter",
            ref,
            36,
            "The patch edits a predicate. Effect unverified.",
          );
      } else {
        let n = 0;
        const lines = f.text.split(/\r?\n/);
        if (lines.length > 50000) throw Error();
        for (const [j, s] of lines.entries()) {
          if (!s.trim()) continue;
          const part = s.slice(0, 3000);
          let rx = patterns.find(([, test]) => test.test(part));
          let path = part.match(
            /dag_id=[^/\s]+\/run_id=[^/\s]+\/task_id=[^/\s]+\/(?:map_index=-?\d+\/)?attempt=(\d+)\.log/,
          );
          if (!rx && !path) continue;
          const when = part.match(
            /^\[?(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d))/,
          )?.[1];
          if (when && cutoff && Date.parse(when) > Date.parse(cutoff)) continue;
          const ref = mark(
            path ? "Airflow log" : "Log",
            path ? "Attempt " + Number(path[1]) : "Diagnostic line",
            "L" + (j + 1),
            when && Number.isFinite(Date.parse(when))
              ? new Date(when).toISOString()
              : at,
          );
          if (rx) detect(part, ref);
          n++;
        }
        if (!n) mark("Text", "No recognized diagnostic pattern", "L1");
      }
    } catch {
      warn(
        "Invalid, unsupported or over-limit artifact. Check file type, schema and limits.",
      );
      conflict = true;
    }
  }
  for (const history of tries.values()) {
    const last = Math.max(...history.map((h) => h.attempt)),
      end = history.filter((h) => h.attempt === last);
    if (new Set(end.map((h) => h.state)).size > 1) {
      conflict = true;
      warn("Conflicting states for the same task attempt.");
    }
    if (end[0].state === "failed")
      for (const e of end)
        if (e.diagnostic)
          vote(
            e.diagnostic,
            e.ref,
            65,
            "The last failed Airflow attempt has this diagnostic. Confirm it against the full task log.",
          );
    if (end[0].state === "failed")
      for (const e of end)
        for (const [code, rx] of patterns)
          if (rx.test(e.message.slice(0, 3000))) {
            vote(
              code,
              e.ref,
              65,
              "A diagnostic appeared on the last supplied failed attempt. Check the complete run.",
            );
            break;
          }
    if (end[0].state === "failed")
      vote("failure", end[0].ref, 15, "The last supplied attempt failed.");
    if (end[0].state === "success" && history.some((h) => h.state === "failed"))
      warn(
        "A failed attempt subsequently succeeded. Verify the output independently.",
      );
  }
  if (limited)
    warn("Event limit reached. Split the case before relying on a conclusion.");
  if (inv.size > 1) {
    conflict = true;
    warn(
      "Multiple dbt invocations. Separate runs or validate their association.",
    );
  }
  if (conflict)
    warn(
      "Attribution withheld. Separate environments or reconcile conflicting evidence.",
    );
  if (votes.size > 1) votes.delete("failure");

  let proof: ReturnType<typeof replay> | null = null,
    bound = false,
    control = false;
  const binding = p?.binding;
  const observedObj = dashboards.length === 1 ? dashboards[0].obj : null;
  if (p && !conflict) {
    try {
      let observed = cutoff ? undefined : p.observed;
      if (binding) {
        const dep = parsed.get(binding.deployment),
          q = parsed.get(binding.query),
          sql = files.find((f) => f.name === binding.sql)?.text;
        observed = undefined;
        if (
          observedObj?.unit === p.unit &&
          typeof observedObj.observed === "string" &&
          /^-?\d{1,35}$/.test(observedObj.observed)
        )
          observed = observedObj.observed;
        const prior = files.find((f) => f.name === binding.previous)?.text;
        const contract = parsed.get(binding.contract);
        const contractMatches =
          contract?.definition &&
          contract?.grain === p.id &&
          contract?.snapshot === dep?.snapshot &&
          contract?.timezone === "UTC" &&
          p.filters.some(
            (f) =>
              f.column === "event_date" &&
              f.op === "=" &&
              f.value === contract?.date,
          );
        bound = !!(
          contractMatches &&
          prior === mappedSql({ ...p, after: p.before }) &&
          sql &&
          dep?.snapshot &&
          dep.snapshot === q?.snapshot &&
          dep.snapshot === observedObj?.snapshot &&
          q?.state === "FINISHED" &&
          dep.commit &&
          q.commit === dep.commit &&
          q.query === sql &&
          sql === dep.sql &&
          sql === mappedSql(p)
        );
        control = !!(
          observedObj?.control &&
          Number.isFinite(observedObj.control.reported) &&
          observedObj.control.reported === observedObj.control.reference
        );
      }
      proof = replay(files, { ...p, observed });
      if (!proof.a.count || !proof.b.count)
        warn(
          "An empty output is displayed as zero. SQL SUM on zero records can return NULL. Verify the dashboard default.",
        );
      const refs = [
        p.facts,
        p.dimension,
        p.priorFacts,
        p.priorDimension,
      ].flatMap((n) => (n && sourceRef.has(n) ? [sourceRef.get(n)!] : []));
      if (bound && binding)
        for (const name of Object.values(binding))
          if (sourceRef.has(name)) refs.push(sourceRef.get(name)!);
      const r = proof;
      const push = (
        code: Code,
        score: number,
        why: string,
        more: string[] = [],
      ) => [...refs, ...more].forEach((ref) => vote(code, ref, score, why));
      if (r.grain)
        push(
          "grain",
          120,
          "Output or source keys repeat. Do not accept either absolute total until grain is verified.",
        );
      else if (r.change !== "0" && p.before !== p.after)
        push(
          p.after === "inner" ? "loss" : "join",
          110,
          "Replaying both joins against one snapshot changes the sum by " +
            amount(r.change, r.unit) +
            ".",
        );
      else if (r.a.count !== r.b.count)
        push(
          "join",
          85,
          "The row count changes while the sum stays constant. Check zero values and cancellation.",
        );
      if (r.residual !== null && r.residual !== "0")
        push(
          "residual",
          100,
          "The supplied result differs from the replay by " +
            amount(r.residual, r.unit) +
            ".",
          dashboards.map((d) => d.ref),
        );
      if (!bound)
        warn(
          "Deployment unverified. A local mechanism does not establish what ran.",
        );
      if (!p.contract)
        warn("Inclusion policy unconfirmed. Verify the metric contract.");
      if (p.scope === "sample")
        warn("Sample only. Do not extrapolate to the entire report.");
    } catch {
      warn(
        "Replay unavailable. Check both snapshots, column mapping, day filters and integer measures.",
      );
    }
  }
  if (
    !proof &&
    sqlVersions.some((s) => /\bleft\s+join\b/i.test(s)) &&
    sqlVersions.some((s) => /\binner\s+join\b/i.test(s))
  ) {
    for (const f of facts.filter((f) => f.kind === "SQL"))
      vote(
        "change",
        f.ref,
        40,
        f.note + ". Compare versions and missing keys before assigning cause.",
      );
  }
  if (!votes.size)
    vote(
      "unknown",
      "",
      0,
      proof
        ? "No divergence established by the selected checks."
        : "No supported conclusion from these inputs.",
    );
  const ranking = [...votes]
    .sort(([a, x], [b, y]) => y.score - x.score || sortText(a, b))
    .slice(0, 3);
  const insights = ranking.map(([code, h]) => {
    const [title, check, alternative, prevent] = rules[code];
    const confidence =
      code === "unknown" || conflict
        ? "Insufficient evidence"
        : h.score >= 100
          ? "Reproduced on inputs"
          : h.score >= 65
            ? "Supported signal"
            : "Possible";
    return {
      code,
      title,
      check,
      alternative,
      prevent,
      confidence,
      why: h.why,
      refs: [...h.refs].filter(Boolean).sort(),
    };
  });
  const complete = !!(
    proof &&
    bound &&
    p?.contract &&
    p.scope === "full" &&
    !proof.grain &&
    proof.residual === "0" &&
    proof.change !== "0" &&
    !conflict &&
    !warnings.length &&
    recognized.size === files.length &&
    control &&
    proof.a.count === proof.a.selected
  );
  const root = insights[0];
  const connected = new Set<string>(),
    queue = insights[0].refs.map((s) => s.split("@")[0].slice(1));
  for (const f of files)
    if (f.name === p?.facts || f.name === p?.dimension)
      for (const name of nodes.keys())
        if (name.split(".").at(-1) === f.name.replace(/\.csv$/i, ""))
          queue.push(name);
  for (const name of queue) {
    const n = nodes.get(name);
    if (n) connected.add(n);
  }
  for (const x of connected)
    for (const l of links) if (x === l.from) connected.add(l.to);
  trace = complete && !p?.group;
  return {
    version: 1,
    parser: "1.1.0",
    hashes,
    inputs: files.length,
    skipped: files.length - recognized.size,
    insights,
    facts: facts.sort(sort),
    links,
    possible: [...connected],
    control,
    warnings,
    proof,
    bound,
    complete: trace,
    conflict,
    primary: root.code,
    planHash: await digestText(JSON.stringify(p ?? null)),
    cutoff: cutoff ?? null,
  };
}
export type Report = Awaited<ReturnType<typeof analyze>>;
export function summary(r: Report) {
  const p = r.proof;
  return (
    (p
      ? "Reference " +
        amount(p.a.total, p.unit) +
        " · replay " +
        amount(p.b.total, p.unit) +
        " · residual " +
        amount(p.residual, p.unit) +
        ". "
      : "") +
    (r.complete
      ? "The replay accounts for the reported change under the supplied contract."
      : "The scope and cause still need verification.")
  );
}
export function recovery(r: Report) {
  const h = r.insights[0];
  return [
    "Owner unassigned. Preserve the input snapshots and last known good version. Flag the affected output for review.",
    h.check,
    h.prevent,
    "Validate in isolation. Compare distinct IDs, sums and the unaffected control at identical cutoffs. Revert the proposed change if a control moves or the residual grows.",
    "Backfill blocked until partitions, write mode and idempotency are verified. Check overlap, run twice in staging and reconcile before publishing.",
    "Reopen if any discrepancy or stale watermark recurs. Next update after validation.",
  ];
}
export function handoff(r: Report, mode = "postmortem") {
  const h = r.insights[0];
  if (mode === "stakeholder")
    return (
      summary(r) +
      " Impact is under review. No economic loss has been established. Next update after validation."
    );
  const note =
    h.confidence +
    " · " +
    h.title +
    "\n" +
    summary(r) +
    "\nNext check — " +
    h.check;
  if (mode === "engineer")
    return (
      note +
      "\nEvidence · " +
      h.refs
        .slice(0, 8)
        .map((x) => x.split("@")[0])
        .join(", ")
    );
  return [
    "# Incident review",
    note,
    "## Evidence and alternatives",
    ...r.insights.map((i) =>
      [
        i.why,
        "Alternative — " + i.alternative,
        "Evidence — " + i.refs.map((x) => x.split("@")[0]).join(", "),
      ].join("\n\n"),
    ),
    r.facts.length +
      " observations. " +
      r.possible.length +
      " possibly connected assets. Verify business impact separately.",
    ...r.warnings,
    "## Recovery",
    ...recovery(r),
    "Summary only. Original inputs omitted.",
  ].join("\n\n");
}
