import { describe, expect, it } from "vitest";
import { adapter4x, environmentOrder4x, fileTimestamp4x } from "./v4.js";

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

  it("tries the raw RegExp too only when the flag is on", () => {
    const apps = [
      app({ 1: { url: "^https://crm\\.example\\.com/leads/\\d+$" } }),
    ];
    expect(adapter4x.matchEnvironment(apps, PAGE, false)).toEqual({
      ok: false,
      reason: "no_match",
    });
    expect(adapter4x.matchEnvironment(apps, PAGE, true)).toMatchObject({
      ok: true,
      how: "regex",
    });
  });

  it("aborts every application on one invalid RegExp when the flag is on, and skips it when off", () => {
    const apps = [
      app({ 1: { url: "https://crm.example.com/(" } }, 3),
      app({ 1: { url: "https://crm.example.com/*" } }, 4),
    ];
    expect(adapter4x.matchEnvironment(apps, PAGE, true)).toEqual({
      ok: false,
      reason: "invalid_regex",
      at: { applicationId: "3", environmentId: "1" },
    });
    expect(adapter4x.matchEnvironment(apps, PAGE, false)).toMatchObject({
      ok: true,
      applicationId: "4",
    });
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
    expect(at("app-data.json", "application")).toBe("30");
    expect(at("segments.json", "application")).toBe("300");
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

describe("4.x patterns run as raw RegExps in the Agent's context", () => {
  it("reads a long or nested-quantifier pattern as a wildcard only", () => {
    const evil = [app({ 1: { url: "^(a+)+$" } })];
    const page = `https://x.example/${"a".repeat(30)}!`;
    const started = performance.now();
    expect(adapter4x.matchEnvironment(evil, page, true)).toEqual({
      ok: false,
      reason: "no_match",
    });
    expect(performance.now() - started).toBeLessThan(50);
    for (const shape of [
      "^(a|aa)+$",
      "^((a+))+$",
      "^(\\w+\\s?)*$",
      "^(a)\\1+$",
    ]) {
      expect(
        adapter4x.matchEnvironment([app({ 1: { url: shape } })], page, true),
      ).toEqual({ ok: false, reason: "no_match" });
    }
    const long = [
      app({ 1: { url: `^https://crm\\.example\\.com/${"x?".repeat(1100)}` } }),
    ];
    expect(adapter4x.matchEnvironment(long, PAGE, true)).toEqual({
      ok: false,
      reason: "no_match",
    });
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
