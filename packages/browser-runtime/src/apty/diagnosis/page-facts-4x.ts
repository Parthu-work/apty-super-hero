/**
 * What the 4.x check groups read from the customer's page (SE flow WP9),
 * and the player's own readings of those values. Every field is optional:
 * a value the page did not give leaves its row "?". Paths are under
 * apty-assist `player3.0/src/` at `bbb4cbc`.
 */

import { type Change4x, clientRelease4x, type rules } from "@apty/agent-core";
import type {
  FrameRead4x,
  IgnoreChain4x,
} from "../probes/frame-elements-4x.js";
import type { SegmentDataKeys, SnippetAttributes } from "../probes/page-4x.js";
import type { CspAllows, PageCsp } from "../probes/page-csp.js";
import type { PlayerOnPage } from "../probes/page-players.js";
import type { ScriptLookups } from "../probes/script-lookups.js";
import type { ShadowRead4x } from "../probes/shadow-4x.js";
import type { WorldReads } from "../probes/world-reads.js";
import { isRec, type Rec, records, text } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";

/** The page's answer for one step's element, decided by the selector probe. */
export type ElementOnPage = "present" | "not_visible" | "absent" | "unknown";

export interface PageFacts4x {
  /** `window.top.location.href`, which every 4.x URL rule tests. */
  url?: string;
  /** SPA4-01: the parts of the address that changed since the page loaded; absent when not read. */
  routeMoved?: readonly ("path" | "search" | "hash")[];
  mode?: "extension" | "injected";
  /** `document.getElementsByTagName(baseTag)[0]` exists for app-data's baseTag. */
  baseTagPresent?: boolean;
  /** chrome.storage `IS_APTY_ONE_X`, which only the Client can read. */
  oneX?: boolean;
  /** `localStorage['apty_player_local_storage_locale']`. */
  storedLocale?: string | null;
  /** A4-08: the ids in sessionStorage `apty-user-session-data`.announcements, or "unknown". */
  dismissedAnnouncements?: readonly string[] | "unknown";
  /** G4-05: the reader's language as the SE named it (a code, alias or name). */
  language?: string;
  /** `<html lang>` and the browser's language. */
  htmlLang?: string;
  browserLanguage?: string;
  /** Raw `localStorage['apty_player_local_storage_persistent_fractions']`. */
  persistentFractions?: string | null;
  /** Raw `sessionStorage['apty_player_session_storage_persistent_fractions']`. */
  sessionFractions?: string | null;
  /** The segment metadata a 4.x segment condition reads, by key. */
  metadata?: (key: string) => rules.Resolved;
  /** Each step's element as the probe found it, by step ID. */
  elements?: Record<string, ElementOnPage>;
  /** ADM4-03: each found step element's ignore chain on the top page, by step ID. */
  chains?: Record<string, IgnoreChain4x>;
  /** The same lookups in each child frame; absent when the frames were not read. */
  frames?: readonly FrameRead4x[];
  /** F4-89/F4-90: the top page's shadow-root reads, by step ID; absent when not read. */
  shadow?: Record<string, ShadowRead4x>;
  /** D-01 / SCR-13 inputs, as `Page4xRead` holds them. */
  playerRoot?: "none" | "rendered" | "isolated";
  windowVarJs?: boolean;
  cspBlocksEval?: boolean;
  /** What the page CSP allows (SCR-12); empty when no policy is known. */
  cspAllows?: CspAllows;
  /** The page's CSP policies (LD4-CSP-01); absent when none was read. */
  csp?: PageCsp;
  /** SCR-11: the injected player's segment-script result keys. */
  segmentData?: SegmentDataKeys;
  /** SCR-08: each script element lookup, counted on the top frame. */
  lookups?: ScriptLookups;
  /** SCR-09: each window path, storage key and segment variable's presence. */
  worldReads?: WorldReads;
  /** D-18: the page's browser is Firefox. */
  firefox?: boolean;
  /** D-20: whether the Client's config says self-hosted; absent when it was not read. */
  selfHosted?: boolean;
  /** ADM4-01: the page's cross-origin frames, origin and path; absent when not read. */
  frameUrls?: string[];
  /** DV4-01: the elements of the top page the player itself marked (`tooltip-<id>`, `step-<id>`). */
  markers?: readonly string[];
  /** COEX4-01: the players on the page. */
  players?: readonly PlayerOnPage[];
  /** ADM4-02: the app-urls the page's config carries (config.json or data-app-urls), matched before app-urls.json (main.bootstrap.ts:276-285). */
  embeddedAppUrls?: unknown;
  /** The embedded list was longer than the reader keeps. */
  embeddedAppUrlsCut?: true;
  /** D-24, D-25: the injected snippet's raw attributes. */
  snippet?: SnippetAttributes;
  /** D-23: `localStorage.apty_config.validTill`; null when there is none. */
  configValidTill?: string | null;
  /** F4-92: the named or start step's element, missing at the first look, looked for again. */
  stepWatch?: StepWatch4x;
}

