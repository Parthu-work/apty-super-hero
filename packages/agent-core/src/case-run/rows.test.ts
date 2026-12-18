import { describe, expect, it } from "vitest";
import { type ChecklistRow, rowAreas, rowSummary, withRow } from "./rows.js";

const row = (over: Partial<ChecklistRow>): ChecklistRow => ({
  id: "x",
  group: "Load",
  label: "x",
  status: "pass",
  source: "agent",
  version: "5.x",
  ...over,
});

describe("withRow", () => {
  it("orders rows by the canonical groups, then by first appearance", () => {
    let rows: ChecklistRow[] = [];
    for (const next of [
      row({ id: "item", group: "Item" }),
      row({ id: "load-b", group: "Load" }),
      row({ id: "context", group: "Context" }),
      row({ id: "load-a", group: "Load" }),
    ]) {
      rows = withRow(rows, next);
    }
    expect(rows.map((r) => r.id)).toEqual([
      "context",
      "load-b",
      "load-a",
      "item",
    ]);
  });

  it("replaces a row by its id, in place", () => {
    const first = withRow(
      withRow([], row({ id: "a", pending: true, status: "unknown" })),
      row({ id: "b" }),
    );
    const replaced = withRow(first, row({ id: "a", status: "fail" }));
    expect(replaced.map((r) => [r.id, r.status, r.pending])).toEqual([
      ["a", "fail", undefined],
      ["b", "pass", undefined],
    ]);
  });
});

describe("rowSummary", () => {
  it("counts done rows and the issues among them", () => {
    expect(
      rowSummary([
        row({ id: "a", status: "fail" }),
        row({ id: "b", pending: true, status: "fail" }),
        row({ id: "c", status: "unknown" }),
      ]),
    ).toEqual({ done: 2, total: 3, issues: 1 });
  });
});

describe("rowAreas (owner U-1)", () => {
  it("groups the rows by area in the checklist's order and marks each area by its worst row", () => {
    const areas = rowAreas([
      row({ id: "ctx", group: "Context", status: "info" }),
      row({ id: "l1", group: "Load", status: "pass" }),
      row({ id: "l2", group: "Load", status: "fail" }),
      row({ id: "w1", group: "Widget", status: "pass" }),
      row({ id: "w2", group: "Widget", status: "unknown" }),
      row({ id: "i1", group: "Item", status: "pass", pending: true }),
    ]);
    expect(
      areas.areas.map((a) => [a.group, a.status, a.rows.map((r) => r.id)]),
    ).toEqual([
      ["Context", "info", ["ctx"]],
      ["Load", "fail", ["l1", "l2"]],
      ["Widget", "unknown", ["w1", "w2"]],
      ["Item", "unknown", ["i1"]],
    ]);
    expect([areas.pass, areas.fail, areas.unknown]).toEqual([0, 1, 2]);
  });

  it("does not count an area of information only as passed (Ask Dapty gave up)", () => {
    const areas = rowAreas([
      row({ id: "c1", group: "Context", status: "pass" }),
      row({ id: "c2", group: "Context", status: "info" }),
      row({ id: "k1", group: "Knowledge", status: "info" }),
    ]);
    expect(areas.areas.map((a) => [a.group, a.status])).toEqual([
      ["Context", "pass"],
      ["Knowledge", "info"],
    ]);
    expect([areas.pass, areas.fail, areas.unknown]).toEqual([1, 0, 0]);
  });

  it("has no areas for no rows", () => {
    expect(rowAreas([])).toEqual({ areas: [], pass: 0, fail: 0, unknown: 0 });
  });
});
