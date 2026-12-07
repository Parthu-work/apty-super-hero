/**
 * D-01 / SCR-13 (owner, 2026-12-04: follow the evidence): a 4.x page in
 * Extension mode whose CSP (a <meta> tag here) allows neither unsafe-eval
 * nor inline scripts, with no <letznav-app-player> on it and a published,
 * non-empty segment-js.js. window.var.js still replies {} there
 * (apty-assist `player3.0/window.var.js:33-53@bbb4cbc`), so the case says
 * the script does not hold the widget back and the segments see an empty
 * object; the row stays a possible cause, never an issue. The Agent reads
 * segment-js.js as text and never runs it: window.__ran, which the script
 * would set, stays undefined.
 */
import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  launchBrowser,
  openSidePanel,
  ROOT,
  sendChat,
  startMockModel,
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
const SEGMENT_JS =
  "window.__ran = true;\nwindow.segmentData = { role: 'sales' };";
const FREEZE =
  /segment-js\.js does not hold the widget back: the page's CSP blocks unsafe-eval and inline scripts, so segment-js\.js cannot run and the player gets an empty object/;

let browser;
let model;
let site;
let cdn;
const served = [];

const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");

function fakeClient(contentURL) {
  const dir = join(tempDir("apty-e2e-fake-4x-segjs-"), "client");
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
    }),
  );
  return dir;
}

before(async () => {
  model = await startMockModel();
  // /crm/app.html sets its CSP in a <meta> tag; /crm/header.html only in
  // the response header, which the service worker reads (B3).
  site = await startServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    const page = "<!doctype html><title>CRM</title><h1>Accounts</h1>";
    if (path === "/crm/app.html") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(
        `<!doctype html><meta http-equiv="Content-Security-Policy" content="script-src 'self'"><title>CRM</title><h1>Accounts</h1>`,
      );
    } else if (path === "/crm/header.html") {
      res.writeHead(200, {
        "content-type": "text/html",
        "content-security-policy": "script-src 'self'",
      });
      res.end(page);
    } else {
      res.writeHead(404).end();
    }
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
    [`${app}/content-config.json`]: JSON.stringify({ latest: 300 }),
    [`${app}/app-data.json`]: fixture("app-data.json"),
    [`${app}/segments.json`]: fixture("segments.json"),
    [`${app}/rules.json`]: fixture("rules.json"),
    [`${app}/env-${ENV}/flow.json`]: fixture("flow.json"),
  };
  cdn = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    served.push(url.pathname);
    if (url.pathname === `${app}/env-${ENV}/segment-js.js`) {
      res.writeHead(200, { "content-type": "application/javascript" });
      res.end(SEGMENT_JS);
      return;
    }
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
  await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  cdn?.close();
});

async function openApp(path) {
  const app = await browser.context.newPage();
  const url = new URL(`${site.origin}${path}`);
  url.hostname = "localhost";
  await app.goto(url.href);
  await app.waitForFunction(() =>
    Array.from(document.scripts).some((s) => s.src.endsWith("/window.var.js")),
  );
  return app;
}

describe("D-01: segment-js.js read, never run (4.x)", () => {
  it("says a CSP-blocked segment-js.js gives the segments an empty object, not a freeze, and window.__ran stays undefined", async () => {
    const app = await openApp("/crm/app.html");
    const panel = await openSidePanel(browser, model, app);
    const before = model.requests.length;

    // A missing flow runs as a case, whose Load group holds D-01.
    await sendChat(
      panel,
      "My workflow 'Close a deal' is not visible in the widget",
    );
    await panel.getByText(FREEZE).first().waitFor({ timeout: 30_000 });
    await panel
      .getByText("segment-js.js: published, not empty")
      .first()
      .waitFor();
    // SCR-12: the same CSP blocks what segment-js.js needs.
    await panel
      .getByText(
        /segment-js\.js needs 'unsafe-eval' or inline scripts, which this page's Content-Security-Policy does not allow/,
      )
      .first()
      .waitFor();

    assert.ok(
      served.some((p) => p.endsWith("/segment-js.js")),
      "segment-js.js was read",
    );
    assert.equal(
      await app.evaluate(() => window.__ran),
      undefined,
      "the script never ran",
    );
    const text = await panel.locator("body").innerText();
    assert.ok(!text.includes("segmentData"), "the script's text is not shown");
    assert.ok(
      !text.includes("and it never will"),
      "no freeze is claimed where window.var.js replies {}",
    );
    assert.equal(model.requests.length, before, "no model request");
    await panel.close();
    await app.close();
  });

  it("reads the CSP from the document's response header when the page has no <meta> policy (B3)", async () => {
    const app = await openApp("/crm/header.html");
    assert.equal(
      await app.evaluate(
        () =>
          document.querySelectorAll(
            'meta[http-equiv="Content-Security-Policy" i]',
          ).length,
      ),
      0,
    );
    const panel = await openSidePanel(browser, model, app);
    await sendChat(
      panel,
      "My workflow 'Close a deal' is not visible in the widget",
    );
    await panel.getByText(FREEZE).first().waitFor({ timeout: 30_000 });
    assert.equal(await app.evaluate(() => window.__ran), undefined);
    await panel.close();
    await app.close();
  });
});
