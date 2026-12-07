import { closeCase, newCase } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { forgetCaseIds, rememberCaseIds } from "../apty/case-run/known-ids.js";
import {
  createCaseStore,
  type FeedbackRow,
  memoryCaseRecords,
} from "../storage/case-store.js";
import { feedbackCsv, recordOutcome } from "./feedback-store.js";

const NOW = new Date("2026-11-12T10:00:00.000Z");
const store = () =>
  createCaseStore({ records: memoryCaseRecords(), now: () => NOW });
const record = () => ({
  ...newCase("conv", NOW, { random: () => 0 }),
  aptyVersion: "4.x" as const,
});

describe("case outcomes (KB-RAG K25, L3)", () => {
  it("closing a case records its outcome and the SE's answer", async () => {
    const cases = store();
    const closed = closeCase(
      { ...record(), finding: { ruleId: "CNV-03", cardPageId: "4001" } },
      "resolved",
      NOW,
      { findingRight: "no", rightCardId: "4003" },
    );
    expect(await recordOutcome(cases, closed, NOW)).toMatchObject({
      caseId: "CASE-20261112-0000",
      shownCardId: "4001",
      rightCardId: "4003",
      outcome: "resolved",
    });
  });

  // Owner review of 42b4cd6c: the note goes into the pilot CSV.
  it("keeps none of the case's own IDs in the SE's note", async () => {
    rememberCaseIds("yA87eWGa");
    try {
      const row = await recordOutcome(
        store(),
        { ...record(), outcome: "resolved", note: "fixed on yA87eWGa" },
        NOW,
      );
      expect(row.note).toBe("fixed on [id]");
    } finally {
      forgetCaseIds();
    }
  });

  it("the tracking sheet has the exact columns, quotes what needs it, and never runs a formula", () => {
    const csv = feedbackCsv([
      {
        at: NOW.toISOString(),
        caseId: "CASE-1",
        aptyVersion: "4.x",
        shownCardId: "4002",
        rightCardId: "4003",
        outcome: "resolved",
        note: 'said "no", then =SUM(A1)',
      },
      { at: NOW.toISOString(), note: "=HYPERLINK()" },
    ]);
    expect(csv.split("\n")[0]).toBe(
      "date,case id,Apty version,card shown,right card,outcome,note",
    );
    expect(csv.split("\n")[1]).toBe(
      '2026-11-12,CASE-1,4.x,4002,4003,resolved,"said ""no"", then =SUM(A1)"',
    );
    expect(csv.split("\n")[2]).toBe("2026-11-12,,,,,,'=HYPERLINK()");
  });

  it("leaves out the wrong-card and This helped marks an earlier version kept (owner U-3)", () => {
    const legacy = [
      { at: NOW.toISOString(), shownCardId: "4002", mark: "helped" },
      { at: NOW.toISOString(), shownCardId: "4002", mark: "wrong_card" },
    ] as unknown as FeedbackRow[];
    expect(feedbackCsv(legacy)).toBe(
      "date,case id,Apty version,card shown,right card,outcome,note\n",
    );
  });
});
