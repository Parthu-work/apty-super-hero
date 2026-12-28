/**
 * The small checks the mirrors are written in: each returns why a value
 * fails, in the player's terms, or undefined. Written in the Agent; nothing
 * is imported from Apty.
 */

export interface Fault {
  /** The path of the field, dotted (`locales.0.name`). */
  field: string;
  reason: string;
}

export type Rec = Record<string, unknown>;

export const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** zod's `z.string().uuid()` pattern: any version, RFC 4122 variant, or the nil and max UUIDs. */
const UUID =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;

const isUuid = (v: unknown): v is string =>
  typeof v === "string" && UUID.test(v);

export type Check = (value: unknown, field: string) => Fault | undefined;

const fault = (field: string, reason: string): Fault => ({ field, reason });

export const uuid: Check = (v, f) =>
  isUuid(v) ? undefined : fault(f, v === undefined ? "missing" : "not a UUID");

export const bool: Check = (v, f) =>
  typeof v === "boolean"
    ? undefined
    : fault(f, v === undefined ? "missing" : "not true or false");

export const num: Check = (v, f) =>
  typeof v === "number" && !Number.isNaN(v)
    ? undefined
    : fault(f, v === undefined ? "missing" : "not a number");

export const atLeast =
  (min: number): Check =>
  (v, f) =>
    num(v, f) ?? (Number(v) >= min ? undefined : fault(f, `below ${min}`));

export const str: Check = (v, f) =>
  typeof v === "string"
    ? undefined
    : fault(f, v === undefined ? "missing" : "not text");

/** `z.coerce.date()`: anything `new Date()` turns into a valid date. */
export const date: Check = (v, f) => {
  if (v === undefined) return fault(f, "missing");
  const time = new Date(v as string).getTime();
  return Number.isNaN(time) ? fault(f, "not a date") : undefined;
};

export const nullable =
  (check: Check): Check =>
  (v, f) =>
    v === null ? undefined : check(v, f);

export const optional =
  (check: Check): Check =>
  (v, f) =>
    v === undefined ? undefined : check(v, f);

export const listOf =
  (check: Check): Check =>
  (v, f) => {
    if (!Array.isArray(v)) {
      return fault(f, v === undefined ? "missing" : "not a list");
    }
    for (const [i, item] of v.entries()) {
      const found = check(item, `${f}.${i}`);
      if (found) return found;
    }
    return undefined;
  };

/** `nameSchema()`: trimmed, 1 to 255 characters. */
export const name: Check = (v, f) => {
  if (typeof v !== "string")
    return fault(f, v === undefined ? "missing" : "not text");
  const trimmed = v.trim();
  if (trimmed.length === 0) return fault(f, "blank");
  return trimmed.length > 255
    ? fault(f, "longer than 255 characters")
    : undefined;
};

/** `OrderingRankSchema`: null, or a whole number from 1 to 9999. */
export const orderingRank: Check = (v, f) =>
  v === null ||
  (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 9999)
    ? undefined
    : fault(f, v === undefined ? "missing" : "outside 1 to 9999");

/** `z.string().url()`: what `new URL()` accepts. */
export const url: Check = (v, f) => {
  if (typeof v !== "string")
    return fault(f, v === undefined ? "missing" : "not text");
  try {
    new URL(v);
    return undefined;
  } catch {
    return fault(f, "not a URL");
  }
};

/** `hasNonEmptyHTMLContent`: an image, video or iframe, or text once the tags are gone. */
function hasNonEmptyHtml(value: unknown): boolean {
  if (typeof value !== "string" || value === "") return false;
  if (/<(img|video|iframe)[^>]*>/i.test(value)) return true;
  // One pass leaves no tag; repeating until nothing changes says so to
  // CodeQL (js/incomplete-multi-character-sanitization). Bounded all the same.
  let text = value;
  for (let pass = 0; pass < 8; pass++) {
    const stripped = text.replace(/<[^>]*>/g, "");
    if (stripped === text) break;
    text = stripped;
  }
  return text.replace(/&nbsp;/gi, " ").trim() !== "";
}

export const html: Check = (v, f) =>
  hasNonEmptyHtml(v)
    ? undefined
    : fault(f, v === undefined ? "missing" : "empty HTML");

/** Runs each field's check in order; the first fault wins. */
export function fields(
  value: unknown,
  checks: Record<string, Check>,
  prefix = "",
): Fault | undefined {
  if (!isRec(value)) return fault(prefix || "(item)", "not an object");
  for (const [key, check] of Object.entries(checks)) {
    const found = check(value[key], prefix ? `${prefix}.${key}` : key);
    if (found) return found;
  }
  return undefined;
}

export const object =
  (checks: Record<string, Check>): Check =>
  (v, f) =>
    fields(v, checks, f);

/** `EntityAuditSchema`: both dates and both authors are required. */
export const AUDIT: Record<string, Check> = {
  createdAt: date,
  updatedAt: date,
  createdBy: str,
  updatedBy: str,
};

/** `ToolVisibilityRuleSchema`: both null, both absent, or a rule ID with SHOW or HIDE. */
export function visibilityPair(item: Rec): Fault | undefined {
  const id = item.visibilityRuleId;
  const action = item.visibilityRuleAction;
  if (id === null && action === null) return undefined;
  if (id === undefined && action === undefined) return undefined;
  if (isUuid(id) && (action === "SHOW" || action === "HIDE")) return undefined;
  if (id !== null && id !== undefined && !isUuid(id)) {
    return fault("visibilityRuleId", "not a UUID");
  }
  if (id === null || id === undefined) {
    return fault(
      "visibilityRuleAction",
      "set without visibilityRuleId (the pair must be both set or both empty)",
    );
  }
  return fault(
    "visibilityRuleAction",
    action === null || action === undefined
      ? "missing while visibilityRuleId is set (the pair must be both set or both empty)"
      : "not SHOW or HIDE",
  );
}

/**
 * `ToolAutoTriggerRuleSchema`: all three null, all three absent, or a rule
 * ID with a delay (the frequency falls back to ONCE, so any value passes).
 */
export function autoTriggerTrio(item: Rec): Fault | undefined {
  const id = item.autoTriggerRuleId;
  const frequency = item.autoTriggerFrequency;
  const delay = item.autoTriggerDelay;
  if (id === null && frequency === null && delay === null) return undefined;
  if (id === undefined && frequency === undefined && delay === undefined) {
    return undefined;
  }
  if (isUuid(id) && typeof delay === "number") return undefined;
  if (id !== null && id !== undefined && !isUuid(id)) {
    return fault("autoTriggerRuleId", "not a UUID");
  }
  if (id === null || id === undefined) {
    return fault(
      frequency !== id ? "autoTriggerFrequency" : "autoTriggerDelay",
      "set without autoTriggerRuleId (the rule, frequency and delay go together)",
    );
  }
  return fault(
    "autoTriggerDelay",
    "missing while autoTriggerRuleId is set (the rule, frequency and delay go together)",
  );
}
