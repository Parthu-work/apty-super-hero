/**
 * The gates a 4.x tool item passes before it shows (Phase 2: TP4, LN4,
 * VD4): its schedule, its frame, its element, its visibility rule and the
 * active segments. Flows share the schedule and the segments. Paths are
 * under apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import { type CheckGroup, rules } from "@apty/agent-core";
import type { Finding, GroupInputBase } from "./check-group.js";
import { flowNames, resolveFlows } from "./content-not-visible-4x.js";
import { elementWhere4x, framePath4x, placeText } from "./element-frames-4x.js";
import { frameVerdict } from "./frames-4x.js";
import { NAME_FILES_4X } from "./named-item.js";
import {
  emptyAs,
  fileOf,
  given,
  listKnown,
  notThere,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import type { ElementOnPage, PageFacts4x } from "./page-facts-4x.js";
import { flagsUnread4x, publishing4x } from "./publishing-4x.js";
import { droppedItemCause } from "./schema-causes.js";
import type { ClientEvidence, RuleId } from "./types.js";

const DAY = 86_400_000;

export interface Item4x {
  family: "TP4" | "LN4" | "VD4" | "AN4" | "KC4" | "ON4" | "SB4";
  noun:
    | "tooltip"
    | "launcher"
    | "validation"
    | "announcement"
    | "knowledge content"
    | "onboarding task"
    | "workflow";
  /** The file the item is read from, when it is not `<noun>.json`. */
  file?: string;
  item: Rec;
  name: string;
  subject: string;
}

export interface Tool4xInput extends GroupInputBase {
  page: PageFacts4x;
}

const at = (g: Item4x, condition: string, group: CheckGroup) => ({
  ruleId: `${g.family}-${condition}` as RuleId,
  condition,
  group,
  subject: g.subject,
});

const validZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

export type Schedule4x =
  | { kind: "off" }
  | { kind: "no-zone" }
  | { kind: "bad-zone"; zone: string }
  | { kind: "edge" | "outside" | "inside"; window: string };

/**
 * `filterToolSetByDate`, `getDate` and `checkToolSetDates`
 * (`announcement.helpers.ts:29-32,59-92`): an open end is two days from
 * now; an empty zone fails `checkDatesForNonIE`; a zone the browser cannot
 * read throws, and the item is dropped.
 */
export function schedule4x(
  item: Rec,
  now: number,
  emptyZone?: string,
): Schedule4x {
  if (!item.scheduleEnabled) return { kind: "off" };
  const zone = text(item.timeZone) ?? emptyZone;
  if (!zone) return { kind: "no-zone" };
  if (zone !== "Local" && !validZone(zone)) return { kind: "bad-zone", zone };
  const from = item.fromDate
    ? Date.parse(String(item.fromDate))
    : now - 2 * DAY;
  const to = item.toDate ? Date.parse(String(item.toDate)) : now + 2 * DAY;
  const window = `${item.fromDate ?? "(none)"} to ${item.toDate ?? "(none)"} (${zone})`;
  // The player shifts "now" by the browser's offset outside "Local", so
  // within a day of either end the answer depends on the user's clock.
  if (
    Number.isNaN(from) ||
    Number.isNaN(to) ||
    Math.abs(now - from) < DAY ||
    Math.abs(now - to) < DAY
  ) {
    return { kind: "edge", window };
  }
  return now < from || now > to
    ? { kind: "outside", window }
    : { kind: "inside", window };
}

export function scheduleRow(
  g: Item4x,
  condition: string,
  now: number,
  emptyZone?: string,
): Finding | undefined {
  const s = schedule4x(g.item, now, emptyZone);
  const base = at(g, condition, "Item");
  const file = g.file ?? `${g.noun}.json`;
  const fix = `In 4.x Studio, fix the ${g.noun}'s schedule, publish and reload.`;
  switch (s.kind) {
    case "off":
      return undefined;
    case "no-zone":
      return {
        ...base,
        label: `"${g.name}" is scheduled with no time zone`,
        status: "fail",
        reason: `"${g.name}" is scheduled but its time zone is empty, so the 4.x player never shows it.`,
        fix,
        evidence: [`${file}: scheduleEnabled, timeZone empty`],
      };
    case "bad-zone":
      return {
        ...base,
        label: `"${g.name}" has an invalid time zone`,
        status: "fail",
        reason: `"${g.name}" is scheduled in the time zone "${s.zone}", which the player cannot read, so it drops the ${g.noun}.`,
        fix,
        evidence: [`${file}: timeZone = ${s.zone}`],
      };
    case "edge":
      return {
        ...base,
        label: `"${g.name}" is near the edge of its schedule`,
        status: "unknown",
        candidate: true,
        reason: `"${g.name}" is shown only ${s.window}; today is within a day of that window's edge, so it depends on the user's clock.`,
        evidence: [`${file}: schedule ${s.window}`],
      };
    case "outside":
      return {
        ...base,
        label: `"${g.name}" is outside its schedule`,
        status: "fail",
        reason: `"${g.name}" is scheduled ${s.window}, so the player does not show it now.`,
        fix,
        evidence: [`${file}: schedule ${s.window}`],
      };
    default:
      return {
        ...base,
        label: `"${g.name}" is within its schedule`,
        status: "pass",
      };
  }
}

