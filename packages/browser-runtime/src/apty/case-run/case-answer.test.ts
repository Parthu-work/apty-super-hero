import { describe, expect, it, vi } from "vitest";
import tooltips from "../diagnosis/fixtures/content-5x/tooltip.json";
import type {
  ClientEvidence,
  DiagnosisResult,
  GateResult,
} from "../diagnosis/types";
import { packAsGroup, runCase4x, runCase5x } from "./case-answer";

const gate = (
  id: GateResult["id"],
  ruleId: GateResult["ruleId"],
): GateResult => ({
  id,
  status: "fail",
  ruleId,
  reason: "filesRead",
  params: {},
  detail: `${ruleId} detail`,
  evidence: [`${ruleId} evidence`],
  cardPageId: "1",
});

describe("packAsGroup (WP10 with session A's WP8 gates)", () => {
  it("puts each check gate in its checklist group, and the verdict's causes in the case", () => {
    const result = {
      packId: "element-not-found",
      cardPageId: "1",
      verifiedOn: "5.x",
      aptyVersion: "5.x",
      subject: { kind: "workflow", matched: [] },
      gates: [
        gate("load-locales", "LD5-03"),
        gate("permalink", "LC5-02"),
        gate("step-timing", "ST5-03"),
        gate("step-screen-token", "ST5-08"),
        gate("list-label", "LI5-02"),
      ],
      verdict: {
        status: "cause_found",
        headline: "x",
        causes: [
          {
            ruleId: "ST5-03",
            cardPageId: "1",
            params: { name: "Step 2" },
            summary: "s",
            fix: "f",
            evidence: ["e"],
          },
        ],
      },
      confidence: "likely",
      files: [],
      notChecked: [],
    } as DiagnosisResult;
    const out = packAsGroup(result).run({
      evidence: { connection: { ok: true }, observedNames: [], files: {} },
      symptoms: ["S-STEP"],
      page: {},
      now: 0,
    });
    expect(out.rows.map((r) => [r.ruleId, r.group])).toEqual([
      ["LD5-03", "Load"],
      ["LC5-02", "Launch"],
      ["ST5-03", "Steps"],
      ["ST5-08", "Element"],
      ["LI5-02", "Item"],
    ]);
    expect(out.causes).toEqual([
      expect.objectContaining({
        ruleId: "ST5-03",
        group: "Steps",
        kind: "issue",
        subject: "Step 2",
      }),
    ]);
  });
});

