import type { RegexOutcome } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom, snippet4x } from "./diagnosis-test-utils";
import forms from "./fixtures/content-4x/form.json";
import validations from "./fixtures/content-4x/validation.json";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";
import { runValidation4x, validation4x } from "./validation-4x";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const VALIDATION = "5301";
const EMAIL = "^[^@\\s]+@[^@\\s]+$";
type Files = Record<string, unknown>;

const LANGS = [
  { id: 1, code: "en", default: true },
  { id: 3, code: "fr" },
];
const EN: PageFacts4x = { htmlLang: "en", storedLocale: null };

function run(
  change?: (validation: Rec, files: Files) => void,
  regex: Record<string, RegexOutcome> = {},
  page: PageFacts4x = EN,
): GroupOutput {
  const files: Files = capture("content-4x");
  files["langs.json"] = LANGS;
  files["validation.json"] = JSON.parse(JSON.stringify(validations));
  files["form.json"] = JSON.parse(JSON.stringify(forms));
  change?.((files["validation.json"] as Rec[])[0] as Rec, files);
  return runValidation4x({
    evidence: {
      ...evidenceFrom(files),
      validatorRegex: { [EMAIL]: "no_match", ...regex },
    },
    symptoms: ["S-VALIDATION"],
    query: VALIDATION,
    page,
    now: NOW,
  });
}

const row = (out: GroupOutput, ruleId: string, subject = VALIDATION) =>
  out.rows.find((r) => r.ruleId === ruleId && r.id.endsWith(`:${subject}`));
const validator = (v: Rec, index: number) =>
  (v.validators as Rec[])[index] as Rec;
const only = (extra: Rec) => (v: Rec) => {
  v.validators = [{ id: 9, ...extra }];
};

