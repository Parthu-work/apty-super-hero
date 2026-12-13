/**
 * Serves the DOM Readiness calibration corpus (this directory) on a random
 * loopback port with the e2e harness's `startServer`, so the corpus test and
 * the calibration script load the apps over HTTP like any other fixture.
 * URLs are `/<framework>/<release>/<screen path>`.
 */
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../../harness.mjs";

export const CORPUS_DIR = fileURLToPath(new URL(".", import.meta.url));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json",
  ".js": "text/javascript",
  ".css": "text/css",
};

export function startCorpusServer() {
  return startServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = normalize(join(CORPUS_DIR, path));
    if (!file.startsWith(CORPUS_DIR) || file.endsWith(sep)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
}

/** The URL of one screen of one release, e.g. `screenUrl(server, "jsf", "b", "orders.html")`. */
export function screenUrl(server, framework, release, path) {
  return `${server.origin}/${framework}/${release}/${path}`;
}
