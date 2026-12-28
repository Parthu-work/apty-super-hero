/**
 * Defects of older 5.x players, each with the release that fixed it
 * (agent-core `apty/releases.ts` cites both sides). A row needs the older
 * release and the content that meets the defect; a release that was not
 * read says nothing.
 */
import {
  changedIn5x,
  DEFECTS_READ_FROM,
  DISABLED_LANGUAGES_LEFT_OUT_FROM,
  DONE_TRANSLATED_FROM,
  FIELD_MESSAGE_ON_FIELD_FROM,
  FLIPPED_BALLOON_STAYS_FROM,
  HIGHLIGHT_LEAVES_FROM,
  releaseAtLeast,
  type rules,
  type SymptomId,
  VIDEO_LINKS_READ_FROM,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import {
  isRec,
  jsonOf,
  labelOf,
  type Rec,
  records,
  resolveItems,
  text,
  texts,
} from "./pack-kit.js";
import { DEFECT_FIXED_IN } from "./rule-rows.js";
import { stepsFileName5x } from "./steps-5x.js";
import { kindAsked } from "./too-much.js";
import { type ContentKind, KINDS } from "./types.js";

type Input = GroupInputBase;

const update = (from: string) =>
  `Update the Apty Client to ${from} or newer: it has the fix.`;

/** The release when it is known to be older than the fix. */
function olderThan(input: Input, from: string): string | undefined {
  const { playerRelease } = input.evidence;
  return changedIn5x(playerRelease, from) === "before"
    ? playerRelease
    : undefined;
}

/** A defect is stated only on a release whose own code was read. */
const decidedOn = (
  release: string,
): Pick<Finding, "status"> & Partial<Pick<Finding, "candidate">> =>
  releaseAtLeast(release, DEFECTS_READ_FROM)
    ? { status: "fail" }
    : { status: "unknown", candidate: true };

const POSSIBLE = { status: "unknown", candidate: true } as const;

function itemAsked(input: Input, kind: ContentKind): Rec | undefined {
  if (!input.query) return undefined;
  const found = resolveItems(
    records(jsonOf(input.evidence, KINDS[kind].file)),
    input.query,
  );
  return found.length === 1 ? found[0] : undefined;
}

function stepsAsked(input: Input): Rec[] {
  const workflow = itemAsked(input, "workflow");
  const file = workflow && stepsFileName5x(workflow);
  return records(file ? jsonOf(input.evidence, file) : undefined);
}

const DEFECT: Readonly<
  Record<rules.PlayerDefect, { what: string; until: string }>
> = {
  numbers: {
    what: "reads the two numbers it compares as dates",
    until: "compare the value with equals or contains",
  },
  unset: {
    what: 'reads a page variable that is not set as the text "undefined"',
    until: "use a value the page always sets",
  },
};

/** The ids of the rules that decide whether the item shows or starts. */
function ruleIdsOf(input: Input, kind: ContentKind, item: Rec): string[] {
  const id = text(item.sourceId) ?? text(item.id) ?? "";
  const segments = records(jsonOf(input.evidence, "segment.json")).filter((s) =>
    texts(s[KINDS[kind].segmentField]).includes(id),
  );
  const entries =
    kind === "workflow" && input.symptoms.includes("S-AUTO")
      ? stepsAsked(input).filter((s) => s.enableEntryPoint === true)
      : [];
  return [
    text(item.visibilityRuleId),
    ...segments.map((s) => text(s.ruleId)),
    ...entries.map((s) => text(s.entryPointRuleId)),
  ].flatMap((r) => r ?? []);
}

/** A rule this release decides the other way than a fixed one, on this page now. */
function wrongRules(input: Input): Finding[] {
  const evaluation = input.evidence.ruleEval;
  const release = input.evidence.playerRelease;
  const kind = kindAsked(input.symptoms);
  const item = kind && itemAsked(input, kind);
  if (!evaluation?.defects || !release || !item) return [];
  const shown = input.excess !== undefined;
  return [...new Set(ruleIdsOf(input, kind, item))].flatMap((id) => {
    const [by] = evaluation.defects?.[id] ?? [];
    if (!by || evaluation.results[id] !== shown) return [];
    const { what, until } = DEFECT[by];
    const name = evaluation.names[id] ?? id;
    return [
      {
        ruleId: "REL5-01" as const,
        condition: "REL5-01/5x",
        group: "Rules" as const,
        subject: id,
        label: `Client ${release} decides the rule "${name}" the wrong way`,
        ...decidedOn(release),
        reason: `The rule "${name}" should be ${shown ? "false" : "true"} on this page. Client ${release} ${what} and finds it ${shown ? "true" : "false"}.`,
        fix: `${update(DEFECT_FIXED_IN[by])} Until then, in Studio, ${until}, and publish the rule.`,
        evidence: [`Client release ${release}`, `rule "${name}"`],
      },
    ];
  });
}

const PLACED: Partial<Record<SymptomId, ContentKind>> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
};

