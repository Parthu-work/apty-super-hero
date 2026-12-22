import { afterAll, describe, expect, it } from "vitest";
import { CATASTROPHIC, nodeRegexWorker } from "../regex/regex-test-utils";
import { createRegexRunner } from "../regex/runner";
import {
  regexOutcomeOf,
  withRegexOutcomes,
  withValidatorRegex,
} from "./regex-outcomes";
import type { ClientEvidence } from "./types";

const runner = createRegexRunner({ spawn: nodeRegexWorker });
afterAll(() => runner.close());

const PAGE = `https://crm.example.com/${CATASTROPHIC.input}`;

function evidence(urls: string[]): ClientEvidence {
  return {
    connection: { ok: true },
    observedNames: ["app-urls.json"],
    files: {
      "app-urls.json": {
        name: "app-urls.json",
        status: "ok",
        json: [
          {
            id: 7,
            environments: {
              1: { url: urls[0] },
              2: { url: urls[1] },
              3: { url: urls[2] },
            },
          },
        ],
      },
    },
  };
}

describe("withRegexOutcomes (owner decision: tenant patterns run only in the worker)", () => {
  it("runs a normal, an invalid and a catastrophic pattern in the worker, and the checks read the outcomes", async () => {
    const patterns = [
      "^https://crm\\.example\\.com/",
      "crm.example.com/(",
      CATASTROPHIC.pattern,
    ];
    const read = await withRegexOutcomes(evidence(patterns), PAGE, runner);

    expect(regexOutcomeOf(read, patterns[0] as string, PAGE)).toBe("match");
    expect(regexOutcomeOf(read, patterns[1] as string, PAGE)).toBe("invalid");
    expect(regexOutcomeOf(read, patterns[2] as string, PAGE)).toBe("timeout");
    expect(
      regexOutcomeOf(read, patterns[0] as string, "https://other.example/"),
    ).toBe("unavailable");
  });

  it("stops running patterns once the check's budget is spent, and runs none without a page", async () => {
    let clock = 0;
    const read = await withRegexOutcomes(
      evidence(["^a", "^b", "^c"]),
      "abc",
      runner,
      () => {
        clock += 2_000;
        return clock;
      },
    );
    expect(read.regex?.outcomes).toEqual({
      "^a": "match",
      "^b": "timeout",
      "^c": "timeout",
    });
    expect(
      await withRegexOutcomes(evidence(["^a"]), undefined, runner),
    ).not.toHaveProperty("regex");
  });
});

describe("withRegexOutcomes: the 5.x restriction patterns on the application's environment URLs (P0-11)", () => {
  const restricted = (patterns: string[]): ClientEvidence => ({
    connection: { ok: true },
    observedNames: ["app-data.json"],
    files: {
      "app-data.json": {
        name: "app-data.json",
        status: "ok",
        json: {
          environments: [{ urls: ["https://*.example.com/*"] }],
          config: { widgetConfig: { restrictionPatterns: patterns } },
        },
      },
    },
  });

  it("finds a pattern on every URL, one on some, an invalid one, and does not count the star's filler as the URL", async () => {
    const read = await withRegexOutcomes(
      restricted(["example\\.com", "/leads/", "([bad", "aptyfill"]),
      undefined,
      runner,
    );

    expect(read.restrictionReach).toEqual({
      "example\\.com": "every",
      "/leads/": "not-every",
      "([bad": "invalid",
      aptyfill: "not-every",
    });
    expect(read).not.toHaveProperty("regex");
  });

  it("R1-m5: an anchored pattern does not reach every page: a longer address is in the environment too", async () => {
    const files = restricted(["/home$"]);
    const appData = files.files["app-data.json"]?.json as {
      environments: { urls: string[] }[];
    };
    appData.environments = [{ urls: ["https://x.example.com/home"] }];
    const read = await withRegexOutcomes(files, undefined, runner);
    expect(read.restrictionReach).toEqual({ "/home$": "not-every" });
  });

  it("R2-m12: a pattern that needs a separator or a path after the URL does not reach every page", async () => {
    const patterns = [
      "/home(/.*)?$",
      "/home(/|$)",
      "/home(?!\\w)",
      "x\\.example\\.com/home(?:/aptyfill)?$",
    ];
    const files = restricted(patterns);
    const appData = files.files["app-data.json"]?.json as {
      environments: { urls: string[] }[];
    };
    appData.environments = [{ urls: ["https://x.example.com/home"] }];
    const read = await withRegexOutcomes(files, undefined, runner);
    expect(read.restrictionReach).toEqual(
      Object.fromEntries(patterns.map((p) => [p, "not-every"])),
    );
  });
});

describe("withValidatorRegex (V5-09, D-12: a validation's format compiles only in the worker)", () => {
  const validations = (list: unknown[]): ClientEvidence => ({
    connection: { ok: true },
    observedNames: ["validation.json"],
    files: {
      "validation.json": { name: "validation.json", status: "ok", json: list },
    },
  });

  it("compiles each enabled 5.x format in the worker, and skips a disabled or empty one", async () => {
    const out = await withValidatorRegex(
      validations([
        { isRegexValidatorEnabled: true, regexValidator: "^\\d+$" },
        { isRegexValidatorEnabled: true, regexValidator: "([a-z]" },
        { isRegexValidatorEnabled: false, regexValidator: "(off" },
        { isRegexValidatorEnabled: true, regexValidator: "" },
      ]),
      runner,
    );
    expect(out.validatorRegex).toEqual({
      "^\\d+$": "no_match",
      "([a-z]": "invalid",
    });
  });

  it("reads 4.x validators' regex too, and leaves evidence without validations alone", async () => {
    const out = await withValidatorRegex(
      validations([
        { validators: [{ type: "Regex", regex: "a(" }, { type: "Required" }] },
      ]),
      runner,
    );
    expect(out.validatorRegex).toEqual({ "a(": "invalid" });
    const none = evidence(["https://a.example/"]);
    expect(await withValidatorRegex(none, runner)).toBe(none);
  });
});
