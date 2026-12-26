import type { AptyVersion } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import {
  environmentDiff4x,
  environmentDiff5x,
  withEnvironmentDiff,
} from "./environment-diff.js";

type Lists = Record<string, Record<string, unknown>>;
const APP = "0a000000-0000-7000-8000-000000000001";
const PRODUCTION = "0e000000-0000-7000-8000-000000000001";
const UAT = "0e000000-0000-7000-8000-000000000002";
const TOOLTIP_UAT = "The tooltip works in Production but not here";

async function run(
  version: AptyVersion,
  said: string,
  lists: Lists,
  envId?: string,
) {
  const readList = vi.fn(
    async (_app: string, env: string, file: string) => lists[env]?.[file],
  );
  const evidence = evidenceFrom(
    capture(version === "5.x" ? "content-5x" : "content-4x"),
  );
  const read = await withEnvironmentDiff(
    { ...evidence, ...(envId ? { envId } : {}) },
    {
      version,
      pageUrl:
        version === "5.x"
          ? "https://uat.crm.example.com/leads"
          : "https://crm.example.com/leads",
      said,
      readList,
    },
  );
  const pack = version === "5.x" ? environmentDiff5x : environmentDiff4x;
  const { rows } = pack.run({
    evidence: read,
    symptoms: ["S-TOOLTIP"],
    now: 0,
  });
  return { rows, readList };
}

const rule = (id: string, value: string) => ({
  id,
  name: "Sales users",
  definition: { value },
  updatedAt: id,
});

describe("ENV5-01: the environment the SE named beside the page's own", () => {
  const same = { "segment.json": [], "announcement.json": [] };

  it("says which rules differ, and leaves ids and dates out", async () => {
    const { rows, readList } = await run("5.x", TOOLTIP_UAT, {
      [UAT]: { ...same, "rule.json": [rule("a", "sales"), { name: "Old" }] },
      [PRODUCTION]: {
        ...same,
        "rule.json": [rule("b", "sale"), { name: "New" }],
      },
    });
    expect(readList).toHaveBeenCalledWith(APP, PRODUCTION, "rule.json");
    const row = rows.find((r) => r.label.startsWith("The rules"));
    expect(row).toMatchObject({ ruleId: "ENV5-01", status: "info" });
    expect(row?.reason).toContain("Only in Production: “New”.");
    expect(row?.reason).toContain("Only in UAT: “Old”.");
    expect(row?.reason).toContain("In both, but not the same: “Sales users”.");

    const equal = await run("5.x", TOOLTIP_UAT, {
      [UAT]: { ...same, "rule.json": [rule("a", "sales")] },
      [PRODUCTION]: { ...same, "rule.json": [rule("b", "sales")] },
    });
    expect(equal.rows.map((r) => r.status)).toEqual(["pass", "pass", "pass"]);
  });

  it("a file read in one environment only is not compared", async () => {
    const { rows } = await run("5.x", TOOLTIP_UAT, { [UAT]: same });
    expect(rows.map((r) => r.status)).toEqual([
      "unknown",
      "unknown",
      "unknown",
    ]);
  });

  it.each([
    "The tooltip does not show",
    "The tooltip does not show in UAT",
    "We went live and the tooltip does not show",
  ])("reads nothing more for: %s", async (said) => {
    const { rows, readList } = await run("5.x", said, {});
    expect(readList).not.toHaveBeenCalled();
    expect(rows).toEqual([]);
  });

  it.each([
    "It works in live",
    "prod is fine",
    "ok on the live site",
  ])("knows Production by its other names: %s", async (said) => {
    expect((await run("5.x", said, {})).readList).toHaveBeenCalled();
  });
});

describe("ENV4-01: 4.x compares what is published per environment", () => {
  it("finds the segment script missing from this environment", async () => {
    const { rows, readList } = await run(
      "4.x",
      "The language is wrong here, UAT is right",
      {
        1: { "segment-js.js": "", "announcement.json": [] },
        2: { "segment-js.js": "return {}", "announcement.json": [] },
      },
      "1",
    );
    expect(readList.mock.calls.map(([, , file]) => file)).not.toContain(
      "segments.json",
    );
    expect(
      rows.find((r) => r.label.startsWith("The segment script"))?.reason,
    ).toContain("UAT has a segment script and Production has none.");
    expect(rows.some((r) => r.label.includes("are one set for"))).toBe(true);
  });
});
