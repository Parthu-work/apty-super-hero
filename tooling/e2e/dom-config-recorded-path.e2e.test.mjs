/**
 * DOM Config's recorded paths in a real browser, on an Infor-shaped
 * application: one shell URL for every program, a per-load session in its
 * query, the application in an iframe, and a record opened by
 * double-clicking a grid row. No screen past the shell has a URL, so the
 * page added by hand is reached again only by the SE's recorded clicks.
 *
 * The SE's clicks are real (trusted) input through the extension's own
 * content scripts; the recorder, the capture and the sweep are bundled
 * from source and run in an extension page, as
 * `dom-config-verify-click.e2e.test.mjs` does.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { startInforShell } from "./fixtures/infor-shell-app.mjs";
import {
  launchBrowser,
  extensionPage as openExtensionPage,
  ROOT,
} from "./harness.mjs";

let browser;
let app;
let bundle;
let page;
let ext;

async function bundleRuntime() {
  const fromExtension = createRequire(
    join(ROOT, "apps/browser-extension/package.json"),
  );
  const fromVite = createRequire(fromExtension.resolve("vite"));
  const esbuild = await import(fromVite.resolve("esbuild"));
  const out = await esbuild.build({
    stdin: {
      contents: `import { buildReportFromCapture, captureCurrentState, startPathRecording } from "./src/apty/dom-config/index.ts";
        import { chromeSweepDeps, keepableRecordedPath, runVerifySweep, sweepStatesFor, verificationCandidates } from "./src/apty/dom-verify/index.ts";
        import { domConfigSchema } from "@apty/dom-snapshot";
        Object.assign(globalThis, { buildReportFromCapture, captureCurrentState, startPathRecording, chromeSweepDeps, keepableRecordedPath, runVerifySweep, sweepStatesFor, verificationCandidates, domConfigSchema });`,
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

const appFrame = () => page.frameLocator("#mainContent");

async function openShell(session) {
  await page.goto(`${app.origin}/shell.html?session=${session}`);
  await appFrame().locator("#view h2").waitFor();
}

/** The SE's way to the order: open the Orders program, double-click the second row. */
async function walkToOrder() {
  await appFrame().locator("li.program", { hasText: "Orders" }).click();
  await appFrame().locator("tr.order-row").nth(1).waitFor();
  await appFrame().locator("tr.order-row").nth(1).dblclick();
  await appFrame().locator("form.detail").waitFor();
}

const startRecording = () =>
  ext.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
    globalThis.recording = await globalThis.startPathRecording({
      tabId: tab.id,
      salt: "rec-salt",
    });
  });

const stopRecording = () => ext.evaluate(() => globalThis.recording.stop());

/** Captures the tab as it is now, as a run of the page added by hand. */
const captureRun = (capture, runLabel) =>
  ext.evaluate(
    async ({ capture, runLabel }) => {
      const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
      const outcome = await globalThis.captureCurrentState(tab.id, {
        ...(capture ? { capture } : {}),
        pageName: "Order detail",
        runLabel,
        probe: false,
      });
      if (!outcome.available) throw new Error(outcome.error);
      return outcome.capture;
    },
    { capture, runLabel },
  );

const sweep = (capture) =>
  ext.evaluate(async (capture) => {
    const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
    const report = globalThis.buildReportFromCapture(capture).report;
    const states = globalThis.sweepStatesFor(capture);
    const result = await globalThis.runVerifySweep(
      globalThis.chromeSweepDeps(tab.id),
      {
        candidates: globalThis.verificationCandidates(report),
        baseline: globalThis.domConfigSchema(),
        states,
        salt: "e2e-salt",
      },
    );
    return { result, states };
  }, capture);

const withPath = (capture, recordedPath) => ({
  ...capture,
  pages: capture.pages.map((p) => ({ ...p, recordedPath })),
});

let recorded;
let capture;

before(async () => {
  app = await startInforShell();
  [browser, bundle] = await Promise.all([launchBrowser(), bundleRuntime()]);
  page = await browser.context.newPage();
  await openShell("first-7781234");
  ext = await openExtensionPage(browser);
  await ext.evaluate(bundle);

  await startRecording();
  await walkToOrder();
  recorded = await stopRecording();

  capture = await captureRun(null, "initial");
  await openShell("second-7781299");
  await walkToOrder();
  capture = await captureRun(capture, "after-reload");
});

