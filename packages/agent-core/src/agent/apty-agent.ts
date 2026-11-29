import {
  type AgentInputItem,
  type FunctionTool,
  Agent as OpenAIAgent,
  type RunItemStreamEvent,
  run,
} from "@openai/agents";
import type { ContextManager } from "../context/manager.js";
import type { Context } from "../context/types.js";
import { formatContextsForPrompt, resolveContexts } from "../context/utils.js";
import {
  ConversationCompressor,
  LOCAL_ANSWER_CALL_PREFIX,
} from "../conversation/compressor.js";
import { EphemeralSession } from "../conversation/ephemeral-session.js";
import { ConversationManager } from "../conversation/manager.js";
import type { Session } from "../conversation/session.js";
import { SessionStorage } from "../conversation/storage.js";
import { KB_EXPLAIN_INSTRUCTION, type TurnDecision } from "../kb/decision.js";
import { InMemoryStorage } from "../storage/memory.js";
import type {
  AfterResponsePayload,
  AgentEvent,
  AgentMetrics,
  AgentPlugin,
  AgentPluginContext,
  AptyAgentOptions,
  BeforeChatPayload,
  ChatOptions,
  LocalAnswer,
  LocalResponder,
  MetricsPayload,
  OutboundFilter,
  SessionStorageAdapter,
  ToolEventPayload,
} from "../types.js";
import { isLocalAnswer } from "../types.js";
import { AgentError, classifyLlmError, ErrorCode } from "../utils/errors.js";
import { generateId } from "../utils/id-generator.js";
import { safeJsonParse } from "../utils/json.js";
import { createLogger } from "../utils/logger.js";
import { sanitizeReasoningItemsForModel } from "../utils/model-input-sanitizer.js";
import { estimateRequestTokens } from "../utils/request-size.js";
import { shapeScreenshotItems } from "../utils/screenshot-shaping.js";
import { holdsGroundedEvidence } from "./grounded-evidence.js";

const log = createLogger("AptyAgent");

/** Closes a locally answered turn, so every provider sees a well-formed exchange. */
const LOCAL_ANSWER_NOTE =
  "Answered without a model call; the user saw the tool result above.";

/** Call-establishment retry for the LLM request only (before any stream
 * event has been yielded to the caller) — never mid-stream, where partial
 * output has already reached the UI and a retry would duplicate or garble
 * it. */
const LLM_CALL_MAX_ATTEMPTS = 3;

/** A plugin's error can carry page data, so only its type is logged. */
function logPluginFailure(
  pluginId: string,
  hook: string,
  error: unknown,
): void {
  const kind = error instanceof Error ? error.name : typeof error;
  console.error(`[Apty Agent] Plugin ${pluginId} ${hook} failed (${kind})`);
}

/** The tool name in the runner's "Tool X not found in agent Y" error, if that's what this is. */
function missingToolName(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : "";
  return /^Tool (\S+) not found in agent /.exec(message)?.[1];
}
const LLM_RETRY_BASE_DELAY_MS = 500;
const LLM_RETRY_MAX_DELAY_MS = 8_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Exponential backoff with +/-20% jitter, capped at LLM_RETRY_MAX_DELAY_MS — unless the provider told us exactly how long to wait (`retryAfterMs`, from a 429's `retry-after` header), which takes precedence. */
function computeLlmRetryDelayMs(
  attempt: number,
  retryAfterMs: number | undefined,
): number {
  if (typeof retryAfterMs === "number" && retryAfterMs > 0) {
    return retryAfterMs;
  }
  const exponential = Math.min(
    LLM_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1),
    LLM_RETRY_MAX_DELAY_MS,
  );
  const jitter = exponential * 0.2 * (Math.random() * 2 - 1);
  return Math.max(0, Math.round(exponential + jitter));
}

/** Drops what a failed attempt added to the session, so a retry does not repeat the user's message. */
async function rollbackSession(
  session: { getItems(): Promise<unknown[]>; popItem(): Promise<unknown> },
  length: number,
): Promise<void> {
  let extra = (await session.getItems()).length - length;
  while (extra-- > 0) await session.popItem();
}

/**
 * Deliberately narrower than "everything `classifyLlmError` marks
 * recoverable": rate limits, request timeouts, and confirmed 5xx responses
 * are transport-level failures a retry can plausibly fix. An error with no
 * HTTP status at all (classifyLlmError's own "assume transient" fallback
 * for an unrecognized error shape) is NOT retried here — that bucket also
 * catches bugs in our own code that happen to throw a plain Error, and
 * silently retrying those would mask them behind a multi-second delay
 * instead of surfacing them immediately.
 */
function isRetryableLlmError(classified: {
  code: ErrorCode;
  statusCode?: number;
}): boolean {
  if (classified.code === ErrorCode.LLM_RATE_LIMIT) return true;
  if (classified.code === ErrorCode.LLM_TIMEOUT) return true;
  return (
    classified.code === ErrorCode.LLM_API_ERROR &&
    typeof classified.statusCode === "number" &&
    classified.statusCode >= 500
  );
}

