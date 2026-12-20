import { describe, expect, it } from "vitest";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import type { PageAttributes } from "../probes/page-readers";
import { ignoreDomFindings4x, ignoreDomFindings5x } from "./ignore-dom";

type Rec = Record<string, unknown>;

const condition = (key: string, operator: string, value: unknown) => ({
  type: "condition",
  operator,
  left: { kind: "var", source: "attribute", key },
  right: { kind: "literal", value },
});

const with5x = (tree: unknown, pageAttributes?: PageAttributes) => {
  const files = capture();
  const appData = files["app-data.json"] as Rec;
  appData.config = {
    ...(appData.config as Rec),
    domConfig: { ignoreDomChangeConditions: tree },
  };
  const evidence = evidenceFrom(files);
  return ignoreDomFindings5x(
    pageAttributes
      ? {
          ...evidence,
          presence: {
            widgetHosts: 1,
            windowScript: true,
            injected: false,
            resourceBufferFull: false,
            pageAttributes,
          },
        }
      : evidence,
  );
};

const anyOf = (...children: unknown[]) => ({
  type: "group",
  operator: "OR",
  children,
});

const with4x = (conditions: unknown[]) => {
  const files = capture("content-4x");
  const appData = files["app-data.json"] as Rec;
  appData.config = {
    ...(appData.config as Rec),
    customConfig: { ignoreDOMConditions: conditions },
  };
  return ignoreDomFindings4x(evidenceFrom(files));
};

describe("ADM5-03: 5.x Ignore DOM events as the player applies them", () => {
  it("fails a tag condition that matches <body>, a substring included", () => {
    const [row] = with5x({
      type: "group",
      operator: "OR",
      children: [condition("tag", "contains", "d")],
    });
    expect(row).toMatchObject({
      ruleId: "ST5-ADM5-03",
      status: "fail",
      label:
        "An Ignore DOM events condition matches <body>, so the player ignores almost every page change",
    });
    expect(row?.fix).not.toMatch(/\bpublish\b/);
    expect(row?.reason).toContain(
      "Only a change made directly in a shadow root, or in <head> or <html> itself, still counts",
    );
  });

  it("names each condition the player reads differently", () => {
    const rows = with5x(
      {
        type: "group",
        operator: "AND",
        children: [
          condition("class", "neq", "hidden"),
          condition("className", "eq", "spinner"),
          condition("id", "startsWith", "clock"),
          condition("data-live", "eq", "1"),
          {
            ...condition("x", "eq", "1"),
            left: { kind: "var", source: "url", key: "x" },
          },
        ],
      },
      { html: [], body: [] },
    );
    expect(rows.map((r) => r.status)).toEqual(["info"]);
    expect(rows[0]?.evidence).toEqual([
      'class neq "hidden": applied as "eq": the player drops the negation, so it ignores the elements it was meant to keep',
      'className eq "spinner": never matches: the player reads the attribute "className", which no element has (use "class")',
      'id startsWith "clock": dropped: the player does not apply "startsWith"',
      'data-live eq "1": applied on its own: the player treats an AND group as OR',
      'x eq "1": dropped: the player reads only attribute conditions',
    ]);
  });

  it("notes an upper-case tag, and says nothing for plain positive conditions or none", () => {
    expect(
      with5x({
        type: "group",
        operator: "OR",
        children: [condition("tag", "eq", "BODY")],
      })[0]?.evidence,
    ).toEqual([
      'tag eq "BODY": never matches an upper-case value: the player compares tags in lower case',
    ]);
    expect(
      with5x(anyOf(condition("id", "regex", "^clock")), {
        html: [["lang", "en"]],
        body: [["id", "app"]],
      }),
    ).toEqual([]);
    expect(with5x(null)).toEqual([]);
  });

  it("R1-m13: an empty value in a partial tag list matches every tag; a lone empty value is dropped", () => {
    expect(
      with5x(anyOf(condition("tag", "contains", ["", "spinner"])))[0],
    ).toMatchObject({
      status: "fail",
      label:
        "An Ignore DOM events condition matches <html>, so the player ignores almost every page change",
    });
    expect(
      with5x(anyOf(condition("tag", "contains", "")))[0]?.evidence,
    ).toEqual(["tag contains (no value): dropped: it has no value"]);
  });

  it("R1-m13: checks attribute conditions against the page's <html> and <body>, and says when they were not read", () => {
    const tree = anyOf(
      condition("class", "regex", "dark-?mode"),
      condition("aria-busy", "in", ["", "true"]),
    );
    const [row] = with5x(tree, {
      html: [["lang", "en"]],
      body: [["class", "app darkmode"]],
    });
    expect(row).toMatchObject({
      status: "fail",
      label:
        "An Ignore DOM events condition matches <body>, so the player ignores almost every page change",
    });
    expect(row?.evidence?.[1]).toBe(
      "The page's <body> has the attributes class",
    );
    expect(
      with5x(anyOf(condition("aria-busy", "in", ["", "true"])), {
        html: [["aria-busy", "false"]],
        body: [],
      })[0]?.label,
    ).toMatch(/matches <html>/);
    const [unread] = with5x(tree);
    expect(unread).toMatchObject({
      status: "info",
      label:
        "Whether an Ignore DOM events attribute condition matches <html> or <body>: not checked",
      evidence: ['class regex "dark-?mode"', 'aria-busy in "", "true"'],
    });
  });
});

describe("ADM4-03: 4.x Ignore DOM events", () => {
  it("makes a tag condition matching <body> a candidate, and notes values that match more or less than they seem", () => {
    const rows = with4x([
      { key: "tag", relation: "is_in_list", value: ["body", "DIV"] },
      { key: "class", relation: "contains", value: ["x"] },
    ]);
    expect(rows.map((r) => [r.ruleId, r.status, r.candidate])).toEqual([
      ["LD4-ADM4-03", "unknown", true],
      ["LD4-ADM4-03", "info", undefined],
    ]);
    expect(rows[1]?.evidence).toEqual([
      'tag is_in_list "DIV": never matches, the player compares tags in lower case',
      'class contains "x": matches any class containing these characters',
    ]);
  });

  it("says nothing without conditions", () => {
    expect(with4x([])).toEqual([]);
  });
});
