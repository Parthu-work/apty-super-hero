import type { MutationSource } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import {
  analyze,
  profile,
  run,
  type Values,
  values,
} from "./__tests__/fixtures";
import type { AnalyzedPage } from "./classify";
import {
  deriveAttributePriority,
  deriveDebounce,
  deriveIgnoreEvents,
  deriveMaxZIndex,
  deriveShadowDom,
} from "./derive-settings";
import { noisePolicy } from "./noise";
import type { BehaviorProbe, DomProfileV2, ProfileRun } from "./types";

function pageOf(runs: ProfileRun[], pageId = "p1"): AnalyzedPage {
  const { flats, diff, classified } = analyze(runs, pageId);
  return { pageId, label: pageId, runs: flats, diff, classified };
}

function stablePage(
  attributes: Record<string, Values>,
  extra: Partial<DomProfileV2> = {},
  pageId = "p1",
) {
  return pageOf(
    [
      run("initial", profile(attributes, extra)),
      run("after-reload", profile(attributes, extra)),
    ],
    pageId,
  );
}

function probe(partial: Partial<BehaviorProbe>): BehaviorProbe {
  return {
    ran: true,
    windowMs: 3000,
    mutationBursts: [],
    burstGapsMs: [],
    eventRates: {},
    ranToCompletion: true,
    ...partial,
  };
}

describe("deriveAttributePriority", () => {
  describe("target attributes, locale and the preset (B18)", () => {
    /** Buttons with icons drawn in SVG, and a script loaded with SRI. */
    const iconPage = (lang: string, pageId: string) =>
      stablePage(
        {
          id: values("save-btn", "cancel-btn"),
          "aria-label": values("Save", "Cancel"),
          d: values("M0 0L10 10", "M5 5L1 1"),
          viewBox: values(["0 0 24 24", 2]),
          integrity: values("sha384-oqVuAfXRKap7fdgcCY5uykM6"),
          crossorigin: values("anonymous"),
          "data-icon": values("disk", "cross"),
        },
        {
          attributeTags: {
            id: { button: 2 },
            "aria-label": { button: 2 },
            d: { path: 2 },
            viewBox: { svg: 2 },
            integrity: { script: 1 },
            crossorigin: { script: 1 },
            "data-icon": { path: 2 },
          },
          meta: { lang },
        },
        pageId,
      );

    it("never proposes SVG geometry or SRI attributes, and only attributes on target elements", () => {
      const priority = deriveAttributePriority(
        [iconPage("en", "p1")],
        noisePolicy(),
      );
      const names = priority.value.split(",");
      expect(names).not.toContain("d");
      expect(names).not.toContain("integrity");
      expect(names).not.toContain("viewBox");
      expect(names).not.toContain("crossorigin");
      expect(names).not.toContain("data-icon");
    });

    it("proposes a stable aria-label on buttons when the capture is in one language", () => {
      expect(
        deriveAttributePriority([iconPage("en", "p1")], noisePolicy()).value,
      ).toBe("id,aria-label");
    });

    it("leaves aria-label out when the pages are in several languages, or the SE says so", () => {
      expect(
        deriveAttributePriority(
          [iconPage("en", "p1"), iconPage("de", "p2")],
          noisePolicy(),
        ).value,
      ).toBe("id");
      expect(
        deriveAttributePriority([iconPage("en", "p1")], noisePolicy(), {
          multiLocale: true,
        }).value,
      ).toBe("id");
    });

    it("keeps every item of the chosen preset, marking those it added", () => {
      const priority = deriveAttributePriority(
        [iconPage("en", "p1"), iconPage("de", "p2")],
        noisePolicy(),
        { applicationType: "GENERIC" },
      );
      expect(priority.value).toBe("id,aria-label,title,href");
      expect(
        priority.entries.map((e) => [e.name, Boolean(e.fromPreset)]),
      ).toEqual([
        ["id", false],
        ["aria-label", true],
        ["title", true],
        ["href", true],
      ]);
    });
  });

  it("orders test attributes, id, name, then the rest by uniqueness, capped at six", () => {
    const priority = deriveAttributePriority(
      [
        stablePage({
          "data-testid": values("save", "cancel"),
          name: values(["q", 2]),
          id: values("a", "b"),
          "data-ref": values(["grid", 3], "x"),
          placeholder: values("Search", "Name"),
          role: values(["button", 4]),
          "col-id": values("patientName", "provider"),
          type: values(["text", 9]),
          value: values("typed by a person"),
          "aria-label": values("Save"),
          width: values("100%"),
          "data-myki-field": values("1"),
        }),
      ],
      noisePolicy(),
    );
    // aria-label is identity, not state (B18): stable, one language.
    expect(priority.value).toBe(
      "data-testid,id,name,aria-label,col-id,placeholder",
    );
    expect(priority.entries.map((e) => e.uniqueness)).toEqual([
      null,
      null,
      null,
      null,
      1,
      1,
    ]);
    expect(priority.diff).toEqual([
      { name: "data-testid", proposedPosition: 1, defaultPosition: null },
      { name: "id", proposedPosition: 2, defaultPosition: 1 },
      { name: "name", proposedPosition: 3, defaultPosition: null },
      { name: "aria-label", proposedPosition: 4, defaultPosition: null },
      { name: "col-id", proposedPosition: 5, defaultPosition: null },
      { name: "placeholder", proposedPosition: 6, defaultPosition: null },
      { name: "class", proposedPosition: null, defaultPosition: 2 },
      { name: "href", proposedPosition: null, defaultPosition: 3 },
      { name: "src", proposedPosition: null, defaultPosition: 4 },
    ]);
  });

  it("keeps only attributes stable on most pages, and none that mostly hold PII", () => {
    const priority = deriveAttributePriority(
      [
        stablePage(
          { id: values("a"), title: values("x@example.com") },
          {},
          "p1",
        ),
        stablePage({ id: values("b"), "data-x": values("k") }, {}, "p2"),
        pageOf(
          [
            run("initial", profile({ "data-x": values("one") })),
            run("after-reload", profile({ "data-x": values("two") })),
          ],
          "p3",
        ),
        pageOf(
          [
            run("initial", profile({ "data-x": values("three") })),
            run("after-reload", profile({ "data-x": values("four") })),
          ],
          "p4",
        ),
      ],
      noisePolicy(),
    );
    expect(priority.value).toBe("id");
  });
});

