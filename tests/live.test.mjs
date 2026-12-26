import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { collect } from "../src/providers.ts";
import { requestSpec, readRemote } from "../src/live.ts";
import { analyze } from "../src/engine.ts";
import { sample } from "../src/demo.ts";
const env = {
  DBT_CLOUD_ACCOUNT_ID: "22",
  DBT_CLOUD_TOKEN: "cloud-private",
  DBT_CLOUD_HOST: "example.us1.dbt.com",
  INCIDENT_GITHUB_REPO: "sample/payments",
  INCIDENT_GITHUB_TOKEN: "git-private",
  AIRFLOW_URL: "https://af.example.test",
  AIRFLOW_TOKEN: "af-private",
};
const spec = {
  github: { repo: "sample/payments", ref: "main", private: true },
  dbt: { mode: "cloud", run: "80" },
  airflow: { dag: "pay", run: "daily+00:00", logs: true },
};
const art = (name) =>
  JSON.parse(sample().files.find((f) => f.name === name).text);
const hash = "a".repeat(40);
const ok = (o) => Response.json(o);
function fixtures(opts = {}) {
  const visits = [];
  async function read(url, init) {
    const u = new URL(url);
    visits.push({ u, init });
    if (u.hostname === "api.github.com")
      return ok({
        sha: hash,
        files: [
          {
            filename: "private.sql",
            patch:
              "-left join hidden_table on SECRET_TEST\n+inner join hidden_table on SECRET_TEST",
          },
        ],
      });
    if (u.hostname === env.DBT_CLOUD_HOST) {
      if (url.endsWith("manifest.json")) return ok(art("manifest.json"));
      if (url.endsWith("run_results.json")) {
        const r = art("run_results.json");
        if (opts.badRun) r.metadata.invocation_id = "wrong";
        r.results[0].status = "error";
        r.results[0].message = "SECRET_TEST access denied";
        return ok(r);
      }
      return ok({
        data: {
          id: 80,
          account_id: opts.wrong ? 24 : 22,
          status: 10,
          git_sha: opts.sha ?? hash,
        },
      });
    }
    if (u.pathname.includes("/logs/"))
      return opts.noLog
        ? new Response("", { status: 403 })
        : ok({ content: [{ event: "out of memory SECRET_TEST" }] });
    const index = Number(u.searchParams.get("offset"));
    return ok({
      total_entries: 2,
      task_instances: [
        {
          dag_id: "pay",
          dag_run_id: opts.mismatch ? "oops" : "daily+00:00",
          map_index: opts.repeat ? 0 : index,
          task_id: "check",
          try_number: 2,
          state: index ? "success" : "failed",
        },
      ],
    });
  }
  return { read, visits };
}
test("three providers, two Airflow pages, opt-in logs, same Git SHA and isolated credentials", async () => {
  const f = fixtures(),
    b = await collect(spec, env, f.read);
  assert.equal(f.visits.length, 7);
  const [g, m, mm, rr, t1, t2, log] = f.visits;
  assert.equal(g.u.pathname, "/repos/sample/payments/commits/main");
  assert.equal(m.u.pathname, "/api/v2/accounts/22/runs/80/");
  assert.equal(mm.u.pathname, m.u.pathname + "artifacts/manifest.json");
  assert.equal(rr.u.pathname, m.u.pathname + "artifacts/run_results.json");
  assert.equal(
    t1.u.pathname,
    "/api/v2/dags/pay/dagRuns/daily%2B00%3A00/taskInstances",
  );
  assert.equal(t2.u.searchParams.get("offset"), "1");
  assert.equal(log.u.pathname, t1.u.pathname + "/check/logs/2");
  assert.equal(log.u.searchParams.get("map_index"), "0");
  for (const { u, init } of f.visits) {
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    const expected =
      u.host === "api.github.com"
        ? "Bearer git-private"
        : u.host === env.DBT_CLOUD_HOST
          ? "Token cloud-private"
          : "Bearer af-private";
    assert.equal(init.headers.Authorization, expected);
  }
  assert.equal(b.items[3].source, "Commit check");
  const r = await analyze(b.pack);
  assert.deepEqual(
    r.insights.map((h) => h.code),
    ["permission", "memory", "change"],
  );
  assert.doesNotMatch(
    JSON.stringify([b, r]),
    /SECRET_TEST|hidden_table|private.sql|af-private|git-private|cloud-private/,
  );
});
test("dbt Cloud rejects mixed steps and mismatched accounts", async () => {
  for (const opt of [{ badRun: true }, { wrong: true }]) {
    await assert.rejects(
      collect({ dbt: spec.dbt }, env, fixtures(opt).read),
      /invocations|does not match/,
    );
  }
});
test("a different Cloud git_sha blocks attribution", async () => {
  const b = await collect(spec, env, fixtures({ sha: "b".repeat(40) }).read);
  assert.match(b.warnings[0], /SHAs differ/);
  const r = await analyze(b.pack);
  assert.equal(r.conflict, true);
  assert.equal(r.complete, false);
});
test("Airflow v1 metadata only, no log access by default", async () => {
  const f = fixtures();
  await collect(
    { airflow: { ...spec.airflow, logs: false } },
    { ...env, AIRFLOW_API_VERSION: "v1" },
    f.read,
  );
  assert.equal(f.visits.length, 2);
  assert.match(f.visits[0].u.pathname, /\/api\/v1\//);
});
test("Airflow rejects inconsistent task pages and discloses unavailable logs", async () => {
  for (const opt of [{ mismatch: true }, { repeat: true }])
    await assert.rejects(
      collect({ airflow: spec.airflow }, env, fixtures(opt).read),
    );
  const b = await collect(
    { airflow: spec.airflow },
    env,
    fixtures({ noLog: true }).read,
  );
  assert.match(b.warnings[0], /incomplete/);
});
test("requests refuse untrusted addresses, unknown fields and path traversal", async () => {
  for (const x of [
    {},
    { url: "http://example.org" },
    { airflow: { dag: "pay", run: "../incorrect" } },
    { github: { repo: "../secret" } },
    { github: { repo: "a/b", ref: "../main" } },
    { dbt: { mode: "core", path: "/tmp" } },
    { dbt: { mode: "cloud", run: "3?" } },
  ])
    assert.throws(() => requestSpec(x));
  const f = fixtures();
  for (const [s, c] of [
    [{ dbt: spec.dbt }, { DBT_CLOUD_HOST: "evil.example" }],
    [{ github: spec.github }, { INCIDENT_GITHUB_REPO: "another/repo" }],
    [{ airflow: spec.airflow }, { AIRFLOW_URL: "http://untrusted.example" }],
    [
      { airflow: spec.airflow },
      { AIRFLOW_URL: "https://user:pass@untrusted.example" },
    ],
  ])
    await assert.rejects(collect(s, { ...env, ...c }, f.read));
  assert.equal(f.visits.length, 0);
});
test("public repo omits private token even when set", async () => {
  const f = fixtures();
  await collect({ github: { repo: "sample/payments" } }, env, f.read);
  assert.equal(f.visits[0].init.headers.Authorization, undefined);
});
test("bounded responses and safe errors", async () => {
  for (const [response, re] of [
    [new Response("SECRET_TEST", { status: 401 }), /401/],
    [new Response("SECRET_TEST", { status: 429 }), /Rate limit/],
    [new Response("SECRET_TEST"), /limit/],
    [new Response("x"), /JSON/],
  ]) {
    await assert.rejects(
      readRemote(
        "Source",
        "https://irrelevant.test",
        "",
        4,
        async () => response,
      ),
      (e) => re.test(e.message) && !e.message.includes("SECRET_TEST"),
    );
  }
});
test("dbt Core re-reads only the approved pair, refuses symlinks", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "incident-"));
  try {
    const cfg = { DBT_TARGET_DIR: root },
      s = { dbt: { mode: "core" } };
    const save = (name, x) =>
      fs.writeFileSync(path.join(root, name), JSON.stringify(x));
    save("manifest.json", art("manifest.json"));
    const r = art("run_results.json");
    save("run_results.json", r);
    const check = async () => analyze((await collect(s, cfg)).pack);
    assert.equal((await check()).primary, "unknown");
    r.results[0].status = "error";
    r.results[0].message = "ACCESS_DENIED";
    save("run_results.json", r);
    assert.equal((await check()).primary, "permission");
    fs.unlinkSync(path.join(root, "manifest.json"));
    await assert.rejects(check());
    if (process.platform !== "win32") {
      fs.symlinkSync("run_results.json", path.join(root, "manifest.json"));
      await assert.rejects(check());
    }
  } finally {
    fs.rmSync(root, { force: true, recursive: true });
  }
});
