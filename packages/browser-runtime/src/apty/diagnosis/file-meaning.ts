/**
 * Two questions answered with no file read: what one of the player's files
 * holds, from the request catalogue, and what to copy for a kind of
 * problem, from the support bundle's own field sets. Both follow the tab's
 * Apty version and give the two versions when it is not known.
 */
import type { AptyFileSpec, AptyVersion } from "@apty/agent-core";
import { filesOf } from "../replay/catalogue.js";
import type { LookupQuestion, LookupResult } from "./lookup.js";
import { type SupportField, supportFieldsFor } from "./support-fields.js";

export type CopyTopic =
  | "content"
  | "segments"
  | "widget"
  | "scripts"
  | "elements"
  | "dapty";

const VERSIONS: readonly AptyVersion[] = ["4.x", "5.x"];
/** The same content under the other version's name. */
const SAME_AS: ReadonlyArray<readonly [four: string, five: string]> = [
  ["flow.json", "workflow.json"],
  ["segments.json", "segment.json"],
  ["rules.json", "rule.json"],
  ["tags.json", "tag.json"],
  ["themes.json", "theme.json"],
  ["langs.json", "application-locales.json"],
  ["onboarding.json", "checklist.json"],
  ["flow-{workflowId}.json", "workflow-{workflowId}.json"],
];

function specNamed(version: AptyVersion, file: string) {
  return filesOf(version).find(
    (f) =>
      f.name === file ||
      (f.scope === "workflow" && file.startsWith(f.name.split("{")[0] ?? "\n")),
  );
}