after(async () => {
  await ext?.close();
  await browser?.close();
  app?.close();
});

describe("DOM Config recorded paths on an Infor-shaped application in Chromium", () => {
  it("records the SE's clicks by position, in the application's frame, with no page text kept", () => {
    const { path, steps, lost } = recorded;
    assert.equal(lost, 0, JSON.stringify(recorded));
    assert.equal(path.typed, false);
    assert.equal(
      path.startUrl,
      `${app.origin}/shell.html?session=first-7781234`,
    );
    assert.deepEqual(
      path.steps.map((s) => [s.frameKey, s.action, Boolean(s.unsafe)]),
      [
        ["Application", "click", false],
        ["Application", "dblclick", false],
      ],
    );
    assert.deepEqual(
      steps.map((s) => s.label),
      ["Orders", "PO 4472 Globex"],
    );
    assert.doesNotMatch(JSON.stringify(path), /Orders|4472|Globex/);
    // The double-click follows the menu click before its screen settles, so
    // only the last arrival is confirmed; the page's own state is checked at the end.
    assert.notEqual(path.steps.at(-1).fingerprint, "");
  });

  it("reaches the order again by the recorded clicks on every visit, and verifies it", async () => {
    const before = app.counts();
    const { result, states } = await sweep(withPath(capture, recorded.path));
    assert.equal(states[0].url, null);
    assert.equal(states[0].clickPath.steps.length, 2);
    const state = result.states[0];
    assert.equal(state.status, "verified", JSON.stringify(state));
    assert.ok(state.elements > 0, JSON.stringify(state));
    const after = app.counts();
    assert.ok(after.opened - before.opened >= 2, JSON.stringify(after));
    assert.equal(after.deleted, 0);
  });

  it("still reaches it from the kept path, whose start keeps only the shell's origin and path", async () => {
    const kept = await ext.evaluate(
      (path) => globalThis.keepableRecordedPath(path),
      recorded.path,
    );
    assert.equal(kept.startUrl, `${app.origin}/shell.html`);
    const { result } = await sweep(withPath(capture, kept));
    assert.equal(result.states[0].status, "verified", JSON.stringify(result));
  });

  it("never clicks a Delete button that took a recorded control's place, and leaves the order not verified", async () => {
    // A path through the first row: after the release a Delete button is in it.
    await openShell("third-7781300");
    await startRecording();
    await appFrame().locator("li.program", { hasText: "Orders" }).click();
    await appFrame().locator("tr.order-row").first().dblclick();
    await appFrame().locator("form.detail").waitFor();
    const firstRow = await stopRecording();
    assert.equal(firstRow.path.steps.length, 2, JSON.stringify(firstRow));

    app.setRelease(true);
    try {
      const before = app.counts();
      const { result } = await sweep(withPath(capture, firstRow.path));
      const state = result.states[0];
      assert.equal(state.status, "unreachable", JSON.stringify(state));
      assert.equal(state.reason, "click-path-failed", JSON.stringify(state));
      assert.match(state.detail, /^step 2:/);
      assert.equal(state.elements, 0);
      const after = app.counts();
      assert.equal(after.deleted, 0);
      assert.equal(after.opened, before.opened);
    } finally {
      app.setRelease(false);
    }
  });

  it("marks a path the SE typed in as not replayable, without recording what was typed, and never visits it", async () => {
    await openShell("fourth-7781301");
    await startRecording();
    await appFrame().locator('input[name="search"]').click();
    await page.keyboard.type("Globex 4472");
    await walkToOrder();
    const typed = await stopRecording();
    assert.equal(typed.path.typed, true);
    assert.doesNotMatch(JSON.stringify(typed), /Globex 4472/);

    const before = app.counts();
    const { result, states } = await sweep(withPath(capture, typed.path));
    assert.equal(states[0].blocked, "path-needs-typing");
    assert.equal(result.states[0].status, "unreachable");
    assert.equal(result.states[0].reason, "path-needs-typing");
    assert.deepEqual(app.counts(), before);
  });
});
