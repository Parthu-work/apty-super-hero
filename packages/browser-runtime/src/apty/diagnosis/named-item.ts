/**
 * The item a message names, found in the published content instead of read
 * from its wording: every kind's file on 4.x and 5.x, so a name with no kind
 * word ("why is Close the books not in the widget") picks its kind's check.
 * The 5.x files are `KINDS`; the 4.x ones are the files the 4.x player loads
 * per kind (apty-assist `server/src/helpers/publishing.helpers.ts:51-87` at
 * bbb4cbc5), a checklist being 4.x's onboarding.
 */
import { nameScore } from "./closest-names.js";
import { flowNames } from "./content-not-visible-4x.js";
import { isRec, namesOf, type Rec, records, text } from "./pack-kit.js";
import { namesGivenIn, withKindTyposFixed } from "./router.js";
import type { ClientEvidence, ContentKind } from "./types.js";
import { KINDS } from "./types.js";

export type Version = "4.x" | "5.x";

export interface KindFiles {
  file: string;
  /** The segment file's array that lists this kind, if segments list it. */
  segmentField?: string;
  names: (item: Rec) => string[];
}

/** A 4.x item's names: `name` (a string or one per locale), and each locale's `name` or `message`. */
export function names4x(item: Rec): string[] {
  const locales = isRec(item.locales) ? Object.values(item.locales) : [];
  const localized = locales.flatMap((l) =>
    isRec(l) ? [text(l.name), text(l.message)] : [],
  );
  return [
    ...new Set([
      ...flowNames(item),
      ...localized.filter((n): n is string => Boolean(n)),
    ]),
  ];
}

const FILES_5X = Object.fromEntries(
  Object.entries(KINDS).map(([kind, spec]) => [
    kind,
    { file: spec.file, segmentField: spec.segmentField, names: namesOf },
  ]),
) as Record<ContentKind, KindFiles>;

/** apty-assist `player3.0/src/` at bbb4cbc5: the segment arrays `listedIn` reads (`item-gates-4x.ts`). */
const FILES_4X: Record<ContentKind, KindFiles> = {
  workflow: { file: "flow.json", segmentField: "flows", names: names4x },
  tooltip: { file: "tooltip.json", segmentField: "tooltips", names: names4x },
  launcher: {
    file: "launcher.json",
    segmentField: "launchers",
    names: names4x,
  },
  announcement: {
    file: "announcement.json",
    segmentField: "announcements",
    names: names4x,
  },
  validation: {
    file: "validation.json",
    segmentField: "validations",
    names: names4x,
  },
  checklist: { file: "onboarding.json", names: names4x },
  knowledgeContent: {
    file: "knowledge-content.json",
    segmentField: "knowledgeContents",
    names: names4x,
  },
};

export const SEGMENT_FILE: Record<Version, string> = {
  "4.x": "segments.json",
  "5.x": "segment.json",
};

export function kindFiles(version: Version, kind: ContentKind): KindFiles {
  return (version === "4.x" ? FILES_4X : FILES_5X)[kind];
}

const KIND_ORDER = Object.keys(KINDS) as ContentKind[];

/** Every kind's file, for a read that does not yet know the version. */
export const NAME_FILES_5X = KIND_ORDER.map((k) => FILES_5X[k].file);
export const NAME_FILES_4X = KIND_ORDER.map((k) => FILES_4X[k].file);

/** The kinds the widget lists, which a message about the widget means. */
const IN_WIDGET: ReadonlySet<ContentKind> = new Set([
  "workflow",
  "knowledgeContent",
]);

