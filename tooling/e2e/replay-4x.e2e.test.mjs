/**
 * SE flow WP2: Apty 4.x through the version adapter, with no Client
 * record. A fake 4.x Client in Extension mode injects window.var.js and
 * serves config.json; a local content host serves the 4.x fixtures the way
 * CloudFront does. The Agent finds the 4.x player on the page, matches the
 * page to its environment with app-urls.json, and, for the IDs the SE pins,
 * fetches the files itself: the flow check reaches its verdict with no
 * model request. Every content request is a GET with no cookie, carries
 * the empty token= and the timestamp the 4.x player would use.
 */
import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  callToolThenReport,
  launchBrowser,
  openSidePanel,
  openVerdictDetails,
  ROOT,
  sendChat,
  startMockModel,
  startPageServer,
  startServer,
  tempDir,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-4x",
);
const TENANT = "yA87eWGa";
const APP = "301";
const ENV = "1";
const AGENT_SOURCE = "(published file, fetched by the Agent)";

let browser;
let model;
let site;
let cdn;
const served = [];

const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");

function fakeClient(contentURL) {
  const dir = join(tempDir("apty-e2e-fake-4x-ext-"), "client");
  cpSync(join(ROOT, "tooling/e2e/fixtures/fake-4x-extension-client"), dir, {
    recursive: true,
  });
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      contentURL,
      tenantKey: TENANT,
      regExpUrlFlag: false,
      isSelfHosted: false,
      apiKey: "never-read-by-the-agent",
    }),
  );
  return dir;
}

before(async () => {
  model = await startMockModel();
  site = await startPageServer({
    "/crm/app.html": "<title>CRM</title><h1>Accounts</h1>",
  });
  const pageOrigin = site.origin.replace("127.0.0.1", "localhost");
  const tenant = `/tenant-${TENANT}`;
  const app = `${tenant}/app-${APP}`;
  const appUrls = JSON.parse(fixture("app-urls.json"));
  appUrls[0].environments["1"].url = `${pageOrigin}/crm/*`;
  const routes = {
    [`${tenant}/content-config.json`]: JSON.stringify({ latest: 100 }),
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${tenant}/feature-flag.json`]: fixture("feature-flag.json"),
    [`${app}/content-config.json`]: JSON.stringify({
      latest: 300,
      "env-1": { "flow.json": 31 },
    }),
    [`${app}/app-data.json`]: fixture("app-data.json"),
    [`${app}/segments.json`]: fixture("segments.json"),
    [`${app}/rules.json`]: fixture("rules.json"),
    [`${app}/env-${ENV}/flow.json`]: fixture("flow.json"),
  };
  cdn = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    served.push({
      path: url.pathname,
      method: req.method,
      cookie: req.headers.cookie,
      timestamp: url.searchParams.get("timestamp"),
      token: url.searchParams.has("token")
        ? url.searchParams.get("token")
        : undefined,
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      routes[url.pathname] ??
        JSON.stringify({ message: "No data found", status: 404 }),
    );
  });
  browser = await launchBrowser({
    extensionDir: ensurePolicyBuild(),
    extraExtensions: [fakeClient(cdn.origin)],
  });
  // The fake content host is on loopback, so the policy must list it (A1).
  await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  cdn?.close();
});

async function openApp() {
  const app = await browser.context.newPage();
  const url = new URL(`${site.origin}/crm/app.html`);
  url.hostname = "localhost";
  await app.goto(url.href);
  // Chrome leaves chrome-extension:// loads out of resource timing; the probe also reads script[src].
  await app.waitForFunction(() =>
    Array.from(document.scripts).some((s) => s.src.endsWith("/window.var.js")),
  );
  return app;
}

describe("Apty 4.x through the version adapter, with no Client record", () => {
  it("finds the 4.x player in Extension mode and the page's environment by app-urls.json", async () => {
    const app = await openApp();
    const panel = await openSidePanel(browser, model, app);
    model.script(callToolThenReport("resolve_apty_context", {}));
    await sendChat(panel, "Which Apty setup is this page on?");
    const result = panel.getByText(/RESULT: /);
    await result.waitFor({ timeout: 30_000 });
    const text = await result.textContent();
    assert.match(text, /"version":"4\.x"/);
    assert.match(text, /"mode":"extension"/);
    assert.match(text, /"applicationId":"301"/);
    assert.match(text, /"environmentId":"1"/);
    assert.match(text, /"environment":"url-match"/);
    assert.ok(!text.includes("never-read-by-the-agent"));
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("checks a flow hidden from the widget on the files the Agent fetches for the pinned IDs", async () => {
    const app = await openApp();
    const panel = await openSidePanel(browser, model, app);
    model.script(
      callToolThenReport("resolve_apty_context", {
        tenantId: TENANT,
        applicationId: APP,
        environmentId: ENV,
      }),
    );
    await sendChat(
      panel,
      `Use tenant ${TENANT}, application ${APP} and environment ${ENV}`,
    );
    await panel
      .getByText(/RESULT: .*"pinned":true/)
      .waitFor({ timeout: 30_000 });
    const before = model.requests.length;
    const requestsBefore = served.length;

    await sendChat(
      panel,
      "My workflow 'Close a deal' is not visible in the widget",
    );

    const card = panel.getByRole("region", {
      name: "Why “Close a deal” may not be visible",
    });
    await card.waitFor({ timeout: 30_000 });
    await openVerdictDetails(card);
    await card.getByText("flow.json: hideInWidget = true").waitFor();
    await card.getByText(AGENT_SOURCE).first().waitFor();
    assert.equal(
      model.requests.length,
      before,
      "the check made no model request",
    );

    const fetched = served.slice(requestsBefore);
    const flow = fetched.find((r) => r.path.endsWith(`/env-${ENV}/flow.json`));
    assert.ok(flow, "flow.json was fetched for the pinned environment");
    assert.equal(
      flow.timestamp,
      "31",
      "flow.json carries the 4.x player's timestamp",
    );
    const text = await card.textContent();
    assert.ok(!text.includes("http"), "the card shows no URL");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("made only GETs with no cookie, each with the empty token=", () => {
    assert.ok(served.length > 0);
    for (const request of served) {
      assert.equal(request.method, "GET");
      assert.equal(request.cookie, undefined);
      assert.equal(
        request.token,
        "",
        `${request.path} carries an empty token=`,
      );
    }
  });
});
