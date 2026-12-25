import { analyze } from "../src/engine.ts";
import { sample } from "../src/demo.ts";
import fs from "node:fs";
import assert from "node:assert/strict";
function pack(...items) {
  return {
    version: 1,
    files: items.map((item, i) => ({
      name: "input" + i + (typeof item === "string" ? ".log" : ".json"),
      text: typeof item === "string" ? item : JSON.stringify(item),
    })),
  };
}
const dbt = (id, status) => ({
  metadata: {
    dbt_schema_version: "https://schemas.getdbt.com/dbt/run-results/v6.json",
  },
  results: [{ unique_id: id, status }],
});
const airflow = (state, try_number = 1) => ({
  dag_id: "daily",
  task_id: "aggregate",
  run_id: "day1",
  state,
  try_number,
});
const failure = [
  ["permission", "403 Permission denied"],
  ["permission", { queryId: "a", errorCode: { name: "ACCESS_DENIED" } }],
  ["memory", "java.lang.OutOfMemoryError"],
  [
    "memory",
    { query_id: "b", error: { errorName: "EXCEEDED_LOCAL_MEMORY_LIMIT" } },
  ],
  ["schema", "line 1: Column amount cannot be resolved"],
  ["schema", { queryId: "a", errorCode: { name: "COLUMN_NOT_FOUND" } }],
  ["reference", 'relation "summary" does not exist'],
  ["reference", { queryId: "x", failureInfo: { message: "TABLE_NOT_FOUND" } }],
  ["partition", "partition 2026-06-15 not found"],
  ["retry", "no retries left"],
  ["executor", "ExecutorLostFailure task 1"],
  ["test", dbt("test.x", "fail")],
  ["stale", dbt("source.x", "error")],
  ["failure", airflow("failed")],
  ["merge", "multiple source rows matched"],
  ["dashboard", "dashboard refresh failed"],
  ["spill", { stageId: 1, diskBytesSpilled: 202 }],
  [
    "skew",
    {
      stageId: 2,
      tasks: [230, 150, 220, 221, 6785].map((duration) => ({ duration })),
    },
  ],
  ["late", "Late arrival beyond watermark"],
  [
    "executor",
    {
      Event: "SparkListenerExecutorRemoved",
      "Removed Reason": "failure after heartbeat",
    },
  ],
];
const measured = (measurement, attrs) => ({ measurement, ...attrs });
const earlier = "2026-01-01T00:00:00Z",
  later = "2026-01-01T01:00:00Z";
const cases = failure.map(([code, input]) => [pack(input), [code]]);
const raw = (f, d) => ({
  version: 1,
  files: [
    { name: "x.csv", text: "id,c,n\n" + f },
    { name: "y.csv", text: "c,h\n" + d },
  ],
  plan: {
    facts: "x.csv",
    dimension: "y.csv",
    measure: "n",
    key: "c",
    lookup: "c",
    id: "id",
    filters: [],
    unit: "units",
    scope: "full",
    before: "left",
    after: "inner",
    contract: true,
  },
});
cases.push(
  [sample(), ["loss"]],
  [sample(2), ["loss"]],
  [sample(3), ["grain"]],
  [raw("1,b,730\n2,x,35", "b,B"), ["loss"]],
  [raw("a,,50\nb,y,4", "y,Y"), ["loss"]],
  [raw("1,k,2", "k,A\nk,B"), ["grain"]],
  [raw("1,k,2\n1,k,2", "k,A"), ["grain"]],
  [
    pack(measured("merge", { rows: 12, distinct: 10, uniqueRequired: true })),
    ["merge"],
  ],
  [pack(measured("arrival", { received: later, deadline: earlier })), ["late"]],
  [
    pack(measured("refresh", { published: earlier, required: later })),
    ["dashboard"],
  ],
  [pack(measured("null-rate", { rate: 0.08, upper: 0.02 })), ["nulls"]],
  [
    pack(
      measured("partition", {
        complete: true,
        required: ["1", "2"],
        available: ["2"],
      }),
    ),
    ["partition"],
  ],
  [
    pack(
      measured("window", {
        sameInterval: true,
        oldStart: earlier,
        newStart: later,
      }),
    ),
    ["filter"],
  ],
  [
    pack(
      measured("window", {
        sameInterval: true,
        oldStart: "2026-11-01T01:00:00-05:00",
        newStart: "2026-11-01T01:00:00-04:00",
      }),
    ),
    ["filter"],
  ],
  [
    pack(
      measured("window", {
        sameInterval: true,
        oldStart: "2026-03-08T01:00:00-05:00",
        newStart: "2026-03-08T01:00:00-04:00",
      }),
    ),
    ["filter"],
  ],
);
for (const x of [
  pack("OK"),
  pack(dbt("test.ok", "pass")),
  pack(airflow("success")),
  pack(airflow("failed"), airflow("success", 2)),
  pack({
    stageId: 3,
    tasks: [1, 1, 2, 3, 3].map((duration) => ({ duration })),
  }),
  raw("a,x,7", "x,X"),
  pack(measured("null-rate", { rate: 0.1, upper: 0.1 })),
  pack(measured("arrival", { received: earlier, deadline: later })),
  pack(
    measured("partition", {
      complete: true,
      required: ["a"],
      available: ["a"],
    }),
  ),
  pack({ queryId: "q", state: "FINISHED" }),
])
  cases.push([x, ["unknown"]]);
for (const x of [
  pack(),
  pack("run status pending"),
  pack({ unknown: 2 }),
  pack(airflow("skipped")),
  pack(airflow("upstream_failed")),
  pack({ measurement: "merge", rows: 10 }),
  pack({ measurement: "arrival", received: "invalid", deadline: later }),
  pack({ measurement: "partition", required: ["x"], available: [] }),
  pack({
    measurement: "window",
    sameInterval: false,
    oldStart: earlier,
    newStart: later,
  }),
  pack({ measurement: "null-rate", rate: 0.9 }),
])
  cases.push([x, ["unknown"]]);
for (const [x, y] of [
  [1, 2],
  [4, 8],
  [12, 11],
  [16, 17],
  [9, 10],
])
  cases.push([
    pack(failure[x][1], failure[y][1]),
    [failure[x][0], failure[y][0]],
  ]);
assert.equal(cases.length, 60);
const reports = [];
let top = 0,
  three = 0,
  hits = 0,
  fp = 0,
  abstain = 0,
  refs = 0,
  valid = 0;
const misses = [];
for (const [i, [input, expected]] of cases.entries()) {
  const r = await analyze(input);
  const got = r.insights.map((x) => x.code);
  if (i < 35) {
    if (got[0] === expected[0]) top++;
    else misses.push([i, expected, got]);
    if (got.includes(expected[0])) three++;
  } else if (i < 45) {
    if (got[0] !== "unknown") fp++;
  } else if (i < 55) {
    if (got[0] === "unknown") abstain++;
  } else hits += expected.filter((x) => got.includes(x)).length;
  for (const h of r.insights)
    for (const ref of h.refs) {
      refs++;
      if (r.facts.some((f) => f.ref === ref)) valid++;
    }
  reports.push({ input, r });
}
console.log({ top, three, hits, fp, abstain, refs, valid, misses });
assert.ok(
  top >= 32 && valid === refs && fp === 0 && abstain === 10 && hits === 10,
);
fs.mkdirSync("work", { recursive: true });
fs.writeFileSync("work/bench.json", JSON.stringify(reports));
