/**
 * KB-RAG K27, R5: the side panel stays under 150 MB of JS heap with a
 * 300-turn chat. No AI key, so no model call. The KB search budgets went
 * with the local KB packs (owner U-3); Ask Dapty's time is budgeted in the
 * SE-flow suites.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { longChat } from "./fixtures/long-chat.mjs";
import {
  launchBrowser,
  openSidePanel,
  openStoredConversation,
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

describe("performance budgets (KB-RAG K27, R5)", () => {
  it("stays under 150 MB with a 300-turn chat", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app, { aiToken: "" });
    await openStoredConversation(panel, longChat(300));
    await panel.getByText("RESULT 299:").waitFor({ timeout: 60_000 });
    const cdp = await browser.context.newCDPSession(panel);
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("Performance.enable");
    const { metrics } = await cdp.send("Performance.getMetrics");
    const heap = metrics.find((m) => m.name === "JSHeapUsedSize")?.value ?? 0;
    assert.ok(heap > 0, "the heap was read");
    assert.ok(
      heap < 150 * 1024 * 1024,
      `side panel heap ${(heap / 1024 / 1024).toFixed(1)} MB`,
    );
    assert.equal(model.requests.length, 0);
    console.log(`R5 measures: heap ${(heap / 1024 / 1024).toFixed(1)} MB`);
    await panel.close();
    await app.close();
  });
});
