import { describe, expect, it } from "vitest";
import { frameVerdict } from "./frames-4x";
import {
  autoTriggerHistory,
  permalinkOf,
  pickLocale4x,
  resumedRun,
  shortidValid,
} from "./page-facts-4x";

describe("4.x page facts (WP9)", () => {
  it("reads only the last ? part and the first key containing aptyref or letznavref", () => {
    expect(
      permalinkOf("https://x/?a=1?foo=2&my_aptyref=WF-abc123X-step9"),
    ).toEqual({
      kind: "WF",
      flowExternalId: "WF-abc123X",
      stepExternalId: "WF-abc123X-step9",
    });
    expect(permalinkOf("https://x/?letznavref=KC-abc123X")).toEqual({
      kind: "KC",
    });
    expect(permalinkOf("https://x/?aptyref=WF-ab")).toEqual({
      invalid: "WF-ab",
    });
    expect(permalinkOf("https://x/?aptyref=nodash")).toEqual({
      invalid: "nodash",
    });
    expect(permalinkOf("https://x/?q=1")).toBeUndefined();
    expect(shortidValid("abc12_")).toBe(true);
    expect(shortidValid("abc1!x")).toBe(false);
  });

  it("reads the trigger history of the current user only, and treats no value as empty", () => {
    const raw = JSON.stringify({
      fractions: [
        { path: "userDetailsState.userData", state: { id: "u2" } },
        {
          path: "userDetailsState.userPreferences",
          state: {
            u1: {
              toolsCompletionProgress: {
                autoTriggerData: { flows: { 7: { 1: 5 } } },
              },
            },
            u2: {
              toolsCompletionProgress: {
                autoTriggerData: { flows: { 8: { 2: 9 } } },
              },
            },
          },
        },
      ],
    });
    expect(autoTriggerHistory(raw)).toEqual({
      userId: "u2",
      flows: { 8: { 2: 9 } },
    });
    expect(autoTriggerHistory(null)).toEqual({ flows: {} });
    expect(autoTriggerHistory("{bad")).toBeUndefined();
    expect(resumedRun(null)).toEqual({});
  });

  it("matches the page language by alias, then by prefix", () => {
    const langs = [
      { id: 1, code: "en", default: true },
      { id: 2, code: "pt", aliasCodes: ["pt-BR"] },
    ];
    expect(
      pickLocale4x(langs, {}, { storedLocale: null, htmlLang: "pt-BR" })?.id,
    ).toBe("2");
    expect(
      pickLocale4x(langs, {}, { storedLocale: null, htmlLang: "pt-PT" })?.id,
    ).toBe("2");
    expect(
      pickLocale4x(langs, {}, { storedLocale: null, htmlLang: "de" })?.by,
    ).toBe("default");
    expect(
      pickLocale4x(langs, { playerDefaultLocaleId: 2 }, { storedLocale: null })
        ?.by,
    ).toBe("playerDefault");
  });

  it("R4-02: an unknown frame type or an empty identification is never active", () => {
    expect(frameVerdict({ frameIdentificationType: 9 })).toHaveProperty(
      "never",
    );
    expect(
      frameVerdict({
        frameIdentificationType: 4,
        labelComparisonConditions: [],
      }),
    ).toHaveProperty("never");
    expect(
      frameVerdict({ frameIdentificationType: 5, formIdentification: [{}] }),
    ).toHaveProperty("open");
    expect(frameVerdict(undefined)).toEqual({ missing: true });
  });
});
