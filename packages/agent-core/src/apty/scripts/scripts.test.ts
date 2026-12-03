import { describe, expect, it } from "vitest";
import {
  type InventoryFile,
  inventory,
  type ScriptEntry,
} from "./inventory.js";
import { parseScript, WRAPPERS } from "./parse.js";
import { staticFacts } from "./static-refs.js";
import { scriptVerdicts } from "./verdicts.js";

const facts = (source: string, wrapper = WRAPPERS["sync-5x"]) => {
  const parsed = parseScript(source, wrapper);
  if (!parsed.ok) throw new Error(parsed.message);
  return staticFacts(parsed.body);
};

describe("parseScript", () => {
  it("parses in each player's wrapper and maps an error back to the customer's text", () => {
    expect(parseScript("return a + ;", WRAPPERS["sync-5x"])).toMatchObject({
      ok: false,
      line: 1,
      column: 12,
    });
    expect(
      parseScript("var a = 1;\nreturn a +;", WRAPPERS["native-function"]),
    ).toMatchObject({ ok: false, line: 2, column: 11 });
    expect(
      parseScript("return apty.getWindowVar('x')", WRAPPERS["async-5x"]).ok,
    ).toBe(true);
  });

  it("reads 4.x Sval scripts as ES2018, and the page's own Function as the latest syntax", () => {
    expect(parseScript("return a?.b;", WRAPPERS["sval-4x"])).toMatchObject({
      ok: false,
    });
    expect(parseScript("return a?.b;", WRAPPERS["native-function"]).ok).toBe(
      true,
    );
    expect(parseScript("letzNavApi.flow.next();", WRAPPERS["step-4x"]).ok).toBe(
      true,
    );
  });
});

describe("staticFacts", () => {
  it("sees returns, awaits and promises in the script's own function only", () => {
    expect(facts("function f(){ return 1 } f();")).toMatchObject({
      returnsValue: false,
    });
    expect(facts("return document.querySelector('#save')")).toMatchObject({
      returnsValue: true,
      returnKinds: ["dom"],
    });
    expect(facts("return fetch('/x').then(r => r.ok)").returnKinds).toEqual([
      "promise",
    ]);
    expect(facts("return (async () => 1)()").returnKinds).toEqual(["promise"]);
    expect(facts("await x; return 1", WRAPPERS["async-5x"]).awaits).toBe(true);
    expect(facts("return () => 1").returnKinds).toEqual(["function"]);
    expect(facts("return 'sales'").returnKinds).toEqual(["primitive"]);
  });

  it("lists page globals read through window, not the DOM or built-ins, and apty", () => {
    expect(
      facts(
        "return window.user && window['tier'] && window.document && window.location",
        WRAPPERS["async-5x"],
      ),
    ).toMatchObject({ windowReads: ["user", "tier"], usesApty: false });
    expect(
      facts("return apty.getWindowVar('x')", WRAPPERS["async-5x"]).usesApty,
    ).toBe(true);
    expect(
      facts("window.__ran = true; return window.user", WRAPPERS["async-5x"])
        .windowReads,
    ).toEqual(["user"]);
  });
});

