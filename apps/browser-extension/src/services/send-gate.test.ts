import type { AppSettings } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { checkAuth } from "./send-gate";

const CONFIGURED: AppSettings = {
  aiProvider: "openai",
  aiToken: "sk-test",
  aiModel: "gpt-test",
};

describe("checkAuth", () => {
  it("sends anything once a provider is set up", () => {
    expect(checkAuth(CONFIGURED, "hello")).toEqual({
      needsAuth: false,
      hasCustomConfig: true,
    });
  });

  it.each([
    "my workflow is not visible in the widget",
    "Dapty 没有回答",
    "which segments list Ledger Claim Review",
    "PDF export fails",
    "How do I turn on Dapty?",
    "the tooltip opens twice",
    "it is not working",
    "hello, what can you do?",
    "summarise this page",
  ])("without a provider, sends what a check, a hand-off, Ask Dapty or the picker answers: %s", (message) => {
    expect(checkAuth({}, message)).toEqual({
      needsAuth: false,
      hasCustomConfig: false,
    });
  });

  it("without a provider, asks for a key when there are no words to route", () => {
    expect(checkAuth({}, " ").needsAuth).toBe(true);
  });
});
