/**
 * SE flow WP6: the intake. A bare how-to reads no content file. With
 * ask-first mode on (here set by the policy, which also locks it), a symptom
 * shows the intake card with the page's IDs and the fake content host gets
 * no request until Run checks; then the check runs. With the mode off, the
 * same symptom on the same page runs at once, with no question.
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
const SYMPTOM = "My workflow 'Create a lead' is not visible in the widget";

let browser;
let model;
let site;
let cdn;
/** Every path the fake content host was asked for. */
const contentRequests = [];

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
    contentRequests.push(url.pathname);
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
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  cdn?.close();
});

async function panelOnApp() {
  const app = await browser.context.newPage();
  await app.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, app);
  return { app, panel };
}

const verdictCard = (panel) =>
  panel.getByRole("region", {
    name: "Why “Create a lead” may not be visible",
  });

describe("the intake (SE flow WP6)", () => {
  it("a bare how-to makes no content-file request", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
    const { app, panel } = await panelOnApp();
    contentRequests.length = 0;
    const before = model.requests.length;

    await sendChat(panel, "How do I publish a workflow?");
    await panel.getByText("No script set.").waitFor({ timeout: 30_000 });

    assert.deepEqual(contentRequests, [], "the content host was not asked");
    assert.equal(model.requests.length, before + 1, "one answer request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("ask-first mode reads no content file until Run checks", async () => {
    await setTestPolicy(browser, {
      aptyContentOrigins: [cdn.origin],
      aptyAskFirst: true,
    });
    const { app, panel } = await panelOnApp();
    contentRequests.length = 0;
    const before = model.requests.length;

    await sendChat(panel, SYMPTOM);
    const card = panel.getByTestId("intake-card");
    await card.waitFor({ timeout: 30_000 });
    assert.equal(
      await card.getByLabel("Tenant ID").inputValue(),
      TENANT,
      "the page's tenant is shown",
    );
    await card.getByText("from page").first().waitFor();
    await card.getByText(/no Apty file is read/).waitFor();
    assert.deepEqual(contentRequests, [], "nothing was read before the click");

    await card.getByRole("button", { name: "Run checks" }).click();
    await verdictCard(panel).waitFor({ timeout: 30_000 });
    assert.ok(
      contentRequests.some((path) => path.endsWith("/workflow.json")),
      "the check read the files after the click",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("ask-first mode: a name with no kind reads no content file until Run checks, and the card says the kind is decided then", async () => {
    await setTestPolicy(browser, {
      aptyContentOrigins: [cdn.origin],
      aptyAskFirst: true,
    });
    const { app, panel } = await panelOnApp();
    contentRequests.length = 0;
    const before = model.requests.length;

    await sendChat(panel, "why am I not able to see Qualify A Lead");
    const card = panel.getByTestId("intake-card");
    await card.waitFor({ timeout: 30_000 });
    assert.deepEqual(contentRequests, [], "nothing was read before the click");
    assert.equal(
      await card.getByTestId("intake-item-kind").innerText(),
      "Apty item (kind decided after Run checks)",
    );

    await card.getByRole("button", { name: "Run checks" }).click();
    await panel
      .getByRole("region", { name: "Why “Qualify a lead” may not be visible" })
      .waitFor({ timeout: 30_000 });
    assert.ok(
      contentRequests.some((path) => path.endsWith("/workflow.json")),
      "the files were read after the click",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("a rule question about a published 5.x name shows its rules from the files, with no model request", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
    const { app, panel } = await panelOnApp();
    const before = model.requests.length;

    await sendChat(panel, "what are the rules for the workflow Qualify a lead");
    const rules = panel.getByTestId("item-rules");
    await rules.waitFor({ timeout: 30_000 });
    const text = await rules.innerText();
    const result = "(true on this page|false on this page|not decided)";
    assert.match(
      text,
      new RegExp(`Visibility rule "On a lead page": ${result}`),
    );
    assert.match(text, new RegExp(`Segment "Sales team": ${result}`));
    assert.ok(
      contentRequests.some((path) => path.endsWith("/rule.json")),
      "the rules came from rule.json",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("owner A6: Re-check under ask-first shows no intake, keeps the confirmed IDs and reads the files again", async () => {
    await setTestPolicy(browser, {
      aptyContentOrigins: [cdn.origin],
      aptyAskFirst: true,
    });
    const { app, panel } = await panelOnApp();
    const before = model.requests.length;

    await sendChat(panel, SYMPTOM);
    const card = panel.getByTestId("intake-card");
    await card.waitFor({ timeout: 30_000 });
    await card.getByRole("button", { name: "Run checks" }).click();
    const first = verdictCard(panel);
    await first.waitFor({ timeout: 30_000 });
    contentRequests.length = 0;

    await first.getByRole("button", { name: "Re-check" }).click();
    const verdicts = panel.getByRole("region", {
      name: "Why “Create a lead” may not be visible",
    });
    const deadline = Date.now() + 30_000;
    while ((await verdicts.count()) < 2 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(await verdicts.count(), 2, "Re-check ran the checks again");
    assert.equal(
      await panel.getByTestId("intake-card").count(),
      1,
      "no second intake card",
    );
    assert.ok(
      contentRequests.some((path) =>
        path.endsWith(`/env-${ENV}/workflow.json`),
      ),
      "Re-check read the confirmed environment's files again",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });

  it("with the mode off, a symptom on a page where Apty runs asks nothing", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [cdn.origin] });
    const { app, panel } = await panelOnApp();

    await sendChat(panel, SYMPTOM);
    await verdictCard(panel).waitFor({ timeout: 30_000 });
    assert.equal(await panel.getByTestId("intake-card").count(), 0);
    await panel.close();
    await app.close();
  });
});
