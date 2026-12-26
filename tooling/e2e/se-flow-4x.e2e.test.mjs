/**
 * SE flow WP15 (Phase 1 completion D-3), 4.x: the four workflow symptoms on
 * a page where a 4.x Client in Extension mode runs (a fake that injects
 * window.var.js and serves config.json), with no Client record: the Agent
 * finds the context from the page and reads the published files itself.
 * Per case, as in `se-flow-5x`, plus the empty token= on every request.
 * Then A-10 for 4.x (two applications match; the flow is only in the
 * second one's flow.json), the bare how-to, a follow-up and Re-check.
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
  assertChecklistAfterReload,
  assertCleanCase,
  assertFollowUpAndRecheck,
  forgetChatsWith,
  recordWalk,
  runCase,
  startContentHost,
  walkCase,
  walkWidget,
} from "./se-flow-kit.mjs";

/** Each listing of the rule in the result is under "Possible causes" (run.issues holds both lists). */
const onlyCandidate = (run, ruleId) =>
  run.candidates.includes(ruleId) &&
  run.issues.filter((id) => id === ruleId).length ===
    run.candidates.filter((id) => id === ruleId).length;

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

describe("owner C14: the flow walk, 4.x, S-WIDGET", () => {
  it("S-WIDGET: the widget check card through every step", async () => {
    const { steps } = await walkWidget(harness(), {
      version: "4.x",
      open: opener("/crm/app.html"),
      fromContent: ["Sales team", "Call centre", "FIXTURE CRM", TENANT],
    });
    recordWalk("S-WIDGET", "4.x", steps);
    assert.deepEqual(
      Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
      [],
    );
  });
});

describe("owner C14: the flow walk, 4.x, Phase 1 symptoms", () => {
  for (const [symptom, message, title] of [
    [
      "S-LIST",
      "My workflow 'Close a deal' is not visible in the widget",
      "Why “Close a deal” may not be visible",
    ],
    [
      "S-AUTO",
      "workflow 'Create a lead' doesn't start automatically",
      "Why “Create a lead” may not start by itself",
    ],
    [
      "S-LAUNCH",
      "the 'Create a lead' workflow doesn't open when I click it",
      "Why “Create a lead” may not open",
    ],
    [
      "S-STEP",
      "workflow 'Create a lead' step 1 is stuck",
      "Why “Create a lead” may be stuck or end early",
    ],
  ]) {
    it(`${symptom}: message, intake, checklist, result, Ask Dapty, copy, Ask AI anyway, Re-check, reopen`, async () => {
      const { steps } = await walkCase(harness(), {
        open: opener("/crm/app.html"),
        userId: "user-0001",
        message,
        title,
        version: "4.x",
        fromContent: ["Sales team", "Call centre", "FIXTURE CRM", TENANT],
        ids: [TENANT, APP, ENV, "user-0001"],
      });
      recordWalk(symptom, "4.x", steps);
      // Owner P4-Q2: only the widget's chat is missing in 4.x; the Agent's own Ask Dapty runs.
      assert.match(steps.askDapty ?? "", /Ask Dapty asked/);
      assert.deepEqual(
        Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
        [],
      );
    });
  }
});

describe("SE flow WP15, 4.x: the four workflow symptoms", () => {
  it("S-LIST: a flow hidden from the widget", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "My workflow 'Close a deal' is not visible in the widget",
      title: "Why “Close a deal” may not be visible",
    });
    clean(run);
    assert.match(run.text, /hideInWidget = true/);
  });

  it("owner U-1, C9-1: the checklist stays above the result, grouped, and after a panel reload with generic labels and no content name stored", async () => {
    const message = "My workflow 'Close a deal' is missing from the widget";
    const run = await caseOn("/crm/app.html", {
      message,
      title: "Why “Close a deal” may not be visible",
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
      ["Sales team", "Call centre", "FIXTURE CRM", TENANT],
    );
    await run.panel.close();
    await run.page.close();
  });

  it("S-LAUNCH: the start step's XPath element is not on the page (A-5)", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "the 'Create a lead' workflow doesn't open when I click it",
      title: "Why “Create a lead” may not open",
    });
    clean(run);
    assert.ok(run.issues.includes("FL4-F4-32"), run.issues.join());
    assert.match(
      run.text,
      /The start step \(step 1\): its element \(XPath \/\/button\[@id='new-lead'\]\) is not on this page/,
    );
    assert.ok(
      run.requests.some((r) => r.path === `${env}/flow-18515.json`),
      "the steps file was read for the start step",
    );
  });

  it("S-LAUNCH: a CSS start step is a candidate, not a decided cause (A-5, AUDIT D6.3)", async () => {
    content.overrides.set(
      `${env}/flow-18515.json`,
      JSON.stringify([STEPS_18515[1], STEPS_18515[0]]),
    );
    try {
      const run = await caseOn("/crm/app.html", {
        message: "the 'Create a lead' workflow doesn't open when I click it",
        title: "Why “Create a lead” may not open",
      });
      clean(run);
      assert.match(
        run.text,
        /The start step \(step 1\): the page's CSS lookup finds nothing on this page for #lead-name/,
      );
      assert.doesNotMatch(
        run.text,
        /The start step \(step 1\): its element/,
        "a CSS start step is not a decided issue",
      );
    } finally {
      content.overrides.clear();
    }
  });

  it("S-AUTO: a flow that does not start by itself", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "workflow 'Create a lead' doesn't start automatically",
      title: "Why “Create a lead” may not start by itself",
    });
    clean(run);
  });

  it("S-STEP: a step that is stuck", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "workflow 'Create a lead' step 1 is stuck",
      title: "Why “Create a lead” may be stuck or end early",
    });
    clean(run);
  });
});

