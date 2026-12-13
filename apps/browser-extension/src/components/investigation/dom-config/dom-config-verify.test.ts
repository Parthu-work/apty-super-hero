import {
  type DomConfigReport,
  toAptyDomConfig,
} from "@apty/browser-runtime/apty/dom-config/index";
import { domConfigSchema } from "@apty/dom-snapshot";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRunDomConfigCapture = vi.hoisted(() => vi.fn());

vi.mock(
  "@apty/browser-runtime/apty/dom-config/index",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@apty/browser-runtime/apty/dom-config/index")
    >()),
    runDomConfigCapture: mockRunDomConfigCapture,
  }),
);

import { aptySettings, exportedReport } from "./copy-format";
import { createDomConfigStore, ruleChoicesOf } from "./dom-config-store";
import {
  clickAndManualOutcome,
  homePage,
  outcome,
  REPORTS_PAGE,
  TAB_ID,
  verifyWorld,
} from "./dom-config-test-fixtures";

function keeper() {
  return {
    opened: Promise.resolve(),
    save: vi.fn(async () => undefined),
    load: vi.fn(async () => undefined),
    discard: vi.fn(async () => undefined),
  };
}

async function heldStore() {
  mockRunDomConfigCapture.mockResolvedValue(outcome());
  const w = verifyWorld();
  const kept = keeper();
  const store = createDomConfigStore({
    keeper: kept,
    sweepDeps: () => w.deps,
    salt: () => "test-salt",
  });
  await store.start(TAB_ID);
  return { store, world: w, kept };
}

const verdictByAttribute = (report: DomConfigReport) =>
  Object.fromEntries(
    report.rules.map((r) => [
      r.conditions[0]!.attribute,
      [r.verification?.status, r.verification?.reason],
    ]),
  );

const statuses = (report: DomConfigReport) =>
  [...report.rules, ...report.partialSelectors].map(
    (r) => r.verification?.status,
  );

beforeEach(() => {
  vi.resetAllMocks();
});

