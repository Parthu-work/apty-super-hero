import { newCase, RULE_LABELS, siteKeyOf } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { forgetCaseIds, rememberCaseIds } from "../apty/case-run/known-ids.js";
import {
  SUPPORT_FIELD_SETS,
  supportFieldsFor,
} from "../apty/diagnosis/support-fields.js";
import type { DiagnosisResult } from "../apty/diagnosis/types.js";
import { specFor } from "../apty/replay/catalogue.js";
import { redactTextStrict } from "../runtime/redaction-mode.js";
import {
  buildSupportBundle,
  SUPPORT_BUNDLE_MAX_BYTES,
  safePageUrl,
} from "./support-bundle.js";

const NOW = new Date("2026-11-12T10:00:00.000Z");
const CHUNK_WORD = "Zorblaxian";
const EMAIL = "jane.doe@customer.example";
const TOKEN =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl";
const USER_ID = "user 4815162342";

const RESULT = {
  packId: "content-not-visible",
  cardPageId: "4001",
  verifiedOn: "from code",
  subject: { kind: "workflow", matched: [] },
  gates: [
    {
      id: "segment",
      status: "fail",
      ruleId: "CNV-03",
      reason: "hiddenFromWidget",
      params: { segmentIds: "41, 42" },
      detail: "",
      evidence: [],
      cardPageId: "4001",
    },
  ],
  verdict: {
    status: "cause_found",
    headline: "FIXTURE",
    causes: [
      {
        ruleId: "CNV-03",
        cardPageId: "4001",
        params: { sourceId: "wf-1001" },
        summary: `KB says turn on ${CHUNK_WORD}`,
        fix: "",
        evidence: [
          `workflow.json: {"sourceId":"wf-1001","owner":"${EMAIL}","token":"${TOKEN}","url":"https://crm.acme-corp.com/leads/4815162342?x=1"}`,
          `segment.json: ${"x".repeat(9000)}`,
        ],
      },
    ],
  },
  confidence: "likely",
  files: [{ name: "workflow.json", status: "ok", httpStatus: 200 }],
  notChecked: [],
} as unknown as DiagnosisResult;

const record = () => ({
  ...newCase("conv", NOW, { tabHost: "crm.acme-corp.com", random: () => 0 }),
  symptom: `my tour is gone, ${EMAIL}`,
  aptyVersion: "4.x" as const,
  versionSource: "files" as const,
  mode: "Extension",
  finding: {
    ruleId: "CNV-03",
    cause: "hiddenFromWidget",
    cardPageId: "4001",
    confidence: "likely",
    verification: "from code, not runtime-verified",
  },
  checks: [
    {
      packId: "content-not-visible",
      at: NOW.toISOString(),
      status: "cause_found",
      ruleIds: ["CNV-03"],
    },
  ],
});

const build = (extra = {}) =>
  buildSupportBundle({
    record: record(),
    result: RESULT,
    consoleErrors: [
      `[Apty] failed for ${EMAIL} at https://crm.acme-corp.com/x/123`,
      USER_ID,
    ],
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0.0.0 Safari/537.36",
    extensionVersion: "0.1.0",
    redact: redactTextStrict,
    cardLink: (id) =>
      `https://apty.atlassian.net/wiki/spaces/A4PKH/pages/${id}`,
    ...extra,
  });

describe("supportFieldsFor (KB-RAG K25, L2)", () => {
  it("each rule resolves to structured keys; a rule with no list gets the default", () => {
    expect(supportFieldsFor("CNV-03")).toEqual(
      expect.arrayContaining([
        "aptyVersion",
        "workflowId",
        "segmentIds",
        "fileEntry:workflow.json",
      ]),
    );
    expect(supportFieldsFor("XYZ-01")).toEqual([
      "aptyVersion",
      "mode",
      "environment",
      "browser",
      "pageOrigin",
    ]);
  });

  it("no rule family falls back to the defaults, and each but the page's own has the client version, the item, and Apty's console lines", () => {
    const families = [
      ...new Set(Object.keys(RULE_LABELS).map((id) => id.split("-")[0] ?? "")),
    ];
    const declared = new Set(SUPPORT_FIELD_SETS.map((s) => s.rule));
    expect(families.filter((f) => !declared.has(f))).toEqual([]);
    const named = families.filter((f) => /^(?:[A-Z]{2}[45]|SCR)$/.test(f));
    expect(named).toEqual(
      expect.arrayContaining(["FL4", "LD5", "ST5", "TP4", "VD5", "SCR", "KC5"]),
    );
    for (const family of named) {
      const fields = supportFieldsFor(`${family}-01`);
      expect(fields, family).toEqual(
        expect.arrayContaining([
          "clientVersion",
          "mode",
          "itemId",
          "aptyConsoleLines",
          expect.stringMatching(/^fileEntry:/),
          expect.stringMatching(/^statusCode:/),
        ]),
      );
    }
    expect(supportFieldsFor("SCR-01", "4.x")).toContain(
      "fileEntry:custom-js.js",
    );
    expect(supportFieldsFor("SCR-01", "5.x")).not.toContain(
      "fileEntry:custom-js.js",
    );
  });

  it("names only files its version publishes", () => {
    const unknown = SUPPORT_FIELD_SETS.flatMap(({ rule, versions, fields }) =>
      fields
        .filter((f) => /^(?:fileEntry|statusCode):/.test(f))
        .flatMap((f) =>
          versions
            .filter((v) => !specFor(v, f.slice(f.indexOf(":") + 1)))
            .map((v) => `${rule} ${v} ${f}`),
        ),
    );
    expect(unknown).toEqual([]);
    expect(supportFieldsFor("C4X-01")).toEqual(
      expect.arrayContaining(["fileEntry:flow.json", "statusCode:flow.json"]),
    );
  });
});

