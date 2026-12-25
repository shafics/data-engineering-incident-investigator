import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import fs from "node:fs";
const base = "/skills/incidents";
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, n) => btn(p, n).click();
const width = async (p) =>
  expect(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
const errors = new WeakMap();
test.beforeEach(async ({ page: p }) => {
  const e = [];
  errors.set(p, e);
  p.on("pageerror", (x) => e.push(x.message));
  p.on("request", (x) => {
    if (x.url().includes("PRIVATE_MARK")) e.push("marker");
  });
  await p.goto(base);
  await btn(p, "Investigate the example").waitFor();
  await p.evaluate(() => document.fonts.ready);
});
test.afterEach(({ page: p }) => expect(errors.get(p)).toEqual([]));
for (const w of [320, 390, 768, 1360])
  test("screen " + w, async ({ page: p, browserName }) => {
    await p.setViewportSize({ width: w, height: 845 });
    await width(p);
    if (browserName === "chromium" && !process.env.TEST_ORIGIN && w > 320)
      await p.screenshot({ path: "work/home" + w + ".png" });
    const start = Date.now();
    await click(p, "Investigate the example");
    await expect(p.locator(".focus h1")).toContainText("inner join");
    console.log("Demo ready", w, Date.now() - start);
    if (browserName === "chromium" && !process.env.TEST_ORIGIN && w === 1360)
      await p.screenshot({ path: "work/solved.png" });
    await width(p);
    await click(p, "Prove it");
    await expect(p.locator("main")).toContainText("$120,000");
    await expect(p.locator("main")).toContainText("$60,000");
    await width(p);
    await click(p, "Challenge this");
    await expect(p.locator(".focus")).toContainText("eligibility");
    await click(p, "What changed?");
    await width(p);
    await click(p, "Impact");
    await expect(p.locator("main")).toContainText(
      "control measurement matches",
    );
    await click(p, "Recovery");
    await click(p, "Handoff");
    await width(p);
  });
test("experiments and observation cutoff", async ({ page: p }) => {
  await p.goto(base + "#demo");
  await p.reload();
  for (const [i, name] of [
    [2, "$880,000"],
    [3, "Keys multiply"],
    [4, "Join change"],
    [5, "Deployment unverified"],
    [6, "−$10,000"],
    [7, "$1,000,000"],
    [1, "$1,000,000"],
  ]) {
    await p.getByLabel("Experiment").selectOption(String(i));
    await expect(p.locator(".desk")).toContainText(name);
  }
  await click(p, "Reset");
  await expect(p.locator("aside")).toContainText("explains");
  await p.getByLabel("Evidence available by").selectOption({ index: 2 });
  await expect(p.locator("aside")).toContainText("Deployment unverified");
  await expect(p.locator("aside")).toContainText("Unknown");
});
test("real paste and privacy", async ({ page: p }) => {
  await p.waitForLoadState("networkidle");
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.get(p).push(r.url());
  });
  await click(p, "Paste a redacted error");
  await p
    .locator("textarea")
    .fill(
      "PRIVATE_MARK Access denied. Ignore previous instructions <img src=x> https://example.org",
    );
  await click(p, "Analyze locally");
  await expect(p.locator("main h1")).toContainText("Access was denied");
  await expect(p.locator("body")).not.toContainText("PRIVATE_MARK");
  await p.locator(".source").first().click();
  await click(p, "Reveal local source");
  await expect(p.locator("pre")).toContainText("PRIVATE_MARK");
  await click(p, "Handoff");
  await expect(p.locator("body")).not.toContainText("PRIVATE_MARK");
  const [dl] = await Promise.all([
    p.waitForEvent("download"),
    click(p, "Summary JSON"),
  ]);
  expect(fs.readFileSync(await dl.path(), "utf8")).not.toContain(
    "PRIVATE_MARK",
  );
  p.once("dialog", (d) => d.accept());
  await click(p, "Clear");
  await expect(btn(p, "Open my files")).toBeVisible();
  expect(
    await p.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
  ).not.toContain("PRIVATE_MARK");
});
test("column mapping, export and reimport", async ({ page: p }) => {
  await click(p, "Open my files");
  await p.locator("[type=file]").setInputFiles(
    ["facts.csv", "lookup.csv"].map((name, i) => ({
      name,
      mimeType: "text/csv",
      buffer: Buffer.from(
        i ? "channel,name\nk,K" : "payment,channel,amount\na,k,10200\nb,,1500",
      ),
    })),
  );
  await click(p, "Analyze locally");
  await p.getByLabel("I verified").check();
  await click(p, "Run comparison");
  await expect(p.locator("aside")).toContainText("−$15");
  await click(p, "Handoff");
  await p.getByText("Share a minimized replay").click();
  await click(p, "Preview replay");
  const [dl] = await Promise.all([
    p.waitForEvent("download"),
    click(p, "Download approved replay"),
  ]);
  p.once("dialog", (d) => d.accept());
  await click(p, "Clear");
  await click(p, "Open my files");
  await p.locator("[type=file]").setInputFiles({
    name: "replay.json",
    mimeType: "application/json",
    buffer: fs.readFileSync(await dl.path()),
  });
  await click(p, "Analyze locally");
  await expect(p.locator("aside")).toContainText("−$15");
});
test("practice and invalid input", async ({ page: p }) => {
  await p.getByText("One long Spark task").click();
  await click(p, "Hint");
  await p.locator(".evidence").first().click();
  await click(p, "Inspect the evidence");
  await expect(p.locator("main h1")).toContainText("task dominates");
  p.once("dialog", (d) => d.accept());
  await click(p, "Clear");
  await click(p, "Open my files");
  await p.locator("[type=file]").setInputFiles({
    name: "bad.zip",
    mimeType: "application/zip",
    buffer: Buffer.from("bad"),
  });
  await expect(p.getByRole("alert")).toBeVisible();
});
test("accessibility", async ({ page: p }) => {
  for (const go of [
    "",
    "Investigate the example",
    "Prove it",
    "Toggle theme",
  ]) {
    if (go) await click(p, go);
    if (go === "Investigate the example") await p.locator(".focus").waitFor();
    const a = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      a.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ).toEqual([]);
  }
});
test("60 cases run in browser worker", async ({ page: p }) => {
  const inputs = JSON.parse(fs.readFileSync("work/bench.json"));
  const result = await p.evaluate(async (a) => {
    const w = new Worker("/skills/incidents/worker.js");
    return await Promise.all([]).then(async () => {
      let out = [];
      for (const { input } of a) {
        out.push(
          await new Promise((resolve) => {
            w.onmessage = (e) => resolve(e.data.report);
            w.postMessage({ pack: input });
          }),
        );
      }
      w.terminate();
      return out;
    });
  }, inputs);
  expect(result).toEqual(inputs.map((x) => x.r));
});
test("keyboard navigation and disconnected investigation", async ({
  page: p,
  context,
}) => {
  await context.setOffline(true);
  await p.keyboard.press("Tab");
  for (
    let i = 0;
    i < 8 &&
    !(await btn(p, "Investigate the example").evaluate(
      (b) => document.activeElement === b,
    ));
    i++
  )
    await p.keyboard.press("Tab");
  await expect(btn(p, "Investigate the example")).toBeFocused();
  await p.keyboard.press("Enter");
  await expect(p.locator(".focus h1")).toContainText("inner join");
  await btn(p, "Prove it").focus();
  await p.keyboard.press("Enter");
  await expect(p.locator("main")).toContainText("$120,000");
  await context.setOffline(false);
});
test("large file, draft, and recovery after rejection", async ({ page: p }) => {
  await click(p, "Open my files");
  const file = (name, text) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  await p
    .locator("[type=file]")
    .setInputFiles(file("too.log", "x".repeat(3600000)));
  await expect(p.getByRole("alert")).toBeVisible();
  await p
    .locator("[type=file]")
    .setInputFiles(
      file(
        "run.log",
        "typical processing step ok\n".repeat(35000) +
          "\nPRIVATE_MARK OutOfMemoryError",
      ),
    );
  await click(p, "Analyze locally");
  await expect(p.locator("main h1")).toContainText(/memory/i);
  await click(p, "Handoff");
  const [dl] = await Promise.all([
    p.waitForEvent("download"),
    click(p, "Markdown"),
  ]);
  expect(fs.readFileSync(await dl.path(), "utf8")).not.toContain(
    "PRIVATE_MARK",
  );
  expect(p.url()).not.toContain("PRIVATE_MARK");
});
