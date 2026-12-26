/**
 * ENV4-01, ENV5-01: the SE named another environment of the same
 * application ("works in UAT, not in Production"), so the case reads what
 * decides who sees an item there too, with the same public requests, and
 * says what is not the same. Nothing is read when no environment is named.
 * - 5.x publishes segments, rules and announcements per environment
 *   (apty-dap `libs/shared/cdn-api/src/application-environment-files.ts:167-196@3f3adba`);
 * - 4.x publishes segments.json and rules.json once per application
 *   (`player3.0/src/api/backend.ts:286-290,445-448,469-472`), and the segment
 *   script and announcements per environment (`:307-316@bbb4cbc`).
 */
import {
  type AptyVersion,
  CASE_SYMPTOMS,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { matchingApplications } from "./other-applications.js";
import { isRec, jsonOf, type Rec, records, short, text } from "./pack-kit.js";
import type {
  ClientEvidence,
  EnvironmentDiff,
  EnvironmentFileDiff,
} from "./types.js";

const FILES: Record<AptyVersion, readonly string[]> = {
  "5.x": ["segment.json", "rule.json", "announcement.json"],
  "4.x": ["segment-js.js", "announcement.json"],
};
const NOUN: Record<string, string> = {
  "segment.json": "segments",
  "rule.json": "rules",
  "announcement.json": "announcements",
  "segment-js.js": "segment script",
};

const SAME_NAME: readonly (readonly string[])[] = [
  ["production", "prod", "live"],
  ["development", "dev"],
  ["staging", "stage"],
  ["test", "testing"],
];
/** Names that are also everyday words: they count only where an environment is spoken of. */
const EVERYDAY = new Set([
  "live",
  "stage",
  "test",
  "testing",
  "demo",
  "training",
  "default",
  "internal",
  "new",
  "old",
  "main",
]);
const BEFORE = new Set(["in", "on", "from", "vs", "versus", "than", "to"]);
const AFTER = new Set(["environment", "env", "site", "org"]);

const wordsOf = (said: string) =>
  said.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function says(said: readonly string[], name: string): boolean {
  const parts = wordsOf(name);
  if (parts.length === 0) return false;
  return said.some((_, i) => {
    if (!parts.every((part, k) => said[i + k] === part)) return false;
    if (parts.length > 1 || !EVERYDAY.has(parts[0] as string)) return true;
    const before = said[i - 1] ?? "";
    return (
      BEFORE.has(
        before === "the" || before === "our" ? (said[i - 2] ?? "") : before,
      ) || AFTER.has(said[i + 1] ?? "")
    );
  });
}

const spellings = (name: string) => [
  name,
  ...(SAME_NAME.find((names) => names.includes(name.trim().toLowerCase())) ??
    []),
];

/** The named environment beside the page's own, when the message names exactly one. */
function namedEnvironment(
  version: AptyVersion,
  evidence: ClientEvidence,
  pageUrl: string,
  said: string,
): Omit<EnvironmentDiff, "files"> | undefined {
  const [match] = matchingApplications(version, evidence, pageUrl) ?? [];
  if (!match || evidence.envId?.replace(/^env-/, "") !== match.environmentId) {
    return undefined;
  }
  const app = records(jsonOf(evidence, "app-urls.json")).find(
    (a) => String(a.id) === match.applicationId,
  );
  const environments = Array.isArray(app?.environments)
    ? records(app.environments).map((e) => ({
        id: String(e.id),
        name: text(e.name),
      }))
    : isRec(app?.environments)
      ? Object.entries(app.environments).map(([id, e]) => ({
          id,
          name: isRec(e) ? text(e.name) : undefined,
        }))
      : [];
  const words = wordsOf(said);
  const named = environments.filter(
    (e) =>
      e.id !== match.environmentId &&
      e.name !== undefined &&
      spellings(e.name).some((name) => says(words, name)),
  );
  const [other] = named;
  if (named.length !== 1 || !other?.name) return undefined;
  return {
    applicationId: match.applicationId,
    here: {
      id: match.environmentId,
      name:
        environments.find((e) => e.id === match.environmentId)?.name ??
        short(match.environmentId),
    },
    other: { id: other.id, name: other.name },
  };
}

const BOOKKEEPING =
  /^(?:id|sourceId|versionId|versionNumber|version|createdAt|updatedAt|publishedAt|createdBy|updatedBy|publishedBy|summary)$/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** What an item says, without its own ids and dates; ids it points at only count, since each environment may hold its own. */
const contentOf = (item: Rec): string =>
  JSON.stringify(item, (key, value: unknown) =>
    BOOKKEEPING.test(key)
      ? undefined
      : isRec(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
          )
        : value,
  ).replace(UUID, "<id>");

const nameOf = (item: Rec) =>
  text(item.name) ?? text(item.title) ?? short(String(item.id));

function compare(
  here: unknown,
  other: unknown,
): EnvironmentFileDiff | undefined {
  if (typeof here === "string" && typeof other === "string") {
    const [a, b] = [here.trim(), other.trim()];
    return {
      onlyHere: [],
      onlyOther: [],
      changed: [],
      ...(a === b
        ? {}
        : { script: !a ? "none-here" : !b ? "none-there" : "different" }),
    };
  }
  if (!Array.isArray(here) || !Array.isArray(other)) return undefined;
  const byName = (list: unknown) => {
    const names = new Map<string, string[]>();
    for (const item of records(list)) {
      const name = nameOf(item);
      names.set(name, [...(names.get(name) ?? []), contentOf(item)].sort());
    }
    return names;
  };
  const [a, b] = [byName(here), byName(other)];
  return {
    onlyHere: [...a.keys()].filter((name) => !b.has(name)),
    onlyOther: [...b.keys()].filter((name) => !a.has(name)),
    changed: [...a.keys()].filter(
      (name) => b.has(name) && a.get(name)?.join() !== b.get(name)?.join(),
    ),
  };
}

export async function withEnvironmentDiff(
  evidence: ClientEvidence,
  {
    version,
    pageUrl,
    said,
    readList,
  }: {
    version: AptyVersion;
    pageUrl: string | undefined;
    /** The SE's message without the item's name, which may hold an environment's. */
    said: string | undefined;
    readList?: (
      applicationId: string,
      environmentId: string,
      file: string,
    ) => Promise<unknown>;
  },
): Promise<ClientEvidence> {
  if (!pageUrl || !said || !readList || evidence.idsGiven) return evidence;
  const named = namedEnvironment(version, evidence, pageUrl, said);
  if (!named) return evidence;
  const read = (environmentId: string, file: string) =>
    readList(named.applicationId, environmentId, file).catch(() => undefined);
  const files = await Promise.all(
    FILES[version].map(async (file) => {
      const [here, other] = await Promise.all([
        read(named.here.id, file),
        read(named.other.id, file),
      ]);
      return [file, compare(here, other)] as const;
    }),
  );
  return {
    ...evidence,
    environmentDiff: { ...named, files: Object.fromEntries(files) },
  };
}

const listed = (names: readonly string[]) =>
  `${names
    .slice(0, 5)
    .map((n) => `“${n}”`)
    .join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`;

function fileRow(
  version: AptyVersion,
  { here, other, files }: EnvironmentDiff,
  file: string,
): Finding {
  const noun = NOUN[file] ?? file;
  const diff = files[file];
  const base = {
    ruleId: version === "5.x" ? "ENV5-01" : "ENV4-01",
    condition: version === "5.x" ? "ENV5-01" : "ENV4-01",
    group: "Context",
    subject: `environment-${file}`,
    evidence: [
      `${file}: environment ${short(here.id)} (${here.name}) and ${short(other.id)} (${other.name})`,
    ],
  } satisfies Partial<Finding>;
  const verb = file === "segment-js.js" ? "is" : "are";
  if (!diff) {
    return {
      ...base,
      status: "unknown",
      label: `Whether the ${noun} ${verb} the same in ${here.name} and ${other.name}`,
      reason: `${file} could not be read in both environments, so they are not compared.`,
    };
  }
  const said = [
    diff.script === "none-here"
      ? `${other.name} has a segment script and ${here.name} has none.`
      : diff.script === "none-there"
        ? `${here.name} has a segment script and ${other.name} has none.`
        : diff.script
          ? "The two scripts are not the same."
          : "",
    diff.onlyOther.length > 0
      ? `Only in ${other.name}: ${listed(diff.onlyOther)}.`
      : "",
    diff.onlyHere.length > 0
      ? `Only in ${here.name}: ${listed(diff.onlyHere)}.`
      : "",
    diff.changed.length > 0
      ? `In both, but not the same: ${listed(diff.changed)}.`
      : "",
  ].filter(Boolean);
  return said.length === 0
    ? {
        ...base,
        status: "pass",
        label: `The ${noun} ${verb} the same in ${here.name} (this page) and ${other.name}`,
      }
    : {
        ...base,
        status: "info",
        label: `The ${noun} ${verb} not the same in ${here.name} (this page) and ${other.name}`,
        reason: `${said.join(" ")} If the problem is in one of the two only, compare these first; publish to ${here.name} what it lacks.`,
      };
}

function pack(version: AptyVersion): CheckGroupPack<GroupInputBase> {
  return {
    id: `environment-diff-${version}`,
    version,
    groups: ["Context"],
    files: (v: AptyVersion, symptom: SymptomId) =>
      v === version && CASE_SYMPTOMS.has(symptom) ? ["app-urls.json"] : [],
    run: ({ evidence }) => {
      const diff = evidence.environmentDiff;
      if (!diff) return { rows: [], causes: [] };
      const shared: Finding[] =
        version === "4.x"
          ? [
              {
                ruleId: "ENV4-01",
                condition: "ENV4-01",
                group: "Context",
                subject: "environment-shared",
                status: "info",
                label: `The segments and rules are one set for ${diff.here.name} and ${diff.other.name}`,
                reason:
                  "4.x publishes segments.json and rules.json once per application, not per environment, so they cannot be the difference.",
              },
            ]
          : [];
      return collect(version, [
        ...FILES[version].map((file) => fileRow(version, diff, file)),
        ...shared,
      ]);
    },
  };
}

export const environmentDiff5x = pack("5.x");
export const environmentDiff4x = pack("4.x");
