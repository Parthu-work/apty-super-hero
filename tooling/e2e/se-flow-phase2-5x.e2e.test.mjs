/**
 * ALL-FEATURES Phase 2 step 5, 5.x: tooltips, launchers and validations as
 * cases, on a page where the player runs, with no Client: the Agent reads
 * the published files itself from a fake content host. Each case makes the
 * Phase 1 matrix's assertions (`assertCleanCase`): every content request a
 * GET with no cookie, each file once and content-config.json once, no
 * model request, no URL on the card, no console error, no customer code
 * ran, the rows before the result. Plus one case per decided cause family
 * (TP5, LN5, VD5, A-10 for an item), the union for ambiguous wording, the
 * IDs given against those found on the page, a bare how-to, and Re-check
 * flipping a row after a publish.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  launchBrowser,
  ROOT,
  startMockModel,
  startPageServer,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import {
  assertBareHowTo,
  assertCleanCase,
  assertFollowUpAndRecheck,
  forgetChatsWith,
  recordWalk,
  runCase,
  startContentHost,
  walkCase,
} from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const APP_Y = "0a000000-0000-7000-8000-0000000000ff";
const ENV_Y = "0e000000-0000-7000-8000-0000000000ff";

let browser;
let model;
let site;
let content;

const files = Object.fromEntries(
  readdirSync(FIXTURES).map((name) => [
    name,
    readFileSync(join(FIXTURES, name), "utf8"),
  ]),
);
const tenant = `/tenant-${TENANT}`;
const app = `${tenant}/app-${APP}`;
const env = `${app}/env-${ENV}`;
const tooltips = JSON.parse(files["tooltip.json"]);
const validations = JSON.parse(files["validation.json"]);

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
    [`${tenant}/app-${APP_Y}/env-${ENV_Y}/tooltip.json`]: JSON.stringify([
      {
        ...tooltips[0],
        id: "09000000-0000-7000-8000-0000000000f1",
        sourceId: "0b000000-0000-7000-8000-0000000000f1",
        name: "Region help",
      },
    ]),
  };
}

before(async () => {
  model = await startMockModel();
  content = await startContentHost(routes);
  const config = `<script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT })};
</script>`;
  // The form holds each item's element: the tooltip's select, the
  // launcher's button, the validated email field and its Submit button.
  const form = `<title>CRM</title><h1>New lead</h1>${config}
<form><select name="lead_source"><option>Web</option></select>
<button type="button" class="new-lead">New lead</button>
<input type="email" name="email"><button type="submit">Submit</button></form>`;
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1>${config}`,
    "/form.html": form,
    "/two.html": `<title>CRM</title><h1>Leads</h1>${config}`,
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

const opener = (path) => async () => {
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}${path}`);
  return page;
};
const harness = () => ({
  browser,
  model,
  served: content.served,
  overrides: content.overrides,
  routes,
});
const clean = (run) =>
  assertCleanCase(run, { contentConfigs: [`${tenant}/content-config.json`] });
const caseOn = (path, options) =>
  runCase(harness(), { open: opener(path), ...options });
const TOOLTIP_TITLE = "Why “Lead source help” may not be visible";

describe("owner C14: the flow walk, 5.x, Phase 2 symptoms", () => {
  for (const [symptom, path, message, title] of [
    [
      "S-TOOLTIP",
      "/app.html",
      "My tooltip 'Lead source help' isn't showing",
      "Why “Lead source help” may not be visible",
    ],
    [
      "S-LAUNCHER",
      "/app.html",
      "the 'Start: Create a lead' launcher is not visible",
      "Why “Start: Create a lead” may not be visible",
    ],
    [
      "S-VALIDATION",
      "/form.html",
      "the 'Email format' validation is not firing",
      "Why the “Email format” validation may not check its field or hold its button",
    ],
  ]) {
    it(`${symptom}: message, intake, checklist, result, Ask Dapty, copy, Ask AI anyway, Re-check, reopen`, async () => {
      const { steps } = await walkCase(harness(), {
        open: opener(path),
        message,
        title,
        version: "5.x",
        fromContent: [TENANT],
        ids: [TENANT, APP, ENV, "user-0001"],
      });
      recordWalk(symptom, "5.x", steps);
      assert.deepEqual(
        Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
        [],
      );
    });
  }
});

describe("Phase 2, 5.x: each symptom", () => {
  it("S-TOOLTIP: the tooltip's element is not on the page (TP5)", async () => {
    const run = await caseOn("/app.html", {
      message: "My tooltip 'Lead source help' isn't showing",
      title: TOOLTIP_TITLE,
    });
    clean(run);
    assert.ok(run.issues.includes("TP5-T5-04"), run.issues.join());
    assert.match(run.text, /matches nothing on this page/);
  });

  it("S-TOOLTIP: on the page that holds its element, the element row is not a cause", async () => {
    const run = await caseOn("/form.html", {
      message: "My tooltip 'Lead source help' isn't showing",
      title: TOOLTIP_TITLE,
    });
    clean(run);
    assert.ok(!run.issues.includes("TP5-T5-04"), run.issues.join());
  });

  it("S-LAUNCHER: the launcher's button is not on the page (LN5)", async () => {
    const run = await caseOn("/app.html", {
      message: "the 'Start: Create a lead' launcher is not visible",
      title: "Why “Start: Create a lead” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("LN5-L5-05"), run.issues.join());
  });

  it("S-VALIDATION: a format that does not compile blocks its group for good (VD5), and Re-check flips it after the fix is published", async () => {
    const path = `${env}/validation.json`;
    const title =
      "Why the “Email format” validation may not check its field or hold its button";
    content.overrides.set(
      path,
      JSON.stringify(validations.map((v) => ({ ...v, regexValidator: "([" }))),
    );
    const run = await caseOn("/form.html", {
      message: "the 'Email format' validation is not firing",
      title,
      keep: true,
    });
    clean(run);
    assert.ok(run.issues.includes("VD5-V5-09"), run.issues.join());
    assert.match(run.text, /not a valid regular expression/);
    await assertFollowUpAndRecheck(harness(), run, {
      title,
      listPath: path,
      publish: (overrides) => overrides.set(path, files["validation.json"]),
      flipped: (text) => !/not a valid regular expression/.test(text),
    });
  });
});

describe("Phase 2, 5.x: wording and context", () => {
  it("'the tooltip/launcher isn't showing' runs both kinds' rows", async () => {
    const run = await caseOn("/app.html", {
      message: "the 'Lead source help' tooltip/launcher isn't showing",
      title: TOOLTIP_TITLE,
    });
    clean(run);
    for (const file of ["tooltip.json", "launcher.json"]) {
      assert.ok(
        run.requests.some((r) => r.path === `${env}/${file}`),
        `${file} read for the union`,
      );
    }
  });

  it("A-10: a tooltip only in the second matching application's list is the cause, with one extra request", async () => {
    const run = await caseOn("/two.html", {
      message: "My tooltip 'Region help' isn't showing",
      title: "Why “Region help” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("CTX5-W5-03"), run.issues.join());
    assert.match(run.text, /so the tooltip is never loaded here/);
    assert.equal(
      run.requests.filter((r) =>
        r.path.endsWith(`/app-${APP_Y}/env-${ENV_Y}/tooltip.json`),
      ).length,
      1,
    );
  });

  it("IDs given: all three in the message, so app-urls.json is not read and the page address is not checked", async () => {
    const run = await caseOn("/app.html", {
      message: `My tooltip 'Lead source help' isn't showing, tenant ${TENANT} application ${APP} environment ${ENV}`,
      title: TOOLTIP_TITLE,
      keep: true,
    });
    try {
      clean(run);
      assert.ok(
        !run.requests.some((r) => r.path.endsWith("/app-urls.json")),
        "no app-urls.json with the IDs given",
      );
      assert.ok(
        run.notChecked.includes(
          "Page address matching, because you gave the IDs",
        ),
        run.notChecked.join(" | "),
      );
      assert.ok(run.issues.includes("TP5-T5-04"), run.issues.join());
    } finally {
      // The SE typed the tenant: the later walks' "not stored" check is for content read.
      await forgetChatsWith(run.panel, TENANT);
      await run.panel.close();
      await run.page.close();
    }
  });

  it("IDs found on the page: app-urls.json is read once and the environment comes from the page's address", async () => {
    const run = await caseOn("/app.html", {
      message: "My tooltip 'Lead source help' isn't showing",
      title: TOOLTIP_TITLE,
    });
    clean(run);
    assert.equal(
      run.requests.filter((r) => r.path.endsWith("/app-urls.json")).length,
      1,
    );
  });

  it("a bare how-to makes no content request", async () => {
    await assertBareHowTo(harness(), opener("/app.html"));
  });
});

describe("owner C14: edge cases, 5.x", () => {
  const message = "the 'Email format' validation is not firing";
  const title =
    "Why the “Email format” validation may not check its field or hold its button";

  it("with no regex worker the format row is not decided, never a cause", async () => {
    const run = await caseOn("/form.html", {
      message,
      title,
      // The worker starts at the first match, so removing it first leaves
      // the runner none to start (runner.ts `extensionWorker`).
      beforeSend: (panel) =>
        panel.evaluate(() => {
          delete window.Worker;
        }),
    });
    clean(run);
    assert.ok(
      run.rowsSeen.some((text) =>
        /^Not decided: .*The format \(regular expression\) compilesThe regex worker did not check the format\./.test(
          text,
        ),
      ),
      run.rowsSeen.join(" | "),
    );
    assert.ok(!run.issues.includes("VD5-V5-09"), run.issues.join());
    assert.ok(
      run.notChecked.includes("The format (regular expression) compiles"),
      run.notChecked.join(" | "),
    );
  });

  it("a 320 px panel: every step of the walk, with nothing scrolling sideways", async () => {
    const { steps } = await walkCase(harness(), {
      open: opener("/form.html"),
      message,
      title,
      version: "5.x",
      fromContent: [TENANT],
      ids: [TENANT, APP, ENV, "user-0001"],
      width: 320,
    });
    assert.deepEqual(
      Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
      [],
    );
  });
});
