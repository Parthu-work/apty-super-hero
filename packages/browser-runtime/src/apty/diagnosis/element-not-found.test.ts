import type { CaptureFacts, StoredElementTest } from "@apty/dom-snapshot";
import { describe, expect, it, vi } from "vitest";
import type { ElementProbe, FrameProbe } from "../element-probe.js";
import type { RegexRunner } from "../regex/runner.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import {
  diagnoseElementNotFound,
  elementFilesFor,
  stepFileFor,
  toolElementOf,
} from "./element-not-found.js";
import tourSteps from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import type { Rec } from "./pack-kit.js";
import { transcriptOf } from "./responder.js";
import { withSchemaDrops } from "./schema-drops";
import type { DiagnosisResult, GateResult } from "./types.js";

const TOUR_FILE = "workflow-0c000000-0000-7000-8000-000000000002.json";

function test(matchCount: number, overrides: Partial<StoredElementTest> = {}) {
  return {
    invalid: false,
    matchCount,
    renderedCount: matchCount,
    brokenHostIndex: null,
    brokenHostCause: null,
    shadowMatches: 0,
    closedShadowMatches: 0,
    chosen: matchCount ? { rendered: true, inViewport: true } : null,
    ...overrides,
  };
}

const top = (t: StoredElementTest): FrameProbe => ({
  depth: 0,
  sameOriginAsTop: true,
  answered: true,
  test: t,
});
const child = (t: StoredElementTest | undefined, depth = 1): FrameProbe =>
  t
    ? { depth, sameOriginAsTop: true, answered: true, test: t }
    : { depth, sameOriginAsTop: false, answered: false };

/** A probe that answers per selector; anything else matches nothing in the top document. */
function probe(bySelector: Record<string, FrameProbe[]> = {}) {
  return vi.fn(
    async ({ selector }: { selector: string }): Promise<ElementProbe> => ({
      ok: true,
      frames: bySelector[selector] ?? [top(test(0))],
    }),
  );
}

function files(edit?: (files: Record<string, Rec[]>) => void) {
  const all = capture() as Record<string, Rec[]>;
  edit?.(all);
  return evidenceFrom(all);
}

const tooltip = (all: Record<string, Rec[]>) => all["tooltip.json"]?.[0] as Rec;