describe("several applications match the page (A-10)", () => {
  const PAGE = "https://crm.example.test/leads/42";
  const ok = (name: string, json: unknown) => ({ name, status: "ok", json });
  const checked = {
    packId: "content-not-visible",
    cardPageId: "1",
    verifiedOn: "5.x",
    aptyVersion: "5.x",
    subject: { kind: "workflow", matched: [] },
    gates: [],
    verdict: { status: "no_cause_in_data", headline: "x", causes: [] },
    confidence: "likely",
    files: [],
    notChecked: [],
  } as unknown as DiagnosisResult;

  it("5.x: the case reads the second application's list once and names the cause", async () => {
    const files = {
      "app-urls.json": ok("app-urls.json", [
        {
          id: "0a00000a",
          environments: [{ id: "e-x", order: 1, urls: ["*crm.example.test*"] }],
        },
        {
          id: "0b00000b",
          environments: [
            { id: "e-y", order: 1, urls: ["*example.test/leads*"] },
          ],
        },
      ]),
      "workflow.json": ok("workflow.json", [{ sourceId: "w1", name: "Other" }]),
    };
    const readOtherList = vi.fn(async () => [
      { sourceId: "y1", name: "Take a tour" },
    ]);
    const result = await runCase5x(["S-LAUNCH"], "Take a tour", checked, {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          envId: "env-e-x",
          files: Object.fromEntries(
            names.flatMap((n) =>
              n in files ? [[n, files[n as keyof typeof files]]] : [],
            ),
          ),
        }) as ClientEvidence,
      readOtherList,
      pageUrl: PAGE,
      now: 0,
    });
    expect(readOtherList).toHaveBeenCalledTimes(1);
    expect(
      result.rows.filter((r) => r.ruleId === "CTX5-W5-03").map((r) => r.status),
    ).toEqual(["info", "fail"]);
    expect(result.issues.map((c) => c.ruleId)).toContain("CTX5-W5-03");
  });

  it("R1-C S-ADMIN: a 5.x Admin audit shows the frame coverage (ADM5-01) and Ignore DOM events (ADM5-03) rows", async () => {
    const files = {
      "app-urls.json": ok("app-urls.json", [
        {
          id: "0a00000a",
          environments: [
            { id: "e-x", order: 1, urls: ["https://crm.example.test/"] },
          ],
        },
      ]),
      "app-data.json": ok("app-data.json", {
        id: "0a00000a",
        config: {
          domConfig: {
            ignoreDomChangeConditions: {
              type: "group",
              operator: "OR",
              children: [
                {
                  type: "condition",
                  operator: "contains",
                  left: { kind: "var", source: "attribute", key: "tag" },
                  right: { kind: "literal", value: "d" },
                },
              ],
            },
          },
        },
      }),
    };
    const result = await runCase5x(["S-ADMIN"], undefined, checked, {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          files: Object.fromEntries(
            names.flatMap((n) =>
              n in files ? [[n, files[n as keyof typeof files]]] : [],
            ),
          ),
        }) as ClientEvidence,
      pageUrl: PAGE,
      mode: "extension",
      frameUrls: ["https://pay.example.test/checkout"],
      now: 0,
    });
    const status = (ruleId: string) =>
      result.rows.filter((r) => r.ruleId === ruleId).map((r) => r.status);
    expect(status("LD5-ADM5-01")).toEqual(["info"]);
    expect(status("ST5-ADM5-03")).toEqual(["fail"]);
    expect(result.issues.map((c) => c.ruleId)).toContain("ST5-ADM5-03");
  });

  it("SPA5-01: the page's address move reaches the case and names the address rule", async () => {
    const files = {
      "workflow.json": ok("workflow.json", [
        {
          sourceId: "w1",
          name: "Take a tour",
          visibilityRuleId: "r-path",
          locales: [{ locale: "en", name: "Take a tour" }],
        },
      ]),
      "rule.json": ok("rule.json", [
        {
          id: "r-path",
          name: "On orders",
          definition: {
            type: "condition",
            operator: "startsWith",
            left: { kind: "var", source: "page", key: "path" },
            right: { kind: "literal", value: "/orders" },
          },
        },
      ]),
      "segment.json": ok("segment.json", []),
    };
    const load = async (names: readonly string[]) =>
      ({
        connection: { ok: true },
        observedNames: [],
        files: Object.fromEntries(
          names.flatMap((n) =>
            n in files ? [[n, files[n as keyof typeof files]]] : [],
          ),
        ),
      }) as ClientEvidence;
    const moved = await runCase5x(["S-LAUNCH"], "Take a tour", checked, {
      load,
      pageUrl: PAGE,
      routeMoved: ["path"],
      now: 0,
    });
    expect(moved.rows.find((r) => r.ruleId === "SPA5-01")?.status).toBe(
      "unknown",
    );
    expect(moved.candidates.map((c) => c.ruleId)).toContain("SPA5-01");
    const still = await runCase5x(["S-LAUNCH"], "Take a tour", checked, {
      load,
      pageUrl: PAGE,
      now: 0,
    });
    expect(still.rows.some((r) => r.ruleId === "SPA5-01")).toBe(false);
  });

  it("SCR-08/5x: the case asks the page for the scripts' element lookups and shows a miss as a candidate", async () => {
    const files = {
      "application-script.json": ok("application-script.json", [
        {
          id: "s1",
          name: "Tier",
          executeOn: "DOM_CHANGE",
          scriptContent:
            "return { tier: document.querySelector('.tier-zq9') ? 1 : 0 }",
        },
      ]),
      "rule.json": ok("rule.json", [
        {
          id: "r-aug",
          name: "Tier one",
          definition: {
            type: "condition",
            operator: "eq",
            left: { kind: "var", source: "augmentation", key: "tier" },
            right: { kind: "literal", value: 1 },
          },
        },
      ]),
    };
    const readLookups = vi.fn(async () => ({
      "css\u0000.tier-zq9": {
        state: "found" as const,
        count: 0,
        visible: false,
      },
    }));
    const result = await runCase5x(["S-LIST"], undefined, checked, {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          files: Object.fromEntries(
            names.flatMap((n) =>
              n in files ? [[n, files[n as keyof typeof files]]] : [],
            ),
          ),
        }) as ClientEvidence,
      readLookups,
      pageUrl: PAGE,
      now: 0,
    });
    expect(readLookups).toHaveBeenCalledWith([
      { how: "css", value: ".tier-zq9" },
    ]);
    expect(result.candidates.map((c) => c.ruleId)).toContain("SCR-08");
    expect(result.issues.map((c) => c.ruleId)).not.toContain("SCR-08");
  });

  it("SCR-09/5x: the case asks the page for the scripts' window paths and shows a missing one as an issue", async () => {
    const files = {
      "application-script.json": ok("application-script.json", [
        {
          id: "s1",
          name: "Tier",
          executeOn: "DOM_CHANGE",
          scriptContent:
            "return { tier: await apty.getWindowVar('crm.tier-zq9') }",
        },
      ]),
    };
    const readWorld = vi.fn(async () => ({
      "main\u0000path5x\u0000crm.tier-zq9": { state: "absent" as const },
    }));
    const result = await runCase5x(["S-LIST"], undefined, checked, {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          files: Object.fromEntries(
            names.flatMap((n) =>
              n in files ? [[n, files[n as keyof typeof files]]] : [],
            ),
          ),
        }) as ClientEvidence,
      readWorld,
      pageUrl: PAGE,
      now: 0,
    });
    expect(readWorld).toHaveBeenCalledWith({
      isolated: [],
      main: [{ kind: "path5x", path: "crm.tier-zq9" }],
    });
    expect(result.issues.map((c) => c.ruleId)).toContain("SCR-09");
  });

  it("SCR-22/5x: for a Salesforce application the case reads the page's aptyFrame, and for Workday the tenant and language", async () => {
    const run = async (code: string, sources: object) =>
      runCase5x(["S-LIST"], undefined, checked, {
        load: async (names) =>
          ({
            connection: { ok: true },
            observedNames: [],
            files: names.includes("app-data.json")
              ? {
                  "app-data.json": ok("app-data.json", {
                    code,
                    environments: [],
                  }),
                }
              : {},
          }) as ClientEvidence,
        pageUrl: PAGE,
        now: 0,
        ...sources,
      });
    const readSalesforceFrame = vi.fn(async () => "notUserData" as const);
    const salesforce = await run("SALESFORCE", { readSalesforceFrame });
    expect(readSalesforceFrame).toHaveBeenCalledOnce();
    expect(salesforce.issues.map((c) => c.ruleId)).toContain("SCR-22");

    const readWorld = vi.fn(async () => ({}));
    const workday = await run("WORKDAY", { readWorld, readSalesforceFrame });
    expect(readWorld).toHaveBeenCalledWith({
      isolated: [],
      main: [
        { kind: "text5x", path: "workday.tenant" },
        { kind: "text5x", path: "workday.language" },
      ],
    });
    expect(readSalesforceFrame).toHaveBeenCalledOnce();
    expect(workday.issues.map((c) => c.ruleId)).not.toContain("SCR-22");
  });

  it("4.x: the case reads the second application's flow.json once and names the cause", async () => {
    const files = {
      "app-urls.json": ok("app-urls.json", [
        { id: 11, environments: { 3: { url: "*crm.example.test*" } } },
        { id: 12, environments: { 7: { url: "*example.test/leads*" } } },
      ]),
      "flow.json": ok("flow.json", [{ id: 1, name: "Other" }]),
    };
    const readOtherList = vi.fn(async () => [{ id: 9, name: "Take a tour" }]);
    const result = await runCase4x(["S-LAUNCH"], "Take a tour", {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          envId: "3",
          files: Object.fromEntries(
            names.flatMap((n) =>
              n in files ? [[n, files[n as keyof typeof files]]] : [],
            ),
          ),
        }) as ClientEvidence,
      readPage: async () => undefined,
      readOtherList,
      pageUrl: PAGE,
      now: 0,
    });
    expect(readOtherList).toHaveBeenCalledWith("12", "7", "flow.json");
    expect(readOtherList).toHaveBeenCalledTimes(1);
    expect(
      result.rows.filter((r) => r.ruleId === "CTX4-P4-06").map((r) => r.status),
    ).toEqual(["info", "fail"]);
  });
});

