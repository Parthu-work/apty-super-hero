import { describe, expect, it } from "vitest";
import { wildcardMatches } from "./wildcard.js";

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
