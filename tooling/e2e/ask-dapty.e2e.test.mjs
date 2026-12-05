/**
 * Ask Dapty beside a workflow case (SE flow WP11, WP10), against a fake
 * ai-service that answers the widget chat stream the way the real one does.
 * The same workflow symptom on the same published files runs five times: Ask
 * Dapty answers from the KB, gives up, reports an error, stalls, and is
 * turned off by the policy. The check's rows, causes, the case's issues and the content
 * requests (one per file) must be identical in all five; only the Ask Dapty
 * part differs (guidance, the KB card, or the row), and it arrives after the
 * result (AUDIT-CORRECTIONS C7): with a stalled ai-service the result still
 * shows at once. No request to the ai-service carries a user ID, chat ID,
 * cookie or credentials, and with Ask Dapty turned off none is made. With
 * no askDapty in the policy, the built-in KB is asked (D-KB-DEFAULT).
 * (Sessions B and C each wrote one; this file combines them.)
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  BUILT_IN_ASK_DAPTY_ORIGIN,
  callToolThenReport,
  launchBrowser,
  openSidePanel,
  openVerdictDetails,
  ROOT,
  sendChat,
  startMockModel,
  startPageServer,
  startServer,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const KB_TENANT = "0b7c2a2e-4c1d-4e59-9a55-1f7e1e3c0a11";
const KB_APP_5X = "6f9d1c3e-2b4a-4c8d-9e7f-0a1b2c3d4e5f";
const BUILT_IN_KB_TENANT = "019d6cf3-17f2-7455-826e-2d7eec6dbec7";
const BUILT_IN_KB_APP = "019d6cf4-ad14-74b9-987d-8516bbe8b5e9";
const BUILT_IN_KB_ENV = "019d6cf4-ad1a-757d-8079-b84b8921662b";
const GIVE_UP =
  "I couldn't find information about that in the available documentation. Could you rephrase, or check with your team?";
const QUESTION = "My workflow 'Take a tour' is not visible in the widget";
const CARD_REGION = "Why “Take a tour” may not be visible";

let browser;
let model;
let site;
let cdn;
let ai;
let aiMode = "kb";
const served = [];
const asked = [];

const frame = (value) => `data: ${JSON.stringify(value)}\n\n`;

/** The ai-service's stream route (ai-chat-widget.controller.ts:49-94@dc502c81). */
function answerChat(res) {
  // Accepted (2xx), but a proxy's page rather than a stream (owner A4).
  if (aiMode === "non_sse") {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html>proxy</html>");
    return;
  }
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
  });
  if (aiMode === "kb") {
    res.write(frame({ type: "tool_start", name: "knowledge_retrieve" }));
    res.write(frame({ type: "tool_end", name: "knowledge_retrieve" }));
    res.end(
      frame({
        type: "done",
        reply: "Clear Hide from widget on the workflow, then publish [1].",
        suggestions: [],
      }),
    );
  } else if (aiMode === "stall") {
    // The stream opens (headers sent now) and no frame ever comes, so the
    // client's 20 s idle limit ends it, not the 5 s open limit's fallback.
    res.flushHeaders();
  } else if (aiMode === "give_up") {
    res.end(frame({ type: "done", reply: GIVE_UP, suggestions: [] }));
  } else {
    res.end(
      frame({
        type: "error",
        message: "The assistant could not complete this reply.",
      }),
    );
  }
}

