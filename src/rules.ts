// Title, next discriminating check, competing explanation, prevention.
export const rules = {
  grain: [
    "Keys multiply the result",
    "Count rows per fact ID and dimension key before joining.",
    "A versioned dimension may need an as-of condition.",
    "Assert one active dimension row per key and unique output IDs.",
  ],
  loss: [
    "An inner join excludes unmatched rows",
    "Compare the anti-join by null and unmapped keys against the metric contract.",
    "An intentional eligibility rule could exclude them. Check the approved definition.",
    "Keep unmatched facts when required, give them an unmapped bucket and enforce key uniqueness.",
  ],
  join: [
    "Changing the join restores rows",
    "Verify which join was deployed and the inclusion policy.",
    "An upstream mapping change can also shift totals.",
    "Test the expected inclusion of null and unmapped keys.",
  ],
  residual: [
    "The replay leaves a difference",
    "Check the BI filter, refresh timestamp, snapshot ID and metric unit.",
    "The dashboard may read a different revision.",
    "Reconcile the published aggregate to the model at the same cutoff.",
  ],
  partition: [
    "A partition is missing",
    "Check the named partition in the upstream inventory and its ready marker.",
    "Check whether the producer uses another time zone.",
    "Require the full expected partition set before publishing.",
  ],
  late: [
    "Input arrived after cutoff",
    "Compare event time, ingest time and the materialization watermark.",
    "Check clock offset and the agreed lateness window.",
    "Test late-arrival coverage with a bounded lookback.",
  ],
  stale: [
    "Freshness check failed",
    "Check the last successful extract and latest source timestamp.",
    "A quiet source may have no new events.",
    "Verify freshness against the source schedule.",
  ],
  schema: [
    "A referenced column is unavailable",
    "Compare the failing model with the schema at run time.",
    "The run may have selected a different catalog.",
    "Check schema compatibility in CI.",
  ],
  reference: [
    "A relation or dependency is missing",
    "Verify the fully qualified relation and the upstream build status.",
    "Permissions may hide an existing object.",
    "Assert that declared dependencies resolve before deployment.",
  ],
  nulls: [
    "Null-key frequency changed",
    "Group nulls by source and partition at matching cutoffs.",
    "A new optional field could be legitimate.",
    "Set a null threshold on required keys.",
  ],
  filter: [
    "A filter or time boundary changed",
    "Replay the old and new predicates on the same rows.",
    "Text changes alone may preserve the same predicate.",
    "Test midnight boundaries and both DST transitions.",
  ],
  merge: [
    "Incremental output is inconsistent",
    "Compare unique IDs at both sides of the incremental watermark.",
    "Updates may legitimately supersede an older version.",
    "Run the incremental operation twice on a fixture and compare keys.",
  ],
  dashboard: [
    "The report refresh is stale",
    "Compare the rendered snapshot with the materialization timestamp.",
    "A different time zone can make a fresh report appear old.",
    "Assert that each report uses the latest approved snapshot.",
  ],
  test: [
    "A dbt assertion failed",
    "Inspect failing rows and the test threshold before blaming a model.",
    "The assertion itself could have changed.",
    "Keep a minimal failing fixture for the assertion.",
  ],
  retry: [
    "Task exhausted its retries",
    "Inspect the first failed attempt and the most recent error.",
    "Retries can hide a different first failure.",
    "Require a stable retry reason and cap retries.",
  ],
  memory: [
    "Memory limit reached",
    "Compare peak memory, join cardinality and input bytes by stage.",
    "A skewed partition or a changed limit may be the trigger.",
    "Check peak memory under representative partition sizes.",
  ],
  skew: [
    "One task dominates the stage",
    "Compare task durations with input and shuffle sizes for the same attempt.",
    "A slow executor can look like partition skew.",
    "Track the longest task relative to the median.",
  ],
  spill: [
    "Stage spilled data to disk",
    "Compare spill bytes, shuffle and task durations with a comparable run.",
    "Spill may be normal for this workload.",
    "Monitor spill per input byte against a baseline.",
  ],
  executor: [
    "An executor was lost",
    "Check executor termination reason and successful retry coverage.",
    "Preemption can resemble an application failure.",
    "Separate infrastructure retries from persistent job failures.",
  ],
  permission: [
    "Access was denied",
    "Ask the asset owner to verify the run identity and required read access.",
    "A wrong environment may have selected a different role.",
    "Validate authorized service identity before the scheduled run.",
  ],
  change: [
    "Join change needs verification",
    "Supply both tables, the deployed query and a matching dashboard snapshot.",
    "The changed join may match every row.",
    "Add a fixture with a missing key and verify expected grain.",
  ],
  failure: [
    "Task failure needs more context",
    "Open the first non-retry error and the matching run metadata.",
    "This may be a downstream symptom.",
    "Capture task attempt IDs and the earliest error.",
  ],
  unknown: [
    "Insufficient evidence",
    "Add the first failing attempt or a comparable good and bad snapshot.",
    "A green status alone cannot verify a metric.",
    "Document expected values, units and time windows.",
  ],
} as const;
export type Code = keyof typeof rules;
export const patterns: [Code, RegExp][] = [
  [
    "permission",
    /access[_ ]denied|permission[_ ]denied|not authorized|insufficient privileges|forbiddenexception/i,
  ],
  [
    "memory",
    /exceed\w*.{0,36}memory|outofmemory|memory_limit_exceeded|out of memory|oomkill|memory limit exceeded/i,
  ],
  [
    "schema",
    /column_not_found|column .{1,100}(?:not found|cannot be resolved|does not exist)|unresolved_column|schema mismatch/i,
  ],
  [
    "reference",
    /table_not_found|table .{1,90}does not exist|relation .{1,90}does not exist|ref node not found/i,
  ],
  [
    "partition",
    /missing partition|partition_not_found|partition .{1,50}not found/i,
  ],
  ["retry", /retries exhausted|retry limit exceeded|no retries left/i],
  ["executor", /executorlostfailure|lost executor/i],
  ["late", /late arrival beyond watermark/i],
  ["test", /dbt test failed|failure in test /i],
  ["merge", /duplicate key in merge|multiple source rows matched/i],
  ["dashboard", /dashboard refresh failed/i],
  ["stale", /freshness check failed/i],
  ["failure", /traceback \(most recent|task failed|^ERROR\b|^FATAL\b/i],
];
