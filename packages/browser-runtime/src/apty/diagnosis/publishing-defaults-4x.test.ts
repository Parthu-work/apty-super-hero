import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { diagnoseContentNotVisible4x } from "./content-not-visible-4x";
import { capture, evidenceFrom, withTestRegex } from "./diagnosis-test-utils";
import { runFlow4x } from "./flow-4x";
import { runLoad4x } from "./load-4x";
import { runLocale4x } from "./locale-4x";
import { runOnboarding4x } from "./onboarding-4x";
import type { Rec } from "./pack-kit";
import { publishing4x } from "./publishing-4x";
import { NEXT_CHECK_TEXT } from "./responder";
import { runTheme4x } from "./theme-rows";
import type { ClientEvidence, LoadedFile } from "./types";
import { runUserHistory4x } from "./user-history-4x";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const PAGE = "https://crm.example.com/leads/42";
const FLAGS = "feature-flag.json";
const SERVER =
  "reloads its flows from the Assist server after a language change";
const UNREAD = "The feature flags could not be read";
const NOT_USED =
  "Not used: with publishing off the 4.x player gets the steps from the Assist server (flows.effects.ts:165-171), so flow-18515.json doesn't affect this flow.";

type Files = Record<string, unknown>;

/** Failures the player gets too from the same public URL: it uses the defaults. */
const PERMANENT: LoadedFile[] = [
  { name: FLAGS, status: "http_error", httpStatus: 404 },
  { name: FLAGS, status: "http_error", httpStatus: 403 },
  { name: FLAGS, status: "unparsable", httpStatus: 200 },
  // A replayed body that is not JSON reaches the loader as a failed call.
  {
    name: FLAGS,
    status: "failed",
    httpStatus: 0,
    detail: "The body is not JSON.",
    notJson: true,
  },
];

/** Failures that may be temporary or the Agent's own. */
const TEMPORARY: LoadedFile[] = [
  { name: FLAGS, status: "http_error", httpStatus: 500 },
  {
    name: FLAGS,
    status: "failed",
    httpStatus: 0,
    detail: "No complete answer within the time limit.",
  },
  {
    name: FLAGS,
    status: "failed",
    httpStatus: 0,
    detail: "The file is over 5000000 bytes, the limit for one file.",
  },
  { name: FLAGS, status: "too_large_to_redact", httpStatus: 200 },
];

const OFF = { publishingSystem: { key: "PublishingSystem", status: false } };

const withFlags = (evidence: ClientEvidence, file: LoadedFile) => ({
  ...evidence,
  files: { ...evidence.files, [FLAGS]: file },
});

const files4x = (change?: (f: Files) => void) => {
  const files = capture("content-4x");
  change?.(files);
  return files;
};

const flagsOff = (f: Files) => {
  f[FLAGS] = { ...(f[FLAGS] as Rec), ...OFF };
};

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const causeKind = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId)?.kind;
const label = (f: LoadedFile) =>
  `${f.status} ${f.httpStatus} ${f.detail ?? ""}`;

/** Every row but P4-10, as the SE reads it. */
const shown = (out: GroupOutput) =>
  out.rows
    .filter((r) => r.ruleId !== "LD4-P4-10")
    .map((r) => [r.ruleId, r.status, r.label, r.reason]);

