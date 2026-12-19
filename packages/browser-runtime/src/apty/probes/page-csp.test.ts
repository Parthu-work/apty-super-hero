import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cspAllows,
  cspAllowsInlineStyle,
  cspAllowsUrl,
  cspBlocksEval,
  cspTrustedTypes,
  FETCH_CHAINS,
  headerPoliciesOfTab,
  type PageCsp,
  pageCspOf,
  policiesFromHeaders,
  startPageCspWatch,
} from "./page-csp";

describe("policiesFromHeaders", () => {
  it("keeps every enforced policy, in any header case, and drops report-only ones", () => {
    expect(
      policiesFromHeaders([
        {
          name: "Content-Security-Policy",
          value: "script-src 'self', img-src *",
        },
        {
          name: "content-security-policy-report-only",
          value: "script-src 'none'",
        },
        { name: "content-type", value: "text/html" },
      ]),
    ).toEqual(["script-src 'self'", "img-src *"]);
    expect(policiesFromHeaders(undefined)).toEqual([]);
  });
});

describe("cspBlocksEval", () => {
  it("blocks without unsafe-eval and without usable inline scripts", () => {
    expect(cspBlocksEval(["script-src 'self'"])).toBe(true);
    expect(cspBlocksEval(["default-src 'self'"])).toBe(true);
    expect(
      cspBlocksEval(["script-src 'self' 'unsafe-inline' 'nonce-abc'"]),
    ).toBe(true);
    expect(cspBlocksEval(["script-src 'self' 'unsafe-eval'"])).toBe(false);
    expect(cspBlocksEval(["script-src 'self' 'unsafe-inline'"])).toBe(false);
  });

  it("is blocked when any one policy blocks, and unknown with no script policy", () => {
    expect(
      cspBlocksEval(["script-src * 'unsafe-eval'", "default-src 'self'"]),
    ).toBe(true);
    expect(cspBlocksEval(["img-src *"])).toBeUndefined();
    expect(cspBlocksEval([])).toBeUndefined();
  });
});

