/**
 * The 5.x user-history rows for saves, reminders and Ask Dapty chats
 * (Phase 3, UH5): S-SAVE, S-REMIND and S-DAPTY. The user file is only read
 * (GET, once per case) and never written: C-3 and C-4 are named from what
 * it shows. Paths are under apty-dap `packages/` at `3f3adba`.
 */
import {
  type AptyVersion,
  type CheckGroup,
  changedIn5x,
  NEW_PANEL_FROM,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  isRec,
  jsonOf,
  labelOf,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import { namedItem } from "./tooltip-5x.js";
import type { LoadedFile, RuleId } from "./types.js";
import {
  silentSave5x,
  userFileFindings,
  type Workflow5xInput,
} from "./workflow-5x.js";

const V: AptyVersion = "5.x";
/** setTimeout's largest delay, 2^31 - 1 ms (about 24.8 days). */
const TIMER_LIMIT = 2 ** 31 - 1;

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

function userFile(input: Workflow5xInput): LoadedFile | undefined {
  return Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
}

const readable = (user: LoadedFile | undefined): Rec | undefined =>
  user?.status === "ok" && isRec(user.json) && !user.wholeFileRejected
    ? user.json
    : undefined;

/**
 * C-3 for a favourite (S-SAVE): the star saves the whole file and a failed
 * save is silent (`user-help-preference.controller.ts:14-40`;
 * `axios-client.ts:143-157`), so a star missing from the file is a
 * candidate. rc-5.2.5 sends the save up to three times and is then as
 * silent: only a thrown error restores the list, and `post` never throws
 * (`user-help-preference.controller.ts:14-40`, `use-help-content.ts:92-95`,
 * `libs/shared/axios-client/src/axios-client.ts:146-160`).
 */
function favouriteSave(input: Workflow5xInput, json: Rec): Finding[] {
  for (const [file, key] of [
    ["workflow.json", "workflows"],
    ["knowledge-content.json", "knowledgeCenter"],
  ] as const) {
    const { item } = namedItem(input, file);
    if (!item) continue;
    const id = text(item.sourceId);
    const favorites = isRec(json.favorites) ? json.favorites : {};
    const ids = favorites[key];
    const saved = Array.isArray(ids) && id !== undefined && ids.includes(id);
    const base = row("UH5-C-3", "C-3", "User history", id ?? labelOf(item));
    return [
      saved
        ? {
            ...base,
            label: `"${labelOf(item)}" is a favourite in the user's file`,
            status: "pass",
          }
        : {
            ...base,
            label: `"${labelOf(item)}" is not a favourite in the user's file`,
            status: "unknown",
            candidate: true,
            reason: `If the user starred it, the save failed silently: ${silentSave5x(input.evidence.playerRelease)}, and the star stays on screen until the page reloads.`,
            fix: "Ask the user to star it again, reload, and check the file again; if the star is still missing, send the support bundle.",
            evidence: [`users/{userId}.json: favorites.${key}`],
          },
    ];
  }
  return [];
}

/**
 * C-11: reminders run only with `features.reminders`; done ones and past
 * ones never fire, and the rest fire from one timer per tab, not on a
 * restricted URL (`tool-items/reminder/reminder-scheduler.service.ts:35-76`).
 * From NEW_PANEL_FROM the player has no reminders at all.
 */
function reminderFindings(
  input: Workflow5xInput,
  json: Rec | undefined,
): Finding[] {
  const change = changedIn5x(input.evidence.playerRelease, NEW_PANEL_FROM);
  if (change === "after") {
    return [
      {
        ...row("UH5-C-11", "C-11", "User history", "reminders"),
        label: "This player release has reminders",
        status: "fail",
        reason: `The player has no reminders from ${NEW_PANEL_FROM} on: the widget has no reminders page, and no reminder fires, not even one saved earlier. The reminders setting in Admin changes nothing for it.`,
        fix: "Nothing brings reminders back in this release. Use an announcement for what the users must not miss.",
      },
    ];
  }
  const config = (jsonOf(input.evidence, "app-data.json") as Rec | undefined)
    ?.config as Rec | undefined;
  const widget = isRec(config?.widgetConfig) ? config.widgetConfig : undefined;
  const features = isRec(widget?.features) ? widget.features : undefined;
  if (features && features.reminders !== true) {
    return [
      {
        ...row("UH5-C-11", "C-11", "User history", "reminders"),
        label: "Reminders are on for this application",
        status: "fail",
        reason:
          "Reminders are off in the widget's settings, so the player schedules none and the widget has no reminders tab.",
        fix:
          change === "before"
            ? "In Admin, turn on reminders in the widget's settings and save: saving republishes the settings the player reads."
            : `Check the player version first: from ${NEW_PANEL_FROM} the player has no reminders and turning them on does nothing. On an older player, turn on reminders in the widget's settings in Admin and save.`,
        evidence: ["app-data.json: widgetConfig.features.reminders off"],
      },
    ];
  }
  const out: Finding[] = [];
  if (features) {
    out.push({
      ...row("UH5-C-11", "C-11", "User history", "reminders"),
      label: "Reminders are on for this application",
      ...(change === "before"
        ? { status: "pass" as const }
        : {
            status: "unknown" as const,
            candidate: true,
            reason: `The player version was not read. From ${NEW_PANEL_FROM} the player has no reminders at all, whatever this setting says.`,
          }),
    });
  }
  if (!json) return out;
  const reminders = records(json.reminders);
  const named = input.query ? resolveItems(reminders, input.query) : [];
  if (named.length === 0) {
    out.push({
      ...row("UH5-C-3", "C-3", "User history", "reminders"),
      label: `The user's file holds ${reminders.length} reminder${reminders.length === 1 ? "" : "s"}`,
      status: reminders.length === 0 ? "unknown" : "info",
      ...(reminders.length === 0
        ? {
            candidate: true,
            reason: `If the user set a reminder, its save failed silently: ${silentSave5x(input.evidence.playerRelease)}.`,
            fix: "Ask the user to set the reminder again, reload, and check the file again.",
          }
        : {}),
    });
    return out;
  }
  for (const reminder of named.slice(0, 1)) {
    const name = text(reminder.name) ?? text(reminder.id) ?? "reminder";
    const base = row(
      "UH5-C-11",
      "C-11",
      "User history",
      text(reminder.id) ?? name,
    );
    const at = new Date(text(reminder.dateTime) ?? "").getTime();
    const label = `The reminder "${name}" fires`;
    if (reminder.completed === true) {
      out.push({
        ...base,
        label,
        status: "fail",
        reason: "The user marked it done, so it never fires again.",
        fix: "Set a new reminder in the widget.",
      });
    } else if (!Number.isFinite(at) || at <= input.now) {
      out.push({
        ...base,
        label,
        status: "fail",
        reason: `Its time (${text(reminder.dateTime) ?? "none"}) has passed: the player schedules only reminders still ahead, so a past one never fires, even if no tab was open at its time.`,
        fix: "Set the reminder again for a time ahead, with a page that runs Apty open at that time.",
      });
    } else if (at - input.now > TIMER_LIMIT) {
      out.push({
        ...base,
        label,
        status: "unknown",
        candidate: true,
        reason:
          "It is more than 24.8 days ahead, past the browser timer's limit; such a timer may fire at once instead (NOT VERIFIED in the player).",
      });
    } else {
      out.push({
        ...base,
        label: `${label} at ${text(reminder.dateTime)}`,
        status: change === "before" ? "pass" : "unknown",
        reason:
          "It fires only while a page that runs Apty is open in a tab at that time, and not on a URL where the widget is restricted.",
      });
    }
  }
  return out;
}

/** @internal */
export function runUserHistory5x(input: Workflow5xInput): GroupOutput {
  const save = input.symptoms.includes("S-SAVE");
  const remind = input.symptoms.includes("S-REMIND");
  const out: Finding[] = [];
  if (input.symptoms.includes("S-DAPTY")) {
    out.push({
      // C-20: `widget/ai-chat/widget-chat-storage.service.ts:26-31`.
      ...row("UH5-C-20", "C-20", "Knowledge", "chats"),
      label:
        "Ask Dapty chats are kept under the user's ID: a changed ID or a failed save loses them",
      status: "info",
    });
  }
  if (save || remind) {
    const user = userFile(input);
    // C-2 and C-4 from the user file's own risks (workflow-5x).
    out.push(...userFileFindings(input, undefined, user));
    const json = readable(user);
    if (save && json) out.push(...favouriteSave(input, json));
    if (remind) out.push(...reminderFindings(input, json));
  }
  return collect(V, out);
}

export const userHistory5x: CheckGroupPack<Workflow5xInput> = {
  id: "user-history-5x",
  version: V,
  groups: ["User history", "Knowledge"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && (symptom === "S-SAVE" || symptom === "S-REMIND")
      ? ["app-data.json", "workflow.json", "knowledge-content.json"]
      : [],
  run: runUserHistory5x,
};
