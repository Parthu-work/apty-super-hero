import { describe, expect, it } from "vitest";
import type { ShadowRead4x } from "../probes/shadow-4x";
import {
  cssShadowRow4x,
  livesInShadow4x,
  pickedShadowRows4x,
  type StepShadow4x,
  shadowSupportRow4x,
} from "./shadow-4x";

const MISSING = 'the step is required, so the player shows "WorkFlow Error"';

const read = (over: Partial<ShadowRead4x> = {}): ShadowRead4x => ({
  brokenHost: null,
  state: "present",
  openMatches: 0,
  closedMatches: 0,
  ...over,
});

const picked = (
  r: ShadowRead4x | undefined,
  over: Partial<StepShadow4x> = {},
): StepShadow4x => ({
  step: {
    id: 3,
    elementIdentificationType: 1,
    attachTo: "button.go",
    shadowRoots: ["x-shell", "x-form"],
  },
  where: "Step 3",
  read: r,
  mode: "extension",
  fallback: false,
  dynamic: false,
  missing: MISSING,
  ...over,
});

const css = (r: ShadowRead4x | undefined, over: Partial<StepShadow4x> = {}) =>
  picked(r, {
    step: { id: 1, elementIdentificationType: 3, CSS: "#name" },
    ...over,
  });

describe("pickedShadowRows4x (F4-89)", () => {
  it("passes a chain that opens its roots onto the element, and leaves a miss inside them a candidate", () => {
    expect(pickedShadowRows4x(picked(read()))[0]?.status).toBe("pass");
    const miss = pickedShadowRows4x(picked(read({ state: "absent" })))[0];
    expect(miss).toMatchObject({ status: "unknown", candidate: true });
    expect(miss?.reason).toContain("WorkFlow Error");
  });

  it("fails a closed root with a fix that does not send the author back to Studio", () => {
    const [closed] = pickedShadowRows4x(
      picked(
        read({
          brokenHost: { index: 1, cause: "closed" },
          state: "absent",
          closedMatches: 1,
        }),
        { mode: "injected", fallback: true },
      ),
    );
    expect(closed).toMatchObject({ ruleId: "FL4-F4-89", status: "fail" });
    expect(closed?.label).toContain("shadow host 2 of 2");
    expect(closed?.fix).toContain("does not help");
    expect(closed?.fix).toContain("open mode");
  });

  it("fails a missing host, naming a rename when the element sits in another root, and the document fallback", () => {
    const [renamed] = pickedShadowRows4x(
      picked(
        read({
          brokenHost: { index: 0, cause: "missing" },
          state: "absent",
          openMatches: 1,
        }),
      ),
    );
    const [notYet] = pickedShadowRows4x(
      picked(
        read({ brokenHost: { index: 0, cause: "missing" }, state: "absent" }),
      ),
    );
    expect(renamed).toMatchObject({ status: "fail" });
    expect(renamed?.reason).toContain("probably renamed");
    expect(renamed?.reason).toContain("whole document");
    expect(notYet?.reason).toContain("may not be rendered yet");
  });

  it("fails a rootless host even with the dynamic element search on, which searches the same fallback root", () => {
    const [row] = pickedShadowRows4x(
      picked(
        read({ brokenHost: { index: 0, cause: "noRoot" }, state: "absent" }),
        { dynamic: true },
      ),
    );
    expect(row).toMatchObject({ status: "fail" });
    expect(row?.label).toContain("no shadow root");
    expect(row?.reason).not.toContain("dynamic");
  });

  it("gives a missing host whose element sits only behind a closed root the closed-root fix, not a rename", () => {
    const [row] = pickedShadowRows4x(
      picked(
        read({
          brokenHost: { index: 0, cause: "missing" },
          state: "absent",
          closedMatches: 2,
        }),
      ),
    );
    expect(row).toMatchObject({ status: "fail" });
    expect(row?.reason).toContain("closed shadow root");
    expect(row?.reason).not.toContain("renamed");
    expect(row?.fix).toContain("does not help");
  });

  it("does not fail a closed root when the document fallback or the shadow-DOM fallback finds an element", () => {
    const [fromDocument] = pickedShadowRows4x(
      picked(
        read({ brokenHost: { index: 1, cause: "closed" }, state: "present" }),
      ),
    );
    expect(fromDocument).toMatchObject({ status: "unknown", candidate: true });
    expect(fromDocument?.reason).toContain("its root is closed");
    expect(fromDocument?.fix).toContain("does not help");
    const [fromOpenRoot] = pickedShadowRows4x(
      picked(
        read({
          brokenHost: { index: 1, cause: "closed" },
          state: "absent",
          openMatches: 1,
        }),
        { mode: "injected", fallback: true },
      ),
    );
    expect(fromOpenRoot?.status).toBe("info");
  });

  it("says the injected player's shadow-DOM fallback rescues a broken chain only when it is on and the element is in an open root", () => {
    const broken = read({
      brokenHost: { index: 0, cause: "missing" },
      state: "absent",
      openMatches: 1,
    });
    expect(
      pickedShadowRows4x(
        picked(broken, { mode: "injected", fallback: true }),
      )[0]?.status,
    ).toBe("info");
    expect(
      pickedShadowRows4x(
        picked(broken, { mode: "extension", fallback: true }),
      )[0]?.status,
    ).toBe("fail");
  });

  it("does not pass an element the player took from the document after the chain broke", () => {
    const [row] = pickedShadowRows4x(
      picked(
        read({ brokenHost: { index: 0, cause: "missing" }, state: "present" }),
      ),
    );
    expect(row).toMatchObject({ status: "unknown", candidate: true });
    expect(row?.reason).toContain("probably not the one picked");
  });

  it("leaves a host whose custom element is not defined yet a candidate about timing", () => {
    const [row] = pickedShadowRows4x(
      picked(
        read({
          brokenHost: { index: 0, cause: "notUpgraded" },
          state: "absent",
        }),
      ),
    );
    expect(row).toMatchObject({ status: "unknown", candidate: true });
    expect(row?.reason).toContain("every second");
  });

  it("says nothing without a read or without shadow hosts", () => {
    expect(pickedShadowRows4x(picked(undefined))).toEqual([]);
    expect(
      pickedShadowRows4x(
        picked(read(), {
          step: { id: 3, elementIdentificationType: 1, attachTo: "a" },
        }),
      ),
    ).toEqual([]);
  });
});