const normalized = (name: string) =>
  ` ${name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

export interface NamedItem {
  kind: ContentKind;
  /** The item's own name, as published. */
  name: string;
  /** The item's id, to tell two items of one kind apart. */
  id: string;
  /** The name as typed, when the published name only contains it. */
  typed?: string;
  /** The published name is exactly the name as typed. */
  exact?: true;
}

/** How a message names a published name: in full (exactly as typed, or within its words), only inside it, or not. */
type Naming =
  | { full: true; exact: boolean }
  | { full: false; typed: string }
  | undefined;

const rank = (naming: Naming): number =>
  !naming ? 0 : naming.full ? (naming.exact ? 3 : 2) : 1;

/**
 * How the message names the item. A name of two or more words counts
 * wherever the message has it; a one-word name ("Save") only when the
 * wording gives it as the name, so a common word is never read as an item.
 */
function namedBy(
  message: string,
  given: readonly string[],
  name: string,
): Naming {
  const own = normalized(name);
  if (own.trim().length < 3) return undefined;
  const words = own.trim().split(" ").length;
  if (given.some((g) => normalized(g) === own)) {
    return { full: true, exact: true };
  }
  if (words >= 2 && message.includes(own)) return { full: true, exact: false };
  const typed = given.find((g) => {
    const said = normalized(g);
    return said.trim().length >= 3 && own.includes(said);
  });
  return typed ? { full: false, typed } : undefined;
}

/**
 * The published items the message names, longest name first. `only`
 * restricts the search to one kind (the kind the words or the SE gave);
 * otherwise, a message about the widget keeps the kinds the widget lists
 * when one of them matches.
 */
export function namedItemsIn(
  message: string,
  evidence: ClientEvidence,
  version: Version,
  only?: ContentKind,
): NamedItem[] {
  const lower = withKindTyposFixed(message.toLowerCase());
  const said = normalized(lower);
  const given = namesGivenIn(message);
  const found: NamedItem[] = [];
  for (const kind of only ? [only] : KIND_ORDER) {
    const spec = kindFiles(version, kind);
    const file = evidence.files[spec.file];
    if (file?.status !== "ok") continue;
    for (const item of records(file.json)) {
      const [match] = spec
        .names(item)
        .map((name) => ({ name, naming: namedBy(said, given, name) }))
        .filter((m) => m.naming !== undefined)
        .sort(
          (a, b) =>
            rank(b.naming) - rank(a.naming) || b.name.length - a.name.length,
        );
      if (match?.naming) {
        found.push({
          kind,
          name: match.name,
          id: text(item.sourceId) ?? String(item.id ?? ""),
          ...(match.naming.full
            ? match.naming.exact
              ? { exact: true as const }
              : {}
            : { typed: match.naming.typed }),
        });
      }
    }
  }
  // A name exactly as typed is never dropped for a longer one that contains it.
  const longest = found.filter(
    (item) =>
      item.exact ||
      !found.some(
        (other) =>
          other.name.length > item.name.length &&
          normalized(other.name).includes(normalized(item.name)),
      ),
  );
  const ranked = longest.sort(
    (a, b) =>
      Number(Boolean(b.exact)) - Number(Boolean(a.exact)) ||
      b.name.length - a.name.length,
  );
  if (only || !/\bwidget\b/.test(lower)) return ranked;
  const listed = ranked.filter((item) => IN_WIDGET.has(item.kind));
  return listed.length > 0 ? listed : ranked;
}

/**
 * The name as typed, when several items of the first match's kind only
 * contain it and none is named in full: the check then lists them and asks
 * which one, rather than taking the longest.
 */
export function typedForSeveral(
  items: readonly NamedItem[],
): string | undefined {
  const [first] = items;
  if (!first?.typed) return undefined;
  const sameKind = items.filter((i) => i.kind === first.kind);
  return sameKind.length > 1 && sameKind.every((i) => i.typed !== undefined)
    ? first.typed
    : undefined;
}

/** The kinds among the matches, in `KINDS` order. */
export function kindsOf(items: readonly NamedItem[]): ContentKind[] {
  return KIND_ORDER.filter((kind) => items.some((i) => i.kind === kind));
}

/** Near enough to be the name with a slip in it, when no other is close. */
const SURE = 0.8;
const CLEAR_BY = 0.1;
/** Near enough to offer, never to take. */
const POSSIBLE = 0.5;

/** The best a name scores against any run of the message's words of about its length. */
function scoreIn(
  words: readonly string[],
  name: string,
): { score: number; said: string } {
  const count = normalized(name).trim().split(" ").length;
  let best = { score: 0, said: "" };
  for (let size = Math.max(1, count - 1); size <= count + 1; size += 1) {
    for (let at = 0; at + size <= words.length; at += 1) {
      const said = words.slice(at, at + size).join(" ");
      const score = nameScore(said, name);
      if (score > best.score) best = { score, said };
    }
  }
  return best;
}

export interface CloseItem extends NamedItem {
  score: number;
  /** The words of the message that come nearest. */
  said: string;
}

/** Every published item with how near the message comes to its name, nearest first; none below `POSSIBLE` unless `all`. */
export function closeItemsIn(
  message: string,
  evidence: ClientEvidence,
  version: Version,
  only?: ContentKind,
  all = false,
): CloseItem[] {
  const words = normalized(message).trim().split(" ").slice(0, 60);
  const found: CloseItem[] = [];
  for (const kind of only ? [only] : KIND_ORDER) {
    const spec = kindFiles(version, kind);
    const file = evidence.files[spec.file];
    if (file?.status !== "ok") continue;
    for (const item of records(file.json)) {
      const [best] = spec
        .names(item)
        .map((name) => ({ name, ...scoreIn(words, name) }))
        .sort((a, b) => b.score - a.score);
      if (best && (all || best.score >= POSSIBLE)) {
        found.push({
          kind,
          name: best.name,
          id: text(item.sourceId) ?? String(item.id ?? ""),
          score: best.score,
          said: best.said,
        });
      }
    }
  }
  return found.sort((a, b) => b.score - a.score);
}

/**
 * The one item a mistyped name means: near enough, clearly nearer than any
 * other, and of two or more words, as one word is too often an ordinary one.
 */
export function slipOf(close: readonly CloseItem[]): CloseItem | undefined {
  const [first, second] = close;
  if (!first || first.score < SURE) return undefined;
  if (normalized(first.name).trim().split(" ").length < 2) return undefined;
  return !second || first.score - second.score >= CLEAR_BY ? first : undefined;
}
