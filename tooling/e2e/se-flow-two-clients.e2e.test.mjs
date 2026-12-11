/**
 * Two 5.x Apty Clients on one page, as an SE who supports several
 * applications has: each Client's content script runs on every page, so the
 * page shows both. The Agent checks the one whose tenant has an application
 * that matches the page, and reads only that tenant's files: from the other
 * Client's content host it reads content-config.json (the timestamp
 * app-urls.json is asked with) and app-urls.json, and nothing else.
 */
import assert from "node:assert/strict";
import { cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
import { assertCleanCase, runCase, startContentHost } from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT_A = "0f000000-0000-7000-8000-0000000000aa";
const TENANT_B = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";

const files = Object.fromEntries(
  readdirSync(FIXTURES).map((name) => [
    name,
    readFileSync(join(FIXTURES, name), "utf8"),
  ]),
);

let browser;
let model;
let site;
let hostA;
let hostB;

/** A tenant's published files, its one environment on `url` only. */
function routes(tenantId, url) {
  const tenant = `/tenant-${tenantId}`;
  const app = `${tenant}/app-${APP}`;
  const env = `${app}/env-${ENV}`;
  const appUrls = JSON.parse(files["app-urls.json"]).map((application) => ({
    ...application,
    environments: application.environments.map((e) =>
      e.id === ENV ? { ...e, urls: [url] } : e,
    ),
  }));
  return () => ({
    [`${tenant}/content-config.json`]: "{}",
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${app}/app-data.json`]: files["app-data.json"],
    "/locales/en.json": "{}",
    [`${app}/application-locales.json`]: JSON.stringify([
      {
        id: "1a000000-0000-7000-8000-000000000001",
        localeCode: "en",
        name: "English",
        enabled: true,
        isDefault: true,
        rtl: false,
      },
    ]),
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [`${env}/${name}`, text]),
    ),
  });
}

/** A fake 5.x Client in Extension mode for `tenantId`, on localhost pages. */
function fakeClient5x(name, contentURL, tenantId) {
  const dir = tempDir(`apty-e2e-two-clients-${name}-`);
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
    JSON.stringify({ ...config, contentURL, tenantId }),
  );
  return dir;
}

before(async () => {
  model = await startMockModel();
  site = await startPageServer({
    "/crm.html": "<title>CRM</title><h1>Leads</h1>",
  });
  const local = site.origin.replace("127.0.0.1", "localhost");
  hostA = await startContentHost(routes(TENANT_A, `${local}/billing`));
  hostB = await startContentHost(routes(TENANT_B, `${local}/crm`));
  browser = await launchBrowser({
    extensionDir: ensurePolicyBuild(),
    extraExtensions: [
      fakeClient5x("a", hostA.host.origin, TENANT_A),
      fakeClient5x("b", hostB.host.origin, TENANT_B),
    ],
  });
  await setTestPolicy(browser, {
    aptyContentOrigins: [hostA.host.origin, hostB.host.origin],
  });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  hostA?.host.close();
  hostB?.host.close();
});

describe("two 5.x Apty Clients on one page", () => {
  it("checks the Client whose application matches the page and reads only app-urls.json and its timestamp from the other", async () => {
    const readFromA = hostA.served.length;
    const run = await runCase(
      { browser, model, served: hostB.served },
      {
        open: async () => {
          const page = await browser.context.newPage();
          await page.goto(
            `${site.origin.replace("127.0.0.1", "localhost")}/crm.html`,
          );
          return page;
        },
        userId: "user-0001",
        message: "the 'Take a tour' workflow doesn't open when I click it",
        title: "Why “Take a tour” may not open",
      },
    );
    assertCleanCase(run, {
      contentConfigs: [`/tenant-${TENANT_B}/content-config.json`],
    });
    assert.ok(
      run.requests.some(
        (r) =>
          r.path === `/tenant-${TENANT_B}/app-${APP}/env-${ENV}/workflow.json`,
      ),
      run.requests.map((r) => r.path).join(" "),
    );
    const fromA = hostA.served.slice(readFromA);
    assert.deepEqual(fromA.map((r) => [r.method, r.path]).sort(), [
      ["GET", `/tenant-${TENANT_A}/app-urls.json`],
      ["GET", `/tenant-${TENANT_A}/content-config.json`],
    ]);
    assert.ok(fromA.every((r) => r.cookie === undefined));
    assert.doesNotMatch(run.text, /which version|which tenant/i);
  });
});
