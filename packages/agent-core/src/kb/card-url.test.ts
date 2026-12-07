import { describe, expect, it } from "vitest";
import { kbCardUrl } from "./card-url.js";

describe("kbCardUrl", () => {
  it("links a page in its version's space, 5.x by default", () => {
    expect(kbCardUrl("1509786000", { aptyVersion: "4.x" })).toBe(
      "https://apty.atlassian.net/wiki/spaces/A4PKH/pages/1509786000",
    );
    expect(kbCardUrl("1496645690")).toBe(
      "https://apty.atlassian.net/wiki/spaces/A5PKH/pages/1496645690",
    );
    expect(kbCardUrl("7", { aptyVersion: "common" })).toBe(
      "https://apty.atlassian.net/wiki/spaces/JA/pages/7",
    );
  });
});
