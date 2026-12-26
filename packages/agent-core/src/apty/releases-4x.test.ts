import { describe, expect, it } from "vitest";
import {
  ANNOUNCE_NO_SEGMENT_HIDDEN_FROM,
  changedIn4x,
  clientRelease4x,
  mayHaveWidgetSso,
} from "./releases-4x";

describe("4.x Client releases", () => {
  it("reads the first three parts of a Client version, and nothing but 4.x", () => {
    expect(clientRelease4x("4.29.17")).toBe("4.29.17");
    expect(clientRelease4x(" v4.29.17.3 ")).toBe("4.29.17");
    expect(clientRelease4x("4.29.17-tenant")).toBe("4.29.17");
    expect(clientRelease4x("5.2.5")).toBeUndefined();
    expect(clientRelease4x("4.29")).toBeUndefined();
    expect(clientRelease4x(undefined)).toBeUndefined();
  });

  it("splits before, after and unknown at the release", () => {
    const at = (release?: string) =>
      changedIn4x(release, ANNOUNCE_NO_SEGMENT_HIDDEN_FROM);
    expect(at("4.29.16")).toBe("before");
    expect(at("4.29.17")).toBe("after");
    expect(at("4.29.18.1")).toBe("after");
    expect(at(undefined)).toBe("unknown");
  });

  it("does not guess for 4.30.0, whose development code lacks the 4.29.x changes", () => {
    expect(changedIn4x("4.30.0", ANNOUNCE_NO_SEGMENT_HIDDEN_FROM)).toBe(
      "unknown",
    );
  });

  it("rules widget SSO out only for a release known to lack it", () => {
    expect(mayHaveWidgetSso("4.29.20")).toBe(false);
    expect(mayHaveWidgetSso("4.30.0")).toBe(true);
    expect(mayHaveWidgetSso(undefined)).toBe(true);
  });
});
