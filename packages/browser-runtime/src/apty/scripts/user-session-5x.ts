/**
 * SCR-22/5x: the inputs of the 5.x player's Workday and Salesforce user
 * session. For a WORKDAY or SALESFORCE application (app-data.json `code`)
 * the player builds the session before every rule pass
 * (player-rule-evaluation.bindings.ts:246-250@3f3adba), keeps the result for
 * the page even when it is empty, and merges a non-empty one into
 * `window.aptyAugmentation` (user-tracking.service.ts:105-150@3f3adba).
 *
 * - Workday: `workday.tenant` and `workday.language` are read from the
 *   page's world through the window channel and must both be text
 *   (workday-user-data.service.ts:49-55@3f3adba; window-ipc-handles.service.ts:84-94@3f3adba).
 *   The two signed-in requests that follow (`/{tenant}/home.htmld`, then the
 *   user's profile, :82-108) are not made here.
 * - Salesforce: an `iframe#aptyFrame` already on the page is used as is;
 *   otherwise the player adds one only when the page's environment has
 *   `enableUserProfile` (salesforce-user-data.service.ts:10-27@3f3adba). It
 *   then reads JSON from `[data-aura-class*="uiOutputText"]` in the frame,
 *   five tries a second apart, and needs six text fields (:33-69;
 *   retry-operation.ts:43-80@3f3adba).
 */
import type { Finding, GroupInputBase } from "../diagnosis/check-group.js";
import { isRec, jsonOf, type Rec, records } from "../diagnosis/pack-kit.js";
import type { SalesforceFrame } from "../probes/salesforce-frame.js";
import {
  type WorldRead,
  type WorldReads,
  worldReadKey,
} from "../probes/world-reads.js";

type Evidence = GroupInputBase["evidence"];
type Row = Omit<Finding, "cardPageId">;

export interface UserSessionPage {
  worldReads?: WorldReads;
  salesforceFrame?: SalesforceFrame;
}

const WORKDAY_READS: WorldRead[] = [
  { kind: "text5x", path: "workday.tenant" },
  { kind: "text5x", path: "workday.language" },
];
const DEFAULT_PROFILE_URL = "/c/aptySalesforceIntegration.app";

const appCodeOf = (evidence: Evidence) => {
  const app = jsonOf(evidence, "app-data.json");
  return isRec(app) && typeof app.code === "string" ? app.code : undefined;
};

/** The page's window reads the Workday session needs; none for another application type. */
export const userSessionReads = (evidence: Evidence): WorldRead[] =>
  appCodeOf(evidence) === "WORKDAY" ? WORKDAY_READS : [];

/** Whether the case reads the page's `iframe#aptyFrame`. */
export const wantsSalesforceFrame = (evidence: Evidence) =>
  appCodeOf(evidence) === "SALESFORCE";

const kept = (name: string) =>
  `The player's ${name} user session is then empty, and it stays empty on this page until the page reloads. Its values (the user's ID, name and the like) are not added to window.aptyAugmentation, so rules that read them find nothing.`;

export function userSessionRows(
  evidence: Evidence,
  page: UserSessionPage | undefined,
): Row[] {
  const code = appCodeOf(evidence);
  const base = {
    ruleId: "SCR-22" as const,
    condition: "SCR-22/5x",
    group: "Scripts" as const,
    subject: "user-session",
  };
  if (code === "WORKDAY" && page?.worldReads) {
    return [workdayRow(base, page.worldReads)];
  }
  if (code === "SALESFORCE" && page?.salesforceFrame) {
    return [salesforceRow(base, evidence, page.salesforceFrame)];
  }
  return [];
}

function workdayRow(
  base: Omit<Row, "label" | "status">,
  seen: WorldReads,
): Row {
  const row = { ...base, evidence: ["app-data.json: code WORKDAY"] };
  const results = WORKDAY_READS.map((read) => ({
    name: `window.${read.path}`,
    result: seen[worldReadKey("main", read)],
  }));
  const missing = results.filter((r) => r.result?.state === "absent");
  if (missing.length > 0) {
    const names = missing.map((r) => r.name).join(" and ");
    return {
      ...row,
      label: `Workday user session: ${names} ${missing.length > 1 ? "are" : "is"} not text on this page`,
      status: "fail",
      reason: `The player reads window.workday.tenant and window.workday.language from the page for the Workday user session and needs both as text. Here ${names} ${missing.length > 1 ? "are" : "is"} missing or not text. ${kept("Workday")}`,
      fix: "Open the case on a Workday page that has finished loading. If the page is not a Workday page, check the application's type in Admin.",
    };
  }
  if (results.some((r) => r.result?.state !== "present")) {
    return {
      ...row,
      label: "Workday user session: the tenant and language were not read",
      status: "unknown",
      reason:
        "A getter or a function is on the path, or the page was not read for it, so whether the player gets the tenant and language was not checked.",
    };
  }
  return {
    ...row,
    label:
      "Workday user session: the tenant and language the player reads are set",
    status: "pass",
    reason:
      "The player then loads the user's home and profile data from the page's own host with the user's sign-in; this check does not make those requests.",
  };
}

