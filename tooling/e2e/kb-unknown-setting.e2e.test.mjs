/**
 * KB-RAG K27, F2: a question naming a setting no KB card has is answered by
 * the KB, with zero model requests: the missing name and the closest cards.
 * "Ask the AI anyway" sends it to the model with the fixed instruction, and
 * the model's answer is labelled "Not from the KB or a check", with a menu
 * path in it flagged. K29, B6: the request carries the KB's outcome as a
 * fact, a sentence guessing where the setting is gets flagged, product
 * names do not, and Why this answer names the KB outcome the turn follows.
 * Synthetic cards only.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  describeViolations,
  launchBrowser,
  openSidePanel,
  runAxe,
  sendChat,
  startMockModel,
  startPageServer,
  tempDir,
} from "./harness.mjs";
import { importPack, writeFixturePack } from "./kb-fixture.mjs";

const INSTRUCTION =
  "The Apty KB has no card for this. Do not describe Apty settings, menus, paths, prices or features.";

let browser;
let model;
let site;

before(async () => {
  model = await startMockModel();
  model.script(() => ({
    text: "RESULT: I do not know. Admin Portal → Applications → Settings might hold it. The switch may be in the application settings area. Ask Apty Support, or check Apty Studio.",
  }));
  site = await startPageServer({
    "/app.html": "<!doctype html><title>App</title><main>FIXTURE app</main>",
  });
  browser = await launchBrowser();
  const { file } = writeFixturePack(tempDir("apty-kb-unknown-"));
  await importPack(browser, file);
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
});

describe("a setting no KB card has (KB-RAG K27, F2)", () => {
  it("is answered by the KB with zero model requests; Ask the AI anyway sends the instruction and the answer is labelled", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app);
    await sendChat(
      panel,
      "the banner never glows after I turn on the FIXTURE Glow Pulse Switch",
    );
    const card = panel.getByTestId("kb-unknown-setting");
    await card.waitFor({ timeout: 30_000 });
    assert.match(
      await card.innerText(),
      /The KB has no setting called "FIXTURE Glow Pulse Switch"\./,
    );
    assert.match(await card.innerText(), /Closest cards/);
    assert.equal(model.requests.length, 0, "no model request");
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

    await card.getByRole("button", { name: "Ask the AI anyway" }).click();
    await panel.getByText(/^RESULT:/).waitFor({ timeout: 30_000 });
    assert.equal(model.requests.length, 1);
    const system = model.requests[0].messages.find((m) => m.role === "system");
    assert.ok(
      JSON.stringify(system?.content ?? "").includes(INSTRUCTION),
      "the fixed instruction is in the system prompt",
    );
    const aiLine = panel.getByTestId("not-from-kb").last();
    await aiLine.waitFor();
    assert.equal(
      (await aiLine.innerText()).trim(),
      "AI answer, not from the KB or a check",
    );
    // K29, D5: each flagged phrase is underlined with a tooltip, and one
    // line counts them; product and role names are never flagged.
    await panel
      .locator("[data-kb-ungrounded]", {
        hasText: "Admin Portal → Applications → Settings",
      })
      .waitFor({ timeout: 10_000 });
    const flagged = await panel
      .locator("[data-kb-ungrounded]")
      .evaluateAll((marks) =>
        marks.map((mark) => [mark.textContent, mark.getAttribute("title")]),
      );
    assert.ok(
      flagged.every(
        ([text, title]) => title && !/^Apty|^KB owner$|^Confluence$/.test(text),
      ),
      `product names are not flagged: ${JSON.stringify(flagged)}`,
    );
    assert.ok(
      JSON.stringify(system?.content ?? "").includes(
        "The Apty KB has no setting named 'FIXTURE Glow Pulse Switch'.",
      ),
      "the KB's outcome is a fact in the system prompt",
    );
    assert.equal(
      (await panel.getByTestId("kb-ungrounded-line").last().innerText()).trim(),
      `${flagged.length} phrases are not in the KB`,
    );
    const guess = panel.locator("[data-kb-ungrounded]", {
      hasText: "The switch may be in the application settings area.",
    });
    assert.equal(await guess.count(), 1, "the location sentence is flagged");
    const why = panel.getByTestId("turn-decision").last();
    await why.getByText("Why this answer").click();
    assert.match(
      await why.innerText(),
      /KB: no setting named FIXTURE Glow Pulse Switch/,
    );
    assert.doesNotMatch(await why.innerText(), /Packs searched: none/);
    await panel.close();
    await app.close();
  });

  it("Ask the AI anyway works from the keyboard alone (Phase 4 step 4)", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app);
    const before = model.requests.length;
    await sendChat(
      panel,
      "the banner never glows after I turn on the FIXTURE Glow Pulse Switch",
    );
    const card = panel.getByTestId("kb-unknown-setting");
    await card.waitFor({ timeout: 30_000 });
    const ask = card.getByRole("button", { name: "Ask the AI anyway" });
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) {
      reached = await ask.evaluate((el) => el === document.activeElement);
      if (!reached) await panel.keyboard.press("Shift+Tab");
    }
    assert.ok(reached, "Ask the AI anyway is reachable with Shift+Tab");
    await panel.keyboard.press("Enter");
    await panel
      .getByText(/^RESULT:/)
      .last()
      .waitFor({ timeout: 30_000 });
    assert.equal(model.requests.length, before + 1, "one model request");
    await panel.close();
    await app.close();
  });
});
