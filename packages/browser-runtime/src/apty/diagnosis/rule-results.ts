/**
 * rule.json evaluated on the page before a check (SE flow WP5): the keys
 * the rules read are read from the tab (`probes/page-inputs.ts`), regex
 * conditions run in the regex worker, and the pass is decided as the 5.x
 * player decides it. The checks read the results; nothing here is a model
 * call.
 */
import {
  changedIn5x,
  rules as engine,
  NUMBERS_COMPARED_FROM,
  type RegexOutcome,
  RULES_ISOLATED_FROM,
  releaseAtLeast,
  UNSET_WINDOW_FROM,
} from "@apty/agent-core";
import { tabElementProbeOf } from "../element-probe.js";
import {
  type PageInputFacts,
  type PageInputRequest,
  readPageInputsInPage,
} from "../probes/page-inputs.js";
import { type DevModePanel, devModePanelOnTab } from "../probes/tab-page.js";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import type { Probe } from "./element-not-found.js";
import { fileOf, playerVersionOf, text } from "./pack-kit.js";
import { ruleElementStates } from "./rule-elements.js";
import { keptRows } from "./schema-causes.js";
import type { ClientEvidence, RuleEvaluation } from "./types.js";

export type ReadPage = (
  tabId: number,
  request: PageInputRequest,
) => Promise<PageInputFacts | undefined>;

async function readTab(
  tabId: number,
  request: PageInputRequest,
): Promise<PageInputFacts | undefined> {
  try {
    const [first] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: readPageInputsInPage,
      args: [request],
    });
    return first?.result as PageInputFacts | undefined;
  } catch {
    return undefined;
  }
}

function inputsFrom(facts: PageInputFacts): engine.RuleInputs {
  const platform = engine.platformOf(facts.userAgent);
  const blocked = "the page does not allow its storage to be read";
  return {
    page: facts.page,
    os: platform.os,
    browser: platform.browser,
    device: platform.device,
    country: engine.countryOfTimezone(facts.timezone),
    window: facts.window,
    ...(facts.storageBlocked
      ? {}
      : {
          localStorage: facts.localStorage,
          sessionStorage: facts.sessionStorage,
        }),
    cookie: facts.cookie,
    ...(facts.augmentation ? { augmentation: facts.augmentation } : {}),
    now: new Date(),
    unread: {
      ...(facts.storageBlocked
        ? { localStorage: blocked, sessionStorage: blocked }
        : {}),
      element: "the rule's element is not in its element pool",
    },
  };
}

/**
 * The player's own result beside the Agent's: a rule the player lists as
 * connected is true, any other false. Where only the player decides, its
 * result stands, except that an empty list alone says too little; where the
 * two differ, the rule is open. A name two rules share tells nothing.
 */
function withPlayerResults(
  evaluation: RuleEvaluation,
  panel: DevModePanel | undefined,
): RuleEvaluation {
  const { rules: listed, segments } = panel ?? {};
  if (!listed && !segments) return evaluation;
  const connected = {
    ...(segments ? { segments } : {}),
    ...(listed ? { rules: listed } : {}),
  };
  if (!listed) return { ...evaluation, connected };
  const named = Object.entries(evaluation.names);
  const results = { ...evaluation.results };
  const player: NonNullable<RuleEvaluation["player"]> = {};
  for (const [id, name] of named) {
    if (named.filter(([, other]) => other === name).length > 1) continue;
    const agent = evaluation.results[id] ?? "unknown";
    const says = listed.includes(name.trim());
    if (says === agent || (agent === "unknown" && listed.length === 0)) {
      continue;
    }
    player[id] = { agent, says };
    results[id] = agent === "unknown" ? says : "unknown";
  }
  return { ...evaluation, results, player, connected };
}

function hasDefect(release: string | undefined, fixedIn: string): engine.Tri {
  const change = changedIn5x(release, fixedIn);
  return change === "unknown" ? "unknown" : change === "before";
}