describe("DOM Config v2 in the store", () => {
  it("verifies only with the flag on, then shows each rule's verdict and keeps the drift baseline", async () => {
    const { store, kept } = await heldStore();
    expect(await store.verify(TAB_ID)).toBe("off");

    store.setV2Enabled(true);
    expect(await store.verify(TAB_ID)).toBe("verified");

    const { report, verify, driftBaseline } = store.getState();
    expect(verify.phase).toBe("done");
    expect(report!.verification).toMatchObject({
      states: [{ status: "verified", configsChecked: expect.any(Number) }],
    });
    expect(report!.verification!.states[0]!.configsChecked).toBeGreaterThan(1);
    expect(verdictByAttribute(report!)).toEqual({
      href: ["accepted", undefined],
      "data-view-id": ["accepted", undefined],
      id: ["rejected", "no-effect"],
      "data-row-id": ["rejected", "no-effect"],
    });
    const counted =
      report!.verification!.accepted +
      report!.verification!.review +
      report!.verification!.rejected +
      report!.verification!.notVerified;
    expect(counted).toBe(statuses(report!).length);
    expect(driftBaseline).toMatchObject({
      salt: "test-salt",
      states: [{ url: "https://app.example.test/home" }],
    });
    expect(kept.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ drift: driftBaseline }),
    );
  });

  it("exports only accepted rules unless the SE unticks one, never a rejected one; with the flag off, exactly as before", async () => {
    const { store } = await heldStore();
    const flagOffReport = store.getState().report!;
    const flagOff = aptySettings(
      flagOffReport,
      ruleChoicesOf(store.getState()),
    );
    expect(flagOff).toEqual(
      toAptyDomConfig(
        exportedReport(flagOffReport, ruleChoicesOf(store.getState())),
      ),
    );

    store.setV2Enabled(true);
    await store.verify(TAB_ID);
    const report = store.getState().report!;
    const idOf = (attribute: string) =>
      report.rules.find((r) => r.conditions[0]!.attribute === attribute)!.id;
    const exportedAttributes = () =>
      exportedReport(report, ruleChoicesOf(store.getState())).rules.map(
        (r) => r.conditions[0]!.attribute,
      );
    expect(exportedAttributes()).toEqual(["href", "data-view-id"]);

    store.setRuleChoice(idOf("id"), true);
    store.setRuleChoice(idOf("data-view-id"), false);
    expect(exportedAttributes()).toEqual(["href"]);
    const settings = aptySettings(report, ruleChoicesOf(store.getState()));
    expect(settings.ignoreElementSelectionConditions).toMatchObject({
      left: { key: "href" },
    });
    expect(JSON.stringify(settings)).not.toMatch(/maxZIndex/);
    expect(
      exportedReport(report, ruleChoicesOf(store.getState())).effectiveConfig,
    ).toMatchObject({ baseline: "defaults", replacesBaselinePartial: false });

    store.setV2Enabled(false);
    expect(store.getState().report).toEqual(flagOffReport);
    // Back to what the flag-off defaults are for these two rules: main on, review off.
    store.setRuleChoice(idOf("id"), true);
    store.setRuleChoice(idOf("data-view-id"), false);
    expect(
      aptySettings(store.getState().report!, ruleChoicesOf(store.getState())),
    ).toEqual(flagOff);
  });

  it("skipping verification leaves every rule not verified and blocks the sweep; a new Baseline drops the last verdicts", async () => {
    const { store } = await heldStore();
    store.setV2Enabled(true);
    await store.verify(TAB_ID);
    store.setSkipVerification(true);
    expect(store.getState().report!.verification?.status).toBe("skipped");
    expect(new Set(statuses(store.getState().report!))).toEqual(
      new Set(["not-verified"]),
    );
    expect(await store.verify(TAB_ID)).toBe("off");

    store.setSkipVerification(false);
    expect(store.getState().report!.verification?.status).not.toBe("skipped");
    store.setTenantConfig(domConfigSchema({ attributePriority: ["name"] }));
    expect(store.getState().verify.phase).toBe("idle");
    expect(store.getState().report!.verification).toBeUndefined();
    expect(ruleChoicesOf(store.getState()).v2?.baseline.source).toBe("tenant");
  });

  it("puts the application type's preset under the Baseline, keeps its priority in the proposal, and drops the last verdicts", async () => {
    const { store } = await heldStore();
    store.setV2Enabled(true);
    await store.verify(TAB_ID);
    expect(store.getState().report!.verification).toBeDefined();

    store.setApplicationType("WORKDAY");
    const state = store.getState();
    expect(state.applicationType).toBe("WORKDAY");
    expect(state.verify.phase).toBe("idle");
    expect(state.report!.verification).toBeUndefined();
    expect(
      state
        .report!.attributePriority.entries.filter((e) => e.fromPreset)
        .map((e) => e.name),
    ).toEqual(expect.arrayContaining(["data-automation-id"]));
    expect(ruleChoicesOf(state).v2?.baseline.source).toBe("preset");

    store.setTenantConfig(domConfigSchema({ attributePriority: ["name"] }));
    const both = ruleChoicesOf(store.getState()).v2!.baseline;
    expect(both.source).toBe("preset+tenant");
    expect(both.schema.attributePriority).toEqual(["name"]);
    expect(
      JSON.stringify(both.schema.ignoreElementSelectionConditions),
    ).toContain("data-automation-id");

    store.clear();
    expect(store.getState().applicationType).toBe("WORKDAY");
    store.setApplicationType(null);
    expect(ruleChoicesOf(store.getState()).v2?.baseline.source).toBe("tenant");
  });

  it("checks for drift on a release that rebuilt its CSS-in-JS classes", async () => {
    const { store, world: w } = await heldStore();
    expect(await store.checkDrift(TAB_ID)).toBe("off");
    store.setV2Enabled(true);
    await store.verify(TAB_ID);

    w.release((n) => homePage(n, "zz9y8x"));
    expect(await store.checkDrift(TAB_ID)).toBe("checked");
    const result = store.getState().drift.result!;
    expect(result.states[0]).toMatchObject({ status: "checked" });
    expect(result.states[0]).toMatchObject({ checked: 6, notCheckable: 0 });
    const broken = result.states[0]!.breaking.map((b) => b.selector);
    expect(broken.every((selector) => !selector.includes("zz9y8x"))).toBe(true);
  });

  it("verifies the state a click reached and a page added by hand, keeps the path for drift, and says why the page without a URL was not", async () => {
    const w = verifyWorld({ menu: true });
    mockRunDomConfigCapture.mockResolvedValue(clickAndManualOutcome(w));
    const store = createDomConfigStore({
      keeper: keeper(),
      sweepDeps: () => w.deps,
      salt: () => "test-salt",
    });
    await store.start(TAB_ID);
    store.setV2Enabled(true);
    expect(await store.verify(TAB_ID)).toBe("verified");

    const { report, driftBaseline } = store.getState();
    expect(
      report!.verification!.states.map((s) => [s.stateKey, s.status, s.reason]),
    ).toEqual([
      ["https://app.example.test/home", "verified", undefined],
      [REPORTS_PAGE, "verified", undefined],
      ["Home by hand", "verified", undefined],
      ["Record", "unreachable", "needs-se-steps"],
    ]);
    expect(w.clicks.length).toBeGreaterThanOrEqual(2);
    expect(
      driftBaseline!.states.find((s) => s.stateKey === REPORTS_PAGE),
    ).toMatchObject({ url: null, clickPath: w.reportsPath() });

    w.clicks.length = 0;
    expect(await store.checkDrift(TAB_ID)).toBe("checked");
    const drift = store.getState().drift.result!;
    expect(drift.states.find((s) => s.stateKey === REPORTS_PAGE)).toMatchObject(
      { status: "checked" },
    );
    expect(w.clicks).toHaveLength(1);
  });
});