describe("4.x validation rows (VD4)", () => {
  it("reads the validation and its pages for S-VALIDATION on 4.x only", () => {
    expect(validation4x.files("4.x", "S-VALIDATION")).toEqual(
      expect.arrayContaining(["validation.json", "form.json", "segments.json"]),
    );
    expect(validation4x.files("5.x", "S-VALIDATION")).toEqual([]);
    expect(
      runValidation4x({
        evidence: evidenceFrom(capture("content-4x")),
        symptoms: ["S-TOOLTIP"],
        query: VALIDATION,
        page: {},
        now: NOW,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("a required email format on a published set, with its field found, has nothing wrong", () => {
    const out = run(
      undefined,
      {},
      {
        ...EN,
        metadata: () => ({ known: true, value: "none" }),
        elements: { [`validation-${VALIDATION}`]: "present" },
      },
    );
    expect(out.causes).toEqual([]);
    expect(row(out, "VD4-D-12", `${VALIDATION}:validator-2`)?.status).toBe(
      "pass",
    );
    expect(row(out, "VD4-V4-09")?.reason).toMatch(/starts blocked/);
    expect(row(out, "VD4-V4-09", `${VALIDATION}:set`)).toBeUndefined();
  });

  it.each([
    ["4.29.4", "On Client 4.29.4"],
    ["4.29.16", "On Client 4.29.16"],
    ["4.29.17", undefined],
    ["4.30.0", "Before Client 4.29.17"],
  ])("V4-09: on Client %s, a set released while its field is out of view: %s", (release, words) => {
    const reason = row(
      run(undefined, undefined, { snippet: snippet4x(release) }),
      "VD4-V4-09",
    )?.reason;
    if (words) expect(reason).toContain(words);
    else expect(reason).not.toContain("out of view");
  });

  it("V4-01: unlike tooltips, an empty time zone is read as Local, so the validation is not hidden", () => {
    const out = run((v) =>
      Object.assign(v, { scheduleEnabled: true, timeZone: "" }),
    );
    expect(row(out, "VD4-V4-01")?.status).toBe("pass");
  });

  it("V4-03: a field identification type the player does not know never runs", () => {
    const out = run((v) => {
      v.elementIdentificationType = 9;
    });
    expect(row(out, "VD4-V4-03")?.status).toBe("fail");
  });

  it("D-12: an invalid format stops the whole check, and its set stays blocked", () => {
    const out = run(undefined, { [EMAIL]: "invalid" });
    expect(row(out, "VD4-D-12", `${VALIDATION}:validator-2`)?.reason).toMatch(
      /status never updates/,
    );
    expect(row(out, "VD4-V4-09")?.status).toBe("fail");
  });

  it("D-12 / V4-08: a custom validator is parsed with acorn as ES2018 in function (field, context), never run", () => {
    const custom = (code: string) => only({ type: 3, code });
    expect(
      row(
        run(custom("return field.value?.length > 3")),
        "VD4-D-12",
        `${VALIDATION}:validator-1`,
      )?.status,
    ).toBe("fail");
    expect(
      row(run(custom("return false")), "VD4-V4-08", `${VALIDATION}:validator-1`)
        ?.status,
    ).toBe("fail");
    expect(
      row(run(custom("return true")), "VD4-V4-08", `${VALIDATION}:validator-1`)
        ?.status,
    ).toBe("pass");
    expect(
      row(
        run(custom("return context.formFields.length > 0")),
        "VD4-V4-08",
        `${VALIDATION}:validator-1`,
      )?.status,
    ).toBe("unknown");
  });

  it("V4-08: a length rule with no bound, or min above max, never passes; an empty format passes any value", () => {
    const unbounded = run(only({ type: 1, minLength: null, maxLength: null }));
    expect(
      row(unbounded, "VD4-V4-08", `${VALIDATION}:validator-1`)?.status,
    ).toBe("fail");
    expect(row(unbounded, "VD4-V4-09")?.status).toBe("fail");
    expect(
      row(
        run(only({ type: 1, minLength: 8, maxLength: 2 })),
        "VD4-V4-08",
        `${VALIDATION}:validator-1`,
      )?.reason,
    ).toContain("at least 8 and at most 2");
    expect(
      row(
        run(only({ type: 1, minLength: null, maxLength: 20 })),
        "VD4-V4-08",
        `${VALIDATION}:validator-1`,
      )?.label,
    ).toBe("Length: 1 to 20 characters (an empty value fails)");
    expect(
      row(
        run(only({ type: 2, regex: "" })),
        "VD4-D-12",
        `${VALIDATION}:validator-1`,
      ),
    ).toBeUndefined();
    expect(
      row(run(only({ type: 7 })), "VD4-V4-08", `${VALIDATION}:validator-1`)
        ?.status,
    ).toBe("fail");
  });

  it("V4-09: a set no page holds disables nothing; no validator never blocks", () => {
    const orphan = run((_v, f) => {
      ((f["form.json"] as Rec[])[0] as Rec).disableElementsSets = [];
    });
    expect(row(orphan, "VD4-V4-09", `${VALIDATION}:set`)?.status).toBe("fail");
    expect(
      row(
        run((v) => {
          v.validators = [];
        }),
        "VD4-V4-09",
      )?.reason,
    ).toMatch(/no validator/);
    expect(
      row(
        run((v) => {
          v.isDisableElementsEnabled = false;
        }),
        "VD4-V4-09",
      ),
    ).toBeUndefined();
  });

  it("V4-05: the active segments must list the validation's id", () => {
    const sales: PageFacts4x = {
      ...EN,
      metadata: (key) =>
        key === "role"
          ? { known: true, value: "sales" }
          : { known: true, value: "none" },
    };
    const listed = run(
      (_v, f) => {
        ((f["segments.json"] as Rec[])[0] as Rec).validations = [5301];
      },
      {},
      sales,
    );
    expect(row(listed, "VD4-V4-05")?.status).toBe("pass");
    expect(row(run(undefined, {}, sales), "VD4-V4-05")?.status).toBe("fail");
  });

  it("V4-06: with publishing on, a validator with no message in the locale or locale 1 shows no text", () => {
    const silent = run((v) => {
      validator(v, 0).errorMessage = { "3": "Saisissez un e-mail." };
    });
    expect(row(silent, "VD4-V4-06")?.status).toBe("fail");
    expect(row(run(), "VD4-V4-06")?.status).toBe("pass");
    const off = run((_v, f) => {
      f["feature-flag.json"] = {
        ...(f["feature-flag.json"] as Rec),
        publishingSystem: { key: "PublishingSystem", status: false },
      };
    });
    expect(row(off, "VD4-V4-06")).toBeUndefined();
  });
});
