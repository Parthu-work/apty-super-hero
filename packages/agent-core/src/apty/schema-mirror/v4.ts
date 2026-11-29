/**
 * The 4.x player has no schema: a payload that is not `{status: 404}` passes
 * to the reducers as it is (apty-assist `player3.0/src/api/http.ts:249-285`),
 * so only the faults that change what it does are mirrored (SE flow WP4).
 */
import { type Fault, isRec } from "./checks.js";
import type { ItemDrop, MirrorOutcome } from "./v5.js";

export interface Mirror4xOptions {
  /** The SE's locale ID, as `flow.name` is keyed; without it a flow counts as named when any locale names it. */
  locale?: string;
}

const named = (value: unknown, locale: string | undefined): boolean => {
  if (!isRec(value)) return false;
  const names = locale === undefined ? Object.values(value) : [value[locale]];
  return names.some((n) => typeof n === "string" && n.trim() !== "");
};

/** A flow with no name in the locale is hidden and cannot be played (`flows.effects.ts:584-597`). */
function flowsFile(json: unknown, locale: string | undefined): MirrorOutcome {
  if (!Array.isArray(json)) {
    return {
      dropped: [],
      wholeFileRejected: { field: "(file)", reason: "not a list" },
    };
  }
  const dropped: ItemDrop[] = [];
  for (const [index, flow] of json.entries()) {
    if (isRec(flow) && named(flow.name, locale)) continue;
    const id =
      isRec(flow) &&
      (typeof flow.id === "number" || typeof flow.id === "string")
        ? String(flow.id)
        : undefined;
    dropped.push({
      index,
      ...(id ? { id } : {}),
      field: locale === undefined ? "name" : `name.${locale}`,
      reason:
        locale === undefined
          ? "no name in any locale"
          : "no name in this locale, so the flow is hidden and cannot be played",
    });
  }
  return { dropped };
}

/** The steps reducer takes the payload as a list (`backend.ts:362-366`). */
function stepsFile(json: unknown): MirrorOutcome {
  const rejected: Fault | undefined = !Array.isArray(json)
    ? { field: "(file)", reason: "not a list" }
    : json.length === 0
      ? { field: "(file)", reason: "no steps" }
      : undefined;
  return { dropped: [], ...(rejected ? { wholeFileRejected: rejected } : {}) };
}

/** Without `config.customConfig` the player runs with every custom setting at its default (`app.effects.ts:92-99`, `app.selectors.ts:90-170`). */
function appDataFile(json: unknown): MirrorOutcome {
  const config = isRec(json) && isRec(json.config) ? json.config : undefined;
  return {
    dropped: [],
    ...(config && isRec(config.customConfig)
      ? {}
      : {
          defaulted: {
            field: "config.customConfig",
            reason: "missing, so every custom setting is at its default",
          },
        }),
  };
}

const STEP_FILE = /^flow-[^/]+\.json$/;

/** What the 4.x player keeps of `file`, or undefined for a file not mirrored. */
export function mirror4x(
  file: string,
  json: unknown,
  { locale }: Mirror4xOptions = {},
): MirrorOutcome | undefined {
  if (file === "flow.json") return flowsFile(json, locale);
  if (file === "app-data.json") return appDataFile(json);
  if (STEP_FILE.test(file)) return stepsFile(json);
  return undefined;
}
