import type { Pack, Source } from "./replay.ts";
const file = (name: string, text: unknown, t: string): Source => ({
  name,
  env: "sandbox",
  at: "2026-06-16T" + t + ":00Z",
  text: typeof text === "string" ? text : JSON.stringify(text, null, 2),
});
export const sql =
  "SELECT SUM(p.amount_cents) FROM payments p LEFT JOIN channels c ON p.channel_id = c.channel_id WHERE p.event_date = '2026-06-15' AND p.status = 'settled'";
export const variants = [
  "As reported",
  "Restore LEFT",
  "Map partner",
  "Duplicate key",
  "Hide mapping",
  "No deploy link",
  "Partial gap",
  "All keys match",
];
export function sample(variant = 0): Pack {
  const current = sql.replace(
    "LEFT JOIN",
    variant === 1 ? "LEFT JOIN" : "INNER JOIN",
  );
  const files = [
    file(
      "payments.csv",
      String.raw`payment_id,event_date,status,channel_id,amount_cents
a,2026-06-15,settled,web,38000000
b,2026-06-15,settled,app,26000000
c,2026-06-15,settled,app,18000000
d,2026-06-15,settled,${variant === 7 ? "app" : ""},12000000
e,2026-06-15,settled,${variant === 7 ? "web" : "partner"},6000000
f,2026-06-15,reversed,web,4500000
g,2026-06-14,settled,web,9900000`,
      "00:00",
    ),
    file(
      "channels.csv",
      "channel_id,label\nweb,Web\napp,App" +
        (variant === 2
          ? "\npartner,Partner"
          : variant === 3
            ? "\napp,Second App"
            : ""),
      "00:00",
    ),
    file(
      "contract.json",
      {
        definition:
          "Every settled payment exactly once, including unknown channels",
        grain: "payment_id",
        date: "2026-06-15",
        timezone: "UTC",
        snapshot: "day15",
      },
      "00:00",
    ),
    file("previous.sql", sql, "00:01"),
    file("current.sql", current, "00:02"),
    file(
      "deploy.json",
      { commit: "f37a", sql: current, snapshot: "day15", asset: "revenue" },
      "00:03",
    ),
    file(
      "spark.json",
      {
        stageId: 13,
        attemptId: 1,
        status: "COMPLETE",
        name: "archive",
        numFailedTasks: 1,
        numCompleteTasks: 9,
      },
      "00:04",
    ),
    file(
      "airflow.json",
      {
        dag_id: "daily",
        run_id: "day15",
        task_id: "transform",
        try_number: 1,
        state: "success",
        logical_date: "2026-06-15T00:00:00Z",
      },
      "00:05",
    ),
    file(
      "manifest.json",
      {
        metadata: {
          dbt_schema_version:
            "https://schemas.getdbt.com/dbt/manifest/v12.json",
          invocation_id: "d15",
        },
        nodes: {
          "model.local.revenue": {
            resource_type: "model",
            depends_on: {
              nodes: ["source.local.payments", "source.local.channels"],
            },
            compiled_code: current,
          },
        },
      },
      "00:06",
    ),
    file(
      "trino.json",
      {
        queryId: "q_15",
        query: current,
        state: "FINISHED",
        queryStats: {
          peakUserMemoryReservation: "1MB",
          processedInputDataSize: "1kB",
        },
        commit: "f37a",
        snapshot: "day15",
      },
      "00:07",
    ),
    file(
      "run_results.json",
      {
        metadata: {
          dbt_schema_version:
            "https://schemas.getdbt.com/dbt/run-results/v6.json",
          invocation_id: "d15",
        },
        results: [
          {
            unique_id: "model.local.revenue",
            status: "success",
            execution_time: 15,
          },
        ],
      },
      "00:08",
    ),
    file(
      "dashboard.json",
      {
        metricQuery: {
          exploreName: "model.local.revenue",
          metrics: ["settled"],
        },
        snapshot: "day15",
        observed: String(variant === 6 ? 81000000 : 82000000),
        unit: "USD cents",
        control: { name: "orders", reported: 7, reference: 7 },
      },
      "00:10",
    ),
  ];
  return {
    version: 1,
    files: files.filter(
      (f) =>
        !(
          (variant === 4 && f.name === "channels.csv") ||
          (variant === 5 && f.name === "deploy.json")
        ),
    ),
    plan: {
      facts: "payments.csv",
      dimension: "channels.csv",
      id: "payment_id",
      measure: "amount_cents",
      key: "channel_id",
      lookup: "channel_id",
      scope: "full",
      unit: "USD cents",
      before: "left",
      after: variant === 1 ? "left" : "inner",
      contract: true,
      filters: [
        { column: "event_date", op: "=", value: "2026-06-15" },
        { column: "status", op: "=", value: "settled" },
      ],
      binding: {
        deployment: "deploy.json",
        query: "trino.json",
        sql: "current.sql",
        previous: "previous.sql",
        contract: "contract.json",
      },
    },
  };
}
export const exercises = [
  {
    title: "Green jobs, wrong revenue",
    hint: "Compare keys before and after the join.",
    answers: [
      "Rerun all jobs",
      "Reconcile null and unmapped keys first",
      "Increase cluster size",
    ],
    correct: 1,
    reason:
      "Check the anti-join, confirm dimension uniqueness and verify totals in staging before republishing.",
  },
  {
    title: "One long Spark task",
    hint: "Compare tasks from the same stage attempt.",
    answers: [
      "Compare task sizes with durations and executor history",
      "Assume a failed executor",
      "Overwrite the partition",
    ],
    correct: 0,
    reason:
      "A straggler suggests skew or a slow executor. Compare shuffle sizes and retry placement before changing the job.",
  },
  {
    title: "After a backfill",
    hint: "How many rows represent each payment?",
    answers: [
      "Retry the backfill",
      "Remove all duplicates automatically",
      "Check the watermark, ID grain and write mode",
    ],
    correct: 2,
    reason:
      "Bound the overlap and test the same merge twice in staging. Do not write again before checking idempotency.",
  },
];
export function exercise(n: number): Pack {
  return n === 0
    ? sample()
    : {
        version: 1,
        files:
          n === 1
            ? [
                file(
                  "stage.json",
                  {
                    stageId: 3,
                    attemptId: 0,
                    status: "COMPLETE",
                    tasks: [120, 133, 122, 140, 6500].map((duration) => ({
                      duration,
                    })),
                  },
                  "00:01",
                ),
              ]
            : [
                file(
                  "snapshot.json",
                  {
                    measurement: "merge",
                    rows: 15400,
                    distinct: 15000,
                    uniqueRequired: true,
                  },
                  "00:00",
                ),
              ],
      };
}
