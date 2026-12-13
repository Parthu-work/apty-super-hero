import { describe, expect, it } from "vitest";
import {
  analyze,
  profile,
  run,
  type Values,
  values,
} from "./__tests__/fixtures";
import { generateRules } from "./generate-rules";
import type { Rule } from "./types";

type Attrs = Record<string, Values>;

/** Pages of two runs each, as `[first, second]` attribute maps. */
function pagesOf(...pages: Array<[Attrs, Attrs?]>) {
  return pages.map(
    ([first, second], i) =>
      analyze(
        [
          run("initial", profile(first)),
          run("after-reload", profile(second ?? first)),
        ],
        `p${i + 1}`,
      ).classified,
  );
}

function rulesFor(...pages: Array<[Attrs, Attrs?]>) {
  return generateRules(pagesOf(...pages));
}

const conditions = (rule: Rule) =>
  rule.conditions
    .map(
      (c) =>
        `${c.category}${c.attribute ? ` ${c.attribute}` : ""} ${c.operator} ${c.value}`,
    )
    .join(" OR ");

describe("generateRules", () => {
  it("writes a generalized, anchored pattern for generated ids", () => {
    const { rules } = rulesFor([{ id: values("ui-id-1", "ui-id-2", "home") }]);
    expect(rules.map(conditions)).toEqual([
      "Attribute Value id Regex ^ui-id-\\d+$",
    ]);
    expect(rules[0]).toMatchObject({
      target: "id",
      evidence: "pattern",
      confidence: "shape",
      group: "review",
      coveredValueCount: 2,
      exampleValues: ["ui-id-1", "ui-id-2"],
    });
  });

  it("names the changing query parameter, with the set-comparison caveat", () => {
    const { rules } = rulesFor([
      { href: values("/home?nocache=1729700000111") },
      { href: values("/home?nocache=1729700000222") },
    ]);
    expect(rules.map(conditions)).toEqual([
      "Attribute Value href Contains nocache",
    ]);
    expect(rules[0]).toMatchObject({
      evidence: "observed_change",
      confidence: "set-diff",
      exampleValues: [],
    });
    expect(rules[0]!.reason).toMatch(
      /cannot tell an attribute that changed from data that changed/,
    );
  });

  it("upgrades to element-diff when fingerprints show the same element changing", () => {
    const fp = (hash: string) => ({
      elementFingerprints: [
        { fingerprint: "f", attributeHashes: { autocomplete: hash } },
      ],
    });
    const classified = analyze([
      run("initial", profile({ autocomplete: values("off_1") }, fp("a"))),
      run("after-reload", profile({ autocomplete: values("off_2") }, fp("b"))),
    ]).classified;
    const [rule] = generateRules([classified]).rules;
    expect(rule).toMatchObject({ confidence: "element-diff" });
    expect(rule!.reason).not.toMatch(/cannot tell/);
  });

  it("never writes page data that is not identifier-shaped into a rule; the attribute goes to manual review without values (D3)", () => {
    const result = rulesFor([
      { "data-owner": values("Jane Doe 1"), "data-k": values("ok") },
      { "data-owner": values("Jane Doe 2"), "data-k": values("ok") },
    ]);
    expect(result.rules).toEqual([]);
    expect(result.manualReview).toEqual([
      expect.objectContaining({
        target: "attribute-value",
        name: "data-owner",
        valueCount: 2,
      }),
    ]);
    expect(JSON.stringify(result)).not.toContain("Jane");
  });

  it("ignores an attribute by name when all its values change, and sends it to review when some stay", () => {
    const allChange = rulesFor([
      { "data-token": values("aXk") },
      { "data-token": values("qPz") },
    ]);
    expect(allChange.rules.map(conditions)).toEqual([
      "Attribute Name Equals data-token",
    ]);
    const someStay = rulesFor([
      { "data-token": values("aXk", "kept") },
      { "data-token": values("qPz", "kept") },
    ]);
    expect(someStay.rules).toEqual([]);
    expect(someStay.manualReview[0]).toMatchObject({
      name: "data-token",
      valueCount: 2,
    });
  });

  it("rejects a rule that would also ignore a value seen unchanged in every run", () => {
    const { rules, rejectedRules } = rulesFor(
      [{ id: values("row-1", "row-2") }, { id: values("row-5", "row-6") }],
      [{ id: values("row-3") }],
    );
    expect(rules).toEqual([]);
    expect(rejectedRules).toEqual([
      expect.objectContaining({
        stableMatches: 1,
        reason:
          "It would also ignore 1 value(s) that stayed the same in every run of a page.",
      }),
    ]);
    expect(conditions(rejectedRules[0]!.rule)).toBe(
      "Attribute Value id Regex ^row-\\d+$",
    );
  });

  it("deduplicates across pages and compacts where the union is exact", () => {
    // Heuristic buckets apply only to values no run verified: a page seen once.
    const single = analyze(
      [
        run(
          "initial",
          profile({
            class: values("even", "odd", "selected"),
            "aria-expanded": values("true"),
            "aria-selected": values("false"),
            width: values("100%"),
            height: values("20%"),
          }),
        ),
      ],
      "p3",
    ).classified;
    const { rules } = generateRules([
      ...pagesOf(
        [
          {
            href: values("/a?nocache=1"),
            src: values("/i.png?nocache=1"),
            id: values("ui-id-1", "ui-id-2", "ui-tab-1", "ui-tab-2"),
          },
          {
            href: values("/a?nocache=2"),
            src: values("/i.png?nocache=2"),
            id: values("ui-id-5", "ui-id-6", "ui-tab-5", "ui-tab-6"),
          },
        ],
        [{ id: values("ui-id-3", "ui-id-4") }, { id: values("ui-id-7") }],
      ),
      single,
    ]);
    expect(rules.map(conditions)).toEqual([
      "Attribute Value id Regex ^ui-(?:id-\\d+|tab-\\d+)$",
      "Attribute Value href Contains nocache OR Attribute Value src Contains nocache",
      "Attribute Value class Regex (?:^|\\s)(?:even|odd|selected)(?:\\s|$)",
      "Attribute Name In aria-expanded, aria-selected",
      "Attribute Name In height, width",
    ]);
    expect(rules[0]).toMatchObject({
      pages: ["p1", "p2"],
      coveredValueCount: 11,
    });
    expect(rules.slice(2).map((r) => r.group)).toEqual([
      "review",
      "review",
      "review",
    ]);
  });

  it("writes an unverified build hash as a review rule from the shape library, main only when the client deploys often and no next build was compared", () => {
    const page = (runType?: "next-build") =>
      analyze([
        run(
          "initial",
          profile({ class: values("css-1a2b3c", "MuiButton-root") }),
          {
            ...(runType ? { runType } : {}),
          },
        ),
      ]).classified;
    const review = generateRules([page()]).rules;
    expect(review.map(conditions)).toEqual([
      "Attribute Value class Regex (?:^|\\s)(?:css-(?=[a-z]*\\d)[a-z0-9]{5,}(?:-[A-Za-z0-9_]+)?)(?:\\s|$)",
    ]);
    expect(review[0]).toMatchObject({ group: "review", evidence: "pattern" });
    expect(review[0]!.reason).toContain("build hash (emotion)");
    expect(
      generateRules([page()], { deploysOften: true }).rules[0]?.group,
    ).toBe("main");
    expect(
      generateRules([page("next-build")], { deploysOften: true }).rules[0]
        ?.group,
    ).toBe("review");
  });

  it("writes no heuristic rule for a state, layout or record value seen unchanged in every run (verified stable, design 5.1)", () => {
    const { rules } = rulesFor([
      {
        class: values("even", "odd"),
        "aria-expanded": values("true"),
        width: values("100%"),
        "data-key": values("3f2504e0-4f89-11d3-9a0c-0305e82c3301"),
      },
    ]);
    expect(rules).toEqual([]);
  });

  it("writes one rule when the same pattern is both observed changing and seen by shape", () => {
    const { rules } = rulesFor([
      { id: values("ui-id-2", "ui-id-3") },
      { id: values("ui-id-3", "ui-id-4") },
    ]);
    expect(rules.map(conditions)).toEqual([
      "Attribute Value id Regex ^ui-id-\\d+$",
    ]);
    expect(rules[0]).toMatchObject({
      evidence: "observed_change",
      coveredValueCount: 3,
    });
  });

  it("puts record identifiers in their own off-by-default group", () => {
    const { rules } = rulesFor([
      { href: values("/patients/1234567/chart"), "data-row": values("abc") },
    ]);
    expect(rules).toEqual([
      expect.objectContaining({
        group: "record-specific",
        evidence: "record_specific",
        conditions: [
          {
            category: "Attribute Value",
            attribute: "href",
            operator: "Regex",
            value: "^.*\\d{5,}.*$",
          },
        ],
        exampleValues: [],
      }),
    ]);
  });

  it("ignores PII-bearing values by shape and stores none of them", () => {
    const result = rulesFor([
      {
        title: values("jane.doe@example.com", "Edit"),
        "data-phone": values("(555) 123-4567"),
      },
    ]);
    expect(
      result.rules.map((r) => [r.evidence, r.conditions[0]?.value]),
    ).toEqual([
      ["pii", "^.*\\d{3}[\\s.)-]{1,2}\\d{3}[\\s.-]\\d{4}.*$"],
      ["pii", "^.*[^\\s@]@[^\\s@]+\\.[A-Za-z]{2,}.*$"],
    ]);
    const text = JSON.stringify(result);
    expect(text).not.toContain("jane.doe");
    expect(text).not.toContain("123-4567");
  });

  it("lists what Apty already ignores instead of emitting rules for it", () => {
    const result = rulesFor(
      [
        {
          id: values("provCheck_1009116120"),
          style: values("height: 1px"),
          tabindex: values("0"),
        },
      ],
      [{ id: values("provCheck_2009116121") }],
    );
    expect(result.rules).toEqual([]);
    expect(result.coveredByDefaults).toEqual([
      expect.objectContaining({
        target: "id",
        name: "id",
        generalized: "^provCheck_\\d+$",
        defaultRule: "id-for-digits",
        valueCount: 2,
        pages: ["p1", "p2"],
        exampleValues: [],
      }),
      expect.objectContaining({
        target: "attribute-name",
        name: "style",
        generalized: null,
      }),
      expect.objectContaining({
        target: "attribute-name",
        name: "tabindex",
        exampleValues: ["0"],
      }),
    ]);
  });

  it("suggests ignoring a password manager's attributes, but not Apty's, which its defaults cover", () => {
    const { rules } = rulesFor([
      { "data-myki-field": values("1"), "data-apty-root": values("true") },
    ]);
    expect(rules.map(conditions)).toEqual([
      "Attribute Name Regex ^data-myki-.*$",
    ]);
    expect(rules[0]).toMatchObject({
      evidence: "noise",
      group: "review",
      exampleValues: [],
    });
  });

  it("ignores attribute names that carry a generated number, such as Angular's view encapsulation", () => {
    const { rules } = rulesFor([
      {
        "_ngcontent-ng-c1137233439": values(""),
        "_nghost-ng-c99": values(""),
        "ng-version": values("17.3.0"),
      },
    ]);
    expect(rules.map(conditions)).toEqual([
      "Attribute Name Regex ^_ngcontent-ng-c\\d+$",
      "Attribute Name Regex ^_nghost-ng-c\\d+$",
    ]);
    expect(rules[0]).toMatchObject({
      evidence: "pattern",
      target: "attribute-name",
      group: "main",
    });
  });
  it("never writes an Attribute Value rule on `name` or `selection`, which 5.x reads as an attribute-name test (rule-node-to-snippet.helpers.ts:76, :115)", () => {
    const { rules, rejectedRules, manualReview } = rulesFor([
      { name: values("j_idt12", "j_idt13"), selection: values("s_1") },
      { name: values("j_idt45", "j_idt46"), selection: values("s_2") },
    ]);
    const onName = (rule: Rule) =>
      rule.conditions.some(
        (c) =>
          c.category === "Attribute Value" &&
          (c.attribute === "name" || c.attribute === "selection"),
      );
    expect(rules.filter(onName).map(conditions)).toEqual([]);
    expect(rejectedRules.map((r) => r.rule).filter(onName)).toEqual([]);
    expect(
      manualReview
        .filter((item) => item.name === "name" || item.name === "selection")
        .map((item) => [
          item.name,
          item.reason.startsWith(
            "5.x reads key `name` as an attribute-name test",
          ),
        ]),
    ).toEqual([
      ["name", true],
      ["selection", true],
    ]);
  });

  it("suggests the Partial Selector row for `name` when one is proposed", () => {
    const classified = [
      analyze([
        run("initial", profile({ name: values("j_idt1", "j_idt2") })),
        run("after-reload", profile({ name: values("j_idt3", "j_idt4") })),
      ]).classified,
    ];
    const without = generateRules(classified).manualReview[0]!;
    const withRow = generateRules(classified, {
      partialSelectorAttributes: new Set(["name"]),
    }).manualReview[0]!;
    expect(without.reason).not.toMatch(/Partial Selector/);
    expect(withRow.reason).toMatch(/Partial Selector row for `name`/);
  });
  it("keeps values that stayed the same in every run stable, whatever their shape (B13)", () => {
    const attrs = {
      class: values("col-md-6", "col-md-4"),
      id: values("step1", "step2"),
    };
    const { rules, rejectedRules } = rulesFor([attrs, attrs]);
    expect(rules.map(conditions)).toEqual([]);
    expect(rejectedRules).toEqual([]);
  });

  it("keeps a pattern seen on a page with one run in review", () => {
    const { classified } = analyze([
      run(
        "initial",
        profile({
          class: values("col-md-6", "col-md-4"),
          id: values("step1", "step2"),
        }),
      ),
    ]);
    const { rules } = generateRules([classified]);
    expect(rules.map((rule) => [conditions(rule), rule.group])).toEqual([
      ["Attribute Value id Regex ^step\\d+$", "review"],
      [
        "Attribute Value class Regex (?:^|\\s)(?:col-md-\\d+)(?:\\s|$)",
        "review",
      ],
    ]);
  });

  it("rejects a one-run pattern that would ignore values another page verified stable", () => {
    const single = analyze(
      [run("initial", profile({ id: values("step1", "step2") }))],
      "p1",
    ).classified;
    const verified = analyze(
      [
        run("initial", profile({ id: values("step3", "step4") })),
        run("after-reload", profile({ id: values("step3", "step4") })),
      ],
      "p2",
    ).classified;
    const { rules, rejectedRules } = generateRules([single, verified]);
    expect(rules).toEqual([]);
    expect(rejectedRules.map((r) => r.stableMatches)).toEqual([2]);
  });

  it("keeps a framework counter seen unchanged only in reloads of one build in review, naming the runs", () => {
    const { rules } = rulesFor([
      { "data-view-id": values("ember123"), id: values("home") },
    ]);
    expect(rules.map((rule) => [conditions(rule), rule.group])).toEqual([
      ["Attribute Value data-view-id Regex ^ember\\d+$", "review"],
    ]);
    expect(rules[0]!.reason).toMatch(/initial and after-reload/);
  });
});
