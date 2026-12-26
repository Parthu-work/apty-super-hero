/**
 * Lookup questions answered from the Apty Client's content files, with no
 * model (KB-RAG K27, E4): "is workflow X in segment Y", "show workflow X",
 * "which environment is this tab", "which workflows are hidden from the
 * widget". 4.x reads flow.json and segments.json, 5.x workflow.json,
 * segment.json and app-urls.json. Names match ignoring case and
 * punctuation ("all-users" is "All Users"); two matches ask one question;
 * no match says so and never guesses.
 */
import {
  ADMIN_SETTINGS,
  type AdminSettingId,
  adminSettingNamed,
} from "./admin-settings.js";
import { flowNames } from "./content-not-visible-4x.js";
import {
  answerFileQuestion,
  type CopyTopic,
  fileQuestion,
} from "./file-meaning.js";
import { kindFiles, SEGMENT_FILE } from "./named-item.js";
import {
  jsonOf,
  namesOf,
  playerVersionOf,
  type Rec,
  records,
  text,
  texts,
} from "./pack-kit.js";
import type { ClientEvidence, ContentKind } from "./types.js";
import { KINDS } from "./types.js";

export type LookupQuestion = (
  | { kind: "membership"; item: string; segment: string }
  | { kind: "show"; item: string }
  | { kind: "environment" }
  | { kind: "hidden"; item?: string }
  | { kind: "segmentMembers"; segment: string }
  | { kind: "itemSegments"; item: string }
  | { kind: "adminSetting"; setting: AdminSettingId }
  | { kind: "fileMeaning"; file: string }
  | { kind: "whatToCopy"; topic: CopyTopic }
) & {
  /** K28, F2: the workflow or segment the SE picked among same-named ones. */
  itemId?: string;
  segmentId?: string;
  /** K28, F3: the version the SE named when the files did not tell. */
  version?: "4.x" | "5.x";
  /** The kind the SE named for the item, when not a workflow ("is tooltip X in segment Y"). */
  itemKind?: ContentKind;
};

