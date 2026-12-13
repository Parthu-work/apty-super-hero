/**
 * DOM Config v2 (DR1 V2-V4) in the real side panel, on the E2E build with
 * the org policy's `domReadinessV2` on: crawl the React + MUI corpus app
 * (release A), run the verify sweep, export. Every exported rule is
 * accepted or a review rule the SE ticked; the Apty file has no
 * `maxZIndex`; the JSON report carries `effectiveConfig`. Then the same
 * URL serves release B, which rebuilt its Emotion `css-<hash>` classes,
 * and "Check for drift" lists the kept class-anchored selections.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { CORPUS_DIR } from "./fixtures/dom-readiness/serve.mjs";
import {
  extensionPage,
  launchBrowser,
  openSidePanel,
  startMockModel,
  startServer,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";

let browser;
let model;
let app;
/** The release the app's one URL serves: a deploy switches it. */
let release = "a";

function startReleaseServer() {
  return startServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path !== "/app/index.html") {
      res.writeHead(404).end();
      return;
    }
    const body = await readFile(
      join(CORPUS_DIR, "react-mui", release, "index.html"),
    );
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(body);
  });
}

before(async () => {
  [browser, model, app] = await Promise.all([
    launchBrowser({ extensionDir: ensurePolicyBuild() }),
    startMockModel(),
    startReleaseServer(),
  ]);
  await setTestPolicy(browser, { domReadinessV2: true });
});

after(async () => {
  await browser?.close();
  model?.close();
  app?.close();
});

async function openRow(panel, name) {
  await panel.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await panel.getByRole("heading", { name, exact: true }).first().waitFor();
}

async function back(panel) {
  await panel.getByRole("button", { name: "Back", exact: true }).click();
}

async function exportFile(panel, name) {
  await panel.getByRole("button", { name: "Export results" }).click();
  const item = panel.getByRole("menuitem", { name, exact: true });
  await item.waitFor();
  const [download] = await Promise.all([
    panel.waitForEvent("download"),
    item.click(),
  ]);
  await panel.getByRole("menu").waitFor({ state: "hidden" });
  return JSON.parse(await readFile(await download.path(), "utf8"));
}

/** The drift baseline kept with the capture in apty-dom-config-db. */
async function keptDrift() {
  const page = await extensionPage(browser);
  try {
    return await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("apty-dom-config-db", 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result
              .transaction("records")
              .objectStore("records")
              .get("held");
            get.onsuccess = () => {
              open.result.close();
              resolve(get.result?.drift ?? null);
            };
            get.onerror = () => reject(get.error);
          };
        }),
    );
  } finally {
    await page.close();
  }
}

async function waitForKeptDrift(timeout = 10_000) {
  const deadline = Date.now() + timeout;
  let drift = await keptDrift();
  while (!drift && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    drift = await keptDrift();
  }
  return drift;
}

describe("DOM Config v2: verify, export and drift", () => {
  it("exports only verified or ticked rules with the merge, and finds the selections a release breaks", async () => {
    const target = await browser.context.newPage();
    await target.goto(`${app.origin}/app/index.html#/dashboard`);
    const panel = await openSidePanel(browser, model, target);
    const composer = panel.locator("textarea").first();
    await composer.fill("/config");
    await panel
      .getByRole("option", { name: /^DOM config/, selected: true })
      .waitFor();
    await composer.press("Enter");
    await panel.getByRole("region", { name: "DOM config" }).waitFor();
    await panel.getByRole("button", { name: "Start capture" }).click();
    await panel
      .getByText("Capture complete", { exact: true })
      .waitFor({ timeout: 170_000 });

    await openRow(panel, "Verify rules");
    await panel.getByRole("button", { name: "Verify rules" }).click();
    const status = panel.getByTestId("verify-status");
    await panel
      .locator('[data-testid="verify-status"][data-phase="done"]')
      .waitFor({ timeout: 170_000 });
    assert.match(await status.innerText(), /\d+ accepted · \d+ to review/);
    const states = await panel.getByTestId("verify-state").allInnerTexts();
    assert.ok(
      states.some((text) => text.includes(": verified")),
      `no page was verified: ${states.join(" / ")}`,
    );
    await back(panel);

    await openRow(panel, "Ignore conditions");
    const rejected = await panel
      .locator('[data-testid="rule-verification"][data-status="rejected"]')
      .count();
    // Rules in the collapsed review list count too, so not by role.
    const locked = panel.locator(
      'input[type="checkbox"][aria-label$="rejected by verification, not exported"]',
    );
    assert.equal(await locked.count(), rejected);
    for (const box of await locked.all()) {
      assert.equal(await box.isDisabled(), true);
    }
    await panel.locator("summary", { hasText: /^Need review/ }).click();
    const review = panel
      .locator('[data-testid="rule-verification"][data-status="review"]')
      .first();
    let ticked = null;
    if ((await review.count()) > 0) {
      const box = review.locator("xpath=ancestor::li[1]//input").first();
      ticked = await box.getAttribute("aria-label");
      await box.check();
    }
    await back(panel);

    const report = await exportFile(panel, "JSON");
    assert.ok(report.verification, "the report has no verification");
    const {
      accepted,
      review: toReview,
      rejected: refused,
    } = report.verification;
    assert.ok(accepted + toReview + refused > 0, "no rule was tested");
    for (const rule of [...report.rules, ...report.partialSelectors]) {
      const status = rule.verification?.status;
      assert.ok(
        status === "accepted" || (status === "review" && ticked !== null),
        `exported a ${status} rule: ${JSON.stringify(rule.conditions ?? rule.pattern)}`,
      );
    }
    assert.ok(report.effectiveConfig, "the report has no effectiveConfig");
    assert.equal(report.effectiveConfig.baseline, "defaults");
    assert.equal("maxZIndex" in report.effectiveConfig.effective, false);

    const settings = await exportFile(panel, "Apty DOM config (JSON)");
    assert.equal(JSON.stringify(settings).includes("maxZIndex"), false);
    assert.deepEqual(Object.keys(settings).sort(), [
      "attributePriority",
      "domDebounceTime",
      "enableShadowDOMSupport",
      "ignoreDomChangeConditions",
      "ignoreElementSelectionConditions",
      "partialSelectorsConditions",
    ]);

    const drift = await waitForKeptDrift();
    assert.ok(drift, "no drift baseline was kept with the capture");
    // Reading the record opened an extension page; the panel follows the active tab.
    await target.bringToFront();
    const classAnchored = new Set(
      drift.states.flatMap((state) =>
        state.frames.flatMap((frame) =>
          frame.elements
            .filter((e) => e.checkable && /\.css-[a-z0-9]+/.test(e.selector))
            .map((e) => e.selector),
        ),
      ),
    );
    assert.ok(classAnchored.size > 0, "no kept selection is class-anchored");

    // The deploy: the same URL now serves release B.
    release = "b";
    await openRow(panel, "Check for drift");
    await panel.getByRole("button", { name: "Check for drift" }).click();
    await panel.getByTestId("drift-total").waitFor({ timeout: 170_000 });
    const broken = new Set(
      (await panel.getByTestId("drift-break").allInnerTexts()).map(
        (text) => text.split(" · ")[0],
      ),
    );
    for (const selector of classAnchored) {
      assert.ok(
        broken.has(selector),
        `drift did not list ${selector}; listed ${[...broken].join(", ")}`,
      );
    }
  });
});
