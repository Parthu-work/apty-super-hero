/**
 * The 4.x announcement rows (Phase 3, AN4). One announcement shows at a
 * time: the first, by priority then name, that passes the schedule, the
 * user's progress, goals, the session's dismissals, its rule, its frame,
 * the segments and all its conditions (`announcements.effects.ts:172-225`).
 * An announcement with no text for the locale is the schema row's
 * (SCH-01, A4-15). Paths are under apty-assist `player3.0/src/` at
 * `bbb4cbc`.
 */
import {
  ANNOUNCE_NO_SEGMENT_HIDDEN_FROM,
  type AptyVersion,
  AT_RISK_DROPPED_FROM,
  type CheckGroup,
  changedIn4x,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  activeSegments4x,
  audienceRow,
  frameRow,
  type Item4x,
  listedIn,
  namedItem4x,
  notPublishedRows4x,
  ruleRow,
  type Tool4xInput,
} from "./item-gates-4x.js";
import { fileOf, isRec, type Rec, records, text } from "./pack-kit.js";
import {
  clientVersionOf4x,
  type PageFacts4x,
  unknownRelease4x,
} from "./page-facts-4x.js";
import { droppedItemCause, keptRows } from "./schema-causes.js";
import type { LoadedFile, RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

const V: AptyVersion = "4.x";
const DAY = 86_400_000;

/** @internal */
export type Announcement4xInput = Tool4xInput;

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

/**
 * A4-03 / A4-04: `scheduleConfig` (`None` when absent; `One Time` from the
 * old fields when `scheduleEnabled`, `recurring-announcement.helpers.ts:135-151`)
 * must hold today (`:153-179`); one that fails is removed from the page's
 * list until it reloads (`announcements.effects.ts:263-269,295-313`).
 */
function scheduleFinding(item: Rec, now: number, subject: string): Finding[] {
  const config = isRec(item.scheduleConfig)
    ? item.scheduleConfig
    : item.scheduleEnabled
      ? {
          type: "One Time",
          scheduleRange: { startDate: item.fromDate, endDate: item.toDate },
        }
      : { type: "None" };
  const base = row("AN4-A4-03", "A4-03", "Audience", subject);
  const label = "Today is within the announcement's schedule";
  if (config.type === "None") return [{ ...base, label, status: "pass" }];
  const range = isRec(config.scheduleRange) ? config.scheduleRange : {};
  const from = Date.parse(`${String(range.startDate ?? "")}T00:00:00Z`);
  const to = Date.parse(`${String(range.endDate ?? "")}T23:59:59Z`);
  const window = `${String(range.startDate ?? "(none)")} to ${String(range.endDate ?? "(none)")}`;
  const out: Finding[] = [];
  if (
    Number.isNaN(from) ||
    Number.isNaN(to) ||
    Math.abs(now - from) < DAY ||
    Math.abs(now - to) < DAY
  ) {
    out.push({
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `It is scheduled ${window}${text(range.timeZone) ? ` (${text(range.timeZone)})` : ""}; today is within a day of an edge (or a date is unreadable), so the user's clock and the time zone decide.`,
    });
  } else if (now < from || now > to) {
    out.push({
      ...base,
      label,
      status: "fail",
      reason: `It is scheduled ${window}, so the player does not show it today.`,
      fix: "In 4.x Studio, change the announcement's schedule, publish and reload.",
      evidence: [`announcement.json: schedule ${window}`],
    });
  } else {
    out.push({
      ...base,
      label,
      status: config.type === "Repeat" ? "unknown" : "pass",
      ...(config.type === "Repeat"
        ? {
            reason:
              "Today is within its dates; its repeat days and times decide the rest.",
          }
        : {}),
    });
  }
  out.push({
    ...row("AN4-A4-04", "A4-04", "Audience", subject),
    label:
      "Once its schedule check fails on a page, it is gone from that page until it reloads",
    status: "info",
  });
  return out;
}

/**
 * A4-05 / A4-06: accepted (no buttons: a completion record; with buttons:
 * all used) hides it, unless an alert was sent again after the acceptance
 * (`announcements.selectors.ts:108-118`; `announcement.helpers.ts:106-123`).
 */
function acceptedFinding(
  input: Announcement4xInput,
  item: Rec,
  subject: string,
): Finding {
  const base = row("AN4-A4-05", "A4-05", "User history", subject);
  const label = "The user has not already accepted it";
  const user = Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  const progress =
    user?.status === "ok" &&
    isRec(user.json) &&
    isRec(user.json.toolsCompletionProgress)
      ? user.json.toolsCompletionProgress
      : undefined;
  if (!progress) {
    return {
      ...base,
      label,
      status: "unknown",
      reason: item.isAlert
        ? "The user's progress was not read. An accepted alert shows again only when it is sent again after the acceptance."
        : "The user's progress was not read. Once accepted (or all its buttons used), it is not shown again.",
    };
  }
  const record = records(progress.announcements).find(
    (a) => String(a.id) === String(item.id),
  );
  if (!record) return { ...base, label, status: "pass" };
  if (records(item.CTA).length > 0) {
    return {
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason:
        "The user's progress holds it; with buttons, it stays hidden once every button has been used.",
    };
  }
  const accepted = Date.parse(String(record.completionTime ?? ""));
  const published = Date.parse(String(item.lastPublishedDate ?? ""));
  if (item.isAlert && published > accepted) {
    return {
      ...base,
      label: "An alert sent again after the user accepted it",
      status: "pass",
    };
  }
  return {
    ...base,
    label,
    status: "fail",
    reason: `The user accepted it${text(record.completionTime) ? ` on ${text(record.completionTime)}` : ""}, so the player does not show it again${item.isAlert ? " until the alert is sent again" : ""}.`,
    fix: item.isAlert
      ? "In 4.x Admin, send the alert again."
      : "Create a new announcement to show it again (the user's record is kept by its ID).",
    evidence: ["users/{userId}.json: toolsCompletionProgress.announcements"],
  };
}

/** An injected page carries its own version; only an installed Client's can still be read, with the permission. */
const asksClient = (
  change: ReturnType<typeof changedIn4x>,
  release: string | undefined,
  mode: PageFacts4x["mode"],
) =>
  change === "unknown" && !release && mode !== "injected"
    ? { needsClientVersion: true }
    : {};

/** A4-02 / A4-07: progress loads first; before 4.29.10, goal alerts target users at risk. */
function progressFindings(
  item: Rec,
  subject: string,
  release: string | undefined,
  mode: PageFacts4x["mode"],
): Finding[] {
  const out: Finding[] = [
    {
      // A4-02: `announcements.effects.ts:185-190`.
      ...row("AN4-A4-02", "A4-02", "User history", subject),
      label: "Announcements wait until the user's progress has loaded",
      status: "info",
    },
  ];
  const kr = isRec(item.krDetails) ? item.krDetails : undefined;
  // `AlertAudienceType.AtRisk = 'at_risk'` (`common-models.types.ts:1116`).
  if (item.isAlert && kr?.targetAudience === "at_risk") {
    const base = row("AN4-A4-07", "A4-07", "Audience", subject);
    const dropped = changedIn4x(release, AT_RISK_DROPPED_FROM);
    // A4-07: `announcement.helpers.ts:126-157`, gone from rc-4.29.10.
    out.push(
      dropped === "after"
        ? {
            ...base,
            label:
              "A goal alert set for users at risk: this Client shows it to everyone",
            status: "pass",
            reason: `From ${AT_RISK_DROPPED_FROM} the 4.x player does not check which users are at risk; this page runs ${release}.`,
          }
        : {
            ...base,
            label: `A goal alert: only for users whose correctness in its activity is below ${String(kr.correctness)}%`,
            status: "unknown",
            candidate: true,
            reason: `${dropped === "unknown" ? `This depends on the Client version${unknownRelease4x(release)}: from ${AT_RISK_DROPPED_FROM} everyone gets the alert. Before it, the` : "The"} alert goes only to users at risk: those whose completions in its activity, between its dates, are below its correctness target. A user with no attempts gets it.`,
            ...asksClient(dropped, release, mode),
          },
    );
  }
  return out;
}

/** A4-08: dismissed in this browser session (`announcement.helpers.ts:191-194`). */
function sessionFinding(
  page: Tool4xInput["page"],
  id: string,
  subject: string,
): Finding {
  const base = row("AN4-A4-08", "A4-08", "Audience", subject);
  const label = "The user has not dismissed it in this browser session";
  if (Array.isArray(page.dismissedAnnouncements)) {
    return page.dismissedAnnouncements.includes(id)
      ? {
          ...base,
          label,
          status: "fail",
          reason:
            "The user dismissed it in this session, so the player does not show it until the browser session ends.",
          fix: "Open the page in a new browser session (a new window) and look again.",
          evidence: ["sessionStorage apty-user-session-data: announcements"],
        }
      : { ...base, label, status: "pass" };
  }
  return {
    ...base,
    label,
    status: "unknown",
    candidate: true,
    reason:
      "If the user dismissed it in this session, the player hides it until the browser session ends.",
  };
}

/**
 * A4-11: from 4.29.17 an announcement that some segment lists is hidden until one
 * of those segments is active, also for a user who matches none
 * (rc-4.29.18 `announcements.selectors.ts:61-68`,
 * `announcements.effects.ts:134-144`).
 */
function noActiveSegmentFinding(
  input: Announcement4xInput,
  g: Item4x,
): Finding | undefined {
  const file = fileOf(input.evidence, "segments.json");
  if (file.status !== "ok") return undefined;
  const segments = records(file.json);
  const lists = listedIn("announcements", g.item.id);
  const listing = segments
    .filter((s) => lists([s]))
    .map((s) => text(s.name) ?? String(s.id));
  if (listing.length === 0) return undefined;
  const active = activeSegments4x(input.page, segments);
  if (lists(segments.filter((s) => active.ids.has(String(s.id))))) {
    return undefined;
  }
  const release = clientVersionOf4x(input.evidence, input.page);
  const hidden = changedIn4x(release, ANNOUNCE_NO_SEGMENT_HIDDEN_FROM);
  if (hidden === "before") return undefined;
  const base = {
    ...row("AN4-A4-11", "A4-11", "Audience", g.subject),
    source: "page" as const,
    fix: "In 4.x Studio, add the announcement to a segment this user matches, or remove it from every segment to show it to everyone; publish and reload.",
    evidence: [`segments.json: listed by ${listing.join(", ")}`],
  };
  if (!active.known) {
    return {
      ...base,
      label: `Segments decide in the browser: ${active.open.join(", ")}`,
      status: "unknown",
      candidate: true,
      reason: `"${g.name}" is in ${listing.join(", ")}, and whether this user matches ${active.open.join(", ")} is decided by the tenant's segment script. A user who matches none of its segments does not get it${hidden === "after" ? "" : `; when they match no segment at all, that depends on the Client version (${ANNOUNCE_NO_SEGMENT_HIDDEN_FROM} and later hide it, older ones show it)`}.`,
      ...asksClient(hidden, release, input.page.mode),
    };
  }
  // With some other segment active, every release hides it: the shared row says which.
  if (active.ids.size > 0) return undefined;
  return hidden === "after"
    ? {
        ...base,
        label: `This user matches no segment, and "${g.name}" is only for ${listing.join(", ")}`,
        status: "fail",
        reason: `"${g.name}" is in ${listing.join(", ")} and this user matches no segment, so the player hides it: from ${ANNOUNCE_NO_SEGMENT_HIDDEN_FROM} an announcement in a segment waits for that segment (this page runs ${release}).`,
      }
    : {
        ...base,
        label:
          "This user matches no segment: whether it shows depends on the Client version",
        status: "unknown",
        candidate: true,
        reason: `"${g.name}" is in ${listing.join(", ")} and this user matches no segment. Whether it shows depends on the Client version${unknownRelease4x(release)}: ${ANNOUNCE_NO_SEGMENT_HIDDEN_FROM} and later hide it, older ones show it.`,
        ...asksClient(hidden, release, input.page.mode),
      };
}

/**
 * A4-11: an alert follows its own segments (`showAlert`,
 * `segments.selectors.ts:153-161`); `ignoreSegmentationCheck` shows an
 * announcement on an active frame that no active segment lists
 * (`announcement.helpers.ts:196-206`; `announcements.effects.ts:116-141`).
 */
function segmentFinding(input: Announcement4xInput, g: Item4x): Finding {
  if (
    flagOn(
      fileOf(input.evidence, "feature-flag.json").json,
      "ignoreSegmentationCheck",
    )
  ) {
    return {
      ...row("AN4-A4-11", "A4-11", "Audience", g.subject),
      label: "Segments are not checked (ignoreSegmentationCheck is on)",
      status: "pass",
    };
  }
  if (g.item.isAlert) {
    const kr = isRec(g.item.krDetails) ? g.item.krDetails : {};
    const ids = Array.isArray(kr.segmentIds) ? kr.segmentIds : [];
    return ids.length === 0
      ? {
          ...row("AN4-A4-11", "A4-11", "Audience", g.subject),
          label: "An alert for every segment",
          status: "pass",
        }
      : audienceRow(
          g,
          "A4-11",
          input,
          (segments) =>
            segments.some((s) => ids.some((id) => String(id) === String(s.id))),
          "the alert's segments",
        );
  }
  const waits = noActiveSegmentFinding(input, g);
  if (waits) return waits;
  return audienceRow(
    g,
    "A4-11",
    input,
    listedIn("announcements", g.item.id),
    "announcements",
  );
}

/** A4-12: all its conditions must hold, each asked of the page with a timeout (`announcements.effects.ts:156-169,254-260`). */
function conditionsFinding(item: Rec, subject: string): Finding | undefined {
  const conditions = records(item.conditions);
  if (conditions.length === 0) return undefined;
  return {
    ...row("AN4-A4-12", "A4-12", "Rules", subject),
    label: `All ${conditions.length} of its conditions hold on the page`,
    status: "unknown",
    candidate: true,
    reason:
      "The player asks the page for each condition and shows the announcement only when every one holds; one that does not answer in time counts as not holding.",
  };
}

/** A4-13: the busy gate (`announcements.effects.ts:411-439`). */
const busyFinding = (subject: string): Finding => ({
  ...row("AN4-A4-13", "A4-13", "Item", subject),
  label:
    "No announcement starts while a step, knowledge content, another announcement or a success, feedback or onboarding balloon is up",
  status: "info",
});

/**
 * A4-14: a smart-canvas announcement takes its buttons from its template
 * (`announcements.effects.ts:504-560`); with no template it gets none.
 */
function templateFinding(
  input: Announcement4xInput,
  item: Rec,
  subject: string,
): Finding | undefined {
  if (item.templateId == null) return undefined;
  const file = fileOf(input.evidence, "smart-canvas-templates.json");
  const base = row("AN4-A4-14", "A4-14", "Item", subject);
  const label = "Its smart-canvas template is published";
  if (file.status !== "ok" && file.status !== "empty") {
    return {
      ...base,
      label,
      status: "unknown",
      reason: `smart-canvas-templates.json was not read (${file.status}).`,
    };
  }
  const found = records(file.json).some(
    (t) => String(t.id) === String(item.templateId),
  );
  return found
    ? { ...base, label, status: "pass" }
    : {
        ...base,
        label,
        status: "fail",
        reason: `It uses template ${String(item.templateId)}, which smart-canvas-templates.json does not hold, so the player gives it no buttons.`,
        fix: "In 4.x Studio, publish the announcement's template again, or pick another, then reload.",
        evidence: [
          `smart-canvas-templates.json: no template ${String(item.templateId)}`,
        ],
      };
}

/** A4-16: one at a time, by priority then name (`announcement.helpers.ts:160-175`). */
function orderFinding(kept: Rec[], item: Rec, subject: string): Finding {
  const rank = (a: Rec, b: Rec) => {
    const pa = Number(a.priority);
    const pb = Number(b.priority);
    if (pa !== pb)
      return (
        (Number.isNaN(pa) ? Infinity : pa) - (Number.isNaN(pb) ? Infinity : pb)
      );
    return String(a.name ?? "").localeCompare(String(b.name ?? ""));
  };
  const sorted = [...kept].sort(rank);
  const before = sorted.slice(0, Math.max(sorted.indexOf(item), 0));
  const base = row("AN4-A4-16", "A4-16", "Item", subject);
  const label = "Only one announcement shows at a time";
  return before.length > 0
    ? {
        ...base,
        label,
        status: "unknown",
        candidate: true,
        reason: `${before.length} announcement${before.length === 1 ? " comes" : "s come"} first by priority and name (${before
          .slice(0, 3)
          .map((a) => String(a.name ?? a.id))
          .join(
            ", ",
          )}); if one of them passes for this user, it shows instead.`,
        fix: "Give this announcement a higher priority in 4.x Studio, or end the others first.",
      }
    : { ...base, label, status: "pass" };
}

/** A4-01: a link finds it by externalUniqueId and skips every other check (`announcement.helpers.ts:178-188`; `announcements.effects.ts:177-182,273-293`). */
function linkFinding(item: Rec, subject: string): Finding {
  const base = row("AN4-A4-01", "A4-01", "Launch", subject);
  const label = "A link opens the announcement, skipping every other check";
  return text(item.externalUniqueId)
    ? {
        ...base,
        label,
        status: "pass",
        evidence: [`externalUniqueId: ${text(item.externalUniqueId)}`],
      }
    : {
        ...base,
        label,
        status: "fail",
        reason: "It has no external ID, so no link can find it.",
        fix: "In 4.x Studio, give the announcement an external ID, publish, and build the link from it.",
      };
}

/**
 * A4-15: with no text for the locale or locale 1 the player throws when it
 * shows the announcement (`announcements.tsx:501-503`); the schema mirror
 * drops it, so it is named here instead of reading as not found.
 */
function droppedFinding(
  file: LoadedFile | undefined,
  query: string | undefined,
): GroupOutput {
  const rows = Array.isArray(file?.json) ? records(file.json) : [];
  const item = file ? namedItem4x(rows, query) : undefined;
  const drop =
    file && item
      ? droppedItemCause(
          file,
          item,
          "announcement",
          text(item.name) ?? String(item.id),
          "",
        )
      : undefined;
  if (!item || !drop) return { rows: [], causes: [] };
  return collect(V, [
    {
      ...row("AN4-A4-15", "A4-15", "Item", String(item.id)),
      label: `The announcement "${text(item.name) ?? String(item.id)}" has text the player can show`,
      status: "fail",
      reason: drop.summary,
      fix: drop.fix,
      evidence: drop.evidence,
    },
  ]);
}

/** @internal */
export function runAnnouncement4x(input: Announcement4xInput): GroupOutput {
  const shown = input.symptoms.includes("S-ANNOUNCE");
  const linked = input.symptoms.includes("S-LINK");
  if (!shown && !linked) return { rows: [], causes: [] };
  const file = fileOf(input.evidence, "announcement.json");
  const kept = keptRows(file);
  const item = namedItem4x(kept, input.query);
  if (!item) {
    if (!shown) return { rows: [], causes: [] };
    const dropped = droppedFinding(file, input.query);
    return dropped.rows.length > 0
      ? dropped
      : collect(
          V,
          notPublishedRows4x(
            input.evidence,
            { family: "AN4", noun: "announcement", file: "announcement.json" },
            input.query,
          ),
        );
  }
  const name = text(item.name) ?? String(item.id);
  const subject = String(item.id);
  const out: Finding[] = [];
  if (linked) out.push(linkFinding(item, subject));
  if (shown) {
    const g: Item4x = {
      family: "AN4",
      noun: "announcement",
      item,
      name,
      subject,
    };
    out.push(
      ...scheduleFinding(item, input.now, subject),
      acceptedFinding(input, item, subject),
      ...progressFindings(
        item,
        subject,
        clientVersionOf4x(input.evidence, input.page),
        input.page.mode,
      ),
      sessionFinding(input.page, String(item.id), subject),
      frameRow(g, "A4-10", input.evidence, item.formId),
      segmentFinding(input, g),
      busyFinding(subject),
      orderFinding(kept, item, subject),
    );
    const rule = ruleRow(g, "A4-09", input.evidence);
    if (rule) out.push(rule);
    const conditions = conditionsFinding(item, subject);
    if (conditions) out.push(conditions);
    const template = templateFinding(input, item, subject);
    if (template) out.push(template);
  }
  return collect(V, out);
}

export const announcement4x: CheckGroupPack<Announcement4xInput> = {
  id: "announcement-4x",
  version: V,
  groups: ["Context", "Item", "Audience", "Rules", "User history", "Launch"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && (symptom === "S-ANNOUNCE" || symptom === "S-LINK")
      ? [
          "announcement.json",
          "segments.json",
          "rules.json",
          "form.json",
          "feature-flag.json",
          "smart-canvas-templates.json",
        ]
      : [],
  run: runAnnouncement4x,
};
