/**
 * Ask AI anyway's two model slots (SE flow WP12 item 2): slot A is the
 * organization's `modelA` (OpenAI, or Azure through its OpenAI-compatible
 * endpoint), slot B the Agent's configured model, whatever its provider
 * (D-MODELB). Each is one `generateText` call through `createAIProvider`, so
 * the policy's destination checks and the same-provider retries apply, and
 * its prompt goes through the chat's outbound filters first (masking, the
 * request budget and report). KB-derived text goes to a slot only when the
 * policy lets KB text reach that slot's destination (D-SEC1).
 */
import {
  type AgentInputItem,
  type AppSettings,
  type AskAiPrompt,
  destinationOf,
  kbEgressAllowed,
  type OrgPolicyState,
  type OutboundFilter,
} from "@apty/agent-core";
import type { AskAiSlot } from "@apty/browser-runtime/answer/runner";
import type { KbPackState } from "@apty/browser-runtime/kb/kb-trust";
import {
  loadKbPackInfos,
  loadSettings,
} from "@apty/browser-runtime/runtime/effective-settings";
import { loadOrgPolicy } from "@apty/browser-runtime/runtime/org-policy";
import { generateText } from "ai";
import { createOutboundFilters } from "../hooks/outbound-filters";
import {
  AiDestinationRefusedError,
  createAIProvider,
  isProviderConfigured,
} from "./ai-provider";

/** The prompt as the outbound filters leave it: the user text is the one user message. @internal */
export async function throughFilters(
  prompt: AskAiPrompt,
  filters: readonly OutboundFilter[],
): Promise<AskAiPrompt> {
  let items: AgentInputItem[] = [
    { type: "message", role: "user", content: prompt.user } as AgentInputItem,
  ];
  for (const filter of filters) {
    items = await filter(items, { instructions: prompt.system, tools: [] });
  }
  const user = items.find(
    (item) => (item as { role?: string }).role === "user",
  ) as { content?: unknown } | undefined;
  return {
    system: prompt.system,
    user: typeof user?.content === "string" ? user.content : "",
  };
}

export interface AskAiSlotDeps {
  settings(): Promise<AppSettings>;
  policy(): Promise<OrgPolicyState>;
  kbPacks(): Promise<KbPackState[]>;
  outbound(prompt: AskAiPrompt): Promise<AskAiPrompt>;
  createProvider: typeof createAIProvider;
  generate(input: {
    model: unknown;
    system: string;
    prompt: string;
    abortSignal?: AbortSignal;
  }): Promise<{ text: string }>;
}

const defaultDeps: AskAiSlotDeps = {
  settings: loadSettings,
  policy: loadOrgPolicy,
  kbPacks: () => loadKbPackInfos(),
  outbound: (prompt) => throughFilters(prompt, createOutboundFilters()),
  createProvider: createAIProvider,
  generate: (input) =>
    generateText({
      ...(input as Parameters<typeof generateText>[0]),
      maxRetries: 2,
    }),
};

function slotFor(
  id: AskAiSlot["id"],
  label: string,
  settings: AppSettings,
  policy: OrgPolicyState,
  packs: KbPackState[],
  deps: AskAiSlotDeps,
): AskAiSlot {
  const kbToModel = kbEgressAllowed(
    policy,
    destinationOf(settings),
    packs,
  ).allowed;
  const none = (unavailable: AskAiSlot["unavailable"]): AskAiSlot => ({
    id,
    label,
    kbToModel: false,
    ...(unavailable ? { unavailable } : {}),
    complete: async () => {
      throw new Error("unavailable");
    },
  });
  if (!isProviderConfigured(settings) || !settings.aiModel)
    return none("no_key");
  let factory: ReturnType<typeof createAIProvider>;
  try {
    factory = deps.createProvider(settings, { policy });
  } catch (error) {
    if (error instanceof AiDestinationRefusedError) return none("auth");
    throw error;
  }
  const model = settings.aiModel;
  return {
    id,
    label,
    kbToModel,
    complete: async (prompt: AskAiPrompt, signal?: AbortSignal) => {
      const sent = await deps.outbound(prompt);
      return (
        await deps.generate({
          model: factory(model),
          system: sent.system,
          prompt: sent.user,
          ...(signal ? { abortSignal: signal } : {}),
        })
      ).text;
    },
  };
}

export async function askAiSlots(
  deps: AskAiSlotDeps = defaultDeps,
): Promise<AskAiSlot[]> {
  const [settings, policy, packs] = await Promise.all([
    deps.settings(),
    deps.policy(),
    deps.kbPacks().catch(() => []),
  ]);
  const slots: AskAiSlot[] = [];
  const modelA = policy.kind === "active" ? policy.policy.modelA : undefined;
  if (modelA) {
    slots.push(
      slotFor(
        "A",
        modelA.model,
        {
          ...settings,
          aiProvider: modelA.provider === "openai" ? "openai" : "custom",
          // The policy holds the origin; the SDKs take the API's base URL.
          ...(modelA.host
            ? {
                aiHost:
                  modelA.provider === "azure"
                    ? `${modelA.host}/openai/v1`
                    : `${modelA.host}/v1`,
              }
            : { aiHost: "" }),
          aiToken: modelA.token,
          aiModel: modelA.model,
        },
        policy,
        packs,
        deps,
      ),
    );
  }
  slots.push(
    slotFor(
      "B",
      settings.aiProvider === "anthropic"
        ? "Anthropic"
        : (settings.aiModel ?? "the configured model"),
      settings,
      policy,
      packs,
      deps,
    ),
  );
  return slots;
}
