/**
 * What every check pack shares: reading the loader's files, naming a file
 * that could not be read, telling a 4.x tenant from a 5.x one, and building
 * a gate result.
 */
import { withLocalOnly } from "@apty/agent-core";
import { redactText } from "../../runtime/redaction-mode.js";
import { nameScore } from "./closest-names.js";
import type {
  ClientEvidence,
  DiagnosisResult,
  FileStatus,
  GateId,
  GateReason,
  GateResult,
  GateStatus,
  LoadedFile,
  NextCheck,
  Params,
  RuleId,
} from "./types.js";

export type Rec = Record<string, unknown>;

export const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const URL_IN_TEXT = /\bhttps?:\/\/[^\s)"']+/g;
const MAX_ERROR_CHARS = 160;

/**
 * A failed call's error text as a card or a transcript may quote it:
 * redacted in the current mode, with no URL, a few words at most.
 */
export function quotedErrorText(text: string): string {
  const shown = redactText(text).replace(URL_IN_TEXT, "[url]");
  return shown.length > MAX_ERROR_CHARS
    ? `${shown.slice(0, MAX_ERROR_CHARS)}…`
    : shown;
}

export const records = (value: unknown): Rec[] =>
  Array.isArray(value)
    ? value.filter((x): x is Rec => typeof x === "object" && x !== null)
    : [];

export const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/** A published value as an answer names it, also when the file does not give it. */
export const given = (value: unknown): string =>
  value === undefined || value === null || value === ""
    ? "(not set)"
    : String(value);

export const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((x) =>
        typeof x === "string"
          ? [x]
          : typeof x === "object" && x !== null && text((x as Rec).id)
            ? [(x as Rec).id as string]
            : [],
      )
    : [];

export const short = (id: string) => id.slice(0, 8);

/** The names an item shows, from its own `name` and each locale's `name`. */
export function namesOf(item: Rec): string[] {
  const own = text(item.name);
  const localized = records(item.locales).flatMap((l) => {
    const name = text(l.name);
    return name ? [name] : [];
  });
  return [...new Set([...(own ? [own] : []), ...localized])];
}

export const labelOf = (item: Rec) => namesOf(item)[0] ?? "(unnamed)";

/** The items a name or sourceId names: by id, then by exact name, then by a name that contains it. */
export function resolveItems(items: Rec[], query: string): Rec[] {
  const wanted = query.trim().toLowerCase();
  const byId = items.filter(
    (i) => text(i.sourceId) === query.trim() || text(i.id) === query.trim(),
  );
  if (byId.length > 0) return byId;
  const exact = items.filter((i) =>
    namesOf(i).some((n) => n.trim().toLowerCase() === wanted),
  );
  if (exact.length > 0) return exact;
  return items.filter((i) =>
    namesOf(i).some((n) => n.toLowerCase().includes(wanted)),
  );
}

/** How near a mistyped name is to the one checked, for the card to say so. */
const NEAREST = 0.6;

/** Says so when the item checked was found by a name that only contains `typed`, or is the nearest to it. */
export function withNamedAs(
  result: DiagnosisResult,
  typed: string | undefined,
  onlyOne?: string,
): DiagnosisResult {
  if (onlyOne) return { ...result, onlyOne };
  const name = result.subject.name;
  const wanted = typed?.trim();
  if (!wanted || !name || result.namedAs) return result;
  const lower = wanted.toLowerCase();
  const own = name.trim().toLowerCase();
  if (own === lower) return result;
  if (own.includes(lower)) {
    return { ...result, namedAs: { typed: wanted, name } };
  }
  return nameScore(wanted, name) >= NEAREST
    ? { ...result, namedAs: { typed: wanted, name, nearest: true } }
    : result;
}

/** A file the Client read: an empty list is read too, and has no rows. */
export const isRead = (file: LoadedFile): boolean =>
  file.status === "ok" || file.status === "empty";

export function fileOf(evidence: ClientEvidence, name: string): LoadedFile {
  return evidence.files[name] ?? { name, status: "not_observed" };
}

export function jsonOf(evidence: ClientEvidence, name: string): unknown {
  const file = fileOf(evidence, name);
  return file.status === "ok" ? file.json : undefined;
}

