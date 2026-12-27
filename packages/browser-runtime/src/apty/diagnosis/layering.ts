/**
 * What of the page lies over Apty (S-LAYER), and which of the page's styles
 * reach it, decided from the boxes `probes/layers.ts` hit-tested. A cover is
 * stated only when it was seen over the box.
 *
 * 5.x draws at fixed levels just under the highest z-index there is
 * (`tools.ts:116-129@7136bd44`). 4.x draws one to seven levels above the
 * highest z-index it finds on the page, or above Max Z-Index when Admin
 * sets one (`zindex.selectors.ts:24-34`, `zindex.enroll.ts:11-24@bbb4cbc`).
 * Neither uses the browser's top layer.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import type { AptyBox, Cover } from "../probes/layers.js";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
  type Look,
} from "./check-group.js";
import { NAME_FILES_4X, NAME_FILES_5X } from "./named-item.js";
import { isRec, jsonOf } from "./pack-kit.js";
import { type ThemedItem, themedItems } from "./themed-items.js";
import { type ContentKind, KINDS, type RuleId } from "./types.js";

const MAX_Z = 2147483647;
/** The levels a 4.x layer adds to its base (`constants.ts:35-59@bbb4cbc`). */
const LEVELS_4X = 7;
const KINDS_DRAWN: readonly ContentKind[] = [
  "tooltip",
  "launcher",
  "validation",
  "announcement",
  "workflow",
];

const row = (version: AptyVersion, id: string) => ({
  ruleId: `LAY${version === "4.x" ? 4 : 5}-${id}` as RuleId,
  condition: `LAY${version === "4.x" ? 4 : 5}-${id}`,
  group: "Platform" as const,
  subject: "layers",
});
const POSSIBLE = { status: "unknown", candidate: true } as const;

interface Asked {
  boxes: AptyBox[];
  /** What the answer calls it, at the start of a sentence. */
  name: string;
}

const isOf = (box: AptyBox, item: ThemedItem) =>
  box.kind === item.kind &&
  (box.itemId === undefined ||
    box.itemId === String(item.of.id ?? "") ||
    box.itemId === String(item.of.sourceId ?? ""));

function asked(input: GroupInputBase, look: Look, version: AptyVersion): Asked {
  const boxes = look.layers?.boxes ?? [];
  const { kind } = look;
  if (kind === "widget") {
    return {
      boxes: boxes.filter((b) => b.kind === "widget"),
      name: "The Apty widget",
    };
  }
  const { items, named } = themedItems(input, version, KINDS_DRAWN);
  const [first] = items;
  if (named && first) {
    return {
      boxes: boxes.filter((b) => items.some((i) => isOf(b, i))),
      name: `The ${KINDS[first.kind].label} "${first.name}"`,
    };
  }
  return kind
    ? {
        boxes: boxes.filter((b) => b.kind === kind),
        name: `Apty's ${KINDS[kind].label}`,
      }
    : { boxes, name: "Apty's content" };
}

const TOP = {
  dialog: "a dialog the page opened with showModal()",
  popover: "a popover of the page",
  fullscreen: "the element the page shows full screen",
};

const elementOf = (by: Cover) =>
  `<${by.tag}${by.role ? ` role="${by.role}"` : ""}>${by.name ? ` (${by.name})` : ""}`;

const evidenceOf = (box: AptyBox, by: Cover) => [
  `${box.covered} of ${box.tested} points of the box are under ${elementOf(by)}`,
  `z-index: Apty ${box.zIndex ?? "auto"}, the page's element ${by.top ? `in the browser's top layer (${by.top})` : (by.zIndex ?? "auto")}`,
];

function topLayer(
  version: AptyVersion,
  name: string,
  box: AptyBox,
  by: Cover,
  top: NonNullable<Cover["top"]>,
): Finding {
  const beside = box.painted === 0;
  return {
    ...row(version, "01"),
    label: "No dialog in the browser's top layer covers Apty",
    status: "fail",
    reason: beside
      ? `${name} is behind ${TOP[top]}: ${elementOf(by)}. While that dialog is open the browser lets nothing outside it be clicked, whatever its z-index, and Apty's content is outside it.`
      : `${name} is covered by ${TOP[top]}: ${elementOf(by)}. The browser draws it in its top layer, above every z-index, and the Apty player does not use that layer.`,
    fix:
      top === "dialog"
        ? "No Apty setting changes this. Ask the page's developers to open the dialog with show() and a z-index instead of showModal(). Or attach the content to an element that is used before the dialog opens."
        : "No Apty setting changes this. Ask the page's developers to show that element with a z-index instead, or place the content where it does not open.",
    evidence: evidenceOf(box, by),
  };
}

const seeThrough = (
  version: AptyVersion,
  name: string,
  box: AptyBox,
  by: Cover,
): Finding => ({
  ...row(version, "02"),
  variant: "see-through",
  label: "No element of the page is above Apty",
  ...POSSIBLE,
  reason: `An element of the page with nothing painted in it lies over ${lower(name)}: ${elementOf(by)}. Apty can be seen through it, but clicks go to that element.`,
  fix: "Ask the page's developers to remove that overlay, lower its z-index, or give it pointer-events: none.",
  evidence: evidenceOf(box, by),
});

const lower = (name: string) =>
  name.startsWith("The ") ? `the ${name.slice(4)}` : name;

const partOf = (box: AptyBox) =>
  box.covered === box.tested ? "is covered by" : "is partly covered by";