/**
 * The 4.x Client version running here: the injected script's
 * `data-client-version`, else the release the case read (the installed
 * Client's own version, or the one the SE gave).
 */
export const clientVersionOf4x = (
  evidence: Pick<ClientEvidence, "playerRelease">,
  page: Pick<PageFacts4x, "snippet">,
): string | undefined =>
  clientRelease4x(page.snippet?.clientVersion) ??
  clientRelease4x(evidence.playerRelease);

/** Follows "depends on the Client version" when `changedIn4x` could not say: not read, or a release no branch shows yet. */
export const unknownRelease4x = (release: string | undefined): string =>
  release
    ? `, and this page runs ${release}, which was not checked for this`
    : ", which is not known";

/** An injected page carries its own version; only an installed Client's can still be read, with the permission. */
export const asksClient = (
  change: Change4x,
  release: string | undefined,
  mode: PageFacts4x["mode"],
) =>
  change === "unknown" && !release && mode !== "injected"
    ? { needsClientVersion: true }
    : {};

export interface StepWatch4x {
  stepId: string;
  watchedMs: number;
  /** The player's wait for this step. */
  waitMs: number;
  foundAfterMs?: number;
  /** When a look could not be read and the watch ended. */
  unreadAfterMs?: number;
}

/** The auto-trigger history the player reads (F4-67): host localStorage only, never the user file. */
export interface AutoTriggerHistory {
  userId?: string;
  /** `autoTriggerData.flows[flowId][stepId]` = the last trigger time (ms). */
  flows: Record<string, Record<string, number>>;
}

const parse = (raw: string | null | undefined): unknown => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
};

const fraction = (root: unknown, path: string): unknown =>
  records(isRec(root) ? root.fractions : undefined).find((f) => f.path === path)
    ?.state;

/**
 * `storage.effects.ts:336-340` loads the fractions; the user's record is
 * `userDetailsState.userPreferences[userId].toolsCompletionProgress`
 * (`user-identification.helpers.ts:75-96`), and the current user is
 * `userDetailsState.userData.id`. `undefined` when the value is unreadable.
 */
export function autoTriggerHistory(
  raw: string | null | undefined,
): AutoTriggerHistory | undefined {
  if (raw === null) return { flows: {} };
  const root = parse(raw);
  if (!isRec(root)) return undefined;
  const userData = fraction(root, "userDetailsState.userData");
  const userId = isRec(userData) ? text(userData.id) : undefined;
  const prefs = fraction(root, "userDetailsState.userPreferences");
  const flows: Record<string, Record<string, number>> = {};
  const users = isRec(prefs)
    ? userId
      ? [prefs[userId]]
      : Object.values(prefs)
    : [];
  for (const user of users) {
    const data = isRec(user)
      ? ((user.toolsCompletionProgress as Rec | undefined)?.autoTriggerData as
          | Rec
          | undefined)
      : undefined;
    const byFlow = isRec(data?.flows) ? data.flows : {};
    for (const [flowId, steps] of Object.entries(byFlow)) {
      if (!isRec(steps)) continue;
      for (const [stepId, time] of Object.entries(steps)) {
        if (typeof time === "number" && time > 0) {
          flows[flowId] = { ...(flows[flowId] ?? {}), [stepId]: time };
        }
      }
    }
  }
  return { ...(userId ? { userId } : {}), flows };
}

/** The run a reload resumes (`storage.effects.ts:41-72`): the session fractions' play-flow state. */
export function resumedRun(
  raw: string | null | undefined,
): { flowId?: string; stepId?: string } | undefined {
  if (raw === null) return {};
  const root = parse(raw);
  if (!isRec(root)) return undefined;
  const id = (path: string) => {
    const v = fraction(root, path);
    return typeof v === "number" || typeof v === "string"
      ? String(v)
      : undefined;
  };
  const flowId = id("playFlowState.currentFlowId");
  const stepId = id("playFlowState.currentStepId");
  return { ...(flowId ? { flowId } : {}), ...(stepId ? { stepId } : {}) };
}

