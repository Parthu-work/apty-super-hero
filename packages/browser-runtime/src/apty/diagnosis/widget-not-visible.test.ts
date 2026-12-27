import { describe, expect, it } from "vitest";
import { capture, evidenceFrom, withTestRegex } from "./diagnosis-test-utils";
import { transcriptOf } from "./responder";
import { withSchemaDrops } from "./schema-drops";
import type { ClientEvidence } from "./types";
import { patternMatches } from "./url-patterns";
import { diagnoseWidgetNotVisible as diagnoseWidgetNotVisibleChecked } from "./widget-not-visible";

// The regex worker's outcomes for the page, as the responder adds them before the check.
const diagnoseWidgetNotVisible: typeof diagnoseWidgetNotVisibleChecked = (
  evidence,
  pageUrl,
) => diagnoseWidgetNotVisibleChecked(withTestRegex(evidence, pageUrl), pageUrl);

type Rec = Record<string, unknown>;

const UAT_PAGE = "https://uat.crm.example.com/leads/42";
const PROD_PAGE = "https://crm.example.com/leads/42";

function files(
  change?: (f: Record<string, Rec[] | Rec>) => void,
  playerRelease?: string,
) {
  const f = capture() as Record<string, Rec[] | Rec>;
  change?.(f);
  const evidence = evidenceFrom(f);
  return playerRelease ? { ...evidence, playerRelease } : evidence;
}

/** Players before 5.2.4 decide the widget's audience by the application-level setting these tests change. */
const BEFORE_PER_ENV = "5.2.3";

const envs = (f: Record<string, Rec[] | Rec>) =>
  ((f["app-urls.json"] as Rec[])[0] as Rec).environments as Rec[];
const widgetConfig = (f: Record<string, Rec[] | Rec>) =>
  ((f["app-data.json"] as Rec).config as Rec).widgetConfig as Rec;
const segment = (f: Record<string, Rec[] | Rec>, name: string) =>
  (f["segment.json"] as Rec[]).find((s) => s.name === name) as Rec;

const gateOf = (
  result: ReturnType<typeof diagnoseWidgetNotVisible>,
  reason: string,
) => result.gates.find((g) => g.reason === reason);

describe("patternMatches", () => {
  it("treats a star as anything, matches anywhere in the URL, and nothing else as a wildcard", () => {
    expect(patternMatches("https://crm.example.com/", PROD_PAGE)).toBe(true);
    expect(patternMatches("crm.example.com/leads", PROD_PAGE)).toBe(true);
    expect(patternMatches("https://*.example.com/*", UAT_PAGE)).toBe(true);
    expect(patternMatches("https://crm.example.com/", UAT_PAGE)).toBe(false);
    expect(
      patternMatches("https://crm.example.com/", "https://crmXexample.com/"),
    ).toBe(false);
    expect(
      patternMatches("https://www.example.com/*", "https://example.com/app"),
    ).toBe(false);
  });
});

