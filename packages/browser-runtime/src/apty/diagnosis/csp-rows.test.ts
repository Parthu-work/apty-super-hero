import { describe, expect, it } from "vitest";
import type { PageCsp } from "../probes/page-csp";
import { csp5xFindings, trustedTypes4xFinding } from "./csp-rows";

const PAGE = "https://app.customer.test/home";
const BASE = "https://content.apty.ai/assets/5.4.1/widget/widget-injected";
const URLS = {
  contentURL: "https://content.apty.ai",
  tenantId: "t-1",
  widgetScript: `${BASE}/widget-script.js`,
  iframeLocalStorageURL: `${BASE}/iframe-local-storage/index.html`,
  storageURL: "https://storage.apty.ai",
  eventGatewayURL: "https://events.apty.ai",
  aiBackendURL: "https://ai.apty.ai",
  fontsURL: "https://fonts.apty.ai",
};

const csp = (...policies: string[]): PageCsp => ({
  policies,
  headerRead: true,
});

const injected = (policy: PageCsp | undefined, extra = {}) =>
  csp5xFindings({
    url: PAGE,
    mode: "injected",
    injectedUrls: URLS,
    aiAssistant: true,
    ...(policy ? { csp: policy } : {}),
    ...extra,
  });

const byRule = (rows: ReturnType<typeof csp5xFindings>, ruleId: string) =>
  rows.filter((r) => r.ruleId === ruleId);

