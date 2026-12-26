import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import stepsFixture from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import type { Rec } from "./pack-kit";
import { publish5x } from "./publish-5x";
import type { LoadedFile } from "./types";
import {
  type PageFacts5x,
  permalink5x,
  runWorkflow5x,
  startUpLoggedAtDebug5x,
  workflow5x,
} from "./workflow-5x";

const WF2 = "0c000000-0000-7000-8000-000000000002";
const STEPS = `workflow-${WF2}.json`;
type Files = Record<string, unknown>;

function run(
  symptoms: SymptomId[],
  query: string | undefined,
  change?: (f: Files) => void,
  page: PageFacts5x = {},
  extra: LoadedFile[] = [],
  playerRelease?: string,
): GroupOutput {
  const files = capture("content-5x");
  files["application-locales.json"] = [{ localeCode: "en", enabled: true }];
  files[STEPS] = JSON.parse(JSON.stringify(stepsFixture));
  change?.(files);
  let evidence = evidenceFrom(files);
  for (const f of extra)
    evidence = { ...evidence, files: { ...evidence.files, [f.name]: f } };
  return runWorkflow5x({
    evidence: { ...evidence, ...(playerRelease ? { playerRelease } : {}) },
    symptoms,
    query,
    page,
    now: 0,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const wf2Name = (f: Files) => {
  const w = (f["workflow.json"] as Rec[]).find(
    (x) => x.sourceId === WF2,
  ) as Rec;
  return String((w.locales as Rec[])[0]?.name);
};
const nameOf2 = () => wf2Name(capture("content-5x"));
const steps = (f: Files) => f[STEPS] as Rec[];

describe("5.x workflow rows (WP8, finished in phase1-4x)", () => {
  it("never decides a condition session A's groups decide (one implementation per condition)", () => {
    const owned = [
      "W5-05",
      "W5-07",
      "G5-06",
      "W5-35",
      "W5-36",
      "W5-37",
      "W5-38",
      "W5-40",
      "W5-43",
      "W5-44",
      "W5-45",
      "W5-46",
      "W5-49",
      "W5-50",
      "W5-51",
      "W5-66",
      "W5-67",
      "W5-74",
      "K5-07",
    ];
    const all: SymptomId[] = ["S-LIST", "S-AUTO", "S-LAUNCH", "S-STEP"];
    const out = run(
      all,
      nameOf2(),
      (f) => {
        const s = steps(f);
        (s[0] as Rec).element = { iframesPath: ["#frame"] };
        (s[0] as Rec).stepType = "ATTACHED";
        (s[0] as Rec).advanceOn = ["DOUBLE_CLICK"];
      },
      {
        url: "https://crm.example.com/?aptyref=WF:x",
        mode: "injected",
        widgetHidden: true,
      },
    );
    const conditions = out.causes.map((c) => c.condition);
    const rowConditions = out.rows.map((r) =>
      String(r.ruleId).replace(/^[A-Z0-9]+-/, ""),
    );
    for (const id of owned) {
      expect(conditions).not.toContain(id);
      expect(rowConditions).not.toContain(id);
    }
    expect(new Set(out.rows.map((r) => r.id)).size).toBe(out.rows.length);
  });

  it("W5-75 and W5-34: a workflow link on the page is a candidate start-up race; the widget click is info", () => {
    const linked = run(["S-LAUNCH"], nameOf2(), undefined, {
      url: "https://crm.example.com/x?aptyref=WF:abc",
    });
    expect(row(linked, "LC5-W5-75")?.status).toBe("unknown");
    expect(linked.causes.find((c) => c.ruleId === "LC5-W5-75")?.kind).toBe(
      "candidate",
    );
    expect(row(linked, "LC5-W5-34")?.status).toBe("info");
    const plain = run(["S-LAUNCH"], nameOf2(), undefined, {
      url: "https://crm.example.com/x",
    });
    expect(row(plain, "LC5-W5-75")).toBeUndefined();
    const other = run(["S-LAUNCH"], nameOf2(), undefined, {
      url: "https://crm.example.com/x?aptyref=KC:abc",
    });
    expect(row(other, "LC5-W5-75")).toBeUndefined();
  });

  it("W5-48 and W5-76: attached steps need a visible balloon; one in a frame may not recover", () => {
    const out = run(["S-STEP"], nameOf2(), (f) => {
      const s = steps(f);
      (s[0] as Rec).element = { iframesPath: ["#frame"] };
      (s[1] as Rec).showWhenOutsideViewPort = true;
    });
    expect(out.rows.filter((r) => r.ruleId === "ST5-W5-48")).toHaveLength(2);
    expect(row(out, "ST5-W5-76")?.status).toBe("unknown");
  });

  it("W5-02: the storage frame row is for injected mode only", () => {
    expect(
      row(
        run(["S-LIST"], undefined, undefined, { mode: "injected" }),
        "LD5-W5-02",
      )?.status,
    ).toBe("unknown");
    expect(
      row(
        run(["S-LIST"], undefined, undefined, { mode: "extension" }),
        "LD5-W5-02",
      ),
    ).toBeUndefined();
  });

  it("C-10, C-17: start-up errors are left out of the console by default; the storage frame's per-site storage is not verified", () => {
    const out = run(["S-LIST"], undefined, undefined, { mode: "injected" });
    expect(row(out, "LD5-W5-06")?.reason).toMatch(
      /debug level, which the Console hides by default and the player itself leaves out from 5\.2\.5, so a clean console proves nothing/,
    );
    expect(startUpLoggedAtDebug5x("x").reason).toContain(
      "apty_player_log_level = DEBUG",
    );
    expect(row(out, "LD5-W5-02")?.reason).toMatch(
      /may keep its storage per site \(browser behaviour, not verified\)/,
    );
  });

  it("W5-56: with the widget hidden, a run is invisible", () => {
    expect(
      row(
        run(["S-STEP"], nameOf2(), undefined, { widgetHidden: true }),
        "ST5-W5-56",
      )?.status,
    ).toBe("fail");
    expect(row(run(["S-STEP"], nameOf2()), "ST5-W5-56")).toBeUndefined();
  });

  it("G5-22: a user file the player rejects forgets completions", () => {
    const rejected: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [] },
      wholeFileRejected: { field: "x", reason: "y" } as never,
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [rejected]), "UH5-G5-22")
        ?.status,
    ).toBe("fail");
    const fine: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [], toolsCompletionProgress: {}, reminders: [] },
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [fine]), "UH5-G5-22")
        ?.status,
    ).toBe("pass");
    const missingField: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [], toolsCompletionProgress: {} },
    };
    expect(
      row(
        run(["S-AUTO"], nameOf2(), undefined, {}, [missingField]),
        "UH5-G5-22",
      )?.status,
    ).toBe("fail");
    const none: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: {},
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [none]), "UH5-G5-22")
        ?.status,
    ).toBe("info");
  });

  it("lists its files per symptom", () => {
    expect(workflow5x.files("5.x", "S-AUTO")).toContain("workflow.json");
    expect(workflow5x.files("5.x", "S-STEP", { itemId: WF2 })).toContain(STEPS);
    expect(workflow5x.files("5.x", "S-LIST")).toEqual([
      "app-data.json",
      "workflow.json",
    ]);
    expect(workflow5x.files("4.x", "S-LIST")).toEqual([]);
  });

  it("names what the files cannot decide: hidden tabs, a stored error run, queued triggers", () => {
    const tabs = run(["S-LIST"], undefined, (f) => {
      const data = f["app-data.json"] as Rec;
      data.config = {
        ...(data.config as Rec),
        widgetConfig: { features: { aiAssistant: false } },
      };
    });
    expect(row(tabs, "LI5-G5-11")?.label).toBe("Widget tabs hidden: Ask Dapty");
    const auto = run(["S-AUTO"], nameOf2());
    expect(
      auto.causes.filter((c) => c.kind === "candidate").map((c) => c.ruleId),
    ).toEqual(expect.arrayContaining(["AT5-W5-65", "AT5-W5-69", "AT5-W5-70"]));
    expect(row(auto, "LI5-G5-11")).toBeUndefined();
  });

  it.each([
    ["5.2.4", true, "Widget tabs: shown", undefined],
    [
      "5.2.5",
      true,
      "Widget pages: Ask Dapty and Checklists",
      "a missing Resources tab is expected",
    ],
    ["5.2.5", false, "Widget pages: Resources", undefined],
    [undefined, true, "Widget tabs: shown", "The player version was not read"],
  ])("G5-11: on %s with the AI assistant %s the pages are: %s", (release, aiAssistant, label, reason) => {
    const out = run(
      ["S-LIST"],
      undefined,
      (f) => {
        const data = f["app-data.json"] as Rec;
        data.config = {
          ...(data.config as Rec),
          widgetConfig: { features: { aiAssistant } },
        };
      },
      {},
      [],
      release,
    );
    expect(row(out, "LI5-G5-11")?.label).toContain(label);
    if (reason) expect(row(out, "LI5-G5-11")?.reason).toContain(reason);
    else expect(row(out, "LI5-G5-11")?.reason).toBeUndefined();
  });
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

