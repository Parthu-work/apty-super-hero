import {
  type AppSettings,
  type OrgPolicyState,
  STORAGE_KEYS,
} from "@apty/agent-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type EffectiveSettingsDeps,
  effectiveSettingsStorage,
  loadEffectiveSettings,
  saveSettings,
  watchEffectiveSettings,
} from "./effective-settings";

type ChangeListener = (
  changes: Record<string, { newValue?: unknown }>,
  area: string,
) => void;
let listeners: ChangeListener[] = [];

function depsWith(initial: AppSettings, policy: OrgPolicyState) {
  let stored: AppSettings = { ...initial };
  const deps: EffectiveSettingsDeps & { stored(): AppSettings } = {
    storedSettings: async () => stored,
    writeSettings: async (next) => {
      stored = next;
    },
    policy: async () => policy,
    stored: () => stored,
  };
  return deps;
}

const PRESET: OrgPolicyState = {
  kind: "active",
  policy: { preset: { aiProvider: "azure", aiModel: "gpt-org" } },
};
const STANDARD_FLOOR: OrgPolicyState = {
  kind: "active",
  policy: { redactionFloor: "standard" },
};

describe("effective settings in the browser", () => {
  beforeEach(() => {
    listeners = [];
    vi.stubGlobal("chrome", {
      storage: {
        onChanged: {
          addListener: (l: ChangeListener) => listeners.push(l),
          removeListener: (l: ChangeListener) => {
            listeners = listeners.filter((x) => x !== l);
          },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("applies the policy to what is stored", async () => {
    const deps = depsWith(
      { aiProvider: "openai", redactionMode: "off" },
      {
        kind: "active",
        policy: { ...PRESET.policy, redactionFloor: "standard" },
      },
    );
    const { settings, locked } = await loadEffectiveSettings(deps);
    expect(settings.aiProvider).toBe("azure");
    expect(settings.redactionMode).toBe("standard");
    expect(locked.has("aiProvider")).toBe(true);
  });

  it("ignores a write to a locked field, and a direct write does not change the effective value", async () => {
    const deps = depsWith({ aiProvider: "openai" }, PRESET);
    const ignored = await saveSettings(
      { aiProvider: "deepseek", language: "zh" },
      deps,
    );
    expect(ignored).toEqual(["aiProvider"]);
    expect(deps.stored()).toEqual({ aiProvider: "openai", language: "zh" });
    await deps.writeSettings({ aiProvider: "deepseek", aiModel: "mine" });
    const { settings } = await loadEffectiveSettings(deps);
    expect(settings.aiProvider).toBe("azure");
    expect(settings.aiModel).toBe("gpt-org");
  });

  it("saves with one storage read, then the write", async () => {
    const deps = depsWith({ redactionMode: "strict" }, { kind: "none" });
    const order: string[] = [];
    const read = deps.storedSettings;
    deps.storedSettings = async () => {
      order.push("read");
      return read();
    };
    const write = deps.writeSettings;
    deps.writeSettings = async (next) => {
      order.push("write");
      return write(next);
    };
    await loadEffectiveSettings(deps);
    order.length = 0;
    expect(await saveSettings({ redactionMode: "standard" }, deps)).toEqual([]);
    expect(order).toEqual(["read", "write"]);
    expect(deps.stored().redactionMode).toBe("standard");
  });

  it("does not store the policy's Standard floor as the SE's choice when another setting is saved", async () => {
    const deps = depsWith({ redactionMode: "off" }, STANDARD_FLOOR);
    const adapter = effectiveSettingsStorage(
      {
        load: vi.fn(),
        save: vi.fn(),
        delete: vi.fn(),
        listAll: vi.fn(),
        query: vi.fn(),
        watch: vi.fn(() => () => {}),
      },
      deps,
    );
    // Options reads the effective settings, patches one field, saves.
    const shown = (await adapter.load(STORAGE_KEYS.SETTINGS)) as AppSettings;
    expect(shown.redactionMode).toBe("standard");
    await adapter.save(STORAGE_KEYS.SETTINGS, {
      ...shown,
      screenshotPolicy: "never",
    });
    expect(deps.stored()).toMatchObject({
      redactionMode: "off",
      screenshotPolicy: "never",
    });
  });

  it("serves the settings UI the effective settings through its adapter", async () => {
    const base = {
      load: vi.fn(async () => "base"),
      save: vi.fn(),
      delete: vi.fn(),
      listAll: vi.fn(),
      query: vi.fn(),
      watch: vi.fn(() => () => {}),
    };
    const deps = depsWith({ aiProvider: "openai" }, PRESET);
    const adapter = effectiveSettingsStorage(base, deps);
    expect(await adapter.load(STORAGE_KEYS.SETTINGS)).toMatchObject({
      aiProvider: "azure",
    });
    expect(await adapter.load("other")).toBe("base");
    await adapter.save(STORAGE_KEYS.SETTINGS, { aiProvider: "groq" });
    expect(deps.stored().aiProvider).toBe("openai");
    expect(base.save).not.toHaveBeenCalled();
  });

  it("never lets an older re-read overwrite a newer change", async () => {
    let finishSlowRead: (() => void) | undefined;
    let reads = 0;
    const deps: EffectiveSettingsDeps = {
      // The re-read's storage read starts before the newer write and ends
      // after it, as a slow chrome.storage read can.
      storedSettings: () => {
        reads += 1;
        if (reads > 1) return Promise.resolve({ redactionMode: "standard" });
        return new Promise((resolve) => {
          finishSlowRead = () => resolve({ redactionMode: "strict" });
        });
      },
      writeSettings: async () => {},
      policy: async () => ({ kind: "none" }),
    };
    const seen: string[] = [];
    watchEffectiveSettings(
      (effective) => seen.push(String(effective.settings.redactionMode)),
      deps,
    );
    const change = (redactionMode: string) => {
      for (const l of listeners) {
        l(
          { [STORAGE_KEYS.SETTINGS]: { newValue: { redactionMode } } },
          "local",
        );
      }
    };
    // Before the policy is known: a re-read that reads slowly.
    change("strict");
    await vi.waitFor(() => expect(finishSlowRead).toBeDefined());
    // Now known: the newer change applies at once.
    change("standard");
    expect(seen.at(-1)).toBe("standard");
    finishSlowRead?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen.at(-1)).toBe("standard");
  });

  it("re-merges a settings change with the last policy", async () => {
    const deps = depsWith({ redactionMode: "off" }, PRESET);
    const seen = vi.fn();
    watchEffectiveSettings(seen, deps);
    await vi.waitFor(() => expect(listeners.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const l of listeners) {
      l(
        { [STORAGE_KEYS.SETTINGS]: { newValue: { aiProvider: "groq" } } },
        "local",
      );
    }
    expect(seen).toHaveBeenLastCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ aiProvider: "azure" }),
      }),
    );
  });
});
