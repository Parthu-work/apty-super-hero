import { describe, expect, it } from "vitest";
import type { ClientEvidence, LoadedFile } from "../diagnosis/types";
import {
  applicationScripts5x,
  scriptFrameItems4x,
  scriptLookupRefs,
  scripts4x,
  scripts5x,
  scriptWorldReadRequest,
  userSession5x,
} from "./scripts-group";
import { userSessionReads, wantsSalesforceFrame } from "./user-session-5x";

const evidence = (...files: LoadedFile[]): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: Object.fromEntries(files.map((f) => [f.name, f])),
});

/** A 5.x rule.json whose one rule reads the DOM_CHANGE scripts' result, augmentation key `key`. */
const readsAugmentation = (key: string): LoadedFile => ({
  name: "rule.json",
  status: "ok",
  json: [
    {
      id: "r-aug",
      name: "Gold tier",
      definition: {
        type: "condition",
        operator: "eq",
        left: { kind: "var", source: "augmentation", key },
        right: { kind: "literal", value: "gold" },
      },
    },
  ],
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
      "custom-js.js",
      "flow-12.json",
    ]);
    expect(scripts5x.files("5.x", "S-SCRIPT")).toEqual([
      "rule.json",
      "tooltip.json",
      "launcher.json",
      "validation.json",
    ]);
    expect(scripts4x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("reads the scripts of the tooltip, launcher or validation named, and of no other", () => {
    const element = (customScript: string) => ({
      identificationType: "CUSTOM_SCRIPT",
      customScript,
    });
    const files = evidence({
      name: "launcher.json",
      status: "ok",
      json: [
        {
          sourceId: "a",
          name: "Start tour",
          element: element("return document.querySelector('#start'"),
          launcherAction: {
            launcherType: "CUSTOM_SCRIPT",
            script: "window.open('/x'",
          },
        },
        { sourceId: "b", name: "Other", element: element("return (") },
      ],
    });
    const owners = (query?: string) =>
      scripts5x
        .run({
          evidence: files,
          symptoms: ["S-SCRIPT"],
          ...(query ? { query } : {}),
        })
        .causes.map((c) => [c.ruleId, c.summary?.split(":")[0]]);
    expect(owners("start tour")).toEqual([
      ["SCR-02", expect.stringContaining('Launcher "Start tour"')],
      ["SCR-02", expect.stringContaining('Launcher "Start tour"')],
    ]);
    expect(owners()).toEqual([]);
    const files4x = evidence({
      name: "tooltip.json",
      status: "ok",
      json: [
        {
          id: 7,
          name: "Tax",
          elementIdentificationType: 2,
          customScript: "return document.querySelector('#tax')",
        },
      ],
    });
    expect(scriptLookupRefs("4.x", files4x, "Tax")).toHaveLength(1);
    expect(scriptLookupRefs("4.x", files4x)).toEqual([]);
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
      page: { mode: "extension" },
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

  it("SCR-14/4x, SCR-03/5x: only the inferred part is a candidate; the verified part stays an issue (owner Q5)", () => {
    const segment = (text: string) =>
      scripts4x.run({
        evidence: evidence({ name: "segment-js.js", status: "ok", text }),
        symptoms: ["S-LIST"],
        page: {
          mode: "extension",
          cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
        },
        now: 0,
      } as never);
    const kinds = (out: ReturnType<typeof segment>, ruleId: string) =>
      out.causes.filter((c) => c.ruleId === ruleId).map((c) => c.kind);
    expect(kinds(segment("return document.body"), "SCR-14")).toEqual([
      "candidate",
    ]);
    expect(kinds(segment("return () => 1"), "SCR-14")).toEqual(["issue"]);

    const step = (customScript: string) =>
      scripts5x.run({
        evidence: evidence({
          name: "workflow-w.json",
          status: "ok",
          json: [
            {
              order: 1,
              element: { identificationType: "CUSTOM_SCRIPT", customScript },
            },
          ],
        }),
        symptoms: ["S-STEP"],
        now: 0,
      });
    expect(
      kinds(step("return fetch('/a').then((r) => r.ok)"), "SCR-03"),
    ).toEqual(["candidate"]);
    expect(kinds(step("await x; return 1"), "SCR-03")).toEqual(["issue"]);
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
      clientVersion = "4.29.4",
    ) =>
      scripts4x
        .run({
          evidence: files,
          symptoms: ["S-LIST"],
          page: {
            mode,
            snippet: { clientVersion },
            ...(cspAllows ? { cspAllows } : {}),
          },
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
    // From 4.29.5 a page nonce may allow the inline parts; from 4.29.6 an injected rule script needs no eval.
    for (const release of ["4.29.6", "4.29.17"]) {
      expect(csp("extension", blocked, release)).toEqual([
        "unknown",
        "unknown",
      ]);
      expect(csp("injected", blocked, release)).toEqual(["unknown"]);
    }
    expect(csp("injected", blocked, "4.30.0")).toEqual(["unknown", "unknown"]);
    const unread = scripts4x.run({
      evidence: files,
      symptoms: ["S-LIST"],
      page: { mode: "extension" },
      now: 0,
    } as never).causes;
    // Each candidate says which script it is about, so the list never repeats one line.
    const summaries = unread
      .filter((c) => c.ruleId === "SCR-12")
      .map((c) => c.summary);
    expect(new Set(summaries).size).toBe(2);
    expect(summaries[0]).toContain("segment-js.js");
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

  it("SCR-10: with an item named, a key only another item's rule reads is not its cause", () => {
    const readsTier = {
      id: "r1",
      name: "Is VIP",
      definition: {
        type: "condition",
        left: { kind: "var", source: "augmentation", key: "tier" },
      },
    };
    const run = (tooltip: Record<string, unknown>) =>
      scripts5x
        .run({
          evidence: evidence(
            { name: "rule.json", status: "ok", json: [readsTier] },
            { name: "segment.json", status: "ok", json: [] },
            {
              name: "tooltip.json",
              status: "ok",
              json: [{ sourceId: "t1", name: "Owner help", ...tooltip }],
            },
          ),
          symptoms: ["S-TOOLTIP"],
          query: "Owner help",
          page: { augmentation: { state: "keys", keys: ["team"] } },
          now: 0,
        } as never)
        .rows.filter((r) => r.ruleId === "SCR-10")
        .map((r) => r.status);
    expect(run({})).toEqual([]);
    expect(run({ visibilityRuleId: "r1" })).toEqual(["fail"]);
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
    const files = evidence(
      {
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
      },
      readsAugmentation("tier"),
    );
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

  it("R1-D CAP-02: Ignore Selector conditions that do not compile are a Scripts issue when no element check runs (S-ADMIN)", () => {
    const files = evidence({
      name: "app-data.json",
      status: "ok",
      json: {
        config: {
          domConfig: {
            ignoreElementSelectionConditions: {
              type: "condition",
              operator: "regex",
              left: { kind: "var", source: "attribute", key: "id" },
              right: { kind: "literal", value: "(" },
            },
          },
        },
      },
    });
    const run = (symptoms: string[]) =>
      scripts5x
        .run({ evidence: files, symptoms, now: 0 } as never)
        .rows.filter((r) => r.ruleId === "CAP-02");
    const [row] = run(["S-ADMIN"]);
    expect(row).toMatchObject({
      status: "fail",
      group: "Scripts",
      label: "The application's Ignore Selector conditions do not compile",
    });
    expect(row?.evidence?.[0]).toContain('id regex "(" does not compile');
    // R2-m3: always given; the case drops it where the element check gave CAP-02 too.
    expect(run(["S-STEP"])).toHaveLength(1);
  });

  it('SCR-15/5x: a function the extension\'s redaction blanked is ?, not an issue (the loader redacts every key holding "token")', () => {
    const files = evidence({
      name: "app-data.json",
      status: "ok",
      json: { config: { domConfig: { screenTokenFunction: "<REDACTED>" } } },
    });
    expect(ruleRows(scripts5x, files, "SCR-15")).toEqual([
      [
        "unknown",
        "The application's DOM settings → screenTokenFunction: redaction replaced part of it before it was read, so whether it parses as the player runs it is not known.",
      ],
    ]);
  });

  it("a row whose reason only repeats its label shows the sentence once (hand test 2026-12-08)", () => {
    const files = evidence({
      name: "app-data.json",
      status: "ok",
      json: { config: { domConfig: { screenTokenFunction: "<REDACTED>" } } },
    });
    const rows = scripts5x
      .run({ evidence: files, symptoms: [] })
      .rows.filter((r) => r.ruleId === "SCR-15");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.reason).toBeUndefined();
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

  it("D-09: a step script's pauseFlow ends the run and fail cancels it, each a candidate; goto alone gives no row", () => {
    const files = evidence({
      name: "flow-9.json",
      status: "ok",
      json: [
        { script: "if (window.done) letzNavApi.flow.pauseFlow();" },
        { script: "letzNavApi.flow.fail('no access')" },
        { script: "letzNavApi.flow.goto(1)" },
      ],
    });
    const out = scripts4x.run({
      evidence: files,
      symptoms: ["S-STEP"],
      now: 0,
    });
    expect(ruleRows(scripts4x, files, "FL4-D-09")).toEqual([
      [
        "unknown",
        "Step 1 of flow-9.json: its script ends the run with pauseFlow",
      ],
      [
        "unknown",
        "Step 2 of flow-9.json: its script can cancel the run with fail",
      ],
    ]);
    expect(
      out.causes.filter((c) => c.ruleId === "FL4-D-09").map((c) => c.kind),
    ).toEqual(["candidate", "candidate"]);
    expect(ruleRows(scripts4x, files, "SCR-03")).toEqual([]);
    expect(JSON.stringify(out)).not.toContain("window.done");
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
  const tierScript: LoadedFile = {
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
  };
  const domChange = evidence(tierScript, readsAugmentation("tier"));

  it("SCR-08/5x: a rule script's lookup that finds nothing in the top frame is ?, not a lead, as the player runs rule scripts in every frame", () => {
    const rule: LoadedFile = {
      name: "rule.json",
      status: "ok",
      json: [
        {
          id: "r1",
          name: "On the lead form",
          definition: {
            type: "group",
            operator: "and",
            children: [
              {
                type: "condition",
                left: {
                  source: "customScript",
                  key: "return !!document.querySelector('#create-a-lead')",
                },
                operator: "isTrue",
              },
            ],
          },
        },
      ],
    };
    const { out, rows } = scriptRows(scripts5x, evidence(rule), {
      lookups: {
        [key("css", "#create-a-lead")]: {
          state: "found",
          count: 0,
          visible: false,
        },
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[0]).toBe("unknown");
    expect(rows[0]?.[1]).toMatch(/in the top frame/);
    expect(out.causes.filter((c) => c.ruleId === "SCR-08")).toEqual([]);
  });

  it("SCR-08/5x: a rule script's lookup is read in every iframe too: a visible match in one passes, none in any is a lead, a silent iframe leaves it ?", () => {
    const rule: LoadedFile = {
      name: "rule.json",
      status: "ok",
      json: [
        {
          id: "r1",
          name: "On the lead form",
          definition: {
            type: "condition",
            left: {
              source: "customScript",
              key: "return !!document.querySelector('#create-a-lead')",
            },
            operator: "isTrue",
          },
        },
      ],
    };
    const withFrames = (inFrames: Record<string, unknown>) =>
      scriptRows(scripts5x, evidence(rule), {
        lookups: {
          [key("css", "#create-a-lead")]: {
            state: "found",
            count: 0,
            visible: false,
            inFrames,
          },
        },
      });
    expect(
      withFrames({ count: 1, visible: true, unread: 0 }).rows.map((r) => r[0]),
    ).toEqual(["pass"]);
    const oneSilent = withFrames({ count: 1, visible: true, unread: 1 });
    expect(oneSilent.rows.map((r) => r[0])).toEqual(["pass"]);
    expect(oneSilent.out.rows.filter((r) => r.ruleId === "SCR-26")).toEqual([
      expect.objectContaining({
        status: "unknown",
        reason: expect.stringMatching(
          /needs an answer from all of them: if one fails, the rule reads false/,
        ),
      }),
    ]);
    const none = withFrames({ count: 0, visible: false, unread: 0 });
    expect(none.rows[0]?.[1]).toMatch(
      /finds nothing in the top frame or any iframe/,
    );
    expect(none.out.causes).toMatchObject([
      { ruleId: "SCR-08", kind: "candidate" },
    ]);
    const silent = withFrames({ count: 0, visible: false, unread: 2 });
    expect(silent.rows[0]?.[0]).toBe("unknown");
    expect(silent.out.causes.filter((c) => c.ruleId === "SCR-08")).toEqual([]);
    expect(JSON.stringify(silent.out)).toMatch(
      /2 of the page's iframes did not answer/,
    );
  });

  describe("SCR-08/4x: where the 4.x player runs the script", () => {
    const rules: LoadedFile = {
      name: "rules.json",
      status: "ok",
      json: [
        {
          id: 5,
          name: "Order form",
          ruleContextPool: {
            customScriptPool: {
              a: { script: "return !!document.querySelector('#order')" },
            },
          },
        },
      ],
    };
    const framed: LoadedFile = {
      name: "flow-12.json",
      status: "ok",
      json: [
        {
          id: 1,
          elementIdentificationType: 2,
          iFramePath: "iframe#main",
          customScript:
            "return document.getElementById('total') || document.getElementsByClassName('sum  big')[0] || document.getElementsByTagName('my tag')[0]",
        },
        {
          id: 2,
          stepType: "Floating",
          iFramePath: "iframe#main",
          script: "document.querySelector('#hint')",
        },
      ],
    };

    it("looks for a framed step's script lookups in the step's frame, as CSS, and skips a tag name no selector can hold", () => {
      expect(scriptFrameItems4x(evidence(rules, framed))).toEqual([
        {
          id: "scr:4x:element:flow-12.json:1:0",
          type: 3,
          selector: '[id="total"]',
          framePath: ["iframe#main"],
        },
        {
          id: "scr:4x:element:flow-12.json:1:1",
          type: 3,
          selector: '[class~="sum"][class~="big"]',
          framePath: ["iframe#main"],
        },
      ]);
    });

    const frameRead = (state: string) => ({
      depth: 1,
      sameOriginAsTop: true,
      sameOriginAsParent: true,
      crossOriginAbove: false,
      skippedAbove: false,
      answered: true,
      zeroSize: false,
      snippet: false,
      owner: { ignoredId: false, rte: false, hidden: false, inShadow: false },
      onPath: {
        "scr:4x:element:flow-12.json:1:0": true,
        "scr:4x:element:flow-12.json:1:1": true,
      },
      elements: {
        "scr:4x:element:flow-12.json:1:0": state,
        "scr:4x:element:flow-12.json:1:1": "present",
      },
    });
    const page = (state: string, frames: unknown[] = [frameRead(state)]) => ({
      mode: "extension",
      cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
      elements: {
        "scr:4x:element:flow-12.json:1:0": "absent",
        "scr:4x:element:flow-12.json:1:1": "absent",
      },
      frames,
      lookups: {
        [key("css", "#order")]: {
          state: "found",
          count: 0,
          visible: false,
          inFrames: { count: 1, visible: true, unread: 0 },
        },
        [key("css", "#hint")]: { state: "found", count: 1, visible: true },
        [key("id", "total")]: { state: "found", count: 0, visible: false },
      },
    });
    const elementRows = (rows: unknown[][]) =>
      rows.filter((r) => String(r[1]).startsWith("Step 1"));

    it("judges a framed step's script in the step's frame, never by the top page", () => {
      expect(
        elementRows(
          scriptRows(scripts4x, evidence(rules, framed), page("present")).rows,
        ),
      ).toEqual([
        [
          "unknown",
          "Step 1 of flow-12.json → element custom script: 1 of its 3 element lookups was not checked",
        ],
      ]);
      const absent = scriptRows(
        scripts4x,
        evidence(rules, framed),
        page("absent"),
      );
      expect(elementRows(absent.rows)).toEqual([
        [
          "unknown",
          "Step 1 of flow-12.json → element custom script: element lookup 1 of 3 (an element ID) finds nothing in the step's frame",
        ],
      ]);
      expect(JSON.stringify(absent.out)).toMatch(
        /a same-origin frame 1 level deep/,
      );
      const covered = scriptRows(
        scripts4x,
        evidence(rules, framed),
        page("not_visible"),
      );
      expect(elementRows(covered.rows)).toEqual([
        [
          "unknown",
          "Step 1 of flow-12.json → element custom script: element lookup 1 of 3 (an element ID) finds a covered or hidden first match in the step's frame",
        ],
      ]);
      expect(
        covered.out.causes.filter(
          (c) => c.ruleId === "SCR-08" && /Step 1/.test(c.summary),
        ),
      ).toEqual([]);
      expect(
        elementRows(
          scriptRows(scripts4x, evidence(rules, framed), page("present", []))
            .rows,
        ),
      ).toEqual([
        [
          "unknown",
          "Step 1 of flow-12.json → element custom script: element lookup 1 of 3 (an element ID) was not checked: the step's frame is not on this page",
        ],
        [
          "unknown",
          "Step 1 of flow-12.json → element custom script: element lookup 2 of 3 (a class name) was not checked: the step's frame is not on this page",
        ],
      ]);
    });

    it("a top-page script whose lookup matches only inside an iframe is a lead; a floating step's script runs in the top page", () => {
      const { out, rows } = scriptRows(
        scripts4x,
        evidence(rules, framed),
        page("present"),
      );
      expect(rows).toContainEqual([
        "unknown",
        'Rule "Order form" → custom script a: element lookup 1 of 1 (a CSS selector) finds a visible element only inside an iframe',
      ]);
      expect(rows).toContainEqual([
        "pass",
        "Step 2 of flow-12.json → step script: its element lookup finds a visible element on this page",
      ]);
      expect(
        out.causes.filter((c) => c.ruleId === "SCR-08").map((c) => c.kind),
      ).toEqual(["candidate"]);
    });
  });

  it("SCR-08/4x: a segment script's lookup found only inside an iframe is not a lead, as where it runs is not traced", () => {
    const segment: LoadedFile = {
      name: "segment-js.js",
      status: "ok",
      text: "return { team: document.querySelector('.team-name') ? 'a' : 'b' }",
    };
    const { out, rows } = scriptRows(scripts4x, evidence(segment), {
      mode: "extension",
      cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
      lookups: {
        [key("css", ".team-name")]: {
          state: "found",
          count: 0,
          visible: false,
          inFrames: { count: 1, visible: true, unread: 0 },
        },
      },
    });
    expect(rows).toEqual([
      [
        "unknown",
        "segment-js.js → segment script: element lookup 1 of 1 (a CSS selector) finds a visible element only inside an iframe",
      ],
    ]);
    expect(out.causes.filter((c) => c.ruleId === "SCR-08")).toEqual([]);
  });

  it("SCR-08/5x: the player sends an element script to every iframe, so a match in one passes", () => {
    const step: LoadedFile = {
      name: "workflow-w.json",
      status: "ok",
      json: [
        {
          order: 1,
          element: {
            identificationType: "CUSTOM_SCRIPT",
            customScript: "return document.querySelector('#total')",
          },
        },
      ],
    };
    const lookups = (inFrames: Record<string, unknown>) => ({
      lookups: {
        [key("css", "#total")]: {
          state: "found",
          count: 0,
          visible: false,
          inFrames,
        },
      },
    });
    expect(
      scriptRows(
        scripts5x,
        evidence(step),
        lookups({ count: 1, visible: true, unread: 0 }),
      ).rows.map((r) => r[0]),
    ).toEqual(["pass"]);
    expect(
      scriptRows(
        scripts5x,
        evidence(step),
        lookups({ count: 0, visible: false, unread: 0 }),
      ).rows[0]?.[1],
    ).toMatch(/finds nothing in the top frame or any iframe/);
  });

  it("SCR-08/4x: an isolated injected player's segment-script lookups are ?, as it runs them in its own frame", () => {
    const segment: LoadedFile = {
      name: "segment-js.js",
      status: "ok",
      text: "return { team: document.querySelector('.team-name') ? 'a' : 'b' }",
    };
    const page = (playerRoot: string) => ({
      mode: "injected",
      playerRoot,
      cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
      lookups: {
        [key("css", ".team-name")]: { state: "found", count: 1, visible: true },
      },
    });
    expect(
      scriptRows(scripts4x, evidence(segment), page("isolated")).rows,
    ).toEqual([
      [
        "unknown",
        "segment-js.js → segment script: its element lookups run in the player's own frame",
      ],
    ]);
    expect(
      scriptRows(scripts4x, evidence(segment), page("rendered")).rows.map(
        (r) => r[0],
      ),
    ).toEqual(["pass"]);
  });

  it("R1-M1: a 4.x injected step script runs in the player's own frame with the isolation bundle: SCR-06 fails and its lookups are ?", () => {
    const step = evidence({
      name: "flow-9.json",
      status: "ok",
      json: [
        {
          script:
            "if (window.user.isAdmin && g_form && document.querySelector('#save')) letzNavApi.flow.next()",
        },
      ],
    });
    const page = (playerRoot: string) => ({
      mode: "injected",
      playerRoot,
      cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
      lookups: {
        [key("css", "#save")]: { state: "found", count: 1, visible: true },
      },
    });
    const run = (playerRoot: string) =>
      scripts4x
        .run({
          evidence: step,
          symptoms: ["S-LIST"],
          page: page(playerRoot),
          now: 0,
        } as never)
        .rows.filter((r) => r.ruleId === "SCR-06" || r.ruleId === "SCR-08")
        .map((r) => [r.ruleId, r.status, r.label]);

    // SCR-06/4x is an inferred condition, so its ✗ shows as a candidate (?).
    expect(run("isolated")).toEqual([
      [
        "SCR-06",
        "unknown",
        expect.stringMatching(/runs in the injected player's own frame/),
      ],
      [
        "SCR-08",
        "unknown",
        "Step 1 of flow-9.json → step script: its element lookups run in the player's own frame",
      ],
    ]);
    expect(run("none")).toEqual([
      [
        "SCR-06",
        "unknown",
        expect.stringMatching(
          /whether this page uses that bundle was not read/,
        ),
      ],
      [
        "SCR-08",
        "unknown",
        "Step 1 of flow-9.json → step script: where its element lookups run is not known",
      ],
    ]);
    expect(run("rendered").map(([id, status]) => [id, status])).toEqual([
      ["SCR-08", "pass"],
    ]);
  });

  it("R1-m11: injected, a 5.x rule script's match only in a cross-origin iframe is ?, as the player runs only where its script is loaded", () => {
    const rule: LoadedFile = {
      name: "rule.json",
      status: "ok",
      json: [
        {
          id: "r1",
          name: "Has lead",
          definition: {
            type: "group",
            operator: "and",
            children: [
              {
                type: "condition",
                left: {
                  source: "customScript",
                  key: "return !!document.querySelector('#lead')",
                },
                operator: "isTrue",
              },
            ],
          },
        },
      ],
    };
    const page = (mode: string, visibleSameOrigin: boolean) => ({
      mode,
      lookups: {
        [key("css", "#lead")]: {
          state: "found",
          count: 0,
          visible: false,
          inFrames: { count: 1, visible: true, visibleSameOrigin, unread: 0 },
        },
      },
    });
    expect(
      scriptRows(scripts5x, evidence(rule), page("injected", false)).rows,
    ).toEqual([
      [
        "unknown",
        expect.stringMatching(/a visible match only in a cross-origin iframe/),
      ],
    ]);
    for (const [mode, sameOrigin] of [
      ["injected", true],
      ["extension", false],
    ] as const) {
      expect(
        scriptRows(scripts5x, evidence(rule), page(mode, sameOrigin)).rows.map(
          (r) => r[0],
        ),
      ).toEqual(["pass"]);
    }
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

  describe("when no rule reads window.aptyAugmentation", () => {
    const missing = {
      lookups: {
        [key("css", ".tier-badge")]: {
          state: "found",
          count: 0,
          visible: false,
        },
      },
    };
    const pagePath: LoadedFile = {
      name: "rule.json",
      status: "ok",
      json: [
        {
          id: "r-page",
          name: "On the budget page",
          definition: {
            type: "condition",
            operator: "contains",
            left: { kind: "var", source: "page", key: "path" },
            right: { kind: "literal", value: "/budget" },
          },
        },
      ],
    };
    const plainValue: LoadedFile = {
      name: "application-script.json",
      status: "ok",
      json: [
        {
          id: "s3",
          name: "Lock settings",
          executeOn: "DOM_CHANGE",
          scriptContent:
            "const a = document.querySelector('.tier-badge'); if (a) a.disabled = true; return 'done';",
        },
      ],
    };

    it("shows a DOM_CHANGE script's SCR-14 and SCR-08 findings as information, and as possible causes only once a rule reads its result", () => {
      const out = applicationScripts5x.run({
        evidence: evidence(plainValue, pagePath),
        symptoms: ["S-LIST"],
        page: missing,
        now: 0,
      } as never);
      expect(out.causes).toEqual([]);
      expect(
        out.rows
          .filter((r) => r.ruleId === "SCR-14" || r.ruleId === "SCR-08")
          .map((r) => [r.ruleId, r.status]),
      ).toEqual([
        ["SCR-14", "info"],
        ["SCR-08", "info"],
      ]);
      expect(out.rows.find((r) => r.ruleId === "SCR-08")?.reason).toContain(
        "No rule and not the user ID read window.aptyAugmentation",
      );

      // A custom-script rule that reads the result in its code makes them leads again.

      const customScript: LoadedFile = {
        name: "rule.json",
        status: "ok",
        json: [
          {
            id: "r-cs",
            name: "Custom tier",
            definition: {
              type: "condition",
              operator: "eq",
              left: {
                kind: "var",
                source: "customScript",
                key: "return window.aptyAugmentation.tier === 'gold'",
              },
              right: { kind: "literal", value: "true" },
            },
          },
        ],
      };
      const read = applicationScripts5x.run({
        evidence: evidence(plainValue, customScript),
        symptoms: ["S-LIST"],
        page: missing,
        now: 0,
      } as never);
      expect(read.causes.map((c) => [c.ruleId, c.kind])).toEqual([
        ["SCR-14", "candidate"],
        ["SCR-08", "candidate"],
      ]);
    });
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

describe("the Scripts group: Block B-2b world reads (SCR-09)", () => {
  const at = (world: string, kind: string, path: string) =>
    `${world}\u0000${kind}\u0000${path}`;
  const present = { state: "present" };
  const absent = { state: "absent" };
  const rows09 = (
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
        .filter((r) => r.ruleId === "SCR-09")
        .map((r) => [r.status, r.label]),
    };
  };
  const appScript = (scriptContent: string) =>
    evidence({
      name: "application-script.json",
      status: "ok",
      json: [
        { id: "s1", name: "Tier", executeOn: "DOM_CHANGE", scriptContent },
      ],
    });

  it("SCR-09/5x: a getWindowVar path or storage key the page lacks fails; a cookie read is ?", () => {
    const files = appScript(
      "const t = await apty.getWindowVar('crm.tier'); const c = localStorage.getItem('cart-zq9'); const k = document.cookie; return { t, c, k };",
    );
    const { rows } = rows09(applicationScripts5x, files, {
      mode: "extension",
      worldReads: {
        [at("main", "path5x", "crm.tier")]: absent,
        [at("isolated", "localStorage", "cart-zq9")]: present,
      },
    });
    expect(rows).toEqual([
      [
        "fail",
        'Application script "Tier" → DOM_CHANGE script: window.crm.tier (apty.getWindowVar) is not set on this page',
      ],
      [
        "unknown",
        'Application script "Tier" → DOM_CHANGE script: reads document.cookie',
      ],
    ]);
  });

  it("SCR-09/5x (R1-M3): a window read is checked in Injected mode only; absent fails, present now is ? (Sval's copy of the window); no page read, no row", () => {
    const files = appScript("return { region: window.crmRegion };");
    const reads = { [at("main", "path5x", "crmRegion")]: absent };
    expect(
      rows09(applicationScripts5x, files, {
        mode: "injected",
        worldReads: reads,
      }).rows,
    ).toEqual([
      [
        "fail",
        'Application script "Tier" → DOM_CHANGE script: window.crmRegion is not set on this page',
      ],
    ]);
    expect(
      rows09(applicationScripts5x, files, {
        mode: "extension",
        worldReads: reads,
      }).rows,
    ).toEqual([]);
    expect(
      rows09(applicationScripts5x, files, {
        mode: "injected",
        worldReads: { [at("main", "path5x", "crmRegion")]: present },
      }).rows,
    ).toEqual([
      [
        "unknown",
        'Application script "Tier" → DOM_CHANGE script: window.crmRegion is set now, but the script sees page values only as they were when the player loaded',
      ],
    ]);
    expect(
      rows09(applicationScripts5x, files, {
        mode: "injected",
        worldReads: { [at("main", "path5x", "crmRegion")]: present },
      }).out.causes.find((c) => c.ruleId === "SCR-09")?.fix,
    ).toMatch(
      /await apty\.getWindowVar\('crmRegion'\), which reads the page's live value/,
    );
    expect(
      rows09(applicationScripts5x, files, { mode: "injected" }).rows,
    ).toEqual([]);
  });

  it("R1-m12: in Injected mode a bare name and a top. read are checked too; the bare name is open when present, top. is live", () => {
    const files = appScript("return { a: g_form.x, b: top.crmTier };");
    const run = (gForm: unknown, tier: unknown) =>
      rows09(applicationScripts5x, files, {
        mode: "injected",
        worldReads: {
          [at("main", "path5x", "g_form")]: gForm,
          [at("main", "path5x", "crmTier")]: tier,
        },
      }).rows;
    expect(run(absent, absent)).toEqual([
      [
        "fail",
        'Application script "Tier" → DOM_CHANGE script: g_form is not set on this page',
      ],
      [
        "fail",
        'Application script "Tier" → DOM_CHANGE script: top.crmTier is not set on this page',
      ],
    ]);
    expect(run(present, present)).toEqual([
      [
        "unknown",
        'Application script "Tier" → DOM_CHANGE script: g_form is set now, but the script sees page values only as they were when the player loaded',
      ],
    ]);
  });

  it("R2-P1: a 4.x script injected without the isolation bundle reads page globals through Sval's copy: present now is ?, missing fails", () => {
    const step = evidence({
      name: "flow-9.json",
      status: "ok",
      json: [
        {
          script: "if (window.user.isAdmin && g_form) letzNavApi.flow.next()",
        },
      ],
    });
    const run = (seen: Record<string, unknown>, playerRoot = "rendered") =>
      rows09(scripts4x, step, {
        mode: "injected",
        playerRoot,
        cspAllows: { eval: true, inlineScript: true, inlineStyle: true },
        worldReads: seen,
      }).rows;
    const both = (state: unknown) => ({
      [at("main", "path5x", "user")]: state,
      [at("main", "path5x", "g_form")]: state,
    });
    expect(run(both(present))).toEqual([
      [
        "unknown",
        "Step 1 of flow-9.json → step script: window.user is set now, but the script sees page values only as they were when the player loaded",
      ],
      [
        "unknown",
        "Step 1 of flow-9.json → step script: g_form is set now, but the script sees page values only as they were when the player loaded",
      ],
    ]);
    expect(run(both(absent)).map(([status]) => status)).toEqual([
      "fail",
      "fail",
    ]);
    expect(run(both(present), "isolated")).toEqual([]);
  });

  it("R2-m2: the getWindowVar fix names a data path and says page methods with arguments cannot go through it", () => {
    const files = appScript("return { a: g_form.getValue('x') };");
    const { out } = rows09(applicationScripts5x, files, {
      mode: "injected",
      worldReads: { [at("main", "path5x", "g_form")]: present },
    });
    const fix = out.causes.find((c) => c.ruleId === "SCR-09")?.fix;
    expect(fix).toContain("returns a copy without functions");
    expect(fix).toContain("g_form.getValue('x') cannot go through it");
  });

  it("R2-M5: in Injected mode a typeof-guarded name the script also uses is checked as a page read", () => {
    const files = appScript(
      "return { a: typeof g_form !== 'undefined' && g_form.getValue('x') };",
    );
    expect(
      rows09(applicationScripts5x, files, {
        mode: "injected",
        worldReads: { [at("main", "path5x", "g_form")]: absent },
      }).rows,
    ).toEqual([
      [
        "fail",
        'Application script "Tier" → DOM_CHANGE script: g_form is not set on this page',
      ],
    ]);
  });

  const segments4x = evidence(
    {
      name: "segments.json",
      status: "ok",
      json: [
        {
          id: 1,
          name: "Approvers",
          conditions: [
            [
              {
                category: "WINDOW_VARIABLE",
                key: "application_storageData.WINDOW_VARIABLE.crm.user.role",
                value: "approver",
              },
              {
                category: "LOCAL_STORAGE",
                key: "application_storageData.LOCAL_STORAGE.cart",
                value: "1",
              },
              { category: "WINDOW_VARIABLE", key: "crm.user.role" },
            ],
          ],
        },
      ],
    },
    {
      name: "rules.json",
      status: "ok",
      json: [
        {
          id: 7,
          name: "Has region",
          ruleContextPool: { windowPool: { "crm.region": {} } },
        },
      ],
    },
  );
  const csp = { eval: true, inlineScript: true, inlineStyle: true };

  it("SCR-09/4x: in Extension mode a segment's window variable is read from the isolated world, and a key with no path throws", () => {
    const { rows, out } = rows09(scripts4x, segments4x, {
      mode: "extension",
      snippet: { clientVersion: "4.29.6" },
      cspAllows: csp,
      windowVarJs: true,
      worldReads: {
        [at("isolated", "segment4x", "crm.user.role")]: absent,
        [at("main", "segment4x", "crm.user.role")]: present,
        [at("isolated", "segment4x", "localStorage.cart")]: present,
        [at("main", "windowVar4x", "crm.region")]: absent,
      },
    });
    // D-03: the player's content-script read is inferred, so this is a candidate (owner Q5).
    expect(rows).toEqual([
      [
        "unknown",
        'Segment "Approvers" reads window variable crm.user.role, which is not set where the player reads it',
      ],
      [
        "pass",
        'Segment "Approvers" reads storage value localStorage.cart, which is set where the player reads it',
      ],
      ["fail", 'Segment "Approvers" names no window variable path'],
      [
        "fail",
        'Rule "Has region" reads window variable crm.region, which is not set on this page',
      ],
    ]);
    expect(
      out.rows.find((r) => r.label.includes("crm.user.role, which"))?.reason,
    ).toContain(
      "In Extension mode the player reads it from its content script's window.top, where the page's own variables are probably undefined (inferred from code)",
    );
    expect(
      out.causes.find((c) => c.summary.includes("crm.user.role"))?.kind,
    ).toBe("candidate");
  });

  it.each([
    ["present", present],
    ["a getter, not read", { state: "unread", why: "getter" }],
  ])("SCR-09/4x: a value the content script has is set for every Client when it is %s in the page", (_name, inPage) => {
    const { rows } = rows09(scripts4x, segments4x, {
      mode: "extension",
      cspAllows: csp,
      worldReads: {
        [at("isolated", "segment4x", "crm.user.role")]: present,
        [at("main", "windowPath4x", "crm.user.role")]: inPage,
      },
    });
    expect(
      rows.find(([, label]) => label.includes("window variable crm.user"))?.[0],
    ).toBe("pass");
  });

  it.each([
    ["4.29.6", "present", "unknown"],
    ["4.29.16", "present", "pass"],
    ["4.29.17", "absent", "fail"],
    ["4.30.0", "present", "unknown"],
    ["4.30.0", "absent", "fail"],
  ])("SCR-09/4x: on Client %s a segment's window variable that is %s in the page is %s in Extension mode", (clientVersion, state, status) => {
    const { rows } = rows09(scripts4x, segments4x, {
      mode: "extension",
      snippet: { clientVersion },
      cspAllows: csp,
      worldReads: {
        [at("isolated", "segment4x", "crm.user.role")]: absent,
        [at("main", "windowPath4x", "crm.user.role")]: { state },
      },
    });
    expect(
      rows.find(([, label]) => label.includes("window variable crm.user"))?.[0],
    ).toBe(status);
  });

  it("SCR-09/4x: in Injected mode the page's world decides, a read that throws fails, and a rule's window variable is ?", () => {
    expect(
      rows09(scripts4x, segments4x, {
        mode: "injected",
        cspAllows: csp,
        worldReads: {
          [at("main", "segment4x", "crm.user.role")]: { state: "throws" },
          [at("isolated", "segment4x", "localStorage.cart")]: absent,
        },
      }).rows,
    ).toEqual([
      [
        "fail",
        'Segment "Approvers" reads window variable crm.user.role, and the player\'s read throws here',
      ],
      [
        "fail",
        'Segment "Approvers" reads storage value localStorage.cart, which is not set where the player reads it',
      ],
      ["fail", 'Segment "Approvers" names no window variable path'],
      [
        "unknown",
        'Rule "Has region" reads window variable crm.region: not checked',
      ],
    ]);
  });

  it("SCR-09/4x: a missing storage value matches a 'not equals' or 'is not in list' condition, and fails the others only for now (live 4.x check)", () => {
    const team = (relation: string) =>
      evidence({
        name: "segments.json",
        status: "ok",
        json: [
          {
            id: 2,
            name: "team-a",
            conditions: [
              [
                {
                  category: "LOCAL_STORAGE",
                  key: "application_storageData.LOCAL_STORAGE.role",
                  relation,
                  value: ["admin"],
                },
              ],
            ],
          },
        ],
      });
    const page = {
      mode: "extension",
      cspAllows: csp,
      windowVarJs: true,
      worldReads: {
        [at("isolated", "segment4x", "localStorage.role")]: absent,
      },
    };
    for (const relation of ["not_equals", "is_not_in_list"]) {
      expect(rows09(scripts4x, team(relation), page).rows, relation).toEqual([
        [
          "info",
          'Segment "team-a" reads storage value localStorage.role, which is not set now, and its condition holds then',
        ],
      ]);
    }
    const equals = rows09(scripts4x, team("equals"), page).out.rows.find(
      (r) => r.ruleId === "SCR-09",
    );
    expect(equals?.status).toBe("fail");
    expect(equals?.reason).toMatch(/at the time of this check/);
    expect(equals?.reason).not.toMatch(/never/);
  });

  it("SCR-04/4x: a segment script that returns nothing fails only when a segment reads its result, and is ? with rules that may (live 4.x check)", () => {
    const scr04 = (segments: unknown[], rules: unknown[] | undefined) => {
      const out = scripts4x.run({
        evidence: evidence(
          {
            name: "segment-js.js",
            status: "ok",
            text: "localStorage.setItem('role', 'admin')",
          },
          { name: "segments.json", status: "ok", json: segments },
          ...(rules ? [{ name: "rules.json", status: "ok", json: rules }] : []),
        ),
        symptoms: ["S-LIST"],
        page: { mode: "extension", cspAllows: csp, windowVarJs: true },
        now: 0,
      } as never);
      return out.rows.find((r) => r.ruleId === "SCR-04");
    };
    const storageOnly = [
      {
        id: 3,
        name: "team-a",
        conditions: [
          [
            {
              category: "LOCAL_STORAGE",
              key: "application_storageData.LOCAL_STORAGE.role",
              relation: "equals",
              value: ["admin"],
            },
          ],
        ],
      },
    ];
    const readsResult = [
      {
        id: 4,
        name: "team-b",
        conditions: [
          [
            {
              category: "CUSTOM",
              key: "application_customData.team",
              relation: "equals",
              value: ["b"],
            },
          ],
        ],
      },
    ];
    expect(scr04(storageOnly, undefined)?.status).toBe("info");
    expect(scr04(storageOnly, [{ id: 9, name: "Has role" }])?.status).toBe(
      "unknown",
    );
    expect(scr04(readsResult, undefined)?.status).toBe("fail");
  });

  it("SCR-11/4x: an isolated injected player keeps the segment script's result in its own frame, so a key the page does not show is ?", () => {
    const run = (playerRoot: string) =>
      scripts4x
        .run({
          evidence: evidence(
            { name: "segment-js.js", status: "ok", text: "return {}" },
            {
              name: "segments.json",
              status: "ok",
              json: [
                {
                  id: 5,
                  name: "team-c",
                  conditions: [
                    [
                      {
                        category: "CUSTOM",
                        key: "application_customData.team",
                        relation: "equals",
                        value: ["c"],
                      },
                    ],
                  ],
                },
              ],
            },
          ),
          symptoms: ["S-LIST"],
          page: {
            mode: "injected",
            playerRoot,
            cspAllows: csp,
            segmentData: { state: "absent" },
          },
          now: 0,
        } as never)
        .rows.filter((r) => r.ruleId === "SCR-11")
        .map((r) => r.status);
    expect(run("isolated")).toEqual(["unknown"]);
    expect(run("rendered")).toEqual(["fail"]);
  });

  it("asks the page for each read in the world the player uses", () => {
    expect(scriptWorldReadRequest("4.x", segments4x)).toEqual({
      isolated: [
        { kind: "segment4x", path: "crm.user.role" },
        { kind: "segment4x", path: "localStorage.cart" },
      ],
      main: [
        { kind: "segment4x", path: "crm.user.role" },
        { kind: "windowPath4x", path: "crm.user.role" },
        { kind: "windowVar4x", path: "crm.region" },
      ],
    });
    expect(
      scriptWorldReadRequest(
        "5.x",
        appScript(
          "const t = await apty.getWindowVar('crm.tier'); return { t, r: window.crmRegion, s: sessionStorage.getItem('step') };",
        ),
      ),
    ).toEqual({
      isolated: [{ kind: "sessionStorage", path: "step" }],
      main: [
        { kind: "path5x", path: "crm.tier" },
        { kind: "path5x", path: "crmRegion" },
      ],
    });
  });
});

describe("the Scripts group: Block B-2b user session (SCR-22/5x)", () => {
  const ENV = "0e000000-0000-7000-8000-000000000002";
  const appData = (code: string, enableUserProfile = false) => ({
    ...evidence({
      name: "app-data.json",
      status: "ok",
      json: {
        code,
        environments: [{ id: ENV, name: "UAT", enableUserProfile }],
      },
    }),
    envId: `env-${ENV}`,
  });
  const rows22 = (files: ClientEvidence, page?: Record<string, unknown>) =>
    userSession5x
      .run({ evidence: files, symptoms: ["S-LIST"], page, now: 0 } as never)
      .rows.filter((r) => r.ruleId === "SCR-22")
      .map((r) => [r.status, r.label, r.reason ?? ""]);
  const tenant = "main\u0000text5x\u0000workday.tenant";
  const language = "main\u0000text5x\u0000workday.language";

  it("asks for app-data.json, and the page only for a Workday or Salesforce application", () => {
    expect(userSession5x.files("5.x", "S-LIST")).toEqual(["app-data.json"]);
    expect(userSession5x.files("4.x", "S-LIST")).toEqual([]);
    expect(userSessionReads(appData("WORKDAY"))).toEqual([
      { kind: "text5x", path: "workday.tenant" },
      { kind: "text5x", path: "workday.language" },
    ]);
    expect(userSessionReads(appData("SALESFORCE"))).toEqual([]);
    expect(wantsSalesforceFrame(appData("SALESFORCE"))).toBe(true);
    expect(wantsSalesforceFrame(appData("GENERIC"))).toBe(false);
    expect(rows22(appData("GENERIC"), { salesforceFrame: "none" })).toEqual([]);
  });

  it("SCR-22/5x Workday: the tenant or language not text fails; both set passes; unread is ?; no page read, no row", () => {
    const files = appData("WORKDAY");
    expect(rows22(files)).toEqual([]);
    const [fail] = rows22(files, {
      worldReads: {
        [tenant]: { state: "present" },
        [language]: { state: "absent" },
      },
    });
    expect(fail?.slice(0, 2)).toEqual([
      "fail",
      "Workday user session: window.workday.language is not text on this page",
    ]);
    expect(fail?.[2]).toMatch(
      /stays empty on this page until the page reloads/,
    );
    expect(
      rows22(files, {
        worldReads: {
          [tenant]: { state: "unread", why: "getter" },
          [language]: { state: "present" },
        },
      }).map((r) => r[0]),
    ).toEqual(["unknown"]);
    expect(
      rows22(files, {
        worldReads: {
          [tenant]: { state: "present" },
          [language]: { state: "present" },
        },
      }).map((r) => r.slice(0, 2)),
    ).toEqual([
      [
        "pass",
        "Workday user session: the tenant and language the player reads are set",
      ],
    ]);
  });

  it("SCR-22/5x Salesforce: no aptyFrame fails when user profile is off and is ? when on or the environment is unknown", () => {
    const [off] = rows22(appData("SALESFORCE"), { salesforceFrame: "none" });
    expect(off?.slice(0, 2)).toEqual([
      "fail",
      'Salesforce user session: user profile is off for "UAT" and the page has no aptyFrame',
    ]);
    expect(off?.[2]).toMatch(
      /^The player reads the Salesforce user session from the page's iframe#aptyFrame\. There is none, and user profile is off for "UAT", so the player does not add one\. The player's Salesforce user session is then empty/,
    );
    expect(
      rows22(appData("SALESFORCE", true), { salesforceFrame: "none" }).map(
        (r) => r[0],
      ),
    ).toEqual(["unknown"]);
    const { envId: _, ...noEnv } = appData("SALESFORCE");
    expect(rows22(noEnv, { salesforceFrame: "none" }).map((r) => r[0])).toEqual(
      ["unknown"],
    );
  });

  it("SCR-22/5x Salesforce: the frame's state decides the row", () => {
    const state = (salesforceFrame: string) =>
      rows22(appData("SALESFORCE"), { salesforceFrame }).map((r) => r[0]);
    expect(state("ok")).toEqual(["pass"]);
    expect(state("loading")).toEqual(["unknown"]);
    expect(state("unreadable")).toEqual(["fail"]);
    expect(state("noData")).toEqual(["fail"]);
    expect(state("notUserData")).toEqual(["fail"]);
  });
});
