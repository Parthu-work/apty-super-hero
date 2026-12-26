import { describe, expect, it } from "vitest";
import type { PageAttributes } from "../probes/page-readers";
import type { RegexRunner } from "../regex/runner";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import {
  ignoreDomFindings4x,
  ignoreDomFindings5x,
  ignoreTargetFinding4x,
  withIgnoreDomRegex,
} from "./ignore-dom";

type Rec = Record<string, unknown>;

const condition = (key: string, operator: string, value: unknown) => ({
  type: "condition",
  operator,
  left: { kind: "var", source: "attribute", key },
  right: { kind: "literal", value },
});

/** The worker's answers, as `new RegExp(pattern).test(value)` gives them. */
const nodeRunner = (): RegexRunner => ({
  test: async (pattern, value) => {
    try {
      return new RegExp(pattern).test(value) ? "match" : "no_match";
    } catch {
      return "invalid";
    }
  },
  close: () => undefined,
});

const unavailable: RegexRunner = {
  test: async () => "unavailable",
  close: () => undefined,
};

const with5x = async (
  tree: unknown,
  pageAttributes?: PageAttributes,
  runner: RegexRunner = nodeRunner(),
) => {
  const files = capture();
  const appData = files["app-data.json"] as Rec;
  appData.config = {
    ...(appData.config as Rec),
    domConfig: { ignoreDomChangeConditions: tree },
  };
  const evidence = evidenceFrom(files);
  return ignoreDomFindings5x(
    await withIgnoreDomRegex(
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
      runner,
    ),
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
  return ignoreDomFindings4x(evidenceFrom(files), {
    release: "4.29.17",
    mode: "extension",
  });
};

describe("ADM5-03: 5.x Ignore DOM events as the player applies them", () => {
  it("fails a tag condition that matches <body>, a substring included", async () => {
    const [row] = await with5x({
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
    expect(row?.fix).toContain("the application type's preset");
    expect(row?.reason).toContain(
      "Only a change made directly in a shadow root, or in <head> or <html> itself, still counts",
    );
    // R2 nit: the step retry loop still runs for the wait time.
    expect(row?.reason).toContain(
      "A step is still tried once a second for the Workflow wait time",
    );
  });

  it("names each condition the player reads differently", async () => {
    const rows = await with5x(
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

  it("notes an upper-case tag, and says nothing for plain positive conditions or none", async () => {
    expect(
      (
        await with5x({
          type: "group",
          operator: "OR",
          children: [condition("tag", "eq", "BODY")],
        })
      )[0]?.evidence,
    ).toEqual([
      'tag eq "BODY": never matches an upper-case value: the player compares tags in lower case',
    ]);
    expect(
      await with5x(anyOf(condition("id", "regex", "^clock")), {
        html: [["lang", "en"]],
        body: [["id", "app"]],
      }),
    ).toEqual([]);
    expect(await with5x(null)).toEqual([]);
  });

  it("R1-m13: an empty value in a partial tag list matches every tag; a lone empty value is dropped", async () => {
    expect(
      (await with5x(anyOf(condition("tag", "contains", ["", "spinner"]))))[0],
    ).toMatchObject({
      status: "fail",
      label:
        "An Ignore DOM events condition matches <html>, so the player ignores almost every page change",
    });
    expect(
      (await with5x(anyOf(condition("tag", "contains", ""))))[0]?.evidence,
    ).toEqual(["tag contains (no value): dropped: it has no value"]);
  });

  it("R1-m13: checks attribute conditions against the page's <html> and <body>, and says when they were not read", async () => {
    const tree = anyOf(
      condition("class", "regex", "dark-?mode"),
      condition("aria-busy", "in", ["", "true"]),
    );
    const [row] = await with5x(tree, {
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
      (
        await with5x(anyOf(condition("aria-busy", "in", ["", "true"])), {
          html: [["aria-busy", "false"]],
          body: [],
        })
      )[0]?.label,
    ).toMatch(/matches <html>/);
    const [unread] = await with5x(tree);
    expect(unread).toMatchObject({
      status: "unknown",
      label:
        "Whether an Ignore DOM events attribute condition matches <html> or <body>: not checked",
      evidence: ['class regex "dark-?mode"', 'aria-busy in "", "true"'],
    });
  });
});

describe("ADM5-03 on the page: regular expressions run in the regex worker, never in the Agent", () => {
  const page = {
    html: [],
    body: [["class", "app dark(mode"]],
  } as PageAttributes;

  it("says not checked when the worker did not run a pattern, rather than pass or fail", async () => {
    const [row] = await with5x(
      anyOf(condition("class", "regex", "dark")),
      page,
      unavailable,
    );
    expect(row).toMatchObject({
      status: "unknown",
      subject: "page-attributes",
      reason: expect.stringContaining("The regex worker did not run"),
    });
  });

  it("compares a pattern that does not compile as plain text, as the player's catch does", async () => {
    expect(
      (await with5x(anyOf(condition("class", "regex", "dark(")), page))[0],
    ).toMatchObject({ status: "fail", subject: "page-tag" });
    expect(
      await with5x(anyOf(condition("class", "regex", "light(")), page),
    ).toEqual([]);
  });
});

describe("R2-m14: page values the read cut", () => {
  it("says not checked for a value the read cut, rather than no match", async () => {
    const [row] = await with5x(
      anyOf(condition("class", "regex", "modal-open$")),
      {
        html: [],
        body: [["class", "x".repeat(2000)]],
        cut: ["body"],
      },
    );
    expect(row).toMatchObject({
      status: "unknown",
      subject: "page-attributes",
    });
  });
});

describe("R2-m15: the worker's time budget", () => {
  it("leaves the patterns past 3 s not run, so their rows say not checked", async () => {
    let clock = 0;
    const slow: RegexRunner = {
      test: async () => {
        clock += 2_000;
        return "no_match";
      },
      close: () => undefined,
    };
    const files = capture();
    const appData = files["app-data.json"] as Rec;
    appData.config = {
      ...(appData.config as Rec),
      domConfig: {
        ignoreDomChangeConditions: anyOf(
          condition("class", "regex", "one"),
          condition("class", "regex", "two"),
          condition("class", "regex", "three"),
        ),
      },
    };
    const evidence = await withIgnoreDomRegex(
      {
        ...evidenceFrom(files),
        presence: {
          widgetHosts: 1,
          windowScript: true,
          injected: false,
          resourceBufferFull: false,
          pageAttributes: { html: [], body: [["class", "app"]] },
        },
      },
      slow,
      () => clock,
    );
    expect(Object.keys(evidence.ignoreDomRegex ?? {})).toHaveLength(2);
    expect(ignoreDomFindings5x(evidence)[0]).toMatchObject({
      status: "unknown",
      subject: "page-attributes",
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

  it("takes an empty value in a contains list as matching <body>, as the player's includes does", () => {
    expect(
      with4x([{ key: "tag", relation: "contains", value: ["", "spinner"] }])[0],
    ).toMatchObject({
      subject: "page-tag",
      status: "unknown",
      candidate: true,
    });
  });
});

describe("4.x Ignore DOM events on the case's step element (ADM4-03)", () => {
  const chain = (...elements: [string, string, string][]) => ({
    elements: elements.map(([tag, id, className]) => ({ tag, id, className })),
  });
  const target = (
    conditions: unknown[],
    c: ReturnType<typeof chain> & { cut?: true },
    release = "4.29.17",
  ) => {
    const files = capture("content-4x");
    const appData = files["app-data.json"] as Rec;
    appData.config = {
      ...(appData.config as Rec),
      customConfig: { ignoreDOMConditions: conditions },
    };
    return ignoreTargetFinding4x(evidenceFrom(files), c, "Step 2", "2", {
      release,
      mode: "extension",
    });
  };
  const page = chain(
    ["button", "save", "btn busy"],
    ["div", "row-7", "form"],
    ["section", "", "panel"],
    ["body", "", ""],
  );

  it.each([
    [
      { key: "class", relation: "is_in_list", value: ["busy"] },
      "unknown",
      "the element itself",
    ],
    [
      { key: "id", relation: "contains", value: ["row-"] },
      "unknown",
      "the element above it",
    ],
    [
      { key: "tag", relation: "is_in_list", value: ["section"] },
      "info",
      "2 levels above it",
    ],
    [
      { key: "class", relation: "is_in_list", value: ["bus"] },
      "pass",
      "no Ignore DOM events condition",
    ],
    [
      { key: "class", relation: "contains", value: ["us"] },
      "unknown",
      "the element itself",
    ],
  ])("%j gives %s", (condition, status, words) => {
    const row = target([condition], page);
    expect(row?.status).toBe(status);
    expect(row?.label).toContain(words);
  });

  it("an empty contains value matches any class token, as the player's includes does; a class split on single spaces", () => {
    expect(
      target([{ key: "class", relation: "contains", value: [""] }], page)
        ?.status,
    ).toBe("unknown");
    const spaced = chain(["b", "", "a  b"], ["div", "", "x"]);
    expect(
      target([{ key: "class", relation: "is_in_list", value: [""] }], spaced)
        ?.label,
    ).toContain("the element itself");
  });

  it("is not known when the read was cut, and says nothing without conditions or a chain", () => {
    expect(
      target([{ key: "tag", relation: "is_in_list", value: ["main"] }], {
        ...page,
        cut: true,
      })?.status,
    ).toBe("unknown");
    expect(target([], page)).toBeUndefined();
    expect(
      ignoreTargetFinding4x(
        evidenceFrom(capture("content-4x")),
        undefined,
        "Step 2",
        "2",
        { release: undefined, mode: undefined },
      ),
    ).toBeUndefined();
  });

  it.each([
    ["4.29.4", true, true],
    ["4.29.6", false, true],
    ["4.29.16", false, false],
    ["4.30.0", true, true],
  ])("on Client %s says whether a skipped change drops its batch, and whether the settings reach the player", (release, batch, missed) => {
    const reason =
      target(
        [{ key: "class", relation: "is_in_list", value: ["busy"] }],
        page,
        release,
      )?.reason ?? "";
    expect(reason.includes("rest of its batch")).toBe(batch);
    expect(reason.includes("before Client 4.29.11")).toBe(missed);
  });
});
