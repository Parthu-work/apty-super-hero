/**
 * KB-RAG K25, A2, after owner U-3: a model turn says where it came from.
 * The reply carries one "not from the KB" line in place of the source chips
 * (K29, D5), and "Why this answer" holds the route and the version, never the
 * question; both are axe-clean in both themes.
 * No KB pack exists any more, so no pack or KB-outcome line is shown.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  axeInBothThemes,
  chatAndWait,
  describeViolations,
  launchBrowser,
  openSidePanel,
  startMockModel,
  startPageServer,
} from "./harness.mjs";

const OFF_TOPIC = "how much does an Apty licence cost per seat";

let browser;
let model;
let site;

before(async () => {
  model = await startMockModel();
  model.script(() => ({ text: "RESULT: from the model" }));
  site = await startPageServer({
    "/app.html": "<!doctype html><title>App</title><main>FIXTURE app</main>",
  });
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
});

describe("a model turn's source (KB-RAG K25, A2; owner U-3)", () => {
  it("shows the not-from-the-KB line and Why this answer with no question text and no pack line", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app);
    for (const page of browser.context.pages()) {
      if (page.url().includes("/options/")) await page.close();
    }
    await chatAndWait(panel, OFF_TOPIC);
    assert.match(
      await panel.getByTestId("not-from-kb").last().innerText(),
      /AI answer, not from the KB or a check/,
    );
    assert.equal(await panel.getByTestId("turn-source-chips").count(), 0);
    assert.equal(await panel.getByTestId("kb-decision-line").count(), 0);

    const why = panel.getByTestId("turn-decision").last();
    const violations = await axeInBothThemes(panel);
    assert.deepEqual(violations, [], describeViolations(violations));
    await why.getByText("Why this answer").click();
    const text = await why.innerText();
    assert.match(text, /Answered by: the AI model/);
    assert.match(text, /Apty version: unknown \(not known\)/);
    assert.doesNotMatch(text, /Packs searched|KB: /);
    assert.doesNotMatch(text, /licence|seat/);
    await panel.close();
    await app.close();
  });
});
