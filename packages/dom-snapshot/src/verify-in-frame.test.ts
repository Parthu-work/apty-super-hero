import { beforeEach, describe, expect, it } from "vitest";
import { compileDomConfig } from "./apty-engine/config-compiler.js";
import {
  type DomConfigSchema,
  domConfigSchema,
  type RuleNode,
} from "./apty-engine/dom-config-schema.js";
import { mergeDomConfig } from "./apty-engine/merge.js";
import { collectElementRecords } from "./element-evidence.js";
import { collectElementRecordsWithElements } from "./element-evidence-live.js";
import {
  type CapturedElementSelections,
  captureSelections,
  classifyPlayback,
  replaySelections,
  ruleCanAffect,
  type VerifyConfig,
  type VerifySelection,
} from "./verify-in-frame.js";

const SALT = "salt-1";
const FRAME = "top";

const IGNORE_R_IDS: RuleNode = {
  type: "condition",
  operator: "regex",
  left: { kind: "var", source: "attribute", key: "id" },
  right: { kind: "literal", value: "^r\\d+$" },
};

const BASELINE = domConfigSchema();

function configured(overrides: Partial<DomConfigSchema>): DomConfigSchema {
  return mergeDomConfig(BASELINE, domConfigSchema(overrides));
}

const CONFIGS: VerifyConfig[] = [
  { id: "B", config: compileDomConfig(BASELINE).desConfig },
  {
    id: "B+ids",
    config: compileDomConfig(
      configured({ ignoreElementSelectionConditions: IGNORE_R_IDS }),
    ).desConfig,
  },
];

function records() {
  return collectElementRecords(document, { salt: SALT, frameKey: FRAME })
    .records;
}

function capture(configs = CONFIGS, options = {}) {
  return captureSelections(document, configs, records(), {
    salt: SALT,
    ...options,
  });
}

function replay(stored: CapturedElementSelections[]) {
  return replaySelections(document, stored, { salt: SALT, frameKey: FRAME });
}

function verdicts(stored: CapturedElementSelections[]) {
  return replay(stored).replays.map((r) =>
    Object.fromEntries(
      Object.entries(r.byConfig).map(([id, v]) => [id, v.verdict]),
    ),
  );
}

function storedFor(
  name: string,
  selection: Partial<VerifySelection> & { selector: string },
): CapturedElementSelections {
  const { record } = collectElementRecordsWithElements(document, {
    salt: SALT,
    frameKey: FRAME,
  }).live.find(({ element }) => element.textContent === name)!;
  return {
    key: record.key,
    ordinal: record.group.ordinal,
    byConfig: {
      B: {
        shape: {
          levels: 1,
          leafConditions: 1,
          identityAttributeCount: 0,
          allLevelsAttributeAnchored: true,
          partial: null,
          hasHas: false,
          hasNth: false,
          tagOnly: false,
        },
        ...selection,
      },
    },
  };
}

const FORM_V1 = `
  <button id="r1" class="btn" data-action="save">Save</button>
  <button id="r2" class="btn" data-action="cancel">Cancel</button>`;

