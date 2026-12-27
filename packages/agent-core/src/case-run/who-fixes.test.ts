import { describe, expect, it } from "vitest";
import { whoFixes } from "./who-fixes.js";

describe("whoFixes", () => {
  it.each([
    ["In Studio, attach the visibility rule again and publish.", "author"],
    ["Fix the items listed in the row above, publish and reload.", "author"],
    ["In 4.x Admin, publish the application, then reload.", "admin"],
    [
      'In Admin, add the CSS to the theme "Blue", or choose the theme that has it in Studio.',
      "admin",
    ],
    ["Allow blob: in the page's CSP for the Apty player.", "appOwner"],
    [
      "If this tenant is not self-hosted, ask Apty to turn the SelfHosted feature flag off (it is not an Admin setting).",
      "apty",
    ],
    ["Update the Client to 4.29.11 or later.", "client"],
    ["Close the open dialog, reload and look again.", undefined],
  ])("%s → %s", (fix, who) => {
    expect(whoFixes(fix)).toBe(who);
  });
});