describe("owner push 3d Q1: how the feature-flag read failed decides publishing", () => {
  it.each(
    PERMANENT.map((f) => [label(f), f] as const),
  )("%s: the player has the defaults too, so publishing is off", (_, file) => {
    expect(publishing4x(withFlags(evidenceFrom(files4x()), file))).toBe("off");
  });

  it.each(
    TEMPORARY.map((f) => [label(f), f] as const),
  )("%s: the Agent's read failed, so publishing is not known", (_, file) => {
    expect(publishing4x(withFlags(evidenceFrom(files4x()), file))).toBe(
      "unknown",
    );
  });

  const load = (file: LoadedFile) =>
    runLoad4x({
      evidence: withTestRegex(withFlags(evidenceFrom(files4x()), file), PAGE),
      symptoms: ["S-LIST"],
      page: { url: PAGE, baseTagPresent: true },
      now: NOW,
    });

  it.each(
    PERMANENT.map((f) => [label(f), f] as const),
  )("P4-10 %s: defaults apply, a definite issue", (_, file) => {
    const out = load(file);
    expect(row(out, "LD4-P4-10")?.status).toBe("fail");
    expect(causeKind(out, "LD4-P4-10")).toBe("issue");
  });

  it.each(
    TEMPORARY.map((f) => [label(f), f] as const),
  )("P4-10 %s: a candidate, the player's read may not have failed", (_, file) => {
    const out = load(file);
    expect(row(out, "LD4-P4-10")?.status).toBe("unknown");
    expect(causeKind(out, "LD4-P4-10")).toBe("candidate");
    expect(row(out, "LD4-P4-10")?.reason).toContain(
      "The Agent's read of feature-flag.json failed",
    );
    expect(row(out, "LD4-P4-10")?.reason).toContain(
      "the player's may not have",
    );
  });

  const runners: [string, (e: ClientEvidence) => GroupOutput][] = [
    [
      "flows (S-LIST)",
      (evidence) =>
        runFlow4x({
          evidence,
          symptoms: ["S-LIST"] as SymptomId[],
          query: "Approve an invoice",
          page: { url: PAGE, storedLocale: null, htmlLang: "en" },
          now: NOW,
        }),
    ],
    [
      "flows (S-LAUNCH)",
      (evidence) =>
        runFlow4x({
          evidence,
          symptoms: ["S-LAUNCH"] as SymptomId[],
          query: "Create a lead",
          page: { url: PAGE, storedLocale: null, htmlLang: "en" },
          now: NOW,
        }),
    ],
    [
      "language",
      (evidence) =>
        runLocale4x({
          evidence,
          symptoms: ["S-LOCALE"],
          page: { storedLocale: "" },
          now: 0,
        }),
    ],
    [
      "themes",
      (evidence) =>
        runTheme4x({
          evidence,
          symptoms: ["S-PAGE"],
          page: {},
          now: 0,
        } as never),
    ],
    [
      "onboarding",
      (evidence) =>
        runOnboarding4x({
          evidence,
          symptoms: ["S-ONBOARD"],
          query: "Getting started",
          page: { storedLocale: "" },
          now: NOW,
        }),
    ],
  ];

  describe.each(
    PERMANENT.map((f) => [label(f), f] as const),
  )("%s: the rows read as publishing off (defaults)", (_, file) => {
    it.each(runners)("%s", (_name, runner) => {
      const files = files4x((f) => {
        f["onboarding.json"] = [{ id: 77, name: { "1": "New starter" } }];
        f["langs.json"] = [{ id: 1, code: "en", default: true }];
        f["app-data.json"] = {
          ...(f["app-data.json"] as Rec),
          playerDefaultLocaleId: 1,
        };
      });
      const defaults = runner(withFlags(evidenceFrom(files), file));
      flagsOff(files);
      const readOff = runner(evidenceFrom(files));
      expect(shown(defaults)).toEqual(shown(readOff));
      expect(JSON.stringify(defaults.rows)).not.toContain(UNREAD);
    });
  });

  const star = (file: LoadedFile) =>
    runUserHistory4x({
      evidence: withFlags(evidenceFrom({ "flow.json": [] }), file),
      symptoms: ["S-SAVE"],
      page: {},
      now: 0,
    });

  it("U4-01: defaults mean no star (✗); a temporary failure leaves a candidate", () => {
    for (const file of PERMANENT) {
      expect(row(star(file), "UH4-U4-01")?.status, label(file)).toBe("fail");
    }
    for (const file of TEMPORARY) {
      expect(causeKind(star(file), "UH4-U4-01"), label(file)).toBe("candidate");
    }
  });
});

