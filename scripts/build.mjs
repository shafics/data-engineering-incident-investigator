import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import fs from "node:fs";
import { zipSync } from "fflate";
import { z } from "zod";
import { sample } from "../src/demo.ts";
import { packSchema } from "../src/replay.ts";
import { createHash } from "node:crypto";
process.env.TZ = "UTC";
const read = fs.readFileSync,
  write = fs.writeFileSync;
const folder = "skills/data-engineering-incident-investigator";
for (const d of ["dist", "release"]) {
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d);
}
fs.mkdirSync("work", { recursive: true });
for (const file of ["worker", "app", "cli"]) {
  const cli = file === "cli";
  await build({
    entryPoints: ["src/" + file + (file === "app" ? ".tsx" : ".ts")],
    define: {
      LOCAL_ASSETS: cli
        ? JSON.stringify(
            gzipSync(
              JSON.stringify(
                Object.fromEntries(
                  ["index.html", "app.css", "app.js", "worker.js"].map((n) => [
                    n,
                    read(n === "index.html" ? n : "dist/" + n, "utf8"),
                  ]),
                ),
              ),
            ).toString("base64"),
          )
        : '""',
      BUNDLED_ENGINE:
        file === "app" ? JSON.stringify(read("dist/worker.js", "utf8")) : '""',
    },
    minify: true,
    jsx: "automatic",
    platform: cli ? "node" : "browser",
    format: cli ? "cjs" : "esm",
    target: cli ? "node24" : "es2022",
    bundle: true,
    loader: { ".woff2": "dataurl" },
    outfile: cli ? "work/incident.cjs" : "dist/" + file + ".js",
    banner: cli ? { js: "#!/usr/bin/env node" } : {},
    legalComments: "inline",
  });
}
write("dist/example.json", JSON.stringify(sample(), null, 2) + "\n");
write("dist/schema.json", JSON.stringify(z.toJSONSchema(packSchema), null, 2));
for (const f of ["index.html", "LICENSE"])
  fs.copyFileSync(f, "dist/" + (f === "LICENSE" ? "license.txt" : f));
if (fs.existsSync("docs/preview.png"))
  fs.copyFileSync("docs/preview.png", "dist/preview.png");
let deps = Object.keys(JSON.parse(read("package.json")).dependencies).concat([
  "react-dom",
  "scheduler",
]);
const licenses = [...new Set(deps)]
  .map((name) => {
    const loc = "node_modules/" + name + "/",
      file = fs.readdirSync(loc).find((x) => /^licen[sc]e(\.|$)/i.test(x));
    if (!file) throw Error(name);
    return name + "\n" + read(loc + file, "utf8");
  })
  .join("\n\n");
write("dist/notices.txt", licenses);
const zip = (data) =>
  zipSync(data, { level: 6, mtime: new Date("2026-01-01T12:00:00Z") });
const common = {
  LICENSE: read("LICENSE"),
  "notices.txt": read("dist/notices.txt"),
  "references/integrations.md": read("docs/integrations.md"),
  "references/adapters.md": read("docs/adapters.md"),
  "references/case.json": read("dist/example.json"),
  "references/schema.json": read("dist/schema.json"),
};
const skill = {
  ...common,
  "SKILL.md": read(folder + "/SKILL.md"),
  "scripts/incident.cjs": read("work/incident.cjs"),
};
write(
  "dist/incident-skill.zip",
  zip(
    Object.fromEntries(
      Object.entries(skill).map(([k, v]) => [
        "data-engineering-incident-investigator/" + k,
        v,
      ]),
    ),
  ),
);
write(
  "dist/incident-cli.zip",
  zip({
    ...common,
    "incident.cjs": read("work/incident.cjs"),
    "package.json": Buffer.from(
      JSON.stringify({
        name: "depthfirst-incident-local",
        version: "1.1.0",
        bin: { incident: "incident.cjs" },
      }),
    ),
    "START.txt": Buffer.from(
      "Use Node 24. Run node incident.cjs serve for the private live connectors or node incident.cjs demo for the offline example. To use the incident command install this folder with npm install -g . --offline or npm link on a machine you manage. See references/adapters.md.",
    ),
  }),
);
const sorted = () => fs.readdirSync("dist").sort();
const sums = (dir) =>
  fs
    .readdirSync(dir)
    .sort()
    .map(
      (f) =>
        createHash("sha256")
          .update(read(dir + "/" + f))
          .digest("hex") +
        "  " +
        f,
    )
    .join("\n") + "\n";
write("dist/SHA256SUMS.txt", sums("dist"));
write(
  "release/incident-offline.zip",
  zip({
    ...Object.fromEntries(
      sorted().map((f) => ["dist/" + f, read("dist/" + f)]),
    ),
    "scripts/serve.mjs": read("scripts/serve.mjs"),
    "vercel.json": read("vercel.json"),
    "START.txt": Buffer.from(
      "With Node 24 run node scripts/serve.mjs from this directory. Open http://127.0.0.1:4328/skills/incidents. Stop with Ctrl+C.",
    ),
  }),
);
for (const f of [
  "incident-cli.zip",
  "incident-skill.zip",
  "example.json",
  "schema.json",
])
  fs.copyFileSync("dist/" + f, "release/" + f);
write("release/SHA256SUMS.txt", sums("release"));
