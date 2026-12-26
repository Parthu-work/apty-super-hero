/**
 * One replay source per open case (conversation): its cache and the Apty
 * context the SE or a tool pinned for it. In memory only; forgotten when the
 * case's evidence is cleared.
 */
import type {
  AptyContentContext,
  AptyFileResult,
  IntakeIds,
  LocalOnlyValue,
} from "@apty/agent-core";
import { policyOf } from "@apty/agent-core";
import { loadSettings } from "../../runtime/effective-settings.js";
import { loadOrgPolicy } from "../../runtime/org-policy.js";
import type { ResourceSource } from "../diagnosis/loader.js";
import { loadBodyDenyList } from "../extension-network-inspector.js";
import { clientReleaseByManagement } from "../probes/player-release.js";
import { type AptyPage, tabAptyPage } from "../probes/tab-page.js";
import type { AptyObservedResource, AptyResourceBody } from "../types.js";
import { publishTimesFirst, specFor } from "./catalogue.js";
import {
  createReplaySource,
  type ReplayDeps,
  type ReplaySource,
} from "./content-source.js";

/** A content file the case's replay starts or finishes reading (SE flow WP7's Load rows). */
export type CaseFetchEvent =
  | { phase: "start"; file: string }
  | { phase: "done"; file: string; result: AptyFileResult };

type CaseFetchListener = (event: CaseFetchEvent) => void;

interface CaseReplay {
  source: ReplaySource;
  listeners: Set<CaseFetchListener>;
  tabId?: number;
  pinned?: AptyContentContext;
  /** The 5.x player's release as the SE gave it for the case. */
  playerRelease?: string;
  /** The affected user's ID as the SE gave it (SE flow WP6, O-5). */
  userId?: string;
  /** The page tenant the SE agreed to check another tenant from. */
  tenantConfirmedFor?: string;
  /** The SE gave the tenant, application and environment: the page's address picks nothing (WP15). */
  idsGiven?: boolean;
  /** The values the SE confirmed with Run checks; Re-check reuses them (owner A6). */
  confirmedIds?: IntakeIds;
  /** Fires when the case is forgotten (closed, cleared or deleted): what runs beside the replay stops with it (A2). */
  closed: AbortController;
}

const UNSCOPED = "__unscoped__";
/** Open cases kept at once; the oldest is forgotten past this. */
const MAX_CASES = 20;
const cases = new Map<string, CaseReplay>();

/** The organization policy's `aptyContentOrigins`, read on every call so a policy change applies at once. */
export async function policyContentOrigins(): Promise<readonly string[]> {
  const policy = policyOf(await loadOrgPolicy());
  return policy?.aptyContentOrigins ?? [];
}

/** Settings → Apty Integration: the Agent reads Apty's published files itself, unless turned off. */
export async function aptyFileReadsOn(): Promise<boolean> {
  const settings = await loadSettings().catch(() => null);
  return settings?.aptyCdnFallback !== false;
}

/** The tab the case is bound to now, read on every probe. */
function casePage(entry: CaseReplay): AptyPage {
  const current = () =>
    entry.tabId === undefined ? undefined : tabAptyPage(entry.tabId);
  return {
    probe: async () =>
      current()?.probe() ?? { ok: false, reason: "not-readable" },
    userValue: async (source, key) => current()?.userValue(source, key),
  };
}

let makeSource = (deps: ReplayDeps): ReplaySource => createReplaySource(deps);

/** The source, telling `listeners` of each file read; a listener that throws stops nothing. */
function observed(
  source: ReplaySource,
  listeners: ReadonlySet<CaseFetchListener>,
): ReplaySource {
  const tell = (event: CaseFetchEvent) => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // A row that cannot be shown must not fail the read.
      }
    }
  };
  return {
    ...source,
    fetchFile: async (context, file, ...rest) => {
      // A check that asks this version for another version's file gets no row:
      // the player never requests it, so there is nothing to decide.
      if (!specFor(context.version, file)) {
        return source.fetchFile(context, file, ...rest);
      }
      tell({ phase: "start", file });
      const result = await source.fetchFile(context, file, ...rest);
      tell({ phase: "done", file, result });
      return result;
    },
  };
}

