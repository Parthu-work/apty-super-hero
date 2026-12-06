/**
 * KB-RAG K27, R3: from a fresh profile, the side panel shows one "Before
 * you start" card with a row per thing the Agent needs; choosing to work
 * without an AI key turns its row ready and the card goes, and the card
 * passes axe in light and dark. No KB pack rows: the local KB packs were
 * removed (owner U-3), so the AI row is the last to-do and the card goes as
 * soon as it is ready.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  describeViolations,
  launchBrowser,
  openSidePanel,
  runAxe,
  startMockModel,
  startPageServer,
} from "./harness.mjs";

let browser;
let model;
let site;

before(async () => {
  model = await startMockModel();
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

const state = (panel, id) =>
  panel.getByTestId(`first-run-${id}`).getAttribute("data-state");

describe("the first-run checklist (KB-RAG K27, R3)", () => {
  it("lists what is missing on a fresh profile, and each row turns ready once set up", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app, { aiToken: "" });
    const card = panel.getByTestId("first-run");
    await card.waitFor({ timeout: 30_000 });
    // SE flow WP3: no Apty Client to-do; an information row says whether
    // Apty runs on the page (recorded in PHASE-1-REVIEW).
    await panel
      .getByTestId("first-run-apty")
      .and(panel.locator("[data-state=ok]"))
      .waitFor({ timeout: 30_000 });
    await panel
      .getByText("No Apty on this page: the Agent will ask for IDs when needed")
      .waitFor();
    assert.equal(await panel.getByTestId("first-run-client").count(), 0);
    assert.equal(
      await panel.locator('[data-testid^="first-run-kb"]').count(),
      0,
    );
    assert.equal(await state(panel, "ai"), "todo");
    assert.equal(await state(panel, "policy"), "ok");

    for (const theme of ["light", "dark"]) {
      await panel.evaluate(
        (t) => chrome.storage.local.set({ apty_theme: t }),
        theme,
      );
      await panel.waitForFunction(
        (dark) => document.documentElement.classList.contains("dark") === dark,
        theme === "dark",
      );
      const violations = await runAxe(panel);
      assert.deepEqual(violations, [], describeViolations(violations));
    }

    await card.getByRole("button", { name: "Use without an AI key" }).click();
    await card.waitFor({ state: "detached" });
    await panel.reload();
    // Every row is now ready, so the card is gone (SE flow WP3: no Client to-do keeps it).
    await panel.getByRole("textbox").first().waitFor({ timeout: 30_000 });
    // The card waits while its facts are read, so check it stays away once they are.
    const seen = await panel.evaluate(
      () =>
        new Promise((resolve) => {
          const until = Date.now() + 5_000;
          const tick = () => {
            if (document.querySelector('[data-testid="first-run"]'))
              resolve(true);
            else if (Date.now() > until) resolve(false);
            else setTimeout(tick, 100);
          };
          tick();
        }),
    );
    assert.equal(
      seen,
      false,
      "the card did not come back with every row ready",
    );
    await panel.close();
    await app.close();
  });
});
