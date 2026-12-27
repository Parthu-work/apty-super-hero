import { VERIFIED_ON } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { CARD_PAGE_ID, diagnoseContentNotVisible } from "./content-not-visible";
import { type Capture, capture, evidenceFrom } from "./diagnosis-test-utils";
import { withSchemaDrops } from "./schema-drops";
import type {
  ClientEvidence,
  DiagnosisResult,
  FileStatus,
  GateId,
} from "./types";

type Item = Record<string, unknown> & {
  sourceId: string;
  locales: Array<Record<string, unknown>>;
};

function check(query?: string, files: Capture = capture()) {
  return diagnoseContentNotVisible(evidenceFrom(files), "workflow", query);
}

function gateOf(result: DiagnosisResult, id: GateId) {
  return result.gates.find((g) => g.id === id);
}

function edit(files: Capture, name: string, change: (json: never) => unknown) {
  return { ...files, [name]: change(files[name] as never) };
}

/** The same widget display setting at application level and in every environment. */
function widgetShownTo(files: Capture, setting: Record<string, unknown>) {
  const full = { selectedSegments: [], ...setting };
  return edit(files, "app-data.json", (appData: Capture) => ({
    ...appData,
    environments: (appData.environments as Capture[]).map((env) => ({
      ...env,
      widgetDisplayConfig: full,
    })),
    config: { widgetConfig: { ...full, enabledForOtherUser: false } },
  }));
}

const workflows = (files: Capture) => files["workflow.json"] as Item[];
const sourceIdOf = (files: Capture, name: string) =>
  workflows(files).find((w) => w.locales[0]?.name === name)?.sourceId ?? "";

