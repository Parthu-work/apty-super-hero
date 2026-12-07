import type { CaseRunResult, Intake } from "@apty/agent-core";
import { afterEach, describe, expect, it } from "vitest";
import { forgetCaseIds, rememberCaseIds } from "./known-ids.js";
import { contextRow } from "./rows.js";
import {
  caseSupportText,
  checklistSupportText,
  supportClean,
} from "./support-copy.js";

const ID = "0d000000-0000-7000-8000-000000000002";
const caseRun: CaseRunResult = {
  status: "issues",
  headline: "Issues found, please fix all of these",
  version: "5.x",
  symptoms: ["S-LIST"],
  issues: [
    {
      ruleId: "CNV-03",
      group: "Item",
      kind: "issue",
      summary: `Workflow ${ID} is hidden from the widget on https://crm.example.com/leads?id=7.`,
      fix: "Clear Hide from widget, then publish.",
      evidence: [
        "workflow.json: hideFromWidget = true",
        "tenant-0f00/app-0a00/env-0e00/users/u-42.json: HTTP 404",
      ],
      subject: ID,
      cardPageId: "1496842241",
    },
  ],
  candidates: [],
  notChecked: ["Whether this user matches a segment's rule"],
  rows: [
    {
      id: "a",
      group: "Item",
      label: "Hidden",
      status: "fail",
      source: "agent",
      ruleId: "CNV-03",
      version: "5.x",
    },
    {
      id: "b",
      group: "Load",
      label: "Languages",
      status: "pass",
      source: "agent",
      ruleId: "LD5-03",
      version: "5.x",
    },
    {
      id: "c",
      group: "Load",
      label: "Context",
      status: "info",
      source: "agent",
      version: "5.x",
    },
  ],
};

describe("caseSupportText (WP10 item 5)", () => {
  const text = caseSupportText(caseRun);

  it("carries the status, each issue's rule ID, card citation, evidence and fix, and every rule's status", () => {
    expect(text).toContain(
      "Case: issues · Apty 5.x · Issues found, please fix all of these",
    );
    expect(text).toContain(
      "Issue CNV-03 (kb://1496842241): Workflow [id] is hidden from the widget on [url]",
    );
    expect(text).toContain("  Evidence: workflow.json: hideFromWidget = true");
    expect(text).toContain("  Fix: Clear Hide from widget, then publish.");
    expect(text).toContain("Checks: CNV-03 fail; LD5-03 pass");
    expect(text).toContain(
      "Not checked: Whether this user matches a segment's rule",
    );
  });

  it("leaves out URLs and every tenant, application, environment, user and item ID", () => {
    expect(text).not.toMatch(/https?:|crm\.example|0f00|0a00|0e00|u-42/);
    expect(text).not.toContain(ID);
    expect(text).toContain(
      "tenant-[id]/app-[id]/env-[id]/users/[id]: HTTP 404",
    );
  });
});

describe("caseSupportText with a version's own name (owner C15 step 4)", () => {
  it("says what the version calls the feature, right after the case line", () => {
    const text = caseSupportText({
      ...caseRun,
      versionNotes: [
        {
          kind: "renamed",
          version: "5.x",
          asked: "S-ONBOARD",
          feature: "onboarding",
          name: "checklists",
        },
      ],
    });
    expect(text.split("\n").slice(0, 2)).toEqual([
      "Case: issues · Apty 5.x · Issues found, please fix all of these",
      "In Apty 5.x this is called checklists.",
    ]);
  });
});

describe("caseSupportText with the checklist (owner U-1)", () => {
  const text = caseSupportText(caseRun, [
    {
      id: "ctx",
      group: "Context",
      label: "Apty 5.x, tenant tenant-0f00",
      status: "pass",
      source: "page",
      version: "5.x",
    },
    {
      id: "a",
      group: "Item",
      label: "Hidden",
      status: "fail",
      source: "agent",
      reason: `Workflow ${ID} is hidden.`,
      version: "5.x",
    },
    {
      id: "s",
      group: "Audience",
      label: "Segment",
      status: "unknown",
      source: "agent",
      version: "5.x",
    },
  ]);

  it("adds every row under its area, with the area summary", () => {
    expect(text).toContain(
      [
        "Checklist: Checked 3 areas: 1 ✓, 1 ✗, 1 ?",
        "  Context ✓",
        "    ✓ Apty 5.x",
        "  Item ✗",
        "    ✗ Hidden: Workflow [id] is hidden.",
        "  Audience ?",
        "    ? Segment",
      ].join("\n"),
    );
    expect(text).not.toContain("0f00");
  });

  it("says 'area', not 'areas', for one area", () => {
    expect(
      checklistSupportText([
        {
          id: "s",
          group: "Audience",
          label: "Segment",
          status: "unknown",
          source: "agent",
          version: "5.x",
        },
      ])[0],
    ).toBe("Checklist: Checked 1 area: 0 ✓, 0 ✗, 1 ?");
  });

  it("has no checklist section without rows", () => {
    expect(caseSupportText(caseRun, [])).not.toContain("Checklist:");
  });
});

// Owner review of 42b4cd6c: a 4.x tenant key is an 8-character code, which
// no shape rule catches (apty-assist player3.0/src/inject-template.js:17@bbb4cbc5).
describe("Copy for support with a 4.x context (owner review of 42b4cd6c)", () => {
  const KEY = "yA87eWGa";
  const intake: Intake = {
    symptoms: ["S-LIST"],
    groups: [],
    fields: [
      { field: "version", value: "4.x", from: "page" },
      { field: "tenantId", value: KEY, from: "page" },
      { field: "applicationId", value: "301", from: "page" },
      { field: "environmentId", value: "1", from: "page" },
    ],
    missing: [],
    openPage: false,
    userCopyStep: false,
    askFirst: false,
  };

  afterEach(() => forgetCaseIds());

  it("reads the Context row as the version alone, as the stored chat does", () => {
    const text = caseSupportText({ ...caseRun, version: "4.x" }, [
      contextRow(intake),
    ]);

    expect(text).toContain("  Context ✓\n    ✓ Apty 4.x");
    expect(text).not.toContain(KEY);
  });

  it("drops the case's IDs by value, as whole tokens, beside the shape rules", () => {
    rememberCaseIds(KEY, "301", "1", "user-0001", undefined);

    expect(
      supportClean(
        `${KEY} app 301 env 1 for user-0001; tenant-${KEY}/app-301/env-1/flow.json; 3010 ${KEY}x`,
      ),
    ).toBe(
      `[id] app [id] env 1 for [id]; tenant-[id]/app-[id]/env-[id]/flow.json; 3010 ${KEY}x`,
    );
  });
});
