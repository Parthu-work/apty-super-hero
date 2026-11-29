import { describe, expect, it } from "vitest";
import { type ChecklistRow, rowSummary, withRow } from "./rows.js";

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