describe("content-not-visible: a workflow that is in the files", () => {
  it("passes every gate it can decide and leaves the user's segment to the browser", () => {
    const result = check("Create a lead");

    expect(result.verdict.status).toBe("candidates");
    expect(result.verdict.causes).toEqual([]);
    expect(result.verdict.nextCheck).toBe("testAsMember");
    expect(result.gates.map((g) => `${g.id}:${g.status}:${g.reason}`)).toEqual([
      "data:pass:filesRead",
      "environment:info:envLoaded",
      "published:pass:found",
      "flags:pass:flagsOk",
      "segments:unknown:mustMatch",
      "widget-audience:unknown:widgetLimited",
      "visibility-rule:pass:noVisibilityRule",
    ]);
    expect(gateOf(result, "environment")?.params).toEqual({
      env: "UAT",
      order: "2",
    });
    expect(gateOf(result, "segments")?.params).toEqual({
      segments: "Sales team",
    });
    expect(gateOf(result, "widget-audience")?.params).toEqual({
      segments: "Sales team, New hires",
    });
    expect(result.subject.matched).toEqual(["Create a lead (0c000000)"]);
    expect(result.confidence).toBe("likely");
    expect(result.notChecked).toEqual(["membership", "runtime-rules"]);
    expect(result.cardPageId).toBe(CARD_PAGE_ID);
    expect(result.verifiedOn).toBe(VERIFIED_ON.content5x);
  });

  it("names Hide from widget as the cause, citing the card", () => {
    const result = check("Take a tour");

    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes).toHaveLength(1);
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "CNV-03",
      cardPageId: "1496842241",
      params: { kind: "workflow", name: "Take a tour" },
      evidence: ["workflow.json: hideFromWidget = true"],
    });
    expect(result.verdict.nextCheck).toBe("openItems");
  });

  it("finds an item by sourceId, exact name first, then by part of its name", () => {
    const files = capture();
    expect(check(sourceIdOf(files, "Take a tour")).subject.matched).toEqual([
      "Take a tour (0c000000)",
    ]);
    expect(check("request activities").subject.matched).toHaveLength(1);
    expect(check("qualify").subject.matched).toEqual([
      "Qualify a lead (0c000000)",
    ]);
  });

  it("treats an item no segment lists as visible to everyone", () => {
    const result = check("Request activities");

    expect(gateOf(result, "segments")).toMatchObject({
      status: "pass",
      reason: "noSegments",
      ruleId: "CNV-06",
    });
    expect(result.verdict.status).toBe("candidates");
  });

  it.each([
    ["5.2.5", true],
    ["5.2.6", false],
    [undefined, false],
  ])("says a segment turned off leaves the file only for a release known to do so (%s)", (playerRelease, says) => {
    const result = diagnoseContentNotVisible(
      {
        ...evidenceFrom(capture()),
        ...(playerRelease ? { playerRelease } : {}),
      },
      "workflow",
      "Request activities",
    );
    const detail = gateOf(result, "segments")?.detail ?? "";
    expect(detail.includes("turned off leaves the segment file")).toBe(says);
  });

  it("reports no cause in the data when the files leave nothing open", () => {
    const files = widgetShownTo(capture(), { display: "All" });

    const result = check("Request activities", files);

    expect(gateOf(result, "widget-audience")?.reason).toBe("widgetForAll");
    expect(result.verdict).toMatchObject({
      status: "no_cause_in_data",
      nextCheck: "sendSupport",
      causes: [],
    });
  });

  it("finds an item linked only to turned-off segments hidden from everyone", () => {
    const result = check("Export a report");

    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["CNV-07"]);
    expect(result.verdict.causes[0]?.cardPageId).toBe("1496612886");
    expect(result.verdict.causes[0]?.params.segments).toBe("Retired team");
  });

  it("finds a segment whose rule is missing from rule.json", () => {
    const result = check("Close an opportunity");

    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["CNV-08"]);
    expect(gateOf(result, "segments")?.evidence).toEqual([
      "Partners: isActive true, rule missing in rule.json",
    ]);
  });

  it("finds a feedback message missing in a language", () => {
    const result = check("Update an account");

    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "CNV-05",
      params: { field: "feedbackMessage", languages: "en" },
    });
  });

  it("does not count a message the player takes from English (CNV-05, D-TESTS 2026-11-29)", () => {
    const withLanguages = (fr: string, en: string) =>
      edit(capture(), "workflow.json", (list: Item[]) =>
        list.map((w) =>
          w.locales[0]?.name === "Create a lead"
            ? {
                ...w,
                enableSuccess: true,
                locales: [
                  { ...w.locales[0], locale: "en", successMessage: en },
                  { ...w.locales[0], locale: "fr", successMessage: fr },
                ],
              }
            : w,
        ),
      );
    const ruleIds = (files: ReturnType<typeof capture>) =>
      check("Create a lead", files).verdict.causes.map((c) => c.ruleId);

    expect(ruleIds(withLanguages("", "<p>Done</p>"))).not.toContain("CNV-05");
    expect(ruleIds(withLanguages("  ", "  "))).toContain("CNV-05");
    expect(
      check("Create a lead", withLanguages("", "")).verdict.causes.find(
        (c) => c.ruleId === "CNV-05",
      )?.params.languages,
    ).toBe("en, fr");
  });

  it("keeps an empty message out of the causes when the workflow does not start by itself (D2)", () => {
    const result = diagnoseContentNotVisible(
      evidenceFrom(capture()),
      "workflow",
      "Update an account",
      undefined,
      { symptom: "S-AUTO" },
    );
    expect(result.verdict.causes.map((c) => c.ruleId)).not.toContain("CNV-05");
    expect(gateOf(result, "flags")).toMatchObject({
      status: "info",
      reason: "flagsListOnly",
    });
  });

  it("finds a missing success message too", () => {
    const files = edit(capture(), "workflow.json", (list: Item[]) =>
      list.map((w) =>
        w.locales[0]?.name === "Create a lead"
          ? { ...w, locales: [{ ...w.locales[0], successMessage: "" }] }
          : w,
      ),
    );

    expect(check("Create a lead", files).verdict.causes[0]?.params.field).toBe(
      "successMessage",
    );
  });

  it("finds an item with no name in any language", () => {
    const files = capture();
    const id = sourceIdOf(files, "Merge contacts");
    const nameless = edit(files, "workflow.json", (list: Item[]) =>
      list.map((w) =>
        w.sourceId === id ? { ...w, locales: [{ locale: "en", name: "" }] } : w,
      ),
    );

    const result = check(id, nameless);

    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["CNV-04"]);
  });

  it("lists a visibility rule by name and leaves its result to the browser", () => {
    const result = check("Qualify a lead");

    expect(gateOf(result, "visibility-rule")).toMatchObject({
      status: "unknown",
      params: { rule: "On a lead page", action: "SHOW" },
      evidence: ["rule summary: Require that the page is a lead record."],
    });
  });

  it("notes a segment link that only one side records", () => {
    const result = check("Request a quote");

    expect(gateOf(result, "segment-consistency")).toMatchObject({
      status: "info",
      ruleId: "CNV-10",
      params: { count: 1 },
    });
  });

  it("flags a widget limited to other segments as open, since a user can be in both (P4)", () => {
    const files = capture();
    const newHires = (files["segment.json"] as Item[])[1]?.id;
    const limited = widgetShownTo(files, {
      display: "Specific",
      selectedSegments: [newHires],
    });

    const result = check("Create a lead", limited);

    expect(gateOf(result, "widget-audience")).toMatchObject({
      status: "unknown",
      reason: "widgetDisjoint",
      params: { segments: "New hires", itemSegments: "Sales team" },
    });
    expect(result.verdict.status).toBe("candidates");
    expect(result.verdict.causes).toEqual([]);
  });

  it("decides the widget's audience by the environment's setting, as the widget check does", () => {
    const envOff = edit(capture(), "app-data.json", (appData: Capture) => ({
      ...appData,
      environments: (appData.environments as Capture[]).map((env) => ({
        ...env,
        widgetDisplayConfig: { display: "None", selectedSegments: [] },
      })),
      config: { widgetConfig: { display: "All", selectedSegments: [] } },
    }));

    const result = diagnoseContentNotVisible(
      { ...evidenceFrom(envOff), playerRelease: "5.3.0" },
      "workflow",
      "Request activities",
    );

    expect(gateOf(result, "widget-audience")).toMatchObject({
      status: "fail",
      reason: "widgetDisplayNone",
      ruleId: "WNV-07",
    });
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes.map((c) => c.params.variant)).toContain(
      "envDisplayNone",
    );
  });

  it("does not pass a widget turned off at application level for an older player", () => {
    const appOff = edit(capture(), "app-data.json", (appData: Capture) => ({
      ...appData,
      config: { widgetConfig: { display: "None", selectedSegments: [] } },
    }));

    const result = diagnoseContentNotVisible(
      { ...evidenceFrom(appOff), playerRelease: "5.1.0" },
      "workflow",
      "Request activities",
    );

    expect(gateOf(result, "widget-audience")).toMatchObject({
      status: "fail",
      reason: "widgetDisplayNone",
    });
    expect(result.verdict.status).toBe("cause_found");
  });

  it("leaves the audience open naming both rules when the player's release is unknown and they disagree", () => {
    const appOff = edit(capture(), "app-data.json", (appData: Capture) => ({
      ...appData,
      config: { widgetConfig: { display: "None", selectedSegments: [] } },
    }));

    const result = check("Request activities", appOff);

    expect(gateOf(result, "widget-audience")).toMatchObject({
      status: "unknown",
      reason: "widgetDisplayVersionGated",
    });
    expect(result.verdict.nextCheck).toBe("askPlayerVersion");
  });

  it("does not add the widget's audience to a segment that can never match", () => {
    const result = check("Export a report");

    expect(gateOf(result, "widget-audience")?.reason).toBe("widgetLimited");
  });
});

