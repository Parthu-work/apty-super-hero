import { describe, expect, it } from "vitest";
import type { ClientUpdate } from "../probes/client-update";
import { clientBuildFinding5x } from "./client-build-5x";
import { capture, evidenceFrom } from "./diagnosis-test-utils";

const run = (clientUpdate?: ClientUpdate) =>
  clientBuildFinding5x(
    { ...evidenceFrom(capture()), ...(clientUpdate ? { clientUpdate } : {}) },
    ["S-ADMIN"],
  );

describe("ADM5-02: the installed 5.x Client against the latest published build", () => {
  it("makes an installed Client older than its update file a candidate", () => {
    expect(
      run({ installed: "5.4.0.6", state: "read", published: "5.4.0.7" }),
    ).toMatchObject({
      ruleId: "LD5-ADM5-02",
      group: "Load",
      status: "unknown",
      candidate: true,
      label:
        "The installed Apty Client (5.4.0.6) is older than the tenant's latest published build (5.4.0.7)",
      evidence: ["Installed Apty Client: 5.4.0.6", "Its update file: 5.4.0.7"],
    });
  });

  it("R2-m18: a Client whose update file is another tenant's is not called this tenant's build", () => {
    const evidence = { ...evidenceFrom(capture()), tenantId: "tenant-t1" };
    const row = (tenant: string) =>
      clientBuildFinding5x(
        {
          ...evidence,
          clientUpdate: {
            installed: "5.4.0.7",
            state: "read",
            published: "5.4.0.7",
            tenant,
          },
        },
        ["S-ADMIN"],
      );
    expect(row("tenant-t2")).toMatchObject({
      status: "unknown",
      label:
        "Whether the installed Apty Client is this tenant's latest build is not known",
      reason: expect.stringContaining("may be another tenant's"),
    });
    expect(row("tenant-t1")?.label).toBe(
      "The installed Apty Client is the tenant's latest published build (5.4.0.7)",
    );
  });

  it("never passes the latest build: Admin may have changed a URL since, which no file shows", () => {
    const row = run({
      installed: "5.4.0.7",
      state: "read",
      published: "5.4.0.7",
    });
    expect(row?.status).toBe("info");
    expect(row?.reason).toContain("Package needs rebuilding");
  });

  it("says when it cannot tell, and gives no row without management", () => {
    expect(run({ installed: "5.4.0.7", state: "unread" })?.status).toBe(
      "unknown",
    );
    expect(run({ installed: "5.4.0.7", state: "not-apty" })).toMatchObject({
      status: "info",
      label:
        "The installed Apty Client does not update from Apty's update file",
    });
    expect(run()).toBeUndefined();
  });
});