describe("diagnoseElementNotFound", () => {
  it("on 4.x files stops at the version gate and says the case's 4.x rows check the element (C15)", async () => {
    const result = await diagnoseElementNotFound(
      evidenceFrom(capture("content-4x")),
      { kind: "tooltip", query: "Lead source help" },
      probe({}),
    );
    expect(result.verdict.status).toBe("out_of_scope");
    const version = result.gates.find((g) => g.ruleId === "SEL-00");
    expect(version?.reason).toBe("version4x");
    expect(version?.detail).toContain("the case's 4.x Element rows");
    expect(version?.detail).not.toMatch(/5\.x only|future work/);
    expect(result.verdict.nextCheck).toBe("caseOnPage4x");
  });

  it("runs the picker's selector and finds nothing wrong when it matches one rendered element in view", async () => {
    const run = probe({ 'select[name="lead_source"]': [top(test(1))] });

    const result = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );

    expect(run).toHaveBeenCalledWith({
      language: "css",
      selector: 'select[name="lead_source"]',
      shadowRoots: [],
    });
    expect(result.verdict.status).toBe("no_cause_in_data");
    expect(result.verdict.nextCheck).toBe("checkTiming");
    expect(result.gates.find((g) => g.id === "lookup")?.reason).toBe(
      "oneMatch",
    );
    expect(result.notChecked).toEqual(["element-timing"]);
  });

  it("names a selector that matches several elements, with the tooltip and launcher card, and never shows the selector", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      { kind: "launcher", query: "Start: Create a lead" },
      probe({ "button.new-lead": [top(test(3, { renderedCount: 1 }))] }),
    );

    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "SEL-08",
      cardPageId: "1496907796",
      params: { count: 3, rendered: 1 },
    });
    expect(JSON.stringify(result)).not.toContain("new-lead");
  });

  it("runs an XPath as XPath and checks a validation's disabled elements too", async () => {
    const run = probe({
      "//input[@type='email']": [top(test(1))],
      'button[type="submit"]': [
        top(test(1, { chosen: { rendered: false, inViewport: false } })),
      ],
    });

    const result = await diagnoseElementNotFound(
      files(),
      { kind: "validation", query: "Email format" },
      run,
    );

    expect(run.mock.calls.map(([t]) => t.language)).toEqual(["xpath", "css"]);
    expect(result.verdict.causes).toEqual([
      expect.objectContaining({
        ruleId: "SEL-09",
        params: { part: "disabled", n: 1 },
      }),
    ]);
  });

  it("names an empty field of the active type and the filled one it ignores, without running anything", async () => {
    const run = probe();
    const evidence = files((all) => {
      Object.assign(tooltip(all).element as Rec, {
        identificationType: "CSS",
        cssSelector: "",
      });
    });

    const result = await diagnoseElementNotFound(
      evidence,
      { kind: "tooltip", query: "Lead source help" },
      run,
    );

    expect(run).not.toHaveBeenCalled();
    expect(result.verdict.causes[0]?.ruleId).toBe("SEL-02");
    expect(result.verdict.causes[0]?.summary).toContain(
      "the filled pickedSelector, xPath are ignored",
    );
  });

  it("does not run a custom script or a missing element, and says what to do instead", async () => {
    const run = probe();
    const script = await diagnoseElementNotFound(
      files((all) => {
        (tooltip(all).element as Rec).identificationType = "CUSTOM_SCRIPT";
      }),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );
    const missing = await diagnoseElementNotFound(
      files((all) => {
        tooltip(all).element = null;
      }),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );

    expect(run).not.toHaveBeenCalled();
    expect(script.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "runInConsole",
    });
    expect(missing.gates.at(-1)?.reason).toBe("noElement");
    expect(missing.verdict.nextCheck).toBe("sendSupport");
  });

  it("does not call a jQuery-only selector broken: it is left open like code the check does not run (N5)", async () => {
    const run = probe();

    const result = await diagnoseElementNotFound(
      files((all) => {
        (tooltip(all).element as Rec).pickedSelector =
          'button:contains("Save"):visible';
      }),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );

    expect(run).not.toHaveBeenCalled();
    expect(result.gates.find((g) => g.id === "element")).toMatchObject({
      status: "unknown",
      reason: "jquerySyntax",
    });
    expect(result.verdict.causes).toEqual([]);
    expect(result.verdict.nextCheck).toBe("runInConsole");
  });

  it("finds a hand-written selector that only matches inside a frame, and a frame path at the wrong depth", async () => {
    const selector = 'select[name="lead_source"]';
    const handWritten = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      probe({ [selector]: [top(test(0)), child(test(1))] }),
    );
    const wrongDepth = await diagnoseElementNotFound(
      files((all) => {
        (tooltip(all).element as Rec).iframesPath = ["iframe#main"];
      }),
      { kind: "tooltip", query: "Lead source help" },
      probe({ [selector]: [top(test(0)), child(test(0)), child(test(1), 2)] }),
    );

    expect(handWritten.verdict.causes[0]).toMatchObject({
      ruleId: "SEL-05",
      cardPageId: "1496612922",
    });
    expect(wrongDepth.verdict.causes[0]).toMatchObject({
      ruleId: "SEL-12",
      params: { depth: 1, found: 2 },
    });
  });

  it("counts only the frame its frame path leads to, not every frame at that depth (N3)", async () => {
    const selector = 'select[name="lead_source"]';
    const probed = probe({
      [selector]: [
        top(test(0)),
        child(test(1, { onFramePath: false })),
        child(test(0, { onFramePath: true })),
      ],
    });
    const result = await diagnoseElementNotFound(
      files((all) => {
        (tooltip(all).element as Rec).iframesPath = ["iframe#main"];
      }),
      { kind: "tooltip", query: "Lead source help" },
      probed,
    );

    expect(probed.mock.calls[0]?.[0]).toMatchObject({
      framePath: ["iframe#main"],
    });
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "SEL-12",
      params: { variant: "otherFrame", count: 1 },
    });
    expect(result.gates.find((g) => g.id === "lookup")?.reason).toBe(
      "framePathOther",
    );
  });

  describe("shadow DOM", () => {
    const selector = 'select[name="lead_source"]';
    const query = { kind: "tooltip" as const, query: "Lead source help" };
    const hosted = (
      hosts: string[],
      domConfig?: Rec,
    ): ReturnType<typeof files> =>
      files((all) => {
        (tooltip(all).element as Rec).shadowRootSelectors = hosts;
        if (domConfig) {
          const appData = all["app-data.json"] as unknown as Rec;
          (appData.config as Rec).domConfig = domConfig;
        }
      });
    const lookupOf = (result: DiagnosisResult) =>
      result.gates.find((g) => g.id === "lookup");

    it("finds an element behind an open shadow root the lookup does not enter", async () => {
      const result = await diagnoseElementNotFound(
        files(),
        query,
        probe({ [selector]: [top(test(0, { shadowMatches: 2 }))] }),
      );

      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "SEL-06",
        cardPageId: "1496973357",
        params: { count: 2 },
      });
      expect(result.verdict.causes[0]?.fix).toContain("Studio");
    });

    it("says a recorded host chain opens another root than the one holding the element", async () => {
      const result = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({ [selector]: [top(test(0, { shadowMatches: 1 }))] }),
      );

      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "SEL-06",
        params: { variant: "hostChain", total: 1, count: 1 },
      });
      expect(result.verdict.causes[0]?.summary).toContain(
        "not in the one its 1 shadow host selector(s) open",
      );
    });

    it("never advises picking again in Studio for an element only behind a closed root", async () => {
      const result = await diagnoseElementNotFound(
        files(),
        query,
        probe({ [selector]: [top(test(0, { closedShadowMatches: 1 }))] }),
      );

      expect(lookupOf(result)).toMatchObject({
        status: "fail",
        ruleId: "SEL-15",
        reason: "closedShadowScope",
      });
      expect(result.verdict.causes[0]?.fix).toMatch(/does not help/);
      expect(result.verdict.causes[0]?.fix).toMatch(/open mode/);
      expect(result.notChecked).not.toContain("closed-shadow-roots");
    });

    it("tells a missing host from a renamed one by the matches left in shadow roots", async () => {
      const notYet = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({
          [selector]: [
            top(test(0, { brokenHostIndex: 0, brokenHostCause: "missing" })),
          ],
        }),
      );
      const renamed = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({
          [selector]: [
            top(
              test(0, {
                brokenHostIndex: 0,
                brokenHostCause: "missing",
                shadowMatches: 1,
              }),
            ),
          ],
        }),
      );

      expect(lookupOf(notYet)).toMatchObject({
        status: "fail",
        ruleId: "SEL-13",
        reason: "brokenShadowHost",
        params: { index: 1, total: 1 },
      });
      expect(lookupOf(notYet)?.detail).toContain("not be rendered yet");
      expect(lookupOf(notYet)?.detail).toContain("whole document");
      expect(notYet.verdict.causes[0]?.fix).toContain(
        "check again once it shows",
      );
      expect(lookupOf(renamed)?.detail).toContain("probably renamed");
      expect(renamed.verdict.causes[0]?.params).toMatchObject({
        variant: "renamed",
        count: 1,
      });
    });

    it("says a missing host's element now sits behind a closed root instead of advising Studio", async () => {
      const result = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({
          [selector]: [
            top(
              test(0, {
                brokenHostIndex: 0,
                brokenHostCause: "missing",
                closedShadowMatches: 2,
              }),
            ),
          ],
        }),
      );

      expect(lookupOf(result)).toMatchObject({
        status: "fail",
        ruleId: "SEL-15",
        reason: "closedShadowScope",
        params: { count: 2, variant: "behindClosed" },
      });
      expect(lookupOf(result)?.detail).not.toContain("renamed");
      expect(result.verdict.causes[0]?.fix).toContain("does not help");
      expect(result.gates.some((g) => g.ruleId === "SEL-17")).toBe(false);
    });

    it("says the player can never open a closed root on the host chain", async () => {
      const result = await diagnoseElementNotFound(
        hosted(["x-shell", "x-form"]),
        query,
        probe({
          [selector]: [
            top(
              test(0, {
                brokenHostIndex: 1,
                brokenHostCause: "closed",
                closedShadowMatches: 1,
              }),
            ),
          ],
        }),
      );

      expect(result.verdict.status).toBe("cause_found");
      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "SEL-15",
        params: { index: 2, total: 2 },
      });
      expect(result.verdict.causes[0]?.summary).toContain("closed");
      expect(result.verdict.causes[0]?.fix).toContain("does not help");
      expect(toolElementOf(result)?.element).toBe("absent");
    });

    it("leaves a host whose custom element is not defined yet open, and fails one with no root", async () => {
      const notUpgraded = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({
          [selector]: [
            top(
              test(0, { brokenHostIndex: 0, brokenHostCause: "notUpgraded" }),
            ),
          ],
        }),
      );
      const noRoot = await diagnoseElementNotFound(
        hosted(["div.form"]),
        query,
        probe({
          [selector]: [
            top(test(0, { brokenHostIndex: 0, brokenHostCause: "noRoot" })),
          ],
        }),
      );

      expect(lookupOf(notUpgraded)).toMatchObject({
        status: "unknown",
        ruleId: "SEL-16",
        reason: "shadowHostNotUpgraded",
      });
      expect(notUpgraded.verdict.status).toBe("candidates");
      expect(lookupOf(noRoot)).toMatchObject({
        status: "fail",
        ruleId: "SEL-16",
        reason: "shadowHostNoRoot",
      });
    });

    it("does not pass an element the player found only by falling back to the document", async () => {
      const result = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({
          [selector]: [
            top(test(1, { brokenHostIndex: 0, brokenHostCause: "missing" })),
          ],
        }),
      );

      expect(lookupOf(result)).toMatchObject({
        status: "unknown",
        ruleId: "SEL-13",
        reason: "shadowHostFallback",
        params: { count: 1 },
      });
      expect(result.verdict.status).not.toBe("no_cause_in_data");
    });

    it("names the off shadow DOM support as a possible cause for an element found inside a shadow root", async () => {
      const off = await diagnoseElementNotFound(
        hosted(["x-form"], { enableShadowDOMSupport: false }),
        query,
        probe({ [selector]: [top(test(1))] }),
      );
      const on = await diagnoseElementNotFound(
        hosted(["x-form"], { enableShadowDOMSupport: true }),
        query,
        probe({ [selector]: [top(test(1))] }),
      );
      const light = await diagnoseElementNotFound(
        files(),
        query,
        probe({ [selector]: [top(test(1))] }),
      );

      expect(off.verdict).toMatchObject({
        status: "candidates",
        causes: [{ ruleId: "SEL-17" }],
      });
      expect(off.verdict.headline).toContain("shadow DOM support is off");
      expect(on.gates.find((g) => g.ruleId === "SEL-17")).toMatchObject({
        status: "pass",
        reason: "shadowChangesWatched",
      });
      expect(off.verdict.causes[0]?.params.variant).toBeUndefined();
      expect(off.verdict.causes[0]?.summary).not.toContain("retry");
      expect(on.verdict.status).toBe("no_cause_in_data");
      expect(light.gates.some((g) => g.ruleId === "SEL-17")).toBe(false);
    });

    it("says nothing of shadow DOM support behind a closed root, where no setting helps", async () => {
      const result = await diagnoseElementNotFound(
        hosted(["x-form"]),
        query,
        probe({
          [selector]: [
            top(test(0, { brokenHostIndex: 0, brokenHostCause: "closed" })),
          ],
        }),
      );

      expect(result.gates.some((g) => g.ruleId === "SEL-17")).toBe(false);
    });
  });

  it("leaves it open when nothing matched but a frame did not answer", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      probe({ 'select[name="lead_source"]': [top(test(0)), child(undefined)] }),
    );

    expect(result.verdict.status).toBe("candidates");
    expect(result.gates.find((g) => g.id === "lookup")).toMatchObject({
      status: "unknown",
      reason: "framesSilent",
      params: { silent: 1 },
    });
  });

  it("puts a generated-looking value first when nothing matches, and only flags it when the selector still works", async () => {
    const withId = (all: Record<string, Rec[]>) => {
      Object.assign(tooltip(all).element as Rec, {
        pickedSelector: "#lead-source-4711",
      });
    };
    const broken = await diagnoseElementNotFound(
      files(withId),
      { kind: "tooltip", query: "Lead source help" },
      probe(),
    );
    const working = await diagnoseElementNotFound(
      files(withId),
      { kind: "tooltip", query: "Lead source help" },
      probe({ "#lead-source-4711": [top(test(1))] }),
    );

    expect(broken.verdict.causes.map((c) => c.ruleId)).toEqual([
      "SEL-11",
      "SEL-07",
    ]);
    expect(broken.verdict.causes[0]?.cardPageId).toBe("1496875045");
    expect(working.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "reloadAndRetest",
    });
  });

  it("names a selector that does not parse, and an element outside the visible page", async () => {
    const selector = 'select[name="lead_source"]';
    const invalid = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      probe({ [selector]: [top(test(0, { invalid: true }))] }),
    );
    const below = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      probe({
        [selector]: [
          top(test(1, { chosen: { rendered: true, inViewport: false } })),
        ],
      }),
    );

    expect(invalid.verdict.causes).toEqual([]);
    expect(invalid.gates.find((g) => g.id === "lookup")).toMatchObject({
      status: "unknown",
      reason: "cssRejected",
    });
    expect(invalid.verdict.nextCheck).toBe("runInConsole");
    expect(below.verdict.causes[0]).toMatchObject({
      ruleId: "SEL-10",
      cardPageId: "1496253303",
    });
  });

  it("calls a CSS selector the browser rejects not checked, as the player retries it with jQuery, but an XPath that does not parse broken", async () => {
    // apty-dap element-identification/src/select.ts selectCSS (Appendix A20):
    // a rejected selector gets a second attempt through jQuery; selectXPath
    // has no such retry.
    const css = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      probe({
        'select[name="lead_source"]': [top(test(0, { invalid: true }))],
      }),
    );
    const xpath = await diagnoseElementNotFound(
      files(),
      { kind: "validation", query: "Email format" },
      probe({ "//input[@type='email']": [top(test(0, { invalid: true }))] }),
    );

    expect(css.verdict.causes.map((c) => c.ruleId)).not.toContain("SEL-04");
    expect(transcriptOf(css)).toContain("retries it with jQuery");
    expect(xpath.verdict.causes[0]).toMatchObject({ ruleId: "SEL-04" });
  });

  it("says why it could not run when no web page is open in the tab", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      async () => ({ ok: false, reason: "no-page" }),
    );

    expect(result.verdict).toMatchObject({
      status: "candidates",
      nextCheck: "openItemPage",
    });
    expect(result.notChecked).toContain("closed-shadow-roots");
  });

  describe("workflows", () => {
    const withSteps = () => {
      const evidence = files();
      evidence.observedNames.push(TOUR_FILE);
      evidence.files[TOUR_FILE] = {
        name: TOUR_FILE,
        status: "ok",
        httpStatus: 200,
        json: tourSteps,
      };
      return evidence;
    };

    it("finds the steps' file by the workflow's id, and asks to play the workflow when it is not loaded", async () => {
      expect(stepFileFor(withSteps(), "Take a tour")).toBe(TOUR_FILE);

      const result = await diagnoseElementNotFound(
        files(),
        { kind: "workflow", query: "Take a tour" },
        probe(),
      );

      expect(result.verdict).toMatchObject({
        status: "candidates",
        nextCheck: "playWorkflow",
      });
    });

    it("says the workflow cannot start when the player rejects its step file (SE flow WP4)", async () => {
      const evidence = withSteps();
      const steps = structuredClone(tourSteps) as Array<
        Record<string, unknown>
      >;
      (steps[2] as Record<string, unknown>).advanceOn = [];
      evidence.files[TOUR_FILE] = {
        ...evidence.files[TOUR_FILE],
        json: steps,
      } as never;
      const run = probe({ "#tour-start": [top(test(1))] });

      const result = await diagnoseElementNotFound(
        withSchemaDrops(evidence),
        { kind: "workflow", query: "Take a tour" },
        run,
      );

      expect(result.verdict.status).toBe("cause_found");
      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "SCH-02",
        params: { file: TOUR_FILE, field: "advanceOn", item: 3 },
      });
      expect(result.verdict.causes[0]?.summary).toBe(
        `Rejected by the player: ${TOUR_FILE} step 3 has advanceOn empty (at least one option must be selected), so the workflow has no steps and cannot start.`,
      );
    });

    it("does not call a floating step's missing element a publish defect: it has none by design", async () => {
      const evidence = withSteps();
      const steps = structuredClone(tourSteps) as Array<
        Record<string, unknown>
      >;
      Object.assign(steps[1] as Record<string, unknown>, {
        stepType: "FLOATING",
        element: null,
      });
      evidence.files[TOUR_FILE] = {
        ...evidence.files[TOUR_FILE],
        json: steps,
      } as never;

      const result = await diagnoseElementNotFound(
        evidence,
        { kind: "workflow", query: "Take a tour", step: 2 },
        probe(),
      );

      const step = result.gates.find((g) => g.params.n === 2);
      expect(step).toMatchObject({ status: "info", reason: "floatingStep" });
      expect(result.gates.some((g) => g.reason === "noElement")).toBe(false);
      expect(result.verdict.nextCheck).not.toBe("sendSupport");
    });

    it("SEL-10: an element below the view is no fault of a step that scrolls to it, or that shows outside the viewport (use-attached-step.controller.ts:25-46)", async () => {
      const below = {
        "#tour-start": [
          top(test(1, { chosen: { rendered: true, inViewport: false } })),
        ],
      };
      const first = async (extra: Record<string, unknown>) => {
        const evidence = withSteps();
        const steps = structuredClone(tourSteps) as Array<
          Record<string, unknown>
        >;
        Object.assign(steps[0] as Record<string, unknown>, extra);
        evidence.files[TOUR_FILE] = {
          ...evidence.files[TOUR_FILE],
          json: steps,
        } as never;
        return diagnoseElementNotFound(
          { ...evidence, playerRelease: "5.2.5" },
          { kind: "workflow", query: "Take a tour", step: 1 },
          probe(below),
        );
      };
      const lookupOf = (r: Awaited<ReturnType<typeof first>>) =>
        r.gates.find((g) => g.id === "lookup");

      const scrolls = await first({ scrollToElement: true });
      expect(lookupOf(scrolls)).toMatchObject({
        status: "pass",
        reason: "outOfViewHandled",
      });
      expect(scrolls.verdict.causes).toEqual([]);
      expect(scrolls.verdict).toMatchObject({
        nextCheck: "checkStepTiming",
        stepWait: "8 s",
      });
      expect(transcriptOf(scrolls)).toContain("The wait here is 8 s.");

      const shown = await first({
        scrollToElement: false,
        showWhenOutsideViewPort: true,
      });
      expect(lookupOf(shown)?.reason).toBe("outOfViewHandled");

      const off = await first({ scrollToElement: false });
      expect(off.verdict.causes[0]).toMatchObject({
        ruleId: "SEL-10",
        params: { variant: "autoScrollOff" },
      });
      expect(off.verdict.causes[0]?.fix).toContain("Auto scroll to balloon");
    });

    it("reports steps that match nothing here as information unless the step is named", async () => {
      const run = probe({ "#tour-start": [top(test(1))] });

      const all = await diagnoseElementNotFound(
        withSteps(),
        { kind: "workflow", query: "Take a tour" },
        run,
      );
      const named = await diagnoseElementNotFound(
        withSteps(),
        { kind: "workflow", query: "Take a tour", step: 2 },
        run,
      );

      expect(all.verdict).toMatchObject({
        status: "candidates",
        nextCheck: "nameStep",
      });
      expect(
        all.gates
          .filter((g) => g.reason === "noMatchHere")
          .map((g) => g.params.n),
      ).toEqual([2, 3]);
      expect(named.verdict.causes[0]).toMatchObject({
        ruleId: "SEL-07",
        cardPageId: "1496351578",
        params: { part: "step", n: 2 },
      });
    });

    it("reads an unnamed step whose shadow host is missing as one on another page, and a named one as a fail", async () => {
      const evidence = withSteps();
      const steps = structuredClone(tourSteps) as Rec[];
      ((steps[1] as Rec).element as Rec).shadowRootSelectors = ["x-nav"];
      (evidence.files[TOUR_FILE] as Rec).json = steps;
      const broken = [
        top(test(0, { brokenHostIndex: 0, brokenHostCause: "missing" })),
      ];
      const run = probe({
        "#tour-start": [top(test(1))],
        "nav a.reports": broken,
      });

      const all = await diagnoseElementNotFound(
        evidence,
        { kind: "workflow", query: "Take a tour" },
        run,
      );
      const named = await diagnoseElementNotFound(
        evidence,
        { kind: "workflow", query: "Take a tour", step: 2 },
        run,
      );

      expect(
        all.gates.find((g) => g.id === "lookup" && g.params.n === 2),
      ).toMatchObject({ status: "info", reason: "noMatchHere" });
      expect(all.verdict.nextCheck).toBe("nameStep");
      expect(named.verdict.causes[0]).toMatchObject({ ruleId: "SEL-13" });
    });

    it("mentions a step's 1 s retry only for a workflow when shadow DOM support is off", async () => {
      const evidence = withSteps();
      const steps = structuredClone(tourSteps) as Rec[];
      ((steps[0] as Rec).element as Rec).shadowRootSelectors = ["x-app"];
      (evidence.files[TOUR_FILE] as Rec).json = steps;
      const appData = evidence.files["app-data.json"] as Rec;
      ((appData.json as Rec).config as Rec).domConfig = {
        enableShadowDOMSupport: false,
      };

      const result = await diagnoseElementNotFound(
        evidence,
        { kind: "workflow", query: "Take a tour", step: 1 },
        probe({ "#tour-start": [top(test(1))] }),
      );

      expect(result.verdict.causes[0]).toMatchObject({
        ruleId: "SEL-17",
        params: { variant: "workflow" },
      });
      expect(result.verdict.causes[0]?.summary).toContain("1 s retry");
    });

    it("names a step the file does not have", async () => {
      const result = await diagnoseElementNotFound(
        withSteps(),
        { kind: "workflow", query: "Take a tour", step: 9 },
        probe(),
      );

      expect(result.gates.at(-1)).toMatchObject({
        reason: "stepNotFound",
        params: { count: 3, step: 9 },
      });
    });
  });

  it("stops before any lookup for a kind with no element, an unpublished item or several matches", async () => {
    const run = probe();
    const announcement = await diagnoseElementNotFound(
      files(),
      { kind: "announcement", query: "x" },
      run,
    );
    const missing = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "No such tooltip" },
      run,
    );
    const several = await diagnoseElementNotFound(
      files(),
      { kind: "workflow", query: "lead" },
      run,
    );

    expect(run).not.toHaveBeenCalled();
    expect(announcement.verdict.status).toBe("out_of_scope");
    expect(missing.gates.at(-1)?.reason).toBe("notPublished");
    expect(several.subject.matched).toHaveLength(2);
  });

  it("says a tooltip is not published when tooltip.json is an empty list, without probing", async () => {
    const run = probe();

    const result = await diagnoseElementNotFound(
      files((all) => {
        all["tooltip.json"] = [];
      }),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );

    expect(run).not.toHaveBeenCalled();
    expect(result.gates.map((g) => g.reason)).toEqual([
      "filesRead",
      "notPublished",
    ]);
  });

  it("says no tooltip has the name as typed when the one it checks only contains it", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source" },
      probe(),
    );

    expect(result.namedAs).toEqual({
      typed: "Lead source",
      name: "Lead source help",
    });
  });

  it("says the player rejects tooltip.json when it answers 200 with a body that is not a list, without probing", async () => {
    const run = probe();
    const all = capture() as Record<string, unknown>;
    all["tooltip.json"] = { message: "Access Denied" };

    const result = await diagnoseElementNotFound(
      withSchemaDrops(evidenceFrom(all as never)),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );

    expect(run).not.toHaveBeenCalled();
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["SCH-02"]);
    expect(result.gates.map((g) => g.reason)).not.toContain("notPublished");
  });

  describe("screen tokens (N9)", () => {
    const TOKEN = "PRG-7731:claims-intake";
    const TOKEN_FUNCTION =
      "function (doc) { return 'PRG-7731:' + doc.title; } // secret-program";
    const one = { 'select[name="lead_source"]': [top(test(1))] };

    const gated = (screenTokenFunction?: string | null) =>
      files((all) => {
        (tooltip(all).element as Rec).screenToken = TOKEN;
        const appData = all["app-data.json"] as unknown as Rec;
        if (screenTokenFunction !== undefined) {
          (appData.config as Rec).domConfig = { screenTokenFunction };
        }
      });
    const screenGates = (result: { gates: Array<{ id: string }> }) =>
      result.gates.filter((g) => g.id === "screen");
    const expectNoTokenIn = (text: string) => {
      expect(text).not.toContain("PRG-7731");
      expect(text).not.toContain("claims-intake");
      expect(text).not.toContain("secret-program");
    };

    it("loads app-data.json and the application's languages with the item's file", () => {
      expect(elementFilesFor("tooltip")).toEqual([
        "tooltip.json",
        "app-data.json",
        "application-locales.json",
      ]);
    });

    it("leaves a picked element open when the application computes screen tokens, even when its selector matches one element", async () => {
      const result = await diagnoseElementNotFound(
        gated(TOKEN_FUNCTION),
        { kind: "tooltip", query: "Lead source help" },
        probe(one),
      );

      expect(result.gates.find((g) => g.id === "lookup")?.reason).toBe(
        "oneMatch",
      );
      expect(screenGates(result)).toEqual([
        expect.objectContaining({
          status: "unknown",
          reason: "screenGated",
          params: { part: "own", n: 1 },
        }),
      ]);
      expect(result.verdict).toMatchObject({
        status: "candidates",
        causes: [],
        nextCheck: "openItems",
      });
      expect(result.verdict.headline).toMatch(
        /finds exactly one rendered element on this page, but whether Apty uses it on the screen on display depends on a screen token/,
      );
      expect(result.notChecked).toContain("screen-token");
      const transcript = transcriptOf(result);
      expect(transcript).toContain("- Open: Its element is screen-gated");
      expectNoTokenIn(JSON.stringify(result));
      expectNoTokenIn(transcript);
    });

    it("keeps a cause found and adds the screen gate as an open item", async () => {
      const result = await diagnoseElementNotFound(
        gated(TOKEN_FUNCTION),
        { kind: "tooltip", query: "Lead source help" },
        probe(),
      );

      expect(result.verdict).toMatchObject({
        status: "cause_found",
        nextCheck: "openItems",
      });
      expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["SEL-07"]);
      expect(screenGates(result)).toHaveLength(1);
    });

    it("decides the screen gate when the token function is constant (A-3): the same token passes, another is the cause", async () => {
      const same = await diagnoseElementNotFound(
        gated(`() => '${TOKEN}'`),
        { kind: "tooltip", query: "Lead source help" },
        probe(one),
      );
      expect(screenGates(same)).toEqual([
        expect.objectContaining({
          status: "pass",
          reason: "screenTokenConstantMatch",
        }),
      ]);
      expect(same.notChecked).not.toContain("screen-token");

      const other = await diagnoseElementNotFound(
        gated("function (doc) { return 'PRG-7731:other-screen'; }"),
        { kind: "tooltip", query: "Lead source help" },
        probe(one),
      );
      expect(screenGates(other)).toEqual([
        expect.objectContaining({
          status: "fail",
          reason: "screenTokenConstantOther",
        }),
      ]);
      expect(other.verdict.causes.map((c) => c.ruleId)).toEqual(["SEL-14"]);
      expectNoTokenIn(JSON.stringify(same));
      expectNoTokenIn(JSON.stringify(other));
      expect(JSON.stringify(other)).not.toContain("other-screen");
    });

    it("leaves the screen gate open when redaction replaced the element's token", async () => {
      const redacted = files((all) => {
        (tooltip(all).element as Rec).screenToken = "<REDACTED>";
        ((all["app-data.json"] as unknown as Rec).config as Rec).domConfig = {
          screenTokenFunction: "() => 'PRG-7731:other-screen'",
        };
      });
      const result = await diagnoseElementNotFound(
        redacted,
        { kind: "tooltip", query: "Lead source help" },
        probe(one),
      );
      expect(screenGates(result)).toEqual([
        expect.objectContaining({ status: "unknown" }),
      ]);
      expect(result.verdict.causes.map((c) => c.ruleId)).not.toContain(
        "SEL-14",
      );
    });

    it("decides on the tokens the loader kept beside the redacted JSON (owner Q2), and writes neither out", async () => {
      const evidence = files((all) => {
        (tooltip(all).element as Rec).screenToken = "<REDACTED>";
        ((all["app-data.json"] as unknown as Rec).config as Rec).domConfig = {
          screenTokenFunction: "<REDACTED>",
        };
      });
      const tooltipFile = evidence.files["tooltip.json"];
      const appData = evidence.files["app-data.json"];
      if (!tooltipFile || !appData) throw new Error("fixture files");
      tooltipFile.localOnly = [
        { path: [0, "element", "screenToken"], value: TOKEN },
      ];
      appData.localOnly = [
        {
          path: ["config", "domConfig", "screenTokenFunction"],
          value: "function (doc) { return 'PRG-7731:other-screen'; }",
        },
      ];
      const result = await diagnoseElementNotFound(
        evidence,
        { kind: "tooltip", query: "Lead source help" },
        probe(one),
      );
      expect(screenGates(result)).toEqual([
        expect.objectContaining({
          status: "fail",
          reason: "screenTokenConstantOther",
        }),
      ]);
      expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["SEL-14"]);
      expectNoTokenIn(JSON.stringify(result));
      expectNoTokenIn(transcriptOf(result));
      expect(JSON.stringify(result)).not.toContain("other-screen");
    });

    it("says the player ignores the token when the application has no screen token function", async () => {
      for (const evidence of [gated(null), gated(""), gated()]) {
        const result = await diagnoseElementNotFound(
          evidence,
          { kind: "tooltip", query: "Lead source help" },
          probe(one),
        );

        expect(screenGates(result)).toEqual([
          expect.objectContaining({
            status: "info",
            reason: "screenTokenIgnored",
          }),
        ]);
        expect(result.verdict.status).toBe("no_cause_in_data");
        expect(result.notChecked).not.toContain("screen-token");
      }
    });

    it("says the token could not be checked when app-data.json was not read", async () => {
      const evidence = gated(TOKEN_FUNCTION);
      delete evidence.files["app-data.json"];

      const result = await diagnoseElementNotFound(
        evidence,
        { kind: "tooltip", query: "Lead source help" },
        probe(one),
      );

      expect(screenGates(result)).toEqual([
        expect.objectContaining({
          status: "unknown",
          reason: "screenTokenUnchecked",
        }),
      ]);
      expect(result.verdict).toMatchObject({
        status: "candidates",
        nextCheck: "reload",
      });
      expect(result.notChecked).toContain("screen-token");
      expectNoTokenIn(JSON.stringify(result));
      expectNoTokenIn(transcriptOf(result));
    });

    it("gates only picked elements: a CSS or XPath element's token never reaches the player", async () => {
      const evidence = files((all) => {
        const item = all["validation.json"]?.[0] as Rec;
        (item.element as Rec).screenToken = TOKEN;
        const disabled = (item.disableElement as Rec).elements as Rec[];
        (disabled[0] as Rec).screenToken = TOKEN;
        disabled.push({
          ...(disabled[0] as Rec),
          identificationType: "CSS",
          cssSelector: "input.email",
        });
        const appData = all["app-data.json"] as unknown as Rec;
        (appData.config as Rec).domConfig = {
          screenTokenFunction: TOKEN_FUNCTION,
        };
      });

      const result = await diagnoseElementNotFound(
        evidence,
        { kind: "validation", query: "Email format" },
        probe({
          "//input[@type='email']": [top(test(1))],
          'button[type="submit"]': [top(test(1))],
          "input.email": [top(test(1))],
        }),
      );

      expect(screenGates(result).map((g) => g.params)).toEqual([
        { part: "disabled", n: 1 },
      ]);
    });
  });

  it("asks to fix the Agent's own read when no Client was asked (owner C14)", async () => {
    const result = await diagnoseElementNotFound(
      {
        connection: {
          ok: false,
          failure: "apty_files_unread",
          message: "Apty's published files were not read.",
        },
        observedNames: [],
        files: {},
      },
      { kind: "tooltip", query: "Lead source help" },
      probe(),
    );

    expect(result.verdict.nextCheck).toBe("fixOwnRead");
  });

  it("names a Client it cannot reach", async () => {
    const result = await diagnoseElementNotFound(
      {
        connection: { ok: false, failure: "not_configured", message: "No ID" },
        observedNames: [],
        files: {},
      },
      { kind: "tooltip", query: "Lead source help" },
      probe(),
    );

    expect(result.verdict).toMatchObject({
      status: "no_data",
      nextCheck: "fixConnection",
    });
  });
});

