import { z } from "zod";
import { type Pack, type Source, validatePack } from "./replay.ts";
import { patterns } from "./rules.ts";

export class LiveError extends Error {}
export function need(x: unknown, message: string): asserts x {
  if (!x) throw new LiveError(message);
}
const repoPart = "[A-Za-z0-9_.-]+";
const repo = z
  .string()
  .max(200)
  .regex(new RegExp("^" + repoPart + "/" + repoPart + "$"))
  .refine((x) => !x.split("/").some((s) => s === "." || s === ".."));
const ref = z
  .string()
  .max(200)
  .regex(/^[\w.-]+(?:\/[\w.-]+)*$/)
  .refine((x) => !x.split("/").some((s) => s === "." || s === ".."));
const key = z
  .string()
  .max(250)
  .regex(/^[a-zA-Z0-9_~+-][\w+.:~=-]*$/);
export const liveSchema = z
  .strictObject({
    github: z
      .strictObject({
        repo,
        ref: ref.default("HEAD"),
        private: z.boolean().default(false),
      })
      .optional(),
    dbt: z
      .discriminatedUnion("mode", [
        z.strictObject({ mode: z.literal("core") }),
        z.strictObject({
          mode: z.literal("cloud"),
          run: z.string().regex(/^[1-9]\d{0,17}$/),
        }),
      ])
      .optional(),
    airflow: z
      .strictObject({ dag: key, run: key, logs: z.boolean().default(false) })
      .optional(),
  })
  .refine((x) => x.github || x.dbt || x.airflow);
export type RequestSpec = z.infer<typeof liveSchema>;
export type Bundle = {
  pack: Pack;
  items: { source: string; details: string; at: string }[];
  warnings: string[];
};
export function requestSpec(input: unknown) {
  const result = liveSchema.safeParse(input);
  need(
    result.success,
    "Check the repository, ref, numeric dbt run or Airflow identifiers. Select at least one source.",
  );
  return result.data;
}
export function message(e: unknown) {
  return e instanceof LiveError
    ? e.message
    : "Cannot read this source. Check access, the response format and request limits.";
}
export type Read = typeof fetch;
export async function readRemote(
  service: string,
  url: string,
  auth: string,
  limit: number,
  read: Read = fetch,
  signal?: AbortSignal,
  log = false,
) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (auth) headers.Authorization = auth;
  const timeout = AbortSignal.timeout(20000);
  try {
    const res = await read(url, {
      method: "GET",
      headers,
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) {
      await res.body?.cancel();
      const reason =
        res.status === 429 || res.headers.get("x-ratelimit-remaining") === "0"
          ? "Rate limit reached. Try again later."
          : res.status === 401 || res.status === 403
            ? "Check read permissions or renew the token locally."
            : res.status === 404
              ? "Check the selected resource and access."
              : "Check the service and try again.";
      throw new LiveError(service + " · HTTP " + res.status + ". " + reason);
    }
    need(res.body, service + " returned no data.");
    const rd = res.body.getReader(),
      decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0,
      text = "";
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) {
        await rd.cancel();
        throw new LiveError(
          service + " exceeded the response limit. Select a smaller run.",
        );
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const next = !!res.headers.get("link")?.includes('rel="next"');
    try {
      return { data: JSON.parse(text), next };
    } catch {
      if (log && text.trim() && !text.trim().startsWith("<"))
        return { data: text, next };
      throw new LiveError(
        service + " did not return supported JSON. Check API access.",
      );
    }
  } catch (e) {
    if (e instanceof LiveError) throw e;
    throw new LiveError(
      service +
        (signal?.aborted
          ? " request cancelled."
          : timeout.aborted
            ? " timed out."
            : " is unreachable. Check connectivity, TLS and the API address. Redirects are blocked."),
    );
  }
}
export const liveFile = (name: string, data: unknown, at: string): Source => ({
  name,
  text: JSON.stringify(data),
  at,
});
export const now = () => new Date().toISOString();
export const sha = (v: unknown) =>
  typeof v === "string" && /^[0-9a-f]{40}$/i.test(v)
    ? v.toLowerCase()
    : undefined;
export const diagnostic = (s: unknown) =>
  typeof s === "string"
    ? patterns.find(([, re]) => re.test(s.slice(0, 4000)))?.[0]
    : undefined;
