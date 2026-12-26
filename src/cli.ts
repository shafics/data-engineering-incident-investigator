import { serve } from "./bridge.ts";
import { collect } from "./providers.ts";
import { LiveError } from "./live.ts";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sample } from "./demo.ts";
import { analyze, handoff, parseJSON, validatePack } from "./engine.ts";
import { sanitized } from "./share.ts";
const [cmd, ...args] = process.argv.slice(2);
const option = (k: string) =>
  args.includes("--" + k) ? args[args.indexOf("--" + k) + 1] : undefined;
const usage =
  "incident serve\nincident live [--github OWNER/REPO --ref SHA_OR_BRANCH --private] [--dbt-core | --dbt-run ID] [--dag ID --run ID --logs] [--out case.json]\nincident demo --case green-revenue --out ./demo\nincident analyze --case case.json [--format json|md] [--out report.json]\nincident explain --report report.json --format md [--out handoff.md]\nincident verify --case case.json --report report.json\nincident verify --case case.json --checks invariant.json\nincident redact --case case.json --preview [--out replay.json]";
function safePath(file: string) {
  if (
    !file ||
    file.includes("://") ||
    file
      .split(/[\\/]/)
      .some(
        (s) =>
          s === ".." ||
          (s.startsWith(".") && s !== ".") ||
          (s.includes(":") && !/^[a-z]:$/i.test(s)),
      )
  )
    throw Error();
  const full = path.resolve(file);
  let cur = full;
  while (path.dirname(cur) !== cur) {
    try {
      if (fs.lstatSync(cur).isSymbolicLink()) throw Error();
    } catch (e: any) {
      if (e.code !== "ENOENT") throw e;
    }
    cur = path.dirname(cur);
  }
  return full;
}
function read(file: string) {
  const p = safePath(file),
    s = fs.statSync(p);
  if (
    !s.isFile() ||
    s.size > 20000000 ||
    !/\.(json|log|csv|txt|diff|patch|sql|jsonl)$/i.test(p)
  )
    throw Error();
  return fs.readFileSync(p, "utf8");
}
function getPack() {
  const p = option("case")!;
  const o = parseJSON(read(p));
  if (o.paths) {
    if (!Array.isArray(o.paths) || o.paths.length > 32) throw Error();
    let size = 0;
    o.files = o.paths.map((n: string) => {
      if (!/^[a-zA-Z0-9][\w.-]*$/.test(n)) throw Error();
      const text = read(path.join(path.dirname(p), n));
      if ((size += text.length) > 8000000) throw Error();
      return { name: n, text };
    });
    delete o.paths;
  }
  return validatePack(o);
}
function output(data: unknown, file = option("out")) {
  const value =
    (typeof data === "string" ? data : JSON.stringify(data, null, 2)) + "\n";
  if (!file) process.stdout.write(value);
  else fs.writeFileSync(safePath(file), value, { flag: "wx", mode: 0o600 });
}
async function main() {
  switch (cmd) {
    case "serve":
      if (args.length) throw Error();
      serve();
      break;
    case "live": {
      const flags = ["--private", "--logs", "--dbt-core"];
      const values = [
        "--github",
        "--ref",
        "--dbt-run",
        "--dag",
        "--run",
        "--out",
      ];
      const used = new Set<string>();
      for (let i = 0; i < args.length; i++) {
        const k = args[i];
        if (used.has(k)) throw Error();
        used.add(k);
        if (flags.includes(k)) continue;
        if (!values.includes(k) || !args[++i] || args[i].startsWith("--"))
          throw Error();
      }
      if (
        (used.has("--dbt-core") && option("dbt-run")) ||
        (!option("github") && (option("ref") || used.has("--private"))) ||
        (!option("dag") && (option("run") || used.has("--logs")))
      )
        throw Error();
      const b = await collect({
        github: option("github")
          ? {
              repo: option("github"),
              ref: option("ref"),
              private: used.has("--private"),
            }
          : undefined,
        dbt: used.has("--dbt-core")
          ? { mode: "core" }
          : option("dbt-run")
            ? { mode: "cloud", run: option("dbt-run") }
            : undefined,
        airflow: option("dag")
          ? { dag: option("dag"), run: option("run"), logs: used.has("--logs") }
          : undefined,
      });
      if (option("out")) output(b.pack);
      else
        output({
          sources: b.items,
          warnings: b.warnings,
          report: await analyze(b.pack),
        });
      break;
    }
    case "demo": {
      if (option("case") && option("case") !== "green-revenue") throw Error();
      if (option("out")) {
        const dir = safePath(option("out")!);
        fs.mkdirSync(dir, { recursive: true });
        output(sample(), path.join(dir, "case.json"));
      } else output(await analyze(sample()));
      break;
    }
    case "analyze": {
      const r = await analyze(getPack(), option("at"));
      output(option("format") === "md" ? handoff(r) : r);
      break;
    }
    case "explain":
      output(handoff(parseJSON(read(option("report")!))));
      break;
    case "verify": {
      const pack = getPack(),
        p = pack.plan;
      if (option("checks")) {
        const spec = parseJSON(read(option("checks")!));
        if (
          option("report") ||
          !isDeepStrictEqual(spec, {
            version: 1,
            checks: ["unique", "coverage", "sum"],
          })
        )
          throw Error();
        const r = await analyze(pack),
          b = r.proof?.b;
        const checks = {
          unique: !!b && !b.duplicateIds && !b.extra,
          coverage: !!b && b.selected === b.count && b.count === b.distinct,
          sum: !!b && b.base === b.total,
        };
        const ok =
          !r.conflict &&
          !r.skipped &&
          !!p?.contract &&
          p.scope === "full" &&
          Object.values(checks).every(Boolean);
        output({ verified: ok, checks, scope: "mapped rows only" });
        if (!ok) process.exitCode = 1;
        break;
      }
      const exp = parseJSON(read(option("report")!));
      const actual = await analyze(pack, exp.cutoff ?? undefined);
      const differences = Object.keys({ ...actual, ...exp }).filter(
        (k) => !isDeepStrictEqual(actual[k as keyof typeof actual], exp[k]),
      ).length;
      const missing =
        !!p &&
        (!actual.proof ||
          (!!p.binding &&
            Object.values(p.binding).some(
              (n) => !pack.files.some((f) => f.name === n),
            )));
      const ok =
        actual.inputs > 0 &&
        !actual.skipped &&
        !actual.conflict &&
        !missing &&
        !differences;
      output({ verified: ok, differences, missing });
      if (!ok) process.exitCode = 1;
      break;
    }
    case "redact":
      if (!args.includes("--preview")) throw Error();
      output(sanitized(getPack()));
      break;
    case "--help":
    case undefined:
      output(usage);
      break;
    default:
      throw Error();
  }
}
main().catch((e) => {
  if (e instanceof LiveError) {
    console.error(e.message);
    process.exitCode = 2;
    return;
  }
  console.error(
    "Check input format, evidence, limits and output path. No overwrites. Use incident --help.",
  );
  process.exitCode = 2;
});