/**
 * The item's page (frame) must be active (`isElementInArray(activeFrames,
 * formId)`, `array.helpers.ts:12`). Frame activity is the closed frame
 * service's, so only a frame that can never be active is decided.
 */
export function frameRow(
  g: Item4x,
  condition: string,
  evidence: GroupInputBase["evidence"],
  formId: unknown,
): Finding {
  const base = at(g, condition, "Context");
  const file = `${g.noun}.json`;
  if (formId == null || formId === "") {
    return {
      ...base,
      label: `"${g.name}" is attached to no page`,
      status: "fail",
      reason: `"${g.name}" names no page (frame), and the player shows each ${g.noun} only on an active one, so it never shows.`,
      fix: `In 4.x Studio, attach the ${g.noun} to its page, publish and reload.`,
      evidence: [`${file}: no frame id`],
    };
  }
  const id = String(formId);
  const forms = fileOf(evidence, "form.json");
  if (notThere(forms) || forms.status === "empty") {
    return {
      ...base,
      label: `"${g.name}" needs a page, and form.json holds none`,
      status: "fail",
      reason: `form.json ${emptyAs(forms)}, so the player knows no page and none is ever active: no tooltip, launcher, validation or announcement shows.`,
      fix: "In 4.x Studio, publish the application's pages (or publish all its content again), then reload.",
      evidence: [`form.json: ${forms.status === "empty" ? "empty" : "404"}`],
    };
  }
  if (forms.status !== "ok") {
    return {
      ...base,
      label: `"${g.name}"'s page (form.json): not read`,
      status: "unknown",
      reason: `form.json was not read (${forms.status}), so frame ${id} is not checked.`,
    };
  }
  const frame = records(forms.json).find((f) => String(f.id) === id);
  const verdict = frameVerdict(frame);
  const label = text(frame?.name) ?? `frame ${id}`;
  if ("missing" in verdict) {
    return {
      ...base,
      label: `"${g.name}" needs ${label}, which form.json does not hold`,
      status: "fail",
      reason: `"${g.name}" is attached to frame ${id}, which is not in form.json, so it is never active and the ${g.noun} never shows.`,
      fix: `In 4.x Studio, publish the page the ${g.noun} is attached to, or attach it again, then reload.`,
      evidence: [`form.json: no frame ${id}`],
    };
  }
  if ("never" in verdict) {
    return {
      ...base,
      label: `${label} can never be active`,
      status: "fail",
      reason: `"${g.name}" needs ${label}, but ${verdict.never}, so the ${g.noun} never shows.`,
      fix: "In 4.x Studio, fix the page's identification, publish and reload.",
      evidence: [`form.json: frame ${id}`],
    };
  }
  return {
    ...base,
    label: `${label}: ${verdict.open}`,
    status: "unknown",
    reason: `"${g.name}" shows only while ${label} is active: every one of its identifications must be on the page.`,
    evidence: [`form.json: frame ${id}, ${verdict.type}`],
  };
}

/** The field that holds what each identification type looks for (`badge-service.helpers.ts:14-31`). */
const ELEMENT_FIELD: Record<number, string> = {
  1: "element",
  2: "customScript",
  3: "CSS",
  4: "XPath",
  5: "element",
};

/**
 * An item whose element cannot be looked for at all. No type means element
 * selection (`badge-service.helpers.ts:16`), an unknown one has no lookup
 * and no state (`element-identification.helpers.ts:57-76`), and an empty
 * script or XPath finds nothing (lines 25-46). What the closed selection
 * library does with an empty selector is not known, so that is a candidate.
 */