describe("buildSupportBundle", () => {
  it("fills each requested field from the case and the check, and marks what is missing with a hint", () => {
    const { bundle, missing } = build();
    expect(bundle).toMatchObject({
      schema: "apty-support-bundle",
      version: 1,
      case: { id: "CASE-20261112-0000", outcome: "open" },
      fields: {
        aptyVersion: "4.x",
        mode: "Extension",
        browser: "Chrome 131",
        pageOrigin: "https://customer-app",
        workflowId: "wf-1001",
        segmentIds: ["41", "42"],
        "statusCode:workflow.json": 200,
      },
      finding: {
        ruleId: "CNV-03",
        cards: [
          {
            pageId: "4001",
            link: "https://apty.atlassian.net/wiki/spaces/A4PKH/pages/4001",
          },
        ],
      },
      statusCodes: { "workflow.json": 200 },
      browser: "Chrome 131",
      extensionVersion: "0.1.0",
    });
    expect(bundle.fields.environment).toEqual({
      missing: true,
      hint: expect.stringMatching(/environment/),
    });
    expect(missing).toContain("environment");
    expect(missing).toContain("clientVersion");
  });

  it("fills an item's own fields: its name, its step file by id, and only the console lines with Apty in them", () => {
    const { bundle, missing } = build({
      record: { ...record(), aptyVersion: "5.x", finding: undefined },
      result: {
        ...RESULT,
        subject: { kind: "workflow", name: "Close books", matched: [] },
        gates: [],
        verdict: {
          ...RESULT.verdict,
          causes: [
            {
              ...RESULT.verdict.causes[0],
              ruleId: "ST5-01",
              params: {},
              evidence: ['workflow-ab12.json: "Step two"', "page: other"],
            },
          ],
        },
        files: [{ name: "workflow-ab12.json", status: "ok", httpStatus: 403 }],
      },
      consoleErrors: ["[Apty] failed", "the application's own line"],
    });
    expect(bundle.fields).toMatchObject({
      itemId: "Close books",
      "fileEntry:workflow-{workflowId}.json": 1,
      "statusCode:workflow-{workflowId}.json": 403,
      aptyConsoleLines: ["[Apty] failed"],
    });
    expect(bundle.fileEntries).toEqual([
      expect.objectContaining({ file: "workflow-ab12.json" }),
    ]);
    expect(missing).toContain("fileEntry:workflow.json");
  });

  it("names a user's file without the user's id", () => {
    const { json, bundle } = build({
      record: { ...record(), finding: undefined },
      result: {
        ...RESULT,
        gates: [],
        verdict: {
          ...RESULT.verdict,
          causes: [
            {
              ...RESULT.verdict.causes[0],
              ruleId: "UH5-C-2",
              evidence: ["users/jdoe7.json: no completed item"],
            },
          ],
        },
        files: [{ name: "users/jdoe7.json", status: "ok", httpStatus: 200 }],
      },
    });
    expect(json).not.toContain("jdoe7");
    expect(bundle.fields).toMatchObject({
      "fileEntry:users/{userId}.json": 1,
      "statusCode:users/{userId}.json": 200,
    });
  });

  it("holds no email, token, user id, customer host or KB card text, in the JSON or the text form", () => {
    const { json, markdown } = build();
    for (const text of [json, markdown]) {
      expect(text).not.toContain(EMAIL);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain("4815162342");
      expect(text).not.toContain("acme-corp");
      expect(text).not.toContain(CHUNK_WORD);
    }
    expect(json).toContain("https://customer-app/leads/:id");
  });

  // Owner review of 42b4cd6c: a 4.x tenant key has no shape a rule catches.
  it("holds none of the case's tenant, application or environment IDs, by value", () => {
    rememberCaseIds("yA87eWGa", "301");
    try {
      const { json, markdown } = build({
        consoleErrors: ["[Apty] flow.json for yA87eWGa, app 301: HTTP 404"],
        record: { ...record(), environment: "yA87eWGa" },
      });
      for (const text of [json, markdown]) {
        expect(text).not.toContain("yA87eWGa");
        expect(text).not.toMatch(/\b301\b/);
      }
      expect(json).toContain("wf-1001");
    } finally {
      forgetCaseIds();
    }
  });

  it("cuts each file entry to 4 KB and the bundle to 200 KB, trimming file entries first", () => {
    const { bundle } = build();
    for (const { entry } of bundle.fileEntries) {
      expect(new TextEncoder().encode(entry).length).toBeLessThanOrEqual(4096);
    }
    const huge = build({
      consoleErrors: Array.from({ length: 60 }, () => "e".repeat(1000)),
    });
    expect(huge.bundle.consoleErrors).toHaveLength(50);
    const many = {
      ...RESULT,
      verdict: {
        ...RESULT.verdict,
        causes: [
          {
            ...RESULT.verdict.causes[0],
            evidence: Array.from(
              { length: 80 },
              (_, i) => `workflow.json: ${i} ${"y".repeat(5000)}`,
            ),
          },
        ],
      },
    } as unknown as DiagnosisResult;
    const capped = build({ result: many });
    expect(new TextEncoder().encode(capped.json).length).toBeLessThanOrEqual(
      SUPPORT_BUNDLE_MAX_BYTES,
    );
    expect(capped.bundle.fileEntries.length).toBeLessThan(80);
    expect(capped.bundle.consoleErrors.length).toBeGreaterThan(0);
  });

  it("leaves out a file the deny list names, and gives the same output every time", () => {
    const denied = build({ denyList: ["workflow.json"] });
    expect(
      denied.bundle.fileEntries.filter((e) => e.file === "workflow.json"),
    ).toEqual([]);
    expect(build().json).toBe(build().json);
  });

  it("safePageUrl keeps Apty and Atlassian hosts, drops query and fragment, and replaces ids", () => {
    expect(safePageUrl("https://app.apty.io/studio/123/edit?token=x#y")).toBe(
      "https://app.apty.io/studio/:id/edit",
    );
    expect(safePageUrl("https://intranet.example.org/a/0f8e2c1d9a7b")).toBe(
      "https://customer-app/a/:id",
    );
  });
});

