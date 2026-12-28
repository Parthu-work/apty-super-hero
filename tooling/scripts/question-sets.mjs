/**
 * Asks sets of synthetic support questions of the two busy tenants
 * (tooling/golden/busy.mjs) with no AI key, and counts where each one ends:
 *
 *   node tooling/scripts/question-sets.mjs <set.json>... [--misses] [--json]
 *
 * A set is a list of `{ id, version, text, expect: { start, subject?, item?, topics? } }`.
 * Every item of the tenants shows as it should, so any stated cause is
 * false. `--misses` lists what did not start right; leave it out for a
 * held-out set, whose failures nobody may read before the set is retired.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { busyWorld } from "../golden/busy.mjs";
import { ask } from "../golden/engine.mjs";

const KIND = { knowledge: "knowledgeContent" };
const NOT_PUBLISHED =
  /^(?:CNV-02|C4X-02|FL4-F4-01|(?:TP|LN|AN|ON|KC|VD)4-D-42)$/;

const kindOf = (subject) => KIND[subject] ?? subject;
const stated = (answer) =>
  Object.entries(answer.rules)
    .filter(([, statuses]) => statuses.includes("issue"))
    .map(([id]) => id);

/** What the message started: a check, a question, a hand-off or the picker. */
function startOf(answer) {
  // A how-to the KB did not answer ends in its topic's card.
  const topic = answer.handoffId ?? answer.result?.handoff?.id;
  if (topic) return { start: "handoff", topic };
  if (answer.route === "guided_picker") return { start: "picker" };
  if (answer.route === "case_intake" || answer.result?.whichItem)
    return { start: "question", kind: answer.result?.whichItem?.kind };
  if (answer.route === "model" || answer.route === "ask_dapty_retry")
    return { start: "nothing" };
  const about = answer.symptoms ?? [];
  const has = (id) => about.includes(id);
  const subjects = [
    // The language check is the widget's: it decides the one the widget shows.
    ...(answer.route === "widget-not-visible" ||
    has("S-WIDGET") ||
    has("S-LOCALE")
      ? ["widget"]
      : []),
    ...(has("S-SCRIPT") ? ["script"] : []),
    ...(has("S-LOOK") ? ["look"] : []),
    ...(has("S-LAYER") ? ["layer"] : []),
    ...(answer.route === "logs-and-errors" ? ["logs"] : []),
  ];
  return {
    start: "check",
    kind: subjects.length > 0 && !answer.kind ? undefined : answer.kind,
    item: answer.item,
    subjects,
  };
}

const same = (a, b) => a?.trim().toLowerCase() === b?.trim().toLowerCase();

function isRight(expect, got) {
  const kind = kindOf(expect.subject);
  switch (expect.start) {
    case "handoff":
      return got.start === "handoff" && expect.topics.includes(got.topic);
    case "ask":
      return got.start === "question" || got.start === "picker";
    case "check_or_ask":
      return (
        (got.start === "check" || got.start === "question") && got.kind === kind
      );
    default:
      if (got.start !== "check") return false;
      return expect.item
        ? got.kind === kind && same(got.item, expect.item)
        : got.subjects.includes(kind);
  }
}

export async function scoreSet(questions) {
  const rows = [];
  for (const question of questions) {
    const answer = await ask(question.text, busyWorld(question.version), {
      guided: true,
    });
    const got = startOf(answer);
    const causes = stated(answer);
    rows.push({
      ...question,
      got,
      right: isRight(question.expect, got),
      causes,
      unpublished: causes.some((id) => NOT_PUBLISHED.test(id)),
    });
  }
  return rows;
}

const share = (n, of) => `${n}/${of} (${of ? Math.round((100 * n) / of) : 0}%)`;

export function summaryOf(rows) {
  const count = (list, test) => share(list.filter(test).length, list.length);
  const reachable = rows.filter((r) => r.expect.start !== "handoff");
  const out = rows.filter((r) => r.expect.start === "handoff");
  const named = rows.filter((r) => r.expect.item);
  return {
    "right start": count(rows, (r) => r.right),
    "right start, named item": count(named, (r) => r.right),
    "right start, no item named": count(
      reachable.filter((r) => !r.expect.item),
      (r) => r.right,
    ),
    "right hand-off topic": count(out, (r) => r.right),
    "wrong hand-off topic": count(
      out,
      (r) => r.got.start === "handoff" && !r.right,
    ),
    "page problem handed off": count(
      reachable,
      (r) => r.got.start === "handoff",
    ),
    // The healthy tenant's items really have no rule, no segment and no end
    // date, so for "everyone sees it" that is the true answer, not a false one.
    "states a false cause": count(rows, (r) =>
      r.causes.some((id) => !id.startsWith("OVR-")),
    ),
    "says nothing limits it": count(rows, (r) =>
      r.causes.some((id) => id.startsWith("OVR-")),
    ),
    "published item called unpublished": count(named, (r) => r.unpublished),
    "invented name called unpublished": count(
      rows.filter((r) => !r.expect.item),
      (r) => r.unpublished,
    ),
    "left to the picker": count(rows, (r) => r.got.start === "picker"),
    "nothing started": count(rows, (r) => r.got.start === "nothing"),
  };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const args = process.argv.slice(2);
  const files = args.filter((a) => !a.startsWith("--"));
  for (const file of files) {
    const rows = await scoreSet(JSON.parse(readFileSync(file, "utf8")));
    const summary = summaryOf(rows);
    if (args.includes("--json")) console.log(JSON.stringify(summary));
    else {
      console.log(`\n${file}`);
      for (const [what, value] of Object.entries(summary))
        console.log(`  ${what.padEnd(36)}${value}`);
    }
    if (args.includes("--misses"))
      for (const r of rows.filter((r) => !r.right || r.causes.length > 0))
        console.log(
          `- ${r.id} [${r.version}] ${r.text}\n    want ${JSON.stringify(r.expect)}\n    got  ${JSON.stringify(r.got)}${r.causes.length ? ` states ${r.causes}` : ""}`,
        );
  }
}
