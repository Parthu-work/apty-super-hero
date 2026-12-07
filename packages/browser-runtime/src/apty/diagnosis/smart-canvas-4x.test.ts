import { beforeAll, describe, expect, it } from "vitest";
import { smartCanvasFindings } from "./smart-canvas-4x.js";

const evidenceWith = (html: string) =>
  ({
    files: {
      "launcher.json": {
        name: "launcher.json",
        status: "ok",
        json: [{ id: 1, launcherType: 5, templateId: 7 }],
      },
      "smart-canvas-templates.json": {
        name: "smart-canvas-templates.json",
        status: "ok",
        json: [{ id: 7, name: "FIXTURE welcome", templateHTML: html }],
      },
    },
  }) as unknown as Parameters<typeof smartCanvasFindings>[0];

const statuses = (html: string) =>
  smartCanvasFindings(evidenceWith(html), "18515", "18515").map((f) => [
    f.status,
    f.label,
  ]);

// CodeQL js/redos on the old TAG / ATTR regexes: nested quantifiers backtrack
// exponentially on a template's markup.
describe("smartCanvasFindings on hostile markup", () => {
  // The limits are about how the time grows with the markup, not the first
  // compile, which a loaded machine (the pre-push preflight) makes slow.
  beforeAll(() => {
    statuses(
      '<button data-flow-id="18515" data-step-id="1">x</button>'.repeat(50),
    );
  });

  it("reads the CodeQL input at 20 000 repeats in under 500 ms", () => {
    const html = `<A\t!=${'""\t!='.repeat(20_000)}`;
    const started = performance.now();
    expect(statuses(html)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  // Beyond the CodeQL input: sizes where the old reader takes seconds, with
  // the 500 ms the repo gives heavy inputs, as the coverage run is parallel.
  it("reads 8 000 buttons with no closing tag (all of MAX_HTML) in under 500 ms", () => {
    // Another flow's buttons: the time is the scan's, not 8 000 findings'.
    const html = '<button data-flow-id="1">'.repeat(8_000);
    const started = performance.now();
    expect(statuses(html)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("reads 25 000 unclosed tags, each inside the last one's attributes, in under 500 ms", () => {
    const html = "<a x".repeat(25_000);
    const started = performance.now();
    expect(statuses(html)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("reads a tag as before: quoted, unquoted and bare attributes, upper case, self-closing", () => {
    expect(
      statuses(
        `<BUTTON Data-Launch-Content=workflow data-flow-id='18515' disabled data-step-id="2"/>`,
      ),
    ).toEqual([
      ["pass", 'Template "FIXTURE welcome" has a button that starts this flow'],
    ]);
    expect(
      statuses(
        '<button data-launch-content="workflow" data-flow-id="18515" data-step-id="1"><i></i></BUTTON>',
      ),
    ).toEqual([
      [
        "fail",
        'Template "FIXTURE welcome": the element for this flow holds other elements',
      ],
    ]);
  });

  it("reads a quoted value with text after it as the old regex did: as an unquoted value", () => {
    expect(
      statuses('<button18515 data-flow-id="18515"</button>/> <i>'),
    ).toEqual([
      [
        "fail",
        'Template "FIXTURE welcome": the element for this flow is a <button18515>, not a <button>',
      ],
    ]);
  });

  it("reads no tag where the markup is not one", () => {
    expect(statuses('<button data-flow-id= ="18515">')).toEqual([]);
    expect(statuses('<button / data-flow-id="18515">')).toEqual([]);
    expect(statuses('<button data-flow-id="18515"')).toEqual([]);
    expect(statuses('< button data-flow-id="18515">')).toEqual([]);
  });
});