describe("deriveMaxZIndex", () => {
  it("leaves out noise and the extension icon, and names the application element behind the highest value", () => {
    const setting = deriveMaxZIndex(
      [
        stablePage(
          {},
          {
            schema: 2,
            maxZIndex: 999999,
            zIndexSources: [
              { value: 999999, tag: "img", inline: true },
              { value: 2147483000, tag: "div", id: "apty-launcher" },
              { value: 9999, tag: "div", id: "toast-host", class: "toast" },
            ],
          },
        ),
      ],
      noisePolicy(),
    );
    expect(setting).toMatchObject({
      value: 2147483646,
      basis: "derived",
      appMax: 9999,
      appMaxSource: {
        value: 9999,
        tag: "div",
        id: "toast-host",
        class: "toast",
        pages: ["p1"],
      },
    });
    expect(setting.excluded.map((e) => [e.value, e.source])).toEqual([
      [2147483000, "div#apty-launcher (Apty Widget / Studio)"],
      [999999, "img (inline z-index at or above 999999 (extension icon))"],
    ]);
  });

  it("goes above an application that already uses the highest values, within the maximum", () => {
    const setting = deriveMaxZIndex(
      [
        stablePage(
          {},
          {
            zIndexSources: [{ value: 2147483647, tag: "div" }],
            maxZIndex: 2147483647,
          },
        ),
      ],
      noisePolicy(),
    );
    expect(setting.value).toBe(2147483647);
  });

  it("drops a console-script maximum that only the extension icon explains, keeping the clean run's", () => {
    const withIcon = profile(
      { style: values("z-index: 999999; position: fixed") },
      { maxZIndex: 999999 },
    );
    const clean = profile(
      { style: values("z-index: 50") },
      { maxZIndex: 9999 },
    );
    const setting = deriveMaxZIndex(
      [pageOf([run("initial", withIcon), run("after-reload", clean)])],
      noisePolicy(),
    );
    expect(setting).toMatchObject({
      value: 2147483646,
      appMax: 9999,
      appMaxSource: null,
    });
    expect(setting.excluded).toEqual([
      expect.objectContaining({ value: 999999, pages: ["p1"] }),
    ]);
  });

  it("says when nothing was recorded", () => {
    expect(deriveMaxZIndex([stablePage({})], noisePolicy())).toMatchObject({
      basis: "default",
      appMax: null,
    });
  });
});

