/**
 * The 5.x Client build's match patterns, worked out by the Agent in
 * Chromium (ADM5-01, ADM5-04). The build runs in Node, whose `new URL`
 * keeps characters Chromium escapes (`*` becomes `%2A`), so the Agent's
 * port is run here, in the browser it ships in, against the build's own
 * steps run in Node; and its verdict on each pattern against Chromium's
 * own extension loader.
 *
 * Needs no build of the extension.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { chromiumPath, ROOT } from "./harness.mjs";

/** The build's steps, in Node as the build runs them (asset-downloads.service.ts:351-394). */
function builtInNode(url) {
  try {
    let normalized = url.trim();
    if (!normalized.includes("://")) normalized = `https://${normalized}`;
    const parsed = new URL(normalized);
    return `${parsed.protocol.slice(0, -1)}://${parsed.hostname}/*`;
  } catch {
    if (url.includes("://")) {
      const [protocol, rest] = url.split("://");
      const hostname = rest?.split("/")[0]?.split(":")[0];
      if (hostname) return `${protocol}://${hostname}/*`;
    }
    const hostname = url.split("/")[0]?.split(":")[0];
    return hostname ? `https://${hostname}/*` : undefined;
  }
}

async function bundleFrameCoverage() {
  const result = await build({
    stdin: {
      contents: `
import * as fc from "./frame-coverage.ts";
window.__frameCoverage = fc;
`,
      resolveDir: join(ROOT, "packages/browser-runtime/src/apty/diagnosis"),
      loader: "ts",
    },
    alias: {
      "@apty/agent-core": join(ROOT, "packages/agent-core/src/index.ts"),
      "@apty/dom-snapshot": join(ROOT, "packages/dom-snapshot/src/index.ts"),
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

const URLS = [
  "https://acme-*.example.com/",
  "https://*.example.com/",
  "*crm.example.test*",
  "https://a%2Ab.example.com/",
  "HTTPS://CRM.Example.com:8443/app",
  "crm.example.com",
  "https://bücher.example/",
  'https://a{b}"c.example.com/',
  " https://x.example.com/ ",
  "https://[bad/",
  "https://exa mple.com/",
  "https://a^b.example.com/",
  "file:///x",
  "https://",
];

describe("the 5.x Client build's match patterns, worked out in Chromium", () => {
  let browser;
  let page;

  before(async () => {
    browser = await chromium.launch({
      executablePath: chromiumPath(),
      headless: true,
    });
    page = await browser.newPage();
    await page.setContent("<!doctype html><title>units</title>");
    await page.addScriptTag({ content: await bundleFrameCoverage() });
  });

  after(async () => {
    await browser?.close();
  });

  it("R2-M1: gives the pattern the build writes in Node for every URL shape", async () => {
    const inChromium = await page.evaluate(
      (urls) => urls.map((u) => window.__frameCoverage.asManifestUrl5x(u)),
      URLS,
    );
    assert.deepEqual(
      inChromium,
      URLS.map(builtInNode),
      "port in Chromium vs build in Node",
    );
  });

  it("R2-M1: a * inside a host is flagged, and a leading *. host covers its subdomains (ADM5-01)", async () => {
    const result = await page.evaluate(() => {
      const fc = window.__frameCoverage;
      const ok = (json) => ({ name: "x", status: "ok", json });
      const evidence = {
        connection: { ok: true },
        observedNames: [],
        files: {
          "app-data.json": ok({ id: "app-1", config: {} }),
          "app-urls.json": ok([
            {
              id: "app-1",
              environments: [
                {
                  urls: [
                    "https://*.example.com/",
                    "https://acme-*.example.com/",
                  ],
                },
              ],
            },
          ]),
        },
      };
      const built = fc.extensionPatterns5x(evidence);
      return {
        patterns: built.patterns,
        covers: fc.matchPatternCovers(
          "https://*.example.com/*",
          "https://a.example.com/x",
        ),
        rejected: fc.rejectedPatterns5x(evidence).map((r) => r.pattern),
      };
    });
    assert.deepEqual(result.patterns, [
      "https://*.example.com/*",
      "https://acme-*.example.com/*",
    ]);
    assert.equal(result.covers, true);
    assert.deepEqual(result.rejected, ["https://acme-*.example.com/*"]);
  });
});
