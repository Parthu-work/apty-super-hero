import { describe, expect, it, vi } from "vitest";
import { capture, evidenceFrom } from "../diagnosis/diagnosis-test-utils";
import type { Rec } from "../diagnosis/pack-kit";
import type { ClientEvidence } from "../diagnosis/types";
import type { Page4xRead } from "../probes/page-4x";
import { flowIdOf, noData4x, page4xRequest, pageFacts4x } from "./case-4x";
import { runCase4x } from "./case-answer";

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
        {
          id: 3,
          elementIdentificationType: 1,
          attachTo: "button.go",
          shadowRoots: ["x-shell", "x-form"],
        },
        { id: 4, elementIdentificationType: 1, attachTo: "a.home" },
        {
          id: 5,
          elementIdentificationType: 3,
          CSS: "#in-frame",
          iFramePath: "iframe#main",
        },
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
        {
          id: "5",
          type: 3,
          selector: "#in-frame",
          framePath: ["iframe#main"],
        },
      ],
      shadowSteps: [
        { id: "1", selector: "#name", shadowRoots: [] },
        {
          id: "3",
          selector: "button.go",
          shadowRoots: ["x-shell", "x-form"],
        },
      ],
    });
    expect(result.issues.map((c) => c.ruleId)).toContain("FL4-F4-32");
  });

  it("S-STEP: looks again for a named step's missing element and fails it when it appears after workflowWaitTime", async () => {
    const { load } = served((f) => {
      f["app-data.json"] = {
        ...(f["app-data.json"] as Rec),
        config: { customConfig: { baseTag: "FIXTURE", workflowWaitTime: 2 } },
      };
      f["flow-18515.json"] = [
        { id: 1, elementIdentificationType: 3, CSS: "#name" },
        { id: 2, elementIdentificationType: 3, CSS: "#save" },
      ];
    });
    let reads = 0;
    const readPage = vi.fn(async () =>
      read({
        elements: { "1": "present", "2": reads++ < 4 ? "absent" : "present" },
      }),
    );
    const sleep = vi.fn(async () => {});
    const result = await runCase4x(["S-STEP"], "Create a lead", {
      load,
      readPage,
      pageUrl: PAGE,
      now: 0,
      step: 2,
      sleep,
    });
    expect(sleep).toHaveBeenCalledTimes(4);
    const timing = result.issues.find((c) => c.ruleId === "FL4-F4-92");
    expect(timing?.summary).toContain("4 s after the Agent's first look");
    expect(timing?.summary).toContain("the player gives up after 2 s");
    expect(result.issues.map((c) => c.ruleId)).not.toContain("FL4-F4-32");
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

  it("helpers: the flow's ID only for one match, page facts from the read, no data rule", () => {
    const evidence = evidenceFrom(capture("content-4x"));
    expect(flowIdOf(evidence, "Create a lead")).toBe("18515");
    expect(flowIdOf(evidence, "a")).toBeUndefined();
    expect(page4xRequest(evidence, undefined)).toEqual({
      baseTag: "FIXTURE",
      steps: [],
    });
    const ignoring = capture("content-4x");
    const appData = ignoring["app-data.json"] as Record<string, unknown>;
    appData.config = {
      ...(appData.config as Record<string, unknown>),
      customConfig: {
        ignoreDOMConditions: [
          { key: "class", relation: "is_in_list", value: ["busy"] },
        ],
      },
    };
    expect(page4xRequest(evidenceFrom(ignoring), undefined).ignoreChain).toBe(
      true,
    );
    expect(
      pageFacts4x(read({ storageBlocked: true }), "injected").storedLocale,
    ).toBeUndefined();
    expect(pageFacts4x(undefined, "extension")).toEqual({ mode: "extension" });
    expect(
      pageFacts4x(read({ dismissedAnnouncements: ["12"] }))
        .dismissedAnnouncements,
    ).toEqual(["12"]);
    expect(pageFacts4x(read({})).dismissedAnnouncements).toBe("unknown");
    expect(
      pageFacts4x(read({ storageBlocked: true, dismissedAnnouncements: [] }))
        .dismissedAnnouncements,
    ).toBe("unknown");
    const probed = read({
      mode: "injected",
      segmentData: { state: "keys", keys: ["tier"] },
    });
    expect(pageFacts4x(probed)).toMatchObject({
      mode: "injected",
      segmentData: { state: "keys", keys: ["tier"] },
    });
    expect(pageFacts4x(probed, "extension").mode).toBe("extension");
    expect(noData4x(evidence)).toBeUndefined();
    const flows = (evidence.files["flow.json"]?.json ?? []) as Rec[];
    expect(flows.length).toBeGreaterThan(0);
  });

  it("A-4 (4.x): the page request adds the flow's rules' CSS and XPath elements, each with its frame path", () => {
    const withRule = capture("content-4x");
    (withRule["flow.json"] as Rec[])[0] = {
      ...(withRule["flow.json"] as Rec[])[0],
      attachedRule: { id: 77 },
    };
    withRule["rules.json"] = [
      {
        id: 77,
        ruleContextPool: {
          elementPool: {
            x: { elementIdentificationType: 4, XPath: "//h1" },
            c: { elementIdentificationType: 3, CSS: "#c" },
            f: {
              elementIdentificationType: 4,
              XPath: "//a",
              IFramePath: "iframe#outer,iframe.inner",
            },
            p: { elementIdentificationType: 1 },
          },
        },
      },
      {
        id: 78,
        ruleContextPool: {
          elementPool: { y: { elementIdentificationType: 4, XPath: "//p" } },
        },
      },
    ];
    expect(
      page4xRequest(evidenceFrom(withRule), "18515").steps.filter((s) =>
        s.id.startsWith("rule:"),
      ),
    ).toEqual([
      { id: "rule:77:x", type: 4, selector: "//h1" },
      { id: "rule:77:c", type: 3, selector: "#c" },
      {
        id: "rule:77:f",
        type: 4,
        selector: "//a",
        framePath: ["iframe#outer", "iframe.inner"],
      },
    ]);
  });

  it("R4-01: the page request carries the CSS and XPath anchors of the flow's milestone pages, in the frame each names", () => {
    const files = capture("content-4x");
    files["flow-18515.json"] = [
      { id: 1, isMilestone: true, formId: 9 },
      { id: 2, isMilestone: true, formId: 10 },
      { id: 3, formId: 11 },
    ];
    const anchors = [
      { elementIdentificationType: 4, XPath: "//form" },
      { elementIdentificationType: 1, attachTo: "#picked" },
      {
        elementIdentificationType: 3,
        CSS: "h1",
        frames: [{ attachIn: "iframe#main" }],
      },
    ];
    files["form.json"] = [
      { id: 9, frameIdentificationType: 1, formIdentification: anchors },
      {
        id: 10,
        frameIdentificationType: 3,
        URI: "/x",
        formIdentification: anchors,
      },
      { id: 11, frameIdentificationType: 5, formIdentification: anchors },
    ];
    expect(
      page4xRequest(evidenceFrom(files), "18515").steps.filter((s) =>
        s.id.startsWith("form-"),
      ),
    ).toEqual([
      { id: "form-9-0", type: 4, selector: "//form" },
      { id: "form-9-2", type: 3, selector: "h1", framePath: ["iframe#main"] },
    ]);
  });

  it("SCR-08/4x: the page request carries the scripts' element lookups, and their counts reach the page facts", () => {
    const evidence = evidenceFrom(capture("content-4x"));
    evidence.files["segment-js.js"] = {
      name: "segment-js.js",
      status: "ok",
      text: "return { dept: document.getElementById('dept-zq9').textContent }",
    };
    expect(page4xRequest(evidence, undefined).lookups).toEqual([
      { how: "id", value: "dept-zq9" },
    ]);
    const lookups = {
      "id\u0000dept-zq9": { state: "found" as const, count: 0, visible: false },
    };
    expect(pageFacts4x(read({ lookups })).lookups).toEqual(lookups);
  });

  it("SCR-09/4x: the page request asks for the segments' variables, and their presence reaches the page facts", () => {
    const evidence = evidenceFrom(capture("content-4x"));
    evidence.files["segments.json"] = {
      name: "segments.json",
      status: "ok",
      json: [
        {
          id: 1,
          name: "Approvers",
          conditions: [
            [{ category: "SESSION_STORAGE", key: "SESSION_STORAGE.step" }],
          ],
        },
      ],
    };
    expect(page4xRequest(evidence, undefined).worldReads).toEqual({
      isolated: [{ kind: "segment4x", path: "sessionStorage.step" }],
      main: [],
    });
    const worldReads = {
      "isolated\u0000segment4x\u0000sessionStorage.step": {
        state: "absent" as const,
      },
    };
    expect(pageFacts4x(read({ worldReads })).worldReads).toEqual(worldReads);
  });
});

