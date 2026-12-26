/**
 * The intake for the conversation's case (SE flow WP6): it reads the bound
 * tab, the settings, the policy and the case's pins, and when the checks can
 * run, pins what the SE named. No content file is requested before the
 * checks may run (D-ASKFIRST).
 */
import {
  type AptyContentContext,
  type AptyContextResult,
  type Intake,
  type IntakeField,
  type IntakeIds,
  type IntakeProblemCode,
  type SymptomId,
  USER_GROUPS,
} from "@apty/agent-core";
import { loadSettings } from "../../runtime/effective-settings.js";
import {
  isPathSafe,
  userIdentification,
  userIdentification4x,
} from "../apty-cdn-source.js";
import { policyClientRecord } from "../client-record.js";
import {
  type AptyPageProbe,
  devModePanelOnTab,
  tabAptyPage,
} from "../probes/tab-page.js";
import {
  caseReplay,
  confirmedIntake,
  confirmIntake,
  confirmTenant,
  pinContext,
  pinnedContext,
  pinnedUser,
  pinUser,
  policyContentOrigins,
  tenantConfirmed,
} from "../replay/case-replay.js";
import {
  givenIdsOf,
  idsFromMessage,
  intakeFor,
  type PageUser,
} from "./intake.js";

export interface CaseIntakeRequest {
  conversationId: string | undefined;
  tabId: number | undefined;
  message: string;
  symptoms: readonly SymptomId[];
  /** The card's values, when the SE pressed Run checks. */
  given?: IntakeIds;
  /** Re-check (owner A6): no intake again; the IDs confirmed with Run checks are reused. */
  recheck?: boolean;
}

async function probeTab(tabId: number | undefined) {
  if (tabId === undefined) return undefined;
  return tabAptyPage(tabId)
    .probe()
    .catch((): AptyPageProbe => ({ ok: false, reason: "not-readable" }));
}

/**
 * The user's ID as the page holds it, read only and never stored.
 * 5.x: where `app-data.json` says, else the one the widget shows in dev
 * mode (C-16), else absent: the player's own Apty ID is otherwise only in
 * the Client's storage. 4.x (owner A2): as the 4.x player identifies the
 * user (`userIdentification4x`), else absent, so the SE is asked. Unknown
 * when the files cannot be read. `app-data.json` is the case's: the
 * `context` given, else the pinned one, else the one the page's address
 * picks (WP15: no app-urls.json when the SE gave the IDs).
 */
export async function pageUserOf(
  conversationId: string | undefined,
  tabId: number,
  context?: AptyContentContext,
): Promise<PageUser> {
  const replay = caseReplay(conversationId, tabId);
  const known = context ?? pinnedContext(conversationId);
  const resolved = known
    ? { ok: true as const, context: known }
    : await replay.source.resolveContext({});
  if (!resolved.ok) return undefined;
  const appData = await replay.source.fetchFile(
    resolved.context,
    "app-data.json",
  );
  if (!appData.ok) return undefined;
  if (resolved.context.version === "4.x") {
    return pageUser4x(tabId, appData.json);
  }
  const ident = userIdentification(appData.json);
  const value =
    ident === "apty-id"
      ? undefined
      : await tabAptyPage(tabId)
          .userValue(ident.source, ident.key)
          .catch(() => undefined);
  if (value && isPathSafe(value)) return { value };
  // C-16: the player's own ID (or its fallback to it) shows in dev mode.
  const dev = await devModePanelOnTab(tabId);
  return dev?.userId && isPathSafe(dev.userId)
    ? { value: dev.userId, devMode: true }
    : "absent";
}

async function pageUser4x(tabId: number, appData: unknown): Promise<PageUser> {
  const page = tabAptyPage(tabId);
  const probe = await page.probe().catch(() => undefined);
  const where = userIdentification4x(
    appData,
    probe?.ok ? probe.config.mode : undefined,
  );
  if (!where) return "absent";
  const raw = await page
    .userValue(where.source, where.key)
    .catch(() => undefined);
  let value = raw;
  if (where.json && raw !== undefined) {
    try {
      const parsed: unknown = JSON.parse(raw);
      value = typeof parsed === "string" ? parsed : undefined;
    } catch {
      value = undefined;
    }
  }
  return value && isPathSafe(value) ? { value } : "absent";
}

/** A resolve failure the card words with the field to fix; others show as the replay said them. */
function problemOf(
  failed: Extract<AptyContextResult, { ok: false }>,
): { problemCode: IntakeProblemCode; problemField: IntakeField } | undefined {
  switch (failed.failure) {
    case "host_missing":
      return { problemCode: "host_missing", problemField: "contentURL" };
    case "host_not_allowed":
      return { problemCode: "host_not_allowed", problemField: "contentURL" };
    case "no_environment_match":
      return {
        problemCode: "no_environment_match",
        problemField: "environmentId",
      };
    case "ids_missing":
      return /several applications/i.test(failed.detail)
        ? { problemCode: "several_apps", problemField: "applicationId" }
        : undefined;
    default:
      return undefined;
  }
}

