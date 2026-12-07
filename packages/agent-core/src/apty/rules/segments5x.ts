/**
 * Who sees a 5.x item by its segments (segments.service.ts:51-55,
 * segments-rule.service.ts:26-34@3f3adba): a segment is active when
 * `isActive` and its rule's result is true; an item's segments are every
 * segment.json row that lists its sourceId, inactive ones included. An item
 * in no segment passes; otherwise one active segment is enough.
 */
import type { Tri } from "./types.js";

type Rec = Record<string, unknown>;

export interface SegmentDecision {
  name: string;
  id?: string;
  isActive: boolean;
  ruleId?: string;
  /** isActive && the rule is true. */
  active: Tri;
}

export interface Audience5x {
  value: Tri;
  segments: SegmentDecision[];
}

export function audience5x(
  sourceId: string,
  segments: readonly Rec[],
  field: string,
  ruleResult: (ruleId: string) => Tri,
): Audience5x {
  const listing = segments.filter(
    (s) =>
      Array.isArray(s[field]) && (s[field] as unknown[]).includes(sourceId),
  );
  const decided: SegmentDecision[] = listing.map((s) => {
    const ruleId = typeof s.ruleId === "string" ? s.ruleId : undefined;
    const isActive = s.isActive === true;
    const rule: Tri = ruleId ? ruleResult(ruleId) : false;
    return {
      name: typeof s.name === "string" ? s.name : "(unnamed)",
      ...(typeof s.id === "string" ? { id: s.id } : {}),
      isActive,
      ...(ruleId ? { ruleId } : {}),
      active: !isActive ? false : rule,
    };
  });
  if (decided.length === 0) return { value: true, segments: [] };
  if (decided.some((d) => d.active === true))
    return { value: true, segments: decided };
  if (decided.every((d) => d.active === false))
    return { value: false, segments: decided };
  return { value: "unknown", segments: decided };
}
