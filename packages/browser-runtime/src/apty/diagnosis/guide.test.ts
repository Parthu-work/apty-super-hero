import { describe, expect, it } from "vitest";
import { guideOutput } from "./guide";
import { HANDOFFS, handoffOf } from "./handoffs";
import type { NamedItem } from "./named-item";
import { isRouteId, kindOfRoute, ROUTE_IDS, routeSpec } from "./route-ids";

const ITEM = { kind: "workflow", name: "Close Books", id: "1" } as NamedItem;

describe("the guided picker's choices", () => {
  it("every choice starts a route that applies to its subject, or a hand-off", () => {
    const { subjects } = guideOutput([ITEM]).guide;
    for (const subject of subjects) {
      expect(subject.problems.length).toBeGreaterThan(0);
      for (const { id } of subject.problems) {
        if (subject.id === "else") {
          expect(handoffOf(id)).toBeDefined();
          continue;
        }
        expect(isRouteId(id)).toBe(true);
        if (isRouteId(id) && subject.kind) {
          expect(kindOfRoute(id, subject.kind)).toBe(subject.kind);
          expect(routeSpec(id).symptoms(subject.kind)).not.toHaveLength(0);
        }
      }
    }
    const offered = new Set(
      subjects.flatMap((s) => s.problems.map((problem) => problem.id)),
    );
    expect([...ROUTE_IDS, ...HANDOFFS.map((h) => h.id)]).toEqual(
      expect.arrayContaining([...offered]),
    );
    expect(ROUTE_IDS.filter((id) => !offered.has(id))).toEqual([]);
  });

  it("offers at most five items, the suggested one first and once", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({
      ...ITEM,
      id: String(i),
      name: `Flow ${i}`,
    }));
    const { subjects, suggested } = guideOutput(items, {
      routeId: "SKIPS",
      item: items[7],
    }).guide;
    const own = subjects.filter((s) => s.group === "item");
    expect(own).toHaveLength(5);
    expect(own[0]?.item).toEqual({ name: "Flow 7", id: "7" });
    expect(own.filter((s) => s.item?.id === "7")).toHaveLength(1);
    expect(suggested).toEqual({ subject: "item-0", problem: "SKIPS" });
  });

  it("opens a suggested hand-off under something else", () => {
    expect(guideOutput([], { handoffId: "MOBILE" }).guide.suggested).toEqual({
      subject: "else",
      problem: "MOBILE",
    });
  });
});

describe("the hand-offs", () => {
  it("each says why, what to collect, who can fix it, and cites pages by id only", () => {
    expect(new Set(HANDOFFS.map((h) => h.id)).size).toBe(HANDOFFS.length);
    for (const handoff of HANDOFFS) {
      expect(handoff.whyNotChecked).not.toBe("");
      expect(handoff.whatToCollect.length).toBeGreaterThan(0);
      expect(handoff.whoFixes).not.toBe("");
      for (const id of handoff.kbPageIds) expect(id).toMatch(/^\d{9,10}$/);
    }
  });
});