describe("csp5xFindings: the 5.x injected player against the page CSP", () => {
  it("passes every directive under a policy that allows the Apty hosts, inline styles and no Trusted Types", () => {
    const rows = injected(
      csp(
        "default-src 'self'; script-src 'self' https://content.apty.ai; connect-src 'self' *.apty.ai; frame-src https://content.apty.ai; style-src 'self' 'unsafe-inline'; font-src https://fonts.apty.ai",
      ),
    );
    expect(rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["LD5-CSP-01", "pass"],
      ["LD5-CSP-02", "pass"],
      ["LD5-CSP-03", "pass"],
      ["LD5-CSP-04", "pass"],
      ["LD5-CSP-06", "pass"],
      ["LD5-CSP-05", "pass"],
    ]);
    expect(rows.every((r) => r.condition?.startsWith("CSP-5x-"))).toBe(true);
    expect(byRule(rows, "LD5-CSP-02")[0]?.label).toContain(
      "content.apty.ai, storage.apty.ai, events.apty.ai, ai.apty.ai",
    );
  });

  it("fails each directive default-src 'self' falls back to, naming the directive, the host and the fix", () => {
    const rows = injected(csp("default-src 'self'"));
    const script = byRule(rows, "LD5-CSP-01")[0];
    expect(script).toMatchObject({
      status: "fail",
      label:
        "The page CSP blocks the injected player's scripts from content.apty.ai (default-src)",
      evidence: ["page CSP: default-src does not allow content.apty.ai"],
    });
    expect(script?.fix).toContain(
      "Add https://content.apty.ai to the page's script-src",
    );
    const connect = byRule(rows, "LD5-CSP-02");
    expect(connect.map((r) => [r.subject, r.status])).toEqual([
      ["connect-src:contentURL", "unknown"],
      ["connect-src:storageURL", "fail"],
      ["connect-src:eventGatewayURL", "fail"],
      ["connect-src:aiBackendURL", "fail"],
    ]);
    expect(connect[0]?.reason).toContain(
      "sets it only after it fetched app-urls.json from this host",
    );
    expect(connect[1]?.fix).toBe(
      "Add https://storage.apty.ai to the page's connect-src, then reload.",
    );
    expect(connect[1]?.reason).toContain("finished content shows again");
    expect(byRule(rows, "LD5-CSP-03")[0]).toMatchObject({
      status: "fail",
      condition: "CSP-5x-03",
      label: expect.stringContaining("storage frame from content.apty.ai"),
      reason: expect.stringContaining("Could not reach local storage IFrame"),
    });
    expect(byRule(rows, "LD5-CSP-06")[0]).toMatchObject({
      status: "info",
      label: expect.stringContaining("fonts.apty.ai (default-src)"),
      fix: "Add https://fonts.apty.ai to the page's font-src, then reload.",
    });
    expect(byRule(rows, "LD5-CSP-04")[0]).toMatchObject({
      status: "fail",
      label:
        "The page CSP refuses the injected player's inline styles (default-src)",
    });
    expect(byRule(rows, "LD5-CSP-05")[0]?.status).toBe("pass");
  });

  it("fails a nonce-only script policy, and passes it with 'strict-dynamic' since the snippet that adds the scripts ran", () => {
    const nonce = injected(csp("script-src 'nonce-abc123' 'self'"));
    expect(byRule(nonce, "LD5-CSP-01")[0]).toMatchObject({
      status: "fail",
      label: expect.stringContaining("(script-src)"),
    });
    const dynamic = injected(
      csp("script-src 'nonce-abc123' 'strict-dynamic' https:"),
    );
    expect(byRule(dynamic, "LD5-CSP-01")[0]?.status).toBe("pass");
  });

  it("fails only the hosts connect-src leaves out, with wildcard hosts matched on subdomains", () => {
    const rows = injected(
      csp("connect-src 'self' https://content.apty.ai *.apty.ai.evil.test"),
    );
    expect(
      byRule(rows, "LD5-CSP-02").map((r) => [r.subject, r.status]),
    ).toEqual([
      ["connect-src:storageURL", "fail"],
      ["connect-src:eventGatewayURL", "fail"],
      ["connect-src:aiBackendURL", "fail"],
    ]);
  });

  it("checks the AI host only for an application whose AI assistant is on, and doubts it when app-data.json was not read", () => {
    const policy = csp("connect-src https://content.apty.ai *.apty.ai.test");
    const subjects = (rows: ReturnType<typeof csp5xFindings>) =>
      byRule(rows, "LD5-CSP-02").map((r) => [r.subject, r.status]);
    expect(subjects(injected(policy, { aiAssistant: false }))).toEqual([
      ["connect-src:storageURL", "fail"],
      ["connect-src:eventGatewayURL", "fail"],
    ]);
    const unread = csp5xFindings({
      url: PAGE,
      mode: "injected",
      injectedUrls: URLS,
      csp: policy,
    });
    const ai = byRule(unread, "LD5-CSP-02").find(
      (r) => r.subject === "connect-src:aiBackendURL",
    );
    expect(ai).toMatchObject({
      status: "unknown",
      reason: expect.stringContaining("app-data.json was not read"),
    });
    expect(ai?.fix).toBeUndefined();
  });

  it("fails the content host when only the snippet is on the page, since its app-urls.json read is why no config was set", () => {
    const rows = csp5xFindings({
      url: PAGE,
      mode: "injected",
      injectedUrls: {
        contentURL: "https://cdn.customer.test/apty",
        tenantId: "t-1",
        fromSnippet: true,
      },
      csp: csp("connect-src 'self'; style-src 'unsafe-inline'"),
    });
    expect(rows.map((r) => [r.ruleId, r.subject, r.status])).toEqual([
      ["LD5-CSP-02", "connect-src:contentURL", "fail"],
      ["LD5-CSP-04", "style-src", "pass"],
      ["LD5-CSP-05", "trusted-types", "pass"],
    ]);
    expect(rows[0]).toMatchObject({
      label:
        "The page CSP blocks the injected player's fetches to cdn.customer.test (connect-src)",
      reason: expect.stringContaining("app-urls.json read fails"),
      fix: "Add https://cdn.customer.test to the page's connect-src, then reload.",
    });
    const allowed = csp5xFindings({
      url: PAGE,
      mode: "injected",
      injectedUrls: {
        contentURL: "https://cdn.customer.test/apty",
        tenantId: "t-1",
        fromSnippet: true,
      },
      csp: csp("connect-src https://cdn.customer.test"),
    });
    expect(byRule(allowed, "LD5-CSP-02")[0]?.status).toBe("pass");
  });

  it("checks only the content host for a self-hosted player, which sends no saves, analytics or chat", () => {
    const rows = injected(csp("connect-src https://content.apty.ai"), {
      selfHosted: true,
    });
    expect(byRule(rows, "LD5-CSP-02")).toEqual([
      expect.objectContaining({
        status: "pass",
        label:
          "The page CSP lets the injected player fetch from content.apty.ai",
      }),
    ]);
  });

  it("says unknown when a host is not named, or the header was not read and no <meta> policy forbids", () => {
    const partial = csp5xFindings({
      url: PAGE,
      mode: "injected",
      injectedUrls: { contentURL: URLS.contentURL, tenantId: "t-1" },
      aiAssistant: true,
      csp: csp("connect-src *"),
    });
    expect(byRule(partial, "LD5-CSP-01")[0]?.status).toBe("unknown");
    expect(byRule(partial, "LD5-CSP-02")).toEqual([
      expect.objectContaining({
        status: "unknown",
        label: expect.stringContaining(
          "storageURL, eventGatewayURL, aiBackendURL",
        ),
      }),
    ]);
    expect(byRule(partial, "LD5-CSP-03")[0]?.status).toBe("unknown");
    expect(byRule(partial, "LD5-CSP-06")[0]?.reason).toBe(
      "The page's player config names no fontsURL.",
    );

    const metaOnly = injected({
      policies: ["style-src 'self'"],
      headerRead: false,
    });
    expect(metaOnly.map((r) => [r.ruleId, r.status])).toEqual([
      ["LD5-CSP-01", "unknown"],
      ["LD5-CSP-02", "unknown"],
      ["LD5-CSP-03", "unknown"],
      ["LD5-CSP-04", "fail"],
      ["LD5-CSP-06", "unknown"],
      ["LD5-CSP-05", "unknown"],
    ]);
    expect(injected(undefined).every((r) => r.status === "unknown")).toBe(true);
  });

  it("does not claim a script block when the widget is on the page", () => {
    const rows = injected(csp("script-src 'self'"), { widgetPresent: true });
    expect(byRule(rows, "LD5-CSP-01")[0]).toMatchObject({
      status: "unknown",
      evidence: ["page CSP: script-src does not allow content.apty.ai"],
    });
  });

  it("fails Trusted Types: decided while the widget has not loaded, a candidate when a default policy is possible or the widget loaded", () => {
    const strict = injected(
      csp("require-trusted-types-for 'script'; trusted-types app"),
    );
    const tt = byRule(strict, "LD5-CSP-05")[0];
    expect(tt).toMatchObject({ status: "fail", label: expect.any(String) });
    expect(tt?.candidate).toBeUndefined();
    expect(tt?.reason).toContain("sets each player script's src from a string");
    expect(tt?.reason).toContain(
      "every step balloon, tooltip, launcher, validation, popup",
    );
    expect(tt?.reason).toContain("no Apty content renders");
    const loose = byRule(
      injected(csp("require-trusted-types-for 'script'")),
      "LD5-CSP-05",
    )[0];
    expect(loose?.candidate).toBe(true);
    expect(loose?.reason).toContain("default Trusted Types policy");
    const loaded = byRule(
      injected(csp("require-trusted-types-for 'script'; trusted-types app"), {
        widgetPresent: true,
      }),
      "LD5-CSP-05",
    )[0];
    expect(loaded).toMatchObject({ status: "unknown", candidate: true });
    expect(loaded?.reason).toContain("or the policy read was not in force");
    expect(loaded?.reason).toContain("no Apty content renders");
  });

  it("shows nothing in Extension mode: the Client fetches through its background and its content scripts are outside the page's Trusted Types", () => {
    expect(
      csp5xFindings({
        url: PAGE,
        mode: "extension",
        csp: csp("default-src 'none'; require-trusted-types-for 'script'"),
      }),
    ).toEqual([]);
    expect(csp5xFindings({ url: PAGE, csp: csp() })).toEqual([]);
  });
});

