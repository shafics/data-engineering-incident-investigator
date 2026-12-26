import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import fs from "node:fs";
const base = "/skills/incidents";
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const noOverflow = async (p) =>
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
test("public GitHub, rate limits and recovery on refresh", async ({
  page: p,
  browserName,
}) => {
  await p.goto(base);
  await btn(p, "Connect live sources").click();
  await expect(p.locator("h1")).toHaveText("Connect live sources");
  if (browserName === "chromium")
    await p.screenshot({ path: "work/connect.png", fullPage: true });
  const a = await new AxeBuilder({ page: p })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(a.violations.map((x) => x.id)).toEqual([]);
  await p.setViewportSize({ width: 340, height: 810 });
  await noOverflow(p);
  await p.getByLabel("Repository", { exact: true }).fill("test/team");
  let n = 0;
  await p.route(
    "https://api.github.com/repos/test/team/commits/main",
    async (r) => {
      expect(r.request().method()).toBe("GET");
      expect(r.request().headers().authorization).toBeUndefined();
      n++;
      const headers = { "access-control-allow-origin": "*" };
      if (n === 2)
        return r.fulfill({ status: 429, headers, body: "DO_NOT_LEAK" });
      await r.fulfill({
        headers,
        json: {
          sha: (n === 1 ? "a" : "b").repeat(40),
          files:
            n === 1
              ? [
                  {
                    filename: "d.sql",
                    patch: "-left join eligible\n+inner join eligible",
                  },
                ]
              : [],
        },
      });
    },
  );
  await btn(p, "Fetch and investigate").click();
  await expect(p.locator("main h1")).toHaveText(
    "Join change needs verification",
  );
  await noOverflow(p);
  await btn(p, "Refresh evidence").click();
  await expect(p.getByRole("alert")).toContainText("previous snapshot");
  await expect(p.locator("body")).not.toContainText("DO_NOT_LEAK");
  await btn(p, "Refresh evidence").click();
  await expect(p.locator("main h1")).toHaveText("Insufficient evidence");
  await expect(p.locator("body")).toContainText("bbbbbbbbbbbb");
  await btn(p, "Edit sources").click();
  await expect(p.getByLabel("Repository", { exact: true })).toHaveValue(
    "test/team",
  );
});
test("private localhost session collects Core and Airflow and rejects other origins", async ({
  page: p,
}) => {
  const path = fs.mkdtempSync("work/dbt-test-");
  const pack = JSON.parse(fs.readFileSync("dist/example.json"));
  for (const file of pack.files)
    if (["manifest.json", "run_results.json"].includes(file.name))
      fs.writeFileSync(path + "/" + file.name, file.text);
  let reads = 0,
    auth = true;
  const api = createServer((req, res) => {
    reads++;
    auth &&=
      req.headers.authorization === "Bearer FAKE_SECRET" &&
      req.method === "GET";
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        total_entries: 1,
        task_instances: [
          {
            dag_id: "sales",
            dag_run_id: "w1",
            task_id: "daily",
            try_number: 1,
            state: "failed",
          },
        ],
      }),
    );
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const child = spawn(process.execPath, ["work/incident.cjs", "serve"], {
    env: {
      ...process.env,
      DBT_TARGET_DIR: path,
      AIRFLOW_URL: "http://127.0.0.1:" + api.address().port,
      AIRFLOW_TOKEN: "FAKE_SECRET",
      NO_PROXY: "127.0.0.1,localhost",
    },
  });
  try {
    const lines = createInterface({ input: child.stdout });
    let url;
    for await (const line of lines) {
      if (line.startsWith("http://")) {
        url = line;
        break;
      }
    }
    const origin = new URL(url).origin;
    const key = url.split("session=")[1];
    const post = async (originHeader, token) =>
      fetch(origin + base + "/config", {
        method: "POST",
        headers: {
          origin: originHeader,
          "content-type": "application/json",
          "x-incident-session": token,
        },
        body: "{}",
      });
    expect((await post("https://outside.invalid", key)).status).toBe(403);
    expect((await post(origin, "wrong")).status).toBe(403);
    expect(await (await post(origin, key)).text()).not.toContain("FAKE_SECRET");
    await p.goto(url);
    await expect(p.getByText("Configured", { exact: true })).toHaveCount(2);
    expect(p.url().includes(key)).toBe(false);
    await p.getByLabel("Artifact source").selectOption("core");
    await p.getByLabel("Read task instances").check();
    await p.getByLabel("DAG ID", { exact: true }).fill("sales");
    await p.getByLabel("DAG run ID", { exact: true }).fill("w1");
    await btn(p, "Fetch and investigate").click();
    await expect(p.locator("main h1")).toContainText("Task failure");
    await expect(p.locator(".live-result")).toContainText("dbt Core");
    await expect(p.locator(".live-result")).toContainText("Airflow");
    await expect(p.locator("body")).not.toContainText("FAKE_SECRET");
    await btn(p, "Refresh evidence").click();
    await expect.poll(() => reads).toBe(2);
    expect(auth).toBe(true);
  } finally {
    child.kill();
    api.close();
    fs.rmSync(path, { recursive: true, force: true });
  }
});
