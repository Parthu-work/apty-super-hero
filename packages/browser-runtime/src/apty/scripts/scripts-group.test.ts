import { describe, expect, it } from "vitest";
import type { ClientEvidence, LoadedFile } from "../diagnosis/types";
import {
  applicationScripts5x,
  scriptLookupRefs,
  scripts4x,
  scripts5x,
} from "./scripts-group";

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
    expect(applicationScripts5x.files("5.x", "S-LIST")).toEqual([
      "application-script.json",
    ]);
    expect(applicationScripts5x.files("4.x", "S-LIST")).toEqual([]);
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
      rows(applicationScripts5x, files).map((r) => [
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

describe("the Scripts group: Block B-2 conditions", () => {
  const ruleRows = (
    pack: { run(input: never): ReturnType<typeof scripts4x.run> },
    files: ClientEvidence,
    ruleId: string,
    page: Record<string, unknown> = {},
  ) =>
    pack
      .run({ evidence: files, symptoms: ["S-LIST"], page, now: 0 } as never)
      .rows.filter((r) => r.ruleId === ruleId)
      .map((r) => [r.status, r.label]);

  it("SCR-07/5x: an APPLICATION_LOAD script setting a page global fails in Extension mode only", () => {
    const files = evidence({
      name: "application-script.json",
      status: "ok",
      json: [
        {
          id: "s1",
          name: "Boot",
          executeOn: "APPLICATION_LOAD",
          scriptContent: "window.tier = 'gold'",
        },
      ],
    });
    expect(
      ruleRows(applicationScripts5x, files, "SCR-07", { mode: "extension" }),
    ).toEqual([
      [
        "fail",
        "Application script \"Boot\" → APPLICATION_LOAD script: the script sets window.tier, but in Extension mode it runs in the extension's isolated world, so the page's own code never sees it.",
      ],
    ]);
    expect(
      ruleRows(applicationScripts5x, files, "SCR-07", { mode: "injected" }),
    ).toEqual([]);
    expect(ruleRows(scripts5x, files, "SCR-07", { mode: "extension" })).toEqual(
      [],
    );
  });

  it("SCR-15/5x: a domConfig function that does not parse is an issue of the Scripts group", () => {
    const appData = (screenTokenFunction: string) =>
      evidence({
        name: "app-data.json",
        status: "ok",
        json: { config: { domConfig: { screenTokenFunction } } },
      });
    const [bad] = ruleRows(scripts5x, appData("(doc) => {"), "SCR-15");
    expect(bad?.[0]).toBe("fail");
    expect(bad?.[1]).toMatch(
      /^The application's DOM settings → screenTokenFunction: does not parse/,
    );
    expect(
      ruleRows(scripts5x, appData("(doc) => doc.title"), "SCR-15"),
    ).toEqual([]);
  });

  it("SCR-17/4x: a segment key walking with * or .. is ? (whether the value is a list is the page's data)", () => {
    const files = evidence({
      name: "segments.json",
      status: "ok",
      json: [
        {
          id: 1,
          name: "Approvers",
          conditions: [
            [
              { category: "CUSTOM", key: "application_customData.roles.*" },
              { category: "CUSTOM", key: "application_customData..region" },
              { category: "CUSTOM", key: "application_customData.tier" },
              {
                category: "WINDOW_VARIABLE",
                key: "application_customData.WINDOW_VARIABLE.a.*",
              },
            ],
          ],
        },
      ],
    });
    expect(ruleRows(scripts4x, files, "SCR-17")).toEqual([
      [
        "unknown",
        'Segment "Approvers" reads "application_customData.roles.*" with a wildcard',
      ],
      [
        "unknown",
        'Segment "Approvers" reads "application_customData..region" with a wildcard',
      ],
    ]);
  });

  it("SCR-20/4x: a step script's goto past the flow's steps is an issue", () => {
    const files = evidence({
      name: "flow-9.json",
      status: "ok",
      json: [{ script: "letzNavApi.flow.goto(3)" }, { isDecisionPoint: true }],
    });
    expect(ruleRows(scripts4x, files, "SCR-20")).toEqual([
      [
        "fail",
        "Step 1 of flow-9.json → step script: letzNavApi.flow.goto goes nowhere: it counts the flow's steps from 1, skipping decision points, and this flow has 1 such step, so the step number is out of range.",
      ],
    ]);
  });
});

describe("the Scripts group: Block B-2b element lookups (SCR-08)", () => {
  const key = (how: string, value: string) => `${how}\u0000${value}`;
  const scriptRows = (
    pack: { run(input: never): ReturnType<typeof scripts4x.run> },
    files: ClientEvidence,
    page: Record<string, unknown>,
  ) => {
    const out = pack.run({
      evidence: files,
      symptoms: ["S-LIST"],
      page,
      now: 0,
    } as never);
    return {
      out,
      rows: out.rows
        .filter((r) => r.ruleId === "SCR-08")
        .map((r) => [r.status, r.label]),
    };
  };
  const domChange = evidence({
    name: "application-script.json",
    status: "ok",
    json: [
      {
        id: "s1",
        name: "Tier",
        executeOn: "DOM_CHANGE",
        scriptContent:
          "const a = document.querySelector('.tier-badge'); const b = document.getElementById('tier-zq9'); const c = $('tr:visible'); return { tier: a && b && c };",
      },
    ],
  });

  it("SCR-08/5x: a lookup that finds nothing is a candidate, one the browser rejects is ?, and no selector is printed", () => {
    const { out, rows } = scriptRows(applicationScripts5x, domChange, {
      lookups: {
        [key("css", ".tier-badge")]: {
          state: "found",
          count: 3,
          visible: true,
        },
        [key("id", "tier-zq9")]: { state: "found", count: 0, visible: false },
        [key("css", "tr:visible")]: { state: "invalid" },
      },
    });
    expect(rows).toEqual([
      [
        "unknown",
        'Application script "Tier" → DOM_CHANGE script: element lookup 2 of 3 (an element ID) finds nothing on this page',
      ],
      [
        "unknown",
        'Application script "Tier" → DOM_CHANGE script: element lookup 3 of 3 (a CSS selector) could not be checked',
      ],
    ]);
    expect(out.causes).toMatchObject([{ ruleId: "SCR-08", kind: "candidate" }]);
    expect(JSON.stringify(out)).not.toMatch(/tier-badge|tier-zq9|tr:visible/);
  });

  it("SCR-08/5x: lookups that find visible elements pass; with no page read there is no row", () => {
    const found = { state: "found", count: 1, visible: true };
    expect(
      scriptRows(applicationScripts5x, domChange, {
        lookups: {
          [key("css", ".tier-badge")]: found,
          [key("id", "tier-zq9")]: found,
          [key("css", "tr:visible")]: found,
        },
      }).rows,
    ).toEqual([
      [
        "pass",
        'Application script "Tier" → DOM_CHANGE script: its 3 element lookups find visible elements on this page',
      ],
    ]);
    expect(scriptRows(applicationScripts5x, domChange, {}).rows).toEqual([]);
  });

  it("SCR-08/4x: a lookup that finds only hidden elements is a candidate", () => {
    const { out, rows } = scriptRows(
      scripts4x,
      evidence({
        name: "segment-js.js",
        status: "ok",
        text: "return { dept: document.querySelector('#dept-zq9').textContent }",
      }),
      {
        mode: "injected",
        cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
        lookups: {
          [key("css", "#dept-zq9")]: {
            state: "found",
            count: 2,
            visible: false,
          },
        },
      },
    );
    expect(rows).toEqual([
      [
        "unknown",
        "segment-js.js → segment script: element lookup 1 of 1 (a CSS selector) finds only hidden elements",
      ],
    ]);
    expect(out.rows.find((r) => r.ruleId === "SCR-08")).toMatchObject({
      reason: expect.stringContaining(
        "matches 2 element(s), none of them visible",
      ),
    });
    expect(out.causes).toMatchObject([{ ruleId: "SCR-08", kind: "candidate" }]);
  });

  it("asks the page once for each distinct lookup across the case's scripts", () => {
    expect(
      scriptLookupRefs(
        "5.x",
        evidence(
          {
            name: "application-script.json",
            status: "ok",
            json: [
              {
                id: "s1",
                name: "A",
                executeOn: "DOM_CHANGE",
                scriptContent: "return { a: !!document.getElementById('x') }",
              },
              {
                id: "s2",
                name: "B",
                executeOn: "DOM_CHANGE",
                scriptContent:
                  "return { b: !!document.getElementById('x'), c: document.querySelectorAll('li').length }",
              },
            ],
          },
          { name: "rule.json", status: "ok", json: "not a list" },
        ),
      ),
    ).toEqual([
      { how: "id", value: "x" },
      { how: "css", value: "li" },
    ]);
  });
});
