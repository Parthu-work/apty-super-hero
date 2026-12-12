import { describe, expect, it, vi } from "vitest";
import {
  matchingApplications,
  otherApplications4x,
  otherApplications5x,
  withOtherApplications,
} from "./other-applications";
import type { ClientEvidence } from "./types";

const PAGE = "https://crm.example.test/leads/42";
const APP_X = "0a000000-0000-7000-8000-00000000000a";
const APP_Y = "0b000000-0000-7000-8000-00000000000b";
const ENV_X = "0e000000-0000-7000-8000-00000000000a";
const ENV_Y = "0e000000-0000-7000-8000-00000000000b";

const ok = (name: string, json: unknown) => ({ name, status: "ok", json });

function evidence5x(
  workflows: string[],
  apps = [
    {
      id: APP_X,
      environments: [{ id: ENV_X, order: 1, urls: ["*crm.example.test/*"] }],
    },
    {
      id: APP_Y,
      environments: [
        { id: ENV_Y, order: 1, urls: ["*crm.example.test/leads*"] },
      ],
    },
  ],
): ClientEvidence {
  return {
    connection: { ok: true },
    observedNames: [],
    envId: `env-${ENV_X}`,
    files: {
      "app-urls.json": ok("app-urls.json", apps),
      "workflow.json": ok(
        "workflow.json",
        workflows.map((name, i) => ({ sourceId: `w${i}`, name })),
      ),
    },
  } as ClientEvidence;
}

function evidence4x(flows: string[], regexFlag = false): ClientEvidence {
  return {
    connection: { ok: true },
    observedNames: [],
    envId: "3",
    files: {
      "app-urls.json": ok("app-urls.json", [
        { id: 11, environments: { 3: { url: "*crm.example.test*" } } },
        { id: 12, environments: { 7: { url: "*crm.example.test/leads*" } } },
      ]),
      "flow.json": ok(
        "flow.json",
        flows.map((name, i) => ({ id: i + 1, name })),
      ),
      ...(regexFlag
        ? {
            "feature-flag.json": ok("feature-flag.json", {
              regExpUrl: { status: true },
            }),
          }
        : {}),
    },
  } as ClientEvidence;
}

const run = (
  pack: typeof otherApplications5x,
  evidence: ClientEvidence,
  query?: string,
) =>
  pack.run({
    evidence,
    symptoms: ["S-LAUNCH"],
    ...(query ? { query } : {}),
    now: 0,
  });

describe("matchingApplications (A-10)", () => {
  it("lists every matching 5.x application in file order", () => {
    expect(matchingApplications("5.x", evidence5x([]), PAGE)).toEqual([
      { applicationId: APP_X, environmentId: ENV_X },
      { applicationId: APP_Y, environmentId: ENV_Y },
    ]);
  });

  it("lists every matching 4.x application in file order", () => {
    expect(matchingApplications("4.x", evidence4x([]), PAGE)).toEqual([
      { applicationId: "11", environmentId: "3" },
      { applicationId: "12", environmentId: "7" },
    ]);
  });

  it("cannot tell the 4.x order when the regex flag is on and a pattern was not run", () => {
    expect(matchingApplications("4.x", evidence4x([], true), PAGE)).toBe(
      undefined,
    );
  });
});