/** Release with an extra control first: every generated id shifts by one. */
const FORM_V2 = `
  <button id="r1" class="btn" data-action="help">Help</button>
  <button id="r2" class="btn" data-action="save">Save</button>
  <button id="r3" class="btn" data-action="cancel">Cancel</button>`;

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("captureSelections", () => {
  it("stores a different selection under a config that ignores the generated ids", () => {
    document.body.innerHTML = FORM_V1;
    const { selections, partial, notFound } = capture();

    expect(partial).toBe(false);
    expect(notFound).toBe(0);
    expect(selections).toHaveLength(2);
    const save = selections[0]!.byConfig;
    expect(save.B!.selector).toBe('button[id="r1"]');
    expect(save["B+ids"]!.selector).not.toContain("r1");
    expect(save["B+ids"]!.selector).toContain('data-action="save"');
    expect(save.B!.shape).toMatchObject({
      levels: 1,
      identityAttributeCount: 1,
      leafConditions: 1,
      hasNth: false,
      partial: null,
    });
  });

  it("counts one computation per element per config it computes", () => {
    document.body.innerHTML = FORM_V1;

    expect(capture().computations).toBe(4);
    const onlySave = capture(CONFIGS, {
      affects: (_id: string, _record: unknown, element: Element) =>
        element.getAttribute("data-action") === "save",
    });
    expect(onlySave.computations).toBe(3);
    expect(Object.keys(onlySave.selections[1]!.byConfig)).toEqual(["B"]);
  });

  it("captures each shadow host once per config and stores the host chain", () => {
    document.body.innerHTML = `<x-panel id="panel"></x-panel><x-panel id="other"></x-panel>`;
    const shadow = document
      .querySelector("x-panel")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML = FORM_V1;
    const result = capture();

    expect(result.selections).toHaveLength(2);
    expect(result.selections[0]!.byConfig.B!.hostChain).toEqual([
      'x-panel[id="panel"]',
    ]);
    // 2 elements × 2 configs + 1 host × 2 configs.
    expect(result.computations).toBe(6);
    expect(verdicts(result.selections)).toEqual([
      { B: "DIRECT_STABLE", "B+ids": "DIRECT_STABLE" },
      { B: "DIRECT_STABLE", "B+ids": "DIRECT_STABLE" },
    ]);
  });

  it("is partial when the element or config budget leaves something out", () => {
    document.body.innerHTML = FORM_V1;

    const fewConfigs = capture(CONFIGS, { maxConfigs: 1 });
    expect(fewConfigs.partial).toBe(true);
    expect(Object.keys(fewConfigs.selections[0]!.byConfig)).toEqual(["B"]);
    expect(fewConfigs.computations).toBe(2);

    const fewElements = capture(CONFIGS, { maxElements: 1 });
    expect(fewElements.partial).toBe(true);
    expect(fewElements.selections).toHaveLength(1);
    expect(fewElements.computations).toBe(2);
  });

  it("counts a record whose key is not on the page as not found", () => {
    document.body.innerHTML = FORM_V1;
    const stale = records();
    document.body.innerHTML = `<button class="btn">Save</button>`;
    const result = captureSelections(document, CONFIGS, stale, { salt: SALT });

    expect(result.notFound).toBe(1);
    expect(result.selections).toHaveLength(1);
  });
});

