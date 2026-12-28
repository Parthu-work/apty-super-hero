/**
 * The 5.x announcement rows (Phase 3, AN5). The content check already holds
 * publish, segments and the visibility rule (CNV, A5-03), and the schema
 * drop (SCH-01). Paths are under apty-dap `packages/` at `3f3adba`.
 */

import {
  type AptyVersion,
  type CheckGroup,
  SAVED_WEEKDAYS_FROM,
  type SymptomId,
  savedWeekdayOffset,
} from "@apty/agent-core";
import type { OpenDialog } from "../probes/page-5x.js";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { isRec, labelOf, type Rec, records, text } from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import { namedItem } from "./tooltip-5x.js";
import type { LoadedFile, RuleId } from "./types.js";
import { userIdentityFinding } from "./workflow-5x.js";

/** @internal */
export interface AnnouncementPage5x {
  /** The reader's language, as the SE named it. */
  language?: string;
  /** The ids in the host page's Later key, or "unknown" when it could not be read. */
  later?: readonly string[] | "unknown";
  /** A5-07: the Apty dialogs whose markers are on the page (an announcement by its test-id suffix). */
  openDialogs?: readonly OpenDialog[];
  /** C-2: whether the page holds the external user ID app-data.json names. */
  pageUser?: "found" | "absent";
}

/** @internal */
export interface AnnouncementGroupInput extends GroupInputBase {
  page: AnnouncementPage5x;
}

const V: AptyVersion = "5.x";
const DEFAULT_LOCALE = "en";
/** `storage/window-session-storage.service.ts:9` with the service's prefix. */
const LATER_KEY = "apty_player_session_storage_later_announcements";
const DAY = 24 * 60 * 60 * 1000;

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

/**
 * The locale row the mapper renders: the reader's own row when there is one,
 * else the English row (`announcement.mapper.ts:129`;
 * `shared/core/src/utilities/locale-fallback.ts:18-33`).
 */
function localeRow(item: Rec, language: string): Rec | undefined {
  const rows = records(item.locales);
  return (
    rows.find((r) => r.locale === language) ??
    rows.find((r) => r.locale === DEFAULT_LOCALE)
  );
}

/** `resolvePopupFrom` (`shared/contracts/src/dap/mappers/popup.mapper.ts:41-44`): the popup by source id. */
function popupOf(input: GroupInputBase, item: Rec): Rec | undefined {
  const sourceId = text(item.popupSourceId);
  if (!sourceId) return undefined;
  const file = input.evidence.files["popup.json"];
  return file ? keptRows(file).find((p) => p.sourceId === sourceId) : undefined;
}

/** A5-02: a locale row or a layout, else the mapper returns undefined (`announcement.mapper.ts:129-140`). */
function textFinding(
  item: Rec,
  popup: Rec | undefined,
  page: AnnouncementPage5x,
  subject: string,
): Finding {
  const base = row("AN5-A5-02", "A5-02", "Item", subject);
  const label =
    "The announcement has text in the reader's language or English, or a layout";
  const codes = records(item.locales).flatMap((l) => text(l.locale) ?? []);
  const evidence = [`languages: ${codes.join(", ") || "(none)"}`];
  if (popup) return { ...base, label, status: "pass", evidence };
  const language = page.language ?? DEFAULT_LOCALE;
  if (localeRow(item, language)) {
    return { ...base, label, status: "pass", evidence };
  }
  const linked = text(item.popupSourceId);
  return {
    ...base,
    label,
    status: page.language || codes.length === 0 ? "fail" : "unknown",
    ...(page.language || codes.length === 0 ? {} : { candidate: true }),
    reason: linked
      ? `The announcement links a layout that is not published, and has no ${language} or English text to fall back to, so the player drops it.`
      : `The announcement has no ${language} or English text and no layout, so the player drops it${page.language ? "" : " for a reader in any other language"}.`,
    fix: linked
      ? "In Studio, publish the linked layout again, or add the announcement's English text and publish."
      : "In Studio, add the announcement's English text (or the reader's language) and publish again.",
    evidence,
  };
}

