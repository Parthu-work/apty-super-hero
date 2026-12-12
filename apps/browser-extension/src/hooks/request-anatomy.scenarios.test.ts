import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  AgentError,
  type AgentInputItem,
  ConversationCompressor,
  ConversationManager,
  ErrorCode,
  InMemoryStorage,
  isSummaryItem,
  KB_EXPLAIN_INSTRUCTION,
  providerRequestCap,
  type SerializedSession,
  SessionStorage,
} from "@apty/agent-core";
import { createContextBudgetFilter } from "@apty/browser-runtime/runtime/context-budget";
import {
  type MeasurableItem,
  type MeasurableTool,
  measureRequest,
  type RequestAnatomy,
} from "@apty/browser-runtime/runtime/request-anatomy";
import { allBrowserTools } from "@apty/browser-runtime/tools/index";
import { createStickyToolSelector } from "@apty/browser-runtime/tools/tool-relevance";
import { composeSystemPrompt } from "@apty/ui/components/chatbot/constants";
import { describe, expect, it, vi } from "vitest";
import {
  createOutboundFilters,
  EARLIER_TURN_SUMMARIES,
} from "./outbound-filters";

/** The budget the extension's own filters apply: none, except while a provider's cap is measured (K27, E6). */
const budgetInForce = vi.hoisted(() => ({
  value: undefined as number | undefined,
}));
vi.mock(
  "@apty/browser-runtime/runtime/request-limits",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@apty/browser-runtime/runtime/request-limits")
    >()),
    getRequestBudget: async () => budgetInForce.value,
  }),
);

/**
 * Names the request shapes the agent produces today, with fixed synthetic
 * tool-result sizes, so every later change reports comparable numbers.
 * `npm run report:request-size` runs this file and prints the table.
 */

const user = (text: string): MeasurableItem => ({
  type: "message",
  role: "user",
  content: text,
});
const assistant = (text: string): MeasurableItem => ({
  type: "message",
  role: "assistant",
  content: text,
});
let nextCall = 0;
const call = (name: string): MeasurableItem => ({
  type: "function_call",
  name,
  callId: `call_${++nextCall}`,
  arguments: JSON.stringify({ name }),
});
const result = (chars: number, name = "read_page"): MeasurableItem => ({
  type: "function_call_result",
  name,
  callId: `call_${nextCall}`,
  output: "r".repeat(chars),
});

interface Scenario {
  name: string;
  message: string;
  history: MeasurableItem[];
  /** A request of its own, such as a summary's: these instructions and no tools. */
  instructions?: string;
  /** Added to the system prompt for this turn, as the agent does (K27, F2 and E6). */
  turnInstruction?: string;
}

const investigation: MeasurableItem[] = [];
for (let i = 0; i < 10; i++) {
  investigation.push(call(`step_${i}`), result(3000));
}

export const SCENARIOS: Scenario[] = [
  { name: "casual", message: "hi", history: [] },
  {
    name: "followup",
    message: "ok go ahead",
    history: [
      user("check dom health"),
      call("run_dom_health_audit"),
      result(6000),
      assistant("I can run the audit across pages. Shall I?"),
    ],
  },
  {
    name: "apty-question",
    message: "why isn't my Apty widget showing",
    history: [],
  },
  {
    name: "segments-json",
    message: "get the data from segments.json",
    history: [],
  },
  // KB-RAG K27, F1: a file's meaning gets search_kb and the file tools only.
  { name: "file-question", message: "what does flow.json mean", history: [] },
  { name: "dom-health", message: "check dom health", history: [] },
  { name: "click-task", message: "click the login button", history: [] },
  {
    name: "investigation-10-turns",
    message: "why isn't my Apty widget showing",
    history: investigation,
  },
  {
    name: "long-chat-8-turns",
    message: "why isn't my Apty widget showing",
    history: Array.from({ length: 8 }, (_, i) => [
      user(`question ${i}`),
      call("read_page"),
      result(3000),
      assistant(`answer ${i}`),
    ]).flat(),
  },
  {
    name: "snapshot-heavy",
    message: "what is on this page",
    history: [call("take_snapshot"), result(60_000)],
  },
  {
    // KB-RAG K4: a product follow-up to a check, after a search_kb result
    // at its 4,000-character cap. K27, E6: the conversation holds a KB
    // result, so the turn carries the explain instruction.
    name: "kb-followup",
    turnInstruction: KB_EXPLAIN_INSTRUCTION,
    message: "how do I turn that off in Studio?",
    history: [
      user("the workflow is not showing in the widget"),
      call("search_kb"),
      result(4000, "search_kb"),
      assistant("It is hidden from the widget (kb://101#L1)."),
    ],
  },
];

