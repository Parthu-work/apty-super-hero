/**
 * Browser-specific agent configuration helpers
 * Provides default configuration for browser extension use cases
 */

import type {
  AppSettings,
  FunctionTool,
  LocalResponder,
  OutboundFilter,
  TurnDecision,
} from "@apty/agent-core";
import {
  AgentError,
  type AutomationMode,
  aisdk,
  ErrorCode,
  isLocalAnswer,
  SessionStorage,
  STORAGE_KEYS,
  validateAutomationMode,
} from "@apty/agent-core";
import {
  allBrowserProviders,
  allBrowserTools,
  createDiagnosisResponder,
  createFileFetchResponder,
  createGuideResponder,
  createStickyToolSelector,
  IndexedDBStorage,
} from "@apty/browser-runtime";
import { useStorage } from "@apty/browser-runtime/hooks";
import { loadSettings } from "@apty/browser-runtime/runtime/effective-settings";
import { AGENT_SESSION_DB } from "@apty/browser-runtime/storage/agent-session-store";
import { tabConsoleOf } from "@apty/browser-runtime/tools/apty";
import { tabDomHealthOf } from "@apty/browser-runtime/tools/dom-health";
import { SYSTEM_PROMPT_CORE } from "@apty/ui/components/chatbot/constants";
import { useCallback, useMemo, useState } from "react";
import {
  AiDestinationRefusedError,
  createAIProvider,
  isProviderConfigured,
} from "../services/ai-provider";
import { askAiSlots } from "../services/ask-ai-slots";
import { caseRecorder } from "../services/cases";
import type { Translate } from "../services/model-list";
import { NO_AI_KEY_TOOL } from "../services/send-gate";
import { createOutboundFilters } from "./outbound-filters";

/**
 * Create browser-specific storage instance
 */
export function useBrowserStorage() {
  return useMemo(
    () => new SessionStorage(new IndexedDBStorage(AGENT_SESSION_DB)),
    [],
  );
}

/**
 * Create browser-specific model factory.
 *
 * Requires BYOK (Bring Your Own Key) to be configured — Apty's agent talks
 * directly to the configured provider, never through a third-party proxy.
 */
export function useBrowserModelFactory(t?: Translate) {
  return useCallback(
    (settings: AppSettings) => {
      if (!isProviderConfigured(settings)) {
        throw new Error(
          "AI provider is not configured. Set an API key and model in Settings.",
        );
      }
      const modelId = settings.aiModel;
      if (!modelId) {
        throw new Error("AI model is not configured");
      }
      try {
        return aisdk(createAIProvider(settings)(modelId));
      } catch (error) {
        if (!(error instanceof AiDestinationRefusedError)) throw error;
        // Local answers still work; every model call fails with why.
        return refusingModel(
          new AiDestinationRefusedError(error.verdict, error.policyReason, t),
        );
      }
    },
    [t],
  );
}

/** Stands in for a model the organization policy refuses: every call fails with the refusal, and nothing is sent (KB-RAG K22, S3). */
function refusingModel(refused: AiDestinationRefusedError) {
  const error = new AgentError(
    refused.message,
    ErrorCode.DESTINATION_REFUSED,
    false,
  );
  return {
    async getResponse(): Promise<never> {
      throw error;
    },
    getStreamedResponse(): never {
      throw error;
    },
  } as unknown as ReturnType<typeof aisdk>;
}

/**
 * Get browser-specific context providers
 */
export function useBrowserContextProviders() {
  return useMemo(() => allBrowserProviders, []);
}

/**
 * Filter tools based on automation mode
 * In background mode, filter out computer and screenshot-related tools
 */
function filterToolsByMode(
  tools: FunctionTool[],
  mode: AutomationMode,
): FunctionTool[] {
  // In background mode, filter out computer and screenshot-related tools
  if (mode === "background") {
    return tools.filter((tool) => {
      const toolName = tool.name.toLowerCase();
      // Filter out computer tool and all screenshot-related tools
      return (
        toolName !== "computer" &&
        !toolName.includes("screenshot") &&
        !toolName.includes("take_screenshot") &&
        !toolName.includes("capture_screenshot")
      );
    });
  }
  // In focus mode, include all tools
  return tools;
}

/**
 * Get browser-specific tools filtered by automation mode
 * In background mode, visual tools (computer, screenshot) are excluded
 */
export function useBrowserTools(): FunctionTool[] {
  const [automationModeRaw] = useStorage<string>(
    STORAGE_KEYS.AUTOMATION_MODE,
    "focus",
  );

  const automationMode: AutomationMode = useMemo(
    () => validateAutomationMode(automationModeRaw),
    [automationModeRaw],
  );

  return useMemo(
    () => filterToolsByMode(allBrowserTools, automationMode),
    [automationMode],
  );
}

