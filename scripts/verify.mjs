import { unzipSync } from "fflate";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import assert from "node:assert/strict";
import { sample } from "../src/demo.ts";
const root = path.resolve("work/clean");
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(root, { recursive: true });
function read(file) {
  return fs.readFileSync(file, "utf8");
}
for (const name of ["offline", "skill", "cli"]) {
  const data = unzipSync(fs.readFileSync("release/incident-" + name + ".zip"));
  for (const [k, v] of Object.entries(data)) {
    assert.ok(!k.includes("..") && !path.isAbsolute(k));
    const out = path.join(root, k);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, v);
  }
}
for (const dir of ["release", "dist"]) {
  for (const row of read(dir + "/SHA256SUMS.txt")
    .trim()
    .split("\n")) {
    const [hash, n] = row.split("  ");
    const data = fs.readFileSync(dir + "/" + n);
    assert.equal(createHash("sha256").update(data).digest("hex"), hash);
    if (dir === "dist")
      assert.deepEqual(data, fs.readFileSync(path.join(root, dir, n)));
  }
}
const site = spawn(process.execPath, ["scripts/serve.mjs"], {
  cwd: root,
  stdio: "inherit",
});
try {
  let success = false;
  for (let i = 0; i < 40 && !success; i++) {
    await new Promise((r) => setTimeout(r, 75));
    try {
      const res = await fetch("http://127.0.0.1:4328/skills/incidents");
      success = res.ok && (await res.text()) === read("dist/index.html");
    } catch {}
  }
  assert.ok(success && site.exitCode === null);
} finally {
  site.kill();
}
const run = (bin, args, status = 0) => {
  const result = spawnSync(process.execPath, [bin, ...args.split(" ")], {
    cwd: root,
    encoding: "utf8",
    timeout: 7000,
    maxBuffer: 5000000,
  });
  assert.equal(result.status, status, args + " " + result.stderr.slice(0, 200));
  return result.stdout;
};
const cli = "incident.cjs",
  skill = "data-engineering-incident-investigator/scripts/incident.cjs";
const write = (f, v) => fs.writeFileSync(path.join(root, f), JSON.stringify(v));
const inputs = JSON.parse(read("work/bench.json"));
assert.equal(inputs.length, 60);
for (const { input, r } of inputs) {
  write("item.json", input);
  for (const bin of [cli, skill])
    assert.deepEqual(JSON.parse(run(bin, "analyze --case item.json")), r);
}
for (let v = 0; v < 8; v++) {
  const data = sample(v);
  write("variant.json", data);
  const out = JSON.parse(run(cli, "analyze --case variant.json"));
  assert.equal(out.complete, v === 0);
  assert.equal(
    out.proof?.residual,
    [
      "0",
      "-18000000",
      "-6000000",
      "-44000000",
      undefined,
      "0",
      "-1000000",
      "-18000000",
    ][v],
  );
}
for (const file of ["manifest.json", "run_results.json"]) {
  const f = sample().files.find((x) => x.name === file);
  fs.writeFileSync(path.join(root, file), f.text);
}
for (const target of [cli, skill]) {
  const result = spawnSync(process.execPath, [target, "live", "--dbt-core"], {
    cwd: root,
    env: { ...process.env, DBT_TARGET_DIR: root },
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).sources[0].source, "dbt Core");
}
run(cli, "demo --case green-revenue --out ./demo");
run(cli, "analyze --case ./demo/case.json --format json --out report.json");
run(cli, "explain --report report.json --format md --out handoff.md");
assert.match(read(root + "/handoff.md"), /\$820,000/);
const verify = "verify --case ./demo/case.json --report report.json";
assert.equal(JSON.parse(run(cli, verify)).verified, true);
run(cli, "analyze --case demo/case.json --out report.json", 2);
assert.doesNotMatch(
  run(cli, "redact --case demo/case.json --preview"),
  /settled|partner|payment_id/,
);
const changed = sample();
changed.files[0].text += "\n";
write("demo/case.json", changed);
run(cli, verify, 1);
write("demo/case.json", sample(4));
run(cli, verify, 1);
write("checks.json", { version: 1, checks: ["unique", "coverage", "sum"] });
for (const v of [0, 1, 3, 4, 7]) {
  write("new.json", sample(v));
  run(
    cli,
    "verify --case new.json --checks checks.json",
    [1, 7].includes(v) ? 0 : 1,
  );
}
const file = "task.log";
fs.writeFileSync(root + "/" + file, "access denied");
write("list.json", { version: 1, paths: [file] });
assert.equal(
  JSON.parse(run(cli, "analyze --case list.json")).primary,
  "permission",
);
if (process.platform !== "win32") fs.symlinkSync(file, root + "/link.log");
for (const n of [
  "../task.log",
  "https://host/task.log",
  ".env",
  "link.log",
  "folder/task.log",
]) {
  write("list.json", { version: 1, paths: [n] });
  run(cli, "analyze --case list.json", 2);
}
console.log(
  "Archives, checksums, offline HTTP, CLI and skill parity on 60 cases, safety, verification and recovery checks passed.",
);