describe("the 4.x language case (Phase 3, LO4)", () => {
  it("G4-05: the language the SE named reaches the 4.x case beside the item's name", async () => {
    const ok = (name: string, json: unknown) => ({ name, status: "ok", json });
    const files = {
      "langs.json": ok("langs.json", [
        { id: 1, code: "en", name: "English", showInPlayer: true },
        { id: 2, code: "fr", name: "French", aliasCodes: ["fr-ca"] },
      ]),
      "app-data.json": ok("app-data.json", { playerDefaultLocaleId: 1 }),
    };
    const result = await runCase4x(["S-LOCALE"], "Create a lead", {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          files: Object.fromEntries(
            names.flatMap((n) =>
              n in files ? [[n, files[n as keyof typeof files]]] : [],
            ),
          ),
        }) as ClientEvidence,
      readPage: async () => undefined,
      language: "fr",
      now: 0,
    });
    expect(
      result.rows.find((r) => r.id === "4.x:LO4-G4-05:wanted:2")?.status,
    ).toBe("fail");
  });
});

describe("the Phase 2 symptoms run as a case (ALL-FEATURES Phase 2 step 4)", () => {
  const checked = {
    packId: "content-not-visible",
    cardPageId: "1",
    verifiedOn: "5.x",
    aptyVersion: "5.x",
    subject: { kind: "tooltip", matched: [] },
    gates: [],
    verdict: { status: "no_cause_in_data", headline: "x", causes: [] },
    confidence: "likely",
    files: [],
    notChecked: [],
  } as unknown as DiagnosisResult;

  it("5.x S-TOOLTIP reads the tooltip's files and content-config.json, and shows the TP5 rows", async () => {
    const asked: string[] = [];
    const result = await runCase5x(["S-TOOLTIP"], "Lead source help", checked, {
      load: async (names) => {
        asked.push(...names);
        return {
          connection: { ok: true },
          observedNames: [],
          files: Object.fromEntries(
            names
              .filter((n) => n === "tooltip.json")
              .map((n) => [n, { name: n, status: "ok", json: tooltips }]),
          ),
        } as unknown as ClientEvidence;
      },
      now: 0,
    });
    expect(asked).toEqual(
      expect.arrayContaining(["tooltip.json", "content-config.json"]),
    );
    expect(result.rows.some((r) => r.ruleId?.startsWith("TP5-"))).toBe(true);
  });
});

