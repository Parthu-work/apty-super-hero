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

  it("reads custom validators as the body of function (field), and 4.x's (field, context) as ES2018", () => {
    expect(
      parseScript("return field.value.length > 3", WRAPPERS["validator-5x"]).ok,
    ).toBe(true);
    expect(
      parseScript("return field.value >", WRAPPERS["validator-5x"]),
    ).toMatchObject({ ok: false, line: 1, column: 21 });
    expect(
      parseScript("return context && field.value", WRAPPERS["validator-4x"]).ok,
    ).toBe(true);
    expect(
      parseScript("return field?.value", WRAPPERS["validator-4x"]).ok,
    ).toBe(false);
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

describe("staticFacts: page globals, element results and polling", () => {
  it("SCR-06: lists names used but never declared, skipping built-ins, the player's $ and the wrapper's parameters", () => {
    const read = facts(
      "var row = g_form.getValue('x'); const { a } = Ext; function f(p) { return p + local } let local = 1; x = 2; " +
        "if (typeof NOW !== 'undefined') {} for (const k of [1]) { k } " +
        "return $('#a')[0] || document.body || new KeyboardEvent('k') || HTMLElement || TypeError || row || a || x || label",
      WRAPPERS["async-5x"],
    );
    // NOW is only tested with typeof: the script expects it may be missing.
    expect(read.globalReads).toEqual(["g_form", "Ext", "label"]);
    // R1-C SCR-06: chrome and event are the browser's; typeof-guarded names are expected to be missing.
    expect(
      facts(
        "return window.Intl && Node && chrome && event && jQuery",
        WRAPPERS["async-5x"],
      ).globalReads,
    ).toEqual(["jQuery"]);
    // R2-M5: a name used beyond its typeof guard is still read; one only tested with typeof is not.
    const guarded = facts(
      "if (typeof module === 'undefined' && typeof g_form !== 'undefined') return g_form.x; return 1",
      WRAPPERS["async-5x"],
    );
    expect(guarded.globalReads).toEqual(["g_form"]);
    expect(guarded.guardedReads).toEqual(["g_form"]);
    expect(
      facts(
        "label: for (;;) { break label } return apty.x",
        WRAPPERS["async-5x"],
      ).globalReads,
    ).toEqual([]);
    expect(facts("return { jQuery: 1, b: c.jQuery }").globalReads).toEqual([
      "c",
    ]);
    expect(
      facts("letzNavApi.flow.next()", WRAPPERS["step-4x"]).globalReads,
    ).toEqual([]);
  });

  it("SCR-06: a lower-case name ending like an interface is the page's; Function and escape are built in", () => {
    expect(
      facts(
        "return userList.length + nowMap.x + targetElement.id + String(new Function('a', 'return a')) + escape('x') + MouseEvent.name",
      ).globalReads,
    ).toEqual(["userList", "nowMap", "targetElement"]);
  });

  it("SCR-06: lists page globals read through top or parent, not the DOM they share", () => {
    expect(
      facts(
        "return top.app.user || window.parent.tier || top.document.title || parent.location.href",
      ).topReads,
    ).toEqual(["top.app", "parent.tier"]);
  });

  it("SCR-24: names returns that are never one element, and leaves the ones that may be", () => {
    const kinds = (source: string) => facts(source).notElementReturns;
    expect(kinds("return document.querySelectorAll('a')")).toEqual(["list"]);
    expect(kinds("return document.getElementsByClassName('a')")).toEqual([
      "list",
    ]);
    expect(kinds("return $('#a')")).toEqual(["jquery"]);
    expect(kinds("return jQuery('#a').closest('tr').find('td')")).toEqual([
      "jquery",
    ]);
    expect(kinds("return '#save'")).toEqual(["primitive"]);
    expect(kinds("return [el]")).toEqual(["array"]);
    for (const fine of [
      "return $('#a')[0]",
      "return $('#a').get(0)",
      "return document.querySelector('a').closest('tr')",
      "return document.querySelectorAll('a')[1]",
      "return null",
      "return el",
      "function f(){ return '#x' } return document.querySelector(f())",
      "return $('td').toArray().find((t) => t.id)",
      "return $('#grid')[0].closest('tr')",
      "return $('#a').get(0).parentElement.closest('div')",
    ]) {
      expect(kinds(fine), fine).toEqual([]);
    }
  });

  it("SCR-23: a for's init, a for-of's list and a loop with a literal bound do not poll", () => {
    const polls = (source: string) =>
      facts(source, WRAPPERS["async-5x"]).awaitsInLoop;
    expect(polls("for (const x of await getList()) { x() } return true")).toBe(
      false,
    );
    expect(
      polls("for (let i = await start(); ; i++) { i() } return true"),
    ).toBe(false);
    expect(
      polls(
        "for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 100)) } return true",
      ),
    ).toBe(false);
    expect(
      polls(
        "for (let i = 0; !document.querySelector('#a'); i++) { await new Promise((r) => setTimeout(r, 100)) } return true",
      ),
    ).toBe(true);
  });

  it("SCR-23: an await inside a loop of the script's own function", () => {
    expect(
      facts(
        "while (!document.querySelector('#a')) { await new Promise((r) => setTimeout(r, 200)) } return true",
        WRAPPERS["async-5x"],
      ).awaitsInLoop,
    ).toBe(true);
    expect(
      facts(
        "await x; for (const k of ks) { k() } return true",
        WRAPPERS["async-5x"],
      ).awaitsInLoop,
    ).toBe(false);
    expect(
      facts(
        "for (const k of ks) { ks.map(async () => { await k }) } return true",
        WRAPPERS["async-5x"],
      ).awaitsInLoop,
    ).toBe(false);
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

  it("SCR-06/5x, SCR-05/5x: rule, element and click scripts run isolated in Extension mode only; element scripts get no apty", () => {
    const of = (mode: "extension" | "injected" | undefined) =>
      inventory("5.x", files5, mode).map((s) => [
        s.kind,
        s.isolated === true,
        s.aptyAbsent === true,
      ]);
    expect(of("extension")).toEqual([
      ["rule", true, true],
      ["element", true, true],
      ["click", true, false],
    ]);
    expect(of("injected")).toEqual([
      ["rule", false, true],
      ["element", false, true],
      ["click", false, false],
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
  it("SCR-06/4x: Sval scripts, step scripts included, are isolated in Extension mode only; segment scripts never", () => {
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
      ["step", true],
      ["segment", false],
    ]);
    expect(isolated("injected").every(([, i]) => i === false)).toBe(true);
    expect(isolated(undefined).every(([, i]) => i === false)).toBe(true);
  });

  describe("from 4.29.6 an injected rule script runs in the player's ES2018 Sval, with the page's window passed in", () => {
    const rule = (script: string): InventoryFile[] => [
      {
        name: "rules.json",
        json: [
          {
            id: 5,
            name: "VIP",
            ruleContextPool: { customScriptPool: { k1: { script } } },
          },
        ],
      },
    ];
    const verdicts = (script: string, release: string) =>
      scriptVerdicts(
        inventory(
          "4.x",
          rule(script),
          "injected",
          "apty-frame",
          release,
        )[0] as ScriptEntry,
      )
        .filter((v) => v.ruleId === "SCR-02" || v.ruleId === "SCR-06")
        .map((v) => [v.ruleId, v.status]);

    it.each([
      ["4.29.4", []],
      ["4.29.6", [["SCR-02", "fail"]]],
      ["4.29.17", [["SCR-02", "fail"]]],
      ["4.30.0", [["SCR-02", "unknown"]]],
    ])("?. on Client %s gives %j", (release, expected) => {
      expect(verdicts("return document.title?.length > 1", release)).toEqual(
        expected,
      );
    });

    it.each([
      ["4.29.4", []],
      ["4.29.6", [["SCR-06", "fail"]]],
    ])("a bare page name on Client %s gives %j; window.x is read from the page", (release, expected) => {
      expect(verdicts("return g_form.isNew()", release)).toEqual(expected);
      expect(verdicts("return window.g_form.isNew()", release)).toEqual([]);
    });
  });

  it("gives an injected segment script the page's window from 4.29.11, and only the player's own frame before", () => {
    const scr06 = (script: string, release: string) =>
      scriptVerdicts(
        inventory(
          "4.x",
          [{ name: "segment-js.js", text: script }],
          "injected",
          "apty-frame",
          release,
        )[0] as ScriptEntry,
      ).find((v) => v.ruleId === "SCR-06")?.summary;
    const byWindow = "return { role: window.user.role }";
    const bare = "return { role: user.role }";

    expect(scr06(byWindow, "4.29.6")).toContain(
      "the injected player's own frame",
    );
    expect(scr06(byWindow, "4.29.16")).toBeUndefined();
    expect(scr06(bare, "4.29.16")).toContain("From Client 4.29.11");
    expect(scr06(byWindow, "4.30.0")).toBeUndefined();
  });

  it("R1-M1: a 4.x injected step script runs in the player's own frame with the isolation bundle, and is open when that is not known", () => {
    const files: InventoryFile[] = [
      {
        name: "flow-9.json",
        json: [{ script: "return window.user.isAdmin && g_form" }],
      },
    ];
    const step = (world: "page" | "apty-frame" | "unknown") =>
      inventory("4.x", files, "injected", world)[0] as ScriptEntry;
    const scr06 = (entry: ScriptEntry) =>
      scriptVerdicts(entry).find((v) => v.ruleId === "SCR-06");

    expect(scr06(step("apty-frame"))).toMatchObject({ status: "fail" });
    expect(scr06(step("apty-frame"))?.summary).toMatch(
      /the injected player's own frame/,
    );
    expect(scr06(step("unknown"))).toMatchObject({ status: "unknown" });
    expect(scr06(step("page"))).toBeUndefined();
    expect(
      scr06(inventory("4.x", files, "extension")[0] as ScriptEntry)?.summary,
    ).toMatch(/the extension's isolated world/);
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
      expect.objectContaining({ kind: "load", aptyTopOnly: true }),
    ]);
  });
});

describe("staticFacts: Block B-2b element lookups", () => {
  it("SCR-08: lists the document-wide lookups named by a constant string, once each", () => {
    const { lookups } = facts(`
      const a = document.querySelector(".save-btn");
      document.querySelectorAll(".save-btn");
      document.getElementById("main");
      document.body.getElementsByClassName("row active");
      document.getElementsByTagName(\`table\`);
      document.getElementsByName("email");
      document.evaluate("//button[1]", document, null, 7, null);
      $("#grid tr"); jQuery("<div>new</div>");
      a.querySelector(".inner"); document.querySelector(name); document.querySelector(\`\${name}\`);
      return a;
    `);
    expect(lookups).toEqual([
      { how: "css", value: ".save-btn" },
      { how: "id", value: "main" },
      { how: "class", value: "row active" },
      { how: "tag", value: "table" },
      { how: "name", value: "email" },
      { how: "xpath", value: "//button[1]" },
      { how: "css", value: "#grid tr" },
    ]);
  });

  it("SCR-08: keeps at most 20 lookups and skips one longer than 500 characters", () => {
    const many = Array.from(
      { length: 25 },
      (_, i) => `document.getElementById("e${i}");`,
    ).join("\n");
    const long = `document.querySelector("${"a".repeat(501)}");`;
    const { lookups } = facts(`${long}\n${many}\nreturn 1;`);
    expect(lookups).toHaveLength(20);
    expect(lookups[0]).toEqual({ how: "id", value: "e0" });
  });
});

describe("staticFacts: Block B-2b world reads", () => {
  it("SCR-09: lists getWindowVar paths and storage keys named by a constant string, and a cookie read", () => {
    const f = facts(
      `
      const tier = await apty.getWindowVar("app.user.tier");
      await apty.getWindowVar(name);
      localStorage.getItem("cart");
      window.sessionStorage.getItem(\`step\`);
      localStorage.getItem("cart");
      localStorage.setItem("seen", "1");
      const raw = document.cookie;
      return { tier, raw };
    `,
      WRAPPERS["async-5x"],
    );
    expect(f.windowVarPaths).toEqual(["app.user.tier"]);
    expect(f.storageReads).toEqual([
      { area: "localStorage", key: "cart" },
      { area: "sessionStorage", key: "step" },
    ]);
    expect(f.readsCookie).toBe(true);
  });

  it("SCR-09: writing document.cookie is not a read", () => {
    expect(facts("document.cookie = 'a=1'; return 1;").readsCookie).toBe(false);
  });
});

describe("inventory: Block B-2 script conditions", () => {
  const appScripts: InventoryFile = {
    name: "application-script.json",
    json: [
      {
        id: "s1",
        name: "Boot",
        executeOn: "APPLICATION_LOAD",
        scriptContent: "window.tier = 'gold'",
      },
      {
        id: "s2",
        name: "Tier",
        executeOn: "DOM_CHANGE",
        scriptContent: "return { tier: 1 }",
      },
    ],
  };

  it("SCR-07/5x: lists APPLICATION_LOAD scripts in both modes; application scripts' window writes are isolated in Extension mode", () => {
    expect(
      inventory("5.x", [appScripts], "extension").map((e) => [
        e.kind,
        e.field,
        e.writesIsolated,
      ]),
    ).toEqual([
      ["load", "APPLICATION_LOAD script", true],
      ["augmentation", "DOM_CHANGE script", true],
    ]);
    expect(
      inventory("5.x", [appScripts], "injected").map((e) => [
        e.kind,
        e.writesIsolated,
      ]),
    ).toEqual([
      ["load", undefined],
      ["augmentation", undefined],
    ]);
  });

  it("SCR-06/5x: application scripts read page globals from the isolated world in Extension mode, so a window read is reported there", () => {
    const reads: InventoryFile = {
      name: "application-script.json",
      json: [
        {
          id: "s3",
          name: "Tier",
          executeOn: "DOM_CHANGE",
          scriptContent: "return { tier: window.appTier }",
        },
      ],
    };
    const [extension] = inventory("5.x", [reads], "extension");
    expect(extension?.isolated).toBe(true);
    expect(
      scriptVerdicts(extension as ScriptEntry).map((v) => v.ruleId),
    ).toContain("SCR-06");
    const [injected] = inventory("5.x", [reads], "injected");
    expect(
      scriptVerdicts(injected as ScriptEntry).map((v) => v.ruleId),
    ).not.toContain("SCR-06");
  });

  it("SCR-15/5x: lists the domConfig functions the player revives, skipping empty ones", () => {
    const appData: InventoryFile = {
      name: "app-data.json",
      json: {
        config: {
          domConfig: {
            screenTokenFunction: "(doc) => doc.title",
            partialSelectorsFunction: "",
            ignoreSelectorIdFunction: "(id) => /^ember/.test(id)",
            attributePriority: ["data-id"],
          },
        },
      },
    };
    expect(
      inventory("5.x", [appData]).map((e) => [e.kind, e.field, e.wrapper]),
    ).toEqual([
      ["domConfig", "screenTokenFunction", "expression-5x"],
      ["domConfig", "ignoreSelectorIdFunction", "expression-5x"],
    ]);
  });

  it("SCR-20/4x: a step script knows how many of its flow's steps are not decision points", () => {
    const [step] = inventory("4.x", [
      {
        name: "flow-9.json",
        json: [
          { script: "letzNavApi.flow.goto(2)" },
          { isDecisionPoint: true },
          {},
        ],
      },
    ]);
    expect(step).toMatchObject({ kind: "step", flowSteps: 2 });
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

  it("R1-M2: SCR-24 fails only when no return can be the element; a falsy fallback is fine and a mixed script is a candidate", () => {
    const scr24 = (source: string, version: "4.x" | "5.x" = "5.x") =>
      scriptVerdicts(
        entry({ kind: "element", result: "element", source, version }),
      ).find((v) => v.ruleId === "SCR-24");
    for (const fine of [
      "var el = document.querySelector('#a'); if (!el) return false; return el",
      "var el = document.querySelector('#a'); if (!el) return ''; return el",
      "if (!window.x) return 0; return document.body",
    ]) {
      expect(scr24(fine, "4.x"), fine).toBeUndefined();
    }
    expect(
      scr24("if (!window.x) return undefined; return document.body"),
    ).toBeUndefined();
    expect(scr24("return '#save'")).toMatchObject({ status: "fail" });
    expect(scr24("return '#save'")?.inferred).toBeUndefined();
    expect(scr24("const r = $('#a'); return r")).toMatchObject({
      status: "fail",
    });
    expect(scr24("return $('#a').get()")?.summary).toMatch(/an array/);
    const mixed = scr24(
      "if (window.legacy) return $('#a'); return document.querySelector('#a')",
    );
    expect(mixed).toMatchObject({ status: "fail", inferred: true });
    expect(mixed?.summary).toMatch(
      /: on one path the script returns a jQuery object/,
    );
  });

  it("R2-m1: in the Apty frame top. and parent. reads are live, and the fix reaches the page through parent", () => {
    const frame = (source: string) =>
      scriptVerdicts(
        entry({
          version: "4.x",
          kind: "step",
          wrapper: "step-4x",
          source,
          isolated: true,
          aptyFrame: true,
        }),
      ).find((v) => v.ruleId === "SCR-06");
    expect(frame("return top.g_form && parent.g_form")).toBeUndefined();
    expect(frame("return g_form.x")?.fix).toContain("parent.g_form");
  });

  it("R2-M5: a guarded-and-used page global is an SCR-06 candidate in the isolated world, in 5.x and 4.x", () => {
    const probe =
      "return typeof g_form !== 'undefined' && g_form.getValue('x') === 'y'";
    const scr06 = (over: Partial<ScriptEntry>) =>
      scriptVerdicts(entry({ source: probe, ...over })).find(
        (v) => v.ruleId === "SCR-06",
      );
    const five = scr06({});
    expect(five).toMatchObject({ status: "fail", inferred: true });
    expect(five?.summary).toContain("so the guarded branch never runs");
    expect(
      scr06({ version: "4.x", kind: "step", wrapper: "native-function" }),
    ).toMatchObject({ inferred: true });
    expect(
      scriptVerdicts(
        entry({ source: "return typeof module === 'undefined'" }),
      ).some((v) => v.ruleId === "SCR-06"),
    ).toBe(false);
    expect(scr06({ source: "return g_form.x && typeof g_form" })).toMatchObject(
      {
        inferred: true,
      },
    );
  });

  it("R2-M4: in 5.x a false, '' or 0 return is handed on as the element and throws; null and undefined are no element", () => {
    const scr24 = (source: string, version: "4.x" | "5.x" = "5.x") =>
      scriptVerdicts(
        entry({ kind: "element", result: "element", source, version }),
      ).find((v) => v.ruleId === "SCR-24");
    const probe =
      "var el = document.querySelector('#a'); if (!el) return false; return el;";
    expect(scr24(probe)).toMatchObject({ status: "fail", inferred: true });
    expect(scr24(probe)?.summary).toContain("returns false");
    expect(scr24(probe)?.fix).toBe("Return null when the element is missing.");
    expect(scr24(probe, "4.x")).toBeUndefined();
    for (const variant of [
      "var el = document.querySelector('#a'); if (!el) return ''; return el;",
      "var el = document.querySelector('#a'); if (!el) return 0; return el;",
    ]) {
      expect(scr24(variant), variant).toMatchObject({ inferred: true });
    }
    expect(scr24("return false")).toMatchObject({ status: "fail" });
    expect(scr24("return false")?.inferred).toBeUndefined();
    for (const none of [
      "var el = document.querySelector('#a'); if (!el) return null; return el;",
      "var el = document.querySelector('#a'); if (!el) return; return el;",
    ]) {
      expect(scr24(none), none).toBeUndefined();
    }
  });

  it("R2-M7: SCR-24 follows a jQuery const only when it is the one binding of that name in the script's own function", () => {
    const scr24 = (source: string) =>
      scriptVerdicts(
        entry({ kind: "element", result: "element", source }),
      ).find((v) => v.ruleId === "SCR-24");
    for (const probe of [
      "if (window.legacy) { const el = $('#a'); el.hide(); } const el = document.querySelector('#a'); return el;",
      "[1].forEach(function(){ const el = $('#a'); el.hide(); }); var el = document.querySelector('#b'); return el;",
    ]) {
      expect(scr24(probe), probe).toBeUndefined();
    }
    expect(scr24("const r = $('#a'); return r")).toMatchObject({
      status: "fail",
    });
  });

  it("R2-M6: a bounded loop awaiting a delay its text does not give as a number is a candidate", () => {
    const scr23 = (source: string) =>
      scriptVerdicts(entry({ source })).find((v) => v.ruleId === "SCR-23");
    for (const probe of [
      "const wait=(ms)=>new Promise(r=>setTimeout(r,ms)); let n=0; while(n++<100){ if(document.querySelector('#a')) return true; await wait(1000) }",
      "const D=1000; let n=0; while(n++<100){ await new Promise(r=>setTimeout(r,D)) }",
      "function sleep(ms){ return new Promise(r=>setTimeout(r,ms)) } for (let i=0;i<100;i++){ await sleep(1000) }",
      "for(;;){ await fetch('/x') }",
    ]) {
      expect(scr23(probe), probe).toMatchObject({
        status: "fail",
        inferred: true,
      });
    }
    expect(
      scr23(
        "for (const id of ['a', 'b']) { await new Promise((r) => setTimeout(r, 100)) } return true",
      ),
    ).toBeUndefined();
  });

  it("R2-M6 (optional part): nested bounded loops multiply their passes", () => {
    const [row] = scriptVerdicts(
      entry({
        source:
          "for (let i = 0; i < 10; i++) { for (let j = 0; j < 5; j++) { await new Promise((r) => setTimeout(r, 200)) } } return true",
      }),
    );
    expect(row).toMatchObject({ ruleId: "SCR-23", status: "fail" });
    expect(row?.evidence).toContain("loop passes × delay ≈ 10000 ms");
  });

  it("R1-C SCR-23: judges a loop by its passes times its wait, and an open while loop as polling", () => {
    const wait = (ms: number) =>
      `await new Promise((r) => setTimeout(r, ${ms}))`;
    expect(
      ids({
        source: `let n = 0; while (n++ < 10) { ${wait(40)} } return true`,
      }),
    ).not.toContain("SCR-23");
    expect(
      ids({
        source: `for (const id of ['a', 'b']) { ${wait(100)} } return true`,
      }),
    ).not.toContain("SCR-23");
    const [long] = scriptVerdicts(
      entry({
        source: `for (let i = 0; i < 100; i++) { ${wait(1000)} } return true`,
      }),
    );
    expect(long).toMatchObject({ ruleId: "SCR-23", status: "fail" });
    expect(long?.summary).toMatch(/about 100 s in all/);
    // R2 nit: a counter's passes run from its start, not from 0.
    for (const [loop, passes] of [
      ["let i = 90; i < 100; i++", 10],
      ["let i = 10; i > 0; i--", 10],
      ["let i = 0; i <= 10; i += 5", 3],
    ] as const) {
      const [row] = scriptVerdicts(
        entry({ source: `for (${loop}) { ${wait(2000)} } return true` }),
      );
      expect(row?.evidence, loop).toContain(
        `loop passes × delay ≈ ${passes * 2000} ms`,
      );
    }
    const poll = scriptVerdicts(
      entry({
        source: "while (true) { if (await fetch('/x')) break } return true",
      }),
    ).find((v) => v.ruleId === "SCR-23");
    expect(poll).toMatchObject({ status: "fail", inferred: true });
  });

  it("SCR-23/5x: a script that waits 5 s or more before its result is read as null by the player; a shorter wait is fine", () => {
    const click = {
      kind: "click" as const,
      result: undefined,
      aptyAbsent: false,
    };
    const [late] = scriptVerdicts(
      entry({
        ...click,
        source:
          "await new Promise((r) => setTimeout(r, 6000)); return !!document.querySelector('#lead')",
      }),
    );
    expect(late).toMatchObject({
      ruleId: "SCR-23",
      status: "fail",
      inferred: true,
    });
    expect(late?.summary).toMatch(/stops waiting after 5 s/);
    expect(
      ids({
        ...click,
        source: "await new Promise((r) => setTimeout(r, 1000)); return true",
      }),
    ).toEqual(["SCR-OK"]);
    expect(
      ids({
        version: "4.x",
        wrapper: "native-function",
        source: "await new Promise((r) => setTimeout(r, 6000)); return true",
      }),
    ).not.toContain("SCR-23");
  });

  it("SCR-23/5x: a rule script has 500 ms per try, 15 tries, and what no answer does depends on the release", () => {
    const waits = (ms: number, over: Partial<ScriptEntry> = {}) =>
      scriptVerdicts(
        entry({
          source: `await new Promise((r) => setTimeout(r, ${ms})); return true`,
          ...over,
        }),
      )[0];
    expect(waits(400)?.ruleId).toBe("SCR-OK");
    const row = waits(600, { ruleFailsAlone: "after" });
    expect(row).toMatchObject({ ruleId: "SCR-23", inferred: true });
    expect(row?.summary).toMatch(/15 times, gives each try 500 ms/);
    expect(row?.summary).toMatch(/the rule is then not met\.$/);
    expect(row?.summary).not.toMatch(/5 s/);
    expect(waits(600, { ruleFailsAlone: "before" })?.summary).toMatch(
      /the check of every rule then stops/,
    );
    const rule: InventoryFile = {
      name: "rule.json",
      json: [
        {
          id: "r",
          definition: {
            type: "condition",
            left: { source: "customScript", key: "return true" },
          },
        },
      ],
    };
    for (const [release, change] of [
      ["5.2.4", "before"],
      ["5.2.5", "after"],
      [undefined, "unknown"],
    ] as const) {
      expect(
        inventory("5.x", [rule], "injected", "unknown", release)[0]
          ?.ruleFailsAlone,
      ).toBe(change);
    }
  });

  it("SCR-23/5x: a script that polls in a loop with setTimeout may outlast the player's 5 s; a loop of plain awaits is fine", () => {
    const [poll] = scriptVerdicts(
      entry({
        source:
          "let el; while (!(el = document.querySelector('#a'))) { await new Promise((r) => setTimeout(r, 250)) } return !!el",
      }),
    );
    expect(poll).toMatchObject({
      ruleId: "SCR-23",
      status: "fail",
      inferred: true,
    });
    expect(poll?.summary).toMatch(/waits in a loop/);
    expect(
      ids({
        source:
          "const out = {}; for (const k of ['a','b']) { out[k] = await apty.getWindowVar(k) } return out",
        aptyAbsent: false,
      }),
    ).toEqual(["SCR-OK"]);
  });

  it("SCR-24: an element script whose result is never one element, worded per player", () => {
    const element = (over: Partial<ScriptEntry>) =>
      entry({
        kind: "element",
        field: "element custom script",
        wrapper: "sync-5x",
        sync: true,
        result: "element",
        isolated: false,
        ...over,
      });
    const [list4x] = scriptVerdicts(
      element({
        version: "4.x",
        wrapper: "sval-4x",
        source: "return $('#save')",
      }),
    );
    expect(list4x).toMatchObject({ ruleId: "SCR-24", status: "fail" });
    expect(list4x?.inferred).toBeUndefined();
    expect(list4x?.summary).toMatch(
      /a jQuery object.*cannot read its box, logs the error and finds no element/,
    );
    expect(list4x?.fix).toMatch(/\.get\(0\)/);
    const [value5x] = scriptVerdicts(element({ source: "return '#save'" }));
    expect(value5x?.summary).toMatch(/a plain value.*without checking it/);
    expect(value5x?.fix).toMatch(/not its selector/);
    expect(
      scriptVerdicts(
        element({ source: "return document.querySelector('#save')" }),
      ).map((v) => v.ruleId),
    ).toEqual(["SCR-OK"]);
    expect(
      scriptVerdicts(
        entry({
          result: "boolean",
          source: "return document.querySelectorAll('a').length > 0 && 'x'",
        }),
      ).map((v) => v.ruleId),
    ).not.toContain("SCR-24");
  });

  it("SCR-06: bare page globals and top reads from the isolated world; $ in place of jQuery; nothing when not isolated", () => {
    const [bare] = scriptVerdicts(
      entry({
        source: "return jQuery('#a').length > 0 && g_form.isNewRecord()",
      }),
    );
    expect(bare).toMatchObject({ ruleId: "SCR-06", status: "fail" });
    expect(bare?.summary).toMatch(/reads jQuery and more/);
    expect(bare?.fix).toMatch(/Use \$, the jQuery the player gives scripts/);
    expect(bare?.evidence).toContain("page globals: jQuery, g_form");
    expect(ids({ source: "return top.app.user.isManager" })).toEqual([
      "SCR-06",
    ]);
    expect(
      ids({ isolated: false, source: "return g_form.isNewRecord()" }),
    ).toEqual(["SCR-OK"]);
  });

  it("SCR-05/5x: an element script gets no apty", () => {
    const [verdict] = scriptVerdicts(
      entry({
        kind: "element",
        wrapper: "sync-5x",
        sync: true,
        result: "element",
        aptyAbsent: true,
        source: "return apty.el",
      }),
    );
    expect(verdict?.summary).toMatch(/runs element scripts without it/);
  });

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

  it("marks only the inferred part of SCR-03/5x and SCR-14/4x (owner Q5)", () => {
    const sync5x = {
      wrapper: "sync-5x" as const,
      sync: true,
      result: "element" as const,
    };
    expect(
      scriptVerdicts(entry({ ...sync5x, source: "await x; return 1" }))[0],
    ).not.toHaveProperty("inferred");
    expect(
      scriptVerdicts(
        entry({ ...sync5x, source: "return fetch('/a').then(r => r.ok)" }),
      )[0],
    ).toMatchObject({ ruleId: "SCR-03", inferred: true });
    expect(
      scriptVerdicts(
        entry({
          version: "4.x",
          wrapper: "sval-4x",
          sync: true,
          aptyAbsent: false,
          isolated: false,
          source: "return fetch('/a').then(r => r.ok)",
        }),
      )[0],
    ).not.toHaveProperty("inferred");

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
    const [dom] = scriptVerdicts(
      entry({ ...segment, source: "return document.body" }),
    );
    expect(dom).toMatchObject({ ruleId: "SCR-14", inferred: true });
    expect(dom?.summary).toMatch(
      /cannot be sent to the player: with the inline copy of the script on the page both posts fail and no reply comes/,
    );
    const [fn] = scriptVerdicts(
      entry({ ...segment, source: "return () => 1" }),
    );
    expect(fn).not.toHaveProperty("inferred");
    expect(fn?.summary).toMatch(
      /returns a function, which the player replaces with an empty object, so no segment data arrives: the segments' keys and Custom user IDs read nothing/,
    );
    const [plain] = scriptVerdicts(
      entry({ ...segment, source: "return 'sales'" }),
    );
    expect(plain).not.toHaveProperty("inferred");
    expect(plain?.summary).toMatch(
      /returns a plain value, which the player replaces with an empty object/,
    );
    // window.var.js:33-53: a Promise, or await, runs as the inline copy instead.
    for (const source of [
      "return fetch('/me').then((r) => r.json())",
      "const r = await fetch('/me'); return r;",
    ]) {
      const [promise] = scriptVerdicts(entry({ ...segment, source }));
      expect(promise).toMatchObject({ ruleId: "SCR-03" });
      expect(promise?.summary).toMatch(
        /so the player runs the inline copy of it instead; where the page blocks inline scripts, the segments see an empty object/,
      );
    }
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
    for (const source of ["return 'gold'", "return () => 1"]) {
      const [verdict] = scriptVerdicts(entry({ ...augmentation, source }));
      expect(verdict?.ruleId, source).toBe("SCR-14");
      expect(verdict?.summary).toMatch(
        /not merge it into window\.aptyAugmentation/,
      );
    }
    // A list is an object to the 5.x player: it is merged, under numbered keys.
    const [list] = scriptVerdicts(
      entry({ ...augmentation, source: "return [1, 2]" }),
    );
    expect(list).toMatchObject({ ruleId: "SCR-14", status: "fail" });
    expect(list?.summary).toMatch(
      /merges into window\.aptyAugmentation as numbered keys/,
    );
    expect(ids({ ...augmentation, source: "return { tier: 'gold' }" })).toEqual(
      ["SCR-OK"],
    );
    expect(
      ids({
        ...augmentation,
        source: "if (!window.x) return null; return { tier: 'gold' }",
      }),
    ).toEqual(["SCR-OK"]);
  });

  it("SCR-04/5x: a DOM_CHANGE script that returns nothing or null, which the player skips without a word, is a candidate; a null script is SCR-01", () => {
    const change = (scriptContent: unknown) => {
      const [script] = inventory("5.x", [
        {
          name: "application-script.json",
          json: [{ id: "s", executeOn: "DOM_CHANGE", scriptContent }],
        },
      ]);
      return scriptVerdicts(script as ScriptEntry);
    };
    for (const source of ["return null", "document.title = 'x'"]) {
      expect(change(source), source).toMatchObject([
        { ruleId: "SCR-04", status: "fail", inferred: true },
      ]);
    }
    expect(change(null)).toMatchObject([
      { ruleId: "SCR-01", summary: expect.stringMatching(/is not text/) },
    ]);
  });

  it("SCR-05/5x: a load script using apty needs a top-page or apty test, as the iframes' runs get no apty", () => {
    const load = (scriptContent: string, mode: "extension" | "injected") => {
      const [script] = inventory(
        "5.x",
        [
          {
            name: "application-script.json",
            json: [{ id: "s", executeOn: "APPLICATION_LOAD", scriptContent }],
          },
        ],
        mode,
      );
      return scriptVerdicts(script as ScriptEntry).map((v) => v.ruleId);
    };
    const read = "await apty.getWindowVar('user.id');";
    for (const mode of ["extension", "injected"] as const) {
      expect(load(read, mode)).toEqual(["SCR-05"]);
      for (const guard of [
        "if (window.top !== window) return;",
        "if (window.self === window.top)",
        "if (typeof apty === 'undefined') return;",
        "if (!apty) return;",
      ]) {
        expect(load(`${guard} ${read}`, mode), guard).toEqual(["SCR-OK"]);
      }
    }
  });

  describe("4.x custom-js.js, the application script", () => {
    const app = (
      text: string,
      mode: "extension" | "injected" = "extension",
      world: "page" | "apty-frame" | "unknown" = "unknown",
      release = "4.29.4",
    ) => {
      const [script] = inventory(
        "4.x",
        [{ name: "custom-js.js", text }],
        mode,
        world,
        release,
      );
      return scriptVerdicts(script as ScriptEntry);
    };

    it("SCR-01: the not-found answer or an empty file means no script; another error page runs as code", () => {
      const notFound = '{"message":"No data found","status":404}';
      expect(app(notFound)).toMatchObject([
        { status: "pass", summary: expect.stringMatching(/runs none/) },
      ]);
      expect(app("")[0]?.status).toBe("pass");
      expect(app(notFound, "injected")).toMatchObject([
        { status: "pass", summary: expect.stringMatching(/logs one script/) },
      ]);
      expect(app("<html>502</html>")).toMatchObject([
        { ruleId: "SCR-01", status: "fail" },
      ]);
    });

    it("SCR-02: is read as ES2018 in every release, in both modes", () => {
      for (const mode of ["extension", "injected"] as const) {
        expect(app("const a = window?.b", mode)).toMatchObject([
          { ruleId: "SCR-02", fix: expect.stringMatching(/ES2018/) },
        ]);
      }
    });

    it("SCR-06: document is the player's own frame's when injected with the isolation bundle; window.parent.document is the page's", () => {
      const own = "document.title = 'x'";
      expect(app(own, "injected", "apty-frame")).toMatchObject([
        {
          ruleId: "SCR-06",
          status: "fail",
          fix: expect.stringMatching(/window\.parent\.document/),
        },
      ]);
      expect(app(own, "injected")[0]?.status).toBe("unknown");
      expect(app(own, "injected", "page")[0]?.ruleId).toBe("SCR-OK");
      expect(app(own)[0]?.ruleId).toBe("SCR-OK");
      expect(
        app("window.parent.document.title = 'x'", "injected", "apty-frame")[0]
          ?.ruleId,
      ).toBe("SCR-OK");
    });

    it("SCR-20: has sendUserAction and no flow calls", () => {
      expect(app("letzNavApi.sendUserAction('ABC123')")[0]?.ruleId).toBe(
        "SCR-OK",
      );
      expect(app("letzNavApi.flow.goto(2)")).toMatchObject([
        { ruleId: "SCR-20", summary: expect.stringMatching(/flow\.goto/) },
      ]);
    });
  });

  it("lists the element, click and validator scripts of the tooltips, launchers and validations given", () => {
    const element = {
      identificationType: "CUSTOM_SCRIPT",
      customScript: "return document.querySelectorAll('a')",
    };
    const v5 = inventory(
      "5.x",
      [
        {
          name: "tooltip.json",
          json: [{ sourceId: "t", name: "Tip", element }],
        },
        {
          name: "launcher.json",
          json: [
            {
              sourceId: "l",
              element,
              launcherAction: {
                launcherType: "CUSTOM_SCRIPT",
                script: "return apty.getWindowVar('a')",
              },
            },
          ],
        },
        {
          name: "validation.json",
          json: [
            {
              sourceId: "v",
              isCustomScriptValidatorEnabled: true,
              customScriptValidator: "return context.formFields.length > 0",
            },
          ],
        },
      ],
      "extension",
    );
    expect(
      v5.map((s) => [
        s.owner,
        s.kind,
        ...scriptVerdicts(s).map((v) => v.ruleId),
      ]),
    ).toEqual([
      ['Tooltip "Tip"', "element", "SCR-24"],
      ['Launcher "l"', "element", "SCR-24"],
      ['Launcher "l"', "click", "SCR-OK"],
      ['Validation "v"', "validator", "SCR-25"],
    ]);
    const v4 = inventory(
      "4.x",
      [
        {
          name: "validation.json",
          json: [
            {
              id: 7,
              elementIdentificationType: 2,
              customScript: "return null",
              validators: [
                { type: 1 },
                { type: 3, code: "return context.formFields?.length > 0" },
              ],
            },
          ],
        },
      ],
      "extension",
    );
    expect(v4.map((s) => [s.kind, scriptVerdicts(s)[0]?.ruleId])).toEqual([
      ["element", "SCR-OK"],
      ["validator", "SCR-02"],
    ]);
  });

  it("SCR-07/5x: an application script setting a page global from the isolated world", () => {
    const app = {
      kind: "load" as const,
      field: "APPLICATION_LOAD script",
      result: undefined,
      aptyAbsent: false,
      isolated: false,
    };
    const [verdict] = scriptVerdicts(
      entry({ ...app, writesIsolated: true, source: "window.tier = 'gold'" }),
    );
    expect(verdict).toMatchObject({ ruleId: "SCR-07", status: "fail" });
    expect(verdict?.summary).toMatch(/sets window\.tier/);
    expect(ids({ ...app, source: "window.tier = 'gold'" })).toEqual(["SCR-OK"]);
    expect(
      ids({ ...app, writesIsolated: true, source: "return window.tier" }),
    ).toEqual(["SCR-OK"]);
  });

  it("SCR-15/5x: a domConfig function that does not parse breaks every lookup; one that parses passes", () => {
    const fn = {
      kind: "domConfig" as const,
      field: "screenTokenFunction",
      wrapper: "expression-5x" as const,
      sync: true,
      result: undefined,
      aptyAbsent: false,
      isolated: false,
    };
    const [bad] = scriptVerdicts(entry({ ...fn, source: "(doc) => {" }));
    expect(bad).toMatchObject({ ruleId: "SCR-15", status: "fail" });
    expect(bad?.summary).toMatch(/no step finds its element/);
    expect(ids({ ...fn, source: "(doc) => doc.title" })).toEqual(["SCR-OK"]);
    expect(ids({ ...fn, source: "<script>x</script>" })).toEqual(["SCR-15"]);
  });

  it("SCR-02, SCR-15: text the extension's redaction cut is ?, never a fault of the script", () => {
    const fn = {
      kind: "domConfig" as const,
      field: "screenTokenFunction",
      wrapper: "expression-5x" as const,
      sync: true,
      result: undefined,
      aptyAbsent: false,
      isolated: false,
    };
    const [blanked] = scriptVerdicts(entry({ ...fn, source: "<REDACTED>" }));
    expect(blanked).toMatchObject({ ruleId: "SCR-15", status: "unknown" });
    expect(blanked?.summary).toMatch(/redaction replaced part of it/);
    expect(blanked?.summary).not.toMatch(/no step finds its element/);
    expect(
      scriptVerdicts(
        entry({ source: "const key = <REDACTED>; return key === 'x';" }),
      ),
    ).toMatchObject([{ ruleId: "SCR-02", status: "unknown" }]);
    expect(
      scriptVerdicts(entry({ ...fn, source: "(doc) => { <REDACTED-EMAIL>" }))[0]
        ?.status,
    ).toBe("unknown");
    expect(
      scriptVerdicts(entry({ ...fn, source: "(doc) => {" }))[0]?.status,
    ).toBe("fail");
  });

  it("SCR-15: a blanked token field points to Studio, as redaction Off blanks it too", () => {
    const fn = {
      kind: "domConfig" as const,
      wrapper: "expression-5x" as const,
      sync: true,
      result: undefined,
      aptyAbsent: false,
      isolated: false,
      source: "<REDACTED>",
    };
    expect(
      scriptVerdicts(entry({ ...fn, field: "screenTokenFunction" }))[0]?.fix,
    ).toBe(
      "Read the function in Studio: the extension blanks this field in every redaction mode.",
    );
    expect(
      scriptVerdicts(entry({ ...fn, field: "partialSelectorsFunction" }))[0]
        ?.fix,
    ).toMatch(/redaction set to Off/);
  });

  it("SCR-20/4x: letzNavApi calls whose literal argument throws or goes nowhere", () => {
    const step = {
      version: "4.x" as const,
      kind: "step" as const,
      field: "step script",
      wrapper: "step-4x" as const,
      sync: true,
      result: undefined,
      aptyAbsent: false,
      isolated: false,
      flowSteps: 3,
    };
    const rules = (source: string) => ids({ ...step, source });
    expect(rules("letzNavApi.sendUserAction('abc12')")).toEqual(["SCR-20"]);
    expect(rules("letzNavApi.sendUserAction(123456)")).toEqual(["SCR-20"]);
    expect(rules("letzNavApi.sendUserAction('order-AB12CD')")).toEqual([
      "SCR-OK",
    ]);
    expect(rules("letzNavApi.flow.goto(1.5)")).toEqual(["SCR-20"]);
    expect(rules("letzNavApi.flow.goto(0)")).toEqual(["SCR-20"]);
    expect(rules("letzNavApi.flow.goto(4)")).toEqual(["SCR-20"]);
    expect(rules("letzNavApi.flow.goto(3)")).toEqual(["SCR-OK"]);
    expect(rules("letzNavApi.flow.goto(letzNavApi.flow.step + 1)")).toEqual([
      "SCR-OK",
    ]);
    const [goesNowhere] = scriptVerdicts(
      entry({ ...step, source: "letzNavApi.flow.goto(4)" }),
    );
    expect(goesNowhere?.summary).toMatch(/this flow has 3 such steps/);
    expect(JSON.stringify(goesNowhere)).not.toContain("goto(4)");
    expect(
      ids({ ...step, version: "5.x", source: "letzNavApi.flow.goto(0)" }),
    ).toEqual(["SCR-25"]);
  });

  // sval-interpreter.ts:13-38@719b998, script-runner.ts:5-21@3f3adba: the 5.x player defines no 4.x API.
  it.each([
    ["application", "application script", "async-5x"],
    ["segment", "segment script", "sync-5x"],
    ["element", "element script", "sync-5x"],
  ] as const)("SCR-25: a 5.x %s script that calls the 4.x API throws; a tested or window read is a lead", (kind, field, wrapper) => {
    const verdict = (source: string, version: "4.x" | "5.x" = "5.x") =>
      scriptVerdicts(
        entry({
          version,
          kind: kind as never,
          field,
          wrapper,
          sync: true,
          result: undefined,
          aptyAbsent: false,
          isolated: false,
          source,
        }),
      ).find((v) => v.ruleId === "SCR-25");
    const bare = verdict("LetsNav.start(1); return document.body;");
    expect(bare).toMatchObject({ status: "fail" });
    expect(bare?.inferred).toBeUndefined();
    expect(
      verdict("if (typeof letzNavApi !== 'undefined') letzNavApi.flow.goto(2)"),
    ).toMatchObject({ inferred: true });
    expect(verdict("return window.LetzNav && document.body")).toMatchObject({
      inferred: true,
    });
    expect(verdict("const letzNavApi = 1; return letzNavApi")).toBeUndefined();
    expect(verdict("LetsNav.start(1)", "4.x")).toBeUndefined();
  });

  it("D-09: records pauseFlow and fail calls, which are no SCR-20 issue", () => {
    const step = {
      version: "4.x" as const,
      kind: "step" as const,
      field: "step script",
      wrapper: "step-4x" as const,
      sync: true,
      result: undefined,
      aptyAbsent: false,
      isolated: false,
      flowSteps: 3,
    };
    const calls = (source: string) =>
      facts(source).apiCalls.map((c) => [c.name, c.arg.kind]);
    expect(calls("letzNavApi.flow.pauseFlow()")).toEqual([
      ["pauseFlow", "none"],
    ]);
    expect(calls("letzNavApi.flow.fail('denied')")).toEqual([
      ["fail", "literal"],
    ]);
    expect(ids({ ...step, source: "letzNavApi.flow.pauseFlow()" })).toEqual([
      "SCR-OK",
    ]);
    expect(ids({ ...step, source: "letzNavApi.flow.fail(0)" })).toEqual([
      "SCR-OK",
    ]);
  });

  it("never prints the script", () => {
    const secret = "return window.secretToken === 'tok_live_1'";
    for (const v of scriptVerdicts(entry({ source: secret }))) {
      expect(JSON.stringify(v)).not.toContain("tok_live_1");
    }
  });
});
