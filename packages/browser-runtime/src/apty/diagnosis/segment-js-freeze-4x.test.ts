import { describe, expect, it } from "vitest";
import {
  type SegmentJsFreezeInput,
  segmentJsFreezeFinding,
  segmentJsResultProblem,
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
  it("is a confirmed cause only with a published segment-js and a CSP that blocks it", () => {
    expect(run({ cspBlocksEval: true })).toMatchObject({
      ruleId: "LD4-SCR-13",
      status: "fail",
      evidence: expect.arrayContaining([
        "page CSP: no unsafe-eval, no inline scripts",
      ]),
    });
  });

  it("is a confirmed cause with a result SCR-14 says cannot reach the player", () => {
    const async = run({
      segmentJs: {
        status: "ok",
        source: "const d = await fetch('/me'); return d;",
      },
    });
    expect(async?.status).toBe("fail");
    expect(async?.reason).toMatch(/async/);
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

  it("SCR-14 reads the result's shape from the source alone", () => {
    expect(segmentJsResultProblem("return document.body;")).toMatch(/DOM/);
    expect(segmentJsResultProblem("return () => 1;")).toMatch(/function/);
    expect(segmentJsResultProblem("return 'sales';")).toMatch(/plain value/);
    expect(segmentJsResultProblem("return { team: 'sales' };")).toBeUndefined();
  });
});
