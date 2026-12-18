/**
 * Apty's content files and stored Ask Dapty chats for the page in a tab,
 * read by the Agent through the case's replay source (SE flow WP3), with the
 * same GET requests the Apty player makes to its public content host.
 *
 * How the Client finds them (aptyInc/apty-dap, development, read only):
 * - Extension mode: `player-config.json`, a web-accessible resource, holds
 *   `contentURL` and `tenantId` (player `config/config.ts`, `wxt.config.ts`),
 *   and the Client injects `chrome-extension://<id>/window-script.js` into
 *   every page (`main-content-script/inject-custom-script.ts`), which names
 *   its extension ID. Injected mode: the page sets
 *   `window.__APTY_PLAYER_CONFIG__`.
 * - Paths are `tenant-{t}[/app-{a}[/env-{e}]]/{file}` (`cdn-path.builder.ts`),
 *   read with `?timestamp=` and no credentials.
 * - The application and environment are the replay's match of the page
 *   (`cdn.service.ts` `getActiveIds`; the version adapters). Its first step,
 *   IDs read from an `apty-desktop-widget://` page URL (`:124-126`), is
 *   Desktop Widget only: Chrome never shows such a page.
 * - Stored chats are `users/{userId}/widget-chat/chat-list.json` and
 *   `{chatId}.json` under the application (`widget-chat-storage.service.ts`).
 *   The user ID is the page value `app-data.json`'s
 *   `config.userIdentificationConfig` names, or an Apty ID the Client keeps in
 *   its own extension storage, which no other extension can read
 *   (`user-tracking.service.ts`).
 *
 * It is a `ResourceSource`, so every body goes through the same deny list and
 * redaction as the Client's record.
 */

import type { AptyContentContext, AptyFileResult } from "@apty/agent-core";
import type { ResourceSource } from "./diagnosis/loader.js";
import type {
  AptyPage,
  AptyPageProbe,
  PageUserSource,
} from "./probes/tab-page.js";
import { asCall } from "./replay/case-replay.js";
import type { ReplaySource } from "./replay/content-source.js";
import type {
  AptyObservedResource,
  AptyResourceBody,
  AptyResourceList,
} from "./types.js";

/** Why no stored chat was read. */
export type StoredChatState =
  | "read"
  | "apty-id"
  | "no-user-value"
  | "no-chats"
  | "not-requested";

export interface CdnResourceSource extends ResourceSource {
  /** Apty as the page showed it, or why it was not found. */
  probe(): Promise<AptyPageProbe>;
  storedChat(): Promise<StoredChatState>;
  /** The version of the tenant whose files were read, which a page with a 4.x and a 5.x Client does not tell by itself. */
  version?(): Promise<"4.x" | "5.x" | undefined>;
  /**
   * A-10b: one file of another application in the same tenant, read through
   * the same replay (host gate, catalogue path, limits, case cache) with the
   * context this source resolved; undefined when it resolved none.
   */
  fetchForApplication(
    ids: { applicationId: string; environmentId: string },
    file: string,
  ): Promise<AptyFileResult | undefined>;
}

