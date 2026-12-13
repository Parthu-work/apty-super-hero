/**
 * The capture as it is kept on the device (D-DR8): an identifier-shaped
 * value (D3) or one Apty's noise matchers name stays; every other value
 * becomes `#h:<salted hash>:<shape class>`, with what the engine reads
 * from it stored next to it (value-lens.ts), so a kept capture gives the
 * same rules as the capture it was made from. The salt is an input: the
 * same capture and salt always give the same tokens.
 */
import { fnv1a } from "@apty/dom-snapshot";
import { runSortKey } from "./build-report.js";
import { recordKindOf, valueTraits } from "./classify.js";
import { storedValue } from "./flatten.js";
import {
  attributeValueNoise,
  classNoise,
  type NoisePolicy,
  noisePolicy,
} from "./noise.js";
import {
  hasDigitSlot,
  isSafeLiteral,
  isUrlLike,
  piiShapeOf,
  queryParams,
  skeletonOf,
  withoutQuery,
  withoutUrlPorts,
} from "./text.js";
import type {
  ApplicationCapture,
  BehaviorProbe,
  DomProfileFrame,
  DomProfileNode,
  ProfileRun,
} from "./types.js";
import {
  type CaptureMinimisation,
  isMinimisedToken,
  type MinimisedValue,
  type ShapeClass,
} from "./value-lens.js";

export interface MinimiseOptions {
  /** Used when the capture has none yet; a capture keeps the salt it was first minimised with. */
  salt: string;
  policy?: NoisePolicy;
}

const DIGIT_RUN = /\d+/g;

function shapeClassOf(value: string): ShapeClass {
  if (piiShapeOf(withoutUrlPorts(value))) return "pii";
  const record = recordKindOf(value);
  if (record === "guid") return "guid";
  if (isUrlLike("", value)) return "url";
  if (/^[\d\s.,:/-]+$/.test(value)) return "digits";
  if (record === "hex" || /^[0-9a-f]+$/i.test(value)) return "hex";
  return "text";
}

function maskChar(char: string): string {
  if (/\s/.test(char)) return char;
  if (/[a-f]/.test(char)) return "a";
  if (/[A-F]/.test(char)) return "A";
  if (char === "T") return "T";
  if (/[a-z]/.test(char)) return "x";
  if (/[A-Z]/.test(char)) return "X";
  return char.charCodeAt(0) > 0x7f ? "ÿ" : char;
}

/** Index ranges of the identifier-shaped query parameter names, kept so a `Contains` rule on a parameter reads the same. */
function keptParamNames(value: string): Array<[number, number]> {
  const start = value.indexOf("?");
  if (start === -1) return [];
  const hash = value.indexOf("#", start);
  const end = hash === -1 ? value.length : hash;
  const ranges: Array<[number, number]> = [];
  let at = start + 1;
  while (at < end) {
    let next = value.indexOf("&", at);
    if (next === -1 || next > end) next = end;
    const eq = value.indexOf("=", at);
    const nameEnd = eq !== -1 && eq < next ? eq : next;
    if (isSafeLiteral(value.slice(at, nameEnd))) ranges.push([at, nameEnd]);
    at = next + 1;
  }
  return ranges;
}

function piecesAllKept(value: string): boolean {
  return value
    .split(DIGIT_RUN)
    .every((piece) => piece === "" || isSafeLiteral(piece));
}

/**
 * The value as rules read it; see `MinimisedValue.standIn`. Pieces are
 * kept only when every piece is identifier-shaped, which is when the
 * engine itself may write them into a rule: one unsafe piece (an email's
 * `@domain`, a URL's host, a phrase) masks them all, so an email or URL
 * keeps no letter of its name, host or userinfo. Identifier-shaped query
 * parameter names are kept: `Contains` rules name them.
 * @internal
 */
export function standInOf(value: string): string {
  const keep = new Array<boolean>(value.length).fill(false);
  for (const [from, to] of keptParamNames(value)) {
    keep.fill(true, from, to);
  }
  const allKept = piecesAllKept(value);
  let out = "";
  let at = 0;
  for (const piece of value.split(/(\d+)/)) {
    const digits = /^\d+$/.test(piece);
    for (let i = 0; i < piece.length; i++) {
      const char = piece[i]!;
      out +=
        keep[at + i] || (allKept && !digits)
          ? char
          : digits
            ? "0"
            : maskChar(char);
    }
    at += piece.length;
  }
  return out;
}

