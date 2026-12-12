/**
 * The causes the schema-drop mirrors give (SE flow WP4): an item the player
 * drops, a file it reads as empty, and what a dropped segment or rule does
 * to the items that point at it.
 */
import { isRec, type Rec, text } from "./pack-kit.js";
import type { Cause, LoadedFile, Params } from "./types.js";

/** The file's rows the player keeps: none when it rejects the file, else all but the dropped ones. */
export function keptRows(file: LoadedFile): Rec[] {
  if (file.wholeFileRejected || !Array.isArray(file.json)) return [];
  const dropped = new Set((file.dropped ?? []).map((d) => d.index));
  return file.json.filter(
    (row, index): row is Rec => isRec(row) && !dropped.has(index),
  );
}

const why = (field: string, reason: string) => `${field} ${reason}`;

/** T5-01: every tooltip language must have text (`dap/tooltip/tooltip.schema.ts:35-42`). */
const TOOLTIP_TEXT = /^locales\.\d+\.contentHTML$/;

/** The drop the mirror found for this row of the file, if any. */
function dropOf(file: LoadedFile, row: unknown) {
  const index = Array.isArray(file.json) ? file.json.indexOf(row) : -1;
  return index < 0 ? undefined : file.dropped?.find((d) => d.index === index);
}

export function droppedItemCause(
  file: LoadedFile,
  item: Rec,
  kind: string,
  name: string,
  cardPageId: string,
): Cause | undefined {
  const drop = dropOf(file, item);
  if (!drop) return undefined;
  const params: Params = {
    kind,
    name,
    file: file.name,
    item: drop.index + 1,
    field: drop.field,
    reason: drop.reason,
  };
  return {
    ruleId: "SCH-01",
    cardPageId,
    params,
    summary: `Dropped by the player: ${kind} "${name}" has ${why(drop.field, drop.reason)} (${file.name} item ${drop.index + 1}), so the player skips it.${
      file.name === "tooltip.json" && TOOLTIP_TEXT.test(drop.field)
        ? " One language with empty text drops the tooltip in every language."
        : ""
    }`,
    fix: `In Studio, correct this ${kind}'s ${drop.field} and publish again.`,
    evidence: [
      `${file.name} item ${drop.index + 1}: ${why(drop.field, drop.reason)}`,
    ],
  };
}

/** What a file read as empty means for the page. */
const REJECTED_MEANS: Record<string, string> = {
  "app-urls.json": "no application matches any page, and Apty loads nothing",
  "app-data.json":
    "the application's settings are missing, and Apty does not start",
  "segment.json": "no segment limits any item",
  "rule.json":
    "no rule is found, and every item with a visibility rule stays hidden",
  "content-config.json": "every file is asked for without its publish time",
};
const STEP_FILE = /^workflow-[^/]+\.json$/;

export function rejectedFileCause(
  file: LoadedFile,
  cardPageId: string,
): Cause | undefined {
  const rejected = file.wholeFileRejected;
  if (!rejected) return undefined;
  const steps = STEP_FILE.test(file.name);
  const means =
    REJECTED_MEANS[file.name] ??
    (steps
      ? "the workflow has no steps and cannot start"
      : "the player has none of its items");
  const what =
    rejected.field === "(file)"
      ? `${file.name} is ${rejected.reason}`
      : `${file.name}${
          rejected.index === undefined
            ? ""
            : ` ${steps ? "step" : "item"} ${rejected.index + 1}`
        } has ${why(rejected.field, rejected.reason)}`;
  return {
    ruleId: "SCH-02",
    cardPageId,
    params: {
      file: file.name,
      field: rejected.field,
      reason: rejected.reason,
      ...(rejected.index === undefined ? {} : { item: rejected.index + 1 }),
      means,
    },
    summary: `Rejected by the player: ${what}, so ${means}.`,
    fix: "Correct it in Studio or Admin and publish again.",
    evidence: [`${what}`],
  };
}

/** A dropped segment.json row that listed the item: it no longer limits who sees it. */
export function droppedSegments(
  segmentFile: LoadedFile,
  sourceId: string,
  segmentField: string,
): Array<{ name: string; index: number; field: string; reason: string }> {
  if (!Array.isArray(segmentFile.json)) return [];
  const rows = segmentFile.json as unknown[];
  return (segmentFile.dropped ?? []).flatMap((drop) => {
    const row = rows[drop.index];
    const ids: unknown[] =
      isRec(row) && Array.isArray(row[segmentField]) ? row[segmentField] : [];
    if (!ids.includes(sourceId)) return [];
    return [
      {
        name:
          text(isRec(row) ? row.name : undefined) ?? `item ${drop.index + 1}`,
        index: drop.index,
        field: drop.field,
        reason: drop.reason,
      },
    ];
  });
}

/** The item's visibility rule, when the player dropped it from rule.json: the item is hidden. */
export function droppedRuleCause(
  ruleFile: LoadedFile,
  item: Rec,
  name: string,
  cardPageId: string,
): Cause | undefined {
  const ruleId = text(item.visibilityRuleId);
  if (!ruleId || !Array.isArray(ruleFile.json)) return undefined;
  const rows = ruleFile.json as unknown[];
  const drop = (ruleFile.dropped ?? []).find((d) => {
    const row = rows[d.index];
    return isRec(row) && row.id === ruleId;
  });
  if (!drop) return undefined;
  const row = rows[drop.index] as Rec;
  const rule = text(row.name) ?? `item ${drop.index + 1}`;
  return {
    ruleId: "SCH-04",
    cardPageId,
    params: {
      name,
      rule,
      item: drop.index + 1,
      field: drop.field,
      reason: drop.reason,
    },
    summary: `Dropped by the player: the visibility rule "${rule}" has ${why(drop.field, drop.reason)} (rule.json item ${drop.index + 1}), so "${name}", whose visibility rule it is, is hidden.`,
    fix: `In Studio, open the rule "${rule}", save it, and publish again.`,
    evidence: [
      `rule.json item ${drop.index + 1}: ${why(drop.field, drop.reason)}`,
    ],
  };
}
