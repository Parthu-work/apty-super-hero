import type { ChecklistRow } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import type { GroupOutput } from "../diagnosis/check-group";
import type { ClientEvidence } from "../diagnosis/types";
import {
  type CaseGroup,
  filesOfCase,
  MAX_PARALLEL_FILES,
  runCase,
} from "./orchestrator";

const evidenceOf = (names: readonly string[]): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [...names],
  files: Object.fromEntries(
    names.map((n) => [n, { name: n, status: "ok" as const, json: [] }]),
  ),
});

const out = (
  ruleId: string,
  group: ChecklistRow["group"],
  kind?: "issue" | "candidate",
): GroupOutput => ({
  rows: [
    {
      id: `4.x:${ruleId}:`,
      group,
      label: ruleId,
      ruleId,
      status: kind === "issue" ? "fail" : kind ? "unknown" : "pass",
      source: "agent",
      version: "4.x",
    },
  ],
  causes: kind
    ? [
        {
          ruleId: ruleId as never,
          condition: "X",
          group,
          kind,
          summary: ruleId,
          fix: "",
          evidence: [],
          subject: "",
        },
      ]
    : [],
});

const group = (
  id: string,
  files: string[],
  result: () => GroupOutput,
  itemFiles: string[] = [],
): CaseGroup<object> => ({
  id,
  files: (_v, _s, ctx) =>
    ctx?.itemId
      ? [
          ...files,
          ...itemFiles.map((f) => f.replace("{id}", ctx.itemId as string)),
        ]
      : files,
  run: result,
});

describe("runCase (WP10)", () => {
  it("fetches the union of the groups' files once, at most six at a time, then the item's files", async () => {
    const many = Array.from({ length: 8 }, (_, i) => `f${i}.json`);
    const load = vi.fn(async (names: readonly string[]) => evidenceOf(names));
    const result = await runCase({
      version: "4.x",
      symptoms: ["S-LIST", "S-LAUNCH"],
      groups: [
        group("a", [...many.slice(0, 5), "flow.json"], () => out("A", "Item"), [
          "flow-{id}.json",
        ]),
        group("b", [...many.slice(3), "flow.json"], () =>
          out("B", "Load", "issue"),
        ),
      ],
      load,
      itemIdOf: () => "42",
      pageOf: () => ({}),
      now: 0,
    });
    const asked = load.mock.calls.flatMap(([names]) => names);
    expect(asked).toHaveLength(new Set(asked).size);
    expect(asked.sort()).toEqual([...many, "flow.json", "flow-42.json"].sort());
    expect(
      load.mock.calls.every(([names]) => names.length <= MAX_PARALLEL_FILES),
    ).toBe(true);
    expect(result.status).toBe("issues");
  });

  it("orders causes by gate across groups and keeps a group that throws as a ? row", async () => {
    const result = await runCase({
      version: "4.x",
      symptoms: ["S-AUTO"],
      groups: [
        group("late", [], () => out("U", "User history", "issue")),
        group("broken", [], () => {
          throw new Error("bad file shape");
        }),
        group("early", [], () => out("W", "Widget", "issue")),
      ],
      load: async (names) => evidenceOf(names),
      pageOf: () => ({}),
      now: 0,
    });
    expect(result.issues.map((c) => c.ruleId)).toEqual(["W", "U"]);
    const broken = result.rows.find((r) => r.id === "4.x:group:broken");
    expect(broken?.label).toBe("This check could not run: bad file shape");
    expect(result.notChecked).toContain(
      "This check could not run: bad file shape",
    );
  });

  it("streams each row, and is no_data when the data could not be read", async () => {
    const rows: string[] = [];
    const result = await runCase({
      version: "4.x",
      symptoms: ["S-LIST"],
      groups: [group("a", ["flow.json"], () => out("A", "Item"))],
      load: async (names) => evidenceOf(names),
      noDataOf: () => "flow.json: failed",
      pageOf: () => ({}),
      now: 0,
      onRow: (row) => rows.push(row.id),
    });
    expect(rows).toEqual(["4.x:A:"]);
    expect(result.status).toBe("no_data");
  });

  it("stops when the case is closed", async () => {
    const controller = new AbortController();
    const load = vi.fn(async (names: readonly string[]) => {
      controller.abort();
      return evidenceOf(names);
    });
    const many = Array.from({ length: 9 }, (_, i) => `f${i}.json`);
    await expect(
      runCase({
        version: "4.x",
        symptoms: ["S-LIST"],
        groups: [group("a", many, () => out("A", "Item"))],
        load,
        pageOf: () => ({}),
        now: 0,
        signal: controller.signal,
      }),
    ).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("passes the page facts read after the files to every group, and marks changed rows", async () => {
    const seen: unknown[] = [];
    const previous: ChecklistRow[] = [
      {
        id: "4.x:A:",
        group: "Item",
        label: "A",
        status: "fail",
        source: "agent",
        version: "4.x",
      },
    ];
    const result = await runCase<{ url: string }>({
      version: "4.x",
      symptoms: ["S-LIST"],
      groups: [
        {
          id: "a",
          files: () => ["flow.json"],
          run: (input) => {
            seen.push(input.page);
            return out("A", "Item");
          },
        },
      ],
      load: async (names) => evidenceOf(names),
      pageOf: (evidence) => ({ url: Object.keys(evidence.files).join() }),
      now: 0,
      previous,
    });
    expect(seen).toEqual([{ url: "flow.json" }]);
    expect(result.changed).toEqual(["4.x:A:"]);
  });

  it("lists files per symptom with no duplicates", () => {
    const groups = [
      group("a", ["x.json", "y.json"], () => out("A", "Item")),
      group("b", ["y.json"], () => out("B", "Item")),
    ];
    expect(filesOfCase(groups, "4.x", ["S-LIST", "S-AUTO"])).toEqual([
      "x.json",
      "y.json",
    ]);
  });
});

describe("R2-m3: CAP-02 from the Scripts group and the element check", () => {
  const evidence = evidenceOf(["app-data.json"]);
  const run = (groups: CaseGroup<object>[]) =>
    runCase({
      version: "5.x",
      symptoms: ["S-STEP"],
      groups,
      load: async () => evidence,
      pageOf: () => ({}),
      now: 0,
    } as never);
  const cap02 = (where: ChecklistRow["group"]) =>
    group(`g-${where}`, ["app-data.json"], () => {
      const one = out("CAP-02", where, "issue");
      return {
        ...one,
        rows: one.rows.map((r) => ({ ...r, id: `${r.id}${where}` })),
      };
    });

  it("keeps the Scripts group's CAP-02 when the element check gave none (guard)", async () => {
    const result = await run([
      cap02("Scripts"),
      group("e", ["app-data.json"], () => out("SEL-03", "Element")),
    ]);
    expect(result.rows.filter((r) => r.label === "CAP-02")).toHaveLength(1);
    expect(result.issues.map((c) => c.ruleId)).toContain("CAP-02");
  });

  it("drops the Scripts group's copy when the element check gave CAP-02 too", async () => {
    const result = await run([cap02("Scripts"), cap02("Element")]);
    expect(
      result.rows.filter((r) => r.label === "CAP-02").map((r) => r.group),
    ).toEqual(["Element"]);
    expect(result.issues.filter((c) => c.ruleId === "CAP-02")).toHaveLength(1);
  });
});
