/**
 * Where every check reads Apty's content files for the conversation's tab:
 * the Apty Client's record, or Apty's public content CDN when the Client
 * does not report its calls (every Client today in Extension mode) or
 * answers with no record of them for this tab (KB-RAG K29, B4: its content
 * script does not run on the site). The Client is asked with the saved ID,
 * or with the ID the page shows when that Client answers at all.
 */

import type { AptyContentContext, AptyFileResult } from "@apty/agent-core";
import {
  type CdnResourceSource,
  createCdnResourceSource,
} from "../apty-cdn-source.js";
import { policyClientRecord } from "../client-record.js";
import { sendExternalMessageDetailed } from "../external-messaging.js";
import { aptyContentCalls } from "../network-capture-session.js";
import {
  type ClientUpdate,
  clientUpdateOnTab,
} from "../probes/client-update.js";
import type { PagePresence } from "../probes/page-readers.js";
import { clientReleaseByManagement } from "../probes/player-release.js";
import {
  detectClientExtensionId,
  pageReleaseOnTab,
  presenceOnTab,
  tabAptyPage,
} from "../probes/tab-page.js";
import {
  aptyFileReadsOn,
  caseReplay,
  pinnedContext,
  pinnedFromIds,
  pinnedPlayerRelease,
  replayResourceSource,
} from "../replay/case-replay.js";
import type { ReplaySource } from "../replay/content-source.js";
import type { AptyObservedResource } from "../types.js";
import type { ClientPing, DaptyTrace } from "./dapty-evidence.js";
import {
  loadClientEvidence,
  loadEvidenceFrom,
  type ResourceSource,
} from "./loader.js";
import { looks4x } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";

export interface AptyFilesReaders {
  /** The Apty Client's ID as the tab's page shows it, when none is saved. */
  detectClient?: (tabId: number) => Promise<string | undefined>;
  /**
   * Whether a Client found on the page answers the Agent at all. The 5.x
   * Client takes every external message and never answers one it does not
   * know (`chrome-background-transport.ts`), so asking it would wait out
   * every timeout.
   */
  clientAnswers?: (extensionId: string) => Promise<boolean>;
  /** Apty's published files for a tab's page, read through the case's replay source. */
  cdn?: (
    tabId: number,
    names: readonly string[],
    options: { storedChats: boolean; conversationId?: string; fresh?: true },
  ) => CdnResourceSource;
  /**
   * The organization policy's `aptyClientRecord` (SE flow WP3, D-CLIENT):
   * `off` (the default) never pings or messages the Apty Client, nor looks
   * for its ID to do so;
   * `optional` reads its record first, as before. Missing means `optional`
   * (for callers that pass their own Client reader).
   */
  clientRecord?: () => Promise<"off" | "optional">;
  /**
   * Whether Apty's content CDN may be read when the Client does not answer
   * (Settings → Apty Integration). Off: no page probe for the Client's
   * config and no CDN request, for a pinned case either; the Client is still
   * found and pinged.
   * Missing means on.
   */
  cdnFallback?: () => Promise<boolean>;
  /** Overridable for tests; the Apty Client's files by default. */
  clientFiles?: (
    extensionId: string | undefined,
    names: readonly string[],
  ) => Promise<ClientEvidence>;
  /**
   * The Apty context the SE or a tool pinned for the case, with the case's
   * replay source: the files are then fetched by the Agent for those IDs
   * rather than for what the page shows.
   */
  replay?: (
    runContext: unknown,
  ) =>
    | { source: ReplaySource; context: AptyContentContext; idsGiven?: boolean }
    | undefined;
  /** The Apty content calls the tab's page network capture saw (KB-RAG K15). */
  capture?: (tabId: number) => CapturedAptyCalls | undefined;
  /**
   * The 5.x player's release for the case (WP17 C-1): what the SE gave or
   * the pinned context holds, else what the tab's page shows. Rules that
   * changed between releases (WNV-07) decide with it.
   */
  playerRelease?: (runContext: unknown) => Promise<string | undefined>;
  /** The 5.x player's presence on the tab (WP17 C-8, C-9). */
  presence?: (runContext: unknown) => Promise<PagePresence | undefined>;
  /** ADM5-02: the installed 5.x Client's version against its update file. */
  clientUpdate?: (runContext: unknown) => Promise<ClientUpdate | undefined>;
}

export interface CapturedAptyCalls {
  resources: AptyObservedResource[];
  bodies: ReadonlyMap<string, string>;
}