describe("SE flow WP15, 4.x: Block A in the browser", () => {
  it("A-1: a name with no kind word runs the case for both launch symptoms", async () => {
    const run = await caseOn("/crm/app.html", {
      message: "Create a lead is not working",
      title: "Why “Create a lead” may not open or start by itself",
    });
    clean(run);
  });

  it("A-3/A-4: the auto-trigger rule's constant script and XPath element are decided as its inputs", async () => {
    const flows = JSON.parse(fixture("flow.json"));
    flows[0].stepsAttachedRules = [
      {
        id: 1,
        isDecisionStep: false,
        attachedRule: {
          id: 77,
          ruleAction: {
            type: "AutoTrigger",
            toolDetails: { toolId: 18515, stepId: 1 },
            metaData: { action: "Activate", frequency: "Once" },
          },
        },
      },
    ];
    content.overrides.set(`${env}/flow.json`, JSON.stringify(flows));
    content.overrides.set(
      `${app}/rules.json`,
      JSON.stringify([
        {
          id: 77,
          name: "FIXTURE sales role",
          rule: {},
          executeOn: "pageLoad",
          ruleContextPool: {
            customScriptPool: {
              a: {
                script: "return true",
                metaData: { customScriptResult: false },
              },
            },
            elementPool: {
              h: {
                elementIdentificationType: 4,
                XPath: "//h1",
                label: { text: "FIXTURE heading", type: 1 },
              },
            },
          },
        },
      ]),
    );
    try {
      const run = await caseOn("/crm/app.html", {
        message: "workflow 'Create a lead' doesn't start automatically",
        title: "Why “Create a lead” may not start by itself",
      });
      clean(run);
      const text = `${run.text}\n${run.notChecked.join("\n")}`;
      assert.match(
        text,
        /a custom script always returns true \(decided by reading the script\)/,
      );
      assert.match(
        text,
        /element "FIXTURE heading" \(XPath\) is on the page and visible/,
      );
      assert.doesNotMatch(text, /return true/, "no script text (A8)");
    } finally {
      content.overrides.clear();
    }
  });

  it("D-32, D-33: a letznavref link opens the flow; on autopilot each step acts by its advance type", async () => {
    const flows = JSON.parse(fixture("flow.json"));
    flows[0].externalUniqueId = "WF-abc123X";
    content.overrides.set(`${env}/flow.json`, JSON.stringify(flows));
    content.overrides.set(
      `${env}/flow-18515.json`,
      JSON.stringify([
        { ...STEPS_18515[0], multipleAdvanceOn: ["CLICK_ELEMENT"] },
        {
          ...STEPS_18515[1],
          multipleAdvanceOn: ["INPUT_ELEMENT"],
          autoPilotInputType: "No auto-fill",
        },
      ]),
    );
    try {
      const run = await caseOn(
        "/crm/app.html?x=1?my_letznavref=WF-abc123X&autopilot=true",
        {
          message: "the 'Create a lead' workflow doesn't open when I click it",
          title: "Why “Create a lead” may not open",
        },
      );
      clean(run);
      const text = run.rowsSeen.join("\n");
      assert.match(text, /The link opens "Create a lead"/);
      assert.match(
        text,
        /On autopilot: step 1 acts by itself; step 2 waits for the user/,
      );
    } finally {
      content.overrides.clear();
    }
  });

  it("D-15, D-34, D-35: a clean console proves nothing; recovery shows the broken-step card; a closed browser ends the run", async () => {
    const flags = JSON.parse(fixture("feature-flag.json"));
    flags.brokenWorkflowRecovery = {
      key: "BrokenWorkflowRecovery",
      status: true,
    };
    flags.endWorkflowOnBrowserClose = {
      key: "EndWorkflowOnBrowserClose",
      status: true,
    };
    content.overrides.set(`${tenant}/feature-flag.json`, JSON.stringify(flags));
    const flows = JSON.parse(fixture("flow.json"));
    flows[0].endWorkflowOnBrowserClose = true;
    content.overrides.set(`${env}/flow.json`, JSON.stringify(flows));
    try {
      const run = await caseOn("/crm/app.html", {
        message: "workflow 'Create a lead' step 1 is stuck",
        title: "Why “Create a lead” may be stuck or end early",
      });
      clean(run);
      assert.ok(
        run.notChecked.includes(
          "A clean console proves nothing for the 4.x player",
        ),
        run.notChecked.join(" | "),
      );
      assert.match(
        run.text,
        /the run ends and, with broken-workflow recovery on, the player shows its broken-step card instead of "WorkFlow Error"/,
      );
      const rows = run.rowsSeen.join("\n");
      assert.match(rows, /Broken-workflow recovery is on/);
      assert.match(
        rows,
        /closing the browser's last tab marks it removed, so a new browser session starts over/,
      );
    } finally {
      content.overrides.clear();
    }
  });

  it("A-10: two applications match; the flow is only in the second one's flow.json", async () => {
    const run = await caseOn("/crm/two.html", {
      message: "My workflow 'Onboard a hire' is not visible in the widget",
      title: "Why “Onboard a hire” may not be visible",
    });
    clean(run);
    assert.ok(run.issues.includes("CTX4-P4-06"), run.issues.join());
    // One list read: the 4.x player puts the application's own publish
    // timestamps on its files, so the list needs that application's
    // content-config.json too.
    assert.deepEqual(
      run.requests
        .filter((r) => r.path.includes(`/app-${APP_Y}/`))
        .map((r) => r.path)
        .sort(),
      [
        `${tenant}/app-${APP_Y}/content-config.json`,
        `${tenant}/app-${APP_Y}/env-1/flow.json`,
      ],
    );
  });

  it("A-10: no extra request when the flow is in the first application's list", async () => {
    const run = await caseOn("/crm/two.html", {
      message: "My workflow 'Close a deal' is not visible in the widget",
      title: "Why “Close a deal” may not be visible",
    });
    clean(run);
    assert.ok(!run.issues.includes("CTX4-P4-06"));
    assert.equal(
      run.requests.filter((r) => r.path.includes(`/app-${APP_Y}/`)).length,
      0,
    );
  });
  it("WP15: all three IDs given, no app-urls.json and the page address is not checked", async () => {
    const run = await caseOn("/crm/app.html", {
      message: `My workflow 'Close a deal' is not visible in the widget, tenant ${TENANT} application ${APP} environment ${ENV}`,
      title: "Why “Close a deal” may not be visible",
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
      assert.match(run.text, /hideInWidget = true/);
    } finally {
      // The SE typed the tenant; a later "not stored" check is for content read.
      await forgetChatsWith(run.panel, TENANT);
      await run.panel.close();
      await run.page.close();
    }
  });
});

describe("SE flow WP15, 4.x: Block B scripts in the browser", () => {
  const withSegmentKey = () => {
    const segments = JSON.parse(fixture("segments.json"));
    segments[0].conditions[0].push({
      type: "FIXTURE",
      key: "application_customData.tier",
      value: ["gold"],
      relation: "equals",
      category: "CUSTOM",
    });
    content.overrides.set(`${app}/segments.json`, JSON.stringify(segments));
  };

  it("SCR-06/4x, SCR-11/4x: in Extension mode a rule script reading a page global is a candidate, and the segment script's keys are not checked", async () => {
    const rules = JSON.parse(fixture("rules.json"));
    rules[0].ruleContextPool = {
      customScriptPool: {
        manager: {
          script: "window.__ran = true; return window.user.isManager",
        },
      },
    };
    content.overrides.set(`${app}/rules.json`, JSON.stringify(rules));
    withSegmentKey();
    try {
      const run = await caseOn("/crm/app.html", {
        message: "workflow 'Create a lead' is not in the widget",
        title: "Why “Create a lead” may not be visible",
      });
      clean(run);
      assert.match(
        run.text,
        /Rule "FIXTURE sales role" → custom script manager: the script reads window\.user/,
      );
      // A candidate, never a decided cause: listed under the candidates only.
      const own = (ids) => ids.filter((id) => id === "SCR-06").length;
      assert.equal(own(run.candidates), 1, run.candidates.join(" "));
      assert.equal(own(run.issues), own(run.candidates), run.issues.join(" "));
      assert.ok(
        run.notChecked.includes(
          "The segment script's keys cannot be read in Extension mode",
        ),
        run.notChecked.join(" | "),
      );
      assert.ok(!run.text.includes("isManager"), "the script is not shown");
    } finally {
      content.overrides.clear();
    }
  });

  it("SCR-11/4x: an injected player's segment script lacks a key a segment reads", async () => {
    const appUrls = JSON.parse(fixture("app-urls.json"));
    appUrls[0].environments["1"].url = `${site.origin}/inj/*`;
    content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls));
    withSegmentKey();
    try {
      const run = await runCase(harness(), {
        open: async () => {
          const page = await browser.context.newPage();
          await page.goto(`${site.origin}/inj/app.html`);
          return page;
        },
        userId: "user-0001",
        message: "workflow 'Create a lead' is not in the widget",
        title: "Why “Create a lead” may not be visible",
      });
      assert.ok(run.issues.includes("SCR-11"), run.issues.join(" "));
      assert.match(
        run.text,
        /Key "tier" is read by segment "Sales team", but the segment script's result on this page has no such key/,
      );
      assert.equal(run.modelRequests, 0);
      assert.equal(run.ran, undefined);
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 4.x: Block B-2 in the browser", () => {
  it("SCR-16/4x, SCR-17/4x, SCR-20/4x, SCR-21/4x: a template link that is not a button, a wildcard segment key, a goto past the flow and a decision point's wait", async () => {
    content.overrides.set(
      `${env}/launcher.json`,
      JSON.stringify([{ id: 41, launcherType: 5, templateId: 7 }]),
    );
    content.overrides.set(
      `${env}/smart-canvas-templates.json`,
      JSON.stringify([
        {
          id: 7,
          name: "FIXTURE welcome",
          templateHTML:
            '<p>Welcome</p><a data-launch-content="workflow" data-flow-id="18515" data-step-id="1">Start</a>',
        },
      ]),
    );
    const segments = JSON.parse(fixture("segments.json"));
    segments[0].conditions[0].push({
      type: "FIXTURE",
      key: "application_customData.roles.*",
      value: ["approver"],
      relation: "equals",
      category: "CUSTOM",
    });
    content.overrides.set(`${app}/segments.json`, JSON.stringify(segments));
    content.overrides.set(
      `${env}/flow-18515.json`,
      JSON.stringify([
        {
          ...STEPS_18515[0],
          script: "window.__ran = true; letzNavApi.flow.goto(7)",
        },
        STEPS_18515[1],
        {
          id: 3,
          title: "Pick a path",
          isDecisionPoint: true,
          decisionPoint: { timeOut: 4, rules: [], actions: [{}] },
        },
      ]),
    );
    try {
      const run = await caseOn("/crm/app.html", {
        message: "the 'Create a lead' workflow doesn't open when I click it",
        title: "Why “Create a lead” may not open",
      });
      clean(run);
      assert.ok(run.issues.includes("FL4-SCR-16"), run.issues.join(" "));
      assert.match(
        run.text,
        /Template "FIXTURE welcome" names this flow, but the player starts a flow only when the click's target is a <button>/,
      );
      assert.ok(
        run.notChecked.includes(
          'Segment "Sales team" reads "application_customData.roles.*" with a wildcard',
        ),
        run.notChecked.join(" | "),
      );
      assert.ok(run.issues.includes("SCR-20"), run.issues.join(" "));
      assert.match(
        run.text,
        /letzNavApi\.flow\.goto goes nowhere: it counts the flow's steps from 1, skipping decision points, and this flow has 2 such steps/,
      );
      assert.match(
        run.rowsSeen.join("\n"),
        /The player's legacy decision conditions decide the branch\. If no branch matches within 2 s, the flow goes to the next step\./,
      );
      assert.ok(!run.text.includes("goto(7)"), "the script is not shown");
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 4.x: Block B-2b in the browser", () => {
  it("SCR-08/4x: a step script's element lookup that finds nothing on the page is a candidate; one that finds the heading passes", async () => {
    content.overrides.set(
      `${env}/flow-18515.json`,
      JSON.stringify([
        {
          ...STEPS_18515[0],
          script:
            "const h = document.querySelector('h1'); const b = document.getElementById('save-zq8'); window.__ran = !!(h && b);",
        },
        STEPS_18515[1],
      ]),
    );
    try {
      const run = await caseOn("/crm/app.html", {
        message: "the 'Create a lead' workflow doesn't open when I click it",
        title: "Why “Create a lead” may not open",
      });
      clean(run);
      assert.ok(run.candidates.includes("SCR-08"), run.candidates.join(" "));
      assert.match(
        run.text,
        /: element lookup 2 of 2 \(an element ID\) matches no element in the page's top frame now/,
      );
      assert.ok(
        /lookup 2 of 2/.test(run.rowsSeen.join("\n")) &&
          !/lookup 1 of 2/.test(run.rowsSeen.join("\n")),
        "the heading lookup finds a visible element",
      );
      assert.ok(!run.text.includes("save-zq8"), "the selector is not shown");
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 4.x: Block B-2b world reads in the browser", () => {
  it("SCR-09/4x: with the Client version not known, a DOM value is set for the player, a page global only from 4.29.11 (D-03, a candidate)", async () => {
    const segments = JSON.parse(fixture("segments.json"));
    segments[0].conditions[0].push(
      {
        type: "FIXTURE",
        key: "application_storageData.WINDOW_VARIABLE.crmRoleZq8",
        value: "approver",
        relation: "equals",
        category: "WINDOW_VARIABLE",
      },
      {
        type: "FIXTURE",
        key: "application_storageData.WINDOW_VARIABLE.document.title",
        value: "CRM",
        relation: "equals",
        category: "WINDOW_VARIABLE",
      },
    );
    content.overrides.set(`${app}/segments.json`, JSON.stringify(segments));
    try {
      const run = await caseOn("/crm/app.html", {
        open: async () => {
          const page = await opener("/crm/app.html")();
          await page.evaluate(() => {
            window.crmRoleZq8 = "approver";
          });
          return page;
        },
        message: "the 'Create a lead' workflow doesn't open when I click it",
        title: "Why “Create a lead” may not open",
      });
      clean(run);
      // D-03 is inferred: a possible cause, never under Issues found (owner Q5).
      assert.ok(run.candidates.includes("SCR-09"), run.candidates.join(" "));
      assert.ok(onlyCandidate(run, "SCR-09"), run.issues.join(" "));
      assert.match(
        run.text,
        /The page has window variable crmRoleZq8 now\. From Client 4\.29\.11 a segment's window variable is read from the page; before that, from the content script, where the page's own variables are probably undefined\./,
      );
      assert.match(
        run.rowsSeen.join("\n"),
        /Segment "Sales team" reads window variable document\.title, which is set where the player reads it/,
      );
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 4.x: requests", () => {
  it("a bare how-to makes no content request", async () => {
    await assertBareHowTo(harness(), opener("/crm/app.html"));
  });

  it("a follow-up makes no new request; Re-check asks conditionally and the row flips after a publish", async () => {
    const title = "Why “Close a deal” may not be visible";
    const run = await caseOn("/crm/app.html", {
      message: "My workflow 'Close a deal' is not visible in the widget",
      title,
      keep: true,
    });
    clean(run);
    await assertFollowUpAndRecheck(harness(), run, {
      title,
      listPath: `${env}/flow.json`,
      publish: (overrides) =>
        overrides.set(
          `${env}/flow.json`,
          JSON.stringify(
            JSON.parse(fixture("flow.json")).map((f) => ({
              ...f,
              hideInWidget: false,
            })),
          ),
        ),
      flipped: (text) => !/hideInWidget = true/.test(text),
    });
  });
});

describe("SE flow WP15, 4.x: Block B-4 platform rows in the browser", () => {
  const injectedOn = (path) => async () => {
    const page = await browser.context.newPage();
    await page.goto(`${site.origin}${path}`);
    return page;
  };
  const injectedApp = () => {
    const appUrls = JSON.parse(fixture("app-urls.json"));
    appUrls[0].environments["1"].url = `${site.origin}/inj/*`;
    content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls));
  };
  /** A live-checklist row, shown as "<status>: <group> <label><reason>". */
  const seen = (run, label) => run.rowsSeen.some((row) => row.includes(label));
  const LIST = {
    userId: "user-0001",
    message: "workflow 'Create a lead' is not in the widget",
    title: "Why “Create a lead” may not be visible",
  };

  it("D-17, D-18, D-19, D-21, D-26, P4-05: in Extension mode, OneX is not readable, Firefox likely starts no player, the SelfHosted flag with a regular Client moves no content and the Agent's own 401 stays open", async () => {
    const flags = JSON.parse(fixture("feature-flag.json"));
    flags.selfHosted = { key: "SelfHosted", status: true };
    content.overrides.set(`${tenant}/feature-flag.json`, JSON.stringify(flags));
    const appUrls = JSON.parse(fixture("app-urls.json"));
    appUrls[0].environments["1"].url = `${pageOrigin}/crm/*`;
    appUrls[0].environments["1"].hostedContentUrl =
      "https://content.example.org/apty";
    content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls));
    content.statuses.set(`${app}/segments.json`, 401);
    try {
      const run = await runCase(harness(), {
        ...LIST,
        open: async () => {
          const page = await browser.context.newPage();
          const cdp = await browser.context.newCDPSession(page);
          await cdp.send("Emulation.setUserAgentOverride", {
            userAgent:
              "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
          });
          await page.goto(`${pageOrigin}/crm/app.html`);
          await page.waitForFunction(() =>
            Array.from(document.scripts).some((s) =>
              s.src.endsWith("/window.var.js"),
            ),
          );
          return page;
        },
      });
      // main.bootstrap.ts:139-150: content moves to hostedContentUrl only for a
      // self-hosted Client build; this Client's config.json says it is not.
      assert.ok(!run.issues.includes("LD4-D-20"), run.issues.join(" "));
      // C-1: the Agent sends no apty_client_token cookie, so its own 401 does not show what the player is served.
      assert.ok(!run.issues.includes("LD4-D-26"), run.issues.join(" "));
      assert.ok(
        seen(run, "answered 401 to the Agent, which sends no cookies"),
        run.rowsSeen.join(" | "),
      );
      // D-18 is NOT VERIFIED in Firefox: a possible cause (owner Q5).
      for (const id of ["LD4-P4-04", "LD4-D-18", "LD4-P4-05"]) {
        assert.ok(run.candidates.includes(id), `${id}: ${run.candidates}`);
      }
      assert.ok(onlyCandidate(run, "LD4-D-18"), run.issues.join(" "));
      assert.ok(
        seen(
          run,
          "SelfHosted flag on, but this Client is not a self-hosted build",
        ),
        run.rowsSeen.join(" | "),
      );
      assert.ok(
        seen(
          run,
          "Self-hosted: no user file, activities, session tracking or system config",
        ),
        run.rowsSeen.join(" | "),
      );
      assert.ok(
        run.notChecked.includes(
          "OneX mode: whether the player waits for the OneX app is not known",
        ),
        run.notChecked.join(" | "),
      );
      const urlHosts = [
        ...run.text.matchAll(/\b[a-z][\w+.-]*:\/\/[^\s"'<>]+/gi),
      ]
        .filter((match) => URL.canParse(match[0]))
        .map((match) => new URL(match[0]).hostname);
      assert.ok(
        !urlHosts.some((host) => host === "content.example.org"),
        urlHosts.join(" | "),
      );
    } finally {
      content.overrides.clear();
      content.statuses.clear();
    }
  });

  it("D-27: with widget SSO the player may start minutes later, and a 401 may be the Agent's missing token", async () => {
    const flags = JSON.parse(fixture("feature-flag.json"));
    flags.widgetSSO = { key: "WidgetSSO", status: true };
    content.overrides.set(`${tenant}/feature-flag.json`, JSON.stringify(flags));
    content.overrides.set(
      `${tenant}/tenant-config.json`,
      JSON.stringify({ widgetSSOConfig: { enabled: true } }),
    );
    content.statuses.set(`${app}/segments.json`, 401);
    try {
      const run = await caseOn("/crm/app.html", LIST);
      assert.ok(
        seen(run, "With widget SSO the player may appear minutes later"),
        run.rowsSeen.join(" | "),
      );
      assert.ok(!run.issues.includes("LD4-D-26"), run.issues.join(" "));
    } finally {
      content.overrides.clear();
      content.statuses.clear();
    }
  });

  it('D-23, D-24, D-25: an injected snippet with data-self-hosted="false", a cached config and the snippet\'s fallback version', async () => {
    injectedApp();
    try {
      const run = await runCase(harness(), {
        ...LIST,
        open: injectedOn("/inj/self.html"),
      });
      assert.equal(
        run.issues.filter((id) => id === "LD4-D-24").length,
        2,
        run.issues.join(" "),
      );
      assert.match(
        run.text,
        /reads data-self-hosted as Boolean\(attribute\), so any text, "false" included, turns self-hosting on/,
      );
      assert.ok(
        run.rowsSeen.some((label) =>
          /The injected player reuses its cached settings for \d+ more min/.test(
            label,
          ),
        ),
        run.rowsSeen.join(" | "),
      );
      assert.ok(
        seen(
          run,
          "The snippet falls back to client 4.16.0 (Production sets no version)",
        ),
        run.rowsSeen.join(" | "),
      );
    } finally {
      content.overrides.clear();
    }
  });

  it("D-22: a page CSP with no inline scripts likely stops the injected loader, a possible cause", async () => {
    injectedApp();
    try {
      const run = await runCase(harness(), {
        ...LIST,
        open: injectedOn("/inj/csp.html"),
      });
      // D-22 is inferred (the browser's CSP in the loader's frame): owner Q5.
      assert.ok(run.candidates.includes("LD4-D-22"), run.candidates.join(" "));
      assert.ok(onlyCandidate(run, "LD4-D-22"), run.issues.join(" "));
      assert.match(
        run.text,
        /This page's Content-Security-Policy allows no plain inline script, and no player is on the page\. From Client 4\.29\.5/,
      );
    } finally {
      content.overrides.clear();
    }
  });
});

describe("SE flow WP15, 4.x: Block B-4 flow, list and step rows in the browser", () => {
  const seen = (run, label) => run.rowsSeen.some((row) => row.includes(label));
  const flagsWith = (...names) => {
    const flags = JSON.parse(fixture("feature-flag.json"));
    for (const name of names) flags[name] = { key: name, status: true };
    return JSON.stringify(flags);
  };
  const appDataWith = (fields, customConfig = {}) => {
    const appData = JSON.parse(fixture("app-data.json"));
    return JSON.stringify({
      ...appData,
      ...fields,
      config: {
        ...appData.config,
        customConfig: { ...appData.config.customConfig, ...customConfig },
      },
    });
  };

  it("D-04, D-30, D-31: an application_data segment key is '?', the list sections name their flags, and a keyword with no name in the language is a candidate", async () => {
    const segments = JSON.parse(fixture("segments.json"));
    segments[0].conditions[0].push({
      type: "FIXTURE",
      key: "application_data.role",
      value: ["manager"],
      relation: "equals",
      category: "user",
    });
    content.overrides.set(`${app}/segments.json`, JSON.stringify(segments));
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      flagsWith("publishingSystem", "clientMostUsedContent"),
    );
    content.overrides.set(
      `${app}/app-data.json`,
      appDataWith({ playerDefaultLocaleId: 1 }),
    );
    content.overrides.set(
      `${app}/langs.json`,
      JSON.stringify([{ id: 1, code: "en", isDefault: true }]),
    );
    content.overrides.set(
      `${app}/keywords.json`,
      JSON.stringify([
        { id: 11, names: { 1: "prospect" } },
        { id: 12, names: { 2: "Interessent" } },
      ]),
    );
    const flows = JSON.parse(fixture("flow.json"));
    flows[0].keywords = [11, 12];
    content.overrides.set(`${env}/flow.json`, JSON.stringify(flows));
    try {
      const run = await caseOn("/crm/app.html", {
        message: "workflow 'Create a lead' is not in the widget",
        title: "Why “Create a lead” may not be visible",
      });
      assert.ok(
        run.notChecked.includes(
          'Segment "Sales team" reads application_data.role from the application\'s session',
        ),
        run.notChecked.join(" | "),
      );
      assert.ok(
        seen(
          run,
          "the application sets no type, so the player guesses it from the page's title, origin and application-name meta",
        ),
        run.rowsSeen.join(" | "),
      );
      assert.ok(seen(run, "Most-used section: on"), run.rowsSeen.join(" | "));
      assert.ok(
        seen(run, "Favourites: do not apply (their flag is off)"),
        run.rowsSeen.join(" | "),
      );
      assert.ok(
        seen(run, "Search starts at 2 characters"),
        run.rowsSeen.join(" | "),
      );
      assert.ok(run.candidates.includes("FL4-D-31"), run.candidates.join(" "));
      assert.match(
        run.text,
        /With publishing on, the 4\.x player keeps a keyword only with a name for locale 1, so searching for one of these words does not find "Create a lead"/,
      );
      assert.ok(!run.text.includes("Interessent"), "no keyword text");
    } finally {
      content.overrides.clear();
    }
  });

  it("D-06: in Extension mode a rule's window variable is answered by window.var.js, which is on the page", async () => {
    const rules = JSON.parse(fixture("rules.json"));
    rules[0].ruleContextPool = { windowPool: { crmRoleZq8: {} } };
    content.overrides.set(`${app}/rules.json`, JSON.stringify(rules));
    try {
      const run = await caseOn("/crm/app.html", {
        message: "workflow 'Create a lead' doesn't start automatically",
        title: "Why “Create a lead” may not start by itself",
      });
      assert.ok(
        seen(
          run,
          "window.var.js is on this page, so a rule's window variable read gets an answer",
        ),
        run.rowsSeen.join(" | "),
      );
      assert.ok(!run.issues.includes("FL4-D-06"), run.issues.join(" "));
      // window.var.js answers, but the page does not set the key: SCR-09/4x.
      assert.ok(run.issues.includes("SCR-09"), run.issues.join(" "));
      assert.match(
        run.text,
        /window\.var\.js reads window variable crmRoleZq8 from the page's own window/,
      );
    } finally {
      content.overrides.clear();
    }
  });

  it("D-09, D-37, D-39: a step script's pauseFlow ends the run, the element-search flags and the behaviour flags with their effect", async () => {
    content.overrides.set(
      `${env}/flow-18515.json`,
      JSON.stringify([
        {
          ...STEPS_18515[0],
          script: "if (window.__done) letzNavApi.flow.pauseFlow()",
        },
        STEPS_18515[1],
      ]),
    );
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      flagsWith(
        "shadowRootsPlayer",
        "detectLocaleOnDomChange",
        "invokeStepAfterFramesUpdate",
        "domChangeDebounce",
        "wfAutoScrollBehaviour",
      ),
    );
    content.overrides.set(
      `${app}/app-data.json`,
      appDataWith({}, { domChangeDebounce: 300 }),
    );
    try {
      const run = await caseOn("/crm/app.html", {
        message: "workflow 'Create a lead' step 1 is stuck",
        title: "Why “Create a lead” may be stuck or end early",
      });
      assert.ok(run.candidates.includes("FL4-D-09"), run.candidates.join(" "));
      assert.match(
        run.text,
        /letzNavApi\.flow\.pauseFlow does not pause: the 4\.x player clears the running flow, its step and the Client's saved run/,
      );
      // SCR-06 names the global the script reads, never the script's text.
      assert.ok(
        !run.text.includes("if (window.__done)"),
        "the script is not shown",
      );
      for (const label of [
        "Shadow-DOM fallback: on, but it runs only in Injected mode",
        "Dynamic element search: off, so only the recorded selector is matched",
        "The language is detected again on every page change",
        "A milestone step is shown again when its frames update",
        "Page changes are debounced 300 ms before steps are checked",
        "Instant step scrolling does not apply (app-data.json does not enable it)",
      ]) {
        assert.ok(seen(run, label), `${label}: ${run.rowsSeen.join(" | ")}`);
      }
    } finally {
      content.overrides.clear();
    }
  });
});

describe("owner push 3d: an unread feature-flag.json is no evidence of publishingSystem", () => {
  const message =
    "My workflow 'Approve an invoice' is not visible in the widget";
  const title = "Why “Approve an invoice” may not be visible";
  const UNREAD =
    "The feature flags could not be read, so whether the player uses flow.json or the Assist server isn't known.";
  const SERVER =
    "reloads its flows from the Assist server after a language change";
  const notInFlowJson = (run, mark) =>
    run.rowsSeen.find((row) =>
      row.startsWith(`${mark}: Item "Approve an invoice" is not in flow.json`),
    );

  it("with the flags read, a flow not in flow.json is an issue", async () => {
    const run = await caseOn("/crm/app.html", { message, title });
    assert.ok(notInFlowJson(run, "Issue"), run.rowsSeen.join(" | "));
    assert.ok(!run.text.includes(UNREAD));
  });

  // Owner push 3d Q1: HTTP 5xx may be the Agent's own failure; a 4xx or a
  // body that is not JSON the player gets too, so it uses the defaults.
  it("feature-flag.json answers HTTP 500: the same flow is a candidate, and P4-10 too", async () => {
    content.statuses.set(`${tenant}/feature-flag.json`, 500);
    try {
      const run = await caseOn("/crm/app.html", { message, title });
      const row = notInFlowJson(run, "Not decided");
      assert.ok(row?.includes(UNREAD), run.rowsSeen.join(" | "));
      assert.ok(onlyCandidate(run, "FL4-F4-01"), run.issues.join(" "));
      assert.ok(onlyCandidate(run, "LD4-P4-10"), run.issues.join(" "));
      assert.match(
        run.text,
        /Not checked: where this 4\.x player reads the flows from\. The feature flags could not be read/,
      );
      assert.doesNotMatch(run.text, /With the publishing flag off/);
      assert.match(run.text, /Get the evidence/);
      assert.ok(
        run.requests.some((r) => r.path === `${tenant}/feature-flag.json`),
      );
      assert.deepEqual(
        run.requests.filter((r) => r.method !== "GET"),
        [],
        "the Agent only reads",
      );
    } finally {
      content.statuses.clear();
    }
  });

  for (const [failure, serve] of [
    [
      "HTTP 404",
      () => content.statuses.set(`${tenant}/feature-flag.json`, 404),
    ],
    [
      "a body that is not JSON",
      () => content.overrides.set(`${tenant}/feature-flag.json`, "{"),
    ],
    [
      "the 5.x-style 200 not-found body",
      () =>
        content.overrides.set(
          `${tenant}/feature-flag.json`,
          JSON.stringify({ status: 404, message: "Not Found" }),
        ),
    ],
  ]) {
    it(`feature-flag.json answers ${failure}: P4-10 is an issue and the rows read as publishing off`, async () => {
      serve();
      try {
        const run = await caseOn("/crm/app.html", { message, title });
        assert.ok(
          run.issues.includes("LD4-P4-10") &&
            !run.candidates.includes("LD4-P4-10"),
          run.rowsSeen.join(" | "),
        );
        const row = notInFlowJson(run, "Not decided");
        assert.ok(row?.includes(SERVER), run.rowsSeen.join(" | "));
        assert.ok(onlyCandidate(run, "FL4-F4-01"), run.issues.join(" "));
        assert.ok(!run.text.includes(UNREAD));
        assert.deepEqual(
          run.requests.filter((r) => r.method !== "GET"),
          [],
          "the Agent only reads",
        );
      } finally {
        content.statuses.clear();
        content.overrides.clear();
      }
    });
  }

  // Owner push 3e: with publishing off getFLowSteps takes the steps from
  // the Assist server on every play, so the steps file is no possible cause.
  it("with publishing off, an empty steps file is not used: no issue or candidate for it", async () => {
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      JSON.stringify({
        ...JSON.parse(fixture("feature-flag.json")),
        publishingSystem: { key: "PublishingSystem", status: false },
      }),
    );
    content.overrides.set(`${env}/flow-18515.json`, "[]");
    try {
      const run = await caseOn("/crm/app.html", {
        message: "the 'Create a lead' workflow doesn't open when I click it",
        title: "Why “Create a lead” may not open",
      });
      const notUsed = run.rowsSeen.find((row) =>
        row.includes("Not used: flow-18515.json"),
      );
      assert.ok(notUsed?.startsWith("Information:"), run.rowsSeen.join(" | "));
      assert.ok(
        notUsed.includes("gets the steps from the Assist server"),
        notUsed,
      );
      assert.ok(!run.issues.includes("FL4-F4-23"), run.issues.join(" "));
      assert.ok(!run.candidates.includes("FL4-F4-23"), run.issues.join(" "));
    } finally {
      content.overrides.clear();
    }
  });

  // Owner push 3d Q2: with publishing off the player loads flow.json at
  // start but reloads its flows from the Assist server after a language change.
  it("with the flags read and publishing off, a flow not in flow.json is a candidate citing the reload", async () => {
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      JSON.stringify({
        ...JSON.parse(fixture("feature-flag.json")),
        publishingSystem: { key: "PublishingSystem", status: false },
      }),
    );
    try {
      const run = await caseOn("/crm/app.html", { message, title });
      const row = notInFlowJson(run, "Not decided");
      assert.ok(row?.includes(SERVER), run.rowsSeen.join(" | "));
      assert.ok(onlyCandidate(run, "FL4-F4-01"), run.issues.join(" "));
      assert.ok(!run.issues.includes("LD4-P4-10"), run.issues.join(" "));
    } finally {
      content.overrides.clear();
    }
  });
});