describe("cssShadowRow4x (F4-90)", () => {
  it("names the shadow root a CSS step's lookup does not search, and why, by mode and flag", () => {
    const inShadow = read({ state: "absent", openMatches: 2 });
    const extension = cssShadowRow4x(css(inShadow, { fallback: true }));
    const flagOff = cssShadowRow4x(css(inShadow, { mode: "injected" }));
    const searched = cssShadowRow4x(
      css(inShadow, { mode: "injected", fallback: true }),
    );
    expect(extension).toMatchObject({ status: "unknown", candidate: true });
    expect(extension?.reason).toContain("Extension player");
    expect(extension?.fix).toContain("element picker");
    expect(flagOff?.reason).toContain("that flag is off");
    expect(searched?.status).toBe("info");
  });

  it("gives an element only behind a closed root the closed-root fix", () => {
    const row = cssShadowRow4x(
      css(read({ state: "absent", closedMatches: 1 }), {
        mode: "injected",
        fallback: true,
      }),
    );
    expect(row?.label).toContain("closed shadow root");
    expect(row?.fix).toContain("does not help");
  });

  it("leaves the step's own row when the element is found or in no shadow root", () => {
    expect(cssShadowRow4x(css(read({ openMatches: 1 })))).toBeUndefined();
    expect(cssShadowRow4x(css(read({ state: "absent" })))).toBeUndefined();
    expect(cssShadowRow4x(css(undefined))).toBeUndefined();
  });
});

describe("livesInShadow4x and shadowSupportRow4x (F4-91)", () => {
  it("counts a picked step found through its open chain or the fallback, and a CSS step only through the fallback", () => {
    expect(livesInShadow4x(picked(read()))).toBe(true);
    expect(
      livesInShadow4x(
        picked(read({ brokenHost: { index: 0, cause: "closed" } }), {
          mode: "injected",
          fallback: true,
        }),
      ),
    ).toBe(false);
    expect(
      livesInShadow4x(
        picked(
          read({
            brokenHost: { index: 0, cause: "closed" },
            state: "absent",
            openMatches: 1,
          }),
          { mode: "injected", fallback: true },
        ),
      ),
    ).toBe(true);
    const cssInShadow = read({ state: "absent", openMatches: 1 });
    expect(livesInShadow4x(css(cssInShadow))).toBe(false);
    expect(
      livesInShadow4x(css(cssInShadow, { mode: "injected", fallback: true })),
    ).toBe(true);
  });

  it("is a candidate with support off, passes with it on, and says nothing when app-data was not read", () => {
    const heard = {
      change: "after",
      release: "4.29.17",
      from: "4.29.11",
    } as const;
    const off = shadowSupportRow4x("18515", ["Step 3"], false, heard);
    expect(off).toMatchObject({
      ruleId: "FL4-F4-91",
      status: "unknown",
      candidate: true,
    });
    expect(off?.reason).toContain("refreshed");
    expect(off?.fix).toContain("Enable shadow DOM support");
    expect(shadowSupportRow4x("18515", ["Step 3"], true, heard)?.status).toBe(
      "pass",
    );
    expect(
      shadowSupportRow4x("18515", ["Step 3"], undefined, heard),
    ).toBeUndefined();
    expect(shadowSupportRow4x("18515", [], false, heard)).toBeUndefined();
    expect(
      shadowSupportRow4x("18515", ["Step 3"], true, {
        change: "before",
        release: "4.29.6",
        from: "4.29.11",
      }),
    ).toMatchObject({ status: "unknown", candidate: true });
  });
});