function noLookupRow(g: Item4x, condition: string): Finding | undefined {
  const raw = g.item.elementIdentificationType;
  const type = Number(raw) || 1;
  const base = {
    ...at(g, condition, "Element"),
    label: `"${g.name}" says how to find its element`,
    fix: `In 4.x Studio, select the ${g.noun}'s element again, publish and reload.`,
  };
  const kind = ELEMENT_TYPES[type];
  const field =
    g.noun === "validation" && (type === 1 || type === 5)
      ? "inputElement"
      : ELEMENT_FIELD[type];
  if (!kind || !field) {
    return {
      ...base,
      status: "fail",
      reason: `The ${g.noun}'s element is identified by type ${given(raw)}, which the 4.x player does not know, so it never finds the element and the ${g.noun} does not show.`,
      evidence: [`${g.noun}.json: elementIdentificationType = ${given(raw)}`],
    };
  }
  if (g.item[field]) return undefined;
  const reason = `The ${g.noun} finds its element by ${kind}, but none is saved`;
  const evidence = [`${g.noun}.json: ${field} is not set`];
  return type === 2 || type === 4
    ? {
        ...base,
        status: "fail",
        reason: `${reason}, so the player finds nothing and does not show it.`,
        evidence,
      }
    : {
        ...base,
        status: "unknown",
        candidate: true,
        reason: `${reason}, so the player most likely finds nothing and does not show it.`,
        evidence,
      };
}

const ELEMENT_TYPES: Record<number, string> = {
  1: "element selection",
  2: "custom script",
  3: "CSS",
  4: "XPath",
  5: "jQuery",
};

/** The key the page probe answers an item's element under. */
const elementKey = (g: Item4x) => `${g.noun}-${String(g.item.id)}`;

/**
 * The element must be `Present`, visible and passing the hit test
 * (tooltips `tooltips.selectors.ts:28`; launchers and validations alike),
 * in the top page or, with a frame path, in the frame it leads to
 * (`element-frames-4x.ts`). Only an XPath answer is the player's own
 * lookup; the others use its closed selection library (AUDIT-CORRECTIONS
 * D6.3), so they are candidates. A frame the page's player does not run
 * in, and a frame path deeper than any frame on the page, fail whatever
 * the type.
 */
export function elementRow(
  g: Item4x,
  condition: string,
  page: PageFacts4x,
): Finding {
  return page.markers?.includes(elementKey(g))
    ? {
        ...at(g, condition, "Element"),
        source: "page",
        label: `The player itself found the ${g.noun}'s element on this page and marked it`,
        status: "pass",
        evidence: [`data-apty-${g.noun}-${String(g.item.id)} is on the page`],
      }
    : (noLookupRow(g, condition) ?? probedElementRow(g, condition, page));
}