describe("inventory", () => {
  const files5: InventoryFile[] = [
    {
      name: "rule.json",
      json: [
        {
          id: "r1",
          name: "Is manager",
          definition: {
            type: "group",
            operator: "AND",
            children: [
              {
                type: "condition",
                left: {
                  kind: "var",
                  source: "customScript",
                  key: "return window.isManager",
                },
              },
              {
                type: "condition",
                left: { kind: "var", source: "localStorage", key: "role" },
              },
            ],
          },
        },
      ],
    },
    {
      name: "workflow-w1.json",
      json: [
        {
          order: 2,
          element: {
            identificationType: "CUSTOM_SCRIPT",
            customScript: "return document.body",
          },
          ctas: [
            { launcherType: "CUSTOM_SCRIPT", script: "apty.close()" },
            { launcherType: "WORKFLOW_STEP" },
          ],
        },
      ],
    },
  ];

  it("lists 5.x rule, element and click scripts with how the player runs them", () => {
    expect(
      inventory("5.x", files5).map((s) => [s.kind, s.owner, s.wrapper, s.sync]),
    ).toEqual([
      ["rule", 'Rule "Is manager"', "async-5x", false],
      ["element", "Step 2 of workflow-w1.json", "sync-5x", true],
      ["click", "Step 2 of workflow-w1.json, button 1", "async-5x", false],
    ]);
  });

  it("lists 4.x rule, element, step and segment scripts, by the player's mode", () => {
    const files4: InventoryFile[] = [
      {
        name: "rules.json",
        json: [
          {
            id: 5,
            name: "VIP",
            ruleContextPool: {
              customScriptPool: { a: { script: "return true" } },
            },
          },
        ],
      },
      {
        name: "flow-9.json",
        json: [
          {
            elementIdentificationType: 2,
            customScript: "return x",
            script: "letzNavApi.flow.next()",
          },
        ],
      },
      { name: "segment-js.js", text: "return { a: 1 }" },
    ];
    expect(
      inventory("4.x", files4, "extension").map((s) => [s.kind, s.wrapper]),
    ).toEqual([
      ["rule", "sval-4x"],
      ["element", "sval-4x"],
      ["step", "step-4x"],
      ["segment", "native-function"],
    ]);
    expect(inventory("4.x", files4, "injected").map((s) => s.wrapper)).toEqual([
      "native-function",
      "native-function",
      "step-4x",
      "sval-4x",
    ]);
  });
});

describe("inventory: Block B script conditions", () => {
  it("SCR-06/4x: Sval scripts are isolated in Extension mode only; step and segment scripts never", () => {
    const files: InventoryFile[] = [
      {
        name: "rules.json",
        json: [
          {
            id: 5,
            ruleContextPool: {
              customScriptPool: { a: { script: "return true" } },
            },
          },
        ],
      },
      {
        name: "flow-9.json",
        json: [
          {
            elementIdentificationType: 2,
            customScript: "return x",
            script: "x()",
          },
        ],
      },
      { name: "segment-js.js", text: "return { a: 1 }" },
    ];
    const isolated = (mode: "extension" | "injected" | undefined) =>
      inventory("4.x", files, mode).map((s) => [s.kind, s.isolated === true]);
    expect(isolated("extension")).toEqual([
      ["rule", true],
      ["element", true],
      ["step", false],
      ["segment", false],
    ]);
    expect(isolated("injected").every(([, i]) => i === false)).toBe(true);
    expect(isolated(undefined).every(([, i]) => i === false)).toBe(true);
  });

  it("SCR-14/5x: lists the DOM_CHANGE application scripts, awaited and merged only as a record", () => {
    const files: InventoryFile[] = [
      {
        name: "application-script.json",
        json: [
          {
            id: "s1",
            name: "Tier",
            executeOn: "DOM_CHANGE",
            scriptContent: "return { tier: 1 }",
          },
          {
            id: "s2",
            name: "Boot",
            executeOn: "APPLICATION_LOAD",
            scriptContent: "init()",
          },
        ],
      },
    ];
    expect(inventory("5.x", files)).toEqual([
      expect.objectContaining({
        kind: "augmentation",
        owner: 'Application script "Tier"',
        wrapper: "async-5x",
        sync: false,
        mergedAsRecord: true,
      }),
    ]);
  });
});