describe("content-not-visible: a workflow that is not in the files", () => {
  it("names the closest published names when the name asked for is misspelled", () => {
    const result = check("Request a qoute");

    expect(result.verdict.causes[0]?.ruleId).toBe("CNV-02");
    expect(result.verdict.causes[0]?.evidence).toContainEqual(
      expect.stringMatching(
        /^workflow\.json: closest names: “Request a quote”/,
      ),
    );
  });

  it("says it is not published here, and that a segment still points at it", () => {
    const archived = "0c000000-0000-7000-8000-000000000009";

    const result = check(archived);

    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]?.ruleId).toBe("CNV-02");
    expect(result.verdict.causes[0]?.evidence).toEqual([
      `workflow.json: 9 entries, none match "${archived}"`,
      "segment.json still lists sourceId 0c000000",
      "1 workflow ID(s) listed in segment.json are not in workflow.json",
    ]);
    expect(result.verdict.nextCheck).toBe("afterPublish");
  });

  describe("a kind's file that is an empty list", () => {
    const emptied = () => {
      const evidence = evidenceFrom(capture());
      evidence.files["launcher.json"] = {
        name: "launcher.json",
        status: "empty",
        httpStatus: 200,
        json: [],
      };
      return evidence;
    };

    it("says the named launcher is not published here, as no launcher is", () => {
      const result = diagnoseContentNotVisible(
        emptied(),
        "launcher",
        "Weekly report",
      );

      expect(result.verdict).toMatchObject({
        status: "cause_found",
        nextCheck: "afterPublish",
      });
      expect(result.verdict.causes).toHaveLength(1);
      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "CNV-02",
        params: { kind: "launcher", file: "launcher.json", variant: "none" },
        summary:
          "No launcher is published in this environment: launcher.json is an empty list, so “Weekly report” is not published here.",
      });
      expect(result.gates[0]).toMatchObject({
        status: "pass",
        reason: "filesRead",
        params: { file: "launcher.json", count: 0 },
      });
      expect(result.gates.map((g) => g.reason)).not.toContain("emptyList");
    });

    it("says no launcher is published here when none is named", () => {
      const result = diagnoseContentNotVisible(emptied(), "launcher");

      expect(result.verdict).toMatchObject({
        status: "cause_found",
        headline:
          "No launcher is published in this environment: launcher.json is an empty list.",
      });
      expect(result.scan).toBeUndefined();
    });
  });

  describe("a segment.json or rule.json that is an empty list", () => {
    const emptied = (name: string) => {
      const files = capture();
      (files as Record<string, unknown>)[name] = [];
      return files;
    };

    it("reads an empty segment.json as no segment, not as a file that could not be read", () => {
      const named = check("Create a lead", emptied("segment.json"));
      const scanned = check(undefined, emptied("segment.json"));

      for (const result of [named, scanned]) {
        expect(result.gates.map((g) => g.reason)).not.toContain(
          "segmentsUnread",
        );
        expect(JSON.stringify(result)).not.toContain("could not be read");
      }
      expect(scanned.scan?.segmentsUnread).toBeUndefined();
    });

    it("reads an empty rule.json as no rule, so a segment's rule is missing rather than not read", () => {
      const result = check("Create a lead", emptied("rule.json"));

      expect(JSON.stringify(result.gates)).not.toContain("not read");
    });
  });

  describe("a kind's file that answers 200 with a body that is not a list", () => {
    const denied = { message: "Access Denied" };

    it("on 5.x says the player rejects the file, not that nothing is published", () => {
      const files = capture();
      (files as Record<string, unknown>)["launcher.json"] = denied;
      const result = diagnoseContentNotVisible(
        withSchemaDrops(evidenceFrom(files)),
        "launcher",
        "Weekly report",
      );

      expect(result.verdict).toMatchObject({
        status: "cause_found",
        headline:
          "Rejected by the player: launcher.json is not a list, so the player has none of its items.",
      });
      expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["SCH-02"]);
      expect(result.verdict.nextCheck).not.toBe("afterPublish");
    });

    it("on 4.x says the player rejects flow.json, not that the flow is not published", () => {
      const files = capture("content-4x");
      (files as Record<string, unknown>)["flow.json"] = denied;
      const result = diagnoseContentNotVisible(
        withSchemaDrops(evidenceFrom(files)),
        "workflow",
        "Create a lead",
      );

      expect(result.verdict.status).toBe("cause_found");
      expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["SCH-02"]);
      expect(result.verdict.headline).toContain("flow.json is not a list");
    });
  });

  describe("a name that only part of one published name matches", () => {
    it("checks that item and says no item has the name as typed", () => {
      const result = check("Export");

      expect(result.subject.name).toBe("Export a report");
      expect(result.namedAs).toEqual({
        typed: "Export",
        name: "Export a report",
      });
      expect(check("Export a report").namedAs).toBeUndefined();
    });

    it("on 4.x says the same of a flow", () => {
      const result = diagnoseContentNotVisible(
        evidenceFrom(capture("content-4x")),
        "workflow",
        "a lead",
      );

      expect(result.namedAs).toEqual({
        typed: "a lead",
        name: "Create a lead",
      });
    });
  });

  it("asks which one when a name matches several items", () => {
    const result = check("Request");

    expect(result.verdict).toMatchObject({
      status: "candidates",
      causes: [],
      nextCheck: "whichOne",
    });
    expect(result.subject.matched).toEqual([
      "Request activities (0c000000)",
      "Request a quote (0c000000)",
    ]);
  });
});