function probedElementRow(
  g: Item4x,
  condition: string,
  page: PageFacts4x,
): Finding {
  const type = Number(g.item.elementIdentificationType) || 1;
  const kind =
    ELEMENT_TYPES[type] ?? `type ${given(g.item.elementIdentificationType)}`;
  const base = { ...at(g, condition, "Element"), source: "page" as const };
  const label = `The ${g.noun}'s element is on the page and visible (${kind})`;
  const path = framePath4x(g.item);
  const located = elementWhere4x(page, elementKey(g), path);
  const exact = type === 4;
  const closed = exact
    ? ""
    : ` The player finds ${kind} elements with its closed selection library, which this probe does not run, so this is likely but not certain.`;
  const reselect = `Select the ${g.noun}'s element again in 4.x Studio on this page so it records the frame the element is in, then publish.`;
  const decided = (reason: string, fix: string): Finding =>
    exact
      ? { ...base, label, status: "fail", reason, fix }
      : {
          ...base,
          label,
          status: "unknown",
          candidate: true,
          reason: `${reason}${closed}`,
          fix,
        };
  if (located.kind === "no-frame") {
    const frames = path.join(" > ");
    const deep = `${located.levels} level${located.levels === 1 ? "" : "s"} deep`;
    const elsewhere = located.elsewhere
      ? ` Its element is in ${placeText(located.elsewhere)} instead.`
      : "";
    if (located.why === "no-depth") {
      return {
        ...base,
        label,
        status: "fail",
        reason: `The ${g.noun} is looked for only inside frame ${frames}, ${deep}, and this page has no frame that deep, so the player does not show it.${elsewhere}`,
        fix: located.elsewhere
          ? reselect
          : `Open the page where the ${g.noun} belongs; if its frame is there, select the element again in 4.x Studio and publish.`,
      };
    }
    return {
      ...base,
      label,
      status: "unknown",
      ...(located.why === "no-match" ? { candidate: true } : {}),
      reason:
        located.why === "no-match"
          ? `The ${g.noun} is looked for only inside frame ${frames}, but no frame ${deep} on this page passes those selectors, so the player likely does not show it.${elsewhere}`
          : `The ${g.noun} is looked for only inside frame ${frames}; ${located.silent} frame${located.silent === 1 ? "" : "s"} ${deep} sit below a document that did not answer the Agent, so whether one of them is that frame is not known.`,
    };
  }
  if (located.kind === "frame") {
    const { reach, why, inferred, fix } = located.reach;
    if (reach === "unreachable") {
      return {
        ...base,
        label,
        status: "fail",
        reason: `The ${g.noun}'s element is in ${placeText(located.place)}. ${why}, so the player does not show the ${g.noun}.`,
        fix:
          fix ??
          `Attach the ${g.noun} to an element in a frame the player runs in, or change how Apty is deployed here (Extension or snippet in the framed application) so a player runs in that frame.`,
        ...(inferred ? { inferred } : {}),
      };
    }
    if (reach === "unknown") {
      return {
        ...base,
        label,
        status: "unknown",
        reason: `The ${g.noun}'s element is in ${placeText(located.place)}. ${why}.`,
      };
    }
  }
  const here =
    located.kind === "frame"
      ? `in its frame (${placeText(located.place)})`
      : "on this page";
  const seen: ElementOnPage =
    located.kind === "top" || located.kind === "frame"
      ? located.state
      : "unknown";
  if (located.kind === "top" && located.inFrame) {
    return decided(
      `The ${g.noun}'s element is not in the top page, where the player looks for a ${g.noun} that names no frame; it is in ${placeText(located.inFrame)}, so the player does not show it.`,
      reselect,
    );
  }
  if (seen === "present") {
    return exact
      ? { ...base, label, status: "pass" }
      : {
          ...base,
          label,
          status: "unknown",
          reason: `The page's own lookup finds the element ${here}.${closed}`,
        };
  }
  if (seen === "not_visible" || seen === "absent") {
    const what =
      seen === "absent"
        ? `is not ${here}`
        : `is ${here} but covered or off screen, and the player needs it visible`;
    return decided(
      `The ${g.noun}'s element ${what}, so the player does not show it.`,
      seen === "absent"
        ? `Open the page where the ${g.noun} belongs; if the element is there, select it again in 4.x Studio and publish.`
        : "Scroll the element into view or close what covers it.",
    );
  }
  return {
    ...base,
    label,
    status: "unknown",
    reason: `The page was not probed for the ${g.noun}'s element.`,
  };
}

/**
 * Fail-open (`tooltips.selectors.ts:29-30`, launchers 55-56, validations
 * 26-30): only a result other than Show hides the item, and the result is
 * the player's rule engine's.
 */
export function ruleRow(
  g: Item4x,
  condition: string,
  evidence: GroupInputBase["evidence"],
): Finding | undefined {
  const attached = g.item.attachedRule as Rec | undefined;
  if (attached?.id == null) return undefined;
  const id = String(attached.id);
  const base = at(g, condition, "Rules");
  const file = fileOf(evidence, "rules.json");
  const known = listKnown(file) ? records(file.json) : undefined;
  const rule = known?.find((r) => String(r.id) === id);
  if (known && !rule) {
    return {
      ...base,
      label: `Rule ${id} is not in rules.json, so it never hides "${g.name}"`,
      status: "pass",
    };
  }
  const action = text(
    ((attached.ruleAction as Rec | undefined)?.metaData as Rec | undefined)
      ?.action,
  );
  const ruleName = text(rule?.name) ?? id;
  return {
    ...base,
    label: `Rule ${ruleName} decides whether "${g.name}" shows`,
    status: "unknown",
    candidate: true,
    reason: `The visibility rule ${ruleName}${action ? ` (action ${action})` : ""} is run by the player's rule engine; ${action === "Hide" ? "if it is true" : "if it is false"}, the ${g.noun} is hidden. Without a result it shows.`,
    evidence: [`${g.noun}.json: attachedRule.id = ${id}`],
  };
}

export type Active = { ids: Set<string>; open: string[]; known: boolean };