const MEANING =
  /^\s*(?:(?:please )?(?:explain|describe)|what(?:'s| is| are| does| do)|what's in|tell me (?:what|about)|(?:the )?meaning of)\s+(?:is |are )?(?:the |a |this |apty's |in the )?(?:file |response of |response from |meaning of )?([\w{}-]+\.(?:json|js|css))(?:'s)?(?:\s+(?:file|response|request|call|body))*(?:\s+(?:is |are |used )?(?:means?|contains?|holds?|shows?|for|do|does|about|has|have|tells?(?: me)?))*[\s?.!]*$/i;

const COPY =
  /\b(?:what|which (?:details|files|logs|data|information|info|evidence))\b[^.?!]{0,30}\b(?:copy|collect|gather|send|attach|capture|provide|share|include)\b[^.?!]*/i;
const COPY_NOT = /\b(?:workflow|flow|step|item) (?:name|link|url)\b/;

const TOPICS: ReadonlyArray<readonly [CopyTopic, RegExp]> = [
  ["dapty", /\b(?:dapty|assistant)\b/],
  ["segments", /\bsegment(?:s|ation)?\b|\baudience\b|\brules?\b/],
  ["scripts", /\bscripts?\b|\bjavascript\b|\bconsole\b|\berrors?\b/],
  ["elements", /\bselectors?\b|\belements?\b|\bsteps?\b|\bballo?ons?\b/],
  ["widget", /\bwidget\b|\bload(?:s|ing)?\b|\bclient\b/],
  [
    "content",
    /\b(?:workflows?|flows?|tooltips?|launchers?|announcements?|validations?|checklists?|content|visib\w+|problem|issue|ticket|support|case|bug)\b/,
  ],
];

/** The question about a file's meaning or what to copy, or undefined. */
export function fileQuestion(input: string): LookupQuestion | undefined {
  const file = MEANING.exec(input)?.[1]?.toLowerCase();
  if (file && VERSIONS.some((v) => specNamed(v, file))) {
    return { kind: "fileMeaning", file };
  }
  const lower = input.toLowerCase();
  if (!COPY.test(lower) || COPY_NOT.test(lower)) return undefined;
  const topic = TOPICS.find(([, words]) => words.test(lower))?.[0];
  return topic ? { kind: "whatToCopy", topic } : undefined;
}

const SCOPE: Record<AptyFileSpec["scope"], string> = {
  root: "every tenant",
  tenant: "the tenant",
  application: "one application",
  environment: "one environment of an application",
  workflow: "one workflow",
  user: "one user",
};

const FAMILY: Record<CopyTopic, Record<AptyVersion, string>> = {
  content: { "4.x": "C4X-01", "5.x": "CNV-01" },
  segments: { "4.x": "C4X-01", "5.x": "CNV-03" },
  widget: { "4.x": "W4X-01", "5.x": "WNV-01" },
  scripts: { "4.x": "LOG-02", "5.x": "LOG-02" },
  elements: { "4.x": "SEL-01", "5.x": "SEL-01" },
  dapty: { "4.x": "DAP-01", "5.x": "DAP-01" },
};

const FIELD: Record<Exclude<SupportField, `${string}:${string}`>, string> = {
  aptyVersion: "The Apty version: 4.x or 5.x",
  clientVersion: "The Apty Client's version, from chrome://extensions",
  mode: "How Apty runs: as an extension or injected",
  environment: "The Apty environment",
  browser: "The browser and its version",
  pageOrigin: "The page's site, without the rest of its address",
  workflowId: "The item's name or ID",
  itemId: "The item's name or ID",
  segmentIds: "The names of the segments that list the item",
  consoleErrors: "The console lines that name Apty",
  aptyConsoleLines: "The console lines that name Apty",
};

function fieldText(field: SupportField): string {
  const [kind, file] = field.split(":");
  if (kind === "fileEntry") return `The item's entry in ${file}`;
  if (kind === "statusCode")
    return `The status code of the ${file} request, from the Network tab`;
  return FIELD[field as keyof typeof FIELD];
}

/** The answer, for the tab's version or for both. */
export function answerFileQuestion(
  question: Extract<
    LookupQuestion,
    { kind: "fileMeaning" } | { kind: "whatToCopy" }
  >,
  tabVersion: AptyVersion | "unknown",
): LookupResult {
  const base = {
    kind: "lookup" as const,
    question: question.kind,
    asked: question,
    source: "client" as const,
    status: "answered" as const,
    files: [],
  };
  if (question.kind === "whatToCopy") {
    const version = tabVersion === "unknown" ? undefined : tabVersion;
    const rows = (version ? [version] : VERSIONS).flatMap((v) =>
      supportFieldsFor(FAMILY[question.topic][v], v).map((field) =>
        fieldText(field),
      ),
    );
    return {
      ...base,
      aptyVersion: tabVersion,
      headline:
        "What to copy before you hand this over. Leave out customer data.",
      message: { key: "whatToCopy", values: {} },
      columns: ["value"],
      rows: [...new Set(rows)].map((row) => [row]),
    };
  }
  const { file } = question;
  const pair = SAME_AS.find((names) =>
    names.some(
      (n) =>
        n === file ||
        (n.includes("{") && file.startsWith(n.split("{")[0] ?? "\n")),
    ),
  );
  const own = VERSIONS.filter((v) => specNamed(v, file));
  // A 4.x tab asked about workflow.json gets flow.json, its own file for it.
  const rows = VERSIONS.flatMap((v) => {
    const wanted =
      tabVersion === "unknown" || v === tabVersion || !own.includes(tabVersion);
    if (!wanted) return [];
    const name = own.includes(v) ? file : pair?.[v === "4.x" ? 0 : 1];
    const spec = name ? specNamed(v, name) : undefined;
    return spec ? [[v, name as string, spec.purpose, SCOPE[spec.scope]]] : [];
  });
  const usedHere = tabVersion === "unknown" || own.includes(tabVersion);
  return {
    ...base,
    aptyVersion: tabVersion,
    headline: usedHere
      ? `What ${file} holds.`
      : `Apty ${tabVersion} does not use ${file}.`,
    message: {
      key: usedHere ? "fileMeaning" : "fileOtherVersion",
      values: { file, version: tabVersion },
    },
    columns: ["version", "file", "holds", "scope"],
    rows,
  };
}
