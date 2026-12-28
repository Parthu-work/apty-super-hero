/**
 * `compare` (rules-engine `rule/compare.ts@3f3adba`). The one difference:
 * `regex` takes the regex worker's outcome instead of running the tenant's
 * pattern here (owner decision, 2026-11-28).
 */
import type { RegexOutcome } from "../regex.js";
import type { ComparisonOperator, Tri } from "./types.js";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A date-only string is local midnight; anything else goes to the Date constructor (compare.ts:47-58). */
function parseDateLike(value: string): Date | null {
  const trimmed = value.trim();
  const match = DATE_ONLY.exec(trimmed);
  if (match) {
    const date = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
    );
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const date = new Date(trimmed);
  return Number.isFinite(date.getTime()) ? date : null;
}

function isEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date)
    return a.getTime() === b.getTime();
  if (a instanceof Date && typeof b === "string") {
    const d = parseDateLike(b);
    return d !== null && a.getTime() === d.getTime();
  }
  if (typeof a === "string" && b instanceof Date) {
    const d = parseDateLike(a);
    return d !== null && d.getTime() === b.getTime();
  }
  return a === b;
}

function contains(left: unknown, right: unknown): boolean {
  if (typeof left === "string") {
    return left.includes(typeof right === "string" ? right : String(right));
  }
  if (Array.isArray(left)) return left.some((x) => isEqual(x, right));
  if (left && typeof left === "object" && typeof right === "string") {
    return Object.hasOwn(left, right);
  }
  return false;
}

/** A Date is its time, a number itself, a non-blank string a date first and a number second (compare.ts:111-126). */
function toComparable(v: unknown): number | null {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const date = parseDateLike(v);
    if (date !== null) return date.getTime();
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** rc-5.2.5:packages/libs/shared/rules-engine/src/rule/compare.ts:115-124. */
const DECIMAL_TEXT = /^[-+]?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?$/i;

function toPlainNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !DECIMAL_TEXT.test(v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Before 5.2.5 the date parser reads "10" as a day in 2001; from it, two plain numbers are compared as numbers (:103-113). */
function numbers(
  left: unknown,
  right: unknown,
  fn: (a: number, b: number) => boolean,
  numbersFirst: boolean,
) {
  if (numbersFirst) {
    const a = toPlainNumber(left);
    const b = toPlainNumber(right);
    if (a !== null && b !== null) return fn(a, b);
  }
  const a = toComparable(left);
  const b = toComparable(right);
  return a !== null && b !== null && fn(a, b);
}

function isIn(left: unknown, right: unknown): boolean {
  if (Array.isArray(right)) return right.some((x) => isEqual(left, x));
  if (right && typeof right === "object") {
    return typeof left === "string" && Object.hasOwn(right, left);
  }
  return false;
}

/**
 * `invalid`: a pattern the player's `new RegExp` throws on, which fails the
 * whole rule pass (rule-evaluation.service.ts:109-114).
 */
export function compare(
  op: ComparisonOperator,
  left: unknown,
  right: unknown,
  regex: (pattern: string, input: string) => RegexOutcome,
  numbersFirst = false,
): Tri | "invalid" {
  switch (op) {
    case "eq":
      return isEqual(left, right);
    case "neq":
      return !isEqual(left, right);
    case "contains":
      return contains(left, right);
    case "notContains":
      return !contains(left, right);
    case "startsWith":
      return (
        typeof left === "string" &&
        left.startsWith(typeof right === "string" ? right : String(right))
      );
    case "endsWith":
      return (
        typeof left === "string" &&
        left.endsWith(typeof right === "string" ? right : String(right))
      );
    case "gt":
      return numbers(left, right, (a, b) => a > b, numbersFirst);
    case "gte":
      return numbers(left, right, (a, b) => a >= b, numbersFirst);
    case "lt":
      return numbers(left, right, (a, b) => a < b, numbersFirst);
    case "lte":
      return numbers(left, right, (a, b) => a <= b, numbersFirst);
    case "in":
      return isIn(left, right);
    case "notIn":
      return !isIn(left, right);
    case "regex": {
      if (typeof left !== "string" || typeof right !== "string") return false;
      const outcome = regex(right, left);
      if (outcome === "invalid") return "invalid";
      if (outcome === "match") return true;
      return outcome === "no_match" ? false : "unknown";
    }
  }
}
