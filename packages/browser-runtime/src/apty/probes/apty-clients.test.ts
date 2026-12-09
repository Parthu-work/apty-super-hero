import { afterEach, describe, expect, it, vi } from "vitest";
import { clientCandidates } from "./apty-clients";

const ID4 = "b".repeat(32);
const ID5 = "a".repeat(32);
const SELF = "s".repeat(32);

const extension = (
  id: string,
  name: string,
  hostPermissions: string[] = [],
  enabled = true,
) => ({ id, name, hostPermissions, enabled, type: "extension" });

function stubChrome(granted: boolean, configured?: string) {
  vi.stubGlobal("chrome", {
    runtime: { id: SELF },
    storage: {
      local: {
        get: async () => ({
          "apty-integration-config": configured
            ? { clientExtensionId: configured }
            : {},
        }),
      },
    },
    permissions: { contains: async () => granted },
    management: {
      getAll: async () => [
        extension(ID4, "Apty Client", ["https://*.apty.io/*"]),
        extension(ID5, "Acme Guide", ["https://*.apty.ai/*"]),
        extension("c".repeat(32), "Apty Client (Dev)"),
        extension("d".repeat(32), "Apty Studio", ["https://*.apty.ai/*"]),
        extension(
          "e".repeat(32),
          "Apty Client",
          ["https://*.apty.io/*"],
          false,
        ),
        extension(SELF, "Apty Super Hero", ["https://*.apty.ai/*"]),
        extension("f".repeat(32), "Unrelated"),
      ],
    },
  });
}

describe("the Apty Clients known before the page is read (A-13, A-23)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("finds enabled Clients by host permission or name, never Studio or the Agent itself", async () => {
    stubChrome(true);
    expect(await clientCandidates()).toEqual([
      { id: ID4, version: "4.x", from: "management" },
      { id: ID5, version: "5.x", from: "management" },
      { id: "c".repeat(32), from: "management" },
    ]);
  });

  it("puts the configured Client first, with the version management shows for it", async () => {
    stubChrome(true, ID5);
    expect((await clientCandidates())[0]).toEqual({
      id: ID5,
      version: "5.x",
      from: "configured",
    });
    stubChrome(false, ID5);
    expect(await clientCandidates()).toEqual([{ id: ID5, from: "configured" }]);
  });
});
