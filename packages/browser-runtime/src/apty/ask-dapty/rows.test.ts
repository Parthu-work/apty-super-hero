import type { AskDaptyOutcome } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import {
  askDaptyGuidance,
  askDaptyRow,
  cardsGateOpen,
  offersAskDaptyRetry,
} from "./rows.js";

const OUTCOMES: Record<string, AskDaptyOutcome> = {
  kb: { kind: "kb_answer", route: "stream", reply: "Open the tab [1]." },
  web: {
    kind: "web_or_unknown",
    route: "one_shot",
    reply: "Mail ann@example.com.",
  },
  gaveUp: { kind: "gave_up", route: "stream" },
  error: { kind: "error", route: "stream", reason: "http", status: 503 },
  timeout: { kind: "error", route: "stream", reason: "timeout" },
  unset: { kind: "not_set_up", reason: "no_policy" },
};

describe("askDaptyRow", () => {
  it.each([
    ["kb", "Ask Dapty asked: answered from the KB"],
    ["web", "Ask Dapty asked: may include web results"],
    ["gaveUp", "Ask Dapty asked: gave up"],
    [
      "error",
      "Ask Dapty asked: error: the ai-service refused the request (503)",
    ],
    ["timeout", "Ask Dapty didn't answer in time"],
    ["unset", "Ask Dapty: not set up (no KB tenant)"],
  ])("labels %s", (key, label) => {
    const row = askDaptyRow(OUTCOMES[key] as AskDaptyOutcome, "5.x");
    expect(row).toMatchObject({ id: "ask-dapty", group: "Knowledge", label });
    // Guidance, never a cause.
    expect(row.status).toBe("info");
  });

  it("offers Retry only after a timeout (owner A4)", () => {
    expect(
      Object.keys(OUTCOMES).filter((key) =>
        offersAskDaptyRetry(OUTCOMES[key] as AskDaptyOutcome),
      ),
    ).toEqual(["timeout"]);
  });

  it("points at the KB setup when the first call after setup gives up", () => {
    expect(
      askDaptyRow(OUTCOMES.gaveUp as AskDaptyOutcome, "5.x", {
        firstCallSinceSetup: true,
      }).reason,
    ).toBe("Check the Ask Dapty KB configuration.");
  });

  it("names the version the KB tenant has no application for", () => {
    const noApp = {
      kind: "not_set_up",
      reason: "no_application_for_version",
    } as const;
    expect(askDaptyRow(noApp, "4.x").label).toBe(
      "Ask Dapty: not asked (the KB tenant has no 4.x application)",
    );
    expect(askDaptyRow(noApp, "unknown").label).toBe(
      "Ask Dapty: not asked (the Apty version is not known)",
    );
  });
});

describe("cardsGateOpen", () => {
  it("runs the cards unless Ask Dapty answered from the KB", () => {
    expect(
      Object.fromEntries(
        Object.entries(OUTCOMES).map(([key, outcome]) => [
          key,
          cardsGateOpen(outcome),
        ]),
      ),
    ).toEqual({
      kb: false,
      web: true,
      gaveUp: true,
      error: true,
      timeout: true,
      unset: true,
    });
  });
});

describe("askDaptyGuidance", () => {
  const mask = (text: string) => text.replace(/\S+@\S+/g, "[email]");

  it("labels the source and masks the text", () => {
    expect(askDaptyGuidance(OUTCOMES.kb as AskDaptyOutcome, mask)).toEqual({
      title: "Ask Dapty guidance · KB",
      text: "Open the tab [1].",
    });
    expect(askDaptyGuidance(OUTCOMES.web as AskDaptyOutcome, mask)).toEqual({
      title: "Ask Dapty guidance · may include web results",
      text: "Mail [email]",
    });
  });

  it("shows nothing for a give-up, an error or no KB tenant", () => {
    for (const key of ["gaveUp", "error", "unset"]) {
      expect(
        askDaptyGuidance(OUTCOMES[key] as AskDaptyOutcome, mask),
      ).toBeNull();
    }
  });
});
