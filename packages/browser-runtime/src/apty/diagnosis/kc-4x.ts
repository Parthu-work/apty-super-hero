/**
 * The 4.x knowledge content rows (Phase 3, KC4) for S-KC, S-LINK and
 * S-LIST, with the list rows D-29 (tags), D-30 (most-used and favourites)
 * and D-31 (search) as knowledge content reads them. Paths are under
 * apty-assist `player3.0/src/` at `bbb4cbc`; the list is built in
 * `tool-list.selectors.ts:66-114` and filtered in
 * `tool-list.component.tsx:113-126`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
  type Reported,
} from "./check-group.js";
import {
  audienceRow,
  type Item4x,
  listedIn,
  notPublishedRows4x,
  scheduleRow,
  type Tool4xInput,
} from "./item-gates-4x.js";
import {
  fileOf,
  isRec,
  jsonOf,
  type Rec,
  records,
  tagNameIn,
  text,
} from "./pack-kit.js";
import { pickLocale4x } from "./page-facts-4x.js";
import { openUnlessFlagsRead, publishing4x } from "./publishing-4x.js";
import { droppedItemCause, keptRows } from "./schema-causes.js";
import type { LoadedFile, RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

const V: AptyVersion = "4.x";
const FILE = "knowledge-content.json";
/** `CustomContentType.Url` (`common-models.types.ts:77-82`). */
const URL_TYPE = 0;
/** `MOST_USED_CONTENT_LIMIT` (`group-content.component.tsx:67`). */
const MOST_USED_LIMIT = 5;

/** @internal */
export type Kc4xInput = Tool4xInput;

const row = (
  ruleId: string,
  condition: string,
  group: Finding["group"],
  subject: string,
) => ({
  ruleId: ruleId as RuleId,
  condition,
  group,
  subject,
});

/** The names a 4.x knowledge content goes by: `name`, and `locales[*].message` with publishing. */
function namesOf(item: Rec): string[] {
  const locales = isRec(item.locales) ? Object.values(item.locales) : [];
  return [
    text(item.name),
    ...locales.map((l) => (isRec(l) ? text(l.message) : undefined)),
  ].filter((n): n is string => Boolean(n));
}

export function namedKc4x(
  items: Rec[],
  query: string | undefined,
): Rec | undefined {
  if (!query) return undefined;
  const q = query.trim().toLowerCase();
  const one = (found: Rec[]) => (found.length === 1 ? found[0] : undefined);
  return (
    one(
      items.filter(
        (i) =>
          String(i.id) === q || text(i.externalUniqueId)?.toLowerCase() === q,
      ),
    ) ??
    one(
      items.filter((i) => namesOf(i).some((n) => n.trim().toLowerCase() === q)),
    ) ??
    one(
      items.filter((i) => namesOf(i).some((n) => n.toLowerCase().includes(q))),
    )
  );
}

interface Ctx {
  input: Kc4xInput;
  g: Item4x;
  flags: unknown;
  publishing: boolean;
  locale: string | undefined;
}

/** K4-03: with publishing the list needs `locales[locale]`, with no fallback (`tool-list.selectors.ts:73-85`). */
function localeFinding(ctx: Ctx): Finding {
  const { g, locale } = ctx;
  const base = row("KC4-K4-03", "K4-03", "Item", g.subject);
  if (!ctx.publishing) {
    return {
      ...base,
      label: "Publishing is off: the list shows its name",
      status: "info",
    };
  }
  if (!locale) {
    return {
      ...base,
      label: `"${g.name}"'s text in the page's language: not checked`,
      status: "unknown",
      reason:
        "The page's language was not decided, and knowledge content is listed only with text in that language.",
    };
  }
  const locales = isRec(g.item.locales) ? g.item.locales : {};
  return locales[locale]
    ? {
        ...base,
        label: `"${g.name}" has text for locale ${locale}`,
        status: "pass",
      }
    : {
        ...base,
        label: `"${g.name}" has no text for locale ${locale}`,
        status: "fail",
        reason:
          "With publishing on, the 4.x player lists knowledge content only with text in the current language, and has no fallback to another.",
        fix: "In 4.x Studio, translate the knowledge content, publish and reload.",
        evidence: [`${FILE}: locales.${locale} missing`],
      };
}