function decidedByDefect(
  pass: engine.PassResult,
  fixed: engine.PassResult,
): NonNullable<RuleEvaluation["defects"]> {
  return Object.fromEntries(
    Object.entries(pass.results).flatMap(([id, result]) => {
      const other = fixed.results[id];
      const by = (pass.traces[id] ?? []).flatMap((t) => t.defect ?? []);
      return by.length > 0 &&
        result !== other &&
        result !== "unknown" &&
        other !== "unknown"
        ? [[id, [...new Set(by)]]]
        : [];
    }),
  );
}

export async function withRuleResults(
  evidence: ClientEvidence,
  tabId: number | undefined,
  pageUrl: string | undefined,
  {
    readPage = readTab,
    regex = regexRunner(),
    probe = tabElementProbeOf({ tabId }),
    readPanel = devModePanelOnTab,
  }: {
    readPage?: ReadPage;
    regex?: RegexRunner;
    probe?: Probe;
    readPanel?: typeof devModePanelOnTab;
  } = {},
): Promise<ClientEvidence> {
  const ruleFile = fileOf(evidence, "rule.json");
  if (
    !pageUrl ||
    playerVersionOf(evidence) === "4.x" ||
    ruleFile.status !== "ok"
  ) {
    return evidence;
  }
  const rows = keptRows(ruleFile);
  const toEvaluate = rows.flatMap((r) => {
    const id = text(r.id);
    return id ? [{ id, name: text(r.name), definition: r.definition }] : [];
  });
  if (toEvaluate.length === 0) return evidence;
  const keys = engine.keysOf(toEvaluate);
  const facts =
    tabId === undefined
      ? undefined
      : await readPage(tabId, {
          window: keys.window ?? [],
          localStorage: keys.localStorage ?? [],
          sessionStorage: keys.sessionStorage ?? [],
          cookie: keys.cookie ?? [],
          augmentation: keys.augmentation ?? [],
        });
  // With no value from the page at all, the rows stay as "decided in the browser".
  if (!facts) return evidence;
  const inputs = {
    ...inputsFrom(facts),
    elements: await ruleElementStates(rows, probe),
  };
  const outcomes = new Map<string, RegexOutcome>();
  for (const { pattern, input } of engine.regexPairsOf(toEvaluate, inputs)) {
    const key = `${pattern}\u0000${input}`;
    if (!outcomes.has(key)) outcomes.set(key, await regex.test(pattern, input));
  }
  const isolateInvalid = evidence.playerRelease
    ? releaseAtLeast(evidence.playerRelease, RULES_ISOLATED_FROM)
    : undefined;
  const passWith = (defects: engine.PlayerDefects) =>
    engine.evaluatePass(
      toEvaluate,
      inputs,
      (pattern, input) =>
        outcomes.get(`${pattern}\u0000${input}`) ?? "unavailable",
      { isolateInvalid: isolateInvalid === true, defects },
    );
  const pass = passWith({
    numbers: hasDefect(evidence.playerRelease, NUMBERS_COMPARED_FROM),
    unset: hasDefect(evidence.playerRelease, UNSET_WINDOW_FROM),
  });
  const defects = decidedByDefect(
    pass,
    passWith({ numbers: false, unset: false }),
  );
  return {
    ...evidence,
    ruleEval: withPlayerResults(
      {
        pageUrl,
        results: pass.results,
        traces: pass.traces,
        names: Object.fromEntries(
          toEvaluate.map((r) => [r.id, r.name ?? r.id]),
        ),
        ...(pass.invalid
          ? {
              invalid: {
                ...pass.invalid,
                ...(isolateInvalid === undefined
                  ? { releaseUnknown: true }
                  : {}),
              },
            }
          : {}),
        ...(pass.invalidRules ? { invalidRules: pass.invalidRules } : {}),
        ...(Object.keys(defects).length > 0 ? { defects } : {}),
      },
      tabId === undefined ? undefined : await readPanel(tabId),
    ),
  };
}