/**
 * Same bound the UI's useAgent applies, so a caller that omits it can't run away.
 * @internal
 */
export const DEFAULT_MAX_TURNS = 30;

export class AptyAgent {
  private agent: OpenAIAgent;
  private conversationManager?: ConversationManager;
  private contextManager?: ContextManager;
  private maxTurns: number;
  private plugins: AgentPlugin[];
  private pluginContext: AgentPluginContext;
  private modelId?: string;
  private modelProvider?: string;
  private outboundFilters: OutboundFilter[];
  private contextFormatter: (contexts: Context[]) => string =
    formatContextsForPrompt;
  private localResponder?: LocalResponder;
  private instructionsFor?: (tools: ReadonlyArray<{ name: string }>) => string;
  private maxOutputTokens?: () =>
    | number
    | undefined
    | Promise<number | undefined>;

  private constructor(
    agent: OpenAIAgent,
    conversationManager?: ConversationManager,
    contextManager?: ContextManager,
    maxTurns?: number,
    plugins: AgentPlugin[] = [],
    modelId?: string,
    modelProvider?: string,
    outboundFilters: OutboundFilter[] = [],
  ) {
    this.agent = agent;
    this.conversationManager = conversationManager;
    this.contextManager = contextManager;
    this.maxTurns = maxTurns ?? DEFAULT_MAX_TURNS;
    this.plugins = plugins;
    this.pluginContext = { agent: this };
    this.modelId = modelId;
    this.modelProvider = modelProvider;
    this.outboundFilters = outboundFilters;
    this.initializePlugins();
  }

  static create(options: AptyAgentOptions): AptyAgent {
    const agent = new OpenAIAgent({
      name: options.name ?? "Assistant",
      instructions: options.instructions,
      model: options.model,
      tools: options.tools ?? [],
    });

    const conversationManager = AptyAgent.buildConversationManager(options);
    const instance = new AptyAgent(
      agent,
      conversationManager,
      options.contextManager,
      options.maxTurns,
      options.plugins ?? [],
      options.modelId,
      options.modelProvider,
      options.outboundFilters,
    );
    if (options.contextFormatter) {
      instance.contextFormatter = options.contextFormatter;
    }
    instance.localResponder = options.localResponder;
    instance.maxOutputTokens = options.maxOutputTokens;
    instance.instructionsFor = options.instructionsFor;
    return instance;
  }

  private static buildConversationManager(
    options: AptyAgentOptions,
  ): ConversationManager | undefined {
    // If conversationManager is provided, use it directly
    if (options.conversationManager) {
      return options.conversationManager;
    }

    // If conversation is explicitly disabled
    if (options.conversation === false) {
      return undefined;
    }

    // Build storage (default to in-memory storage)
    const storage: SessionStorageAdapter =
      options.storage ?? new SessionStorage(new InMemoryStorage());

    // Build compressor if compression config is provided
    let compressor: ConversationCompressor | undefined;
    if (options.compression) {
      const { model, ...config } = options.compression;
      compressor = new ConversationCompressor(
        model ?? options.model,
        config,
        options.outboundFilters,
      );
    }

    return new ConversationManager(storage, { compressor });
  }

  private initMetrics(
    startTime: number,
    session: Session | null,
  ): AgentMetrics {
    return {
      tokensUsed: 0,
      promptTokens: 0,
      completionTokens: 0,
      itemCount: session?.getItemCount() ?? 0,
      maxTurns: this.maxTurns,
      duration: 0,
      startTime,
    };
  }

