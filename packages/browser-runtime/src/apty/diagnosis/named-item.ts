/**
 * The item a message names, found in the published content instead of read
 * from its wording: every kind's file on 4.x and 5.x, so a name with no kind
 * word ("why is Close the books not in the widget") picks its kind's check.
 * The 5.x files are `KINDS`; the 4.x ones are the files the 4.x player loads
 * per kind (apty-assist `server/src/helpers/publishing.helpers.ts:51-87` at
 * bbb4cbc5), a checklist being 4.x's onboarding.
 */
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
}

/**
 * How the message names the item. A name of two or more words counts
 * wherever the message has it; a one-word name ("Save") only when the
 * wording gives it as the name, so a common word is never read as an item.
 */
function namedBy(
  message: string,
  given: readonly string[],
  name: string,
): boolean {
  const own = normalized(name);
  if (own.trim().length < 3) return false;
  const words = own.trim().split(" ").length;
  if (words >= 2 && message.includes(own)) return true;
  return given.some((g) => {
    const said = normalized(g);
    return said === own || (said.trim().length >= 3 && own.includes(said));
  });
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
      const name = spec
        .names(item)
        .filter((n) => namedBy(said, given, n))
        .sort((a, b) => b.length - a.length)[0];
      if (name) {
        found.push({
          kind,
          name,
          id: text(item.sourceId) ?? String(item.id ?? ""),
        });
      }
    }
  }
  const longest = found.filter(
    (item) =>
      !found.some(
        (other) =>
          other.name.length > item.name.length &&
          normalized(other.name).includes(normalized(item.name)),
      ),
  );
  const ranked = longest.sort((a, b) => b.name.length - a.name.length);
  if (only || !/\bwidget\b/.test(lower)) return ranked;
  const listed = ranked.filter((item) => IN_WIDGET.has(item.kind));
  return listed.length > 0 ? listed : ranked;
}

/** The kinds among the matches, in `KINDS` order. */
export function kindsOf(items: readonly NamedItem[]): ContentKind[] {
  return KIND_ORDER.filter((kind) => items.some((i) => i.kind === kind));
}
