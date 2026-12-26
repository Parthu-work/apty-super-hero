import type { RuleId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import { cardOf } from "./cards";
import { CARD_5X, PAGE_5X } from "./cards-5x";
import { collect } from "./check-group";
import { diagnoseContentNotVisible } from "./content-not-visible";
import { capture, evidenceFrom, KB_CARDS } from "./diagnosis-test-utils";

const KNOWN_5X = new Set(
  KB_CARDS.cards.filter((c) => c.version === "5.x").map((c) => c.pageId),
);

describe("the cards the 5.x rules cite", () => {
  it("are all listed for 5.x, and never a tree root or a page listed only for 4.x", () => {
    for (const pageId of [
      ...Object.values(PAGE_5X),
      ...Object.values(CARD_5X),
    ]) {
      expect(KNOWN_5X.has(pageId), pageId).toBe(true);
      expect(Object.values(KB_CARDS.roots)).not.toContain(pageId);
    }
  });

  it("gives a rule its own card, and the workflow card when none is mapped", () => {
    expect(cardOf("5.x", "ST5-06")).toBe("1496580205");
    expect(cardOf("5.x", "ST5-01")).toBe(PAGE_5X.workflow);
    expect(cardOf("4.x", "AN4-A4-15")).toBe("1509622709");
    expect(cardOf("4.x", "SCR-05")).toBe("1509720308");
  });

  it("puts the rule's own card on a group's row and cause over the one its pack gave", () => {
    const finding = {
      group: "D",
      condition: "ADM5-01",
      ruleId: "LD5-ADM5-01" as RuleId,
      status: "fail" as const,
      text: "row",
      fix: "fix",
      evidence: [],
      cardPageId: PAGE_5X.workflow,
    };
    const own = collect("5.x", [finding]);
    expect(own.rows[0]?.cardPageId).toBe("1545994308");
    expect(own.causes[0]?.cardPageId).toBe("1545994308");

    const unmapped = collect("5.x", [
      { ...finding, ruleId: "LD5-G5-01" as RuleId, condition: "G5-01" },
    ]);
    expect(unmapped.rows[0]?.cardPageId).toBe(PAGE_5X.workflow);
  });

  it("are listed on every gate and cause of a content check", () => {
    const result = diagnoseContentNotVisible(
      evidenceFrom(capture()),
      "workflow",
      "Take a tour",
    );
    for (const row of [...result.gates, ...result.verdict.causes])
      expect(KNOWN_5X.has(row.cardPageId ?? ""), row.ruleId).toBe(true);
  });
});