  private async *runExecution(
    input: string | AgentInputItem[],
    session: Session | null,
    runContext?: unknown,
    tools?: FunctionTool[],
    turnInstruction?: string,
  ): AsyncGenerator<AgentEvent> {
    const startTime = Date.now();
    const metrics = this.initMetrics(startTime, session);

    // Always provide a session to the runner so that screenshot shaping
    // (strip base64 imageData, inject transient user image message) runs
    // even in stateless mode.  The EphemeralSession is in-memory only and
    // never persisted.
    const runSession: Session | EphemeralSession =
      session ?? new EphemeralSession();

    // Per-turn tool override (ChatOptions.tools): clone the agent with a
    // different tool set for this call only. The agent's own default tools
    // are untouched — every tool still exists, only what's exposed to the
    // model for this specific request changes.
    let offeredTools = tools;
    const outputCap = await this.maxOutputTokens?.();
    const agentFor = (offered?: FunctionTool[]) =>
      offered || outputCap
        ? this.agent.clone({
            ...(offered ? { tools: offered } : {}),
            ...(outputCap
              ? {
                  modelSettings: {
                    ...this.agent.modelSettings,
                    maxTokens: outputCap,
                  },
                }
              : {}),
          })
        : this.agent;
    let runAgent = agentFor(tools);
    // Stands in for the provider's input-token count when it reports none,
    // as some OpenAI-compatible streams do, so summaries can still trigger.
    let lastRequestTokens: number | undefined;

    // Track tool-call argument streaming during a single model response.
    // This is best-effort and provider-dependent (e.g. OpenAI ChatCompletions tool_calls deltas).
    const toolArgsStreamByIndex = new Map<
      number,
      { toolName: string; startEmitted: boolean }
    >();

    try {
      let result!: Awaited<ReturnType<typeof run>>;
      let streamedOutput = "";
      let toolCallsDetectedInRaw = 0;
      let toolCallsEmittedByRunner = 0;
      // A failed attempt is retried only while nothing has reached the
      // caller; with the real runner a 429 or 5xx surfaces while the stream
      // is read, not from run() itself.
      let reachedCaller = false;
      for (let attempt = 1; ; attempt++) {
        const sessionLength = (await runSession.getItems()).length;
        try {
          result = await run(runAgent, input, {
            maxTurns: this.maxTurns,
            session: runSession,
            stream: true,
            // Forwarded to every tool's execute(input, context) as
            // context.context — see ChatOptions.runContext for why.
            context: runContext,
            // Shape screenshot tool results before every model call:
            // strip base64 imageData from tool results and inject a transient
            // user image message so the model can consume images via the vision path.
            callModelInputFilter: async ({ modelData, agent }) => {
              let input = shapeScreenshotItems(
                sanitizeReasoningItemsForModel(
                  modelData.input,
                  this.modelId,
                  this.modelProvider,
                ),
              );
              const tools = (agent as { tools?: FunctionTool[] }).tools ?? [];
              const base = this.instructionsFor
                ? this.instructionsFor(tools)
                : modelData.instructions;
              const instructions = turnInstruction
                ? `${base ?? ""}\n\n${turnInstruction}`
                : base;
              const request = { instructions, tools };
              for (const filter of this.outboundFilters) {
                input = await filter(input, request);
              }
              lastRequestTokens = estimateRequestTokens({
                instructions,
                tools,
                input,
              });
              return { input, instructions };
            },
          });
          for await (const streamEvent of result) {
            if (streamEvent.type === "raw_model_stream_event") {
              // New response boundary: reset per-response tool args tracking.
              if (
                (streamEvent.data as unknown as { type?: string })?.type ===
                "response_started"
              ) {
                toolArgsStreamByIndex.clear();
                continue;
              }

              // Log response_done events for debugging tool call assembly
              if (
                (streamEvent.data as unknown as { type?: string })?.type ===
                "response_done"
              ) {
                const response = (
                  streamEvent.data as unknown as {
                    response?: { output?: unknown[] };
                  }
                )?.response;
                const outputItems = response?.output;
                if (Array.isArray(outputItems)) {
                  const functionCalls = (
                    outputItems as Array<{ type?: string; name?: string }>
                  ).filter((item) => item?.type === "function_call");
                  if (functionCalls.length > 0) {
                    log.debug(
                      `response_done contains ${functionCalls.length} function_call(s):`,
                      functionCalls.map((fc) => fc.name),
                    );
                  }
                }
              }

              // Best-effort: detect tool call argument streaming from raw provider events.
              // For OpenAI ChatCompletions streaming, the raw chunk is available under
              // streamEvent.data.type === "model" with a shape like:
              //   event.choices[0].delta.tool_calls[].function.{name,arguments}
              if (
                (streamEvent.data as unknown as { type?: string })?.type ===
                "model"
              ) {
                const raw = (streamEvent.data as unknown as { event?: unknown })
                  ?.event as unknown;
                const choices = (raw as any)?.choices;
                const delta = Array.isArray(choices)
                  ? choices?.[0]?.delta
                  : null;
                const toolCalls = delta?.tool_calls;
                if (Array.isArray(toolCalls)) {
                  toolCallsDetectedInRaw++;
                  for (const tcDelta of toolCalls) {
                    const index = tcDelta?.index;
                    if (typeof index !== "number") continue;

                    const state = toolArgsStreamByIndex.get(index) ?? {
                      toolName: "",
                      startEmitted: false,
                    };

                    const nameDelta = tcDelta?.function?.name;
                    if (typeof nameDelta === "string" && nameDelta.length > 0) {
                      state.toolName += nameDelta;
                    }

                    // If we can identify the tool name, emit args streaming start once.
                    if (!state.startEmitted && state.toolName.length > 0) {
                      state.startEmitted = true;
                      reachedCaller = true;
                      await this.emitToolEventHooks({
                        event: {
                          type: "tool_call_args_streaming_start",
                          toolName: state.toolName,
                        },
                      });
                      yield {
                        type: "tool_call_args_streaming_start",
                        toolName: state.toolName,
                      };
                    }

                    toolArgsStreamByIndex.set(index, state);
                  }
                }
              }

              if (streamEvent.data.type === "output_text_delta") {
                streamedOutput += streamEvent.data.delta;
                reachedCaller = true;
                yield { type: "content_delta", delta: streamEvent.data.delta };
              }
              continue;
            }

            if (streamEvent.type === "run_item_stream_event") {
              // Emit tool args "complete" right before the tool call starts, so UIs can
              // show a "parameters ready" transition even if they couldn't observe args streaming.
              if (streamEvent.name === "tool_called") {
                toolCallsEmittedByRunner++;
                const toolName = this.extractToolName(streamEvent.item);
                const params = this.extractToolArguments(streamEvent.item);
                const argsCompleteEvent: AgentEvent = {
                  type: "tool_call_args_streaming_complete",
                  toolName,
                  params,
                };
                reachedCaller = true;
                await this.emitToolEventHooks({ event: argsCompleteEvent });
                yield argsCompleteEvent;
              }

              const toolEvent = this.transformToolEvent(streamEvent);
              if (toolEvent) {
                reachedCaller = true;
                await this.emitToolEventHooks({ event: toolEvent });
                yield toolEvent;
              }
            }
          }
          break;
        } catch (callError) {
          const missing = missingToolName(callError);
          if (missing) {
            // The model called a tool this turn didn't offer. A registered
            // one is offered and the turn runs again, but only while nothing
            // has reached the caller: running it again after a tool ran
            // would repeat that tool. Anything else is named, not reported
            // as a provider failure.
            const registered = (this.agent.tools as FunctionTool[]).find(
              (t) => t.name === missing,
            );
            if (registered && offeredTools && reachedCaller) {
              throw new AgentError(
                `The model called ${missing}, which wasn't offered for this message. Ask again and say what you need it to do.`,
                ErrorCode.TOOL_NOT_FOUND,
                true,
              );
            }
            if (
              !offeredTools ||
              !registered ||
              offeredTools.some((t) => t.name === missing)
            ) {
              throw new AgentError(
                `The model called a tool that doesn't exist: ${missing}`,
                ErrorCode.TOOL_NOT_FOUND,
                true,
              );
            }
            offeredTools = [...offeredTools, registered];
            runAgent = agentFor(offeredTools);
            await rollbackSession(runSession, sessionLength);
            toolArgsStreamByIndex.clear();
            streamedOutput = "";
            toolCallsDetectedInRaw = 0;
            toolCallsEmittedByRunner = 0;
            attempt--;
            continue;
          }
          const classified = classifyLlmError(callError);
          if (
            reachedCaller ||
            attempt >= LLM_CALL_MAX_ATTEMPTS ||
            !isRetryableLlmError(classified)
          ) {
            throw callError;
          }
          await rollbackSession(runSession, sessionLength);
          toolArgsStreamByIndex.clear();
          streamedOutput = "";
          toolCallsDetectedInRaw = 0;
          toolCallsEmittedByRunner = 0;
          const delay = computeLlmRetryDelayMs(
            attempt,
            classified.retryAfterMs,
          );
          console.warn(
            `[Apty Agent] LLM call failed (${classified.code}${classified.statusCode ? `, HTTP ${classified.statusCode}` : ""}), attempt ${attempt}/${LLM_CALL_MAX_ATTEMPTS}; retrying in ${delay}ms`,
          );
          await sleep(delay);
        }
      }

      if (toolCallsDetectedInRaw > 0 || toolCallsEmittedByRunner > 0) {
        log.debug(
          `[Apty Agent] Stream complete: ${toolCallsDetectedInRaw} raw tool_call chunks, ` +
            `${toolCallsEmittedByRunner} runner tool_called events`,
        );
      }

      const finalOutput =
        typeof result.finalOutput === "string" && result.finalOutput.length > 0
          ? result.finalOutput
          : streamedOutput;

      metrics.itemCount = session?.getItemCount() ?? 0;
      metrics.duration = Date.now() - startTime;
      this.applyUsageMetrics(metrics, result);

      const metricsSnapshot = { ...metrics };
      await this.emitMetricsHooks({
        metrics: metricsSnapshot,
        sessionId: session?.id ?? undefined,
      });
      yield {
        type: "metrics_update",
        metrics: metricsSnapshot,
        sessionId: session?.id,
      };

      if (session) {
        session.addMetrics(metrics);
        session.setMetadata(
          "lastPromptTokens",
          metrics.promptTokens > 0
            ? metrics.promptTokens
            : (lastRequestTokens ?? metrics.promptTokens),
        );
        if (this.conversationManager) {
          await this.conversationManager.saveSession(session);
        }
      }

      await this.runAfterResponseHooks({
        input,
        finalOutput,
        metrics: { ...metrics },
        sessionId: session?.id ?? undefined,
      });

      yield {
        type: "execution_complete",
        finalOutput,
        metrics,
      };
    } catch (error) {
      const agentError = this.normalizeError(error);
      metrics.duration = Date.now() - startTime;
      const metricsSnapshot = { ...metrics };
      await this.emitMetricsHooks({
        metrics: metricsSnapshot,
        sessionId: session?.id ?? undefined,
      });
      yield {
        type: "metrics_update",
        metrics: { ...metrics },
        sessionId: session?.id,
      };
      yield { type: "error", error: agentError };
      if (session) {
        session.addMetrics(metrics);
        session.setMetadata(
          "lastPromptTokens",
          metrics.promptTokens > 0
            ? metrics.promptTokens
            : (lastRequestTokens ?? metrics.promptTokens),
        );
        if (this.conversationManager) {
          await this.conversationManager.saveSession(session);
        }
      }
      return;
    }
  }