describe("the service worker's watch", () => {
  afterEach(() => {
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  it("keeps each tab's header policies in memory, answers only this extension, and forgets a closed tab", async () => {
    let onHeaders: ((d: unknown) => void) | undefined;
    let onRemoved: ((tabId: number) => void) | undefined;
    let onMessage:
      | ((m: unknown, s: { id?: string }, r: (a: unknown) => void) => boolean)
      | undefined;
    const addHeaders = vi.fn((cb, filter, extra) => {
      onHeaders = cb;
      expect(filter).toEqual({ urls: ["<all_urls>"], types: ["main_frame"] });
      expect(extra).toEqual(["responseHeaders"]);
    });
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: {
        id: "agent",
        onMessage: {
          addListener: (cb: typeof onMessage) => {
            onMessage = cb;
          },
        },
        sendMessage: vi.fn(async (message: { tabId: number }) => {
          let answer: unknown;
          onMessage?.(message, { id: "agent" }, (a) => {
            answer = a;
          });
          return answer;
        }),
      },
      webRequest: { onHeadersReceived: { addListener: addHeaders } },
      tabs: {
        onRemoved: {
          addListener: (cb: typeof onRemoved) => {
            onRemoved = cb;
          },
        },
      },
    };
    startPageCspWatch();
    onHeaders?.({
      tabId: 7,
      responseHeaders: [
        { name: "Content-Security-Policy", value: "script-src 'self'" },
      ],
    });
    onHeaders?.({ tabId: -1, responseHeaders: [] });

    expect(await headerPoliciesOfTab(7)).toEqual(["script-src 'self'"]);
    expect(await headerPoliciesOfTab(8)).toBeUndefined();
    let foreign: unknown = "unanswered";
    onMessage?.(
      { type: "apty-debug-agent:page-csp", tabId: 7 },
      { id: "other" },
      (a) => {
        foreign = a;
      },
    );
    expect(foreign).toBe("unanswered");
    onRemoved?.(7);
    expect(await headerPoliciesOfTab(7)).toBeUndefined();
  });
});

describe("cspAllows (SCR-12)", () => {
  it("allows only what every policy allows, and knows nothing with no policy", () => {
    expect(
      cspAllows(["script-src 'self'; style-src 'self' 'unsafe-inline'"]),
    ).toEqual({
      eval: false,
      inlineScript: false,
      inlineStyle: true,
    });
    expect(
      cspAllows(["default-src 'self' 'unsafe-eval' 'unsafe-inline' 'nonce-a'"]),
    ).toEqual({
      eval: true,
      inlineScript: false,
      inlineStyle: false,
    });
    expect(cspAllows(["img-src *"])).toEqual({
      eval: true,
      inlineScript: true,
      inlineStyle: true,
    });
    expect(
      cspAllows(["script-src * 'unsafe-eval'", "script-src 'self'"]).eval,
    ).toBe(false);
    expect(cspAllows([])).toEqual({});
  });

  it("reads the -elem directives as the LD5-CSP rows do, so both agree on one page", () => {
    const policy = "style-src 'unsafe-inline'; style-src-elem 'self'";
    expect(cspAllows([policy]).inlineStyle).toBe(false);
    expect(
      cspAllowsInlineStyle({ policies: [policy], headerRead: true }).allowed,
    ).toBe(false);
    expect(
      cspAllows(["script-src 'unsafe-eval'; script-src-elem 'self'"]),
    ).toMatchObject({ eval: true, inlineScript: false });
    expect(
      cspBlocksEval(["script-src-elem 'self'; script-src 'unsafe-inline'"]),
    ).toBe(true);
    expect(
      cspAllows(["style-src 'unsafe-inline' 'strict-dynamic'"]).inlineStyle,
    ).toBe(true);
  });
});

describe("cspAllowsUrl (LD5-CSP)", () => {
  const PAGE = "https://app.customer.test/home";
  const csp = (...policies: string[]): PageCsp => ({
    policies,
    headerRead: true,
  });
  const connect = (policy: PageCsp, url: string) =>
    cspAllowsUrl(policy, FETCH_CHAINS.connect, url, PAGE);

  it("falls back to default-src and names the directive that blocks", () => {
    expect(
      connect(csp("default-src 'self'"), "https://content.apty.ai/a.json"),
    ).toEqual({ allowed: false, directive: "default-src" });
    expect(
      connect(
        csp("default-src 'self'; connect-src https://content.apty.ai"),
        "https://content.apty.ai/a.json",
      ),
    ).toEqual({ allowed: true });
    expect(
      connect(csp("script-src 'none'"), "https://content.apty.ai/a.json"),
    ).toEqual({ allowed: true });
  });

  it("matches 'self' on the page's origin, with the HTTPS upgrade", () => {
    const self = csp("connect-src 'self'");
    expect(connect(self, "https://app.customer.test/api").allowed).toBe(true);
    expect(connect(self, "https://cdn.customer.test/api").allowed).toBe(false);
    expect(connect(self, "https://app.customer.test:8443/").allowed).toBe(
      false,
    );
    expect(
      cspAllowsUrl(
        self,
        FETCH_CHAINS.connect,
        "https://app.customer.test/x",
        "http://app.customer.test/",
      ).allowed,
    ).toBe(true);
  });

  it("matches wildcard hosts on subdomains only, and * on network schemes", () => {
    const wild = csp("connect-src *.apty.ai");
    expect(connect(wild, "https://content.apty.ai/x").allowed).toBe(true);
    expect(connect(wild, "https://apty.ai/x").allowed).toBe(false);
    expect(connect(wild, "https://evilapty.ai/x").allowed).toBe(false);
    expect(connect(csp("connect-src *"), "https://any.test/").allowed).toBe(
      true,
    );
    expect(
      connect(csp("connect-src https:"), "https://any.test/").allowed,
    ).toBe(true);
    expect(connect(csp("connect-src http:"), "https://any.test/").allowed).toBe(
      true,
    );
    expect(
      connect(csp("connect-src 'none'"), "https://any.test/").allowed,
    ).toBe(false);
  });

  it("honours a source's scheme, port and path", () => {
    expect(
      connect(
        csp("connect-src http://content.apty.ai"),
        "https://content.apty.ai/",
      ).allowed,
    ).toBe(true);
    expect(
      connect(
        csp("connect-src https://content.apty.ai"),
        "http://content.apty.ai/",
      ).allowed,
    ).toBe(false);
    expect(
      connect(
        csp("connect-src content.apty.ai:*"),
        "https://content.apty.ai:9443/",
      ).allowed,
    ).toBe(true);
    expect(
      connect(
        csp("connect-src content.apty.ai"),
        "https://content.apty.ai:9443/",
      ).allowed,
    ).toBe(false);
    const path = csp("connect-src https://cdn.test/apty/");
    expect(connect(path, "https://cdn.test/apty/tenant-1/a.json").allowed).toBe(
      true,
    );
    expect(connect(path, "https://cdn.test/other/a.json").allowed).toBe(false);
    expect(
      connect(
        csp("connect-src https://cdn.test/apty"),
        "https://cdn.test/apty/a",
      ).allowed,
    ).toBe(false);
  });

  it("blocks a script with no nonce under a nonce-only list, unless 'strict-dynamic' trusts the loader", () => {
    const nonce = csp("script-src 'nonce-r4nd0m' 'self'");
    const url = "https://content.apty.ai/assets/5.4.1/widget-script.js";
    expect(cspAllowsUrl(nonce, FETCH_CHAINS.script, url, PAGE)).toEqual({
      allowed: false,
      directive: "script-src",
    });
    const dynamic = csp("script-src 'nonce-r4nd0m' 'strict-dynamic'");
    expect(cspAllowsUrl(dynamic, FETCH_CHAINS.script, url, PAGE).allowed).toBe(
      false,
    );
    expect(
      cspAllowsUrl(dynamic, FETCH_CHAINS.script, url, PAGE, {
        trustedLoader: true,
      }).allowed,
    ).toBe(true);
    expect(
      cspAllowsUrl(
        csp("script-src 'self'; script-src-elem https://content.apty.ai"),
        FETCH_CHAINS.script,
        url,
        PAGE,
      ).allowed,
    ).toBe(true);
  });

  it("uses child-src for frames when frame-src is not set", () => {
    const url = "https://content.apty.ai/ls/index.html";
    expect(
      cspAllowsUrl(csp("child-src 'self'"), FETCH_CHAINS.frame, url, PAGE),
    ).toEqual({ allowed: false, directive: "child-src" });
    expect(
      cspAllowsUrl(
        csp("child-src 'self'; frame-src https://content.apty.ai"),
        FETCH_CHAINS.frame,
        url,
        PAGE,
      ).allowed,
    ).toBe(true);
  });

  it("is blocked when any policy blocks; allowed only once the header was read", () => {
    const url = "https://content.apty.ai/a.json";
    expect(
      connect(csp("connect-src *", "connect-src 'self'"), url).allowed,
    ).toBe(false);
    const metaOnly = { policies: ["connect-src *"], headerRead: false };
    expect(connect(metaOnly, url)).toEqual({});
    expect(
      connect({ policies: ["connect-src 'self'"], headerRead: false }, url)
        .allowed,
    ).toBe(false);
    expect(connect(csp(), url)).toEqual({ allowed: true });
    expect(connect(undefined, url)).toEqual({});
    expect(connect(csp("connect-src *"), "not a url")).toEqual({});
  });
});

describe("cspAllowsInlineStyle and cspTrustedTypes", () => {
  const csp = (...policies: string[]): PageCsp => ({
    policies,
    headerRead: true,
  });

  it("allows inline styles only with 'unsafe-inline' and no nonce or hash in the governing list", () => {
    expect(
      cspAllowsInlineStyle(csp("style-src 'self' 'unsafe-inline'")),
    ).toEqual({ allowed: true });
    expect(
      cspAllowsInlineStyle(csp("style-src 'unsafe-inline' 'nonce-abc'")),
    ).toEqual({ allowed: false, directive: "style-src" });
    expect(cspAllowsInlineStyle(csp("default-src 'self'"))).toEqual({
      allowed: false,
      directive: "default-src",
    });
    expect(
      cspAllowsInlineStyle(
        csp("style-src 'unsafe-inline'; style-src-elem 'self'"),
      ),
    ).toEqual({ allowed: false, directive: "style-src-elem" });
    expect(cspAllowsInlineStyle(csp("script-src 'self'")).allowed).toBe(true);
  });

  it("requires Trusted Types for 'script', and says whether a default policy is possible", () => {
    expect(cspTrustedTypes(csp("require-trusted-types-for 'script'"))).toEqual({
      allowed: false,
      directive: "require-trusted-types-for",
      defaultPolicyPossible: true,
    });
    expect(
      cspTrustedTypes(
        csp("require-trusted-types-for 'script'; trusted-types app-html"),
      ).defaultPolicyPossible,
    ).toBe(false);
    expect(
      cspTrustedTypes(
        csp(
          "require-trusted-types-for 'script'; trusted-types app-html default",
        ),
      ).defaultPolicyPossible,
    ).toBe(true);
    expect(cspTrustedTypes(csp("trusted-types app-html"))).toEqual({
      allowed: true,
    });
    expect(
      cspTrustedTypes({ policies: ["script-src 'self'"], headerRead: false }),
    ).toEqual({});
  });
});

describe("the page's policies (LD5-CSP, LD4-CSP-01)", () => {
  afterEach(() => {
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  it("knows the header only once the service worker saw the document", async () => {
    const answer = vi.fn();
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { sendMessage: answer },
    };
    answer.mockResolvedValue({});
    expect(await pageCspOf(1, [])).toBeUndefined();
    expect(await pageCspOf(1, ["style-src 'self'"])).toEqual({
      policies: ["style-src 'self'"],
      headerRead: false,
    });
    answer.mockResolvedValue({ policies: [] });
    expect(await pageCspOf(1, [])).toEqual({ policies: [], headerRead: true });
    answer.mockResolvedValue({ policies: ["default-src 'self'"] });
    expect(await pageCspOf(1, ["style-src 'self'"])).toEqual({
      policies: ["default-src 'self'", "style-src 'self'"],
      headerRead: true,
    });
  });
});
