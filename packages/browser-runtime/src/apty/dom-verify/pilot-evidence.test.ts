import { describe, expect, it } from "vitest";
import {
  capture,
  page,
  profile,
  run,
  values,
} from "../dom-config/__tests__/fixtures";
import { buildDomConfigReport } from "../dom-config/build-report";
import type {
  DomConfigReport,
  RuleVerificationStatus,
} from "../dom-config/types";
import type { DriftResult } from "./drift";
import { PILOT_EVIDENCE_SCHEMA, pilotEvidence } from "./pilot-evidence";

const STATE = "https://erp.example.test/orders/:id";

const verified = (status: RuleVerificationStatus) => ({
  status,
  rescued: 2,
  harmed: status === "accepted" ? 0 : 1,
  states: [STATE],
});

const base = buildDomConfigReport(
  capture([
    page("p1", [
      run(
        "initial",
        profile({
          id: values("ui-id-1", "win3-save-button", "home"),
          class: values("row even", "panel"),
        }),
      ),
      run(
        "after-reload",
        profile({
          id: values("ui-id-2", "win7-save-button", "home"),
          class: values("row even", "panel"),
        }),
      ),
    ]),
  ]),
);

const template = base.rules[0]!;
const report: DomConfigReport = {
  ...base,
  rules: [
    { ...template, id: "r-acc", verification: verified("accepted") },
    { ...template, id: "r-off", verification: verified("accepted") },
    { ...template, id: "r-rev", verification: verified("review") },
    { ...template, id: "r-none" },
  ],
  partialSelectors: [
    {
      id: "p-row",
      attribute: "id",
      pattern: "^win\\d+-",
      keeps: "end",
      reason: "digits",
      pages: [STATE],
      coveredValueCount: 2,
      elementCount: 1,
      exampleValues: ["win3-save-button"],
      exampleParts: ["save-button"],
      stableMatches: 0,
      verification: verified("review"),
    },
  ],
  verification: {
    status: "complete",
    accepted: 2,
    review: 2,
    rejected: 0,
    notVerified: 1,
    states: [
      {
        stateKey: STATE,
        status: "verified",
        configsChecked: 4,
        elements: 10,
        partial: false,
      },
    ],
    combinedPasses: 1,
  },
};

const drift: DriftResult = {
  breaking: 2,
  states: [
    {
      stateKey: STATE,
      status: "checked",
      checked: 9,
      absent: 1,
      notCheckable: 0,
      breaking: [
        {
          tag: "button",
          role: "button",
          selector: "button.save-btn",
          verdict: "NOT_RESOLVED",
        },
        {
          tag: "input",
          role: "textbox",
          selector: 'input[name="jane.doe@example.test"]',
          verdict: "WRONG_TARGET",
        },
      ],
    },
    {
      stateKey: "Typed page name",
      status: "failed",
      reason: "Could not establish connection to tab 42",
      checked: 0,
      absent: 0,
      notCheckable: 0,
      breaking: [],
    },
  ],
};

describe("pilotEvidence", () => {
  const evidence = pilotEvidence({
    report,
    choices: { "r-off": false, "p-row": true },
    drift,
    generatedAt: new Date("2026-12-01T00:00:00Z"),
  });

  it("lists every verified rule and row with whether the SE's ticks export it", () => {
    expect(evidence.schema).toBe(PILOT_EVIDENCE_SCHEMA);
    expect(
      evidence.domConfig?.rules.map(({ id, kind, status, exported }) => [
        id,
        kind,
        status,
        exported,
      ]),
    ).toEqual([
      ["r-acc", "rule", "accepted", true],
      ["r-off", "rule", "accepted", false],
      ["r-rev", "rule", "review", false],
      ["p-row", "partial-selector", "review", true],
    ]);
    expect(evidence.domConfig?.verification).toEqual({
      status: "complete",
      accepted: 2,
      review: 2,
      rejected: 0,
      notVerified: 1,
      combinedPasses: 1,
    });
  });

  it("keys rules and drift states by the same hash, never by the state's URL shape or name", () => {
    const ruleState = evidence.domConfig?.rules[0]?.states[0];
    expect(ruleState).toMatch(/^[0-9a-f]{1,8}$/);
    expect(evidence.drift?.states[0]?.stateKey).toBe(ruleState);
    const text = JSON.stringify(evidence);
    expect(text).not.toContain("example.test/orders");
    expect(text).not.toContain("Typed page name");
  });

  it("drops a drift selector that is not identifier-shaped and a failure reason that is free text", () => {
    const [checked, failed] = evidence.drift!.states;
    expect(checked?.breaking.map((b) => b.selector)).toEqual([
      "button.save-btn",
      null,
    ]);
    expect(failed?.reason).toBe("error");
    expect(JSON.stringify(evidence)).not.toMatch(/jane|tab 42/);
  });

  it("keeps the code of a state the drift check could not reach again", () => {
    const unreached = pilotEvidence({
      report,
      choices: {},
      drift: {
        ...drift,
        states: [
          {
            stateKey: "Typed page name",
            status: "failed",
            reason: "click-path-failed",
            checked: 0,
            absent: 0,
            notCheckable: 0,
            breaking: [],
          },
        ],
      },
    });
    expect(unreached.drift?.states[0]?.reason).toBe("click-path-failed");
  });

  it("has no DOM Config half before a verify sweep, nor after a skipped one, and no drift half before a check", () => {
    const { verification: _none, ...unverified } = report;
    expect(
      pilotEvidence({ report: unverified, choices: {}, drift: null }),
    ).toMatchObject({ domConfig: null, drift: null });
    expect(
      pilotEvidence({
        report: {
          ...report,
          verification: { ...report.verification!, status: "skipped" },
        },
        choices: {},
        drift: null,
      }).domConfig,
    ).toBeNull();
  });
});