describe("widget-not-visible", () => {
  it("names the environment the page belongs to and leaves segment membership to the browser", () => {
    const result = diagnoseWidgetNotVisible(files(), UAT_PAGE);

    expect(result.packId).toBe("widget-not-visible");
    expect(gateOf(result, "envMatch")?.detail).toBe(
      "This page belongs to UAT (order 2).",
    );
    expect(gateOf(result, "widgetLimited")?.detail).toBe(
      "The widget is shown only to the segments Sales team, New hires; the user must be in one of them.",
    );
    expect(result.verdict.status).toBe("candidates");
    expect(result.verdict.nextCheck).toBe("testAsMember");
    expect(result.notChecked).toEqual([
      "membership",
      "runtime-rules",
      "widget-css",
    ]);
    expect(result.confidence).toBe("likely");
  });

  it("finds a page no environment covers", () => {
    const result = diagnoseWidgetNotVisible(
      files(),
      "https://other.example.org/x",
    );

    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "WNV-02",
      cardPageId: "1496645690",
    });
    expect(result.verdict.causes[0]?.evidence).toContain(
      "environments checked: Production (order 1), UAT (order 2)",
    );
  });

  it("finds an environment URL that holds a page-specific path", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        (envs(f)[0] as Rec).urls = ["https://crm.example.com/leads/"];
      }),
      "https://crm.example.com/accounts/7",
    );

    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "WNV-03",
      cardPageId: "1497104451",
    });
    expect(result.verdict.causes[0]?.evidence).toEqual([
      "Production (order 1): same host, the pattern's path does not match",
    ]);
  });

  it("names a pattern for this host that can never match because of capitals or the default port (12)", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        const [prod, uat] = envs(f) as [Rec, Rec];
        prod.urls = ["https://CRM.example.com/*"];
        uat.urls = ["https://crm.example.com:443/*"];
      }),
      PROD_PAGE,
    );

    expect(result.verdict.causes[0]).toMatchObject({ ruleId: "WNV-03" });
    expect(result.verdict.causes[0]?.evidence).toEqual([
      "Production (order 1): the pattern's host has capital letters, which a page's URL never has",
      "UAT (order 2): the pattern names the default port (:443 or :80), which a page's URL never shows",
    ]);
    expect(JSON.stringify(result)).not.toContain("CRM.example.com");
  });

  it("leaves open an environment that matches only through an empty pattern, which matches every page (12)", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        (envs(f)[0] as Rec).urls = [""];
      }),
      "https://other.example.org/x",
    );

    expect(gateOf(result, "emptyPatternMatch")).toMatchObject({
      status: "unknown",
      ruleId: "WNV-04",
      detail:
        "Production (order 1) matches this page only through an empty URL pattern, which matches every page.",
    });
    expect(result.verdict.nextCheck).toBe("comparePatterns");
  });

  describe("the Injected snippet's own match (A-24)", () => {
    const injected = (evidence: ClientEvidence): ClientEvidence => ({
      ...evidence,
      presence: {
        widgetHosts: 0,
        windowScript: false,
        injected: true,
        resourceBufferFull: false,
      },
    });

    it("finds the widget never loads when the snippet's match has no widget version", () => {
      const result = diagnoseWidgetNotVisible(
        injected(
          files((f) => {
            (envs(f)[1] as Rec).clientVersion = null;
          }),
        ),
        UAT_PAGE,
      );
      expect(gateOf(result, "snippetNoRelease")).toMatchObject({
        status: "fail",
        ruleId: "WNV-09",
      });
      expect(result.verdict.causes.map((c) => c.ruleId)).toContain("WNV-09");
    });

    it("says the snippet's release comes from the first environment in the file, not the player's pick", () => {
      const result = diagnoseWidgetNotVisible(
        injected(
          files((f) => {
            const [prod, uat] = envs(f) as [Rec, Rec];
            prod.order = 2;
            prod.clientVersion = "5.3.0";
            uat.order = 1;
            uat.clientVersion = "5.4.1";
            uat.urls = ["https://*crm.example.com/"];
          }),
        ),
        PROD_PAGE,
      );
      expect(gateOf(result, "snippetOtherEnv")).toMatchObject({
        status: "unknown",
        params: {
          snippetEnv: "Production (order 2)",
          env: "UAT (order 1)",
          release: "5.3.0",
        },
      });
    });

    it("leaves the snippet out on an Extension-mode page", () => {
      const result = diagnoseWidgetNotVisible(
        files((f) => {
          (envs(f)[1] as Rec).clientVersion = null;
        }),
        UAT_PAGE,
      );
      expect(result.gates.some((g) => g.ruleId === "WNV-09")).toBe(false);
    });
  });

  it("says which environment wins when a Test pattern also covers the production host", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        const [prod, uat] = envs(f) as [Rec, Rec];
        prod.order = 2;
        uat.order = 1;
        uat.urls = ["https://*crm.example.com/"];
      }),
      PROD_PAGE,
    );

    expect(gateOf(result, "severalEnvMatch")).toMatchObject({
      status: "info",
      ruleId: "WNV-04",
      cardPageId: "1496645709",
      detail:
        "UAT (order 1) wins on this page; Production (order 2) also matches. Users here get UAT's content.",
    });
    expect(result.verdict.nextCheck).not.toBe("comparePatterns");
  });

  it("names a pattern that misses the page only by letter case or scheme, and suggests the origin plus *", () => {
    const caseOnly = diagnoseWidgetNotVisible(
      files((f) => {
        const [prod, uat] = envs(f) as [Rec, Rec];
        prod.urls = ["https://crm.example.com/Leads/*"];
        uat.urls = ["http://uat.crm.example.com/"];
      }),
      PROD_PAGE,
    );
    const schemeOnly = diagnoseWidgetNotVisible(
      files((f) => {
        const [prod] = envs(f) as [Rec, Rec];
        prod.urls = ["http://crm.example.com/"];
      }),
      PROD_PAGE,
    );

    const caseCause = caseOnly.verdict.causes.find(
      (c) => c.ruleId === "WNV-03",
    );
    expect(caseCause?.evidence).toEqual([
      "Production (order 1): the pattern would match this page except for letter case in the path; matching is case-sensitive",
    ]);
    expect(caseCause?.fix).toContain("https://crm.example.com/*");
    expect(
      schemeOnly.verdict.causes.find((c) => c.ruleId === "WNV-03")?.evidence,
    ).toEqual([
      "Production (order 1): the pattern would match this page except for the scheme (http or https)",
    ]);
  });

  it("fails on an app-urls.json the player rejects whole, naming the environment and field", () => {
    const evidence = withSchemaDrops(
      files((f) => {
        const [, uat] = envs(f) as [Rec, Rec];
        uat.urls = ["uat.crm.example.com/*"];
      }),
    );

    const result = diagnoseWidgetNotVisible(evidence, PROD_PAGE);

    expect(result.gates.map((g) => g.reason)).toEqual(["appUrlsRejected"]);
    expect(result.verdict.causes).toHaveLength(1);
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "WNV-01",
      evidence: expect.arrayContaining(['that is urls of environment "UAT"']),
    });
    expect(result.verdict.causes[0]?.fix).toContain(
      'correct urls of environment "UAT"',
    );
  });

  it("does not reject a valid app-urls.json", () => {
    const result = diagnoseWidgetNotVisible(
      withSchemaDrops(files()),
      PROD_PAGE,
    );

    expect(result.gates.some((g) => g.ruleId === "WNV-01")).toBe(false);
  });

  it("names the 4.x migration's placeholder URL when no environment matches", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        const [prod, uat] = envs(f) as [Rec, Rec];
        prod.urls = ["https://replace-regex-url.invalid/42-7-0"];
        uat.urls = ["https://uat.crm.example.com/"];
      }),
      PROD_PAGE,
    );

    const cause = result.verdict.causes.find((c) => c.ruleId === "WNV-02");
    expect(cause?.evidence).toContain(
      "Production (order 1): the URL is the placeholder the 4.x migration wrote for a regex URL, which matches no page",
    );
    expect(cause?.fix).toContain(
      "replace the migration placeholder URL of Production (order 1)",
    );
  });

  it("notes when the files the Client read are for another environment than this page's", () => {
    const result = diagnoseWidgetNotVisible(files(), PROD_PAGE);

    expect(gateOf(result, "otherEnvLoaded")?.detail).toBe(
      "The files the Apty Client read are for UAT, not Production: they may come from another tab.",
    );
  });

  it("checks no URL pattern without a web page, and says to open one", () => {
    for (const page of [undefined, "chrome://extensions/"]) {
      const result = diagnoseWidgetNotVisible(files(), page);
      expect(gateOf(result, "pageUnknown")?.status).toBe("unknown");
      expect(result.gates.some((g) => g.id === "environment-match")).toBe(
        false,
      );
      expect(result.verdict.nextCheck).toBe("openAppPage");
    }
  });

  it("finds a widget limited to segments that can never be active, with the other-users option off", () => {
    const off = diagnoseWidgetNotVisible(
      files((f) => {
        segment(f, "Sales team").isActive = false;
        segment(f, "New hires").isActive = false;
      }),
      UAT_PAGE,
    );
    expect(off.verdict.causes[0]).toMatchObject({ ruleId: "WNV-07" });
    expect(off.verdict.causes[0]?.summary).toContain(
      "Sales team (turned off), New hires (turned off)",
    );

    const noRule = diagnoseWidgetNotVisible(
      files((f) => {
        segment(f, "Sales team").ruleId =
          "01000000-0000-7000-8000-00000000dead";
        segment(f, "New hires").isActive = false;
      }),
      UAT_PAGE,
    );
    expect(noRule.verdict.causes[0]?.summary).toContain(
      "Sales team (rule missing)",
    );
  });

  it("names a widget limited to specific segments with none chosen, not an empty list (13)", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).selectedSegments = [];
      }, BEFORE_PER_ENV),
      UAT_PAGE,
    );

    const cause = result.verdict.causes[0];
    expect(cause).toMatchObject({
      ruleId: "WNV-07",
      params: { variant: "noneChosen" },
    });
    expect(cause?.summary).toContain("none is chosen");
    expect(cause?.summary).not.toContain("()");
    expect(result.gates.find((g) => g.id === "widget-audience")?.reason).toBe(
      "widgetNoSegmentChosen",
    );
  });

  it("leaves a selected segment missing from segment.json open, since its effect is not verified", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        f["segment.json"] = (f["segment.json"] as Rec[]).filter(
          (s) => s.name !== "Sales team" && s.name !== "New hires",
        );
      }),
      UAT_PAGE,
    );

    expect(gateOf(result, "widgetSegmentsMissing")?.status).toBe("unknown");
    expect(result.verdict.causes).toEqual([]);
  });

  it("reads an empty rule.json as holding no rule, so a selected segment's rule is missing", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        f["rule.json"] = [];
      }),
      UAT_PAGE,
    );

    const audience = result.gates.find((g) => g.id === "widget-audience");
    expect(audience?.evidence.join("\n")).toContain(": rule missing");
    expect(audience?.reason).not.toBe("widgetLimited");
  });

  it("finds no audience blocker when the widget is for everyone or for other users too", () => {
    const forAll = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "All";
      }, BEFORE_PER_ENV),
      UAT_PAGE,
    );
    expect(gateOf(forAll, "widgetForAll")?.status).toBe("pass");

    const otherUsers = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).enabledForOtherUser = true;
      }, BEFORE_PER_ENV),
      UAT_PAGE,
    );
    expect(gateOf(otherUsers, "widgetOtherUsers")?.status).toBe("pass");
    expect(otherUsers.verdict).toMatchObject({
      status: "no_cause_in_data",
      nextCheck: "sendSupport",
    });
  });

  it("notes an environment's own visibility rule as not read by the 5.x player and runs the restriction patterns on the page", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        const uat = envs(f)[1] as Rec;
        uat.visibilityRuleId = (f["rule.json"] as Rec[])[0]?.id;
        uat.visibilityRuleAction = "HIDE";
        widgetConfig(f).restrictionPatterns = ["/admin/*", "/print/*"];
      }),
      UAT_PAGE,
    );

    expect(gateOf(result, "envVisibilityRule")?.detail).toBe(
      'UAT has its own visibility rule "Sales users" (HIDE), but the 5.x player does not read an environment\'s visibility rule, so it neither shows nor hides the widget.',
    );
    expect(gateOf(result, "envVisibilityRule")?.status).toBe("info");
    expect(gateOf(result, "restrictionClear")).toMatchObject({
      ruleId: "WNV-10",
      status: "pass",
      params: { count: 2 },
    });
  });

  it("makes a restriction pattern that matches the page a cause, naming the pattern", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).restrictionPatterns = ["/print/", "leads/\\d+"];
      }),
      UAT_PAGE,
    );

    expect(gateOf(result, "restrictedHere")).toMatchObject({
      status: "fail",
      params: { pattern: "leads/\\d+" },
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("WNV-10");
  });

  it("notes an invalid restriction pattern, which the player drops", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).restrictionPatterns = ["([unclosed"];
      }),
      UAT_PAGE,
    );

    expect(gateOf(result, "restrictionClear")?.status).toBe("pass");
    expect(gateOf(result, "restrictionInvalid")).toMatchObject({
      status: "info",
      ruleId: "WNV-10",
      params: { patterns: '"([unclosed"' },
    });
  });

  it("skips a blank restriction pattern, as the 5.x player does", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).restrictionPatterns = ["", "/print/"];
      }),
      UAT_PAGE,
    );

    expect(gateOf(result, "restrictionClear")).toMatchObject({
      status: "pass",
      params: { count: 1 },
    });
  });

  it("says a pattern matching every environment URL hides the widget on every page, with Admin's place for it", () => {
    const wide = (f: Record<string, Rec[] | Rec>) => {
      widgetConfig(f).restrictionPatterns = ["example\\.com"];
    };
    const reach = { restrictionReach: { "example\\.com": "every" as const } };

    const here = diagnoseWidgetNotVisible(
      { ...files(wide), ...reach },
      UAT_PAGE,
    );
    const unknownPage = diagnoseWidgetNotVisibleChecked({
      ...files(wide),
      ...reach,
    });

    expect(gateOf(here, "restrictedHere")?.detail).toContain(
      "matches every environment URL",
    );
    const cause = here.verdict.causes.find((c) => c.ruleId === "WNV-10");
    expect(cause?.fix).toContain(
      "Application settings → Widget → Preferences → Restriction patterns",
    );
    expect(cause?.fix).not.toMatch(/\bpublish\b/);
    expect(gateOf(unknownPage, "restrictionWholeApp")).toMatchObject({
      status: "unknown",
      params: { pattern: "example\\.com" },
    });
  });

  it("leaves the restriction open when the patterns were not run on the page", () => {
    const result = diagnoseWidgetNotVisibleChecked(
      files((f) => {
        widgetConfig(f).restrictionPatterns = ["/admin/"];
      }),
      UAT_PAGE,
    );

    expect(gateOf(result, "restrictionPatterns")).toMatchObject({
      status: "unknown",
      ruleId: "WNV-10",
    });
  });

  it("finds an empty app-urls.json, which loads nothing anywhere", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        f["app-urls.json"] = [];
      }),
      UAT_PAGE,
    );

    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "WNV-01",
      cardPageId: "1496253321",
    });
    expect(result.verdict.nextCheck).toBe("readStatus");
  });

  it("names missing data, an unreachable Client and a 4.x tenant instead of concluding", () => {
    const missing = diagnoseWidgetNotVisible(
      files((f) => {
        delete f["app-urls.json"];
      }),
      UAT_PAGE,
    );
    expect(missing.verdict).toMatchObject({
      status: "no_data",
      nextCheck: "reload",
    });

    const unreachable: ClientEvidence = {
      connection: {
        ok: false,
        failure: "no_receiver",
        message: "Nothing listening.",
      },
      observedNames: [],
      files: {},
    };
    expect(diagnoseWidgetNotVisible(unreachable, UAT_PAGE).verdict.status).toBe(
      "no_data",
    );
    expect(
      diagnoseWidgetNotVisible(
        {
          connection: {
            ok: false,
            failure: "apty_files_unread",
            message: "Apty's published files were not read.",
          },
          observedNames: [],
          files: {},
        },
        UAT_PAGE,
      ).verdict.nextCheck,
    ).toBe("fixOwnRead");

    const fourX = diagnoseWidgetNotVisible(
      evidenceFrom(capture("content-4x")),
      UAT_PAGE,
    );
    expect(fourX.aptyVersion).toBe("4.x");
    expect(fourX.verdict.status).not.toBe("out_of_scope");
  });
});