/**
 * A file's JSON with its screen tokens as published (owner Q2), for a check
 * that compares them on the device; no row or model gets a value from it.
 */
export function localJsonOf(file: LoadedFile): unknown {
  return file.localOnly ? withLocalOnly(file.json, file.localOnly) : file.json;
}

export function makeGate(
  cardPageId: string,
  id: GateId,
  status: GateStatus,
  ruleId: RuleId,
  reason: GateReason,
  detail: string,
  params: Params = {},
  evidence: string[] = [],
): GateResult {
  return { id, status, ruleId, reason, params, detail, evidence, cardPageId };
}

export const FILE_PROBLEMS: Record<
  Exclude<FileStatus, "ok">,
  { reason: GateReason; nextCheck: NextCheck; text: (f: LoadedFile) => string }
> = {
  not_observed: {
    reason: "notObserved",
    nextCheck: "reload",
    text: (f) => `The Apty Client did not report loading ${f.name}.`,
  },
  empty: {
    reason: "emptyList",
    nextCheck: "readStatus",
    text: (f) =>
      `${f.name} loaded (HTTP ${f.httpStatus}) but is an empty list.`,
  },
  http_error: {
    reason: "httpError",
    nextCheck: "fixRequest",
    text: (f) => `${f.name} failed to load (HTTP ${f.httpStatus}).`,
  },
  failed: {
    reason: "requestFailed",
    nextCheck: "fixRequest",
    text: (f) =>
      `The request for ${f.name} failed${f.detail ? ` (${f.detail})` : ""}.`,
  },
  pending: {
    reason: "pending",
    nextCheck: "waitForLoad",
    text: (f) => `${f.name} was still loading.`,
  },
  body_denied: {
    reason: "denied",
    nextCheck: "denyList",
    text: (f) =>
      `${f.name} matches the body deny list entry "${f.detail}", so it was not read.`,
  },
  body_unavailable: {
    reason: "bodyUnavailable",
    nextCheck: "bodyLimit",
    text: (f) =>
      `The Apty Client has no body for ${f.name}${f.detail ? ` (${f.detail})` : ""}.`,
  },
  too_large_to_redact: {
    reason: "bodyUnavailable",
    nextCheck: "bodyLimit",
    text: (f) =>
      `${f.name} is too large to redact, so it was not read.${f.detail ? ` ${f.detail}` : ""}`,
  },
  not_read: {
    reason: "notRead",
    nextCheck: "fileNotRead",
    text: (f) => `${f.name} was not read.${f.detail ? ` ${f.detail}` : ""}`,
  },
  unparsable: {
    reason: "unparsable",
    nextCheck: "openResponse",
    text: (f) => `${f.name} is not valid JSON.`,
  },
};

/** The content host has no such file: it was never published. */
export const notThere = (file: LoadedFile): boolean =>
  file.status === "http_error" && file.httpStatus === 404;

/**
 * Whether a list file says what is published. A list that was never
 * published is an empty one to both players (apty-dap @7136bd44
 * `libs/shared/cdn-api/src/cdn-reader-api.ts:50-73`; apty-assist @bbb4cbc
 * `player3.0/src/api/http.ts:251-290`, `api/backend.ts:300-356`).
 */
export const listKnown = (file: LoadedFile): boolean =>
  file.status === "ok" || file.status === "empty" || notThere(file);

/** How a list file with nothing in it reads in an answer. */
export const emptyAs = (file: LoadedFile): string =>
  notThere(file) ? "was never published (404)" : "is an empty list";

/** A private bucket answers a missing key with 403, not the 4.x host's not-found page. */
export const forbiddenNote4x = (file: LoadedFile): string =>
  file.status === "http_error" && file.httpStatus === 403
    ? ` A 403 may also mean ${file.name} was never published: a private bucket answers a missing file with 403.`
    : "";

export function fileParams(file: LoadedFile): Params {
  return {
    file: file.name,
    ...(file.httpStatus !== undefined ? { httpStatus: file.httpStatus } : {}),
    ...(file.detail ? { detail: file.detail } : {}),
  };
}

