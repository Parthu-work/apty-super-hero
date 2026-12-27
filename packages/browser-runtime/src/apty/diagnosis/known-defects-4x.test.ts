import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x.js";
import type { GroupInputBase } from "./check-group.js";
import { evidenceFrom } from "./diagnosis-test-utils.js";
import { knownDefects4x } from "./known-defects-4x.js";
import type { PageFacts4x } from "./page-facts-4x.js";

const tooltip = { id: 51, name: "Owner help" };
const flow = { id: 10, name: { 1: "Create a lead" } };

const frame = (sameOriginAsTop: boolean): FrameRead4x =>
  ({
    depth: 1,
    url: "https://crm.example.com/form",
    sameOriginAsTop,
    sameOriginAsParent: sameOriginAsTop,
    answered: true,
    scriptless: false,
    owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
    crossOriginAbove: false,
    skippedAbove: false,
    elements: { "tooltip-51": "present" },
    onPath: { "tooltip-51": true },
  }) as FrameRead4x;

function run(
  symptom: SymptomId,
  query: string,
  release: string | undefined,
  files: Record<string, unknown>,
  more: Partial<GroupInputBase> & { page?: Partial<PageFacts4x> } = {},
) {
  return knownDefects4x
    .run({
      evidence: {
        ...evidenceFrom(files),
        ...(release ? { playerRelease: release } : {}),
      },
      symptoms: [symptom],
      query,
      now: 0,
      ...more,
      page: more.page ?? {},
    } as never)
    .causes.map((c) => `${c.ruleId}:${c.kind}`);
}

describe("a segment key inside a stored object", () => {
  const seen = (key: string, release?: string, excess = true) =>
    run(
      "S-TOOLTIP",
      "Owner help",
      release,
      {
        "tooltip.json": [tooltip],
        "segments.json": [
          { id: 1, conditions: [[{ category: "LOCAL_STORAGE", key }]] },
        ],
      },
      excess ? { excess: "people" } : {},
    );

  it("is possible only for an item too many people see, on a release that throws", () => {
    expect(seen("LOCAL_STORAGE.user.role", "4.29.10")).toEqual([
      "REL4-02:candidate",
    ]);
    expect(seen("LOCAL_STORAGE.user.role", "4.29.11")).toEqual([]);
    expect(seen("LOCAL_STORAGE.user.role")).toEqual([]);
    expect(seen("LOCAL_STORAGE.user.role", "4.29.10", false)).toEqual([]);
  });

  it("leaves a key with nothing below the stored value", () => {
    expect(seen("LOCAL_STORAGE.role", "4.29.10")).toEqual([]);
  });
});

describe("an item in a frame", () => {
  const inFrame = { ...tooltip, elementIdentificationType: 3, CSS: "#a" };
  const asked = (
    sameOriginAsTop: boolean,
    mode: PageFacts4x["mode"],
    more: Partial<GroupInputBase> = {},
    item: object = { ...inFrame, iFramePath: "iframe" },
  ) =>
    run(
      "S-TOOLTIP",
      "Owner help",
      "4.29.18",
      { "tooltip.json": [item] },
      {
        ...more,
        page: {
          mode,
          elements: { "tooltip-51": "absent" },
          frames: [frame(sameOriginAsTop)],
        },
      },
    );

  it("may have no player only when injected, in a frame the player can enter", () => {
    expect(asked(true, "injected")).toEqual(["REL4-04:candidate"]);
    expect(asked(true, "extension")).toEqual([]);
    expect(asked(false, "injected")).toEqual([]);
    expect(asked(true, "injected", {}, inFrame)).toEqual([]);
  });

  it("is drawn too far right only in a frame from another site", () => {
    const away = { reported: "away" } as const;
    expect(asked(false, "extension", away)).toEqual(["REL4-06:candidate"]);
    expect(asked(true, "extension", away)).toEqual([]);
  });
});

describe("a launcher clicked again", () => {
  const again = (launcher: object, reported?: "relaunched") =>
    run(
      "S-LAUNCH",
      "Create a lead",
      "4.29.18",
      {
        "flow.json": [flow],
        "flow-10.json": [{ id: 1, stepType: "Floating" }],
        "launcher.json": [{ id: 52, name: "Start", ...launcher }],
      },
      reported ? { reported } : {},
    );

  it("needs the message to say so and a launcher that starts this workflow", () => {
    const starts = { launcherType: 0, flowId: 10, stepId: 1 };
    expect(again(starts, "relaunched")).toEqual(["REL4-01:candidate"]);
    expect(again(starts)).toEqual([]);
    expect(again({ ...starts, flowId: 11 }, "relaunched")).toEqual([]);
    expect(again({ launcherType: 1, url: "/" }, "relaunched")).toEqual([]);
  });
});