/** K4-04 and D-29: hidden from the widget, or moved under a tag (`tool-list.component.tsx:113-126`; `group-content.selector.ts:9-24`; `group-content.effects.ts:50-61`). */
function listFindings(ctx: Ctx): Finding[] {
  const { g, input, locale } = ctx;
  const out: Finding[] = [];
  const hidden = g.item.hideInWidget === true;
  out.push(
    hidden
      ? {
          ...row("KC4-K4-04", "K4-04", "Item", g.subject),
          label: `"${g.name}" is hidden from the widget`,
          status: "fail",
          reason:
            "hideInWidget removes it from the widget's list and its tags; a link still opens it.",
          fix: "In 4.x Studio, clear Hide in widget, publish and reload.",
          evidence: [`${FILE}: hideInWidget true`],
        }
      : {
          ...row("KC4-K4-04", "K4-04", "Item", g.subject),
          label: `"${g.name}" is not hidden from the widget (no rule is checked for knowledge content)`,
          status: "pass",
        },
  );
  const base = row("KC4-D-29", "D-29", "Item", g.subject);
  if (!flagOn(ctx.flags, "clientGroupContent")) {
    out.push({
      ...base,
      label: "Tags: do not apply (group content is off)",
      status: "info",
    });
    return out;
  }
  const tags = fileOf(input.evidence, "tags.json");
  if (tags.status !== "ok" && tags.status !== "empty") {
    out.push({
      ...base,
      label: "Tags: tags.json not read",
      status: "unknown",
      reason: `tags.json was not read (${tags.status}).`,
    });
    return out;
  }
  const inTag = listedIn("knowledgeContents", g.item.id);
  const holding = records(tags.json).filter((t) => inTag([t]));
  if (holding.length === 0) {
    out.push({ ...base, label: `"${g.name}" is in no tag`, status: "pass" });
    return out;
  }
  const named = (t: Rec) => tagNameIn(t, locale);
  const shown = holding.filter(named);
  out.push(
    shown.length > 0
      ? {
          ...base,
          label: `"${g.name}" is listed under the tag ${shown.map(named).join(", ")}, not in the flat list`,
          ...(input.reported === "not-opening"
            ? { status: "info" as const }
            : { status: "unknown" as const, candidate: true }),
          reason: `With group content on, the widget lists "${g.name}" only inside its tag, so it is missing from the list the widget opens with.`,
          fix: `In the widget, open ${shown.map(named).join(" or ")}. To list it on its own, take it out of the tag in 4.x Studio and publish.`,
        }
      : {
          ...base,
          label: `"${g.name}" is only in tags with no name in this language`,
          status: locale ? "fail" : "unknown",
          reason: `"${g.name}" is in ${holding.length} tag(s) with no name ${locale ? `for locale ${locale}` : "in the page's language (not decided)"}; tagged knowledge content leaves the flat list and an untranslated tag is not shown, so it disappears.`,
          fix: "In 4.x Studio, translate the tag's name or remove the knowledge content from the tag, publish and reload.",
          evidence: holding.map((t) => `tags.json: tag ${String(t.id)}`),
        },
  );
  return out;
}