  async *chat(
    input: string,
    options?: ChatOptions,
  ): AsyncGenerator<AgentEvent> {
    let finalTextInput = input;
    let chatOptions = options;
    let resolvedContexts: Context[] | undefined;

    // Handle contexts if provided
    if (chatOptions?.contexts && chatOptions.contexts.length > 0) {
      try {
        // Resolve context IDs to Context objects if needed
        const contextObjs =
          this.contextManager &&
          chatOptions.contexts.some((c) => typeof c === "string")
            ? await resolveContexts(
                chatOptions.contexts,
                this.contextManager.getContext.bind(this.contextManager),
              )
            : (chatOptions.contexts.filter(
                (c) => typeof c !== "string",
              ) as Context[]);

        if (contextObjs.length > 0) {
          resolvedContexts = contextObjs;
          // Format contexts and prepend to input
          const contextText = this.contextFormatter(contextObjs);
          finalTextInput = `${contextText}\n\n${input}`;

          yield { type: "contexts_attached", contexts: contextObjs };
        }
      } catch (error) {
        // Emit context error but continue with original input
        yield {
          type: "context_error",
          providerId: "unknown",
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    }

    const beforeChat = await this.runBeforeChatHooks({
      input: finalTextInput,
      options: chatOptions,
      contexts: resolvedContexts,
    });
    let finalInput: string | AgentInputItem[] = beforeChat.input;
    if (beforeChat.options) {
      chatOptions = { ...(chatOptions ?? {}), ...beforeChat.options };
    }
    if (beforeChat.contexts) {
      resolvedContexts = beforeChat.contexts;
      chatOptions = { ...(chatOptions ?? {}), contexts: beforeChat.contexts };
    }

    // When images are provided, build a multimodal UserMessageItem
    const images = chatOptions?.images;
    if (images && images.length > 0 && typeof finalInput === "string") {
      const contentParts: Array<
        | { type: "input_text"; text: string }
        | { type: "input_image"; image: string; detail?: string }
      > = [{ type: "input_text", text: finalInput }];

      for (const img of images) {
        contentParts.push({
          type: "input_image",
          image: img.image,
          detail: img.detail ?? "auto",
        });
      }

      finalInput = [
        { type: "message", role: "user", content: contentParts },
      ] as AgentInputItem[];
    }

    let local: LocalAnswer | undefined;
    // The SE sent it past the local answer: the model takes it, with no
    // KB card (K27, F2).
    let decision: TurnDecision | undefined = chatOptions?.skipLocalResponder
      ? {
          route: "model",
          version: "unknown",
          versionSource: "unknown",
          packs: [],
          ...(chatOptions.followsKb ? { follows: chatOptions.followsKb } : {}),
        }
      : undefined;
    let turnInstruction = chatOptions?.turnInstruction;
    if (
      typeof input === "string" &&
      !chatOptions?.images?.length &&
      !chatOptions?.skipLocalResponder
    ) {
      try {
        const responded = await this.localResponder?.(input, {
          runContext: chatOptions?.runContext,
          sessionId: chatOptions?.sessionId,
          ...(chatOptions?.runCheck ? { runCheck: chatOptions.runCheck } : {}),
        });
        local = isLocalAnswer(responded) ? responded : undefined;
        decision = responded?.decision;
        if (responded && !isLocalAnswer(responded)) {
          turnInstruction ??= responded.modelInstruction;
        }
      } catch (error) {
        yield { type: "error", error: this.normalizeError(error) };
        return;
      }
    }

    // The session keeps a locally answered turn as the model would have read
    // it: the user's words with the contexts they attached.
    const localTurnInput =
      typeof finalInput === "string" ? finalInput : finalTextInput;

    // If sessionId is provided, continue existing conversation
    if (chatOptions?.sessionId) {
      if (!this.conversationManager) {
        throw new Error(
          "ConversationManager is required for continuing conversations",
        );
      }

      const session = await this.conversationManager.getSession(
        chatOptions.sessionId,
      );
      if (!session) {
        throw new Error(`Session ${chatOptions.sessionId} not found`);
      }

      yield {
        type: "session_resumed",
        sessionId: chatOptions.sessionId,
        itemCount: session.getItemCount(),
      };

      if (
        !local &&
        decision?.route === "model" &&
        !chatOptions?.turnInstruction &&
        holdsGroundedEvidence(await session.getItems())
      ) {
        turnInstruction = KB_EXPLAIN_INSTRUCTION;
        decision = { ...decision, grounding: "conversation" };
      }
      if (decision) yield { type: "turn_decision", decision };
      yield* local
        ? this.runLocalAnswer(localTurnInput, local, session)
        : this.runExecution(
            finalInput,
            session,
            chatOptions?.runContext,
            chatOptions?.tools,
            turnInstruction,
          );
      return;
    }

    // Start new conversation
    let session: Session | null = null;

    if (this.conversationManager) {
      session = await this.conversationManager.createSession();
      yield { type: "session_created", sessionId: session.id };
    }

    if (decision) yield { type: "turn_decision", decision };
    yield* local
      ? this.runLocalAnswer(localTurnInput, local, session)
      : this.runExecution(
          finalInput,
          session,
          chatOptions?.runContext,
          chatOptions?.tools,
          turnInstruction,
        );
  }

  /** A turn answered by the local responder: the same events a tool call yields, and the session keeps the user's words and the transcript. */
  private async *runLocalAnswer(
    input: string,
    answer: LocalAnswer,
    session: Session | null,
  ): AsyncGenerator<AgentEvent> {
    const startTime = Date.now();
    const metrics = this.initMetrics(startTime, session);
    const start: AgentEvent = {
      type: "tool_call_start",
      toolName: answer.toolName,
      params: answer.params,
    };
    await this.emitToolEventHooks({ event: start });
    yield start;
    if (answer.progress) {
      for await (const progress of answer.progress) {
        const event: AgentEvent = {
          type: "tool_call_progress",
          toolName: answer.toolName,
          progress,
        };
        await this.emitToolEventHooks({ event });
        yield event;
      }
    }
    const settled = answer.final ? await answer.final : answer;
    const { result, transcript } = settled;
    if (answer.final && settled.decision) {
      yield { type: "turn_decision", decision: settled.decision };
    }
    const complete: AgentEvent = {
      type: "tool_call_complete",
      toolName: answer.toolName,
      result,
    };
    await this.emitToolEventHooks({ event: complete });
    yield complete;

    if (session) {
      const callId = `${LOCAL_ANSWER_CALL_PREFIX}${generateId()}`;
      await session.addItems([
        { type: "message", role: "user", content: input },
        {
          type: "function_call",
          callId,
          name: answer.toolName,
          arguments: JSON.stringify(answer.params ?? {}),
          status: "completed",
        },
        {
          type: "function_call_result",
          callId,
          name: answer.toolName,
          status: "completed",
          output: { type: "text", text: transcript },
        },
        {
          type: "message",
          role: "assistant",
          status: "completed",
          content: [{ type: "output_text", text: LOCAL_ANSWER_NOTE }],
        },
      ]);
      metrics.itemCount = session.getItemCount();
    }
    metrics.duration = Date.now() - startTime;

    const metricsSnapshot = { ...metrics };
    await this.emitMetricsHooks({
      metrics: metricsSnapshot,
      sessionId: session?.id ?? undefined,
    });
    yield {
      type: "metrics_update",
      metrics: metricsSnapshot,
      sessionId: session?.id,
    };

    if (session) {
      session.addMetrics(metrics);
      if (this.conversationManager) {
        await this.conversationManager.saveSession(session);
      }
    }

    // C7: the result is already shown; what settles later only adds to it.
    const patch = answer.final
      ? await answer.after?.catch(() => undefined)
      : undefined;
    if (patch) {
      const update: AgentEvent = {
        type: "tool_call_update",
        toolName: answer.toolName,
        patch,
      };
      await this.emitToolEventHooks({ event: update });
      yield update;
    }

    await this.runAfterResponseHooks({
      input,
      finalOutput: transcript,
      metrics: { ...metrics },
      sessionId: session?.id ?? undefined,
    });
    yield {
      type: "execution_complete",
      finalOutput: transcript,
      metrics,
    };
  }

  /**
   * Roll back the session to the state just after the last user message,
   * removing any assistant/tool items that followed it.
   * Used by regenerate to avoid duplicate history when re-running.
   */
  async rollbackLastAssistantTurn(sessionId: string): Promise<boolean> {
    if (!this.conversationManager) return false;

    const session = await this.conversationManager.getSession(sessionId);
    if (!session) return false;

    const items = await session.getItems();
    if (items.length === 0) return false;

    let lastUserIndex = -1;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i] as Record<string, unknown>;
      // AgentInputItem is a discriminated union; user messages have
      // type === "message" (or undefined) and role === "user".
      const isUserMessage =
        (item.type === "message" || item.type === undefined) &&
        item.role === "user";
      if (isUserMessage) {
        lastUserIndex = i;
        break;
      }
    }

    if (lastUserIndex === -1) return false;
    if (lastUserIndex === items.length - 1) return false;

    const itemsToRemove = items.length - 1 - lastUserIndex;
    for (let i = 0; i < itemsToRemove; i++) {
      await session.popItem();
    }

    await this.conversationManager.saveSession(session);
    return true;
  }