/** Which segments are active on this page (`segments.helpers.ts:11-37`), by the WP5 evaluator. */
export function activeSegments4x(page: PageFacts4x, segments: Rec[]): Active {
  const metadata =
    page.metadata ??
    ((): rules.Resolved => ({
      known: false,
      why: "the segment's keys come from the tenant's segment script",
    }));
  const ids = new Set<string>();
  const open: string[] = [];
  for (const s of segments) {
    const result = rules.segmentActive4x(s.conditions, metadata);
    if (result === true) ids.add(String(s.id));
    if (result === "unknown") open.push(text(s.name) ?? String(s.id));
  }
  return { ids, open, known: open.length === 0 };
}

/** Whether the segments, together, list an id under `key`. */
export const listedIn =
  (key: string, id: unknown) =>
  (segments: Rec[]): boolean =>
    segments.some(
      (s) =>
        Array.isArray(s[key]) &&
        (s[key] as unknown[]).some((x) => String(x) === String(id)),
    );

/**
 * With no active segment every item passes; else the active segments,
 * together, must list the item (`selectActiveToolSegments` unions their
 * lists, `segments.selectors.ts:120-127`). `lists` reads a set of segments.
 */
export function audienceRow(
  g: Item4x,
  condition: string,
  input: Tool4xInput,
  lists: (segments: Rec[]) => boolean,
  where: string,
): Finding {
  const base = { ...at(g, condition, "Audience"), source: "page" as const };
  const file = fileOf(input.evidence, "segments.json");
  if (!listKnown(file)) {
    return {
      ...base,
      label: "Segments: not read",
      status: "unknown",
      reason: `segments.json was not read (${file.status}).`,
    };
  }
  const segments = records(file.json);
  if (segments.length === 0) {
    return {
      ...base,
      label: `No segments: every user gets every ${g.noun}`,
      status: "pass",
    };
  }
  const active = activeSegments4x(input.page, segments);
  const nameOf = (s: Rec) => text(s.name) ?? String(s.id);
  const listing = segments.filter((s) => lists([s])).map(nameOf);
  const session = " (for this browser session)";
  if (active.ids.size > 0) {
    if (lists(segments.filter((s) => active.ids.has(String(s.id))))) {
      return {
        ...base,
        label: `"${g.name}" is in an active segment${session}`,
        status: "pass",
      };
    }
    if (active.known) {
      const names = segments
        .filter((s) => active.ids.has(String(s.id)))
        .map(nameOf);
      return {
        ...base,
        label: `"${g.name}" is in none of this user's segments${session}`,
        status: "fail",
        reason: `This user matches ${names.join(", ")}, none of which lists "${g.name}" in ${where}${listing.length ? ` (it is in ${listing.join(", ")})` : ""}, so the player hides it.`,
        fix: `In 4.x Studio, add the ${g.noun} to the user's segment, publish and reload.`,
        evidence: [`segments.json: ${segments.length} segments`],
      };
    }
  }
  if (active.known && active.ids.size === 0) {
    return {
      ...base,
      label: `This user matches no segment, so every ${g.noun} passes${session}`,
      status: "pass",
    };
  }
  return {
    ...base,
    label: `Segments decide in the browser: ${active.open.join(", ")}`,
    status: "unknown",
    candidate: listing.length < segments.length,
    reason: `"${g.name}" is ${listing.length ? `in ${listing.join(", ")}` : "in no segment"}; a user who matches any other segment does not get it, and a user who matches none gets every ${g.noun}. Whether this user matches ${active.open.join(", ")} is decided by the tenant's segment script.`,
  };
}

/** The item the SE named among the rows the player keeps, by id, then by name. */
export function namedItem4x(
  items: Rec[],
  query: string | undefined,
): Rec | undefined {
  if (!query) return undefined;
  const q = query.trim();
  const byId = items.filter((i) => String(i.id) === q);
  if (byId.length === 1) return byId[0];
  const wanted = q.toLowerCase();
  const byName = items.filter(
    (i) => text(i.name)?.trim().toLowerCase() === wanted,
  );
  if (byName.length === 1) return byName[0];
  const partial = items.filter((i) =>
    text(i.name)?.toLowerCase().includes(wanted),
  );
  return partial.length === 1 ? partial[0] : undefined;
}

/**
 * With publishing off, a locale change loads the knowledge content and
 * onboarding tasks from the Assist server (`resolver.effects.ts:185-203`),
 * and so are the launchers, tooltips and validations of the page's frames
 * (`badges.effects.ts:46-84`, both bbb4cbc): their CDN file alone does not
 * show what is published.
 */