describe("WP17 user file and cache (C-2, C-3, C-4, C-5)", () => {
  const name = nameOf2();
  const user = (json: unknown, over: Partial<LoadedFile> = {}): LoadedFile => ({
    name: "users/{userId}.json",
    status: "ok",
    // The fields the player's schema requires, so the file reads whole (WP4).
    json: isRecord(json) ? { favorites: {}, reminders: [], ...json } : json,
    ...over,
  });
  const ident = (f: Files) => {
    const app = f["app-data.json"] as Rec;
    app.config = {
      ...(app.config as Rec),
      userIdentificationConfig: { type: "LocalStorage", value: "employeeId" },
    };
  };

  it("C-2: fails when the page lacks the external ID app-data names, passes when it holds it", () => {
    expect(
      row(run(["S-AUTO"], name, ident, { pageUser: "absent" }), "UH5-C-2"),
    ).toMatchObject({
      status: "fail",
    });
    expect(
      row(run(["S-AUTO"], name, ident, { pageUser: "found" }), "UH5-C-2"),
    ).toBeUndefined();
  });

  it("C-16: the missing-ID cause's fix says how dev mode shows the ID the player uses", () => {
    const out = run(["S-AUTO"], name, ident, { pageUser: "absent" });
    expect(out.causes.find((c) => c.ruleId === "UH5-C-2")?.fix).toMatch(
      /set localStorage apty_player_dev_mode to 'true', reload and open the widget's Settings/,
    );
  });

  it("C-4: an unreadable user file means the next save overwrites progress; a readable one does not", () => {
    const bad = run(["S-AUTO"], name, undefined, {}, [
      user(undefined, { status: "unparsable" }),
    ]);
    expect(row(bad, "UH5-C-4")?.status).toBe("fail");
    expect(bad.causes.some((c) => c.ruleId === "UH5-C-4")).toBe(true);
    const good = run(["S-AUTO"], name, undefined, {}, [
      user({
        toolsCompletionProgress: {
          autoTriggerData: { flows: { [WF2]: { s: "2026-11-01" } } },
        },
      }),
    ]);
    expect(row(good, "UH5-C-4")).toBeUndefined();
  });

  it.each([
    ["5.2.4", "failed", "fail", "over the stored file"],
    ["5.2.5", "failed", "fail", "saves nothing until the file can be read"],
    [undefined, "failed", "unknown", "From 5.2.5"],
    ["5.2.5", "unparsable", "fail", "over the stored file"],
  ] as const)("C-4: on %s a user file that is %s: %s", (release, status, expected, reason) => {
    const out = run(
      ["S-AUTO"],
      name,
      undefined,
      {},
      [user(undefined, { status })],
      release,
    );
    expect(row(out, "UH5-C-4")).toMatchObject({
      status: expected,
      reason: expect.stringContaining(reason),
    });
  });

  it("C-3: a candidate when the file holds no record of this workflow, none when it does", () => {
    const none = run(["S-AUTO"], name, undefined, {}, [
      user({ toolsCompletionProgress: {} }),
    ]);
    expect(row(none, "UH5-C-3")).toMatchObject({ status: "unknown" });
    expect(none.causes.find((c) => c.ruleId === "UH5-C-3")?.kind).toBe(
      "candidate",
    );
    const seen = run(["S-AUTO"], name, undefined, {}, [
      user({
        toolsCompletionProgress: {
          autoTriggerData: { flows: { [WF2]: { s: "x" } } },
        },
      }),
    ]);
    expect(row(seen, "UH5-C-3")).toBeUndefined();
  });

  it("C-5: fails when content-config lists a publish after the page loaded, passes before", () => {
    const published = Date.parse("2026-11-29T10:00:00Z");
    const withConfig = (f: Files) => {
      f["content-config.json"] = {
        "app-0a000000-0000-7000-8000-000000000001": {
          "env-0e000000-0000-7000-8000-000000000002": {
            "workflow.json": published,
          },
        },
      };
    };
    const at = (loadedAt: number) => {
      const files = capture("content-5x");
      files["application-locales.json"] = [{ localeCode: "en", enabled: true }];
      withConfig(files);
      const evidence = {
        ...evidenceFrom(files),
        envId: "0e000000-0000-7000-8000-000000000002",
      };
      return publish5x.run({
        evidence,
        symptoms: ["S-LIST"],
        query: name,
        page: { loadedAt },
        now: 0,
      });
    };
    expect(row(at(published - 60_000), "LD5-C-5")).toMatchObject({
      status: "fail",
    });
    expect(row(at(published + 60_000), "LD5-C-5")).toBeUndefined();
  });
});