describe("toolElementOf (Phase 2 step 4: the probe's answer for a tooltip, launcher or validation)", () => {
  const result = (gates: Partial<GateResult>[]) =>
    ({ packId: "element-not-found", gates }) as unknown as DiagnosisResult;
  const lookup = (
    status: GateResult["status"],
    reason: string,
    params: Record<string, unknown> = {},
  ): Partial<GateResult> => ({
    id: "lookup",
    status,
    reason: reason as GateResult["reason"],
    detail: `Its element: ${reason}`,
    params: { part: "own", n: 1, ...params },
  });

  it("reads the item's own element: one rendered match is shown, a match not rendered or out of view hidden", () => {
    expect(toolElementOf(result([lookup("pass", "oneMatch")]))).toEqual({
      element: "shown",
      seen: "Its element: oneMatch",
    });
    expect(
      toolElementOf(result([lookup("fail", "notRendered")]))?.element,
    ).toBe("hidden");
    expect(toolElementOf(result([lookup("fail", "outOfView")]))?.element).toBe(
      "hidden",
    );
    expect(
      toolElementOf(result([lookup("fail", "severalMatches", { rendered: 1 })]))
        ?.element,
    ).toBe("shown");
    expect(
      toolElementOf(result([lookup("fail", "severalMatches", { rendered: 0 })]))
        ?.element,
    ).toBe("hidden");
  });

  it("is absent when nothing matches where the player looks, and unknown when the probe could not tell", () => {
    for (const reason of [
      "noMatch",
      "frameScope",
      "framePathOther",
      "framePathDepth",
      "shadowScope",
      "brokenShadowHost",
      "invalidSelector",
    ]) {
      expect(toolElementOf(result([lookup("fail", reason)]))?.element).toBe(
        "absent",
      );
    }
    for (const reason of ["framesSilent", "cssRejected", "noPageToProbe"]) {
      expect(
        toolElementOf(result([lookup("unknown", reason)])),
      ).toBeUndefined();
    }
  });

  it("ignores a validation's disabled elements and a workflow's steps", () => {
    expect(
      toolElementOf(
        result([
          { ...lookup("fail", "noMatch"), params: { part: "disabled", n: 1 } },
          lookup("pass", "oneMatch"),
        ]),
      )?.element,
    ).toBe("shown");
    expect(
      toolElementOf(
        result([
          { ...lookup("pass", "oneMatch"), params: { part: "step", n: 1 } },
        ]),
      ),
    ).toBeUndefined();
  });

  describe("selectors that read the page's language (SEL-18)", () => {
    const localized = (
      element: Rec,
      locales: string[] = ["en", "fr"],
      enabled: string[] = [],
    ) =>
      files((all) => {
        const item = tooltip(all);
        item.element = { ...(item.element as Rec), ...element };
        item.locales = locales.map((locale) => ({
          locale,
          contentHTML: "<p>Help</p>",
        }));
        all["application-locales.json"] = enabled.map((localeCode) => ({
          localeCode,
          enabled: true,
        }));
      });
    const sel18 = (result: DiagnosisResult) =>
      result.gates.find((g) => g.ruleId === "SEL-18");

    it("notes a matching aria-label selector as a risk, not a cause, when the content has two languages", async () => {
      const result = await diagnoseElementNotFound(
        localized({ pickedSelector: 'button[aria-label="Save"]' }),
        { kind: "tooltip", query: "Lead source help" },
        probe({ 'button[aria-label="Save"]': [top(test(1))] }),
      );
      expect(sel18(result)).toMatchObject({
        status: "info",
        reason: "languageBound",
        params: { what: "aria-label", count: 2 },
      });
      expect(sel18(result)?.detail).toContain("It matches on this page");
      expect(result.verdict.status).toBe("no_cause_in_data");
      expect(JSON.stringify(result)).not.toContain("Save");
    });

    it("offers a text-only jQuery selection that was not run as a candidate, counting the enabled languages", async () => {
      const result = await diagnoseElementNotFound(
        localized(
          {
            identificationType: "JQUERY_SELECTION",
            jquerySelector: 'a:contains("Next")',
          },
          ["en"],
          ["en", "de"],
        ),
        { kind: "tooltip", query: "Lead source help" },
        probe({}),
      );
      expect(sel18(result)).toMatchObject({
        status: "unknown",
        params: { what: "visible text", count: 2 },
      });
      expect(result.verdict.status).toBe("candidates");
      expect(result.verdict.causes.map((c) => c.ruleId)).toContain("SEL-18");
    });

    it("adds the risk beside the no-match cause of an XPath on the element's text", async () => {
      const result = await diagnoseElementNotFound(
        localized({
          identificationType: "XPATH",
          xPath: "//button[normalize-space()='Enregistrer']",
        }),
        { kind: "tooltip", query: "Lead source help" },
        probe({}),
      );
      expect(sel18(result)?.status).toBe("unknown");
      expect(result.verdict.status).toBe("cause_found");
      expect(result.verdict.causes.map((c) => c.ruleId)).not.toContain(
        "SEL-18",
      );
    });

    it("says nothing for one language or a language-neutral selector", async () => {
      const one = await diagnoseElementNotFound(
        localized({ pickedSelector: 'button[title="Save"]' }, ["en"]),
        { kind: "tooltip", query: "Lead source help" },
        probe({}),
      );
      expect(sel18(one)).toBeUndefined();
      const neutral = await diagnoseElementNotFound(
        localized({}),
        { kind: "tooltip", query: "Lead source help" },
        probe({ 'select[name="lead_source"]': [top(test(1))] }),
      );
      expect(sel18(neutral)).toBeUndefined();
    });
  });
});

