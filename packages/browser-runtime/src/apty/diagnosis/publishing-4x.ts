/**
 * The 4.x `publishingSystem` flag as the rows may use it. An unread
 * feature-flag.json is no evidence either way (owner, push 3d), so a row
 * whose meaning depends on the flag is computed as with publishing on and
 * then left open, never a definite result.
 */
import type { Finding } from "./check-group.js";
import { fileOf } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

export type Publishing4x = "on" | "off" | "unknown";

export function publishing4x(evidence: ClientEvidence): Publishing4x {
  const flags = fileOf(evidence, "feature-flag.json");
  if (flags.status !== "ok") return "unknown";
  return flagOn(flags.json, "publishingSystem") ? "on" : "off";
}

export const flagsUnread4x = (file: string) =>
  `The feature flags could not be read, so whether the player uses ${file} or the Assist server isn't known.`;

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
