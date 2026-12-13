import { memoryRecords } from "@apty/browser-runtime/storage/memory-records-test-utils";
import { describe, expect, it } from "vitest";
import { createCaptureKeeper } from "./capture-keeper";

const CAPTURE = {
  applicationName: "FIXTURE app",
  pages: [{ pageId: "/orders", label: "/orders", runs: [] }],
};

describe("createCaptureKeeper (KB-RAG K26 C1)", () => {
  const at = (iso: string) => () => new Date(iso);

  it("keeps what it is given, minimised with its salt, with when it was saved", async () => {
    const records = memoryRecords();
    const keeper = createCaptureKeeper({
      records,
      now: at("2026-11-13T10:00:00.000Z"),
      policy: async () => ({ kind: "none" }),
      salt: () => "salt-1",
    });
    const kept = {
      capture: CAPTURE,
      outcome: null,
      coverageMarks: {},
      crawlMs: null,
      crawlOptions: null,
    };
    await keeper.save(kept as never);
    expect(await records.get("held")).toEqual({
      ...kept,
      capture: {
        ...CAPTURE,
        minimised: { salt: "salt-1", values: {}, cut: [] },
      },
      savedAt: "2026-11-13T10:00:00.000Z",
    });
    expect(await keeper.load()).toMatchObject({ capture: CAPTURE });
  });

  it("deletes an expired capture when it opens, without a load (B16)", async () => {
    const records = memoryRecords();
    await records.putAll([
      ["held", { savedAt: "2026-10-01T10:00:00.000Z", capture: CAPTURE }],
    ]);
    const keeper = createCaptureKeeper({
      records,
      now: at("2026-11-13T10:00:00.000Z"),
      policy: async () => ({ kind: "none" }),
    });
    await keeper.opened;
    expect(await records.get("held")).toBeUndefined();
  });

  it("stores neither an email from a title nor a name from an aria-label, in the capture or the crawl's result (B16)", async () => {
    const records = memoryRecords();
    const keeper = createCaptureKeeper({
      records,
      policy: async () => ({ kind: "none" }),
    });
    const run = {
      meta: {
        label: "initial",
        aptyPresent: false,
        extensionNoisePresent: false,
      },
      profile: {
        tags: { div: 2 },
        attributes: {
          title: { "Mail jane.doe@example.com": 1 },
          "aria-label": { "Jane Doe": 1 },
          "data-owner": { "jane.doe42@example.com": 1, "row-12345": 1 },
        },
      },
    };
    const capture = {
      applicationName: "FIXTURE app",
      pages: [{ pageId: "/orders", label: "/orders", runs: [run] }],
    };
    await keeper.save({
      capture,
      outcome: {
        available: true,
        capture,
        inventory: [],
        states: [
          {
            pageId: "/orders",
            runs: [run],
            frames: [],
            revisitIssue: null,
            failedRuns: [],
          },
        ],
        limitsReached: { maxPages: false, maxTotalMs: false },
        aborted: false,
        returnedToSeed: { success: true, reason: null },
        report: { pages: [{ diffs: ["Jane Doe"] }] },
        markdown: "| Jane Doe |",
      },
      coverageMarks: {},
      crawlMs: 10,
      crawlOptions: null,
    } as never);
    const stored = JSON.stringify(await records.get("held"));
    expect(stored).not.toContain("jane.doe@example.com");
    expect(stored).not.toContain("Jane Doe");
    expect(stored).not.toContain("jane.doe");
    expect(stored).not.toContain("example.com");
    expect(stored).toContain('"label":"initial"');
  });

  it("keeps a click path only when its start URL may be kept", async () => {
    const records = memoryRecords();
    const keeper = createCaptureKeeper({
      records,
      policy: async () => ({ kind: "none" }),
    });
    const path = (startUrl: string) => ({
      startUrl,
      startFingerprint: "f0",
      salt: "s",
      steps: [
        {
          frameKey: "top",
          domPath: "html:nth-of-type(1) > body:nth-of-type(1)",
          targetId: "t1",
          fingerprint: "f1",
        },
      ],
    });
    const visit = (pageId: string, startUrl: string) => ({
      pageId,
      url: null,
      clickPath: path(startUrl),
      runs: [],
      frames: [],
      revisitIssue: null,
      failedRuns: [],
    });
    await keeper.save({
      capture: CAPTURE,
      outcome: {
        available: true,
        capture: CAPTURE,
        inventory: [],
        states: [
          visit("menu", "https://app.test/#/home"),
          visit("chart", "https://app.test/patients/1234567/chart"),
        ],
        limitsReached: { maxPages: false, maxTotalMs: false },
        aborted: false,
        returnedToSeed: { success: true, reason: null },
        report: {},
        markdown: "",
      },
      coverageMarks: {},
      crawlMs: 10,
      crawlOptions: null,
    } as never);
    const kept = await keeper.load();
    expect(kept!.outcome!.states.map((s) => s.clickPath)).toEqual([
      path("https://app.test/#/home"),
      null,
    ]);
    expect(JSON.stringify(kept)).not.toContain("1234567");
  });

  it("deletes a capture past the policy's retention when it is read, and on discard", async () => {
    const records = memoryRecords();
    let now = "2026-11-13T10:00:00.000Z";
    const keeper = createCaptureKeeper({
      records,
      now: () => new Date(now),
      policy: async () => ({
        kind: "active",
        policy: { domConfigRetentionDays: 2 },
      }),
    });
    await keeper.save({ capture: CAPTURE } as never);
    now = "2026-11-15T09:59:00.000Z";
    expect(await keeper.load()).toBeDefined();
    now = "2026-11-15T10:01:00.000Z";
    expect(await keeper.load()).toBeUndefined();
    expect(await records.get("held")).toBeUndefined();

    await keeper.save({ capture: CAPTURE } as never);
    await keeper.discard();
    expect(await keeper.load()).toBeUndefined();
  });
});