/** A capture's Apty calls as a source the loader reads like the Client's. */
export function captureSource(calls: CapturedAptyCalls): ResourceSource {
  return {
    listResources: async () => ({ ok: true, resources: calls.resources }),
    getResourceBody: async (requestId) => {
      const body = calls.bodies.get(requestId);
      return body === undefined
        ? { found: false, reason: "none" }
        : { found: true, body, base64Encoded: false };
    },
  };
}

export const conversationOf = (runContext: unknown) => {
  const id = (runContext as { conversationId?: unknown } | undefined)
    ?.conversationId;
  return typeof id === "string" ? id : undefined;
};

export const tabOf = (runContext: unknown) => {
  const tabId = (runContext as { tabId?: unknown } | undefined)?.tabId;
  return typeof tabId === "number" ? tabId : undefined;
};

/** One CDN read per tab, file set and check run: the readers of one check share it. */
const CDN_REUSE_MS = 15_000;
/** How long a found Client's answer is trusted; silence for less, as a cold worker can miss the ping. */
const CLIENT_ANSWER_REUSE_MS = 5 * 60_000;
const CLIENT_SILENCE_REUSE_MS = 60_000;
const CLIENT_PING_MS = 1_500;

/**
 * The Client's own reason stays first (a 4.x Client puts no script on the
 * page, so it can only be reached by its saved ID).
 */
const withCdnUnread = (
  connection: Extract<ClientEvidence["connection"], { ok: false }>,
): ClientEvidence["connection"] => ({
  ...connection,
  message: `${connection.message} Apty's content CDN could not be read either: this page holds no Apty 5.x Client script or injected player config.`,
});

/** What the files read as when the Client record is off and nothing else has been read yet. */
const CLIENT_OFF: ClientEvidence = {
  connection: {
    ok: false,
    failure: "apty_files_unread",
    message: "Apty's published files were not read.",
  },
  observedNames: [],
  files: {},
};

const GIVE_IDS =
  "Give the version, tenant, application, environment and content host, or paste the URL of a content file the player requested";

/**
 * Why the Agent's own read of Apty's files gave nothing (SE flow WP3), in
 * the SE's terms (master prompt §8: empty and error states).
 */
const OWN_READ_WHY: Record<string, readonly [failure: string, why: string]> = {
  "no-tab": [
    "no_tab",
    `no page is open for this chat. Open the page where it fails and ask again. ${GIVE_IDS}, to check without the page.`,
  ],
  "tab-closed": [
    "no_tab",
    `the page this question was about is closed. Open it and ask again. ${GIVE_IDS}, to check without the page.`,
  ],
  "no-apty": [
    "no_apty_on_page",
    "this page doesn't show Apty. Give the version, tenant, application, environment and content host (or paste the URL of a content file the player requested), or open a page where Apty runs.",
  ],
  "restricted-page": [
    "page_restricted",
    "Chrome lets no extension read this page (its own pages, the web store and other extensions' pages), so neither the Agent nor Apty runs here. Open the application's page and ask again.",
  ],
  "page-blocked": [
    "page_blocked",
    `your organization's policy keeps extensions off this site. IT can allow it in the browser's extension policy (runtime_blocked_hosts). ${GIVE_IDS}, to check the files without the page.`,
  ],
  "page-error": [
    "page_error",
    "the browser shows an error page here: the site itself did not load. Reload it, and ask again once the application is up.",
  ],
  "not-readable": [
    "page_unreadable",
    `Chrome did not let the Agent read this page. In chrome://extensions, open the Agent's details and set its site access to “On all sites”, then reload the page and ask again. ${GIVE_IDS}, to check without the page.`,
  ],
  "no-config": [
    "apty_files_unread",
    `Apty is on this page, but its config could not be read, so its content host and tenant are not known. ${GIVE_IDS}.`,
  ],
  host_missing: [
    "apty_files_unread",
    "no content host is known for this case. Give the content host, such as https://client.app.apty.io (4.x) or https://client.app.apty.ai (5.x), or paste the URL of a content file the player requested.",
  ],
  "host-not-allowed": [
    "content_host_not_allowed",
    "that content host is neither an Apty content host (https://*.apty.io for 4.x, https://*.apty.ai for 5.x) nor one your organization's policy names (IT adds it to aptyContentOrigins).",
  ],
  loading: [
    "apty_files_unread",
    "this page was still loading, so Apty's config was not found yet. Ask again once the page has loaded, or give the version, tenant, application, environment and content host.",
  ],
  off: [
    "apty_files_unread",
    "reading Apty's published files is turned off in Settings → Apty Integration.",
  ],
  no_environment_match: [
    "apty_files_unread",
    // WNV-02's own wording: the widget check decides the same cause.
    "no environment's URL pattern in app-urls.json matches this page, so nothing from Apty loads here. Open a page of the application, or give the tenant, application and environment to check another environment.",
  ],
};

