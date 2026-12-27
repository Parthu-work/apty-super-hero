import type {
  AgentInputItem,
  FunctionTool,
  Agent as OpenAIAgent,
} from "@openai/agents";
import type { AiSdkModel } from "@openai/agents-extensions/ai-sdk";
import type { TurnDecision } from "./agent/turn-decision.js";
import type { IntakeIds } from "./apty/coverage/intake.js";
import type { ChecklistRow } from "./case-run/rows.js";
import type { Context, ContextManager } from "./context/index.js";
import type { AgentError } from "./utils/errors.js";

// Re-export types from @openai/agents for convenient access
export type { FunctionTool, AiSdkModel, AgentInputItem, OpenAIAgent };

// ============================================================================
// Agent Types
// ============================================================================

export interface AptyAgentOptions<
  TTools extends readonly FunctionTool<any, any, any>[] = FunctionTool<
    any,
    any,
    any
  >[],
> {
  name?: string;
  instructions: string;
  /**
   * AI model to use. Create using aisdk() with a provider:
   *
   * @example
   * // OpenAI
   * import { openai } from '@ai-sdk/openai';
   * model: aisdk(openai('gpt-4o'))
   *
   * // Anthropic Claude
   * import { anthropic } from '@ai-sdk/anthropic';
   * model: aisdk(anthropic('claude-sonnet-4-20250514'))
   *
   * // Google Gemini
   * import { google } from '@ai-sdk/google';
   * model: aisdk(google('gemini-2.5-flash'))
   *
   * // OpenRouter
   * import { createOpenRouter } from '@openrouter/ai-sdk-provider';
   * const openRouter = createOpenRouter();
   * model: aisdk(openRouter('openai/gpt-4o'))
   */
  model: AiSdkModel;
  /**
   * Identifier of the model passed to `model` (e.g. `settings.aiModel`).
   *
   * Used only to isolate provider-specific reasoning metadata: a "reasoning"
   * item replayed from a previous turn is forwarded to the model only when
   * it was produced by this same model id AND that model/provider is known
   * to actually support reasoning replay — see
   * `utils/model-input-sanitizer.ts`. Omitting it means reasoning items are
   * never replayed, which is always safe, just more conservative.
   */
  modelId?: string;
  /**
   * The provider key behind `model` (e.g. `settings.aiProvider` — "openai",
   * "groq", "deepseek", "anthropic", ...).
   *
   * Used only to decide whether a "reasoning" item is safe to replay at
   * all: most OpenAI-compatible providers (Groq included) reject an
   * incoming assistant message carrying `reasoning_content` outright, even
   * when it was produced by that exact same model — same-model matching
   * alone is not a safe signal. See `utils/model-input-sanitizer.ts`.
   * Omitting it means reasoning items are never replayed.
   */
  modelProvider?: string;
  tools?: TTools;
  maxTurns?: number;

  /**
   * Disable conversation management (stateless mode).
   * When false, no session will be created or maintained.
   */
  conversation?: false;

  /**
   * Custom storage adapter for sessions.
   * Defaults to SessionStorage with InMemoryStorage if not provided.
   */
  storage?: SessionStorageAdapter;

  /**
   * Compression configuration for long conversations.
   * Requires a model for generating summaries.
   */
  compression?: CompressionOptions;

  /**
   * Fully custom ConversationManager instance.
   * When provided, storage and compression options are ignored.
   */
  conversationManager?: import("./conversation/manager.js").ConversationManager;

  /**
   * Context manager for providing additional context to the agent.
   * Contexts can come from various sources (browser, filesystem, database, etc.)
   */
  contextManager?: ContextManager;
  /**
   * Optional runtime plugins that can observe conversations.
   */
  plugins?: AgentPlugin[];
  /**
   * Filters applied, in order, to the input of every model call, after the
   * built-in shaping and before the request leaves the agent. This is the one
   * place that sees everything about to be sent, so privacy and size policy
   * belongs here rather than in each tool. A filter that throws fails the
   * call: input is never sent unfiltered.
   */
  outboundFilters?: OutboundFilter[];
  /**
   * Turns attached contexts into the text prepended to the user message.
   * Defaults to formatContextsForPrompt; a host uses it to apply its
   * privacy policy to page and tab contexts.
   */
  contextFormatter?: (contexts: Context[]) => string;
  /**
   * Answers a message without calling the model when the runtime can decide
   * it deterministically. Returning undefined sends the message to the model
   * as usual. The answer is shown as a completed tool call and kept in the
   * session as one, so a follow-up question sees it and the outbound filters
   * treat it as any other tool result.
   */
  localResponder?: LocalResponder;
  /**
   * The most tokens one model response may use, read before every turn so a
   * changed setting applies to the next message. Undefined leaves the
   * provider's default.
   */
  maxOutputTokens?: () => number | undefined | Promise<number | undefined>;
  /**
   * The system prompt of one model call, composed from the tools that call
   * offers, so guidance for tools a turn does not offer is not sent. The
   * outbound filters see the composed prompt. Undefined sends
   * `instructions` unchanged on every call.
   */
  instructionsFor?: (tools: ReadonlyArray<{ name: string }>) => string;
}

