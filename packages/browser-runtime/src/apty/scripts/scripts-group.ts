/**
 * The Scripts group (SE flow WP16): the static checks on the customer
 * scripts in the case's files, for both versions. It reads the files the
 * case fetched, parses each script with the player's wrapper and never runs
 * any of them (O-4 off). A row names the script by its owner and field and
 * never prints it.
 */
import {
  type AptyVersion,
  type Change4x,
  changedIn4x,
  changedIn5x,
  clientRelease4x,
  type InventoryFile,
  inventory,
  NONCE_FROM,
  parseScript,
  RULE_FAILS_ALONE_FROM,
  type ScriptEntry,
  type ScriptKind,
  type SelectorRef,
  type StepWorld4x,
  SVAL_FROM,
  type SymptomId,
  scriptVerdicts,
  staticFacts,
  TOOL_SCRIPT_FILES,
  WRAPPERS,
} from "@apty/agent-core";
import { cardOf } from "../diagnosis/cards.js";
import {
  type CheckGroupPack,
  collect,
  type FilesContext,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "../diagnosis/check-group.js";
import { flowStepsFile } from "../diagnosis/content-not-visible-4x.js";
import {
  elementWhere4x,
  framePath4x,
  placeText,
} from "../diagnosis/element-frames-4x.js";
import { namedItem4x } from "../diagnosis/item-gates-4x.js";
import { pageKeysOf } from "../diagnosis/item-rules.js";
import { records, resolveItems } from "../diagnosis/pack-kit.js";
import {
  asksClient,
  clientVersionOf4x,
  type PageFacts4x,
} from "../diagnosis/page-facts-4x.js";
import { ignoreRulesRow } from "../diagnosis/studio-capture.js";
import { kindAsked } from "../diagnosis/too-much.js";
import type { PageFacts5x } from "../diagnosis/workflow-5x.js";
import type { FrameStep4x } from "../probes/frame-elements-4x.js";
import {
  type LookupResult,
  lookupKey,
  MAX_CASE_LOOKUPS,
} from "../probes/script-lookups.js";
import type { WorldReadRequest } from "../probes/world-reads.js";
import { userSessionRows } from "./user-session-5x.js";
import { worldReadRequest, worldReadRows } from "./world-reads.js";

/** A script row cites its rule's own card, or its version's workflow card. */
const collectCited = (version: AptyVersion, findings: readonly Finding[]) =>
  collect(
    version,
    findings.map((f) => ({ ...f, cardPageId: cardOf(version, f.ruleId) })),
  );

/** The coverage-manifest condition of a rule for the version (`SCR-02/5x`); a script with no problem is SCR-02's. */
const conditionOf = (ruleId: string, version: AptyVersion) =>
  `${ruleId === "SCR-OK" ? "SCR-02" : ruleId}/${version === "4.x" ? "4x" : "5x"}`;

const STEP_SYMPTOMS = new Set<SymptomId>(["S-LAUNCH", "S-STEP"]);

/** application-script.json's scripts, read by their own group. */
const APPLICATION_SCRIPTS = new Set<ScriptKind>(["augmentation", "load"]);

/** The tooltip, launcher or validation the SE named, alone in its file; none when the name fits no item or several. */
function namedAlone(
  version: AptyVersion,
  json: unknown,
  query: string | undefined,
): unknown[] {
  if (!query) return [];
  const items = records(json);
  if (version === "4.x") {
    const item = namedItem4x(items, query);
    return item ? [item] : [];
  }
  const found = resolveItems(items, query);
  return found.length === 1 ? found : [];
}

function filesOf(
  version: AptyVersion,
  { evidence, query }: Pick<GroupInputBase, "evidence" | "query">,
): InventoryFile[] {
  return Object.values(evidence.files)
    .filter((f) => f.status === "ok" || f.status === "empty")
    .map((f) => ({
      name: f.name,
      ...(TOOL_SCRIPT_FILES.includes(f.name)
        ? { json: namedAlone(version, f.json, query) }
        : f.json !== undefined
          ? { json: f.json }
          : {}),
      ...(f.text !== undefined ? { text: f.text } : {}),
    }));
}

function scriptFindings(
  version: AptyVersion,
  input: GroupInputBase & { page?: PageFacts4x | unknown },
  keep: (kind: ScriptKind) => boolean,
): Finding[] {
  const unread =
    version === "4.x" ? segmentResultUnread(input.evidence) : undefined;
  return inventoryFor(version, input)
    .filter((script) => keep(script.kind))
    .flatMap((script) =>
      scriptVerdicts(script).map((verdict): Finding => {
        if (
          unread &&
          script.kind === "segment" &&
          verdict.ruleId === "SCR-04"
        ) {
          return {
            ruleId: verdict.ruleId,
            condition: conditionOf(verdict.ruleId, version),
            group: "Scripts",
            label: verdict.summary,
            status: unread.status,
            reason: unread.reason,
            evidence: verdict.evidence,
            subject: `${script.id}:${verdict.ruleId}`,
          };
        }
        return {
          ruleId: verdict.ruleId,
          condition: conditionOf(verdict.ruleId, version),
          group: "Scripts",
          label: verdict.summary,
          status: verdict.status,
          ...(verdict.inferred ? { inferred: true } : {}),
          evidence: verdict.evidence,
          ...(verdict.fix ? { fix: verdict.fix, reason: verdict.summary } : {}),
          subject: `${script.id}:${verdict.ruleId}`,
        };
      }),
    );
}

/** Each script's document-wide element lookups (SCR-08), for scripts that parse. */
function lookupsOf(
  entries: ScriptEntry[],
): Array<{ script: ScriptEntry; lookups: SelectorRef[] }> {
  return entries.flatMap((script) => {
    const parsed = parseScript(script.source, WRAPPERS[script.wrapper]);
    if (!parsed.ok) return [];
    const { lookups } = staticFacts(parsed.body, script.version);
    return lookups.length > 0 ? [{ script, lookups }] : [];
  });
}

/** SCR-09: what to ask the page for the case's scripts, segments and rules. */
export function scriptWorldReadRequest(
  version: AptyVersion,
  evidence: GroupInputBase["evidence"],
  query?: string,
): WorldReadRequest {
  return worldReadRequest(
    version,
    evidence,
    inventory(version, filesOf(version, { evidence, query })),
  );
}

/** SCR-09 rows for the group's scripts (and, for the 4.x Scripts group, the segments and rules). */
function worldFindings(
  version: AptyVersion,
  input: GroupInputBase & { page?: unknown },
  keep: (kind: ScriptKind) => boolean,
  withSegmentsAndRules: boolean,
): Finding[] {
  const entries = inventoryFor(version, input).filter((s) => keep(s.kind));
  return worldReadRows(version, input, entries, withSegmentsAndRules);
}

/** The distinct element lookups of every script in the case's files, for the page read (SCR-08). */
export function scriptLookupRefs(
  version: AptyVersion,
  evidence: GroupInputBase["evidence"],
  query?: string,
): SelectorRef[] {
  const refs = new Map<string, SelectorRef>();
  for (const { lookups } of lookupsOf(
    inventory(version, filesOf(version, { evidence, query })),
  )) {
    for (const ref of lookups) {
      if (refs.size < MAX_CASE_LOOKUPS) refs.set(lookupKey(ref), ref);
    }
  }
  return [...refs.values()];
}

/** The 4.x step, tooltip, launcher or validation an element or step script belongs to. */
function stepOf4x(
  script: ScriptEntry,
  files: readonly InventoryFile[],
): Rec | undefined {
  if (
    script.version !== "4.x" ||
    (script.kind !== "element" && script.kind !== "step")
  ) {
    return undefined;
  }
  const n = Number(script.id.split(":").pop());
  const json = files.find((f) => f.name === script.file)?.json;
  return Number.isInteger(n) ? records(json)[n - 1] : undefined;
}

/**
 * SCR-08/4x: the frame the 4.x player runs a step's element or step script
 * in: the one its frame path leads to, the top page for a floating step or
 * one with no path (play-flow.service.ts:273-283, 408-419;
 * element-identification.helpers.ts:160-172@149cfc0).
 */
function scriptFramePath4x(
  script: ScriptEntry,
  files: readonly InventoryFile[],
): string[] {
  const step = stepOf4x(script, files);
  return step && step.stepType !== "Floating" ? framePath4x(step) : [];
}

const quoted = (value: string) => `"${value.replace(/["\\]/g, "\\$&")}"`;

/** A lookup as the 4.x frame read takes it: CSS (type 3) or XPath (type 4). */
function frameSelector(
  ref: SelectorRef,
): Pick<FrameStep4x, "type" | "selector"> | undefined {
  switch (ref.how) {
    case "css":
      return { type: 3, selector: ref.value };
    case "xpath":
      return { type: 4, selector: ref.value };
    case "id":
      return { type: 3, selector: `[id=${quoted(ref.value)}]` };
    case "name":
      return { type: 3, selector: `[name=${quoted(ref.value)}]` };
    case "tag":
      return /^[A-Za-z][\w-]*$/.test(ref.value)
        ? { type: 3, selector: ref.value }
        : undefined;
    case "class": {
      const names = ref.value.trim().split(/\s+/).filter(Boolean);
      return names.length > 0
        ? {
            type: 3,
            selector: names.map((c) => `[class~=${quoted(c)}]`).join(""),
          }
        : undefined;
    }
  }
}

const frameItemId = (script: ScriptEntry, index: number) =>
  `scr:${script.id}:${index}`;

/** SCR-08/4x: the lookups of element and step scripts whose step is in a frame, to look for in that frame. */
export function scriptFrameItems4x(
  evidence: GroupInputBase["evidence"],
  query?: string,
): FrameStep4x[] {
  const files = filesOf("4.x", { evidence, query });
  return lookupsOf(inventory("4.x", files))
    .flatMap(({ script, lookups }) => {
      const framePath = scriptFramePath4x(script, files);
      if (framePath.length === 0) return [];
      return lookups.flatMap((ref, index): FrameStep4x[] => {
        const selector = frameSelector(ref);
        return selector
          ? [{ id: frameItemId(script, index), ...selector, framePath }]
          : [];
      });
    })
    .slice(0, MAX_CASE_LOOKUPS);
}

const LOOKUP_KIND: Record<SelectorRef["how"], string> = {
  css: "a CSS selector",
  id: "an element ID",
  class: "a class name",
  tag: "a tag name",
  name: "a name attribute",
  xpath: "an XPath",
};

/**
 * SCR-08 (inferred, coverage manifest): each element lookup a script names
 * should find a visible element in the frame the player runs the script in
 * (5.x element-identification.ts:81-94@3f3adba; 4.x
 * element-identification.helpers.ts:29-41@bbb4cbc). The player never
 * extracts selectors, so a miss is a candidate. A row names a lookup by
 * its place in the script, never by its text.
 */
function lookupFindings(
  version: AptyVersion,
  input: GroupInputBase & { page?: unknown },
  keep: (kind: ScriptKind) => boolean,
): Finding[] {
  const page = input.page as PageFacts4x | PageFacts5x | undefined;
  const mode = page?.mode;
  const seen = page?.lookups;
  if (!seen) return [];
  const condition = `SCR-08/${version === "4.x" ? "4x" : "5x"}`;
  const files = filesOf(version, input);
  return lookupsOf(
    inventoryFor(version, input).filter((s) => keep(s.kind)),
  ).flatMap(({ script, lookups }): Finding[] => {
    const subject = `${script.owner} → ${script.field}`;
    const base = {
      ruleId: "SCR-08" as const,
      condition,
      group: "Scripts" as const,
      evidence: [`${script.file}: ${script.field}`],
    };
    // An isolated injected 4.x player runs segment-js in its own frame
    // (segments.helpers.ts:41-50, deserialize.helpers.ts:10-17), whose
    // document is probably not the page's: the top frame's answer is no
    // answer for it (inferred, not run).
    const ownFrame =
      script.aptyFrame ||
      (script.kind === "segment" &&
        mode === "injected" &&
        (page as PageFacts4x | undefined)?.playerRoot === "isolated");
    if (version === "4.x" && (ownFrame || script.worldUnknown)) {
      const finds =
        lookups.length === 1
          ? "lookup finds"
          : `${lookups.length} lookups find`;
      return [
        {
          ...base,
          label: ownFrame
            ? `${subject}: its element lookups run in the player's own frame`
            : `${subject}: where its element lookups run is not known`,
          status: "unknown",
          reason: ownFrame
            ? `This injected player runs the ${script.kind === "segment" ? "segment" : "step"} script isolated in its own frame, so what its ${finds} there is not known from the page.`
            : `With its isolation bundle this injected player runs step scripts in its own frame; whether this page uses that bundle was not read, so what its ${finds} is not known.`,
          subject: `${script.id}:SCR-08`,
        },
      ];
    }
    const framePath = version === "4.x" ? scriptFramePath4x(script, files) : [];
    // The 5.x player runs a rule script in the top frame and in every iframe,
    // true if any frame's is once all have answered (ipc.service.ts:253-266,
    // iframe ipc.service.ts:188-199@3f3adba), and sends an element script to
    // every iframe too (filter-iframe-tool-items.ts:82-89@719b998a). Both
    // players run a load script once in each frame (iframe
    // ipc.service.ts:376-378@3f3adba; 4.x script-execution.service.ts:14-21@bbb4cbc).
    const needsAll =
      version === "5.x" &&
      (script.kind === "rule" || script.kind === "element");
    const everyFrame =
      needsAll || script.kind === "load" || script.kind === "app";
    const kind =
      script.kind === "load" || script.kind === "app"
        ? "application"
        : script.kind;
    // The 4.x player runs rule scripts in the top window and a floating or
    // unframed step's scripts in the top frame; other scripts' frames are not traced.
    const topOnly4x =
      version === "4.x" &&
      (script.kind === "rule" ||
        script.kind === "element" ||
        script.kind === "step");
    const silent =
      script.version === "5.x" && script.kind === "rule"
        ? Math.max(
            0,
            ...lookups.map((ref) => {
              const read = seen[lookupKey(ref)];
              return read?.state === "found" ? (read.inFrames?.unread ?? 0) : 0;
            }),
          )
        : 0;
    const out: Finding[] = [];
    const frameRows: Finding[] =
      silent > 0
        ? [silentFrameFinding(script, silent, input.evidence.playerRelease)]
        : [];
    let unchecked = 0;
    lookups.forEach((ref, index) => {
      const which = `lookup ${index + 1} of ${lookups.length} (${LOOKUP_KIND[ref.how]})`;
      const at = `${script.id}:SCR-08:${index}`;
      const row = (
        status: "unknown",
        label: string,
        reason: string,
        lead?: { fix: string },
      ): Finding => ({
        ...base,
        label: `${subject}: element ${which} ${label}`,
        status,
        reason: `${subject}: ${reason}`,
        subject: at,
        ...(lead ? { candidate: true, fix: lead.fix } : {}),
      });
      const tryIt = {
        fix: "On the page where the script should work, try the script's lookup in the browser's developer tools in the frame the step is in; if it finds nothing, update the script in Studio and publish again.",
      };
      if (framePath.length > 0) {
        const found = framedLookupRow(
          page as PageFacts4x,
          frameItemId(script, index),
          framePath,
        );
        if (found === "unprobed") unchecked += 1;
        else if (found !== "here") {
          out.push(
            found.lead
              ? row("unknown", found.label, found.reason, tryIt)
              : row("unknown", found.label, found.reason),
          );
        }
        return;
      }
      const result: LookupResult | undefined = seen[lookupKey(ref)];
      if (!result) {
        unchecked += 1;
        return;
      }
      if (result.state === "invalid") {
        out.push(
          row(
            "unknown",
            "could not be checked",
            `the browser does not accept ${which} as written (a jQuery-only selector such as :visible or :contains?), so whether it finds an element was not checked.`,
          ),
        );
        return;
      }
      if (result.count > 0 && result.visible) return;
      const frames = result.inFrames;
      const top = result.count === 0 ? "nothing" : "only hidden elements";
      if (everyFrame) {
        // Injected, the player runs only in frames whose tools script
        // registered (ipc.service.ts:271-273), which a cross-origin frame
        // without the snippet does not (R1-m11).
        if (
          frames?.visible &&
          mode === "injected" &&
          frames.visibleSameOrigin === false
        ) {
          out.push(
            row(
              "unknown",
              `finds ${top} in the top frame and a visible match only in a cross-origin iframe`,
              `the injected player runs this ${kind} script only in frames where its own script is loaded, and a cross-origin iframe has it only if that iframe's page carries the Apty snippet, so whether the player sees that match is not known.`,
            ),
          );
          return;
        }
        if (frames?.visible) return;
        out.push(
          frames && frames.unread === 0
            ? row(
                "unknown",
                `finds ${top} in the top frame or any iframe`,
                `the player runs this ${kind} script in the top frame and in every iframe, and no frame of the page has a visible match for element ${which} now, so the script likely finds no usable element here. The player does not check a script's lookups itself, so this is a lead, not a decided cause.`,
                tryIt,
              )
            : row(
                "unknown",
                `finds ${top} in the top frame`,
                `the player also runs this ${kind} script in every iframe${needsAll ? ", and a match in any of them counts only once every iframe has answered" : ""}; ${frames ? `${frames.unread} of the page's iframes did not answer` : "only the page's top frame was read"}, so this is not a lead.`,
              ),
        );
        return;
      }
      if (frames?.visible) {
        out.push(
          topOnly4x
            ? row(
                "unknown",
                "finds a visible element only inside an iframe",
                `element ${which} matches only inside an iframe, but the player runs this script in the top page, where a document lookup does not reach into iframes (rule-engine.service.ts:83-86, play-flow.service.ts:273-283@149cfc0), so the script likely finds no usable element. The player does not check a script's lookups itself, so this is a lead, not a decided cause.`,
                {
                  fix: "Look the element up in the iframe's document (for example the iframe element's contentDocument), or, for a step, name the iframe in the step's frame path in Studio, and publish again.",
                },
              )
            : row(
                "unknown",
                "finds a visible element only inside an iframe",
                `element ${which} matches only inside an iframe, and which frames the player runs this script in was not decided, so this is not a lead.`,
              ),
        );
        return;
      }
      out.push(
        row(
          "unknown",
          result.count === 0
            ? "finds nothing on this page"
            : "finds only hidden elements",
          `${result.count === 0 ? `element ${which} matches no element` : `element ${which} matches ${result.count} element(s), none of them visible,`} in the page's top frame now${frames && frames.unread === 0 ? " or in any iframe" : ""}, so the script likely finds no usable element here. The player does not check a script's lookups itself, so this is a lead, not a decided cause.`,
          {
            fix: "On the page where the script should work, try the script's lookup in the browser's developer tools; if it finds nothing, update the script in Studio and publish again.",
          },
        ),
      );
    });
    if (out.length > 0) return [...out, ...frameRows];
    if (unchecked > 0) {
      return [
        ...frameRows,
        {
          ...base,
          label: `${subject}: ${unchecked} of its ${lookups.length} element lookups ${unchecked === 1 ? "was" : "were"} not checked`,
          status: "unknown",
          reason:
            framePath.length > 0
              ? `The frame the step is in was not read for ${unchecked} of this script's lookups (a case checks at most ${MAX_CASE_LOOKUPS}, and lookups by an unusual tag name are not read in a frame).`
              : `A case checks at most ${MAX_CASE_LOOKUPS} element lookups, so ${unchecked} of this script's were not read.`,
          subject: `${script.id}:SCR-08`,
        },
      ];
    }
    return [
      {
        ...base,
        label: `${subject}: its ${lookups.length === 1 ? "element lookup finds a visible element" : `${lookups.length} element lookups find visible elements`} ${framePath.length > 0 ? "in the step's frame" : "on this page"}`,
        status: "pass",
        subject: `${script.id}:SCR-08`,
      },
      ...frameRows,
    ];
  });
}

/**
 * SCR-26/5x: the player asks the top frame and every ready iframe for a rule
 * script's answer and needs them all: one that fails makes the answer false
 * (`Promise.all` in a try, ipc.service.ts:253-266@3f3adba), and one that is
 * silent for 500 ms uses up the 15 tries (SCR-23). An iframe that did not
 * answer the Agent may answer the player, so this is a candidate.
 */
function silentFrameFinding(
  script: ScriptEntry,
  silent: number,
  release: string | undefined,
): Finding {
  const change = changedIn5x(release, RULE_FAILS_ALONE_FROM);
  return {
    ruleId: "SCR-26",
    condition: "SCR-26/5x",
    group: "Scripts",
    label: `${script.owner} → ${script.field}: needs an answer from every iframe, and ${silent} did not answer the Agent`,
    status: "unknown",
    candidate: true,
    reason: `The player runs this rule script in the top page and in every iframe it runs in, and needs an answer from all of them: if one fails, the rule reads false even where another frame finds what it looks for; if one stays silent, the player gives up after 15 tries and ${change === "after" ? "the rule is not met" : change === "before" ? "no rule on the page gets a new result" : `the rule is not met (before player ${RULE_FAILS_ALONE_FROM}, no rule on the page gets a new result)`}. ${silent} of the page's iframes did not answer the Agent; whether they answer the player is not known.`,
    fix: "Look in the page's console for a rule that could not be evaluated or an operation that failed after 15 attempts; if it is there, replace the script with a condition the player reads without the iframes, such as an element or window variable, and publish.",
    evidence: [`${script.file}: ${script.field}`],
    subject: `${script.id}:SCR-26`,
  };
}

/** SCR-08/4x: one lookup of a framed step's script, in the frame the step's path leads to. */
function framedLookupRow(
  page: PageFacts4x,
  id: string,
  path: readonly string[],
): "here" | "unprobed" | { label: string; reason: string; lead: boolean } {
  const located = elementWhere4x(page, id, path);
  switch (located.kind) {
    case "unprobed":
      return "unprobed";
    case "no-frame":
      return {
        label: "was not checked: the step's frame is not on this page",
        reason:
          "the frame the step's path leads to was not found on this page, so the script's lookup was not checked where the player runs it (the step's frame rows say why).",
        lead: false,
      };
    case "top":
      return "unprobed";
    case "frame": {
      if (located.zeroSize || located.reach.reach !== "reachable") {
        return {
          label: "was not checked in the step's frame",
          reason: `the player may not run in the step's frame (${placeText(located.place)}), so what the script's lookup finds there was not judged.`,
          lead: false,
        };
      }
      if (located.state === "present") return "here";
      if (located.state === "unknown") {
        return {
          label: "could not be checked in the step's frame",
          reason: `the step's frame (${placeText(located.place)}) did not run the lookup (a jQuery-only selector such as :visible or :contains, or no answer), so what it finds there is not known.`,
          lead: false,
        };
      }
      if (located.state !== "absent") {
        return {
          label: "finds a covered or hidden first match in the step's frame",
          reason: `in the step's frame (${placeText(located.place)}) the lookup's first match is covered or hidden now; only the first match is read there, and the script may use another, so this is not a lead.`,
          lead: false,
        };
      }
      return {
        label: "finds nothing in the step's frame",
        reason: `the player runs this script in the step's frame (${placeText(located.place)}), and the lookup's first match is missing or has no size there now, so the script likely finds no usable element. The player does not check a script's lookups itself, so this is a lead, not a decided cause.`,
        lead: true,
      };
    }
  }
}

function runScripts(
  version: AptyVersion,
  input: GroupInputBase & { page?: PageFacts4x | unknown },
): GroupOutput {
  // The validation check reads its own validators.
  const ownRows = input.symptoms.includes("S-VALIDATION");
  const findings = scriptFindings(
    version,
    input,
    (kind) =>
      !APPLICATION_SCRIPTS.has(kind) && !(ownRows && kind === "validator"),
  );
  return collectCited(version, [
    ...findings,
    ...lookupFindings(version, input, (kind) => !APPLICATION_SCRIPTS.has(kind)),
    ...worldFindings(
      version,
      input,
      (kind) => !APPLICATION_SCRIPTS.has(kind),
      true,
    ),
    ...(version === "5.x"
      ? [
          ...augmentationFindings(input, input.page as PageFacts5x | undefined),
          // The case keeps the element check's CAP-02 when it gave one (orchestrator.ts).
          ...[ignoreRulesRow(input.evidence)].filter(
            (row): row is Finding => row !== undefined,
          ),
        ]
      : []),
    ...(version === "4.x"
      ? [
          ...cspFindings(
            scripts4xOf(input),
            input.page as PageFacts4x | undefined,
            input.evidence,
          ),
          ...segmentDataFindings(
            input.evidence,
            input.page as PageFacts4x | undefined,
          ),
          ...segmentPathFindings(input.evidence),
          ...flowControlFindings(scripts4xOf(input)),
        ]
      : []),
  ]);
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const USER_ID = "the user ID (userIdentificationConfig)";

/** The top-level augmentation keys each 5.x rule and the user ID read, with who reads them. */
function augmentationUses(
  evidence: GroupInputBase["evidence"],
): Map<string, string> {
  const uses = new Map<string, string>();
  const visit = (node: unknown, owner: string) => {
    if (!isRec(node)) return;
    const left = node.left;
    if (
      node.type === "condition" &&
      isRec(left) &&
      left.source === "augmentation" &&
      typeof left.key === "string" &&
      left.key !== ""
    ) {
      const key = left.key.split(".")[0] as string;
      if (!uses.has(key)) uses.set(key, owner);
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) visit(child, owner);
    }
  };
  const rules = evidence.files["rule.json"];
  if (rules?.status === "ok" && Array.isArray(rules.json)) {
    for (const rule of rules.json.filter(isRec)) {
      visit(rule.definition, `rule "${String(rule.name ?? rule.id ?? "?")}"`);
    }
  }
  const appData = evidence.files["app-data.json"];
  const ident =
    appData?.status === "ok" &&
    isRec(appData.json) &&
    isRec(appData.json.config)
      ? appData.json.config.userIdentificationConfig
      : undefined;
  if (
    isRec(ident) &&
    ident.type === "Augmentation" &&
    typeof ident.value === "string" &&
    ident.value
  ) {
    const key = ident.value.split(".")[0] as string;
    uses.set(key, USER_ID);
  }
  return uses;
}

/**
 * SCR-10: each augmentation key a 5.x rule or the user ID reads must be one
 * the page's `window.aptyAugmentation` holds. DOM_CHANGE scripts merge their
 * results into it (apty-dap @3f3adba
 * `player-rule-evaluation.bindings.ts:132-184`,
 * `window-ipc-handles.service.ts:62-75`). The keys are read in the MAIN
 * world; nothing runs. With an item named, only its own rules count.
 */
function augmentationFindings(
  { evidence, symptoms, query }: GroupInputBase,
  page: PageFacts5x | undefined,
): Finding[] {
  const uses = augmentationUses(evidence);
  const kind = query ? kindAsked(symptoms) : undefined;
  if (kind && query) {
    for (const [key, owner] of uses) if (owner !== USER_ID) uses.delete(key);
    for (const { key, rule } of pageKeysOf(evidence, kind, query)) {
      if (!uses.has(key)) uses.set(key, `rule "${rule.name}"`);
    }
  }
  const seen = page?.augmentation;
  if (uses.size === 0 || !seen) return [];
  const out: Finding[] = [];
  if (seen.state === "unreadable") {
    return [
      {
        ruleId: "SCR-10",
        condition: "SCR-10/5x",
        group: "Scripts",
        label:
          "The page's augmentation could not be read without running page code",
        status: "unknown",
        candidate: true,
        reason:
          "window.aptyAugmentation is a getter on this page, so its keys were not read.",
        subject: "augmentation",
      },
    ];
  }
  const present = new Set(seen.state === "keys" ? seen.keys : []);
  for (const [key, owner] of uses) {
    if (present.has(key)) continue;
    out.push({
      ruleId: "SCR-10",
      condition: "SCR-10/5x",
      group: "Scripts",
      label: `Augmentation key "${key}" is missing on this page`,
      status: "fail",
      reason: `Key "${key}" is used by ${owner}, but the page's window.aptyAugmentation has no such key, so no DOM_CHANGE script produced it here and the value reads as missing.`,
      fix: "Check the application's DOM_CHANGE script that should set this key, or the key's name in the rule.",
      evidence: [
        `window.aptyAugmentation: ${seen.state === "keys" ? `${seen.keys.length} keys` : "absent"}`,
      ],
      subject: `augmentation:${key}`,
    });
  }
  if (
    seen.state === "absent" &&
    page?.widgetPresent === true &&
    out.length > 0
  ) {
    out.push({
      ruleId: "SCR-10",
      condition: "C-9",
      group: "Scripts",
      label: "No augmentation at all while the widget is on the page",
      status: "info",
      reason:
        "The widget is on the page but window.aptyAugmentation is not: the player's window script may not be running (see C-9).",
      subject: "augmentation:c-9",
    });
  }
  return out;
}

/**
 * Storage conditions are read from the page, not the segment script
 * (setApplicationStorageData, segments.helpers.ts:92-113@bbb4cbc).
 */
const STORAGE_CATEGORIES = new Set([
  "LOCAL_STORAGE",
  "SESSION_STORAGE",
  "WINDOW_VARIABLE",
]);

/**
 * The 4.x segment script's result is used only where something reads it:
 * an `application_customData` segment key, a Custom user ID, or a rule's
 * segment data (rules-context-builder.effects.ts:102, whose use in the
 * closed rules engine is not known). With none of those, a script that
 * returns nothing (and may only write storage for storage segments) loses
 * nothing; with rules only, whether it matters is not known.
 */
function segmentResultUnread(
  evidence: GroupInputBase["evidence"],
): { status: "info" | "unknown"; reason: string } | undefined {
  if (segmentDataUses(evidence).size > 0) return undefined;
  const rules = evidence.files["rules.json"];
  const hasRules =
    rules?.status === "ok" &&
    Array.isArray(rules.json) &&
    rules.json.length > 0;
  return hasRules
    ? {
        status: "unknown",
        reason:
          "No segment and no Custom user ID reads the segment script's result; the rules receive it as segment data, and whether one reads it is not known.",
      }
    : {
        status: "info",
        reason:
          "No segment, rule or Custom user ID reads the segment script's result, so returning nothing loses nothing here.",
      };
}

/** The segment-script keys each 4.x segment and a Custom user ID read, with who reads them. */
function segmentDataUses(
  evidence: GroupInputBase["evidence"],
): Map<string, string> {
  const uses = new Map<string, string>();
  for (const { segment, condition } of segmentConditions(evidence)) {
    const path =
      typeof condition.key === "string"
        ? condition.key.replace(/^\$\.?/, "")
        : "";
    const key = /^application_customData(?:\.|\[['"]?)([^.[\]'"]+)/.exec(
      path,
    )?.[1];
    if (key && !uses.has(key)) uses.set(key, `segment "${segment}"`);
  }
  const appData = evidence.files["app-data.json"];
  const ident =
    appData?.status === "ok" && isRec(appData.json)
      ? appData.json.userIdentification
      : undefined;
  if (
    isRec(ident) &&
    ident.type === "Custom" &&
    typeof ident.value === "string" &&
    ident.value &&
    !uses.has(ident.value)
  ) {
    uses.set(ident.value, "the user ID (userIdentification Custom)");
  }
  return uses;
}

/**
 * SCR-11/4x: each segment-script key a 4.x segment
 * (`application_customData.<key>`, common-store-utils.ts:96-99) or a Custom
 * user ID (top level, user-identification.effects.ts:135-138@bbb4cbc) reads
 * must be in the script's result. Readable only from an injected player's
 * page window; in Extension mode the result stays in the player's content
 * script, so the row is "?".
 */
function segmentDataFindings(
  evidence: GroupInputBase["evidence"],
  page: PageFacts4x | undefined,
): Finding[] {
  const uses = segmentDataUses(evidence);
  if (uses.size === 0 || !page?.mode) return [];
  const base = {
    ruleId: "SCR-11" as const,
    condition: "SCR-11/4x",
    group: "Scripts" as const,
  };
  const keys = [...uses.keys()].slice(0, 5).join(", ");
  if (page.mode === "extension") {
    return [
      {
        ...base,
        label: "The segment script's keys cannot be read in Extension mode",
        status: "unknown",
        reason: `In Extension mode the player keeps the segment script's result in its own content script, which the Agent cannot read, so whether it holds ${keys} is not known.`,
        subject: "segment-data",
      },
    ];
  }
  const seen = page.segmentData;
  if (!seen || seen.state === "unreadable") {
    return [
      {
        ...base,
        label: "The segment script's keys could not be read",
        status: "unknown",
        candidate: true,
        reason: seen
          ? "window.__APTY_ADVANCED_JS_DATA__ is a getter on this page, so its keys were not read."
          : "The page's segment-script result was not read.",
        subject: "segment-data",
      },
    ];
  }
  // The isolated player keeps the result on its own frame's window
  // (common-store-utils.ts:57-61, the #letznav-frame-script frame), which
  // this read of the page's window does not reach.
  if (page.playerRoot === "isolated" && seen.state !== "keys") {
    return [
      {
        ...base,
        label: "The segment script's keys are kept in the player's own frame",
        status: "unknown",
        reason: `This injected player runs isolated in its own frame and keeps the segment script's result there, so whether it holds ${keys} is not known from the page.`,
        subject: "segment-data",
      },
    ];
  }
  const present = new Set(seen.state === "keys" ? seen.keys : []);
  const out: Finding[] = [];
  for (const [key, owner] of uses) {
    if (present.has(key)) continue;
    out.push({
      ...base,
      label: `Segment-script key "${key}" is missing on this page`,
      status: "fail",
      reason: `Key "${key}" is read by ${owner}, but the segment script's result on this page has no such key, so it reads as undefined.`,
      fix: "Make segment-js return this key (a top-level property of the object it returns), or fix the key's name in the segment.",
      evidence: [
        `window.__APTY_ADVANCED_JS_DATA__: ${seen.state === "keys" ? `${seen.keys.length} keys` : "absent"}`,
      ],
      subject: `segment-data:${key}`,
    });
  }
  return out;
}

/** The 4.x segments' non-storage conditions, with their segment's name. */
function segmentConditions(
  evidence: GroupInputBase["evidence"],
): { segment: string; condition: Rec }[] {
  const segments = evidence.files["segments.json"];
  if (segments?.status !== "ok" || !Array.isArray(segments.json)) return [];
  return segments.json.filter(isRec).flatMap((segment) => {
    const name = String(segment.name ?? segment.id ?? "?");
    const groups = Array.isArray(segment.conditions) ? segment.conditions : [];
    return groups
      .flat()
      .filter(isRec)
      .filter((c) => !STORAGE_CATEGORIES.has(String(c.category)))
      .map((condition) => ({ segment: name, condition }));
  });
}

/**
 * SCR-17/4x: the 4.x player's JSONPath walks a list only through items whose
 * own index is also a value later in the list (`val.indexOf(i) > 0`,
 * segment-executor.helpers.ts:78-84@bbb4cbc), so a `*` or `..` key over a
 * list almost never matches. Whether the value is a list is the page's data:
 * "?" with the key.
 */
function segmentPathFindings(evidence: GroupInputBase["evidence"]): Finding[] {
  const seen = new Set<string>();
  return segmentConditions(evidence).flatMap(({ segment, condition }) => {
    const key = typeof condition.key === "string" ? condition.key : "";
    if (!/\*|\.\.|\[\?\(/.test(key) || seen.has(`${segment}\n${key}`)) {
      return [];
    }
    seen.add(`${segment}\n${key}`);
    return [
      {
        ruleId: "SCR-17" as const,
        condition: "SCR-17/4x",
        group: "Scripts" as const,
        label: `Segment "${segment}" reads "${key}" with a wildcard`,
        status: "unknown" as const,
        reason: `Over a list, the 4.x player's JSONPath visits an item only when its own index is also a value later in the list, so "${key}" almost never matches a list and segment "${segment}" stays inactive; over an object it works. Whether the value is a list is the page's data.`,
        evidence: [`segments.json: segment "${segment}"`],
        subject: `segment-path:${segment}:${key}`,
      },
    ];
  });
}

/**
 * D-09 (letznav-api.helpers.ts:33-69, play-flow.effects.ts:444-474,593-628@bbb4cbc):
 * a step script's `pauseFlow` ends the run (nullifyPlayFlowStep clears the
 * flow, its step and the Client's saved run, AUDIT-CORRECTIONS D5) and
 * `fail` cancels it. `goto` past the flow is SCR-20.
 */
function flowControlFindings(entries: ScriptEntry[]): Finding[] {
  return entries
    .filter((script) => script.kind === "step")
    .flatMap((script): Finding[] => {
      const parsed = parseScript(script.source, WRAPPERS[script.wrapper]);
      if (!parsed.ok) return [];
      const calls = new Set(
        staticFacts(parsed.body, script.version).apiCalls.map((c) => c.name),
      );
      const base = {
        ruleId: "FL4-D-09" as Finding["ruleId"],
        condition: "D-09",
        group: "Scripts" as const,
        status: "unknown" as const,
        candidate: true,
      };
      return [
        ...(calls.has("pauseFlow")
          ? [
              {
                ...base,
                label: `${script.owner}: its script ends the run with pauseFlow`,
                reason:
                  "letzNavApi.flow.pauseFlow does not pause: the 4.x player clears the running flow, its step and the Client's saved run, so the flow stops here and a reload does not resume it.",
                fix: "If the flow should go on later, do not call pauseFlow in this step's script; publish and reload.",
                subject: `${script.id}:pauseFlow`,
              },
            ]
          : []),
        ...(calls.has("fail")
          ? [
              {
                ...base,
                label: `${script.owner}: its script can cancel the run with fail`,
                reason:
                  "letzNavApi.flow.fail cancels the running flow, so it stops at this step when the script calls it.",
                subject: `${script.id}:fail`,
              },
            ]
          : []),
      ];
    });
}

/** Where a 4.x injected player runs step scripts, from its root on the page (R1-M1). */
function stepWorld4x(page: unknown): StepWorld4x {
  const root = (page as PageFacts4x | undefined)?.playerRoot;
  return root === "isolated"
    ? "apty-frame"
    : root === "rendered"
      ? "page"
      : "unknown";
}

/** The player's scripts for this page, each in the world it runs in. */
const inventoryFor = (
  version: AptyVersion,
  input: Pick<GroupInputBase, "evidence" | "query"> & { page?: unknown },
) =>
  inventory(
    version,
    filesOf(version, input),
    (input.page as PageFacts4x | PageFacts5x | undefined)?.mode,
    stepWorld4x(input.page),
    version === "4.x"
      ? clientRelease4x(
          (input.page as PageFacts4x | undefined)?.snippet?.clientVersion,
        )
      : input.evidence.playerRelease,
  );

const scripts4xOf = (
  input: GroupInputBase & { page?: PageFacts4x | unknown },
) => inventoryFor("4.x", input);

/**
 * SCR-12: the page CSP stops what a 4.x script type needs (apty-assist
 * @bbb4cbc): segment-js in Extension mode runs as `new Function` in the
 * page, falling back to an inline `<script>` (`window.var.js:15-53,65-77`);
 * before SVAL_FROM, injected rule, element and activity scripts use the
 * page's `Function` (`rule-engine.service.ts:238-246`,
 * `element-helpers.ts:38-57`, `activities.helper.ts:137-157`);
 * custom-css.css is an inline `<style>` (`custom-theme.service.ts:27-37`).
 * From NONCE_FROM the inline script and style carry the page's
 * `__APTY_CSP_CONFIG__` nonce, which the Agent does not read. 5.x runs scripts in Sval, which needs
 * no `unsafe-eval`. With no policy known the row is "?".
 */
function cspFindings(
  scripts: ReturnType<typeof scripts4xOf>,
  page: PageFacts4x | undefined,
  evidence: GroupInputBase["evidence"],
): Finding[] {
  const allows = page?.cspAllows ?? {};
  const release = clientVersionOf4x(evidence, page ?? {});
  const nonce = changedIn4x(release, NONCE_FROM);
  const sval = changedIn4x(release, SVAL_FROM);
  const out: Finding[] = [];
  const add = (
    subject: string,
    owner: string,
    needs: string,
    allowed: boolean | undefined,
    change?: { from: string; at: Change4x; effect: string; fix: string },
  ) => {
    if (allowed === true) return;
    if (allowed === false && change && change.at !== "before") {
      out.push({
        ruleId: "SCR-12",
        condition: "SCR-12/4x",
        group: "Scripts",
        ...asksClient(change.at, release, page?.mode),
        label: `${owner}: the page CSP may block it (needs ${needs})`,
        status: "unknown",
        candidate: true,
        reason: `${owner} needs ${needs}, which this page's Content-Security-Policy does not allow. ${change.at === "after" ? `Client ${release}` : `From Client ${change.from} (the version here${release ? `, ${release}, was not checked for this` : " is not known"}) the player`} ${change.effect}`,
        fix: change.fix,
        subject: `csp:${subject}`,
      });
      return;
    }
    out.push({
      ruleId: "SCR-12",
      condition: "SCR-12/4x",
      group: "Scripts",
      label:
        allowed === false
          ? `${owner}: the page CSP blocks it (needs ${needs})`
          : `${owner}: whether the page CSP allows ${needs} is not known`,
      status: allowed === false ? "fail" : "unknown",
      ...(allowed === false
        ? {
            reason: `${owner} needs ${needs}, which this page's Content-Security-Policy does not allow, so the player cannot run or apply it.`,
            fix: `Allow ${needs} in the page's CSP for the Apty player, or move the logic out of this script.`,
          }
        : {
            candidate: true,
            // The cause list shows the reason alone: it names the script, or two read the same.
            reason: `${owner} needs ${needs}; neither the page's CSP header nor a <meta> policy was read, so whether it is allowed is not known.`,
          }),
      subject: `csp:${subject}`,
    });
  };
  const byNonce = {
    from: NONCE_FROM,
    at: nonce,
    effect:
      "puts the nonce from window.__APTY_CSP_CONFIG__.nonce on it, so it works only if the page sets that to the nonce in its policy. The Agent does not read that value.",
    fix: `Have the application set window.__APTY_CSP_CONFIG__ = { nonce: "<the page's CSP nonce>" } before the player starts, with Client ${NONCE_FROM} or later.`,
  };
  const or = (a: boolean | undefined, b: boolean | undefined) =>
    a === true || b === true
      ? true
      : a === false && b === false
        ? false
        : undefined;
  for (const script of scripts) {
    if (script.source.trim() === "") continue;
    if (script.kind === "segment" && page?.mode !== "injected") {
      add(
        script.id,
        "segment-js.js",
        "'unsafe-eval' or inline scripts",
        or(allows.eval, allows.inlineScript),
        byNonce,
      );
    }
    if (
      page?.mode === "injected" &&
      sval !== "after" &&
      (script.kind === "rule" ||
        script.kind === "element" ||
        script.kind === "activity")
    ) {
      add(
        script.id,
        `${script.owner} → ${script.field}`,
        "'unsafe-eval'",
        allows.eval,
        {
          from: SVAL_FROM,
          at: sval,
          effect:
            "runs it in its own interpreter, which needs no 'unsafe-eval'.",
          fix: `Check the Client version: on ${SVAL_FROM} or later the policy does not stop this script; before it, update the Client or allow 'unsafe-eval'.`,
        },
      );
    }
  }
  const css = evidence.files["custom-css.css"];
  if (css?.status === "ok" && css.text?.trim()) {
    add(
      "custom-css",
      "custom-css.css",
      "inline styles",
      allows.inlineStyle,
      byNonce,
    );
  }
  return out;
}

export const scripts5x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts5x }
> = {
  id: "scripts-5x",
  version: "5.x",
  groups: ["Scripts"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) =>
    version !== "5.x"
      ? []
      : [
          "rule.json",
          ...(symptom === "S-SCRIPT" ? TOOL_SCRIPT_FILES : []),
          ...(STEP_SYMPTOMS.has(symptom) && context?.itemId
            ? [`workflow-${context.itemId}.json`]
            : []),
        ],
  run: (input) => runScripts("5.x", input),
};

export const scripts4x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts4x }
> = {
  id: "scripts-4x",
  version: "4.x",
  groups: ["Scripts"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) =>
    version !== "4.x"
      ? []
      : [
          "rules.json",
          "segment-js.js",
          "custom-css.css",
          "activities.json",
          "custom-js.js",
          ...(symptom === "S-SCRIPT" ? TOOL_SCRIPT_FILES : []),
          ...(STEP_SYMPTOMS.has(symptom) && context?.itemId
            ? [flowStepsFile(context.itemId)]
            : []),
        ],
  run: (input) => runScripts("4.x", input),
};

/**
 * The 5.x application scripts (application-script.json): DOM_CHANGE
 * scripts, whose results the player merges into window.aptyAugmentation
 * (SCR-04/5x, SCR-14/5x), and APPLICATION_LOAD scripts. They run for the application,
 * not per rule, so they are read as their own group beside the rule scripts.
 * In Extension mode their window writes stay in the isolated world (SCR-07/5x).
 */
export const applicationScripts5x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts5x }
> = {
  id: "application-scripts-5x",
  version: "5.x",
  groups: ["Scripts"],
  files: (version: AptyVersion) =>
    version === "5.x" ? ["application-script.json"] : [],
  run: (input) => {
    const unread = !readsAugmentation(input.evidence);
    return collectCited(
      "5.x",
      [
        ...scriptFindings("5.x", input, (kind) =>
          APPLICATION_SCRIPTS.has(kind),
        ),
        ...lookupFindings("5.x", input, (kind) =>
          APPLICATION_SCRIPTS.has(kind),
        ),
        ...worldFindings(
          "5.x",
          input,
          (kind) => APPLICATION_SCRIPTS.has(kind),
          false,
        ),
      ].map((f) => (unread && isDomChangeLead(f) ? asUnread(f) : f)),
    );
  },
};

/** The DOM_CHANGE script findings that matter only through the keys the script sets. */
const DOM_CHANGE_LEADS = new Set(["SCR-04", "SCR-14", "SCR-08"]);

const isDomChangeLead = (f: Finding): boolean =>
  DOM_CHANGE_LEADS.has(f.ruleId) &&
  f.label.includes("DOM_CHANGE script") &&
  f.status !== "pass" &&
  f.status !== "info";

/**
 * Whether any 5.x rule or the user ID reads `window.aptyAugmentation`, where
 * the player merges the DOM_CHANGE scripts' results: a custom-script rule
 * may read it in its code.
 */
function readsAugmentation(evidence: GroupInputBase["evidence"]): boolean {
  if (augmentationUses(evidence).size > 0) return true;
  const rules = evidence.files["rule.json"];
  return (
    rules?.status === "ok" &&
    JSON.stringify(rules.json ?? null).includes("aptyAugmentation")
  );
}

/** A lead no rule depends on: shown as information, never as a possible cause. */
function asUnread(f: Finding): Finding {
  const { candidate: _candidate, inferred: _inferred, fix: _fix, ...rest } = f;
  return {
    ...rest,
    status: "info",
    reason: `${f.reason ?? f.label} No rule and not the user ID read window.aptyAugmentation, where the player puts this script's result, so it cannot change which item shows or starts.`,
  };
}

/** SCR-22/5x: the inputs of the Workday or Salesforce user session. */
export const userSession5x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts5x }
> = {
  id: "user-session-5x",
  version: "5.x",
  groups: ["Scripts"],
  files: (version: AptyVersion) => (version === "5.x" ? ["app-data.json"] : []),
  run: (input) =>
    collectCited("5.x", userSessionRows(input.evidence, input.page)),
};