function above5x(name: string, box: AptyBox, by: Cover): Finding {
  return {
    ...row("5.x", "02"),
    label: "No element of the page is above Apty",
    status: "fail",
    reason: `${name} ${partOf(box)} an element of the page: ${elementOf(by)}, z-index ${by.zIndex ?? "auto"}. The 5.x player draws it at z-index ${box.zIndex ?? "auto"}, a fixed level no setting changes.`,
    fix: `Ask the page's developers to give that element a z-index below ${box.zIndex ?? MAX_Z - 41}.`,
    evidence: evidenceOf(box, by),
  };
}

function maxZIndexOf(input: GroupInputBase): number | undefined {
  const data = jsonOf(input.evidence, "app-data.json");
  const config = isRec(data) && isRec(data.config) ? data.config : undefined;
  const custom = isRec(config?.customConfig) ? config.customConfig : undefined;
  return typeof custom?.zindex === "number" && custom.zindex !== 0
    ? custom.zindex
    : undefined;
}

const ADMIN_Z =
  "4.x Admin, Manage Application → General Settings → Customize → Advanced Options → Max Z-Index";

function above4x(
  input: GroupInputBase,
  name: string,
  box: AptyBox,
  by: Cover,
): Finding {
  const set = maxZIndexOf(input);
  const page = by.zIndex;
  const used =
    set !== undefined &&
    box.zIndex !== undefined &&
    box.zIndex >= set &&
    box.zIndex <= set + LEVELS_4X;
  const covers = `${name} ${partOf(box)} an element of the page: ${elementOf(by)}, z-index ${page ?? "auto"}`;
  const evidence = evidenceOf(box, by);
  if (used) {
    return {
      ...row("4.x", "03"),
      label: "Max Z-Index is above the page's elements",
      status: "fail",
      reason: `${covers}. Max Z-Index in Admin is ${set}, so the 4.x player draws Apty just above ${set} and no longer looks at the page's own z-index values.`,
      fix:
        page !== undefined && page > MAX_Z - LEVELS_4X
          ? `Ask the page's developers to lower that element's z-index: ${page} is the highest a browser allows, so no value of Max Z-Index is above it.`
          : `In ${ADMIN_Z}, set a value above ${page ?? "that element's z-index"} (and below 2147483640), or clear it so the player finds the highest value itself. Publish and reload.`,
      evidence: [
        ...evidence,
        `app-data.json: config.customConfig.zindex = ${set}`,
      ],
    };
  }
  const atLimit = page !== undefined && page > MAX_Z - LEVELS_4X;
  return {
    ...row("4.x", "02"),
    label: "No element of the page is above Apty",
    status: "fail",
    reason: `${covers}. The 4.x player draws this box at z-index ${box.zIndex ?? "auto"}, from the highest value it last found on the page.`,
    fix: atLimit
      ? `Ask the page's developers to lower that element's z-index: at ${page} there is no room above it.`
      : `In ${ADMIN_Z}, set a value above ${page ?? "that element's z-index"}, publish and reload.`,
    evidence,
  };
}

function notSeen(version: AptyVersion, name: string, kind: Look["kind"]) {
  const onElement =
    version === "5.x" &&
    (kind === undefined ||
      ["tooltip", "launcher", "validation"].includes(kind));
  return {
    ...row(version, "04"),
    label: "Apty's box was on the page during the check",
    ...POSSIBLE,
    reason: `${name} was not drawn on this page when the check ran, so what covers it could not be seen.${
      onElement
        ? " The 5.x player also takes a tooltip, launcher or validation away while its element is less than two thirds in view, so a dialog or menu over the element hides it."
        : ""
    }`,
    fix: "Bring the page to the moment where it is covered, leave it open, and run the checks again. If it never appears there, ask why it is not showing instead.",
  } satisfies Finding;
}

/** @internal */
export function runLayering(
  version: AptyVersion,
  input: GroupInputBase,
): GroupOutput {
  const { look } = input;
  if (!look || !input.symptoms.includes("S-LAYER")) {
    return { rows: [], causes: [] };
  }
  if (!look.layers) {
    return collect(version, [
      {
        ...row(version, "04"),
        label: "Apty's box was on the page during the check",
        ...POSSIBLE,
        reason:
          "The page could not be read, so what covers Apty is not checked.",
        fix: "Open the page where it happens in this tab, leave the covered content open, and run the checks again.",
      },
    ]);
  }
  const { boxes, name } = asked(input, look, version);
  if (boxes.length === 0) {
    return collect(version, [notSeen(version, name, look.kind)]);
  }
  const under = boxes
    .filter((b) => b.by && b.covered > 0)
    .sort((a, b) => b.painted - a.painted || b.covered - a.covered);
  const [worst] = under;
  if (!worst?.by) {
    return collect(version, [
      {
        ...row(version, "02"),
        label: `Nothing of the page covers ${lower(name)} now`,
        status: "pass",
        reason: `${boxes.length === 1 ? "Its box" : `All ${boxes.length} boxes`} could be reached at every point tested. If it is covered only at a later moment, bring the page there, leave it open, and run the checks again.`,
      },
    ]);
  }
  const { by } = worst;
  const finding = by.top
    ? topLayer(version, name, worst, by, by.top)
    : worst.painted === 0
      ? seeThrough(version, name, worst, by)
      : version === "4.x"
        ? above4x(input, name, worst, by)
        : above5x(name, worst, by);
  return collect(version, [finding]);
}

const pack = (
  version: AptyVersion,
  files: readonly string[],
): CheckGroupPack<GroupInputBase> => ({
  id: `layering-${version === "4.x" ? "4x" : "5x"}`,
  version,
  groups: ["Platform"],
  files: (v: AptyVersion, symptom: SymptomId) =>
    v === version && symptom === "S-LAYER" ? [...files] : [],
  run: (input) => runLayering(version, input),
});

export const layering4x = pack("4.x", ["app-data.json", ...NAME_FILES_4X]);
export const layering5x = pack("5.x", NAME_FILES_5X);