/**
 * The same files with nothing that tells the player apart (K13: only a
 * file both players read), so the tenant's regex URL flags may be on, as
 * they can be on a 4.x tenant (apty-assist `feature-flag.effects.ts`,
 * Appendix A4).
 */
const as4x = (evidence: ClientEvidence): ClientEvidence => ({
  ...evidence,
  observedNames: ["app-urls.json", "app-data.json"],
});

describe("widget-not-visible with the tenant's regex URL flags (4.x)", () => {
  const files4x = (change?: (f: Record<string, Rec[] | Rec>) => void) =>
    as4x(files(change));
  const QA_PAGE = "https://qa.crm.example.com/leads/42";
  const REGEX_ONLY = "https://(uat|qa)\\.crm\\.example\\.com/";
  const PROD_OR_UAT = "https://(uat\\.)?crm\\.example\\.com/";
  const NOT_A_REGEX = "*.crm.example.com/*";

  const envGates = (result: ReturnType<typeof diagnoseWidgetNotVisible>) =>
    result.gates.filter((g) => g.id === "environment-match");
  const envCauses = (result: ReturnType<typeof diagnoseWidgetNotVisible>) =>
    result.verdict.causes.filter(
      (c) => c.ruleId === "WNV-02" || c.ruleId === "WNV-03",
    );

  const scenarios = {
    regexOnly: {
      page: QA_PAGE,
      evidence: files4x((f) => {
        (envs(f)[1] as Rec).urls = [REGEX_ONLY];
      }),
      patterns: [REGEX_ONLY, "https://crm.example.com/"],
    },
    orderFlip: {
      page: UAT_PAGE,
      evidence: files4x((f) => {
        (envs(f)[0] as Rec).urls = [PROD_OR_UAT];
      }),
      patterns: [PROD_OR_UAT, "https://uat.crm.example.com/"],
    },
    invalid: {
      page: UAT_PAGE,
      evidence: files4x((f) => {
        (envs(f)[0] as Rec).urls = [NOT_A_REGEX];
      }),
      patterns: [NOT_A_REGEX, "https://uat.crm.example.com/"],
    },
    invalidNoMatch: {
      page: "https://other.example.org/x",
      evidence: files4x((f) => {
        (envs(f)[0] as Rec).urls = ["*.crm.example.com"];
      }),
      patterns: ["*.crm.example.com", "https://uat.crm.example.com/"],
    },
  };

  it("keeps today's result when a pattern matches only as a wildcard, as regex mode falls back to it", () => {
    const result = diagnoseWidgetNotVisible(
      files4x((f) => {
        const [prod, uat] = envs(f) as [Rec, Rec];
        uat.urls = ["https://*.crm.example.com/*"];
        prod.order = 3;
        prod.urls = [NOT_A_REGEX];
      }),
      UAT_PAGE,
    );

    expect(envGates(result).map((g) => [g.reason, g.status])).toEqual([
      ["envMatch", "pass"],
      ["severalEnvMatch", "info"],
    ]);
  });

  it("leaves the environment open, with no WNV-02 cause, when only a regex reading matches the page", () => {
    const { evidence, page } = scenarios.regexOnly;
    const result = diagnoseWidgetNotVisible(evidence, page);

    expect(envGates(result)).toEqual([
      expect.objectContaining({
        status: "unknown",
        ruleId: "WNV-08",
        reason: "envRegexOnly",
        params: { env: "UAT (order 2)" },
        cardPageId: "1496253321",
      }),
    ]);
    expect(envGates(result)[0]?.detail).toBe(
      "No environment matches this page with the regex URL flags off, so nothing from Apty loads here; with them on, UAT (order 2) matches it as a regular expression. Whether the flags are on is not in the files.",
    );
    expect(envCauses(result)).toEqual([]);
    expect(result.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "askRegexFlag",
    });
  });

  it("names both environments when a lower-order one wins only as a regex", () => {
    const { evidence, page } = scenarios.orderFlip;
    const result = diagnoseWidgetNotVisible(evidence, page);

    expect(envGates(result)).toEqual([
      expect.objectContaining({
        status: "unknown",
        reason: "envRegexFlip",
        params: { flagsOff: "UAT (order 2)", flagsOn: "Production (order 1)" },
      }),
    ]);
    expect(envGates(result)[0]?.evidence).toEqual([
      "regex URL flags off: first match by order: UAT (order 2)",
      "regex URL flags on: first match by order: Production (order 1)",
    ]);
    expect(result.verdict.nextCheck).toBe("askRegexFlag");
  });

  it("says regex mode would not load the widget when a pattern met first is not a valid regex, without throwing", () => {
    const { evidence, page } = scenarios.invalid;
    const result = diagnoseWidgetNotVisible(evidence, page);

    expect(envGates(result)).toEqual([
      expect.objectContaining({
        status: "unknown",
        reason: "envRegexInvalid",
        params: {
          env: "Production (order 1)",
          flagsOff: "Production (order 1)",
        },
      }),
    ]);
    expect(envGates(result)[0]?.detail).toContain(
      "the widget does not load for this application; with them off, this page gets Production (order 1).",
    );

    const noMatch = diagnoseWidgetNotVisible(
      scenarios.invalidNoMatch.evidence,
      scenarios.invalidNoMatch.page,
    );
    expect(envGates(noMatch)).toEqual([
      expect.objectContaining({
        reason: "envRegexInvalidNoMatch",
        params: { env: "Production (order 1)" },
      }),
    ]);
    expect(envCauses(noMatch)).toEqual([]);
    expect(noMatch.verdict.nextCheck).toBe("askRegexFlag");
  });

  it("puts no URL and no pattern in the result or the transcript", () => {
    for (const [name, { evidence, page, patterns }] of Object.entries(
      scenarios,
    )) {
      const result = diagnoseWidgetNotVisible(evidence, page);
      expect(
        envGates(result).some((g) => g.ruleId === "WNV-08"),
        name,
      ).toBe(true);

      const shown = [JSON.stringify(result), transcriptOf(result)];
      for (const text of shown) {
        expect(text, name).not.toContain(page);
        expect(text, name).not.toContain(new URL(page).host);
        expect(text, name).not.toMatch(/https?:|example\.(com|org)|\\\./);
        for (const pattern of patterns) {
          expect(text, name).not.toContain(pattern);
        }
      }
    }
  });
});

