import { z } from "zod";
const atom = z.string().min(1).max(128);
const col = atom.regex(/^[a-zA-Z_][\w.]*$/);
export const planSchema = z.strictObject({
  facts: atom,
  dimension: atom,
  priorFacts: atom.optional(),
  priorDimension: atom.optional(),
  id: col,
  measure: col,
  key: col,
  lookup: col,
  group: col.optional(),
  unit: z.enum(["USD cents", "units"]),
  scope: z.enum(["sample", "full"]),
  filters: z
    .array(
      z.strictObject({
        column: col,
        op: z.enum(["=", ">=", "<"]),
        value: atom,
      }),
    )
    .max(10),
  before: z.enum(["left", "inner"]),
  after: z.enum(["left", "inner"]),
  observed: z
    .string()
    .regex(/^-?\d{1,35}$/)
    .optional(),
  contract: z.boolean(),
  binding: z
    .strictObject({
      deployment: atom,
      query: atom,
      sql: atom,
      previous: atom,
      contract: atom,
    })
    .optional(),
});
export const packSchema = z.strictObject({
  version: z.literal(1),
  files: z
    .array(
      z.strictObject({
        name: atom,
        text: z.string().max(3000000),
        at: z.iso.datetime({ offset: true }).optional(),
        env: atom.optional(),
      }),
    )
    .max(32),
  plan: planSchema.optional(),
});
export type Pack = z.infer<typeof packSchema>;
export type Plan = z.infer<typeof planSchema>;
export type Source = Pack["files"][number];
export function validatePack(input: unknown): Pack {
  const p = packSchema.parse(input);
  if (
    new Set(p.files.map((f) => f.name)).size !== p.files.length ||
    p.files.some(
      (f) =>
        !/^[^./\\][^/\\\x00-\x1F]*\.(csv|log|txt|json|jsonl|diff|sql|patch)$/i.test(
          f.name,
        ) || f.text.includes("\0"),
    ) ||
    p.files.reduce((n, f) => n + f.text.length, 0) > 8000000
  )
    throw Error(
      "Use distinct, supported text files up to 3M characters per file and 8M total.",
    );
  return p;
}
// No imported text is ever executed. This small interpreter is the complete replay grammar.
export function table(text: string) {
  let field = "",
    quoted = false,
    closed = false,
    row: string[] = [],
    rows: string[][] = [],
    cells = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === "," || c === "\n" || c === "\r") {
      if (++cells > 250000 || field.length > 65536 || row.length >= 150)
        throw Error("CSV size limit");
      row.push(field);
      field = "";
      closed = false;
      if (c !== ",") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
      }
    } else if (closed) throw Error("Invalid CSV quoting");
    else if (c === '"' && field === "") quoted = true;
    else if (c === '"') throw Error("Invalid CSV quoting");
    else field += c;
  }
  if (quoted || !rows.length || rows.length > 30001)
    throw Error("Expected CSV with a header and at most 30,000 data rows");
  const cols = rows.shift()!.map((s) => s.replace(/^\uFEFF/, "").trim());
  if (
    new Set(cols).size !== cols.length ||
    cols.some((x) => !x) ||
    rows.some((x) => x.length !== cols.length)
  )
    throw Error("Duplicate header or uneven CSV rows");
  return { cols, rows };
}
type Tab = ReturnType<typeof table>;
function index(t: Tab, c: string) {
  let i = t.cols.indexOf(c);
  if (i < 0) throw Error("Check the mapped columns");
  return i;
}
const nil = (s: string) => s === "" || s === "\\N";
export function run(f: Tab, d: Tab, p: Plan, kind: Plan["before"]) {
  const id = index(f, p.id),
    measure = index(f, p.measure),
    key = index(f, p.key),
    lookup = index(d, p.lookup),
    group = p.group ? index(f, p.group) : -1;
  const filters = p.filters.map((a) => ({ ...a, i: index(f, a.column) }));
  const dims = new Map<string, number>(),
    seen = new Set<string>(),
    included = new Set<string>();
  const groups = new Map<
    string,
    { amount: bigint; count: number; ids: Set<string> }
  >();
  let count = 0,
    total = 0n,
    nulls = 0n,
    unmapped = 0n,
    fanout = 0n,
    extra = 0,
    nullCount = 0,
    unknownCount = 0,
    base = 0n,
    selected = 0;
  for (const row of d.rows) {
    let k = row[lookup];
    if (!nil(k)) dims.set(k, 1 + (dims.get(k) || 0));
  }
  for (const row of f.rows) {
    if (
      !filters.every((a) => {
        const v = row[a.i];
        if (nil(v)) return false;
        if (a.op === "=") return v === a.value;
        if (
          ![v, a.value].every(
            (x) =>
              /^\d{4}-\d\d-\d\d$/.test(x) &&
              !isNaN(Date.parse(x)) &&
              new Date(x).toISOString().startsWith(x),
          )
        )
          throw Error("Use ISO calendar days for bounds");
        return a.op === ">=" ? v >= a.value : v < a.value;
      })
    )
      continue;
    const m = row[measure],
      v = row[id],
      k = row[key];
    if (!/^-?\d{1,30}$/.test(m) || nil(v))
      throw Error("Expected whole minor units and a non-null ID");
    const amount = BigInt(m),
      matches = dims.get(k) ?? 0,
      mult = kind === "left" ? Math.max(matches, 1) : matches;
    base += amount;
    selected++;
    seen.add(v);
    if (nil(k)) {
      nulls += amount;
      nullCount++;
    } else if (!matches) {
      unmapped += amount;
      unknownCount++;
    }
    if (!mult) continue;
    if (count + mult > 500000) throw Error("Join cardinality limit");
    included.add(v);
    count += mult;
    total += amount * BigInt(mult);
    if (mult > 1) {
      extra += mult - 1;
      fanout += amount * BigInt(mult - 1);
    }
    const label = group < 0 ? "all" : row[group];
    let bin = groups.get(label) ?? {
      amount: 0n,
      count: 0,
      ids: new Set<string>(),
    };
    bin.amount += amount * BigInt(mult);
    bin.count += mult;
    bin.ids.add(v);
    groups.set(label, bin);
  }
  if (groups.size > 500) throw Error("Limit replay to 500 groups");
  return {
    total: String(total),
    count,
    distinct: included.size,
    selected,
    base: String(base),
    duplicateIds: selected - seen.size,
    extra,
    fanout: String(fanout),
    nulls: String(nulls),
    unmapped: String(unmapped),
    nullCount,
    unknownCount,
    groups: [...groups]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, v], i) => ({
        group: i + 1,
        total: String(v.amount),
        count: v.count,
        distinct: v.ids.size,
      })),
  };
}
const delta = (x: string, y: string) => String(BigInt(x) - BigInt(y));
export function replay(files: Source[], p: Plan) {
  const get = (name: string) => {
    const f = files.find((x) => x.name === name);
    if (!f) throw Error("A mapped snapshot is missing");
    return table(f.text);
  };
  let f = get(p.facts),
    d = get(p.dimension);
  let a = run(f, d, p, p.before),
    b = run(f, d, p, p.after);
  if (!a.selected) throw Error("No eligible facts. Check scope and filters.");
  let grid = null;
  if (p.priorFacts || p.priorDimension) {
    if (!p.priorFacts || !p.priorDimension) throw Error("Pair both snapshots");
    const fo = get(p.priorFacts),
      do1 = get(p.priorDimension);
    const aa = run(fo, do1, p, p.before),
      ab = run(fo, do1, p, p.after);
    grid = {
      oldOld: aa.total,
      oldNew: ab.total,
      newOld: a.total,
      newNew: b.total,
      interaction: delta(delta(b.total, a.total), delta(ab.total, aa.total)),
    };
  }
  const change = delta(b.total, a.total),
    observed = p.observed !== undefined ? delta(p.observed, a.total) : null;
  return {
    a,
    b,
    change,
    observed,
    residual: p.observed !== undefined ? delta(p.observed, b.total) : null,
    grid,
    grain: !!(a.duplicateIds || a.extra || b.extra),
    unit: p.unit,
  };
}
export function amount(s: string | null | undefined, unit = "USD cents") {
  if (s == null) return "Unknown";
  const x = BigInt(s),
    m = x < 0n ? -x : x,
    usd = unit === "USD cents";
  return (
    (x < 0n ? "−" : "") +
    (usd ? "$" : "") +
    (usd ? m / 100n : m).toLocaleString("en-US") +
    (usd && m % 100n ? "." + String(m % 100n).padStart(2, "0") : "")
  );
}
export function percent(v: string, base: string) {
  if (BigInt(base) <= 0n) return "N/A";
  const x = BigInt(v),
    b = BigInt(base),
    tenths = ((x < 0n ? -x : x) * 1000n + b / 2n) / b;
  return (
    (x < 0n ? "−" : "") +
    String(tenths / 10n) +
    (tenths % 10n ? "." + String(tenths % 10n) : "") +
    "%"
  );
}
