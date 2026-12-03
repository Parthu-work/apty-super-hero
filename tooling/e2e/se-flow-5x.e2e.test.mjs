/**
 * SE flow WP15 (Phase 1 completion D-3), 5.x: the four workflow symptoms on
 * a page where the player runs, with no Client, the Agent reading the
 * published files itself from a fake content host. Per case: the rows show
 * before the result; the expected cause and fix; every content request a
 * GET with no cookie, each file once and content-config.json once; no
 * model request; no URL in the card; no console error; no customer code
 * ran. Plus the bare how-to (no request), a follow-up (no new request),
 * Re-check (conditional requests, the row flips), and a case for each
 * Block A item that shows in a browser (A-1, A-1b, A-2, A-5, A-6, A-10,
 * A-10b). Ask Dapty's five modes, A-7 and A-9 are in `ask-dapty.e2e`; Ask
 * AI anyway in `ask-ai.e2e`.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  launchBrowser,
  openSidePanel,
  openVerdictDetails,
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
const APP_Y = "0a000000-0000-7000-8000-0000000000ff";
const ENV_Y = "0e000000-0000-7000-8000-0000000000ff";
const USER = "user-0001";

let browser;
let model;
let site;
let cdn;
/** Every request the fake content host got: path, method, cookie, conditional headers. */
const served = [];
/** Per-path bodies a test swaps in (Re-check after a publish). */
const overrides = new Map();

const files = Object.fromEntries(
  readdirSync(FIXTURES).map((name) => [
    name,
    readFileSync(join(FIXTURES, name), "utf8"),
  ]),
);
const tenant = `/tenant-${TENANT}`;
const app = `${tenant}/app-${APP}`;
const env = `${app}/env-${ENV}`;

function routes() {
  const appUrls = JSON.parse(files["app-urls.json"]).map((application) => ({
    ...application,
    environments: application.environments.map((e) =>
      e.id === ENV ? { ...e, urls: [`${site.origin}/`] } : e,
    ),
  }));
  // A-10: a second application whose environment matches only /two.html.
  const [first] = JSON.parse(files["app-urls.json"]);
  appUrls.push({
    id: APP_Y,
    environments: [
      {
        ...first.environments[0],
        id: ENV_Y,
        order: 1,
        name: "Second",
        urls: [`${site.origin}/two`],
      },
    ],
  });
  return {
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
    [`${tenant}/app-${APP_Y}/env-${ENV_Y}/workflow.json`]: JSON.stringify([
      {
        ...JSON.parse(files["workflow.json"])[0],
        id: "0d000000-0000-7000-8000-0000000000f1",
        sourceId: "0c000000-0000-7000-8000-0000000000f1",
        segmentIds: [],
        locales: [{ locale: "en", name: "Lead tour" }],
      },
    ]),
  };
}