/**
 * The tools the extension offers: each earlier user message is a turn of
 * the same chat. Like the SDK before each model call, a tool whose
 * `isEnabled` is false for this conversation is not sent.
 */
async function toolsFor(scenario: Scenario): Promise<MeasurableTool[]> {
  const offered = selectedFor(scenario) as Array<
    MeasurableTool & {
      isEnabled?: (ctx: {
        context: { conversationId: string };
      }) => Promise<boolean>;
    }
  >;
  const enabled = await Promise.all(
    offered.map(
      (t) =>
        t.isEnabled?.({ context: { conversationId: scenario.name } }) ?? true,
    ),
  );
  return offered.filter((_, i) => enabled[i]);
}

function selectedFor(scenario: Scenario): MeasurableTool[] {
  if (scenario.instructions !== undefined) return [];
  const select = createStickyToolSelector();
  for (const item of scenario.history) {
    if (
      item.type === "message" &&
      item.role === "user" &&
      !isSummaryItem(item as AgentInputItem)
    ) {
      select(String(item.content), scenario.name);
    }
  }
  return select(scenario.message, scenario.name) as MeasurableTool[];
}

const instructionsFor = (scenario: Scenario, tools: MeasurableTool[]) =>
  scenario.instructions ??
  (scenario.turnInstruction
    ? `${composeSystemPrompt(tools)}\n\n${scenario.turnInstruction}`
    : composeSystemPrompt(tools));

interface RecordedRequest {
  systemInstructions?: string;
  input: MeasurableItem[];
}

/**
 * The chat after the extension's summary settings run over it, and the
 * summary request they sent, with a model that answers at the summary
 * length limit.
 */
async function summarized(history: MeasurableItem[]) {
  const requests: RecordedRequest[] = [];
  const model = {
    async getResponse(request: RecordedRequest) {
      requests.push(request);
      const text = "s".repeat(EARLIER_TURN_SUMMARIES.maxSummaryLength ?? 0);
      return {
        usage: {
          requests: 1,
          inputTokens: 1,
          outputTokens: 1,
          totalTokens: 2,
          inputTokensDetails: [],
          outputTokensDetails: [],
        },
        output: [
          {
            type: "message",
            role: "assistant",
            status: "completed",
            content: [{ type: "output_text", text }],
          },
        ],
      };
    },
  } as unknown as ConstructorParameters<typeof ConversationCompressor>[0];
  const manager = new ConversationManager(
    new SessionStorage(new InMemoryStorage<SerializedSession>()),
    {
      compressor: new ConversationCompressor(
        model,
        { ...EARLIER_TURN_SUMMARIES, getTokenWatermark: () => 0 },
        createOutboundFilters(),
      ),
    },
  );
  const session = await manager.createSession();
  await session.addItems(history as AgentInputItem[]);
  session.setMetadata("lastPromptTokens", 1);
  await manager.saveSession(session);
  return {
    history: (await session.getItems()) as MeasurableItem[],
    request: requests[0] as RecordedRequest,
  };
}

/** `sent` runs the outbound filters the extension installs; `raw` does not. */
async function measure(
  scenario: Scenario,
  sent: boolean,
): Promise<RequestAnatomy> {
  const tools = await toolsFor(scenario);
  let input = [...scenario.history, user(scenario.message)];
  if (sent) {
    for (const filter of createOutboundFilters()) {
      input = (await filter(input as AgentInputItem[], {
        instructions: instructionsFor(scenario, tools),
        tools,
      })) as MeasurableItem[];
    }
  }
  return measureRequest({
    instructions: instructionsFor(scenario, tools),
    tools,
    input,
  });
}