/** A turn the runtime answered itself, with no model call. */
interface LocalAnswerBase {
  /** The chat renders the result as a completed call of this tool. */
  toolName: string;
  params: unknown;
  /** What decided the turn (KB-RAG K25, A2), shown with it; never sent to the model. */
  decision?: TurnDecision;
}

/** What a local answer settles to: the result the chat renders and the transcript the session keeps. */
export interface LocalAnswerFinal {
  result: unknown;
  /** The tool output the session keeps for the model to read on later turns. */
  transcript: string;
  /** A streamed answer's decision as settled, when the run learned more (the tab's version). */
  decision?: TurnDecision;
}

export interface SettledLocalAnswer extends LocalAnswerBase, LocalAnswerFinal {
  progress?: never;
  final?: never;
}

/**
 * SE flow WP7 (AUDIT-CORRECTIONS B1): an answer that streams checklist rows
 * while the checks run, then settles. Only `final` reaches the model and
 * the case record.
 */
export interface StreamingLocalAnswer extends LocalAnswerBase {
  progress: AsyncIterable<ChecklistRow>;
  final: Promise<LocalAnswerFinal>;
  /**
   * SE flow WP10 (AUDIT-CORRECTIONS C7): what arrives after the result,
   * such as Ask Dapty's guidance, merged into the shown result once it
   * settles. Never in the transcript or the case record.
   */
  after?: Promise<Record<string, unknown> | undefined>;
}

export type LocalAnswer = SettledLocalAnswer | StreamingLocalAnswer;

/** The answer once settled: a streaming answer's `final` awaited (its rows are not read). */
export async function settledAnswer(
  answer: LocalAnswer,
): Promise<SettledLocalAnswer> {
  if (!answer.final) return answer;
  const { progress: _rows, final, ...base } = answer;
  return { ...base, ...(await final) };
}

/** No local answer: the model takes the turn, and the chat shows why. */
export interface LocalDecision {
  decision: TurnDecision;
  /** A fixed instruction added to this turn's system prompt, (K27, F2). */
  modelInstruction?: string;
}

/**
 * K27, E5: "Run the check" under a KB card: the check pack the card's
 * symptom belongs to, and the content kind for a content check.
 */
export interface RunCheckRequest {
  packId: string;
  kind?: string;
  /** SE flow WP6: the intake card's Run checks, with the IDs as the SE left them. */
  context?: IntakeIds;
  /** SE flow WP10: Re-check, which re-reads the files with conditional requests and re-probes the page. */
  fresh?: boolean;
  /** Ask-first: the item is looked up in the published content on this pass, after its intake. */
  findItem?: boolean;
  /** The guided picker, or the classifier: a fixed route or hand-off id. */
  routeId?: string;
  /** The published item picked with it. */
  item?: { name: string; id?: string };
  /** The "Which item?" question: the SE's item is none of the published ones listed. */
  notListed?: boolean;
}

export type LocalResponder = (
  input: string,
  context: {
    runContext?: unknown;
    sessionId?: string;
    runCheck?: RunCheckRequest;
  },
) =>
  | LocalAnswer
  | LocalDecision
  | undefined
  | Promise<LocalAnswer | LocalDecision | undefined>;

/** Whether a local responder's result answers the turn itself. */
export function isLocalAnswer(
  value: LocalAnswer | LocalDecision | undefined,
): value is LocalAnswer {
  return value !== undefined && "toolName" in value;
}