interface Owner {
  name: string;
  of: Rec;
}

/** What the message is about that has a place on the page: an item, or the steps of a workflow. */
function placedOwners(input: Input): Owner[] {
  const kind = input.symptoms
    .map((s) => PLACED[s])
    .find((k) => k !== undefined);
  const item = kind && itemAsked(input, kind);
  return [
    ...(item ? [{ name: `"${labelOf(item)}"`, of: item }] : []),
    ...(input.symptoms.includes("S-STEP")
      ? stepsAsked(input)
          .filter(
            (s) =>
              s.stepType !== "FLOATING" &&
              (input.step === undefined || s.order === input.step),
          )
          .map((s) => ({ name: `Step ${s.order}`, of: s }))
      : []),
  ];
}

const isPastTheEdge = ({ autoPosition, position }: Rec): boolean =>
  autoPosition === true &&
  typeof position === "number" &&
  (position < 0 || position > 100);

/** Whether the balloon had to flip is the page's to say, so this is possible, never stated. */
function balloonAway(input: Input): Finding[] {
  if (input.reported !== "away" && input.reported !== "misplaced") return [];
  const release = olderThan(input, FLIPPED_BALLOON_STAYS_FROM);
  const past = placedOwners(input).filter(({ of }) => isPastTheEdge(of));
  const [first] = past;
  if (!release || !first) return [];
  const names = past.map(({ name }) => name).join(", ");
  return [
    {
      ruleId: "REL5-02",
      condition: "REL5-02/5x",
      group: "Element",
      subject: "flipped-balloon",
      label: `${names}: the balloon can slide away from its element`,
      ...POSSIBLE,
      reason: `${names}: the balloon sits past the edge of its element and may move to another side when there is no room. When it does, Client ${release} slides it away, and the arrow points at nothing.`,
      fix: `${update(FLIPPED_BALLOON_STAYS_FROM)} Until then, in Studio, set the position between 0 and 100, or turn Auto position off, and publish.`,
      evidence: [`Client release ${release}`, `position ${first.of.position}`],
    },
  ];
}

const DRAWN = new Set(["HIGHLIGHT_ELEMENT", "BLINK_ELEMENT", "FOCUS_ELEMENT"]);

function highlightStays(input: Input): Finding[] {
  if (input.reported !== "highlight-stays") return [];
  const release = olderThan(input, HIGHLIGHT_LEAVES_FROM);
  const drawn = placedOwners(input).filter(
    ({ of }) =>
      of.displayMode === "field_highlight" ||
      (DRAWN.has(String(of.highlightType)) &&
        of.showWhenOutsideViewPort !== true),
  );
  if (!release || drawn.length === 0) return [];
  const names = drawn.map(({ name }) => name).join(", ");
  return [
    {
      ruleId: "REL5-03",
      condition: "REL5-03/5x",
      group: "Element",
      subject: "highlight",
      label: `${names}: the highlight stays when the page covers the element`,
      ...decidedOn(release),
      reason: `${names} has a highlight. When a dialog or menu of the page covers the element, Client ${release} hides the balloon but leaves the highlight on top.`,
      fix: `${update(HIGHLIGHT_LEAVES_FROM)} Until then, in Studio, choose no highlight for it and publish.`,
      evidence: [`Client release ${release}`],
    },
  ];
}

