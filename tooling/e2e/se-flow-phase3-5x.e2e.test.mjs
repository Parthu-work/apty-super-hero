/**
 * ALL-FEATURES Phase 3 step 5, 5.x: announcements, checklists, knowledge
 * content, the language, links, Saved, reminders, scripts, Ask Dapty, logs
 * and element selection as cases on a page where the player runs, the
 * Agent reading the published files itself. Each case makes the Phase 1
 * matrix's assertions (`assertCleanCase`), and the owner's Phase 3 ones
 * (`assertUserFileAndSession`): the user's file read with GET at most once
 * and never written, and the page's Later list (sessionStorage) on no card,
 * in no storage and in no model request. One case per Phase 3 symptom, one
 * per decided cause family (AN5, CL5, KC5, LO5, UH5), and each reused
 * condition's row (`REUSED`), or the line naming the case that covers it.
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
  assertChecklistAfterReload,
  assertCleanCase,
  assertFollowUpAndRecheck,
  assertUserFileAndSession,
  copiedAnswer,
  forgetChatsWith,
  keptRowRules,
  recordWalk,
  runCase,
  startContentHost,
  versionParity,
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
const USER = "user-0001";
const LATER_KEY = "apty_player_session_storage_later_announcements";
/** A synthetic id in the page's Later list: it must never leave the page. */
const LATER_MARKER = "later-marker-5x-7f3a";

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
const userPath = `${app}/users/${USER}.json`;
const [announcement] = JSON.parse(files["announcement.json"]);
const [checklist] = JSON.parse(files["checklist.json"]);
const [knowledgeContent] = JSON.parse(files["knowledge-content.json"]);
const workflows = JSON.parse(files["workflow.json"]);
const CREATE_A_LEAD = workflows[0].sourceId;
const POPUP = "0f000000-0000-7000-8000-0000000000a1";
const GONE = "0c000000-0000-7000-8000-000000000099";

/**
 * The fields the 5.x schema mirror requires of a published item. The
 * fixtures lack them, so the player would drop those rows (SCH-01).
 */
const published = (toolType, extra = {}) => ({
  themeId: null,
  order: null,
  publish: [],
  toolType,
  applicationId: APP,
  checkoutVersionId: null,
  checkoutVersionNumber: null,
  ...extra,
});
const ANNOUNCEMENT = {
  ...announcement,
  ...published("ANNOUNCEMENT", {
    recurrenceConfig: { summary: "", type: "NONE" },
  }),
  locales: announcement.locales.map((l) => ({
    ...l,
    contentJSON: { rows: [], x: 0, y: 0, width: 0, height: 0 },
  })),
};
const KNOWLEDGE_CONTENT = {
  ...knowledgeContent,
  ...published("KNOWLEDGE_CONTENT", {
    contentURL: "",
    description: null,
    altText: null,
  }),
};
const CHECKLIST = {
  ...checklist,
  ...published("CHECKLIST", { enableSuccessMessage: false }),
  items: [{ targetId: CREATE_A_LEAD, type: "WORKFLOW", order: 1 }],
};
const LAYOUT = {
  id: "09000000-0000-7000-8000-0000000000a1",
  sourceId: POPUP,
  name: "Quarter layout",
  isTemplate: false,
  templateName: null,
  createdAt: null,
  updatedAt: null,
  createdBy: "Content Author",
  updatedBy: "Content Author",
  definition: {
    footer: {
      dismiss: { id: "dismiss-1" },
      doneActionId: "done-1",
      customActions: [],
    },
  },
  locales: [{ locale: "fr", translations: {} }],
};