function ownReadFailed(why: string): ClientEvidence {
  const [failure, message] = OWN_READ_WHY[
    why === "client-config-unreadable" ? "no-config" : why
  ] ?? [
    "apty_files_unread",
    "Apty's published files could not be read for this page. Give the tenant, application and environment to check another environment.",
  ];
  return {
    connection: { ok: false, failure, message },
    observedNames: [],
    files: {},
  };
}

/**
 * A connected Client that observed none of the named files has no record for
 * this tab's site. A 4.x record is a record: it holds 4.x names (flow.json),
 * never the 5.x names asked here.
 */
const noRecord = (evidence: ClientEvidence, names: readonly string[]) =>
  !looks4x(evidence) &&
  names.every(
    (name) =>
      (evidence.files[name]?.status ?? "not_observed") === "not_observed",
  );

/** @internal */
export function createAptyFiles(readers: AptyFilesReaders) {
  const clientFiles = readers.clientFiles ?? loadClientEvidence;
  const cdnRuns = new Map<string, { at: number; source: CdnResourceSource }>();
  const answering = new Map<string, { until: number; ok: Promise<boolean> }>();
  /** A-10b: what served the run context's last files, so another application's list is read the same way. */
  const servedBy = new Map<string, "replay" | CdnResourceSource>();
  const servedKey = (runContext: unknown) =>
    `${tabOf(runContext) ?? ""}|${conversationOf(runContext) ?? ""}`;

  async function clientRecord(): Promise<"off" | "optional"> {
    return readers.clientRecord
      ? readers.clientRecord().catch(() => "off" as const)
      : "optional";
  }

  async function readsOn(): Promise<boolean> {
    return readers.cdnFallback ? readers.cdnFallback().catch(() => true) : true;
  }

  async function cdnFor(
    tab: number | undefined,
    names: readonly string[],
    storedChats = false,
    conversationId?: string,
    fresh?: boolean,
  ): Promise<CdnResourceSource | undefined> {
    if (tab === undefined || !readers.cdn) return undefined;
    if (!(await readsOn())) return undefined;
    const key = `${tab}|${conversationId ?? ""}|${storedChats}|${[...names].sort().join(",")}`;
    const cached = cdnRuns.get(key);
    // Re-check reads again; the readers after it in the pass share its read.
    if (fresh !== true && cached && Date.now() - cached.at < CDN_REUSE_MS) {
      return cached.source;
    }
    for (const [old, run] of cdnRuns) {
      if (Date.now() - run.at >= CDN_REUSE_MS) cdnRuns.delete(old);
    }
    const source = readers.cdn(tab, names, {
      storedChats,
      ...(conversationId ? { conversationId } : {}),
      ...(fresh === true ? { fresh } : {}),
    });
    cdnRuns.set(key, { at: Date.now(), source });
    return source;
  }

  function answers(id: string): Promise<boolean> {
    if (!readers.clientAnswers) return Promise.resolve(true);
    const cached = answering.get(id);
    if (cached && Date.now() < cached.until) return cached.ok;
    const ok = readers.clientAnswers(id).catch(() => false);
    const asked = Date.now();
    answering.set(id, { until: asked + CLIENT_SILENCE_REUSE_MS, ok });
    void ok.then((answered) => {
      if (answered) {
        answering.set(id, { until: asked + CLIENT_ANSWER_REUSE_MS, ok });
      }
    });
    return ok;
  }

  /** The saved Client ID, or the page's when none is saved and that Client answers. */
  async function clientIdFor(
    tab: number | undefined,
    saved?: string,
    trace?: DaptyTrace,
  ): Promise<string | undefined> {
    const ping = (result: ClientPing) => {
      if (trace) trace.clientPing ??= result;
    };
    if (saved) {
      ping("saved-id");
      return saved;
    }
    if (tab === undefined || !readers.detectClient) {
      ping("no-tab");
      return undefined;
    }
    const found = await readers.detectClient(tab).catch(() => undefined);
    if (!found) {
      ping("not-on-page");
      return undefined;
    }
    const ok = await answers(found);
    ping(ok ? "answered" : "silent");
    return ok ? found : undefined;
  }

  /** The named files from the Client, or from the CDN when the Client does not answer or has no record of them. */
  async function files(
    runContext: unknown,
    saved: string | undefined,
    names: readonly string[],
    {
      storedChats = false,
      trace,
      fresh,
    }: {
      storedChats?: boolean;
      trace?: DaptyTrace;
      /** false: a later read in the same pass, served from the case's replay cache. */
      fresh?: boolean;
    } = {},
  ): Promise<ClientEvidence> {
    const started = Date.now();
    const tab = tabOf(runContext);
    servedBy.delete(servedKey(runContext));
    const record = await clientRecord();
    const fromClient: ClientEvidence =
      record === "optional"
        ? await clientFiles(await clientIdFor(tab, saved, trace), names)
        : CLIENT_OFF;
    if (record === "off" && trace) trace.clientPing ??= "record-off";
    const done = async (evidence: ClientEvidence) => {
      if (trace) trace.filesMs = Date.now() - started;
      if (!evidence.connection.ok || looks4x(evidence)) return evidence;
      const [release, presence, clientUpdate] = await Promise.all([
        evidence.playerRelease
          ? undefined
          : readers.playerRelease?.(runContext).catch(() => undefined),
        evidence.presence
          ? undefined
          : readers.presence?.(runContext).catch(() => undefined),
        evidence.clientUpdate
          ? undefined
          : readers.clientUpdate?.(runContext).catch(() => undefined),
      ]);
      if (!release && !presence && !clientUpdate) return evidence;
      return {
        ...evidence,
        ...(release ? { playerRelease: release } : {}),
        ...(presence ? { presence } : {}),
        ...(clientUpdate ? { clientUpdate } : {}),
      };
    };
    const empty = fromClient.connection.ok && noRecord(fromClient, names);
    if (fromClient.connection.ok && !empty) return done(fromClient);
    if (trace && !fromClient.connection.ok && record === "optional") {
      trace.filesConnection = fromClient.connection.failure;
    }
    const captured = tab === undefined ? undefined : readers.capture?.(tab);
    if (captured && captured.resources.length > 0) {
      const fromCapture = await loadEvidenceFrom(
        captureSource(captured),
        names,
      ).catch(() => undefined);
      if (fromCapture?.connection.ok) {
        return done({ ...fromCapture, fromCapture: true });
      }
    }
    const pinned = (await readsOn()) ? readers.replay?.(runContext) : undefined;
    if (pinned) {
      // All three IDs given: the player's address match is not asked (WP15).
      const asked = pinned.idsGiven
        ? names.filter((name) => name !== "app-urls.json")
        : names;
      const fromReplay = await loadEvidenceFrom(
        replayResourceSource(
          pinned.source,
          pinned.context,
          asked,
          // A first pass reuses what the case read moments ago (its intake
          // reads app-data.json for the page's user), as the CDN path does.
          fresh === undefined ? { reuseWithinMs: CDN_REUSE_MS } : { fresh },
        ),
        asked,
      ).catch(() => undefined);
      if (fromReplay?.connection.ok) {
        servedBy.set(servedKey(runContext), "replay");
        return done({
          ...fromReplay,
          fromCdn: true,
          fromReplay: true,
          ...(pinned.idsGiven &&
          pinned.context.applicationId &&
          pinned.context.environmentId
            ? {
                idsGiven: {
                  applicationId: pinned.context.applicationId,
                  environmentId: pinned.context.environmentId,
                },
              }
            : {}),
          replayVersion: pinned.context.version,
          ...(pinned.context.playerRelease
            ? { playerRelease: pinned.context.playerRelease.release }
            : {}),
        });
      }
    }
    const cdn = await cdnFor(
      tab,
      names,
      storedChats,
      conversationOf(runContext),
      fresh,
    );
    if (!cdn) {
      return done(
        record === "off"
          ? ownReadFailed(tab === undefined ? "no-tab" : "off")
          : fromClient,
      );
    }
    const fromCdn = await loadEvidenceFrom(cdn, names).catch(() => undefined);
    const probe = await cdn.probe().catch(() => undefined);
    if (trace && probe) trace.cdnProbe = probe.ok ? "ok" : probe.reason;
    if (fromCdn?.connection.ok && !(empty && noRecord(fromCdn, names))) {
      // A source a caller builds may probe with no config.
      const version =
        (await cdn.version?.().catch(() => undefined)) ??
        ((probe?.ok && probe.config?.version) || "5.x");
      servedBy.set(servedKey(runContext), cdn);
      return done({ ...fromCdn, fromCdn: true, replayVersion: version });
    }
    if (record === "off") {
      const listed = await cdn.listResources().catch(() => undefined);
      const pageVersion = probe?.ok ? probe.config?.version : undefined;
      return done({
        ...ownReadFailed(listed?.ok ? "unread" : (listed?.error ?? "unread")),
        ...(pageVersion ? { pageVersion } : {}),
      });
    }
    return done(
      fromClient.connection.ok
        ? fromClient
        : { ...fromClient, connection: withCdnUnread(fromClient.connection) },
    );
  }

  /**
   * A-10, A-10b: one list file of another application, read the way the run
   * context's last files were (the pinned replay, or the CDN source for the
   * context the page shows), so with the same host gate, catalogue path,
   * limits and case cache. Undefined when those files came from the
   * Client's record or a capture: the Agent read nothing itself.
   */
  async function otherApplicationList(
    runContext: unknown,
    applicationId: string,
    environmentId: string,
    file: string,
  ): Promise<unknown> {
    const served = servedBy.get(servedKey(runContext));
    const ids = { applicationId, environmentId };
    let read: AptyFileResult | undefined;
    if (served === "replay") {
      const pinned = readers.replay?.(runContext);
      read = pinned
        ? await pinned.source.fetchFile(
            { ...pinned.context, ...ids },
            file,
            {},
            { fresh: false },
          )
        : undefined;
    } else if (served) {
      read = await served.fetchForApplication(ids, file);
    }
    if (!file.endsWith(".js")) return read?.ok ? read.json : undefined;
    if (read?.ok) return read.text;
    // An unpublished script is an empty one to the player.
    return read?.failure === "not_published" ? "" : undefined;
  }

  return { cdnFor, clientIdFor, clientRecord, files, otherApplicationList };
}