describe("Block B-3 platform rows (C-6, C-7, C-18)", () => {
  const name = nameOf2();
  const rowsOf = (out: GroupOutput, ruleId: string) =>
    out.rows.filter((r) => r.ruleId === ruleId).map((r) => [r.status, r.label]);

  it("C-6: for a self-hosted player the user-file rows say ? with the reason, and one row says why", () => {
    const unreadable: LoadedFile = {
      name: "users/{userId}.json",
      status: "unparsable",
    };
    const hosted = run(["S-AUTO"], name, undefined, {}, [unreadable]);
    expect(row(hosted, "UH5-C-4")?.status).toBe("fail");
    expect(row(hosted, "UH5-C-6")).toBeUndefined();

    const self = run(["S-AUTO"], name, undefined, { selfHosted: true }, [
      unreadable,
    ]);
    expect(row(self, "UH5-C-6")).toMatchObject({
      status: "info",
      label:
        "Self-hosted player: the user's records stay in this browser; session tracking, analytics and the AI assistant are off",
    });
    for (const id of ["UH5-G5-22", "UH5-C-4"]) {
      expect(row(self, id)).toMatchObject({
        status: "unknown",
        reason: expect.stringMatching(
          /^This player is self-hosted: it keeps the user's preferences in this browser's storage, not in users\/\{id\}\.json/,
        ),
      });
    }
    expect(self.causes.some((c) => c.ruleId === "UH5-C-4")).toBe(false);
  });

  it("C-7: in Extension mode a host not on *.apty.ai over HTTPS fails unless the widget shows the content host answers", () => {
    const hosts = [
      { field: "contentURL" as const, origin: "https://cdn.customer-zq8.test" },
      { field: "storageURL" as const, origin: "https://store.apty.ai" },
      { field: "aiBackendURL" as const, origin: "http://ai.apty.ai" },
    ];
    expect(
      rowsOf(
        run(["S-LIST"], name, undefined, {
          mode: "extension",
          configHosts: hosts,
        }),
        "LD5-C-7",
      ),
    ).toEqual([
      ["fail", "The extension cannot reach cdn.customer-zq8.test without CORS"],
      ["fail", "The extension cannot reach ai.apty.ai over HTTP without CORS"],
    ]);
    expect(
      rowsOf(
        run(["S-LIST"], name, undefined, {
          mode: "extension",
          configHosts: hosts.slice(0, 2),
          widgetPresent: true,
        }),
        "LD5-C-7",
      ),
    ).toEqual([
      [
        "pass",
        "cdn.customer-zq8.test is not on *.apty.ai, and the extension reaches it",
      ],
    ]);
    expect(
      rowsOf(
        run(["S-LIST"], name, undefined, {
          mode: "injected",
          configHosts: hosts,
        }),
        "LD5-C-7",
      ),
    ).toEqual([]);
    expect(
      rowsOf(
        run(["S-LIST"], name, undefined, {
          mode: "extension",
          configHosts: [hosts[1] as (typeof hosts)[number]],
        }),
        "LD5-C-7",
      ).map((r) => r[0]),
    ).toEqual(["pass"]);
  });

  it("LD5-CSP-02: checks the AI host against connect-src only while app-data.json leaves the AI assistant on", () => {
    const page: PageFacts5x = {
      url: "https://app.customer.test/",
      mode: "injected",
      csp: {
        policies: ["connect-src https://content.apty.ai"],
        headerRead: true,
      },
      injectedUrls: {
        contentURL: "https://content.apty.ai",
        tenantId: "t-1",
        aiBackendURL: "https://ai.apty.ai",
      },
    };
    const aiRow = (aiAssistant: boolean | undefined) =>
      run(
        ["S-LIST"],
        name,
        (f) => {
          const widgetConfig = (f["app-data.json"] as Rec).config as Rec;
          (widgetConfig.widgetConfig as Rec).features =
            aiAssistant === undefined ? {} : { aiAssistant };
        },
        page,
      ).rows.find((r) => r.id.endsWith(":connect-src:aiBackendURL"));
    expect(aiRow(true)?.status).toBe("fail");
    expect(aiRow(undefined)?.status).toBe("fail");
    expect(aiRow(false)).toBeUndefined();
  });

  it("A-25: a self-hosted Client's own hosts pass C-7", () => {
    expect(
      rowsOf(
        run(["S-LIST"], name, undefined, {
          mode: "extension",
          selfHosted: true,
          configHosts: [
            { field: "contentURL", origin: "https://cdn.customer-zq8.test" },
          ],
        }),
        "LD5-C-7",
      ),
    ).toEqual([
      [
        "pass",
        "Self-hosted player: the Client build may reach its own hosts (cdn.customer-zq8.test)",
      ],
    ]);
  });

  it("C-18: a row per DOM setting app-data sets away from the default, none for the defaults", () => {
    expect(rowsOf(run(["S-STEP"], name), "ST5-C-18")).toEqual([]);
    const settings = (f: Files) => {
      const app = f["app-data.json"] as Rec;
      const config = app.config as Rec;
      config.domConfig = {
        ...(config.domConfig as Rec),
        ignoreDomChangeConditions: { type: "group", children: [] },
        domDebounceTime: 2000,
        enableShadowDOMSupport: true,
        maxZIndex: 9000,
      };
      config.widgetConfig = {
        ...(config.widgetConfig as Rec),
        workflow: { enableFocusLock: true, workflowWaitTime: 12 },
      };
    };
    const set = run(["S-STEP"], name, settings);
    expect(rowsOf(set, "ST5-C-18")).toEqual([
      [
        "unknown",
        "DOM changes inside the elements ignoreDomChangeConditions matches are not seen",
      ],
      [
        "unknown",
        "After a DOM change the player waits 2000 ms before looking again (default 100 ms)",
      ],
      ["info", "Changes inside shadow DOM are watched too"],
      ["info", "maxZIndex is set, and the 5.x player does not read it"],
      [
        "info",
        "Focus lock is on for every step: focus moves to the step's element and stays within it and the balloon",
      ],
      [
        "unknown",
        "A step waits 12 s for its element on players from 5.2.4, 5 s on older ones",
      ],
    ]);
    expect(
      set.causes
        .filter((c) => c.ruleId === "ST5-C-18")
        .every((c) => c.kind === "candidate"),
    ).toBe(true);
    expect(
      set.rows.find((r) => r.label.startsWith("After a DOM change"))?.reason,
    ).toMatch(
      /at least every 5000 ms while it keeps changing\. A step or rule can react that late/,
    );
    const quick = run(["S-STEP"], name, (f) => {
      const config = (f["app-data.json"] as Rec).config as Rec;
      config.domConfig = { ...(config.domConfig as Rec), domDebounceTime: 300 };
    });
    expect(rowsOf(quick, "ST5-C-18").map((r) => r[0])).toEqual(["info"]);
    expect(rowsOf(run(["S-LIST"], name, settings), "ST5-C-18")).toEqual([]);
  });
});
