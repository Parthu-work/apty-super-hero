import { describe, expect, it } from "vitest";
import {
  followUpIn,
  type LastQuestion,
  problemsIn,
  questionOf,
} from "./turns.js";

describe("the problems in one message", () => {
  it.each<[string, string[]]>([
    [
      "the widget is missing and the tooltip shows twice",
      ["the widget is missing", "the tooltip shows twice"],
    ],
    [
      "the Owner help tooltip is not showing and the Start the tour launcher does nothing",
      [
        "the Owner help tooltip is not showing",
        "the Start the tour launcher does nothing",
      ],
    ],
    [
      "Our tooltips are not showing. Also the widget is missing.",
      ["the widget is missing", "Our tooltips are not showing"],
    ],
    [
      'the "Save and the rest" workflow does not start, and the announcement keeps coming back',
      [
        'the "Save and the rest" workflow does not start',
        "the announcement keeps coming back",
      ],
    ],
    [
      "after migrating to 5.x the tooltip is not showing and the workflow does not start",
      [
        "after migrating to 5.x the tooltip is not showing",
        "after migrating from 4.x to 5.x the workflow does not start",
      ],
    ],
  ])("%s", (message, problems) => {
    expect(problemsIn(message)).toEqual(problems);
  });

  it.each([
    "the workflow starts and the balloon is missing",
    "the tooltip works on one page and the other page shows nothing",
    "the tooltip is not showing and the console has no errors",
    "how do I publish a workflow and the tooltip that is not showing?",
    "we changed the segment and the tooltip is not showing",
    "the launcher does nothing and it is greyed out",
    'the "Close and the books are missing" workflow does not start',
  ])("one: %s", (message) => {
    expect(problemsIn(message)).toEqual([message]);
  });
});

describe("a follow-up of the last question", () => {
  const last: LastQuestion = {
    input: "the Owner help tooltip is not showing",
    kind: "tooltip",
    name: "Owner help",
  };
  const asked = (message: string, before = last) => {
    const followUp = followUpIn(message, before);
    if (!followUp) return undefined;
    return followUp.is === "again" ? "again" : questionOf(followUp, before);
  };

  it.each([
    "I published it, check again",
    "ok, I've fixed the segment. Try again",
    "check again please",
    "still not working",
    "it is still not showing",
    "and on this page?",
    "we have changed that",
    "same problem",
  ])("asks it again: %s", (message) => {
    expect(asked(message)).toBe("again");
  });

  it.each([
    ["what about the other tooltip?", "the tooltip is not showing"],
    ["what about Stage help?", "the Stage help tooltip is not showing"],
    ["ok, and what about Stage help?", "the Stage help tooltip is not showing"],
    [
      "same for the Stage help tooltip",
      "the Stage help tooltip is not showing",
    ],
    ["now the launcher", "the launcher is not showing"],
    [
      'and "Start the tour" launcher?',
      'the "Start the tour" launcher is not showing',
    ],
    ["and the widget?", "the widget is not showing"],
    ["it also shows twice", 'the "Owner help" tooltip also shows twice'],
    [
      "why does it show on every page?",
      'why does the "Owner help" tooltip show on every page',
    ],
  ])("%s", (message, question) => {
    expect(asked(message)).toBe(question);
  });

  it("puts a picked item, which the last message does not hold, in its place", () => {
    const picked = { ...last, input: "the tooltip is not showing" };
    expect(asked("what about Stage help?", picked)).toBe(
      "the Stage help tooltip is not showing",
    );
  });

  it("takes a typed name as the answer to Which item?", () => {
    const which: LastQuestion = {
      input: "the tooltip is not showing",
      kind: "tooltip",
      askedWhich: true,
    };
    expect(asked("Stage help", which)).toBe(
      "the Stage help tooltip is not showing",
    );
    expect(asked("Stage help")).toBeUndefined();
  });

  it.each([
    "the launcher does nothing",
    "how do I publish a tooltip?",
    "what about the announcement that keeps coming back?",
    "thanks",
    "now the workflow does not start",
    "now Sametime",
    "it works now",
  ])("stands on its own: %s", (message) => {
    expect(asked(message)).toBeUndefined();
  });
});
