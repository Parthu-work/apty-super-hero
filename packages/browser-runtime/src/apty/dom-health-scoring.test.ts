import type {
  DomHealthSnapshot,
  ElementSelectorReport,
} from "@apty/dom-snapshot";
import { AUDIT_PROFILE_NAME } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import {
  buildDomHealthAuditResult,
  determineEvidenceState,
  scoreDelta,
  scoreModelOf,
  scoresComparable,
  virtualizedListCap,
} from "./dom-health-scoring";
import type { FrameAccessibilitySummary } from "./frame-tree";

function makeReport(
  overrides: Partial<ElementSelectorReport> = {},
): ElementSelectorReport {
  return {
    tagName: "button",
    classification: "interactive",
    attributes: { dataAttributes: {} },
    outcome: "DIRECT_SUCCESS",
    strategy: "direct",
    bestSelector: "#x",
    matchCount: 1,
    ancestorDepthUsed: 0,
    usesPositionalSelector: false,
    dynamicAttributeNames: [],
    stableAttributeNames: ["id"],
    winningAttribute: "id",
    hasAccessibleName: true,
    hitTest: { pointsPassed: 9, classification: "fully-targetable" },
    stability: "DIRECT_STABLE",
    ...overrides,
  };
}

function aggregateSelectorAnalysis(reports: ElementSelectorReport[]) {
  const agg = {
    totalAnalyzed: reports.length,
    directSuccess: 0,
    recoveredByIgnore: 0,
    recoveredByPartial: 0,
    recoveredByContext: 0,
    positionalOnly: 0,
    ambiguous: 0,
    wrongTarget: 0,
    notResolved: 0,
    inaccessible: 0,
  };
  for (const r of reports) {
    switch (r.outcome) {
      case "DIRECT_SUCCESS":
        agg.directSuccess++;
        break;
      case "RECOVERED_BY_IGNORE":
        agg.recoveredByIgnore++;
        break;
      case "RECOVERED_BY_PARTIAL":
        agg.recoveredByPartial++;
        break;
      case "RECOVERED_BY_CONTEXT":
        agg.recoveredByContext++;
        break;
      case "POSITIONAL_ONLY":
        agg.positionalOnly++;
        break;
      case "AMBIGUOUS":
        agg.ambiguous++;
        break;
      case "WRONG_TARGET":
        agg.wrongTarget++;
        break;
      case "NOT_RESOLVED":
        agg.notResolved++;
        break;
      case "INACCESSIBLE":
        agg.inaccessible++;
        break;
    }
  }
  return agg;
}

function aggregateStability(reports: ElementSelectorReport[]) {
  const tracked = reports.filter(
    (r) => r.stability !== "UNKNOWN" && r.stability !== "NEW",
  );
  return {
    trackedFromPrevious: tracked.length,
    directStable: tracked.filter((r) => r.stability === "DIRECT_STABLE").length,
    recoveredStable: tracked.filter((r) => r.stability === "RECOVERED_STABLE")
      .length,
    positionalStable: tracked.filter((r) => r.stability === "POSITIONAL_STABLE")
      .length,
    wrongTarget: tracked.filter((r) => r.stability === "WRONG_TARGET").length,
    notResolved: tracked.filter((r) => r.stability === "NOT_RESOLVED").length,
    detached: reports.filter((r) => r.stability === "DETACHED").length,
    new: reports.filter((r) => r.stability === "NEW").length,
    unknown: reports.filter((r) => r.stability === "UNKNOWN").length,
    nodeReplacedButLogicallyStable: 0,
    ambiguous: reports.filter((r) => r.stability === "AMBIGUOUS").length,
    inaccessible: reports.filter((r) => r.stability === "INACCESSIBLE").length,
  };
}

