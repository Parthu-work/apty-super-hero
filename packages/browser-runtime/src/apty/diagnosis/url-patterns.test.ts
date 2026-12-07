import { describe, expect, it } from "vitest";
import { testRegex } from "./diagnosis-test-utils";
import { matchEnvironments, patternMatches } from "./url-patterns";

const PAGE = "https://uat.crm.example.com/leads/42";

const outcome = (urls: string[]) =>
  matchEnvironments(
    [{ environments: [{ name: "UAT", order: 1, urls }] }],
    PAGE,
    // The regex worker's outcomes, as the responder adds them.
    { regex: testRegex(PAGE) },
  ).map(({ matches, regex }) => ({ matches, regex }))[0];

describe("matchEnvironments with the regex URL flags on", () => {
  it("falls back to the wildcard when a pattern does not match as a regex", () => {
    expect(outcome(["https://*.crm.example.com/*"])).toEqual({
      matches: true,
      regex: "match",
    });
  });

  it("matches a pattern as a raw regex that no wildcard reading matches", () => {
    expect(outcome(["https://(uat|qa)\\.crm\\.example\\.com/"])).toEqual({
      matches: false,
      regex: "match",
    });
  });

  it("is case-sensitive and unanchored, as the player's RegExp is", () => {
    expect(outcome(["CRM\\.example"])).toEqual({
      matches: false,
      regex: "none",
    });
    expect(outcome(["crm\\.example\\.com/leads"])).toEqual({
      matches: false,
      regex: "match",
    });
  });

  it("stops at a pattern that is not a valid regex, even one the wildcard reading matches", () => {
    expect(outcome(["*.crm.example.com/*"])).toEqual({
      matches: true,
      regex: "invalid",
    });
    expect(outcome(["https://(uat", "https://uat.crm.example.com/"])).toEqual({
      matches: true,
      regex: "invalid",
    });
  });

  it("never reaches an invalid pattern after one that already matched as a regex", () => {
    expect(
      outcome(["https://uat.crm.example.com/", "*.crm.example.com"]),
    ).toEqual({ matches: true, regex: "match" });
  });
});

describe("patterns never run as RegExps in the Agent (security review, 2026-11-29)", () => {
  const SLOW_STARS = `${"*e".repeat(14)}*Q`;

  it("matches a star pattern of many pieces at once, where the RegExp would backtrack for minutes", () => {
    const started = Date.now();
    expect(
      patternMatches(SLOW_STARS, `https://x.example/${"e".repeat(40)}`),
    ).toBe(false);
    const [env] = matchEnvironments(
      [
        {
          environments: [
            { name: "UAT", order: 1, urls: [`https://${SLOW_STARS}/`] },
          ],
        },
      ],
      `https://${"e".repeat(40)}.example/`,
      { regexFlags: false },
    );
    expect(env?.sameHost).toBe(false);
    expect(Date.now() - started).toBeLessThan(100);
  });

  it("keeps an empty pattern matching every URL, as the player's RegExp does", () => {
    expect(patternMatches("", PAGE)).toBe(true);
  });

  it("leaves the environment unchecked when the worker timed out or did not run the pattern", () => {
    for (const outcome of ["timeout", "unavailable"] as const) {
      const [env] = matchEnvironments(
        [{ environments: [{ name: "UAT", order: 1, urls: ["(a+)+$"] }] }],
        PAGE,
        { regex: () => outcome },
      );
      expect(env?.regex).toBe("unchecked");
    }
  });
});
