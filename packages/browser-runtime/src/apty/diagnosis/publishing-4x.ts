/**
 * The 4.x `publishingSystem` flag as the rows may use it. The player reads
 * feature-flag.json through `getWithDefault` (apty-assist `player3.0/src/`
 * `main.bootstrap.ts:75-86,365-376` at `bbb4cbc`), which merges any JSON
 * body over `AllFeatureFlags` and falls back to them on any error;
 * `publishingSystem` defaults to off (`feature-flag.types.ts:100-103`).
 * So how the Agent's read failed decides what the rows may say (owner,
 * push 3d Q1): a failure the player gets too means the defaults, publishing
 * off; one that may be temporary or the Agent's own leaves the flag unknown,
 * and a row whose meaning depends on it is computed as with publishing on
 * and then left open, never a definite result.
 */
import type { Finding } from "./check-group.js";
import { fileOf } from "./pack-kit.js";
import type { ClientEvidence, LoadedFile } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

export type Publishing4x = "on" | "off" | "unknown";

/**
 * read: the file's flags; defaults: the player got the same failure from the
 * same public URL (HTTP 4xx, the host's not-found body, no JSON or an empty
 * list); unread: a network error, timeout, HTTP 5xx, the Agent's size limit,
 * or no answer seen.
 */
export type FlagsRead4x = "read" | "defaults" | "unread";

export function flagsRead4x(file: LoadedFile): FlagsRead4x {
  if (file.status === "ok") return "read";
  if (
    file.status === "unparsable" ||
    file.status === "empty" ||
    (file.status === "failed" && file.notJson)
  ) {
    return "defaults";
  }
  const status = file.httpStatus ?? 0;
  return file.status === "http_error" && status >= 400 && status < 500
    ? "defaults"
    : "unread";
}

export function publishing4x(evidence: ClientEvidence): Publishing4x {
  const flags = fileOf(evidence, "feature-flag.json");
  const read = flagsRead4x(flags);
  if (read === "defaults") return "off";
  if (read === "unread") return "unknown";
  return flagOn(flags.json, "publishingSystem") ? "on" : "off";
}

export const flagsUnread4x = (file: string) =>
  `The feature flags could not be read, so whether the player uses ${file} or the Assist server isn't known.`;

/**
 * With publishing off the player still loads flow.json at start
 * (`flows.effects.ts:732-741`, put from `resolver.effects.ts:130`) but
 * reloads its flows from the Assist server after a language change
 * (`resolver.effects.ts:185-203`), owner push 3d Q2.
 */
export const flowsFromServer4x = (what: string) =>
  `With publishing off, the 4.x player loads flow.json at start but reloads its flows from the Assist server after a language change; the Agent never calls that server, so whether ${what} is published there is NOT VERIFIED.`;

/**
 * `flows.effects.ts:165-171`: with publishing off, getFLowSteps takes the
 * steps from the Assist server on every play and never reads the steps file,
 * so the file is no possible cause (owner, push 3e).
 */
export const stepsFromServer4x = (file: string) =>
  `Not used: with publishing off the 4.x player gets the steps from the Assist server (flows.effects.ts:165-171), so ${file} doesn't affect this flow.`;

/**
 * With the flags unread, a ✗ or an existing candidate is an open candidate
 * and a ✓ is open; each says why. Info and plain open rows are unchanged.
 */
export function openUnlessFlagsRead(
  findings: readonly Finding[],
  publishing: Publishing4x,
  file: string,
): Finding[] {
  if (publishing !== "unknown") return [...findings];
  return findings.map((f) => {
    const open = f.status === "pass";
    if (!open && f.status !== "fail" && !f.candidate) return f;
    return {
      ...f,
      status: "unknown",
      ...(open ? {} : { candidate: true }),
      reason: [flagsUnread4x(file), f.reason].filter(Boolean).join(" "),
    };
  });
}
