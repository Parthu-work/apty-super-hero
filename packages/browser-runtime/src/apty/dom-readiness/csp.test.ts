import { describe, expect, it } from "vitest";
import {
  DEFAULT_APTY_SCRIPT_HOST,
  policiesAllowScriptHost,
  readinessCspFact,
} from "./csp";

describe("policiesAllowScriptHost", () => {
  it.each([
    ["script-src 'self' https://client.app.apty.ai", true],
    ["script-src 'self' *.apty.ai", true],
    ["script-src 'self' https://*.apty.ai/js/", true],
    ["script-src *", true],
    ["script-src https:", true],
    ["default-src 'self'", false],
    ["script-src 'self' apty.ai", false],
    ["script-src 'self' 'strict-dynamic' https://client.app.apty.ai", false],
    ["script-src 'none'", false],
    ["script-src-elem client.app.apty.ai:443; script-src 'self'", true],
  ])("%s → %s", (policy, expected) => {
    expect(policiesAllowScriptHost([policy], DEFAULT_APTY_SCRIPT_HOST)).toBe(
      expected,
    );
  });

  it("needs every policy to allow the host, and is undefined when none limits scripts", () => {
    expect(
      policiesAllowScriptHost(
        ["script-src *", "script-src 'self'"],
        "client.app.apty.ai",
      ),
    ).toBe(false);
    expect(policiesAllowScriptHost(["img-src *"], "x")).toBeUndefined();
  });
});

describe("readinessCspFact", () => {
  it("prefers the header over the meta policy", () => {
    expect(readinessCspFact(["script-src 'self'"], "script-src *")).toEqual({
      status: "blocks",
      source: "network",
    });
    expect(readinessCspFact([], "script-src 'self'")).toEqual({
      status: "blocks",
      source: "meta",
    });
    expect(readinessCspFact(undefined, "script-src *")).toEqual({
      status: "allows",
      source: "meta",
    });
  });

  it("allows when a policy was read and none limits scripts, and is unverified with none", () => {
    expect(readinessCspFact([], null)).toEqual({
      status: "allows",
      source: "network",
    });
    expect(readinessCspFact(undefined, "img-src *")).toEqual({
      status: "allows",
      source: "meta",
    });
    expect(readinessCspFact(undefined, null)).toEqual({ status: "unverified" });
    expect(
      readinessCspFact(
        ["script-src cdn.tenant.example"],
        null,
        "cdn.tenant.example",
      ),
    ).toEqual({ status: "allows", source: "network" });
  });
});
