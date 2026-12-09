import { describe, expect, it } from "vitest";
import { adapter5x, snippetMatch5x } from "./v5.js";

const NOW = 1_000;
const APP = "0a000000-0000-7000-8000-000000000001";
const PROD = "0e000000-0000-7000-8000-000000000001";
const UAT = "0e000000-0000-7000-8000-000000000002";

describe("5.x environment matching (active-application.helpers.ts)", () => {
  const appUrls = [
    {
      id: APP,
      environments: [
        { id: UAT, order: 2, urls: ["crm.example.com/*"] },
        { id: PROD, order: 1, urls: ["https://crm.example.com/*"] },
      ],
    },
  ];

  it("takes the first environment by order when several match, the wildcard anywhere in the URL", () => {
    expect(
      adapter5x.matchEnvironment(appUrls, "https://crm.example.com/x", false),
    ).toEqual({
      ok: true,
      applicationId: APP,
      environmentId: PROD,
      how: "wildcard",
    });
  });

  it("never reads a pattern as a regular expression: the flag is always off", () => {
    expect(adapter5x.regexFlag({ regExpUrl: { status: true } })).toBe(false);
    expect(
      adapter5x.matchEnvironment(
        [
          {
            id: APP,
            environments: [{ id: PROD, order: 1, urls: ["^https://crm"] }],
          },
        ],
        "https://crm.example.com/",
        true,
      ),
    ).toEqual({ ok: false, reason: "no_match" });
  });
});

describe("5.x timestamps (file-timestamp.ts:4-27)", () => {
  const configs = {
    tenant: {
      payload: {
        latest: 10,
        "app-urls.json": 11,
        [`app-${APP}`]: {
          latest: 20,
          "app-data.json": 21,
          [`env-${UAT}`]: { latest: 30, "workflow.json": 31 },
        },
      },
    },
  };
  const at = (
    file: string,
    scope: "tenant" | "application" | "environment" | "user",
    environmentId = UAT,
  ) =>
    adapter5x.timestamp({
      file,
      scope,
      applicationId: APP,
      environmentId,
      configs,
      now: NOW,
    });

  it("takes the file's number, else the nearest latest on the way", () => {
    expect(at("app-urls.json", "tenant")).toBe("11");
    expect(at("app-data.json", "application")).toBe("21");
    expect(at("workflow.json", "environment")).toBe("31");
    expect(at("tooltip.json", "environment")).toBe("30");
    expect(at("tooltip.json", "environment", PROD)).toBe("20");
  });

  it("asks for content-config.json and the user file with now", () => {
    expect(at("content-config.json", "tenant")).toBe(String(NOW));
    expect(at("users/{userId}.json", "user")).toBe(String(NOW));
  });

  it("merges payload deeply, the top-level keys winning (lodash merge)", () => {
    const stamp = (tenant: unknown) =>
      adapter5x.timestamp({
        file: "workflow.json",
        scope: "environment",
        applicationId: APP,
        environmentId: UAT,
        configs: { tenant },
        now: NOW,
      });
    const payload = {
      [`app-${APP}`]: {
        latest: 20,
        [`env-${UAT}`]: { latest: 30, "workflow.json": 31 },
      },
    };
    expect(
      stamp({ payload, [`app-${APP}`]: { [`env-${UAT}`]: { latest: 40 } } }),
    ).toBe("31");
    expect(
      stamp({
        payload,
        [`app-${APP}`]: { [`env-${UAT}`]: { "workflow.json": 41 } },
      }),
    ).toBe("41");
  });

  it("puts only the timestamp in the query", () => {
    expect(adapter5x.urlSuffix("31")).toBe("?timestamp=31");
  });
});

describe("the 5.x Injected snippet's own match (widget-snippet.service.ts:32-42)", () => {
  const PAGE = "https://crm.example.com/x";

  it("takes the first URL match in file order, not by order, with its client version", () => {
    const appUrls = [
      {
        id: APP,
        environments: [
          {
            id: UAT,
            order: 2,
            urls: ["crm.example.com"],
            clientVersion: "5.2.1",
          },
          {
            id: PROD,
            order: 1,
            urls: ["crm.example.com"],
            clientVersion: "5.4.0",
          },
        ],
      },
    ];
    expect(snippetMatch5x(appUrls, PAGE)).toEqual({
      ok: true,
      applicationId: APP,
      environmentId: UAT,
      clientVersion: "5.2.1",
    });
  });

  it("stops at a first match with no client version, though a later one has one", () => {
    const appUrls = [
      {
        id: APP,
        environments: [
          { id: UAT, urls: ["crm.example.com"], clientVersion: null },
          { id: PROD, urls: ["crm.example.com"], clientVersion: "5.4.0" },
        ],
      },
    ];
    expect(snippetMatch5x(appUrls, PAGE)).toEqual({
      ok: false,
      reason: "no_client_version",
      at: { applicationId: APP, environmentId: UAT },
    });
    expect(snippetMatch5x(appUrls, "https://other.example/")).toEqual({
      ok: false,
      reason: "no_match",
    });
  });
});
