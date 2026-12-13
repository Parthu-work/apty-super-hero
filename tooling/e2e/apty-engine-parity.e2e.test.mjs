/**
 * Engine parity in Chromium (DR1 F4): the port (`apty-selector.ts`, with
 * configs compiled by `apty-engine/config-compiler.ts`) against every
 * vector apty-dap's own engine produced
 * (`tooling/scripts/apty-engine-vectors.mjs`). Real layout matters: 5.x
 * prefers rendered matches, so the hidden-row and frame fixtures are only
 * checked here; the layout-free ones are also checked in Vitest
 * (`packages/dom-snapshot/src/apty-engine/parity.test.ts`).
 *
 * Needs no build and no apty-dap checkout.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import {
  fixtureNames,
  loadFixture,
  openFixturePage,
  readConfigs,
} from "../scripts/apty-engine-vectors.mjs";
import { chromiumPath } from "./harness.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FIXTURES = join(
  ROOT,
  "packages/dom-snapshot/src/__tests__/fixtures/apty-engine",
);
const readJson = (name) =>
  JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));

async function bundlePort() {
  const result = await build({
    stdin: {
      contents: `
import { portMismatches } from "./port-run.ts";
window.__aptyPortMismatches = portMismatches;
`,
      resolveDir: FIXTURES,
      loader: "ts",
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

describe("apty-engine parity with apty-dap's engine, in Chromium", () => {
  const vectors = readJson("apty-engine-vectors.json");
  const expectedMismatches = readJson("expected-mismatches.json");
  let browser;
  let page;
  let script;
  const mismatches = [];

  before(async () => {
    script = await bundlePort();
    browser = await chromium.launch({ executablePath: chromiumPath() });
    page = await openFixturePage(browser);
  });

  after(async () => {
    await browser?.close();
  });

  for (const fixture of fixtureNames()) {
    it(`${fixture}: every vector reproduced or listed as an expected mismatch`, async () => {
      const recorded = vectors.fixtures[fixture];
      assert.ok(recorded, `${fixture} has no vectors; rerun the generator`);
      for (const entry of readConfigs()) {
        await loadFixture(page, fixture, script);
        const found = await page.evaluate(
          ([f, e, v, tags]) =>
            window.__aptyPortMismatches(document, f, e, v, tags),
          [fixture, entry, recorded.configs[entry.id], recorded.tags],
        );
        mismatches.push(...found);
      }
      const key = (m) => `${m.config}|${m.index}|${m.kind}`;
      const known = new Set(
        expectedMismatches.filter((e) => e.fixture === fixture).map(key),
      );
      const mine = mismatches.filter((m) => m.fixture === fixture);
      assert.deepEqual(
        mine.filter((m) => !known.has(key(m))),
        [],
        "unexpected mismatches",
      );
      const seen = new Set(mine.map(key));
      assert.deepEqual(
        expectedMismatches.filter(
          (e) => e.fixture === fixture && !seen.has(key(e)),
        ),
        [],
        "expected mismatches that no longer happen",
      );
    });
  }
});