export async function githubSource(
  sel: NonNullable<RequestSpec["github"]>,
  auth = "",
  read: Read = fetch,
  signal?: AbortSignal,
) {
  const url =
    "https://api.github.com/repos/" +
    sel.repo +
    "/commits/" +
    encodeURIComponent(sel.ref);
  const { data: o, next } = await readRemote(
    "GitHub",
    url,
    auth,
    8000000,
    read,
    signal,
  );
  const id = sha(o?.sha);
  need(
    id && Array.isArray(o.files) && (!sha(sel.ref) || sha(sel.ref) === id),
    "GitHub returned a missing or mismatched commit.",
  );
  let sql = 0,
    join = 0,
    filter = 0,
    missing = 0;
  for (const f of o.files) {
    if (!/\.sql$/i.test(f?.filename)) continue;
    sql++;
    if (typeof f.patch !== "string") {
      missing++;
      continue;
    }
    const lines = f.patch.split("\n");
    const removed = lines.filter((s: string) => s.startsWith("-")).join("\n");
    const added = lines.filter((s: string) => s.startsWith("+")).join("\n");
    if (
      /\bleft(?:\s+outer)?\s+join\b/i.test(removed) &&
      /\binner\s+join\b/i.test(added)
    )
      join++;
    if (/\bwhere\b/i.test(removed) && /\bwhere\b/i.test(added)) filter++;
  }
  const at = now(),
    warnings: string[] = [];
  if (next || missing || o.files.length >= 300)
    warnings.push(
      "Partial GitHub diff. Additional files or SQL patches may be unavailable.",
    );
  const details =
    id.slice(0, 12) +
    " · " +
    o.files.length +
    " changed files · " +
    (sql
      ? sql + " SQL · " + join + " join edits · " + filter + " filter edits"
      : "No SQL files in the returned diff");
  return {
    id,
    files: [
      liveFile(
        "github-commit.json",
        {
          incidentSource: "github",
          sha: id,
          files: o.files.length,
          sql,
          join,
          filter,
        },
        at,
      ),
    ],
    items: [{ source: "GitHub", details, at }],
    warnings,
  };
}
export function cloudPair(
  manifest: any,
  results: any,
  source: "dbt Core" | "dbt Cloud",
  run?: string,
  commit?: string,
) {
  const schema = (o: any) => o?.metadata?.dbt_schema_version;
  need(
    typeof schema(manifest) === "string" &&
      schema(manifest).endsWith("/manifest/v12.json") &&
      schema(results)?.endsWith("/run-results/v6.json") &&
      manifest.nodes &&
      Array.isArray(results.results),
    "Expected dbt manifest v12 and run_results v6.",
  );
  const invocation = manifest.metadata.invocation_id;
  need(
    typeof invocation === "string" &&
      invocation.length &&
      invocation === results.metadata.invocation_id,
    "The dbt files belong to different or unidentified invocations. Collect the same completed step.",
  );
  const nodes = Object.create(null);
  const entries = Object.entries<any>(manifest.nodes);
  need(
    entries.length + results.results.length <= 3600,
    "This dbt run exceeds 3,600 observations. Use smaller authorized extracts.",
  );
  for (const [id, n] of entries) {
    need(
      n &&
        (!n.unique_id || id === n.unique_id) &&
        Array.isArray(n.depends_on?.nodes ?? []),
      "The dbt manifest has an invalid node.",
    );
    nodes[id] = {
      depends_on: { nodes: n.depends_on?.nodes ?? [] },
      compiled_code: !!n.compiled_code,
    };
  }
  const rows = results.results.map((r: any) => {
    need(
      typeof r.unique_id === "string" && typeof r.status === "string",
      "Invalid dbt result.",
    );
    return {
      unique_id: r.unique_id,
      status: r.status,
      execution_time: r.execution_time,
      diagnostic: diagnostic(r.message),
    };
  });
  const metadata = (o: any) => ({
    dbt_schema_version: schema(o),
    invocation_id: invocation,
  });
  const failed = rows.filter((x: any) =>
    ["error", "fail", "runtime error"].includes(x.status),
  ).length;
  const at = now();
  const details =
    (run ? "Run " + run + " · " : "") +
    rows.length +
    " results · " +
    failed +
    " failed · " +
    entries.length +
    " nodes";
  return {
    id: commit,
    files: [
      liveFile("manifest.json", { metadata: metadata(manifest), nodes }, at),
      liveFile(
        "run_results.json",
        { metadata: metadata(results), results: rows },
        at,
      ),
      liveFile(
        "dbt-source.json",
        { incidentSource: "dbt", count: rows.length, failed, commit, run },
        at,
      ),
    ],
    items: [{ source, details, at }],
    warnings: rows.length
      ? []
      : ["No dbt results were returned. Verify the run step."],
  };
}
export function finish(parts: (BundlePart | undefined)[]): Bundle {
  const actual = parts.filter((p): p is BundlePart => !!p);
  need(actual.length, "Choose a source.");
  const warnings = actual.flatMap((x) => x.warnings),
    items = actual.flatMap((x) => x.items),
    files = actual.flatMap((x) => x.files);
  const g = actual.find((x) => x.items[0]?.source === "GitHub"),
    d = actual.find((x) => x.items[0]?.source === "dbt Cloud");
  if (g && d) {
    const same = !!d.id && g.id === d.id;
    if (!same)
      warnings.push(
        d.id
          ? "GitHub and dbt Cloud commit SHAs differ. Treat these as separate changes."
          : "The dbt run lacks a full Git SHA. Deployment linkage is unknown.",
      );
    else
      items.push({
        source: "Commit check",
        details:
          "GitHub and dbt Cloud identify the same commit. Causation is unverified.",
        at: now(),
      });
  }
  if (actual.length > 1)
    warnings.push(
      "Verify the environment and interval across these sources. Collection times are not execution times.",
    );
  if (warnings.length)
    files.push(
      liveFile(
        "collection.json",
        { incidentSource: "collection", warnings },
        now(),
      ),
    );
  try {
    return { pack: validatePack({ version: 1, files }), items, warnings };
  } catch {
    throw new LiveError(
      "The combined evidence exceeds the case limits. Narrow the run or collect sources separately.",
    );
  }
}
export type BundlePart = {
  files: Source[];
  items: Bundle["items"];
  warnings: string[];
  id?: string;
};
