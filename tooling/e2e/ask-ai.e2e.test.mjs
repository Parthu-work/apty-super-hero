/**
 * Ask AI anyway (SE flow WP12), end to end against two fake model APIs: slot
 * A is the policy's `modelA` on OpenAI (the Responses API at `/v1/responses`),
 * slot B the Agent's configured model on Anthropic (`/v1/messages`). The case
 * finds nothing in Apty's data and Ask Dapty gives up, so the case offers
 * Ask AI anyway; the SE clicks it. A passes: its answer is shown and B is
 * never asked. A is refused (401): B answers. Both answers fail the citation
 * check: "Not enough evidence" with the claims to check. A case that found
 * an issue offers no button. Ask Dapty's reply never reaches either model
 * (no policy lets KB text go), and no request carries a cookie.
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
import {
  ensurePolicyBuild,
  setTestAskDapty,
  setTestPolicy,
} from "./policy-build.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const KB_TENANT = "0b7c2a2e-4c1d-4e59-9a55-1f7e1e3c0a11";
const GIVE_UP =
  "I couldn't find information about that in the available documentation. Could you rephrase, or check with your team?";
const CLEAR_QUESTION =
  "My workflow 'Request activities' is not visible in the widget";
const ISSUE_QUESTION = "My workflow 'Take a tour' is not visible in the widget";

/**
 * The widget shown to every user, so a workflow with no segments is a case
 * that finds nothing: the fixture shows it only to two segments, which the
 * page's rules do not match (WNV-06).
 */
const widgetForAll = (text) => {
  const appData = JSON.parse(text);
  const all = { display: "All", selectedSegments: [] };
  return JSON.stringify({
    ...appData,
    environments: appData.environments.map((env) => ({
      ...env,
      widgetDisplayConfig: all,
    })),
    config: {
      ...appData.config,
      widgetConfig: { ...appData.config.widgetConfig, ...all },
    },
  });
};

let browser;
let model;
let site;
let cdn;
let ai;
let openai;
let anthropic;
let modes = { a: "pass", b: "pass" };
const calls = { a: [], b: [] };

const frame = (value) => `data: ${JSON.stringify(value)}\n\n`;

/** The first rule the prompt lists, cited in a sentence that neither praises nor blames it. */
function citedAnswer(prompt) {
  const rule = /check:\/\/([A-Za-z0-9/_-]+)/.exec(prompt)?.[1] ?? "NONE";
  return `Open the workflow in Studio and compare it with check://${rule}.`;
}
const UNCITED = "Turn on the workflow setting in Studio.";

