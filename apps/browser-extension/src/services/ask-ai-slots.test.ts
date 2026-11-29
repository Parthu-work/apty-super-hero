import type {
  AgentInputItem,
  AppSettings,
  OrgPolicyState,
  OutboundFilter,
} from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { AiDestinationRefusedError } from "./ai-provider";
import { type AskAiSlotDeps, askAiSlots, throughFilters } from "./ask-ai-slots";

const kbEgressAllowed = vi.hoisted(() => vi.fn());
vi.mock("@apty/agent-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apty/agent-core")>();
  kbEgressAllowed.mockImplementation(actual.kbEgressAllowed);
  return { ...actual, kbEgressAllowed };
});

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
    kbPacks: async () => [],
    outbound: async (prompt) => prompt,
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

  it("sends the prompt the outbound filters leave, not the one it was given", async () => {
    const { d, generate } = deps({
      outbound: async (prompt) => ({ ...prompt, user: "[masked]" }),
    });
    const [slot] = await askAiSlots(d);
    await slot?.complete({ system: "sys", user: "mail me at a@b.example" });
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ system: "sys", prompt: "[masked]" }),
    );
  });

  it("decides KB text per slot, from that slot's own destination", async () => {
    kbEgressAllowed.mockImplementation((_policy, destination) => ({
      allowed: destination.provider === "anthropic",
      reason: "approved",
    }));
    const { d } = deps({
      policy: async () =>
        ({
          kind: "active",
          policy: {
            modelA: { provider: "openai", model: "gpt-6-luna", token: "sk" },
          },
        }) as unknown as OrgPolicyState,
    });
    const slots = await askAiSlots(d);
    expect(slots.map((s) => [s.id, s.kbToModel])).toEqual([
      ["A", false],
      ["B", true],
    ]);
    const actual =
      await vi.importActual<typeof import("@apty/agent-core")>(
        "@apty/agent-core",
      );
    kbEgressAllowed.mockImplementation(actual.kbEgressAllowed);
  });
});

describe("throughFilters", () => {
  it("runs every filter over the prompt as one user message, in order", async () => {
    const seen: string[] = [];
    const mask: OutboundFilter = (items) =>
      items.map((item) => ({
        ...item,
        content: String((item as { content: string }).content).replace(
          /\S+@\S+/g,
          "[email]",
        ),
      })) as AgentInputItem[];
    const report: OutboundFilter = (items, request) => {
      seen.push(
        `${request.instructions}|${(items[0] as { content: string }).content}`,
      );
      return items;
    };
    expect(
      await throughFilters({ system: "sys", user: "mail a@b.example" }, [
        mask,
        report,
      ]),
    ).toEqual({ system: "sys", user: "mail [email]" });
    expect(seen).toEqual(["sys|mail [email]"]);
  });
});
