/**
 * How the engine reads a value of a kept, minimised capture (D-DR8): a
 * value that is not identifier-shaped is stored as a salted token, and
 * what the engine would have read from it is stored next to the token.
 * Without a minimised capture every value is read as itself.
 */
import type { RecordKind } from "./classify.js";
import type { PiiShape } from "./text.js";

/** What the buckets read from a value, besides its skeleton and its query. */
export interface ValueTraits {
  pii: PiiShape | null;
  record: RecordKind | null;
  /** Has a scheme, or starts with `/` or `?`. */
  urlShaped: boolean;
  frameworkCounter: boolean;
  stateClass: boolean;
  /** Apty's default class rule (`tether*`) applies. */
  defaultClass: boolean;
}

export interface MinimisedValue {
  /**
   * The value as rules read it: digit runs as zeros of the same length;
   * the pieces between them kept only when all are identifier-shaped,
   * otherwise their letters masked by class (hex, other, `T`), punctuation
   * and spaces kept; identifier-shaped query parameter names kept. A
   * generated rule matches it exactly when it matches the value.
   */
  standIn: string;
  /** Salted hash of the value's skeleton, when its pieces are not all kept. */
  skeleton?: string;
  traits: ValueTraits;
  /** Characters the value took before it was minimised. */
  length: number;
  /** For a value with a query: salted hashes of the link and of each parameter's value; identifier-shaped names kept. */
  query?: { link: string; params: Array<[string, string]> };
}

export interface CaptureMinimisation {
  salt: string;
  values: Record<string, MinimisedValue>;
  /** Minimised values whose raw value was cut at the stored-length cap first. */
  cut: string[];
}

export type ShapeClass = "digits" | "hex" | "guid" | "url" | "text" | "pii";

const TOKEN = /^#h:[0-9a-f]+:(?:digits|hex|guid|url|text|pii)(?:~\d+)?$/;

export function isMinimisedToken(value: string): boolean {
  return TOKEN.test(value);
}

export interface ValueLens {
  minimised: boolean;
  /** The stored facts of a token; undefined for a value kept as itself. */
  entry(value: string): MinimisedValue | undefined;
  /** The value as rules read it; a whole class value is read token by token. */
  standIn(value: string): string;
  /** Characters the value took before it was minimised. */
  length(value: string): number;
  wasCut(value: string): boolean;
}

export const RAW_LENS: ValueLens = {
  minimised: false,
  entry: () => undefined,
  standIn: (value) => value,
  length: (value) => value.length,
  wasCut: () => false,
};

export function lensOf(minimisation?: CaptureMinimisation): ValueLens {
  if (!minimisation) return RAW_LENS;
  const { values } = minimisation;
  const cut = new Set(minimisation.cut);
  const entry = (value: string) =>
    Object.hasOwn(values, value) ? values[value] : undefined;
  return {
    minimised: true,
    entry,
    standIn: (value) =>
      value.includes("#h:")
        ? value
            .split(/(\s+)/)
            .map((part) => entry(part)?.standIn ?? part)
            .join("")
        : value,
    length: (value) => entry(value)?.length ?? value.length,
    wasCut: (value) => cut.has(value),
  };
}