function fieldMessage(input: Input): Finding[] {
  if (input.reported !== "away" && input.reported !== "misplaced") return [];
  const release = olderThan(input, FIELD_MESSAGE_ON_FIELD_FROM);
  const item = input.symptoms.includes("S-VALIDATION")
    ? itemAsked(input, "validation")
    : undefined;
  if (!release || item?.displayMode !== "field_highlight") return [];
  return [
    {
      ruleId: "REL5-04",
      condition: "REL5-04/5x",
      group: "Element",
      subject: "field-message",
      label: "The message hangs on an icon that is not drawn",
      ...decidedOn(release),
      reason: `"${labelOf(item)}" marks the field and shows no icon. Client ${release} still places the message at the icon's spot, with no arrow.`,
      fix: `${update(FIELD_MESSAGE_ON_FIELD_FROM)} Until then, in Studio, show the validation as an icon and publish.`,
      evidence: [
        `Client release ${release}`,
        'validation.json: displayMode "field_highlight"',
      ],
    },
  ];
}

function languages(input: Input): Finding[] {
  if (!input.symptoms.includes("S-LOCALE")) return [];
  const out: Finding[] = [];
  const rows = records(jsonOf(input.evidence, "application-locales.json"));
  const listed = olderThan(input, DISABLED_LANGUAGES_LEFT_OUT_FROM);
  const off = rows
    .filter((l) => l.enabled === false)
    .flatMap((l) => text(l.name) ?? text(l.locale) ?? []);
  if (listed && off.length > 0) {
    out.push({
      ruleId: "REL5-05",
      condition: "REL5-05/5x",
      group: "Item",
      subject: "disabled-languages",
      label: "Languages that are turned off are still offered",
      ...POSSIBLE,
      reason: `${off.join(", ")} ${off.length === 1 ? "is" : "are"} turned off, but Client ${listed} still lists every language in the file and can choose one of these by itself.`,
      fix: `${update(DISABLED_LANGUAGES_LEFT_OUT_FROM)} Until then, remove the language from the application in Admin and publish.`,
      evidence: [`Client release ${listed}`, "application-locales.json"],
    });
  }
  const english = olderThan(input, DONE_TRANSLATED_FROM);
  const last = stepsAsked(input)
    .sort((a, b) => Number(a.order) - Number(b.order))
    .at(-1);
  if (english && last && texts(last.advanceOn).includes("CLICK_NEXT")) {
    out.push({
      ruleId: "REL5-06",
      condition: "REL5-06/5x",
      group: "Item",
      subject: "done-button",
      label: '"Done" on the last step is always English',
      ...POSSIBLE,
      reason: `Client ${english} has the word "Done" of the last step's button in its code, so no translation changes it.`,
      fix: update(DONE_TRANSLATED_FROM),
      evidence: [`Client release ${english}`, `last step ${last.order}`],
    });
  }
  return out;
}

const YOUTUBE_HOSTS = ["youtube.com", "youtube-nocookie.com"];
const VIDEO_HOSTS = [...YOUTUBE_HOSTS, "youtu.be", "vimeo.com"];

const isOn = (url: string, hosts: readonly string[]) => {
  const host = URL.canParse(url) ? new URL(url).hostname : "";
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
};
const onVideoSite = (url: string) => isOn(url, VIDEO_HOSTS);
const isYoutubeNotRead = (url: string) =>
  isOn(url, YOUTUBE_HOSTS) &&
  /^\/(?:shorts|embed)\//i.test(new URL(url).pathname);