/** D-30, K4-06 and K4-08: most-used and favourites, each behind its flag (`group-content.effects.ts:26-37`; `tool-list.selectors.ts:102-114`; `group-content.component.tsx:131-209`). */
function sectionFindings(ctx: Ctx): Finding[] {
  const { g, input } = ctx;
  const mostUsed = flagOn(ctx.flags, "clientMostUsedContent");
  const favourites = flagOn(ctx.flags, "clientFavoriteContent");
  const id = String(g.item.id);
  const out: Finding[] = [];
  const usedFile = fileOf(input.evidence, "most-used-content.json");
  const used = usedFile.status === "ok" ? usedFile.json : undefined;
  // A file not published gives the player an empty section (backend.ts:373-377).
  const usedIds =
    isRec(used) && Array.isArray(used.knowledgeCenter)
      ? used.knowledgeCenter.map(String)
      : usedFile.status === "ok" ||
          usedFile.status === "empty" ||
          (usedFile.status === "http_error" && usedFile.httpStatus === 404)
        ? []
        : undefined;
  const rank = usedIds ? usedIds.indexOf(id) : -1;
  out.push({
    ...row("KC4-D-30", "D-30", "Item", "most-used"),
    label: !mostUsed
      ? "Most-used section: does not apply (its flag is off)"
      : !usedIds
        ? `Most-used section: on; whether "${g.name}" is in it is not known (most-used-content.json was not read)`
        : rank < 0
          ? `Most-used section: on; "${g.name}" is not in it`
          : `Most-used section: on; "${g.name}" is number ${rank + 1} of its knowledge content`,
    status: mostUsed && !usedIds ? "unknown" : "info",
  });
  if (mostUsed && rank >= MOST_USED_LIMIT) {
    out.push({
      ...row("KC4-K4-08", "K4-08", "Widget", g.subject),
      label: `"${g.name}" is past the most-used section's ${MOST_USED_LIMIT} knowledge contents`,
      status: "info",
      reason: `The section shows at most ${MOST_USED_LIMIT} knowledge contents, in most-used order, from those the list keeps; it is still in the main list.`,
    });
  }
  if (!favourites) {
    out.push({
      ...row("KC4-K4-06", "K4-06", "Widget", "favourites"),
      label: "Favourites: do not apply (their flag is off)",
      status: "info",
    });
    return out;
  }
  if (flagOn(ctx.flags, "selfHosted")) {
    out.push({
      ...row("KC4-K4-06", "K4-06", "Widget", "favourites"),
      label: "Favourites: not known (self-hosted, so no user file)",
      status: "unknown",
      reason:
        "Favourites come from the user's file, which a self-hosted 4.x player does not load.",
    });
    return out;
  }
  const user = Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  const json =
    user?.status === "ok" && isRec(user.json) ? user.json : undefined;
  const favs = isRec(json?.favorites) ? json.favorites : undefined;
  const starred =
    Array.isArray(favs?.knowledgeCenter) &&
    favs.knowledgeCenter.map(String).includes(id);
  out.push({
    ...row("KC4-K4-06", "K4-06", "Widget", g.subject),
    label: !json
      ? "Favourites: on; the user's file was not read"
      : starred
        ? `"${g.name}" is a favourite in the user's file`
        : `"${g.name}" is not a favourite in the user's file`,
    status: json ? "info" : "unknown",
  });
  return out;
}

/** D-31: search starts at 2 characters; with publishing a keyword needs a name in the language (`searchHelper.ts:92-118`; `keywords.selector.ts:7-21`). */
function searchFindings(ctx: Ctx): Finding[] {
  const { g, input, locale } = ctx;
  const out: Finding[] = [
    {
      ...row("KC4-D-31", "D-31", "Item", "search"),
      label: "Search starts at 2 characters",
      status: "info",
    },
  ];
  const ids = Array.isArray(g.item.keywords) ? g.item.keywords.map(String) : [];
  if (ids.length === 0 || !ctx.publishing) return out;
  const keywords = records(jsonOf(input.evidence, "keywords.json"));
  const base = row("KC4-D-31", "D-31", "Item", `keywords:${g.subject}`);
  if (!locale || keywords.length === 0) {
    out.push({
      ...base,
      label: `"${g.name}"'s keywords: not checked`,
      status: "unknown",
      reason: !locale
        ? "The page's language was not decided, and a keyword matches only by its name in that language."
        : "keywords.json was not read.",
    });
    return out;
  }
  const unnamed = ids.filter((id) => {
    const keyword = keywords.find((k) => String(k.id) === id);
    const names = isRec(keyword?.names) ? keyword.names : {};
    return !text(names[locale]);
  });
  out.push(
    unnamed.length === 0
      ? {
          ...base,
          label: `"${g.name}"'s keywords all have a name in this language`,
          status: "pass",
        }
      : {
          ...base,
          label: `${unnamed.length} of "${g.name}"'s ${ids.length} keywords have no name in this language`,
          status: "unknown",
          candidate: true,
          reason: `With publishing on, the 4.x player keeps a keyword only with a name for locale ${locale}, so searching for one of these words does not find "${g.name}".`,
          fix: "In 4.x Studio, translate the keywords, publish and reload.",
          evidence: unnamed
            .slice(0, 5)
            .map((id) => `keywords.json: keyword ${id}`),
        },
  );
  return out;
}

/** K4-05: a URL knowledge content opens in a new tab (`custom-content.effects.ts:36-40`). */
function openFinding(
  g: Item4x,
  reported: Reported | undefined,
): Finding | undefined {
  if (g.item.type !== URL_TYPE) return undefined;
  return {
    ...row("KC4-K4-05", "K4-05", "Launch", g.subject),
    label: `"${g.name}" opens its link in a new tab`,
    ...(reported === "not-opening"
      ? {
          status: "unknown" as const,
          candidate: true,
          fix: "Click it and look for the browser's blocked pop-up sign in the address bar. If it shows, allow pop-ups for this site.",
        }
      : { status: "info" as const }),
    reason:
      "The player opens a URL knowledge content in a new tab, so a browser that blocks pop-ups on this site may stop it.",
  };
}