/**
 * A page that shows a 4.x and a 5.x player (an SE with both Clients
 * installed), with no version or tenant named: the player whose tenant has
 * an application that matches the page, as only it runs here, so the case
 * has its version before the checks. Unchanged when none or both match.
 */
async function withPagePlayer(
  page: AptyPageProbe | undefined,
  request: CaseIntakeRequest,
): Promise<AptyPageProbe | undefined> {
  if (!page?.ok || request.tabId === undefined) return page;
  const players = page.config.players ?? [page.config];
  const versions = new Set(players.map((p) => p.version ?? "5.x"));
  const named = { ...idsFromMessage(request.message), ...request.given };
  if (versions.size < 2 || named.version || named.tenantId) return page;
  if (pinnedContext(request.conversationId)) return page;
  const resolved = await caseReplay(request.conversationId, request.tabId)
    .source.resolveContext({})
    .catch(() => undefined);
  if (!resolved?.ok) return page;
  const { tenantId, version } = resolved.context;
  const player = players.find(
    (p) => p.tenantId === tenantId && (p.version ?? "5.x") === version,
  );
  if (!player) return page;
  const { players: _all, ...one } = { ...page.config, ...player };
  return { ...page, config: one };
}

export async function caseIntake(request: CaseIntakeRequest): Promise<Intake> {
  const { conversationId, tabId, symptoms } = request;
  const given =
    request.given ??
    (request.recheck ? confirmedIntake(conversationId) : undefined);
  const [probed, settings, record, policyHosts] = await Promise.all([
    probeTab(tabId),
    loadSettings().catch(() => undefined),
    policyClientRecord().catch(() => "off" as const),
    policyContentOrigins().catch((): readonly string[] => []),
  ]);
  // Ask-first mode reads no Apty file before Run checks (D-ASKFIRST).
  const page =
    settings?.askFirst === true
      ? probed
      : await withPagePlayer(probed, {
          ...request,
          ...(given ? { given } : {}),
        });
  const pageTenant = page?.ok ? page.config.tenantId : undefined;
  const base = {
    symptoms,
    message: request.message,
    page,
    askFirst: settings?.askFirst === true,
    ...(request.recheck ? { recheck: true } : {}),
    clientRecord: record === "optional",
    policyHosts,
    tenantConfirmed: tenantConfirmed(conversationId, pageTenant),
    ...(pinnedContext(conversationId)
      ? { pinned: pinnedContext(conversationId) }
      : {}),
    ...(pinnedUser(conversationId)
      ? { pinnedUserId: pinnedUser(conversationId) }
      : {}),
    ...(given ? { given } : {}),
  };
  let intake = intakeFor(base);
  if (!intake.ready) return intake;

  // The page's user is looked up in the named context's app-data.json, so
  // named IDs are resolved first; they do not change with the page's user.
  const { userId, ...contentIds } = givenIdsOf(intake) ?? {};
  let named: AptyContentContext | undefined;
  if (
    contentIds.tenantId ||
    contentIds.applicationId ||
    contentIds.environmentId
  ) {
    const resolved = await caseReplay(
      conversationId,
      tabId,
    ).source.resolveContext(contentIds);
    if (!resolved.ok) {
      return {
        ...intake,
        problem: resolved.detail,
        ...problemOf(resolved),
        ready: false,
      };
    }
    named = resolved.context;
  }

  const userField = intake.fields.find((field) => field.field === "userId");
  if (
    userField &&
    !userField.value &&
    tabId !== undefined &&
    page?.ok &&
    intake.groups.some((group) => USER_GROUPS.has(group))
  ) {
    const pageUser = await pageUserOf(conversationId, tabId, named).catch(
      () => undefined,
    );
    intake = intakeFor({ ...base, ...(pageUser ? { pageUser } : {}) });
    if (!intake.ready) return intake;
  }

  if (request.given) confirmIntake(conversationId, request.given);
  if (userId) pinUser(conversationId, userId);
  if (named) {
    pinContext(conversationId, named, {
      idsGiven: Boolean(
        contentIds.tenantId &&
          contentIds.applicationId &&
          contentIds.environmentId,
      ),
    });
  }
  const pinnedTenant = pinnedContext(conversationId)?.tenantId;
  if (pageTenant && pinnedTenant && pinnedTenant !== pageTenant) {
    confirmTenant(conversationId, pageTenant);
  }
  return intake;
}
