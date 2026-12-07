import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { diagnoseContentNotVisible4x } from "./content-not-visible-4x";
import { capture, evidenceFrom, withTestRegex } from "./diagnosis-test-utils";
import forms from "./fixtures/content-4x/form.json";
import validations from "./fixtures/content-4x/validation.json";
import { runFlow4x } from "./flow-4x";
import { runKc4x } from "./kc-4x";
import { runLocale4x } from "./locale-4x";
import { runOnboarding4x } from "./onboarding-4x";
import type { Rec } from "./pack-kit";
import { runPlatform4x } from "./platform-4x";
import { runTheme4x } from "./theme-rows";
import type { ClientEvidence, LoadedFile } from "./types";
import { runValidation4x } from "./validation-4x";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const PAGE = "https://crm.example.com/leads/42";
const UNREAD = (file: string) =>
  `The feature flags could not be read, so whether the player uses ${file} or the Assist server isn't known.`;

type Files = Record<string, unknown>;

const FAILURES: LoadedFile[] = [
  { name: "feature-flag.json", status: "http_error", httpStatus: 500 },
  { name: "feature-flag.json", status: "failed" },
];

const unread = (evidence: ClientEvidence, failure: LoadedFile) => ({
  ...evidence,
  files: { ...evidence.files, "feature-flag.json": failure },
});

const row = (out: GroupOutput, ruleId: string, subject?: string) =>
  out.rows.find(
    (r) => r.ruleId === ruleId && (!subject || r.id.endsWith(`:${subject}`)),
  );
const causeKind = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId)?.kind;

/** A row that would be ✗ with the flags read is an open candidate instead. */
function expectCandidate(out: GroupOutput, ruleId: string, file: string) {
  expect(row(out, ruleId)?.status).toBe("unknown");
  expect(row(out, ruleId)?.reason).toContain(UNREAD(file));
  expect(causeKind(out, ruleId)).toBe("candidate");
}

