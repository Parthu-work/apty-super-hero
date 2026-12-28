/**
 * ALL-FEATURES Phase 4 step 4, on the synthetic 5.x tenant: the case cards
 * in the real side panel. The intake, the live checklist and the result
 * pass axe in light and dark; the whole case runs from the keyboard (the
 * intake's Run checks, the verdict's details, "Was this right?", the
 * not-checked list, Re-check and, with ask-first on, its intake again);
 * every control the SE uses has a name; and a
 * very long item name wraps inside the card instead of widening the panel.
 * The unit tests run axe on each card in every state (jsdom, no contrast);
 * this file adds the real styles, both themes and the keyboard.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { PLAYER_STRINGS } from "../golden/player-strings.mjs";
import {
  axeInBothThemes,
  describeViolations,
  launchBrowser,
  openSidePanel,
  ROOT,
  sendChat,
  startMockModel,
  startPageServer,
} from "./harness.mjs";
import { ensurePolicyBuild, setTestPolicy } from "./policy-build.mjs";
import { runCase, startContentHost, until } from "./se-flow-kit.mjs";

const FIXTURES = join(
  ROOT,
  "packages/browser-runtime/src/apty/diagnosis/fixtures/content-5x",
);
const TENANT = "0f000000-0000-7000-8000-000000000000";
const APP = "0a000000-0000-7000-8000-000000000001";
const ENV = "0e000000-0000-7000-8000-000000000002";
const MESSAGE = "My tooltip 'Lead source help' isn't showing";
const TITLE = "Why “Lead source help” may not be visible";
// One unbroken word, as long as a quoted name the router takes (router.ts QUOTED: 80).
const LONG = "Leadsourcehelp".repeat(6).slice(0, 80);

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
  return {
    [`${tenant}/content-config.json`]: "{}",
    [`${tenant}/app-urls.json`]: JSON.stringify(appUrls),
    [`${app}/app-data.json`]: files["app-data.json"],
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
  site = await startPageServer({
    "/app.html": `<title>CRM</title><h1>Leads</h1>${config}`,
  });
  browser = await launchBrowser({ extensionDir: ensurePolicyBuild() });
});

after(async () => {
  await browser?.close();
  model?.close();
  site?.close();
  content?.host.close();
});

async function panelOnApp() {
  const page = await browser.context.newPage();
  await page.goto(`${site.origin}/app.html`);
  const panel = await openSidePanel(browser, model, page);
  return { page, panel };
}

const isFocused = (locator) =>
  locator.evaluate((el) => el === document.activeElement);

/** Moves focus back from the composer with Shift+Tab until `target` has it. */
async function shiftTabTo(panel, target, what) {
  for (let i = 0; i < 120; i++) {
    if (await isFocused(target)) return;
    await panel.keyboard.press("Shift+Tab");
  }
  assert.fail(`${what} is not reachable with the keyboard`);
}

/** Moves focus forward with Tab until `target` has it. */
async function tabTo(panel, target, what) {
  for (let i = 0; i < 60; i++) {
    if (await isFocused(target)) return;
    await panel.keyboard.press("Tab");
  }
  assert.fail(`${what} is not reachable with the keyboard`);
}

/** Every form control and button inside `scope` with no accessible name. */
async function unnamedControls(scope) {
  return scope
    .locator("input, select, textarea, button, summary")
    .evaluateAll((els) =>
      els
        .filter((el) => {
          const labelled =
            el.getAttribute("aria-label") ||
            el.getAttribute("aria-labelledby") ||
            (el.labels && el.labels.length > 0);
          return !labelled && !(el.textContent ?? "").trim();
        })
        .map((el) => el.outerHTML.slice(0, 120)),
    );
}

