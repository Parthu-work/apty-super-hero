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

  it("G5-23: a page in another enabled language still starts the widget in the default one", () => {
    const enabled = [locale("en", { isDefault: true }), locale("fr")];
    const out = run(enabled, { htmlLang: "fr-CA" });
    expect(rowOf(out, "LO5-G5-23")).toMatchObject({
      status: "unknown",
      label: "The page is in fr-CA; the widget starts in en",
    });
    const cause = out.causes.find((c) => c.ruleId === "LO5-G5-23");
    expect(cause?.kind).toBe("candidate");
    expect(cause?.summary).toContain("default language (en) before");
    expect(cause?.fix).toContain("pick fr");
  });

  it("G5-23: an enabled language with a region never matches the page's prefix", () => {
    const out = run([locale("en"), locale("pt-BR")], { htmlLang: "pt-BR" });
    expect(rowOf(out, "LO5-G5-23")?.status).toBe("unknown");
    expect(out.causes.find((c) => c.ruleId === "LO5-G5-23")?.summary).toContain(
      'before "-" (pt)',
    );
  });

  it("G5-23: a page language the application lacks may be the cause; a matching or named one is no issue", () => {
    const missing = run([locale("en", { isDefault: true }), locale("de")], {
      htmlLang: "ja",
    });
    expect(rowOf(missing, "LO5-G5-23")?.status).toBe("unknown");
    expect(missing.causes).toMatchObject([
      { ruleId: "LO5-G5-23", kind: "candidate" },
    ]);
    expect(
      rowOf(run([locale("fr")], { htmlLang: "fr-FR" }), "LO5-G5-23")?.status,
    ).toBe("pass");
    expect(
      rowOf(
        run([locale("de")], { language: "de", htmlLang: "fr" }),
        "LO5-G5-23",
      ),
    ).toBeUndefined();
    expect(rowOf(run([locale("de")]), "LO5-G5-23")).toBeUndefined();
  });

  it("G5-23: a page language matched only while the user's stored choice is unknown is not a pass", () => {
    const out = run([locale("de"), locale("fr")], { htmlLang: "fr" });
    expect(rowOf(out, "LO5-G5-23")).toMatchObject({
      status: "info",
      label:
        "The page is in fr; the widget starts in fr unless the user picked another",
    });
    expect(out.causes).toEqual([]);
  });

  it("G5-23: compares <html lang> untrimmed, as the player does", () => {
    const out = run([locale("en", { isDefault: true }), locale("fr")], {
      htmlLang: " fr",
    });
    expect(rowOf(out, "LO5-G5-23")?.status).toBe("unknown");
    expect(rowOf(out, "LO5-G5-23")?.reason).toContain(
      "is not an enabled language",
    );
  });

  it("G5-24: text the reader's language and English both lack is not taken from the default language", () => {
    const enabled = [locale("de", { isDefault: true }), locale("fr")];
    const tip = tooltip([
      { locale: "de", contentHTML: "<p>Hilfe</p>", title: "Quelle" },
      { locale: "fr", contentHTML: "<p>Aide</p>", title: "" },
    ]);
    const out = run(enabled, { language: "fr" }, tip);
    expect(rowOf(out, "LO5-G5-24")).toMatchObject({
      status: "fail",
      label: "Missing fr text is not taken from de",
    });
    const cause = out.causes.find((c) => c.ruleId === "LO5-G5-24");
    expect(cause?.summary).toContain("lacks title");
    expect(cause?.summary).toContain("the item has no English text");
    expect(cause?.summary).not.toContain("widget list");

    const english = tooltip([
      { locale: "de", contentHTML: "<p>Hilfe</p>", title: "Quelle" },
      { locale: "en", contentHTML: "<p>Help</p>", title: "Source" },
      { locale: "fr", contentHTML: "<p>Aide</p>" },
    ]);
    const covered = run(enabled, { language: "fr" }, english);
    expect(rowOf(covered, "LO5-G5-24")).toBeUndefined();
    expect(rowOf(covered, "LO5-G5-14")?.status).toBe("fail");
    expect(
      rowOf(
        run(
          [locale("en", { isDefault: true }), locale("fr")],
          { language: "fr" },
          tip,
        ),
        "LO5-G5-24",
      ),
    ).toBeUndefined();
  });

  it("G5-24: a workflow without a name in the reader's language or English leaves the list", () => {
    const out = runLocale5x({
      evidence: evidenceFrom({
        "application-locales.json": [
          locale("de", { isDefault: true }),
          locale("fr"),
        ],
        "workflow.json": [
          {
            sourceId: "0c000000-0000-7000-8000-000000000043",
            locales: [
              { locale: "de", name: "Lead anlegen" },
              { locale: "fr", name: " " },
            ],
          },
        ],
      }),
      symptoms: ["S-LOCALE"],
      query: "Lead anlegen",
      page: { language: "fr" },
      now: 0,
    });
    expect(out.causes.find((c) => c.ruleId === "LO5-G5-24")?.summary).toContain(
      "The widget list leaves this workflow out in fr.",
    );
  });
});