describe("deriveDebounce", () => {
  const withBursts = (durations: number[]) =>
    deriveDebounce([
      stablePage(
        {},
        {
          probe: probe({
            mutationBursts: durations.map((durationMs) => ({
              durationMs,
              mutationCount: 3,
            })),
          }),
        },
      ),
    ]);

  it("derives the debounce from the 90th percentile burst, labeled as a heuristic", () => {
    expect(
      withBursts([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]),
    ).toMatchObject({
      value: 1080,
      basis: "derived",
      reason: expect.stringMatching(
        /^Heuristic: the 90th percentile of 20 mutation burst/,
      ),
    });
    expect(withBursts([10, 20])).toMatchObject({ value: 100 });
    expect(withBursts([5000])).toMatchObject({ value: 1500 });
  });

  it("falls back to Apty's own default, marked not measured, without probe data", () => {
    expect(deriveDebounce([stablePage({})])).toMatchObject({
      value: 100,
      basis: "default",
      reason: expect.stringContaining("no behavior probe ran"),
    });
    expect(
      deriveDebounce([stablePage({}, { probe: probe({}) })]).reason,
    ).toContain("saw no mutation bursts");
  });

  describe("without the sources proposed for Ignore DOM events (B15)", () => {
    const spinner: MutationSource = {
      tag: "i",
      classes: ["spinner"],
      attributeNames: ["style"],
      mutations: 180,
      callbacks: 180,
      descendants: 0,
      interactive: 0,
    };
    const form: MutationSource = {
      tag: "form",
      id: "order",
      attributeNames: [],
      mutations: 12,
      callbacks: 12,
      descendants: 30,
      interactive: 4,
    };
    /** A 60 Hz spinner for the whole window, and one 300 ms form re-render inside it. */
    const spinnerPage = (perSource: boolean) =>
      stablePage(
        {},
        {
          probe: probe({
            mutationSources: [spinner, form],
            mutationBursts: [
              {
                durationMs: 3000,
                mutationCount: 192,
                ...(perSource
                  ? {
                      sourceIds: [0, 1],
                      spans: [
                        { source: 0, startMs: 0, endMs: 3000 },
                        { source: 1, startMs: 1200, endMs: 1500 },
                      ],
                    }
                  : {}),
              },
            ],
          }),
        },
      );

    it("measures the form re-render, not the spinner: clamp(300 × 1.2) = 360 ms, not 1500", () => {
      const page = spinnerPage(true);
      const ignored = deriveIgnoreEvents([page]).value;
      expect(ignored).toEqual([
        expect.objectContaining({ attribute: "class" }),
      ]);
      expect(deriveDebounce([page], ignored)).toMatchObject({
        value: 360,
        basis: "derived",
      });
    });

    it("drops a burst left empty, and splits one the ignored source held together", () => {
      const page = stablePage(
        {},
        {
          probe: probe({
            mutationSources: [spinner, form],
            mutationBursts: [
              {
                durationMs: 900,
                mutationCount: 50,
                sourceIds: [0],
                spans: [{ source: 0, startMs: 0, endMs: 900 }],
              },
              {
                durationMs: 1000,
                mutationCount: 60,
                sourceIds: [0, 1],
                spans: [
                  { source: 0, startMs: 0, endMs: 1000 },
                  { source: 1, startMs: 0, endMs: 200 },
                  { source: 1, startMs: 700, endMs: 950 },
                  { source: null, startMs: 980, endMs: 990 },
                ],
              },
            ],
          }),
        },
      );
      const ignored = deriveIgnoreEvents([page]).value;
      expect(deriveDebounce([page], ignored).reason).toMatch(
        /90th percentile of 4 mutation burst\(s\) is 290 ms/,
      );
    });

    it("keeps today's reading of a probe taken before sources were recorded, and says so", () => {
      const page = spinnerPage(false);
      const setting = deriveDebounce([page], deriveIgnoreEvents([page]).value);
      expect(setting.value).toBe(1500);
      expect(setting.reason).toMatch(/taken before/);
    });
  });

  it("notes a very large DOM", () => {
    const big = stablePage({}, { tags: { div: 2001 } });
    expect(deriveDebounce([big]).reason).toContain(
      "more than 2000 div elements",
    );
  });
});