  getConversationManager(): ConversationManager | undefined {
    return this.conversationManager;
  }

  getContextManager(): ContextManager | undefined {
    return this.contextManager;
  }

  private transformToolEvent(
    event: RunItemStreamEvent,
  ): AgentEvent | undefined {
    if (event.name !== "tool_called" && event.name !== "tool_output") {
      return undefined;
    }

    if (event.name === "tool_called") {
      return {
        type: "tool_call_start",
        toolName: this.extractToolName(event.item),
        params: this.extractToolArguments(event.item),
      };
    }

    const status = this.getToolStatus(event.item);
    const toolName = this.extractToolName(event.item);
    const result = this.extractToolOutput(event.item);
    const reportedFailure =
      typeof result === "object" &&
      result !== null &&
      "success" in result &&
      (result as { success?: unknown }).success === false;

    if (status !== "completed" || reportedFailure) {
      const failureResult = result as Record<string, unknown>;
      const failureMessage =
        status !== "completed"
          ? this.extractToolFailureMessage(event.item, status)
          : this.sanitizeErrorMessage(
              this.extractErrorFromValue(
                failureResult.error ?? failureResult.message,
              ) ?? `Tool '${toolName}' reported success=false`,
              500,
            );
      return {
        type: "tool_call_error",
        toolName,
        error: new Error(failureMessage),
      };
    }

    return {
      type: "tool_call_complete",
      toolName,
      result,
    };
  }