function aggregateHitTesting(reports: ElementSelectorReport[]) {
  const tested = reports.filter((r) => r.hitTest);
  return {
    tested: tested.length,
    fullyTargetable: tested.filter(
      (r) => r.hitTest?.classification === "fully-targetable",
    ).length,
    partiallyTargetable: tested.filter(
      (r) => r.hitTest?.classification === "partially-targetable",
    ).length,
    mostlyOccluded: tested.filter(
      (r) => r.hitTest?.classification === "mostly-occluded",
    ).length,
    fullyOccluded: tested.filter(
      (r) => r.hitTest?.classification === "fully-occluded",
    ).length,
    zeroSize: tested.filter((r) => r.hitTest?.classification === "zero-size")
      .length,
    outsideViewport: tested.filter(
      (r) => r.hitTest?.classification === "outside-viewport",
    ).length,
    hidden: tested.filter((r) => r.hitTest?.classification === "hidden").length,
  };
}

function makeSnapshot(
  reports: ElementSelectorReport[],
  overrides: Partial<DomHealthSnapshot> = {},
): DomHealthSnapshot {
  return {
    collectedAt: Date.now(),
    url: "https://example.com/app",
    title: "Test App",
    counts: {
      totalElements: 100,
      interactiveElements: reports.length,
      buttons: reports.length,
      inputs: 0,
      selects: 0,
      textareas: 0,
      links: 0,
      forms: 0,
      contentEditable: 0,
    },
    elementUniverse: {
      totalElements: 100,
      meaningfulElements: 100,
      interactiveElements: reports.length,
      hiddenElements: 0,
      inaccessibleElements: 0,
      iframeElements: 0,
      shadowDomElements: 0,
    },
    elementReports: reports,
    analysisCoverage: {
      candidatesFound: reports.length,
      candidatesAnalyzed: reports.length,
      capped: false,
      capReason: null,
    },
    selectorAnalysis: aggregateSelectorAnalysis(reports),
    dynamicAttributes: {
      idsObserved: 0,
      idsDynamicByHeuristic: 0,
      idsChangedAcrossSnapshots: 0,
      classesObserved: 0,
      classesDynamicByHeuristic: 0,
      classesChangedAcrossSnapshots: 0,
      hasMultiSnapshotEvidence: reports.some((r) => r.stability !== "UNKNOWN"),
    },
    stability: aggregateStability(reports),
    hitTesting: aggregateHitTesting(reports),
    ancestorTraversal: {
      contextualRecoveryCount: reports.filter((r) => r.strategy === "context")
        .length,
      deepTraversalCount: reports.filter((r) => r.ancestorDepthUsed >= 2)
        .length,
      maxAncestorDepthObserved: Math.max(
        0,
        ...reports.map((r) => r.ancestorDepthUsed),
      ),
    },
    positionalDependency: {
      positionalCount: reports.filter((r) => r.usesPositionalSelector).length,
      stableAcrossSnapshots: 0,
      changedAcrossSnapshots: 0,
    },
    accessibility: {
      totalInteractive: reports.length,
      missingAccessibleName: reports.filter((r) => !r.hasAccessibleName).length,
    },
    iframes: {
      total: 0,
      accessible: 0,
      crossOrigin: 0,
      byTag: { iframe: 0, frame: 0 },
    },
    shadowDom: { roots: 0, elements: 0 },
    zIndex: { maxZIndex: 0, highZIndexElementCount: 0 },
    ...overrides,
  };
}

describe("buildDomHealthAuditResult — determinism", () => {
  it("is deterministic — identical inputs always produce identical scores", () => {
    const snapshot = makeSnapshot([makeReport(), makeReport(), makeReport()]);
    const first = buildDomHealthAuditResult([snapshot, snapshot], "audit-a");
    const second = buildDomHealthAuditResult([snapshot, snapshot], "audit-b");

    expect(second.score).toBe(first.score);
    expect(second.metrics).toEqual(first.metrics);
    expect(second.grade).toBe(first.grade);
  });
});

