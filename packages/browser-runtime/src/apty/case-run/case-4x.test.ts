import { describe, expect, it, vi } from "vitest";
import { capture, evidenceFrom } from "../diagnosis/diagnosis-test-utils";
import type { Rec } from "../diagnosis/pack-kit";
import type { ClientEvidence } from "../diagnosis/types";
import type { Page4xRead } from "../probes/page-4x";
import { flowIdOf, noData4x, page4xRequest, pageFacts4x } from "./case-4x";
import { caseAsDiagnosis, runCase4x } from "./case-answer";

const PAGE = "https://crm.example.com/leads/42";

function served(change?: (f: Record<string, unknown>) => void) {
  const files = capture("content-4x");
  files["langs.json"] = [{ id: 1, code: "en", default: true }];
  change?.(files);
  const all = evidenceFrom(files);
  const asked: string[] = [];
  const load = vi.fn(
    async (names: readonly string[]): Promise<ClientEvidence> => {
      asked.push(...names);
      return {
        ...all,
        files: Object.fromEntries(
          names.map((n) => [
            n,
            all.files[n] ?? { name: n, status: "http_error", httpStatus: 404 },
          ]),
        ),
      };
    },
  );
  return { load, asked };
}

const read = (over: Partial<Page4xRead> = {}): Page4xRead => ({
  url: PAGE,
  htmlLang: "en",
  storedLocale: null,
  persistentFractions: null,
  sessionFractions: null,
  baseTagPresent: true,
  elements: {},
  ...over,
});

describe("the 4.x case run (WP10)", () => {
  it("S-LIST: reads only the groups' files, once each, and finds the hidden flow", async () => {
    const { load, asked } = served();
    const result = await runCase4x(["S-LIST"], "Close a deal", {
      load,
      readPage: async () => read(),
      pageUrl: PAGE,
      now: 0,
    });
    expect(asked).toHaveLength(new Set(asked).size);
    expect(asked).not.toContain("form.json");
    expect(result.status).toBe("issues");
    expect(result.issues.map((c) => c.ruleId)).toContain("FL4-F4-05");
    expect(result.headline).toBe("Issues found, please fix all of these");
  });

  it("S-STEP: fetches the flow's steps file after resolving it, and asks the page for its CSS and XPath steps", async () => {
    const { load, asked } = served((f) => {
      f["flow-18515.json"] = [
        { id: 1, elementIdentificationType: 3, CSS: "#name" },
        { id: 2, elementIdentificationType: 4, XPath: "//b" },
      ];
    });
    const readPage = vi.fn(async () =>
      read({ elements: { "1": "present", "2": "absent" } }),
    );
    const result = await runCase4x(["S-STEP"], "Create a lead", {
      load,
      readPage,
      pageUrl: PAGE,
      now: 0,
    });
    expect(asked).toContain("flow-18515.json");
    expect(readPage).toHaveBeenCalledWith({
      baseTag: "FIXTURE",
      steps: [
        { id: "1", type: 3, selector: "#name" },
        { id: "2", type: 4, selector: "//b" },
      ],
    });
    expect(result.issues.map((c) => c.ruleId)).toContain("FL4-F4-32");
  });

  it("is no_data, offline or not, when neither app-urls.json nor flow.json could be read", async () => {
    const load = async (names: readonly string[]): Promise<ClientEvidence> => ({
      connection: { ok: true },
      observedNames: [],
      files: Object.fromEntries(
        names.map((n) => [
          n,
          { name: n, status: "failed" as const, detail: "net" },
        ]),
      ),
    });
    const offline = await runCase4x(["S-LIST"], "x", {
      load,
      readPage: async () => undefined,
      online: false,
      now: 0,
    });
    expect(offline.status).toBe("no_data");
    expect(offline.noDataReason).toContain("You're offline");
  });

  it("maps the case to the check's result with the case on it", async () => {
    const { load } = served();
    const result = await runCase4x(["S-LIST"], "Close a deal", {
      load,
      readPage: async () => read(),
      now: 0,
    });
    const diagnosis = caseAsDiagnosis(
      result,
      "content-not-visible",
      "Close a deal",
    );
    expect(diagnosis.verdict.status).toBe("cause_found");
    expect(diagnosis.caseRun?.status).toBe("issues");
    expect(diagnosis.aptyVersion).toBe("4.x");
  });

  it("helpers: the flow's ID only for one match, page facts from the read, no data rule", () => {
    const evidence = evidenceFrom(capture("content-4x"));
    expect(flowIdOf(evidence, "Create a lead")).toBe("18515");
    expect(flowIdOf(evidence, "a")).toBeUndefined();
    expect(page4xRequest(evidence, undefined)).toEqual({
      baseTag: "FIXTURE",
      steps: [],
    });
    expect(
      pageFacts4x(read({ storageBlocked: true }), "injected").storedLocale,
    ).toBeUndefined();
    expect(pageFacts4x(undefined, "extension")).toEqual({ mode: "extension" });
    expect(noData4x(evidence)).toBeUndefined();
    const flows = (evidence.files["flow.json"]?.json ?? []) as Rec[];
    expect(flows.length).toBeGreaterThan(0);
  });
});
