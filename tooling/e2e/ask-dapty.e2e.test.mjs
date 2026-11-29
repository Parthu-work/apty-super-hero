/**
 * SE flow WP11 with WP10 (AUDIT-CORRECTIONS C7, A11): a workflow case asks
 * Ask Dapty beside its checks. Whatever Ask Dapty does (answers from the KB,
 * gives up, sends an error, stalls, or is not set up), the case's rows,
 * issues and content requests are the same, and the result shows as soon as
 * the checks finish; the guidance, or the outcome and the KB cards when the
 * gate is open, are added after. The ai-service is a local fake speaking the
 * stream route's SSE frames; no request carries a user or chat ID, a cookie
 * or credentials, and no model request is made.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  launchBrowser,
  openSidePanel,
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
const KB_TENANT = "0b000000-0000-7000-8000-000000000001";
const KB_APP = "0b000000-0000-7000-8000-000000000002";
const GIVE_UP =
  "I couldn't find information about that in the available documentation. Could you rephrase, or check with your team?";
/** Ask Dapty is asked once per changed question (A11), so each mode words it a little differently. */
const QUESTIONS = {
  kb: "My workflow 'Create a lead' is not visible in the widget",
  gaveUp: "My workflow 'Create a lead' is missing from the widget",
  error: "Workflow 'Create a lead' is not visible in the widget",
  stall: "Workflow 'Create a lead' is missing from the widget",
  unset: "The workflow 'Create a lead' is not visible in the widget",
};

let browser;
let model;
let site;
let cdn;
let ai;
let mode = "kb";
const cdnRequests = [];
/** Where each run's content requests start, so a run counts only its own. */
const runStarts = [];
const aiRequests = [];