describe("Studio capture rows", () => {
  const LEAD = 'select[name="lead_source"]';
  const ask = {
    kind: "tooltip",
    query: "Lead source help",
    capture: true,
  } as const;

  function facts(
    overrides: Partial<CaptureFacts> = {},
    reach: Partial<CaptureFacts["reach"]> = {},
  ): CaptureFacts {
    return {
      positional: false,
      bareAttribute: false,
      levels: 1,
      sameAsStored: null,
      digitIdSkipped: false,
      ignoreRemoves: null,
      ...overrides,
      reach: {
        drawing: null,
        aptyUi: false,
        noInputField: false,
        cssHidden: false,
        hitPoints: 9,
        coveredBy: null,
        pickPoints: 9,
        pickedInstead: null,
        aboveHighlight: null,
        topLayer: false,
        ...reach,
      },
    };
  }

  const withFacts = (f: CaptureFacts, frame: Partial<FrameProbe> = {}) =>
    probe({ [LEAD]: [{ ...top(test(1, { capture: f })), ...frame }] });

  const capRows = (result: DiagnosisResult) =>
    result.gates.filter((g) => g.id === "capture");

  it("asks the frames for capture facts only with a capture question", async () => {
    const run = probe({ [LEAD]: [top(test(1))] });
    const plain = await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      run,
    );
    expect(run.mock.calls[0]?.[0]).not.toHaveProperty("capture");
    expect(capRows(plain)).toEqual([]);

    await diagnoseElementNotFound(files(), ask, run);
    expect(run.mock.calls[1]?.[0]).toMatchObject({
      selector: LEAD,
      capture: { schema: expect.any(Object) },
    });
    expect(run.mock.calls[1]?.[0]).not.toHaveProperty("capture.inputOnly");
  });

  it("names what covers the element as why Studio shows it Not visible, and still reads its selector", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(
        facts({ positional: true }, { hitPoints: 2, coveredBy: "div" }),
      ),
    );
    const cap03 = result.verdict.causes.find((c) => c.ruleId === "CAP-03");
    expect(cap03?.summary).toContain("only 2 of 9 points");
    expect(cap03?.summary).toContain("a <div>");
    expect(capRows(result).find((g) => g.ruleId === "CAP-01")?.reason).toBe(
      "capturePositional",
    );
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("stops at a blob: frame, where Studio's scripts never run, and skips the selector rows", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(facts(), { opaqueScheme: "blob" }),
    );
    expect(capRows(result).some((g) => g.ruleId === "CAP-01")).toBe(false);
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("CAP-03");
    expect(capRows(result).find((g) => g.ruleId === "CAP-03")?.reason).toBe(
      "captureOpaqueFrame",
    );
  });

  it("notes a positional selector without making it a cause", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(facts({ positional: true, sameAsStored: false })),
    );
    const reasons = capRows(result).map((g) => g.reason);
    expect(reasons).toEqual(
      expect.arrayContaining([
        "captureVisible",
        "capturePositional",
        "captureDiffers",
      ]),
    );
    expect(
      result.verdict.causes.filter((c) => c.ruleId.startsWith("CAP")),
    ).toEqual([]);
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("makes an ignore condition that strips a steady attribute a candidate, and a generated one only a note", async () => {
    const steady = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(
        facts({ ignoreRemoves: { attribute: "name", dynamic: false } }),
      ),
    );
    expect(steady.verdict.status).toBe("candidates");
    expect(steady.verdict.causes.map((c) => c.ruleId)).toContain("CAP-02");
    expect(steady.verdict.nextCheck).toBe("reloadAndRetest");

    const generated = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(facts({ ignoreRemoves: { attribute: "id", dynamic: true } })),
    );
    expect(capRows(generated).find((g) => g.ruleId === "CAP-02")?.reason).toBe(
      "captureIgnoreRemovesDynamic",
    );
    expect(generated.verdict.causes.some((c) => c.ruleId === "CAP-02")).toBe(
      false,
    );
  });

  it("hands over to Studio's own log when the page side is clean", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(facts({ sameAsStored: true })),
    );
    const studio = result.gates.find((g) => g.ruleId === "CAP-07");
    expect(studio?.reason).toBe("captureStudioSide");
    expect(result.verdict.nextCheck).toBe("studioLog");
  });

  it("names what a click picks when it never lands on the element", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(
        facts(
          {},
          { pickPoints: 0, pickedInstead: { tag: "div", relation: "parent" } },
        ),
      ),
    );
    const lands = capRows(result).find(
      (g) => g.reason === "captureLandsElsewhere",
    );
    // R1-M4: the main answer to "Studio picks the wrong element" is a candidate, and CAP-07 does not hand over.
    expect(lands?.status).toBe("unknown");
    expect(lands?.detail).toContain("use Narrow");
    expect(result.verdict.status).toBe("candidates");
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("CAP-03");
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("R1-M4: an element out of view is ? (scroll it into view), and CAP-07 does not hand over", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      withFacts(facts({}, { hitPoints: null })),
    );
    expect(capRows(result).find((g) => g.ruleId === "CAP-03")).toMatchObject({
      status: "unknown",
      reason: "captureNotInView",
    });
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("reads no selector rows when the Agent cannot run a DOM setting Studio captures under", async () => {
    const withFunction = files((all) => {
      const app = all["app-data.json"] as unknown as Rec;
      app.config = { domConfig: { ignoreSelectorIdFunction: "(n) => false" } };
    });
    const result = await diagnoseElementNotFound(
      withFunction,
      ask,
      withFacts(facts({ positional: true, sameAsStored: false })),
    );
    expect(
      capRows(result)
        .filter((g) => g.ruleId !== "CAP-03")
        .map((g) => g.reason),
    ).toEqual(["captureReplayPartial"]);
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("notes a CSS element's missing screen token only when the application has a screen-token function", async () => {
    const cssLead = (edit?: (app: Rec) => void) =>
      files((all) => {
        const element = tooltip(all).element as Rec;
        element.identificationType = "CSS";
        element.cssSelector = LEAD;
        if (edit) edit(all["app-data.json"] as unknown as Rec);
      });
    const plain = await diagnoseElementNotFound(
      cssLead(),
      ask,
      withFacts(facts()),
    );
    expect(plain.gates.some((g) => g.ruleId === "CAP-05")).toBe(false);
    const tokens = await diagnoseElementNotFound(
      cssLead((app) => {
        app.config = { domConfig: { screenTokenFunction: "() => 'a'" } };
      }),
      ask,
      withFacts(facts()),
    );
    expect(tokens.gates.some((g) => g.ruleId === "CAP-05")).toBe(true);
  });

  it("adds no capture row when the selector matches nothing: the lookup rows explain the miss", async () => {
    const result = await diagnoseElementNotFound(files(), ask, probe({}));
    expect(capRows(result)).toEqual([]);
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("says the facts were not read when the content script sent none", async () => {
    const result = await diagnoseElementNotFound(
      files(),
      ask,
      probe({ [LEAD]: [top(test(1))] }),
    );
    expect(capRows(result).map((g) => g.reason)).toEqual(["captureNotRead"]);
    expect(result.gates.some((g) => g.ruleId === "CAP-07")).toBe(false);
  });

  it("says the DOM settings are unknown when app-data was not read", async () => {
    const evidence = files();
    const appData = evidence.files["app-data.json"];
    if (appData)
      evidence.files["app-data.json"] = {
        ...appData,
        status: "missing",
      } as typeof appData;
    const run = probe({ [LEAD]: [top(test(1, { capture: facts() }))] });
    const result = await diagnoseElementNotFound(evidence, ask, run);
    expect(run.mock.calls[0]?.[0]).not.toHaveProperty("capture");
    expect(capRows(result).map((g) => g.reason)).toEqual(["captureNoConfig"]);
  });

  it("fails every lookup on Ignore Selector conditions that do not compile, with or without a capture question", async () => {
    const broken = files((all) => {
      const app = all["app-data.json"] as unknown as Rec;
      app.config = {
        domConfig: {
          ignoreElementSelectionConditions: {
            type: "condition",
            operator: "regex",
            left: { kind: "var", source: "attribute", key: "id" },
            right: { kind: "literal", value: "(" },
          },
        },
      };
    });
    const result = await diagnoseElementNotFound(
      broken,
      { kind: "tooltip", query: "Lead source help" },
      probe({ [LEAD]: [top(test(1))] }),
    );
    const cap02 = result.verdict.causes.find((c) => c.ruleId === "CAP-02");
    expect(cap02?.summary).toContain("do not compile");
    expect(cap02?.summary).toContain('id regex "("');
    expect(cap02?.fix).toContain("not a valid one");
    expect(cap02?.fix).not.toMatch(/\b(?:then )?publish\b/);
    const asked = await diagnoseElementNotFound(
      broken,
      ask,
      withFacts(facts({ sameAsStored: true })),
    );
    expect(capRows(asked).map((g) => g.ruleId)).toEqual(["CAP-02"]);
    expect(result.gates.find((g) => g.ruleId === "CAP-02")?.reason).toBe(
      "ignoreRulesDoNotParse",
    );
  });

  it("R1-C CAP-02: names a non-regex value with a backslash that does not form a valid escape", async () => {
    const broken = files((all) => {
      const app = all["app-data.json"] as unknown as Rec;
      app.config = {
        domConfig: {
          ignoreElementSelectionConditions: {
            type: "condition",
            operator: "eq",
            left: { kind: "var", source: "attribute", key: "id" },
            right: { kind: "literal", value: "a\\xZZ" },
          },
        },
      };
    });
    const result = await diagnoseElementNotFound(
      broken,
      { kind: "tooltip", query: "Lead source help" },
      probe({ [LEAD]: [top(test(1))] }),
    );
    const cap02 = result.verdict.causes.find((c) => c.ruleId === "CAP-02");
    expect(cap02?.fix).toContain(
      "a backslash that does not form a valid escape, or a line break",
    );
  });
});

describe("ADM5-03 on the target: Ignore DOM events conditions and the elements above it (section E)", () => {
  const LEAD_SELECTOR = 'select[name="lead_source"]';
  const nodeRunner: RegexRunner = {
    test: async (pattern, value) => {
      try {
        return new RegExp(pattern).test(value) ? "match" : "no_match";
      } catch {
        return "invalid";
      }
    },
    close: () => undefined,
  };
  const ignoring = (...children: Rec[]) =>
    files((all) => {
      const app = all["app-data.json"] as unknown as Rec;
      app.config = {
        ...(app.config as Rec),
        domConfig: {
          ignoreDomChangeConditions: {
            type: "group",
            operator: "OR",
            children,
          },
        },
      };
    });
  const condition = (key: string, operator: string, value: unknown): Rec => ({
    type: "condition",
    operator,
    left: { kind: "var", source: "attribute", key },
    right: { kind: "literal", value },
  });
  const ancestors: StoredElementTest["ancestors"] = [
    { tag: "select", attributes: [["id", "lead-source"]] },
    { tag: "div", attributes: [["class", "form-row live-region"]] },
    { tag: "main", attributes: [["id", "app"]] },
    { tag: "body", attributes: [["class", "dark"]] },
    { tag: "html", attributes: [] },
  ];
  const run = (evidence: ReturnType<typeof files>, runner = nodeRunner) => {
    const read = probe({
      [LEAD_SELECTOR]: [top(test(1, { ancestors }))],
    });
    return diagnoseElementNotFound(
      evidence,
      { kind: "tooltip", query: "Lead source help" },
      read,
      runner,
    ).then((result) => ({ result, read }));
  };
  const rows = (result: DiagnosisResult) =>
    result.gates.filter((g) => g.ruleId === "ST5-ADM5-03");

  it("asks the frame for the ancestors only when there are conditions", async () => {
    const { read } = await run(ignoring(condition("id", "eq", "nothing")));
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({ ancestors: { attributes: ["id"] } }),
    );
    const plain = probe({ [LEAD_SELECTOR]: [top(test(1))] });
    await diagnoseElementNotFound(
      files(),
      { kind: "tooltip", query: "Lead source help" },
      plain,
    );
    expect(plain).not.toHaveBeenCalledWith(
      expect.objectContaining({ ancestors: expect.anything() }),
    );
  });

  it("makes a condition matching an element above the target a candidate, its regular expression run in the worker", async () => {
    const { result } = await run(
      ignoring(condition("class", "regex", "live-?region")),
    );
    expect(rows(result)).toMatchObject([
      {
        status: "unknown",
        reason: "ignoreDomAncestor",
        params: {
          element: "<div.form-row.live-region>",
          condition: 'class regex "live-?region"',
        },
      },
    ]);
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("ST5-ADM5-03");
  });

  it("R2-M3: a condition matching <body> is a match, never a pass; nothing matching passes, and a worker that did not run is not known", async () => {
    const body = rows(
      (await run(ignoring(condition("class", "eq", "dark")))).result,
    );
    expect(body).toMatchObject([
      {
        status: "unknown",
        reason: "ignoreDomAncestor",
        params: { element: "<body.dark>" },
      },
    ]);
    expect(body[0]?.detail).toContain("above every element");
    expect(
      rows((await run(ignoring(condition("class", "eq", "light")))).result),
    ).toMatchObject([{ status: "pass", reason: "ignoreDomClear" }]);
    const unavailable: RegexRunner = {
      test: async () => "unavailable",
      close: () => undefined,
    };
    expect(
      rows(
        (await run(ignoring(condition("class", "regex", "live")), unavailable))
          .result,
      ),
    ).toMatchObject([{ status: "unknown", reason: "ignoreDomUnchecked" }]);
  });

  it("R2-M11: a cut value or a walk that stopped short is not known, never a pass", async () => {
    const cutRead = (overrides: Partial<StoredElementTest>) =>
      diagnoseElementNotFound(
        ignoring(condition("class", "contains", "is-loading")),
        { kind: "tooltip", query: "Lead source help" },
        probe({ [LEAD_SELECTOR]: [top(test(1, overrides))] }),
        nodeRunner,
      );
    const cutValue = await cutRead({
      ancestors: [
        { tag: "select", attributes: [] },
        { tag: "div", attributes: [["class", "x".repeat(2000)]], cut: true },
        { tag: "body", attributes: [] },
      ],
    });
    expect(rows(cutValue)).toMatchObject([
      { status: "unknown", reason: "ignoreDomUnchecked" },
    ]);
    const cutWalk = await cutRead({
      ancestors: [{ tag: "select", attributes: [] }],
      ancestorsCut: true,
    });
    expect(rows(cutWalk)).toMatchObject([
      { status: "unknown", reason: "ignoreDomUnchecked" },
    ]);
    expect(rows(cutWalk)[0]?.detail).toContain("too long to read in full");
  });

  it("R2-m21: an SVG attribute name keeps its case, as the player's getAttribute does", async () => {
    const result = await diagnoseElementNotFound(
      ignoring(condition("viewBox", "eq", "0 0 10 10")),
      { kind: "tooltip", query: "Lead source help" },
      probe({
        [LEAD_SELECTOR]: [
          top(
            test(1, {
              ancestors: [
                { tag: "rect", attributes: [] },
                { tag: "svg", attributes: [["viewBox", "0 0 10 10"]] },
                { tag: "body", attributes: [] },
                { tag: "html", attributes: [] },
              ],
            }),
          ),
        ],
      }),
      nodeRunner,
    );
    expect(rows(result)).toMatchObject([
      { status: "unknown", reason: "ignoreDomAncestor" },
    ]);
  });

  it("R2-m22: a match on the target itself says changes to it or inside it, not its appearing", async () => {
    const { result } = await run(
      ignoring(condition("id", "eq", "lead-source")),
    );
    const [row] = rows(result);
    expect(row?.detail).toContain("every change to it or inside it");
    expect(row?.detail).not.toContain("when the element appears");
  });
});

describe("R2-m9 (coverage): a step shown outside the viewport, through the element check", () => {
  const covered = {
    positional: false,
    bareAttribute: false,
    levels: 1,
    sameAsStored: null,
    digitIdSkipped: false,
    ignoreRemoves: null,
    reach: {
      drawing: null,
      aptyUi: false,
      noInputField: false,
      cssHidden: false,
      hitPoints: 3,
      coveredBy: "div",
      coverFixed: false,
      pickPoints: 0,
      pickedInstead: null,
      droppedPoints: 0,
      droppedOn: null,
      aboveHighlight: null,
      topLayer: false,
    },
  } as CaptureFacts;

  const run = (outside: boolean) => {
    const evidence = files();
    const steps = structuredClone(tourSteps) as Array<Record<string, unknown>>;
    (steps[0] as Record<string, unknown>).showWhenOutsideViewPort = outside;
    evidence.observedNames.push(TOUR_FILE);
    evidence.files[TOUR_FILE] = {
      name: TOUR_FILE,
      status: "ok",
      httpStatus: 200,
      json: steps,
    };
    return diagnoseElementNotFound(
      evidence,
      { kind: "workflow", query: "Take a tour", step: 1, capture: true },
      probe({ "#tour-start": [top(test(1, { capture: covered }))] }),
    );
  };
  const coveredRow = (result: DiagnosisResult) =>
    result.gates.find((g) => g.reason === "captureCovered");

  it("makes the covered row info when the step skips the player's hit test, and a cause when it does not", async () => {
    expect(coveredRow(await run(true))?.status).toBe("info");
    expect(coveredRow(await run(false))?.status).toBe("fail");
  });
});
