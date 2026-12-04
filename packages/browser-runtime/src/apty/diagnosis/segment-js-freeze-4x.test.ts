import { describe, expect, it } from "vitest";
import {
  type SegmentJsFreezeInput,
  segmentJsFreezeFinding,
  segmentJsReply,
} from "./segment-js-freeze-4x";

const base: SegmentJsFreezeInput = {
  matchesApp: true,
  injected: false,
  playerRoot: "none",
  windowVarJs: true,
  ssoGated: false,
  segmentJs: { status: "ok", source: "return { team: 'sales' };" },
};
const run = (over: Partial<SegmentJsFreezeInput>) =>
  segmentJsFreezeFinding({ ...base, ...over });

describe("D-01 / SCR-13, the 4.x segment-js freeze", () => {
  it("D-01: a CSP that blocks segment-js is not a freeze; the segments see an empty object (window.var.js:33-53)", () => {
    const blocked = run({ cspBlocksEval: true });
    expect(blocked).toMatchObject({
      ruleId: "LD4-SCR-13",
      status: "unknown",
      candidate: true,
      evidence: expect.arrayContaining([
        "page CSP: no unsafe-eval, no inline scripts",
      ]),
    });
    expect(blocked?.reason).toMatch(
      /segment-js\.js does not hold the widget back: the page's CSP blocks unsafe-eval and inline scripts, so segment-js\.js cannot run and the player gets an empty object, so the segments' keys and Custom user IDs \(D-38\) read nothing/,
    );
    expect(blocked?.reason).not.toMatch(/D-01/);
  });

  it("D-01: a function or a plain value becomes {} (window.var.js:89-92), so it is no freeze", () => {
    for (const [source, what] of [
      ["return () => ({ team: 'sales' });", "a function"],
      ["return 'sales';", "a plain value"],
    ] as const) {
      const row = run({ segmentJs: { status: "ok", source } });
      expect(row).toMatchObject({ status: "unknown", candidate: true });
      expect(row?.reason).toContain(
        `segment-js.js returns ${what}, which the player replaces with an empty object, so the segments' keys and Custom user IDs (D-38) read nothing`,
      );
      expect(row?.reason).not.toMatch(/D-01|never/);
    }
  });

  it("D-01: an async script runs as the inline copy, so it is no freeze", () => {
    const row = run({
      segmentJs: {
        status: "ok",
        source: "const d = await fetch('/me'); return d;",
      },
    });
    expect(row?.status).toBe("unknown");
    expect(row?.reason).toMatch(/runs the inline copy of the script instead/);
    expect(row?.reason).not.toMatch(/D-01/);
  });

  it("D-01 stays a possible reason only where no reply comes: window.var.js absent, or a result that cannot be cloned (inferred)", () => {
    const absent = run({ windowVarJs: false, clientFound: true });
    expect(absent).toMatchObject({ status: "unknown", candidate: true });
    expect(absent?.reason).toMatch(
      /window\.var\.js is not on the page, so nothing answers segment-js and, with no segment active, the player waits for good \(D-01\)/,
    );
    const dom = run({
      segmentJs: { status: "ok", source: "return document.body;" },
    });
    expect(dom).toMatchObject({ status: "unknown", candidate: true });
    expect(dom?.reason).toMatch(
      /segment-js\.js returns a page object, which cannot be sent to the player; with the inline copy on the page both posts fail and no reply comes \(inferred\) \(D-01\)/,
    );
    // Under a CSP block the script never runs, so even a page object gives {}.
    expect(
      run({
        segmentJs: { status: "ok", source: "return document.body;" },
        cspBlocksEval: true,
      })?.reason,
    ).not.toMatch(/D-01/);
  });

  it("is only a candidate when segment-js is missing, empty or unread, or the CSP is not known", () => {
    for (const segmentJs of [
      { status: "missing" as const },
      { status: "empty" as const },
      { status: "unread" as const },
      { status: "ok" as const, source: "   " },
    ]) {
      expect(run({ segmentJs, cspBlocksEval: true })).toMatchObject({
        status: "unknown",
        candidate: true,
      });
    }
    expect(run({})).toMatchObject({ status: "unknown", candidate: true });
  });

  it("an isolation build: no freeze row, its container is the widget", () => {
    expect(
      run({ playerRoot: "isolated", cspBlocksEval: true }),
    ).toBeUndefined();
  });

  it('no extension on the page: "?" naming C-8 first, never a confirmed freeze', () => {
    const absent = run({
      windowVarJs: false,
      clientFound: false,
      cspBlocksEval: true,
    });
    expect(absent).toMatchObject({ status: "unknown", candidate: true });
    expect(absent?.reason).toMatch(
      /Possible reasons: the Apty Client is not running on this page \(C-8\); a 4\.x isolation build; the SSO login has not finished; the player is still starting/,
    );
  });

  it("an SSO-gated tenant stays a candidate", () => {
    expect(run({ ssoGated: true, cspBlocksEval: true })?.status).toBe(
      "unknown",
    );
  });

  it("gives no row when the page matches no application, is injected, or the widget rendered", () => {
    expect(run({ matchesApp: false })).toBeUndefined();
    expect(run({ injected: true })).toBeUndefined();
    expect(run({ playerRoot: "rendered" })).toBeUndefined();
  });

  it("SCR-14 reads what window.var.js sends back from the source alone", () => {
    expect(segmentJsReply("return document.body;")?.kind).toBe("none");
    expect(segmentJsReply("return () => 1;")?.kind).toBe("empty");
    expect(segmentJsReply("return 'sales';")?.kind).toBe("empty");
    expect(segmentJsReply("return await x();")?.kind).toBe("fallback");
    expect(segmentJsReply("return { team: 'sales' };")).toBeUndefined();
  });
});