const nested = (rows: readonly Rec[], field: string): Rec[] =>
  rows.flatMap((r) => records(r[field]));

/** The videos of the layout an announcement or a launcher shows. */
function layoutVideos(input: Input): string[] {
  const announcement = input.symptoms.includes("S-ANNOUNCE")
    ? itemAsked(input, "announcement")
    : undefined;
  const launcher = input.symptoms.includes("S-LAUNCHER")
    ? itemAsked(input, "launcher")
    : undefined;
  const action = isRec(launcher?.launcherAction) ? launcher.launcherAction : {};
  const id =
    text(announcement?.popupSourceId) ??
    (action.launcherType === "POPUP" ? text(action.toolId) : undefined);
  const layout = records(jsonOf(input.evidence, "popup.json")).find(
    (p) => id && p.sourceId === id,
  );
  const definition = isRec(layout?.definition) ? layout.definition : {};
  return nested(
    nested(nested(records(definition.slides), "sections"), "columns"),
    "blocks",
  )
    .filter((b) => b.type === "VIDEO")
    .flatMap((b) => text(b.url) ?? []);
}

function videos(input: Input): Finding[] {
  const release = olderThan(input, VIDEO_LINKS_READ_FROM);
  if (!release) return [];
  const out: Finding[] = [];
  const unread = layoutVideos(input).filter(
    (url) => onVideoSite(url) || !/^https?:/i.test(url),
  );
  if (unread.length > 0) {
    out.push({
      ruleId: "REL5-07",
      condition: "REL5-07/5x",
      group: "Item",
      subject: "layout-video",
      label: "A video in the layout does not play",
      ...POSSIBLE,
      reason: `The layout has ${unread.some(onVideoSite) ? "a YouTube or Vimeo video" : "an uploaded video"}. Client ${release} gives the link to the browser's own video player, which cannot play it.`,
      fix: `${update(VIDEO_LINKS_READ_FROM)} Until then, use a direct https link to an .mp4 file, and publish.`,
      evidence: [`Client release ${release}`, "popup.json: a VIDEO block"],
    });
  }
  const content = input.symptoms.includes("S-KC")
    ? itemAsked(input, "knowledgeContent")
    : undefined;
  if (content && isYoutubeNotRead(text(content.contentURL) ?? "")) {
    out.push({
      ruleId: "REL5-08",
      condition: "REL5-08/5x",
      group: "Item",
      subject: "youtube-link",
      label: "The YouTube link opens an empty player",
      ...(input.reported === "not-opening" ? decidedOn(release) : POSSIBLE),
      reason: `"${labelOf(content)}" is a YouTube /shorts/ or /embed/ link. Client ${release} reads only watch and youtu.be links, so its player stays empty.`,
      fix: `Use the video's https://www.youtube.com/watch?v=… link and publish, or update the Apty Client to ${VIDEO_LINKS_READ_FROM} or newer.`,
      evidence: [`Client release ${release}`, "knowledge-content.json"],
    });
  }
  return out;
}

export const knownDefects5x: CheckGroupPack<Input> = {
  id: "known-defects-5x",
  version: "5.x",
  groups: ["Rules", "Element", "Item"],
  files: (version, symptom, context) =>
    version !== "5.x"
      ? []
      : symptom === "S-ANNOUNCE" || symptom === "S-LAUNCHER"
        ? ["popup.json"]
        : symptom === "S-LOCALE" && context?.itemId
          ? [`workflow-${context.itemId}.json`]
          : [],
  run: (input) =>
    collect("5.x", [
      ...wrongRules(input),
      ...balloonAway(input),
      ...highlightStays(input),
      ...fieldMessage(input),
      ...languages(input),
      ...videos(input),
    ]),
};
