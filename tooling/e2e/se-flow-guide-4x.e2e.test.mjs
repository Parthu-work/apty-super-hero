/**
 * PR 2 items 5, 8 and 10, 4.x with no AI key: a hand-off that requests
 * nothing, the two-click picker, and a workflow asked about on a page that
 * is not where it starts.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { axeInBothThemes, describeViolations } from "./harness.mjs";
import { answerWithNoKey } from "./se-flow-kit.mjs";
import { startSite4x } from "./se-flow-wordings-kit.mjs";

let site;
before(async () => {
  site = await startSite4x();
});
after(() => site?.close());

const checklistText = (panel) =>
  panel
    .getByTestId("case-checklist")
    .last()
    .evaluate((el) => el.textContent);

describe("what plain text cannot settle, 4.x", () => {
  it("a topic the Agent does not check: why, what to collect, no request", async () => {
    const page = await site.open("/a.html");
    const answer = await answerWithNoKey(site, page, "PDF export fails");
    assert.equal(answer.end, "handoff", answer.text);
    assert.match(answer.text, /Collect this before you hand it over/);
    assert.match(answer.text, /No check ran/);
    assert.deepEqual(answer.requests, []);
    await answer.panel.close();
    await page.close();
  });

  it("what a file holds is answered from the catalogue, with no request", async () => {
    const page = await site.open("/a.html");
    const answer = await answerWithNoKey(
      site,
      page,
      "what does the segments.json response mean",
    );
    assert.equal(answer.end, "lookup", answer.text);
    assert.ok(answer.text.includes("segments.json"), answer.text);
    assert.deepEqual(answer.requests, []);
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
          card.getByRole("button", { name: /^Create a lead/ }).press("Enter"),
      },
    );
    assert.equal(answer.end, "check", answer.text);
    assert.match(answer.title, /Create a lead/);
    await answer.panel.close();
    await page.close();
  });

  it("free text on page B reaches the start-page row and names step 3 (F4-88)", async () => {
    const page = await site.open("/b.html");
    const answer = await answerWithNoKey(
      site,
      page,
      "create a lead does not start on this page",
      { userId: "u-1" },
    );
    assert.equal(answer.end, "check", answer.text);
    assert.ok(answer.ruleIds.includes("FL4-F4-88"), answer.ruleIds.join());
    assert.match(await checklistText(answer.panel), /step 3/i);
    await answer.panel.close();
    await page.close();
  });
});