describe("widget-not-visible on 5.x, whose player never turns the regex URL flags on", () => {
  const QA_PAGE = "https://qa.crm.example.com/leads/42";
  const REGEX_ONLY = "https://(uat|qa)\\.crm\\.example\\.com/";
  const PROD_OR_UAT = "https://(uat\\.)?crm\\.example\\.com/";
  const NOT_A_REGEX = "*.crm.example.com/*";
  const envGates = (result: ReturnType<typeof diagnoseWidgetNotVisible>) =>
    result.gates.filter((g) => g.id === "environment-match");

  it("decides with wildcard matching alone (apty-dap cdn.service.ts:955-957 returns DEFAULT_FEATURE_FLAGS)", () => {
    const regexOnly = diagnoseWidgetNotVisible(
      files((f) => {
        (envs(f)[1] as Rec).urls = [REGEX_ONLY];
      }),
      QA_PAGE,
    );
    const orderFlip = diagnoseWidgetNotVisible(
      files((f) => {
        (envs(f)[0] as Rec).urls = [PROD_OR_UAT];
      }),
      UAT_PAGE,
    );
    const invalid = diagnoseWidgetNotVisible(
      files((f) => {
        (envs(f)[0] as Rec).urls = [NOT_A_REGEX];
      }),
      UAT_PAGE,
    );

    expect(envGates(regexOnly).map((g) => [g.ruleId, g.reason])).toEqual([
      ["WNV-02", "noEnvMatch"],
    ]);
    expect(envGates(orderFlip).map((g) => [g.ruleId, g.reason])).toEqual([
      ["WNV-02", "envMatch"],
    ]);
    expect(envGates(orderFlip)[0]?.params).toMatchObject({ env: "UAT" });
    expect(envGates(invalid)[0]).toMatchObject({
      ruleId: "WNV-02",
      status: "pass",
      params: { env: "Production" },
    });
    for (const result of [regexOnly, orderFlip, invalid]) {
      expect(result.gates.map((g) => g.ruleId)).not.toContain("WNV-08");
      expect(result.verdict.nextCheck).not.toBe("askRegexFlag");
    }
  });

  it("treats files read from Apty's content CDN as 5.x, whatever was observed", () => {
    const evidence = {
      ...as4x(
        files((f) => {
          (envs(f)[1] as Rec).urls = [REGEX_ONLY];
        }),
      ),
      fromCdn: true,
    };

    const result = diagnoseWidgetNotVisible(evidence, QA_PAGE);

    expect(result.gates.map((g) => g.ruleId)).not.toContain("WNV-08");
    expect(result.verdict.causes[0]?.ruleId).toBe("WNV-02");
  });

  it("keeps WNV-08 when the files do not tell which player read them", () => {
    const result = diagnoseWidgetNotVisible(
      {
        ...files((f) => {
          (envs(f)[1] as Rec).urls = [REGEX_ONLY];
        }),
        observedNames: [],
      },
      QA_PAGE,
    );

    expect(envGates(result)[0]).toMatchObject({
      ruleId: "WNV-08",
      reason: "envRegexOnly",
    });
  });

  it("leaves the environment open when the worker could not finish a pattern in time", () => {
    const slow = {
      ...files((f) => {
        (envs(f)[1] as Rec).urls = ["(a+)+$"];
      }),
      observedNames: [],
    };
    const result = diagnoseWidgetNotVisibleChecked(
      {
        ...slow,
        regex: { pageUrl: QA_PAGE, outcomes: { "(a+)+$": "timeout" } },
      },
      QA_PAGE,
    );
    expect(envGates(result)[0]).toMatchObject({
      ruleId: "WNV-08",
      reason: "envRegexUnchecked",
      detail: expect.stringContaining("took too long to evaluate"),
    });
  });
});