/** Calls `listener` for each file the case's replay reads until the returned function is called. */
export function watchCaseFetches(
  conversationId: string | undefined,
  listener: CaseFetchListener,
): () => void {
  const { listeners } = caseReplay(conversationId);
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @internal */
export function setReplaySourceFactoryForTests(
  factory: (deps: ReplayDeps) => ReplaySource,
): void {
  makeSource = factory;
  cases.clear();
}

export function caseReplay(
  conversationId: string | undefined,
  tabId?: number,
): CaseReplay {
  const key = conversationId ?? UNSCOPED;
  let entry = cases.get(key);
  if (!entry) {
    const created: CaseReplay = {
      listeners: new Set(),
      closed: new AbortController(),
    } as CaseReplay;
    created.source = observed(
      makeSource({
        page: casePage(created),
        policyOrigins: policyContentOrigins,
        denyList: loadBodyDenyList,
        readsOn: aptyFileReadsOn,
        clientRelease: clientReleaseByManagement,
      }),
      created.listeners,
    );
    entry = created;
    cases.set(key, entry);
    for (const old of cases.keys()) {
      if (cases.size <= MAX_CASES) break;
      forgetCase(old === UNSCOPED ? undefined : old);
    }
  }
  if (tabId !== undefined) entry.tabId = tabId;
  return entry;
}

/** The context the check packs read with for this case, instead of the page's. */
export function pinContext(
  conversationId: string | undefined,
  context: AptyContentContext,
  { idsGiven = false }: { idsGiven?: boolean } = {},
): void {
  const entry = caseReplay(conversationId);
  entry.pinned = context;
  entry.idsGiven = idsGiven;
}

/** Whether the pinned context came from all three IDs the SE gave. */
export function pinnedFromIds(conversationId: string | undefined): boolean {
  return cases.get(conversationId ?? UNSCOPED)?.idsGiven === true;
}

export function pinnedContext(
  conversationId: string | undefined,
): AptyContentContext | undefined {
  return cases.get(conversationId ?? UNSCOPED)?.pinned;
}

/** The affected user's ID the SE gave in the intake (SE flow WP6). */
export function pinUser(conversationId: string | undefined, userId: string) {
  caseReplay(conversationId).userId = userId;
}

export function pinnedUser(
  conversationId: string | undefined,
): string | undefined {
  return cases.get(conversationId ?? UNSCOPED)?.userId;
}

export function confirmIntake(
  conversationId: string | undefined,
  ids: IntakeIds,
): void {
  caseReplay(conversationId).confirmedIds = { ...ids };
}

export function confirmedIntake(
  conversationId: string | undefined,
): IntakeIds | undefined {
  return cases.get(conversationId ?? UNSCOPED)?.confirmedIds;
}

/** The SE agreed to check the pinned tenant from a page that serves `pageTenantId`. */
export function confirmTenant(
  conversationId: string | undefined,
  pageTenantId: string,
): void {
  caseReplay(conversationId).tenantConfirmedFor = pageTenantId;
}

export function tenantConfirmed(
  conversationId: string | undefined,
  pageTenantId: string | undefined,
): boolean {
  const confirmed = cases.get(conversationId ?? UNSCOPED)?.tenantConfirmedFor;
  return confirmed !== undefined && confirmed === pageTenantId;
}

/** The 5.x player's release the SE gave (WP17 C-1: the one question, for Extension mode). */
export function pinPlayerRelease(
  conversationId: string | undefined,
  release: string,
): void {
  const entry = caseReplay(conversationId);
  entry.playerRelease = release;
  if (entry.pinned) {
    entry.pinned = {
      ...entry.pinned,
      playerRelease: { release, from: "given" },
    };
  }
}

/** The release given for the case, else the one its pinned context holds. */
export function pinnedPlayerRelease(
  conversationId: string | undefined,
): string | undefined {
  const entry = cases.get(conversationId ?? UNSCOPED);
  return entry?.playerRelease ?? entry?.pinned?.playerRelease?.release;
}

const forgotten = new Set<(conversationId: string | undefined) => void>();

/** Called with the conversation each time its case is closed or cleared (`forgetCase`). */
export function onCaseForgotten(
  listener: (conversationId: string | undefined) => void,
): () => void {
  forgotten.add(listener);
  return () => forgotten.delete(listener);
}

export function forgetCase(conversationId: string | undefined): void {
  const key = conversationId ?? UNSCOPED;
  const entry = cases.get(key);
  entry?.closed.abort();
  entry?.source.clear();
  cases.delete(key);
  for (const listener of forgotten) listener(conversationId);
}

/** The case's signal, for work beside the replay (Ask Dapty): aborted when the case is forgotten. */
export function caseSignal(conversationId: string | undefined): AbortSignal {
  return caseReplay(conversationId).closed.signal;
}

/** How a replayed file shows in a call list the loader reads like the Client's. */
export function asCall(
  result: AptyFileResult,
  base: string,
  index: number,
  at: number,
):
  | {
      resource: AptyObservedResource;
      body?: string;
      localOnly?: LocalOnlyValue[];
    }
  | undefined {
  if (!result.path) return undefined;
  const resource: AptyObservedResource = {
    requestId: `replay-${index}`,
    url: `${base}/${result.path}`,
    method: "GET",
    timestamp: at + index,
    mimeType: result.path.endsWith(".js")
      ? "application/javascript"
      : result.path.endsWith(".css")
        ? "text/css"
        : "application/json",
  };
  if (result.ok) {
    return {
      resource: { ...resource, status: result.httpStatus, hasBody: true },
      body: result.text,
      ...(result.localOnly ? { localOnly: result.localOnly } : {}),
    };
  }
  if (result.failure === "unknown_file" || result.failure === "ids_missing") {
    return undefined;
  }
  if (result.failure === "not_published") {
    return { resource: { ...resource, status: 404, hasBody: false } };
  }
  if (result.failure === "body_denied") {
    return { resource: { ...resource, status: 200, hasBody: false } };
  }
  if (result.failure.startsWith("http_")) {
    return {
      resource: { ...resource, status: result.httpStatus, hasBody: false },
    };
  }
  return {
    resource: {
      ...resource,
      failed: true,
      status: 0,
      ...(result.failure === "unparsable" ? { notJson: true } : {}),
      ...(result.failure === "too_large" || result.failure === "case_too_large"
        ? { notRead: true }
        : {}),
      // The SE reads this: a network failure's detail is the browser's own
      // message ("Failed to fetch"), which needs the lead; every other
      // detail is already a sentence, and the failure code is not for them.
      errorText:
        result.failure === "network"
          ? `network error: ${result.detail}`
          : result.detail,
    },
  };
}

/**
 * The named files, replayed for `context`, as a source the check packs'
 * loader reads exactly like the Client's record. `fresh`: ask the host again
 * (conditional when the case has the file), so Re-check sees a new publish.
 */
export function replayResourceSource(
  source: ReplaySource,
  context: AptyContentContext,
  names: readonly string[],
  {
    fresh = true,
    reuseWithinMs,
    now = Date.now,
  }: { fresh?: boolean; reuseWithinMs?: number; now?: () => number } = {},
): ResourceSource {
  let loading:
    | Promise<{
        resources: AptyObservedResource[];
        bodies: Map<string, AptyResourceBody>;
      }>
    | undefined;
  const load = async () => {
    const at = now();
    const resources: AptyObservedResource[] = [];
    const bodies = new Map<string, AptyResourceBody>();
    for (const [index, name] of publishTimesFirst(names).entries()) {
      const result = await source.fetchFile(
        context,
        name,
        {},
        reuseWithinMs === undefined ? { fresh } : { fresh, reuseWithinMs },
      );
      const call = asCall(result, context.contentURL, index, at);
      if (!call) continue;
      resources.push(call.resource);
      if (call.body !== undefined) {
        bodies.set(call.resource.requestId, {
          found: true,
          body: call.body,
          base64Encoded: false,
          ...(call.localOnly ? { localOnly: call.localOnly } : {}),
        });
      }
    }
    return { resources, bodies };
  };
  const loaded = () => {
    loading ??= load();
    return loading;
  };
  return {
    listResources: async () => ({
      ok: true,
      resources: (await loaded()).resources,
    }),
    getResourceBody: async (requestId): Promise<AptyResourceBody> =>
      (await loaded()).bodies.get(requestId) ?? {
        found: false,
        reason: "none",
      },
  };
}