  private getToolStatus(item: RunItemStreamEvent["item"]): string {
    const rawItem = (item as unknown as { rawItem?: { status?: string } })
      .rawItem;
    if (rawItem && typeof rawItem.status === "string") {
      return rawItem.status;
    }
    return "completed";
  }

  private extractToolName(item: RunItemStreamEvent["item"]): string {
    const raw = (item as unknown as { rawItem?: { name?: string } }).rawItem;
    if (raw && typeof raw.name === "string" && raw.name.length > 0) {
      return raw.name;
    }
    return "tool";
  }

  private extractToolArguments(item: RunItemStreamEvent["item"]): unknown {
    const raw = item as unknown as { rawItem?: { arguments?: unknown } };
    const args = raw.rawItem?.arguments;
    if (typeof args === "string") {
      if (args === "") return {};
      const parsed = safeJsonParse<unknown>(args);
      if (parsed !== undefined) return parsed;
      return args;
    }
    return args;
  }

  private extractToolOutput(item: RunItemStreamEvent["item"]): unknown {
    const outputCarrier = item as unknown as { output?: unknown };
    if (typeof outputCarrier.output === "string") {
      const parsed = safeJsonParse<unknown>(outputCarrier.output);
      if (parsed !== undefined) return parsed;
      return outputCarrier.output;
    }
    if (outputCarrier.output !== undefined) {
      return outputCarrier.output;
    }

    const rawOutput = (item as unknown as { rawItem?: { output?: unknown } })
      .rawItem?.output;
    if (typeof rawOutput === "string") {
      const parsed = safeJsonParse<unknown>(rawOutput);
      if (parsed !== undefined) return parsed;
      return rawOutput;
    }
    return rawOutput;
  }

