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

const idOf = (item: unknown): string | undefined =>
  isRec(item) && (typeof item.id === "number" || typeof item.id === "string")
    ? String(item.id)
    : undefined;

/** Each item the player keeps, or a drop naming why it never shows. */
function perItem(
  json: unknown,
  hidden: (item: unknown) => Fault | undefined,
): MirrorOutcome {
  if (!Array.isArray(json)) {
    return {
      dropped: [],
      wholeFileRejected: { field: "(file)", reason: "not a list" },
    };
  }
  const dropped: ItemDrop[] = [];
  for (const [index, item] of json.entries()) {
    const found = hidden(item);
    if (!found) continue;
    const id = idOf(item);
    dropped.push({ index, ...(id ? { id } : {}), ...found });
  }
  return { dropped };
}

const NO_HOVER: Fault = {
  field: "hoverMessage",
  reason: "empty, so the tooltip's indicator never shows",
};

/**
 * `tooltip.json`: a non-list payload throws in the load saga, so no tooltip
 * loads (`tooltips.effects.ts:92-100`); an empty hoverMessage keeps the
 * indicator hidden (`tooltips.component.tsx:149-152`).
 */
function tooltipsFile(json: unknown): MirrorOutcome {
  return perItem(json, (item) =>
    isRec(item) && item.hoverMessage ? undefined : NO_HOVER,
  );
}

/** `validation.json`: a non-list payload throws in the load saga, so no validation runs (`validations.effects.ts:307-314`). */
function validationsFile(json: unknown): MirrorOutcome {
  return perItem(json, () => undefined);
}

/**
 * `launcher.json`: `checkLocaleId` has no fallback (`publishing.helpers.ts:75-85`,
 * `launchers.selectors.ts:49-54`): no hoverMessage hides the launcher; with
 * the SE's locale, a text message needs that `localeId` and an object needs
 * that key. Without the locale only the missing message is decided.
 */
function launchersFile(
  json: unknown,
  locale: string | undefined,
): MirrorOutcome {
  if (!Array.isArray(json)) return { dropped: [] };
  return perItem(json, (item) => {
    const message = isRec(item) ? item.hoverMessage : undefined;
    if (!message) {
      return {
        field: "hoverMessage",
        reason: "empty, so the launcher never shows",
      };
    }
    if (locale === undefined || !isRec(item)) return undefined;
    if (typeof message === "string") {
      return String(item.localeId) === locale
        ? undefined
        : {
            field: "localeId",
            reason: "not this locale, and the launcher has no fallback",
          };
    }
    return isRec(message) && Object.keys(message).includes(locale)
      ? undefined
      : {
          field: `hoverMessage.${locale}`,
          reason: "missing, and the launcher has no fallback",
        };
  });
}

/**
 * `announcement.json`: a non-list payload throws in the sort, so no
 * announcement loads (`announcements.effects.ts:549-563`,
 * `array.helpers.ts:77-81`). With publishing the text is
 * `properties[locale] || properties[1]` (`publishing.helpers.ts:102-105`,
 * `i18n.effects.ts:94`); neither throws when it renders
 * (`announcements.tsx:501-503`, A4-15). Without the locale only missing
 * properties are decided.
 */
function announcementsFile(
  json: unknown,
  locale: string | undefined,
): MirrorOutcome {
  return perItem(json, (item) => {
    const properties = isRec(item) ? item.properties : undefined;
    if (!isRec(properties) || Object.keys(properties).length === 0) {
      return {
        field: "properties",
        reason: "missing, so the player throws when it shows the announcement",
      };
    }
    if (locale === undefined || properties[locale] || properties["1"]) {
      return undefined;
    }
    return {
      field: `properties.${locale}`,
      reason:
        "missing, and so is locale 1, so the player throws when it shows the announcement",
    };
  });
}

/**
 * `onboarding.json`: a task with no items never shows; with publishing it
 * needs `name[locale]` (`onboarding.selector.ts:30,39`, O4-01 / O4-02).
 */
function onboardingFile(
  json: unknown,
  locale: string | undefined,
): MirrorOutcome {
  return perItem(json, (task) => {
    if (!isRec(task) || !Array.isArray(task.items) || task.items.length === 0) {
      return { field: "items", reason: "none, so the task never shows" };
    }
    if (locale === undefined || (isRec(task.name) && task.name[locale])) {
      return undefined;
    }
    return {
      field: `name.${locale}`,
      reason: "missing, so the task never shows in this locale",
    };
  });
}

/** `knowledge-content.json`: with publishing an item needs `locales[locale]`, with no fallback (`tool-list.selectors.ts:73-85`, K4-03). */
function knowledgeContentFile(
  json: unknown,
  locale: string | undefined,
): MirrorOutcome {
  return perItem(json, (item) => {
    if (locale === undefined) return undefined;
    const locales = isRec(item) ? item.locales : undefined;
    return isRec(locales) && locales[locale]
      ? undefined
      : {
          field: `locales.${locale}`,
          reason:
            "missing, and knowledge content has no fallback, so it is not listed",
        };
  });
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
  if (file === "tooltip.json") return tooltipsFile(json);
  if (file === "launcher.json") return launchersFile(json, locale);
  if (file === "validation.json") return validationsFile(json);
  if (file === "announcement.json") return announcementsFile(json, locale);
  if (file === "onboarding.json") return onboardingFile(json, locale);
  if (file === "knowledge-content.json")
    return knowledgeContentFile(json, locale);
  if (STEP_FILE.test(file)) return stepsFile(json);
  return undefined;
}
