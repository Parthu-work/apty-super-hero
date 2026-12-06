import { BUILT_IN_ASK_DAPTY } from "@apty/agent-core";
import {
  askDaptyKbOf,
  loadOrgPolicy,
  resetOrgPolicyForTests,
} from "@apty/browser-runtime/runtime/org-policy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installOrgPolicySource } from "./org-policy";

const managedGet = vi.fn();
const localGet = vi.fn();

describe("installOrgPolicySource", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetOrgPolicyForTests();
    vi.stubGlobal("chrome", {
      storage: {
        managed: { get: managedGet },
        local: { get: localGet },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });
  });

  afterEach(() => {
    resetOrgPolicyForTests();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps managed storage as the source outside an E2E build", async () => {
    managedGet.mockResolvedValue({ kbToModel: "approved" });
    localGet.mockResolvedValue({
      "apty-e2e-org-policy": { kbToModel: "off" },
    });
    installOrgPolicySource();
    expect(await loadOrgPolicy()).toEqual({
      kind: "active",
      policy: { kbToModel: "approved" },
    });
    expect(localGet).not.toHaveBeenCalled();
  });

  it("reads the test key in an E2E build", async () => {
    vi.stubEnv("VITE_APTY_E2E_POLICY_SEAM", "1");
    localGet.mockResolvedValue({
      "apty-e2e-org-policy": { redactionFloor: "strict" },
    });
    installOrgPolicySource();
    expect(await loadOrgPolicy()).toEqual({
      kind: "active",
      policy: { redactionFloor: "strict" },
    });
    expect(managedGet).not.toHaveBeenCalled();
  });

  const FAKE_KB = {
    aiBackendURL: "http://127.0.0.1:4005",
    kbTenantId: "0b7c2a2e-4c1d-4e59-9a55-1f7e1e3c0a11",
    kbApplicationIds: { "5.x": "6f9d1c3e-2b4a-4c8d-9e7f-0a1b2c3d4e5f" },
    envId: "prod",
    applicationType: "GENERIC",
  };

  it("asks the test key's fake ai-service in place of the built-in KB in an E2E build (owner U-2)", async () => {
    vi.stubEnv("VITE_APTY_E2E_POLICY_SEAM", "1");
    localGet.mockImplementation(async (key: string) =>
      key === "apty-e2e-ask-dapty" ? { [key]: FAKE_KB } : {},
    );
    installOrgPolicySource();
    expect(await askDaptyKbOf(await loadOrgPolicy())).toEqual(FAKE_KB);
  });

  it("always asks the built-in KB outside an E2E build", async () => {
    managedGet.mockResolvedValue({});
    localGet.mockResolvedValue({ "apty-e2e-ask-dapty": FAKE_KB });
    installOrgPolicySource();
    expect(await askDaptyKbOf(await loadOrgPolicy())).toBe(BUILT_IN_ASK_DAPTY);
    expect(localGet).not.toHaveBeenCalled();
  });
});