const frame = (value) => `data: ${JSON.stringify(value)}\n\n`;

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
  const appUrls = () =>
    JSON.stringify(
      JSON.parse(files["app-urls.json"]).map((application) => ({
        ...application,
        environments: application.environments.map((env) =>
          env.id === ENV ? { ...env, urls: [`${site.origin}/`] } : env,
        ),
      })),
    );
  const routes = {
    [`${tenant}/content-config.json`]: "{}",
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
    cdnRequests.push({
      path: url.pathname,
      method: req.method,
      cookie: req.headers.cookie,
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      (url.pathname === `${tenant}/app-urls.json` ? appUrls() : undefined) ??
        routes[url.pathname] ??
        JSON.stringify({ message: "No data found", status: 404 }),
    );
  });
  ai = await startServer((req, res, body) => {
    const url = new URL(req.url, "http://x");
    aiRequests.push({
      path: url.pathname,
      method: req.method,
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
      body,
      mode,
    });
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (mode === "stall") return; // headers only: no frame ever comes
    if (mode === "kb") {
      res.write(frame({ type: "tool_start", name: "knowledge_retrieve" }));
      res.write(frame({ type: "tool_end", name: "knowledge_retrieve" }));
      res.end(
        frame({
          type: "done",
          reply: "Open the Workflows tab [1].",
          suggestions: [],
        }),
      );
    } else if (mode === "gaveUp") {
      res.end(frame({ type: "done", reply: GIVE_UP, suggestions: [] }));
    } else {
      res.end(frame({ type: "error", message: "upstream failed" }));
    }
  });
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1><script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: cdn.origin, tenantId: TENANT })};
</script>`,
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

const askDaptyPolicy = () => ({
  aiBackendURL: ai.origin,
  kbTenantId: KB_TENANT,
  kbApplicationIds: { "5.x": KB_APP },
  envId: "1",
  applicationType: "SALESFORCE",
});

/** One case in a fresh panel: what the result showed when it first appeared, and what came after. */
async function runCase(withAskDapty, question) {
  await setTestPolicy(browser, {
    aptyContentOrigins: [cdn.origin],
    ...(withAskDapty ? { askDapty: askDaptyPolicy() } : {}),
  });
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, page);
  const modelBefore = model.requests.length;
  const cdnBefore = cdnRequests.length;
  const index = runStarts.push(cdnBefore) - 1;
  const sent = Date.now();
  await sendChat(panel, question);
  const result = panel.getByTestId("case-result");
  await result.waitFor({ timeout: 15_000 });
  const firstShown = Date.now() - sent;
  const issues = await result
    .locator("li[data-rule-id]")
    .evaluateAll((items) => items.map((li) => li.getAttribute("data-rule-id")));
  const status = await result.getAttribute("data-status");
  return {
    panel,
    page,
    firstShown,
    issues,
    status,
    cdnPaths: () =>
      cdnRequests
        .slice(cdnBefore, runStarts[index + 1] ?? cdnRequests.length)
        .map((r) => r.path)
        .sort(),
    modelRequests: () => model.requests.length - modelBefore,
  };
}

describe("Ask Dapty beside a workflow case (SE flow WP11, WP10, C7)", () => {
  const runs = {};

  it("answers from the KB: guidance added after the result, and no KB card", async () => {
    mode = "kb";
    const run = await runCase(true, QUESTIONS.kb);
    const guidance = run.panel.getByTestId("ask-dapty-guidance");
    await guidance.waitFor({ timeout: 30_000 });
    assert.match(await guidance.textContent(), /Open the Workflows tab \[1\]/);
    assert.equal(await run.panel.getByTestId("case-kb-cards").count(), 0);
    runs.kb = run;
  });

  it("gives up: the outcome is named after the result", async () => {
    mode = "gaveUp";
    const run = await runCase(true, QUESTIONS.gaveUp);
    const row = run.panel.getByTestId("ask-dapty-row");
    await row.waitFor({ timeout: 30_000 });
    assert.match(await row.textContent(), /gave up/);
    runs.gaveUp = run;
  });

  it("sends an error event: named after the result", async () => {
    mode = "error";
    const run = await runCase(true, QUESTIONS.error);
    const row = run.panel.getByTestId("ask-dapty-row");
    await row.waitFor({ timeout: 30_000 });
    assert.match(await row.textContent(), /error/);
    runs.error = run;
  });

  it("stalls: the result shows first, long before Ask Dapty's 20 s limit (C7)", async () => {
    mode = "stall";
    const run = await runCase(true, QUESTIONS.stall);
    assert.ok(run.firstShown < 10_000, `result after ${run.firstShown} ms`);
    assert.equal(await run.panel.getByTestId("ask-dapty-guidance").count(), 0);
    const row = run.panel.getByTestId("ask-dapty-row");
    await row.waitFor({ timeout: 40_000 });
    assert.match(await row.textContent(), /timed out|error/i);
    runs.stall = run;
  });

  it("is not set up: no ai-service request at all", async () => {
    const before = aiRequests.length;
    const run = await runCase(false, QUESTIONS.unset);
    assert.equal(aiRequests.length, before);
    runs.unset = run;
  });

  it("gives identical rows, issues and content requests in every mode, with no model request", () => {
    const all = Object.values(runs);
    assert.equal(all.length, 5);
    for (const run of all.slice(1)) {
      assert.deepEqual(run.issues, all[0].issues);
      assert.equal(run.status, all[0].status);
      assert.deepEqual(run.cdnPaths(), all[0].cdnPaths());
    }
    for (const run of all) assert.equal(run.modelRequests(), 0);
    // One request per file per case (WP10).
    const paths = all[0].cdnPaths();
    assert.equal(new Set(paths).size, paths.length);
  });

  it("sends no user or chat ID, cookie or credentials to the ai-service or the content host", () => {
    const posts = aiRequests.filter((r) => r.method === "POST");
    assert.ok(posts.length >= 4);
    for (const request of posts) {
      assert.equal(request.cookie, undefined);
      assert.equal(request.authorization, undefined);
      const body = JSON.parse(request.body);
      assert.equal(body.userId, undefined);
      assert.equal(body.chatId, undefined);
      assert.deepEqual(body.context, []);
    }
    for (const request of cdnRequests) {
      assert.equal(request.method, "GET");
      assert.equal(request.cookie, undefined);
    }
  });
});