describe("buildDomHealthAuditResult — the core regression: repeated non-unique attributes must not inflate the score", () => {
  it("does NOT give a high score to a DOM where every element shares the same non-unique id/class", () => {
    // Every element "has an id" and "has a class" — the old presence-based
    // scorer would have called this healthy. None of them are unique, so a
    // real selector-verification pass must fall back to positional
    // recovery for all of them, which is exactly what should suppress the
    // score.
    const reports = Array.from({ length: 30 }, () =>
      makeReport({
        outcome: "POSITIONAL_ONLY",
        strategy: "positional",
        usesPositionalSelector: true,
        ancestorDepthUsed: 2,
        bestSelector: "body > button:nth-of-type(1)",
        stability: "UNKNOWN",
      }),
    );
    const snapshot = makeSnapshot(reports);

    const result = buildDomHealthAuditResult([snapshot], "regression");

    expect(result.score).toBeLessThan(60);
    expect(["NEEDS_ATTENTION", "HIGH_RISK", "FAIR"]).toContain(result.grade);
    expect(result.manualSelectorDependency).toBeGreaterThan(50);
  });

  it("scores a genuinely well-identified DOM highly", () => {
    const reports = Array.from({ length: 30 }, (_, i) =>
      makeReport({
        bestSelector: `[data-testid="action-${i}"]`,
        stableAttributeNames: ["data-testid"],
      }),
    );
    const snapshot = makeSnapshot(reports);

    const result = buildDomHealthAuditResult([snapshot, snapshot], "good-dom");

    expect(result.score).toBeGreaterThanOrEqual(85);
    expect(["EXCELLENT", "GOOD"]).toContain(result.grade);
  });
});

describe("buildDomHealthAuditResult — selector stability", () => {
  it("penalizes the score when previously-resolved selectors break across snapshots", () => {
    const stableReports = Array.from({ length: 20 }, () =>
      makeReport({ stability: "DIRECT_STABLE" }),
    );
    const unstableReports = Array.from({ length: 20 }, () =>
      makeReport({ stability: "NOT_RESOLVED" }),
    );

    const stableResult = buildDomHealthAuditResult(
      [makeSnapshot(stableReports), makeSnapshot(stableReports)],
      "stable",
    );
    const unstableResult = buildDomHealthAuditResult(
      [makeSnapshot(unstableReports), makeSnapshot(unstableReports)],
      "unstable",
    );

    expect(unstableResult.score).toBeLessThan(stableResult.score);
    expect(unstableResult.metrics.selectorStability).toBeLessThan(
      stableResult.metrics.selectorStability,
    );
  });
});

describe("buildDomHealthAuditResult — ambiguity and wrong-target risk", () => {
  it("never treats an AMBIGUOUS or WRONG_TARGET outcome as a success", () => {
    const reports = [
      makeReport({ outcome: "AMBIGUOUS", bestSelector: null, matchCount: 4 }),
      makeReport({
        outcome: "WRONG_TARGET",
        bestSelector: null,
        matchCount: 1,
      }),
      makeReport(),
    ];
    const snapshot = makeSnapshot(reports);

    const result = buildDomHealthAuditResult([snapshot], "ambiguous");

    expect(result.metricDetails.automaticSelection.directSuccess).toBe(1);
    expect(result.metrics.ambiguityRisk).toBeLessThan(100);
  });
});

describe("buildDomHealthAuditResult — hit testing", () => {
  it("reduces the score when many elements fail hit testing despite unique selectors", () => {
    const reports = Array.from({ length: 10 }, () =>
      makeReport({
        hitTest: { pointsPassed: 0, classification: "fully-occluded" },
      }),
    );
    const snapshot = makeSnapshot(reports);

    const result = buildDomHealthAuditResult([snapshot], "occluded");

    expect(result.metrics.hitTestTargetability).toBeLessThan(50);
    // Even though every selector resolved uniquely, hit-test failure must
    // still reduce the overall score — a perfect selector on an
    // unclickable element is not healthy. hitTestTargetability carries an
    // 8% weight, so a total wipeout on it alone caps the score below 100.
    expect(result.score).toBeLessThan(95);
    expect(result.risks.map((r) => r.id)).toContain("hit-test-failures");
  });
});