describe("owner push 3d Q2: with publishing off the player may have flows from the Assist server", () => {
  const flow = (
    query: string,
    symptoms: SymptomId[],
    change?: (f: Files) => void,
  ) =>
    runFlow4x({
      evidence: evidenceFrom(files4x(change)),
      symptoms,
      query,
      page: { url: PAGE, storedLocale: null, htmlLang: "en" },
      now: NOW,
    });

  it("F4-01: a flow not in flow.json is a candidate citing the reload, with publishing off", () => {
    const off = flow("Approve an invoice", ["S-LIST"], flagsOff);
    expect(row(off, "FL4-F4-01")?.status).toBe("unknown");
    expect(causeKind(off, "FL4-F4-01")).toBe("candidate");
    expect(row(off, "FL4-F4-01")?.reason).toContain(SERVER);
    expect(row(off, "FL4-F4-01")?.reason).toContain("loads flow.json at start");
    expect(causeKind(flow("Approve an invoice", ["S-LIST"]), "FL4-F4-01")).toBe(
      "issue",
    );
  });

  it("F4-01: an empty flow.json is a candidate with publishing off, an issue with it on", () => {
    const empty = (f: Files) => {
      f["flow.json"] = [];
    };
    const off = flow("Create a lead", ["S-LIST"], (f) => {
      empty(f);
      flagsOff(f);
    });
    expect(causeKind(off, "FL4-F4-01")).toBe("candidate");
    expect(row(off, "FL4-F4-01")?.reason).toContain(SERVER);
    expect(
      causeKind(flow("Create a lead", ["S-LIST"], empty), "FL4-F4-01"),
    ).toBe("issue");
  });

  it("F4-23: with publishing off the steps file is not used: information, no issue or candidate", () => {
    for (const change of [
      flagsOff,
      (f: Files) => {
        flagsOff(f);
        f["flow-18515.json"] = [];
      },
    ]) {
      const out = flow("Create a lead", ["S-LAUNCH"], change);
      expect(row(out, "FL4-F4-23")).toMatchObject({
        status: "info",
        reason: NOT_USED,
      });
      expect(causeKind(out, "FL4-F4-23")).toBeUndefined();
    }
  });

  const cnv = (query: string, change?: (f: Files) => void) =>
    diagnoseContentNotVisible4x(
      evidenceFrom(files4x(change)),
      "workflow",
      query,
    );

  it("C4X-02: a flow not in flow.json is a candidate with publishing off, found with it on", () => {
    const off = cnv("Approve an invoice", flagsOff);
    expect(off.verdict).toMatchObject({
      status: "candidates",
      causes: [],
      nextCheck: "evidence4x",
    });
    expect(off.verdict.headline).toContain(SERVER);
    expect(off.gates.find((g) => g.ruleId === "C4X-02")).toMatchObject({
      status: "unknown",
      reason: "flowsFromServer4x",
    });
    expect(
      cnv("Approve an invoice").verdict.causes.map((c) => c.ruleId),
    ).toEqual(["C4X-02"]);
  });

  it("C4X-01: an empty flow.json is a candidate with publishing off, found with it on", () => {
    const empty = (f: Files) => Object.assign(f, { "flow.json": [] });
    const off = cnv("Create a lead", (f) => {
      empty(f);
      flagsOff(f);
    });
    expect(off.verdict.status).toBe("candidates");
    expect(off.verdict.headline).toContain(SERVER);
    expect(cnv("Create a lead", empty).verdict.causes[0]?.ruleId).toBe(
      "C4X-01",
    );
  });

  it("C4X-06: with publishing off an empty, non-list or unread steps file is not used, and Get evidence is next", () => {
    for (const change of [
      (f: Files) => Object.assign(f, { "flow-18515.json": [] }),
      (f: Files) => Object.assign(f, { "flow-18515.json": { steps: 1 } }),
      (f: Files) => {
        delete f["flow-18515.json"];
      },
    ]) {
      const off = cnv("Create a lead", (f) => {
        change(f);
        flagsOff(f);
      });
      expect(off.verdict.causes).toEqual([]);
      expect(off.verdict.nextCheck).toBe("evidence4x");
      const steps = off.gates.filter((g) => g.ruleId === "C4X-06");
      expect(steps).toEqual([
        expect.objectContaining({
          status: "info",
          reason: "stepsFromServer4x",
          detail: NOT_USED,
        }),
      ]);
    }
    const on = cnv("Create a lead", (f) =>
      Object.assign(f, { "flow-18515.json": [] }),
    );
    expect(on.verdict.causes[0]?.ruleId).toBe("C4X-06");
  });

  it("C4X-00 and the next check say the player reads flow.json at start", () => {
    const out = cnv("Create a lead", (f) => {
      delete f["flow.json"];
      flagsOff(f);
    });
    expect(out.gates[0]?.detail).toContain("loads flow.json at start");
    expect(out.gates[0]?.detail).not.toContain("not from flow.json");
    expect(NEXT_CHECK_TEXT.evidence4x).toContain("loads flow.json at start");
    expect(NEXT_CHECK_TEXT.evidence4x).toContain("after a language change");
  });
});