const rows = await Promise.all(
  SCENARIOS.map(async (s) => ({
    scenario: s.name,
    ...(await measure(s, false)),
  })),
);
const sent = await Promise.all(
  SCENARIOS.map(async (s) => ({
    scenario: s.name,
    ...(await measure(s, true)),
  })),
);
/** Request budgets to report: Groq's free tier allows about 8,000 tokens a minute. */
const BUDGETS = [8_000, 12_000] as const;

/** The total sent under `budget`, or "stopped" when the request cannot fit it. */
async function measureWithBudget(
  scenario: Scenario,
  budget: number,
): Promise<number | "stopped"> {
  const tools = await toolsFor(scenario);
  let input = [...scenario.history, user(scenario.message)] as AgentInputItem[];
  const filters = [
    ...createOutboundFilters(),
    createContextBudgetFilter({ getBudget: () => budget }),
  ];
  try {
    for (const filter of filters) {
      input = await filter(input, {
        instructions: instructionsFor(scenario, tools),
        tools,
      });
    }
  } catch (error) {
    if (
      error instanceof AgentError &&
      error.code === ErrorCode.REQUEST_OVER_BUDGET
    ) {
      return "stopped";
    }
    throw error;
  }
  return measureRequest({
    instructions: instructionsFor(scenario, tools),
    tools,
    input: input as unknown as MeasurableItem[],
  }).totalTokens;
}

const budgeted = await Promise.all(
  SCENARIOS.map(async (s) => {
    const row: Record<string, string | number> = { scenario: s.name };
    for (const budget of BUDGETS) {
      row[`budget${budget}`] = await measureWithBudget(s, budget);
    }
    return row;
  }),
);

/**
 * K27, E6: a chat of 300 turns with long answers, raw and as sent under
 * each provider's cap when Settings sets no budget.
 */
const LONG_CHAT_300: Scenario = {
  name: "long-chat-300-turns",
  message: "why isn't my Apty widget showing",
  history: Array.from({ length: 300 }, (_, i) => [
    user(`question ${i} `.padEnd(200, "q")),
    call("read_page"),
    result(3000),
    assistant(`answer ${i} `.padEnd(2000, "a")),
  ]).flat(),
};
const CAPPED_PROVIDERS = ["anthropic", "groq"] as const;
const capRow: Record<string, string | number> = {
  scenario: LONG_CHAT_300.name,
  raw: (await measure(LONG_CHAT_300, false)).totalTokens,
  "no cap": (await measure(LONG_CHAT_300, true)).totalTokens,
};
for (const provider of CAPPED_PROVIDERS) {
  const cap = providerRequestCap({ aiProvider: provider });
  budgetInForce.value = cap;
  capRow[`${provider} ${cap}`] = (
    await measure(LONG_CHAT_300, true)
  ).totalTokens;
  budgetInForce.value = undefined;
}
const providerCaps = [capRow];

const longChat = SCENARIOS.find(
  (s) => s.name === "long-chat-8-turns",
) as Scenario;
const summary = await summarized(longChat.history);
const SUMMARY_SCENARIOS: Scenario[] = [
  {
    name: "long-chat-8-turns-summarized",
    message: longChat.message,
    history: summary.history,
  },
  {
    name: "summary-request",
    message: String(summary.request.input.at(-1)?.content ?? ""),
    history: summary.request.input.slice(0, -1),
    instructions: summary.request.systemInstructions ?? "",
  },
];
const summaryRows = await Promise.all(
  SUMMARY_SCENARIOS.map(async (s) => ({
    scenario: s.name,
    ...(await measure(s, true)),
  })),
);

const byName = (list: typeof rows, name: string) =>
  list.find((r) => r.scenario === name) as (typeof rows)[number];