describe("withOtherApplications and the group (A-10)", () => {
  it("says which application the 5.x player uses, with no extra request when the workflow is in it", async () => {
    const readList = vi.fn();
    const evidence = await withOtherApplications(evidence5x(["Take a tour"]), {
      version: "5.x",
      pageUrl: PAGE,
      query: "Take a tour",
      readList,
    });
    expect(readList).not.toHaveBeenCalled();
    const out = run(otherApplications5x, evidence, "Take a tour");
    expect(out.rows).toEqual([
      expect.objectContaining({
        ruleId: "CTX5-W5-03",
        status: "info",
        label:
          "This page matches application 0a000000 and application 0b000000; the player uses application 0a000000 (first in the list)",
      }),
    ]);
    expect(out.causes).toEqual([]);
  });

  it("names the cause when the 5.x workflow is only in the second application's list (one extra request)", async () => {
    const readList = vi.fn(async () => [
      { sourceId: "y1", name: "Take a tour" },
    ]);
    const evidence = await withOtherApplications(evidence5x(["Other"]), {
      version: "5.x",
      pageUrl: PAGE,
      query: "Take a tour",
      readList,
    });
    expect(readList).toHaveBeenCalledTimes(1);
    expect(readList).toHaveBeenCalledWith(APP_Y, ENV_Y, "workflow.json");
    const out = run(otherApplications5x, evidence, "Take a tour");
    expect(out.rows.map((r) => r.status)).toEqual(["info", "fail"]);
    expect(out.causes).toEqual([
      expect.objectContaining({
        ruleId: "CTX5-W5-03",
        kind: "issue",
        summary: expect.stringContaining(
          "the player uses application 0a000000, the first in app-urls.json",
        ),
      }),
    ]);
  });

  it("names no cause when the second application's list does not have it either, or could not be read", async () => {
    for (const list of [[{ sourceId: "y1", name: "Else" }], undefined]) {
      const evidence = await withOtherApplications(evidence5x(["Other"]), {
        version: "5.x",
        pageUrl: PAGE,
        query: "Take a tour",
        readList: async () => list,
      });
      const out = run(otherApplications5x, evidence, "Take a tour");
      expect(out.rows.map((r) => r.status)).toEqual(["info"]);
      expect(out.causes).toEqual([]);
    }
  });

  it("adds nothing when one application matches", async () => {
    const readList = vi.fn();
    const single = evidence5x(
      ["Other"],
      [
        {
          id: APP_X,
          environments: [
            { id: ENV_X, order: 1, urls: ["*crm.example.test/*"] },
          ],
        },
      ],
    );
    const evidence = await withOtherApplications(single, {
      version: "5.x",
      pageUrl: PAGE,
      query: "Take a tour",
      readList,
    });
    expect(readList).not.toHaveBeenCalled();
    expect(run(otherApplications5x, evidence, "Take a tour").rows).toEqual([]);
  });

  it("names the cause for a 4.x flow in the second application's flow.json", async () => {
    const readList = vi.fn(async () => [
      { id: 9, name: { en: "Take a tour" } },
    ]);
    const evidence = await withOtherApplications(evidence4x(["Other"]), {
      version: "4.x",
      pageUrl: PAGE,
      query: "Take a tour",
      readList,
    });
    expect(readList).toHaveBeenCalledWith("12", "7", "flow.json");
    const out = run(
      otherApplications4x as typeof otherApplications5x,
      evidence,
      "Take a tour",
    );
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["CTX4-P4-06", "info"],
      ["CTX4-P4-06", "fail"],
    ]);
  });

  it("does not read the second list when the files loaded are not the first application's", async () => {
    const readList = vi.fn();
    await withOtherApplications(
      { ...evidence5x(["Other"]), envId: `env-${ENV_Y}` },
      { version: "5.x", pageUrl: PAGE, query: "Take a tour", readList },
    );
    expect(readList).not.toHaveBeenCalled();
  });
});

describe("all three IDs given (WP15)", () => {
  it("says page address matching was not checked, and reads no other list", async () => {
    const readList = vi.fn();
    const given = { ...evidence5x(["Other"]), files: {} };
    for (const [pack, version, ruleId] of [
      [otherApplications5x, "5.x", "CTX5-IDS"],
      [otherApplications4x, "4.x", "CTX4-IDS"],
    ] as const) {
      const evidence = await withOtherApplications(
        { ...given, idsGiven: { applicationId: "a", environmentId: "e" } },
        { version, pageUrl: PAGE, query: "Take a tour", readList },
      );
      const out = run(
        pack as typeof otherApplications5x,
        evidence,
        "Take a tour",
      );
      expect(out.rows).toEqual([
        expect.objectContaining({
          ruleId,
          status: "unknown",
          label: "Page address matching, because you gave the IDs",
        }),
      ]);
      expect(out.causes).toEqual([]);
    }
    expect(readList).not.toHaveBeenCalled();
  });
});