before(async () => {
  model = await startMockModel();
  cdn = await startServer((req, res) => {
    const url = new URL(req.url, "http://x");
    served.push({
      path: url.pathname,
      method: req.method,
      cookie: req.headers.cookie,
      conditional: Boolean(
        req.headers["if-none-match"] || req.headers["if-modified-since"],
      ),
    });
    const body =
      overrides.get(url.pathname) ??
      routes()[url.pathname] ??
      JSON.stringify({ message: "No data found", status: 404 });
    const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { etag });
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json", etag });
    res.end(body);
  });
  const page = (extra = "") => `<title>CRM</title><h1>Leads</h1>${extra}<script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: cdn.origin, tenantId: TENANT })};
</script>`;
  site = await startPageServer({
    "/app.html": page(),
    "/two.html": page(),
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

/** Records, from the panel's clock, when the first row and the result card appear. */
async function watchPanel(panel, resultName) {
  await panel.evaluate((name) => {
    const times = {};
    window.__wp15 = times;
    const check = () => {
      const now = performance.now();
      if (document.querySelector('[data-testid="checklist-progress"] li')) {
        times.firstRow ??= now;
      }
      if (document.querySelector(`[aria-label="${name}"]`)) {
        times.result ??= now;
      }
    };
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  }, resultName);
}

/** One case on a page: the settled card and what it cost. */
async function runCase({ message, title, path = "/app.html", keep = false }) {
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}${path}`);
  const panel = await openSidePanel(browser, model, page);
  await watchPanel(panel, title);
  const modelBefore = model.requests.length;
  const servedBefore = served.length;
  await sendChat(panel, message);
  const card = panel.getByRole("region", { name: title });
  // S-AUTO needs the affected user's ID (WP8): the SE gives one in the intake.
  const intake = panel.getByTestId("intake-card");
  await Promise.race([
    card.waitFor({ timeout: 45_000 }),
    intake.waitFor({ timeout: 45_000 }),
  ]).catch(() => undefined);
  if (await intake.count()) {
    const user = intake.getByLabel(/User ID/);
    if (await user.count()) await user.fill(USER);
    await intake.getByRole("button", { name: "Run checks" }).click();
  }
  await card.waitFor({ timeout: 45_000 });
  await card.getByTestId("case-result").waitFor({ timeout: 45_000 });
  await openVerdictDetails(card);
  const out = {
    page,
    panel,
    card,
    requests: served.slice(servedBefore),
    modelRequests: model.requests.length - modelBefore,
    times: await panel.evaluate(() => window.__wp15),
    issues: await card
      .locator('[data-testid="case-result"] li[data-rule-id]')
      .evaluateAll((items) =>
        items.map((li) => li.getAttribute("data-rule-id")),
      ),
    text: await card.innerText(),
    ran: await page.evaluate(() => window.__ran),
  };
  if (!keep) {
    await panel.close();
    await page.close();
  }
  return out;
}

/** WP15 items 3, 4, 5, 6, 8 and "no customer code ran", for any case. */
function assertCleanCase(run) {
  assert.ok(run.requests.length > 0, "the Agent read the published files");
  for (const r of run.requests) {
    assert.equal(r.method, "GET", r.path);
    assert.equal(r.cookie, undefined, r.path);
  }
  const paths = run.requests.map((r) => r.path);
  const repeated = paths.filter((p, i) => paths.indexOf(p) !== i);
  assert.deepEqual(repeated, [], "each file once per case");
  assert.equal(
    paths.filter((p) => p === `${tenant}/content-config.json`).length,
    1,
    "content-config.json once",
  );
  assert.equal(run.modelRequests, 0, "no model request on the check path");
  assert.doesNotMatch(run.text, /https?:\/\//, "no URL in the card");
  assert.deepEqual(run.panel.consoleErrors, []);
  assert.equal(run.ran, undefined, "no customer code ran");
  assert.ok(
    run.times?.firstRow !== undefined &&
      run.times.firstRow <= (run.times.result ?? Number.POSITIVE_INFINITY),
    "the rows show before the result",
  );
}

describe("SE flow WP15, 5.x: the four workflow symptoms", () => {
  it("S-LIST: a workflow hidden from the widget", async () => {
    const run = await runCase({
      message: "My workflow 'Take a tour' is not visible in the widget",
      title: "Why “Take a tour” may not be visible",
      keep: true,
    });
    assertCleanCase(run);
    assert.match(run.text, /Hide from widget/);
    await run.panel.close();
    await run.page.close();
  });

  it("S-LAUNCH: the start step's element is not on the page (A-2, A-5, A-6)", async () => {
    const run = await runCase({
      message: "the 'Take a tour' workflow doesn't open when I click it",
      title: "Why “Take a tour” may not open",
    });
    assertCleanCase(run);
    // The player starts at order 1, the second entry in this steps file:
    // the card names it by its order, as Studio does.
    assert.match(
      run.text,
      /The start step \(step 1\): the stored selector matches nothing on this page/,
    );
    assert.doesNotMatch(run.text, /Step 2:/);
    assert.ok(
      run.requests.some((r) =>
        r.path.endsWith("/workflow-0c000000-0000-7000-8000-000000000002.json"),
      ),
      "the steps file was read for the start step",
    );
  });

  it("S-AUTO: a workflow that does not start by itself (A-2)", async () => {
    const run = await runCase({
      message: "workflow 'Create a lead' doesn't start automatically",
      title: "Why “Create a lead” may not start by itself",
    });
    assertCleanCase(run);
  });

  it("S-STEP: a step that is stuck (A-2)", async () => {
    const run = await runCase({
      message: "workflow 'Take a tour' step 1 is stuck",
      title: "Why “Take a tour” may be stuck or end early",
    });
    assertCleanCase(run);
  });
});

describe("SE flow WP15, 5.x: Block A in the browser", () => {
  it("A-1: a name with no kind word runs the case for both launch symptoms", async () => {
    const run = await runCase({
      message: "Take a tour is not working",
      title: "Why “Take a tour” may not open or start by itself",
    });
    assertCleanCase(run);
  });

  it("A-1b: 'not playing' runs S-LAUNCH and S-AUTO", async () => {
    const run = await runCase({
      message: "the workflow 'Create a lead' is not playing",
      title: "Why “Create a lead” may not open or start by itself",
    });
    assertCleanCase(run);
  });

  it("A-10, A-10b: two applications match, unpinned; the workflow is only in the second one's list", async () => {
    const run = await runCase({
      message: "My workflow 'Lead tour' is not visible in the widget",
      title: "Why “Lead tour” may not be visible",
      path: "/two.html",
    });
    assertCleanCase(run);
    assert.ok(run.issues.includes("CTX5-W5-03"), run.issues.join());
    assert.match(run.text, /the player uses application 0a000000/);
    assert.equal(
      run.requests.filter((r) => r.path.includes(`/app-${APP_Y}/`)).length,
      1,
      "the second application's list, read once",
    );
  });

  it("A-10: no extra request when the workflow is in the first application's list", async () => {
    const run = await runCase({
      message: "My workflow 'Take a tour' is not visible in the widget",
      title: "Why “Take a tour” may not be visible",
      path: "/two.html",
    });
    assertCleanCase(run);
    assert.ok(!run.issues.includes("CTX5-W5-03"));
    assert.equal(
      run.requests.filter((r) => r.path.includes(`/app-${APP_Y}/`)).length,
      0,
    );
  });
});

describe("SE flow WP15, 5.x: requests", () => {
  it("a bare how-to makes no content request", async () => {
    model.script(() => ({ text: "RESULT: how-to answered" }));
    const page = await browser.context.newPage();
    await page.goto(`${site.origin}/app.html`);
    const panel = await openSidePanel(browser, model, page);
    const before = served.length;
    await sendChat(panel, "How do I publish a workflow?");
    await panel
      .getByText("RESULT: how-to answered")
      .waitFor({ timeout: 30_000 });
    assert.equal(served.length, before);
    assert.deepEqual(panel.consoleErrors, []);
    await panel.close();
    await page.close();
  });

  it("a follow-up makes no new request; Re-check asks conditionally and the row flips after a publish", async () => {
    const run = await runCase({
      message: "My workflow 'Take a tour' is not visible in the widget",
      title: "Why “Take a tour” may not be visible",
      keep: true,
    });
    assertCleanCase(run);
    assert.match(run.text, /Hide from widget/);

    model.script(() => ({ text: "RESULT: follow-up answered" }));
    const before = served.length;
    await sendChat(run.panel, "How do I fix that?");
    await run.panel
      .getByText("RESULT: follow-up answered")
      .waitFor({ timeout: 30_000 });
    assert.equal(served.length, before, "no new request for a follow-up");

    // The owner publishes the fix: Take a tour is no longer hidden.
    overrides.set(
      `${env}/workflow.json`,
      JSON.stringify(
        JSON.parse(files["workflow.json"]).map((w) => ({
          ...w,
          hideFromWidget: false,
        })),
      ),
    );
    try {
      const recheckFrom = served.length;
      const cards = run.panel.getByRole("region", {
        name: "Why “Take a tour” may not be visible",
      });
      await run.card.getByRole("button", { name: "Re-check" }).click();
      await cards.nth(1).waitFor({ timeout: 45_000 });
      const second = cards.nth(1);
      await second.getByTestId("case-result").waitFor({ timeout: 45_000 });
      await openVerdictDetails(second);
      const recheck = served.slice(recheckFrom);
      const paths = recheck.map((r) => r.path);
      assert.ok(paths.includes(`${env}/workflow.json`), JSON.stringify(paths));
      assert.deepEqual(
        paths.filter((p, i) => paths.indexOf(p) !== i),
        [],
        "each file once on Re-check",
      );
      // A file the host had nothing for has no validator to send.
      const published = routes();
      assert.ok(
        recheck
          .filter((r) => !r.path.endsWith("/content-config.json"))
          .filter((r) => published[r.path] !== undefined)
          .every((r) => r.conditional),
        `Re-check asks conditionally: ${JSON.stringify(recheck.filter((r) => !r.conditional).map((r) => r.path))}`,
      );
      assert.doesNotMatch(await second.innerText(), /Hide from widget/);
      assert.deepEqual(run.panel.consoleErrors, []);
    } finally {
      overrides.clear();
      await run.panel.close();
      await run.page.close();
    }
  });
});