const RELEASE_REUSE_MS = 30_000;
const releases = new Map<
  string,
  { at: number; read: ReturnType<typeof pageReleaseOnTab> }
>();

/** What the tab's page shows of the 5.x release, per tab and page URL, read at most every 30 s. */
async function releaseOnTab(tabId: number) {
  const url = await chrome.tabs
    .get(tabId)
    .then((tab) => tab.url ?? "")
    .catch(() => "");
  const key = `${tabId}|${url}`;
  for (const [old, entry] of releases) {
    if (Date.now() - entry.at >= RELEASE_REUSE_MS) releases.delete(old);
  }
  const cached = releases.get(key);
  if (cached) return cached.read;
  const read = pageReleaseOnTab(tabId);
  releases.set(key, { at: Date.now(), read });
  return read;
}

export const DEFAULT_APTY_FILES_READERS: AptyFilesReaders = {
  capture: aptyContentCalls,
  replay: (runContext) => {
    const conversationId = conversationOf(runContext);
    const context = pinnedContext(conversationId);
    return context
      ? {
          source: caseReplay(conversationId, tabOf(runContext)).source,
          context,
          ...(pinnedFromIds(conversationId) ? { idsGiven: true } : {}),
        }
      : undefined;
  },
  cdnFallback: aptyFileReadsOn,
  playerRelease: async (runContext) => {
    const conversationId = conversationOf(runContext);
    const given = pinnedPlayerRelease(conversationId);
    if (given) return given;
    const tab = tabOf(runContext);
    if (tab === undefined) return undefined;
    const page = await releaseOnTab(tab);
    if (page?.release) {
      // An injected page's release counts for a pinned case only when the page serves that tenant.
      const pinned = pinnedContext(conversationId);
      return !pinned || page.tenantId === pinned.tenantId
        ? page.release
        : undefined;
    }
    // Extension mode: the installed Client's own version, once the SE granted `management`.
    const clientId = await detectClientExtensionId(tab);
    return clientId
      ? (await clientReleaseByManagement(clientId))?.release
      : undefined;
  },
  presence: async (runContext) => {
    const tab = tabOf(runContext);
    return tab === undefined ? undefined : presenceOnTab(tab);
  },
  clientUpdate: async (runContext) => {
    const tab = tabOf(runContext);
    return clientUpdateOnTab(
      tab === undefined ? undefined : await detectClientExtensionId(tab),
    );
  },
  detectClient: detectClientExtensionId,
  clientAnswers: async (extensionId) =>
    (
      await sendExternalMessageDetailed(
        extensionId,
        { type: "apty-debug-agent:get-service-worker-status" },
        CLIENT_PING_MS,
      )
    ).ok,
  clientRecord: policyClientRecord,
  cdn: (tabId, names, { storedChats, conversationId, fresh }) =>
    createCdnResourceSource({
      page: tabAptyPage(tabId),
      files: names,
      storedChats,
      replay: caseReplay(conversationId, tabId).source,
      ...(fresh ? { fresh } : {}),
    }),
};

const forTab = createAptyFiles(DEFAULT_APTY_FILES_READERS);

/** The named content files for the conversation's tab, from the Client or the CDN. */
export const readAptyFilesForTab = forTab.files;

/** A-10: another application's list file for the conversation's pinned case. */
export const readOtherApplicationList = forTab.otherApplicationList;