describe("replaySelections", () => {
  it("baseline breaks on renumbered ids where the configured selection stays direct", () => {
    document.body.innerHTML = FORM_V1;
    const { selections } = capture();
    document.body.innerHTML = FORM_V2;

    expect(verdicts(selections)).toEqual([
      { B: "WRONG_TARGET", "B+ids": "DIRECT_STABLE" },
      { B: "WRONG_TARGET", "B+ids": "DIRECT_STABLE" },
    ]);
  });

  it("baseline does not resolve when the generated id is gone", () => {
    document.body.innerHTML = FORM_V1;
    const { selections } = capture();
    document.body.innerHTML = `
      <button id="r7" class="btn" data-action="save">Save</button>
      <button id="r8" class="btn" data-action="cancel">Cancel</button>`;

    expect(verdicts(selections)).toEqual([
      { B: "NOT_RESOLVED", "B+ids": "DIRECT_STABLE" },
      { B: "NOT_RESOLVED", "B+ids": "DIRECT_STABLE" },
    ]);
  });

  it("is ABSENT for every config when the key is not on the page", () => {
    document.body.innerHTML = FORM_V1;
    const { selections } = capture();
    document.body.innerHTML = `<button id="r1" class="btn" data-action="save">Save</button>`;
    const { replays } = replay(selections);

    expect(replays[1]!.byConfig).toEqual({
      B: { verdict: "ABSENT" },
      "B+ids": { verdict: "ABSENT" },
    });
    expect(replays[0]!.byConfig.B!.verdict).toBe("DIRECT_STABLE");
  });

  it("is RECOVERED when 5.x's rendered preference picks the right one of several matches", () => {
    document.body.innerHTML = `
      <button class="btn" style="display:none">Alpha</button>
      <button class="btn">Beta</button>`;
    const stored = storedFor("Beta", { selector: "button.btn" });

    expect(verdicts([stored])).toEqual([{ B: "RECOVERED_STABLE" }]);
  });

  it("is AMBIGUOUS when the right element is first only by document order among rendered matches", () => {
    document.body.innerHTML = `
      <button class="btn">Alpha</button>
      <button class="btn">Beta</button>`;

    expect(verdicts([storedFor("Alpha", { selector: "button.btn" })])).toEqual([
      { B: "AMBIGUOUS" },
    ]);
    expect(verdicts([storedFor("Beta", { selector: "button.btn" })])).toEqual([
      { B: "WRONG_TARGET" },
    ]);
  });

  it("is POSITIONAL for a right, unique match through nth-child, and labels an ordinal match", () => {
    document.body.innerHTML = `
      <table><tr><td><button>Delete</button></td></tr>
      <tr><td><button>Delete</button></td></tr></table>`;
    const second = records()[1]!;
    const shape = {
      levels: 2,
      leafConditions: 0,
      identityAttributeCount: 0,
      allLevelsAttributeAnchored: false,
      partial: null,
      hasHas: false,
      hasNth: true,
      tagOnly: false,
    };
    const { replays } = replay([
      {
        key: second.key,
        ordinal: 1,
        byConfig: {
          B: { selector: "tr:nth-child(2) button", shape },
          C: { selector: "tr:nth-child(1) button", shape },
        },
      },
    ]);

    expect(second.group.size).toBe(2);
    expect(replays[0]!.byConfig).toEqual({
      B: { verdict: "POSITIONAL_STABLE", matchedBy: "ordinal" },
      C: { verdict: "WRONG_TARGET", matchedBy: "ordinal" },
    });
  });

  it("is HOST_NOT_RESOLVED when a stored host no longer opens", () => {
    document.body.innerHTML = `<x-panel id="panel"></x-panel><x-panel id="other"></x-panel>`;
    const shadow = document
      .querySelector("x-panel")!
      .attachShadow({ mode: "open" });
    shadow.innerHTML = FORM_V1;
    const { selections } = capture();
    document.body.innerHTML = `<x-panel id="panel-2"></x-panel><x-panel id="other"></x-panel>`;
    document
      .querySelector("x-panel")!
      .attachShadow({ mode: "open" }).innerHTML = FORM_V1;

    expect(verdicts(selections)[0]).toEqual({
      B: "HOST_NOT_RESOLVED",
      "B+ids": "HOST_NOT_RESOLVED",
    });
  });

  it("plays identical selections once", () => {
    document.body.innerHTML = FORM_V1;
    const { selections } = capture();
    const duplicated = selections.map((s) => ({
      ...s,
      byConfig: { ...s.byConfig, again: s.byConfig.B! },
    }));

    expect(replay(duplicated).plays).toBe(4);
  });
});

