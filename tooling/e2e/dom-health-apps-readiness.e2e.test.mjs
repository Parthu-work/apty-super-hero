/**
 * DOM Readiness DR1 (Part S) end to end: the DOM Health page in the real
 * side panel, on the calibration corpus's closed-shadow CRM, with the org
 * policy's `domReadinessV2` set through the E2E build's policy seam.
 * Without a reload the result is a Quick scan with no grade; with the
 * reload the SE confirms, the run is a fresh document, the Baseline is a
 * number, the closed shadow roots trigger G1 and the six dimensions are
 * listed. With the flag off the page shows nothing of DOM Readiness.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  screenUrl,
  startCorpusServer,
} from "./fixtures/dom-readiness/serve.mjs";
import {
  launchBrowser,
  openSidePanel,
  openToolPage,
  startMockModel,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";

const GRADES = [
  "Excellent",
  "Good",
  "Fair",
  "Needs attention",
  "High risk",
  "Blocked",
];

let browser;
let model;
let corpus;

before(async () => {
  model = await startMockModel();
  corpus = await startCorpusServer();
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
});

after(async () => {
  await browser?.close();
  model?.close();
  corpus?.close();
});

/** Opens the closed-shadow CRM's new-account form, runs DOM Health from its page, and waits for the result. */
async function checkNewAccount({ allowReload }) {
  const app = await browser.context.newPage();
  await app.goto(
    screenUrl(corpus, "lwc-closed-shadow", "a", "index.html#/accounts/new"),
  );
  await app.waitForLoadState("load");
  const panel = await openSidePanel(browser, model, app);
  await openToolPage(panel, "DOM health");
  if (allowReload) {
    await panel
      .getByRole("checkbox", { name: "Allow reload for a full check" })
      .check();
  }
  await panel.getByRole("button", { name: "Check this page" }).click();
  if (allowReload) {
    await panel
      .getByRole("alertdialog", { name: "Reload this tab?" })
      .getByRole("button", { name: "Reload and check" })
      .click();
  }
  await panel
    .getByRole("button", { name: "Full breakdown" })
    .waitFor({ timeout: 150_000 });
  return { app, panel };
}

async function close({ app, panel }) {
  await panel.close();
  await app.close();
}

describe("DOM Readiness on the DOM Health page (DR1 Part S)", () => {
  it("without a reload: a Quick scan, labelled, with no grade", async () => {
    await setTestPolicy(browser, { domReadinessV2: true });
    const opened = await checkNewAccount({ allowReload: false });
    const region = opened.panel.getByRole("region", { name: "DOM Readiness" });
    await region.waitFor();

    assert.equal(
      await region.getByText("Quick scan", { exact: true }).count(),
      1,
    );
    for (const grade of GRADES) {
      assert.equal(
        await region.getByText(grade, { exact: true }).count(),
        0,
        `no "${grade}" grade on a Quick scan`,
      );
    }
    assert.match(
      await region.innerText(),
      /Provisional: calibrated on fixtures/,
    );
    await close(opened);
  });

  it("with the reload the SE confirms: a fresh-document run, a numeric Baseline, G1 from the closed shadow roots, and the six dimensions", async () => {
    await setTestPolicy(browser, { domReadinessV2: true });
    const opened = await checkNewAccount({ allowReload: true });
    const region = opened.panel.getByRole("region", { name: "DOM Readiness" });
    await region.waitFor();
    const text = await region.innerText();

    assert.match(text, /Baseline \d+/, text);
    assert.equal(
      await region.getByText("Quick scan", { exact: true }).count(),
      0,
      text,
    );
    const gates = region.getByRole("list", { name: "Gates" });
    const g1 = gates.getByRole("listitem").filter({ hasText: "G1" });
    assert.match(await g1.innerText(), /Blocked \(\d+\)/, text);
    assert.equal(
      await region.getByText("Blocked", { exact: true }).count(),
      1,
      "a triggered gate makes the grade Blocked",
    );

    const dimensions = region.getByRole("table", { name: "Dimensions" });
    assert.equal(await dimensions.getByRole("row").count(), 7);
    for (const id of ["D1", "D2", "D3", "D4", "D5", "D6"]) {
      assert.equal(
        await dimensions
          .getByRole("rowheader", { name: new RegExp(`^${id} `) })
          .count(),
        1,
        id,
      );
    }

    const runTypes = region.getByRole("table", { name: "Run types measured" });
    const columns = await runTypes.getByRole("columnheader").allInnerTexts();
    const freshColumn = columns.indexOf("Fresh document");
    const cells = await runTypes
      .getByRole("row")
      .nth(1)
      .getByRole("cell")
      .allInnerTexts();
    // The first column is the state's row header, not a cell.
    assert.equal(cells[freshColumn - 1], "Measured", JSON.stringify(cells));
    await close(opened);
  });

  it("with the flag off: no DOM Readiness choices and no DOM Readiness section", async () => {
    await setTestPolicy(browser, {});
    const opened = await checkNewAccount({ allowReload: false });

    assert.equal(
      await opened.panel.getByRole("region", { name: "DOM Readiness" }).count(),
      0,
    );
    await opened.panel.getByRole("button", { name: /^Settings/ }).click();
    await opened.panel.getByText("Threshold overrides").waitFor();
    assert.equal(
      await opened.panel
        .getByRole("checkbox", { name: "Allow reload for a full check" })
        .count(),
      0,
    );
    await close(opened);
  });
});