/**
 * Returns a stable `ChatConfig.selectTools` callback: for each message,
 * picks the subset of `allBrowserTools` relevant to that message and the
 * chat's recent turns (see `createStickyToolSelector`), then applies the same automation-mode filtering
 * `useBrowserTools` applies to the full registry. Every tool remains
 * registered — this only narrows what's sent in the model's tool schema
 * for a given turn, keeping request size proportional to the task instead
 * of always including all ~59 tools.
 */
export function useSelectRelevantTools() {
  const [automationModeRaw] = useStorage<string>(
    STORAGE_KEYS.AUTOMATION_MODE,
    "focus",
  );

  const automationMode: AutomationMode = useMemo(
    () => validateAutomationMode(automationModeRaw),
    [automationModeRaw],
  );

  const [selectSticky] = useState(createStickyToolSelector);

  return useCallback(
    async (text: string, sessionId: string | null) =>
      filterToolsByMode(selectSticky(text, sessionId), automationMode),
    [selectSticky, automationMode],
  );
}

/** Stable across renders: the agent reads it once when it is created. */
export function useOutboundFilters(): OutboundFilter[] {
  return useMemo(createOutboundFilters, []);
}

/** Answers a recognised visibility, logs, selector or page question, or a bare request for one of the Apty Client's files, with no model call. Stable across renders. */
export function useLocalResponder(): LocalResponder {
  return useMemo(() => {
    const hasKey = async () => isProviderConfigured(await loadSettings());
    const askAiSlotsOf = () => askAiSlots();
    const diagnose = createDiagnosisResponder({
      pageConsoleOf: tabConsoleOf,
      domHealthOf: tabDomHealthOf,
      streamRows: true,
      askAiSlotsOf,
    });
    const responders = [
      diagnose,
      createFileFetchResponder(),
      createGuideResponder(diagnose, { hasKey }, { askAiSlotsOf }),
    ];
    // Each turn lands in the conversation's case (KB-RAG K25, L1).
    return withNoKeyAnswer(
      caseRecorder().wrap(combineResponders(responders)),
      hasKey,
    );
  }, []);
}

/**
 * With no AI key, a question the SE leaves to the model from the guided
 * picker says that a key is needed, with no model call.
 * @internal exported for tests
 */
export function withNoKeyAnswer(
  responder: LocalResponder,
  hasKey: () => Promise<boolean>,
): LocalResponder {
  return async (input, context) => {
    const answer = await responder(input, context);
    if (isLocalAnswer(answer) || (await hasKey().catch(() => false))) {
      return answer;
    }
    const decision: TurnDecision = answer?.decision ?? {
      route: "model",
      version: "unknown",
      versionSource: "unknown",
    };
    return {
      toolName: NO_AI_KEY_TOOL,
      params: {},
      result: { noAiKey: true },
      transcript:
        "No AI key is set, so this question was not sent to a model and no check answered it.",
      decision,
    };
  };
}

/**
 * Browser-specific agent configuration
 */
export const BROWSER_AGENT_CONFIG = {
  // The core only; each call adds the sections its offered tools need
  // (`composeSystemPrompt`, passed as the agent's `instructionsFor`).
  instructions: SYSTEM_PROMPT_CORE,
  name: "Apty Live Browser Debugging Agent",
  // A prior round lowered useAgent's own default from 2000 to 30 (a runaway
  // loop should hit a step limit in a normal session) — but this object is
  // spread into useAgent's options in app-root.tsx, so its own explicit
  // value here always wins over that default. Leaving this at 2000 silently
  // defeated that fix for the actual shipped extension the whole time.
  maxTurns: 30,
} as const;

/**
 * The first responder that answers takes the turn. The diagnosis responder
 * records what it decided even when it does not answer (KB-RAG K25, A2), so
 * a later responder's answer, which records nothing, is a file fetch with
 * that decision, and no answer leaves the decision for the model's turn.
 * @internal exported for tests
 */
export function combineResponders(
  responders: readonly LocalResponder[],
): LocalResponder {
  return async (input, context) => {
    let decision: TurnDecision | undefined;
    for (const respond of responders) {
      const answer = await respond(input, context);
      if (isLocalAnswer(answer)) {
        const own =
          answer.decision ??
          (decision
            ? { ...decision, route: "file_fetch" as const }
            : undefined);
        return own ? { ...answer, decision: own } : answer;
      }
      decision ??= answer?.decision;
    }
    return decision ? { decision } : undefined;
  };
}