/** What a call sends besides its input items. */
export interface OutboundRequestContext {
  /** "summary" for the Summarize earlier turns request; absent or "chat" otherwise. */
  purpose?: "chat" | "summary";
  instructions?: string;
  tools: ReadonlyArray<{
    name: string;
    description?: string;
    parameters?: unknown;
  }>;
}

/** Returns the items to send; must not drop a function_call or its result. */
export type OutboundFilter = ((
  items: AgentInputItem[],
  request: OutboundRequestContext,
) => AgentInputItem[] | Promise<AgentInputItem[]>) & {
  /**
   * Also run over the conversation a summary is written from, before it is
   * turned into the summary request's text (the KB filter, KB-RAG K22):
   * that text no longer carries the tags the filter acts on.
   */
  readonly onSummarySource?: boolean;
};

/**
 * Counts and estimated tokens (characters / 4) of one model request. Holds no
 * content: no text, URLs or tool names.
 */
export interface RequestReport {
  at: number;
  redactionMode: string;
  systemPromptTokens: number;
  toolCount: number;
  toolSchemaTokens: number;
  historyTokens: number;
  toolResultTokens: number;
  totalTokens: number;
  items: number;
  toolResults: number;
  toolResultsStubbed: number;
  toolResultsCut: number;
  images: number;
}

export interface CompressionOptions extends CompressionConfig {
  /** The model that writes summaries; the agent's own model when missing. */
  model?: AiSdkModel;
}

export interface ImageInput {
  /** base64-encoded image data, a URL, or a file ID */
  image: string;
  /** Vision detail level. Defaults to "auto". */
  detail?: "auto" | "low" | "high";
}

export interface ChatOptions {
  sessionId?: string;
  /**
   * Contexts to include with this message.
   * Can be Context objects or context IDs (strings).
   * Context IDs will be resolved using the ContextManager.
   */
  contexts?: Context[] | string[];
  /**
   * Images to include with this message.
   * When provided, the text input and images are combined into a
   * multimodal UserMessageItem sent to the model's vision path.
   */
  images?: ImageInput[];
  /**
   * Opaque per-conversation execution context, forwarded verbatim to
   * `@openai/agents`'s `run()` as its `context` option and therefore made
   * available to every tool's `execute(input, context)` as
   * `context.context`. `core` does not interpret this value — the runtime
   * (e.g. `@apty/browser-runtime`) defines its own shape (typically
   * a conversation id plus a bound tab id) so that tools can resolve
   * "which browser tab is this conversation about" instead of guessing at
   * whichever tab happens to be focused when the tool runs.
   */
  runContext?: unknown;
  /**
   * Override the tool set exposed to the model for this single turn only —
   * the agent's own default tools (from `AptyAgentOptions.tools`) are
   * unaffected and used again on the next call unless overridden again.
   * Lets a runtime with a large tool registry keep every tool registered
   * while only sending the subset relevant to the current request in the
   * model's tool schema (smaller request, same capabilities). Omit to use
   * the agent's default tools.
   */
  tools?: FunctionTool[];
  /** Send the message to the model even when the local responder would answer it ("Ask the AI anyway", K27 F2). */
  skipLocalResponder?: boolean;
  /** A fixed instruction added to this turn's system prompt. */
  turnInstruction?: string;
  /** Run this check on the message instead of routing it by its words (K27, E5). */
  runCheck?: RunCheckRequest;
}

export interface AgentMetrics {
  tokensUsed: number;
  promptTokens: number;
  completionTokens: number;
  itemCount: number;
  maxTurns: number;
  duration: number;
  startTime: number;
}

export type AgentEvent =
  | { type: "session_created"; sessionId: string }
  | { type: "session_resumed"; sessionId: string; itemCount: number }
  | { type: "content_delta"; delta: string }
  | { type: "tool_call_args_streaming_start"; toolName: string }
  | {
      type: "tool_call_args_streaming_complete";
      toolName: string;
      params: unknown;
    }
  | { type: "tool_call_start"; toolName: string; params: unknown }
  | { type: "tool_call_progress"; toolName: string; progress: ChecklistRow }
  | { type: "tool_call_complete"; toolName: string; result: unknown }
  /** SE flow WP10 (C7): fields merged into a completed local answer's shown result. */
  | {
      type: "tool_call_update";
      toolName: string;
      patch: Record<string, unknown>;
    }
  | { type: "tool_call_error"; toolName: string; error: Error }
  | { type: "contexts_attached"; contexts: Context[] }
  | { type: "contexts_loaded"; providerId: string; count: number }
  | { type: "context_error"; providerId: string; error: Error }
  | { type: "metrics_update"; metrics: AgentMetrics; sessionId?: string }
  | { type: "error"; error: AgentError }
  | { type: "turn_decision"; decision: TurnDecision }
  | {
      type: "execution_complete";
      finalOutput: string;
      metrics: AgentMetrics;
    };

