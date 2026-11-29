import { describe, expect, it } from "vitest";
import { wildcardMatches, wildcardMatchesWhole } from "./wildcard.js";

/** The players' own reading, for parity. */
const playerReading = (pattern: string, url: string) =>
  new RegExp(
    pattern.replace(/([.?+^$[\]\\(){}|/-])/g, "\\$1").replace(/\*/g, ".*"),
  ).test(url);

describe("wildcardMatches", () => {
  const url = "https://uat.crm.example.com/leads/42?view=a+b(1)";
  const patterns = [
    "https://crm.example.com/*",
    "crm.example.com",
    "uat.crm.example.com",
    "https://*.crm.example.com/*/42",
    "*leads*",
    "*",
    "**",
    "leads/4*2",
    "https://uat.crm.example.com/leads/42?view=a+b(1)",
    "view=a+b(1)",
    "view=a.b",
    "https://crm.example.com/*/leads",
    "42*leads",
    "[a-z]",
  ];

  it.each(
    patterns,
  )("reads %s exactly as the players' regex does", (pattern) => {
    expect(wildcardMatches(pattern, url)).toBe(playerReading(pattern, url));
  });

  it("stays fast on a pattern made to backtrack", () => {
    const pattern = `${"*a".repeat(40)}!`;
    const long = `https://x.example/${"a".repeat(5000)}`;
    const started = performance.now();
    expect(wildcardMatches(pattern, long)).toBe(false);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it("matches nothing for an empty pattern or URL", () => {
    expect(wildcardMatches("", url)).toBe(false);
    expect(wildcardMatches("*", "")).toBe(false);
  });
});

describe("wildcardMatchesWhole (a host or an origin, anchored at both ends)", () => {
  it.each([
    ["*.example.com", "crm.example.com", true],
    ["*.example.com", "example.com", false],
    ["*.example.com", "crm.example.com.evil", false],
    ["https://*.apty.ai", "https://content.apty.ai", true],
    ["a*b*c", "abc", true],
    ["a*b*c", "ac", false],
    ["xy*yx", "xyx", false],
    ["exact.host", "exact.host", true],
    ["exact.host", "exact.hostx", false],
  ])("%s on %s is %s, as the anchored RegExp says", (pattern, text, expected) => {
    expect(wildcardMatchesWhole(pattern, text)).toBe(expected);
    const escaped = pattern
      .split("*")
      .map((p) => p.replace(/[.+?^${}()|[\]\\/]/g, "\\$&"))
      .join(".*");
    expect(new RegExp(`^${escaped}$`).test(text)).toBe(expected);
  });

  it("stays fast on a pattern of many stars, where the RegExp backtracks", () => {
    const pattern = `${"*e".repeat(30)}*Q`;
    const started = Date.now();
    expect(wildcardMatchesWhole(pattern, "e".repeat(200))).toBe(false);
    expect(Date.now() - started).toBeLessThan(50);
  });
});
