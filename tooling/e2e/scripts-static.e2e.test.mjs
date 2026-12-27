/**
 * SE flow WP16: the Scripts group's static checks, with no customer code
 * run. rule.json holds a rule whose custom script reads window.user and
 * sets window.__ran if it ever runs. The page runs the player in Injected
 * mode, where a rule script runs in the page's own world, so the check is
 * that the page has no window.user (SCR-09), not the isolated world
 * (SCR-06, Extension mode only). The case shows the script by its owner and
 * field as an issue, never its text, and window.__ran stays undefined.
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

let browser;
let model;
let site;
let cdn;

before(async () => {
  model = await startMockModel();
  const files = Object.fromEntries(
    readdirSync(FIXTURES).map((name) => [
      name,
      readFileSync(join(FIXTURES, name), "utf8"),
    ]),
  );
  // A rule whose custom script reads a page global the page does not set
  // (SCR-09 in Injected mode) and would set window.__ran if it ever ran.
  const rules = JSON.parse(files["rule.json"]);
  rules.push({
    ...rules[0],
    id: "01000000-0000-7000-8000-0000000000c1",
    name: "Is manager",
    definition: {
      type: "condition",
      operator: "eq",
      left: {
        kind: "var",
        source: "customScript",
        key: "window.__ran = true; return window.user.isManager",
      },
      right: { kind: "literal", value: true },
    },
  });
  // SCR-10: a rule reading augmentation key "tier", which the page never sets.
  rules.push({
    ...rules[0],
    id: "01000000-0000-7000-8000-0000000000c2",
    name: "Needs tier",
    definition: {
      type: "condition",
      operator: "eq",
      left: { kind: "var", source: "augmentation", key: "tier.level" },
      right: { kind: "literal", value: 2 },
    },
  });
  // SCR-23: the player gives each of a rule script's 15 tries 500 ms.
  rules.push({
    ...rules[0],
    id: "01000000-0000-7000-8000-0000000000c3",
    name: "Slow answer",
    definition: {
      type: "condition",
      operator: "eq",
      left: {
        kind: "var",
        source: "customScript",
        key: "await new Promise((r) => setTimeout(r, 900)); return true",
      },
      right: { kind: "literal", value: true },
    },
  });
  files["rule.json"] = JSON.stringify(rules);
  // A named item's check reports only the page keys its own rules read.
  files["workflow.json"] = JSON.stringify(
    JSON.parse(files["workflow.json"]).map((workflow) =>
      workflow.locales?.some(({ name }) => name === "Create a lead")
        ? {
            ...workflow,
            visibilityRuleId: "01000000-0000-7000-8000-0000000000c2",
          }
        : workflow,
    ),
  );
  const tenant = `/tenant-${TENANT}`;
  const app = `${tenant}/app-${APP}`;
  // The UAT environment lists the test page's origin, so the page URL picks it.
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
    // The default language's player strings, a root file (AUDIT-CORRECTIONS B2).
    "/locales/en.json": "{}",
    // A published application has its languages (SE flow WP8 reads them).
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
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1><script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: cdn.origin, tenantId: TENANT })};
</script>`,
  });
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
  await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  cdn?.close();
});

describe("customer scripts, checked without running them (SE flow WP16)", () => {
  it("SCR-09, SCR-23: a rule script reading a page global the page does not set, one slower than a try allows, and window.__ran stays undefined", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app);
    const before = model.requests.length;

    await sendChat(
      panel,
      "My workflow 'Create a lead' is not visible in the widget",
    );
    await panel
      .getByText(
        /Rule "Is manager" → custom script: window\.user is not set on this page/,
      )
      .first()
      .waitFor({ timeout: 30_000 });

    await panel
      .getByText(
        /Key "tier" is used by rule "Needs tier", but the page's window\.aptyAugmentation has no such key/,
      )
      .first()
      .waitFor({ timeout: 30_000 });
    await panel
      .getByText(/Rule "Slow answer" → custom script: .*gives each try 500 ms/)
      .first()
      .waitFor({ timeout: 30_000 });
    assert.equal(
      await app.evaluate(() => window.__ran),
      undefined,
      "the script never ran",
    );
    const text = await panel.locator("body").innerText();
    assert.ok(!text.includes("isManager"), "the script's text is not shown");
    assert.equal(model.requests.length, before, "no model request");
    await panel.close();
    await app.close();
  });
});
