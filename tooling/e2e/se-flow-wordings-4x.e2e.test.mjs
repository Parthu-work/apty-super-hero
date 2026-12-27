/**
 * PR 2 item 8, 4.x: each new route from a plain sentence, with no AI key,
 * ends on the right check of the right item and asks no model.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { answerWithNoKey } from "./se-flow-kit.mjs";
import { startSite4x, WIDGET_CARD } from "./se-flow-wordings-kit.mjs";

let site;
let page;
before(async () => {
  site = await startSite4x();
  page = await site.open("/a.html");
});
after(() => site?.close());

const STUCK = "Why “Create a lead” may be stuck or end early";
const TIP = "Why “Account owner help” may not be visible";

describe("plain sentences with no AI key, 4.x", () => {
  for (const [route, message, title, options] of [
    [
      "OVER_VISIBLE",
      "the Account owner help tooltip is visible to the wrong users",
      "Why “Account owner help” shows more widely than it should",
    ],
    ["SOME_PAGES", "Account owner help shows on one page but not another", TIP],
    ["LATE", "Account owner help appears late", TIP],
    [
      "BALLOON",
      "the workflow Create a lead starts but no balloon appears",
      STUCK,
    ],
    ["SKIPS", "create a lead skips steps", STUCK],
    ["NAVIGATION", "Create a lead stops after the page reloads", STUCK],
    [
      "REPEATS",
      "the announcement repeats for some users only",
      /^Visibility check/,
      { userId: "u-1" },
    ],
    [
      "DOES_NOTHING",
      "clicking the launcher does nothing",
      // The only launcher published, so the one meant.
      "Why “Start lead tour” may not be visible",
    ],
    ["SCRIPT", "custom validator always passes", "Errors and logs"],
    ["LOAD", "Apty does not load at all", WIDGET_CARD],
    ["CLIENT_OLD", "users still have an old Apty Client", WIDGET_CARD],
    ["COEXIST", "two Apty widgets on the page", WIDGET_CARD],
    ["ENV_OVERLAP", "Test pages show Production content", WIDGET_CARD],
  ]) {
    it(`${route}: ${message}`, async () => {
      const answer = await answerWithNoKey(site, page, message, options);
      assert.equal(answer.end, "check", answer.text);
      if (title instanceof RegExp) assert.match(answer.title, title);
      else assert.equal(answer.title, title);
      await answer.panel.close();
    });
  }
});
