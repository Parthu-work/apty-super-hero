/**
 * What the player keeps of each content file it read (SE flow WP4): the
 * items it drops, a file it reads as empty, a part that falls back to its
 * defaults. Marked on the loaded files so every check sees the same.
 */
import { mirrorFile } from "@apty/agent-core";
import { playerVersionOf } from "./pack-kit.js";
import type { ClientEvidence, LoadedFile } from "./types.js";

function marked(file: LoadedFile, version: "4.x" | "5.x"): LoadedFile {
  if (
    (file.status !== "ok" && file.status !== "empty") ||
    file.json === undefined
  ) {
    return file;
  }
  const outcome = mirrorFile(version, file.name, file.json);
  if (!outcome) return file;
  return {
    ...file,
    ...(outcome.dropped.length > 0 ? { dropped: outcome.dropped } : {}),
    ...(outcome.wholeFileRejected
      ? { wholeFileRejected: outcome.wholeFileRejected }
      : {}),
    ...(outcome.defaulted ? { defaulted: outcome.defaulted } : {}),
  };
}

export function withSchemaDrops(evidence: ClientEvidence): ClientEvidence {
  const version = playerVersionOf(evidence);
  if (version === "unknown") return evidence;
  return {
    ...evidence,
    files: Object.fromEntries(
      Object.entries(evidence.files).map(([name, file]) => [
        name,
        marked(file, version),
      ]),
    ),
  };
}
