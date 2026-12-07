import { describe, expect, it } from "vitest";
import { canonicalJson } from "./canonical-json.js";

describe("canonicalJson", () => {
  it("sorts keys at every level and drops undefined values", () => {
    expect(
      canonicalJson({ z: 1, a: { y: "é", b: [true] }, u: undefined }),
    ).toBe('{"a":{"b":[true],"y":"é"},"z":1}');
  });
});
