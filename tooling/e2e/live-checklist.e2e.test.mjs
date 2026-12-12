/**
 * SE flow WP7: the live checklist. While a content check runs, its rows
 * (the context, then each content file as it is read) appear in the chat
 * before the result card, which replaces them. Times are taken from DOM
 * mutations in the panel, against the budgets with generous margins: the
 * first row by 1.5 s after send, every file row done by 4 s, the result by
 * 6 s. The fake content host waits 100 ms per file.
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
/** Each file waits this long, so the rows' streaming can be seen. */
const FILE_DELAY_MS = 100;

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
  cdn = await startServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    await new Promise((resolve) => setTimeout(resolve, FILE_DELAY_MS));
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

async function panelOnApp() {
  const app = await browser.context.newPage();
  await app.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, app);
  return { app, panel };
}

const RESULT_NAME = "Why “Create a lead” may not be visible";

/** Records, from the panel's own clock, when the rows and the result first appear and when the rows are all done. */
async function watchPanel(panel) {
  await panel.evaluate((resultName) => {
    const times = {};
    window.__wp7 = times;
    const check = () => {
      const now = performance.now();
      const list = document.querySelector('[data-testid="checklist-progress"]');
      const rows = list ? list.querySelectorAll("li") : [];
      if (rows.length > 0) {
        times.firstRow ??= now;
        times.rowsSeen = Math.max(times.rowsSeen ?? 0, rows.length);
        const pending = [...rows].some((li) =>
          li.textContent?.startsWith("Checking:"),
        );
        const files = [...rows].filter((li) =>
          li.dataset.rowId?.startsWith("load:"),
        );
        if (files.length > 0 && !pending) times.filesDone ??= now;
      }
      if (document.querySelector(`[aria-label="${resultName}"]`)) {
        times.result ??= now;
      }
    };
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  }, RESULT_NAME);
}

describe("the live checklist (SE flow WP7)", () => {
  it("streams rows before the result card, within the budgets", async () => {
    const app = await browser.context.newPage();
    await app.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, app);
    await watchPanel(panel);
    const before = model.requests.length;

    const sent = await panel.evaluate(() => performance.now());
    await sendChat(
      panel,
      "My workflow 'Create a lead' is not visible in the widget",
    );
    await panel
      .getByRole("region", { name: RESULT_NAME })
      .waitFor({ timeout: 30_000 });
    const times = await panel.evaluate(() => window.__wp7);

    console.log(
      `WP7 measures: first row ${Math.round(times.firstRow - sent)} ms, file rows done ${Math.round(times.filesDone - sent)} ms, result ${Math.round(times.result - sent)} ms, ${times.rowsSeen} rows`,
    );
    assert.ok(times.firstRow, "rows were shown");
    assert.ok(times.rowsSeen >= 3, `several rows: ${times.rowsSeen}`);
    assert.ok(
      times.firstRow < times.result,
      `rows before the result: ${JSON.stringify(times)}`,
    );
    assert.ok(times.filesDone <= times.result, "file rows done first");
    assert.ok(
      times.firstRow - sent <= 1500,
      `first row ${times.firstRow - sent} ms`,
    );
    assert.ok(
      times.filesDone - sent <= 4000,
      `files done ${times.filesDone - sent} ms`,
    );
    assert.ok(times.result - sent <= 6000, `result ${times.result - sent} ms`);
    assert.equal(
      await panel.getByTestId("checklist-progress").count(),
      0,
      "the result card replaced the rows",
    );
    assert.equal(model.requests.length, before, "no model request");
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await app.close();
  });
});