function salesforceRow(
  base: Omit<Row, "label" | "status">,
  evidence: Evidence,
  frame: SalesforceFrame,
): Row {
  const row = { ...base, evidence: ["app-data.json: code SALESFORCE"] };
  const failed = (label: string, why: string, fix: string): Row => ({
    ...row,
    label: `Salesforce user session: ${label}`,
    status: "fail",
    reason: `The player reads the Salesforce user session from the page's iframe#aptyFrame. ${why}. ${kept("Salesforce")}`,
    fix,
  });
  const tries = "the player reads it five times, a second apart, and gives up";
  switch (frame) {
    case "ok":
      return {
        ...row,
        label:
          "Salesforce user session: the page's aptyFrame holds the user's data",
        status: "pass",
      };
    case "loading":
      return {
        ...row,
        label: "Salesforce user session: the page's aptyFrame is still loading",
        status: "unknown",
        reason: `The frame had not finished loading when the page was read; ${tries}, so whether it got the user's data was not checked.`,
      };
    case "unreadable":
      return failed(
        "the page's aptyFrame is from another origin",
        `Its document cannot be read from the page, so ${tries}`,
        `Point the environment's user profile URL at a path on the page's own Salesforce host (the player puts the page's host before it), or load the frame from that host, then publish and reload.`,
      );
    case "noData":
      return failed(
        "the page's aptyFrame holds no user data",
        `The frame has loaded but no element with data-aura-class uiOutputText holds text, so ${tries}`,
        `Check that the frame's URL opens the Apty Salesforce integration app (by default ${DEFAULT_PROFILE_URL}) and that the app shows the user's data for this user, then reload.`,
      );
    case "notUserData":
      return failed(
        "the data in the page's aptyFrame is not what the player needs",
        "The frame's text is not JSON with createdDate, lastLoginDate, department, division, id and profile all as text, so the player's parse fails",
        "Make the integration app write all six fields as text (an empty string where there is no value), then reload.",
      );
    case "none":
      return noFrameRow(row, evidence, failed);
  }
}

function noFrameRow(
  row: Omit<Row, "label" | "status">,
  evidence: Evidence,
  failed: (label: string, why: string, fix: string) => Row,
): Row {
  const envId = evidence.envId?.replace(/^env-/, "");
  if (!envId) {
    return {
      ...row,
      label: "Salesforce user session: the page has no aptyFrame",
      status: "unknown",
      reason:
        "Which environment this page uses is not known, so whether the player adds the frame (its user profile setting) was not read.",
    };
  }
  const app = jsonOf(evidence, "app-data.json") as Rec;
  const env = records(app.environments).find((e) => e.id === envId);
  const name =
    typeof env?.name === "string" ? `"${env.name}"` : "this page's environment";
  if (env?.enableUserProfile !== true) {
    return {
      ...failed(
        `user profile is off for ${name} and the page has no aptyFrame`,
        `There is none, and ${env ? `user profile is off for ${name}` : `app-data.json does not list ${name}`}, so the player does not add one`,
        `In Admin, turn on the user profile for this environment (and set its URL if the Apty Salesforce app is not at ${DEFAULT_PROFILE_URL}), then publish and reload.`,
      ),
      evidence: [
        "app-data.json: code SALESFORCE",
        env
          ? `app-data.json: environment ${name} enableUserProfile ${String(env.enableUserProfile)}`
          : `app-data.json: environment ${name} not listed`,
      ],
    };
  }
  return {
    ...row,
    label: "Salesforce user session: the page has no aptyFrame yet",
    status: "unknown",
    reason: `User profile is on for ${name}, so the player adds a hidden aptyFrame when it first checks rules. There is none on the page now: the player has not checked rules yet, or the frame was removed. This check does not load the frame.`,
  };
}
