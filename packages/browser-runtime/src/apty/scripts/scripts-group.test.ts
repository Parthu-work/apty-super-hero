import { describe, expect, it } from "vitest";
import type { ClientEvidence, LoadedFile } from "../diagnosis/types";
import { augmentationScripts5x, scripts4x, scripts5x } from "./scripts-group";

const evidence = (...files: LoadedFile[]): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: Object.fromEntries(files.map((f) => [f.name, f])),
});

describe("the Scripts group", () => {
  it("asks for the rule files, and the item's steps for a launch or step symptom", () => {
    expect(scripts5x.files("5.x", "S-LIST", { itemId: "w" })).toEqual([
      "rule.json",
    ]);
    expect(scripts5x.files("5.x", "S-STEP", { itemId: "w" })).toEqual([
      "rule.json",
      "workflow-w.json",
    ]);
    expect(scripts4x.files("4.x", "S-LAUNCH", { itemId: "12" })).toEqual([
      "rules.json",
      "segment-js.js",
      "custom-css.css",
      "activities.json",
      "flow-12.json",
    ]);
    expect(scripts4x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("names each script by owner and field, with its problem as an issue, and never prints it", () => {
    const out = scripts5x.run({
      evidence: evidence({
        name: "rule.json",
        status: "ok",
        json: [
          {
            id: "r1",
            name: "Is manager",
            definition: {
              type: "condition",
              left: {
                kind: "var",
                source: "customScript",
                key: "return window.user.isManager",
              },
            },
          },
        ],
      }),
      symptoms: ["S-LIST"],
      now: 0,
    });
    expect(out.rows).toMatchObject([
      { group: "Scripts", status: "fail", ruleId: "SCR-06", version: "5.x" },
    ]);
    expect(out.causes).toMatchObject([{ ruleId: "SCR-06", kind: "issue" }]);
    expect(JSON.stringify(out)).not.toContain("isManager");
  });

  it("reads 4.x segment-js.js by the page's mode", () => {
    const run = (mode: "extension" | "injected") =>
      scripts4x
        .run({
          evidence: evidence({
            name: "segment-js.js",
            status: "ok",
            text: "return () => 1",
          }),
          symptoms: ["S-LIST"],
          // A known CSP that allows everything, so only the script's own rows show.
          page: {
            mode,
            cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
          },
          now: 0,
        } as never)
        .rows.map((r) => r.ruleId);
    expect(run("extension")).toEqual(["SCR-14"]);
    expect(run("injected")).toEqual(["SCR-OK"]);
  });

  it("SCR-12: fails where the page CSP blocks what the 4.x script type needs, passes where it allows it, and is ? with no CSP", () => {
    const files = evidence(
      { name: "segment-js.js", status: "ok", text: "return { a: 1 }" },
      { name: "custom-css.css", status: "ok", text: "a { color: red }" },
      {
        name: "rules.json",
        status: "ok",
        json: [
          {
            id: 1,
            name: "VIP",
            ruleContextPool: {
              customScriptPool: { k: { script: "return true" } },
            },
          },
        ],
      },
    );
    const csp = (
      mode: "extension" | "injected",
      cspAllows?: Record<string, boolean>,
    ) =>
      scripts4x
        .run({
          evidence: files,
          symptoms: ["S-LIST"],
          page: { mode, ...(cspAllows ? { cspAllows } : {}) },
          now: 0,
        } as never)
        .rows.filter((r) => r.ruleId === "SCR-12")
        .map((r) => r.status);
    const blocked = { eval: false, inlineScript: false, inlineStyle: false };
    const open = { eval: true, inlineScript: true, inlineStyle: true };
    expect(csp("extension", blocked)).toEqual(["fail", "fail"]);
    expect(csp("injected", blocked)).toEqual(["fail", "fail"]);
    expect(csp("extension", open)).toEqual([]);
    expect(csp("injected", open)).toEqual([]);
    expect(csp("extension")).toEqual(["unknown", "unknown"]);
  });

  it("SCR-10: fails for a key a rule or the user ID reads that the page's augmentation lacks, passes when present", () => {
    const files = evidence(
      {
        name: "rule.json",
        status: "ok",
        json: [
          {
            id: "r1",
            name: "Is VIP",
            definition: {
              type: "condition",
              left: { kind: "var", source: "augmentation", key: "tier.level" },
            },
          },
        ],
      },
      {
        name: "app-data.json",
        status: "ok",
        json: {
          config: {
            userIdentificationConfig: {
              type: "Augmentation",
              value: "employee",
            },
          },
        },
      },
    );
    const run = (page: Record<string, unknown>) =>
      scripts5x
        .run({ evidence: files, symptoms: ["S-LIST"], page, now: 0 } as never)
        .rows.filter((r) => r.ruleId === "SCR-10")
        .map((r) => [r.status, r.label]);
    expect(
      run({ augmentation: { state: "keys", keys: ["employee"] } }),
    ).toEqual([["fail", 'Augmentation key "tier" is missing on this page']]);
    expect(
      run({ augmentation: { state: "keys", keys: ["tier", "employee"] } }),
    ).toEqual([]);
    expect(
      run({ augmentation: { state: "absent" }, widgetPresent: true }).map(
        (r) => r[0],
      ),
    ).toEqual(["fail", "fail", "info"]);
    expect(
      run({ augmentation: { state: "unreadable" } }).map((r) => r[0]),
    ).toEqual(["unknown"]);
    expect(run({})).toEqual([]);
  });
});

describe("the Scripts group: Block B conditions", () => {
  type Out = ReturnType<typeof scripts4x.run>;
  /** The group's rows, each marked when the group listed it as a candidate cause. */
  const rows = (
    pack: { run(input: never): Out },
    files: ClientEvidence,
    page: Record<string, unknown> = {},
  ) => {
    const out = pack.run({
      evidence: files,
      symptoms: ["S-LIST"],
      page,
      now: 0,
    } as never);
    return out.rows.map((row) => ({
      ...row,
      candidate: out.causes.some(
        (c) =>
          c.kind === "candidate" &&
          `${row.version}:${c.ruleId}:${c.subject}` === row.id,
      ),
    }));
  };

  it("SCR-06/4x: a rule script reading window state is a candidate in Extension mode, not in injected mode", () => {
    const files = evidence({
      name: "rules.json",
      status: "ok",
      json: [
        {
          id: 5,
          name: "Is manager",
          ruleContextPool: {
            customScriptPool: {
              a: { script: "return window.user.isManager" },
            },
          },
        },
      ],
    });
    const scr06 = (mode: "extension" | "injected") =>
      rows(scripts4x, files, {
        mode,
        cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
      }).filter((r) => r.ruleId === "SCR-06");
    expect(scr06("extension").map((r) => [r.status, r.candidate])).toEqual([
      ["unknown", true],
    ]);
    expect(scr06("injected")).toEqual([]);
  });

  it("SCR-14/5x: asks for application-script.json and flags a DOM_CHANGE script that returns no record as a candidate", () => {
    expect(augmentationScripts5x.files("5.x", "S-LIST")).toEqual([
      "application-script.json",
    ]);
    expect(augmentationScripts5x.files("4.x", "S-LIST")).toEqual([]);
    const files = evidence({
      name: "application-script.json",
      status: "ok",
      json: [
        {
          id: "s1",
          name: "Tier",
          executeOn: "DOM_CHANGE",
          scriptContent: "return 'gold'",
        },
        {
          id: "s2",
          name: "Region",
          executeOn: "DOM_CHANGE",
          scriptContent: "return { region: 'emea' }",
        },
      ],
    });
    expect(
      rows(augmentationScripts5x, files).map((r) => [
        r.ruleId,
        r.status,
        r.candidate,
      ]),
    ).toEqual([
      ["SCR-14", "unknown", true],
      ["SCR-OK", "pass", false],
    ]);
    expect(
      rows(scripts5x, files).filter((r) => r.ruleId?.startsWith("SCR-1")),
    ).toEqual([]);
  });

  describe("SCR-11/4x: segment-script keys a segment or Custom user ID reads", () => {
    const files = evidence(
      {
        name: "segments.json",
        status: "ok",
        json: [
          {
            id: 1,
            name: "Gold users",
            conditions: [
              [
                {
                  category: "CUSTOM",
                  key: "application_customData.tier",
                  relation: "equals",
                  value: ["gold"],
                },
                {
                  category: "WINDOW_VARIABLE",
                  key: "application_customData.WINDOW_VARIABLE.app.region",
                  relation: "equals",
                  value: ["emea"],
                },
              ],
            ],
          },
        ],
      },
      {
        name: "app-data.json",
        status: "ok",
        json: { userIdentification: { type: "Custom", value: "empId" } },
      },
    );
    const scr11 = (page: Record<string, unknown>) =>
      rows(scripts4x, files, page)
        .filter((r) => r.ruleId === "SCR-11")
        .map((r) => [r.status, r.candidate, r.label]);

    it("is ? in Extension mode, where the result stays in the player", () => {
      expect(scr11({ mode: "extension" })).toEqual([
        [
          "unknown",
          false,
          "The segment script's keys cannot be read in Extension mode",
        ],
      ]);
    });

    it("fails for each missing key on an injected page, never for a storage condition", () => {
      expect(
        scr11({ mode: "injected", segmentData: { state: "keys", keys: [] } }),
      ).toEqual([
        ["fail", false, 'Segment-script key "tier" is missing on this page'],
        ["fail", false, 'Segment-script key "empId" is missing on this page'],
      ]);
      expect(
        scr11({
          mode: "injected",
          segmentData: { state: "keys", keys: ["tier", "empId"] },
        }),
      ).toEqual([]);
    });

    it("is a candidate when the result could not be read, and silent with no mode or no use", () => {
      expect(
        scr11({ mode: "injected", segmentData: { state: "unreadable" } }),
      ).toEqual([
        ["unknown", true, "The segment script's keys could not be read"],
      ]);
      expect(scr11({ mode: "injected" })).toEqual([
        ["unknown", true, "The segment script's keys could not be read"],
      ]);
      expect(scr11({})).toEqual([]);
      expect(
        rows(scripts4x, evidence(), { mode: "extension" }).filter(
          (r) => r.ruleId === "SCR-11",
        ),
      ).toEqual([]);
    });
  });
});