/**
 * The action ids that end the announcement (`announcement.mapper.ts:153-167`):
 * a layout's dismiss and done, or, with custom actions, those once all are
 * played (`popup.mapper.ts:60-73`); else the body's DONE and DISMISS buttons.
 */
function acceptanceIds(
  item: Rec,
  popup: Rec | undefined,
  played: ReadonlySet<string>,
  language: string,
): Set<string> | undefined {
  if (popup) {
    const footer = isRec(popup.definition)
      ? popup.definition.footer
      : undefined;
    if (!isRec(footer) || !isRec(footer.dismiss)) return undefined;
    const ids = new Set<string>();
    const dismiss = text(footer.dismiss.id);
    if (dismiss) ids.add(dismiss);
    const custom = records(footer.customActions);
    if (custom.length === 0) {
      const done = text(footer.doneActionId);
      if (done) ids.add(done);
    } else if (custom.every((a) => played.has(text(a.id) ?? ""))) {
      for (const a of custom) ids.add(text(a.id) ?? "");
    }
    return ids;
  }
  const body = localeRow(item, language)?.contentJSON;
  const ids = new Set<string>();
  for (const r of records(isRec(body) ? body.rows : undefined))
    for (const column of records(r.columns))
      for (const action of records(
        isRec(column.ctas) ? column.ctas.actions : undefined,
      ))
        if (action.actionType === "DONE" || action.actionType === "DISMISS") {
          const id = text(action.id);
          if (id) ids.add(id);
        }
  return ids;
}

/** Whether what the reader sees was read and has no action that ends it: `ids` is its ending actions. */
function neverEnds(
  item: Rec,
  popup: Rec | undefined,
  ids: ReadonlySet<string> | undefined,
  language: string,
): boolean {
  if (ids?.size !== 0) return false;
  if (!popup) return isRec(localeRow(item, language)?.contentJSON);
  const footer = isRec(popup.definition) ? popup.definition.footer : undefined;
  return isRec(footer) && records(footer.customActions).length === 0;
}

const later = (a: string | undefined, b: unknown): string | undefined => {
  const t = text(b);
  if (!t) return a;
  if (!a) return t;
  return new Date(t) > new Date(a) ? t : a;
};

/** NONE/ONCE: the latest completion by an ending action (`announcement.mapper.ts:80-91`). */
function lastOnce(completions: Rec[], ids: Set<string>): string | undefined {
  return completions
    .filter((c) => ids.has(text(c.actionID) ?? ""))
    .reduce<string | undefined>(
      (at, c) => later(at, c.completionTime),
      undefined,
    );
}

/** REPEAT: the latest ending action's time across the schedule (`announcement.mapper.ts:43-68`). */
function lastRepeat(completions: Rec[], ids: Set<string>): string | undefined {
  let at: string | undefined;
  for (const c of completions) {
    if (!isRec(c.scheduleRange)) continue;
    for (const schedule of Object.values(c.scheduleRange)) {
      if (!isRec(schedule) || !isRec(schedule.actions)) continue;
      for (const [id, action] of Object.entries(schedule.actions))
        if (ids.has(id) && isRec(action)) at = later(at, action.completionTime);
    }
  }
  return at;
}

const daysDiff = (start: Date, end: Date) =>
  Math.floor((end.getTime() - start.getTime()) / DAY);
const weeksDiff = (start: Date, end: Date) =>
  Math.floor((daysDiff(start, end) + start.getDay()) / 7);
const monthsDiff = (start: Date, end: Date) =>
  end.getMonth() -
  start.getMonth() +
  12 * (end.getFullYear() - start.getFullYear());

function nthWeekday(today: Date, day: number, week: number): string {
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const firstTarget = ((7 + day - first.getDay()) % 7) + 1;
  return new Date(
    today.getFullYear(),
    today.getMonth(),
    firstTarget + (week - 1) * 7,
  ).toDateString();
}

