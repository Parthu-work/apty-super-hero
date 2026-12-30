/**
 * ALL-FEATURES Phase 3 step 5, 4.x: announcements, knowledge content,
 * onboarding, the language, links, checklists, scripts, Ask Dapty, logs and
 * element selection as cases on a page the fake 4.x Client injects into,
 * the Agent reading the published files itself. Each case makes the Phase 1
 * matrix's assertions (`assertCleanCase`, with the empty token=) and the
 * owner's Phase 3 ones (`assertUserFileAndSession`): the user's file read
 * with GET at most once and never written, and nothing from the page's
 * `apty-user-session-data` (sessionStorage) on a card, in storage or in a
 * model request. One case per Phase 3 symptom, one per decided cause family
 * (AN4, KC4, ON4, LO4), and each reused condition's row (`assertRan`).
 * The Phase 3 files are synthetic: the 4.x fixtures have none.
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
import {
  assertBareHowTo,
  assertChecklistAfterReload,
  assertCleanCase,
  assertFollowUpAndRecheck,
  assertUserFileAndSession,
  copiedAnswer,
  forgetChatsWith,
  recordWalk,
  runCase,
  startContentHost,
  versionParity,
  walkCase,
} from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-4x",
);
const TENANT = "yA87eWGa";
const APP = "301";
const ENV = "1";
const APP_Y = "302";
const USER = "user-0001";
/** A synthetic value in the page's session data: it must never leave the page. */
const SESSION_MARKER = "session-marker-4x-91c2";

const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");
const tenant = `/tenant-${TENANT}`;
const app = `${tenant}/app-${APP}`;
const env = `${app}/env-${ENV}`;
const userPath = `${app}/users/${USER}.json`;
const CONTENT_CONFIGS = [
  `${tenant}/content-config.json`,
  `${app}/content-config.json`,
];

/** D-14: a smart canvas whose template smart-canvas-templates.json lacks. */
const ANNOUNCEMENT = {
  id: 7001,
  name: "Quarter close",
  priority: 2,
  formId: 3101,
  isAlert: false,
  conditions: [],
  templateId: 5,
  properties: { 1: { title: "Quarter close" } },
};
const KC = {
  id: 9101,
  name: "Expense policy",
  type: 3,
  keywords: [],
  locales: { 1: { message: "Expense policy" } },
  hideInWidget: true,
};
const TASK = {
  id: 77,
  name: { 1: "New starter" },
  deployment: 0,
  segments: [],
  items: [{ id: 18515, type: 4, itemDeployment: 2 }],
};
const LANGS = [
  { id: 1, code: "en", name: "English", showInPlayer: true, aliasCodes: [] },
  { id: 2, code: "fr", name: "French", aliasCodes: ["fr-ca"] },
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
    [`${app}/content-config.json`]: JSON.stringify({ latest: 300 }),
    [`${app}/app-data.json`]: fixture("app-data.json"),
    [`${app}/segments.json`]: fixture("segments.json"),
    [`${app}/rules.json`]: fixture("rules.json"),
    [`${app}/langs.json`]: JSON.stringify(LANGS),
    [userPath]: "{}",
    [`${env}/flow.json`]: fixture("flow.json"),
    [`${env}/form.json`]: fixture("form.json"),
    [`${env}/tooltip.json`]: fixture("tooltip.json"),
    [`${env}/launcher.json`]: fixture("launcher.json"),
    [`${env}/validation.json`]: fixture("validation.json"),
    [`${env}/announcement.json`]: JSON.stringify([ANNOUNCEMENT]),
    [`${env}/smart-canvas-templates.json`]: JSON.stringify([{ id: 6 }]),
    [`${env}/knowledge-content.json`]: JSON.stringify([KC]),
    [`${env}/onboarding.json`]: JSON.stringify([TASK]),
    [`${env}/activities.json`]: "[]",
    [`${tenant}/app-${APP_Y}/env-1/announcement.json`]: JSON.stringify([
      {
        ...ANNOUNCEMENT,
        id: 7002,
        name: "Year end notice",
        properties: { 1: { title: "Year end notice" } },
      },
    ]),
  };
}

