import type { AskAiPrompt, QualityResult } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";
import { type AskAiSlot, runAskAi } from "./runner";

const prompt: AskAiPrompt = { system: "s", user: "u" };
const pass = (): QualityResult => ({ passed: true, unsupported: [] });
const failQuality = (): QualityResult => ({
  passed: false,
  unsupported: [{ claim: "Turn on X.", why: "uncited" }],
});
const slot = (
  id: "A" | "B",
  complete: AskAiSlot["complete"],
  extra: Partial<AskAiSlot> = {},
): AskAiSlot => ({
  id,
  label: id === "A" ? "gpt-6-luna" : "Anthropic",
  kbToModel: false,
  complete,
  ...extra,
});
const failing = (failure: Record<string, unknown>) => async () => {
  throw Object.assign(new Error(String(failure.message ?? "x")), failure);
};

describe("runAskAi (WP12 item 2)", () => {
  it("answers from slot A when it passes, without asking B", async () => {
    const b = vi.fn(async () => "B");
    const asking: string[] = [];
    const result = await runAskAi({
      slots: [slot("A", async () => "A answer"), slot("B", b)],
      promptFor: () => prompt,
      quality: pass,
      onAsking: (s) => asking.push(s.label),
    });
    expect(result).toMatchObject({
      status: "answered",
      slot: "A",
      label: "gpt-6-luna",
      answer: "A answer",
    });
    expect(b).not.toHaveBeenCalled();
    expect(asking).toEqual(["gpt-6-luna"]);
  });

  it.each([
    [{ statusCode: 401 }, "auth"],
    [{ statusCode: 404, message: "model not found" }, "model_unavailable"],
    [{ statusCode: 429 }, "rate_limited"],
    [{ statusCode: 500 }, "server"],
    [{ name: "TimeoutError" }, "timeout"],
  ])("falls to B when A fails with %o (%s)", async (failure, reason) => {
    const result = await runAskAi({
      slots: [slot("A", failing(failure)), slot("B", async () => "B answer")],
      promptFor: () => prompt,
      quality: pass,
    });
    expect(result).toMatchObject({
      status: "answered",
      slot: "B",
      answer: "B answer",
    });
    expect(result.attempts[0]).toEqual({
      slot: "A",
      label: "gpt-6-luna",
      reason,
    });
  });

  it("skips a slot with no key without calling it", async () => {
    const a = vi.fn(async () => "A");
    const result = await runAskAi({
      slots: [
        slot("A", a, { unavailable: "no_key" }),
        slot("B", async () => "B"),
      ],
      promptFor: () => prompt,
      quality: pass,
    });
    expect(a).not.toHaveBeenCalled();
    expect(result.attempts.map((x) => x.reason)).toEqual(["no_key", undefined]);
  });

  it("is Not enough evidence when both answers fail the quality check, with the unsupported claims", async () => {
    const result = await runAskAi({
      slots: [slot("A", async () => "A"), slot("B", async () => "B")],
      promptFor: () => prompt,
      quality: failQuality,
    });
    expect(result.status).toBe("not_enough_evidence");
    expect(result.attempts.map((x) => x.reason)).toEqual([
      "quality_failed",
      "quality_failed",
    ]);
    expect(
      result.status === "not_enough_evidence" && result.unsupported,
    ).toEqual([{ claim: "Turn on X.", why: "uncited" }]);
  });

  it("stops when the conversation closes", async () => {
    const controller = new AbortController();
    const a = vi.fn(async () => {
      controller.abort();
      throw new Error("aborted");
    });
    await expect(
      runAskAi({
        slots: [slot("A", a), slot("B", async () => "B")],
        promptFor: () => prompt,
        quality: pass,
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });
});
