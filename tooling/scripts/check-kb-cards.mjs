#!/usr/bin/env node
/**
 * Checks the KB cards the diagnosis rules cite against
 * `docs/development/kb-cards.json`, offline (ids and dates only, no card
 * text or title). It fails when:
 *
 * - a rule cites a page the list does not hold for its Apty version's space;
 * - a rule the list gives a card of its own cites another page, such as its
 *   version's fallback card;
 * - a listed card has neither a rule nor a `noRow` reason;
 * - a rule is neither cited by a card nor listed under `unmapped`
 *   ("partial: card id not yet mapped");
 * - a hand-off names a page that is not listed for it, or the reverse;
 * - a page id stands in the diagnosis source outside those files.
 *
 * Usage: node tooling/scripts/check-kb-cards.mjs
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SPACES = {
  "4.x": new Set(["A4PKH", "JA"]),
  "5.x": new Set(["A5PKH", "JA"]),
};
export const FALLBACK = { "4.x": "1509720308", "5.x": "1496842241" };
const APTY_DIR = "packages/browser-runtime/src/apty";
const CARD_FILES = {
  "4.x": `${APTY_DIR}/diagnosis/cards-4x.ts`,
  "5.x": `${APTY_DIR}/diagnosis/cards-5x.ts`,
};
const HANDOFFS = `${APTY_DIR}/diagnosis/handoffs.ts`;
const LABELS = "packages/agent-core/src/apty/coverage/rule-labels.ts";
export const KB_CARDS = "docs/development/kb-cards.json";
const PAGE_ID = /(?<!\d)1\d{9}(?!\d)/g;
/** Packs that answer for both versions; every other rule names its version in its prefix. */
const BOTH_VERSIONS = /^(?:SCR|LOG|OVR)-/;
const FOUR_X = /^(?:[A-Z]+4|W4X|C4X)-/;

/** `{ rules, pages }` a card file maps: the rule's own card, and the pages its packs pick from. */
export function readCardFile(source) {
  const constants = Object.fromEntries(
    [...source.matchAll(/const (\w+) = "(\d{10})";/g)].map((m) => [m[1], m[2]]),
  );
  const pages = Object.fromEntries(
    [...source.matchAll(/^ {2}(\w+): "(\d{10})",$/gm)].map((m) => [m[1], m[2]]),
  );
  const rules = {};
  for (const m of source.matchAll(/^ {2}"([A-Z0-9][\w-]+)":\s*([^,]+),$/gm)) {
    const value = m[2].trim();
    const id =
      /^"(\d{10})"$/.exec(value)?.[1] ??
      constants[value] ??
      pages[/^PAGE_5X\.(\w+)$/.exec(value)?.[1] ?? ""];
    if (!id) throw new Error(`${m[1]}: cannot read its card (${value})`);
    rules[m[1]] = id;
  }
  return {
    rules,
    pages: [...Object.values(pages), ...Object.values(constants)],
  };
}

/** `HANDOFF pageId` for each page a hand-off names. */
export function readHandoffs(source) {
  return [
    ...source.matchAll(/^ {4}id: "(\w+)",[\s\S]*?kbPageIds: \[([^\]]*)\]/gm),
  ].flatMap((m) =>
    (m[2].match(PAGE_ID) ?? []).map((page) => `${m[1]} ${page}`),
  );
}

export const versionsOf = (ruleId) =>
  BOTH_VERSIONS.test(ruleId)
    ? ["4.x", "5.x"]
    : [FOUR_X.test(ruleId) ? "4.x" : "5.x"];

const shapeOf = (card) => {
  const problems = [];
  const name = `card ${card.pageId}`;
  if (!/^\d{10}$/.test(card.pageId ?? "")) problems.push(`${name}: pageId`);
  if (!SPACES[card.version]) problems.push(`${name}: version`);
  if (card.verifiedAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(card.verifiedAt))
    problems.push(`${name}: verifiedAt is a date, or null when never checked`);
  const known = [
    "pageId",
    "space",
    "version",
    "verifiedAt",
    "citedBy",
    "noRow",
  ];
  for (const key of Object.keys(card)) {
    // A title or an excerpt would be KB text on disk.
    if (!known.includes(key)) problems.push(`${name}: unknown field ${key}`);
  }
  if (!Array.isArray(card.citedBy)) problems.push(`${name}: citedBy`);
  return problems;
};

function handoffProblems(listed, cited) {
  const problems = [];
  const keys = new Set(listed.map((h) => `${h.handoff} ${h.pageId}`));
  for (const key of cited)
    if (!keys.has(key)) problems.push(`hand-off ${key}: is not listed`);
  for (const entry of listed) {
    const key = `${entry.handoff} ${entry.pageId}`;
    if (Object.keys(entry).join() !== "pageId,space,handoff,verifiedAt")
      problems.push(`hand-off ${key}: has other fields`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.verifiedAt ?? ""))
      problems.push(`hand-off ${key}: is named but was never checked`);
    if (!SPACES["4.x"].has(entry.space) && !SPACES["5.x"].has(entry.space))
      problems.push(`hand-off ${key}: space ${entry.space}`);
    if (!cited.includes(key))
      problems.push(
        `hand-off ${key}: is listed, but handoffs.ts does not name it`,
      );
  }
  return problems;
}

