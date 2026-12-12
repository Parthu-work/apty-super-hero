import { describe, expect, it } from "vitest";
import type { RegexOutcome, RegexOutcomes } from "../regex.js";
import {
  adapter4x,
  environmentOrder4x,
  fileTimestamp4x,
  localMidnight4x,
  regexPatterns4x,
} from "./v4.js";

const NOW = Date.UTC(2026, 10, 28, 15, 30);
const PAGE = "https://crm.example.com/leads/42";

const app = (environments: Record<string, unknown>, id = 7) => ({
  id,
  environments,
});

describe("4.x environment matching (injected.helpers.ts:18-49, app.helper.ts:81-88)", () => {
  it("sorts environment keys as strings, so 10 comes before 2", () => {
    expect(environmentOrder4x({ 1: {}, 2: {}, 10: {} })).toEqual([1, 10, 2]);
    expect(
      adapter4x.matchEnvironment(
        [
          app({
            1: { url: "https://other.example.com/*" },
            2: { url: "https://crm.example.com/*" },
            10: { url: "https://crm.example.com/leads/*" },
          }),
        ],
        PAGE,
        false,
      ),
    ).toEqual({
      ok: true,
      applicationId: "7",
      environmentId: "10",
      how: "wildcard",
    });
  });

  it("matches a wildcard anywhere in the URL, applications in file order", () => {
    const apps = [
      app({ 1: { url: "crm.example.com/leads" } }, 3),
      app({ 1: { url: "https://crm.example.com/*" } }, 4),
    ];
    expect(adapter4x.matchEnvironment(apps, PAGE, false)).toMatchObject({
      applicationId: "3",
    });
    expect(
      adapter4x.matchEnvironment(apps, "https://elsewhere.example/", false),
    ).toEqual({ ok: false, reason: "no_match" });
  });

  it("carries a self-hosted environment's own content host", () => {
    expect(
      adapter4x.matchEnvironment(
        [
          app({
            1: {
              url: "https://crm.example.com/*",
              hostedContentUrl: "https://apty.customer.example",
            },
          }),
        ],
        PAGE,
        false,
      ),
    ).toMatchObject({ hostedContentUrl: "https://apty.customer.example" });
  });

  it('reads the regex flag as the player does: any truthy status, "false" included', () => {
    expect(adapter4x.regexFlag({ regExpUrl: { status: true } })).toBe(true);
    expect(adapter4x.regexFlag({ regExpUrl: { status: "false" } })).toBe(true);
    expect(adapter4x.regexFlag({ regExpUrl: { status: false } })).toBe(false);
    expect(adapter4x.regexFlag({})).toBe(false);
    expect(adapter4x.regexFlag(undefined)).toBe(false);
  });
});

describe("4.x timestamps (content-config.helper.ts:5-29, main.bootstrap.ts:133-178)", () => {
  const tenant = {
    latest: 100,
    "feature-flag.json": 5,
    "tenant-config.json": 0,
  };
  const application = {
    latest: 300,
    "app-data.json": 30,
    "env-1": { "flow.json": 31 },
    "env-2": {},
  };
  const at = (
    file: string,
    scope: "tenant" | "application" | "environment" | "user",
    environmentId?: string,
  ) =>
    adapter4x.timestamp({
      file,
      scope,
      applicationId: "7",
      ...(environmentId ? { environmentId } : {}),
      configs: { tenant, application },
      now: NOW,
    });

  it("takes the environment's entry, else the merged latest (the larger of tenant and application), else now", () => {
    expect(at("flow.json", "environment", "1")).toBe("31");
    expect(at("flow.json", "environment", "2")).toBe("300");
    expect(at("segments.json", "application")).toBe("300");
  });

  it("stamps app-data.json from the tenant content-config alone, as getPublishedPlayerConfig does", () => {
    expect(at("app-data.json", "application")).toBe("100");
    expect(
      adapter4x.timestamp({
        file: "app-data.json",
        scope: "application",
        applicationId: "7",
        configs: {
          tenant: { latest: 100, "app-7": { "app-data.json": 40 } },
          application,
        },
        now: NOW,
      }),
    ).toBe("40");
  });

  it("stamps tenant files read before the application from the tenant content-config alone", () => {
    expect(at("feature-flag.json", "tenant")).toBe("5");
    expect(at("properties.json", "tenant")).toBe("100");
    expect(at("tenant-config.json", "tenant")).toBe("300");
  });

  it("uses an ISO date for app-urls.json, local midnight for most-used content, now for the user file and content-configs", () => {
    expect(at("app-urls.json", "tenant")).toBe(new Date(NOW).toISOString());
    const d = new Date(NOW);
    expect(at("most-used-content.json", "environment", "1")).toBe(
      String(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()),
    );
    expect(at("users/{userId}.json", "user")).toBe(String(NOW));
    expect(at("content-config.json", "tenant")).toBe(String(NOW));
    expect(at("content-config.json", "application")).toBe(String(NOW));
  });

  it("falls through 0 and missing values with ||, as the player does", () => {
    expect(fileTimestamp4x({ "x.json": 0, latest: 0 }, "x.json", NOW)).toBe(
      String(NOW),
    );
    expect(fileTimestamp4x(undefined, "x.json", NOW)).toBe(String(NOW));
    expect(
      adapter4x.timestamp({
        file: "flow.json",
        scope: "environment",
        applicationId: "7",
        environmentId: "1",
        configs: {},
        now: NOW,
      }),
    ).toBe(String(NOW));
  });

  it("appends the empty token to every content GET", () => {
    expect(adapter4x.urlSuffix("31")).toBe("?timestamp=31&token=");
  });
});

