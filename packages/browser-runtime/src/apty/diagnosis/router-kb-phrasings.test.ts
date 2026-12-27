/**
 * Every phrasing of `fixtures/kb-phrasings.ts`, as written and in the ways
 * people vary it, through the whole responder on both versions: it must end
 * in the right check on the right item, the picker, the right hand-off or a
 * how-to answer, with and without an AI key.
 */
import type {
  Intake,
  LocalAnswer,
  LocalResponder,
  SymptomId,
} from "@apty/agent-core";
import { isLocalAnswer } from "@apty/agent-core";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../ask-dapty/client.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ask-dapty/client.js")>()),
  createAskDaptyAsker: () => async () => ({
    kind: "gave_up" as const,
    route: "stream" as const,
  }),
}));

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "a".repeat(32), sendMessage: vi.fn(), lastError: undefined },
  storage: {
    local: { get: vi.fn(async () => ({})) },
    onChanged: { addListener: vi.fn() },
    managed: { get: vi.fn(async () => ({})) },
  },
  tabs: { get: vi.fn() },
};

import {
  type Expected,
  KB_PHRASINGS,
  type Phrasing,
} from "./fixtures/kb-phrasings.js";
import { kindFiles, type Version } from "./named-item.js";
import { createDiagnosisResponder, createGuideResponder } from "./responder.js";
import { isRouteId, ROUTE_IDS, routeSpec } from "./route-ids.js";
import type { ContentKind, DiagnosisResult } from "./types.js";

const PUBLISHED: Partial<Record<ContentKind, string[]>> = {
  workflow: [
    "Close Books",
    "Export PDF Basics",
    "Mobile Expenses",
    "Submit Leave Request",
    "Approve Purchase Order",
  ],
  tooltip: ["Tax Code Hint", "Ledger Period Note"],
  launcher: ["Help Badge", "Start Here Button"],
  announcement: ["Payroll Freeze", "Office Move Notice"],
  validation: ["Mandatory Cost Center"],
  checklist: ["First Week Tasks"],
  knowledgeContent: ["Travel Policy Guide"],
};

function evidenceOf(version: Version) {
  const files: Record<string, unknown> = {};
  let id = 1;
  for (const [kind, names] of Object.entries(PUBLISHED)) {
    const { file } = kindFiles(version, kind as ContentKind);
    files[file] = {
      name: file,
      status: "ok",
      json: names.map((name) =>
        version === "5.x"
          ? { sourceId: `src-${id++}`, name }
          : { id: id++, name: { en: name } },
      ),
    };
  }
  return {
    connection: { ok: true as const },
    observedNames: Object.keys(files),
    files,
  };
}

type Outcome =
  | { end: "check"; symptoms: string[]; item?: string }
  | { end: "picker" }
  | { end: "handoff"; id: string }
  | { end: "lookup"; id: string }
  | { end: "howTo" }
  | { end: "model" };

const READ_ONLY_PACKS = new Set(["case_intake", "run_diagnosis"]);

