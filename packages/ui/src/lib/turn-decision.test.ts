import { describe, expect, it } from "vitest";
import en from "../i18n/locales/en.json";
import { translatorFor } from "./test-translator";
import { decisionDetails } from "./turn-decision";

const t = translatorFor(en) as never;

describe("Why this answer, with no KB pack (owner U-3)", () => {
  it("names the check and the version's source, and nothing about packs or KB searches", () => {
    const lines = decisionDetails(
      {
        route: "check",
        version: "4.x",
        versionSource: "files",
        checkPackId: "content-not-visible",
      },
      t,
    );
    expect(lines).toEqual([
      "Answered by: the check pack content-not-visible",
      "Apty version: 4.x (from the Apty Client's files)",
    ]);
  });

  it("marks a how-to and a turn that explains the checks", () => {
    const lines = decisionDetails(
      {
        route: "model",
        version: "unknown",
        versionSource: "unknown",
        howTo: true,
        grounding: "conversation",
      },
      t,
    );
    expect(lines).toEqual([
      "Answered by: the AI model",
      "Apty version: unknown (not known)",
      "A how-to question: left to the AI model.",
      "The model explained the checks earlier in this chat, and was told to state no Apty fact they do not hold.",
    ]);
  });

  it("reads a stored record with the old pack and KB fields without showing them", () => {
    const lines = decisionDetails(
      {
        route: "kb",
        version: "5.x",
        versionSource: "user",
        packs: [{ version: "5.x", sha256: "0123456789ab" }],
        kb: { kind: "answer", status: "ok", pageIds: ["202"] },
      } as never,
      t,
    );
    expect(lines).toEqual([
      "Answered by: the KB cards",
      "Apty version: 5.x (your choice)",
    ]);
  });
});
