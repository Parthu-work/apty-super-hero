/**
 * The 5.x tooltip rows (Phase 2, TP5) on the shared group shape. The rows
 * the content check already holds are not repeated: publish, segments and
 * the visibility rule (CNV, T5-03) and the schema drop (SCH-01, T5-01).
 * Paths are under apty-dap `packages/` at `3f3adba`.
 */
import type { AptyVersion, CheckGroup, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import {
  fileOf,
  isRec,
  labelOf,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import type { RuleId } from "./types.js";

/** A tool item's element on the page, as the element probe found it. */
export type ToolElement = "shown" | "hidden" | "absent";

export interface ToolPage5x {
  /** The widget is hidden for this user (the widget check's answer). */
  widgetHidden?: boolean | "unknown";
  /** The widget's language code, when known. */
  language?: string;
  element?: ToolElement;
  /** The lookup's own words for the element, as the row's evidence. */
  elementSeen?: string;
}

export interface ToolGroupInput extends GroupInputBase {
  page: ToolPage5x;
}

const V: AptyVersion = "5.x";
/** The player's fallback language (`shared/core/src/constants.ts` `DEFAULT_LOCALE`). */
const DEFAULT_LOCALE = "en";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

/**
 * TI5-01: tooltips, launchers and validations load only when the widget is
 * shown for the user (`tool-items-ipc.service.ts:117-126`; `display` is the
 * widget audience, `segments.service.ts:72-81`).
 */
export function toolLoadFinding(
  page: ToolPage5x,
  family: "TP5" | "LN5" | "VD5",
): Finding {
  const base = row(`${family}-TI5-01`, "TI5-01", "Load", "display");
  const label =
    "The widget is shown for this user, so tooltips, launchers and validations load";
  if (page.widgetHidden === true) {
    return {
      ...base,
      label,
      status: "fail",
      reason:
        "The widget is hidden for this user, and the player then loads no tooltip, launcher or validation at all.",
      fix: "In Admin, show the widget to this user (a segment that holds them, or display All).",
    };
  }
  if (page.widgetHidden === false) return { ...base, label, status: "pass" };
  return {
    ...base,
    label,
    status: "unknown",
    ...(page.widgetHidden === "unknown" ? { candidate: true } : {}),
    reason:
      "Whether the widget shows for this user is decided on the page; with it hidden no tooltip, launcher or validation loads.",
  };
}

/** The item the SE named among the rows the player keeps; a dropped one is the schema row's. */
export function namedItem(
  input: GroupInputBase,
  file: string,
): { item?: Rec; matches: number } {
  if (!input.query) return { matches: 0 };
  const matches = resolveItems(
    keptRows(fileOf(input.evidence, file)),
    input.query,
  );
  return matches.length === 1
    ? { item: matches[0], matches: 1 }
    : { matches: matches.length };
}

const localesOf = (item: Rec) =>
  records(item.locales).flatMap((l) => {
    const code = text(l.locale);
    return code ? [code] : [];
  });

/** T5-02: the text for the reader's language, else English (`mappers/tooltip.mapper.ts:20-28`; `shared/core/src/utilities/locale-fallback.ts:18-33`). */
function languageFinding(
  item: Rec,
  page: ToolPage5x,
  subject: string,
): Finding {
  const base = row("TP5-T5-02", "T5-02", "Item", subject);
  const label = "The tooltip has text in the widget's language or in English";
  const codes = localesOf(item);
  if (codes.includes(DEFAULT_LOCALE)) {
    return {
      ...base,
      label,
      status: "pass",
      evidence: [`languages: ${codes.join(", ")}`],
    };
  }
  if (page.language) {
    return codes.includes(page.language)
      ? {
          ...base,
          label,
          status: "pass",
          evidence: [`languages: ${codes.join(", ")}`],
        }
      : {
          ...base,
          label,
          status: "fail",
          reason: `The tooltip has no ${page.language} text and no English text to fall back to, so the player drops it in ${page.language}.`,
          fix: `In Studio, add the tooltip's ${page.language} or English text and publish again.`,
          evidence: [`languages: ${codes.join(", ") || "(none)"}`],
        };
  }
  return {
    ...base,
    label,
    status: "unknown",
    candidate: true,
    reason: `The tooltip has no English text, so it shows only in ${codes.join(", ") || "no language"}; the widget's language decides.`,
    evidence: [`languages: ${codes.join(", ") || "(none)"}`],
  };
}

/** T5-07: FLOATING or ICON, and whether an ICON tooltip opens by itself (`mappers/tooltip.mapper.ts:50-63`). */
function typeFinding(item: Rec, subject: string): Finding {
  const floating = item.type === "FLOATING";
  const autoOpens =
    !floating &&
    item.enableAutoPilot === true &&
    typeof item.autoPilotDelay === "number";
  return {
    ...row("TP5-T5-07", "T5-07", "Item", subject),
    label: floating
      ? "A floating tooltip: it shows on its element, with no icon"
      : autoOpens
        ? `An icon tooltip that opens by itself after the user is inactive (delay ${String(item.autoPilotDelay)})`
        : "An icon tooltip: it opens on hover or click only (auto-open is off or has no delay)",
    status: "info",
  };
}

/** T5-05: frames and custom-script elements (`element-identification` frame filter). */
function frameFindings(item: Rec, subject: string): Finding[] {
  const element = isRec(item.element) ? item.element : undefined;
  if (!element) return [];
  const frames = Array.isArray(element.iframesPath)
    ? element.iframesPath.length
    : 0;
  if (element.identificationType === "CUSTOM_SCRIPT") {
    return [
      {
        ...row("TP5-T5-05", "T5-05", "Element", subject),
        label: "A custom-script element is looked for in every frame",
        status: "info",
      },
    ];
  }
  return frames > 0
    ? [
        {
          ...row("TP5-T5-05", "T5-05", "Element", subject),
          label: `The element is inside ${frames} frame${frames === 1 ? "" : "s"}: each level's frame selector must match`,
          status: "info",
        },
      ]
    : [];
}

const ACTIVE_FIELD: Readonly<Record<string, string>> = {
  ELEMENT_PICKER: "pickedSelector",
  CSS: "cssSelector",
  XPATH: "xPath",
  JQUERY: "jquerySelector",
  CUSTOM_SCRIPT: "customScript",
};

/** SEL-02: the field the player looks the element up by is empty (`element-identification.ts:18-94@7136bd44`). */
export function noSelectorFinding(
  item: Rec,
  noun: string,
  subject: string,
): Finding | undefined {
  const element = isRec(item.element) ? item.element : undefined;
  const type = text(element?.identificationType);
  const field = type ? ACTIVE_FIELD[type] : undefined;
  if (!element || !field || text(element[field])?.trim()) return undefined;
  return {
    ...row("SEL-02", "SEL-02/5x", "Element", subject),
    label: `The ${noun} has no selector`,
    status: "fail",
    reason: `The ${noun} is found by ${type}, but its ${field} is empty, so the player finds no element and shows nothing.`,
    fix: `In Studio, select the ${noun}'s element again, then publish.`,
    evidence: [`element: identificationType ${type}, ${field} empty`],
  };
}

/** T5-04 and T5-06: found, and visible by the player's test (`Tooltip.tsx:105-112`; `element-visibility.service.ts:7-10,60-89`). */
export function elementFinding(
  page: ToolPage5x,
  family: "TP5" | "LN5",
  condition: "T5-04" | "L5-05",
  noun: string,
  subject: string,
  item: Rec,
): Finding {
  const unset = noSelectorFinding(item, noun, subject);
  if (unset) return unset;
  const base = {
    ...row(`${family}-${condition}`, condition, "Element", subject),
    ...(page.elementSeen ? { evidence: [page.elementSeen] } : {}),
  };
  const label = `The ${noun}'s element is on the page and visible`;
  switch (page.element) {
    case "shown":
      return { ...base, label, status: "pass" };
    case "absent":
      return {
        ...base,
        label,
        status: "fail",
        reason: `The ${noun}'s element is not on this page, so the player renders nothing.`,
        fix: `Open the page where the ${noun} belongs; if the element is there, select it again in Studio and publish.`,
      };
    case "hidden":
      return {
        ...base,
        label,
        status: "unknown",
        candidate: true,
        reason: `The element is on the page but hidden: the player mounts the ${noun} without showing it until the element is visible (CSS visibility and opacity, and at least 6 of 9 points of it not covered).`,
      };
    default:
      return {
        ...base,
        label,
        status: "unknown",
        reason: `The page was not probed for the ${noun}'s element. The player re-checks it on every change of the page.`,
      };
  }
}

/** @internal */
export function runTooltip5x(input: ToolGroupInput): GroupOutput {
  if (!input.symptoms.includes("S-TOOLTIP")) return { rows: [], causes: [] };
  const out: Finding[] = [toolLoadFinding(input.page, "TP5")];
  const { item } = namedItem(input, "tooltip.json");
  if (item) {
    const subject = text(item.sourceId) ?? labelOf(item);
    out.push(
      languageFinding(item, input.page, subject),
      typeFinding(item, subject),
      elementFinding(input.page, "TP5", "T5-04", "tooltip", subject, item),
      ...frameFindings(item, subject),
    );
  }
  return collect(V, out);
}

export const tooltip5x: CheckGroupPack<ToolGroupInput> = {
  id: "tooltip-5x",
  version: V,
  groups: ["Load", "Item", "Element"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && symptom === "S-TOOLTIP"
      ? [
          "app-data.json",
          "application-locales.json",
          "tooltip.json",
          "segment.json",
          "rule.json",
        ]
      : [],
  run: runTooltip5x,
};