describe("trustedTypes4xFinding (LD4-CSP-01)", () => {
  const tt = csp("require-trusted-types-for 'script'; trusted-types 'none'");

  it("fails the injected loader while the player is not on the page", () => {
    expect(trustedTypes4xFinding({ mode: "injected", csp: tt })).toMatchObject({
      ruleId: "LD4-CSP-01",
      status: "fail",
      condition: "CSP-4x-01",
      reason: expect.stringContaining("document.write"),
    });
    expect(
      trustedTypes4xFinding({ mode: "injected", csp: tt })?.reason,
    ).toContain("hover messages, announcements");
    expect(
      trustedTypes4xFinding({ mode: "injected", csp: tt, playerShown: true })
        ?.candidate,
    ).toBe(true);
  });

  it("decides Extension mode only when window.var.js runs a segment script in the page", () => {
    const segment = trustedTypes4xFinding({
      mode: "extension",
      csp: tt,
      segmentScript: true,
    });
    expect(segment?.candidate).toBeUndefined();
    expect(segment?.reason).toContain("new Function");
    const unread = trustedTypes4xFinding({ mode: "extension", csp: tt });
    expect(unread?.candidate).toBe(true);
    expect(unread?.reason).toContain("did not read segment-js.js");
    expect(
      trustedTypes4xFinding({
        mode: "extension",
        csp: tt,
        segmentScript: false,
      }),
    ).toBeUndefined();
  });

  it("passes without the directive, is unknown with no policy read, and says nothing without a mode", () => {
    expect(
      trustedTypes4xFinding({
        mode: "extension",
        csp: csp("script-src *"),
        segmentScript: true,
      })?.status,
    ).toBe("pass");
    expect(trustedTypes4xFinding({ mode: "injected" })?.status).toBe("unknown");
    expect(trustedTypes4xFinding({ csp: tt })).toBeUndefined();
  });
});
