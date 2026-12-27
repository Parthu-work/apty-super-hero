/**
 * Which published item a check runs on, decided once for every pack of
 * either version. A name the message states as one is checked as typed,
 * published or not. A name read out of a sentence may be a phrase, so it
 * counts only when the published content has it; otherwise the SE is asked,
 * and nothing is ever called unpublished on a guess.
 */
import type { ItemKind } from "@apty/agent-core";
import {
  closeItemsIn,
  type NamedItem,
  namedItemsIn,
  slipOf,
  type Version,
} from "./named-item.js";
import { isBesideKind, saysItsName } from "./router.js";
import type { ClientEvidence, ContentKind } from "./types.js";

export const WHICH_ITEM_TOOL = "which_item";
const MOST_LISTED = 2000;

export interface WhichItemOutput {
  whichItem: {
    /** The kind asked about, when the words or the SE gave one. */
    kind?: ItemKind;
    /** The published items, nearest to the message first. */
    items: Array<{ kind: ItemKind; name: string; id: string }>;
    total: number;
    /** The SE says theirs is not in the list. */
    notListed?: true;
    /** What a pick is asked with when the model, not a message, named the item. */
    question?: string;
  };
  /** For the model: what this result does and does not say. */
  note?: string;
  /** What a pick is sent back with, beside the item. */
  runCheck: { packId: string; routeId?: string };
}

export type ItemIdentity =
  | {
      is: "item";
      item: NamedItem;
      /** What a check looks it up by: its name, or its id when another item has the name too. */
      query: string;
      typed?: string;
      /** The only published item of the kind, taken without being named. */
      only?: true;
    }
  /** Stated as a name and not published: the check says so. */
  | { is: "asTyped" }
  /** No file of the kind lists an item: the check says why. */
  | { is: "nothingListed" }
  | { is: "ask"; items: NamedItem[] };

const wordsIn = (name: string) =>
  name.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;

/** Part of a published name counts with two words or more, or where a name stands: "Save" on a button is in "Save hint". */
const isName = (message: string, item: NamedItem): boolean =>
  !item.typed ||
  wordsIn(item.typed) >= 2 ||
  isBesideKind(message, item.typed) ||
  saysItsName(message, item.typed);

/** The published items the message names, without the ones only a stray word matches. */
export function itemsSaid(
  message: string,
  evidence: ClientEvidence,
  version: Version,
  only?: ContentKind,
): NamedItem[] {
  return namedItemsIn(message, evidence, version, only).filter((item) =>
    isName(message, item),
  );
}

const sameItem = (a: NamedItem, b: NamedItem) =>
  a.kind === b.kind && a.id === b.id;

export function identifyItem(
  claim: {
    message: string;
    kind?: ContentKind;
    /** The name read from the message. */
    name?: string;
    /** The item picked, or found by an earlier pass. */
    item?: { name: string; id?: string };
  },
  evidence: ClientEvidence,
  version: Version,
): ItemIdentity {
  const { message, kind, name, item: known } = claim;
  const listed = closeItemsIn(message, evidence, version, kind, true);
  const found = (item: NamedItem, typed = item.typed): ItemIdentity => ({
    is: "item",
    item,
    query:
      item.id && listed.some((o) => o.name === item.name && !sameItem(o, item))
        ? item.id
        : item.name,
    ...(typed ? { typed } : {}),
  });
  if (known) {
    const own = listed.find((i) =>
      known.id ? i.id === known.id : i.name === known.name,
    );
    return own ? found(own) : { is: "asTyped" };
  }
  const stated = name !== undefined && saysItsName(message, name);
  if (listed.length === 0) return { is: stated ? "asTyped" : "nothingListed" };
  const said = itemsSaid(message, evidence, version, kind);
  // "Called Do not resubmit" may be read as "Do": a published name the message holds in full wins.
  const whole = said.filter(
    (item) =>
      !item.typed &&
      item.name.toLowerCase().includes(name?.toLowerCase() ?? ""),
  );
  const named =
    stated && whole.length === 0
      ? namedItemsIn(`"${name}"`, evidence, version, kind)
      : stated
        ? whole
        : said;
  const [first] = named;
  if (first) {
    const rivals = named.filter((item) =>
      first.exact ? item.exact : first.typed ? item.typed : !item.typed,
    );
    return rivals.length === 1 ? found(first) : { is: "ask", items: rivals };
  }
  const slip = slipOf(
    name ? closeItemsIn(name, evidence, version, kind) : listed,
  );
  if (slip) return found(slip, name ?? slip.said);
  if (stated) return { is: "asTyped" };
  const [only] = listed;
  return only && listed.length === 1
    ? { is: "item", item: only, query: only.name, only: true }
    : { is: "ask", items: listed };
}

export function whichItemOutput(
  items: readonly NamedItem[],
  runCheck: WhichItemOutput["runCheck"],
  more: Pick<WhichItemOutput["whichItem"], "kind" | "notListed" | "question">,
): WhichItemOutput {
  return {
    whichItem: {
      items: items
        .slice(0, MOST_LISTED)
        .map(({ kind, name, id }) => ({ kind, name, id })),
      total: items.length,
      ...more,
    },
    runCheck,
  };
}