function dayOf(option: Rec, today: Date, withMonth: boolean): boolean {
  const monthOk = !withMonth || today.getMonth() === option.month;
  if (option.type === "DATE") return monthOk && today.getDate() === option.date;
  if (option.type === "WEEK") {
    return (
      monthOk &&
      today.toDateString() ===
        nthWeekday(today, Number(option.day), Number(option.week))
    );
  }
  return option.type === "FIRST_VISIT";
}

/**
 * Whether today is a scheduled day within maxOccurrences
 * (`visibility-rules/recurrence-rule.service.ts:35-200`, from 5.2.5
 * rc-5.2.5:packages/libs/shared/core/src/utilities/announcement-recurrence.ts:175-320;
 * `shared/core/src/utilities/date-diff-counter.ts:5-24`).
 * @internal
 */
export function scheduledToday(
  props: Rec,
  startDate: string,
  today: Date,
  weekdayOffset: 0 | 1 = 1,
): boolean {
  const start = new Date(startDate);
  const every = Number(props.repeatFrequency) || 1;
  const max =
    props.endType === "OCCURRENCES" && typeof props.occurrences === "number"
      ? props.occurrences
      : undefined;
  const over = (count: number) => Boolean(max && count > max);
  const option = isRec(props.selectedRepeatOption)
    ? props.selectedRepeatOption
    : {};
  switch (props.repeatType) {
    case "DAILY": {
      const d = daysDiff(start, today);
      return !over(Math.floor(d / every) + 1) && d % every === 0;
    }
    case "WEEKLY": {
      const days = Array.isArray(props.selectedWeekDays)
        ? (props.selectedWeekDays as number[])
        : [];
      const weekday = (date: Date) => date.getDay() + weekdayOffset;
      const w = weeksDiff(start, today);
      const adjusted = days.every((d) => d < weekday(start)) ? w - every : w;
      const total = (Math.floor(adjusted / every) + 1) * days.length;
      const count = total - days.filter((d) => d > weekday(today)).length;
      return !over(count) && days.includes(weekday(today)) && w % every === 0;
    }
    case "MONTHLY": {
      const m = monthsDiff(start, today);
      return (
        !over(Math.floor(m / every) + 1) &&
        m % every === 0 &&
        dayOf(option, today, false)
      );
    }
    case "YEARLY": {
      const y = today.getFullYear() - start.getFullYear();
      return (
        !over(Math.floor(y / every) + 1) &&
        y % every === 0 &&
        dayOf(option, today, true)
      );
    }
    default:
      return false;
  }
}

/** `isShownInCurrentPeriod` (`recurrence-rule.service.ts:206-214`). */
function shownThisPeriod(last: Date, today: Date, props: Rec): boolean {
  const option = isRec(props.selectedRepeatOption)
    ? props.selectedRepeatOption
    : undefined;
  if (option?.type !== "FIRST_VISIT") {
    return last.toDateString() === today.toDateString();
  }
  const sameYear = last.getFullYear() === today.getFullYear();
  return props.repeatType === "YEARLY"
    ? sameYear
    : sameYear && last.getMonth() === today.getMonth();
}

function userFile(input: GroupInputBase): LoadedFile | undefined {
  return Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
}