const QUOTED =
  /["“”]([^"“”]+)["“”]|(?:^|\s)['‘’]([^'‘’]+)['‘’](?=\s|$|[?.!,])/g;
const SLOT = /^\uE000(\d+)\uE000$/;
const CONTENT_FILE =
  "(?:work)?flows?\\.json|segments?\\.json|rules?\\.json|app-urls\\.json";
const FILE_PHRASE = new RegExp(
  `(?:\\b(?:from|in|using|of|per)\\s+)?(?:the\\s+)?\\b(?:${CONTENT_FILE})(?:\\s+file)?`,
  "gi",
);
const FILLER = [
  /^(?:please\s+)/i,
  /^(?:(?:can|could|would)\s+you\s+(?:please\s+)?)/i,
  /^(?:(?:check|see|verify|confirm|tell\s+me|find\s+out)\s+(?:if|whether)\s+)/i,
  /^(?:check\s+)/i,
  /\s+please$/i,
];
const ASKS = /^(?:is|are|does|do|whether|if)\s/i;

/** Words that never name a workflow or segment on their own. */
const NOT_A_NAME = new Set([
  "widget",
  "the widget",
  "segment",
  "segments",
  "workflow",
  "workflows",
  "flow",
  "flows",
  "tab",
  "this tab",
  "page",
  "this page",
  "tooltip",
  "client",
  "apty",
  "apty client",
  "environment",
  "it",
  "this",
  "that",
  "them",
]);
/** A name with one of these words is a sentence, not a name. */
const SENTENCE_WORD =
  /\b(?:how|why|what|where|when|which|not|isn't|doesn't|don't|can't|i|me|my|you|your|we|our)\b/i;
/** Without a "workflow" marker or quotes, these words make "show X" something else. */
const NOT_CONTENT_WORD =
  /\b(?:errors?|console|logs?|network|requests?|har|screenshots?|dom|html|evidence|cases?|settings?|options|json|toggle|widget|tooltip|balloon|steps?|calls?|files?|version)\b/i;
/** Without a marker or quotes, a "show X" name holding one of these is a request, not a name. */
const NOT_A_BARE_NAME =
  /\b(?:and|or|on|at|from|to|for|with|of|by|about|again|this|that|these|those|its?|data|everything|all|button|buttons|field|fields|link|links|element|elements|selector|summari[sz]e[ds]?|summary|text|content|details|info)\b/i;
/** A bare name is written as Apty shows it: two or more words, each capitalised or a number ("Alpha Ledger Page"). */
const TITLE_CASE =
  /^(?:[\p{Lu}\d][\p{L}\d'’&-]*)(?:\s+[\p{Lu}\d][\p{L}\d'’&-]*)+$/u;
const MAX_NAME_WORDS = 8;

interface Name {
  value: string;
  quoted: boolean;
}

interface Cleaned {
  text: string;
  slots: string[];
  asked: boolean;
  /** The message named a content file: "get segments.json …" fetches it. */
  namedFile: boolean;
}

function cleanQuestion(input: string): Cleaned | undefined {
  const slots: string[] = [];
  let text = input
    .trim()
    .replace(/[?.!]+$/, "")
    .replace(QUOTED, (whole, a, b) => {
      const lead = whole.startsWith(" ") ? " " : "";
      slots.push(String(a ?? b).trim());
      return `${lead}\uE000${slots.length - 1}\uE000`;
    })
    .replace(/\s+/g, " ")
    .trim();
  let asked = false;
  const withoutFiles = text.replace(FILE_PHRASE, " ").replace(/\s+/g, " ");
  const namedFile = withoutFiles.trim() !== text;
  text = withoutFiles.trim();
  for (let again = true; again; ) {
    again = false;
    for (const filler of FILLER) {
      const next = text.replace(filler, "");
      if (next !== text) {
        asked ||= /check|see|verify|confirm|tell|find/i.test(
          text.slice(0, text.length - next.length),
        );
        text = next.trim();
        again = true;
      }
    }
  }
  if (!text) return undefined;
  return { text, slots, asked: asked || ASKS.test(text), namedFile };
}

const ITEM_MARK =
  /^(?:(?:work)?flow|tool-?tip|launcher|announcement|validation|checklist)$/i;
const KIND_OF_MARK: Array<[ContentKind, RegExp]> = [
  ["workflow", /^(?:work)?flows?$/i],
  ["tooltip", /^tool-?tips?$/i],
  ["launcher", /^launchers?$/i],
  ["announcement", /^announcements?$/i],
  ["validation", /^validations?$/i],
  ["checklist", /^checklists?$/i],
];
const kindOfMark = (word: string): ContentKind | undefined =>
  KIND_OF_MARK.find(([, mark]) => mark.test(word))?.[0];
/** A kind other than a workflow, to put on the question. */
const asItemKind = (kind: ContentKind | undefined) =>
  kind && kind !== "workflow" ? { itemKind: kind } : {};
const SEGMENT_MARK = /^segment$/i;

/**
 * One side of a split: the leading article and auxiliaries dropped, and a
 * "workflow" or "segment" marker before or after the name noted.
 */
function nameOf(
  raw: string,
  slots: string[],
  mark: RegExp,
  other: RegExp,
  { lead = /^(?:is|are|does|do|whether|if)\s+/i } = {},
): (Name & { marked: boolean; kind?: ContentKind }) | undefined {
  let words = raw.replace(lead, "").trim().split(" ").filter(Boolean);
  let marked = false;
  let markWord = "";
  const strip = () => {
    if (/^(?:the|a|an)$/i.test(words[0] ?? "")) words = words.slice(1);
    if (words.length > 1 && mark.test(words[0] ?? "")) {
      markWord = words[0] ?? "";
      words = words.slice(1);
      marked = true;
    }
    if (words.length > 1 && mark.test(words[words.length - 1] ?? "")) {
      markWord = words[words.length - 1] ?? "";
      words = words.slice(0, -1);
      marked = true;
    }
    if (/^(?:entry|record|details)$/i.test(words[words.length - 1] ?? "")) {
      words = words.slice(0, -1);
    }
  };
  strip();
  strip();
  if (words.length === 0) return undefined;
  if (words.some((word) => mark.test(word) || other.test(word))) {
    return undefined;
  }
  const kind = markWord ? kindOfMark(markWord) : undefined;
  const joined = words.join(" ");
  const slot = SLOT.exec(joined);
  if (slot) {
    return {
      value: slots[Number(slot[1])] ?? "",
      quoted: true,
      marked,
      ...(kind ? { kind } : {}),
    };
  }
  if (joined.includes("\uE000")) return undefined;
  if (
    words.length > MAX_NAME_WORDS ||
    NOT_A_NAME.has(joined.toLowerCase()) ||
    SENTENCE_WORD.test(joined)
  ) {
    return undefined;
  }
  return { value: joined, quoted: false, marked, ...(kind ? { kind } : {}) };
}

const itemName = (raw: string, slots: string[]) =>
  nameOf(raw, slots, ITEM_MARK, SEGMENT_MARK);
const segmentName = (raw: string, slots: string[]) =>
  nameOf(raw, slots, SEGMENT_MARK, ITEM_MARK);

const IN_VERBS =
  "(?:is\\s+|are\\s+)?(?:(?:present|listed|included|contained|found|available|visible|shown|enabled)\\s+)?(?:in|inside|under|within)|(?:is\\s+|are\\s+)?(?:visible|shown|available|enabled)\\s+(?:to|for)|(?:does\\s+)?belongs?\\s+to|(?:is\\s+)?(?:assigned|added|mapped|attached|linked)\\s+to|(?:is\\s+)?(?:a\\s+)?(?:part|member)\\s+of";
const HOLDS_VERBS = "includes?|contains?|has|have|lists?|holds?|covers?";

/**
 * Every way to split `text` around a verb in `verbs`, rightmost first: the
 * verb's left side and its right side.
 */
function splits(text: string, verbs: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const verb = new RegExp(`\\s(?:${verbs})(?=\\s)`, "gi");
  for (const match of text.matchAll(verb)) {
    out.push([
      text.slice(0, match.index),
      text.slice((match.index ?? 0) + match[0].length + 1),
    ]);
  }
  return out.reverse();
}

/**
 * The rightmost split whose names both parse and one of which carries a
 * "workflow" or "segment" marker (or both are quoted). Names that hold "in"
 * themselves ("Sign in", "Order in Progress") keep working because every
 * split is tried.
 */
const pick = <T extends { marked: boolean }>(
  candidates: Array<T | undefined>,
) => candidates.find((c) => c?.marked);

/**
 * A statement ("Sign in workflow in All Users segment", K29 B8) routes only
 * when it marks both names: the workflow and the segment.
 */
function membership(cleaned: Cleaned): LookupQuestion | undefined {
  const { text, slots, asked } = cleaned;
  const itemFirst = splits(text, IN_VERBS).map(([left, right]) => {
    const item = itemName(left, slots);
    const segment = segmentName(right, slots);
    if (!item || !segment) return undefined;
    return {
      item: item.value,
      segment: segment.value,
      itemKind: item.kind,
      marked: asked
        ? item.marked || segment.marked || (item.quoted && segment.quoted)
        : item.marked && segment.marked,
    };
  });
  if (!asked) {
    const stated = pick(itemFirst);
    return stated
      ? {
          kind: "membership",
          item: stated.item,
          segment: stated.segment,
          ...asItemKind(stated.itemKind),
        }
      : undefined;
  }
  const segmentFirst = splits(text, HOLDS_VERBS).map(([left, right]) => {
    const segment = segmentName(left, slots);
    const item = itemName(right, slots);
    if (!item || !segment) return undefined;
    return {
      item: item.value,
      segment: segment.value,
      itemKind: item.kind,
      marked: segment.marked || item.marked || (item.quoted && segment.quoted),
    };
  });
  const found = pick(itemFirst) ?? pick(segmentFirst);
  return found
    ? {
        kind: "membership",
        item: found.item,
        segment: found.segment,
        ...asItemKind(found.itemKind),
      }
    : undefined;
}

const LIST_LEAD =
  "(?:which|what)|(?:list|show(?:\\s+me)?|get)(?:\\s+(?:all|the|all\\s+the))?";

const KIND_PLURAL =
  "((?:work)?flows|tool-?tips|launchers|announcements|validations|checklists)";
const SEGMENT_MEMBERS = [
  new RegExp(
    `^(?:${LIST_LEAD})\\s+${KIND_PLURAL}\\s+(?:(?:are|is)\\s+)?(?:${IN_VERBS}|of)\\s+(.+)$`,
    "i",
  ),
  new RegExp(
    `^(?:which|what)\\s+${KIND_PLURAL}\\s+(?:does|do)\\s+(.+?)\\s+(?:include|contain|have|list|hold)$`,
    "i",
  ),
];
const ITEM_SEGMENTS = [
  new RegExp(
    `^(?:which|what)\\s+segments?\\s+(?:is|are|does|do)\\s+(.+?)\\s+(?:${IN_VERBS}|belong\\s+to)$`,
    "i",
  ),
  new RegExp(
    `^(?:which|what)\\s+segments?\\s+(?:${HOLDS_VERBS})\\s+(.+)$`,
    "i",
  ),
  /^(?:list|show(?:\s+me)?)\s+(?:the\s+)?segments\s+(?:of|for)\s+(.+)$/i,
];
const SHOW = /^(?:show(?:\s+me)?|get|open|display|find)\s+(.+)$/i;
const SHOW_BARE = /^show(?:\s+me)?\s/i;
const WHAT_IS = /^what\s+is\s+(?:the\s+)?((?:work)?flow\s+.+)$/i;
const ENVIRONMENT =
  /^(?:which|what)\s+(?:apty\s+)?environment\s+(?:am\s+i\s+(?:on|in|using)|is\s+(?:this|the|my)\s+(?:tab|page|site|(?:apty\s+)?client)(?:\s+(?:on|in|using|loading|loaded))?|(?:is|does)\s+(?:this|the|my)\s+(?:tab|page|site|(?:apty\s+)?client)\s+(?:use|load))$/i;
const HIDDEN_LIST = [
  /^(?:list|show(?:\s+me)?|get)\s+(?:all\s+)?(?:the\s+)?hidden\s+(?:work)?flows$/i,
  /^(?:which|what)\s+(?:work)?flows\s+are\s+(?:hidden\s+(?:from|in)|not\s+(?:visible|shown|showing)\s+in)\s+(?:the\s+)?widget$/i,
];
const HIDDEN_ONE =
  /^is\s+(.+?)\s+hidden(?:\s+(?:from|in)\s+(?:the\s+)?widget)?$/i;

/**
 * "What is the restriction pattern", "what's the workflow wait time set
 * to", "show the environment URLs": the setting's value from the files. A
 * "where" or "how" question stays with the model.
 */
const ADMIN_SETTING =
  /^(?:what(?:'s|\s+is|\s+are)|which\s+(?:is|are)|show(?:\s+me)?|list|tell\s+me)\s+(.+?)(?:\s+(?:set\s+to|set|configured(?:\s+to)?|now))?$/i;

/** The lookup a message asks for, or undefined (K28, F1: a small parser, precision first). */
export function routeLookup(input: string): LookupQuestion | undefined {
  const reference = fileQuestion(input);
  if (reference) return reference;
  const cleaned = cleanQuestion(input);
  if (!cleaned) return undefined;
  const { text, slots } = cleaned;
  if (ENVIRONMENT.test(text)) return { kind: "environment" };
  const settingPhrase = ADMIN_SETTING.exec(text)?.[1];
  const setting = settingPhrase ? adminSettingNamed(settingPhrase) : undefined;
  if (setting) return { kind: "adminSetting", setting };
  if (HIDDEN_LIST.some((pattern) => pattern.test(text))) {
    return { kind: "hidden" };
  }
  const hiddenOne = HIDDEN_ONE.exec(text);
  if (hiddenOne?.[1]) {
    const item = itemName(hiddenOne[1], slots);
    return item && (item.marked || item.quoted)
      ? { kind: "hidden", item: item.value }
      : undefined;
  }
  for (const pattern of ITEM_SEGMENTS) {
    const match = pattern.exec(text);
    const item = match?.[1] ? itemName(match[1], slots) : undefined;
    if (item) {
      return {
        kind: "itemSegments",
        item: item.value,
        ...asItemKind(item.kind),
      };
    }
  }
  for (const pattern of SEGMENT_MEMBERS) {
    const match = pattern.exec(text);
    const segment = match?.[2] ? segmentName(match[2], slots) : undefined;
    if (segment) {
      return {
        kind: "segmentMembers",
        segment: segment.value,
        ...asItemKind(kindOfMark(match?.[1] ?? "")),
      };
    }
  }
  const asMember = membership(cleaned);
  if (asMember) return asMember;
  const shown = (SHOW.exec(text) ?? WHAT_IS.exec(text))?.[1];
  const item = shown ? itemName(shown, slots) : undefined;
  if (!item) return undefined;
  if (item.marked || item.quoted) {
    return { kind: "show", item: item.value, ...asItemKind(item.kind) };
  }
  const bare =
    SHOW_BARE.test(text) &&
    TITLE_CASE.test(item.value) &&
    !cleaned.namedFile &&
    !NOT_CONTENT_WORD.test(item.value) &&
    !NOT_A_BARE_NAME.test(item.value);
  return bare ? { kind: "show", item: item.value } : undefined;
}

/**
 * A name as it is compared: lower case, punctuation and spacing ignored.
 * @internal exported for tests
 */
export function normalizedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export type LookupSource = "client" | "cdn" | "capture";

/** A table column, named in the panel's language. */
export type LookupColumn =
  | "workflow"
  | "item"
  | "segment"
  | "listed"
  | "segmentOn"
  | "hidden"
  | "environment"
  | "id"
  | "field"
  | "value"
  | "version"
  | "file"
  | "holds"
  | "scope";

/** A cell the panel words itself: a yes, no or not-in-the-files, or a field name. */
export type LookupWord =
  | "@yes"
  | "@no"
  | "@unknown"
  | "@none"
  | "@notRead"
  | "@name"
  | "@id"
  | "@hidden"
  | "@segments";

/** What the headline says, as a key and its values; `headline` is its English for the transcript. */
export interface LookupMessage {
  key:
    | "member"
    | "notMember"
    | "show"
    | "hiddenNone"
    | "hiddenSome"
    | "itemHidden"
    | "itemNotHidden"
    | "segmentMembers"
    | "segmentEmpty"
    | "itemSegments"
    | "itemSegmentsNone"
    | "environment"
    | "environmentUnknown4x"
    | "environmentNone"
    | "environmentNotListed"
    | "environmentGiven"
    | "adminSetting"
    | "adminSettingUnset"
    | "adminSettingOtherVersion"
    | "itemNotFound"
    | "segmentNotFound"
    | "itemAmbiguous"
    | "segmentAmbiguous"
    | "versionUnknown"
    | "clientNotConnected"
    | "fileNotReported"
    | "fileUnread"
    | "segmentsDoNotList"
    | "fileMeaning"
    | "fileOtherVersion"
    | "whatToCopy";
  values: Record<string, string | number>;
}

/**
 * K28, F2: one of several same-named workflows or segments (or, F3, the
 * two Apty versions), with what tells it apart and its answer, so the SE
 * picks it with one click and no new request.
 */
export interface LookupChoice {
  id: string;
  name: string;
  active?: boolean;
  hidden?: boolean;
  /** A segment's workflow count. */
  workflows?: number;
  /** The choice in English, as the transcript gives it. */
  label: string;
  answer: LookupResult;
}

export interface LookupResult {
  kind: "lookup";
  question: LookupQuestion["kind"];
  /** The question as routed, to answer it again from other evidence. */
  asked: LookupQuestion;
  aptyVersion: "4.x" | "5.x" | "unknown";
  source: LookupSource;
  /** answered; ambiguous (one question to the SE); not_found; no_files. */
  status: "answered" | "ambiguous" | "not_found" | "no_files";
  headline: string;
  message: LookupMessage;
  columns: LookupColumn[];
  rows: string[][];
  /** With `ambiguous`: what to ask, and the choices. */
  ask?: {
    what: "workflow" | "item" | "segment" | "version";
    options: LookupChoice[];
  };
  /** K28, F3: the files are not there yet; offer Get the evidence and a tab reload. */
  offerEvidence?: boolean;
  /** The files read, by name. */
  files: string[];
  /** K27, F4: the site, as a key; shown in the panel only. */
  siteKey?: string;
}

interface Item {
  id: string;
  names: string[];
  /** Workflows only: whether the widget hides it. */
  hidden?: boolean;
}

interface Segment {
  id: string;
  name: string;
  members: string[];
  /**
   * 5.x only: the 4.x segment has no `isActive`
   * (apty-assist:player3.0/src/shared/types/segment.types.ts:31-36@bbb4cbc5);
   * undefined where the files do not say.
   */
  active?: boolean;
}

type Version = "4.x" | "5.x";

const ITEM_KINDS = Object.keys(KINDS) as ContentKind[];

/** Every content file a lookup reads, in either version: each kind's, the segments and the environments. */
export const LOOKUP_FILES = [
  ...new Set([
    ...ITEM_KINDS.flatMap((kind) => [
      kindFiles("5.x", kind).file,
      kindFiles("4.x", kind).file,
    ]),
    "segment.json",
    "segments.json",
    "app-urls.json",
    "app-data.json",
  ]),
];

function itemsOf(
  evidence: ClientEvidence,
  version: Version,
  kind: ContentKind,
): Item[] {
  if (kind === "workflow" && version === "4.x") {
    return records(jsonOf(evidence, "flow.json")).map((flow) => ({
      id: String(flow.id ?? ""),
      names: flowNames(flow),
      hidden: Boolean(flow.hideInWidget),
    }));
  }
  if (kind === "workflow") {
    return records(jsonOf(evidence, "workflow.json")).map((item) => ({
      id: text(item.sourceId) ?? text(item.id) ?? "",
      names: namesOf(item),
      hidden: item.hideFromWidget === true,
    }));
  }
  const spec = kindFiles(version, kind);
  return records(jsonOf(evidence, spec.file)).map((item) => ({
    id:
      version === "4.x"
        ? String(item.id ?? "")
        : (text(item.sourceId) ?? text(item.id) ?? ""),
    names: spec.names(item),
  }));
}

function segmentsOf(
  evidence: ClientEvidence,
  version: Version,
  kind: ContentKind,
): Segment[] {
  const field = kindFiles(version, kind).segmentField ?? "";
  if (version === "4.x") {
    return records(jsonOf(evidence, "segments.json")).map((s: Rec) => ({
      id: String(s.id ?? ""),
      name: text(s.name) ?? String(s.id ?? ""),
      members: (Array.isArray(s[field]) ? (s[field] as unknown[]) : []).map(
        String,
      ),
    }));
  }
  return records(jsonOf(evidence, "segment.json")).map((s: Rec) => ({
    id: text(s.id) ?? "",
    name: text(s.name) ?? text(s.id) ?? "",
    members: texts(s[field]),
    active: typeof s.isActive === "boolean" ? s.isActive : undefined,
  }));
}

const ANY_ITEM = { noun: "item", nouns: "items", Nouns: "Items" };

/** The words for a kind of item in the answer's text. */
function nounsOf(kind: ContentKind) {
  const noun = KINDS[kind].label;
  return {
    noun,
    nouns: `${noun}s`,
    Nouns: `${noun.charAt(0).toUpperCase()}${noun.slice(1)}s`,
  };
}

/** By id when the SE picked one; else by exact name, ignoring case and punctuation; then by a name that holds it. */
function find<T extends { id: string }>(
  all: T[],
  wanted: string,
  id: string | undefined,
  namesOfIt: (item: T) => string[],
): T[] {
  if (id !== undefined) return all.filter((item) => item.id === id);
  const key = normalizedName(wanted);
  if (!key) return [];
  const exact = all.filter((item) =>
    namesOfIt(item).some((name) => normalizedName(name) === key),
  );
  if (exact.length > 0) return exact;
  return all.filter((item) =>
    namesOfIt(item).some((name) => normalizedName(name).includes(key)),
  );
}

const first = (item: Item) => item.names[0] ?? item.id;
const yesNo = (value: boolean | undefined): LookupWord =>
  value === undefined ? "@unknown" : value ? "@yes" : "@no";
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function sourceOf(evidence: ClientEvidence): LookupSource {
  return evidence.fromCdn ? "cdn" : evidence.fromCapture ? "capture" : "client";
}

const ENGLISH: Record<
  LookupMessage["key"],
  (v: Record<string, string | number>) => string
> = {
  member: (v) => `"${v.item}" is in the "${v.segment}" segment.`,
  notMember: (v) => `"${v.item}" is not in the "${v.segment}" segment.`,
  show: (v) => `"${v.item}" in ${v.file}.`,
  segmentsDoNotList: (v) =>
    `Apty ${v.version}'s segments do not list ${v.nouns}.`,
  hiddenNone: (v) => `No workflow in ${v.file} is hidden from the widget.`,
  hiddenSome: (v) =>
    `${v.count} of ${v.total} workflows are hidden from the widget.`,
  itemHidden: (v) => `"${v.item}" is hidden from the widget.`,
  itemNotHidden: (v) => `"${v.item}" is not hidden from the widget.`,
  segmentMembers: (v) =>
    `The "${v.segment}" segment lists ${plural(Number(v.count), String(v.noun))}.`,
  segmentEmpty: (v) => `The "${v.segment}" segment lists no ${v.noun}.`,
  itemSegments: (v) =>
    `"${v.item}" is listed in ${plural(Number(v.count), "segment")}.`,
  itemSegmentsNone: (v) => `No segment lists "${v.item}".`,
  environment: (v) => `This tab's Apty Client loaded the ${v.env} environment.`,
  environmentUnknown4x: () =>
    "The 4.x content files do not name the environment.",
  environmentNone: () => "The content files' path names no environment.",
  environmentNotListed: () =>
    "The environment in the content files' path is not in app-urls.json.",
  environmentGiven: (v) =>
    `The checks use the environment you gave, ${v.env}; app-urls.json is not read.`,
  adminSetting: (v) =>
    `${v.setting}, as published: ${plural(Number(v.count), "value")}.`,
  adminSettingUnset: (v) => `${v.setting} is not set in ${v.file}.`,
  adminSettingOtherVersion: (v) =>
    `The Agent does not read ${v.setting} for Apty ${v.version}.`,
  itemNotFound: (v) => `No ${v.noun} named "${v.item}" is in ${v.file}.`,
  segmentNotFound: (v) => `No segment named "${v.segment}" is in ${v.file}.`,
  itemAmbiguous: (v) => `${v.count} ${v.nouns} match "${v.item}". Which one?`,
  segmentAmbiguous: (v) =>
    `${v.count} segments match "${v.segment}". Which one?`,
  versionUnknown: () => "Which Apty version does this tenant run?",
  clientNotConnected: () =>
    "The Apty Client is not connected, so its content files cannot be read.",
  fileNotReported: (v) => `The Apty Client has not reported ${v.file} yet.`,
  fileUnread: (v) => `${v.file} could not be read (${v.status}).`,
  fileMeaning: (v) => `What ${v.file} holds.`,
  fileOtherVersion: (v) => `Apty ${v.version} does not use ${v.file}.`,
  whatToCopy: () =>
    "What to copy before you hand this over. Leave out customer data.",
};

const ok = (evidence: ClientEvidence, name: string) =>
  evidence.files[name]?.status === "ok";

/**
 * K28, F3: the version the files tell, else the one whose files are
 * present, else undefined (both or neither: ask).
 */
function versionOf(
  evidence: ClientEvidence,
  asked: Version | undefined,
): Version | undefined {
  if (asked) return asked;
  const told = playerVersionOf(evidence);
  if (told !== "unknown") return told;
  const four = ok(evidence, "flow.json") || ok(evidence, "segments.json");
  const five = ok(evidence, "workflow.json") || ok(evidence, "segment.json");
  if (four === five) return undefined;
  return four ? "4.x" : "5.x";
}

/** The answer to `question` from the content files in `evidence`. */
export function answerLookup(
  question: LookupQuestion,
  evidence: ClientEvidence,
): LookupResult {
  const version = versionOf(evidence, question.version);
  if (question.kind === "fileMeaning" || question.kind === "whatToCopy") {
    return answerFileQuestion(question, version ?? "unknown");
  }
  const result = (
    status: LookupResult["status"],
    key: LookupMessage["key"],
    values: Record<string, string | number>,
    files: string[],
    columns: LookupColumn[] = [],
    rows: string[][] = [],
    extra: Pick<LookupResult, "ask" | "offerEvidence"> = {},
  ): LookupResult => ({
    kind: "lookup",
    question: question.kind,
    asked: question,
    aptyVersion: version ?? "unknown",
    source: sourceOf(evidence),
    status,
    headline: ENGLISH[key](values),
    message: { key, values },
    columns,
    rows,
    ...extra,
    files,
  });
  const choose = (
    what: "workflow" | "item" | "segment",
    key: "itemAmbiguous" | "segmentAmbiguous",
    values: Record<string, string | number>,
    files: string[],
    options: Array<Omit<LookupChoice, "label" | "answer">>,
    pick: (id: string) => LookupQuestion,
  ) =>
    result("ambiguous", key, values, files, [], [], {
      ask: {
        what,
        options: options.map((option) => ({
          ...option,
          label: choiceLabel(option),
          answer: answerLookup(pick(option.id), evidence),
        })),
      },
    });
  const missing = (file: string, files: string[]) => {
    if (!evidence.connection.ok) {
      return result("no_files", "clientNotConnected", {}, files, [], [], {
        offerEvidence: true,
      });
    }
    const loaded = evidence.files[file];
    if (!loaded || loaded.status === "not_observed") {
      return result("no_files", "fileNotReported", { file }, files, [], [], {
        offerEvidence: true,
      });
    }
    const status = loaded.httpStatus
      ? `${loaded.status} ${loaded.httpStatus}`
      : loaded.status;
    return result("no_files", "fileUnread", { file, status }, files);
  };

  if (question.kind === "environment") {
    if (version === "4.x") {
      return result("not_found", "environmentUnknown4x", {}, []);
    }
    // WP15: the SE gave all three IDs, so app-urls.json is not read.
    if (evidence.idsGiven) {
      return result(
        "answered",
        "environmentGiven",
        { env: evidence.idsGiven.environmentId },
        [],
      );
    }
    if (!evidence.envId) return result("not_found", "environmentNone", {}, []);
    const id = evidence.envId.replace(/^env-/, "");
    const env = records(jsonOf(evidence, "app-urls.json"))
      .flatMap((app) => records(app.environments))
      .find((e) => e.id === id);
    if (!env) {
      return result("not_found", "environmentNotListed", {}, ["app-urls.json"]);
    }
    const name = text(env.name) ?? id;
    return result(
      "answered",
      "environment",
      { env: name },
      ["app-urls.json"],
      ["environment", "id"],
      [[name, id]],
    );
  }

  if (!version) {
    if (!evidence.connection.ok) {
      return result("no_files", "clientNotConnected", {}, [], [], [], {
        offerEvidence: true,
      });
    }
    return result("ambiguous", "versionUnknown", {}, [], [], [], {
      ask: {
        what: "version",
        options: (["4.x", "5.x"] as const).map((v) => ({
          id: v,
          name: `Apty ${v}`,
          label: `Apty ${v}`,
          answer: answerLookup({ ...question, version: v }, evidence),
        })),
      },
    });
  }

  if (question.kind === "adminSetting") {
    const setting = ADMIN_SETTINGS[question.setting];
    const screen = setting.screen[version];
    const path = setting.path[version];
    if (!screen || !path) {
      return result(
        "not_found",
        "adminSettingOtherVersion",
        { setting: setting.name, version },
        [],
      );
    }
    const file = path.slice(0, path.indexOf(":"));
    const files = [...new Set([file, "app-data.json"])];
    for (const name of files) {
      if (!ok(evidence, name)) return missing(name, files);
    }
    const values = setting.read(evidence, version);
    const note = setting.note?.[version];
    const noteRows = note ? [["", note]] : [];
    if (values.length === 0) {
      return result(
        "answered",
        "adminSettingUnset",
        { setting: setting.name, file },
        files,
        ["field", "value"],
        [
          [`Admin: ${screen}`, "@none"],
          [path, "@none"],
          ...(setting.unset?.[version]
            ? [["", `Unset, the player uses ${setting.unset[version]}`]]
            : []),
          ...noteRows,
        ],
      );
    }
    return result(
      "answered",
      "adminSetting",
      { setting: setting.name, count: values.length },
      files,
      ["field", "value"],
      [
        ...values.map((value, i) => [
          i === 0 ? `Admin: ${screen}` : "",
          value.slice(0, 300),
        ]),
        [path, ""],
        ...noteRows,
      ],
    );
  }

  const kind = question.itemKind ?? "workflow";
  const words = nounsOf(kind);
  const itemFile = kindFiles(version, kind).file;
  const segmentFile = SEGMENT_FILE[version];
  const listsKind = kindFiles(version, kind).segmentField !== undefined;
  const segments = ok(evidence, segmentFile)
    ? segmentsOf(evidence, version, kind)
    : undefined;
  const itemColumn: LookupColumn = kind === "workflow" ? "workflow" : "item";
  const notListed = (files: string[]) =>
    result("not_found", "segmentsDoNotList", { version, ...words }, files);

  const segmentAsked = (
    wanted: string,
    files: string[],
    then: (segment: Segment) => LookupResult,
  ): LookupResult => {
    if (!segments) return missing(segmentFile, files);
    if (!listsKind) return notListed(files);
    const matches = find(segments, wanted, question.segmentId, (s) => [s.name]);
    if (matches.length === 0) {
      return result(
        "not_found",
        "segmentNotFound",
        { segment: wanted, file: segmentFile },
        files,
      );
    }
    if (matches.length > 1) {
      return choose(
        "segment",
        "segmentAmbiguous",
        { count: matches.length, segment: wanted },
        files,
        matches.map((s) => ({
          id: s.id,
          name: s.name,
          ...(s.active === undefined ? {} : { active: s.active }),
          ...(kind === "workflow" ? { workflows: s.members.length } : {}),
        })),
        (segmentId) => ({ ...question, segmentId }),
      );
    }
    return then(matches[0] as Segment);
  };

  if (question.kind === "segmentMembers") {
    const files = [segmentFile, itemFile];
    return segmentAsked(question.segment, files, (segment) => {
      const items = ok(evidence, itemFile)
        ? itemsOf(evidence, version, kind)
        : [];
      const nameOfId = (id: string) => {
        const item = items.find((i) => i.id === id);
        return item ? first(item) : id;
      };
      return segment.members.length === 0
        ? result(
            "answered",
            "segmentEmpty",
            { segment: segment.name, ...words },
            files,
          )
        : result(
            "answered",
            "segmentMembers",
            { segment: segment.name, count: segment.members.length, ...words },
            files,
            [itemColumn, "id"],
            segment.members.map((id) => [nameOfId(id), id]),
          );
    });
  }

  if (!ok(evidence, itemFile)) return missing(itemFile, [itemFile]);
  const items = itemsOf(evidence, version, kind);

  if (question.kind === "hidden" && question.item === undefined) {
    const hidden = items.filter((item) => item.hidden);
    return hidden.length === 0
      ? result("answered", "hiddenNone", { file: itemFile }, [itemFile])
      : result(
          "answered",
          "hiddenSome",
          { count: hidden.length, total: items.length },
          [itemFile],
          ["workflow", "id"],
          hidden.map((item) => [first(item), item.id]),
        );
  }

  const wantedItem = question.item ?? "";
  const matches = find(
    items,
    wantedItem,
    question.itemId,
    (item) => item.names,
  );
  if (
    matches.length === 0 &&
    !question.itemKind &&
    question.kind !== "hidden"
  ) {
    const other = otherKindsNaming(evidence, version, wantedItem);
    const [only] = other;
    if (other.length === 1 && only) {
      return answerLookup(
        { ...question, itemKind: only.kind, itemId: only.item.id },
        evidence,
      );
    }
    if (other.length > 1) {
      return result(
        "ambiguous",
        "itemAmbiguous",
        { count: other.length, item: wantedItem, ...ANY_ITEM },
        [
          itemFile,
          ...new Set(other.map((o) => kindFiles(version, o.kind).file)),
        ],
        [],
        [],
        {
          ask: {
            what: "item",
            options: other.map(({ kind: k, item }) => {
              const asked = { ...question, itemKind: k, itemId: item.id };
              return {
                id: item.id,
                name: first(item),
                label: `${first(item)} (${KINDS[k].label}, ${item.id})`,
                answer: answerLookup(asked, evidence),
              };
            }),
          },
        },
      );
    }
  }
  if (matches.length === 0) {
    return result(
      "not_found",
      "itemNotFound",
      { item: wantedItem, file: itemFile, ...words },
      [itemFile],
    );
  }
  if (matches.length > 1) {
    return choose(
      kind === "workflow" ? "workflow" : "item",
      "itemAmbiguous",
      { count: matches.length, item: wantedItem, ...words },
      [itemFile],
      matches.map((item) => ({
        id: item.id,
        name: first(item),
        ...(item.hidden === undefined ? {} : { hidden: item.hidden }),
      })),
      (itemId) => ({ ...question, itemId }),
    );
  }
  const item = matches[0] as Item;

  if (question.kind === "hidden") {
    return result(
      "answered",
      item.hidden ? "itemHidden" : "itemNotHidden",
      { item: first(item) },
      [itemFile],
      ["workflow", "id", "hidden"],
      [[first(item), item.id, yesNo(item.hidden)]],
    );
  }

  if (question.kind === "itemSegments") {
    const files = [itemFile, segmentFile];
    if (!segments) return missing(segmentFile, files);
    if (!listsKind) return notListed(files);
    const listing = segments.filter((s) => s.members.includes(item.id));
    return listing.length === 0
      ? result("answered", "itemSegmentsNone", { item: first(item) }, files)
      : result(
          "answered",
          "itemSegments",
          { item: first(item), count: listing.length },
          files,
          ["segment", "id", "segmentOn"],
          listing.map((s) => [s.name, s.id, yesNo(s.active)]),
        );
  }

  if (question.kind === "show") {
    const listing =
      listsKind && segments
        ? segments.filter((s) => s.members.includes(item.id))
        : undefined;
    return result(
      "answered",
      "show",
      { item: first(item), file: itemFile },
      [itemFile, ...(segments ? [segmentFile] : [])],
      ["field", "value"],
      [
        ["@name", first(item)],
        ["@id", item.id],
        ...(item.hidden === undefined ? [] : [["@hidden", yesNo(item.hidden)]]),
        [
          "@segments",
          listing === undefined
            ? "@notRead"
            : listing.map((s) => s.name).join(", ") || "@none",
        ],
      ],
    );
  }

  return segmentAsked(question.segment, [itemFile, segmentFile], (segment) => {
    const listed = segment.members.includes(item.id);
    return result(
      "answered",
      listed ? "member" : "notMember",
      { item: first(item), segment: segment.name },
      [itemFile, segmentFile],
      [itemColumn, "segment", "listed", "segmentOn"],
      [[first(item), segment.name, yesNo(listed), yesNo(segment.active)]],
    );
  });
}

/** Items of the other kinds a name matches, for a question that named no kind. */
function otherKindsNaming(
  evidence: ClientEvidence,
  version: Version,
  wanted: string,
): Array<{ kind: ContentKind; item: Item }> {
  return ITEM_KINDS.filter((k) => k !== "workflow").flatMap((k) =>
    ok(evidence, kindFiles(version, k).file)
      ? find(
          itemsOf(evidence, version, k),
          wanted,
          undefined,
          (i) => i.names,
        ).map((item) => ({ kind: k, item }))
      : [],
  );
}

/** "Managers (s-2, inactive, 1 workflow)": what tells same-named choices apart. */
function choiceLabel(choice: Omit<LookupChoice, "label" | "answer">): string {
  const parts = [
    choice.id,
    ...(choice.active === undefined
      ? []
      : [choice.active ? "active" : "inactive"]),
    ...(choice.hidden ? ["hidden"] : []),
    ...(choice.workflows === undefined
      ? []
      : [plural(choice.workflows, "workflow")]),
  ];
  return `${choice.name} (${parts.join(", ")})`;
}

/** The answer in plain text, as the session keeps it for the model's later turns. */
const WORDS: Record<LookupWord, string> = {
  "@yes": "yes",
  "@no": "no",
  "@unknown": "not in the files",
  "@none": "none",
  "@notRead": "not read",
  "@name": "name",
  "@id": "id",
  "@hidden": "hidden from the widget",
  "@segments": "segments that list it",
};

/** K29, B8: what the lookup read, in words, also when nothing was read. */
function lookupHeading(result: LookupResult): string {
  if (result.message.key === "clientNotConnected") {
    return "Lookup: the Apty Client is not connected.";
  }
  if (result.aptyVersion === "unknown") {
    return "Lookup: the Apty version is not known.";
  }
  const files = result.files.length > 0 ? `${result.files.join(", ")}, ` : "";
  return `Lookup from the Apty ${result.aptyVersion} content files (${files}source ${result.source}):`;
}

export function lookupTranscript(result: LookupResult): string {
  const word = (cell: string) => WORDS[cell as LookupWord] ?? cell;
  const table = result.rows
    .map((row) =>
      row.map((cell, i) => `${result.columns[i]}: ${word(cell)}`).join("; "),
    )
    .join("\n");
  return [
    `${lookupHeading(result)} ${result.headline}`,
    table,
    result.ask
      ? `Ask the user which ${result.ask.what}: ${result.ask.options.map((o) => o.label).join("; ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
