/**
 * Ask AI anyway's two model slots (SE flow WP12 item 2): slot A is the
 * organization's `modelA` (OpenAI, or Azure through its OpenAI-compatible
 * endpoint), slot B the Agent's configured model, whatever its provider
 * (D-MODELB). Each is one `generateText` call through `createAIProvider`, so
 * the policy's destination checks and the same-provider retries apply.
 */
import type {
  AppSettings,
  AskAiPrompt,
  OrgPolicyState,
} from "@apty/agent-core";
import type { AskAiSlot } from "@apty/browser-runtime/answer/runner";
import { loadSettings } from "@apty/browser-runtime/runtime/effective-settings";
import { loadOrgPolicy } from "@apty/browser-runtime/runtime/org-policy";
import { generateText } from "ai";
import {
  AiDestinationRefusedError,
  createAIProvider,
  isProviderConfigured,
} from "./ai-provider";

export interface AskAiSlotDeps {
  settings(): Promise<AppSettings>;
  policy(): Promise<OrgPolicyState>;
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
  deps: AskAiSlotDeps,
): AskAiSlot {
  const none = (unavailable: AskAiSlot["unavailable"]): AskAiSlot => ({
    id,
    label,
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
    complete: async (prompt: AskAiPrompt, signal?: AbortSignal) =>
      (
        await deps.generate({
          model: factory(model),
          system: prompt.system,
          prompt: prompt.user,
          ...(signal ? { abortSignal: signal } : {}),
        })
      ).text,
  };
}

export async function askAiSlots(
  deps: AskAiSlotDeps = defaultDeps,
): Promise<AskAiSlot[]> {
  const [settings, policy] = await Promise.all([
    deps.settings(),
    deps.policy(),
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
      deps,
    ),
  );
  return slots;
}