function openaiResponse(text) {
  return {
    id: "resp_e2e",
    object: "response",
    created_at: 1_700_000_000,
    status: "completed",
    model: "gpt-6-luna",
    output: [
      {
        type: "message",
        id: "msg_e2e",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
    incomplete_details: null,
    usage: { input_tokens: 10, output_tokens: 10, total_tokens: 20 },
  };
}

function anthropicResponse(text) {
  return {
    id: "msg_e2e",
    type: "message",
    role: "assistant",
    model: "claude-x",
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  };
}

const promptOf = {
  a: (body) => JSON.stringify(body.input ?? body.messages ?? ""),
  b: (body) => JSON.stringify(body.messages ?? ""),
};

function fakeModel(slot, respond) {
  return startServer((req, res, body) => {
    const parsed = JSON.parse(body || "{}");
    calls[slot].push({
      path: new URL(req.url, "http://x").pathname,
      cookie: req.headers.cookie,
      body: parsed,
    });
    const mode = modes[slot];
    if (mode === "401") {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: { message: "Invalid API key", type: "invalid_request_error" },
        }),
      );
      return;
    }
    const text =
      mode === "pass" ? citedAnswer(promptOf[slot](parsed)) : UNCITED;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(respond(text)));
  });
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
    [`${app}/app-data.json`]: widgetForAll(files["app-data.json"]),
    "/locales/en.json": "{}",
    [`${app}/application-locales.json`]: JSON.stringify([
      {
        id: "1a000000-0000-7000-8000-000000000001",
        localeCode: "en",
        name: "English",
        enabled: true,
        isDefault: true,
      },
    ]),
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [
        `${app}/env-${ENV}/${name}`,
        text,
      ]),
    ),
  };
  cdn = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      (url.pathname === `${tenant}/app-urls.json` ? appUrls() : undefined) ??
        routes[url.pathname] ??
        JSON.stringify({ message: "No data found", status: 404 }),
    );
  });
  ai = await startServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(frame({ type: "done", reply: GIVE_UP, suggestions: [] }));
  });
  openai = await fakeModel("a", openaiResponse);
  anthropic = await fakeModel("b", anthropicResponse);
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1><script>window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify(
      { contentURL: cdn.origin, tenantId: TENANT },
    )};</script>`,
  });
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
  // Owner U-2: the E2E build's own key points Ask Dapty at the fake.
  await setTestAskDapty(browser, {
    aiBackendURL: ai.origin,
    kbTenantId: KB_TENANT,
    kbApplicationIds: { "5.x": "6f9d1c3e-2b4a-4c8d-9e7f-0a1b2c3d4e5f" },
    envId: "prod",
    applicationType: "GENERIC",
  });
  await setTestPolicy(browser, basePolicy());
});

const basePolicy = () => ({
  aptyContentOrigins: [cdn.origin],
  modelA: {
    provider: "openai",
    host: openai.origin,
    model: "gpt-6-luna",
    token: "sk-e2e-a",
  },
});

after(async () => {
  await browser?.close();
  for (const server of [model, site, cdn, ai, openai, anthropic]) {
    server?.close();
  }
});

/** Asks the symptom on the app page, with Anthropic as the Agent's model. */
async function askCase(question) {
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, page, {
    aiProvider: "anthropic",
    aiHost: anthropic.origin,
    aiToken: "sk-ant-e2e",
    aiModel: "claude-x",
  });
  await sendChat(panel, question);
  await panel
    .locator('[data-testid="case-result"]')
    .first()
    .waitFor({ timeout: 45_000 });
  // C7: Ask Dapty's row arrives after the result; the offer waits for it.
  await panel
    .locator(
      '[data-testid="ask-dapty-guidance"], [data-testid="ask-dapty-row"]',
    )
    .first()
    .waitFor({ timeout: 40_000 });
  return { page, panel };
}

async function askAi(panel) {
  await panel.getByRole("button", { name: "Ask AI anyway" }).click();
  const card = panel.getByTestId("ask-ai-card");
  await card.waitFor({ timeout: 30_000 });
  return card;
}

const reset = (a, b) => {
  modes = { a, b };
  calls.a.length = 0;
  calls.b.length = 0;
};

describe("Ask AI anyway (SE flow WP12)", () => {
  it("answers from slot A when its answer passes the citation check, without asking B", async () => {
    reset("pass", "pass");
    const { page, panel } = await askCase(CLEAR_QUESTION);
    const card = await askAi(panel);
    assert.equal(await card.getAttribute("data-status"), "answered");
    assert.match(await card.innerText(), /AI answer · gpt-6-luna/);
    assert.match(await card.innerText(), /check:\/\//);
    assert.equal(calls.a.length, 1);
    assert.equal(calls.a[0].path, "/v1/responses");
    assert.equal(calls.b.length, 0, "slot B is not asked");
    const sent = JSON.stringify(calls.a[0].body);
    assert.match(sent, /UNTRUSTED/);
    assert.match(sent, /Request activities/);
    assert.doesNotMatch(sent, /couldn't find information/, "no Ask Dapty text");
    assert.equal(calls.a[0].cookie, undefined);
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await page.close();
  });

  it("falls to slot B (Anthropic) when slot A is refused, and says why", async () => {
    reset("401", "pass");
    const { page, panel } = await askCase(CLEAR_QUESTION);
    const card = await askAi(panel);
    assert.equal(await card.getAttribute("data-status"), "answered");
    assert.match(await card.innerText(), /AI answer · Anthropic/);
    assert.ok(calls.a.length >= 1);
    assert.equal(calls.b.length, 1);
    assert.equal(calls.b[0].path, "/v1/messages");
    await card.getByText("Why this answer").click();
    assert.match(
      await card.innerText(),
      /gpt-6-luna was not used: not allowed \(key or policy\)/,
    );
    await panel.close();
    await page.close();
  });

  it("is Not enough evidence when both answers fail the citation check", async () => {
    reset("uncited", "uncited");
    const { page, panel } = await askCase(CLEAR_QUESTION);
    const card = await askAi(panel);
    assert.equal(await card.getAttribute("data-status"), "not_enough_evidence");
    assert.match(
      await card.innerText(),
      /Turn on the workflow setting in Studio\./,
    );
    assert.match(await card.innerText(), /\(no citation\)/);
    assert.equal(calls.a.length, 1);
    assert.equal(calls.b.length, 1);
    await panel.close();
    await page.close();
  });

  it("offers no Ask AI when the case found an issue", async () => {
    reset("pass", "pass");
    const { page, panel } = await askCase(ISSUE_QUESTION);
    assert.equal(
      await panel.getByRole("button", { name: "Ask AI anyway" }).count(),
      0,
    );
    assert.equal(calls.a.length + calls.b.length, 0);
    await panel.close();
    await page.close();
  });

  it("with the destinations allowed, still sends no Ask Dapty text: it never goes to a model (owner C11-1)", async () => {
    reset("pass", "pass");
    await setTestPolicy(browser, {
      ...basePolicy(),
      allowedOrigins: [openai.origin, anthropic.origin],
    });
    try {
      const { page, panel } = await askCase(CLEAR_QUESTION);
      const card = await askAi(panel);
      assert.equal(await card.getAttribute("data-status"), "answered");
      const sent = JSON.stringify(calls.a[0].body);
      assert.match(sent, /Ask Dapty gave no guidance\./);
      assert.doesNotMatch(sent, /UNTRUSTED Ask Dapty guidance/);
      assert.doesNotMatch(sent, /couldn't find information/);
      assert.doesNotMatch(sent, /kb:\/\/\d/);
      await panel.close();
      await page.close();
    } finally {
      await setTestPolicy(browser, basePolicy());
    }
  });
});
