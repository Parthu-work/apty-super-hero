/**
 * What a message stands for in its conversation: several problems in one
 * message, and a follow-up that leans on the last question ("what about the
 * other tooltip?", "I published it, check again"). Words only; no file or
 * page is read here.
 */
import {
  asksHowTo,
  hasKindWord,
  isAboutMigration,
  itemKindIn,
  KIND_NOUN,
  reportsProblem,
} from "./router.js";
import { type ContentKind, KINDS } from "./types.js";
import { kindSaid, subjectIn } from "./wide-wording.js";

const QUOTED =
  /["“”][^"“”\n]{2,80}["“”]|(?<=^|\s)['‘][^'’\n]{2,80}['’](?=$|[\s.,!?])/g;
/** Where one problem can end and another begin. */
const BETWEEN =
  /[.!?;\n]+\s+|\s*,?\s+(?:and|also|plus)(?:\s+(?:also|then|now))?\s+(?=(?:the|our|my|a|an|all|some|no|it|there|nothing|["“\uE000]|[\w-]+\s+(?:tool-?tips?|launchers?|(?:work)?flows?|announcements?|validations?|checklists?|widgets?))\b|["“\uE000])/gi;
const MOST_PROBLEMS = 3;
const WIDGET_GONE =
  /\b(?:widget|apty)\b[^.?!]*\b(?:missing|gone|not|never|no longer|disappeared)\b|\bwidget\b[^.?!]*n't\b/i;

const subjectOf = (clause: string) => {
  const lower = clause.toLowerCase();
  return itemKindIn(clause) ?? kindSaid(lower) ?? subjectIn(lower);
};

/**
 * The problems a message reports, each as a question of its own, when they
 * are about different things; otherwise the message. A widget that is not
 * there comes first: nothing else of Apty can show without it.
 */
export function problemsIn(message: string): string[] {
  const names: string[] = [];
  const held = message.replace(QUOTED, (name) => {
    names.push(name);
    return `\uE000${names.length - 1}\uE001`;
  });
  const clauses = held.split(BETWEEN).filter((c) => c.trim());
  if (clauses.length < 2 || asksHowTo(message)) return [message];
  const problems: Array<{ text: string; about?: string }> = [];
  for (const clause of clauses) {
    const about = subjectOf(clause);
    const own = about !== undefined && reportsProblem(clause);
    const last = problems.at(-1);
    if (own && (!last || (last.about !== undefined && last.about !== about))) {
      problems.push({ text: clause, about });
    } else if (last) {
      last.text += ` and ${clause}`;
      if (own) last.about ??= about;
    } else {
      problems.push({ text: clause });
    }
  }
  const [lead, next] = problems;
  if (lead && next && lead.about === undefined) {
    next.text = `${lead.text}. ${next.text}`;
    problems.shift();
  }
  if (problems.length < 2) return [message];
  const context =
    isAboutMigration(message) && "after migrating from 4.x to 5.x ";
  return problems
    .map(({ text }) =>
      text
        .replace(/\uE000(\d+)\uE001/g, (_, i) => names[Number(i)] ?? "")
        .trim()
        .replace(/^(?:also|and|plus)[, ]+/i, "")
        .replace(/[.;,]+$/, ""),
    )
    .map((text) =>
      context && !isAboutMigration(text) ? `${context}${text}` : text,
    )
    .sort((a, b) => Number(WIDGET_GONE.test(b)) - Number(WIDGET_GONE.test(a)))
    .slice(0, MOST_PROBLEMS);
}

/** The question a conversation last ran a check for. */
export interface LastQuestion {
  input: string;
  kind?: ContentKind | "widget";
  /** The item it was about, as published. */
  name?: string;
  /** It was answered with "Which item?". */
  askedWhich?: true;
}

export type FollowUp =
  /** The same question, read afresh. */
  | { is: "again" }
  /** The same problem of another item, or of another kind. */
  | {
      is: "about";
      kind?: ContentKind | "widget";
      name?: string;
      /** The name is one as written, by the SE or in the published content. */
      quoted?: true;
      other?: true;
    }
  /** Another problem of the same item. */
  | { is: "same-item"; lead: string; rest: string };

const LEAD =
  "(?:(?:ok(?:ay)?|right|yes|yep|thanks?|thank you|so|and|but|now|hi|great)[,. ]+)*";
const DONE =
  "(?:(?:i|we|they|it|that)(?:'ve|'s| have| has| is| was)? (?:just |now |already |also )*(?:re-?)?(?:published|fixed|changed|updated|saved|done|did|corrected|edited|enabled|added|removed|reloaded|refreshed|cleared|turned)\\b[^.?!]{0,60}?)";
const CHECK_AGAIN =
  "(?:(?:please |can you |could you )*(?:re-?check|re-?run|retry|(?:check|test|try|run|look)(?: it| that| this| the checks?)? (?:again|once more|now)|do (?:it|that) again|again)(?: please| now)?)";
const STILL =
  "(?:(?:it'?s? |it is |is it |that'?s )?still (?:the same|broken|happening|nothing|wrong|(?:not |doesn't |isn't |does not |is not )\\w+(?: up)?)|same (?:problem|issue|thing|result)(?: still| again)?)";
const HERE =
  "(?:(?:and |what about |how about )*(?:on )?(?:this|the current) (?:page|tab|screen|site|url)|(?:and )?(?:here|now))";
const AGAIN = new RegExp(
  `^${LEAD}(?:${DONE}(?:[,.;!]* *(?:and |then |but |so )*(?:${CHECK_AGAIN}|${STILL}))?|${CHECK_AGAIN}|${STILL}|${HERE})$`,
);
const ASKS_ABOUT =
  /^(?:(?:ok(?:ay)?|and|now|so|but)[,. ]+)*(?:(?:what|how) about|what of|(?:the )?same (?:question |thing |problem |issue |check )?(?:for|with|on)|and|now|check|also)\s+(.{2,80}?)(?:\s+(?:too|as well|now|then|instead))?$/i;
const OTHER = /\b(?:other|others|another|second|next|remaining|rest)\b/i;
const FILLER =
  /\b(?:the|my|our|a|an|other|others|another|second|next|remaining|rest|of|one|ones|item)\b/gi;
const PRONOUN =
  /^(?:(?:and|but|so|now|also|plus)[, ]+)*((?:why |when |how come |sometimes )?(?:(?:does|is|do|did|won't|doesn't|isn't|can't) )?)(?:it|this one|that one)\b(?!'s? (?:is )?(?:ok|fine|working)\b)/i;
const KIND_WORD = new RegExp(`\\b(?:${KIND_NOUN})\\b`, "gi");

const spoken = (message: string) =>
  message
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .trim()
    .replace(/[.?!\s]+$/, "");

/** What a message means after the last question, or undefined when it stands on its own. */
export function followUpIn(
  message: string,
  last: LastQuestion,
): FollowUp | undefined {
  const lower = spoken(message);
  if (AGAIN.test(lower)) return { is: "again" };
  const trimmed = message.trim().replace(/[.?!\s]+$/, "");
  const widget = /\bwidget\b/i.test(trimmed);
  const asked = ASKS_ABOUT.exec(trimmed)?.[1];
  if (asked && !reportsProblem(asked)) {
    const kind = widget ? ("widget" as const) : itemKindIn(asked);
    const quoted = asked.match(QUOTED)?.[0];
    const said = (quoted ?? asked.replace(KIND_WORD, " "))
      .replace(/["“”]/g, "")
      .trim();
    const name =
      quoted || said.replace(FILLER, " ").trim()
        ? said.replace(/^(?:the|my|our)\s+/i, "").replace(/\s+/g, " ")
        : undefined;
    const other = !quoted && OTHER.test(asked);
    const open = /\b(?:(?:what|how) about|same)\b/.test(lower);
    if (kind === "widget") return { is: "about", kind };
    if (kind || quoted || other || (open && name)) {
      return {
        is: "about",
        ...(kind ? { kind } : {}),
        ...(other ? { other: true as const } : name ? { name } : {}),
        ...(quoted ? { quoted: true as const } : {}),
      };
    }
  }
  const named = hasKindWord(trimmed) || widget;
  if (last.askedWhich && !named && !reportsProblem(trimmed)) {
    const words = trimmed.split(/\s+/).length;
    if (words <= 6) return { is: "about", name: trimmed.replace(/["“”]/g, "") };
  }
  if (!named && (last.name || last.kind === "widget")) {
    const at = PRONOUN.exec(trimmed);
    if (at && reportsProblem(trimmed)) {
      return {
        is: "same-item",
        lead: at[1] ?? "",
        rest: trimmed.slice(at[0].length).trim(),
      };
    }
  }
  return undefined;
}

const spokenKind = (kind: ContentKind | "widget") =>
  kind === "widget" ? "widget" : KINDS[kind].label;

/** The whole question a follow-up stands for: the last one, with its item or its problem replaced. */
export function questionOf(
  followUp: Exclude<FollowUp, { is: "again" }>,
  last: LastQuestion,
): string {
  if (followUp.is === "same-item") {
    const item =
      last.kind === "widget"
        ? "the widget"
        : `the "${last.name}"${last.kind ? ` ${spokenKind(last.kind)}` : ""}`;
    return `${followUp.lead}${item} ${followUp.rest}`;
  }
  const kind = followUp.kind ?? last.kind;
  const subject = [
    // Unquoted, a name nothing publishes is asked for, not called unpublished.
    followUp.name && (followUp.quoted ? `"${followUp.name}"` : followUp.name),
    kind && spokenKind(kind),
  ]
    .filter(Boolean)
    .join(" ");
  const at = last.name
    ? last.input.toLowerCase().indexOf(last.name.toLowerCase())
    : -1;
  const SLOT = "\uE000";
  const text =
    at >= 0 && last.name
      ? `${last.input.slice(0, at).replace(/["“'‘]$/, "")}${SLOT}${last.input
          .slice(at + last.name.length)
          .replace(/^["”'’]/, "")}`
      : last.input;
  const noun = `(?:${KIND_NOUN}|widget)`;
  const whole = text.includes(SLOT)
    ? text.replace(
        new RegExp(`(?:\\b${noun}\\s+)?${SLOT}(?:\\s+${noun}\\b)?`, "i"),
        subject,
      )
    : text.replace(new RegExp(`\\b${noun}\\b`, "i"), subject);
  return whole === last.input ? `${subject}: ${last.input}` : whole;
}