const SERVER_TOO: ReadonlySet<Item4x["family"]> = new Set([
  "KC4",
  "ON4",
  "TP4",
  "LN4",
  "VD4",
]);

/**
 * Owner 3b-Q1: the item the SE named is in no row of its file, by the 4.x
 * workflow check's name rule, or none is named and the file has no row.
 * Only a file read decides; an unread one is the no-data rule's (C14). Each
 * file is the one the player loads for the kind
 * (`resolver.effects.ts:122-130`, `api/backend.ts:323-356`).
 */
const MAX_LISTED = 5;

export function notPublishedRows4x(
  {
    evidence,
    query,
    symptoms,
  }: { evidence: ClientEvidence; query?: string; symptoms: readonly string[] },
  g: Pick<Item4x, "family" | "noun"> & {
    file: string;
    /** The rule for a published item the player drops from this file. */
    dropped?: { ruleId: RuleId; condition: string };
  },
  namesOf: (item: Rec) => string[] = flowNames,
): Finding[] {
  const wanted = query?.trim();
  // A question that may be about another kind says nothing of this one's empty file.
  if (!wanted && symptoms.length > 1) return [];
  const file = fileOf(evidence, g.file);
  if (!listKnown(file)) return [];
  const items = records(file.json);
  if (!wanted && items.length > 0) return [];
  const matches = wanted ? resolveFlows(items, wanted, namesOf) : [];
  const label = wanted
    ? `“${wanted}” is in ${g.file}`
    : `${g.file} lists a ${g.noun}`;
  const missing = wanted ? `No ${g.noun} named “${wanted}”` : `No ${g.noun}`;
  if (matches.length > 1) {
    // The group found no single item to check; saying nothing read as a pass.
    const names = matches
      .slice(0, MAX_LISTED)
      .map((item) => namesOf(item)[0] ?? String(item.id));
    return [
      {
        ruleId: `${g.family}-D-42` as RuleId,
        condition: "D-42",
        group: "Item",
        subject: wanted ?? g.noun,
        label,
        status: "unknown",
        reason: `${matches.length} rows of ${g.file} match “${wanted}”: ${names.join(", ")}${matches.length > MAX_LISTED ? ", …" : ""}. Say which ${g.noun} you mean, and the check runs on it.`,
        evidence: [`${g.file}: ${matches.length} row(s) match “${wanted}”`],
      },
    ];
  }
  const [only] = matches;
  if (only) {
    const name = namesOf(only)[0] ?? String(only.id);
    const drop = g.dropped && droppedItemCause(file, only, g.noun, name, "");
    return g.dropped && drop
      ? [
          {
            ...g.dropped,
            group: "Item",
            subject: String(only.id),
            label: `The ${g.noun} "${name}" is one the player keeps`,
            status: "fail",
            reason: drop.summary,
            fix: drop.fix,
            evidence: drop.evidence,
          },
        ]
      : [];
  }
  // "The Owner help tooltip/launcher": it is published, as the other one.
  if (
    wanted &&
    symptoms.length > 1 &&
    Object.values(evidence.files).some(
      (other) =>
        NAME_FILES_4X.includes(other.name) &&
        resolveFlows(records(other.json), wanted, namesOf).length > 0,
    )
  ) {
    return [];
  }
  const base = {
    ruleId: `${g.family}-D-42` as RuleId,
    condition: "D-42",
    group: "Item" as const,
    subject: wanted ?? g.noun,
    label,
    evidence: [
      `${g.file}: ${items.length} row(s)${wanted ? `, none named “${wanted}”` : ""}`,
    ],
  };
  const publishing = publishing4x(evidence);
  if (SERVER_TOO.has(g.family) && publishing !== "on") {
    return [
      {
        ...base,
        status: "unknown",
        candidate: true,
        reason:
          publishing === "off"
            ? `${missing} is in ${g.file}, but this tenant's publishing flag is off, so the 4.x player can load its ${g.noun}s from the Assist server instead. Whether it is published there is NOT VERIFIED.`
            : `${flagsUnread4x(g.file)} ${missing} is in ${g.file}; whether it is published on the Assist server is NOT VERIFIED.`,
      },
    ];
  }
  return [
    {
      ...base,
      status: "fail",
      reason: `${missing} is published in this environment: ${g.file} ${notThere(file) ? "was never published (404)" : "holds none"}.`,
      fix: `In 4.x Studio, publish the ${g.noun} to this environment (check its name), then reload.`,
    },
  ];
}