/** A5-05 and A5-06: the recurrence rule on the user's completions (`recurrence-rule.service.ts:254-269`). */
function recurrenceFindings(
  input: AnnouncementGroupInput,
  item: Rec,
  popup: Rec | undefined,
  subject: string,
): Finding[] {
  const config = isRec(item.recurrenceConfig) ? item.recurrenceConfig : {};
  const repeat = config.type === "REPEAT";
  const base = repeat
    ? row("AN5-A5-06", "A5-06", "Audience", subject)
    : row("AN5-A5-05", "A5-05", "Audience", subject);
  const out: Finding[] = [];
  const user = userFile(input);
  const json =
    user?.status === "ok" && isRec(user.json) ? user.json : undefined;
  const progress = isRec(json?.toolsCompletionProgress)
    ? json.toolsCompletionProgress
    : undefined;
  const sourceId = text(item.sourceId);
  const completions = records(progress?.announcements).filter(
    (c) => c.id === sourceId,
  );
  const played = new Set(completions.flatMap((c) => text(c.actionID) ?? []));
  const language = input.page.language ?? DEFAULT_LOCALE;
  const ids = acceptanceIds(item, popup, played, language);
  const known = json !== undefined && ids !== undefined;
  const last = known
    ? repeat
      ? lastRepeat(completions, ids)
      : lastOnce(completions, ids)
    : undefined;
  if (!repeat) {
    const label =
      "Shown until the user ends it once (Done or Dismiss); then never again";
    if (neverEnds(item, popup, ids, language)) {
      out.push({
        ...base,
        label: "No button ends it, so it shows again on every load",
        ...(input.reported === "comes-back"
          ? { status: "unknown" as const, candidate: true }
          : { status: "info" as const }),
        reason:
          "A one-time announcement stops only once a Done or Dismiss action is recorded for the user, and this one has neither in the text shown here.",
        fix: "To make it stop, add a Done or Dismiss button in Studio and publish.",
      });
    } else {
      if (!known) {
        out.push({
          ...base,
          label,
          status: "unknown",
          reason:
            "The user's file was not read, so whether they already ended this announcement is not known; once they have, the player never shows it again.",
        });
      } else if (last) {
        out.push({
          ...base,
          label,
          status: "fail",
          reason: `The user ended this announcement on ${last}, and a one-time announcement is never shown again after that.`,
          fix: "To show it again, create a new announcement (the player keeps the user's record by the announcement's ID), or set this one to repeat.",
          evidence: [`users/{userId}.json: ended ${last}`],
        });
      } else {
        out.push({ ...base, label, status: "pass" });
      }
    }
    if (isRec(config.scheduleRange)) {
      out.push({
        ...row("AN5-A5-05", "A5-05", "Audience", `${subject}:schedule`),
        label:
          "The dates, times and time zone in its schedule are not enforced: only the user's record counts",
        status: "info",
      });
    }
    return out;
  }
  const props = isRec(config.repeatProperties) ? config.repeatProperties : {};
  const range = isRec(config.scheduleRange) ? config.scheduleRange : {};
  const today = new Date(input.now);
  const start = text(range.startDate);
  const offset = savedWeekdayOffset(input.evidence.playerRelease);
  const dueOn = (offset === undefined ? ([0, 1] as const) : [offset]).map(
    (days) => !start || scheduledToday(props, start, today, days),
  );
  const daysLate = props.repeatType === "WEEKLY" && offset !== 1;
  const late = daysLate
    ? ` Before Client ${SAVED_WEEKDAYS_FROM} a weekly announcement shows one day after each day chosen in Studio, and never for a Saturday.`
    : "";
  const lateFix = daysLate
    ? ` Client ${SAVED_WEEKDAYS_FROM} or later shows it on the chosen days.`
    : "";
  const label =
    "A repeating announcement: today is one of its days, within its count, and not yet shown in this period";
  if (known && last && shownThisPeriod(new Date(last), today, props)) {
    out.push({
      ...base,
      label,
      status: "fail",
      reason: `The user already ended it on ${last}, in this period, so it comes back on its next scheduled day.`,
      fix: "Wait for its next day, or change the schedule in Studio and publish.",
      evidence: [`users/{userId}.json: ended ${last}`],
    });
  } else if (!dueOn.some(Boolean)) {
    out.push({
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `By this browser's clock today is not one of its days, or it already showed its last occurrence. The player counts days on the user's own clock, and it has no start- or end-date guard.${late}`,
      fix: `Check the schedule's days and number of occurrences in Studio.${lateFix}`,
    });
  } else if (!dueOn.every(Boolean)) {
    out.push({
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `Whether today is one of its days depends on the Client version, which was not read.${late}`,
      fix: `Open the application with the player started and ask again.${lateFix}`,
    });
  } else {
    out.push({
      ...base,
      label,
      status: known ? "pass" : "unknown",
      ...(known
        ? {}
        : {
            reason:
              "The user's file was not read, so whether they already ended it in this period is not known.",
          }),
    });
  }
  return out;
}