describe("content-not-visible: no item named", () => {
  it("leaves segment blockers open when segment.json could not be read, instead of counting none (7)", () => {
    const files = edit(capture(), "workflow.json", (items: Item[]) =>
      items.map((item) => ({ ...item, hideFromWidget: false })),
    );
    const evidence = evidenceFrom(files);
    evidence.files["segment.json"] = { name: "segment.json", status: "failed" };

    const result = diagnoseContentNotVisible(evidence, "workflow");

    expect(result.scan?.segmentsUnread).toBe(true);
    expect(gateOf(result, "segments")).toMatchObject({
      status: "unknown",
      reason: "segmentsUnread",
    });
    expect(result.verdict.status).toBe("candidates");
    expect(result.verdict.headline).toMatch(/segment\.json could not be read/);
  });

  it("lists the blockers the files show for every item", () => {
    const result = check();

    expect(result.scan?.total).toBe(9);
    expect(
      result.scan?.rows
        .filter((r) => r.blockers.length > 0)
        .map((r) => [r.name, r.blockers]),
    ).toEqual([
      ["Take a tour", ["hidden"]],
      ["Export a report", ["inactive-segments"]],
    ]);
    expect(result.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "nameItem",
    });
    expect(result.verdict.headline).toMatch(/^2 of 9 workflows/);
  });
});

