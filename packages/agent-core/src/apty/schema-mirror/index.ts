import type { AptyVersion } from "../content-source.js";
import { type Mirror4xOptions, mirror4x } from "./v4.js";
import { type MirrorOutcome, mirror5x } from "./v5.js";

export type { Fault } from "./checks.js";
export type { Mirror4xOptions } from "./v4.js";
export type { ItemDrop, MirrorOutcome } from "./v5.js";

/**
 * What the player of `version` keeps of a content file it read: the items
 * it drops, a whole file it reads as empty, or a part that falls back to
 * its defaults. Undefined for a file whose parse is not mirrored.
 */
export function mirrorFile(
  version: AptyVersion,
  file: string,
  json: unknown,
  options: Mirror4xOptions = {},
): MirrorOutcome | undefined {
  return version === "5.x"
    ? mirror5x(file, json)
    : mirror4x(file, json, options);
}