describe("buildDomHealthAuditResult — hidden elements in hit testing", () => {
  it("leaves elements hidden when sampled out of the metric, and says how many", () => {
    const reports = [
      ...Array.from({ length: 6 }, () => makeReport()),
      ...Array.from({ length: 2 }, () =>
        makeReport({
          hitTest: { pointsPassed: 0, classification: "fully-occluded" },
        }),
      ),
      ...Array.from({ length: 12 }, () =>
        makeReport({ hitTest: { pointsPassed: 0, classification: "hidden" } }),
      ),
    ];

    const result = buildDomHealthAuditResult([makeSnapshot(reports)], "hidden");

    // 6 of the 8 visible elements are reachable; the 12 hidden ones are not counted.
    expect(result.metrics.hitTestTargetability).toBe(75);
    expect(result.metricDetails.hitTestTargetability).toMatchObject({
      tested: 20,
      hidden: 12,
      notTargetable: 2,
    });
    expect(
      result.risks.find((r) => r.id === "hit-test-failures")?.evidence,
    ).toBe(
      "2 of 8 visible tested elements were covered, zero-size, or outside the viewport at the sampled points. 12 element(s) hidden when sampled (closed menus, inactive tabs) are not counted.",
    );
  });
});

describe("buildDomHealthAuditResult — DOM volatility", () => {
  it("penalizes a large relative element-count swing between snapshots", () => {
    const reports = Array.from({ length: 10 }, () => makeReport());
    const before = makeSnapshot(reports, {
      counts: { ...makeSnapshot(reports).counts, totalElements: 100 },
    });
    const after = makeSnapshot(reports, {
      counts: { ...makeSnapshot(reports).counts, totalElements: 400 },
    });

    const result = buildDomHealthAuditResult([before, after], "volatile");

    expect(result.metrics.domVolatility).toBeLessThan(70);
  });
});

describe("buildDomHealthAuditResult — confidence", () => {
  it("reports LOW confidence when nothing could be analyzed, and never a fabricated healthy score", () => {
    const snapshot = makeSnapshot([]);
    const result = buildDomHealthAuditResult([snapshot], "empty");

    expect(result.confidence).toBe("LOW");
    // The regression this locks in: totalAnalyzed === 0 must never produce
    // a ~90+ composite score just because every per-metric percentage's
    // zero-denominator default happens to be 100.
    expect(result.score).toBeNull();
    expect(result.grade).toBe("NOT_ASSESSED");
    expect(result.evidenceState).toBe("NO_EVIDENCE");
  });

  it("reports HIGH confidence with a large, multi-snapshot, mostly-tracked sample", () => {
    const reports = Array.from({ length: 40 }, () =>
      makeReport({ stability: "DIRECT_STABLE" }),
    );
    const snapshot = makeSnapshot(reports);

    const result = buildDomHealthAuditResult(
      [snapshot, snapshot, snapshot],
      "confident",
    );

    expect(result.confidence).toBe("HIGH");
  });

  it("never reports HIGH confidence from a single snapshot", () => {
    const reports = Array.from({ length: 40 }, () => makeReport());
    const snapshot = makeSnapshot(reports);

    const result = buildDomHealthAuditResult([snapshot], "single-snapshot");

    expect(result.confidence).not.toBe("HIGH");
  });
});

describe("buildDomHealthAuditResult — scope and coverage are honest", () => {
  it("always reports scope 'page', never 'application', for a single-page audit", () => {
    const snapshot = makeSnapshot([makeReport()]);
    const result = buildDomHealthAuditResult([snapshot], "scope-check");

    expect(result.scope).toBe("page");
    expect(result.coverage.snapshotsCompared).toBe(1);
  });
});