  /**
   * Extract a human-readable failure message from a tool execution.
   * Attempts to find the real error message from various locations in the item,
   * with basic truncation and sanitization.
   */
  private extractToolFailureMessage(
    item: RunItemStreamEvent["item"],
    status: string,
  ): string {
    const MAX_MESSAGE_LENGTH = 500;

    // Try to extract error message from various sources
    let message: string | undefined;

    // Check item.output for error info
    const outputCarrier = item as unknown as { output?: unknown };
    if (outputCarrier.output !== undefined) {
      message = this.extractErrorFromValue(outputCarrier.output);
    }

    // Check rawItem.output
    if (!message) {
      const rawOutput = (item as unknown as { rawItem?: { output?: unknown } })
        .rawItem?.output;
      if (rawOutput !== undefined) {
        message = this.extractErrorFromValue(rawOutput);
      }
    }

    // Check rawItem.error directly
    if (!message) {
      const rawError = (item as unknown as { rawItem?: { error?: unknown } })
        .rawItem?.error;
      if (rawError !== undefined) {
        message = this.extractErrorFromValue(rawError);
      }
    }

    // Fallback to status-based message
    if (!message) {
      message = `Tool call ${status}`;
    }

    // Truncate and sanitize
    return this.sanitizeErrorMessage(message, MAX_MESSAGE_LENGTH);
  }

  /**
   * Extract error message from a value that could be:
   * - A string (possibly JSON)
   * - An Error object
   * - An object with error/message properties
   */
  private extractErrorFromValue(value: unknown): string | undefined {
    if (value === undefined || value === null) {
      return undefined;
    }

    // Handle Error objects
    if (value instanceof Error) {
      return value.message;
    }

    // Handle string values
    if (typeof value === "string") {
      // Try to parse as JSON
      const parsed = safeJsonParse<unknown>(value);
      if (parsed !== undefined) {
        return this.extractErrorFromValue(parsed);
      }
      return value;
    }

    // Handle objects with error-related properties
    if (typeof value === "object") {
      const obj = value as Record<string, unknown>;

      // Check for common error patterns
      if (typeof obj.error === "string" && obj.error.length > 0) {
        return obj.error;
      }
      if (typeof obj.message === "string" && obj.message.length > 0) {
        return obj.message;
      }
      if (
        obj.error &&
        typeof obj.error === "object" &&
        typeof (obj.error as Record<string, unknown>).message === "string"
      ) {
        return (obj.error as Record<string, unknown>).message as string;
      }

      // If it's a failure result object, try to extract useful info
      if (obj.success === false) {
        if (typeof obj.error === "string") {
          return obj.error;
        }
        // Return a stringified version as last resort
        try {
          return JSON.stringify(obj);
        } catch {
          return undefined;
        }
      }
    }

    return undefined;
  }

