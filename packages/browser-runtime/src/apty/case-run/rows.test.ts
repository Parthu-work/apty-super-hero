import type { ChecklistRow, Intake } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { contextRow, createRowChannel, loadRow } from "./rows.js";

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