describe("determineEvidenceState — the forensic-audit RC-3 fix", () => {
  const healthy: FrameAccessibilitySummary = {
    framesTotal: 1,
    framesAccessible: 1,
    framesFailed: 0,
    framesInaccessible: 0,
  };

  it("is HEALTHY_EVIDENCE when real elements were analyzed and every frame answered", () => {
    expect(determineEvidenceState(10, healthy)).toBe("HEALTHY_EVIDENCE");
  });

  it("is NO_EVIDENCE — never a healthy default — when nothing was analyzed but every frame answered", () => {
    expect(determineEvidenceState(0, healthy)).toBe("NO_EVIDENCE");
  });

  it("is FAILED when not even one frame could be reached", () => {
    const noFramesReached: FrameAccessibilitySummary = {
      framesTotal: 3,
      framesAccessible: 0,
      framesFailed: 3,
      framesInaccessible: 0,
    };
    expect(determineEvidenceState(0, noFramesReached)).toBe("FAILED");
    // Even if a stray count somehow suggested elements were seen, zero
    // reachable frames means there is no real evidence — FAILED wins.
    expect(determineEvidenceState(5, noFramesReached)).toBe("FAILED");
  });

  it("is INACCESSIBLE when zero elements were found AND coverage is known to be incomplete", () => {
    const partiallyReached: FrameAccessibilitySummary = {
      framesTotal: 3,
      framesAccessible: 2,
      framesFailed: 1,
      framesInaccessible: 0,
    };
    expect(determineEvidenceState(0, partiallyReached)).toBe("INACCESSIBLE");
  });

  it("is PARTIAL_EVIDENCE when real elements were found but coverage is incomplete", () => {
    const partiallyReached: FrameAccessibilitySummary = {
      framesTotal: 3,
      framesAccessible: 2,
      framesFailed: 1,
      framesInaccessible: 0,
    };
    expect(determineEvidenceState(10, partiallyReached)).toBe(
      "PARTIAL_EVIDENCE",
    );
  });
});

describe("buildDomHealthAuditResult — evidence state gates the score end to end", () => {
  it("never reports a healthy-looking score when every frame failed to respond", () => {
    const snapshot = makeSnapshot([]);
    const noFramesReached: FrameAccessibilitySummary = {
      framesTotal: 2,
      framesAccessible: 0,
      framesFailed: 2,
      framesInaccessible: 0,
    };

    const result = buildDomHealthAuditResult(
      [snapshot],
      "failed",
      noFramesReached,
    );

    expect(result.score).toBeNull();
    expect(result.grade).toBe("NOT_ASSESSED");
    expect(result.evidenceState).toBe("FAILED");
    expect(result.confidence).toBe("LOW");
    expect(result.risks[0]?.id).toBe("evidence-failed");
  });

  it("surfaces the actual per-frame failure reason in the evidence text, not just a bare count", () => {
    const snapshot = makeSnapshot([]);
    const noFramesReached: FrameAccessibilitySummary = {
      framesTotal: 2,
      framesAccessible: 0,
      framesFailed: 2,
      framesInaccessible: 0,
      sampleFailureReasons: [
        "Could not establish connection. Receiving end does not exist.",
      ],
    };

    const result = buildDomHealthAuditResult(
      [snapshot],
      "failed",
      noFramesReached,
    );

    expect(result.risks[0]?.evidence).toContain(
      "Could not establish connection. Receiving end does not exist.",
    );
  });

  it("omits the reason suffix entirely when no sample reasons were collected (never shows an empty 'Reason(s) reported:')", () => {
    const snapshot = makeSnapshot([]);
    const noFramesReached: FrameAccessibilitySummary = {
      framesTotal: 2,
      framesAccessible: 0,
      framesFailed: 2,
      framesInaccessible: 0,
    };

    const result = buildDomHealthAuditResult(
      [snapshot],
      "failed",
      noFramesReached,
    );

    expect(result.risks[0]?.evidence).not.toContain("Reason(s) reported");
  });

  it("still reports a real score for the frames that DID respond when others did not (PARTIAL_EVIDENCE)", () => {
    const reports = Array.from({ length: 20 }, () => makeReport());
    const snapshot = makeSnapshot(reports);
    const partiallyReached: FrameAccessibilitySummary = {
      framesTotal: 2,
      framesAccessible: 1,
      framesFailed: 1,
      framesInaccessible: 0,
    };

    const result = buildDomHealthAuditResult(
      [snapshot],
      "partial",
      partiallyReached,
    );

    expect(result.score).not.toBeNull();
    expect(result.evidenceState).toBe("PARTIAL_EVIDENCE");
    expect(result.risks.some((r) => r.id === "evidence-partial")).toBe(true);
  });
});