describe("deriveIgnoreEvents", () => {
  const source = (partial: Partial<MutationSource> = {}): MutationSource => ({
    tag: "span",
    attributeNames: [],
    mutations: 3,
    callbacks: 3,
    descendants: 0,
    interactive: 0,
    ...partial,
  });
  const probed = (...sources: MutationSource[]) =>
    stablePage({}, { probe: probe({ mutationSources: sources }) });

  it("names an element that changes every second by its id", () => {
    const setting = deriveIgnoreEvents([
      probed(source({ id: "clock", classes: ["time"] })),
    ]);
    expect(setting).toMatchObject({
      basis: "measured",
      value: [
        {
          category: "Attribute Value",
          attribute: "id",
          operator: "Equals",
          value: "clock",
        },
      ],
    });
    expect(setting.rules[0]!.callbacksPerSecond).toBe(1);
  });

  it("falls back to a stable class token, written as a token pattern, never className", () => {
    const [condition] = deriveIgnoreEvents([
      probed(source({ id: "spin-4821", classes: ["is-active", "spinner"] })),
    ]).value;
    expect(condition).toEqual({
      category: "Attribute Value",
      attribute: "class",
      operator: "Regex",
      value: "(?:^|\\s)spinner(?:\\s|$)",
    });
    expect(new RegExp(condition!.value).test("x spinner y")).toBe(true);
  });

  it("names a custom element by its tag when nothing else is stable", () => {
    expect(
      deriveIgnoreEvents([probed(source({ tag: "x-ticker" }))]).value,
    ).toEqual([
      {
        category: "Attribute Value",
        attribute: "tag",
        operator: "Equals",
        value: "x-ticker",
      },
    ]);
  });

  it("lists, but never proposes, an element holding controls, a large container or the page", () => {
    const setting = deriveIgnoreEvents([
      probed(
        source({ id: "toolbar", interactive: 2 }),
        source({ id: "grid", descendants: 400 }),
        source({ tag: "body" }),
      ),
    ]);
    expect(setting.value).toEqual([]);
    expect(setting.notProposed.map((n) => n.tag).sort()).toEqual([
      "body",
      "span",
      "span",
    ]);
  });

  it("leaves out an element that changed only once or twice", () => {
    expect(
      deriveIgnoreEvents([probed(source({ id: "toast", callbacks: 2 }))]).value,
    ).toEqual([]);
  });

  it("merges the same element across pages, keeping its highest rate", () => {
    const setting = deriveIgnoreEvents([
      stablePage(
        {},
        { probe: probe({ mutationSources: [source({ id: "clock" })] }) },
        "p1",
      ),
      stablePage(
        {},
        {
          probe: probe({
            mutationSources: [source({ id: "clock", callbacks: 9 })],
          }),
        },
        "p2",
      ),
    ]);
    expect(setting.rules).toHaveLength(1);
    expect(setting.rules[0]).toMatchObject({
      pages: ["p1", "p2"],
      callbacksPerSecond: 3,
    });
  });

  it("says when no probe ran", () => {
    expect(deriveIgnoreEvents([stablePage({})])).toMatchObject({
      value: [],
      basis: "default",
      reason: expect.stringContaining("no behavior probe ran"),
    });
  });
});

describe("deriveShadowDom", () => {
  it("turns support on for application shadow roots, by convention for Apty's only, off for none", () => {
    expect(
      deriveShadowDom([
        stablePage({}, { shadowRoots: { "x-grid": { tags: { div: 1 } } } }),
      ]),
    ).toMatchObject({
      value: true,
      basis: "measured",
      reason: expect.stringContaining("x-grid"),
    });
    expect(
      deriveShadowDom([
        stablePage(
          {},
          { shadowRoots: { "apty-widget": { tags: { div: 1 } } } },
        ),
      ]),
    ).toMatchObject({
      value: true,
      basis: "default",
      reason: expect.stringContaining("convention"),
    });
    expect(deriveShadowDom([stablePage({})])).toMatchObject({
      value: false,
      basis: "measured",
      reason: expect.stringContaining("cannot see closed shadow roots"),
    });
  });
});