describe("Phase 4 step 4, 5.x: the case cards by keyboard and screen reader", () => {
  it("the live checklist passes axe in both themes, names its list, and closing the panel drops the held read", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
    const held = `${env}/tooltip.json`;
    content.stalls.add(held);
    const heldBefore = content.held.length;
    try {
      const { page, panel } = await panelOnApp();
      await sendChat(panel, MESSAGE);
      const list = panel.getByTestId("checklist-progress");
      await list
        .locator("li[data-row-id]")
        .first()
        .waitFor({ timeout: 30_000 });
      await until(() => content.held.length > heldBefore, 10_000, "the read");
      assert.equal(
        (await list.getByRole("list").count()) >= 1,
        true,
        "the rows are a list",
      );
      assert.ok(
        await list.getByRole("list").first().getAttribute("aria-label"),
        "the list has a name",
      );
      assert.ok(
        (await list.locator('[aria-live], [role="status"]').count()) >= 1,
        "the summary is announced",
      );
      const violations = await axeInBothThemes(panel);
      assert.deepEqual(violations, [], describeViolations(violations));
      await panel.close();
      await page.close();
      const entry = content.held[heldBefore];
      await until(() => entry.closed, 10_000, "the held read to be dropped");
    } finally {
      content.stalls.delete(held);
    }
  });

  it("from the intake to Re-check by keyboard only, every control named, axe clean on the intake and the result", async () => {
    await setTestPolicy(browser, {
      aptyContentOrigins: [content.host.origin],
      aptyAskFirst: true,
    });
    const { page, panel } = await panelOnApp();
    try {
      await sendChat(panel, MESSAGE);
      const intake = panel.getByTestId("intake-card");
      await intake.waitFor({ timeout: 30_000 });
      assert.deepEqual(await unnamedControls(intake), []);
      let violations = await axeInBothThemes(panel);
      assert.deepEqual(violations, [], describeViolations(violations));

      const runChecks = intake.getByRole("button", { name: "Run checks" });
      await shiftTabTo(panel, runChecks, "Run checks");
      await panel.keyboard.press("Enter");

      const card = panel.getByRole("region", { name: TITLE });
      await card.waitFor({ timeout: 45_000 });
      const result = card.getByTestId("case-result");
      await result.waitFor({ timeout: 45_000 });
      const summary = card
        .getByTestId("verdict-details")
        .first()
        .locator(":scope > summary");
      await shiftTabTo(panel, summary, "the verdict's details");
      if (
        !(await card
          .getByTestId("verdict-details")
          .first()
          .evaluate((d) => d.open))
      ) {
        await panel.keyboard.press("Enter");
      }
      await until(
        () =>
          card
            .getByTestId("verdict-details")
            .first()
            .evaluate((d) => d.open),
        5_000,
        "the details to open",
      );

      const mark = result
        .locator('li[data-rule-id="TP5-T5-04"]')
        .getByRole("group", { name: "Was this right?" });
      const no = mark.getByRole("button", { name: "No" });
      await tabTo(panel, no, "the mark's No");
      await panel.keyboard.press("Enter");
      await result
        .locator('li[data-rule-id="TP5-T5-04"]')
        .getByRole("status")
        .getByText(/^Marked wrong\./)
        .waitFor({ timeout: 10_000 });
      assert.equal(await no.getAttribute("aria-pressed"), "true");

      const notChecked = result.locator("details > summary");
      if (await notChecked.count()) {
        await tabTo(panel, notChecked, "Not checked");
        await panel.keyboard.press("Enter");
        assert.equal(
          await result.locator("details").evaluate((d) => d.open),
          true,
        );
      }
      assert.deepEqual(await unnamedControls(card), []);
      violations = await axeInBothThemes(panel);
      assert.deepEqual(violations, [], describeViolations(violations));

      const recheck = result.getByRole("button", { name: "Re-check" });
      await tabTo(panel, recheck, "Re-check");
      await panel.keyboard.press("Enter");
      // Owner A6: Re-check under ask-first reuses the confirmed IDs, so no
      // second intake card; the checks read fresh and the result follows.
      await panel
        .getByRole("region", { name: TITLE })
        .nth(1)
        .getByTestId("case-result")
        .waitFor({ timeout: 45_000 })
        .catch(async (error) => {
          const shown = await panel
            .getByRole("region")
            .evaluateAll((r) => r.map((x) => x.getAttribute("aria-label")));
          const intakes = await panel.getByTestId("intake-card").count();
          throw new Error(
            `${error.message}\ncards: ${JSON.stringify(shown)}; intakes: ${intakes}`,
          );
        });
      assert.equal(await panel.getByTestId("intake-card").count(), 1);
      assert.equal(model.requests.length, 0, "no model request");
      assert.deepEqual(panel.consoleErrors, []);
    } finally {
      await panel.close();
      await page.close();
    }
  });

  it("the questions and cards that end a message with no result: by keyboard, named, axe clean", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
    const { page, panel } = await panelOnApp();
    const clean = async (card) => {
      assert.deepEqual(await unnamedControls(card), []);
      const violations = await axeInBothThemes(panel);
      assert.deepEqual(violations, [], describeViolations(violations));
    };
    try {
      await sendChat(panel, "a workflow does not start");
      const which = panel.getByTestId("which-item");
      const run = panel.getByRole("button", { name: "Run checks" });
      await run.waitFor({ timeout: 30_000 });
      const user = panel.getByLabel(/User ID/);
      await shiftTabTo(panel, user, "the user ID");
      await panel.keyboard.type("u-1");
      await tabTo(panel, run, "Run checks");
      await panel.keyboard.press("Enter");
      await which.waitFor({ timeout: 30_000 });
      await clean(which);
      const search = which.getByRole("searchbox");
      await shiftTabTo(panel, search, "the search");
      await panel.keyboard.type("create a lead");
      const pick = which.getByRole("group").getByRole("button").first();
      await tabTo(panel, pick, "the item");
      const name = await pick.textContent();
      assert.match(name, /create a lead/i);
      await panel.keyboard.press("Enter");
      await panel
        .getByRole("region", { name: new RegExp(`“${name}”`) })
        .getByTestId("case-result")
        .waitFor({ timeout: 45_000 });

      await sendChat(
        panel,
        "the usage numbers do not match our own count, and the widget is not showing",
      );
      const beside = panel.getByTestId("also-handoff").last();
      await beside.waitFor({ timeout: 45_000 });
      const topic = beside.locator("summary");
      await shiftTabTo(panel, topic, "the topic not checked here");
      await panel.keyboard.press("Enter");
      assert.equal(await beside.evaluate((d) => d.open), true);
      await clean(beside);

      await sendChat(panel, "who deleted our launcher last week");
      const handoff = panel.getByTestId("handoff-card").last();
      await handoff.waitFor({ timeout: 30_000 });
      await clean(handoff);
      const anyway = handoff.getByRole("button", { name: "Check it anyway" });
      await shiftTabTo(panel, anyway, "Check it anyway");
      assert.equal(model.requests.length, 0, "no model request");
    } finally {
      await panel.close();
      await page.close();
    }
  });

  it("a second problem in the message is asked with a key press", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
    const { page, panel } = await panelOnApp();
    try {
      await sendChat(
        panel,
        "the 'Lead source help' tooltip isn't showing. Also the 'Start: Create a lead' launcher does nothing.",
      );
      const other = panel.getByRole("region", {
        name: /also reports this/,
      });
      await other.waitFor({ timeout: 45_000 });
      const violations = await axeInBothThemes(panel);
      assert.deepEqual(violations, [], describeViolations(violations));
      const ask = other.getByRole("button");
      // Off while the first answer runs.
      await until(() => ask.isEnabled(), 45_000, "the first answer");
      await shiftTabTo(panel, ask, "the other problem");
      await panel.keyboard.press("Enter");
      await panel
        .getByRole("region", {
          name: /“(?:Start: Create a lead|Lead source help)”/,
        })
        .nth(1)
        .waitFor({ timeout: 45_000 });
      assert.equal(model.requests.length, 0, "no model request");
    } finally {
      await panel.close();
      await page.close();
    }
  });

  it("an 80-character unbroken item name wraps inside the card: the panel never scrolls sideways", async () => {
    await setTestPolicy(browser, { aptyContentOrigins: [content.host.origin] });
    const tooltips = JSON.parse(files["tooltip.json"]);
    const path = `${env}/tooltip.json`;
    content.overrides.set(
      path,
      JSON.stringify(
        tooltips.map((t) =>
          t.name === "Lead source help" ? { ...t, name: LONG } : t,
        ),
      ),
    );
    try {
      const run = await runCase(
        { browser, model, served: content.served },
        {
          open: async () => {
            const page = await browser.context.newPage();
            await page.goto(`${site.origin}/app.html`);
            return page;
          },
          message: `My tooltip '${LONG}' isn't showing`,
          title: `Why “${LONG}” may not be visible`,
          keep: true,
        },
      );
      try {
        assert.ok(run.text.includes(LONG), "the name is shown whole");
        // The narrowest Chrome side panel; the panel page opens as a full tab.
        await run.panel.setViewportSize({ width: 320, height: 720 });
        assert.equal(
          await run.panel.evaluate(
            () =>
              document.scrollingElement.scrollWidth -
              document.scrollingElement.clientWidth,
          ),
          0,
          "no sideways scroll in the panel",
        );
        // A clipped line still has its full box, so text past the card's
        // edge is found even where an ancestor hides the overflow.
        const spilled = await run.card.evaluate((card) => {
          const edge = card.getBoundingClientRect().right + 1;
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          const out = [];
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            if (
              Array.from(range.getClientRects()).some((r) => r.right > edge)
            ) {
              out.push(n.textContent.slice(0, 40));
            }
          }
          return out;
        });
        assert.deepEqual(spilled, [], "no text runs past the card's edge");
        const card = await run.card.boundingBox();
        const viewport = run.panel.viewportSize();
        assert.ok(
          card && viewport && card.x + card.width <= viewport.width + 1,
          "the card fits the panel",
        );
        const violations = await axeInBothThemes(run.panel);
        assert.deepEqual(violations, [], describeViolations(violations));
      } finally {
        await run.panel.close();
        await run.page.close();
      }
    } finally {
      content.overrides.delete(path);
    }
  });
});
