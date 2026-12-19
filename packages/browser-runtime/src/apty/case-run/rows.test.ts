import type { ChecklistRow, Intake } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import {
  contextRow,
  createRowChannel,
  keptChecklist,
  loadRow,
} from "./rows.js";

const row = (id: string): ChecklistRow => ({
  id,
  group: "Load",
  label: id,
  status: "pass",
  source: "agent",
  version: "5.x",
});

async function drain(rows: AsyncIterable<ChecklistRow>) {
  const out: string[] = [];
  for await (const r of rows) out.push(r.id);
  return out;
}

describe("createRowChannel", () => {
  it("keeps rows pushed before the reader asks, then ends at close", async () => {
    const channel = createRowChannel();
    channel.push(row("a"));
    const read = drain(channel.rows);
    channel.push(row("b"));
    await Promise.resolve();
    channel.push(row("c"));
    channel.close();
    channel.push(row("after"));
    expect(await read).toEqual(["a", "b", "c"]);
  });
});

describe("loadRow", () => {
  const done = (result: Parameters<typeof loadRow>[0] & { phase: "done" }) =>
    loadRow(result, "5.x");

  it("is pending while the file is read, then its outcome", () => {
    expect(loadRow({ phase: "start", file: "workflow.json" }, "5.x")).toEqual({
      id: "load:workflow.json",
      group: "Load",
      label: "workflow.json",
      source: "agent",
      version: "5.x",
      status: "unknown",
      pending: true,
    });
    expect(
      done({
        phase: "done",
        file: "workflow.json",
        result: {
          ok: true,
          path: "p",
          httpStatus: 200,
          text: "[]",
          json: [],
        } as never,
      }),
    ).toMatchObject({ status: "pass" });
    expect(
      done({
        phase: "done",
        file: "rule.json",
        result: { ok: false, failure: "not_published", detail: "", path: "p" },
      } as never),
    ).toMatchObject({ status: "info", reason: "Not published (404)." });
    expect(
      done({
        phase: "done",
        file: "segment.json",
        result: {
          ok: false,
          failure: "timeout",
          detail: "Timed out after 8 s.",
        },
      } as never),
    ).toMatchObject({ status: "fail", reason: "Timed out after 8 s." });
    expect(
      done({
        phase: "done",
        file: "app-data.json",
        result: { ok: false, failure: "body_denied", detail: "" },
      } as never),
    ).toMatchObject({ status: "unknown" });
  });
});

describe("loadRow for a slow file", () => {
  const done = (durationMs: number | undefined) =>
    loadRow(
      {
        phase: "done",
        file: "workflow.json",
        result: {
          ok: true,
          path: "p",
          httpStatus: 200,
          text: "[]",
          json: [],
          ...(durationMs === undefined ? {} : { durationMs }),
        },
      } as never,
      "5.x",
    );

  it("is info with its request time once the file took over 3 s to arrive", () => {
    expect(done(4_260)).toMatchObject({
      status: "info",
      ruleId: "LOAD-01",
      evidence: ["request time: 4260 ms"],
    });
    expect(done(4_260).reason).toContain("took 4.3 s");
  });

  it("passes a file that arrived within 3 s or came from the Agent's copy", () => {
    expect(done(3_000)).toMatchObject({ status: "pass" });
    expect(done(undefined)).toMatchObject({ status: "pass" });
  });
});

describe("contextRow", () => {
  const intake = (fields: Intake["fields"]): Intake => ({
    symptoms: ["S-LIST"],
    groups: ["Context"],
    fields,
    missing: [],
    openPage: false,
    userCopyStep: false,
    askFirst: false,
    ready: true,
  });

  it("names the version and tenant, and where they came from", () => {
    expect(
      contextRow(
        intake([
          { field: "version", value: "5.x", from: "page" },
          { field: "tenantId", value: "t-1", from: "page" },
        ]),
      ),
    ).toMatchObject({
      label: "Apty 5.x, tenant t-1",
      status: "pass",
      source: "page",
      version: "5.x",
    });
    expect(
      contextRow(
        intake([
          { field: "version", value: "4.x", from: "message" },
          { field: "tenantId", value: "yA87eWGa", from: "message" },
        ]),
      ),
    ).toMatchObject({ source: "agent", reason: "IDs given for this case." });
  });
});

describe("keptChecklist (owner U-1)", () => {
  it("keeps every row as the result card shows it: masked, without its evidence", () => {
    const kept = keptChecklist(
      [
        {
          ...row("load:x"),
          label: "Read https://crm.example.com/leads?token=s3cret",
          evidence: ["x.json: hidden = true"],
        },
        { ...row("item"), status: "fail", reason: "Hidden from the widget." },
      ],
      "withhold",
    );
    expect(kept.map((r) => r.id)).toEqual(["load:x", "item"]);
    expect(kept[0]).not.toHaveProperty("evidence");
    expect(kept[0]?.label).not.toContain("s3cret");
    expect(kept[1]).toMatchObject({
      status: "fail",
      reason: "Hidden from the widget.",
    });
  });
});
