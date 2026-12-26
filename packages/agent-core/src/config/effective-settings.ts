/**
 * The settings the extension acts on (KB-RAG K22, S2 and S5): the SE's own
 * settings with the organization policy applied over them. Pure; the
 * browser helper `loadEffectiveSettings()` feeds it what is stored.
 */
import { STORE_BUILD } from "./build-flags.js";
import {
  customModelsAllowed,
  type OrgPolicyPreset,
  type OrgPolicyState,
  personalKeysAllowed,
  policyOf,
} from "./org-policy.js";
import type { AppSettings, RedactionModeSetting } from "./settings.js";

/** Why the SE cannot choose a weaker redaction mode. */
export type RedactionFloorReason = "policy";

export interface RedactionFloor {
  mode: Exclude<RedactionModeSetting, "off">;
  reason: RedactionFloorReason;
}

export interface EffectiveSettings {
  settings: AppSettings;
  /** Fields the policy sets: read-only in Options, and a write to one is ignored. */
  locked: ReadonlySet<keyof AppSettings>;
  /** The weakest redaction mode allowed, when anything forbids "off". */
  redactionFloor?: RedactionFloor;
  /** Whether the SE may add BYOK custom models. */
  customModelsAllowed: boolean;
  /** Whether a key the SE typed may be used; false leaves only the policy's. */
  personalKeysAllowed: boolean;
  policy: OrgPolicyState;
}

const STRENGTH: Record<RedactionModeSetting, number> = {
  off: 0,
  standard: 1,
  strict: 2,
};

/** "strict" when unset or unknown, as the redaction code reads it. */
function storedRedaction(value: unknown): RedactionModeSetting {
  return value === "standard" || value === "off" ? value : "strict";
}

/** The stronger of two modes: strict, then standard, then off. */
export function strongerRedaction(
  a: RedactionModeSetting,
  b: RedactionModeSetting,
): RedactionModeSetting {
  return STRENGTH[a] >= STRENGTH[b] ? a : b;
}

/** Whether a model config is one the SE added, not a built-in provider entry. */
export function isUserCustomModel(model: { id: string }): boolean {
  return !model.id.startsWith("builtin-");
}

function floorOf(state: OrgPolicyState): RedactionFloor | undefined {
  const policyFloor = policyOf(state)?.redactionFloor;
  if (policyFloor === "strict") return { mode: "strict", reason: "policy" };
  if (policyFloor === "standard") return { mode: "standard", reason: "policy" };
  return undefined;
}

/**
 * `local` with the policy applied: the preset written in and locked, the
 * redaction mode raised to the floor (locked when the floor is strict, the
 * only mode left), and the SE's own custom models dropped when the policy
 * does not allow them. With `allowPersonalKeys: false` no key the SE typed is
 * in the result, whatever is stored. With no policy, `local` as it is. The store build
 * never runs skill scripts, whatever was stored.
 */
export function effectiveSettings(
  local: AppSettings,
  state: OrgPolicyState,
  storeBuild = STORE_BUILD,
): EffectiveSettings {
  const settings: AppSettings = { ...local };
  if (storeBuild) settings.skillExecutionEnabled = false;
  const locked = new Set<keyof AppSettings>();
  const preset: OrgPolicyPreset = policyOf(state)?.preset ?? {};
  for (const [key, value] of Object.entries(preset) as [
    keyof OrgPolicyPreset,
    string,
  ][]) {
    (settings as Record<string, unknown>)[key] = value;
    locked.add(key);
  }
  const allowPersonalKeys = personalKeysAllowed(state);
  if (!allowPersonalKeys && preset.aiToken === undefined) {
    settings.aiToken = "";
    locked.add("aiToken");
  }
  const askFirst = policyOf(state)?.aptyAskFirst;
  if (askFirst !== undefined) {
    settings.askFirst = askFirst;
    locked.add("askFirst");
  }

  const redactionFloor = floorOf(state);
  if (redactionFloor) {
    settings.redactionMode = strongerRedaction(
      storedRedaction(local.redactionMode),
      redactionFloor.mode,
    );
    if (redactionFloor.mode === "strict") locked.add("redactionMode");
  }

  const allowCustom = customModelsAllowed(state) && allowPersonalKeys;
  if (!allowCustom && settings.customModels) {
    settings.customModels = settings.customModels.filter(
      (model) => !isUserCustomModel(model),
    );
  }
  if (!allowPersonalKeys && settings.customModels) {
    settings.customModels = settings.customModels.map((model) => ({
      ...model,
      aiToken: "",
    }));
  }

  return {
    settings,
    locked,
    ...(redactionFloor ? { redactionFloor } : {}),
    customModelsAllowed: allowCustom,
    personalKeysAllowed: allowPersonalKeys,
    policy: state,
  };
}

/**
 * What to store when Options (or any writer) saves `next`: a locked field
 * keeps its stored value, a field the overlay raised and the write leaves
 * as raised keeps its stored value, and custom models the policy forbids
 * are not kept, nor is a new key when the policy allows only its own.
 * `ignored` names the locked fields the write tried to change to
 * something other than their stored or effective value (writing back the
 * settings as read is not an attempt).
 */
export function settingsForWrite(
  stored: AppSettings,
  next: AppSettings,
  effective: Pick<
    EffectiveSettings,
    "settings" | "locked" | "customModelsAllowed" | "personalKeysAllowed"
  >,
): { settings: AppSettings; ignored: (keyof AppSettings)[] } {
  const settings: AppSettings = { ...next };
  const kept = settings as Record<string, unknown>;
  const ignored: (keyof AppSettings)[] = [];
  const keepStored = (key: keyof AppSettings) => {
    if (stored[key] === undefined) delete kept[key];
    else kept[key] = stored[key];
  };
  for (const key of effective.locked) {
    if (next[key] !== stored[key] && next[key] !== effective.settings[key]) {
      ignored.push(key);
    }
    keepStored(key);
  }
  // A field the overlay raised (the redaction floor) that the write leaves
  // as the overlay set it is the SE's stored choice, not a new one: a save
  // made from the effective settings must not turn the floor into it.
  for (const key of Object.keys(effective.settings) as (keyof AppSettings)[]) {
    if (effective.locked.has(key)) continue;
    const raised = effective.settings[key];
    if (raised !== stored[key] && next[key] === raised) keepStored(key);
  }
  if (!effective.customModelsAllowed && settings.customModels) {
    settings.customModels = settings.customModels.filter(
      (model) => !isUserCustomModel(model),
    );
  }
  if (!effective.personalKeysAllowed && settings.customModels) {
    const storedToken = new Map(
      (stored.customModels ?? []).map((model) => [model.id, model.aiToken]),
    );
    settings.customModels = settings.customModels.map((model) => ({
      ...model,
      aiToken: storedToken.get(model.id) ?? "",
    }));
  }
  return { settings, ignored };
}