// ============================================================================
// Plugin Types
// ============================================================================

export interface BeforeChatPayload {
  input: string | AgentInputItem[];
  options?: ChatOptions;
  contexts?: Context[];
}

export interface AfterResponsePayload {
  input: string | AgentInputItem[];
  finalOutput: string;
  metrics: AgentMetrics;
  sessionId?: string;
}

export interface ToolEventPayload {
  event: AgentEvent;
}

export interface MetricsPayload {
  metrics: AgentMetrics;
  sessionId?: string;
}

export interface AgentPluginContext {
  agent: import("./agent/apty-agent.js").AptyAgent;
}

export interface AgentPluginHooks {
  beforeChat?: (
    payload: BeforeChatPayload,
    ctx: AgentPluginContext,
  ) => Promise<BeforeChatPayload | undefined> | BeforeChatPayload | undefined;
  afterResponse?: (
    payload: AfterResponsePayload,
    ctx: AgentPluginContext,
  ) => Promise<void> | void;
  onToolEvent?: (
    payload: ToolEventPayload,
    ctx: AgentPluginContext,
  ) => Promise<void> | void;
  onMetrics?: (
    payload: MetricsPayload,
    ctx: AgentPluginContext,
  ) => Promise<void> | void;
}

export interface AgentPlugin {
  id: string;
  setup?: (ctx: AgentPluginContext) => Promise<void> | void;
  hooks?: AgentPluginHooks;
}

// ============================================================================
// Session Types
// ============================================================================

export interface SessionConfig {
  systemPrompt?: string;
}

export interface ForkInfo {
  parentSessionId?: string;
  forkAtItemIndex?: number;
}

export interface SessionMetrics {
  totalTokensUsed: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  executionCount: number;
}

export interface SerializedSession {
  id: string;
  items: AgentInputItem[];
  metadata: Record<string, unknown>;
  config: SessionConfig;
  metrics: SessionMetrics;
  parentSessionId?: string;
  forkAtItemIndex?: number;
}

// ============================================================================
// Storage Types
// ============================================================================

export interface SessionSummary {
  id: string;
  preview: string;
  createdAt: number;
  lastActiveAt: number;
  itemCount?: number;
  tags?: string[];
  parentSessionId?: string;
  forkAtItemIndex?: number;
}

export interface SessionTree {
  session: SessionSummary;
  children: SessionTree[];
}

export interface SessionStorageAdapter {
  save(session: import("./conversation/session.js").Session): Promise<void>;
  load(id: string): Promise<import("./conversation/session.js").Session | null>;
  delete(id: string): Promise<void>;
  listAll(): Promise<SessionSummary[]>;
  getSessionTree(rootId?: string): Promise<SessionTree[]>;
  getChildren(parentId: string): Promise<SessionSummary[]>;
}

// ============================================================================
// Config Types
// ============================================================================

export interface ConversationConfig {
  enabled?: boolean;
  storage?: "memory" | "indexeddb";
}

export interface CompressionConfig {
  summarizeAfterItems?: number;
  keepRecentItems?: number;
  maxSummaryLength?: number;
  /**
   * Token watermark threshold. If set and lastPromptTokens exceeds this value,
   * compression will be triggered automatically.
   * Example: 150000
   */
  tokenWatermark?: number;
  /**
   * Number of recent messages (type="message") to protect from compression.
   * When set, the compressor will keep the last N message items and their
   * associated tool call/result pairs intact, and only compress older items.
   */
  protectRecentMessages?: number;
  /**
   * Read on every check in place of `tokenWatermark`, so a setting can turn
   * summaries on and off without rebuilding the agent: compress when
   * lastPromptTokens exceeds the value returned; undefined means do not
   * compress.
   */
  getTokenWatermark?: () => number | undefined;
}