describe("scriptVerdicts", () => {
  const entry = (over: Partial<ScriptEntry>): ScriptEntry => ({
    id: "x",
    version: "5.x",
    kind: "rule",
    owner: 'Rule "R"',
    field: "custom script",
    file: "rule.json",
    source: "return true",
    wrapper: "async-5x",
    sync: false,
    result: "boolean",
    aptyAbsent: true,
    isolated: true,
    ...over,
  });
  const ids = (over: Partial<ScriptEntry>) =>
    scriptVerdicts(entry(over)).map((v) => v.ruleId);

  it("SCR-01: empty, or the host's error page", () => {
    expect(ids({ source: "  " })).toEqual(["SCR-01"]);
    expect(ids({ source: '{"message":"No data found","status":404}' })).toEqual(
      ["SCR-01"],
    );
  });

  it("SCR-02 with the customer's line, and SCR-03 for await in a sync script", () => {
    const [bad] = scriptVerdicts(entry({ source: "if (x {" }));
    expect(bad).toMatchObject({
      ruleId: "SCR-02",
      evidence: ["rule.json: custom script", "line 1, column 7"],
    });
    expect(
      ids({
        source: "await x; return 1",
        wrapper: "sync-5x",
        sync: true,
        result: "element",
      }),
    ).toEqual(["SCR-03"]);
  });

  it("SCR-03 a Promise where the player reads at once; SCR-04 no return", () => {
    expect(
      ids({
        version: "4.x",
        wrapper: "sval-4x",
        sync: true,
        aptyAbsent: false,
        isolated: false,
        source: "return fetch('/a').then(r => r.ok)",
      }),
    ).toEqual(["SCR-03"]);
    expect(ids({ source: "document.title" })).toEqual(["SCR-04"]);
  });

  it("SCR-05 apty in a rule script, SCR-06 a page global from the isolated world", () => {
    expect(ids({ source: "return apty.getWindowVar('x')" })).toEqual([
      "SCR-05",
    ]);
    expect(ids({ source: "return window.user.isManager" })).toEqual(["SCR-06"]);
  });

  it("SCR-14 a segment result that cannot be sent; one ✓ when nothing is wrong", () => {
    const segment = {
      version: "4.x" as const,
      kind: "segment" as const,
      wrapper: "native-function" as const,
      sync: true,
      result: "object" as const,
      aptyAbsent: false,
      isolated: false,
      sentToPlayer: true,
    };
    expect(ids({ ...segment, source: "return () => 1" })).toEqual(["SCR-14"]);
    expect(ids({ ...segment, source: "return document.body" })).toEqual([
      "SCR-14",
    ]);
    expect(ids({ ...segment, source: "return { role: 'sales' }" })).toEqual([
      "SCR-OK",
    ]);
    expect(
      scriptVerdicts(
        entry({ source: "return document.querySelector('#x') !== null" }),
      )[0],
    ).toMatchObject({ status: "pass" });
  });

  it("SCR-06/4x has a 4.x fix; SCR-14/5x flags a DOM_CHANGE result that is not a record", () => {
    const [isolated4x] = scriptVerdicts(
      entry({
        version: "4.x",
        wrapper: "sval-4x",
        sync: true,
        isolated: true,
        aptyAbsent: false,
        source: "return window.user.isManager",
      }),
    );
    expect(isolated4x).toMatchObject({ ruleId: "SCR-06" });
    expect(isolated4x?.fix).toMatch(/window-variable input/);
    const augmentation = {
      kind: "augmentation" as const,
      wrapper: "async-5x" as const,
      sync: false,
      aptyAbsent: false,
      isolated: false,
      mergedAsRecord: true,
    };
    for (const source of ["return 'gold'", "return [1, 2]", "return () => 1"]) {
      const [verdict] = scriptVerdicts(entry({ ...augmentation, source }));
      expect(verdict?.ruleId, source).toBe("SCR-14");
      expect(verdict?.summary).toMatch(
        /not merge it into window\.aptyAugmentation/,
      );
    }
    expect(ids({ ...augmentation, source: "return { tier: 'gold' }" })).toEqual(
      ["SCR-OK"],
    );
    expect(ids({ ...augmentation, source: "return null" })).toEqual(["SCR-OK"]);
  });

  it("never prints the script", () => {
    const secret = "return window.secretToken === 'tok_live_1'";
    for (const v of scriptVerdicts(entry({ source: secret }))) {
      expect(JSON.stringify(v)).not.toContain("tok_live_1");
    }
  });
});