/** Minimises a capture for keeping: runs already minimised are left as they are. */
export function minimiseCapture(
  capture: ApplicationCapture,
  options: MinimiseOptions,
): ApplicationCapture {
  const salt = capture.minimised?.salt ?? options.salt;
  const policy = options.policy ?? noisePolicy();
  const values: Record<string, MinimisedValue> = {
    ...capture.minimised?.values,
  };
  const cut = new Set(capture.minimised?.cut);
  const rawByToken = new Map<string, string>();
  const hash = (text: string) => `${fnv1a(salt + text)}${fnv1a(text + salt)}`;
  const hashed = (text: string) => `#${hash(text)}`;

  const tokenFor = (value: string): string => {
    const base = `#h:${hash(value)}:${shapeClassOf(value)}`;
    let token = base;
    let n = 1;
    while (rawByToken.has(token) && rawByToken.get(token) !== value) {
      token = `${base}~${n++}`;
    }
    if (rawByToken.get(token) === value) return token;
    rawByToken.set(token, value);
    const params = queryParams(value);
    const skeleton = skeletonOf(value);
    values[token] = {
      standIn: standInOf(value),
      ...(piecesAllKept(value)
        ? {}
        : {
            skeleton: `${hasDigitSlot(skeleton) ? "\u0000" : ""}${hash(skeleton)}`,
          }),
      traits: valueTraits(value),
      length: value.length,
      ...(params.length
        ? {
            query: {
              link: hashed(withoutQuery(value)),
              params: params.map(([name, paramValue]) => [
                isSafeLiteral(name) ? name : hashed(name),
                hashed(paramValue),
              ]),
            },
          }
        : {}),
    };
    return token;
  };

  const classToken = (token: string) =>
    !token ||
    /^\s+$/.test(token) ||
    isMinimisedToken(token) ||
    isSafeLiteral(token) ||
    classNoise(token, policy)
      ? token
      : tokenFor(token);

  const attributeValue = (name: string, value: string): string => {
    if (isMinimisedToken(value)) return value;
    const { stored, cut: wasCut } = storedValue(value);
    const kept =
      name === "class"
        ? stored.split(/(\s+)/).map(classToken).join("")
        : isSafeLiteral(stored) || attributeValueNoise(name, stored, policy)
          ? stored
          : tokenFor(stored);
    if (wasCut) cut.add(kept);
    return kept;
  };

  const identifier = (id: string | undefined, name: "id" | "src") =>
    id === undefined ||
    isMinimisedToken(id) ||
    isSafeLiteral(id) ||
    attributeValueNoise(name, id, policy)
      ? id
      : tokenFor(id);

  const node = <T extends DomProfileNode>(source: T): T => {
    const result: T = { ...source };
    if (source.attributes) {
      result.attributes = Object.fromEntries(
        Object.entries(source.attributes).map(([name, counts]) => {
          const kept: Record<string, number> = {};
          for (const [value, count] of Object.entries(counts)) {
            const key = attributeValue(name, value);
            kept[key] = (kept[key] ?? 0) + count;
          }
          return [name, kept];
        }),
      );
    }
    if (source.shadowRoots) {
      result.shadowRoots = Object.fromEntries(
        Object.entries(source.shadowRoots).map(([tag, root]) => [
          tag,
          node(root),
        ]),
      );
    }
    if (source.iframes) {
      result.iframes = Object.fromEntries(
        Object.entries(source.iframes).map(([key, frame]) => [
          key,
          node<DomProfileFrame>(frame),
        ]),
      );
    }
    return result;
  };

  const probe = (source: BehaviorProbe): BehaviorProbe => ({
    ...source,
    ...(source.mutationSources
      ? {
          mutationSources: source.mutationSources.map((s) => ({
            ...s,
            ...(s.id !== undefined ? { id: identifier(s.id, "id") } : {}),
            ...(s.classes ? { classes: s.classes.map(classToken) } : {}),
          })),
        }
      : {}),
  });

  const run = (source: ProfileRun): ProfileRun => {
    if (source.minimised) return source;
    const profile = node(source.profile);
    if (source.profile.zIndexSources) {
      profile.zIndexSources = source.profile.zIndexSources.map((z) => ({
        ...z,
        ...(z.id !== undefined ? { id: identifier(z.id, "id") } : {}),
        ...(z.class !== undefined
          ? { class: z.class.split(/(\s+)/).map(classToken).join("") }
          : {}),
      }));
    }
    if (source.profile.frames) {
      profile.frames = source.profile.frames.map((frame) => ({
        ...frame,
        src: identifier(frame.src, "src") ?? frame.src,
        ...(frame.resolvedSrc !== undefined
          ? { resolvedSrc: identifier(frame.resolvedSrc, "src") }
          : {}),
      }));
    }
    if (source.profile.probe) profile.probe = probe(source.profile.probe);
    return {
      ...source,
      profile,
      minimised: { sortKey: runSortKey(source) },
    };
  };

  const pages = capture.pages.map((page) => ({
    ...page,
    runs: page.runs.map(run),
  }));
  const minimised: CaptureMinimisation = {
    salt,
    values,
    cut: [...cut].sort(),
  };
  return { ...capture, pages, minimised };
}
