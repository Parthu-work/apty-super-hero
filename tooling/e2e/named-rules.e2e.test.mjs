/**
 * A rule question about a published 4.x name ("what are the rules for …")
 * is answered from the content files: each rule as published, its
 * conditions, and its result on the page, with no model request. With no AI
 * key set, a lookup and that rule question still answer from the files, and
 * a free question is not sent: the setup card shows instead. Synthetic
 * content only.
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
  startPageServer,
  tempDir,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import { startContentHost } from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-4x",
);
const TENANT = "yA87eWGa";
const APP = "301";
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");
const tenant = `/tenant-${TENANT}`;
const app = `${tenant}/app-${APP}`;
const RULE_QUESTION = "what are the rules for the workflow Log a call";

let browser;
let model;
let site;
let content;
let pageOrigin;

function routes() {
  const appUrls = JSON.parse(fixture("app-urls.json"));
  appUrls[0].environments["1"].url = `${pageOrigin}/crm/*`;
  return {
    [`${tenant}/content-config.json`]: JSON.stringify({ latest: 100 }),
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls.slice(0, 1)),
    [`${tenant}/feature-flag.json`]: fixture("feature-flag.json"),
    [`${app}/content-config.json`]: JSON.stringify({ latest: 300 }),
    [`${app}/app-data.json`]: fixture("app-data.json"),
    [`${app}/segments.json`]: fixture("segments.json"),
    [`${app}/rules.json`]: fixture("rules.json"),
    [`${app}/env-1/flow.json`]: fixture("flow.json"),
  };
}

function fakeClient(contentURL) {
  const dir = join(tempDir("apty-e2e-named-rules-"), "client");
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
  model.script(() => ({ text: "MODEL WAS CALLED" }));
  site = await startPageServer({
    "/crm/app.html": "<title>CRM</title><h1>Accounts</h1>",
  });
  pageOrigin = site.origin.replace("127.0.0.1", "localhost");
  content = await startContentHost(routes);
  browser = await launchBrowser({
    extensionDir: ensurePolicyBuild(),
    extraExtensions: [fakeClient(content.host.origin)],
  });
  await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  content?.host.close();
});

/** The fake Client injects only on localhost pages. */
async function panelOnApp(settings) {
  const page = await browser.context.newPage();
  await page.goto(`${pageOrigin}/crm/app.html`);
  await page.waitForFunction(() =>
    Array.from(document.scripts).some((s) => s.src.endsWith("/window.var.js")),
  );
  const panel = await openSidePanel(browser, model, page, settings);
  return { page, panel };
}

async function nth(panel, testId, n) {
  await panel.waitForFunction(
    ([id, count]) =>
      document.querySelectorAll(`[data-testid="${id}"]`).length >= count,
    [testId, n],
    { timeout: 30_000 },
  );
  return panel.getByTestId(testId).nth(n - 1);
}

async function assertRulesOfLogACall(panel) {
  const rules = await nth(panel, "item-rules", 1);
  const text = await rules.innerText();
  assert.match(text, /Visibility rule "FIXTURE sales role": not decided/);
  assert.match(text, /Segment "Call centre": not decided/);
}

describe("rule questions about a published 4.x name", () => {
  it("shows the item's rules from the files, with no model request", async () => {
    const { page, panel } = await panelOnApp();
    const before = model.requests.length;
    await sendChat(panel, RULE_QUESTION);
    await assertRulesOfLogACall(panel);
    assert.ok(
      content.served.some((r) => r.path.endsWith("/rules.json")),
      "the attached rule came from rules.json",
    );
    assert.ok(
      content.served.every((r) => r.method === "GET"),
      "read-only requests",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await page.close();
  });
});

describe("with no AI key set", () => {
  it("a lookup and a rule question answer from the files; a free question gets the picker, and a key is asked for only from there", async () => {
    const { page, panel } = await panelOnApp({ aiToken: "", aiModel: "" });
    const before = model.requests.length;

    await sendChat(
      panel,
      "check if Log a call is present in Call centre segment",
    );
    const lookup = await nth(panel, "lookup-card", 1);
    assert.equal(
      await lookup.getByTestId("lookup-answer").innerText(),
      '"Log a call" is in the "Call centre" segment.',
    );

    await sendChat(panel, RULE_QUESTION);
    await assertRulesOfLogACall(panel);

    const served = content.served.length;
    await sendChat(panel, "summarize this page for me");
    const picker = panel.getByTestId("guided-picker");
    await picker.waitFor({ timeout: 30_000 });
    await picker
      .getByRole("button", { name: "Ask in my own words with AI" })
      .click();
    await panel
      .getByText("Connect an AI provider")
      .waitFor({ timeout: 30_000 });
    assert.equal(
      content.served.length,
      served,
      "the free question read nothing",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await page.close();
  });
});
