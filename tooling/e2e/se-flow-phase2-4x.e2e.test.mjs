/**
 * ALL-FEATURES Phase 2 step 5, 4.x: tooltips, launchers and validations as
 * cases on a page the fake 4.x Client injects into, the Agent reading the
 * published files itself. Each case makes the Phase 1 matrix's assertions
 * (`assertCleanCase`, with the empty token=). One case per decided cause
 * family (TP4, LN4, VD4, A-10 for an item), the IDs given against those
 * found on the page, a bare how-to, and Re-check flipping a row after a
 * publish.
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
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-4x",
);
const TENANT = "yA87eWGa";
const APP = "301";
const APP_Y = "302";
const ENV = "1";

const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");
const tenant = `/tenant-${TENANT}`;
const app = `${tenant}/app-${APP}`;
const env = `${app}/env-${ENV}`;
// A-5: synthetic steps whose elements this page does not have. Step 1 is
// found by XPath (decided), step 2 by CSS (a candidate, AUDIT D6.3).
const STEPS_18515 = [
  {
    id: 1,
    title: "Open the form",
    stepType: "Attached",
    elementIdentificationType: 4,
    XPath: "//button[@id='new-lead']",
  },
  {
    id: 2,
    title: "Name the lead",
    stepType: "Attached",
    elementIdentificationType: 3,
    CSS: "#lead-name",
  },
];
const CONTENT_CONFIGS = [
  `${tenant}/content-config.json`,
  `${app}/content-config.json`,
];

let browser;
let model;
let site;
let content;
let pageOrigin;

function routes() {
  // A-10: application 301 covers /crm/*, application 302 /crm/two*, so
  // /crm/two.html matches both and the player takes 301, the first.
  const appUrls = JSON.parse(fixture("app-urls.json"));
  appUrls[0].environments["1"].url = `${pageOrigin}/crm/*`;
  appUrls[1].environments["1"].url = `${pageOrigin}/crm/two*`;
  return {
    [`${tenant}/content-config.json`]: JSON.stringify({ latest: 100 }),
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${tenant}/feature-flag.json`]: fixture("feature-flag.json"),
    [`${app}/content-config.json`]: JSON.stringify({
      latest: 300,
      "env-1": { "flow.json": 31 },
    }),
    [`${app}/app-data.json`]: fixture("app-data.json"),
    [`${app}/segments.json`]: fixture("segments.json"),
    [`${app}/rules.json`]: fixture("rules.json"),
    [`${env}/flow.json`]: fixture("flow.json"),
    [`${env}/flow-18515.json`]: JSON.stringify(STEPS_18515),
    [`${tenant}/app-${APP_Y}/env-1/flow.json`]: JSON.stringify([
      { id: 19001, name: { 1: "Onboard a hire" }, hideInWidget: false },
    ]),
    [`${app}/langs.json`]: JSON.stringify([
      { id: 1, code: "en", default: true },
    ]),
    [`${env}/tooltip.json`]: fixture("tooltip.json"),
    [`${env}/launcher.json`]: fixture("launcher.json"),
    [`${env}/validation.json`]: fixture("validation.json"),
    [`${env}/form.json`]: fixture("form.json"),
    [`${tenant}/app-${APP_Y}/env-1/tooltip.json`]: JSON.stringify([
      {
        ...JSON.parse(fixture("tooltip.json"))[0],
        id: 5901,
        name: "Hire help",
      },
    ]),
  };
}

function fakeClient(contentURL) {
  const dir = join(tempDir("apty-e2e-se-flow-4x-"), "client");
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
  site = await startPageServer({
    "/crm/app.html": "<title>CRM</title><h1>Accounts</h1>",
    "/crm/two.html": "<title>CRM</title><h1>Hires</h1>",
    // Each Phase 2 item's element: the owner select, the New lead button,
    // the email field and its Save button.
    "/crm/form.html":
      '<title>CRM</title><h1>Account</h1><form><select name="owner"><option>Me</option></select><button type="button" id="new-lead">New lead</button><input type="email" name="email"><button type="submit">Save</button></form>',
    // SCR-11/4x: an injected 4.x player whose segment script returned only
    // "region" (the fake Client injects on localhost pages, not here).
    "/inj/app.html": () =>
      `<title>CRM</title><h1>Accounts</h1><script id="letznav-script" data-instanceid="${TENANT}" data-content-url="${content.host.origin}"></script><script>window.__APTY_ADVANCED_JS_DATA__ = { region: "emea" };</script>`,
    // D-23, D-24: Boolean("false") is true; the injected loader's cache, 30 min to go.
    "/inj/self.html": () =>
      `<title>CRM</title><h1>Accounts</h1><script id="letznav-script" data-instanceid="${TENANT}" data-content-url="${content.host.origin}" data-self-hosted="false" data-reg-exp-url="false"></script><script>localStorage.setItem("apty_config", JSON.stringify({ validTill: String(new Date(Date.now() + 30 * 60000)) }));</script>`,
    // D-22: no inline script may run, so the loader's frame gets no player.
    "/inj/csp.html": () =>
      `<meta http-equiv="Content-Security-Policy" content="script-src 'self'"><title>CRM</title><h1>Accounts</h1><script id="letznav-script" data-instanceid="${TENANT}" data-content-url="${content.host.origin}"></script>`,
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
const opener = (path) => async () => {
  const page = await browser.context.newPage();
  await page.goto(`${pageOrigin}${path}`);
  await page.waitForFunction(() =>
    Array.from(document.scripts).some((s) => s.src.endsWith("/window.var.js")),
  );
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
  assertCleanCase(run, { contentConfigs: CONTENT_CONFIGS, token: true });
const caseOn = (path, options) =>
  runCase(harness(), { open: opener(path), userId: "user-0001", ...options });

const validations = JSON.parse(fixture("validation.json"));

describe("owner C14: the flow walk, 4.x, Phase 2 symptoms", () => {
  for (const [symptom, path, message, title] of [
    [
      "S-TOOLTIP",
      "/crm/app.html",
      "My tooltip 'Account owner help' isn't showing",
      "Why “Account owner help” may not be visible",
    ],
    [
      "S-LAUNCHER",
      "/crm/app.html",
      "the 'Start lead tour' launcher is not visible",
      "Why “Start lead tour” may not be visible",
    ],
    [
      "S-VALIDATION",
      "/crm/form.html",
      "the 'Email field check' validation is not firing",
      "Why the “Email field check” validation may not check its field or hold its button",
    ],
  ]) {
    it(`${symptom}: message, intake, checklist, result, Ask Dapty, copy, Ask AI anyway, Re-check, reopen`, async () => {
      const { steps } = await walkCase(harness(), {
        open: opener(path),
        userId: "user-0001",
        message,
        title,
        version: "4.x",
        fromContent: [TENANT],
        ids: [TENANT, APP, ENV, "user-0001"],
      });
      recordWalk(symptom, "4.x", steps);
      assert.deepEqual(
        Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
        [],
      );
    });
  }
});

describe("Phase 2, 4.x: each symptom", () => {
  it("S-TOOLTIP: the tooltip's XPath element is not on the page (TP4)", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "My tooltip 'Account owner help' isn't showing",
      title: "Why “Account owner help” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("TP4-T4-03"), run.issues.join());
  });

  it("S-TOOLTIP: on the page that holds its element, the element row is not a cause", async () => {
    const run = await caseOn("/crm/form.html", {
      message: "My tooltip 'Account owner help' isn't showing",
      title: "Why “Account owner help” may not be visible",
    });
    clean(run);
    assert.ok(!run.issues.includes("TP4-T4-03"), run.issues.join());
  });

  it("S-LAUNCHER: the launcher's XPath element is not on the page (LN4)", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "the 'Start lead tour' launcher is not visible",
      title: "Why “Start lead tour” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("LN4-L4-02"), run.issues.join());
  });

  it("S-VALIDATION: a format that does not compile freezes the check (VD4, D-12), and Re-check flips it after the fix is published", async () => {
    const path = `${env}/validation.json`;
    const title =
      "Why the “Email field check” validation may not check its field or hold its button";
    content.overrides.set(
      path,
      JSON.stringify(
        validations.map((v) => ({
          ...v,
          validators: v.validators.map((x) =>
            x.type === 2 ? { ...x, regex: "([" } : x,
          ),
        })),
      ),
    );
    const run = await caseOn("/crm/form.html", {
      message: "the 'Email field check' validation is not firing",
      title,
      keep: true,
    });
    clean(run);
    assert.ok(run.issues.includes("VD4-D-12"), run.issues.join());
    await assertFollowUpAndRecheck(harness(), run, {
      title,
      listPath: path,
      publish: (overrides) => overrides.set(path, fixture("validation.json")),
      flipped: (text) => !/status never updates/.test(text),
    });
  });
});

describe("Phase 2, 4.x: context", () => {
  it("A-10: a tooltip only in the second matching application's list is the cause, with that application's two reads", async () => {
    const run = await caseOn("/crm/two.html", {
      message: "My tooltip 'Hire help' isn't showing",
      title: "Why “Hire help” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("CTX4-P4-06"), run.issues.join());
    assert.match(run.text, /so the tooltip is never loaded here/);
    assert.deepEqual(
      run.requests
        .filter((r) => r.path.includes(`/app-${APP_Y}/`))
        .map((r) => r.path)
        .sort(),
      [
        `${tenant}/app-${APP_Y}/content-config.json`,
        `${tenant}/app-${APP_Y}/env-1/tooltip.json`,
      ],
    );
  });

  it("IDs given: all three in the message, so app-urls.json is not read and the page address is not checked", async () => {
    const run = await caseOn("/crm/app.html", {
      message: `My tooltip 'Account owner help' isn't showing, tenant ${TENANT} application ${APP} environment ${ENV}`,
      title: "Why “Account owner help” may not be visible",
      keep: true,
    });
    try {
      clean(run);
      assert.deepEqual(
        run.requests.filter((r) => r.path.endsWith("/app-urls.json")),
        [],
      );
      assert.ok(
        run.notChecked.includes(
          "Page address matching, because you gave the IDs",
        ),
        run.notChecked.join(" | "),
      );
    } finally {
      // The SE typed the tenant; a later "not stored" check is for content read.
      await forgetChatsWith(run.panel, TENANT);
      await run.panel.close();
      await run.page.close();
    }
  });

  it("IDs found on the page: app-urls.json is read once", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "My tooltip 'Account owner help' isn't showing",
      title: "Why “Account owner help” may not be visible",
    });
    clean(run);
    assert.equal(
      run.requests.filter((r) => r.path.endsWith("/app-urls.json")).length,
      1,
    );
  });

  it("a bare how-to makes no content request", async () => {
    await assertBareHowTo(harness(), opener("/crm/app.html"));
  });
});