describe("widget display per environment (WNV-07, AUDIT-CORRECTIONS A6 and F1)", () => {
  const PER_ENV = "5.2.4";
  const appEnvs = (f: Record<string, Rec[] | Rec>) =>
    (f["app-data.json"] as Rec).environments as Rec[];
  const uatDisplay = (f: Record<string, Rec[] | Rec>) =>
    (appEnvs(f)[1] as Rec).widgetDisplayConfig as Rec;
  const audience = (result: ReturnType<typeof diagnoseWidgetNotVisible>) =>
    result.gates.filter((g) => g.id === "widget-audience");

  it("hides the widget from 5.2.4 when the environment has no display setting, whatever the application-level one says", () => {
    for (const change of [
      (f: Record<string, Rec[] | Rec>) => {
        delete (appEnvs(f)[1] as Rec).widgetDisplayConfig;
      },
      (f: Record<string, Rec[] | Rec>) => {
        (appEnvs(f)[1] as Rec).widgetDisplayConfig = null;
      },
      (f: Record<string, Rec[] | Rec>) => {
        (f["app-data.json"] as Rec).environments = [appEnvs(f)[0]];
      },
    ]) {
      const result = diagnoseWidgetNotVisible(
        files((f) => {
          change(f);
          widgetConfig(f).display = "All";
        }, PER_ENV),
        UAT_PAGE,
      );
      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "WNV-07",
        params: { variant: "envNoSetting", env: "UAT" },
      });
      expect(gateOf(result, "widgetEnvNoSetting")?.status).toBe("fail");
    }
  });

  it("no longer lets the application-level setting decide on 5.2.4 and later", () => {
    const appAllEnvNone = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "All";
        uatDisplay(f).display = "None";
      }, PER_ENV),
      UAT_PAGE,
    );
    expect(appAllEnvNone.verdict.causes[0]?.params).toMatchObject({
      variant: "envDisplayNone",
      env: "UAT",
      display: "None",
    });
    expect(gateOf(appAllEnvNone, "widgetAppLevelIgnored")?.status).toBe("info");

    const appNoneEnvAll = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "None";
        uatDisplay(f).display = "All";
      }, PER_ENV),
      UAT_PAGE,
    );
    expect(gateOf(appNoneEnvAll, "widgetForAll")?.status).toBe("pass");
    expect(appNoneEnvAll.verdict.causes).toEqual([]);
  });

  it("ignores the other-users option from 5.2.4: segments that can never be active hide the widget", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).enabledForOtherUser = true;
        segment(f, "Sales team").isActive = false;
        segment(f, "New hires").isActive = false;
      }, PER_ENV),
      UAT_PAGE,
    );
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "WNV-07",
      params: { variant: "envNoActiveSegment", env: "UAT" },
    });
    expect(gateOf(result, "widgetOtherUsers")).toBeUndefined();
  });

  it("names an environment set to specific segments with none chosen, and leaves usable segments to the browser", () => {
    const none = diagnoseWidgetNotVisible(
      files((f) => {
        uatDisplay(f).selectedSegments = [];
      }, PER_ENV),
      UAT_PAGE,
    );
    expect(none.verdict.causes[0]?.params).toMatchObject({
      variant: "envNoneChosen",
      env: "UAT",
    });

    const usable = diagnoseWidgetNotVisible(
      files(undefined, PER_ENV),
      UAT_PAGE,
    );
    expect(gateOf(usable, "widgetLimited")?.status).toBe("unknown");
    expect(usable.verdict.causes).toEqual([]);
  });

  it("reads the environment the content files were read for when no page is open", () => {
    const evidence = files((f) => {
      uatDisplay(f).display = "None";
    }, PER_ENV);
    const result = diagnoseWidgetNotVisible({
      ...evidence,
      envId: "env-0e000000-0000-7000-8000-000000000002",
    });
    expect(result.verdict.causes[0]?.params).toMatchObject({
      variant: "envDisplayNone",
      env: "UAT",
    });
  });

  it("keeps the application-level rule before 5.2.4, says it follows Production's setting, and spots a mirror not yet run", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "All";
        uatDisplay(f).display = "None";
      }, BEFORE_PER_ENV),
      UAT_PAGE,
    );
    expect(gateOf(result, "widgetForAll")?.status).toBe("pass");
    expect(gateOf(result, "widgetFollowsProduction")).toMatchObject({
      status: "info",
      params: { env: "UAT" },
    });
    expect(gateOf(result, "widgetMirrorPending")).toMatchObject({
      status: "info",
      params: { app: "All", production: "Specific" },
    });

    const onProduction = diagnoseWidgetNotVisible(
      files(undefined, BEFORE_PER_ENV),
      PROD_PAGE,
    );
    expect(gateOf(onProduction, "widgetFollowsProduction")).toBeUndefined();
    expect(gateOf(onProduction, "widgetMirrorPending")).toBeUndefined();
  });

  it("hides the widget before 5.2.4 when the application-level display is None (it used to pass)", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "None";
      }, BEFORE_PER_ENV),
      UAT_PAGE,
    );
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "WNV-07",
      params: { variant: "displayNone", display: "None" },
    });
  });

  it("decides without the player's version when both rules agree", () => {
    const pass = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "All";
        uatDisplay(f).display = "All";
      }),
      UAT_PAGE,
    );
    expect(audience(pass).map((g) => g.reason)).toEqual(["widgetForAll"]);
    expect(pass.verdict.nextCheck).not.toBe("askPlayerVersion");

    const fail = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "None";
        uatDisplay(f).display = "None";
      }),
      UAT_PAGE,
    );
    expect(fail.verdict.causes[0]?.params).toMatchObject({
      variant: "envDisplayNone",
    });
    expect(fail.verdict.causes[0]?.evidence).toContain(
      "players before 5.2.4: The widget is turned off (display None): nobody sees it.",
    );
  });

  it("leaves the audience open, naming both rules, when they disagree and the version is unknown", () => {
    const result = diagnoseWidgetNotVisible(
      files((f) => {
        widgetConfig(f).display = "All";
        uatDisplay(f).display = "None";
      }),
      UAT_PAGE,
    );
    expect(result.verdict.causes).toEqual([]);
    const gated = gateOf(result, "widgetDisplayVersionGated");
    expect(gated).toMatchObject({
      status: "unknown",
      params: { now: "fail", before: "pass" },
    });
    expect(gated?.evidence).toEqual(
      expect.arrayContaining([
        "app-data.json: environment UAT.widgetDisplayConfig.display = None",
        "app-data.json: widgetConfig.display = All",
      ]),
    );
    expect(result.verdict.nextCheck).toBe("askPlayerVersion");
  });
});

