import { describe, expect, it } from "vitest";
import { adapterFor, versionFromIds } from "./index.js";

const UUID = "0f000000-0000-7000-8000-000000000000";

describe("versionFromIds", () => {
  it("reads UUIDs as 5.x and a short key with numbers as 4.x", () => {
    expect(
      versionFromIds({
        tenantId: UUID,
        applicationId: UUID,
        environmentId: UUID,
      }),
    ).toBe("5.x");
    expect(
      versionFromIds({
        tenantId: "yA87eWGa",
        applicationId: "7",
        environmentId: "1",
      }),
    ).toBe("4.x");
    expect(versionFromIds({ applicationId: "18515" })).toBe("4.x");
  });

  it("decides nothing for IDs that fit neither version, fit both, or are absent", () => {
    expect(versionFromIds({ tenantId: "yA87eWGa" })).toBe("4.x");
    expect(versionFromIds({ tenantId: UUID })).toBe("5.x");
    expect(
      versionFromIds({ tenantId: UUID, applicationId: "7" }),
    ).toBeUndefined();
    expect(versionFromIds({ tenantId: "a b" })).toBeUndefined();
    expect(versionFromIds({})).toBeUndefined();
  });
});

describe("adapterFor", () => {
  it("returns each version's adapter, with its own ID shapes", () => {
    expect(adapterFor("4.x").version).toBe("4.x");
    expect(adapterFor("5.x").idIssue({ tenantId: "yA87eWGa" })).toMatch(/UUID/);
    expect(adapterFor("4.x").idIssue({ environmentId: "x" })).toMatch(/number/);
    expect(
      adapterFor("4.x").idIssue({ tenantId: "k", applicationId: "7" }),
    ).toBeUndefined();
  });
});