describe("classifyPlayback", () => {
  const right = document.createElement("button");
  const other = document.createElement("button");
  const base = { brokenHostIndex: null };

  it.each([
    [
      { element: right, matchCount: 1, renderedCount: 1 },
      false,
      "DIRECT_STABLE",
    ],
    [
      { element: right, matchCount: 1, renderedCount: 0 },
      true,
      "POSITIONAL_STABLE",
    ],
    [
      { element: right, matchCount: 3, renderedCount: 1 },
      false,
      "RECOVERED_STABLE",
    ],
    [
      { element: right, matchCount: 3, renderedCount: 1 },
      true,
      "POSITIONAL_STABLE",
    ],
    [{ element: right, matchCount: 3, renderedCount: 2 }, false, "AMBIGUOUS"],
    [{ element: right, matchCount: 2, renderedCount: 0 }, true, "AMBIGUOUS"],
    [
      { element: other, matchCount: 1, renderedCount: 1 },
      false,
      "WRONG_TARGET",
    ],
    [{ element: null, matchCount: 0, renderedCount: 0 }, false, "NOT_RESOLVED"],
  ] as const)("%o (nth %s) → %s", (playback, hasNth, verdict) => {
    expect(classifyPlayback({ ...base, ...playback }, right, hasNth)).toBe(
      verdict,
    );
  });

  it("a broken host chain is HOST_NOT_RESOLVED unless the fallback lands on the right element", () => {
    const broken = { brokenHostIndex: 0, matchCount: 0, renderedCount: 0 };
    expect(classifyPlayback({ ...broken, element: null }, right, false)).toBe(
      "HOST_NOT_RESOLVED",
    );
    expect(
      classifyPlayback(
        { ...broken, element: right, matchCount: 1, renderedCount: 1 },
        right,
        false,
      ),
    ).toBe("DIRECT_STABLE");
  });
});

describe("ruleCanAffect", () => {
  function el(html: string, selector: string): Element {
    document.body.innerHTML = html;
    return document.querySelector(selector)!;
  }

  it("an ignore rule affects an element whose own or ancestor attribute it matches", () => {
    const candidate = domConfigSchema({
      ignoreElementSelectionConditions: IGNORE_R_IDS,
    });

    expect(ruleCanAffect(candidate, el(FORM_V1, "button"))).toBe(true);
    expect(
      ruleCanAffect(
        candidate,
        el(`<div id="r4"><button data-x="a">Go</button></div>`, "button"),
      ),
    ).toBe(true);
    expect(
      ruleCanAffect(
        candidate,
        el(`<div id="main"><button id="go">Go</button></div>`, "button"),
      ),
    ).toBe(false);
  });

  it("a class rule tests the whole class string", () => {
    const candidate = domConfigSchema({
      ignoreElementSelectionConditions: {
        type: "condition",
        operator: "contains",
        left: { kind: "var", source: "attribute", key: "className" },
        right: { kind: "literal", value: "css-" },
      },
    });

    expect(
      ruleCanAffect(
        candidate,
        el(`<button class="btn css-1x2y">Go</button>`, "button"),
      ),
    ).toBe(true);
    expect(
      ruleCanAffect(candidate, el(`<button class="btn">Go</button>`, "button")),
    ).toBe(false);
  });

  it("a partial row affects a matching attribute, and one that replaces the baseline's rows affects theirs", () => {
    const row = (key: string, pattern: string) => ({
      type: "IF" as const,
      category: "ATTRIBUTE" as const,
      key,
      relation: "pattern" as const,
      value: [pattern],
    });
    const candidate = domConfigSchema({
      partialSelectorsFunction: "rows",
      partialSelectorsConditions: [row("data-row", "^(row)-\\d+$")],
    });
    const baseline = domConfigSchema({
      partialSelectorsFunction: "rows",
      partialSelectorsConditions: [row("data-cell", "^(cell)")],
    });

    expect(
      ruleCanAffect(
        candidate,
        el(`<button data-row="row-12">Go</button>`, "button"),
      ),
    ).toBe(true);
    expect(
      ruleCanAffect(
        candidate,
        el(`<button data-cell="cell-1">Go</button>`, "button"),
      ),
    ).toBe(false);
    expect(
      ruleCanAffect(
        candidate,
        el(`<button data-cell="cell-1">Go</button>`, "button"),
        {
          baseline,
        },
      ),
    ).toBe(true);
  });

  it("a priority change can affect any element; a debounce change none", () => {
    const button = el(FORM_V1, "button");

    expect(
      ruleCanAffect(
        domConfigSchema({ attributePriority: ["data-action"] }),
        button,
      ),
    ).toBe(true);
    expect(
      ruleCanAffect(domConfigSchema({ domDebounceTime: 300 }), button),
    ).toBe(false);
  });
});