describe("A-10 for tooltips, launchers and validations (Phase 2 step 4)", () => {
  it("5.x: a tooltip only in the second application's tooltip.json is the cause, with one extra request", async () => {
    const base = evidence5x([]);
    const evidence: ClientEvidence = {
      ...base,
      files: {
        ...base.files,
        "tooltip.json": ok("tooltip.json", [{ id: "t1", name: "Other help" }]),
      },
    };
    const readList = vi.fn(async () => [
      { id: "t2", name: "Lead source help" },
    ]);
    const found = await withOtherApplications(evidence, {
      version: "5.x",
      pageUrl: PAGE,
      query: "Lead source help",
      symptoms: ["S-TOOLTIP"],
      readList,
    });
    expect(readList).toHaveBeenCalledTimes(1);
    expect(readList).toHaveBeenCalledWith(APP_Y, ENV_Y, "tooltip.json");
    const out = run(otherApplications5x, found, "Lead source help");
    expect(out.causes).toEqual([
      expect.objectContaining({
        ruleId: "CTX5-W5-03",
        summary: expect.stringContaining("so the tooltip is never loaded here"),
      }),
    ]);
    expect(otherApplications5x.files("5.x", "S-TOOLTIP")).toEqual([
      "app-urls.json",
      "tooltip.json",
    ]);
    expect(otherApplications4x.files("4.x", "S-VALIDATION")).toEqual([
      "app-urls.json",
      "validation.json",
    ]);
  });
});

describe("A-10 for the Phase 3 items (Phase 3 step 4)", () => {
  it("5.x: an announcement only in the second application's announcement.json is the cause", async () => {
    const base = evidence5x([]);
    const evidence: ClientEvidence = {
      ...base,
      files: {
        ...base.files,
        "announcement.json": ok("announcement.json", [
          { sourceId: "a1", name: "Other news" },
        ]),
      },
    };
    const readList = vi.fn(async () => [
      { sourceId: "a2", name: "Holiday hours" },
    ]);
    const found = await withOtherApplications(evidence, {
      version: "5.x",
      pageUrl: PAGE,
      query: "Holiday hours",
      symptoms: ["S-ANNOUNCE"],
      readList,
    });
    expect(readList).toHaveBeenCalledWith(APP_Y, ENV_Y, "announcement.json");
    expect(
      run(otherApplications5x, found, "Holiday hours").causes[0]?.summary,
    ).toContain("so the announcement is never loaded here");
  });

  it("4.x: knowledge content only in the second application's list, matched by its locale title", async () => {
    const base = evidence4x([]);
    const evidence: ClientEvidence = {
      ...base,
      files: {
        ...base.files,
        "knowledge-content.json": ok("knowledge-content.json", []),
      },
    };
    const readList = vi.fn(async () => [
      { id: 5, locales: { en: { message: "Expense policy" } } },
    ]);
    const found = await withOtherApplications(evidence, {
      version: "4.x",
      pageUrl: PAGE,
      query: "Expense policy",
      symptoms: ["S-KC"],
      readList,
    });
    expect(readList).toHaveBeenCalledWith("12", "7", "knowledge-content.json");
    expect(
      run(otherApplications4x, found, "Expense policy").causes[0]?.summary,
    ).toContain("so the knowledge content is never loaded here");
  });

  it("each kind looks in its own list; a symptom with no item looks in none", () => {
    const filesOf = (
      v: "4.x" | "5.x",
      s: Parameters<typeof otherApplications5x.files>[1],
    ) => (v === "5.x" ? otherApplications5x : otherApplications4x).files(v, s);
    expect(filesOf("5.x", "S-CHECKLIST")).toEqual([
      "app-urls.json",
      "checklist.json",
    ]);
    expect(filesOf("5.x", "S-KC")).toEqual([
      "app-urls.json",
      "knowledge-content.json",
    ]);
    expect(filesOf("4.x", "S-ONBOARD")).toEqual([
      "app-urls.json",
      "onboarding.json",
    ]);
    expect(filesOf("5.x", "S-REMIND")).toEqual([
      "app-urls.json",
      "workflow.json",
    ]);
    expect(filesOf("5.x", "S-LOGS")).toEqual([]);
    expect(filesOf("4.x", "S-LOCALE")).toEqual([]);
    expect(filesOf("4.x", "S-CHECKLIST")).toEqual([]);
  });
});
