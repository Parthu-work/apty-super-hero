/**
 * PR 2 items 5, 8 and 10, 5.x with no AI key: a hand-off that requests
 * nothing, the two-click picker, and a workflow asked about on a page that
 * is not where it starts.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { axeInBothThemes, describeViolations } from "./harness.mjs";
import { answerWithNoKey } from "./se-flow-kit.mjs";
import {
  RULES_PATH_5X,
  rulesWithEntry,
  startSite5x,
  TOUR_PATH_5X,
  tourWithEntry,
} from "./se-flow-wordings-kit.mjs";

let site;
before(async () => {
  site = await startSite5x();
});
after(() => site?.close());

describe("what plain text cannot settle, 5.x", () => {
  it("a topic the Agent does not check: why, what to collect, no request", async () => {
    const page = await site.open("/a.html");
    const answer = await answerWithNoKey(site, page, "PDF export fails");
    assert.equal(answer.end, "handoff", answer.text);
    assert.match(answer.text, /Collect this before you hand it over/);
    assert.match(answer.text, /No check ran/);
    assert.deepEqual(answer.requests, []);
    const violations = await axeInBothThemes(answer.panel);
    assert.deepEqual(violations, [], describeViolations(violations));
    await answer.handoff
      .getByRole("button", { name: "Check it anyway" })
      .click();
    await answer.picker.waitFor();
    await answer.panel.close();
    await page.close();
  });

  it("what a file holds is answered from the catalogue, with no request", async () => {
    const page = await site.open("/a.html");
    const answer = await answerWithNoKey(
      site,
      page,
      "what does the segment.json response mean",
    );
    assert.equal(answer.end, "lookup", answer.text);
    assert.ok(answer.text.includes("segment.json"), answer.text);
    assert.deepEqual(answer.requests, []);
    await answer.panel.close();
    await page.close();
  });

  it("a workflow with no name: asks which item, axe clean, and checks the one picked", async () => {
    const page = await site.open("/a.html");
    const answer = await answerWithNoKey(
      site,
      page,
      "a workflow is not visible in the widget",
      {
        pickItem: async (card) => {
          const violations = await axeInBothThemes(card.page());
          assert.deepEqual(violations, [], describeViolations(violations));
          await card.getByRole("button", { name: /^Take a tour/ }).click();
        },
      },
    );
    assert.equal(answer.end, "check", answer.text);
    assert.match(answer.title, /Take a tour/);
    await answer.panel.close();
    await page.close();
  });

  it("the kind, the problem and the item, each one click, start the picked check, axe clean", async () => {
    const page = await site.open("/a.html");
    const answer = await answerWithNoKey(
      site,
      page,
      "help, something is off here with apty",
      {
        press: async (picker) => {
          const violations = await axeInBothThemes(picker.page());
          assert.deepEqual(violations, [], describeViolations(violations));
          await picker
            .getByRole("button", { name: "A workflow", exact: true })
            .press("Enter");
          await picker.getByRole("button", { name: /skips/i }).press("Enter");
        },
        pickItem: (card) =>
          card.getByRole("button", { name: /^Take a tour/ }).press("Enter"),
      },
    );
    assert.equal(answer.end, "check", answer.text);
    assert.match(answer.title, /Take a tour/);
    await answer.panel.close();
    await page.close();
  });

  it("free text on page B reaches the start-page row and names step 3 (LC5-05)", async () => {
    const page = await site.open("/b.html");
    const answer = await answerWithNoKey(
      site,
      page,
      "take a tour does not start on this page",
      { userId: "u-1" },
    );
    assert.equal(answer.end, "check", answer.text);
    assert.match(answer.text, /starts at step 1.*this page.*step 3/s);
    await answer.panel.close();
    await page.close();
  });

  it("with step 3's entry rule false on page B, the entry rule is blamed", async () => {
    site.overrides.set(TOUR_PATH_5X, tourWithEntry());
    site.overrides.set(RULES_PATH_5X, rulesWithEntry());
    const page = await site.open("/b.html");
    try {
      const answer = await answerWithNoKey(
        site,
        page,
        "take a tour does not start on this page",
        { userId: "u-1" },
      );
      assert.match(answer.text, /entry rule "Panel users" is false here/);
      await answer.panel.close();
    } finally {
      site.overrides.clear();
      await page.close();
    }
  });
});