async function outcomeOf(
  text: string,
  version: Version,
  key: { reply: (prompt: string) => string } | undefined,
): Promise<Outcome & { modelCalls: number; guessed?: true }> {
  const evidence = evidenceOf(version);
  const filesOf = vi.fn(async () => evidence) as never;
  let asked: readonly SymptomId[] | undefined;
  const intakeOf = async (
    _context: unknown,
    request: { symptoms: readonly SymptomId[] },
  ) => {
    asked = request.symptoms;
    return {
      symptoms: [...request.symptoms],
      groups: [],
      fields: [],
      missing: [],
      openPage: false,
      userCopyStep: false,
      askFirst: false,
      ready: false,
    } as Intake;
  };
  let modelCalls = 0;
  const askAiSlotsOf = async () =>
    key
      ? [
          {
            id: "B" as const,
            label: "mock",
            complete: async (prompt: { user: string }) => {
              modelCalls += 1;
              return key.reply(prompt.user);
            },
          },
        ]
      : [];
  const quiet = {
    pageUrlOf: async () => undefined,
    askFirstOf: async () => false,
    observedNamesOf: undefined,
    askAiSlotsOf,
    filesOf,
  };
  const run = async (sources: object) => {
    const diagnose = createDiagnosisResponder({ ...quiet, ...sources });
    const guide = createGuideResponder(
      diagnose,
      { hasKey: async () => key !== undefined, sendsNamesOf: async () => true },
      { ...quiet, ...sources },
    );
    const respond: LocalResponder = async (input, context) => {
      const first = await diagnose(input, context);
      return isLocalAnswer(first) ? first : guide(input, context);
    };
    return respond(text, { runContext: {} });
  };
  const answer = await run({ intakeOf });
  const calls = modelCalls;
  if (!isLocalAnswer(answer)) return { end: "model", modelCalls: calls };
  // The card says what the message was read as, and offers to change it.
  const guessed = "readAs" in ((answer.params ?? {}) as object);
  const done = (outcome: Outcome) => ({
    ...outcome,
    modelCalls: calls,
    ...(guessed ? { guessed: true as const } : {}),
  });
  switch (answer.toolName) {
    case "guided_picker":
      return done({ end: "picker" });
    case "not_checked_here":
      return done({
        end: "handoff",
        id: (answer.params as { topic: string }).topic,
      });
    case "lookup_content":
      return done({
        end: "lookup",
        id: (answer.params as { question: string }).question,
      });
    case "ask_dapty_retry":
      await answer.final;
      return done({ end: "howTo" });
    default: {
      expect(READ_ONLY_PACKS).toContain(answer.toolName);
      const runCheck = (
        answer.result as { runCheck?: { kind?: string } } | undefined
      )?.runCheck;
      // The kinds question is a choice between the right checks.
      if (!asked && runCheck) return done({ end: "picker" });
      const plain = await run({ intakeOf: undefined });
      const checked = isLocalAnswer(plain) ? itemOf(plain) : undefined;
      return done({
        end: "check",
        symptoms: [...(asked ?? [])].sort(),
        ...(checked ? { item: checked } : {}),
      });
    }
  }
}

/** The item checked because the message names it; the only one published of its kind is taken without a name. */
function itemOf(answer: LocalAnswer): string | undefined {
  const result = answer.result as DiagnosisResult | undefined;
  return result?.onlyOne
    ? undefined
    : (result?.namedAs?.name ?? (answer.params as { name?: string }).name);
}

/** Why an outcome is wrong, or undefined. The picker is never wrong, only counted. */
function wrong(outcome: Outcome, expected: Expected): string | undefined {
  const got = JSON.stringify(outcome);
  switch (outcome.end) {
    case "picker":
      return undefined;
    case "handoff":
      return "handoff" in expected && expected.handoff === outcome.id
        ? undefined
        : got;
    case "lookup":
      return "lookup" in expected && expected.lookup === outcome.id
        ? undefined
        : got;
    case "howTo":
      return "howTo" in expected ? undefined : got;
    case "model":
      return got;
    case "check": {
      if ("dapty" in expected) {
        return outcome.symptoms.join() === "S-DAPTY" ? undefined : got;
      }
      const item = "item" in expected ? expected.item : undefined;
      if (outcome.item?.toLowerCase() !== item?.toLowerCase()) return got;
      if ("picker" in expected) return item ? undefined : got;
      if (!("symptoms" in expected)) return got;
      return [...expected.symptoms].sort().join() === outcome.symptoms.join()
        ? undefined
        : got;
    }
  }
}

function withSlip(text: string): string | undefined {
  const words = text.split(" ");
  const at = words.reduce(
    (best, word, i) =>
      /^[A-Za-z]{5,}$/.test(word) &&
      word.length >
        (words[best]?.match(/^[A-Za-z]{5,}$/) ? (words[best] ?? "").length : 0)
        ? i
        : best,
    -1,
  );
  const word = words[at];
  if (!word) return undefined;
  const mid = Math.floor(word.length / 2);
  words[at] =
    word.slice(0, mid - 1) + word[mid] + word[mid - 1] + word.slice(mid + 1);
  return words.join(" ");
}