const LOCALE = (localeCode, extra = {}) => ({
  id: `1a000000-0000-7000-8000-0000000000${localeCode === "en" ? "01" : "02"}`,
  localeCode,
  name: localeCode,
  enabled: true,
  isDefault: localeCode === "en",
  rtl: false,
  ...extra,
});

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
    [`${app}/application-locales.json`]: JSON.stringify([LOCALE("en")]),
    [userPath]: "{}",
    ...Object.fromEntries(
      Object.entries(files).map(([name, text]) => [`${env}/${name}`, text]),
    ),
    [`${env}/announcement.json`]: JSON.stringify([ANNOUNCEMENT]),
    [`${env}/knowledge-content.json`]: JSON.stringify([KNOWLEDGE_CONTENT]),
    [`${env}/checklist.json`]: JSON.stringify([CHECKLIST]),
    [`${tenant}/app-${APP_Y}/env-${ENV_Y}/announcement.json`]: JSON.stringify([
      {
        ...ANNOUNCEMENT,
        id: "09000000-0000-7000-8000-0000000000f2",
        sourceId: "0b000000-0000-7000-8000-0000000000f2",
        applicationId: APP_Y,
        locales: ANNOUNCEMENT.locales.map((l) => ({
          ...l,
          name: "Year end notice",
        })),
      },
    ]),
  };
}

/** The page's own sessionStorage: the Later list, with the marker in it. */
const session = (later) =>
  `<script>sessionStorage.setItem(${JSON.stringify(LATER_KEY)}, ${JSON.stringify(JSON.stringify(later))});</script>`;

before(async () => {
  model = await startMockModel();
  content = await startContentHost(routes);
  const config = `<script>
window.__APTY_PLAYER_CONFIG__ = ${JSON.stringify({ contentURL: content.host.origin, tenantId: TENANT })};
</script>`;
  // A5-07: the player's open shadow root showing a knowledge content item
  // (`MediaPreview.tsx:223-249`, `media-locators.ts:26@3f3adba`).
  const dialog = `<div data-apty-root></div><script>
document.querySelector("[data-apty-root]").attachShadow({ mode: "open" }).innerHTML =
  '<div role="dialog"><div data-qa="studio-media-preview-sales-playbook"></div></div>';
</script>`;
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1>${session([LATER_MARKER])}${config}`,
    "/later.html": `<title>CRM</title><h1>Leads</h1>${session([announcement.sourceId, LATER_MARKER])}${config}`,
    "/dialog.html": `<title>CRM</title><h1>Leads</h1>${session([LATER_MARKER])}${dialog}${config}`,
    // C-8: two Apty widget hosts, as when two Client builds inject.
    "/two.html": `<title>CRM</title><h1>Leads</h1>${session([LATER_MARKER])}${config}`,
    "/two-widgets.html": `<title>CRM</title><h1>Leads</h1>${session([LATER_MARKER])}<apty-widget></apty-widget><apty-widget></apty-widget>${config}`,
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

const harness = () => ({
  browser,
  model,
  served: content.served,
  overrides: content.overrides,
  routes,
});
const opener = (path) => async () => {
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}${path}`);
  return page;
};

/**
 * One Phase 3 case: the Phase 1 checks, then the owner's Phase 3 checks.
 * Returns the run and how many times the user's file was read.
 */