describe("content-not-visible: when the data is not there", () => {
  it("reports an unreachable Client as no data, never as a finding", () => {
    const evidence: ClientEvidence = {
      connection: {
        ok: false,
        failure: "no_receiver",
        message: "Chrome found nothing listening.",
      },
      observedNames: [],
      files: {},
    };

    const result = diagnoseContentNotVisible(evidence, "workflow", "x");

    expect(result.verdict).toMatchObject({
      status: "no_data",
      causes: [],
      nextCheck: "fixConnection",
    });
    expect(result.gates[0]?.reason).toBe("clientUnreachable");
  });

  it("asks to fix the Agent's own read, not the Client's connection, when no Client was asked (owner C14)", () => {
    const result = diagnoseContentNotVisible(
      {
        connection: {
          ok: false,
          failure: "apty_files_unread",
          message: "Apty's published files were not read.",
        },
        observedNames: [],
        files: {},
      },
      "workflow",
      "x",
    );

    expect(result.verdict.nextCheck).toBe("fixOwnRead");
    expect(result.gates[0]?.reason).toBe("aptyDataUnread");
  });

  it("judges a 4.x tenant with the 4.x pack (K14)", () => {
    const result = diagnoseContentNotVisible(
      evidenceFrom(capture("content-4x")),
      "workflow",
      "Create a lead",
    );

    expect(result.aptyVersion).toBe("4.x");
    expect(result.verdict.status).not.toBe("out_of_scope");
    expect(result.gates.map((g) => g.reason)).not.toContain("version4x");
  });

  const problems: Array<[FileStatus, string, string]> = [
    ["not_observed", "notObserved", "reload"],
    ["http_error", "httpError", "fixRequest"],
    ["failed", "requestFailed", "fixRequest"],
    ["pending", "pending", "waitForLoad"],
    ["body_denied", "denied", "denyList"],
    ["body_unavailable", "bodyUnavailable", "bodyLimit"],
    ["too_large_to_redact", "bodyUnavailable", "bodyLimit"],
    ["unparsable", "unparsable", "openResponse"],
  ];
  for (const [status, reason, next] of problems) {
    it(`names a workflow.json that is ${status}`, () => {
      const evidence = evidenceFrom(capture());
      evidence.files["workflow.json"] = {
        name: "workflow.json",
        status,
        httpStatus: status === "http_error" ? 403 : 200,
        detail: status === "body_denied" ? "/workflow.json" : undefined,
      };

      const result = diagnoseContentNotVisible(evidence, "workflow", "x");

      expect(result.verdict.status).toBe("no_data");
      expect(result.verdict.causes).toEqual([]);
      expect(result.verdict.nextCheck).toBe(next);
      expect(result.gates[0]?.reason).toBe(reason);
      expect(result.files[0]).toMatchObject({ name: "workflow.json", status });
    });
  }

  it("says a file the Agent did not read was not read, and why, not that its request failed (live case 2)", () => {
    const evidence = evidenceFrom(capture());
    const detail =
      "The file (2,400,000 characters) was not read because one value is too long to redact.";
    evidence.files["tooltip.json"] = {
      name: "tooltip.json",
      status: "not_read",
      httpStatus: 200,
      detail,
    };
    const { verdict, gates } = diagnoseContentNotVisible(
      evidence,
      "tooltip",
      "x",
    );
    expect(verdict.status).toBe("no_data");
    expect(verdict.headline).toBe(`tooltip.json was not read. ${detail}`);
    expect(verdict.headline).not.toMatch(/request .* failed/);
    expect(verdict.nextCheck).toBe("fileNotRead");
    expect(gates[0]?.reason).toBe("notRead");
  });

  it("names the deny-list entry and the HTTP status in the text", () => {
    const evidence = evidenceFrom(capture());
    evidence.files["workflow.json"] = {
      name: "workflow.json",
      status: "body_denied",
      detail: "apty.example",
    };
    expect(
      diagnoseContentNotVisible(evidence, "workflow", "x").verdict.headline,
    ).toMatch(/deny list entry "apty\.example"/);

    evidence.files["workflow.json"] = {
      name: "workflow.json",
      status: "http_error",
      httpStatus: 403,
    };
    expect(
      diagnoseContentNotVisible(evidence, "workflow", "x").gates[0]?.params,
    ).toEqual({ file: "workflow.json", httpStatus: 403 });
  });

  it("keeps going without the supporting files, and says what it could not read", () => {
    const evidence = evidenceFrom(capture());
    delete evidence.files["segment.json"];
    delete evidence.files["app-data.json"];
    delete evidence.files["app-urls.json"];

    const result = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Create a lead",
    );

    expect(gateOf(result, "segments")?.reason).toBe("segmentsUnread");
    expect(gateOf(result, "widget-audience")?.reason).toBe("appDataUnread");
    expect(gateOf(result, "environment")?.reason).toBe("envUnknown");
    expect(result.verdict.status).toBe("candidates");
  });
});

