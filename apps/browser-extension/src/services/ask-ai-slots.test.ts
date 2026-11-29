import type { AppSettings, OrgPolicyState } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { AiDestinationRefusedError } from "./ai-provider";
import { type AskAiSlotDeps, askAiSlots } from "./ask-ai-slots";

const configured: AppSettings = {
  aiProvider: "anthropic",
  aiToken: "sk-ant",
  aiModel: "claude-x",
} as AppSettings;

function deps(
  over: Partial<AskAiSlotDeps> & {
    policy?: () => Promise<OrgPolicyState>;
  } = {},
) {
  const created: AppSettings[] = [];
  const generate = vi.fn(async (input: { model: unknown }) => ({
    text: `answer from ${String(input.model)}`,
  }));
  const d: AskAiSlotDeps = {
    settings: async () => configured,
    policy: async () => ({ kind: "none" }),
    createProvider: ((settings: AppSettings) => {
      created.push(settings);
      return (model: string) =>
        `${settings.aiProvider}:${settings.aiHost ?? ""}:${model}`;
    }) as never,
    generate,
    ...over,
  };
  return { d, created, generate };
}

describe("askAiSlots (WP12)", () => {
  it("is only the Agent's model, labelled Anthropic, when no modelA is set", async () => {
    const { d, generate } = deps();
    const slots = await askAiSlots(d);
    expect(slots.map((s) => [s.id, s.label, s.unavailable])).toEqual([
      ["B", "Anthropic", undefined],
    ]);
    expect(await slots[0]?.complete({ system: "sys", user: "q" })).toBe(
      "answer from anthropic::claude-x",
    );
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ system: "sys", prompt: "q" }),
    );
  });

  it("puts modelA first: OpenAI at its /v1, Azure at its OpenAI-compatible /openai/v1", async () => {
    const openai = deps({
      policy: async () => ({
        kind: "active",
        policy: {
          modelA: {
            provider: "openai",
            host: "https://llm.acme.com",
            model: "gpt-6-luna",
            token: "t",
          },
        },
      }),
    });
    const [a] = await askAiSlots(openai.d);
    expect(a?.label).toBe("gpt-6-luna");
    expect(openai.created[0]).toMatchObject({
      aiProvider: "openai",
      aiHost: "https://llm.acme.com/v1",
      aiToken: "t",
      aiModel: "gpt-6-luna",
    });
    const azure = deps({
      policy: async () => ({
        kind: "active",
        policy: {
          modelA: {
            provider: "azure",
            host: "https://acme.openai.azure.com",
            model: "gpt-6-luna",
            token: "t",
          },
        },
      }),
    });
    await askAiSlots(azure.d);
    expect(azure.created[0]).toMatchObject({
      aiProvider: "custom",
      aiHost: "https://acme.openai.azure.com/openai/v1",
    });
  });

  it("marks a slot with no key, or one the policy refuses, as unavailable without calling it", async () => {
    const noKey = deps({ settings: async () => ({}) as AppSettings });
    expect((await askAiSlots(noKey.d))[0]?.unavailable).toBe("no_key");
    const refused = deps({
      createProvider: (() => {
        throw new AiDestinationRefusedError(
          {
            allowed: false,
            reason: "provider",
            allowedValues: ["openai"],
          } as never,
          undefined,
        );
      }) as never,
    });
    expect((await askAiSlots(refused.d))[0]?.unavailable).toBe("auth");
  });
});