const GROUPS: Record<string, (text: string) => string | undefined> = {
  "as written": (text) => text,
  "lower case": (text) => text.toLowerCase(),
  "as a question": (text) => `${text.replace(/[?.]$/, "")}?`,
  "with noise": (text) =>
    /^(?:what|how|where|which|explain)\b/i.test(text)
      ? undefined
      : `hi team, ${text} since this morning, please help`,
  "no apostrophes": (text) =>
    /n't/.test(text) ? text.replace(/n't/g, "nt") : undefined,
  "one typo": withSlip,
};

/** The reply of a model that reads every message right: the route and item the row expects. */
function rightReply(expected: Expected) {
  return (prompt: string): string => {
    const { items } = JSON.parse(prompt) as {
      items: Array<{ index: number; kind: ContentKind; name: string }>;
    };
    const named = "item" in expected ? expected.item : undefined;
    const item = items.find((i) => i.name === named);
    if ("handoff" in expected) {
      return JSON.stringify({
        routeId: `NOT_CHECKED_${expected.handoff}`,
        itemIndex: null,
        confidence: 0.9,
      });
    }
    const wanted =
      "symptoms" in expected ? [...expected.symptoms].sort().join() : undefined;
    const kinds: Array<ContentKind | undefined> = item
      ? [item.kind]
      : [undefined];
    const routeId = ROUTE_IDS.find((id) =>
      kinds.some(
        (kind) =>
          (!kind || routeSpec(id).subjects.includes(kind)) &&
          (wanted === undefined ||
            [...routeSpec(id).symptoms(kind)].sort().join() === wanted),
      ),
    );
    return JSON.stringify({
      routeId: isRouteId(routeId) ? routeId : "NOT_SHOWN",
      itemIndex: item?.index ?? null,
      confidence: routeId && (wanted || item) ? 0.9 : 0.1,
    });
  };
}

const fits = (phrasing: Phrasing, version: Version) =>
  phrasing.version === "both" || phrasing.version === version;

const totals: Record<string, Record<string, number>> = {};

describe.each(["4.x", "5.x"] as const)("KB phrasings on %s", (version) => {
  const own = KB_PHRASINGS.filter((phrasing) => fits(phrasing, version));

  it.each(
    Object.keys(GROUPS),
  )("no key, %s: right check, picker, hand-off or how-to; never a misroute", async (group) => {
    const misrouted: string[] = [];
    const count = { asked: 0, direct: 0, picker: 0 };
    for (const { text, expect: expected } of own) {
      const varied = GROUPS[group]?.(text);
      if (varied === undefined) continue;
      const outcome = await outcomeOf(varied, version, undefined);
      count.asked += 1;
      if (outcome.end === "picker") count.picker += 1;
      else count.direct += 1;
      const why = wrong(outcome, expected);
      if (why) misrouted.push(`${varied} -> ${why}`);
    }
    totals[`${version}, ${group}`] = count;
    expect(misrouted).toEqual([]);
    expect(count.direct / count.asked).toBeGreaterThanOrEqual(0.85);
  }, 60_000);

  it.each(
    Object.keys(GROUPS),
  )("with a key, %s: the classifier reads only what no pattern took, and nothing is misrouted", async (group) => {
    const misrouted: string[] = [];
    const consulted: string[] = [];
    for (const { text, expect: expected } of own) {
      const varied = GROUPS[group]?.(text);
      if (varied === undefined) continue;
      const noKey = await outcomeOf(varied, version, undefined);
      const outcome = await outcomeOf(varied, version, {
        reply: rightReply(expected),
      });
      if (noKey.end !== "picker" && !noKey.guessed && outcome.modelCalls > 0) {
        consulted.push(varied);
      }
      expect(outcome.modelCalls).toBeLessThanOrEqual(1);
      // A how-to question is the model's to answer when there is one.
      if (outcome.end === "model" && "howTo" in expected) continue;
      const why = wrong(outcome, expected);
      if (why) misrouted.push(`${varied} -> ${why}`);
    }
    expect(consulted).toEqual([]);
    expect(misrouted).toEqual([]);
  }, 60_000);
});

afterAll(() => {
  if (process.env.APTY_CORPUS_TABLE)
    console.log(JSON.stringify(totals, null, 1));
});