before(async () => {
  model = await startMockModel();
  const files = Object.fromEntries(
    readdirSync(FIXTURES).map((name) => [
      name,
      readFileSync(join(FIXTURES, name), "utf8"),
    ]),
  );
  const tenant = `/tenant-${TENANT}`;
  const app = `${tenant}/app-${APP}`;
  const routes = {
    [`${tenant}/app-urls.json`]: files["app-urls.json"],
    [`${app}/app-data.json`]: files["app-data.json"],
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        `${app}/env-${ENV}/${name}`,
        text,
      ]),
    ),
  };
  cdn = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    served.push({
      path: url.pathname,
      method: req.method,
      cookie: req.headers.cookie,
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      routes[url.pathname] ??
        JSON.stringify({ message: "No data found", status: 404 }),
    );
  });
  ai = await startServer((req, res, body) => {
    asked.push({
      method: req.method,
      path: req.url,
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
      body: JSON.parse(body || "{}"),
    });
    answerChat(res);
  });
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1><script>window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify(
      { contentURL: cdn.origin, tenantId: TENANT },
    )};</script>`,
  });
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  cdn?.close();
  ai?.close();
});

const ASK_DAPTY_POLICY = {
  set: () => ({
    askDapty: {
      aiBackendURL: ai.origin,
      kbTenantId: KB_TENANT,
      kbApplicationIds: { "5.x": KB_APP_5X },
      envId: "prod",
      applicationType: "GENERIC",
    },
  }),
  off: () => ({ askDapty: { enabled: false } }),
  absent: () => ({}),
};

const policyFor = (askDapty) => ({
  aptyContentOrigins: [cdn.origin],
  ...ASK_DAPTY_POLICY[askDapty](),
});

/** One workflow case: pin the IDs, ask the symptom, read the settled card. */
async function runCase({ mode, askDapty = "set", retryWith }) {
  aiMode = mode;
  await setTestPolicy(browser, policyFor(askDapty));
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, page);
  model.script(
    callToolThenReport("resolve_apty_context", {
      tenantId: TENANT,
      applicationId: APP,
      environmentId: ENV,
    }),
  );
  await sendChat(
    panel,
    `Use tenant id ${TENANT}, application id ${APP} and environment id ${ENV}`,
  );
  await panel.getByText(/RESULT: .*"pinned":true/).waitFor({ timeout: 30_000 });

  const modelBefore = model.requests.length;
  const servedBefore = served.length;
  const askedBefore = asked.length;
  const sent = Date.now();
  await sendChat(panel, QUESTION);
  const card = panel.getByRole("region", { name: CARD_REGION });
  await card.waitFor({ timeout: 45_000 });
  const firstShown = Date.now() - sent;
  const caseIssues = await card
    .locator('[data-testid="case-result"] li[data-rule-id]')
    .evaluateAll((items) => items.map((li) => li.getAttribute("data-rule-id")));
  // C7: Ask Dapty's part (guidance or its row) is added after the result.
  await card
    .locator(
      '[data-testid="ask-dapty-guidance"], [data-testid="ask-dapty-row"]',
    )
    .first()
    .waitFor({ timeout: 40_000 });
  await openVerdictDetails(card);

  // The check part of the card: everything but the Ask Dapty sections.
  const checks = await card.evaluate((root) => {
    const clone = root.cloneNode(true);
    for (const el of clone.querySelectorAll(
      '[data-testid="ask-dapty-guidance"], [data-testid="ask-dapty-row"], [data-testid="ask-dapty-retry"], [aria-label="KB cards that match"], [data-testid="kb-cards-unavailable"]',
    )) {
      el.remove();
    }
    const text = (selector) =>
      [...clone.querySelectorAll(selector)].map((el) => el.textContent.trim());
    return {
      result: text('[data-testid="verdict-result"]'),
      whatToDo: text('[data-testid="verdict-what-to-do"]'),
      details: text('[data-testid="verdict-details"]'),
    };
  });
  const outcome = {
    mode,
    checks,
    firstShown,
    caseIssues,
    contentRequests: served
      .slice(servedBefore)
      .map((r) => `${r.method} ${r.path}${r.cookie ? " +cookie" : ""}`)
      .sort(),
    aiRequests: asked.slice(askedBefore),
    modelRequests: model.requests.length - modelBefore,
    guidance: await card
      .getByTestId("ask-dapty-guidance")
      .count()
      .then((n) =>
        n ? card.getByTestId("ask-dapty-guidance").textContent() : undefined,
      ),
    row: await card
      .getByTestId("ask-dapty-row")
      .count()
      .then((n) =>
        n ? card.getByTestId("ask-dapty-row").textContent() : undefined,
      ),
    cardsUnavailable: await card.getByTestId("kb-cards-unavailable").count(),
    retryOffered: await card
      .getByRole("button", { name: "Retry Ask Dapty" })
      .count(),
  };
  // Owner A4: the SE presses Retry; nothing asks again before that.
  if (retryWith) {
    aiMode = retryWith;
    const askedBeforeRetry = asked.length;
    await card.getByRole("button", { name: "Retry Ask Dapty" }).click();
    const guidance = panel.getByTestId("ask-dapty-guidance").last();
    await guidance.waitFor({ timeout: 30_000 });
    outcome.retry = {
      guidance: await guidance.textContent(),
      aiRequests: asked.slice(askedBeforeRetry),
      modelRequests: model.requests.length - modelBefore,
    };
  }
  outcome.consoleErrors = [...panel.consoleErrors];
  await panel.close();
  await page.close();
  return outcome;
}

describe("Ask Dapty beside a workflow case, against a fake ai-service", () => {
  const runs = {};

  it("shows a KB answer as guidance", async () => {
    runs.kb = await runCase({ mode: "kb" });
    assert.match(runs.kb.guidance ?? "", /Ask Dapty guidance · KB/);
    assert.match(runs.kb.guidance ?? "", /Clear Hide from widget/);
    assert.equal(runs.kb.row, undefined);
  });

  it("names a give-up", async () => {
    runs.giveUp = await runCase({ mode: "give_up" });
    assert.equal(runs.giveUp.row, "Ask Dapty asked: gave up");
    assert.equal(runs.giveUp.guidance, undefined);
  });

  it("names an error, and the checks still settle", async () => {
    runs.error = await runCase({ mode: "error" });
    assert.equal(
      runs.error.row,
      "Ask Dapty asked: error: the ai-service reported an error",
    );
  });

  it("stalls: the result shows first, the row says so after the 20 s limit (C7), and Retry asks again only when pressed (owner A4)", async () => {
    runs.stall = await runCase({ mode: "stall", retryWith: "kb" });
    assert.ok(
      runs.stall.firstShown < 10_000,
      `result after ${runs.stall.firstShown} ms`,
    );
    assert.equal(runs.stall.row, "Ask Dapty didn't answer in time");
    assert.equal(runs.stall.guidance, undefined);
    assert.equal(runs.stall.retryOffered, 1);
    // The stream was accepted, so the question was not posted again.
    assert.equal(runs.stall.aiRequests.length, 1);
    assert.equal(runs.stall.retry.aiRequests.length, 1);
    assert.match(
      runs.stall.retry.aiRequests[0].path,
      /\/widget\/chat\/stream\?/,
    );
    assert.equal(
      runs.stall.retry.aiRequests[0].body.message,
      `Apty 5.x: ${QUESTION}`,
    );
    assert.match(runs.stall.retry.guidance ?? "", /Clear Hide from widget/);
    assert.equal(runs.stall.retry.modelRequests, 0);
  });

  it("never posts again after an accepted reply that is not a stream (owner A4)", async () => {
    const run = await runCase({ mode: "non_sse" });
    assert.deepEqual(
      run.aiRequests.map((r) => r.path),
      [
        `/ai-service/api/v1/ai/${KB_TENANT}/widget/chat/stream?applicationId=${KB_APP_5X}`,
      ],
    );
    assert.equal(
      run.row,
      "Ask Dapty asked: error: the reply ended before it was complete",
    );
    assert.equal(run.retryOffered, 0);
    assert.deepEqual(run.consoleErrors, []);
  });

  it("makes no call when the policy turns Ask Dapty off", async () => {
    const builtInBefore = browser.builtInAskDapty.length;
    runs.unset = await runCase({ mode: "kb", askDapty: "off" });
    assert.equal(
      runs.unset.row,
      "Ask Dapty: turned off by your organization's policy",
    );
    assert.deepEqual(runs.unset.aiRequests, []);
    assert.equal(browser.builtInAskDapty.length, builtInBefore);
  });

  it("gives identical rows, causes, case issues and content requests in all five runs", () => {
    const [first, ...rest] = Object.values(runs);
    assert.equal(Object.keys(runs).length, 5);
    assert.equal(
      new Set(first.contentRequests).size,
      first.contentRequests.length,
      "one request per file per case (WP10)",
    );
    assert.ok(
      first.contentRequests.every(
        (r) => r.startsWith("GET ") && !r.endsWith("+cookie"),
      ),
      "every content request a GET with no cookie",
    );
    assert.ok(first.contentRequests.length > 0, "the check read the files");
    assert.equal(first.checks.result.length, 1);
    assert.match(first.checks.details.join(" "), /hideFromWidget = true/);
    for (const run of rest) {
      assert.deepEqual(run.checks, first.checks, `${run.mode}: check rows`);
      assert.deepEqual(
        run.caseIssues,
        first.caseIssues,
        `${run.mode}: case issues`,
      );
      assert.deepEqual(
        run.contentRequests,
        first.contentRequests,
        `${run.mode}: content requests`,
      );
    }
    for (const run of Object.values(runs)) {
      assert.equal(run.modelRequests, 0, `${run.mode}: no model request`);
      assert.deepEqual(run.consoleErrors, [], `${run.mode}: console errors`);
    }
  });

  it("says the KB cards are unavailable where the gate is open and no pack is loaded (A-7)", () => {
    assert.equal(runs.kb.cardsUnavailable, 0);
    for (const run of [runs.giveUp, runs.error, runs.stall, runs.unset]) {
      assert.equal(run.cardsUnavailable, 1, `${run.mode}: KB cards row`);
    }
  });

  it("sent only the question, once per case, with no user or chat ID and no cookie", () => {
    const sent = [runs.kb, runs.giveUp, runs.error, runs.stall].flatMap(
      (run) => run.aiRequests,
    );
    assert.equal(sent.length, 4);
    for (const request of sent) {
      assert.equal(request.method, "POST");
      assert.equal(
        request.path,
        `/ai-service/api/v1/ai/${KB_TENANT}/widget/chat/stream?applicationId=${KB_APP_5X}`,
      );
      assert.equal(request.cookie, undefined);
      assert.equal(request.authorization, undefined);
      assert.deepEqual(Object.keys(request.body).sort(), [
        "applicationType",
        "context",
        "envId",
        "message",
      ]);
      assert.equal(request.body.message, `Apty 5.x: ${QUESTION}`);
      assert.deepEqual(request.body.context, []);
    }
  });

  it("asks the built-in KB when the policy sets no askDapty (D-KB-DEFAULT, A-9)", async () => {
    const builtInBefore = browser.builtInAskDapty.length;
    const run = await runCase({ mode: "kb", askDapty: "absent" });
    const sent = browser.builtInAskDapty.slice(builtInBefore);
    assert.deepEqual(run.aiRequests, []);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].method, "POST");
    assert.equal(
      sent[0].url,
      `${BUILT_IN_ASK_DAPTY_ORIGIN}/ai-service/api/v1/ai/${BUILT_IN_KB_TENANT}/widget/chat/stream?applicationId=${BUILT_IN_KB_APP}`,
    );
    assert.deepEqual(JSON.parse(sent[0].body), {
      message: `Apty 5.x: ${QUESTION}`,
      context: [],
      envId: BUILT_IN_KB_ENV,
      applicationType: "GENERIC",
    });
    assert.equal(run.row, "Ask Dapty asked: gave up");
  });
});
