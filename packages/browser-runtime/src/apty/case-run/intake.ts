/**
 * The intake (SE flow WP6): the IDs, version and user ID a symptom's checks
 * need, from the SE's message, the card, the case's pinned context and the
 * page, asking only for what is missing. Nothing here makes a request.
 */
import {
  type AptyContentContext,
  type AptyIdKind,
  type AptyVersion,
  checkContentHost,
  contentBaseOf,
  contentUrlPartsIn,
  groupsFor,
  type Intake,
  type IntakeField,
  type IntakeFieldState,
  type IntakeFrom,
  type IntakeIds,
  type IntakeIssue,
  type IntakePageReason,
  idShapeIssue,
  type SymptomId,
  USER_GROUPS,
  versionFromIds,
  versionOfContentHost,
} from "@apty/agent-core";
import { isPathSafe } from "../apty-cdn-source.js";
import type { AptyPageConfig, AptyPageProbe } from "../probes/tab-page.js";

const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
/** A 4.x tenant key: short, with a letter and a digit, so words such as "app-urls" are not read as one. */
const KEY_4X =
  "(?=[A-Za-z0-9_-]*\\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{6,64}";
/** After an explicit "tenant ID" or "tenant key": any 4.x key shape; `accept` then wants a capital or a digit, so "is missing" is not one. */
const LABELLED_KEY_4X = "[A-Za-z0-9_-]{4,64}";
const NUMBER_4X = "\\d{1,9}";
const SEP = "(?:[\\s_-]*(?:id|key))?\\s*(?:[:=#-]|\\bis\\b)?\\s*";
const ID_LABEL_SEP = "[\\s_-]*(?:id|key)\\s*(?:[:=#-]|\\bis\\b)?\\s*";