function fakeClient(contentURL) {
  const dir = join(tempDir("apty-e2e-se-flow-p3-4x-"), "client");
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

/** The player's session data (`announcement.helpers.ts:191-194@bbb4cbc`), with the marker in it. */
const session = (announcements) =>
  `<script>sessionStorage.setItem("apty-user-session-data", ${JSON.stringify(
    JSON.stringify({ announcements, userName: SESSION_MARKER }),
  )});</script>`;

before(async () => {
  model = await startMockModel();
  site = await startPageServer({
    "/crm/app.html": `<title>CRM</title><h1>Accounts</h1>${session([])}`,
    "/crm/logs.html": `<title>CRM</title><h1>Accounts</h1><script>console.debug("[Apty] No matching version found for the current URL: x")</script>${session([])}`,
    "/crm/two.html": `<title>CRM</title><h1>Hires</h1>${session([])}`,
    "/crm/dismissed.html": `<title>CRM</title><h1>Accounts</h1>${session([7001])}`,
    // The 4.x player's own user ID, JSON in the top page's localStorage
    // (aptyId.helper.ts:5-17, storage.helpers.ts:70-71@bbb4cbc).
    "/crm/letz.html": `<title>CRM</title><h1>Accounts</h1>${session([])}<script>localStorage.setItem("apty-user-id", ${JSON.stringify(JSON.stringify(USER))});</script>`,
    // Injected mode (127.0.0.1, where the fake Client does not inject): the
    // player's isolation iframe reads the top page's localStorage too
    // (localstorage.helper.ts:5-7, inject/elements.ts:31-55@bbb4cbc).
    "/inj/letz.html": () =>
      `<title>CRM</title><h1>Accounts</h1><script id="letznav-script" data-instanceid="${TENANT}" data-content-url="${content.host.origin}"></script>${session([])}<script>localStorage.setItem("apty-user-id", ${JSON.stringify(JSON.stringify(USER))});</script>`,
    "/inj/nobody.html": () =>
      `<title>CRM</title><h1>Accounts</h1><script id="letznav-script" data-instanceid="${TENANT}" data-content-url="${content.host.origin}"></script>${session([])}<script>localStorage.removeItem("apty-user-id");</script>`,
    "/blank.html": "<title>Blank</title>",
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

/** One Phase 3 case: the Phase 1 checks, then the owner's Phase 3 checks. */
async function phase3Case(path, { keepOpen = false, ...options }) {
  const run = await runCase(harness(), {
    open: opener(path),
    userId: USER,
    keep: true,
    ...options,
  });
  try {
    assertCleanCase(run, { contentConfigs: CONTENT_CONFIGS, token: true });
  } catch (error) {
    await run.panel.close();
    await run.page.close();
    throw error;
  }
  const userReads = await assertUserFileAndSession(harness(), run, {
    userPath,
    markers: [SESSION_MARKER],
    keepOpen,
  });
  content.overrides.clear();
  return { ...run, userReads };
}

/** What the case showed, for a failing assertion's message. */
const seen = (run) =>
  JSON.stringify({
    issues: run.issues,
    candidates: run.candidates,
    rows: run.rowIds,
  });

/** The rows the checklist showed for `rule`, as their last text. */
const rowsOf = (run, rule) =>
  run.rowIds.flatMap((id, i) =>
    id.split(":")[1] === rule ? [run.rowsSeen[i]] : [],
  );

/**
 * `rule` is a decided cause: in the case's result, or, when the check's own
 * card already lists it (the case result leaves those out), a row shown as
 * an issue.
 */
function assertIssue(run, rule) {
  assert.ok(
    run.issues.includes(rule) ||
      rowsOf(run, rule).some((text) => text.startsWith("Issue")),
    `${rule} is an issue: ${seen(run)}`,
  );
}

/** Each rule ran in the case: a row the checklist showed, or a result line. */
function assertRan(run, rules) {
  const shown = new Set(run.rowIds.map((id) => id.split(":")[1]));
  for (const rule of rules) {
    assert.ok(
      shown.has(rule) || run.issues.includes(rule),
      `${rule} ran: ${seen(run)}`,
    );
  }
}

const ANNOUNCE_TITLE = "Why “Quarter close” may not be visible";

/** The rules a case's rows ran, by family prefix ("AN4-"). */
const families = (run) =>
  new Set(run.rowIds.map((id) => id.split(":")[1]?.split("-")[0]));

describe("owner C15: one feature, two names, and one 4.x lacks", () => {
  it("'checklist' wording runs the 4.x onboarding checks and says what 4.x calls it", async () => {
    const run = await runCase(harness(), {
      open: opener("/crm/app.html"),
      userId: USER,
      keep: true,
      message: "the checklist 'New starter' isn't showing",
      title: "Why the onboarding task “New starter” may not show or tick",
    });
    const note = "In Apty 4.x this is called onboarding.";
    await run.card.getByText(note).waitFor();
    assert.ok(families(run).has("ON4"), seen(run));
    await versionParity(run, "4.x");
    assert.ok((await copiedAnswer(run.panel)).includes(note));
    await run.panel.close();
    await run.page.close();
  });

  it("'onboarding' wording runs the same checks with no note", async () => {
    const run = await runCase(harness(), {
      open: opener("/crm/app.html"),
      userId: USER,
      keep: true,
      message: "the onboarding task 'New starter' doesn't show",
      title: "Why the onboarding task “New starter” may not show or tick",
    });
    assert.ok(families(run).has("ON4"), seen(run));
    assert.equal(await run.card.getByText(/this is called/).count(), 0);
    await run.panel.close();
    await run.page.close();
  });

  it("a reminder: not in 4.x, both close features not verified, the auto-start question suggested; no check, intake card, item read or model call", async () => {
    const page = await opener("/crm/app.html")();
    const panel = await openSidePanel(browser, model, page);
    const servedBefore = content.served.length;
    const modelBefore = model.requests.length;
    await sendChat(panel, "the reminder for 'Create a lead' never showed");
    const card = panel.getByRole("region", { name: "Reminders in Apty 4.x" });
    await card.waitFor({ timeout: 45_000 });
    await card.getByText("Not in Apty 4.x").waitFor();
    await card
      .getByText(
        "Apty 4.x has no reminders: the released 4.x player has none, so no check ran.",
      )
      .waitFor();
    await card
      .getByText("Close 4.x features, each NOT VERIFIED as the same feature:")
      .waitFor();
    assert.deepEqual(await card.getByRole("listitem").allTextContents(), [
      "workflow auto-trigger frequency",
      "recurring announcements",
    ]);
    await card
      .getByText(
        "If you mean a workflow that keeps coming back, ask: “the workflow 'Create a lead' keeps starting by itself”.",
      )
      .waitFor();
    assert.equal(await panel.getByTestId("intake-card").count(), 0);
    assert.equal(await panel.getByTestId("case-result").count(), 0);
    assert.doesNotMatch((await card.textContent()) ?? "", /✗/);
    // The intake settles the version and the page's user from the tenant's
    // and application's own files; no item, environment or user file is read.
    const read = content.served.slice(servedBefore).map((r) => r.path);
    assert.deepEqual(
      read.filter(
        (path) => path.includes(`/env-${ENV}/`) || path.includes("/users/"),
      ),
      [],
      JSON.stringify(read),
    );
    assert.equal(model.requests.length, modelBefore, "no model request");
    assert.equal(
      await copiedFromCopyOnlyMenu(panel, card),
      "Reminders in Apty 4.x\nApty 4.x has no reminders: the released 4.x player has none, so no check ran.",
    );
    await panel.close();
    await page.close();
  });

  // Push 4 parity: S-DAPTY is the widget's AI chat; player3.0 has none.
  // Owner P4-Q2: it is named as the widget's chat, never "no Ask Dapty".
  it("the widget's Ask Dapty chat: not in 4.x, no close feature claimed; no check, intake card, item read or model call", async () => {
    const page = await opener("/crm/app.html")();
    const panel = await openSidePanel(browser, model, page);
    const servedBefore = content.served.length;
    const modelBefore = model.requests.length;
    await sendChat(panel, "Dapty is not answering my user");
    const card = panel.getByRole("region", {
      name: "The widget's Ask Dapty chat in Apty 4.x",
    });
    await card.waitFor({ timeout: 45_000 });
    await card.getByText("Not in Apty 4.x").waitFor();
    await card
      .getByText(
        "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49), so no check ran.",
      )
      .waitFor();
    assert.doesNotMatch((await card.textContent()) ?? "", /no Ask Dapty/);
    assert.equal(await card.getByRole("listitem").count(), 0);
    assert.equal(await panel.getByTestId("intake-card").count(), 0);
    assert.equal(await panel.getByTestId("case-result").count(), 0);
    assert.doesNotMatch((await card.textContent()) ?? "", /✗|NOT VERIFIED/);
    const read = content.served.slice(servedBefore).map((r) => r.path);
    assert.deepEqual(
      read.filter(
        (path) => path.includes(`/env-${ENV}/`) || path.includes("/users/"),
      ),
      [],
      JSON.stringify(read),
    );
    assert.equal(model.requests.length, modelBefore, "no model request");
    assert.equal(
      await copiedFromCopyOnlyMenu(panel, card),
      "The widget's Ask Dapty chat in Apty 4.x\nThe released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49), so no check ran.",
    );
    await panel.close();
    await page.close();
  });
});

/** Owner P4-Q3: a card no check stands behind offers Copy answer alone, which copies its title and sentence. */
async function copiedFromCopyOnlyMenu(panel, card) {
  assert.equal(await card.getByTestId("kb-source-line").count(), 0);
  await card
    .getByRole("button", { name: "More actions for this answer" })
    .click();
  assert.deepEqual(await panel.getByRole("menuitem").allTextContents(), [
    "Copy answer",
  ]);
  await panel.keyboard.press("Escape");
  await panel.getByRole("menu").waitFor({ state: "detached" });
  return copiedAnswer(panel);
}

describe("owner C14: the flow walk, 4.x, Phase 3 symptoms", () => {
  for (const [symptom, message, title] of [
    [
      "S-ANNOUNCE",
      "the announcement 'Quarter close' isn't showing",
      "Why “Quarter close” may not be visible",
    ],
    // Owner C15 step 4: a 4.x checklist is the onboarding feature.
    [
      "S-CHECKLIST",
      "the checklist 'New starter' isn't showing",
      "Why the onboarding task “New starter” may not show or tick",
    ],
    [
      "S-KC",
      "the knowledge content 'Expense policy' isn't showing",
      "Why “Expense policy” may not be visible",
    ],
    [
      "S-LOCALE",
      "the workflow 'Create a lead' shows in English instead of French",
      "Why “Create a lead” may not show in the reader's language",
    ],
    [
      "S-ONBOARD",
      "the onboarding task 'New starter' doesn't show",
      "Why the onboarding task “New starter” may not show or tick",
    ],
    // S-DAPTY is not in 4.x (push 4 parity): "owner C15: …" above.
    ["S-LOGS", "any errors in the console?", "Errors and logs"],
    [
      "S-PAGE",
      "I can't select any elements in Studio",
      "Element selection on this page",
    ],
    [
      "S-SCRIPT",
      "our custom script is not running on the page",
      "Errors and logs",
    ],
    [
      "S-SAVE",
      "the workflow 'Create a lead' doesn't stay in saved workflows",
      "Why “Create a lead” may not stay in Saved",
    ],
    // S-REMIND is not in 4.x (owner C15 step 4): "owner C15: …" below.
    [
      "S-LINK",
      "the Apty link to the announcement 'Quarter close' doesn't open",
      "Why “Quarter close” may not open from its link",
    ],
  ]) {
    it(`${symptom}: message, intake, checklist, result, Ask Dapty, copy, Ask AI anyway, Re-check, reopen`, async () => {
      const { steps, run } = await walkCase(harness(), {
        open: opener("/crm/app.html"),
        userId: USER,
        message,
        title,
        version: "4.x",
        fromContent: [TENANT],
        ids: [TENANT, APP, ENV, USER],
      });
      content.overrides.clear();
      recordWalk(symptom, "4.x", steps);
      assert.deepEqual(
        Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
        [],
      );
      // Owner P4-Q1 (decision D-15): a clean console proves nothing.
      if (symptom === "S-LOGS") {
        assert.ok(
          run.rowIds.includes("4.x:LD4-D-15:console"),
          run.rowIds.join(" "),
        );
        assert.ok(
          run.rowsSeen.some((text) =>
            text.includes("A clean console proves nothing for the 4.x player"),
          ),
        );
      }
    });
  }
});

describe("owner C14: edge cases, 4.x", () => {
  /** An S-ANNOUNCE case with `setup` swapped in for its files. */
  const announceCase = async (setup) => {
    setup();
    try {
      return await runCase(harness(), {
        open: opener("/crm/app.html"),
        userId: USER,
        message: "the announcement 'Quarter close' isn't showing",
        title: ANNOUNCE_TITLE,
      });
    } finally {
      content.overrides.clear();
    }
  };
  /** No data, the reason in words (no failure code), and no model request. */
  const noDataSaying = (run, reason) => {
    assert.match(run.text, /Could not read Apty's data/);
    assert.match(run.text, reason);
    assert.doesNotMatch(run.text, /\b(?:too_large|unparsable)\b/);
    assert.equal(run.modelRequests, 0);
  };

  it("an empty announcement.json is no data, read as not JSON", async () => {
    const run = await announceCase(() =>
      content.overrides.set(`${env}/announcement.json`, ""),
    );
    noDataSaying(run, /announcement\.json failed \(The body is not JSON\.\)/);
  });

  it("an announcement.json over the 5 MB limit is not read, and says so", async () => {
    const run = await announceCase(() =>
      content.overrides.set(
        `${env}/announcement.json`,
        JSON.stringify([ANNOUNCEMENT, { pad: "x".repeat(5_100_000) }]),
      ),
    );
    noDataSaying(run, /The file is over 5000000 bytes, the limit for one file/);
  });

  it("a page no environment's URL matches says so, and never sends the SE to the Client", async () => {
    // 4.x keeps one `url` per environment, keyed by the environment's id.
    const appUrls = JSON.parse(routes()[`${tenant}/app-urls.json`]).map(
      (application) => ({
        ...application,
        environments: Object.fromEntries(
          Object.entries(application.environments).map(([id, e]) => [
            id,
            { ...e, url: "https://unmatched.invalid/*" },
          ]),
        ),
      }),
    );
    const run = await announceCase(() =>
      content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls)),
    );
    noDataSaying(
      run,
      /no environment's URL pattern in app-urls\.json matches this page, so nothing from Apty loads here/,
    );
    assert.match(run.text, /Fix what stopped the Agent reading Apty's files/);
    assert.doesNotMatch(run.text, /connection to the Apty Client/);
  });
});

describe("Phase 3, 4.x: each symptom and its decided cause", () => {
  it("S-ANNOUNCE: dismissed in this browser session (AN4-A4-08), only the ids read from sessionStorage; its template is not published (AN4-A4-14, the reused D-14)", async () => {
    const run = await phase3Case("/crm/dismissed.html", {
      message: "the announcement 'Quarter close' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assertIssue(run, "AN4-A4-08");
    assertIssue(run, "AN4-A4-14");
  });

  it("S-ANNOUNCE in Pulse-only mode with a flag published without its status: the reused D-16 (W4X-04) and D-41 (LD4-D-41)", async () => {
    const flags = JSON.parse(fixture("feature-flag.json"));
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      JSON.stringify({
        ...flags,
        pulse: { key: "Pulse", status: true },
        customTabOrder: { key: "customTabOrder" },
      }),
    );
    const data = JSON.parse(fixture("app-data.json"));
    content.overrides.set(
      `${app}/app-data.json`,
      JSON.stringify({
        ...data,
        pulseConfig: { isEnabled: true },
        environments: {
          ...data.environments,
          1: {
            ...data.environments["1"],
            enablePlayer: false,
            pulseConfig: { isEnabled: true },
          },
        },
      }),
    );
    const run = await phase3Case("/crm/app.html", {
      message: "the announcement 'Quarter close' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assertIssue(run, "W4X-04");
    assertIssue(run, "LD4-D-41");
    assert.match(run.text, /Pulse-only mode/);
  });

  it("owner A3: widgetSessionTracker published without a status is seen by D-41 on the device; its value goes nowhere", async () => {
    const marker = "tracker-e2e-zq8c";
    const flags = JSON.parse(fixture("feature-flag.json"));
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      JSON.stringify({
        ...flags,
        widgetSessionTracker: { key: "widgetSessionTracker", note: marker },
      }),
    );
    const modelBefore = model.requests.length;
    const run = await phase3Case("/crm/app.html", {
      message: "the announcement 'Quarter close' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assertIssue(run, "LD4-D-41");
    assert.match(run.text, /widgetSessionTracker has no status/);
    assert.ok(!run.text.includes(marker), "the flag's value on the card");
    assert.ok(
      !JSON.stringify(model.requests.slice(modelBefore)).includes(marker),
      "the flag's value sent to a model",
    );
  });

  it("S-ANNOUNCE: accepted, it is not shown again (AN4-A4-05), from the user's file read once", async () => {
    content.overrides.set(
      userPath,
      JSON.stringify({
        toolsCompletionProgress: {
          announcements: [{ id: 7001, completionTime: "2026-11-20T09:00:00Z" }],
        },
      }),
    );
    // This tenant's app-data.json sets no user identification, so the SE
    // names the user; the next case reads it from the page.
    const run = await phase3Case("/crm/app.html", {
      message: `the announcement 'Quarter close' isn't showing for user ID ${USER}`,
      title: ANNOUNCE_TITLE,
    });
    assertIssue(run, "AN4-A4-05");
    assert.equal(run.userReads, 1, "the user's file read once");
  });

  it("owner A2: the page's user, as the 4.x player identifies it (letznavId), is read without asking the SE", async () => {
    const data = JSON.parse(fixture("app-data.json"));
    content.overrides.set(
      `${app}/app-data.json`,
      JSON.stringify({ ...data, userIdentification: { type: "letznavId" } }),
    );
    content.overrides.set(
      userPath,
      JSON.stringify({
        toolsCompletionProgress: {
          announcements: [{ id: 7001, completionTime: "2026-11-20T09:00:00Z" }],
        },
      }),
    );
    const run = await phase3Case("/crm/letz.html", {
      message: "the announcement 'Quarter close' isn't showing",
      title: ANNOUNCE_TITLE,
      userId: undefined,
    });
    assert.equal(run.times.intake, undefined, "no intake: nothing to ask");
    assertIssue(run, "AN4-A4-05");
    assert.equal(run.userReads, 1, "the page's user's file read once");
    assert.equal(
      await storedUserKey(pageOrigin),
      JSON.stringify(USER),
      "the key is left as the page had it",
    );
  });

  /** The origin's apty-user-id after a case, read from a page that sets nothing. */
  async function storedUserKey(origin) {
    const page = await browser.context.newPage();
    try {
      await page.goto(`${origin}/blank.html`);
      return await page.evaluate(() => localStorage.getItem("apty-user-id"));
    } finally {
      await page.close();
    }
  }

  /** An injected 4.x page that identifies the user by letznavId, under /inj/. */
  async function injectedLetznavCase(path, options) {
    const appUrls = JSON.parse(fixture("app-urls.json"));
    appUrls[0].environments["1"].url = `${site.origin}/inj/*`;
    content.overrides.set(`${tenant}/app-urls.json`, JSON.stringify(appUrls));
    const data = JSON.parse(fixture("app-data.json"));
    content.overrides.set(
      `${app}/app-data.json`,
      JSON.stringify({ ...data, userIdentification: { type: "letznavId" } }),
    );
    content.overrides.set(
      userPath,
      JSON.stringify({
        toolsCompletionProgress: {
          announcements: [{ id: 7001, completionTime: "2026-11-20T09:00:00Z" }],
        },
      }),
    );
    return phase3Case(path, {
      open: async () => {
        const page = await browser.context.newPage();
        await page.goto(`${site.origin}${path}`);
        return page;
      },
      message: "the announcement 'Quarter close' isn't showing",
      title: ANNOUNCE_TITLE,
      ...options,
    });
  }

  it("owner A2, Injected mode: the player's own ID is the top page's apty-user-id, read without asking and never written", async () => {
    const run = await injectedLetznavCase("/inj/letz.html", {
      userId: undefined,
    });
    assert.equal(run.times.intake, undefined, "no intake: nothing to ask");
    assertIssue(run, "AN4-A4-05");
    assert.equal(run.userReads, 1, "the page's user's file read once");
    assert.equal(await storedUserKey(site.origin), JSON.stringify(USER));
  });

  it("owner A2, Injected mode: with no apty-user-id the SE is asked, and the Agent creates none", async () => {
    const run = await injectedLetznavCase("/inj/nobody.html", {});
    assert.notEqual(run.times.intake, undefined, "the SE is asked");
    assertIssue(run, "AN4-A4-05");
    assert.equal(
      await storedUserKey(site.origin),
      null,
      "the Agent never writes the player's key",
    );
  });

  // Owner push 3d: 4.x save for later is the widget's star (UH4).
  const SAVE = {
    message: "the workflow 'Create a lead' doesn't stay in saved workflows",
    title: "Why “Create a lead” may not stay in Saved",
  };
  const favouritesOn = () =>
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      JSON.stringify({
        ...JSON.parse(fixture("feature-flag.json")),
        clientFavoriteContent: { key: "ClientFavoriteContent", status: true },
      }),
    );

  it("S-SAVE: with the favourites flag off (its default) the widget has no star (UH4-U4-01), and no other save row runs", async () => {
    const run = await phase3Case("/crm/app.html", SAVE);
    assertIssue(run, "UH4-U4-01");
    assert.deepEqual(
      run.rowIds
        .filter((id) => id.includes(":UH4-"))
        .map((id) => id.split(":")[1]),
      ["UH4-U4-01"],
      seen(run),
    );
  });

  it("S-SAVE: with the flag on, a starred workflow missing from the user's file is a candidate failed save (UH4-U4-04), the file read once and never written", async () => {
    favouritesOn();
    content.overrides.set(
      userPath,
      JSON.stringify({ favorites: { workflows: [77], knowledgeCenter: [] } }),
    );
    const run = await phase3Case("/crm/app.html", SAVE);
    assert.ok(run.candidates.includes("UH4-U4-04"), seen(run));
    assert.ok(
      !run.issues
        .filter((id) => !run.candidates.includes(id))
        .includes("UH4-U4-04"),
    );
    assert.match(run.text, /the save failed silently/);
    assertRan(run, ["UH4-U4-01"]);
    assert.equal(run.userReads, 1, "the user's file read once");
  });

  it("S-SAVE: a workflow the user's file holds by id is saved (UH4-U4-04 passes)", async () => {
    favouritesOn();
    content.overrides.set(
      userPath,
      JSON.stringify({ favorites: { workflows: [18515] } }),
    );
    const run = await phase3Case("/crm/app.html", SAVE);
    assert.ok(
      rowsOf(run, "UH4-U4-04").some((text) => text.startsWith("Passed")),
      seen(run),
    );
    assert.ok(!run.candidates.includes("UH4-U4-04"), seen(run));
  });

  it("S-KC: hidden from the widget (KC4-K4-04); the reused D-29, D-30 and D-31 rows run", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the knowledge content 'Expense policy' isn't showing",
      title: "Why “Expense policy” may not be visible",
    });
    assertIssue(run, "KC4-K4-04");
    assertRan(run, ["KC4-D-29", "KC4-D-30", "KC4-D-31"]);
  });

  it("S-ONBOARD: an undeployed task is dropped (ON4-O4-05)", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the onboarding task 'New starter' doesn't show",
      title: "Why the onboarding task “New starter” may not show or tick",
    });
    assertIssue(run, "ON4-O4-05");
  });

  it("S-LOCALE: the picker does not list French (LO4-G4-05); with publishing off, the reused D-28, D-39 and G4-04 rows run", async () => {
    content.overrides.set(
      `${tenant}/feature-flag.json`,
      JSON.stringify({
        regExpUrl: { key: "RegExpURL", status: false },
        publishingSystem: { key: "PublishingSystem", status: false },
      }),
    );
    const run = await phase3Case("/crm/app.html", {
      message:
        "the workflow 'Create a lead' shows in English instead of French",
      title: "Why “Create a lead” may not show in the reader's language",
    });
    assertIssue(run, "LO4-G4-05");
    assertRan(run, ["LO4-D-28", "LO4-D-39", "LD4-G4-04"]);
  });

  it("S-LINK: an announcement link needs its external ID (AN4-A4-01, the reused D-32)", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the Apty link to the announcement 'Quarter close' doesn't open",
      title: "Why “Quarter close” may not open from its link",
    });
    assertIssue(run, "AN4-A4-01");
  });

  it("S-LINK: a knowledge content link needs its external ID (KC4-K4-07, the reused D-32)", async () => {
    const run = await phase3Case("/crm/app.html", {
      message:
        "the Apty link to the knowledge content 'Expense policy' doesn't open",
      title: "Why “Expense policy” may not open from its link",
    });
    assertIssue(run, "KC4-K4-07");
  });

  // Owner 3b-Q1: the name rule is the 4.x workflow check's; onboarding.json holds only "New starter".
  it("owner 3b-Q1: an onboarding task named in no row of onboarding.json is not published (ON4-D-42); “New starter” is", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the onboarding task 'Getting started' doesn't show",
      title: "Why the onboarding task “Getting started” may not show or tick",
    });
    assertIssue(run, "ON4-D-42");
    assert.match(
      run.text,
      /No onboarding task named “Getting started” is published in this environment/,
    );
    const onboarding = run.rowIds.filter((id) => id.includes(":ON4-"));
    assert.deepEqual(
      onboarding.map((id) => id.split(":")[1]),
      ["ON4-D-42"],
      seen(run),
    );
    const found = await phase3Case("/crm/app.html", {
      message: "the onboarding task 'New starter' doesn't show",
      title: "Why the onboarding task “New starter” may not show or tick",
    });
    assert.ok(
      !found.rowIds.some((id) => id.includes(":ON4-D-42")),
      seen(found),
    );
  });

  it("owner 3b-Q1: an announcement named in no row of announcement.json is not published (AN4-D-42)", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the announcement 'Getting started' isn't showing",
      title: "Why “Getting started” may not be visible",
    });
    assertIssue(run, "AN4-D-42");
    assert.match(
      run.text,
      /No announcement named “Getting started” is published in this environment/,
    );
  });

  // Owner C15 step 4: a 4.x checklist is the onboarding feature.
  it("S-CHECKLIST: the checklist case runs on 4.x, as onboarding", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the checklist 'Getting started' isn't showing",
      title: "Why the onboarding task “Getting started” may not show or tick",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });

  it("owner 3b-F3: choose Checklist on 4.x, then Re-check runs onboarding again with no question; the reopened chat keeps the version note", async () => {
    content.overrides.set(
      `${env}/onboarding.json`,
      JSON.stringify([{ ...TASK, name: { 1: "Sales workflow basics" } }]),
    );
    const title =
      "Why the onboarding task “Sales workflow basics” may not show or tick";
    const run = await runCase(harness(), {
      open: opener("/crm/app.html"),
      userId: USER,
      keep: true,
      kind: "Checklist",
      message: "the Sales workflow basics checklist isn't showing",
      title,
    });
    const { panel } = run;
    const note = "In Apty 4.x this is called onboarding.";
    try {
      assert.deepEqual(run.kindAsked.choices, ["Workflow", "Checklist"]);
      await run.card.getByText(note).waitFor();
      const intakes = await panel.getByTestId("intake-card").count();
      const cards = panel.getByRole("region", { name: title });
      const before = await cards.count();
      const modelBefore = model.requests.length;
      await run.card.getByRole("button", { name: "Re-check" }).click();
      const again = cards.nth(before);
      await again.getByTestId("case-result").waitFor({ timeout: 45_000 });
      assert.equal(
        await panel.getByTestId("intake-card").count(),
        intakes,
        "Re-check showed no kind question and no intake",
      );
      assert.equal(await panel.getByRole("radiogroup").count(), 1);
      assert.equal(model.requests.length, modelBefore);
      await again.getByText(note).waitFor();
      await assertChecklistAfterReload(run, /^the Sales workflow basics/);
      await panel.getByText(note).last().waitFor({ timeout: 10_000 });
    } finally {
      await panel.close().catch(() => {});
      await run.page.close().catch(() => {});
    }
  });

  it("S-SCRIPT: activities are off (AC4-D-36); a Custom user ID key is not readable in Extension mode (SCR-11, the reused D-38)", async () => {
    const data = JSON.parse(fixture("app-data.json"));
    content.overrides.set(
      `${app}/app-data.json`,
      JSON.stringify({
        ...data,
        userIdentification: { type: "Custom", value: "employeeId" },
      }),
    );
    const run = await phase3Case("/crm/app.html", {
      message: "our custom script is not running on the page",
      title: "Errors and logs",
    });
    assertRan(run, ["AC4-D-36", "SCR-11"]);
  });

  it("S-LOGS: errors and logs run as a case", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "any errors in the console?",
      title: "Errors and logs",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });

  it("S-LOGS: a message that names a cause is not followed by 'No issue found'", async () => {
    const run = await phase3Case("/crm/logs.html", {
      message: "any errors in the console?",
      title: "Errors and logs",
      keepOpen: true,
    });
    try {
      const card = run.panel.getByRole("region", { name: "Errors and logs" });
      console.log(
        (await run.panel.locator("body").innerText()).slice(2300, 5000),
      );
      await card.getByText("Cause found").first().waitFor();
      await card
        .getByText("The injected loader found no environment for this URL", {
          exact: false,
        })
        .first()
        .waitFor();
      assert.equal(
        await card.getByText("No issue found in Apty's data").count(),
        0,
      );
    } finally {
      await run.panel.close();
      await run.page.close();
    }
  });

  it("S-PAGE: element selection runs as a case", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "I can't select any elements in Studio",
      title: "Element selection on this page",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });
});