describe("the tool groups get the element probe and the language (Phase 2 step 4)", () => {
  const checked = {
    packId: "content-not-visible",
    cardPageId: "1",
    verifiedOn: "5.x",
    aptyVersion: "5.x",
    subject: { kind: "tooltip", matched: [] },
    gates: [],
    verdict: { status: "no_cause_in_data", headline: "x", causes: [] },
    confidence: "likely",
    files: [],
    notChecked: [],
  } as unknown as DiagnosisResult;
  const load = async (names: readonly string[]) =>
    ({
      connection: { ok: true },
      observedNames: [],
      files: Object.fromEntries(
        names
          .filter((n) => n === "tooltip.json")
          .map((n) => [
            n,
            {
              name: n,
              status: "ok",
              json: [
                {
                  ...tooltips[0],
                  locales: [{ contentHTML: "<p>Aide</p>", locale: "fr" }],
                },
              ],
            },
          ]),
      ),
    }) as unknown as ClientEvidence;

  it("5.x: an element the probe did not find fails T5-04, and the SE's language decides T5-02", async () => {
    const result = await runCase5x(["S-TOOLTIP"], "Lead source help", checked, {
      load,
      toolElement: { element: "absent", seen: "Its element: matches nothing" },
      language: "de",
      now: 0,
    });
    const rule = (id: string) => result.rows.find((r) => r.ruleId === id);
    expect(rule("TP5-T5-04")?.status).toBe("fail");
    expect(rule("TP5-T5-04")?.evidence).toEqual([
      "Its element: matches nothing",
    ]);
    expect(rule("TP5-T5-02")?.status).toBe("fail");
    expect(result.issues.map((c) => c.ruleId)).toEqual(
      expect.arrayContaining(["TP5-T5-04", "TP5-T5-02"]),
    );
  });

  it("5.x: with one enabled language the widget's language decides T5-02; with several it stays a candidate", async () => {
    const withLocales =
      (codes: string[]) => async (names: readonly string[]) => {
        const base = await load(names);
        return {
          ...base,
          files: {
            ...base.files,
            ...(names.includes("application-locales.json")
              ? {
                  "application-locales.json": {
                    name: "application-locales.json",
                    status: "ok",
                    json: codes.map((localeCode) => ({
                      localeCode,
                      enabled: true,
                      isDefault: false,
                    })),
                  },
                }
              : {}),
          },
        } as ClientEvidence;
      };
    const only = await runCase5x(["S-TOOLTIP"], "Lead source help", checked, {
      load: withLocales(["de"]),
      now: 0,
    });
    expect(only.rows.find((r) => r.ruleId === "TP5-T5-02")?.status).toBe(
      "fail",
    );
    const several = await runCase5x(
      ["S-TOOLTIP"],
      "Lead source help",
      checked,
      { load: withLocales(["de", "ja"]), now: 0 },
    );
    expect(several.rows.find((r) => r.ruleId === "TP5-T5-02")?.status).toBe(
      "unknown",
    );
  });

  it("4.x: the page is asked for the named tooltip's element under its own key", async () => {
    const tooltip4x = {
      id: 5101,
      name: "Account owner help",
      elementIdentificationType: 4,
      XPath: "//select[@name='owner']",
    };
    const readPage = vi.fn(async () => undefined);
    await runCase4x(["S-TOOLTIP"], "Account owner help", {
      load: async (names) =>
        ({
          connection: { ok: true },
          observedNames: [],
          files: Object.fromEntries(
            names
              .filter((n) => n === "tooltip.json")
              .map((n) => [n, { name: n, status: "ok", json: [tooltip4x] }]),
          ),
        }) as unknown as ClientEvidence,
      readPage,
      now: 0,
    });
    expect(readPage).toHaveBeenCalledWith(
      expect.objectContaining({
        steps: [
          { id: "tooltip-5101", type: 4, selector: "//select[@name='owner']" },
        ],
      }),
    );
  });
});
