import http from "node:http";
import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { capabilities, collect } from "./providers.ts";
import { message } from "./live.ts";
declare const LOCAL_ASSETS: string;

// This process listens only on loopback. The session key never enters a query string or a cookie.
export function serve() {
  const key = randomBytes(32).toString("hex");
  const assets = JSON.parse(
    gunzipSync(Buffer.from(LOCAL_ASSETS, "base64")).toString("utf8"),
  );
  const base = "/skills/incidents";
  let origin = "",
    running = false;
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    function send(status: number, o: unknown) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(o));
    }
    if (
      "http://" + req.headers.host !== origin ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return send(403, {});
    if (req.method === "GET") {
      const file =
        req.url === base || req.url === base + "/"
          ? "index.html"
          : req.url?.startsWith(base + "/")
            ? req.url.slice(base.length + 1)
            : "";
      if (!Object.hasOwn(assets, file)) return send(404, {});
      res.setHeader(
        "Content-Type",
        file.endsWith(".html")
          ? "text/html; charset=utf-8"
          : file.endsWith(".css")
            ? "text/css"
            : "text/javascript",
      );
      return res.end(assets[file]);
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      req.headers["x-incident-session"] !== key ||
      req.headers["content-type"] !== "application/json"
    )
      return send(403, {});
    if (req.url === base + "/config")
      return send(200, capabilities(process.env));
    if (req.url !== base + "/collect") return send(404, {});
    if (running)
      return send(409, {
        error: "Another collection is running. Wait for it to finish.",
      });
    running = true;
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    try {
      let size = 0,
        body = "";
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) return send(413, {});
        body += chunk.toString("utf8");
      }
      const b = await collect(
        JSON.parse(body),
        process.env,
        fetch,
        controller.signal,
      );
      send(200, b);
    } catch (e) {
      send(400, { error: message(e) });
    } finally {
      running = false;
    }
  });
  server.requestTimeout = 15000;
  server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error();
    origin = "http://127.0.0.1:" + addr.port;
    console.log(
      "Private local session. Open this URL on this device. Keep it private. Ctrl+C stops access.",
    );
    console.log(origin + base + "#session=" + key);
  });
}
