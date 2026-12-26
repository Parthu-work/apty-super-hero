import { describe, expect, it } from "vitest";
import { asksAboutDapty } from "./dapty-route";

describe("asksAboutDapty", () => {
  it.each([
    "Dapty is not answering my users",
    "ask dapty doesn't work on this page",
    "The AI assistant suggested a workflow that does not open",
    "Dapty suggested Export a report but nothing happens",
    "the widget chat is broken",
    "users say the chatbot gives an error",
    "Dapty said it couldn't find information about leads",
    "what did Dapty suggest to the user?",
    "dapty failed to answer",
    "The AI assistant is off",
    "ask dapty is switched off for our users",
    "the AI chat is not visible in the widget",
    "it says Sorry, I was unable to generate a response. Please try again.",
    "users get “I couldn’t find information about that in the available documentation”",
    "Dapty 没有回答",
    "AI 助手无法打开推荐的工作流",
  ])("checks the chat for %j", (message) => {
    expect(asksAboutDapty(message)).toBe(true);
  });

  it.each([
    "How do I turn on Dapty?",
    "What is Dapty?",
    "Explain how the AI assistant picks its answers",
    "Can you explain what the widget chat sends to ai-service?",
    "please investigate why Dapty is not answering",
    "Dapty is great",
    "my workflow is not visible in the widget",
    "the tooltip is not showing",
    "Is it possible to rename Dapty?",
  ])("leaves %j to the model or another check", (message) => {
    expect(asksAboutDapty(message)).toBe(false);
  });

  // Owner P4-Q2: the Agent's own Ask Dapty answer, shown beside a case, is not the widget's chat.
  it.each([
    "Ask Dapty's answer above was wrong",
    "the Ask Dapty answer above is wrong",
    "Dapty's answer above was wrong",
    "that Ask Dapty guidance was wrong",
    "the Ask Dapty guidance you gave is wrong",
    "this Ask Dapty answer is wrong",
    "Ask Dapty's earlier answer didn't help",
  ])("leaves feedback on the Agent's own answer, %j, out of the chat check", (message) => {
    expect(asksAboutDapty(message)).toBe(false);
  });

  it.each([
    "Ask Dapty in the widget gave the answer above to my user, and it was wrong",
    "the widget's Ask Dapty chat gives wrong answers",
    "Ask Dapty gave my user a wrong answer",
  ])("still checks the chat when the widget or a user is named: %j", (message) => {
    expect(asksAboutDapty(message)).toBe(true);
  });

  it("scans long input in linear time", () => {
    const long = `dapty ${"not ".repeat(25_000)}`;
    const started = performance.now();
    asksAboutDapty(long);
    expect(performance.now() - started).toBeLessThan(50);
  });
});
