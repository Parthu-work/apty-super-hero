/** The published items a message about how Apty looks is about, with the theme each one stores. */
import type { AptyVersion } from "@apty/agent-core";
import type { GroupInputBase } from "./check-group.js";
import { itemsSaid } from "./item-identity.js";
import { kindFiles } from "./named-item.js";
import { jsonOf, type Rec, records, text } from "./pack-kit.js";
import { type ContentKind, KINDS } from "./types.js";

export interface ThemedItem {
  name: string;
  kind: ContentKind;
  of: Rec;
}

export interface Themed {
  items: ThemedItem[];
  /** The message names them; otherwise they are all of a kind, or everything published. */
  named: boolean;
}

const idOf = (item: Rec) => text(item.sourceId) ?? String(item.id ?? "");

export function themedItems(
  input: GroupInputBase,
  version: AptyVersion,
  kinds: readonly ContentKind[],
): Themed {
  const { look, evidence } = input;
  if (!look || look.kind === "widget") return { items: [], named: false };
  const { kind } = look;
  const wanted = kind ? kinds.filter((k) => k === kind) : kinds;
  const items = wanted.flatMap((k) => {
    const spec = kindFiles(version, k);
    return records(jsonOf(evidence, spec.file)).map((of) => ({
      name: spec.names(of)[0] ?? "(unnamed)",
      kind: k,
      of,
    }));
  });
  const said = itemsSaid(look.message, evidence, version, kind);
  const asked = items.filter((i) =>
    said.some((s) => s.kind === i.kind && s.id === idOf(i.of)),
  );
  return asked.length > 0
    ? { items: asked, named: true }
    : { items, named: false };
}

const MOST_NAMED = 3;

/** `The tooltip "Owner help"`, or how many of the items and the first of them. */
export function saidOf(some: readonly ThemedItem[], all: Themed): string {
  const [first] = some;
  if (some.length === 1 && first) {
    return `The ${KINDS[first.kind].label} "${first.name}"`;
  }
  const names = some.slice(0, MOST_NAMED).map((i) => `"${i.name}"`);
  const more = some.length - names.length;
  return `${some.length} of ${all.items.length} items (${names.join(", ")}${more > 0 ? ` and ${more} more` : ""})`;
}

export const uses = (some: readonly ThemedItem[]) =>
  some.length === 1 ? "uses" : "use";