describe("request anatomy scenarios", () => {
  it("measures every named scenario with consistent totals", () => {
    expect(rows).toHaveLength(SCENARIOS.length);
    for (const row of rows) {
      expect(row.systemPromptTokens).toBeGreaterThan(0);
      expect(row.totalTokens).toBe(
        row.systemPromptTokens +
          row.toolSchemaTokens +
          row.historyTokens +
          row.toolResultTokens,
      );
    }
  });

  it("the outbound filters shrink only the requests that carry oversized or old results", () => {
    for (const name of ["snapshot-heavy", "long-chat-8-turns"]) {
      expect(byName(sent, name).toolResultTokens).toBeLessThan(
        byName(rows, name).toolResultTokens,
      );
    }
    expect(byName(sent, "snapshot-heavy").toolResultTokens).toBeLessThanOrEqual(
      2100,
    );
    for (const name of [
      "casual",
      "apty-question",
      "dom-health",
      "click-task",
    ]) {
      expect(byName(sent, name)).toEqual(byName(rows, name));
    }
  });

  it("a symptom question is offered at most 12 tools and a file question at most 8 (K27, F1)", () => {
    expect(byName(rows, "apty-question").toolCount).toBeLessThanOrEqual(12);
    expect(byName(rows, "file-question").toolCount).toBeLessThanOrEqual(8);
  });

  it("a follow-up is offered the tools of the turn it continues", () => {
    const followup = byName(rows, "followup");
    expect(followup.toolCount).toBeGreaterThan(0);
    expect(followup.toolCount).toBe(byName(rows, "dom-health").toolCount);
    expect(byName(rows, "casual").toolCount).toBe(0);
  });

  it("a summary carries a long chat's earlier turns in one message, at the cost of one request without tools", () => {
    const whole = byName(sent, "long-chat-8-turns");
    const after = byName(summaryRows, "long-chat-8-turns-summarized");
    const request = byName(summaryRows, "summary-request");

    expect(after.toolCount).toBe(whole.toolCount);
    expect(after.systemPromptTokens).toBe(whole.systemPromptTokens);
    expect(after.totalTokens).toBeLessThan(whole.totalTokens);
    expect(request.toolCount).toBe(0);
    expect(request.totalTokens).toBeGreaterThan(0);
    expect(summary.request.systemInstructions).toMatch(/summarizer/);
  });

  it("a request budget sends at most the budget, or stops the request", () => {
    for (const row of budgeted) {
      const sentTotal = byName(sent, row.scenario as string).totalTokens;
      for (const budget of BUDGETS) {
        const total = row[`budget${budget}`];
        if (total === "stopped") {
          expect(sentTotal).toBeGreaterThan(budget);
        } else {
          expect(total).toBeLessThanOrEqual(Math.max(budget, 0));
          expect(total).toBeLessThanOrEqual(sentTotal);
          if (sentTotal <= budget) expect(total).toBe(sentTotal);
        }
      }
    }
  });

  it("keeps a 300-turn chat inside each provider's cap with no budget set (K27, E6)", () => {
    const [row] = providerCaps;
    for (const provider of CAPPED_PROVIDERS) {
      const cap = providerRequestCap({ aiProvider: provider });
      const total = row?.[`${provider} ${cap}`];
      expect(row?.["no cap"]).toBeGreaterThan(cap);
      expect(typeof total === "number" && total <= cap, provider).toBe(true);
    }
  });

  it("sends no named request over its budget in tooling/e2e/request-budgets.json, and every request has one (M1)", () => {
    const file = join(
      import.meta.dirname,
      "../../../../tooling/e2e/request-budgets.json",
    );
    const { budgets } = JSON.parse(readFileSync(file, "utf8")) as {
      budgets: Record<string, number>;
    };

    for (const row of [...sent, ...summaryRows]) {
      expect(
        [row.scenario, row.totalTokens <= (budgets[row.scenario] ?? -1)],
        `${row.scenario}: ${row.totalTokens} estimated tokens, budget ${budgets[row.scenario]}`,
      ).toEqual([row.scenario, true]);
    }
  });

  it("reports the whole registry size for reference", () => {
    const all = measureRequest({
      instructions: composeSystemPrompt(allBrowserTools),
      tools: allBrowserTools as unknown as MeasurableTool[],
      input: [],
    });
    expect(all.toolCount).toBeGreaterThan(50);
    const out = process.env.REQUEST_ANATOMY_OUT;
    if (out) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(
        out,
        JSON.stringify(
          {
            registry: all,
            raw: rows,
            sent,
            budgeted,
            providerCaps,
            summaries: summaryRows,
          },
          null,
          2,
        ),
      );
    }
  });
});