describe("owner push 3d: an unread feature-flag.json is no evidence of publishingSystem", () => {
  describe.each(FAILURES)("feature-flag.json $status", (failure) => {
    const flow = (
      query: string,
      symptoms: SymptomId[],
      change?: (f: Files) => void,
      htmlLang = "en",
    ) => {
      const files = capture("content-4x");
      files["langs.json"] = [
        { id: 1, code: "en", default: true },
        { id: 3, code: "fr" },
      ];
      change?.(files);
      return runFlow4x({
        evidence: unread(evidenceFrom(files), failure),
        symptoms,
        query,
        page: { url: PAGE, storedLocale: null, htmlLang },
        now: NOW,
      });
    };
    const flowOf = (f: Files) =>
      (f["flow.json"] as Rec[]).find((x) => x.id === 18515) as Rec;

    it("F4-01: a flow not in flow.json, or an empty flow.json, is a candidate", () => {
      expectCandidate(flow("Nope", ["S-LIST"]), "FL4-F4-01", "flow.json");
      expectCandidate(
        flow("Nope", ["S-LIST"], (f) => {
          f["flow.json"] = [];
        }),
        "FL4-F4-01",
        "flow.json",
      );
    });

    it("F4-03: the name check that applies only with publishing on is a candidate", () => {
      expectCandidate(
        flow("Create a lead", ["S-LIST"], undefined, "fr"),
        "FL4-F4-03",
        "flow.json",
      );
    });

    it("F4-23: an empty steps file is a candidate, not the legacy-server row", () => {
      const out = flow("Create a lead", ["S-LAUNCH"], (f) => {
        f["flow-18515.json"] = [];
      });
      expectCandidate(out, "FL4-F4-23", "flow-18515.json");
      expect(row(out, "FL4-F4-23")?.label).not.toContain("legacy server");
    });

    it("F4-76: a trigger naming a step the steps file lacks is a candidate", () => {
      const out = flow("Create a lead", ["S-AUTO"], (f) => {
        flowOf(f).stepsAttachedRules = [
          {
            attachedRule: {
              id: 77,
              ruleAction: {
                type: "AutoTrigger",
                toolDetails: { toolId: 18515, stepId: 99 },
                metaData: {},
              },
            },
          },
        ];
        f["rules.json"] = [{ id: 77, name: "Synthetic rule", rule: {} }];
      });
      expectCandidate(out, "FL4-F4-76", "flow-18515.json");
    });

    it("content-not-visible: a flow not in flow.json is a candidate, not a cause found", () => {
      const result = diagnoseContentNotVisible4x(
        unread(evidenceFrom(capture("content-4x")), failure),
        "workflow",
        "Approve an invoice",
      );
      expect(result.verdict).toMatchObject({
        status: "candidates",
        causes: [],
        nextCheck: "flagsUnread4x",
      });
      expect(result.verdict.headline).toContain(UNREAD("flow.json"));
      expect(result.gates.find((g) => g.ruleId === "C4X-02")).toMatchObject({
        status: "unknown",
        reason: "flagsUnread4x",
      });
    });

    it("content-not-visible: an empty flow.json or steps file is a candidate", () => {
      for (const [change, ruleId] of [
        [(f: Files) => Object.assign(f, { "flow.json": [] }), "C4X-01"],
        [(f: Files) => Object.assign(f, { "flow-18515.json": [] }), "C4X-06"],
      ] as const) {
        const files = capture("content-4x");
        change(files);
        const result = diagnoseContentNotVisible4x(
          unread(evidenceFrom(files), failure),
          "workflow",
          "Create a lead",
        );
        expect(result.verdict.status, ruleId).toBe("candidates");
        expect(
          result.gates.find((g) => g.ruleId === ruleId)?.status,
          ruleId,
        ).toBe("unknown");
      }
    });

    const onboarding = (item: Rec) =>
      runOnboarding4x({
        evidence: unread(
          evidenceFrom({
            "onboarding.json": [item],
            "segments.json": [],
            "langs.json": [{ id: 1, code: "en" }],
            "app-data.json": { playerDefaultLocaleId: 1 },
          }),
          failure,
        ),
        symptoms: ["S-ONBOARD"],
        query: "77",
        page: { storedLocale: "" },
        now: NOW,
      });

    it("O4-02 / O4-01: the task's name and items are candidates, not “publishing is off”", () => {
      const out = onboarding({
        id: 77,
        name: { "2": "Nouvel arrivant" },
        deployment: 2,
        segments: [],
        items: [{ id: 601, type: 5, itemDeployment: 2 }],
      });
      expectCandidate(out, "ON4-O4-02", "onboarding.json");
      expect(row(out, "ON4-O4-02")?.label).not.toContain("Publishing is off");
      expect(row(out, "ON4-O4-01")?.status).toBe("unknown");
    });

    it("D-42: an item named in no row says the flags were not read", () => {
      const out = onboarding({ id: 78, name: { "1": "New starter" } });
      expect(row({ ...out }, "ON4-O4-01")).toBeUndefined();
      const named = runOnboarding4x({
        evidence: unread(
          evidenceFrom({
            "onboarding.json": [{ id: 77, name: { "1": "New starter" } }],
            "langs.json": [{ id: 1, code: "en" }],
          }),
          failure,
        ),
        symptoms: ["S-ONBOARD"],
        query: "Getting started",
        page: { storedLocale: "" },
        now: NOW,
      });
      expectCandidate(named, "ON4-D-42", "onboarding.json");
    });

    const kc = (item: Rec, files: Files = {}) =>
      runKc4x({
        evidence: unread(
          evidenceFrom({
            "knowledge-content.json": [item],
            "segments.json": [],
            "langs.json": [{ id: 1, code: "en" }],
            "app-data.json": { playerDefaultLocaleId: 1 },
            ...files,
          }),
          failure,
        ),
        symptoms: ["S-KC"],
        query: "9101",
        page: { storedLocale: "" },
        now: NOW,
      });

    it("K4-03 / D-31: text and keywords for the language are candidates", () => {
      const out = kc(
        {
          id: 9101,
          name: "Expense policy",
          type: 3,
          keywords: [41],
          locales: { "2": { message: "Politique" } },
        },
        { "keywords.json": [{ id: 41, names: { "2": "frais" } }] },
      );
      expectCandidate(out, "KC4-K4-03", "knowledge-content.json");
      expect(row(out, "KC4-D-31", "keywords:9101")?.status).toBe("unknown");
      expect(causeKind(out, "KC4-D-31")).toBe("candidate");
      expect(row(out, "KC4-D-31", "keywords:9101")?.reason).toContain(
        UNREAD("knowledge-content.json"),
      );
    });

    it("V4-06: a validator with no message is a candidate, not left out", () => {
      const files = capture("content-4x");
      files["validation.json"] = JSON.parse(JSON.stringify(validations));
      files["form.json"] = JSON.parse(JSON.stringify(forms));
      const validation = (files["validation.json"] as Rec[])[0] as Rec;
      ((validation.validators as Rec[])[0] as Rec).errorMessage = {
        "3": "Saisissez un e-mail.",
      };
      files["langs.json"] = [
        { id: 1, code: "en", default: true },
        { id: 3, code: "fr" },
      ];
      const out = runValidation4x({
        evidence: {
          ...unread(evidenceFrom(files), failure),
          validatorRegex: { "^[^@\\s]+@[^@\\s]+$": "no_match" },
        },
        symptoms: ["S-VALIDATION"],
        query: "5301",
        page: { htmlLang: "en", storedLocale: null },
        now: NOW,
      });
      expectCandidate(out, "VD4-V4-06", "validation.json");
    });

    it("D-31 (flows): keywords with no name in the language are candidates", () => {
      const files = capture("content-4x");
      (files["flow.json"] as Rec[])[0] = {
        ...(files["flow.json"] as Rec[])[0],
        keywords: [11],
      };
      files["keywords.json"] = [{ id: 11, names: { 2: "Interessent" } }];
      files["langs.json"] = [{ id: 1, code: "en", isDefault: true }];
      const out = runPlatform4x({
        evidence: withTestRegex(unread(evidenceFrom(files), failure), PAGE),
        symptoms: ["S-LIST"],
        query: "Create a lead",
        page: { url: PAGE, mode: "extension", storedLocale: "1" },
        now: NOW,
      });
      const keywords = out.rows.find(
        (r) => r.ruleId === "FL4-D-31" && r.status !== "info",
      );
      expect(keywords?.status).toBe("unknown");
      expect(causeKind(out, "FL4-D-31")).toBe("candidate");
      expect(keywords?.reason).toContain(UNREAD("flow.json"));
    });

    it("D-28: the language row does not claim publishing is off", () => {
      const out = runLocale4x({
        evidence: unread(
          evidenceFrom({
            "langs.json": [{ id: 1, code: "en" }],
            "app-data.json": { playerDefaultLocaleId: 1 },
          }),
          failure,
        ),
        symptoms: ["S-LOCALE"],
        page: { storedLocale: "" },
        now: 0,
      });
      const legacy = out.rows.find((r) => r.id.endsWith(":legacy-api"));
      expect(legacy?.status).toBe("unknown");
      expect(legacy?.reason).toContain(UNREAD("the published files"));
      expect(legacy?.reason).not.toContain("Publishing is off");
    });

    it("D-40: the theme source is not known, not “publishing is off”", () => {
      const out = runTheme4x({
        evidence: unread(evidenceFrom({}), failure),
        symptoms: ["S-PAGE"],
        page: {},
        now: 0,
      } as never);
      expect(row(out, "TH4-D-40")).toMatchObject({ status: "unknown" });
      expect(row(out, "TH4-D-40")?.label).not.toContain("publishing is off");
      expect(row(out, "TH4-D-40")?.reason).toContain(UNREAD("themes.json"));
    });
  });
});
