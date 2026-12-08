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

  it("without a provider, sends a message a check answers with no model, and asks for setup for anything else (8)", () => {
    expect(
      checkAuth({}, "my workflow is not visible in the widget").needsAuth,
    ).toBe(false);
    expect(checkAuth({}, "the widget is not showing").needsAuth).toBe(false);
    expect(checkAuth({}, "hello, what can you do?")).toEqual({
      needsAuth: true,
      hasCustomConfig: false,
    });
  });

  it("without a provider, sends a workflow message the case answers: the union of symptoms and a name before a negative (A-1, A-1b)", () => {
    expect(
      checkAuth({}, "the 'Take a tour' workflow is not playing").needsAuth,
    ).toBe(false);
    expect(
      checkAuth({}, "workflow 'Take a tour' doesn't start automatically")
        .needsAuth,
    ).toBe(false);
    expect(checkAuth({}, "Take a tour is not working").needsAuth).toBe(false);
    expect(checkAuth({}, "it is not working").needsAuth).toBe(true);
  });

  it("without a provider, sends an Ask Dapty problem, which the Ask Dapty check answers with no model", () => {
    expect(
      checkAuth({}, "Dapty suggested Export a report but nothing happens")
        .needsAuth,
    ).toBe(false);
    expect(checkAuth({}, "Dapty 没有回答").needsAuth).toBe(false);
    expect(checkAuth({}, "How do I turn on Dapty?").needsAuth).toBe(true);
  });

  it("without a provider, holds back a symptom no check answers (owner U-3)", () => {
    expect(checkAuth({}, "the tooltip opens twice").needsAuth).toBe(true);
    expect(checkAuth(CONFIGURED, "anything").needsAuth).toBe(false);
  });

  it.each([
    "which segments list Ledger Claim Review",
    "is Ledger Claim Review in the sales segment",
    'show me "Ledger Claim Review"',
    "entry point rule for Ledger Claim Review",
    "what is the entry point rule for Ledger Claim Review",
    "what are the display rules of Ledger Claim Review",
  ])("without a provider, sends a lookup or a named-item question the content answers (PR 139 item 4): %s", (message) => {
    expect(checkAuth({}, message).needsAuth).toBe(false);
  });

  it.each([
    "summarise this page",
    "why is the page slow today",
    "what is an entry point rule?",
    "how do display rules work",
    "write me a release note",
  ])("without a provider, still asks for a key for a question only a model answers: %s", (message) => {
    expect(checkAuth({}, message).needsAuth).toBe(true);
  });
});