describe("noData4x: a file the case cannot read (owner C14 gap, 4.x)", () => {
  const withFile = (name: string, file: Record<string, unknown>) => {
    const evidence = evidenceFrom(capture("content-4x"));
    return {
      ...evidence,
      files: { ...evidence.files, [name]: { name, ...file } },
    } as ClientEvidence;
  };

  it("the symptom's own file, unread, is no data, said in words", () => {
    const evidence = withFile("announcement.json", {
      status: "failed",
      detail: "The body is not JSON.",
    });
    expect(noData4x(evidence, true, ["S-ANNOUNCE"])).toBe(
      "The request for announcement.json failed (The body is not JSON.).",
    );
    expect(noData4x(evidence, true, ["S-TOOLTIP"])).toBeUndefined();
  });

  it("a workflow's flow.json, unread, is no data even with app-urls.json read", () => {
    const evidence = withFile("flow.json", {
      status: "http_error",
      httpStatus: 500,
    });
    expect(noData4x(evidence, true, ["S-LIST"])).toBe(
      "flow.json failed to load (HTTP 500).",
    );
  });

  it("a tooltip.json the Agent did not read is no data, with why, not a failed request", () => {
    const evidence = withFile("tooltip.json", {
      status: "not_read",
      httpStatus: 200,
      detail: "The file is over 5242880 bytes, the limit for one file.",
    });
    expect(noData4x(evidence, true, ["S-TOOLTIP"])).toBe(
      "tooltip.json was not read. The file is over 5242880 bytes, the limit for one file.",
    );
  });

  it("a list that was never published is one of none, unless the whole environment is missing", () => {
    const evidence = withFile("announcement.json", {
      status: "http_error",
      httpStatus: 404,
    });
    expect(noData4x(evidence, true, ["S-ANNOUNCE"])).toBeUndefined();
    const nothing = {
      ...evidence,
      files: Object.fromEntries(
        Object.keys(evidence.files).map((name) => [
          name,
          { name, status: "http_error", httpStatus: 404 },
        ]),
      ),
    } as ClientEvidence;
    expect(noData4x(nothing, true, ["S-ANNOUNCE"])).toMatch(
      /^Nothing is published for the environment this check read/,
    );
  });

  it("an empty list stays the groups' finding", () => {
    const evidence = withFile("announcement.json", {
      status: "empty",
      httpStatus: 200,
      json: [],
    });
    expect(noData4x(evidence, true, ["S-ANNOUNCE"])).toBeUndefined();
  });

  it("with neither flow.json nor app-urls.json read, the reason is in words, with no failure code", () => {
    const evidence = withFile("app-urls.json", {
      status: "failed",
      detail: "The body is not JSON.",
    });
    const both = {
      ...evidence,
      files: {
        ...evidence.files,
        "flow.json": {
          name: "flow.json",
          status: "body_unavailable",
          detail: "The file is over 5000000 bytes, the limit for one file.",
        },
      },
    } as ClientEvidence;
    const reason = noData4x(both, true, ["S-ANNOUNCE"]);
    expect(reason).not.toMatch(/\b(?:body_unavailable|failed:)/);
    expect(reason).toContain("flow.json");
  });
});
