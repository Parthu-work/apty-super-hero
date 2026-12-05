/**
 * The intake (SE flow WP6): the IDs, version and user ID a symptom's checks
 * need, from the SE's message, the card, the case's pinned context and the
 * page, asking only for what is missing. Nothing here makes a request.
 */
import {
  type AptyContentContext,
  type AptyIdKind,
  type AptyVersion,
  groupsFor,
  type Intake,
  type IntakeField,
  type IntakeFieldState,
  type IntakeFrom,
  type IntakeIds,
  type IntakeIssue,
  idShapeIssue,
  type SymptomId,
  USER_GROUPS,
  versionFromIds,
} from "@apty/agent-core";
import { isPathSafe } from "../apty-cdn-source.js";
import type { AptyPageProbe } from "../probes/tab-page.js";

const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
/** A 4.x tenant key: short, with a letter and a digit, so words such as "app-urls" are not read as one. */
const KEY_4X =
  "(?=[A-Za-z0-9_-]*\\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{6,64}";
const NUMBER_4X = "\\d{1,9}";
const SEP = "(?:\\s*(?:id|key))?\\s*(?:[:=#-]|\\bis\\b)?\\s*";

const LABELLED: ReadonlyArray<{
  field: "tenantId" | "applicationId" | "environmentId";
  pattern: RegExp;
}> = [
  {
    field: "tenantId",
    pattern: new RegExp(`\\btenant${SEP}(${UUID}|${KEY_4X})(?![\\w-])`, "i"),
  },
  {
    field: "applicationId",
    pattern: new RegExp(
      `\\b(?:application|app)${SEP}(${UUID}|${NUMBER_4X})(?![\\w-])`,
      "i",
    ),
  },
  {
    field: "environmentId",
    pattern: new RegExp(
      `\\b(?:environment|env)${SEP}(${UUID}|${NUMBER_4X})(?![\\w-])`,
      "i",
    ),
  },
];
const USER = /\buser\s*id\s*(?:[:=#]|\bis\b)?\s*([^\s,;'"`]{1,256})/i;
const VERSION = /\b(?:apty\s*|version\s*|v)?([45])\.x\b|\bapty\s*([45])\b/i;

/**
 * The IDs and version the SE named in the message, e.g. "tenant 0f…, env 0e…".
 * @internal
 */
export function idsFromMessage(message: string): IntakeIds {
  const ids: IntakeIds = {};
  for (const { field, pattern } of LABELLED) {
    const found = pattern.exec(message)?.[1];
    if (found) ids[field] = found;
  }
  const user = USER.exec(message)?.[1]?.replace(/[.)]+$/, "");
  if (user) ids.userId = user;
  const version = VERSION.exec(message);
  const major = version?.[1] ?? version?.[2];
  if (major) ids.version = major === "4" ? "4.x" : "5.x";
  return ids;
}

/**
 * What the page shows of the case's user: found (where app-data.json names
 * it, or the player's own ID from dev mode, `devMode`), absent, or not
 * known yet.
 */
export type PageUser = { value: string; devMode?: true } | "absent" | undefined;

export interface IntakeInput {
  symptoms: readonly SymptomId[];
  message: string;
  /** The bound tab's probe; undefined when the conversation has no tab. */
  page: AptyPageProbe | undefined;
  pinned?: AptyContentContext;
  pinnedUserId?: string;
  /** The values the SE left in the card when pressing Run checks. */
  given?: IntakeIds;
  askFirst: boolean;
  /** Re-check of a case that already ran: ask-first does not wait again (owner A6). */
  recheck?: boolean;
  /** The SE already confirmed using a tenant other than the page's. */
  tenantConfirmed?: boolean;
  pageUser?: PageUser;
  /** The policy lets the Apty Client's record serve the files, which needs no IDs. */
  clientRecord?: boolean;
}

const ID_KIND: Record<
  "tenantId" | "applicationId" | "environmentId",
  AptyIdKind
> = {
  tenantId: "tenant",
  applicationId: "application",
  environmentId: "environment",
};

function shapeIssue(
  version: AptyVersion,
  field: keyof typeof ID_KIND,
  value: string,
): IntakeIssue | undefined {
  if (!idShapeIssue(version, ID_KIND[field], value)) return undefined;
  return {
    kind: "shape",
    version,
    expected:
      version === "5.x" ? "uuid" : field === "tenantId" ? "key" : "number",
  };
}

function firstOf<T>(
  ...candidates: Array<[T | undefined, IntakeFrom]>
): { value: T; from: IntakeFrom } | undefined {
  for (const [value, from] of candidates) {
    if (value !== undefined && value !== "") return { value, from };
  }
  return undefined;
}

/**
 * The intake for a symptom: each field's value and source, what is missing,
 * and whether the checks can run now. A message with no IDs on a page where
 * Apty runs is ready with no question, unless ask-first mode is on.
 */
export function intakeFor(input: IntakeInput): Intake {
  const groups = groupsFor(input.symptoms);
  const config = input.page?.ok ? input.page.config : undefined;
  const message = idsFromMessage(input.message);
  const given = input.given ?? {};
  const pinned = input.pinned;
  const confirmed = input.given !== undefined;
  // A readable page with no Apty is itself the Load group's answer, and the
  // Client's record needs no IDs: only otherwise are the IDs asked.
  const idsNeeded =
    !input.clientRecord && !input.page?.ok && input.page?.reason !== "no-apty";

  const pick = (field: "tenantId" | "applicationId" | "environmentId") =>
    firstOf<string>(
      [given[field], "given"],
      [message[field], "message"],
      [pinned?.[field], "pinned"],
    );
  const tenant =
    pick("tenantId") ?? firstOf([config?.tenantId, "page" as IntakeFrom]);
  const application = pick("applicationId");
  const environment = pick("environmentId");

  const players = config?.players ?? (config ? [config] : []);
  const byIds = versionFromIds({
    ...(tenant && tenant.from !== "page" ? { tenantId: tenant.value } : {}),
    ...(application ? { applicationId: application.value } : {}),
    ...(environment ? { environmentId: environment.value } : {}),
  });
  const pageVersion =
    players.length === 1 ? (players[0]?.version ?? "5.x") : undefined;
  const version = firstOf<AptyVersion>(
    [given.version, "given"],
    [message.version, "message"],
    [pinned?.version, "pinned"],
    [pageVersion, "page"],
    [byIds, tenant?.from ?? "message"],
  );

  const fields: IntakeFieldState[] = [];
  const missing: IntakeField[] = [];
  const add = (
    field: IntakeField,
    found: { value: string; from: IntakeFrom } | undefined,
    issue?: IntakeIssue,
  ) =>
    fields.push({
      field,
      ...(found ? { value: found.value, from: found.from } : {}),
      ...(issue ? { issue } : {}),
    });

  if (version) {
    add("version", version);
  } else {
    fields.push({ field: "version" });
    if (idsNeeded || tenant || environment) missing.push("version");
  }

  for (const [field, found] of [
    ["tenantId", tenant],
    ["applicationId", application],
    ["environmentId", environment],
  ] as const) {
    const issue =
      found && version && found.from !== "page"
        ? shapeIssue(version.value, field, found.value)
        : undefined;
    if (found) {
      add(field, found, issue);
      continue;
    }
    // The page's URL picks the application and environment from
    // app-urls.json; without a page the SE names the environment, and the
    // application follows from it.
    if (field !== "tenantId" && config?.pageUrl) {
      fields.push({ field, from: "page" });
      continue;
    }
    fields.push({ field });
    if (idsNeeded && field !== "applicationId") missing.push(field);
  }

  const userFound = firstOf<string>(
    [given.userId, "given"],
    [message.userId, "message"],
    [input.pinnedUserId, "pinned"],
    [
      typeof input.pageUser === "object" ? input.pageUser.value : undefined,
      "page",
    ],
  );
  const needsUser = groups.some((group) => USER_GROUPS.has(group));
  let userCopyStep = false;
  if (needsUser) {
    const issue: IntakeIssue | undefined =
      userFound && !isPathSafe(userFound.value) ? { kind: "user" } : undefined;
    add("userId", userFound, issue);
    if (!userFound && input.pageUser === "absent") {
      missing.push("userId");
      userCopyStep = true;
    }
  }

  const confirmTenant =
    tenant &&
    tenant.from !== "page" &&
    config &&
    config.tenantId !== tenant.value &&
    !input.tenantConfirmed &&
    !confirmed
      ? { tenantId: tenant.value, pageTenantId: config.tenantId }
      : undefined;

  const hasIssue = fields.some((field) => field.issue);
  const waiting = input.askFirst && !confirmed && !input.recheck;
  return {
    symptoms: [...input.symptoms],
    groups,
    fields,
    missing,
    ...(confirmTenant ? { confirmTenant } : {}),
    openPage: !config,
    userCopyStep,
    askFirst: input.askFirst,
    ready: missing.length === 0 && !hasIssue && !confirmTenant && !waiting,
  };
}

/** The IDs the SE named (message or card), to pin for the case; undefined when the page decides them all. */
export function givenIdsOf(intake: Intake): IntakeIds | undefined {
  const ids: IntakeIds = {};
  let named = false;
  for (const field of intake.fields) {
    if (field.value === undefined || field.from === "page") continue;
    if (field.from === "given" || field.from === "message") named = true;
    if (field.field === "version") {
      ids.version = field.value as AptyVersion;
    } else {
      ids[field.field] = field.value;
    }
  }
  return named ? ids : undefined;
}
