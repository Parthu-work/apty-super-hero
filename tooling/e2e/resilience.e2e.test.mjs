/**
 * What an SE meets on a bad day, on the synthetic 5.x tenant in the real
 * side panel: a content host that hangs, fails or sends a huge file, a page
 * full of frames and closed shadow roots, a page that navigates or closes
 * while the check reads, and a service worker that stops. Every one must end
 * in an answer: no unhandled error, no endless wait and nothing stated about
 * the item that the check could not read.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { PLAYER_STRINGS } from "../golden/player-strings.mjs";
import {
  launchBrowser,
  openSidePanel,
  ROOT,
  sendChat,
  startMockModel,
  startPageServer,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import { startContentHost, until } from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const MESSAGE = "My tooltip 'Lead source help' isn't showing";
const tenant = `/tenant-${TENANT}`;
const env = `${tenant}/app-${APP}/env-${ENV}`;
const files = Object.fromEntries(
  readdirSync(FIXTURES).map((name) => [
    name,
    readFileSync(join(FIXTURES, name), "utf8"),
  ]),
);

let browser;
let model;
let site;
let content;
let errors;

function routes() {
  const appUrls = JSON.parse(files["app-urls.json"]).map((application) => ({
    ...application,
    environments: application.environments.map((e) =>
      e.id === ENV ? { ...e, urls: [`${site.origin}/`] } : e,
    ),
  }));
  return {
    [`${tenant}/content-config.json`]: "{}",
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${tenant}/app-${APP}/app-data.json`]: files["app-data.json"],
    "/locales/en.json": JSON.stringify(PLAYER_STRINGS),
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [`${env}/${name}`, text]),
    ),
  };
}

before(async () => {
  model = await startMockModel();
  content = await startContentHost(routes);
  const config = `<script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT })};
</script>`;
  const crowd = `<script>
for (let i = 0; i < 80; i++) {
  const frame = document.createElement("iframe");
  frame.srcdoc = "<p>Frame " + i + "</p>";
  document.body.append(frame);
  const host = document.createElement("div");
  host.attachShadow({ mode: "closed" }).innerHTML = "<input name='lead'>";
  document.body.append(host);
}
</script>`;
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1>${config}`,
    "/other.html": "<title>Elsewhere</title><h1>Another page</h1>",
    "/crowd.html": `<title>CRM</title><body><h1>Leads</h1>${config}${crowd}`,
  });
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
  await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  content?.host.close();
});

beforeEach(() => {
  errors = [];
  content.stalls.clear();
  content.statuses.clear();
  content.overrides.clear();
});

async function open(path = "/app.html") {
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}${path}`);
  const panel = await openSidePanel(browser, model, page);
  panel.on("pageerror", (error) => errors.push(String(error)));
  return { page, panel };
}

/** The settled answer's text; fails when the panel still waits after `ms`. */
async function answerOf(panel, ms = 45_000) {
  const card = panel
    .getByRole("region")
    .filter({ has: panel.getByTestId("case-result") })
    .last();
  await card.waitFor({ timeout: ms }).catch(async (error) => {
    const text = await panel.locator("body").innerText();
    throw new Error(`${error.message}\npanel: ${text.slice(-800)}`);
  });
  assert.equal(await panel.getByTestId("checklist-progress").count(), 0);
  assert.deepEqual(errors, []);
  return card.evaluate((el) => el.textContent ?? "");
}

const NEVER_STATED = /is not published|not in tooltip\.json/i;

/** Asks, does `meanwhile` once the held file is being read, and gives the answer. */
async function whileReading(name, meanwhile) {
  const held = `${env}/${name}`;
  content.stalls.add(held);
  const before = content.held.length;
  const opened = await open();
  await sendChat(opened.panel, MESSAGE);
  await until(() => content.held.length > before, 15_000, "the held read");
  await meanwhile(opened);
  const text = await answerOf(opened.panel);
  await opened.panel.close();
  if (!opened.page.isClosed()) await opened.page.close();
  return text;
}

describe("a check on a bad day, 5.x", () => {
  it("a content file that never arrives is given up on, named, and nothing is stated from it", async () => {
    const text = await whileReading("tooltip.json", async ({ panel }) => {
      await panel
        .getByTestId("checklist-progress")
        .getByText("tooltip.json")
        .first()
        .waitFor({ timeout: 8_000 });
    });
    assert.match(text, /tooltip\.json/);
    assert.doesNotMatch(text, NEVER_STATED);
  });

  it("a content host that fails every file ends in what could not be read", async () => {
    for (const name of Object.keys(files)) {
      content.statuses.set(`${env}/${name}`, 503);
    }
    const { page, panel } = await open();
    await sendChat(panel, MESSAGE);
    const text = await answerOf(panel);
    assert.match(text, /503/);
    assert.doesNotMatch(text, NEVER_STATED);
    await panel.close();
    await page.close();
  });

  it("a file over the size limit is not read whole and is not called empty", async () => {
    const huge = JSON.parse(files["tooltip.json"]);
    huge.push({ ...huge[0], id: "x", sourceId: "x", name: "y".repeat(6e6) });
    content.overrides.set(`${env}/tooltip.json`, JSON.stringify(huge));
    const { page, panel } = await open();
    await sendChat(panel, MESSAGE);
    const text = await answerOf(panel);
    assert.match(text, /tooltip\.json/);
    assert.doesNotMatch(text, NEVER_STATED);
    await panel.close();
    await page.close();
  });

  it("a page of 80 frames and 80 closed shadow roots still gets its answer", async () => {
    const { page, panel } = await open("/crowd.html");
    await sendChat(panel, MESSAGE);
    const text = await answerOf(panel);
    assert.match(text, /TP5-T5-04/);
    assert.match(text, /element is not on this page/);
    await panel.close();
    await page.close();
  });

  it("the page navigates away while the check reads", async () => {
    const text = await whileReading("tooltip.json", ({ page }) =>
      page.goto(`${site.origin}/other.html`),
    );
    assert.match(text, /this page doesn't show Apty/);
    assert.doesNotMatch(text, NEVER_STATED);
  });

  it("the tab closes while the check reads", async () => {
    const text = await whileReading("tooltip.json", ({ page }) => page.close());
    assert.match(text, /this question was about is closed/);
    assert.doesNotMatch(text, /site access/);
    assert.doesNotMatch(text, NEVER_STATED);
  });

  it("the service worker stops while the check reads", async () => {
    const text = await whileReading("tooltip.json", async ({ panel }) => {
      const cdp = await browser.context.newCDPSession(panel);
      await cdp.send("ServiceWorker.enable");
      await cdp.send("ServiceWorker.stopAllWorkers");
      await cdp.detach();
    });
    assert.doesNotMatch(text, NEVER_STATED);
  });
});
