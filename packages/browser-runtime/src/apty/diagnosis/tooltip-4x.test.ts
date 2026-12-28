import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import forms from "./fixtures/content-4x/form.json";
import tooltips from "./fixtures/content-4x/tooltip.json";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";
import { runTooltip4x, tooltip4x } from "./tooltip-4x";
import type { LoadedFile } from "./types";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const DAY = 86_400_000;
const TOOLTIP = "5101";
type Files = Record<string, unknown>;

const LANGS = [
  { id: 1, code: "en", default: true },
  { id: 2, code: "fr" },
];

/** A sales user: every segment's key is known, so the segments are decided. */
const salesUser: PageFacts4x["metadata"] = (key) =>
  key === "role"
    ? { known: true, value: "sales" }
    : { known: true, value: "none" };

function run(
  change?: (tooltip: Rec, files: Files) => void,
  page: PageFacts4x = { htmlLang: "en", storedLocale: null },
): GroupOutput {
  const files: Files = capture("content-4x");
  files["langs.json"] = LANGS;
  files["tooltip.json"] = JSON.parse(JSON.stringify(tooltips));
  files["form.json"] = JSON.parse(JSON.stringify(forms));
  change?.((files["tooltip.json"] as Rec[])[0] as Rec, files);
  return runTooltip4x({
    evidence: evidenceFrom(files),
    symptoms: ["S-TOOLTIP"],
    query: TOOLTIP,
    page,
    now: NOW,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const candidate = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId)?.status === "unknown" &&
  out.causes.find((c) => c.ruleId === ruleId)?.kind === "candidate";
const listIn = (files: Files, index: number, ids: number[]) => {
  ((files["segments.json"] as Rec[])[index] as Rec).tooltips = ids;
};

describe("4.x tooltip rows (TP4)", () => {
  it("reads the tooltip, its page and its audience for S-TOOLTIP on 4.x only", () => {
    expect(tooltip4x.files("4.x", "S-TOOLTIP")).toEqual(
      expect.arrayContaining(["tooltip.json", "form.json", "segments.json"]),
    );
    expect(tooltip4x.files("5.x", "S-TOOLTIP")).toEqual([]);
    expect(
      runTooltip4x({
        evidence: evidenceFrom(capture("content-4x")),
        symptoms: ["S-LIST"],
        query: TOOLTIP,
        page: {},
        now: NOW,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("finds the tooltip by id or name; with no segment active and the element found, nothing is wrong", () => {
    const out = run(undefined, {
      htmlLang: "en",
      storedLocale: null,
      metadata: () => ({ known: true, value: "none" }),
      elements: { [`tooltip-${TOOLTIP}`]: "present" },
    });
    expect(out.causes).toEqual([]);
    expect(row(out, "TP4-T4-03")?.status).toBe("pass");
    expect(row(out, "TP4-T4-05")?.label).toMatch(/matches no segment/);
    expect(row(out, "TP4-T4-06")?.status).toBe("pass");
    expect(row(out, "TP4-T4-02")?.status).toBe("unknown");
    const byName = runTooltip4x({
      evidence: evidenceFrom({ "tooltip.json": tooltips }),
      symptoms: ["S-TOOLTIP"],
      query: "account owner help",
      page: {},
      now: NOW,
    });
    expect(byName.rows.length).toBeGreaterThan(0);
  });

  it("T4-01: an empty time zone hides a scheduled tooltip; outside the window it is hidden; near an edge it is a candidate", () => {
    const noZone = run((t) =>
      Object.assign(t, { scheduleEnabled: true, timeZone: "" }),
    );
    expect(row(noZone, "TP4-T4-01")?.status).toBe("fail");
    const badZone = run((t) =>
      Object.assign(t, { scheduleEnabled: true, timeZone: "Mars/Olympus" }),
    );
    expect(row(badZone, "TP4-T4-01")?.reason).toMatch(/cannot read/);
    const past = run((t) =>
      Object.assign(t, {
        scheduleEnabled: true,
        timeZone: "UTC",
        fromDate: new Date(NOW - 10 * DAY).toISOString(),
        toDate: new Date(NOW - 5 * DAY).toISOString(),
      }),
    );
    expect(row(past, "TP4-T4-01")?.status).toBe("fail");
    const edge = run((t) =>
      Object.assign(t, {
        scheduleEnabled: true,
        timeZone: "Local",
        toDate: new Date(NOW + DAY / 2).toISOString(),
      }),
    );
    expect(candidate(edge, "TP4-T4-01")).toBe(true);
    expect(row(run(), "TP4-T4-01")).toBeUndefined();
  });

  it("T4-02: a tooltip on no page, or on a page form.json lacks or can never match, never shows", () => {
    expect(
      row(
        run((t) => {
          t.formId = null;
        }),
        "TP4-T4-02",
      )?.status,
    ).toBe("fail");
    expect(
      row(
        run((t) => {
          t.formId = 9999;
        }),
        "TP4-T4-02",
      )?.status,
    ).toBe("fail");
    const never = run((_t, f) => {
      ((f["form.json"] as Rec[])[0] as Rec).frameIdentificationType = 9;
    });
    expect(row(never, "TP4-T4-02")?.reason).toMatch(/unknown to the player/);
  });

  it("T4-02: with no page published at all, none is ever active", () => {
    const pageRow = (form: LoadedFile) => {
      const evidence = evidenceFrom({
        ...capture("content-4x"),
        "tooltip.json": tooltips,
      });
      return row(
        runTooltip4x({
          evidence: {
            ...evidence,
            files: { ...evidence.files, "form.json": form },
          },
          symptoms: ["S-TOOLTIP"],
          query: TOOLTIP,
          page: {},
          now: NOW,
        }),
        "TP4-T4-02",
      );
    };
    const name = "form.json";
    expect(pageRow({ name, status: "empty", json: [] })).toMatchObject({
      status: "fail",
      reason: expect.stringMatching(/empty list/),
    });
    expect(
      pageRow({ name, status: "http_error", httpStatus: 404 }),
    ).toMatchObject({
      status: "fail",
      reason: expect.stringMatching(/never published \(404\)/),
    });
  });

  it("T4-03: an element found in a way the player does not know is never found; a missing way picks the element itself", () => {
    const by = (type: unknown) =>
      row(
        run((tooltip) => {
          if (type === undefined) delete tooltip.elementIdentificationType;
          else tooltip.elementIdentificationType = type;
        }),
        "TP4-T4-03",
      )?.status;
    expect(by(99)).toBe("fail");
    expect(by(undefined)).not.toBe("fail");
  });

  it("T4-03: an XPath element must be present and visible; other kinds are candidates", () => {
    const at = (seen: string) =>
      ({
        htmlLang: "en",
        storedLocale: null,
        elements: { [`tooltip-${TOOLTIP}`]: seen },
      }) as PageFacts4x;
    expect(row(run(undefined, at("not_visible")), "TP4-T4-03")?.status).toBe(
      "fail",
    );
    expect(row(run(undefined, at("absent")), "TP4-T4-03")?.status).toBe("fail");
    expect(row(run(), "TP4-T4-03")?.status).toBe("unknown");
    const css = run(
      (t) => Object.assign(t, { elementIdentificationType: 3, CSS: "#owner" }),
      at("absent"),
    );
    expect(candidate(css, "TP4-T4-03")).toBe(true);
  });

  it("T4-03: a framed tooltip is looked for in its frame; CS-2815: a cross-origin frame fails only for an injected player", () => {
    const key = `tooltip-${TOOLTIP}`;
    const inFrame = (
      frame: Partial<FrameRead4x>,
      mode?: PageFacts4x["mode"],
    ): PageFacts4x => ({
      htmlLang: "en",
      storedLocale: null,
      elements: { [key]: "absent" },
      frames: [
        {
          depth: 1,
          sameOriginAsTop: true,
          sameOriginAsParent: true,
          answered: true,
          owner: {
            ignoredId: false,
            rte: false,
            hidden: false,
            inShadow: false,
          },
          skippedAbove: false,
          elements: { [key]: "present" },
          onPath: { [key]: true },
          ...frame,
        },
      ],
      ...(mode ? { mode } : {}),
    });
    const framed = (t: Rec) => {
      t.iFramePath = "iframe#ln";
    };
    expect(row(run(framed, inFrame({})), "TP4-T4-03")?.status).toBe("pass");
    const injected = run(
      framed,
      inFrame(
        { sameOriginAsTop: false, sameOriginAsParent: false },
        "injected",
      ),
    );
    expect(row(injected, "TP4-T4-03")?.status).toBe("fail");
    expect(row(injected, "TP4-T4-03")?.reason).toContain(
      "a cross-origin frame 1 level deep",
    );
    expect(
      row(
        run(
          framed,
          inFrame(
            { sameOriginAsTop: false, built: { covered: true } },
            "extension",
          ),
        ),
        "TP4-T4-03",
      )?.status,
    ).toBe("pass");
    expect(
      row(run(framed, inFrame({ sameOriginAsTop: false })), "TP4-T4-03")
        ?.status,
    ).toBe("unknown");
    expect(
      row(
        run(framed, inFrame({ answered: false, onPath: undefined })),
        "TP4-T4-03",
      )?.status,
    ).toBe("unknown");
    const deeper = run(framed, inFrame({ depth: 2, onPath: { [key]: false } }));
    expect(row(deeper, "TP4-T4-03")?.status).toBe("fail");
    expect(row(deeper, "TP4-T4-03")?.reason).toContain(
      "this page has no frame that deep",
    );
    const renamed = run(framed, inFrame({ onPath: { [key]: false } }));
    expect(candidate(renamed, "TP4-T4-03")).toBe(true);
    const unnamed = run(undefined, inFrame({ onPath: {} }));
    expect(row(unnamed, "TP4-T4-03")?.status).toBe("fail");
    expect(row(unnamed, "TP4-T4-03")?.reason).toContain(
      "it is in a same-origin frame 1 level deep",
    );
  });

  it("T4-04: a rule is fail-open: missing from rules.json it never hides; else the engine decides", () => {
    const missing = run((t) => {
      t.attachedRule = { id: 404 };
    });
    expect(row(missing, "TP4-T4-04")?.status).toBe("pass");
    const known = run((t) => {
      t.attachedRule = { id: 77, ruleAction: { metaData: { action: "Hide" } } };
    });
    expect(candidate(known, "TP4-T4-04")).toBe(true);
    expect(row(run(), "TP4-T4-04")).toBeUndefined();
  });

  it("T4-05: an active segment must list the tooltip", () => {
    const page = { htmlLang: "en", storedLocale: null, metadata: salesUser };
    const hidden = run((_t, f) => listIn(f, 1, [5101]), page);
    expect(row(hidden, "TP4-T4-05")?.status).toBe("fail");
    expect(row(hidden, "TP4-T4-05")?.reason).toContain("Call centre");
    const listed = run((_t, f) => listIn(f, 0, [5101]), page);
    expect(row(listed, "TP4-T4-05")?.status).toBe("pass");
    const open = run((_t, f) => listIn(f, 0, [5101]));
    expect(candidate(open, "TP4-T4-05")).toBe(true);
  });

  it("T4-06: a message per language needs the default language's key, else the balloon is empty", () => {
    const noDefault = run((t) => {
      t.hoverMessage = { "2": "<p>Propriétaire</p>" };
    });
    expect(row(noDefault, "TP4-T4-06")?.status).toBe("fail");
    expect(row(noDefault, "TP4-T4-06")?.reason).toMatch(
      /empty balloon in every language/,
    );
    const fr = { htmlLang: "fr", storedLocale: null };
    const own = run((t) => {
      t.hoverMessage = { "1": "", "2": "<p>Propriétaire</p>" };
    }, fr);
    expect(row(own, "TP4-T4-06")?.status).toBe("pass");
    const blank = run((t) => {
      t.hoverMessage = { "1": "", "2": "" };
    }, fr);
    expect(row(blank, "TP4-T4-06")?.status).toBe("fail");
    const fallback = run((t) => {
      t.hoverMessage = { "1": "<p>Owner</p>" };
    }, fr);
    expect(row(fallback, "TP4-T4-06")?.status).toBe("info");
    expect(
      row(
        run((t) => {
          t.hoverMessage = "<p>Owner</p>";
        }),
        "TP4-T4-06",
      )?.status,
    ).toBe("pass");
  });
});