const LABELLED: ReadonlyArray<{
  field: "tenantId" | "applicationId" | "environmentId";
  pattern: RegExp;
  accept?: RegExp;
}> = [
  {
    field: "tenantId",
    pattern: new RegExp(
      `\\btenant${ID_LABEL_SEP}(${UUID}|${LABELLED_KEY_4X})(?![\\w-])`,
      "i",
    ),
    accept: /[A-Z0-9]/,
  },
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
const CONTENT_HOST =
  /\b(?:content\s*(?:host|url)|cdn)\s*(?:[:=]|\bis\b)?\s*(https?:\/\/[^\s,;'"`<>]+)/i;
const VERSION = /\b(?:apty\s*|version\s*|v)?([45])\.x\b|\bapty\s*([45])\b/i;

/**
 * The IDs and version the SE named in the message, e.g. "tenant 0f…, env 0e…".
 * @internal
 */
export function idsFromMessage(message: string): IntakeIds {
  const ids: IntakeIds = {};
  for (const { field, pattern, accept } of LABELLED) {
    const found = ids[field] ? undefined : pattern.exec(message)?.[1];
    if (found && (!accept || accept.test(found))) ids[field] = found;
  }
  // A content file's URL as DevTools shows it holds the host and every ID.
  const pasted = contentUrlPartsIn(message);
  if (pasted) {
    ids.contentURL = pasted.contentURL;
    ids.tenantId = pasted.tenantId;
    if (pasted.applicationId) ids.applicationId = pasted.applicationId;
    if (pasted.environmentId) ids.environmentId = pasted.environmentId;
  }
  const named = CONTENT_HOST.exec(message)?.[1]?.replace(/[.)]+$/, "");
  const host = named ? contentBaseOf(named) : undefined;
  if (host) ids.contentURL = host;
  const user = USER.exec(message)?.[1]?.replace(/[.)]+$/, "");
  if (user) ids.userId = user;
  const version = VERSION.exec(message);
  const major = version?.[1] ?? version?.[2];
  if (major) ids.version = major === "4" ? "4.x" : "5.x";
  else if (pasted?.version) ids.version = pasted.version;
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
  /** The organization policy's `aptyContentOrigins`. */
  policyHosts?: readonly string[];
}

const PAGE_REASONS: ReadonlySet<string> = new Set<IntakePageReason>([
  "no-tab",
  "not-readable",
  "restricted-page",
  "page-blocked",
  "page-error",
  "no-apty",
  "no-config",
  "client-config-unreadable",
  "loading",
]);

function pageReasonOf(
  page: AptyPageProbe | undefined,
): IntakePageReason | undefined {
  if (page === undefined) return "no-tab";
  if (page.ok) return undefined;
  if (page.reason === "tab-closed") return "no-tab";
  return PAGE_REASONS.has(page.reason)
    ? (page.reason as IntakePageReason)
    : "not-readable";
}

/** The policy's hosts a case of `version` may use: one on the other version's Apty domain never is. */
function policyHostsFor(
  hosts: readonly string[],
  version: AptyVersion | undefined,
): string[] {
  return hosts.filter((host) => {
    const on = versionOfContentHost(host);
    return on === undefined || version === undefined || on === version;
  });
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
  const namedTenant = pick("tenantId");
  const application = pick("applicationId");
  const environment = pick("environmentId");
  const namedHost = firstOf<string>(
    [given.contentURL, "given"],
    [message.contentURL, "message"],
  );

  const players = config?.players ?? (config ? [config] : []);
  const versionOf = (p: AptyPageConfig) => p.version ?? "5.x";
  const byIds = versionFromIds({
    ...(namedTenant ? { tenantId: namedTenant.value } : {}),
    ...(application ? { applicationId: application.value } : {}),
    ...(environment ? { environmentId: environment.value } : {}),
  });
  const byHost = namedHost ? versionOfContentHost(namedHost.value) : undefined;
  const pageVersions = new Set(players.map(versionOf));
  const pageVersion =
    pageVersions.size === 1
      ? [...pageVersions][0]
      : input.page?.ok === false &&
          input.page.reason === "client-config-unreadable"
        ? input.page.version
        : undefined;
  // IDs or a host the SE named outrank the page: they may be another tenant's.
  const version = firstOf<AptyVersion>(
    [given.version, "given"],
    [message.version, "message"],
    [byIds, namedTenant?.from ?? (config ? "page" : "message")],
    [byHost, namedHost?.from ?? "message"],
    [pinned?.version, "pinned"],
    [pageVersion, "page"],
  );
  // Several Clients of the case's version: the page's address picks the
  // tenant when the checks run, as only that Client's player runs there.
  const ofVersion = version
    ? players.filter((p) => versionOf(p) === version.value)
    : players;
  const tenantByAddress =
    !namedTenant && version !== undefined && ofVersion.length > 1;
  const tenant =
    namedTenant ??
    (tenantByAddress
      ? undefined
      : firstOf([(ofVersion[0] ?? config)?.tenantId, "page" as IntakeFrom]));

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
    // app-urls.json. Without a page the SE names the environment; a 5.x
    // environment ID is unique, but 4.x environments are numbered within
    // each application, so a 4.x case needs the application too.
    if ((field !== "tenantId" || tenantByAddress) && config?.pageUrl) {
      fields.push({ field, from: "page" });
      continue;
    }
    fields.push({ field });
    if (idsNeeded && (field !== "applicationId" || version?.value === "4.x")) {
      missing.push(field);
    }
  }

  // The content host: the page's player's when it has one of this version,
  // else named, pinned, or the policy's only one; else the SE names it.
  const pagePlayer = version
    ? players.find((p) => versionOf(p) === version.value)
    : players[0];
  const namedIds = [tenant, application, environment].some(
    (found) => found && found.from !== "page",
  );
  const hostNeeded =
    !input.clientRecord && !pagePlayer?.contentURL && (idsNeeded || namedIds);
  const policyHosts = policyHostsFor(input.policyHosts ?? [], version?.value);
  let hostChoices: string[] | undefined;
  if (hostNeeded || namedHost) {
    const host =
      namedHost ??
      firstOf<string>(
        [pinned?.contentURL, "pinned"],
        [policyHosts.length === 1 ? policyHosts[0] : undefined, "policy"],
      );
    const base = host ? (contentBaseOf(host.value) ?? host.value) : undefined;
    const issue: IntakeIssue | undefined =
      host && base && version && host.from !== "policy"
        ? checkContentHost(base, version.value, input.policyHosts ?? []).ok
          ? undefined
          : { kind: "host", version: version.value }
        : undefined;
    add(
      "contentURL",
      host && base ? { value: base, from: host.from } : undefined,
      issue,
    );
    if (!host) {
      missing.push("contentURL");
      if (policyHosts.length > 1) hostChoices = policyHosts;
    }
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
    !players.some((p) => p.tenantId === tenant.value) &&
    !input.tenantConfirmed &&
    !confirmed
      ? { tenantId: tenant.value, pageTenantId: config.tenantId }
      : undefined;

  const hasIssue = fields.some((field) => field.issue);
  const clientNotOnPage = config?.notOnPage === true;
  const waiting =
    (input.askFirst || clientNotOnPage) && !confirmed && !input.recheck;
  const pageReason = config ? undefined : pageReasonOf(input.page);
  return {
    symptoms: [...input.symptoms],
    groups,
    fields,
    missing,
    ...(confirmTenant ? { confirmTenant } : {}),
    openPage: !config,
    ...(pageReason ? { pageReason } : {}),
    ...(clientNotOnPage ? { clientNotOnPage } : {}),
    ...(hostChoices ? { hostChoices } : {}),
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
    if (
      (field.from === "given" || field.from === "message") &&
      field.field !== "contentURL"
    ) {
      named = true;
    }
    if (field.field === "version") {
      ids.version = field.value as AptyVersion;
    } else {
      ids[field.field] = field.value;
    }
  }
  return named ? ids : undefined;
}
