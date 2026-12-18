/**
 * 4.x segments (apty-assist `player3.0/src/shared/helpers/segments.helpers.ts:11-37`,
 * `segment-executor.helpers.ts:130-179@bbb4cbc`): a segment is active when
 * one group of its conditions all hold (OR of ANDs); a condition reads its
 * key from the player's metadata and compares the joined values. A key
 * that is absent makes the condition false, whatever the relation.
 */
import type { Resolved, Tri } from "./types.js";

export interface Condition4x {
  key: string;
  relation: string;
  value: unknown;
  category?: string;
}

const lower = (s: string) => s.toLocaleLowerCase();
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const joined = (v: unknown[]) => v.join();

/** `arrayEquals` (array.helpers.ts:28-40): both sorted, then element by element. */
function arrayEquals(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  const x = [...a].sort();
  const y = [...b].sort();
  return x.every((v, i) => v === y[i]);
}

/** `getComparisonResultByRelation` (segment-executor.helpers.ts:136-163). */
function relationHolds(
  relation: string,
  expected: unknown,
  input: unknown[],
): boolean {
  // A value that is not a list throws in the player (`.join`), which counts as
  // false; only `not_equals` survives it, through arrayEquals' own check.
  if (!Array.isArray(expected)) return relation === "not_equals";
  const expectation = expected;
  switch (relation) {
    case "equals":
    case "is_boolean":
    case "is_number":
      return joined(expectation) === joined(input);
    case "not_equals":
      return !arrayEquals(expectation, input);
    case "contains": {
      const e = lower(expectation.length ? joined(expectation) : "");
      const i = lower(input.length ? joined(input) : "");
      return i !== "" && i.includes(e);
    }
    case "is_in_list":
    case "is_not_in_list": {
      const list = expectation.map((v) => lower(String(v)));
      const has = list.includes(lower(input.length ? joined(input) : ""));
      return relation === "is_in_list" ? has : !has;
    }
    default:
      return false;
  }
}

/** The timezone names the player rewrites before comparing (segment-executor.helpers.ts:184-197). */
const TIMEZONES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
};

const STORAGE_DATA = "application_storageData.";

/** A key the player evaluates as code inside its JSONPath (`[?(…)]`, `[(…)]`). */
const RUNS_CODE = /\(/;

export function condition4x(
  cond: Condition4x,
  metadata: (key: string) => Resolved,
): { result: Tri; why?: string; value?: unknown } {
  if (RUNS_CODE.test(cond.key)) {
    return { result: "unknown", why: "the player runs this key as code" };
  }
  const read = metadata(cond.key);
  if (!read.known) return { result: "unknown", why: read.why };
  // The player keeps a storage or window-variable key with no value
  // (segments.helpers.ts:92-110), so the relation still decides; any other
  // missing key makes its JSONPath read find nothing, which is false.
  if (read.value === undefined && !cond.key.startsWith(STORAGE_DATA)) {
    return { result: false, value: undefined };
  }
  let input = [read.value];
  if (cond.key === "platform_timezone") {
    input = input.map((t) => (typeof t === "string" ? (TIMEZONES[t] ?? t) : t));
  }
  return {
    result: relationHolds(cond.relation, cond.value, input),
    value: read.value,
  };
}

/** `areConditionsSatisfied`: OR over the groups, AND within one; no group is false. */
export function segmentActive4x(
  conditions: unknown,
  metadata: (key: string) => Resolved,
): Tri {
  let open = false;
  for (const group of asList(conditions)) {
    let all: Tri = true;
    for (const cond of asList(group) as Condition4x[]) {
      const { result } = condition4x(cond, metadata);
      if (result === false) {
        all = false;
        break;
      }
      if (result === "unknown") all = "unknown";
    }
    if (all === true) return true;
    if (all === "unknown") open = true;
  }
  return open ? "unknown" : false;
}