/** A5-04: Later hides it for the tab's session (`visibility-rules/later-rule.service.ts:15-22`). */
function laterFinding(
  page: AnnouncementPage5x,
  sourceId: string,
  subject: string,
): Finding {
  const base = row("AN5-A5-04", "A5-04", "Audience", subject);
  const label = "The user has not chosen Later for it in this tab's session";
  if (Array.isArray(page.later)) {
    return page.later.includes(sourceId)
      ? {
          ...base,
          label,
          status: "fail",
          reason:
            "The user chose Later, so the player hides the announcement until the tab's session ends.",
          fix: "Open the page in a new tab (Later lasts for the tab's session only).",
          evidence: [`sessionStorage ${LATER_KEY}`],
        }
      : { ...base, label, status: "pass" };
  }
  return {
    ...base,
    label,
    status: "unknown",
    candidate: true,
    reason:
      "If the user chose Later in this tab, the player hides it until the tab's session ends.",
    fix: "Open the page in a new tab and look again.",
  };
}

/** A5-07: one at a time, by order (none last) then name (`cdn.service.ts:702-713`). */
function orderFindings(
  input: AnnouncementGroupInput,
  item: Rec,
  subject: string,
): Finding[] {
  const kept = keptRows(
    input.evidence.files["announcement.json"] as LoadedFile,
  );
  const rank = (a: Rec, b: Rec) => {
    const pa = typeof a.order === "number" && a.order ? a.order : undefined;
    const pb = typeof b.order === "number" && b.order ? b.order : undefined;
    if (pa === pb) return labelOf(a).localeCompare(labelOf(b));
    if (!pa) return 1;
    if (!pb) return -1;
    return pa - pb;
  };
  const sorted = [...kept].sort(rank);
  const before = sorted.slice(0, Math.max(sorted.indexOf(item), 0));
  const base = row("AN5-A5-07", "A5-07", "Item", subject);
  const label = "Only one announcement shows at a time";
  const out: Finding[] = [];
  if (before.length > 0) {
    out.push({
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `${before.length} announcement${before.length === 1 ? " comes" : "s come"} first by order and name (${before
        .slice(0, 3)
        .map(labelOf)
        .join(
          ", ",
        )}); if one of them passes its rules for this user, it shows instead.`,
      fix: "Give this announcement a lower order number in Studio, or end the others first.",
    });
  } else {
    out.push({ ...base, label, status: "pass" });
  }
  const others = otherDialogs(input.page.openDialogs, labelOf(item));
  if (others.length > 0) {
    out.push({
      ...row("AN5-A5-07", "A5-07", "Item", `${subject}:dialog`),
      label: "No other Apty dialog is open",
      status: "unknown",
      candidate: true,
      reason: `The page shows ${others.join(", ")} from Apty, and the player shows no announcement while one is open. Whether it was open when the announcement was due is not known, and a running workflow can hold it back with no step on screen.`,
      fix: "Close the open dialog, reload and look again.",
      evidence: others.map((d) => `${d}: open in Apty's tool items`),
    });
  }
  return out;
}

const DIALOG_LABEL: Record<OpenDialog["kind"], string> = {
  announcement: "another announcement",
  knowledgeContent: "knowledge content",
  checklistSuccess: "a checklist success message",
  workflowStep: "a workflow step",
};

/** The player's test-id suffix for a name (`test-id-helper.ts:6-13@3f3adba`). */
function testIdSuffix(name: string): string {
  return name
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|(^|[^-])-+$/g, "$1")
    .replace(/-+/g, "-");
}