describe("content-not-visible: the other content kinds", () => {
  it("uses the same gates for a tooltip, and finds a link to an unpublished one", () => {
    const evidence = evidenceFrom(capture());

    expect(
      diagnoseContentNotVisible(evidence, "tooltip", "Lead source help").verdict
        .status,
    ).toBe("candidates");
    const missing = diagnoseContentNotVisible(
      evidence,
      "tooltip",
      "0b000000-0000-7000-8000-000000000009",
    );
    expect(missing.verdict.causes[0]?.ruleId).toBe("CNV-02");
    expect(missing.verdict.causes[0]?.evidence).toContain(
      "segment.json still lists sourceId 0b000000",
    );
  });

  it("finds hidden knowledge content and checks launchers, announcements, validations and checklists", () => {
    const evidence = evidenceFrom(capture());

    expect(
      diagnoseContentNotVisible(evidence, "knowledgeContent", "Sales playbook")
        .verdict.causes[0]?.ruleId,
    ).toBe("CNV-03");
    for (const [kind, name] of [
      ["launcher", "Start: Create a lead"],
      ["announcement", "Quarter close reminder"],
      ["validation", "Email format"],
      ["checklist", "Getting started"],
    ] as const) {
      const result = diagnoseContentNotVisible(evidence, kind, name);
      expect(result.subject.matched).toHaveLength(1);
      expect(result.gates.find((g) => g.id === "published")?.status).toBe(
        "pass",
      );
    }
  });
});

it("gives the same result for the same files (P8)", () => {
  expect(JSON.stringify(check("Create a lead"))).toBe(
    JSON.stringify(check("Create a lead")),
  );
});

