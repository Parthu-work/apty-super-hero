/**
 * How a tenant's or a page's regular expression came out when the Agent ran
 * it where it cannot freeze the Agent (a worker with a time limit per match):
 * `invalid` is a pattern the player's `new RegExp()` throws on; `timeout`
 * took too long; `unavailable` means no worker could run here.
 */
export type RegexOutcome =
  | "match"
  | "no_match"
  | "invalid"
  | "timeout"
  | "unavailable";

/** A lookup of outcomes the caller ran beforehand, keyed by pattern, for one input. */
export type RegexOutcomes = (pattern: string) => RegexOutcome | undefined;
