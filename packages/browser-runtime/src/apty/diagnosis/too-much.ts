/**
 * Why something of Apty's shows, starts or runs more than it should: to too
 * many people, on too many pages, past its end, at every visit, or again
 * and again. The other groups ask what stops an item, so for these messages
 * only this one's findings are the answer.
 *
 * apty-dap @3f3adba (5.x), `P` = `packages/apps/player/src/main-content-script`:
 * - no visibility rule, or no segment, lets the item through
 *   (`P/visibility-rules/rule-engine-visibility-rule.service.ts:20-23`,
 *   `P/visibility-rules/segments-rule.service.ts:29-32`);
 * - `EVERY_TIME` starts at each rise of the rule, and a rule already true
 *   when the page loads counts as one
 *   (`P/tool-items/workflow/workflow-autotrigger.service.ts:47-54,103-109`);
 * - an announcement's dates are not enforced, and no other kind has any
 *   (`packages/libs/client/tool-items-schema/src/mappers/announcement.mapper.ts:70-120`,
 *   `P/visibility-rules/recurrence-rule.service.ts:254-270`);
 * - the DOM_CHANGE scripts run at every evaluation pass, at most one each
 *   500 ms while the page changes
 *   (`P/tool-items/rule-engine/player-rule-evaluation.bindings.ts:151-158`,
 *   `packages/libs/client/rules-evaluation/src/evaluation/rule-evaluation.service.ts:28-31,78-81`).
 *
 * apty-assist @bbb4cbc (4.x), `A` = `player3.0/src/components`:
 * - for a user in no active segment the segments limit nothing: every
 *   workflow, knowledge content, launcher and checklist passes
 *   (`A/tools-ui/segments/segments.selectors.ts:37-110`), and every tooltip
 *   and validation (`A/tools-ui/tooltips/tooltips.selectors.ts:34-36`,
 *   `A/tools-ui/validations/validations.selectors.ts:32-34`); an
 *   announcement too, before ANNOUNCE_NO_SEGMENT_HIDDEN_FROM
 *   (`A/tools-ui/announcements/announcements.effects.ts:134-139`);
 * - an item with no rule result shows (`tooltips.selectors.ts:29-30`);
 * - the auto-trigger record goes to the browser's storage for the site and,
 *   for a user Apty knows by ID, to the saved user record
 *   (`A/app/user-identification/user-identification.effects.ts:277-292`);
 * - every page change runs the rules, and their scripts, again
 *   (`A/app/rule-engine/rule-engine.effects.ts:86-91,334-338`), while the
 *   segment script runs once per load
 *   (`A/Technical/resolver/resolver.effects.ts:121`).
 */