/** Every problem between the rules' citations and the list; empty when they agree. */
export function cardProblems({
  list,
  cardFiles,
  ruleIds,
  handoffs = [],
  strayIds = [],
}) {
  const problems = list.cards.flatMap(shapeOf);
  if (problems.length > 0) return problems;
  const byKey = new Map();
  for (const card of list.cards) {
    const key = `${card.version} ${card.pageId}`;
    if (byKey.has(key)) problems.push(`card ${card.pageId}: listed twice`);
    byKey.set(key, card);
    if (list.routingPages.includes(card.pageId))
      problems.push(`card ${card.pageId}: is a routing page`);
    if (!SPACES[card.version].has(card.space))
      problems.push(
        `card ${card.pageId}: space ${card.space} is not one of ${card.version}`,
      );
    if (card.citedBy.length === 0 && !card.noRow)
      problems.push(
        `card ${card.pageId}: no rule cites it and it gives no noRow reason`,
      );
    if (card.citedBy.length > 0 && card.noRow)
      problems.push(`card ${card.pageId}: has both citedBy and noRow`);
    for (const rule of card.citedBy) {
      if (!ruleIds.includes(rule) || !versionsOf(rule).includes(card.version))
        problems.push(
          `card ${card.pageId}: ${rule} is not a ${card.version} rule`,
        );
    }
  }
  for (const [version, { rules, pages }] of Object.entries(cardFiles)) {
    for (const pageId of new Set([...pages, ...Object.values(rules)])) {
      const card = byKey.get(`${version} ${pageId}`);
      if (!card)
        problems.push(`${version}: page ${pageId} is cited but not listed`);
      else if (card.verifiedAt === null)
        problems.push(
          `${version}: page ${pageId} is cited but was never checked`,
        );
      else if (card.citedBy.length === 0)
        problems.push(
          `${version}: page ${pageId} is cited, but its citedBy is empty`,
        );
    }
    for (const [rule, pageId] of Object.entries(rules)) {
      if (!byKey.get(`${version} ${pageId}`)?.citedBy.includes(rule))
        problems.push(`card ${pageId}: citedBy does not name ${rule}`);
    }
    const reachable = new Set([...pages, ...Object.values(rules)]);
    const unmapped = new Set(list.unmapped[version]);
    for (const rule of ruleIds) {
      if (!versionsOf(rule).includes(version)) continue;
      const own = list.cards.filter(
        (c) => c.version === version && c.citedBy.includes(rule),
      );
      if (own.length === 0 && !unmapped.has(rule))
        problems.push(
          `${version} ${rule}: no card cites it and it is not under unmapped`,
        );
      if (own.length > 0 && unmapped.has(rule))
        problems.push(`${version} ${rule}: has a card and is under unmapped`);
      for (const card of own) {
        const cited = rules[rule];
        if (cited ? cited !== card.pageId : !reachable.has(card.pageId))
          problems.push(
            `${version} ${rule}: its card is ${card.pageId}, but it cites ${cited ?? `the fallback ${FALLBACK[version]}`}`,
          );
      }
    }
    for (const rule of unmapped) {
      if (!ruleIds.includes(rule) || !versionsOf(rule).includes(version))
        problems.push(`unmapped ${version} ${rule}: is not a ${version} rule`);
    }
  }
  problems.push(...handoffProblems(list.handoffs ?? [], handoffs));
  for (const stray of strayIds)
    problems.push(`${stray}: a page id outside the card files`);
  return problems;
}

const sourceFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    // Fixtures are test data, as the test files are.
    if (entry.isDirectory())
      return entry.name === "fixtures" ? [] : sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")
      ? [path]
      : [];
  });

/** Page ids quoted as values in the diagnosis source, outside the card files. */
function strayPageIds(root) {
  const allowed = new Set([...Object.values(CARD_FILES), HANDOFFS]);
  return sourceFiles(join(root, APTY_DIR))
    .filter((path) => !allowed.has(relative(root, path)))
    .flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          /["'`]1\d{9}["'`]/.test(line)
            ? [...line.matchAll(PAGE_ID)].map(
                (m) => `${relative(root, path)}:${i + 1} ${m[0]}`,
              )
            : [],
        ),
    );
}

export function checkRepository(root) {
  const read = (path) => readFileSync(join(root, path), "utf8");
  return cardProblems({
    list: JSON.parse(read(KB_CARDS)),
    cardFiles: Object.fromEntries(
      Object.entries(CARD_FILES).map(([version, path]) => [
        version,
        readCardFile(read(path)),
      ]),
    ),
    ruleIds: [...read(LABELS).matchAll(/^ {2}"([A-Z0-9][\w-]+)":/gm)].map(
      (m) => m[1],
    ),
    handoffs: readHandoffs(read(HANDOFFS)),
    strayIds: strayPageIds(root),
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const problems = checkRepository(root);
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (problems.length > 0) process.exit(1);
  const { cards, unmapped } = JSON.parse(
    readFileSync(join(root, KB_CARDS), "utf8"),
  );
  console.log(
    `KB cards: ${cards.length} listed, ${cards.filter((c) => c.citedBy.length > 0).length} cited; ${unmapped["4.x"].length + unmapped["5.x"].length} rules partial: card id not yet mapped.`,
  );
}
