import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import {
  type LocalePage5x,
  locale5x,
  runLocale5x,
  widgetLanguage5x,
} from "./locale-5x";
import type { Rec } from "./pack-kit";

const TIP = "0b000000-0000-7000-8000-000000000041";

const locale = (localeCode: string, extra: Rec = {}): Rec => ({
  localeCode,
  name: localeCode,
  isRTL: false,
  isDefault: false,
  enabled: true,
  ...extra,
});

const tooltip = (locales: Rec[]): Rec => ({
  id: "09000000-0000-7000-8000-000000000041",
  sourceId: TIP,
  name: "Lead source help",
  locales,
});

function run(locales: Rec[], page: LocalePage5x = {}, tip?: Rec): GroupOutput {
  return runLocale5x({
    evidence: evidenceFrom({
      "application-locales.json": locales,
      ...(tip ? { "tooltip.json": [tip] } : {}),
    }),
    symptoms: ["S-LOCALE"],
    ...(tip ? { query: TIP } : {}),
    page,
    now: 0,
  });
}

const rowOf = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);

describe("5.x widget language (LO5)", () => {
  it("reads the locales and the item files for S-LOCALE on 5.x only", () => {
    expect(locale5x.files("5.x", "S-LOCALE")).toEqual(
      expect.arrayContaining(["application-locales.json", "tooltip.json"]),
    );
    expect(locale5x.files("4.x", "S-LOCALE")).toEqual([]);
    expect(locale5x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("G5-13: named, the only enabled one, else default, the page's language prefix, the first", () => {
    const files = (rows: Rec[]) =>
      evidenceFrom({ "application-locales.json": rows });
    expect(widgetLanguage5x(files([]), { language: "fr" })).toEqual({
      code: "fr",
      how: "named",
    });
    expect(
      widgetLanguage5x(
        files([locale("de"), locale("fr", { enabled: false })]),
        {},
      ),
    ).toEqual({ code: "de", how: "only" });
    const several = [
      locale("de"),
      locale("fr"),
      locale("ja", { isDefault: true }),
    ];
    expect(widgetLanguage5x(files(several), { htmlLang: "fr-CA" })).toEqual({
      likely: "ja",
      how: "default",
    });
    const plain = [locale("de"), locale("fr")];
    expect(widgetLanguage5x(files(plain), { htmlLang: "fr-CA" })).toEqual({
      likely: "fr",
      how: "html",
    });
    expect(widgetLanguage5x(files(plain), { htmlLang: "es" })).toEqual({
      likely: "de",
      how: "first",
    });
    expect(
      widgetLanguage5x(files([locale("de", { enabled: false })]), {}),
    ).toEqual({
      how: "none",
    });
  });

  it("G5-13: an undecided language is '?' and names the likely one", () => {
    const out = run([locale("de"), locale("fr", { isDefault: true })]);
    expect(rowOf(out, "LO5-G5-13")).toMatchObject({ status: "unknown" });
    expect(out.causes).toEqual([]);
    expect(rowOf(run([locale("de")]), "LO5-G5-13")).toMatchObject({
      status: "info",
      label: "The widget shows de: the only enabled language",
    });
    expect(rowOf(run([]), "LO5-G5-13")).toBeUndefined();
  });

  it("G5-14: an item named exactly wins over one whose name only contains it", () => {
    const out = runLocale5x({
      evidence: evidenceFrom({
        "application-locales.json": [locale("de")],
        "workflow.json": [
          {
            sourceId: "0c000000-0000-7000-8000-000000000041",
            locales: [{ locale: "en", name: "Create a lead" }],
          },
        ],
        "launcher.json": [
          {
            sourceId: "0b000000-0000-7000-8000-000000000042",
            name: "Start: Create a lead",
            locales: [{ locale: "en", contentHTML: "<p>Go</p>" }],
          },
        ],
      }),
      symptoms: ["S-LOCALE"],
      query: "Create a lead",
      page: {},
      now: 0,
    });
    expect(rowOf(out, "LO5-G5-14")?.status).toBe("fail");
  });

  it("G5-14: fields the reader's row lacks show in English beside it", () => {
    const mixed = tooltip([
      { locale: "en", contentHTML: "<p>Help</p>", title: "Lead source" },
      { locale: "de", contentHTML: "<p>Hilfe</p>", title: " ", createdBy: "x" },
    ]);
    const out = run([locale("de")], {}, mixed);
    expect(rowOf(out, "LO5-G5-14")?.status).toBe("fail");
    expect(out.causes.find((c) => c.ruleId === "LO5-G5-14")?.summary).toContain(
      "lacks title",
    );
    const missing = run(
      [locale("de")],
      {},
      tooltip([{ locale: "en", contentHTML: "<p>Help</p>" }]),
    );
    expect(out.causes.length).toBe(1);
    expect(missing.causes[0]?.summary).toContain("has no de text");
    const whole = tooltip([
      { locale: "en", contentHTML: "<p>Help</p>" },
      { locale: "de", contentHTML: "<p>Hilfe</p>" },
    ]);
    expect(rowOf(run([locale("de")], {}, whole), "LO5-G5-14")?.status).toBe(
      "pass",
    );
    expect(
      rowOf(run([locale("de"), locale("fr")], {}, whole), "LO5-G5-14"),
    ).toBeUndefined();
  });
});