const SHORTID = /^[0-9A-Za-z_-]{6,}$/;

/** `shortid.isValid` (@letznav/shortid 2.2.13, the default alphabet): six or more of `0-9A-Za-z_-`. @internal */
export const shortidValid = (id: string | undefined): boolean =>
  !!id && SHORTID.test(id);

export interface Permalink4x {
  /** `WF-<shortid>`, matched on a flow's `externalUniqueId`. */
  flowExternalId?: string;
  stepExternalId?: string;
  /** The reference was there but the player rejects it (setPermalinkError). */
  invalid?: string;
  kind?: string;
}

const safeDecode = (s: string) => {
  try {
    return decodeURI(decodeURI(s));
  } catch {
    return s;
  }
};

/**
 * `getPermalinkFromURL` (`url-helpers.ts:16-36`): only the last `?` part is
 * read, and the first parameter whose key contains `aptyref` or
 * `letznavref`; then `permalinks.effects.ts:41-60` splits it on `-`, needs
 * part 1 to be a valid shortid, and keeps the whole value as the step's
 * external ID when there is a third part.
 */
export function permalinkOf(url: string | undefined): Permalink4x | undefined {
  if (!url) return undefined;
  const decoded = safeDecode(url);
  const last = decoded.split("?").pop() ?? "";
  let value: string | undefined;
  for (const param of last.split("&")) {
    const [key = "", v] = param.split("=");
    if (key.includes("aptyref") || key.includes("letznavref")) {
      value = v;
      break;
    }
  }
  if (!value) return undefined;
  const parts = value.includes("-") ? value.split("-") : undefined;
  if (!parts || !shortidValid(parts[1])) return { invalid: value };
  if (parts[0] !== "WF") return { kind: parts[0] };
  return {
    kind: "WF",
    flowExternalId: `${parts[0]}-${parts[1]}`,
    ...(parts[2] ? { stepExternalId: value } : {}),
  };
}

export interface Locale4x {
  id: string;
  code?: string;
  /** How the player chose it (G4-04's order). */
  by: "stored" | "playerDefault" | "language" | "default" | "first";
}

/**
 * `detectLocaleExistence` (`locales.effects.ts:97-144`): the stored player
 * locale, then app-data's `playerDefaultLocaleId`, then the page's language
 * (Workday's, `<html lang>`, or the browser's; exact code or alias, then
 * the part before `-`), then the locale marked default, then the first.
 * `undefined` when the page's values that would decide it are unknown.
 */
export function pickLocale4x(
  langs: unknown,
  appData: unknown,
  page: PageFacts4x,
): Locale4x | undefined {
  const locales = records(langs);
  const pick = (
    l: Rec | undefined,
    by: Locale4x["by"],
  ): Locale4x | undefined =>
    l
      ? {
          id: String(l.id),
          ...(text(l.code) ? { code: l.code as string } : {}),
          by,
        }
      : undefined;
  if (page.storedLocale === undefined) return undefined;
  if (page.storedLocale) {
    const stored = locales.find((l) => String(l.id) === page.storedLocale);
    if (stored) return pick(stored, "stored");
  }
  const defaultId = isRec(appData) ? appData.playerDefaultLocaleId : undefined;
  const byDefault = locales.find(
    (l) => defaultId != null && String(l.id) === String(defaultId),
  );
  if (byDefault) return pick(byDefault, "playerDefault");
  if (page.htmlLang === undefined && page.browserLanguage === undefined) {
    return undefined;
  }
  const code = page.htmlLang || page.browserLanguage;
  if (code) {
    const matches = (c: string) => (l: Rec) =>
      l.code === c || (Array.isArray(l.aliasCodes) && l.aliasCodes.includes(c));
    const exact = locales.find(matches(code));
    if (exact) return pick(exact, "language");
    if (code.length > 2) {
      const prefix = locales.find(matches(code.split("-")[0] ?? ""));
      if (prefix) return pick(prefix, "language");
    }
  }
  return (
    pick(
      locales.find((l) => l.default),
      "default",
    ) ?? pick(locales[0], "first")
  );
}