/** The open dialogs but the announcement itself, as their labels. */
function otherDialogs(
  open: readonly OpenDialog[] | undefined,
  name: string,
): string[] {
  const own = testIdSuffix(name);
  return [
    ...new Set(
      (open ?? [])
        .filter((d) => !(d.kind === "announcement" && d.key === own))
        .map((d) => DIALOG_LABEL[d.kind]),
    ),
  ];
}

/** A5-08: a link opens it with no visibility rule, but it must survive the mapper (`permalink/permalink.service.ts:120-122`; `cdn/cdn.service.ts:924-935`). */
function linkFinding(text02: Finding, subject: string): Finding {
  const base = row("AN5-A5-08", "A5-08", "Launch", subject);
  const label =
    "A link opens the announcement with no audience, rule, Later or repeat check";
  return text02.status === "fail"
    ? {
        ...base,
        label,
        status: "fail",
        reason:
          "A link skips the audience and rules, but the announcement is still dropped: it has no text and no layout for this reader.",
        ...(text02.fix ? { fix: text02.fix } : {}),
      }
    : { ...base, label, status: "pass" };
}

/**
 * P5-01 for the announcement: the layout's text in the reader's language,
 * else English, else none, when its buttons read their canonical names
 * (`shared/contracts/src/dap/mappers/popup.mapper.ts:46-49`).
 */
function layoutTextFinding(
  popup: Rec,
  page: AnnouncementPage5x,
  subject: string,
): Finding {
  const base = row("AN5-P5-01", "P5-01", "Item", `${subject}:layout`);
  const language = page.language ?? DEFAULT_LOCALE;
  const codes = records(popup.locales).flatMap((l) => text(l.locale) ?? []);
  const label = `The layout has text in ${language}`;
  const evidence = [`popup.json languages: ${codes.join(", ") || "(none)"}`];
  if (codes.includes(language)) {
    return { ...base, label, status: "pass", evidence };
  }
  if (codes.includes(DEFAULT_LOCALE)) {
    return {
      ...base,
      label,
      status: "info",
      reason: `The layout has no ${language} text, so it shows its English text.`,
      evidence,
    };
  }
  return {
    ...base,
    label,
    status: "fail",
    reason: `The layout has no ${language} or English text, so it shows with no text of its own and its buttons read their default names.`,
    fix: `In Studio, add the layout's ${language} or English text and publish it again.`,
    evidence,
  };
}

/** @internal */
export function runAnnouncement5x(input: AnnouncementGroupInput): GroupOutput {
  const shown = input.symptoms.includes("S-ANNOUNCE");
  const linked = input.symptoms.includes("S-LINK");
  if (!shown && !linked) return { rows: [], causes: [] };
  const { item } = namedItem(input, "announcement.json");
  if (!item) return { rows: [], causes: [] };
  const subject = text(item.sourceId) ?? labelOf(item);
  const popup = popupOf(input, item);
  const text02 = textFinding(item, popup, input.page, subject);
  const out: Finding[] = [text02];
  if (popup) out.push(layoutTextFinding(popup, input.page, subject));
  if (shown) {
    const identity = userIdentityFinding(input);
    if (identity) out.push(identity);
    out.push(
      laterFinding(input.page, text(item.sourceId) ?? "", subject),
      ...recurrenceFindings(input, item, popup, subject),
      ...orderFindings(input, item, subject),
    );
  }
  if (linked) out.push(linkFinding(text02, subject));
  return collect(V, out);
}

export const announcement5x: CheckGroupPack<AnnouncementGroupInput> = {
  id: "announcement-5x",
  version: V,
  groups: ["Item", "Audience", "Launch", "User history"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && (symptom === "S-ANNOUNCE" || symptom === "S-LINK")
      ? ["app-data.json", "announcement.json", "popup.json", "segment.json"]
      : [],
  run: runAnnouncement5x,
};