/**
 * The files only one player reads. Both players read `app-urls.json` and
 * `app-data.json` (apty-dap's player CDN service, `cdn.service.ts`; for
 * 4.x, apty-assist `player3.0/src/shared/helpers/cdn-helpers.ts` as
 * FIXES.md K14 describes it, not yet checked against its code), so they
 * tell nothing. The 5.x player reads `workflow.json`, `segment.json` and
 * `rule.json` and a `workflow-<uuid>.json` per workflow; per FIXES.md K14
 * the 4.x player reads `flow.json`, `segments.json`, `rules.json`,
 * `feature-flag.json` and a `flow-<id>.json` per flow. `config.json` is read by the 4.x Studio from its own
 * extension, never in a tenant's calls, so it is not a marker.
 */
const FIVE_X_MARKERS = new Set(["workflow.json", "segment.json", "rule.json"]);
const FOUR_X_MARKERS = new Set([
  "flow.json",
  "segments.json",
  "rules.json",
  "feature-flag.json",
]);
const FOUR_X_FLOW_FILE = /^flow-[\w-]+\.json$/;

const isFiveX = (name: string) => FIVE_X_MARKERS.has(name);
const isFourX = (name: string) =>
  FOUR_X_MARKERS.has(name) || FOUR_X_FLOW_FILE.test(name);

/** Which player asks for files with these names; unknown for files of both, or of neither. */
export function playerVersionOfFiles(
  names: readonly string[],
): "5.x" | "4.x" | "unknown" {
  const five = names.some(isFiveX);
  if (five === names.some(isFourX)) return "unknown";
  return five ? "5.x" : "4.x";
}

/**
 * Which player the files are from, when they tell: `unknown` when only
 * shared files, or files of both players, were observed. It decides whether
 * the regex URL flags can be on at all: the 5.x player's `getFeatureFlags()`
 * only ever returns `DEFAULT_FEATURE_FLAGS`, where `urlRegex` and
 * `regExpUrl` are off, and nothing fetches a tenant's values (apty-dap
 * `cdn-api/src/types/feature-flags.ts` and `player/.../cdn/cdn.service.ts:955-957`,
 * Appendix A1 and A2 of the Ask Dapty brief); the 4.x player fetches them
 * per tenant (apty-assist `feature-flag.effects.ts`, A4). Files read from
 * the content CDN are always 5.x: only the 5.x Client is found that way,
 * unless they were replayed for a context pinned with its version.
 */
export function playerVersionOf(
  evidence: ClientEvidence,
): "5.x" | "4.x" | "unknown" {
  if (evidence.fromCdn) return evidence.replayVersion ?? "5.x";
  const byFiles = playerVersionOfFiles(evidence.observedNames);
  return byFiles === "unknown" ? (evidence.pageVersion ?? "unknown") : byFiles;
}

export function looks4x(evidence: ClientEvidence): boolean {
  return playerVersionOf(evidence) === "4.x";
}

/**
 * Connection failures of the Agent's own read of Apty's files (SE flow
 * WP3), as opposed to the Apty Client's: with the Client record off, the
 * Agent never contacts the Client, so a failure names the page or the host.
 */
export const OWN_READ_FAILURES: ReadonlySet<string> = new Set([
  "no_tab",
  "no_apty_on_page",
  "page_restricted",
  "page_blocked",
  "page_error",
  "page_unreadable",
  "content_host_not_allowed",
  "apty_files_unread",
]);

/**
 * The data gate's reason and text for a failed connection, and the next
 * check: the Agent's own read failing never asks to fix the Client.
 */
export function connectionProblem(connection: {
  failure: string;
  message: string;
}): {
  reason: "clientUnreachable" | "aptyDataUnread";
  detail: string;
  next: NextCheck;
} {
  return OWN_READ_FAILURES.has(connection.failure)
    ? {
        reason: "aptyDataUnread",
        detail: `Could not read Apty's data: ${connection.message}`,
        next: "fixOwnRead",
      }
    : {
        reason: "clientUnreachable",
        detail: `Could not reach the Apty Client: ${connection.message}`,
        next: "fixConnection",
      };
}

/** A 4.x tag's name in the page's language; in any language while that is not known. */
export function tagNameIn(
  tag: Rec,
  locale: string | undefined,
): string | undefined {
  if (!isRec(tag.name)) return text(tag.name);
  return locale
    ? text(tag.name[locale])
    : Object.values(tag.name).map(text).find(Boolean);
}
