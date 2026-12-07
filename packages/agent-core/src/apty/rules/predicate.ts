/** `evaluatePredicate` (rules-engine `rule/predicate.ts@3f3adba`). */
import type { PredicateOperator } from "./types.js";

const EMAIL_LOCAL_PART =
  /^(?:[^<>()[\]\\.,;:\s@"]+(?:\.[^<>()[\]\\.,;:\s@"]+)*|".+")$/;
const EMAIL_IP_DOMAIN = /^\[\d{1,3}(?:\.\d{1,3}){3}\]$/;
const EMAIL_HOST_DOMAIN = /^(?:[a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}$/;

function isValidEmail(value: string): boolean {
  const email = value.toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 0) return false;
  const domain = email.slice(at + 1);
  return (
    EMAIL_LOCAL_PART.test(email.slice(0, at)) &&
    (EMAIL_IP_DOMAIN.test(domain) || EMAIL_HOST_DOMAIN.test(domain))
  );
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim().length === 0;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}

export function evaluatePredicate(
  op: PredicateOperator,
  value: unknown,
): boolean {
  switch (op) {
    case "isValidEmail":
      return typeof value === "string" && isValidEmail(value);
    case "isNumber":
      return toNumber(value) !== null;
    case "isNotNumber":
      return toNumber(value) === null;
    case "isEmpty":
      return isEmpty(value);
    case "isNotEmpty":
      return !isEmpty(value);
  }
}

export const isPredicate = (op: string): op is PredicateOperator =>
  ["isValidEmail", "isNumber", "isNotNumber", "isEmpty", "isNotEmpty"].includes(
    op,
  );