describe("which 4.x stamps read the content-configs", () => {
  it("asks for none for app-urls.json, most-used content, the user file and the content-configs themselves", () => {
    expect(adapter4x.stampReadsConfigs("app-urls.json", "tenant")).toBe(false);
    expect(
      adapter4x.stampReadsConfigs("most-used-content.json", "environment"),
    ).toBe(false);
    expect(adapter4x.stampReadsConfigs("users/{userId}.json", "user")).toBe(
      false,
    );
    expect(
      adapter4x.stampReadsConfigs("content-config.json", "application"),
    ).toBe(false);
    expect(adapter4x.stampReadsConfigs("flow.json", "environment")).toBe(true);
    expect(adapter4x.stampReadsConfigs("feature-flag.json", "tenant")).toBe(
      true,
    );
  });
});

describe("4.x timestamps, review cases", () => {
  it("takes the larger latest whichever side holds it, and the tenant's when there is no application content-config", () => {
    const stamp = (tenant: unknown, application: unknown) =>
      adapter4x.timestamp({
        file: "tooltip.json",
        scope: "environment",
        applicationId: "7",
        environmentId: "1",
        configs: { tenant, application },
        now: NOW,
      });
    expect(stamp({ latest: 500 }, { latest: 300 })).toBe("500");
    expect(stamp({ latest: 100 }, { latest: 300 })).toBe("300");
    expect(stamp({ latest: 500 }, undefined)).toBe("500");
  });
});