async function phase3Case(path, { keepOpen = false, ...options }) {
  const run = await runCase(harness(), {
    open: opener(path),
    userId: USER,
    keep: true,
    ...options,
  });
  try {
    assertCleanCase(run, { contentConfigs: [`${tenant}/content-config.json`] });
  } catch (error) {
    await run.panel.close();
    await run.page.close();
    throw error;
  }
  const userReads = await assertUserFileAndSession(harness(), run, {
    userPath,
    markers: [LATER_MARKER],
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

const ANNOUNCE_TITLE = "Why “Quarter close reminder” may not be visible";

/** The rules a case's rows ran, by family prefix ("AN5-"). */
const families = (run) =>
  new Set(run.rowIds.map((id) => id.split(":")[1]?.split("-")[0]));

describe("owner C15: one feature, two names", () => {
  it("'onboarding' wording runs the 5.x checklist checks and says what 5.x calls it, with no workflow finding", async () => {
    const run = await runCase(harness(), {
      open: opener("/app.html"),
      userId: USER,
      keep: true,
      message: "the onboarding task 'Getting started' doesn't show",
      title: "Why “Getting started” may not be visible",
    });
    const note = "In Apty 5.x this is called checklists.";
    await run.card.getByText(note).waitFor();
    await versionParity(run, "5.x");
    assert.ok(
      run.rowIds.some((id) => id.split(":")[1]?.startsWith("CL5-")),
      JSON.stringify(run.rowIds),
    );
    assert.ok((await copiedAnswer(run.panel)).includes(note));
    assert.doesNotMatch(
      (await run.card.textContent()) ?? "",
      /No workflow|workflow “Getting started”/,
    );
    await run.panel.close();
    await run.page.close();
  });

  it("a workflow named 'Employee onboarding' runs the workflow checks, with no version note", async () => {
    content.overrides.set(
      `${env}/workflow.json`,
      JSON.stringify(
        workflows.map((w, i) =>
          i === 0 ? { ...w, name: "Employee onboarding" } : w,
        ),
      ),
    );
    const run = await runCase(harness(), {
      open: opener("/app.html"),
      userId: USER,
      keep: true,
      message: "the 'Employee onboarding' workflow doesn't start",
      title: "Why “Employee onboarding” may not open or start by itself",
    });
    content.overrides.clear();
    assert.equal(await run.card.getByText(/this is called/).count(), 0);
    assert.ok(
      !run.rowIds.some((id) => id.split(":")[1]?.startsWith("CL5-")),
      JSON.stringify(run.rowIds),
    );
    await run.panel.close();
    await run.page.close();
  });

  it("owner 3b: an unquoted name holding two kinds asks which kind first, then Checklist runs the checklist checks", async () => {
    content.overrides.set(
      `${env}/checklist.json`,
      JSON.stringify([{ ...CHECKLIST, name: "Sales workflow basics" }]),
    );
    const run = await runCase(harness(), {
      open: opener("/app.html"),
      userId: USER,
      keep: true,
      kind: "Checklist",
      message: "the Sales workflow basics checklist isn't showing",
      title: "Why “Sales workflow basics” may not be visible",
    });
    content.overrides.clear();
    assert.deepEqual(run.kindAsked.choices, ["Workflow", "Checklist"]);
    assert.deepEqual(
      run.kindAsked.readBefore,
      [],
      "nothing read before the choice",
    );
    assert.equal(run.kindAsked.modelBefore, 0);
    assert.ok(
      run.rowIds.some((id) => id.split(":")[1]?.startsWith("CL5-")),
      JSON.stringify(run.rowIds),
    );
    // The workflow route would add the auto-trigger rows and name "Sales".
    assert.ok(
      !run.rowIds.some((id) => id.split(":")[1]?.startsWith("AT5-")),
      JSON.stringify(run.rowIds),
    );
    assert.equal(await run.card.getByText(/this is called/).count(), 0);
    await run.panel.close();
    await run.page.close();
  });

  it("owner 3b-F3: under ask-first, choose Checklist, then Re-check runs the checklist checks again with no question and no intake; the reopened chat keeps them", async () => {
    content.overrides.set(
      `${env}/checklist.json`,
      JSON.stringify([{ ...CHECKLIST, name: "Sales workflow basics" }]),
    );
    await setTestPolicy(browser, {
      aptyContentOrigins: [content.host.origin],
      aptyAskFirst: true,
    });
    const title = "Why “Sales workflow basics” may not be visible";
    const message = "the Sales workflow basics checklist isn't showing";
    try {
      const run = await runCase(harness(), {
        open: opener("/app.html"),
        userId: USER,
        keep: true,
        kind: "Checklist",
        message,
        title,
      });
      const { panel } = run;
      assert.deepEqual(run.kindAsked.choices, ["Workflow", "Checklist"]);
      const intakes = await panel.getByTestId("intake-card").count();
      const cards = panel.getByRole("region", { name: title });
      const before = await cards.count();
      const modelBefore = harness().model.requests.length;
      await run.card.getByRole("button", { name: "Re-check" }).click();
      const again = cards.nth(before);
      await again.getByTestId("case-result").waitFor({ timeout: 45_000 });
      assert.equal(
        await panel.getByTestId("intake-card").count(),
        intakes,
        "Re-check showed no kind question and no intake",
      );
      assert.equal(await panel.getByRole("radiogroup").count(), 1);
      assert.equal(harness().model.requests.length, modelBefore);
      const rules = await keptRowRules(panel);
      assert.ok(
        rules.some((rule) => rule?.startsWith("CL5-")),
        JSON.stringify(rules),
      );
      assert.ok(
        !rules.some((rule) => rule?.startsWith("AT5-")),
        JSON.stringify(rules),
      );
      // The reopened rows match the Re-check's checklist, row for row.
      await assertChecklistAfterReload(run, /^the Sales workflow basics/);
      await panel.close();
      await run.page.close();
    } finally {
      content.overrides.clear();
      await setTestPolicy(browser, {
        aptyContentOrigins: [content.host.origin],
      });
    }
  });

  it("'checklist' wording runs the same checks with no note", async () => {
    const run = await runCase(harness(), {
      open: opener("/app.html"),
      userId: USER,
      keep: true,
      message: "the checklist 'Getting started' isn't showing",
      title: "Why “Getting started” may not be visible",
    });
    assert.ok(run.rowIds.some((id) => id.split(":")[1]?.startsWith("CL5-")));
    assert.equal(await run.card.getByText(/this is called/).count(), 0);
    await run.panel.close();
    await run.page.close();
  });
});

describe("owner C14: the flow walk, 5.x, Phase 3 symptoms", () => {
  for (const [symptom, message, title] of [
    [
      "S-ANNOUNCE",
      "the announcement 'Quarter close reminder' isn't showing",
      "Why “Quarter close reminder” may not be visible",
    ],
    [
      "S-CHECKLIST",
      "the checklist 'Getting started' isn't showing",
      "Why “Getting started” may not be visible",
    ],
    [
      "S-KC",
      "the knowledge content 'Sales playbook' isn't showing",
      "Why “Sales playbook” may not be visible",
    ],
    [
      "S-LOCALE",
      "the workflow 'Create a lead' shows in English instead of German",
      "Why “Create a lead” may not show in the reader's language",
    ],
    // Owner C15 step 4: 5.x onboarding is the checklist feature.
    [
      "S-ONBOARD",
      "the onboarding task 'Getting started' doesn't show",
      "Why “Getting started” may not be visible",
    ],
    ["S-DAPTY", "Dapty is not answering my user", "Ask Dapty chat check"],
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
    [
      "S-REMIND",
      "the reminder for 'Create a lead' never showed",
      "Why the reminder for “Create a lead” may not show",
    ],
    [
      "S-LINK",
      "the Apty link to the announcement 'Quarter close reminder' doesn't open",
      "Why “Quarter close reminder” may not open from its link",
    ],
  ]) {
    it(`${symptom}: message, intake, checklist, result, Ask Dapty, copy, Ask AI anyway, Re-check, reopen`, async () => {
      const { steps, run } = await walkCase(harness(), {
        open: opener("/app.html"),
        userId: USER,
        message,
        title,
        version: "5.x",
        fromContent: [TENANT],
        ids: [TENANT, APP, ENV, USER],
      });
      content.overrides.clear();
      recordWalk(symptom, "5.x", steps);
      assert.deepEqual(
        Object.entries(steps).filter(([, v]) => !v.startsWith("✓")),
        [],
      );
      // Owner P4-Q1 (decision D-15): a clean console proves nothing.
      if (symptom === "S-LOGS") {
        assert.ok(
          run.rowIds.includes("5.x:LD5-W5-06:init"),
          run.rowIds.join(" "),
        );
        assert.ok(
          run.rowsSeen.some((text) =>
            text.includes(
              "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started",
            ),
          ),
        );
      }
    });
  }
});

describe("Phase 3, 5.x: each symptom and its decided cause", () => {
  it("S-ANNOUNCE: Later in this tab hides it (AN5-A5-04), read from sessionStorage and never kept", async () => {
    const run = await phase3Case("/later.html", {
      message: "the announcement 'Quarter close reminder' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assertIssue(run, "AN5-A5-04");
    // Reused W5-07 (G5-12): the load group's language gate.
    assertRan(run, ["LD5-03"]);
  });

  it("S-ANNOUNCE: a one-time announcement the user dismissed never shows again (AN5-A5-05), from the user's file read once; its layout has no English text (the reused P5-01)", async () => {
    content.overrides.set(
      `${env}/announcement.json`,
      JSON.stringify([{ ...ANNOUNCEMENT, popupSourceId: POPUP }]),
    );
    content.overrides.set(`${env}/popup.json`, JSON.stringify([LAYOUT]));
    content.overrides.set(
      userPath,
      JSON.stringify({
        toolsCompletionProgress: {
          announcements: [
            {
              id: announcement.sourceId,
              actionID: "dismiss-1",
              completionTime: "2026-11-20T09:00:00.000Z",
            },
          ],
        },
      }),
    );
    const run = await phase3Case("/app.html", {
      message: "the announcement 'Quarter close reminder' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assertIssue(run, "AN5-A5-05");
    assertIssue(run, "AN5-P5-01");
    assert.equal(run.userReads, 1, "the user's file read once");
    assert.match(run.text, /2026-11-20/);
  });

  it("S-ANNOUNCE: knowledge content open in the player's shadow root is a candidate (AN5-A5-07), never a cause", async () => {
    const run = await phase3Case("/dialog.html", {
      message: "the announcement 'Quarter close reminder' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assert.ok(run.candidates.includes("AN5-A5-07"), seen(run));
    assert.match(run.text, /knowledge content from Apty/);
  });

  it("S-ANNOUNCE: a named announcement the player drops is named by the schema row (SCH-01), not reported as fine", async () => {
    content.overrides.set(
      `${env}/announcement.json`,
      files["announcement.json"],
    );
    const run = await phase3Case("/app.html", {
      message: "the announcement 'Quarter close reminder' isn't showing",
      title: ANNOUNCE_TITLE,
    });
    assert.match(
      run.text,
      /Dropped by the player: announcement “Quarter close reminder” has themeId missing/,
    );
  });

  it("S-KC on a page with two Apty widgets, published after the page loaded: the reused C-8 and C-5 rows (LD5-C-8, LD5-C-5)", async () => {
    content.overrides.set(
      `${tenant}/content-config.json`,
      JSON.stringify({
        [`app-${APP}`]: {
          [`env-${ENV}`]: { "knowledge-content.json": Date.now() + 3_600_000 },
        },
      }),
    );
    const run = await phase3Case("/two-widgets.html", {
      message: "the knowledge content 'Sales playbook' isn't showing",
      title: "Why “Sales playbook” may not be visible",
    });
    assertIssue(run, "LD5-C-8");
    assertIssue(run, "LD5-C-5");
  });

  it("S-CHECKLIST: an item whose workflow is not published is left out (CL5-W5-72, the reused W5-72 / C5-02 / C5-03)", async () => {
    content.overrides.set(
      `${env}/checklist.json`,
      JSON.stringify([
        {
          ...CHECKLIST,
          items: [
            { targetId: CREATE_A_LEAD, type: "WORKFLOW", order: 1 },
            { targetId: GONE, type: "WORKFLOW", order: 2 },
          ],
        },
      ]),
    );
    const run = await phase3Case("/app.html", {
      message: "the checklist 'Getting started' isn't showing",
      title: "Why “Getting started” may not be visible",
    });
    assertIssue(run, "CL5-W5-72");
    assert.match(run.text, /1 of 2/);
  });

  it("S-KC: hidden from the widget (KC5-K5-04, the reused W5-19); labels leave it in the main list (WL5-K5-07, the reused K5-07)", async () => {
    const run = await phase3Case("/app.html", {
      message: "the knowledge content 'Sales playbook' isn't showing",
      title: "Why “Sales playbook” may not be visible",
    });
    assertIssue(run, "KC5-K5-04");
    assertRan(run, ["WL5-K5-07"]);
  });

  it("S-LOCALE: the workflow has no German text, so it shows in English (LO5-G5-14)", async () => {
    content.overrides.set(
      `${app}/application-locales.json`,
      JSON.stringify([LOCALE("de", { isDefault: true }), LOCALE("en")]),
    );
    const run = await phase3Case("/app.html", {
      message:
        "the workflow 'Create a lead' shows in English instead of German",
      title: "Why “Create a lead” may not show in the reader's language",
    });
    assertIssue(run, "LO5-G5-14");
    assertRan(run, ["LO5-G5-13"]);
  });

  it("S-LINK: an announcement with no text and no layout is dropped even from its link (AN5-A5-08)", async () => {
    content.overrides.set(
      `${env}/announcement.json`,
      JSON.stringify([{ ...ANNOUNCEMENT, locales: [] }]),
    );
    const run = await phase3Case("/app.html", {
      message:
        "the Apty link to the announcement 'Quarter close reminder' doesn't open",
      title: "Why “Quarter close reminder” may not open from its link",
    });
    assertIssue(run, "AN5-A5-08");
  });

  it("S-SAVE: a saved workflow missing from the user's file is a candidate failed save (UH5-C-3, the reused C-3 / C-12); the reused C-2 and C-4 run", async () => {
    content.overrides.set(
      userPath,
      JSON.stringify({ favorites: { workflows: [] } }),
    );
    // Reused C-1: a value players before 5.2.2 reject, on another workflow.
    content.overrides.set(
      `${env}/workflow.json`,
      JSON.stringify(
        workflows.map((w, i) =>
          i === 2 ? { ...w, autoTriggerFrequency: "EVERY_TIME" } : w,
        ),
      ),
    );
    const run = await phase3Case("/app.html", {
      message: "the workflow 'Create a lead' doesn't stay in saved workflows",
      title: "Why “Create a lead” may not stay in Saved",
    });
    assert.ok(run.candidates.includes("UH5-C-3"), seen(run));
    assertRan(run, ["UH5-C-2", "UH5-C-4", "LD5-C-1"]);
    assert.equal(run.userReads, 1, "the user's file read once");
  });

  it("S-REMIND: a reminder already done never fires (UH5-C-11)", async () => {
    content.overrides.set(
      userPath,
      JSON.stringify({
        reminders: [
          {
            id: "r1",
            name: "Create a lead",
            dateTime: "2026-11-01T09:00:00.000Z",
            completed: true,
          },
        ],
      }),
    );
    const run = await phase3Case("/app.html", {
      message: "the reminder for 'Create a lead' never showed",
      title: "Why the reminder for “Create a lead” may not show",
    });
    assertIssue(run, "UH5-C-11");
    assert.equal(run.userReads, 1, "the user's file read once");
  });

  it("S-SCRIPT: the scripts case runs as a case", async () => {
    const run = await phase3Case("/app.html", {
      message: "our custom script is not running on the page",
      title: "Errors and logs",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });

  it("S-DAPTY: the Ask Dapty check runs as a case", async () => {
    const run = await phase3Case("/app.html", {
      message: "Dapty is not answering my user",
      title: "Ask Dapty chat check",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });

  it("S-LOGS: errors and logs run as a case", async () => {
    const run = await phase3Case("/app.html", {
      message: "any errors in the console?",
      title: "Errors and logs",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });

  it("S-PAGE: element selection runs as a case", async () => {
    const run = await phase3Case("/app.html", {
      message: "I can't select any elements in Studio",
      title: "Element selection on this page",
    });
    assert.ok(run.rowIds.length > 0, "the case's rows showed");
  });
});

describe("Phase 3, 5.x: the union, A-10, the IDs, a how-to and Re-check", () => {
  it("the union: 'the popup keeps showing' runs the announcement and the auto-start rows", async () => {
    const run = await phase3Case("/app.html", {
      message: "the 'Quarter close reminder' popup keeps showing",
      // The workflow titles come first (Phase 3 step 4, the titles).
      title: "Why “Quarter close reminder” may not start by itself",
    });
    const shown = families(run);
    assert.ok(shown.has("AN5") && shown.has("AT5"), seen(run));
    for (const file of ["announcement.json", "workflow.json"]) {
      assert.ok(
        run.requests.some((r) => r.path === `${env}/${file}`),
        `${file} read for the union`,
      );
    }
  });

  it("A-10: an announcement only in the second matching application's list is the cause, with one extra request", async () => {
    const run = await phase3Case("/two.html", {
      message: "the announcement 'Year end notice' isn't showing",
      title: "Why “Year end notice” may not be visible",
    });
    assertIssue(run, "CTX5-W5-03");
    assert.match(run.text, /so the announcement is never loaded here/);
    assert.equal(
      run.requests.filter((r) =>
        r.path.endsWith(`/app-${APP_Y}/env-${ENV_Y}/announcement.json`),
      ).length,
      1,
    );
  });

  it("IDs given: all three in the message, so app-urls.json is not read and the page address is not checked", async () => {
    const run = await phase3Case("/app.html", {
      message: `the announcement 'Quarter close reminder' isn't showing, tenant ${TENANT} application ${APP} environment ${ENV}`,
      title: ANNOUNCE_TITLE,
      keepOpen: true,
    });
    try {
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
    } finally {
      // The SE typed the tenant; a later "not stored" check is for content read.
      await forgetChatsWith(run.panel, TENANT);
      await run.panel.close();
      await run.page.close();
    }
  });

  it("IDs found on the page: app-urls.json is read once", async () => {
    const run = await phase3Case("/app.html", {
      message: "the knowledge content 'Sales playbook' isn't showing",
      title: "Why “Sales playbook” may not be visible",
    });
    assert.equal(
      run.requests.filter((r) => r.path.endsWith("/app-urls.json")).length,
      1,
    );
  });

  it("a bare how-to about a Phase 3 item makes no content request", async () => {
    await assertBareHowTo(
      harness(),
      opener("/app.html"),
      "How do I create an announcement?",
    );
  });

  it("Re-check: the knowledge content shown in the widget once published flips K5-04, the user's file at most once again", async () => {
    const path = `${env}/knowledge-content.json`;
    const title = "Why “Sales playbook” may not be visible";
    const run = await runCase(harness(), {
      open: opener("/app.html"),
      userId: USER,
      keep: true,
      message: "the knowledge content 'Sales playbook' isn't showing",
      title,
    });
    try {
      assertCleanCase(run, {
        contentConfigs: [`${tenant}/content-config.json`],
      });
      await assertUserFileAndSession(harness(), run, {
        userPath,
        markers: [LATER_MARKER],
        keepOpen: true,
      });
      assertIssue(run, "KC5-K5-04");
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
        overrides.set(
          path,
          JSON.stringify([{ ...KNOWLEDGE_CONTENT, hideFromWidget: false }]),
        ),
      flipped: (text) => !/It is set to hide from the widget/.test(text),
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
    assert.ok(!JSON.stringify(model.requests).includes(LATER_MARKER));
  });
});

describe("owner C14: edge cases, 5.x", () => {
  /** An S-ANNOUNCE case with `setup` swapped in for its files. */
  const announceCase = async (setup) => {
    setup();
    try {
      return await runCase(harness(), {
        open: opener("/app.html"),
        userId: USER,
        message: "the announcement 'Quarter close reminder' isn't showing",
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
    const appUrls = JSON.parse(routes()[`${tenant}/app-urls.json`]).map(
      (application) => ({
        ...application,
        environments: application.environments.map((e) => ({
          ...e,
          urls: ["https://unmatched.invalid/"],
        })),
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

/*
 * Reused conditions on 5.x and the case that runs each one's row:
 * W5-07 (G5-12): "S-ANNOUNCE: Later in this tab…" (LD5-03).
 * C-8, C-5: "S-KC on a page with two Apty widgets…".
 * C-1: "S-SAVE: …" (LD5-C-1, "?" with the player's release unknown).
 * C-9: covered by load-5x.test.ts "C-9: the widget without window-script":
 *   these pages run the player in Injected mode with no Client, which needs
 *   no window-script, so no E2E page here can show it; S-ANNOUNCE, S-CHECKLIST
 *   and S-KC run the same load group (content-not-visible.ts:1007).
 * P5-01: "S-ANNOUNCE: a one-time announcement the user dismissed…".
 * W5-72 (C5-02, C5-03): "S-CHECKLIST: …".
 * W5-19, K5-07: "S-KC: …".
 * C-2, C-3 (C-12), C-4: "S-SAVE: …"; C-3 also in "S-REMIND: …" by its row.
 */