  /**
   * Sanitize and truncate error message for safe display.
   * - Truncates to maxLength
   * - Masks potential sensitive patterns (tokens, auth headers)
   */
  private sanitizeErrorMessage(message: string, maxLength: number): string {
    let sanitized = message;

    // Mask potential sensitive patterns
    // Authorization headers
    sanitized = sanitized.replace(
      /Authorization:\s*(Bearer\s+)?[^\s,}"\]]+/gi,
      "Authorization: [REDACTED]",
    );
    // API keys patterns
    sanitized = sanitized.replace(
      /(['"](api[_-]?key|apikey|token|secret|password)['"]\s*[=:]\s*['"])[^'"]+(['"])/gi,
      "$1[REDACTED]$3",
    );
    // Bearer tokens in JSON
    sanitized = sanitized.replace(
      /(bearer\s+)[a-zA-Z0-9._-]{20,}/gi,
      "$1[REDACTED]",
    );

    // Truncate if needed
    if (sanitized.length > maxLength) {
      sanitized = `${sanitized.substring(0, maxLength - 3)}...`;
    }

    return sanitized;
  }

  private applyUsageMetrics(
    metrics: AgentMetrics,
    result: { rawResponses?: Array<{ usage?: UsageShape }> },
  ): void {
    const responses = result.rawResponses ?? [];

    // Use the LAST response with usage data (typically the final model response)
    // This represents the total tokens for this execution, not a running sum
    let lastUsage: UsageShape | undefined;
    for (let i = responses.length - 1; i >= 0; i--) {
      const response = responses[i];
      if (response?.usage) {
        lastUsage = response.usage;
        break;
      }
    }

    const promptTokens = lastUsage?.inputTokens ?? 0;
    const completionTokens = lastUsage?.outputTokens ?? 0;

    metrics.promptTokens = promptTokens;
    metrics.completionTokens = completionTokens;
    metrics.tokensUsed = promptTokens + completionTokens;
  }

  private normalizeError(error: unknown): AgentError {
    if (error instanceof AgentError) {
      return error;
    }

    const message =
      error instanceof Error ? error.message : String(error ?? "Unknown error");
    const classified = classifyLlmError(error);

    return new AgentError(message, classified.code, classified.recoverable, {
      cause: error instanceof Error ? error.stack : error,
      statusCode: classified.statusCode,
      retryAfterMs: classified.retryAfterMs,
    });
  }

  private initializePlugins(): void {
    for (const plugin of this.plugins) {
      try {
        void plugin.setup?.(this.pluginContext);
      } catch (error) {
        logPluginFailure(plugin.id, "setup", error);
      }
    }
  }

  private async runBeforeChatHooks(
    payload: BeforeChatPayload,
  ): Promise<BeforeChatPayload> {
    let current = payload;
    for (const plugin of this.plugins) {
      const hook = plugin.hooks?.beforeChat;
      if (!hook) {
        continue;
      }
      try {
        const result = await hook(current, this.pluginContext);
        if (result) {
          current = {
            input: result.input ?? current.input,
            options: result.options ?? current.options,
            contexts: result.contexts ?? current.contexts,
          };
        }
      } catch (error) {
        logPluginFailure(plugin.id, "beforeChat", error);
      }
    }
    return current;
  }

  private async runAfterResponseHooks(
    payload: AfterResponsePayload,
  ): Promise<void> {
    for (const plugin of this.plugins) {
      const hook = plugin.hooks?.afterResponse;
      if (!hook) continue;
      try {
        await hook(payload, this.pluginContext);
      } catch (error) {
        logPluginFailure(plugin.id, "afterResponse", error);
      }
    }
  }

  private async emitToolEventHooks(payload: ToolEventPayload): Promise<void> {
    for (const plugin of this.plugins) {
      const hook = plugin.hooks?.onToolEvent;
      if (!hook) continue;
      try {
        await hook(payload, this.pluginContext);
      } catch (error) {
        logPluginFailure(plugin.id, "onToolEvent", error);
      }
    }
  }

  private async emitMetricsHooks(payload: MetricsPayload): Promise<void> {
    for (const plugin of this.plugins) {
      const hook = plugin.hooks?.onMetrics;
      if (!hook) continue;
      try {
        await hook(payload, this.pluginContext);
      } catch (error) {
        logPluginFailure(plugin.id, "onMetrics", error);
      }
    }
  }
}

interface UsageShape {
  inputTokens?: number;
  outputTokens?: number;
}