describe("the DOM Config block (KB-RAG K26 C4)", () => {
  const withDomConfig = () => ({
    ...record(),
    domConfig: {
      runId: "dc-1",
      at: NOW.toISOString(),
      pages: 4,
      rules: 7,
      warnings: 2,
      exportSha256: "b".repeat(64),
      settingsFile: '{"attributePriority":["id"],"maxZIndex":null}',
    },
  });

  it("carries the counts and hash, and the settings file only when ticked", () => {
    const counts = build({ record: withDomConfig() });
    expect(counts.bundle.domConfig).toEqual({
      runId: "dc-1",
      at: NOW.toISOString(),
      pages: 4,
      rules: 7,
      warnings: 2,
      exportSha256: "b".repeat(64),
    });
    expect(counts.markdown).toContain(
      "- DOM Config run dc-1: 4 pages, 7 rules, 2 warnings",
    );
    const ticked = build({
      record: withDomConfig(),
      includeDomConfigSettings: true,
    });
    expect(ticked.bundle.domConfig?.settingsFile).toEqual({
      attributePriority: ["id"],
      maxZIndex: null,
    });
  });

  it("has no block for a case with no DOM Config run", () => {
    expect(build().bundle.domConfig).toBeUndefined();
  });
});

describe("one site per bundle (KB-RAG K27, F4)", () => {
  it("leaves out a check that ran on another site than the case's", () => {
    const same = build({ resultSite: siteKeyOf("crm.acme-corp.com") });
    expect(same.bundle.statusCodes).toEqual({ "workflow.json": 200 });
    const other = build({
      resultSite: siteKeyOf("erp.other-customer.example"),
    });
    expect(other.bundle.statusCodes).toEqual({});
    expect(other.bundle.fileEntries).toEqual([]);
    expect(other.json).not.toContain("wf-1001");
  });
});
