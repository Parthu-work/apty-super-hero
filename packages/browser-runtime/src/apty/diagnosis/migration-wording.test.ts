import { isLocalAnswer, type LocalResponder } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "a".repeat(32), sendMessage: vi.fn(), lastError: undefined },
  storage: {
    local: { get: vi.fn(async () => ({})) },
    onChanged: { addListener: vi.fn() },
    managed: { get: vi.fn(async () => ({})) },
  },
  tabs: { get: vi.fn() },
};

import { CHECK_ANYWAY_PACK, GUIDE_TOOL, HANDOFF_TOOL } from "./guide.js";
import { createDiagnosisResponder, createGuideResponder } from "./responder.js";
import {
  checksFor,
  handoffIn,
  isAboutMigration,
  withoutMigration,
} from "./router.js";
import type { ClientEvidence, DiagnosisResult } from "./types.js";

const WHEN = [
  "after migrating to 5.x, X",
  "X since we migrated from 4.x to 5.x",
  "X after the migration",
  "we upgraded to 5.x and now X",
  "since the 5.x migration X",
  "X because it was migrated",
  "following the 4.x to 5.x migration, X",
  "X now that we moved to v5",
];
const PROBLEMS = [
  'the workflow "Create a lead" is not visible',
  'the workflow "Create a lead" does not start automatically',
  'tooltip "Owner help" does not show up',
  'the launcher "Start the tour" is missing',
  'the announcement "Quarter close" is not showing',
  'the validation "Amount check" is not firing',
];
const ITEM_QUESTIONS = PROBLEMS.flatMap((problem) =>
  WHEN.map((when) => ({ problem, message: when.replace("X", problem) })),
);

const routed = (message: string) =>
  handoffIn(message) ? "hand-off" : checksFor(message);

describe("a problem said to have come with a migration", () => {
  it("gets the check it would get without the migration words", () => {
    expect(ITEM_QUESTIONS).toHaveLength(48);
    for (const { problem, message } of ITEM_QUESTIONS) {
      expect(routed(message), message).toEqual(checksFor(problem));
      expect(isAboutMigration(message), message).toBe(true);
    }
  });

  it.each([
    "items are missing after migrating to 5.x",
    "which items did the migration skip?",
    "our text launcher was not migrated",
    "the migration report lists skipped workflows",
    "announcements built from a template did not come across to 5.x",
    "moved to v5 and 9 launchers are missing",
    "half of our workflows are gone after the migration",
    "the Owner help tooltip did not migrate",
  ])("stays a hand-off when it asks what the migration left out: %s", (message) => {
    expect(handoffIn(message)?.id).toBe("MIGRATION_SKIPS");
  });

  it("hands off another topic the rest of the message is about", () => {
    expect(
      handoffIn("after migrating to 5.x the audit logs are empty")?.id,
    ).toBe("AUDIT_TRAIL");
  });

  it.each([
    "the Migration Checklist workflow skips step 4",
    'the "after migrating to 5.x" tooltip is not visible',
    "the balloon moved to the left",
    "I moved from the Accounts page to Leads and the widget is not visible",
  ])("keeps a name, and what moved on the page: %s", (message) => {
    expect(withoutMigration(message)).toBe(message);
    expect(isAboutMigration(message)).toBe(false);
  });
});

describe("the answer to a question that mentions a migration", () => {
  const evidence = (version: "4.x" | "5.x") =>
    ({
      connection: { ok: true },
      observedNames:
        version === "5.x"
          ? ["workflow.json", "tooltip.json", "segment.json"]
          : ["flow.json", "tooltip.json", "segments.json"],
      files: {
        "tooltip.json": {
          name: "tooltip.json",
          status: "ok",
          json: [
            version === "5.x"
              ? { sourceId: "7", name: "Owner help" }
              : { id: 7, name: "Owner help" },
          ],
        },
      },
    }) as unknown as ClientEvidence;
  let turn = 0;
  const answer = async (
    text: string,
    { anyway = false, version = "5.x" as "4.x" | "5.x" } = {},
  ) => {
    turn += 1;
    const sources = {
      pageUrlOf: async () => undefined,
      askFirstOf: async () => false,
      filesOf: (async () => evidence(version)) as never,
      intakeOf: undefined,
    };
    const context = {
      runContext: { conversationId: `migration-${turn}` },
      ...(anyway ? { runCheck: { packId: CHECK_ANYWAY_PACK } } : {}),
    };
    const diagnose: LocalResponder = createDiagnosisResponder(sources);
    const first = await diagnose(text, context);
    const last =
      first && isLocalAnswer(first)
        ? first
        : await createGuideResponder(
            diagnose,
            { hasKey: async () => false },
            sources,
          )(text, context);
    return last && isLocalAnswer(last) ? last : undefined;
  };
  const QUESTION =
    'after migrating to 5.x the tooltip "Owner help" is not showing';

  it("is the check's, with the migration advice below it", async () => {
    const got = await answer(QUESTION);
    expect(got?.toolName).toBe("run_diagnosis");
    expect((got?.result as DiagnosisResult).alsoHandoffs).toEqual([
      "MIGRATION_SKIPS",
    ]);
    expect(got?.transcript).toMatch(/Also, not checked here: Content left out/);
  });

  it("has no 5.x migration advice on a page that runs 4.x", async () => {
    const got = await answer(QUESTION, { version: "4.x" });
    expect(got?.toolName).toBe("run_diagnosis");
    expect((got?.result as DiagnosisResult).alsoHandoffs).toBeUndefined();
  });

  it.each([
    ["the audit log says the tooltip Owner help is not showing", undefined],
    ["our text launcher was not migrated", undefined],
    ["the invitation email never arrived", GUIDE_TOOL],
    ["redis keeps crashing on our own servers", GUIDE_TOOL],
    ["items are missing after migrating to 5.x", undefined],
  ])("Check it anyway starts a check or the picker, never the hand-off again: %s", async (text, tool) => {
    expect((await answer(text))?.toolName).toBe(HANDOFF_TOOL);
    const got = await answer(text, { anyway: true });
    expect(got?.toolName).toBeDefined();
    expect(got?.toolName).not.toBe(HANDOFF_TOOL);
    if (tool) expect(got?.toolName).toBe(tool);
  });
});
