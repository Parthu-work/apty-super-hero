import { describe, expect, it } from "vitest";
import { html } from "./checks.js";

// CodeQL js/incomplete-multi-character-sanitization: one pass of <[^>]*>
// already leaves no tag (each match runs to the first ">"), so stripping
// until nothing changes reads every value as before.
describe("html (hasNonEmptyHTMLContent) on nested tags", () => {
  it.each([
    ["<<p>>", true],
    ["<scr<b>ipt>", true],
    ["<p><<br>></p>", true],
    ["<a<b>", false],
    ["<p>&nbsp;</p><br/>", false],
    ['<img src="x">', true],
  ])("reads %j as %s", (value, hasContent) => {
    const fault = html(value, "f");
    if (hasContent) expect(fault).toBeUndefined();
    else expect(fault).toMatchObject({ reason: "empty HTML" });
  });
});
