import { table, type Pack, type Plan, validatePack, replay } from "./replay.ts";
import { parseJSON } from "./engine.ts";
// Handoff retains only the filtered, mapped measures, structure and case-local aliases.
export function sanitized(c: Pack) {
  const p = c.plan;
  if (!p || p.priorFacts || p.priorDimension)
    throw Error("Single mapped snapshot required");
  const pick = (name: string) =>
    table(c.files.find((f) => f.name === name)!.text);
  const f = pick(p.facts),
    d = pick(p.dimension);
  const check = replay(c.files, p);
  const ids = new Map(),
    keys = new Map(),
    groups = new Map();
  const token = (s: string, m: Map<string, string>) => {
    if (!s || s === "\\N") return "";
    if (!m.has(s)) m.set(s, "k" + (m.size + 1));
    return m.get(s);
  };
  const rows = ["id,key,amount,segment"];
  for (const row of f.rows) {
    const read = (k: string) => row[f.cols.indexOf(k)];
    if (
      !p.filters.every((a) => {
        const x = read(a.column);
        return (
          x &&
          x !== "\\N" &&
          (a.op === "="
            ? x === a.value
            : a.op === ">="
              ? x >= a.value
              : x < a.value)
        );
      })
    )
      continue;
    rows.push(
      [
        token(read(p.id), ids),
        token(read(p.key), keys),
        read(p.measure),
        p.group ? token(read(p.group), groups) : "all",
      ].join(","),
    );
  }
  const dim = [
    "key,label",
    ...d.rows.map((r) => token(r[d.cols.indexOf(p.lookup)], keys) + ",x"),
  ];
  const plan: Plan = {
    id: "id",
    key: "key",
    measure: "amount",
    lookup: "key",
    group: p.group ? "segment" : undefined,
    unit: p.unit,
    scope: p.scope,
    contract: p.contract,
    filters: [],
    before: p.before,
    after: p.after,
    facts: "facts.csv",
    dimension: "lookup.csv",
  };
  const out = validatePack({
    version: 1,
    plan,
    files: [
      { name: "facts.csv", text: rows.join("\n") },
      { name: "lookup.csv", text: dim.join("\n") },
    ],
  });
  const copy = replay(out.files, plan);
  for (const k of ["a", "b"] as const)
    if (
      check[k].total !== copy[k].total ||
      check[k].count !== copy[k].count ||
      check[k].distinct !== copy[k].distinct
    )
      throw Error();
  return out;
}
export function importCase(files: Pack["files"]): Pack {
  if (files.length === 1 && files[0].name.endsWith(".json")) {
    const data = parseJSON(files[0].text);
    if (data?.version === 1 && data.files) return validatePack(data);
  }
  return validatePack({ version: 1, files });
}
