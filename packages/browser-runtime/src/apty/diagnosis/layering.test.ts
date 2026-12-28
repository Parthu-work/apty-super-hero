import type { AptyVersion } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { AptyBox, Cover, Layers } from "../probes/layers.js";
import { evidenceFrom } from "./diagnosis-test-utils.js";
import { runLayering } from "./layering.js";
import { lookOf, routeSymptom } from "./router.js";

const MAX = 2147483647;
const box = (more: Partial<AptyBox> = {}): AptyBox => ({
  kind: "tooltip",
  itemId: "t1",
  zIndex: 101,
  tested: 9,
  covered: 0,
  painted: 0,
  ...more,
});
const under = (by: Cover, more: Partial<AptyBox> = {}) =>
  box({ covered: 9, painted: 9, by, ...more });
const HEADER: Cover = { tag: "header", zIndex: 500 };
const TIPS = [
  { id: "t1", sourceId: "t1", name: "Owner help" },
  { id: "t2", sourceId: "t2", name: "Stage help" },
];

function run(
  version: AptyVersion,
  message: string,
  layers: Layers | undefined,
  zindex?: number,
) {
  return runLayering(version, {
    evidence: evidenceFrom({
      "tooltip.json": TIPS,
      ...(zindex === undefined
        ? {}
        : { "app-data.json": { config: { customConfig: { zindex } } } }),
    }),
    symptoms: ["S-LAYER"],
    look: { ...lookOf(message), ...(layers ? { layers } : {}) },
    now: 0,
  });
}

describe("what covers Apty (S-LAYER)", () => {
  it("does not blame the cover of another item for the one named", () => {
    const layers = { boxes: [box(), under(HEADER, { itemId: "t2" })] };
    const owner = run(
      "5.x",
      "the Owner help tooltip is behind our header",
      layers,
    );
    expect(owner.causes).toEqual([]);
    expect(owner.rows[0]?.label).toContain('the tooltip "Owner help"');
    const stage = run(
      "5.x",
      "the Stage help tooltip is behind our header",
      layers,
    );
    expect(stage.causes).toMatchObject([{ ruleId: "LAY5-02", kind: "issue" }]);
  });

  it("states the cover people see before one they see through", () => {
    const { causes } = run("5.x", "the tooltips are behind our header", {
      boxes: [
        under({ tag: "div", zIndex: MAX }, { painted: 0 }),
        under(HEADER, { itemId: "t2", covered: 3, painted: 3 }),
      ],
    });
    expect(causes).toHaveLength(1);
    expect(causes[0]?.summary).toContain("partly covered by");
    expect(causes[0]?.summary).toContain("<header>");
  });

  it("a page that was not read is not called fine", () => {
    const { causes } = run("4.x", "the widget is behind our header", undefined);
    expect(causes).toMatchObject([{ ruleId: "LAY4-04", kind: "candidate" }]);
    expect(causes[0]?.summary).toContain("not checked");
  });

  it("4.x: Max Z-Index is the cause only when the box is drawn from it", () => {
    const boxes = [under(HEADER)];
    const ask = "the Owner help tooltip is behind our header";
    expect(run("4.x", ask, { boxes }, 100).causes[0]?.ruleId).toBe("LAY4-03");
    expect(run("4.x", ask, { boxes }, 9000).causes[0]?.ruleId).toBe("LAY4-02");
    expect(run("4.x", ask, { boxes }).causes[0]?.ruleId).toBe("LAY4-02");
  });

  it("4.x: suggests no higher value when the page is at the browser's limit", () => {
    const { causes } = run(
      "4.x",
      "the Owner help tooltip is behind our header",
      { boxes: [under({ tag: "header", zIndex: MAX })] },
      100,
    );
    expect(causes[0]?.fix).toContain("lower that element's z-index");
    expect(causes[0]?.fix).not.toContain("set a value above");
  });
});

describe("what is under the page and what is not", () => {
  const look = (message: string) => {
    const route = routeSymptom(message);
    return route?.packId === "logs-and-errors";
  };
  it.each([
    "our dialog covers the Owner help tooltip",
    "step 2 is hidden behind the menu",
    "the page overlay blocks the walkthrough",
    "the announcement opens under the popup of our page",
  ])("under: %s", (message) => {
    expect(look(message)).toBe(true);
  });

  it.each([
    "the tooltip is hidden by a rule",
    "the widget covers our save button",
    "the element of step 2 is behind a tab",
    "the Create a lead workflow is hidden behind the login page",
    "the tooltip is not showing on the page",
  ])("not: %s", (message) => {
    expect(look(message)).toBe(false);
  });
});
