/**
 * Whether the Agent's verdicts were right, as the SE marks them: counters
 * only. A counter's key holds a rule's id, a status, and three version
 * numbers, each taken from a closed list or a number pattern, so no text
 * from a page, a file or a person can enter one. Kept on this device; the
 * SE copies the report by hand.
 */
import { RULE_LABELS } from "./rule-labels.js";
import { HANDOFF_IDS } from "./scope.js";

export type VerdictVote = "up" | "down";

const STATUSES = [
  "issue",
  "candidate",
  "no_cause",
  "no_data",
  "not_checked",
  "not_in_version",
  "handoff",
] as const;
type VerdictStatus = (typeof STATUSES)[number];

/** The id of an answer that names no rule. */
export const NO_RULE = "NONE";

export interface VerdictKey {
  /** A rule's id, a hand-off's id, or `NO_RULE`. */
  id: string;
  status: VerdictStatus;
  aptyMajor: "4.x" | "5.x" | "unknown";
  agentVersion: string;
  clientVersion: string;
}

export interface VerdictCount extends VerdictKey {
  /** The day of the votes (UTC), for expiry. */
  day: string;
  up: number;
  down: number;
}

/** What a verdict answered, as the caller read it; anything unexpected becomes "unknown" or is refused. */
export interface VerdictFacts {
  id: unknown;
  status: unknown;
  aptyMajor?: unknown;
  agentVersion?: unknown;
  clientVersion?: unknown;
}

const IDS: ReadonlySet<unknown> = new Set([
  ...Object.keys(RULE_LABELS),
  ...HANDOFF_IDS,
  NO_RULE,
]);
const VERSION = /^\d{1,4}(?:\.\d{1,4}){1,3}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 5000;

const versionOf = (value: unknown) =>
  typeof value === "string" && VERSION.test(value) ? value : "unknown";

/** The counter's key, or undefined when the id or status is not one the Agent has. */
export function verdictKey(facts: VerdictFacts): VerdictKey | undefined {
  const status = STATUSES.find((s) => s === facts.status);
  if (!status || !IDS.has(facts.id)) return undefined;
  return {
    id: facts.id as string,
    status,
    aptyMajor:
      facts.aptyMajor === "4.x" || facts.aptyMajor === "5.x"
        ? facts.aptyMajor
        : "unknown",
    agentVersion: versionOf(facts.agentVersion),
    clientVersion: versionOf(facts.clientVersion),
  };
}

const keyText = (c: VerdictKey) =>
  [c.id, c.status, c.aptyMajor, c.agentVersion, c.clientVersion].join("|");

const countOf = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : 0;

/** The stored counters, read field by field: what is not a counter is dropped. */
export function parseVerdictCounts(raw: unknown): VerdictCount[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_ROWS).flatMap((row: unknown) => {
    if (row === null || typeof row !== "object") return [];
    const entry = row as Record<string, unknown>;
    const key = verdictKey(entry as unknown as VerdictFacts);
    const up = countOf(entry.up);
    const down = countOf(entry.down);
    if (!key || up + down === 0) return [];
    if (typeof entry.day !== "string" || !DAY.test(entry.day)) return [];
    return [{ ...key, day: entry.day, up, down }];
  });
}

const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/** The counters of the last `days` days; older ones are gone. */
export function keptVerdictCounts(
  counts: readonly VerdictCount[],
  now: Date,
  days: number,
): VerdictCount[] {
  const oldest = dayOf(new Date(now.getTime() - days * 86_400_000));
  return counts.filter((c) => c.day > oldest && c.day <= dayOf(now));
}

/** The counters with one more vote on each key. */
export function withVote(
  counts: readonly VerdictCount[],
  keys: readonly VerdictKey[],
  vote: VerdictVote,
  now: Date,
): VerdictCount[] {
  const day = dayOf(now);
  return keys.reduce<VerdictCount[]>(
    (all, key) => {
      const at = all.findIndex(
        (c) => c.day === day && keyText(c) === keyText(key),
      );
      const known = all[at];
      return known
        ? all.with(at, { ...known, [vote]: known[vote] + 1 })
        : [...all, { ...key, day, up: 0, down: 0, [vote]: 1 }];
    },
    [...counts],
  );
}

const REPORT_HEAD = [
  "id",
  "status",
  "apty",
  "client",
  "agent",
  "right",
  "wrong",
].join("\t");

/** The counters as a table to paste, one line per key over all days, most often wrong first. */
export function verdictReport(counts: readonly VerdictCount[]): string {
  const totals = new Map<string, VerdictCount>();
  for (const c of counts) {
    const known = totals.get(keyText(c));
    totals.set(
      keyText(c),
      known ? { ...known, up: known.up + c.up, down: known.down + c.down } : c,
    );
  }
  const rows = [...totals.values()].sort(
    (a, b) =>
      b.down - a.down || b.up - a.up || keyText(a).localeCompare(keyText(b)),
  );
  return [
    REPORT_HEAD,
    ...rows.map((c) =>
      [
        c.id,
        c.status,
        c.aptyMajor,
        c.clientVersion,
        c.agentVersion,
        c.up,
        c.down,
      ].join("\t"),
    ),
  ].join("\n");
}

/** One wrong verdict, to paste into a report: the same fields, no count. */
export function wrongVerdictReport(keys: readonly VerdictKey[]): string {
  const [first] = keys;
  if (!first) return "";
  return [
    "Wrong verdict",
    ...keys.map((k) => `${k.id} (${k.status})`),
    `Apty ${first.aptyMajor}, Client ${first.clientVersion}, Agent ${first.agentVersion}`,
  ].join("\n");
}
