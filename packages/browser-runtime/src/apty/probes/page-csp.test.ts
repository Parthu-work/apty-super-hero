import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cspAllows,
  cspBlocksEval,
  headerPoliciesOfTab,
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
});