/** Content files read from the tenant's and the application's folder; the rest are per environment (`cdn-path.builder.ts`). */
export const TENANT_FILES: ReadonlySet<string> = new Set([
  "app-urls.json",
  "content-config.json",
]);
export const APP_FILES: ReadonlySet<string> = new Set([
  "app-data.json",
  "application-locales.json",
]);
const USER_SOURCES: ReadonlySet<string> = new Set<PageUserSource>([
  "WindowStorage",
  "SessionStorage",
  "LocalStorage",
  "Augmentation",
]);

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/** A path segment the Client would put in a URL as is: no separator or query in it, and not `.` or `..`. */
const PATH_SAFE = /^(?!\.{1,2}$)[^/?#%\\\s]{1,256}$/;

/** A value a content path can hold as one segment (a user or chat ID). */
export const isPathSafe = (value: string): boolean => PATH_SAFE.test(value);
/** A content file name as the Client names them (`segment.json`, `workflow-<id>.json`). */
const FILE_NAME = /^[\w.-]{1,200}\.json$/;

/** The newest chat in a `chat-list.json`. @internal */
export function newestChatId(list: unknown): string | undefined {
  if (!isRec(list) || !Array.isArray(list.chats)) return undefined;
  let newest: { id: string; at: number } | undefined;
  for (const chat of list.chats) {
    if (!isRec(chat) || !str(chat.id) || !PATH_SAFE.test(chat.id as string))
      continue;
    const at = Date.parse(String(chat.lastUpdate ?? ""));
    const time = Number.isNaN(at) ? 0 : at;
    if (!newest || time >= newest.at)
      newest = { id: chat.id as string, at: time };
  }
  return newest?.id;
}

/** Where `app-data.json` says the page holds the user's ID; `apty-id` when the player uses its own. */
export function userIdentification(
  appData: unknown,
): { source: PageUserSource; key: string } | "apty-id" {
  const config = isRec(appData) && isRec(appData.config) ? appData.config : {};
  const ident = isRec(config.userIdentificationConfig)
    ? config.userIdentificationConfig
    : {};
  const type = str(ident.type);
  const key = str(ident.value);
  if (!type || !key || !USER_SOURCES.has(type)) return "apty-id";
  return { source: type as PageUserSource, key };
}

/**
 * Where the 4.x player takes the user's ID (owner A2;
 * `user-identification.effects.ts:140-153@bbb4cbc`): `letznavId` is its own
 * ID, JSON in the top page's `localStorage["apty-user-id"]`
 * (`aptyId.helper.ts:5-17`, `localstorage.helper.ts:5-6`,
 * `storage.helpers.ts:15,70-71`, `constants.ts:92`); `Custom` is a key of
 * the segment script's data, `window.__APTY_ADVANCED_JS_DATA__`, in the
 * player's own window (`common-store-utils.ts:57-58`, `constants.ts:84`),
 * which is the page's in Injected mode only. `ApplicationID` comes from the
 * host application's session, which the page probe cannot read.
 */
export function userIdentification4x(
  appData: unknown,
  mode: "injected" | "extension" | undefined,
): { source: PageUserSource; key: string; json?: true } | undefined {
  const ident =
    isRec(appData) && isRec(appData.userIdentification)
      ? appData.userIdentification
      : {};
  const type = str(ident.type);
  if (type === "letznavId") {
    return { source: "LocalStorage", key: "apty-user-id", json: true };
  }
  const key = str(ident.value);
  if (type === "Custom" && key && !key.includes(".") && mode === "injected") {
    return { source: "WindowStorage", key: `__APTY_ADVANCED_JS_DATA__.${key}` };
  }
  return undefined;
}

export interface CdnSourceOptions {
  page: AptyPage;
  /** The content files to read, by name. */
  files: readonly string[];
  /** Also read the newest stored Ask Dapty chat, when the user ID is on the page. */
  storedChats?: boolean;
  /**
   * The case's replay source (SE flow WP3): every request goes through it,
   * so this path has the replay's host gate, limits, cache and timestamps.
   */
  replay: Pick<ReplaySource, "resolveContext" | "fetchFile">;
  /** Re-check: ask the host again (conditionally) for a file the case already has. */
  fresh?: boolean;
  now?: () => number;
}

/**
 * The page's Apty files for a tab with no Client record, read through the
 * case's replay source for the context the page shows (either version):
 * the files, plus the newest stored Ask Dapty chat when the user's ID is on
 * the page.
 */
export function createCdnResourceSource({
  page,
  files,
  storedChats = false,
  replay,
  fresh = false,
  now = Date.now,
}: CdnSourceOptions): CdnResourceSource {
  let loading:
    | Promise<{
        list: AptyResourceList;
        bodies: Map<string, AptyResourceBody>;
        probe: AptyPageProbe;
        storedChat: StoredChatState;
        context: AptyContentContext | undefined;
      }>
    | undefined;

  async function load() {
    const bodies = new Map<string, AptyResourceBody>();
    const resources: AptyObservedResource[] = [];
    const probe = await page
      .probe()
      .catch((): AptyPageProbe => ({ ok: false, reason: "not-readable" }));
    const noChat: StoredChatState = storedChats ? "no-chats" : "not-requested";
    if (!probe.ok) {
      return {
        list: {
          ok: false,
          resources,
          failure: "no_receiver" as const,
          error: probe.reason,
        },
        bodies,
        probe,
        storedChat: noChat,
        context: undefined,
      };
    }
    const resolved = await replay.resolveContext();
    if (!resolved.ok) {
      return {
        list: {
          ok: false,
          resources,
          failure: "no_receiver" as const,
          error:
            resolved.failure === "host_not_allowed"
              ? "host-not-allowed"
              : resolved.failure,
        },
        bodies,
        // Apty is on the page even when its files cannot be read.
        probe,
        storedChat: noChat,
        context: undefined,
      };
    }
    const { context } = resolved;
    const at = now();
    const record = (result: AptyFileResult) => {
      const call = asCall(result, context.contentURL, resources.length, at);
      if (!call) return;
      resources.push(call.resource);
      if (call.body !== undefined) {
        bodies.set(call.resource.requestId, {
          found: true,
          body: call.body,
          base64Encoded: false,
          ...(call.localOnly ? { localOnly: call.localOnly } : {}),
        });
      }
    };
    let appData: unknown;
    for (const name of files) {
      const result = await replay.fetchFile(context, name, {}, { fresh });
      record(result);
      if (name === "app-data.json" && result.ok) appData = result.json;
    }

    let storedChat: StoredChatState = noChat;
    if (storedChats) {
      if (appData === undefined) {
        const read = await replay.fetchFile(context, "app-data.json");
        appData = read.ok ? read.json : undefined;
      }
      const ident = userIdentification(appData);
      if (ident === "apty-id") {
        storedChat = "apty-id";
      } else {
        const user = await page
          .userValue(ident.source, ident.key)
          .catch(() => undefined);
        if (!user || !PATH_SAFE.test(user)) {
          storedChat = "no-user-value";
        } else {
          const list = await replay.fetchFile(
            context,
            "users/{userId}/widget-chat/chat-list.json",
            { userId: user },
          );
          record(list);
          const chatId = list.ok ? newestChatId(list.json) : undefined;
          if (chatId) {
            const chat = await replay.fetchFile(
              context,
              "users/{userId}/widget-chat/{chatId}.json",
              { userId: user, chatId },
            );
            record(chat);
            if (chat.ok) storedChat = "read";
          }
        }
      }
    }
    return {
      list: { ok: true, resources },
      bodies,
      probe,
      storedChat,
      context,
    };
  }

  const loaded = () => {
    loading ??= load();
    return loading;
  };

  return {
    async listResources() {
      return (await loaded()).list;
    },
    async getResourceBody(requestId) {
      return (
        (await loaded()).bodies.get(requestId) ?? {
          found: false,
          reason: "none",
        }
      );
    },
    async probe() {
      return (await loaded()).probe;
    },
    async storedChat() {
      return (await loaded()).storedChat;
    },
    async version() {
      return (await loaded()).context?.version;
    },
    async fetchForApplication(ids, file) {
      const { context } = await loaded();
      return context
        ? replay.fetchFile({ ...context, ...ids }, file, {}, { fresh: false })
        : undefined;
    },
  };
}
