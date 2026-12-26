/**
 * KB-RAG K25, L3, after owner U-3: case outcomes. With no AI key, a
 * visibility check opens a case; the SE closes it as Resolved with "Was the
 * finding right?" set to no, then exports the tracking sheet (CSV, exact
 * columns) from Options → Feedback. A thumbs down on the verdict counts on
 * this device and shows a report of ids and versions only. No request leaves the extension while
 * exporting. The wrong-card marks and the questions export went with the
 * local KB packs. Synthetic data only.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  axeInBothThemes,
  caseChip,
  describeViolations,
  extensionPage,
  launchBrowser,
  openCaseMenu,
  openSidePanel,
  runAxe,
  sendChat,
  startMockModel,
  startPageServer,
} from "./harness.mjs";

const SYMPTOM = "My workflow 'Take a tour' is not visible in the widget";

let browser;
let model;
let site;

before(async () => {
  model = await startMockModel();
  model.script(() => ({ text: "MODEL WAS CALLED" }));
  site = await startPageServer({
    "/app.html": "<title>CRM</title><h1>Leads</h1>",
  });
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
});

describe("case outcomes (KB-RAG K25, L3; owner U-3)", () => {
  it("closes the case a check opened as Resolved, the finding marked wrong", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app, { aiToken: "" });
    await sendChat(panel, SYMPTOM);
    await panel
      .getByRole("region", { name: "Why “Take a tour” may not be visible" })
      .waitFor({ timeout: 60_000 });
    assert.equal(
      await panel.getByRole("button", { name: /^Wrong card/ }).count(),
      0,
    );

    await panel.getByRole("button", { name: "Bad response" }).click();
    const report = await panel.getByTestId("wrong-verdict-report").innerText();
    assert.match(
      report,
      /^Wrong verdict\n(?:[A-Z0-9-]+[a-z]? \([a-z_]+\)\n)+Apty (?:4\.x|5\.x|unknown), Client [\w.]+, Agent \d+\.\d+\.\d+$/,
    );
    assert.doesNotMatch(report, /Take a tour|127\.0\.0\.1|localhost/);

    const menu = await openCaseMenu(panel);
    await menu.getByRole("menuitem", { name: "Close case…" }).click();
    const form = panel.getByTestId("close-case-form");
    await form.getByLabel("Resolved", { exact: true }).check();
    const formViolations = await axeInBothThemes(panel);
    assert.deepEqual(formViolations, [], describeViolations(formViolations));
    await form.getByLabel("No", { exact: true }).check();
    await form.getByRole("button", { name: "Close", exact: true }).click();
    await caseChip(panel).getByTestId("case-outcome").waitFor();
    assert.equal(
      await caseChip(panel).getByTestId("case-outcome").innerText(),
      "Resolved",
    );
    assert.equal(model.requests.length, 0);
    await panel.close();
    await app.close();
  });

  it("exports the tracking sheet with no request leaving the extension, and offers no questions export", async () => {
    const options = await extensionPage(
      browser,
      "src/entrypoints/options/index.html?tab=general#feedback",
    );
    const requests = [];
    options.on("request", (request) => {
      if (!request.url().startsWith("chrome-extension://")) {
        requests.push(request.url());
      }
    });
    const card = options.locator("#feedback");
    // The card reads the log after it renders: wait for the count, not the element.
    await card.getByTestId("feedback-count").getByText("1 entries").waitFor();
    await card.getByText("Verdicts marked right: 0, wrong: 1").waitFor();
    const stored = await options.evaluate(() =>
      chrome.storage.local.get("apty_verdict_counts"),
    );
    assert.doesNotMatch(JSON.stringify(stored), /Take a tour|127\.0\.0\.1/);
    await options
      .getByRole("region", { name: "I can check" })
      .getByText("The widget does not show or open", { exact: false })
      .waitFor();
    assert.equal(await card.getByLabel("Include my question").count(), 0);
    assert.equal(
      await card
        .getByRole("button", { name: "Export questions for kb:eval" })
        .count(),
      0,
    );
    for (const theme of ["light", "dark"]) {
      await options.evaluate(
        (t) => chrome.storage.local.set({ apty_theme: t }),
        theme,
      );
      await options.waitForFunction(
        (dark) => document.documentElement.classList.contains("dark") === dark,
        theme === "dark",
      );
      const violations = await runAxe(options);
      assert.deepEqual(
        violations,
        [],
        `${theme}: ${describeViolations(violations)}`,
      );
    }

    await card
      .getByRole("button", { name: "Export tracking sheet (CSV)" })
      .click();
    const dialog = options.getByRole("dialog");
    const csv = await dialog
      .getByRole("region", { name: "Tracking sheet" })
      .innerText();
    const [header, row] = csv.split("\n");
    assert.equal(
      header,
      "date,case id,Apty version,card shown,right card,outcome,note",
    );
    assert.match(
      row,
      /^\d{4}-\d{2}-\d{2},CASE-\d{8}-\w{4},[^,]*,[^,]*,,resolved,$/,
    );
    await dialog.getByRole("button", { name: "Cancel" }).click();
    assert.deepEqual(requests, []);
    await options.close();
  });
});