describe("widget-not-visible with all three IDs given (WP15)", () => {
  it("reads no app-urls.json and matches no address, and still decides the widget's audience for the given environment", () => {
    const evidence = files();
    delete evidence.files["app-urls.json"];
    const result = diagnoseWidgetNotVisible(
      {
        ...evidence,
        idsGiven: {
          applicationId: "0a000000-0000-7000-8000-000000000001",
          environmentId: "0e000000-0000-7000-8000-000000000002",
        },
      },
      UAT_PAGE,
    );

    expect(result.gates.map((g) => g.ruleId)).not.toContain("WNV-00");
    expect(result.gates.map((g) => g.ruleId)).not.toContain("WNV-02");
    expect(gateOf(result, "widgetLimited")?.detail).toBe(
      "The widget is shown only to the segments Sales team, New hires; the user must be in one of them.",
    );
  });
});

describe("a tenant with nothing published", () => {
  const without = (httpStatus: number) => {
    const evidence = files();
    return diagnoseWidgetNotVisible(
      {
        ...evidence,
        files: {
          ...evidence.files,
          "app-urls.json": {
            name: "app-urls.json",
            status: "http_error",
            httpStatus,
          },
        },
      } as ClientEvidence,
      PROD_PAGE,
    );
  };

  it("is the cause when app-urls.json is not there", () => {
    expect(without(404).verdict).toMatchObject({
      status: "cause_found",
      causes: [{ ruleId: "WNV-00" }],
    });
  });

  it("is not claimed when the file was refused or the server failed", () => {
    for (const status of [403, 500]) {
      expect(without(status).verdict.causes).toEqual([]);
    }
  });
});