import {
  ANNOUNCE_NO_SEGMENT_HIDDEN_FROM,
  type AptyVersion,
  changedIn4x,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Excess,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { isHideRule } from "./content-not-visible.js";
import { schedule4x } from "./item-gates-4x.js";
import { FILES_4X } from "./item-rules.js";
import { names4x } from "./named-item.js";
import {
  fileOf,
  isRead,
  isRec,
  jsonOf,
  namesOf,
  type Rec,
  records,
  resolveItems,
  text,
  texts,
} from "./pack-kit.js";
import { type ContentKind, KINDS } from "./types.js";

const KIND_OF: Partial<Record<SymptomId, ContentKind>> = {
  "S-LIST": "workflow",
  "S-AUTO": "workflow",
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
  "S-ANNOUNCE": "announcement",
  "S-CHECKLIST": "checklist",
  "S-ONBOARD": "checklist",
  "S-KC": "knowledgeContent",
};

export const kindAsked = (
  symptoms: readonly SymptomId[],
): ContentKind | undefined =>
  symptoms.map((s) => KIND_OF[s]).find((kind) => kind !== undefined);

/** Shown at an element, so only on the pages that have it. */
const AT_ELEMENT: ReadonlySet<ContentKind> = new Set([
  "tooltip",
  "launcher",
  "validation",
]);

/** The one 4.x item with that ID or name, in any language it is published in. */
function item4x(
  { evidence, query }: GroupInputBase,
  file: string,
): Rec | undefined {
  const wanted = query?.trim().toLowerCase();
  const found = records(jsonOf(evidence, file)).filter(
    (i) =>
      String(i.id) === wanted ||
      names4x(i).some((n) => n.trim().toLowerCase() === wanted),
  );
  return found.length === 1 ? found[0] : undefined;
}

const quoted = (names: readonly string[]) =>
  names.map((name) => `"${name}"`).join(", ");

interface Limits {
  name: string;
  kind: ContentKind;
  ruleId: string | undefined;
  ruleName: string;
  /** 5.x: set to Hide on 4.x, which 5.x reads as Show. */
  hide?: boolean;
  /** The message says the item came from 4.x. */
  migrated?: boolean;
  /** The segments that list the item; undefined when their file was not read. */
  segments: string[] | undefined;
  where: string;
}

const nowhereElse = (kind: ContentKind) =>
  AT_ELEMENT.has(kind) ? "every page that has its element" : "every page";

/** Nothing limits it, or only one of the two does. */
function limitFindings(
  version: AptyVersion,
  {
    name,
    kind,
    ruleId,
    ruleName,
    segments,
    where,
    hide = false,
    migrated = false,
  }: Limits,
  excess: Excess,
  studio: string,
): Finding[] {
  const lost = migrated
    ? " If it had one on 4.x, the migration may not have been able to convert it: it keeps the item and drops that rule."
    : "";
  const v = version === "4.x" ? "4x" : "5x";
  const base = { subject: name, evidence: [where] };
  const label = KINDS[kind].label;
  if (!ruleId && segments?.length === 0) {
    return [
      {
        ...base,
        ruleId: "OVR-01",
        condition: `OVR-01/${v}`,
        group: "Audience",
        label: "Nothing limits who sees it, or where",
        status: "fail",
        reason:
          version === "4.x"
            ? `"${name}" has no visibility rule and no segment lists it, so everyone outside your segments sees it, on ${nowhereElse(kind)}.`
            : `"${name}" has no visibility rule and no segment lists it, so everyone sees it, on ${nowhereElse(kind)}.${lost}`,
        fix: `In ${studio}, ${excess === "pages" ? `give the ${label} a visibility rule for the pages it belongs on` : `add the ${label} to a segment of the people it is for`}, then publish and reload.`,
      },
    ];
  }
  const out: Finding[] = [];
  if (!ruleId) {
    out.push({
      ...base,
      ruleId: "OVR-02",
      condition: `OVR-02/${v}`,
      group: "Rules",
      label: "No visibility rule limits the pages",
      ...(excess === "pages"
        ? { status: "fail" as const }
        : { status: "info" as const }),
      reason: `"${name}" has no visibility rule, so it shows on ${nowhereElse(kind)}${segments ? ` to the people in ${quoted(segments)}` : ""}.${lost}`,
      fix: `In ${studio}, give the ${label} a visibility rule for the pages it belongs on, then publish and reload.`,
    });
  } else if (hide) {
    out.push({
      ...base,
      ruleId: "OVR-03",
      condition: "OVR-03/5x",
      group: "Rules",
      label: `Visibility rule "${ruleName}" was set to Hide`,
      status: "fail",
      reason: `"${name}" was set to hide where "${ruleName}" is true, but 5.x shows an item only while its rule is true. So it shows exactly where it should be hidden.`,
      fix: `In ${studio}, turn the conditions of "${ruleName}" around, so it is true where the ${label} should show, then publish and reload.`,
      evidence: [`${where}`, "visibilityRuleAction HIDE"],
      variant: "hide",
    });
  } else {
    out.push({
      ...base,
      ruleId: "OVR-03",
      condition: `OVR-03/${v}`,
      group: "Rules",
      label: `Visibility rule "${ruleName}"`,
      status: "unknown",
      candidate: true,
      reason: `"${name}" shows wherever its visibility rule "${ruleName}" is true${segments?.length === 0 ? ", for everyone: no segment lists it" : ""}. On a page or for a person it should not show, that rule is wider than meant.`,
      fix: `In ${studio}, check what "${ruleName}" matches${segments?.length === 0 ? `, or add the ${label} to a segment` : ""}, then publish and reload.`,
    });
  }
  if (segments === undefined) {
    out.push({
      ...base,
      ruleId: "OVR-04",
      condition: `OVR-04/${v}`,
      group: "Audience",
      label: "The segments were not read, so who it is for is not known",
      status: "unknown",
    });
  } else if (segments.length > 0) {
    out.push({
      ...base,
      ruleId: "OVR-04",
      condition: `OVR-04/${v}`,
      group: "Audience",
      label: `Limited to ${quoted(segments)}`,
      ...(excess === "people"
        ? { status: "unknown" as const, candidate: true }
        : { status: "info" as const }),
      reason: `"${name}" is for the people in ${quoted(segments)}. Someone else who sees it matches one of ${segments.length === 1 ? "its" : "their"} conditions.`,
      fix: `In ${studio}, check the conditions of ${quoted(segments)} against one of those people.`,
    });
  }
  return out;
}

function limits5x(
  { evidence, query, migrated }: GroupInputBase,
  kind: ContentKind,
): Limits | undefined {
  const spec = KINDS[kind];
  const [item, ...others] = resolveItems(
    records(jsonOf(evidence, spec.file)),
    query ?? "",
  );
  if (!query || !item || others.length > 0) return undefined;
  const id = text(item.sourceId) ?? text(item.id) ?? "";
  const ruleId = text(item.visibilityRuleId);
  const rule = records(jsonOf(evidence, "rule.json")).find(
    (r) => text(r.id) === ruleId,
  );
  const segments = fileOf(evidence, "segment.json");
  return {
    name: namesOf(item)[0] ?? query,
    kind,
    ruleId,
    ruleName: text(rule?.name) ?? ruleId ?? "",
    segments: isRead(segments)
      ? records(segments.json)
          .filter((s) => texts(s[spec.segmentField]).includes(id))
          .map((s) => text(s.name) ?? "(unnamed)")
      : undefined,
    hide: isHideRule(item),
    ...(migrated ? { migrated } : {}),
    where: `${spec.file} and segment.json: the item's visibilityRuleId, and the segments that list it`,
  };
}

function limits4x(
  input: GroupInputBase,
  kind: ContentKind,
): Limits | undefined {
  const { evidence, query } = input;
  const { file, segmentField } = FILES_4X[kind];
  const item = item4x(input, file);
  if (!item) return undefined;
  // A checklist names its segments itself (`segments.selectors.ts:93-110`).
  const own = Array.isArray(item.segments) ? item.segments.map(String) : [];
  const lists = (segment: Rec) => {
    if (!segmentField) return own.includes(String(segment.id));
    const listed = segment[segmentField];
    return (
      Array.isArray(listed) &&
      listed.some((id) => String(id) === String(item.id))
    );
  };
  const attached = isRec(item.attachedRule) ? item.attachedRule : undefined;
  const ruleId = attached?.id == null ? undefined : String(attached.id);
  const rule = records(jsonOf(evidence, "rules.json")).find(
    (r) => String(r.id) === ruleId,
  );
  const segments = fileOf(evidence, "segments.json");
  return {
    name: names4x(item)[0] ?? query ?? "",
    kind,
    ruleId,
    ruleName: text(rule?.name) ?? ruleId ?? "",
    segments: isRead(segments)
      ? records(segments.json)
          .filter(lists)
          .map((s) => text(s.name) ?? String(s.id))
      : undefined,
    where: `${file} and segments.json: the item's attachedRule, and the segments that list it`,
  };
}

/**
 * A link to a 4.x announcement shows it before its segments, rule, schedule
 * and frequency are looked at (`announcements.effects.ts:177-182,273-293@bbb4cbc`).
 */
function openedByLink4x(input: GroupInputBase, name: string): Finding[] {
  const id = text(item4x(input, "announcement.json")?.externalUniqueId);
  return id
    ? [
        {
          ruleId: "OVR-08",
          condition: "OVR-08/4x",
          group: "Audience",
          subject: name,
          label: "It has a link of its own",
          status: "unknown",
          candidate: true,
          reason: `Anyone who opens the link to "${name}" gets it: the 4.x player shows it before it looks at segments, the rule or the schedule.`,
          fix: "Ask how they got it. If it was from a link, share that link only with the people it is for, or remove the announcement's external ID in 4.x Studio and publish.",
          evidence: [`announcement.json: externalUniqueId ${id}`],
        },
      ]
    : [];
}

const endAt = (name: string, version: "4x" | "5x") => ({
  ruleId: "OVR-10" as const,
  condition: `OVR-10/${version}`,
  group: "Item" as const,
  subject: name,
});

function ended5x(
  { name, kind, ruleId, where }: Limits,
  counted: boolean,
): Finding[] {
  const { label } = KINDS[kind];
  return [
    {
      ...endAt(name, "5x"),
      label: "The player ends nothing on a date",
      // A rule on the date, or a number of occurrences, could still end it.
      ...(ruleId || counted
        ? { status: "unknown" as const, candidate: true }
        : { status: "fail" as const }),
      reason: `The 5.x player does not stop showing ${/^[aeiou]/.test(label) ? "an" : "a"} ${label} on an end date, so "${name}" stays until it is unpublished${kind === "announcement" ? " or the user has closed it" : ""}.`,
      fix: `In Studio, unpublish the ${label}, or give it a visibility rule on the date, then publish and reload.`,
      evidence: [where],
    },
  ];
}

/** A repeating announcement stops after its number of occurrences. */
function isCounted(
  { evidence, query }: GroupInputBase,
  { kind }: Limits,
): boolean {
  if (kind !== "announcement") return false;
  const [item] = resolveItems(
    records(jsonOf(evidence, KINDS.announcement.file)),
    query ?? "",
  );
  const config = item?.recurrenceConfig;
  return isRec(config) && config.type === "REPEAT";
}

function ended4x(input: GroupInputBase, kind: ContentKind): Finding[] {
  const { file } = FILES_4X[kind];
  const item = item4x(input, file);
  if (!item) return [];
  const name = names4x(item)[0] ?? input.query ?? "";
  const { label } = KINDS[kind];
  // An announcement keeps its dates in `scheduleConfig`; the old fields count when it has none.
  const config = isRec(item.scheduleConfig) ? item.scheduleConfig : undefined;
  const range = isRec(config?.scheduleRange) ? config.scheduleRange : {};
  const dated: Rec = config
    ? {
        scheduleEnabled: text(config.type) !== "None",
        timeZone: range.timeZone,
        fromDate: range.startDate,
        toDate: range.endDate,
      }
    : item;
  const schedule = schedule4x(dated, input.now, "Local");
  const base = {
    ...endAt(name, "4x"),
    evidence: [`${file}: the item's schedule`],
  };
  if (schedule.kind === "off" || !dated.toDate) {
    return [
      {
        ...base,
        label: "It has no end date",
        status: "fail",
        reason: `"${name}" has no end date, so it stays until it is unpublished.`,
        fix: `In 4.x Studio, unpublish the ${label} or set the end of its schedule, then publish and reload.`,
      },
    ];
  }
  const end = String(dated.toDate);
  return [
    {
      ...base,
      label: `Its schedule ends on ${end}`,
      status: "unknown",
      candidate: true,
      reason:
        schedule.kind === "outside"
          ? `Today is outside the published schedule of "${name}", ${schedule.window}, so the player does not show it. A page that still shows it has not loaded the published version.`
          : `The published schedule of "${name}" ends on ${end}, so today it still shows.`,
      fix:
        schedule.kind === "outside"
          ? "Reload the page. If it still shows, check whether another item has the same text."
          : `In 4.x Studio, set the end of its schedule earlier or unpublish the ${label}, then publish and reload.`,
    },
  ];
}

const triggersOf = (item: Rec | undefined): Rec[] =>
  [
    ...records(item?.stepsAutoTrigger),
    ...records(item?.stepsAttachedRules),
  ].flatMap((step) => {
    const action = isRec(step.attachedRule)
      ? step.attachedRule.ruleAction
      : undefined;
    return isRec(action) && action.type !== "Visibility" ? [action] : [];
  });

const frequencyOf = (action: Rec): string =>
  text(isRec(action.metaData) ? action.metaData.frequency : undefined) ??
  "Once";

function nothingStartsIt(name: string, version: "4x" | "5x"): Finding {
  return {
    ruleId: "OVR-07",
    condition: `OVR-07/${version}`,
    group: "Auto-trigger",
    label: "It has no auto-trigger",
    status: "unknown",
    candidate: true,
    reason: `"${name}" has no auto-trigger, so its own settings never start it. Something else opens it: a launcher, a link, an announcement, or a run the player picks up again after a page load.`,
    fix: "Note what the user clicks or opens just before it starts, and look there.",
    subject: name,
  };
}

function often5x(input: GroupInputBase): Finding[] {
  const [item, ...others] = resolveItems(
    records(jsonOf(input.evidence, "workflow.json")),
    input.query ?? "",
  );
  if (!input.query || !item || others.length > 0) return [];
  const name = namesOf(item)[0] ?? input.query;
  const triggers = triggersOf(item);
  if (triggers.length === 0) return [nothingStartsIt(name, "5x")];
  const every = triggers.filter((t) => frequencyOf(t) === "EVERY_TIME");
  const at = {
    ruleId: "OVR-06" as const,
    condition: "OVR-06/5x",
    group: "Auto-trigger" as const,
    subject: name,
    evidence: ["workflow.json: stepsAutoTrigger, metaData.frequency"],
  };
  return every.length > 0
    ? [
        {
          ...at,
          label: 'Auto-trigger frequency: "Every time"',
          status: "fail",
          reason: `"${name}" is set to start every time its rule becomes true, and a rule that is true when the page loads counts, so it starts at every page load.`,
          fix: "In Studio, set the auto-trigger's frequency to Once, or to once a day, week or month, then publish and reload.",
        },
      ]
    : [
        {
          ...at,
          label: `Auto-trigger frequency: ${[...new Set(triggers.map(frequencyOf))].join(", ")}`,
          status: "unknown",
          candidate: true,
          reason: `"${name}" is set to ${[...new Set(triggers.map(frequencyOf))].join(", ")}, so it starts again only when the player has no record of the last start: another user, or one whose progress is not saved.`,
          fix: "Check that the page gives each user the same Apty user ID at every visit.",
        },
      ];
}

function often4x(input: GroupInputBase): Finding[] {
  const item = item4x(input, "flow.json");
  if (!item) return [];
  const name = names4x(item)[0] ?? input.query ?? "";
  const triggers = triggersOf(item).filter((t) => t.type === "AutoTrigger");
  if (triggers.length === 0) return [nothingStartsIt(name, "4x")];
  return [
    {
      ruleId: "OVR-06",
      condition: "OVR-06/4x",
      group: "Auto-trigger",
      label: `Auto-trigger frequency: ${[...new Set(triggers.map(frequencyOf))].join(", ")}`,
      status: "unknown",
      candidate: true,
      reason: `"${name}" starts again when the 4.x player finds no record that it already started. The record is in this browser's storage for this site and, for a user Apty knows by ID, in the saved user record. For a user with no ID, a private window, another browser or storage cleared at logout starts it again.`,
      fix: "Check that Apty gets each user's ID in this application, and whether the site clears its storage at logout.",
      evidence: ["flow.json: stepsAttachedRules, metaData.frequency"],
      subject: name,
    },
  ];
}

function scripts5x({ evidence }: GroupInputBase): Finding[] {
  const file = fileOf(evidence, "application-script.json");
  if (!isRead(file)) return [];
  const running = records(file.json).filter(
    (s) => s.executeOn === "DOM_CHANGE",
  );
  if (running.length === 0) return [];
  const names = running.flatMap((s) => text(s.name) ?? []);
  return [
    {
      ruleId: "OVR-09",
      condition: "OVR-09/5x",
      group: "Scripts",
      label: `${running.length} script(s) set to run on DOM change`,
      status: "fail",
      reason: `${names.length > 0 ? `The script ${quoted(names)}` : `${running.length} application script(s)`} runs on DOM change: again at every check of the rules, up to twice a second while the page changes. That is how it is meant to work.`,
      fix: "Write the script so that running it again changes nothing. If it should run once per page load, set it to run on application load in Studio, then publish and reload.",
      evidence: ["application-script.json: executeOn DOM_CHANGE"],
      subject: "application-script.json",
    },
  ];
}

function scripts4x({ evidence }: GroupInputBase): Finding[] {
  const file = fileOf(evidence, "rules.json");
  if (!isRead(file)) return [];
  const scripted = records(file.json).filter((rule) => {
    const pools = isRec(rule.ruleContextPool) ? rule.ruleContextPool : {};
    return (
      isRec(pools.customScriptPool) &&
      Object.keys(pools.customScriptPool).length > 0
    );
  });
  return [
    {
      ruleId: "OVR-09",
      condition: "OVR-09/4x",
      group: "Scripts",
      label:
        scripted.length > 0
          ? `${scripted.length} rule script(s) run at every page change`
          : "No rule has a script",
      status: "unknown",
      candidate: true,
      reason:
        scripted.length > 0
          ? `${scripted.length} rule(s) have a custom script (${quoted(scripted.slice(0, 3).map((r) => text(r.name) ?? String(r.id)))}). The player runs the rules again whenever the page changes, so those scripts run many times. The segment script and the application's script run once per page load.`
          : "The 4.x segment script and the application's script run once per page load, so a script that runs again means the page loaded again.",
      fix:
        scripted.length > 0
          ? "Write the rule's script so that running it again changes nothing."
          : "Check whether moving between pages reloads the whole page.",
      evidence: ["rules.json: ruleContextPool.customScriptPool"],
      subject: "rules.json",
    },
  ];
}

const FILES_OF = (
  version: AptyVersion,
  symptom: SymptomId,
): readonly string[] => {
  if (symptom === "S-SCRIPT") {
    return version === "4.x" ? ["rules.json"] : ["application-script.json"];
  }
  const kind = KIND_OF[symptom];
  if (!kind) return [];
  return version === "4.x"
    ? [FILES_4X[kind].file, "rules.json", "segments.json"]
    : [KINDS[kind].file, "rule.json", "segment.json"];
};

export const tooMuch5x: CheckGroupPack<GroupInputBase> = {
  id: "too-much-5x",
  version: "5.x",
  groups: ["Audience", "Rules", "Auto-trigger", "Scripts"],
  files: (version, symptom) =>
    version === "5.x" ? [...FILES_OF("5.x", symptom)] : [],
  run: (input) => {
    const { excess } = input;
    if (!excess) return { rows: [], causes: [] };
    if (excess === "often") return collect("5.x", often5x(input));
    if (excess === "script") return collect("5.x", scripts5x(input));
    const kind = kindAsked(input.symptoms);
    const limits = kind ? limits5x(input, kind) : undefined;
    if (excess === "ended") {
      return collect(
        "5.x",
        limits ? ended5x(limits, isCounted(input, limits)) : [],
      );
    }
    return collect(
      "5.x",
      limits ? limitFindings("5.x", limits, excess, "Studio") : [],
    );
  },
};

export const tooMuch4x: CheckGroupPack<GroupInputBase> = {
  id: "too-much-4x",
  version: "4.x",
  groups: ["Audience", "Rules", "Auto-trigger", "Scripts"],
  files: (version, symptom) =>
    version === "4.x" ? [...FILES_OF("4.x", symptom)] : [],
  run: (input) => {
    const { excess } = input;
    if (!excess) return { rows: [], causes: [] };
    if (excess === "often") return collect("4.x", often4x(input));
    if (excess === "script") return collect("4.x", scripts4x(input));
    const kind = kindAsked(input.symptoms);
    if (excess === "ended") {
      return collect("4.x", kind ? ended4x(input, kind) : []);
    }
    const limits = kind ? limits4x(input, kind) : undefined;
    if (!kind || !limits) return { rows: [], causes: [] };
    const listed = limits.segments ?? [];
    const findings = limitFindings("4.x", limits, excess, "4.x Studio");
    if (kind === "announcement" && excess === "people") {
      findings.push(...openedByLink4x(input, limits.name));
    }
    const hidden =
      kind === "announcement"
        ? changedIn4x(
            input.evidence.playerRelease,
            ANNOUNCE_NO_SEGMENT_HIDDEN_FROM,
          )
        : "before";
    if (hidden !== "after" && listed.length > 0 && excess === "people") {
      findings.unshift({
        ruleId: "OVR-05",
        condition: "OVR-05/4x",
        group: "Audience",
        label: "People in no segment see it too",
        status: "unknown",
        candidate: true,
        reason: `"${limits.name}" is listed in ${quoted(listed)}, but ${hidden === "before" ? "the 4.x player" : `a 4.x player before Client ${ANNOUNCE_NO_SEGMENT_HIDDEN_FROM}`} applies segments only to people who are in one. Someone in none of the application's segments sees every ${KINDS[kind].label}, this one included.`,
        fix: `In 4.x Admin, add a segment that everyone else falls in, without this ${KINDS[kind].label}, or give the ${KINDS[kind].label} a visibility rule. Then publish and reload.`,
        evidence: [limits.where],
        subject: limits.name,
      });
    }
    return collect("4.x", findings);
  },
};
