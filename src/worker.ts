import { analyze } from "./engine.ts";
import { importCase } from "./share.ts";
self.onmessage = async ({ data }) => {
  try {
    const p = data.pack ?? importCase(data.files);
    self.postMessage({ report: await analyze(p, data.time), pack: p });
  } catch {
    self.postMessage({ error: true });
  }
};
