import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x";
import type { PageFacts4x } from "./page-facts-4x";
import { ruleInputs4x } from "./rule-inputs-4x";

const rule = {
  id: 9,
  ruleContextPool: {
    elementPool: {
      framed: {
        elementIdentificationType: 4,
        XPath: "//input",
        IFramePath: "iframe#form",
        label: { text: "FIXTURE Amount" },
      },
      top: {
        elementIdentificationType: 3,
        CSS: "#total",
        label: { text: "FIXTURE Total" },
      },
    },
  },
};

const formFrame = (over: Partial<FrameRead4x> = {}): FrameRead4x => ({
  depth: 1,
  sameOriginAsTop: true,
  sameOriginAsParent: true,
  answered: true,
  owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
  skippedAbove: false,
  elements: { "rule:9:framed": "present", "rule:9:top": "present" },
  onPath: { "rule:9:framed": true },
  ...over,
});

const page = (
  frames: FrameRead4x[] | undefined,
  more: Partial<PageFacts4x> = {},
): PageFacts4x => ({
  elements: { "rule:9:framed": "absent", "rule:9:top": "absent" },
  ...(frames ? { frames } : {}),
  ...more,
});

describe("ruleInputs4x: rule elements in frames (rule-engine.service.ts:92, 139)", () => {
  it("decides a framed element in the frame its IFramePath leads to", () => {
    const inputs = ruleInputs4x(rule, page([formFrame()]));
    expect(inputs.decided).toEqual([
      'element "FIXTURE Amount" (XPath) is found and visible in a same-origin frame 1 level deep',
      'element "FIXTURE Total" (CSS, the page\'s own lookup; likely) is not on this page (it is in a same-origin frame 1 level deep, which the element does not name)',
    ]);
    expect(inputs.open).toEqual([]);
  });

  it("decides an element the player cannot reach, and a frame path deeper than the page", () => {
    const crossOrigin = formFrame({
      sameOriginAsTop: false,
      sameOriginAsParent: false,
    });
    const injected = ruleInputs4x(
      rule,
      page([crossOrigin], { mode: "injected" }),
    );
    expect(injected.decided[0]).toBe(
      'element "FIXTURE Amount" is in a cross-origin frame 1 level deep, where the player does not run',
    );
    expect(ruleInputs4x(rule, page([crossOrigin])).open).toEqual([
      'element "FIXTURE Amount" (in a cross-origin frame 1 level deep, where the player may not run)',
    ]);
    expect(ruleInputs4x(rule, page([])).decided[0]).toBe(
      'element "FIXTURE Amount" names a frame 1 level deep, and this page has none',
    );
  });

  it("leaves a framed element open when its frame did not answer or the frames were not read", () => {
    for (const frames of [
      [formFrame({ answered: false, onPath: undefined })],
      undefined,
    ]) {
      expect(ruleInputs4x(rule, page(frames)).open).toEqual([
        'element "FIXTURE Amount" (in a frame, which the player\'s frame service decides)',
      ]);
    }
  });
});
