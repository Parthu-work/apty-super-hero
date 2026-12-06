import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ChangeListener = (changes: object, areaName: string) => void;

const managedGet = vi.fn();
let changeListeners: ChangeListener[] = [];

vi.stubGlobal("chrome", {
  storage: {
    managed: { get: managedGet },
    onChanged: {
      addListener: (listener: ChangeListener) => changeListeners.push(listener),
      removeListener: (listener: ChangeListener) => {
        changeListeners = changeListeners.filter((l) => l !== listener);
      },
    },
  },
});

import { BUILT_IN_ASK_DAPTY } from "@apty/agent-core";
import {
  askDaptyKbOf,
  currentOrgPolicy,
  loadOrgPolicy,
  resetOrgPolicyForTests,
  setOrgPolicySource,
  watchOrgPolicy,
} from "./org-policy";

describe("org policy reader", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    changeListeners = [];
    resetOrgPolicyForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads managed storage: empty is none", async () => {
    managedGet.mockResolvedValue({});
    expect(await loadOrgPolicy()).toEqual({ kind: "none" });
    expect(managedGet).toHaveBeenCalledWith(null);
  });

  it("parses an active policy", async () => {
    managedGet.mockResolvedValue({ kbToModel: "approved" });
    expect(await loadOrgPolicy()).toEqual({
      kind: "active",
      policy: { kbToModel: "approved" },
    });
  });

  it("fails closed when the policy is malformed or cannot be read", async () => {
    managedGet.mockResolvedValue({ kbToModel: "approved", typo: true });
    expect(await loadOrgPolicy()).toEqual({
      kind: "invalid",
      reason: '"typo" is not a policy key',
    });
    resetOrgPolicyForTests();
    managedGet.mockRejectedValue(new Error("managed storage unavailable"));
    expect(await loadOrgPolicy()).toEqual({
      kind: "invalid",
      reason: "the policy could not be read: managed storage unavailable",
    });
  });

  it("is invalid (not read yet) before the first read completes", () => {
    managedGet.mockReturnValue(new Promise(() => {}));
    expect(currentOrgPolicy()).toMatchObject({ kind: "invalid" });
  });

  it("re-reads and notifies when managed storage changes", async () => {
    managedGet.mockResolvedValue({});
    await loadOrgPolicy();
    const seen = vi.fn();
    watchOrgPolicy(seen);
    managedGet.mockResolvedValue({ kbToModel: "approved" });
    for (const listener of changeListeners) listener({}, "local");
    expect(seen).not.toHaveBeenCalled();
    for (const listener of changeListeners) listener({}, "managed");
    await vi.waitFor(() =>
      expect(seen).toHaveBeenCalledWith({
        kind: "active",
        policy: { kbToModel: "approved" },
      }),
    );
    expect(currentOrgPolicy()).toEqual({
      kind: "active",
      policy: { kbToModel: "approved" },
    });
  });

  describe("askDaptyKbOf (owner U-2)", () => {
    const FAKE = {
      aiBackendURL: "http://127.0.0.1:4005",
      kbTenantId: "0b7c2a2e-4c1d-4e59-9a55-1f7e1e3c0a11",
      kbApplicationIds: { "5.x": "6f9d1c3e-2b4a-4c8d-9e7f-0a1b2c3d4e5f" },
      envId: "prod",
      applicationType: "GENERIC" as const,
    };

    it("is the built-in KB, and nothing for an invalid policy", async () => {
      expect(await askDaptyKbOf({ kind: "none" })).toBe(BUILT_IN_ASK_DAPTY);
      expect(await askDaptyKbOf({ kind: "invalid", reason: "x" })).toBeNull();
    });

    it("is the E2E seam's fake ai-service only when the source names one", async () => {
      setOrgPolicySource({
        read: async () => ({}),
        watch: () => () => {},
        askDaptyKb: async () => FAKE,
      });
      expect(await askDaptyKbOf({ kind: "none" })).toBe(FAKE);
      expect(await askDaptyKbOf({ kind: "invalid", reason: "x" })).toBeNull();
      setOrgPolicySource({
        read: async () => ({}),
        watch: () => () => {},
        askDaptyKb: async () => undefined,
      });
      expect(await askDaptyKbOf({ kind: "none" })).toBe(BUILT_IN_ASK_DAPTY);
    });
  });
});
