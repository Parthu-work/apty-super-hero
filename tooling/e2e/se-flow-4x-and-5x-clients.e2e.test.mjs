/**
 * An SE with both a 4.x and a 5.x Apty Client installed: each Client's
 * content script runs on every page, so the page shows both players. The
 * Agent checks the Client whose tenant has an application that matches the
 * page, so a 4.x page is checked as 4.x without asking for the version, and
 * an item named with no kind ("… not visible in widget") is found among
 * that tenant's published workflows instead of running the widget check.
 */
import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  launchBrowser,
  ROOT,
  startMockModel,
  startPageServer,
  tempDir,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import { runCase, startContentHost } from "./se-flow-kit.mjs";

const FIXTURES_4X = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-4x",
);
const TENANT_4X = "yA87eWGa";
const APP_4X = "301";
const TENANT_5X = "0f000000-0000-7000-8000-0000000000aa";

const fixture = (name) => readFileSync(join(FIXTURES_4X, name), "utf8");

let browser;
let model;
let site;
let pageOrigin;
let host4x;
let host5x;

function routes4x() {
  const tenant = `/tenant-${TENANT_4X}`;
  const app = `${tenant}/app-${APP_4X}`;
  const appUrls = JSON.parse(fixture("app-urls.json")).slice(0, 1);
  appUrls[0].environments["1"].url = `${pageOrigin}/crm/*`;
  return {
    [`${tenant}/content-config.json`]: JSON.stringify({ latest: 100 }),
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${tenant}/feature-flag.json`]: fixture("feature-flag.json"),
    [`${app}/content-config.json`]: JSON.stringify({ latest: 300 }),
    [`${app}/app-data.json`]: fixture("app-data.json"),
    [`${app}/segments.json`]: fixture("segments.json"),
    [`${app}/rules.json`]: fixture("rules.json"),
    [`${app}/env-1/flow.json`]: fixture("flow.json"),
  };
}

/** The 5.x tenant's only application is elsewhere: only its app-urls.json is read. */
function routes5x() {
  return () => ({
    [`/tenant-${TENANT_5X}/content-config.json`]: "{}",
    [`/tenant-${TENANT_5X}/app-urls.json`]: JSON.stringify([
      {
        id: "0a000000-0000-7000-8000-0000000000aa",
        name: "Billing",
        environments: [
          {
            id: "0e000000-0000-7000-8000-0000000000aa",
            name: "Production",
            order: 1,
            urls: [`${pageOrigin}/billing/*`],
          },
        ],
      },
    ]),
  });
}

function fakeClient4x(contentURL) {
  const dir = join(tempDir("apty-e2e-4x-and-5x-four-"), "client");
  cpSync(join(ROOT, "tooling/e2e/fixtures/fake-4x-extension-client"), dir, {
    recursive: true,
  });
  writeFileSync(
    join(dir, "config.json"),
    JSON.stringify({
      contentURL,
      tenantKey: TENANT_4X,
      regExpUrlFlag: false,
      isSelfHosted: false,
    }),
  );
  return dir;
}

function fakeClient5x(contentURL) {
  const dir = tempDir("apty-e2e-4x-and-5x-five-");
  cpSync(join(ROOT, "tooling/e2e/fixtures/fake-5x-client"), dir, {
    recursive: true,
  });
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  manifest.content_scripts[0].matches = ["http://localhost/*"];
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  const config = JSON.parse(
    readFileSync(join(dir, "player-config.json"), "utf8"),
  );
  writeFileSync(
    join(dir, "player-config.json"),
    JSON.stringify({ ...config, contentURL, tenantId: TENANT_5X }),
  );
  return dir;
}

before(async () => {
  model = await startMockModel();
  site = await startPageServer({
    "/crm/app.html": "<title>CRM</title><h1>Accounts</h1>",
  });
  pageOrigin = site.origin.replace("127.0.0.1", "localhost");
  host4x = await startContentHost(routes4x);
  host5x = await startContentHost(routes5x());
  browser = await launchBrowser({
    extensionDir: ensurePolicyBuild(),
    extraExtensions: [
      fakeClient5x(host5x.host.origin),
      fakeClient4x(host4x.host.origin),
    ],
  });
  await setTestPolicy(browser, {
    aptyContentOrigins: [host4x.host.origin, host5x.host.origin],
  });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  host4x?.host.close();
  host5x?.host.close();
});

describe("a 4.x and a 5.x Apty Client on one page", () => {
  it("checks the 4.x workflow a message names with no kind, without asking for the version, and reads only app-urls.json from the 5.x host", async () => {
    const readFrom5x = host5x.served.length;
    const run = await runCase(
      { browser, model, served: host4x.served },
      {
        open: async () => {
          const page = await browser.context.newPage();
          await page.goto(`${pageOrigin}/crm/app.html`);
          await page.waitForFunction(() =>
            Array.from(document.scripts).some((s) =>
              s.src.endsWith("/window.var.js"),
            ),
          );
          return page;
        },
        message: "Close a deal not visible in widget",
        title: "Why “Close a deal” may not be visible",
      },
    );
    assert.match(run.text, /hideInWidget = true/);
    assert.doesNotMatch(run.text, /version is not known/);
    assert.ok(
      run.keptRowIds.some((id) => id.startsWith("4.x:")),
      `the case's rows are 4.x: ${run.keptRowIds.join(" ")}`,
    );
    assert.doesNotMatch(run.text, /which version|4\.x or 5\.x|which tenant/i);
    assert.ok(
      run.requests.some(
        (r) => r.path === `/tenant-${TENANT_4X}/app-${APP_4X}/env-1/flow.json`,
      ),
      run.requests.map((r) => r.path).join(" "),
    );
    const from5x = host5x.served
      .slice(readFrom5x)
      .map((r) => r.path)
      .sort();
    assert.deepEqual(
      from5x.filter((path) => !path.endsWith("/content-config.json")),
      [`/tenant-${TENANT_5X}/app-urls.json`],
    );
  });
});