/** K4-07: a link finds it by externalUniqueId, with no segment check (`custom-content.effects.ts:59-82`). */
function linkFinding(g: Item4x): Finding {
  const id = text(g.item.externalUniqueId);
  const base = row("KC4-K4-07", "K4-07", "Launch", g.subject);
  return id
    ? {
        ...base,
        label: `"${g.name}" has the external ID "${id}" a link finds it by`,
        status: "pass",
        reason:
          "A link opens it by that ID with no segment check, even for a user its segments would not list it for.",
      }
    : {
        ...base,
        label: `"${g.name}" has an external ID a link can find`,
        status: "fail",
        reason: "It has no external ID, so no link can find it.",
        fix: "In 4.x Studio, give the knowledge content an external ID, publish, and build the link from it.",
      };
}

/** A knowledge content the v4 mirror drops (K4-03, no text for the locale) is named, not read as not found. */
function droppedFinding(
  file: LoadedFile,
  query: string | undefined,
): GroupOutput {
  const item = namedKc4x(records(file.json), query);
  const name = item ? (namesOf(item)[0] ?? String(item.id)) : "";
  const drop = item
    ? droppedItemCause(file, item, "knowledge content", name, "")
    : undefined;
  if (!item || !drop) return { rows: [], causes: [] };
  return collect(V, [
    {
      ...row("KC4-K4-03", "K4-03", "Item", String(item.id)),
      label: `"${name}" has text in the page's language`,
      status: "fail",
      reason: drop.summary,
      fix: drop.fix,
      evidence: drop.evidence,
    },
  ]);
}

/** @internal */
export function runKc4x(input: Kc4xInput): GroupOutput {
  const kc = input.symptoms.includes("S-KC");
  const list = input.symptoms.includes("S-LIST");
  const link = input.symptoms.includes("S-LINK");
  if (!kc && !list && !link) return { rows: [], causes: [] };
  const file = fileOf(input.evidence, FILE);
  const item = namedKc4x(keptRows(file), input.query);
  if (!item) {
    if (!kc && !list) return { rows: [], causes: [] };
    const dropped = droppedFinding(file, input.query);
    if (dropped.rows.length > 0 || !kc) return dropped;
    return collect(
      V,
      notPublishedRows4x(
        input,
        { family: "KC4", noun: "knowledge content", file: FILE },
        (i) => [...namesOf(i), text(i.externalUniqueId) ?? ""].filter(Boolean),
      ),
    );
  }
  const flags = jsonOf(input.evidence, "feature-flag.json");
  const g: Item4x = {
    family: "KC4",
    noun: "knowledge content",
    file: FILE,
    item,
    name: namesOf(item)[0] ?? String(item.id),
    subject: String(item.id),
  };
  const publishing = publishing4x(input.evidence);
  const ctx: Ctx = {
    input,
    g,
    flags,
    publishing: publishing !== "off",
    locale: pickLocale4x(
      jsonOf(input.evidence, "langs.json"),
      jsonOf(input.evidence, "app-data.json"),
      input.page,
    )?.id,
  };
  const out: Finding[] = [];
  if (link) out.push(linkFinding(g));
  if (kc || list) {
    out.push(...openUnlessFlagsRead([localeFinding(ctx)], publishing, FILE));
    const schedule = scheduleRow(g, "K4-01", input.now);
    if (schedule) out.push(schedule);
    out.push(
      audienceRow(
        g,
        "K4-02",
        input,
        listedIn("knowledgeContents", item.id),
        "its knowledge contents",
      ),
      ...listFindings(ctx),
      ...sectionFindings(ctx),
      ...searchFindings(ctx).map((f, i) =>
        i === 0
          ? f
          : (openUnlessFlagsRead([f], publishing, FILE)[0] as Finding),
      ),
    );
  }
  if (kc) {
    const open = openFinding(g, input.reported);
    if (open) out.push(open);
  }
  return collect(V, out);
}

export const kc4x: CheckGroupPack<Kc4xInput> = {
  id: "kc-4x",
  version: V,
  groups: ["Item", "Audience", "Widget", "Launch"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" &&
    (symptom === "S-KC" || symptom === "S-LIST" || symptom === "S-LINK")
      ? [
          FILE,
          "segments.json",
          "langs.json",
          "feature-flag.json",
          "tags.json",
          "keywords.json",
          "most-used-content.json",
        ]
      : [],
  run: runKc4x,
};