describe("4.x patterns with the regex URL flag on (never run as RegExps)", () => {
  it("picks no environment and says so, and reads wildcards when the flag is off", () => {
    const apps = [
      app({ 1: { url: "^https://crm\\.example\\.com/leads/\\d+$" } }, 3),
      app({ 1: { url: "https://crm.example.com/*" } }, 4),
    ];
    expect(adapter4x.matchEnvironment(apps, PAGE, true)).toEqual({
      ok: false,
      reason: "regex_unchecked",
    });
    expect(adapter4x.matchEnvironment(apps, PAGE, false)).toMatchObject({
      ok: true,
      applicationId: "4",
      how: "wildcard",
    });
  });

  it("names where a pattern does not compile, without running any pattern", () => {
    const apps = [
      app({ 1: { url: "https://crm.example.com/(" } }, 3),
      app({ 1: { url: "^(a+)+$" } }, 4),
    ];
    const started = performance.now();
    expect(
      adapter4x.matchEnvironment(
        apps,
        `https://x.example/${"a".repeat(40)}!`,
        true,
      ),
    ).toEqual({
      ok: false,
      reason: "regex_unchecked",
      at: { applicationId: "3", environmentId: "1" },
    });
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe("4.x matching with the regex flag on and the worker's outcomes", () => {
  const apps = [
    {
      id: 7,
      environments: {
        1: { url: "^https://crm\\.example\\.com/leads" },
        2: { url: "https://uat.crm.example.com/*" },
      },
    },
    { id: 8, environments: { 1: { url: "(a+)+$" } } },
  ];
  const outcomes =
    (map: Record<string, RegexOutcome>): RegexOutcomes =>
    (pattern) =>
      map[pattern];
  const match = (page: string, map: Record<string, RegexOutcome>) =>
    adapter4x.matchEnvironment(apps, page, true, outcomes(map));

  it("takes a RegExp match, as the player tests the RegExp before the wildcard", () => {
    expect(
      match("https://crm.example.com/leads/42", {
        "^https://crm\\.example\\.com/leads": "match",
      }),
    ).toMatchObject({
      ok: true,
      applicationId: "7",
      environmentId: "1",
      how: "regex",
    });
  });

  it("falls back to the wildcard of the same environment when its RegExp does not match", () => {
    expect(
      match("https://uat.crm.example.com/x", {
        "^https://crm\\.example\\.com/leads": "no_match",
        "https://uat.crm.example.com/*": "no_match",
      }),
    ).toMatchObject({ ok: true, environmentId: "2", how: "wildcard" });
  });

  it("stops at an invalid pattern, as the player's loop does, and names where", () => {
    expect(
      match("https://other.example.com/", {
        "^https://crm\\.example\\.com/leads": "no_match",
        "https://uat.crm.example.com/*": "no_match",
        "(a+)+$": "invalid",
      }),
    ).toEqual({
      ok: false,
      reason: "invalid_regex",
      at: { applicationId: "8", environmentId: "1" },
    });
  });

  it("asks for the IDs at a pattern that took too long, or that no worker could run", () => {
    for (const why of ["timeout", "unavailable"] as const) {
      expect(
        match("https://other.example.com/", {
          "^https://crm\\.example\\.com/leads": "no_match",
          "https://uat.crm.example.com/*": "no_match",
          "(a+)+$": why,
        }),
      ).toEqual({
        ok: false,
        reason: "regex_unchecked",
        regexWhy: why,
        at: { applicationId: "8", environmentId: "1" },
      });
    }
  });

  it("lists the patterns in the order the player tests them", () => {
    expect(regexPatterns4x(apps)).toEqual([
      "^https://crm\\.example\\.com/leads",
      "https://uat.crm.example.com/*",
      "(a+)+$",
    ]);
  });
});

describe("localMidnight4x (the 4.x most-used-content stamp)", () => {
  const at = (iso: string, zone: string) =>
    new Date(localMidnight4x(Date.parse(iso), zone)).toISOString();

  it("is the start of the day the clock shows in the zone, not the UTC day", () => {
    expect(at("2026-12-04T09:00:00Z", "Asia/Kolkata")).toBe(
      "2026-12-03T18:30:00.000Z",
    );
    expect(at("2026-12-04T09:00:00Z", "Pacific/Kiritimati")).toBe(
      "2026-12-03T10:00:00.000Z",
    );
    expect(at("2026-12-04T09:00:00Z", "America/Los_Angeles")).toBe(
      "2026-12-04T08:00:00.000Z",
    );
  });

  it("takes the offset in force at midnight on a day the clocks change later", () => {
    expect(at("2026-03-08T20:00:00Z", "America/Los_Angeles")).toBe(
      "2026-03-08T08:00:00.000Z",
    );
    expect(at("2026-11-01T20:00:00Z", "America/Los_Angeles")).toBe(
      "2026-11-01T07:00:00.000Z",
    );
  });

  it("starts a day whose midnight is skipped at its first hour, as Date does", () => {
    expect(at("2026-09-06T12:00:00Z", "America/Santiago")).toBe(
      "2026-09-06T04:00:00.000Z",
    );
    expect(at("2026-04-05T12:00:00Z", "America/Santiago")).toBe(
      "2026-04-05T04:00:00.000Z",
    );
  });

  it("uses the runtime's own zone when none is named", () => {
    const d = new Date(NOW);
    expect(localMidnight4x(NOW)).toBe(
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(),
    );
  });
});
