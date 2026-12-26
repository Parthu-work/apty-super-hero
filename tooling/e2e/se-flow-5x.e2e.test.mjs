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
import { cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  extensionPage,
  launchBrowser,
  openCaseMenu,
  ROOT,
  startMockModel,
  startPageServer,
  tempDir,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import {
  assertBareHowTo,
  assertChecklistAfterReload,
  assertCleanCase,
  assertFollowUpAndRecheck,
  clearExtensionDatabases,
  extensionStorageText,
  forgetChatsWith,
  recordWalk,
  runCase,
  startContentHost,
  until,
  walkCase,
  walkWidget,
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

/** The published rules plus one that reads a DOM_CHANGE script's result, so the script's leads count. */
function rulesReading(key) {
  return JSON.stringify([
    ...JSON.parse(files["rule.json"]),
    {
      id: "01000000-0000-7000-8000-0000000000a1",
      name: "Augmented users",
      definition: {
        type: "condition",
        operator: "eq",
        left: { kind: "var", source: "augmentation", key },
        right: { kind: "literal", value: true },
      },
    },
  ]);
}

/** The fake 5.x Client in Extension mode, on localhost pages only (SCR-07/5x). */
function fakeClient5x(contentURL) {
  const dir = tempDir("apty-e2e-se-flow-5x-client-");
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
    JSON.stringify({ ...config, contentURL, tenantId: TENANT }),
  );
  return dir;
}

before(async () => {
  model = await startMockModel();
  content = await startContentHost(routes);
  const page = () => `<title>CRM</title><h1>Leads</h1><script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT })};
</script>`;
  // C-16: dev mode on, and the widget's Settings showing the User Id in a
  // nested open shadow root, as DevModeSection renders it.
  const devMode = `${page()}<script>
localStorage.setItem("apty_player_dev_mode", "true");
const host = document.createElement("div");
const panel = document.createElement("div");
host.attachShadow({ mode: "open" }).append(panel);
panel.attachShadow({ mode: "open" }).innerHTML =
  '<p data-qa="apty-widget-dev-mode-user-id">ap-0042</p>' +
  "<div><p>Connected segments</p><p>No segments connected</p></div>" +
  "<div><p>Connected rules</p><p>No rules connected</p></div>";
document.body.append(host);
</script>`;
  site = await startPageServer({
    "/app.html": page(),
    "/two.html": page(),
    "/dev.html": devMode,
    "/ext.html": "<title>CRM</title><h1>Leads</h1>",
    "/self.html": `<title>CRM</title><h1>Leads</h1><script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT, isSelfHosted: true })};
</script>`,
  });
  browser = await launchBrowser({
    extensionDir: ensurePolicyBuild(),
    extraExtensions: [fakeClient5x(content.host.origin)],
  });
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
  runCase(harness(), { open: opener(path), userId: "user-0001", ...options });

const FROM_CONTENT_5X = [
  "Sales team",
  "New hires",
  "Start the tour",
  "#tour-start",
  TENANT,
];

describe("owner C14: the flow walk, 5.x, S-WIDGET", () => {
  it("S-WIDGET: the widget check card through every step", async () => {
    const { steps } = await walkWidget(harness(), {
      version: "5.x",
      open: opener("/app.html"),
      fromContent: FROM_CONTENT_5X,
    });
    recordWalk("S-WIDGET", "5.x", steps);
    assert.deepEqual(
      Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
      [],
    );
  });
});

describe("owner C14: the flow walk, 5.x, Phase 1 symptoms", () => {
  for (const [symptom, message, title] of [
    [
      "S-LIST",
      "My workflow 'Take a tour' is not visible in the widget",
      "Why “Take a tour” may not be visible",
    ],
    [
      "S-AUTO",
      "workflow 'Create a lead' doesn't start automatically",
      "Why “Create a lead” may not start by itself",
    ],
    [
      "S-LAUNCH",
      "the 'Take a tour' workflow doesn't open when I click it",
      "Why “Take a tour” may not open",
    ],
    [
      "S-STEP",
      "workflow 'Take a tour' step 1 is stuck",
      "Why “Take a tour” may be stuck or end early",
    ],
  ]) {
    it(`${symptom}: message, intake, checklist, result, Ask Dapty, copy, Ask AI anyway, Re-check, reopen`, async () => {
      const { steps } = await walkCase(harness(), {
        open: opener("/app.html"),
        userId: "user-0001",
        message,
        title,
        version: "5.x",
        fromContent: FROM_CONTENT_5X,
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

describe("SE flow WP15, 5.x: the four workflow symptoms", () => {
  it("S-LIST: a workflow hidden from the widget", async () => {
    const run = await caseOn("/app.html", {
      message: "My workflow 'Take a tour' is not visible in the widget",
      title: "Why “Take a tour” may not be visible",
    });
    clean(run);
    assert.match(run.text, /Hide from widget/);
  });

  it("owner U-1, C9-1: the checklist stays above the result, grouped, and after a panel reload with generic labels and no content name stored", async () => {
    const message = "My workflow 'Take a tour' is missing from the widget";
    const run = await caseOn("/app.html", {
      message,
      title: "Why “Take a tour” may not be visible",
      keep: true,
    });
    assert.ok(run.keptRowIds.length > 0);
    const list = run.panel.getByTestId("case-checklist");
    assert.match(
      await list.locator("p").first().innerText(),
      /^Checked \d+ areas: \d+ ✓, \d+ ✗, \d+ \?$/,
    );
    assert.ok((await list.getByTestId("checklist-area").count()) > 1);
    // The menu names a chat by its first 30 characters.
    await assertChecklistAfterReload(
      run,
      new RegExp(`^${message.slice(0, 30)}`),
      ["Sales team", "New hires", "Start the tour", "#tour-start", TENANT],
    );
    await run.panel.close();
    await run.page.close();
  });

  it("S-LAUNCH: the start step's element is not on the page (A-2, A-5, A-6)", async () => {
    const run = await caseOn("/app.html", {
      message: "the 'Take a tour' workflow doesn't open when I click it",
      title: "Why “Take a tour” may not open",
    });
    clean(run);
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
    clean(
      await caseOn("/app.html", {
        message: "workflow 'Create a lead' doesn't start automatically",
        title: "Why “Create a lead” may not start by itself",
      }),
    );
  });

  it("S-STEP: a step that is stuck (A-2)", async () => {
    clean(
      await caseOn("/app.html", {
        message: "workflow 'Take a tour' step 1 is stuck",
        title: "Why “Take a tour” may be stuck or end early",
      }),
    );
  });
});

describe("SE flow WP15, 5.x: Block B in the browser", () => {
  it("C-10, C-17: start-up errors are debug-only, so a clean console proves nothing; the storage frame's per-site storage is not verified", async () => {
    const run = await caseOn("/app.html", {
      message: "the 'Take a tour' workflow doesn't open when I click it",
      title: "Why “Take a tour” may not open",
    });
    clean(run);
    const rows = run.rowsSeen.join("\n");
    assert.match(
      rows,
      /debug level, which the Console hides by default and the player itself leaves out from 5\.2\.5, so a clean console proves nothing/,
    );
    assert.match(
      rows,
      /may keep its storage per site \(browser behaviour, not verified\)/,
    );
  });

  it("C-16: with dev mode on, the case takes the widget's User Id instead of asking the SE", async () => {
    const run = await caseOn("/dev.html", {
      message: "workflow 'Create a lead' doesn't start automatically",
      title: "Why “Create a lead” may not start by itself",
      userId: undefined,
      keep: true,
    });
    try {
      clean(run);
      assert.ok(
        run.requests.some((r) => r.path === `${app}/users/ap-0042.json`),
        run.requests.map((r) => r.path).join(" "),
      );
      assert.match(
        run.rowsSeen.join("\n"),
        /The player's connected rules|The player decides \d+ rule/,
      );
    } finally {
      await run.page.evaluate(() =>
        localStorage.removeItem("apty_player_dev_mode"),
      );
      await run.panel.close();
      await run.page.close();
    }
  });
});

describe("SE flow WP15, 5.x: Block B scripts in the browser", () => {
  it("SCR-14/5x: a DOM_CHANGE application script that returns no record is a candidate", async () => {
    content.overrides.set(
      `${env}/application-script.json`,
      JSON.stringify([
        {
          id: "0c000000-0000-7000-8000-000000000001",
          name: "Tier",
          executeOn: "DOM_CHANGE",
          scriptContent: "window.__ran = true; return 'tier-zq7'",
        },
      ]),
    );
    content.overrides.set(`${env}/rule.json`, rulesReading("tier"));
    try {
      const run = await caseOn("/app.html", {
        message: "My workflow 'Take a tour' is not visible in the widget",
        title: "Why “Take a tour” may not be visible",
      });
      clean(run);
      assert.ok(
        run.requests.some((r) => r.path === `${env}/application-script.json`),
      );
      assert.match(
        run.text,
        /Application script "Tier" → DOM_CHANGE script: the script returns a plain value, not a record of keys, so the player does not merge it into window\.aptyAugmentation/,
      );
      // A candidate, never a decided cause: listed under the candidates only.
      const own = (ids) => ids.filter((id) => id === "SCR-14").length;
      assert.equal(own(run.candidates), 1, run.candidates.join(" "));
      assert.equal(own(run.issues), own(run.candidates), run.issues.join(" "));
      assert.ok(!run.text.includes("tier-zq7"), "the script is not shown");
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 5.x: Block B-2b in the browser", () => {
  it("SCR-08/5x: an application script's element lookup that finds nothing on the page is a candidate", async () => {
    content.overrides.set(
      `${env}/application-script.json`,
      JSON.stringify([
        {
          id: "0c000000-0000-7000-8000-000000000003",
          name: "Badge",
          executeOn: "DOM_CHANGE",
          scriptContent:
            "return { lead: !!document.querySelector('h1'), badge: !!document.querySelector('.badge-zq8') }",
        },
      ]),
    );
    content.overrides.set(`${env}/rule.json`, rulesReading("badge"));
    try {
      const run = await caseOn("/app.html", {
        message: "My workflow 'Take a tour' is not visible in the widget",
        title: "Why “Take a tour” may not be visible",
      });
      clean(run);
      assert.ok(run.candidates.includes("SCR-08"), run.candidates.join(" "));
      assert.match(
        run.text,
        /Application script "Badge" → DOM_CHANGE script: element lookup 2 of 2 \(a CSS selector\) matches no element in the page's top frame now/,
      );
      assert.ok(
        /lookup 2 of 2/.test(run.rowsSeen.join("\n")) &&
          !/lookup 1 of 2/.test(run.rowsSeen.join("\n")),
      );
      assert.ok(!run.text.includes("badge-zq8"), "the selector is not shown");
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 5.x: Block B-2b world reads in the browser", () => {
  it("SCR-09/5x: a getWindowVar path the page lacks is an issue; a page global the injected script reads is set", async () => {
    content.overrides.set(
      `${env}/application-script.json`,
      JSON.stringify([
        {
          id: "0c000000-0000-7000-8000-000000000004",
          name: "Region",
          executeOn: "DOM_CHANGE",
          scriptContent:
            "const r = await apty.getWindowVar('crmRegionZq8'); return { r }",
        },
        {
          id: "0c000000-0000-7000-8000-000000000005",
          name: "Config",
          executeOn: "DOM_CHANGE",
          scriptContent: "return { c: !!window.__APTY_PLAYER_CONFIG__ }",
        },
      ]),
    );
    try {
      const run = await caseOn("/app.html", {
        message: "My workflow 'Take a tour' is not visible in the widget",
        title: "Why “Take a tour” may not be visible",
      });
      clean(run);
      assert.ok(run.issues.includes("SCR-09"), run.issues.join(" "));
      assert.match(
        run.text,
        /Application script "Region" → DOM_CHANGE script reads window\.crmRegionZq8 \(apty\.getWindowVar\): apty\.getWindowVar reads the page's own window, which has no such value now/,
      );
      assert.match(
        run.rowsSeen.join("\n"),
        // R1-M3: Sval copies the page's window when the player loads, so a value set now is not proof.
        /Application script "Config" → DOM_CHANGE script: window\.__APTY_PLAYER_CONFIG__ is set now, but the script sees page values only as they were when the player loaded/,
      );
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 5.x: Block B-2b user session in the browser", () => {
  it("SCR-22/5x: a Workday page without window.workday, and a Salesforce environment with user profile off and no aptyFrame, leave the session empty", async () => {
    const appData = JSON.parse(files["app-data.json"]);
    const caseAs = async (code) => {
      content.overrides.set(
        `${app}/app-data.json`,
        JSON.stringify({ ...appData, code }),
      );
      const run = await caseOn("/app.html", {
        message: "My workflow 'Take a tour' is not visible in the widget",
        title: "Why “Take a tour” may not be visible",
      });
      clean(run);
      return run;
    };
    try {
      const workday = await caseAs("WORKDAY");
      assert.ok(workday.issues.includes("SCR-22"), workday.issues.join(" "));
      assert.match(
        workday.text,
        /The player reads window\.workday\.tenant and window\.workday\.language from the page for the Workday user session and needs both as text\. Here window\.workday\.tenant and window\.workday\.language are missing or not text\./,
      );
      const salesforce = await caseAs("SALESFORCE");
      assert.ok(
        salesforce.issues.includes("SCR-22"),
        salesforce.issues.join(" "),
      );
      assert.match(
        salesforce.text,
        /The player reads the Salesforce user session from the page's iframe#aptyFrame\. There is none, and user profile is off for "UAT", so the player does not add one\./,
      );
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 5.x: Block B-3 platform rows in the browser", () => {
  it("C-6: a self-hosted player's user records are named as kept in the browser", async () => {
    const run = await caseOn("/self.html", {
      message: "workflow 'Create a lead' doesn't start automatically",
      title: "Why “Create a lead” may not start by itself",
    });
    clean(run);
    assert.match(
      run.rowsSeen.join("\n"),
      /Self-hosted player: the user's records stay in this browser; session tracking, analytics and the AI assistant are off/,
    );
  });

  it("C-7, C-18: in Extension mode the Client's hosts outside *.apty.ai need CORS; an ignore-DOM-changes setting is a possible cause when a workflow does not open", async () => {
    const local = site.origin.replace("127.0.0.1", "localhost");
    const appUrls = JSON.parse(routes()[`${tenant}/app-urls.json`]);
    appUrls[0].environments = appUrls[0].environments.map((e) =>
      e.id === ENV ? { ...e, urls: [`${local}/`] } : e,
    );
    content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls));
    const appData = JSON.parse(files["app-data.json"]);
    appData.config.domConfig = {
      ...appData.config.domConfig,
      ignoreDomChangeConditions: { type: "group", children: [] },
    };
    content.overrides.set(`${app}/app-data.json`, JSON.stringify(appData));
    try {
      const run = await runCase(harness(), {
        open: async () => {
          const page = await browser.context.newPage();
          await page.goto(`${local}/ext.html`);
          return page;
        },
        message: "the 'Take a tour' workflow doesn't open when I click it",
        title: "Why “Take a tour” may not open",
      });
      clean(run);
      assert.ok(run.issues.includes("LD5-C-7"), run.issues.join(" "));
      assert.match(
        run.text,
        /The Apty Client may fetch only \*\.apty\.ai over HTTPS\. Its background uses 127\.0\.0\.1:1 over HTTP \(storageURL\) for saves of the user's preferences/,
      );
      assert.ok(run.candidates.includes("ST5-C-18"), run.candidates.join(" "));
      assert.match(
        run.text,
        /drops changes inside an element these conditions match or inside its children/,
      );
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 5.x: Block B-2 scripts in the browser", () => {
  it("SCR-07/5x, SCR-15/5x: in Extension mode a load script's window write is lost; a domConfig function that does not parse breaks every lookup, and one redaction cut is ?", async () => {
    const local = site.origin.replace("127.0.0.1", "localhost");
    const appUrls = JSON.parse(routes()[`${tenant}/app-urls.json`]);
    appUrls[0].environments = appUrls[0].environments.map((e) =>
      e.id === ENV ? { ...e, urls: [`${local}/`] } : e,
    );
    content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls));
    const appData = JSON.parse(files["app-data.json"]);
    // Owner Q1 (2026-12-04): a key holding "token" is redacted on the way
    // in, so the broken function sits on a field that is not.
    appData.config.domConfig = {
      partialSelectorsFunction: "(doc) => {",
      ignoreSelectorIdFunction: "(id) => id === 'ops-zq8@example.com' &&",
    };
    content.overrides.set(`${app}/app-data.json`, JSON.stringify(appData));
    content.overrides.set(
      `${env}/application-script.json`,
      JSON.stringify([
        {
          id: "0c000000-0000-7000-8000-000000000002",
          name: "Boot",
          executeOn: "APPLICATION_LOAD",
          scriptContent: "window.__ran = true; window.tier = 'tier-zq8'",
        },
      ]),
    );
    try {
      const run = await runCase(harness(), {
        open: async () => {
          const page = await browser.context.newPage();
          await page.goto(`${local}/ext.html`);
          return page;
        },
        message: "My workflow 'Take a tour' is not visible in the widget",
        title: "Why “Take a tour” may not be visible",
      });
      clean(run);
      assert.ok(run.issues.includes("SCR-07"), run.issues.join(" "));
      assert.match(
        run.text,
        /Application script "Boot" → APPLICATION_LOAD script: the script sets window\.__ran and more, but in Extension mode it runs in the extension's isolated world/,
      );
      assert.ok(run.issues.includes("SCR-15"), run.issues.join(" "));
      assert.match(
        run.text,
        /The application's DOM settings → partialSelectorsFunction: does not parse as the player revives it/,
      );
      assert.ok(
        run.notChecked.some((line) =>
          /^The application's DOM settings → ignoreSelectorIdFunction: redaction replaced part of it before it was read/.test(
            line,
          ),
        ),
        run.notChecked.join(" | "),
      );
      assert.ok(
        !`${run.text} ${run.notChecked.join(" ")}`.includes("ops-zq8"),
        "the redacted text is not shown",
      );
      assert.ok(!run.text.includes("tier-zq8"), "the script is not shown");
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 5.x: Block A in the browser", () => {
  it("A-1: a name with no kind word runs the case for both launch symptoms", async () => {
    clean(
      await caseOn("/app.html", {
        message: "Take a tour is not working",
        title: "Why “Take a tour” may not open or start by itself",
      }),
    );
  });

  it("A-1: with no AI key, the send gate lets the union fallback through to the checklist", async () => {
    clean(
      await caseOn("/app.html", {
        message: "Take a tour is not working",
        title: "Why “Take a tour” may not open or start by itself",
        settings: { aiToken: "" },
      }),
    );
  });

  it("C-14, C-15: a pasted link (nested, any key case) opens the workflow; autopilot starts only from a link", async () => {
    const workflows = JSON.parse(files["workflow.json"]);
    workflows[1].enableAutoPilot = true;
    content.overrides.set(`${env}/workflow.json`, JSON.stringify(workflows));
    try {
      const link = `https://crm.example.com/login?next=${encodeURIComponent(
        `/home?AptyRef=WF:${workflows[1].sourceId}&autopilot=true`,
      )}`;
      const run = await caseOn("/app.html", {
        message: `the 'Take a tour' workflow doesn't open from ${link}`,
        title: "Why “Take a tour” may not open",
      });
      clean(run);
      assert.match(
        run.text,
        /The link opens “Take a tour” whatever its segments and rules/,
      );
      assert.match(
        run.text,
        /Autopilot is on for “Take a tour”: it starts only from its link with autopilot=true/,
      );
    } finally {
      content.overrides.clear();
    }
  });

  it("A-1b: 'not playing' runs S-LAUNCH and S-AUTO", async () => {
    clean(
      await caseOn("/app.html", {
        message: "the workflow 'Create a lead' is not playing",
        title: "Why “Create a lead” may not open or start by itself",
      }),
    );
  });

  it("A-10, A-10b: two applications match, unpinned; the workflow is only in the second one's list", async () => {
    const run = await caseOn("/two.html", {
      message: "My workflow 'Lead tour' is not visible in the widget",
      title: "Why “Lead tour” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("CTX5-W5-03"), run.issues.join());
    assert.match(run.text, /the player uses application 0a000000/);
    assert.equal(
      run.requests.filter((r) => r.path.includes(`/app-${APP_Y}/`)).length,
      1,
      "the second application's list, read once",
    );
  });

  it("A-10: no extra request when the workflow is in the first application's list", async () => {
    const run = await caseOn("/two.html", {
      message: "My workflow 'Take a tour' is not visible in the widget",
      title: "Why “Take a tour” may not be visible",
    });
    clean(run);
    assert.ok(!run.issues.includes("CTX5-W5-03"));
    assert.equal(
      run.requests.filter((r) => r.path.includes(`/app-${APP_Y}/`)).length,
      0,
    );
  });
  it("WP15: all three IDs given, no app-urls.json and the page address is not checked", async () => {
    const run = await caseOn("/app.html", {
      message: `My workflow 'Take a tour' is not visible in the widget, tenant ${TENANT} application ${APP} environment ${ENV}`,
      title: "Why “Take a tour” may not be visible",
      keep: true,
    });
    try {
      clean(run);
      assert.deepEqual(
        run.requests.filter((r) => r.path.endsWith("/app-urls.json")),
        [],
        "no app-urls.json when all three IDs are given",
      );
      assert.ok(
        run.notChecked.includes(
          "Page address matching, because you gave the IDs",
        ),
        run.notChecked.join(" | "),
      );
      assert.match(run.text, /Hide from widget/);
    } finally {
      // The SE typed the tenant; a later "not stored" check is for content read.
      await forgetChatsWith(run.panel, TENANT);
      await run.panel.close();
      await run.page.close();
    }
  });
});

describe("SE flow WP15, 5.x: requests", () => {
  it("a bare how-to makes no content request", async () => {
    await assertBareHowTo(harness(), opener("/app.html"));
  });

  it("a follow-up makes no new request; Re-check asks conditionally and the row flips after a publish", async () => {
    const title = "Why “Take a tour” may not be visible";
    const run = await caseOn("/app.html", {
      message: "My workflow 'Take a tour' is not visible in the widget",
      title,
      keep: true,
    });
    clean(run);
    assert.match(run.text, /Hide from widget/);
    await assertFollowUpAndRecheck(harness(), run, {
      title,
      listPath: `${env}/workflow.json`,
      // The owner publishes the fix: Take a tour is no longer hidden.
      publish: (overrides) =>
        overrides.set(
          `${env}/workflow.json`,
          JSON.stringify(
            JSON.parse(files["workflow.json"]).map((w) => ({
              ...w,
              hideFromWidget: false,
            })),
          ),
        ),
      flipped: (text) => !/Hide from widget/.test(text),
    });
  });
});

describe("SE flow WP14 (D-2): closing the case mid-read", () => {
  it("stops a read in flight at once, long before its time limit", async () => {
    const title = "Why “Take a tour” may not be visible";
    const run = await caseOn("/app.html", {
      message: "My workflow 'Take a tour' is not visible in the widget",
      title,
      keep: true,
    });
    clean(run);
    const list = `${env}/workflow.json`;
    content.stalls.add(list);
    try {
      await run.card.getByRole("button", { name: "Re-check" }).click();
      await until(
        () => content.held.some((h) => h.path === list),
        20_000,
        "Re-check's read of the list",
      );
      // force: the rows Re-check streams keep the panel moving, and the
      // read must still be held when Close is pressed.
      const menu = await openCaseMenu(run.panel);
      await menu
        .getByRole("menuitem", { name: "Close case…" })
        .click({ force: true });
      const form = run.panel.getByTestId("close-case-form");
      await form.getByLabel("Resolved", { exact: true }).check({ force: true });
      const close = form.getByRole("button", { name: "Close", exact: true });
      assert.ok(
        content.held.every((h) => !h.closed),
        "the read is still held when the SE closes the case",
      );
      const pressedAt = Date.now();
      await close.click({ force: true });
      await until(
        () => content.held.every((h) => h.closed),
        5_000,
        "every held request to be dropped",
      );
      for (const h of content.held) {
        // The replay's own limit is 10 s from the request; the close comes first.
        assert.ok(h.closedAt - pressedAt < 2_000, `${h.path} dropped on close`);
        assert.ok(h.closedAt - h.at < 10_000, `${h.path} before its limit`);
      }
      assert.deepEqual(run.panel.consoleErrors, []);
    } finally {
      content.stalls.clear();
      await run.panel.close();
      await run.page.close();
    }
  });
});

describe("SE flow WP14 (D-2): nothing the case read is stored", () => {
  // Strings only the content files and the page hold: segment and step
  // names, selectors, a workflow's ID, the application's and environments'
  // names, and the tenant the page's config names. The SE's own message is
  // stored with the chat (PRIVACY.md); this one names none of them.
  const FROM_CONTENT = [
    "Sales team",
    "New hires",
    "Start the tour",
    "Open reports",
    "#tour-start",
    "nav a.reports",
    "0c000000-0000-7000-8000-000000000002",
    "Example CRM",
    '"UAT"',
    '"Production"',
    TENANT,
  ];

  it("keeps none of it in the extension's storage after a case and its close; the case record holds no item name (AUDIT A13)", async () => {
    // Earlier tests' chats hold IDs their SE typed: start from empty stores.
    const options = await extensionPage(browser);
    await clearExtensionDatabases(options);
    await options.close();
    const title = "Why “Take a tour” may not open";
    const run = await caseOn("/app.html", {
      message: "the 'Take a tour' workflow doesn't open when I click it",
      title,
      keep: true,
    });
    try {
      clean(run);
      for (const text of FROM_CONTENT.slice(0, 2)) {
        assert.ok(run.text.includes(text), `the card shows ${text}`);
      }
      const menu = await openCaseMenu(run.panel);
      await menu.getByRole("menuitem", { name: "Close case…" }).click();
      const form = run.panel.getByTestId("close-case-form");
      await form.getByLabel("Resolved", { exact: true }).check();
      await form.getByRole("button", { name: "Close", exact: true }).click();
      await form.waitFor({ state: "detached" });

      const stored = await until(
        async () => {
          const text = await extensionStorageText(run.panel);
          return text.includes('"outcome":"resolved"') && text;
        },
        10_000,
        "the closed case record",
      );
      const stores = Object.entries(JSON.parse(stored));
      for (const text of FROM_CONTENT) {
        const holders = stores.flatMap(([name, rows]) =>
          JSON.stringify(rows).includes(text) ? [name] : [],
        );
        assert.deepEqual(holders, [], `${text} is not stored`);
      }
      const cases = JSON.parse(stored)["idb.apty-cases-db.cases"];
      assert.equal(cases.length, 1);
      assert.ok(cases[0].checks[0].ruleIds.includes("SEL-07"));
      assert.doesNotMatch(JSON.stringify(cases), /take a tour/i);
      assert.deepEqual(run.panel.consoleErrors, []);
    } finally {
      await run.panel.close();
      await run.page.close();
    }
  });
});

describe("SE flow WP15, 5.x: Block C step element rows in the browser", () => {
  it("ST5-07, ST5-08: the container score never stops a published step; the screen tokens decide on the device, and none leaves it", async () => {
    const stepsFile = "workflow-0c000000-0000-7000-8000-000000000002.json";
    const steps = JSON.parse(files[stepsFile]);
    steps[1].element = { ...steps[1].element, screenToken: "screen-zq8a" };
    content.overrides.set(`${env}/${stepsFile}`, JSON.stringify(steps));
    const appData = JSON.parse(files["app-data.json"]);
    appData.config.domConfig = {
      ...appData.config.domConfig,
      screenTokenFunction: "(doc) => 'screen-zq8b'",
    };
    content.overrides.set(`${app}/app-data.json`, JSON.stringify(appData));
    try {
      // Owner Q2: the secret pass still blanks both in every mode for
      // everything shown or sent; the screen check reads them on the device.
      for (const redactionMode of ["standard", "off"]) {
        const run = await caseOn("/app.html", {
          message: "workflow 'Take a tour' step 1 is stuck",
          title: "Why “Take a tour” may be stuck or end early",
          settings: { redactionMode },
          keep: true,
        });
        try {
          clean(run);
          // The check's own card lists the cause, so the case list leaves it out.
          assert.match(
            run.text,
            /it is not the one step 1's element was captured with, so the player never finds the element on any screen[\s\S]*Rule ST5-08/,
            redactionMode,
          );
          assert.match(
            run.text,
            /✗ Step 1's element is never on its captured screen: the application's token function gives another token on every screen/,
          );
          assert.match(
            run.text,
            /Step 1's container score does not stop it: published steps record no containers/,
          );
          const rows = run.rowsSeen.join("\n");
          assert.ok(
            !/screen-zq8/.test(run.text) && !/screen-zq8/.test(rows),
            "no token on the card",
          );
          assert.doesNotMatch(
            await extensionStorageText(run.panel),
            /screen-zq8/,
            "no token stored",
          );
        } finally {
          await run.panel.close();
          await run.page.close();
        }
      }
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP13: Was this right? in the browser", () => {
  it("one tap on a found cause saves its rule ID and the mark in the open case, with the check's symptoms; nothing else", async () => {
    const options = await extensionPage(browser);
    await clearExtensionDatabases(options);
    await options.close();
    const run = await caseOn("/app.html", {
      message: "My workflow 'Take a tour' is not visible in the widget",
      title: "Why “Take a tour” may not be visible",
      keep: true,
    });
    try {
      clean(run);
      const mark = run.card.getByTestId("issue-mark").first();
      await mark.getByRole("button", { name: "Yes" }).click();
      await mark.getByText(/^Marked right\./).waitFor({ timeout: 10_000 });
      assert.equal(
        await mark
          .getByRole("button", { name: "Yes" })
          .getAttribute("aria-pressed"),
        "true",
      );

      const stored = await until(
        async () => {
          const text = await extensionStorageText(run.panel);
          return text.includes('"seMark":"correct"') && text;
        },
        10_000,
        "the marked case record",
      );
      const [record, ...others] = JSON.parse(stored)["idb.apty-cases-db.cases"];
      assert.deepEqual(others, []);
      assert.equal(record.outcome, "open");
      assert.equal(record.issueMarks.length, 1);
      const [{ ruleId, seMark, ...extra }] = record.issueMarks;
      assert.equal(seMark, "correct");
      assert.deepEqual(extra, {});
      assert.ok(record.checks[0].ruleIds.includes(ruleId), ruleId);
      assert.ok(record.checks[0].symptoms.includes("S-LIST"));
      assert.doesNotMatch(JSON.stringify(record), /take a tour/i);
      assert.deepEqual(run.panel.consoleErrors, []);
    } finally {
      await run.panel.close();
      await run.page.close();
    }
  });
});