describe("content-not-visible: the language the message named", () => {
  const withLocales = (codes: string[]) =>
    edit(capture(), "workflow.json", (items: Item[]) =>
      items.map((w) =>
        w.locales[0]?.name === "Create a lead"
          ? {
              ...w,
              locales: codes.map((locale) => ({ ...w.locales[0], locale })),
            }
          : w,
      ),
    );
  const inLanguage = (files: Capture, language: string) =>
    diagnoseContentNotVisible(
      evidenceFrom(files),
      "workflow",
      "Create a lead",
      language,
    );

  // locale-fallback.ts:18-33: the user's exact code, else the "en" row.
  it("finds an item with no name in that language or in English, citing the translation card", () => {
    for (const [codes, code] of [
      [["fr"], "de"],
      [["fr-CA"], "fr"],
      [["iw"], "he"],
    ] as const) {
      const result = inLanguage(withLocales([...codes]), code);

      expect(result.subject.language).toBe(code);
      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "CNV-13",
        cardPageId: "1496678461",
        summary: expect.stringContaining("or in English, so the widget drops"),
      });
      expect(gateOf(result, "language")).toMatchObject({
        status: "fail",
        reason: "localeMissing",
        evidence: [`workflow.json: named locales = ${codes[0]}`],
      });
    }
  });

  it("says an item with only an English name is shown in English, whatever other codes it has", () => {
    // Codes match with `===`: a region or an old alias (iw, in, nb) stands in for nothing.
    for (const [codes, code] of [
      [["en"], "fr"],
      [["en", "fr-CA"], "fr"],
      [["en", "iw"], "he"],
      [["en", "in"], "id"],
      [["en", "nb"], "no"],
      [["en", "he"], "iw"],
    ] as const) {
      const result = inLanguage(withLocales([...codes]), code);

      expect(gateOf(result, "language")).toMatchObject({
        status: "info",
        reason: "localeEnglish",
        params: { code },
      });
      expect(result.verdict.causes).toEqual([]);
    }
  });

  it("passes [en, he] for a Hebrew user", () => {
    const result = inLanguage(withLocales(["en", "he"]), "he");

    expect(gateOf(result, "language")?.status).toBe("pass");
    expect(result.verdict.causes).toEqual([]);
  });

  it("passes when the item is named in that language", () => {
    const result = inLanguage(withLocales(["en", "fr"]), "fr");

    expect(gateOf(result, "language")?.status).toBe("pass");
    expect(result.verdict.causes).toEqual([]);
  });

  it("adds no language gate when the message named no language", () => {
    expect(gateOf(check("Create a lead"), "language")).toBeUndefined();
  });
});

