/**
 * DOM Config v2's verify sweep on a state only a click reaches, in a real
 * browser: the fixture application crawled in deep mode, then swept with
 * the extension's own content scripts. The menu state is reached again on
 * each visit by loading /home fresh and replaying the recorded click, so
 * it gets verdicts. After a release that gives the menu item a
 * destructive-looking class, the frame refuses the click: the state is
 * not verified (`click-path-failed`) and the application never sees a
 * click. The test bundles the crawl and the sweep from source and runs
 * them in an extension page, as `dom-config-crawl.e2e.test.mjs` does.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { startDomConfigApp } from "./fixtures/dom-config-app.mjs";
import {
  launchBrowser,
  extensionPage as openExtensionPage,
  ROOT,
} from "./harness.mjs";

let browser;
let app;
let bundle;
let crawled;

async function bundleSweep() {
  const fromExtension = createRequire(
    join(ROOT, "apps/browser-extension/package.json"),
  );
  const fromVite = createRequire(fromExtension.resolve("vite"));
  const esbuild = await import(fromVite.resolve("esbuild"));
  const out = await esbuild.build({
    stdin: {
      contents: `import { runDomConfigCapture } from "./src/apty/dom-config/crawl.ts";
        import { chromeSweepDeps, runVerifySweep, sweepStatesFor, verificationCandidates } from "./src/apty/dom-verify/index.ts";
        import { domConfigSchema } from "@apty/dom-snapshot";
        Object.assign(globalThis, { runDomConfigCapture, chromeSweepDeps, runVerifySweep, sweepStatesFor, verificationCandidates, domConfigSchema });`,
      resolveDir: join(ROOT, "packages/browser-runtime"),
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
    logLevel: "error",
  });
  return out.outputFiles[0].text;
}

/** Runs `fn(arg)` in an extension page, with the crawl and the sweep loaded. */
async function inExtension(fn, arg) {
  const ext = await openExtensionPage(browser);
  try {
    await ext.evaluate(bundle);
    return await ext.evaluate(fn, arg);
  } finally {
    await ext.close();
  }
}

const sweep = (outcome) =>
  inExtension(async ({ capture, states, report }) => {
    const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
    return globalThis.runVerifySweep(globalThis.chromeSweepDeps(tab.id), {
      candidates: globalThis.verificationCandidates(report),
      baseline: globalThis.domConfigSchema(),
      states: globalThis.sweepStatesFor(capture, states),
      salt: "e2e-salt",
    });
  }, outcome);

before(async () => {
  app = await startDomConfigApp();
  [browser, bundle] = await Promise.all([launchBrowser(), bundleSweep()]);
  const page = await browser.context.newPage();
  await page.goto(`${app.origin}/home`);
  await page.waitForLoadState("load");
  crawled = await inExtension(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
    return globalThis.runDomConfigCapture(tab.id, {
      discoveryMode: "application-deep",
      probe: false,
    });
  });
});

after(async () => {
  await browser?.close();
  app?.close();
});

function menuStateOf(outcome) {
  const visit = outcome.states.find((v) => v.pageId.includes("[state-"));
  assert.ok(
    visit,
    JSON.stringify(outcome.states.map((v) => [v.pageId, v.url])),
  );
  return visit;
}

describe("DOM Config verify sweep on a click-only state in Chromium", () => {
  it("reaches the menu state again by a fresh load and the recorded click, and verifies it", async () => {
    assert.equal(crawled.available, true, crawled.error);
    const menu = menuStateOf(crawled);
    assert.equal(menu.url, null);
    assert.equal(menu.clickPath?.startUrl, `${app.origin}/home`);
    assert.equal(menu.clickPath.steps.length, 1);

    const clicksBefore = app.menuClicks();
    const result = await sweep(crawled);
    const state = result.states.find((s) => s.stateKey === menu.pageId);
    assert.equal(state.status, "verified", JSON.stringify(state));
    assert.ok(state.elements > 0, JSON.stringify(state));
    assert.ok(state.configsChecked > 1, JSON.stringify(state));
    assert.ok(
      result.configured.some((frame) => frame.stateKey === menu.pageId),
      "no Configured selection kept for the menu state",
    );
    // Visit 1 and visit 2 each replay the click; a combined pass adds two more.
    assert.ok(
      app.menuClicks() - clicksBefore >= 2,
      `${app.menuClicks() - clicksBefore} clicks reached the menu item`,
    );
    for (const other of result.states.filter(
      (s) => s.stateKey !== menu.pageId,
    )) {
      assert.equal(other.status, "verified", JSON.stringify(other));
    }
  });

  it("never clicks the menu item once it looks destructive, and leaves the state not verified", async () => {
    const menu = menuStateOf(crawled);
    app.setMenuClass("delete-section");
    try {
      const clicksBefore = app.menuClicks();
      const result = await sweep(crawled);
      const state = result.states.find((s) => s.stateKey === menu.pageId);
      assert.equal(state.status, "unreachable", JSON.stringify(state));
      assert.equal(state.reason, "click-path-failed", JSON.stringify(state));
      assert.equal(state.elements, 0);
      assert.equal(app.menuClicks(), clicksBefore);
    } finally {
      app.setMenuClass("");
    }
  });
});