describe("virtualized lists (B4)", () => {
  const goodReports = () =>
    Array.from({ length: 30 }, (_, i) =>
      makeReport({
        bestSelector: `[data-testid="action-${i}"]`,
        stableAttributeNames: ["data-testid"],
      }),
    );
  const virtualized = (
    observedItems: number,
    declaredTotal: number | null,
  ) => ({
    containers: 1,
    observedItems,
    declaredTotal,
    samples: [],
  });

  it.each([
    ["most rows unseen", virtualized(20, 1000), "LOW"],
    ["most rows seen", virtualized(80, 100), "MEDIUM"],
    ["an unknown total", virtualized(20, null), "MEDIUM"],
  ])("caps confidence for %s", (_label, summary, cap) => {
    expect(virtualizedListCap(summary)?.cap).toBe(cap);
  });

  it("does not cap a page without virtualized lists", () => {
    expect(virtualizedListCap(undefined)).toBeNull();
    expect(
      virtualizedListCap({ ...virtualized(0, 0), containers: 0 }),
    ).toBeNull();
  });

  it("reports partial coverage with a reason instead of a clean pass", () => {
    const snapshot = makeSnapshot(goodReports(), {
      virtualized: virtualized(20, 1000),
    });

    const result = buildDomHealthAuditResult([snapshot, snapshot], "virt");

    expect(result.confidence).toBe("LOW");
    expect(result.confidenceCaps).toContain(
      "1 virtualized list(s) render 20 of 1000 declared rows; the other 980 were not audited.",
    );
    expect(result.risks.map((r) => r.id)).toContain(
      "virtualized-list-partial-coverage",
    );
    expect(result.virtualized.declaredTotal).toBe(1000);
  });

  it("leaves a page without them as it was", () => {
    const snapshot = makeSnapshot(goodReports());
    const result = buildDomHealthAuditResult([snapshot, snapshot], "plain");
    expect(result.risks.map((r) => r.id)).not.toContain(
      "virtualized-list-partial-coverage",
    );
    expect(result.virtualized.containers).toBe(0);
  });
});

describe("selection profile and score model (B10)", () => {
  it("records the profile the snapshot was selected with, and the score model", () => {
    const result = buildDomHealthAuditResult(
      [makeSnapshot([makeReport()], { selectionProfile: "apty-default" })],
      "a",
    );

    expect(result.selectorConfiguration.selectionProfile).toBe("apty-default");
    expect(result.scoreModel).toBe("legacy-b10");
  });

  it("reads a snapshot from before profiles as assumed-configured, never as Apty's defaults", () => {
    const result = buildDomHealthAuditResult(
      [makeSnapshot([makeReport()])],
      "a",
    );

    expect(result.selectorConfiguration).toMatchObject({
      selectionProfile: "assumed-configured",
      profile: AUDIT_PROFILE_NAME,
    });
  });

  it("never compares results of different score models; a stored result without one is legacy", () => {
    const current = { scoreModel: "legacy-b10" as const };

    expect(scoreModelOf({})).toBe("legacy");
    expect(scoresComparable(current, { scoreModel: "legacy-b10" })).toBe(true);
    expect(scoresComparable(current, {})).toBe(false);
    expect(scoreDelta({ ...current, score: 80 }, { score: 60 })).toBeNull();
    expect(
      scoreDelta(
        { ...current, score: 80 },
        { scoreModel: "legacy-b10", score: 60 },
      ),
    ).toBe(20);
  });
});
