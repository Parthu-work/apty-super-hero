/**
 * The one way to read the settings (KB-RAG K22, S2): what the SE stored in
 * chrome.storage.local, with the organization policy applied
 * (`effectiveSettings` in agent-core). No other file reads
 * `STORAGE_KEYS.SETTINGS` from storage; tooling/scripts/check-settings-readers.mjs
 * fails the build if one does.
 *
 * Writes still go to chrome.storage.local, through `saveSettings`: a write
 * to a field the policy locks is ignored and logged.
 */
import {
  type AppSettings,
  createLogger,
  type EffectiveSettings,
  effectiveSettings,
  type KeyValueStorage,
  migrateSettings,
  type OrgPolicyState,
  STORAGE_KEYS,
  settingsForWrite,
  type WatchCallback,
} from "@apty/agent-core";
import { loadOrgPolicy, watchOrgPolicy } from "./org-policy.js";

const log = createLogger("EffectiveSettings");

/** What the effective settings are made from; tests give their own. */
export interface EffectiveSettingsDeps {
  storedSettings(): Promise<AppSettings>;
  writeSettings(settings: AppSettings): Promise<void>;
  policy(): Promise<OrgPolicyState>;
}

function localArea(): chrome.storage.StorageArea | undefined {
  return typeof chrome !== "undefined" ? chrome.storage?.local : undefined;
}

const browserDeps: EffectiveSettingsDeps = {
  async storedSettings() {
    const area = localArea();
    if (!area) return {};
    const stored = await area.get(STORAGE_KEYS.SETTINGS);
    return (stored?.[STORAGE_KEYS.SETTINGS] as AppSettings | undefined) ?? {};
  },
  async writeSettings(settings) {
    await localArea()?.set({ [STORAGE_KEYS.SETTINGS]: settings });
  },
  policy: loadOrgPolicy,
};

/** The settings to act on: stored, with the policy applied. */
export async function loadEffectiveSettings(
  deps: EffectiveSettingsDeps = browserDeps,
): Promise<EffectiveSettings> {
  const [stored, policy] = await Promise.all([
    deps.storedSettings(),
    deps.policy(),
  ]);
  return effectiveSettings(stored, policy);
}

/** `loadEffectiveSettings()`'s settings alone, for a reader that needs no more. */
export async function loadSettings(): Promise<AppSettings> {
  return (await loadEffectiveSettings()).settings;
}

/**
 * Stores `next`, keeping each locked field's stored value; returns the
 * fields it ignored. The settings UI saves through `effectiveSettingsStorage`.
 * @internal
 */
export async function saveSettings(
  next: AppSettings,
  deps: EffectiveSettingsDeps = browserDeps,
): Promise<(keyof AppSettings)[]> {
  // One storage read and the policy, then the write: a page that saves and
  // then closes or reloads must not lose it, so nothing slow is on this path.
  const [stored, policy] = await Promise.all([
    deps.storedSettings(),
    deps.policy(),
  ]);
  const effective = effectiveSettings(stored, policy);
  const { settings, ignored } = settingsForWrite(stored, next, effective);
  if (ignored.length > 0) {
    log.warn(
      `Ignored a write to ${ignored.join(", ")}: set by your organization`,
    );
  }
  await deps.writeSettings(settings);
  return ignored;
}

/** Writes stored settings back in the current schema (run once per update). */
export async function upgradeStoredSettings(
  deps: EffectiveSettingsDeps = browserDeps,
): Promise<void> {
  const area = localArea();
  const stored = area
    ? (await area.get(STORAGE_KEYS.SETTINGS))?.[STORAGE_KEYS.SETTINGS]
    : await deps.storedSettings();
  if (stored === undefined) return;
  const { settings, changed } = migrateSettings(stored);
  if (changed) await deps.writeSettings(settings);
}

/**
 * Calls `onChange` with the effective settings whenever what they are made
 * of changes: the stored settings (merged at once with the last policy, with
 * no read) or the policy (re-read).
 */
export function watchEffectiveSettings(
  onChange: (effective: EffectiveSettings) => void,
  deps: EffectiveSettingsDeps = browserDeps,
): () => void {
  let live = true;
  let policy: OrgPolicyState | undefined;
  // Each update takes a number; a re-read that a newer update overtook is
  // dropped, so an older value never overwrites a newer one.
  let latest = 0;
  const reload = () => {
    const mine = ++latest;
    void deps
      .policy()
      .then(async (next) => {
        policy = next;
        const stored = await deps.storedSettings().catch(() => ({}));
        if (live && mine === latest) {
          onChange(effectiveSettings(stored, next));
        }
      })
      .catch(() => undefined);
  };
  void deps
    .policy()
    .then((next) => {
      policy ??= next;
    })
    .catch(() => undefined);
  const onChanged =
    typeof chrome !== "undefined" ? chrome.storage?.onChanged : undefined;
  const listener = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ) => {
    if (area !== "local") return;
    const change = changes[STORAGE_KEYS.SETTINGS];
    if (!change) return;
    if (!policy) return reload();
    latest += 1;
    const stored = (change.newValue as AppSettings | undefined) ?? {};
    onChange(effectiveSettings(stored, policy));
  };
  onChanged?.addListener(listener);
  const stopPolicy = watchOrgPolicy(reload);
  return () => {
    live = false;
    onChanged?.removeListener(listener);
    stopPolicy();
  };
}

/**
 * A key-value store for the settings UI (`@apty/ui`, which cannot reach
 * Chrome): loading the settings key gives the effective settings, saving
 * it goes through `saveSettings`, and watching it hears the policy too. Every other key passes through to `base`.
 */
export function effectiveSettingsStorage(
  base: KeyValueStorage<unknown>,
  deps: EffectiveSettingsDeps = browserDeps,
): KeyValueStorage<unknown> {
  return {
    async load(key) {
      if (key !== STORAGE_KEYS.SETTINGS) return base.load(key);
      return (await loadEffectiveSettings(deps)).settings;
    },
    async save(key, data) {
      if (key !== STORAGE_KEYS.SETTINGS) return base.save(key, data);
      await saveSettings(data as AppSettings, deps);
    },
    delete: (key) => base.delete(key),
    listAll: () => base.listAll(),
    query: (predicate) => base.query(predicate),
    watch(key, callback: WatchCallback<unknown>) {
      if (key !== STORAGE_KEYS.SETTINGS) return base.watch(key, callback);
      return watchEffectiveSettings(
        (effective) => callback({ newValue: effective.settings }),
        deps,
      );
    },
  };
}
