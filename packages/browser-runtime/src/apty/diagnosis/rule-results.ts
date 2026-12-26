/**
 * rule.json evaluated on the page before a check (SE flow WP5): the keys
 * the rules read are read from the tab (`probes/page-inputs.ts`), regex
 * conditions run in the regex worker, and the pass is decided as the 5.x
 * player decides it. The checks read the results; nothing here is a model
 * call.
 */
import {
  rules as engine,
  type RegexOutcome,
  RULES_ISOLATED_FROM,
  releaseAtLeast,
} from "@apty/agent-core";
import { tabElementProbeOf } from "../element-probe.js";
import {
  type PageInputFacts,
  type PageInputRequest,
  readPageInputsInPage,
} from "../probes/page-inputs.js";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import type { Probe } from "./element-not-found.js";
import { fileOf, playerVersionOf, text } from "./pack-kit.js";
import { ruleElementStates } from "./rule-elements.js";
import { keptRows } from "./schema-causes.js";
import type { ClientEvidence } from "./types.js";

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

export async function withRuleResults(
  evidence: ClientEvidence,
  tabId: number | undefined,
  pageUrl: string | undefined,
  {
    readPage = readTab,
    regex = regexRunner(),
    probe = tabElementProbeOf({ tabId }),
  }: { readPage?: ReadPage; regex?: RegexRunner; probe?: Probe } = {},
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
  const pass = engine.evaluatePass(
    toEvaluate,
    inputs,
    (pattern, input) =>
      outcomes.get(`${pattern}\u0000${input}`) ?? "unavailable",
    { isolateInvalid: isolateInvalid === true },
  );
  return {
    ...evidence,
    ruleEval: {
      pageUrl,
      results: pass.results,
      traces: pass.traces,
      names: Object.fromEntries(toEvaluate.map((r) => [r.id, r.name ?? r.id])),
      ...(pass.invalid
        ? {
            invalid: {
              ...pass.invalid,
              ...(isolateInvalid === undefined ? { releaseUnknown: true } : {}),
            },
          }
        : {}),
      ...(pass.invalidRules ? { invalidRules: pass.invalidRules } : {}),
    },
  };
}
