import { describe, expect, it } from "vitest";
import {
  ASK_DAPTY_ERROR_REPLY,
  ASK_DAPTY_GIVE_UP_TEXT,
  classifyAskDapty,
  similarity,
} from "./classify.js";
import type { AskDaptyReply } from "./types.js";

const reply = (overrides: Partial<AskDaptyReply>): AskDaptyReply => ({
  route: "stream",
  suggestions: 0,
  tools: ["knowledge_retrieve"],
  ...overrides,
});

describe("classifyAskDapty", () => {
  it("reads the exact give-up text as gave_up", () => {
    expect(
      classifyAskDapty(reply({ reply: ASK_DAPTY_GIVE_UP_TEXT })).kind,
    ).toBe("gave_up");
  });

  it("reads the model's own near-copy of the give-up text as gave_up", () => {
    const nearCopy =
      "I couldn’t find information about that in the available documentation — could you rephrase or check with your team";
    expect(classifyAskDapty(reply({ reply: nearCopy })).kind).toBe("gave_up");
  });

  it("does not read a near-copy with suggestions as a give-up", () => {
    const nearCopy = ASK_DAPTY_GIVE_UP_TEXT.replace("team?", "team.");
    expect(
      classifyAskDapty(reply({ reply: nearCopy, suggestions: 1 })).kind,
    ).not.toBe("gave_up");
  });

  it("does not read a real answer that opens the same way as a give-up", () => {
    const answer =
      "I couldn't find information about that in the workflow list, but the Auto-trigger tab sets when a workflow starts [1].";
    expect(classifyAskDapty(reply({ reply: answer })).kind).toBe("kb_answer");
  });

  it("reads the error reply, which arrives as a normal done, as an error", () => {
    expect(classifyAskDapty(reply({ reply: ASK_DAPTY_ERROR_REPLY }))).toEqual({
      kind: "error",
      reason: "error_reply",
    });
  });

  it("reads a transport failure or a missing done as an error", () => {
    expect(
      classifyAskDapty(reply({ error: { reason: "http", status: 502 } })),
    ).toEqual({ kind: "error", reason: "http", status: 502 });
    expect(classifyAskDapty(reply({}))).toEqual({
      kind: "error",
      reason: "no_done",
    });
  });

  it("needs a knowledge_retrieve round for a KB answer", () => {
    const text = "Open the workflow's Auto-trigger tab [1].";
    expect(classifyAskDapty(reply({ reply: text })).kind).toBe("kb_answer");
    expect(classifyAskDapty(reply({ reply: text, tools: [] })).kind).toBe(
      "web_or_unknown",
    );
  });

  it("reads a reply linking outside the KB tenant's documents as web_or_unknown", () => {
    const text = "See https://help.example.com/workflows for the steps.";
    expect(classifyAskDapty(reply({ reply: text })).kind).toBe(
      "web_or_unknown",
    );
    expect(
      classifyAskDapty(reply({ reply: text }), {
        kbOrigins: ["https://help.example.com"],
      }).kind,
    ).toBe("kb_answer");
  });

  it("lets [n] markers win over an outside link", () => {
    const text = "Publish it again [2]; see https://web.example.com too.";
    expect(classifyAskDapty(reply({ reply: text })).kind).toBe("kb_answer");
  });
});

describe("similarity", () => {
  it("is 1 for equal strings and falls with each edit", () => {
    expect(similarity("abc", "abc")).toBe(1);
    expect(similarity("abcd", "abce")).toBe(0.75);
    expect(similarity("", "")).toBe(1);
  });
});