describe("what the player drops when it parses the files (SE flow WP4)", () => {
  const checkAsLoaded = (query: string | undefined, files: Capture) =>
    diagnoseContentNotVisible(
      withSchemaDrops(evidenceFrom(files)),
      "workflow",
      query,
    );
  const RULE_1 = "01000000-0000-7000-8000-000000000001";

  it("names a workflow the player drops, the field and the item: a visibility rule without its action", () => {
    const files = edit(capture(), "workflow.json", (list: Item[]) =>
      list.map((w, i) =>
        i === 0
          ? { ...w, visibilityRuleId: RULE_1, visibilityRuleAction: null }
          : w,
      ),
    );
    const result = checkAsLoaded("Create a lead", files);
    const cause = result.verdict.causes.find((c) => c.ruleId === "SCH-01");

    expect(result.verdict.status).toBe("cause_found");
    expect(cause?.params).toMatchObject({
      name: "Create a lead",
      file: "workflow.json",
      item: 1,
      field: "visibilityRuleAction",
    });
    expect(cause?.summary).toMatch(
      /^Dropped by the player: workflow "Create a lead" has visibilityRuleAction missing while visibilityRuleId is set .*\(workflow\.json item 1\)/,
    );
    expect(gateOf(result, "schema")).toMatchObject({
      status: "fail",
      ruleId: "SCH-01",
    });
  });

  it("T5-01: says one blank tooltip language drops the tooltip in every language", () => {
    const files = edit(capture(), "tooltip.json", (list: Item[]) =>
      list.map((t) => ({
        ...t,
        locales: [
          ...(t.locales as Item[]),
          { locale: "fr", contentHTML: "<p> </p>" },
        ],
      })),
    );
    const result = diagnoseContentNotVisible(
      withSchemaDrops(evidenceFrom(files)),
      "tooltip",
      "Lead source help",
    );
    const cause = result.verdict.causes.find((c) => c.ruleId === "SCH-01");

    expect(cause?.params).toMatchObject({ field: "locales.1.contentHTML" });
    expect(cause?.summary).toContain(
      "One language with empty text drops the tooltip in every language.",
    );
  });

  it("adds the whole-item drop to a feedback message that is empty, after the per-language cause", () => {
    const result = checkAsLoaded("Update an account", capture());
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual([
      "CNV-05",
      "SCH-01",
    ]);
  });

  it("says a dropped rule hides the items whose visibility rule it is", () => {
    const files = edit(capture(), "rule.json", (rules: Item[]) =>
      rules.map((r) =>
        r.name === "On a lead page" ? { ...r, ruleContextPool: undefined } : r,
      ),
    );
    const cause = checkAsLoaded("Qualify a lead", files).verdict.causes.find(
      (c) => c.ruleId === "SCH-04",
    );
    expect(cause?.params).toMatchObject({
      rule: "On a lead page",
      name: "Qualify a lead",
    });
    expect(cause?.summary).toContain(
      'so "Qualify a lead", whose visibility rule it is, is hidden',
    );
  });

  it("says a dropped segment no longer limits who sees the item", () => {
    const files = edit(capture(), "segment.json", (segments: Item[]) =>
      segments.map((s) =>
        s.name === "Sales team" ? { ...s, isActive: "yes" } : s,
      ),
    );
    const result = checkAsLoaded("Create a lead", files);
    expect(gateOf(result, "schema")).toMatchObject({
      status: "info",
      ruleId: "SCH-03",
      params: { segment: "Sales team", field: "isActive" },
    });
  });

  it("names a file the player reads as empty: app-urls.json with a pattern that is not a URL", () => {
    const files = edit(capture(), "app-urls.json", (apps: Item[]) =>
      apps.map((a) => ({
        ...a,
        environments: (a.environments as Item[]).map((e, i) =>
          i === 0 ? { ...e, urls: ["crm.example.com/*"] } : e,
        ),
      })),
    );
    const result = checkAsLoaded("Create a lead", files);
    const cause = result.verdict.causes.find((c) => c.ruleId === "SCH-02");
    expect(cause?.params).toMatchObject({
      file: "app-urls.json",
      reason: "not a URL",
    });
    expect(cause?.summary).toContain(
      "so no application matches any page, and Apty loads nothing",
    );
  });

  it("marks a dropped workflow in the scan", () => {
    const result = checkAsLoaded(undefined, capture());
    expect(
      result.scan?.rows.find((r) => r.name === "Update an account")?.blockers,
    ).toContain("dropped");
  });
});

describe("a visibility rule the files do not hold, or that says Hide", () => {
  const RULE = "0d000000-0000-7000-8000-000000000099";
  const ruled = (action: string, rules: unknown = []) => {
    const files = edit(capture(), "workflow.json", (json) =>
      (json as Item[]).map((w) => ({
        ...w,
        visibilityRuleId: RULE,
        visibilityRuleAction: action,
      })),
    );
    return evidenceFrom({ ...files, "rule.json": rules });
  };
  const gateFor = (evidence: ClientEvidence) => {
    const result = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Create a lead",
    );
    return {
      gate: gateOf(result, "visibility-rule"),
      cause: result.verdict.causes.find((c) => c.ruleId === "CNV-12"),
    };
  };

  it.each([
    "SHOW",
    "HIDE",
  ])("hides the item when the rule is not published, with %s too", (action) => {
    const { gate, cause } = gateFor(ruled(action));
    expect(gate).toMatchObject({
      status: "fail",
      reason: "visibilityRuleMissing",
    });
    expect(cause?.params.variant).toBe("missing");
  });

  it("is undecided when rule.json was refused", () => {
    const evidence = ruled("SHOW");
    const { gate, cause } = gateFor({
      ...evidence,
      files: {
        ...evidence.files,
        "rule.json": {
          name: "rule.json",
          status: "http_error",
          httpStatus: 403,
        },
      },
    } as ClientEvidence);
    expect(gate?.status).toBe("unknown");
    expect(cause).toBeUndefined();
  });

  it("explains a false Hide rule as one 5.x reads the other way round", () => {
    const evidence = {
      ...ruled("HIDE", [{ id: RULE, name: "On the form", definition: {} }]),
      ruleEval: {
        pageUrl: "",
        names: {},
        results: { [RULE]: false },
        traces: { [RULE]: [] },
      },
    } as unknown as ClientEvidence;
    const { cause } = gateFor(evidence);
    expect(cause?.params.variant).toBe("hide");
    expect(cause?.fix).toContain("turn the conditions");
  });
});