describe("Phase 3, 4.x: the union, A-10, the IDs, a how-to and Re-check", () => {
  it("'the popup keeps showing' runs the checks of what the name is: an announcement", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: "the 'Quarter close' popup keeps showing",
      title: "Why “Quarter close” may not be visible",
    });
    assert.ok(families(run).has("AN4"), seen(run));
    // It is published as an announcement, so "no flow has that name" is no cause.
    assert.ok(!run.issues.includes("FL4-F4-01"), seen(run));
    for (const file of ["announcement.json", "flow.json"]) {
      assert.ok(
        run.requests.some((r) => r.path === `${env}/${file}`),
        `${file} read to find what has the name`,
      );
    }
  });

  it("A-10: an announcement only in the second matching application's list is the cause, with that application's reads", async () => {
    const run = await phase3Case("/crm/two.html", {
      message: "the announcement 'Year end notice' isn't showing",
      title: "Why “Year end notice” may not be visible",
    });
    assertIssue(run, "CTX4-P4-06");
    assert.match(run.text, /so the announcement is never loaded here/);
    assert.equal(
      run.requests.filter(
        (r) => r.path === `${tenant}/app-${APP_Y}/env-1/announcement.json`,
      ).length,
      1,
    );
  });

  it("IDs given: all three in the message, so app-urls.json is not read and the page address is not checked", async () => {
    const run = await phase3Case("/crm/app.html", {
      message: `the announcement 'Quarter close' isn't showing, tenant ${TENANT} application ${APP} environment ${ENV}`,
      title: ANNOUNCE_TITLE,
      keepOpen: true,
    });
    try {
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
    const run = await phase3Case("/crm/app.html", {
      message: "the knowledge content 'Expense policy' isn't showing",
      title: "Why “Expense policy” may not be visible",
    });
    assert.equal(
      run.requests.filter((r) => r.path.endsWith("/app-urls.json")).length,
      1,
    );
  });

  it("a bare how-to about a Phase 3 item makes no content request", async () => {
    await assertBareHowTo(
      harness(),
      opener("/crm/app.html"),
      "How do I create an announcement?",
    );
  });

  it("Re-check: the knowledge content shown in the widget once published flips K4-04, the user's file at most once again", async () => {
    const path = `${env}/knowledge-content.json`;
    const title = "Why “Expense policy” may not be visible";
    const run = await runCase(harness(), {
      open: opener("/crm/app.html"),
      userId: USER,
      keep: true,
      message: "the knowledge content 'Expense policy' isn't showing",
      title,
    });
    try {
      assertCleanCase(run, { contentConfigs: CONTENT_CONFIGS, token: true });
      await assertUserFileAndSession(harness(), run, {
        userPath,
        markers: [SESSION_MARKER],
        keepOpen: true,
      });
      assertIssue(run, "KC4-K4-04");
    } catch (error) {
      await run.panel.close();
      await run.page.close();
      throw error;
    }
    const from = content.served.length;
    await assertFollowUpAndRecheck(harness(), run, {
      title,
      listPath: path,
      publish: (overrides) =>
        overrides.set(path, JSON.stringify([{ ...KC, hideInWidget: false }])),
      flipped: (text) => !/hideInWidget removes it from the widget/.test(text),
    });
    const again = content.served.slice(from);
    assert.ok(
      again.filter((r) => r.path === userPath).length <= 1,
      "the user's file at most once on Re-check",
    );
    assert.deepEqual(
      again.filter((r) => r.path.includes("/users/") && r.method !== "GET"),
      [],
    );
    assert.ok(!JSON.stringify(model.requests).includes(SESSION_MARKER));
  });
});

/*
 * Reused conditions on 4.x and the case that runs each one's row:
 * D-14: "S-ANNOUNCE: dismissed in this browser session…".
 * D-16, D-41: "S-ANNOUNCE in Pulse-only mode…".
 * D-29, D-30, D-31: "S-KC: …".
 * D-28, D-39, G4-04: "S-LOCALE: …".
 * D-32: both "S-LINK" cases (AN4-A4-01, KC4-K4-07).
 * D-38: "S-SCRIPT: …" (SCR-11).
 */
